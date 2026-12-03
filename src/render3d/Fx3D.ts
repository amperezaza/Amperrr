import * as THREE from 'three';
import { TILE } from '../config/game';

/**
 * Short-lived 3D effects: expanding ground rings, sparks and debris that fly and fall,
 * rising smoke, scorch marks, tracers and lightning. Everything is pooled; positions
 * are world pixels (x, y) plus a height in tiles.
 */
interface Particle { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; vx: number; vy: number; vz: number; life: number; max: number; grow: number; gravity: number; fade: boolean; spin: number }
interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; max: number; from: number; to: number }
interface Beam { group: THREE.Group; mats: THREE.MeshBasicMaterial[]; life: number; max: number }

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

/**
 * Hard caps on live effects. Every particle, ring and beam segment is its own draw call, so a late
 * Nightmare wave with dozens of towers and every ability firing used to pile up thousands of them
 * and stall the GPU for seconds on iPad. When a cap is reached the oldest effect is reused.
 */
const MAX_PARTS = 320, MAX_PARTS_LOW = 140, MAX_RINGS = 48, MAX_BEAMS = 40, MAX_BEAMS_LOW = 20;

export class Fx3D {
  private readonly parts: Particle[] = [];
  private readonly freeParts: Particle[] = [];
  private readonly rings: Ring[] = [];
  private readonly freeRings: Ring[] = [];
  private readonly beams: Beam[] = [];
  private readonly scorches: Ring[] = [];
  private readonly cube = new THREE.BoxGeometry(1, 1, 1);
  private readonly ball = new THREE.IcosahedronGeometry(1, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.9, 1, 48);
  private readonly discGeo = new THREE.CircleGeometry(1, 24);
  private readonly beamGeo = new THREE.BoxGeometry(1, 1, 1);

  private readonly maxParts: number;
  private readonly maxBeams: number;
  private readonly light: THREE.PointLight | null;
  private lightLife = 0;
  private lightMax = 1;
  private lightPeak = 0;
  /** Camera shake the 3D view reads each frame (world units). */
  private shakeLife = 0;
  private shakeMax = 1;
  private shakeAmp = 0;
  readonly shakeOffset = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly low: boolean) {
    // One flash light, kept in the scene at zero strength so shaders never recompile.
    this.maxParts = low ? MAX_PARTS_LOW : MAX_PARTS;
    this.maxBeams = low ? MAX_BEAMS_LOW : MAX_BEAMS;
    this.light = low ? null : new THREE.PointLight(0xffa04a, 0, 7, 1.6);
    if (this.light) scene.add(this.light);
  }

  /** A fireball: white flash, swelling orange balls, a lingering smoke column and a light flash. */
  fireball(x: number, y: number, radius: number, color = 0xff8a3d): void {
    const r = Math.max(0.25, radius / TILE);
    const X = x / TILE, Z = y / TILE;
    const core = this.part(this.ball, 0xfff4d0, true);
    core.mesh.position.set(X, 0.25, Z);
    core.mesh.scale.setScalar(r * 0.25);
    core.vx = core.vy = core.vz = 0; core.life = core.max = 0.14; core.grow = 9; core.gravity = 0; core.fade = true; core.spin = 0;
    const n = this.low ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const p = this.part(this.ball, i % 2 ? color : 0xffc04a, true);
      const a = (i / n) * Math.PI * 2 + Math.random(), d = r * 0.25 * Math.random();
      p.mesh.position.set(X + Math.cos(a) * d, 0.2 + Math.random() * 0.2, Z + Math.sin(a) * d);
      p.mesh.scale.setScalar(r * (0.18 + Math.random() * 0.12));
      p.vx = Math.cos(a) * r * 0.8; p.vz = Math.sin(a) * r * 0.8; p.vy = 0.8 + Math.random() * 1.2 * r;
      p.life = p.max = 0.3 + Math.random() * 0.2; p.grow = 3.2; p.gravity = 0; p.fade = true; p.spin = 2;
    }
    const m = this.low ? 2 : Math.min(8, 3 + Math.round(r * 2));
    for (let i = 0; i < m; i++) {
      const p = this.part(this.ball, i % 2 ? 0x4a4642 : 0x2e2b28, false);
      p.mesh.position.set(X + (Math.random() - 0.5) * r * 0.6, 0.3 + Math.random() * 0.3, Z + (Math.random() - 0.5) * r * 0.6);
      p.mesh.scale.setScalar(r * (0.14 + Math.random() * 0.1));
      p.vx = (Math.random() - 0.5) * 0.4; p.vz = (Math.random() - 0.5) * 0.4; p.vy = 0.9 + Math.random() * 0.8;
      p.life = p.max = 1 + Math.random() * 0.8; p.grow = 0.7; p.gravity = 0; p.fade = true; p.spin = 0.6;
      p.mat.opacity = 0.7;
    }
    if (this.light) {
      this.light.position.set(X, 0.8, Z);
      this.light.color.setHex(color);
      this.lightPeak = Math.max(this.lightLife > 0 ? this.light.intensity : 0, 6 + r * 6);
      this.lightLife = this.lightMax = 0.22;
      this.light.distance = 3 + r * 3;
    }
  }

  /** Shakes the 3D camera; `amount` matches Phaser's shake intensity. */
  shake(amount: number, ms: number): void {
    const amp = amount * 30;
    if (this.shakeLife > 0 && amp < this.shakeAmp * (this.shakeLife / this.shakeMax)) return;
    this.shakeAmp = amp; this.shakeLife = this.shakeMax = ms / 1000;
  }

  private part(geo: THREE.BufferGeometry, color: number, additive: boolean): Particle {
    // At the cap, reuse the oldest live particle (it is already in the scene).
    let p = this.parts.length >= this.maxParts ? this.parts.shift() : this.freeParts.pop();
    if (!p) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      p = { mesh: new THREE.Mesh(geo, mat), mat, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grow: 0, gravity: 0, fade: true, spin: 0 };
    }
    p.mesh.geometry = geo;
    p.mat.color.setHex(color);
    p.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.mat.opacity = 1;
    p.mesh.visible = true;
    p.mesh.rotation.set(0, 0, 0);
    if (!p.mesh.parent) this.scene.add(p.mesh);
    this.parts.push(p);
    return p;
  }

  /** Sparks or glowing bits thrown out from a point. */
  burst(x: number, y: number, color: number, count: number, h = 0.3, speed = 2.2): void {
    const n = this.low ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      const p = this.part(this.cube, color, true);
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      p.mesh.position.set(x / TILE, h, y / TILE);
      p.mesh.scale.setScalar(0.05 + Math.random() * 0.05);
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = 1 + Math.random() * 2.5;
      p.life = p.max = 0.3 + Math.random() * 0.35; p.grow = -0.5; p.gravity = 7; p.fade = true; p.spin = 8;
    }
  }

  /** Dark chunks that fly up and fall back (towers destroyed, bosses killed). */
  debris(x: number, y: number, count: number): void {
    for (let i = 0; i < (this.low ? count / 2 : count); i++) {
      const p = this.part(this.cube, [0x5a5a52, 0x8a6a3f, 0x3a3a36][i % 3], false);
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.5;
      p.mesh.position.set(x / TILE, 0.3, y / TILE);
      p.mesh.scale.setScalar(0.06 + Math.random() * 0.08);
      p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = 2 + Math.random() * 3;
      p.life = p.max = 0.7 + Math.random() * 0.4; p.grow = 0; p.gravity = 10; p.fade = true; p.spin = 10;
    }
  }

  smoke(x: number, y: number, count: number): void {
    for (let i = 0; i < (this.low ? Math.ceil(count / 2) : count); i++) {
      const p = this.part(this.ball, 0x6a6a66, false);
      p.mesh.position.set(x / TILE + (Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.2, y / TILE + (Math.random() - 0.5) * 0.4);
      p.mesh.scale.setScalar(0.12 + Math.random() * 0.1);
      p.vx = (Math.random() - 0.5) * 0.3; p.vz = (Math.random() - 0.5) * 0.3; p.vy = 0.5 + Math.random() * 0.5;
      p.life = p.max = 0.8 + Math.random() * 0.6; p.grow = 0.5; p.gravity = 0; p.fade = true; p.spin = 1;
      p.mat.opacity = 0.55;
    }
  }

  /** A flat ring on the ground that grows from `from` to `radius` (world pixels) and fades. */
  ring(x: number, y: number, radius: number, color: number, duration: number, from = 0.2): void {
    let r = this.rings.length >= MAX_RINGS ? this.rings.shift() : this.freeRings.pop();
    if (!r) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      r = { mesh, mat, life: 0, max: 1, from: 0, to: 1 };
    }
    r.mesh.geometry = this.ringGeo;
    r.mat.color.setHex(color);
    r.mat.blending = THREE.AdditiveBlending;
    r.mat.opacity = 0.9;
    r.mesh.position.set(x / TILE, 0.06, y / TILE);
    r.life = r.max = duration / 1000;
    r.from = (radius / TILE) * from; r.to = radius / TILE;
    r.mesh.visible = true;
    if (!r.mesh.parent) this.scene.add(r.mesh);
    this.rings.push(r);
  }

  /** A dark burn mark that fades over a few seconds. */
  scorch(x: number, y: number, scale: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1a1612, transparent: true, opacity: 0.45, depthWrite: false });
    const mesh = new THREE.Mesh(this.discGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x / TILE, 0.015, y / TILE);
    mesh.scale.setScalar(0.45 * scale);
    this.scene.add(mesh);
    this.scorches.push({ mesh, mat, life: 7, max: 7, from: 0, to: 0 });
    if (this.scorches.length > 30) { const old = this.scorches.shift()!; this.scene.remove(old.mesh); old.mat.dispose(); }
  }

  /** Glowing beams through a list of points (tracers, lightning, rail shots). */
  beam(points: { x: number; y: number; h: number }[], color: number, width: number, duration: number, jagged = 0): void {
    if (this.beams.length >= this.maxBeams) this.dropBeam(0);
    const group = new THREE.Group(), mats: THREE.MeshBasicMaterial[] = [];
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      pts.push(new THREE.Vector3(a.x / TILE, a.h, a.y / TILE));
      if (jagged > 0 && i < points.length - 1) {
        const b = points[i + 1];
        for (let k = 1; k < 4; k++) {
          const t = k / 4;
          pts.push(new THREE.Vector3((a.x + (b.x - a.x) * t) / TILE + (Math.random() - 0.5) * jagged, a.h + (b.h - a.h) * t + (Math.random() - 0.5) * jagged, (a.y + (b.y - a.y) * t) / TILE + (Math.random() - 0.5) * jagged));
        }
      }
    }
    const core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.push(core, glow);
    const w = (width / TILE) * 1.2;
    for (let i = 0; i < pts.length - 1; i++) {
      tmpA.copy(pts[i]); tmpB.copy(pts[i + 1]);
      const len = tmpA.distanceTo(tmpB);
      if (len < 1e-3) continue;
      for (const [m, k] of [[core, 1], [glow, 3]] as const) {
        const seg = new THREE.Mesh(this.beamGeo, m);
        seg.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(up, tmpC.copy(tmpB).sub(tmpA).normalize());
        seg.scale.set(w * k, len, w * k);
        group.add(seg);
      }
    }
    this.scene.add(group);
    this.beams.push({ group, mats, life: duration, max: duration });
  }

  private dropBeam(i: number): void {
    const b = this.beams[i];
    this.scene.remove(b.group);
    for (const m of b.mats) m.dispose();
    this.beams.splice(i, 1);
  }

  /** Live effect counts (for tests and debugging). */
  get counts(): { parts: number; rings: number; beams: number; pooled: number } {
    return { parts: this.parts.length, rings: this.rings.length, beams: this.beams.length, pooled: this.freeParts.length + this.freeRings.length };
  }

  /** Frees every effect's GPU resources (end of a battle). */
  dispose(): void {
    while (this.beams.length) this.dropBeam(this.beams.length - 1);
    for (const p of [...this.parts, ...this.freeParts]) { this.scene.remove(p.mesh); p.mat.dispose(); }
    for (const r of [...this.rings, ...this.freeRings, ...this.scorches]) { this.scene.remove(r.mesh); r.mat.dispose(); }
    this.parts.length = this.freeParts.length = this.rings.length = this.freeRings.length = this.scorches.length = 0;
    for (const g of [this.cube, this.ball, this.ringGeo, this.discGeo, this.beamGeo]) g.dispose();
  }

  update(dt: number): void {
    if (this.light && this.lightLife > 0) {
      this.lightLife -= dt;
      this.light.intensity = this.lightLife > 0 ? this.lightPeak * (this.lightLife / this.lightMax) ** 2 : 0;
    }
    if (this.shakeLife > 0) {
      this.shakeLife = Math.max(0, this.shakeLife - dt);
      const a = this.shakeAmp * (this.shakeLife / this.shakeMax);
      this.shakeOffset.set((Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * 2 * a);
    } else this.shakeOffset.set(0, 0, 0);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh); this.parts.splice(i, 1);
        if (this.freeParts.length < this.maxParts) this.freeParts.push(p); else p.mat.dispose();
        continue;
      }
      p.vy -= p.gravity * dt;
      const m = p.mesh;
      m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt;
      if (m.position.y < 0.03) { m.position.y = 0.03; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; }
      if (p.grow) m.scale.multiplyScalar(1 + p.grow * dt);
      if (p.spin) { m.rotation.x += p.spin * dt; m.rotation.y += p.spin * dt; }
      if (p.fade) p.mat.opacity = Math.min(p.mat.opacity, p.life / p.max);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) { this.scene.remove(r.mesh); this.rings.splice(i, 1); this.freeRings.push(r); continue; }
      const t = 1 - r.life / r.max, e = 1 - (1 - t) ** 3;
      const s = r.from + (r.to - r.from) * e;
      r.mesh.scale.set(s, s, s);
      r.mat.opacity = 0.9 * (1 - t);
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const r = this.scorches[i];
      r.life -= dt;
      if (r.life <= 0) { this.scene.remove(r.mesh); r.mat.dispose(); this.scorches.splice(i, 1); continue; }
      if (r.life < 3) r.mat.opacity = 0.45 * (r.life / 3);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) { this.dropBeam(i); continue; }
      const a = b.life / b.max;
      b.mats[0].opacity = a; b.mats[1].opacity = 0.5 * a;
    }
  }
}
