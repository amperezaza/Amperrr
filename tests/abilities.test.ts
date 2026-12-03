import { describe, expect, it } from 'vitest';
import { ABILITIES, abilityFor } from '../src/config/abilities';
import { MAPS } from '../src/config/maps';
import { TOWER_ORDER, type TowerId } from '../src/config/towers';
import type { WaveDef } from '../src/config/waves';
import type { SimEvent, Tower } from '../src/sim/types';
import { World } from '../src/sim/World';

const map = MAPS[0];
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};
const wave = (enemy: 'trooper' | 'drone' | 'brute', count = 40): WaveDef[] => [{ groups: [{ enemy, count, interval: 0.3, delay: 0 }] }];

function setup(id: TowerId, tiers: [number, number], enemy: 'trooper' | 'drone' | 'brute' = 'trooper'): { w: World; t: Tower } {
  const w = new World(map, { waves: wave(enemy), difficulty: 'recruit' });
  w.economy.gold = 1e6;
  const t = w.placeTower(id, 4, 3) ?? w.placeTower(id, 2, 3)!;
  for (let i = 0; i < tiers[0]; i++) w.upgradeTower(t, 0);
  for (let i = 0; i < tiers[1]; i++) w.upgradeTower(t, 1);
  return { w, t };
}

describe('tower abilities', () => {
  it('abilities belong to a path: some towers have two, some one, some none', () => {
    // v2.4: every tower has an ability on at least one path (Rifle, Railgun and Chopper got their own).
    expect(TOWER_ORDER.filter((id) => !ABILITIES[id]?.[0] && !ABILITIES[id]?.[1])).toEqual([]);
    const both = TOWER_ORDER.filter((id) => ABILITIES[id]?.[0] && ABILITIES[id]?.[1]);
    expect(both.length).toBeGreaterThanOrEqual(5);
    for (const id of both) expect(ABILITIES[id]![0]!.name).not.toBe(ABILITIES[id]![1]!.name);
    for (const id of TOWER_ORDER) for (const p of [0, 1] as const) {
      const { w, t } = setup(id, [2, 2]);
      expect(w.hasAbility(t)).toBe(false);
      expect(w.canUseAbility(t)).toBe('locked');
      w.upgradeTower(t, p);
      expect(w.hasAbility(t), `${id} path ${p}`).toBe(!!ABILITIES[id]?.[p]);
    }
  });
  it('each path gives its own ability', () => {
    const a = setup('mortar', [3, 0]), b = setup('mortar', [0, 3]);
    expect(abilityFor('mortar', a.t.tiers)!.def.name).toBe('Barrage');
    expect(abilityFor('mortar', b.t.tiers)!.def.name).toBe('Fire Mission');
  });
  it('Activate All fires every ready ability you own', () => {
    const w = new World(map, { waves: wave('trooper'), difficulty: 'recruit' });
    w.economy.gold = 1e6;
    const ts = [w.placeTower('mortar', 4, 3) ?? w.placeTower('mortar', 2, 3)!, w.placeTower('gatling', 5, 3) ?? w.placeTower('gatling', 2, 4)!];
    for (const t of ts) for (let i = 0; i < 3; i++) w.upgradeTower(t, 0);
    w.startNextWave();
    expect(w.useAllAbilities()).toBe(2);
    expect(ts.every((t) => t.abilityCd > 0)).toBe(true);
    expect(w.useAllAbilities()).toBe(0);
  });
  it('stacked Fire Missions all deal full damage, but only the first pushes the enemy back', () => {
    const w = new World(map, { waves: wave('brute', 1), difficulty: 'recruit' });
    w.economy.gold = 1e6;
    const ms = [w.placeTower('mortar', 4, 3) ?? w.placeTower('mortar', 2, 3)!, w.placeTower('mortar', 2, 4) ?? w.placeTower('mortar', 4, 4)!];
    for (const m of ms) for (let i = 0; i < 3; i++) w.upgradeTower(m, 1);
    w.startNextWave();
    w.update(0.05);
    const e = w.enemies[0];
    e.hp = e.maxHp = 1e6;
    for (let i = 0; i < 1200 && !(w.canUseAbility(ms[0]) === 'ok' && w.canUseAbility(ms[1]) === 'ok'); i++) w.update(1 / 60);
    const hp0 = e.hp;
    expect(w.useAbility(ms[0])).toBe(true);
    const first = hp0 - e.hp, dist1 = e.dist;
    expect(w.useAbility(ms[1])).toBe(true);
    expect(hp0 - e.hp - first).toBeCloseTo(first, 0);
    expect(e.dist).toBe(dist1);
  });

  it('Barrage speeds up the mortar for its duration, then goes on cooldown', () => {
    const { w, t } = setup('mortar', [3, 0]);
    w.startNextWave();
    run(w, 2);
    let base = 0; run(w, 3, (e) => { if (e.type === 'fire' && e.tower === t) base++; });
    expect(w.useAbility(t)).toBe(true);
    expect(w.canUseAbility(t)).toBe('cooldown');
    let boosted = 0; run(w, 3, (e) => { if (e.type === 'fire' && e.tower === t) boosted++; });
    if (base > 3) expect(boosted).toBeGreaterThan(base * 1.5);
    const dur = ABILITIES.mortar![0]!.duration!;
    run(w, dur - 3 + 0.2);
    expect(t.boost).toBe(0);
    expect(t.abilityCd).toBeCloseTo(ABILITIES.mortar![0]!.cooldown - dur - 0.2, 0);
  });
  it('area abilities need enemies in range and do not waste the cooldown', () => {
    const { w, t } = setup('cryo', [3, 0]);
    expect(w.canUseAbility(t)).toBe('none');
    expect(w.useAbility(t)).toBe(false);
    expect(t.abilityCd).toBe(0);
  });
  it('Flash Freeze stops enemies in range', () => {
    const { w, t } = setup('cryo', [3, 0]);
    w.startNextWave();
    for (let i = 0; i < 600 && w.canUseAbility(t) !== 'ok'; i++) run(w, 1 / 60);
    expect(w.useAbility(t)).toBe(true);
    const frozen = w.enemies.filter((e) => e.stunTimer > 1.5);
    expect(frozen.length).toBeGreaterThan(0);
  });
  it('freezing the same enemy again soon is weaker (no freeze-lock with Activate All)', () => {
    const { w, t } = setup('cryo', [3, 0]);
    w.startNextWave();
    for (let i = 0; i < 600 && w.canUseAbility(t) !== 'ok'; i++) run(w, 1 / 60);
    expect(w.useAbility(t)).toBe(true);
    const e = w.enemies.find((x) => x.stunTimer > 1.5)!;
    const first = e.stunTimer;
    e.stunTimer = 0; t.abilityCd = 0;
    expect(w.useAbility(t)).toBe(true);
    expect(e.stunTimer).toBeLessThan(first * 0.7);
  });
  it('Called Shot hits hard, Convoy goes over the unit limit', () => {
    const f = setup('marksman', [3, 0]);
    f.w.startNextWave();
    for (let i = 0; i < 600 && f.w.canUseAbility(f.t) !== 'ok'; i++) run(f.w, 1 / 60);
    const before = f.t.damageDealt;
    expect(f.w.useAbility(f.t)).toBe(true);
    expect(f.t.damageDealt).toBeGreaterThan(before);

    const m = setup('garage', [0, 3]);
    m.w.startNextWave();
    run(m.w, 0.2);
    expect(m.w.useAbility(m.t)).toBe(true);
    expect(m.w.units.filter((u) => u.tower === m.t).length).toBeGreaterThanOrEqual(2);
  });
  it('only the owner can use it in co-op', () => {
    const w = new World(map, { players: 2 });
    w.wallets[0].gold = 1e6;
    const t = w.placeTower('relay', 4, 3)!;
    for (let i = 0; i < 3; i++) w.upgradeTower(t, 0);
    expect(w.as(1, () => w.canUseAbility(t))).toBe('owner');
    expect(w.canUseAbility(t)).toBe('ok');
  });
});
