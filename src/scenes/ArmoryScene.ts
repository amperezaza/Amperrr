import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH } from '../config/game';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { buyPerk, buyTower, isUnlocked, meta, perkPrice, PERKS, TOWER_PRICES, TOWER_RANKS } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

/** Spend coins from matches: unlock towers and buy small permanent perks. */
export class ArmoryScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  constructor() { super('Armory'); }

  create(): void {
    this.cameras.main.setBackgroundColor('#0f1322');
    text(this, GAME_WIDTH / 2, 56, 'ARMORY', 54, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);
    this.page = this.add.container(0, 0);
    this.draw();
  }

  private draw(): void {
    this.page.removeAll(true);
    const cx = GAME_WIDTH / 2;
    this.page.add(this.add.image(cx - 90, 112, 'icon-coin'));
    this.page.add(text(this, cx - 70, 112, `${meta.coins} coins`, 24, COLORS.gold, { fontStyle: 'bold' }).setOrigin(0, 0.5));
    this.page.add(text(this, cx, 142, 'Earn coins by finishing matches. Harder modes, wins and stars pay more.', 15, COLORS.muted).setOrigin(0.5));

    // Towers
    const x0 = 70, w = 760;
    this.page.add(panel(this, x0, 170, w, 450));
    this.page.add(text(this, x0 + 20, 184, 'Towers', 22, COLORS.text, { fontStyle: 'bold' }));
    TOWER_ORDER.forEach((id, i) => {
      const def = TOWERS[id];
      const col = i % 2, row = Math.floor(i / 2);
      const x = x0 + 20 + col * 370, y = 220 + row * 66;
      const owned = isUnlocked(id), price = TOWER_PRICES[id];
      this.page.add(this.add.image(x + 26, y + 30, 'base-0-0').setScale(0.62).setAlpha(owned ? 1 : 0.5));
      this.page.add(this.add.image(x + 26, y + 29, `head-${id}-0`).setScale(0.62).setRotation(-Math.PI / 2).setAlpha(owned ? 1 : 0.5));
      this.page.add(text(this, x + 60, y + 10, def.name, 17, owned ? COLORS.text : COLORS.muted, { fontStyle: 'bold' }));
      this.page.add(text(this, x + 60, y + 33, def.role, 13, COLORS.muted));
      if (owned) this.page.add(text(this, x + 340, y + 30, price === undefined ? 'Starter' : 'Unlocked', 14, COLORS.good, { fontStyle: 'bold' }).setOrigin(1, 0.5));
      else {
        this.page.add(text(this, x + 230, y + 30, `or rank ${TOWER_RANKS[id]}`, 12, COLORS.muted).setOrigin(1, 0.5));
        const b = new Button(this, x + 290, y + 30, `${price} coins`, () => this.buy(() => buyTower(id)), { width: 110, height: 40, fontSize: 15, color: 0x7a5a2a });
        b.setEnabled(meta.coins >= (price ?? 0));
        this.page.add(b);
      }
    });

    // Perks
    const px = 860, pw = 350;
    this.page.add(panel(this, px, 170, pw, 450));
    this.page.add(text(this, px + 20, 184, 'Perks', 22, COLORS.text, { fontStyle: 'bold' }));
    this.page.add(text(this, px + 20, 214, 'Solo games only, so co-op stays fair.', 13, COLORS.muted));
    PERKS.forEach((p, i) => {
      const y = 250 + i * 130, lvl = meta.perks[p.id], price = perkPrice(p.id);
      this.page.add(text(this, px + 20, y, `${p.name}  ${lvl}/${p.prices.length}`, 18, COLORS.text, { fontStyle: 'bold' }));
      this.page.add(text(this, px + 20, y + 26, lvl > 0 ? `Now: ${p.desc(lvl)}` : 'Not bought yet', 14, lvl > 0 ? COLORS.good : COLORS.muted));
      if (price === null) { this.page.add(text(this, px + 20, y + 56, 'Maxed', 15, COLORS.good, { fontStyle: 'bold' })); return; }
      this.page.add(text(this, px + 20, y + 50, `Next: ${p.desc(lvl + 1)}`, 14, COLORS.muted));
      const b = new Button(this, px + pw - 80, y + 84, `${price} coins`, () => this.buy(() => buyPerk(p.id)), { width: 120, height: 42, fontSize: 15, color: 0x7a5a2a });
      b.setEnabled(meta.coins >= price);
      this.page.add(b);
    });

    this.page.add(new Button(this, cx, 670, 'Back', () => this.scene.start('Menu'), { width: 200, height: 46 }));
  }

  private buy(fn: () => boolean): void {
    sfx.unlock();
    sfx.play(fn() ? 'upgrade' : 'error');
    this.draw();
  }
}
