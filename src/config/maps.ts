export type MapTheme = 'desert' | 'urban' | 'snow';

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  theme: MapTheme;
  /** Path waypoints in grid coordinates (tile centers). First may sit off-grid so enemies walk in. */
  path: [number, number][];
  /** Tiles that cannot be built on (crates, wrecks, rocks). */
  blocked: [number, number][];
  palette: { ground: number; groundAlt: number; road: number; roadEdge: number; deco: number; line: number };
  seed: number;
  /** Health multiplier for every enemy on this map. */
  difficulty: number;
}

export const MAPS: MapDef[] = [
  {
    id: 'dustline', name: 'Dustline Outpost', blurb: 'A winding desert supply road. Good for learning.', theme: 'desert',
    path: [[-1, 2], [3, 2], [3, 9], [7, 9], [7, 2], [12, 2], [12, 9], [14, 9]],
    blocked: [[5, 5], [9, 6], [10, 6], [1, 6], [14, 3], [15, 3], [9, 10], [0, 10]],
    palette: { ground: 0xc8a96a, groundAlt: 0xc0a062, road: 0x55524c, roadEdge: 0x3a3833, deco: 0x9c8350, line: 0xe8d27a },
    seed: 7, difficulty: 1,
  },
  {
    id: 'rustport', name: 'Rustport Docks', blurb: 'Long straights through a ruined harbour.', theme: 'urban',
    path: [[9, -1], [9, 2], [2, 2], [2, 5], [13, 5], [13, 10], [5, 10], [5, 8]],
    blocked: [[6, 7], [7, 7], [11, 8], [15, 0], [0, 9], [4, 0], [14, 2], [8, 11]],
    palette: { ground: 0x7d8085, groundAlt: 0x767a7f, road: 0x3f4247, roadEdge: 0x2a2c30, deco: 0x5f6368, line: 0xf2f2f2 },
    seed: 21, difficulty: 1.1,
  },
  {
    id: 'whiteridge', name: 'Whiteridge Pass', blurb: 'A frozen mountain pass. For veterans.', theme: 'snow',
    path: [[-1, 9], [4, 9], [4, 3], [9, 3], [9, 8], [13, 8], [13, 1], [15, 1]],
    blocked: [[6, 6], [7, 6], [11, 5], [2, 1], [15, 10], [1, 4], [10, 10], [6, 0]],
    palette: { ground: 0xdfe8ee, groundAlt: 0xd5e0e8, road: 0x8a8f96, roadEdge: 0x6a7078, deco: 0xb7c7d3, line: 0xffffff },
    seed: 33, difficulty: 1.2,
  },
];
