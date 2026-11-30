import type { DifficultyId } from '../config/game';
import type { TowerId } from '../config/towers';

/**
 * Progress between matches, saved on this device: coins earned from matches, towers unlocked
 * in the Armory, and small permanent perks. No real money, no random boxes.
 */
export interface Meta { coins: number; earned: number; unlocked: TowerId[]; perks: Record<PerkId, number> }
export type PerkId = 'cash' | 'armor';

/** Towers you start with: enough to answer air, stealth and armor. */
export const STARTER_TOWERS: TowerId[] = ['rifle', 'mortar', 'marksman', 'cryo', 'flak'];
/** Coin price of each locked tower. */
export const TOWER_PRICES: Partial<Record<TowerId, number>> = { gatling: 150, breacher: 150, tesla: 250, relay: 300, railgun: 600 };

export interface PerkDef { id: PerkId; name: string; desc: (lvl: number) => string; prices: number[] }
export const PERKS: PerkDef[] = [
  { id: 'cash', name: 'War Chest', desc: (l) => `+${l * 5}% starting cash`, prices: [120, 250, 450] },
  { id: 'armor', name: 'Reinforced Plating', desc: (l) => `+${l * 5}% tower HP`, prices: [120, 250, 450] },
];

/** Coins for a finished match: per wave survived, more on harder modes, a win bonus and stars. */
export const COIN_RULES = {
  perWave: { recruit: 2, regular: 4, veteran: 6 } as Record<DifficultyId, number>,
  win: { recruit: 40, regular: 100, veteran: 200 } as Record<DifficultyId, number>,
  perStar: 10,
  /** Online co-op pays a little more for playing together. */
  coopMul: 1.2,
};

export function coinsFor(diff: DifficultyId, waves: number, won: boolean, stars: number, online: boolean): number {
  const base = waves * COIN_RULES.perWave[diff] + (won ? COIN_RULES.win[diff] + stars * COIN_RULES.perStar : 0);
  return Math.round(base * (online ? COIN_RULES.coopMul : 1));
}

const KEY = 'ironline:meta';
function load(): Meta {
  const fresh: Meta = { coins: 0, earned: 0, unlocked: [...STARTER_TOWERS], perks: { cash: 0, armor: 0 } };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const m = JSON.parse(raw) as Partial<Meta>;
    return {
      coins: Math.max(0, Number(m.coins) || 0), earned: Math.max(0, Number(m.earned) || 0),
      unlocked: Array.from(new Set([...STARTER_TOWERS, ...(Array.isArray(m.unlocked) ? m.unlocked : [])])) as TowerId[],
      perks: { cash: Math.min(3, Number(m.perks?.cash) || 0), armor: Math.min(3, Number(m.perks?.armor) || 0) },
    };
  } catch { return fresh; }
}

export const meta: Meta = load();
export function saveMeta(): void { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* storage unavailable */ } }

export function isUnlocked(id: TowerId): boolean { return meta.unlocked.includes(id); }
export function addCoins(n: number): void { if (n > 0) { meta.coins += n; meta.earned += n; saveMeta(); } }

export function buyTower(id: TowerId): boolean {
  const price = TOWER_PRICES[id];
  if (price === undefined || isUnlocked(id) || meta.coins < price) return false;
  meta.coins -= price; meta.unlocked.push(id); saveMeta();
  return true;
}

export function perkPrice(id: PerkId): number | null { const p = PERKS.find((x) => x.id === id)!; return p.prices[meta.perks[id]] ?? null; }
export function buyPerk(id: PerkId): boolean {
  const price = perkPrice(id);
  if (price === null || meta.coins < price) return false;
  meta.coins -= price; meta.perks[id]++; saveMeta();
  return true;
}

/** Perk multipliers for a solo match. Online co-op ignores perks so both players start even. */
export function perkMods(): { cash: number; hp: number } { return { cash: 1 + meta.perks.cash * 0.05, hp: 1 + meta.perks.armor * 0.05 }; }
