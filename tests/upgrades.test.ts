import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { DEFAULT_STATS, TOWERS, TOWER_ORDER, type TowerStats } from '../src/config/towers';
import { computeStats, describeStats, LOCK_TIER, MAX_TIER, statDiff, totalCost, upgradeStatus, validTiers, type Tiers } from '../src/sim/upgrades';
import { World } from '../src/sim/World';

const map = MAPS[0];
const rich = () => { const w = new World(map); w.economy.gold = 1e6; return w; };

describe('path locking rules', () => {
  it('reachable tier pairs are exactly the valid ones: 4/2 and 2/4 yes, 3/3 never', () => {
    const seen = new Set<string>();
    const queue: Tiers[] = [[0, 0]];
    while (queue.length) {
      const t = queue.pop()!;
      const k = t.join('/');
      if (seen.has(k)) continue;
      seen.add(k);
      for (const p of [0, 1] as const) if (upgradeStatus(t, p) === 'ok') { const n: Tiers = [...t]; n[p]++; queue.push(n); }
    }
    for (let a = 0; a <= MAX_TIER; a++) for (let b = 0; b <= MAX_TIER; b++) expect(seen.has(`${a}/${b}`)).toBe(validTiers([a, b]));
    expect(seen.has('4/2')).toBe(true);
    expect(seen.has('2/4')).toBe(true);
    expect(seen.has('3/3')).toBe(false);
    expect(seen.has('4/3')).toBe(false);
    expect(seen.size).toBe(21);
  });

  it('statuses: max at tier 4, locked once the other path is past tier 2', () => {
    expect(upgradeStatus([4, 0], 0)).toBe('max');
    expect(upgradeStatus([3, 2], 1)).toBe('locked');
    expect(upgradeStatus([3, 1], 1)).toBe('ok'); // the other path can still reach tier 2
    expect(upgradeStatus([2, 2], 0)).toBe('ok');
    expect(upgradeStatus([2, 2], 1)).toBe('ok');
  });

  it('the world refuses locked, maxed and unaffordable upgrades without charging', () => {
    for (const id of TOWER_ORDER) {
      const w = rich();
      const t = w.placeTower(id, 4, 4)!;
      for (let i = 0; i < LOCK_TIER + 1; i++) expect(w.upgradeTower(t, 0)).toBe(true);
      for (let i = 0; i < LOCK_TIER; i++) expect(w.upgradeTower(t, 1)).toBe(true);
      const gold = w.economy.gold;
      expect(w.canUpgrade(t, 1)).toBe('locked');
      expect(w.upgradeTower(t, 1)).toBe(false);
      expect(w.upgradeCost(t, 1)).toBeNull();
      expect(w.economy.gold).toBe(gold);
      expect(w.upgradeTower(t, 0)).toBe(true);
      expect(w.canUpgrade(t, 0)).toBe('max');
      expect(t.tiers).toEqual([4, 2]);
      expect(t.invested).toBe(totalCost(t.def, [4, 2]));
    }
    const poor = new World(map);
    const t = poor.placeTower('rifle', 4, 4)!;
    poor.economy.gold = 0;
    expect(poor.canUpgrade(t, 0)).toBe('gold');
    expect(poor.upgradeTower(t, 0)).toBe(false);
    expect(t.tiers).toEqual([0, 0]);
  });

  it('random purchase sequences never reach an invalid combination', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let n = 0; n < 200; n++) {
      const w = rich();
      const t = w.placeTower(TOWER_ORDER[n % TOWER_ORDER.length], 4, 4)!;
      for (let k = 0; k < 12; k++) w.upgradeTower(t, rnd() < 0.5 ? 0 : 1);
      expect(validTiers(t.tiers)).toBe(true);
      expect(t.stats).toEqual(computeStats(t.def, t.tiers));
    }
  });
});

describe('every upgrade does something', () => {
  const nonHp = (a: TowerStats, b: TowerStats) => (Object.keys(DEFAULT_STATS) as (keyof TowerStats)[]).filter((k) => k !== 'hp' && a[k] !== b[k]);
  for (const id of TOWER_ORDER) {
    it(`${TOWERS[id].name}: each tier of both paths changes a combat stat and shows a stat change`, () => {
      for (const p of [0, 1] as const) {
        for (let tier = 1; tier <= MAX_TIER; tier++) {
          const prev: Tiers = p === 0 ? [tier - 1, 0] : [0, tier - 1];
          const next: Tiers = p === 0 ? [tier, 0] : [0, tier];
          const a = computeStats(TOWERS[id], prev), b = computeStats(TOWERS[id], next);
          expect(nonHp(a, b).length, `${id} path ${p} tier ${tier}`).toBeGreaterThan(0);
          expect(statDiff(a, b).length).toBeGreaterThan(0);
          expect(b.hp).toBeGreaterThan(a.hp); // every tier reinforces the tower
        }
      }
    });
  }

  it('stats do not depend on purchase order (A then B equals B then A)', () => {
    for (const id of TOWER_ORDER) {
      const w1 = rich(), w2 = rich();
      const t1 = w1.placeTower(id, 4, 4)!, t2 = w2.placeTower(id, 4, 4)!;
      for (const p of [0, 0, 1, 1, 0]) w1.upgradeTower(t1, p as 0 | 1);
      for (const p of [1, 1, 0, 0, 0]) w2.upgradeTower(t2, p as 0 | 1);
      expect(t1.tiers).toEqual(t2.tiers);
      expect(t1.stats).toEqual(t2.stats);
    }
  });

  it('upgrading keeps damage taken and adds the new HP', () => {
    const w = rich();
    const t = w.placeTower('breacher', 4, 4)!;
    t.hp -= 40;
    const before = t.maxHp;
    w.upgradeTower(t, 1); // Reinforced Pit: +50% HP
    expect(t.maxHp).toBeGreaterThan(before * 1.5);
    expect(t.maxHp - t.hp).toBeCloseTo(40);
  });

  it('describeStats flags air-only and ground-only towers', () => {
    expect(describeStats(computeStats(TOWERS.flak, [0, 0]), 'projectile')).toContain('Air only');
    expect(describeStats(computeStats(TOWERS.mortar, [0, 0]), 'projectile')).toContain('Ground only');
    expect(describeStats(computeStats(TOWERS.flak, [0, 2]), 'projectile')).toContain('Hits air');
  });
});
