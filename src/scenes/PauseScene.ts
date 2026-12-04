import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/game';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

export class PauseScene extends Phaser.Scene {
  private mapId = '';
  private difficulty = 'regular';
  private online = false;
  constructor() { super('Pause'); }
  init(data: { mapId: string; difficulty: string; online?: boolean }): void { this.mapId = data.mapId; this.difficulty = data.difficulty; this.online = !!data.online; }

  create(): void {
    fitMenu(this, { center: true, top: 150, bottom: 570 });
    const cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    // Wider than the design so it also covers the sides of a wide phone screen.
    this.add.rectangle(-400, 0, GAME_WIDTH + 800, GAME_HEIGHT, 0x05070d, 0.65).setOrigin(0).setInteractive();
    panel(this, cx - 170, cy - 190, 340, 380);
    text(this, cx, cy - 150, this.online ? 'Menu' : 'Paused', 38, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5);
    if (this.online) text(this, cx, cy - 116, 'Online co-op keeps running while this is open.', 14, COLORS.muted).setOrigin(0.5);
    new Button(this, cx, cy - 70, 'Resume', () => this.resume(), { width: 260, color: 0xc7902a, icon: 'icon-play', iconScale: 0.7 });
    new Button(this, cx, cy - 6, 'Settings', () => { this.scene.pause(); this.scene.launch('Settings', { from: 'Pause' }); }, { width: 260, icon: 'icon-gear', iconScale: 0.7 });
    if (!this.online) new Button(this, cx, cy + 58, 'Restart', () => this.restart(), { width: 260, icon: 'icon-restart', iconScale: 0.7 });
    new Button(this, cx, cy + 122, this.online ? 'Leave Game' : 'Main Menu', () => this.toMenu(), { width: 260, color: 0x7a3c46, icon: 'icon-home', iconScale: 0.7 });
    const kb = this.input.keyboard!;
    kb.on('keydown-ESC', () => this.resume());
    kb.on('keydown-P', () => this.resume());
  }

  private resume(): void {
    this.scene.stop();
    this.scene.resume('UI');
    this.scene.resume('Game');
  }
  private restart(): void {
    this.scene.stop('UI');
    this.scene.stop();
    this.scene.start('Game', { mapId: this.mapId, difficulty: this.difficulty });
  }
  private toMenu(): void {
    this.scene.stop('UI');
    this.scene.stop('Game');
    this.scene.start('Menu');
  }
}
