// ============================================================
// FighterOverlays — Status gizmos (respawn pad, ledge ring, super charge, stun stars) & debug hitboxes
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { Hitbox, Hurtbox } from '../combat/Hitbox';

export interface StatusOverlayState {
  x: number;
  y: number;
  respawnPlatMs: number;
  onLedge: boolean;
  ledgeSide: -1 | 1;
  chargingSuper: boolean;
  stateTimer: number;
  stunned: boolean;
  attackBoosted: boolean;
}

export function drawFighterStatusOverlays(art: Phaser.GameObjects.Graphics, s: StatusOverlayState): void {
  art.clear();
  if (s.respawnPlatMs > 0) {
    const pulse = 0.72 + 0.25 * Math.sin(s.respawnPlatMs * 0.015);
    art.fillStyle(0x00e5ff, 0.28 * pulse).fillRoundedRect(s.x - 58, s.y + 2, 116, 14, 6);
    art.fillStyle(0xffb800, 0.92).fillRect(s.x - 48, s.y, 96, 5);
    art.lineStyle(2, 0xfdfbf7, 0.9).strokeRect(s.x - 48, s.y, 96, 5);
  }
  if (s.onLedge) {
    const gx = s.x - s.ledgeSide * 14;
    const gy = s.y - GAME_CONFIG.PLATFORM.LEDGE_GRAB.HANG_OFFSET_Y;
    art.lineStyle(3, 0x7fd4ff, 0.9).strokeCircle(gx, gy, 13);
    art.fillStyle(0xffd24d, 0.9).fillCircle(gx, gy, 5);
  }
  if (s.chargingSuper) {
    const charge = Math.min(1, s.stateTimer / 350);
    art.lineStyle(3, 0xf5bd75, 0.8).strokeCircle(s.x, s.y - 140, 40 + charge * 55);
    art.lineStyle(2, 0x9fe8e1, 0.8).strokeCircle(s.x, s.y - 140, 28 + charge * 42);
  }
  if (s.attackBoosted) {
    const pulse = 0.45 + 0.3 * Math.sin(Date.now() * 0.014);
    art.lineStyle(2.5, 0xff7b2e, pulse).strokeCircle(s.x, s.y - 105, 48);
  }
  if (s.stunned) {
    for (let i = 0; i < 3; i++) {
      const angle = s.stateTimer * 0.006 + (i * Math.PI * 2) / 3;
      art.fillStyle(0xffe49a, 1);
      art.fillCircle(s.x + Math.cos(angle) * 32, s.y - 265 + Math.sin(angle) * 9, 4);
    }
  }
}

export function drawFighterDebugBoxes(
  g: Phaser.GameObjects.Graphics | null,
  x: number,
  y: number,
  facingRight: boolean,
  hurtbox: Hurtbox,
  hitbox: Hitbox | null,
): void {
  g?.clear();
  if (!GAME_CONFIG.DEBUG_MODE || !g) return;
  if (GAME_CONFIG.SHOW_HURTBOXES) {
    const hr = hurtbox.getWorldRect(x, y, facingRight);
    g.lineStyle(2, 0x00ff00, 0.8);
    g.strokeRect(hr.worldX, hr.worldY, hr.width, hr.height);
  }
  if (GAME_CONFIG.SHOW_HITBOXES && hitbox?.active) {
    const hb = hitbox.getWorldRect(x, y, facingRight);
    g.lineStyle(2, 0xff0000, 0.9);
    g.strokeRect(hb.worldX, hb.worldY, hb.width, hb.height);
  }
  if (GAME_CONFIG.SHOW_ANCHOR) {
    g.fillStyle(0xffff00, 1);
    g.fillCircle(x, y, 4);
  }
}
