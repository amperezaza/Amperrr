import Phaser from 'phaser';
import { COLS, GAME_HEIGHT, MAP_WIDTH, ROWS, TILE } from '../config/game';
import type { MapDef } from '../config/maps';
import { createRng } from '../sim/rng';
import type { World } from '../sim/World';

const PROPS: Record<MapDef['theme'], string[]> = { desert: ['crate', 'barrels', 'wreck'], urban: ['wreck', 'crate', 'barrels'], snow: ['rock', 'pine', 'crate'] };

/** Bakes the static battlefield into a single RenderTexture (one draw call per frame). */
export function drawMap(scene: Phaser.Scene, map: MapDef, world: World): { base: Phaser.GameObjects.Image; gate: Phaser.GameObjects.Image; ground: Phaser.GameObjects.RenderTexture; props: Phaser.GameObjects.Image[] } {
  const rng = createRng(map.seed);
  const pal = map.palette;
  const g = scene.make.graphics({}, false);

  g.fillStyle(pal.ground); g.fillRect(0, 0, MAP_WIDTH, GAME_HEIGHT);
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    if ((c + r) % 2 === 0) { g.fillStyle(pal.groundAlt, 0.7); g.fillRect(c * TILE, r * TILE, TILE, TILE); }
  }
  // Ground texture: pebbles, scrub, cracks or snow drifts depending on theme
  for (let i = 0; i < 320; i++) {
    const x = rng() * MAP_WIDTH, y = rng() * GAME_HEIGHT;
    if (world.path.tiles.has(`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`)) continue;
    const k = rng();
    if (map.theme === 'urban') {
      if (k < 0.5) { g.lineStyle(1, pal.deco, 0.7); g.lineBetween(x, y, x + (rng() - 0.5) * 24, y + (rng() - 0.5) * 24); }
      else { g.fillStyle(pal.deco, 0.6); g.fillRect(x, y, 3, 3); }
    } else if (map.theme === 'snow') {
      g.fillStyle(k < 0.7 ? 0xffffff : pal.deco, 0.7); g.fillEllipse(x, y, 10 + rng() * 14, 4 + rng() * 4);
    } else {
      if (k < 0.6) { g.fillStyle(pal.deco, 0.6); g.fillCircle(x, y, 1.5 + rng() * 2); }
      else { g.fillStyle(0x7a8a4a, 0.7); g.fillTriangle(x, y, x + 2, y - 6, x + 4, y); g.fillTriangle(x + 3, y, x + 6, y - 5, x + 7, y); }
    }
  }
  // Faint grid so tiles are readable
  g.lineStyle(1, 0x000000, 0.05);
  for (let c = 1; c < COLS; c++) g.lineBetween(c * TILE, 0, c * TILE, GAME_HEIGHT);
  for (let r = 1; r < ROWS; r++) g.lineBetween(0, r * TILE, MAP_WIDTH, r * TILE);

  // Road: kerb, asphalt, dashed centre line
  const pts = world.path.points;
  const stroke = (w: number, color: number, alpha = 1) => {
    g.lineStyle(w, color, alpha);
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.strokePath();
    g.fillStyle(color, alpha);
    for (const p of pts) g.fillRect(p.x - w / 2, p.y - w / 2, w, w);
  };
  stroke(TILE * 0.92, pal.roadEdge);
  stroke(TILE * 0.78, pal.road);
  const o = { x: 0, y: 0 };
  for (let d = 10; d < world.path.length - 10; d += 26) {
    world.path.sample(d, o);
    const o2 = { x: 0, y: 0 };
    world.path.sample(d + 12, o2);
    g.lineStyle(3, pal.line, 0.55); g.lineBetween(o.x, o.y, o2.x, o2.y);
  }
  for (let i = 0; i < 60; i++) {
    world.path.sample(rng() * world.path.length, o);
    g.fillStyle(0x000000, 0.18); g.fillCircle(o.x + (rng() - 0.5) * 34, o.y + (rng() - 0.5) * 34, 1 + rng() * 2.5);
  }

  const rt = scene.add.renderTexture(0, 0, MAP_WIDTH, GAME_HEIGHT).setOrigin(0).setDepth(0);
  rt.draw(g);
  g.destroy();

  const props = PROPS[map.theme];
  const propImgs = map.blocked.map(([c, r], i) => scene.add.image((c + 0.5) * TILE, (r + 0.5) * TILE, props[i % props.length]).setDepth(2 + r * 0.01));
  const start = pts[0];
  const gate = scene.add.image(Phaser.Math.Clamp(start.x, 24, MAP_WIDTH - 24), Phaser.Math.Clamp(start.y, 24, GAME_HEIGHT - 24), 'gate')
    .setDepth(1).setAlpha(0.85).setRotation(Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x));
  const end = world.path.end;
  const base = scene.add.image(end.x, end.y - 6, 'bunker').setDepth(3);
  return { base, gate, ground: rt, props: propImgs };
}
