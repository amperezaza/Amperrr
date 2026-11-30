import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { ENEMIES, type EnemyId } from '../config/enemies';
import { DIFFICULTIES, GAME_HEIGHT, PANEL_WIDTH, PANEL_X, TOWER_COMBAT } from '../config/game';
import { TOWERS, TOWER_ORDER, type TowerDef, type TowerId, type TowerLevel } from '../config/towers';
import { WAVES } from '../config/waves';
import type { Session } from '../core/session';
import type { Tower } from '../sim/types';
import { TARGET_LABELS } from '../sim/types';
import { Button } from '../ui/Button';
import { COLORS, text } from '../ui/theme';
import type { GameScene } from './GameScene';

const PAD = 10;
const X0 = PANEL_X + PAD;
const INNER = PANEL_WIDTH - PAD * 2;
const CELL_W = (INNER - 8) / 3;
const CELL_H = 70;
const SHOP_Y = 92;

interface ShopItem { id: TowerId; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text; x: number; y: number; hovered: boolean }

/** Right-hand side panel: stats, 3x3 tower shop, selection info and wave controls. */
export class UIScene extends Phaser.Scene {
  private session!: Session;
  private game_!: GameScene;
  private livesText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private shop: ShopItem[] = [];
  private infoTitle!: Phaser.GameObjects.Text;
  private infoBody!: Phaser.GameObjects.Text;
  private hpBar!: Phaser.GameObjects.Graphics;
  private targetBtn!: Button;
  private repairBtn!: Button;
  private upgradeBtn!: Button;
  private sellBtn!: Button;
  private waveBtn!: Button;
  private speedBtn!: Button;
  private hoverType: TowerId | null = null;
  private last = { gold: -1, lives: -1, wave: -1, canStart: false, enemies: -1 };
  private tick = 0;

  constructor() { super('UI'); }

  init(data: { session: Session }): void {
    this.session = data.session;
    this.shop = [];
    this.hoverType = null;
    this.last = { gold: -1, lives: -1, wave: -1, canStart: false, enemies: -1 };
  }

  create(): void {
    this.game_ = this.scene.get('Game') as GameScene;
    const g = this.add.graphics();
    g.fillStyle(COLORS.bg); g.fillRect(PANEL_X, 0, PANEL_WIDTH, GAME_HEIGHT);
    g.fillStyle(0x000000, 0.4); g.fillRect(PANEL_X, 0, 4, GAME_HEIGHT);

    text(this, X0, 8, 'IRONLINE', 20, COLORS.gold, { fontStyle: 'bold' });
    text(this, PANEL_X + PANEL_WIDTH - PAD, 8, this.session.map.name, 13, COLORS.muted).setOrigin(1, 0);
    text(this, PANEL_X + PANEL_WIDTH - PAD, 24, DIFFICULTIES[this.session.difficulty].name, 12, '#7d86a8').setOrigin(1, 0);

    const sy = 56;
    const stat = (x: number, icon: string) => { this.add.image(x + 12, sy, icon); return text(this, x + 28, sy, '', 19, COLORS.text, { fontStyle: 'bold' }).setOrigin(0, 0.5); };
    this.livesText = stat(X0, 'icon-heart');
    this.goldText = stat(X0 + 86, 'icon-coin');
    this.waveText = stat(X0 + 200, 'icon-wave');

    TOWER_ORDER.forEach((id, i) => this.makeShopItem(id, X0 + (i % 3) * (CELL_W + 4), SHOP_Y + Math.floor(i / 3) * (CELL_H + 4), i));

    // Info area
    const iy = SHOP_Y + 3 * (CELL_H + 4) + 6; // ~320
    this.infoTitle = text(this, X0, iy, '', 17, COLORS.text, { fontStyle: 'bold' });
    this.hpBar = this.add.graphics();
    this.infoBody = text(this, X0, iy + 24, '', 13, COLORS.muted, { lineSpacing: 3, wordWrap: { width: INNER } });
    this.targetBtn = new Button(this, X0 + 74, 548, 'Target', () => this.game_.cycleTargeting(), { width: 148, height: 34, fontSize: 14, color: 0x34405f });
    this.repairBtn = new Button(this, X0 + INNER - 74, 548, 'Repair', () => this.game_.repairSelected(), { width: 148, height: 34, fontSize: 14, color: 0x2f5f7f, icon: 'icon-wrench', iconScale: 0.6 });
    this.upgradeBtn = new Button(this, X0 + 88, 592, 'Upgrade', () => this.game_.upgradeSelected(), { width: 176, height: 42, fontSize: 15, color: 0x3c7a4a, icon: 'icon-coin', iconScale: 0.65 });
    this.sellBtn = new Button(this, X0 + INNER - 56, 592, 'Sell', () => this.game_.sellSelected(), { width: 112, height: 42, fontSize: 15, color: 0x7a3c46 });

    const cy = 674;
    this.waveBtn = new Button(this, X0 + 94, cy, 'Start Wave', () => this.game_.startWave(), { width: 188, height: 54, fontSize: 17, color: 0xb5652b });
    this.speedBtn = new Button(this, X0 + 222, cy, '1x', () => this.session.cycleSpeed(), { width: 56, height: 54, fontSize: 18 });
    new Button(this, X0 + 274, cy, 'II', () => this.game_.pauseGame(), { width: 40, height: 54, fontSize: 18 });

    this.session.on('build', this.refreshInfo, this);
    this.session.on('select', this.refreshInfo, this);
    this.session.on('speed', (s: number) => this.speedBtn.setLabel(`${s}x`).setActiveState(s > 1));
    this.input.on('pointerdown', () => sfx.unlock());
    this.refreshInfo();
  }

  private makeShopItem(id: TowerId, x: number, y: number, index: number): void {
    const def = TOWERS[id];
    const bg = this.add.graphics();
    const cx = x + CELL_W / 2;
    this.add.image(cx, y + 27, 'base-0').setScale(0.62);
    this.add.image(cx, y + 26, `head-${id}-0`).setScale(0.62).setRotation(-Math.PI / 2);
    text(this, x + 5, y + 3, `${index + 1}`, 10, '#5d6788');
    const cost = text(this, x + CELL_W - 5, y + 3, `$${def.levels[0].cost}`, 12, COLORS.good, { fontStyle: 'bold' }).setOrigin(1, 0);
    text(this, cx, y + CELL_H - 6, def.name, 11, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5, 1);
    const zone = this.add.zone(x, y, CELL_W, CELL_H).setOrigin(0).setInteractive({ useHandCursor: true });
    const item: ShopItem = { id, bg, cost, x, y, hovered: false };
    zone.on('pointerover', () => { item.hovered = true; this.hoverType = id; this.drawShopItem(item); this.refreshInfo(); });
    zone.on('pointerout', () => { item.hovered = false; if (this.hoverType === id) this.hoverType = null; this.drawShopItem(item); this.refreshInfo(); });
    zone.on('pointerup', () => {
      sfx.unlock();
      if (!this.session.world.economy.canAfford(def.levels[0].cost) && this.session.buildType !== id) { sfx.play('error'); return; }
      sfx.play('click');
      this.session.setBuild(id);
    });
    this.shop.push(item);
    this.drawShopItem(item);
  }

  private drawShopItem(it: ShopItem): void {
    const afford = this.session.world.economy.canAfford(TOWERS[it.id].levels[0].cost);
    const active = this.session.buildType === it.id;
    const g = it.bg;
    g.clear();
    g.fillStyle(active ? 0x3a4670 : it.hovered ? 0x2c3554 : COLORS.panel, afford || active ? 1 : 0.55);
    g.fillRoundedRect(it.x, it.y, CELL_W, CELL_H, 8);
    g.lineStyle(2, active ? COLORS.accent : COLORS.border, active ? 1 : 0.6);
    g.strokeRoundedRect(it.x, it.y, CELL_W, CELL_H, 8);
    it.cost.setColor(afford ? COLORS.good : COLORS.bad);
  }

  private statLines(def: TowerDef, s: TowerLevel, next?: TowerLevel, detectsNow = false): string[] {
    const d = (a: number, b: number | undefined, fmt = (v: number) => `${Math.round(v)}`) =>
      b !== undefined && b !== a ? `${fmt(a)} → ${fmt(b)}` : fmt(a);
    if (s.buff) {
      const b = s.buff, nb = next?.buff;
      const pct = (v: number) => `+${Math.round(v * 100)}%`;
      return [
        `Aura     ${d(s.range, next?.range)}`,
        `Damage   ${d(b.damage, nb?.damage, pct)}`,
        `Rate     ${d(b.rate, nb?.rate, pct)}`,
        `Repair   ${d(b.repair, nb?.repair)} HP/s`,
        `Detects stealth: ${b.detect ? 'yes' : nb?.detect ? 'no → yes' : 'no'}`,
      ];
    }
    const lines = [
      `Damage   ${d(s.damage, next?.damage)}${s.pellets ? ` x${d(s.pellets, next?.pellets)} pellets` : ''}${def.pierceArmor ? '  (ignores armor)' : ''}`,
      `Range    ${d(s.range, next?.range)}     Rate ${d(s.fireRate, next?.fireRate, (v) => `${v.toFixed(1)}/s`)}`,
    ];
    if (s.splash) lines.push(`Splash   ${d(s.splash, next?.splash)}`);
    if (s.slow) lines.push(`Slow     ${d(s.slow, next?.slow, (v) => `${Math.round((1 - v) * 100)}%`)} for ${s.slowDuration}s`);
    if (s.chains) lines.push(`Chains   ${d(s.chains, next?.chains)} enemies`);
    if (s.spinUp) lines.push(`Spin-up  ${s.spinUp}s to full speed`);
    if (s.lineWidth) lines.push('Pierces every enemy in a line');
    if (next?.critChance && !s.critChance) lines.push(`New: ${Math.round(next.critChance * 100)}% chance of x${next.critMultiplier} crit`);
    else if (s.critChance) lines.push(`Crit     ${Math.round(s.critChance * 100)}% for x${s.critMultiplier}`);
    const det = def.detection || s.detect, nextDet = next?.detect;
    lines.push(det ? 'Detects stealth' : detectsNow ? 'Sees stealth (Relay)' : nextDet ? 'Next level: detects stealth' : 'Needs a Relay (Lv2+) to see stealth');
    return lines;
  }

  private refreshInfo(): void {
    const s = this.session, w = s.world;
    for (const it of this.shop) this.drawShopItem(it);
    const sel: Tower | null = s.selected && s.selected.alive ? s.selected : null;
    const showType = s.buildType ?? this.hoverType;
    this.targetBtn.setVisible(!!sel && sel.def.kind !== 'support');
    this.repairBtn.setVisible(!!sel);
    this.upgradeBtn.setVisible(!!sel);
    this.sellBtn.setVisible(!!sel);
    this.hpBar.clear();

    if (sel) {
      const cur = w.stats(sel);
      const upCost = w.upgradeCost(sel);
      const next = upCost !== null ? sel.def.levels[sel.level + 1] : undefined;
      this.infoTitle.setText(`${sel.def.name}  •  Lv ${sel.level + 1}`);
      // HP bar
      const y = this.infoTitle.y + 26, pct = sel.hp / sel.maxHp;
      this.hpBar.fillStyle(0x000000, 0.5); this.hpBar.fillRoundedRect(X0, y, INNER, 14, 4);
      this.hpBar.fillStyle(pct > 0.6 ? 0x5ec8ff : pct > 0.3 ? 0xffb347 : 0xff4d4d); this.hpBar.fillRoundedRect(X0, y, Math.max(4, INNER * pct), 14, 4);
      const buffs: string[] = [];
      if (sel.buffDamage > 0) buffs.push(`+${Math.round(sel.buffDamage * 100)}% dmg`);
      if (sel.buffRate > 0) buffs.push(`+${Math.round(sel.buffRate * 100)}% rate`);
      if (sel.stun > 0) buffs.push('EMP: disabled');
      this.infoBody.setY(y + 20).setText([
        `HP ${Math.ceil(sel.hp)} / ${Math.round(sel.maxHp)}${next ? `  (→ ${Math.round(sel.maxHp * next.hp / cur.hp)})` : ''}`,
        ...this.statLines(sel.def, cur, next, sel.detects),
        `Kills ${sel.kills}   Damage ${Math.round(sel.damageDealt)}${buffs.length ? `   ${buffs.join(', ')}` : ''}`,
      ]);
      this.targetBtn.setLabel(`${TARGET_LABELS[sel.mode]} (T)`);
      const rc = w.repairCost(sel);
      this.repairBtn.setLabel(rc > 0 ? `$${rc}` : 'Full HP').setEnabled(rc > 0 && w.economy.canAfford(rc));
      if (upCost === null) this.upgradeBtn.setLabel('Max level').setEnabled(false);
      else this.upgradeBtn.setLabel(`Upgrade $${upCost}`).setEnabled(w.economy.canAfford(upCost));
      this.sellBtn.setLabel(`Sell $${w.sellValue(sel)}`);
    } else if (showType) {
      const def = TOWERS[showType];
      this.infoTitle.setText(`${def.name}  •  ${def.role}`);
      const hint = s.buildType ? (this.sys.game.device.input.touch ? 'Tap a tile to preview, tap again to build.' : 'Click a tile to build. Right-click or Esc to cancel.') : '';
      this.infoBody.setY(this.infoTitle.y + 24).setText([def.description, `HP ${Math.round(def.levels[0].hp * TOWER_COMBAT.towerHpMul)}`, ...this.statLines(def, def.levels[0]), '', hint]);
    } else {
      this.infoBody.setY(this.infoTitle.y + 24);
      const n = w.wave + 1;
      if (n > w.totalWaves) {
        this.infoTitle.setText('Final wave!');
        this.infoBody.setText(['Destroy every enemy on the field to win.', '', `${w.enemies.length} enemies remaining`]);
      } else {
        const wave = WAVES[n - 1];
        this.infoTitle.setText(`Next: wave ${n}/${w.totalWaves}${wave.title ? ` • ${wave.title}` : ''}`);
        const counts = new Map<EnemyId, number>();
        for (const grp of wave.groups) counts.set(grp.enemy, (counts.get(grp.enemy) ?? 0) + grp.count);
        const lines = [...counts].map(([id, c]) => { const e = ENEMIES[id]; return `${e.name} x${c}${e.tag ? `  • ${e.tag}` : ''}`; });
        const warn: string[] = [];
        if ([...counts.keys()].some((id) => ENEMIES[id].stealth)) warn.push('! Stealth: you need a Marksman or a Lv2 Relay.');
        if ([...counts.keys()].some((id) => ENEMIES[id].attack)) warn.push('! Some enemies attack towers. Repair or spread out.');
        this.infoBody.setText([...lines, '', ...warn, ...(w.wave === 0 ? ['Pick a tower and place it near the road,', 'then press Start Wave (Space).'] : [])]);
      }
    }
  }

  update(_t: number, delta: number): void {
    const w = this.session.world, l = this.last;
    // Selected tower HP changes from repairs and buffs without other events.
    this.tick += delta;
    if (this.tick > 400) { this.tick = 0; if (this.session.selected || w.wave >= w.totalWaves) this.refreshInfo(); }
    const gold = w.economy.gold, lives = w.economy.lives, wave = w.wave, canStart = w.canStartWave(), enemies = w.enemies.length;
    if (gold !== l.gold) { this.goldText.setText(`$${gold}`); this.refreshInfo(); }
    if (lives !== l.lives) {
      this.livesText.setText(`${lives}`).setColor(lives <= 5 ? COLORS.bad : COLORS.text);
      if (l.lives >= 0) this.tweens.add({ targets: this.livesText, scale: 1.3, duration: 90, yoyo: true });
    }
    if (wave !== l.wave) this.waveText.setText(`${Math.min(wave, w.totalWaves)}/${w.totalWaves}`);
    if (canStart !== l.canStart || wave !== l.wave || (enemies > 0) !== (l.enemies > 0)) {
      if (wave === 0 && canStart) this.waveBtn.setLabel('Start Wave');
      else if (canStart) {
        const bonus = w.earlyBonusNow();
        this.waveBtn.setLabel(bonus > 0 ? `Next Wave +$${bonus}` : `Start Wave ${wave + 1}`);
      } else this.waveBtn.setLabel(wave >= w.totalWaves ? 'Final wave' : 'Wave incoming');
      this.waveBtn.setEnabled(canStart).setActiveState(canStart && enemies === 0);
    }
    if (wave !== l.wave && !this.session.selected && !this.session.buildType) this.refreshInfo();
    Object.assign(l, { gold, lives, wave, canStart, enemies });
  }
}
