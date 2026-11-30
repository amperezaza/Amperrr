import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_WIDTH } from '../config/game';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { EXTRA_SLOT_RANK, isUnlocked, loadout, loadoutSlots, rank, toggleLoadout, TOWER_PRICES, TOWER_RANKS } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

/** Pick the towers you take into matches. Build keys 1..n follow this order. */
export class LoadoutScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  private back = 'Menu';
  constructor() { super('Loadout'); }
  init(data: { back?: string }): void { this.back = data?.back ?? 'Menu'; }

  create(): void {
    this.cameras.main.setBackgroundColor('#0f1322');
    text(this, GAME_WIDTH / 2, 56, 'LOADOUT', 54, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);
    this.page = this.add.container(0, 0);
    this.draw();
  }

  private draw(): void {
    this.page.removeAll(true);
    const cx = GAME_WIDTH / 2, cur = loadout(), slots = loadoutSlots();
    this.page.add(text(this, cx, 108, `Choose up to ${slots} towers to bring into battle (${cur.length}/${slots}).`, 18, COLORS.text).setOrigin(0.5));
    this.page.add(text(this, cx, 134, slots < 6 ? `A sixth slot opens at rank ${EXTRA_SLOT_RANK}. Bring answers to air, stealth and armor.` : 'Bring answers to air, stealth and armor.', 14, COLORS.muted).setOrigin(0.5));

    // Current loadout strip
    cur.forEach((id, i) => {
      const x = cx - ((slots - 1) * 96) / 2 + i * 96;
      this.page.add(panel(this, x - 42, 158, 84, 84));
      this.page.add(this.add.image(x, 192, 'base-0-0').setScale(0.75));
      this.page.add(this.add.image(x, 191, `head-${id}-0`).setScale(0.75).setRotation(-Math.PI / 2));
      this.page.add(text(this, x, 226, `${i + 1}  ${TOWERS[id].name.split(' ')[0]}`, 12, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5));
    });
    for (let i = cur.length; i < slots; i++) {
      const x = cx - ((slots - 1) * 96) / 2 + i * 96;
      this.page.add(panel(this, x - 42, 158, 84, 84));
      this.page.add(text(this, x, 200, 'empty', 13, COLORS.muted).setOrigin(0.5));
    }

    // All towers
    TOWER_ORDER.forEach((id, i) => {
      const def = TOWERS[id], col = i % 5, row = Math.floor(i / 5);
      const x = 70 + col * 232, y = 270 + row * 170;
      const owned = isUnlocked(id), inLoadout = cur.includes(id);
      this.page.add(panel(this, x, y, 216, 156));
      this.page.add(this.add.image(x + 40, y + 44, 'base-0-0').setScale(0.8).setAlpha(owned ? 1 : 0.4));
      this.page.add(this.add.image(x + 40, y + 43, `head-${id}-0`).setScale(0.8).setRotation(-Math.PI / 2).setAlpha(owned ? 1 : 0.4));
      this.page.add(text(this, x + 76, y + 18, def.name, 15, owned ? COLORS.text : COLORS.muted, { fontStyle: 'bold', wordWrap: { width: 134 } }));
      this.page.add(text(this, x + 76, y + 58, def.role, 12, COLORS.muted, { wordWrap: { width: 134 } }));
      if (!owned) {
        this.page.add(text(this, x + 108, y + 118, `Rank ${TOWER_RANKS[id]} or ${TOWER_PRICES[id]} coins`, 13, COLORS.gold).setOrigin(0.5));
        return;
      }
      const b = new Button(this, x + 108, y + 118, inLoadout ? 'Remove' : 'Add', () => { sfx.play(toggleLoadout(id) ? 'click' : 'error'); this.draw(); },
        { width: 180, height: 40, fontSize: 16, color: inLoadout ? 0x7a3c46 : 0x3c7a4a });
      b.setEnabled(inLoadout ? cur.length > 1 : cur.length < slots);
      b.setActiveState(inLoadout);
      this.page.add(b);
    });
    this.page.add(text(this, cx, 626, `Rank ${rank()}. Unlock more towers by ranking up or in the Armory.`, 14, '#7d86a8').setOrigin(0.5));
    this.page.add(new Button(this, cx, 676, 'Done', () => this.scene.start(this.back), { width: 200, height: 46, color: 0xb5652b }));
  }
}
