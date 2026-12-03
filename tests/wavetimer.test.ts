import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import type { WaveDef } from '../src/config/waves';
import { encodeEvents, encodeSnapshot, Mirror } from '../src/net/snapshot';
import type { SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';

const map = MAPS[0];
const waves: WaveDef[] = [
  { groups: [{ enemy: 'brute', count: 6, interval: 1, delay: 0 }] },
  { groups: [{ enemy: 'trooper', count: 40, interval: 1, delay: 0 }] },
  { groups: [{ enemy: 'warlord', count: 1, interval: 1, delay: 0 }] },
  { groups: [{ enemy: 'trooper', count: 2, interval: 1, delay: 0 }] },
];
const run = (w: World, s: number, on?: (e: SimEvent) => void) => { for (let t = 0; t < s; t += 1 / 30) { w.update(1 / 30); for (const e of w.drainEvents()) on?.(e); } };

const clear = (w: World) => { for (const e of [...w.enemies]) if (e.alive) (w as unknown as { kill(e: unknown): void }).kill(e); };

describe('wave timer (each wave has its own timer)', () => {
  it('is off unless asked for, and wave 1 waits for the player', () => {
    const off = new World(map, { waves });
    off.startNextWave(); run(off, 80);
    expect(off.wave).toBe(1);
    const on = new World(map, { waves, autoWaves: true });
    run(on, 80);
    expect(on.wave).toBe(0);
  });
  it('gives 50s on Regular, more for long waves and boss waves', () => {
    const w = new World(map, { waves, autoWaves: true });
    expect(w.waveTimerFor(1)).toBe(50);
    expect(w.waveTimerFor(2)).toBe(65); // last spawn at 39s + 25
    expect(w.waveTimerFor(3)).toBe(75); // base 50 + 1.5 x 2 waves, boss +20, rounded up to 5s
    expect(new World(map, { waves, autoWaves: true, difficulty: 'recruit' }).waveTimerFor(1)).toBe(60);
  });
  it('later waves get longer timers even without a boss', () => {
    const w = new World(map, { autoWaves: true });
    expect(w.waveTimerFor(20)).toBeGreaterThanOrEqual(w.waveTimerFor(2) + 25);
  });
  it('starts the next wave when the timer ends, even with enemies still alive', () => {
    const w = new World(map, { waves, autoWaves: true });
    w.startNextWave();
    expect(w.waveTimer).toBe(50);
    const starts: number[] = [];
    run(w, 50.2, (e) => { if (e.type === 'waveStart') starts.push(e.early); });
    expect(w.wave).toBe(2);
    expect(starts).toEqual([0, 0]); // wave 1 (called), wave 2 (timer, no bonus)
    expect(w.enemies.some((e) => e.def.id === 'brute')).toBe(true); // overlap
    expect(w.waveTimer).toBeGreaterThan(64);
  });
  it('skip opens 10s into the wave and pays more the earlier you skip', () => {
    const w = new World(map, { waves, autoWaves: true });
    w.startNextWave();
    run(w, 9);
    expect(w.canStartWave()).toBe(false);
    run(w, 1.2);
    expect(w.canStartWave()).toBe(true);
    const early = w.earlyBonusNow();
    expect(early).toBeGreaterThan(0);
    run(w, 20);
    expect(w.earlyBonusNow()).toBeLessThan(early);
    const g = w.economy.gold, bonus = w.earlyBonusNow();
    expect(w.startNextWave()).toBe(true); // while wave 1 is still on the road
    expect(w.economy.gold - g).toBe(bonus);
    expect(w.wave).toBe(2);
    expect(w.waveTimer).toBe(65);
  });
  it('the co-op guest sees the host timer and skip state', () => {
    const host = new World(map, { waves, autoWaves: true, players: 2 });
    host.startNextWave(); run(host, 12);
    const guest = new World(map, { waves, players: 2 });
    new Mirror(guest).apply(encodeSnapshot(host, 1, 0, encodeEvents([])));
    expect(guest.waveTimer).toBeCloseTo(host.waveTimer, 0);
    expect(guest.canStartWave()).toBe(true);
  });

  it('auto-skips with a 3s countdown once a wave has fully spawned and the map is clear', () => {
    const w = new World(map, { waves, autoWaves: true });
    w.startNextWave();
    run(w, 6.5); // all 6 brutes have spawned
    expect(w.autoSkip).toBe(false);
    const bonus = w.earlyBonusNow();
    clear(w);
    run(w, 0.1);
    expect(w.enemies.length).toBe(0);
    expect(w.autoSkip).toBe(true);
    expect(w.waveTimer).toBeLessThanOrEqual(3);
    expect(w.canStartWave()).toBe(true); // skip still works during the countdown
    expect(w.earlyBonusNow()).toBeGreaterThan(0);
    expect(w.earlyBonusNow()).toBeLessThanOrEqual(bonus);
    const g = w.economy.gold, locked = w.earlyBonusNow();
    let early = -1;
    run(w, 2.7, (e) => { if (e.type === 'waveStart') early = e.early; });
    expect(w.wave).toBe(1);
    run(w, 0.4, (e) => { if (e.type === 'waveStart') early = e.early; });
    expect(w.wave).toBe(2);
    expect(early).toBe(locked);
    expect(w.economy.gold - g).toBeGreaterThanOrEqual(locked); // plus wave 1 clear bonus
    expect(w.autoSkip).toBe(false);
  });
  it('does not auto-skip during a gap between groups', () => {
    const gap: WaveDef[] = [
      { groups: [{ enemy: 'trooper', count: 2, interval: 0.5, delay: 0 }, { enemy: 'trooper', count: 2, interval: 0.5, delay: 15 }] },
      { groups: [{ enemy: 'trooper', count: 2, interval: 1, delay: 0 }] },
    ];
    const w = new World(map, { waves: gap, autoWaves: true });
    w.startNextWave();
    run(w, 2);
    clear(w);
    run(w, 8);
    expect(w.enemies.length).toBe(0);
    expect(w.autoSkip).toBe(false);
    expect(w.wave).toBe(1);
    run(w, 6); // second group arrives at 15s
    expect(w.enemies.length).toBeGreaterThan(0);
    clear(w);
    run(w, 0.2);
    expect(w.autoSkip).toBe(true);
    run(w, 3.1);
    expect(w.wave).toBe(2);
  });
  it('waits for the player when the wave timer is off, and never auto-skips the last wave', () => {
    const off = new World(map, { waves });
    off.startNextWave(); run(off, 6.5);
    clear(off);
    run(off, 5);
    expect(off.wave).toBe(1);
    expect(off.autoSkip).toBe(false);
  });
  it('the co-op guest sees the auto-skip countdown', () => {
    const host = new World(map, { waves, autoWaves: true, players: 2 });
    host.startNextWave(); run(host, 6.5);
    clear(host);
    run(host, 0.1);
    const guest = new World(map, { waves, players: 2 });
    new Mirror(guest).apply(encodeSnapshot(host, 1, 0, encodeEvents([])));
    expect(guest.autoSkip).toBe(true);
    expect(guest.waveTimer).toBeLessThanOrEqual(3);
  });
});
