// ============================================================
// TouchControls — On-screen pad and buttons for touch screens (player 1)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import type { InputState } from '../input/InputManager';
import { FONT_UI } from './fonts';
import { DeviceSettings, loadDeviceSettings } from '../systems/DeviceSettings';

type HeldAction = 'moveLeft' | 'moveRight' | 'jump' | 'crouch' | 'lightPunch' | 'heavyPunch' | 'lightKick' | 'heavyKick' | 'block' | 'special' | 'dash';
/** Actions that fire once per touch, like a key's JustDown; the rest act while held. */
const PRESS_ACTIONS: ReadonlySet<HeldAction> = new Set(['jump', 'lightPunch', 'heavyPunch', 'lightKick', 'heavyKick', 'special', 'dash']);

interface TouchButton { action: HeldAction; x: number; y: number; r: number; label: string; color: number; shape: Phaser.GameObjects.Arc; text: Phaser.GameObjects.Text; }

type ButtonSpec = Omit<TouchButton, 'shape' | 'text'>;

/**
 * Where each button goes: the pad bottom-left and the attacks bottom-right (swapped in left-handed
 * mode). Each group grows or shrinks around its own centre and is then nudged back on screen.
 */
export function touchLayout(settings: Pick<DeviceSettings, 'touchScale' | 'leftHanded'>): ButtonSpec[] {
  const layout = GAME_CONFIG.TOUCH, pad = layout.PAD, act = layout.ACTIONS, r = layout.BUTTON_RADIUS;
  const padGroup: ButtonSpec[] = [
    { action: 'moveLeft', x: pad.x - pad.gap, y: pad.y, r, label: '◀', color: 0x2a3d55 },
    { action: 'moveRight', x: pad.x + pad.gap, y: pad.y, r, label: '▶', color: 0x2a3d55 },
    { action: 'jump', x: pad.x, y: pad.y - pad.gap, r, label: '▲', color: 0x2a3d55 },
    { action: 'crouch', x: pad.x, y: pad.y + pad.gap, r, label: '▼', color: 0x2a3d55 },
  ];
  const actionGroup: ButtonSpec[] = [
    { action: 'lightPunch', x: act.x, y: act.y, r, label: 'PS', color: 0xb04a73 },
    { action: 'heavyPunch', x: act.x + act.gap, y: act.y, r, label: 'PF', color: 0xb04a73 },
    { action: 'special', x: act.x + act.gap * 2, y: act.y, r, label: 'SP', color: 0xc98b2e },
    { action: 'lightKick', x: act.x, y: act.y + act.gap, r, label: 'KS', color: 0x3a7f8a },
    { action: 'heavyKick', x: act.x + act.gap, y: act.y + act.gap, r, label: 'KF', color: 0x3a7f8a },
    { action: 'block', x: act.x + act.gap * 2, y: act.y + act.gap, r, label: 'BL', color: 0x4b4f63 },
    // Dash with the d-pad direction held; a double tap on ◀ or ▶ also dashes.
    { action: 'dash', x: act.x - act.gap, y: act.y + act.gap, r: r * 0.85, label: 'DS', color: 0x5a4b8a },
  ];
  const W = GAME_CONFIG.WIDTH, H = GAME_CONFIG.HEIGHT, m = layout.EDGE_MARGIN, k = settings.touchScale;
  const place = (group: ButtonSpec[]) => {
    const cx = (Math.min(...group.map(b => b.x - b.r)) + Math.max(...group.map(b => b.x + b.r))) / 2;
    const cy = (Math.min(...group.map(b => b.y - b.r)) + Math.max(...group.map(b => b.y + b.r))) / 2;
    const scaled = group.map(b => ({ ...b, x: cx + (b.x - cx) * k, y: cy + (b.y - cy) * k, r: b.r * k }));
    const left = Math.min(...scaled.map(b => b.x - b.r)), right = Math.max(...scaled.map(b => b.x + b.r));
    const bottom = Math.max(...scaled.map(b => b.y + b.r));
    const dx = left < m ? m - left : right > W - m ? W - m - right : 0, dy = bottom > H - m ? H - m - bottom : 0;
    return scaled.map(b => ({ ...b, x: b.x + dx, y: b.y + dy }));
  };
  const all = [...place(padGroup), ...place(actionGroup)];
  return settings.leftHanded ? all.map(b => ({ ...b, x: W - b.x })) : all;
}

/** True on devices with a touch screen. */
export function isTouchDevice(game: Phaser.Game): boolean {
  return game.device.input.touch || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
}

/**
 * Each frame, every finger on the screen is matched to the button under it, so fingers can slide
 * from one arrow to another and press several buttons at once. Shown only on touch screens; a key
 * press hides it and the next touch brings it back.
 */
export class TouchControls {
  visible = true;
  private buttons: TouchButton[] = [];
  private held = new Set<HeldAction>();
  private previous = new Set<HeldAction>();

  /** Opacity of the buttons at rest (Configuración). */
  readonly alpha: number;

  constructor(private readonly scene: Phaser.Scene, hideOnKey: (event: KeyboardEvent) => boolean = () => true,
    settings: DeviceSettings = loadDeviceSettings()) {
    const layout = GAME_CONFIG.TOUCH;
    this.alpha = settings.touchAlpha;
    scene.input.addPointer(layout.EXTRA_POINTERS);
    for (const b of touchLayout(settings)) {
      const shape = scene.add.circle(b.x, b.y, b.r, b.color, this.alpha).setStrokeStyle(3, 0xffffff, 0.55)
        .setScrollFactor(0).setDepth(70).setName(`touch-${b.action}`);
      const text = scene.add.text(b.x, b.y, b.label, { fontFamily: FONT_UI, fontStyle: 'bold', fontSize: `${Math.round((b.r > 40 * settings.touchScale ? 26 : 22) * settings.touchScale)}px`, color: '#ffffff' })
        .setOrigin(0.5).setScrollFactor(0).setDepth(71);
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

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.buttons.forEach(b => { b.shape.setVisible(visible); b.text.setVisible(visible); });
    if (!visible) { this.held.clear(); this.previous.clear(); }
    this.scene.events.emit('touch-controls-visible', visible);
  }

  /** Which buttons the fingers on screen are holding right now. */
  private sample(): Set<HeldAction> {
    const held = new Set<HeldAction>();
    if (!this.visible) return held;
    for (const pointer of this.scene.input.manager.pointers) {
      if (!pointer.isDown || !pointer.wasTouch) continue;
      for (const b of this.buttons) {
        // A little slack around each button so a thumb on its edge still counts.
        if (Phaser.Math.Distance.Between(pointer.x, pointer.y, b.x, b.y) <= b.r * GAME_CONFIG.TOUCH.HIT_SLACK) held.add(b.action);
      }
    }
    return held;
  }

  /** Input for this frame. Call once per frame (the player's InputManager does). */
  poll(): Partial<InputState> {
    this.previous = this.held;
    this.held = this.sample();
    for (const b of this.buttons) b.shape.setFillStyle(b.color, this.held.has(b.action) ? Math.max(0.85, this.alpha) : this.alpha);
    const state: Partial<InputState> = {};
    for (const action of this.held) {
      state[action] = PRESS_ACTIONS.has(action) ? !this.previous.has(action) : true;
    }
    return state;
  }

  destroy(): void {
    this.buttons.forEach(b => { b.shape.destroy(); b.text.destroy(); });
    this.buttons = [];
  }
}
