/**
 * Thin wrapper over the claude.ai page "room" capability (real-time messages between
 * people who have the page open). Outside claude.ai it resolves to null, unless the URL
 * has ?mockroom, which uses a BroadcastChannel stand-in so two tabs can test co-op locally.
 */
export interface Peer { id: string; you: boolean; state: Record<string, unknown> }
export interface Channel {
  emit(topic: string, data: unknown): void;
  on(topic: string, fn: (data: unknown) => void): void;
  presence(patch: Record<string, unknown>): void;
  /** Returns a function that stops listening. */
  onPeers(fn: (peers: Peer[]) => void): () => void;
  leave(): void;
}
export interface Lobby extends Channel { join(name: string): Promise<Channel | null> }

/** Unique id for this tab, stamped on every message so our own echoes can be ignored. */
export const CLIENT_ID = Math.random().toString(36).slice(2, 10);

type RawRoom = {
  emit(t: string, d: unknown): unknown; on(t: string, fn: (...a: unknown[]) => void): unknown;
  presence(p: unknown): unknown; onPeers(fn: (p: unknown) => void): unknown; leave?(): unknown; join?(n: string): Promise<RawRoom> | RawRoom;
};

function normPeers(raw: unknown): Peer[] {
  // The platform delivers a change object { peers, joined, left, updated }.
  const r = raw as { peers?: unknown } | null;
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(r?.peers) ? (r!.peers as unknown[]) : [];
  return list.map((p: any, i) => {
    const state = (p?.presence ?? p?.state ?? {}) as Record<string, unknown>;
    // sameTab, not isMe: one person testing on two of their own devices must still see two peers.
    return { id: String(p?.peer ?? p?.id ?? i), you: !!(p?.sameTab ?? p?.you), state: state && typeof state === 'object' ? state : {} };
  });
}

/** Unwraps whatever shape the platform delivers to the payload we sent (always an object with `__il`). */
function unwrap(args: unknown[]): unknown {
  for (const a of args) {
    if (a && typeof a === 'object') {
      if ('__il' in (a as object)) return a;
      const d = (a as { data?: unknown; payload?: unknown }).data ?? (a as { payload?: unknown }).payload;
      if (d && typeof d === 'object' && '__il' in (d as object)) return d;
    }
  }
  return null;
}

function wrap(raw: RawRoom): Channel {
  return {
    emit: (t, d) => { try { const r = raw.emit(t, d) as Promise<unknown> | undefined; r?.catch?.(() => {}); } catch { /* dropped */ } },
    on: (t, fn) => { raw.on(t, (...a: unknown[]) => { const d = unwrap(a); if (d) fn(d); }); },
    presence: (p) => { try { const r = raw.presence(p) as Promise<unknown> | undefined; r?.catch?.(() => {}); } catch { /* ignored */ } },
    onPeers: (fn) => { try { const off = raw.onPeers((p) => fn(normPeers(p))); return typeof off === 'function' ? (off as () => void) : () => {}; } catch { return () => {}; } },
    leave: () => { try { raw.leave?.(); } catch { /* ignored */ } },
  };
}

let lobby: Promise<Lobby | null> | null = null;

export function getLobby(): Promise<Lobby | null> {
  if (lobby) return lobby;
  lobby = (async () => {
    if (new URLSearchParams(location.search).has('mockroom')) return mockLobby();
    const claude = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    if (!claude?.use) return null;
    try {
      const raw = (await Promise.race([claude.use('room'), new Promise((r) => setTimeout(() => r(null), 12000))])) as RawRoom | null;
      if (!raw || typeof raw.join !== 'function') return null;
      const base = wrap(raw);
      return {
        ...base,
        join: async (name: string) => {
          try { const r = await Promise.race([Promise.resolve(raw.join!(name)), new Promise<null>((res) => setTimeout(() => res(null), 12000))]); return r ? wrap(r) : null; }
          catch { return null; }
        },
      };
    } catch { return null; }
  })();
  return lobby;
}

// ------------------------------------------------------------------ local test stand-in

function mockChannel(name: string): Channel {
  const bc = new BroadcastChannel(`ironline-mock-${name}`);
  const handlers = new Map<string, ((d: unknown) => void)[]>();
  const peers = new Map<string, { state: Record<string, unknown>; seen: number }>();
  let mine: Record<string, unknown> = {};
  let peerFns: ((p: Peer[]) => void)[] = [];
  const publish = () => {
    const now = Date.now();
    for (const [id, p] of peers) if (now - p.seen > 4000) peers.delete(id);
    const list: Peer[] = [{ id: CLIENT_ID, you: true, state: mine }, ...[...peers].map(([id, p]) => ({ id, you: false, state: p.state }))];
    for (const f of peerFns) f(list);
  };
  bc.onmessage = (ev) => {
    const m = ev.data as { k: string; from: string; topic?: string; data?: unknown; state?: Record<string, unknown> };
    if (m.k === 'msg') for (const f of handlers.get(m.topic!) ?? []) f(m.data);
    else if (m.k === 'presence') { peers.set(m.from, { state: m.state ?? {}, seen: Date.now() }); publish(); }
    else if (m.k === 'bye') { peers.delete(m.from); publish(); }
  };
  const beat = setInterval(() => { bc.postMessage({ k: 'presence', from: CLIENT_ID, state: mine }); publish(); }, 1000);
  return {
    emit: (topic, data) => {
      // Same limit as the real room: 4 KiB of JSON per message.
      if (new TextEncoder().encode(JSON.stringify(data)).length > 4096) { console.error('[mockroom] message over 4 KiB on', topic); return; }
      bc.postMessage({ k: 'msg', from: CLIENT_ID, topic, data });
    },
    on: (topic, fn) => { handlers.set(topic, [...(handlers.get(topic) ?? []), fn]); },
    presence: (p) => { mine = { ...mine, ...p }; bc.postMessage({ k: 'presence', from: CLIENT_ID, state: mine }); publish(); },
    onPeers: (fn) => { peerFns.push(fn); setTimeout(publish, 0); return () => { peerFns = peerFns.filter((f) => f !== fn); }; },
    leave: () => { clearInterval(beat); bc.postMessage({ k: 'bye', from: CLIENT_ID }); bc.close(); handlers.clear(); peerFns = []; },
  };
}

function mockLobby(): Lobby {
  const base = mockChannel('lobby');
  return { ...base, join: async (name: string) => mockChannel(name) };
}
