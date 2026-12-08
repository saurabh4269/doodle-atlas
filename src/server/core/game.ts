import { redis } from '@devvit/web/server';
import type { AtlasEntry, GalleryCard, MeStats, Packed } from '../../shared/api';
import { addDays, puzzleFor } from '../../shared/day';

// Redis layout (per subreddit installation):
//   dr:{day}            hash   userId -> JSON StoredDrawing (first play of the day)
//   sc:{day}            zset   userId -> score*10
//   seq:{day}           zset   userId -> submit time (ms)
//   sum:{day}           hash   n, total (score*10)
//   cmp:{day}           hash   userId -> packed drawing (first 400 only: the composite sample)
//   rx:{day}:{owner}    hash   lol, aim, rep counters
//   v:{day}:{voter}     hash   "{owner}:{kind}" -> 1 (one reaction each)
//   hid:{day}           hash   owner -> 'reported' | 'removed'
//   u:{userId}          hash   streak, best, last, played, total
//   atlas:{userId}      hash   day -> JSON {s, d}
//   post:{day}          string post id;  pin:{postId} string pinned prompt comment id
//   mod:{username}      string '1' | '0' (10 min cache)

export type StoredDrawing = { u: string; s: number; d: Packed; t: number; c?: 1 };

const COMPOSITE_CAP = 400;
const DAY_TTL = 60 * 60 * 24 * 120; // keep a day's data ~4 months

export const readDrawing = async (day: string, userId: string): Promise<StoredDrawing | null> => {
  const raw = await redis.hGet(`dr:${day}`, userId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredDrawing;
  } catch {
    return null;
  }
};

export const dayStats = async (day: string): Promise<{ players: number; avg: number | null }> => {
  const h = await redis.hGetAll(`sum:${day}`);
  const n = Number(h?.n ?? 0);
  const total = Number(h?.total ?? 0);
  return { players: n, avg: n ? Math.round(total / n) / 10 : null };
};

/** Share of other players this score beats (0..100), or null when you're alone. */
export const percentileOf = async (day: string, userId: string): Promise<number | null> => {
  const [rank, n] = await Promise.all([redis.zRank(`sc:${day}`, userId), redis.zCard(`sc:${day}`)]);
  if (rank === undefined || rank === null || n <= 1) return null;
  return Math.round((rank / (n - 1)) * 100);
};

export const getMe = async (userId: string): Promise<MeStats | null> => {
  const h = await redis.hGetAll(`u:${userId}`);
  if (!h || !h.played) return null;
  const played = Number(h.played);
  return {
    streak: Number(h.streak ?? 0),
    best: Number(h.best ?? 0),
    played,
    avg: played ? Math.round(Number(h.total ?? 0) / played) / 10 : 0,
  };
};

/** Records a first play. Returns false if this user already has a drawing for the day. */
export const recordFirstPlay = async (
  day: string,
  userId: string,
  username: string,
  score10: number,
  drawing: Packed,
  now: number,
  countsForStreak: boolean
): Promise<boolean> => {
  const stored: StoredDrawing = { u: username, s: score10, d: drawing, t: now };
  // hSetNX makes "first submission counts" race-safe.
  const created = await redis.hSetNX(`dr:${day}`, userId, JSON.stringify(stored));
  if (!created) return false;

  await Promise.all([
    redis.zAdd(`sc:${day}`, { member: userId, score: score10 }),
    redis.zAdd(`seq:${day}`, { member: userId, score: now }),
    redis.hIncrBy(`sum:${day}`, 'n', 1),
    redis.hIncrBy(`sum:${day}`, 'total', score10),
    redis.hSet(`atlas:${userId}`, { [day]: JSON.stringify({ s: score10, d: drawing }) }),
  ]);
  if ((await redis.hLen(`cmp:${day}`)) < COMPOSITE_CAP) {
    await redis.hSet(`cmp:${day}`, { [userId]: drawing });
  }
  await Promise.all(
    [`dr:${day}`, `sc:${day}`, `seq:${day}`, `sum:${day}`, `cmp:${day}`].map((k) => redis.expire(k, DAY_TTL))
  );

  const key = `u:${userId}`;
  const h = (await redis.hGetAll(key)) ?? {};
  let streak = Number(h.streak ?? 0);
  let best = Number(h.best ?? 0);
  const update: Record<string, string> = {
    played: String(Number(h.played ?? 0) + 1),
    total: String(Number(h.total ?? 0) + score10),
  };
  if (countsForStreak && h.last !== day) {
    streak = h.last === addDays(day, -1) ? streak + 1 : 1;
    best = Math.max(best, streak);
    update.streak = String(streak);
    update.best = String(best);
    update.last = day;
  }
  await redis.hSet(key, update);
  return true;
};

export const hiddenSet = async (day: string): Promise<Record<string, string>> =>
  (await redis.hGetAll(`hid:${day}`)) ?? {};

/** Composite sample: up to 400 drawings, minus hidden ones. */
export const compositeDrawings = async (day: string): Promise<{ owner: string; d: Packed }[]> => {
  const [all, hidden] = await Promise.all([redis.hGetAll(`cmp:${day}`), hiddenSet(day)]);
  return Object.entries(all ?? {})
    .filter(([owner]) => !hidden[owner])
    .map(([owner, d]) => ({ owner, d }));
};

const card = async (day: string, owner: string, viewer: string | null): Promise<GalleryCard | null> => {
  const [stored, rx, votes] = await Promise.all([
    readDrawing(day, owner),
    redis.hGetAll(`rx:${day}:${owner}`),
    viewer ? redis.hGetAll(`v:${day}:${viewer}`) : Promise.resolve({} as Record<string, string>),
  ]);
  if (!stored) return null;
  const voted: ('lol' | 'aim')[] = [];
  if (votes?.[`${owner}:lol`]) voted.push('lol');
  if (votes?.[`${owner}:aim`]) voted.push('aim');
  return {
    owner,
    username: stored.u,
    score: stored.s / 10,
    drawing: stored.d,
    lol: Number(rx?.lol ?? 0),
    aim: Number(rx?.aim ?? 0),
    voted,
    mine: owner === viewer,
  };
};

const cards = async (day: string, owners: string[], viewer: string | null): Promise<GalleryCard[]> =>
  (await Promise.all(owners.map((o) => card(day, o, viewer)))).filter((c): c is GalleryCard => !!c);

export const gallery = async (day: string, viewer: string | null) => {
  const hidden = await hiddenSet(day);
  const visible = (rows: { member: string }[]) => rows.map((r) => r.member).filter((m) => !hidden[m]);

  const [topRows, freshRows, lowRows] = await Promise.all([
    redis.zRange(`sc:${day}`, 0, 5, { by: 'rank', reverse: true }),
    redis.zRange(`seq:${day}`, 0, 9, { by: 'rank', reverse: true }),
    // Hall of Shame candidates: the lowest scores, ignoring near-empty scribbles (< 3%).
    redis.zRange(`sc:${day}`, 30, 1000, { by: 'score', limit: { offset: 0, count: 12 } }),
  ]);
  const topIds = visible(topRows).slice(0, 3);
  const lowIds = visible(lowRows).filter((id) => !topIds.includes(id));
  const freshIds = visible(freshRows).filter((id) => !topIds.includes(id)).slice(0, 6);

  const [top, fresh, low] = await Promise.all([
    cards(day, topIds, viewer),
    cards(day, freshIds, viewer),
    cards(day, lowIds, viewer),
  ]);
  // Only drawings below the day's average belong in the Hall of Shame; rank by 😂 then by score.
  const { avg } = await dayStats(day);
  const shame = low
    .filter((c) => avg === null || c.score < avg)
    .sort((a, b) => b.lol - a.lol || a.score - b.score)
    .slice(0, 4);
  return { top, fresh: fresh.filter((c) => !shame.some((s) => s.owner === c.owner)), shame };
};

export const topAndShame = async (day: string) => {
  const g = await gallery(day, null);
  return { top: g.top[0] ?? null, shame: g.shame[0] ?? null };
};

/** One reaction of each kind per voter per drawing. Returns the new count. */
export const react = async (day: string, voter: string, owner: string, kind: 'lol' | 'aim') => {
  const flag = `${owner}:${kind}`;
  const first = await redis.hSetNX(`v:${day}:${voter}`, flag, '1');
  await redis.expire(`v:${day}:${voter}`, DAY_TTL);
  if (!first) return { added: false };
  await redis.hIncrBy(`rx:${day}:${owner}`, kind, 1);
  await redis.expire(`rx:${day}:${owner}`, DAY_TTL);
  return { added: true };
};

export const REPORT_HIDE_AT = 3;

export const report = async (day: string, voter: string, owner: string) => {
  const first = await redis.hSetNX(`v:${day}:${voter}`, `${owner}:rep`, '1');
  if (!first) return;
  const n = await redis.hIncrBy(`rx:${day}:${owner}`, 'rep', 1);
  if (n >= REPORT_HIDE_AT) await redis.hSetNX(`hid:${day}`, owner, 'reported');
};

export const removeDrawing = async (day: string, owner: string) => {
  await redis.hSet(`hid:${day}`, { [owner]: 'removed' });
  await redis.hDel(`cmp:${day}`, [owner]);
};

export const atlasFor = async (userId: string): Promise<AtlasEntry[]> => {
  const h = (await redis.hGetAll(`atlas:${userId}`)) ?? {};
  const out: AtlasEntry[] = [];
  for (const [day, raw] of Object.entries(h)) {
    try {
      const { s, d } = JSON.parse(raw) as { s: number; d: Packed };
      const p = puzzleFor(day);
      out.push({ day, id: p.id, name: p.shape.name, score: s / 10, drawing: d });
    } catch {
      // skip a corrupt entry rather than break the map
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
};

export const markCommented = async (day: string, userId: string) => {
  const stored = await readDrawing(day, userId);
  if (!stored) return;
  await redis.hSet(`dr:${day}`, { [userId]: JSON.stringify({ ...stored, c: 1 }) });
};
