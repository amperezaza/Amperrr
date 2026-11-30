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
  | 'convoy';    // deploys extra units right away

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

export const ABILITIES: Record<TowerId, AbilityDef> = {
  rifle: { name: 'Rapid Fire', desc: 'Fires twice as fast for 6s.', kind: 'boost', cooldown: 30, duration: 6, power: 2, top: 1.25 },
  gatling: { name: 'Overheat', desc: 'Full spin and triple fire rate for 5s.', kind: 'boost', cooldown: 35, duration: 5, power: 3, top: 1.2 },
  breacher: { name: 'Breach Charge', desc: 'A blast hits everything in range for 12x damage and throws ground enemies back.', kind: 'blast', cooldown: 30, power: 12, top: 1.5 },
  mortar: { name: 'Barrage', desc: 'Fires four times as fast for 3s.', kind: 'boost', cooldown: 40, duration: 3, power: 4, top: 1.25 },
  marksman: { name: 'Called Shot', desc: 'A 6x shot on the strongest enemy in range, through any armor.', kind: 'snipe', cooldown: 25, power: 6, top: 1.5 },
  cryo: { name: 'Flash Freeze', desc: 'Freezes every enemy in range for 2.5s (bosses less).', kind: 'freeze', cooldown: 40, duration: 2.5, power: 1, top: 1.4 },
  tesla: { name: 'Overload', desc: 'Lightning hits every enemy in range for 3x damage and stuns them for 1s.', kind: 'overload', cooldown: 35, duration: 1, power: 3, top: 1.5 },
  flak: { name: 'Skyburst', desc: 'Hits every flying enemy in range for 8x damage.', kind: 'skyburst', cooldown: 30, power: 8, top: 1.5 },
  relay: { name: 'Rally', desc: 'Towers in the aura fire 50% faster for 8s and are healed 30%.', kind: 'rally', cooldown: 45, duration: 8, power: 1.5, top: 1.2 },
  railgun: { name: 'Overcharge', desc: 'Fires six times as fast for 1.6s.', kind: 'boost', cooldown: 40, duration: 1.6, power: 6, top: 1.25 },
  depot: { name: 'Supply Drop', desc: 'Pays one wave of this depot’s cash right now.', kind: 'airdrop', cooldown: 90, power: 1, top: 1.5 },
  garage: { name: 'Convoy', desc: 'Sends 2 extra units right now, over the limit.', kind: 'convoy', cooldown: 40, power: 2, top: 1.5 },
};

/** Tier on either path that unlocks a tower's ability. */
export const ABILITY_TIER = 3;
