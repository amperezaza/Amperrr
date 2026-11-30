import { describe, expect, it } from 'vitest';
import { ECONOMY } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import { TOWERS } from '../src/config/towers';
import type { WaveDef } from '../src/config/waves';
import { World } from '../src/sim/World';

const map = MAPS[0];
const run = (w: World, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) w.update(1 / 60); };

describe('World: building', () => {
  it('only places on buildable, empty tiles and charges gold', () => {
    const w = new World(map);
    expect(w.placeTower('rifle', 3, 2)).toBeNull(); // path
    expect(w.placeTower('rifle', 5, 5)).toBeNull(); // blocked
    const t = w.placeTower('rifle', 4, 4)!;
    expect(t).not.toBeNull();
    expect(w.economy.gold).toBe(ECONOMY.startGold - TOWERS.rifle.cost);
    expect(w.placeTower('rifle', 4, 4)).toBeNull(); // occupied
    expect(w.canPlace('rifle', 4, 4)).toBe('occupied');
  });
  it('upgrades a path up to tier 4 and tracks investment', () => {
    const w = new World(map);
    w.economy.gold = 10000;
    const t = w.placeTower('marksman', 4, 4)!;
    for (let i = 0; i < 4; i++) expect(w.upgradeTower(t, 0)).toBe(true);
    expect(w.upgradeTower(t, 0)).toBe(false);
    expect(t.tiers).toEqual([4, 0]);
    expect(t.invested).toBe(TOWERS.marksman.cost + TOWERS.marksman.paths[0].tiers.reduce((a, u) => a + u.cost, 0));
  });
  it('refunds fully before a wave, partially after', () => {
    const w = new World(map);
    const t = w.placeTower('rifle', 4, 4)!;
    expect(w.sellTower(t)).toBe(TOWERS.rifle.cost);
    expect(w.economy.gold).toBe(ECONOMY.startGold);
    const t2 = w.placeTower('rifle', 4, 4)!;
    w.startNextWave();
    expect(w.sellTower(t2)).toBe(Math.floor(TOWERS.rifle.cost * ECONOMY.sellRefund));
    expect(w.getTowerAt(4, 4)).toBeUndefined();
  });
});

describe('World: waves and combat', () => {
  it('enemies walk the path and cost lives on leak', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'trooper', count: 3, interval: 0.5, delay: 0 }] }];
    const w = new World(map, { waves });
    w.startNextWave();
    run(w, 2);
    expect(w.enemies.length).toBe(3);
    run(w, 120);
    expect(w.economy.lives).toBe(ECONOMY.startLives - 3);
    expect(w.status).toBe('victory');
  });
  it('towers kill enemies, pay rewards and wave bonus', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'trooper', count: 1, interval: 1, delay: 0 }] }];
    const w = new World(map, { waves });
    w.economy.gold = 10000;
    for (const [c, r] of [[2, 1], [4, 1], [2, 3], [4, 3]]) w.placeTower('rifle', c, r);
    const before = w.economy.gold;
    w.startNextWave();
    run(w, 30);
    const ev = w.drainEvents();
    expect(ev.some((e) => e.type === 'death')).toBe(true);
    expect(ev.some((e) => e.type === 'waveCleared')).toBe(true);
    expect(w.economy.lives).toBe(ECONOMY.startLives);
    expect(w.economy.gold).toBe(before + Math.round(5 * ECONOMY.rewardMul) + ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave);
    expect(w.status).toBe('victory');
  });
  it('carrier releases drones that belong to the same wave', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'carrier', count: 1, interval: 1, delay: 0 }] }];
    const w = new World(map, { waves });
    w.economy.gold = 10000;
    w.placeTower('marksman', 4, 1);
    w.startNextWave();
    let sawMotes = false;
    for (let i = 0; i < 60 * 40; i++) {
      w.update(1 / 60);
      if (w.enemies.some((e) => e.def.id === 'drone')) sawMotes = true;
    }
    expect(sawMotes).toBe(true);
    expect(w.status).toBe('victory');
  });
  it('frost slows, mortar splashes, storm chains', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'trooper', count: 6, interval: 0.15, delay: 0 }] }];
    const w = new World(map, { waves });
    w.economy.gold = 10000;
    w.placeTower('cryo', 4, 2);
    w.startNextWave();
    run(w, 4);
    expect(w.enemies.some((e) => e.speedMul < 1)).toBe(true);
    w.placeTower('tesla', 2, 4);
    w.placeTower('mortar', 4, 5);
    w.drainEvents();
    run(w, 6);
    const ev = w.drainEvents();
    expect(ev.some((e) => e.type === 'chain' && e.points.length > 2)).toBe(true);
    expect(ev.some((e) => e.type === 'impact' && e.splash > 0)).toBe(true);
  });
  it('defeat when lives run out', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'warlord', count: 3, interval: 0.2, delay: 0 }] }];
    const w = new World(map, { waves });
    w.startNextWave();
    run(w, 200);
    expect(w.status).toBe('defeat');
    expect(w.economy.lives).toBe(0);
  });
  it('calling a wave early pays a bonus', () => {
    const waves: WaveDef[] = [{ groups: [{ enemy: 'bulwark', count: 1, interval: 1, delay: 0 }] }, { groups: [{ enemy: 'trooper', count: 1, interval: 1, delay: 0 }] }];
    const w = new World(map, { waves });
    w.startNextWave();
    run(w, 1);
    const g = w.economy.gold;
    expect(w.earlyBonusNow()).toBeGreaterThan(0);
    expect(w.startNextWave()).toBe(true);
    expect(w.economy.gold).toBeGreaterThan(g);
    expect(w.startNextWave()).toBe(false);
  });
});
