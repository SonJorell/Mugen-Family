// ============================================================
// PlatformArena — Look of «Caída Libre»: island and platforms over Arica, zoom camera and HUD (FUN-10)
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { rosterEntry } from '../config/roster';
import type { PlatformWorld } from '../systems/PlatformWorld';
import { ensureFaceTexture } from './selection/fighterFaces';
import { FONT_NUMBER, FONT_UI } from './fonts';
import { C, CSS } from './theme';

const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;

/** Percent colour: white at 0 %, gold, orange, then red at PLATFORM.PERCENT_RED. */
export function percentColor(percent: number): number {
  const stops = [[0, 0xfdfbf7], [0.4, 0xffb800], [0.7, 0xff6a1f], [1, 0xd60029]] as const;
  const t = Math.min(1, Math.max(0, percent / GAME_CONFIG.PLATFORM.PERCENT_RED));
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const k = (t - t0) / (t1 - t0);
      const a = Phaser.Display.Color.ValueToColor(c0), b = Phaser.Display.Color.ValueToColor(c1);
      const mix = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, k * 100);
      return Phaser.Display.Color.GetColor(mix.r, mix.g, mix.b);
    }
  }
  return stops[stops.length - 1][1];
}

export class PlatformArena {
  private readonly ui: Phaser.Cameras.Scene2D.Camera;
  private readonly routed = new WeakSet<Phaser.GameObjects.GameObject>();
  private readonly route = () => this.routeNewObjects();
  private panels: { percent: Phaser.GameObjects.Text; stocks: Phaser.GameObjects.Image[]; last: number }[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** True after the first frame placed the camera (then it eases). */
  private placed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld, backdropKey: string) {
    this.drawBackdrop(backdropKey);
    this.drawPlatforms();
    const b = world.blast;
    const main = scene.cameras.main;
    main.setBounds(b.left, b.top, b.right - b.left, b.bottom - b.top);
    main.setZoom(1);
    // A second camera, never zoomed, draws everything pinned to the screen (HUD, touch buttons,
    // banners, pause): the main camera zooms the fight without shrinking the interface.
    this.ui = scene.cameras.add(0, 0, W, H).setName('ui');
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.route);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.route));
  }

  /** Each new object goes to one camera: pinned ones (scroll factor 0) to the UI camera, the rest to the main one. */
  private routeNewObjects(): void {
    for (const object of this.scene.children.list) {
      if (this.routed.has(object)) continue;
      this.routed.add(object);
      const pinned = (object as unknown as { scrollFactorX?: number }).scrollFactorX === 0;
      (pinned ? this.scene.cameras.main : this.ui).ignore(object);
    }
  }

  private drawBackdrop(key: string): void {
    const s = this.scene, b = this.world.blast, width = b.right - b.left;
    // Evening sky behind everything, then the Arica painting across the whole play area.
    const sky = s.add.graphics().setDepth(-2);
    sky.fillGradientStyle(0x1c2a55, 0x1c2a55, 0xf0925a, 0xf0925a, 1).fillRect(b.left, b.top, width, b.bottom - b.top);
    if (s.textures.exists(key)) {
      // Only the sky, the sea and the Morro of the painting (not its promenade floor), with the
      // horizon a little under the island; deep sea below, so the island floats.
      const image = s.add.image((b.left + b.right) / 2, 0, key).setOrigin(0.5, 0).setDepth(-1).setName('caida-libre-backdrop');
      const scale = width / image.width, keep = 0.72;
      image.setScale(scale).setCrop(0, 0, image.width, image.height * keep);
      image.y = this.world.main.top + 140 - image.height * keep * scale;
      s.add.graphics().setDepth(-1).fillGradientStyle(0x1d4a6b, 0x1d4a6b, 0x06111f, 0x06111f, 1)
        .fillRect(b.left, this.world.main.top + 140, width, b.bottom - this.world.main.top - 140);
    }
    // The void: darker towards the bottom, so falling reads as falling.
    const voidShade = s.add.graphics().setDepth(-0.5);
    voidShade.fillGradientStyle(0x0b1628, 0x0b1628, 0x0b1628, 0x0b1628, 0, 0, 0.75, 0.75)
      .fillRect(b.left, this.world.main.top + 160, width, b.bottom - this.world.main.top - 160);
  }

  private drawPlatforms(): void {
    const g = this.scene.add.graphics().setDepth(0.8).setName('caida-libre-platforms');
    const m = this.world.main;
    // Main island: a sandstone slab with a rocky underside that narrows (like the Morro's cliff).
    g.fillStyle(0x5e3d28, 1).lineStyle(3, C.ink, 0.6).fillPoints([
      new Phaser.Math.Vector2(m.left, m.top + 20), new Phaser.Math.Vector2(m.right, m.top + 20),
      new Phaser.Math.Vector2(m.right - 140, m.top + 170), new Phaser.Math.Vector2((m.left + m.right) / 2 + 60, m.top + 260),
      new Phaser.Math.Vector2((m.left + m.right) / 2 - 90, m.top + 230), new Phaser.Math.Vector2(m.left + 120, m.top + 160),
    ], true);
    g.fillStyle(0xc9a578, 1).fillRect(m.left, m.top, m.right - m.left, 22);
    g.fillStyle(0xfdfbf7, 0.55).fillRect(m.left, m.top, m.right - m.left, 4);
    g.lineStyle(3, C.ink, 0.7).strokeRect(m.left, m.top, m.right - m.left, 22);
    // Floating platforms: thin planks you can jump through from below.
    for (const p of this.world.platforms.filter(p => p.passThrough)) {
      g.fillStyle(0x5d4330, 0.95).fillRect(p.left, p.top, p.right - p.left, 14);
      g.fillStyle(0xffd8a0, 0.9).fillRect(p.left, p.top, p.right - p.left, 3);
      g.lineStyle(2, C.ink, 0.6).strokeRect(p.left, p.top, p.right - p.left, 14);
    }
  }

  /** Percent and stocks for both sides, pinned to the top corners (routed to the UI camera). */
  createHud(fighters: [Fighter, Fighter], ids: [string, string], tints: [number, number], stocks: number): void {
    this.panels = fighters.map((_, side) => {
      const left = side === 0, x = left ? 24 : W - 24, align = left ? 0 : 1, dir = left ? 1 : -1;
      const plate = this.scene.add.rectangle(x, 16, 300, 86, C.ink, 0.55).setOrigin(align, 0).setScrollFactor(0).setDepth(52)
        .setStrokeStyle(2, left ? C.primary : C.tertiary, 0.9);
      void plate;
      const face = ensureFaceTexture(this.scene, ids[side]);
      if (face) this.scene.add.image(x + dir * 40, 59, face).setDisplaySize(64, 64).setFlipX(!left).setTint(tints[side])
        .setScrollFactor(0).setDepth(53).setName(`caida-face-${side}`);
      this.scene.add.text(x + dir * 82, 22, rosterEntry(ids[side]).name.toUpperCase(), {
        fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.ivory,
      }).setOrigin(align, 0).setScrollFactor(0).setDepth(53);
      const percent = this.scene.add.text(x + dir * 82, 38, '0%', {
        fontFamily: FONT_NUMBER, fontSize: '48px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
      }).setOrigin(align, 0).setScrollFactor(0).setDepth(53).setName(`caida-percent-${side}`);
      const icons = Array.from({ length: stocks }, (_, i) => {
        const key = face ?? '__WHITE';
        return this.scene.add.image(x + dir * (210 + i * 24), 30, key).setDisplaySize(20, 20).setTint(tints[side])
          .setScrollFactor(0).setDepth(53).setName(`caida-stock-${side}-${i}`);
      });
      return { percent, stocks: icons, last: -1 };
    });
  }

  updateHud(fighters: [Fighter, Fighter], stocks: readonly number[]): void {
    this.panels.forEach((panel, side) => {
      const value = Math.floor(fighters[side].percent);
      if (value !== panel.last) {
        panel.last = value;
        panel.percent.setText(`${value}%`).setColor(Phaser.Display.Color.IntegerToColor(percentColor(value)).rgba);
      }
      panel.stocks.forEach((icon, i) => icon.setAlpha(i < stocks[side] ? 1 : 0.15));
    });
  }

  /**
   * Follows both fighters and zooms out as they move apart (PLATFORM.CAMERA). With reduced
   * motion the camera stays still, zoomed out over the whole island.
   */
  updateCamera(fighters: Fighter[]): void {
    const cam = this.scene.cameras.main, cfg = GAME_CONFIG.PLATFORM.CAMERA, m = this.world.main;
    if (this.reduced.matches || fighters.length === 0) {
      cam.setZoom(cfg.MIN_ZOOM);
      cam.centerOn((m.left + m.right) / 2, m.top - 120);
      return;
    }
    const xs = fighters.map(f => f.x), ys = fighters.map(f => f.y - 150);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const zoom = Phaser.Math.Clamp(Math.min(W / (maxX - minX + cfg.PADDING_X * 2), H / (maxY - minY + cfg.PADDING_Y * 2)), cfg.MIN_ZOOM, cfg.MAX_ZOOM);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    if (!this.placed) { this.placed = true; cam.setZoom(zoom); cam.centerOn(cx, cy); return; }
    cam.setZoom(Phaser.Math.Linear(cam.zoom, zoom, cfg.LERP));
    cam.centerOn(Phaser.Math.Linear(cam.midPoint.x, cx, cfg.LERP * 1.5), Phaser.Math.Linear(cam.midPoint.y, cy, cfg.LERP * 1.5));
  }

  /** A screen-edge point of the view nearest to where a fighter left the stage (for the burst). */
  exitPoint(x: number, y: number): { x: number; y: number } {
    const view = this.scene.cameras.main.worldView;
    return { x: Phaser.Math.Clamp(x, view.left + 40, view.right - 40), y: Phaser.Math.Clamp(y, view.top + 60, view.bottom - 40) };
  }
}
