/**
 * Phone layout. The game is designed for a 1280 x 720 screen and scaled to fit. On a phone held
 * sideways that is about half size, so text and buttons end up tiny. On phones the canvas is widened
 * to the screen's shape (no black bars), the in-game panel uses the extra width and is drawn larger
 * with a wide, short layout, and the menus are zoomed in (drag to scroll when they don't fit).
 *
 * Decided once at start-up from the screen's shape, so turning the phone doesn't change it.
 * `?ui=phone` / `?ui=desktop` in the address forces one layout (handy for testing on a computer).
 */
export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 720;

function detect(): { phone: boolean; aspect: number } {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { phone: false, aspect: 16 / 9 };
  let force: string | null = null;
  try { force = new URLSearchParams(window.location.search).get('ui'); } catch { /* no URL */ }
  const sw = window.screen?.width || window.innerWidth, sh = window.screen?.height || window.innerHeight;
  const short = Math.min(sw, sh), long = Math.max(sw, sh);
  const iw = window.innerWidth, ih = window.innerHeight;
  // The visible area's shape when held sideways (Safari's bars make it wider than the screen itself).
  const aspect = Math.max(long / Math.max(1, short), iw > ih ? iw / Math.max(1, ih) : 0);
  let coarse = false;
  try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch { /* old browser */ }
  const touch = coarse || (navigator.maxTouchPoints ?? 0) > 0;
  const phone = force === 'phone' ? true : force === 'desktop' ? false : touch && short <= 500;
  return { phone, aspect };
}

const d = detect();
/** True when the phone layout is on. */
export const PHONE = d.phone;
/** Width of the Phaser canvas: 1280 normally, wider on wide phones so the whole screen is used. */
export const CANVAS_WIDTH = PHONE ? Math.round(Math.min(1600, Math.max(DESIGN_WIDTH, DESIGN_HEIGHT * d.aspect)) / 2) * 2 : DESIGN_WIDTH;
/**
 * Menu zoom on phones: the menus keep their 1280 x 720 design and the camera shows about 1180 x 540
 * of it (bigger text and buttons), scrolling for the rest.
 */
export const MENU_ZOOM = PHONE ? Math.max(1.25, CANVAS_WIDTH / 1180) : 1;
