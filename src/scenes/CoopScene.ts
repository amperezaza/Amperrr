import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { DIFFICULTIES, DIFFICULTY_ORDER, GAME_WIDTH, type DifficultyId } from '../config/game';
import { MAPS } from '../config/maps';
import { saveSettings, settings } from '../core/storage';
import { newSquadCode, openLink, type NetLink, type StartInfo } from '../net/link';
import { getLobby, type Lobby, type Peer } from '../net/room';
import { Button } from '../ui/Button';
import { COLORS, panel, text } from '../ui/theme';

interface Squad { code: string; map: string; diff: string; rejoin: boolean }

/**
 * Online co-op lobby. One player creates a squad (picks map and difficulty) and waits;
 * the other sees it listed and joins. The squad's own room then carries the game.
 */
export class CoopScene extends Phaser.Scene {
  private page!: Phaser.GameObjects.Container;
  private lobby: Lobby | null = null;
  private squads: Squad[] = [];
  private offPeers: (() => void) | null = null;
  private link: NetLink | null = null;
  private timers: number[] = [];
  private mode: 'list' | 'host' | 'joining' = 'list';
  private status!: Phaser.GameObjects.Text;
  private mapId = MAPS[0].id;
  private starting = false;

  constructor() { super('Coop'); }

  init(): void {
    this.squads = []; this.link = null; this.timers = []; this.mode = 'list'; this.starting = false; this.offPeers = null;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0f1322');
    text(this, GAME_WIDTH / 2, 70, 'ONLINE CO-OP', 54, COLORS.gold, { fontStyle: 'bold', stroke: '#2a1c05', strokeThickness: 6 }).setOrigin(0.5);
    text(this, GAME_WIDTH / 2, 120, 'Two players, two devices, one base. Shared lives, separate cash and towers.', 18, COLORS.muted).setOrigin(0.5);
    this.status = text(this, GAME_WIDTH / 2, 160, 'Connecting…', 16, '#ffe9a8').setOrigin(0.5);
    this.page = this.add.container(0, 0);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.tweens.killAll(); this.cleanup(!this.starting); });
    getLobby().then((lobby) => {
      if (!this.scene.isActive()) return;
      this.lobby = lobby;
      if (!lobby) { this.showUnavailable(); return; }
      this.status.setText('');
      this.offPeers = lobby.onPeers((peers) => this.onPeers(peers));
      this.showList();
    });
  }

  private clear(): void { this.tweens.killAll(); this.page.removeAll(true); }

  private cleanup(closeLink: boolean): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.offPeers?.();
    this.offPeers = null;
    this.lobby?.presence({ il: null });
    if (closeLink) this.link?.close();
    this.link = null;
  }

  private back(): void { this.scene.start('Menu'); }

  private showUnavailable(): void {
    this.clear();
    this.status.setText('');
    const x = GAME_WIDTH / 2 - 360;
    this.page.add(panel(this, x, 210, 720, 230));
    this.page.add(text(this, GAME_WIDTH / 2, 250, 'Online co-op isn’t available here', 26, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5));
    this.page.add(text(this, GAME_WIDTH / 2, 300, [
      'Online co-op runs on the Ironline page on claude.ai.',
      'Both players open that page (your partner needs Contributor access or higher),',
      'then one creates a squad and the other joins it.',
      'The home-screen app and the GitHub Pages version are single player.',
    ].join('\n'), 17, COLORS.muted, { align: 'center', lineSpacing: 6 }).setOrigin(0.5, 0));
    this.page.add(new Button(this, GAME_WIDTH / 2, 500, 'Back', () => this.back(), { width: 200, height: 48 }));
  }

  // ------------------------------------------------------------------ list of squads

  private onPeers(peers: Peer[]): void {
    const list: Squad[] = [];
    for (const p of peers) {
      if (p.you) continue;
      const il = p.state.il as Partial<Squad> & { open?: boolean } | null | undefined;
      if (!il || !il.open || typeof il.code !== 'string' || !/^[a-z]{4}$/.test(il.code)) continue;
      if (!MAPS.some((m) => m.id === il.map) || !(String(il.diff) in DIFFICULTIES)) continue;
      list.push({ code: il.code, map: String(il.map), diff: String(il.diff), rejoin: !!(il as { rejoin?: boolean }).rejoin });
    }
    const key = (l: Squad[]) => l.map((s) => s.code + s.map + s.diff + s.rejoin).join('|');
    if (key(list) === key(this.squads)) return;
    this.squads = list;
    if (this.mode === 'list') this.showList();
  }

  private showList(): void {
    this.mode = 'list';
    this.clear();
    const cx = GAME_WIDTH / 2;
    this.page.add(panel(this, cx - 430, 200, 400, 400));
    this.page.add(panel(this, cx + 30, 200, 400, 400));

    // Left: create
    this.page.add(text(this, cx - 230, 226, 'Create a squad', 24, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5));
    this.page.add(text(this, cx - 230, 262, 'Map', 14, COLORS.muted).setOrigin(0.5));
    MAPS.forEach((m, i) => {
      const b = new Button(this, cx - 230, 300 + i * 50, m.name, () => { this.mapId = m.id; this.showList(); }, { width: 320, height: 42, fontSize: 17 });
      b.setActiveState(this.mapId === m.id);
      this.page.add(b);
    });
    this.page.add(text(this, cx - 230, 448, 'Difficulty', 14, COLORS.muted).setOrigin(0.5));
    DIFFICULTY_ORDER.forEach((id, i) => {
      const b = new Button(this, cx - 336 + i * 106, 484, DIFFICULTIES[id].name, () => { settings.difficulty = id; saveSettings(); this.showList(); },
        { width: 98, height: 40, fontSize: 15, color: id === 'veteran' ? 0x7a3c46 : id === 'recruit' ? 0x3c7a4a : 0x3d4a78 });
      b.setActiveState(settings.difficulty === id);
      this.page.add(b);
    });
    this.page.add(new Button(this, cx - 230, 556, 'Create Squad', () => this.host(), { width: 320, height: 52, fontSize: 21, color: 0xb5652b }));

    // Right: join
    this.page.add(text(this, cx + 230, 226, 'Join a squad', 24, COLORS.text, { fontStyle: 'bold' }).setOrigin(0.5));
    if (!this.squads.length) {
      this.page.add(text(this, cx + 230, 330, 'No open squads yet.\n\nWhen your partner creates one\non this page, it shows up here.', 16, COLORS.muted, { align: 'center', lineSpacing: 4 }).setOrigin(0.5, 0));
    }
    this.squads.slice(0, 5).forEach((sq, i) => {
      const y = 270 + i * 64;
      const map = MAPS.find((m) => m.id === sq.map)!;
      this.page.add(text(this, cx + 52, y, `Squad ${sq.code.toUpperCase()}`, 18, COLORS.gold, { fontStyle: 'bold' }));
      this.page.add(text(this, cx + 52, y + 24, `${map.name} • ${DIFFICULTIES[sq.diff as DifficultyId].name}${sq.rejoin ? ' • in battle' : ''}`, 14, COLORS.muted));
      this.page.add(new Button(this, cx + 360, y + 20, sq.rejoin ? 'Rejoin' : 'Join', () => this.join(sq), { width: 100, height: 44, fontSize: 18, color: 0xb5652b }));
    });

    this.page.add(text(this, cx, 626, 'Your partner needs Contributor access (or higher) to this page to send their moves.', 14, '#7d86a8').setOrigin(0.5));
    this.page.add(new Button(this, cx, 676, 'Back', () => this.back(), { width: 200, height: 46 }));
  }

  // ------------------------------------------------------------------ host

  private async host(): Promise<void> {
    sfx.unlock();
    const code = newSquadCode();
    const diff = (DIFFICULTIES[settings.difficulty as DifficultyId] ?? DIFFICULTIES.regular).id;
    const map = this.mapId;
    this.mode = 'host';
    this.showWaiting(`Creating squad…`, () => this.cancel());
    const link = await openLink('host', code);
    if (this.mode !== 'host') { link?.close(); return; }
    if (!link) { this.status.setText('Could not open a squad room. Try again.'); this.showList(); return; }
    this.link = link;
    this.lobby!.presence({ il: { code, map, diff, open: true } });
    this.showWaiting(`Squad ${code.toUpperCase()} is open\n\n${MAPS.find((m) => m.id === map)!.name} • ${DIFFICULTIES[diff].name}\n\nWaiting for your partner to join…`, () => this.cancel());
    const seed = (Math.random() * 1e9) | 0;
    link.on('hello', () => {
      if (this.starting) return;
      const info: StartInfo = { map, diff, seed };
      link.send('start', info);
      // Repeated in case a message drops; not tracked, so leaving this scene doesn't cancel them.
      window.setTimeout(() => link.send('start', info), 500);
      window.setTimeout(() => link.send('start', info), 1200);
      this.launch(link, info);
    });
  }

  // ------------------------------------------------------------------ guest

  private async join(sq: Squad): Promise<void> {
    sfx.unlock();
    this.mode = 'joining';
    this.showWaiting(`Joining squad ${sq.code.toUpperCase()}…`, () => this.cancel());
    const link = await openLink('guest', sq.code);
    if (this.mode !== 'joining') { link?.close(); return; }
    if (!link) { this.status.setText('Could not reach that squad. Try again.'); this.showList(); return; }
    this.link = link;
    link.on('start', (info: StartInfo) => {
      if (this.starting || !info || !MAPS.some((m) => m.id === info.map)) return;
      this.launch(link, info);
    });
    let tries = 0;
    const hello = () => {
      if (++tries > 15 && this.mode === 'joining') { this.status.setText('The squad didn’t answer. It may have closed.'); this.cancel(); return; }
      link.send('hello', { v: 1 });
    };
    hello();
    this.timers.push(window.setInterval(hello, 1000));
  }

  // ------------------------------------------------------------------ shared

  private showWaiting(msg: string, onCancel: () => void): void {
    this.clear();
    const cx = GAME_WIDTH / 2;
    this.page.add(panel(this, cx - 300, 220, 600, 300));
    this.page.add(text(this, cx, 250, msg, 22, COLORS.text, { align: 'center', lineSpacing: 4 }).setOrigin(0.5, 0));
    const dots = text(this, cx, 470, '', 30, COLORS.gold).setOrigin(0.5);
    this.page.add(dots);
    this.tweens.addCounter({ from: 0, to: 3, duration: 1200, repeat: -1, onUpdate: (tw) => dots.active && dots.setText('•'.repeat(1 + Math.floor(tw.getValue() ?? 0)).padEnd(3, ' ')) });
    this.page.add(new Button(this, cx, 590, 'Cancel', onCancel, { width: 200, height: 46 }));
  }

  private cancel(): void {
    this.mode = 'list';
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.lobby?.presence({ il: null });
    this.link?.close();
    this.link = null;
    this.showList();
  }

  private launch(link: NetLink, info: StartInfo): void {
    if (this.starting) return;
    this.starting = true;
    const diff = (String(info.diff) in DIFFICULTIES ? info.diff : 'regular') as DifficultyId;
    this.scene.start('Game', { mapId: info.map, difficulty: diff, online: { link, seed: Number(info.seed) || 1 } });
  }
}
