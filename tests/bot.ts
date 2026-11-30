import { COLS, ROWS } from '../src/config/game';
import type { MapDef } from '../src/config/maps';
import { TOWERS, type TowerId } from '../src/config/towers';
import { World } from '../src/sim/World';
import type { DifficultyId } from '../src/config/game';

/** Picks the free tile that covers the most path not already covered by other towers. */
function bestTile(w: World, range: number): [number, number] | null {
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

export interface BotResult { status: string; wave: number; lives: number; towers: number; lost: number; leaks: Record<string, number>; by: Record<string, number> }

export function playBot(map: MapDef, plan: TowerId[], upgrade: boolean, maxTowers = 30, difficulty: DifficultyId = 'regular'): BotResult {
  const w = new World(map, { difficulty });
  let next = 0;
  const spend = () => {
    // Repair badly damaged towers first.
    if (upgrade) for (const t of w.towers) if (t.hp < t.maxHp * 0.5 && w.repairCost(t) <= w.economy.gold) w.repairTower(t);
    for (let guard = 0; guard < 50; guard++) {
      const type = plan[next % plan.length];
      const cost = TOWERS[type].levels[0].cost;
      // Grow the defence with the wave count, otherwise upgrade the cheapest tower.
      const up = upgrade ? w.towers.filter((t) => w.upgradeCost(t) !== null).sort((a, b) => w.upgradeCost(a)! - w.upgradeCost(b)!)[0] : undefined;
      const wantBuild = w.towers.length < maxTowers && (w.towers.length < 4 + w.wave / 2 || !up);
      if (wantBuild) {
        if (w.economy.gold < cost) break;
        const tile = bestTile(w, 140);
        if (tile && w.placeTower(type, tile[0], tile[1])) { next++; continue; }
        break;
      }
      if (up && w.economy.gold >= w.upgradeCost(up)!) { w.upgradeTower(up); continue; }
      break;
    }
  };
  const leaks: Record<string, number> = {};
  for (let frame = 0; frame < 60 * 60 * 40 && w.status === 'playing'; frame++) {
    if (frame % 30 === 0) spend();
    if (w.enemies.length === 0 && w.canStartWave()) w.startNextWave();
    w.update(1 / 60);
    for (const ev of w.drainEvents()) if (ev.type === 'leak') leaks[ev.def.id] = (leaks[ev.def.id] ?? 0) + 1;
  }
  return { status: w.status, wave: w.wave, lives: w.economy.lives, towers: w.towers.length, lost: w.towersLost, leaks, by: Object.fromEntries(Object.entries(w.towerDamageBy).map(([k, v]) => [k, Math.round(v)])) };
}
