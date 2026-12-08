// Canvas drawing for Doodle Atlas: pencil, ink, hatching, watercolour.
import {
  alignTo,
  bounds,
  mapShape,
  normalise,
  rasterise,
  ringArea,
  SHEET,
  type Bounds,
  type Shape,
} from '../shared/geo';
import type { Mode } from '../shared/catalog.gen';

export const C = {
  paper: '#F2E7CF',
  paperDeep: '#E5D3AC',
  land: '#E2CC9C',
  ink: '#3B2A1E',
  inkSoft: '#7A5C3E',
  pencil: '#C2402A',
  wash: '#2C4F7C',
  verdigris: '#3E7A5A',
  gilt: '#B8862B',
};

export type View = { k: number; ox: number; oy: number }; // sheet -> px

export const sheetView = (px: number): View => ({ k: px / SHEET, ox: 0, oy: 0 });

/** Fit bounds `b` (sheet coords) into a px×px square with padding. */
export const fitView = (b: Bounds, px: number, pad = 0.1): View => {
  const w = b[2] - b[0], h = b[3] - b[1];
  const k = (px * (1 - 2 * pad)) / Math.max(w, h, 1);
  return { k, ox: px / 2 - ((b[0] + b[2]) / 2) * k, oy: px / 2 - ((b[1] + b[3]) / 2) * k };
};

export const setupCanvas = (cv: HTMLCanvasElement, cssW: number, cssH = cssW) => {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(cssW * dpr);
  cv.height = Math.round(cssH * dpr);
  cv.style.width = `${cssW}px`;
  cv.style.height = `${cssH}px`;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
};

export const tracePath = (ctx: CanvasRenderingContext2D, s: Shape, v: View, close = true) => {
  ctx.beginPath();
  for (const r of s) {
    for (let i = 0; i < r.length; i += 2) {
      const x = r[i]! * v.k + v.ox, y = r[i + 1]! * v.k + v.oy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (close) ctx.closePath();
  }
};

/** Deterministic jitter so redraws don't shimmer. */
const rand = (seed: number) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A red-pencil line: three jittered translucent passes, thinner where the hand moved fast. */
export const pencil = (
  ctx: CanvasRenderingContext2D,
  pts: number[],
  v: View,
  opts: { close?: boolean; width?: number; color?: string; seed?: number } = {}
) => {
  const n = pts.length / 2;
  if (n < 2) return;
  const base = opts.width ?? 2.4;
  const r = rand(opts.seed ?? 7);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = opts.color ?? C.pencil;
  const total = opts.close ? n + 1 : n;
  for (let pass = 0; pass < 3; pass++) {
    ctx.globalAlpha = pass === 0 ? 0.85 : 0.35;
    const jx = (r() - 0.5) * 0.9, jy = (r() - 0.5) * 0.9;
    for (let i = 1; i < total; i++) {
      const a = (i - 1) % n, b = i % n;
      const x0 = pts[a * 2]! * v.k + v.ox + jx, y0 = pts[a * 2 + 1]! * v.k + v.oy + jy;
      const x1 = pts[b * 2]! * v.k + v.ox + jx, y1 = pts[b * 2 + 1]! * v.k + v.oy + jy;
      const seg = Math.hypot(x1 - x0, y1 - y0);
      const speedThin = Math.max(0.55, 1 - seg / 40);
      ctx.lineWidth = base * speedThin * (pass === 0 ? 1 : 0.6) * (0.9 + r() * 0.2);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  ctx.restore();
};

/** Paper: flat colour + faint graticule; the grain comes from CSS over the canvas. */
export const paper = (ctx: CanvasRenderingContext2D, px: number, grid = true) => {
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, px, px);
  if (!grid) return;
  ctx.save();
  ctx.strokeStyle = C.inkSoft;
  ctx.globalAlpha = 0.13;
  ctx.lineWidth = 0.6;
  ctx.setLineDash([2, 4]);
  for (let i = 1; i < 8; i++) {
    const p = (i / 8) * px;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, px);
    ctx.moveTo(0, p);
    ctx.lineTo(px, p);
    ctx.stroke();
  }
  ctx.restore();
};

/** Neighbouring land in sepia ink (fill-the-gap mode), labelled like an old atlas. */
export const neighbours = (ctx: CanvasRenderingContext2D, nb: Shape[], v: View, names?: string[], px?: number) => {
  ctx.save();
  for (const s of nb) {
    tracePath(ctx, s, v);
    ctx.fillStyle = C.land;
    ctx.fill('evenodd');
  }
  // light hatching on land so it reads as "printed", not flat
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = C.ink;
  ctx.lineJoin = 'round';
  for (const s of nb) {
    tracePath(ctx, s, v);
    ctx.stroke();
  }
  if (names && px) {
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.max(9, Math.min(12, px / 40));
    ctx.font = `italic ${size}px "IM Fell English", Georgia, serif`;
    ctx.letterSpacing = '0.16em';
    nb.forEach((s, i) => {
      const name = names[i];
      if (!name) return;
      // label the biggest ring at its most "inland" point, only if the word fits there
      let best: number[] | null = null, bestA = 0;
      for (const r of s) { const a = ringArea(r); if (a > bestA) { bestA = a; best = r; } }
      if (!best) return;
      const spot = inland(best, [-v.ox / v.k, -v.oy / v.k, (px - v.ox) / v.k, (px - v.oy) / v.k]);
      if (!spot) return;
      const cx = spot[0] * v.k + v.ox, cy = spot[1] * v.k + v.oy, room = spot[2] * v.k;
      const w = ctx.measureText(name.toUpperCase()).width + 6;
      if (room < size * 0.75 || w / 2 > room * 1.45 || cx < w / 2 || cx > px - w / 2) return;
      ctx.fillText(name.toUpperCase(), cx, cy);
    });
  }
  ctx.restore();
};

const inRing = (x: number, y: number, r: number[]) => {
  let c = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[i * 2]!, yi = r[i * 2 + 1]!, xj = r[j * 2]!, yj = r[j * 2 + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const edgeDist = (x: number, y: number, r: number[]) => {
  let d = Infinity;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = r[j * 2]!, ay = r[j * 2 + 1]!, bx = r[i * 2]!, by = r[i * 2 + 1]!;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
};
/** Grid-searched pole of inaccessibility within the visible box: [x, y, distance to edge]. */
const inland = (r: number[], box: Bounds): [number, number, number] | null => {
  const [x0, y0, x1, y1] = bounds([r]);
  const bx0 = Math.max(x0, box[0] + 10), by0 = Math.max(y0, box[1] + 10), bx1 = Math.min(x1, box[2] - 10), by1 = Math.min(y1, box[3] - 10);
  if (bx1 <= bx0 || by1 <= by0) return null;
  let best: [number, number, number] | null = null;
  const N = 14;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = bx0 + ((bx1 - bx0) * i) / N, y = by0 + ((by1 - by0) * j) / N;
    if (!inRing(x, y, r)) continue;
    // the sheet edge counts as an edge too, so labels don't hug the frame
    const d = Math.min(edgeDist(x, y, r), x - box[0], box[2] - x, y - box[1], box[3] - y);
    if (!best || d > best[2]) best = [x, y, d];
  }
  return best;
};

const pathLength = (s: Shape, v: View) => {
  let len = 0;
  for (const r of s) {
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      len += Math.hypot((r[j * 2]! - r[i * 2]!) * v.k, (r[j * 2 + 1]! - r[i * 2 + 1]!) * v.k);
    }
  }
  return len;
};

/** Sepia ink outline drawn on progressively (0..1). */
export const inkOn = (ctx: CanvasRenderingContext2D, s: Shape, v: View, t: number, width = 2) => {
  if (t <= 0) return;
  const len = pathLength(s, v);
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([len * Math.min(1, t), len + 10]);
  tracePath(ctx, s, v);
  ctx.stroke();
  ctx.restore();
};

let hatchCache: CanvasPattern | null = null;
const hatch = (ctx: CanvasRenderingContext2D) => {
  if (hatchCache) return hatchCache;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d')!;
  g.strokeStyle = C.pencil;
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(0, 8);
  g.lineTo(8, 0);
  g.moveTo(-2, 2);
  g.lineTo(2, -2);
  g.moveTo(6, 10);
  g.lineTo(10, 6);
  g.stroke();
  hatchCache = ctx.createPattern(c, 'repeat');
  return hatchCache;
};

/** Overlap in verdigris, missed answer in red hatching, extra drawing in a pale red wash. */
export const overlap = (
  ctx: CanvasRenderingContext2D,
  drawing: Shape,
  answer: Shape,
  v: View,
  px: number,
  t: number
) => {
  if (t <= 0) return;
  const dpr = ctx.getTransform().a;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = Math.round(px * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [c, g] as const;
  };
  const [cA, gA] = mk(); // answer
  const [cB, gB] = mk(); // drawing
  tracePath(gA, answer, v);
  gA.fillStyle = '#000';
  gA.fill('evenodd');
  tracePath(gB, drawing, v);
  gB.fillStyle = '#000';
  gB.fill('evenodd');

  const layer = (paint: (g: CanvasRenderingContext2D) => void, mask: HTMLCanvasElement, op: GlobalCompositeOperation, other?: HTMLCanvasElement, otherOp?: GlobalCompositeOperation) => {
    const [c, g] = mk();
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(mask, 0, 0);
    if (other && otherOp) {
      g.globalCompositeOperation = otherOp;
      g.drawImage(other, 0, 0);
    }
    g.globalCompositeOperation = op;
    g.restore();
    g.globalCompositeOperation = 'source-in';
    paint(g);
    return c;
  };
  const both = layer((g) => { g.fillStyle = C.verdigris; g.fillRect(0, 0, px, px); }, cA, 'source-over', cB, 'destination-in');
  const missed = layer((g) => { g.fillStyle = hatch(g)!; g.fillRect(0, 0, px, px); }, cA, 'source-over', cB, 'destination-out');
  const extra = layer((g) => { g.fillStyle = C.pencil; g.fillRect(0, 0, px, px); }, cB, 'source-over', cA, 'destination-out');

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.32 * t;
  ctx.drawImage(both, 0, 0);
  ctx.globalAlpha = 0.75 * t;
  ctx.drawImage(missed, 0, 0);
  ctx.globalAlpha = 0.12 * t;
  ctx.drawImage(extra, 0, 0);
  ctx.restore();
};

/** Shapes as they should be compared: fill mode in place; blank mode normalised and fitted. */
export const comparable = (mode: Mode, answer: Shape, drawings: Shape[]) => {
  if (mode === 'fill') return { answer, drawings };
  return { answer: normalise(answer), drawings: drawings.map(normalise) };
};

/** For the reveal / mini cards: in blank mode, the answer sits on the player's drawing. */
export const answerOnDrawing = (mode: Mode, answer: Shape, drawing: Shape): Shape =>
  mode === 'fill' ? answer : alignTo(answer, drawing);

// ---------- marching squares (consensus outline) ----------
const contour = (grid: Float32Array, w: number, h: number, level: number): number[][] => {
  const segs: number[][] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : grid[y * w + x]!);
  const lerp = (a: number, b: number) => (level - a) / (b - a || 1e-9);
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
    const idx = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const top = [x + lerp(a, b), y], right = [x + 1, y + lerp(b, c)];
    const bottom = [x + lerp(d, c), y + 1], left = [x, y + lerp(a, d)];
    const add = (p: number[], q: number[]) => segs.push([p[0]!, p[1]!, q[0]!, q[1]!]);
    switch (idx) {
      case 1: case 14: add(left, bottom); break;
      case 2: case 13: add(bottom, right); break;
      case 3: case 12: add(left, right); break;
      case 4: case 11: add(top, right); break;
      case 5: add(left, top); add(bottom, right); break;
      case 6: case 9: add(top, bottom); break;
      case 7: case 8: add(left, top); break;
      case 10: add(top, right); add(left, bottom); break;
    }
  }
  return segs;
};

/** Watercolour crowd composite + inked consensus outline (where ≥ half of Reddit agrees). */
export const composite = (
  ctx: CanvasRenderingContext2D,
  drawings: Shape[],
  v: View,
  px: number,
  opts: { res?: number; consensus?: boolean; lines?: boolean } = {}
) => {
  const n = drawings.length;
  if (!n) return;
  const res = opts.res ?? 120;
  // grid over the visible square, in sheet coords
  const box: Bounds = [-v.ox / v.k, -v.oy / v.k, (px - v.ox) / v.k, (px - v.oy) / v.k];
  const dens = new Float32Array(res * res);
  for (const d of drawings) {
    const g = rasterise(d, box, res, res);
    for (let i = 0; i < g.length; i++) dens[i]! += g[i]!;
  }
  for (let i = 0; i < dens.length; i++) dens[i]! /= n;

  const img = document.createElement('canvas');
  img.width = img.height = res;
  const g = img.getContext('2d')!;
  const data = g.createImageData(res, res);
  const [r, gg, b] = [0x2c, 0x4f, 0x7c];
  for (let i = 0; i < dens.length; i++) {
    const val = dens[i]!;
    if (!val) continue;
    data.data[i * 4] = r;
    data.data[i * 4 + 1] = gg;
    data.data[i * 4 + 2] = b;
    data.data[i * 4 + 3] = Math.round(255 * Math.min(0.88, 0.12 + Math.pow(val, 0.75) * 0.8));
  }
  g.putImageData(data, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.filter = `blur(${Math.max(1, px / 220)}px)`;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(img, 0, 0, px, px);
  ctx.filter = 'none';
  ctx.restore();

  if (opts.lines !== false && n > 1) {
    ctx.save();
    ctx.strokeStyle = C.wash;
    ctx.globalAlpha = Math.min(0.35, 5 / n);
    ctx.lineWidth = 0.8;
    ctx.lineJoin = 'round';
    for (const d of drawings) {
      tracePath(ctx, d, v);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (opts.consensus !== false && n >= 3) {
    const segs = contour(dens, res, res, 0.5);
    const s = px / res;
    ctx.save();
    ctx.strokeStyle = '#1B2F4D';
    ctx.lineWidth = Math.max(1.4, px / 260);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of segs) {
      ctx.moveTo((x0! + 0.5) * s, (y0! + 0.5) * s);
      ctx.lineTo((x1! + 0.5) * s, (y1! + 0.5) * s);
    }
    ctx.stroke();
    ctx.restore();
  }
};

/** View that frames the answer (and whatever is near it) for composite screens. */
export const frameFor = (mode: Mode, answer: Shape, px: number): View =>
  mode === 'fill' ? sheetView(px) : fitView(bounds(answer), px, 0.14);

export const shift = (s: Shape, dx: number, dy: number) => mapShape(s, (x, y) => [x + dx, y + dy]);
