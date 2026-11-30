import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import type { WaveDef } from '../src/config/waves';
import { encodeEvents, encodeSnapshot, Mirror } from '../src/net/snapshot';
import type { SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';

const map = MAPS[0];
const waves: WaveDef[] = Array.from({ length: 4 }, () => ({ groups: [{ enemy: 'trooper', count: 2, interval: 0.5, delay: 0 }] }));
const run = (w: World, s: number, on?: (e: SimEvent) => void) => { for (let t = 0; t < s; t += 1 / 30) { w.update(1 / 30); for (const e of w.drainEvents()) on?.(e); } };

describe('wave timer', () => {
  it('is off unless asked for, and never starts wave 1 by itself', () => {
    const off = new World(map, { waves });
    off.startNextWave(); run(off, 60);
    expect(off.wave).toBe(1);
    const on = new World(map, { waves, autoWaves: true });
    run(on, 60);
    expect(on.wave).toBe(0);
  });
  it('starts the next wave after the countdown once a wave has finished arriving, without a bonus', () => {
    const w = new World(map, { waves, autoWaves: true });
    w.startNextWave();
    run(w, 1.2);
    expect(w.waveTimer).toBeGreaterThan(DIFFICULTIES.regular.waveTimer - 1);
    const early: number[] = [];
    run(w, DIFFICULTIES.regular.waveTimer, (e) => { if (e.type === 'waveStart') early.push(e.early); });
    expect(w.wave).toBe(2);
    expect(early).toEqual([0]);
  });
  it('skipping pays a bonus and resets the countdown', () => {
    const w = new World(map, { waves, autoWaves: true });
    w.startNextWave();
    run(w, 1.2);
    for (const e of w.enemies) e.hp = 0.1, (w as unknown as { applyDamage(e: unknown, d: number, t: null): void }).applyDamage(e, 1, null);
    run(w, 0.2);
    expect(w.enemies.length).toBe(0);
    const bonus = w.earlyBonusNow();
    expect(bonus).toBeGreaterThan(0);
    const g = w.economy.gold;
    expect(w.startNextWave()).toBe(true);
    expect(w.economy.gold - g).toBe(bonus);
    expect(w.waveTimer).toBe(-1);
  });
  it('the co-op guest sees the host countdown', () => {
    const host = new World(map, { waves, autoWaves: true, players: 2 });
    host.startNextWave(); run(host, 3);
    const guest = new World(map, { waves, players: 2 });
    new Mirror(guest).apply(encodeSnapshot(host, 1, 0, encodeEvents([])));
    expect(guest.waveTimer).toBeCloseTo(host.waveTimer, 0);
    run(guest, 60);
    expect(guest.wave).toBe(1); // only the host starts waves
  });
});
