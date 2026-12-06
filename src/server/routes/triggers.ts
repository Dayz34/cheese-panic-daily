import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import type { TriggerResponse } from '@devvit/web/shared';
import { createDailyPost, ensureTodayPost, today } from '../core/store';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  await c.req.json().catch(() => null);
  try {
    const id = await createDailyPost(today());
    console.log(`install: heist ${today()} -> ${id}`);
    return c.json<TriggerResponse>({ status: 'success', message: `Heist posted: ${id}` }, 200);
  } catch (error) {
    console.error('install: posting failed', error instanceof Error ? error.stack : error);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});

/** A new version went in: if today's heist is missing (a missed midnight), post it now. */
triggers.post('/on-app-upgrade', async (c) => {
  await c.req.json().catch(() => null);
  await ensureTodayPost('upgrade');
  return c.json<TriggerResponse>({ status: 'success', message: 'ok' }, 200);
});

export const scheduler = new Hono();

/** Midnight UTC: a new heist. */
scheduler.post('/daily-heist', async (c) => {
  await c.req.json().catch(() => null);
  console.log(`daily-heist fired for ${today()}`);
  await ensureTodayPost('midnight');
  return c.json<TaskResponse>({}, 200);
});
