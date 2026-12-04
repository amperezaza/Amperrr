import Phaser from 'phaser';
import { ENEMIES, type EnemyId } from '../config/enemies';
import { DIFFICULTIES, DIFFICULTY_ORDER, GAME_WIDTH } from '../config/game';
import { TOWERS, type TowerId } from '../config/towers';
import { meta, rank } from '../core/meta';
import { openBackupDialog } from '../ui/backupDialog';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';
import { fitMenu } from '../ui/phone';

const fmt = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : `${Math.round(n)}`);

/** Lifetime stats, and backing up or restoring the save. */
export class StatsScene extends Phaser.Scene {
  constructor() { super('Stats'); }

  create(): void {
    fitMenu(this);
    this.cameras.main.setBackgroundColor('#0f1322');
    const cx = GAME_WIDTH / 2, st = meta.stats;
    text(this, cx, 56, 'STATS & SAVE', 50, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);

    // Totals
    panel(this, 70, 110, 360, 500);
    text(this, 90, 126, 'Career', 24, COLORS.text, { fontStyle: 'bold' });
    const played = st.wins + st.losses;
    const rows: [string, string][] = [
      ['Rank', `${rank()}`],
      ['Matches', `${meta.matches}`],
      ['Wins', played ? `${st.wins}  (${Math.round((st.wins / played) * 100)}%)` : '0'],
      ['Online co-op matches', `${st.coop}`],
      ['Waves survived', fmt(st.waves)],
      ['Enemies defeated', fmt(st.kills)],
      ['Bosses defeated', `${st.bosses}`],
      ['Coins earned', fmt(meta.earned)],
      ...DIFFICULTY_ORDER.map((d): [string, string] => [`Best wave, ${DIFFICULTIES[d].name}`, st.best[d] ? (DIFFICULTIES[d].endless ? `${st.best[d]}` : `${st.best[d]} / ${DIFFICULTIES[d].waves}`) : '-']),
    ];
    rows.forEach(([k, v], i) => {
      text(this, 90, 172 + i * 34, k, 15, COLORS.muted);
      text(this, 410, 172 + i * 34, v, 16, COLORS.text, { fontStyle: 'bold' }).setOrigin(1, 0);
    });

    // Towers
    panel(this, 450, 110, 380, 500);
    text(this, 470, 126, 'Your towers', 24, COLORS.text, { fontStyle: 'bold' });
    const towers = (Object.keys(st.damageBy) as TowerId[]).filter((id) => TOWERS[id]).sort((a, b) => st.damageBy[b] - st.damageBy[a]).slice(0, 8);
    if (!towers.length) text(this, 470, 172, 'Play a match to see which towers do the work.', 14, COLORS.muted, { wordWrap: { width: 340 } });
    const top = towers.length ? st.damageBy[towers[0]] : 1;
    const g = this.add.graphics();
    towers.forEach((id, i) => {
      const y = 172 + i * 52;
      this.add.image(490, y + 18, 'base-0-0').setScale(0.5);
      this.add.image(490, y + 17, `head-${id}-0`).setScale(0.5).setRotation(-Math.PI / 2);
      text(this, 520, y + 2, TOWERS[id].name, 14, COLORS.text, { fontStyle: 'bold' });
      text(this, 810, y + 2, `${fmt(st.damageBy[id])} dmg  •  built ${st.builtBy[id] ?? 0}`, 12, COLORS.muted).setOrigin(1, 0);
      g.fillStyle(0x000000, 0.5); g.fillRoundedRect(520, y + 24, 290, 8, 3);
      g.fillStyle(0xff8a3d); g.fillRoundedRect(520, y + 24, Math.max(4, 290 * (st.damageBy[id] / top)), 8, 3);
    });

    // Enemies and backup
    panel(this, 850, 110, 360, 280);
    text(this, 870, 126, 'Most defeated', 24, COLORS.text, { fontStyle: 'bold' });
    const foes = (Object.keys(st.killsBy) as EnemyId[]).filter((id) => ENEMIES[id]).sort((a, b) => st.killsBy[b] - st.killsBy[a]).slice(0, 6);
    if (!foes.length) text(this, 870, 172, 'Nothing yet.', 14, COLORS.muted);
    foes.forEach((id, i) => {
      const y = 172 + i * 34;
      this.add.image(888, y + 9, `enemy-${id}`).setScale(0.6);
      text(this, 912, y, ENEMIES[id].name, 15, COLORS.text);
      text(this, 1190, y, fmt(st.killsBy[id]), 15, COLORS.text, { fontStyle: 'bold' }).setOrigin(1, 0);
    });

    panel(this, 850, 410, 360, 200);
    text(this, 870, 426, 'Save backup', 24, COLORS.text, { fontStyle: 'bold' });
    text(this, 870, 460, 'Progress is saved in this browser. Back it up as a code to move it to another device, or to keep it safe.', 13, COLORS.muted, { wordWrap: { width: 320 } });
    const pause = () => { this.input.enabled = false; if (this.input.keyboard) this.input.keyboard.enabled = false; };
    const resume = () => { this.input.enabled = true; if (this.input.keyboard) this.input.keyboard.enabled = true; };
    new Button(this, 945, 566, 'Export', () => { pause(); openBackupDialog('export', resume); }, { width: 160, height: 46, color: 0x3c7a4a });
    new Button(this, 1115, 566, 'Import', () => { pause(); openBackupDialog('import', resume); }, { width: 160, height: 46, color: 0x7a5a2a });

    new Button(this, cx, 670, 'Back', () => this.scene.start('Menu'), { width: 200, height: 46 });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => document.getElementById('ironline-backup')?.remove());
  }
}
