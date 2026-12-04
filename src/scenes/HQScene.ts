import { DIFFICULTIES, DIFFICULTY_ORDER } from '../config/game';
import Phaser from 'phaser';
import { GAME_WIDTH } from '../config/game';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { EXTRA_SLOT_RANK, meta, questText, rankInfo, rankReward, refreshQuests, TOWER_RANKS, GEM_RANKS } from '../core/meta';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

/** Headquarters: your rank and what the next ranks give, and today's quests. */
export class HQScene extends Phaser.Scene {
  constructor() { super('HQ'); }

  create(): void {
    fitMenu(this);
    this.cameras.main.setBackgroundColor('#0f1322');
    const cx = GAME_WIDTH / 2;
    text(this, cx, 56, 'HEADQUARTERS', 50, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);

    // Rank
    const info = rankInfo(meta.xp);
    panel(this, 70, 110, 520, 500);
    text(this, 90, 126, `Rank ${info.rank}`, 34, COLORS.text, { fontStyle: 'bold' });
    text(this, 90, 172, info.need ? `${info.into} / ${info.need} XP to rank ${info.rank + 1}` : 'Top rank reached', 15, COLORS.muted);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.5); g.fillRoundedRect(90, 198, 480, 14, 6);
    g.fillStyle(0xffd34d); g.fillRoundedRect(90, 198, Math.max(8, 480 * (info.need ? info.into / info.need : 1)), 14, 6);
    text(this, 90, 222, `${meta.matches} matches played  •  ${meta.earned} coins earned in total  •  ${meta.gems} gems`, 14, COLORS.muted);
    text(this, 90, 256, 'Coming up', 18, COLORS.text, { fontStyle: 'bold' });
    const rewards: [number, string][] = [];
    for (let r = info.rank + 1; r <= Math.min(30, info.rank + 12) && rewards.length < 8; r++) {
      const parts = [`${rankReward(r)} coins`];
      for (const id of TOWER_ORDER) if (TOWER_RANKS[id] === r && !meta.unlocked.includes(id)) parts.push(`${TOWERS[id].name} for sale`);
      for (const id of TOWER_ORDER) if (GEM_RANKS[id] === r && !meta.unlocked.includes(id)) parts.push(`${TOWERS[id].name} (Gem tower)`);
      for (const d of DIFFICULTY_ORDER) if (DIFFICULTIES[d].rank === r) parts.push(`${DIFFICULTIES[d].name} mode`);
      if (r === EXTRA_SLOT_RANK) parts.push('6th loadout slot');
      rewards.push([r, parts.join(', ')]);
    }
    text(this, 90, 288, rewards.map(([r, t]) => `Rank ${r}:  ${t}`).join('\n'), 14, COLORS.muted, { lineSpacing: 8, wordWrap: { width: 480 } });

    // Quests
    const quests = refreshQuests();
    panel(this, 620, 110, 590, 500);
    text(this, 640, 126, 'Daily quests', 28, COLORS.text, { fontStyle: 'bold' });
    const now = new Date(), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const hrs = Math.max(0, Math.ceil((midnight.getTime() - now.getTime()) / 3600000));
    text(this, 640, 166, `New quests in about ${hrs} hour${hrs === 1 ? '' : 's'}. Progress counts in solo and co-op.`, 14, COLORS.muted);
    quests.forEach((q, i) => {
      const y = 210 + i * 126;
      text(this, 640, y, questText(q), 18, q.done ? COLORS.good : COLORS.text, { fontStyle: 'bold', wordWrap: { width: 540 } });
      text(this, 640, y + 28, `Reward: ${q.reward} coins and ${q.xp} XP`, 14, COLORS.gold);
      const bg = this.add.graphics();
      bg.fillStyle(0x000000, 0.5); bg.fillRoundedRect(640, y + 56, 540, 14, 6);
      bg.fillStyle(q.done ? 0x7ee08a : 0x5ec8ff); bg.fillRoundedRect(640, y + 56, Math.max(8, 540 * (q.progress / q.target)), 14, 6);
      text(this, 1180, y + 76, q.done ? 'Done!' : `${q.progress} / ${q.target}`, 13, q.done ? COLORS.good : COLORS.muted).setOrigin(1, 0);
    });

    new Button(this, cx, 670, 'Back', () => this.scene.start('Menu'), { width: 200, height: 46 });
  }
}
