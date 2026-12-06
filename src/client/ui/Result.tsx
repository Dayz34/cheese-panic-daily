import { useEffect, useRef, useState } from 'react';
import { context, showLoginPrompt, showToast } from '@devvit/web/client';
import type { InitResponse, SubmitResponse } from '../../shared/api';
import { eventFor, heistNumber, themeFor, type Level, type MouseClass, type State } from '../../shared/game';
import { api } from '../lib/api';
import { CLASS_INFO, FOOD_EMOJI, THEME_NAME, type Sprites } from '../lib/art';
import { eventInfo } from '../lib/events';
import { Replay } from './Replay';
import { fx } from '../lib/fx';
import { sfx } from '../lib/sfx';
import { Countdown } from './Countdown';
import { Cheese, Icon } from './Icon';

type Props = {
  init: InitResponse;
  level: Level;
  cls: MouseClass;
  run: State;
  res: SubmitResponse | null;
  error: boolean;
  sprites: Sprites;
  onAgain: () => void;
};

const nextDay = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);

/** What tomorrow's heist will be, so there's a reason to come back. */
function Tomorrow({ today }: { today: string }) {
  const d = nextDay(today);
  const theme = themeFor(d);
  const ev = eventInfo(eventFor(d), theme);
  return (
    <div className="rounded-lg border-2 border-dashed border-ink/25 px-3 py-2 flex items-center gap-3 bg-[#fffaf0]">
      <Icon name={ev.icon} className="w-9 h-9 shrink-0" />
      <div className="leading-tight min-w-0">
        <div className="text-[11px] font-black uppercase tracking-wider text-ink-soft">Tomorrow</div>
        <div className="font-hand text-[21px] text-ink truncate">
          Heist #{heistNumber(d)}: {THEME_NAME[theme]}
        </div>
        <div className="text-[12.5px] font-extrabold" style={{ color: ev.color }}>
          {ev.title}
        </div>
        <Countdown className="text-[12px] font-extrabold text-ink-soft" />
      </div>
    </div>
  );
}

function shareText(level: Level, cls: MouseClass, run: State, res: SubmitResponse | null): string {
  const loot = run.deliveredIdx.map((i) => FOOD_EMOJI[level.food[i]!.kind]).join('') || '—';
  const vs = run.delivered > level.par ? `beat par by ${run.delivered - level.par}` : run.delivered === level.par ? 'matched par' : `par ${level.par}`;
  const end = run.over === 'caught' ? '🐾 caught on the way' : run.over === 'done' ? '✨ clean sweep' : '🏠 home safe';
  const streak = res && res.streak > 1 ? ` · 🔥${res.streak}` : '';
  return `Cheese Panic Heist #${level.number} · ${THEME_NAME[level.theme]}\n\n${loot} = ${run.delivered} 🧀 (${vs})\n${CLASS_INFO[cls].name} · ${run.tick}/${level.ticks} moves · ${end}${streak}`;
}

export function Result({ init, level, cls, run, res, error, sprites, onAgain }: Props) {
  const [posted, setPosted] = useState(init.commented);
  const [posting, setPosting] = useState(false);
  const [joined, setJoined] = useState(false);
  const pts = run.delivered;
  const title = run.over === 'caught' ? 'Caught!' : run.over === 'done' ? 'Clean sweep!' : run.over === 'time' ? 'Owners are home' : 'Safe at home';
  const titleColor = run.over === 'caught' ? 'text-marker' : run.over === 'done' ? 'text-[#2f7a3a]' : 'text-ink';
  const verdict =
    pts > level.par
      ? `You beat the par by ${pts - level.par}! The planner didn't see that route.`
      : pts === level.par
        ? 'You matched par. Can you do it in fewer moves?'
        : `Par is ${level.par}. There's a better route in there.`;
  const colony = res?.colony ?? init.colony;
  const top = res?.top ?? init.top;
  const text = shareText(level, cls, run, res);

  // party when it was a good night
  useEffect(() => {
    if (run.over === 'caught') return;
    if (pts >= level.par && pts > 0) fx.confetti(innerWidth / 2, innerHeight * 0.35, pts > level.par ? 140 : 80, 1.3);
  }, [run, pts, level.par]);
  const partied = useRef(false);
  useEffect(() => {
    if (!res?.improved || partied.current || pts === 0) return;
    partied.current = true;
    fx.cheeseRain(pts > level.par ? 34 : 18);
    sfx.golden();
  }, [res, pts, level.par]);

  const post = async () => {
    if (!context.userId) {
      showLoginPrompt();
      return;
    }
    setPosting(true);
    try {
      const r = await api.comment({ text });
      if (r.ok) {
        setPosted(true);
        showToast('Posted to the comments');
      } else showToast(r.message ?? 'Could not post');
    } catch {
      showToast('Could not post');
    }
    setPosting(false);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="paper max-w-[520px] mx-2 sm:mx-auto my-2 rounded-lg px-4 pt-4 pb-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className={`stamp pop-in text-[28px] ${titleColor}`}>{title}</div>
          <img src={CLASS_INFO[cls].img} alt="" className="h-[74px] w-auto -mb-2 rise" />
        </div>

        <div className="flex items-end gap-3 rise">
          <div className="font-black text-[56px] leading-none text-ink">{pts}</div>
          <div className="pb-1.5 leading-tight">
            <div className="text-[22px] font-black text-ink">
              <Cheese /> delivered
            </div>
            <div className="text-[13px] font-extrabold text-ink-soft flex items-center flex-wrap gap-x-1">
              {run.deliveredIdx.map((i, k) => (
                <img key={k} src={`/img/food_${level.food[i]!.kind}.webp`} alt={level.food[i]!.kind} className="w-6 h-6" />
              ))}
              <span>
                {run.deliveredIdx.length ? '· ' : ''}
                {run.tick} moves · par {level.par}
              </span>
            </div>
          </div>
        </div>
        <div className="font-hand text-[21px] leading-tight text-blue -mt-1">{verdict}</div>

        {/* standing */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-paper-2/60 border border-ink/15 py-1.5">
            <div className="font-black text-[20px] text-ink">{res?.rank ? `#${res.rank}` : '—'}</div>
            <div className="text-[11px] font-extrabold text-ink-soft">of {colony.thieves} today</div>
          </div>
          <div className="rounded-lg bg-paper-2/60 border border-ink/15 py-1.5">
            <div className="font-black text-[20px] text-ink">{res?.best ? res.best.points : pts} <Cheese />
            </div>
            <div className="text-[11px] font-extrabold text-ink-soft">{res?.improved ? 'new best!' : 'your best'}</div>
          </div>
          <div className="rounded-lg bg-paper-2/60 border border-ink/15 py-1.5">
            <div className="font-black text-[20px] text-ink">
              <Icon name="flame" className="w-[1em] h-[1em] text-marker" /> {res?.streak ?? init.streak}
            </div>
            <div className="text-[11px] font-extrabold text-ink-soft">day streak</div>
          </div>
        </div>
        {res?.flair && (
          <div className="rounded-lg bg-[#fff3cf] border border-cheese px-3 py-2 text-[13px] font-extrabold text-ink flex items-center gap-2 flex-wrap pop-in">
            New flair in {context.subredditName ? `r/${context.subredditName}` : 'the sub'}:
            <span className="rounded-full bg-cheese px-2 py-0.5 font-black">{res.flair}</span>
            <span className="text-ink-soft font-bold">everyone sees it next to your name</span>
          </div>
        )}
        {error && <div className="text-[13px] font-extrabold text-marker">Couldn't reach the board. Your run wasn't saved.</div>}
        {res && !res.loggedIn && (
          <button className="font-hand text-[20px] text-blue underline text-left cursor-pointer" onClick={() => showLoginPrompt()}>
            Log in to get on the board and keep a streak
          </button>
        )}

        {/* the colony */}
        <div>
          <div className="flex justify-between text-[13px] font-black text-ink">
            <span>
              <Icon name="mouse" /> The colony's pantry tonight
            </span>
            <span>
              {colony.today} / {colony.goal}
            </span>
          </div>
          <div className="h-3 mt-1 rounded-full bg-paper-2 border border-ink/40 overflow-hidden">
            <div className="h-full bg-cheese" style={{ width: `${Math.min(100, (colony.today / colony.goal) * 100)}%` }} />
          </div>
          <div className="text-[11.5px] font-extrabold text-ink-soft mt-0.5">
            Every thief's best run feeds the whole burrow. {colony.allTime.toLocaleString()} <Cheese className="w-[1.1em] h-[1.1em]" /> hauled since heist #1.
          </div>
        </div>

        {/* board */}
        {top.length > 0 && (
          <ol className="text-[14px] font-extrabold text-ink divide-y divide-ink/10 border-y border-ink/15">
            {top.slice(0, 5).map((e) => (
              <li key={e.rank} className={`flex items-center gap-2 py-1 ${e.me ? 'bg-[#fff3cf]' : ''}`}>
                <span className="w-6 text-right font-black">{e.rank}</span>
                <img src={CLASS_INFO[e.cls].head} alt={CLASS_INFO[e.cls].name} className="w-6 h-6 rounded-full border border-ink/40" />
                <span className="flex-1 truncate">u/{e.username}</span>
                <span className="font-black">
                  {e.points} <Cheese />
                </span>
                <span className="w-16 text-right text-ink-soft text-[12px]">{e.ticks} moves</span>
              </li>
            ))}
          </ol>
        )}

        {(res?.ghost ?? init.ghost) && (
          <Replay level={level} ghost={(res?.ghost ?? init.ghost)!} sprites={sprites} mine={!!res && res.rank === 1} />
        )}

        <div className="flex flex-col gap-2">
          <button className="btn bg-cheese text-[17px] py-2.5" onClick={post} disabled={posted || posting}>
            {posted ? (
              <>
                <Icon name="checkMark" /> Your result is in the comments
              </>
            ) : posting ? (
              'Posting…'
            ) : (
              <>
                <Icon name="chatBubble" /> Post my result as a comment
              </>
            )}
          </button>
          <div className="flex gap-2">
            <button className="btn bg-paper text-[15px] py-2 flex-1" onClick={onAgain}>
              <Icon name="cycle" /> Try another route
            </button>
            {context.subredditName && !joined && (
              <button
                className="btn bg-paper text-[15px] py-2 flex-1"
                onClick={async () => {
                  if (!context.userId) return showLoginPrompt();
                  try {
                    const r = await api.subscribe();
                    if (r.ok) {
                      setJoined(true);
                      showToast(`Joined r/${context.subredditName}. New heist every midnight UTC.`);
                    }
                  } catch {
                    showToast('Could not join');
                  }
                }}
              >
                <Icon name="ringingBell" /> Join for tomorrow
              </button>
            )}
          </div>
          <Tomorrow today={init.today} />
        </div>
      </div>
    </div>
  );
}
