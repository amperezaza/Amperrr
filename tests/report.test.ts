import { it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { TOWER_ORDER } from '../src/config/towers';
import { PLANS, playBot, type PlanItem } from './bot';
it.skipIf(!process.env.REPORT)('report', () => {
  for (const d of ['recruit', 'regular', 'veteran'] as const) for (const [name, plan] of Object.entries(PLANS)) {
    console.log(d, name, MAPS.map((m) => { const r = playBot(m, plan, true, 20, d, 1, true); return `${m.id}:${r.status === 'victory' ? `WIN ${r.lives}L` : `lost w${r.wave}`}`; }).join('  '));
  }
  const pairs: [string, number, number][] = [];
  const ids = TOWER_ORDER.filter((t) => t !== 'relay');
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (const a of ['a', 'b']) for (const b of ['a', 'b']) {
    const plan = [`${ids[i]}:${a}`, `${ids[j]}:${b}`] as PlanItem[];
    let won = 0, waves = 0;
    for (const m of MAPS) { const r = playBot(m, plan, true, 20); if (r.status === 'victory') won++; waves += r.wave; }
    pairs.push([plan.join('+'), won, waves / MAPS.length]);
  }
  pairs.sort((x, y) => y[1] - x[1] || y[2] - x[2]);
  console.log('top pairs', JSON.stringify(pairs.slice(0, 12)));
  const mono: [string, number][] = [];
  for (const id of TOWER_ORDER) for (const p of ['a', 'b']) mono.push([`${id}:${p}`, MAPS.reduce((s, m) => s + playBot(m, [`${id}:${p}` as PlanItem], true, 20).wave, 0) / 3]);
  mono.sort((x, y) => y[1] - x[1]);
  console.log('mono avg wave', JSON.stringify(mono));
}, 600000);
