// ============================================================
// PlatformArena — Look of «Caída Libre»: islands and platforms over Arica, seamless wide backdrop,
// zoom camera, frameless bottom % HUD with critical color ramp, compact non-blocking top toasts,
// Completo/Energética auras, head tags and off-screen arrows
// ============================================================

import Phaser from 'phaser';
import type { Fighter } from '../characters/Fighter';
import { GAME_CONFIG } from '../config/gameConfig';
import type { Platform, PlatformWorld } from '../systems/PlatformWorld';
import { loadDeviceSettings } from '../systems/DeviceSettings';
import { isTouchDevice, touchLayout } from './TouchControls';
import { ensureFaceTexture } from './selection/fighterFaces';
import { FONT_NUMBER, FONT_UI } from './fonts';
import { C, CSS } from './theme';
import { drawRailDeck } from './RailDeck';

export function platformBackdropKey(map: PlatformWorld['map']): string {
  if (map.artPath) return map.backdrop;
  return (GAME_CONFIG.STAGES.find(stage => stage.id === map.backdrop) ?? GAME_CONFIG.STAGES[0]).textureKey;
}

export function preloadPlatformBackdrop(scene: Phaser.Scene, map: PlatformWorld['map']): void {
  if (!map.artPath) return;
  if (!scene.textures.exists(map.backdrop)) scene.load.image(map.backdrop, map.artPath);
  const ledge = map.backdrop + '-ledge';
  if (!scene.textures.exists(ledge)) scene.load.image(ledge, map.artPath.replace('.webp', '-ledge.webp'));
}

const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;
/** Extra canvas margin around blast zones so camera zoom-out and shakes never show cut edges. */
const BLEED_X = 1100;
const BLEED_Y = 850;

/** Colour of each slot: tag, stock dots and off-screen arrow (J1 orange-red, J2 aqua, then CPU colours). */
export const SLOT_COLORS = [C.primary, C.tertiary, 0x9be564, 0xffb800, 0xc77dff, 0xff6fb5] as const;
/** Team colours when playing 2-team Caída Libre (0 = Equipo Azul, 1 = Equipo Rojo). */
export const TEAM_COLORS = [0x38b6ff, 0xff4d4d] as const;

/**
 * Dynamic critical colour ramp for the % damage number:
 * 0% white -> 35% pale yellow -> 70% vivid amber -> 110% fiery red-orange -> 150%+ deep critical crimson.
 */
export function percentColor(percent: number): number {
  const stops = [
    [0, 0xffffff],
    [0.24, 0xffe97d],
    [0.48, 0xffaa22],
    [0.74, 0xff3f14],
    [1, 0xd90024],
  ] as const;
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

/** One active compact toast per scene so power-up alerts never pile up or block the arena. */
const activeToasts = new WeakMap<Phaser.Scene, { destroy(): void }>();

/**
 * Compact, non-blocking top notification pill for power-ups (El Completo, Empanada, Energética)
 * and arena events — pinned near the top edge (y = 26) so it NEVER covers fighters or platforms.
 */
export function showArenaToast(scene: Phaser.Scene, title: string, detail = '', accent: number = C.gold, hold = 1550): void {
  activeToasts.get(scene)?.destroy();
  const label = detail ? `${title}  ·  ${detail}` : title;
  const txt = scene.add.text(0, 0, label, {
    fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.ivory,
  }).setOrigin(0.5);
  const pillW = Math.min(620, Math.max(210, Math.ceil(txt.width) + 42));
  const pillH = 34;
  const bg = scene.add.rectangle(0, 0, pillW, pillH, C.ink, 0.78).setStrokeStyle(1.5, accent, 0.9);
  const bar = scene.add.rectangle(-pillW / 2 + 4, 0, 6, pillH - 6, accent, 1);
  const container = scene.add.container(W / 2, 26, [bg, bar, txt])
    .setScrollFactor(0).setDepth(95).setName('caida-toast');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer: Phaser.Time.TimerEvent | undefined;
  let destroyed = false;
  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    timer?.remove();
    scene.tweens.killTweensOf(container);
    container.destroy();
    if (activeToasts.get(scene) === handle) activeToasts.delete(scene);
  };
  const handle = { destroy: cleanup };
  activeToasts.set(scene, handle);

  if (reduced) {
    timer = scene.time.delayedCall(hold, cleanup);
    return;
  }
  container.setAlpha(0).setY(10);
  scene.tweens.add({ targets: container, alpha: 1, y: 26, duration: 150, ease: 'Cubic.easeOut' });
  timer = scene.time.delayedCall(hold, () => {
    scene.tweens.add({ targets: container, alpha: 0, y: 12, duration: 200, ease: 'Cubic.easeIn', onComplete: cleanup });
  });
}

/** One fighter as the arena shows it. */
export interface ArenaSlot { fighter: Fighter; characterId: string; tint: number; tag: string; team?: 0 | 1 }

interface HudEntry {
  anchor: Phaser.GameObjects.Rectangle;
  face?: Phaser.GameObjects.Image;
  faceShade: Phaser.GameObjects.Arc;
  percent: Phaser.GameObjects.Text;
  stocks: Phaser.GameObjects.Arc[];
  superTag: Phaser.GameObjects.Text;
  koText?: Phaser.GameObjects.Text;
  color: number;
  last: number;
}

export class PlatformArena {
  private readonly ui: Phaser.Cameras.Scene2D.Camera;
  private readonly routed = new WeakSet<Phaser.GameObjects.GameObject>();
  private readonly route = () => this.routeNewObjects();
  private entries: HudEntry[] = [];
  private tags: Phaser.GameObjects.Text[] = [];
  private auras: Phaser.GameObjects.Graphics[] = [];
  private movingGraphics?: Phaser.GameObjects.Graphics;
  private readonly movingLedges = new Map<Platform, Phaser.GameObjects.Image>();
  private arrows?: Phaser.GameObjects.Graphics;
  private slots: ArenaSlot[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** True after the first frame placed the camera (then it eases). */
  private placed = false;
  private pulseClock = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly world: PlatformWorld) {
    this.drawBackdrop(platformBackdropKey(world.map));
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
    // toasts, banners, pause, super cinematics): the main camera zooms the fight without shrinking the UI.
    this.ui = scene.cameras.add(0, 0, W, H).setName('ui');
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, this.route);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_RENDER, this.route);
      activeToasts.get(scene)?.destroy();
    });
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
    const sw = src.width, sh = this.world.map.artPath ? src.height : Math.round(src.height * 0.78);
    const canvas = this.scene.textures.createCanvas(outKey, sw, sh)!;
    const ctx = canvas.context;
    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(src, 0, 0, sw, sh, 0, 0, sw, sh);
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

    const bg = s.add.graphics().setDepth(-3).setName('caida-libre-sky');
    bg.fillGradientStyle(t.skyTop, t.skyTop, t.skyBottom, t.skyBottom, 1)
      .fillRect(left, top, fullW, horizon - top);
    bg.fillGradientStyle(t.abyssTop, t.abyssTop, t.abyssBottom, t.abyssBottom, 1)
      .fillRect(left, horizon - 4, fullW, bottom - horizon + 4);

    if (s.textures.exists(key)) {
      const feathered = this.ensureFeatheredBackdrop(key);
      const image = s.add.image(midX, horizon + 120, feathered).setOrigin(0.5, 1).setDepth(-2).setName('caida-libre-backdrop');
      const minW = Math.max(fullW, W / GAME_CONFIG.PLATFORM.CAMERA.MIN_ZOOM + 1200);
      const scale = minW / image.width;
      image.setScale(scale);
      if (this.world.map.artPath) {
        // Show the authored panorama across the play space; mirrored wings cover camera excursions.
        const islandCenter = (this.world.main.left + this.world.main.right) / 2;
        const width = Math.max(W / GAME_CONFIG.PLATFORM.CAMERA.MIN_ZOOM + 400 + 2 * Math.abs(midX - islandCenter), b.right - b.left);
        image.setScale(width / image.width).setY(horizon + image.displayHeight * .36);
        for (const side of [-1, 1]) {
          s.add.image(midX + side*width, image.y, feathered).setOrigin(.5, 1)
            .setScale(image.scaleX).setFlipX(true).setDepth(-2);
        }
      }
    }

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
    g.fillStyle(C.ink, 0.2).fillTriangle(mid - w * 0.08, p.top + depth * 0.88, mid + w * 0.05, p.top + depth, p.right - w * 0.12, p.top + depth * 0.65);
    g.fillStyle(t.deck, 1).fillRect(p.left, p.top, w, 24);
    g.fillStyle(0xfdfbf7, 0.55).fillRect(p.left, p.top, w, 4);
    g.lineStyle(3, C.ink, 0.75).strokeRect(p.left, p.top, w, 24);
  }

  private drawPlatforms(): void {
    const t = this.world.map.theme;
    const g = this.scene.add.graphics().setDepth(0.8).setName('caida-libre-platforms');
    const ledgeKey = this.world.map.backdrop + '-ledge';
    if (this.world.map.artPath && this.scene.textures.exists(ledgeKey)) {
      for (const [i, p] of this.world.platforms.entries()) {
        if (this.world.map.id === 'lluta' && p.passThrough) {
          if (!p.moving) drawRailDeck(g, p, this.world.map);
          continue;
        }
        const width = p.right - p.left;
        const depth = p.passThrough ? Phaser.Math.Clamp(width * .13, 28, 46) : Phaser.Math.Clamp(width * .25, 78, 240);
        const ledge = this.scene.add.image((p.left+p.right)/2, p.top, ledgeKey).setOrigin(.5, 0)
          .setDisplaySize(width, depth).setFlipX(i%2 === 1).setDepth(.85);
        if (p.moving) this.movingLedges.set(p, ledge);
      }
      return;
    }
    for (const p of this.world.platforms.filter(q => !q.passThrough)) this.drawIsland(g, p, p === this.world.main ? 280 : 185);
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
      const ledge = this.movingLedges.get(p);
      if (ledge) {
        ledge.setPosition((p.left + p.right) / 2, p.top);
        continue;
      }
      if (this.world.map.id === 'lluta') {
        g.lineStyle(3, 0x594b4a, .8).lineBetween(def.x0-def.ampX-def.width/2, def.y0+36,
          def.x0+def.ampX+def.width/2, def.y0+36);
        drawRailDeck(g, p, this.world.map);
        continue;
      }
      const w = p.right - p.left;
      const cx = (p.left + p.right) / 2;
      g.lineStyle(3, 0x7fd4ff, 0.25);
      if (def.ampX > 0) g.lineBetween(def.x0 - def.ampX, def.y0 + 10, def.x0 + def.ampX, def.y0 + 10);
      if (def.ampY > 0) g.lineBetween(def.x0, def.y0 - def.ampY + 10, def.x0, def.y0 + def.ampY + 10);
      g.fillStyle(C.ink, 0.4).fillRect(p.left + 4, p.top + 5, w, 18);
      g.fillStyle(0x2d3f54, 0.98).fillRect(p.left, p.top, w, 18);
      g.fillStyle(0x6ce5ff, 0.95).fillRect(p.left, p.top, w, 4);
      g.fillStyle(0xffb800, 0.9).fillRect(p.left + 6, p.top + 8, 12, 5);
      g.fillStyle(0xffb800, 0.9).fillRect(p.right - 18, p.top + 8, 12, 5);
      g.fillStyle(0x6ce5ff, 0.7).fillCircle(cx, p.top + 11, 4);
      g.lineStyle(2.5, C.ink, 0.85).strokeRect(p.left, p.top, w, 18);
    }
  }

  private slotColor(slot: ArenaSlot, i: number): number {
    return slot.team !== undefined ? TEAM_COLORS[slot.team] : SLOT_COLORS[i % SLOT_COLORS.length];
  }

  /**
   * Frameless bottom HUD: only each fighter's portrait face, big critical-colour % damage number,
   * and remaining stock dots along the bottom edge (with zero box/frame). On touch screens the row
   * sits cleanly inside the open bottom-center lane between the virtual joystick and action buttons.
   */
  createHud(slots: ArenaSlot[], stocks: number, showKos = false): void {
    this.slots = slots;
    const n = slots.length;
    const touch = isTouchDevice(this.scene.game);

    // Compute horizontal lane at the bottom: full width on desktop, open center gap on touch devices.
    let laneLeft = 36, laneRight = W - 36;
    if (touch) {
      const settings = loadDeviceSettings();
      const tl = touchLayout(settings);
      const stickLeft = tl.joystick.x - tl.joystick.r;
      const stickRight = tl.joystick.x + tl.joystick.r;
      const actLeft = Math.min(...tl.buttons.map(b => b.x - b.r));
      const actRight = Math.max(...tl.buttons.map(b => b.x + b.r));
      if (settings.leftHanded) {
        laneLeft = Math.max(actRight + 10, 36);
        laneRight = Math.min(stickLeft - 10, W - 36);
      } else {
        laneLeft = Math.max(stickRight + 10, 36);
        laneRight = Math.min(actLeft - 10, W - 36);
      }
    }

    const availW = Math.max(240, laneRight - laneLeft);
    const gap = touch ? (n >= 5 ? 4 : 8) : 14;
    const slotW = Math.min(touch ? 175 : 210, Math.floor((availW - gap * (n - 1)) / n));
    const totalW = slotW * n + gap * (n - 1);
    const startX = laneLeft + (availW - totalW) / 2;
    const compact = slotW < 155;
    const tiny = slotW < 105;
    const hudH = tiny ? 62 : compact ? 70 : 78;
    const topY = H - hudH - 8;

    this.entries = slots.map((slot, i) => {
      const x = startX + i * (slotW + gap);
      const color = this.slotColor(slot, i);

      // Transparent bounds anchor (zero visual box/frame!) so layouts/tests can query each slot cleanly.
      const anchor = this.scene.add.rectangle(x, topY, slotW, hudH, 0x000000, 0).setOrigin(0, 0)
        .setScrollFactor(0).setDepth(52).setName(`caida-card-${i}`);

      const faceSize = tiny ? 28 : compact ? 44 : 58;
      const faceCx = x + faceSize / 2 + 2;
      const faceCy = topY + hudH / 2;
      // Soft dark halo directly behind the face (not a frame) so it pops cleanly over any water/sky.
      const faceShade = this.scene.add.circle(faceCx, faceCy, faceSize * 0.52, C.ink, 0.42)
        .setScrollFactor(0).setDepth(52.5);
      const faceKey = ensureFaceTexture(this.scene, slot.characterId);
      const face = faceKey
        ? this.scene.add.image(faceCx, faceCy, faceKey).setDisplaySize(faceSize, faceSize).setTint(slot.tint)
          .setScrollFactor(0).setDepth(53).setName(`caida-face-${i}`)
        : undefined;

      const textX = x + faceSize + (tiny ? 4 : 10);
      const pctSize = tiny ? 22 : compact ? 34 : 46;
      const percent = this.scene.add.text(textX, topY + (tiny ? 12 : 6), '0%', {
        fontFamily: FONT_NUMBER, fontSize: `${pctSize}px`, color: '#ffffff',
        stroke: CSS.ink, strokeThickness: tiny ? 4 : 7,
        shadow: { offsetX: 2, offsetY: 3, color: '#000000', blur: 0, fill: true, stroke: true },
      }).setOrigin(0, 0).setScrollFactor(0).setDepth(53).setName(`caida-percent-${i}`);

      // Stock dots directly underneath the percentage number (no frame, vivid outline).
      const dotR = tiny ? 3.5 : compact ? 5 : 6;
      const dotStep = dotR * 2 + (tiny ? 2.5 : 4);
      const dotsY = topY + hudH - dotR - 4;
      const dots = Array.from({ length: stocks }, (_, s) =>
        this.scene.add.circle(textX + dotR + s * dotStep, dotsY, dotR, color)
          .setStrokeStyle(1.8, C.ink, 0.95).setScrollFactor(0).setDepth(53).setName(`caida-stock-${i}-${s}`));

      // Tiny power-up indicator floating subtly above the face/number ONLY while active.
      const superTag = this.scene.add.text(faceCx, topY - 4, '★ SÚPER', {
        fontFamily: FONT_UI, fontSize: tiny ? '10px' : '12px', fontStyle: 'bold', color: '#121114',
        backgroundColor: '#ffd24d', padding: { x: 4, y: 1 },
      }).setOrigin(0.5, 1).setScrollFactor(0).setDepth(54).setVisible(false).setName(`caida-super-${i}`);

      const koText = showKos
        ? this.scene.add.text(x + slotW - 2, dotsY, 'KO 0', {
          fontFamily: FONT_UI, fontSize: tiny ? '10px' : '12px', fontStyle: 'bold', color: CSS.gold,
          stroke: CSS.ink, strokeThickness: 3,
        }).setOrigin(1, 0.5).setScrollFactor(0).setDepth(53).setName(`caida-ko-${i}`)
        : undefined;

      return { anchor, face, faceShade, percent, stocks: dots, superTag, koText, color, last: -1 };
    });

    // Tags over the fighters' heads and golden/cyan auras (world space, follow zoom).
    this.tags = slots.map((slot, i) => this.scene.add.text(slot.fighter.x, slot.fighter.y, slot.tag, {
      fontFamily: FONT_UI, fontSize: '20px', fontStyle: 'bold', color: '#ffffff',
      backgroundColor: Phaser.Display.Color.IntegerToColor(this.slotColor(slot, i)).rgba, padding: { x: 6, y: 2 },
    }).setOrigin(0.5, 1).setDepth(60).setName(`caida-tag-${i}`));
    this.auras = slots.map((_, i) => this.scene.add.graphics().setDepth(9).setName(`caida-aura-${i}`));
    this.arrows = this.scene.add.graphics().setScrollFactor(0).setDepth(58).setName('caida-arrows');
  }

  updateHud(stocks: readonly number[], kos?: readonly number[]): void {
    this.pulseClock += 0.1;
    this.entries.forEach((entry, i) => {
      const fighter = this.slots[i].fighter;
      const value = Math.floor(fighter.percent);
      const alive = stocks[i] > 0;
      if (value !== entry.last) {
        const tookDamage = entry.last >= 0 && value > entry.last;
        entry.last = value;
        entry.percent.setText(`${value}%`).setColor('#' + percentColor(value).toString(16).padStart(6, '0'));
        if (tookDamage && !this.reduced.matches) {
          this.scene.tweens.killTweensOf(entry.percent);
          entry.percent.setScale(1.26);
          this.scene.tweens.add({ targets: entry.percent, scale: 1, duration: 150, ease: 'Back.easeOut' });
        }
      }
      // Subtle danger pulse once percent reaches critical range (>= 120%).
      if (alive && value >= 120 && !this.reduced.matches && !this.scene.tweens.isTweening(entry.percent)) {
        entry.percent.setScale(1 + 0.055 * Math.sin(this.pulseClock * 2.4));
      } else if (!this.scene.tweens.isTweening(entry.percent)) {
        entry.percent.setScale(1);
      }

      const powered = alive && fighter.superReady;
      const boosted = alive && fighter.boosted;
      const attack = alive && fighter.attackBoosted;
      entry.superTag.setVisible(powered || boosted || attack)
        .setText([powered && '★ SÚPER', boosted && 'VEL', attack && 'ATQ'].filter(Boolean).join(' · '))
        .setBackgroundColor(powered ? '#ffd24d' : attack ? '#ff9259' : '#9aef46');

      const dim = alive ? 1 : 0.3;
      entry.face?.setAlpha(dim);
      entry.faceShade.setAlpha(alive ? 0.42 : 0.15);
      entry.percent.setAlpha(dim);
      entry.stocks.forEach((dot, s) => dot.setAlpha(s < stocks[i] ? 1 : 0.15));
      if (entry.koText && kos) entry.koText.setText(`KO ${kos[i] ?? 0}`).setAlpha(dim);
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
      const sx = Phaser.Math.Clamp(px, 28, W - 28), sy = Phaser.Math.Clamp(py, 44, H - 104);
      const angle = Math.atan2(py - sy, px - sx);
      const tip = (r: number, a: number) => new Phaser.Math.Vector2(sx + Math.cos(angle + a) * r, sy + Math.sin(angle + a) * r);
      const points = [tip(22, 0), tip(16, 2.4), tip(16, -2.4)];
      this.arrows.fillStyle(this.slotColor(slot, i), 0.95).fillPoints(points, true);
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
      const center = this.world.map.artPath ? (this.world.blast.left + this.world.blast.right) / 2 : (m.left + m.right) / 2;
      cam.centerOn(center, m.top - 160);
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
    return { x: Phaser.Math.Clamp(x, view.left + 40, view.right - 40), y: Phaser.Math.Clamp(y, view.top + 40, view.bottom - 90) };
  }
}
