import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { TOWER_ORDER } from '../src/config/towers';
import { PLANS, playBot, type PlanItem } from './bot';

/**
 * Balance checks with simulated players. The bot is a greedy, fairly naive player; in "smart" mode
 * it also reads the wave preview and buys the counters (detection, anti-air, armor piercing, boss
 * damage). Expectations here describe the intended difficulty, not a promise of perfect balance.
 */
const plans = Object.values(PLANS);
const wins = (diff: 'recruit' | 'regular' | 'veteran') => {
  let n = 0, waves = 0;
  for (const plan of plans) for (const m of MAPS) { const r = playBot(m, plan, true, 20, diff, 1, true); if (r.status === 'victory') n++; waves += r.wave; }
  return { n, waves };
};

describe('balance (simulated players)', () => {
  it('a new player with only the starter Rifle can win Recruit on every map, but not Regular', () => {
    for (const m of MAPS) {
      expect(playBot(m, ['rifle:b', 'rifle:a', 'rifle:a'], true, 12, 'recruit').status, m.id).toBe('victory');
      expect(playBot(m, ['rifle:b', 'rifle:a', 'rifle:a'], true, 20, 'regular').status, m.id).toBe('defeat');
    }
  });

  it('Recruit: counter-aware mixed builds win every map', () => {
    expect(wins('recruit').n).toBe(plans.length * MAPS.length);
  });

  it('Regular: counter-aware mixed builds get deep, but do not win every time', () => {
    // After the 15% tower damage cut the greedy bot no longer wins Regular (it ignores boss warnings
    // and never sells or repositions), but its best run still reaches the last few waves.
    let best = 0, n = 0;
    for (const plan of plans) for (const m of MAPS) { const r = playBot(m, plan, true, 20, 'regular', 1, true); best = Math.max(best, r.wave); if (r.status === 'victory') n++; }
    expect(best).toBeGreaterThanOrEqual(18);
    expect(n).toBeLessThan(plans.length * MAPS.length);
  });

  it('Veteran is clearly harder than Regular', () => {
    expect(wins('veteran').waves).toBeLessThan(wins('regular').waves);
  });

  it('no single tower type wins on its own, whichever path it takes', () => {
    for (const id of TOWER_ORDER) for (const p of ['a', 'b']) for (const m of MAPS) {
      expect(playBot(m, [`${id}:${p}` as PlanItem], true, 20).status, `${id}:${p} on ${m.id}`).toBe('defeat');
    }
  });

  // Every mode except Easy: three Rifles, then only one other tower type (fully upgraded) always loses.
  // Endless never ends, so there it must not even clear the 30 campaign waves.
  for (const diff of ['regular', 'veteran', 'hardcore', 'nightmare', 'endless'] as const) {
    it(`no single tower can carry ${diff}: a Rifle opener plus one tower type always loses`, () => {
      for (const id of TOWER_ORDER) for (const p of ['a', 'b']) {
        const plan = ['rifle:a', 'rifle:b', 'rifle:a', ...Array(40).fill(`${id}:${p}`)] as PlanItem[];
        const r = playBot(MAPS[0], plan, true, 20, diff);
        expect(r.status, `${id}:${p} on ${diff}`).toBe('defeat');
        expect(r.wave, `${id}:${p} on ${diff}`).toBeLessThan(30);
      }
    }, 120000);
  }

  // Same rule with every ready ability fired on cooldown (Activate All), the way a player spamming the button would.
  for (const diff of ['regular', 'veteran', 'hardcore', 'nightmare', 'endless'] as const) {
    it(`no single tower can carry ${diff} even firing all abilities`, () => {
      for (const id of TOWER_ORDER) for (const p of ['a', 'b']) {
        const plan = ['rifle:a', 'rifle:b', 'rifle:a', ...Array(40).fill(`${id}:${p}`)] as PlanItem[];
        const r = playBot(MAPS[0], plan, true, 20, diff, 1, false, false, true);
        expect(r.status, `${id}:${p} on ${diff} with abilities`).toBe('defeat');
        expect(r.wave, `${id}:${p} on ${diff} with abilities`).toBeLessThan(30);
      }
    }, 120000);
  }

  it('no two-tower combination wins every map (no dominant pair)', () => {
    const ids = TOWER_ORDER.filter((t) => t !== 'relay');
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (const a of ['a', 'b']) for (const b of ['a', 'b']) {
      const plan = [`${ids[i]}:${a}`, `${ids[j]}:${b}`] as PlanItem[];
      const won = MAPS.filter((m) => playBot(m, plan, true, 20).status === 'victory').length;
      expect(won, plan.join('+')).toBeLessThan(MAPS.length);
    }
  }, 120000);

  it('spamming one cheap tower without upgrades loses early', () => {
    for (const m of MAPS) expect(playBot(m, ['rifle'], false, 14).wave).toBeLessThan(15);
  });
});
