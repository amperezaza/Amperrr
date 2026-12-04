import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH } from '../config/game';
import { TOWERS, TOWER_CATEGORIES } from '../config/towers';
import { buyTower, GEM_PRICES, isUnlocked, meta, rank, rankReady, TOWER_PRICES, towerRank } from '../core/meta';
import { Button } from '../ui/Button';
import { categoryTabs } from '../ui/categoryTabs';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

/** Spend coins (and Gems) from matches to unlock towers, one category at a time. Each needs a rank first. */
export class ArmoryScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  private cat = 0;
  constructor() { super('Armory'); }

  create(): void {
    fitMenu(this);
    this.cameras.main.setBackgroundColor('#0f1322');
    text(this, GAME_WIDTH / 2, 50, 'ARMORY', 50, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);
    this.page = this.add.container(0, 0);
    this.draw();
  }

  private draw(): void {
    this.page.removeAll(true);
    const cx = GAME_WIDTH / 2;
    this.page.add(this.add.image(cx - 110, 104, 'icon-coin'));
    this.page.add(text(this, cx - 90, 104, `${meta.coins} coins  •  ${meta.gems} gems`, 24, COLORS.gold, { fontStyle: 'bold' }).setOrigin(0, 0.5));
    this.page.add(text(this, cx, 134, `Rank ${rank()}. Every tower needs its rank first. Coin towers cost coins; Gem towers cost Gems from Nightmare.`, 15, COLORS.muted).setOrigin(0.5));
    this.page.add(categoryTabs(this, 176, this.cat, (i) => { this.cat = i; sfx.play('click'); this.draw(); }));
    const cat = TOWER_CATEGORIES[this.cat];

    const x0 = 70, w = GAME_WIDTH - 140;
    this.page.add(panel(this, x0, 206, w, 430));
    this.page.add(text(this, x0 + 20, 220, `${cat.name} towers`, 22, COLORS.text, { fontStyle: 'bold' }));
    this.page.add(text(this, x0 + w - 20, 226, cat.blurb, 14, COLORS.muted).setOrigin(1, 0));
    cat.towers.forEach((id, i) => {
      const def = TOWERS[id];
      const col = i % 2, row = Math.floor(i / 2);
      const x = x0 + 20 + col * 565, y = 262 + row * 118;
      const owned = isUnlocked(id), price = TOWER_PRICES[id], gems = GEM_PRICES[id];
      this.page.add(panel(this, x, y, 545, 106));
      this.page.add(this.add.image(x + 44, y + 52, 'base-0-0').setScale(0.9).setAlpha(owned ? 1 : 0.5));
      this.page.add(this.add.image(x + 44, y + 51, `head-${id}-0`).setScale(0.9).setRotation(-Math.PI / 2).setAlpha(owned ? 1 : 0.5));
      this.page.add(text(this, x + 90, y + 12, def.name, 19, owned ? COLORS.text : COLORS.muted, { fontStyle: 'bold' }));
      this.page.add(text(this, x + 90, y + 38, `${def.role}  •  $${def.cost} in battle`, 13, COLORS.muted));
      this.page.add(text(this, x + 90, y + 57, `Good vs: ${def.strong}`, 11, '#9fd8a8', { wordWrap: { width: 300 } }));
      if (def.passive) this.page.add(text(this, x + 90, y + 79, `Passive: ${def.passive.name}. ${def.passive.desc}`, 11, '#e8c87a', { wordWrap: { width: 305 } }));
      if (!owned) this.page.add(text(this, x + 465, y + 90, rankReady(id) ? 'Rank reached' : `Needs rank ${towerRank(id)}`, 12, rankReady(id) ? COLORS.good : COLORS.gold).setOrigin(0.5, 0.5));
      if (owned) this.page.add(text(this, x + 525, y + 53, price === undefined && gems === undefined ? 'Starter' : 'Unlocked', 15, COLORS.good, { fontStyle: 'bold' }).setOrigin(1, 0.5));
      else {
        const b = gems !== undefined
          ? new Button(this, x + 465, y + 53, `${gems}`, () => this.buy(() => buyTower(id)), { width: 120, height: 42, fontSize: 16, color: 0x6a3a9a, icon: 'icon-gem', iconScale: 0.7 })
          : new Button(this, x + 465, y + 53, `${price}`, () => this.buy(() => buyTower(id)), { width: 120, height: 42, fontSize: 16, color: 0x7a5a2a, icon: 'icon-coin', iconScale: 0.7 });
        b.setEnabled(rankReady(id) && (gems !== undefined ? meta.gems >= gems : meta.coins >= (price ?? 0)));
        this.page.add(b);
      }
    });

    this.page.add(new Button(this, cx, 672, 'Back', () => this.scene.start('Menu'), { width: 200, height: 46, icon: 'icon-back', iconScale: 0.7 }));
  }

  private buy(fn: () => boolean): void {
    sfx.unlock();
    sfx.play(fn() ? 'upgrade' : 'error');
    this.draw();
  }
}
