import { describe, expect, it } from 'vitest';
import type { EnemyId, EnemyMod } from '../src/config/enemies';
import { MODS, TOWER_COMBAT } from '../src/config/game';
import { WAVES } from '../src/config/waves';
import { canTarget } from '../src/sim/combat';
import { MAPS } from '../src/config/maps';
import type { TowerId } from '../src/config/towers';
import type { WaveDef } from '../src/config/waves';
import type { Enemy, SimEvent, Tower } from '../src/sim/types';
import { World } from '../src/sim/World';

/**
 * Counter and synergy mechanics. Most checks call the world's internal hit()
 * directly so the numbers are exact and don't depend on targeting or travel time.
 */
const map = MAPS[0]; // road: (-1,2)->(3,2)->(3,9)->(7,9)...
const one = (enemy: EnemyId, count = 1, interval = 1): WaveDef[] => [{ groups: [{ enemy, count, interval, delay: 0 }] }];
const run = (w: World, seconds: number, onEvent?: (e: SimEvent) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60); for (const e of w.drainEvents()) onEvent?.(e); }
};
interface Internals { applyDamage(e: Enemy, d: number, t: Tower | null): void; hit(e: Enemy, raw: number, t: Tower, hits?: number): void; damageTower(t: Tower, d: number, src?: string): void; fireShot(x: number, y: number, t: Tower, style: string, speed: number, dmg: number, r: number, src: string): void }
const internals = (w: World) => w as unknown as Internals;

/** A world with one enemy of `id` already on the road, and plenty of cash. */
function setup(id: EnemyId, count = 1): { w: World; e: Enemy } {
  const w = new World(map, { waves: one(id, count, 0.01) });
  w.economy.gold = 1e6;
  w.startNextWave();
  w.update(0.05);
  return { w, e: w.enemies[0] };
}
function tower(w: World, id: TowerId, tiers: [number, number] = [0, 0], col = 13, row = 6): Tower {
  const t = w.placeTower(id, col, row)!;
  for (let i = 0; i < tiers[0]; i++) expect(w.upgradeTower(t, 0)).toBe(true);
  for (let i = 0; i < tiers[1]; i++) expect(w.upgradeTower(t, 1)).toBe(true);
  return t;
}
/** Damage one hit of `raw` deals to a fresh enemy. */
function damageOf(id: EnemyId, tid: TowerId, tiers: [number, number] = [0, 0], raw = 20, prep?: (w: World, e: Enemy) => void): number {
  const { w, e } = setup(id);
  e.hp = e.maxHp = 1e6;
  prep?.(w, e);
  const t = tower(w, tid, tiers);
  internals(w).hit(e, raw, t);
  return 1e6 - e.hp;
}

describe('targeting: air, ground and stealth', () => {
  it('ground-only towers ignore flyers; flak ignores ground until Ground Mode', () => {
    const air = setup('drone');
    const mortar = tower(air.w, 'mortar', [0, 0], 2, 3);
    run(air.w, 6);
    expect(mortar.damageDealt).toBe(0);

    const ground = setup('trooper');
    const flak = tower(ground.w, 'flak', [0, 0], 2, 3);
    run(ground.w, 6);
    expect(flak.damageDealt).toBe(0);

    const ground2 = setup('trooper');
    const flak2 = tower(ground2.w, 'flak', [0, 2], 2, 3);
    run(ground2.w, 6);
    expect(flak2.damageDealt).toBeGreaterThan(0);

    const air2 = setup('drone');
    const flak3 = tower(air2.w, 'flak', [0, 0], 2, 3);
    run(air2.w, 6);
    expect(flak3.kills).toBe(1);
  });

  it('Mortar never hits flyers on any path, and Fire Mission skips them too', () => {
    for (const tiers of [[4, 2], [2, 4]] as [number, number][]) {
      const air = setup('drone');
      air.e.hp = air.e.maxHp = 1e6;
      const m = tower(air.w, 'mortar', tiers, 2, 3);
      expect(m.stats.hitsAir).toBe(false);
      run(air.w, 1);
      if (tiers[1] === 4) { expect(air.w.canUseAbility(m)).toBe('none'); m.abilityCd = 0; }
      air.w.useAbility(m);
      run(air.w, 1);
      expect(m.damageDealt).toBe(0);
    }
  });

  it('Marksman needs Sky Sights (B1) to shoot flyers', () => {
    const a = setup('drone');
    const m = tower(a.w, 'marksman', [0, 0], 2, 3);
    run(a.w, 5);
    expect(m.damageDealt).toBe(0);
    const b = setup('drone');
    const m2 = tower(b.w, 'marksman', [0, 1], 2, 3);
    run(b.w, 5);
    expect(m2.kills).toBe(1);
  });

  it('Rifle Recon Optics (B2) detects ghosts; Overwatch (Marksman B3) shares detection', () => {
    const a = setup('ghost');
    const r = tower(a.w, 'rifle', [0, 1], 4, 3);
    run(a.w, 20);
    expect(r.kills).toBe(0);
    const b = setup('ghost');
    const r2 = tower(b.w, 'rifle', [0, 2], 4, 3);
    run(b.w, 20);
    expect(r2.kills).toBe(1);

    const c = setup('trooper');
    const blind = tower(c.w, 'gatling', [0, 0], 4, 3);
    tower(c.w, 'marksman', [0, 3], 5, 3);
    c.w.update(0.02);
    expect(blind.detects).toBe(true);
  });
});

describe('armor, resistances and debuffs', () => {
  it('armor reduces weak hits; armor pierce restores them', () => {
    const plain = damageOf('bulwark', 'rifle', [0, 0], 10);
    const ap = damageOf('bulwark', 'rifle', [3, 0], 10); // v2.4: AP 30% at tier 2 + 10% at tier 3 = 40%
    expect(plain).toBeCloseTo(7); // armor 30%
    expect(ap).toBeCloseTo(10);
    expect(damageOf('bulwark', 'marksman', [0, 0], 10)).toBeCloseTo(10);
  });

  it('shred (Mortar Shrapnel) strips armor so later hits from any tower land harder', () => {
    const { w, e } = setup('bulwark');
    e.hp = e.maxHp = 1e6;
    const mortar = tower(w, 'mortar', [0, 3], 13, 6);
    const rifle = tower(w, 'rifle', [0, 0], 14, 6);
    internals(w).hit(e, 1, mortar);
    expect(e.shred).toBeCloseTo(0.2);
    const hp = e.hp;
    internals(w).hit(e, 10, rifle);
    expect(hp - e.hp).toBeCloseTo(9); // armor 30% - 20% shred
  });

  it('marks (Spotter Laser) make the target take +20% from every tower', () => {
    const { w, e } = setup('trooper');
    e.hp = e.maxHp = 1e6;
    const spotter = tower(w, 'marksman', [0, 2], 13, 6);
    const rifle = tower(w, 'rifle', [0, 0], 14, 6);
    internals(w).hit(e, 1, spotter);
    const hp = e.hp;
    internals(w).hit(e, 10, rifle);
    expect(hp - e.hp).toBeCloseTo(12);
  });

  it('Shock Troopers resist energy (Tesla) but not bullets', () => {
    expect(damageOf('shock', 'tesla', [0, 0], 100, (_w, e) => { e.armor = 0; })).toBeCloseTo(30);
    expect(damageOf('shock', 'rifle', [0, 0], 100, (_w, e) => { e.armor = 0; })).toBeCloseTo(100);
  });

  it('Brutes resist cold; Juggernaut resists fire', () => {
    expect(damageOf('brute', 'cryo', [0, 0], 100, (_w, e) => { e.armor = 0; })).toBeCloseTo(50);
    const { w, e } = setup('juggernaut');
    e.hp = e.maxHp = 1e6;
    e.burn = 10; e.burnTimer = 1;
    w.update(0.5);
    expect(1e6 - e.hp).toBeCloseTo(2.5, 0); // 10/s * 0.5s * 50%
  });

  it('bonus damage: Flak Belts vs air, Executioner vs bosses, Conductive vs slowed', () => {
    expect(damageOf('drone', 'gatling', [0, 3], 20)).toBeCloseTo(40);
    expect(damageOf('walker', 'marksman', [4, 0], 20)).toBeCloseTo(40);
    const slowed = damageOf('trooper', 'tesla', [0, 3], 20, (_w, e) => { e.slowTimer = 1; e.speedMul = 0.5; });
    const normal = damageOf('trooper', 'tesla', [0, 3], 20);
    expect(slowed).toBeCloseTo(normal * 1.6);
  });

  it('burn (Incendiary) keeps hurting and ignores armor', () => {
    const { w, e } = setup('bulwark');
    e.hp = e.maxHp = 1e6;
    const g = tower(w, 'gatling', [0, 4], 13, 6);
    internals(w).hit(e, 0.0001, g);
    const hp = e.hp;
    w.update(1);
    expect(hp - e.hp).toBeCloseTo(12 * TOWER_COMBAT.damageMul, 0);
    expect(g.damageDealt).toBeGreaterThan(10);
  });
});

describe('crowd control', () => {
  it('stuns stop movement; bosses shrug most of it off; no stun-lock', () => {
    const { w, e } = setup('trooper');
    e.hp = e.maxHp = 1e6;
    const t = tower(w, 'cryo', [0, 0], 13, 6);
    t.stats = { ...t.stats, stunChance: 1, stunDuration: 1 };
    internals(w).hit(e, 1, t);
    const d = e.dist;
    w.update(0.5);
    expect(e.dist).toBe(d);
    w.update(0.6);
    expect(e.dist).toBeGreaterThan(d);
    internals(w).hit(e, 1, t); // guard: can't be re-stunned straight away
    expect(e.stunTimer).toBeLessThanOrEqual(0);

    const boss = setup('warlord');
    const t2 = tower(boss.w, 'cryo', [0, 0], 13, 6);
    t2.stats = { ...t2.stats, stunChance: 1, stunDuration: 1 };
    internals(boss.w).hit(boss.e, 1, t2);
    expect(boss.e.stunTimer).toBeCloseTo(0.25);
  });

  it('knockback (Concussion) pushes ground enemies back, not flyers or bosses', () => {
    const g = setup('trooper');
    g.w.update(1);
    const b = tower(g.w, 'breacher', [3, 0], 13, 6);
    const d = g.e.dist;
    internals(g.w).hit(g.e, 0.001, b);
    expect(g.e.dist).toBeCloseTo(d - 22);
    const a = setup('drone');
    a.w.update(1);
    const b2 = tower(a.w, 'breacher', [3, 0], 13, 6);
    const d2 = a.e.dist;
    internals(a.w).hit(a.e, 0.001, b2);
    expect(a.e.dist).toBe(d2);
  });

  it('disarm (Tesla Disruptor) stops enemies attacking towers', () => {
    const atk = (disarm: boolean) => {
      const { w, e } = setup('rocketeer');
      e.hp = e.maxHp = 1e6;
      const victim = tower(w, 'cryo', [0, 0], 2, 1);
      const tesla = tower(w, 'tesla', [0, 2], 14, 6);
      let hits = 0;
      for (let i = 0; i < 600; i++) {
        if (disarm) internals(w).hit(e, 0.001, tesla);
        w.update(1 / 60);
        for (const ev of w.drainEvents()) if (ev.type === 'enemyAttack' && ev.tower === victim) hits++;
      }
      return hits;
    };
    expect(atk(false)).toBeGreaterThan(0);
    expect(atk(true)).toBe(0);
  });

  it('multishot (Rifle Fire Team) fires at three targets per volley', () => {
    const { w } = setup('trooper', 6);
    w.update(2);
    tower(w, 'rifle', [0, 4], 2, 3);
    let max = 0;
    for (let i = 0; i < 120; i++) { w.update(1 / 60); max = Math.max(max, w.projectiles.filter((p) => p.alive).length); }
    expect(max).toBeGreaterThanOrEqual(3);
  });
});

describe('tower defence', () => {
  it('Interceptor shoots down incoming shells', () => {
    const { w } = setup('trooper');
    const victim = tower(w, 'rifle', [0, 0], 14, 6);
    const flak = tower(w, 'flak', [0, 3], 13, 6);
    internals(w).fireShot(victim.x - 150, victim.y, victim, 'grenade', 120, 50, 40, 'test');
    let intercepted = 0;
    run(w, 3, (ev) => { if (ev.type === 'intercept' && ev.tower === flak) intercepted++; });
    expect(intercepted).toBe(1);
    expect(victim.hp).toBe(victim.maxHp);
  });

  it('Draw Fire (Breacher B3) makes attackers target it first', () => {
    const { w, e } = setup('rocketeer');
    e.hp = e.maxHp = 1e6;
    const bait = tower(w, 'breacher', [0, 3], 2, 3);
    const other = tower(w, 'cryo', [0, 0], 2, 1); // closer to where the rocketeer arrives
    run(w, 20);
    expect(bait.hp).toBeLessThan(bait.maxHp);
    expect(other.hp).toBe(other.maxHp);
  });

  it('Fortress thorns hurt melee attackers', () => {
    const { w, e } = setup('sapper');
    const fort = tower(w, 'breacher', [0, 4], 2, 1);
    fort.stats = { ...fort.stats, damage: 0 }; // only thorns can hurt it
    const hp = e.hp;
    run(w, 10);
    expect(e.hp).toBeLessThan(hp);
  });

  it('Field Armor (Relay B3) reduces damage to nearby towers; Hardened Grid blocks EMP stuns', () => {
    const { w } = setup('trooper');
    const t = tower(w, 'rifle', [0, 0], 14, 6);
    tower(w, 'relay', [0, 3], 13, 6);
    w.update(0.02);
    const hp = t.hp;
    internals(w).damageTower(t, 40);
    expect(hp - t.hp).toBeCloseTo(32); // Field Armor: 20% in v2.4

    const j = setup('juggernaut');
    const near = tower(j.w, 'rifle', [0, 0], 2, 3);
    tower(j.w, 'relay', [0, 4], 2, 4);
    const far = tower(j.w, 'rifle', [0, 0], 4, 3);
    let farStunned = false, nearStunned = false;
    for (let i = 0; i < 60 * 30; i++) { j.w.update(1 / 60); j.w.drainEvents(); if (far.stun > 0) farStunned = true; if (near.stun > 0) nearStunned = true; }
    expect(farStunned).toBe(true);
    expect(nearStunned).toBe(false);
  });
});

describe('difficulty', () => {
  it('Veteran adds elite groups (new enemy types), not just health', () => {
    const reg = new World(map, { difficulty: 'regular' });
    const vet = new World(map, { difficulty: 'veteran' });
    const kinds = (w: World, i: number) => new Set(w.waves.waves[i].groups.map((g) => g.enemy));
    let extraKinds = 0;
    for (let i = 0; i < reg.waves.waves.length; i++) {
      const count = (w: World) => w.waves.waves[i].groups.reduce((a, g) => a + g.count, 0);
      expect(count(vet)).toBeGreaterThanOrEqual(count(reg));
      for (const k of kinds(vet, i)) if (!kinds(reg, i).has(k)) extraKinds++;
    }
    expect(extraKinds).toBeGreaterThanOrEqual(8);
  });
});

describe('shields, enrage and mode length', () => {
  it('a shield soaks hits before health, ignores armor, and energy breaks it twice as fast', () => {
    const shieldLeft = (id: 'rifle' | 'tesla') => {
      const { w, e } = setup('aegis');
      const t = tower(w, id);
      const hp = e.hp, shield = e.shield;
      expect(shield).toBeGreaterThan(0);
      internals(w).hit(e, 20, t);
      expect(e.hp).toBe(hp);
      return shield - e.shield;
    };
    expect(shieldLeft('rifle')).toBeCloseTo(20);
    expect(shieldLeft('tesla')).toBeCloseTo(40);
    const { w, e } = setup('aegis');
    const t = tower(w, 'rifle');
    internals(w).hit(e, e.shield + 30, t);
    expect(e.shield).toBe(0);
    expect(e.hp).toBeLessThan(e.maxHp);
  });

  it('the Warlord enrages once below half health and moves faster', () => {
    const { w, e } = setup('warlord');
    const t = tower(w, 'rifle');
    let enraged = 0;
    e.armor = 0; // whole-HP fractions below
    internals(w).hit(e, e.maxHp * 0.3, t);
    for (const ev of w.drainEvents()) if (ev.type === 'enrage') enraged++;
    expect(enraged).toBe(0);
    internals(w).hit(e, e.maxHp * 0.3, t);
    internals(w).hit(e, 50, t);
    for (const ev of w.drainEvents()) if (ev.type === 'enrage') enraged++;
    expect(enraged).toBe(1);
    expect(e.enraged).toBe(true);
    const before = e.dist; w.update(1); const fast = e.dist - before;
    expect(fast).toBeGreaterThan(e.def.speed * 1.2 * e.speedMul);
  });

  it('Recruit lasts 20 waves, Regular 25, Veteran 30', () => {
    expect(new World(map, { difficulty: 'recruit' }).totalWaves).toBe(20);
    expect(new World(map, { difficulty: 'regular' }).totalWaves).toBe(25);
    expect(new World(map, { difficulty: 'veteran' }).totalWaves).toBe(30);
  });
});

describe('modes: Easy, Medium, Hard, Hardcore and Endless', () => {
  it('Hardcore is 30 waves with 8 lives and tougher enemies than Hard', () => {
    const hc = new World(map, { difficulty: 'hardcore' }), hard = new World(map, { difficulty: 'veteran' });
    expect(hc.totalWaves).toBe(30);
    expect(hc.economy.lives).toBe(8);
    expect(hc.difficulty.enemyHp).toBeGreaterThan(hard.difficulty.enemyHp);
  });
  it('Endless keeps adding waves past 30 and never runs out', () => {
    const w = new World(map, { difficulty: 'endless' });
    expect(w.endless).toBe(true);
    for (let i = 0; i < 40; i++) { (w.waves as unknown as { started: number }).started = i; (w as unknown as { extendEndless(): void }).extendEndless(); }
    expect(w.totalWaves).toBeGreaterThanOrEqual(41);
    const late = w.waves.waves[39];
    expect(late.title).toContain('Endless 40');
    expect(late.groups.some((g) => g.mods?.includes('elite'))).toBe(true);
  });
});

describe('wave trait mods (hidden, armored, shielded, elite)', () => {
  const spawnWith = (mods: EnemyMod[], id: EnemyId = 'trooper') => {
    const w = new World(map, { difficulty: 'regular', waves: [{ groups: [{ enemy: id, count: 1, interval: 1, delay: 0, mods }] }] });
    w.startNextWave(); w.update(0.05);
    return { w, e: w.enemies[0] };
  };
  it('hidden needs detection, armored adds armor, shielded adds a shield', () => {
    const plain = spawnWith([]).e;
    const { e } = spawnWith(['hidden', 'armored', 'shielded']);
    expect(e.hidden).toBe(true);
    expect(canTarget(e, { air: true, ground: true, detects: false })).toBe(false);
    expect(canTarget(e, { air: true, ground: true, detects: true })).toBe(true);
    expect(e.armor).toBeCloseTo(plain.armor + MODS.armored);
    expect(e.shield).toBeGreaterThan(0);
  });
  it('elites have more health and pay double', () => {
    const plain = spawnWith([]);
    const elite = spawnWith(['elite']);
    expect(elite.e.maxHp).toBeCloseTo(plain.e.maxHp * MODS.eliteHp, -1);
    const pay = (r: { w: World; e: Enemy }) => { const g0 = r.w.economy.gold; internals(r.w).applyDamage(r.e, 1e6, null); return r.w.economy.gold - g0; };
    expect(pay(elite)).toBe(pay(plain) * 2);
  });
  it('wave 14 mixes hidden and armored troopers; veteran adds elite-only waves', () => {
    expect(WAVES[13].groups.some((grp) => grp.mods?.includes('hidden') && grp.mods.includes('armored'))).toBe(true);
    expect(WAVES.slice(25).every((wv) => wv.groups.some((grp) => grp.mods?.length))).toBe(true);
  });
});
