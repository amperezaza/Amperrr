/** Global layout and balance constants. All tunable numbers live in src/config. */
export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const TILE = 60;
export const COLS = 16;
export const ROWS = 12;
export const MAP_WIDTH = COLS * TILE; // 960
export const PANEL_X = MAP_WIDTH;
export const PANEL_WIDTH = GAME_WIDTH - MAP_WIDTH; // 320

export const ECONOMY = {
  startGold: 300,
  startLives: 20,
  /** Fraction of total invested gold returned when selling. */
  sellRefund: 0.7,
  /** Multiplier on every enemy bounty. */
  rewardMul: 1.3,
  /** Towers placed since the last wave started are refunded in full (misclick protection). */
  fullRefundBeforeWave: true,
  waveBonusBase: 20,
  waveBonusPerWave: 4,
  /** Bonus for calling the next wave while enemies are still on the field. */
  earlyCallBonusBase: 10,
  earlyCallBonusPerWave: 2,
};

export const COMBAT = {
  /** Armor can never reduce a hit below this fraction of its raw damage. */
  minDamageFraction: 0.25,
  /** Seconds between target re-acquisition checks for idle towers. */
  retargetInterval: 0.1,
};

export const GAME_SPEEDS = [1, 2, 3] as const;

/** Enemy health multiplier for a 1-based wave number. */
export function waveHpScale(wave: number): number {
  const w = wave - 1;
  return 1 + 0.1 * w + 0.012 * w * w;
}

export type DifficultyId = 'recruit' | 'regular' | 'veteran';
export interface Difficulty { id: DifficultyId; name: string; blurb: string; enemyHp: number; enemyDamage: number; startCash: number; lives: number }

/** Difficulty modes. Each map remembers its best stars per difficulty. */
export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  recruit: { id: 'recruit', name: 'Recruit', blurb: 'Weaker enemies, more cash and lives.', enemyHp: 0.8, enemyDamage: 0.7, startCash: 1.25, lives: 30 },
  regular: { id: 'regular', name: 'Regular', blurb: 'The intended challenge.', enemyHp: 1, enemyDamage: 1, startCash: 1, lives: 20 },
  veteran: { id: 'veteran', name: 'Veteran', blurb: 'Tougher enemies that hit towers harder. 10 lives.', enemyHp: 1.25, enemyDamage: 1.35, startCash: 0.9, lives: 10 },
};
export const DIFFICULTY_ORDER: DifficultyId[] = ['recruit', 'regular', 'veteran'];

export const TOWER_COMBAT = {
  /** Global multiplier on every tower's HP from towers.ts. */
  towerHpMul: 1.4,
  /** Global multiplier on all enemy damage to towers. */
  enemyDamageMul: 0.7,
  /** Enemy attack damage multiplier for a 1-based wave number (bosses excluded). */
  waveDamageScale: (wave: number) => 1 + 0.03 * (wave - 1),
  /** Cash per HP point repaired, as a fraction of the tower's invested cash per max HP. */
  repairCostFactor: 0.35,
  /** Seconds a tower flashes after being hit (render only). */
  hitFlash: 0.12,
};
