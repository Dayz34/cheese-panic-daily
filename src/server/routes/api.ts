import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { rankScore, replay, type Action, type MouseClass } from '../../shared/game';
import type { CommentRequest, InitResponse, OkResponse, SubmitRequest, SubmitResponse } from '../../shared/api';
import {
  addFallen,
  dayForPost,
  getBest,
  getFallen,
  getGhost,
  updateFlair,
  ensureTodayPost,
  getColony,
  getRank,
  getStreak,
  getTop,
  hasCommented,
  levelFor,
  markPlayed,
  saveRun,
  setCommented,
  today,
} from '../core/store';

type ErrorResponse = { status: 'error'; message: string };

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId, userId } = context;
  if (!postId) return c.json<ErrorResponse>({ status: 'error', message: 'postId missing' }, 400);
  try {
    const day = await dayForPost(postId);
    // ensureTodayPost: backstop for a missed midnight job, the day's first visitor posts today's heist (never throws)
    const [level, colony, top, username, ghost, fallen] = await Promise.all([
      levelFor(day),
      getColony(day),
      getTop(day, userId, 10),
      reddit.getCurrentUsername(),
      getGhost(day),
      getFallen(day),
      ensureTodayPost('first visit'),
    ]);
    let best = null;
    let rank = null;
    let streak = { streak: 0, bestStreak: 0 };
    let commented = false;
    if (userId) {
      [best, rank, streak, commented] = await Promise.all([
        getBest(day, userId),
        getRank(day, userId),
        getStreak(userId),
        hasCommented(day, userId),
      ]);
    }
    return c.json<InitResponse>({
      type: 'init',
      postId,
      day,
      today: today(),
      level,
      username: username ?? null,
      streak: streak.streak,
      bestStreak: streak.bestStreak,
      best: best ? { points: best.points, ticks: best.ticks, cls: best.cls, caught: best.caught } : null,
      rank,
      colony,
      top,
      commented,
      ghost,
      fallen,
    });
  } catch (error) {
    console.error('init failed', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'init failed' }, 500);
  }
});

const CLASSES: MouseClass[] = ['scout', 'hauler', 'trickster'];

function validActions(raw: unknown): Action[] | null {
  if (!Array.isArray(raw) || raw.length > 400) return null;
  const out: Action[] = [];
  for (const a of raw) {
    if (!a || typeof a !== 'object') return null;
    const t = (a as { t?: unknown }).t;
    if (t === 'wait' || t === 'end') out.push({ t });
    else if (t === 'move' || t === 'dash') {
      const d = (a as { d?: unknown }).d;
      if (d !== 0 && d !== 1 && d !== 2 && d !== 3) return null;
      out.push({ t, d });
    } else if (t === 'toss') {
      const x = (a as { x?: unknown }).x;
      const y = (a as { y?: unknown }).y;
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isInteger(x) || !Number.isInteger(y)) return null;
      out.push({ t, x, y });
    } else return null;
  }
  return out;
}

api.post('/submit', async (c) => {
  const { postId, userId } = context;
  if (!postId) return c.json<ErrorResponse>({ status: 'error', message: 'postId missing' }, 400);
  const body = await c.req.json<SubmitRequest>();
  const actions = validActions(body?.actions);
  const cls = CLASSES.find((k) => k === body?.cls) ?? null;
  if (!actions || !cls) return c.json<ErrorResponse>({ status: 'error', message: 'bad run' }, 400);

  const day = await dayForPost(postId);
  const level = await levelFor(day);
  const r = replay(level, cls, actions);
  if (!r || !r.finished) return c.json<ErrorResponse>({ status: 'error', message: 'run does not replay' }, 400);
  if (r.caught) await addFallen(day, r.x, r.y);

  let improved = false;
  let best = null;
  let rank = null;
  let streak = { streak: 0, bestStreak: 0 };
  let flair: string | null = null;
  if (userId) {
    const username = (await reddit.getCurrentUsername()) ?? 'someone';
    const saved = await saveRun(
      day,
      userId,
      username,
      { points: r.points, ticks: r.ticks, cls, caught: r.caught, actions },
      rankScore(r)
    );
    improved = saved.improved;
    best = saved.best
      ? { points: saved.best.points, ticks: saved.best.ticks, cls: saved.best.cls, caught: saved.best.caught }
      : null;
    [rank, streak] = await Promise.all([getRank(day, userId), markPlayed(userId, day)]);
    if (saved.best) flair = await updateFlair(userId, username, day, saved.best, level.par, rank, streak.streak);
  }
  const [colony, top] = await Promise.all([getColony(day), getTop(day, userId, 10)]);
  return c.json<SubmitResponse>({
    type: 'submit',
    points: r.points,
    ticks: r.ticks,
    caught: r.caught,
    improved,
    best,
    rank,
    streak: streak.streak,
    bestStreak: streak.bestStreak,
    colony,
    top,
    loggedIn: Boolean(userId),
    flair,
    ghost: await getGhost(day),
  });
});

/** Posts the player's result as their own comment — only ever from the button that says so. */
api.post('/comment', async (c) => {
  const { postId, userId } = context;
  if (!postId || !userId) return c.json<OkResponse>({ ok: false, message: 'Log in to comment' }, 400);
  const { text } = await c.req.json<CommentRequest>();
  if (typeof text !== 'string' || !text.trim() || text.length > 600) return c.json<OkResponse>({ ok: false }, 400);
  const day = await dayForPost(postId);
  try {
    await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    await setCommented(day, userId);
    return c.json<OkResponse>({ ok: true });
  } catch (error) {
    console.error('comment failed', error);
    return c.json<OkResponse>({ ok: false, message: 'Could not post the comment' }, 500);
  }
});

api.post('/subscribe', async (c) => {
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json<OkResponse>({ ok: true });
  } catch (error) {
    console.error('subscribe failed', error);
    return c.json<OkResponse>({ ok: false }, 500);
  }
});
