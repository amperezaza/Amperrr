import { CLIENT_ID, getLobby, type Channel } from './room';

let linkCount = 0;

/**
 * One co-op connection between a host and a guest, inside a named room.
 * Messages can be bigger than the room's 4 KiB limit, so each one is split into
 * numbered parts and put back together on arrival. A message with a missing part is
 * dropped: snapshots are absolute, so the next one fixes everything.
 */
export type Role = 'host' | 'guest';
export interface StartInfo { map: string; diff: string; seed: number }

const PART_CHARS = 2400;
const enc = new TextEncoder();

interface Part { __il: 1; from: string; k: string; n: number; i: number; of: number; d: string }

export class NetLink {
  private seq = 0;
  private partial = new Map<string, { n: number; parts: string[]; got: number }>();
  private handlers = new Map<string, ((data: any) => void)[]>();
  /** Time (ms) the other player was last heard from. */
  lastHeard = Date.now();
  private pingTimer: number;
  closed = false;
  /** Stamped on what we send, so our own echoes are ignored. */
  private readonly id = `${CLIENT_ID}-${++linkCount}`;

  constructor(readonly role: Role, readonly code: string, readonly channel: Channel) {
    for (const topic of ['snap', 'cmd', 'hello', 'start', 'ping', 'bye']) {
      channel.on(topic, (raw) => this.receive(topic, raw as Part));
    }
    this.pingTimer = window.setInterval(() => this.send('ping', { r: role }), 1500);
  }

  /** Seconds since the partner was last heard from. */
  get silence(): number { return (Date.now() - this.lastHeard) / 1000; }

  on(kind: string, fn: (data: any) => void): void { this.handlers.set(kind, [...(this.handlers.get(kind) ?? []), fn]); }

  /** Sends a message; returns how many room messages it took. */
  send(kind: string, data: unknown): number {
    if (this.closed) return 0;
    const json = JSON.stringify(data);
    const n = ++this.seq;
    let size = PART_CHARS;
    for (;;) {
      const of = Math.max(1, Math.ceil(json.length / size));
      const parts: Part[] = [];
      for (let i = 0; i < of; i++) parts.push({ __il: 1, from: this.id, k: kind, n, i, of, d: json.slice(i * size, (i + 1) * size) });
      if (size > 200 && parts.some((p) => enc.encode(JSON.stringify(p)).length > 4000)) { size = Math.floor(size / 2); continue; }
      for (const p of parts) this.channel.emit(kind, p);
      return parts.length;
    }
  }

  close(): void {
    if (this.closed) return;
    this.send('bye', {});
    this.closed = true;
    clearInterval(this.pingTimer);
    const ch = this.channel;
    setTimeout(() => ch.leave(), 200);
    this.handlers.clear();
  }

  private receive(topic: string, p: Part): void {
    if (this.closed || !p || p.from === this.id || p.k !== topic || typeof p.d !== 'string') return;
    if (!(p.of >= 1 && p.of <= 64 && p.i >= 0 && p.i < p.of)) return;
    this.lastHeard = Date.now();
    const key = `${p.from}:${p.k}`;
    let buf = this.partial.get(key);
    if (!buf || buf.n !== p.n) {
      if (buf && buf.n > p.n) return; // late part of an older message
      buf = { n: p.n, parts: new Array(p.of), got: 0 };
      this.partial.set(key, buf);
    }
    if (buf.parts[p.i] === undefined) { buf.parts[p.i] = p.d; buf.got++; }
    if (buf.got < p.of) return;
    this.partial.delete(key);
    let data: unknown;
    try { data = JSON.parse(buf.parts.join('')); } catch { return; }
    for (const fn of this.handlers.get(topic) ?? []) fn(data);
  }
}

/** A short code to name the squad's room. Readable letters only. */
export function newSquadCode(): string {
  const A = 'abcdefghjkmnpqrstuvwxyz';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

/** Wraps an already-open channel (the direct device-to-device connection). */
export function linkOver(role: Role, code: string, channel: Channel): NetLink { return new NetLink(role, code, channel); }

export async function openLink(role: Role, code: string): Promise<NetLink | null> {
  const lobby = await getLobby();
  if (!lobby) return null;
  const ch = await lobby.join(`ironline-${code}`);
  return ch ? new NetLink(role, code, ch) : null;
}
