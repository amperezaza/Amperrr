import type { World } from '../sim/World';
import Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { sfx } from '../audio/Sfx';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/game';
import { saveSettings, settings } from '../core/storage';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

/** Overlay used from both the main menu and the pause menu. */
export class SettingsScene extends Phaser.Scene {
  private from = 'Menu';
  constructor() { super('Settings'); }
  init(data: { from: string }): void { this.from = data.from ?? 'Menu'; }

  create(): void {
    fitMenu(this, { center: true, top: 96, bottom: 628, fit: true });
    const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    // Wider than the design so it also covers the sides of a wide phone screen.
    this.add.rectangle(-400, 0, GAME_WIDTH + 800, GAME_HEIGHT, 0x05070d, 0.7).setOrigin(0).setInteractive();
    panel(this, cx - 230, cy - 260, 460, 520);
    text(this, cx, cy - 220, 'Settings', 34, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5);

    this.volumeRow(cy - 170, 'Sound effects', () => settings.sfx, (v) => { settings.sfx = v; sfx.play('click'); });
    this.volumeRow(cy - 120, 'Music', () => settings.music, (v) => { settings.music = v; });
    this.toggleRow(cy - 70, 'Screen shake', () => settings.shake, (v) => { settings.shake = v; });
    this.toggleRow(cy - 20, 'Show build grid', () => settings.showGrid, (v) => { settings.showGrid = v; });
    this.toggleRow(cy + 30, 'Wave timer', () => settings.autoWaves, (v) => { settings.autoWaves = v; const w = this.wantWorld(); if (w && !w.remote) w.autoWaves = v; });
    this.toggleRow(cy + 80, 'Low graphics', () => settings.lowGfx, (v) => { settings.lowGfx = v; const g = this.gameScene(); if (g) { g.set3D(false); g.set3D(true); } });

    const fs = new Button(this, cx, cy + 145, this.scale.isFullscreen ? 'Exit Fullscreen' : 'Fullscreen', () => {
      if (this.scale.isFullscreen) this.scale.stopFullscreen(); else this.scale.startFullscreen();
      this.time.delayedCall(200, () => fs.setLabel(this.scale.isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'));
    }, { width: 300, height: 46 });
    new Button(this, cx, cy + 207, 'Done', () => this.close(), { width: 300, height: 50, color: 0xc7902a });
    this.input.keyboard!.on('keydown-ESC', () => this.close());
  }

  private volumeRow(y: number, label: string, get: () => number, set: (v: number) => void): void {
    const x = GAME_WIDTH / 2 - 200;
    text(this, x, y, label, 19, COLORS.text).setOrigin(0, 0.5);
    const bar = this.add.graphics();
    const draw = () => {
      bar.clear();
      for (let i = 0; i < 10; i++) {
        bar.fillStyle(i < Math.round(get() * 10) ? 0xffc94a : 0x3a4466);
        bar.fillRoundedRect(x + 220 + i * 11, y - 10, 8, 20, 2);
      }
    };
    const step = (d: number) => { set(Math.round(Phaser.Math.Clamp(get() + d, 0, 1) * 10) / 10); sfx.applyVolumes(); saveSettings(); draw(); };
    new Button(this, x + 196, y, '-', () => step(-0.1), { width: 36, height: 36, fontSize: 20, sound: false });
    new Button(this, x + 362, y, '+', () => step(0.1), { width: 36, height: 36, fontSize: 20, sound: false });
    draw();
  }

  private toggleRow(y: number, label: string, get: () => boolean, set: (v: boolean) => void): void {
    const x = GAME_WIDTH / 2 - 200;
    text(this, x, y, label, 19, COLORS.text).setOrigin(0, 0.5);
    const b: Button = new Button(this, x + 330, y, get() ? 'On' : 'Off', () => {
      set(!get()); saveSettings();
      b.setLabel(get() ? 'On' : 'Off').setColor(get() ? 0x3c7a4a : 0x3d4a78);
    }, { width: 100, height: 40, fontSize: 17, color: get() ? 0x3c7a4a : 0x3d4a78 });
  }

  /** The running match's world, if Settings was opened from a game. */
  /** The running battle, if Settings was opened from one. */
  private gameScene(): GameScene | null {
    const g = this.scene.get('Game') as GameScene | null;
    return g && (this.scene.isActive('Game') || this.scene.isPaused('Game')) ? g : null;
  }

  private wantWorld(): World | null {
    const g = this.scene.get('Game') as unknown as { session?: { world: World } } | null;
    return g && this.scene.isActive('Game') || this.scene.isPaused('Game') ? g?.session?.world ?? null : null;
  }

  private close(): void {
    this.scene.stop();
    this.scene.resume(this.from);
  }
}
