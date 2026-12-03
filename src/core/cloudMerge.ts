import type { MapProgress } from './storage';

/** What cloud save stores: progress between matches and map stars. Settings stay per device (graphics differ). */
export interface SaveData {
  meta: Record<string, unknown>;
  progress: Record<string, MapProgress>;
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** How far a save has come: rank XP first, then lifetime coins earned, then matches. */
export function saveScore(d: SaveData | null | undefined): number {
  if (!d?.meta) return -1;
  return num(d.meta.xp) * 1e6 + num(d.meta.earned) + num(d.meta.matches) * 1e-3;
}

/**
 * Combines two saves that both changed since they last matched (for example one device played offline).
 * The save with more progress is kept whole (coins, Gems, quests, stats, loadout), and nothing earned on
 * the other one is lost where it can be added safely: towers bought on either device stay unlocked,
 * and each map keeps its best result and stars.
 */
export function mergeSaves(a: SaveData, b: SaveData): SaveData {
  const [base, other] = saveScore(a) >= saveScore(b) ? [a, b] : [b, a];
  const meta: Record<string, unknown> = { ...base.meta };
  meta.unlocked = Array.from(new Set([...ids(base.meta.unlocked), ...ids(other.meta.unlocked)]));
  const bs = base.meta.stats as { best?: Record<string, number> } | undefined;
  const os = other.meta.stats as { best?: Record<string, number> } | undefined;
  if (bs && os?.best) {
    const best: Record<string, number> = { ...(bs.best ?? {}) };
    for (const [k, v] of Object.entries(os.best)) best[k] = Math.max(num(best[k]), num(v));
    meta.stats = { ...bs, best };
  }
  const progress: Record<string, MapProgress> = { ...other.progress };
  for (const [k, p] of Object.entries(base.progress ?? {})) {
    const q = progress[k];
    progress[k] = q ? { won: !!(p.won || q.won), bestWave: Math.max(num(p.bestWave), num(q.bestWave)), stars: Math.max(num(p.stars), num(q.stars)) } : p;
  }
  return { meta, progress };
}
