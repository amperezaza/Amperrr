import { COLS, COMBAT, COOP, DIFFICULTIES, ECONOMY, MODS, ROWS, TILE, TOWER_COMBAT, waveHpScale, type Difficulty, type DifficultyId } from '../config/game';
import { abilityFor, MANUAL_ABILITY_KINDS } from '../config/abilities';
import { ENEMIES, type BossSkill, type BossSkillId, type EnemyAttack, type EnemyId, type EnemyMod } from '../config/enemies';
import type { MapDef } from '../config/maps';
import { TOWERS, type TowerId, type TowerStats } from '../config/towers';
import { endlessWave, modeWaves, type WaveDef } from '../config/waves';
import { canTarget, inRange, mitigate, pickTarget, slowFactor, type TargetFilter } from './combat';
import { Economy } from './economy';
import { Path, type Point } from './path';
import { createRng } from './rng';
import type { Enemy, EnemyShot, Heli, Projectile, SimEvent, TargetMode, Tower, Unit } from './types';
import { computeStats, upgradeStatus, type Tiers } from './upgrades';
import { WaveScheduler, type ActiveWave } from './waves';

export type GameStatus = 'playing' | 'victory' | 'defeat';
export type PlaceResult = 'ok' | 'invalid' | 'occupied' | 'gold' | 'limit' | 'far';
export type UpgradeCheck = 'ok' | 'max' | 'locked' | 'gold' | 'dead' | 'owner';
export type AbilityCheck = 'ok' | 'locked' | 'cooldown' | 'owner' | 'dead' | 'stunned' | 'none';

/** Applies a difficulty to wave definitions: scales group sizes and adds elite groups on Veteran. */
export function wavesFor(waves: WaveDef[], d: Difficulty): WaveDef[] {
  return waves.map((w) => ({
    ...w,
    groups: [...w.groups, ...(d.elite ? w.elite ?? [] : [])].map((g) => ({ ...g, count: Math.max(1, Math.round(g.count * (ENEMIES[g.enemy].boss || ENEMIES[g.enemy].miniBoss ? 1 : d.countMul))) })),
  }));
}

/** Boss skills that wait until a tower is in reach. */
const NEEDS_TOWER: ReadonlySet<BossSkillId> = new Set<BossSkillId>(['lockdown', 'slam', 'blight', 'corrupt', 'rockets']);

export interface WorldOptions { waves?: WaveDef[]; seed?: number; difficulty?: DifficultyId; /** 2 = co-op: shared lives, separate cash and towers. */ players?: 1 | 2; /** Wave timer on: each wave runs on a timer and the next one comes when it ends (wave 1 waits for the player). */ autoWaves?: boolean }

/**
 * The whole game simulation, independent of Phaser. The scene feeds it dt and
 * renders its state; transient things (shots, deaths) are reported as events.
 */
export class World {
  readonly path: Path;
  /** One wallet per player. Lives are shared: every wallet holds the same count. */
  readonly wallets: Economy[];
  readonly players: number;
  /** The player whose commands are being applied (co-op). Cash checks and ownership use it. */
  activePlayer = 0;
  /** Tower HP multiplier. */
  readonly towerHpMul: number;
  /** Set on a co-op guest's mirror world: values the host reports instead of local wave state. */
  remote: { canStart: boolean; early: number } | null = null;
  /** Seconds until the next wave starts by itself (-1 = no timer running), and the full length of the current wave's timer. */
  waveTimer = -1;
  waveDuration = 0;
  /** True during the short countdown after a wave is fully spawned and cleared (auto-skip). */
  autoSkip = false;
  /** Early-call bonus locked in when the auto-skip countdown started. */
  private autoBonus = 0;
  /** Wave timer setting (off: waves only start when a player calls them). */
  autoWaves: boolean;
  readonly waves: WaveScheduler;
  readonly difficulty: Difficulty;
  readonly enemies: Enemy[] = [];
  readonly towers: Tower[] = [];
  readonly projectiles: Projectile[] = [];
  readonly enemyShots: EnemyShot[] = [];
  /** Motor Pool vehicles on the road. */
  readonly units: Unit[] = [];
  events: SimEvent[] = [];
  status: GameStatus = 'playing';
  time = 0;
  kills = 0;
  towersLost = 0;
  /** Damage dealt to towers per enemy type (stats and balance tuning). */
  readonly towerDamageBy: Record<string, number> = {};

  private readonly blocked = new Set<string>();
  private readonly towerAt = new Map<string, Tower>();
  private readonly enemyPool: Enemy[] = [];
  private readonly projectilePool: Projectile[] = [];
  private readonly shotPool: EnemyShot[] = [];
  private readonly unitPool: Unit[] = [];
  private readonly rng: () => number;
  private nextId = 1;
  private readonly tmp: Point = { x: 0, y: 0 };

  constructor(readonly map: MapDef, opts: WorldOptions = {}) {
    this.path = new Path(map.path);
    this.difficulty = DIFFICULTIES[opts.difficulty ?? 'regular'];
    this.players = opts.players ?? 1;
    const share = this.players > 1 ? COOP.cashShare : 1;
    this.wallets = Array.from({ length: this.players }, () => new Economy(Math.round(ECONOMY.startGold * this.difficulty.startCash * share), this.difficulty.lives));
    this.towerHpMul = TOWER_COMBAT.towerHpMul;
    this.waves = new WaveScheduler(wavesFor(opts.waves ?? modeWaves(this.difficulty.id, this.difficulty.waves), this.difficulty));
    this.rng = createRng(opts.seed ?? 1);
    this.extendEndless();
    this.autoWaves = !!opts.autoWaves;
    for (const [c, r] of map.blocked) this.blocked.add(`${c},${r}`);
  }

  // ---------------------------------------------------------------- queries

  /** The active player's wallet (lives are shared, so any wallet reports them). */
  get economy(): Economy { return this.wallets[this.activePlayer]; }
  /** Runs `fn` as player `p` (co-op host applying the partner's commands). */
  as<T>(p: number, fn: () => T): T { const prev = this.activePlayer; this.activePlayer = p; try { return fn(); } finally { this.activePlayer = prev; } }
  /** Pays every player; in co-op each gets a share. */
  private payAll(amount: number): void {
    if (this.players === 1) { this.wallets[0].earn(amount); return; }
    for (const w of this.wallets) w.earn(Math.round(amount * COOP.cashShare));
  }
  private loseLives(n: number): void { for (const w of this.wallets) w.loseLives(n); }

  get wave(): number { return this.waves.started; }
  get totalWaves(): number { return this.waves.total; }
  /** Endless mode: the wave list never runs out. */
  get endless(): boolean { return !!this.difficulty.endless; }
  /** Endless: keeps two waves queued past the current one. */
  private extendEndless(): void {
    if (!this.difficulty.endless) return;
    while (this.waves.waves.length < this.waves.started + 2) {
      const n = this.waves.waves.length + 1;
      this.waves.waves.push(...wavesFor([endlessWave(n)], this.difficulty));
    }
  }
  get startLives(): number { return this.difficulty.lives; }

  isBuildable(col: number, row: number): boolean {
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return false;
    const k = `${col},${row}`;
    return !this.path.tiles.has(k) && !this.blocked.has(k);
  }
  isBlocked(col: number, row: number): boolean { return this.blocked.has(`${col},${row}`); }
  getTowerAt(col: number, row: number): Tower | undefined { return this.towerAt.get(`${col},${row}`); }

  canPlace(type: TowerId, col: number, row: number): PlaceResult {
    if (!this.isBuildable(col, row)) return 'invalid';
    if (this.towerAt.has(`${col},${row}`)) return 'occupied';
    const def = TOWERS[type];
    if (def.limit !== undefined && this.countOwned(type) >= def.limit) return 'limit';
    if (def.kind === 'summon' && this.roadPoint((col + 0.5) * TILE, (row + 0.5) * TILE, def.base.range ?? 0) < 0) return 'far';
    if (!this.economy.canAfford(def.cost)) return 'gold';
    return 'ok';
  }

  /** Towers of a type the active player owns. */
  countOwned(type: TowerId): number { let n = 0; for (const t of this.towers) if (t.type === type && t.owner === this.activePlayer) n++; return n; }

  /** Road distance of the point on the road nearest to (x, y), or -1 if none is within `range`. */
  roadPoint(x: number, y: number, range: number): number {
    let best = -1, bestD = range * range;
    for (let d = 0; d <= this.path.length; d += 5) {
      this.path.sample(d, this.tmp);
      const d2 = (this.tmp.x - x) ** 2 + (this.tmp.y - y) ** 2;
      if (d2 <= bestD) { bestD = d2; best = d; }
    }
    return best;
  }

  stats(t: Tower): TowerStats { return t.stats; }
  /** Attack range (with Relay range buffs), or aura radius for support towers. */
  range(t: Tower): number { return t.def.kind === 'support' ? t.stats.auraRadius : t.stats.range * (1 + t.buffRange); }
  /** Cost of the next tier on path `p`, or null if the path is maxed or locked. */
  upgradeCost(t: Tower, p: 0 | 1): number | null {
    return upgradeStatus(t.tiers, p) === 'ok' ? t.def.paths[p].tiers[t.tiers[p]].cost : null;
  }
  canUpgrade(t: Tower, p: 0 | 1): UpgradeCheck {
    if (!t.alive || this.status !== 'playing') return 'dead';
    if (t.owner !== this.activePlayer) return 'owner';
    const st = upgradeStatus(t.tiers, p);
    if (st !== 'ok') return st;
    return this.economy.canAfford(t.def.paths[p].tiers[t.tiers[p]].cost) ? 'ok' : 'gold';
  }
  sellValue(t: Tower): number { return t.fresh ? Economy.refund(t.invested, true) : Math.floor(t.invested * ECONOMY.sellRefund); }

  /** True while a wave timer is running (host or solo). */
  private get timed(): boolean { return this.autoWaves && !this.remote && this.waveTimer >= 0; }
  canStartWave(): boolean {
    if (this.status !== 'playing') return false;
    if (this.remote) return this.remote.canStart;
    // With the wave timer, skip opens SKIP_AFTER seconds into the wave, even while it is still arriving.
    if (this.timed) return !this.waves.allStarted && (this.autoSkip || this.waveDuration - this.waveTimer >= SKIP_AFTER);
    return this.waves.canStart();
  }
  /** Gold bonus for calling the next wave now. */
  earlyBonusNow(): number {
    if (this.remote) return this.remote.early;
    // Auto-skip countdown: the bonus locked in when the road cleared.
    if (this.timed && this.autoSkip) return this.autoBonus;
    // Wave timer: the full early-call bonus when skipping right away, less as the timer runs down.
    if (this.timed) return Math.round(Economy.earlyBonus(this.wave + 1) * Math.max(0, Math.min(1, this.waveTimer / (this.waveDuration - SKIP_AFTER))));
    return this.enemies.length > 0 ? Economy.earlyBonus(this.wave + 1) : 0;
  }

  /**
   * Length of a wave's timer: the base for the mode, or longer if the wave takes long to arrive
   * (25s after its last spawn), plus 20s for boss waves. Rounded to 5s.
   */
  waveTimerFor(wave: number): number {
    const def = this.waves.waves[wave - 1];
    if (!def) return this.difficulty.waveTimer;
    const spawns = WaveScheduler.expand(def);
    const last = spawns.length ? spawns[spawns.length - 1].t : 0;
    const boss = def.groups.some((g) => ENEMIES[g.enemy].boss), mini = def.groups.some((g) => ENEMIES[g.enemy].miniBoss);
    // Later waves get longer: +1.5s per wave after the first (wave 25 of Medium: 86s before extras).
    const base = this.difficulty.waveTimer + 1.5 * (wave - 1);
    const t = Math.max(base, last + 25) + (boss ? 20 : mini ? 10 : 0);
    return Math.ceil(t / 5) * 5;
  }

  // ---------------------------------------------------------------- commands

  placeTower(type: TowerId, col: number, row: number): Tower | null {
    if (this.status !== 'playing' || this.canPlace(type, col, row) !== 'ok') return null;
    const def = TOWERS[type];
    const tiers: Tiers = [0, 0];
    const stats = computeStats(def, tiers);
    this.economy.spend(def.cost);
    const hp = stats.hp * this.towerHpMul;
    const t: Tower = {
      id: this.nextId++, def, type, tiers, stats, col, row, x: (col + 0.5) * TILE, y: (row + 0.5) * TILE, alive: true,
      owner: this.activePlayer, hp, maxHp: hp, cooldown: 0, retarget: 0, target: null, mode: def.defaultTargeting, invested: def.cost, fresh: true,
      angle: -Math.PI / 2, kills: 0, damageDealt: 0, stun: 0, spin: 0, lastHit: 99, buffDamage: 0, buffRate: 0, buffRange: 0, buffArmor: 0,
      empImmune: false, detects: stats.detect, interceptCd: 0, stunGuard: 0, earned: 0,
      home: def.kind === 'summon' ? this.roadPoint((col + 0.5) * TILE, (row + 0.5) * TILE, stats.range) : -1, deployCd: 1,
      abilityCd: 0, boost: 0, boostMul: 1, jam: 0, heli: null, hex: 1, shield: 0, shieldCap: 0, shieldRegen: 0,
    };
    if (def.kind === 'air') t.heli = this.newHeli(t);
    this.towers.push(t);
    this.towerAt.set(`${col},${row}`, t);
    return t;
  }

  /** The helicopter starts on its pad and flies to the nearest bit of road. */
  private newHeli(t: Tower): Heli {
    const h: Heli = { x: t.x, y: t.y, gx: t.x, gy: t.y, heading: -Math.PI / 2 };
    const d = this.roadPoint(t.x, t.y, 400);
    if (d >= 0) { this.path.sample(d, this.tmp); h.gx = this.tmp.x; h.gy = this.tmp.y; }
    return h;
  }

  /** Sends a Chopper Pad's helicopter to (x, y). Only its owner can move it. */
  moveHeli(t: Tower, x: number, y: number): boolean {
    if (!t.alive || !t.heli || t.owner !== this.activePlayer || this.status !== 'playing') return false;
    const m = 16;
    t.heli.gx = Math.max(m, Math.min(COLS * TILE - m, x));
    t.heli.gy = Math.max(m, Math.min(ROWS * TILE - m, y));
    return true;
  }

  private flyHeli(t: Tower, h: Heli, dt: number): void {
    const dx = h.gx - h.x, dy = h.gy - h.y, d = Math.hypot(dx, dy);
    if (d < 1) return;
    const step = Math.min(d, t.stats.unitSpeed * dt);
    h.x += (dx / d) * step;
    h.y += (dy / d) * step;
    h.heading = Math.atan2(dy, dx);
  }

  /** Buys the next tier on path `p` (0 = A, 1 = B). Fails if maxed, locked by the other path, or unaffordable. */
  upgradeTower(t: Tower, p: 0 | 1): boolean {
    if (this.canUpgrade(t, p) !== 'ok') return false;
    const cost = t.def.paths[p].tiers[t.tiers[p]].cost;
    this.economy.spend(cost);
    t.tiers[p]++;
    t.invested += cost;
    t.stats = computeStats(t.def, t.tiers);
    const hp = t.stats.hp * this.towerHpMul;
    t.hp += hp - t.maxHp;
    t.maxHp = hp;
    return true;
  }


  sellTower(t: Tower): number {
    if (!t.alive || this.status !== 'playing' || t.owner !== this.activePlayer) return 0;
    const value = this.sellValue(t);
    this.wallets[t.owner].earn(value);
    this.removeTower(t);
    return value;
  }

  setTargeting(t: Tower, mode: TargetMode): void { if (t.owner !== this.activePlayer) return; t.mode = mode; t.target = null; }

  /** True once either path reaches the ability tier. */
  hasAbility(t: Tower): boolean { return !!abilityFor(t.type, t.tiers); }

  canUseAbility(t: Tower): AbilityCheck {
    if (!t.alive || this.status !== 'playing') return 'dead';
    if (!this.hasAbility(t)) return 'locked';
    if (t.owner !== this.activePlayer) return 'owner';
    if (t.abilityCd > 0) return 'cooldown';
    if (t.stun > 0) return 'stunned';
    const a = abilityFor(t.type, t.tiers)!.def, s = t.stats, range = this.range(t), f = this.filterFor(t);
    switch (a.kind) {
      case 'blast': case 'snipe': case 'freeze': case 'overload': case 'markAll':
        return this.enemies.some((e) => canTarget(e, f) && inRange(e, t.x, t.y, range)) ? 'ok' : 'none';
      case 'skyburst':
        return this.enemies.some((e) => e.def.flying && canTarget(e, { ...f, air: true }) && inRange(e, t.x, t.y, range)) ? 'ok' : 'none';
      case 'convoy': return t.home >= 0 && this.enemies.length > 0 ? 'ok' : 'none';
      case 'airdrop': return s.income > 0 ? 'ok' : 'none';
      default: return 'ok';
    }
  }

  /**
   * Every ability of the active player's towers that is ready and has targets, except crowd control
   * and defensive ones (MANUAL_ABILITY_KINDS), which are saved for the right moment. Returns how many fired.
   */
  useAllAbilities(): number {
    let n = 0;
    for (const t of this.towers.slice()) {
      if (t.owner !== this.activePlayer) continue;
      const found = abilityFor(t.type, t.tiers);
      if (!found || MANUAL_ABILITY_KINDS.has(found.def.kind)) continue;
      if (this.canUseAbility(t) === 'ok' && this.useAbility(t)) n++;
    }
    return n;
  }

  /** Uses the tower's ability (see config/abilities.ts). */
  useAbility(t: Tower): boolean {
    if (this.canUseAbility(t) !== 'ok') return false;
    const found = abilityFor(t.type, t.tiers)!, a = found.def, s = t.stats;
    const mul = a.power * (t.tiers[found.path] >= 4 ? a.top : 1);
    const range = this.range(t), f = this.filterFor(t);
    const inside = () => this.enemies.filter((e) => canTarget(e, f) && inRange(e, t.x, t.y, range));
    const dmg = s.damage * (1 + t.buffDamage) * mul;
    const bigScale = (e: Enemy) => (e.def.boss ? 0.3 : e.def.miniBoss ? 0.6 : 1);
    // Diminishing returns: every ability freeze, stun or knockback makes the next one weaker for a few
    // seconds, so firing many abilities at once (or chaining them) can't lock a wave in place.
    const cc = (e: Enemy, add: number): number => { const r = e.ccResist ?? 0; e.ccResist = Math.min(0.75, r + add); return 1 - r; };
    let points: { x: number; y: number }[] | undefined;
    switch (a.kind) {
      case 'boost':
        t.boost = a.duration ?? 5; t.boostMul = mul;
        if (s.spinUp) t.spin = 1;
        t.cooldown = 0;
        break;
      case 'blast':
        for (const e of inside()) {
          // Stacking blasts (many Mortars, Breachers or Sonics at once) fall off fast: each recent blast on
          // this enemy cuts the next one's damage by 40% (down to 20%), and only the first one in a few seconds pushes it back.
          const heat = e.blastHeat ?? 0;
          e.blastHeat = heat + 1;
          this.hit(e, dmg * Math.max(0.2, 0.6 ** heat), t);
          if (e.alive && !e.def.flying && !e.def.boss && heat < 1 && (a.push ?? 30) > 0) e.dist = Math.max(0, e.dist - (a.push ?? 30) * bigScale(e) * cc(e, 0.25));
        }
        break;
      case 'snipe': {
        const e = pickTarget(this.enemies, t.x, t.y, range, 'strong', f);
        if (e) { this.hit(e, dmg, t); points = [{ x: t.x, y: t.y }, { x: e.x, y: e.y }]; }
        break;
      }
      case 'freeze':
        for (const e of inside()) {
          e.stunTimer = Math.max(e.stunTimer, (a.duration ?? 2) * (mul / a.power) * bigScale(e) * cc(e, 0.4));
          e.stunGuard = e.stunTimer + 1;
        }
        break;
      case 'overload':
        points = [{ x: t.x, y: t.y - 12 }];
        for (const e of inside()) {
          points.push({ x: e.x, y: e.y });
          this.hit(e, dmg, t);
          if (e.alive) { e.stunTimer = Math.max(e.stunTimer, (a.duration ?? 1) * bigScale(e) * cc(e, 0.3)); e.stunGuard = e.stunTimer + 1; }
        }
        break;
      case 'skyburst':
        for (const e of this.enemies.slice()) if (e.def.flying && canTarget(e, { ...f, air: true }) && inRange(e, t.x, t.y, range)) this.hit(e, dmg, t);
        break;
      case 'rally': {
        const r2 = s.auraRadius ** 2;
        for (const o of this.towers) {
          if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 > r2) continue;
          o.boost = Math.max(o.boost, a.duration ?? 8); o.boostMul = Math.max(o.boost > 0 ? o.boostMul : 1, mul);
          o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.3);
        }
        break;
      }
      case 'airdrop': {
        const amount = Math.round(s.income * mul);
        this.wallets[t.owner]?.earn(amount);
        t.earned += amount;
        this.events.push({ type: 'income', tower: t, amount });
        break;
      }
      case 'convoy':
        for (let k = 0; k < Math.round(mul); k++) this.spawnUnit(t, t.home + k * 26);
        break;
      case 'mend':
      case 'barrier': {
        const r2 = s.auraRadius ** 2;
        for (const o of this.towers) {
          if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 > r2) continue;
          if (a.kind === 'mend') o.hp = Math.min(o.maxHp, o.hp + o.maxHp * mul);
          else o.shield = Math.max(o.shield, s.auraShield * mul);
        }
        break;
      }
      case 'reveal': {
        const r2 = (a.radius ?? 160) ** 2;
        for (const o of this.towers) if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 <= r2) o.revealT = Math.max(o.revealT ?? 0, mul);
        this.applySupport(0);
        break;
      }
      case 'markAll':
        for (const e of inside()) { e.vuln = Math.max(e.vulnTimer > 0 ? e.vuln : 0, mul); e.vulnTimer = Math.max(e.vulnTimer, a.duration ?? 5); }
        break;
      case 'guard': {
        // Self only, or every tower in the aura for support towers (Field Hospital).
        const r2 = s.auraRadius > 0 ? s.auraRadius ** 2 : 0;
        for (const o of this.towers) {
          if (o !== t && (o.x - t.x) ** 2 + (o.y - t.y) ** 2 > r2) continue;
          const active = (o.guardT ?? 0) > 0;
          o.guardMul = Math.max(active ? o.guardMul ?? 0 : 0, Math.min(0.6, mul));
          o.guardT = Math.max(o.guardT ?? 0, a.duration ?? 5);
        }
        break;
      }
      case 'stasis': {
        const r2 = s.auraRadius ** 2;
        for (const o of this.towers) if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 <= r2) o.stasisT = Math.max(o.stasisT ?? 0, mul);
        this.applySupport(0);
        break;
      }
      case 'bountyBoost':
        t.bountyT = a.duration ?? 8; t.bountyMul = mul;
        break;
    }
    t.abilityCd = a.cooldown;
    const auraKind = a.kind === 'rally' || a.kind === 'mend' || a.kind === 'barrier' || a.kind === 'stasis' || (a.kind === 'guard' && s.auraRadius > 0);
    this.events.push({ type: 'ability', tower: t, name: a.name, kind: a.kind, radius: auraKind ? s.auraRadius : a.kind === 'reveal' ? a.radius ?? 160 : a.kind === 'guard' ? 40 : range, points });
    return true;
  }

  startNextWave(): boolean {
    if (!this.canStartWave()) return false;
    const early = this.earlyBonusNow();
    const w = this.waves.start(this.autoWaves);
    if (!w) return false;
    this.extendEndless();
    if (early > 0) this.payAll(early);
    this.beginWave(w.wave);
    this.events.push({ type: 'waveStart', wave: w.wave, early, title: this.waves.waves[w.wave - 1].title });
    return true;
  }

  // ---------------------------------------------------------------- simulation

  update(dt: number): void {
    if (this.status !== 'playing' || dt <= 0) return;
    // Large frame gaps (tab switch) are split so projectiles don't tunnel.
    while (dt > 0) {
      const step = Math.min(dt, 1 / 30);
      this.step(step);
      dt -= step;
      if (this.status !== 'playing') break;
    }
  }

  private step(dt: number): void {
    this.time += dt;
    this.waves.update(dt, (id, w, hpMul, mods) => this.spawnEnemy(id, w, 0, hpMul, mods));
    this.updateEnemies(dt);
    this.updateUnits(dt);
    this.applySupport(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateEnemyShots(dt);
    this.cleanup();

    this.tickWaveTimer(dt);
    for (const wave of this.waves.collectCleared()) {
      const bonus = Economy.waveBonus(wave);
      this.payAll(bonus);
      this.events.push({ type: 'waveCleared', wave, bonus });
      for (const t of this.towers) {
        if (t.stats.income <= 0) continue;
        const amount = Math.round(t.stats.income);
        this.wallets[t.owner]?.earn(amount);
        t.earned += amount;
        this.events.push({ type: 'income', tower: t, amount });
      }
    }
    if (this.economy.lives <= 0) {
      this.status = 'defeat';
      this.events.push({ type: 'defeat' });
    } else if (this.waves.done && this.enemies.length === 0) {
      this.status = 'victory';
      this.events.push({ type: 'victory' });
    }
  }

  /** A wave just started: fresh towers lose full refunds, and its timer starts (if on and more waves follow). */
  private beginWave(wave: number): void {
    for (const t of this.towers) t.fresh = false;
    this.autoSkip = false;
    this.autoBonus = 0;
    if (this.autoWaves && !this.remote && !this.waves.allStarted) { this.waveDuration = this.waveTimerFor(wave); this.waveTimer = this.waveDuration; }
    else this.waveTimer = -1;
  }

  /**
   * Wave timer: each wave's timer starts with the wave. At zero the next wave comes even if enemies
   * are still on the road, so waves can overlap. Wave 1 waits for the player.
   */
  private tickWaveTimer(dt: number): void {
    if (!this.timed) return;
    // Auto-skip: every enemy of every running wave has spawned and none are left on the map,
    // so the next wave comes after a short countdown. Gaps between groups don't count (still spawning).
    if (!this.autoSkip && !this.waves.allStarted && !this.waves.spawning && this.enemies.length === 0) {
      this.autoBonus = this.earlyBonusNow();
      this.autoSkip = true;
      this.waveTimer = Math.min(this.waveTimer, AUTO_SKIP_DELAY);
    }
    this.waveTimer -= dt;
    if (this.waveTimer > 0) return;
    const early = this.autoSkip ? this.autoBonus : 0;
    const w = this.waves.start(true);
    if (!w) { this.waveTimer = -1; return; }
    this.extendEndless();
    if (early > 0) this.payAll(early);
    this.beginWave(w.wave);
    this.events.push({ type: 'waveStart', wave: w.wave, early, title: this.waves.waves[w.wave - 1].title });
  }

  private spawnEnemy(id: EnemyId, wave: ActiveWave, dist: number, hpMul = 1, mods?: EnemyMod[]): Enemy {
    const def = ENEMIES[id];
    const e = this.enemyPool.pop() ?? ({} as Enemy);
    const big = def.boss || def.miniBoss;
    const elite = !!mods?.includes('elite');
    if (elite) hpMul *= MODS.eliteHp;
    const hp = Math.round(def.hp * (big ? 1 : waveHpScale(wave.wave)) * hpMul * this.map.difficulty * this.difficulty.enemyHp * (this.players > 1 ? COOP.enemyHp : 1));
    e.id = this.nextId++;
    e.def = def;
    e.alive = true;
    e.hp = hp;
    e.maxHp = hp;
    e.armor = Math.min(COMBAT.maxArmor, def.armor + (mods?.includes('armored') ? MODS.armored : 0) + (elite ? MODS.eliteArmor : 0));
    e.hidden = !!def.stealth || !!mods?.includes('hidden');
    e.elite = elite;
    e.dist = dist;
    e.speedMul = 1;
    e.slowTimer = 0;
    e.abilityTimer = def.heal?.interval ?? def.summon?.interval ?? 0;
    e.attackTimer = def.attack ? 0.6 : 0;
    e.specialTimer = def.special ? def.special.interval * 0.6 : 0;
    e.damageMul = (big ? 1 : TOWER_COMBAT.waveDamageScale(wave.wave)) * this.difficulty.enemyDamage * TOWER_COMBAT.enemyDamageMul;
    e.targetTower = null;
    e.wave = wave.wave;
    e.hitFlash = 1;
    e.attackAnim = 1;
    e.shred = 0;
    e.vuln = 0;
    e.vulnTimer = 0;
    e.burn = 0;
    e.burnTimer = 0;
    e.burnSrc = null;
    e.stunTimer = 0;
    e.stunGuard = 0;
    e.disarmTimer = 0;
    e.shield = (def.shield ? Math.round(def.shield * hp / def.hp) : 0) + (mods?.includes('shielded') ? Math.round(hp * MODS.shield) : 0);
    e.maxShield = e.shield;
    e.enraged = false;
    // First skill comes at 60% of its interval; phase 2 skills fire 2s after the phase change.
    e.skillCd = def.skills ? def.skills.map((k) => (k.phase === 2 ? 2 : k.interval * 0.6)) : [];
    e.windupSkill = -1;
    e.windup = 0;
    e.cloak = 0;
    e.haste = 0;
    e.hasteMul = 1;
    e.revived = false;
    e.overcharged = false;
    e.heading = this.path.sample(dist, this.tmp);
    e.x = this.tmp.x;
    e.y = this.tmp.y;
    wave.alive++;
    this.enemies.push(e);
    return e;
  }

  private updateEnemies(dt: number): void {
    const end = this.path.length;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      e.hitFlash += dt;
      e.attackAnim += dt;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.speedMul = 1;
      }
      if (e.vulnTimer > 0) { e.vulnTimer -= dt; if (e.vulnTimer <= 0) e.vuln = 0; }
      if (e.disarmTimer > 0) e.disarmTimer -= dt;
      if (e.stunGuard > 0) e.stunGuard -= dt;
      if (e.ccResist) e.ccResist = Math.max(0, e.ccResist - 0.1 * dt);
      if (e.blastHeat) e.blastHeat = Math.max(0, e.blastHeat - 0.25 * dt);
      if (e.cloak > 0) e.cloak -= dt;
      if (e.haste > 0) { e.haste -= dt; if (e.haste <= 0) e.hasteMul = 1; }
      if (e.windupSkill >= 0 && e.stunTimer > 0) {
        // Stunning a boss mid wind-up cancels the skill.
        const k = e.def.skills![e.windupSkill];
        e.windupSkill = -1;
        this.events.push({ type: 'bossSkill', enemy: e, skill: k.id, name: k.name, stage: 'cancel', radius: k.radius, windup: 0 });
      }
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        const src = e.burnSrc && e.burnSrc.alive ? e.burnSrc : null;
        this.applyDamage(e, e.burn * dt * (1 - (e.def.resist?.fire ?? 0)) * (1 + e.vuln), src);
        if (!e.alive) continue;
      }
      const stunned = e.stunTimer > 0;
      if (stunned) e.stunTimer -= dt;
      else if (this.units.length > 0 && this.blockedByUnit(e)) { /* held up by a Motor Pool unit */ }
      else e.dist += e.def.speed * e.speedMul * (e.chill ?? 1) * (e.enraged ? e.def.enrage!.speed : 1) * (e.haste > 0 ? e.hasteMul : 1) * dt;
      if (e.dist >= end) {
        this.loseLives(e.def.leakDamage);
        this.events.push({ type: 'leak', enemy: e, def: e.def, x: e.x, y: e.y, damage: e.def.leakDamage });
        this.removeEnemy(e);
        continue;
      }
      e.heading = this.path.sample(e.dist, this.tmp);
      e.x = this.tmp.x;
      e.y = this.tmp.y;

      const def = e.def;
      if (stunned) continue;
      if (def.heal || def.summon) {
        e.abilityTimer -= dt;
        if (e.abilityTimer <= 0) {
          if (def.heal) {
            e.abilityTimer = def.heal.interval;
            this.healAround(e, def.heal.radius, def.heal.fraction);
          } else if (def.summon) {
            e.abilityTimer = def.summon.interval * (e.enraged ? 0.5 : 1);
            const w = this.waves.find(e.wave);
            if (w) {
              for (let k = 0; k < def.summon.count; k++) this.spawnEnemy(def.summon.into, w, Math.max(0, e.dist - 18 - k * 14));
              this.events.push({ type: 'summon', enemy: e });
            }
          }
        }
      }
      // Field Outposts don't move and crumble on their own after about 30 seconds.
      if (def.speed === 0) { this.applyDamage(e, e.maxHp * dt / 30, null); if (!e.alive) continue; }
      if (def.attack && this.towers.length > 0 && e.disarmTimer <= 0) this.enemyAttack(e, def.attack, dt);
      if (def.special) this.enemySpecial(e, dt);
      if (def.skills) this.bossSkills(e, def.skills, dt);
    }
  }

  // ---------------------------------------------------------------- boss skills

  private bossSkills(e: Enemy, skills: BossSkill[], dt: number): void {
    if (e.windupSkill >= 0) {
      e.windup -= dt;
      if (e.windup > 0) return;
      const k = skills[e.windupSkill];
      e.windupSkill = -1;
      this.fireBossSkill(e, k);
      return;
    }
    for (let i = 0; i < skills.length; i++) {
      const k = skills[i];
      if (k.phase === 2 && !e.enraged) continue;
      e.skillCd[i] -= dt;
      if (e.skillCd[i] > 0) continue;
      if (k.id === 'overcharge' && e.overcharged) { e.skillCd[i] = Infinity; continue; }
      if (NEEDS_TOWER.has(k.id) && !this.towers.some((t) => t.alive && (t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= k.radius * k.radius)) { e.skillCd[i] = 1; continue; }
      // Phase 1 skills come faster once the boss is in phase 2.
      e.skillCd[i] = k.interval * this.difficulty.bossSkillCd * (e.enraged && k.phase !== 2 ? 0.75 : 1);
      e.windupSkill = i;
      e.windup = k.windup;
      this.events.push({ type: 'bossSkill', enemy: e, skill: k.id, name: k.name, stage: 'windup', radius: k.radius, windup: k.windup });
      return;
    }
  }

  private fireBossSkill(e: Enemy, k: BossSkill): void {
    const r2 = k.radius * k.radius;
    const near = (o: { x: number; y: number }) => (o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= r2;
    switch (k.id) {
      case 'smoke':
        for (const o of this.enemies) if (o.alive && near(o)) o.cloak = Math.max(o.cloak, k.duration);
        break;
      case 'sappers': {
        const w = this.waves.find(e.wave);
        if (w) for (let j = 0; j < k.power; j++) this.spawnEnemy('sapper', w, Math.max(0, e.dist - 20 - j * 14));
        break;
      }
      case 'warcry':
        for (const o of this.enemies) {
          if (!o.alive || !near(o)) continue;
          o.haste = k.duration;
          o.hasteMul = Math.max(o.hasteMul, k.power);
          if (k.heal && o !== e) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * k.heal);
        }
        break;
      case 'charge':
        e.haste = k.duration;
        e.hasteMul = k.power;
        e.stunTimer = 0;
        e.stunGuard = Math.max(e.stunGuard, k.duration + 0.5);
        break;
      case 'lockdown':
        for (const t of this.towers) {
          if (!t.alive || !near(t)) continue;
          t.jam = Math.max(t.jam, k.duration);
          t.boost = 0;
          t.boostMul = 1;
          if (this.hasAbility(t)) t.abilityCd = Math.max(t.abilityCd, k.power);
        }
        break;
      case 'barrier':
        e.maxShield = Math.round(e.maxHp * k.power);
        e.shield = e.maxShield;
        break;
      case 'slam':
        for (const t of this.towers.slice()) {
          if (!t.alive || !near(t)) continue;
          this.stunTower(t, k.duration, true);
          this.damageTower(t, 0, e.def.id, (k.pct ?? 0) * e.damageMul);
        }
        break;
      case 'blight':
        for (const t of this.towers.slice()) {
          if (!t.alive || !near(t)) continue;
          t.jam = Math.max(t.jam, k.duration);
          this.damageTower(t, 0, e.def.id, (k.pct ?? 0) * e.damageMul);
        }
        break;
      case 'siphon':
        for (const w of this.wallets) w.gold = Math.max(0, w.gold - Math.round(k.power * (e.enraged ? 1.5 : 1)));
        break;
      case 'corrupt': {
        const t = this.pickTower(e, k.radius, 'valuable');
        if (t) { this.stunTower(t, k.duration, true); if (this.hasAbility(t)) t.abilityCd = Math.max(t.abilityCd, k.duration); }
        break;
      }
      case 'guards': {
        const w = this.waves.find(e.wave);
        if (w) for (let j = 0; j < k.power; j++) this.spawnEnemy('aegis', w, Math.max(0, e.dist - 16 - j * 14), 1, e.def.boss ? ['elite', 'shielded'] : ['shielded']);
        break;
      }
      case 'rockets': {
        const ts = this.towers.filter((t) => t.alive && near(t)).sort((a, b) => b.invested - a.invested).slice(0, k.power);
        for (let j = 0; j < ts.length; j++) this.fireShot(e.x, e.y, ts[j], 'rocket', 420 + j * 40, 0, 0, e.def.id, (k.pct ?? 0) * e.damageMul);
        break;
      }
      case 'overcharge':
        e.overcharged = true;
        e.maxShield = Math.round(e.maxHp * k.power);
        e.shield = e.maxShield;
        e.stunTimer = 0;
        break;
      case 'outpost': {
        const w = this.waves.find(e.wave);
        if (w) for (let j = 0; j < k.power; j++) this.spawnEnemy('outpost', w, Math.max(0, e.dist - j * 20));
        break;
      }
      case 'vanish':
        e.cloak = Math.max(e.cloak, k.duration);
        break;
    }
    this.events.push({ type: 'bossSkill', enemy: e, skill: k.id, name: k.name, stage: 'fire', radius: k.radius, windup: 0 });
  }

  // ---------------------------------------------------------------- enemies vs towers

  /** Chooses a tower within `range` of the enemy according to its targeting rule. */
  private pickTower(e: Enemy, range: number, rule: EnemyAttack['target'], style?: EnemyAttack['style']): Tower | null {
    let best: Tower | null = null;
    let bestScore = -Infinity;
    const r2 = range * range;
    for (const t of this.towers) {
      if (!t.alive) continue;
      // Airborne (Chopper Pad): melee and grenade attackers can't reach it.
      if (t.def.passive?.id === 'airborne' && (style === 'melee' || style === 'area')) continue;
      const d2 = (t.x - e.x) ** 2 + (t.y - e.y) ** 2;
      if (d2 > r2) continue;
      let score = -d2;
      if (rule === 'valuable') score = t.invested * 1e6 - d2;
      else if (rule === 'support') score = (t.def.kind === 'support' ? 1e9 : 0) - d2;
      // Hidden Nest (Marksman): only picked when no other tower is in range.
      if (t.def.passive?.id === 'hiddenNest') score -= 1e12;
      if (t.stats.taunt) score += 1e13;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  private enemyAttack(e: Enemy, a: EnemyAttack, dt: number): void {
    const t0 = e.targetTower;
    if (t0 && (!t0.alive || (t0.x - e.x) ** 2 + (t0.y - e.y) ** 2 > a.range * a.range)) e.targetTower = null;
    e.attackTimer -= dt;
    if (e.attackTimer > 0) return;
    if (!e.targetTower) e.targetTower = this.pickTower(e, a.range, a.target, a.style);
    const t = e.targetTower;
    if (!t) { e.attackTimer = 0.15; return; }
    e.attackTimer = 1 / a.rate;
    e.attackAnim = 0;
    const dmg = a.damage * e.damageMul, pct = (a.pct ?? 0) * e.damageMul, stun = a.stun ?? 0;
    this.events.push({ type: 'enemyAttack', enemy: e, tower: t, style: a.style });
    switch (a.style) {
      case 'melee':
        this.stunTower(t, stun);
        this.damageTower(t, dmg, e.def.id, pct);
        if (t.stats.thorns > 0) this.applyDamage(e, t.stats.thorns, t.alive ? t : null);
        break;
      case 'ranged':
        this.fireShot(e.x, e.y, t, a.damage >= 18 || pct >= 0.1 ? 'rocket' : 'bullet', a.projectileSpeed ?? 400, dmg, 0, e.def.id, pct, stun);
        break;
      case 'area':
        this.fireShot(e.x, e.y, t, 'grenade', a.projectileSpeed ?? 250, dmg, a.radius ?? 60, e.def.id, pct, stun);
        break;
      case 'suicide':
        // Dives onto the tower and detonates; no bounty for the player.
        this.events.push({ type: 'shotImpact', x: t.x, y: t.y, radius: a.radius ?? 60, style: 'suicide' });
        this.damageTowersAround(t.x, t.y, a.radius ?? 60, dmg, e.def.id, pct, stun);
        this.removeEnemy(e);
        break;
    }
  }

  private enemySpecial(e: Enemy, dt: number): void {
    const sp = e.def.special!;
    e.specialTimer -= dt;
    if (e.specialTimer > 0) return;
    e.specialTimer = sp.interval;
    if (sp.type === 'barrage') {
      const targets = this.towers.filter((t) => t.alive && (t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= sp.range * sp.range);
      if (targets.length === 0) { e.specialTimer = 1; return; }
      this.events.push({ type: 'barrage', enemy: e });
      for (let k = 0; k < sp.count; k++) {
        const t = targets[Math.floor(this.rng() * targets.length)];
        this.fireShot(e.x, e.y, t, 'shell', 200 + k * 30, sp.damage * e.damageMul, sp.radius, e.def.id);
      }
    } else {
      let any = false;
      for (const t of this.towers) {
        if (!t.alive || (t.x - e.x) ** 2 + (t.y - e.y) ** 2 > sp.radius * sp.radius) continue;
        any = true;
        this.stunTower(t, sp.stun, true);
        this.damageTower(t, sp.damage * e.damageMul, e.def.id);
      }
      if (any) this.events.push({ type: 'emp', x: e.x, y: e.y, radius: sp.radius });
      else e.specialTimer = 1;
    }
  }

  private fireShot(x: number, y: number, t: Tower, style: EnemyShot['style'], speed: number, damage: number, radius: number, src: string, pct = 0, stun = 0): void {
    const s = this.shotPool.pop() ?? ({} as EnemyShot);
    s.id = this.nextId++;
    s.alive = true;
    s.style = style;
    s.x = s.sx = x;
    s.y = s.sy = y;
    s.tx = t.x;
    s.ty = t.y;
    s.target = t;
    s.speed = speed;
    s.damage = damage;
    s.radius = radius;
    s.pct = pct;
    s.stun = stun;
    s.src = src;
    this.enemyShots.push(s);
  }

  private updateEnemyShots(dt: number): void {
    for (const s of this.enemyShots) {
      if (!s.alive) continue;
      const dx = s.tx - s.x, dy = s.ty - s.y;
      const d = Math.hypot(dx, dy), move = s.speed * dt;
      if (d > move + 2) { s.x += (dx / d) * move; s.y += (dy / d) * move; continue; }
      s.alive = false;
      s.x = s.tx; s.y = s.ty;
      this.events.push({ type: 'shotImpact', x: s.tx, y: s.ty, radius: s.radius, style: s.style });
      if (s.radius > 0) this.damageTowersAround(s.tx, s.ty, s.radius, s.damage, s.src, s.pct, s.stun);
      else if (s.target && s.target.alive) { this.stunTower(s.target, s.stun); this.damageTower(s.target, s.damage, s.src, s.pct); }
    }
  }

  private damageTowersAround(x: number, y: number, radius: number, dmg: number, src: string, pct = 0, stun = 0): void {
    // Copy: destroying a tower mutates the list.
    for (const t of this.towers.slice()) {
      if (t.alive && (t.x - x) ** 2 + (t.y - y) ** 2 <= (radius + TILE * 0.2) ** 2) { this.stunTower(t, stun); this.damageTower(t, dmg, src, pct); }
    }
  }

  /**
   * Stuns a tower (it can't fire). Towers under a Hardened Grid relay are immune, and after a stun
   * a tower can't be stunned again by enemy attacks for a short while, so stuns can't chain forever.
   * Boss EMPs (`force`) ignore that guard.
   */
  private stunTower(t: Tower, seconds: number, force = false): void {
    if (!t.alive || seconds <= 0 || t.empImmune || (!force && t.stunGuard > 0)) return;
    if (t.def.passive?.id === 'resonantHull') seconds = Math.min(seconds, 1);
    if (t.stun < seconds) { t.stun = seconds; this.events.push({ type: 'towerStun', tower: t, seconds }); }
    t.stunGuard = Math.max(t.stunGuard, seconds + TOWER_COMBAT.stunGuard);
  }

  private damageTower(t: Tower, dmg: number, src = '?', pct = 0): void {
    if (!t.alive || !this.difficulty.towerDamage) return;
    dmg += pct * t.maxHp;
    if (dmg <= 0) return;
    dmg *= 1 - Math.min(0.6, t.stats.armor + t.buffArmor);
    if ((t.guardT ?? 0) > 0) dmg *= 1 - (t.guardMul ?? 0); // Brace / Take Cover
    if (t.shield > 0) {
      const soak = Math.min(t.shield, dmg);
      t.shield -= soak;
      dmg -= soak;
      t.lastHit = 0;
      if (dmg <= 0.01) return;
    }
    this.towerDamageBy[src] = (this.towerDamageBy[src] ?? 0) + Math.min(dmg, t.hp);
    t.hp -= dmg;
    t.lastHit = 0;
    this.events.push({ type: 'towerHit', tower: t, damage: dmg });
    if (t.hp <= 0) {
      t.hp = 0;
      this.towersLost++;
      this.events.push({ type: 'towerDestroyed', tower: t, x: t.x, y: t.y });
      this.onTowerDestroyed(t);
      this.removeTower(t);
    }
  }

  /** Passives that trigger when a tower is destroyed by enemies (not when sold). */
  private onTowerDestroyed(t: Tower): void {
    const id = t.def.passive?.id;
    if (id === 'insured') {
      const amount = Math.round(t.invested * 0.5);
      this.wallets[t.owner]?.earn(amount);
      t.earned += amount;
      this.events.push({ type: 'income', tower: t, amount });
    } else if (id === 'fuelTanks') {
      this.events.push({ type: 'shotImpact', x: t.x, y: t.y, radius: 80, style: 'suicide' });
      for (const e of this.enemies) {
        if (!e.alive || e.def.flying || (e.x - t.x) ** 2 + (e.y - t.y) ** 2 > 80 * 80) continue;
        e.burn = Math.max(e.burnTimer > 0 ? e.burn : 0, 25 * TOWER_COMBAT.damageMul);
        e.burnTimer = Math.max(e.burnTimer, 4);
        e.burnSrc = null;
      }
    }
  }

  private removeTower(t: Tower): void {
    const i = this.towers.indexOf(t);
    if (i >= 0) this.towers.splice(i, 1);
    t.alive = false;
    t.target = null;
    this.towerAt.delete(`${t.col},${t.row}`);
    for (const p of this.projectiles) if (p.tower === t) p.alive = false;
    for (const e of this.enemies) if (e.targetTower === t) e.targetTower = null;
    for (const s of this.enemyShots) if (s.target === t) s.target = null;
    for (const u of this.units) if (u.tower === t) u.alive = false;
  }

  // ---------------------------------------------------------------- towers

  /** Auras (Command Relay, Overwatch, Radar) buff towers around them. Auras don't stack; the best value of each kind applies. */
  /** Recomputes aura buffs without simulating (co-op guest mirror). */
  refreshAuras(): void { this.applySupport(0); }

  private applySupport(dt: number): void {
    for (const t of this.towers) {
      t.buffDamage = 0;
      t.buffRate = 0;
      t.buffRange = 0;
      t.buffArmor = 0;
      t.empImmune = false;
      t.detects = t.stats.detect;
      t.hex = 1;
      t.shieldCap = 0;
      t.shieldRegen = 0;
      if (t.stats.selfRepair > 0 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.stats.selfRepair * dt);
    }
    for (const r of this.towers) {
      const a = r.stats;
      if (a.auraRadius <= 0 || r.stun > 0) continue;
      const r2 = a.auraRadius * a.auraRadius;
      for (const t of this.towers) {
        if ((t.x - r.x) ** 2 + (t.y - r.y) ** 2 > r2) continue;
        if (a.auraDetect) t.detects = true;
        if (t === r) {
          // Self-Shield (Aegis Generator) covers itself too.
          if (r.def.passive?.id === 'selfShield') { t.shieldCap = Math.max(t.shieldCap, a.auraShield); t.shieldRegen = Math.max(t.shieldRegen, a.auraShieldRegen); }
          continue;
        }
        if (a.auraDamage > t.buffDamage) t.buffDamage = a.auraDamage;
        if (a.auraRate > t.buffRate) t.buffRate = a.auraRate;
        if (a.auraRange > t.buffRange) t.buffRange = a.auraRange;
        if (a.auraArmor > t.buffArmor) t.buffArmor = a.auraArmor;
        if (a.auraEmpImmune) t.empImmune = true;
        if (a.auraRepair > 0 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + a.auraRepair * dt);
        if (a.auraShield > t.shieldCap) t.shieldCap = a.auraShield;
        if (a.auraShieldRegen > t.shieldRegen) t.shieldRegen = a.auraShieldRegen;
      }
    }
    this.applyPassives(dt);
    // Aegis shields recharge up to their size; a Barrier Pulse can overfill them, which drains back slowly.
    for (const t of this.towers) {
      if (t.shield < t.shieldCap) t.shield = Math.min(t.shieldCap, t.shield + t.shieldRegen * dt);
      else if (t.shield > t.shieldCap) t.shield = Math.max(t.shieldCap, t.shield - Math.max(5, t.shieldCap * 0.05) * dt);
    }
    // Hexers weaken towers around them.
    for (const e of this.enemies) {
      const hx = e.def.hex;
      if (!hx || !e.alive) continue;
      const r2 = hx.radius * hx.radius;
      for (const t of this.towers) if ((t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= r2 && hx.mul < t.hex) t.hex = hx.mul;
    }
  }

  /** v2.4 ability timers and passives that work like auras (run with the support pass every frame). */
  private applyPassives(dt: number): void {
    for (const e of this.enemies) e.chill = 1;
    for (const t of this.towers) {
      // Spotter Flare / Thermal Sweep and Stasis Field.
      if ((t.revealT ?? 0) > 0) t.detects = true;
      if ((t.stasisT ?? 0) > 0) t.empImmune = true;
      const id = t.def.passive?.id;
      if (!id || t.stun > 0) continue;
      if (id === 'sandbagLine') {
        // +8% damage per other Rifle Post within 100, up to +24%. Adds on top of Relay buffs.
        let n = 0;
        for (const o of this.towers) if (o !== t && o.type === 'rifle' && (o.x - t.x) ** 2 + (o.y - t.y) ** 2 <= 100 * 100) n++;
        t.buffDamage += Math.min(0.24, 0.08 * n);
      } else if (id === 'triage' && dt > 0) {
        // The most damaged tower in range gets the aura's healing a second time.
        const r2 = t.stats.auraRadius ** 2;
        let worst: Tower | null = null;
        for (const o of this.towers) if (o !== t && o.hp < o.maxHp && (o.x - t.x) ** 2 + (o.y - t.y) ** 2 <= r2 && (!worst || o.hp / o.maxHp < worst.hp / worst.maxHp)) worst = o;
        if (worst) worst.hp = Math.min(worst.maxHp, worst.hp + t.stats.auraRepair * dt);
      } else if (id === 'chillField') {
        const range = this.range(t);
        for (const e of this.enemies) if (e.alive && (!e.def.flying || t.stats.hitsAir) && inRange(e, t.x, t.y, range)) e.chill = 0.9;
      }
    }
  }

  private filterFor(t: Tower, exclude?: ReadonlySet<Enemy>): TargetFilter {
    return { detects: t.detects, air: t.stats.hitsAir, ground: t.stats.hitsGround, exclude };
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      const s = t.stats;
      t.lastHit += dt;
      if (t.stunGuard > 0) t.stunGuard -= dt;
      if (t.abilityCd > 0) t.abilityCd = Math.max(0, t.abilityCd - dt);
      if (t.boost > 0) { t.boost -= dt; if (t.boost <= 0) { t.boost = 0; t.boostMul = 1; } }
      if (t.revealT) t.revealT = Math.max(0, t.revealT - dt);
      if (t.stasisT) t.stasisT = Math.max(0, t.stasisT - dt);
      if (t.guardT) { t.guardT = Math.max(0, t.guardT - dt); if (t.guardT === 0) t.guardMul = 0; }
      if (t.bountyT) { t.bountyT = Math.max(0, t.bountyT - dt); if (t.bountyT === 0) t.bountyMul = 1; }
      if (t.jam > 0) t.jam -= dt;
      if (t.heli) this.flyHeli(t, t.heli, dt);
      if (t.stun > 0) { t.stun -= dt; t.spin = 0; continue; }
      const range = this.range(t);
      // A Chopper Pad fights from wherever its helicopter is.
      const ox = t.heli ? t.heli.x : t.x, oy = t.heli ? t.heli.y : t.y;
      if (s.intercept > 0) this.intercept(t, range, dt);
      if (t.def.kind === 'support' || t.def.kind === 'income') continue;
      if (t.def.kind === 'summon') { this.deploy(t, dt); continue; }
      t.cooldown -= dt;
      t.retarget -= dt;
      const f = this.filterFor(t);
      if (t.target && (!inRange(t.target, ox, oy, range) || !canTarget(t.target, f))) t.target = null;
      if (t.retarget <= 0 && (!t.target || t.mode !== 'first')) {
        t.retarget = 0.1;
        t.target = pickTarget(this.enemies, ox, oy, range, t.mode, f);
      }
      if (s.spinUp) {
        // Hot Barrels (Gatling): the spin holds for 3s after losing a target.
        if (t.target) { t.spin = Math.min(1, t.spin + dt / s.spinUp); if (t.def.passive?.id === 'hotBarrels') t.spinHold = 3; }
        else if ((t.spinHold ?? 0) > 0) t.spinHold! -= dt;
        else t.spin = Math.max(0, t.spin - dt / s.spinUp * 2);
      }
      if (!t.target) { if (t.cooldown < 0) t.cooldown = 0; continue; }
      t.angle = Math.atan2(t.target.y - oy, t.target.x - ox);
      if (t.cooldown > 0) continue;
      // Re-pick at the moment of firing so "first" always shoots the leader.
      t.target = pickTarget(this.enemies, ox, oy, range, t.mode, f) ?? t.target;
      t.angle = Math.atan2(t.target.y - oy, t.target.x - ox);
      let rate = s.fireRate * (1 + t.buffRate) * (t.boost > 0 ? t.boostMul : 1) * (t.jam > 0 ? 0.5 : 1);
      if (s.spinUp) rate *= s.spinMin + (1 - s.spinMin) * t.spin;
      t.cooldown += 1 / rate;
      if (t.cooldown < 0) t.cooldown = 0;
      const dmg = s.damage * (1 + t.buffDamage);
      this.events.push({ type: 'fire', tower: t });
      // Multishot: extra shots pick other targets in range, otherwise the main one again.
      const main = t.target;
      this.fire(t, s, main, dmg, range);
      if (s.multishot > 1) {
        const used = new Set<Enemy>([main]);
        for (let k = 1; k < s.multishot; k++) {
          const o = pickTarget(this.enemies, ox, oy, range, t.mode, this.filterFor(t, used)) ?? main;
          used.add(o);
          if (o.alive) this.fire(t, s, o, dmg, range);
        }
        t.angle = Math.atan2(main.y - oy, main.x - ox);
      }
    }
  }

  /** Shoots down one incoming enemy shell, grenade or rocket in range. */
  private intercept(t: Tower, range: number, dt: number): void {
    t.interceptCd -= dt;
    if (t.interceptCd > 0) return;
    t.interceptCd = 0;
    const r2 = range * range;
    let best: EnemyShot | null = null, bestD = Infinity;
    for (const sh of this.enemyShots) {
      if (!sh.alive || sh.style === 'bullet') continue;
      const d2 = (sh.x - t.x) ** 2 + (sh.y - t.y) ** 2;
      if (d2 > r2) continue;
      // Prefer the shot closest to landing.
      const left = (sh.tx - sh.x) ** 2 + (sh.ty - sh.y) ** 2;
      if (left < bestD) { bestD = left; best = sh; }
    }
    if (!best) return;
    best.alive = false;
    t.interceptCd = 1 / t.stats.intercept;
    this.events.push({ type: 'intercept', tower: t, x: best.x, y: best.y });
  }

  private fire(t: Tower, s: TowerStats, target: Enemy, dmg: number, range: number): void {
    switch (t.def.kind) {
      case 'projectile': {
        const p = this.projectilePool.pop() ?? ({} as Projectile);
        const a = Math.atan2(target.y - t.y, target.x - t.x);
        p.id = this.nextId++;
        p.alive = true;
        p.tower = t;
        p.x = t.x + Math.cos(a) * 18;
        p.y = t.y + Math.sin(a) * 18;
        p.target = target;
        p.tx = target.x;
        p.ty = target.y;
        p.speed = t.def.projectileSpeed ?? 500;
        p.damage = dmg;
        p.splash = s.splash;
        this.projectiles.push(p);
        break;
      }
      case 'chain': {
        const points = [{ x: t.x, y: t.y - 12 }];
        this.chainFrom(t, s, target, dmg, Math.max(1, s.chains), points);
        this.events.push({ type: 'chain', tower: t, points });
        break;
      }
      case 'hitscan': {
        const crit = s.critChance > 0 && this.rng() < s.critChance;
        const x = target.x, y = target.y;
        this.events.push({ type: 'snipe', tower: t, x, y, crit });
        if (s.chains > 1) {
          // Ricochet: bounces on to nearby enemies.
          const points = [{ x, y }];
          this.chainFrom(t, s, target, dmg * (crit ? s.critMultiplier : 1), s.chains, points);
          if (points.length > 2) this.events.push({ type: 'chain', tower: t, points });
        } else this.hit(target, dmg * (crit ? s.critMultiplier : 1), t);
        break;
      }
      case 'air': {
        this.events.push({ type: 'heliFire', tower: t, x: target.x, y: target.y, splash: s.splash });
        if (s.splash > 0) {
          const f = this.filterFor(t);
          for (const e of this.enemies.slice()) if (canTarget(e, f) && inRange(e, target.x, target.y, s.splash + e.def.radius)) this.hit(e, dmg, t);
        } else this.hit(target, dmg, t);
        break;
      }
      case 'pellets': {
        // The main target takes half the pellets; the rest spread over others in the cone, nearest first.
        const half = s.spread / 2;
        const f = this.filterFor(t);
        const cone: Enemy[] = [];
        for (const o of this.enemies) {
          if (o === target || !canTarget(o, f) || !inRange(o, t.x, t.y, range)) continue;
          const ang = Math.atan2(o.y - t.y, o.x - t.x) - t.angle;
          if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) <= half) cone.push(o);
        }
        cone.sort((a, b) => (a.x - t.x) ** 2 + (a.y - t.y) ** 2 - ((b.x - t.x) ** 2 + (b.y - t.y) ** 2));
        let pellets = Math.max(1, Math.round(s.pellets));
        const main = Math.max(1, Math.ceil(pellets / 2));
        pellets -= main;
        const others = cone.slice(0, pellets);
        const mainHits = main + (pellets - others.length);
        this.hit(target, dmg * mainHits, t, mainHits);
        for (const o of others) this.hit(o, dmg, t);
        this.events.push({ type: 'blast', tower: t, angle: t.angle, range, spread: s.spread });
        break;
      }
      case 'rail': {
        const a = Math.atan2(target.y - t.y, target.x - t.x);
        const ex = t.x + Math.cos(a) * range, ey = t.y + Math.sin(a) * range;
        const f = this.filterFor(t);
        let hits = 0;
        for (const o of this.enemies.slice()) {
          if (!canTarget(o, f)) continue;
          if (distToSegment(o.x, o.y, t.x, t.y, ex, ey) <= s.lineWidth + o.def.radius) { this.hit(o, dmg, t); hits++; }
        }
        this.events.push({ type: 'rail', tower: t, x: ex, y: ey, hits });
        break;
      }
      case 'support':
      case 'income':
      case 'summon':
        break;
    }
  }

  /** Hits `first`, then jumps to the nearest un-hit enemy within chainRange, `count` hits in total. */
  private chainFrom(t: Tower, s: TowerStats, first: Enemy, dmg: number, count: number, points: { x: number; y: number }[]): void {
    const hit = new Set<Enemy>();
    const f = this.filterFor(t, hit);
    let cur: Enemy | null = first;
    for (let n = 0; n < count && cur; n++) {
      hit.add(cur);
      points.push({ x: cur.x, y: cur.y });
      const from: Enemy = cur;
      this.hit(cur, dmg, t);
      dmg *= s.chainFalloff;
      cur = null;
      let best = s.chainRange ** 2;
      for (const o of this.enemies) {
        if (!canTarget(o, f)) continue;
        const d2 = (o.x - from.x) ** 2 + (o.y - from.y) ** 2;
        if (d2 <= best) { best = d2; cur = o; }
      }
    }
  }

  private healAround(src: Enemy, radius: number, fraction: number): void {
    let healed = false;
    for (const o of this.enemies) {
      if (!o.alive || o === src || o.hp >= o.maxHp || !inRange(o, src.x, src.y, radius)) continue;
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * fraction);
      healed = true;
    }
    if (healed) this.events.push({ type: 'heal', enemy: src, radius });
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      if (p.target && p.target.alive) { p.tx = p.target.x; p.ty = p.target.y; } else p.target = null;
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const d = Math.hypot(dx, dy);
      const move = p.speed * dt;
      if (d <= move + 4) {
        p.x = p.tx; p.y = p.ty;
        this.impact(p);
      } else {
        p.x += (dx / d) * move;
        p.y += (dy / d) * move;
      }
    }
  }

  private impact(p: Projectile): void {
    p.alive = false;
    const t = p.tower;
    if (p.splash > 0) {
      const f = this.filterFor(t);
      for (const e of this.enemies.slice()) {
        if (!canTarget(e, f) || !inRange(e, p.tx, p.ty, p.splash + e.def.radius)) continue;
        this.hit(e, p.damage, t);
      }
    } else if (p.target && p.target.alive) {
      this.hit(p.target, p.damage, t);
    }
    this.events.push({ type: 'impact', x: p.tx, y: p.ty, tower: t, splash: p.splash });
  }

  private applySlow(e: Enemy, slow: number, duration: number): void {
    const f = slowFactor(slow, e.def.slowResist ?? 0);
    if (f <= e.speedMul || e.slowTimer <= 0) e.speedMul = f;
    e.slowTimer = Math.max(e.slowTimer, duration);
  }

  /**
   * A tower hits an enemy: armor (minus pierce and shred), resistances, marks and bonuses,
   * then on-hit effects. `hits` lets a multi-pellet hit apply armor once per pellet.
   */
  private hit(e: Enemy, raw: number, t: Tower, hits = 1): void {
    if (!e.alive) return;
    const s = t.stats, def = e.def;
    raw *= t.hex;
    // Tethered bosses shrug off most direct fire until phase 2.
    if (def.tether && !e.enraged) raw *= 1 - def.tether.reduce;
    if (e.shield > 0) {
      // The shield soaks the hit first, ignoring armor; energy cuts through it twice as fast.
      const mul = s.damageType === 'energy' ? 2 : 1;
      const soaked = Math.min(e.shield, raw * mul);
      e.shield -= soaked;
      e.hitFlash = 0;
      if (t) t.damageDealt += soaked / mul;
      raw -= soaked / mul;
      if (raw <= 0.001) return;
    }
    const armor = Math.max(0, e.armor - e.shred - s.armorPierce);
    let dmg = mitigate(raw / hits, armor) * hits;
    dmg *= 1 - (def.resist?.[s.damageType] ?? 0);
    let bonus = e.vulnTimer > 0 ? e.vuln : 0;
    if (s.bossBonus && (def.boss || def.miniBoss)) bonus += s.bossBonus;
    if (s.airBonus && def.flying) bonus += s.airBonus;
    if (s.debuffBonus && (e.slowTimer > 0 || e.stunTimer > 0 || e.vulnTimer > 0)) bonus += s.debuffBonus;
    this.applyDamage(e, dmg * (1 + bonus), t);
    if (!e.alive) return;

    const big = def.boss ? 0.25 : def.miniBoss ? 0.5 : 1;
    if (s.slow < 1) this.applySlow(e, s.slow, s.slowDuration);
    if (s.burn > 0) {
      e.burn = Math.max(e.burnTimer > 0 ? e.burn : 0, s.burn);
      e.burnTimer = Math.max(e.burnTimer, s.burnDuration);
      e.burnSrc = t;
    }
    if (s.mark > 0) {
      e.vuln = Math.max(e.vulnTimer > 0 ? e.vuln : 0, s.mark);
      e.vulnTimer = Math.max(e.vulnTimer, s.markDuration);
    }
    if (s.shred > 0 && e.shred < s.shredMax) e.shred = Math.min(s.shredMax, e.shred + s.shred);
    if (s.disarm > 0) e.disarmTimer = Math.max(e.disarmTimer, s.disarm * big);
    if (s.knockback > 0 && !def.flying && !def.boss) e.dist = Math.max(0, e.dist - s.knockback * big);
    if (s.stunChance > 0 && e.stunGuard <= 0 && this.rng() < s.stunChance) {
      e.stunTimer = s.stunDuration * big;
      e.stunGuard = e.stunTimer + 1;
      this.events.push({ type: 'stun', enemy: e });
    }
  }

  private applyDamage(e: Enemy, dmg: number, t: Tower | null): void {
    if (!e.alive || dmg <= 0) return;
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    e.hitFlash = 0;
    if (t) t.damageDealt += dealt;
    const rage = e.def.enrage;
    if (rage && !e.enraged && e.hp > 0 && e.hp < e.maxHp * rage.at) {
      e.enraged = true;
      e.damageMul *= rage.damage;
      if (e.def.summon) e.abilityTimer = Math.min(e.abilityTimer, 1);
      this.events.push({ type: 'enrage', enemy: e });
    }
    if (e.hp <= 0 && e.def.revive && !e.revived) {
      // Gets back up once.
      e.revived = true;
      e.hp = Math.round(e.maxHp * e.def.revive);
      e.burn = 0;
      e.burnTimer = 0;
      e.stunTimer = Math.max(e.stunTimer, 0.6);
      this.events.push({ type: 'heal', enemy: e, radius: 30 });
      return;
    }
    if (e.hp <= 0) {
      if (t) t.kills++;
      this.kills++;
      this.kill(e);
    }
  }

  private kill(e: Enemy): void {
    let reward = Math.round(e.def.reward * ECONOMY.rewardMul * this.difficulty.rewardMul * (e.elite ? MODS.eliteReward : 1));
    this.payAll(reward);
    // Supply Depot salvage: the best depot covering the spot pays its owner extra.
    // Scrap Drive (bountyBoost) adds its multiplier on top of the depot's salvage bounty while it lasts.
    const bountyOf = (t: Tower) => t.stats.bounty + ((t.bountyT ?? 0) > 0 ? (t.bountyMul ?? 1) - 1 : 0);
    let depot: Tower | null = null;
    for (const t of this.towers) if (bountyOf(t) > 0 && t.stun <= 0 && inRange(e, t.x, t.y, this.range(t)) && (!depot || bountyOf(t) > bountyOf(depot))) depot = t;
    if (depot) {
      const extra = Math.round(reward * bountyOf(depot));
      this.wallets[depot.owner]?.earn(extra);
      depot.earned += extra;
      reward += extra;
    }
    this.events.push({ type: 'death', enemy: e, def: e.def, x: e.x, y: e.y, reward });
    const split = e.def.split;
    const w = this.waves.find(e.wave);
    this.removeEnemy(e);
    // Every death near a tethered boss tears some of its health away.
    for (const o of this.enemies) {
      const tt = o.def.tether;
      if (!tt || !o.alive || o === e || (o.x - e.x) ** 2 + (o.y - e.y) ** 2 > tt.radius * tt.radius) continue;
      this.applyDamage(o, o.maxHp * tt.share * (1 - Math.min(COMBAT.maxArmor, o.armor) * 0.5), null);
    }
    if (split && w) for (let k = 0; k < split.count; k++) this.spawnEnemy(split.into, w, Math.max(0, e.dist - k * 12));
  }

  private removeEnemy(e: Enemy): void {
    e.alive = false;
    e.targetTower = null;
    e.burnSrc = null;
    const w = this.waves.find(e.wave);
    if (w) w.alive--;
  }

  /** Swap-removes dead entities into their pools. */
  private cleanup(): void {
    // Drop references to dead enemies before they are recycled.
    for (const t of this.towers) if (t.target && !t.target.alive) t.target = null;
    for (const p of this.projectiles) if (p.target && !p.target.alive) p.target = null;
    compact(this.enemies, this.enemyPool);
    compact(this.projectiles, this.projectilePool, (p) => { p.target = null; });
    compact(this.enemyShots, this.shotPool, (s) => { s.target = null; });
    compact(this.units, this.unitPool);
  }

  // ---------------------------------------------------------------- Motor Pool units

  /** True if a unit is standing in front of this ground enemy. Bosses and flyers are never held. */
  private blockedByUnit(e: Enemy): boolean {
    if (e.def.flying || e.def.boss) return false;
    for (const u of this.units) {
      if (!u.alive) continue;
      const gap = u.dist - e.dist;
      if (gap >= -4 && gap <= e.def.radius + UNIT_RADIUS) return true;
    }
    return false;
  }

  /** A Motor Pool sends a unit while enemies are on the field, up to its limit. */
  private deploy(t: Tower, dt: number): void {
    const s = t.stats;
    if (t.home < 0 || this.enemies.length === 0) return;
    t.deployCd -= dt;
    if (t.deployCd > 0) return;
    let alive = 0;
    for (const u of this.units) if (u.alive && u.tower === t) alive++;
    if (alive >= s.unitMax) { t.deployCd = 0.5; return; }
    t.deployCd = s.unitEvery;
    this.spawnUnit(t, t.home);
  }

  private spawnUnit(t: Tower, dist: number): void {
    const s = t.stats;
    const u = this.unitPool.pop() ?? ({} as Unit);
    u.id = this.nextId++;
    u.alive = true;
    u.tower = t;
    u.owner = t.owner;
    u.dist = Math.min(this.path.length, dist);
    u.hp = u.maxHp = s.unitHp * this.towerHpMul;
    u.cooldown = 0.3;
    u.blocked = false;
    u.hitFlash = 1;
    u.heading = this.path.sample(u.dist, this.tmp) + Math.PI;
    u.x = this.tmp.x; u.y = this.tmp.y;
    u.angle = u.heading;
    this.units.push(u);
    this.events.push({ type: 'unitDeploy', unit: u });
  }

  /**
   * Units drive up the road toward the spawn. A ground enemy in front stops them (and is stopped
   * by them); both trade damage until one gives way. Bosses run units over. Units shoot with their
   * garage's damage, rate and effects, and head home when they reach the spawn.
   */
  private updateUnits(dt: number): void {
    for (const u of this.units) {
      if (!u.alive) continue;
      const t = u.tower, s = t.stats;
      u.hitFlash += dt;
      u.blocked = false;
      for (const e of this.enemies) {
        if (!e.alive || e.def.flying) continue;
        const gap = u.dist - e.dist;
        if (gap < -4 || gap > e.def.radius + UNIT_RADIUS) continue;
        if (e.def.boss) {
          // Bosses don't stop: they crush the unit, taking ram damage on the way.
          this.applyDamage(e, s.unitRam * 3 * dt, t);
          this.hurtUnit(u, (250 + e.maxHp * 0.02) * this.difficulty.enemyDamage * dt, true);
        } else {
          u.blocked = true;
          if (s.unitRam > 0) this.applyDamage(e, s.unitRam * dt, t);
          this.hurtUnit(u, (6 + e.maxHp * 0.05) * this.difficulty.enemyDamage * dt, false);
        }
        if (!u.alive) break;
      }
      if (!u.alive) continue;
      // Spare Parts (Motor Pool): units that haven't been hit for 3s repair 3% HP per second.
      if (t.def.passive?.id === 'spareParts' && u.hitFlash >= 3 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.03 * dt);
      if (!u.blocked) {
        u.dist -= s.unitSpeed * dt;
        if (u.dist <= 0) { u.alive = false; continue; }
      }
      u.heading = this.path.sample(u.dist, this.tmp) + Math.PI;
      u.x = this.tmp.x; u.y = this.tmp.y;
      // The gun.
      u.cooldown -= dt;
      const f: TargetFilter = { detects: t.detects || s.detect, air: s.hitsAir, ground: s.hitsGround };
      const target = pickTarget(this.enemies, u.x, u.y, s.unitRange, 'close', f);
      if (target) u.angle = Math.atan2(target.y - u.y, target.x - u.x);
      else u.angle = u.heading;
      if (!target || u.cooldown > 0) continue;
      u.cooldown = 1 / (s.fireRate * (1 + t.buffRate) * (t.boost > 0 ? t.boostMul : 1) * (t.jam > 0 ? 0.5 : 1));
      const dmg = s.damage * (1 + t.buffDamage);
      this.events.push({ type: 'unitFire', unit: u, x: target.x, y: target.y, splash: s.splash });
      if (s.splash > 0) {
        for (const e of this.enemies.slice()) if (canTarget(e, f) && inRange(e, target.x, target.y, s.splash + e.def.radius)) this.hit(e, dmg, t);
      } else this.hit(target, dmg, t);
    }
  }

  private hurtUnit(u: Unit, dmg: number, crushed: boolean): void {
    u.hp -= dmg;
    u.hitFlash = 0;
    if (u.hp > 0) return;
    u.alive = false;
    this.events.push({ type: 'unitLost', unit: u, x: u.x, y: u.y, crushed });
  }

  drainEvents(): SimEvent[] {
    const ev = this.events;
    this.events = [];
    return ev;
  }
}

/** Seconds into a timed wave before it can be skipped. */
const SKIP_AFTER = 10;
/** Seconds of countdown before the next wave once the current one is fully spawned and cleared. */
export const AUTO_SKIP_DELAY = 3;
/** Collision radius of a Motor Pool unit. */
const UNIT_RADIUS = 12;

function compact<T extends { alive: boolean }>(list: T[], pool: T[], reset?: (x: T) => void): void {
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].alive) continue;
    const dead = list[i];
    list[i] = list[list.length - 1];
    list.pop();
    reset?.(dead);
    pool.push(dead);
  }
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
