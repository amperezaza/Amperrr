import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { ENEMIES } from '../config/enemies';
import { DIFFICULTIES, DIFFICULTY_ORDER, GAME_HEIGHT, GAME_WIDTH, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { getProgress, saveSettings, settings } from '../core/storage';
import { loadout, meta, modeOpen, openDifficulty, rankInfo, refreshQuests, VETERAN_RANK } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

/** Title screen with map select and a short how-to-play page. */
export class MenuScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  private drifters: { img: Phaser.GameObjects.Image; vx: number; vy: number }[] = [];

  constructor() { super('Menu'); }

  create(): void {
    sfx.setMusic('menu');
    this.cameras.main.setBackgroundColor('#0f1322');
    this.drifters = [];
    const ids = Object.keys(ENEMIES).filter((k) => !ENEMIES[k as keyof typeof ENEMIES].boss && !ENEMIES[k as keyof typeof ENEMIES].miniBoss);
    for (let i = 0; i < 14; i++) {
      const img = this.add.image(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, `enemy-${ids[i % ids.length]}`).setAlpha(0.25);
      img.setRotation(0);
      this.drifters.push({ img, vx: 15 + Math.random() * 25, vy: (Math.random() - 0.5) * 10 });
    }
    this.add.image(GAME_WIDTH / 2, 160, 'glow').setScale(5).setTint(0xb5652b).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
    const bunker = this.add.image(GAME_WIDTH / 2, 92, 'bunker').setScale(1.1);
    this.tweens.add({ targets: bunker, scale: 1.14, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    text(this, GAME_WIDTH / 2, 186, 'IRONLINE', 84, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 8 }).setOrigin(0.5);
    text(this, GAME_WIDTH / 2, 246, 'TOWER DEFENSE  \u2022  Hold the line. Protect the base.', 20, COLORS.muted).setOrigin(0.5);

    this.input.once('pointerdown', () => sfx.unlock());
    this.showMain();
  }

  private clear(): void { this.page?.destroy(); this.page = this.add.container(0, 0); }

  private showMain(): void {
    this.clear();
    const cx = GAME_WIDTH / 2;
    this.page.add([
      new Button(this, cx, 350, 'Play', () => this.showMaps(), { width: 490, height: 62, fontSize: 28, color: 0xb5652b }),
      new Button(this, cx - 125, 422, 'Online Co-op', () => this.scene.start('Coop'), { width: 240, height: 52, color: 0x2f5f7f }),
      new Button(this, cx + 125, 422, 'Loadout', () => this.scene.start('Loadout'), { width: 240, height: 52, color: 0x3c7a4a }),
      new Button(this, cx - 125, 482, 'Armory', () => this.scene.start('Armory'), { width: 240, height: 52, color: 0x7a5a2a }),
      new Button(this, cx + 125, 482, 'HQ: Rank & Quests', () => this.scene.start('HQ'), { width: 240, height: 52, fontSize: 18, color: 0x5a3b7a }),
      new Button(this, cx - 125, 542, 'How to Play', () => this.showHelp(), { width: 240, height: 52 }),
      new Button(this, cx + 125, 542, 'Settings', () => { this.scene.pause(); this.scene.launch('Settings', { from: 'Menu' }); }, { width: 240, height: 52 }),
      new Button(this, cx, 602, 'Stats & Save Backup', () => this.scene.start('Stats'), { width: 490, height: 46, fontSize: 18, color: 0x34405f }),
    ]);
    const info = rankInfo(meta.xp), quests = refreshQuests(), open = quests.filter((q) => !q.done).length;
    this.page.add(text(this, 24, 18, `Rank ${info.rank}`, 22, COLORS.text, { fontStyle: 'bold' }));
    const bar = this.add.graphics();
    bar.fillStyle(0x000000, 0.5); bar.fillRoundedRect(24, 50, 200, 10, 4);
    bar.fillStyle(0xffd34d); bar.fillRoundedRect(24, 50, Math.max(6, 200 * (info.need ? info.into / info.need : 1)), 10, 4);
    this.page.add(bar);
    this.page.add(text(this, 24, 64, info.need ? `${info.into}/${info.need} XP` : 'Top rank', 12, COLORS.muted));
    this.page.add(text(this, GAME_WIDTH - 24, 18, `${meta.coins} coins`, 22, COLORS.gold, { fontStyle: 'bold' }).setOrigin(1, 0));
    this.page.add(text(this, GAME_WIDTH - 24, 48, open ? `${open} daily quest${open > 1 ? 's' : ''} open` : 'Daily quests done', 13, open ? '#5ec8ff' : COLORS.good).setOrigin(1, 0));
    this.page.add(text(this, cx, GAME_HEIGHT - 28, 'Keys: 1-6 loadout towers • Space wave • F speed • Q/E upgrade path A/B • T target • R ability • Del sell • Esc pause', 14, '#5d6788').setOrigin(0.5));
  }

  private showMaps(): void {
    this.clear();
    const diffY = 318;
    this.page.add(text(this, GAME_WIDTH / 2, diffY - 34, 'Difficulty', 16, COLORS.muted).setOrigin(0.5));
    const diffBtns = DIFFICULTY_ORDER.map((id, i) => {
      const open = modeOpen(id);
      const b = new Button(this, GAME_WIDTH / 2 + (i - 1) * 170, diffY, open ? DIFFICULTIES[id].name : `${DIFFICULTIES[id].name} (rank ${VETERAN_RANK})`, () => { settings.difficulty = id; saveSettings(); this.showMaps(); },
        { width: 156, height: 42, fontSize: open ? 18 : 14, color: id === 'veteran' ? 0x7a3c46 : id === 'recruit' ? 0x3c7a4a : 0x3d4a78 });
      b.setActiveState(openDifficulty(settings.difficulty) === id);
      b.setEnabled(open);
      return b;
    });
    this.page.add(diffBtns);
    const diff = openDifficulty(settings.difficulty);
    this.page.add(text(this, GAME_WIDTH / 2, diffY + 32, DIFFICULTIES[diff].blurb, 14, COLORS.muted).setOrigin(0.5));

    const cardW = 340, cardH = 240, gap = 24;
    const x0 = GAME_WIDTH / 2 - (cardW * MAPS.length + gap * (MAPS.length - 1)) / 2;
    MAPS.forEach((m, i) => {
      const x = x0 + i * (cardW + gap), y = 372;
      const p = getProgress(m.id, diff);
      this.page.add(panel(this, x, y, cardW, cardH));
      const g = this.add.graphics();
      g.fillStyle(m.palette.ground); g.fillRoundedRect(x + 14, y + 14, 128, 96, 8);
      g.lineStyle(7, m.palette.road);
      g.beginPath();
      m.path.forEach(([c, r], k) => { const px = x + 14 + (c + 0.5) * 8, py = y + 14 + (r + 0.5) * 8; if (k === 0) g.moveTo(px, py); else g.lineTo(px, py); });
      g.strokePath();
      this.page.add(g);
      this.page.add(text(this, x + 154, y + 16, m.name, 21, COLORS.text, { fontStyle: 'bold', wordWrap: { width: cardW - 166 } }));
      this.page.add(text(this, x + 154, y + 66, m.blurb, 13, COLORS.muted, { wordWrap: { width: cardW - 166 } }));
      for (let st = 0; st < 3; st++) this.page.add(this.add.image(x + 30 + st * 34, y + 132, st < p.stars ? 'star' : 'star-empty').setScale(0.7));
      this.page.add(text(this, x + 130, y + 124, p.won ? 'Completed' : p.bestWave > 0 ? `Best: wave ${p.bestWave}` : 'Not played', 14, p.won ? COLORS.good : COLORS.muted));
      this.page.add(text(this, x + cardW - 14, y + 124, m.difficulty > 1.15 ? 'Hard map' : m.difficulty > 1 ? 'Medium map' : 'Easy map', 14, m.difficulty > 1.15 ? COLORS.bad : COLORS.muted).setOrigin(1, 0));
      this.page.add(new Button(this, x + cardW / 2, y + cardH - 40, 'Deploy', () => this.startMap(m.id, diff), { width: cardW - 28, height: 50, fontSize: 21, color: 0xb5652b }));
    });
    this.page.add(new Button(this, GAME_WIDTH / 2 - 110, 672, 'Back', () => this.showMain(), { width: 200, height: 46 }));
    this.page.add(new Button(this, GAME_WIDTH / 2 + 110, 672, `Loadout (${loadout().length})`, () => this.scene.start('Loadout', { back: 'Menu' }), { width: 200, height: 46, color: 0x3c7a4a }));
  }

  private showHelp(): void {
    this.clear();
    const x = 140, w = GAME_WIDTH - 280;
    this.page.add(panel(this, x, 290, w, 330));
    const lines = [
      'Enemy forces advance along the road toward your base. Each one that gets through costs lives.',
      'Every tower has two upgrade paths of 4 tiers. Both can reach tier 2, but only one can go higher: choose a specialty.',
      'No tower beats everything. Flyers need anti-air, Ghosts need detection, armor needs piercing or shred,',
      'Shock Troopers shrug off Tesla, and some enemies attack your towers. Read the wave preview and build counters.',
      'Combine roles: slows and marks boost other towers. Relays buff, heal and reveal stealth nearby.',
      'Recruit lasts 15 waves, Regular 20, Veteran 25. Bosses warn before using a skill: stun them during the warning to cancel it. At half health they enter phase 2.',
    ];
    this.page.add(text(this, x + 24, 306, lines.map((l) => `•  ${l}`).join('\n'), 17, COLORS.text, { lineSpacing: 8, wordWrap: { width: w - 48 } }));
    TOWER_ORDER.forEach((id, i) => {
      const tx = x + 50 + i * ((w - 100) / 9), ty = 522;
      this.page.add(this.add.image(tx, ty, 'base-0-0').setScale(0.8));
      this.page.add(this.add.image(tx, ty, `head-${id}-0`).setScale(0.8).setRotation(-Math.PI / 2));
      this.page.add(text(this, tx, ty + 30, `${TOWERS[id].name}\n${TOWERS[id].role}`, 11, COLORS.muted, { align: 'center', wordWrap: { width: 92 } }).setOrigin(0.5, 0));
    });
    this.page.add(new Button(this, GAME_WIDTH / 2, 660, 'Back', () => this.showMain(), { width: 200, height: 48 }));
  }

  private startMap(id: string, difficulty: DifficultyId): void {
    sfx.unlock();
    this.cameras.main.fadeOut(250, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game', { mapId: id, difficulty }));
  }

  update(_t: number, delta: number): void {
    const dt = delta / 1000;
    for (const d of this.drifters) {
      d.img.x += d.vx * dt; d.img.y += d.vy * dt;
      if (d.img.x > GAME_WIDTH + 30) { d.img.x = -30; d.img.y = Math.random() * GAME_HEIGHT; }
    }
  }
}
