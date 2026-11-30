import { describe, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { TOWER_ORDER } from '../src/config/towers';
import type { DifficultyId } from '../src/config/game';
import { playBot, type PlanItem } from './bot';

/**
 * Balance exploration (not part of the normal suite). Run with:
 *   EXPLORE=1 npx vitest run tests/explore.test.ts
 * Prints how far each strategy gets so dominant strategies stand out.
 */
const run = !!process.env.EXPLORE;
const only = process.env.EXPLORE ?? '';

import { PLANS } from './bot';
export const MIXED: PlanItem[] = PLANS.mixed;

describe.skipIf(!run)('explore', () => {
  const report = (name: string, plan: PlanItem[], diff: DifficultyId = 'regular', maps = MAPS) => {
    const rows = maps.map((m) => {
      const r = playBot(m, plan, true, 20, diff);
      return `${m.id}:${r.status === 'victory' ? 'WIN' : 'w' + r.wave}(${r.lives}L,${r.lost}lost)`;
    });
    console.log(`${name.padEnd(28)} ${diff.padEnd(8)} ${rows.join('  ')}`);
  };
  if (only === '1' || only.includes('mixed')) it('mixed', () => { for (const d of ['recruit', 'regular', 'veteran'] as DifficultyId[]) report('mixed', MIXED, d); }, 600000);
  if (only === '1' || only.includes('mono')) it('mono', () => {
    for (const id of TOWER_ORDER) for (const p of ['a', 'b']) report(`${id}:${p}`, [`${id}:${p}` as PlanItem]);
  }, 600000);
  if (only.includes('top')) it('top pairs', () => {
    for (const pair of (process.env.PAIRS ?? '').split(',')) report(pair, pair.split('+') as PlanItem[]);
  }, 600000);
  if (only === '1' || only.includes('pairs')) it('pairs', () => {
    const ids = TOWER_ORDER.filter((t) => t !== 'relay');
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      for (const [a, b] of [['a', 'a'], ['a', 'b'], ['b', 'a'], ['b', 'b']]) report(`${ids[i]}:${a}+${ids[j]}:${b}`, [`${ids[i]}:${a}` as PlanItem, `${ids[j]}:${b}` as PlanItem], 'regular', [MAPS[0]]);
    }
  }, 1200000);
});
