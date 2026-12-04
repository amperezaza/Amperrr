import Phaser from 'phaser';
import { sfx } from './audio/Sfx';
import { GAME_HEIGHT } from './config/game';
import { CANVAS_WIDTH } from './config/screen';
import { ArmoryScene } from './scenes/ArmoryScene';
import { BootScene } from './scenes/BootScene';
import { HQScene } from './scenes/HQScene';
import { StatsScene } from './scenes/StatsScene';
import { LoadoutScene } from './scenes/LoadoutScene';
import { CoopScene } from './scenes/CoopScene';
import { GameOverScene } from './scenes/GameOverScene';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { PauseScene } from './scenes/PauseScene';
import { SettingsScene } from './scenes/SettingsScene';
import { UIScene } from './scenes/UIScene';
import { initCloud } from './core/cloud';
import './style.css';

/**
 * Phaser runs every frame from one requestAnimationFrame callback and only asks for the next frame
 * after the current one finishes. A single error thrown anywhere in a frame (a rare boss skill, a
 * co-op message, an effect) used to stop that chain for good, and the game froze with no way out.
 * This keeps the loop alive: the error is logged, the frame is skipped and play goes on.
 */
const seenErrors = new Set<string>();
function reportFrameError(err: unknown): void {
  const key = String((err as Error)?.stack ?? err);
  if (seenErrors.size < 20 && !seenErrors.has(key)) { seenErrors.add(key); console.error('[Ironline] frame error (game kept running):', err); }
}
// Each scene's update is guarded on its own, so one scene's error doesn't stop the others or the drawing.
const sceneStep = Phaser.Scenes.Systems.prototype.step;
Phaser.Scenes.Systems.prototype.step = function (this: Phaser.Scenes.Systems, time: number, delta: number): void {
  try { sceneStep.call(this, time, delta); } catch (err) { reportFrameError(err); }
};
class SafeGame extends Phaser.Game {
  step(time: number, delta: number): void {
    try { super.step(time, delta); } catch (err) { reportFrameError(err); }
  }
}

const game = new SafeGame({
  type: Phaser.AUTO,
  parent: 'game',
  width: CANVAS_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#0f1322',
  // Transparent so the 3D battlefield can show through under the map area; the canvas CSS background keeps 2D looking the same.
  transparent: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, fullscreenTarget: 'app' },
  render: { antialias: true, powerPreference: 'high-performance' },
  input: { activePointers: 2 },
  fps: { target: 60, smoothStep: true },
  disableContextMenu: true,
  banner: false,
  scene: [BootScene, MenuScene, ArmoryScene, LoadoutScene, HQScene, StatsScene, CoopScene, GameScene, UIScene, PauseScene, SettingsScene, GameOverScene],
});

initCloud();

// Unlock audio on the first gesture anywhere on the page.
const unlock = () => sfx.unlock();
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// Offline support: cache the game when served from a real website (not inside a sandboxed frame).
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && window.top === window.self) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      // Look for a new version whenever the game comes back to the front (Safari keeps tabs alive for days).
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => undefined); });
    }).catch(() => { /* offline mode unavailable */ });
  });
}

if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
