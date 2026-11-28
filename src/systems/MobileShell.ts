// ============================================================
// MobileShell — Orientation guard, fullscreen + landscape lock and page gestures on phones
// ============================================================

import Phaser from 'phaser';

/** True on devices with a touch screen (works before the game exists). */
export function isTouchScreen(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.maxTouchPoints > 0 || (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
}

/** True while the window is taller than wide. */
export function isPortrait(): boolean {
  return typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
}

let blocked = false;

/** True while a touch device is held upright: the «Gira el teléfono» notice covers the game. */
export function orientationBlocked(): boolean { return blocked; }

/** Asks Android to keep landscape. iOS has no orientation lock: the rejection is ignored. */
export function lockLandscape(): void {
  const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  try {
    void orientation?.lock?.('landscape')?.catch(() => undefined);
  } catch { /* not supported */ }
}

/** Enters fullscreen (from a tap or key) and, where possible, locks landscape. */
export function enterFullscreen(game: Phaser.Game): void {
  if (!game.scale.isFullscreen) game.scale.startFullscreen();
}

export function toggleFullscreen(game: Phaser.Game): void {
  if (game.scale.isFullscreen) game.scale.stopFullscreen(); else enterFullscreen(game);
}

/**
 * Shows the rotate notice when a touch device is upright, locks landscape on every fullscreen
 * entry and stops the page from zooming or scrolling under the fingers.
 */
export function installMobileShell(game: Phaser.Game): void {
  const overlay = document.getElementById('rotate-overlay');
  const update = () => {
    blocked = isTouchScreen() && isPortrait();
    if (overlay) overlay.hidden = !blocked;
    document.body.classList.toggle('portrait-touch', blocked);
    if (blocked) game.events.emit('orientation-blocked');
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  screen.orientation?.addEventListener?.('change', update);

  document.getElementById('rotate-fullscreen')?.addEventListener('click', () => enterFullscreen(game));
  game.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, lockLandscape);

  // iOS only starts Web Audio inside a touch handler. Phaser unlocks it on the first touch; this also
  // brings it back after iOS suspends or interrupts it (a call, another app, the screen locking).
  const wakeAudio = () => {
    const context = (game.sound as Phaser.Sound.WebAudioSoundManager).context;
    if (context && context.state !== 'running' && context.state !== 'closed') void context.resume().catch(() => undefined);
  };
  document.addEventListener('touchend', wakeAudio, { passive: true });
  document.addEventListener('pointerup', wakeAudio, { passive: true });

  // iOS Safari ignores user-scalable=no: block pinch and double-tap zoom by hand.
  const stop = (event: Event) => event.preventDefault();
  document.addEventListener('gesturestart', stop);
  document.addEventListener('dblclick', stop);
  document.addEventListener('touchmove', event => { if (event.touches.length > 1) event.preventDefault(); }, { passive: false });
}
