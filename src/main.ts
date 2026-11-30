import Phaser from 'phaser';
import { sfx } from './audio/Sfx';
import { GAME_HEIGHT, GAME_WIDTH } from './config/game';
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
import './style.css';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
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

// Unlock audio on the first gesture anywhere on the page.
const unlock = () => sfx.unlock();
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// Offline support: cache the game when served from a real website (not inside a sandboxed frame).
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && window.top === window.self) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode unavailable */ }); });
}

if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
