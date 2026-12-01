import type { DamageType } from './towers';

export type EnemyId =
  | 'trooper' | 'raider' | 'bulwark' | 'brute' | 'drone' | 'ghost' | 'medic' | 'carrier'
  | 'sapper' | 'rocketeer' | 'grenadier' | 'kamikaze' | 'shock' | 'gunship' | 'aegis' | 'walker' | 'warlord' | 'juggernaut';
export type EnemyShape =
  | 'soldier' | 'bike' | 'apc' | 'brute' | 'drone' | 'ghost' | 'medic' | 'carrier'
  | 'sapper' | 'rocketeer' | 'grenadier' | 'kamikaze' | 'shock' | 'gunship' | 'aegis' | 'walker' | 'warlord' | 'juggernaut';

/** How an enemy hurts towers. Enemies without `attack` just follow the road. */
export interface EnemyAttack {
  /** melee: hits the tower directly; ranged: fires a shot; area: lobbed shell hurting all towers in a radius;
   *  suicide: dives at a tower and explodes, destroying itself. */
  style: 'melee' | 'ranged' | 'area' | 'suicide';
  /** Flat damage per hit (0 for pure stunners). */
  damage: number;
  /** Extra damage as a share of the tower's max HP (boss hits), so big towers can't just shrug them off. */
  pct?: number;
  /** Seconds the hit tower is stunned (can't fire). */
  stun?: number;
  range: number;
  /** Attacks per second. */
  rate: number;
  radius?: number;
  projectileSpeed?: number;
  /** Which tower to pick: nearest, highest-value (invested cash), or a support tower first. */
  target: 'nearest' | 'valuable' | 'support';
}

export type EnemySpecial =
  | { type: 'barrage'; interval: number; count: number; damage: number; radius: number; range: number }
  | { type: 'emp'; interval: number; radius: number; stun: number; damage: number };

export type BossSkillId = 'smoke' | 'sappers' | 'warcry' | 'charge' | 'lockdown' | 'barrier';

/** A boss skill: it winds up for `windup` seconds (shown as a warning ring), then fires.
 *  Stunning the boss during the wind-up cancels the skill. Phase 2 skills unlock at the enrage threshold. */
export interface BossSkill {
  id: BossSkillId;
  name: string;
  /** Seconds between uses. */
  interval: number;
  windup: number;
  radius: number;
  /** Effect length in seconds (cloak, haste, jam). */
  duration: number;
  /** Skill strength: speed multiplier, seconds of ability lockout, shield share of max HP, units summoned. */
  power: number;
  phase?: 2;
  /** Share of max HP healed (War Cry). */
  heal?: number;
  /** One line for the wave preview / help. */
  desc: string;
}

/**
 * Per-spawn modifiers a wave can put on any enemy, for trait mixes:
 * hidden (needs detection), armored (+25% armor), shielded (shield worth 60% of HP),
 * elite (x1.8 HP, +10% armor, double bounty, gold marker).
 */
export type EnemyMod = 'hidden' | 'armored' | 'shielded' | 'elite';
export const MOD_LABEL: Record<EnemyMod, string> = { hidden: 'Hidden', armored: 'Armored', shielded: 'Shielded', elite: 'Elite' };

export interface EnemyDef {
  id: EnemyId;
  name: string;
  hp: number;
  speed: number;
  armor: number;
  reward: number;
  leakDamage: number;
  radius: number;
  color: number;
  shape: EnemyShape;
  boss?: boolean;
  miniBoss?: boolean;
  /** Only towers with detection (or near a level 2+ Command Relay) can target it. */
  stealth?: boolean;
  slowResist?: number;
  /** Flying: only towers that hit air can target it; ignores knockback. */
  flying?: boolean;
  /** Fraction of damage of each type ignored (0.5 = half damage). */
  resist?: Partial<Record<DamageType, number>>;
  heal?: { interval: number; radius: number; fraction: number };
  /** Energy shield that must break before health takes damage. It ignores armor; energy damage hits it twice as hard. */
  shield?: number;
  /** Below this share of health the enemy enrages: faster, harder hitting, summons more often. */
  enrage?: { at: number; speed: number; damage: number };
  split?: { into: EnemyId; count: number };
  summon?: { interval: number; into: EnemyId; count: number };
  attack?: EnemyAttack;
  special?: EnemySpecial;
  skills?: BossSkill[];
  /** Short tag for the wave preview. */
  tag?: string;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  trooper: { id: 'trooper', name: 'Trooper', hp: 55, speed: 58, armor: 0, reward: 5, leakDamage: 1, radius: 12, color: 0x6b8f4e, shape: 'soldier' },
  raider: { id: 'raider', name: 'Raider', hp: 36, speed: 120, armor: 0, reward: 5, leakDamage: 1, radius: 12, color: 0xc9a14a, shape: 'bike', tag: 'fast' },
  bulwark: { id: 'bulwark', name: 'Bulwark APC', hp: 170, speed: 40, armor: 0.3, reward: 12, leakDamage: 2, radius: 17, color: 0x7a8065, shape: 'apc', tag: 'armored' },
  brute: { id: 'brute', name: 'Brute', hp: 380, speed: 36, armor: 0.1, reward: 16, leakDamage: 3, radius: 16, color: 0x8a5a44, shape: 'brute', tag: 'high HP, resists cold', slowResist: 0.4, resist: { cold: 0.5 } },
  drone: { id: 'drone', name: 'Scout Drone', hp: 16, speed: 90, armor: 0, reward: 2, leakDamage: 1, radius: 9, color: 0x9aa4b0, shape: 'drone', tag: 'FLYING swarm', flying: true },
  ghost: { id: 'ghost', name: 'Ghost', hp: 30, speed: 70, armor: 0, reward: 9, leakDamage: 1, radius: 11, color: 0x5ad1c8, shape: 'ghost', stealth: true, tag: 'STEALTH' },
  medic: {
    id: 'medic', name: 'Field Medic', hp: 85, speed: 52, armor: 0.05, reward: 10, leakDamage: 1, radius: 12, color: 0xe8e8e8, shape: 'medic', tag: 'heals',
    heal: { interval: 3, radius: 100, fraction: 0.07 },
  },
  carrier: {
    id: 'carrier', name: 'Drone Carrier', hp: 150, speed: 45, armor: 0.2, reward: 9, leakDamage: 2, radius: 16, color: 0x5c6b7a, shape: 'carrier', tag: 'releases drones',
    split: { into: 'drone', count: 4 },
  },
  sapper: {
    id: 'sapper', name: 'Sapper', hp: 90, speed: 55, armor: 0.1, reward: 10, leakDamage: 1, radius: 12, color: 0xb5652b, shape: 'sapper', tag: 'jams towers (stun)',
    attack: { style: 'melee', damage: 0, stun: 2, range: 64, rate: 0.3, target: 'nearest' },
  },
  rocketeer: {
    id: 'rocketeer', name: 'Rocketeer', hp: 75, speed: 50, armor: 0, reward: 11, leakDamage: 1, radius: 12, color: 0x9c3b3b, shape: 'rocketeer', tag: 'rockets vs towers',
    attack: { style: 'ranged', damage: 18, range: 150, rate: 0.2, projectileSpeed: 280, target: 'valuable' },
  },
  grenadier: {
    id: 'grenadier', name: 'Grenadier', hp: 95, speed: 48, armor: 0.05, reward: 12, leakDamage: 1, radius: 12, color: 0x4f6b8a, shape: 'grenadier', tag: 'flashbangs stun towers',
    attack: { style: 'area', damage: 0, stun: 1.5, range: 140, rate: 0.25, radius: 55, projectileSpeed: 230, target: 'nearest' },
  },
  kamikaze: {
    id: 'kamikaze', name: 'Kamikaze Drone', hp: 30, speed: 105, armor: 0, reward: 4, leakDamage: 1, radius: 9, color: 0xd94a3b, shape: 'kamikaze', tag: 'FLYING, explodes on towers', flying: true,
    attack: { style: 'suicide', damage: 25, range: 80, rate: 1, radius: 45, target: 'nearest' },
  },
  shock: {
    id: 'shock', name: 'Shock Trooper', hp: 100, speed: 50, armor: 0.15, reward: 10, leakDamage: 1, radius: 13, color: 0xc9b23a, shape: 'shock', tag: 'insulated: resists energy',
    resist: { energy: 0.7 },
  },
  gunship: {
    id: 'gunship', name: 'Gunship', hp: 140, speed: 52, armor: 0.15, reward: 16, leakDamage: 2, radius: 17, color: 0x56604a, shape: 'gunship', tag: 'FLYING, armored, shoots towers',
    flying: true, resist: { bullet: 0.2 },
    attack: { style: 'ranged', damage: 10, range: 165, rate: 0.3, projectileSpeed: 500, target: 'valuable' },
  },
  aegis: {
    id: 'aegis', name: 'Aegis Trooper', hp: 90, shield: 140, speed: 50, armor: 0.05, reward: 14, leakDamage: 1, radius: 13, color: 0x4fa8d8, shape: 'aegis',
    tag: 'SHIELD: Tesla breaks it fast',
  },
  walker: {
    id: 'walker', name: 'Siege Walker', hp: 1200, speed: 30, armor: 0.3, reward: 120, leakDamage: 6, radius: 24, color: 0x6a6f5a, shape: 'walker',
    miniBoss: true, slowResist: 0.4, tag: 'MINI-BOSS, artillery, smoke', enrage: { at: 0.5, speed: 1, damage: 1.2 },
    attack: { style: 'area', damage: 4, pct: 0.1, range: 200, rate: 0.2, radius: 65, projectileSpeed: 220, target: 'valuable' },
    special: { type: 'barrage', interval: 14, count: 3, damage: 12, radius: 50, range: 260 },
    skills: [
      { id: 'smoke', name: 'Smoke Screen', interval: 16, windup: 1.5, radius: 120, duration: 3, power: 0, desc: 'Hides itself and nearby enemies from towers without detection.' },
      { id: 'sappers', name: 'Deploy Sappers', interval: 14, windup: 1.2, radius: 60, duration: 0, power: 2, phase: 2, desc: 'Drops sappers that rush your towers.' },
    ],
  },
  warlord: {
    id: 'warlord', name: 'Warlord', hp: 1800, speed: 32, armor: 0.3, reward: 200, leakDamage: 10, radius: 27, color: 0x5a3b3b, shape: 'warlord',
    boss: true, slowResist: 0.5, tag: 'BOSS, war cry, charges', enrage: { at: 0.5, speed: 1.25, damage: 1.5 },
    attack: { style: 'ranged', damage: 2, pct: 0.04, range: 170, rate: 1.0, projectileSpeed: 700, target: 'nearest' },
    summon: { interval: 10, into: 'raider', count: 2 },
    skills: [
      { id: 'warcry', name: 'War Cry', interval: 15, windup: 1.5, radius: 130, duration: 4, power: 1.3, heal: 0.05, desc: 'Nearby enemies run 30% faster and its escorts heal a little.' },
      { id: 'charge', name: 'Charge', interval: 12, windup: 1.2, radius: 50, duration: 1, power: 2.2, phase: 2, desc: 'Dashes forward at double speed and shrugs off stuns.' },
    ],
  },
  juggernaut: {
    id: 'juggernaut', name: 'Juggernaut', hp: 6000, speed: 26, armor: 0.4, reward: 500, leakDamage: 15, radius: 31, color: 0x3a3f36, shape: 'juggernaut',
    boss: true, slowResist: 0.6, tag: 'BOSS, EMP, lockdown, barrier', enrage: { at: 0.5, speed: 1.1, damage: 1.2 }, resist: { fire: 0.5, explosive: 0.25 },
    attack: { style: 'ranged', damage: 10, pct: 0.15, range: 200, rate: 0.35, projectileSpeed: 420, target: 'valuable' },
    special: { type: 'emp', interval: 11, radius: 200, stun: 3, damage: 20 },
    skills: [
      { id: 'lockdown', name: 'Lockdown', interval: 18, windup: 1.5, radius: 220, duration: 5, power: 12, desc: 'Towers nearby fire at half speed and their abilities lock for 12s.' },
      { id: 'barrier', name: 'Barrier', interval: 22, windup: 2, radius: 70, duration: 0, power: 0.12, phase: 2, desc: 'Raises an energy shield worth 12% of its max health.' },
    ],
  },
};
