import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost, today } from '../core/store';

export const menu = new Hono();

menu.post('/post-today', async (c) => {
  try {
    const id = await createDailyPost(today());
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${id}` }, 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create the heist post' }, 400);
  }
});

menu.post('/post-again', async (c) => {
  try {
    const id = await createDailyPost(today(), true);
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${id}` }, 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create the heist post' }, 400);
  }
});
