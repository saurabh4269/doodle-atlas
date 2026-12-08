// Browser-local foley. Import this module from the client entry before the first tap.
const muteKey = 'senses:muted';
const touchKey = 'senses:haptics';
function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private browsing */ }
}
function safely(fn: () => void) {
  try { fn(); } catch { /* unsupported or interrupted device */ }
}
export function clamp(value: number, lo: number, hi: number) {
  return Number.isFinite(value) ? Math.max(lo, Math.min(hi, value)) : lo;
}
export function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

let ctx: AudioContext | undefined;
let bus: GainNode | undefined;
let noise: AudioBuffer | undefined;
let gestureSeen = false;
let resting = false;
let muted = read(muteKey) === '1';
let haptics = read(touchKey) !== '0';
const muteListeners = new Set<(muted: boolean) => void>();
const hideListeners = new Set<() => void>();
const visible = () => typeof document !== 'undefined' && !document.hidden;
export const interacted = () => gestureSeen && visible() && !resting;
export const isMuted = () => muted;
export const hapticsOn = () => haptics;

function masterLevel() {
  // Post-limiter level: the compressor + soft ceiling keep peaks below about -8 dBFS.
  return muted ? 0 : reducedMotion() ? 0.24 : 0.4;
}
function updateMaster() {
  if (bus && ctx) bus.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.008);
}
function wake() {
  if (!interacted() || muted) return;
  safely(() => {
    if (!ctx) {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      const ac = new Audio();
      const master = ac.createGain();
      const limiter = ac.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.knee.value = 5;
      limiter.ratio.value = 18;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      master.gain.value = masterLevel();
      // Round off rare coincident attacks during the compressor's attack window.
      const ceiling = ac.createWaveShaper();
      ceiling.curve = Float32Array.from({ length: 513 }, (_, i) => {
        const x = (i - 256) / 256;
        return Math.abs(x) <= 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((Math.abs(x) - 0.7) / 0.3));
      });
      limiter.connect(ceiling).connect(master).connect(ac.destination);
      ctx = ac;
      bus = master;
      mix = limiter;
    }
    if (ctx.state !== 'running') { resumeAsked = performance.now(); void ctx.resume().catch(() => {}); }
  });
}
export function onMuteChange(fn: (value: boolean) => void) {
  muteListeners.add(fn);
  return () => { muteListeners.delete(fn); };
}
export function onHidden(fn: () => void) {
  hideListeners.add(fn);
  return () => { hideListeners.delete(fn); };
}
export function setMuted(value: boolean) {
  muted = Boolean(value);
  write(muteKey, muted ? '1' : '0');
  safely(updateMaster);
  if (muted) stopVoices();
  else wake();
  muteListeners.forEach(fn => safely(() => fn(muted)));
}
export function setHaptics(value: boolean) {
  haptics = Boolean(value);
  write(touchKey, haptics ? '1' : '0');
  if (!haptics) cancelHaptics();
}
export function cancelHaptics() {
  safely(() => { if (gestureSeen) navigator.vibrate?.(0); });
}
let switchLabel: HTMLLabelElement | undefined;
export function haptic(pattern: number | number[]) {
  if (!haptics || !interacted()) return;
  safely(() => {
    if (typeof navigator.vibrate === 'function') { navigator.vibrate(pattern); return; }
    // WebKit's native switch can give one system tick during a user gesture.
    // Do not turn scheduled heartbeats or patterns into synthetic label clicks.
    if (typeof pattern !== 'number' || pattern <= 0 || !navigator.userActivation?.isActive) return;
    // Clicking the switch label moves focus to its input. Never do that while the player
    // is typing in a field (it ate keystrokes in Type or Die on iOS Safari).
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
    if (!switchLabel) {
      const input = document.createElement('input');
      if (!('switch' in input)) return;
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none';
      label.append(input);
      label.addEventListener('click', e => e.stopPropagation());
      document.body.append(label);
      switchLabel = label;
    }
    switchLabel.click();
  });
}

let mix: DynamicsCompressorNode | undefined;
let resumeAsked = -Infinity;
// A context made inside the first gesture can report 'suspended' until resume() settles.
// Sounds scheduled in that short window play as soon as it runs; after it, a stuck
// context (autoplay refused, iOS interruption) drops sounds instead of queueing a burst.
export function audioReady() {
  if (!interacted() || muted || !ctx) return false;
  return ctx.state === 'running' || (ctx.state === 'suspended' && performance.now() - resumeAsked < 400);
}
// Limit the number of *sources*, including tails and scheduled starts.
const voices = new Set<InternalVoice>();
const voiceLimit = 32;
export interface Voice {
  readonly active: boolean;
  update(level: number, cutoff?: number, idleAfter?: number): void;
  stop(): void;
}
interface InternalVoice extends Voice { kill(): void; }
function stopVoices(hard = false) {
  for (const v of voices) hard ? v.kill() : v.stop();
}
function sleep() {
  resting = true;
  hideListeners.forEach(fn => safely(fn));
  stopVoices(true);
  cancelHaptics();
  safely(() => { if (ctx) void ctx.suspend().then(() => { if (!resting) wake(); }).catch(() => {}); });
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const unlock = (event: Event) => {
    if (event.isTrusted && visible()) { gestureSeen = true; wake(); }
  };
  // Some touch browsers grant transient activation on release.
  for (const name of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click']) {
    window.addEventListener(name, unlock, { capture: true, passive: true });
  }
  const show = () => { resting = false; wake(); };
  document.addEventListener('visibilitychange', () => { if (visible()) show(); else sleep(); });
  window.addEventListener('pagehide', sleep);
  window.addEventListener('pageshow', show);
  safely(() => window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', updateMaster));
}

function noiseBuffer(ac: AudioContext) {
  if (!noise) {
    const buffer = ac.createBuffer(1, Math.round(ac.sampleRate * 1.75), ac.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noise = buffer;
  }
  return noise;
}
export interface Layer {
  level?: number;
  duration?: number;
  attack?: number;
  delay?: number;
  endFreq?: number;
  filter?: BiquadFilterType;
  cutoff?: number;
  endCutoff?: number;
  q?: number;
  pan?: number; // 0 left, 0.5 centre, 1 right
  // Optional slow filter movement for cloth, surf and wind.
  driftHz?: number;
  driftDepth?: number;
}
export function envelope(param: AudioParam, time: number, level: number, duration: number, attack: number) {
  safely(() => {
    const end = clamp(duration, 0.008, 8);
    param.setValueAtTime(0, time);
    param.linearRampToValueAtTime(clamp(level, 0.0001, 1), time + clamp(attack, 0.002, end * 0.85));
    param.exponentialRampToValueAtTime(0.00001, time + end);
    param.linearRampToValueAtTime(0, time + end + 0.003);
  });
}
function hold(param: AudioParam, time: number) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(time);
  else { const old = param.value; param.cancelScheduledValues(time); param.setValueAtTime(old, time); }
}
type Source = OscillatorType | 'noise';
function layer(kind: Source, freq: number, options: Layer, sustain: boolean): Voice | undefined {
  if (!ctx || !mix || !audioReady() || voices.size >= voiceLimit) return;
  const ac = ctx;
  const nodes: AudioNode[] = [];
  let source: AudioBufferSourceNode | OscillatorNode | undefined;
  let drift: OscillatorNode | undefined;
  let voice: InternalVoice | undefined;
  function dispose() {
    if (voice) voices.delete(voice);
    if (source) source.onended = null;
    safely(() => source?.stop());
    safely(() => drift?.stop());
    for (const node of nodes) safely(() => node.disconnect());
  }
  try {
    const time = ac.currentTime + clamp(options.delay ?? 0, 0, 5);
    const duration = clamp(options.duration ?? 0.22, 0.008, 8);
    const level = clamp(options.level ?? 0.25, 0, 1);
    if (kind === 'noise') {
      const n = ac.createBufferSource();
      source = n;
      nodes.push(n);
      n.buffer = noiseBuffer(ac);
      n.loop = true;
    } else {
      const osc = ac.createOscillator();
      source = osc;
      nodes.push(osc);
      osc.type = kind;
      osc.frequency.setValueAtTime(clamp(freq, 20, 16000), time);
      if (options.endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(clamp(options.endFreq, 20, 16000), time + duration);
    }
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    nodes.push(filter, gain);
    filter.type = options.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(clamp(options.cutoff ?? 15000, 30, 18000), time);
    filter.Q.value = clamp(options.q ?? 0.7, 0.05, 15);
    if (options.endCutoff !== undefined) filter.frequency.exponentialRampToValueAtTime(clamp(options.endCutoff, 30, 18000), time + duration);
    if (options.driftHz) {
      drift = ac.createOscillator();
      const depth = ac.createGain();
      nodes.push(drift, depth);
      drift.frequency.value = clamp(options.driftHz, 0.04, 20);
      depth.gain.value = clamp(options.driftDepth ?? 100, 0, 2000);
      drift.connect(depth).connect(filter.frequency);
      drift.start(time);
    }
    source.connect(filter).connect(gain);
    if (options.pan !== undefined && typeof ac.createStereoPanner === 'function') {
      const pan = ac.createStereoPanner();
      nodes.push(pan);
      pan.pan.value = 2 * clamp(options.pan, 0, 1) - 1;
      gain.connect(pan).connect(mix);
    } else gain.connect(mix);
    if (sustain) {
      gain.gain.setValueAtTime(0, time);
      gain.gain.setTargetAtTime(level, time, 0.025);
    } else envelope(gain.gain, time, level, duration, options.attack ?? 0.005);
    let releasing = false;
    voice = {
      get active() { return !releasing && voices.has(this); },
      update(next, cutoff, idleAfter) {
        if (!this.active || !sustain) return;
        safely(() => {
          const now = ac.currentTime;
          hold(gain.gain, now);
          gain.gain.setTargetAtTime(clamp(next, 0, 1), now, 0.013);
          if (idleAfter !== undefined) gain.gain.setTargetAtTime(0, now + clamp(idleAfter, 0.02, 2), 0.015);
          if (cutoff !== undefined) filter.frequency.setTargetAtTime(clamp(cutoff, 30, 18000), now, 0.025);
        });
      },
      stop() {
        if (releasing) return;
        releasing = true;
        safely(() => {
          const now = ac.currentTime;
          hold(gain.gain, now);
          gain.gain.linearRampToValueAtTime(0, now + 0.027);
          source?.stop(now + 0.03);
        });
      },
      kill: dispose,
    };
    source.onended = dispose;
    voices.add(voice);
    if (kind === 'noise') (source as AudioBufferSourceNode).start(time, Math.random() * 1.7);
    else source.start(time);
    if (!sustain) source.stop(time + duration + 0.005);
    return voice;
  } catch { dispose(); return; }
}
export const tone = (freq: number, type: OscillatorType = 'sine', opts: Layer = {}) => layer(type, freq, opts, false);
export const noiseBurst = (opts: Layer = {}) => layer('noise', 0, opts, false);
export const sustained = (kind: Source, freq: number, opts: Layer = {}) => layer(kind, freq, opts, true);
export function pitchFor(value: number) {
  const step = Math.round(clamp(value, 0, 100) / 10);
  const semitones = 12 * Math.floor(step / 5) + [0, 2, 4, 7, 9][step % 5]!;
  return 146.832 * 2 ** (semitones / 12); // D major pentatonic, D3–D5
}
export function pluck(freq: number, pan = 0.5, level = 0.34) {
  noiseBurst({ filter: 'bandpass', cutoff: freq * 4, q: 3, level: level * 0.65, duration: 0.045, pan });
  tone(freq, 'triangle', { cutoff: freq * 5, endCutoff: freq * 1.1, duration: 0.76, level, pan });
  tone(freq * 2.004, 'sine', { duration: 0.3, level: level * 0.22, pan });
}
