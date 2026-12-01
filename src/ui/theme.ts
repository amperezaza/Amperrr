import Phaser from 'phaser';

export const FONT = '"Trebuchet MS", "Segoe UI", Roboto, Arial, sans-serif';
export const COLORS = {
  bg: 0x141826,
  panel: 0x1d2335,
  panelLight: 0x283049,
  border: 0x3a4466,
  text: '#eef1ff',
  muted: '#9aa3c7',
  gold: '#ffd34d',
  good: '#7ee08a',
  bad: '#ff6b7f',
  accent: 0xffc94a,
};

export function text(
  scene: Phaser.Scene, x: number, y: number, str: string, size = 18, color: string = COLORS.text,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, ...extra });
  t.setResolution(Math.min(2, window.devicePixelRatio || 1) * 1.5);
  return t;
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill = COLORS.panel, alpha = 1): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.3 * alpha); g.fillRoundedRect(x, y + 4, w, h, 14);
  g.fillStyle(fill, alpha); g.fillRoundedRect(x, y, w, h, 14);
  g.fillStyle(0xffffff, 0.035 * alpha); g.fillRoundedRect(x, y, w, Math.min(48, h / 2), { tl: 14, tr: 14, bl: 0, br: 0 });
  g.lineStyle(1, COLORS.border, alpha); g.strokeRoundedRect(x, y, w, h, 14);
  return g;
}
