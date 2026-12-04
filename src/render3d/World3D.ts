import * as THREE from 'three';
import { COLS, GAME_HEIGHT, MAP_WIDTH, ROWS, TILE } from '../config/game';
import { CANVAS_WIDTH } from '../config/screen';
import type { EnemyDef } from '../config/enemies';
import type { MapDef } from '../config/maps';
import { TOWERS, type TowerId } from '../config/towers';
import type { Enemy, Tower } from '../sim/types';
import type { World } from '../sim/World';
import { headLook } from '../render/textures';
import { Fx3D } from './Fx3D';

/**
 * Draws the battlefield in 3D with Three.js, under the (transparent) Phaser canvas.
 * The simulation is untouched: every frame this reads the World and moves simple
 * low-poly models built from boxes and cylinders. One map tile = one unit; world
 * pixel (x, y) maps to (x / TILE, height, y / TILE).
 */

export interface Ghost { type: TowerId; x: number; y: number; ok: boolean }
export interface ScreenPoint { x: number; y: number; k: number }
/** A range shown on the battlefield: a glowing disc with a raised rim. */
export interface RangeRing { x: number; y: number; r: number; color: number; strong?: boolean }
/** A boss skill warning: the rim blinks and the inside fills up over the wind-up (progress 0..1). */
export interface Telegraph { x: number; y: number; r: number; color: number; progress: number; blink: number }

const PATH_A = 0xff8a3d, PATH_B = 0x5ec8ff;
const FLY_H = 1.25, HELI_H = 1.7;
const W = MAP_WIDTH, H = GAME_HEIGHT;

type Mat = THREE.MeshLambertMaterial;
const matCache = new Map<number, Mat>();
function mat(color: number): Mat {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); shared.add(m); }
  return m;
}
/** Materials and geometries shared by every battle (never disposed). */
const shared = new WeakSet<object>();
/** Frees the materials that belong only to this object (glowing parts, ghost tints), not the shared ones. */
function disposeOwn(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!shared.has(m)) m.dispose();
  });
}
const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); shared.add(g); }
  return g;
}
const box = (w: number, h: number, d: number) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt: number, rb: number, h: number, seg = 10) => geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const sphere = (r: number) => geo(`s${r}`, () => new THREE.SphereGeometry(r, 10, 8));

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = false;
  return o;
}
/** A horizontal barrel along +X starting at x0. */
function barrel(len: number, r: number, color: number, x0: number, y: number, z = 0): THREE.Mesh {
  const b = mesh(cyl(r, r, len, 8), mat(color), x0 + len / 2, y, z);
  b.rotation.z = Math.PI / 2;
  return b;
}
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

// ------------------------------------------------------------------ towers

interface TowerView { root: THREE.Group; turret: THREE.Group; look: string; ring: THREE.Mesh | null; type: TowerId; flash: THREE.Mesh[] }

function buildTurret(type: TowerId, color: number, accent: number): THREE.Group {
  const g = new THREE.Group();
  const steel = 0x3a3f46, dark = 0x23262b;
  switch (type) {
    case 'rifle':
      g.add(mesh(box(0.34, 0.22, 0.3), mat(color), 0, 0.11, 0), barrel(0.42, 0.035, steel, 0.12, 0.14));
      g.add(mesh(sphere(0.1), mat(0x5e6b3a), -0.05, 0.27, 0));
      break;
    case 'gatling':
      g.add(mesh(box(0.38, 0.26, 0.34), mat(color), 0, 0.13, 0));
      for (const z of [-0.06, 0, 0.06]) g.add(barrel(0.46, 0.03, steel, 0.15, 0.15, z));
      g.add(mesh(box(0.12, 0.14, 0.24), mat(dark), -0.2, 0.15, 0));
      break;
    case 'breacher':
      g.add(mesh(box(0.4, 0.26, 0.34), mat(color), 0, 0.13, 0), barrel(0.3, 0.08, dark, 0.15, 0.15));
      g.add(mesh(box(0.1, 0.3, 0.38), mat(0x6b4a2e), -0.18, 0.15, 0));
      break;
    case 'mortar': {
      g.add(mesh(cyl(0.26, 0.3, 0.16, 12), mat(color), 0, 0.08, 0));
      const tube = mesh(cyl(0.1, 0.12, 0.45, 10), mat(0x2a2d24), 0.08, 0.32, 0);
      tube.rotation.z = -0.55;
      g.add(tube);
      break;
    }
    case 'marksman':
      g.add(mesh(box(0.28, 0.18, 0.26), mat(0x3e5a3a), 0, 0.09, 0), barrel(0.6, 0.025, steel, 0.1, 0.12));
      g.add(mesh(box(0.14, 0.06, 0.05), mat(0x1f2a1e), 0.12, 0.2, 0));
      break;
    case 'cryo':
      g.add(mesh(cyl(0.16, 0.18, 0.36, 10), mat(0x4f7f99), 0, 0.18, 0), barrel(0.34, 0.06, 0x3d5a6b, 0.12, 0.18));
      g.add(mesh(sphere(0.09), mat(accent), 0, 0.42, 0));
      break;
    case 'tesla':
      for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.18 - i * 0.04, 0.2 - i * 0.04, 0.16, 10), mat(i % 2 ? 0xb87333 : 0x4a4e55), 0, 0.08 + i * 0.16, 0));
      g.add(mesh(sphere(0.12), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6 }), 0, 0.6, 0));
      break;
    case 'flak':
      g.add(mesh(box(0.34, 0.24, 0.36), mat(color), 0, 0.12, 0));
      for (const z of [-0.09, 0.09]) { const b = barrel(0.42, 0.04, steel, 0.08, 0.2, z); b.rotation.y = 0; b.rotation.z = Math.PI / 2 - 0.5; g.add(b); }
      break;
    case 'relay':
      g.add(mesh(box(0.4, 0.3, 0.4), mat(0x3e4a3a), 0, 0.15, 0), mesh(cyl(0.02, 0.02, 0.5, 6), mat(steel), 0, 0.55, 0));
      g.add(mesh(sphere(0.07), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.5 }), 0, 0.82, 0));
      break;
    case 'railgun':
      g.add(mesh(box(0.38, 0.26, 0.36), mat(color), 0, 0.13, 0));
      for (const z of [-0.08, 0.08]) g.add(mesh(box(0.62, 0.05, 0.05), mat(dark), 0.3, 0.16, z));
      g.add(mesh(box(0.5, 0.04, 0.04), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6 }), 0.28, 0.16, 0));
      break;
    case 'inferno':
      g.add(mesh(box(0.36, 0.26, 0.34), mat(color), 0, 0.13, 0), barrel(0.36, 0.06, 0x2a2a2a, 0.12, 0.16));
      g.add(mesh(cyl(0.09, 0.09, 0.3, 10), mat(0xc9452a), -0.16, 0.2, 0.12), mesh(cyl(0.09, 0.09, 0.3, 10), mat(0xc9452a), -0.16, 0.2, -0.12));
      g.add(mesh(sphere(0.05), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.8 }), 0.5, 0.16, 0));
      break;
    case 'howitzer': {
      g.add(mesh(box(0.5, 0.22, 0.46), mat(color), 0, 0.11, 0), mesh(box(0.2, 0.2, 0.3), mat(dark), -0.14, 0.3, 0));
      const tube = barrel(0.7, 0.07, 0x2a2d24, 0.05, 0.3);
      tube.rotation.z = 0.35;
      g.add(tube);
      break;
    }
    case 'pulse':
      g.add(mesh(cyl(0.2, 0.26, 0.24, 8), mat(color), 0, 0.12, 0), barrel(0.5, 0.05, 0x23262b, 0.1, 0.3));
      g.add(mesh(sphere(0.13), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.7 }), 0, 0.34, 0));
      break;
    case 'hospital':
      g.add(mesh(box(0.5, 0.26, 0.42), mat(0xe8e8e8), 0, 0.13, 0));
      g.add(mesh(box(0.3, 0.03, 0.08), mat(accent), 0, 0.28, 0), mesh(box(0.08, 0.03, 0.3), mat(accent), 0, 0.28, 0));
      break;
    case 'aegisgen':
      g.add(mesh(cyl(0.22, 0.28, 0.24, 10), mat(color), 0, 0.12, 0), mesh(cyl(0.04, 0.04, 0.3, 6), mat(0x3a3f46), 0, 0.4, 0));
      g.add(mesh(sphere(0.15), new THREE.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }), 0, 0.62, 0));
      break;
    case 'missile':
      g.add(mesh(box(0.42, 0.22, 0.4), mat(color), 0, 0.11, 0));
      for (const z of [-0.1, 0.1]) for (const y of [0.28, 0.4]) g.add(barrel(0.3, 0.05, 0x3a3f46, 0.05, y, z));
      break;
    case 'sonic':
      g.add(mesh(cyl(0.2, 0.24, 0.22, 10), mat(color), 0, 0.11, 0));
      { const dish = mesh(cyl(0.2, 0.06, 0.12, 14), mat(accent), 0.18, 0.3, 0); dish.rotation.z = Math.PI / 2; g.add(dish); }
      break;
    case 'depot':
      g.add(mesh(box(0.28, 0.24, 0.28), mat(0x6b5a34), -0.14, 0.12, -0.14), mesh(box(0.28, 0.24, 0.28), mat(0x6b5a34), 0.14, 0.12, -0.14));
      g.add(mesh(box(0.3, 0.26, 0.28), mat(0x7a6a40), 0, 0.13, 0.16), mesh(cyl(0.08, 0.08, 0.04, 10), mat(accent), 0, 0.28, 0.16));
      break;
    case 'garage':
      g.add(mesh(box(0.66, 0.4, 0.56), mat(0x3e4a34), 0, 0.2, 0), mesh(box(0.04, 0.3, 0.4), mat(dark), 0.33, 0.17, 0));
      g.add(mesh(box(0.7, 0.05, 0.6), mat(color), 0, 0.42, 0));
      break;
    case 'heli':
      g.add(mesh(cyl(0.4, 0.42, 0.04, 16), mat(0x3a4048), 0, 0.02, 0, false));
      g.add(mesh(box(0.06, 0.02, 0.32), mat(0xe8e8e8), -0.1, 0.05, 0, false), mesh(box(0.06, 0.02, 0.32), mat(0xe8e8e8), 0.1, 0.05, 0, false), mesh(box(0.2, 0.02, 0.06), mat(0xe8e8e8), 0, 0.05, 0, false));
      break;
  }
  return g;
}

function buildTower(t: Tower): TowerView {
  const def = t.def, root = new THREE.Group();
  const look = headLook(t.tiers);
  // Sandbag base, like the 2D look.
  if (t.type !== 'heli') {
    root.add(mesh(cyl(0.44, 0.47, 0.16, 14), mat(0xb39b6b), 0, 0.08, 0));
    root.add(mesh(cyl(0.38, 0.4, 0.06, 14), mat(shade(def.color, 0.8)), 0, 0.19, 0));
  } else root.add(mesh(cyl(0.46, 0.48, 0.06, 16), mat(0x8a8a80), 0, 0.03, 0, false));
  const turret = buildTurret(t.type, def.color, def.accent);
  turret.position.y = t.type === 'heli' ? 0.06 : 0.21;
  const up = t.tiers[0] + t.tiers[1];
  turret.scale.setScalar(1 + up * 0.04);
  root.add(turret);
  let ring: THREE.Mesh | null = null;
  if (look !== '0' && look !== '1') {
    ring = mesh(geo('tierRing', () => new THREE.TorusGeometry(0.44, 0.035, 6, 24)), mat(look.startsWith('a') ? PATH_A : PATH_B), 0, 0.17, 0, false);
    ring.rotation.x = Math.PI / 2;
    root.add(ring);
  }
  root.position.set(t.x / TILE, 0, t.y / TILE);
  return { root, turret, look, ring, type: t.type, flash: [] };
}

// ------------------------------------------------------------------ enemies

interface EnemyView { root: THREE.Group; body: THREE.Group; mats: THREE.MeshLambertMaterial[]; flying: boolean; spin: THREE.Object3D | null; legs: THREE.Object3D[] }

function buildEnemy(def: EnemyDef): EnemyView {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const mats: THREE.MeshLambertMaterial[] = [];
  const m = (c: number) => { const x = new THREE.MeshLambertMaterial({ color: c }); mats.push(x); return x; };
  const s = (def.radius / TILE) * 2.5; // footprint in tiles (a little bigger than 2D so they read well)
  const col = def.color, dark = shade(col, 0.65);
  let spin: THREE.Object3D | null = null;
  const legs: THREE.Object3D[] = [];
  const infantry = (k = 1, gun = 0x222222) => {
    body.add(mesh(cyl(s * 0.26 * k, s * 0.3 * k, s * 0.7 * k, 8), m(col), 0, s * 0.35 * k + 0.02, 0));
    body.add(mesh(sphere(s * 0.2 * k), m(dark), 0, s * 0.82 * k, 0));
    body.add(barrel(s * 0.5, 0.03, gun, s * 0.1, s * 0.45 * k, s * 0.18));
  };
  const vehicle = (len: number, wid: number, hgt: number, turret = true) => {
    body.add(mesh(box(s * len, s * hgt, s * wid), m(col), 0, s * hgt / 2 + 0.03, 0));
    body.add(mesh(box(s * len * 1.02, s * 0.12, s * wid * 1.08), m(0x1e1f1b), 0, 0.05, 0));
    if (turret) {
      body.add(mesh(box(s * len * 0.4, s * hgt * 0.5, s * wid * 0.55), m(dark), -s * 0.05, s * hgt * 1.2, 0));
      body.add(barrel(s * len * 0.5, s * 0.05, 0x23262b, s * 0.1, s * hgt * 1.25));
    }
  };
  switch (def.shape) {
    case 'soldier': case 'medic': case 'sapper': case 'rocketeer': case 'grenadier': case 'shock': case 'ghost':
      infantry(1, def.shape === 'rocketeer' ? 0x4a5a3a : 0x222222);
      if (def.shape === 'medic') body.add(mesh(box(s * 0.3, s * 0.08, s * 0.08), m(0xd03030), 0, s * 0.6, s * 0.2));
      if (def.shape === 'sapper') body.add(mesh(box(s * 0.3, s * 0.3, s * 0.3), m(0x6b4a2e), -s * 0.3, s * 0.4, 0));
      break;
    case 'brute': infantry(1.25, 0x333333); break;
    case 'bike':
      body.add(mesh(box(s * 1.1, s * 0.25, s * 0.25), m(col), 0, s * 0.25, 0));
      body.add(mesh(sphere(s * 0.18), m(dark), -s * 0.05, s * 0.6, 0));
      for (const x of [-0.4, 0.4]) { const w = mesh(cyl(s * 0.18, s * 0.18, s * 0.1, 10), m(0x1a1a1a), s * x, s * 0.18, 0); w.rotation.x = Math.PI / 2; body.add(w); }
      break;
    case 'apc': case 'carrier': case 'aegis': vehicle(1.2, 0.85, 0.45, def.shape !== 'carrier'); break;
    case 'warlord': case 'juggernaut': vehicle(1.25, 0.9, 0.42); break;
    case 'walker': {
      body.add(mesh(box(s * 0.8, s * 0.35, s * 0.7), m(col), 0, s * 0.85, 0));
      body.add(barrel(s * 0.5, s * 0.06, 0x23262b, s * 0.3, s * 0.9));
      for (const [x, z] of [[-0.25, -0.3], [0.25, -0.3], [-0.25, 0.3], [0.25, 0.3]]) {
        const leg = mesh(box(s * 0.12, s * 0.7, s * 0.12), m(dark), s * x, s * 0.35, s * z);
        legs.push(leg);
        body.add(leg);
      }
      break;
    }
    case 'drone': case 'gunship': case 'kamikaze': {
      const k = def.shape === 'gunship' ? 1 : 0.8;
      body.add(mesh(box(s * 0.9 * k, s * 0.22, s * 0.5 * k), m(col), 0, 0, 0));
      if (def.shape === 'kamikaze') body.add(mesh(sphere(s * 0.22), m(0xd04020), s * 0.35, 0, 0));
      const rotor = mesh(box(s * 1.3, 0.015, s * 0.08), m(0x222222), 0, s * 0.18, 0, false);
      body.add(rotor);
      spin = rotor;
      break;
    }
  }
  return { root, body, mats, flying: !!def.flying, spin, legs };
}

// ------------------------------------------------------------------ the scene

export class World3D {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly ray = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly towers = new Map<number, TowerView>();
  private readonly enemies = new Map<number, EnemyView>();
  private readonly bits = new Map<object, THREE.Object3D>();
  private readonly helis = new Map<number, { root: THREE.Group; body: THREE.Group; rotor: THREE.Mesh; look: string }>();
  private ghost: { type: TowerId; root: THREE.Group } | null = null;
  readonly fx: Fx3D;
  private readonly telePool: { root: THREE.Group; fill: THREE.Mesh; fillMat: THREE.MeshBasicMaterial; rim: THREE.MeshBasicMaterial; wall: THREE.MeshBasicMaterial }[] = [];
  private readonly rangePool: { root: THREE.Group; fill: THREE.MeshBasicMaterial; rim: THREE.MeshBasicMaterial; wall: THREE.MeshBasicMaterial; edge: THREE.Mesh }[] = [];
  private groundMat: THREE.MeshLambertMaterial;
  private clock = 0;
  private readonly v = new THREE.Vector3();
  private readonly projMat = new Map<string, THREE.MeshBasicMaterial>();

  private readonly low: boolean;

  constructor(private readonly host: HTMLElement, private readonly phaserCanvas: HTMLCanvasElement, map: MapDef, world: World, opts: { low: boolean }) {
    this.low = opts.low;
    this.renderer = new THREE.WebGLRenderer({ antialias: !opts.low, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.low ? 1 : 2));
    this.renderer.shadowMap.enabled = !opts.low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { position: 'absolute', zIndex: '0', pointerEvents: 'none' });
    host.style.position = 'relative';
    phaserCanvas.style.position = 'relative';
    phaserCanvas.style.zIndex = '1';
    host.insertBefore(this.canvas, phaserCanvas);

    this.scene.background = new THREE.Color(shade(map.palette.ground, 0.55));
    this.scene.fog = new THREE.Fog(this.scene.background.getHex(), 30, 60);
    this.camera = new THREE.PerspectiveCamera(30, W / H, 0.5, 200);
    this.fitCamera();

    // Light: soft sky fill plus a sun that casts shadows.
    this.scene.add(new THREE.HemisphereLight(0xffffff, shade(map.palette.ground, 0.6), 1.6));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.8);
    sun.position.set(COLS / 2 - 6, 14, ROWS / 2 + 8);
    sun.target.position.set(COLS / 2, 0, ROWS / 2);
    sun.castShadow = !opts.low;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.002;
    this.scene.add(sun, sun.target);

    // Ground: the 2D battlefield art becomes the texture (filled in by setGroundImage), with a wider apron around it.
    this.groundMat = new THREE.MeshLambertMaterial({ color: map.palette.ground });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(COLS / 2, 0, ROWS / 2);
    ground.receiveShadow = true;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(COLS * 4, ROWS * 4), new THREE.MeshLambertMaterial({ color: shade(map.palette.ground, 0.75) }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(COLS / 2, -0.02, ROWS / 2);
    apron.receiveShadow = true;
    this.scene.add(ground, apron);
    this.buildProps(map, world);
    this.fx = new Fx3D(this.scene, opts.low);
    this.resize();
  }

  /** Puts the whole map in view from a tilted angle. */
  private fitCamera(): void {
    const cam = this.camera, pitch = 1.12; // radians above the horizon (about 64 degrees)
    const target = new THREE.Vector3(COLS / 2, 0, ROWS / 2 + 0.2);
    const corners = [[0, 0], [COLS, 0], [0, ROWS], [COLS, ROWS]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    for (let d = 8; d < 80; d += 0.25) {
      cam.position.set(target.x, target.y + Math.sin(pitch) * d, target.z + Math.cos(pitch) * d);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      if (corners.every((c) => { const p = c.clone().project(cam); return Math.abs(p.x) <= 0.99 && Math.abs(p.y) <= 0.97; })) { this.baseDist = d; break; }
    }
    this.baseTarget.copy(target);
    this.pitch = pitch;
  }

  // ------------------------------------------------------------------ camera: zoom and pan

  private baseDist = 20;
  private readonly baseTarget = new THREE.Vector3();
  private pitch = 1.12;
  private zoom = 1;
  private panX = 0;
  private panZ = 0;
  static readonly MAX_ZOOM = 2.4;

  get zoomLevel(): number { return this.zoom; }

  private shaking = false;
  private applyCamera(): void {
    // Keep the view over the map: the further in, the further you can pan.
    const room = 1 - 1 / this.zoom;
    this.panX = Math.max(-COLS / 2 * room, Math.min(COLS / 2 * room, this.panX));
    this.panZ = Math.max(-ROWS / 2 * room, Math.min(ROWS / 2 * room, this.panZ));
    const t = this.baseTarget.clone().add(new THREE.Vector3(this.panX, 0, this.panZ));
    const d = this.baseDist / this.zoom;
    this.camera.position.set(t.x, Math.sin(this.pitch) * d, t.z + Math.cos(this.pitch) * d);
    this.camera.lookAt(t);
    if (this.fx) this.camera.position.add(this.fx.shakeOffset);
    this.camera.updateMatrixWorld();
  }

  /** Zooms by a factor, keeping the ground under the screen point (game coordinates) in place. */
  zoomBy(f: number, px = W / 2, py = H / 2): void {
    const before = this.ground(px, py);
    this.zoom = Math.max(1, Math.min(World3D.MAX_ZOOM, this.zoom * f));
    this.applyCamera();
    const after = this.ground(px, py);
    if (before && after) { this.panX += (before.x - after.x) / TILE; this.panZ += (before.y - after.y) / TILE; this.applyCamera(); }
  }

  /** Drags the view so the ground under (x0, y0) moves to (x1, y1) (game coordinates). */
  panScreen(x0: number, y0: number, x1: number, y1: number): void {
    const a = this.ground(x0, y0), b = this.ground(x1, y1);
    if (!a || !b) return;
    this.panX += (a.x - b.x) / TILE;
    this.panZ += (a.y - b.y) / TILE;
    this.applyCamera();
  }

  resetView(): void { this.zoom = 1; this.panX = 0; this.panZ = 0; this.applyCamera(); }

  setGroundImage(img: HTMLImageElement | HTMLCanvasElement): void {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.groundMat.map = tex;
    this.groundMat.color.set(0xffffff);
    this.groundMat.needsUpdate = true;
  }

  private buildProps(map: MapDef, world: World): void {
    map.blocked.forEach(([c, r], i) => {
      const g = new THREE.Group();
      const kind = map.theme === 'snow' ? ['rock', 'pine', 'crate'][i % 3] : ['crate', 'barrels', 'wreck'][i % 3];
      if (kind === 'crate') { g.add(mesh(box(0.5, 0.4, 0.5), mat(0x8a6a3f), -0.08, 0.2, 0), mesh(box(0.32, 0.3, 0.32), mat(0x7a5a33), 0.22, 0.15, 0.2)); }
      else if (kind === 'barrels') { for (const [x, z, k] of [[-0.15, -0.1, 0x3e7a4a], [0.15, -0.1, 0xb04040], [0, 0.18, 0x3e6a7a]] as const) g.add(mesh(cyl(0.14, 0.14, 0.4, 10), mat(k), x, 0.2, z)); }
      else if (kind === 'wreck') { const w = mesh(box(0.8, 0.3, 0.45), mat(0x4a4a44), 0, 0.15, 0); w.rotation.y = 0.4; g.add(w); g.add(mesh(box(0.3, 0.2, 0.3), mat(0x3a3a36), 0.1, 0.38, 0)); }
      else if (kind === 'rock') { g.add(mesh(geo('rock', () => new THREE.DodecahedronGeometry(0.32)), mat(0x7a7f86), 0, 0.22, 0)); }
      else { g.add(mesh(cyl(0.05, 0.05, 0.2, 6), mat(0x5a3a22), 0, 0.1, 0), mesh(geo('pine', () => new THREE.ConeGeometry(0.3, 0.8, 8)), mat(0x2f5a3a), 0, 0.55, 0)); }
      g.position.set(c + 0.5, 0, r + 0.5);
      this.scene.add(g);
    });
    // Enemy gate at the start of the road and the base at the end.
    const pts = world.path.points, a = pts[0], b = pts[1];
    const gate = new THREE.Group();
    gate.add(mesh(box(0.15, 0.9, 0.15), mat(0x5a3b3b), 0, 0.45, -0.55), mesh(box(0.15, 0.9, 0.15), mat(0x5a3b3b), 0, 0.45, 0.55), mesh(box(0.15, 0.12, 1.25), mat(0xd04040), 0, 0.9, 0));
    gate.position.set(Math.min(COLS - 0.3, Math.max(0.3, a.x / TILE)), 0, Math.min(ROWS - 0.3, Math.max(0.3, a.y / TILE)));
    gate.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    const end = world.path.end, base = new THREE.Group();
    base.add(mesh(box(1.1, 0.5, 0.9), mat(0x6a6f66), 0, 0.25, 0), mesh(box(0.7, 0.08, 0.05), mat(0x111111), 0, 0.33, 0.46), mesh(cyl(0.015, 0.015, 0.7, 4), mat(0x333333), 0.35, 0.85, -0.2));
    base.add(mesh(box(0.25, 0.15, 0.01), mat(0xd04040), 0.48, 1.1, -0.2));
    base.position.set(end.x / TILE, 0, end.y / TILE);
    this.scene.add(gate, base);
  }

  /** Keeps the 3D canvas exactly under the map part of the Phaser canvas. */
  resize(): void {
    const r = this.phaserCanvas.getBoundingClientRect(), hr = this.host.getBoundingClientRect();
    const w = r.width * (W / CANVAS_WIDTH), h = r.height;
    if (w < 2 || h < 2) return;
    Object.assign(this.canvas.style, { left: `${r.left - hr.left}px`, top: `${r.top - hr.top}px`, width: `${w}px`, height: `${h}px` });
    this.renderer.setSize(w, h, false);
  }

  // ------------------------------------------------------------------ coordinates

  /** World pixel position (and height in tiles) to Phaser game coordinates; k = screen pixels per world pixel there. */
  project(x: number, y: number, h = 0): ScreenPoint {
    const v = this.v.set(x / TILE, h, y / TILE).project(this.camera);
    const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
    const v2 = this.v.set(x / TILE + 1, h, y / TILE).project(this.camera);
    const k = Math.abs((v2.x + 1) / 2 * W - sx) / TILE;
    return { x: sx, y: sy, k };
  }

  /** Phaser game coordinates (inside the map area) to the world pixel on the ground, or null if off the ground. */
  ground(px: number, py: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(px / W * 2 - 1, -(py / H * 2 - 1)), this.camera);
    const hit = this.ray.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
    return hit ? { x: hit.x * TILE, y: hit.z * TILE } : null;
  }

  /** Squash of a ground circle on screen (height / width). */
  squash(x: number, y: number): number {
    const a = this.project(x, y - TILE / 2), b = this.project(x, y + TILE / 2), c = this.project(x - TILE / 2, y), d = this.project(x + TILE / 2, y);
    return Math.abs(b.y - a.y) / Math.max(1, Math.abs(d.x - c.x));
  }

  // ------------------------------------------------------------------ per frame

  sync(world: World, dt: number, selected: Tower | null, ghost: Ghost | null): void {
    this.clock += dt;
    this.syncTowers(world, selected);
    this.syncEnemies(world, dt);
    this.syncBits(world);
    this.syncHelis(world, dt);
    this.syncGhost(ghost);
    this.fx.update(dt);
    if (this.shaking || this.fx.shakeOffset.lengthSq() > 0) { this.applyCamera(); this.shaking = this.fx.shakeOffset.lengthSq() > 0; }
    this.renderer.render(this.scene, this.camera);
  }

  private syncTowers(world: World, selected: Tower | null): void {
    const seen = new Set<number>();
    for (const t of world.towers) {
      if (!t.alive) continue;
      seen.add(t.id);
      let v = this.towers.get(t.id);
      const look = headLook(t.tiers) + (t.tiers[0] + t.tiers[1]);
      if (v && v.look !== look) { this.scene.remove(v.root); disposeOwn(v.root); v = undefined; }
      if (!v) {
        v = buildTower(t);
        v.look = look;
        this.scene.add(v.root);
        this.towers.set(t.id, v);
        v.root.scale.setScalar(0.3);
      }
      if (v.root.scale.x < 1) v.root.scale.setScalar(Math.min(1, v.root.scale.x + 0.12));
      if (t.type !== 'depot' && t.type !== 'garage' && t.type !== 'heli') v.turret.rotation.y = -t.angle;
      const recoil = t.lastHit < 0.1 ? 0.02 : 0;
      v.root.position.y = (t === selected ? 0.04 : 0) - recoil;
    }
    for (const [id, v] of this.towers) if (!seen.has(id)) { this.scene.remove(v.root); disposeOwn(v.root); this.towers.delete(id); }
  }

  /** Whether enemies cast shadows. Turned off in big crowds: every shadow doubles that enemy's draw calls. */
  private enemyShadows = true;

  private syncEnemies(world: World, dt: number): void {
    const seen = new Set<number>();
    const shadows = !this.low && world.enemies.length < (this.enemyShadows ? 70 : 50);
    if (shadows !== this.enemyShadows) {
      this.enemyShadows = shadows;
      for (const v of this.enemies.values()) v.root.traverse((o) => { o.castShadow = shadows; });
    }
    for (const e of world.enemies) {
      if (!e.alive) continue;
      seen.add(e.id);
      let v = this.enemies.get(e.id);
      if (!v) { v = buildEnemy(e.def); if (!shadows) v.root.traverse((o) => { o.castShadow = false; }); this.scene.add(v.root); this.enemies.set(e.id, v); v.root.rotation.y = -e.heading; }
      const h = v.flying ? FLY_H + Math.sin(this.clock * 3 + e.id) * 0.06 : 0;
      v.root.position.set(e.x / TILE, h, e.y / TILE);
      // Turn smoothly toward the heading (or the tower it is shooting).
      const face = e.targetTower && e.attackAnim < 0.6 ? Math.atan2(e.targetTower.y - e.y, e.targetTower.x - e.x) : e.heading;
      let d = -face - v.root.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      v.root.rotation.y += d * Math.min(1, dt * 10);
      if (v.spin) v.spin.rotation.y += dt * 30;
      if (v.legs.length) v.legs.forEach((l, i) => { l.rotation.z = Math.sin(this.clock * 6 + i * Math.PI) * 0.35; });
      else if (!v.flying) v.body.position.y = Math.abs(Math.sin(this.clock * 10 + e.id)) * 0.03;
      const cloaked = e.hidden || e.cloak > 0;
      if (e.elite && !v.root.userData.elite) { v.root.userData.elite = true; v.root.scale.multiplyScalar(1.18); }
      const tint = e.hitFlash < 0.06 ? 0x555555 : e.stunTimer > 0 ? 0x2a6aa0 : e.burnTimer > 0 ? 0xa04010 : e.enraged ? 0x902010 : e.haste > 0 ? 0x806010 : e.vulnTimer > 0 ? 0x802030 : e.speedMul < 1 ? 0x205a80 : 0;
      for (const m of v.mats) {
        m.emissive.setHex(tint);
        m.transparent = cloaked;
        m.opacity = cloaked ? 0.4 + 0.15 * Math.sin(this.clock * 4 + e.id) : 1;
      }
    }
    for (const [id, v] of this.enemies) if (!seen.has(id)) { this.scene.remove(v.root); for (const m of v.mats) m.dispose(); this.enemies.delete(id); }
  }

  private dot(color: number, r: number): THREE.Mesh {
    const key = `${color}`;
    let m = this.projMat.get(key);
    if (!m) { m = new THREE.MeshBasicMaterial({ color }); this.projMat.set(key, m); }
    return mesh(sphere(r), m, 0, 0, 0, false);
  }

  /** Projectiles, enemy shots and Motor Pool units. */
  private syncBits(world: World): void {
    const seen = new Set<object>();
    for (const p of world.projectiles) {
      if (!p.alive) continue;
      seen.add(p);
      let o = this.bits.get(p);
      if (!o) { o = this.dot(TOWERS[p.tower.type].accent, p.splash > 0 ? 0.09 : 0.05); this.scene.add(o); this.bits.set(p, o); }
      // Shells arc up; bullets fly at gun height.
      const arc = p.splash > 0 ? Math.min(1.2, Math.hypot(p.tx - p.x, p.ty - p.y) / TILE * 0.25) : 0;
      o.position.set(p.x / TILE, 0.4 + arc, p.y / TILE);
    }
    for (const s of world.enemyShots) {
      if (!s.alive) continue;
      seen.add(s);
      let o = this.bits.get(s);
      if (!o) { o = this.dot(s.style === 'bullet' ? 0xffe08a : 0xff6a3d, s.style === 'bullet' ? 0.05 : 0.09); this.scene.add(o); this.bits.set(s, o); }
      const total = Math.hypot(s.tx - s.sx, s.ty - s.sy) || 1, done = Math.hypot(s.x - s.sx, s.y - s.sy) / total;
      const arc = s.style === 'grenade' || s.style === 'shell' ? Math.sin(Math.PI * Math.min(1, done)) * Math.min(1.5, total / TILE * 0.3) : 0;
      o.position.set(s.x / TILE, 0.4 + arc, s.y / TILE);
    }
    for (const u of world.units) {
      if (!u.alive) continue;
      seen.add(u);
      let o = this.bits.get(u);
      if (!o) {
        const g = new THREE.Group(), tank = u.tower.tiers[0] >= 3;
        g.add(mesh(box(0.5, 0.18, 0.32), mat(tank ? 0x4a5236 : 0x5a6a3a), 0, 0.12, 0), mesh(box(0.2, 0.12, 0.2), mat(0x3a4a2a), -0.02, 0.27, 0));
        g.add(barrel(tank ? 0.32 : 0.22, tank ? 0.04 : 0.025, 0x23262b, 0.05, 0.28));
        o = g; this.scene.add(o); this.bits.set(u, o);
      }
      const side = 0.15;
      o.position.set(u.x / TILE + Math.cos(u.heading + Math.PI / 2) * side, 0, u.y / TILE + Math.sin(u.heading + Math.PI / 2) * side);
      o.rotation.y = -u.angle;
    }
    for (const [k, o] of this.bits) if (!seen.has(k)) { this.scene.remove(o); this.bits.delete(k); }
  }

  private syncHelis(world: World, dt: number): void {
    const seen = new Set<number>();
    for (const t of world.towers) {
      const h = t.heli;
      if (!h || !t.alive) continue;
      seen.add(t.id);
      const look = headLook(t.tiers);
      let v = this.helis.get(t.id);
      if (v && v.look !== look) { this.scene.remove(v.root); disposeOwn(v.root); v = undefined; }
      if (!v) {
        const root = new THREE.Group(), body = new THREE.Group();
        const gun = look === 'a3' || look === 'a4', fast = look === 'b3' || look === 'b4';
        const c = gun ? 0x4a5236 : fast ? 0x4e5a66 : 0x5a6a3a;
        body.add(mesh(box(0.7, 0.3, 0.34), mat(c), 0, 0, 0), mesh(box(0.2, 0.18, 0.28), new THREE.MeshLambertMaterial({ color: 0x9fd8ff, emissive: 0x204050 }), 0.3, 0.02, 0));
        body.add(mesh(box(0.6, 0.08, 0.08), mat(0x2b2e33), -0.55, 0.05, 0), mesh(box(0.04, 0.25, 0.04), mat(0x1a1a1a), -0.85, 0.12, 0));
        if (gun || look === '1') body.add(mesh(box(0.12, 0.05, 0.7), mat(0x3a3d33), 0, -0.05, 0), mesh(box(0.2, 0.06, 0.06), mat(0xd8c59a), 0.05, -0.08, 0.32), mesh(box(0.2, 0.06, 0.06), mat(0xd8c59a), 0.05, -0.08, -0.32));
        for (const z of [-0.14, 0.14]) body.add(mesh(box(0.6, 0.03, 0.03), mat(0x1a1a1a), 0, -0.2, z));
        const rotor = mesh(box(1.4, 0.015, 0.07), mat(0x222222), 0, 0.2, 0, false);
        const rotor2 = mesh(box(0.07, 0.015, 1.4), mat(0x222222), 0, 0.2, 0, false);
        rotor.add(rotor2); rotor2.position.set(0, 0, 0);
        body.add(rotor);
        root.add(body);
        v = { root, body, rotor, look };
        this.scene.add(root);
        this.helis.set(t.id, v);
        root.position.set(h.x / TILE, HELI_H, h.y / TILE);
      }
      const moving = Math.hypot(h.gx - h.x, h.gy - h.y) > 4;
      v.root.position.set(h.x / TILE, HELI_H + Math.sin(this.clock * 2 + t.id) * 0.06, h.y / TILE);
      const face = moving ? h.heading : t.angle;
      let d = -face - v.root.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      v.root.rotation.y += d * Math.min(1, dt * 5);
      v.body.rotation.z = moving ? -0.18 : 0; // nose down while flying
      v.rotor.rotation.y += dt * (t.stun > 0 ? 3 : 35);
    }
    for (const [id, v] of this.helis) if (!seen.has(id)) { this.scene.remove(v.root); disposeOwn(v.root); this.helis.delete(id); }
  }

  private syncGhost(g: Ghost | null): void {
    if (this.ghost && (!g || g.type !== this.ghost.type)) { this.scene.remove(this.ghost.root); disposeOwn(this.ghost.root); this.ghost = null; }
    if (!g) return;
    if (!this.ghost) {
      const fake = { def: TOWERS[g.type], type: g.type, tiers: [0, 0], x: 0, y: 0 } as unknown as Tower;
      const root = buildTower(fake).root;
      root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }); o.castShadow = false; } });
      this.ghost = { type: g.type, root };
      this.scene.add(root);
    }
    this.ghost.root.position.set(g.x / TILE, 0, g.y / TILE);
    this.ghost.root.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.MeshLambertMaterial).color.setHex(g.ok ? 0xbfffcf : 0xff8080); });
  }

  /** Shows these ranges (and hides the rest) until the next call. */
  setRanges(list: RangeRing[]): void {
    while (this.rangePool.length < list.length) {
      const root = new THREE.Group();
      const mk = (o: number) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
      const fill = mk(0.12), rim = mk(0.75), wall = mk(0.18);
      const disc = new THREE.Mesh(geo('rangeDisc', () => new THREE.CircleGeometry(1, 64)), fill);
      disc.rotation.x = -Math.PI / 2;
      const edge = new THREE.Mesh(geo('rangeEdge', () => new THREE.RingGeometry(0.975, 1, 64)), rim);
      edge.rotation.x = -Math.PI / 2;
      // A low see-through wall around the edge gives the range some height in 3D.
      const w = new THREE.Mesh(geo('rangeWall', () => { const g = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true); g.translate(0, 0.5, 0); return g; }), wall);
      for (const m of [disc, edge, w]) m.renderOrder = 5;
      root.add(disc, edge, w);
      this.scene.add(root);
      this.rangePool.push({ root, fill, rim, wall, edge });
    }
    this.rangePool.forEach((v, i) => {
      const r = list[i];
      v.root.visible = !!r;
      if (!r) return;
      const rad = r.r / TILE;
      v.root.position.set(r.x / TILE, 0.03, r.y / TILE);
      v.root.scale.set(rad, 1, rad);
      v.root.children[2].scale.y = 0.35 + Math.sin(this.clock * 3) * 0.04;
      for (const m of [v.fill, v.rim, v.wall]) m.color.setHex(r.color);
      v.fill.opacity = r.strong ? 0.16 : 0.1;
      v.wall.opacity = r.strong ? 0.2 : 0.12;
    });
  }

  setTelegraphs(list: Telegraph[]): void {
    while (this.telePool.length < list.length) {
      const root = new THREE.Group();
      const mk = (o: number) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
      const fillMat = mk(0.3), rim = mk(0.9), wall = mk(0.25);
      const fill = new THREE.Mesh(geo('rangeDisc', () => new THREE.CircleGeometry(1, 64)), fillMat);
      fill.rotation.x = -Math.PI / 2;
      const edge = new THREE.Mesh(geo('teleEdge', () => new THREE.RingGeometry(0.95, 1, 64)), rim);
      edge.rotation.x = -Math.PI / 2;
      const w = new THREE.Mesh(geo('rangeWall', () => { const g = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true); g.translate(0, 0.5, 0); return g; }), wall);
      for (const m of [fill, edge, w]) m.renderOrder = 6;
      root.add(fill, edge, w);
      this.scene.add(root);
      this.telePool.push({ root, fill, fillMat, rim, wall });
    }
    this.telePool.forEach((v, i) => {
      const t = list[i];
      v.root.visible = !!t;
      if (!t) return;
      const rad = t.r / TILE;
      v.root.position.set(t.x / TILE, 0.05, t.y / TILE);
      v.root.scale.set(rad, 1, rad);
      const k = Math.max(0.02, t.progress);
      v.fill.scale.set(k, k, 1);
      v.root.children[2].scale.y = 0.6 * t.blink;
      for (const m of [v.fillMat, v.rim, v.wall]) m.color.setHex(t.color);
      v.rim.opacity = 0.9 * t.blink;
      v.wall.opacity = 0.25 * t.blink;
      v.fillMat.opacity = 0.2 + 0.2 * t.progress;
    });
  }

  /** Screen position of a helicopter (for tapping it). */
  heliScreen(t: Tower): ScreenPoint | null { return t.heli ? this.project(t.heli.x, t.heli.y, HELI_H) : null; }
  /** Height in tiles where an enemy's health bar sits. */
  barHeight(e: Enemy): number { return (e.def.flying ? FLY_H : 0) + (e.def.radius / TILE) * 2.5 * (e.def.shape === 'walker' ? 1.3 : 1) + 0.15; }

  destroy(): void {
    // Free everything this battle put on the GPU and release the WebGL context right away. iPad Safari
    // only allows a few live contexts and little GPU memory, so leftovers from earlier battles used to
    // pile up until the game stalled or the 3D view froze.
    this.fx.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!shared.has(o.geometry)) o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (shared.has(m)) continue;
        (m as THREE.MeshBasicMaterial).map?.dispose();
        m.dispose();
      }
    });
    for (const m of this.projMat.values()) m.dispose();
    this.scene.clear();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.phaserCanvas.style.zIndex = '';
  }
}

export const HELI_HEIGHT = HELI_H;
export const ROWS_3D = ROWS;
