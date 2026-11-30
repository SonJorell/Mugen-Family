// ============================================================
// ModeSelectScene — «Elegir modo»: classic or «Caída Libre», then local or network and how many
// players (FUN-11)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { drawArcadeBackdrop } from '../ui/PanelChrome';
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
}

const MODES: { kind: ModeKind; title: string; lines: string[]; color: number }[] = [
  { kind: 'classic', title: 'COMBATE CLÁSICO', lines: ['1 contra 1', 'Barra de vida, al mejor de 3 rounds', 'Súper con la energía llena'], color: C.primary },
  { kind: 'caidaLibre', title: 'CAÍDA LIBRE', lines: ['Plataformas sobre Arica', 'Daño en %, saca a tus rivales', 'De 2 a 6 luchadores, vidas'], color: C.tertiary },
];

type Row = { label: () => string; change?: (dir: number) => void; activate?: () => void; name: string };

/**
 * Two steps on one screen: big cards for the two modes, then a short setup (local or on the
 * network, and how many players). Keys, gamepad-free touch and mouse all work; Enter on the setup
 * starts with the highlighted «Continuar».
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
    drawArcadeBackdrop(this, 0.8);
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
    key('ESC', () => this.back());
    this.render();
  }

  private get touch(): boolean { return this.game.device.input.touch || navigator.maxTouchPoints > 0; }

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

  /** Goes on with the chosen setup: the selection of the mode, or the network lobby. */
  private go(): void {
    const s = this.setup, data = { ...this.returnData, setup: { ...s } };
    if (s.where === 'lan') { this.scene.start('LobbyScene', data); return; }
    if (s.kind === 'classic') {
      this.scene.start('SelectionScene', { ...data, mode: s.humans === 2 ? 'versus' : 'cpu', selectionPhase: 'fighters' });
    } else {
      this.scene.start('CaidaSelectScene', data);
    }
  }

  private buildRows(): Row[] {
    const s = this.setup;
    const rows: Row[] = [{
      name: 'mode-where', label: () => `Dónde: ${s.where === 'local' ? 'Local (este equipo)' : 'En red (misma Wi-Fi)'}`,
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

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };
    add(this.add.text(96, 30, this.step === 'mode' ? 'ELIGE EL MODO' : MODES[this.modeIndex].title, { fontFamily: FONT_IMPACT, fontSize: '54px', color: '#fff7ec' }));
    add(this.add.text(100, 100, this.step === 'mode' ? 'Toca una tarjeta o usa ← → y Enter' : 'Dónde se juega y cuántos juegan', {
      fontFamily: FONT_UI, fontSize: '19px', color: '#7fd4ff',
    }));
    if (this.step === 'mode') {
      MODES.forEach((mode, i) => {
        const x = W / 2 + (i === 0 ? -280 : 280), y = 390, on = i === this.modeIndex;
        const card = add(this.add.rectangle(x, y, 500, 380, C.ink, on ? 0.85 : 0.55).setStrokeStyle(on ? 6 : 2, mode.color, on ? 1 : 0.6)
          .setName(`mode-card-${mode.kind}`).setInteractive({ useHandCursor: true }));
        card.on('pointerdown', () => { this.modeIndex = i; this.confirm(); });
        card.on('pointerover', () => { if (this.modeIndex !== i) { this.modeIndex = i; this.render(); } });
        add(this.add.text(x, y - 120, mode.title, { fontFamily: FONT_IMPACT, fontSize: '44px', color: on ? CSS.ivory : '#c9c3bd' }).setOrigin(0.5));
        add(this.add.rectangle(x, y - 78, 120, 6, mode.color, on ? 1 : 0.5));
        mode.lines.forEach((line, l) => add(this.add.text(x, y - 30 + l * 44, line, {
          fontFamily: FONT_UI, fontSize: '24px', fontStyle: 'bold', color: on ? CSS.ivory : '#a9b3bb',
        }).setOrigin(0.5)));
        if (on) add(this.add.text(x, y + 150, 'Enter · Elegir', { fontFamily: FONT_UI, fontSize: '18px', color: '#ffb02e' }).setOrigin(0.5));
      });
      const back = add(this.add.rectangle(96, 655, 200, this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 52, 0x1f6fd6, 0.7).setOrigin(0, 0.5)
        .setName('mode-menu').setInteractive({ useHandCursor: true }));
      back.on('pointerdown', () => this.back());
      add(this.add.text(196, 655, 'Menú', { fontFamily: FONT_IMPACT, fontSize: '26px', color: '#fff7ec' }).setOrigin(0.5));
      const tut = add(this.add.rectangle(W - 96, 655, 260, this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 52, 0x1a4ca0, 0.85).setOrigin(1, 0.5)
        .setStrokeStyle(2, 0xffb02e, 0.9).setName('mode-tutorial').setInteractive({ useHandCursor: true }));
      tut.on('pointerdown', () => this.openTutorial());
      add(this.add.text(W - 226, 655, '¿Cómo jugar? (H)', { fontFamily: FONT_IMPACT, fontSize: '24px', color: '#fff7ec' }).setOrigin(0.5));
      return;
    }
    this.rows = this.buildRows();
    this.rowIndex = Math.min(this.rowIndex, this.rows.length - 1);
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 60, pitch = h + 12;
    this.rows.forEach((row, i) => {
      const y = 200 + i * pitch, on = i === this.rowIndex, button = !row.change;
      const primary = row.name === 'mode-continue';
      const bg = add(this.add.rectangle(W / 2, y, button ? 420 : 760, h, primary ? C.primary : 0x1f6fd6, on ? 0.95 : 0.45)
        .setStrokeStyle(on ? 3 : 1, on ? 0xffb02e : 0x7fd4ff, 0.9).setName(row.name).setInteractive({ useHandCursor: true }));
      bg.on('pointerdown', (p: Phaser.Input.Pointer) => {
        this.rowIndex = i;
        if (row.activate) row.activate(); else row.change?.(p.x < W / 2 - 200 ? -1 : 1);
        this.render();
      });
      add(this.add.text(W / 2, y, (row.change ? '‹  ' : '') + row.label() + (row.change ? '  ›' : ''), {
        fontFamily: button ? FONT_IMPACT : FONT_UI, fontSize: button ? '28px' : '24px', fontStyle: button ? 'normal' : 'bold',
        color: on ? '#ffffff' : '#d3dce2',
      }).setOrigin(0.5));
    });
    if (this.setup.where === 'lan') {
      add(this.add.text(W / 2, 200 + this.rows.length * pitch + 10, 'En red: crea una sala y comparte el código de 4 letras (funciona directo en itch.io y en tu Wi-Fi).', {
        fontFamily: FONT_UI, fontSize: '17px', color: '#ffb02e', align: 'center', wordWrap: { width: 900 },
      }).setOrigin(0.5, 0));
    }
    if (!this.touch) add(this.add.text(96, 690, '↑ ↓  Elegir     ← →  Cambiar     Enter  Aceptar     Esc  Volver', { fontFamily: FONT_UI, fontSize: '16px', color: '#d3dce2' }));
  }
}
