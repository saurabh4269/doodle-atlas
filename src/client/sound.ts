// Tiny synthesised sound kit (nothing fetched). Off by default; the player opts in.
import { storage } from './lib';

let ctx: AudioContext | null = null;
let enabled = storage.get('mm:sound') === '1';
let scratch: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

const ac = () => {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

const noise = (a: AudioContext, seconds: number) => {
  const buf = a.createBuffer(1, Math.round(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
};

export const sound = {
  get on() {
    return enabled;
  },
  toggle() {
    enabled = !enabled;
    storage.set('mm:sound', enabled ? '1' : '0');
    if (enabled) ac();
    return enabled;
  },
  /** Pencil scratch: band-passed noise whose loudness follows pointer speed. */
  scratchStart() {
    if (!enabled) return;
    const a = ac();
    if (!a || scratch) return;
    const src = a.createBufferSource();
    src.buffer = noise(a, 2);
    src.loop = true;
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 0.8;
    const gain = a.createGain();
    gain.gain.value = 0;
    src.connect(bp).connect(gain).connect(a.destination);
    src.start();
    scratch = { src, gain };
  },
  scratchSpeed(pxPerFrame: number) {
    if (!scratch || !ctx) return;
    const g = Math.min(0.09, pxPerFrame / 220);
    scratch.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.03);
  },
  scratchStop() {
    if (!scratch || !ctx) return;
    const s = scratch;
    s.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    setTimeout(() => s.src.stop(), 200);
    scratch = null;
  },
  /** Soft wooden tock (submit) and a deeper thump (stamp). */
  tock(freq = 520, dur = 0.09, vol = 0.18) {
    if (!enabled) return;
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + dur + 0.02);
  },
  stamp() {
    this.tock(140, 0.22, 0.32);
  },
};

export const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported
  }
};

export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
