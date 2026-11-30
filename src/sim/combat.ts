import { COMBAT } from '../config/game';
import type { Enemy, TargetMode } from './types';

/** Damage after flat armor reduction; never below minDamageFraction of the raw hit. */
export function mitigate(raw: number, armor: number, pierce = false): number {
  if (pierce || armor <= 0) return raw;
  return Math.max(raw * COMBAT.minDamageFraction, raw - armor);
}

/** Effective speed multiplier from a slow, accounting for resistance. */
export function slowFactor(slow: number, resist = 0): number {
  return 1 - (1 - slow) * (1 - resist);
}

/** Picks the best target in range (stealth enemies only if `detects`) according to the mode. Returns null if none. */
export function pickTarget(enemies: readonly Enemy[], x: number, y: number, range: number, mode: TargetMode, detects = true): Enemy | null {
  const r2 = range * range;
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive || (e.def.stealth && !detects)) continue;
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
