// ============================================================
// PlatformArena — Look of «Caída Libre»: islands and platforms over Arica, zoom camera, HUD for
// up to six fighters, name tags and arrows for fighters off the view (FUN-10)
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import { rosterEntry } from '../config/roster';
import type { Platform, PlatformWorld } from '../systems/PlatformWorld';
import { ensureFaceTexture } from './selection/fighterFaces';
import { FONT_NUMBER, FONT_UI } from './fonts';
import { C, CSS } from './theme';

const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;

/** Colour of each slot: tag, card rim and off-screen arrow (J1 orange-red, J2 aqua, then CPU colours). */
export const SLOT_COLORS = [C.primary, C.tertiary, 0x9be564, 0xffb800, 0xc77dff, 0xff6fb5] as const;

/** Percent colour: white at 0 %, gold, orange, then red at PLATFORM.PERCENT_RED. */
export function percentColor(percent: number): number {
  const stops = [[0, 0xfdfbf7], [0.4, 0xffb800], [0.7, 0xff6a1f], [1, 0xd60029]] as const;
  const t = Math.min(1, Math.max(0, percent / GAME_CONFIG.PLATFORM.PERCENT_RED));
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      const k = (t - t0) / (t1 - t0);
      const mix = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(c0), Phaser.Display.Color.ValueToColor(c1), 100, k * 100);
      return Phaser.Display.Color.GetColor(mix.r, mix.g, mix.b);
    }
  }
  return stops[stops.length - 1][1];
}

/** One fighter as the arena shows it. */
export interface ArenaSlot { fighter: Fighter; characterId: string; tint: number; tag: string }

export class PlatformArena {
  private readonly ui: Phaser.Cameras.Scene2D.Camera;
  private readonly routed = new WeakSet<Phaser.GameObjects.GameObject>();
  private readonly route = () => this.routeNewObjects();
  private cards: { percent: Phaser.GameObjects.Text; stocks: Phaser.GameObjects.Arc[]; card: Phaser.GameObjects.Rectangle; last: number }[] = [];
  private tags: Phaser.GameObjects.Text[] = [];
  private arrows?: Phaser.GameObjects.Graphics;
  private slots: ArenaSlot[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** True after the first frame placed the camera (then it eases). */
  private placed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld) {
    const backdrop = GAME_CONFIG.STAGES.find(stage => stage.id === world.map.backdrop) ?? GAME_CONFIG.STAGES[0];
    this.drawBackdrop(backdrop.textureKey);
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
    const s = this.scene, b = this.world.blast, width = b.right - b.left, horizon = this.world.main.top + 140;
    s.add.graphics().setDepth(-2).fillGradientStyle(0x1c2a55, 0x1c2a55, 0xf0925a, 0xf0925a, 1)
      .fillRect(b.left, b.top, width, horizon - b.top);
    if (s.textures.exists(key)) {
      // Only the sky, the sea and the hills of the painting (not its promenade floor), with the
      // horizon a little under the islands; deep sea below, so the islands float.
      const image = s.add.image((b.left + b.right) / 2, 0, key).setOrigin(0.5, 0).setDepth(-1).setName('caida-libre-backdrop');
      const scale = width / image.width, keep = 0.72;
      image.setScale(scale).setCrop(0, 0, image.width, image.height * keep);
      image.y = horizon - image.height * keep * scale;
    }
    s.add.graphics().setDepth(-1).fillGradientStyle(0x1d4a6b, 0x1d4a6b, 0x06111f, 0x06111f, 1)
      .fillRect(b.left, horizon, width, b.bottom - horizon);
  }

  private drawIsland(g: Phaser.GameObjects.Graphics, p: Platform, depth: number): void {
    const mid = (p.left + p.right) / 2, w = p.right - p.left;
    const rock = [
      new Phaser.Math.Vector2(p.left, p.top + 20), new Phaser.Math.Vector2(p.right, p.top + 20),
      new Phaser.Math.Vector2(p.right - w * 0.12, p.top + depth * 0.65), new Phaser.Math.Vector2(mid + w * 0.05, p.top + depth),
      new Phaser.Math.Vector2(mid - w * 0.08, p.top + depth * 0.88), new Phaser.Math.Vector2(p.left + w * 0.1, p.top + depth * 0.6),
    ];
    g.fillStyle(0x5e3d28, 1).fillPoints(rock, true);
    g.lineStyle(3, C.ink, 0.6).strokePoints(rock, true);
    g.fillStyle(0xc9a578, 1).fillRect(p.left, p.top, w, 22);
    g.fillStyle(0xfdfbf7, 0.55).fillRect(p.left, p.top, w, 4);
    g.lineStyle(3, C.ink, 0.7).strokeRect(p.left, p.top, w, 22);
  }

  private drawPlatforms(): void {
    const g = this.scene.add.graphics().setDepth(0.8).setName('caida-libre-platforms');
    for (const p of this.world.platforms.filter(q => !q.passThrough)) this.drawIsland(g, p, p === this.world.main ? 260 : 170);
    // Floating platforms: thin planks you can jump through from below.
    for (const p of this.world.platforms.filter(q => q.passThrough)) {
      g.fillStyle(0x5d4330, 0.95).fillRect(p.left, p.top, p.right - p.left, 14);
      g.fillStyle(0xffd8a0, 0.9).fillRect(p.left, p.top, p.right - p.left, 3);
      g.lineStyle(2, C.ink, 0.6).strokeRect(p.left, p.top, p.right - p.left, 14);
    }
  }

  /**
   * Cards for every fighter in a row at the top (face, name, percent, stocks, slot colour), a tag
   * over each fighter (J1, J2, CPU) and arrows for those off the view.
   */
  createHud(slots: ArenaSlot[], stocks: number): void {
    this.slots = slots;
    const n = slots.length, gap = 8, cardW = Math.min(300, (W - 40 - gap * (n - 1)) / n), cardH = 74;
    const left = (W - (cardW * n + gap * (n - 1))) / 2;
    const compact = cardW < 220;
    this.cards = slots.map((slot, i) => {
      const x = left + i * (cardW + gap), color = SLOT_COLORS[i % SLOT_COLORS.length];
      const card = this.scene.add.rectangle(x, 8, cardW, cardH, C.ink, 0.55).setOrigin(0, 0).setScrollFactor(0).setDepth(52)
        .setStrokeStyle(3, color, 0.95).setName(`caida-card-${i}`);
      const face = ensureFaceTexture(this.scene, slot.characterId), faceSize = compact ? 44 : 60;
      if (face) this.scene.add.image(x + 6 + faceSize / 2, 8 + cardH / 2, face).setDisplaySize(faceSize, faceSize).setTint(slot.tint)
        .setScrollFactor(0).setDepth(53).setName(`caida-face-${i}`);
      const textX = x + 12 + faceSize;
      this.scene.add.text(textX, 12, `${slot.tag} · ${rosterEntry(slot.characterId).name.toUpperCase()}`, {
        fontFamily: FONT_UI, fontSize: compact ? '12px' : '15px', fontStyle: 'bold', color: CSS.ivory,
      }).setScrollFactor(0).setDepth(53).setName(`caida-name-${i}`);
      const percent = this.scene.add.text(textX, 28, '0%', {
        fontFamily: FONT_NUMBER, fontSize: compact ? '32px' : '42px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 5,
      }).setScrollFactor(0).setDepth(53).setName(`caida-percent-${i}`);
      const dots = Array.from({ length: stocks }, (_, s) => this.scene.add.circle(x + cardW - 10 - s * 13, 8 + cardH - 10, 5, color)
        .setStrokeStyle(1.5, C.ink).setScrollFactor(0).setDepth(53).setName(`caida-stock-${i}-${s}`));
      return { percent, stocks: dots, card, last: -1 };
    });
    // Tags over the fighters' heads (they live in the world, so they follow the zoom).
    this.tags = slots.map((slot, i) => this.scene.add.text(slot.fighter.x, slot.fighter.y, slot.tag, {
      fontFamily: FONT_UI, fontSize: '22px', fontStyle: 'bold', color: '#ffffff',
      backgroundColor: Phaser.Display.Color.IntegerToColor(SLOT_COLORS[i % SLOT_COLORS.length]).rgba, padding: { x: 6, y: 2 },
    }).setOrigin(0.5, 1).setDepth(60).setName(`caida-tag-${i}`));
    this.arrows = this.scene.add.graphics().setScrollFactor(0).setDepth(58).setName('caida-arrows');
  }

  updateHud(stocks: readonly number[]): void {
    this.cards.forEach((card, i) => {
      const value = Math.floor(this.slots[i].fighter.percent);
      if (value !== card.last) {
        card.last = value;
        card.percent.setText(`${value}%`).setColor(Phaser.Display.Color.IntegerToColor(percentColor(value)).rgba);
      }
      card.stocks.forEach((dot, s) => dot.setAlpha(s < stocks[i] ? 1 : 0.15));
      card.card.setAlpha(stocks[i] > 0 ? 1 : 0.4);
    });
    // Tags follow their fighter; arrows point at fighters outside the view.
    const cam = this.scene.cameras.main, view = cam.worldView;
    this.arrows?.clear();
    this.slots.forEach((slot, i) => {
      const f = slot.fighter, out = stocks[i] <= 0, tag = this.tags[i];
      tag.setVisible(!out).setPosition(f.x, f.y - 20 - Math.abs(f.sprite.displayHeight) * 0.9).setScale(1 / cam.zoom);
      if (out || !this.arrows || view.contains(f.x, f.y - 120)) return;
      const px = (f.x - view.x) * cam.zoom, py = (f.y - 120 - view.y) * cam.zoom;
      const sx = Phaser.Math.Clamp(px, 28, W - 28), sy = Phaser.Math.Clamp(py, 110, H - 28);
      const angle = Math.atan2(py - sy, px - sx);
      const tip = (r: number, a: number) => new Phaser.Math.Vector2(sx + Math.cos(angle + a) * r, sy + Math.sin(angle + a) * r);
      const points = [tip(22, 0), tip(16, 2.4), tip(16, -2.4)];
      this.arrows.fillStyle(SLOT_COLORS[i % SLOT_COLORS.length], 0.95).fillPoints(points, true);
      this.arrows.lineStyle(3, C.ink, 0.9).strokePoints(points, true);
    });
  }

  /**
   * Frames every fighter still in the match and zooms out as they spread (PLATFORM.CAMERA). With
   * reduced motion the camera stays still, zoomed out over the whole map.
   */
  updateCamera(fighters: Fighter[]): void {
    const cam = this.scene.cameras.main, cfg = GAME_CONFIG.PLATFORM.CAMERA, m = this.world.main;
    if (this.reduced.matches || fighters.length === 0) {
      cam.setZoom(cfg.MIN_ZOOM);
      cam.centerOn((m.left + m.right) / 2, m.top - 160);
      return;
    }
    const xs = fighters.map(f => f.x), ys = fighters.flatMap(f => [f.y, f.y - cfg.HEAD]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const zoom = Phaser.Math.Clamp(Math.min(W / (maxX - minX + cfg.PADDING_X * 2), H / (maxY - minY + cfg.PADDING_Y * 2)), cfg.MIN_ZOOM, cfg.MAX_ZOOM);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2 - 40;
    if (!this.placed) { this.placed = true; cam.setZoom(zoom); cam.centerOn(cx, cy); return; }
    cam.setZoom(Phaser.Math.Linear(cam.zoom, zoom, cfg.LERP));
    cam.centerOn(Phaser.Math.Linear(cam.midPoint.x, cx, cfg.LERP * 1.5), Phaser.Math.Linear(cam.midPoint.y, cy, cfg.LERP * 1.5));
  }

  /** A point of the view nearest to where a fighter left the stage (for the burst). */
  exitPoint(x: number, y: number): { x: number; y: number } {
    const view = this.scene.cameras.main.worldView;
    return { x: Phaser.Math.Clamp(x, view.left + 40, view.right - 40), y: Phaser.Math.Clamp(y, view.top + 60, view.bottom - 40) };
  }
}
