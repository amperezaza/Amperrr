import Phaser from 'phaser';
import { settings } from '../core/storage';
import { FONT } from '../ui/theme';
import { FLAT, type Projector } from './proj';

/** What the 3D effects layer offers (see render3d/Fx3D). */
export interface Fx3DLike {
  burst(x: number, y: number, color: number, count: number, h?: number, speed?: number): void;
  debris(x: number, y: number, count: number): void;
  smoke(x: number, y: number, count: number): void;
  ring(x: number, y: number, radius: number, color: number, duration: number, from?: number): void;
  scorch(x: number, y: number, scale: number): void;
  fireball?(x: number, y: number, radius: number, color?: number): void;
  shake?(amount: number, ms: number): void;
  beam(points: { x: number; y: number; h: number }[], color: number, width: number, duration: number, jagged?: number): void;
}

/** Most floating texts shown at once; small ones beyond this are skipped (big announcements always show). */
const MAX_TEXTS = 24;

interface Bolt { pts: { x: number; y: number }[]; life: number; max: number; color: number; width: number }
interface Cone { x: number; y: number; angle: number; range: number; spread: number; life: number; max: number; color: number }

/** Pooled transient visuals: particle bursts, rings, lightning, tracers and floating text. */
export class Effects {
  private readonly burstEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly sparkEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly rings: Phaser.GameObjects.Image[] = [];
  private readonly texts: Phaser.GameObjects.Text[] = [];
  /** Floating texts on screen now. Each one is a canvas texture, so they are capped (see floatText). */
  private liveTexts = 0;
  private readonly lines: Phaser.GameObjects.Graphics;
  private bolts: Bolt[] = [];
  private cones: Cone[] = [];
  private readonly smokeEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly debrisEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly scorches: Phaser.GameObjects.Image[] = [];
  private readonly glows: Phaser.GameObjects.Image[] = [];
  /** Where world positions land on screen (tilted in 3D view). Effects are placed when they start. */
  proj: Projector = FLAT;
  /** In the 3D view, effects are real 3D objects instead of flat sprites. */
  fx3d: Fx3DLike | null = null;
  private at(x: number, y: number, h = 0): { x: number; y: number; k: number } { return this.proj.pt(x, y, h); }

  constructor(private readonly scene: Phaser.Scene) {
    this.burstEmitter = scene.add.particles(0, 0, 'particle', {
      emitting: false, speed: { min: 40, max: 160 }, lifespan: { min: 250, max: 550 }, scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 }, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(30);
    this.sparkEmitter = scene.add.particles(0, 0, 'dot', {
      emitting: false, speed: { min: 60, max: 220 }, lifespan: 300, scale: { start: 0.6, end: 0 }, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(31);
    this.lines = scene.add.graphics().setDepth(32).setBlendMode(Phaser.BlendModes.ADD);
    this.smokeEmitter = scene.add.particles(0, 0, 'smoke', {
      emitting: false, speed: { min: 10, max: 50 }, lifespan: { min: 600, max: 1200 }, scale: { start: 0.8, end: 2.2 },
      alpha: { start: 0.5, end: 0 }, tint: 0x555555, rotate: { min: 0, max: 360 },
    }).setDepth(28);
    this.debrisEmitter = scene.add.particles(0, 0, 'debris', {
      emitting: false, speed: { min: 80, max: 260 }, lifespan: { min: 400, max: 800 }, gravityY: 300, rotate: { min: 0, max: 360 },
      scale: { start: 1, end: 0.6 }, tint: [0x5a5a52, 0x8a6a3f, 0x3a3a36],
    }).setDepth(31);
  }

  /** Big explosion with smoke and flying debris (towers destroyed, bosses killed). */
  explosion(x: number, y: number, radius: number, color = 0xff8a3d): void {
    if (this.fx3d) {
      const f = this.fx3d;
      f.fireball?.(x, y, radius, color);
      f.ring(x, y, radius, color, 450); f.ring(x, y, radius * 1.3, 0xfff1c8, 300, 0.4); f.burst(x, y, color, 24, 0.3, 3); f.burst(x, y, 0xffe9a8, 10, 0.4, 2); f.smoke(x, y, 6); f.debris(x, y, 12);
      return;
    }
    this.flash(x, y, radius, color);
    this.ring(x, y, radius, color, 450);
    this.burst(x, y, color, 24);
    this.burst(x, y, 0xffe9a8, 10);
    const p = this.at(x, y, 0.3);
    this.smokeEmitter.explode(10, p.x, p.y);
    this.debrisEmitter.explode(14, p.x, p.y);
  }

  /** Smaller blast for shells and rockets: fireball, shock ring, sparks, a puff of smoke. */
  blast(x: number, y: number, radius: number, color = 0xff8a3d): void {
    if (this.fx3d) {
      const f = this.fx3d;
      f.fireball?.(x, y, radius * 0.8, color);
      f.ring(x, y, radius, color, 300); f.burst(x, y, 0xffd27a, 8, 0.3, 2.6); f.debris(x, y, 3);
      return;
    }
    this.flash(x, y, radius * 0.8, color);
    this.ring(x, y, radius, color, 280);
    this.burst(x, y, color, 10);
    const p = this.at(x, y, 0.3);
    this.smokeEmitter.explode(3, p.x, p.y);
    this.debrisEmitter.explode(4, p.x, p.y);
  }

  /** 2D fireball: a hot white core and an orange glow that swell and fade. */
  private flash(x: number, y: number, radius: number, color: number): void {
    const p = this.at(x, y, 0.3);
    for (const [tint, k, ms] of [[color, 1.4, 380], [0xfff4d0, 0.7, 170]] as const) {
      let g = this.glows.pop();
      if (!g) g = this.scene.add.image(0, 0, 'glow').setDepth(29.5).setBlendMode(Phaser.BlendModes.ADD);
      const s = (radius / 64) * k * p.k;
      g.setActive(true).setVisible(true).setPosition(p.x, p.y).setTint(tint).setAlpha(1).setScale(s * 0.4);
      this.scene.tweens.add({ targets: g, scale: s * 1.6, alpha: 0, duration: ms, ease: 'Quad.Out', onComplete: () => { g!.setVisible(false).setActive(false); this.glows.push(g!); } });
    }
  }

  smoke(x: number, y: number, count = 3): void { if (this.fx3d) { this.fx3d.smoke(x, y, count); return; } const p = this.at(x, y, 0.3); this.smokeEmitter.explode(count, p.x, p.y); }

  /** Scorch mark left on the ground; fades over a few seconds. */
  scorch(x: number, y: number, scale = 1): void {
    if (this.fx3d) { this.fx3d.scorch(x, y, scale); return; }
    let s = this.scorches.pop();
    if (!s) s = this.scene.add.image(0, 0, 'scorch').setDepth(1.6);
    const p = this.at(x, y), sq = this.proj.squash(x, y);
    s.setActive(true).setVisible(true).setPosition(p.x, p.y).setScale(scale * p.k, scale * p.k * sq).setAlpha(0.9).setRotation(sq < 1 ? 0 : Math.random() * 6);
    this.scene.tweens.add({ targets: s, alpha: 0, delay: 4000, duration: 3000, onComplete: () => { s!.setVisible(false).setActive(false); this.scorches.push(s!); } });
  }

  /** Shotgun muzzle cone. */
  cone(x: number, y: number, angle: number, range: number, spread: number, color: number): void {
    const p = this.at(x, y, 0.3);
    this.cones.push({ x: p.x, y: p.y, angle, range: range * p.k, spread, life: 0.12, max: 0.12, color });
  }

  burst(x: number, y: number, color: number, count = 10): void {
    if (this.fx3d) { this.fx3d.burst(x, y, color, count); return; }
    const p = this.at(x, y, 0.3);
    this.burstEmitter.setParticleTint(color);
    this.burstEmitter.explode(count, p.x, p.y);
  }

  sparks(x: number, y: number, color: number, count = 5): void {
    if (this.fx3d) { this.fx3d.burst(x, y, color, count, 0.35, 3); return; }
    const p = this.at(x, y, 0.3);
    this.sparkEmitter.setParticleTint(color);
    this.sparkEmitter.explode(count, p.x, p.y);
  }

  ring(x: number, y: number, radius: number, color: number, duration = 300, startScale = 0.2): void {
    if (this.fx3d) { this.fx3d.ring(x, y, radius, color, duration, startScale); return; }
    let r = this.rings.pop();
    if (!r) r = this.scene.add.image(0, 0, 'ring').setDepth(29).setBlendMode(Phaser.BlendModes.ADD);
    const p = this.at(x, y), sq = this.proj === FLAT ? 1 : this.proj.squash(x, y);
    const target = (radius / 60) * p.k;
    r.setActive(true).setVisible(true).setPosition(p.x, p.y).setTint(color).setAlpha(0.9).setScale(target * startScale, target * startScale * sq);
    this.scene.tweens.add({
      targets: r, scaleX: target, scaleY: target * sq, alpha: 0, duration, ease: 'Cubic.Out',
      onComplete: () => { r!.setVisible(false).setActive(false); this.rings.push(r!); },
    });
  }

  floatText(x: number, y: number, str: string, color: string, size = 16): void {
    // Big fights call this dozens of times a second (CRIT!, STUNNED...). Every new Phaser text is a
    // canvas and a GPU texture, which used to grow without limit and run iPad Safari out of memory.
    if (this.liveTexts >= MAX_TEXTS && size < 18) return;
    let t = this.texts.pop();
    if (!t) {
      t = this.scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
        .setOrigin(0.5).setDepth(40);
      t.setResolution(2);
    }
    // In 3D the text floats above the spot (the 2D callers already lift it a little).
    const p = this.proj === FLAT ? { x, y } : this.at(x, y + 24, 0.8);
    // Each setter redraws the text's canvas, so only call the ones that change something.
    if (t.text !== str) t.setText(str);
    if (t.style.color !== color) t.setColor(color);
    if (t.style.fontSize !== `${size}px`) t.setFontSize(size);
    t.setPosition(p.x, p.y).setAlpha(1).setVisible(true).setActive(true);
    this.liveTexts++;
    this.scene.tweens.add({
      targets: t, y: p.y - 32, alpha: 0, duration: 800, ease: 'Quad.Out',
      onComplete: () => { this.liveTexts--; t!.setVisible(false).setActive(false); this.texts.push(t!); },
    });
  }

  lightning(points: { x: number; y: number }[], color: number): void {
    // Jagged segments between each pair of points.
    if (this.fx3d) { this.fx3d.beam(points.map((q) => ({ x: q.x, y: q.y, h: 0.5 })), color, 3, 0.16, 0.12); return; }
    if (this.proj !== FLAT) points = points.map((q) => this.at(q.x, q.y, 0.5));
    const pts: { x: number; y: number }[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const n = 4;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const j = k === n ? 0 : 9;
        pts.push({ x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j, y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * j });
      }
    }
    this.bolts.push({ pts, life: 0.16, max: 0.16, color, width: 3 });
  }

  tracer(x1: number, y1: number, x2: number, y2: number, color: number, width = 2, fromH = 0.4): void {
    if (this.fx3d) { this.fx3d.beam([{ x: x1, y: y1, h: fromH }, { x: x2, y: y2, h: 0.3 }], color, width, 0.12); return; }
    const a = this.at(x1, y1, fromH), b = this.at(x2, y2, 0.3);
    this.bolts.push({ pts: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }], life: 0.12, max: 0.12, color, width });
  }

  shake(intensity = 0.004, duration = 120): void {
    if (!settings.shake) return;
    if (this.fx3d?.shake) this.fx3d.shake(intensity, duration);
    this.scene.cameras.main.shake(duration, intensity);
  }

  update(dt: number): void {
    const g = this.lines;
    g.clear();
    if (this.cones.length) {
      const keepC: Cone[] = [];
      for (const c of this.cones) {
        c.life -= dt;
        if (c.life <= 0) continue;
        keepC.push(c);
        g.fillStyle(c.color, 0.35 * (c.life / c.max));
        g.slice(c.x, c.y, c.range, c.angle - c.spread / 2, c.angle + c.spread / 2, false);
        g.fillPath();
      }
      this.cones = keepC;
    }
    if (this.bolts.length === 0) return;
    const keep: Bolt[] = [];
    for (const b of this.bolts) {
      b.life -= dt;
      if (b.life <= 0) continue;
      keep.push(b);
      const a = b.life / b.max;
      g.lineStyle(b.width * 2.5, b.color, 0.25 * a);
      g.strokePoints(b.pts, false);
      g.lineStyle(b.width, 0xffffff, a);
      g.strokePoints(b.pts, false);
    }
    this.bolts = keep;
  }
}
