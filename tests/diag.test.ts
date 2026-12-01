import { it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { PLANS, playBot } from './bot';
it('diag', () => {
  for (const diff of ['recruit', 'regular'] as const) {
    const out: string[] = [];
    for (const [k, plan] of Object.entries(PLANS)) for (const m of MAPS) { const r = playBot(m, plan, true, 20, diff, 1, true); out.push(`${k}/${m.id}:${r.status[0]}${r.wave}`); }
    console.log(diff, out.join(' '));
  }
  console.log('rifle', MAPS.map((m) => { const r = playBot(m, ['rifle:b', 'rifle:a', 'rifle:a'], true, 12, 'recruit'); return m.id + ':' + r.status[0] + r.wave; }).join(' '));
}, 600000);
