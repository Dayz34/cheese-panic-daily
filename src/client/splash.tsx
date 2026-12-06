import './index.css';

import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { requestExpandedMode } from '@devvit/web/client';
import type { InitResponse } from '../shared/api';
import { api } from './lib/api';
import { loadSprites, THEME_NAME } from './lib/art';
import { drawThumbLive } from './lib/draw';
import { act, initialState } from '../shared/game';
import { eventInfo } from './lib/events';
import { Countdown } from './ui/Countdown';
import { Cheese, Icon } from './ui/Icon';

const fmtDay = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The feed thumbnail, alive: cats walk their beats, food bobs, a thief peeks out. No spoilers. */
function Thumb({ init }: { init: InitResponse }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    let raf = 0;
    const level = init.level;
    void loadSprites(level.theme).then((sprites) => {
      const c = ref.current;
      if (!c || !live) return;
      const S = 14;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      c.width = level.w * S * dpr;
      c.height = level.h * S * dpr;
      c.style.width = `${level.w * S}px`;
      c.style.height = `${level.h * S}px`;
      const ctx = c.getContext('2d')!;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let s = initialState(level, 'scout');
      let from: { x: number; y: number }[] | null = null;
      let at = performance.now();
      const STEP = 650;
      const frame = (now: number) => {
        if (!live) return;
        if (!still && now - at >= STEP) {
          at = now;
          from = s.cats.map((k) => ({ x: k.x, y: k.y }));
          // the thief waits safely at home, so the cats just walk their beats
          if (s.tick >= level.ticks - 1 || s.over) s = initialState(level, 'scout');
          else act(level, s, 'scout', { t: 'wait' });
        }
        drawThumbLive(ctx, level, S, dpr, sprites, s, from, (now - at) / 420, now);
        if (!still) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [init]);
  return <canvas ref={ref} className="rotate-3 shadow-[0_6px_16px_rgba(0,0,0,0.35)] rounded-[3px]" aria-label="Today's map, with the cats on patrol" />;
}

export const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  useEffect(() => {
    api.init().then(setInit).catch(() => undefined);
  }, []);
  const level = init?.level;
  const played = Boolean(init?.best);

  return (
    <div className="h-full w-full flex items-center justify-center p-2 overflow-hidden">
      <div className="paper relative w-full h-full max-w-[640px] rounded-lg px-4 py-3 flex flex-col overflow-hidden">
        <div className="flex gap-3 shrink-0">
          <div className="flex-1 min-w-0 flex flex-col">
            <img src="/img/logo.webp" alt="Cheese Panic" className="w-[min(230px,60%)] h-auto -rotate-2 -ml-1" />
            {level ? (
              <>
                <div className="font-hand text-[25px] leading-tight text-ink mt-1">
                  Heist #{level.number}: {THEME_NAME[level.theme]}
                </div>
                <div className="text-[13px] font-extrabold text-ink-soft">{fmtDay(init!.day)}</div>
                {(() => {
                  const ev = eventInfo(level.event, level.theme);
                  return (
                    <div
                      className="self-start mt-1 inline-flex items-center gap-1.5 rounded-full border-2 px-2 py-0.5 text-[12.5px] font-black bg-[#fffaf0] -rotate-1"
                      style={{ borderColor: ev.color, color: ev.color }}
                    >
                      <Icon name={ev.icon} className="w-[1.2em] h-[1.2em]" /> {ev.title}
                    </div>
                  );
                })()}
              </>
            ) : (
              <div className="font-hand text-[24px] text-ink mt-1">Today's heist…</div>
            )}
            <p className="text-[14px] font-extrabold text-ink mt-2 leading-snug">
              Sneak past the cat, haul the food home. A new map every day, the same map for everyone.
            </p>
          </div>
          <div className="hidden min-[360px]:flex flex-col items-center justify-start pt-2 pr-1">
            {init ? <Thumb init={init} /> : <div className="w-[126px] h-[154px]" />}
          </div>
        </div>

        {/* the cast: three thieves eyeing the cat */}
        <div className="relative flex-1 min-h-[70px] max-h-[200px] flex items-end justify-between pointer-events-none">
          <div className="flex items-end -space-x-3 h-full max-h-[130px]">
            <img src="/img/hauler.webp" alt="" className="h-[78%] w-auto" />
            <img src="/img/scout.webp" alt="" className="h-[92%] w-auto" />
            <img src="/img/trickster.webp" alt="" className="h-[70%] w-auto" />
          </div>
          <img src="/img/cat.webp" alt="" className="h-full max-h-[190px] w-auto -mr-2" />
        </div>

        {init && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] font-black text-ink mt-2">
            <span>
              <Icon name="mouse" /> {init.colony.thieves} thieves today
            </span>
            <span>
              <Cheese /> colony pantry {init.colony.today}/{init.colony.goal}
            </span>
            {init.streak > 0 && (
              <span className="text-marker">
                <Icon name="flame" /> {init.streak}-day streak
              </span>
            )}
            {played && (
              <span>
                <Icon name="checkMark" /> your best {init.best!.points} <Cheese />
                {init.rank ? ` · #${init.rank}` : ''}
              </span>
            )}
            {init.ghost && !played && (
              <span className="text-blue">
                <Icon name="crown" /> u/{init.ghost.username} leads with {init.ghost.points}
              </span>
            )}
            <Countdown className="text-ink-soft" />
          </div>
        )}

        <button
          className="btn bg-cheese text-ink text-[20px] py-2.5 mt-2.5 w-full"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game', { title: 'Cheese Panic' })}
        >
          {played ? 'Beat your route' : 'Start the heist'}
        </button>

      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
