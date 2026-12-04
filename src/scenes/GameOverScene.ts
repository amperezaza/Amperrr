import { sfx } from '../audio/Sfx';
import Phaser from 'phaser';
import { DIFFICULTIES, GAME_HEIGHT, GAME_WIDTH, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { recordResult, starsFor } from '../core/storage';
import { meta, recordMatch } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

interface Result { won: boolean; mapId: string; difficulty: DifficultyId; wave: number; total: number; lives: number; startLives: number; earned: number; kills: number; towersLost: number; online?: boolean;
  killsBy?: Record<string, number>; builtBy?: Record<string, number>; damageBy?: Record<string, number> }

export class GameOverScene extends Phaser.Scene {
  private r!: Result;
  constructor() { super('GameOver'); }
  init(data: Result): void { this.r = data; }

  create(): void {
    fitMenu(this, { center: true, top: 72, bottom: 700, fit: true });
    sfx.setMusic('menu');
    const r = this.r, cx = GAME_WIDTH / 2, cy = GAME_HEIGHT / 2;
    const endless = !!DIFFICULTIES[r.difficulty].endless;
    // Endless has no win: stars for reaching waves 30, 40 and 50.
    const stars = endless ? (r.wave >= 50 ? 3 : r.wave >= 40 ? 2 : r.wave >= 30 ? 1 : 0) : starsFor(r.won, r.lives, r.startLives);
    if (!r.online) recordResult(r.mapId, r.difficulty, r.won, r.wave, stars);
    const rw = recordMatch({ difficulty: r.difficulty, won: r.won, waves: r.wave, stars, online: !!r.online, kills: r.kills, killsBy: r.killsBy ?? {}, builtBy: r.builtBy ?? {}, damageBy: r.damageBy ?? {} });

    // Wider than the design so it also covers the sides of a wide phone screen.
    this.add.rectangle(-400, 0, GAME_WIDTH + 800, GAME_HEIGHT, 0x05070d, 0.72).setOrigin(0).setInteractive();
    panel(this, cx - 260, cy - 280, 520, 616);
    const title = text(this, cx, cy - 175, endless ? `Endless: wave ${r.wave}` : r.won ? 'Mission Complete' : 'Base Overrun', 46, r.won || endless ? COLORS.gold : COLORS.bad, { fontStyle: 'bold' }).setOrigin(0.5);
    title.setScale(0.6);
    this.tweens.add({ targets: title, scale: 1, duration: 400, ease: 'Back.Out' });

    for (let i = 0; i < 3; i++) {
      const s = this.add.image(cx - 60 + i * 60, cy - 105, i < stars ? 'star' : 'star-empty').setScale(0);
      this.tweens.add({ targets: s, scale: 1.1, duration: 300, delay: 300 + i * 180, ease: 'Back.Out' });
    }
    const lines = [
      endless ? `Waves survived   ${r.wave}` : `Waves survived   ${r.wave} / ${r.total}`,
      `Lives left           ${r.lives}`,
      `Enemies defeated  ${r.kills}`,
      `Towers lost         ${r.towersLost}`,
      `Cash earned        $${r.earned}`,
      `Difficulty           ${DIFFICULTIES[r.difficulty].name}`,
    ];
    text(this, cx, cy - 74, lines.join('\n'), 16, COLORS.text, { lineSpacing: 3 }).setOrigin(0.5, 0);
    const reward = [
      `+${rw.coins + rw.rankCoins} coins  •  +${rw.xp} XP  •  ${meta.coins} coins total`,
      rw.gems > 0 ? `+${rw.gems} GEMS  •  ${meta.gems} gems total` : '',
      rw.rankAfter > rw.rankBefore ? `RANK UP! Now rank ${rw.rankAfter} (+${rw.rankCoins} coins)` : '',
      ...rw.questsDone.map((q) => `Quest complete: +${q.reward} coins`),
    ].filter(Boolean).slice(0, 4);
    const rewardText = text(this, cx, cy + 84, reward.join('\n'), 15, COLORS.gold, { fontStyle: 'bold', align: 'center', lineSpacing: 2 }).setOrigin(0.5, 0).setAlpha(0);
    this.tweens.add({ targets: rewardText, alpha: 1, duration: 400, delay: 900 });

    const idx = MAPS.findIndex((m) => m.id === r.mapId);
    const next = MAPS[idx + 1];
    let y = cy + 178;
    if (r.online) { new Button(this, cx, y + 30, 'Main Menu', () => this.go('Menu'), { width: 300, color: 0xc7902a, icon: 'icon-home', iconScale: 0.7 }); return; }
    if (r.won && next) { new Button(this, cx, y, `Next: ${next.name}`, () => this.go('Game', { mapId: next.id, difficulty: r.difficulty }), { width: 300, color: 0xc7902a, icon: 'icon-play', iconScale: 0.7 }); y += 60; }
    new Button(this, cx, y, r.won ? 'Play Again' : 'Try Again', () => this.go('Game', { mapId: r.mapId, difficulty: r.difficulty }), { width: 300, color: r.won && next ? 0x3d4a78 : 0xc7902a, icon: 'icon-restart', iconScale: 0.7 });
    new Button(this, cx, y + 60, 'Main Menu', () => this.go('Menu'), { width: 300, icon: 'icon-home', iconScale: 0.7 });
  }

  private go(key: string, data?: object): void {
    this.scene.stop('UI');
    this.scene.stop('Game');
    this.scene.stop();
    this.scene.start(key, data);
  }
}
