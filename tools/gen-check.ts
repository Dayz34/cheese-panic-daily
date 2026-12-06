import { generateLevel, dayKey, FOOD_VALUE } from '../src/shared/game.ts';
const start = Date.parse('2026-12-01T00:00:00Z');
const n = Number(process.argv[2] ?? 10);
for (let i = 0; i < n; i++) {
  const day = dayKey(new Date(start + i * 86400000));
  const t0 = performance.now();
  const l = generateLevel(day);
  const ms = (performance.now() - t0).toFixed(0);
  console.log(`#${l.number} ${day} ${l.theme} diff${l.difficulty} cats${l.cats.length} par ${l.par}/${l.total} in ${l.parTicks}/${l.ticks} ticks  [${ms} ms]`);
  if (process.argv[3]) {
    const g = l.rows.map((r) => r.split(''));
    for (const f of l.food) g[f.y]![f.x] = f.kind === 'cheese' ? 'C' : f.kind === 'sausage' ? 'S' : 'c';
    l.cats.forEach((c, ci) => c.route.forEach(([x, y]) => { if (g[y]![x] === '.') g[y]![x] = String(ci + 1); }));
    console.log(g.map((r) => '  ' + r.join(' ')).join('\n'));
  }
}
void FOOD_VALUE;
