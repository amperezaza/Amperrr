import { DIFFICULTIES, type DifficultyId } from '../config/game';
import { ENEMIES, type EnemyId } from '../config/enemies';
import { TOWERS, TOWER_ORDER, type TowerId } from '../config/towers';
import { notifySaved } from './saveEvents';

/**
 * Progress between matches, saved on this device: coins, rank and XP, unlocked towers, the
 * loadout you take into a match and today's quests.
 * No real money and no random purchases.
 */
/** Lifetime numbers for the Stats page. */
export interface LifetimeStats {
  wins: number; losses: number; kills: number; waves: number; bosses: number; coop: number;
  /** Best wave reached per difficulty. */
  best: Record<string, number>;
  killsBy: Record<string, number>; damageBy: Record<string, number>; builtBy: Record<string, number>;
}
export interface Quest { kind: QuestKind; target: number; progress: number; reward: number; xp: number; arg?: string; done: boolean }
export interface Meta {
  coins: number; earned: number; xp: number; matches: number;
  /** Gems: only Nightmare pays them. */
  gems: number;
  unlocked: TowerId[]; loadout: TowerId[];
  quests: { day: string; list: Quest[] };
  stats: LifetimeStats;
}

// ------------------------------------------------------------------ towers and coins

/** New players start with the Rifle only. Its upgrades cover air, stealth (Recon) and armor (AP Rounds), so it can win Recruit alone. */
export const STARTER_TOWERS: TowerId[] = ['rifle'];
/** Coin price of each locked tower. It can only be bought once you reach its rank. */
export const TOWER_PRICES: Partial<Record<TowerId, number>> = {
  mortar: 500, marksman: 650, flak: 600, cryo: 750, breacher: 900, gatling: 1100, tesla: 1300, depot: 1400, hospital: 1500, relay: 1800, garage: 2000, heli: 2600, railgun: 4000, missile: 5000, sonic: 5500,
};
/**
 * Rank needed before a tower can be bought (v2.4). Counters arrive before the threats they answer get heavy:
 * splash (Mortar) and a sniper for armor, stealth and bosses (Marksman) before Hard opens at rank 5,
 * anti-air (Flak) before the Medium air raids, shield breaking (Tesla) before shielded waves pile up,
 * and income (Depot) only once Hardcore opens. Spacing is uneven on purpose.
 */
export const TOWER_RANKS: Partial<Record<TowerId, number>> = {
  mortar: 2, marksman: 3, flak: 4, cryo: 6, breacher: 7, gatling: 9, tesla: 10, depot: 11, hospital: 13, relay: 15, garage: 17, heli: 20, railgun: 22, missile: 25, sonic: 27,
};
/** Gem towers: bought with Gems (Nightmare only) once their rank is reached. */
export const GEM_PRICES: Partial<Record<TowerId, number>> = { inferno: 100, howitzer: 180, aegisgen: 220, pulse: 300 };
export const GEM_RANKS: Partial<Record<TowerId, number>> = { inferno: 15, howitzer: 18, aegisgen: 20, pulse: 24 };
export const isGemTower = (id: TowerId): boolean => GEM_PRICES[id] !== undefined;
/** Veteran opens at this rank. */
export const VETERAN_RANK = 5;
/** Loadout size, and the rank that adds a sixth slot. */
export const LOADOUT_SLOTS = 5;
export const EXTRA_SLOT_RANK = 12;

/** Armory perks were removed. Coins a save had spent on them are given back once, when it loads. */
const OLD_PERK_PRICES: Record<string, number[]> = {
  cash: [120, 250, 450], armor: [120, 250, 450], refund: [100, 200, 350], charge: [150, 300, 500], xp: [150, 300, 500],
};
export function perkRefund(perks: unknown): number {
  if (!perks || typeof perks !== 'object') return 0;
  let n = 0;
  for (const [id, prices] of Object.entries(OLD_PERK_PRICES)) {
    const lvl = Math.max(0, Math.min(prices.length, Math.floor(Number((perks as Record<string, unknown>)[id]) || 0)));
    for (let i = 0; i < lvl; i++) n += prices[i];
  }
  return n;
}

/** Coins for a finished match: per wave survived, a win bonus and stars (Endless pays by ENDLESS_REWARD instead). Easy pays very little; each harder mode pays much more, so harder modes are the best grind. */
export const COIN_RULES = {
  perWave: { recruit: 1, regular: 4, veteran: 8, hardcore: 13, endless: 0, nightmare: 18 } as Record<DifficultyId, number>,
  win: { recruit: 8, regular: 80, veteran: 210, hardcore: 385, endless: 0, nightmare: 560 } as Record<DifficultyId, number>,
  perStar: 10,
  /** Online co-op pays a little more for playing together. */
  coopMul: 1.2,
};

/**
 * Endless has no win, so its pay grows with the wave reached instead: wave i is worth
 * `base + curve * min(i, cap)^2`. Dying early pays very little; the pay per wave keeps rising
 * until the cap, so one long run always earns more per minute than several short ones
 * (tests/meta.test.ts checks this). Wave 30 pays about a Hard win; past it the curve takes off.
 */
export const ENDLESS_REWARD = { coinBase: 1, coinCurve: 0.05, xpBase: 2, xpCurve: 0.06, capWave: 50 };
function endlessSum(waves: number, base: number, curve: number): number {
  let n = 0;
  for (let i = 1; i <= waves; i++) n += base + curve * Math.min(i, ENDLESS_REWARD.capWave) ** 2;
  return n;
}

export function coinsFor(diff: DifficultyId, waves: number, won: boolean, stars: number, online: boolean): number {
  const base = DIFFICULTIES[diff].endless
    ? endlessSum(waves, ENDLESS_REWARD.coinBase, ENDLESS_REWARD.coinCurve)
    : waves * COIN_RULES.perWave[diff] + (won ? COIN_RULES.win[diff] + stars * COIN_RULES.perStar : 0);
  return Math.round(base * (online ? COIN_RULES.coopMul : 1));
}

/** Gems for a finished match, Nightmare only: one per 3 waves, bonuses for reaching waves 8, 15 and 25, and 10 for a win. */
export function gemsFor(diff: DifficultyId, waves: number, won: boolean, online: boolean): number {
  if (diff !== 'nightmare') return 0;
  return Math.floor(waves / 3) + (waves >= 8 ? 2 : 0) + (waves >= 15 ? 3 : 0) + (waves >= 25 ? 5 : 0) + (won ? 10 : 0) + (online && waves >= 3 ? 1 : 0);
}
export function addGems(n: number): void { if (n > 0) { meta.gems += n; saveMeta(); } }

// ------------------------------------------------------------------ rank and XP

export const MAX_RANK = 30;
/** XP needed to go from `rank` to the next one. */
export const xpToNext = (rank: number): number => 120 + 60 * (rank - 1);
export function rankInfo(xp: number): { rank: number; into: number; need: number } {
  let rank = 1, left = xp;
  while (rank < MAX_RANK && left >= xpToNext(rank)) { left -= xpToNext(rank); rank++; }
  return { rank, into: left, need: rank >= MAX_RANK ? 0 : xpToNext(rank) };
}
export const rank = (): number => rankInfo(meta.xp).rank;
/** Coins paid when reaching a rank. */
export const rankReward = (r: number): number => 40 + 10 * r;

/** XP multiplier per mode: Easy is a poor grind, the hardest modes the best. */
export const XP_MUL: Record<DifficultyId, number> = { recruit: 0.4, regular: 1, veteran: 1.8, hardcore: 2.6, endless: 2, nightmare: 3.4 };

export function xpFor(diff: DifficultyId, waves: number, won: boolean, online: boolean): number {
  if (DIFFICULTIES[diff].endless) return Math.round(endlessSum(waves, ENDLESS_REWARD.xpBase, ENDLESS_REWARD.xpCurve) * (online ? 1.2 : 1));
  const mul = XP_MUL[diff];
  return Math.round((waves * 9 + (won ? 70 : 0)) * mul * (online ? 1.2 : 1));
}

// ------------------------------------------------------------------ daily quests

export type QuestKind = 'win' | 'waves' | 'kills' | 'air' | 'boss' | 'damage' | 'build' | 'coop';
const QUEST_POOL: { kind: QuestKind; make: (r: () => number, owned: TowerId[]) => Omit<Quest, 'progress' | 'done'> }[] = [
  { kind: 'win', make: (r) => { const d = r() < 0.5 ? 'regular' : 'any'; return { kind: 'win', target: 1, arg: d, reward: d === 'regular' ? 120 : 70, xp: 60 }; } },
  { kind: 'waves', make: (r) => { const n = [25, 40, 60][Math.floor(r() * 3)]; return { kind: 'waves', target: n, reward: 40 + n, xp: n }; } },
  { kind: 'kills', make: (r) => { const n = [150, 300, 500][Math.floor(r() * 3)]; return { kind: 'kills', target: n, reward: 30 + n / 5, xp: n / 5 }; } },
  { kind: 'air', make: (r) => { const n = [40, 80][Math.floor(r() * 2)]; return { kind: 'air', target: n, reward: 50 + n / 2, xp: 30 }; } },
  { kind: 'boss', make: () => ({ kind: 'boss', target: 2, reward: 90, xp: 50 }) },
  { kind: 'damage', make: (r, owned) => { const fighters = owned.filter((id) => TOWERS[id].kind !== 'support' && TOWERS[id].kind !== 'income'); const pool = fighters.length ? fighters : ['rifle' as TowerId]; const t = pool[Math.floor(r() * pool.length)]; return { kind: 'damage', target: 20000, arg: t, reward: 80, xp: 40 }; } },
  { kind: 'build', make: (r, owned) => { const pool = owned.length ? owned : ['rifle' as TowerId]; const t = pool[Math.floor(r() * pool.length)]; return { kind: 'build', target: 6, arg: t, reward: 50, xp: 30 }; } },
  { kind: 'coop', make: () => ({ kind: 'coop', target: 1, reward: 100, xp: 60 }) },
];

export function questText(q: Quest): string {
  switch (q.kind) {
    case 'win': return q.arg === 'regular' ? 'Win a match on Regular or Veteran' : 'Win a match on any mode';
    case 'waves': return `Survive ${q.target} waves`;
    case 'kills': return `Defeat ${q.target} enemies`;
    case 'air': return `Shoot down ${q.target} flying enemies`;
    case 'boss': return `Defeat ${q.target} bosses or mini-bosses`;
    case 'damage': return `Deal ${q.target / 1000}k damage with ${TOWERS[q.arg as TowerId]?.name ?? 'a tower'}s`;
    case 'build': return `Build ${q.target} ${TOWERS[q.arg as TowerId]?.name ?? 'tower'}s`;
    case 'coop': return 'Finish an online co-op match';
  }
}

/** Local date as YYYY-MM-DD, so quests roll over at the player's midnight. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Three different quests for a day, the same on every refresh of that day. */
export function questsFor(day: string, owned: TowerId[] = TOWER_ORDER): Quest[] {
  let seed = 0;
  for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const pool = [...QUEST_POOL];
  const out: Quest[] = [];
  while (out.length < 3) {
    const pick = pool.splice(Math.floor(r() * pool.length), 1)[0];
    out.push({ ...pick.make(r, owned), progress: 0, done: false });
  }
  return out.map((q) => ({ ...q, reward: Math.round(q.reward), xp: Math.round(q.xp) }));
}

/** Makes sure today's quests are loaded; yesterday's unfinished ones are replaced. */
export function refreshQuests(now = new Date()): Quest[] {
  const d = today(now);
  if (meta.quests.day !== d) { meta.quests = { day: d, list: questsFor(d, TOWER_ORDER.filter(isUnlocked)) }; saveMeta(); }
  return meta.quests.list;
}

// ------------------------------------------------------------------ match results

/** What one finished match did, for XP, coins and quest progress. */
export interface MatchReport {
  difficulty: DifficultyId; won: boolean; waves: number; stars: number; online: boolean;
  kills: number; killsBy: Partial<Record<EnemyId, number>>; damageBy: Partial<Record<TowerId, number>>; builtBy: Partial<Record<TowerId, number>>;
}
export interface MatchRewards { gems: number; coins: number; xp: number; rankBefore: number; rankAfter: number; rankCoins: number; questsDone: Quest[] }

export function recordMatch(r: MatchReport, now = new Date()): MatchRewards {
  const quests = refreshQuests(now);
  const rankBefore = rank();
  let coins = coinsFor(r.difficulty, r.waves, r.won, r.stars, r.online);
  let xp = xpFor(r.difficulty, r.waves, r.won, r.online);
  const sum = (o: Partial<Record<string, number>>, keep: (k: string) => boolean) => Object.entries(o).reduce((s, [k, v]) => s + (keep(k) ? v ?? 0 : 0), 0);
  const questsDone: Quest[] = [];
  for (const q of quests) {
    if (q.done) continue;
    let add = 0;
    switch (q.kind) {
      case 'win': add = r.won && (q.arg !== 'regular' || r.difficulty !== 'recruit') ? 1 : 0; break;
      case 'waves': add = r.waves; break;
      case 'kills': add = r.kills; break;
      case 'air': add = sum(r.killsBy, (k) => !!ENEMIES[k as EnemyId]?.flying); break;
      case 'boss': add = sum(r.killsBy, (k) => !!(ENEMIES[k as EnemyId]?.boss || ENEMIES[k as EnemyId]?.miniBoss)); break;
      case 'damage': add = Math.round(r.damageBy[q.arg as TowerId] ?? 0); break;
      case 'build': add = r.builtBy[q.arg as TowerId] ?? 0; break;
      case 'coop': add = r.online ? 1 : 0; break;
    }
    q.progress = Math.min(q.target, q.progress + add);
    if (q.progress >= q.target) { q.done = true; coins += q.reward; xp += q.xp; questsDone.push(q); }
  }
  meta.xp += xp;
  meta.matches++;
  const st = meta.stats, add = (to: Record<string, number>, from: Partial<Record<string, number>>) => { for (const [k, v] of Object.entries(from)) to[k] = Math.round((to[k] ?? 0) + (v ?? 0)); };
  if (r.won) st.wins++; else st.losses++;
  st.kills += r.kills; st.waves += r.waves; if (r.online) st.coop++;
  st.bosses += sum(r.killsBy, (k) => !!(ENEMIES[k as EnemyId]?.boss || ENEMIES[k as EnemyId]?.miniBoss));
  st.best[r.difficulty] = Math.max(st.best[r.difficulty] ?? 0, r.waves);
  add(st.killsBy, r.killsBy); add(st.damageBy, r.damageBy); add(st.builtBy, r.builtBy);
  const rankAfter = rank();
  let rankCoins = 0;
  for (let k = rankBefore + 1; k <= rankAfter; k++) rankCoins += rankReward(k);
  addCoins(coins + rankCoins);
  const gems = gemsFor(r.difficulty, r.waves, r.won, r.online);
  meta.gems += gems;
  saveMeta();
  return { gems, coins, xp, rankBefore, rankAfter, rankCoins, questsDone };
}

// ------------------------------------------------------------------ storage

export const META_KEY = 'ironline:meta';
const KEY = META_KEY;
const freshStats = (): LifetimeStats => ({ wins: 0, losses: 0, kills: 0, waves: 0, bosses: 0, coop: 0, best: {}, killsBy: {}, damageBy: {}, builtBy: {} });
function load(): Meta {
  const fresh: Meta = { coins: 0, gems: 0, earned: 0, xp: 0, matches: 0, unlocked: [...STARTER_TOWERS], loadout: [...STARTER_TOWERS], quests: { day: '', list: [] }, stats: freshStats() };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const m = JSON.parse(raw) as Partial<Meta> & { perks?: unknown };
    const valid = (ids: unknown) => (Array.isArray(ids) ? ids : []).filter((id): id is TowerId => typeof id === 'string' && id in TOWERS);
    // Towers an older save had in its loadout (free by rank back then) stay unlocked.
    const unlocked = Array.from(new Set([...STARTER_TOWERS, ...valid(m.unlocked), ...valid(m.loadout)]));
    const quests = m.quests && typeof m.quests.day === 'string' && Array.isArray(m.quests.list) ? m.quests : fresh.quests;
    return {
      coins: Math.max(0, Number(m.coins) || 0) + perkRefund(m.perks), gems: Math.max(0, Math.floor(Number(m.gems) || 0)), earned: Math.max(0, Number(m.earned) || 0), xp: Math.max(0, Number(m.xp) || 0), matches: Math.max(0, Number(m.matches) || 0),
      unlocked,
      // Saves from before loadouts: take the first owned towers.
      loadout: valid(m.loadout).length ? Array.from(new Set(valid(m.loadout))) : TOWER_ORDER.filter((id) => unlocked.includes(id)).slice(0, LOADOUT_SLOTS),
      quests,
      stats: readStats(m.stats),
    };
  } catch { return fresh; }
}

/** Lifetime stats from a save, with anything missing or malformed reset. */
function readStats(raw: unknown): LifetimeStats {
  const out = freshStats();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of ['wins', 'losses', 'kills', 'waves', 'bosses', 'coop'] as const) out[k] = Math.max(0, Math.floor(Number(r[k]) || 0));
  for (const k of ['best', 'killsBy', 'damageBy', 'builtBy'] as const) {
    const o = r[k];
    if (o && typeof o === 'object') for (const [key, v] of Object.entries(o as Record<string, unknown>)) { const n = Number(v); if (Number.isFinite(n) && n > 0) out[k][key] = Math.floor(n); }
  }
  return out;
}

export const meta: Meta = load();
export function saveMeta(): void { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* storage unavailable */ } notifySaved(); }
/** Re-reads progress from storage (after the cloud save replaced it). */
export function reloadMeta(): void { Object.assign(meta, load()); }

export function isUnlocked(id: TowerId): boolean { return meta.unlocked.includes(id); }
/** Rank reached for this tower, so it can be bought. */
export function rankReady(id: TowerId): boolean { return rank() >= (TOWER_RANKS[id] ?? GEM_RANKS[id] ?? 1); }
/** Rank a tower needs before it can be bought. */
export const towerRank = (id: TowerId): number => TOWER_RANKS[id] ?? GEM_RANKS[id] ?? 1;
export function addCoins(n: number): void { if (n > 0) { meta.coins += n; meta.earned += n; saveMeta(); } }

export function buyTower(id: TowerId): boolean {
  if (isUnlocked(id) || !rankReady(id)) return false;
  const gems = GEM_PRICES[id], price = TOWER_PRICES[id];
  if (gems !== undefined) {
    if (meta.gems < gems) return false;
    meta.gems -= gems;
  } else {
    if (price === undefined || meta.coins < price) return false;
    meta.coins -= price;
  }
  meta.unlocked.push(id);
  const cur = loadout();
  if (cur.length < loadoutSlots()) meta.loadout = [...cur, id].sort((a, b) => TOWER_ORDER.indexOf(a) - TOWER_ORDER.indexOf(b));
  saveMeta();
  return true;
}

// ------------------------------------------------------------------ loadout

export const loadoutSlots = (): number => LOADOUT_SLOTS + (rank() >= EXTRA_SLOT_RANK ? 1 : 0);

/** The towers you take into a match, in the order of the build keys. Always at least one. */
export function loadout(): TowerId[] {
  const list = meta.loadout.filter(isUnlocked).slice(0, loadoutSlots());
  return list.length ? list : ['rifle'];
}

/** Adds or removes a tower from the loadout. Returns false if the loadout is full or it is locked. */
export function toggleLoadout(id: TowerId): boolean {
  const cur = loadout();
  if (cur.includes(id)) { if (cur.length <= 1) return false; meta.loadout = cur.filter((t) => t !== id); saveMeta(); return true; }
  if (!isUnlocked(id) || cur.length >= loadoutSlots()) return false;
  meta.loadout = [...cur, id].sort((a, b) => TOWER_ORDER.indexOf(a) - TOWER_ORDER.indexOf(b));
  saveMeta();
  return true;
}


// ------------------------------------------------------------------ backup

const BACKUP_PREFIX = 'IRONLINE1:';
const BACKUP_KEYS = [META_KEY, 'ironline:settings', 'ironline:progress'];

/** Everything saved on this device (progress, coins, settings) as one text code. */
export function exportSave(): string {
  const data: Record<string, unknown> = {};
  for (const k of BACKUP_KEYS) { try { const v = localStorage.getItem(k); if (v) data[k] = JSON.parse(v); } catch { /* skip */ } }
  data[META_KEY] = meta;
  return BACKUP_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}

/** Writes a backup code over this device's save. Returns false (and changes nothing) if the code is not valid. Reload afterwards. */
export function importSave(code: string): boolean {
  const c = code.trim().replace(/\s+/g, '');
  if (!c.startsWith(BACKUP_PREFIX)) return false;
  let data: Record<string, unknown>;
  try { data = JSON.parse(decodeURIComponent(escape(atob(c.slice(BACKUP_PREFIX.length))))); } catch { return false; }
  if (!data || typeof data !== 'object' || !data[META_KEY] || typeof data[META_KEY] !== 'object') return false;
  try { for (const k of BACKUP_KEYS) if (data[k] && typeof data[k] === 'object') localStorage.setItem(k, JSON.stringify(data[k])); } catch { return false; }
  notifySaved(); // a signed-in player's cloud save picks up the restored progress
  return true;
}

/** Hard, Hardcore and Endless open at a rank; Easy and Medium are always open. */
export function modeOpen(id: DifficultyId): boolean { return rank() >= (DIFFICULTIES[id]?.rank ?? 1); }
/** The saved difficulty if it exists and is open, otherwise Medium. */
export function openDifficulty(id: string): DifficultyId { return id in DIFFICULTIES && modeOpen(id as DifficultyId) ? id as DifficultyId : 'regular'; }
