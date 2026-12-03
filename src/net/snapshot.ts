import { ENEMIES, type EnemyId } from '../config/enemies';
import { TILE } from '../config/game';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import type { Enemy, EnemyShot, Projectile, SimEvent, TargetMode, Tower, Unit } from '../sim/types';
import { TARGET_MODES } from '../sim/types';
import { computeStats, type Tiers } from '../sim/upgrades';
import type { World } from '../sim/World';

/**
 * Co-op wire format. The host runs the only real simulation and sends a compact
 * snapshot of everything visible ~8 times a second, plus the visual events since the
 * last one. The guest keeps a mirror World that the normal renderer and panel read.
 */
const ENEMY_IDS = Object.keys(ENEMIES) as EnemyId[];
const SHOT_STYLES: EnemyShot['style'][] = ['bullet', 'rocket', 'grenade', 'shell'];
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface Snapshot {
  n: number;
  /** Wave timer seconds left (-1 = none). */
  wt?: number;
  /** 1 while the auto-skip countdown runs. */
  as?: number;
  g: number[]; l: number; kl: number; tl: number; te: number[]; w: number; cs: 0 | 1; eb: number; st: World['status']; sp: number; ws: number;
  /** id, type, col, row, tierA, tierB, owner, hp, maxHp, mode, angle*100, stun*10, kills, damage, invested, fresh, hitRecently */
  T?: number[][];
  /** id, def, x, y, heading*100, hp, maxHp, armorLeft, flags(1 slow 2 stun 4 burn 8 mark 16 hit 32 cloak 64 haste), attackTarget, armor */
  E: number[][];
  /** id, towerId, x, y, tx, ty */
  P: number[][];
  /** id, style, x, y, sx, sy, tx, ty */
  S: number[][];
  /** Motor Pool units: id, towerId, x, y, heading*100, hp, maxHp, angle*100 */
  U?: number[][];
  V: Record<string, unknown>[];
}

// ------------------------------------------------------------------ host side

/** Turns sim events into plain data, merging the noisy ones. */
export function encodeEvents(events: SimEvent[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const fired = new Set<number>();
  const hits = new Map<number, number>();
  for (const e of events) {
    switch (e.type) {
      case 'fire': if (!fired.has(e.tower.id)) { fired.add(e.tower.id); out.push({ y: 'fire', t: e.tower.id }); } break;
      case 'towerHit': hits.set(e.tower.id, (hits.get(e.tower.id) ?? 0) + e.damage); break;
      case 'impact': out.push({ y: 'impact', t: e.tower.id, x: r1(e.x), z: r1(e.y), s: e.splash }); break;
      case 'chain': out.push({ y: 'chain', t: e.tower.id, p: e.points.map((p) => [Math.round(p.x), Math.round(p.y)]) }); break;
      case 'snipe': out.push({ y: 'snipe', t: e.tower.id, x: r1(e.x), z: r1(e.y), c: e.crit ? 1 : 0 }); break;
      case 'blast': out.push({ y: 'blast', t: e.tower.id, a: r1(e.angle * 100) / 100, r: e.range, s: e.spread }); break;
      case 'rail': out.push({ y: 'rail', t: e.tower.id, x: r1(e.x), z: r1(e.y), h: e.hits }); break;
      case 'death': out.push({ y: 'death', d: e.def.id, x: r1(e.x), z: r1(e.y), r: e.reward }); break;
      case 'leak': out.push({ y: 'leak', d: e.def.id, x: r1(e.x), z: r1(e.y), m: e.damage }); break;
      case 'heal': out.push({ y: 'heal', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y), r: e.radius }); break;
      case 'summon': out.push({ y: 'summon', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y) }); break;
      case 'enemyAttack': out.push({ y: 'enemyAttack', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y), h: r1(e.enemy.heading), t: e.tower.id, s: e.style }); break;
      case 'shotImpact': out.push({ y: 'shotImpact', x: r1(e.x), z: r1(e.y), r: e.radius, s: e.style }); break;
      case 'towerDestroyed': out.push({ y: 'towerDestroyed', t: e.tower.id, x: e.x, z: e.y }); break;
      case 'emp': out.push({ y: 'emp', x: r1(e.x), z: r1(e.y), r: e.radius }); break;
      case 'barrage': out.push({ y: 'barrage', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y) }); break;
      case 'intercept': out.push({ y: 'intercept', t: e.tower.id, x: r1(e.x), z: r1(e.y) }); break;
      case 'stun': out.push({ y: 'stun', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y) }); break;
      case 'towerStun': out.push({ y: 'towerStun', t: e.tower.id, s: r1(e.seconds) }); break;
      case 'enrage': out.push({ y: 'enrage', d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y) }); break;
      case 'heliFire': out.push({ y: 'heliFire', t: e.tower.id, x: r1(e.x), z: r1(e.y), s: e.splash }); break;
      case 'bossSkill': out.push({ y: 'bossSkill', i: e.enemy.id, d: e.enemy.def.id, x: r1(e.enemy.x), z: r1(e.enemy.y), k: e.skill, n: e.name, s: e.stage, r: Math.round(e.radius), wu: e.windup }); break;
      case 'unitDeploy': out.push({ y: 'unitDeploy', u: e.unit.id, x: r1(e.unit.x), z: r1(e.unit.y) }); break;
      case 'unitFire': out.push({ y: 'unitFire', u: e.unit.id, x: r1(e.x), z: r1(e.y), s: e.splash }); break;
      case 'unitLost': out.push({ y: 'unitLost', x: r1(e.x), z: r1(e.y), c: e.crushed ? 1 : 0 }); break;
      case 'income': out.push({ y: 'income', t: e.tower.id, m: e.amount }); break;
      case 'ability': out.push({ y: 'ability', t: e.tower.id, n: e.name, k: e.kind, r: Math.round(e.radius), p: e.points?.map((q) => [Math.round(q.x), Math.round(q.y)]) }); break;
      case 'waveStart': out.push({ y: 'waveStart', w: e.wave, e: e.early, ti: e.title ?? '' }); break;
      case 'waveCleared': out.push({ y: 'waveCleared', w: e.wave, b: e.bonus }); break;
      case 'victory': case 'defeat': out.push({ y: e.type }); break;
    }
  }
  for (const [t, d] of hits) out.push({ y: 'towerHit', t, m: Math.round(d) });
  return out;
}

const ri = Math.round;

/** `withTowers` false leaves the tower list out (it changes slowly, so it is sent every other time). */
export function encodeSnapshot(w: World, n: number, speedIndex: number, events: Record<string, unknown>[], withTowers = true): Snapshot {
  return {
    n,
    wt: w.waveTimer < 0 ? -1 : Math.round(w.waveTimer * 10) / 10, as: w.autoSkip ? 1 : 0,
    g: w.wallets.map((x) => x.gold), kl: w.kills, tl: w.towersLost, te: w.wallets.map((x) => x.totalEarned), l: w.wallets[0].lives, w: w.wave, cs: w.canStartWave() ? 1 : 0, eb: w.earlyBonusNow(), st: w.status, sp: speedIndex,
    ws: w.waves.active.length,
    T: !withTowers ? undefined : w.towers.map((t) => [t.id, TOWER_ORDER.indexOf(t.type), t.col, t.row, t.tiers[0], t.tiers[1], t.owner, Math.ceil(t.hp), Math.round(t.maxHp),
      TARGET_MODES.indexOf(t.mode), Math.round(t.angle * 100), Math.round(Math.max(0, t.stun) * 10), t.kills, Math.round(t.damageDealt), t.invested, t.fresh ? 1 : 0, t.lastHit < 0.15 ? 1 : 0, t.earned, Math.ceil(t.abilityCd * 10), t.boost > 0 ? Math.ceil(t.boost * 10) : 0, Math.ceil(t.shield),
      // v2.4 ability timers (tenths of a second): reveal, guard, stasis, bounty boost.
      Math.ceil((t.revealT ?? 0) * 10), Math.ceil((t.guardT ?? 0) * 10), Math.ceil((t.stasisT ?? 0) * 10), Math.ceil((t.bountyT ?? 0) * 10),
      ...(t.heli ? [ri(t.heli.x), ri(t.heli.y), ri(t.heli.gx), ri(t.heli.gy)] : [])]),
    E: w.enemies.filter((e) => e.alive).map((e) => [e.id, ENEMY_IDS.indexOf(e.def.id), ri(e.x), ri(e.y), Math.round(e.heading * 100), Math.ceil(e.hp), Math.round(e.maxHp), Math.round(e.shred * 100),
      (e.slowTimer > 0 && e.speedMul < 1 ? 1 : 0) | (e.stunTimer > 0 ? 2 : 0) | (e.burnTimer > 0 ? 4 : 0) | (e.vulnTimer > 0 ? 8 : 0) | (e.hitFlash < 0.12 ? 16 : 0) | (e.cloak > 0 ? 32 : 0) | (e.haste > 0 ? 64 : 0) | (e.hidden ? 128 : 0) | (e.elite ? 256 : 0),
      e.targetTower && e.attackAnim < 0.6 ? e.targetTower.id : 0, Math.round(e.armor * 100), Math.ceil(e.shield), Math.round(e.maxShield), e.enraged ? 1 : 0]),
    // Capped: these are cosmetic on the guest's screen and the room limits message size.
    P: w.projectiles.filter((p) => p.alive).slice(0, 40).map((p) => [p.id, p.tower.id, ri(p.x), ri(p.y), ri(p.tx), ri(p.ty)]),
    S: w.enemyShots.filter((s) => s.alive).slice(0, 20).map((s) => [s.id, SHOT_STYLES.indexOf(s.style), ri(s.x), ri(s.y), ri(s.sx), ri(s.sy), ri(s.tx), ri(s.ty)]),
    U: w.units.filter((u) => u.alive).slice(0, 30).map((u) => [u.id, u.tower.id, ri(u.x), ri(u.y), Math.round(u.heading * 100), Math.ceil(u.hp), Math.round(u.maxHp), Math.round(u.angle * 100)]),
    V: events,
  };
}

// ------------------------------------------------------------------ guest side

interface Target { x: number; y: number }

/** Keeps a guest's World in step with the host's snapshots and smooths movement between them. */
export class Mirror {
  private readonly goals = new Map<object, Target>();
  private lastN = -1;

  constructor(private readonly w: World) {
    w.remote = { canStart: false, early: 0 };
  }

  /** Applies a snapshot; returns the events it carried, rebuilt for the renderer. Older snapshots are ignored. */
  apply(s: Snapshot): { events: SimEvent[]; speed: number } | null {
    if (s.n <= this.lastN) return null;
    this.lastN = s.n;
    const w = this.w;
    // Events first, so they can still reference towers the snapshot removes.
    const events = this.decodeEvents(s.V);
    s.g.forEach((gold, i) => { if (w.wallets[i]) { w.wallets[i].gold = gold; w.wallets[i].lives = s.l; w.wallets[i].totalEarned = s.te?.[i] ?? 0; } });
    w.kills = s.kl ?? 0; w.towersLost = s.tl ?? 0;
    w.remote = { canStart: !!s.cs, early: s.eb };
    w.waveTimer = s.wt ?? -1;
    w.autoSkip = !!s.as;
    w.waves.started = s.w;
    w.status = s.st;
    if (s.T) this.syncTowers(s.T);
    this.syncEnemies(s.E);
    this.syncProjectiles(s.P);
    this.syncShots(s.S);
    this.syncUnits(s.U ?? []);
    w.refreshAuras();
    return { events, speed: s.sp };
  }

  /** Per-frame smoothing and local timers. */
  update(dt: number): void {
    const k = Math.min(1, dt * 12);
    for (const e of this.w.enemies) { const g = this.goals.get(e); if (g) { e.x += (g.x - e.x) * k; e.y += (g.y - e.y) * k; } e.hitFlash += dt; e.attackAnim += dt; }
    for (const p of this.w.projectiles) { const g = this.goals.get(p); if (g) { p.x += (g.x - p.x) * Math.min(1, dt * 18); p.y += (g.y - p.y) * Math.min(1, dt * 18); } }
    for (const sh of this.w.enemyShots) { const g = this.goals.get(sh); if (g) { sh.x += (g.x - sh.x) * k; sh.y += (g.y - sh.y) * k; } }
    if (this.w.waveTimer > 0) this.w.waveTimer = Math.max(0, this.w.waveTimer - dt);
    for (const t of this.w.towers) { t.lastHit += dt; if (t.stun > 0) t.stun -= dt; if (t.abilityCd > 0) t.abilityCd = Math.max(0, t.abilityCd - dt); if (t.boost > 0) t.boost = Math.max(0, t.boost - dt);
      for (const k of ['revealT', 'guardT', 'stasisT', 'bountyT'] as const) if (t[k]) t[k] = Math.max(0, t[k]! - dt); }
    for (const t of this.w.towers) {
      const h = t.heli, g = h && this.goals.get(h);
      if (!h || !g) continue;
      h.x += (g.x - h.x) * k; h.y += (g.y - h.y) * k;
      if (Math.hypot(h.gx - h.x, h.gy - h.y) > 4) h.heading = Math.atan2(h.gy - h.y, h.gx - h.x);
    }
    for (const u of this.w.units) { const g = this.goals.get(u); if (g) { u.x += (g.x - u.x) * k; u.y += (g.y - u.y) * k; } u.hitFlash += dt; }
  }

  private towerById(id: number): Tower | undefined { return this.w.towers.find((t) => t.id === id); }

  private syncTowers(rows: number[][]): void {
    const w = this.w, seen = new Set<number>();
    const towerAt = (w as unknown as { towerAt: Map<string, Tower> }).towerAt;
    for (const r of rows) {
      const [id, ti, col, row, a, b, owner, hp, maxHp, mode, angle, stun, kills, dmg, invested, fresh, hit, earned = 0, abilityCd = 0, boost = 0, shield = 0, revealT = 0, guardT = 0, stasisT = 0, bountyT = 0, hx, hy, hgx, hgy] = r;
      seen.add(id);
      let t = this.towerById(id);
      const type = TOWER_ORDER[ti];
      if (!type) continue;
      if (!t) {
        const def = TOWERS[type];
        t = {
          id, def, type, owner, tiers: [a, b], stats: computeStats(def, [a, b]), col, row, x: (col + 0.5) * TILE, y: (row + 0.5) * TILE, alive: true,
          hp, maxHp, cooldown: 0, retarget: 0, target: null, mode: def.defaultTargeting, invested, fresh: !!fresh, angle: angle / 100,
          kills, damageDealt: dmg, stun: 0, spin: 0, lastHit: 99, buffDamage: 0, buffRate: 0, buffRange: 0, buffArmor: 0, empImmune: false, detects: false, interceptCd: 0, stunGuard: 0, earned, home: -1, deployCd: 0, abilityCd: 0, boost: 0, boostMul: 1, jam: 0,
          heli: hx === undefined ? null : { x: hx, y: hy, gx: hgx, gy: hgy, heading: -Math.PI / 2 }, hex: 1, shield: 0, shieldCap: 0, shieldRegen: 0,
        };
        w.towers.push(t);
        towerAt.set(`${col},${row}`, t);
      }
      if (t.tiers[0] !== a || t.tiers[1] !== b) { t.tiers = [a, b] as Tiers; t.stats = computeStats(t.def, t.tiers); }
      t.owner = owner; t.hp = hp; t.maxHp = maxHp; t.mode = TARGET_MODES[mode] as TargetMode; t.angle = angle / 100;
      t.stun = stun / 10; t.kills = kills; t.damageDealt = dmg; t.invested = invested; t.fresh = !!fresh; t.earned = earned; t.abilityCd = abilityCd / 10; t.boost = boost / 10; t.shield = shield;
      t.revealT = revealT / 10; t.guardT = guardT / 10; t.stasisT = stasisT / 10; t.bountyT = bountyT / 10;
      if (hit) t.lastHit = 0;
      if (t.heli && hx !== undefined) { this.goals.set(t.heli, { x: hx, y: hy }); t.heli.gx = hgx; t.heli.gy = hgy; }
    }
    for (let i = w.towers.length - 1; i >= 0; i--) {
      const t = w.towers[i];
      if (seen.has(t.id)) continue;
      t.alive = false;
      towerAt.delete(`${t.col},${t.row}`);
      w.towers.splice(i, 1);
    }
  }

  private syncEnemies(rows: number[][]): void {
    const w = this.w, byId = new Map(w.enemies.map((e) => [e.id, e]));
    const next: Enemy[] = [];
    for (const r of rows) {
      const [id, di, x, y, heading, hp, maxHp, shred, flags, target, armor, shield = 0, maxShield = 0, enraged = 0] = r;
      let e = byId.get(id);
      if (!e) {
        e = { id, def: ENEMIES[ENEMY_IDS[di]], alive: true, hp, maxHp, armor: armor / 100, hidden: false, elite: false, dist: 0, x, y, heading: heading / 100, speedMul: 1, slowTimer: 0, abilityTimer: 0, attackTimer: 0,
          specialTimer: 0, damageMul: 1, targetTower: null, wave: 0, hitFlash: 1, attackAnim: 1, shred: 0, vuln: 0, vulnTimer: 0, burn: 0, burnTimer: 0, burnSrc: null,
          stunTimer: 0, stunGuard: 0, disarmTimer: 0, shield, maxShield, enraged: false, skillCd: [], windupSkill: -1, windup: 0, cloak: 0, haste: 0, hasteMul: 1, revived: false, overcharged: false };
      }
      byId.delete(id);
      e.hp = hp; e.maxHp = maxHp; e.shred = shred / 100; e.armor = armor / 100; e.hidden = !!(flags & 128); e.elite = !!(flags & 256); e.heading = heading / 100; e.shield = shield; e.maxShield = maxShield; e.enraged = !!enraged;
      e.speedMul = flags & 1 ? 0.6 : 1; e.slowTimer = flags & 1 ? 1 : 0;
      e.stunTimer = flags & 2 ? 1 : 0; e.burnTimer = flags & 4 ? 1 : 0; e.vulnTimer = flags & 8 ? 1 : 0;
      if (flags & 16 && e.hitFlash > 0.12) e.hitFlash = 0;
      e.cloak = flags & 32 ? 1 : 0; e.haste = flags & 64 ? 1 : 0;
      const tt = target ? this.towerById(target) ?? null : null;
      if (tt && e.targetTower !== tt) e.attackAnim = 0;
      e.targetTower = tt;
      this.goals.set(e, { x, y });
      next.push(e);
    }
    for (const gone of byId.values()) { gone.alive = false; this.goals.delete(gone); }
    w.enemies.length = 0;
    w.enemies.push(...next);
  }

  private syncProjectiles(rows: number[][]): void {
    const w = this.w, byId = new Map(w.projectiles.map((p) => [p.id, p]));
    const next: Projectile[] = [];
    for (const [id, tid, x, y, tx, ty] of rows) {
      const tower = this.towerById(tid);
      if (!tower) continue;
      let p = byId.get(id);
      if (!p) p = { id, alive: true, tower, x, y, tx, ty, target: null, speed: 0, damage: 0, splash: 0 };
      byId.delete(id);
      p.tx = tx; p.ty = ty;
      this.goals.set(p, { x, y });
      next.push(p);
    }
    for (const gone of byId.values()) this.goals.delete(gone);
    w.projectiles.length = 0;
    w.projectiles.push(...next);
  }

  private syncUnits(rows: number[][]): void {
    const w = this.w, byId = new Map(w.units.map((u) => [u.id, u]));
    const next: Unit[] = [];
    for (const [id, tid, x, y, heading, hp, maxHp, angle] of rows) {
      const tower = this.towerById(tid);
      if (!tower) continue;
      let u = byId.get(id);
      if (!u) u = { id, alive: true, tower, owner: tower.owner, dist: 0, x, y, heading: heading / 100, hp, maxHp, cooldown: 0, blocked: false, angle: angle / 100, hitFlash: 1 };
      byId.delete(id);
      if (hp < u.hp) u.hitFlash = 0;
      u.hp = hp; u.maxHp = maxHp; u.heading = heading / 100; u.angle = angle / 100;
      this.goals.set(u, { x, y });
      next.push(u);
    }
    for (const gone of byId.values()) { gone.alive = false; this.goals.delete(gone); }
    w.units.length = 0;
    w.units.push(...next);
  }

  private unitById(id: unknown): Unit | undefined { return this.w.units.find((u) => u.id === id); }

  private syncShots(rows: number[][]): void {
    const w = this.w, byId = new Map(w.enemyShots.map((s) => [s.id, s]));
    const next: EnemyShot[] = [];
    for (const [id, st, x, y, sx, sy, tx, ty] of rows) {
      let s = byId.get(id);
      if (!s) s = { id, alive: true, style: SHOT_STYLES[st], x, y, sx, sy, tx, ty, target: null, speed: 0, damage: 0, radius: 0, pct: 0, stun: 0, src: '' };
      byId.delete(id);
      this.goals.set(s, { x, y });
      next.push(s);
    }
    for (const gone of byId.values()) this.goals.delete(gone);
    w.enemyShots.length = 0;
    w.enemyShots.push(...next);
  }

  private decodeEvents(list: Record<string, unknown>[]): SimEvent[] {
    const out: SimEvent[] = [];
    const num = (v: unknown) => Number(v) || 0;
    const fake = (d: unknown, x: unknown, y: unknown, h = 0): Enemy => ({ ...ghostEnemy, def: ENEMIES[d as EnemyId] ?? ENEMIES.trooper, x: num(x), y: num(y), heading: h });
    for (const v of list) {
      const t = typeof v.t === 'number' ? this.towerById(v.t) : undefined;
      switch (v.y) {
        case 'fire': if (t) out.push({ type: 'fire', tower: t }); break;
        case 'towerHit': if (t) out.push({ type: 'towerHit', tower: t, damage: num(v.m) }); break;
        case 'impact': if (t) out.push({ type: 'impact', tower: t, x: num(v.x), y: num(v.z), splash: num(v.s) }); break;
        case 'chain': if (t && Array.isArray(v.p)) out.push({ type: 'chain', tower: t, points: (v.p as number[][]).map(([x, y]) => ({ x, y })) }); break;
        case 'snipe': if (t) out.push({ type: 'snipe', tower: t, x: num(v.x), y: num(v.z), crit: !!v.c }); break;
        case 'blast': if (t) out.push({ type: 'blast', tower: t, angle: num(v.a), range: num(v.r), spread: num(v.s) }); break;
        case 'rail': if (t) out.push({ type: 'rail', tower: t, x: num(v.x), y: num(v.z), hits: num(v.h) }); break;
        case 'death': { const e = fake(v.d, v.x, v.z); out.push({ type: 'death', enemy: e, def: e.def, x: e.x, y: e.y, reward: num(v.r) }); break; }
        case 'leak': { const e = fake(v.d, v.x, v.z); out.push({ type: 'leak', enemy: e, def: e.def, x: e.x, y: e.y, damage: num(v.m) }); break; }
        case 'heal': out.push({ type: 'heal', enemy: fake(v.d, v.x, v.z), radius: num(v.r) }); break;
        case 'summon': out.push({ type: 'summon', enemy: fake(v.d, v.x, v.z) }); break;
        case 'barrage': out.push({ type: 'barrage', enemy: fake(v.d, v.x, v.z) }); break;
        case 'stun': out.push({ type: 'stun', enemy: fake(v.d, v.x, v.z) }); break;
        case 'enemyAttack': if (t) out.push({ type: 'enemyAttack', enemy: fake(v.d, v.x, v.z, num(v.h)), tower: t, style: v.s as 'melee' }); break;
        case 'shotImpact': out.push({ type: 'shotImpact', x: num(v.x), y: num(v.z), radius: num(v.r), style: v.s as 'bullet' }); break;
        case 'towerDestroyed': out.push({ type: 'towerDestroyed', tower: t ?? ({ id: -1, x: num(v.x), y: num(v.z) } as Tower), x: num(v.x), y: num(v.z) }); break;
        case 'emp': out.push({ type: 'emp', x: num(v.x), y: num(v.z), radius: num(v.r) }); break;
        case 'intercept': if (t) out.push({ type: 'intercept', tower: t, x: num(v.x), y: num(v.z) }); break;
        case 'towerStun': if (t) out.push({ type: 'towerStun', tower: t, seconds: num(v.s) }); break;
        case 'enrage': out.push({ type: 'enrage', enemy: fake(v.d, v.x, v.z) }); break;
        case 'heliFire': if (t) out.push({ type: 'heliFire', tower: t, x: num(v.x), y: num(v.z), splash: num(v.s) }); break;
        case 'bossSkill': {
          const real = this.w.enemies.find((q) => q.id === v.i && q.alive);
          out.push({ type: 'bossSkill', enemy: real ?? fake(v.d, v.x, v.z), skill: v.k as 'smoke', name: String(v.n ?? ''), stage: v.s as 'fire', radius: num(v.r), windup: num(v.wu) });
          break;
        }
        case 'unitDeploy': { const u = this.unitById(v.u); if (u) out.push({ type: 'unitDeploy', unit: u }); break; }
        case 'unitFire': { const u = this.unitById(v.u); if (u) out.push({ type: 'unitFire', unit: u, x: num(v.x), y: num(v.z), splash: num(v.s) }); break; }
        case 'unitLost': out.push({ type: 'unitLost', unit: { x: num(v.x), y: num(v.z) } as Unit, x: num(v.x), y: num(v.z), crushed: !!v.c }); break;
        case 'income': if (t) out.push({ type: 'income', tower: t, amount: num(v.m) }); break;
        case 'ability': if (t) out.push({ type: 'ability', tower: t, name: String(v.n ?? ''), kind: v.k as 'boost', radius: num(v.r), points: Array.isArray(v.p) ? (v.p as number[][]).map(([x, y]) => ({ x, y })) : undefined }); break;
        case 'waveStart': out.push({ type: 'waveStart', wave: num(v.w), early: num(v.e), title: String(v.ti ?? '') || undefined }); break;
        case 'waveCleared': out.push({ type: 'waveCleared', wave: num(v.w), bonus: num(v.b) }); break;
        case 'refused': out.push({ type: 'refused', x: num(v.x), y: num(v.z), text: String(v.m ?? ''), refund: String(v.t ?? '') }); break;
        case 'victory': out.push({ type: 'victory' }); break;
        case 'defeat': out.push({ type: 'defeat' }); break;
      }
    }
    return out;
  }
}

const ghostEnemy: Enemy = {
  id: -1, def: ENEMIES.trooper, alive: false, hp: 0, maxHp: 1, armor: 0, hidden: false, elite: false, dist: 0, x: 0, y: 0, heading: 0, speedMul: 1, slowTimer: 0, abilityTimer: 0, attackTimer: 0,
  specialTimer: 0, damageMul: 1, targetTower: null, wave: 0, hitFlash: 1, attackAnim: 1, shred: 0, vuln: 0, vulnTimer: 0, burn: 0, burnTimer: 0, burnSrc: null,
  stunTimer: 0, stunGuard: 0, disarmTimer: 0, shield: 0, maxShield: 0, enraged: false, skillCd: [], windupSkill: -1, windup: 0, cloak: 0, haste: 0, hasteMul: 1, revived: false, overcharged: false,
};
