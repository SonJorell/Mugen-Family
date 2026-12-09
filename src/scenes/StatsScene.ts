// ============================================================
// StatsScene — Saved results, reachable from the main menu
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { isTouchDevice } from '../ui/TouchControls';
import { FIGHTER_ROSTER, rosterEntry } from '../config/roster';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { PlayerStats, loadStats, resetStats } from '../systems/Stats';
import { FONT_UI, FONT_IMPACT } from '../ui/fonts';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { C, CSS } from '../ui/theme';

const INK = CSS.ivory, AQUA = CSS.tertiary, GOLD = CSS.gold, MUTED = '#d8d2cc', RED = '#ff7b7b';

const pct = (part: number, total: number) => total ? `${Math.round(part / total * 100)} %` : '—';
/** «1 victoria», «3 victorias». */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export class StatsScene extends Phaser.Scene {
  stats!: PlayerStats;
  /** «Borrar» needs a second press to confirm. */
  confirmingReset = false;
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'StatsScene' }); }

  init(data: Record<string, unknown>): void {
    this.returnData = { ...(data ?? {}) };
    delete this.returnData.selectionPhase;
    this.confirmingReset = false;
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.8);
    // Cohesive Arica dark glass column frames (outside content container so stats queries stay clean).
    hardShadow(this, 362, 362, 556, 448, 5);
    this.add.rectangle(362, 362, 556, 448, C.ink, 0.8).setStrokeStyle(1.5, C.gold, 0.45);
    this.add.rectangle(362, 141, 552, 5, C.primary, 0.95);
    hardShadow(this, 934, 362, 556, 448, 5);
    this.add.rectangle(934, 362, 556, 448, C.ink, 0.8).setStrokeStyle(1.5, C.gold, 0.45);
    this.add.rectangle(934, 141, 552, 5, C.tertiary, 0.95);
    this.add.text(64, 28, 'ESTADÍSTICAS', { fontFamily: FONT_IMPACT, fontSize: '52px', color: INK, stroke: CSS.ink, strokeThickness: 6 });
    this.add.text(68, 92, 'Tus marcas se guardan automáticamente en este navegador.', { fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: GOLD });
    this.content = this.add.container(0, 0);
    this.input.keyboard!.on('keydown-ESC', () => {
      if (this.confirmingReset) { this.confirmingReset = false; this.render(); } else this.back();
    });
    this.input.keyboard!.on('keydown-ENTER', () => this.back());
    this.input.keyboard!.on('keydown-BACKSPACE', () => this.reset());
    this.input.keyboard!.on('keydown-DELETE', () => this.reset());
    this.render();
  }

  reset(): void {
    if (!this.confirmingReset) { this.confirmingReset = true; this.render(); return; }
    resetStats();
    this.confirmingReset = false;
    this.render();
  }

  private back(): void { this.scene.start('MenuScene', this.returnData); }

  private text(x: number, y: number, value: string, size = 20, color: string = INK, bold = false) {
    const t = this.add.text(x, y, value, { fontFamily: FONT_UI, fontSize: size + 'px', color, fontStyle: bold ? 'bold' : 'normal' });
    this.content.add(t);
    return t;
  }

  private button(x: number, y: number, width: number, label: string, color: number, action: () => void) {
    const height = isTouchDevice(this.game) ? GAME_CONFIG.TOUCH.MIN_TARGET : 44;
    hardShadow(this, x + width / 2, y, width, height, 4).forEach(s => this.content.add(s));
    const primary = color === C.primary;
    const bg = this.add.rectangle(x, y, width, height, color, 0.95).setOrigin(0, 0.5)
      .setStrokeStyle(primary ? 2.5 : 1.5, primary ? C.gold : C.ivory, primary ? 1 : 0.7)
      .setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(primary ? 2.5 : 1.5, primary ? C.gold : C.ivory, primary ? 1 : 0.7));
    bg.on('pointerdown', action);
    const txt = this.add.text(x + width / 2, y, label, {
      fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '22px' : '17px', fontStyle: primary ? 'normal' : 'bold', color: INK,
    }).setOrigin(0.5);
    this.content.add([bg, txt]);
  }

  private render(): void {
    this.content.removeAll(true);
    this.stats = loadStats();
    const s = this.stats, cpu = s.vsCpu, total = cpu.wins + cpu.losses + cpu.draws;
    const leftX = 96, rightX = 668, rowStep = Math.min(26, Math.floor(156 / Math.max(1, FIGHTER_ROSTER.length)));

    // Left column: vs CPU + Two-Player + Network
    this.text(leftX, 148, 'CONTRA LA CPU', 15, GOLD, true);
    this.text(leftX, 172, `${count(total, 'combate', 'combates')} · ${count(cpu.wins, 'victoria', 'victorias')} · ${count(cpu.losses, 'derrota', 'derrotas')} · ${count(cpu.draws, 'empate', 'empates')}`, 19)
      .setWordWrapWidth(540);
    this.text(leftX, 204, `Victorias: ${pct(cpu.wins, total)}`, 17, AQUA);
    FIGHTER_ROSTER.forEach((fighter, i) => {
      const r = s.byFighter[fighter.id] ?? { wins: 0, losses: 0, draws: 0 };
      const n = r.wins + r.losses + r.draws;
      this.text(leftX + 16, 236 + i * rowStep, `${fighter.name}: ${r.wins} V · ${r.losses} D · ${r.draws} E (${pct(r.wins, n)})`, 17, MUTED);
    });

    const versusY = 236 + FIGHTER_ROSTER.length * rowStep + 10;
    this.text(leftX, versusY, 'DOS JUGADORES', 15, GOLD, true);
    this.text(leftX, versusY + 22, `${count(s.versus.played, 'combate', 'combates')} · J1 ganó ${s.versus.p1} · J2 ganó ${s.versus.p2}`, 17.5);

    const netY = versusY + 56;
    this.text(leftX, netY, 'EN RED (LAN / P2P)', 15, GOLD, true);
    this.text(leftX, netY + 22, `${count(s.net.played, 'partida', 'partidas')} · ${count(s.net.wins, 'victoria', 'victorias')} (${pct(s.net.wins, s.net.played)})`, 17.5, s.net.played ? INK : MUTED)
      .setName('stats-net');

    const assistY = netY + 56;
    this.text(leftX, assistY, 'REFUERZOS (CLÁSICO)', 15, GOLD, true);
    const a = s.assists;
    const anyA = a.called + a.clashes + a.bursts > 0;
    this.text(leftX, assistY + 22, `Invocados: ${a.called} · Choques: ${a.clashes} · Rompe-combo: ${a.bursts}`, 16.5, anyA ? AQUA : MUTED)
      .setName('stats-assists');

    // Right column: Best Combo + Arcade Mode + Caída Libre
    this.text(rightX, 148, 'MEJOR COMBO', 15, GOLD, true);
    this.text(rightX, 172, s.bestCombo
      ? `${s.bestCombo.hits} golpes · ${s.bestCombo.damage} de daño · con ${rosterEntry(s.bestCombo.fighter).name}`
      : 'Todavía no hay combos. Prueba J y luego K de cerca.', 19)
      .setWordWrapWidth(540).setName('stats-combo');

    this.text(rightX, 236, 'MODO ARCADE', 15, GOLD, true);
    FIGHTER_ROSTER.forEach((fighter, i) => {
      const a = s.arcade[fighter.id];
      this.text(rightX + 16, 262 + i * rowStep, a
        ? `${fighter.name}: completado ${count(a.clears, 'vez', 'veces')} · mejor: ${a.fewestContinues ? count(a.fewestContinues, 'continuación', 'continuaciones') : 'sin continuar'}`
        : `${fighter.name}: sin completar`, 17, a ? INK : MUTED).setName(`stats-arcade-${fighter.id}`);
    });

    const caidaY = 262 + FIGHTER_ROSTER.length * rowStep + 22;
    this.text(rightX, caidaY, 'CAÍDA LIBRE', 15, GOLD, true);
    this.text(rightX, caidaY + 24, `${count(s.caidaLibre.played, 'partida', 'partidas')} · ${count(s.caidaLibre.wins, 'victoria', 'victorias')} (${pct(s.caidaLibre.wins, s.caidaLibre.played)})`, 18, s.caidaLibre.played ? INK : MUTED)
      .setName('stats-caida');
    this.text(rightX, caidaY + 50, `K.O.s: ${s.caidaLibre.kos} · Completos rotos: ${s.caidaLibre.completos}`, 17, AQUA)
      .setName('stats-caida-extra');

    // Clickable actions clear of both columns and the help footer.
    this.button(leftX, 616, 180, '‹  Volver', C.primary, () => this.back());
    this.button(leftX + 196, 616, this.confirmingReset ? 290 : 236,
      this.confirmingReset ? 'Confirmar borrado' : 'Borrar estadísticas',
      this.confirmingReset ? C.secondary : C.ink, () => this.reset());

    this.text(leftX, 676, this.confirmingReset
      ? 'Pulsa Supr otra vez para borrar todas las estadísticas · Esc cancela'
      : 'Enter o Esc  Volver     Supr  Borrar estadísticas', 16, this.confirmingReset ? RED : MUTED, this.confirmingReset).setName('stats-help');
  }
}
