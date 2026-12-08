import { Hono } from 'hono';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import { createDailyPostIfMissing } from '../core/post';

export const scheduler = new Hono();

// Fires daily (cron in devvit.json) and posts that day's puzzle.
scheduler.post('/daily-post', async (c) => {
  await c.req.json<TaskRequest>();
  try {
    const result = await createDailyPostIfMissing();
    console.log(`daily-post: ${result.created ? 'created' : 'already existed'} ${result.id}`);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (error) {
    console.error('daily-post failed', error);
    return c.json<TaskResponse>({ status: 'error' }, 500);
  }
});
