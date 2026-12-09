// ============================================================
// ArcadeScene — Illustrated Arica route map, fighter select,
// active tournament ladder, continue & ending views.
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { isTouchDevice } from '../ui/TouchControls';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { ARICA_MAP_KEY, ArcadeRun, ArcadeStep, buildLadder, newRun, stageMapNode, survivalStep } from '../config/arcade';
import { ensureBrushRingTexture, ensureCirclePetTexture, PET_KINDS, petInfo, PetKind } from '../combat/PetAssists';
import { playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { loadStats, recordArcadeClear, recordSurvivalStreak } from '../systems/Stats';
import { GameAudio } from '../systems/GameAudio';
import { ensureCircleFaceTexture, ensureCrispPortraitTexture, ensureTileFaceTexture } from '../ui/selection/fighterFaces';
import { ensureGlowTexture } from '../ui/menu/MenuEffects';
import { FONT_UI, FONT_IMPACT } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

export type ArcadeView = 'pick' | 'ladder' | 'continue' | 'ending';
export type ArcadeResult = 'player' | 'opponent' | 'draw';

interface ArcadeData {
  run?: ArcadeRun;
  /** Outcome of the fight that just ended, if any. */
  result?: ArcadeResult;
}

const INK = CSS.ivory, MUTED = '#d8d2cc', ACCENT = '#ff8a5c', AQUA = CSS.tertiary, GOLD = CSS.gold;

/** Smoked-glass rounded pill helper matching CaidaSelectScene & MenuScene aesthetic. */
function drawGlassPill(
  g: Phaser.GameObjects.Graphics,
  x: number, y: number, w: number, h: number, r: number,
  fill: number, fillAlpha: number, stroke: number, strokeAlpha: number, strokeW = 1.8, glow = false,
): void {
  const lx = x - w / 2, ty = y - h / 2;
  g.clear();
  if (glow) {
    g.lineStyle(strokeW + 6, stroke, 0.22).strokeRoundedRect(lx - 2, ty - 2, w + 4, h + 4, r + 2);
    g.lineStyle(strokeW + 2, stroke, 0.42).strokeRoundedRect(lx - 1, ty - 1, w + 2, h + 2, r + 1);
  }
  g.fillStyle(0x090c14, 0.48).fillRoundedRect(lx + 2, ty + 4, w, h, r);
  g.fillStyle(fill, fillAlpha).fillRoundedRect(lx, ty, w, h, r);
  g.fillStyle(0xffffff, fill === C.primary ? 0.18 : 0.08)
    .fillRoundedRect(lx + 2, ty + 2, w - 4, Math.max(8, h * 0.36), Math.max(2, r - 2));
  g.lineStyle(strokeW, stroke, strokeAlpha).strokeRoundedRect(lx, ty, w, h, r);
}

/** Draws a framed dark smoked-glass container panel with header bar. */
function drawSplitPanel(
  g: Phaser.GameObjects.Graphics,
  x: number, y: number, w: number, h: number, headerH: number, r = 14,
): void {
  g.fillStyle(0x070a12, 0.56).fillRoundedRect(x + 3, y + 5, w, h, r);
  g.fillStyle(0x101521, 0.88).fillRoundedRect(x, y, w, h, r);
  // Header strip
  g.fillStyle(0x182536, 0.96).fillRoundedRect(x, y, w, headerH, { tl: r, tr: r, bl: 0, br: 0 });
  g.fillStyle(0xffffff, 0.08).fillRoundedRect(x + 2, y + 2, w - 4, Math.max(8, headerH * 0.4), { tl: r - 2, tr: r - 2, bl: 0, br: 0 });
  g.lineStyle(1, 0xffffff, 0.18).lineBetween(x + 2, y + headerH, x + w - 2, y + headerH);
  g.lineStyle(2, 0xdce6f2, 0.52).strokeRoundedRect(x, y, w, h, r);
}

/** Draws a curved dashed route segment with dark outline & directional arrowhead. */
function drawDashedCurve(
  g: Phaser.GameObjects.Graphics,
  ax: number, ay: number, bx: number, by: number,
  color: number, lineWidth: number, bendSign: number,
): void {
  const dx = bx - ax, dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const bend = Math.min(34, dist * 0.16) * bendSign;
  const cx = mx - (dy / dist) * bend;
  const cy = my + (dx / dist) * bend;

  const sample = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * ax + 2 * u * t * cx + t * t * bx,
      y: u * u * ay + 2 * u * t * cy + t * t * by,
    };
  };

  // Build evenly spaced points along curve
  const totalSamples = Math.max(24, Math.ceil(dist / 3));
  const pts: { x: number; y: number; d: number }[] = [];
  let acc = 0;
  let prev = sample(0);
  pts.push({ ...prev, d: 0 });
  for (let i = 1; i <= totalSamples; i++) {
    const p = sample(i / totalSamples);
    acc += Math.hypot(p.x - prev.x, p.y - prev.y);
    pts.push({ ...p, d: acc });
    prev = p;
  }

  const dashLen = 10, gapLen = 7, period = dashLen + gapLen;
  const drawPass = (strokeColor: number, width: number, alpha: number) => {
    g.lineStyle(width, strokeColor, alpha);
    let i = 0;
    while (i < pts.length - 1) {
      const startD = pts[i].d;
      const phase = startD % period;
      if (phase < dashLen) {
        const endD = startD + (dashLen - phase);
        g.beginPath();
        g.moveTo(pts[i].x, pts[i].y);
        while (i < pts.length - 1 && pts[i + 1].d <= endD) {
          i++;
          g.lineTo(pts[i].x, pts[i].y);
        }
        g.strokePath();
      }
      i++;
    }
  };

  drawPass(0x0a0d16, lineWidth + 3.8, 0.82);
  drawPass(color, lineWidth + 0.5, 0.98);

  // Midpoint directional arrow
  const p0 = sample(0.45), p1 = sample(0.56);
  const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  const tipX = p1.x, tipY = p1.y, len = 10, spread = 0.55;
  const lx = tipX - Math.cos(ang - spread) * len;
  const ly = tipY - Math.sin(ang - spread) * len;
  const rx = tipX - Math.cos(ang + spread) * len;
  const ry = tipY - Math.sin(ang + spread) * len;
  g.fillStyle(0x0a0d16, 0.9).fillTriangle(tipX + 1, tipY + 1, lx + 1, ly + 1, rx + 1, ry + 1);
  g.fillStyle(color, 1).fillTriangle(tipX, tipY, lx, ly, rx, ry);
}

/** Draws stylized layered flame crown behind the El Morro Final Boss marker. */
function drawBossFlames(g: Phaser.GameObjects.Graphics, cx: number, cy: number, w: number, h: number): void {
  const hw = w / 2, hh = h / 2;
  // Soft fiery backglow
  g.fillStyle(0xff4500, 0.28).fillEllipse(cx, cy - 6, w + 40, h + 38);
  g.fillStyle(0xff9a1a, 0.34).fillEllipse(cx, cy - 4, w + 22, h + 24);
  // Stylized outer orange-red flame tongues
  g.fillStyle(0xff4800, 0.88);
  const spikes = [
    [-hw - 12, cy + hh - 4], [-hw - 15, cy - 4], [-hw - 4, cy - hh - 10],
    [-hw * 0.45, cy - hh - 20], [0, cy - hh - 28], [hw * 0.45, cy - hh - 20],
    [hw + 4, cy - hh - 10], [hw + 15, cy - 4], [hw + 12, cy + hh - 4],
  ];
  g.beginPath();
  g.moveTo(cx + spikes[0][0], spikes[0][1]);
  for (let i = 1; i < spikes.length; i++) g.lineTo(cx + spikes[i][0], spikes[i][1]);
  g.closePath();
  g.fillPath();

  // Inner bright golden flame layer
  g.fillStyle(0xffc933, 0.92);
  const inner = [
    [-hw - 4, cy + hh - 6], [-hw - 7, cy - 2], [-hw + 2, cy - hh - 3],
    [-hw * 0.35, cy - hh - 13], [0, cy - hh - 18], [hw * 0.35, cy - hh - 13],
    [hw - 2, cy - hh - 3], [hw + 7, cy - 2], [hw + 4, cy + hh - 6],
  ];
  g.beginPath();
  g.moveTo(cx + inner[0][0], inner[0][1]);
  for (let i = 1; i < inner.length; i++) g.lineTo(cx + inner[i][0], inner[i][1]);
  g.closePath();
  g.fillPath();
}

export class ArcadeScene extends Phaser.Scene {
  view: ArcadeView = 'pick';
  run: ArcadeRun | null = null;
  ladder: ArcadeStep[] = [];
  survival = false;
  assistIndex = 0;
  private pickIndex = 0;
  private paletteIndex = 0;
  private content!: Phaser.GameObjects.Container;
  private mapMaskGfx: Phaser.GameObjects.Graphics | null = null;

  constructor() { super({ key: 'ArcadeScene' }); }

  init(data: ArcadeData): void {
    this.run = data?.run ? { ...data.run, player: normalizeChoice(data.run.player) } : null;
    this.survival = !!this.run?.survival;
    this.view = 'pick';
    if (this.run) {
      if (this.run.survival) {
        if (data.result === 'player') {
          this.run.step++;
          recordSurvivalStreak(this.run.step, this.run.player.characterId);
          this.view = 'ladder';
        } else if (data.result) {
          recordSurvivalStreak(this.run.step, this.run.player.characterId);
          this.view = 'continue';
        } else {
          this.view = 'ladder';
        }
        this.ladder = [survivalStep(this.run.player, this.run.step)];
      } else {
        this.ladder = buildLadder(this.run.player);
        if (data.result === 'player') {
          this.run.step++;
          this.view = this.run.step >= this.ladder.length ? 'ending' : 'ladder';
          if (this.view === 'ending') recordArcadeClear(this.run.player.characterId, this.run.continues);
        } else if (data.result) {
          this.view = 'continue';
        } else {
          this.view = 'ladder';
        }
      }
    }
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    this.drawBackdrop();
    this.content = this.add.container(0, 0);

    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.move(-1, 0));
    for (const k of ['RIGHT', 'D']) key(k, () => this.move(1, 0));
    for (const k of ['UP', 'W']) key(k, () => this.move(0, -1));
    for (const k of ['DOWN', 'S']) key(k, () => this.move(0, 1));
    key('C', () => this.move(0, 1));
    key('M', () => this.toggleSurvival());
    key('R', () => this.cycleAssist());
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.confirm());
    key('ESC', () => this.back());

    this.events.once('shutdown', () => {
      this.mapMaskGfx?.destroy();
      this.mapMaskGfx = null;
    });
    this.render();
  }

  /** Warm sunlit Arica coast backdrop matching CaidaSelectScene and the Arcade aesthetic. */
  private drawBackdrop(): void {
    const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT;
    this.add.rectangle(W / 2, H / 2, W, H, 0x161a24);
    if (this.textures.exists('menu_arica_coast')) {
      const bg = this.add.image(W / 2, H / 2, 'menu_arica_coast');
      bg.setScale(Math.max(W / bg.width, H / bg.height));
    }
    const wash = this.add.graphics();
    // Gentle top & bottom darkening so header and footer hints stay razor sharp
    wash.fillGradientStyle(0x0c101a, 0x0c101a, 0x0c101a, 0x0c101a, 0.52, 0.52, 0.08, 0.08)
      .fillRect(0, 0, W, 118);
    wash.fillGradientStyle(0x0c101a, 0x0c101a, 0x0c101a, 0x0c101a, 0.0, 0.0, 0.62, 0.62)
      .fillRect(0, H - 108, W, 108);
  }

  /** Returns the dynamically computed Arica tournament route for the currently selected fighter. */
  getPreviewLadder(): ArcadeStep[] {
    const choice = {
      characterId: FIGHTER_ROSTER[this.pickIndex].id,
      paletteId: FIGHTER_PALETTES[this.paletteIndex].id,
    };
    if (this.survival) {
      return Array.from({ length: 7 }, (_, i) => survivalStep(choice, i));
    }
    return buildLadder(choice);
  }

  // ── Input ────────────────────────────────────────────────

  private move(dx: number, dy: number): void {
    if (this.view !== 'pick') return;
    playUiSound(this, 'menu-move', 0.4);
    if (dx) this.pickIndex = (this.pickIndex + dx + FIGHTER_ROSTER.length) % FIGHTER_ROSTER.length;
    if (dy) this.paletteIndex = (this.paletteIndex + dy + FIGHTER_PALETTES.length) % FIGHTER_PALETTES.length;
    this.render();
  }

  toggleSurvival(): void {
    if (this.view !== 'pick') return;
    this.survival = !this.survival;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  cycleAssist(): void {
    if (this.view !== 'pick') return;
    this.assistIndex = (this.assistIndex + 1) % PET_KINDS.length;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  confirm(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    if (this.view === 'pick') {
      this.run = newRun({ characterId: FIGHTER_ROSTER[this.pickIndex].id, paletteId: FIGHTER_PALETTES[this.paletteIndex].id }, this.survival);
      this.ladder = this.survival ? [survivalStep(this.run.player, 0)] : buildLadder(this.run.player);
      this.view = 'ladder';
      this.render();
    } else if (this.view === 'ladder') {
      this.startFight();
    } else if (this.view === 'continue') {
      if (this.run?.survival) {
        this.run = newRun(this.run.player, true);
        this.ladder = [survivalStep(this.run.player, 0)];
        this.view = 'ladder';
        this.render();
        return;
      }
      this.run!.continues++;
      this.startFight();
    } else {
      this.scene.start('CreditsScene');
    }
  }

  back(): void {
    if (this.view === 'pick' || this.view === 'ladder' || this.view === 'continue') this.scene.start('MenuScene');
    else this.scene.start('CreditsScene');
  }

  private startFight(): void {
    const run = this.run!;
    const step = run.survival ? survivalStep(run.player, run.step) : this.ladder[run.step];
    const playerAssist: PetKind = PET_KINDS[this.assistIndex] ?? 'polar';
    const opponentAssist: PetKind = PET_KINDS[(run.step + 1) % PET_KINDS.length] ?? 'toffe';
    this.scene.start('FightScene', {
      mode: 'cpu', difficulty: step.difficulty, stageIndex: step.stageIndex,
      playerChoice: { ...run.player }, opponentChoice: { ...step.opponent },
      playerAssist, opponentAssist,
      arcade: { ...run, player: { ...run.player } },
    });
  }

  // ── Shared UI Primitives ──────────────────────────────────

  private text(x: number, y: number, value: string, size: number, color: string = INK, headline = false, originX = 0, originY = 0) {
    const t = this.add.text(x, y, value, {
      fontFamily: headline ? FONT_IMPACT : FONT_UI,
      fontStyle: headline ? 'normal' : 'bold',
      fontSize: size + 'px',
      color,
      stroke: CSS.ink,
      strokeThickness: color === CSS.ink ? 0 : headline ? 5 : 3,
      lineSpacing: 5,
    }).setOrigin(originX, originY);
    this.content.add(t);
    return t;
  }

  private art(x: number, y: number, characterId: string, height: number, maxWidth?: number) {
    const key = ensureCrispPortraitTexture(this, characterId, Math.max(480, Math.round(height * 1.9)));
    if (!this.textures.exists(key)) return null;
    const image = this.add.image(x, y, key).setOrigin(0.5, 1);
    const desiredScale = height / image.height * rosterEntry(characterId).heightCm / 183;
    const widthScale = maxWidth ? maxWidth / image.width : desiredScale;
    image.setScale(Math.min(desiredScale, widthScale));
    this.content.add(image);
    return image;
  }

  /** Smoked-glass rounded button; enforces TOUCH.MIN_TARGET on touch screens. */
  private button(
    x: number, y: number, width: number, label: string, action: () => void,
    primary = false, name?: string, height = 44, fontSize?: number,
  ) {
    const touch = isTouchDevice(this.game);
    const h = touch ? Math.max(height, GAME_CONFIG.TOUCH.MIN_TARGET) : height;
    const r = primary ? 12 : 10;
    const g = this.add.graphics();
    const fill = primary ? C.primary : 0x161d2b;
    const fillAlpha = primary ? 0.96 : 0.88;
    const stroke = primary ? 0xffd27a : 0xdce6f2;
    const strokeAlpha = primary ? 0.96 : 0.56;
    drawGlassPill(g, x, y, width, h, r, fill, fillAlpha, stroke, strokeAlpha, primary ? 2.4 : 1.6, primary);
    this.content.add(g);

    const hit = this.add.rectangle(x, y, width, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    if (name) hit.setName(name);
    hit.on('pointerover', () => {
      drawGlassPill(g, x, y, width, h, r, primary ? 0xff5114 : 0x222e44, 0.96, C.gold, 1, 2.4, true);
    });
    hit.on('pointerout', () => {
      drawGlassPill(g, x, y, width, h, r, fill, fillAlpha, stroke, strokeAlpha, primary ? 2.4 : 1.6, primary);
    });
    hit.on('pointerdown', action);
    this.content.add(hit);

    const sz = fontSize ?? (primary ? 24 : 15);
    const t = this.text(x, y, label, sz, primary ? CSS.white : INK, primary, 0.5, 0.5);
    t.setStroke(CSS.ink, primary ? 4.5 : 3);
    return hit;
  }

  /** Dark bottom keyboard shortcut bar across full width. */
  private footerBar(value: string): void {
    const bar = this.add.rectangle(640, 701, 1280, 38, 0x0b0e15, 0.88);
    const topLine = this.add.rectangle(640, 682, 1280, 1.5, 0xffffff, 0.14);
    this.content.add([bar, topLine]);
    this.text(640, 701, value, 14.5, '#e2e6ef', false, 0.5, 0.5);
  }

  private render(): void {
    this.tweens.killAll();
    this.mapMaskGfx?.destroy();
    this.mapMaskGfx = null;
    this.content.removeAll(true);
    if (this.view === 'pick') this.renderPick();
    else if (this.view === 'ladder') this.renderLadder();
    else if (this.view === 'continue') this.renderContinue();
    else this.renderEnding();
  }

  // ── Illustrated Arica Map & Dynamic Route Renderer ────────

  private renderAricaMapPanel(
    steps: ArcadeStep[],
    playerCharacterId: string,
    opts: {
      headerTitle: string;
      badgeText: string;
      activeStep?: number;
      completedCount?: number;
      panelTop: number;
      panelH: number;
    },
  ): void {
    const panelX = 486, panelY = opts.panelTop, panelW = 752, panelH = opts.panelH;
    const headerH = 38;
    const panelG = this.add.graphics();
    drawSplitPanel(panelG, panelX, panelY, panelW, panelH, headerH, 14);
    this.content.add(panelG);
    this.text(panelX + 18, panelY + headerH / 2, opts.headerTitle, 17, INK, false, 0, 0.5);

    const mapX = panelX + 6, mapY = panelY + headerH + 4;
    const mapW = panelW - 12, mapH = panelH - headerH - 10;

    // Geometry mask so the illustrated map has crisp rounded bottom corners inside the frame
    const maskG = this.make.graphics({ x: 0, y: 0 }, false);
    maskG.fillStyle(0xffffff, 1).fillRoundedRect(mapX, mapY, mapW, mapH, { tl: 4, tr: 4, bl: 10, br: 10 });
    this.mapMaskGfx = maskG;
    const mapMask = maskG.createGeometryMask();

    // Base map image cover-fitted to the viewport
    let imgLeft = mapX, imgTop = mapY, imgW = mapW, imgH = mapH;
    if (this.textures.exists(ARICA_MAP_KEY)) {
      const mapImg = this.add.image(mapX + mapW / 2, mapY + mapH / 2, ARICA_MAP_KEY);
      const scale = Math.max(mapW / mapImg.width, mapH / mapImg.height);
      mapImg.setScale(scale);
      mapImg.setName('arcade-map');
      mapImg.setMask(mapMask);
      this.content.add(mapImg);
      imgW = mapImg.width * scale;
      imgH = mapImg.height * scale;
      imgLeft = mapX + mapW / 2 - imgW / 2;
      imgTop = mapY + mapH / 2 - imgH / 2;
    } else {
      const fallback = this.add.rectangle(mapX + mapW / 2, mapY + mapH / 2, mapW, mapH, 0x1b3348);
      fallback.setName('arcade-map');
      this.content.add(fallback);
    }

    // Subtle atmospheric border vignette over the map so markers pop effortlessly
    const vig = this.add.graphics();
    vig.lineStyle(2, 0x0b111d, 0.45).strokeRoundedRect(mapX, mapY, mapW, mapH, { tl: 4, tr: 4, bl: 10, br: 10 });
    this.content.add(vig);

    // Floating summary pill over calm top-left ocean space
    const pillW = Math.min(350, Math.max(250, opts.badgeText.length * 8.4 + 28));
    const pillG = this.add.graphics();
    drawGlassPill(pillG, mapX + 12 + pillW / 2, mapY + 24, pillW, 30, 8, 0x111a28, 0.86, 0xdce6f2, 0.42, 1.4, false);
    this.content.add(pillG);
    this.text(mapX + 12 + pillW / 2, mapY + 24, opts.badgeText, 13.5, '#f2f7ff', false, 0.5, 0.5);

    // Compute exact screen coordinates for each route stop
    const pts = steps.map(step => {
      const node = stageMapNode(step.stageIndex);
      const px = Phaser.Math.Clamp(imgLeft + node.nx * imgW, mapX + 64, mapX + mapW - 64);
      const py = Phaser.Math.Clamp(imgTop + node.ny * imgH, mapY + 60, mapY + mapH - 42);
      return { px, py, node, step };
    });

    // Draw dynamic dotted curved route connecting stops 1 -> 2 -> ... -> N
    const routeG = this.add.graphics();
    const completed = opts.completedCount ?? 0;
    const activeIdx = opts.activeStep;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const isDone = i < completed;
      const isActiveEdge = activeIdx !== undefined && i === activeIdx - 1;
      const lineColor = isDone ? C.tertiary : isActiveEdge ? C.gold : 0xffe9b5;
      const lineW = isActiveEdge ? 3.8 : 3.1;
      const bendSign = i % 2 === 0 ? 1 : -1;
      drawDashedCurve(routeG, a.px, a.py, b.px, b.py, lineColor, lineW, bendSign);
    }
    this.content.add(routeG);

    // Render every route stop (regular stops first, then active/boss on top so they're never occluded)
    const order = pts.map((p, i) => ({ ...p, index: i })).sort((a, b) => {
      const pa = (a.step.boss ? 2 : 0) + (a.index === activeIdx ? 3 : 0);
      const pb = (b.step.boss ? 2 : 0) + (b.index === activeIdx ? 3 : 0);
      return pa - pb;
    });

    for (const item of order) {
      const { px, py, node, step, index } = item;
      const done = index < completed;
      const isActive = activeIdx !== undefined && index === activeIdx;
      const isMirror = !step.boss && step.opponent.characterId === playerCharacterId;
      const stage = GAME_CONFIG.STAGES[step.stageIndex % GAME_CONFIG.STAGES.length];
      const rival = rosterEntry(step.opponent.characterId);
      const pal = fighterPalette(step.opponent);

      if (step.boss) {
        // ── FINAL BOSS MARKER AT EL MORRO DE ARICA ──
        const thumbW = 84, thumbH = 44;
        const cardY = py - 2;
        const flameG = this.add.graphics();
        drawBossFlames(flameG, px, cardY, thumbW + 14, thumbH + 14);
        this.content.add(flameG);

        if (isActive || activeIdx === undefined) {
          this.tweens.add({
            targets: flameG, alpha: { from: 0.82, to: 1 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
          });
        }

        // Mini El Morro thumbnail inside flaming gold frame
        const frameG = this.add.graphics();
        frameG.fillStyle(0x140d0a, 0.94).fillRoundedRect(px - thumbW / 2 - 3, cardY - thumbH / 2 - 3, thumbW + 6, thumbH + 6, 7);
        frameG.lineStyle(2.6, isActive ? 0xffffff : C.gold, 1).strokeRoundedRect(px - thumbW / 2 - 3, cardY - thumbH / 2 - 3, thumbW + 6, thumbH + 6, 7);
        this.content.add(frameG);

        if (this.textures.exists(stage.textureKey)) {
          const thumb = this.add.image(px, cardY, stage.textureKey).setDisplaySize(thumbW, thumbH);
          this.content.add(thumb);
        }

        // Top "¡JEFE FINAL!" fiery ribbon centered cleanly above the thumbnail (never touched by portrait)
        const bossRibbonG = this.add.graphics();
        bossRibbonG.fillStyle(0xb51800, 0.96).fillRoundedRect(px - 52, cardY - thumbH / 2 - 24, 104, 19, 5);
        bossRibbonG.lineStyle(1.4, 0xffe07d, 0.95).strokeRoundedRect(px - 52, cardY - thumbH / 2 - 24, 104, 19, 5);
        this.content.add(bossRibbonG);
        this.text(px, cardY - thumbH / 2 - 14.5, '¡JEFE FINAL!', 12, '#fff7cc', true, 0.5, 0.5).setStroke('#5c0a00', 3);

        // Boss circular face badge tucked cleanly at the right flank (zero overlap with title or caption)
        this.drawMapFaceBadge(px + thumbW / 2 + 13, cardY, 20, rival.id, pal.tint, C.gold, done);

        // Landmark caption pill below (100% unobstructed)
        const capW = 124;
        const capG = this.add.graphics();
        capG.fillStyle(0x160f12, 0.95).fillRoundedRect(px - capW / 2, cardY + thumbH / 2 + 4, capW, 18, 5);
        capG.lineStyle(1.4, C.gold, 0.92).strokeRoundedRect(px - capW / 2, cardY + thumbH / 2 + 4, capW, 18, 5);
        this.content.add(capG);
        this.text(px, cardY + thumbH / 2 + 13, node.label, 10.5, '#ffe599', false, 0.5, 0.5).setStroke(CSS.ink, 2.2);

        // Summit numbered pin tucked cleanly on left flank (never overlaps caption)
        this.drawStopPin(px - thumbW / 2 - 13, cardY, index + 1, done, isActive, true);
      } else {
        // ── REGULAR ARICA STOP CARD ──
        const thumbW = 68, thumbH = 38;
        const cardY = py - 7;
        const cardAlpha = done ? 0.72 : 1;

        if (isActive) {
          const halo = this.add.graphics();
          halo.lineStyle(4, C.gold, 0.85).strokeRoundedRect(px - thumbW / 2 - 7, cardY - thumbH / 2 - 7, thumbW + 14, thumbH + 14, 9);
          this.content.add(halo);
          this.tweens.add({ targets: halo, alpha: { from: 0.4, to: 1 }, duration: 550, yoyo: true, repeat: -1 });
        }

        const frameG = this.add.graphics();
        frameG.fillStyle(0x090c14, 0.65).fillRoundedRect(px - thumbW / 2 - 1, cardY - thumbH / 2 + 2, thumbW + 4, thumbH + 4, 6);
        frameG.fillStyle(0x121824, 0.94).fillRoundedRect(px - thumbW / 2 - 2, cardY - thumbH / 2 - 2, thumbW + 4, thumbH + 4, 6);
        const rimColor = isActive ? C.gold : done ? C.tertiary : isMirror ? 0x6beeff : 0xfdfbf7;
        frameG.lineStyle(isActive ? 2.4 : 1.7, rimColor, done ? 0.85 : 0.96)
          .strokeRoundedRect(px - thumbW / 2 - 2, cardY - thumbH / 2 - 2, thumbW + 4, thumbH + 4, 6);
        this.content.add(frameG);

        if (this.textures.exists(stage.textureKey)) {
          const thumb = this.add.image(px, cardY, stage.textureKey).setDisplaySize(thumbW, thumbH).setAlpha(cardAlpha);
          this.content.add(thumb);
        }

        // Rival circular portrait medallion tucked at right flank of mini stage card
        this.drawMapFaceBadge(px + thumbW / 2 + 10, cardY - 4, 17, rival.id, pal.tint, rimColor, done);

        // Optional status micro-tag above card ("▶ ACTUAL" in ladder or "ESPEJO" for mirror stop)
        if (isActive) {
          const tagG = this.add.graphics();
          tagG.fillStyle(C.primary, 0.96).fillRoundedRect(px - 36, cardY - thumbH / 2 - 20, 72, 15, 4);
          this.content.add(tagG);
          this.text(px, cardY - thumbH / 2 - 12.5, '▶ ACTUAL', 9.5, CSS.white, false, 0.5, 0.5).setStroke(CSS.ink, 2);
        } else if (isMirror) {
          const tagG = this.add.graphics();
          tagG.fillStyle(0x0c3442, 0.94).fillRoundedRect(px - 32, cardY - thumbH / 2 - 19, 64, 14, 4);
          tagG.lineStyle(1, C.tertiary, 0.9).strokeRoundedRect(px - 32, cardY - thumbH / 2 - 19, 64, 14, 4);
          this.content.add(tagG);
          this.text(px, cardY - thumbH / 2 - 12, 'ESPEJO', 8.5, '#8af4ff', false, 0.5, 0.5).setStroke(CSS.ink, 1.8);
        }

        // Landmark caption pill below thumbnail (100% clear of pin!)
        const capW = Math.min(140, Math.max(92, node.label.length * 6.0 + 16));
        const capG = this.add.graphics();
        capG.fillStyle(0x0f1522, 0.94).fillRoundedRect(px - capW / 2, cardY + thumbH / 2 + 3, capW, 17, 5);
        capG.lineStyle(1.1, rimColor, 0.65).strokeRoundedRect(px - capW / 2, cardY + thumbH / 2 + 3, capW, 17, 5);
        this.content.add(capG);
        this.text(px, cardY + thumbH / 2 + 11.5, node.label, 9.8, done ? '#9befff' : INK, false, 0.5, 0.5).setStroke(CSS.ink, 2);

        // Numbered route pin on the left flank (never overlaps caption!)
        this.drawStopPin(px - thumbW / 2 - 11, cardY - 2, index + 1, done, isActive, false);
      }
    }
  }

  private drawMapFaceBadge(
    cx: number, cy: number, radius: number, characterId: string, tint: number, ringColor: number, dimmed: boolean,
  ): void {
    const bg = this.add.graphics();
    bg.fillStyle(0x090c14, 0.72).fillCircle(cx + 1, cy + 2, radius + 2);
    bg.fillStyle(0x1a2233, 1).fillCircle(cx, cy, radius + 1.5);
    this.content.add(bg);

    const key = ensureCircleFaceTexture(this, characterId);
    if (key) {
      const face = this.add.image(cx, cy, key).setDisplaySize(radius * 2, radius * 2).setAlpha(dimmed ? 0.65 : 1);
      if (tint !== 0xffffff) face.setTint(tint);
      this.content.add(face);
    }

    const ring = this.add.graphics();
    ring.lineStyle(2.4, ringColor, 1).strokeCircle(cx, cy, radius + 1);
    this.content.add(ring);
  }

  private drawStopPin(cx: number, cy: number, num: number, done: boolean, active: boolean, boss: boolean): void {
    const r = boss ? 13 : 11.5;
    const g = this.add.graphics();
    g.fillStyle(0x090c14, 0.75).fillCircle(cx + 1, cy + 2, r + 1.5);
    const fill = done ? 0x0b7b8f : active ? C.gold : C.primary;
    g.fillStyle(fill, 1).fillCircle(cx, cy, r);
    g.lineStyle(2.2, boss ? 0xffe699 : 0xffffff, 1).strokeCircle(cx, cy, r);
    this.content.add(g);
    this.text(cx, cy, done ? '✓' : String(num), boss ? 13 : 12, active ? CSS.ink : CSS.white, false, 0.5, 0.5)
      .setStroke(active ? CSS.gold : CSS.ink, active ? 0 : 2.5);
  }

  // ── Views ────────────────────────────────────────────────

  private renderPick(): void {
    const touch = isTouchDevice(this.game);
    const best = loadStats().survivalBest;
    const fighter = FIGHTER_ROSTER[this.pickIndex];
    const palette = FIGHTER_PALETTES[this.paletteIndex];
    const curPet = petInfo(PET_KINDS[this.assistIndex] ?? 'polar');
    const previewSteps = this.getPreviewLadder();

    // ── Header ──
    const title = this.survival ? 'ARCADE · SUPERVIVENCIA' : 'MODO ARCADE · HISTORIA';
    this.text(42, 18, title, this.survival ? 38 : 42, INK, true);
    const sub = this.survival
      ? `Racha infinita sin continuaciones${best ? ` · Récord: ${best.streak} (${rosterEntry(best.fighter).name})` : ''}`
      : 'Elige a tu luchador y vence a todos los rivales de Arica';
    this.text(44, 68, sub, 16.5, '#ffd896');

    // Clean top-right controls (Color & Refuerzo are changed directly by clicking the fighter / medallion!)
    const topBtnY = touch ? 50 : 48;
    const topBtnH = touch ? 72 : 44;
    this.button(974, topBtnY, 162, this.survival ? 'Supervivencia' : 'Modo: Historia', () => this.toggleSurvival(), false, 'arcade-mode', topBtnH, 14.5);
    this.button(1154, topBtnY, 168, '◂ Volver al Menú', () => this.back(), false, 'arcade-back', topBtnH, 14.5);

    // ── Main Split Workspace ──
    const panelTop = touch ? 102 : 102;
    const panelH = 524;
    const headerH = 38;

    // 1) LEFT PANEL: LUCHADOR SELECCIONADO
    const leftX = 42, leftW = 428;
    const leftG = this.add.graphics();
    drawSplitPanel(leftG, leftX, panelTop, leftW, panelH, headerH, 14);
    this.content.add(leftG);
    this.text(leftX + 18, panelTop + headerH / 2, 'LUCHADOR SELECCIONADO', 17, INK, false, 0, 0.5);

    // Roster strip (7 tiles): 1 vertical column on desktop; 2 columns of 72×72 tiles on touch
    if (!touch) {
      const tileW = 60, tileH = 60, gap = 6;
      const startY = panelTop + headerH + 14 + tileH / 2;
      const tileX = leftX + 12 + tileW / 2;
      FIGHTER_ROSTER.forEach((f, i) => {
        const ty = startY + i * (tileH + gap);
        this.renderRosterTile(tileX, ty, tileW, tileH, f.id, f.name, i);
      });
    } else {
      const tileW = 72, tileH = 72, gap = 5;
      const startX = leftX + 10 + tileW / 2;
      const startY = panelTop + headerH + 16 + tileH / 2;
      FIGHTER_ROSTER.forEach((f, i) => {
        const col = i < 4 ? 0 : 1;
        const row = i < 4 ? i : i - 4;
        this.renderRosterTile(startX + col * (tileW + gap), startY + row * (tileH + gap), tileW, tileH, f.id, f.name, i);
      });
    }

    // Center-right Hero Showcase inside Left Panel
    const stageCenterX = touch ? leftX + 266 : leftX + 206;
    const petCenterX = touch ? leftX + 382 : leftX + 362;
    const petCenterY = touch ? panelTop + 216 : panelTop + 230;

    // Soft studio glow behind selected fighter
    const glowKey = ensureGlowTexture(this);
    const heroGlow = glowKey
      ? this.add.image(stageCenterX, panelTop + 210, glowKey)
          .setDisplaySize(244, 286).setTint(0xffb85c).setAlpha(0.28)
      : null;
    if (heroGlow) this.content.add(heroGlow);

    // Crisp full-body fighter portrait — clicking directly cycles the fighter's colour palette!
    const heroArt = this.art(stageCenterX, panelTop + (touch ? 338 : 350), fighter.id, touch ? 248 : 302, touch ? 168 : 206);
    if (heroArt) heroArt.setTint(palette.tint);

    const heroHitW = touch ? 156 : 186;
    const heroHitH = touch ? 240 : 284;
    const heroHit = this.add.rectangle(stageCenterX, panelTop + (touch ? 216 : 206), heroHitW, heroHitH, 0xffffff, 0.001)
      .setName('arcade-hero-color').setInteractive({ useHandCursor: true });
    heroHit.on('pointerover', () => { if (heroGlow) heroGlow.setAlpha(0.46); });
    heroHit.on('pointerout', () => { if (heroGlow) heroGlow.setAlpha(0.28); });
    heroHit.on('pointerdown', () => this.move(0, 1));
    this.content.add(heroHit);

    // Circular Hand-Brushed Refuerzo Medallion (clicking cycles Refuerzo!)
    const petRadius = touch ? 36 : 43;
    this.text(petCenterX, petCenterY - petRadius - 18, 'REFUERZO', 11.5, '#ffd896', false, 0.5, 0.5);
    const petGlow = glowKey
      ? this.add.image(petCenterX, petCenterY, glowKey).setDisplaySize(petRadius * 3, petRadius * 3).setTint(curPet.accent).setAlpha(0.2)
      : null;
    if (petGlow) this.content.add(petGlow);
    const petCircleKey = ensureCirclePetTexture(this, curPet.id);
    if (this.textures.exists(petCircleKey)) {
      const petImg = this.add.image(petCenterX, petCenterY, petCircleKey).setDisplaySize(petRadius * 2, petRadius * 2);
      this.content.add(petImg);
    }
    const brushKey = ensureBrushRingTexture(this, curPet.accent, true);
    if (this.textures.exists(brushKey)) {
      const brush = this.add.image(petCenterX, petCenterY, brushKey).setDisplaySize(petRadius * 2.52, petRadius * 2.52);
      this.content.add(brush);
    }
    this.text(petCenterX, petCenterY + petRadius + 16, curPet.name.toUpperCase(), 14, AQUA, false, 0.5, 0.5);
    this.text(petCenterX, petCenterY + petRadius + 32, curPet.role, 9.5, MUTED, false, 0.5, 0.5);
    const petHitSize = Math.max(touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 88, petRadius * 2 + 14);
    const petHit = this.add.rectangle(petCenterX, petCenterY, petHitSize, petHitSize, 0xffffff, 0.001)
      .setName('arcade-pet-badge').setInteractive({ useHandCursor: true });
    petHit.on('pointerover', () => { if (petGlow) petGlow.setAlpha(0.45); });
    petHit.on('pointerout', () => { if (petGlow) petGlow.setAlpha(0.2); });
    petHit.on('pointerdown', () => this.cycleAssist());
    this.content.add(petHit);

    // Fighter details block above CTA (clean gap above button)
    const infoLeft = touch ? leftX + 18 : leftX + 94;
    const infoBaseY = touch ? panelTop + 346 : panelTop + 356;
    this.text(infoLeft, infoBaseY, 'JUGADOR SELECCIONADO · CLIC PARA CAMBIAR COLOR', 10.5, '#ffd896');
    this.text(infoLeft, infoBaseY + 14, fighter.name.toUpperCase(), 30, GOLD, true);
    this.text(infoLeft, infoBaseY + 51, `Especial: ${fighter.power}`, 13.5, INK);
    this.text(infoLeft, infoBaseY + 69, `Refuerzo: ${curPet.name} (${curPet.role})`, 12.8, '#8beeff');

    // Primary Start CTA inside Left Panel
    const ctaX = touch ? leftX + leftW / 2 : leftX + 252;
    const ctaW = touch ? leftW - 24 : 318;
    const ctaY = panelTop + panelH - (touch ? 42 : 36);
    this.button(
      ctaX, ctaY, ctaW,
      this.survival ? '¡EMPEZAR RACHA! ▶' : '¡EMPEZAR ARCADE! ▶',
      () => this.confirm(), true, 'arcade-start', 50, 22,
    );

    // 2) RIGHT PANEL: ILLUSTRATED ARICA MAP & DYNAMIC ROUTE
    this.renderAricaMapPanel(previewSteps, fighter.id, {
      headerTitle: this.survival ? 'MAPA DE ARICA · CIRCUITO SUPERVIVENCIA' : 'MAPA DE ARICA · RUTA DEL TORNEO',
      badgeText: this.survival
        ? 'Racha infinita · Próximos rivales en Arica'
        : `${previewSteps.length} Combates · Conquista el Morro de Arica`,
      panelTop,
      panelH,
    });

    // ── Bottom Status Line + Keyboard Bar ──
    const swY = 656;
    const swDot = this.add.circle(438, swY, 8.5, palette.swatch).setStrokeStyle(2, C.ivory, 0.95);
    this.content.add(swDot);
    this.text(455, swY, `Color: ${palette.name}`, 17, '#ffd87a', false, 0, 0.5);
    this.text(628, swY, '•', 17, MUTED, false, 0.5, 0.5);
    this.text(648, swY, `Refuerzo: ${curPet.name} (${curPet.role})`, 17, '#6bf2ff', false, 0, 0.5);

    this.footerBar('← → Luchador   ·   Clic en Luchador / C Color   ·   Clic en Refuerzo / R Cambiar   ·   M Modo   ·   Enter Empezar   ·   Esc Menú');
  }

  private renderRosterTile(cx: number, cy: number, w: number, h: number, characterId: string, name: string, index: number): void {
    const selected = index === this.pickIndex;
    const g = this.add.graphics();
    const lx = cx - w / 2, ty = cy - h / 2;
    if (selected) {
      g.lineStyle(5, C.primary, 0.34).strokeRoundedRect(lx - 2, ty - 2, w + 4, h + 4, 10);
    }
    g.fillStyle(selected ? 0x261d19 : 0x161c29, 0.96).fillRoundedRect(lx, ty, w, h, 8);
    this.content.add(g);

    const faceW = w - 4, faceH = h - 17;
    const faceKey = ensureTileFaceTexture(this, characterId, faceW, faceH);
    if (faceKey) {
      const face = this.add.image(cx, ty + 2 + faceH / 2, faceKey)
        .setDisplaySize(faceW, faceH)
        .setAlpha(selected ? 1 : 0.84);
      this.content.add(face);
    }

    const labelBar = this.add.graphics();
    labelBar.fillStyle(selected ? C.primary : 0x0b0e15, selected ? 0.94 : 0.88)
      .fillRoundedRect(lx + 1, ty + h - 16, w - 2, 15, { tl: 0, tr: 0, bl: 7, br: 7 });
    labelBar.lineStyle(selected ? 2.4 : 1.4, selected ? 0xffb85c : 0xdce6f2, selected ? 1 : 0.42)
      .strokeRoundedRect(lx, ty, w, h, 8);
    this.content.add(labelBar);

    this.text(cx, ty + h - 8.5, name.toUpperCase(), 9.5, selected ? CSS.white : '#d6dce6', false, 0.5, 0.5)
      .setStroke(CSS.ink, 2);

    // Hit zone intentionally does NOT start with 'arcade-' so tests/arcade.spec.ts detects all 7 fighter cards cleanly.
    const hit = this.add.rectangle(cx, cy, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      if (this.pickIndex === index) this.confirm();
      else {
        playUiSound(this, 'menu-move', 0.4);
        this.pickIndex = index;
        this.render();
      }
    });
    this.content.add(hit);
  }

  private renderLadder(): void {
    const touch = isTouchDevice(this.game);
    const run = this.run!, player = rosterEntry(run.player.characterId);
    const curPet = petInfo(PET_KINDS[this.assistIndex] ?? 'polar');
    const step = run.survival ? survivalStep(run.player, run.step) : this.ladder[run.step];
    const rival = rosterEntry(step.opponent.characterId);
    const stage = GAME_CONFIG.STAGES[step.stageIndex % GAME_CONFIG.STAGES.length];
    const best = loadStats().survivalBest;

    // ── Header ──
    const title = run.survival ? 'SUPERVIVENCIA · EN CURSO' : 'MODO ARCADE · EN CURSO';
    this.text(44, 18, title, 40, INK, true);
    const sub = run.survival
      ? `${player.name} · Racha actual: ${run.step} victoria${run.step === 1 ? '' : 's'}${best ? ` · Récord: ${best.streak}` : ''}`
      : `${player.name} · ${fighterPalette(run.player).name}${run.continues ? ` · Continuaciones: ${run.continues}` : ' · Sin continuaciones'}`;
    this.text(46, 70, sub, 16.5, '#ffd896');
    this.button(1154, touch ? 50 : 48, 164, '◂ Volver al Menú', () => this.back(), false, 'arcade-back', touch ? 72 : 42, 14);

    // ── Split Layout ──
    const panelTop = 102, panelH = 524, headerH = 38;
    const leftX = 42, leftW = 428;
    const leftG = this.add.graphics();
    drawSplitPanel(leftG, leftX, panelTop, leftW, panelH, headerH, 14);
    this.content.add(leftG);

    const headerLabel = run.survival
      ? `COMBATE #${run.step + 1}${step.boss ? ' · DESAFÍO ESPECIAL' : ''}`
      : step.boss
        ? `¡JEFE FINAL! · COMBATE ${run.step + 1} DE ${this.ladder.length}`
        : `SIGUIENTE COMBATE · ${run.step + 1} DE ${this.ladder.length}`;
    this.text(leftX + 18, panelTop + headerH / 2, headerLabel, 16.5, step.boss ? GOLD : INK, false, 0, 0.5);

    // Matchup portraits: Player (left) VS Rival (right)
    const glowKey = ensureGlowTexture(this);
    if (glowKey) {
      this.content.add(this.add.image(leftX + leftW / 2, panelTop + 218, glowKey).setDisplaySize(340, 220).setTint(step.boss ? C.primary : C.tertiary).setAlpha(0.24));
    }
    const pArt = this.art(leftX + 114, panelTop + 332, run.player.characterId, 232, 164);
    if (pArt) pArt.setTint(fighterPalette(run.player).tint);
    const rArt = this.art(leftX + 314, panelTop + 332, step.opponent.characterId, 232, 164);
    if (rArt) rArt.setTint(fighterPalette(step.opponent).tint).setFlipX(true);

    // Sleek VS emblem
    const vsG = this.add.graphics();
    vsG.fillStyle(0x10141f, 0.92).fillCircle(leftX + leftW / 2, panelTop + 220, 26);
    vsG.lineStyle(2.5, C.gold, 0.95).strokeCircle(leftX + leftW / 2, panelTop + 220, 26);
    this.content.add(vsG);
    this.text(leftX + leftW / 2, panelTop + 220, 'VS', 24, GOLD, true, 0.5, 0.5);

    // Matchup info card
    const infoG = this.add.graphics();
    infoG.fillStyle(0x141c2b, 0.92).fillRoundedRect(leftX + 16, panelTop + 344, leftW - 32, 102, 10);
    infoG.lineStyle(1.5, step.boss ? C.gold : C.tertiary, 0.6).strokeRoundedRect(leftX + 16, panelTop + 344, leftW - 32, 102, 10);
    this.content.add(infoG);

    this.text(leftX + leftW / 2, panelTop + 356, `vs. ${rival.name.toUpperCase()}${step.boss ? ' · JEFE FINAL' : ''}`, 24, GOLD, true, 0.5, 0);
    this.text(leftX + leftW / 2, panelTop + 392, stage.name, 15.5, AQUA, false, 0.5, 0);
    this.text(leftX + leftW / 2, panelTop + 416, `CPU ${GAME_CONFIG.CPU_DIFFICULTY[step.difficulty].label} · ${fighterPalette(step.opponent).name} · Refuerzo: ${curPet.name}`, 13.5, MUTED, false, 0.5, 0);

    // Fight button (bottom <= 616 < 660 so tests/arcade.spec.ts stays happy on desktop & touch)
    this.button(
      leftX + leftW / 2, panelTop + panelH - 42, leftW - 36,
      run.survival ? '¡SIGUIENTE RIVAL! ▶' : step.boss ? '¡JEFE FINAL! ▶' : '¡A PELEAR! ▶',
      () => this.confirm(), true, 'arcade-fight', 56, 25,
    );

    // Right panel: Illustrated Arica Map with LIVE progress!
    const mapSteps = run.survival
      ? Array.from({ length: 7 }, (_, i) => survivalStep(run.player, run.step + i))
      : this.ladder;
    this.renderAricaMapPanel(mapSteps, run.player.characterId, {
      headerTitle: run.survival ? 'MAPA DE ARICA · PRÓXIMOS DESAFÍOS' : 'MAPA DE ARICA · TU RECORRIDO',
      badgeText: run.survival
        ? `Racha: ${run.step} victoria${run.step === 1 ? '' : 's'} · Próximo: ${stageMapNode(step.stageIndex).label}`
        : `Combate ${run.step + 1} de ${this.ladder.length} · ${stageMapNode(step.stageIndex).label}`,
      activeStep: run.survival ? 0 : run.step,
      completedCount: run.survival ? 0 : run.step,
      panelTop,
      panelH,
    });

    this.footerBar('Enter  ¡A pelear!     ·     Esc  Abandonar y volver al menú');
  }

  private renderContinue(): void {
    const run = this.run!;
    const cardG = this.add.graphics();
    drawSplitPanel(cardG, 260, 118, 760, 420, 44, 16);
    this.content.add(cardG);

    if (run.survival) {
      const step = survivalStep(run.player, run.step);
      const best = loadStats().survivalBest;
      this.text(284, 140, 'SUPERVIVENCIA · RESULTADO', 17, GOLD, false, 0, 0.5);
      this.text(640, 196, 'FIN DE LA RACHA', 64, ACCENT, true, 0.5);
      this.text(640, 286, `${rosterEntry(step.opponent.characterId).name} detuvo tu racha tras ${run.step} victoria${run.step === 1 ? '' : 's'}.`, 21, INK, false, 0.5);
      if (best) this.text(640, 330, `Mejor marca personal: ${best.streak} victoria${best.streak === 1 ? '' : 's'} (${rosterEntry(best.fighter).name})`, 19, GOLD, false, 0.5);
      this.button(500, 446, 248, 'Nueva racha ▶', () => this.confirm(), true, 'arcade-continue', 56, 22);
      this.button(780, 446, 248, 'Menú principal', () => this.back(), false, 'arcade-quit', 56, 19);
      this.footerBar('Enter  Empezar nueva racha     ·     Esc  Menú principal');
      return;
    }

    const step = this.ladder[run.step];
    this.text(284, 140, `MODO ARCADE · COMBATE ${run.step + 1} DE ${this.ladder.length}`, 17, GOLD, false, 0, 0.5);
    this.text(640, 188, 'DERROTA', 78, ACCENT, true, 0.5);
    this.text(640, 286, `${rosterEntry(step.opponent.characterId).name} te ganó en ${GAME_CONFIG.STAGES[step.stageIndex].name}.`, 21, INK, false, 0.5);
    this.text(640, 332, '¿Continuar?', 40, GOLD, true, 0.5);
    this.button(500, 446, 248, 'Continuar ▶', () => this.confirm(), true, 'arcade-continue', 56, 23);
    this.button(780, 446, 248, 'Menú principal', () => this.back(), false, 'arcade-quit', 56, 19);
    if (run.continues) this.text(640, 500, `Continuaciones usadas: ${run.continues}`, 16.5, MUTED, false, 0.5);
    this.footerBar('Enter  Continuar desde este combate     ·     Esc  Menú principal');
  }

  private renderEnding(): void {
    const run = this.run!, fighter = rosterEntry(run.player.characterId);
    const glowKey = ensureGlowTexture(this);
    if (glowKey) {
      this.content.add(this.add.image(330, 400, glowKey).setDisplaySize(460, 520).setTint(C.gold).setAlpha(0.32));
    }
    const art = this.art(330, 656, fighter.id, 550);
    if (art) art.setTint(fighterPalette(run.player).tint);

    const cardG = this.add.graphics();
    drawSplitPanel(cardG, 590, 114, 620, 462, 42, 16);
    this.content.add(cardG);
    this.text(612, 135, 'CONQUISTA DEL MORRO DE ARICA', 16.5, GOLD, false, 0, 0.5);
    this.text(624, 174, '¡CAMPEÓN!', 56, GOLD, true);
    this.text(626, 244, fighter.name.toUpperCase(), 30, ACCENT, true);
    this.text(626, 294, fighter.ending, 20, INK).setWordWrapWidth(556);
    this.text(626, 524, run.continues ? `Completado con ${run.continues} continuación${run.continues === 1 ? '' : 'es'}.` : 'Completado sin continuar. ¡Impecable!', 17, AQUA);
    this.button(1080, 622, 248, 'Ver créditos ▶', () => this.confirm(), true, 'arcade-credits', 54, 22);
    this.footerBar('Enter  Ver créditos');
  }
}
