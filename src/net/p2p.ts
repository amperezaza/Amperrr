import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import type { Channel, Peer } from './room';

/**
 * Direct device-to-device co-op for when the claude.ai room isn't there (GitHub Pages, the home-screen app).
 * The two devices find each other through PeerJS's free public matchmaking server using a 6-digit squad
 * code, then talk over a direct WebRTC connection. No account or server of our own. Strict networks
 * (some school or office Wi-Fi) can block the direct connection.
 *
 * For local testing, `?peerhost=127.0.0.1:9000` points at a PeerServer you run yourself.
 */
const PREFIX = 'ironline-sq-';

function options(): PeerOptions {
  const custom = new URLSearchParams(location.search).get('peerhost');
  if (!custom) return { debug: 0 };
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: location.protocol === 'https:' && host !== '127.0.0.1' && host !== 'localhost', debug: 0 };
}

export function newNumericCode(): string { return String(Math.floor(100000 + Math.random() * 900000)); }

type Fn = (d: unknown) => void;

/** A Channel over one PeerJS connection. On the host the connection is swapped when the partner rejoins. */
class P2PChannel implements Channel {
  private conn: DataConnection | null = null;
  private handlers = new Map<string, Fn[]>();
  private peerFns: ((p: Peer[]) => void)[] = [];

  constructor(readonly peer: PeerType) {}

  attach(conn: DataConnection): void {
    if (this.conn && this.conn !== conn) { try { this.conn.close(); } catch { /* already closed */ } }
    this.conn = conn;
    conn.on('data', (raw) => {
      if (this.conn !== conn) return;
      const m = raw as { t?: string; d?: unknown };
      if (!m || typeof m.t !== 'string') return;
      for (const f of this.handlers.get(m.t) ?? []) f(m.d);
    });
    conn.on('close', () => { if (this.conn === conn) { this.conn = null; this.publish(); } });
    this.publish();
  }

  get open(): boolean { return !!this.conn?.open; }

  emit(topic: string, data: unknown): void { if (this.conn?.open) { try { this.conn.send({ t: topic, d: data }); } catch { /* dropped */ } } }
  on(topic: string, fn: Fn): void { this.handlers.set(topic, [...(this.handlers.get(topic) ?? []), fn]); }
  presence(): void { /* no lobby here */ }
  onPeers(fn: (p: Peer[]) => void): () => void { this.peerFns.push(fn); return () => { this.peerFns = this.peerFns.filter((f) => f !== fn); }; }
  leave(): void { try { this.conn?.close(); } catch { /* ignored */ } try { this.peer.destroy(); } catch { /* ignored */ } this.handlers.clear(); this.peerFns = []; }
  private publish(): void { const list: Peer[] = [{ id: 'me', you: true, state: {} }, ...(this.conn ? [{ id: 'partner', you: false, state: {} }] : [])]; for (const f of this.peerFns) f(list); }
}

export type P2PError = 'taken' | 'not-found' | 'network' | 'unavailable';

async function makePeer(id?: string): Promise<PeerType> {
  const { Peer } = await import('peerjs');
  return id ? new Peer(id, options()) : new Peer(options());
}

const errType = (e: unknown): P2PError => {
  const t = (e as { type?: string })?.type;
  return t === 'unavailable-id' ? 'taken' : t === 'peer-unavailable' ? 'not-found' : t === 'browser-incompatible' ? 'unavailable' : 'network';
};

/** Host: registers the squad code and resolves once registered. Partners connect later through `channel`. */
export async function hostSquad(code: string): Promise<{ channel: P2PChannel } | { error: P2PError }> {
  let peer: PeerType;
  try { peer = await makePeer(PREFIX + code); } catch { return { error: 'unavailable' }; }
  return new Promise((resolve) => {
    const channel = new P2PChannel(peer);
    const timer = setTimeout(() => { peer.destroy(); resolve({ error: 'network' }); }, 15000);
    peer.on('open', () => { clearTimeout(timer); resolve({ channel }); });
    peer.on('connection', (conn) => conn.on('open', () => channel.attach(conn)));
    peer.on('error', (e) => { clearTimeout(timer); if (!channel.open) { peer.destroy(); resolve({ error: errType(e) }); } });
    // Keep the code registered if the matchmaking server drops us mid-game.
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch { /* gone */ } }, 1000); });
  });
}

/** Guest: connects to a squad code. */
export async function joinSquad(code: string): Promise<{ channel: P2PChannel } | { error: P2PError }> {
  let peer: PeerType;
  try { peer = await makePeer(); } catch { return { error: 'unavailable' }; }
  return new Promise((resolve) => {
    const channel = new P2PChannel(peer);
    let done = false;
    const finish = (r: { channel: P2PChannel } | { error: P2PError }) => { if (done) return; done = true; clearTimeout(timer); if ('error' in r) peer.destroy(); resolve(r); };
    const timer = setTimeout(() => finish({ error: 'network' }), 20000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => { channel.attach(conn); finish({ channel }); });
      conn.on('error', () => finish({ error: 'network' }));
    });
    peer.on('error', (e) => finish({ error: errType(e) }));
  });
}
