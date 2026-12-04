import Phaser from 'phaser';
import { ENEMIES, type EnemyDef } from '../config/enemies';
import { TOWERS, TOWER_ORDER, type TowerDef } from '../config/towers';
import type { Tiers } from '../sim/upgrades';

/** Visual variants for tower heads: base, upgraded, and high tiers of each path. */
export const HEAD_LOOKS = ['0', '1', 'a3', 'a4', 'b3', 'b4'] as const;
export type HeadLook = (typeof HEAD_LOOKS)[number];
export function headLook(t: Tiers): HeadLook {
  if (t[0] >= 3) return t[0] >= 4 ? 'a4' : 'a3';
  if (t[1] >= 3) return t[1] >= 4 ? 'b4' : 'b3';
  return t[0] + t[1] >= 2 ? '1' : '0';
}
/** Colors that mark each upgrade path everywhere in the UI. */
export const PATH_COLORS = [0xff8a3d, 0x5ec8ff] as const;

type G = Phaser.GameObjects.Graphics;

/**
 * Every sprite in the game is drawn here with vector Graphics at boot and baked
 * into textures, so there are no image files to load. Top-down military style.
 */
export function generateTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const bake = (key: string, w: number, h: number, draw: () => void) => {
    g.clear();
    draw();
    g.generateTexture(key, w, h);
  };

  // Generic FX
  bake('particle', 16, 16, () => { for (let r = 8; r > 0; r--) { g.fillStyle(0xffffff, (1 - r / 8) * 0.5 + 0.1); g.fillCircle(8, 8, r); } });
  bake('dot', 8, 8, () => { g.fillStyle(0xffffff); g.fillCircle(4, 4, 4); });
  bake('smoke', 32, 32, () => { for (let r = 16; r > 0; r -= 2) { g.fillStyle(0xffffff, 0.08); g.fillCircle(16, 16, r); } });
  bake('debris', 8, 6, () => { g.fillStyle(0xffffff); g.fillRect(0, 0, 8, 6); });
  bake('ring', 128, 128, () => { g.lineStyle(6, 0xffffff, 1); g.strokeCircle(64, 64, 60); });
  bake('glow', 128, 128, () => { for (let r = 64; r > 0; r -= 2) { g.fillStyle(0xffffff, 0.04 * (1 - r / 64) + 0.005); g.fillCircle(64, 64, r); } });
  bake('scorch', 64, 64, () => { for (let r = 30; r > 0; r -= 3) { g.fillStyle(0x1a1410, 0.12); g.fillCircle(32 + (r % 5) - 2, 32 + (r % 3) - 1, r); } });
  bake('stun', 24, 24, () => {
    g.lineStyle(3, 0x7fe7ff); g.beginPath(); g.moveTo(14, 1); g.lineTo(6, 13); g.lineTo(13, 13); g.lineTo(9, 23); g.strokePath();
  });

  // Tower bases: concrete pad with sandbags; one pip per tier (orange = path A, blue = path B)
  for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
    bake(`base-${a}-${b}`, 58, 58, () => {
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(5, 8, 50, 50, 8);
      g.fillStyle(a >= 3 || b >= 3 ? 0x5f5e57 : 0x6b6a62); g.fillRoundedRect(4, 4, 50, 50, 8);
      g.fillStyle(0x7d7c73); g.fillRoundedRect(7, 6, 44, 44, 6);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        g.fillStyle(i % 2 ? 0xb39b6b : 0xa48c5e); g.fillEllipse(29 + Math.cos(ang) * 19, 28 + Math.sin(ang) * 19, 11, 8);
      }
      const pips: number[] = [];
      for (let i = 0; i < a; i++) pips.push(PATH_COLORS[0]);
      for (let i = 0; i < b; i++) pips.push(PATH_COLORS[1]);
      pips.forEach((c, i) => {
        const x = 29 - (pips.length - 1) * 3.5 + i * 7;
        g.fillStyle(0x000000, 0.6); g.fillCircle(x, 51, 3.4); g.fillStyle(c); g.fillCircle(x, 51, 2.5);
      });
    });
  }
  for (const id of TOWER_ORDER) for (const look of HEAD_LOOKS) bake(`head-${id}-${look}`, 64, 64, () => drawHead(g, TOWERS[id], look));
  // Motor Pool vehicles (face right), one per head look.
  for (const look of HEAD_LOOKS) bake(`unit-${look}`, 40, 40, () => drawUnit(g, look));
  // Chopper Pad helicopters (face right) and the spinning rotor.
  for (const look of HEAD_LOOKS) bake(`heli-${look}`, 64, 64, () => drawHeli(g, look));
  bake('heli-rotor', 64, 64, () => {
    g.fillStyle(0x1a1a1a, 0.18); g.fillCircle(32, 32, 30);
    g.fillStyle(0x222222, 0.85); g.fillRoundedRect(2, 30, 60, 4, 2); g.fillRoundedRect(30, 2, 4, 60, 2);
    g.fillStyle(0x555555); g.fillCircle(32, 32, 4);
  });

  // Tower projectiles
  bake('proj-rifle', 12, 4, () => { g.fillStyle(0xfff1a8); g.fillRect(0, 0, 12, 4); });
  bake('proj-gatling', 10, 3, () => { g.fillStyle(0xffd27a); g.fillRect(0, 0, 10, 3); });
  bake('proj-mortar', 16, 16, () => { g.fillStyle(0x2b2a22); g.fillCircle(8, 8, 6); g.fillStyle(0x6d6a55); g.fillCircle(6, 6, 2.5); });
  bake('proj-flak', 10, 10, () => { g.fillStyle(0x3a3a2a); g.fillCircle(5, 5, 4); g.fillStyle(0xffe08a); g.fillCircle(5, 5, 2); });
  bake('proj-cryo', 18, 10, () => { g.fillStyle(0xbff0ff); g.fillTriangle(0, 5, 12, 0, 12, 10); g.fillStyle(0xffffff); g.fillTriangle(12, 0, 18, 5, 12, 10); });
  // Enemy projectiles
  bake('eshot-bullet', 10, 4, () => { g.fillStyle(0xff8a6a); g.fillRect(0, 0, 10, 4); });
  bake('eshot-rocket', 18, 8, () => {
    g.fillStyle(0xff9a3d, 0.7); g.fillTriangle(0, 4, 6, 1, 6, 7);
    g.fillStyle(0x5a5f52); g.fillRect(5, 2, 10, 4); g.fillStyle(0xd94a3b); g.fillTriangle(15, 2, 18, 4, 15, 6);
  });
  bake('eshot-grenade', 10, 10, () => { g.fillStyle(0x3d4a2f); g.fillCircle(5, 5, 4.5); g.fillStyle(0x8fa05a); g.fillCircle(4, 4, 1.5); });
  bake('eshot-shell', 14, 14, () => { g.fillStyle(0x2a2a22); g.fillCircle(7, 7, 6); g.fillStyle(0xff6a3d); g.fillCircle(7, 7, 2.5); });

  for (const def of Object.values(ENEMIES)) {
    const s = Math.ceil(def.radius * 2.4 + 14);
    bake(`enemy-${def.id}`, s, s, () => drawEnemy(g, def, s / 2));
  }

  // Map props per theme
  bake('crate', 60, 60, () => {
    g.fillStyle(0x000000, 0.25); g.fillRect(14, 18, 38, 38);
    g.fillStyle(0x8a6a3f); g.fillRect(10, 12, 38, 38);
    g.lineStyle(3, 0x5e4526); g.strokeRect(10, 12, 38, 38); g.lineBetween(10, 12, 48, 50); g.lineBetween(48, 12, 10, 50);
  });
  bake('barrels', 60, 60, () => {
    g.fillStyle(0x000000, 0.25); g.fillEllipse(32, 46, 48, 16);
    for (const [x, y, c] of [[20, 24, 0x4f6b4a], [38, 26, 0x9c3b3b], [28, 40, 0x4f6b4a]] as const) {
      g.fillStyle(c); g.fillCircle(x, y, 10); g.lineStyle(2, 0x222222, 0.6); g.strokeCircle(x, y, 10); g.strokeCircle(x, y, 5);
    }
  });
  bake('wreck', 60, 60, () => {
    g.fillStyle(0x000000, 0.25); g.fillRect(8, 20, 48, 30);
    g.fillStyle(0x4a4d45); g.fillRect(6, 16, 46, 28); g.fillStyle(0x2f312c); g.fillRect(6, 12, 46, 6); g.fillRect(6, 42, 46, 6);
    g.fillStyle(0x3a3d36); g.fillCircle(28, 30, 9); g.fillStyle(0x1e1e1e); g.fillCircle(24, 26, 4);
  });
  bake('rock', 60, 60, () => {
    g.fillStyle(0x000000, 0.25); g.fillEllipse(32, 44, 46, 18);
    g.fillStyle(0x7a7a7f); g.fillCircle(24, 32, 15); g.fillCircle(38, 34, 12);
    g.fillStyle(0x9a9aa0); g.fillCircle(22, 28, 11); g.fillCircle(37, 31, 8);
    g.fillStyle(0xffffff, 0.8); g.fillEllipse(22, 22, 16, 7);
  });
  bake('pine', 60, 60, () => {
    g.fillStyle(0x000000, 0.2); g.fillEllipse(32, 46, 40, 14);
    g.fillStyle(0x2e4a3a); g.fillCircle(30, 30, 19); g.fillStyle(0x3b5e49); g.fillCircle(27, 26, 13);
    g.fillStyle(0xffffff, 0.85); g.fillCircle(24, 22, 6); g.fillCircle(34, 30, 4);
  });
  bake('bunker', 80, 80, () => {
    g.fillStyle(0x000000, 0.3); g.fillRoundedRect(8, 14, 68, 62, 10);
    g.fillStyle(0x6d6c60); g.fillRoundedRect(4, 8, 68, 62, 10);
    g.fillStyle(0x86857a); g.fillRoundedRect(10, 14, 56, 50, 8);
    g.fillStyle(0x23241f); g.fillRect(18, 32, 40, 8);
    g.fillStyle(0x4f6b4a); g.fillRect(52, -2, 3, 26);
    g.fillStyle(0xd94a3b); g.fillTriangle(55, 0, 72, 5, 55, 10);
  });
  bake('gate', 80, 80, () => {
    g.fillStyle(0xd94a3b, 0.25); g.fillCircle(40, 40, 36);
    g.lineStyle(4, 0xd94a3b, 0.9);
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(26 + i * 10, 26); g.lineTo(36 + i * 10, 40); g.lineTo(26 + i * 10, 54); g.strokePath(); }
  });

  // HUD icons
  bake('icon-heart', 28, 28, () => {
    g.fillStyle(0xff5d73); g.fillCircle(9, 10, 7); g.fillCircle(19, 10, 7); g.fillTriangle(2.5, 12, 25.5, 12, 14, 25);
    g.fillStyle(0xffffff, 0.5); g.fillCircle(8, 8, 2.5);
  });
  bake('icon-coin', 28, 28, () => {
    g.fillStyle(0x2f6b3a); g.fillRoundedRect(2, 6, 24, 16, 3); g.fillStyle(0x7ee08a); g.fillRoundedRect(4, 8, 20, 12, 2);
    g.fillStyle(0x2f6b3a); g.fillCircle(14, 14, 4);
  });
  bake('icon-wave', 28, 28, () => {
    g.fillStyle(0xd94a3b); g.fillRect(6, 3, 3, 23); g.fillTriangle(9, 4, 25, 9, 9, 14);
  });
  bake('icon-wrench', 28, 28, () => {
    g.lineStyle(5, 0xd8dde6); g.lineBetween(8, 21, 19, 10); g.fillStyle(0xd8dde6); g.fillCircle(20, 9, 6); g.fillStyle(0x1d2335); g.fillCircle(22, 7, 3);
  });

  // Button icons (v2.3.0): simple, bold shapes that read at a glance on a phone or iPad.
  const W = 0xf2f4f8;
  bake('icon-gem', 28, 28, () => {
    g.fillStyle(0xb06bff); g.fillTriangle(4, 11, 24, 11, 14, 26); g.fillStyle(0xd7a8ff); g.fillTriangle(8, 4, 20, 4, 24, 11); g.fillTriangle(8, 4, 4, 11, 24, 11);
    g.fillStyle(0xffffff, 0.6); g.fillTriangle(9, 6, 13, 6, 8, 11);
  });
  bake('icon-bolt', 28, 28, () => { g.fillStyle(0xffd34d); g.fillTriangle(16, 2, 6, 16, 14, 16); g.fillTriangle(12, 26, 22, 12, 14, 12); g.fillRect(12, 12, 4, 4); });
  bake('icon-play', 28, 28, () => { g.fillStyle(W); g.fillTriangle(8, 4, 8, 24, 24, 14); });
  bake('icon-pause', 28, 28, () => { g.fillStyle(W); g.fillRoundedRect(6, 5, 6, 18, 2); g.fillRoundedRect(16, 5, 6, 18, 2); });
  bake('icon-speed', 28, 28, () => { g.fillStyle(W); g.fillTriangle(3, 6, 3, 22, 14, 14); g.fillTriangle(14, 6, 14, 22, 25, 14); });
  bake('icon-target', 28, 28, () => { g.lineStyle(3, W); g.strokeCircle(14, 14, 9); g.lineBetween(14, 1, 14, 9); g.lineBetween(14, 19, 14, 27); g.lineBetween(1, 14, 9, 14); g.lineBetween(19, 14, 27, 14); });
  bake('icon-sell', 28, 28, () => {
    g.fillStyle(0x2f6b3a); g.fillRoundedRect(2, 8, 24, 16, 3); g.fillStyle(0x7ee08a); g.fillRoundedRect(4, 10, 20, 12, 2);
    g.fillStyle(0xffd34d); g.fillTriangle(14, 1, 8, 8, 20, 8);
  });
  bake('icon-armory', 28, 28, () => {
    g.fillStyle(0x8a6a3a); g.fillRoundedRect(3, 10, 22, 15, 3); g.fillStyle(0x5a4524); g.fillRect(3, 15, 22, 3);
    g.fillStyle(0xd8dde6); g.fillRect(8, 3, 3, 9); g.fillRect(17, 3, 3, 9); g.fillStyle(0xffd34d); g.fillRect(12, 18, 4, 4);
  });
  bake('icon-loadout', 28, 28, () => { g.fillStyle(W); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.fillRoundedRect(3 + i * 12, 3 + j * 12, 10, 10, 2); g.fillStyle(0x7ee08a); g.fillRoundedRect(5, 5, 6, 6, 1); });
  bake('icon-hq', 28, 28, () => { g.fillStyle(0xd94a3b); g.fillTriangle(8, 2, 14, 12, 2, 12); g.fillTriangle(20, 2, 26, 12, 14, 12); drawStar(g, 14, 18, 9, 4, 0xffd34d); });
  bake('icon-coop', 28, 28, () => {
    g.fillStyle(0x5ec8ff); g.fillCircle(9, 9, 5); g.fillRoundedRect(2, 15, 14, 11, 4);
    g.fillStyle(0x7ee08a); g.fillCircle(20, 9, 5); g.fillRoundedRect(13, 15, 14, 11, 4);
  });
  bake('icon-gear', 28, 28, () => {
    g.fillStyle(W); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.fillCircle(14 + Math.cos(a) * 10, 14 + Math.sin(a) * 10, 3.5); }
    g.fillCircle(14, 14, 9); g.fillStyle(0x1d2335); g.fillCircle(14, 14, 4);
  });
  bake('icon-stats', 28, 28, () => { g.fillStyle(0x5ec8ff); g.fillRect(4, 14, 5, 11); g.fillStyle(0x7ee08a); g.fillRect(11, 8, 5, 17); g.fillStyle(0xffd34d); g.fillRect(18, 3, 5, 22); });
  bake('icon-cloud', 28, 28, () => { g.fillStyle(0x9fd8ff); g.fillCircle(9, 16, 6); g.fillCircle(15, 11, 8); g.fillCircle(21, 16, 5); g.fillRect(9, 16, 12, 6); g.fillCircle(9, 16, 6); g.fillStyle(0x2f6fa8); g.fillTriangle(15, 12, 11, 17, 19, 17); g.fillRect(13, 16, 4, 5); });
  bake('icon-book', 28, 28, () => { g.fillStyle(0x5ec8ff); g.fillRoundedRect(3, 4, 11, 20, 2); g.fillStyle(0x7ee08a); g.fillRoundedRect(14, 4, 11, 20, 2); g.fillStyle(W); g.fillRect(13, 4, 2, 20); });
  bake('icon-back', 28, 28, () => { g.fillStyle(W); g.fillTriangle(3, 14, 13, 5, 13, 23); g.fillRect(12, 11, 13, 6); });
  bake('icon-home', 28, 28, () => { g.fillStyle(W); g.fillTriangle(14, 2, 2, 13, 26, 13); g.fillRect(6, 12, 16, 13); g.fillStyle(0x1d2335); g.fillRect(12, 17, 5, 8); });
  bake('icon-restart', 28, 28, () => { g.lineStyle(4, W); g.beginPath(); g.arc(14, 15, 9, -2.2, 3.4); g.strokePath(); g.fillStyle(W); g.fillTriangle(1, 7, 11, 5, 7, 14); });
  // Mode icons
  bake('icon-mode-recruit', 28, 28, () => { g.fillStyle(0x7ee08a); g.fillTriangle(4, 4, 24, 4, 14, 26); g.fillRect(4, 4, 20, 8); g.fillStyle(0xffffff, 0.5); g.fillRect(8, 7, 4, 4); });
  bake('icon-mode-regular', 28, 28, () => { g.fillStyle(0xd8dde6); g.fillTriangle(14, 2, 10, 18, 18, 18); g.fillStyle(0x8a6a3a); g.fillRect(8, 18, 12, 3); g.fillRect(12, 21, 4, 6); });
  bake('icon-mode-veteran', 28, 28, () => { g.fillStyle(0xff8a8a); for (let k = 0; k < 2; k++) { g.fillTriangle(4 + k * 10, 4, 12 + k * 10, 4, 8 + k * 10, 24); } g.fillTriangle(24, 4, 26, 4, 25, 12); });
  bake('icon-mode-hardcore', 28, 28, () => {
    g.fillStyle(W); g.fillCircle(14, 12, 10); g.fillRect(8, 18, 12, 7);
    g.fillStyle(0x1d2335); g.fillCircle(10, 12, 3); g.fillCircle(18, 12, 3); g.fillRect(11, 21, 2, 4); g.fillRect(15, 21, 2, 4);
  });
  bake('icon-mode-endless', 28, 28, () => { g.lineStyle(4, 0x5ec8ff); g.strokeCircle(9, 14, 6); g.strokeCircle(19, 14, 6); });
  bake('icon-mode-nightmare', 28, 28, () => {
    g.fillStyle(0xb06bff); g.fillEllipse(14, 14, 26, 14); g.fillStyle(0x1d2335); g.fillCircle(14, 14, 5); g.fillStyle(0xff4d6d); g.fillCircle(14, 14, 2.5);
  });
  bake('star', 40, 40, () => drawStar(g, 20, 20, 18, 8, 0xffd34d));
  bake('star-empty', 40, 40, () => drawStar(g, 20, 20, 18, 8, 0x3a3f55));

  g.destroy();
}

function drawStar(g: G, cx: number, cy: number, ro: number, ri: number, color: number): void {
  const pts: Phaser.Types.Math.Vector2Like[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  g.fillStyle(color); g.fillPoints(pts, true);
}

/** Tower heads point right (angle 0); the scene rotates them. High tiers add path-colored details. */
function drawHead(g: G, def: TowerDef, look: HeadLook): void {
  const lvl = look === '0' ? 0 : look === '1' ? 1 : 2;
  drawHeadBase(g, def, lvl);
  if (look.length < 2) return;
  const path = look[0] === 'a' ? 0 : 1, top = look[1] === '4', pc = PATH_COLORS[path], cx = 32, cy = 32;
  if (path === 0) {
    // Assault look: armor plates and a heavier muzzle.
    g.fillStyle(0x2b2e33); g.fillRect(cx - 12, cy - 17, 18, 5); g.fillRect(cx - 12, cy + 12, 18, 5);
    g.fillStyle(pc); g.fillRect(cx - 10, cy - 16, 14, 3); g.fillRect(cx - 10, cy + 13, 14, 3);
    if (top) { g.fillStyle(pc); g.fillTriangle(cx - 16, cy - 4, cx - 22, cy, cx - 16, cy + 4); g.lineStyle(2, pc, 0.9); g.strokeCircle(cx, cy, 25); }
  } else {
    // Tech look: sensor mast and dish.
    g.lineStyle(2, 0xd8dde6); g.lineBetween(cx - 8, cy, cx - 18, cy - 14);
    g.fillStyle(pc); g.fillCircle(cx - 18, cy - 14, 4); g.fillStyle(0xffffff, 0.8); g.fillCircle(cx - 19, cy - 15, 1.5);
    if (top) { g.lineStyle(2, pc, 0.9); g.strokeCircle(cx, cy, 25); g.lineStyle(1, pc, 0.6); g.strokeCircle(cx, cy, 28); }
  }
}

function drawHeadBase(g: G, def: TowerDef, lvl: number): void {
  const c = def.color, a = def.accent, steel = 0x2b2e33, cx = 32, cy = 32;
  const turret = (r: number, color = c) => {
    g.fillStyle(0x000000, 0.3); g.fillCircle(cx + 1, cy + 2, r);
    g.fillStyle(color); g.fillCircle(cx, cy, r);
    g.fillStyle(0xffffff, 0.15); g.fillCircle(cx - r * 0.3, cy - r * 0.3, r * 0.5);
  };
  switch (def.id) {
    case 'rifle':
      g.fillStyle(steel); g.fillRect(cx, cy - 2, 22 + lvl * 2, 4);
      if (lvl >= 1) g.fillRect(cx, cy - 8, 18, 3);
      turret(11);
      g.fillStyle(0x5e6b3a); g.fillCircle(cx - 2, cy, 6);
      if (lvl >= 2) { g.fillStyle(a); g.fillRect(cx + 4, cy - 3, 6, 6); }
      break;
    case 'gatling':
      g.fillStyle(steel);
      for (let i = -1; i <= 1; i++) g.fillRect(cx + 4, cy + i * 4 - 1.5, 22 + lvl * 2, 3);
      if (lvl >= 1) { g.fillStyle(0x4a4e55); g.fillRect(cx + 20, cy - 7, 4, 14); }
      turret(13);
      g.fillStyle(0x4a5058); g.fillRect(cx - 12, cy - 6, 10, 12);
      if (lvl >= 2) { g.fillStyle(a); g.fillRect(cx - 4, cy - 10, 8, 4); g.fillRect(cx - 4, cy + 6, 8, 4); }
      break;
    case 'breacher':
      g.fillStyle(steel); g.fillRect(cx, cy - 4, 18, 8); g.fillStyle(0x1a1a1a); g.fillRect(cx + 16, cy - 5, 4 + lvl, 10);
      turret(12);
      g.fillStyle(0x6b4a2e); g.fillRect(cx - 9, cy - 9, 8, 18);
      if (lvl >= 1) { g.fillStyle(0x4a4e55); g.fillRect(cx - 4, cy - 13, 14, 4); g.fillRect(cx - 4, cy + 9, 14, 4); }
      if (lvl >= 2) { g.fillStyle(a); g.fillCircle(cx + 2, cy, 3); }
      break;
    case 'mortar':
      g.fillStyle(0x000000, 0.3); g.fillCircle(cx + 1, cy + 2, 16);
      g.fillStyle(c); g.fillCircle(cx, cy, 15 + lvl);
      g.fillStyle(0x2a2d24); g.fillCircle(cx + 4, cy, 8 + lvl);
      g.fillStyle(0x111111); g.fillCircle(cx + 5, cy, 5 + lvl * 0.5);
      if (lvl >= 1) { g.lineStyle(2, 0x3e4a2e); g.strokeCircle(cx, cy, 15 + lvl); }
      if (lvl >= 2) { g.fillStyle(a); g.fillRect(cx - 14, cy - 2, 6, 4); }
      break;
    case 'marksman':
      g.fillStyle(steel); g.fillRect(cx, cy - 1.5, 30 + lvl * 2, 3);
      g.fillStyle(0x1f2a1e); g.fillRect(cx + 4, cy - 4, 10, 3);
      turret(10, 0x3e5a3a);
      g.fillStyle(0x5a7a4f); g.fillEllipse(cx - 6, cy, 14, 18);
      g.fillStyle(a); g.fillCircle(cx + 8, cy - 3, 2);
      if (lvl >= 1) { g.fillStyle(0x2b2e33); g.fillRect(cx + 26, cy - 3, 4, 6); }
      if (lvl >= 2) { g.fillStyle(0xffd34d); g.fillCircle(cx - 6, cy, 3); }
      break;
    case 'cryo': {
      g.fillStyle(0x3d5a6b); g.fillRect(cx + 2, cy - 4, 18 + lvl * 2, 8);
      g.fillStyle(a); g.fillRect(cx + 16 + lvl * 2, cy - 5, 4, 10);
      turret(13, 0x4f7f99);
      g.fillStyle(c); g.fillCircle(cx - 2, cy, 7 + lvl);
      g.fillStyle(0xffffff); g.fillCircle(cx - 4, cy - 2, 2.5);
      break;
    }
    case 'tesla':
      g.fillStyle(0x000000, 0.3); g.fillCircle(cx + 1, cy + 2, 16);
      g.lineStyle(4, 0x4a4e55); g.strokeCircle(cx, cy, 15);
      g.lineStyle(3, 0xb87333); g.strokeCircle(cx, cy, 11); g.strokeCircle(cx, cy, 7);
      g.fillStyle(a); g.fillCircle(cx, cy, 5 + lvl);
      for (let i = 0; i < 3 + lvl; i++) { const ang = (i / (3 + lvl)) * Math.PI * 2; g.fillStyle(c); g.fillCircle(cx + Math.cos(ang) * 18, cy + Math.sin(ang) * 18, 3); }
      break;
    case 'relay':
      g.fillStyle(0x000000, 0.3); g.fillRect(cx - 13, cy - 11, 28, 26);
      g.fillStyle(0x3e4a3a); g.fillRect(cx - 14, cy - 13, 28, 26);
      g.fillStyle(c); g.fillRect(cx - 10, cy - 9, 20, 18);
      g.lineStyle(2, a); g.lineBetween(cx, cy, cx, cy - 22); g.strokeCircle(cx, cy - 22, 3 + lvl);
      g.fillStyle(0x7ee08a); g.fillCircle(cx - 5, cy + 4, 2); g.fillStyle(0xffd34d); g.fillCircle(cx + 1, cy + 4, 2);
      if (lvl >= 1) { g.fillStyle(a); g.fillRect(cx - 8, cy - 6, 16, 3); }
      if (lvl >= 2) { g.lineStyle(2, a, 0.8); g.strokeCircle(cx, cy - 22, 8); }
      break;
    case 'flak':
      g.fillStyle(steel); g.fillRect(cx + 2, cy - 8, 22 + lvl * 2, 5); g.fillRect(cx + 2, cy + 3, 22 + lvl * 2, 5);
      g.fillStyle(0x1a1a1a); g.fillRect(cx + 20 + lvl * 2, cy - 9, 4, 7); g.fillRect(cx + 20 + lvl * 2, cy + 2, 4, 7);
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 13, cy - 11, 26, 24, 4);
      g.fillStyle(c); g.fillRoundedRect(cx - 14, cy - 12, 26, 24, 4);
      g.fillStyle(a); g.fillRect(cx - 10, cy - 2, 12, 4);
      if (lvl >= 1) { g.fillStyle(0x4a4e55); g.fillRect(cx - 14, cy - 16, 10, 4); }
      break;
    case 'depot':
      // Crates under a tarp, with a cash marker.
      g.fillStyle(0x000000, 0.3); g.fillRect(cx - 15, cy - 12, 32, 28);
      g.fillStyle(0x6b5a34); g.fillRect(cx - 16, cy - 14, 15, 13); g.fillRect(cx + 1, cy - 14, 15, 13); g.fillRect(cx - 9, cy + 1, 18, 13);
      g.lineStyle(1.5, 0x3e3420); g.strokeRect(cx - 16, cy - 14, 15, 13); g.strokeRect(cx + 1, cy - 14, 15, 13); g.strokeRect(cx - 9, cy + 1, 18, 13);
      g.fillStyle(c); g.fillRect(cx - 16, cy - 9, 15, 3); g.fillRect(cx + 1, cy - 9, 15, 3);
      g.fillStyle(0x000000, 0.4); g.fillCircle(cx + 1, cy + 9, 6 + lvl);
      g.fillStyle(a); g.fillCircle(cx, cy + 8, 5 + lvl);
      g.fillStyle(0x1f4a2a); g.fillRect(cx - 1, cy + 4 - lvl * 0.5, 2, 8 + lvl);
      if (lvl >= 1) { g.fillStyle(0xd8c59a); g.fillRect(cx - 14, cy - 13, 4, 4); }
      break;
    case 'garage':
      // A vehicle bay with a roll-up door facing the barrel direction.
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 15, cy - 13, 32, 28, 4);
      g.fillStyle(0x3e4a34); g.fillRoundedRect(cx - 16, cy - 15, 32, 28, 4);
      g.fillStyle(c); g.fillRoundedRect(cx - 13, cy - 12, 24, 22, 3);
      g.fillStyle(0x2b2e33); g.fillRect(cx + 10, cy - 10, 6, 18);
      g.fillStyle(a); for (let i = 0; i < 4; i++) g.fillRect(cx + 11, cy - 9 + i * 4.5, 4, 2);
      g.fillStyle(0xd8c59a); g.fillTriangle(cx - 8, cy - 6, cx + 2, cy - 1, cx - 8, cy + 4);
      if (lvl >= 1) { g.fillStyle(0x4a4e55); g.fillRect(cx - 13, cy - 18, 10, 4); }
      if (lvl >= 2) { g.fillStyle(a); g.fillCircle(cx - 9, cy + 6, 2.5); }
      break;
    case 'heli':
      // A landing pad with an H; the helicopter itself is drawn separately.
      g.fillStyle(0x000000, 0.3); g.fillCircle(cx + 1, cy + 2, 17);
      g.fillStyle(0x3a4048); g.fillCircle(cx, cy, 17);
      g.lineStyle(2, a, 0.9); g.strokeCircle(cx, cy, 14);
      g.fillStyle(0xe8e8e8); g.fillRect(cx - 7, cy - 8, 3, 16); g.fillRect(cx + 4, cy - 8, 3, 16); g.fillRect(cx - 4, cy - 1.5, 8, 3);
      if (lvl >= 1) { g.fillStyle(a); g.fillCircle(cx - 13, cy - 13, 2.5); g.fillCircle(cx + 13, cy + 13, 2.5); }
      if (lvl >= 2) { g.fillStyle(0xffd34d); g.fillCircle(cx + 13, cy - 13, 2.5); g.fillCircle(cx - 13, cy + 13, 2.5); }
      break;
    case 'inferno':
      g.fillStyle(0x2a2a2a); g.fillRect(cx, cy - 4, 20 + lvl, 8);
      turret(12);
      g.fillStyle(0xc9452a); g.fillCircle(cx - 8, cy - 7, 4); g.fillCircle(cx - 8, cy + 7, 4);
      g.fillStyle(a); g.fillCircle(cx + 20 + lvl, cy, 3);
      break;
    case 'howitzer':
      g.fillStyle(0x2a2d24); g.fillRect(cx, cy - 4, 30 + lvl * 2, 8);
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 15, cy - 13, 28, 28, 5);
      g.fillStyle(c); g.fillRoundedRect(cx - 16, cy - 14, 28, 28, 5);
      g.fillStyle(a); g.fillRect(cx - 12, cy - 3, 6 + lvl * 2, 6);
      break;
    case 'pulse':
      g.fillStyle(0x23262b); g.fillRect(cx, cy - 3, 24 + lvl * 2, 6);
      turret(12);
      g.fillStyle(a); g.fillCircle(cx, cy, 6); g.fillStyle(0xffffff, 0.7); g.fillCircle(cx - 2, cy - 2, 2);
      break;
    case 'hospital':
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 13, cy - 12, 28, 26, 4);
      g.fillStyle(0xe8e8e8); g.fillRoundedRect(cx - 14, cy - 13, 28, 26, 4);
      g.fillStyle(a); g.fillRect(cx - 3, cy - 9, 6, 18); g.fillRect(cx - 9, cy - 3, 18, 6);
      break;
    case 'aegisgen':
      turret(13);
      g.lineStyle(2, a, 0.9); g.strokeCircle(cx, cy, 8 + lvl); g.fillStyle(a, 0.8); g.fillCircle(cx, cy, 5);
      break;
    case 'missile':
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 13, cy - 12, 28, 26, 4);
      g.fillStyle(c); g.fillRoundedRect(cx - 14, cy - 13, 28, 26, 4);
      g.fillStyle(0x3a3f46); for (const y of [-7, 1]) g.fillRect(cx - 4, cy + y, 20 + lvl, 6);
      g.fillStyle(a); g.fillCircle(cx + 16 + lvl, cy - 4, 2.5); g.fillCircle(cx + 16 + lvl, cy + 4, 2.5);
      break;
    case 'sonic':
      turret(12);
      g.fillStyle(a); g.fillTriangle(cx + 4, cy, cx + 22 + lvl, cy - 10, cx + 22 + lvl, cy + 10);
      break;
    case 'railgun':
      g.fillStyle(0x23262b); g.fillRect(cx, cy - 7, 30, 4); g.fillRect(cx, cy + 3, 30, 4);
      g.fillStyle(a); g.fillRect(cx + 2, cy - 2, 26 + lvl, 4);
      g.fillStyle(0x000000, 0.3); g.fillRoundedRect(cx - 15, cy - 12, 28, 26, 5);
      g.fillStyle(c); g.fillRoundedRect(cx - 16, cy - 13, 28, 26, 5);
      g.fillStyle(0x56657a); g.fillRect(cx - 12, cy - 9, 8, 18);
      g.fillStyle(a, 0.9); for (let i = 0; i <= lvl; i++) g.fillRect(cx - 2 + i * 4, cy - 9, 2, 18);
      break;
  }
}

/** Enemies face right (heading 0). Top-down soldiers and vehicles. */
function drawEnemy(g: G, def: EnemyDef, c: number): void {
  const r = def.radius, col = def.color;
  const dark = Phaser.Display.Color.ValueToColor(col).darken(25).color;
  const light = Phaser.Display.Color.ValueToColor(col).lighten(15).color;
  g.fillStyle(0x000000, 0.25); g.fillEllipse(c + 2, c + 3, r * 2.1, r * 1.9);
  const soldier = (body: number, helmet: number, gun?: { len: number; w: number; color?: number }) => {
    if (gun) { g.fillStyle(gun.color ?? 0x222222); g.fillRect(c + r * 0.2, c + r * 0.25, gun.len, gun.w); }
    g.fillStyle(dark); g.fillEllipse(c, c, r * 1.3, r * 2);
    g.fillStyle(body); g.fillEllipse(c, c, r * 1.1, r * 1.8);
    g.fillStyle(helmet); g.fillCircle(c + 1, c, r * 0.55);
    g.fillStyle(0xffffff, 0.2); g.fillCircle(c - 1, c - 2, r * 0.25);
  };
  switch (def.shape) {
    case 'soldier': soldier(col, 0x4a5e36, { len: r * 1.1, w: 3 }); break;
    case 'medic':
      soldier(0xd8d8d8, 0xeeeeee);
      g.fillStyle(0xd94a3b); g.fillRect(c - 2, c - r * 0.45, 4, r * 0.9); g.fillRect(c - r * 0.45, c - 2, r * 0.9, 4);
      break;
    case 'sapper':
      g.fillStyle(0x5e4526); g.fillRect(c + r * 0.2, c - 2, r * 1.1, 4); g.fillStyle(0x777777); g.fillRect(c + r * 1.1, c - 6, 6, 12);
      soldier(col, 0x6b4a2e);
      break;
    case 'rocketeer':
      g.fillStyle(0x4f5a42); g.fillRect(c - r * 0.6, c - r * 0.95, r * 2, 6);
      g.fillStyle(0xd94a3b); g.fillTriangle(c + r * 1.4, c - r * 0.95, c + r * 1.8, c - r * 0.95 + 3, c + r * 1.4, c - r * 0.95 + 6);
      soldier(col, 0x5a3b3b);
      break;
    case 'grenadier':
      soldier(col, 0x3a4e66, { len: r * 0.9, w: 5, color: 0x3a3a3a });
      g.fillStyle(0x4f6b2e); g.fillCircle(c - r * 0.5, c + r * 0.6, 3); g.fillCircle(c - r * 0.1, c + r * 0.7, 3);
      break;
    case 'ghost':
      g.fillStyle(col, 0.5); g.fillEllipse(c, c, r * 1.4, r * 2.1);
      soldier(0x2e4a48, 0x1e2e2e, { len: r * 1.2, w: 2 });
      g.fillStyle(col); g.fillRect(c + r * 0.35, c - 3, 3, 2); g.fillRect(c + r * 0.35, c + 1, 3, 2);
      break;
    case 'aegis':
      soldier(col, 0x2a4a66, { len: r * 1.0, w: 3 });
      g.lineStyle(2, 0x9fe6ff, 0.9); g.beginPath(); g.arc(c, c, r * 0.95, -1.1, 1.1); g.strokePath();
      break;
    case 'shock':
      soldier(col, 0x3a3a2a, { len: r * 1.0, w: 4 });
      g.lineStyle(2, 0x2a2a1a); g.strokeCircle(c, c, r * 0.8);
      g.fillStyle(0x222222); g.fillRect(c - r * 0.7, c - 3, 5, 6);
      break;
    case 'gunship':
      g.fillStyle(dark); g.fillEllipse(c - r * 0.1, c, r * 2, r * 0.9);
      g.fillStyle(col); g.fillEllipse(c, c, r * 1.6, r * 0.75);
      g.fillStyle(0x2b2e33); g.fillRect(c - r * 1.4, c - 2, r * 0.8, 4); g.fillRect(c - r * 1.5, c - r * 0.35, 4, r * 0.7);
      g.fillStyle(0x9fd8ff, 0.8); g.fillEllipse(c + r * 0.45, c, r * 0.5, r * 0.4);
      g.fillStyle(0x222222); g.fillRect(c + r * 0.2, c - r * 0.6, r * 0.5, 3); g.fillRect(c + r * 0.2, c + r * 0.6 - 3, r * 0.5, 3);
      g.lineStyle(2, 0x1a1a1a, 0.7); g.lineBetween(c - r * 1.2, c - r * 1.2, c + r * 1.2, c + r * 1.2); g.lineBetween(c - r * 1.2, c + r * 1.2, c + r * 1.2, c - r * 1.2);
      break;
    case 'brute':
      soldier(col, 0x3a2a20, { len: r * 1.3, w: 6 });
      g.fillStyle(0x3a2a20); g.fillEllipse(c - 2, c - r * 0.75, r * 0.9, r * 0.5); g.fillEllipse(c - 2, c + r * 0.75, r * 0.9, r * 0.5);
      break;
    case 'bike':
      g.fillStyle(0x1e1e1e); g.fillRoundedRect(c - r * 1.1, c - 3, r * 2.2, 6, 3);
      g.fillStyle(col); g.fillRoundedRect(c - r * 0.6, c - 5, r * 1.3, 10, 3);
      g.fillStyle(0x3a3a2a); g.fillCircle(c - 2, c, 5);
      break;
    case 'drone':
      g.lineStyle(3, 0x4a4e55); g.lineBetween(c - r, c - r, c + r, c + r); g.lineBetween(c - r, c + r, c + r, c - r);
      g.fillStyle(0x222222, 0.6); for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.fillCircle(c + dx * r, c + dy * r, 4);
      g.fillStyle(col); g.fillCircle(c, c, r * 0.5); g.fillStyle(0xff4d4d); g.fillCircle(c + 2, c, 1.5);
      break;
    case 'kamikaze':
      g.fillStyle(dark); g.fillTriangle(c + r * 1.3, c, c - r, c - r, c - r, c + r);
      g.fillStyle(col); g.fillTriangle(c + r, c, c - r * 0.7, c - r * 0.7, c - r * 0.7, c + r * 0.7);
      g.fillStyle(0xffd34d); g.fillCircle(c, c, 3);
      break;
    case 'apc':
      g.fillStyle(0x2a2b26); g.fillRect(c - r * 1.15, c - r * 0.95, r * 2.3, r * 0.4); g.fillRect(c - r * 1.15, c + r * 0.55, r * 2.3, r * 0.4);
      g.fillStyle(dark); g.fillRoundedRect(c - r, c - r * 0.6, r * 2.1, r * 1.2, 4);
      g.fillStyle(col); g.fillRoundedRect(c - r * 0.9, c - r * 0.5, r * 1.9, r, 3);
      g.fillStyle(light); g.fillRect(c + r * 0.5, c - r * 0.35, r * 0.35, r * 0.7);
      break;
    case 'carrier':
      g.fillStyle(0x2a2b26); g.fillRect(c - r * 1.1, c - r, r * 2.2, r * 0.35); g.fillRect(c - r * 1.1, c + r * 0.65, r * 2.2, r * 0.35);
      g.fillStyle(col); g.fillRoundedRect(c - r, c - r * 0.65, r * 2, r * 1.3, 4);
      g.fillStyle(0x9aa4b0); for (const dx of [-0.5, 0.3]) { g.fillCircle(c + dx * r, c - r * 0.25, 3.5); g.fillCircle(c + dx * r, c + r * 0.25, 3.5); }
      break;
    case 'walker':
      g.fillStyle(0x2a2b26);
      for (const [dx, dy] of [[-0.8, -1], [0.8, -1], [-0.8, 1], [0.8, 1]]) g.fillRect(c + dx * r - 4, c + dy * r * 0.85 - 4, 8, 8);
      g.fillStyle(dark); g.fillCircle(c, c, r * 0.8);
      g.fillStyle(col); g.fillCircle(c, c, r * 0.7);
      g.fillStyle(0x2b2e33); g.fillRect(c + r * 0.3, c - r * 0.45, r * 0.9, 5); g.fillRect(c + r * 0.3, c + r * 0.45 - 5, r * 0.9, 5);
      g.fillStyle(0xff4d4d); g.fillCircle(c + r * 0.4, c, 3);
      break;
    case 'warlord':
      g.fillStyle(0x2a2b26); g.fillRect(c - r * 1.1, c - r * 0.95, r * 2.2, r * 0.4); g.fillRect(c - r * 1.1, c + r * 0.55, r * 2.2, r * 0.4);
      g.fillStyle(dark); g.fillRoundedRect(c - r, c - r * 0.65, r * 2, r * 1.3, 6);
      g.fillStyle(col); g.fillRoundedRect(c - r * 0.9, c - r * 0.55, r * 1.8, r * 1.1, 5);
      g.fillStyle(0x2b2e33); g.fillRect(c, c - 4, r * 1.2, 3); g.fillRect(c, c + 1, r * 1.2, 3);
      g.fillStyle(0x3a2a2a); g.fillCircle(c - 2, c, r * 0.4); g.fillStyle(0xffd34d); g.fillCircle(c - 2, c, 3);
      break;
    case 'juggernaut':
      g.fillStyle(0x1e1f1b); g.fillRect(c - r * 1.15, c - r, r * 2.3, r * 0.45); g.fillRect(c - r * 1.15, c + r * 0.55, r * 2.3, r * 0.45);
      g.fillStyle(0x50544a); for (let i = -4; i <= 4; i++) { g.fillRect(c + i * r * 0.25 - 1, c - r, 2, r * 0.45); g.fillRect(c + i * r * 0.25 - 1, c + r * 0.55, 2, r * 0.45); }
      g.fillStyle(dark); g.fillRoundedRect(c - r, c - r * 0.6, r * 2, r * 1.2, 6);
      g.fillStyle(col); g.fillCircle(c - 2, c, r * 0.55);
      g.fillStyle(0x1a1a1a); g.fillRect(c, c - 4, r * 1.35, 8);
      g.fillStyle(0x7fe7ff); g.fillCircle(c - 2, c, 5); g.lineStyle(2, 0x7fe7ff, 0.6); g.strokeCircle(c - 2, c, r * 0.55);
      break;
  }
}

/** Chopper Pad helicopters: scout early, gunship on path A, sleek interceptor on path B. */
function drawHeli(g: G, look: HeadLook): void {
  const c = 32, gun = look === 'a3' || look === 'a4', fast = look === 'b3' || look === 'b4';
  const body = gun ? 0x4a5236 : fast ? 0x4e5a66 : 0x5a6a3a;
  // Tail boom and tail rotor
  g.fillStyle(0x2b2e33); g.fillRect(c - 28, c - 2, 22, 4);
  g.fillStyle(0x1a1a1a); g.fillRect(c - 30, c - 8, 3, 16);
  // Stub wings with rockets
  if (gun || look === '1') {
    g.fillStyle(0x3a3d33); g.fillRect(c - 4, c - 16, 8, 32);
    g.fillStyle(0xd8c59a); g.fillRect(c - 2, c - 17, 10, 4); g.fillRect(c - 2, c + 13, 10, 4);
    if (look === 'a4') { g.fillRect(c - 2, c - 12, 10, 3); g.fillRect(c - 2, c + 9, 10, 3); }
  }
  if (fast) { g.fillStyle(0x3a4652); g.fillTriangle(c - 6, c - 14, c + 4, c - 4, c - 6, c - 4); g.fillTriangle(c - 6, c + 14, c + 4, c + 4, c - 6, c + 4); }
  // Fuselage and canopy
  g.fillStyle(0x000000, 0.25); g.fillEllipse(c + 2, c + 1, 34, 18);
  g.fillStyle(body); g.fillEllipse(c + 1, c, 32, 16);
  g.fillStyle(0x9fd8ff, 0.9); g.fillEllipse(c + 10, c, 10, 9);
  g.fillStyle(0x1a1a1a); g.fillRect(c + 15, c - 1.5, 8, 3);
  if (look === 'b4' || look === 'a4') { g.lineStyle(2, look === 'a4' ? 0xff8a3d : 0x5ec8ff, 0.9); g.strokeEllipse(c + 1, c, 32, 16); }
}

/** Motor Pool vehicles: jeeps early, tanks on path A, AA jeeps and strike buggies on path B. */
function drawUnit(g: G, look: HeadLook): void {
  const c = 20, olive = 0x5a6a3a, dark = 0x2b2e33;
  const tracks = () => { g.fillStyle(0x1e1f1b); g.fillRect(c - 15, c - 12, 30, 6); g.fillRect(c - 15, c + 6, 30, 6); g.fillStyle(0x50544a); for (let i = -3; i <= 3; i++) { g.fillRect(c + i * 4 - 1, c - 12, 2, 6); g.fillRect(c + i * 4 - 1, c + 6, 2, 6); } };
  const wheels = () => { g.fillStyle(0x1a1a1a); for (const [dx, dy] of [[-8, -9], [8, -9], [-8, 9], [8, 9]]) g.fillRoundedRect(c + dx - 4, c + dy - 2.5, 8, 5, 2); };
  switch (look) {
    case 'a3': case 'a4': {
      const big = look === 'a4';
      tracks();
      g.fillStyle(big ? 0x4a5236 : olive); g.fillRoundedRect(c - 14, c - 8, 28, 16, 3);
      g.fillStyle(0x000000, 0.25); g.fillCircle(c, c + 1, big ? 8 : 7);
      g.fillStyle(big ? 0x6b7448 : 0x7a8a4a); g.fillCircle(c - 1, c, big ? 8 : 6.5);
      g.fillStyle(dark); g.fillRect(c + 4, c - (big ? 2.5 : 1.5), big ? 16 : 13, big ? 5 : 3);
      if (big) { g.fillStyle(0xff8a3d); g.fillRect(c - 12, c - 7, 4, 14); }
      break;
    }
    case 'b3': case 'b4': {
      wheels();
      g.fillStyle(0x6a6a4a); g.fillRoundedRect(c - 12, c - 7, 24, 14, 4);
      g.fillStyle(0x3a3a2a); g.fillRect(c - 6, c - 5, 8, 10);
      g.fillStyle(dark); g.fillRect(c, c - 4, 14, 2.5); g.fillRect(c, c + 1.5, 14, 2.5);
      g.fillStyle(0x5ec8ff); g.fillCircle(c - 2, c, 2.5);
      if (look === 'b4') { g.lineStyle(2, 0x5ec8ff, 0.9); g.strokeRoundedRect(c - 12, c - 7, 24, 14, 4); }
      break;
    }
    default: {
      wheels();
      g.fillStyle(olive); g.fillRoundedRect(c - 12, c - 7, 24, 14, 4);
      g.fillStyle(0x8a9a5a); g.fillRect(c + 4, c - 6, 6, 12);
      g.fillStyle(0x3a4a2a); g.fillCircle(c - 3, c, 4);
      g.fillStyle(dark); g.fillRect(c - 3, c - 1.5, look === '1' ? 14 : 11, 3);
      if (look === '1') { g.fillStyle(0x4a4e55); g.fillRect(c - 12, c - 7, 4, 14); }
    }
  }
}
