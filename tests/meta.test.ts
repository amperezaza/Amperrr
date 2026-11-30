import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { ECONOMY, TOWER_COMBAT } from '../src/config/game';
import { addCoins, buyPerk, buyTower, coinsFor, isUnlocked, meta, perkMods, STARTER_TOWERS, TOWER_PRICES } from '../src/core/meta';
import { World } from '../src/sim/World';
import { TOWERS } from '../src/config/towers';

describe('coin shop', () => {
  it('pays more for harder modes, wins and stars', () => {
    expect(coinsFor('regular', 20, true, 3, false)).toBeGreaterThan(coinsFor('recruit', 15, true, 3, false));
    expect(coinsFor('veteran', 10, false, 0, false)).toBeGreaterThan(coinsFor('regular', 10, false, 0, false));
    expect(coinsFor('regular', 12, false, 0, false)).toBeLessThan(coinsFor('regular', 20, true, 1, false));
    expect(coinsFor('regular', 20, true, 3, true)).toBeGreaterThan(coinsFor('regular', 20, true, 3, false));
  });
  it('starts with a starter set that covers air, stealth and armor, and sells the rest', () => {
    for (const id of STARTER_TOWERS) expect(isUnlocked(id)).toBe(true);
    expect(isUnlocked('railgun')).toBe(false);
    meta.coins = 0;
    expect(buyTower('railgun')).toBe(false);
    addCoins(TOWER_PRICES.railgun!);
    expect(buyTower('railgun')).toBe(true);
    expect(isUnlocked('railgun')).toBe(true);
    expect(meta.coins).toBe(0);
    expect(buyTower('railgun')).toBe(false); // already owned
  });
  it('perks cap at level 3 and change starting cash and tower HP in solo games', () => {
    meta.coins = 1e6;
    for (let i = 0; i < 5; i++) { buyPerk('cash'); buyPerk('armor'); }
    expect(meta.perks.cash).toBe(3);
    const w = new World(MAPS[0], { perks: perkMods() });
    expect(w.economy.gold).toBe(Math.round(ECONOMY.startGold * 1.15));
    const t = w.placeTower('rifle', 4, 4)!;
    expect(t.maxHp).toBeCloseTo(TOWERS.rifle.base.hp! * TOWER_COMBAT.towerHpMul * 1.15);
  });
});
