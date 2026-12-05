/** Global layout and balance constants. All tunable numbers live in src/config. */
import { CANVAS_WIDTH, DESIGN_HEIGHT, DESIGN_WIDTH } from './screen';

/** Design size: every scene is laid out for 1280 x 720 (see screen.ts for phones). */
export const GAME_WIDTH = DESIGN_WIDTH;
export const GAME_HEIGHT = DESIGN_HEIGHT;
export const TILE = 60;
export const COLS = 16;
export const ROWS = 12;
export const MAP_WIDTH = COLS * TILE; // 960
export const PANEL_X = MAP_WIDTH;
export const PANEL_WIDTH = GAME_WIDTH - MAP_WIDTH; // 320
/** Panel width on the actual canvas (wider on wide phones). */
export const PANEL_CANVAS_WIDTH = CANVAS_WIDTH - MAP_WIDTH;

export const ECONOMY = {
  startGold: 250,
  startLives: 20,
  /** Fraction of total invested gold returned when selling. */
  sellRefund: 0.7,
  /** Multiplier on every enemy bounty. */
  rewardMul: 1.6,
  /** Towers placed since the last wave started are refunded in full (misclick protection). */
  fullRefundBeforeWave: true,
  waveBonusBase: 60,
  waveBonusPerWave: 12,
  /** Bonus for calling the next wave while enemies are still on the field. */
  earlyCallBonusBase: 10,
  earlyCallBonusPerWave: 2,
};

/** Online co-op: each player gets this share of starting cash and of every bounty and bonus. */
export const COOP = {
  cashShare: 0.6,
  /** Enemy health multiplier with two commanders. */
  enemyHp: 1.15,
};

export const COMBAT = {
  /** Armor blocks a share of every hit, never more than this. */
  maxArmor: 0.8,
  /** Seconds between target re-acquisition checks for idle towers. */
  retargetInterval: 0.1,
};

/** Wave modifiers on single enemies (see EnemyMod). */
export const MODS = { armored: 0.25, shield: 0.6, eliteHp: 1.8, eliteArmor: 0.1, eliteReward: 2 };

export const GAME_SPEEDS = [1, 2, 3] as const;

/** Enemy health multiplier for a 1-based wave number. */
export function waveHpScale(wave: number): number {
  const w = wave - 1;
  return 1 + 0.08 * w + 0.008 * w * w;
}

/** Internal ids kept from older saves: recruit = Easy, regular = Medium, veteran = Hard. */
export type DifficultyId = 'recruit' | 'regular' | 'veteran' | 'hardcore' | 'endless' | 'nightmare';
export interface Difficulty {
  id: DifficultyId; name: string; blurb: string; enemyHp: number; enemyDamage: number; startCash: number; lives: number;
  /** false: towers can't be damaged or destroyed (stuns still happen). */
  towerDamage: boolean;
  /** How many waves this mode lasts (Veteran adds five extra waves after the Juggernaut). */
  waves: number;
  /** Multiplier on enemy counts per group, and on bounties. */
  countMul: number;
  rewardMul: number;
  /** Adds each wave's extra "elite" groups (tougher compositions, not just more HP). */
  elite: boolean;
  /** Wave timer: base seconds from a wave's start until the next wave comes by itself (big and boss waves get more). */
  waveTimer: number;
  /** Multiplier on boss skill cooldowns (higher = rarer skills). */
  bossSkillCd: number;
  /** Rank needed to play it (1 = always open). */
  rank: number;
  /** Never ends: after the campaign, waves keep coming and get harder. */
  endless?: boolean;
  /** Button colour on the mode pickers. */
  color: number;
}

/** Difficulty modes. Each map remembers its best stars per difficulty. */
export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  recruit: { id: 'recruit', name: 'Easy', rank: 1, color: 0x3c7a4a, blurb: '20 waves. Smaller waves, more cash and lives. Towers can’t be destroyed.', towerDamage: false, waves: 20, enemyHp: 0.85, enemyDamage: 0.7, startCash: 1.3, lives: 30, countMul: 0.85, rewardMul: 1.15, elite: false, waveTimer: 60, bossSkillCd: 1.4 },
  regular: { id: 'regular', name: 'Medium', rank: 1, color: 0x3d4a78, blurb: '25 waves. The intended challenge. Plan your counters.', towerDamage: true, waves: 25, enemyHp: 1, enemyDamage: 1, startCash: 1, lives: 20, countMul: 1, rewardMul: 1, elite: false, waveTimer: 50, bossSkillCd: 1.2 },
  veteran: { id: 'veteran', name: 'Hard', rank: 5, color: 0x7a3c46, blurb: '30 waves with elite squads, harder hits, less cash and 10 lives.', towerDamage: true, waves: 30, enemyHp: 1.05, enemyDamage: 1.25, startCash: 0.9, lives: 10, countMul: 1, rewardMul: 0.95, elite: true, waveTimer: 45, bossSkillCd: 1 },
  hardcore: { id: 'hardcore', name: 'Hardcore', rank: 10, color: 0x5a1f2a, blurb: '30 waves, elite squads, 8 lives, tougher enemies and less cash. No mercy.', towerDamage: true, waves: 30, enemyHp: 1.2, enemyDamage: 1.4, startCash: 0.9, lives: 8, countMul: 1.05, rewardMul: 0.9, elite: true, waveTimer: 40, bossSkillCd: 0.85 },
  nightmare: { id: 'nightmare', name: 'Nightmare', rank: 15, color: 0x3a1a4a, blurb: '30 waves of unique enemies, four mini-bosses and three bosses: the Iron Tyrant and the Hollow Sovereign. 10 lives. The only mode that pays Gems.', towerDamage: true, waves: 30, enemyHp: 1.15, enemyDamage: 1.4, startCash: 1, lives: 10, countMul: 1, rewardMul: 0.95, elite: false, waveTimer: 45, bossSkillCd: 0.9 },
  endless: { id: 'endless', name: 'Endless', rank: 8, color: 0x2f5f7f, endless: true, blurb: 'Hard rules, but it never ends: after wave 30 the waves keep coming and grow stronger. How far can you get?', towerDamage: true, waves: 30, enemyHp: 1.05, enemyDamage: 1.25, startCash: 0.9, lives: 10, countMul: 1, rewardMul: 0.95, elite: true, waveTimer: 45, bossSkillCd: 1 },
};
export const DIFFICULTY_ORDER: DifficultyId[] = ['recruit', 'regular', 'veteran', 'hardcore', 'endless', 'nightmare'];
/** The campaign difficulties (the extra modes come after them). */
export const CAMPAIGN_MODES: DifficultyId[] = ['recruit', 'regular', 'veteran', 'hardcore'];

export const TOWER_COMBAT = {
  /** Global multiplier on all tower and unit damage (lower = tougher matches). */
  damageMul: 0.85,
  /** Global multiplier on every tower's HP from towers.ts. */
  towerHpMul: 1.4,
  /** Each upgrade tier adds this fraction of base HP. */
  /** Seconds after a stun ends during which enemy attacks can't stun the tower again. */
  stunGuard: 3,
  hpPerTier: 0.15,
  /** Global multiplier on all enemy damage to towers. */
  enemyDamageMul: 0.7,
  /** Enemy attack damage multiplier for a 1-based wave number (bosses excluded). */
  waveDamageScale: (wave: number) => 1 + 0.03 * (wave - 1),
  /** Seconds a tower flashes after being hit (render only). */
  hitFlash: 0.12,
};
