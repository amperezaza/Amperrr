import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { ENEMIES } from '../config/enemies';
import { CAMPAIGN_MODES, DIFFICULTIES, DIFFICULTY_ORDER, GAME_HEIGHT, GAME_WIDTH, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { getProgress, saveSettings, settings } from '../core/storage';
import { loadout, meta, modeOpen, openDifficulty, rankInfo, refreshQuests } from '../core/meta';
import { Button } from '../ui/Button';
import { VERSION_LABEL } from '../version';
import { cloudPoke, onCloudData, onCloudStatus } from '../core/cloud';
import { cloudConfigured } from '../core/cloudConfig';
import { cloudBadge, openCloudDialog } from '../ui/cloudDialog';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu, viewLeft, viewRight } from '../ui/phone';
import { MENU_ZOOM, PHONE } from '../config/screen';

/** Title screen with map select and a short how-to-play page. */
export class MenuScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  private drifters: { img: Phaser.GameObjects.Image; vx: number; vy: number }[] = [];

  constructor() { super('Menu'); }

  create(): void {
    // Phones: the whole menu fits one zoomed screen (no bunker art, title and buttons moved up).
    fitMenu(this, { bottom: PHONE ? GAME_HEIGHT / MENU_ZOOM : GAME_HEIGHT });
    sfx.setMusic('menu');
    this.cameras.main.setBackgroundColor('#0f1322');
    this.drifters = [];
    const ids = Object.keys(ENEMIES).filter((k) => !ENEMIES[k as keyof typeof ENEMIES].boss && !ENEMIES[k as keyof typeof ENEMIES].miniBoss);
    for (let i = 0; i < 14; i++) {
      const img = this.add.image(Math.random() * GAME_WIDTH, Math.random() * GAME_HEIGHT, `enemy-${ids[i % ids.length]}`).setAlpha(0.25);
      img.setRotation(0);
      this.drifters.push({ img, vx: 15 + Math.random() * 25, vy: (Math.random() - 0.5) * 10 });
    }
    this.add.image(GAME_WIDTH / 2, PHONE ? 60 : 160, 'glow').setScale(5).setTint(0xb5652b).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
    if (!PHONE) {
      const bunker = this.add.image(GAME_WIDTH / 2, 92, 'bunker').setScale(1.1);
      this.tweens.add({ targets: bunker, scale: 1.14, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    text(this, GAME_WIDTH / 2, PHONE ? 58 : 186, 'IRONLINE', PHONE ? 64 : 84, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 8 }).setOrigin(0.5);
    text(this, GAME_WIDTH / 2, PHONE ? 106 : 246, 'TOWER DEFENSE  \u2022  Hold the line. Protect the base.', 20, COLORS.muted).setOrigin(0.5);

    this.input.once('pointerdown', () => sfx.unlock());
    this.showMain();
    // Cloud save: refresh the badge, and redraw coins and rank when another device's progress arrives.
    const offStatus = onCloudStatus((st) => { if (this.cloudText?.active) { const b = cloudBadge(st); this.cloudText.setText(b.text).setColor(b.color); } });
    const offData = onCloudData(() => { if (this.onMain && this.scene.isActive()) this.showMain(); });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { offStatus(); offData(); document.getElementById('ironline-cloud')?.remove(); });
    cloudPoke();
  }

  private cloudText?: Phaser.GameObjects.Text;
  private onMain = false;

  private openCloud(): void {
    this.input.enabled = false;
    if (this.input.keyboard) this.input.keyboard.enabled = false;
    openCloudDialog(() => { this.input.enabled = true; if (this.input.keyboard) this.input.keyboard.enabled = true; });
  }

  private clear(): void { this.page?.destroy(); this.page = this.add.container(0, 0); }

  private showMain(): void {
    this.clear();
    this.onMain = true;
    const cx = GAME_WIDTH / 2, L = viewLeft(), R = viewRight();
    const oy = PHONE ? -180 : 0;
    this.page.add([
      new Button(this, cx, 350 + oy, 'Play', () => this.showMaps(), { width: 490, height: 62, fontSize: 28, color: 0xb5652b, icon: 'icon-play', iconScale: 1.2 }),
      new Button(this, cx - 125, 422 + oy, 'Co-op', () => this.scene.start('Coop'), { width: 240, height: 52, color: 0x2f5f7f, icon: 'icon-coop' }),
      new Button(this, cx + 125, 422 + oy, 'Loadout', () => this.scene.start('Loadout'), { width: 240, height: 52, color: 0x3c7a4a, icon: 'icon-loadout' }),
      new Button(this, cx - 125, 482 + oy, 'Armory', () => this.scene.start('Armory'), { width: 240, height: 52, color: 0x7a5a2a, icon: 'icon-armory' }),
      new Button(this, cx + 125, 482 + oy, 'HQ', () => this.scene.start('HQ'), { width: 240, height: 52, color: 0x5a3b7a, icon: 'icon-hq' }),
      new Button(this, cx - 125, 542 + oy, 'Tutorial', () => { settings.tutorialDone = false; saveSettings(); this.startMap(MAPS[0].id, 'recruit'); }, { width: 240, height: 52, icon: 'icon-book' }),
      new Button(this, cx + 125, 542 + oy, 'Settings', () => { this.scene.pause(); this.scene.launch('Settings', { from: 'Menu' }); }, { width: 240, height: 52, icon: 'icon-gear' }),
      ...(cloudConfigured()
        ? [new Button(this, cx - 125, 602 + oy, 'Stats & Backup', () => this.scene.start('Stats'), { width: 240, height: 46, fontSize: 17, color: 0x34405f, icon: 'icon-stats' }),
          new Button(this, cx + 125, 602 + oy, 'Cloud Save', () => this.openCloud(), { width: 240, height: 46, fontSize: 17, color: 0x2f5a85, icon: 'icon-cloud' })]
        : [new Button(this, cx, 602 + oy, 'Stats & Backup', () => this.scene.start('Stats'), { width: 490, height: 46, fontSize: 18, color: 0x34405f, icon: 'icon-stats' })]),
    ]);
    if (cloudConfigured()) {
      const b = cloudBadge();
      this.cloudText = text(this, cx, 636 + oy, b.text, 13, b.color).setOrigin(0.5, 0);
      this.page.add(this.cloudText);
    }
    const info = rankInfo(meta.xp), quests = refreshQuests(), open = quests.filter((q) => !q.done).length;
    this.page.add(text(this, L + 24, 18, `Rank ${info.rank}`, 22, COLORS.text, { fontStyle: 'bold' }));
    const bar = this.add.graphics();
    bar.fillStyle(0x000000, 0.5); bar.fillRoundedRect(L + 24, 50, 200, 10, 4);
    bar.fillStyle(0xffd34d); bar.fillRoundedRect(L + 24, 50, Math.max(6, 200 * (info.need ? info.into / info.need : 1)), 10, 4);
    this.page.add(bar);
    this.page.add(text(this, L + 24, 64, info.need ? `${info.into}/${info.need} XP` : 'Top rank', 12, COLORS.muted));
    this.page.add(text(this, R - 24, 18, `${meta.coins}      ${meta.gems}`, 22, COLORS.gold, { fontStyle: 'bold' }).setOrigin(1, 0));
    { const t = this.page.list[this.page.list.length - 1] as Phaser.GameObjects.Text; const gx = t.x - t.width + String(meta.coins).length * 12.5 + 22; this.page.add(this.add.image(t.x - t.width - 16, 31, 'icon-coin')); this.page.add(this.add.image(gx, 31, 'icon-gem')); }
    this.page.add(text(this, R - 24, 48, open ? `${open} daily quest${open > 1 ? 's' : ''} open` : 'Daily quests done', 13, open ? '#5ec8ff' : COLORS.good).setOrigin(1, 0));
    this.page.add(text(this, R - 14, PHONE ? GAME_HEIGHT / MENU_ZOOM - 8 : GAME_HEIGHT - 10, VERSION_LABEL, 14, '#7d86a8', { fontStyle: 'bold' }).setOrigin(1, 1));
    // Keyboard keys mean nothing on a phone.
    if (!PHONE) this.page.add(text(this, cx, GAME_HEIGHT - 28, 'Keys: 1-6 loadout towers • Space wave • F speed • Q/E upgrade path A/B • T target • R ability • V all abilities • Del sell • Esc pause', 14, '#5d6788').setOrigin(0.5));
  }

  private showMaps(): void {
    this.clear();
    this.onMain = false;
    const oy = PHONE ? -150 : 0, diffY = 318 + oy;
    if (!PHONE) this.page.add(text(this, GAME_WIDTH / 2, diffY - 34, 'Difficulty', 16, COLORS.muted).setOrigin(0.5));
    const diffBtns = DIFFICULTY_ORDER.map((id, i) => {
      const open = modeOpen(id);
      const d = DIFFICULTIES[id];
      const b = new Button(this, GAME_WIDTH / 2 + (i - (DIFFICULTY_ORDER.length - 1) / 2) * 150 + (i >= CAMPAIGN_MODES.length ? 12 : -12), diffY, open ? d.name : `Rank ${d.rank}`, () => { settings.difficulty = id; saveSettings(); this.showMaps(); },
        { width: 138, height: 42, fontSize: open ? 16 : 12, color: d.color, icon: `icon-mode-${id}`, iconScale: 0.85 });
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
      const x = x0 + i * (cardW + gap), y = 372 + oy;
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
      this.page.add(new Button(this, x + cardW / 2, y + cardH - 40, 'Deploy', () => this.startMap(m.id, diff), { width: cardW - 28, height: 50, fontSize: 21, color: 0xb5652b, icon: 'icon-play' }));
    });
    this.page.add(new Button(this, GAME_WIDTH / 2 - 110, 672 + oy, 'Back', () => this.showMain(), { width: 200, height: 46, icon: 'icon-back' }));
    this.page.add(new Button(this, GAME_WIDTH / 2 + 110, 672 + oy, `Loadout (${loadout().length})`, () => this.scene.start('Loadout', { back: 'Menu' }), { width: 200, height: 46, color: 0x3c7a4a, icon: 'icon-loadout' }));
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
