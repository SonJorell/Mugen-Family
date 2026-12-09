// ============================================================
// ModeSelectScene — «Elegir modo»: Arica 3D arcade cards with 1-click quick-play
// shortcuts (vs CPU, 2P, Práctica, 2 Equipos, En red) + full custom setup step.
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { isTouchDevice } from '../ui/TouchControls';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

export type ModeKind = 'classic' | 'caidaLibre';
export type Where = 'local' | 'lan';

/** What the setup step chose; passed on to the selection screen of the mode, or to the lobby. */
export interface PlaySetup {
  kind: ModeKind;
  where: Where;
  /** Classic: 1 (against the CPU) or 2 players. «Caída Libre»: people among the fighters (1–6). */
  humans: number;
  /** «Caída Libre»: fighters in total (2–6). */
  fighters: number;
  /** Optional 2-Team toggle carried into Caída Libre / Lobby. */
  teams?: boolean;
}

const MODES: { kind: ModeKind; badge: string; title: string; lines: string[]; color: number; accentCss: string }[] = [
  {
    kind: 'classic',
    badge: '1 CONTRA 1 · ARICA',
    title: 'COMBATE CLÁSICO',
    lines: ['Barras de vida al mejor de 3 rounds', 'Combos, Guardia Justa y Súper cinemático', 'CPU, 2 Jugadores, Práctica o En red'],
    color: C.primary,
    accentCss: CSS.primary,
  },
  {
    kind: 'caidaLibre',
    badge: 'PLATAFORMAS · 2 A 6',
    title: 'CAÍDA LIBRE',
    lines: ['Sube el % y saca a tus rivales del mapa', `${GAME_CONFIG.PLATFORM.MAPS.length} arenas con El Completo y objetos`, 'Todos vs Todos, 2 Equipos o En red'],
    color: C.tertiary,
    accentCss: CSS.tertiary,
  },
];

type Row = { label: () => string; change?: (dir: number) => void; activate?: () => void; name: string };

/**
 * Two modes in crisp Arica arcade cards: players can jump straight in with 1-click quick chips
 * (vs CPU, 2P, Práctica, Local, 2 Equipos, En red) OR tap/Enter a card to customize Local/Red
 * and fighter counts in the setup step.
 */
export class ModeSelectScene extends Phaser.Scene {
  step: 'mode' | 'setup' = 'mode';
  modeIndex = 0;
  setup: PlaySetup = { kind: 'classic', where: 'local', humans: 1, fighters: 2 };
  private returnData: Record<string, unknown> = {};
  private rows: Row[] = [];
  rowIndex = 0;
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'ModeSelectScene' }); }

  init(data: Record<string, unknown>): void {
    this.returnData = { ...(data ?? {}) };
    this.step = 'mode';
    this.modeIndex = data?.lastMode === 'caidaLibre' ? 1 : 0;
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
    key('H', () => { if (this.step === 'mode') this.openTutorial(); });
    key('T', () => { if (this.step === 'mode') this.openTournament(); });
    key('ESC', () => this.back());
    this.render();
  }

  private get touch(): boolean { return isTouchDevice(this.game); }

  private move(dx: number, dy: number): void {
    playUiSound(this, 'menu-move', 0.4);
    if (this.step === 'mode') { if (dx) this.modeIndex = (this.modeIndex + dx + MODES.length) % MODES.length; this.render(); return; }
    if (dy) this.rowIndex = (this.rowIndex + dy + this.rows.length) % this.rows.length;
    else this.rows[this.rowIndex].change?.(dx);
    this.render();
  }

  confirm(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    if (this.step === 'mode') {
      const kind = MODES[this.modeIndex].kind;
      this.setup = kind === 'classic' ? { kind, where: 'local', humans: 1, fighters: 2 } : { kind, where: 'local', humans: 1, fighters: 4 };
      this.step = 'setup';
      this.render();
      // «Continuar» is highlighted, so Enter twice from the cards goes straight to the selection.
      this.rowIndex = this.rows.length - 1;
      this.render();
      return;
    }
    const row = this.rows[this.rowIndex];
    if (row.activate) row.activate(); else row.change?.(1);
    this.render();
  }

  back(): void {
    if (this.step === 'setup') { this.step = 'mode'; this.render(); return; }
    this.scene.start('MenuScene', this.returnData);
  }

  openTutorial(): void {
    playUiSound(this, 'menu-whoosh', 0.45);
    this.scene.start('TutorialScene', this.returnData);
  }

  openTournament(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('TournamentScene', { ...this.returnData, fromModeSelect: true });
  }

  /** One-click shortcut from the mode cards: skips the extra setup step cleanly. */
  quickStart(kind: ModeKind, preset: 'cpu' | 'versus' | 'training' | 'local' | 'teams' | 'lan'): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    if (preset === 'lan') {
      const setup: PlaySetup = kind === 'classic'
        ? { kind: 'classic', where: 'lan', humans: 2, fighters: 2 }
        : { kind: 'caidaLibre', where: 'lan', humans: 2, fighters: 4 };
      this.scene.start('LobbyScene', { ...this.returnData, setup });
      return;
    }
    if (kind === 'classic') {
      const mode = preset === 'versus' ? 'versus' : preset === 'training' ? 'training' : 'cpu';
      const setup: PlaySetup = { kind: 'classic', where: 'local', humans: mode === 'versus' ? 2 : 1, fighters: 2 };
      this.scene.start('SelectionScene', { ...this.returnData, setup, mode, selectionPhase: 'fighters' });
      return;
    }
    const setup: PlaySetup = { kind: 'caidaLibre', where: 'local', humans: 1, fighters: 4 };
    this.scene.start('CaidaSelectScene', { ...this.returnData, fromModeSelect: true, setup, ...(preset === 'teams' ? { teams: true } : {}) });
  }

  /** Goes on with the chosen setup: the selection of the mode, or the network lobby. */
  private go(): void {
    const s = this.setup, data = { ...this.returnData, setup: { ...s } };
    if (s.where === 'lan') { this.scene.start('LobbyScene', data); return; }
    if (s.kind === 'classic') {
      this.scene.start('SelectionScene', { ...data, mode: s.humans === 2 ? 'versus' : 'cpu', selectionPhase: 'fighters' });
    } else {
      this.scene.start('CaidaSelectScene', { ...data, fromModeSelect: true });
    }
  }

  private buildRows(): Row[] {
    const s = this.setup;
    const rows: Row[] = [{
      name: 'mode-where', label: () => `Dónde: ${s.where === 'local' ? 'Local (este equipo)' : 'En red (Wi-Fi o itch.io)'}`,
      change: () => { s.where = s.where === 'local' ? 'lan' : 'local'; },
    }];
    if (s.kind === 'classic') {
      rows.push({
        name: 'mode-humans', label: () => `Jugadores: ${s.humans === 1 ? '1 contra la CPU' : '2 jugadores'}`,
        change: () => { s.humans = s.humans === 1 ? 2 : 1; },
      });
    } else {
      const max = GAME_CONFIG.PLATFORM.MAX_FIGHTERS;
      rows.push({
        name: 'mode-fighters', label: () => `Luchadores: ${s.fighters}`,
        change: dir => { s.fighters = Phaser.Math.Wrap(s.fighters - 2 + dir, 0, max - 1) + 2; s.humans = Math.min(s.humans, s.fighters); },
      }, {
        name: 'mode-humans', label: () => `Personas: ${s.humans} · CPU: ${s.fighters - s.humans}`,
        change: dir => { s.humans = Phaser.Math.Wrap(s.humans - 1 + dir, 0, s.fighters) + 1; },
      });
    }
    rows.push({ name: 'mode-back', label: () => 'Volver', activate: () => this.back() });
    rows.push({ name: 'mode-continue', label: () => 'Continuar ›', activate: () => this.go() });
    return rows;
  }

  private quickChip(x: number, y: number, w: number, h: number, label: string, accent: number, name: string, action: () => void): void {
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    hardShadow(this, x, y, w, h, 4).forEach(add);
    const bg = add(this.add.rectangle(x, y, w, h, C.ink, 0.88)
      .setStrokeStyle(2, accent, 0.85).setName(name).setInteractive({ useHandCursor: true }));
    const bar = add(this.add.rectangle(x, y - h / 2 + 2.5, w - 4, 4, accent, 0.95));
    const txt = add(this.add.text(x, y + 2, label, {
      fontFamily: FONT_UI, fontSize: this.touch ? '17px' : '16px', fontStyle: 'bold', color: CSS.ivory,
    }).setOrigin(0.5));
    bg.on('pointerover', () => { bg.setFillStyle(accent, 0.95).setStrokeStyle(2.5, C.gold, 1); txt.setColor(accent === C.tertiary ? CSS.ink : CSS.white); bar.setAlpha(0); });
    bg.on('pointerout', () => { bg.setFillStyle(C.ink, 0.88).setStrokeStyle(2, accent, 0.85); txt.setColor(CSS.ivory); bar.setAlpha(0.95); });
    bg.on('pointerdown', action);
  }

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    add(this.add.text(64, 28, this.step === 'mode' ? 'ELIGE EL MODO' : MODES[this.modeIndex].title, {
      fontFamily: FONT_IMPACT, fontSize: '52px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
    }));
    add(this.add.text(68, 92, this.step === 'mode'
      ? 'Acceso directo en 1 clic abajo de cada modo, o toca una tarjeta para configurar'
      : 'Elige dónde juegan y cuántas personas participan', {
      fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: CSS.gold,
    }));

    if (this.step === 'mode') {
      const cardW = 534, cardH = this.touch ? 276 : 298, cardY = this.touch ? 290 : 306;
      MODES.forEach((mode, i) => {
        const x = W / 2 + (i === 0 ? -290 : 290), on = i === this.modeIndex;
        hardShadow(this, x, cardY, cardW, cardH, 6).forEach(add);
        const card = add(this.add.rectangle(x, cardY, cardW, cardH, C.ink, on ? 0.9 : 0.72)
          .setStrokeStyle(on ? 4 : 2, on ? mode.color : C.ivory, on ? 1 : 0.45)
          .setName(`mode-card-${mode.kind}`).setInteractive({ useHandCursor: true }));
        card.on('pointerdown', () => { this.modeIndex = i; this.confirm(); });
        card.on('pointerover', () => { if (this.modeIndex !== i) { this.modeIndex = i; this.render(); } });

        // Top electric accent strip + category badge
        add(this.add.rectangle(x, cardY - cardH / 2 + 5, cardW - 4, 8, mode.color, on ? 1 : 0.6));
        add(this.add.text(x, cardY - cardH / 2 + 34, mode.badge, {
          fontFamily: FONT_UI, fontSize: '14px', fontStyle: 'bold', color: mode.accentCss,
        }).setOrigin(0.5));
        add(this.add.text(x, cardY - cardH / 2 + 76, mode.title, {
          fontFamily: FONT_IMPACT, fontSize: '42px', color: on ? CSS.ivory : '#d2ccc6', stroke: CSS.ink, strokeThickness: 5,
        }).setOrigin(0.5));
        add(this.add.rectangle(x, cardY - cardH / 2 + 110, 140, 4, C.gold, on ? 0.95 : 0.45));

        mode.lines.forEach((line, l) => {
          const ly = cardY - cardH / 2 + 148 + l * 38;
          add(this.add.circle(x - cardW / 2 + 42, ly, 4.5, mode.color, on ? 1 : 0.65));
          add(this.add.text(x - cardW / 2 + 58, ly, line, {
            fontFamily: FONT_UI, fontSize: '19px', fontStyle: 'bold', color: on ? CSS.ivory : '#b4bdc5',
          }).setOrigin(0, 0.5));
        });

        add(this.add.text(x, cardY + cardH / 2 - 22, on ? 'Enter · Personalizar modo  ›' : 'Toca para configurar', {
          fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold', color: on ? CSS.gold : '#8c97a2',
        }).setOrigin(0.5));
      });

      // 1-click Quick-Play chips right beneath each card (always >= TOUCH.MIN_TARGET on touch).
      const chipH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 52;
      const chipY = this.touch ? 506 : 518;
      add(this.add.text(W / 2 - 290, chipY - chipH / 2 - 16, 'ENTRAR DIRECTO · CLÁSICO', {
        fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: '#ffad85',
      }).setOrigin(0.5));
      const classicChips: [string, 'cpu' | 'versus' | 'training' | 'lan', string][] = [
        ['vs CPU', 'cpu', 'mode-quick-cpu'],
        ['2 Jugadores', 'versus', 'mode-quick-versus'],
        ['Práctica', 'training', 'mode-quick-training'],
        ['En red', 'lan', 'mode-quick-classic-lan'],
      ];
      const cw = 126, cGap = 10, cLeft = W / 2 - 290 - (cw * 4 + cGap * 3) / 2 + cw / 2;
      classicChips.forEach(([label, preset, name], idx) => {
        this.quickChip(cLeft + idx * (cw + cGap), chipY, cw, chipH, label, C.primary, name, () => this.quickStart('classic', preset));
      });

      add(this.add.text(W / 2 + 290, chipY - chipH / 2 - 16, 'ENTRAR DIRECTO · CAÍDA LIBRE', {
        fontFamily: FONT_UI, fontSize: '12px', fontStyle: 'bold', color: '#7fefff',
      }).setOrigin(0.5));
      const caidaChips: [string, 'local' | 'teams' | 'lan', string][] = [
        ['Local (4)', 'local', 'mode-quick-caida-local'],
        ['2 Equipos', 'teams', 'mode-quick-caida-teams'],
        ['En red', 'lan', 'mode-quick-caida-lan'],
      ];
      const qw = 170, qGap = 12, qLeft = W / 2 + 290 - (qw * 3 + qGap * 2) / 2 + qw / 2;
      caidaChips.forEach(([label, preset, name], idx) => {
        this.quickChip(qLeft + idx * (qw + qGap), chipY, qw, chipH, label, C.tertiary, name, () => this.quickStart('caidaLibre', preset));
      });

      // Bottom navigation row
      const navH = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 50, navY = this.touch ? 626 : 620;
      hardShadow(this, 164, navY, 200, navH, 4).forEach(add);
      const back = add(this.add.rectangle(164, navY, 200, navH, C.ink, 0.86)
        .setStrokeStyle(2, C.ivory, 0.75).setName('mode-menu').setInteractive({ useHandCursor: true }));
      back.on('pointerover', () => back.setStrokeStyle(2.5, C.gold, 1));
      back.on('pointerout', () => back.setStrokeStyle(2, C.ivory, 0.75));
      back.on('pointerdown', () => this.back());
      add(this.add.text(164, navY, '‹  Menú', { fontFamily: FONT_IMPACT, fontSize: '24px', color: CSS.ivory }).setOrigin(0.5));

      hardShadow(this, W / 2, navY, 290, navH, 4).forEach(add);
      const tourney = add(this.add.rectangle(W / 2, navY, 290, navH, C.primary, 0.96)
        .setStrokeStyle(2.5, C.gold, 1).setName('mode-tournament').setInteractive({ useHandCursor: true }));
      tourney.on('pointerover', () => tourney.setStrokeStyle(3.5, C.ivory, 1));
      tourney.on('pointerout', () => tourney.setStrokeStyle(2.5, C.gold, 1));
      tourney.on('pointerdown', () => this.openTournament());
      add(this.add.text(W / 2, navY, '🏆  Torneo local (T)', { fontFamily: FONT_IMPACT, fontSize: '25px', color: CSS.white }).setOrigin(0.5));

      hardShadow(this, W - 194, navY, 260, navH, 4).forEach(add);
      const tut = add(this.add.rectangle(W - 194, navY, 260, navH, C.ink, 0.9)
        .setStrokeStyle(2, C.gold, 0.95).setName('mode-tutorial').setInteractive({ useHandCursor: true }));
      tut.on('pointerover', () => tut.setFillStyle(C.gold, 0.22));
      tut.on('pointerout', () => tut.setFillStyle(C.ink, 0.9));
      tut.on('pointerdown', () => this.openTutorial());
      add(this.add.text(W - 194, navY, '¿Cómo jugar? (H)', { fontFamily: FONT_IMPACT, fontSize: '23px', color: CSS.gold }).setOrigin(0.5));

      if (!this.touch) {
        add(this.add.text(W / 2, 696, '← →  Elegir modo     Enter  Personalizar     T  Torneo     H  ¿Cómo jugar?     Esc  Menú', {
          fontFamily: FONT_UI, fontSize: '15px', color: '#d8d2cc',
        }).setOrigin(0.5));
      }
      return;
    }

    // ── Custom setup step (Local / En red, fighter & human counts) ──
    this.rows = this.buildRows();
    this.rowIndex = Math.min(this.rowIndex, this.rows.length - 1);
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 58, pitch = h + 14;
    const panelH = this.rows.length * pitch + 46;
    const panelY = 170 + panelH / 2;
    hardShadow(this, W / 2, panelY, 840, panelH, 6).forEach(add);
    add(this.add.rectangle(W / 2, panelY, 840, panelH, C.ink, 0.76).setStrokeStyle(2, C.ivory, 0.3));

    this.rows.forEach((row, i) => {
      const y = 206 + i * pitch, on = i === this.rowIndex, button = !row.change;
      const primary = row.name === 'mode-continue';
      const rw = button ? 420 : 760;
      hardShadow(this, W / 2, y, rw, h, 4).forEach(add);
      const fill = primary ? C.primary : on ? C.ivory : C.ink;
      const alpha = primary ? 1 : on ? 0.92 : 0.82;
      const bg = add(this.add.rectangle(W / 2, y, rw, h, fill, alpha)
        .setStrokeStyle(on ? 3 : 1.5, on ? (primary ? C.gold : C.primary) : C.ivory, on ? 1 : 0.45)
        .setName(row.name).setInteractive({ useHandCursor: true }));
      bg.on('pointerdown', (p: Phaser.Input.Pointer) => {
        this.rowIndex = i;
        if (row.activate) row.activate(); else row.change?.(p.x < W / 2 - 200 ? -1 : 1);
        this.render();
      });
      const textColor = primary ? CSS.white : on ? CSS.ink : CSS.ivory;
      add(this.add.text(W / 2, y, (row.change ? '‹   ' : '') + row.label() + (row.change ? '   ›' : ''), {
        fontFamily: button ? FONT_IMPACT : FONT_UI, fontSize: button ? '28px' : '23px', fontStyle: button ? 'normal' : 'bold',
        color: textColor,
      }).setOrigin(0.5));
    });
    if (this.setup.where === 'lan') {
      add(this.add.text(W / 2, panelY + panelH / 2 + 16, 'En red: crea una sala y comparte el código de 4 letras (funciona directo en itch.io y en tu Wi-Fi).', {
        fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.gold, align: 'center', wordWrap: { width: 900 },
      }).setOrigin(0.5, 0));
    }
    if (!this.touch) {
      add(this.add.text(W / 2, 696, '↑ ↓  Elegir     ← →  Cambiar     Enter  Aceptar     Esc  Volver', {
        fontFamily: FONT_UI, fontSize: '15px', color: '#d8d2cc',
      }).setOrigin(0.5));
    }
  }
}
