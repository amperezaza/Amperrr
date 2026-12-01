import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../src/config/game';
import { ENEMIES, type EnemyId } from '../src/config/enemies';
import { MAPS } from '../src/config/maps';
import { modeWaves, NIGHTMARE_WAVES, type WaveDef } from '../src/config/waves';
import { gemsFor } from '../src/core/meta';
import type { Enemy, SimEvent, Tower } from '../src/sim/types';
import { World } from '../src/sim/World';

type SkillEvent = Extract<SimEvent, { type: 'bossSkill' }>;
const map = MAPS[0];
type Hidden = { applyDamage(e: Enemy, d: number, t: Tower | null): void; hit(e: Enemy, raw: number, t: Tower): void };

function setup(enemy: EnemyId, escorts = 0, difficulty: 'recruit' | 'nightmare' = 'recruit'): World {
  const waves: WaveDef[] = [{ groups: [{ enemy, count: 1, interval: 1, delay: 0 }, ...(escorts ? [{ enemy: 'trooper' as EnemyId, count: escorts, interval: 0.4, delay: 0.2 }] : [])] }];
  const w = new World(map, { waves, difficulty });
  w.economy.gold = 1e6;
  w.startNextWave();
  return w;
}
function runUntil(w: World, seconds: number, stop: (e: SkillEvent) => boolean = () => false): SkillEvent[] {
  const out: SkillEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    w.update(1 / 60);
    for (const e of w.drainEvents()) if (e.type === 'bossSkill') { out.push(e); if (stop(e)) return out; }
  }
  return out;
}
const find = (w: World, id: EnemyId) => w.enemies.find((e) => e.alive && e.def.id === id)!;
const hidden = (w: World) => w as unknown as Hidden;
/** Places a tower on the first free tile near the start of the road. */
function placeNear(w: World, type: Parameters<World['placeTower']>[0]): Tower {
  for (let c = 0; c < 20; c++) for (let r = 0; r < 12; r++) { const t = w.placeTower(type, c, r); if (t) return t; }
  throw new Error('no tile');
}

describe('Nightmare mode', () => {
  it('is rank 15, plays its own 30 waves and has bosses and mini-bosses', () => {
    const d = DIFFICULTIES.nightmare;
    expect(d.rank).toBe(15);
    expect(NIGHTMARE_WAVES).toHaveLength(30);
    const w = new World(map, { difficulty: 'nightmare' });
    expect(w.waves.waves).toHaveLength(30);
    const ids = new Set(NIGHTMARE_WAVES.flatMap((wv) => wv.groups.map((g) => g.enemy)));
    for (const id of ['revenant', 'hexer', 'phantom', 'foreman', 'wraith', 'colossus', 'tyrant', 'sovereign'] as EnemyId[]) expect(ids.has(id)).toBe(true);
    expect(NIGHTMARE_WAVES[14].groups.some((g) => g.enemy === 'tyrant')).toBe(true);
    expect(NIGHTMARE_WAVES[24].groups.some((g) => g.enemy === 'sovereign')).toBe(true);
  });

  it('Hardcore gets a few of the unique enemies, Hard and Medium do not', () => {
    const has = (id: string, e: EnemyId) => modeWaves(id, 30).some((wv) => wv.groups.some((g) => g.enemy === e));
    expect(has('hardcore', 'foreman')).toBe(true);
    expect(has('hardcore', 'tyrant')).toBe(true);
    expect(has('hardcore', 'sovereign')).toBe(false);
    expect(has('veteran', 'foreman')).toBe(false);
    expect(has('regular', 'tyrant')).toBe(false);
  });

  it('only Nightmare pays gems, more for going further and for a win', () => {
    expect(gemsFor('hardcore', 30, true, false)).toBe(0);
    expect(gemsFor('endless', 60, false, false)).toBe(0);
    expect(gemsFor('nightmare', 2, false, false)).toBe(0);
    const mid = gemsFor('nightmare', 15, false, false), win = gemsFor('nightmare', 30, true, false);
    expect(mid).toBeGreaterThan(5);
    expect(win).toBeGreaterThan(mid + 15);
  });
});

describe('Nightmare enemies', () => {
  it('a Revenant gets back up once at half health, then dies for good', () => {
    const w = setup('revenant');
    runUntil(w, 0.1);
    const r = find(w, 'revenant');
    hidden(w).applyDamage(r, r.hp + 10, null);
    expect(r.alive).toBe(true);
    expect(r.revived).toBe(true);
    expect(r.hp).toBe(Math.round(r.maxHp * 0.5));
    hidden(w).applyDamage(r, r.hp + 10, null);
    expect(r.alive).toBe(false);
  });

  it('a Hexer weakens towers near it', () => {
    const w = setup('hexer');
    runUntil(w, 0.1);
    const h = find(w, 'hexer');
    const t = placeNear(w, 'rifle');
    const support = () => (w as unknown as { applySupport(dt: number): void }).applySupport(0);
    h.x = t.x; h.y = t.y;
    support();
    expect(t.hex).toBeCloseTo(0.7);
    h.x = t.x + 1000;
    support();
    expect(t.hex).toBe(1);
  });

  it('the Hollow Sovereign shrugs off direct fire until phase 2, and nearby deaths tear it apart', () => {
    const w = setup('sovereign', 0);
    runUntil(w, 0.1);
    const s = find(w, 'sovereign');
    const t = placeNear(w, 'rifle');
    const hp0 = s.hp;
    hidden(w).hit(s, 1000, t);
    const direct = hp0 - s.hp;
    expect(direct).toBeLessThan(1000 * (1 - ENEMIES.sovereign.tether!.reduce) + 1);
    // A trooper dies right next to it.
    const waves = w.waves.find(1)!;
    const tr = (w as unknown as { spawnEnemy(id: EnemyId, wv: unknown, d: number): Enemy }).spawnEnemy('trooper', waves, s.dist);
    const before = s.hp;
    hidden(w).applyDamage(tr, 1e6, null);
    expect(before - s.hp).toBeGreaterThan(s.maxHp * 0.01);
  });

  it('Iron Tyrant overcharges its shield only once', () => {
    const w = setup('tyrant', 0);
    runUntil(w, 0.1);
    const ty = find(w, 'tyrant');
    hidden(w).applyDamage(ty, ty.hp - ty.maxHp * 0.3, null);
    expect(ty.enraged).toBe(true);
    ty.shield = 0;
    const ev = runUntil(w, 20).filter((e) => e.stage === 'fire' && e.skill === 'overcharge');
    expect(ev).toHaveLength(1);
    expect(ty.overcharged).toBe(true);
  });

  it('Royal Guard summons shielded elites, and Siphon steals cash', () => {
    const w = setup('tyrant', 0);
    runUntil(w, 30, (e) => e.stage === 'fire' && e.skill === 'guards');
    const guards = w.enemies.filter((e) => e.alive && e.def.id === 'aegis');
    expect(guards.length).toBe(3);
    expect(guards.every((g) => g.elite && g.shield > 0)).toBe(true);

    const w2 = setup('sovereign', 0);
    w2.economy.gold = 500;
    runUntil(w2, 40, (e) => e.stage === 'fire' && e.skill === 'siphon');
    expect(w2.economy.gold).toBeLessThan(500 + 50);
  });

  it('the Foreman builds an outpost that stays put and sends troopers', () => {
    const w = setup('foreman', 0);
    runUntil(w, 30, (e) => e.stage === 'fire' && e.skill === 'outpost');
    const o = find(w, 'outpost');
    expect(o).toBeDefined();
    const d0 = o.dist;
    runUntil(w, 8);
    expect(o.dist).toBe(d0);
    expect(w.enemies.filter((e) => e.alive && e.def.id === 'trooper').length).toBeGreaterThan(0);
  });
});
