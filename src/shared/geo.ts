// Geometry shared by client and server. All coordinates live in a 0..1000
// square "sheet". A drawing is a list of closed rings, each a flat int array.

export type Ring = number[]; // [x0, y0, x1, y1, ...]
export type Shape = Ring[];

export const SHEET = 1000;
export const MAX_RINGS = 8;
export const MAX_POINTS_PER_RING = 96;

export const pack = (shape: Shape): string => shape.map((r) => r.join(',')).join(';');

/**
 * Stroke timing for the "Watch Reddit draw" replay. Per stroke: [t0, dur, d1, d2, ...]
 *  - t0: ms after the first touch of the drawing; dur: ms from pen down to pen up;
 *  - d1..: ms between consecutive points of that stroke (one fewer than its points), so the
 *    replay follows the player's real pencil speed. Older entries are just [t0, dur].
 * Appended to a packed drawing as "|t0,dur,d1,...;t0,dur,..." (unpack ignores it). Drawings
 * without timing replay at a uniform pace.
 */
export type Timing = number[][];
export const MAX_T0 = 10 * 60_000;
export const MAX_DUR = 2 * 60_000;
export const MAX_STEP = 5_000;

const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v))) : null;

/** Never trusted: wrong shapes drop the timing; bad per-point lists fall back to [t0, dur]. */
export const sanitiseTiming = (input: unknown, shape: Shape): Timing | null => {
  if (!Array.isArray(input) || input.length !== shape.length) return null;
  const out: Timing = [];
  let prev = 0;
  for (let k = 0; k < input.length; k++) {
    const t = input[k] as unknown;
    if (!Array.isArray(t) || t.length < 2) return null;
    const a = int(t[0], 0, MAX_T0), b = int(t[1], 1, MAX_DUR);
    if (a === null || b === null) return null;
    const t0 = Math.max(prev, a);
    prev = t0;
    const steps = t.length - 2;
    const pts = shape[k]!.length / 2;
    if (steps === pts - 1) {
      const d: number[] = [];
      for (let i = 2; i < t.length; i++) {
        const v = int(t[i], 0, MAX_STEP);
        if (v === null) break;
        d.push(v);
      }
      if (d.length === steps) {
        out.push([t0, b, ...d]);
        continue;
      }
    }
    out.push([t0, b]);
  }
  return out;
};

export const packWithTiming = (shape: Shape, timing: Timing | null): string =>
  timing ? `${pack(shape)}|${timing.map((t) => t.join(',')).join(';')}` : pack(shape);

export const unpackTiming = (s: string): Timing | null => {
  const tail = s.split('|')[1];
  if (!tail) return null;
  const t = tail.split(';').map((p) => p.split(',').map(Number));
  return t.every((x) => x.length >= 2 && x.every(Number.isFinite)) ? t : null;
};

export const unpack = (s: string): Shape =>
  s
    .split('|')[0]!
    .split(';')
    .filter(Boolean)
    .map((r) => r.split(',').map(Number));

export const ringArea = (r: Ring): number => {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    a += (r[j * 2]! + r[i * 2]!) * (r[j * 2 + 1]! - r[i * 2 + 1]!);
  }
  return Math.abs(a / 2);
};

export const shapeArea = (s: Shape): number => s.reduce((t, r) => t + ringArea(r), 0);

/** Polygon centroid of a ring (falls back to the vertex mean for degenerate rings). */
const ringCentroid = (r: Ring): [number, number, number] => {
  const n = r.length / 2;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const x0 = r[j * 2]!, y0 = r[j * 2 + 1]!, x1 = r[i * 2]!, y1 = r[i * 2 + 1]!;
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) {
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += r[i * 2]!; sy += r[i * 2 + 1]!; }
    return [sx / n, sy / n, 0];
  }
  return [cx / (3 * a), cy / (3 * a), Math.abs(a / 2)];
};

export const shapeCentroid = (s: Shape): [number, number] => {
  let A = 0, X = 0, Y = 0;
  for (const r of s) {
    const [x, y, a] = ringCentroid(r);
    A += a; X += x * a; Y += y * a;
  }
  if (A === 0) return [SHEET / 2, SHEET / 2];
  return [X / A, Y / A];
};

export type Bounds = [number, number, number, number];

export const bounds = (...shapes: Shape[]): Bounds => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const r of s) for (let i = 0; i < r.length; i += 2) {
    const x = r[i]!, y = r[i + 1]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

export const mapShape = (s: Shape, f: (x: number, y: number) => [number, number]): Shape =>
  s.map((r) => {
    const out: number[] = [];
    for (let i = 0; i < r.length; i += 2) out.push(...f(r[i]!, r[i + 1]!));
    return out;
  });

/** Move `s` so its centroid and area match `like` (used for blank-page scoring and the reveal). */
export const alignTo = (s: Shape, like: Shape): Shape => {
  const [cx, cy] = shapeCentroid(s);
  const [tx, ty] = shapeCentroid(like);
  const k = Math.sqrt(shapeArea(like) / Math.max(1e-6, shapeArea(s)));
  return mapShape(s, (x, y) => [tx + (x - cx) * k, ty + (y - cy) * k]);
};

/** Normalise to a standard placement: centroid at sheet centre, area = 12% of the sheet. */
export const normalise = (s: Shape): Shape => {
  const [cx, cy] = shapeCentroid(s);
  const k = Math.sqrt((SHEET * SHEET * 0.12) / Math.max(1e-6, shapeArea(s)));
  return mapShape(s, (x, y) => [SHEET / 2 + (x - cx) * k, SHEET / 2 + (y - cy) * k]);
};

/** Even-odd scanline fill of every ring, OR'd together, into a w×h grid over `b`. */
export const rasterise = (s: Shape, b: Bounds, w: number, h: number): Uint8Array => {
  const grid = new Uint8Array(w * h);
  const sx = w / Math.max(1e-6, b[2] - b[0]);
  const sy = h / Math.max(1e-6, b[3] - b[1]);
  for (const r of s) {
    const n = r.length / 2;
    if (n < 3) continue;
    const ring = new Uint8Array(w * h);
    const xs: number[] = [];
    for (let row = 0; row < h; row++) {
      const y = b[1] + (row + 0.5) / sy;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = r[i * 2 + 1]!, yj = r[j * 2 + 1]!;
        if (yi > y !== yj > y) {
          const xi = r[i * 2]!, xj = r[j * 2]!;
          xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k]! - b[0]) * sx - 0.5));
        const c1 = Math.min(w - 1, Math.floor((xs[k + 1]! - b[0]) * sx - 0.5));
        for (let c = c0; c <= c1; c++) ring[row * w + c] = 1;
      }
    }
    for (let i = 0; i < grid.length; i++) grid[i]! |= ring[i]!;
  }
  return grid;
};

export type ScoreResult = {
  /** Intersection over union, 0..1 */
  iou: number;
  /** Where the error is: share of missed (answer not drawn) and extra (drawn, not answer) area per compass side. */
  missed: Side;
  extra: Side;
  /** Missed/extra area per 8-way compass sector (n, ne, e, se, s, sw, w, nw), as shares of the answer area. */
  missed8?: number[];
  extra8?: number[];
  /** Answer parts (islands) of real size that the drawing barely touched, by compass sector from the centre. */
  islandsMissed?: number[];
  /** Share of the answer's area in the islands listed in islandsMissed. */
  islandsArea?: number;
};
export type Side = { n: number; s: number; e: number; w: number; total: number };

const RES = 128;

/** IoU of a drawing against the answer. `inPlace` = fill mode; otherwise both are normalised first. */
export const scoreDrawing = (drawing: Shape, answer: Shape, inPlace: boolean): ScoreResult => {
  const a = inPlace ? drawing : normalise(drawing);
  const t = inPlace ? answer : normalise(answer);
  const b = bounds(a, t);
  const side = Math.max(b[2] - b[0], b[3] - b[1]);
  const cxm = (b[0] + b[2]) / 2, cym = (b[1] + b[3]) / 2;
  const box: Bounds = [cxm - side / 2, cym - side / 2, cxm + side / 2, cym + side / 2];
  const A = rasterise(a, box, RES, RES);
  const T = rasterise(t, box, RES, RES);
  const [tcx, tcy] = shapeCentroid(t);
  const gx = ((tcx - box[0]) / side) * RES, gy = ((tcy - box[1]) / side) * RES;
  let inter = 0, uni = 0;
  const missed: Side = { n: 0, s: 0, e: 0, w: 0, total: 0 };
  const extra: Side = { n: 0, s: 0, e: 0, w: 0, total: 0 };
  const missed8 = new Array(8).fill(0) as number[];
  const extra8 = new Array(8).fill(0) as number[];
  let tArea = 0;
  for (let row = 0; row < RES; row++) for (let col = 0; col < RES; col++) {
    const i = row * RES + col;
    const p = A[i]!, q = T[i]!;
    if (p && q) inter++;
    if (p || q) uni++;
    if (q) tArea++;
    if (p !== q) {
      const bucket = q ? missed : extra;
      const dx = col + 0.5 - gx, dy = row + 0.5 - gy;
      if (Math.abs(dx) > Math.abs(dy)) bucket[dx > 0 ? 'e' : 'w']++;
      else bucket[dy > 0 ? 's' : 'n']++;
      bucket.total++;
      (q ? missed8 : extra8)[sector(dx, dy)]!++;
    }
  }
  // Islands: answer rings of real size (>= 2% of the answer) that the drawing covers < 20% of.
  let islandsMissed: number[] = [];
  let islandAreas: number[] = [];
  let islandMasks: Uint8Array[] = [];
  let significant = 0;
  if (t.length > 1) {
    for (const ring of t) {
      const R = rasterise([ring], box, RES, RES);
      let area = 0, hit = 0, sx = 0, sy = 0;
      for (let i = 0; i < R.length; i++) {
        if (!R[i]) continue;
        area++;
        if (A[i]) hit++;
        sx += (i % RES) + 0.5;
        sy += Math.floor(i / RES) + 0.5;
      }
      if (area >= tArea * 0.02) significant++;
      if (area >= tArea * 0.02 && area < tArea * 0.6 && hit < area * 0.2) {
        islandsMissed.push(sector(sx / area - gx, sy / area - gy));
        islandAreas.push(area);
        islandMasks.push(R);
      }
    }
    // Only call an island "left out" when the player drew fewer pieces than the map has; a shifted
    // or resized drawing also misses islands, but that's a different mistake.
    const keepN = Math.max(0, significant - drawing.length);
    islandsMissed = islandsMissed.slice(0, keepN);
    islandAreas = islandAreas.slice(0, keepN);
    islandMasks = islandMasks.slice(0, keepN);
    // the missed sectors describe the mainland; skipped islands are reported on their own
    for (const R of islandMasks)
      for (let i = 0; i < R.length; i++)
        if (R[i] && !A[i]) missed8[sector((i % RES) + 0.5 - gx, Math.floor(i / RES) + 0.5 - gy)]!--;
  }
  const norm = (v: number[]) => v.map((x) => (tArea ? x / tArea : 0));
  return { iou: uni ? inter / uni : 0, missed, extra, missed8: norm(missed8), extra8: norm(extra8), islandsMissed, islandsArea: tArea ? islandAreas.reduce((x, y) => x + y, 0) / tArea : 0 };
};

/** 0 = north, clockwise in 45° sectors (screen y points south). */
const sector = (dx: number, dy: number): number => ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;
const DIR8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const argmax = (v: number[]) => v.reduce((m, x, i) => (x > v[m]! ? i : m), 0);

const SIDE_NAME = { n: 'north', s: 'south', e: 'east', w: 'west' } as const;
const worst = (s: Side): keyof typeof SIDE_NAME =>
  (['n', 's', 'e', 'w'] as const).reduce((m, k) => (s[k] > s[m] ? k : m), 'n');

/** A short, honest verdict computed from where the error sits. */
export const verdict = (r: ScoreResult): string => {
  const pct = Math.round(r.iou * 100);
  if (pct >= 85) return 'Cartographer-grade. Frame it.';
  const lead =
    pct >= 72 ? 'Strong outline.' : pct >= 58 ? 'Recognisable.' : pct >= 40 ? 'The gist is there.' : pct >= 20 ? 'Bold interpretation.' : 'A new country is born.';
  if (!r.missed8 || !r.extra8) {
    const missedMore = r.missed.total >= r.extra.total;
    const side = SIDE_NAME[worst(missedMore ? r.missed : r.extra)];
    return `${lead} ${missedMore ? `You lost a chunk of the ${side}.` : `Too much going on in the ${side}.`}`;
  }
  // Name the single biggest mistake, in compass terms. Islands lead only when they are the biggest miss.
  const islands = r.islandsMissed ?? [];
  const islandShare = r.islandsArea ?? 0;
  const s3 = (v: number[]) => v.map((_, i) => v[(i + 7) % 8]! + v[i]! + v[(i + 1) % 8]!);
  const M3 = s3(r.missed8), E3 = s3(r.extra8);
  const m = argmax(M3), e = argmax(E3);
  const mv = M3[m]!, ev = E3[e]!;
  const totalExtra = r.extra8.reduce((a, b) => a + b, 0);
  const totalMissed = r.missed8.reduce((a, b) => a + b, 0);
  const islandWord = islands.length === 1 ? `the island to the ${DIR8[islands[0]!]}` : `${islands.length === 2 ? 'both' : islands.length} islands`;
  if (islands.length && islandShare >= ev && islandShare >= mv) {
    return `${lead} ${islands.length === 1 ? `You left out ${islandWord}.` : `You skipped ${islandWord}; the mainland is close.`}`;
  }
  let detail: string;
  if (mv > 0.08 && ev > 0.08 && Math.abs(((m - e + 8) % 8) - 4) <= 1) detail = `Right idea, drifted ${DIR8[e]}: the ${DIR8[m]} edge went missing.`;
  else if (totalExtra > totalMissed * 1.6 && ev < totalExtra * 0.6) detail = 'Drawn too big all round.';
  else if (totalMissed > totalExtra * 1.6 && mv < totalMissed * 0.6) detail = 'Drawn too small all round.';
  else if (totalExtra > totalMissed * 1.6) detail = ev > 0.25 ? `Way too much ${DIR8[e]}: it spilled well past the real coast.` : `Drawn too big: the ${DIR8[e]} spilled past the real coast.`;
  else if (totalMissed > totalExtra * 1.6) detail = mv > 0.2 ? `The ${DIR8[m]} went missing.` : `Drawn too small, mostly in the ${DIR8[m]}.`;
  else detail = ev >= mv ? `The ${DIR8[e]} bulged out past the coast.` : `The ${DIR8[m]} coast came up short.`;
  if (islands.length) detail += islands.length === 1 ? ` And ${islandWord} is missing.` : ` And ${islandWord} are missing.`;
  return `${lead} ${detail}`;
};

/** Validates and cleans an untrusted drawing. Returns null if unusable. */
export const sanitise = (input: unknown): Shape | null => {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_RINGS) return null;
  const out: Shape = [];
  for (const r of input) {
    if (!Array.isArray(r) || r.length < 6 || r.length > MAX_POINTS_PER_RING * 2 || r.length % 2) return null;
    const ring: number[] = [];
    for (const v of r) {
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      ring.push(Math.max(-50, Math.min(SHEET + 50, Math.round(v))));
    }
    out.push(ring);
  }
  if (shapeArea(out) < SHEET * SHEET * 0.004) return null;
  return out;
};

/** Douglas–Peucker + even resampling so a stroke fits MAX_POINTS_PER_RING. */
export const simplifyRing = (pts: [number, number][], maxPts = MAX_POINTS_PER_RING): Ring => {
  let tol = 1.5;
  const dp = (p: [number, number][], t: number) => {
    if (p.length < 4) return p;
    const keep = new Uint8Array(p.length);
    keep[0] = keep[p.length - 1] = 1;
    const st: [number, number][] = [[0, p.length - 1]];
    while (st.length) {
      const [a, b] = st.pop()!;
      const [ax, ay] = p[a]!, [bx, by] = p[b]!;
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      let best = -1, bi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = len === 0 ? Math.hypot(p[i]![0] - ax, p[i]![1] - ay) : Math.abs((p[i]![0] - ax) * dy - (p[i]![1] - ay) * dx) / len;
        if (d > best) { best = d; bi = i; }
      }
      if (best > t) { keep[bi] = 1; st.push([a, bi], [bi, b]); }
    }
    return p.filter((_, i) => keep[i]);
  };
  let out = dp(pts, tol);
  while (out.length > maxPts) { tol *= 1.4; out = dp(pts, tol); }
  return out.flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
};
