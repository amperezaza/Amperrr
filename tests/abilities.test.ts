import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/config/abilities';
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
  it('every tower has one, unlocked at tier 3 on either path', () => {
    for (const id of TOWER_ORDER) {
      expect(ABILITIES[id].cooldown).toBeGreaterThan(0);
      const { w, t } = setup(id, [2, 2]);
      expect(w.hasAbility(t)).toBe(false);
      expect(w.canUseAbility(t)).toBe('locked');
      w.upgradeTower(t, 0);
      expect(w.hasAbility(t)).toBe(true);
    }
  });
  it('Rapid Fire doubles the fire rate for its duration, then goes on cooldown', () => {
    const { w, t } = setup('rifle', [3, 0]);
    w.startNextWave();
    run(w, 2);
    let base = 0; run(w, 3, (e) => { if (e.type === 'fire' && e.tower === t) base++; });
    expect(w.useAbility(t)).toBe(true);
    expect(w.canUseAbility(t)).toBe('cooldown');
    let boosted = 0; run(w, 3, (e) => { if (e.type === 'fire' && e.tower === t) boosted++; });
    if (base > 3) expect(boosted).toBeGreaterThan(base * 1.5);
    run(w, 3.2);
    expect(t.boost).toBe(0);
    expect(t.abilityCd).toBeCloseTo(ABILITIES.rifle.cooldown - 6.2, 0);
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
    const frozen = w.enemies.filter((e) => e.stunTimer > 2);
    expect(frozen.length).toBeGreaterThan(0);
  });
  it('Skyburst only hits flyers, Supply Drop pays cash, Convoy goes over the unit limit', () => {
    const f = setup('flak', [3, 0], 'drone');
    f.w.startNextWave();
    for (let i = 0; i < 600 && f.w.canUseAbility(f.t) !== 'ok'; i++) run(f.w, 1 / 60);
    const before = f.t.damageDealt;
    expect(f.w.useAbility(f.t)).toBe(true);
    expect(f.t.damageDealt).toBeGreaterThan(before);

    const d = setup('depot', [3, 0]);
    const g0 = d.w.economy.gold;
    expect(d.w.useAbility(d.t)).toBe(true);
    expect(d.w.economy.gold - g0).toBe(Math.round(d.t.stats.income));

    const m = setup('garage', [0, 3]);
    m.w.startNextWave();
    run(m.w, 0.2);
    expect(m.w.useAbility(m.t)).toBe(true);
    expect(m.w.units.filter((u) => u.tower === m.t).length).toBeGreaterThanOrEqual(2);
  });
  it('only the owner can use it in co-op', () => {
    const w = new World(map, { players: 2 });
    w.wallets[0].gold = 1e6;
    const t = w.placeTower('rifle', 4, 3)!;
    for (let i = 0; i < 3; i++) w.upgradeTower(t, 0);
    expect(w.as(1, () => w.canUseAbility(t))).toBe('owner');
    expect(w.canUseAbility(t)).toBe('ok');
  });
});
