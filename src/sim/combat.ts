import { COMBAT } from '../config/game';
import type { Enemy, TargetMode } from './types';

/** Damage after armor: armor is a share of each hit blocked (0.4 = 40%), capped at COMBAT.maxArmor. */
export function mitigate(raw: number, armor: number, pierce = false): number {
  if (pierce || armor <= 0) return raw;
  return raw * (1 - Math.min(COMBAT.maxArmor, armor));
}

/** Effective speed multiplier from a slow, accounting for resistance. */
export function slowFactor(slow: number, resist = 0): number {
  return 1 - (1 - slow) * (1 - resist);
}

/** What a tower is able to shoot at. */
export interface TargetFilter { detects: boolean; air: boolean; ground: boolean; exclude?: ReadonlySet<Enemy> }
const ANY: TargetFilter = { detects: true, air: true, ground: true };

export function canTarget(e: Enemy, f: TargetFilter): boolean {
  if (!e.alive || ((e.hidden || e.cloak > 0) && !f.detects)) return false;
  if (e.def.flying ? !f.air : !f.ground) return false;
  return !f.exclude?.has(e);
}

/** Picks the best target in range that the filter allows, according to the mode. Returns null if none. */
export function pickTarget(enemies: readonly Enemy[], x: number, y: number, range: number, mode: TargetMode, filter: TargetFilter | boolean = ANY): Enemy | null {
  const f = typeof filter === 'boolean' ? { ...ANY, detects: filter } : filter;
  const r2 = range * range;
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!canTarget(e, f)) continue;
    const dx = e.x - x, dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) continue;
    let score: number;
    switch (mode) {
      case 'first': score = e.dist; break;
      case 'last': score = -e.dist; break;
      case 'strong': score = e.hp * 1e4 + e.dist; break;
      case 'close': score = -d2; break;
    }
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

export function inRange(e: Enemy, x: number, y: number, range: number): boolean {
  const dx = e.x - x, dy = e.y - y;
  return dx * dx + dy * dy <= range * range;
}
