import { reddit, redis } from '@devvit/web/server';
import { prettyDay, puzzleFor, todayKey } from '../../shared/puzzle';

/** Creates the post for a day's puzzle (today by default). The day travels in postData. */
export const createPost = async (dayKey: string = todayKey()) => {
  const puzzle = puzzleFor(dayKey);
  const post = await reddit.submitCustomPost({
    title: `Upvote Grid #${puzzle.number} (${prettyDay(dayKey)}): flip every tile to an upvote`,
    entry: 'default',
    postData: { dayKey },
  });
  await redis.set(`post:${dayKey}`, post.id);
  return post;
};

/** Used by the daily scheduler: only one post per day, even if the job fires twice. */
export const createDailyPostIfMissing = async () => {
  const day = todayKey();
  const existing = await redis.get(`post:${day}`);
  if (existing) return { id: existing, created: false };
  const post = await createPost(day);
  return { id: post.id, created: true };
};
