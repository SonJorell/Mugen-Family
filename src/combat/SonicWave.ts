import Phaser from 'phaser';
import { ActiveBox } from './Hitbox';
import { GAME_CONFIG } from '../config/gameConfig';

export type WaveStyle = 'sonic' | 'quake' | 'ball' | 'pan';

/** Shared procedural renderer for non-sprite wave projectiles (used by both host and network guests). */
export function drawSonicWaveGraphics(
  art: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  direction: number,
  style: Exclude<WaveStyle, 'pan'>,
  age: number,
): void {
  if (style === 'ball') {
    const g = art.setPosition(x, y).setScale(direction, 1);
    g.lineStyle(3, 0x9ce8ff, 0.65).lineBetween(-70, -12, -32, -12).lineBetween(-86, 4, -34, 4);
    g.fillStyle(0xf9f8e9).fillCircle(0, 0, 22);
    g.lineStyle(2, 0x162d43).strokeCircle(0, 0, 22);
    const a = age * 0.012;
    const points = Array.from({ length: 5 }, (_, i) => ({ x: Math.cos(a + i * Math.PI * 2 / 5) * 9, y: Math.sin(a + i * Math.PI * 2 / 5) * 9 }));
    g.fillStyle(0x162d43).fillPoints(points, true);
    for (const p of points) {
      g.lineStyle(1.5, 0x162d43).lineBetween(p.x, p.y, p.x * 2.35, p.y * 2.35);
      g.fillCircle(p.x * 2.1, p.y * 2.1, 4);
    }
    return;
  }
  if (style === 'quake') {
    const g = art.setPosition(x, y + 70).setScale(direction, 1);
    const pulse = Math.sin(age * 0.03);
    g.fillStyle(0x8a6a4a, 0.55).fillEllipse(-20, -10, 150, 34 + pulse * 6);
    g.fillStyle(0xc9a37a, 0.6).fillEllipse(-5, -22, 96, 26);
    for (let i = 0; i < 5; i++) {
      const h = 30 + ((i * 37 + Math.floor(age / 60) * 13) % 45);
      const px = -60 + i * 26;
      g.fillStyle([0x5b4430, 0x7d5c3d, 0x9c7a55][i % 3], 0.95);
      g.fillTriangle(px - 10, 0, px + 10, 0, px + 2, -h);
    }
    g.lineStyle(4, 0xf5bd75, 0.8).beginPath();
    g.arc(-30, 0, 58 + pulse * 5, -1.4, 0, false);
    g.strokePath();
    return;
  }
  art.setPosition(x, y).setScale(direction, 1);
  for (let i = 0; i < 3; i++) {
    art.lineStyle(12 - i * 3, [0x65438e, 0xef709d, 0xb6fff3][i], 0.85);
    art.beginPath();
    art.arc(-42 - i * 13, 0, 62 + i * 7, -1.05, 1.05, false);
    art.strokePath();
  }
  art.lineStyle(2, 0xfff2d8, 0.9);
  art.beginPath();
  for (let i = 0; i <= 32; i++) {
    const px = -38 + i * 2, py = Math.sin(i * 0.65 - age * 0.03) * 12;
    if (!i) art.moveTo(px, py); else art.lineTo(px, py);
  }
  art.strokePath();
}

/**
 * One travelling super/command projectile: world-space hitbox and artwork share the same position.
 */
export class SonicWave {
  active = true;
  private age = 0;
  private art: Phaser.GameObjects.Graphics;
  private pan?: Phaser.GameObjects.Image;
  private readonly launchY: number;
  constructor(scene: Phaser.Scene, public x: number, public y: number, readonly direction: number, readonly style: WaveStyle = 'sonic') {
    this.art = scene.add.graphics().setDepth(18);
    this.launchY = y;
    if (style === 'pan') {
      this.pan = scene.add.image(x, y, 'mai-pan').setDisplaySize(90, 46).setDepth(18);
      if (!scene.sound.locked && scene.cache.audio.exists('sfx-pan-clang')) {
        scene.sound.play('sfx-pan-clang', { volume: 0.65 });
      }
    }
    this.draw();
  }
  get ageMs(): number { return this.age; }
  update(delta: number): void {
    if (!this.active) return;
    this.age += delta;
    if (this.pan) this.y = this.launchY - 38 * Math.sin(Math.PI * this.age / 900) + 70 * (this.age / 900) ** 2;
    const quake = this.style === 'quake';
    this.x += this.direction * (quake ? 520 : this.style === 'ball' ? 780 : 640) * delta / 1000;
    if (this.age >= (quake ? 1050 : 900) || this.x < 0 || this.x > GAME_CONFIG.STAGE_WIDTH) this.destroy();
    else this.draw();
  }
  get bounds(): ActiveBox {
    if (this.style === 'pan' || this.style === 'ball') return { worldX: this.x - 22, worldY: this.y - 22, width: 44, height: 44 };
    // The quake hugs the floor (y is 70 px above it), so a jump clears it.
    return this.style === 'quake'
      ? { worldX: this.x - 45, worldY: this.y - 40, width: 90, height: 110 }
      // Only the solid core hits; the outer sound trails leave room for a timed double jump.
      : { worldX: this.x - 32, worldY: this.y - 40, width: 64, height: 80 };
  }
  private draw(): void {
    if (this.pan) {
      this.pan.setPosition(this.x, this.y).setRotation(this.x * 0.012).setFlipX(this.direction < 0);
      return;
    }
    this.art.clear();
    drawSonicWaveGraphics(this.art, this.x, this.y, this.direction, this.style as Exclude<WaveStyle, 'pan'>, this.age);
  }
  destroy(): void { if (this.active) { this.active = false; this.art.destroy(); this.pan?.destroy(); } }
}
