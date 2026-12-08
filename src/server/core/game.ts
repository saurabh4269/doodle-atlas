import { redis } from '@devvit/web/server';
import type { LeaderboardEntry, MyResult, PlayerStats } from '../../shared/api';

// Redis layout (all per installation, i.e. per subreddit):
//   lb:{day}        sorted set  member=username  score=moves*100000+seconds (lower is better)
//   res:{day}       hash        username -> JSON {moves, seconds, shared}
//   player:{user}   hash        lastDay, streak, bestStreak, solvedDays
//   post:{day}      string      id of the daily post for that day

const SCORE_FACTOR = 100000;
const MAX_SECONDS = SCORE_FACTOR - 1;

type StoredResult = { moves: number; seconds: number; shared: boolean };

export const scoreOf = (moves: number, seconds: number): number =>
  moves * SCORE_FACTOR + Math.min(Math.max(0, Math.round(seconds)), MAX_SECONDS);

const decodeScore = (score: number) => ({
  moves: Math.floor(score / SCORE_FACTOR),
  seconds: score % SCORE_FACTOR,
});

export const getLeaderboard = async (day: string, limit = 10): Promise<LeaderboardEntry[]> => {
  const rows = await redis.zRange(`lb:${day}`, 0, limit - 1, { by: 'rank' });
  return rows.map((row, i) => ({ rank: i + 1, username: row.member, ...decodeScore(row.score) }));
};

export const getSolvers = async (day: string): Promise<number> => redis.zCard(`lb:${day}`);

const readResult = async (day: string, username: string): Promise<StoredResult | null> => {
  const raw = await redis.hGet(`res:${day}`, username);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredResult;
  } catch {
    return null;
  }
};

export const getMine = async (day: string, username: string): Promise<MyResult | null> => {
  const stored = await readResult(day, username);
  if (!stored) return null;
  const rank = await redis.zRank(`lb:${day}`, username);
  return { moves: stored.moves, seconds: stored.seconds, shared: stored.shared, rank: (rank ?? 0) + 1 };
};

export const getStats = async (username: string): Promise<PlayerStats | null> => {
  const h = await redis.hGetAll(`player:${username}`);
  if (!h || !h.solvedDays) return null;
  return {
    streak: Number(h.streak ?? 0),
    bestStreak: Number(h.bestStreak ?? 0),
    solvedDays: Number(h.solvedDays ?? 0),
  };
};

const previousDay = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** Records a verified solve. Keeps the player's best result for the day. */
export const recordSolve = async (
  day: string,
  username: string,
  moves: number,
  seconds: number,
  countsForStreak: boolean
): Promise<{ improved: boolean; stats: PlayerStats }> => {
  const existing = await readResult(day, username);
  const newScore = scoreOf(moves, seconds);
  const improved = !existing || newScore < scoreOf(existing.moves, existing.seconds);

  if (improved) {
    await redis.zAdd(`lb:${day}`, { member: username, score: newScore });
    await redis.hSet(`res:${day}`, {
      [username]: JSON.stringify({
        moves,
        seconds: Math.min(Math.round(seconds), MAX_SECONDS),
        shared: existing?.shared ?? false,
      } satisfies StoredResult),
    });
  }

  const key = `player:${username}`;
  const h = await redis.hGetAll(key);
  let streak = Number(h?.streak ?? 0);
  let bestStreak = Number(h?.bestStreak ?? 0);
  let solvedDays = Number(h?.solvedDays ?? 0);
  const lastDay = h?.lastDay;

  if (!existing) {
    solvedDays += 1;
    if (countsForStreak && lastDay !== day) {
      streak = lastDay === previousDay(day) ? streak + 1 : 1;
      bestStreak = Math.max(bestStreak, streak);
      await redis.hSet(key, { lastDay: day });
    }
    await redis.hSet(key, {
      streak: String(streak),
      bestStreak: String(bestStreak),
      solvedDays: String(solvedDays),
    });
  }

  return { improved, stats: { streak, bestStreak, solvedDays } };
};

export const markShared = async (day: string, username: string): Promise<boolean> => {
  const existing = await readResult(day, username);
  if (!existing || existing.shared) return false;
  await redis.hSet(`res:${day}`, { [username]: JSON.stringify({ ...existing, shared: true }) });
  return true;
};

export const readResultForShare = readResult;
