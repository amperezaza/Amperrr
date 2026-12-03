import { COLS, ROWS } from '../src/config/game';
import type { MapDef } from '../src/config/maps';
import { ENEMIES } from '../src/config/enemies';
import { TOWERS, type TowerId } from '../src/config/towers';
import type { Tower } from '../src/sim/types';
import { World } from '../src/sim/World';
import type { DifficultyId } from '../src/config/game';

/** A plan entry: a tower and the path it prefers ('rifle' = path A, 'rifle:b' = path B). */
export type PlanItem = TowerId | `${TowerId}:${'a' | 'b'}`;

/** Picks the free tile that covers the most path not already covered by other towers. */
export function bestTile(w: World, range: number): [number, number] | null {
  const samples: { x: number; y: number }[] = [];
  for (let d = 0; d < w.path.length; d += 15) { const o = { x: 0, y: 0 }; w.path.sample(d, o); samples.push(o); }
  const cover = samples.map((p) => w.towers.filter((t) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2 <= range * range).length);
  let best: [number, number] | null = null, bestScore = -1;
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    if (!w.isBuildable(c, r) || w.getTowerAt(c, r)) continue;
    const x = (c + 0.5) * 60, y = (r + 0.5) * 60;
    let s = 0;
    samples.forEach((p, i) => { if ((p.x - x) ** 2 + (p.y - y) ** 2 <= range * range) s += 1 / (1 + cover[i]); });
    if (s > bestScore) { bestScore = s; best = [c, r]; }
  }
  return best;
}

export interface BotResult { status: string; wave: number; earned: number; time: number; lives: number; towers: number; lost: number; leaks: Record<string, number>; by: Record<string, number>; tiers: string[]; lifeLog: number[] }

const parse = (p: PlanItem): [TowerId, 0 | 1] => { const [id, path] = p.split(':'); return [id as TowerId, path === 'b' ? 1 : 0]; };

/**
 * A simple greedy player. It builds the plan in order (placing each tower where it covers the most
 * uncovered road), keeps the tower count growing with the wave number, and otherwise buys the cheapest
 * available upgrade, preferring each tower's chosen path and topping the other path up to tier 2.
 */
export function playBot(map: MapDef, plan: PlanItem[], upgrade: boolean, maxTowers = 30, difficulty: DifficultyId = 'regular', seed = 1, smart = false, autoWaves = false, abilities = false, passive = false): BotResult {
  const w = new World(map, { difficulty, seed, autoWaves });
  const pref = new Map<Tower, 0 | 1>();
  let next = 0;
  const nextUp = (t: Tower): [0 | 1, number] | null => {
    const p = pref.get(t) ?? 0;
    for (const q of [p, (1 - p) as 0 | 1]) { const c = w.upgradeCost(t, q); if (c !== null) return [q, c]; }
    return null;
  };
  const build = (type: TowerId, path: 0 | 1): boolean => {
    if (w.economy.gold < TOWERS[type].cost) return false;
    const tile = bestTile(w, Math.min(160, TOWERS[type].base.range ?? 140));
    const t = tile ? w.placeTower(type, tile[0], tile[1]) : null;
    if (t) pref.set(t, path);
    return !!t;
  };
  /**
   * Smart mode reads the wave preview like a player and makes sure the counters exist:
   * detection for stealth, anti-air for flyers, armor piercing for armor, sniper upgrades for bosses.
   * Returns false if it is saving up for a needed counter.
   */
  const samples: { x: number; y: number }[] = [];
  for (let d = 0; d < w.path.length; d += 20) { const o = { x: 0, y: 0 }; w.path.sample(d, o); samples.push(o); }
  /** Fraction of the road covered by at least one fighting tower matching `has`. */
  const coverage = (has: (t: Tower) => boolean): number => {
    const ts = w.towers.filter((t) => t.def.kind !== 'support' && has(t));
    return samples.filter((p) => ts.some((t) => (t.x - p.x) ** 2 + (t.y - p.y) ** 2 <= w.range(t) ** 2)).length / samples.length;
  };
  const buyUp = (t: Tower | undefined, p: 0 | 1): boolean | null => {
    if (!t) return null;
    const c = w.upgradeCost(t, p);
    if (c === null) return null;
    if (w.economy.gold < c) return false;
    return w.upgradeTower(t, p);
  };
  const counters = (): boolean => {
    const waves = w.waves.waves;
    const look = [waves[w.wave], waves[w.wave + 1]].filter(Boolean);
    let stealth = 0, air = 0, armored = 0, boss = false, bigBoss = false, attackers = 0;
    for (const wd of look) for (const g of wd.groups) {
      const e = ENEMIES[g.enemy];
      if (e.stealth || g.mods?.includes('hidden')) stealth += g.count;
      if (e.flying || e.split) air += g.count * (e.split ? e.split.count : 1);
      if (e.armor >= 0.3 || g.mods?.includes('armored') || g.mods?.includes('elite')) armored += g.count;
      if (e.boss || e.miniBoss) boss = true;
      if (e.attack) attackers += g.count;
      if (e.boss && e.hp >= 5000) bigBoss = true;
    }
    const fighters = w.towers.filter((t) => t.def.kind !== 'support');
    if (stealth > 0 && coverage((t) => t.detects) < 0.5) {
      const r = buyUp(fighters.find((t) => t.type === 'rifle' && !t.detects && t.tiers[1] < 2), 1);
      if (r !== null) return r;
      return build('marksman', 1);
    }
    if (air > 0 && coverage((t) => t.stats.hitsAir) < 0.45) return build("flak", 0);
    if (armored > 0 && coverage((t) => t.stats.armorPierce >= 0.3) < 0.5) {
      const r = buyUp(fighters.find((t) => t.type === 'rifle' && t.tiers[0] < 2), 0);
      if (r !== null) return r;
      return build('marksman', 0);
    }
    // Enemies that hit or stun towers: keep a healing Relay near the guns.
    if (attackers >= 3 && fighters.length >= 5) {
      const relays = w.towers.filter((t) => t.type === 'relay');
      const healed = fighters.filter((f) => relays.some((r) => (r.x - f.x) ** 2 + (r.y - f.y) ** 2 <= r.stats.auraRadius ** 2)).length / fighters.length;
      if (healed < 0.4 && relays.length < 3) return build('relay', 1);
    }
    if (boss) {
      const r = buyUp(fighters.find((t) => t.type === 'marksman' && t.tiers[0] < (bigBoss ? 4 : 2)), 0);
      if (r !== null) return r;
      if (bigBoss && !fighters.some((t) => t.type === 'marksman')) return build('marksman', 0);
    }
    return true;
  };
  const spend = () => {
    if (smart) for (let guard = 0; guard < 10; guard++) { const before = w.economy.gold; if (!counters()) return; if (w.economy.gold === before) break; }
    for (let guard = 0; guard < 50; guard++) {
      const [type, path] = parse(plan[next % plan.length]);
      const cost = TOWERS[type].cost;
      let up: { t: Tower; p: 0 | 1; c: number } | undefined;
      // Otherwise buy the cheapest available upgrade.
      if (upgrade) for (const t of w.towers) { const n = nextUp(t); if (n && (!up || n[1] < up.c)) up = { t, p: n[0], c: n[1] }; }
      const wantBuild = w.towers.length < maxTowers && (w.towers.length < 4 + w.wave / 2 || !up);
      if (wantBuild) {
        const lim = TOWERS[type].limit;
        if (lim !== undefined && w.countOwned(type) >= lim) { next++; continue; } // at the build limit: skip to the next plan item
        if (w.economy.gold < cost) break;
        const tile = bestTile(w, 140);
        const t = tile ? w.placeTower(type, tile[0], tile[1]) : null;
        if (t) { pref.set(t, path); next++; continue; }
        break;
      }
      if (up && w.economy.gold >= up.c) { w.upgradeTower(up.t, up.p); continue; }
      break;
    }
  };
  const leaks: Record<string, number> = {};
  const lifeLog: number[] = [];
  for (let frame = 0; frame < 60 * 60 * 45 && w.status === 'playing'; frame++) {
    if (frame % 30 === 0) spend();
    if (abilities && frame % 30 === 15 && w.enemies.length > 0) w.useAllAbilities();
    // A passive bot only presses Start for wave 1 and lets the wave timer do the rest.
    if (w.enemies.length === 0 && w.canStartWave() && (!passive || w.wave === 0)) w.startNextWave();
    w.update(1 / 60);
    for (const ev of w.drainEvents()) { if (ev.type === 'leak') leaks[ev.def.id] = (leaks[ev.def.id] ?? 0) + 1; if (ev.type === 'waveCleared') lifeLog[ev.wave - 1] = w.economy.lives; }
  }
  return {
    status: w.status, wave: w.wave, earned: w.economy.totalEarned, time: Math.round(w.time), lives: w.economy.lives, towers: w.towers.length, lost: w.towersLost, leaks,
    by: Object.fromEntries(Object.entries(w.towerDamageBy).map(([k, v]) => [k, Math.round(v)])),
    tiers: w.towers.map((t) => `${t.type}${t.tiers.join('')}`), lifeLog,
  };
}

/** Hand-written mixed builds a sensible player might use (path letter after the colon). */
export const PLANS: Record<string, PlanItem[]> = {
  mixed: ['rifle', 'rifle:b', 'mortar', 'marksman', 'gatling:b', 'cryo', 'tesla', 'flak', 'mortar:b', 'relay:b', 'marksman', 'tesla:b', 'breacher:b', 'mortar', 'flak:b'],
  artillery: ['rifle:a', 'rifle:b', 'mortar', 'marksman', 'flak', 'rifle:a', 'mortar:b', 'tesla', 'gatling:b', 'relay:b', 'marksman', 'cryo:b', 'mortar', 'tesla:b', 'breacher:b', 'flak:b', 'marksman:b', 'railgun'],
  riflemen: ['rifle:b', 'rifle:a', 'mortar', 'rifle:a', 'marksman', 'tesla', 'flak', 'mortar', 'relay:b', 'gatling', 'marksman', 'mortar:b', 'tesla', 'cryo', 'railgun:b', 'flak'],
};
