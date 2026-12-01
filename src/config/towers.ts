/**
 * Tower definitions. Every tower has base stats and exactly two upgrade paths of
 * four tiers. Upgrades are pure data (add / mul / set on stats); the simulation
 * has no per-tower upgrade code. Path rule: only ONE path may go past tier 2
 * (so a tower ends at 4/2, 2/4 or anything below), see src/sim/upgrades.ts.
 */
export type TowerId = 'rifle' | 'gatling' | 'breacher' | 'mortar' | 'marksman' | 'cryo' | 'tesla' | 'flak' | 'relay' | 'railgun' | 'depot' | 'garage' | 'heli' | 'inferno' | 'howitzer' | 'pulse' | 'hospital' | 'aegisgen' | 'missile' | 'sonic';
/** income = makes cash (Supply Depot); summon = sends units down the road (Motor Pool); air = a helicopter you can move (Chopper Pad). */
export type TowerKind = 'projectile' | 'chain' | 'hitscan' | 'pellets' | 'support' | 'rail' | 'income' | 'summon' | 'air';
export type DamageType = 'bullet' | 'explosive' | 'energy' | 'cold' | 'fire';

export interface TowerStats {
  hp: number;
  damage: number;
  range: number;
  /** Shots per second (at full spin for spin-up towers). */
  fireRate: number;
  damageType: DamageType;
  /** Splash radius of each shot (0 = single target). */
  splash: number;
  /** Speed multiplier applied on hit (1 = no slow, 0.5 = half speed) and its duration. */
  slow: number;
  slowDuration: number;
  /** Chain lightning / ricochet: total enemies hit per shot. */
  chains: number;
  chainRange: number;
  chainFalloff: number;
  critChance: number;
  critMultiplier: number;
  /** Shotgun pellets and cone width (radians). */
  pellets: number;
  spread: number;
  /** Seconds to reach full fire rate, and the starting fraction. */
  spinUp: number;
  spinMin: number;
  /** Railgun beam width. */
  lineWidth: number;
  /** Share of enemy armor ignored per hit (1 = all). */
  armorPierce: number;
  /** Shots fired per attack; extra shots pick other targets, otherwise the main one. */
  multishot: number;
  hitsAir: boolean;
  hitsGround: boolean;
  /** Sees stealth enemies. */
  detect: boolean;
  /** Fire damage per second (ignores armor) and its duration. */
  burn: number;
  burnDuration: number;
  stunChance: number;
  stunDuration: number;
  /** Marked enemies take +mark extra damage from every source. */
  mark: number;
  markDuration: number;
  /** Armor share removed per hit (0.1 = 10 points of armor), up to shredMax. */
  shred: number;
  shredMax: number;
  /** Pushes ground enemies back along the road (pixels). */
  knockback: number;
  /** Seconds an enemy hit can't attack towers. */
  disarm: number;
  /** Extra damage fraction vs bosses, flying enemies, and enemies that are slowed, stunned or marked. */
  bossBonus: number;
  airBonus: number;
  debuffBonus: number;
  /** Enemy shells, grenades and rockets shot down per second inside range. */
  intercept: number;
  /** Fraction of incoming damage this tower ignores. */
  armor: number;
  /** Attackers in range must target this tower first. */
  taunt: boolean;
  /** Damage reflected to melee attackers. */
  thorns: number;
  selfRepair: number;
  /** Support aura (radius 0 = none). Auras don't stack: the best value of each kind applies. */
  auraRadius: number;
  auraDamage: number;
  auraRate: number;
  auraRange: number;
  auraDetect: boolean;
  auraRepair: number;
  auraArmor: number;
  auraEmpImmune: boolean;
  /** Shield given to each tower in the aura (Aegis Generator), and its recharge per second. */
  auraShield: number; auraShieldRegen: number;
  /** Cash paid to the owner when each wave is cleared (Supply Depot). */
  income: number;
  /** Extra share of the kill reward for enemies that die within range (Supply Depot). */
  bounty: number;
  /** Motor Pool units: HP, speed (px/s), seconds between deployments, most alive at once, and damage per second to enemies they touch. */
  unitHp: number;
  unitSpeed: number;
  unitEvery: number;
  unitMax: number;
  unitRam: number;
  /** Range of the units' own gun (the tower's damage, rate and effects). */
  unitRange: number;
}

export type NumericStat = { [K in keyof TowerStats]: TowerStats[K] extends number ? K : never }[keyof TowerStats];

export interface UpgradeDef {
  name: string;
  desc: string;
  cost: number;
  add?: Partial<Record<NumericStat, number>>;
  mul?: Partial<Record<NumericStat, number>>;
  set?: Partial<TowerStats>;
}
export interface PathDef { name: string; blurb: string; tiers: [UpgradeDef, UpgradeDef, UpgradeDef, UpgradeDef] }

export interface TowerDef {
  id: TowerId;
  name: string;
  role: string;
  strong: string;
  weak: string;
  kind: TowerKind;
  color: number;
  accent: number;
  cost: number;
  projectileSpeed?: number;
  defaultTargeting: 'first' | 'last' | 'strong' | 'close';
  base: Partial<TowerStats>;
  paths: [PathDef, PathDef];
  /** Most of this tower one player may own at once. */
  limit?: number;
}

export const DEFAULT_STATS: TowerStats = {
  hp: 100, damage: 0, range: 120, fireRate: 1, damageType: 'bullet', splash: 0, slow: 1, slowDuration: 0,
  chains: 0, chainRange: 0, chainFalloff: 0.8, critChance: 0, critMultiplier: 2, pellets: 0, spread: 0, spinUp: 0, spinMin: 0.3,
  lineWidth: 0, armorPierce: 0, multishot: 1, hitsAir: false, hitsGround: true, detect: false, burn: 0, burnDuration: 0,
  stunChance: 0, stunDuration: 0, mark: 0, markDuration: 0, shred: 0, shredMax: 0, knockback: 0, disarm: 0,
  bossBonus: 0, airBonus: 0, debuffBonus: 0, intercept: 0, armor: 0, taunt: false, thorns: 0, selfRepair: 0,
  auraRadius: 0, auraDamage: 0, auraRate: 0, auraRange: 0, auraDetect: false, auraRepair: 0, auraArmor: 0, auraEmpImmune: false, auraShield: 0, auraShieldRegen: 0,
  income: 0, bounty: 0, unitHp: 0, unitSpeed: 0, unitEvery: 0, unitMax: 0, unitRam: 0, unitRange: 0,
};

const up = (name: string, cost: number, desc: string, m: Omit<UpgradeDef, 'name' | 'cost' | 'desc'>): UpgradeDef => ({ name, cost, desc, ...m });

export const TOWERS: Record<TowerId, TowerDef> = {
  hospital: {
    id: 'hospital', name: 'Field Hospital', role: 'Healer', strong: 'Keeps towers alive under fire', weak: 'No attack, no buffs',
    kind: 'support', color: 0xd8d8d8, accent: 0xff4d5d, cost: 200, defaultTargeting: 'first', limit: 2,
    base: { hp: 220, range: 140, auraRadius: 140, auraRepair: 10 },
    paths: [
      { name: 'Triage', blurb: 'Faster healing', tiers: [
        up('More Medics', 90, 'Heals 8 more HP/s.', { add: { auraRepair: 8 } }),
        up('Ambulances', 160, 'Heal range +30.', { add: { auraRadius: 30, range: 30 } }),
        up('Trauma Team', 420, 'Heals 14 more HP/s.', { add: { auraRepair: 14 } }),
        up('Rebuild Crews', 900, 'Heals 30 more HP/s.', { add: { auraRepair: 30 } }),
      ] },
      { name: 'Fortification', blurb: 'Harder to hurt', tiers: [
        up('Sandbags', 80, 'Towers in range take 10% less damage.', { add: { auraArmor: 0.1 } }),
        up('Field Kits', 150, 'Heals 6 more HP/s.', { add: { auraRepair: 6 } }),
        up('Reinforced Posts', 380, 'Towers in range take 15% less damage more.', { add: { auraArmor: 0.15 } }),
        up('Bunker Network', 800, 'Towers in range take 10% less damage more and heal 10 HP/s more.', { add: { auraArmor: 0.1, auraRepair: 10 } }),
      ] },
    ],
  },
  aegisgen: {
    id: 'aegisgen', name: 'Aegis Generator', role: 'Tower shields (Gem tower)', strong: 'Boss rockets, artillery, sappers', weak: 'No attack, shields need time to recharge',
    kind: 'support', color: 0x2a4a7a, accent: 0x5ec8ff, cost: 500, defaultTargeting: 'first', limit: 2,
    base: { hp: 240, range: 130, auraRadius: 130, auraShield: 70, auraShieldRegen: 6 },
    paths: [
      { name: 'Capacitors', blurb: 'Bigger shields', tiers: [
        up('Cell Bank', 200, 'Shields +50.', { add: { auraShield: 50 } }),
        up('Hard Light', 400, 'Shields +80.', { add: { auraShield: 80 } }),
        up('Fortress Field', 900, 'Shields +120, recharge +6/s.', { add: { auraShield: 120, auraShieldRegen: 6 } }),
        up('Bulwark Matrix', 1800, 'Shields x2.', { mul: { auraShield: 2 } }),
      ] },
      { name: 'Projectors', blurb: 'Wider, faster shields', tiers: [
        up('Wide Emitters', 180, 'Range +30.', { add: { auraRadius: 30, range: 30 } }),
        up('Fast Charge', 380, 'Recharge +10/s.', { add: { auraShieldRegen: 10 } }),
        up('Stasis Lock', 850, 'Towers in range can’t be stunned.', { set: { auraEmpImmune: true } }),
        up('Overshield', 1700, 'Recharge x2, range +30.', { mul: { auraShieldRegen: 2 }, add: { auraRadius: 30, range: 30 } }),
      ] },
    ],
  },
  missile: {
    id: 'missile', name: 'Missile Battery', role: 'Guided missiles (Expert)', strong: 'Air and ground groups, long range', weak: 'Expensive, slow reload',
    kind: 'projectile', color: 0x5a5f4a, accent: 0xff6a3d, cost: 700, projectileSpeed: 520, defaultTargeting: 'first', limit: 3,
    base: { hp: 200, damage: 48, range: 230, fireRate: 0.7, splash: 45, multishot: 2, damageType: 'explosive', hitsAir: true },
    paths: [
      { name: 'Warheads', blurb: 'Bigger explosions', tiers: [
        up('HE Warheads', 260, '+25 damage, +10 splash.', { add: { damage: 25, splash: 10 } }),
        up('Thermobaric', 520, 'Sets enemies on fire (12/s).', { add: { burn: 12, burnDuration: 3 } }),
        up('MIRV', 1100, 'Fires 2 more missiles per salvo.', { add: { multishot: 2 } }),
        up('Tactical Payload', 2400, 'x1.8 damage, +25 splash.', { mul: { damage: 1.8 }, add: { splash: 25 } }),
      ] },
      { name: 'Guidance', blurb: 'Find anything', tiers: [
        up('Thermal Seekers', 220, 'Detects stealth enemies.', { set: { detect: true } }),
        up('Long-Range Motors', 420, '+50 range.', { add: { range: 50 } }),
        up('Penetrators', 900, 'Ignores 40% armor, +50% vs flying.', { add: { armorPierce: 0.4, airBonus: 0.5 } }),
        up('Swarm Launcher', 2200, 'Fires twice as fast.', { mul: { fireRate: 2 } }),
      ] },
    ],
  },
  sonic: {
    id: 'sonic', name: 'Sonic Emitter', role: 'Crowd control (Expert)', strong: 'Rushes, crowds, enemies that attack towers', weak: 'Low damage, short range, ground only',
    kind: 'pellets', color: 0x4a5a6a, accent: 0x9ae8ff, cost: 450, defaultTargeting: 'first', limit: 3,
    base: { hp: 220, damage: 12, range: 120, fireRate: 1.2, pellets: 6, spread: 0.9, damageType: 'energy', slow: 0.7, slowDuration: 1, knockback: 10 },
    paths: [
      { name: 'Resonance', blurb: 'Shake them apart', tiers: [
        up('Amplifier', 200, '+6 damage.', { add: { damage: 6 } }),
        up('Shatter Tone', 420, '+50% damage to slowed or stunned enemies.', { add: { debuffBonus: 0.5 } }),
        up('Concussion Wave', 900, '15% chance to stun for 0.8s, +6 damage.', { add: { stunChance: 0.15, stunDuration: 0.8, damage: 6 } }),
        up('Sonic Boom', 2000, 'x2.5 damage, stronger knockback.', { mul: { damage: 2.5 }, add: { knockback: 12 } }),
      ] },
      { name: 'Dampening', blurb: 'Shut them down', tiers: [
        up('Jamming Hum', 180, 'Enemies hit can’t attack towers for 1.2s.', { add: { disarm: 1.2 } }),
        up('Deep Bass', 380, 'Slows 45% instead of 30%.', { set: { slow: 0.55 } }),
        up('Wide Array', 800, 'Wider cone, +25 range, +2 pulses.', { add: { spread: 0.4, range: 25, pellets: 2 } }),
        up('Null Field', 1800, 'Disarm 3s, slows 60%, marks for +20% damage.', { set: { slow: 0.4 }, add: { disarm: 1.8, mark: 0.2, markDuration: 2 } }),
      ] },
    ],
  },
  // ---- Gem towers (rank + Gems from Nightmare) ----
  inferno: {
    id: 'inferno', name: 'Inferno Projector', role: 'Flamethrower (Gem tower)', strong: 'Crowds, Revenants, armor (burn ignores it)', weak: 'Short range, ground only, shields soak flames',
    kind: 'pellets', color: 0x7a3a22, accent: 0xff7a2a, cost: 350, defaultTargeting: 'first', limit: 4,
    base: { hp: 200, damage: 7, range: 105, fireRate: 2.2, pellets: 6, spread: 0.6, damageType: 'fire', burn: 9, burnDuration: 3 },
    paths: [
      { name: 'Napalm', blurb: 'Longer, hotter fires', tiers: [
        up('Wide Nozzle', 120, 'Wider cone, +15 range.', { add: { spread: 0.25, range: 15 } }),
        up('Sticky Fuel', 260, 'Burn +8 damage per second, lasts 1s longer.', { add: { burn: 8, burnDuration: 1 } }),
        up('Firewall', 600, '+4 flames per burst, +3 damage, +20 range.', { add: { pellets: 4, damage: 3, range: 20 } }),
        up('Hellfire', 1400, 'Burn x2, flames +50% damage and +60% vs slowed or marked enemies.', { mul: { burn: 2, damage: 1.5 }, add: { debuffBonus: 0.6 } }),
      ] },
      { name: 'White Phosphorus', blurb: 'Reveals and melts armor', tiers: [
        up('Glare', 110, 'Detects stealth enemies.', { set: { detect: true } }),
        up('Corrosive Gel', 280, 'Each hit strips 10% armor (up to 50%).', { add: { shred: 0.1, shredMax: 0.5 } }),
        up('Flare Mortar', 520, 'Can hit flying enemies, +20 range.', { set: { hitsAir: true }, add: { range: 20 } }),
        up('Thermite', 1300, 'x2.2 damage, ignores 50% armor.', { mul: { damage: 2.2 }, add: { armorPierce: 0.5 } }),
      ] },
    ],
  },
  howitzer: {
    id: 'howitzer', name: 'Siege Howitzer', role: 'Long-range artillery (Gem tower)', strong: 'Big groups, bosses, armor', weak: 'Very slow, ground only, huge cost',
    kind: 'projectile', color: 0x4a4f3a, accent: 0xffb14a, cost: 650, projectileSpeed: 300, defaultTargeting: 'strong', limit: 2,
    base: { hp: 260, damage: 170, range: 300, fireRate: 0.3, splash: 80, armorPierce: 0.25, damageType: 'explosive' },
    paths: [
      { name: 'Heavy Ordnance', blurb: 'Flatten everything', tiers: [
        up('Big Shells', 220, '+60 damage, +10 splash.', { add: { damage: 60, splash: 10 } }),
        up('Concussion', 420, '30% chance to stun for 1s.', { add: { stunChance: 0.3, stunDuration: 1 } }),
        up('Battery Fire', 900, 'Fires 3 shells per volley.', { add: { multishot: 2 } }),
        up('Earthbreaker', 2000, '+50% damage, +15 splash.', { mul: { damage: 1.5 }, add: { splash: 15 } }),
      ] },
      { name: 'Bunker Buster', blurb: 'Crack bosses open', tiers: [
        up('Spotter Drone', 180, 'Detects stealth, +40 range.', { set: { detect: true }, add: { range: 40 } }),
        up('AP Warheads', 400, 'Ignores 50% more armor, +40 damage.', { add: { armorPierce: 0.5, damage: 40 } }),
        up('Breach Charge', 850, 'Hits strip 25% armor (up to 50%), +50% vs bosses.', { add: { shred: 0.25, shredMax: 0.5, bossBonus: 0.5 } }),
        up('Siege Breaker', 1900, 'x2 damage vs bosses, fires 40% faster.', { add: { bossBonus: 1 }, mul: { fireRate: 1.4 } }),
      ] },
    ],
  },
  pulse: {
    id: 'pulse', name: 'Pulse Laser', role: 'Energy beam (Gem tower)', strong: 'Shields, air, stealth', weak: 'Very expensive, limit 2',
    kind: 'hitscan', color: 0x3a2a5a, accent: 0xff5ad8, cost: 900, defaultTargeting: 'first', limit: 2,
    base: { hp: 220, damage: 24, range: 190, fireRate: 3, damageType: 'energy', hitsAir: true, detect: true, armorPierce: 0.2 },
    paths: [
      { name: 'Focus Lens', blurb: 'One beam, all the power', tiers: [
        up('Lens Polish', 250, '+8 damage.', { add: { damage: 8 } }),
        up('Heat Sink', 500, 'Fires 30% faster.', { mul: { fireRate: 1.3 } }),
        up('Searing Beam', 1000, '+60% damage, burns for 12 per second.', { mul: { damage: 1.6 }, add: { burn: 12, burnDuration: 2 } }),
        up('Annihilation Beam', 2200, '+60% damage, +50% vs bosses, ignores 40% more armor.', { mul: { damage: 1.6 }, add: { bossBonus: 0.5, armorPierce: 0.4 } }),
      ] },
      { name: 'Prism', blurb: 'Split the beam', tiers: [
        up('Splitter', 260, 'Fires at 2 targets.', { add: { multishot: 1 } }),
        up('Refraction', 520, 'Each beam bounces to 2 more enemies.', { add: { chains: 3, chainRange: 110, chainFalloff: 0.1 } }),
        up('Marking Light', 900, 'Hits mark enemies: +20% damage taken for 3s.', { add: { mark: 0.2, markDuration: 3 } }),
        up('Prism Array', 2000, 'Fires at 3 targets, +8 damage.', { add: { multishot: 1, damage: 8 } }),
      ] },
    ],
  },
  rifle: {
    id: 'rifle', name: 'Rifle Post', role: 'Cheap all-rounder', strong: 'Early waves, hits air', weak: 'Armor, big health pools',
    kind: 'projectile', color: 0x8fa05a, accent: 0xe8e2b0, cost: 60, projectileSpeed: 900, defaultTargeting: 'first', limit: 12,
    base: { hp: 100, damage: 10, range: 135, fireRate: 2, hitsAir: true },
    paths: [
      { name: 'Marksmanship', blurb: 'Hard-hitting rifle team', tiers: [
        up('Steady Aim', 45, '+5 damage, +15% rate.', { add: { damage: 5 }, mul: { fireRate: 1.15 } }),
        up('AP Rounds', 100, 'Ignores 40% armor, +6 damage, +15% rate.', { add: { armorPierce: 0.4, damage: 6 }, mul: { fireRate: 1.15 } }),
        up('Double Tap', 280, 'Fires 60% faster.', { mul: { fireRate: 1.6 } }),
        up('Veteran Squad', 650, 'Huge damage and 15% x2 crits.', { mul: { damage: 1.8, fireRate: 1.2 }, add: { critChance: 0.15 } }),
      ] },
      { name: 'Recon', blurb: 'Spots stealth and marks targets', tiers: [
        up('Field Glasses', 40, '+30 range, +3 damage.', { add: { range: 30, damage: 3 } }),
        up('Recon Optics', 100, 'Detects stealth enemies, +4 damage.', { set: { detect: true }, add: { damage: 4 } }),
        up('Tracer Rounds', 260, 'Hits mark enemies: +15% damage taken from all towers. +3 damage.', { add: { mark: 0.15, markDuration: 3, damage: 3 } }),
        up('Fire Team', 600, 'Shoots 3 targets at once.', { add: { multishot: 2, damage: 6 } }),
      ] },
    ],
  },
  gatling: {
    id: 'gatling', name: 'Gatling Nest', role: 'Sustained fire', strong: 'Swarms, fast units, air', weak: 'Armor, spin-up delay',
    kind: 'projectile', color: 0x6f7a86, accent: 0xffd27a, cost: 170, projectileSpeed: 1000, defaultTargeting: 'first', limit: 6,
    base: { hp: 160, damage: 5, range: 125, fireRate: 10, spinUp: 2.5, spinMin: 0.3, hitsAir: true },
    paths: [
      { name: 'Overdrive', blurb: 'More bullets, faster', tiers: [
        up('Greased Bearings', 70, 'Spins up twice as fast, +1 damage.', { mul: { spinUp: 0.5 }, add: { spinMin: 0.2, damage: 1 } }),
        up('High-Cycle Motor', 135, '+35% fire rate, +1 damage.', { mul: { fireRate: 1.35 }, add: { damage: 1 } }),
        up('Tungsten Rounds', 400, 'Ignores 50% armor, +3 damage.', { add: { armorPierce: 0.5, damage: 3 } }),
        up('Twin Mount', 950, 'Second gun: fires at 2 targets, +20% rate.', { add: { multishot: 1 }, mul: { fireRate: 1.2 } }),
      ] },
      { name: 'Suppression', blurb: 'Control and anti-air', tiers: [
        up('Long Barrels', 70, '+25 range, +1 damage.', { add: { range: 25, damage: 1 } }),
        up('Suppressive Fire', 130, 'Hits slow enemies by 20%. +1 damage.', { set: { slow: 0.8, slowDuration: 0.6 }, add: { damage: 1 } }),
        up('Flak Belts', 330, 'Double damage to flying enemies.', { add: { airBonus: 1, range: 15 } }),
        up('Incendiary Belt', 780, 'Sets enemies on fire (12/s, ignores armor).', { add: { burn: 12, burnDuration: 2 } }),
      ] },
    ],
  },
  breacher: {
    id: 'breacher', name: 'Breacher', role: 'Close-range brawler', strong: 'Crowds at corners, tanking', weak: 'Short range, ground only',
    kind: 'pellets', color: 0xa0704a, accent: 0xffc98a, cost: 110, defaultTargeting: 'close', limit: 6,
    base: { hp: 190, damage: 9, range: 95, fireRate: 1.1, pellets: 5, spread: 0.7 },
    paths: [
      { name: 'Slugger', blurb: 'Heavy shells that stop enemies', tiers: [
        up('Heavy Shot', 70, '+5 pellet damage.', { add: { damage: 5 } }),
        up('Sabot Slugs', 130, 'Pellets ignore 40% armor, +3 damage.', { add: { armorPierce: 0.4, damage: 3 } }),
        up('Concussion', 330, 'Knocks enemies back; 15% chance to stun.', { add: { knockback: 22, stunChance: 0.15, stunDuration: 0.5 } }),
        up("Dragon's Breath", 720, 'Incendiary shells burn 20/s, +2 pellets.', { add: { burn: 20, burnDuration: 3, pellets: 2 } }),
      ] },
      { name: 'Bulwark', blurb: 'A fortified decoy', tiers: [
        up('Reinforced Pit', 60, '+50% tower HP, takes 15% less damage.', { mul: { hp: 1.5 }, add: { armor: 0.15 } }),
        up('Wide Choke', 110, '+2 pellets, wider cone, +10 range.', { add: { pellets: 2, spread: 0.3, range: 10 } }),
        up('Draw Fire', 300, 'Enemies in range must attack it; takes 25% less damage.', { set: { taunt: true }, add: { armor: 0.25 } }),
        up('Fortress', 650, '+60% HP, repairs itself, reflects 15 melee damage.', { mul: { hp: 1.6 }, add: { selfRepair: 6, thorns: 15 } }),
      ] },
    ],
  },
  mortar: {
    id: 'mortar', name: 'Mortar Pit', role: 'Splash damage', strong: 'Groups of ground units', weak: 'Air, fast units, slow shells',
    kind: 'projectile', color: 0x5d6b45, accent: 0xff9a4d, cost: 100, projectileSpeed: 360, defaultTargeting: 'first', limit: 6,
    base: { hp: 120, damage: 40, range: 150, fireRate: 0.6, splash: 60, damageType: 'explosive' },
    paths: [
      { name: 'Heavy Shells', blurb: 'Bigger booms', tiers: [
        up('Bigger Charge', 70, '+12 damage, +10 splash radius.', { add: { damage: 12, splash: 10 } }),
        up('HE Shells', 130, '+28 damage.', { add: { damage: 28 } }),
        up('Cluster Shells', 380, 'Fires 2 shells per volley, +6 damage.', { add: { multishot: 1, damage: 6 } }),
        up('Earthshaker', 850, '+60% damage, 35% chance to stun.', { mul: { damage: 1.6 }, add: { stunChance: 0.35, stunDuration: 0.8 } }),
      ] },
      { name: 'Artillery', blurb: 'Range, air bursts and armor shred', tiers: [
        up('Range Tables', 60, '+40 range, +6 damage.', { add: { range: 40, damage: 6 } }),
        up('Airburst Fuze', 135, 'Shells can hit flying enemies (60% damage to them). +6 damage.', { set: { hitsAir: true }, add: { damage: 6, airBonus: -0.4 } }),
        up('Shrapnel', 300, 'Each hit strips 20% armor (up to 60%).', { add: { shred: 0.2, shredMax: 0.6 } }),
        up('Fire Mission', 800, 'Fires 50% faster, +40 range, +20 damage.', { mul: { fireRate: 1.5 }, add: { range: 40, damage: 20 } }),
      ] },
    ],
  },
  marksman: {
    id: 'marksman', name: 'Marksman Nest', role: 'Sniper, sees stealth', strong: 'Armor, stealth, bosses', weak: 'Swarms, slow fire, air (base)',
    kind: 'hitscan', color: 0x4f6b4a, accent: 0xd6ffd9, cost: 140, defaultTargeting: 'strong', limit: 5,
    base: { hp: 80, damage: 65, range: 280, fireRate: 0.4, armorPierce: 1, detect: true },
    paths: [
      { name: 'Elite Sniper', blurb: 'One shot, one kill', tiers: [
        up('Match Grade', 70, '+40 damage.', { add: { damage: 40 } }),
        up('Bolt Tuning', 135, '+30% fire rate, +20 damage.', { mul: { fireRate: 1.3 }, add: { damage: 20 } }),
        up('Headhunter', 420, '25% chance of x3 critical hits.', { set: { critChance: 0.25, critMultiplier: 3 } }),
        up('Executioner', 950, '+50% damage, double damage to bosses.', { mul: { damage: 1.5 }, add: { bossBonus: 1 } }),
      ] },
      { name: 'Spotter', blurb: 'Helps the whole line', tiers: [
        up('Sky Sights', 60, 'Can hit flying enemies. +40 range, +10 damage.', { set: { hitsAir: true }, add: { range: 40, damage: 10 } }),
        up('Spotter Laser', 130, 'Marks targets: +20% damage taken for 4s.', { add: { mark: 0.2, markDuration: 4 } }),
        up('Overwatch', 280, 'Towers within 150 can see stealth.', { add: { auraRadius: 150 }, set: { auraDetect: true } }),
        up('Ricochet', 650, 'Bullets bounce through 4 enemies.', { add: { chains: 4, chainRange: 150 }, set: { chainFalloff: 0.85 } }),
      ] },
    ],
  },
  cryo: {
    id: 'cryo', name: 'Cryo Emitter', role: 'Slows enemies', strong: 'Fast units, setting up combos', weak: 'Low damage, ground only',
    kind: 'projectile', color: 0x6fd8ff, accent: 0xd8f6ff, cost: 80, projectileSpeed: 520, defaultTargeting: 'first', limit: 5,
    base: { hp: 110, damage: 4, range: 125, fireRate: 1.2, slow: 0.55, slowDuration: 1.6, damageType: 'cold' },
    paths: [
      { name: 'Deep Freeze', blurb: 'Stops enemies cold', tiers: [
        up('Colder Coils', 50, 'Slows 8% more, +2 damage.', { add: { slow: -0.08, damage: 2 } }),
        up('Lingering Frost', 95, 'Slow lasts 1s longer, +2 damage.', { add: { slowDuration: 1, damage: 2 } }),
        up('Flash Freeze', 280, '20% chance to freeze solid for 1s.', { add: { stunChance: 0.2, stunDuration: 1 } }),
        up('Absolute Zero', 650, 'Freezing bursts: wide splash, stronger slow and freeze.', { add: { slow: -0.12, splash: 60, stunChance: 0.1 } }),
      ] },
      { name: 'Brittle', blurb: 'Makes enemies easier to kill', tiers: [
        up('Wide Nozzle', 60, 'Shots splash in a 45 radius.', { add: { splash: 45 } }),
        up('Brittle Frost', 120, 'Each hit strips 10% armor (up to 40%).', { add: { shred: 0.1, shredMax: 0.4 } }),
        up('Shatter', 300, 'Frozen enemies take +25% damage from all towers.', { add: { mark: 0.25, markDuration: 2 } }),
        up('Cryo Flak', 520, 'Hits flying enemies, +12 damage, +20 range.', { set: { hitsAir: true }, add: { damage: 12, range: 20 } }),
      ] },
    ],
  },
  tesla: {
    id: 'tesla', name: 'Tesla Coil', role: 'Chain lightning', strong: 'Swarms, groups, air', weak: 'Insulated troops, armor',
    kind: 'chain', color: 0x8c7bff, accent: 0xeadcff, cost: 130, defaultTargeting: 'first', limit: 5,
    base: { hp: 130, damage: 17, range: 130, fireRate: 0.9, chains: 3, chainRange: 95, chainFalloff: 0.78, damageType: 'energy', hitsAir: true },
    paths: [
      { name: 'Overcharge', blurb: 'Bigger, longer arcs', tiers: [
        up('Extra Coil', 75, 'Arcs to 1 more enemy, +6 damage.', { add: { chains: 1, damage: 6 } }),
        up('Higher Voltage', 145, '+12 damage.', { add: { damage: 12 } }),
        up('Arc Storm', 400, 'Arcs to 3 more enemies and jump further.', { add: { chains: 3, chainFalloff: 0.08, chainRange: 20 } }),
        up('Supercharge', 850, '+60% damage, 20% chance to stun everything hit.', { mul: { damage: 1.6 }, add: { stunChance: 0.2, stunDuration: 0.6 } }),
      ] },
      { name: 'Capacitor', blurb: 'Disables and punishes', tiers: [
        up('Capacitor', 75, '+12 damage.', { add: { damage: 12 } }),
        up('Disruptor', 130, 'Enemies hit can’t attack towers for 1.5s. +4 damage.', { add: { disarm: 1.5, damage: 4 } }),
        up('Conductive', 320, '+60% damage to slowed, frozen or marked enemies.', { add: { debuffBonus: 0.6 } }),
        up('Ion Lance', 760, 'Single massive bolt: x4 damage, ignores 60% armor.', { set: { chains: 1 }, mul: { damage: 4, fireRate: 1.3 }, add: { armorPierce: 0.6 } }),
      ] },
    ],
  },
  flak: {
    id: 'flak', name: 'Flak Battery', role: 'Anti-air', strong: 'Drones, gunships, kamikazes', weak: 'Can’t hit ground (base)',
    kind: 'projectile', color: 0x7a6a4a, accent: 0xffe08a, cost: 110, projectileSpeed: 750, defaultTargeting: 'first', limit: 6,
    base: { hp: 130, damage: 14, range: 155, fireRate: 1.3, splash: 40, damageType: 'explosive', hitsAir: true, hitsGround: false },
    paths: [
      { name: 'Flak Burst', blurb: 'Clear the skies', tiers: [
        up('Bigger Bursts', 60, '+15 splash radius, +4 damage.', { add: { splash: 15, damage: 4 } }),
        up('Heavy Flak', 120, '+10 damage.', { add: { damage: 10 } }),
        up('Proximity Fuze', 320, '+50% fire rate.', { mul: { fireRate: 1.5 } }),
        up('Sky Fortress', 700, 'Fires at 3 targets, +30% damage.', { add: { multishot: 2 }, mul: { damage: 1.3 } }),
      ] },
      { name: 'Dual-Purpose', blurb: 'Ground support and defence', tiers: [
        up('Tall Mount', 50, '+30 range, +3 damage.', { add: { range: 30, damage: 3 } }),
        up('Ground Mode', 130, 'Can also shoot ground enemies.', { set: { hitsGround: true } }),
        up('Interceptor', 300, 'Shoots down enemy rockets, grenades and shells.', { add: { intercept: 0.8 } }),
        up('Radar Station', 560, 'Detects stealth; towers within 160 see stealth too.', { set: { detect: true, auraDetect: true }, add: { auraRadius: 160, intercept: 0.6 } }),
      ] },
    ],
  },
  relay: {
    id: 'relay', name: 'Command Relay', role: 'Support', strong: 'Boosts and heals nearby towers', weak: 'No attack of its own',
    kind: 'support', color: 0x4a7fb5, accent: 0xbfe0ff, cost: 150, defaultTargeting: 'first', limit: 3,
    base: { hp: 150, range: 130, auraRadius: 130, auraDamage: 0.15, auraRepair: 3 },
    paths: [
      { name: 'Logistics', blurb: 'Make every gun better', tiers: [
        up('Ammo Supply', 85, 'Nearby towers fire 10% faster.', { add: { auraRate: 0.1 } }),
        up('Fire Control', 135, 'Nearby towers +10% more damage.', { add: { auraDamage: 0.1 } }),
        up('Spotting Net', 350, 'Nearby towers +12% range; aura +20.', { add: { auraRange: 0.12, auraRadius: 20, range: 20 } }),
        up('Command Post', 800, 'Nearby towers +15% damage and +10% rate more.', { add: { auraDamage: 0.15, auraRate: 0.1 } }),
      ] },
      { name: 'Engineering', blurb: 'Keep the line standing', tiers: [
        up('Repair Crew', 70, 'Heals 4 more HP/s.', { add: { auraRepair: 4 } }),
        up('Sensor Mast', 110, 'Nearby towers can see stealth.', { set: { auraDetect: true } }),
        up('Field Armor', 300, 'Nearby towers take 25% less damage.', { add: { auraArmor: 0.25 } }),
        up('Hardened Grid', 600, 'Nearby towers can’t be stunned; heals 6 more HP/s.', { set: { auraEmpImmune: true }, add: { auraRepair: 6 } }),
      ] },
    ],
  },
  railgun: {
    id: 'railgun', name: 'Railgun', role: 'Heavy line piercer', strong: 'Armor, bosses, lines of enemies', weak: 'Very expensive, slow, ground only',
    kind: 'rail', color: 0x3d4a5c, accent: 0x7fe7ff, cost: 400, defaultTargeting: 'strong', limit: 3,
    base: { hp: 260, damage: 260, range: 270, fireRate: 0.33, lineWidth: 18, armorPierce: 1, damageType: 'energy' },
    paths: [
      { name: 'Capacitor Bank', blurb: 'Raw power', tiers: [
        up('Coolant', 170, '+20% fire rate.', { mul: { fireRate: 1.2 } }),
        up('Bigger Bank', 300, '+150 damage.', { add: { damage: 150 } }),
        up('Hypervelocity', 700, '+30% damage, wider beam, +40 range.', { mul: { damage: 1.3 }, add: { lineWidth: 10, range: 40 } }),
        up('Annihilator', 1500, '+80% damage, +50% vs bosses.', { mul: { damage: 1.8 }, add: { bossBonus: 0.5 } }),
      ] },
      { name: 'Targeting Suite', blurb: 'Hit anything', tiers: [
        up('Thermal Scope', 130, 'Detects stealth.', { set: { detect: true } }),
        up('Skytrack', 210, 'Can hit flying enemies.', { set: { hitsAir: true } }),
        up('Magnetic Drag', 450, 'Everything hit is slowed 40% for 1.2s.', { set: { slow: 0.6, slowDuration: 1.2 } }),
        up('Twin Rails', 1200, 'Fires a second beam at another target.', { add: { multishot: 1 } }),
      ] },
    ],
  },
  depot: {
    id: 'depot', name: 'Supply Depot', role: 'Makes cash', strong: 'Pays out after every wave', weak: 'No attack; costs early defense',
    kind: 'income', color: 0x8a7a4a, accent: 0x7ee08a, cost: 200, defaultTargeting: 'first', limit: 6,
    base: { hp: 140, range: 110, income: 45 },
    paths: [
      { name: 'Trade', blurb: 'Bigger payouts', tiers: [
        up('Bigger Crates', 150, '+30 cash per wave.', { add: { income: 30 } }),
        up('Supply Contract', 300, '+45 cash per wave.', { add: { income: 45 } }),
        up('Trade Hub', 650, '+90 cash per wave.', { add: { income: 90 } }),
        up('War Bonds', 1300, '+180 cash per wave.', { add: { income: 180 } }),
      ] },
      { name: 'Salvage', blurb: 'Cash from kills nearby', tiers: [
        up('Salvage Crew', 120, 'Enemies killed in range pay 25% more.', { add: { bounty: 0.25 } }),
        up('Fortified Yard', 160, '+100% HP, +15 cash per wave.', { mul: { hp: 2 }, add: { income: 15 } }),
        up('Scrap Market', 420, 'Kills in range pay 60% more; +40 range.', { add: { bounty: 0.35, range: 40 } }),
        up('Bounty Office', 900, 'Kills in range pay double; +40 range, +40 cash per wave.', { add: { bounty: 0.4, range: 40, income: 40 } }),
      ] },
    ],
  },
  garage: {
    id: 'garage', name: 'Motor Pool', role: 'Sends units down the road', strong: 'Blocking crowds, fast units, buying time', weak: 'Bosses run units over',
    kind: 'summon', color: 0x5a6a4a, accent: 0xffd27a, cost: 300, defaultTargeting: 'first', limit: 3,
    base: { hp: 180, range: 130, damage: 8, fireRate: 2, unitRange: 110, unitHp: 120, unitSpeed: 55, unitEvery: 7, unitMax: 2, unitRam: 15 },
    paths: [
      { name: 'Armor Column', blurb: 'Heavier vehicles', tiers: [
        up('Armored Jeeps', 140, 'Units +80 HP, +4 damage.', { add: { unitHp: 80, damage: 4 } }),
        up('Halftracks', 260, 'Units +120 HP, ignore 30% armor, ram harder.', { add: { unitHp: 120, armorPierce: 0.3, unitRam: 15 } }),
        up('Light Tanks', 650, 'Tank shells: +30 damage, splash, 500 HP.', { add: { unitHp: 300, damage: 30, splash: 40, unitRam: 20 }, mul: { fireRate: 0.5 }, set: { damageType: 'explosive' } }),
        up('Siege Tanks', 1400, 'Heavy tanks: 1100 HP, double damage, can stand up to bosses.', { add: { unitHp: 600, unitRam: 50 }, mul: { damage: 2 } }),
      ] },
      { name: 'Rapid Deployment', blurb: 'More units, more often', tiers: [
        up('Fast Turnaround', 120, 'Deploys 30% more often.', { mul: { unitEvery: 0.7 } }),
        up('Extra Crews', 230, '+1 unit at a time; units +3 damage.', { add: { unitMax: 1, damage: 3 } }),
        up('AA Jeeps', 520, 'Units hit flying enemies and see stealth; fire 50% faster.', { set: { hitsAir: true, detect: true }, mul: { fireRate: 1.5 } }),
        up('Strike Team', 1100, '+2 units at a time, deploys twice as often, +6 damage.', { add: { unitMax: 2, damage: 6 }, mul: { unitEvery: 0.5 } }),
      ] },
    ],
  },
  heli: {
    id: 'heli', name: 'Chopper Pad', role: 'A helicopter you can move anywhere', strong: 'Covering gaps, chasing leaks, any spot on the map', weak: 'Low damage for its price until upgraded',
    kind: 'air', color: 0x4e5a66, accent: 0x9fd8ff, cost: 300, defaultTargeting: 'first', limit: 2,
    base: { hp: 220, range: 110, damage: 12, fireRate: 3, unitSpeed: 120 },
    paths: [
      { name: 'Gunship', blurb: 'More firepower', tiers: [
        up('Heavy Guns', 200, '+5 damage, ignores 20% armor.', { add: { damage: 5, armorPierce: 0.2 } }),
        up('Rocket Pods', 420, 'Rockets: +8 damage and small splash.', { add: { damage: 8, splash: 35 } }),
        up('Guided Missiles', 950, '+30 damage, +50% vs bosses, a bit slower.', { add: { damage: 30, bossBonus: 0.5 }, mul: { fireRate: 0.8 } }),
        up('Attack Gunship', 1900, 'Double damage and fires at two targets.', { mul: { damage: 2 }, add: { multishot: 1 } }),
      ] },
      { name: 'Avionics', blurb: 'Faster, sees more', tiers: [
        up('Turbo Rotors', 150, 'Flies 60% faster, +15 range.', { add: { unitSpeed: 72, range: 15 } }),
        up('Thermal Sight', 300, 'Sees stealth enemies.', { set: { detect: true } }),
        up('Flares and AA', 750, 'Hits flying enemies (+50% vs air) and fires 40% faster.', { set: { hitsAir: true }, add: { airBonus: 0.5 }, mul: { fireRate: 1.4 } }),
        up('Air Superiority', 1500, '+40 range, fires 50% faster, +6 damage.', { add: { range: 40, damage: 6 }, mul: { fireRate: 1.5 } }),
      ] },
    ],
  },
};

/** Tower categories for the Armory and Loadout, from first unlocks to Gem towers. */
export interface TowerCategory { id: string; name: string; blurb: string; color: number; towers: TowerId[] }
export const TOWER_CATEGORIES: TowerCategory[] = [
  { id: 'beginner', name: 'Beginner', blurb: 'Ranks 1-7. Cheap basics that answer air, stealth and armor.', color: 0x3c7a4a, towers: ['rifle', 'mortar', 'flak', 'marksman', 'cryo'] },
  { id: 'intermediate', name: 'Intermediate', blurb: 'Ranks 8-14. Specialists, income and healing.', color: 0x3d4a78, towers: ['breacher', 'depot', 'gatling', 'tesla', 'hospital'] },
  { id: 'advanced', name: 'Advanced', blurb: 'Ranks 16-23. Units, buffs, air support and the Railgun.', color: 0x7a3c46, towers: ['garage', 'relay', 'heli', 'railgun'] },
  { id: 'expert', name: 'Expert', blurb: 'Ranks 26-28. Expensive late-game towers.', color: 0x8a5a1a, towers: ['missile', 'sonic'] },
  { id: 'gem', name: 'Hardcore (Gem)', blurb: 'Ranks 15-25, bought with Gems from Nightmare.', color: 0x6a3a9a, towers: ['inferno', 'howitzer', 'aegisgen', 'pulse'] },
];
export const categoryOf = (id: TowerId): TowerCategory => TOWER_CATEGORIES.find((c) => c.towers.includes(id))!;

export const TOWER_ORDER: TowerId[] = ['rifle', 'gatling', 'breacher', 'mortar', 'marksman', 'cryo', 'tesla', 'flak', 'relay', 'railgun', 'depot', 'garage', 'heli', 'inferno', 'howitzer', 'pulse', 'hospital', 'aegisgen', 'missile', 'sonic'];
