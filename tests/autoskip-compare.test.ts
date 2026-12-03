import { it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { PLANS, playBot } from './bot';
import type { DifficultyId } from '../src/config/game';
it.skipIf(!process.env.CMP)('compare', () => {
  for (const passive of [false, true]) for (const diff of ['regular', 'veteran', 'hardcore', 'nightmare'] as DifficultyId[]) {
    let wins = 0, waves = 0, earned = 0, time = 0, n = 0;
    for (const plan of Object.values(PLANS)) for (const m of MAPS) {
      const r = playBot(m, plan, true, 20, diff, 1, true, true, false, passive);
      n++; if (r.status === 'victory') wins++; waves += r.wave; earned += r.earned; time += r.time;
    }
    console.log(`CMP ${passive ? 'passive' : 'skipper'} ${diff} wins ${wins}/${n} avgWave ${(waves / n).toFixed(1)} avgCash ${Math.round(earned / n)} avgTime ${Math.round(time / n)}s`);
  }
}, 1e7);
