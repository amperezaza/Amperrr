import Phaser from 'phaser';
import { GAME_WIDTH } from '../config/game';
import { TOWER_CATEGORIES } from '../config/towers';
import { Button } from './Button';

/** A row of category buttons (Beginner ... Hardcore). Returns the buttons so the caller can add them to its page. */
export function categoryTabs(scene: Phaser.Scene, y: number, current: number, pick: (i: number) => void): Button[] {
  const n = TOWER_CATEGORIES.length, w = 190, gap = 10;
  return TOWER_CATEGORIES.map((c, i) => {
    const b = new Button(scene, GAME_WIDTH / 2 + (i - (n - 1) / 2) * (w + gap), y, c.name, () => pick(i), { width: w, height: 38, fontSize: 16, color: c.color });
    b.setActiveState(i === current);
    return b;
  });
}
