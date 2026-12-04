import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/game';
import { CANVAS_WIDTH, MENU_ZOOM, PHONE } from '../config/screen';

interface Drag { down: number; scx: number; scy: number; moved: boolean }
const drags = new WeakMap<Phaser.Scene, Drag>();

/** True while (and right after) the current touch is a scroll drag, so buttons under the finger don't fire. */
export function wasDrag(scene: Phaser.Scene, p: Phaser.Input.Pointer): boolean {
  const st = drags.get(scene);
  return !!st && st.moved && st.down === p.downTime;
}

/** Edges of the part of the 1280 x 720 design a menu camera shows (the full design except on phones). */
export function viewLeft(): number { return PHONE ? Math.max(0, GAME_WIDTH / 2 - CANVAS_WIDTH / MENU_ZOOM / 2) : 0; }
export function viewRight(): number { return GAME_WIDTH - viewLeft(); }

/**
 * Lays a menu or overlay scene (designed for 1280 x 720) onto the canvas. Normally that is a no-op.
 * On phones the camera zooms in, and a drag (or the mouse wheel) scrolls to the parts that don't fit.
 * `top`/`bottom` limit the scroll range to the area that actually has content.
 */
export function fitMenu(scene: Phaser.Scene, opts: { center?: boolean; top?: number; bottom?: number; fit?: boolean } = {}): void {
  const cam = scene.cameras.main;
  if (!PHONE) { if (CANVAS_WIDTH !== GAME_WIDTH) cam.setScroll(-(CANVAS_WIDTH - GAME_WIDTH) / 2, 0); return; }
  const top = opts.top ?? 0, bottom = opts.bottom ?? GAME_HEIGHT;
  // `fit`: zoom less if needed so the whole range shows without scrolling (dialogs with buttons at the bottom).
  const z = opts.fit ? Math.max(1, Math.min(MENU_ZOOM, GAME_HEIGHT / (bottom - top + 16))) : MENU_ZOOM;
  cam.setZoom(z);
  cam.setBounds(0, top, GAME_WIDTH, Math.max(GAME_HEIGHT / z, bottom - top));
  cam.centerOn(GAME_WIDTH / 2, opts.center ? (top + bottom) / 2 : 0);
  const st: Drag = { down: -1, scx: 0, scy: 0, moved: false };
  drags.set(scene, st);
  // Buttons stop the scene's pointerdown event, so a new touch is spotted by its down time instead.
  scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (!p.isDown) return;
    if (st.down !== p.downTime) Object.assign(st, { down: p.downTime, scx: cam.scrollX, scy: cam.scrollY, moved: false });
    const dx = p.x - p.downX, dy = p.y - p.downY;
    if (!st.moved && Math.hypot(dx, dy) < 14) return;
    st.moved = true;
    cam.setScroll(st.scx - dx / z, st.scy - dy / z);
  });
  scene.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => { cam.scrollY += dy / z; });
}

/** Width the in-game side panel is laid out for on phones (it is then zoomed to fill the spare screen width). */
export const PANEL_PHONE_W = 400;
