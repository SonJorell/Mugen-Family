// ============================================================
// TouchControls — Virtual joystick or cruceta (D-pad) and action buttons for touch screens (player 1)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { InputState } from '../input/InputManager';
import { FONT_UI } from './fonts';
import { C } from './theme';
import { DeviceSettings, MovePad, loadDeviceSettings } from '../systems/DeviceSettings';

type HeldAction = 'moveLeft' | 'moveRight' | 'jump' | 'crouch' | 'lightPunch' | 'heavyPunch' | 'lightKick' | 'heavyKick' | 'block' | 'special' | 'dash' | 'assist';
/** Actions that fire once per touch, like a key's JustDown; the rest act while held. */
const PRESS_ACTIONS: ReadonlySet<HeldAction> = new Set(['jump', 'lightPunch', 'heavyPunch', 'lightKick', 'heavyKick', 'special', 'dash', 'assist']);

interface TouchButton { action: HeldAction; x: number; y: number; r: number; label: string; color: number; shape: Phaser.GameObjects.Arc; text: Phaser.GameObjects.Text; }
export interface JoystickSpec { x: number; y: number; r: number; knobR: number; maxTravel: number; }
export interface JoystickHandle extends JoystickSpec {
  base: Phaser.GameObjects.Arc;
  knob: Phaser.GameObjects.Arc;
  marks: Phaser.GameObjects.Graphics;
}

type ButtonSpec = Omit<TouchButton, 'shape' | 'text'>;

/**
 * Where the virtual joystick and action buttons go: joystick bottom-left and attacks bottom-right
 * (swapped in left-handed mode). Each group scales cleanly around its centre and stays on screen.
 */
export function touchLayout(settings: Pick<DeviceSettings, 'touchScale' | 'leftHanded'>, withAssist = false): { joystick: JoystickSpec; buttons: ButtonSpec[] } {
  const layout = GAME_CONFIG.TOUCH, pad = layout.PAD, act = layout.ACTIONS, r = layout.BUTTON_RADIUS;
  const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT, m = layout.EDGE_MARGIN, k = settings.touchScale;

  // Virtual joystick centered where the movement pad sits, scaled cleanly and kept inside screen edges.
  const baseR = Math.round(108 * k);
  const knobR = Math.round(44 * k);
  let jx = pad.x, jy = pad.y;
  if (jx - baseR < m) jx = m + baseR;
  if (jx + baseR > W - m) jx = W - m - baseR;
  if (jy + baseR > H - m) jy = H - m - baseR;
  const joystick: JoystickSpec = {
    x: settings.leftHanded ? W - jx : jx,
    y: jy,
    r: baseR,
    knobR,
    maxTravel: Math.round(baseR - knobR * 0.45),
  };

  const actionGroup: ButtonSpec[] = [
    { action: 'lightPunch', x: act.x, y: act.y, r, label: 'PS', color: 0xb04a73 },
    { action: 'heavyPunch', x: act.x + act.gap, y: act.y, r, label: 'PF', color: 0xb04a73 },
    { action: 'special', x: act.x + act.gap * 2, y: act.y, r, label: 'SP', color: 0xc98b2e },
    { action: 'lightKick', x: act.x, y: act.y + act.gap, r, label: 'KS', color: 0x3a7f8a },
    { action: 'heavyKick', x: act.x + act.gap, y: act.y + act.gap, r, label: 'KF', color: 0x3a7f8a },
    { action: 'block', x: act.x + act.gap * 2, y: act.y + act.gap, r, label: 'BL', color: 0x4b4f63 },
    { action: 'dash', x: act.x - act.gap, y: act.y + act.gap, r: r * 0.85, label: 'DS', color: 0x5a4b8a },
    ...(withAssist ? [{ action: 'assist' as const, x: act.x - act.gap, y: act.y, r: r * 0.85, label: 'RF', color: 0x2b7a9b }] : []),
  ];

  const cx = (Math.min(...actionGroup.map(b => b.x - b.r)) + Math.max(...actionGroup.map(b => b.x + b.r))) / 2;
  const cy = (Math.min(...actionGroup.map(b => b.y - b.r)) + Math.max(...actionGroup.map(b => b.y + b.r))) / 2;
  const scaled = actionGroup.map(b => ({ ...b, x: cx + (b.x - cx) * k, y: cy + (b.y - cy) * k, r: b.r * k }));
  const left = Math.min(...scaled.map(b => b.x - b.r)), right = Math.max(...scaled.map(b => b.x + b.r));
  const bottom = Math.max(...scaled.map(b => b.y + b.r));
  const dx = left < m ? m - left : right > W - m ? W - m - right : 0;
  const dy = bottom > H - m ? H - m - bottom : 0;
  const placed = scaled.map(b => ({ ...b, x: b.x + dx, y: b.y + dy }));
  const buttons = settings.leftHanded ? placed.map(b => ({ ...b, x: W - b.x })) : placed;

  return { joystick, buttons };
}

/** Directions read from the thumb's offset (dx, dy) from the centre of a control of radius r. */
export interface PadDirections { left: boolean; right: boolean; up: boolean; down: boolean; }

/**
 * 8-way reading by angle, shared by the joystick and the cruceta: nothing inside the dead zone;
 * near-horizontal is only left/right and near-vertical only up/down, so walking never jumps or
 * crouches by accident, while the diagonals give both (jump forward, crouch back).
 */
export function padDirections(dx: number, dy: number, r: number, deadFraction: number): PadDirections {
  const none = { left: false, right: false, up: false, down: false };
  if (Math.hypot(dx, dy) < r * deadFraction) return none;
  const band = GAME_CONFIG.TOUCH.STICK.CARDINAL_DEG;
  // 0° = straight sideways, 90° = straight up or down.
  const fromHorizontal = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
  const sideways = fromHorizontal <= 90 - band;
  const vertical = fromHorizontal >= band;
  return {
    left: sideways && dx < 0,
    right: sideways && dx > 0,
    up: vertical && dy < 0,
    down: vertical && dy > 0,
  };
}

/** True on devices with a touch screen. */
export function isTouchDevice(game: Phaser.Game): boolean {
  return game.device.input.touch || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
}

/**
 * Movement control plus 7 multi-touch action buttons. The movement control is, as the player
 * picks in Configuración, a virtual analog joystick (smooth 360° thumb tracking) or a cruceta
 * (8-way D-pad); both lock onto the finger that touched them, so sliding the thumb between
 * directions never drops the input. Shown only on touch screens; a key press hides it and the
 * next touch brings it back.
 */
export class TouchControls {
  visible = true;
  readonly joystick: JoystickHandle;
  buttons: TouchButton[] = [];
  private held = new Set<HeldAction>();
  private previous = new Set<HeldAction>();
  private stickPointerId: number | null = null;
  private readonly homeX: number;
  private readonly homeY: number;
  private readonly floating: boolean;
  private readonly leftHanded: boolean;
  /** Joystick or cruceta, from Configuración. */
  readonly movePad: MovePad;
  /** Cruceta arms lit on the last frame, so it is only redrawn when they change. */
  private litArms = '';
  private superReady = false;
  private assistReady = true;
  private superGlow: Phaser.GameObjects.Graphics;
  private glowPhase = 0;

  /** Opacity of the controls at rest (Configuración). */
  readonly alpha: number;

  constructor(private readonly scene: Phaser.Scene, hideOnKey: (event: KeyboardEvent) => boolean = () => true,
    settings: DeviceSettings = loadDeviceSettings(), withAssist = false) {
    const layout = GAME_CONFIG.TOUCH;
    this.alpha = settings.touchAlpha;
    this.movePad = settings.movePad === 'dpad' ? 'dpad' : 'joystick';
    // A cruceta stays where it is drawn: the floating option only applies to the joystick.
    this.floating = !!settings.floatingJoystick && this.movePad === 'joystick';
    this.leftHanded = !!settings.leftHanded;
    scene.input.addPointer(layout.EXTRA_POINTERS);
    const { joystick, buttons } = touchLayout(settings, withAssist);
    this.homeX = joystick.x;
    this.homeY = joystick.y;

    // Joystick: outer ring, subtle directional guides, and draggable thumbstick knob.
    // Cruceta: a faint disc (the touch area) under a cross whose pressed arms light up; no knob.
    const dpad = this.movePad === 'dpad';
    const base = scene.add.circle(joystick.x, joystick.y, joystick.r, 0x1a2636, this.alpha * (dpad ? 0.35 : 0.85))
      .setStrokeStyle(dpad ? 2 : 3.5, 0xffffff, dpad ? 0.25 : 0.55).setScrollFactor(0).setDepth(70).setName('touch-joystick-base');
    const marks = scene.add.graphics().setScrollFactor(0).setDepth(71).setName(dpad ? 'touch-dpad' : 'touch-joystick-marks');
    const knob = scene.add.circle(joystick.x, joystick.y, joystick.knobR, 0x3b526e, Math.min(0.95, this.alpha + 0.28))
      .setStrokeStyle(3.5, 0xffffff, 0.85).setScrollFactor(0).setDepth(72).setName('touch-joystick-knob').setVisible(!dpad);
    this.joystick = { ...joystick, base, knob, marks };
    this.drawMarks();
    this.superGlow = scene.add.graphics().setScrollFactor(0).setDepth(69).setName('touch-super-glow');

    for (const b of buttons) {
      const shape = scene.add.circle(b.x, b.y, b.r, b.color, this.alpha).setStrokeStyle(3, 0xffffff, 0.55)
        .setScrollFactor(0).setDepth(70).setName(`touch-${b.action}`);
      const text = scene.add.text(b.x, b.y, b.label, {
        fontFamily: FONT_UI, fontStyle: 'bold',
        fontSize: `${Math.round((b.r > 40 * settings.touchScale ? 26 : 22) * settings.touchScale)}px`,
        color: '#ffffff',
      }).setOrigin(0.5).setScrollFactor(0).setDepth(71);
      this.buttons.push({ ...b, shape, text });
    }

    const keyboardHides = (event: KeyboardEvent) => { if (hideOnKey(event)) this.setVisible(false); };
    const touchShows = (pointer: Phaser.Input.Pointer) => { if (pointer.wasTouch) this.setVisible(true); };
    scene.input.keyboard?.on('keydown', keyboardHides);
    scene.input.on('pointerdown', touchShows);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.keyboard?.off('keydown', keyboardHides);
      scene.input.off('pointerdown', touchShows);
    });
  }

  /** Lights up the SP button with a pulsing golden ring whenever the local player has Super ready. */
  setSuperReady(ready: boolean): void {
    this.superReady = ready;
    if (!ready) this.superGlow.clear();
  }

  /** Dims the RF assist button during cooldown and lights it when ready to summon. */
  setAssistReady(ready: boolean): void {
    this.assistReady = ready;
  }

  /** Redraws the joystick guides or the cruceta, lighting the arms in `dirs`. */
  private drawMarks(dirs: PadDirections = { left: false, right: false, up: false, down: false }): void {
    if (this.movePad === 'dpad') this.drawCruceta(this.joystick.marks, this.joystick, dirs);
    else this.drawJoystickMarks(this.joystick.marks, this.joystick);
  }

  /** Cross with four arms, an arrow on each, and the pressed arms filled with the accent color. */
  private drawCruceta(g: Phaser.GameObjects.Graphics, j: JoystickSpec, dirs: PadDirections): void {
    g.clear();
    const reach = j.r * 0.92, half = j.r * 0.3, alpha = Math.min(0.95, this.alpha + 0.3);
    const arms: [keyof PadDirections, number, number][] = [['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]];
    g.fillStyle(0x1a2636, alpha);
    g.fillRoundedRect(j.x - reach, j.y - half, reach * 2, half * 2, half * 0.45);
    g.fillRoundedRect(j.x - half, j.y - reach, half * 2, reach * 2, half * 0.45);
    for (const [dir, ax, ay] of arms) {
      if (!dirs[dir]) continue;
      g.fillStyle(C.primary, Math.max(0.9, alpha));
      const x0 = ax === 0 ? j.x - half : ax < 0 ? j.x - reach : j.x + half;
      const y0 = ay === 0 ? j.y - half : ay < 0 ? j.y - reach : j.y + half;
      const w = ax === 0 ? half * 2 : reach - half, h = ay === 0 ? half * 2 : reach - half;
      g.fillRoundedRect(x0, y0, w, h, half * 0.35);
    }
    g.lineStyle(3, 0xffffff, 0.6);
    g.strokeRoundedRect(j.x - reach, j.y - half, reach * 2, half * 2, half * 0.45);
    g.strokeRoundedRect(j.x - half, j.y - reach, half * 2, reach * 2, half * 0.45);
    g.fillStyle(0x0f1724, alpha).fillCircle(j.x, j.y, half * 0.55);
    // Arrow on each arm.
    const tip = reach * 0.8, back = reach * 0.52, wing = half * 0.5;
    for (const [dir, ax, ay] of arms) {
      g.fillStyle(0xffffff, dirs[dir] ? 1 : 0.7);
      const px = -ay, py = ax;
      g.fillTriangle(
        j.x + ax * tip, j.y + ay * tip,
        j.x + ax * back + px * wing, j.y + ay * back + py * wing,
        j.x + ax * back - px * wing, j.y + ay * back - py * wing,
      );
    }
  }

  private drawJoystickMarks(g: Phaser.GameObjects.Graphics, j: JoystickSpec): void {
    g.clear();
    // Subtle inner deadzone ring + 4 cardinal dots (clean analog look, not a 4-button cruceta).
    g.lineStyle(1.5, 0xffffff, 0.22).strokeCircle(j.x, j.y, j.r * 0.52);
    const d = j.r * 0.78;
    for (const [dx, dy] of [[-d, 0], [d, 0], [0, -d], [0, d]]) {
      g.fillStyle(0xffffff, 0.38).fillCircle(j.x + dx, j.y + dy, Math.max(3, j.r * 0.045));
    }
  }

  private moveJoystickCenter(x: number, y: number): void {
    const j = this.joystick;
    const m = GAME_CONFIG.TOUCH.EDGE_MARGIN;
    j.x = Phaser.Math.Clamp(x, m + j.r, GAME_CONFIG.WIDTH - m - j.r);
    j.y = Phaser.Math.Clamp(y, 140 + j.r * 0.5, GAME_CONFIG.HEIGHT - m - j.r);
    j.base.setPosition(j.x, j.y);
    this.drawMarks();
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.joystick.base.setVisible(visible);
    this.joystick.knob.setVisible(visible && this.movePad === 'joystick');
    this.joystick.marks.setVisible(visible);
    this.superGlow.setVisible(visible);
    this.buttons.forEach(b => { b.shape.setVisible(visible); b.text.setVisible(visible); });
    if (!visible) {
      this.stickPointerId = null;
      this.resetKnob();
      this.held.clear();
      this.previous.clear();
    }
    this.scene.events.emit('touch-controls-visible', visible);
  }

  private resetKnob(): void {
    if (this.joystick.x !== this.homeX || this.joystick.y !== this.homeY) {
      this.moveJoystickCenter(this.homeX, this.homeY);
    }
    if (this.litArms) { this.litArms = ''; this.drawMarks(); }
    this.joystick.knob.setPosition(this.joystick.x, this.joystick.y)
      .setFillStyle(0x3b526e, Math.min(0.95, this.alpha + 0.28))
      .setStrokeStyle(3.5, 0xffffff, 0.85);
  }

  private inMovementHalf(p: Phaser.Input.Pointer): boolean {
    if (p.y < 140) return false;
    return this.leftHanded ? p.x > GAME_CONFIG.WIDTH / 2 : p.x < GAME_CONFIG.WIDTH / 2;
  }

  /** Samples the joystick or cruceta (locked pointer) and all multi-touch action buttons. */
  private sample(): Set<HeldAction> {
    const held = new Set<HeldAction>();
    if (!this.visible) return held;
    const pointers = this.scene.input.manager.pointers.filter(p => p.isDown && p.wasTouch);
    const j = this.joystick;

    // Keep tracking the finger locked to the joystick, or acquire a new finger inside the stick zone.
    let stickPointer = this.stickPointerId !== null ? pointers.find(p => p.id === this.stickPointerId) : undefined;
    if (!stickPointer) {
      this.stickPointerId = null;
      stickPointer = pointers.find(p => Phaser.Math.Distance.Between(p.x, p.y, j.x, j.y) <= j.r * 1.35);
      if (!stickPointer && this.floating) {
        stickPointer = pointers.find(p => this.inMovementHalf(p)
          && !this.buttons.some(b => Phaser.Math.Distance.Between(p.x, p.y, b.x, b.y) <= b.r * GAME_CONFIG.TOUCH.HIT_SLACK));
        if (stickPointer) this.moveJoystickCenter(stickPointer.x, stickPointer.y);
      }
      if (stickPointer) this.stickPointerId = stickPointer.id;
    }

    if (stickPointer) {
      const dx = stickPointer.x - j.x, dy = stickPointer.y - j.y;
      const stick = GAME_CONFIG.TOUCH.STICK;
      const dirs = padDirections(dx, dy, j.r, this.movePad === 'dpad' ? stick.DPAD_DEADZONE : stick.DEADZONE);
      if (this.movePad === 'dpad') {
        const lit = (Object.keys(dirs) as (keyof PadDirections)[]).filter(d => dirs[d]).join();
        if (lit !== this.litArms) { this.litArms = lit; this.drawMarks(dirs); }
      } else {
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, j.maxTravel);
        const nx = dist > 0.001 ? dx / dist : 0, ny = dist > 0.001 ? dy / dist : 0;
        j.knob.setPosition(j.x + nx * clamped, j.y + ny * clamped)
          .setFillStyle(C.primary, Math.max(0.88, this.alpha + 0.28))
          .setStrokeStyle(3.5, 0xfff7ec, 1);
      }
      if (dirs.left) held.add('moveLeft');
      else if (dirs.right) held.add('moveRight');
      if (dirs.up) held.add('jump');
      else if (dirs.down) held.add('crouch');
    } else {
      this.resetKnob();
    }

    for (const pointer of pointers) {
      if (pointer === stickPointer) continue;
      for (const b of this.buttons) {
        if (Phaser.Math.Distance.Between(pointer.x, pointer.y, b.x, b.y) <= b.r * GAME_CONFIG.TOUCH.HIT_SLACK) held.add(b.action);
      }
    }
    return held;
  }

  /** Input for this frame. Call once per frame (the player's InputManager does). */
  poll(): Partial<InputState> {
    this.previous = this.held;
    this.held = this.sample();
    this.glowPhase += 0.14;
    this.superGlow.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.glowPhase);
    for (const b of this.buttons) {
      const pressed = this.held.has(b.action);
      if (b.action === 'special' && this.superReady && this.visible) {
        b.shape.setFillStyle(0xffc933, Math.max(0.86, this.alpha + 0.35)).setStrokeStyle(4, 0xfff7ec, 0.95);
        this.superGlow.fillStyle(0xffd24d, 0.22 + pulse * 0.16).fillCircle(b.x, b.y, b.r + 7 + pulse * 7);
        this.superGlow.lineStyle(3.5, 0xffd24d, 0.85 - pulse * 0.3).strokeCircle(b.x, b.y, b.r + 10 + pulse * 10);
      } else if (b.action === 'assist') {
        const a = this.assistReady ? (pressed ? Math.max(0.88, this.alpha) : this.alpha) : this.alpha * 0.42;
        b.shape.setFillStyle(b.color, a).setStrokeStyle(this.assistReady ? 3 : 2, this.assistReady ? 0x9fe8e1 : 0xffffff, this.assistReady ? 0.9 : 0.35);
      } else {
        b.shape.setFillStyle(b.color, pressed ? Math.max(0.85, this.alpha) : this.alpha).setStrokeStyle(3, 0xffffff, 0.55);
      }
    }
    const state: Partial<InputState> = {};
    for (const action of this.held) {
      state[action] = PRESS_ACTIONS.has(action) ? !this.previous.has(action) : true;
    }
    return state;
  }

  destroy(): void {
    this.joystick.base.destroy();
    this.joystick.knob.destroy();
    this.joystick.marks.destroy();
    this.superGlow.destroy();
    this.buttons.forEach(b => { b.shape.destroy(); b.text.destroy(); });
    this.buttons = [];
  }
}
