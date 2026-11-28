// ============================================================
// DeviceSettings — Per-device options kept in the browser: touch buttons and vibration
// ============================================================

import { GAME_CONFIG } from '../config/gameConfig';

const STORAGE_KEY = 'fighter-device';

export interface DeviceSettings {
  /** Size of the on-screen buttons, one of TOUCH.SCALES. */
  touchScale: number;
  /** Opacity of the on-screen buttons at rest, one of TOUCH.OPACITIES. */
  touchAlpha: number;
  /** Pad on the right and attack buttons on the left. */
  leftHanded: boolean;
  /** Short buzz when player 1 lands or takes a hit (only where navigator.vibrate exists). */
  vibration: boolean;
}

export function defaultDeviceSettings(): DeviceSettings {
  return { touchScale: 1, touchAlpha: GAME_CONFIG.TOUCH.ALPHA, leftHanded: false, vibration: true };
}

/** Nearest allowed value, so a stale or edited save never breaks the layout. */
const nearest = (value: unknown, options: readonly number[], fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? options.reduce((best, o) => Math.abs(o - value) < Math.abs(best - value) ? o : best, options[0])
    : fallback;

export function loadDeviceSettings(): DeviceSettings {
  const base = defaultDeviceSettings();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return base;
    return {
      touchScale: nearest(saved.touchScale, GAME_CONFIG.TOUCH.SCALES, base.touchScale),
      touchAlpha: nearest(saved.touchAlpha, GAME_CONFIG.TOUCH.OPACITIES, base.touchAlpha),
      leftHanded: typeof saved.leftHanded === 'boolean' ? saved.leftHanded : base.leftHanded,
      vibration: typeof saved.vibration === 'boolean' ? saved.vibration : base.vibration,
    };
  } catch { return base; }
}

export function saveDeviceSettings(patch: Partial<DeviceSettings>): DeviceSettings {
  const next = { ...loadDeviceSettings(), ...patch };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* Settings are optional. */ }
  return next;
}

/** Steps through a list of allowed values, stopping at both ends. */
export function stepOption(options: readonly number[], current: number, direction: number): number {
  const index = options.indexOf(current);
  return options[Math.max(0, Math.min(options.length - 1, (index < 0 ? 0 : index) + Math.sign(direction)))];
}

/** True when this browser can vibrate (Android Chrome; not iOS Safari). */
export function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** A short buzz, if the device can and the player has not turned it off. */
export function vibrate(ms: number, settings: DeviceSettings = loadDeviceSettings()): void {
  if (!canVibrate() || !settings.vibration) return;
  try { navigator.vibrate(ms); } catch { /* ignored */ }
}
