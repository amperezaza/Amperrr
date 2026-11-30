import Phaser from 'phaser';
import { DIFFICULTIES, GAME_HEIGHT, GAME_WIDTH, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { recordResult, starsFor } from '../core/storage';
import { addCoins, coinsFor, meta } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

interface Result { won: boolean; mapId: string; difficulty: DifficultyId; wave: number; total: number; lives: number; startLives: number; earned: number; kills: number; towersLost: number; online?: boolean }

export class GameOverScene extends Phaser.Scene {
  private r!: Result;
  constructor() { super('GameOver'); }
  init(data: Result): void { this.r = data; }

  create(): void {
    const r = this.r, cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    const stars = starsFor(r.won, r.lives, r.startLives);
    if (!r.online) recordResult(r.mapId, r.difficulty, r.won, r.wave, stars);
    const coins = coinsFor(r.difficulty, r.wave, r.won, stars, !!r.online);
    addCoins(coins);

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070d, 0.72).setOrigin(0).setInteractive();
    panel(this, cx - 260, cy - 270, 520, 584);
    const title = text(this, cx, cy - 175, r.won ? 'Mission Complete' : 'Base Overrun', 46, r.won ? COLORS.gold : COLORS.bad, { fontStyle: 'bold' }).setOrigin(0.5);
    title.setScale(0.6);
    this.tweens.add({ targets: title, scale: 1, duration: 400, ease: 'Back.Out' });

    for (let i = 0; i < 3; i++) {
      const s = this.add.image(cx - 60 + i * 60, cy - 105, i < stars ? 'star' : 'star-empty').setScale(0);
      this.tweens.add({ targets: s, scale: 1.1, duration: 300, delay: 300 + i * 180, ease: 'Back.Out' });
    }
    const lines = [
      `Waves survived   ${r.wave} / ${r.total}`,
      `Lives left           ${r.lives}`,
      `Enemies defeated  ${r.kills}`,
      `Towers lost         ${r.towersLost}`,
      `Cash earned        $${r.earned}`,
      `Difficulty           ${DIFFICULTIES[r.difficulty].name}`,
    ];
    text(this, cx, cy - 72, lines.join('\n'), 18, COLORS.text, { lineSpacing: 5 }).setOrigin(0.5, 0);
    const coinText = text(this, cx, cy + 118, `+${coins} coins  •  ${meta.coins} total (spend them in the Armory)`, 16, COLORS.gold, { fontStyle: 'bold' }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: coinText, alpha: 1, duration: 400, delay: 900 });

    const idx = MAPS.findIndex((m) => m.id === r.mapId);
    const next = MAPS[idx + 1];
    let y = cy + 162;
    if (r.online) { new Button(this, cx, y + 30, 'Main Menu', () => this.go('Menu'), { width: 300, color: 0xc7902a }); return; }
    if (r.won && next) { new Button(this, cx, y, `Next: ${next.name}`, () => this.go('Game', { mapId: next.id, difficulty: r.difficulty }), { width: 300, color: 0xc7902a }); y += 60; }
    new Button(this, cx, y, r.won ? 'Play Again' : 'Try Again', () => this.go('Game', { mapId: r.mapId, difficulty: r.difficulty }), { width: 300, color: r.won && next ? 0x3d4a78 : 0xc7902a });
    new Button(this, cx, y + 60, 'Main Menu', () => this.go('Menu'), { width: 300 });
  }

  private go(key: string, data?: object): void {
    this.scene.stop('UI');
    this.scene.stop('Game');
    this.scene.stop();
    this.scene.start(key, data);
  }
}
