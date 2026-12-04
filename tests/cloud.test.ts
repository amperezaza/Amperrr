import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeSaves, saveScore, type SaveData } from '../src/core/cloudMerge';

/**
 * Cloud save. Firebase is replaced by a small fake (one shared "Firestore" and a fake Google sign-in),
 * and each "device" is a fresh copy of the game modules with its own localStorage, so a test can play on
 * an iPad and a PC and check what each one ends up with.
 */

type Doc = { blob: string; rev: number };
const cloud = new Map<string, Doc>();
const users = { a: { uid: 'uid-a', displayName: 'Player A', email: 'a@example.com' }, b: { uid: 'uid-b', displayName: 'Player B', email: 'b@example.com' } };
let nextUser: { uid: string } = users.a;
let online = true;
let popupCalls = 0;

vi.mock('../src/core/cloudConfig', () => ({ FIREBASE_CONFIG: { apiKey: 'k', authDomain: 'd', projectId: 'p', appId: 'a' }, cloudConfigured: () => true }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => {
  // Each device gets its own auth object (created by initializeAuth on that device).
  return {
    indexedDBLocalPersistence: {}, browserLocalPersistence: {}, browserPopupRedirectResolver: {},
    initializeAuth: () => {
      const g = globalThis as unknown as { __user?: unknown };
      return { currentUser: g.__user ?? null, cbs: [] as ((u: unknown) => void)[], authStateReady: async () => undefined };
    },
    getRedirectResult: async () => null,
    onAuthStateChanged: (auth: { currentUser: unknown; cbs: ((u: unknown) => void)[] }, cb: (u: unknown) => void) => { auth.cbs.push(cb); queueMicrotask(() => cb(auth.currentUser)); },
    GoogleAuthProvider: class { setCustomParameters() {} },
    signInWithPopup: async (auth: { currentUser: unknown; cbs: ((u: unknown) => void)[] }) => {
      popupCalls++; auth.currentUser = nextUser; for (const cb of auth.cbs) cb(nextUser); },
    signInWithRedirect: async () => undefined,
    signOut: async (auth: { currentUser: unknown; cbs: ((u: unknown) => void)[] }) => { auth.currentUser = null; for (const cb of auth.cbs) cb(null); },
  };
});
vi.mock('firebase/firestore/lite', () => ({
  getFirestore: () => ({}),
  doc: (_db: unknown, col: string, id: string) => `${col}/${id}`,
  serverTimestamp: () => Date.now(),
  runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<void>) => {
    if (!online) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    const staged = new Map<string, Doc>();
    await fn({
      get: async (path: string) => { const d = cloud.get(path); return { exists: () => !!d, get: (k: keyof Doc) => d?.[k] }; },
      set: (path: string, data: Doc) => { staged.set(path, { blob: data.blob, rev: data.rev }); },
    });
    for (const [k, v] of staged) cloud.set(k, v);
  },
}));

type Device = {
  store: Map<string, string>;
  meta: typeof import('../src/core/meta');
  storage: typeof import('../src/core/storage');
  cloud: typeof import('../src/core/cloud');
};
const devices: Device[] = [];
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };

/** Makes this device the one the game modules see. */
function use(d: Device): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.localStorage = { getItem: (k: string) => d.store.get(k) ?? null, setItem: (k: string, v: string) => void d.store.set(k, v), removeItem: (k: string) => void d.store.delete(k) };
}
async function device(signedInAs: { uid: string } | null = null, saved?: Map<string, string>): Promise<Device> {
  vi.resetModules();
  const g = globalThis as unknown as Record<string, unknown>;
  g.window ??= { addEventListener: () => undefined };
  g.document ??= { addEventListener: () => undefined, visibilityState: 'visible' };
  g.__user = signedInAs;
  const d = { store: saved ?? new Map<string, string>() } as Device;
  use(d);
  d.meta = await import('../src/core/meta');
  d.storage = await import('../src/core/storage');
  d.cloud = await import('../src/core/cloud');
  d.cloud.initCloud();
  devices.push(d);
  return d;
}
/** Plays a "match" on a device: earns XP and coins, records a map result. */
function play(d: Device, xp: number, coins: number, map = 'm1:regular'): void {
  use(d);
  d.meta.meta.xp += xp;
  d.meta.addCoins(coins);
  const [id, diff] = map.split(':');
  d.storage.recordResult(id, diff, true, 20, 3);
}
const cloudMeta = (uid = 'uid-a') => JSON.parse(cloud.get(`saves/${uid}`)!.blob).meta;

afterEach(() => { vi.useRealTimers(); cloud.clear(); devices.length = 0; online = true; nextUser = users.a; });

describe('cloud save merge', () => {
  const save = (xp: number, coins: number, unlocked: string[], progress: SaveData['progress'] = {}): SaveData => ({ meta: { xp, coins, earned: coins, matches: 1, unlocked, stats: { best: { regular: xp / 10 } } }, progress });
  it('keeps the save with more progress and adds towers and stars from the other', () => {
    const ipad = save(5000, 300, ['rifle', 'mortar'], { 'm1:regular': { won: true, bestWave: 30, stars: 2 } });
    const pc = save(800, 900, ['rifle', 'flak'], { 'm1:regular': { won: false, bestWave: 12, stars: 3 }, 'm2:regular': { won: true, bestWave: 30, stars: 1 } });
    const m = mergeSaves(pc, ipad);
    expect(m.meta.xp).toBe(5000);
    expect(m.meta.coins).toBe(300);
    expect(m.meta.unlocked).toEqual(['rifle', 'mortar', 'flak']);
    expect(m.progress['m1:regular']).toEqual({ won: true, bestWave: 30, stars: 3 });
    expect(m.progress['m2:regular'].won).toBe(true);
    expect((m.meta.stats as { best: Record<string, number> }).best.regular).toBe(500);
    expect(saveScore(ipad)).toBeGreaterThan(saveScore(pc));
  });
});

describe('cloud save sync (fake Firebase)', () => {
  it('a guest keeps playing without Firebase and loses nothing on first sign-in', async () => {
    const ipad = await device();
    play(ipad, 1200, 500);
    expect(ipad.cloud.cloudStatus()).toBe('signed-out');
    expect(cloud.size).toBe(0);
    await expect(ipad.cloud.signIn()).rejects.toThrow(/loading/);
    await ipad.cloud.prepareCloud();
    // Safari on iPad only allows a popup opened in the same tick as the tap: no await before it.
    const pending = ipad.cloud.signIn();
    expect(popupCalls).toBe(1);
    await pending;
    await flush();
    expect(cloudMeta().xp).toBe(1200);
    expect(ipad.cloud.cloudStatus()).toBe('synced');
  });

  it('progress follows the player to a second device, and back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const ipad = await device();
    play(ipad, 3000, 700);
    await ipad.cloud.prepareCloud(); await ipad.cloud.signIn(); await vi.runAllTimersAsync();
    // New PC with no progress: signing in downloads the iPad's save (merge keeps the bigger one).
    const pc = await device();
    await pc.cloud.prepareCloud(); await pc.cloud.signIn(); await vi.runAllTimersAsync();
    use(pc);
    expect(pc.meta.meta.xp).toBe(3000);
    expect(pc.meta.meta.coins).toBe(700);
    // Play on the PC: pushed a few seconds after the save.
    play(pc, 500, 100, 'm2:regular');
    await vi.runAllTimersAsync();
    expect(cloudMeta().xp).toBe(3500);
    // Back on the iPad (it was idle, so it just downloads).
    use(ipad); await ipad.cloud.syncNow(); await vi.runAllTimersAsync();
    expect(ipad.meta.meta.xp).toBe(3500);
    expect(ipad.meta.meta.coins).toBe(800);
    expect(ipad.storage.getProgress('m2', 'regular').won).toBe(true);
  });

  it('offline play is kept and merged when back online', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const ipad = await device();
    await ipad.cloud.prepareCloud(); await ipad.cloud.signIn(); await vi.runAllTimersAsync();
    const pc = await device();
    await pc.cloud.prepareCloud(); await pc.cloud.signIn(); await vi.runAllTimersAsync();
    // iPad offline plays a lot; PC online plays a little and unlocks a tower.
    online = false;
    play(ipad, 4000, 900);
    await vi.runAllTimersAsync();
    expect(ipad.cloud.cloudStatus()).toBe('offline');
    online = true;
    use(pc); pc.meta.meta.unlocked.push('flak'); play(pc, 200, 50, 'm3:regular');
    await vi.runAllTimersAsync();
    // iPad comes back online: both changed, so they merge.
    use(ipad); await ipad.cloud.syncNow(); await vi.runAllTimersAsync();
    expect(ipad.meta.meta.xp).toBe(4000);
    expect(ipad.meta.meta.unlocked).toContain('flak');
    expect(ipad.storage.getProgress('m3', 'regular').won).toBe(true);
    expect(cloudMeta().xp).toBe(4000);
    use(pc); await pc.cloud.syncNow(); await vi.runAllTimersAsync();
    expect(pc.meta.meta.xp).toBe(4000);
  });

  it('signing in after a reload resumes, and a different account gets its own save', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const ipad = await device();
    play(ipad, 900, 100);
    await ipad.cloud.prepareCloud(); await ipad.cloud.signIn(); await vi.runAllTimersAsync();
    // Reload: same storage, Firebase remembers the user.
    const again = await device(users.a, ipad.store);
    await vi.runAllTimersAsync();
    expect(again.cloud.cloudStatus()).toBe('synced');
    expect(again.cloud.cloudUser()?.email).toBe('a@example.com');
    // Player B already has a cloud save; signing in as B on this iPad loads B's save, not a mix.
    cloud.set('saves/uid-b', { rev: 4, blob: JSON.stringify({ meta: { xp: 50, coins: 5, earned: 5, matches: 1, unlocked: ['rifle'], loadout: ['rifle'] }, progress: {} }) });
    await again.cloud.signOut(); await vi.runAllTimersAsync();
    expect(again.cloud.cloudStatus()).toBe('signed-out');
    use(again);
    expect(again.meta.meta.xp).toBe(900); // signing out keeps the device's save
    nextUser = users.b;
    await again.cloud.signIn(); await vi.runAllTimersAsync();
    expect(again.meta.meta.xp).toBe(50);
    expect(cloudMeta('uid-a').xp).toBe(900);
  });
});
