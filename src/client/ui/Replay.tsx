import { useEffect, useRef, useState } from 'react';
import { act, cloneState, initialState, type Level, type State } from '../../shared/game';
import type { Ghost } from '../../shared/api';
import type { Sprites } from '../lib/art';
import { drawBoard, type View } from '../lib/draw';
import { Cheese, Icon } from './Icon';

const STEP = 330; // ms per move

/** Today's #1 route, played back move by move on the real board. Only shown after you've played. */
export function Replay({ level, ghost, sprites, mine }: { level: Level; ghost: Ghost; sprites: Sprites; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    const el = wrap.current;
    const c = canvas.current;
    if (!el || !c) return;
    const size = Math.max(16, Math.floor(Math.min(el.clientWidth, 420) / level.w));
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.ceil(level.w * size * dpr);
    c.height = Math.ceil(level.h * size * dpr);
    c.style.width = `${level.w * size}px`;
    c.style.height = `${level.h * size}px`;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    let s: State = initialState(level, ghost.cls);
    let i = 0;
    let at = performance.now();
    let pause = 0;
    const view: View = {
      level,
      state: s,
      cls: ghost.cls,
      sprites,
      size,
      dpr,
      anim: null,
      floats: [],
      hints: [],
      aim: 'move',
      tossCells: [],
      caughtAt: 0,
      ghost: null,
      fallen: [],
    };
    let raf = 0;
    const frame = (now: number) => {
      if (now - at >= STEP && now >= pause) {
        at = now;
        const a = ghost.actions[i];
        if (!a || s.over) {
          // hold the last frame a moment, then start over
          s = initialState(level, ghost.cls);
          i = 0;
          view.anim = null;
          view.floats = [];
          pause = now + 1200;
        } else {
          const prev = s;
          const n = cloneState(prev);
          act(level, n, ghost.cls, a);
          view.anim = { from: { mx: prev.mx, my: prev.my, cats: prev.cats.map((k) => ({ x: k.x, y: k.y })) }, start: now, dur: 200 };
          if (n.delivered > prev.delivered) view.floats.push({ x: n.mx, y: n.my - 1, text: `+${n.delivered - prev.delivered} home!`, color: '#2f7a3a', start: now });
          s = n;
          i++;
        }
        view.state = s;
      }
      drawBoard(ctx, view, now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [open, level, ghost, sprites]);

  if (!open)
    return (
      <button className="btn bg-paper text-[15px] py-2 w-full" onClick={() => setOpen(true)}>
        <Icon name="ghost" className="text-blue" /> {mine ? 'Watch your #1 route' : `Watch the #1 route by u/${ghost.username}`}
      </button>
    );
  return (
    <div className="rounded-lg border border-ink/20 bg-paper-2/40 p-2 flex flex-col items-center gap-1.5">
      <div className="text-[13px] font-extrabold text-ink flex items-center gap-1.5">
        <Icon name="ghost" className="text-blue" /> u/{ghost.username}: {ghost.points} <Cheese /> in {ghost.ticks} moves
        <button className="ml-2 text-ink-soft underline" onClick={() => setOpen(false)}>
          close
        </button>
      </div>
      <div ref={wrap} className="w-full flex justify-center">
        <canvas ref={canvas} className="rounded-md shadow-[0_6px_16px_rgba(0,0,0,0.25)]" aria-label="Replay of today's best route" />
      </div>
    </div>
  );
}
