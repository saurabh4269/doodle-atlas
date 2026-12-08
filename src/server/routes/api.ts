import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  AtlasResponse,
  ClaimRequest,
  ClaimResponse,
  CardResponse,
  CommentRequest,
  CommentResponse,
  CrowdResponse,
  DayHeader,
  ErrorResponse,
  GalleryResponse,
  InitResponse,
  OwnerRequest,
  ReactRequest,
  Reveal,
  SubmitRequest,
  SubmitResponse,
  YesterdayInfo,
} from '../../shared/api';
import { addDays, isDayKey, kindLabel, MODE_LABEL, plateNumber, puzzleFor, todayKey } from '../../shared/day';
import { pack, packWithTiming, sanitise, sanitiseTiming, scoreDrawing, unpack, verdict } from '../../shared/geo';
import { answerFor, neighboursFor } from '../core/shapes';
import {
  atlasFor,
  compositeDrawings,
  dayStats,
  gallery,
  getMe,
  markCommented,
  percentileOf,
  react,
  readDrawing,
  recordFirstPlay,
  removeDrawing,
  report,
  topAndShame,
} from '../core/game';
import { createDailyPostIfMissing, pinPrompt } from '../core/post';

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ status: 'error', message });
const now = (): number => Date.now();
const CLAIM_TTL = 2 * 24 * 3600;
const claimKey = (id: string) => `claim:${id}`;
const newClaimId = (): string => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${h()}${h()}-${h()}-${h()}-${h()}-${h()}${h()}${h()}`;
};

/** The plate day for this post (postData.day). Old/unknown posts fall back to today. */
const postDay = (): string => {
  const data = context.postData as { day?: unknown } | undefined;
  return isDayKey(data?.day) && plateNumber(data.day) >= 1 ? data.day : todayKey();
};

const header = (day: string): DayHeader => {
  const p = puzzleFor(day);
  return {
    day,
    number: p.number,
    id: p.id,
    name: p.shape.name,
    kindLabel: kindLabel(p.shape),
    mode: p.mode,
    isToday: day === todayKey(),
  };
};

const isModerator = async (username: string | null): Promise<boolean> => {
  if (!username || !context.subredditName) return false;
  const key = `mod:${username}`;
  const cached = await redis.get(key);
  if (cached) return cached === '1';
  let mod = false;
  try {
    const list = await reddit.getModerators({ subredditName: context.subredditName, username }).all();
    mod = list.some((u) => u.username.toLowerCase() === username.toLowerCase());
  } catch (error) {
    console.error('getModerators failed', error);
  }
  await redis.set(key, mod ? '1' : '0');
  await redis.expire(key, 600);
  return mod;
};

const revealFor = async (day: string, userId: string): Promise<Reveal | null> => {
  const stored = await readDrawing(day, userId);
  if (!stored) return null;
  const p = puzzleFor(day);
  const answer = answerFor(p.id);
  const r = scoreDrawing(unpack(stored.d), answer, p.mode === 'fill');
  const [percentile, stats, me] = await Promise.all([
    percentileOf(day, userId),
    dayStats(day),
    getMe(userId),
  ]);
  return {
    score: stored.s / 10,
    verdict: verdict(r),
    answer: pack(answer),
    drawing: stored.d,
    counted: true,
    saved: true,
    percentile,
    players: stats.players,
    avg: stats.avg,
    me,
  };
};

const SAMPLE_YESTERDAY = 80;

const yesterdayFor = async (day: string, viewer: string | null): Promise<YesterdayInfo | null> => {
  const y = addDays(day, -1);
  if (plateNumber(y) < 1) return null;
  const [stats, drawings, picks] = await Promise.all([
    dayStats(y),
    compositeDrawings(y),
    topAndShame(y),
  ]);
  void viewer;
  return {
    ...header(y),
    isToday: false,
    players: stats.players,
    avg: stats.avg,
    answer: pack(answerFor(puzzleFor(y).id)),
    drawings: drawings.slice(0, SAMPLE_YESTERDAY).map((d) => d.d),
    top: picks.top,
    shame: picks.shame,
  };
};

/** Runs one part of a response; a failure degrades that part instead of the whole screen. */
const safe = async <T>(label: string, fallback: T, f: () => Promise<T>, errors: string[]): Promise<T> => {
  try {
    return await f();
  } catch (error) {
    console.error(`${label} failed`, error);
    errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    return fallback;
  }
};

api.get('/init', async (c) => {
  const errors: string[] = [];
  // Backup for the scheduler: the first visitor of a new UTC day makes sure today's post exists.
  await safe('daily-post', null, async () => ((await redis.get(`post:${todayKey()}`)) ? null : createDailyPostIfMissing()), errors);
  try {
    const day = postDay();
    const p = puzzleFor(day);
    const { userId } = context;
    const username = userId ? await safe('username', null, async () => (await reddit.getCurrentUsername()) ?? null, errors) : null;
    const [stats, mine, me, isMod, yesterday] = await Promise.all([
      safe('stats', { players: 0, avg: null }, () => dayStats(day), errors),
      userId ? safe('mine', null, () => revealFor(day, userId), errors) : Promise.resolve(null),
      userId ? safe('me', null, () => getMe(userId), errors) : Promise.resolve(null),
      safe('isMod', false, () => isModerator(username), errors),
      safe('yesterday', null, () => yesterdayFor(day, userId ?? null), errors),
    ]);
    if (errors.length) console.error('init partial failures', errors);
    const stored = userId && mine ? await readDrawing(day, userId) : null;
    const todayPost = day === todayKey() ? null : await safe('todayPost', null, () => redis.get(`post:${todayKey()}`).then((x) => x ?? null), errors);
    return c.json<InitResponse>({
      type: 'init',
      ...header(day),
      username,
      isMod,
      // Fill mode: the neighbours are the puzzle's context. The answer itself is never sent here.
      neighbours: p.mode === 'fill' ? neighboursFor(p.id).map((n) => ({ n: n.n, p: pack(n.p) })) : [],
      players: stats.players,
      avg: stats.avg,
      mine,
      me,
      commented: !!stored?.c,
      yesterday,
      todayPost,
    });
  } catch (error) {
    console.error('init failed', error, errors);
    return c.json(fail(`Could not unfold the map (${error instanceof Error ? error.message : String(error)}).`), 500);
  }
});

/** Light payload for the inline feed card. */
api.get('/card', async (c) => {
  try {
    const day = postDay();
    const { userId } = context;
    const [stats, stored, y] = await Promise.all([
      dayStats(day),
      userId ? readDrawing(day, userId) : Promise.resolve(null),
      (async () => {
        const yd = addDays(day, -1);
        if (plateNumber(yd) < 1) return null;
        const [ys, yDrawings] = await Promise.all([dayStats(yd), compositeDrawings(yd)]);
        return {
          ...header(yd),
          isToday: false,
          players: ys.players,
          answer: pack(answerFor(puzzleFor(yd).id)),
          drawings: yDrawings.slice(0, 60).map((d) => d.d),
        };
      })(),
    ]);
    return c.json<CardResponse>({
      type: 'card',
      ...header(day),
      players: stats.players,
      avg: stats.avg,
      myScore: stored ? stored.s / 10 : null,
      yesterday: y,
    });
  } catch (error) {
    console.error('card failed', error);
    return c.json(fail('Could not load.'), 500);
  }
});

api.post('/submit', async (c) => {
  const body = await c.req.json<SubmitRequest>().catch(() => null);
  const day = postDay();
  if (!body || body.day !== day) return c.json(fail('This post is for a different day.'), 400);
  const drawing = sanitise(body.drawing);
  if (!drawing) return c.json(fail('That drawing is too small or not closed. Try a bigger outline.'), 400);

  const p = puzzleFor(day);
  const answer = answerFor(p.id);
  // Scored on the server from bundled geometry; the client only ever sends its line.
  const r = scoreDrawing(drawing, answer, p.mode === 'fill');
  const score10 = Math.round(r.iou * 1000);
  // Stroke timing is optional and only feeds the replay; it never affects the score.
  const packed = packWithTiming(drawing, sanitiseTiming(body.timing, drawing));
  const { userId } = context;

  let counted = false;
  let claim: string | undefined;
  if (userId) {
    const username = (await reddit.getCurrentUsername()) ?? 'someone';
    counted = await recordFirstPlay(day, userId, username, score10, packed, now(), day === todayKey());
  } else {
    // Logged out: keep the scored drawing on the server, so logging in can save exactly this
    // drawing (made before the answer was shown). The client only holds the opaque id.
    claim = newClaimId();
    await redis.set(claimKey(claim), JSON.stringify({ day, s: score10, d: packed, t: now() }));
    await redis.expire(claimKey(claim), CLAIM_TTL);
  }
  console.log(`submit day=${day} score=${score10 / 10} loggedIn=${!!userId} counted=${counted}`);
  const [stats, percentile, me] = await Promise.all([
    dayStats(day),
    userId && counted ? percentileOf(day, userId) : Promise.resolve(null),
    userId ? getMe(userId) : Promise.resolve(null),
  ]);
  return c.json<SubmitResponse>({
    type: 'submit',
    score: score10 / 10,
    verdict: verdict(r),
    answer: pack(answer),
    drawing: packed,
    counted,
    saved: !!userId,
    ...(claim ? { claim } : {}),
    percentile,
    players: stats.players,
    avg: stats.avg,
    me,
  });
});

/** Only players who have seen today's answer may see the crowd (it would be a hint otherwise). */
// After logging in from the result screen, save the drawing made while logged out.
api.post('/claim', async (c) => {
  const body = await c.req.json<ClaimRequest>().catch(() => null);
  const day = postDay();
  const { userId } = context;
  if (!userId) return c.json(fail('Log in to save your drawing.'), 401);
  if (!body || body.day !== day || typeof body.claim !== 'string' || !/^[0-9a-f-]{36}$/.test(body.claim)) {
    return c.json(fail('That drawing could not be found.'), 400);
  }
  const raw = await redis.get(claimKey(body.claim));
  let claimed = false;
  if (raw) {
    const held = JSON.parse(raw) as { day: string; s: number; d: string; t: number };
    if (held.day === day) {
      const username = (await reddit.getCurrentUsername()) ?? 'someone';
      // Only counts if this account has not already played today (hSetNX inside).
      claimed = await recordFirstPlay(day, userId, username, held.s, held.d, held.t, day === todayKey());
    }
    await redis.del(claimKey(body.claim));
  }
  console.log(`claim day=${day} found=${!!raw} claimed=${claimed}`);
  return c.json<ClaimResponse>({ type: 'claim', claimed, mine: await revealFor(day, userId) });
});

const canSeeCrowd = async (day: string, userId: string | undefined, revealed: boolean) => {
  if (day !== todayKey()) return true;
  if (userId) return !!(await readDrawing(day, userId));
  return revealed; // logged-out players are never saved, so there is nothing to protect
};

api.get('/crowd', async (c) => {
  const day = postDay();
  const { userId } = context;
  if (!(await canSeeCrowd(day, userId, c.req.query('revealed') === '1'))) {
    return c.json(fail('Draw it first. No peeking!'), 403);
  }
  const [stats, drawings, mine] = await Promise.all([
    dayStats(day),
    compositeDrawings(day),
    userId ? readDrawing(day, userId) : Promise.resolve(null),
  ]);
  return c.json<CrowdResponse>({
    type: 'crowd',
    players: stats.players,
    sampled: drawings.length,
    avg: stats.avg,
    answer: pack(answerFor(puzzleFor(day).id)),
    drawings: drawings.map((d) => d.d),
    mine: mine?.d ?? null,
  });
});

api.get('/gallery', async (c) => {
  const day = postDay();
  const { userId } = context;
  if (!(await canSeeCrowd(day, userId, c.req.query('revealed') === '1'))) {
    return c.json(fail('Draw it first. No peeking!'), 403);
  }
  const g = await gallery(day, userId ?? null);
  return c.json<GalleryResponse>({
    type: 'gallery',
    answer: pack(answerFor(puzzleFor(day).id)),
    ...g,
  });
});

api.post('/react', async (c) => {
  const { userId } = context;
  if (!userId) return c.json(fail('Log in to react.'), 401);
  const body = await c.req.json<ReactRequest>();
  if (body.day !== postDay() || (body.kind !== 'lol' && body.kind !== 'aim') || typeof body.owner !== 'string') {
    return c.json(fail('Bad reaction.'), 400);
  }
  if (body.owner === userId) return c.json(fail('No voting for yourself.'), 400);
  return c.json({ type: 'react', ...(await react(body.day, userId, body.owner, body.kind)) });
});

api.post('/report', async (c) => {
  const { userId } = context;
  if (!userId) return c.json(fail('Log in to report.'), 401);
  const body = await c.req.json<OwnerRequest>();
  if (body.day !== postDay() || typeof body.owner !== 'string') return c.json(fail('Bad report.'), 400);
  await report(body.day, userId, body.owner);
  return c.json({ type: 'report', ok: true });
});

api.post('/remove', async (c) => {
  const username = context.userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  if (!(await isModerator(username))) return c.json(fail('Moderators only.'), 403);
  const body = await c.req.json<OwnerRequest>();
  if (body.day !== postDay() || typeof body.owner !== 'string') return c.json(fail('Bad request.'), 400);
  await removeDrawing(body.day, body.owner);
  return c.json({ type: 'remove', ok: true });
});

api.get('/atlas', async (c) => {
  const { userId } = context;
  if (!userId) return c.json<AtlasResponse>({ type: 'atlas', entries: [], me: null });
  const [entries, me] = await Promise.all([atlasFor(userId), getMe(userId)]);
  return c.json<AtlasResponse>({
    type: 'atlas',
    // Only days you've already played, so every outline here has been revealed to you.
    entries: entries.map((e) => ({ ...e, answer: pack(answerFor(e.id)), mode: puzzleFor(e.day).mode })),
    me,
  });
});

const commentText = (day: string, score: number, percentile: number | null, players: number) => {
  const p = puzzleFor(day);
  const beat = percentile !== null && players > 1 ? `, better than ${percentile}% of ${players} players` : '';
  return `🗺️ I drew ${p.shape.name} from memory: **${Math.round(score)}%**${beat}. (Doodle Atlas #${p.number})`;
};

// Posts on the player's behalf, only after they tapped "Comment my score" and confirmed the
// preview. Score-only => reply to the pinned prompt; with their own message => top level.
api.post('/comment', async (c) => {
  const { userId, postId } = context;
  if (!userId || !postId) return c.json(fail('Log in to comment.'), 401);
  const body = await c.req.json<CommentRequest>();
  const day = postDay();
  if (body.day !== day) return c.json(fail('This post is for a different day.'), 400);
  const stored = await readDrawing(day, userId);
  if (!stored) return c.json(fail('Draw it first.'), 400);
  if (stored.c) return c.json(fail('You already commented your score today.'), 409);

  const message = (typeof body.message === 'string' ? body.message : '').trim().slice(0, 500);
  const [percentile, stats] = await Promise.all([percentileOf(day, userId), dayStats(day)]);
  const line = commentText(day, stored.s / 10, percentile, stats.players);
  const text = message ? `${message}\n\n${line}` : line;

  try {
    let parent = (await redis.get(`pin:${postId}`)) ?? null;
    if (!message && !parent) {
      const p = puzzleFor(day);
      parent = await pinPrompt(postId, p.shape.name, MODE_LABEL[p.mode].title);
    }
    const target = (message ? postId : parent ?? postId) as `t3_${string}` | `t1_${string}`;
    const comment = await reddit.submitComment({ id: target, text, runAs: 'USER' });
    await markCommented(day, userId);
    return c.json<CommentResponse>({ type: 'comment', commentId: comment.id, preview: text });
  } catch (error) {
    console.error('comment failed', error);
    return c.json(fail('Reddit did not accept the comment. Try again later.'), 500);
  }
});

/** The exact text the comment would contain, for the confirm sheet. */
api.get('/comment-preview', async (c) => {
  const { userId } = context;
  if (!userId) return c.json(fail('Log in to comment.'), 401);
  const day = postDay();
  const stored = await readDrawing(day, userId);
  if (!stored) return c.json(fail('Draw it first.'), 400);
  const [percentile, stats] = await Promise.all([percentileOf(day, userId), dayStats(day)]);
  return c.json({ type: 'comment-preview', line: commentText(day, stored.s / 10, percentile, stats.players) });
});
