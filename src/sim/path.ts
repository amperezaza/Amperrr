import { COLS, ROWS, TILE } from '../config/game';

export interface Point { x: number; y: number }

/** Polyline path built from grid waypoints. Positions are looked up by distance travelled. */
export class Path {
  readonly points: Point[];
  readonly cumulative: number[];
  readonly length: number;
  /** Grid tiles the path covers, as `col,row` keys (only those inside the grid). */
  readonly tiles = new Set<string>();

  constructor(waypoints: [number, number][]) {
    if (waypoints.length < 2) throw new Error('Path needs at least two waypoints');
    this.points = waypoints.map(([c, r]) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }));
    this.cumulative = [0];
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1], b = this.points[i];
      this.cumulative.push(this.cumulative[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.length = this.cumulative[this.cumulative.length - 1];

    for (let i = 1; i < waypoints.length; i++) {
      const [c0, r0] = waypoints[i - 1], [c1, r1] = waypoints[i];
      if (c0 !== c1 && r0 !== r1) throw new Error('Path segments must be axis-aligned');
      const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
      for (let s = 0; s <= steps; s++) {
        const c = c0 + Math.sign(c1 - c0) * s, r = r0 + Math.sign(r1 - r0) * s;
        if (c >= 0 && c < COLS && r >= 0 && r < ROWS) this.tiles.add(`${c},${r}`);
      }
    }
  }

  /** Writes the position at distance `d` into `out` and returns the segment heading in radians. */
  sample(d: number, out: Point): number {
    const pts = this.points, cum = this.cumulative;
    if (d <= 0) { out.x = pts[0].x; out.y = pts[0].y; return Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x); }
    if (d >= this.length) {
      const n = pts.length - 1;
      out.x = pts[n].x; out.y = pts[n].y;
      return Math.atan2(pts[n].y - pts[n - 1].y, pts[n].x - pts[n - 1].x);
    }
    let i = 1;
    while (cum[i] < d) i++;
    const a = pts[i - 1], b = pts[i];
    const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1]);
    out.x = a.x + (b.x - a.x) * t;
    out.y = a.y + (b.y - a.y) * t;
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  get end(): Point { return this.points[this.points.length - 1]; }
}
