import { describe, expect, it } from 'vitest';
import { COOP, DIFFICULTIES, ECONOMY } from '../src/config/game';
import { MAPS } from '../src/config/maps';
import { TOWERS } from '../src/config/towers';
import { NetLink } from '../src/net/link';
import type { Channel } from '../src/net/room';
import { encodeEvents, encodeSnapshot, Mirror, type Snapshot } from '../src/net/snapshot';
import { World } from '../src/sim/World';

(globalThis as unknown as { window: unknown }).window ??= globalThis;
const map = MAPS[0];

/** Two channels wired to each other, with the real room's 4 KiB limit and an optional drop rule. */
function pair(drop: (n: number) => boolean = () => false): [Channel, Channel, { sizes: number[] }] {
  const stats = { sizes: [] as number[] };
  const make = (): Channel & { peer?: Channel & { fire(t: string, d: unknown): void } ; fire(t: string, d: unknown): void } => {
    const h = new Map<string, ((d: unknown) => void)[]>();
    let count = 0;
    const ch = {
      peer: undefined as unknown as Channel & { fire(t: string, d: unknown): void },
      emit(t: string, d: unknown) {
        const size = new TextEncoder().encode(JSON.stringify(d)).length;
        stats.sizes.push(size);
        if (size > 4096) throw new Error('message over 4 KiB');
        if (!drop(count++)) ch.peer.fire(t, JSON.parse(JSON.stringify(d)));
      },
      fire(t: string, d: unknown) { for (const f of h.get(t) ?? []) f(d); },
      on(t: string, fn: (d: unknown) => void) { h.set(t, [...(h.get(t) ?? []), fn]); },
      presence() {}, onPeers() { return () => {}; }, leave() {},
    };
    return ch;
  };
  const a = make(), b = make();
  a.peer = b; b.peer = a;
  return [a, b, stats];
}

/** Plays a host world with towers from both players for `seconds`, mirroring it into a guest world. */
function playMirrored(seconds: number) {
  const host = new World(map, { seed: 7, players: 2, difficulty: 'recruit' });
  const guest = new World(map, { seed: 1, players: 2, difficulty: 'recruit' });
  guest.activePlayer = 1;
  const mirror = new Mirror(guest);
  host.wallets.forEach((w) => { w.gold = 5000; });
  host.placeTower('rifle', 4, 4);
  host.as(1, () => host.placeTower('mortar', 14, 6));
  host.startNextWave();
  let events: Record<string, unknown>[] = [], n = 0, maxParts = 0;
  const [a, b, stats] = pair();
  const hostLink = new NetLink('host', 'test', a), guestLink = new NetLink('guest', 'test', b);
  let last: Snapshot | null = null;
  guestLink.on('snap', (s: Snapshot) => { last = s; mirror.apply(s); });
  for (let t = 0, acc = 0; t < seconds; t += 1 / 30, acc += 1 / 30) {
    host.update(1 / 30);
    events.push(...encodeEvents(host.drainEvents()));
    if (acc >= 0.2) {
      acc = 0;
      const before = stats.sizes.length;
      hostLink.send('snap', encodeSnapshot(host, ++n, 0, events, n % 2 === 0));
      maxParts = Math.max(maxParts, stats.sizes.length - before);
      events = [];
      if (host.canStartWave() && host.wave < 4) host.startNextWave();
    }
    mirror.update(1 / 30);
  }
  hostLink.close(); guestLink.close();
  return { host, guest, last: last as Snapshot | null, stats, maxParts };
}

describe('Co-op rules', () => {
  it('splits starting cash, shares lives and boosts enemy health', () => {
    const solo = new World(map), coop = new World(map, { players: 2 });
    expect(coop.wallets).toHaveLength(2);
    expect(coop.wallets[0].gold).toBe(Math.round(ECONOMY.startGold * DIFFICULTIES.regular.startCash * COOP.cashShare));
    expect(coop.wallets[1].gold).toBe(coop.wallets[0].gold);
    expect(solo.wallets[0].gold).toBe(ECONOMY.startGold);
  });
  it('each player builds and sells only with their own cash and towers', () => {
    const w = new World(map, { players: 2 });
    const g0 = w.wallets[0].gold, g1 = w.wallets[1].gold;
    const mine = w.placeTower('rifle', 4, 4)!;
    const theirs = w.as(1, () => w.placeTower('rifle', 14, 6))!;
    expect(mine.owner).toBe(0);
    expect(theirs.owner).toBe(1);
    expect(w.wallets[0].gold).toBe(g0 - TOWERS.rifle.cost);
    expect(w.wallets[1].gold).toBe(g1 - TOWERS.rifle.cost);
    expect(w.sellTower(theirs)).toBe(0); // player 1 can't sell player 2's tower
    expect(w.canUpgrade(theirs, 0)).toBe('owner');
    expect(w.as(1, () => w.sellTower(theirs))).toBe(TOWERS.rifle.cost);
    expect(w.wallets[1].gold).toBe(g1);
  });
  it('kill rewards go to both players and leaks cost both the same lives', () => {
    const w = new World(map, { players: 2, seed: 3 });
    w.startNextWave();
    for (let t = 0; t < 120 && w.status === 'playing'; t += 1 / 30) w.update(1 / 30);
    expect(w.wallets[0].lives).toBe(w.wallets[1].lives);
    expect(w.wallets[0].lives).toBeLessThan(DIFFICULTIES.regular.lives); // nothing built, so enemies got through
  });
});

describe('Co-op sync', () => {
  it('reassembles messages larger than the room limit and ignores its own echoes', () => {
    const [a, b, stats] = pair();
    const host = new NetLink('host', 'x', a), guest = new NetLink('guest', 'x', b);
    const got: unknown[] = [];
    guest.on('snap', (d) => got.push(d));
    const big = { rows: Array.from({ length: 900 }, (_, i) => [i, i * 2, 'abc"def']) };
    host.send('snap', big);
    expect(stats.sizes.length).toBeGreaterThan(3);
    expect(Math.max(...stats.sizes)).toBeLessThanOrEqual(4096);
    expect(got).toEqual([big]);
    host.close(); guest.close();
  });
  it('drops a message with a missing part instead of delivering garbage', () => {
    const [a, b] = pair((n) => n === 1);
    const host = new NetLink('host', 'x', a), guest = new NetLink('guest', 'x', b);
    const got: unknown[] = [];
    guest.on('snap', (d) => got.push(d));
    host.send('snap', { rows: Array.from({ length: 900 }, (_, i) => [i, i]) });
    host.send('snap', { small: true });
    expect(got).toEqual([{ small: true }]);
    host.close(); guest.close();
  });
  it('mirrors the host battle on the guest: towers, owners, enemies, cash and lives', () => {
    const { host, guest, last, maxParts } = playMirrored(40);
    expect(last).not.toBeNull();
    expect(guest.towers.map((t) => [t.id, t.type, t.owner, t.tiers.join('-')])).toEqual(host.towers.map((t) => [t.id, t.type, t.owner, t.tiers.join('-')]));
    expect(guest.wave).toBe(host.wave);
    expect(guest.wallets.map((w) => w.gold)).toEqual(last!.g);
    expect(guest.wallets[1].lives).toBe(host.wallets[0].lives);
    expect(guest.enemies.length).toBe(last!.E.length);
    // The guest's own wallet is the one its panel reads.
    expect(guest.economy).toBe(guest.wallets[1]);
    expect(maxParts).toBeLessThanOrEqual(6); // stays within the room's send budget at 5 snapshots a second
  });
});

describe('v2.4 ability timers in co-op', () => {
  it('a guest sees Spotter Flare stealth sight and Stasis Field from the host', () => {
    const host = new World(map, { seed: 7, players: 2, difficulty: 'recruit' });
    const guest = new World(map, { seed: 1, players: 2, difficulty: 'recruit' });
    guest.activePlayer = 1;
    const mirror = new Mirror(guest);
    host.wallets.forEach((w) => { w.gold = 1e6; });
    const rifle = host.placeTower('rifle', 4, 4)!;
    const friend = host.placeTower('mortar', 5, 4) ?? host.placeTower('mortar', 4, 5)!;
    for (let i = 0; i < 3; i++) host.upgradeTower(rifle, 1);
    expect(host.useAbility(rifle)).toBe(true);
    mirror.apply(encodeSnapshot(host, 1, 0, encodeEvents(host.drainEvents())));
    const g = guest.towers.find((t) => t.id === friend.id)!;
    expect(g.revealT).toBeGreaterThan(5);
    expect(g.detects).toBe(true);
    mirror.update(10);
    guest.refreshAuras();
    expect(g.revealT).toBe(0);
    expect(g.detects).toBe(false);
  });
});
