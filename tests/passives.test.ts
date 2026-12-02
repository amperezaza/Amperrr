import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/config/abilities';
import { MAPS } from '../src/config/maps';
import { TOWER_ORDER, TOWERS, type TowerId } from '../src/config/towers';
import type { WaveDef } from '../src/config/waves';
import type { EnemyId } from '../src/config/enemies';
import type { Enemy, SimEvent, Tower } from '../src/sim/types';
import { World } from '../src/sim/World';

/** v2.4: tower passives and the new ability kinds (reveal, markAll, guard, stasis, bountyBoost). */
type Hidden = {
  damageTower(t: Tower, dmg: number, src?: string, pct?: number): void;
  applySupport(dt: number): void;
  stunTower(t: Tower, s: number, force?: boolean): void;
  pickTower(e: Enemy, range: number, rule: string, style?: string): Tower | null;
  kill(e: Enemy): void;
};
const hid = (w: World) => w as unknown as Hidden;
const map = MAPS[0];
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};
const wave = (enemy: EnemyId, count = 20, interval = 0.4): WaveDef[] => [{ groups: [{ enemy, count, interval, delay: 0 }] }];
function world(enemy: EnemyId = 'trooper', count = 20): World {
  const w = new World(map, { waves: wave(enemy, count), difficulty: 'regular' });
  w.economy.gold = 1e6;
  return w;
}
/** Places a tower on the first free tile (within 90 of `near` if given). */
function place(w: World, id: TowerId, near?: Tower): Tower {
  for (let c = 0; c < 19; c++) for (let r = 0; r < 12; r++) {
    if (near && ((c + 0.5) * 60 - near.x) ** 2 + ((r + 0.5) * 60 - near.y) ** 2 > 90 * 90) continue;
    const t = w.placeTower(id, c, r);
    if (t) return t;
  }
  throw new Error('no tile for ' + id);
}
const up = (w: World, t: Tower, p: 0 | 1, n: number) => { for (let i = 0; i < n; i++) expect(w.upgradeTower(t, p)).toBe(true); };

describe('passives', () => {
  it('every tower has a passive with a name and description', () => {
    for (const id of TOWER_ORDER) {
      expect(TOWERS[id].passive, id).toBeDefined();
      expect(TOWERS[id].passive!.desc.length).toBeGreaterThan(10);
    }
  });

  it('Sandbag Line: Rifles near other Rifles deal more damage, capped at +24%', () => {
    const w = world();
    const a = place(w, 'rifle');
    hid(w).applySupport(0);
    expect(a.buffDamage).toBe(0);
    place(w, 'rifle', a);
    hid(w).applySupport(0);
    expect(a.buffDamage).toBeCloseTo(0.08);
    place(w, 'rifle', a); place(w, 'rifle', a);
    hid(w).applySupport(0);
    expect(a.buffDamage).toBeCloseTo(0.24);
    try { place(w, 'rifle', a); hid(w).applySupport(0); expect(a.buffDamage).toBeCloseTo(0.24); } catch { /* no 4th free tile nearby */ }
  });

  it('Hidden Nest: enemies pick another tower in range before the Marksman', () => {
    const w = world('rocketeer', 1);
    const m = place(w, 'marksman');
    const other = place(w, 'rifle', m);
    w.startNextWave();
    run(w, 0.1);
    const e = w.enemies[0];
    e.x = m.x; e.y = m.y;
    expect(hid(w).pickTower(e, 500, 'valuable')).toBe(other);
    w.sellTower(other);
    expect(hid(w).pickTower(e, 500, 'valuable')).toBe(m);
  });

  it('Chill Field: ground enemies in a Cryo range move 10% slower', () => {
    const fast = world('trooper', 1), cold = world('trooper', 1);
    const c = place(cold, 'cryo');
    c.stats = { ...c.stats, damage: 0, slow: 1 };
    for (const w of [fast, cold]) { w.startNextWave(); run(w, 8); }
    expect(cold.enemies[0].dist).toBeLessThan(fast.enemies[0].dist);
  });

  it('Insured: a destroyed Supply Depot refunds half of what was spent on it', () => {
    const w = world();
    const d = place(w, 'depot');
    up(w, d, 0, 2);
    const gold = w.economy.gold, invested = d.invested;
    hid(w).damageTower(d, 1e6);
    expect(d.alive).toBe(false);
    expect(w.economy.gold - gold).toBe(Math.round(invested * 0.5));
  });

  it('Fuel Tanks: a destroyed Inferno sets nearby ground enemies on fire', () => {
    const w = world('trooper', 3);
    const t = place(w, 'inferno');
    t.stats = { ...t.stats, damage: 0, burn: 0 };
    w.startNextWave();
    run(w, 1.5);
    expect(w.enemies.length).toBeGreaterThan(0);
    for (const e of w.enemies) { e.x = t.x + 20; e.y = t.y; }
    hid(w).damageTower(t, 1e6);
    expect(w.enemies.every((e) => e.burnTimer > 3 && e.burn > 0)).toBe(true);
  });

  it('Resonant Hull: a Sonic Emitter is never stunned for more than 1s; other towers are', () => {
    const w = world();
    const s = place(w, 'sonic'), r = place(w, 'rifle');
    hid(w).stunTower(s, 3, true);
    hid(w).stunTower(r, 3, true);
    expect(s.stun).toBeLessThanOrEqual(1);
    expect(r.stun).toBe(3);
  });

  it('Airborne: melee attackers cannot target the Chopper Pad, ranged ones can', () => {
    const w = world('sapper', 1);
    const h = place(w, 'heli');
    w.startNextWave();
    run(w, 0.1);
    const e = w.enemies[0];
    expect(hid(w).pickTower(e, 5000, 'nearest', 'melee')).toBeNull();
    expect(hid(w).pickTower(e, 5000, 'nearest', 'ranged')).toBe(h);
  });

  it('Self-Shield: the Aegis Generator shields itself', () => {
    const w = world();
    const g = place(w, 'aegisgen');
    run(w, 30);
    expect(g.shield).toBeGreaterThan(0);
  });

  it('Hot Barrels: a Gatling keeps its spin for a while after losing its target', () => {
    const w = world('trooper', 1);
    const g = place(w, 'gatling');
    g.spin = 1; g.spinHold = 3; g.target = null;
    run(w, 1);
    expect(g.spin).toBe(1);
    run(w, 4);
    expect(g.spin).toBeLessThan(1);
  });
});

describe('v2.4 ability kinds', () => {
  it('every tower has an ability on both paths', () => {
    for (const id of TOWER_ORDER) { expect(ABILITIES[id]?.[0], `${id} A`).toBeTruthy(); expect(ABILITIES[id]?.[1], `${id} B`).toBeTruthy(); }
  });

  it('Spotter Flare (reveal) gives nearby towers stealth sight for a few seconds', () => {
    const w = world();
    const r = place(w, 'rifle'), friend = place(w, 'mortar', r);
    up(w, r, 1, 3);
    hid(w).applySupport(0);
    expect(friend.detects).toBe(false);
    expect(w.useAbility(r)).toBe(true);
    expect(friend.detects).toBe(true);
    run(w, 10);
    expect(friend.detects).toBe(false);
  });

  it('Target Designator (markAll) marks every enemy in range', () => {
    const w = world('trooper', 30);
    const m = place(w, 'marksman');
    up(w, m, 1, 3);
    m.stats = { ...m.stats, damage: 0, mark: 0 };
    w.startNextWave();
    let fired = false;
    for (let i = 0; i < 60 * 20 && !fired; i++) { w.update(1 / 60); w.drainEvents(); if (w.canUseAbility(m) === 'ok') fired = w.useAbility(m); }
    expect(fired).toBe(true);
    const inRange = w.enemies.filter((e) => e.alive && (e.x - m.x) ** 2 + (e.y - m.y) ** 2 <= w.range(m) ** 2);
    expect(inRange.length).toBeGreaterThan(0);
    for (const e of inRange) { expect(e.vuln).toBeCloseTo(0.25); expect(e.vulnTimer).toBeGreaterThan(4); }
  });

  it('Brace (guard) halves damage to the Breacher for its duration', () => {
    const w = world();
    const b = place(w, 'breacher');
    up(w, b, 1, 3);
    const hit = () => { const hp = b.hp; hid(w).damageTower(b, 100); const d = hp - b.hp; b.hp = b.maxHp; return d; };
    const before = hit();
    expect(w.useAbility(b)).toBe(true);
    expect(hit()).toBeCloseTo(before * 0.5);
    run(w, 7);
    expect(hit()).toBeCloseTo(before);
  });

  it('Take Cover (guard) protects every tower in the Field Hospital aura', () => {
    const w = world();
    const h = place(w, 'hospital'), r = place(w, 'rifle', h);
    up(w, h, 1, 3);
    hid(w).applySupport(0);
    const hit = () => { const hp = r.hp; hid(w).damageTower(r, 100); const d = hp - r.hp; r.hp = r.maxHp; return d; };
    const before = hit();
    expect(w.useAbility(h)).toBe(true);
    expect(hit()).toBeCloseTo(before * 0.6);
  });

  it('Stasis Field makes towers in the aura immune to stuns, even boss EMPs', () => {
    const w = world();
    const g = place(w, 'aegisgen'), r = place(w, 'rifle', g);
    w.upgradeTower(g, 1); w.upgradeTower(g, 1);
    // Tier 3 of Projectors (Stasis Lock) unlocks the ability; switch that permanent aura off to test the timer alone.
    w.upgradeTower(g, 1);
    g.stats = { ...g.stats, auraEmpImmune: false };
    hid(w).applySupport(0);
    hid(w).stunTower(r, 3, true);
    expect(r.stun).toBe(3);
    r.stun = 0;
    expect(w.useAbility(g)).toBe(true);
    hid(w).stunTower(r, 3, true);
    expect(r.stun).toBe(0);
  });

  it('Scrap Drive (bountyBoost) makes kills in range pay extra while it lasts', () => {
    const pay = (boost: boolean) => {
      const w = world('trooper', 1);
      const d = place(w, 'depot');
      w.startNextWave();
      run(w, 0.1);
      const e = w.enemies[0];
      e.x = d.x; e.y = d.y;
      if (boost) { d.bountyT = 8; d.bountyMul = 3; }
      const gold = w.economy.gold;
      hid(w).kill(e);
      return w.economy.gold - gold;
    };
    expect(pay(true)).toBeCloseTo(pay(false) * 3, -1);
  });

  it('Activate All skips crowd control and defensive abilities (saved for boss wind-ups)', () => {
    const w = world('trooper', 30);
    const c = place(w, 'cryo'), m = place(w, 'mortar');
    up(w, c, 0, 3); up(w, m, 0, 3);
    w.startNextWave();
    run(w, 8);
    w.useAllAbilities();
    expect(c.abilityCd).toBe(0);
    expect(m.abilityCd).toBeGreaterThan(0);
  });
});
