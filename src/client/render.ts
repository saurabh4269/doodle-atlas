// Canvas drawing for Doodle Atlas (Cut-Paper Coast): matte printed map, rust pencil, banded crowd density.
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

// Palette: explore/astra-round3/NOTES.md "Cut-Paper Coast v2".
export const C = {
  paper: '#FFF2DA', // stock
  paperDeep: '#EADBAB', // neighbour paper
  land: '#EADBAB',
  water: '#CDE7DF',
  border: '#889A83', // thin boundary
  label: '#4C6553', // neighbour names (border hue, darkened for AA on land)
  ink: '#173F40', // petrol: real outline, type, primary
  inkSoft: '#4C6553',
  pencil: '#AB422D',
  wash: '#316B78',
  verdigris: '#6D9C80', // overlap
  gilt: '#316B78',
  edge: '#1B3E43', // consensus edge
};

/** Crowd density bands, light to dark (more players agree). */
export const DENSITY = ['#B7D6C5', '#82B5AC', '#518E91', '#316B78', '#184F64'];
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const;
const DENSITY_RGB = DENSITY.map(hex);

export type View = { k: number; ox: number; oy: number }; // sheet -> px

export const sheetView = (px: number): View => ({ k: px / SHEET, ox: 0, oy: 0 });

/** Fit bounds `b` (sheet coords) into a px×px square with padding. */
export const fitView = (b: Bounds, px: number, pad = 0.1): View => {
  const w = b[2] - b[0], h = b[3] - b[1];
  const k = (px * (1 - 2 * pad)) / Math.max(w, h, 1);
  return { k, ox: px / 2 - ((b[0] + b[2]) / 2) * k, oy: px / 2 - ((b[1] + b[3]) / 2) * k };
};

/** Fit bounds into a w×h rectangle with padding (wide crowd prints). */
export const fitRect = (b: Bounds, w: number, h: number, pad = 0.1): View => {
  const bw = b[2] - b[0], bh = b[3] - b[1];
  const k = Math.min((w * (1 - 2 * pad)) / Math.max(bw, 1), (h * (1 - 2 * pad)) / Math.max(bh, 1));
  return { k, ox: w / 2 - ((b[0] + b[2]) / 2) * k, oy: h / 2 - ((b[1] + b[3]) / 2) * k };
};

/** SVG path data for a shape in sheet coordinates. */
export const pathData = (s: Shape, close = true): string =>
  s
    .map((r) => {
      let d = '';
      for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${r[i]!.toFixed(1)} ${r[i + 1]!.toFixed(1)}`;
      return close ? `${d}Z` : d;
    })
    .join('');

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

/** The player's line: one clean rust stroke, slightly thinner where the hand moved fast. */
export const pencil = (
  ctx: CanvasRenderingContext2D,
  pts: number[],
  v: View,
  opts: { close?: boolean; width?: number; color?: string; seed?: number; dash?: number[] } = {}
) => {
  const n = pts.length / 2;
  if (n < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = opts.color ?? C.pencil;
  ctx.lineWidth = opts.width ?? 2.6;
  if (opts.dash) ctx.setLineDash(opts.dash);
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = pts[i * 2]! * v.k + v.ox, y = pts[i * 2 + 1]! * v.k + v.oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (opts.close) ctx.closePath();
  ctx.stroke();
  ctx.restore();
};

/** The printed ground: sea in fill-the-gap mode, plain stock with a faint grid on a blank page. */
export const paper = (ctx: CanvasRenderingContext2D, w: number, grid = true, h = w) => {
  ctx.fillStyle = grid ? C.paper : C.water;
  ctx.fillRect(0, 0, w, h);
  if (!grid) return;
  ctx.save();
  ctx.strokeStyle = C.border;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 0.6;
  ctx.setLineDash([1.5, 4]);
  for (let i = 1; i < 8; i++) {
    const p = (i / 8) * w;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, h);
    ctx.stroke();
  }
  for (let i = 1; i < 8; i++) {
    const p = (i / 8) * h;
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(w, p);
    ctx.stroke();
  }
  ctx.restore();
};

/** Neighbouring land as matte paper with thin boundaries (fill-the-gap mode), labelled in DM Sans. */
export const neighbours = (ctx: CanvasRenderingContext2D, nb: Shape[], v: View, names?: string[], px?: number) => {
  ctx.save();
  for (const s of nb) {
    tracePath(ctx, s, v);
    ctx.fillStyle = C.land;
    ctx.fill('evenodd');
  }
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = C.border;
  ctx.lineJoin = 'round';
  for (const s of nb) {
    tracePath(ctx, s, v);
    ctx.stroke();
  }
  if (names && px) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.max(10, Math.min(14, px / 27));
    ctx.font = `600 ${size}px "DM Sans Variable", "DM Sans", system-ui, sans-serif`;
    ctx.letterSpacing = '0.01em';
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
      const w = ctx.measureText(name).width + 6;
      if (room < size * 0.75 || w / 2 > room * 1.45 || cx < w / 2 || cx > px - w / 2) return;
      ctx.fillText(name, cx, cy);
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

/** Petrol ink outline drawn on progressively (0..1). */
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

let dotCache: CanvasPattern | null = null;
const dots = (ctx: CanvasRenderingContext2D) => {
  if (dotCache) return dotCache;
  const c = document.createElement('canvas');
  c.width = c.height = 6;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(183,73,43,0.16)';
  g.fillRect(0, 0, 6, 6);
  g.fillStyle = C.pencil;
  g.beginPath();
  g.arc(1.5, 1.5, 1.1, 0, Math.PI * 2);
  g.arc(4.5, 4.5, 1.1, 0, Math.PI * 2);
  g.fill();
  dotCache = ctx.createPattern(c, 'repeat');
  return dotCache;
};

/** Overlap in green, missed answer in rust hatching, added (drawn over sea) in rust dots. */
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
  const extra = layer((g) => { g.fillStyle = dots(g)!; g.fillRect(0, 0, px, px); }, cB, 'source-over', cA, 'destination-out');

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.9 * t;
  ctx.drawImage(both, 0, 0);
  ctx.globalAlpha = 0.8 * t;
  ctx.drawImage(missed, 0, 0);
  ctx.globalAlpha = 0.75 * t; // 'Added' in the key: drawn where there is no land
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

/**
 * Crowd density print: every drawing adds one membership value per cell; the share of drawings
 * covering a cell picks one of five bands (darker = more agreement). The ink line is the edge of
 * cells covered by at least half the drawings, drawn only when there are 2+ drawings.
 */
export const composite = (
  ctx: CanvasRenderingContext2D,
  drawings: Shape[],
  v: View,
  w: number,
  opts: { res?: number; consensus?: boolean; lines?: boolean; h?: number; acetate?: boolean } = {}
) => {
  const n = drawings.length;
  if (!n) return;
  const h = opts.h ?? w;
  const rx = opts.res ?? 140;
  const ry = Math.max(8, Math.round((rx * h) / w));
  const box: Bounds = [-v.ox / v.k, -v.oy / v.k, (w - v.ox) / v.k, (h - v.oy) / v.k];
  const raw = new Float32Array(rx * ry);
  for (const d of drawings) {
    const g = rasterise(d, box, rx, ry);
    for (let i = 0; i < g.length; i++) raw[i]! += g[i]!;
  }
  // normalise + one soft 3×3 pass so band edges follow the crowd, not the raster grid
  const dens = new Float32Array(rx * ry);
  for (let y = 0; y < ry; y++) for (let x = 0; x < rx; x++) {
    let sum = 0, cnt = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= rx || Y >= ry) continue;
      const wgt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
      sum += raw[Y * rx + X]! * wgt;
      cnt += wgt;
    }
    dens[y * rx + x] = sum / cnt / n;
  }

  if (opts.acetate) {
    acetateLayers(ctx, drawings, v, n);
  } else {
    paintBands(ctx, dens, rx, ry, w, h, n);
  }

  if (opts.consensus !== false && n >= 2) {
    const segs = contour(dens, rx, ry, 0.5);
    const sx = w / rx, sy = h / ry;
    ctx.save();
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = Math.max(1.2, w / 300);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of segs) {
      ctx.moveTo((x0! + 0.5) * sx, (y0! + 0.5) * sy);
      ctx.lineTo((x1! + 0.5) * sx, (y1! + 0.5) * sy);
    }
    ctx.stroke();
    ctx.restore();
  }
};

/**
 * "Light table" print: every drawing is one translucent petrol acetate sheet with a thin edge,
 * multiplied over the water, so places where more people drew are visibly darker.
 * `upto` (0..1 per layer) lets a replay grow layers in.
 */
export const acetateLayers = (ctx: CanvasRenderingContext2D, drawings: Shape[], v: View, n = drawings.length, upto?: number[]) => {
  const alpha = Math.max(0.1, Math.min(0.5, 1.5 / (n + 2)));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  drawings.forEach((d, i) => {
    const a = upto ? upto[i] ?? 1 : 1;
    if (a <= 0) return;
    const path = new Path2D();
    for (const r of d) {
      for (let j = 0; j < r.length; j += 2) {
        const x = r[j]! * v.k + v.ox, y = r[j + 1]! * v.k + v.oy;
        if (j === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
    }
    ctx.globalAlpha = alpha * a;
    ctx.fillStyle = '#316B78';
    ctx.fill(path, 'evenodd');
    ctx.globalAlpha = Math.min(1, alpha * 1.6) * a;
    ctx.strokeStyle = '#184F64';
    ctx.lineWidth = 1;
    ctx.stroke(path);
  });
  ctx.restore();
};

const paintBands = (ctx: CanvasRenderingContext2D, dens: Float32Array, rx: number, ry: number, w: number, h: number, n: number) => {
  // paint bands at device resolution with bilinear sampling (smooth contours, flat matte fills)
  const dpr = ctx.getTransform().a || 1;
  const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
  const img = document.createElement('canvas');
  img.width = W;
  img.height = H;
  const g = img.getContext('2d')!;
  const data = g.createImageData(W, H);
  const at = (x: number, y: number) => dens[Math.max(0, Math.min(ry - 1, y)) * rx + Math.max(0, Math.min(rx - 1, x))]!;
  for (let Y = 0; Y < H; Y++) {
    const gy = ((Y + 0.5) / H) * ry - 0.5, y0 = Math.floor(gy), fy = gy - y0;
    for (let X = 0; X < W; X++) {
      const gx = ((X + 0.5) / W) * rx - 0.5, x0 = Math.floor(gx), fx = gx - x0;
      const val =
        at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
      if (val < 0.06) continue;
      const band = n === 1 ? (val >= 0.5 ? 4 : 1) : Math.min(4, Math.floor(val * 5));
      const [r, gg, b] = DENSITY_RGB[band]!;
      const o = (Y * W + X) * 4;
      data.data[o] = r;
      data.data[o + 1] = gg;
      data.data[o + 2] = b;
      data.data[o + 3] = 255;
    }
  }
  g.putImageData(data, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
};

/** View that frames the answer (and whatever is near it) for composite screens. */
export const frameFor = (mode: Mode, answer: Shape, px: number): View =>
  mode === 'fill' ? sheetView(px) : fitView(bounds(answer), px, 0.14);

export const shift = (s: Shape, dx: number, dy: number) => mapShape(s, (x, y) => [x + dx, y + dy]);
