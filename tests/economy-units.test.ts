import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { TOWERS } from '../src/config/towers';
import type { WaveDef } from '../src/config/waves';
import { Economy } from '../src/sim/economy';
import type { SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';
import { encodeEvents, encodeSnapshot, Mirror } from '../src/net/snapshot';

const map = MAPS[0]; // road: (-1,2)->(3,2)->(3,9)->(7,9)...
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};
const troopers = (count: number, interval = 1): WaveDef[] => [{ groups: [{ enemy: 'trooper', count, interval, delay: 0 }] }, { groups: [{ enemy: 'trooper', count: 1, interval: 1, delay: 0 }] }];

describe('Supply Depot', () => {
  it('pays its owner after each cleared wave and respects the limit', () => {
    const w = new World(map, { waves: troopers(1) });
    w.economy.gold = 1e5;
    const d = w.placeTower('depot', 13, 6)!;
    expect(d).toBeTruthy();
    const before = w.economy.gold;
    let income = 0;
    w.startNextWave();
    // Kill the trooper so the wave clears.
    run(w, 0.2);
    w.enemies[0].hp = 1; (w as unknown as { applyDamage(e: unknown, d: number, t: null): void }).applyDamage(w.enemies[0], 5, null);
    run(w, 0.2, (e) => { if (e.type === 'income') income += e.amount; });
    expect(income).toBe(TOWERS.depot.base.income);
    expect(d.earned).toBe(income);
    const reward = Math.round(5 * 1.6);
    expect(w.economy.gold - before).toBe(income + Economy.waveBonus(1) + reward);
    const free: [number, number][] = [];
    for (let c = 0; c < 16; c++) for (let r = 0; r < 12; r++) if (w.isBuildable(c, r) && !w.getTowerAt(c, r)) free.push([c, r]);
    for (let i = 1; i < TOWERS.depot.limit!; i++) expect(w.placeTower('depot', ...free[i])).toBeTruthy();
    expect(w.canPlace('depot', ...free[0])).toBe('limit');
    // The partner has a limit of their own.
    const w2 = new World(map, { players: 2 });
    w2.wallets[0].gold = w2.wallets[1].gold = 1e5;
    for (let i = 0; i < TOWERS.depot.limit!; i++) w2.placeTower('depot', ...free[i]);
    expect(w2.canPlace('depot', ...free[10])).toBe('limit');
    expect(w2.as(1, () => w2.canPlace('depot', ...free[10]))).toBe('ok');
  });
  it('Salvage pays extra for kills in range', () => {
    const w = new World(map, { waves: troopers(1) });
    w.economy.gold = 1e5;
    const d = w.placeTower('depot', 4, 3)!; // next to the road corner
    w.upgradeTower(d, 1);
    w.startNextWave();
    run(w, 0.1);
    const e = w.enemies[0];
    e.x = d.x; e.y = d.y;
    const g = w.economy.gold;
    let shown = 0;
    (w as unknown as { applyDamage(e: unknown, d: number, t: null): void }).applyDamage(e, 1e4, null);
    for (const ev of w.drainEvents()) if (ev.type === 'death') shown = ev.reward;
    const base = Math.round(5 * 1.6);
    expect(w.economy.gold - g).toBe(base + Math.round(base * 0.25));
    expect(shown).toBe(base + Math.round(base * 0.25));
  });
});

describe('Motor Pool', () => {
  it('must be built near the road', () => {
    const w = new World(map);
    w.economy.gold = 1e5;
    expect(w.canPlace('garage', 4, 3)).toBe('ok');
    let far: [number, number] | null = null;
    for (let c = 0; c < 16 && !far; c++) for (let r = 0; r < 12 && !far; r++) if (w.isBuildable(c, r) && w.roadPoint((c + 0.5) * 60, (r + 0.5) * 60, 130) < 0) far = [c, r];
    if (far) expect(w.canPlace('garage', far[0], far[1])).toBe('far');
  });
  it('deploys units that drive toward the spawn, block ground enemies and shoot them', () => {
    const w = new World(map, { waves: troopers(6, 1.5) });
    w.economy.gold = 1e5;
    const g = w.placeTower('garage', 4, 6)!;
    expect(g.home).toBeGreaterThan(0);
    w.startNextWave();
    let deployed = 0, fired = 0;
    run(w, 3, (e) => { if (e.type === 'unitDeploy') deployed++; if (e.type === 'unitFire') fired++; });
    expect(deployed).toBeGreaterThan(0);
    expect(w.units.length).toBeLessThanOrEqual(g.stats.unitMax);
    const u = w.units[0];
    const d0 = u.dist;
    run(w, 0.5);
    expect(u.dist === d0 ? u.blocked : u.dist < d0).toBe(true);
    run(w, 10, (e) => { if (e.type === 'unitFire') fired++; });
    expect(fired).toBeGreaterThan(0);
    expect(g.damageDealt).toBeGreaterThan(0);
  });
  it('a unit holds a ground enemy in place while it lives', () => {
    const w = new World(map, { waves: [{ groups: [{ enemy: 'brute', count: 1, interval: 1, delay: 0 }] }] });
    w.economy.gold = 1e5;
    const g = w.placeTower('garage', 4, 6)!;
    g.stats = { ...g.stats, damage: 0, unitRam: 0 };
    w.startNextWave();
    run(w, 0.1);
    const e = w.enemies[0];
    let stopped = 0, lastDist = e.dist;
    for (let i = 0; i < 600 && e.alive; i++) {
      run(w, 1 / 60);
      if (w.units.some((u) => u.blocked) && e.dist === lastDist) stopped++;
      lastDist = e.dist;
    }
    expect(stopped).toBeGreaterThan(30);
  });
  it('bosses are never held and run units over', () => {
    const w = new World(map, { waves: [{ groups: [{ enemy: 'warlord', count: 1, interval: 1, delay: 0 }] }] });
    w.economy.gold = 1e5;
    w.placeTower('garage', 4, 6)!;
    w.startNextWave();
    let crushed = 0;
    run(w, 40, (e) => { if (e.type === 'unitLost' && e.crushed) crushed++; });
    expect(crushed).toBeGreaterThan(0);
  });
  it('units show up on a co-op guest mirror', () => {
    const w = new World(map, { waves: troopers(6, 1.5), players: 2 });
    w.wallets[0].gold = 1e5;
    w.placeTower('garage', 4, 6);
    w.startNextWave();
    run(w, 4);
    expect(w.units.length).toBeGreaterThan(0);
    const guest = new World(map, { players: 2 });
    guest.activePlayer = 1;
    const m = new Mirror(guest);
    m.apply(encodeSnapshot(w, 1, 0, encodeEvents([])));
    expect(guest.units.length).toBe(w.units.length);
    expect(guest.units[0].tower.type).toBe('garage');
  });
});
