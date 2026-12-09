// ============================================================
// FighterPlatformMotion — «Caída Libre» platform landings, moving decks, respawn pad & ledge grab
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { AnimationRegistry } from '../animation/AnimationRegistry';
import type { CombatState } from '../combat/CombatState';
import type { Platform, PlatformWorld } from '../systems/PlatformWorld';

/** Launch speed of a hit in «Caída Libre» (GAME_CONFIG.PLATFORM.KNOCKBACK). */
export function platformKnockback(percent: number, damage: number, weight: number): number {
  const kb = GAME_CONFIG.PLATFORM.KNOCKBACK;
  return ((kb.BASE + kb.PER_PERCENT * percent) * (1 + kb.PER_DAMAGE * damage)) / Math.max(0.3, weight);
}

export interface PlatformMotionHost {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  isGrounded: boolean;
  facingRight: boolean;
  respawnPlatMs: number;
  ledgeSide: -1 | 1;
  readonly onLedge: boolean;
  recoveryUsed: boolean;
  sprite: Phaser.GameObjects.Image;
  combatState: CombatState;
  playAnimation(animName: string, forceRestart?: boolean): void;
}

export interface PlatformMotionHooks {
  scene: Phaser.Scene;
  registry: AnimationRegistry;
  world: PlatformWorld;
  jumpAnimation: string;
  dropThroughMs: number;
  ledgeCooldownMs: number;
  ledgeHoldMs: number;
  jumpsUsed: number;
  standingPlatform: Platform | null;
  onLand(): void;
}

export function stepPlatformMovement(host: PlatformMotionHost, h: PlatformMotionHooks, delta: number): void {
  const { world } = h;
  const dt = delta / 1000;
  const frames = delta / (1000 / 60);
  h.dropThroughMs = Math.max(0, h.dropThroughMs - delta);

  if (host.respawnPlatMs > 0) {
    host.respawnPlatMs = Math.max(0, host.respawnPlatMs - delta);
    const acted = Math.abs(host.velocityX) > 25 || !host.isGrounded
      || host.combatState.state === 'ATTACKING' || host.combatState.state === 'CROUCHING' || host.combatState.state === 'DASHING';
    if (!acted && host.respawnPlatMs > 0) {
      host.velocityX = 0;
      host.velocityY = 0;
      host.isGrounded = true;
      host.sprite.setPosition(host.x, host.y);
      return;
    }
    host.respawnPlatMs = 0;
    if (!world.support(host.x, host.y)) {
      host.isGrounded = false;
      h.standingPlatform = null;
    }
  }

  if (h.ledgeHoldMs > 0) {
    host.velocityX = 0;
    host.velocityY = 0;
    host.sprite.setPosition(host.x, host.y);
    return;
  }

  // Ride a moving platform smoothly while standing on it.
  if (host.isGrounded && h.standingPlatform && (h.standingPlatform.dx || h.standingPlatform.dy)) {
    host.x += h.standingPlatform.dx ?? 0;
    host.y = h.standingPlatform.top;
  }

  const prevY = host.y;
  host.x += host.velocityX * dt;
  host.y += host.velocityY * dt;

  if (host.isGrounded) {
    const sup = world.support(host.x, host.y);
    if (sup) {
      h.standingPlatform = sup;
      host.y = sup.top;
    } else {
      h.standingPlatform = null;
      host.isGrounded = false;
      h.ledgeCooldownMs = Math.max(h.ledgeCooldownMs, 360);
      if (host.combatState.canAct()) {
        host.combatState.setState('JUMPING');
        host.playAnimation(h.jumpAnimation, true);
      }
    }
  } else if (host.velocityY >= 0) {
    const platform = world.landing(host.x, prevY, host.y, h.dropThroughMs > 0);
    if (platform) {
      h.standingPlatform = platform;
      host.y = platform.top;
      host.velocityY = 0;
      h.onLand();
    } else if (
      host.velocityY > 40 && h.ledgeCooldownMs <= 0 && h.dropThroughMs <= 0
      && (host.combatState.canAct() || host.combatState.state === 'JUMPING')
    ) {
      const ledge = world.ledgeNear(host.x, host.y);
      if (ledge) {
        host.x = ledge.x;
        host.y = ledge.y;
        host.velocityX = 0;
        host.velocityY = 0;
        h.ledgeHoldMs = GAME_CONFIG.PLATFORM.LEDGE_GRAB.MAX_MS;
        host.ledgeSide = ledge.side;
        h.jumpsUsed = 0;
        host.recoveryUsed = false;
        host.facingRight = ledge.side < 0;
        host.sprite.setFlipX(!host.facingRight);
        host.combatState.setState('JUMPING');
        host.playAnimation(h.registry.has('CROUCH') ? 'CROUCH' : 'JUMP', true);
        if (h.scene.cache.audio.exists('menu-whoosh')) {
          h.scene.sound.play('menu-whoosh', { volume: 0.35, detune: 480 });
        }
      }
    }
  }

  if (host.isGrounded) {
    host.velocityX *= Math.pow(0.7, frames);
    if (Math.abs(host.velocityX) < 1) host.velocityX = 0;
  } else if (h.ledgeHoldMs <= 0) {
    host.velocityX *= Math.pow(GAME_CONFIG.PLATFORM.AIR_DRAG, frames);
  }
  host.sprite.setPosition(host.x, host.y);
}
