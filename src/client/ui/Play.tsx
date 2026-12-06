import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  act,
  cloneState,
  DX,
  DY,
  FOOD_HEAVY,
  FOOD_VALUE,
  hides,
  initialState,
  isHeavy,
  moveTarget,
  PEBBLE_RANGE,
  sightCells,
  tileAt,
  type Action,
  type FoodKind,
  type Dir,
  type Level,
  type MouseClass,
  type State,
} from '../../shared/game';
import { drawBoard, type View } from '../lib/draw';
import type { Sprites } from '../lib/art';
import { CLASS_INFO, THEME_NAME } from '../lib/art';
import { music, sfx, isMuted, setMuted } from '../lib/sfx';
import { fx } from '../lib/fx';
import type { Ghost } from '../../shared/api';
import { save, store } from '../lib/api';
import { Cheese, Icon } from './Icon';

type Props = {
  level: Level;
  cls: MouseClass;
  sprites: Sprites;
  ghost: Ghost | null;
  fallen: [number, number, number][];
  onFinish: (s: State) => void;
  onQuit: () => void;
};

type Coach = 'move' | 'sight' | 'carry' | 'heavy' | 'hide' | 'home' | 'ability';

const COACH_TEXT: Record<Coach, string> = {
  move: 'Tap a blue circle (or swipe) to sneak one tile.',
  sight: 'Red stripes = where the cat is looking. Never end a move in them.',
  carry: 'Got it! Now carry it back to the hole at the bottom.',
  heavy: 'Cheese is heavy: every step lets the cat take two.',
  hide: 'Under furniture nobody can see you. Wait there for the cat to pass.',
  home: 'Each trip home banks the food. Owners return when the clock runs out.',
  ability: '',
};

function legalHints(level: Level, s: State, cls: MouseClass, aim: View['aim']): View['hints'] {
  const out: View['hints'] = [];
  if (s.over) return out;
  for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
    if (aim === 'dash') {
      const t = cloneState(s);
      if (!act(level, t, cls, { t: 'dash', d }).ok) continue;
      out.push({ x: s.mx + DX[d] * 2, y: s.my + DY[d] * 2, danger: t.over === 'caught', kind: 'dash' });
    } else {
      const tg = moveTarget(s, d);
      if (!tg) continue;
      const t = cloneState(s);
      act(level, t, cls, { t: 'move', d });
      out.push({ x: tg.x, y: tg.y, danger: t.over === 'caught', kind: tg.kind });
    }
  }
  return out;
}

type GhostStep = { x: number; y: number; carry: FoodKind | null };

/** Where the leader's thief stood after each tick of their run. */
function ghostTrack(level: Level, g: Ghost | null): GhostStep[] {
  if (!g) return [];
  const s = initialState(level, g.cls);
  const at = (): GhostStep => ({ x: s.mx, y: s.my, carry: s.carry >= 0 ? (level.food[s.carry]?.kind ?? null) : null });
  const out: GhostStep[] = [at()];
  for (const a of g.actions) {
    if (s.over || !act(level, s, g.cls, a).ok) break;
    out[s.tick] = at();
  }
  for (let i = 1; i < out.length; i++) out[i] ??= out[i - 1]!;
  return out;
}

const ghostBanked = new WeakMap<Ghost, number[]>();
/** How much the leader had banked by this tick. */
function ghostScore(level: Level, g: Ghost, tick: number): number {
  let b = ghostBanked.get(g);
  if (!b) {
    const s = initialState(level, g.cls);
    b = [0];
    for (const a of g.actions) {
      if (s.over || !act(level, s, g.cls, a).ok) break;
      b[s.tick] = s.delivered;
    }
    for (let i = 1; i < b.length; i++) b[i] ??= b[i - 1]!;
    ghostBanked.set(g, b);
  }
  return b[Math.min(tick, b.length - 1)] ?? 0;
}

/** 0 = safe … 1 = the next cell is in a cat's eyes. */
function dangerOf(level: Level, s: State): number {
  if (s.over) return 0;
  if (hides(tileAt(s.rows, s.mx, s.my))) return 0;
  let best = 0;
  for (const c of s.cats) {
    if (c.asleep) {
      if (Math.abs(c.x - s.mx) + Math.abs(c.y - s.my) <= 2) best = Math.max(best, 0.4);
      continue;
    }
    if (c.mode !== 'patrol') best = Math.max(best, 0.7);
    for (const [x, y] of sightCells(s.rows, c.x, c.y, c.f, level.vision)) {
      const d = Math.abs(x - s.mx) + Math.abs(y - s.my);
      best = Math.max(best, d <= 1 ? 0.85 : d === 2 ? 0.5 : d === 3 ? 0.2 : 0);
    }
  }
  return best;
}

export function Play({ level, cls, sprites, ghost, fallen, onFinish, onQuit }: Props) {
  const [state, setState] = useState<State>(() => initialState(level, cls));
  const [history, setHistory] = useState<State[]>([]);
  const [aim, setAim] = useState<View['aim']>('move');
  const [muted, setMutedS] = useState(isMuted());
  const [firstTime] = useState(() => !store<Coach[]>('coach', []).includes('move'));
  const [seenCoach, setSeenCoach] = useState<Coach[]>(() => {
    const seen = store<Coach[]>('coach', []);
    return seen.includes('move') ? seen : [...seen, 'move'];
  });
  const [coach, setCoach] = useState<Coach | null>(firstTime ? 'move' : null);
  const coachAt = useRef(0);
  useEffect(() => save('coach', seenCoach), [seenCoach]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View | null>(null);
  const [size, setSize] = useState(32);

  const heavy = isHeavy(level, state, cls);
  const onHome = tileAt(state.rows, state.mx, state.my) === 'H';

  // ---- coach marks: one note at a time, each shown once ever
  const showCoach = useCallback(
    (c: Coach) => {
      if (seenCoach.includes(c)) return;
      // let the current note be read before the next one takes its place
      if (coach && coach !== 'move' && performance.now() - coachAt.current < 4000) return;
      coachAt.current = performance.now();
      setSeenCoach([...seenCoach, c]);
      setCoach(c);
    },
    [seenCoach, coach]
  );

  /** Notes that depend on where the thief now stands. */
  const situationalCoach = useCallback(
    (s: State) => {
      if (s.over) return;
      const near = s.cats.some((c) =>
        sightCells(s.rows, c.x, c.y, c.f, level.vision)
          .slice(1)
          .some(([x, y]) => Math.abs(x - s.mx) + Math.abs(y - s.my) <= 2)
      );
      if (near && !seenCoach.includes('sight')) return showCoach('sight');
      const byTable = [0, 1, 2, 3].some((d) => tileAt(s.rows, s.mx + DX[d as Dir], s.my + DY[d as Dir]) === 'T');
      if (byTable && seenCoach.includes('sight')) showCoach('hide');
    },
    [level.vision, seenCoach, showCoach]
  );

  // ---- sizing
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize(Math.max(18, Math.floor(Math.min(r.width / level.w, r.height / level.h))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [level.w, level.h]);

  const track = useMemo(() => ghostTrack(level, ghost), [level, ghost]);

  // heartbeat vignette: red closing in when a cat is about to see you
  useEffect(() => {
    const d = dangerOf(level, state);
    fx.setDanger(d);
    music.setTension(d);
  }, [level, state]);
  // the sneaky tune plays while the heist is on
  useEffect(() => {
    if (state.over || muted) music.stop();
    else music.start();
  }, [state.over, muted]);
  useEffect(
    () => () => {
      fx.setDanger(0);
      music.stop();
    },
    []
  );

  const tossCells = useMemo(() => {
    const out: [number, number][] = [];
    if (aim !== 'toss') return out;
    for (let y = 0; y < level.h; y++)
      for (let x = 0; x < level.w; x++) {
        const d = Math.abs(x - state.mx) + Math.abs(y - state.my);
        if (d > 0 && d <= PEBBLE_RANGE && tileAt(state.rows, x, y) !== '#') out.push([x, y]);
      }
    return out;
  }, [aim, state, level]);

  // ---- view & render loop
  useEffect(() => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const prev = viewRef.current;
    const gNow = track.length ? track[Math.min(state.tick, track.length - 1)]! : null;
    const gPrev = track.length ? track[Math.min(Math.max(0, state.tick - 1), track.length - 1)]! : null;
    const v: View = {
      level,
      state,
      cls,
      sprites,
      size,
      dpr,
      anim: prev?.anim ?? null,
      floats: prev?.floats ?? [],
      hints: legalHints(level, state, cls, aim === 'toss' ? 'move' : aim),
      aim,
      tossCells,
      caughtAt: prev?.caughtAt ?? 0,
      ghost:
        gNow && gPrev && ghost
          ? { x: gNow.x, y: gNow.y, px: gPrev.x, py: gPrev.y, carry: gNow.carry, head: sprites.heads[ghost.cls] }
          : null,
      fallen,
    };
    if (aim === 'toss') v.hints = [];
    viewRef.current = v;
  }, [level, state, cls, sprites, size, aim, tossCells, track, ghost, fallen]);

  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      const v = viewRef.current;
      const c = canvasRef.current;
      if (v && c) {
        const W = v.level.w * v.size;
        const H = v.level.h * v.size;
        if (c.width !== Math.ceil(W * v.dpr)) {
          c.width = Math.ceil(W * v.dpr);
          c.height = Math.ceil(H * v.dpr);
          c.style.width = W + 'px';
          c.style.height = H + 'px';
        }
        const ctx = c.getContext('2d');
        if (ctx) drawBoard(ctx, v, now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- acting
  const doAction = useCallback(
    (a: Action) => {
      if (state.over) return;
      const next = cloneState(state);
      const before = { carry: state.carry, delivered: state.delivered, rows: state.rows };
      const r = act(level, next, cls, a);
      if (!r.ok) return;
      const v = viewRef.current;
      const now = performance.now();
      if (v) {
        v.anim = {
          from: { mx: state.mx, my: state.my, cats: state.cats.map((c) => ({ x: c.x, y: c.y })) },
          start: now,
          dur: a.t === 'dash' || (a.t === 'move' && moveTarget(state, a.d)?.kind === 'launch') ? 220 : 150,
        };
      }
      const float = (x: number, y: number, text: string, color: string) => v?.floats.push({ x, y, text, color, start: now });
      // a board cell → where it is on the screen, for the full-screen effects
      const scr = (x: number, y: number): [number, number] => {
        const r = canvasRef.current?.getBoundingClientRect();
        return r ? [r.left + (x + 0.5) * size, r.top + (y + 0.5) * size] : [innerWidth / 2, innerHeight / 2];
      };

      const sprung = a.t === 'toss' && tileAt(state.rows, a.x, a.y) === 'X';
      if (sprung) {
        sfx.snap();
        float(a.x, a.y, 'snap!', '#c63a2b');
        fx.shake(4, 200);
      } else if (next.rows.join() !== before.rows.join()) {
        sfx.crash();
        fx.shake(8, 320);
        fx.buzz(40);
        if (next.noise) {
          float(next.noise[0], next.noise[1], 'CRASH!', '#c63a2b');
          fx.dust(...scr(next.noise[0], next.noise[1]), 0, 1);
        }
      } else if (a.t === 'move' && moveTarget(state, a.d)?.kind === 'launch') {
        sfx.pop();
        float(state.mx + DX[a.d], state.my + DY[a.d], 'POP!', '#c63a2b');
      } else if (a.t === 'toss') {
        sfx.pop();
        float(a.x, a.y, 'clack!', '#2c4f8f');
      } else if (isHeavy(level, state, cls) && a.t !== 'wait') sfx.heavy();
      else sfx.step();

      if (next.slid > 0 && a.t !== 'toss' && a.t !== 'wait' && a.t !== 'end') {
        sfx.slide();
        float(next.mx, next.my, 'wheee!', '#2c4f8f');
        fx.dust(...scr(next.mx, next.my), DX[a.d], DY[a.d]);
      }
      if (next.woke) {
        sfx.hiss();
        fx.flash('#c63a2b', 0.22, 300);
        fx.buzz(70);
        next.cats.forEach((c, i) => {
          if (state.cats[i]?.asleep && !c.asleep) float(c.x, c.y, '!', '#c63a2b');
        });
      }

      if (next.carry >= 0 && before.carry < 0) {
        sfx.pick();
        const f = level.food[next.carry]!;
        float(next.mx, next.my, `+${FOOD_VALUE[f.kind]}`, '#a86a00');
        if (f.kind === 'golden') {
          sfx.golden();
          fx.flash('#ffd34d', 0.35, 420);
          fx.sparkle(...scr(next.mx, next.my), '#ffd34d', 28);
          fx.buzz([30, 30, 30]);
        } else fx.sparkle(...scr(next.mx, next.my), '#ffe08a', 12);
        showCoach('carry');
        if (FOOD_HEAVY[f.kind] && cls !== 'hauler') setTimeout(() => showCoach('heavy'), 1800);
      }
      if (next.delivered > before.delivered) {
        sfx.deliver();
        float(next.mx, next.my - 1, `+${next.delivered - before.delivered} home!`, '#2f7a3a');
        fx.confetti(...scr(next.mx, next.my), 46, 0.9);
        showCoach('home');
      }
      if (next.over === 'caught') {
        if (v) v.caughtAt = now;
        if (next.caughtBy === -2) {
          sfx.snap();
          fx.flash('#c63a2b', 0.4, 380);
          fx.shake(12, 380);
          fx.buzz([90, 40, 90]);
          float(next.mx, next.my, 'SNAP!', '#c63a2b');
        } else {
          sfx.caught();
          fx.claw();
        }
      }
      if (next.over === 'done') {
        sfx.win();
        fx.cheeseRain(30);
        fx.confetti(innerWidth / 2, innerHeight * 0.55, 120, 1.4);
      }
      if (next.carry < 0 || before.carry >= 0) situationalCoach(next);
      if (a.t === 'dash' || a.t === 'toss') setAim('move');
      setHistory((h) => [...h, state]);
      setState(next);
    },
    [state, level, cls, size, showCoach, situationalCoach]
  );

  const undo = useCallback(() => {
    if (!history.length) return;
    sfx.undo();
    const prev = history[history.length - 1]!;
    setHistory((h) => h.slice(0, -1));
    setState(prev);
    if (viewRef.current) {
      viewRef.current.anim = null;
      viewRef.current.caughtAt = 0;
    }
  }, [history]);

  // time up / all done → hand in after a beat
  useEffect(() => {
    if (state.over === 'time' || state.over === 'done' || state.over === 'ended') {
      const t = setTimeout(() => onFinish(state), state.over === 'ended' ? 150 : 1100);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [state, onFinish]);

  // ---- input: tap, swipe, keys
  const tapCell = useCallback(
    (x: number, y: number) => {
      if (state.over) return;
      if (aim === 'toss') {
        if (tossCells.some(([tx, ty]) => tx === x && ty === y)) doAction({ t: 'toss', x, y });
        else setAim('move');
        return;
      }
      const dx = x - state.mx;
      const dy = y - state.my;
      if (dx === 0 && dy === 0) {
        doAction({ t: 'wait' });
        return;
      }
      const d: Dir | null = dx === 0 ? (dy < 0 ? 0 : 2) : dy === 0 ? (dx > 0 ? 1 : 3) : null;
      if (d === null) return;
      const dist = Math.abs(dx) + Math.abs(dy);
      if (aim === 'dash' && dist === 2) {
        doAction({ t: 'dash', d });
        return;
      }
      if (dist === 1) {
        doAction({ t: 'move', d });
        return;
      }
      // launched landing cell or tapping further along a line: step that way
      const tg = moveTarget(state, d);
      if (tg && tg.x === x && tg.y === y) doAction({ t: 'move', d });
    },
    [state, aim, tossCells, doAction]
  );

  const ptr = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (e: PointerEvent) => {
    ptr.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerUp = (e: PointerEvent) => {
    const p = ptr.current;
    ptr.current = null;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.hypot(dx, dy) > 24 && aim !== 'toss') {
      const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      doAction(aim === 'dash' ? { t: 'dash', d } : { t: 'move', d });
      return;
    }
    const r = canvasRef.current!.getBoundingClientRect();
    tapCell(Math.floor((e.clientX - r.left) / size), Math.floor((e.clientY - r.top) / size));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Dir> = {
        ArrowUp: 0,
        KeyW: 0,
        ArrowRight: 1,
        KeyD: 1,
        ArrowDown: 2,
        KeyS: 2,
        ArrowLeft: 3,
        KeyA: 3,
      };
      const d = map[e.code];
      if (d !== undefined) {
        e.preventDefault();
        doAction(e.shiftKey || aim === 'dash' ? { t: 'dash', d } : { t: 'move', d });
      } else if (e.code === 'Space') {
        e.preventDefault();
        doAction({ t: 'wait' });
      } else if (e.code === 'KeyZ' || e.code === 'Backspace') undo();
      else if (e.code === 'Escape') setAim('move');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doAction, undo, aim]);

  // ---- HUD numbers
  const left = Math.max(0, level.ticks - state.tick);
  const timeFrac = left / level.ticks;
  const info = CLASS_INFO[cls];
  const charges = cls === 'scout' ? state.dashes : cls === 'trickster' ? state.pebbles : null;
  const hidden = hides(tileAt(state.rows, state.mx, state.my));

  return (
    <div className="flex flex-col h-full max-w-[560px] mx-auto px-2 pt-2 pb-2 gap-2 select-none">
      {/* top bar */}
      <div className="flex items-center gap-2">
        <button className="btn bg-paper px-2.5 py-1 text-sm" onClick={onQuit} aria-label="Back to the briefing">
          <Icon name="plainArrow" className="w-[1.1em] h-[1.1em] rotate-90" />
        </button>
        <div className="flex-1 min-w-0 leading-tight">
          <div className="font-hand text-[22px] text-[color:var(--desk-ink,inherit)] truncate dark:text-paper">
            Heist #{level.number} · {THEME_NAME[level.theme]}
          </div>
        </div>
        <button
          className="btn bg-paper px-2.5 py-1 text-sm"
          onClick={() => {
            setMuted(!muted);
            setMutedS(!muted);
          }}
          aria-label={muted ? 'Sound on' : 'Mute'}
        >
          <Icon name={muted ? 'soundOff' : 'soundOn'} />
        </button>
      </div>

      {/* status */}
      <div className="paper rounded-xl px-3 py-2 flex items-center gap-3 text-[15px]">
        <div className="flex-1">
          <div className="flex justify-between font-black text-ink">
            <span className="inline-flex items-center gap-1.5"><Icon name="hourglass" /> {left} {left === 1 ? 'move' : 'moves'} till the owners are home</span>
          </div>
          <div className="h-2 mt-1 rounded-full bg-paper-2 overflow-hidden border border-ink/40">
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{ width: `${timeFrac * 100}%`, background: timeFrac < 0.25 ? '#c63a2b' : '#3b2a1e' }}
            />
          </div>
        </div>
        <div className="text-right leading-none">
          <div className="font-black text-[22px] text-ink">
            {state.delivered}
            <Cheese className="w-[22px] h-[22px] ml-1 align-[-3px]" />
          </div>
          <div className="text-[12px] text-ink-soft font-extrabold">par {level.par}</div>
          {ghost && (
            <div className="text-[11px] font-extrabold text-blue inline-flex items-center gap-0.5 mt-0.5" title={`u/${ghost.username}'s best run`}>
              <Icon name="ghost" className="w-[12px] h-[12px]" /> {ghostScore(level, ghost, state.tick)}
            </div>
          )}
        </div>
      </div>

      {/* coach note */}
      <div className="h-[34px] flex items-center justify-center relative z-10">
        {coach ? (
          <button
            key={coach}
            className="note absolute top-0 max-w-[96%] font-hand text-[21px] leading-tight text-blue bg-[#fff8c9] px-3 py-1 rounded-sm shadow-md border border-[#e6d98a] cursor-pointer"
            onClick={() => setCoach(null)}
          >
            {COACH_TEXT[coach]} <Icon name="cancel" className="w-[14px] h-[14px] text-ink-soft" />
          </button>
        ) : (
          <div className="font-hand text-[19px] leading-tight text-center text-ink-soft dark:text-paper/70 truncate max-w-full">
            {state.carry >= 0
              ? heavy
                ? 'Carrying heavy cheese: the cat moves twice per step'
                : 'Carrying food: get it home'
              : hidden && !onHome
                ? 'Hidden. The cat can walk right past.'
                : aim === 'dash'
                  ? 'Dash: tap a dotted circle two tiles away'
                  : aim === 'toss'
                    ? 'Tap a square to toss a pebble there'
                    : `${info.name}: ${info.power}`}
          </div>
        )}
      </div>

      {/* board */}
      <div ref={wrapRef} className="flex-1 min-h-0 flex items-center justify-center relative">
        <canvas
          ref={canvasRef}
          className="rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.3)] touch-none"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          role="img"
          aria-label="Heist map. Use arrow keys to move, space to wait, Z to undo."
        />
        {state.over === 'caught' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/20 rounded-md">
            <div className="stamp pop-in text-marker text-[40px] bg-paper/90">{state.caughtBy === -2 ? 'Snap! Mousetrap' : 'Caught!'}</div>
            <div className="flex gap-2 rise">
              <button className="btn bg-cheese px-4 py-2 text-[17px]" onClick={undo} autoFocus>
                <Icon name="anticlockwiseRotation" /> Undo last move
              </button>
              <button className="btn bg-paper px-4 py-2 text-[15px]" onClick={() => onFinish(state)}>
                Hand in ({state.delivered} <Cheese />)
              </button>
            </div>
          </div>
        )}
        {state.over === 'time' && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="stamp pop-in text-ink text-[30px] bg-paper/90">Owners are home</div>
          </div>
        )}
        {state.over === 'done' && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="stamp pop-in text-[#2f7a3a] text-[34px] bg-paper/90">Clean sweep!</div>
          </div>
        )}
      </div>

      {/* controls */}
      <div className="flex gap-2 justify-center">
        <button className="btn bg-paper px-3 py-2.5 text-[15px] flex-1 max-w-[120px]" onClick={undo} disabled={!history.length}>
          <Icon name="anticlockwiseRotation" /> Undo
        </button>
        <button
          className="btn bg-paper px-3 py-2.5 text-[15px] flex-1 max-w-[120px]"
          onClick={() => doAction({ t: 'wait' })}
          disabled={!!state.over}
        >
          <Icon name="pauseButton" /> Wait
        </button>
        {charges !== null && (
          <button
            className={`btn px-3 py-2.5 text-[15px] flex-1 max-w-[140px] ${aim !== 'move' ? 'bg-blue text-paper' : 'bg-paper'}`}
            onClick={() => setAim(aim === 'move' ? (cls === 'scout' ? 'dash' : 'toss') : 'move')}
            disabled={!!state.over || charges <= 0}
          >
            <Icon name={cls === 'scout' ? 'sprint' : 'stonePile'} /> {cls === 'scout' ? 'Dash' : 'Pebble'} ×{charges}
          </button>
        )}
        {onHome && state.delivered > 0 && !state.over && (
          <button className="btn bg-cheese px-3 py-2.5 text-[15px] flex-1 max-w-[150px]" onClick={() => doAction({ t: 'end' })}>
            <Icon name="house" /> Call it a night
          </button>
        )}
      </div>
    </div>
  );
}
