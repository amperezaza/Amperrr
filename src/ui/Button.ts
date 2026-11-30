import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { COLORS, text } from './theme';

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
    this.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      if (!this.pressed) return;
      this.pressed = false; this.redraw();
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
    const g = this.bg, w = this.w, h = this.h;
    const base = Phaser.Display.Color.ValueToColor(this.color);
    const fill = !this.enabled ? 0x2a2f42 : this.pressed ? base.clone().darken(15).color : this.hovered ? base.clone().lighten(12).color : this.color;
    g.clear();
    g.fillStyle(0x000000, 0.35); g.fillRoundedRect(-w / 2 + 2, -h / 2 + (this.pressed ? 2 : 4), w, h, 10);
    g.fillStyle(fill); g.fillRoundedRect(-w / 2, -h / 2 + (this.pressed ? 2 : 0), w, h, 10);
    g.fillStyle(0xffffff, this.enabled ? 0.1 : 0.03); g.fillRoundedRect(-w / 2 + 3, -h / 2 + 3 + (this.pressed ? 2 : 0), w - 6, h / 2 - 3, 8);
    g.lineStyle(2, this.active_ ? COLORS.accent : 0x000000, this.active_ ? 1 : 0.3);
    g.strokeRoundedRect(-w / 2, -h / 2 + (this.pressed ? 2 : 0), w, h, 10);
    this.label.setAlpha(this.enabled ? 1 : 0.45);
    this.icon?.setAlpha(this.enabled ? 1 : 0.45);
    const dy = this.pressed ? 2 : 0;
    this.label.y = dy;
    if (this.icon) this.icon.y = dy;
  }
}
