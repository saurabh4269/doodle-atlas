import { audioReady, clamp, haptic, interacted, noiseBurst, onHidden, sustained, tone, type Voice } from './senses';

let graphite: Voice | undefined;
let stroke = false; // pointer is down; lets update() revive the voice after unmute or a full voice pool
let surf: Voice | undefined;
let manualDuck = false;
let chorusTimer: ReturnType<typeof setTimeout> | undefined;
let chorus: Voice[] = [];
function mixSea() {
  const duck = manualDuck || graphite?.active || chorusTimer !== undefined || replay.some(v => v?.active);
  surf?.update(duck ? 0.042 : 0.14, duck ? 510 : 890);
}
export const seaWash = {
  start() {
    if (!interacted()) return;
    if (!surf?.active) {
      surf = sustained('noise', 0, { filter: 'lowpass', cutoff: 890, q: 0.65, level: 0, driftHz: 0.137, driftDepth: 385 });
      mixSea();
    }
  },
  duck(on: boolean) { manualDuck = on; mixSea(); },
  stop() { surf?.stop(); surf = undefined; manualDuck = false; },
};
export const pencil = {
  start() {
    stroke = true;
    if (!graphite?.active) graphite = sustained('noise', 0, { filter: 'bandpass', cutoff: 1100, q: 1, level: 0, driftHz: 12, driftDepth: 125 });
    mixSea();
  },
  update(velocityPxPerMs: number) {
    if (stroke && !graphite?.active && audioReady()) pencil.start();
    const v = Math.sqrt(clamp(velocityPxPerMs / 2.6, 0, 1));
    graphite?.update(0.53 * v, 790 + 3100 * v, 0.064);
  },
  stop() {
    stroke = false;
    graphite?.stop();
    graphite = undefined;
    mixSea();
  },
};
export function loopClose() {
  haptic(10);
  noiseBurst({ cutoff: 2280, endCutoff: 680, duration: 0.053, level: 0.36 });
  tone(530, 'triangle', { endFreq: 310, duration: 0.085, level: 0.16 });
}
export function paperLift() {
  noiseBurst({ filter: 'bandpass', cutoff: 940, endCutoff: 3800, q: 1.2, duration: 0.41, attack: 0.14, level: 0.50 });
  for (let i = 0; i < 3; i++) noiseBurst({ filter: 'highpass', cutoff: 2900, duration: 0.065, delay: i * 0.062, level: 0.18 });
}
export function landTap() {
  noiseBurst({ cutoff: 1850, endCutoff: 520, duration: 0.09, level: 0.48 });
  tone(191, 'sine', { endFreq: 81, duration: 0.14, level: 0.23 });
}
export function scoreSweep(percent: number) {
  const p = clamp(percent, 0, 100) / 100;
  tone(146.83, 'triangle', { endFreq: 293.66 * (1 + p), duration: 0.66, attack: 0.36, level: 0.23, cutoff: 520, endCutoff: 1100 + p * 1500 });
  noiseBurst({ filter: 'bandpass', cutoff: 560, endCutoff: 1680, duration: 0.61, attack: 0.25, level: 0.12 });
  [293.66, 369.99, 440, 587.33].forEach((f, i) => tone(f, 'triangle', {
    cutoff: 460 + 3350 * p, endCutoff: 350 + p * 950, duration: 1.05,
    level: i < 2 ? 0.2 : 0.035 + 0.13 * p, attack: 0.032, delay: 0.6 + 0.025 * i,
  }));
}
export function stopChorus() {
  if (chorusTimer !== undefined) clearTimeout(chorusTimer);
  chorusTimer = undefined;
  for (const v of chorus) v.stop();
  chorus = [];
  mixSea();
}
// A bounded phrase for a replay segment. Subsequent calls replace the current phrase.
export function multiPencil(n: number, seconds = 1.7) {
  stopChorus();
  if (!audioReady()) return;
  const count = Math.round(clamp(n, 0, 8));
  if (!count) return;
  const span = clamp(seconds, 0.25, 6);
  for (let i = 0; i < count; i++) {
    const pos = (i + 0.5) / count;
    const cutoff = 1350 + pos * 1900;
    const opts = { filter: 'bandpass' as const, q: 1.25, cutoff, endCutoff: cutoff * 0.68,
      level: 0.32 / Math.sqrt(count), pan: 0.14 + pos * 0.72, driftHz: 3.2 + pos * 5, driftDepth: 320 };
    const offset = i * 0.008;
    const first = noiseBurst({ ...opts, delay: offset, duration: span * 0.48, attack: span * 0.12 });
    const second = noiseBurst({ ...opts, delay: span * 0.46 + offset, duration: span * 0.48, attack: span * 0.09, cutoff: cutoff * 0.79, endCutoff: cutoff });
    if (first) chorus.push(first);
    if (second) chorus.push(second);
  }
  chorusTimer = setTimeout(() => { chorusTimer = undefined; chorus = []; mixSea(); }, span * 1000 + 70);
  mixSea();
}
// "Watch Reddit draw": one graphite voice per replayed pencil (max 6), each following its own
// stroke velocity, spread across the stereo field. Drive update(i, v) from the replay clock.
let replay: (Voice | undefined)[] = [];
export const pencilChorus = {
  start(n: number) {
    pencilChorus.stop();
    const count = Math.round(clamp(n, 0, 6));
    for (let i = 0; i < count; i++) {
      const pos = count === 1 ? 0.5 : i / (count - 1);
      replay.push(sustained('noise', 0, { filter: 'bandpass', cutoff: 1000 + 700 * pos, q: 1.1, level: 0,
        pan: 0.2 + 0.6 * pos, driftHz: 9 + 4 * pos, driftDepth: 140 }));
    }
    mixSea();
  },
  update(i: number, velocityPxPerMs: number) {
    const v = Math.sqrt(clamp(velocityPxPerMs / 2.6, 0, 1));
    const n = Math.max(1, replay.length);
    replay[i]?.update(0.5 * v / Math.sqrt(n), 760 + 2900 * v, 0.09);
  },
  stop() { for (const v of replay) v?.stop(); replay = []; mixSea(); },
};
onHidden(() => { stopChorus(); pencilChorus.stop(); pencil.stop(); seaWash.stop(); });
