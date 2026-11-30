// ============================================================
// ArcadeScene — Fighter pick, ladder, continue and ending of the arcade mode
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { isTouchDevice } from '../ui/TouchControls';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { ArcadeRun, ArcadeStep, buildLadder, newRun } from '../config/arcade';
import { menuArtKey, playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { recordArcadeClear } from '../systems/Stats';
import { GameAudio } from '../systems/GameAudio';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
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

export class ArcadeScene extends Phaser.Scene {
  view: ArcadeView = 'pick';
  run: ArcadeRun | null = null;
  ladder: ArcadeStep[] = [];
  private pickIndex = 0;
  private paletteIndex = 0;
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'ArcadeScene' }); }

  init(data: ArcadeData): void {
    this.run = data?.run ? { ...data.run, player: normalizeChoice(data.run.player) } : null;
    this.view = 'pick';
    if (this.run) {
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

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.78);
    this.content = this.add.container(0, 0);

    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.move(-1, 0));
    for (const k of ['RIGHT', 'D']) key(k, () => this.move(1, 0));
    for (const k of ['UP', 'W']) key(k, () => this.move(0, -1));
    for (const k of ['DOWN', 'S']) key(k, () => this.move(0, 1));
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.confirm());
    key('ESC', () => this.back());
    this.render();
  }

  // ── Input ────────────────────────────────────────────────

  private move(dx: number, dy: number): void {
    if (this.view !== 'pick') return;
    playUiSound(this, 'menu-move', 0.4);
    if (dx) this.pickIndex = (this.pickIndex + dx + FIGHTER_ROSTER.length) % FIGHTER_ROSTER.length;
    if (dy) this.paletteIndex = (this.paletteIndex + dy + FIGHTER_PALETTES.length) % FIGHTER_PALETTES.length;
    this.render();
  }

  confirm(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    if (this.view === 'pick') {
      this.run = newRun({ characterId: FIGHTER_ROSTER[this.pickIndex].id, paletteId: FIGHTER_PALETTES[this.paletteIndex].id });
      this.ladder = buildLadder(this.run.player);
      this.view = 'ladder';
      this.render();
    } else if (this.view === 'ladder') {
      this.startFight();
    } else if (this.view === 'continue') {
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
    const run = this.run!, step = this.ladder[run.step];
    this.scene.start('FightScene', {
      mode: 'cpu', difficulty: step.difficulty, stageIndex: step.stageIndex,
      playerChoice: { ...run.player }, opponentChoice: { ...step.opponent }, arcade: { ...run, player: { ...run.player } },
    });
  }

  // ── Views ────────────────────────────────────────────────

  private text(x: number, y: number, value: string, size: number, color: string = INK, headline = false, origin = 0) {
    const t = this.add.text(x, y, value, {
      fontFamily: headline ? FONT_IMPACT : FONT_UI, fontSize: size + 'px', color,
      stroke: CSS.ink, strokeThickness: color === CSS.ink ? 0 : headline ? 5 : 3, lineSpacing: 6,
    }).setOrigin(origin, 0);
    this.content.add(t);
    return t;
  }

  private art(x: number, y: number, characterId: string, height: number, maxWidth?: number) {
    const key = menuArtKey(characterId);
    if (!this.textures.exists(key)) return null;
    const image = this.add.image(x, y, key).setOrigin(0.5, 1);
    const desiredScale = height / image.height * rosterEntry(characterId).heightCm / 183;
    const widthScale = maxWidth ? maxWidth / image.width : desiredScale;
    image.setScale(Math.min(desiredScale, widthScale));
    this.content.add(image);
    return image;
  }

  /** A tappable arcade button; on touch screens it is at least TOUCH.MIN_TARGET tall. */
  private button(x: number, y: number, width: number, label: string, action: () => void, primary = false, name?: string, height = 48) {
    if (isTouchDevice(this.game)) height = Math.max(height, GAME_CONFIG.TOUCH.MIN_TARGET);
    hardShadow(this, x, y, width, height, 4).forEach(s => this.content.add(s));
    const bg = this.add.rectangle(x, y, width, height, primary ? C.primary : C.ink, primary ? 1 : 0.88)
      .setStrokeStyle(primary ? 2.5 : 1.5, primary ? C.gold : C.ivory, primary ? 1 : 0.72)
      .setInteractive({ useHandCursor: true });
    if (name) bg.setName(name);
    bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(primary ? 2.5 : 1.5, primary ? C.gold : C.ivory, primary ? 1 : 0.72));
    bg.on('pointerdown', action);
    this.content.add(bg);
    const t = this.text(x, y, label, primary ? 25 : 19, primary ? CSS.white : INK, primary, 0.5);
    t.setOrigin(0.5, 0.5);
    return bg;
  }

  private help(value: string): void {
    this.text(640, 686, value, 16, MUTED, false, 0.5);
  }

  private render(): void {
    this.content.removeAll(true);
    if (this.view === 'pick') this.renderPick();
    else if (this.view === 'ladder') this.renderLadder();
    else if (this.view === 'continue') this.renderContinue();
    else this.renderEnding();
  }

  private renderPick(): void {
    this.text(64, 24, 'MODO ARCADE', 48, INK, true);
    this.text(68, 86, 'Elige a tu luchador y vence a todos los rivales de Arica', 18, GOLD);
    const spacing = Math.min(340, 1160 / FIGHTER_ROSTER.length);
    const cardW = spacing - 20;
    const palette = FIGHTER_PALETTES[this.paletteIndex];
    FIGHTER_ROSTER.forEach((fighter, i) => {
      const x = 640 + (i - (FIGHTER_ROSTER.length - 1) / 2) * spacing, selected = i === this.pickIndex;
      hardShadow(this, x, 376, cardW, 432, 5).forEach(s => this.content.add(s));
      const card = this.add.rectangle(x, 376, cardW, 432, C.ink, selected ? 0.92 : 0.72)
        .setStrokeStyle(selected ? 4 : 1.5, selected ? C.gold : C.ivory, selected ? 1 : 0.45)
        .setInteractive({ useHandCursor: true });
      card.on('pointerdown', () => { if (this.pickIndex === i) this.confirm(); else { this.pickIndex = i; this.render(); } });
      this.content.add(card);
      this.content.add(this.add.rectangle(x, 164, cardW - 4, 6, selected ? C.primary : C.ivory, selected ? 1 : 0.25));
      const image = this.art(x, 500, fighter.id, 300, cardW - 18);
      if (image) {
        if (selected) image.setTint(palette.tint);
        else image.setAlpha(0.58);
      }
      this.text(x, 508, fighter.name.toUpperCase(), 28, selected ? GOLD : MUTED, true, 0.5);
      this.text(x, 546, fighter.power, 15, selected ? AQUA : MUTED, false, 0.5)
        .setWordWrapWidth(cardW - 18).setAlign('center');
    });
    // Live colour indicator pill with swatch dot
    const swX = 640;
    this.content.add(this.add.circle(swX - 88, 628, 9, palette.swatch).setStrokeStyle(2, C.ivory, 0.9));
    this.text(swX + 8, 616, `Color · ${palette.name}`, 19, GOLD, false, 0.5);
    // Everything the keys do, also by touch: colour, back to the menu (a second tap on a card starts).
    this.button(866, 66, 250, 'Cambiar color ›', () => this.move(0, 1), false, 'arcade-color');
    this.button(1130, 66, 180, '‹ Menú', () => this.back(), false, 'arcade-back');
    this.help('← →  Luchador     ↑ ↓  Color     Enter  Empezar     Esc  Menú');
  }

  private renderLadder(): void {
    const run = this.run!, player = rosterEntry(run.player.characterId);
    this.text(64, 24, 'MODO ARCADE', 48, INK, true);
    this.text(68, 86, `${player.name} · ${fighterPalette(run.player).name}` + (run.continues ? `   ·   Continuaciones: ${run.continues}` : ''), 18, GOLD);
    const art = this.art(245, 646, run.player.characterId, 470);
    if (art) art.setTint(fighterPalette(run.player).tint);
    const startY = 148;
    const rowSpacing = Math.min(88, Math.floor(396 / Math.max(1, this.ladder.length)));
    const rowH = rowSpacing - 8;
    this.ladder.forEach((step, i) => {
      const y = startY + i * rowSpacing, done = i < run.step, current = i === run.step;
      hardShadow(this, 800, y + rowH / 2, 700, rowH, 4).forEach(s => this.content.add(s));
      const row = this.add.rectangle(800, y + rowH / 2, 700, rowH, current ? C.ink : 0x161822, current ? 0.94 : done ? 0.55 : 0.78)
        .setStrokeStyle(current ? 3 : 1.5, current ? C.primary : done ? C.tertiary : C.ivory, current ? 1 : 0.35);
      this.content.add(row);
      if (current) this.content.add(this.add.rectangle(453, y + rowH / 2, 6, rowH - 4, C.primary, 1));
      const rival = rosterEntry(step.opponent.characterId);
      this.text(470, y + 8, done ? '✓' : current ? '▶' : String(i + 1), 26, done ? AQUA : current ? GOLD : MUTED, true);
      this.text(520, y + 4, `vs. ${rival.name.toUpperCase()}` + (step.boss ? '  ·  JEFE FINAL' : ''), 22, current ? GOLD : done ? MUTED : INK, true);
      this.text(520, y + 32, `CPU ${GAME_CONFIG.CPU_DIFFICULTY[step.difficulty].label} · ${GAME_CONFIG.STAGES[step.stageIndex].name} · ${fighterPalette(step.opponent).name}`, 14.5, current ? AQUA : MUTED);
    });
    const step = this.ladder[run.step];
    const footerY = startY + this.ladder.length * rowSpacing;
    this.text(800, footerY + 4, `Combate ${run.step + 1} de ${this.ladder.length}`, 19, GOLD, true, 0.5);
    this.button(800, footerY + 66, 310, step.boss ? '¡JEFE FINAL! ▶' : '¡A PELEAR! ▶', () => this.confirm(), true, 'arcade-fight');
    this.button(1130, 66, 180, '‹ Menú', () => this.back(), false, 'arcade-back');
    this.help('Enter  ¡A pelear!     Esc  Abandonar y volver al menú');
  }

  private renderContinue(): void {
    const run = this.run!, step = this.ladder[run.step];
    this.text(640, 128, 'DERROTA', 90, ACCENT, true, 0.5);
    this.text(640, 250, `${rosterEntry(step.opponent.characterId).name} te ganó en el combate ${run.step + 1} de ${this.ladder.length}.`, 22, INK, false, 0.5);
    this.text(640, 304, '¿Continuar?', 44, GOLD, true, 0.5);
    this.button(504, 424, 248, 'Continuar ▶', () => this.confirm(), true, 'arcade-continue', 56);
    this.button(776, 424, 248, 'Menú principal', () => this.back(), false, 'arcade-quit', 56);
    if (run.continues) this.text(640, 488, `Continuaciones usadas: ${run.continues}`, 18, MUTED, false, 0.5);
    this.help('Enter  Continuar desde este combate     Esc  Menú principal');
  }

  private renderEnding(): void {
    const run = this.run!, fighter = rosterEntry(run.player.characterId);
    const art = this.art(330, 668, fighter.id, 580);
    if (art) art.setTint(fighterPalette(run.player).tint);
    hardShadow(this, 900, 355, 620, 460, 6).forEach(s => this.content.add(s));
    this.content.add(this.add.rectangle(900, 355, 620, 460, C.ink, 0.86).setStrokeStyle(2, C.gold, 0.8));
    this.content.add(this.add.rectangle(900, 128, 616, 6, C.primary, 1));
    this.text(624, 146, '¡CAMPEÓN!', 58, GOLD, true);
    this.text(626, 218, fighter.name.toUpperCase(), 32, ACCENT, true);
    this.text(626, 272, fighter.ending, 21, INK).setWordWrapWidth(556);
    this.text(626, 534, run.continues ? `Completado con ${run.continues} continuación${run.continues === 1 ? '' : 'es'}.` : 'Completado sin continuar. ¡Impecable!', 17, AQUA);
    this.button(1080, 620, 248, 'Ver créditos ▶', () => this.confirm(), true, 'arcade-credits');
    this.help('Enter  Ver créditos');
  }
}
