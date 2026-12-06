// In-memory /api for local preview. ?day=YYYY-MM-DD picks a day.
import { dayKey, generateLevel, rankScore, replay, solve, patrolCycle, type Level, type MouseClass } from '../src/shared/game';
import type { Ghost } from '../src/shared/api';

// the leader's ghost: the par route, run by a fake top thief
function mockGhost(l: Level): Ghost | null {
  const p = solve(l, true).path;
  return p ? { username: 'whiskerless', cls: 'scout', points: l.par, ticks: l.parTicks, actions: p } : null;
}
// a few cells by the cats' beats where fake thieves got caught
function mockFallen(l: Level): [number, number, number][] {
  return l.cats.flatMap((c) => patrolCycle(c.route).filter((_, i) => i % 3 === 1).slice(0, 3).map(([x, y], i) => [x, y, 1 + ((x + y + i) % 4)] as [number, number, number]));
}
import { colonyGoal, type InitResponse, type SubmitResponse } from '../src/shared/api';

const qs = new URLSearchParams(location.search);
const day = qs.get('day') ?? dayKey(new Date());
const level = generateLevel(day);
const fake = [
  { username: 'crumb_bandit', points: Math.max(0, level.par + 1), ticks: level.ticks - 3, cls: 'hauler' as MouseClass },
  { username: 'whiskerless', points: level.par, ticks: level.parTicks, cls: 'scout' as MouseClass },
  { username: 'brie_larson_fan', points: Math.max(0, level.par - 2), ticks: level.ticks - 6, cls: 'trickster' as MouseClass },
];
let mine: { points: number; ticks: number; cls: MouseClass; caught: boolean } | null = JSON.parse(sessionStorage.getItem('mine:' + day) ?? 'null');
let colonyToday = 37;

function top() {
  const all = [...fake.map((f) => ({ ...f, me: false })), ...(mine ? [{ ...mine, username: 'local_thief', me: true }] : [])];
  all.sort((a, b) => rankScore({ points: b.points, ticks: b.ticks, caught: false, finished: true }) - rankScore({ points: a.points, ticks: a.ticks, caught: false, finished: true }));
  return all.map((e, i) => ({ rank: i + 1, username: e.username, points: e.points, ticks: e.ticks, cls: e.cls, me: e.me }));
}
const colony = () => ({ today: colonyToday + (mine?.points ?? 0), goal: colonyGoal(colonyToday + (mine?.points ?? 0)), thieves: top().length, allTime: 1234 });

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, location.href).pathname;
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  await new Promise((r) => setTimeout(r, 120));
  if (path === '/api/init') {
    const t = top();
    const body: InitResponse = {
      type: 'init', postId: 't3_local', day, today: dayKey(new Date()), level, username: 'local_thief',
      streak: mine ? 3 : 2, bestStreak: 5, best: mine, rank: t.find((e) => e.me)?.rank ?? null, colony: colony(), top: t, commented: false,
      ghost: mockGhost(level), fallen: mockFallen(level),
    };
    return ok(body);
  }
  if (path === '/api/submit') {
    const req = JSON.parse(String(init?.body));
    const r = replay(level, req.cls, req.actions);
    if (!r) return new Response('bad', { status: 400 });
    const improved = !mine || rankScore(r) > rankScore({ ...mine, finished: true });
    if (improved) mine = { points: r.points, ticks: r.ticks, cls: req.cls, caught: r.caught };
    sessionStorage.setItem('mine:' + day, JSON.stringify(mine));
    const t = top();
    const body: SubmitResponse = { type: 'submit', points: r.points, ticks: r.ticks, caught: r.caught, improved, best: mine, rank: t.find((e) => e.me)?.rank ?? null, streak: 3, bestStreak: 5, colony: colony(), top: t, loggedIn: true, flair: improved ? (mine.points >= level.par ? '🧀 Beat the par' : '🐭 Cheese thief') : null, ghost: mockGhost(level) };
    return ok(body);
  }
  if (path === '/api/comment') { console.log('COMMENT:\n' + JSON.parse(String(init?.body)).text); return ok({ ok: true }); }
  if (path === '/api/subscribe') return ok({ ok: true });
  return realFetch(input, init);
};
