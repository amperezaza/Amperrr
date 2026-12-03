/**
 * Tells listeners (cloud save) that progress was written on this device.
 * Kept in its own module so storage.ts and meta.ts don't import the cloud code.
 */
type Fn = () => void;
const listeners = new Set<Fn>();
let muted = 0;
export function onSaved(fn: Fn): () => void { listeners.add(fn); return () => listeners.delete(fn); }
export function notifySaved(): void { if (!muted) for (const fn of listeners) { try { fn(); } catch { /* listener error */ } } }
/** Runs fn without telling listeners, for writes that come from the cloud itself. */
export function quietly<T>(fn: () => T): T { muted++; try { return fn(); } finally { muted--; } }
