import { ENEMIES, type EnemyId, type EnemyMod } from './enemies';

export interface SpawnGroup {
  enemy: EnemyId;
  count: number;
  /** Seconds between spawns in this group. */
  interval: number;
  /** Seconds after wave start before the first spawn. */
  delay: number;
  /** Extra health multiplier for this group (stacks with wave scaling). */
  hpMul?: number;
  /** Traits put on every enemy of the group (hidden, armored, shielded, elite). */
  mods?: EnemyMod[];
}
export interface WaveDef {
  title?: string;
  /** One-line hint shown in the wave preview: what this wave tests. */
  hint?: string;
  groups: SpawnGroup[];
  /** Extra groups added on Veteran: a harder composition, not just more health. */
  elite?: SpawnGroup[];
}

const g = (enemy: EnemyId, count: number, interval: number, delay = 0, hpMul?: number, mods?: EnemyMod[]): SpawnGroup => ({ enemy, count, interval, delay, hpMul, mods });
/** A group with trait modifiers (hidden, armored, shielded, elite). */
const m = (mods: EnemyMod[], enemy: EnemyId, count: number, interval: number, delay = 0): SpawnGroup => g(enemy, count, interval, delay, undefined, mods);
const w = (groups: SpawnGroup[], title?: string, hint?: string, elite?: SpawnGroup[]): WaveDef => ({ groups, title, hint, elite });

/**
 * 30 waves. 1-6 teach one threat at a time, 7-13 test specialisation, 14-19 need several
 * counters at once, bosses on 7, 10, 13, 15, 20, 24, 25, 28 and 30. Recruit ends after 20, Regular after 25,
 * Veteran plays all 30 and adds each wave's elite groups. Groups can carry trait mods
 * (hidden, armored, shielded, elite) for TDX-style mixes. Since v2.6.0 some waves come in two pushes
 * with a short lull between them (the later group's delay starts after the first push ends).
 */
export const WAVES: WaveDef[] = [
  w([g('trooper', 8, 1.1)], 'First Contact', 'Basic infantry. Any tower works.'),
  w([g('trooper', 10, 0.9), g('raider', 5, 0.8, 14)], 'Fast Movers', 'Raiders are fast: cover the road early.', [g('raider', 2, 0.8, 10)]),
  w([g('trooper', 8, 0.8), g('drone', 8, 0.5, 4)], 'Eyes in the Sky', 'Drones FLY: Mortar, Breacher and Cryo can’t hit them.', [g('kamikaze', 3, 1.5, 6)]),
  w([g('trooper', 6, 0.9), g('sapper', 4, 1.6, 3)], 'Sapper Squad', 'Sappers stun towers up close. Kill them before they reach your guns.', [g('grenadier', 2, 3, 6)]),
  w([g('bulwark', 4, 2), g('trooper', 8, 0.7, 1)], 'Armor', 'Armor blocks weak hits: use armor pierce, big hits or shred.', [g('bulwark', 2, 2, 8), g('shock', 2, 2, 5)]),
  w([g('ghost', 5, 1.4), g('trooper', 8, 0.8, 2)], 'Stealth Operation', 'Ghosts are invisible without detection (Marksman, Recon, Sensor Mast).', [g('ghost', 3, 1, 9)]),
  w([g('walker', 1, 1), g('trooper', 10, 0.8, 2)], 'Siege Walker', 'Mini-boss with artillery. Interceptors and spacing help.', [g('sapper', 4, 1.2, 4)]),
  w([g('drone', 20, 0.3), g('kamikaze', 6, 1.2, 3), g('medic', 2, 3, 2)], 'Air Raid', 'Heavy air. Gatling, Tesla and Flak shine.', [g('kamikaze', 4, 0.8, 8)]),
  w([g('shock', 6, 1.4), g('raider', 10, 0.5, 13), g('medic', 3, 2.5, 14)], 'Insulated', 'Shock Troopers shrug off Tesla. Bring bullets or explosives.', [g('shock', 4, 1.2, 9)]),
  w([g('warlord', 1, 1), g('trooper', 12, 0.8, 2), g('sapper', 4, 1.5, 6)], 'Warlord', 'Boss that summons raiders. Mix single-target and splash.', [g('rocketeer', 3, 2, 5)]),
  w([g('gunship', 3, 3), g('carrier', 4, 2, 2), g('raider', 10, 0.5, 15)], 'Air Cavalry', 'Armored gunships fly and shoot towers. Carriers release drones.', [g('gunship', 2, 3, 10)]),
  w([g('bulwark', 6, 1.2), g('brute', 2, 3, 4), g('medic', 2, 2, 5), m(['elite'], 'bulwark', 1, 1, 10)], 'Armored Column', 'Lots of armor, and an ELITE APC at the back. Pierce or shred it.', [g('brute', 1, 2, 10), g('shock', 3, 1, 6)]),
  w([g('walker', 1, 1, 0, 1.3), g('rocketeer', 6, 1.6, 3), g('kamikaze', 8, 0.7, 5)], 'Bombardment', 'Everything here attacks towers. Intercept, disarm, and heal with Relays.', [g('grenadier', 4, 1.5, 6)]),
  w([g('ghost', 12, 0.7), g('raider', 18, 0.3, 3), g('sapper', 6, 1.2, 5), m(['hidden', 'armored'], 'trooper', 6, 1, 18)], 'Shadow Raid', 'Fast stealth, plus HIDDEN ARMORED troopers: detection and armor pierce together.', [g('ghost', 6, 0.6, 10)]),
  w([g('walker', 2, 8, 0, 1.4), g('drone', 24, 0.25, 3), g('gunship', 3, 3, 6), g('grenadier', 5, 1.5, 6)], 'Twin Walkers', 'Bosses, air and artillery together.', [g('gunship', 3, 2.5, 12)]),
  w([g('shock', 8, 0.9), g('brute', 3, 2, 3), g('ghost', 8, 0.8, 6), g('medic', 2, 2, 4), g('aegis', 4, 1.5, 5), m(['shielded'], 'drone', 10, 0.4, 7)], 'Resistance', 'Energy-proof, cold-proof, shielded and invisible enemies, and SHIELDED drones.', [g('bulwark', 6, 1, 8)]),
  w([g('raider', 34, 0.22), g('carrier', 8, 1, 5), g('kamikaze', 10, 0.6, 17)], 'Blitz', 'Speed and swarm. Slow them and fill the sky with flak.', [g('raider', 14, 0.25, 12), g('gunship', 3, 2, 8)]),
  w([g('gunship', 6, 1.6), g('bulwark', 8, 1.2, 2), g('ghost', 8, 0.9, 5), g('rocketeer', 3, 2, 8), g('aegis', 4, 1.4, 6), m(['elite'], 'gunship', 2, 3, 10)], 'Steel Rain', 'Armored air and armored ground. No single tower handles this.', [g('gunship', 4, 1.4, 12), g('shock', 6, 1, 6)]),
  w([g('trooper', 20, 0.35), g('raider', 16, 0.35, 4), g('carrier', 5, 1.1, 7), g('grenadier', 5, 1.5, 20), g('rocketeer', 4, 1.6, 21), g('shock', 6, 1, 6)], 'All-Out Assault', 'Everything at once.', [g('gunship', 6, 1.5, 10), g('ghost', 10, 0.6, 5)]),
  w([g('juggernaut', 1, 1), g('bulwark', 6, 1.5, 3), g('raider', 14, 0.45, 8), g('ghost', 8, 0.9, 12), g('gunship', 3, 3, 15)], 'Juggernaut', 'EMP boss: Hardened Grid relays keep towers online.', [g('walker', 1, 1, 20), g('shock', 10, 0.8, 6)]),
  // Regular ends at 25: five more waves after the Juggernaut.
  w([g('aegis', 10, 0.9), g('bulwark', 6, 1.2, 3), g('medic', 3, 2, 4), g('shock', 6, 1, 8)], 'Shield Wall', 'Shielded troopers. Tesla shreds shields; armor pierce does the rest.'),
  w([g('ghost', 14, 0.6), g('aegis', 6, 1, 3), g('raider', 20, 0.3, 5), g('gunship', 3, 2.5, 18)], 'Night Raid', 'Stealth, shields and air at speed.'),
  w([g('walker', 2, 6, 0, 1.5), g('rocketeer', 6, 1.4, 3), g('grenadier', 6, 1.4, 4), g('gunship', 4, 2, 6), g('kamikaze', 10, 0.6, 8)], 'Iron Rain', 'Everything shoots or stuns your towers. Spread out and heal.'),
  w([g('warlord', 1, 1, 0, 1.4), g('aegis', 8, 0.9, 3), g('brute', 3, 2, 4), g('shock', 8, 0.8, 6), g('carrier', 5, 1.2, 8)], 'Last Push', 'An enraged Warlord leads the final assault.'),
  w([g('juggernaut', 1, 1, 0, 1.3), g('warlord', 1, 1, 12), g('aegis', 8, 1, 4), g('gunship', 6, 1.5, 8), g('ghost', 10, 0.7, 10), g('walker', 1, 1, 20)], 'Final Stand', 'Two bosses and everything they bring. Hold the line.'),
  // Veteran only: trait mixes and elite squads.
  w([m(['hidden', 'armored'], 'bulwark', 8, 1.2), m(['hidden'], 'brute', 3, 3, 4), m(['shielded'], 'gunship', 4, 2, 16), g('medic', 3, 2, 3)], 'Phantom Armor', 'HIDDEN ARMORED vehicles and SHIELDED gunships. Detection, pierce and anti-air all at once.'),
  w([m(['elite'], 'shock', 8, 0.9), m(['elite'], 'aegis', 6, 1, 3), m(['elite', 'hidden'], 'ghost', 8, 0.7, 6), g('carrier', 6, 1.2, 18)], 'Elite Guard', 'ELITE squads: almost double health, pay double.'),
  w([g('walker', 2, 6, 0, 1.6), m(['elite'], 'rocketeer', 6, 1.3, 3), m(['elite'], 'grenadier', 6, 1.3, 5), m(['shielded'], 'kamikaze', 12, 0.5, 8)], 'Siege Line', 'Two walkers behind ELITE artillery. Shielded kamikazes go for your towers.'),
  w([m(['shielded', 'armored'], 'gunship', 8, 1.4), m(['shielded'], 'carrier', 6, 1.2, 3), m(['hidden'], 'drone', 30, 0.2, 5), m(['elite'], 'kamikaze', 10, 0.5, 20)], 'Sky Fortress', 'Armored, shielded air and HIDDEN drones. Flak, Gatling and detection.'),
  w([g('juggernaut', 1, 1, 0, 1.5), g('warlord', 1, 1, 10, 1.3), g('walker', 2, 8, 20, 1.3), m(['elite'], 'bulwark', 8, 1, 4), m(['elite', 'hidden'], 'ghost', 10, 0.6, 8), m(['elite', 'shielded'], 'gunship', 6, 1.4, 12)], 'Iron Tide', 'Final wave. Every boss and every elite. Hold the line.'),
];

/**
 * Endless mode, wave n (after the 30-wave campaign): the late-game waves 21-30 come round again,
 * with health still climbing by wave number and more elite, shielded and armored squads as it goes on.
 */
export function endlessWave(n: number): WaveDef {
  const base = WAVES[20 + ((n - 31) % 10 + 10) % 10];
  const extra = n - 30;
  const groups = base.groups.map((grp, i) => {
    if (ENEMIES[grp.enemy].boss || ENEMIES[grp.enemy].miniBoss) return { ...grp };
    const mods = new Set(grp.mods ?? []);
    if (extra >= 5 && i % 2 === 0) mods.add('elite');
    if (extra >= 10 && i % 3 === 1) mods.add('shielded');
    if (extra >= 15) mods.add('armored');
    if (extra >= 20 && i % 2 === 1) mods.add('hidden');
    return { ...grp, count: Math.round(grp.count * (1 + Math.min(1, extra * 0.03))), mods: [...mods] };
  });
  return { title: `Endless ${n}: ${base.title ?? ''}`.trim(), groups };
}

/** The waves a mode plays: the first `count` of the campaign. */
export function campaign(count: number): WaveDef[] { return WAVES.slice(0, count); }

/**
 * Nightmare: its own 30 waves. Unique enemies (Revenants get back up, Hexers weaken towers, Phantom Riders
 * are fast stealth bikes), mini-bosses on 8, 13, 18 and 22, bosses on 15, 25 and 30.
 */
export const NIGHTMARE_WAVES: WaveDef[] = [
  w([g('trooper', 8, 1.1), g('revenant', 3, 2.2, 7)], 'Restless Dead', 'Revenants get back up once. Hit them twice.'),
  w([g('raider', 8, 0.8), g('revenant', 4, 1.6, 5)], 'Riders', 'Fast raiders, then Revenants.'),
  w([g('phantom', 3, 2), g('drone', 8, 0.5, 3), g('trooper', 6, 0.8, 5)], 'Night Riders', 'Phantom Riders are STEALTH bikes. Get detection now.'),
  w([g('hexer', 2, 4), g('bulwark', 3, 2, 2), g('trooper', 10, 0.6, 1)], 'Hex Line', 'Hexers weaken every tower near them. Kill them first.'),
  w([g('sapper', 8, 1), m(['elite'], 'kamikaze', 4, 1.5, 4), g('revenant', 6, 1.2, 15)], 'Sapper Storm', 'Everything here goes for your towers.'),
  w([m(['shielded'], 'drone', 16, 0.4), g('gunship', 2, 3, 4), g('revenant', 6, 1, 6)], 'Shielded Sky', 'SHIELDED drones and gunships.'),
  w([g('walker', 1, 1, 0, 1.2), g('revenant', 8, 1, 3), g('hexer', 2, 4, 5)], 'Walker Escort', 'A Siege Walker with a hexed escort.'),
  w([g('foreman', 1, 1), g('trooper', 12, 0.7, 3), g('revenant', 4, 1.5, 6)], 'The Foreman', 'Mini-boss: builds Field Outposts on the road. Destroy them or they keep sending troops.'),
  w([g('phantom', 8, 1), m(['hidden', 'armored'], 'bulwark', 4, 2, 3), g('medic', 2, 3, 5)], 'Phantom Column', 'Stealth everywhere. Detection and pierce.'),
  w([g('warlord', 1, 1, 0, 1.3), g('revenant', 10, 0.9, 3), g('hexer', 2, 4, 6)], 'The Warlord Returns', 'The Warlord, with an army that will not stay down.'),
  w([g('gunship', 5, 2), g('carrier', 4, 2, 3), m(['elite'], 'drone', 14, 0.4, 16)], 'Dark Skies', 'Heavy air.'),
  w([g('hexer', 3, 3), g('brute', 3, 2, 2), g('shock', 6, 0.9, 4), g('revenant', 8, 0.8, 6)], 'Cursed Ground', 'Four Hexers. Your towers will feel it.'),
  w([g('wraith', 1, 1), g('phantom', 8, 1, 3), g('drone', 16, 0.35, 5)], 'Wraith Engine', 'Mini-boss gunship: vanishes and drains cash. Keep detection and anti-air ready.'),
  w([m(['elite'], 'bulwark', 6, 1.2), m(['elite'], 'shock', 5, 1, 3), g('medic', 2, 2, 5)], 'Elite Column', 'Elite armor all the way down.'),
  w([g('tyrant', 1, 1), g('aegis', 8, 1, 3), g('revenant', 10, 0.8, 6)], 'Iron Tyrant', 'BOSS: summons a royal guard, rockets your best towers, and overcharges its shield when low.'),
  w([g('phantom', 14, 0.6), g('raider', 24, 0.3, 3), m(['elite'], 'kamikaze', 8, 0.7, 16)], 'Night Blitz', 'Speed and stealth. Slow them down.'),
  w([m(['hidden'], 'revenant', 12, 0.8), g('hexer', 4, 3, 3), g('ghost', 10, 0.7, 5), m(['hidden', 'armored'], 'brute', 3, 3, 8)], 'Shadows', 'Everything is hidden.'),
  w([g('colossus', 1, 1), g('rocketeer', 6, 1.5, 3), g('grenadier', 6, 1.5, 5)], 'Siege Colossus', 'Mini-boss: very heavy armor and rocket volleys at your best towers.'),
  w([m(['shielded', 'armored'], 'gunship', 8, 1.4), g('carrier', 6, 1.2, 4), g('phantom', 8, 0.8, 16)], 'Sky Fortress', 'Armored, shielded air.'),
  w([g('juggernaut', 1, 1, 0, 1.2), g('foreman', 1, 1, 15), g('phantom', 10, 0.8, 4), g('hexer', 4, 3, 8)], 'Juggernaut and Foreman', 'Two bosses. Hardened Grid relays and fast outpost clearing.'),
  w([m(['elite'], 'revenant', 16, 0.7), g('aegis', 8, 1, 3), g('medic', 4, 2, 5)], 'Undying', 'Elite Revenants with medics behind them.'),
  w([g('wraith', 2, 10), m(['hidden'], 'drone', 24, 0.3, 3), g('gunship', 4, 2, 6)], 'Twin Engines', 'Two Wraith Engines.'),
  w([g('hexer', 4, 2.5), m(['elite'], 'shock', 7, 0.8, 3), g('bulwark', 6, 1, 5), g('phantom', 8, 0.7, 8)], 'Hex Storm', 'Four Hexers. Long range towers help.'),
  w([g('colossus', 2, 12), g('kamikaze', 12, 0.6, 3), m(['elite'], 'grenadier', 6, 1.4, 6)], 'Colossus Pair', 'Two Siege Colossi.'),
  w([g('sovereign', 1, 1), g('revenant', 14, 0.8, 3), g('phantom', 10, 0.8, 6), g('aegis', 6, 1.2, 9)], 'Hollow Sovereign', 'BOSS: tethered. Direct fire barely hurts it until half health; every enemy that dies near it tears it apart. Stun it to stop Collapse.'),
  w([m(['elite', 'hidden'], 'phantom', 14, 0.6), m(['shielded'], 'revenant', 14, 0.7, 3), g('hexer', 4, 3, 17)], 'Black Tide', 'Hidden elites and shielded dead.'),
  w([g('tyrant', 1, 1, 0, 1.2), g('foreman', 1, 1, 10), g('wraith', 1, 1, 20), m(['elite'], 'aegis', 8, 1, 4)], 'Iron Court', 'The Tyrant brings his court.'),
  w([m(['elite', 'shielded'], 'gunship', 8, 1.3), m(['shielded'], 'carrier', 6, 1.2, 4), m(['hidden'], 'drone', 30, 0.2, 17)], 'Armored Sky', 'The hardest air wave.'),
  w([m(['elite'], 'revenant', 20, 0.5), g('colossus', 1, 1, 6), g('juggernaut', 1, 1, 14), g('hexer', 6, 2, 4)], 'Everything Dies Twice', 'Elite Revenants, a Colossus and a Juggernaut.'),
  w([g('sovereign', 1, 1, 0, 1.2), g('tyrant', 1, 1, 15), g('wraith', 1, 1, 25), g('colossus', 1, 1, 30), m(['elite'], 'phantom', 12, 0.7, 5), m(['elite'], 'aegis', 10, 0.9, 10)], 'Void Court', 'Final wave. Every Nightmare boss at once.'),
];

/** Hardcore's extra unique bosses, added on top of the campaign waves. */
const HARDCORE_EXTRAS: Record<number, SpawnGroup[]> = {
  12: [g('revenant', 6, 1.2, 6)],
  20: [g('foreman', 1, 1, 14)],
  23: [g('hexer', 3, 3, 6)],
  30: [g('tyrant', 1, 1, 25)],
};

/** The waves a difficulty plays. */
export function modeWaves(id: string, count: number): WaveDef[] {
  if (id === 'nightmare') return NIGHTMARE_WAVES.slice(0, count);
  const list = campaign(count);
  if (id !== 'hardcore') return list;
  return list.map((wv, i) => (HARDCORE_EXTRAS[i + 1] ? { ...wv, groups: [...wv.groups, ...HARDCORE_EXTRAS[i + 1]] } : wv));
}

const isBoss = (id: EnemyId) => !!(ENEMIES[id].boss || ENEMIES[id].miniBoss);
export const BOSS_WAVES = WAVES.map((wv, i) => (wv.groups.some((s) => isBoss(s.enemy)) ? i + 1 : 0)).filter(Boolean);

/** True if the wave has a boss or mini-boss in it. */
export function isBossWave(wv: WaveDef | undefined): boolean { return !!wv && wv.groups.some((s) => isBoss(s.enemy)); }
