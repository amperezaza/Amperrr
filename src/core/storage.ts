/** Persistent settings and progress (localStorage, fails silently in private mode). */
import { notifySaved } from './saveEvents';
export interface Settings {
  sfx: number; // 0..1
  music: number; // 0..1
  shake: boolean;
  showGrid: boolean;
  /** Last chosen difficulty. */
  difficulty: string;
  /** Wave timer: next wave starts by itself after a countdown. */
  autoWaves: boolean;
  /** 3D battlefield (off = Classic 2D). */
  view3d: boolean;
  /** Fewer pixels, no shadows or antialiasing: for older devices. */
  lowGfx: boolean;
  /** Guided first match: true once finished or skipped, false when replayed from the menu. */
  tutorialDone?: boolean;
}
export interface MapProgress { won: boolean; bestWave: number; stars: number }

const SETTINGS_KEY = 'ironline:settings';
export const PROGRESS_KEY = 'ironline:progress';
const DEFAULTS: Settings = { sfx: 0.7, music: 0.4, shake: true, showGrid: true, difficulty: 'regular', autoWaves: true, view3d: true, lowGfx: false };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}
function save(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export const settings: Settings = load(SETTINGS_KEY, DEFAULTS);
// Classic 2D was removed from Settings: battles are always 3D (2D stays only as a fallback if 3D can't start).
settings.view3d = true;
export function saveSettings(): void { save(SETTINGS_KEY, settings); }

const progress: Record<string, MapProgress> = load(PROGRESS_KEY, {} as Record<string, MapProgress>);
export function getProgress(mapId: string, diff = 'regular'): MapProgress { return progress[`${mapId}:${diff}`] ?? { won: false, bestWave: 0, stars: 0 }; }
export function recordResult(mapId: string, diff: string, won: boolean, wave: number, stars: number): void {
  const p = getProgress(mapId, diff);
  progress[`${mapId}:${diff}`] = { won: p.won || won, bestWave: Math.max(p.bestWave, wave), stars: Math.max(p.stars, stars) };
  save(PROGRESS_KEY, progress);
  notifySaved();
}
/** Every map result, for cloud save. */
export function allProgress(): Record<string, MapProgress> { return progress; }
/** Re-reads map results from storage (after the cloud save replaced them). */
export function reloadProgress(): void {
  for (const k of Object.keys(progress)) delete progress[k];
  Object.assign(progress, load(PROGRESS_KEY, {} as Record<string, MapProgress>));
}

/** 3 stars: lose at most 2 lives; 2 stars: keep at least half. */
export function starsFor(won: boolean, lives: number, startLives: number): number {
  if (!won) return 0;
  if (lives >= startLives - 2) return 3;
  if (lives >= startLives / 2) return 2;
  return 1;
}
