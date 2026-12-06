import { context, redis, reddit } from '@devvit/web/server';
import { dayKey, generateLevel, heistNumber, THEME_NAME, themeFor, type Level, type MouseClass } from '../../shared/game';
import { colonyGoal, type BestRun, type Colony, type Ghost, type LeaderEntry } from '../../shared/api';
import type { Action } from '../../shared/game';

const K = {
  // bump when Level gains fields: an old cached map would lack them
  level: (day: string) => `level:v3:${day}`,
  postDay: (postId: string) => `post:${postId}`,
  dayPost: (day: string) => `daypost:${day}`,
  board: (day: string) => `lb:${day}`,
  runs: (day: string) => `runs:${day}`,
  colony: (day: string) => `colony:${day}`,
  colonyAll: 'colony:all',
  user: (id: string) => `user:${id}`,
  commented: (day: string) => `commented:${day}`,
  fallen: (day: string) => `fallen:${day}`,
  parDays: (id: string) => `pardays:${id}`,
  posting: (day: string) => `posting:${day}`,
  flairs: 'flairs',
};

export const today = () => dayKey(new Date());

export async function levelFor(day: string): Promise<Level> {
  const cached = await redis.get(K.level(day));
  if (cached) {
    const l = JSON.parse(cached) as Level;
    if (l.event) return l;
  }
  const level = generateLevel(day);
  await redis.set(K.level(day), JSON.stringify(level));
  return level;
}

export async function dayForPost(postId: string): Promise<string> {
  const pd = context.postData as { day?: unknown } | undefined;
  if (pd && typeof pd.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(pd.day)) return pd.day;
  const d = await redis.get(K.postDay(postId));
  return d ?? today();
}


export function postTitle(day: string): string {
  const d = new Date(day + 'T00:00:00Z');
  const when = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `Cheese Panic Heist #${heistNumber(day)}: ${THEME_NAME[themeFor(day)]} · ${when}`;
}

/** Posts the day's heist once; a second call the same day returns the existing post. */
export async function createDailyPost(day: string, force = false): Promise<string> {
  if (!force) {
    const existing = await redis.get(K.dayPost(day));
    if (existing) return existing;
    // the midnight job, an upgrade and the day's first visitor can all race here: only one posts
    const got = await redis.set(K.posting(day), '1', { nx: true, expiration: new Date(Date.now() + 120_000) });
    if (!got) return (await redis.get(K.dayPost(day))) ?? '';
  }
  await levelFor(day);
  const post = await reddit.submitCustomPost({
    title: postTitle(day),
    ...(context.subredditName ? { subredditName: context.subredditName } : {}),
    entry: 'default',
    postData: { day },
    styles: { backgroundColor: '#E7DCC4FF', backgroundColorDark: '#2A211BFF' },
    textFallback: {
      text: `Today's heist: sneak past the cat, carry the food home. Open the post on new Reddit or the app to play.`,
    },
  });
  await redis.set(K.postDay(post.id), day);
  await redis.set(K.dayPost(day), post.id);
  return post.id;
}

/** Today's heist is up, or gets posted now. Never throws: a backstop for the midnight job. */
export async function ensureTodayPost(why: string): Promise<void> {
  const day = today();
  try {
    if (await redis.get(K.dayPost(day))) return;
    const id = await createDailyPost(day);
    if (id) console.log(`heist ${day} posted (${why}) -> ${id}`);
  } catch (error) {
    console.error(`heist ${day} post failed (${why})`, error instanceof Error ? error.stack : error);
  }
}

export async function getColony(day: string): Promise<Colony> {
  const [t, all, thieves] = await Promise.all([redis.get(K.colony(day)), redis.get(K.colonyAll), redis.zCard(K.board(day))]);
  const todayN = t ? parseInt(t, 10) : 0;
  return { today: todayN, goal: colonyGoal(todayN), thieves, allTime: all ? parseInt(all, 10) : 0 };
}

type StoredRun = BestRun & { username: string; actions?: Action[] };

export async function getBest(day: string, userId: string): Promise<StoredRun | null> {
  const raw = await redis.hGet(K.runs(day), userId);
  return raw ? (JSON.parse(raw) as StoredRun) : null;
}

export async function getRank(day: string, userId: string): Promise<number | null> {
  const [r, n] = await Promise.all([redis.zRank(K.board(day), userId), redis.zCard(K.board(day))]);
  if (r === undefined || r === null) return null;
  return n - r;
}

export async function getTop(day: string, userId: string | undefined, n = 10): Promise<LeaderEntry[]> {
  const rows = await redis.zRange(K.board(day), 0, n - 1, { by: 'rank', reverse: true });
  if (!rows.length) return [];
  const runs = await Promise.all(rows.map((r) => redis.hGet(K.runs(day), r.member)));
  return rows.map((r, i) => {
    const run = runs[i] ? (JSON.parse(runs[i]!) as StoredRun) : null;
    return {
      rank: i + 1,
      username: run?.username ?? 'someone',
      points: run?.points ?? Math.floor(r.score / 1000),
      ticks: run?.ticks ?? 0,
      cls: (run?.cls ?? 'scout') as MouseClass,
      me: r.member === userId,
    };
  });
}

/** Keeps the better run. Returns whether it improved and the points it added to the colony. */
export async function saveRun(
  day: string,
  userId: string,
  username: string,
  run: BestRun & { actions: Action[] },
  score: number
) {
  const prev = await getBest(day, userId);
  const prevScore = await redis.zScore(K.board(day), userId);
  if (prevScore !== undefined && prevScore !== null && prevScore >= score) return { improved: false, best: prev };
  const stored: StoredRun = { ...run, username };
  await redis.hSet(K.runs(day), { [userId]: JSON.stringify(stored) });
  await redis.zAdd(K.board(day), { member: userId, score });
  const gain = run.points - (prev?.points ?? 0);
  if (gain > 0) {
    await redis.incrBy(K.colony(day), gain);
    await redis.incrBy(K.colonyAll, gain);
  }
  return { improved: true, best: stored };
}

/** The #1 run of the day, moves and all, for the ghost. */
export async function getGhost(day: string): Promise<Ghost | null> {
  const rows = await redis.zRange(K.board(day), 0, 0, { by: 'rank', reverse: true });
  const top = rows[0];
  if (!top) return null;
  const raw = await redis.hGet(K.runs(day), top.member);
  if (!raw) return null;
  const run = JSON.parse(raw) as StoredRun;
  if (!run.actions?.length) return null;
  return { username: run.username, cls: run.cls, points: run.points, ticks: run.ticks, actions: run.actions };
}

/** One more thief caught on this cell today. */
export async function addFallen(day: string, x: number, y: number) {
  await redis.hIncrBy(K.fallen(day), `${x},${y}`, 1);
}

export async function getFallen(day: string): Promise<[number, number, number][]> {
  const all = await redis.hGetAll(K.fallen(day));
  const out: [number, number, number][] = [];
  for (const [k, v] of Object.entries(all ?? {})) {
    const [x, y] = k.split(',').map((n) => parseInt(n, 10));
    const n = parseInt(v, 10);
    if (Number.isFinite(x) && Number.isFinite(y) && n > 0) out.push([x!, y!, n]);
  }
  return out.sort((a, b) => b[2] - a[2]).slice(0, 40);
}

/** The thief's title, from their best standing. Highest that applies wins. */
export function flairFor(o: { rank: number | null; streak: number; parDays: number; points: number; par: number; day: string }): string {
  if (o.rank === 1) return `👑 Top thief of Heist #${heistNumber(o.day)}`;
  if (o.streak >= 7) return `🔥 ${o.streak}-day heist streak`;
  if (o.parDays >= 5) return '🧀 Master Thief';
  if (o.points > o.par) return '🧀 Beat the par';
  if (o.streak >= 3) return `🔥 ${o.streak}-day heist streak`;
  if (o.points >= o.par) return '🧀 Par thief';
  return '🐭 Cheese thief';
}

/**
 * Gives the thief a user flair in the subreddit for how they're doing. Only calls Reddit when the text changes.
 * Returns the new flair, or null when nothing changed (or flair could not be set).
 */
export async function updateFlair(
  userId: string,
  username: string,
  day: string,
  best: { points: number },
  par: number,
  rank: number | null,
  streak: number
): Promise<string | null> {
  const sub = context.subredditName;
  if (!sub || day !== today()) return null;
  if (best.points >= par) await redis.zAdd(K.parDays(userId), { member: day, score: 1 });
  const parDays = await redis.zCard(K.parDays(userId));
  const text = flairFor({ rank, streak, parDays, points: best.points, par, day });
  if ((await redis.hGet(K.flairs, userId)) === text) return null;
  try {
    await reddit.setUserFlair({ subredditName: sub, username, text, backgroundColor: '#f2b43a', textColor: 'dark' });
    await redis.hSet(K.flairs, { [userId]: text });
    return text;
  } catch (error) {
    console.error('flair failed', error);
    return null;
  }
}

function prevDay(day: string): string {
  return dayKey(new Date(Date.parse(day + 'T00:00:00Z') - 86400000));
}

export async function getStreak(userId: string): Promise<{ streak: number; bestStreak: number }> {
  const u = await redis.hGetAll(K.user(userId));
  const last = u.last;
  let streak = u.streak ? parseInt(u.streak, 10) : 0;
  const t = today();
  if (last !== t && last !== prevDay(t)) streak = 0; // broken
  return { streak, bestStreak: u.best ? parseInt(u.best, 10) : 0 };
}

/** A finished heist on today's post keeps the streak going. */
export async function markPlayed(userId: string, day: string) {
  if (day !== today()) return getStreak(userId);
  const u = await redis.hGetAll(K.user(userId));
  if (u.last === day) return getStreak(userId);
  const streak = u.last === prevDay(day) ? (u.streak ? parseInt(u.streak, 10) : 0) + 1 : 1;
  const best = Math.max(streak, u.best ? parseInt(u.best, 10) : 0);
  await redis.hSet(K.user(userId), { last: day, streak: String(streak), best: String(best) });
  return { streak, bestStreak: best };
}

export async function hasCommented(day: string, userId: string) {
  return (await redis.hGet(K.commented(day), userId)) === '1';
}

export async function setCommented(day: string, userId: string) {
  await redis.hSet(K.commented(day), { [userId]: '1' });
}
