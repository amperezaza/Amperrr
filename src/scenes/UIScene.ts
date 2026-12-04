import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { DIFFICULTIES, GAME_HEIGHT, PANEL_CANVAS_WIDTH, PANEL_WIDTH, PANEL_X } from '../config/game';
import { CANVAS_WIDTH, PHONE } from '../config/screen';
import { PANEL_PHONE_W } from '../ui/phone';
import { TOWERS, type TowerId } from '../config/towers';
import { ABILITIES, abilityFor } from '../config/abilities';
import type { Session } from '../core/session';
import { PATH_COLORS } from '../render/textures';
import type { Tower } from '../sim/types';
import { TARGET_LABELS } from '../sim/types';
import { computeStats, describeStats, LOCK_TIER, MAX_TIER, nextUpgrade, statDiff, upgradeStatus } from '../sim/upgrades';
import { Button } from '../ui/Button';
import { isUnlocked, TOWER_PRICES, TOWER_RANKS } from '../core/meta';
import { COLORS, text } from '../ui/theme';
import { Tutorial, wantsTutorial, type Spot } from '../ui/Tutorial';
import type { GameScene } from './GameScene';

/**
 * Phones: the panel gets the extra width of a wide screen and is zoomed in (about 1.5x), so it is laid out
 * wide and short instead: the two upgrade cards sit side by side and the controls are anchored to the bottom.
 */
const PH = PHONE && PANEL_CANVAS_WIDTH >= 440;
const ZOOM = PH ? Math.min(1.5, PANEL_CANVAS_WIDTH / PANEL_PHONE_W) : 1;
/** Panel size in the panel's own (zoomed) units. */
const PW = PH ? PANEL_CANVAS_WIDTH / ZOOM : PANEL_WIDTH;
const VH = GAME_HEIGHT / ZOOM;
const PAD = 10;
const X0 = PANEL_X + PAD;
const INNER = PW - PAD * 2;
const COLS_SHOP = 5;
const CELL_W = (INNER - 4 * (COLS_SHOP - 1)) / COLS_SHOP;
const CELL_H = 62;
const SHOP_Y = PH ? 70 : 76;
const INFO_Y = SHOP_Y + 2 * (CELL_H + 4) + 6; // ~214
/** Selected-tower view (the shop hides to make room): header, then the two paths (stacked, or side by side on phones). */
const SEL_Y = SHOP_Y;
const CARD_Y = SEL_Y + (PH ? 74 : 82);
const CARD_W = PH ? (INNER - 8) / 2 : INNER;
const CARD_GAP = 6;
/** Bottom row: wave, All, speed, pause. */
const BAR_Y = PH ? VH - 31 : 674;
/** Quick tower bar shown while a tower is selected, so you can build without closing the upgrade view. */
const QUICK_H = 38;
const QUICK_Y = PH ? BAR_Y - 27 - 5 - QUICK_H : 603;
/** Target / ability / sell row, and the kills line (under the row normally, above it on phones). */
const BTN_Y = PH ? QUICK_Y - 5 - 18 : CARD_Y + 2 * 188 + CARD_GAP + 22;
const FOOT_Y = PH ? BTN_Y - 18 - 17 : BTN_Y + 24;
const CARD_H = PH ? FOOT_Y - 3 - CARD_Y : 188;
const cardPos = (p: 0 | 1) => (PH ? { x: X0 + p * (CARD_W + 8), y: CARD_Y } : { x: X0, y: CARD_Y + p * (CARD_H + CARD_GAP) });
/** Font size: a notch bigger on phones for the smallest text. */
const fs = (n: number, phone = n + 1) => (PH ? phone : n);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

interface ShopItem { id: TowerId; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text; x: number; y: number; hovered: boolean }
interface PathCard {
  p: 0 | 1; x: number; y: number; bg: Phaser.GameObjects.Graphics; pips: Phaser.GameObjects.Graphics;
  title: Phaser.GameObjects.Text; next: Phaser.GameObjects.Text; desc: Phaser.GameObjects.Text; diff: Phaser.GameObjects.Text; cost: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone; hovered: boolean;
}

/** Right-hand side panel: stats, tower shop, selected tower with its two upgrade paths, and wave controls. */
export class UIScene extends Phaser.Scene {
  private session!: Session;
  private game_!: GameScene;
  private livesText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private shop: ShopItem[] = [];
  private shopLayer!: Phaser.GameObjects.Container;
  private quickLayer!: Phaser.GameObjects.Container;
  private quick: { id: TowerId; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text; x: number; w: number }[] = [];
  private closeBtn!: Button;
  private cards: PathCard[] = [];
  private infoTitle!: Phaser.GameObjects.Text;
  private infoTiers!: Phaser.GameObjects.Text;
  private infoBody!: Phaser.GameObjects.Text;
  private infoFoot!: Phaser.GameObjects.Text;
  private hpBar!: Phaser.GameObjects.Graphics;
  private targetBtn!: Button;
  private sellBtn!: Button;
  private abilityBtn!: Button;
  private waveBtn!: Button;
  private lastTimer = -2;
  private speedBtn!: Button;
  private allBtn!: Button;
  private hoverType: TowerId | null = null;
  /** Touch: first tap on a path card previews it, second tap buys. */
  private armed: 0 | 1 | null = null;
  private last = { gold: -1, lives: -1, wave: -1, canStart: false, enemies: -1 };
  private tick = 0;
  private coopText: Phaser.GameObjects.Text | null = null;
  private lastPartnerGold = -1;
  private tutorial: Tutorial | null = null;

  constructor() { super('UI'); }

  init(data: { session: Session }): void {
    this.session = data.session;
    this.shop = [];
    this.cards = [];
    this.hoverType = null;
    this.armed = null;
    this.last = { gold: -1, lives: -1, wave: -1, canStart: false, enemies: -1 };
    this.coopText = null;
    this.lastPartnerGold = -1;
    this.tutorial = null;
  }

  create(): void {
    this.game_ = this.scene.get('Game') as GameScene;
    // On a widened canvas the panel gets its own camera over the right-hand strip (zoomed on phones).
    const cam = this.cameras.main, ownView = CANVAS_WIDTH !== PANEL_X + PANEL_WIDTH;
    if (ownView) {
      cam.setViewport(PANEL_X, 0, PANEL_CANVAS_WIDTH, GAME_HEIGHT).setZoom(ZOOM).setBackgroundColor(COLORS.bg);
      cam.centerOn(PANEL_X + PW / 2, VH / 2);
    }
    const g = this.add.graphics();
    g.fillStyle(COLORS.bg); g.fillRect(PANEL_X, 0, PW, VH);
    g.fillStyle(0x000000, 0.4); g.fillRect(PANEL_X, 0, 4 / ZOOM, VH);

    text(this, X0, 6, 'IRONLINE', 19, COLORS.gold, { fontStyle: 'bold' });
    text(this, PANEL_X + PW - PAD, 6, this.session.map.name, 13, COLORS.muted).setOrigin(1, 0);
    text(this, PANEL_X + PW - PAD, 22, DIFFICULTIES[this.session.difficulty].name + (this.session.online ? ' co-op' : ''), 12, '#7d86a8').setOrigin(1, 0);
    if (this.session.online) this.coopText = text(this, X0 + 112, 11, '', 12, '#5ec8ff', { fontStyle: 'bold' });

    const sy = 50;
    // Stats strip: lives, cash and wave sit on one tinted bar.
    g.fillStyle(0x0b0e18, 0.55); g.fillRoundedRect(X0 - 2, sy - 13, INNER + 4, 28, 9);
    g.lineStyle(1, COLORS.border, 0.6); g.strokeRoundedRect(X0 - 2, sy - 13, INNER + 4, 28, 9);
    const stat = (x: number, icon: string) => { this.add.image(x + 12, sy, icon); return text(this, x + 28, sy, '', 19, COLORS.text, { fontStyle: 'bold' }).setOrigin(0, 0.5); };
    this.livesText = stat(X0, 'icon-heart');
    this.goldText = stat(X0 + (PH ? 116 : 86), 'icon-coin');
    this.waveText = stat(X0 + (PH ? 260 : 200), 'icon-wave');

    this.shopLayer = this.add.container(0, 0);
    this.session.loadout.forEach((id, i) => this.makeShopItem(id, X0 + (i % COLS_SHOP) * (CELL_W + 4), SHOP_Y + Math.floor(i / COLS_SHOP) * (CELL_H + 4), i));
    this.makeQuickBar();

    this.infoTitle = text(this, X0, INFO_Y, '', 16, COLORS.text, { fontStyle: 'bold' });
    this.infoTiers = text(this, X0 + INNER, INFO_Y + 2, '', 13, COLORS.muted, { fontStyle: 'bold' }).setOrigin(1, 0);
    this.hpBar = this.add.graphics();
    this.infoBody = text(this, X0, INFO_Y + 22, '', fs(11, 12), COLORS.muted, { lineSpacing: 2, wordWrap: { width: INNER } });
    this.infoFoot = text(this, X0, FOOT_Y, '', fs(12, 13), '#8a93b5', { wordWrap: { width: INNER } });
    for (const p of [0, 1] as const) this.makeCard(p, cardPos(p).x, cardPos(p).y);
    this.closeBtn = new Button(this, X0 + INNER - 20, SEL_Y + 14, '✕', () => this.session.select(null), { width: 40, height: 30, fontSize: 16, color: 0x34405f });

    const by = BTN_Y, sideW = PH ? 112 : 96;
    this.targetBtn = new Button(this, X0 + sideW / 2, by, 'Target', () => this.game_.cycleTargeting(), { width: sideW, height: 36, fontSize: 13, color: 0x34405f, icon: 'icon-target', iconScale: 0.7 });
    this.sellBtn = new Button(this, X0 + INNER - sideW / 2, by, 'Sell', () => this.game_.sellSelected(), { width: sideW, height: 36, fontSize: 13, color: 0x7a3c46, icon: 'icon-sell', iconScale: 0.7 });
    this.abilityBtn = new Button(this, X0 + INNER / 2, by, 'Ability', () => this.game_.useAbility(), { width: INNER - sideW * 2 - 12, height: 36, fontSize: fs(12, 13), color: 0x8a5a1a, icon: 'icon-bolt', iconScale: 0.6 });

    const cy = BAR_Y;
    // Wave, All, speed and pause share the bottom row (wider buttons on phones).
    const bw = PH ? [INNER - 30 - 82 - 66 - 46, 82, 66, 46] : [136, 64, 52, 38], gap = PH ? 10 : (INNER - 290) / 3;
    const bx = (i: number) => X0 + bw.slice(0, i).reduce((a, b) => a + b + gap, 0) + bw[i] / 2;
    this.waveBtn = new Button(this, bx(0), cy, 'Start Wave', () => this.game_.startWave(), { width: bw[0], height: 54, fontSize: fs(14, 16), color: 0xb5652b, icon: 'icon-play', iconScale: 0.7 });
    // Fires every ready ability at once (V key).
    this.allBtn = new Button(this, bx(1), cy, 'All', () => this.game_.useAllAbilities(), { width: bw[1], height: 54, fontSize: fs(13, 15), color: 0x8a5a1a, icon: 'icon-bolt', iconScale: 0.75 });
    this.speedBtn = new Button(this, bx(2), cy, '1x', () => this.session.cycleSpeed(), { width: bw[2], height: 54, fontSize: 15, icon: 'icon-speed', iconScale: 0.55 });
    new Button(this, bx(3), cy, '', () => this.game_.pauseGame(), { width: bw[3], height: 54, icon: 'icon-pause', iconScale: 0.8 });

    this.session.on('build', this.refreshInfo, this);
    this.session.on('select', () => { this.armed = null; this.refreshInfo(); }, this);
    this.session.on('speed', (s: number) => this.speedBtn.setLabel(`${s}x`).setActiveState(s > 1));
    this.input.on('pointerdown', () => sfx.unlock());
    this.refreshInfo();
    if (wantsTutorial(this.session)) {
      // The tutorial draws over the map too, so with the panel's own camera it gets a full-screen camera of its own.
      const before = new Set(this.children.list);
      const overlay = ownView ? this.cameras.add(0, 0, CANVAS_WIDTH, GAME_HEIGHT) : null;
      overlay?.ignore([...before]);
      this.tutorial = new Tutorial({
        scene: this, session: this.session,
        shopSpot: () => this.onScreen({ x: X0, y: SHOP_Y, w: CELL_W, h: CELL_H }),
        waveSpot: () => this.onScreen({ x: X0, y: cy - 27, w: bw[0], h: 54 }),
        cardsSpot: () => this.onScreen(PH ? { x: X0, y: CARD_Y, w: INNER, h: CARD_H } : { x: X0, y: CARD_Y, w: CARD_W, h: CARD_H * 2 + CARD_GAP }),
        screen: (x, y) => this.game_.screenOf(x, y),
        scale: PH ? 1.4 : 1,
      });
      if (overlay) cam.ignore(this.children.list.filter((o) => !before.has(o)));
    }
  }

  /** A rectangle in panel units to canvas pixels (they differ when the panel has its own zoomed camera). */
  private onScreen(r: Spot): Spot {
    const cam = this.cameras.main;
    if (cam.x === 0 && cam.zoom === 1) return r;
    const sx = (x: number) => cam.x + (x - cam.worldView.x) * cam.zoom, sy = (y: number) => cam.y + (y - cam.worldView.y) * cam.zoom;
    return { x: sx(r.x), y: sy(r.y), w: r.w * cam.zoom, h: r.h * cam.zoom };
  }

  // ------------------------------------------------------------------ shop

  private makeShopItem(id: TowerId, x: number, y: number, index: number): void {
    const def = TOWERS[id];
    const L = this.shopLayer;
    const bg = this.add.graphics();
    const cx = x + CELL_W / 2;
    L.add(bg);
    L.add(this.add.image(cx, y + 30, 'base-0-0').setScale(0.55));
    L.add(this.add.image(cx, y + 29, `head-${id}-0`).setScale(0.55).setRotation(-Math.PI / 2));
    if (!PH) L.add(text(this, x + 4, y + 2, `${(index + 1) % 10}`, 10, '#5d6788')); // key number (no keyboard on phones)
    const cost = text(this, x + CELL_W - 4, y + 2, `$${def.cost}`, fs(11, 13), COLORS.good, { fontStyle: 'bold' }).setOrigin(1, 0);
    L.add(cost);
    L.add(text(this, cx, y + CELL_H - 3, def.name.split(' ')[0], fs(10, 12), COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5, 1));
    if (!isUnlocked(id)) {
      L.add(this.add.rectangle(x, y, CELL_W, CELL_H, 0x0b0e18, 0.72).setOrigin(0));
      L.add(text(this, cx, y + 26, 'LOCKED', fs(10, 12), COLORS.gold, { fontStyle: 'bold' }).setOrigin(0.5));
      cost.setVisible(false);
    }
    const zone = this.add.zone(x, y, CELL_W, CELL_H).setOrigin(0).setInteractive({ useHandCursor: true });
    L.add(zone);
    const item: ShopItem = { id, bg, cost, x, y, hovered: false };
    zone.on('pointerover', () => { item.hovered = true; this.hoverType = id; this.drawShopItem(item); this.refreshInfo(); });
    zone.on('pointerout', () => { item.hovered = false; if (this.hoverType === id) this.hoverType = null; this.drawShopItem(item); this.refreshInfo(); });
    zone.on('pointerup', () => {
      sfx.unlock();
      if (!isUnlocked(id)) { sfx.play('error'); this.hoverType = id; this.refreshInfo(); return; }
      if (!this.session.world.economy.canAfford(def.cost) && this.session.buildType !== id) { sfx.play('error'); this.hoverType = id; this.refreshInfo(); return; }
      sfx.play('click');
      this.session.setBuild(id);
    });
    this.shop.push(item);
    this.drawShopItem(item);
  }

  /** A small row of the loadout towers under the upgrade view. Tapping one starts building it right away. */
  private makeQuickBar(): void {
    const L = this.quickLayer = this.add.container(0, 0).setVisible(false);
    const ids = this.session.loadout, n = Math.max(1, ids.length);
    const w = Math.min(PH ? 64 : 52, (INNER - 4 * (n - 1)) / n), left = X0 + (INNER - (n * w + 4 * (n - 1))) / 2;
    ids.forEach((id, i) => {
      const x = left + i * (w + 4), cx = x + w / 2;
      const bg = this.add.graphics();
      L.add(bg);
      L.add(this.add.image(cx, QUICK_Y + 16, 'base-0-0').setScale(0.36));
      L.add(this.add.image(cx, QUICK_Y + 15, `head-${id}-0`).setScale(0.36).setRotation(-Math.PI / 2));
      const cost = text(this, cx, QUICK_Y + QUICK_H - 2, `$${TOWERS[id].cost}`, fs(10, 12), COLORS.good, { fontStyle: 'bold' }).setOrigin(0.5, 1);
      L.add(cost);
      if (!isUnlocked(id)) L.add(this.add.rectangle(x, QUICK_Y, w, QUICK_H, 0x0b0e18, 0.72).setOrigin(0));
      const zone = this.add.zone(x, QUICK_Y, w, QUICK_H).setOrigin(0).setInteractive({ useHandCursor: true });
      L.add(zone);
      zone.on('pointerup', () => {
        sfx.unlock();
        if (!this.quickLayer.visible) return;
        if (!isUnlocked(id) || !this.session.world.economy.canAfford(TOWERS[id].cost)) { sfx.play('error'); return; }
        sfx.play('click');
        this.session.setBuild(id); // closes the upgrade view and arms the tower for placing
      });
      this.quick.push({ id, bg, cost, x, w });
    });
  }

  private drawQuickBar(): void {
    for (const q of this.quick) {
      const afford = this.session.world.economy.canAfford(TOWERS[q.id].cost);
      q.bg.clear();
      q.bg.fillStyle(COLORS.panel, afford ? 1 : 0.55); q.bg.fillRoundedRect(q.x, QUICK_Y, q.w, QUICK_H, 6);
      q.bg.lineStyle(1.5, COLORS.border, 0.7); q.bg.strokeRoundedRect(q.x, QUICK_Y, q.w, QUICK_H, 6);
      q.cost.setColor(afford ? COLORS.good : COLORS.bad);
    }
  }

  private drawShopItem(it: ShopItem): void {
    const afford = this.session.world.economy.canAfford(TOWERS[it.id].cost);
    const active = this.session.buildType === it.id;
    const g = it.bg;
    g.clear();
    g.fillStyle(active ? 0x3a4670 : it.hovered ? 0x2c3554 : COLORS.panel, afford || active ? 1 : 0.55);
    g.fillRoundedRect(it.x, it.y, CELL_W, CELL_H, 7);
    g.lineStyle(2, active ? COLORS.accent : COLORS.border, active ? 1 : 0.6);
    g.strokeRoundedRect(it.x, it.y, CELL_W, CELL_H, 7);
    it.cost.setColor(afford ? COLORS.good : COLORS.bad);
  }

  // ------------------------------------------------------------------ path cards

  private makeCard(p: 0 | 1, x: number, y: number): void {
    const bg = this.add.graphics();
    const pips = this.add.graphics();
    // Phones: narrower side-by-side cards, so the tier pips get their own row under the path name.
    const ix = x + (PH ? 8 : 10), w = CARD_W - (PH ? 16 : 20);
    const title = text(this, ix, y + 8, '', fs(15, 14), hex(PATH_COLORS[p]), { fontStyle: 'bold', wordWrap: { width: w } });
    const next = text(this, ix, y + (PH ? 46 : 32), '', fs(16, 14), COLORS.text, { fontStyle: 'bold', wordWrap: { width: w } });
    const desc = text(this, ix, y + 54, '', fs(13, 12), '#c9cfe3', { wordWrap: { width: w }, lineSpacing: 2 });
    const diff = text(this, ix, y + 100, '', fs(13, 12), COLORS.good, { wordWrap: { width: w }, lineSpacing: 2 });
    const cost = text(this, x + CARD_W / 2, y + CARD_H - 21, '', fs(16, 15), COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5);
    const zone = this.add.zone(x, y, CARD_W, CARD_H).setOrigin(0).setInteractive({ useHandCursor: true });
    const card: PathCard = { p, x, y, bg, pips, title, next, desc, diff, cost, zone, hovered: false };
    zone.on('pointerover', () => { card.hovered = true; this.refreshInfo(); });
    zone.on('pointerout', () => { card.hovered = false; this.refreshInfo(); });
    zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      sfx.unlock();
      const sel = this.session.selected;
      if (!sel) return;
      // On touch, the first tap arms the card so a stray tap can't spend cash.
      if (ptr.wasTouch && this.armed !== p && this.session.world.canUpgrade(sel, p) === 'ok') { this.armed = p; sfx.play('click'); this.refreshInfo(); return; }
      this.armed = null;
      this.game_.upgradeSelected(p);
      this.refreshInfo();
    });
    this.cards.push(card);
  }

  /** One upgrade path: name and progress, the next tier in plain words, what changes, and the price. */
  private drawCard(c: PathCard, sel: Tower): void {
    const w = this.session.world, def = sel.def, path = def.paths[c.p], tier = sel.tiers[c.p];
    const status = upgradeStatus(sel.tiers, c.p);
    const check = w.canUpgrade(sel, c.p);
    const color = PATH_COLORS[c.p];
    const armed = this.armed === c.p;
    const y = c.y;
    const g = c.bg;
    g.clear();
    g.fillStyle(armed ? 0x34405f : c.hovered && check === 'ok' ? 0x283049 : COLORS.panel, status === 'locked' ? 0.6 : 1);
    g.fillRoundedRect(c.x, y, CARD_W, CARD_H, 10);
    g.lineStyle(2, armed ? 0xffffff : color, status === 'ok' ? 0.9 : 0.35);
    g.strokeRoundedRect(c.x, y, CARD_W, CARD_H, 10);
    // Buy strip
    g.fillStyle(check === 'ok' ? (c.p === 0 ? 0x8a4f22 : 0x235f86) : 0x262b3d, 1);
    g.fillRoundedRect(c.x + 6, y + CARD_H - 40, CARD_W - 12, 34, 8);

    c.title.setText(`${PH ? '' : 'Path '}${c.p === 0 ? 'A' : 'B'}: ${path.name}`);
    // Tier pips on the right; the lock line sits after tier 2.
    const pg = c.pips;
    pg.clear();
    const otherHigh = sel.tiers[1 - c.p] > LOCK_TIER;
    const step = PH ? 22 : 24, pw = step - 4;
    const px0 = PH ? c.x + 8 : c.x + CARD_W - 10 - MAX_TIER * 24, py0 = PH ? y + 30 : y + 12;
    for (let i = 0; i < MAX_TIER; i++) {
      const px = px0 + i * step, py = py0;
      const owned = i < tier, locked = otherHigh && i >= LOCK_TIER;
      pg.fillStyle(owned ? color : locked ? 0x3a2a30 : 0x2a3048); pg.fillRoundedRect(px, py, pw, 10, 3);
      if (locked) { pg.lineStyle(1.5, 0xff6b7f, 0.9); pg.lineBetween(px + 2, py + 1, px + pw - 2, py + 9); }
    }
    pg.lineStyle(2, 0xffffff, 0.35); pg.lineBetween(px0 + LOCK_TIER * step - 2, py0 - 4, px0 + LOCK_TIER * step - 2, py0 + 14);

    const ability = ABILITIES[sel.type]?.[c.p] ?? null;
    const up = nextUpgrade(def, sel.tiers, c.p);
    // Phones: the description starts under the (maybe two-line) tier name and is cut to fit above the buy strip.
    const fitDesc = () => {
      if (!PH) return;
      c.desc.setY(c.next.y + c.next.height + 3);
      c.desc.setMaxLines(Math.max(1, Math.floor((y + CARD_H - 44 - c.desc.y) / 16)));
    };
    if (status === 'max' || !up) {
      c.next.setText('Path complete');
      c.desc.setText(path.tiers.map((t, i) => `${i + 1}. ${t.name}`).join('\n')); fitDesc();
      c.diff.setText('');
      c.cost.setText('MAXED').setColor(COLORS.muted);
      return;
    }
    c.next.setText(`Tier ${tier + 1}: ${up.name}`);
    const unlocks = ability && tier + 1 === 3 && sel.tiers[1 - c.p] < 3 ? `\nUnlocks ability ${ability.name}: ${ability.desc}` : !ability && tier + 1 === 3 ? '\n(No ability on this path.)' : '';
    c.desc.setText(up.desc + unlocks); fitDesc();
    if (check === 'owner') { c.diff.setText(''); c.cost.setText('Partner’s tower').setColor(COLORS.muted); return; }
    if (status === 'locked') {
      c.desc.setText(`Locked. Path ${c.p === 0 ? 'B' : 'A'} is past tier ${LOCK_TIER}, and only one path can go higher.`); fitDesc();
      c.diff.setText('');
      c.cost.setText(`Locked  $${up.cost}`).setColor(COLORS.bad);
      return;
    }
    const before = sel.stats;
    const after = computeStats(def, c.p === 0 ? [tier + 1, sel.tiers[1]] : [sel.tiers[0], tier + 1]);
    const warn = tier + 1 === LOCK_TIER + 1 ? [`Locks path ${c.p === 0 ? 'B' : 'A'} at tier ${LOCK_TIER}`] : [];
    // What changes, without the HP line (it changes on every tier and crowds the card).
    const top = c.desc.y + c.desc.height + 6, room = Math.max(0, Math.floor((y + CARD_H - 44 - top) / (PH ? 16 : 17)));
    const lines = [...statDiff(before, after).filter((l) => !l.startsWith('HP ')), ...warn];
    c.diff.setY(top).setText(lines.slice(0, room).join('\n')).setColor(COLORS.good);
    const label = armed ? `Tap again to buy  $${up.cost}` : `Buy  $${up.cost}`;
    c.cost.setText(label).setColor(check === 'gold' ? '#ff9aa8' : COLORS.text);
  }

  // ------------------------------------------------------------------ info

  /** Ability button: name when ready, a countdown while cooling down. */
  private updateAbilityBtn(): void {
    const s = this.session, t = s.selected;
    if (!t || !t.alive || t.owner !== s.me || !s.world.hasAbility(t)) return;
    const name = abilityFor(t.type, t.tiers)?.def.name ?? '';
    const ready = t.abilityCd <= 0;
    this.abilityBtn.setLabel(ready ? (PH ? name : `${name} (R)`) : t.abilityCd > 900 ? '…' : `${name} ${Math.ceil(t.abilityCd)}s`);
    this.abilityBtn.setEnabled(ready);
    this.abilityBtn.setActiveState(t.boost > 0);
  }

  private refreshInfo(): void {
    const s = this.session, w = s.world;
    for (const it of this.shop) this.drawShopItem(it);
    const sel: Tower | null = s.selected && s.selected.alive ? s.selected : null;
    const showType = s.buildType ?? this.hoverType;
    const mine = !!sel && sel.owner === s.me;
    this.targetBtn.setVisible(mine && sel!.def.kind !== 'support' && sel!.def.kind !== 'income' && sel!.def.kind !== 'summon');
    this.sellBtn.setVisible(mine);
    this.abilityBtn.setVisible(mine && w.hasAbility(sel!));
    this.updateAbilityBtn();
    for (const c of this.cards) for (const o of [c.bg, c.pips, c.title, c.next, c.desc, c.diff, c.cost]) o.setVisible(!!sel);
    this.shopLayer.setVisible(!sel);
    this.quickLayer.setVisible(!!sel);
    for (const o of this.quickLayer.list) { const z = o as Phaser.GameObjects.Zone; if (z.input) z.input.enabled = !!sel; }
    if (sel) this.drawQuickBar();
    for (const o of this.shopLayer.list) { const z = o as Phaser.GameObjects.Zone; if (z.input) z.input.enabled = !sel; }
    this.closeBtn.setVisible(!!sel);
    this.infoTitle.setY(sel ? SEL_Y : INFO_Y).setFontSize(sel ? 18 : 16);
    this.infoTiers.setY(sel ? SEL_Y + 3 : INFO_Y + 2).setX(sel ? X0 + INNER - 48 : X0 + INNER);
    this.infoBody.setFontSize(sel ? 12 : fs(11, 12)).setMaxLines(PH && sel ? 2 : 0);
    for (const c of this.cards) { c.zone.setVisible(!!sel); if (c.zone.input) c.zone.input.enabled = !!sel; if (!sel) c.hovered = false; }
    this.hpBar.clear();
    this.infoTiers.setText('');
    this.infoFoot.setText('');

    if (sel) {
      this.infoTitle.setText(sel.def.name + (s.online ? (mine ? '  (yours)' : '  (partner’s)') : ''));
      this.infoTiers.setText(`${sel.tiers[0]}-${sel.tiers[1]}`).setColor(sel.tiers[0] > LOCK_TIER ? hex(PATH_COLORS[0]) : sel.tiers[1] > LOCK_TIER ? hex(PATH_COLORS[1]) : COLORS.muted);
      const y = SEL_Y + 28, pct = sel.hp / sel.maxHp;
      this.hpBar.fillStyle(0x000000, 0.5); this.hpBar.fillRoundedRect(X0, y, INNER, 12, 4);
      this.hpBar.fillStyle(pct > 0.6 ? 0x5ec8ff : pct > 0.3 ? 0xffb347 : 0xff4d4d); this.hpBar.fillRoundedRect(X0, y, Math.max(4, INNER * pct), 12, 4);
      const buffs: string[] = [];
      if (sel.buffDamage > 0) buffs.push(`+${Math.round(sel.buffDamage * 100)}% dmg`);
      if (sel.buffRate > 0) buffs.push(`+${Math.round(sel.buffRate * 100)}% rate`);
      if (sel.buffRange > 0) buffs.push(`+${Math.round(sel.buffRange * 100)}% range`);
      if (sel.buffArmor > 0) buffs.push(`-${Math.round(sel.buffArmor * 100)}% dmg taken`);
      if (sel.detects && !sel.stats.detect) buffs.push('sees stealth');
      if (sel.empImmune) buffs.push('stun-proof');
      if (sel.stun > 0) buffs.push('STUNNED');
      // Two short lines: HP and the main numbers, then buffs.
      const main = describeStats(sel.stats, sel.def.kind).slice(0, buffs.length ? 3 : 5);
      this.infoBody.setY(y + 14).setText([
        `HP ${Math.ceil(sel.hp)}/${Math.round(sel.maxHp)}  •  ${main.join('  •  ')}`,
        buffs.length ? `Relay: ${buffs.join(', ')}` : '',
      ].filter(Boolean).join('\n'));
      for (const c of this.cards) this.drawCard(c, sel);
      this.targetBtn.setLabel(PH ? TARGET_LABELS[sel.mode] : `${TARGET_LABELS[sel.mode]} (T)`);
      this.sellBtn.setLabel(`Sell $${w.sellValue(sel)}`);
      const record = sel.def.kind === 'income' ? `Made $${sel.earned}` : `Kills ${sel.kills}  •  Damage ${Math.round(sel.damageDealt)}`
        + (sel.def.kind === 'summon' ? `  •  Units out ${w.units.filter((u) => u.tower === sel).length}/${sel.stats.unitMax}${sel.home < 0 && !this.session.isGuest ? '  •  No road in range!' : ''}` : '');
      const tip = sel.heli ? (mine ? '  •  Tap the map to fly it.' : '') : '';
      this.infoFoot.setText((mine ? record : `${record}  •  Partner’s tower`) + tip);
    } else if (showType) {
      const def = TOWERS[showType];
      const st = computeStats(def, [0, 0]);
      this.infoTitle.setText(def.name);
      this.infoTiers.setText(`$${def.cost}`).setColor(w.economy.canAfford(def.cost) ? COLORS.good : COLORS.bad);
      if (!isUnlocked(def.id)) this.infoTiers.setText(`Locked: rank ${TOWER_RANKS[def.id] ?? 1} + ${TOWER_PRICES[def.id] ?? 0} coins`).setColor(COLORS.gold);
      const hint = s.buildType ? (this.sys.game.device.input.touch ? 'Tap a tile to preview, tap again to build.' : 'Click a tile to build. Right-click or Esc to cancel.') : '';
      const paths = def.paths.map((p, i) => `${i === 0 ? 'A' : 'B'} ${p.name}: ${p.blurb}` + (PH ? '' : `\n   ${p.tiers.map((t) => t.name).join(' › ')}`));
      // Phones have less room: the build hint goes first and the tier lists and spacer lines are left out.
      const lines = [
        ...(PH && hint ? [hint] : []),
        ...(isUnlocked(def.id) ? [] : ['Unlock it in the Armory from the main menu.', '']),
        `${def.role}${def.limit ? `  •  Limit ${w.countOwned(def.id)}/${def.limit}` : ''}`,
        `Strong vs: ${def.strong}`,
        `Weak vs: ${def.weak}`,
        ...(def.passive ? [`Passive – ${def.passive.name}: ${def.passive.desc}`] : []),
        '',
        `HP ${Math.round(st.hp * w.towerHpMul)}  •  ${describeStats(st, def.kind).join('  •  ')}`,
        '',
        'Upgrade paths (only one can pass tier 2):',
        ...paths,
        '',
        ...(PH ? [] : [hint]),
      ];
      this.infoBody.setY(INFO_Y + 22).setText((PH ? lines.filter(Boolean) : lines).join('\n'));
      if (PH) this.infoBody.setMaxLines(Math.max(1, Math.floor((BAR_Y - 33 - this.infoBody.y) / 16)));
    } else {
      this.infoBody.setY(INFO_Y + 22);
      const n = w.wave + 1;
      if (n > w.totalWaves && !w.endless) {
        this.infoTitle.setText('Final wave!');
        this.infoBody.setText(['Destroy every enemy on the field to win.', '', `${w.enemies.length} enemies remaining`].join('\n'));
      } else {
        // No preview of what is coming: you find out when the wave arrives.
        this.infoTitle.setText(w.endless ? `Next: wave ${n} (Endless)` : `Next: wave ${n}/${w.totalWaves}`);
        this.infoBody.setText([w.wave === 0 ? (PH ? 'Pick a tower and place it near the road,\nthen press Start.' : 'Pick a tower and place it near the road,\nthen press Start Wave (Space).') : 'Unknown enemies incoming. Be ready for anything.'].join('\n'));
      }
    }
  }

  update(_t: number, delta: number): void {
    this.tutorial?.update(delta / 1000);
    const w = this.session.world, l = this.last;
    // Selected tower HP changes from healing and buffs without other events.
    this.tick += delta;
    if (this.tick > 400) { this.tick = 0; if (this.session.selected || w.wave >= w.totalWaves) this.refreshInfo(); }
    const gold = w.economy.gold, lives = w.economy.lives, wave = w.wave, canStart = w.canStartWave(), enemies = w.enemies.length;
    if (gold !== l.gold) { this.goldText.setText(`$${gold}`); this.refreshInfo(); }
    if (this.coopText && this.session.partnerGold !== this.lastPartnerGold) { this.lastPartnerGold = this.session.partnerGold; this.coopText.setText(`Partner $${this.lastPartnerGold}`); }
    if (lives !== l.lives) {
      this.livesText.setText(`${lives}`).setColor(lives <= 5 ? COLORS.bad : COLORS.text);
      if (l.lives >= 0) this.tweens.add({ targets: this.livesText, scale: 1.3, duration: 90, yoyo: true });
    }
    if (wave !== l.wave) this.waveText.setText(w.endless ? `${wave}/∞` : `${Math.min(wave, w.totalWaves)}/${w.totalWaves}`);
    const timer = w.waveTimer >= 0 ? Math.ceil(w.waveTimer) : -1;
    if (canStart !== l.canStart || wave !== l.wave || (enemies > 0) !== (l.enemies > 0) || timer !== this.lastTimer) {
      if (timer !== this.lastTimer && timer >= 1 && timer <= 3) sfx.play('tick');
      this.lastTimer = timer;
      if (wave === 0 && canStart) this.waveBtn.setLabel('Start');
      else if (canStart) {
        const bonus = w.earlyBonusNow();
        // With the wave timer on, the button skips the countdown.
        if (timer >= 0) this.waveBtn.setLabel(bonus > 0 ? `${timer}s +$${bonus}` : `Skip ${timer}s`);
        else this.waveBtn.setLabel(bonus > 0 ? `Next +$${bonus}` : `Wave ${wave + 1}`);
      } else if (timer >= 0) this.waveBtn.setLabel(`Next ${timer}s`);
      else this.waveBtn.setLabel(wave >= w.totalWaves && !w.endless ? 'Final' : 'Incoming');
      this.waveBtn.setEnabled(canStart).setActiveState(canStart && enemies === 0);
    }
    {
      const ready = w.towers.some((t) => t.owner === this.session.me && w.canUseAbility(t) === 'ok');
      this.allBtn.setEnabled(ready).setActiveState(ready);
    }
    if (wave !== l.wave && !this.session.selected && !this.session.buildType) this.refreshInfo();
    Object.assign(l, { gold, lives, wave, canStart, enemies });
  }
}
