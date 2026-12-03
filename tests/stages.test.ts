import { it } from 'vitest';
import type { DifficultyId } from '../src/config/game';
import { MAPS, type MapDef } from '../src/config/maps';
import { TOWERS, TOWER_ORDER, type TowerId } from '../src/config/towers';
import type { Enemy, Tower } from '../src/sim/types';
import { World } from '../src/sim/World';
import { bestTile } from './bot';

/**
 * Stage check: which towers fit the early, mid or late part of a match.
 * Run: STAGES=1 npx vitest run tests/stages.test.ts --reporter=verbose
 *
 * For each stage the match jumps to that stage's waves with the cash a good player would have by then
 * (cash from a perfect run up to the stage's middle wave, times 0.8). 35% of that cash goes to a Rifle
 * backbone (one Recon Rifle for stealth), the rest to copies and upgrades of the tower under test.
 * Lives are unlimited, so the score is the share of enemy HP that was killed instead of leaking.
 * "Gain" is how much the tower adds over spending the same cash on more Rifles.
 */
interface Internals { applyDamage(e: Enemy, d: number, t: Tower | null): void }
const SUPPORT: TowerId[] = ['relay', 'depot', 'hospital', 'aegisgen'];
export const STAGES = { early: [1, 8], mid: [9, 16], late: [17, 25] } as const;

/** Cash a perfect player has earned when wave `n` starts (everything killed). */
export function cashAt(map: MapDef, diff: DifficultyId, n: number): number {
  const w = new World(map, { difficulty: diff });
  const k = w as unknown as Internals;
  const start = w.economy.gold;
  for (let f = 0; f < 60 * 60 * 40 && w.wave < n; f++) {
    if (w.enemies.length === 0 && w.canStartWave()) w.startNextWave();
    w.update(1 / 60);
    for (const e of w.enemies.slice()) if (e.alive && e.dist > 40) k.applyDamage(e, 1e9, null);
    w.drainEvents();
  }
  return start + w.economy.totalEarned;
}

function spendOn(w: World, type: TowerId, path: 0 | 1, budget: number): void {
  const def = TOWERS[type];
  const own = () => w.towers.filter((t) => t.type === type);
  const startGold = w.economy.gold;
  w.economy.gold = budget;
  const order: (0 | 1)[] = path === 0 ? [0, 0, 1, 1, 0, 0] : [1, 1, 0, 0, 1, 1];
  for (let guard = 0; guard < 200; guard++) {
    let up: { t: Tower; p: 0 | 1; c: number } | null = null;
    for (const t of own()) {
      const done = t.tiers[0] + t.tiers[1];
      if (done >= order.length) continue;
      const p = order[done], c = w.upgradeCost(t, p);
      if (c !== null && (!up || c < up.c)) up = { t, p, c };
    }
    const canPlace = (def.limit === undefined || own().length < def.limit) && own().length < 8;
    // Build a new copy when it is cheaper than the next upgrade (or none is left), otherwise upgrade.
    if (canPlace && (!up || def.cost <= up.c * 0.9) && w.economy.gold >= def.cost) {
      const tile = bestTile(w, Math.min(160, def.base.range ?? 140));
      if (tile && w.placeTower(type, tile[0], tile[1])) continue;
    }
    if (up && w.economy.gold >= up.c) { w.upgradeTower(up.t, up.p); continue; }
    break;
  }
  w.economy.gold = startGold;
}

/** Share of enemy HP killed in waves [a, b] (lives unlimited). */
export function stageScore(map: MapDef, diff: DifficultyId, a: number, b: number, budget: number, type: TowerId | null, path: 0 | 1, abilities = true): number {
  const w = new World(map, { difficulty: diff });
  (w as unknown as { waves: { started: number } }).waves.started = a - 1;
  w.economy.gold = 0;
  for (const wl of w.wallets) wl.lives = 1e9;
  const back = type ? budget * 0.35 : budget;
  // Backbone: Rifles, the first on Recon (stealth), the rest on AP Rounds.
  w.economy.gold = 0;
  spendOn(w, 'rifle', 1, Math.min(back, 260));
  spendOn(w, 'rifle', 0, back - Math.min(back, 260));
  if (type) spendOn(w, type, path, budget - back);
  let spawned = 0, leaked = 0;
  const seen = new Set<number>();
  let since = 0;
  for (let f = 0; f < 60 * 60 * 25; f++) {
    if (w.wave < b && (w.enemies.length === 0 || since > 45) && w.canStartWave()) { w.startNextWave(); since = 0; }
    if (w.wave >= b && w.enemies.length === 0 && w.waves.active.length === 0) break;
    if (abilities && f % 30 === 15 && w.enemies.length > 0) w.useAllAbilities();
    w.update(1 / 60);
    since += 1 / 60;
    for (const e of w.enemies) if (!seen.has(e.id) && e.alive) { seen.add(e.id); spawned += e.maxHp; }
    for (const ev of w.drainEvents()) if (ev.type === 'leak') leaked += ev.enemy.maxHp;
    if (w.status !== 'playing') break;
  }
  return spawned > 0 ? 1 - leaked / spawned : 1;
}

it.skipIf(!process.env.STAGES)('which towers fit early, mid and late game', () => {
  const diffs: DifficultyId[] = (process.env.STAGE_DIFFS?.split(',') as DifficultyId[]) ?? ['regular', 'veteran'];
  const only = process.env.STAGE_TOWERS?.split(',') as TowerId[] | undefined;
  const maps = MAPS.slice(0, Number(process.env.STAGE_MAPS ?? 2));
  for (const diff of diffs) {
    const budgets = Object.fromEntries(Object.entries(STAGES).map(([k, [a, b]]) => [k, maps.map((m) => cashAt(m, diff, Math.round((a + b) / 2)) * 0.8)])) as Record<string, number[]>;
    console.log(diff, 'budgets', JSON.stringify(Object.fromEntries(Object.entries(budgets).map(([k, v]) => [k, v.map(Math.round)]))));
    const base = Object.fromEntries(Object.entries(STAGES).map(([k, [a, b]]) => [k, maps.reduce((s, m, i) => s + stageScore(m, diff, a, b, budgets[k][i], null, 0), 0) / maps.length]));
    console.log(diff, 'rifles only', JSON.stringify(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, (v * 100).toFixed(1)]))));
    const rows: string[] = [];
    for (const id of only ?? TOWER_ORDER) {
      if (id === 'rifle' || SUPPORT.includes(id)) continue;
      const cells: string[] = [];
      for (const [k, [a, b]] of Object.entries(STAGES)) {
        let best = -1, bp = 'a';
        for (const p of [0, 1] as const) {
          const s = maps.reduce((acc, m, i) => acc + stageScore(m, diff, a, b, budgets[k][i], id, p), 0) / maps.length;
          if (s > best) { best = s; bp = p ? 'b' : 'a'; }
        }
        cells.push(`${k} ${(best * 100).toFixed(1)} (${((best - base[k]) * 100 >= 0 ? '+' : '')}${((best - base[k]) * 100).toFixed(1)} ${bp})`);
      }
      rows.push(`${id.padEnd(9)} ${cells.join(' | ')}`);
    }
    console.log(`${diff}\n${rows.join('\n')}`);
  }
}, 3600000);
