import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH } from '../config/game';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { buyTower, GEM_PRICES, isGemTower, isUnlocked, meta, rank, rankReady, TOWER_PRICES, towerRank } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

/** Spend coins from matches to unlock towers. Each needs a rank first, then coins. */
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
    this.page.add(text(this, cx - 70, 112, `${meta.coins} coins  •  ${meta.gems} gems`, 24, COLORS.gold, { fontStyle: 'bold' }).setOrigin(0, 0.5));
    this.page.add(text(this, cx, 142, `Rank ${rank()}. Each tower needs its rank first, then coins. Gem towers (purple) cost Gems, only from Nightmare.`, 15, COLORS.muted).setOrigin(0.5));

    // Towers
    const x0 = 70, w = GAME_WIDTH - 140;
    this.page.add(panel(this, x0, 170, w, 470));
    this.page.add(text(this, x0 + 20, 184, 'Towers', 22, COLORS.text, { fontStyle: 'bold' }));
    // In unlock order.
    [...TOWER_ORDER].sort((a, b) => (isGemTower(a) ? 100 : 0) + towerRank(a) - (isGemTower(b) ? 100 : 0) - towerRank(b)).forEach((id, i) => {
      const def = TOWERS[id];
      const col = i % 3, row = Math.floor(i / 3);
      const x = x0 + 20 + col * 375, y = 214 + row * 70;
      const owned = isUnlocked(id), price = TOWER_PRICES[id], gems = GEM_PRICES[id];
      this.page.add(this.add.image(x + 26, y + 30, 'base-0-0').setScale(0.62).setAlpha(owned ? 1 : 0.5));
      this.page.add(this.add.image(x + 26, y + 29, `head-${id}-0`).setScale(0.62).setRotation(-Math.PI / 2).setAlpha(owned ? 1 : 0.5));
      this.page.add(text(this, x + 60, y + 10, def.name, 17, owned ? COLORS.text : COLORS.muted, { fontStyle: 'bold' }));
      this.page.add(text(this, x + 60, y + 33, owned ? def.role : rankReady(id) ? 'Rank reached: buy to unlock' : `Needs rank ${towerRank(id)}`, 13, owned ? COLORS.muted : rankReady(id) ? COLORS.good : COLORS.gold));
      if (owned) this.page.add(text(this, x + 340, y + 30, price === undefined && gems === undefined ? 'Starter' : 'Unlocked', 14, COLORS.good, { fontStyle: 'bold' }).setOrigin(1, 0.5));
      else {
        const b = gems !== undefined
          ? new Button(this, x + 290, y + 30, `${gems} gems`, () => this.buy(() => buyTower(id)), { width: 110, height: 40, fontSize: 15, color: 0x6a3a9a })
          : new Button(this, x + 290, y + 30, `${price} coins`, () => this.buy(() => buyTower(id)), { width: 110, height: 40, fontSize: 15, color: 0x7a5a2a });
        b.setEnabled(rankReady(id) && (gems !== undefined ? meta.gems >= gems : meta.coins >= (price ?? 0)));
        this.page.add(b);
      }
    });

    this.page.add(new Button(this, cx, 670, 'Back', () => this.scene.start('Menu'), { width: 200, height: 46 }));
  }

  private buy(fn: () => boolean): void {
    sfx.unlock();
    sfx.play(fn() ? 'upgrade' : 'error');
    this.draw();
  }
}
