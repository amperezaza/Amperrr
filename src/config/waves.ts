import { ENEMIES, type EnemyId } from './enemies';

export interface SpawnGroup {
  enemy: EnemyId;
  count: number;
  /** Seconds between spawns in this group. */
  interval: number;
  /** Seconds after wave start before the first spawn. */
  delay: number;
  /** Extra health multiplier for this group (stacks with wave scaling). */
  hpMul?: number;
}
export interface WaveDef { title?: string; groups: SpawnGroup[] }

const g = (enemy: EnemyId, count: number, interval: number, delay = 0, hpMul?: number): SpawnGroup => ({ enemy, count, interval, delay, hpMul });
const w = (groups: SpawnGroup[], title?: string): WaveDef => ({ groups, title });

/** 20 waves. Mini-bosses on 7, 13 and 15, bosses on 10 and 20. Regular health scales via waveHpScale(). */
export const WAVES: WaveDef[] = [
  w([g('trooper', 8, 1.1)]),
  w([g('trooper', 10, 0.9), g('raider', 4, 0.8, 6)]),
  w([g('trooper', 10, 0.75), g('drone', 10, 0.35, 4)]),
  w([g('trooper', 6, 0.9), g('sapper', 4, 1.6, 3)], 'Sapper Squad'),
  w([g('bulwark', 4, 2), g('trooper', 10, 0.6, 1), g('raider', 6, 0.5, 6)]),
  w([g('drone', 24, 0.25), g('kamikaze', 4, 1.2, 3), g('medic', 2, 3, 2)], 'Drone Swarm'),
  w([g('walker', 1, 1), g('trooper', 10, 0.8, 2)], 'Siege Walker'),
  w([g('ghost', 6, 1.2), g('trooper', 8, 0.7, 2)], 'Stealth Operation'),
  w([g('rocketeer', 4, 2), g('bulwark', 5, 1.4, 2), g('medic', 3, 2.5, 3)]),
  w([g('warlord', 1, 1), g('trooper', 12, 0.8, 2), g('sapper', 4, 1.5, 6)], 'Warlord'),
  w([g('carrier', 6, 1.4), g('grenadier', 4, 2, 4), g('raider', 12, 0.4, 3)]),
  w([g('bulwark', 10, 1.0), g('brute', 3, 2.5, 4), g('medic', 3, 2, 5)], 'Armored Column'),
  w([g('walker', 1, 1, 0, 1.3), g('rocketeer', 6, 1.6, 3), g('kamikaze', 8, 0.7, 5)], 'Siege Walker'),
  w([g('ghost', 12, 0.7), g('raider', 20, 0.3, 3), g('sapper', 6, 1.2, 5)], 'Shadow Raid'),
  w([g('walker', 2, 7, 0, 1.5), g('drone', 30, 0.25, 3), g('grenadier', 6, 1.5, 6)], 'Twin Walkers'),
  w([g('trooper', 28, 0.3), g('bulwark', 12, 0.9, 4), g('medic', 5, 2, 6), g('rocketeer', 4, 1.8, 8)]),
  w([g('raider', 38, 0.22), g('carrier', 10, 1, 5), g('kamikaze', 10, 0.6, 7)], 'Blitz'),
  w([g('brute', 10, 1.4), g('ghost', 14, 0.6, 3), g('sapper', 10, 0.9, 6), g('medic', 6, 1.6, 4)]),
  w([g('trooper', 24, 0.3), g('raider', 24, 0.3, 4), g('carrier', 12, 0.8, 7), g('grenadier', 8, 1.2, 9), g('rocketeer', 8, 1.3, 10)], 'All-Out Assault'),
  w([g('juggernaut', 1, 1), g('bulwark', 10, 1.2, 3), g('raider', 20, 0.4, 8), g('ghost', 10, 0.8, 12)], 'Juggernaut'),
];

const isBoss = (id: EnemyId) => !!(ENEMIES[id].boss || ENEMIES[id].miniBoss);
export const BOSS_WAVES = WAVES.map((wv, i) => (wv.groups.some((s) => isBoss(s.enemy)) ? i + 1 : 0)).filter(Boolean);
