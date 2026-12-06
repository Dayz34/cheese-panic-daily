// Cheese Panic: Daily Heist — the rules, shared by the client (play) and the server (replay check).
// Everything here is deterministic: the same day gives the same map, the same moves give the same result.

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export type Theme =
  | 'house'
  | 'factory'
  | 'dungeon'
  | 'bakery'
  | 'bathroom'
  | 'market'
  | 'picnic'
  | 'christmas'
  | 'diner';

/** Day-by-day rotation of places (heist #1 is the first entry). */
export const THEMES: Theme[] = ['house', 'factory', 'dungeon', 'bakery', 'bathroom', 'market', 'picnic', 'christmas', 'diner'];

export const THEME_NAME: Record<Theme, string> = {
  house: 'The Kitchen',
  factory: 'The Cheese Factory',
  dungeon: 'The Dungeon',
  bakery: 'The Bakery',
  bathroom: 'The Bathroom',
  market: 'The Supermarket',
  picnic: 'The Picnic',
  christmas: 'Christmas Eve',
  diner: 'The Diner',
};

/** Which gadgets each place gets: knockable things (V), a launcher (P), a belt, a pair of holes (O). */
export const THEME_KIT: Record<Theme, { knock: number; launch: boolean; belt: boolean; holes: boolean }> = {
  house: { knock: 2, launch: true, belt: false, holes: false },
  factory: { knock: 1, launch: false, belt: true, holes: false },
  dungeon: { knock: 1, launch: false, belt: false, holes: true },
  bakery: { knock: 2, launch: true, belt: false, holes: false },
  bathroom: { knock: 1, launch: false, belt: false, holes: true },
  market: { knock: 2, launch: false, belt: true, holes: false },
  picnic: { knock: 1, launch: false, belt: false, holes: true },
  christmas: { knock: 2, launch: true, belt: false, holes: false },
  diner: { knock: 2, launch: false, belt: true, holes: false },
};
export type FoodKind = 'crumb' | 'sausage' | 'cheese' | 'golden';
export type MouseClass = 'scout' | 'hauler' | 'trickster';

export const FOOD_VALUE: Record<FoodKind, number> = { crumb: 1, sausage: 2, cheese: 4, golden: 6 };
export const FOOD_HEAVY: Record<FoodKind, boolean> = { crumb: false, sausage: false, cheese: true, golden: true };

/** Tonight's twist, like the events in the full game. One per day. */
export type EventId = 'traps' | 'sleepy' | 'slippery' | 'golden';
export const EVENT_CYCLE: EventId[] = ['traps', 'sleepy', 'slippery', 'golden'];

export function eventFor(day: string): EventId {
  const n = heistNumber(day) - 1;
  return EVENT_CYCLE[((n % EVENT_CYCLE.length) + EVENT_CYCLE.length) % EVENT_CYCLE.length]!;
}

/** Sleepy cats: awake for NAP_AWAKE ticks, then asleep for NAP_SLEEP, each on its own clock. */
const NAP_AWAKE = 7;
const NAP_SLEEP = 5;
export const DASHES = 2;
export const PEBBLES = 2;
export const PEBBLE_RANGE = 5;

// Map characters:
//  .  floor           #  wall             T  table (hide under it)   H  burrow (home)
//  V  something fragile (knock it over for noise)   P  launcher: toaster, jack-in-the-box (loud)
//  ^ > v <  conveyor belt                           O  paired holes (mouse holes, drains, mole holes)
//  X  mousetrap (step on it and it's over; a pebble springs it)
//  ~  slippery floor (you slide on until something stops you)
export type Food = { x: number; y: number; kind: FoodKind };
export type CatDef = { route: [number, number][]; start: number };

export type Level = {
  day: string;
  number: number;
  theme: Theme;
  w: number;
  h: number;
  rows: string[];
  food: Food[];
  cats: CatDef[];
  home: [number, number];
  ticks: number;
  vision: number;
  par: number;
  parTicks: number;
  total: number;
  difficulty: number; // 1..3
  event: EventId;
};

export type Action =
  | { t: 'move'; d: Dir }
  | { t: 'wait' }
  | { t: 'dash'; d: Dir }
  | { t: 'toss'; x: number; y: number }
  | { t: 'end' };

// ---------- RNG

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- days

export const LAUNCH_DAY = '2026-12-01';

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function heistNumber(day: string): number {
  const a = Date.parse(LAUNCH_DAY + 'T00:00:00Z');
  const b = Date.parse(day + 'T00:00:00Z');
  return Math.round((b - a) / 86400000) + 1;
}

export function themeFor(day: string): Theme {
  const n = heistNumber(day) - 1;
  return THEMES[((n % THEMES.length) + THEMES.length) % THEMES.length]!;
}

/** Monday gentle, the weekend mean. */
export function difficultyFor(day: string): number {
  const wd = new Date(day + 'T00:00:00Z').getUTCDay(); // 0 sunday
  if (wd === 1 || wd === 2) return 1;
  if (wd === 3 || wd === 4) return 2;
  return 3;
}

// ---------- tiles

export function tileAt(rows: string[], x: number, y: number): string {
  const r = rows[y];
  if (!r || x < 0 || x >= r.length) return '#';
  return r[x]!;
}

export const isBelt = (c: string) => c === '^' || c === '>' || c === 'v' || c === '<';
export const beltDir = (c: string): Dir => (c === '^' ? 0 : c === '>' ? 1 : c === 'v' ? 2 : 3);

/** Where a mouse may stand. */
export const mouseWalk = (c: string) =>
  c === '.' || c === 'T' || c === 'H' || c === 'O' || c === 'P' || c === 'X' || c === '~' || isBelt(c);
/** Where the cat may stand. */
export const catWalk = (c: string) => c === '.' || c === '~' || isBelt(c);
/** Plain walking ground for route finding: no launchers, no traps. */
const safeWalk = (c: string) => mouseWalk(c) && c !== 'P' && c !== 'X';
/** A mouse here can't be seen. */
export const hides = (c: string) => c === 'T' || c === 'H' || c === 'O';
/** Stops the cat's gaze. */
export const blocksSight = (c: string) => c === '#' || c === 'T' || c === 'V' || c === 'P' || c === 'H' || c === 'O';

// ---------- cat patrol

/** The patrol as a cycle: a loop goes round, an open line goes there and back. */
export function patrolCycle(route: [number, number][]): [number, number][] {
  if (route.length < 2) return route.slice();
  const a = route[0]!;
  const b = route[route.length - 1]!;
  const closed = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1 && route.length >= 4;
  if (closed) return route.slice();
  const back = route.slice(1, -1).reverse();
  return route.concat(back);
}

function dirBetween(a: [number, number], b: [number, number]): Dir {
  if (b[0] > a[0]) return 1;
  if (b[0] < a[0]) return 3;
  if (b[1] > a[1]) return 2;
  return 0;
}

export function patrolAt(cycle: [number, number][], k: number): { x: number; y: number; f: Dir } {
  const L = cycle.length;
  const i = ((k % L) + L) % L;
  const p = cycle[i]!;
  const n = cycle[(i + 1) % L]!;
  return { x: p[0], y: p[1], f: L > 1 ? dirBetween(p, n) : 2 };
}

export function napping(level: Level, i: number, t: number): boolean {
  if (level.event !== 'sleepy') return false;
  const L = NAP_AWAKE + NAP_SLEEP;
  const off = (hashString(level.day) + i * 6) % L;
  return (t + off) % L >= NAP_AWAKE;
}

/** Where cat i is at tick t if nothing ever disturbs it (sleeping cats stay put). */
export function patrolPose(level: Level, i: number, t: number): { x: number; y: number; f: Dir; asleep: boolean } {
  const cyc = patrolCycle(level.cats[i]!.route);
  let k = level.cats[i]!.start;
  for (let tt = 1; tt <= t; tt++) if (!napping(level, i, tt)) k++;
  return { ...patrolAt(cyc, k), asleep: napping(level, i, t) };
}

/** Cells the cat sees from (x,y) looking f. Includes its own cell. */
export function sightCells(rows: string[], x: number, y: number, f: Dir, vision: number): [number, number][] {
  const out: [number, number][] = [[x, y]];
  let cx = x;
  let cy = y;
  for (let i = 0; i < vision; i++) {
    cx += DX[f];
    cy += DY[f];
    if (blocksSight(tileAt(rows, cx, cy))) break;
    out.push([cx, cy]);
  }
  return out;
}

// ---------- live state

export type CatState = {
  x: number;
  y: number;
  f: Dir;
  k: number; // patrol index it will resume from
  mode: 'patrol' | 'chase' | 'look' | 'return';
  path: [number, number][];
  look: number;
  alert: [number, number] | null; // where it heard the noise
  asleep: boolean;
};

export type State = {
  rows: string[];
  tick: number;
  mx: number;
  my: number;
  carry: number; // food index or -1
  taken: boolean[];
  delivered: number;
  deliveredIdx: number[];
  dashes: number;
  pebbles: number;
  cats: CatState[];
  over: null | 'caught' | 'time' | 'done' | 'ended';
  caughtBy: number;
  noise: [number, number] | null; // last noise, for the view
  slid: number; // cells slid on the last action, for the view
  woke: boolean; // a sleeping cat woke on the last action, for the view
  log: Action[];
};

export function initialState(level: Level, cls: MouseClass): State {
  return {
    rows: level.rows.slice(),
    tick: 0,
    mx: level.home[0],
    my: level.home[1],
    carry: -1,
    taken: level.food.map(() => false),
    delivered: 0,
    deliveredIdx: [],
    dashes: cls === 'scout' ? DASHES : 0,
    pebbles: cls === 'trickster' ? PEBBLES : 0,
    cats: level.cats.map((c, i) => {
      const cyc = patrolCycle(c.route);
      const p = patrolAt(cyc, c.start);
      return { x: p.x, y: p.y, f: p.f, k: c.start, mode: 'patrol', path: [], look: 0, alert: null, asleep: napping(level, i, 0) };
    }),
    over: null,
    caughtBy: -1,
    noise: null,
    slid: 0,
    woke: false,
    log: [],
  };
}

export function cloneState(s: State): State {
  return {
    ...s,
    rows: s.rows.slice(),
    taken: s.taken.slice(),
    deliveredIdx: s.deliveredIdx.slice(),
    cats: s.cats.map((c) => ({ ...c, path: c.path.slice() })),
    log: s.log.slice(),
  };
}

function setTile(rows: string[], x: number, y: number, c: string) {
  const r = rows[y]!;
  rows[y] = r.slice(0, x) + c + r.slice(x + 1);
}

/** Shortest cat path from a to the reachable cell closest to target (excluding a). */
function catPath(rows: string[], ax: number, ay: number, tx: number, ty: number): [number, number][] {
  const w = rows[0]!.length;
  const h = rows.length;
  const prev = new Int32Array(w * h).fill(-2);
  const q: number[] = [ay * w + ax];
  prev[ay * w + ax] = -1;
  let best = ay * w + ax;
  let bestD = Math.abs(ax - tx) + Math.abs(ay - ty);
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi]!;
    const cx = c % w;
    const cy = (c / w) | 0;
    const d = Math.abs(cx - tx) + Math.abs(cy - ty);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
    for (let dir = 0; dir < 4; dir++) {
      const nx = cx + DX[dir as Dir];
      const ny = cy + DY[dir as Dir];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (prev[n] !== -2 || !catWalk(tileAt(rows, nx, ny))) continue;
      prev[n] = c;
      q.push(n);
    }
  }
  const out: [number, number][] = [];
  let c = best;
  while (prev[c]! >= 0) {
    out.push([c % w, (c / w) | 0]);
    c = prev[c]!;
  }
  return out.reverse();
}

function hear(level: Level, s: State, nx: number, ny: number) {
  s.noise = [nx, ny];
  for (const c of s.cats) {
    c.alert = [nx, ny];
    c.asleep = false;
    c.path = catPath(s.rows, c.x, c.y, nx, ny);
    if (c.path.length > 0) {
      c.mode = 'chase';
      c.f = dirBetween([c.x, c.y], c.path[0]!);
    } else {
      c.mode = 'look';
      c.look = 2;
    }
  }
  void level;
}

function stepCat(level: Level, s: State, i: number) {
  const c = s.cats[i]!;
  const cyc = patrolCycle(level.cats[i]!.route);
  if (c.mode === 'patrol') {
    if (napping(level, i, s.tick)) {
      c.asleep = true;
      return;
    }
    c.asleep = false;
    c.k += 1;
    const p = patrolAt(cyc, c.k);
    c.x = p.x;
    c.y = p.y;
    c.f = p.f;
    return;
  }
  if (c.mode === 'look') {
    c.f = ((c.f + (c.look === 2 ? 1 : 2)) % 4) as Dir;
    c.look -= 1;
    if (c.look <= 0) {
      const home = patrolAt(cyc, c.k);
      c.path = catPath(s.rows, c.x, c.y, home.x, home.y);
      c.mode = 'return';
      c.alert = null;
      if (c.path.length === 0) {
        c.mode = 'patrol';
        c.f = home.f;
      }
    }
    return;
  }
  // chase or return: walk the path
  const next = c.path.shift();
  if (next) {
    c.f = dirBetween([c.x, c.y], next);
    c.x = next[0];
    c.y = next[1];
  }
  if (c.path.length > 0) {
    c.f = dirBetween([c.x, c.y], c.path[0]!);
    return;
  }
  if (c.mode === 'chase') {
    c.mode = 'look';
    c.look = 2;
  } else {
    c.mode = 'patrol';
    c.f = patrolAt(cyc, c.k).f;
  }
}

export function seen(level: Level, s: State): number {
  if (hides(tileAt(s.rows, s.mx, s.my))) return -1;
  for (let i = 0; i < s.cats.length; i++) {
    const c = s.cats[i]!;
    if (c.asleep) continue;
    for (const [x, y] of sightCells(s.rows, c.x, c.y, c.f, level.vision)) {
      if (x === s.mx && y === s.my) return i;
    }
  }
  return -1;
}

function checkCaught(level: Level, s: State): boolean {
  if (tileAt(s.rows, s.mx, s.my) === 'X') {
    s.over = 'caught';
    s.caughtBy = -2; // the trap got you
    return true;
  }
  const by = seen(level, s);
  if (by >= 0) {
    s.over = 'caught';
    s.caughtBy = by;
    return true;
  }
  return false;
}

/** Arrive at a cell: holes, pick-up, delivery. */
function arrive(level: Level, s: State) {
  const c = tileAt(s.rows, s.mx, s.my);
  if (c === 'O') {
    // pop out of the paired hole
    const holes: [number, number][] = [];
    s.rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) if (r[x] === 'O') holes.push([x, y]);
    });
    const i = holes.findIndex(([x, y]) => x === s.mx && y === s.my);
    const pair = holes[i ^ 1];
    if (pair) {
      s.mx = pair[0];
      s.my = pair[1];
    }
  }
  if (s.carry < 0) {
    const fi = level.food.findIndex((f, idx) => !s.taken[idx] && f.x === s.mx && f.y === s.my);
    if (fi >= 0) {
      s.taken[fi] = true;
      s.carry = fi;
    }
  }
  if (c === 'H' && s.carry >= 0) {
    s.delivered += FOOD_VALUE[level.food[s.carry]!.kind];
    s.deliveredIdx.push(s.carry);
    s.carry = -1;
  }
}

/** On slippery floor you keep going the way you were going until something stops you. */
function slide(level: Level, s: State, d: Dir) {
  for (let guard = 0; guard < 20 && tileAt(s.rows, s.mx, s.my) === '~'; guard++) {
    const nx = s.mx + DX[d];
    const ny = s.my + DY[d];
    const nc = tileAt(s.rows, nx, ny);
    if (!mouseWalk(nc) || nc === 'P') return;
    s.mx = nx;
    s.my = ny;
    s.slid += 1;
    arrive(level, s);
  }
}

/** A cat asleep right next to you wakes up. */
function wakeCheck(level: Level, s: State) {
  if (hides(tileAt(s.rows, s.mx, s.my))) return;
  for (const c of s.cats)
    if (c.asleep && Math.abs(c.x - s.mx) + Math.abs(c.y - s.my) === 1) {
      hear(level, s, s.mx, s.my);
      s.woke = true;
      return;
    }
}

export type Outcome = { ok: boolean; reason?: string };

/** Which cell a move toward d would land on, or null if it can't be made. Pure — for hints and highlights. */
export function moveTarget(s: State, d: Dir): { x: number; y: number; kind: 'step' | 'knock' | 'launch' | 'trap' } | null {
  const tx = s.mx + DX[d];
  const ty = s.my + DY[d];
  const c = tileAt(s.rows, tx, ty);
  if (c === 'V') return { x: tx, y: ty, kind: 'knock' };
  if (c === 'P') {
    for (let k = 3; k >= 1; k--) {
      const lx = tx + DX[d] * k;
      const ly = ty + DY[d] * k;
      const lc = tileAt(s.rows, lx, ly);
      if (mouseWalk(lc) && lc !== 'P') return { x: lx, y: ly, kind: 'launch' };
    }
    return null;
  }
  if (!mouseWalk(c)) return null;
  return { x: tx, y: ty, kind: c === 'X' ? 'trap' : 'step' };
}

export function isHeavy(level: Level, s: State, cls: MouseClass): boolean {
  return s.carry >= 0 && FOOD_HEAVY[level.food[s.carry]!.kind] && cls !== 'hauler';
}

/** Apply one action in place. Returns ok=false (and changes nothing) for an illegal action. */
export function act(level: Level, s: State, cls: MouseClass, a: Action): Outcome {
  if (s.over) return { ok: false, reason: 'over' };
  s.noise = null;
  s.slid = 0;
  s.woke = false;
  let cost = 1;
  const heavy = isHeavy(level, s, cls);

  if (a.t === 'end') {
    if (tileAt(s.rows, s.mx, s.my) !== 'H') return { ok: false, reason: 'not home' };
    s.log.push(a);
    s.over = 'ended';
    return { ok: true };
  }

  if (a.t === 'move') {
    const tg = moveTarget(s, a.d);
    if (!tg) return { ok: false, reason: 'blocked' };
    if (tg.kind === 'knock') {
      setTile(s.rows, tg.x, tg.y, '.');
      hear(level, s, tg.x, tg.y);
    } else {
      if (tg.kind === 'launch') hear(level, s, s.mx + DX[a.d], s.my + DY[a.d]);
      s.mx = tg.x;
      s.my = tg.y;
      if (heavy) cost = 2;
      arrive(level, s);
      slide(level, s, a.d);
    }
  } else if (a.t === 'dash') {
    if (s.dashes <= 0) return { ok: false, reason: 'no dash' };
    const ax = s.mx + DX[a.d];
    const ay = s.my + DY[a.d];
    const bx = ax + DX[a.d];
    const by = ay + DY[a.d];
    const ca = tileAt(s.rows, ax, ay);
    const cb = tileAt(s.rows, bx, by);
    if (!mouseWalk(ca) || ca === 'P' || !mouseWalk(cb) || cb === 'P') return { ok: false, reason: 'blocked' };
    s.dashes -= 1;
    s.mx = bx;
    s.my = by;
    if (heavy) cost = 2;
    arrive(level, s);
    slide(level, s, a.d);
  } else if (a.t === 'toss') {
    if (s.pebbles <= 0) return { ok: false, reason: 'no pebble' };
    const d = Math.abs(a.x - s.mx) + Math.abs(a.y - s.my);
    if (d > PEBBLE_RANGE || d === 0 || tileAt(s.rows, a.x, a.y) === '#') return { ok: false, reason: 'range' };
    s.pebbles -= 1;
    if (tileAt(s.rows, a.x, a.y) === 'X') setTile(s.rows, a.x, a.y, '.'); // SNAP: the trap goes off harmlessly
    hear(level, s, a.x, a.y);
  }
  // 'wait' does nothing but pass time

  s.log.push(a);
  if (checkCaught(level, s)) return { ok: true };

  // conveyor carries you one cell
  const under = tileAt(s.rows, s.mx, s.my);
  if (isBelt(under)) {
    const d = beltDir(under);
    const nx = s.mx + DX[d];
    const ny = s.my + DY[d];
    const nc = tileAt(s.rows, nx, ny);
    if (mouseWalk(nc) && nc !== 'P') {
      s.mx = nx;
      s.my = ny;
      arrive(level, s);
      if (checkCaught(level, s)) return { ok: true };
    }
  }

  for (let step = 0; step < cost; step++) {
    s.tick += 1;
    for (let i = 0; i < s.cats.length; i++) stepCat(level, s, i);
    if (checkCaught(level, s)) return { ok: true };
  }
  wakeCheck(level, s);

  const left = level.food.some((_, i) => !s.taken[i]) || s.carry >= 0;
  if (!left) s.over = 'done';
  else if (s.tick >= level.ticks) s.over = 'time';
  return { ok: true };
}

export type Result = {
  points: number;
  ticks: number;
  caught: boolean;
  finished: boolean;
  x: number; // where the thief ended up (where they were caught, if they were)
  y: number;
};

/** Replay a move list from the start. Used by the server to trust nothing. */
export function replay(level: Level, cls: MouseClass, actions: Action[]): Result | null {
  const s = initialState(level, cls);
  for (const a of actions) {
    const r = act(level, s, cls, a);
    if (!r.ok) return null;
    if (s.over) break;
  }
  return { points: s.delivered, ticks: s.tick, caught: s.over === 'caught', finished: s.over !== null, x: s.mx, y: s.my };
}

/** Score for ranking: points first, then fewer ticks. Caught runs keep what they delivered. */
export function rankScore(r: Pick<Result, 'points' | 'ticks'>): number {
  return r.points * 1000 + Math.max(0, 999 - r.ticks);
}

// ---------- solver: the best a plain mouse (no tricks) can do, against the patrol only.

export function solve(level: Level, wantPath = false): { par: number; parTicks: number; path?: Action[] } {
  const { w, h, rows, food } = level;
  const T = level.ticks;
  const F = food.length;
  const N = w * h;
  // danger[t*N + cell]: seen by a cat, or close enough to wake a sleeping one
  const danger = new Uint8Array((T + 3) * N);
  for (let t = 0; t <= T + 2; t++) {
    level.cats.forEach((_, i) => {
      const p = patrolPose(level, i, t);
      if (p.asleep) {
        for (let d = 0; d < 4; d++) {
          const nx = p.x + DX[d as Dir];
          const ny = p.y + DY[d as Dir];
          if (nx >= 0 && ny >= 0 && nx < w && ny < h) danger[t * N + ny * w + nx] = 1;
        }
        danger[t * N + p.y * w + p.x] = 1;
        return;
      }
      for (const [x, y] of sightCells(rows, p.x, p.y, p.f, level.vision)) danger[t * N + y * w + x] = 1;
    });
  }
  const hidden = new Uint8Array(N);
  const foodAt = new Int8Array(N).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hidden[y * w + x] = hides(tileAt(rows, x, y)) ? 1 : 0;
  food.forEach((f, i) => (foodAt[f.y * w + f.x] = i));
  const holes: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (tileAt(rows, x, y) === 'O') holes.push(y * w + x);
  const homeCell = level.home[1] * w + level.home[0];

  const C = F + 1;
  const M = 1 << F;
  const S = N * C * M;
  const layers: Uint8Array[] = [];
  for (let t = 0; t <= T + 2; t++) layers.push(new Uint8Array(S));
  const parent: Int32Array[] = wantPath ? layers.map(() => new Int32Array(S).fill(-1)) : [];
  const how: Int8Array[] = wantPath ? layers.map(() => new Int8Array(S)) : [];
  let bestState = -1;
  const enc = (cell: number, carry: number, mask: number) => (cell * C + (carry + 1)) * M + mask;
  layers[0]![enc(homeCell, -1, 0)] = 1;
  const safe = (t: number, cell: number) => hidden[cell] === 1 || danger[t * N + cell] === 0;
  const value = food.map((f) => FOOD_VALUE[f.kind]);
  const heavyF = food.map((f) => FOOD_HEAVY[f.kind]);

  let best = 0;
  let bestT = 0;
  for (let t = 0; t < T; t++) {
    const L = layers[t]!;
    for (let sIdx = 0; sIdx < S; sIdx++) {
      if (!L[sIdx]) continue;
      const mask = sIdx % M;
      const rest = (sIdx - mask) / M;
      const carry = (rest % C) - 1;
      const cell = (rest - (carry + 1)) / C;
      const cx = cell % w;
      const cy = (cell / w) | 0;
      const heavy = carry >= 0 && heavyF[carry]!;
      const cost = heavy ? 2 : 1;
      for (let d = -1; d < 4; d++) {
        let nc = cell;
        if (d >= 0) {
          const nx = cx + DX[d as Dir];
          const ny = cy + DY[d as Dir];
          const tc = tileAt(rows, nx, ny);
          if (!safeWalk(tc)) continue;
          nc = ny * w + nx;
        }
        const ncost = d < 0 ? 1 : cost;
        // arrive (and slide on, the same way the game does)
        let ncarry = carry;
        let nmask = mask;
        const land = () => {
          if (holes.length === 2 && (nc === holes[0] || nc === holes[1])) nc = nc === holes[0] ? holes[1]! : holes[0]!;
          const fi = foodAt[nc]!;
          if (ncarry < 0 && fi >= 0 && !(nmask & (1 << fi))) {
            ncarry = fi;
            nmask |= 1 << fi;
          }
          if (nc === homeCell && ncarry >= 0) ncarry = -1;
        };
        if (d >= 0) {
          land();
          for (let guard = 0; guard < 20 && tileAt(rows, nc % w, (nc / w) | 0) === '~'; guard++) {
            const sx = (nc % w) + DX[d as Dir];
            const sy = ((nc / w) | 0) + DY[d as Dir];
            const st = tileAt(rows, sx, sy);
            if (!mouseWalk(st) || st === 'P') break;
            nc = sy * w + sx;
            land();
          }
          if (tileAt(rows, nc % w, (nc / w) | 0) === 'X') continue;
          if (!safe(t, nc)) continue;
        }
        // belt
        const ut = tileAt(rows, nc % w, (nc / w) | 0);
        if (isBelt(ut)) {
          const bd = beltDir(ut);
          const bx = (nc % w) + DX[bd];
          const by = ((nc / w) | 0) + DY[bd];
          const bt = tileAt(rows, bx, by);
          if (bt === 'X') continue;
          if (mouseWalk(bt) && bt !== 'P') {
            nc = by * w + bx;
            land();
            if (!safe(t, nc)) continue;
          }
        }
        let ok = true;
        for (let k = 1; k <= ncost; k++) if (!safe(t + k, nc)) ok = false;
        if (!ok) continue;
        const nt = Math.min(t + ncost, T);
        const ns = enc(nc, ncarry, nmask);
        if (wantPath && !layers[nt]![ns]) {
          parent[nt]![ns] = t * S + sIdx;
          how[nt]![ns] = d;
        }
        layers[nt]![ns] = 1;
        // score delivered = mask minus carry
        let pts = 0;
        for (let i = 0; i < F; i++) if (nmask & (1 << i) && i !== ncarry) pts += value[i]!;
        if (pts > best || (pts === best && pts > 0 && nt < bestT)) {
          best = pts;
          bestT = nt;
          bestState = ns;
        }
      }
    }
  }
  if (!wantPath || bestState < 0) return { par: best, parTicks: bestT };
  const path: Action[] = [];
  let lt = bestT;
  let st = bestState;
  while (lt > 0 || st !== enc(homeCell, -1, 0)) {
    const p = parent[lt]![st]!;
    if (p < 0) break;
    const d = how[lt]![st]!;
    path.push(d < 0 ? { t: 'wait' } : { t: 'move', d: d as Dir });
    lt = Math.floor(p / S);
    st = p % S;
  }
  path.reverse();
  return { par: best, parTicks: bestT, path };
}

// ---------- generator

const ROWS_W = 9;
const ROWS_H = 11;

function connectedRows(rows: string[], walk: (c: string) => boolean): boolean {
  const w = rows[0]!.length;
  const h = rows.length;
  let start = -1;
  let count = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (walk(tileAt(rows, x, y))) {
        count++;
        if (start < 0) start = y * w + x;
      }
  if (start < 0) return false;
  const seenA = new Uint8Array(w * h);
  const q = [start];
  seenA[start] = 1;
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!;
    const cx = c % w;
    const cy = (c / w) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d as Dir];
      const ny = cy + DY[d as Dir];
      const n = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seenA[n] || !walk(tileAt(rows, nx, ny))) continue;
      seenA[n] = 1;
      q.push(n);
    }
  }
  return q.length === count;
}

function bfsDist(rows: string[], sx: number, sy: number): Int32Array {
  const w = rows[0]!.length;
  const h = rows.length;
  const dist = new Int32Array(w * h).fill(-1);
  const q = [sy * w + sx];
  dist[sy * w + sx] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!;
    const cx = c % w;
    const cy = (c / w) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d as Dir];
      const ny = cy + DY[d as Dir];
      const n = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || dist[n]! >= 0) continue;
      const t = tileAt(rows, nx, ny);
      if (!safeWalk(t)) continue;
      dist[n] = dist[c]! + 1;
      q.push(n);
    }
  }
  return dist;
}

function tryGenerate(day: string, attempt: number): Level | null {
  const R = rng(hashString(day + '#' + attempt));
  const ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const pick = <T>(arr: T[]): T => arr[Math.floor(R() * arr.length)]!;
  const theme = themeFor(day);
  const difficulty = difficultyFor(day);
  const event = eventFor(day);
  const w = ROWS_W;
  const h = ROWS_H;
  const g: string[][] = [];
  for (let y = 0; y < h; y++) {
    g.push([]);
    for (let x = 0; x < w; x++) g[y]!.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.');
  }
  const free = (x: number, y: number) => g[y]?.[x] === '.';

  // a dividing wall with doorways, sometimes a second, upright one
  const wy = ri(3, 5);
  for (let x = 1; x < w - 1; x++) g[wy]![x] = '#';
  const gaps = ri(1, 2);
  const gapXs: number[] = [];
  for (let i = 0; i < gaps; i++) {
    const gx = ri(1, w - 2);
    g[wy]![gx] = '.';
    gapXs.push(gx);
  }
  if (R() < 0.6) {
    const vx = ri(3, w - 4);
    const y0 = wy + 1;
    const len = ri(2, 3);
    for (let y = y0; y < Math.min(h - 3, y0 + len); y++) g[y]![vx] = '#';
  }
  // home in the bottom wall
  const hx = ri(2, w - 3);
  g[h - 1]![hx] = 'H';
  g[h - 2]![hx] = '.';

  // furniture
  const tables = ri(4, 5);
  let placed = 0;
  for (let i = 0; i < 24 && placed < tables; i++) {
    const tw = ri(1, 2);
    const th = tw === 2 ? ri(1, 2) : 2;
    const tx = ri(1, w - 1 - tw);
    const ty = ri(1, h - 2 - th);
    let ok = true;
    for (let y = ty; y < ty + th; y++) for (let x = tx; x < tx + tw; x++) if (!free(x, y)) ok = false;
    if (Math.abs(ty + th - (h - 2)) <= 0 && Math.abs(tx - hx) <= 1) ok = false;
    if (!ok) continue;
    for (let y = ty; y < ty + th; y++) for (let x = tx; x < tx + tw; x++) g[y]![x] = 'T';
    placed++;
  }

  // theme pieces
  const cells: [number, number][] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) cells.push([x, y]);
  const randomFree = (): [number, number] | null => {
    for (let k = 0; k < 40; k++) {
      const c = pick(cells);
      if (free(c[0], c[1]) && !(c[0] === hx && c[1] === h - 2)) return c;
    }
    return null;
  };
  const kit = THEME_KIT[theme];
  if (kit.belt) {
    const horizontal = R() < 0.5;
    const d = horizontal ? (R() < 0.5 ? '>' : '<') : R() < 0.5 ? 'v' : '^';
    const len = ri(3, 5);
    const sx = horizontal ? ri(1, w - 1 - len) : ri(1, w - 2);
    const sy = horizontal ? ri(1, h - 3) : ri(1, h - 2 - len);
    for (let i = 0; i < len; i++) {
      const x = horizontal ? sx + i : sx;
      const y = horizontal ? sy : sy + i;
      if (free(x, y)) g[y]![x] = d;
    }
  }
  if (kit.holes) {
    const a = randomFree();
    if (a) g[a[1]]![a[0]] = 'O';
    let b: [number, number] | null = null;
    for (let k = 0; k < 40 && a; k++) {
      const c = randomFree();
      if (c && Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]) >= 6) {
        b = c;
        break;
      }
    }
    if (a && b) g[b[1]]![b[0]] = 'O';
    else if (a) g[a[1]]![a[0]] = '.';
  }
  for (let i = 0; i < kit.knock; i++) {
    const c = randomFree();
    if (c) g[c[1]]![c[0]] = 'V';
  }
  if (kit.launch) {
    const c = randomFree();
    if (c) g[c[1]]![c[0]] = 'P';
  }
  // tonight's event
  if (event === 'traps') {
    for (let i = 0; i < 3; i++) {
      const c = randomFree();
      if (c && Math.abs(c[0] - hx) + Math.abs(c[1] - (h - 2)) > 2) g[c[1]]![c[0]] = 'X';
    }
  } else if (event === 'slippery') {
    for (let patch = 0; patch < 2; patch++) {
      const c = randomFree();
      if (!c) continue;
      const horizontal = R() < 0.5;
      const len = ri(2, 3);
      for (let k = 0; k < len; k++) {
        const x = c[0] + (horizontal ? k : 0);
        const y = c[1] + (horizontal ? 0 : k);
        if (free(x, y) && !(x === hx && y === h - 2)) g[y]![x] = '~';
      }
      if (R() < 0.5) {
        // a fatter puddle
        const x = c[0] + (horizontal ? 0 : 1);
        const y = c[1] + (horizontal ? 1 : 0);
        if (free(x, y) && !(x === hx && y === h - 2)) g[y]![x] = '~';
      }
    }
  }

  const rows = g.map((r) => r.join(''));
  if (!connectedRows(rows, safeWalk)) return null;
  if (!connectedRows(rows, catWalk)) return null;

  // food, far from home
  const dist = bfsDist(rows, hx, h - 1);
  const far: [number, number][] = [];
  for (const [x, y] of cells) {
    const t = tileAt(rows, x, y);
    if ((t === '.' || t === 'T' || t === '~') && dist[y * w + x]! >= 4) far.push([x, y]);
  }
  if (far.length < 8) return null;
  const kinds: FoodKind[] = ['cheese', 'sausage', 'crumb', 'crumb'];
  if (R() < 0.5) kinds.push('crumb');
  if (difficulty >= 2) kinds.push(R() < 0.5 ? 'cheese' : 'sausage');
  if (event === 'golden') kinds.unshift('golden');
  const food: Food[] = [];
  for (const kind of kinds) {
    for (let k = 0; k < 30; k++) {
      const c = pick(far);
      if (food.some((f) => Math.abs(f.x - c[0]) + Math.abs(f.y - c[1]) < 2)) continue;
      // the big prizes sit further out
      if ((kind === 'cheese' || kind === 'golden') && dist[c[1] * w + c[0]]! < (kind === 'golden' ? 8 : 7)) continue;
      food.push({ x: c[0], y: c[1], kind });
      break;
    }
  }
  if (food.length < 4) return null;

  // cats
  const nCats = difficulty === 3 ? 2 : 1;
  const cats: CatDef[] = [];
  for (let ci = 0; ci < nCats; ci++) {
    let route: [number, number][] | null = null;
    for (let k = 0; k < 30 && !route; k++) {
      if (R() < 0.45) {
        // round a table
        const tcells = cells.filter(([x, y]) => tileAt(rows, x, y) === 'T');
        if (!tcells.length) continue;
        const [tx, ty] = pick(tcells);
        let x0 = tx;
        let x1 = tx;
        let y0 = ty;
        let y1 = ty;
        while (tileAt(rows, x0 - 1, ty) === 'T') x0--;
        while (tileAt(rows, x1 + 1, ty) === 'T') x1++;
        while (tileAt(rows, tx, y0 - 1) === 'T') y0--;
        while (tileAt(rows, tx, y1 + 1) === 'T') y1++;
        const ring: [number, number][] = [];
        for (let x = x0 - 1; x <= x1 + 1; x++) ring.push([x, y0 - 1]);
        for (let y = y0; y <= y1 + 1; y++) ring.push([x1 + 1, y]);
        for (let x = x1; x >= x0 - 1; x--) ring.push([x, y1 + 1]);
        for (let y = y1; y >= y0; y--) ring.push([x0 - 1, y]);
        if (ring.every(([x, y]) => catWalk(tileAt(rows, x, y)))) route = ring;
      } else {
        // a beat: straight, then maybe a turn
        const s0 = pick(cells);
        if (!catWalk(tileAt(rows, s0[0], s0[1]))) continue;
        const r: [number, number][] = [s0];
        let d = Math.floor(R() * 4) as Dir;
        const len = ri(4, 7);
        let turned = false;
        while (r.length < len) {
          const last = r[r.length - 1]!;
          const nx = last[0] + DX[d];
          const ny = last[1] + DY[d];
          if (catWalk(tileAt(rows, nx, ny)) && !r.some(([x, y]) => x === nx && y === ny)) {
            r.push([nx, ny]);
            continue;
          }
          if (turned) break;
          turned = true;
          d = ((d + (R() < 0.5 ? 1 : 3)) % 4) as Dir;
        }
        if (r.length >= 4) route = r;
      }
    }
    if (!route) return null;
    // the cat must not start right by the burrow
    const cyc = patrolCycle(route);
    const start = ri(0, cyc.length - 1);
    cats.push({ route, start });
  }

  const level: Level = {
    day,
    number: heistNumber(day),
    theme,
    w,
    h,
    rows,
    food,
    cats,
    home: [hx, h - 1],
    ticks: [0, 44, 48, 52][difficulty]!,
    vision: difficulty === 1 ? 3 : 4,
    par: 0,
    parTicks: 0,
    total: food.reduce((a, f) => a + FOOD_VALUE[f.kind], 0),
    difficulty,
    event,
  };
  // nobody gets spotted standing at the door on tick 0
  const s0 = initialState(level, 'scout');
  s0.mx = hx;
  s0.my = h - 2;
  if (seen(level, s0) >= 0) return null;

  const { par, parTicks } = solve(level);
  if (par < Math.ceil(level.total * 0.5)) return null;
  // the cat has to matter: without it the plain mouse must do better or faster
  const free0 = solve({ ...level, cats: [] });
  if (free0.par === par && free0.parTicks >= parTicks - 1) return null;
  level.par = par;
  level.parTicks = parTicks;
  return level;
}

export function generateLevel(day: string): Level {
  for (let attempt = 0; attempt < 400; attempt++) {
    const l = tryGenerate(day, attempt);
    if (l) return l;
  }
  throw new Error('no level for ' + day);
}
