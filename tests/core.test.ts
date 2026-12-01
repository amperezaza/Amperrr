import { describe, expect, it } from 'vitest';
import { ECONOMY, TILE } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import { computeStats } from '../src/sim/upgrades';
import { TOWERS } from '../src/config/towers';
import { mitigate, pickTarget, slowFactor } from '../src/sim/combat';
import { Economy } from '../src/sim/economy';
import { Path } from '../src/sim/path';
import type { Enemy } from '../src/sim/types';
import { WaveScheduler } from '../src/sim/waves';

describe('Path', () => {
  const p = new Path([[0, 0], [3, 0], [3, 2]]);
  it('measures length', () => expect(p.length).toBe(5 * TILE));
  it('samples positions and headings', () => {
    const o = { x: 0, y: 0 };
    expect(p.sample(TILE * 1.5, o)).toBeCloseTo(0);
    expect(o).toEqual({ x: 2 * TILE, y: 0.5 * TILE });
    expect(p.sample(TILE * 4, o)).toBeCloseTo(Math.PI / 2);
    expect(o).toEqual({ x: 3.5 * TILE, y: 1.5 * TILE });
    p.sample(99999, o);
    expect(o).toEqual(p.end);
  });
  it('rasterises tiles', () => {
    expect([...p.tiles].sort()).toEqual(['0,0', '1,0', '2,0', '3,0', '3,1', '3,2'].sort());
  });
  it('rejects diagonal segments', () => expect(() => new Path([[0, 0], [1, 1]])).toThrow());
  it('all shipped maps build valid paths that avoid blocked tiles', () => {
    for (const m of MAPS) {
      const path = new Path(m.path);
      for (const [c, r] of m.blocked) expect(path.tiles.has(`${c},${r}`)).toBe(false);
    }
  });
});

describe('combat math', () => {
  it('armor blocks a share of every hit, capped at 80%', () => {
    expect(mitigate(20, 0.25)).toBeCloseTo(15);
    expect(mitigate(100, 0.25)).toBeCloseTo(75);
    expect(mitigate(10, 2)).toBeCloseTo(2);
    expect(mitigate(20, 0.25, true)).toBe(20);
  });
  it('slow resistance', () => {
    expect(slowFactor(0.5)).toBe(0.5);
    expect(slowFactor(0.5, 0.5)).toBe(0.75);
  });
  it('targeting modes', () => {
    const mk = (id: number, dist: number, hp: number, x: number): Enemy => ({ id, dist, hp, x, y: 0, alive: true, def: {} } as Enemy);
    const es = [mk(1, 100, 50, 10), mk(2, 200, 10, 50), mk(3, 50, 90, 90), mk(4, 500, 999, 1000)];
    expect(pickTarget(es, 0, 0, 100, 'first')?.id).toBe(2);
    expect(pickTarget(es, 0, 0, 100, 'last')?.id).toBe(3);
    expect(pickTarget(es, 0, 0, 100, 'strong')?.id).toBe(3);
    expect(pickTarget(es, 0, 0, 100, 'close')?.id).toBe(1);
    expect(pickTarget(es, 5000, 0, 10, 'first')).toBeNull();
  });
});

describe('Economy', () => {
  it('spends and earns', () => {
    const e = new Economy(100, 5);
    expect(e.spend(150)).toBe(false);
    expect(e.spend(60)).toBe(true);
    expect(e.gold).toBe(40);
    e.earn(10);
    expect(e.gold).toBe(50);
    e.loseLives(9);
    expect(e.lives).toBe(0);
  });
  it('refunds', () => {
    expect(Economy.refund(100, true)).toBe(100);
    expect(Economy.refund(100, false)).toBe(Math.floor(100 * ECONOMY.sellRefund));
  });
});

describe('WaveScheduler', () => {
  it('expands groups in time order', () => {
    const s = WaveScheduler.expand({ groups: [{ enemy: 'trooper', count: 2, interval: 1, delay: 0 }, { enemy: 'raider', count: 1, interval: 1, delay: 0.5 }] });
    expect(s.map((x) => x.enemy)).toEqual(['trooper', 'raider', 'trooper']);
  });
  it('blocks a new wave until spawning finishes', () => {
    const ws = new WaveScheduler([{ groups: [{ enemy: 'trooper', count: 2, interval: 1, delay: 0 }] }, { groups: [{ enemy: 'trooper', count: 1, interval: 1, delay: 0 }] }]);
    expect(ws.start()?.wave).toBe(1);
    expect(ws.canStart()).toBe(false);
    let n = 0;
    ws.update(0.1, () => n++);
    ws.update(1, () => n++);
    expect(n).toBe(2);
    expect(ws.canStart()).toBe(true);
  });
});

describe('tower config sanity', () => {
  it('every tower has sane base stats and exactly two 4-tier paths', () => {
    for (const t of Object.values(TOWERS)) {
      const s = computeStats(t, [0, 0]);
      expect(t.cost).toBeGreaterThan(0);
      if (t.kind === 'income') expect(s.income).toBeGreaterThan(0);
      else if (t.kind === 'summon') { expect(s.unitHp * s.unitMax * s.unitSpeed * s.damage).toBeGreaterThan(0); }
      if (t.kind === 'income') { /* checked above */ } else if (t.kind !== 'support') { expect(s.damage).toBeGreaterThan(0); expect(s.fireRate).toBeGreaterThan(0); expect(s.range).toBeGreaterThan(0); }
      else expect(s.auraRadius).toBeGreaterThan(0);
      expect(s.hp).toBeGreaterThan(0);
      expect(s.hitsAir || s.hitsGround || t.kind === 'support').toBe(true);
      expect(t.paths).toHaveLength(2);
      for (const p of t.paths) {
        expect(p.tiers).toHaveLength(4);
        for (const u of p.tiers) { expect(u.cost).toBeGreaterThan(0); expect(u.name.length).toBeGreaterThan(0); expect(u.desc.length).toBeGreaterThan(0); }
        // Higher tiers cost more than the first two.
        expect(Math.min(p.tiers[2].cost, p.tiers[3].cost)).toBeGreaterThan(Math.max(p.tiers[0].cost, p.tiers[1].cost));
      }
    }
  });
});
