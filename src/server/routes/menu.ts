import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPostIfMissing, createPost } from '../core/post';
import { isDayKey, plateNumber, todayKey } from '../../shared/day';

export const menu = new Hono();

const go = (postId: string): UiResponse => ({
  navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId}`,
});

// Moderator: post today's plate now (the scheduler also does this daily at 00:01 UTC).
menu.post('/post-create', async (c) => {
  try {
    // Same path as the scheduler: never a second post for today; opens the existing one instead.
    const r = await createDailyPostIfMissing();
    if (!r.id) return c.json<UiResponse>({ showToast: 'Today’s post is being created. Try again in a moment.' }, 200);
    return c.json<UiResponse>(go(r.id), 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

// Moderator: post an archive plate for a given day (useful to backfill a missed day).
menu.post('/post-day', async (c) =>
  c.json<UiResponse>({
    showForm: {
      name: 'postDayForm',
      form: {
        title: 'Post a Doodle Atlas plate',
        acceptLabel: 'Post it',
        fields: [
          { type: 'string', name: 'day', label: 'Day (YYYY-MM-DD, UTC)', required: true, defaultValue: todayKey() },
        ],
      },
      data: { day: todayKey() },
    },
  })
);

export const forms = new Hono();

forms.post('/post-day', async (c) => {
  const { day } = await c.req.json<{ day?: string }>();
  if (!isDayKey(day) || plateNumber(day) < 1 || day > todayKey()) {
    return c.json<UiResponse>({ showToast: 'Pick a day between 2026-12-07 and today.' });
  }
  try {
    return c.json<UiResponse>(go((await createPost(day)).id));
  } catch (error) {
    console.error('post-day failed', error);
    return c.json<UiResponse>({ showToast: 'Failed to create post' });
  }
});
