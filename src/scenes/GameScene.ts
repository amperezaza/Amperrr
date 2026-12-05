import type { AbilityKind } from '../config/abilities';
import Phaser from 'phaser';
import { sfx, type SfxName } from '../audio/Sfx';
import { COLS, MAP_WIDTH, ROWS, TILE, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { TOWERS, type TowerDef } from '../config/towers';
import { computeStats } from '../sim/upgrades';
import { isBossWave } from '../config/waves';
import { Session, type NetSetup } from '../core/session';
import { getLobby } from '../net/room';
import { encodeEvents, encodeSnapshot, type Snapshot } from '../net/snapshot';
import type { TowerId } from '../config/towers';
import type { Enemy, TargetMode, Tower } from '../sim/types';
import type { BossSkillId } from '../config/enemies';
import { settings } from '../core/storage';
import { Effects } from '../render/Effects';
import { drawMap } from '../render/MapRenderer';
import { Views } from '../render/Views';
import { FLAT, WorldGfx, type Projector } from '../render/proj';
import type { Ghost, RangeRing, Telegraph, World3D } from '../render3d/World3D';
import type { SimEvent } from '../sim/types';
import { TARGET_MODES } from '../sim/types';
import { text } from '../ui/theme';

const ABILITY_SOUND: Record<AbilityKind, SfxName> = {
  boost: 'abBoost', blast: 'abBlast', snipe: 'abSnipe', freeze: 'abFreeze', overload: 'abOverload', skyburst: 'abBlast', rally: 'abRally', airdrop: 'abAirdrop', convoy: 'deploy', mend: 'heal', barrier: 'shieldUp',
  reveal: 'abReveal', markAll: 'abMark', guard: 'abGuard', stasis: 'abStasis', bountyBoost: 'abBounty',
};
const FIRE_SOUND: Record<string, SfxName> = {
  rifle: 'rifle', gatling: 'gatling', breacher: 'breacher', mortar: 'mortar', marksman: 'marksman', cryo: 'cryo', tesla: 'tesla', railgun: 'railgun', flak: 'flak', heli: 'heli', inferno: 'breacher', howitzer: 'mortar', pulse: 'tesla', missile: 'rocket', sonic: 'cryo',
};

/** Range drawn for a tower type before it is built (aura radius for support). */
function previewRange(def: TowerDef): number { const s = computeStats(def, [0, 0]); return def.kind === 'support' ? s.auraRadius : s.range; }

/** Battlefield: owns the simulation, renders it, and handles map input. */
const SKILL_COLORS: Record<BossSkillId, number> = {
  smoke: 0x9a8cff, sappers: 0xff8a3d, warcry: 0xff5a4d, charge: 0xff3030, lockdown: 0x7fe7ff, barrier: 0x9fc8ff,
  slam: 0xb36bff, blight: 0x8fd14f, siphon: 0xffd24a, corrupt: 0xd04aff, guards: 0xffc04a, rockets: 0xff6a3d,
  overcharge: 0x6ad8ff, outpost: 0xc9a14a, vanish: 0x8a8cc0,
};

export class GameScene extends Phaser.Scene {
  session!: Session;
  private views!: Views;
  private fx!: Effects;
  private overlay!: Phaser.GameObjects.Graphics;
  /** Boss skill warnings: a ring that fills up over the wind-up, with the skill name above the boss. */
  private teleGfx!: Phaser.GameObjects.Graphics;
  /** 3D view (null in Classic 2D, or until Three.js has loaded). */
  private w3d: World3D | null = null;
  private proj: Projector = FLAT;
  /** World pixels to screen position (3D or 2D), for UI that points at the map. */
  screenOf(x: number, y: number, h = 0): { x: number; y: number } { const p = this.proj.pt(x, y, h); return { x: p.x, y: p.y }; }
  private mapLayer: Phaser.GameObjects.Image[] = [];
  private mapGround: Phaser.GameObjects.RenderTexture | null = null;
  private wOverlay!: WorldGfx;
  private wTele!: WorldGfx;
  private wGrid!: WorldGfx;
  private telegraphs: { enemy: Enemy; radius: number; color: number; t: number; dur: number; label: Phaser.GameObjects.Text }[] = [];
  private gridLayer!: Phaser.GameObjects.Graphics;
  private ghost!: Phaser.GameObjects.Image;
  private hover: { c: number; r: number } | null = null;
  /** On touch, the first tap previews a placement and the second confirms it. */
  private pendingTouch: { c: number; r: number } | null = null;
  private baseImg!: Phaser.GameObjects.Image;
  private banner!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  /** "Wave N in 3" while the auto-skip countdown runs. */
  private autoSkipText!: Phaser.GameObjects.Text;
  private autoSkipShown = -1;
  private ghostBase!: Phaser.GameObjects.Image;
  private ended = false;
  // Online co-op
  private netNote!: Phaser.GameObjects.Text;
  private snapTimer = 0;
  private snapCount = 0;
  private snapParts = 1;
  private outEvents: Record<string, unknown>[] = [];
  private inbox: Snapshot | null = null;
  private towerSig = '';
  private partnerLeft = false;
  /** Host: the squad is listed in the lobby again while the partner is away, so they can rejoin. */
  private advertised = false;
  private lastTowerCount = -1;
  /** What this player did this match, for quests: kills by enemy, towers built, damage by tower type. */
  private tally = { killsBy: {} as Record<string, number>, builtBy: {} as Record<string, number>, dmg: new Map<number, { type: string; d: number }>() };
  private tallyTimer = 0;

  constructor() { super('Game'); }

  init(data: { mapId?: string; difficulty?: DifficultyId; online?: NetSetup }): void {
    const map = MAPS.find((m) => m.id === data.mapId) ?? MAPS[0];
    this.session = new Session(map, data.difficulty ?? 'regular', data.online);
    this.hover = null;
    this.pendingTouch = null;
    this.ended = false;
    this.snapTimer = 0; this.snapCount = 0; this.outEvents = []; this.inbox = null; this.towerSig = ''; this.partnerLeft = false; this.lastTowerCount = -1; this.advertised = false;
    this.tally = { killsBy: {}, builtBy: {}, dmg: new Map() }; this.tallyTimer = 0;
  }

  create(): void {
    const s = this.session;
    sfx.setMusic('battle');
    sfx.setIntensity(0);
    this.cameras.main.setBackgroundColor('#101420');
    const { base, gate, ground, props } = drawMap(this, s.map, s.world);
    this.baseImg = base;
    this.mapGround = ground;
    this.mapLayer = [base, gate, ...props];
    this.w3d = null;
    this.proj = FLAT;
    this.tweens.add({ targets: gate, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });

    this.gridLayer = this.add.graphics().setDepth(1.5);
    this.overlay = this.add.graphics().setDepth(4);
    this.teleGfx = this.add.graphics().setDepth(30);
    this.telegraphs = [];
    const pj = () => this.proj;
    this.wOverlay = new WorldGfx(this.overlay, pj);
    this.wTele = new WorldGfx(this.teleGfx, pj);
    this.wGrid = new WorldGfx(this.gridLayer, pj);
    this.ghostBase = this.add.image(0, 0, 'base-0-0').setDepth(6.9).setAlpha(0.6).setVisible(false);
    this.ghost = this.add.image(0, 0, 'head-rifle-0').setDepth(7).setAlpha(0.75).setVisible(false);
    this.views = new Views(this);
    this.fx = new Effects(this);
    if (settings.view3d) this.start3D();
    this.banner = text(this, MAP_WIDTH / 2, 290, '', 46, '#ffffff', { fontStyle: 'bold', stroke: '#000000', strokeThickness: 6 })
      .setOrigin(0.5).setDepth(50).setAlpha(0);
    this.bannerSub = text(this, MAP_WIDTH / 2, 340, '', 22, '#ffe9a8', { fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5).setDepth(50).setAlpha(0);
    this.autoSkipText = text(this, MAP_WIDTH / 2, 230, '', 30, '#ffe9a8', { fontStyle: 'bold', stroke: '#000000', strokeThickness: 5 })
      .setOrigin(0.5).setDepth(50).setVisible(false);

    this.setupInput();
    s.on('build', () => { this.pendingTouch = null; this.drawGrid(); });
    this.drawGrid();

    this.netNote = text(this, MAP_WIDTH / 2, 12, '', 15, '#ffe9a8', { fontStyle: 'bold', stroke: '#000000', strokeThickness: 4, align: 'center' })
      .setOrigin(0.5, 0).setDepth(60);
    if (s.net) this.setupNet();

    this.scene.launch('UI', { session: s });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.stop3D(); this.scene.stop('UI'); s.removeAllListeners(); s.net?.close(); if (this.advertised) getLobby().then((l) => l?.presence({ il: null })); });
    this.showBanner(s.map.name, s.online ? (s.isGuest ? 'Co-op: you are player 2. Build with your own cash.' : 'Co-op: you are player 1. Build with your own cash.') : 'Build your defences, then start the wave');
  }

  // ------------------------------------------------------------------ 3D view

  /** Loads Three.js and switches the battlefield to 3D. Falls back to 2D if WebGL is unavailable. */
  private start3D(): void {
    const s = this.session;
    import('../render3d/World3D').then(({ World3D }) => {
      if (this.w3d || !this.sys.isActive() && !this.sys.isPaused()) return;
      const canvas = this.game.canvas, host = canvas.parentElement;
      if (!host) return;
      let w3d: World3D;
      try { w3d = new World3D(host, canvas, s.map, s.world, { low: settings.lowGfx }); } catch { return; }
      this.w3d = w3d;
      const ground = this.mapGround;
      if (ground) {
        ground.snapshot((img) => { if (this.w3d === w3d && img instanceof HTMLImageElement) w3d.setGroundImage(img); });
        ground.setVisible(false);
      }
      for (const o of this.mapLayer) o.setVisible(false);
      this.ghost.setVisible(false); this.ghostBase.setVisible(false);
      this.views.clearAll();
      this.proj = { pt: (x, y, h = 0) => w3d.project(x, y, h), squash: (x, y) => w3d.squash(x, y) };
      this.fx.proj = this.proj;
      this.fx.fx3d = w3d.fx;
      this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
      canvas.style.background = 'transparent';
      this.scale.on(Phaser.Scale.Events.RESIZE, this.resize3D, this);
      window.addEventListener('resize', this.resize3D);
      this.time.delayedCall(50, this.resize3D);
      this.drawGrid();
    }).catch(() => { /* stays 2D */ });
  }

  private readonly resize3D = (): void => { this.w3d?.resize(); };

  /** Two-finger pinch and drag on the 3D battlefield. */
  private pinch: { d: number; x: number; y: number } | null = null;
  private touchGesture(): boolean {
    const w3d = this.w3d, p1 = this.input.pointer1, p2 = this.input.pointer2;
    if (!w3d || !p1.isDown || !p2.isDown) { this.pinch = null; return false; }
    const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), x = (p1.x + p2.x) / 2, y = (p1.y + p2.y) / 2;
    if (this.pinch) {
      if (this.pinch.d > 10) w3d.zoomBy(d / this.pinch.d, Math.min(x, MAP_WIDTH - 1), y);
      w3d.panScreen(this.pinch.x, this.pinch.y, x, y);
    }
    this.pinch = { d, x, y };
    this.pendingTouch = null;
    return true;
  }

  /** Switches between the 3D and Classic 2D battlefield during a battle (from Settings). */
  set3D(on: boolean): void {
    if (on) { if (!this.w3d) this.start3D(); return; }
    if (!this.w3d) return;
    this.stop3D();
    this.mapGround?.setVisible(true);
    for (const o of this.mapLayer) o.setVisible(true);
    this.fx.proj = FLAT;
    this.fx.fx3d = null;
    this.cameras.main.setBackgroundColor('#101420');
    this.drawGrid();
  }

  private stop3D(): void {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.resize3D, this);
    window.removeEventListener('resize', this.resize3D);
    if (this.w3d) { this.w3d.destroy(); this.w3d = null; }
    this.game.canvas.style.background = '';
    this.proj = FLAT;
  }

  /** Where a pointer lands on the battlefield, in world pixels (null over the side panel or off the ground). */
  private toWorld(p: { x: number; y: number }): { x: number; y: number } | null {
    if (p.x >= MAP_WIDTH) return null;
    if (!this.w3d) return { x: p.x, y: p.y };
    return this.w3d.ground(p.x, p.y);
  }

  private ghost3D(): Ghost | null {
    const s = this.session, h = this.hover;
    if (!s.buildType || !h || h.c < 0 || h.r < 0 || h.c >= COLS || h.r >= ROWS) return null;
    return { type: s.buildType, x: (h.c + 0.5) * TILE, y: (h.r + 0.5) * TILE, ok: s.world.canPlace(s.buildType, h.c, h.r) === 'ok' };
  }

  // ------------------------------------------------------------------ online co-op

  private setupNet(): void {
    const s = this.session, link = s.net!;
    link.on('bye', () => { this.partnerLeft = true; });
    if (s.isGuest) {
      link.on('snap', (snap: Snapshot) => { if (snap && Array.isArray(snap.E) && (!this.inbox || snap.n > this.inbox.n)) this.inbox = snap; });
      return;
    }
    // Host: a guest (re)joining the squad gets the game's details, then the next snapshots bring it up to date.
    link.on('hello', () => { this.partnerLeft = false; this.towerSig = ''; link.send('start', { map: s.map.id, diff: s.difficulty, seed: 0, inGame: true }); });
    link.on('ping', () => { this.partnerLeft = false; });
    link.on('cmd', (c: Record<string, unknown>) => this.applyRemote(c));
  }

  /** Host side: carries out what the guest asked for, as player 2. */
  private applyRemote(c: Record<string, unknown>): void {
    const s = this.session, w = s.world;
    if (!c || typeof c !== 'object' || this.ended) return;
    const tower = typeof c.id === 'number' ? w.towers.find((t) => t.id === c.id) : undefined;
    w.as(1, () => {
      switch (c.c) {
        case 'place': {
          const type = c.t as TowerId, col = Number(c.x), row = Number(c.y);
          const res = TOWERS[type] ? w.canPlace(type, col, row) : 'invalid';
          if (res === 'ok') { const t = w.placeTower(type, col, row); if (t) this.fx.burst(t.x, t.y + 10, 0x5ec8ff, 8); this.drawGrid(); }
          else {
            // Both players tapped the same tile (or the guest's view was a moment behind): the host's
            // world decides, nothing is charged, and the guest is told why nothing appeared.
            const why = res === 'occupied' ? 'Spot taken' : res === 'gold' ? 'Not enough cash' : res === 'limit' ? 'Tower limit reached' : 'Can’t build here';
            this.outEvents.push({ y: 'refused', x: Math.round((col + 0.5) * TILE), z: Math.round((row + 0.5) * TILE), m: why, t: TOWERS[type] ? type : '' });
          }
          break;
        }
        case 'up': if (tower && (c.p === 0 || c.p === 1) && w.canUpgrade(tower, c.p) === 'ok') { w.upgradeTower(tower, c.p); this.fx.ring(tower.x, tower.y, 40, 0x5ec8ff, 400); if (s.selected === tower) s.emit('select', tower); } break;
        case 'sell': if (tower) { w.sellTower(tower); if (s.selected === tower) s.select(null); this.drawGrid(); } break;
        case 'target': if (tower && TARGET_MODES.includes(c.m as TargetMode)) w.setTargeting(tower, c.m as TargetMode); break;
        case 'wave': this.startWave(); break;
        case 'ab': if (tower) w.useAbility(tower); break;
        case 'aball': w.useAllAbilities(); break;
        case 'heli': if (tower) w.moveHeli(tower, Number(c.x), Number(c.y)); break;
        case 'speed': s.setSpeedIndex(Number(c.v)); break;
      }
    });
  }

  private sendCmd(c: Record<string, unknown>): void { this.session.net?.send('cmd', c); }

  /** Host: sends what the guest needs to draw the battle, 5 times a second. */
  private hostTick(real: number): void {
    const s = this.session, w = s.world;
    this.snapTimer += real;
    // 5 a second, slowing down when the battlefield is busy so the room's send budget (~40 messages a second) holds.
    if (this.snapTimer < (this.snapParts > 3 ? 0.4 : this.snapParts > 2 ? 0.3 : 0.2)) return;
    this.snapTimer = 0;
    const sig = w.towers.map((t) => `${t.id}.${t.tiers[0]}${t.tiers[1]}${t.mode}`).join(',');
    const withTowers = sig !== this.towerSig || this.snapCount % 2 === 0;
    this.towerSig = sig;
    this.snapParts = s.net!.send('snap', encodeSnapshot(w, ++this.snapCount, s.speedIndex, this.outEvents.splice(0, 60), withTowers));
    this.outEvents.length = 0;
  }

  /** Guest: applies the newest snapshot that arrived. */
  private guestTick(real: number): void {
    const s = this.session;
    const snap = this.inbox;
    this.inbox = null;
    if (snap) {
      const res = s.mirror!.apply(snap);
      if (res) {
        s.setSpeedIndex(res.speed);
        for (const e of res.events) this.handleEvent(e);
        if (s.selected && !s.selected.alive) s.select(null);
      }
    }
    s.mirror!.update(real);
    if (s.world.towers.length !== this.lastTowerCount) { this.lastTowerCount = s.world.towers.length; this.drawGrid(); }
  }

  private updateNetNote(): void {
    const s = this.session, link = s.net!;
    let msg = '';
    if (s.isGuest) {
      if (this.partnerLeft) msg = 'The host left the game. Open the menu (Esc) to leave.';
      else if (link.silence > 4) msg = 'Connection to the host lost. Waiting…';
    } else {
      const away = this.partnerLeft || link.silence > 6;
      if (away) msg = `Your partner is disconnected. Their towers keep fighting. They can rejoin squad ${link.code.toUpperCase()} from Online Co-op.`;
      if (away !== this.advertised && !this.ended) this.advertise(away);
    }
    if (this.netNote.text !== msg) this.netNote.setText(msg);
  }

  private advertise(on: boolean): void {
    this.advertised = on;
    const s = this.session, code = s.net!.code;
    getLobby().then((l) => l?.presence({ il: on ? { code, map: s.map.id, diff: s.difficulty, open: true, rejoin: true } : null }));
  }

  // ------------------------------------------------------------------ input

  private setupInput(): void {
    const s = this.session;
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const wp = this.toWorld(p);
      if (!wp) { this.hover = null; return; }
      if (!p.wasTouch) this.hover = { c: Math.floor(wp.x / TILE), r: Math.floor(wp.y / TILE) };
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      sfx.unlock();
      if (p.x >= MAP_WIDTH || this.ended) return;
      if (this.w3d && this.input.pointer1.isDown && this.input.pointer2.isDown) { this.pendingTouch = null; return; }
      if (p.rightButtonDown()) { s.setBuild(null); s.select(null); return; }
      const wp = this.toWorld(p);
      if (!wp) return;
      const c = Math.floor(wp.x / TILE), r = Math.floor(wp.y / TILE);
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
      const existing = s.world.getTowerAt(c, r);
      if (s.buildType && !existing) {
        if (p.wasTouch && (!this.pendingTouch || this.pendingTouch.c !== c || this.pendingTouch.r !== r)) {
          this.pendingTouch = { c, r };
          this.hover = { c, r };
          return;
        }
        this.tryPlace(c, r);
        return;
      }
      this.pendingTouch = null;
      // Tapping a helicopter selects its pad; with your pad selected, tapping open ground sends the chopper there.
      const heli = !s.buildType ? this.heliAt(p.x, p.y, wp) : null;
      if (heli) { s.select(heli); sfx.play('select'); return; }
      const sel = s.selected;
      if (!s.buildType && !existing && sel?.heli && sel.alive && sel.owner === s.world.activePlayer) { this.moveHeli(sel, wp.x, wp.y); return; }
      s.select(existing ?? null);
      if (existing) sfx.play('select');
    });
    this.input.mouse?.disableContextMenu();
    // 3D camera: mouse wheel zooms toward the cursor; arrow keys pan; Home resets.
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.w3d && p.x < MAP_WIDTH) this.w3d.zoomBy(dy > 0 ? 0.9 : 1.1, p.x, p.y);
    });
    this.input.on('pointermove', () => { this.touchGesture(); });

    const kb = this.input.keyboard!;
    const KEYS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'ZERO'];
    s.loadout.forEach((id, i) => kb.on(`keydown-${KEYS[i]}`, () => s.setBuild(id)));
    kb.on('keydown-ESC', () => {
      if (s.buildType || s.selected) { s.setBuild(null); s.select(null); } else this.pauseGame();
    });
    kb.on('keydown-P', () => this.pauseGame());
    kb.on('keydown-SPACE', () => this.startWave());
    kb.on('keydown-F', () => s.cycleSpeed());
    kb.on('keydown-Q', () => { if (s.selected) this.upgradeSelected(0); });
    kb.on('keydown-E', () => { if (s.selected) this.upgradeSelected(1); });
    kb.on('keydown-DELETE', () => { if (s.selected) this.sellSelected(); });
    kb.on('keydown-BACKSPACE', () => { if (s.selected) this.sellSelected(); });
    kb.on('keydown-T', () => { if (s.selected) this.cycleTargeting(); });
    kb.on('keydown-R', () => { if (s.selected) this.useAbility(); });
    kb.on('keydown-V', () => this.useAllAbilities());
    const pan = (dx: number, dy: number) => this.w3d?.panScreen(MAP_WIDTH / 2, 360, MAP_WIDTH / 2 - dx, 360 - dy);
    kb.on('keydown-LEFT', () => pan(-60, 0));
    kb.on('keydown-RIGHT', () => pan(60, 0));
    kb.on('keydown-UP', () => pan(0, -60));
    kb.on('keydown-DOWN', () => pan(0, 60));
    kb.on('keydown-HOME', () => this.w3d?.resetView());
    this.game.events.on(Phaser.Core.Events.BLUR, this.autoPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.autoPause, this));
  }

  private autoPause(): void { if (this.scene.isActive() && !this.ended && !this.session.online) this.pauseGame(); }

  // ------------------------------------------------------------------ commands (also called from UI)

  tryPlace(c: number, r: number): void {
    const s = this.session, type = s.buildType;
    if (!type) return;
    const res = s.world.canPlace(type, c, r);
    if (res !== 'ok') {
      sfx.play('error');
      const msg = res === 'gold' ? 'Not enough cash' : res === 'limit' ? `Limit: ${TOWERS[type].limit} per player` : res === 'far' ? 'Must be next to the road' : 'Can’t build here';
      this.fx.floatText((c + 0.5) * TILE, (r + 0.5) * TILE, msg, '#ff6b7f', 14);
      return;
    }
    const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
    if (s.isGuest) this.sendCmd({ c: 'place', t: type, x: c, y: r });
    else s.world.placeTower(type, c, r);
    this.tally.builtBy[type] = (this.tally.builtBy[type] ?? 0) + 1;
    sfx.play('place');
    this.fx.burst(x, y + 10, 0xd8c59a, 8);
    this.pendingTouch = null;
    // Keep build mode on desktop for quick multi-placement (if still affordable); exit on touch.
    if (this.input.activePointer.wasTouch || !s.world.economy.canAfford(TOWERS[type].cost)) s.setBuild(null);
    this.drawGrid();
  }

  /** Buys the next tier on path 0 (A) or 1 (B) of the selected tower. */
  upgradeSelected(path: 0 | 1): boolean {
    const s = this.session, t = s.selected;
    if (!t) return false;
    const check = s.world.canUpgrade(t, path);
    if (check === 'ok' && s.isGuest) this.sendCmd({ c: 'up', id: t.id, p: path });
    if (check === 'ok' && (s.isGuest || s.world.upgradeTower(t, path))) {
      const color = path === 0 ? 0xff8a3d : 0x5ec8ff;
      sfx.play('upgrade');
      this.fx.ring(t.x, t.y, 40, color, 400);
      this.fx.burst(t.x, t.y, color, 14);
      this.fx.floatText(t.x, t.y - 26, t.def.paths[path].tiers[t.tiers[path] - (s.isGuest ? 0 : 1)].name, '#ffe9a8', 13);
      s.emit('select', t);
      return true;
    }
    sfx.play('error');
    const msg = check === 'locked' ? 'Path locked' : check === 'max' ? 'Path maxed' : check === 'gold' ? 'Not enough cash' : check === 'owner' ? 'Partner’s tower' : '';
    if (msg) this.fx.floatText(t.x, t.y - 26, msg, '#ff6b7f', 13);
    return false;
  }

  sellSelected(): void {
    const s = this.session, t = s.selected;
    if (!t) return;
    if (t.owner !== s.me) { sfx.play('error'); return; }
    let v = s.world.sellValue(t);
    if (s.isGuest) this.sendCmd({ c: 'sell', id: t.id });
    else v = s.world.sellTower(t);
    sfx.play('sell');
    this.fx.floatText(t.x, t.y, '+$' + v, '#7ee08a');
    this.fx.burst(t.x, t.y, 0xaaaaaa, 10);
    s.select(null);
    this.drawGrid();
  }


  /** Uses the selected tower's ability (unlocked at tier 3). */
  /** The helicopter under a tap: by screen position in 3D (it flies above the ground), by map position in 2D. */
  private heliAt(sx: number, sy: number, wp: { x: number; y: number }): Tower | null {
    let best: Tower | null = null, bestD = 30 * 30;
    for (const t of this.session.world.towers) {
      if (!t.heli) continue;
      const hs = this.w3d?.heliScreen(t);
      const d = hs ? (hs.x - sx) ** 2 + (hs.y - sy) ** 2 : (t.heli.x - wp.x) ** 2 + (t.heli.y - wp.y) ** 2;
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  moveHeli(t: Tower, x: number, y: number): void {
    const s = this.session;
    if (!s.world.moveHeli(t, x, y)) return;
    if (s.isGuest) this.sendCmd({ c: 'heli', id: t.id, x: Math.round(x), y: Math.round(y) });
    this.fx.ring(t.heli!.gx, t.heli!.gy, 22, 0x9fd8ff, 350);
    sfx.play('click');
  }

  /** Fires every ready ability you own (button or V key). */
  useAllAbilities(): void {
    const s = this.session;
    const ready = s.world.towers.filter((t) => t.owner === s.me && s.world.canUseAbility(t) === 'ok');
    if (ready.length === 0) { sfx.play('error'); this.fx.floatText(MAP_WIDTH / 2, 60, 'No abilities ready', '#ff6b7f', 16); return; }
    if (s.isGuest) { this.sendCmd({ c: 'aball' }); for (const t of ready) t.abilityCd = 999; }
    else s.world.useAllAbilities();
    this.fx.floatText(MAP_WIDTH / 2, 60, `${ready.length} abilit${ready.length > 1 ? 'ies' : 'y'} fired!`, '#ffd34d', 18);
    if (s.selected) s.emit('select', s.selected);
  }

  useAbility(): void {
    const s = this.session, t = s.selected;
    if (!t) return;
    const check = s.world.canUseAbility(t);
    if (check !== 'ok') {
      sfx.play('error');
      const msg = check === 'locked' ? 'Ability at tier 3' : check === 'cooldown' ? `Ready in ${Math.ceil(t.abilityCd)}s` : check === 'none' ? 'No targets in range' : check === 'stunned' ? 'Stunned' : check === 'owner' ? 'Partner’s tower' : '';
      if (msg) this.fx.floatText(t.x, t.y - 26, msg, '#ff6b7f', 13);
      return;
    }
    if (s.isGuest) { this.sendCmd({ c: 'ab', id: t.id }); t.abilityCd = 999; } // the host's next snapshot sets the real cooldown
    else s.world.useAbility(t);
    s.emit('select', t);
  }

  cycleTargeting(): void {
    const s = this.session, t = s.selected;
    if (!t || t.owner !== s.me) return;
    const mode = TARGET_MODES[(TARGET_MODES.indexOf(t.mode) + 1) % TARGET_MODES.length];
    if (s.isGuest) { this.sendCmd({ c: 'target', id: t.id, m: mode }); t.mode = mode; } // shown at once; the host confirms
    else s.world.setTargeting(t, mode);
    s.emit('select', t);
  }

  startWave(): void {
    if (this.ended) return;
    const s = this.session;
    if (s.isGuest) { if (s.world.canStartWave()) this.sendCmd({ c: 'wave' }); else sfx.play('error'); return; }
    if (!s.world.startNextWave()) sfx.play('error');
  }

  pauseGame(): void {
    if (this.ended || !this.scene.isActive()) return;
    if (this.session.online) {
      // The battle can't stop for one player: the menu opens over the running game.
      if (!this.scene.isActive('Pause')) this.scene.launch('Pause', { mapId: this.session.map.id, difficulty: this.session.difficulty, online: true });
      return;
    }
    this.scene.pause();
    this.scene.pause('UI');
    this.scene.launch('Pause', { mapId: this.session.map.id, difficulty: this.session.difficulty });
  }

  // ------------------------------------------------------------------ frame

  private bossSkillFx(e: Extract<SimEvent, { type: 'bossSkill' }>): void {
    const fx = this.fx, x = e.enemy.x, y = e.enemy.y;
    const color = SKILL_COLORS[e.skill];
    if (e.stage === 'windup') {
      const label = text(this, x, y - 50, '⚠ ' + e.name.toUpperCase(), 18, '#' + color.toString(16).padStart(6, '0'), { fontStyle: 'bold' }).setOrigin(0.5).setDepth(41);
      label.setStroke('#000', 5);
      this.telegraphs.push({ enemy: e.enemy, radius: e.radius, color, t: 0, dur: Math.max(0.3, e.windup), label });
      sfx.play('skillWindup');
      return;
    }
    this.clearTelegraph(e.enemy);
    if (e.stage === 'cancel') { sfx.play('interrupt'); fx.floatText(x, y - 44, 'INTERRUPTED!', '#9fd8ff', 16); fx.ring(x, y, e.enemy.def.radius + 20, 0x9fd8ff, 300); return; }
    fx.ring(x, y, e.radius, color, 500, 0.1);
    fx.floatText(x, y - 44, e.name.toUpperCase(), '#' + color.toString(16).padStart(6, '0'), 18);
    switch (e.skill) {
      case 'smoke': for (let k = 0; k < 4; k++) fx.smoke(x + (k - 1.5) * 30, y + ((k * 37) % 40) - 20, 4); sfx.play('hiss'); break;
      case 'sappers': fx.burst(x, y, color, 14); sfx.play('deploy'); sfx.play('warning'); break;
      case 'warcry': fx.ring(x, y, e.radius * 0.6, 0xffffff, 350, 0.1); fx.shake(0.006, 250); sfx.play('roar'); break;
      case 'charge': fx.burst(x, y, color, 16); fx.shake(0.008, 300); sfx.play('rumble'); break;
      case 'lockdown': this.cameras.main.flash(150, 40, 120, 160, false); sfx.play('emp'); break;
      case 'barrier': fx.ring(x, y, e.enemy.def.radius + 16, 0xffffff, 600); sfx.play('shieldUp'); break;
      case 'slam': fx.blast(x, y, e.radius * 0.5, color); fx.shake(0.014, 450); sfx.play('boom'); sfx.play('rumble'); break;
      case 'blight': for (let k = 0; k < 3; k++) fx.smoke(x + (k - 1) * 40, y, 3); fx.burst(x, y, color, 18); sfx.play('hiss'); break;
      case 'siphon': fx.floatText(x, y - 66, 'CASH DRAINED', '#ffd24a', 15); fx.burst(x, y, color, 14); sfx.play('cash'); sfx.play('warning'); break;
      case 'corrupt': this.cameras.main.flash(120, 120, 40, 160, false); sfx.play('emp'); break;
      case 'guards': fx.burst(x, y, color, 14); sfx.play('summon'); break;
      case 'rockets': sfx.play('rocket'); break;
      case 'overcharge': fx.ring(x, y, e.enemy.def.radius + 20, 0x6ad8ff, 700); fx.shake(0.006, 250); sfx.play('shieldUp'); sfx.play('enrage'); break;
      case 'outpost': fx.burst(x, y, color, 12); sfx.play('deploy'); break;
      case 'vanish': fx.smoke(x, y, 4); sfx.play('hiss'); break;
    }
  }

  private clearTelegraph(enemy: Enemy): void {
    this.telegraphs = this.telegraphs.filter((t) => {
      if (t.enemy !== enemy && t.enemy.id !== enemy.id) return true;
      t.label.destroy();
      return false;
    });
  }

  private drawTelegraphs(dt: number): void {
    const g = this.wTele;
    g.clear();
    const tele3d: Telegraph[] = [];
    if (this.telegraphs.length === 0) { this.w3d?.setTelegraphs(tele3d); return; }
    this.telegraphs = this.telegraphs.filter((t) => {
      t.t += dt;
      // A little grace past the wind-up, in case the fire event is a frame late (co-op).
      if (!t.enemy.alive || t.t > t.dur + 0.5) { t.label.destroy(); return false; }
      const k = Math.min(1, t.t / t.dur), x = t.enemy.x, y = t.enemy.y;
      const blink = 0.55 + 0.45 * Math.sin(t.t * 18);
      if (this.w3d) tele3d.push({ x, y, r: t.radius, color: t.color, progress: k, blink });
      else {
        g.lineStyle(4, t.color, 0.9 * blink);
        g.strokeCircle(x, y, t.radius);
        g.fillStyle(t.color, 0.15 + 0.2 * k);
        g.fillCircle(x, y, t.radius * k);
      }
      if (this.w3d) { const p = this.proj.pt(x, y, this.w3d.barHeight(t.enemy) + 0.45); t.label.setPosition(p.x, p.y); }
      else t.label.setPosition(x, y - t.enemy.def.radius - 42);
      t.label.setScale(1 + 0.08 * blink);
      return true;
    });
  }

  update(_time: number, delta: number): void {
    const s = this.session;
    const real = Math.min(delta / 1000, 0.1);
    // At most 0.2s of game time per frame: a slow device at 3x just runs a bit slower instead of piling up sim steps.
    const dt = Math.min(real * s.speed, 0.2);
    this.tweens.timeScale = s.speed;
    if (s.isGuest) this.guestTick(real);
    else {
      s.world.update(dt);
      const events = s.world.drainEvents();
      if (s.net) this.outEvents.push(...encodeEvents(events));
      for (const e of events) this.handleEvent(e);
      if (s.net) this.hostTick(real);
    }
    if (s.net) this.updateNetNote();
    this.tallyTimer += real;
    if (this.tallyTimer > 1) { this.tallyTimer = 0; this.noteDamage(); }
    if (this.w3d) {
      this.w3d.sync(s.world, dt, s.selected, this.ghost3D());
      this.views.syncOverlay3D(s.world, dt, s.selected, this.proj, (e) => this.w3d!.barHeight(e));
    } else this.views.sync(s.world, dt, s.selected);
    this.drawTelegraphs(dt);
    this.fx.update(dt);
    this.drawOverlay();
    this.updateAutoSkip();
  }

  /** Visible countdown once a wave is fully spawned and cleared and the next one is about to start. */
  private updateAutoSkip(): void {
    const w = this.session.world;
    const n = w.autoSkip && w.status === 'playing' && w.waveTimer > 0 ? Math.ceil(w.waveTimer) : -1;
    if (n === this.autoSkipShown) return;
    this.autoSkipShown = n;
    this.autoSkipText.setVisible(n > 0);
    if (n <= 0) return;
    this.autoSkipText.setText(`Wave cleared! Wave ${w.wave + 1} in ${n}`);
    this.tweens.killTweensOf(this.autoSkipText);
    this.autoSkipText.setScale(1.25);
    this.tweens.add({ targets: this.autoSkipText, scale: 1, duration: 220, ease: 'Back.Out' });
  }

  private handleEvent(e: SimEvent): void {
    const fx = this.fx;
    switch (e.type) {
      case 'fire':
        this.views.recoil(e.tower);
        sfx.play(FIRE_SOUND[e.tower.type]);
        break;
      case 'impact':
        if (e.tower.type === 'mortar' || e.tower.type === 'howitzer') {
          fx.blast(e.x, e.y, e.splash, 0xff8a3d);
          if (e.tower.type === 'howitzer') { fx.shake(0.004, 120); sfx.play('boom'); }
          fx.scorch(e.x, e.y, e.splash / 50);
          if (e.splash >= 70) fx.shake(0.003, 90);
          sfx.play('shell');
        } else if (e.tower.type === 'missile') {
          fx.blast(e.x, e.y, e.splash, 0xff6a3d);
          sfx.play('rocketHit');
        } else if (e.tower.type === 'flak') {
          fx.blast(e.x, e.y, e.splash * 0.7, 0xffd27a);
          sfx.play('flakPop');
        } else if (e.tower.type === 'cryo') {
          fx.sparks(e.x, e.y, 0xbff0ff, 6);
          if (e.splash > 0) fx.ring(e.x, e.y, e.splash, 0x9fe6ff, 260);
        } else {
          fx.sparks(e.x, e.y, 0xffe27a, 2);
        }
        break;
      case 'intercept':
        fx.tracer(e.tower.x, e.tower.y, e.x, e.y, 0xffe08a, 2);
        fx.burst(e.x, e.y, 0xffe08a, 8);
        fx.floatText(e.x, e.y - 12, 'INTERCEPTED', '#ffe08a', 11);
        break;
      case 'stun':
        fx.ring(e.enemy.x, e.enemy.y, e.enemy.def.radius + 10, 0x9fd8ff, 260);
        sfx.play('stun');
        break;
      case 'bossSkill':
        this.bossSkillFx(e);
        break;
      case 'enrage':
        fx.ring(e.enemy.x, e.enemy.y, 90, 0xff4d4d, 500);
        fx.floatText(e.enemy.x, e.enemy.y - 40, e.enemy.def.skills ? 'PHASE 2!' : 'ENRAGED!', '#ff6b5a', 20);
        fx.shake(0.006, 300);
        sfx.play('enrage');
        break;
      case 'towerStun':
        fx.ring(e.tower.x, e.tower.y, 30, 0xfff1a8, 300);
        fx.sparks(e.tower.x, e.tower.y - 10, 0xfff1a8, 5);
        fx.floatText(e.tower.x, e.tower.y - 30, 'STUNNED', '#fff1a8', 12);
        if (this.session.selected === e.tower) this.session.emit('select', e.tower);
        break;
      case 'chain':
        if (e.tower.type === 'marksman') { fx.lightning(e.points, 0xfff1a8); break; }
        fx.lightning(e.points, 0x8c7bff);
        for (let i = 1; i < e.points.length; i++) fx.sparks(e.points[i].x, e.points[i].y, 0xeadcff, 3);
        break;
      case 'snipe':
        if (e.tower.type === 'pulse') { fx.tracer(e.tower.x, e.tower.y, e.x, e.y, 0xff5ad8, 4); fx.sparks(e.x, e.y, 0xff9ae8, 4); break; }
        fx.tracer(e.tower.x, e.tower.y, e.x, e.y, e.crit ? 0xffd34d : 0xfff1a8, e.crit ? 3 : 2);
        fx.sparks(e.x, e.y, 0xffffff, 5);
        if (e.crit) fx.floatText(e.x, e.y - 20, 'CRIT!', '#ffd34d', 14);
        break;
      case 'blast':
        if (e.tower.type === 'sonic') { fx.cone(e.tower.x, e.tower.y, e.angle, e.range, e.spread, 0x9ae8ff); break; }
        if (e.tower.type === 'inferno') { fx.cone(e.tower.x, e.tower.y, e.angle, e.range, e.spread, 0xff6a2a); fx.sparks(e.tower.x + Math.cos(e.angle) * 40, e.tower.y + Math.sin(e.angle) * 40, 0xffb14a, 8); break; }
        fx.cone(e.tower.x, e.tower.y, e.angle, e.range, e.spread, 0xffc98a);
        fx.sparks(e.tower.x + Math.cos(e.angle) * 22, e.tower.y + Math.sin(e.angle) * 22, 0xffc98a, 6);
        break;
      case 'rail':
        fx.tracer(e.tower.x, e.tower.y, e.x, e.y, 0x7fe7ff, 6);
        fx.blast(e.x, e.y, 30, 0x7fe7ff);
        fx.burst(e.tower.x + Math.cos(e.tower.angle) * 26, e.tower.y + Math.sin(e.tower.angle) * 26, 0x7fe7ff, 8);
        fx.shake(0.003, 90);
        break;
      case 'enemyAttack': {
        const t = e.tower;
        if (e.style === 'melee') { fx.sparks(t.x, t.y, 0xffd27a, 4); sfx.play('clank'); }
        else if (e.style === 'ranged') {
          fx.sparks(e.enemy.x + Math.cos(e.enemy.heading) * 10, e.enemy.y, 0xffb36b, 3);
          sfx.play(e.enemy.def.attack && e.enemy.def.attack.damage >= 18 ? 'rocket' : 'enemyShot');
        } else if (e.style === 'area') sfx.play('enemyShot');
        break;
      }
      case 'shotImpact':
        if (e.radius > 0) {
          fx.explosion(e.x, e.y, e.radius, e.style === 'suicide' ? 0xff5d3d : 0xff9a4d);
          fx.scorch(e.x, e.y, e.radius / 45);
          sfx.play('boom');
        } else { fx.sparks(e.x, e.y, 0xff8a6a, 5); fx.smoke(e.x, e.y, 1); }
        break;
      case 'towerHit':
        if (e.damage >= 8) fx.floatText(e.tower.x + (Math.random() - 0.5) * 16, e.tower.y - 24, '-' + Math.round(e.damage), '#ff8a8a', 13);
        if (this.session.selected === e.tower) this.session.emit('select', e.tower);
        break;
      case 'towerDestroyed':
        fx.explosion(e.x, e.y, 70, 0xff6a3d);
        fx.scorch(e.x, e.y, 1.3);
        fx.floatText(e.x, e.y - 10, 'TOWER LOST', '#ff6b7f', 16);
        fx.shake(0.01, 260);
        sfx.play('towerDown');
        if (this.session.selected === e.tower) this.session.select(null);
        this.drawGrid();
        break;
      case 'emp':
        fx.ring(e.x, e.y, e.radius, 0x7fe7ff, 600, 0.05);
        fx.ring(e.x, e.y, e.radius * 0.6, 0xffffff, 400, 0.05);
        this.cameras.main.flash(150, 60, 120, 160, false);
        sfx.play('emp');
        break;
      case 'barrage':
        fx.floatText(e.enemy.x, e.enemy.y - 34, 'ARTILLERY!', '#ffb347', 15);
        sfx.play('warning');
        break;
      case 'death':
        this.tally.killsBy[e.def.id] = (this.tally.killsBy[e.def.id] ?? 0) + 1;
        fx.burst(e.x, e.y, e.def.color, e.def.boss ? 40 : 10);
        if (e.def.boss || e.def.miniBoss || e.def.shape === 'apc' || e.def.shape === 'carrier') { fx.explosion(e.x, e.y, e.def.radius * 2); fx.scorch(e.x, e.y, e.def.radius / 25); }
        fx.floatText(e.x, e.y - 10, '+$' + e.reward, '#7ee08a', e.def.boss ? 22 : 13);
        if (e.def.boss || e.def.miniBoss) {
          fx.ring(e.x, e.y, 120, 0xffffff, 600);
          fx.shake(0.012, 400);
          sfx.play('bossDeath');
          if (e.def.boss && !this.session.world.enemies.some((o) => o.alive && o.def.boss && o !== e.enemy)) sfx.setMusic('battle');
        } else sfx.play(e.def.shape === 'apc' || e.def.shape === 'carrier' || e.def.shape === 'brute' || e.def.shape === 'gunship' ? 'deathHeavy' : 'death');
        break;
      case 'leak':
        fx.ring(e.x, e.y, 70, 0xff5d73, 400);
        fx.shake(0.006, 160);
        this.cameras.main.flash(120, 120, 0, 20, false);
        sfx.play('leak');
        this.tweens.add({ targets: this.baseImg, scale: 0.88, duration: 80, yoyo: true });
        break;
      case 'heal':
        fx.ring(e.enemy.x, e.enemy.y, e.radius, 0x8dff9e, 450);
        sfx.play('heal');
        break;
      case 'summon':
        fx.ring(e.enemy.x, e.enemy.y, 60, 0xff4d6d, 400);
        sfx.play('summon');
        break;
      case 'waveStart': {
        const boss = isBossWave(this.session.world.waves.waves[e.wave - 1]);
        sfx.play(boss ? 'boss' : 'wave');
        sfx.setMusic(boss ? 'boss' : 'battle');
        sfx.setIntensity(1);
        const title = e.title ? `Wave ${e.wave}: ${e.title}` : `Wave ${e.wave}`;
        this.showBanner(title, e.early > 0 ? 'Early call bonus +$' + e.early : boss ? 'Heavy contact incoming!' : '');
        if (boss) fx.shake(0.004, 500);
        this.session.emit('select', this.session.selected); // refresh sell values
        break;
      }
      case 'ability': {
        const t = e.tower;
        sfx.play(ABILITY_SOUND[e.kind]);
        fx.floatText(t.x, t.y - 34, e.name.toUpperCase() + '!', '#ffd34d', 16);
        const color = e.kind === 'freeze' ? 0x9fe6ff : e.kind === 'overload' ? 0x8c7bff : e.kind === 'rally' || e.kind === 'barrier' || e.kind === 'guard' ? 0x5ec8ff : e.kind === 'airdrop' || e.kind === 'mend' ? 0x7ee08a
          : e.kind === 'reveal' ? 0x9ff0ff : e.kind === 'markAll' ? 0xff5a6a : e.kind === 'stasis' ? 0xc8a8ff : e.kind === 'bountyBoost' ? 0xffd34d : 0xffb347;
        if (e.kind === 'boost' || e.kind === 'airdrop' || e.kind === 'convoy' || e.kind === 'bountyBoost') fx.ring(t.x, t.y, 44, color, 450);
        else fx.ring(t.x, t.y, e.radius, color, 550, 0.1);
        // v2.4: defensive abilities get a second, tighter ring so they read as "protected".
        if (e.kind === 'guard' || e.kind === 'stasis') fx.ring(t.x, t.y, 30, color, 700);
        if (e.kind === 'blast' || e.kind === 'skyburst') { fx.explosion(t.x, t.y, 50, color); fx.shake(0.006, 200); }
        if (e.kind === 'freeze') this.cameras.main.flash(120, 120, 200, 255, false);
        if (e.points && e.points.length > 1) {
          if (e.kind === 'snipe') { fx.tracer(e.points[0].x, e.points[0].y, e.points[1].x, e.points[1].y, 0xffd34d, 5); fx.burst(e.points[1].x, e.points[1].y, 0xffd34d, 14); }
          else for (let i = 1; i < e.points.length; i++) fx.lightning([e.points[0], e.points[i]], 0xb8a8ff);
        }
        if (this.session.selected === t) this.session.emit('select', t);
        break;
      }
      case 'unitDeploy':
        fx.ring(e.unit.x, e.unit.y, 22, 0xffd27a, 300);
        sfx.play('deploy');
        break;
      case 'unitFire':
        fx.tracer(e.unit.x, e.unit.y, e.x, e.y, e.splash > 0 ? 0xff9a4d : 0xffe27a, e.splash > 0 ? 3 : 1.5);
        if (e.splash > 0) { fx.blast(e.x, e.y, e.splash, 0xff8a3d); sfx.play('shell'); }
        else fx.sparks(e.x, e.y, 0xffe27a, 2);
        break;
      case 'heliFire': {
        const h = e.tower.heli;
        if (!h) break;
        fx.tracer(h.x, h.y, e.x, e.y, e.splash > 0 ? 0xff9a4d : 0xbfe8ff, e.splash > 0 ? 3 : 1.5, 1.6);
        if (e.splash > 0) { fx.blast(e.x, e.y, e.splash, 0xff8a3d); sfx.play('rocketHit'); }
        else { fx.sparks(e.x, e.y, 0xbfe8ff, 2); sfx.play('heliGun'); }
        break;
      }
      case 'unitLost':
        fx.explosion(e.x, e.y, 26, 0xffa35d);
        if (e.crushed) fx.floatText(e.x, e.y - 14, 'CRUSHED', '#ff9a6a', 12);
        break;
      case 'income':
        fx.ring(e.tower.x, e.tower.y, 34, 0x7ee08a, 400);
        fx.floatText(e.tower.x, e.tower.y - 28, '+$' + e.amount, '#7ee08a', 15);
        sfx.play('cash');
        if (this.session.selected === e.tower) this.session.emit('select', e.tower);
        break;
      case 'waveCleared':
        sfx.play('waveClear');
        sfx.setIntensity(0);
        if (!this.session.world.enemies.some((o) => o.alive && o.def.boss)) sfx.setMusic('battle');
        fx.floatText(MAP_WIDTH / 2, 360, `Wave ${e.wave} cleared  +$${e.bonus}`, '#7ee08a', 24);
        break;
      case 'refused':
        if (this.session.isGuest) {
          sfx.play('error');
          fx.floatText(e.x, e.y, e.text + ' (no cash spent)', '#ff6b7f', 14);
          if (e.refund && this.tally.builtBy[e.refund]) this.tally.builtBy[e.refund]--;
        }
        break;
      case 'victory':
      case 'defeat':
        this.finish(e.type === 'victory');
        break;
    }
  }

  /** Remembers each of our towers' damage so sold or destroyed towers still count. */
  private noteDamage(): void {
    for (const t of this.session.world.towers) if (t.owner === this.session.me) this.tally.dmg.set(t.id, { type: t.type, d: t.damageDealt });
  }

  private finish(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.noteDamage();
    const damageBy: Record<string, number> = {};
    for (const { type, d } of this.tally.dmg.values()) damageBy[type] = (damageBy[type] ?? 0) + d;
    const s = this.session;
    s.setBuild(null);
    s.select(null);
    sfx.play(won ? 'victory' : 'defeat');
    sfx.setMusic('off');
    // Make sure the guest hears how it ended, even if a snapshot drops.
    if (s.net && !s.isGuest) { const ev = [{ y: won ? 'victory' : 'defeat' }]; for (let i = 0; i < 3; i++) this.time.delayedCall(i * 300, () => s.net!.send('snap', encodeSnapshot(s.world, ++this.snapCount, s.speedIndex, ev))); }
    const w = s.world;
    this.time.delayedCall(900, () => {
      this.scene.pause('UI');
      this.scene.launch('GameOver', {
        won, mapId: s.map.id, difficulty: s.difficulty, online: s.online, wave: won ? w.totalWaves : Math.max(0, w.wave - 1), total: w.totalWaves,
        lives: w.economy.lives, startLives: w.startLives, earned: w.economy.totalEarned, kills: w.kills, towersLost: w.towersLost,
        killsBy: this.tally.killsBy, builtBy: this.tally.builtBy, damageBy,
      });
    });
  }

  private showBanner(title: string, sub: string): void {
    this.banner.setText(title);
    this.bannerSub.setText(sub);
    const targets = [this.banner, this.bannerSub];
    this.tweens.killTweensOf(targets);
    for (const t of targets) t.setAlpha(0).setScale(0.8);
    this.tweens.add({ targets, alpha: 1, scale: 1, duration: 250, ease: 'Back.Out', hold: 1100, yoyo: true });
  }

  // ------------------------------------------------------------------ overlays

  /** Faint highlight of buildable tiles while in build mode. Redrawn only on change. */
  private drawGrid(): void {
    const g = this.wGrid, w = this.session.world;
    g.clear();
    if (!this.session.buildType || !settings.showGrid) return;
    g.fillStyle(0xffffff, 0.08);
    g.lineStyle(1, 0xffffff, 0.14);
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      if (!w.isBuildable(c, r) || w.getTowerAt(c, r)) continue;
      g.fillRect(c * TILE + 2, r * TILE + 2, TILE - 4, TILE - 4);
      g.strokeRect(c * TILE + 2, r * TILE + 2, TILE - 4, TILE - 4);
    }
  }

  private drawOverlay(): void {
    const g = this.wOverlay, s = this.session, w = s.world;
    g.clear();
    // Ranges: 3D rings on the battlefield in the 3D view, flat circles in 2D.
    const rings: RangeRing[] = [];
    const showRange = (x: number, y: number, r: number, color: number, fillA: number, lineA: number, strong = false) => {
      if (this.w3d) { rings.push({ x, y, r, color, strong }); return; }
      if (fillA > 0) { g.fillStyle(color, fillA); g.fillCircle(x, y, r); }
      g.lineStyle(2, color, lineA); g.strokeCircle(x, y, r);
    };
    this.ghost.setVisible(false);
    this.ghostBase.setVisible(false);
    if (s.online) {
      // Partner's towers get a blue corner tag, yours an orange one.
      for (const t of w.towers) {
        g.fillStyle(t.owner === s.me ? 0xff8a3d : 0x5ec8ff, 0.95);
        g.fillTriangle(t.x - 30, t.y - 30, t.x - 18, t.y - 30, t.x - 30, t.y - 18);
      }
    }
    const sel = s.selected;
    if (sel) {
      const range = w.range(sel);
      const col = sel.def.kind === 'support' ? 0x5ec8ff : 0xffffff;
      const h = sel.heli, cx = h ? h.x : sel.x, cy = h ? h.y : sel.y;
      showRange(cx, cy, range, col, 0.08, 0.5, true);
      if (h) {
        // Where the chopper is heading, and a link back to its pad.
        g.lineStyle(2, 0x9fd8ff, 0.35); g.lineBetween(sel.x, sel.y, h.x, h.y);
        if (Math.hypot(h.gx - h.x, h.gy - h.y) > 4) { g.lineStyle(2, 0x9fd8ff, 0.8); g.lineBetween(h.x, h.y, h.gx, h.gy); }
        g.lineStyle(3, 0x9fd8ff, 0.9);
        g.lineBetween(h.gx - 8, h.gy - 8, h.gx + 8, h.gy + 8); g.lineBetween(h.gx - 8, h.gy + 8, h.gx + 8, h.gy - 8);
      }
      const aura = sel.stats.auraRadius;
      if (aura > 0 && sel.def.kind !== 'support') showRange(sel.x, sel.y, aura, 0x5ec8ff, 0, 0.5);
      if (sel.def.kind === 'support') for (const t of w.towers) if (t !== sel && (t.x - sel.x) ** 2 + (t.y - sel.y) ** 2 <= range * range) { g.lineStyle(2, 0x5ec8ff, 0.7); g.strokeCircle(t.x, t.y, 26); }
    }
    const h = this.hover;
    if (s.buildType && h && h.c >= 0 && h.r >= 0 && h.c < COLS && h.r < ROWS) {
      const res = w.canPlace(s.buildType, h.c, h.r);
      const ok = res === 'ok';
      const x = (h.c + 0.5) * TILE, y = (h.r + 0.5) * TILE;
      const def = TOWERS[s.buildType];
      const color = ok ? 0x7ee08a : 0xff5d73;
      g.fillStyle(color, 0.25); g.fillRect(h.c * TILE, h.r * TILE, TILE, TILE);
      const pr = previewRange(def);
      showRange(x, y, pr, def.kind === 'support' ? 0x5ec8ff : color, 0.08, 0.6, true);
      if (!this.w3d) {
        this.ghost.setTexture(`head-${def.id}-0`).setPosition(x, y).setVisible(true).setTint(ok ? 0xffffff : 0xff8080);
        this.ghostBase.setPosition(x, y + 4).setVisible(true).setTint(ok ? 0xffffff : 0xff8080);
      }
      if (this.pendingTouch) {
        g.lineStyle(3, 0xffffff, 0.9); g.strokeRect(h.c * TILE + 2, h.r * TILE + 2, TILE - 4, TILE - 4);
      }
    }
    this.w3d?.setRanges(rings);
  }
}
