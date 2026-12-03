import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Fx3D } from '../src/render3d/Fx3D';

// v2.4.2: effects must not pile up without limit in huge fights (that froze iPads).
describe('3D effect caps', () => {
  for (const low of [false, true]) {
    it(`keeps live effects bounded (${low ? 'low' : 'high'} graphics)`, () => {
      const scene = new THREE.Scene(), fx = new Fx3D(scene, low);
      for (let i = 0; i < 2000; i++) {
        fx.fireball(100, 100, 60);
        fx.burst(100, 100, 0xffffff, 12);
        fx.ring(100, 100, 50, 0xffffff, 500);
        fx.beam([{ x: 0, y: 0, h: 0.4 }, { x: 200, y: 50, h: 0.3 }], 0xffffff, 3, 0.2, 0.1);
        if (i % 10 === 0) fx.update(1 / 60);
      }
      const c = fx.counts;
      expect(c.parts).toBeLessThanOrEqual(low ? 140 : 320);
      expect(c.rings).toBeLessThanOrEqual(48);
      expect(c.beams).toBeLessThanOrEqual(low ? 20 : 40);
      expect(scene.children.length).toBeLessThan(500);
      for (let i = 0; i < 600; i++) fx.update(1 / 60);
      expect(fx.counts.parts + fx.counts.rings + fx.counts.beams).toBe(0);
      fx.dispose();
    });
  }
});
