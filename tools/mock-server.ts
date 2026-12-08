// LOCAL TEST HARNESS ONLY. Serves dist/client and fakes /api/* with real scoring and an
// in-memory store, seeded with synthetic "players" so the composite can be eyeballed.
// Nothing here ships: the Devvit server (src/server) is the real backend.
// Run: node --import ./tests/resolve-ts.mjs --experimental-strip-types tools/mock-server.ts [day] [--fresh] [--seed=N] [--logged-out]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { addDays, kindLabel, puzzleFor } from '../src/shared/day.ts';
import { mapShape, pack, packWithTiming, sanitise, sanitiseTiming, scoreDrawing, shapeCentroid, unpack, verdict, type Shape } from '../src/shared/geo.ts';

const root = path.resolve(import.meta.dirname, '../dist/client');
const shapes = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../src/server/data/shapes.json'), 'utf8'));
const day = process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? '2026-12-08';
const fresh = process.argv.includes('--fresh');
let loggedOut = process.argv.includes('--logged-out');
const claims = new Map<string, Row>();
const ME = 'demo_mapmaker';

type Row = { u: string; s: number; d: string; lol: number; aim: number };
const store = new Map<string, Map<string, Row>>();

let seed = 42;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
/** A wobbly, distorted version of the answer: plausible human error. */
const wobble = (s: Shape, amt: number, inPlace: boolean): Shape => {
  const [cx, cy] = shapeCentroid(s);
  const sx = 1 + (rnd() - 0.5) * amt, sy = 1 + (rnd() - 0.5) * amt;
  const dx = inPlace ? (rnd() - 0.5) * 60 * amt : 0, dy = inPlace ? (rnd() - 0.5) * 60 * amt : 0;
  const ph = rnd() * 6;
  return mapShape([s[0]!], (x, y) => {
    const w = Math.sin(y / 60 + ph) * 18 * amt;
    return [Math.round(cx + (x - cx) * sx + dx + w), Math.round(cy + (y - cy) * sy + dy)];
  }).map((r) => r.filter((_, i) => i % 4 < 2 || i % 8 < 4));
};
const NAMES = ['atlas_annie', 'cartographer_carl', 'lost_in_lisbon', 'mercator_fan', 'boot_scooter', 'graticule_gal', 'sepia_sam', 'compass_kid', 'tectonic_ted', 'meridian_mo', 'isthmus_ike', 'fjord_focus'];
const seedDay = (d: string, n: number) => {
  const m = new Map<string, Row>();
  if (n <= 0) return m;
  const p = puzzleFor(d);
  const ans: Shape = shapes[p.id].parts;
  for (let i = 0; i < n; i++) {
    const amt = 0.15 + rnd() * 0.9;
    const dr = wobble(ans, amt, p.mode === 'fill');
    const s = Math.round(scoreDrawing(dr, ans, p.mode === 'fill').iou * 1000);
    m.set(`t2_${i}`, { u: NAMES[i % NAMES.length]! + (i >= NAMES.length ? i : ''), s, d: pack(dr), lol: Math.floor(rnd() * 6), aim: Math.floor(rnd() * 4) });
  }
  return m;
};
const seedArg = process.argv.find((x) => x.startsWith('--seed='));
store.set(day, seedDay(day, fresh ? 0 : seedArg ? Number(seedArg.slice(7)) : 37));
store.set(addDays(day, -1), seedDay(addDays(day, -1), 52));

const stats = (d: string) => {
  const rows = [...(store.get(d)?.values() ?? [])];
  return { players: rows.length, avg: rows.length ? Math.round(rows.reduce((t, r) => t + r.s, 0) / rows.length) / 10 : null };
};
const percentile = (d: string, s: number) => {
  const rows = [...(store.get(d)?.values() ?? [])];
  if (rows.length <= 1) return null;
  return Math.round((rows.filter((r) => r.s < s).length / (rows.length - 1)) * 100);
};
const header = (d: string) => {
  const p = puzzleFor(d);
  return { day: d, number: p.number, id: p.id, name: p.shape.name, kindLabel: kindLabel(p.shape), mode: p.mode, isToday: d === (process.argv.includes('--archive') ? addDays(day, 1) : day) };
};
const card = (d: string, owner: string, r: Row) => ({ owner, username: r.u, score: r.s / 10, drawing: r.d, lol: r.lol, aim: r.aim, voted: [], mine: owner === 'me' });
const me = { streak: 3, best: 5, played: 4, avg: 61.2 };
const reveal = (d: string, r: Row, counted: boolean) => {
  const p = puzzleFor(d);
  const ans: Shape = shapes[p.id].parts;
  const res = scoreDrawing(unpack(r.d), ans, p.mode === 'fill');
  return { score: r.s / 10, verdict: verdict(res), answer: pack(ans), drawing: r.d, counted, saved: !loggedOut, percentile: percentile(d, r.s), ...stats(d), me: loggedOut ? null : me };
};
const gallery = (d: string) => {
  const rows = [...(store.get(d)?.entries() ?? [])];
  const avg = stats(d).avg ?? 100;
  const byScore = [...rows].sort((a, b) => b[1].s - a[1].s);
  const top = byScore.slice(0, 3);
  const shame = byScore.filter(([, r]) => r.s >= 30 && r.s / 10 < avg).slice(-12).sort((a, b) => b[1].lol - a[1].lol).slice(0, 4);
  const fresh = rows.slice(-6).filter(([o]) => !top.some(([t]) => t === o) && !shame.some(([t]) => t === o));
  return { top: top.map(([o, r]) => card(d, o, r)), shame: shame.map(([o, r]) => card(d, o, r)), fresh: fresh.map(([o, r]) => card(d, o, r)) };
};

const json = (res: http.ServerResponse, body: unknown, code = 200) => {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};
const body = (req: http.IncomingMessage) =>
  new Promise<any>((ok) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => ok(b ? JSON.parse(b) : {}));
  });

http
  .createServer(async (req, res) => {
    const url = (req.url ?? '/').split('?')[0]!;
    const p = puzzleFor(day);
    const mine = store.get(day)!.get('me');
    if (url === '/api/init') {
      const y = addDays(day, -1);
      const g = gallery(y);
      return json(res, {
        type: 'init', ...header(day), username: loggedOut ? null : ME, isMod: true,
        neighbours: p.mode === 'fill' ? (shapes[p.id].nb ?? []).map((n: any) => ({ n: n.n, p: pack(n.p) })) : [],
        ...stats(day), mine: mine ? reveal(day, mine, true) : null, me: loggedOut ? null : me, commented: false, todayPost: null,
        yesterday: { ...header(y), ...stats(y), answer: pack(shapes[puzzleFor(y).id].parts), drawings: [...store.get(y)!.values()].map((r) => r.d), top: g.top[0] ?? null, shame: g.shame[0] ?? null },
      });
    }
    if (url === '/api/card') {
      const y = addDays(day, -1);
      return json(res, { type: 'card', ...header(day), ...stats(day), myScore: mine ? mine.s / 10 : null, yesterday: { ...header(y), players: stats(y).players, answer: pack(shapes[puzzleFor(y).id].parts), drawings: [...store.get(y)!.values()].map((r) => r.d).slice(0, 60) } });
    }
    if (url === '/api/submit') {
      const b = await body(req);
      const dr = sanitise(b.drawing);
      if (!dr) return json(res, { status: 'error', message: 'That drawing is too small or not closed. Try a bigger outline.' }, 400);
      const ans: Shape = shapes[p.id].parts;
      const s = Math.round(scoreDrawing(dr, ans, p.mode === 'fill').iou * 1000);
      const row: Row = { u: ME, s, d: packWithTiming(dr, sanitiseTiming(b.timing, dr)), lol: 0, aim: 0 };
      const first = !mine && !loggedOut;
      if (first) store.get(day)!.set('me', row);
      await new Promise((ok) => setTimeout(ok, 350));
      let claim: string | undefined;
      if (loggedOut) claims.set((claim = `${Math.random().toString(16).slice(2, 10)}-0000-0000-0000-000000000000`), row);
      return json(res, { type: 'submit', ...reveal(day, row, first), ...(claim ? { claim } : {}) });
    }
    if (url === '/__login') {
      loggedOut = false; // simulate Reddit's login reload
      return json(res, { ok: true });
    }
    if (url === '/api/claim') {
      const b = await body(req);
      const held = claims.get(b.claim);
      claims.delete(b.claim);
      const claimed = !!held && !mine && !loggedOut;
      if (claimed) store.get(day)!.set('me', held);
      const now = store.get(day)!.get('me');
      return json(res, { type: 'claim', claimed, mine: now ? reveal(day, now, true) : null });
    }
    if (url === '/api/crowd') {
      const rows = [...store.get(day)!.values()];
      return json(res, { type: 'crowd', ...stats(day), sampled: rows.length, answer: pack(shapes[p.id].parts), drawings: rows.map((r) => r.d), mine: mine?.d ?? null });
    }
    if (url === '/api/gallery') return json(res, { type: 'gallery', answer: pack(shapes[p.id].parts), ...gallery(day) });
    if (url === '/api/atlas') {
      const entries = [];
      for (let i = 5; i >= 1; i--) {
        const d = addDays(day, -i);
        const q = puzzleFor(d);
        if (q.number < 1) continue;
        const ans: Shape = shapes[q.id].parts;
        const dr = wobble(ans, 0.3 + rnd() * 0.5, q.mode === 'fill');
        entries.push({ day: d, id: q.id, name: q.shape.name, score: Math.round(scoreDrawing(dr, ans, q.mode === 'fill').iou * 1000) / 10, drawing: pack(dr), answer: pack(ans), mode: q.mode });
      }
      if (mine) entries.push({ day, id: p.id, name: p.shape.name, score: mine.s / 10, drawing: mine.d, answer: pack(shapes[p.id].parts), mode: p.mode });
      return json(res, { type: 'atlas', entries, me });
    }
    if (url === '/api/comment-preview') return json(res, { line: `🗺️ I drew ${p.shape.name} from memory: **${mine ? mine.s / 10 : 0}%**. (Doodle Atlas #${p.number})` });
    if (url.startsWith('/api/')) {
      await body(req);
      return json(res, { ok: true });
    }
    const f = path.join(root, url === '/' ? 'game.html' : url);
    if (!f.startsWith(root) || !fs.existsSync(f)) {
      res.statusCode = 404;
      return res.end();
    }
    const ext = path.extname(f);
    res.setHeader('content-type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' } as Record<string, string>)[ext] ?? 'application/octet-stream');
    res.end(fs.readFileSync(f));
  })
  .listen(5183, () => console.log(`mock on http://localhost:5183 (day ${day}${fresh ? ', fresh' : ''}${loggedOut ? ', logged out' : ''})`));
