export type TowerId = 'rifle' | 'gatling' | 'breacher' | 'mortar' | 'marksman' | 'cryo' | 'tesla' | 'relay' | 'railgun';
export type TowerKind = 'projectile' | 'chain' | 'hitscan' | 'pellets' | 'support' | 'rail';

export interface SupportBuff {
  /** +fraction damage to towers in range (0.2 = +20%). Buffs from several relays don't stack; the best applies. */
  damage: number;
  /** +fraction fire rate. */
  rate: number;
  /** Lets towers in range target stealth enemies. */
  detect: boolean;
  /** HP per second restored to other towers in range. */
  repair: number;
}

export interface TowerLevel {
  /** Cash to reach this level (level 0 = purchase price). */
  cost: number;
  /** Tower health at this level. Upgrading adds the difference to current HP. */
  hp: number;
  damage: number;
  range: number;
  /** Shots per second (at full spin for spin-up towers). */
  fireRate: number;
  splash?: number;
  slow?: number; // speed multiplier applied to enemies (0.5 = half speed)
  slowDuration?: number;
  chains?: number;
  chainRange?: number;
  chainFalloff?: number;
  critChance?: number;
  critMultiplier?: number;
  /** Shotgun: pellets per blast and cone width in radians. */
  pellets?: number;
  spread?: number;
  /** Minigun: seconds to reach full fire rate, and the starting fraction. */
  spinUp?: number;
  spinMin?: number;
  /** Railgun: width of the piercing line. */
  lineWidth?: number;
  /** This level can see stealth enemies. */
  detect?: boolean;
  buff?: SupportBuff;
}

export interface TowerDef {
  id: TowerId;
  name: string;
  role: string;
  description: string;
  kind: TowerKind;
  color: number;
  accent: number;
  projectileSpeed?: number;
  /** Ignores enemy armor. */
  pierceArmor?: boolean;
  /** Can see stealth enemies at every level. */
  detection?: boolean;
  defaultTargeting: 'first' | 'last' | 'strong' | 'close';
  levels: TowerLevel[];
}

export const TOWERS: Record<TowerId, TowerDef> = {
  rifle: {
    id: 'rifle', name: 'Rifle Post', role: 'Cheap all-rounder', description: 'Affordable rifle team. Solid early-game damage.',
    kind: 'projectile', color: 0x8fa05a, accent: 0xe8e2b0, projectileSpeed: 900, defaultTargeting: 'first',
    levels: [
      { cost: 60, hp: 100, damage: 10, range: 135, fireRate: 2.0 },
      { cost: 55, hp: 130, damage: 15, range: 145, fireRate: 2.4 },
      { cost: 115, hp: 170, damage: 24, range: 155, fireRate: 2.8 },
    ],
  },
  gatling: {
    id: 'gatling', name: 'Gatling Nest', role: 'Sustained fire', description: 'Spins up to a huge fire rate. Weak against armor.',
    kind: 'projectile', color: 0x6f7a86, accent: 0xffd27a, projectileSpeed: 1000, defaultTargeting: 'first',
    levels: [
      { cost: 170, hp: 160, damage: 5, range: 125, fireRate: 10, spinUp: 2.5, spinMin: 0.3 },
      { cost: 140, hp: 200, damage: 7, range: 130, fireRate: 12, spinUp: 2.2, spinMin: 0.3 },
      { cost: 260, hp: 260, damage: 10, range: 140, fireRate: 14, spinUp: 2, spinMin: 0.35 },
    ],
  },
  breacher: {
    id: 'breacher', name: 'Breacher', role: 'Close-range spread', description: 'Shotgun blasts hit everything in a short cone. Tough.',
    kind: 'pellets', color: 0xa0704a, accent: 0xffc98a, defaultTargeting: 'close',
    levels: [
      { cost: 110, hp: 180, damage: 9, range: 95, fireRate: 1.1, pellets: 5, spread: 0.7 },
      { cost: 90, hp: 230, damage: 13, range: 102, fireRate: 1.2, pellets: 6, spread: 0.75 },
      { cost: 170, hp: 300, damage: 19, range: 112, fireRate: 1.3, pellets: 7, spread: 0.8 },
    ],
  },
  mortar: {
    id: 'mortar', name: 'Mortar Pit', role: 'Splash damage', description: 'Lobbed shells burst and hit groups.',
    kind: 'projectile', color: 0x5d6b45, accent: 0xff9a4d, projectileSpeed: 360, defaultTargeting: 'first',
    levels: [
      { cost: 100, hp: 120, damage: 26, range: 150, fireRate: 0.8, splash: 55 },
      { cost: 80, hp: 150, damage: 44, range: 160, fireRate: 0.9, splash: 65 },
      { cost: 155, hp: 190, damage: 74, range: 175, fireRate: 1.0, splash: 78 },
    ],
  },
  marksman: {
    id: 'marksman', name: 'Marksman Nest', role: 'Sniper, sees stealth', description: 'Huge range, ignores armor and spots stealth units.',
    kind: 'hitscan', color: 0x4f6b4a, accent: 0xd6ffd9, pierceArmor: true, detection: true, defaultTargeting: 'strong',
    levels: [
      { cost: 120, hp: 80, damage: 65, range: 280, fireRate: 0.45 },
      { cost: 95, hp: 100, damage: 115, range: 310, fireRate: 0.5 },
      { cost: 165, hp: 130, damage: 190, range: 345, fireRate: 0.55, critChance: 0.2, critMultiplier: 2 },
    ],
  },
  cryo: {
    id: 'cryo', name: 'Cryo Emitter', role: 'Slows enemies', description: 'Freezing rounds slow enemies down.',
    kind: 'projectile', color: 0x6fd8ff, accent: 0xd8f6ff, projectileSpeed: 520, defaultTargeting: 'first',
    levels: [
      { cost: 80, hp: 110, damage: 4, range: 125, fireRate: 1.2, slow: 0.55, slowDuration: 1.6 },
      { cost: 65, hp: 140, damage: 7, range: 135, fireRate: 1.3, slow: 0.48, slowDuration: 2.0, splash: 45 },
      { cost: 115, hp: 180, damage: 12, range: 150, fireRate: 1.4, slow: 0.38, slowDuration: 2.6, splash: 65 },
    ],
  },
  tesla: {
    id: 'tesla', name: 'Tesla Coil', role: 'Chain lightning', description: 'Arcs jump between nearby enemies.',
    kind: 'chain', color: 0x8c7bff, accent: 0xeadcff, defaultTargeting: 'first',
    levels: [
      { cost: 130, hp: 130, damage: 17, range: 130, fireRate: 0.9, chains: 3, chainRange: 95, chainFalloff: 0.78 },
      { cost: 105, hp: 160, damage: 27, range: 140, fireRate: 1.0, chains: 4, chainRange: 100, chainFalloff: 0.8 },
      { cost: 175, hp: 200, damage: 42, range: 150, fireRate: 1.15, chains: 6, chainRange: 110, chainFalloff: 0.82 },
    ],
  },
  relay: {
    id: 'relay', name: 'Command Relay', role: 'Support', description: 'Buffs and repairs nearby towers. Level 2 spots stealth. No attack.',
    kind: 'support', color: 0x4a7fb5, accent: 0xbfe0ff, defaultTargeting: 'first',
    levels: [
      { cost: 150, hp: 150, damage: 0, range: 130, fireRate: 1, buff: { damage: 0.15, rate: 0, detect: false, repair: 2 } },
      { cost: 125, hp: 190, damage: 0, range: 140, fireRate: 1, buff: { damage: 0.2, rate: 0.1, detect: true, repair: 4 } },
      { cost: 220, hp: 240, damage: 0, range: 155, fireRate: 1, buff: { damage: 0.3, rate: 0.15, detect: true, repair: 7 } },
    ],
  },
  railgun: {
    id: 'railgun', name: 'Railgun', role: 'Heavy, pierces lines', description: 'Expensive. Slugs pierce every enemy in a line and ignore armor.',
    kind: 'rail', color: 0x3d4a5c, accent: 0x7fe7ff, pierceArmor: true, defaultTargeting: 'strong',
    levels: [
      { cost: 400, hp: 260, damage: 260, range: 270, fireRate: 0.33, lineWidth: 18 },
      { cost: 300, hp: 320, damage: 420, range: 285, fireRate: 0.38, lineWidth: 20 },
      { cost: 500, hp: 400, damage: 650, range: 300, fireRate: 0.42, lineWidth: 24, detect: true },
    ],
  },
};

export const TOWER_ORDER: TowerId[] = ['rifle', 'gatling', 'breacher', 'mortar', 'marksman', 'cryo', 'tesla', 'relay', 'railgun'];
