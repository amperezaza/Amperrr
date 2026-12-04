import { META_KEY, meta, reloadMeta } from './meta';
import { PROGRESS_KEY, allProgress, reloadProgress } from './storage';
import { mergeSaves, type SaveData } from './cloudMerge';
import { FIREBASE_CONFIG, cloudConfigured } from './cloudConfig';
import { onSaved, quietly } from './saveEvents';
import { VERSION } from '../version';

/**
 * Cloud save: sign in with Google and progress follows you to every device.
 *
 * Saves are still written to this device first, so guest play and offline play work as before.
 * When signed in, each save marks the device "dirty" and is pushed to Firestore (saves/{uid}) a few
 * seconds later. Every cloud write bumps a revision number; the device remembers the revision it last
 * matched. On sync:
 *   - cloud unchanged since last match, device changed  -> upload
 *   - cloud changed elsewhere, device unchanged         -> download
 *   - both changed (offline play, first sign-in)        -> merge (mergeSaves: keep the save with more
 *     progress, add towers unlocked and map stars from the other), upload the result
 * Firebase loads only when a player opens Cloud Save or was signed in before, so guests never download it.
 */

export type CloudStatus = 'off' | 'signed-out' | 'loading' | 'syncing' | 'synced' | 'offline' | 'error';
interface LocalCloud {
  uid?: string; name?: string; email?: string;
  /** Cloud revision this device last matched. */
  rev: number;
  /** Device has changes the cloud doesn't. */
  dirty: boolean;
  /** Time of the last successful sync. */
  at?: number;
  /** Account this device was last linked to (kept after sign-out, to spot an account switch). */
  lastUid?: string;
}

const STATE_KEY = 'ironline:cloud';
const PUSH_DELAY = 4000;
const PULL_EVERY = 30_000;

function readState(): LocalCloud {
  try { const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}'); return { rev: Number(s.rev) || 0, dirty: !!s.dirty, uid: s.uid, name: s.name, email: s.email, at: s.at, lastUid: s.lastUid }; } catch { return { rev: 0, dirty: false }; }
}
let state = readState();
function writeState(): void { try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ } }

let status: CloudStatus = cloudConfigured() ? (state.uid ? 'loading' : 'signed-out') : 'off';
let lastError = '';
/** Bumped by every local save, so a sync can tell whether the player saved again while it ran. */
let gen = 0;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let busy: Promise<void> | null = null;
let again = false;

type Listener = (s: CloudStatus) => void;
const statusListeners = new Set<Listener>();
const dataListeners = new Set<() => void>();
/** Called whenever the status changes (for the menu badge and the dialog). */
export function onCloudStatus(fn: Listener): () => void { statusListeners.add(fn); return () => statusListeners.delete(fn); }
/** Called when the cloud replaced progress on this device, so screens showing coins or rank can redraw. */
export function onCloudData(fn: () => void): () => void { dataListeners.add(fn); return () => dataListeners.delete(fn); }
function setStatus(s: CloudStatus, err = ''): void { status = s; lastError = err; for (const fn of statusListeners) { try { fn(s); } catch { /* listener */ } } }

export const cloudStatus = (): CloudStatus => status;
export const cloudError = (): string => lastError;
export const cloudUser = (): { name?: string; email?: string } | null => (state.uid ? { name: state.name, email: state.email } : null);
export const lastSyncAt = (): number | undefined => state.at;

// ------------------------------------------------------------------ Firebase (loaded on demand)

type FB = {
  auth: import('firebase/auth').Auth;
  authMod: typeof import('firebase/auth');
  db: import('firebase/firestore/lite').Firestore;
  fs: typeof import('firebase/firestore/lite');
};
let fbPromise: Promise<FB> | null = null;
/** Firebase once loaded, so sign-in can open its popup with no await in between (Safari on iPad blocks popups opened later). */
let fbLoaded: FB | null = null;
function loadFirebase(): Promise<FB> {
  fbPromise ??= (async () => {
    const [{ initializeApp }, authMod, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]);
    const app = initializeApp(FIREBASE_CONFIG);
    const auth = authMod.initializeAuth(app, {
      persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
      popupRedirectResolver: authMod.browserPopupRedirectResolver,
    });
    const db = fs.getFirestore(app);
    // Finishes a sign-in from an older version that used a full-page redirect.
    authMod.getRedirectResult(auth).catch(() => undefined);
    authMod.onAuthStateChanged(auth, (u) => { void userChanged(u); });
    return { auth, authMod, db, fs };
  })();
  fbPromise.then((f) => { fbLoaded = f; }, () => { fbPromise = null; });
  return fbPromise;
}

/** Loads Firebase ahead of a tap on "Sign in", so the sign-in popup opens inside the tap (Safari blocks it otherwise). */
export function prepareCloud(): Promise<void> {
  if (!cloudConfigured()) return Promise.resolve();
  return loadFirebase().then(() => undefined, (e) => setStatus('offline', String(e?.message ?? e)));
}

async function userChanged(u: import('firebase/auth').User | null): Promise<void> {
  if (!u) {
    if (state.uid) { state = { rev: 0, dirty: false, lastUid: state.uid }; writeState(); }
    setStatus('signed-out');
    return;
  }
  if (state.uid !== u.uid) {
    // New sign-in on this device. Same account as before (or a guest's first sign-in): merge with the cloud.
    // A different account than this device last used: take that account's cloud save as it is.
    const switched = !!state.lastUid && state.lastUid !== u.uid;
    state = { uid: u.uid, rev: switched ? -1 : 0, dirty: !switched, lastUid: u.uid };
  }
  state.name = u.displayName ?? undefined; state.email = u.email ?? undefined;
  writeState();
  await syncNow();
}

/**
 * Opens the Google sign-in popup. Call it straight from a tap, after prepareCloud() finished: the popup is
 * opened in the same tick as the tap, because Safari blocks popups opened after an await.
 * Popup only, never a full-page redirect: the game (github.io) and Firebase's sign-in page (firebaseapp.com)
 * are different sites, and Safari's storage partitioning breaks the redirect flow ("missing initial state").
 */
export function signIn(): Promise<void> {
  const fb = fbLoaded;
  if (!fb) return Promise.reject(new Error('Still loading, tap again in a moment.'));
  const { auth, authMod } = fb;
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const popup = authMod.signInWithPopup(auth, provider);
  setStatus('loading');
  return popup.then(() => undefined, (e) => {
    const code = (e as { code?: string })?.code ?? '';
    const quiet = code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled';
    setStatus(state.uid ? 'error' : 'signed-out', quiet ? '' : friendly(code));
    throw e;
  });
}

export async function signOut(): Promise<void> {
  // Push anything pending first so the other devices get it.
  if (state.uid && state.dirty) await syncNow().catch(() => undefined);
  const { auth, authMod } = await loadFirebase();
  await authMod.signOut(auth);
}

function friendly(code: string): string {
  if (code === 'auth/unauthorized-domain') return 'This website is not on the Firebase authorized domains list yet.';
  if (code === 'auth/network-request-failed') return 'No internet connection.';
  if (code === 'auth/popup-blocked') return 'The sign-in window was blocked. Allow pop-ups for this site (iPad: Settings > Apps > Safari > Block Pop-ups off), then tap Sign in again.';
  if (code === 'auth/operation-not-supported-in-this-environment') return 'Sign-in does not work in this app window. Open the game in Safari and sign in there.';
  if (code === 'auth/operation-not-allowed') return 'Google sign-in is not turned on in Firebase yet.';
  return code ? `Sign-in failed (${code}).` : 'Sign-in failed.';
}

// ------------------------------------------------------------------ sync

function localData(): SaveData {
  return { meta: JSON.parse(JSON.stringify(meta)), progress: JSON.parse(JSON.stringify(allProgress())) };
}
function applyLocal(d: SaveData): void {
  quietly(() => {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(d.meta));
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(d.progress ?? {}));
    } catch { /* storage unavailable: still update memory */ }
    reloadMeta();
    reloadProgress();
  });
  for (const fn of dataListeners) { try { fn(); } catch { /* listener */ } }
}
function parseBlob(blob: unknown): SaveData | null {
  if (typeof blob !== 'string') return null;
  try { const d = JSON.parse(blob) as SaveData; return d && typeof d.meta === 'object' && d.meta ? { meta: d.meta, progress: d.progress ?? {} } : null; } catch { return null; }
}

/** Uploads, downloads or merges right now (see the comment at the top). Safe to call any time. */
export function syncNow(): Promise<void> {
  if (!cloudConfigured() || !state.uid) return Promise.resolve();
  if (busy) { again = true; return busy; }
  clearTimeout(pushTimer);
  busy = (async () => {
    try {
      do { again = false; await syncOnce(); } while (again);
    } finally { busy = null; }
  })();
  return busy;
}

async function syncOnce(): Promise<void> {
  const uid = state.uid;
  if (!uid) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return; }
  setStatus('syncing');
  try {
    const { db, fs, auth } = await loadFirebase();
    if (auth.currentUser?.uid !== uid) { await auth.authStateReady(); if (auth.currentUser?.uid !== uid) return; }
    const ref = fs.doc(db, 'saves', uid);
    const startGen = gen;
    const local = localData();
    const wasDirty = state.dirty;
    let apply = null as SaveData | null;
    let newRev = state.rev;
    await fs.runTransaction(db, async (tx) => {
      apply = null; newRev = state.rev;
      const snap = await tx.get(ref);
      const write = (d: SaveData, rev: number) => {
        tx.set(ref, { blob: JSON.stringify(d), rev, version: VERSION, xp: Math.floor(Number(d.meta.xp) || 0), updatedAt: fs.serverTimestamp() });
        newRev = rev;
      };
      if (!snap.exists()) { write(local, 1); return; }
      const cloudRev = Number(snap.get('rev')) || 0;
      const cloud = parseBlob(snap.get('blob'));
      if (!cloud) { write(local, cloudRev + 1); return; }
      if (cloudRev === state.rev) { if (wasDirty) write(local, cloudRev + 1); return; }
      if (!wasDirty) { apply = cloud; newRev = cloudRev; return; }
      const merged = mergeSaves(local, cloud);
      write(merged, cloudRev + 1);
      apply = merged;
    });
    if (state.uid !== uid) return;
    if (apply) {
      if (gen !== startGen) { again = true; return; } // played on while syncing: try again with the new save
      applyLocal(apply);
    }
    state.rev = newRev;
    state.dirty = gen !== startGen ? true : false;
    state.at = Date.now();
    writeState();
    setStatus('synced');
    if (state.dirty) schedulePush();
  } catch (e) {
    const code = (e as { code?: string })?.code ?? '';
    const offline = code === 'unavailable' || code === 'deadline-exceeded' || (typeof navigator !== 'undefined' && navigator.onLine === false) || /network|fetch/i.test(String((e as Error)?.message ?? ''));
    if (code === 'permission-denied') setStatus('error', 'The cloud refused this save (check the Firestore rules).');
    else setStatus(offline ? 'offline' : 'error', offline ? '' : String((e as Error)?.message ?? e));
  }
}

function schedulePush(): void {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { void syncNow(); }, PUSH_DELAY);
}

/** Pulls from the cloud if the last sync is a while ago (called when the menu opens). */
export function cloudPoke(): void {
  if (state.uid && (state.dirty || !state.at || Date.now() - state.at > PULL_EVERY)) void syncNow();
}

/** Starts cloud save at launch: resumes a signed-in player and pushes every save. Guests load nothing. */
export function initCloud(): void {
  if (!cloudConfigured()) return;
  onSaved(() => {
    gen++;
    if (!state.uid) return;
    if (!state.dirty) { state.dirty = true; writeState(); }
    schedulePush();
  });
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') cloudPoke();
    else if (state.dirty) void syncNow(); // app sent to background: push now
  });
  if (state.uid) void loadFirebase().catch(() => setStatus('offline'));
}
