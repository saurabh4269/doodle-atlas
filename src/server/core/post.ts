import { reddit, redis } from '@devvit/web/server';
import { addDays, prettyDay, puzzleFor, todayKey, MODE_LABEL } from '../../shared/day';

/** Creates the post for a day's plate (today by default). The day travels in postData. */
export const createPost = async (day: string = todayKey()) => {
  const p = puzzleFor(day);
  const post = await reddit.submitCustomPost({
    title: `Doodle Atlas #${p.number} (${prettyDay(day)}): draw ${p.shape.name} from memory`,
    entry: 'default',
    postData: { day },
  });
  await redis.set(`post:${day}`, post.id);
  await pinPrompt(post.id, p.shape.name, MODE_LABEL[p.mode].title);
  if (day === todayKey()) await pinToday(post, day);
  return post;
};

/**
 * Today's post takes sticky slot 1 so the subreddit always opens on today's plate; yesterday's is
 * unpinned. Post.sticky / unsticky: reddit/docs/docs/api/public-api/classes/Post.md.
 */
const pinToday = async (post: { sticky: (position?: 1 | 2 | 3 | 4) => Promise<void> }, day: string) => {
  try {
    const prevId = await redis.get(`post:${addDays(day, -1)}`);
    if (prevId) await (await reddit.getPostById(prevId as `t3_${string}`)).unsticky();
  } catch (error) {
    console.error('unpin yesterday failed', error);
  }
  try {
    await post.sticky(1);
  } catch (error) {
    console.error('pin today failed', error);
  }
};

/**
 * One app comment per post, distinguished and stickied. Score-only comments
 * from players are replies to it (guides/best-practices/game-score-comments.md).
 */
export const pinPrompt = async (postId: string, name: string, mode: string) => {
  try {
    const comment = await reddit.submitComment({
      id: postId as `t3_${string}`,
      text:
        `**Show us your ${name} 👇**\n\n` +
        `Today's mode: ${mode}. Reply here with your score, or tell us which bit you got horribly wrong. ` +
        `The crowd map fills in as Reddit plays.`,
      runAs: 'APP',
    });
    await comment.distinguish(true);
    await redis.set(`pin:${postId}`, comment.id);
    return comment.id;
  } catch (error) {
    console.error('pinPrompt failed', error);
    return null;
  }
};

/** Used by the daily scheduler: one post per day, even if the job fires twice. */
export const createDailyPostIfMissing = async () => {
  const day = todayKey();
  const existing = await redis.get(`post:${day}`);
  if (existing) return { id: existing, created: false };
  const post = await createPost(day);
  return { id: post.id, created: true };
};
