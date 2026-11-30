import Phaser from 'phaser';
import { generateTextures } from '../render/textures';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create(): void {
    generateTextures(this);
    document.getElementById('loading')?.remove();
    this.scene.start('Menu');
  }
}
