import Phaser from 'phaser';
import type { Enemy, EnemyShot, Projectile, Tower, Unit } from '../sim/types';
import type { World } from '../sim/World';
import { headLook } from './textures';
import type { Projector } from './proj';

interface EnemyView { sprite: Phaser.GameObjects.Image; seen: number; bob: number }
interface TowerView { base: Phaser.GameObjects.Image; head: Phaser.GameObjects.Image; stun: Phaser.GameObjects.Image | null; look: string; seen: number; recoil: number }
interface SpriteView { sprite: Phaser.GameObjects.Image; seen: number }

const FIXED_ENEMIES = new Set(['drone']);
/** Flying enemies hover above the road. */
const FLY_LIFT = 10;
const SPINNING_TOWERS = new Set(['tesla', 'relay']);
/** Towers whose head never turns. */
const FIXED_TOWERS = new Set(['depot', 'heli']);

/**
 * Keeps Phaser sprites in sync with simulation entities. Sprites are pooled and
 * matched to entities by id each frame; anything not seen this frame is recycled.
 */
export class Views {
  private readonly enemyViews = new Map<number, EnemyView>();
  private readonly towerViews = new Map<number, TowerView>();
  private readonly projViews = new Map<number, SpriteView>();
  private readonly shotViews = new Map<number, SpriteView>();
  private readonly unitViews = new Map<number, SpriteView & { look: string }>();
  private readonly heliViews = new Map<number, { body: Phaser.GameObjects.Image; rotor: Phaser.GameObjects.Image; seen: number; look: string; spin: number }>();
  private readonly spritePool: Phaser.GameObjects.Image[] = [];
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly shadows: Phaser.GameObjects.Graphics;
  private frame = 0;
  private clock = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.bars = scene.add.graphics().setDepth(25);
    this.shadows = scene.add.graphics().setDepth(9);
  }

  private take(texture: string, depth: number): Phaser.GameObjects.Image {
    const s = this.spritePool.pop() ?? this.scene.add.image(0, 0, texture);
    return s.setTexture(texture).setActive(true).setVisible(true).setDepth(depth).setAlpha(1).setScale(1).setRotation(0).clearTint();
  }
  private give(s: Phaser.GameObjects.Image): void { this.scene.tweens.killTweensOf(s); s.setActive(false).setVisible(false); this.spritePool.push(s); }

  /** Switching to the 3D view: drop every 2D sprite (the 3D renderer draws the units). */
  clearAll(): void {
    for (const v of this.towerViews.values()) { this.give(v.base); this.give(v.head); if (v.stun) this.give(v.stun); }
    for (const v of this.enemyViews.values()) this.give(v.sprite);
    for (const v of this.projViews.values()) this.give(v.sprite);
    for (const v of this.shotViews.values()) this.give(v.sprite);
    for (const v of this.unitViews.values()) this.give(v.sprite);
    for (const v of this.heliViews.values()) { this.give(v.body); this.give(v.rotor); }
    this.towerViews.clear(); this.enemyViews.clear(); this.projViews.clear(); this.shotViews.clear(); this.unitViews.clear(); this.heliViews.clear();
    this.bars.clear(); this.shadows.clear();
  }

  /** 3D view: only health bars and ability rings, drawn over the 3D scene at projected positions. */
  syncOverlay3D(world: World, dt: number, selected: Tower | null, proj: Projector, enemyBarH: (e: Enemy) => number): void {
    this.clock += dt;
    const bars = this.bars, sh = this.shadows;
    bars.clear(); sh.clear();
    for (const t of world.towers) {
      if (!t.alive) continue;
      const top = proj.pt(t.x, t.y, 0.95);
      if (t.hp < t.maxHp || t.shield > 0 || t === selected) this.drawTowerBar(t, top.x, top.y);
      const c = proj.pt(t.x, t.y), sq = proj.squash(t.x, t.y), r = 27 * c.k;
      if (world.hasAbility(t) && t.abilityCd <= 0) { sh.lineStyle(2, 0xffd34d, 0.45 + 0.35 * Math.sin(this.clock * 5)); sh.strokeEllipse(c.x, c.y, r * 2, r * 2 * sq, 32); }
      if (t.boost > 0) { sh.lineStyle(3, 0xff8a3d, 0.7); sh.strokeEllipse(c.x, c.y, r * 1.8, r * 1.8 * sq, 32); }
      if (t.stun > 0) { bars.fillStyle(0x8fd8ff, 0.6 + 0.4 * Math.sin(this.clock * 20)); bars.fillCircle(top.x + 16, top.y - 6, 4); }
    }
    for (const e of world.enemies) {
      if (!e.alive) continue;
      const p = proj.pt(e.x, e.y, enemyBarH(e));
      this.drawEnemyBar(e, p.x, p.y);
    }
  }

  recoil(t: Tower): void { const v = this.towerViews.get(t.id); if (v) v.recoil = 1; }

  sync(world: World, dt: number, selected: Tower | null): void {
    const f = ++this.frame;
    this.clock += dt;
    const bars = this.bars;
    bars.clear();
    this.shadows.clear();

    for (const t of world.towers) {
      let v = this.towerViews.get(t.id);
      if (!v) {
        v = { base: this.take('base-0-0', 5 + t.row * 0.01), head: this.take(`head-${t.type}-0`, 6 + t.row * 0.01), stun: null, look: '', seen: f, recoil: 0 };
        v.base.setPosition(t.x, t.y + 2);
        v.head.setPosition(t.x, t.y);
        v.base.setScale(0.2); v.head.setScale(0.2);
        this.scene.tweens.add({ targets: [v.base, v.head], scale: 1, duration: 260, ease: 'Back.Out' });
        this.towerViews.set(t.id, v);
      }
      v.seen = f;
      const look = `${t.tiers[0]}${t.tiers[1]}`;
      if (v.look !== look) {
        v.look = look;
        v.base.setTexture(`base-${t.tiers[0]}-${t.tiers[1]}`);
        v.head.setTexture(`head-${t.type}-${headLook(t.tiers)}`);
      }
      const spinning = SPINNING_TOWERS.has(t.type);
      if (t.stun > 0) {
        if (!v.stun) v.stun = this.take('stun', 26);
        v.stun.setPosition(t.x + 14, t.y - 18).setAlpha(0.6 + 0.4 * Math.sin(this.clock * 20));
      } else if (v.stun) { this.give(v.stun); v.stun = null; }
      if (FIXED_TOWERS.has(t.type)) v.head.rotation = 0;
      else if (spinning) v.head.rotation += dt * (t.stun > 0 ? 0 : t.type === 'relay' ? 1 : t.target ? 2.5 : 0.6);
      else if (t.stun <= 0) v.head.rotation = Phaser.Math.Angle.RotateTo(v.head.rotation, t.angle, dt * 12);
      v.recoil = Math.max(0, v.recoil - dt * 6);
      const k = spinning ? 0 : v.recoil * 4;
      v.head.x = t.x - Math.cos(v.head.rotation) * k + (t.type === 'gatling' && t.spin > 0.5 ? (Math.random() - 0.5) * 1.2 : 0);
      v.head.y = t.y - Math.sin(v.head.rotation) * k;
      const hurt = t.lastHit < 0.1;
      const tint = hurt ? 0xff6b6b : t.stun > 0 ? 0x8fd8ff : t === selected ? 0xfff2b0 : 0xffffff;
      v.base.setTint(tint);
      v.head.setTint(hurt ? 0xff9b9b : t.stun > 0 ? 0x8fd8ff : 0xffffff);
      if (t.hp < t.maxHp || t.shield > 0 || t === selected) this.drawTowerBar(t);
      // Ability ready: a gold pulse around the pad. Boosted: an orange ring.
      if (world.hasAbility(t) && t.abilityCd <= 0) { this.shadows.lineStyle(2, 0xffd34d, 0.45 + 0.35 * Math.sin(this.clock * 5)); this.shadows.strokeCircle(t.x, t.y + 2, 27); }
      if (t.boost > 0) { this.shadows.lineStyle(3, 0xff8a3d, 0.7); this.shadows.strokeCircle(t.x, t.y + 2, 24 + Math.sin(this.clock * 14) * 2); }
    }
    for (const [id, v] of this.towerViews) if (v.seen !== f) { this.give(v.base); this.give(v.head); if (v.stun) this.give(v.stun); this.towerViews.delete(id); }

    for (const e of world.enemies) {
      if (!e.alive) continue;
      let v = this.enemyViews.get(e.id);
      if (!v) {
        v = { sprite: this.take(`enemy-${e.def.id}`, 10), seen: f, bob: Math.random() * 6 };
        this.enemyViews.set(e.id, v);
      }
      v.seen = f;
      this.drawEnemy(e, v);
      this.drawEnemyBar(e);
    }
    for (const [id, v] of this.enemyViews) if (v.seen !== f) { this.give(v.sprite); this.enemyViews.delete(id); }

    for (const p of world.projectiles) {
      if (!p.alive) continue;
      let v = this.projViews.get(p.id);
      if (!v) { v = { sprite: this.take(`proj-${p.tower.type}`, 20), seen: f }; this.projViews.set(p.id, v); }
      v.seen = f;
      this.drawProjectile(p, v);
    }
    for (const [id, v] of this.projViews) if (v.seen !== f) { this.give(v.sprite); this.projViews.delete(id); }

    for (const s of world.enemyShots) {
      if (!s.alive) continue;
      let v = this.shotViews.get(s.id);
      if (!v) { v = { sprite: this.take(`eshot-${s.style}`, 21), seen: f }; this.shotViews.set(s.id, v); }
      v.seen = f;
      this.drawShot(s, v);
    }
    for (const [id, v] of this.shotViews) if (v.seen !== f) { this.give(v.sprite); this.shotViews.delete(id); }

    for (const u of world.units) {
      if (!u.alive) continue;
      const look = headLook(u.tower.tiers);
      let v = this.unitViews.get(u.id);
      if (!v) {
        v = { sprite: this.take(`unit-${look}`, 11), seen: f, look };
        v.sprite.setScale(0.3).setRotation(u.heading);
        this.scene.tweens.add({ targets: v.sprite, scale: 1, duration: 220, ease: 'Back.Out' });
        this.unitViews.set(u.id, v);
      }
      v.seen = f;
      if (v.look !== look) { v.look = look; v.sprite.setTexture(`unit-${look}`); }
      this.drawUnit(u, v.sprite);
    }
    for (const [id, v] of this.unitViews) if (v.seen !== f) { this.give(v.sprite); this.unitViews.delete(id); }

    for (const t of world.towers) {
      const h = t.heli;
      if (!h || !t.alive) continue;
      const look = headLook(t.tiers);
      let v = this.heliViews.get(t.id);
      if (!v) {
        v = { body: this.take(`heli-${look}`, 30), rotor: this.take('heli-rotor', 31), seen: f, look, spin: 0 };
        v.body.setRotation(h.heading);
        this.heliViews.set(t.id, v);
      }
      v.seen = f;
      if (v.look !== look) { v.look = look; v.body.setTexture(`heli-${look}`); }
      const moving = Math.hypot(h.gx - h.x, h.gy - h.y) > 4;
      const bob = Math.sin(this.clock * 3 + t.id) * 2;
      const face = moving ? h.heading : t.angle;
      v.body.rotation = Phaser.Math.Angle.RotateTo(v.body.rotation, face, 0.15);
      v.body.setPosition(h.x, h.y - 14 + bob).setDepth(30 + h.y * 0.001);
      if (t.stun > 0) v.body.setTint(0x7fc8ff); else if (t.owner === 1) v.body.setTint(0xd8f0ff); else v.body.clearTint();
      v.spin += (t.stun > 0 ? 0.1 : 0.6);
      v.rotor.setPosition(h.x, h.y - 16 + bob).setRotation(v.spin).setDepth(30.5 + h.y * 0.001);
      const b = this.shadows; b.fillStyle(0x000000, 0.22); b.fillEllipse(h.x + 4, h.y + 8, 34, 14);
    }
    for (const [id, v] of this.heliViews) if (v.seen !== f) { this.give(v.body); this.give(v.rotor); this.heliViews.delete(id); }
  }

  private drawUnit(u: Unit, s: Phaser.GameObjects.Image): void {
    // Units drive on the right-hand side of the road so they don't sit on top of enemies.
    const side = 9;
    s.setPosition(u.x + Math.cos(u.heading + Math.PI / 2) * side, u.y + Math.sin(u.heading + Math.PI / 2) * side + (u.blocked ? Math.sin(this.clock * 40) * 0.8 : 0));
    s.setDepth(11 + u.y * 0.001);
    s.rotation = Phaser.Math.Angle.RotateTo(s.rotation, u.angle, 0.2);
    if (u.hitFlash < 0.06) s.setTintFill(0xffffff); else if (u.owner === 1) s.setTint(0xd8f0ff); else s.clearTint();
    if (u.hp < u.maxHp) {
      const w = 24, x = s.x - w / 2, y = s.y - 18, b = this.bars, pct = Math.max(0, u.hp / u.maxHp);
      b.fillStyle(0x000000, 0.6); b.fillRect(x - 1, y - 1, w + 2, 5);
      b.fillStyle(0x7ee08a); b.fillRect(x, y, w * pct, 3);
    }
  }

  private drawEnemy(e: Enemy, v: EnemyView): void {
    const s = v.sprite;
    const walk = Math.sin(this.clock * 10 + v.bob) * (e.def.shape === 'drone' || e.def.shape === 'kamikaze' ? 2.5 : 1);
    // Short lunge toward the tower being attacked.
    let lx = 0, ly = 0;
    if (e.attackAnim < 0.18 && e.targetTower && e.def.attack?.style === 'melee') {
      const a = Math.atan2(e.targetTower.y - e.y, e.targetTower.x - e.x), k = Math.sin((e.attackAnim / 0.18) * Math.PI) * 10;
      lx = Math.cos(a) * k; ly = Math.sin(a) * k;
    }
    const lift = e.def.flying ? FLY_LIFT : 0;
    s.setPosition(e.x + lx, e.y + ly + walk - lift);
    s.setDepth((e.def.flying ? 15 : 10) + e.y * 0.001);
    if (e.def.flying) { const b = this.shadows; b.fillStyle(0x000000, 0.25); b.fillEllipse(e.x, e.y + 4, e.def.radius * 1.6, e.def.radius * 0.7); }
    if (!FIXED_ENEMIES.has(e.def.shape)) {
      // Attackers turn to face their target while firing.
      const face = e.targetTower && e.attackAnim < 0.6 ? Math.atan2(e.targetTower.y - e.y, e.targetTower.x - e.x) : e.heading;
      s.rotation = Phaser.Math.Angle.RotateTo(s.rotation, face, 0.25);
    } else s.rotation += 0.3;
    if (e.hidden || e.cloak > 0) s.setAlpha(0.45 + 0.15 * Math.sin(this.clock * 4 + v.bob));
    else if (s.alpha < 1) s.setAlpha(1);
    if (e.hitFlash < 0.06) s.setTintFill(0xffffff);
    else if (e.stunTimer > 0) s.setTint(0x7fc8ff);
    else if (e.burnTimer > 0) s.setTint(0xffa060);
    else if (e.haste > 0) s.setTint(0xffc06a);
    else if (e.enraged) s.setTint(0xff7a6a);
    else if (e.vulnTimer > 0) s.setTint(0xff9a9a);
    else if (e.speedMul < 1) s.setTint(0x9fe6ff);
    else s.clearTint();
  }

  private drawEnemyBar(e: Enemy, cx = e.x, top = e.y - e.def.radius - 12 - (e.def.flying ? FLY_LIFT : 0)): void {
    const big = e.def.boss || e.def.miniBoss;
    if (e.hp >= e.maxHp && !big && e.maxShield <= 0 && !e.elite) return;
    const w = big ? 60 : Math.max(22, e.def.radius * 2.2), h = big ? 6 : 4;
    const x = cx - w / 2, y = top;
    const pct = Math.max(0, e.hp / e.maxHp);
    const b = this.bars;
    b.fillStyle(0x000000, 0.6); b.fillRect(x - 1, y - 1, w + 2, h + 2);
    b.fillStyle(e.def.boss ? 0xd94a3b : pct > 0.5 ? 0x7ee08a : pct > 0.25 ? 0xffd34d : 0xff5d73); b.fillRect(x, y, w * pct, h);
    const armor = Math.max(0, e.armor - e.shred);
    if (e.armor > 0) { b.fillStyle(0x6a7088); b.fillRect(x, y + h + 1, w * Math.min(1, e.armor), 2); b.fillStyle(0xbfc6d8); b.fillRect(x, y + h + 1, w * Math.min(1, armor), 2); }
    if (e.elite) { b.fillStyle(0x000000, 0.7); b.fillCircle(x - 6, y + h / 2, 5); b.fillStyle(0xffd34d); b.fillCircle(x - 6, y + h / 2, 3.5); }
    if (e.maxShield > 0) { b.fillStyle(0x000000, 0.6); b.fillRect(x - 1, y - 5, w + 2, 4); b.fillStyle(0x5ec8ff); b.fillRect(x, y - 4, w * Math.max(0, e.shield / e.maxShield), 2); }
    if (e.vulnTimer > 0) { b.fillStyle(0xff5d5d); b.fillTriangle(x - 6, y - 1, x - 2, y + 2, x - 6, y + 5); }
  }

  private drawTowerBar(t: Tower, cx = t.x, top = t.y + 22): void {
    const w = 40, h = 5, x = cx - w / 2, y = top;
    const pct = Math.max(0, t.hp / t.maxHp);
    const b = this.bars;
    b.fillStyle(0x000000, 0.65); b.fillRect(x - 1, y - 1, w + 2, h + 2);
    b.fillStyle(pct > 0.6 ? 0x5ec8ff : pct > 0.3 ? 0xffb347 : 0xff4d4d); b.fillRect(x, y, w * pct, h);
    if (t.shield > 0) {
      // Aegis shield: a light-blue bar above the health bar.
      const sp = Math.min(1, t.shield / Math.max(1, t.shieldCap || t.shield));
      b.fillStyle(0x000000, 0.65); b.fillRect(x - 1, y - 5, w + 2, 4);
      b.fillStyle(0x9fe8ff); b.fillRect(x, y - 4, w * sp, 2);
    }
  }

  private drawProjectile(p: Projectile, v: SpriteView): void {
    const s = v.sprite;
    s.setPosition(p.x, p.y);
    if (p.tower.type === 'mortar' || p.tower.type === 'howitzer') {
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      s.setScale(1 + Math.min(0.7, d / 280));
    } else s.setRotation(Math.atan2(p.ty - p.y, p.tx - p.x));
  }

  private drawShot(sh: EnemyShot, v: SpriteView): void {
    const s = v.sprite;
    if (sh.style === 'grenade' || sh.style === 'shell') {
      // Lobbed: lift along a parabola and scale at the apex.
      const total = Math.hypot(sh.tx - sh.sx, sh.ty - sh.sy) || 1;
      const t = 1 - Math.hypot(sh.tx - sh.x, sh.ty - sh.y) / total;
      const lift = Math.sin(t * Math.PI) * Math.min(60, total * 0.3);
      s.setPosition(sh.x, sh.y - lift).setScale(1 + Math.sin(t * Math.PI) * 0.6);
      s.rotation += 0.2;
    } else {
      s.setPosition(sh.x, sh.y).setRotation(Math.atan2(sh.ty - sh.y, sh.tx - sh.x));
    }
  }
}
