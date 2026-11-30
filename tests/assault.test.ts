import { describe, expect, it } from 'vitest';
import { ECONOMY, TILE, TOWER_COMBAT } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import { TOWERS } from '../src/config/towers';
import type { EnemyId } from '../src/config/enemies';
import type { WaveDef } from '../src/config/waves';
import type { SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';

const map = MAPS[0]; // path: (-1,2)->(3,2)->(3,9)...
const one = (enemy: EnemyId, count = 1, interval = 1): WaveDef[] => [{ groups: [{ enemy, count, interval, delay: 0 }] }];
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};

describe('enemies attacking towers', () => {
  it('towers start with full HP from config and gain HP on upgrade', () => {
    const w = new World(map);
    w.economy.gold = 9999;
    const t = w.placeTower('rifle', 4, 4)!;
    expect(t.hp).toBe(TOWERS.rifle.base.hp! * TOWER_COMBAT.towerHpMul);
    t.hp -= 30;
    w.upgradeTower(t, 0);
    const up = TOWERS.rifle.base.hp! * (1 + TOWER_COMBAT.hpPerTier) * TOWER_COMBAT.towerHpMul;
    expect(t.maxHp).toBeCloseTo(up);
    expect(t.hp).toBeCloseTo(up - 30);
  });

  it('a melee sapper stuns an adjacent tower without damaging it, then moves on', () => {
    const w = new World(map, { waves: one('sapper') });
    const t = w.placeTower('cryo', 2, 1)!; // right next to the road, cannot kill the sapper fast
    w.startNextWave();
    let stuns = 0;
    run(w, 25, (e) => { if (e.type === 'towerStun' && e.tower === t) stuns++; });
    expect(stuns).toBeGreaterThan(0);
    expect(t.hp).toBe(t.maxHp);
  });

  it('a stunned tower gets a short guard so stuns cannot chain forever', () => {
    const w = new World(map, { waves: one('sapper', 6, 1.5) });
    const t = w.placeTower('cryo', 2, 1)!;
    t.stats = { ...t.stats, damage: 0 };
    w.startNextWave();
    const times: number[] = [];
    for (let i = 0; i < 60 * 30; i++) { w.update(1 / 60); for (const e of w.drainEvents()) if (e.type === 'towerStun' && e.tower === t) times.push(i / 60); }
    expect(times.length).toBeGreaterThan(0);
    for (let k = 1; k < times.length; k++) expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(4.9);
  });

  it('a Command Relay heals damaged towers near it at base level', () => {
    const w = new World(map);
    w.economy.gold = 9999;
    const t = w.placeTower('rifle', 4, 4)!;
    w.placeTower('relay', 5, 4);
    t.hp = t.maxHp / 2;
    for (let i = 0; i < 60 * 5; i++) w.update(1 / 60);
    expect(t.hp).toBeGreaterThan(t.maxHp / 2 + 10);
  });

  it('on Recruit towers take no damage, but can still be stunned', () => {
    const w = new World(map, { waves: one('rocketeer', 3, 1), difficulty: 'recruit' });
    const t = w.placeTower('cryo', 2, 1)!;
    w.startNextWave();
    let shots = 0;
    run(w, 40, (e) => { if (e.type === 'enemyAttack') shots++; });
    expect(shots).toBeGreaterThan(0);
    expect(t.hp).toBe(t.maxHp);
    const w2 = new World(map, { waves: one('sapper'), difficulty: 'recruit' });
    const t2 = w2.placeTower('cryo', 2, 1)!;
    w2.startNextWave();
    let stunned = false;
    run(w2, 25, (e) => { if (e.type === 'towerStun' && e.tower === t2) stunned = true; });
    expect(stunned).toBe(true);
  });

  it('boss hits take a share of max HP, so bigger towers lose more', () => {
    const hitOn = (maxHp: number) => {
      const w = new World(map, { waves: one('juggernaut') });
      w.economy.gold = 9999;
      const t = w.placeTower('rifle', 2, 3)!;
      t.hp = t.maxHp = maxHp;
      t.stats = { ...t.stats, damage: 0 };
      w.startNextWave();
      let first = 0;
      run(w, 40, (e) => { if (e.type === 'towerHit' && e.tower === t && !first) first = e.damage; });
      return first;
    };
    const small = hitOn(1000), big = hitOn(4000);
    expect(small).toBeGreaterThan(0);
    expect(big).toBeGreaterThan(small * 2);
  });

  it('non-attacking enemies never damage towers', () => {
    const w = new World(map, { waves: one('trooper', 5, 0.5) });
    const t = w.placeTower('cryo', 2, 1)!;
    w.startNextWave();
    run(w, 60);
    expect(t.hp).toBe(t.maxHp);
  });

  it('destroyed towers are removed, free their tile and stop being targeted', () => {
    const w = new World(map, { waves: one('rocketeer', 3, 0.5) });
    const t = w.placeTower('cryo', 2, 1)!;
    t.hp = 5;
    w.startNextWave();
    let destroyed = 0;
    run(w, 20, (e) => { if (e.type === 'towerDestroyed') destroyed++; });
    expect(destroyed).toBe(1);
    expect(t.alive).toBe(false);
    expect(w.towers).not.toContain(t);
    expect(w.getTowerAt(2, 1)).toBeUndefined();
    expect(w.enemies.every((e) => e.targetTower !== t)).toBe(true);
    expect(w.upgradeTower(t, 0)).toBe(false);
    expect(w.placeTower('rifle', 2, 1)).not.toBeNull();
  });

  it('enemies switch to another tower when their target is destroyed', () => {
    const w = new World(map, { waves: one('rocketeer') });
    w.economy.gold = 9999;
    const a = w.placeTower('cryo', 2, 1)!;
    const b = w.placeTower('cryo', 2, 3)!;
    a.hp = 1;
    b.hp = 1000; b.maxHp = 1000;
    w.startNextWave();
    run(w, 40);
    expect(a.alive).toBe(false);
    expect(b.hp).toBeLessThan(1000);
  });

  it('grenadier flashbangs stun several clustered towers', () => {
    const w = new World(map, { waves: one('grenadier') });
    w.economy.gold = 9999;
    const ts = [w.placeTower('cryo', 4, 4)!, w.placeTower('cryo', 5, 4)!, w.placeTower('cryo', 4, 3)!];
    for (const t of ts) { t.hp = t.maxHp = 5000; }
    w.startNextWave();
    const stunned = new Set<unknown>();
    run(w, 40, (e) => { if (e.type === 'towerStun') stunned.add(e.tower); });
    expect(stunned.size).toBeGreaterThanOrEqual(2);
    expect(ts.every((t) => t.hp === t.maxHp)).toBe(true);
  });

  it('rocketeer fires ranged shots that travel and hit', () => {
    const w = new World(map, { waves: one('rocketeer') });
    const t = w.placeTower('cryo', 5, 4)!; // two tiles from the road
    t.hp = t.maxHp = 5000;
    w.startNextWave();
    let sawShot = false;
    for (let i = 0; i < 60 * 30; i++) { w.update(1 / 60); if (w.enemyShots.length) sawShot = true; w.drainEvents(); }
    expect(sawShot).toBe(true);
    expect(t.hp).toBeLessThan(t.maxHp);
  });

  it('kamikaze drones explode on towers and give no bounty', () => {
    const w = new World(map, { waves: one('kamikaze') });
    const t = w.placeTower('cryo', 2, 1)!;
    const gold = w.economy.gold;
    w.startNextWave();
    let blew = false;
    run(w, 10, (e) => { if (e.type === 'shotImpact' && e.style === 'suicide') blew = true; });
    expect(blew).toBe(true);
    expect(t.hp).toBeLessThan(t.maxHp);
    expect(w.economy.gold).toBe(gold + ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave); // wave bonus only
  });

  it('Juggernaut EMP stuns towers so they stop firing', () => {
    const w = new World(map, { waves: one('juggernaut') });
    w.economy.gold = 9999;
    const t = w.placeTower('rifle', 2, 3)!;
    t.hp = t.maxHp = 1e6;
    w.startNextWave();
    let stunned = false;
    run(w, 30, (e) => { if (e.type === 'emp') stunned = true; });
    expect(stunned).toBe(true);
  });

});

describe('stealth and support', () => {
  it('only detecting towers can target ghosts', () => {
    const blind = new World(map, { waves: one('ghost') });
    blind.economy.gold = 9999;
    blind.placeTower('rifle', 4, 3); blind.placeTower('rifle', 2, 4);
    blind.startNextWave();
    run(blind, 40);
    expect(blind.kills).toBe(0);

    const seeing = new World(map, { waves: one('ghost') });
    seeing.economy.gold = 9999;
    seeing.placeTower('marksman', 4, 3);
    seeing.startNextWave();
    run(seeing, 40);
    expect(seeing.kills).toBe(1);
  });

  it('a Command Relay with Sensor Mast (B2) lets nearby towers see stealth, buffs damage and repairs', () => {
    const w = new World(map, { waves: one('ghost') });
    w.economy.gold = 9999;
    const rifle = w.placeTower('rifle', 4, 3)!;
    const relay = w.placeTower('relay', 5, 3)!;
    expect(w.upgradeTower(relay, 1)).toBe(true);
    w.startNextWave();
    run(w, 0.1);
    expect(rifle.detects).toBe(false); // Repair Crew alone doesn't spot stealth
    expect(w.upgradeTower(relay, 1)).toBe(true);
    rifle.hp = 50;
    run(w, 1);
    expect(rifle.detects).toBe(true);
    expect(rifle.buffDamage).toBeCloseTo(TOWERS.relay.base.auraDamage!);
    expect(rifle.hp).toBeGreaterThan(50);
    run(w, 40);
    expect(w.kills).toBe(1);
  });

  it('gatling spins up over time', () => {
    const w = new World(map, { waves: one('brute', 1) });
    w.economy.gold = 9999;
    const g = w.placeTower('gatling', 4, 3)!;
    w.startNextWave();
    let shots = 0;
    const times: number[] = [];
    run(w, 30, (e) => { if (e.type === 'fire' && e.tower === g) { shots++; times.push(w.time); } });
    expect(shots).toBeGreaterThan(10);
    const early = times[2] - times[1], late = times[times.length - 1] - times[times.length - 2];
    expect(late).toBeLessThan(early);
  });

  it('breacher blast hits several enemies; railgun pierces a line', () => {
    const w = new World(map, { waves: one('trooper', 8, 0.2) });
    w.economy.gold = 9999;
    w.placeTower('breacher', 2, 1);
    w.startNextWave();
    let multi = false;
    const before = new Map<number, number>();
    run(w, 6, (e) => { if (e.type === 'blast') { const hurt = w.enemies.filter((x) => x.hp < x.maxHp).length; if (hurt >= 2) multi = true; before.set(0, hurt); } });
    expect(multi).toBe(true);

    const r = new World(map, { waves: one('trooper', 8, 0.25) });
    r.economy.gold = 9999;
    r.placeTower('railgun', 3, 11 - 1 + 0); // below the vertical road segment at column 3
    r.startNextWave();
    let maxHits = 0;
    run(r, 30, (e) => { if (e.type === 'rail') maxHits = Math.max(maxHits, e.hits); });
    expect(maxHits).toBeGreaterThanOrEqual(2);
  });

  it('difficulty changes start cash, lives and enemy health', () => {
    const easy = new World(map, { difficulty: 'recruit', waves: one('trooper') });
    const hard = new World(map, { difficulty: 'veteran', waves: one('trooper') });
    expect(easy.economy.gold).toBeGreaterThan(hard.economy.gold);
    expect(easy.economy.lives).toBeGreaterThan(hard.economy.lives);
    easy.startNextWave(); hard.startNextWave();
    run(easy, 0.2); run(hard, 0.2);
    expect(hard.enemies[0].maxHp).toBeGreaterThan(easy.enemies[0].maxHp);
    expect(TILE).toBe(60);
  });
});
