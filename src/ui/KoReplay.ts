// ============================================================
// KoReplay — Lightweight frame ring buffer & slow-motion K.O. highlight playback
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { FONT_UI } from './fonts';
import { C, CSS } from './theme';

interface PoseSnap {
  x: number;
  y: number;
  key: string;
  frame: string | number;
  flipX: boolean;
  scaleX: number;
  scaleY: number;
  tint: number;
  alpha: number;
}

interface ReplayFrame {
  p1: PoseSnap;
  p2: PoseSnap;
  camX: number;
  camY: number;
}

const MAX_FRAMES = 64; // ~1.05 s at 60 FPS

function snapPose(f: Fighter): PoseSnap {
  const s = f.sprite;
  return {
    x: f.x,
    y: f.y,
    key: s.texture.key,
    frame: s.frame.name,
    flipX: s.flipX,
    scaleX: s.scaleX,
    scaleY: s.scaleY,
    tint: s.tintTopLeft,
    alpha: s.alpha,
  };
}

/**
 * Records a lightweight rolling buffer of fighter poses during Classic combat so the deciding K.O.
 * blow can be replayed in dramatic slow motion (automatically after impact or on demand from the
 * post-match bar). Never allocates Phaser objects during normal gameplay.
 */
export class KoReplay {
  private buffer: ReplayFrame[] = [];
  private playback: {
    frames: ReplayFrame[];
    elapsed: number;
    durationMs: number;
    onDone?: () => void;
    savedCam: { x: number; y: number; zoom: number };
    savedPoses: [PoseSnap, PoseSnap];
    p1: Fighter;
    p2: Fighter;
    bars: Phaser.GameObjects.Graphics;
    badge: Phaser.GameObjects.Text;
  } | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  get active(): boolean {
    return this.playback !== null;
  }

  get hasClip(): boolean {
    return this.buffer.length >= 10;
  }

  reset(): void {
    this.stop();
    this.buffer.length = 0;
  }

  capture(p1: Fighter, p2: Fighter): void {
    if (this.playback) return;
    const cam = this.scene.cameras.main;
    this.buffer.push({
      p1: snapPose(p1),
      p2: snapPose(p2),
      camX: cam.scrollX,
      camY: cam.scrollY,
    });
    if (this.buffer.length > MAX_FRAMES) this.buffer.shift();
  }

  /** Plays the last `tailFrames` of the recorded K.O. at slow speed over `durationMs`. */
  play(p1: Fighter, p2: Fighter, durationMs = 860, tailFrames = 32, onDone?: () => void): boolean {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (this.buffer.length < 10) return false;
    this.stop();
    const frames = this.buffer.slice(-Math.min(tailFrames, this.buffer.length));
    const cam = this.scene.cameras.main;
    const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;
    const bars = this.scene.add.graphics().setScrollFactor(0).setDepth(185).setName('ko-replay-bars');
    bars.fillStyle(C.ink, 0.92).fillRect(0, 0, W, 38).fillRect(0, H - 38, W, 38);
    bars.lineStyle(2, C.primary, 0.95).lineBetween(0, 38, W, 38).lineBetween(0, H - 38, W, H - 38);
    const badge = this.scene.add.text(32, 10, '● REPETICIÓN K.O. · CÁMARA LENTA', {
      fontFamily: FONT_UI,
      fontSize: '15px',
      fontStyle: 'bold',
      color: CSS.gold,
      backgroundColor: 'rgba(18,17,20,0.8)',
      padding: { x: 10, y: 3 },
    }).setScrollFactor(0).setDepth(186).setName('ko-replay-badge');

    this.playback = {
      frames,
      elapsed: 0,
      durationMs,
      onDone,
      savedCam: { x: cam.scrollX, y: cam.scrollY, zoom: cam.zoom },
      savedPoses: [snapPose(p1), snapPose(p2)],
      p1,
      p2,
      bars,
      badge,
    };
    this.applyFrame(frames[0]);
    return true;
  }

  update(delta: number): void {
    const pb = this.playback;
    if (!pb) return;
    pb.elapsed += delta;
    const progress = Phaser.Math.Clamp(pb.elapsed / pb.durationMs, 0, 1);
    const idx = Math.min(pb.frames.length - 1, Math.floor(progress * pb.frames.length));
    this.applyFrame(pb.frames[idx]);
    // Gentle dramatic push-in toward the decisive blow.
    const cam = this.scene.cameras.main;
    cam.setZoom(GAME_CONFIG.CAMERA_ZOOM * (1 + 0.08 * Math.sin(progress * Math.PI)));
    pb.badge.setAlpha(0.75 + 0.25 * Math.sin(pb.elapsed * 0.014));
    if (pb.elapsed >= pb.durationMs) {
      const done = pb.onDone;
      this.stop();
      done?.();
    }
  }

  private applyFrame(frame: ReplayFrame): void {
    const pb = this.playback;
    if (!pb) return;
    for (const [f, snap] of [[pb.p1, frame.p1], [pb.p2, frame.p2]] as const) {
      if (this.scene.textures.exists(snap.key)) f.sprite.setTexture(snap.key, snap.frame);
      f.sprite
        .setPosition(snap.x, snap.y)
        .setFlipX(snap.flipX)
        .setScale(snap.scaleX, snap.scaleY)
        .setTint(snap.tint)
        .setAlpha(snap.alpha);
    }
    this.scene.cameras.main.setScroll(frame.camX, frame.camY);
  }

  stop(): void {
    const pb = this.playback;
    if (!pb) return;
    this.playback = null;
    for (const [f, snap] of [[pb.p1, pb.savedPoses[0]], [pb.p2, pb.savedPoses[1]]] as const) {
      if (f.sprite?.scene && this.scene.textures.exists(snap.key)) {
        f.sprite
          .setTexture(snap.key, snap.frame)
          .setPosition(snap.x, snap.y)
          .setFlipX(snap.flipX)
          .setScale(snap.scaleX, snap.scaleY)
          .setTint(snap.tint)
          .setAlpha(snap.alpha);
      }
    }
    if (this.scene.cameras?.main) {
      this.scene.cameras.main.setZoom(pb.savedCam.zoom).setScroll(pb.savedCam.x, pb.savedCam.y);
    }
    pb.bars.destroy();
    pb.badge.destroy();
  }

  destroy(): void {
    this.stop();
    this.buffer.length = 0;
  }
}
