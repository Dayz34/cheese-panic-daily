import type { InitResponse } from '../../shared/api';
import { THEME_KIT, type MouseClass, type Theme } from '../../shared/game';
import { CLASS_INFO, THEME_NAME, THEME_PROPS } from '../lib/art';
import { eventInfo } from '../lib/events';
import { Cheese, Icon } from './Icon';

type Props = {
  init: InitResponse;
  cls: MouseClass;
  setCls: (c: MouseClass) => void;
  ghostOn: boolean;
  setGhostOn: (on: boolean) => void;
  onStart: () => void;
};

const fmtDay = (day: string) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

const DIFF = ['', 'gentle', 'tricky', 'two cats'];

const KNOCK_NAME: Record<Theme, string> = {
  house: 'Vase',
  factory: 'Paint can',
  dungeon: 'Bottle',
  bakery: 'Cake stand',
  bathroom: 'Tooth mug',
  market: 'Basket',
  picnic: 'Teapot',
  christmas: 'Cocoa',
  diner: 'Stew pot',
};
const HOLE_NAME: Partial<Record<Theme, string>> = { dungeon: 'Mouse holes', bathroom: 'Drains', picnic: 'Mole holes' };

/** What's special on today's map, with the same pictures the board uses. */
function Gadgets({ theme }: { theme: Theme }) {
  const kit = THEME_KIT[theme];
  const props = THEME_PROPS[theme];
  const items: { img?: string | undefined; icon?: 'hole'; belt?: boolean; name: string; does: string }[] = [
    { img: props.sq[0], name: 'Furniture', does: 'hide under it' },
    { img: props.knock, name: KNOCK_NAME[theme], does: 'bump it: CRASH, the cat comes' },
  ];
  if (kit.launch) items.push({ img: props.launch, name: theme === 'christmas' ? 'Jack-in-the-box' : 'Toaster', does: 'flings you 3 tiles, loudly' });
  if (kit.belt) items.push({ belt: true, name: theme === 'market' ? 'Checkout belt' : 'Conveyor', does: 'carries you along' });
  if (kit.holes) items.push({ icon: 'hole', name: HOLE_NAME[theme] ?? 'Holes', does: 'pop out of the other one' });
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
      {items.map((it) => (
        <div key={it.name} className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 shrink-0 flex items-center justify-center">
            {it.img ? (
              <img src={`/img/props/${it.img}.webp`} alt="" className="max-w-full max-h-full object-contain" />
            ) : it.belt ? (
              <div className="w-8 h-8 rounded-[4px] bg-[#4a4744] border-x-4 border-[#b9b3a8] flex items-center justify-center text-cheese">
                <Icon name="plainArrow" className="w-4 h-4" />
              </div>
            ) : (
              <Icon name="hole" className="w-8 h-8 text-ink" />
            )}
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[13px] font-black text-ink">{it.name}</div>
            <div className="text-[11.5px] font-extrabold text-ink-soft">{it.does}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Brief({ init, cls, setCls, ghostOn, setGhostOn, onStart }: Props) {
  const { level } = init;
  const ev = eventInfo(level.event, level.theme);
  const archive = init.day !== init.today;
  return (
    <div className="h-full overflow-y-auto">
      <div className="paper max-w-[520px] mx-auto my-2 mx-2 sm:mx-auto rounded-lg px-4 pt-3 pb-4 flex flex-col gap-3 rise">
        <div className="flex items-center gap-3">
          <img src="/img/logo.webp" alt="Cheese Panic" className="w-[120px] h-auto -rotate-3" />
          <div className="flex-1 leading-tight">
            <div className="font-hand text-[26px] text-ink">
              Heist #{level.number}: {THEME_NAME[level.theme]}
            </div>
            <div className="text-[13px] font-extrabold text-ink-soft">
              {fmtDay(init.day)} · {DIFF[level.difficulty]}
            </div>
          </div>
        </div>

        {archive && (
          <div className="font-hand text-[18px] text-marker leading-tight">
            An older heist. Your score still counts on its board, but streaks only grow on today's.
          </div>
        )}

        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[14px] font-extrabold text-ink">
          <li>
            <Cheese /> Grab food, one at a time
          </li>
          <li>
            <Icon name="house" /> Carry it home to the hole
          </li>
          <li>
            <Icon name="eyeTarget" className="w-[1.1em] h-[1.1em] text-marker" /> Stay out of the cat's sight
          </li>
          <li>
            <Icon name="hourglass" /> {level.ticks} moves till owners return
          </li>
        </ul>

        {/* tonight's twist */}
        <div
          className="rounded-lg border-2 border-dashed px-3 py-2 flex items-center gap-3 bg-[#fffaf0] -rotate-[0.6deg]"
          style={{ borderColor: ev.color }}
        >
          <Icon name={ev.icon} className="w-10 h-10 shrink-0" />
          <div className="leading-tight">
            <div className="text-[11px] font-black uppercase tracking-wider" style={{ color: ev.color }}>
              Tonight's twist
            </div>
            <div className="font-hand text-[22px] text-ink">{ev.title}</div>
            <div className="text-[12.5px] font-extrabold text-ink-soft">{ev.text}</div>
          </div>
        </div>

        <div>
          <div className="font-hand text-[22px] text-ink mb-1">On tonight's map</div>
          <Gadgets theme={level.theme} />
        </div>

        <div>
          <div className="font-hand text-[22px] text-ink mb-1">Pick your thief</div>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Mouse class">
            {(Object.keys(CLASS_INFO) as MouseClass[]).map((k) => {
              const c = CLASS_INFO[k];
              const on = k === cls;
              return (
                <button
                  key={k}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setCls(k)}
                  className={`rounded-xl border-[2.5px] px-1.5 pt-1 pb-2 flex flex-col items-center text-center transition-transform cursor-pointer ${
                    on ? 'border-ink bg-[#fff3cf] -translate-y-1 shadow-[0_4px_0_#3b2a1e]' : 'border-ink/25 bg-paper-2/50'
                  }`}
                >
                  <img src={c.img} alt="" className="h-[88px] w-auto object-contain" />
                  <div className="font-black text-[15px] text-ink">{c.name}</div>
                  <div className="text-[11.5px] leading-snug font-extrabold text-ink-soft">{c.power}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[14px] font-extrabold text-ink">
          <span>
            Par today:{' '}
            <b className="font-black">
              {level.par} <Cheese />
            </b> of {level.total} on the map
          </span>
          {init.streak > 0 && (
            <span className="text-marker">
              <Icon name="flame" /> {init.streak}-day streak
            </span>
          )}
        </div>
        {init.best && (
          <div className="text-[14px] font-extrabold text-ink-soft -mt-2">
            Your best today: {init.best.points} <Cheese /> in {init.best.ticks} moves{init.rank ? ` · #${init.rank}` : ''}
          </div>
        )}

        {init.ghost && (
          <label className="flex items-center gap-2 text-[14px] font-extrabold text-ink cursor-pointer select-none">
            <input type="checkbox" className="w-5 h-5 accent-[#2c4f8f]" checked={ghostOn} onChange={(e) => setGhostOn(e.target.checked)} />
            <Icon name="ghost" className="w-[1.2em] h-[1.2em] text-blue" />
            <span>
              Race u/{init.ghost.username}'s ghost{' '}
              <span className="text-ink-soft">
                ({init.ghost.points} <Cheese /> in {init.ghost.ticks} moves)
              </span>
            </span>
          </label>
        )}
        {init.fallen.length > 0 && (
          <div className="text-[12.5px] font-extrabold text-ink-soft -mt-1 flex items-center gap-1.5">
            <Icon name="skullCrossedBones" className="w-[1.1em] h-[1.1em] text-[#6b1d14]" />
            {init.fallen.reduce((n, f) => n + f[2], 0)} thieves got caught today. Their marks are on the map.
          </div>
        )}

        <button className="btn bg-cheese text-ink text-[20px] py-3" onClick={onStart} autoFocus>
          {init.best ? 'Plan a better route' : 'Start the heist'}
        </button>
        <div className="text-[10.5px] font-bold text-ink-soft/80 text-center -mt-1">
          Icons by Lorc, Delapouite &amp; co. from{' '}
          <a className="underline" href="https://game-icons.net" target="_blank" rel="noreferrer">
            game-icons.net
          </a>{' '}
          (CC BY 3.0)
        </div>
      </div>
    </div>
  );
}
