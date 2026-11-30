import Phaser from 'phaser';
import { GAME_SPEEDS, type DifficultyId } from '../config/game';
import type { MapDef } from '../config/maps';
import type { TowerId } from '../config/towers';
import type { Tower } from '../sim/types';
import { World } from '../sim/World';
import type { NetLink } from '../net/link';
import { Mirror } from '../net/snapshot';
import { loadout, perkMods } from './meta';
import { settings } from './storage';
import type { TowerId as TId } from '../config/towers';

/** Solo play, or one side of an online co-op game. */
export interface NetSetup { link: NetLink; seed: number }

/**
 * Shared state between the Game scene (map, input, rendering) and the UI scene (panel).
 * Emits 'build' when the chosen tower type changes and 'select' when the selected tower changes.
 */
export class Session extends Phaser.Events.EventEmitter {
  readonly world: World;
  buildType: TowerId | null = null;
  selected: Tower | null = null;
  speedIndex = 0;
  readonly net: NetLink | null;
  /** Guest only: keeps the local world in step with the host's. */
  readonly mirror: Mirror | null = null;
  /** Which wallet and towers are ours: 0 solo or host, 1 guest. */
  readonly me: number;
  /** The towers this player brought (build keys 1..n in this order). */
  readonly loadout: TId[] = loadout();

  constructor(readonly map: MapDef, readonly difficulty: DifficultyId = 'regular', online?: NetSetup) {
    super();
    this.net = online?.link ?? null;
    this.world = new World(map, { seed: online?.seed ?? (Math.random() * 1e9) | 0, difficulty, players: online ? 2 : 1, perks: online ? undefined : perkMods(), autoWaves: settings.autoWaves });
    this.me = this.net?.role === 'guest' ? 1 : 0;
    this.world.activePlayer = this.me;
    if (this.me === 1) this.mirror = new Mirror(this.world);
  }

  get online(): boolean { return this.net !== null; }
  get isGuest(): boolean { return this.me === 1; }
  get partnerGold(): number { return this.world.wallets[1 - this.me]?.gold ?? 0; }

  get speed(): number { return GAME_SPEEDS[this.speedIndex]; }

  setBuild(type: TowerId | null): void {
    if (type && !this.loadout.includes(type)) { this.emit('locked', type); return; }
    if (this.buildType === type) type = null;
    this.buildType = type;
    if (type) this.select(null);
    this.emit('build', type);
  }

  select(t: Tower | null): void {
    this.selected = t;
    if (t) { this.buildType = null; this.emit('build', null); }
    this.emit('select', t);
  }

  cycleSpeed(): void {
    if (this.isGuest) { this.net!.send('cmd', { c: 'speed', v: (this.speedIndex + 1) % GAME_SPEEDS.length }); return; }
    this.setSpeedIndex((this.speedIndex + 1) % GAME_SPEEDS.length);
  }

  setSpeedIndex(i: number): void {
    if (i === this.speedIndex || !(i >= 0 && i < GAME_SPEEDS.length)) return;
    this.speedIndex = i;
    this.emit('speed', this.speed);
  }
}
