// ============================================================
// RematchBar — Post-match quick actions (Revancha / Cambiar / Menú) with gentle auto-return
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { playUiSound } from '../config/characters';
import { hardShadow } from './PanelChrome';
import { isTouchDevice } from './TouchControls';
import { FONT_IMPACT, FONT_UI } from './fonts';
import { C, CSS } from './theme';

export interface RematchActions {
  onRematch: () => void;
  onSelect: () => void;
  onMenu: () => void;
  /** Optional slow-motion K.O. replay callback; pauses auto-menu timer until `resume()` fires. */
  onReplay?: (resume: () => void) => void;
  /** Optional short summary line shown above the buttons (e.g. «2 – 0 · K.O.»). */
  summary?: string;
  /** Auto-return delay (ms) if the player presses nothing (keeps arcade/test flow brisk). */
  autoMenuMs?: number;
}

/**
 * Displays a clean Arica arcade bar along the bottom edge once a local match finishes:
 * instant 1-click/Enter Rematch, Change Fighters, or Menu, plus a subtle countdown back to Menu.
 */
export function showRematchBar(scene: Phaser.Scene, actions: RematchActions): { destroy(): void } {
  const W = GAME_CONFIG.WIDTH;
  const touch = isTouchDevice(scene.game);
  const autoMs = actions.autoMenuMs ?? 4200;
  const container = scene.add.container(0, 0).setScrollFactor(0).setDepth(240).setName('rematch-bar');
  let done = false;
  let paused = false;
  let remainingMs = autoMs;

  const finish = (cb: () => void) => {
    if (done) return;
    done = true;
    cleanup();
    playUiSound(scene, 'menu-whoosh', 0.45);
    cb();
  };

  const panelH = touch ? 132 : 112;
  const panelY = GAME_CONFIG.HEIGHT - panelH / 2 - 14;
  const hasReplay = !!actions.onReplay;
  const panelW = touch ? (hasReplay ? 1140 : 1020) : (hasReplay ? 1020 : 880);
  hardShadow(scene, W / 2, panelY, panelW, panelH, 6).forEach(s => container.add(s));
  container.add(scene.add.rectangle(W / 2, panelY, panelW, panelH, C.ink, 0.92).setStrokeStyle(2, C.gold, 0.9));
  container.add(scene.add.rectangle(W / 2, panelY - panelH / 2 + 3, panelW - 4, 5, C.primary, 1));

  const countdown = scene.add.text(W / 2, panelY - panelH / 2 + 20, '', {
    fontFamily: FONT_UI, fontSize: '14px', fontStyle: 'bold', color: CSS.gold,
  }).setOrigin(0.5);
  const refreshCountdown = () => {
    const secs = Math.max(1, Math.ceil(remainingMs / 1000));
    const prefix = actions.summary ? `${actions.summary}   ·   ` : '';
    countdown.setText(`${prefix}Volviendo al menú en ${secs} s…`);
  };
  refreshCountdown();
  container.add(countdown);

  const btnH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 50;
  const btnY = panelY + (touch ? 14 : 16);
  const triggerReplay = () => {
    if (done || paused || !actions.onReplay) return;
    paused = true;
    container.setVisible(false);
    playUiSound(scene, 'menu-whoosh', 0.45);
    actions.onReplay(() => {
      if (done) return;
      paused = false;
      remainingMs = Math.max(remainingMs, 3500);
      refreshCountdown();
      container.setVisible(true);
    });
  };
  const defs: { w: number; label: string; name: string; primary?: boolean; action: () => void }[] = [
    { w: touch ? 280 : 244, label: 'REVANCHA (Enter)', name: 'rematch-again', primary: true, action: () => finish(actions.onRematch) },
    ...(actions.onReplay ? [{ w: touch ? 236 : 210, label: '↻ Repetir K.O. (R)', name: 'rematch-replay', action: triggerReplay }] : []),
    { w: touch ? 290 : 254, label: 'Cambiar luchadores', name: 'rematch-select', action: () => finish(actions.onSelect) },
    { w: touch ? 210 : 186, label: 'Menú (Esc)', name: 'rematch-menu', action: () => finish(actions.onMenu) },
  ];
  const gap = 18;
  const totalW = defs.reduce((s, d) => s + d.w, 0) + gap * (defs.length - 1);
  let x = (W - totalW) / 2;
  for (const d of defs) {
    const cx = x + d.w / 2;
    const bg = scene.add.rectangle(cx, btnY, d.w, btnH, d.primary ? C.primary : 0x1c2230, d.primary ? 1 : 0.95)
      .setStrokeStyle(2, d.primary ? C.gold : C.ivory, d.primary ? 1 : 0.72)
      .setName(d.name).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setStrokeStyle(3, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(2, d.primary ? C.gold : C.ivory, d.primary ? 1 : 0.72));
    bg.on('pointerdown', d.action);
    const txt = scene.add.text(cx, btnY, d.label, {
      fontFamily: d.primary ? FONT_IMPACT : FONT_UI,
      fontSize: d.primary ? '24px' : '18px',
      fontStyle: d.primary ? 'normal' : 'bold',
      color: d.primary ? CSS.white : CSS.ivory,
    }).setOrigin(0.5);
    container.add([bg, txt]);
    x += d.w + gap;
  }

  // Keyboard shortcuts while the rematch bar is open
  const onKey = (event: KeyboardEvent) => {
    if (done || paused || event.repeat) return;
    if (event.code === 'Enter' || event.code === 'Space') { event.preventDefault(); finish(actions.onRematch); }
    else if (event.code === 'KeyR' && actions.onReplay) { event.preventDefault(); triggerReplay(); }
    else if (event.code === 'Escape') { event.preventDefault(); finish(actions.onMenu); }
  };
  scene.input.keyboard?.on('keydown', onKey);

  // Subtle entrance
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    container.setAlpha(0).setY(28);
    scene.tweens.add({ targets: container, alpha: 1, y: 0, duration: 240, ease: 'Cubic.easeOut' });
  }

  const tick = scene.time.addEvent({
    delay: 250,
    loop: true,
    callback: () => {
      if (paused) return;
      remainingMs -= 250;
      if (remainingMs <= 0) { finish(actions.onMenu); return; }
      refreshCountdown();
    },
  });

  const cleanup = () => {
    tick.remove();
    scene.input.keyboard?.off('keydown', onKey);
    if (container.scene) container.destroy();
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  return { destroy: cleanup };
}
