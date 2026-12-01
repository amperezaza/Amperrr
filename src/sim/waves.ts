import type { EnemyId, EnemyMod } from '../config/enemies';
import type { WaveDef } from '../config/waves';

interface Spawn { t: number; enemy: EnemyId; hpMul: number; mods?: EnemyMod[] }

export interface ActiveWave {
  wave: number; // 1-based
  spawns: Spawn[];
  cursor: number;
  time: number;
  /** Enemies of this wave still alive on the field. */
  alive: number;
}

/** Expands wave definitions into timed spawns and tracks which waves are running. */
export class WaveScheduler {
  readonly active: ActiveWave[] = [];
  /** Number of waves started so far. */
  started = 0;

  constructor(readonly waves: WaveDef[]) {}

  get total(): number { return this.waves.length; }
  get allStarted(): boolean { return this.started >= this.waves.length; }
  /** True while the most recently started wave still has enemies left to spawn. */
  get spawning(): boolean { return this.active.some((w) => w.cursor < w.spawns.length); }
  get done(): boolean { return this.allStarted && this.active.length === 0; }

  static expand(def: WaveDef): Spawn[] {
    const out: Spawn[] = [];
    for (const g of def.groups) for (let i = 0; i < g.count; i++) out.push({ t: g.delay + i * g.interval, enemy: g.enemy, hpMul: g.hpMul ?? 1, mods: g.mods });
    return out.sort((a, b) => a.t - b.t);
  }

  canStart(): boolean { return !this.allStarted && !this.spawning; }

  /** Starts the next wave. `overlap` lets it start while the previous wave is still arriving (wave timer). */
  start(overlap = false): ActiveWave | null {
    if (this.allStarted || (!overlap && this.spawning)) return null;
    const w: ActiveWave = { wave: this.started + 1, spawns: WaveScheduler.expand(this.waves[this.started]), cursor: 0, time: 0, alive: 0 };
    this.started++;
    this.active.push(w);
    return w;
  }

  /** Advances time and calls `spawn` for each enemy due. */
  update(dt: number, spawn: (enemy: EnemyId, wave: ActiveWave, hpMul: number, mods?: EnemyMod[]) => void): void {
    for (const w of this.active) {
      w.time += dt;
      while (w.cursor < w.spawns.length && w.spawns[w.cursor].t <= w.time) {
        const s = w.spawns[w.cursor];
        spawn(s.enemy, w, s.hpMul, s.mods);
        w.cursor++;
      }
    }
  }

  find(wave: number): ActiveWave | undefined { return this.active.find((w) => w.wave === wave); }

  /** Removes finished waves and returns their numbers. */
  collectCleared(): number[] {
    const cleared: number[] = [];
    for (let i = this.active.length - 1; i >= 0; i--) {
      const w = this.active[i];
      if (w.cursor >= w.spawns.length && w.alive <= 0) { cleared.push(w.wave); this.active.splice(i, 1); }
    }
    return cleared.sort((a, b) => a - b);
  }
}
