import './index.css';

import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse, SubmitResponse } from '../shared/api';
import type { MouseClass, State } from '../shared/game';
import { api, save, store } from './lib/api';
import { loadSprites, type Sprites } from './lib/art';
import { Brief } from './ui/Brief';
import { Play } from './ui/Play';
import { Result } from './ui/Result';

type Phase = 'brief' | 'play' | 'result';

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [sprites, setSprites] = useState<Sprites | null>(null);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>('brief');
  const [cls, setClsS] = useState<MouseClass>(() => store<MouseClass>('cls', 'scout'));
  const [run, setRun] = useState<State | null>(null);
  const [res, setRes] = useState<SubmitResponse | null>(null);
  const [submitErr, setSubmitErr] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // race today's leader: on by default once you've played today
  const [ghostPref, setGhostPrefS] = useState<boolean | null>(() => store<boolean | null>('ghostOn', null));
  const setGhostPref = (on: boolean) => {
    setGhostPrefS(on);
    save('ghostOn', on);
  };

  useEffect(() => {
    api
      .init()
      .then((i) => {
        setInit(i);
        return loadSprites(i.level.theme).then(setSprites);
      })
      .catch(() => setFailed(true));
  }, []);

  const setCls = (c: MouseClass) => {
    setClsS(c);
    save('cls', c);
  };

  const finish = useCallback(
    async (s: State) => {
      setRun(s);
      setRes(null);
      setSubmitErr(false);
      setPhase('result');
      try {
        const r = await api.submit({ cls, actions: s.log });
        setRes(r);
        setInit((i) => (i ? { ...i, colony: r.colony, top: r.top, streak: r.streak, best: r.best, rank: r.rank, ghost: r.ghost ?? i.ghost } : i));
      } catch {
        setSubmitErr(true);
      }
    },
    [cls]
  );

  if (failed)
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="paper rounded-lg p-5 text-center max-w-[360px]">
          <div className="font-hand text-[26px] text-ink">The plan got lost.</div>
          <div className="text-[14px] font-extrabold text-ink-soft mt-1">Couldn't load today's heist. Close and open the post again.</div>
        </div>
      </div>
    );

  if (!init || !sprites)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3">
        <img src="/img/logo.webp" alt="Cheese Panic" className="w-[200px] h-auto -rotate-3 animate-pulse" />
        <div className="font-hand text-[22px] text-ink dark:text-paper">Unrolling the plan…</div>
      </div>
    );

  if (phase === 'play')
    return (
      <Play
        key={attempt}
        level={init.level}
        cls={cls}
        sprites={sprites}
        ghost={(ghostPref ?? !!init.best) ? init.ghost : null}
        fallen={init.fallen}
        onFinish={finish}
        onQuit={() => setPhase('brief')}
      />
    );

  if (phase === 'result' && run)
    return (
      <Result
        init={init}
        level={init.level}
        cls={cls}
        run={run}
        res={res}
        error={submitErr}
        sprites={sprites}
        onAgain={() => {
          setAttempt((a) => a + 1);
          setPhase('brief');
        }}
      />
    );

  return (
    <Brief
      init={init}
      cls={cls}
      setCls={setCls}
      ghostOn={ghostPref ?? !!init.best}
      setGhostOn={setGhostPref}
      onStart={() => {
        setAttempt((a) => a + 1);
        setPhase('play');
      }}
    />
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
