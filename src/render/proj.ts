import type Phaser from 'phaser';

/**
 * Maps a point on the battlefield (world pixels, plus height in tiles) to where it appears
 * on screen. In 2D this is the identity; in 3D it follows the tilted camera.
 * k = screen pixels per world pixel at that spot; squash = how flat a ground circle looks.
 */
export interface Projector {
  pt(x: number, y: number, h?: number): { x: number; y: number; k: number };
  squash(x: number, y: number): number;
}

export const FLAT: Projector = { pt: (x, y) => ({ x, y, k: 1 }), squash: () => 1 };

/** Draws shapes given in world coordinates onto a Phaser Graphics, through a projector. */
export class WorldGfx {
  constructor(readonly g: Phaser.GameObjects.Graphics, private readonly proj: () => Projector) {}
  private get p(): Projector { return this.proj(); }
  get flat(): boolean { return this.p === FLAT; }

  clear(): this { this.g.clear(); return this; }
  fillStyle(color: number, alpha = 1): this { this.g.fillStyle(color, alpha); return this; }
  lineStyle(width: number, color: number, alpha = 1): this { this.g.lineStyle(width, color, alpha); return this; }

  fillCircle(x: number, y: number, r: number): this {
    if (this.flat) { this.g.fillCircle(x, y, r); return this; }
    const c = this.p.pt(x, y), rx = r * c.k;
    this.g.fillEllipse(c.x, c.y, rx * 2, rx * 2 * this.p.squash(x, y), 40);
    return this;
  }
  strokeCircle(x: number, y: number, r: number): this {
    if (this.flat) { this.g.strokeCircle(x, y, r); return this; }
    const c = this.p.pt(x, y), rx = r * c.k;
    this.g.strokeEllipse(c.x, c.y, rx * 2, rx * 2 * this.p.squash(x, y), 40);
    return this;
  }
  lineBetween(x1: number, y1: number, x2: number, y2: number, h = 0): this {
    const a = this.p.pt(x1, y1, h), b = this.p.pt(x2, y2, h);
    this.g.lineBetween(a.x, a.y, b.x, b.y);
    return this;
  }
  private quad(x: number, y: number, w: number, h: number): Phaser.Types.Math.Vector2Like[] {
    return [this.p.pt(x, y), this.p.pt(x + w, y), this.p.pt(x + w, y + h), this.p.pt(x, y + h)];
  }
  fillRect(x: number, y: number, w: number, h: number): this {
    if (this.flat) { this.g.fillRect(x, y, w, h); return this; }
    this.g.fillPoints(this.quad(x, y, w, h), true);
    return this;
  }
  strokeRect(x: number, y: number, w: number, h: number): this {
    if (this.flat) { this.g.strokeRect(x, y, w, h); return this; }
    this.g.strokePoints(this.quad(x, y, w, h), true);
    return this;
  }
  fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): this {
    const a = this.p.pt(x1, y1), b = this.p.pt(x2, y2), c = this.p.pt(x3, y3);
    this.g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    return this;
  }
}
