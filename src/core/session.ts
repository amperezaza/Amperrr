import Phaser from 'phaser';
import { GAME_SPEEDS, type DifficultyId } from '../config/game';
import type { MapDef } from '../config/maps';
import type { TowerId } from '../config/towers';
import type { Tower } from '../sim/types';
import { World } from '../sim/World';

/**
 * Shared state between the Game scene (map, input, rendering) and the UI scene (panel).
 * Emits 'build' when the chosen tower type changes and 'select' when the selected tower changes.
 */
export class Session extends Phaser.Events.EventEmitter {
  readonly world: World;
  buildType: TowerId | null = null;
  selected: Tower | null = null;
  speedIndex = 0;

  constructor(readonly map: MapDef, readonly difficulty: DifficultyId = 'regular') {
    super();
    this.world = new World(map, { seed: (Math.random() * 1e9) | 0, difficulty });
  }

  get speed(): number { return GAME_SPEEDS[this.speedIndex]; }

  setBuild(type: TowerId | null): void {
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
    this.speedIndex = (this.speedIndex + 1) % GAME_SPEEDS.length;
    this.emit('speed', this.speed);
  }
}
