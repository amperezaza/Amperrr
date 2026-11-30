import { describe, expect, it } from 'vitest';
import { ENEMIES, type EnemyId } from '../src/config/enemies';
import { MAPS } from '../src/config/maps';
import type { WaveDef } from '../src/config/waves';
import { encodeEvents, encodeSnapshot, Mirror } from '../src/net/snapshot';
import { canTarget } from '../src/sim/combat';
import type { Enemy, SimEvent } from '../src/sim/types';
import { World } from '../src/sim/World';

type SkillEvent = Extract<SimEvent, { type: 'bossSkill' }>;
const map = MAPS[0];

function setup(boss: EnemyId, escorts = 6): World {
  const waves: WaveDef[] = [{ groups: [{ enemy: boss, count: 1, interval: 1, delay: 0 }, { enemy: 'brute', count: escorts, interval: 0.4, delay: 0.2 }] }];
  const w = new World(map, { waves, difficulty: 'recruit' });
  w.economy.gold = 1e6;
  w.startNextWave();
  return w;
}

/** Runs until `stop` returns true (or the time runs out), collecting boss skill events. */
function runUntil(w: World, seconds: number, stop: (e: SkillEvent, w: World) => boolean = () => false): SkillEvent[] {
  const out: SkillEvent[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    w.update(1 / 60);
    for (const e of w.drainEvents()) if (e.type === 'bossSkill') { out.push(e); if (stop(e, w)) return out; }
  }
  return out;
}

const bossOf = (w: World, id: EnemyId): Enemy => w.enemies.find((e) => e.alive && e.def.id === id)!;
const toPhase2 = (w: World, e: Enemy) => (w as unknown as { applyDamage(e: Enemy, d: number, t: null): void }).applyDamage(e, e.hp - e.maxHp * 0.45, null);

describe('boss skills', () => {
  it('every boss and mini-boss has a phase 1 and a phase 2 skill and a phase threshold', () => {
    for (const d of Object.values(ENEMIES).filter((d) => d.boss || d.miniBoss)) {
      expect(d.skills?.some((k) => !k.phase)).toBe(true);
      expect(d.skills?.some((k) => k.phase === 2)).toBe(true);
      expect(d.enrage).toBeDefined();
      for (const k of d.skills!) expect(k.windup).toBeGreaterThanOrEqual(1);
    }
  });

  it('a warning comes first, then the skill fires after the wind-up', () => {
    const w = setup('walker');
    const ev = runUntil(w, 30, (e) => e.stage === 'fire');
    expect(ev.map((e) => e.stage)).toEqual(['windup', 'fire']);
    expect(ev[0].skill).toBe('smoke');
    expect(ev[0].windup).toBe(1.5);
  });

  it('Smoke Screen hides nearby enemies from towers without detection', () => {
    const w = setup('walker');
    runUntil(w, 30, (e) => e.stage === 'fire');
    const walker = bossOf(w, 'walker');
    expect(walker.cloak).toBeGreaterThan(2.5);
    expect(canTarget(walker, { detects: false, air: true, ground: true })).toBe(false);
    expect(canTarget(walker, { detects: true, air: true, ground: true })).toBe(true);
    runUntil(w, 3.2);
    expect(canTarget(walker, { detects: false, air: true, ground: true })).toBe(true);
  });

  it('stunning a boss during the wind-up cancels the skill', () => {
    const w = setup('walker');
    runUntil(w, 30, (e) => e.stage === 'windup');
    bossOf(w, 'walker').stunTimer = 1;
    const ev = runUntil(w, 3);
    expect(ev[0].stage).toBe('cancel');
    expect(ev.some((e) => e.stage === 'fire')).toBe(false);
  });

  it('War Cry speeds up and heals nearby enemies', () => {
    const w = setup('warlord');
    runUntil(w, 30, (e) => e.stage === 'fire' && e.skill === 'warcry');
    const lord = bossOf(w, 'warlord');
    expect(lord.haste).toBeGreaterThan(3);
    expect(lord.hasteMul).toBe(1.3);
    const d0 = lord.dist;
    runUntil(w, 1);
    expect(lord.dist - d0).toBeGreaterThan(ENEMIES.warlord.speed * 1.2);
  });

  it('phase 2 skills unlock only below half health (Warlord Charge)', () => {
    const w = setup('warlord');
    const early = runUntil(w, 12);
    expect(early.some((e) => e.skill === 'charge')).toBe(false);
    const lord = bossOf(w, 'warlord');
    toPhase2(w, lord);
    expect(lord.enraged).toBe(true);
    lord.stunTimer = 0.3;
    const ev = runUntil(w, 6, (e) => e.stage === 'fire' && e.skill === 'charge');
    expect(ev[ev.length - 1]?.skill).toBe('charge');
    expect(lord.hasteMul).toBe(2.2);
    expect(lord.stunTimer).toBe(0);
  });

  it('Lockdown jams towers in range and locks their abilities', () => {
    const w = setup('juggernaut', 0);
    let fired = false, jammed = 0;
    runUntil(w, 0.2);
    const t = w.placeTower('mortar', 4, 3) ?? w.placeTower('mortar', 2, 3)!;
    expect(t).toBeDefined();
    for (let i = 0; i < 3; i++) w.upgradeTower(t, 0);
    runUntil(w, 40, (e) => {
      if (e.stage === 'fire' && e.skill === 'lockdown') { fired = true; jammed = t.jam; return true; }
      return false;
    });
    expect(fired).toBe(true);
    expect(jammed).toBeGreaterThan(4);
    expect(t.abilityCd).toBeGreaterThan(10);
    expect(w.canUseAbility(t)).toBe('cooldown');
  });

  it('Barrier gives the Juggernaut a shield in phase 2', () => {
    const w = setup('juggernaut', 0);
    runUntil(w, 1);
    const j = bossOf(w, 'juggernaut');
    toPhase2(w, j);
    runUntil(w, 6, (e) => e.stage === 'fire' && e.skill === 'barrier');
    expect(j.shield).toBeGreaterThan(j.maxHp * 0.1);
  });

  it('Deploy Sappers adds sappers in phase 2 (Siege Walker)', () => {
    const w = setup('walker', 0);
    runUntil(w, 1);
    toPhase2(w, bossOf(w, 'walker'));
    runUntil(w, 6, (e) => e.stage === 'fire' && e.skill === 'sappers');
    expect(w.enemies.filter((e) => e.alive && e.def.id === 'sapper').length).toBe(2);
  });

  it('skill events are sent to the co-op guest', () => {
    const w = setup('walker');
    let enc: Record<string, unknown>[] = [];
    for (let t = 0; t < 30 && enc.length === 0; t += 1 / 60) {
      w.update(1 / 60);
      enc = encodeEvents(w.drainEvents()).filter((e) => e.y === 'bossSkill');
    }
    expect(enc[0]).toMatchObject({ y: 'bossSkill', k: 'smoke', s: 'windup', n: 'Smoke Screen', wu: 1.5 });
  });

  it('the co-op guest sees the warning on the same boss, and cloaked enemies', () => {
    const w = setup('walker');
    const guest = new World(map, {});
    guest.activePlayer = 1;
    const m = new Mirror(guest);
    let n = 0, warn: SimEvent | undefined;
    for (let t = 0; t < 30 && !warn; t += 1 / 60) {
      w.update(1 / 60);
      const r = m.apply(encodeSnapshot(w, ++n, 0, encodeEvents(w.drainEvents())));
      warn = r?.events.find((e) => e.type === 'bossSkill');
    }
    expect(warn).toBeDefined();
    const g = (warn as SkillEvent).enemy;
    expect(g).toBe(guest.enemies.find((e) => e.def.id === 'walker'));
    runUntil(w, 2);
    m.apply(encodeSnapshot(w, ++n, 0, encodeEvents(w.drainEvents())));
    expect(g.cloak).toBeGreaterThan(0);
  });
});
