import Phaser from 'phaser';
import { generateTextures } from '../render/textures';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create(): void {
    // Always leave the loading screen, even if a texture fails to draw on this device.
    try { generateTextures(this); } catch (err) { console.error('[Ironline] texture error:', err); }
    document.getElementById('loading')?.remove();
    this.scene.start('Menu');
  }
}
