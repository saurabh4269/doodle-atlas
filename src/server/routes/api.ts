import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  ShareRequest,
  ShareResponse,
  SolveRequest,
  SolveResponse,
} from '../../shared/api';
import {
  checkSolution,
  isDayKey,
  puzzleFor,
  shareLine,
  todayKey,
} from '../../shared/puzzle';
import {
  getLeaderboard,
  getMine,
  getSolvers,
  getStats,
  markShared,
  readResultForShare,
  recordSolve,
} from '../core/game';

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ status: 'error', message });

/** The puzzle day for this post. Posts made before postData existed fall back to today. */
const postDay = (): string => {
  const data = context.postData as { dayKey?: unknown } | undefined;
  return isDayKey(data?.dayKey) ? data.dayKey : todayKey();
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) return c.json(fail('postId missing from context'), 400);

  try {
    const day = postDay();
    const puzzle = puzzleFor(day);
    const username = (await reddit.getCurrentUsername()) ?? null;
    const [solvers, leaderboard, mine, stats] = await Promise.all([
      getSolvers(day),
      getLeaderboard(day),
      username ? getMine(day, username) : Promise.resolve(null),
      username ? getStats(username) : Promise.resolve(null),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      dayKey: day,
      number: puzzle.number,
      par: puzzle.par,
      isToday: day === todayKey(),
      username,
      solvers,
      leaderboard,
      mine,
      stats,
    });
  } catch (error) {
    console.error('init failed', error);
    return c.json(fail('Could not load the puzzle. Please try again.'), 500);
  }
});

api.post('/solve', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(fail('Log in to Reddit to save your score.'), 401);

  const body = await c.req.json<SolveRequest>();
  const day = postDay();
  if (body.dayKey !== day) return c.json(fail('This post is for a different day.'), 400);
  if (!Array.isArray(body.moves) || body.moves.length > 200) {
    return c.json(fail('Invalid moves.'), 400);
  }

  // Never trust the client: replay the taps on the server's copy of the puzzle.
  const puzzle = puzzleFor(day);
  if (!checkSolution(puzzle, body.moves)) {
    return c.json(fail('That sequence does not solve the grid.'), 400);
  }
  const seconds = Number.isFinite(body.seconds) ? Math.max(1, Math.round(body.seconds)) : 999;

  const { improved, stats } = await recordSolve(
    day,
    username,
    body.moves.length,
    seconds,
    day === todayKey()
  );
  const [mine, solvers, leaderboard] = await Promise.all([
    getMine(day, username),
    getSolvers(day),
    getLeaderboard(day),
  ]);
  if (!mine) return c.json(fail('Score was not saved.'), 500);

  return c.json<SolveResponse>({ type: 'solve', improved, mine, solvers, leaderboard, stats });
});

// Posts a comment on the user's behalf. Only called after the player confirms
// in the UI (see userActions docs: always ask, never automatic, never gating).
api.post('/share', async (c) => {
  const { postId } = context;
  const username = await reddit.getCurrentUsername();
  if (!postId || !username) return c.json(fail('Log in to Reddit to share.'), 401);

  const body = await c.req.json<ShareRequest>();
  const day = postDay();
  if (body.dayKey !== day) return c.json(fail('This post is for a different day.'), 400);

  const result = await readResultForShare(day, username);
  if (!result) return c.json(fail('Solve the grid first.'), 400);
  if (result.shared) return c.json(fail('You already shared today’s result.'), 409);

  const puzzle = puzzleFor(day);
  const text = shareLine(puzzle.number, puzzle.par, result.moves, result.seconds);

  try {
    const comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    await markShared(day, username);
    return c.json<ShareResponse>({ type: 'share', commentId: comment.id });
  } catch (error) {
    console.error('share failed', error);
    return c.json(fail('Reddit did not accept the comment. Try again later.'), 500);
  }
});
