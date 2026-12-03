import type { TowerId } from './towers';

/**
 * Tower abilities: a button (or the R key) on a tower that has tier 3 on either path.
 * Each one has a cooldown and is stronger once that path reaches tier 4.
 */
export type AbilityKind =
  | 'boost'      // fire-rate multiplier for a few seconds
  | 'blast'      // one big hit on everything in range
  | 'snipe'      // one huge hit on the strongest enemy in range
  | 'freeze'     // freezes everything in range
  | 'overload'   // lightning on everything in range, with a stun
  | 'skyburst'   // big hit on every flying enemy in range
  | 'rally'      // boosts and heals towers in the aura
  | 'airdrop'    // instant cash
  | 'convoy'     // deploys extra units right away
  | 'mend'       // heals towers in the aura by `power` of their max HP
  | 'barrier'    // fills shields in the aura to `power` x their size
  | 'reveal'     // towers within `radius` see stealth for `power` seconds
  | 'markAll'    // marks every enemy in range: +`power` damage taken for `duration` seconds
  | 'guard'      // the tower (or every tower in its aura) takes `power` less damage for `duration` seconds (max 60%)
  | 'stasis'     // towers in the aura can't be stunned for `power` seconds
  | 'bountyBoost'; // kills in range pay `power` x for `duration` seconds

/**
 * Crowd control and defensive abilities are kept for the right moment (stopping a boss wind-up,
 * soaking a rocket volley), so the Activate All button skips them.
 */
export const MANUAL_ABILITY_KINDS: ReadonlySet<AbilityKind> = new Set<AbilityKind>(['freeze', 'overload', 'markAll', 'guard', 'stasis']);

export interface AbilityDef {
  name: string;
  desc: string;
  kind: AbilityKind;
  cooldown: number;
  /** Effect seconds (boost, freeze, rally). */
  duration?: number;
  /** Fire-rate multiplier (boost, rally) or damage multiplier of the tower's own damage (blast, snipe, overload, skyburst). */
  power: number;
  /** Extra power at tier 4, as a multiplier on `power`. */
  top: number;
  /** Blast only: how far it pushes enemies back (default 30). */
  push?: number;
  /** Reveal only: radius of towers that gain detection. */
  radius?: number;
}

/**
 * Abilities belong to an upgrade path: [path A, path B]. Each unlocks at tier 3 of its path.
 * Some towers have a different ability on each path, some only on one path, and plain damage
 * dealers (Rifle, Railgun, Chopper Pad) have none.
 */
type Pair = [AbilityDef | null, AbilityDef | null];
const ab = (name: string, desc: string, kind: AbilityKind, cooldown: number, power: number, top: number, duration?: number): AbilityDef => ({ name, desc, kind, cooldown, power, top, duration });

export const ABILITIES: Partial<Record<TowerId, Pair>> = {
  rifle: [ab('Suppressing Fire', 'Fires twice as fast for 5s.', 'boost', 40, 2, 1.3, 5), { ...ab('Spotter Flare', 'Towers within 160 can see stealth for 6s.', 'reveal', 35, 6, 1.5), radius: 160 }],
  mortar: [ab('Barrage', 'Fires three times as fast for 3s.', 'boost', 40, 3, 1.25, 3), { ...ab('Fire Mission', 'Shells every ground enemy in range for 3x damage and pushes it back.', 'blast', 45, 3, 1.4), push: 50 }],
  flak: [ab('Skyburst', 'A 4x burst on every flying enemy in range.', 'skyburst', 35, 4, 1.4), ab('Flak Curtain', 'Freezes every enemy in range for 1.5s (bosses less).', 'freeze', 45, 1, 1.3, 1.5)],
  marksman: [ab('Called Shot', 'A 4x shot on the strongest enemy in range.', 'snipe', 35, 4, 1.4), ab('Target Designator', 'Marks every enemy in range: +25% damage taken for 5s.', 'markAll', 40, 0.25, 1.4, 5)],
  cryo: [ab('Flash Freeze', 'Freezes every enemy in range for 2s (bosses less).', 'freeze', 45, 1, 1.3, 2), ab('Shatter Pulse', 'Hits everything in range for 1.5x damage and stuns them for 0.8s.', 'overload', 45, 1.5, 1.3, 0.8)],
  breacher: [{ ...ab('Hold the Line', 'Blasts everything in range back, 2x damage.', 'blast', 40, 2, 1.3), push: 30 }, ab('Brace', 'Takes 50% less damage for 6s.', 'guard', 40, 0.5, 1.3, 6)],
  depot: [ab('Supply Drop', 'Pays 0.5x its wave income right now.', 'airdrop', 90, 0.5, 1.6), ab('Scrap Drive', 'Kills in range pay triple for 8s.', 'bountyBoost', 50, 3, 1.3, 8)],
  gatling: [ab('Bullet Storm', 'Fires twice as fast for 5s.', 'boost', 40, 2, 1.3, 5), ab('Flak Sweep', 'A 6x burst on every flying enemy in range.', 'skyburst', 35, 6, 1.4)],
  tesla: [ab('Overload', 'Lightning hits every enemy in range for 1.75x damage and stuns them for 1s.', 'overload', 50, 1.75, 1.3, 1), ab('Static Lock', 'Freezes every enemy in range for 1.5s.', 'freeze', 45, 1, 1.3, 1.5)],
  hospital: [ab('Emergency Surgery', 'Heals every tower in range by 50% at once.', 'mend', 40, 0.5, 1.6), ab('Take Cover', 'Towers in range take 40% less damage for 5s.', 'guard', 50, 0.4, 1.25, 5)],
  garage: [ab('Tank Rush', 'Sends 1 extra heavy unit right now, over the limit.', 'convoy', 45, 1, 2), ab('Convoy', 'Sends 2 extra units right now, over the limit.', 'convoy', 40, 2, 1.5)],
  relay: [ab('Rally', 'Towers in the aura fire 50% faster for 8s and are healed 30%.', 'rally', 50, 1.5, 1.2, 8), ab('Emergency Repair', 'Heals every tower in the aura by 35% at once.', 'mend', 40, 0.35, 1.5)],
  heli: [{ ...ab('Rocket Run', 'Hits everything in range for 3x damage.', 'blast', 40, 3, 1.3), push: 0 }, { ...ab('Thermal Sweep', 'Towers within 200 see stealth for 6s.', 'reveal', 35, 6, 1.5), radius: 200 }],
  railgun: [ab('Overcharge Shot', 'A 3x shot on the strongest enemy in range.', 'snipe', 40, 3, 1.4), { ...ab('Rail Sweep', 'Hits everything in range for 1.5x damage.', 'blast', 45, 1.5, 1.3), push: 0 }],
  missile: [ab('Salvo', 'Fires 2.5 times as fast for 4s.', 'boost', 45, 2.5, 1.2, 4), ab('Lock-On', 'A 5x missile on the strongest enemy in range.', 'snipe', 35, 5, 1.4)],
  sonic: [{ ...ab('Shockwave', 'Blasts everything in range back down the road, 2x damage.', 'blast', 45, 2, 1.3), push: 30 }, ab('Silence', 'Freezes every enemy in range for 1.5s.', 'freeze', 45, 1, 1.3, 1.5)],
  inferno: [ab('Firestorm', 'Engulfs every enemy in range: 3x damage and a 1s stun.', 'overload', 45, 3, 1.3, 1), ab('Blinding Flare', 'Freezes every enemy in range for 1.5s.', 'freeze', 45, 1, 1.3, 1.5)],
  howitzer: [ab('Bombardment', 'Fires 2.5 times as fast for 4s.', 'boost', 50, 2.5, 1.2, 4), ab('Bunker Strike', 'One 6x shell on the strongest enemy in range.', 'snipe', 40, 6, 1.4)],
  pulse: [ab('Overdrive', 'Fires twice as fast for 6s.', 'boost', 40, 2, 1.3, 6), { ...ab('Prism Burst', 'Hits every enemy in range for 3x damage.', 'blast', 45, 3, 1.3), push: 0 }],
  aegisgen: [ab('Barrier Pulse', 'Fills every shield in range to double strength.', 'barrier', 45, 2, 1.5), ab('Stasis Field', 'Towers in range can\'t be stunned for 8s.', 'stasis', 50, 8, 1.3, 8)],
};

/** The ability a tower has with these tiers: the one on whichever path reached tier 3 (only one path can). */
export function abilityFor(type: TowerId, tiers: readonly number[]): { def: AbilityDef; path: 0 | 1 } | null {
  const pair = ABILITIES[type];
  if (!pair) return null;
  for (const p of [0, 1] as const) if (pair[p] && tiers[p] >= ABILITY_TIER) return { def: pair[p]!, path: p };
  return null;
}

/** Tier on either path that unlocks a tower's ability. */
export const ABILITY_TIER = 3;
