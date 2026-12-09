// ============================================================
// TutorialScene — Interactive 5-step «¿Cómo jugar?» visual guide
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { playUiSound } from '../config/characters';
import { keyLabel, loadBindings } from '../input/Bindings';
import type { KeyBindings } from '../input/InputMapping';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { isTouchDevice } from '../ui/TouchControls';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

interface TutorialStep {
  badge: string;
  title: string;
  accent: number;
  bullets: string[];
  keys: string;
  tip: string;
}

function buildSteps(b: KeyBindings, touch: boolean): TutorialStep[] {
  const k = (name: keyof KeyBindings) => keyLabel(b[name]?.[0] ?? '');
  return [
    {
      badge: 'PASO 1 DE 5 · MOVIMIENTO',
      title: 'MUÉVETE, SALTA Y HAZ DASH',
      accent: C.primary,
      bullets: [
        'Camina hacia el rival o retrocede para controlar la distancia.',
        'Puedes hacer DOBLE SALTO en el aire para esquivar o volver al mapa.',
        'Toca dos veces ← o → para un DASH veloz hacia adelante o atrás.',
      ],
      keys: touch
        ? 'Joystick flotante izquierdo (mover · saltar · agacharse)'
        : `${k('MOVE_LEFT')} / ${k('MOVE_RIGHT')} Mover   ·   ${k('JUMP')} Saltar (×2 doble salto)   ·   ${k('CROUCH')} Agacharse`,
      tip: 'Consejo: en celular el joystick aparece donde apoyes el pulgar izquierdo.',
    },
    {
      badge: 'PASO 2 DE 5 · DEFENSA',
      title: 'BLOQUEO Y GUARDIA JUSTA (PARRY)',
      accent: 0xffd84d,
      bullets: [
        `Mantén ${touch ? 'BLK' : k('BLOCK')} para cubrir ataques altos y medios (y agachado contra barridas).`,
        '¡GUARDIA JUSTA! Pulsa Bloqueo justo al recibir un golpe (ventana de 0,11 s).',
        'La Guardia Justa evita el daño raspado, no te deja frenado y te da +15 de energía.',
      ],
      keys: touch
        ? 'Botón BLK (mantener = cubrir · toque justo al impacto = ¡Guardia Justa!)'
        : `${k('BLOCK')} Bloqueo alto   ·   ${k('CROUCH')} + ${k('BLOCK')} Bloqueo bajo   ·   Toque justo = Parry`,
      tip: 'Un destello dorado y el aviso «¡GUARDIA JUSTA!» confirman que puedes contraatacar.',
    },
    {
      badge: 'PASO 3 DE 5 · ATAQUES, REFUERZOS Y OBJETOS',
      title: 'COMBOS, REFUERZOS Y OBJETOS DE ARICA',
      accent: C.tertiary,
      bullets: [
        'Cancela golpes suaves en fuertes (Puño → Patada → Fuerte) o usa Agachado + Puño fuerte para lanzar al aire.',
        `Tras elegir luchador, escoge tu REFUERZO (Polar, Toffe o Patón) y llámalo con ${touch ? 'RF' : k('ASSIST')} (tiene recarga).`,
        '¡Si ambos jugadores lanzan su refuerzo a la vez, chocan en el aire y se anulan! Agarre junto a objetos los arroja.',
      ],
      keys: touch
        ? 'PS / PF (Puños) · KS / KF (Patadas) · RF (Refuerzo) · PS + KS = Agarre / Objeto'
        : `${k('LIGHT_PUNCH')}/${k('HEAVY_PUNCH')} Puños · ${k('LIGHT_KICK')}/${k('HEAVY_KICK')} Patadas · ${k('ASSIST')} Refuerzo · ${k('LIGHT_PUNCH')}+${k('LIGHT_KICK')} Agarre`,
      tip: 'En Modo Práctica puedes activar «Retos de combo» desde Pausa y practicar con guía en vivo.',
    },
    {
      badge: 'PASO 4 DE 5 · ESPECIALES Y SÚPER',
      title: 'ESPECIALES ÚNICOS Y SÚPER PODER',
      accent: 0xff7b2e,
      bullets: [
        'Cada uno de los 7 luchadores tiene un Especial de Comando único con cuarto de giro.',
        'Puedes cancelar un golpe suave que conecte directo hacia tu Especial de Comando.',
        'Al llegar al 100% de energía, desata tu SÚPER cinemático (algunos abren a distancia, como el sartén de Mai o el canto de Tilín).',
      ],
      keys: touch
        ? '↓ ↘ → + Puño = Especial único   ·   Botón SP (brilla dorado al 100%) = Súper'
        : `↓ ↘ → + ${k('LIGHT_PUNCH')} o ${k('HEAVY_PUNCH')} Especial único   ·   ${k('SPECIAL')} Súper poder`,
      tip: 'Abre Pausa → Movimientos en cualquier combate para ver todos los combos de tu luchador.',
    },
    {
      badge: 'PASO 5 DE 5 · CAÍDA LIBRE',
      title: 'PLATAFORMAS, BORDE Y EL COMPLETO',
      accent: 0x38b6ff,
      bullets: [
        'En Caída Libre, cuanto más alto es tu % (blanco → amarillo → rojo), más lejos sales volando.',
        'Si caes cerca de la orilla, te agarras automáticamente al borde: pulsa Salto para subir.',
        'Rompe el completo para cargar el Súper. La empanada cura 25 puntos, la Monster da velocidad y el merkén potencia golpes.',
      ],
      keys: 'Hasta 6 luchadores · Modo 2 Equipos (Azul vs Rojo) · Local o en red con código de 4 letras',
      tip: 'La bolsa puede traer ají bravo. Al tocar la olla, sal del círculo. Si lanzas el trompo, salta cuando vuelva.',
    },
  ];
}

/**
 * Interactive 5-step onboarding guide accessible from «Elegir modo» (H or button «¿Cómo jugar?»).
 * Leaves the main menu's 5 rows untouched while letting new players jump straight into Practice.
 */
export class TutorialScene extends Phaser.Scene {
  stepIndex = 0;
  private steps: TutorialStep[] = [];
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'TutorialScene' }); }

  init(data: Record<string, unknown>): void {
    this.returnData = { ...(data ?? {}) };
    this.stepIndex = 0;
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.86);
    this.steps = buildSteps(loadBindings().p1, isTouchDevice(this.game));
    this.content = this.add.container(0, 0);

    const onKey = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (e: KeyboardEvent) => {
      e.preventDefault();
      if (!e.repeat) action();
    });
    for (const k of ['LEFT', 'A']) onKey(k, () => this.goStep(-1));
    for (const k of ['RIGHT', 'D']) onKey(k, () => this.goStep(1));
    for (const k of ['ENTER', 'SPACE']) onKey(k, () => this.advanceOrPractice());
    onKey('ESC', () => this.back());

    this.render();
  }

  goStep(delta: number): void {
    const next = Phaser.Math.Clamp(this.stepIndex + delta, 0, this.steps.length - 1);
    if (next === this.stepIndex) return;
    this.stepIndex = next;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private advanceOrPractice(): void {
    playUiSound(this, 'menu-whoosh', 0.5);
    if (this.stepIndex < this.steps.length - 1) {
      this.stepIndex++;
      this.render();
    } else {
      this.startPractice();
    }
  }

  startPractice(): void {
    this.scene.start('FightScene', {
      ...this.returnData,
      mode: 'training',
      training: { inputs: true, frames: false, refill: true, trials: true },
    });
  }

  back(): void {
    playUiSound(this, 'menu-move', 0.35);
    this.scene.start('ModeSelectScene', this.returnData);
  }

  private render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH, step = this.steps[this.stepIndex], touch = isTouchDevice(this.game);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => { this.content.add(o); return o; };

    add(this.add.text(64, 28, '¿CÓMO JUGAR?', { fontFamily: FONT_IMPACT, fontSize: '52px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6 }));
    add(this.add.text(68, 92, step.badge, { fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: CSS.gold })
      .setName('tutorial-badge'));

    // Main Arica dark glass card with hard Sumi-Ink shadow
    const cardW = 1088, cardH = 382, cx = W / 2, cy = 338;
    hardShadow(this, cx, cy, cardW, cardH, 6).forEach(add);
    add(this.add.rectangle(cx, cy, cardW, cardH, C.ink, 0.88).setStrokeStyle(3, step.accent, 0.92));
    add(this.add.rectangle(cx, cy - cardH / 2 + 4, cardW - 6, 8, step.accent, 0.95));

    add(this.add.text(cx - cardW / 2 + 40, cy - cardH / 2 + 28, step.title, {
      fontFamily: FONT_IMPACT, fontSize: '36px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 4,
    }).setName('tutorial-title'));

    step.bullets.forEach((line, i) => {
      const y = cy - cardH / 2 + 94 + i * 54;
      add(this.add.circle(cx - cardW / 2 + 52, y + 12, 6, step.accent));
      add(this.add.text(cx - cardW / 2 + 74, y, line, {
        fontFamily: FONT_UI, fontSize: '21px', color: '#f3eee8', wordWrap: { width: cardW - 116 },
      }));
    });

    // Key strip
    add(this.add.rectangle(cx, cy + 92, cardW - 76, 52, 0x1a1c24, 0.96).setStrokeStyle(1.5, C.gold, 0.65));
    add(this.add.text(cx, cy + 92, step.keys, {
      fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: CSS.tertiary, align: 'center', wordWrap: { width: cardW - 104 },
    }).setOrigin(0.5).setName('tutorial-keys'));

    add(this.add.text(cx, cy + 148, step.tip, {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'italic', color: CSS.gold, align: 'center', wordWrap: { width: cardW - 96 },
    }).setOrigin(0.5));

    // Step indicator dots (clickable on desktop; touch uses the large Prev/Next buttons)
    const dotY = 556;
    this.steps.forEach((s, i) => {
      const dx = cx + (i - (this.steps.length - 1) / 2) * 34;
      const active = i === this.stepIndex;
      const dot = add(this.add.circle(dx, dotY, active ? 10 : 7, active ? s.accent : 0x565c68, active ? 1 : 0.75)
        .setStrokeStyle(active ? 2 : 0, C.ivory, 0.9)
        .setName(`tutorial-dot-${i}`));
      if (!touch) {
        dot.setInteractive({ useHandCursor: true });
        dot.on('pointerdown', () => { this.stepIndex = i; playUiSound(this, 'menu-move', 0.35); this.render(); });
      }
    });

    // Action buttons
    const btnH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 50, btnY = 626;
    const makeBtn = (x: number, w: number, label: string, fill: number, name: string, onClick: () => void, disabled = false, primary = false, accent?: number) => {
      hardShadow(this, x, btnY, w, btnH, 4).forEach(add);
      const stroke = disabled ? 0x565c68 : primary ? C.gold : accent ?? C.ivory;
      const bg = add(this.add.rectangle(x, btnY, w, btnH, fill, disabled ? 0.3 : primary ? 1 : 0.9).setOrigin(0.5)
        .setStrokeStyle(primary ? 2.5 : 1.5, stroke, disabled ? 0.35 : 0.9).setName(name));
      if (!disabled) {
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
        bg.on('pointerout', () => bg.setStrokeStyle(primary ? 2.5 : 1.5, stroke, 0.9));
        bg.on('pointerdown', onClick);
      }
      add(this.add.text(x, btnY, label, {
        fontFamily: FONT_IMPACT, fontSize: '23px', color: disabled ? '#7d8590' : primary ? CSS.white : CSS.ivory,
      }).setOrigin(0.5));
    };

    makeBtn(196, 180, '‹ Volver', C.ink, 'tutorial-back', () => this.back());
    makeBtn(456, 200, '‹ Anterior', C.ink, 'tutorial-prev', () => this.goStep(-1), this.stepIndex === 0, false, C.tertiary);
    if (this.stepIndex < this.steps.length - 1) {
      makeBtn(686, 200, 'Siguiente ›', C.primary, 'tutorial-next', () => this.goStep(1), false, true);
    } else {
      makeBtn(686, 224, 'Practicar ahora ▶', C.primary, 'tutorial-practice', () => this.startPractice(), false, true);
    }
    makeBtn(1036, 260, 'Ir a Práctica', C.ink, 'tutorial-practice-now', () => this.startPractice(), false, false, C.gold);

    if (!touch) {
      add(this.add.text(W / 2, 696, '← →  Cambiar paso     Enter  Siguiente / Practicar     Esc  Volver', {
        fontFamily: FONT_UI, fontSize: '15px', color: '#d8d2cc',
      }).setOrigin(0.5));
    }
  }
}
