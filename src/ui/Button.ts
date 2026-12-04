import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { COLORS, text } from './theme';
import { wasDrag } from './phone';

export interface ButtonOptions {
  width?: number;
  height?: number;
  fontSize?: number;
  color?: number;
  textColor?: string;
  icon?: string;
  iconScale?: number;
  sound?: boolean;
}

/** Rounded, touch-friendly button with hover, press and disabled states. */
export class Button extends Phaser.GameObjects.Container {
  readonly bg: Phaser.GameObjects.Graphics;
  readonly label: Phaser.GameObjects.Text;
  icon?: Phaser.GameObjects.Image;
  private enabled = true;
  private hovered = false;
  private pressed = false;
  private active_ = false;
  private color: number;
  readonly w: number;
  readonly h: number;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, private onClick: () => void, opts: ButtonOptions = {}) {
    super(scene, x, y);
    this.w = opts.width ?? 220;
    this.h = opts.height ?? 52;
    this.color = opts.color ?? 0x3d4a78;
    this.bg = scene.add.graphics();
    this.label = text(scene, 0, 0, label, opts.fontSize ?? 20, opts.textColor ?? COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5);
    this.add([this.bg, this.label]);
    if (opts.icon) {
      this.icon = scene.add.image(0, 0, opts.icon).setScale(opts.iconScale ?? 1);
      this.add(this.icon);
      this.layoutIcon();
    }
    this.setSize(this.w, this.h);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => { this.hovered = true; this.redraw(); });
    this.on('pointerout', () => { this.hovered = false; this.pressed = false; this.redraw(); });
    this.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      this.pressed = true; this.redraw();
    });
    this.on('pointerup', (ptr: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      if (!this.pressed) return;
      this.pressed = false; this.redraw();
      if (wasDrag(this.scene, ptr)) return; // the finger scrolled the menu
      if (!this.enabled) { sfx.play('error'); return; }
      if (opts.sound !== false) sfx.play('click');
      this.onClick();
    });
    this.redraw();
    scene.add.existing(this);
  }

  private layoutIcon(): void {
    if (!this.icon) return;
    if (this.label.text) {
      const total = this.icon.displayWidth + 8 + this.label.width;
      this.icon.x = -total / 2 + this.icon.displayWidth / 2;
      this.label.x = this.icon.x + this.icon.displayWidth / 2 + 8 + this.label.width / 2;
    } else this.icon.x = 0;
  }

  setLabel(s: string): this {
    if (this.label.text !== s) { this.label.setText(s); this.layoutIcon(); }
    return this;
  }
  setEnabled(v: boolean): this { if (v !== this.enabled) { this.enabled = v; this.redraw(); } return this; }
  setColor(c: number): this { if (c !== this.color) { this.color = c; this.redraw(); } return this; }
  /** Highlighted / toggled-on state. */
  setActiveState(v: boolean): this { if (v !== this.active_) { this.active_ = v; this.redraw(); } return this; }
  setHandler(fn: () => void): this { this.onClick = fn; return this; }

  private redraw(): void {
    // Flat, pressable look: a darker lip under the face that the face sinks into when pressed.
    const g = this.bg, w = this.w, h = this.h, r = Math.min(12, h / 3);
    const base = Phaser.Display.Color.ValueToColor(this.enabled ? this.color : 0x2a2f42);
    const face = this.pressed ? base.clone().darken(6).color : this.hovered ? base.clone().lighten(8).color : base.color;
    const lip = base.clone().darken(22).color;
    const sink = this.pressed ? 3 : 0, lipH = 4;
    g.clear();
    g.fillStyle(0x000000, 0.28); g.fillRoundedRect(-w / 2, -h / 2 + lipH + 2, w, h, r);
    g.fillStyle(lip); g.fillRoundedRect(-w / 2, -h / 2 + lipH, w, h, r);
    g.fillStyle(face); g.fillRoundedRect(-w / 2, -h / 2 + sink, w, h, r);
    g.lineStyle(1, 0xffffff, this.enabled ? 0.14 : 0.05); g.strokeRoundedRect(-w / 2 + 1, -h / 2 + sink + 1, w - 2, h - 2, r - 1);
    if (this.active_) { g.lineStyle(2, COLORS.accent, 1); g.strokeRoundedRect(-w / 2 - 1, -h / 2 + sink - 1, w + 2, h + 2, r + 1); }
    this.label.setAlpha(this.enabled ? 1 : 0.45);
    this.icon?.setAlpha(this.enabled ? 1 : 0.45);
    const dy = this.pressed ? 3 : 0;
    this.label.y = dy;
    if (this.icon) this.icon.y = dy;
  }
}
