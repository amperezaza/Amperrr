import { COLS, DIFFICULTIES, ECONOMY, ROWS, TILE, TOWER_COMBAT, waveHpScale, type Difficulty, type DifficultyId } from '../config/game';
import { ENEMIES, type EnemyAttack, type EnemyId } from '../config/enemies';
import type { MapDef } from '../config/maps';
import { TOWERS, type TowerId, type TowerLevel } from '../config/towers';
import { WAVES, type WaveDef } from '../config/waves';
import { inRange, mitigate, pickTarget, slowFactor } from './combat';
import { Economy } from './economy';
import { Path, type Point } from './path';
import { createRng } from './rng';
import type { Enemy, EnemyShot, Projectile, SimEvent, TargetMode, Tower } from './types';
import { WaveScheduler, type ActiveWave } from './waves';

export type GameStatus = 'playing' | 'victory' | 'defeat';
export type PlaceResult = 'ok' | 'invalid' | 'occupied' | 'gold';

export interface WorldOptions { waves?: WaveDef[]; seed?: number; difficulty?: DifficultyId }

/**
 * The whole game simulation, independent of Phaser. The scene feeds it dt and
 * renders its state; transient things (shots, deaths) are reported as events.
 */
export class World {
  readonly path: Path;
  readonly economy: Economy;
  readonly waves: WaveScheduler;
  readonly difficulty: Difficulty;
  readonly enemies: Enemy[] = [];
  readonly towers: Tower[] = [];
  readonly projectiles: Projectile[] = [];
  readonly enemyShots: EnemyShot[] = [];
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
  private readonly rng: () => number;
  private nextId = 1;
  private readonly tmp: Point = { x: 0, y: 0 };

  constructor(readonly map: MapDef, opts: WorldOptions = {}) {
    this.path = new Path(map.path);
    this.difficulty = DIFFICULTIES[opts.difficulty ?? 'regular'];
    this.economy = new Economy(Math.round(new Economy().gold * this.difficulty.startCash), this.difficulty.lives);
    this.waves = new WaveScheduler(opts.waves ?? WAVES);
    this.rng = createRng(opts.seed ?? 1);
    for (const [c, r] of map.blocked) this.blocked.add(`${c},${r}`);
  }

  // ---------------------------------------------------------------- queries

  get wave(): number { return this.waves.started; }
  get totalWaves(): number { return this.waves.total; }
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
    if (!this.economy.canAfford(TOWERS[type].levels[0].cost)) return 'gold';
    return 'ok';
  }

  stats(t: Tower): TowerLevel { return t.def.levels[t.level]; }
  range(t: Tower): number { return this.stats(t).range; }
  upgradeCost(t: Tower): number | null { return t.level + 1 < t.def.levels.length ? t.def.levels[t.level + 1].cost : null; }
  sellValue(t: Tower): number { return Economy.refund(t.invested, t.fresh); }
  repairCost(t: Tower): number {
    const missing = t.maxHp - t.hp;
    return missing <= 0.5 ? 0 : Math.max(1, Math.ceil((missing * t.invested * TOWER_COMBAT.repairCostFactor) / t.maxHp));
  }

  canStartWave(): boolean { return this.status === 'playing' && this.waves.canStart(); }
  /** Gold bonus for calling the next wave now. */
  earlyBonusNow(): number { return this.enemies.length > 0 ? Economy.earlyBonus(this.wave + 1) : 0; }

  // ---------------------------------------------------------------- commands

  placeTower(type: TowerId, col: number, row: number): Tower | null {
    if (this.status !== 'playing' || this.canPlace(type, col, row) !== 'ok') return null;
    const def = TOWERS[type];
    const l0 = def.levels[0];
    this.economy.spend(l0.cost);
    const t: Tower = {
      id: this.nextId++, def, type, level: 0, col, row, x: (col + 0.5) * TILE, y: (row + 0.5) * TILE, alive: true,
      hp: l0.hp * TOWER_COMBAT.towerHpMul, maxHp: l0.hp * TOWER_COMBAT.towerHpMul, cooldown: 0, retarget: 0, target: null, mode: def.defaultTargeting, invested: l0.cost, fresh: true,
      angle: -Math.PI / 2, kills: 0, damageDealt: 0, stun: 0, spin: 0, lastHit: 99, buffDamage: 0, buffRate: 0, detects: !!(def.detection || l0.detect),
    };
    this.towers.push(t);
    this.towerAt.set(`${col},${row}`, t);
    return t;
  }

  upgradeTower(t: Tower): boolean {
    const cost = this.upgradeCost(t);
    if (this.status !== 'playing' || !t.alive || cost === null || !this.economy.spend(cost)) return false;
    t.level++;
    t.invested += cost;
    const hp = this.stats(t).hp * TOWER_COMBAT.towerHpMul;
    t.hp += hp - t.maxHp;
    t.maxHp = hp;
    return true;
  }

  repairTower(t: Tower): boolean {
    const cost = this.repairCost(t);
    if (this.status !== 'playing' || !t.alive || cost <= 0 || !this.economy.spend(cost)) return false;
    t.hp = t.maxHp;
    return true;
  }

  sellTower(t: Tower): number {
    if (!t.alive || this.status !== 'playing') return 0;
    const value = this.sellValue(t);
    this.economy.earn(value);
    this.removeTower(t);
    return value;
  }

  setTargeting(t: Tower, mode: TargetMode): void { t.mode = mode; t.target = null; }

  startNextWave(): boolean {
    if (!this.canStartWave()) return false;
    const early = this.earlyBonusNow();
    const w = this.waves.start();
    if (!w) return false;
    if (early > 0) this.economy.earn(early);
    for (const t of this.towers) t.fresh = false;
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
    this.waves.update(dt, (id, w, hpMul) => this.spawnEnemy(id, w, 0, hpMul));
    this.updateEnemies(dt);
    this.applySupport(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateEnemyShots(dt);
    this.cleanup();

    for (const wave of this.waves.collectCleared()) {
      const bonus = Economy.waveBonus(wave);
      this.economy.earn(bonus);
      this.events.push({ type: 'waveCleared', wave, bonus });
    }
    if (this.economy.lives <= 0) {
      this.status = 'defeat';
      this.events.push({ type: 'defeat' });
    } else if (this.waves.done && this.enemies.length === 0) {
      this.status = 'victory';
      this.events.push({ type: 'victory' });
    }
  }

  private spawnEnemy(id: EnemyId, wave: ActiveWave, dist: number, hpMul = 1): Enemy {
    const def = ENEMIES[id];
    const e = this.enemyPool.pop() ?? ({} as Enemy);
    const big = def.boss || def.miniBoss;
    const hp = Math.round(def.hp * (big ? 1 : waveHpScale(wave.wave)) * hpMul * this.map.difficulty * this.difficulty.enemyHp);
    e.id = this.nextId++;
    e.def = def;
    e.alive = true;
    e.hp = hp;
    e.maxHp = hp;
    e.armor = def.armor;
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
      e.dist += e.def.speed * e.speedMul * dt;
      if (e.dist >= end) {
        this.economy.loseLives(e.def.leakDamage);
        this.events.push({ type: 'leak', enemy: e, def: e.def, x: e.x, y: e.y, damage: e.def.leakDamage });
        this.removeEnemy(e);
        continue;
      }
      e.heading = this.path.sample(e.dist, this.tmp);
      e.x = this.tmp.x;
      e.y = this.tmp.y;

      const def = e.def;
      if (def.heal || def.summon) {
        e.abilityTimer -= dt;
        if (e.abilityTimer <= 0) {
          if (def.heal) {
            e.abilityTimer = def.heal.interval;
            this.healAround(e, def.heal.radius, def.heal.fraction);
          } else if (def.summon) {
            e.abilityTimer = def.summon.interval;
            const w = this.waves.find(e.wave);
            if (w) {
              for (let k = 0; k < def.summon.count; k++) this.spawnEnemy(def.summon.into, w, Math.max(0, e.dist - 18 - k * 14));
              this.events.push({ type: 'summon', enemy: e });
            }
          }
        }
      }
      if (def.attack && this.towers.length > 0) this.enemyAttack(e, def.attack, dt);
      if (def.special) this.enemySpecial(e, dt);
    }
  }

  // ---------------------------------------------------------------- enemies vs towers

  /** Chooses a tower within `range` of the enemy according to its targeting rule. */
  private pickTower(e: Enemy, range: number, rule: EnemyAttack['target']): Tower | null {
    let best: Tower | null = null;
    let bestScore = -Infinity;
    const r2 = range * range;
    for (const t of this.towers) {
      if (!t.alive) continue;
      const d2 = (t.x - e.x) ** 2 + (t.y - e.y) ** 2;
      if (d2 > r2) continue;
      let score = -d2;
      if (rule === 'valuable') score = t.invested * 1e6 - d2;
      else if (rule === 'support') score = (t.def.kind === 'support' ? 1e9 : 0) - d2;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  private enemyAttack(e: Enemy, a: EnemyAttack, dt: number): void {
    const t0 = e.targetTower;
    if (t0 && (!t0.alive || (t0.x - e.x) ** 2 + (t0.y - e.y) ** 2 > a.range * a.range)) e.targetTower = null;
    e.attackTimer -= dt;
    if (e.attackTimer > 0) return;
    if (!e.targetTower) e.targetTower = this.pickTower(e, a.range, a.target);
    const t = e.targetTower;
    if (!t) { e.attackTimer = 0.15; return; }
    e.attackTimer = 1 / a.rate;
    e.attackAnim = 0;
    const dmg = a.damage * e.damageMul;
    this.events.push({ type: 'enemyAttack', enemy: e, tower: t, style: a.style });
    switch (a.style) {
      case 'melee':
        this.damageTower(t, dmg, e.def.id);
        break;
      case 'ranged':
        this.fireShot(e.x, e.y, t, a.damage >= 18 ? 'rocket' : 'bullet', a.projectileSpeed ?? 400, dmg, 0, e.def.id);
        break;
      case 'area':
        this.fireShot(e.x, e.y, t, 'grenade', a.projectileSpeed ?? 250, dmg, a.radius ?? 60, e.def.id);
        break;
      case 'suicide':
        // Dives onto the tower and detonates; no bounty for the player.
        this.events.push({ type: 'shotImpact', x: t.x, y: t.y, radius: a.radius ?? 60, style: 'suicide' });
        this.damageTowersAround(t.x, t.y, a.radius ?? 60, dmg, e.def.id);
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
        t.stun = Math.max(t.stun, sp.stun);
        this.damageTower(t, sp.damage * e.damageMul, e.def.id);
      }
      if (any) this.events.push({ type: 'emp', x: e.x, y: e.y, radius: sp.radius });
      else e.specialTimer = 1;
    }
  }

  private fireShot(x: number, y: number, t: Tower, style: EnemyShot['style'], speed: number, damage: number, radius: number, src: string): void {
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
      if (s.radius > 0) this.damageTowersAround(s.tx, s.ty, s.radius, s.damage, s.src);
      else if (s.target && s.target.alive) this.damageTower(s.target, s.damage, s.src);
    }
  }

  private damageTowersAround(x: number, y: number, radius: number, dmg: number, src: string): void {
    // Copy: destroying a tower mutates the list.
    for (const t of this.towers.slice()) {
      if (t.alive && (t.x - x) ** 2 + (t.y - y) ** 2 <= (radius + TILE * 0.2) ** 2) this.damageTower(t, dmg, src);
    }
  }

  private damageTower(t: Tower, dmg: number, src = '?'): void {
    if (!t.alive || dmg <= 0) return;
    this.towerDamageBy[src] = (this.towerDamageBy[src] ?? 0) + Math.min(dmg, t.hp);
    t.hp -= dmg;
    t.lastHit = 0;
    this.events.push({ type: 'towerHit', tower: t, damage: dmg });
    if (t.hp <= 0) {
      t.hp = 0;
      this.towersLost++;
      this.events.push({ type: 'towerDestroyed', tower: t, x: t.x, y: t.y });
      this.removeTower(t);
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
  }

  // ---------------------------------------------------------------- towers

  /** Command Relays buff and repair towers around them. Buffs don't stack; the best one applies. */
  private applySupport(dt: number): void {
    for (const t of this.towers) {
      const l = this.stats(t);
      t.buffDamage = 0;
      t.buffRate = 0;
      t.detects = !!(t.def.detection || l.detect);
    }
    for (const r of this.towers) {
      const b = this.stats(r).buff;
      if (!b || r.stun > 0) continue;
      const range = this.stats(r).range;
      for (const t of this.towers) {
        if (t === r || (t.x - r.x) ** 2 + (t.y - r.y) ** 2 > range * range) continue;
        if (b.damage > t.buffDamage) t.buffDamage = b.damage;
        if (b.rate > t.buffRate) t.buffRate = b.rate;
        if (b.detect) t.detects = true;
        if (b.repair > 0 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + b.repair * dt);
      }
    }
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      const s = this.stats(t);
      t.lastHit += dt;
      if (t.def.kind === 'support') continue;
      if (t.stun > 0) { t.stun -= dt; t.spin = 0; continue; }
      t.cooldown -= dt;
      t.retarget -= dt;
      if (t.target && (!t.target.alive || !inRange(t.target, t.x, t.y, s.range) || (t.target.def.stealth && !t.detects))) t.target = null;
      if (t.retarget <= 0 && (!t.target || t.mode !== 'first')) {
        t.retarget = 0.1;
        t.target = pickTarget(this.enemies, t.x, t.y, s.range, t.mode, t.detects);
      }
      if (s.spinUp) t.spin = t.target ? Math.min(1, t.spin + dt / s.spinUp) : Math.max(0, t.spin - dt / s.spinUp * 2);
      if (!t.target) { if (t.cooldown < 0) t.cooldown = 0; continue; }
      t.angle = Math.atan2(t.target.y - t.y, t.target.x - t.x);
      if (t.cooldown > 0) continue;
      // Re-pick at the moment of firing so "first" always shoots the leader.
      t.target = pickTarget(this.enemies, t.x, t.y, s.range, t.mode, t.detects) ?? t.target;
      t.angle = Math.atan2(t.target.y - t.y, t.target.x - t.x);
      let rate = s.fireRate * (1 + t.buffRate);
      if (s.spinUp) rate *= (s.spinMin ?? 0.3) + (1 - (s.spinMin ?? 0.3)) * t.spin;
      t.cooldown += 1 / rate;
      if (t.cooldown < 0) t.cooldown = 0;
      this.fire(t, s, t.target, s.damage * (1 + t.buffDamage));
    }
  }

  private fire(t: Tower, s: TowerLevel, target: Enemy, dmg: number): void {
    this.events.push({ type: 'fire', tower: t });
    switch (t.def.kind) {
      case 'projectile': {
        const p = this.projectilePool.pop() ?? ({} as Projectile);
        p.id = this.nextId++;
        p.alive = true;
        p.tower = t;
        p.x = t.x + Math.cos(t.angle) * 18;
        p.y = t.y + Math.sin(t.angle) * 18;
        p.target = target;
        p.tx = target.x;
        p.ty = target.y;
        p.speed = t.def.projectileSpeed ?? 500;
        p.damage = dmg;
        p.splash = s.splash ?? 0;
        p.slow = s.slow ?? 1;
        p.slowDuration = s.slowDuration ?? 0;
        this.projectiles.push(p);
        break;
      }
      case 'chain': {
        const hit = new Set<Enemy>();
        const points = [{ x: t.x, y: t.y - 12 }];
        let cur: Enemy | null = target;
        const jumps = s.chains ?? 1;
        for (let n = 0; n < jumps && cur; n++) {
          hit.add(cur);
          points.push({ x: cur.x, y: cur.y });
          this.damage(cur, dmg, t, false);
          dmg *= s.chainFalloff ?? 0.8;
          const from: Enemy = cur;
          cur = null;
          let best = (s.chainRange ?? 90) ** 2;
          for (const o of this.enemies) {
            if (!o.alive || hit.has(o) || (o.def.stealth && !t.detects)) continue;
            const d2 = (o.x - from.x) ** 2 + (o.y - from.y) ** 2;
            if (d2 <= best) { best = d2; cur = o; }
          }
        }
        this.events.push({ type: 'chain', tower: t, points });
        break;
      }
      case 'hitscan': {
        const crit = !!s.critChance && this.rng() < s.critChance;
        const x = target.x, y = target.y;
        this.damage(target, dmg * (crit ? s.critMultiplier ?? 2 : 1), t, !!t.def.pierceArmor);
        this.events.push({ type: 'snipe', tower: t, x, y, crit });
        break;
      }
      case 'pellets': {
        // The main target takes half the pellets; the rest spread over others in the cone, nearest first.
        const half = (s.spread ?? 0.6) / 2;
        const cone: Enemy[] = [];
        for (const o of this.enemies) {
          if (!o.alive || o === target || !inRange(o, t.x, t.y, s.range)) continue;
          const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(o.y - t.y, o.x - t.x) - t.angle), Math.cos(Math.atan2(o.y - t.y, o.x - t.x) - t.angle)));
          if (diff <= half) cone.push(o);
        }
        cone.sort((a, b) => (a.x - t.x) ** 2 + (a.y - t.y) ** 2 - ((b.x - t.x) ** 2 + (b.y - t.y) ** 2));
        let pellets = s.pellets ?? 1;
        const main = Math.max(1, Math.ceil(pellets / 2));
        pellets -= main;
        const others = cone.slice(0, pellets);
        const mainHits = main + (pellets - others.length);
        this.damage(target, dmg * mainHits, t, false, mainHits);
        for (const o of others) this.damage(o, dmg, t, false);
        this.events.push({ type: 'blast', tower: t, angle: t.angle, range: s.range, spread: s.spread ?? 0.6 });
        break;
      }
      case 'rail': {
        const ex = t.x + Math.cos(t.angle) * s.range, ey = t.y + Math.sin(t.angle) * s.range;
        const lw = s.lineWidth ?? 18;
        let hits = 0;
        for (const o of this.enemies.slice()) {
          if (!o.alive) continue;
          if (distToSegment(o.x, o.y, t.x, t.y, ex, ey) <= lw + o.def.radius) { this.damage(o, dmg, t, true); hits++; }
        }
        this.events.push({ type: 'rail', tower: t, x: ex, y: ey, hits });
        break;
      }
      case 'support':
        break;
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
      for (const e of this.enemies) {
        if (!e.alive || !inRange(e, p.tx, p.ty, p.splash + e.def.radius)) continue;
        this.damage(e, p.damage, t, false);
        if (p.slow < 1) this.applySlow(e, p.slow, p.slowDuration);
      }
    } else if (p.target && p.target.alive) {
      const e = p.target;
      if (p.slow < 1) this.applySlow(e, p.slow, p.slowDuration);
      this.damage(e, p.damage, t, false);
    }
    this.events.push({ type: 'impact', x: p.tx, y: p.ty, tower: t, splash: p.splash });
  }

  private applySlow(e: Enemy, slow: number, duration: number): void {
    const f = slowFactor(slow, e.def.slowResist ?? 0);
    if (f <= e.speedMul || e.slowTimer <= 0) e.speedMul = f;
    e.slowTimer = Math.max(e.slowTimer, duration);
  }

  /** `hits` lets a multi-pellet hit apply armor once per pellet. */
  private damage(e: Enemy, raw: number, t: Tower, pierce: boolean, hits = 1): void {
    if (!e.alive) return;
    const dmg = mitigate(raw / hits, e.armor, pierce) * hits;
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    e.hitFlash = 0;
    t.damageDealt += dealt;
    if (e.hp <= 0) {
      t.kills++;
      this.kills++;
      this.kill(e);
    }
  }

  private kill(e: Enemy): void {
    const reward = Math.round(e.def.reward * ECONOMY.rewardMul);
    this.economy.earn(reward);
    this.events.push({ type: 'death', enemy: e, def: e.def, x: e.x, y: e.y, reward });
    const split = e.def.split;
    const w = this.waves.find(e.wave);
    this.removeEnemy(e);
    if (split && w) for (let k = 0; k < split.count; k++) this.spawnEnemy(split.into, w, Math.max(0, e.dist - k * 12));
  }

  private removeEnemy(e: Enemy): void {
    e.alive = false;
    e.targetTower = null;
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
  }

  drainEvents(): SimEvent[] {
    const ev = this.events;
    this.events = [];
    return ev;
  }
}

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
