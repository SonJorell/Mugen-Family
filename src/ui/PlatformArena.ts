// ============================================================
// PlatformArena — Look of «Caída Libre»: islands and platforms over Arica, seamless wide backdrop,
// zoom camera, HUD for up to six fighters, Completo super indicator, name tags and off-screen arrows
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
/** Extra canvas margin around blast zones so camera zoom-out and shakes never show cut edges. */
const BLEED_X = 1100;
const BLEED_Y = 850;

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

interface CardState {
  percent: Phaser.GameObjects.Text;
  stocks: Phaser.GameObjects.Arc[];
  card: Phaser.GameObjects.Rectangle;
  superTag: Phaser.GameObjects.Text;
  color: number;
  last: number;
}

export class PlatformArena {
  private readonly ui: Phaser.Cameras.Scene2D.Camera;
  private readonly routed = new WeakSet<Phaser.GameObjects.GameObject>();
  private readonly route = () => this.routeNewObjects();
  private cards: CardState[] = [];
  private tags: Phaser.GameObjects.Text[] = [];
  private auras: Phaser.GameObjects.Graphics[] = [];
  private movingGraphics?: Phaser.GameObjects.Graphics;
  private arrows?: Phaser.GameObjects.Graphics;
  private slots: ArenaSlot[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** True after the first frame placed the camera (then it eases). */
  private placed = false;
  private pulseClock = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld) {
    const backdrop = GAME_CONFIG.STAGES.find(stage => stage.id === world.map.backdrop) ?? GAME_CONFIG.STAGES[0];
    this.drawBackdrop(backdrop.textureKey);
    this.drawPlatforms();
    if (world.moving.length) {
      this.movingGraphics = scene.add.graphics().setDepth(0.9).setName('caida-libre-moving');
      this.updateMovingPlatforms();
    }
    const b = world.blast;
    const main = scene.cameras.main;
    main.setBounds(b.left, b.top, b.right - b.left, b.bottom - b.top);
    main.setZoom(1);
    // A second camera, never zoomed, draws everything pinned to the screen (HUD, touch buttons,
    // banners, pause, super cinematics): the main camera zooms the fight without shrinking the UI.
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

  /**
   * Builds a vertically feathered copy of the stage painting (soft alpha fade at top and bottom)
   * so it merges smoothly into the sky above and sea/abyss below with zero hard horizontal cuts.
   */
  private ensureFeatheredBackdrop(sourceKey: string): string {
    const outKey = `caida-feathered-${sourceKey}`;
    if (this.scene.textures.exists(outKey)) return outKey;
    const src = this.scene.textures.get(sourceKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const sw = src.width, sh = Math.round(src.height * 0.78);
    const canvas = this.scene.textures.createCanvas(outKey, sw, sh)!;
    const ctx = canvas.context;
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(src, 0, 0, sw, sh, 0, 0, sw, sh);
    // Feather top and bottom edges to transparent using destination-in mask.
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createLinearGradient(0, 0, 0, sh);
    mask.addColorStop(0, 'rgba(0,0,0,0)');
    mask.addColorStop(0.14, 'rgba(0,0,0,1)');
    mask.addColorStop(0.80, 'rgba(0,0,0,1)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, sw, sh);
    ctx.globalCompositeOperation = 'source-over';
    canvas.refresh();
    this.scene.textures.get(outKey).setFilter(Phaser.Textures.FilterMode.LINEAR);
    return outKey;
  }

  private drawBackdrop(key: string): void {
    const s = this.scene, b = this.world.blast, t = this.world.map.theme;
    const left = b.left - BLEED_X, right = b.right + BLEED_X;
    const top = b.top - BLEED_Y, bottom = b.bottom + BLEED_Y;
    const fullW = right - left, midX = (b.left + b.right) / 2;
    const horizon = this.world.main.top + 180;

    // Continuous sky + abyss backdrop covering far beyond blast zones (zero clipped borders at any zoom).
    const bg = s.add.graphics().setDepth(-3).setName('caida-libre-sky');
    bg.fillGradientStyle(t.skyTop, t.skyTop, t.skyBottom, t.skyBottom, 1)
      .fillRect(left, top, fullW, horizon - top);
    bg.fillGradientStyle(t.abyssTop, t.abyssTop, t.abyssBottom, t.abyssBottom, 1)
      .fillRect(left, horizon - 4, fullW, bottom - horizon + 4);

    if (s.textures.exists(key)) {
      // Feathered vista stretched cleanly across the full overscanned width so zooming out never cuts off.
      const feathered = this.ensureFeatheredBackdrop(key);
      const image = s.add.image(midX, horizon + 120, feathered).setOrigin(0.5, 1).setDepth(-2).setName('caida-libre-backdrop');
      const minW = Math.max(fullW, W / GAME_CONFIG.PLATFORM.CAMERA.MIN_ZOOM + 1200);
      const scale = minW / image.width;
      image.setScale(scale);
    }

    // Seamless mist transition from the painting down into the deep sea/abyss (zero horizontal seam).
    const mist = s.add.graphics().setDepth(-1);
    mist.fillGradientStyle(t.abyssTop, t.abyssTop, t.abyssTop, t.abyssTop, 0, 0, 1, 1)
      .fillRect(left, horizon - 110, fullW, 230);
    mist.fillGradientStyle(t.abyssTop, t.abyssTop, t.abyssBottom, t.abyssBottom, 1)
      .fillRect(left, horizon + 118, fullW, bottom - (horizon + 118));
  }

  private drawIsland(g: Phaser.GameObjects.Graphics, p: Platform, depth: number): void {
    const t = this.world.map.theme;
    const mid = (p.left + p.right) / 2, w = p.right - p.left;
    const rock = [
      new Phaser.Math.Vector2(p.left, p.top + 20), new Phaser.Math.Vector2(p.right, p.top + 20),
      new Phaser.Math.Vector2(p.right - w * 0.12, p.top + depth * 0.65), new Phaser.Math.Vector2(mid + w * 0.05, p.top + depth),
      new Phaser.Math.Vector2(mid - w * 0.08, p.top + depth * 0.88), new Phaser.Math.Vector2(p.left + w * 0.1, p.top + depth * 0.6),
    ];
    g.fillStyle(t.rock, 1).fillPoints(rock, true);
    g.lineStyle(3, C.ink, 0.65).strokePoints(rock, true);
    // Underside ridge highlight for subtle 3D rock volume.
    g.fillStyle(C.ink, 0.2).fillTriangle(mid - w * 0.08, p.top + depth * 0.88, mid + w * 0.05, p.top + depth, p.right - w * 0.12, p.top + depth * 0.65);
    g.fillStyle(t.deck, 1).fillRect(p.left, p.top, w, 24);
    g.fillStyle(0xfdfbf7, 0.55).fillRect(p.left, p.top, w, 4);
    g.lineStyle(3, C.ink, 0.75).strokeRect(p.left, p.top, w, 24);
  }

  private drawPlatforms(): void {
    const t = this.world.map.theme;
    const g = this.scene.add.graphics().setDepth(0.8).setName('caida-libre-platforms');
    for (const p of this.world.platforms.filter(q => !q.passThrough)) this.drawIsland(g, p, p === this.world.main ? 280 : 185);
    // Static floating platforms: thin themed planks you can jump through from below.
    for (const p of this.world.platforms.filter(q => q.passThrough && !q.moving)) {
      const w = p.right - p.left;
      g.fillStyle(C.ink, 0.35).fillRect(p.left + 4, p.top + 5, w, 14);
      g.fillStyle(t.plank, 0.96).fillRect(p.left, p.top, w, 14);
      g.fillStyle(t.trim, 0.92).fillRect(p.left, p.top, w, 3.5);
      g.lineStyle(2, C.ink, 0.65).strokeRect(p.left, p.top, w, 14);
    }
  }

  /** Redraws moving platforms (gliding piers / vertical elevators) at their current world position. */
  updateMovingPlatforms(): void {
    if (!this.movingGraphics || !this.world.moving.length) return;
    const g = this.movingGraphics;
    g.clear();
    for (const p of this.world.moving) {
      const def = p.moving!;
      const w = p.right - p.left;
      const cx = (p.left + p.right) / 2;
      // Subtle dashed track rail showing the platform's path so players can anticipate motion.
      g.lineStyle(3, 0x7fd4ff, 0.25);
      if (def.ampX > 0) g.lineBetween(def.x0 - def.ampX, def.y0 + 10, def.x0 + def.ampX, def.y0 + 10);
      if (def.ampY > 0) g.lineBetween(def.x0, def.y0 - def.ampY + 10, def.x0, def.y0 + def.ampY + 10);
      // Platform deck with metallic accents & glowing chevrons
      g.fillStyle(C.ink, 0.4).fillRect(p.left + 4, p.top + 5, w, 18);
      g.fillStyle(0x2d3f54, 0.98).fillRect(p.left, p.top, w, 18);
      g.fillStyle(0x6ce5ff, 0.95).fillRect(p.left, p.top, w, 4);
      g.fillStyle(0xffb800, 0.9).fillRect(p.left + 6, p.top + 8, 12, 5);
      g.fillStyle(0xffb800, 0.9).fillRect(p.right - 18, p.top + 8, 12, 5);
      g.fillStyle(0x6ce5ff, 0.7).fillCircle(cx, p.top + 11, 4);
      g.lineStyle(2.5, C.ink, 0.85).strokeRect(p.left, p.top, w, 18);
    }
  }

  /**
   * Cards for every fighter in a row at the top (face, name, percent, stocks, slot colour), a tag
   * over each fighter (J1, J2, CPU), super aura for the Completo holder, and arrows off-screen.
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
      const superTag = this.scene.add.text(x + cardW - 6, 12, '★ SÚPER', {
        fontFamily: FONT_UI, fontSize: compact ? '11px' : '13px', fontStyle: 'bold', color: '#121114',
        backgroundColor: '#ffd24d', padding: { x: 4, y: 1 },
      }).setOrigin(1, 0).setScrollFactor(0).setDepth(54).setVisible(false).setName(`caida-super-${i}`);
      const dots = Array.from({ length: stocks }, (_, s) => this.scene.add.circle(x + cardW - 10 - s * 13, 8 + cardH - 10, 5, color)
        .setStrokeStyle(1.5, C.ink).setScrollFactor(0).setDepth(53).setName(`caida-stock-${i}-${s}`));
      return { percent, stocks: dots, card, superTag, color, last: -1 };
    });
    // Tags over the fighters' heads and golden Completo aura rings (world space, follow zoom).
    this.tags = slots.map((slot, i) => this.scene.add.text(slot.fighter.x, slot.fighter.y, slot.tag, {
      fontFamily: FONT_UI, fontSize: '22px', fontStyle: 'bold', color: '#ffffff',
      backgroundColor: Phaser.Display.Color.IntegerToColor(SLOT_COLORS[i % SLOT_COLORS.length]).rgba, padding: { x: 6, y: 2 },
    }).setOrigin(0.5, 1).setDepth(60).setName(`caida-tag-${i}`));
    this.auras = slots.map((_, i) => this.scene.add.graphics().setDepth(9).setName(`caida-aura-${i}`));
    this.arrows = this.scene.add.graphics().setScrollFactor(0).setDepth(58).setName('caida-arrows');
  }

  updateHud(stocks: readonly number[]): void {
    this.pulseClock += 0.1;
    this.cards.forEach((card, i) => {
      const fighter = this.slots[i].fighter;
      const value = Math.floor(fighter.percent);
      if (value !== card.last) {
        card.last = value;
        card.percent.setText(`${value}%`).setColor(Phaser.Display.Color.IntegerToColor(percentColor(value)).rgba);
      }
      const powered = stocks[i] > 0 && fighter.superReady;
      const boosted = stocks[i] > 0 && fighter.boosted;
      card.superTag.setVisible(powered || boosted)
        .setText(powered ? '★ SÚPER' : '⚡ BOOST')
        .setBackgroundColor(powered ? '#ffd24d' : '#45e8ff');
      card.card.setStrokeStyle(powered || boosted ? 4 : 3, powered ? 0xffd24d : boosted ? 0x45e8ff : card.color, 0.95);
      card.stocks.forEach((dot, s) => dot.setAlpha(s < stocks[i] ? 1 : 0.15));
      card.card.setAlpha(stocks[i] > 0 ? 1 : 0.4);
    });
    // Tags, golden Completo aura & cyan Energética boost aura follow each fighter; arrows point off-screen.
    const cam = this.scene.cameras.main, view = cam.worldView;
    this.arrows?.clear();
    this.slots.forEach((slot, i) => {
      const f = slot.fighter, out = stocks[i] <= 0, tag = this.tags[i], aura = this.auras[i];
      tag.setVisible(!out).setPosition(f.x, f.y - 20 - Math.abs(f.sprite.displayHeight) * 0.9).setScale(1 / cam.zoom);
      aura.clear();
      if (!out && f.sprite.visible && (f.superReady || f.boosted)) {
        const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 2.2);
        const cy = f.y - 115;
        if (f.superReady) {
          aura.fillStyle(0xffd24d, 0.14 + pulse * 0.1).fillEllipse(f.x, cy, 130 + pulse * 18, 220 + pulse * 20);
          aura.lineStyle(5, 0xffd24d, 0.72 + pulse * 0.25).strokeEllipse(f.x, cy, 118 + pulse * 14, 210 + pulse * 16);
          aura.lineStyle(2.5, 0xffffff, 0.7).strokeEllipse(f.x, cy, 98 + pulse * 10, 186 + pulse * 12);
        }
        if (f.boosted) {
          aura.fillStyle(0x45e8ff, 0.12 + pulse * 0.08).fillEllipse(f.x, cy, 114 + pulse * 14, 198 + pulse * 16);
          aura.lineStyle(3.5, 0x45e8ff, 0.8 + pulse * 0.2).strokeEllipse(f.x, cy, 108 + pulse * 12, 194 + pulse * 14);
        }
      }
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
