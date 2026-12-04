import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { meta } from '../core/meta';
import type { Session } from '../core/session';
import { saveSettings, settings } from '../core/storage';
import { MAP_WIDTH, TILE } from '../config/game';
import { Button } from './Button';
import { COLORS, text } from './theme';

/** A rectangle on screen the current step points at. */
export interface Spot { x: number; y: number; w: number; h: number }

/** What the tutorial needs from the side panel and battlefield. */
export interface TutorialHost {
  scene: Phaser.Scene;
  session: Session;
  shopSpot(): Spot;
  waveSpot(): Spot;
  cardsSpot(): Spot;
  /** World pixels to screen (3D or 2D). */
  screen(x: number, y: number): { x: number; y: number };
  /** Size of the speech bubble (bigger on phones). */
  scale?: number;
}

interface Step { say: string; spot: () => Spot | null; done: () => boolean }

/** True when the guided first match should run (a brand-new player, or picked from the menu). */
export function wantsTutorial(session: Session): boolean {
  if (session.online) return false;
  if (settings.tutorialDone === true) return false;
  return settings.tutorialDone === false || meta.matches === 0;
}

/**
 * Quick interactive tutorial for the first match: pick a tower, build it, start the wave,
 * select the tower and buy an upgrade. Each step points at the real control and waits
 * for the player to use it. Skip ends it at any time.
 */
export class Tutorial {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly bubble: Phaser.GameObjects.Container;
  private readonly bubbleBg: Phaser.GameObjects.Graphics;
  private readonly msg: Phaser.GameObjects.Text;
  private readonly count: Phaser.GameObjects.Text;
  private readonly skip: Button;
  private readonly steps: Step[];
  private i = 0;
  private t = 0;
  private tile: { c: number; r: number } | null = null;
  private finished = false;

  constructor(private readonly host: TutorialHost) {
    const sc = host.scene, s = host.session, w = s.world;
    this.tile = this.pickTile();
    const mine = () => w.towers.filter((t) => t.owner === s.me);
    const tileSpot = (): Spot | null => {
      if (!this.tile) return null;
      const p = host.screen((this.tile.c + 0.5) * TILE, (this.tile.r + 0.5) * TILE);
      return { x: p.x - 34, y: p.y - 34, w: 68, h: 68 };
    };
    const towerSpot = (): Spot | null => {
      const t = mine()[0];
      if (!t) return null;
      const p = host.screen(t.x, t.y);
      return { x: p.x - 36, y: p.y - 40, w: 72, h: 72 };
    };
    const touch = sc.sys.game.device.input.touch;
    this.steps = [
      { say: 'Welcome, commander! Enemies march down the road to your base. Tap the Rifle to pick your first tower.', spot: () => host.shopSpot(), done: () => s.buildType !== null || mine().length > 0 },
      { say: touch ? 'Tap the glowing tile next to the road, then tap it again to build.' : 'Click the glowing tile next to the road to build there.', spot: tileSpot, done: () => mine().length > 0 },
      { say: 'Nice! Now press Start Wave to send in the first enemies.', spot: () => host.waveSpot(), done: () => w.wave >= 1 },
      { say: 'Kills pay cash. Tap your Rifle to open its upgrades.', spot: towerSpot, done: () => s.selected !== null || mine().some((t) => t.tiers[0] + t.tiers[1] > 0) },
      { say: 'Each tower has two upgrade paths. Tap A or B to buy an upgrade when you have the cash.', spot: () => (s.selected ? host.cardsSpot() : towerSpot()), done: () => mine().some((t) => t.tiers[0] + t.tiers[1] > 0) },
      { say: 'You are ready. Build more towers along the road, upgrade them, and hold every wave. Good luck!', spot: () => null, done: () => this.t > 7 },
    ];

    this.g = sc.add.graphics().setDepth(900);
    this.bubbleBg = sc.add.graphics();
    this.msg = text(sc, 0, 0, '', 17, COLORS.text, { wordWrap: { width: 330 }, lineSpacing: 4 });
    this.count = text(sc, 0, 0, '', 12, COLORS.muted, { fontStyle: 'bold' });
    this.skip = new Button(sc, 0, 0, 'Skip', () => this.finish(), { width: 70, height: 32, fontSize: 14, color: 0x34405f });
    this.bubble = sc.add.container(0, 0, [this.bubbleBg, this.msg, this.count, this.skip]).setDepth(901);
    this.show();
  }

  /** An open tile beside the road, about a third of the way along it. */
  private pickTile(): { c: number; r: number } | null {
    const w = this.host.session.world, o = { x: 0, y: 0 };
    for (const f of [0.3, 0.4, 0.2, 0.5, 0.6, 0.15]) {
      w.path.sample(w.path.length * f, o);
      const c0 = Math.floor(o.x / TILE), r0 = Math.floor(o.y / TILE);
      for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0], [1, -1], [-1, 1], [1, 1], [-1, -1]]) {
        const c = c0 + dc, r = r0 + dr;
        if (w.canPlace('rifle', c, r) === 'ok') return { c, r };
      }
    }
    return null;
  }

  private show(): void {
    const st = this.steps[this.i];
    this.msg.setText(st.say);
    this.count.setText(this.i < this.steps.length - 1 ? `Step ${this.i + 1} of ${this.steps.length - 1}` : 'Tutorial complete');
    this.skip.setLabel(this.i === this.steps.length - 1 ? 'OK' : 'Skip');
    this.t = 0;
    this.layout();
  }

  /** Puts the bubble beside its target: left of the side panel, or above a map tile. */
  private layout(): void {
    const spot = this.steps[this.i].spot();
    const k = this.host.scale ?? 1;
    const pad = 14, bw = 358, bh = this.msg.height + 62, sw = bw * k, sh = bh * k;
    let x: number, y: number;
    if (!spot) { x = MAP_WIDTH / 2 - sw / 2; y = 90; }
    else if (spot.x >= MAP_WIDTH - 4) { x = MAP_WIDTH - sw - 22; y = Phaser.Math.Clamp(spot.y + spot.h / 2 - sh / 2, 10, 720 - sh - 10); }
    else {
      x = Phaser.Math.Clamp(spot.x + spot.w / 2 - sw / 2, 10, MAP_WIDTH - sw - 10);
      y = spot.y - sh - 18;
      if (y < 10) y = spot.y + spot.h + 18;
    }
    const b = this.bubbleBg;
    b.clear();
    b.fillStyle(0x000000, 0.35); b.fillRoundedRect(3, 5, bw, bh, 14);
    b.fillStyle(0x1d2335, 0.97); b.fillRoundedRect(0, 0, bw, bh, 14);
    b.lineStyle(2, COLORS.accent, 1); b.strokeRoundedRect(0, 0, bw, bh, 14);
    this.msg.setPosition(pad, pad);
    this.count.setPosition(pad, bh - 28);
    this.skip.setPosition(bw - 46, bh - 22);
    this.bubble.setPosition(Math.round(x), Math.round(y)).setScale(k);
  }

  update(dt: number): void {
    if (this.finished) return;
    this.t += dt;
    const st = this.steps[this.i];
    if (st.done()) {
      if (this.i >= this.steps.length - 1) { this.finish(); return; }
      // Skip any later steps the player already did on their own.
      do this.i++; while (this.i < this.steps.length - 1 && this.steps[this.i].done());
      sfx.play('upgrade');
      this.show();
      return;
    }
    this.layout();
    const g = this.g, spot = st.spot();
    g.clear();
    if (!spot) return;
    const k = 0.5 + 0.5 * Math.sin(this.t * 5);
    g.lineStyle(4, COLORS.accent, 0.55 + 0.45 * k);
    g.strokeRoundedRect(spot.x - 4 - k * 3, spot.y - 4 - k * 3, spot.w + 8 + k * 6, spot.h + 8 + k * 6, 12);
    g.fillStyle(COLORS.accent, 0.12 + 0.1 * k);
    g.fillRoundedRect(spot.x, spot.y, spot.w, spot.h, 10);
  }

  finish(): void {
    if (this.finished) return;
    this.finished = true;
    settings.tutorialDone = true;
    saveSettings();
    this.g.destroy();
    this.bubble.destroy(true);
  }

  get active(): boolean { return !this.finished; }
}
