import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import { ECONOMY, TOWER_COMBAT } from '../src/config/game';
import { addCoins, buyTower, perkRefund, rankReady, TOWER_RANKS, coinsFor, EXTRA_SLOT_RANK, isUnlocked, loadout, LOADOUT_SLOTS, loadoutSlots, MAX_RANK, meta, modeOpen, openDifficulty, questsFor, questText, rankInfo, rankReward, recordMatch, refreshQuests, STARTER_TOWERS, toggleLoadout, TOWER_PRICES, VETERAN_RANK, xpFor, xpToNext, exportSave, importSave, GEM_PRICES, GEM_RANKS, type MatchReport } from '../src/core/meta';
import { World } from '../src/sim/World';
import { endlessWave, modeWaves } from '../src/config/waves';
import { WaveScheduler } from '../src/sim/waves';
import { TOWERS } from '../src/config/towers';

describe('coin shop', () => {
  it('pays more for harder modes, wins and stars', () => {
    expect(coinsFor('regular', 20, true, 3, false)).toBeGreaterThan(coinsFor('recruit', 15, true, 3, false));
    expect(coinsFor('veteran', 10, false, 0, false)).toBeGreaterThan(coinsFor('regular', 10, false, 0, false));
    expect(coinsFor('regular', 12, false, 0, false)).toBeLessThan(coinsFor('regular', 20, true, 1, false));
    expect(coinsFor('regular', 20, true, 3, true)).toBeGreaterThan(coinsFor('regular', 20, true, 3, false));
  });
  it('Endless pays little for an early death and much more for a late one', () => {
    const c = (w: number) => coinsFor('endless', w, false, 0, false), x = (w: number) => xpFor('endless', w, false, false);
    expect(c(10)).toBeLessThan(coinsFor('veteran', 10, false, 0, false) / 2);
    expect(c(10)).toBeLessThan(40);
    // Wave 30 is about a Hard win; wave 50 is several times that.
    expect(c(30)).toBeGreaterThan(coinsFor('veteran', 30, true, 0, false) * 0.9);
    expect(c(30)).toBeLessThan(coinsFor('veteran', 30, true, 3, false) * 1.15);
    expect(x(30)).toBeGreaterThan(xpFor('veteran', 30, true, false) * 0.9);
    expect(c(50)).toBeGreaterThan(c(30) * 4);
    for (let w = 2; w <= 80; w++) {
      expect(c(w) - c(w - 1)).toBeGreaterThanOrEqual(c(w - 1) - c(w - 2) - 1);
      expect(x(w)).toBeGreaterThan(x(w - 1));
    }
    expect(coinsFor('endless', 30, false, 0, true)).toBeGreaterThan(c(30));
  });
  it('Endless cannot be farmed with short runs: one long run always pays more per minute', () => {
    const waves = [...modeWaves('endless', 30)];
    for (let n = 31; n <= 70; n++) waves.push(endlessWave(n));
    const w = new World(MAPS[0], { difficulty: 'endless', waves });
    // Two paces: waiting out every wave timer, or rushing (next wave 15s after the last spawn,
    // about what auto-skip allows). Short runs also pay a 20s restart (menu, map, loadout).
    const timer = (i: number) => w.waveTimerFor(i);
    const rush = (i: number) => { const sp = WaveScheduler.expand(w.waves.waves[i - 1]); return (sp.length ? sp[sp.length - 1].t : 0) + 15; };
    const time = (n: number, f: (i: number) => number) => { let t = 0; for (let i = 1; i <= n; i++) t += f(i); return t; };
    const pays = [(n: number) => coinsFor('endless', n, false, 0, false), (n: number) => xpFor('endless', n, false, false)];
    for (const pay of pays) {
      for (const pace of [timer, rush]) {
        let bestShort = 0;
        for (let s = 1; s <= 20; s++) bestShort = Math.max(bestShort, pay(s) / (time(s, pace) + 20));
        for (let long = 30; long <= 70; long++) expect(pay(long) / time(long, pace)).toBeGreaterThan(bestShort * 1.5);
      }
    }
  });
  it('starts with a starter set that covers air, stealth and armor, and sells the rest', () => {
    for (const id of STARTER_TOWERS) expect(isUnlocked(id)).toBe(true);
    expect(isUnlocked('railgun')).toBe(false);
    meta.coins = 0; meta.xp = 0;
    expect(buyTower('railgun')).toBe(false);
    addCoins(TOWER_PRICES.railgun!);
    expect(buyTower('railgun')).toBe(false); // rank too low, even with the coins
    let xp = 0; for (let r = 1; r < TOWER_RANKS.railgun!; r++) xp += xpToNext(r);
    meta.xp = xp;
    expect(isUnlocked('railgun')).toBe(false); // rank alone doesn't unlock it
    expect(buyTower('railgun')).toBe(true);
    expect(isUnlocked('railgun')).toBe(true);
    expect(meta.coins).toBe(0);
    expect(buyTower('railgun')).toBe(false); // already owned
  });
  it('Gem towers need their rank and Gems, and coins do not buy them', () => {
    meta.coins = 1e6; meta.gems = 0; meta.xp = 0;
    expect(buyTower('inferno')).toBe(false);
    let xp = 0; for (let r = 1; r < GEM_RANKS.inferno!; r++) xp += xpToNext(r);
    meta.xp = xp;
    expect(buyTower('inferno')).toBe(false); // rank reached, but no gems (coins don't count)
    meta.gems = GEM_PRICES.inferno! - 1;
    expect(buyTower('inferno')).toBe(false);
    meta.gems = GEM_PRICES.inferno! + 5;
    expect(buyTower('inferno')).toBe(true);
    expect(isUnlocked('inferno')).toBe(true);
    expect(meta.gems).toBe(5);
    expect(meta.coins).toBe(1e6);
    expect(buyTower('pulse')).toBe(false); // rank 22 not reached
  });
  it('perks are gone: coins a save spent on them come back once', () => {
    expect(perkRefund(undefined)).toBe(0);
    expect(perkRefund({ cash: 1, armor: 2, xp: 0 })).toBe(120 + 120 + 250);
    expect(perkRefund({ cash: 9 })).toBe(120 + 250 + 450);
    const w = new World(MAPS[0]);
    expect(w.economy.gold).toBe(Math.round(ECONOMY.startGold));
    const t = w.placeTower('rifle', 4, 4)!;
    expect(t.maxHp).toBeCloseTo(TOWERS.rifle.base.hp! * TOWER_COMBAT.towerHpMul);
  });
});

describe('rank, quests and loadout', () => {
  const report = (o: Partial<MatchReport> = {}): MatchReport => ({ difficulty: 'regular', won: true, waves: 20, stars: 3, online: false, kills: 400, killsBy: { trooper: 300, drone: 90, warlord: 1, brute: 9 }, damageBy: {}, builtBy: {}, ...o });

  it('ranks up through the XP curve and caps at the max rank', () => {
    expect(rankInfo(0)).toEqual({ rank: 1, into: 0, need: 120 });
    expect(rankInfo(119).rank).toBe(1);
    expect(rankInfo(120).rank).toBe(2);
    expect(rankInfo(120 + 180 + 5)).toEqual({ rank: 3, into: 5, need: 240 });
    expect(rankInfo(1e9).rank).toBe(MAX_RANK);
  });
  it('gives the same three different quests all day, and new ones the next day', () => {
    const a = questsFor('2026-11-30');
    expect(a).toHaveLength(3);
    expect(new Set(a.map((q) => q.kind)).size).toBe(3);
    expect(questsFor('2026-11-30')).toEqual(a);
    const days = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => JSON.stringify(questsFor(d)));
    expect(days.some((d) => d !== JSON.stringify(a))).toBe(true);
    for (let i = 1; i <= 28; i++) for (const q of questsFor(`2026-02-${String(i).padStart(2, '0')}`)) {
      expect(questText(q)).not.toMatch(/undefined|a tower/);
      expect(q.reward).toBeGreaterThan(0);
    }
  });
  it('a match pays XP and coins, advances quests and pays rank rewards', () => {
    meta.xp = 0; meta.coins = 0;
    const now = new Date(2026, 10, 30);
    refreshQuests(now);
    meta.quests.list = [
      { kind: 'kills', target: 300, progress: 0, reward: 90, xp: 60, done: false },
      { kind: 'air', target: 80, progress: 0, reward: 90, xp: 30, done: false },
      { kind: 'coop', target: 1, progress: 0, reward: 100, xp: 60, done: false },
    ];
    const r = recordMatch(report(), now);
    expect(r.questsDone.map((q) => q.kind)).toEqual(['kills', 'air']);
    expect(meta.quests.list[2].done).toBe(false);
    expect(r.xp).toBe(xpFor('regular', 20, true, false) + 90);
    expect(r.rankAfter).toBe(rankInfo(r.xp).rank);
    expect(r.rankAfter).toBeGreaterThan(1);
    let rc = 0; for (let k = 2; k <= r.rankAfter; k++) rc += rankReward(k);
    expect(r.rankCoins).toBe(rc);
    expect(meta.coins).toBe(coinsFor('regular', 20, true, 3, false) + 180 + rc);
    // done quests stay done
    const again = recordMatch(report(), now);
    expect(again.questsDone).toHaveLength(0);
  });
  it('new players start with the Rifle; rank unlocks towers and Veteran; the loadout holds 5 (6 at rank 12)', () => {
    meta.xp = 0; meta.unlocked = [...STARTER_TOWERS]; meta.loadout = [...STARTER_TOWERS];
    expect(STARTER_TOWERS).toEqual(['rifle']);
    expect(isUnlocked('mortar')).toBe(false);
    expect(modeOpen('veteran')).toBe(false);
    expect(openDifficulty('veteran')).toBe('regular');
    expect(loadout()).toEqual(['rifle']);
    expect(toggleLoadout('mortar')).toBe(false); // locked
    expect(toggleLoadout('rifle')).toBe(false); // never empty
    let xp = 0; for (let r = 1; r < VETERAN_RANK; r++) xp += xpToNext(r);
    meta.xp = xp;
    for (const id of ['mortar', 'flak', 'marksman'] as const) { expect(rankReady(id)).toBe(true); expect(isUnlocked(id)).toBe(false); }
    expect(rankReady('cryo')).toBe(false);
    expect(modeOpen('veteran')).toBe(true);
    for (let r = VETERAN_RANK; r < 9; r++) xp += xpToNext(r);
    meta.xp = xp;
    meta.coins = 1e6;
    // v2.4 unlock order: Gatling at rank 9, Tesla at 10.
    for (const id of ['mortar', 'flak', 'marksman', 'cryo', 'gatling'] as const) expect(buyTower(id)).toBe(true);
    expect(buyTower('tesla')).toBe(false);
    meta.loadout = ['rifle'];
    for (const id of ['mortar', 'flak', 'marksman', 'cryo'] as const) expect(toggleLoadout(id)).toBe(true);
    expect(toggleLoadout('gatling')).toBe(false); // full
    expect(toggleLoadout('flak')).toBe(true);
    expect(toggleLoadout('gatling')).toBe(true);
    expect(loadout()).toHaveLength(LOADOUT_SLOTS);
    for (let r = 9; r < EXTRA_SLOT_RANK; r++) xp += xpToNext(r);
    meta.xp = xp;
    expect(loadoutSlots()).toBe(6);
    expect(toggleLoadout('flak')).toBe(true);
    expect(loadout()).toHaveLength(6);
  });
  it('ranking up makes towers buyable, not free', () => {
    meta.xp = xpToNext(1) + xpToNext(2) - 1; meta.unlocked = [...STARTER_TOWERS]; meta.loadout = [...STARTER_TOWERS];
    const r = recordMatch({ difficulty: 'recruit', won: true, waves: 15, stars: 3, online: false, kills: 0, killsBy: {}, damageBy: {}, builtBy: {} }, new Date(2026, 0, 1));
    expect(r.rankAfter).toBeGreaterThanOrEqual(3);
    expect(rankReady('mortar')).toBe(true);
    expect(isUnlocked('mortar')).toBe(false);
    expect(loadout()).toEqual(['rifle']);
  });
});

describe('stats and backup', () => {
  it('records lifetime stats from matches', () => {
    const before = { ...meta.stats, killsBy: { ...meta.stats.killsBy } };
    recordMatch({ difficulty: 'regular', won: false, waves: 7, stars: 0, online: true, kills: 120, killsBy: { trooper: 100, walker: 1 }, damageBy: { rifle: 5000 }, builtBy: { rifle: 3 } });
    expect(meta.stats.losses).toBe(before.losses + 1);
    expect(meta.stats.kills).toBe(before.kills + 120);
    expect(meta.stats.coop).toBe(before.coop + 1);
    expect(meta.stats.bosses).toBe(before.bosses + 1);
    expect(meta.stats.killsBy.trooper).toBe((before.killsBy.trooper ?? 0) + 100);
    expect(meta.stats.best.regular).toBeGreaterThanOrEqual(7);
  });
  it('a backup code restores the save, and a bad code changes nothing', () => {
    const store = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    try {
      meta.coins = 777;
      const code = exportSave();
      expect(code.startsWith('IRONLINE1:')).toBe(true);
      store.clear();
      expect(importSave('hello')).toBe(false);
      expect(importSave('IRONLINE1:@@@')).toBe(false);
      expect(store.size).toBe(0);
      expect(importSave(`  ${code}\n`)).toBe(true);
      expect(JSON.parse(store.get('ironline:meta')!).coins).toBe(777);
    } finally { g.localStorage = prev; }
  });
});
