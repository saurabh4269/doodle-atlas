import type { Shape, Timing } from '../shared/geo';
import type { View } from './render';
import * as sfx from './sfx';

/**
 * "Watch Reddit draw": every stored drawing is redrawn at the same time, stroke by stroke, at the
 * speed its player really drew (per-point timing), as a time-lapse. Each finished loop drops onto
 * the map as a translucent acetate layer, so the composite darkens layer by layer while up to six
 * panned pencil voices follow their own strokes' speed. Drawings stored without timing replay at an
 * even pace, and the UI says so.
 *
 * Off switch: set REPLAY_ON to false and the button disappears; nothing else depends on it.
 */
export const REPLAY_ON = true;

type Pt = { x: number; y: number; t: number };
export type Track = { strokes: Pt[][]; end: number; timed: boolean };

const PAUSE_CAP = 700; // thinking pauses between strokes are shortened to keep the lapse lively
const EVEN_STROKE = 1600; // untimed drawings: each stroke takes this long, one after another
export const TARGET = 6500; // the whole replay lasts about this long (ms), however long people took

export const buildTracks = (drawings: Shape[], timings: (Timing | null)[]): Track[] =>
  drawings.map((d, i) => {
    const tm = timings[i];
    const timed = !!tm && tm.length === d.length;
    let clock = 0;
    let prevEnd = 0;
    const strokes = d.map((r, k) => {
      const n = r.length / 2;
      const e = timed ? tm![k]! : null;
      const gap = e ? Math.min(PAUSE_CAP, Math.max(0, e[0]! - prevEnd)) : k ? 250 : 0;
      const start = clock + gap;
      const dur = e ? Math.max(120, e[1]!) : EVEN_STROKE;
      const steps = e && e.length - 2 === n - 1 ? e.slice(2) : null;
      const pts: Pt[] = [];
      let t = start;
      for (let j = 0; j < n; j++) {
        if (j > 0) t += steps ? steps[j - 1]! : dur / Math.max(1, n - 1);
        pts.push({ x: r[2 * j]!, y: r[2 * j + 1]!, t });
      }
      if (e) prevEnd = e[0]! + e[1]!;
      clock = pts[pts.length - 1]!.t;
      return pts;
    });
    return { strokes, end: clock, timed };
  });

/** Where a stroke's pencil is at time t: the points already drawn plus the interpolated tip. */
const upTo = (s: Pt[], t: number): Pt[] => {
  if (t <= s[0]!.t) return [];
  const out: Pt[] = [];
  for (let j = 0; j < s.length; j++) {
    const p = s[j]!;
    if (p.t <= t) out.push(p);
    else {
      const q = s[j - 1]!;
      const f = (t - q.t) / Math.max(1, p.t - q.t);
      out.push({ x: q.x + (p.x - q.x) * f, y: q.y + (p.y - q.y) * f, t });
      break;
    }
  }
  return out;
};

export type ReplayHandle = { stop: () => void };

/**
 * Play the replay onto `ctx` (already sized; `paintBase` repaints sea + land underneath each frame).
 * Calls onDone when finished or stopped.
 */
export const playReplay = (
  ctx: CanvasRenderingContext2D,
  tracks: Track[],
  v: View,
  paintBase: () => void,
  onDone: () => void
): ReplayHandle => {
  const longest = Math.max(1, ...tracks.map((t) => t.end));
  const speed = Math.max(1, longest / TARGET); // real ms per replay ms
  const n = tracks.length;
  const alpha = Math.max(0.1, Math.min(0.5, 1.5 / (n + 2)));
  // the voices follow the first six drawings (timed ones first, so the sound is real pencil speed)
  const voiced = tracks.map((t, i) => ({ t, i })).sort((a, b) => Number(b.t.timed) - Number(a.t.timed)).slice(0, 6).map((x) => x.i);
  const lastTip = new Map<number, { x: number; y: number }>();
  sfx.pencilChorus.start(voiced.length);
  const X = (p: Pt) => p.x * v.k + v.ox;
  const Y = (p: Pt) => p.y * v.k + v.oy;
  let raf = 0;
  let stopped = false;
  const t0 = performance.now();
  let prevFrame = t0;

  const frame = (now: number) => {
    if (stopped) return;
    const t = (now - t0) * speed;
    const dt = Math.max(1, now - prevFrame);
    prevFrame = now;
    paintBase();
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    // finished loops: acetate layers
    const done = new Path2D();
    let any = false;
    for (const tr of tracks)
      for (const s of tr.strokes)
        if (s[s.length - 1]!.t <= t) {
          s.forEach((p, j) => (j ? done.lineTo(X(p), Y(p)) : done.moveTo(X(p), Y(p))));
          done.closePath();
          any = true;
        }
    if (any) {
      // each finished loop is its own sheet: fill per stroke so overlaps darken
      for (const tr of tracks)
        for (const s of tr.strokes)
          if (s[s.length - 1]!.t <= t) {
            const p = new Path2D();
            s.forEach((q, j) => (j ? p.lineTo(X(q), Y(q)) : p.moveTo(X(q), Y(q))));
            p.closePath();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = '#316B78';
            ctx.fill(p);
          }
      ctx.globalAlpha = Math.min(1, alpha * 1.6);
      ctx.strokeStyle = '#184F64';
      ctx.lineWidth = 1;
      ctx.stroke(done);
    }
    ctx.restore();
    // pencils still moving
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#B7492B';
    ctx.lineWidth = 1.6;
    tracks.forEach((tr, i) => {
      let tip: Pt | null = null;
      for (const s of tr.strokes) {
        if (s[s.length - 1]!.t <= t || s[0]!.t > t) continue;
        const pts = upTo(s, t);
        if (pts.length < 2) continue;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        pts.forEach((p, j) => (j ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
        ctx.stroke();
        tip = pts[pts.length - 1]!;
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#B7492B';
        ctx.beginPath();
        ctx.arc(X(tip), Y(tip), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      const vi = voiced.indexOf(i);
      if (vi >= 0) {
        const prev = lastTip.get(i);
        // speed of this pencil as it would feel at real time (px per real ms), so fast lapses aren't shrill
        const vel = tip && prev ? Math.hypot(X(tip) - prev.x, Y(tip) - prev.y) / dt / Math.sqrt(speed) : 0;
        sfx.pencilChorus.update(vi, vel);
        if (tip) lastTip.set(i, { x: X(tip), y: Y(tip) });
        else lastTip.delete(i);
      }
    });
    ctx.restore();
    if (t >= longest + 200) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  const finish = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    sfx.pencilChorus.stop();
    onDone();
  };
  raf = requestAnimationFrame(frame);
  return { stop: finish };
};

/** Honest caption for the replay: how many drawings, and which ones have real timing. */
export const replayNote = (n: number, timed: number, sped: boolean) => {
  const who = n === 1 ? 'The only drawing so far, redrawn' : `All ${n} drawings redrawn at once`;
  const pace = timed === n ? `at the speed ${n === 1 ? 'the pencil' : 'each pencil'} really moved${sped ? ' (sped up)' : ''}` : timed === 0 ? 'at an even pace (these were drawn before timing was recorded)' : `at real pencil speed${sped ? ' (sped up)' : ''}; ${n - timed} older one${n - timed === 1 ? '' : 's'} at an even pace`;
  return `${who} ${pace}.`;
};
