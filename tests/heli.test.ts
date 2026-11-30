import { describe, expect, it } from 'vitest';
import { COLS, ROWS, TILE } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import type { WaveDef } from '../src/config/waves';
import { encodeEvents, encodeSnapshot, Mirror } from '../src/net/snapshot';
import type { SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';

const map = MAPS[0];
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};
const troopers = (count: number): WaveDef[] => [{ groups: [{ enemy: 'trooper', count, interval: 0.8, delay: 0 }] }];

/** A buildable tile with no road within `far` pixels. */
function farTile(w: World, far: number): [number, number] {
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    if (w.isBuildable(c, r) && w.roadPoint((c + 0.5) * TILE, (r + 0.5) * TILE, far) < 0) return [c, r];
  }
  throw new Error('no far tile');
}

describe('Chopper Pad (movable helicopter)', () => {
  it('the helicopter flies to the nearest road on its own', () => {
    const w = new World(map, { waves: troopers(4) });
    w.economy.gold = 1e5;
    const t = w.placeTower('heli', 4, 3)!;
    expect(t.heli).not.toBeNull();
    const h = t.heli!;
    expect(Math.hypot(h.gx - t.x, h.gy - t.y)).toBeGreaterThan(0);
    run(w, 3);
    expect(Math.hypot(h.gx - h.x, h.gy - h.y)).toBeLessThan(1);
  });

  it('fights from where the helicopter is, not from the pad', () => {
    const w = new World(map, { waves: troopers(12) });
    w.economy.gold = 1e5;
    const [c, r] = farTile(w, 180);
    const t = w.placeTower('heli', c, r)!;
    // Park it far from the road: it should not shoot.
    w.moveHeli(t, t.x, t.y);
    w.startNextWave();
    run(w, 10);
    expect(t.damageDealt).toBe(0);
    // Send it to the road: now it shoots.
    const target = { x: 0, y: 0 };
    w.path.sample(w.path.length * 0.3, target);
    expect(w.moveHeli(t, target.x, target.y)).toBe(true);
    run(w, 15);
    expect(t.damageDealt).toBeGreaterThan(0);
  });

  it('flies at its flight speed and stays on the map', () => {
    const w = new World(map, { waves: troopers(1) });
    w.economy.gold = 1e5;
    const t = w.placeTower('heli', 4, 3)!;
    run(w, 3);
    const h = t.heli!;
    w.moveHeli(t, -500, 99999);
    expect(h.gx).toBeGreaterThan(0);
    expect(h.gy).toBeLessThan(ROWS * TILE);
    const x0 = h.x, y0 = h.y;
    run(w, 1);
    expect(Math.hypot(h.x - x0, h.y - y0)).toBeCloseTo(t.stats.unitSpeed, -1);
    w.upgradeTower(t, 1);
    expect(t.stats.unitSpeed).toBeGreaterThan(150);
  });

  it('two per player', () => {
    const w = new World(map, { waves: troopers(1) });
    w.economy.gold = 1e5;
    const tiles: [number, number][] = [];
    for (let c = 0; c < COLS && tiles.length < 3; c++) for (let r = 0; r < ROWS && tiles.length < 3; r++) if (w.isBuildable(c, r)) tiles.push([c, r]);
    expect(w.placeTower('heli', ...tiles[0])).not.toBeNull();
    expect(w.placeTower('heli', ...tiles[1])).not.toBeNull();
    expect(w.canPlace('heli', ...tiles[2])).toBe('limit');
  });

  it('in co-op only the owner can move it, and the guest sees it fly', () => {
    const w = new World(map, { waves: troopers(1), players: 2 });
    w.wallets.forEach((x) => { x.gold = 1e5; });
    const t = w.placeTower('heli', 4, 3)!;
    expect(w.as(1, () => w.moveHeli(t, 100, 100))).toBe(false);
    expect(w.moveHeli(t, 100, 100)).toBe(true);
    const guest = new World(map, { players: 2 });
    guest.activePlayer = 1;
    const m = new Mirror(guest);
    run(w, 1);
    m.apply(encodeSnapshot(w, 1, 0, encodeEvents([])));
    const g = guest.towers.find((x) => x.type === 'heli')!;
    expect(g.heli).not.toBeNull();
    expect(g.heli!.gx).toBe(100);
    for (let i = 0; i < 60; i++) m.update(1 / 60);
    expect(Math.hypot(g.heli!.x - t.heli!.x, g.heli!.y - t.heli!.y)).toBeLessThan(2);
    expect(guest.moveHeli(g, 50, 50)).toBe(false);
  });
});
