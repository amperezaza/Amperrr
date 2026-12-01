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
  | 'barrier';   // fills shields in the aura to `power` x their size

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
}

/**
 * Abilities belong to an upgrade path: [path A, path B]. Each unlocks at tier 3 of its path.
 * Some towers have a different ability on each path, some only on one path, and plain damage
 * dealers (Rifle, Railgun, Chopper Pad) have none.
 */
type Pair = [AbilityDef | null, AbilityDef | null];
const ab = (name: string, desc: string, kind: AbilityKind, cooldown: number, power: number, top: number, duration?: number): AbilityDef => ({ name, desc, kind, cooldown, power, top, duration });

export const ABILITIES: Partial<Record<TowerId, Pair>> = {
  // Different ability on each path
  mortar: [ab('Barrage', 'Fires three times as fast for 3s.', 'boost', 40, 3, 1.25, 3), ab('Fire Mission', 'Shells everything in range for 3x damage and pushes it back.', 'blast', 40, 3, 1.4)],
  relay: [ab('Rally', 'Towers in the aura fire 50% faster for 8s and are healed 30%.', 'rally', 45, 1.5, 1.2, 8), ab('Emergency Repair', 'Heals every tower in the aura by 35% at once.', 'mend', 40, 0.35, 1.5)],
  inferno: [ab('Firestorm', 'Engulfs every enemy in range: 4x damage and a 1s stun.', 'overload', 40, 4, 1.5, 1), ab('Blinding Flare', 'Freezes every enemy in range for 1.5s.', 'freeze', 40, 1, 1.4, 1.5)],
  howitzer: [ab('Bombardment', 'Fires three times as fast for 5s.', 'boost', 45, 3, 1.3, 5), ab('Bunker Strike', 'One 8x shell on the strongest enemy in range.', 'snipe', 30, 8, 1.5)],
  missile: [ab('Salvo', 'Fires three times as fast for 4s.', 'boost', 40, 3, 1.3, 4), ab('Lock-On', 'A 6x missile on the strongest enemy in range.', 'snipe', 25, 6, 1.5)],
  sonic: [ab('Shockwave', 'Blasts everything in range back down the road, 3x damage.', 'blast', 35, 3, 1.5), ab('Silence', 'Freezes every enemy in range for 2s.', 'freeze', 40, 1, 1.4, 2)],
  // Only one path
  gatling: [ab('Bullet Storm', 'Fires twice as fast for 5s.', 'boost', 40, 2, 1.3, 5), null],
  breacher: [null, ab('Hold the Line', 'Blasts everything in range back, 2x damage.', 'blast', 35, 2, 1.5)],
  marksman: [ab('Called Shot', 'A 6x shot on the strongest enemy in range.', 'snipe', 25, 6, 1.5), null],
  cryo: [ab('Flash Freeze', 'Freezes every enemy in range for 2.5s (bosses less).', 'freeze', 40, 1, 1.4, 2.5), null],
  tesla: [ab('Overload', 'Lightning hits every enemy in range for 3x damage and stuns them for 1s.', 'overload', 35, 3, 1.5, 1), null],
  flak: [ab('Skyburst', 'A 4x burst on every flying enemy in range.', 'skyburst', 35, 4, 1.4), null],
  depot: [ab('Supply Drop', 'Pays out 1.5x its wave income right now.', 'airdrop', 60, 1.5, 1.3), null],
  garage: [null, ab('Convoy', 'Sends 2 extra units right now, over the limit.', 'convoy', 40, 2, 1.5)],
  pulse: [ab('Overdrive', 'Fires twice as fast for 6s.', 'boost', 40, 2, 1.3, 6), null],
  hospital: [ab('Emergency Surgery', 'Heals every tower in range by 50% of its health at once.', 'mend', 40, 0.5, 1.6), null],
  aegisgen: [ab('Barrier Pulse', 'Fills every shield in range to double strength.', 'barrier', 45, 2, 1.5), null],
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
