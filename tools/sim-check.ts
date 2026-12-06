import { generateLevel, dayKey, solve, replay, initialState, act, rng, type Action, type Dir } from '../src/shared/game.ts';
const start = Date.parse('2026-12-01T00:00:00Z');
let bad = 0;
for (let i = 0; i < 40; i++) {
  const day = dayKey(new Date(start + i * 86400000));
  const l = generateLevel(day);
  const sol = solve(l, true);
  const r = replay(l, 'scout', sol.path!);
  const okk = r && r.points === l.par && !r.caught;
  if (!okk) { bad++; console.log('MISMATCH', day, 'par', l.par, l.parTicks, '->', r, sol.path!.length); }
  // random play: no crashes, no illegal state
  const R = rng(i);
  for (let g = 0; g < 50; g++) {
    const s = initialState(l, (['scout','hauler','trickster'] as const)[g % 3]);
    for (let k = 0; k < 80 && !s.over; k++) {
      const a: Action = R() < 0.1 ? { t: 'toss', x: 1 + Math.floor(R() * 7), y: 1 + Math.floor(R() * 9) } : R() < 0.1 ? { t: 'dash', d: Math.floor(R()*4) as Dir } : { t: 'move', d: Math.floor(R() * 4) as Dir };
      act(l, s, s.dashes > 0 ? 'scout' : 'trickster', a);
      for (const c of s.cats) if (l.rows[c.y]![c.x] !== '.' && !'<>^v~'.includes(l.rows[c.y]![c.x]!) && s.rows[c.y]![c.x] !== '.') { bad++; console.log('cat on bad tile', day, c); }
    }
  }
}
console.log('done, bad =', bad);
