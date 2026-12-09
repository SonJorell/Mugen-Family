// ============================================================
// ControlsScene — Remap each player's keys (Configuración → Controles)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { isTouchDevice } from '../ui/TouchControls';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import {
  ACTION_LABELS, BindingSet, PlayerSlot, REMAPPABLE, assignKey, keyLabel, keyNameFromCode, loadBindings, resetBindings, saveBindings,
} from '../input/Bindings';
import { FONT_UI, FONT_IMPACT } from '../ui/fonts';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { C, CSS } from '../ui/theme';

const INK = CSS.ivory, AQUA = CSS.tertiary, GOLD = CSS.gold, RED = '#ff7b7b', MUTED = '#d8d2cc';

/** One row per remappable action, then «Restaurar valores» and «Volver». */
export class ControlsScene extends Phaser.Scene {
  slot: PlayerSlot = 'p1';
  selectedIndex = 0;
  /** True while waiting for the key to assign to the selected action. */
  listening = false;
  message = '';
  bindings!: BindingSet;
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'ControlsScene' }); }

  init(data: Record<string, unknown>): void {
    this.returnData = { ...(data ?? {}) };
    this.slot = 'p1'; this.selectedIndex = 0; this.listening = false; this.message = '';
    this.bindings = loadBindings();
  }

  private get rowCount(): number { return REMAPPABLE.length + 2; }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.82);
    this.add.text(64, 28, 'CONTROLES', { fontFamily: FONT_IMPACT, fontSize: '52px', color: INK, stroke: CSS.ink, strokeThickness: 6 });
    this.add.text(68, 92, 'Reasigna las teclas de J1 y J2 · Los cambios se guardan al instante', {
      fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: GOLD,
    });
    this.content = this.add.container(0, 0);

    // A single listener so a key being assigned is never also read as navigation.
    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => {
      event.preventDefault();
      if (event.repeat) return;
      if (this.listening) { this.capture(event); return; }
      const name = keyNameFromCode(event.keyCode, Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>);
      if (name === 'UP' || name === 'W') this.navigate(-1);
      else if (name === 'DOWN' || name === 'S') this.navigate(1);
      else if (name === 'LEFT' || name === 'RIGHT' || name === 'A' || name === 'D' || name === 'TAB') this.switchSlot();
      else if (name === 'ENTER' || name === 'SPACE') this.activate();
      else if (name === 'ESC') this.back();
    });
    this.render();
  }

  // ── Actions ──────────────────────────────────────────────

  private navigate(delta: number): void {
    this.selectedIndex = (this.selectedIndex + delta + this.rowCount) % this.rowCount;
    this.message = '';
    this.render();
  }

  switchSlot(): void {
    this.slot = this.slot === 'p1' ? 'p2' : 'p1';
    this.message = '';
    this.render();
  }

  activate(): void {
    if (this.selectedIndex < REMAPPABLE.length) {
      this.listening = true;
      this.message = `Pulsa la nueva tecla para «${ACTION_LABELS[REMAPPABLE[this.selectedIndex]]}» · Esc cancela`;
    } else if (this.selectedIndex === REMAPPABLE.length) {
      this.bindings = resetBindings();
      this.message = 'Se restauraron las teclas de ambos jugadores.';
    } else {
      this.back();
      return;
    }
    this.render();
  }

  private capture(event: KeyboardEvent): void {
    this.listening = false;
    const name = keyNameFromCode(event.keyCode, Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>);
    if (name === 'ESC') { this.message = 'Sin cambios.'; this.render(); return; }
    if (!name) { this.message = '!Esa tecla no se puede usar.'; this.render(); return; }
    const action = REMAPPABLE[this.selectedIndex];
    const result = assignKey(this.bindings, this.slot, action, name);
    if (result.ok) {
      this.bindings = result.set;
      saveBindings(this.bindings);
      this.message = `«${ACTION_LABELS[action]}» ahora es ${keyLabel(name)}. Guardado.`;
    } else {
      this.message = '!' + result.reason;
    }
    this.render();
  }

  private back(): void { this.scene.start('SettingsScene', this.returnData); }

  // ── View ─────────────────────────────────────────────────

  private text(x: number, y: number, value: string, size: number, color: string = INK, bold = false) {
    const t = this.add.text(x, y, value, { fontFamily: FONT_UI, fontSize: size + 'px', color, fontStyle: bold ? 'bold' : 'normal' })
      .setOrigin(0, 0.5);
    this.content.add(t);
    return t;
  }

  private render(): void {
    this.content.removeAll(true);
    // Touch screens: thumb-sized tabs and buttons. The key rows only matter with a keyboard.
    const touch = isTouchDevice(this.game);
    // Player tabs.
    (['p1', 'p2'] as const).forEach((slot, i) => {
      const active = this.slot === slot, x = 96 + i * 206, h = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 44;
      hardShadow(this, x + 95, 160, 190, h, 3).forEach(s => this.content.add(s));
      const tab = this.add.rectangle(x, 160, 190, h, active ? C.primary : C.ink, active ? 0.98 : 0.82).setOrigin(0, 0.5)
        .setStrokeStyle(active ? 2.5 : 1.5, active ? C.gold : C.ivory, active ? 1 : 0.4).setInteractive({ useHandCursor: true });
      tab.on('pointerdown', () => { if (!active) this.switchSlot(); });
      this.content.add(tab);
      this.text(x + 24, 160, slot === 'p1' ? 'JUGADOR 1' : 'JUGADOR 2', 19, active ? CSS.white : MUTED, true);
    });
    const keys = this.bindings[this.slot];
    const rowStep = 31;
    REMAPPABLE.forEach((action, i) => {
      const y = 204 + i * rowStep, selected = i === this.selectedIndex;
      const bg = this.add.rectangle(96, y, 640, 27, C.ink, selected ? 0.96 : 0.72).setOrigin(0, 0.5).setName('controls-key-row')
        .setStrokeStyle(selected ? 2 : 1, selected ? C.gold : C.ivory, selected ? 1 : 0.18)
        .setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => { this.selectedIndex = i; this.activate(); });
      this.content.add(bg);
      this.text(116, y, ACTION_LABELS[action], 17, selected ? GOLD : INK, true);
      const listening = selected && this.listening;
      this.text(400, y, listening ? 'Pulsa una tecla…' : keys[action].map(keyLabel).join(' / '), 17, listening ? AQUA : GOLD, true);
    });
    const extraY = 204 + REMAPPABLE.length * rowStep + 18;
    ['Restaurar valores', 'Volver'].forEach((label, j) => {
      const i = REMAPPABLE.length + j, selected = i === this.selectedIndex;
      const x = touch ? 790 : 96 + j * 276, y = touch ? 516 + j * 86 : extraY;
      const w = touch ? 360 : 256, h = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 40;
      hardShadow(this, x + w / 2, y, w, h, 4).forEach(s => this.content.add(s));
      const fill = j === 0 ? (selected ? C.secondary : 0x451822) : (selected ? C.primary : C.ink);
      const bg = this.add.rectangle(x, y, w, h, fill, selected ? 0.98 : 0.86).setOrigin(0, 0.5)
        .setStrokeStyle(selected ? 2.5 : 1.5, selected ? C.gold : C.ivory, selected ? 1 : 0.55)
        .setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => { this.selectedIndex = i; this.activate(); });
      this.content.add(bg);
      this.text(x + 22, y, label, 18, selected ? CSS.white : INK, true);
    });

    // Side gamepad info card
    hardShadow(this, 984, 336, 424, 276, 5).forEach(s => this.content.add(s));
    this.content.add(this.add.rectangle(984, 336, 424, 276, C.ink, 0.82).setStrokeStyle(1.5, C.gold, 0.45));
    this.content.add(this.add.rectangle(984, 200, 420, 4, C.tertiary, 0.9));
    this.text(792, 224, 'MANDO (1 → J1, 2 → J2)', 16, GOLD, true);
    ['Cruceta o stick: moverse y saltar', 'X / Y: puño suave / fuerte', 'A / B: patada suave / fuerte',
      'RB: bloquear (Parry)   LT: refuerzo', 'RT: súper   LB: dash   Back: provocar', 'Start: pausa'].forEach((line, i) => this.text(792, 256 + i * 28, line, 15.5, MUTED));
    this.text(792, 434, 'Teclas reservadas: Esc, F1, F2, F11, M, Enter, Tab, , y .', 13.5, '#b8b2ac');
    if (touch) this.text(792, 464, 'Los botones táctiles se ajustan en Configuración.', 14, AQUA);

    if (this.message) {
      const error = this.message.startsWith('!');
      this.text(96, 696, error ? this.message.slice(1) : this.message, 17, error ? RED : AQUA, true).setName('controls-message');
    } else {
      this.text(96, 696, '↑ ↓  Elegir     ← → / Tab  Jugador     Enter  Cambiar tecla     Esc  Volver', 15, MUTED);
    }
  }
}
