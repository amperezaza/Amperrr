import { describe, expect, it } from 'vitest';
import { DIFFICULTY_ORDER } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import { TOWER_CATEGORIES, TOWER_ORDER, type TowerId } from '../src/config/towers';
import { coinsFor, GEM_PRICES, TOWER_PRICES, xpFor } from '../src/core/meta';
import type { Tower } from '../src/sim/types';
import { World } from '../src/sim/World';

type Hidden = { damageTower(t: Tower, dmg: number, src?: string, pct?: number): void; applySupport(dt: number): void };

function world(): World {
  const w = new World(MAPS[0], { difficulty: 'regular' });
  w.economy.gold = 1e6;
  return w;
}
/** Places two towers next to each other on free tiles. */
function pair(w: World, a: TowerId, b: TowerId): [Tower, Tower] {
  for (let c = 0; c < 19; c++) for (let r = 0; r < 12; r++) {
    const t1 = w.placeTower(a, c, r);
    if (!t1) continue;
    for (const [dc, dr] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const t2 = w.placeTower(b, c + dc, r + dr); if (t2) return [t1, t2]; }
    w.sellTower(t1);
  }
  throw new Error('no tiles');
}

describe('Aegis Generator (tower shields)', () => {
  it('charges a shield on nearby towers that soaks damage before health', () => {
    const w = world();
    const [gen, rifle] = pair(w, 'aegisgen', 'rifle');
    for (let i = 0; i < 60 * 20; i++) (w as unknown as Hidden).applySupport(1 / 60);
    expect(rifle.shieldCap).toBe(gen.stats.auraShield);
    expect(rifle.shield).toBeCloseTo(gen.stats.auraShield, 0);
    const hp = rifle.hp;
    (w as unknown as Hidden).damageTower(rifle, 30);
    expect(rifle.hp).toBe(hp);
    expect(rifle.shield).toBeLessThan(gen.stats.auraShield);
    (w as unknown as Hidden).damageTower(rifle, 500);
    expect(rifle.shield).toBe(0);
    expect(rifle.hp).toBeLessThan(hp);
  });

  it('Barrier Pulse overfills shields to double', () => {
    const w = world();
    const [gen, rifle] = pair(w, 'aegisgen', 'rifle');
    for (let k = 0; k < 3; k++) w.upgradeTower(gen, 0);
    w.startNextWave();
    expect(w.useAbility(gen)).toBe(true);
    expect(rifle.shield).toBeCloseTo(gen.stats.auraShield * 2, 0);
  });
});

describe('Field Hospital', () => {
  it('heals much faster than a Command Relay and has an instant heal', () => {
    const w = world();
    const [hosp, rifle] = pair(w, 'hospital', 'rifle');
    rifle.hp = 10;
    (w as unknown as Hidden).applySupport(1);
    // v2.4 Triage passive: the most damaged tower in range gets the aura heal twice.
    expect(rifle.hp).toBeCloseTo(10 + hosp.stats.auraRepair * 2, 0);
    expect(hosp.stats.auraRepair).toBeGreaterThan(3 * 3);
    for (let k = 0; k < 3; k++) w.upgradeTower(hosp, 0);
    rifle.hp = 1;
    w.startNextWave();
    expect(w.useAbility(hosp)).toBe(true);
    expect(rifle.hp).toBeGreaterThan(rifle.maxHp * 0.45);
  });
});

describe('categories and rewards', () => {
  it('every tower is in exactly one category, and every non-starter has a price', () => {
    const all = TOWER_CATEGORIES.flatMap((c) => c.towers);
    expect([...all].sort()).toEqual([...TOWER_ORDER].sort());
    for (const id of TOWER_ORDER) if (id !== 'rifle') expect(TOWER_PRICES[id] !== undefined || GEM_PRICES[id] !== undefined, id).toBe(true);
    for (const id of TOWER_CATEGORIES.find((c) => c.id === 'gem')!.towers) expect(GEM_PRICES[id], id).toBeDefined();
  });

  it('Easy is a poor grind; each harder campaign mode pays clearly more coins and XP', () => {
    const order = ['recruit', 'regular', 'veteran', 'hardcore', 'nightmare'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(coinsFor(order[i], 20, true, 3, false)).toBeGreaterThan(coinsFor(order[i - 1], 20, true, 3, false) * 1.4);
      expect(xpFor(order[i], 20, true, false)).toBeGreaterThan(xpFor(order[i - 1], 20, true, false) * 1.25);
    }
    // A full Easy win pays less than losing Medium at wave 10.
    expect(coinsFor('recruit', 20, true, 3, false)).toBeLessThan(coinsFor('regular', 10, false, 0, false) + 30);
    expect(DIFFICULTY_ORDER).toContain('endless');
  });
});
