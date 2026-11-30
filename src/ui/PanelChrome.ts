// ============================================================
// PanelChrome — Cohesive Arica Sunset 3D Arcade backdrop & helpers
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { C } from './theme';

/**
 * Draws the shared Arica Sunset Arcade backdrop across secondary screens (Modos, Caída Libre,
 * Sala en red, Configuración, Estadísticas y Tutorial): keeps the painted Arica coast alive
 * behind a rich dark sumi-ink/twilight veil, warm sunset corner glow and gold-orange framing rules.
 */
export function drawArcadeBackdrop(scene: Phaser.Scene, overlayAlpha = 0.78): void {
  const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;
  if (scene.textures.exists('menu_arica_coast')) {
    scene.add.image(W / 2, H / 2, 'menu_arica_coast').setDisplaySize(1324, 745).setAlpha(0.75);
  }
  const veil = scene.add.graphics();
  // Deep sumi-twilight gradient so ivory/gold/aqua text always pops with maximum contrast
  veil.fillGradientStyle(0x14101a, 0x10182d, 0x0b1224, 0x181118, overlayAlpha, overlayAlpha * 0.92, overlayAlpha * 0.98, overlayAlpha);
  veil.fillRect(0, 0, W, H);

  // Diagonal electric sunset sweep & warm Arica sun highlight
  veil.fillStyle(C.primary, 0.08).fillTriangle(0, 0, W * 0.56, 0, W * 0.22, H);
  veil.fillStyle(C.gold, 0.09).fillCircle(W - 120, 92, 290);
  veil.fillStyle(C.tertiary, 0.06).fillCircle(120, H - 110, 260);

  // Crisp gold-to-orange structural header rule + clean bottom bar matching the HUD
  veil.fillGradientStyle(C.primary, C.gold, C.primary, C.gold, 0.9, 0.65, 0.9, 0.65);
  veil.fillRect(64, 124, W - 128, 3);
  veil.fillStyle(C.ink, 0.72).fillRect(0, H - 48, W, 48);
  veil.lineStyle(1.5, C.gold, 0.35).lineBetween(0, H - 48, W, H - 48);
}

/**
 * Adds a hard Sumi-Ink offset shadow behind a centred rectangle (matching the main menu's
 * non-blurred arcade card look) and returns the shadow strips for container grouping.
 */
export function hardShadow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  offset = 5,
): Phaser.GameObjects.Rectangle[] {
  return [
    scene.add.rectangle(x - w / 2 + offset, y + h / 2, w, offset, C.ink, 0.92).setOrigin(0, 0),
    scene.add.rectangle(x + w / 2, y - h / 2 + offset, offset, h, C.ink, 0.92).setOrigin(0, 0),
  ];
}
