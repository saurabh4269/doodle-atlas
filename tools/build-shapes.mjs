// Build-time geometry pipeline for Doodle Atlas.
//
// Input:  Natural Earth 1:50m countries (world-atlas@2, ISC) and US Census
//         state boundaries (us-atlas@3, ISC). Natural Earth is public domain.
// Output: src/server/data/shapes.json   answer outlines + neighbour context (SERVER ONLY)
//         src/shared/catalog.gen.ts      names, kinds and world placement (no outlines)
//
// Run: node tools/build-shapes.mjs   (only needed when the shape list changes)
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import { SCHEDULE } from './schedule.mjs';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const world = readJson('node_modules/world-atlas/countries-50m.json');
const us = readJson('node_modules/us-atlas/states-10m.json');

const countries = feature(world, world.objects.countries).features;
const states = feature(us, us.objects.states).features;

const FRAME = 1000;

// Web-Mercator-like projection in degrees (familiar from wall maps).
const merc = ([lon, lat]) => {
  const φ = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [lon, -(Math.log(Math.tan(Math.PI / 4 + φ / 2)) * 180) / Math.PI];
};

// Unwrap longitudes so rings that cross the antimeridian (Russia, Fiji) stay continuous.
const unwrap = (ring) => {
  const out = [];
  let shift = 0;
  for (let i = 0; i < ring.length; i++) {
    if (i) {
      const d = ring[i][0] - ring[i - 1][0];
      if (d > 180) shift -= 360;
      else if (d < -180) shift += 360;
    }
    out.push([ring[i][0] + shift, ring[i][1]]);
  }
  return out;
};
const ringsOf = (geom) =>
  (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []).map(
    (poly) => poly.map(unwrap)
  );

const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
};
const ringCentroid = (r) => {
  let x = 0, y = 0;
  for (const p of r) { x += p[0]; y += p[1]; }
  return [x / r.length, y / r.length];
};
const bboxOf = (rings) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

// Douglas–Peucker
const simplify = (pts, tol) => {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = dx === 0 && dy === 0
        ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay)
        : Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
};

// Sutherland–Hodgman clip of a ring to an axis-aligned box.
const clipRing = (ring, [x0, y0, x1, y1]) => {
  const edges = [
    (p) => p[0] >= x0, (p) => p[0] <= x1, (p) => p[1] >= y0, (p) => p[1] <= y1,
  ];
  const cut = [
    (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])],
    (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0],
    (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1],
  ];
  let out = ring;
  for (let e = 0; e < 4; e++) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i], prev = input[(i + input.length - 1) % input.length];
      const inC = edges[e](cur), inP = edges[e](prev);
      if (inC) { if (!inP) out.push(cut[e](prev, cur)); out.push(cur); }
      else if (inP) out.push(cut[e](prev, cur));
    }
    if (!out.length) break;
  }
  return out;
};

/** Main landmass plus nearby islands big enough to matter; drops overseas territories. */
const mainParts = (feat, minShare) => {
  const outers = ringsOf(feat.geometry).map((poly) => poly[0].map(merc));
  const sized = outers.map((r) => ({ r, a: ringArea(r), c: ringCentroid(r) })).sort((p, q) => q.a - p.a);
  const big = sized[0];
  const [bx0, by0, bx1, by1] = bboxOf([big.r]);
  const reach = Math.hypot(bx1 - bx0, by1 - by0) * 0.9;
  return sized
    .filter((p) => p.a >= big.a * minShare && Math.hypot(p.c[0] - big.c[0], p.c[1] - big.c[1]) <= reach)
    .map((p) => p.r);
};

const inside = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};

const findShape = (name, kind) => {
  const pool = kind === 'state' ? states : countries;
  const f = pool.find((x) => x.properties.name === name);
  if (!f) throw new Error(`No ${kind} named ${name}`);
  return f;
};

const quant = (ring) => ring.flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
const dedupe = (flat) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) {
    const n = out.length;
    if (n && out[n - 2] === flat[i] && out[n - 1] === flat[i + 1]) continue;
    out.push(flat[i], flat[i + 1]);
  }
  return out;
};

const shapes = {};
const catalog = {};
const usedIn = new Map();
for (const d of SCHEDULE) {
  const modes = usedIn.get(d.id) ?? new Set();
  modes.add(d.mode);
  usedIn.set(d.id, modes);
}

for (const [id, meta] of Object.entries(Object.fromEntries(SCHEDULE.map((d) => [d.id, d])))) {
  const feat = findShape(meta.name, meta.kind);
  const parts = mainParts(feat, meta.minShare ?? 0.004);
  const [x0, y0, x1, y1] = bboxOf(parts);
  const w = x1 - x0, h = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;

  // World placement for the personal atlas (Mercator degrees): area-weighted centroid + area.
  let A = 0, Cx = 0, Cy = 0;
  for (const r of parts) { const a = ringArea(r); const c = ringCentroid(r); A += a; Cx += c[0] * a; Cy += c[1] * a; }

  const fill = usedIn.get(id).has('fill');
  // Frame: square around the shape. Fill-the-gap leaves room for neighbours as context.
  const margin = fill ? 0.42 : 0.12;
  const side = Math.max(w, h) * (1 + 2 * margin);
  const fx0 = cx - side / 2, fy0 = cy - side / 2;
  const toFrame = ([x, y]) => [((x - fx0) / side) * FRAME, ((y - fy0) / side) * FRAME];
  const tol = 1.1; // frame units (of 1000)

  const target = parts
    .map((r) => dedupe(quant(simplify(r.map(toFrame), tol))))
    .filter((r) => r.length >= 8);

  const entry = { parts: target };
  const targetRings = parts.map((r) => r.map(toFrame));
  if (fill) {
    const box = [-20, -20, FRAME + 20, FRAME + 20];
    const pool = meta.kind === 'state'
      ? [...states, ...countries.filter((c) => c.properties.name !== 'United States of America')]
      : countries;
    const nb = [];
    for (const f of pool) {
      if (f === feat) continue;
      const rings = ringsOf(f.geometry)
        .map((poly) => poly[0].map(merc).map(toFrame))
        .filter((r) => { const [a, b, c, d] = bboxOf([r]); return c > box[0] && a < box[2] && d > box[1] && b < box[3]; })
        .map((r) => clipRing(simplify(r, tol), box))
        .filter((r) => r.length >= 3 && ringArea(r) > 6)
        // drop enclaves (Vatican, San Marino, Lesotho…): they would outline the answer
        .filter((r) => !targetRings.some((t) => inside(ringCentroid(r), t)))
        .map((r) => dedupe(quant(r)));
      if (rings.length) nb.push({ n: f.properties.name, p: rings });
    }
    entry.nb = nb;
  }
  shapes[id] = entry;
  catalog[id] = {
    name: meta.label ?? meta.name,
    kind: meta.kind,
    region: meta.region,
    cx: +(Cx / A).toFixed(2),
    cy: +(Cy / A).toFixed(2),
    area: +A.toFixed(3),
    // kilometres across the whole 1000-unit sheet at the frame's centre latitude (for the scale bar)
    km: Math.round(side * 111.32 * Math.cos((2 * Math.atan(Math.exp((-cy * Math.PI) / 180)) - Math.PI / 2))),
  };
}

fs.mkdirSync(path.join(root, 'src/server/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/server/data/shapes.json'), JSON.stringify(shapes));
const sched = SCHEDULE.map(({ id, mode }) => [id, mode]);
fs.writeFileSync(
  path.join(root, 'src/shared/catalog.gen.ts'),
  `// Generated by tools/build-shapes.mjs from Natural Earth (public domain) via world-atlas/us-atlas.\n` +
    `// Contains names and world placement only: never an outline (the answer stays on the server).\n` +
        `export type ShapeKind = 'country' | 'state';\n` +
    `export type Mode = 'fill' | 'blank' | 'boss';\n` +
    `export type ShapeInfo = { name: string; kind: ShapeKind; region: string; cx: number; cy: number; area: number; km: number };\n` +
    `export const SHAPES: Record<string, ShapeInfo> = ${JSON.stringify(catalog)};\n` +
    `export const SCHEDULE: [string, Mode][] = ${JSON.stringify(sched)};\n`
);
const size = fs.statSync(path.join(root, 'src/server/data/shapes.json')).size;
console.log(`${Object.keys(shapes).length} shapes, ${SCHEDULE.length} days, shapes.json ${(size / 1024).toFixed(0)} KB`);
for (const [id, s] of Object.entries(shapes)) {
  const pts = s.parts.reduce((n, r) => n + r.length / 2, 0);
  console.log(id.padEnd(16), String(s.parts.length).padStart(2), 'parts', String(pts).padStart(4), 'pts', s.nb ? `${s.nb.length} nb` : '');
}
