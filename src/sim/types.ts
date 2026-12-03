import type { BossSkillId, EnemyDef } from '../config/enemies';
import type { TowerDef, TowerId, TowerStats } from '../config/towers';
import type { Tiers } from './upgrades';
import type { AbilityKind } from '../config/abilities';

export type TargetMode = 'first' | 'last' | 'strong' | 'close';
export const TARGET_MODES: TargetMode[] = ['first', 'last', 'strong', 'close'];
export const TARGET_LABELS: Record<TargetMode, string> = { first: 'First', last: 'Last', strong: 'Strongest', close: 'Closest' };

export interface Enemy {
  id: number;
  def: EnemyDef;
  alive: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  /** Invisible without detection (the type is stealthy, or the wave made it hidden). */
  hidden: boolean;
  /** Elite spawn: tougher, pays double, drawn with a gold marker. */
  elite: boolean;
  dist: number;
  x: number;
  y: number;
  heading: number;
  speedMul: number;
  slowTimer: number;
  abilityTimer: number;
  attackTimer: number;
  specialTimer: number;
  /** Multiplier on this enemy's damage to towers (wave scaling x difficulty). */
  damageMul: number;
  targetTower: Tower | null;
  wave: number;
  /** Seconds since last hit, for render flash. */
  hitFlash: number;
  /** Seconds since this enemy last attacked a tower, for render lunge. */
  attackAnim: number;
  /** Armor stripped by shred effects. */
  shred: number;
  /** Extra damage taken while marked, and time left. */
  vuln: number;
  vulnTimer: number;
  burn: number;
  burnTimer: number;
  burnSrc: Tower | null;
  /** Frozen/stunned: doesn't move or attack. */
  stunTimer: number;
  /** Can't be stunned again until this reaches 0 (prevents stun-locking). */
  stunGuard: number;
  /** Crowd-control resistance from recent ability freezes, stuns and knockbacks (0-0.75, fades 0.1/s). */
  ccResist?: number;
  /** Recent ability blasts on this enemy (fades 0.25/s); only the first one pushes it back. */
  blastHeat?: number;
  /** Can't attack towers. */
  disarmTimer: number;
  shield: number;
  maxShield: number;
  enraged: boolean;
  /** Boss skills: cooldown per skill, the skill winding up (-1 none) and time left on the wind-up. */
  skillCd: number[];
  windupSkill: number;
  windup: number;
  /** Hidden by a smoke screen: only detection towers can target it. */
  cloak: number;
  /** Speed boost from a war cry or charge. */
  haste: number;
  hasteMul: number;
  /** Already came back once (Revenant). */
  revived: boolean;
  /** Overcharge already used (Iron Tyrant). */
  overcharged: boolean;
  /** Speed multiplier from a Cryo Emitter's Chill Field (1 or undefined = none), recomputed every frame. */
  chill?: number;
}

/** The Chopper Pad's helicopter: where it is, where it is flying to, and which way it faces. */
export interface Heli { x: number; y: number; gx: number; gy: number; heading: number }

export interface Tower {
  id: number;
  def: TowerDef;
  type: TowerId;
  /** Player who built it (0 = host/solo, 1 = co-op partner). */
  owner: number;
  /** Upgrade tiers bought on path A and path B (0..4 each). */
  tiers: Tiers;
  /** Effective stats from base + owned upgrades (recomputed on upgrade). */
  stats: TowerStats;
  col: number;
  row: number;
  x: number;
  y: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  cooldown: number;
  retarget: number;
  target: Enemy | null;
  mode: TargetMode;
  invested: number;
  /** Placed since the last wave started: sells for a full refund. */
  fresh: boolean;
  angle: number;
  kills: number;
  damageDealt: number;
  /** Seconds left disabled by an EMP. */
  stun: number;
  /** Minigun spin 0..1. */
  spin: number;
  /** Seconds since last hit by an enemy (render flash and HP bar). */
  lastHit: number;
  /** Buffs from Command Relays, recomputed every frame. */
  buffDamage: number;
  buffRate: number;
  buffRange: number;
  buffArmor: number;
  empImmune: boolean;
  detects: boolean;
  interceptCd: number;
  /** Seconds left before an enemy can stun this tower again (EMP ignores it). */
  stunGuard: number;
  /** Cash this tower has made (Supply Depot). */
  earned: number;
  /** Motor Pool: road distance where its units start (-1 = no road in range), and seconds to the next deployment. */
  home: number;
  deployCd: number;
  /** Seconds until the tower's ability can be used again. */
  abilityCd: number;
  /** Seconds left on a fire-rate boost (ability or Rally) and its multiplier. */
  boost: number;
  boostMul: number;
  /** Jammed by a boss Lockdown: fires at half speed. */
  jam: number;
  /** Chopper Pad only. */
  heli: Heli | null;
  /** Damage multiplier from a nearby Hexer (1 = none), recomputed every frame. */
  hex: number;
  /** Shield from an Aegis Generator: soaks damage before HP. Cap and recharge are recomputed every frame. */
  shield: number;
  shieldCap: number;
  shieldRegen: number;
  /** v2.4 ability timers (optional so co-op mirrors can skip them): stealth sight, damage guard, stun immunity, bounty boost. */
  revealT?: number;
  guardT?: number;
  guardMul?: number;
  stasisT?: number;
  bountyT?: number;
  bountyMul?: number;
  /** Hot Barrels: seconds the spin is held after losing a target. */
  spinHold?: number;
}

/** A vehicle sent by a Motor Pool. It drives from near its garage back up the road toward the enemy spawn. */
export interface Unit {
  id: number;
  alive: boolean;
  tower: Tower;
  owner: number;
  dist: number;
  x: number;
  y: number;
  heading: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  /** Stopped by an enemy in front of it. */
  blocked: boolean;
  angle: number;
  hitFlash: number;
}

export interface Projectile {
  id: number;
  alive: boolean;
  tower: Tower;
  x: number;
  y: number;
  tx: number;
  ty: number;
  target: Enemy | null;
  speed: number;
  damage: number;
  splash: number;
}

/** A shot fired by an enemy at a tower. */
export interface EnemyShot {
  id: number;
  alive: boolean;
  style: 'bullet' | 'rocket' | 'grenade' | 'shell';
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  target: Tower | null;
  speed: number;
  damage: number;
  radius: number;
  /** Share of the hit tower's max HP added to the damage. */
  pct: number;
  /** Seconds of stun on the towers it hits. */
  stun: number;
  /** Enemy type that fired it. */
  src: string;
}

export type SimEvent =
  | { type: 'fire'; tower: Tower }
  | { type: 'impact'; x: number; y: number; tower: Tower; splash: number }
  | { type: 'chain'; tower: Tower; points: { x: number; y: number }[] }
  | { type: 'snipe'; tower: Tower; x: number; y: number; crit: boolean }
  | { type: 'blast'; tower: Tower; angle: number; range: number; spread: number }
  | { type: 'rail'; tower: Tower; x: number; y: number; hits: number }
  | { type: 'death'; enemy: Enemy; def: EnemyDef; x: number; y: number; reward: number }
  | { type: 'leak'; enemy: Enemy; def: EnemyDef; x: number; y: number; damage: number }
  | { type: 'heal'; enemy: Enemy; radius: number }
  | { type: 'summon'; enemy: Enemy }
  | { type: 'enemyAttack'; enemy: Enemy; tower: Tower; style: 'melee' | 'ranged' | 'area' | 'suicide' }
  | { type: 'shotImpact'; x: number; y: number; radius: number; style: EnemyShot['style'] | 'suicide' }
  | { type: 'towerHit'; tower: Tower; damage: number }
  | { type: 'towerDestroyed'; tower: Tower; x: number; y: number }
  | { type: 'emp'; x: number; y: number; radius: number }
  | { type: 'towerStun'; tower: Tower; seconds: number }
  | { type: 'enrage'; enemy: Enemy }
  | { type: 'heliFire'; tower: Tower; x: number; y: number; splash: number }
  | { type: 'bossSkill'; enemy: Enemy; skill: BossSkillId; name: string; stage: 'windup' | 'fire' | 'cancel'; radius: number; windup: number }
  | { type: 'intercept'; tower: Tower; x: number; y: number }
  | { type: 'stun'; enemy: Enemy }
  | { type: 'barrage'; enemy: Enemy }
  | { type: 'unitDeploy'; unit: Unit }
  | { type: 'unitFire'; unit: Unit; x: number; y: number; splash: number }
  | { type: 'unitLost'; unit: Unit; x: number; y: number; crushed: boolean }
  | { type: 'income'; tower: Tower; amount: number }
  | { type: 'ability'; tower: Tower; name: string; kind: AbilityKind; radius: number; points?: { x: number; y: number }[] }
  | { type: 'waveStart'; wave: number; early: number; title?: string }
  | { type: 'waveCleared'; wave: number; bonus: number }
  /** Co-op: the host refused something the guest asked for (shown only on the guest's screen). */
  | { type: 'refused'; x: number; y: number; text: string; refund: string }
  | { type: 'victory' }
  | { type: 'defeat' };
