import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/config/maps';
import type { TowerId } from '../src/config/towers';
import { playBot } from './bot';

/** A reasonable player: cheap towers early, detection before stealth waves, support and heavy later. */
const MIXED: TowerId[] = ['rifle', 'rifle', 'mortar', 'marksman', 'rifle', 'cryo', 'tesla', 'mortar', 'gatling', 'relay', 'breacher', 'marksman', 'tesla', 'mortar'];

describe('balance (simulated players)', () => {
  for (const map of MAPS) {
    it(`${map.name}: a sensible mixed build wins on Regular`, () => {
      const r = playBot(map, MIXED, true, 20);
      expect(r.status).toBe('victory');
      // Enemies that attack towers should matter without wiping the defence.
      expect(r.lost).toBeGreaterThan(0);
      expect(r.lost).toBeLessThan(12);
    });
    it(`${map.name}: spamming one cheap tower without upgrades loses`, () => {
      const r = playBot(map, ['rifle'], false, 14);
      expect(r.status).toBe('defeat');
    });
  }
});
