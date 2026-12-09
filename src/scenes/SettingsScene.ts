// ============================================================
// SettingsScene — Audio and display options
// ============================================================

import Phaser from 'phaser';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { toggleFullscreen } from '../systems/MobileShell';
import { GAME_CONFIG } from '../config/gameConfig';
import { isTouchDevice } from '../ui/TouchControls';
import { canVibrate, DeviceSettings, MovePad, loadDeviceSettings, saveDeviceSettings, stepOption, vibrate } from '../systems/DeviceSettings';

const TOUCH = GAME_CONFIG.TOUCH;
import { FONT_UI, FONT_IMPACT } from '../ui/fonts';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { C, CSS } from '../ui/theme';

/** Choices of the on-screen movement control, in the order the row cycles through them. */
const MOVE_PADS: readonly { label: string; movePad: MovePad; floatingJoystick: boolean }[] = [
  { label: 'Joystick', movePad: 'joystick', floatingJoystick: false },
  { label: 'Joystick flotante', movePad: 'joystick', floatingJoystick: true },
  { label: 'Cruceta', movePad: 'dpad', floatingJoystick: false },
];

/** Tabs of the settings screen; each row names its page. */
const PAGES = ['Pantalla y audio', 'Música y teclas', 'Táctil y calidad'] as const;

type Row = {
  label: string;
  /** Index in PAGES; «Volver» has none and is always visible. */
  page?: number;
  value: () => string;
  /** Fill of the level bar, 0–1, for rows adjusted with ← →. */
  level?: () => number;
  adjust?: (direction: number) => void;
  activate?: () => void;
};

/** Configuración: fullscreen, music on/off, music volume and overall volume. */
export class SettingsScene extends Phaser.Scene {
  private selectedIndex = 0;
  private returnData: Record<string, unknown> = {};
  private rows: Row[] = [];
  private device: DeviceSettings = loadDeviceSettings();
  private page = 0;
  private pages: { container: Phaser.GameObjects.Container; tab: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }[] = [];
  private rowObjects: { bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text; value: Phaser.GameObjects.Text;
    bar?: Phaser.GameObjects.Rectangle; barBack?: Phaser.GameObjects.Rectangle }[] = [];

  constructor() { super({ key: 'SettingsScene' }); }

  init(data: Record<string, unknown>): void {
    this.returnData = { ...(data ?? {}) };
    delete this.returnData.selectionPhase;
    this.selectedIndex = 0;
    this.page = 0;
    this.device = loadDeviceSettings();
    this.rowObjects = [];
  }

  create(): void {
    isolateSceneKeyboard(this);
    const audio = GameAudio.for(this);
    audio.play('music-menu');
    this.rows = [
      {
        label: 'Pantalla completa',
        page: 0,
        value: () => this.scale.isFullscreen ? 'Sí' : 'No',
        activate: () => this.toggleFullscreen(),
        adjust: () => this.toggleFullscreen(),
      },
      {
        label: 'Música',
        page: 0,
        value: () => audio.muted ? 'Apagada' : 'Activada',
        activate: () => audio.toggle(),
        adjust: () => audio.toggle(),
      },
      {
        label: 'Volumen de la música',
        page: 0,
        value: () => `${Math.round(audio.volume / 0.7 * 100)}%`,
        level: () => audio.volume / 0.7,
        adjust: direction => audio.changeVolume(direction * 0.07),
      },
      {
        label: 'Volumen general',
        page: 0,
        value: () => `${Math.round(audio.masterVolume * 100)}%`,
        level: () => audio.masterVolume,
        adjust: direction => { audio.changeMasterVolume(direction * 0.1); this.sound.play('hit-light', { volume: 0.5 }); },
      },
      {
        label: 'Volumen de efectos',
        page: 0,
        value: () => `${Math.round(audio.sfxVolume * 100)}%`,
        level: () => audio.sfxVolume,
        adjust: direction => { audio.changeSfxVolume(direction * 0.1); this.sound.play('hit-heavy', { volume: 0.6 }); },
      },
      {
        label: 'Volumen del locutor',
        page: 0,
        value: () => `${Math.round(audio.announcerVolume * 100)}%`,
        level: () => audio.announcerVolume,
        adjust: direction => { audio.changeAnnouncerVolume(direction * 0.1); this.sound.play('announcer-fight'); },
      },
      {
        label: 'Música del menú',
        page: 1,
        value: () => audio.menuTrack === 'cinturao' ? 'Cinturão de Elite' : 'Original',
        activate: () => audio.toggleMenuTrack(),
        adjust: () => audio.toggleMenuTrack(),
      },
      {
        label: 'Música de combate',
        page: 1,
        value: () => audio.fightTrack === 'hardline' ? 'Hardline Beatdown' : 'Original',
        activate: () => audio.toggleFightTrack(),
        adjust: () => audio.toggleFightTrack(),
      },
      {
        label: 'Teclas de J1 y J2',
        page: 1,
        value: () => 'Cambiar ›',
        activate: () => this.scene.start('ControlsScene', this.returnData),
      },
      // Touch buttons and vibration (saved per device).
      {
        label: 'Tamaño de los botones táctiles',
        page: 2,
        value: () => `${Math.round(this.device.touchScale * 100)} %`,
        level: () => (this.device.touchScale - TOUCH.SCALES[0]) / (TOUCH.SCALES[TOUCH.SCALES.length - 1] - TOUCH.SCALES[0]),
        adjust: direction => { this.device = saveDeviceSettings({ touchScale: stepOption(TOUCH.SCALES, this.device.touchScale, direction) }); },
      },
      {
        label: 'Opacidad de los botones',
        page: 2,
        value: () => `${Math.round(this.device.touchAlpha * 100)} %`,
        level: () => this.device.touchAlpha,
        adjust: direction => { this.device = saveDeviceSettings({ touchAlpha: stepOption(TOUCH.OPACITIES, this.device.touchAlpha, direction) }); },
      },
      {
        label: 'Modo zurdo (movimiento a la derecha)',
        page: 2,
        value: () => this.device.leftHanded ? 'Sí' : 'No',
        activate: () => { this.device = saveDeviceSettings({ leftHanded: !this.device.leftHanded }); },
        adjust: () => { this.device = saveDeviceSettings({ leftHanded: !this.device.leftHanded }); },
      },
      {
        // Joystick fijo → joystick flotante (sigue al pulgar) → cruceta, and around.
        label: 'Control de movimiento',
        page: 2,
        value: () => MOVE_PADS[this.movePadIndex()].label,
        activate: () => this.stepMovePad(1),
        adjust: direction => this.stepMovePad(direction),
      },
      {
        label: 'Vibración al golpear',
        page: 2,
        value: () => !canVibrate() ? (this.device.vibration ? 'Sí · sin soporte aquí' : 'No · sin soporte aquí') : this.device.vibration ? 'Sí' : 'No',
        activate: () => { this.device = saveDeviceSettings({ vibration: !this.device.vibration }); if (this.device.vibration) vibrate(40, this.device); },
        adjust: () => { this.device = saveDeviceSettings({ vibration: !this.device.vibration }); if (this.device.vibration) vibrate(40, this.device); },
      },
      {
        label: 'Calidad gráfica',
        page: 2,
        value: () => this.device.quality === 'high' ? 'Alta' : 'Rendimiento',
        activate: () => this.toggleQuality(),
        adjust: () => this.toggleQuality(),
      },
      { label: 'Volver', value: () => '', activate: () => this.back() },
    ];

    drawArcadeBackdrop(this, 0.8);
    const touch = isTouchDevice(this.game);
    this.add.text(64, 28, 'CONFIGURACIÓN', { fontFamily: FONT_IMPACT, fontSize: '52px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6 });
    this.add.text(68, 92, touch ? 'Toca una pestaña y luego la fila; − y + ajustan. Se guarda solo.' : 'Pantalla, audio, teclas y celular. Los cambios se guardan solos.', {
      fontFamily: FONT_UI, fontSize: '18px', fontStyle: 'bold', color: CSS.gold,
    });

    // Rows live on pages (tabs) so every row can be tall enough for a thumb; arrow keys still walk
    // through all of them in order and the page follows the selected row.
    const rowH = touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 58, pitch = rowH + 10, firstY = touch ? 244 : 254;
    const backIndex = this.rows.length - 1;
    this.pages = PAGES.map((title, page) => {
      const container = this.add.container(0, 0);
      const x = 96 + page * 336;
      hardShadow(this, x + 160, 170, 320, rowH, 4);
      const tab = this.add.rectangle(x, 170, 320, rowH, C.ink, 0.86).setOrigin(0, 0.5).setName(`settings-tab-${page}`)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(x + 160, 170, title, { fontFamily: FONT_UI, fontSize: '19px', fontStyle: 'bold', color: CSS.ivory }).setOrigin(0.5);
      tab.on('pointerdown', () => { this.selectedIndex = this.rows.findIndex(row => row.page === page); this.refresh(); });
      return { container, tab, label };
    });
    const slot = new Map<number, number>();
    this.rows.forEach((row, i) => {
      const back = i === backIndex;
      const n = slot.get(row.page ?? -1) ?? 0; slot.set(row.page ?? -1, n + 1);
      // «Volver» sits in the top-right corner, outside the pages.
      const y = back ? 64 : firstY + n * pitch, left = back ? 996 : 96, width = back ? 220 : 1088;
      const h = back ? Math.max(rowH, 56) : rowH;
      if (back) hardShadow(this, left + width / 2, y, width, h, 4);
      const bg = this.add.rectangle(left, y, width, h, back ? C.primary : C.ink, back ? 0.96 : 0.76).setOrigin(0, 0.5)
        .setName(`settings-row-${i}`).setInteractive({ useHandCursor: true });
      const label = this.add.text(back ? left + width / 2 : 120, y, back ? '‹  Volver' : row.label, {
        fontFamily: back ? FONT_IMPACT : FONT_UI, fontSize: back ? '25px' : '21px', fontStyle: back ? 'normal' : 'bold', color: CSS.ivory,
      }).setOrigin(back ? 0.5 : 0, 0.5);
      const value = this.add.text(row.level ? 760 : 1160, y, '', {
        fontFamily: FONT_UI, fontSize: '21px', fontStyle: 'bold', color: CSS.tertiary,
      }).setOrigin(1, 0.5);
      const objects: (typeof this.rowObjects)[number] = { bg, label, value };
      const parts: Phaser.GameObjects.GameObject[] = [bg, label, value];
      if (row.level) {
        objects.barBack = this.add.rectangle(780, y, 150, 10, 0x262934).setOrigin(0, 0.5).setStrokeStyle(1, C.ivory, 0.25);
        objects.bar = this.add.rectangle(780, y, 150, 10, C.tertiary).setOrigin(0, 0.5);
        parts.push(objects.barBack, objects.bar,
          this.smallButton(1012, y, rowH, '−', `settings-minus-${i}`, () => { this.selectedIndex = i; row.adjust!(-1); this.refresh(); }),
          this.smallButton(1012 + rowH + 16, y, rowH, '+', `settings-plus-${i}`, () => { this.selectedIndex = i; row.adjust!(1); this.refresh(); }));
      }
      bg.on('pointerover', () => { this.selectedIndex = i; this.refresh(); });
      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.selectedIndex = i;
        if (row.activate) row.activate();
        else if (row.adjust) row.adjust(pointer.x > 900 ? 1 : -1);
        this.refresh();
      });
      if (row.page !== undefined) this.pages[row.page].container.add(parts);
      this.rowObjects.push(objects);
    });

    if (!touch) this.add.text(640, 696, '↑ ↓  Elegir     ← →  Ajustar     Enter  Cambiar     Esc  Volver', {
      fontFamily: FONT_UI, fontSize: '15px', color: '#d8d2cc',
    }).setOrigin(0.5);

    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat || name === 'LEFT' || name === 'RIGHT' || name === 'A' || name === 'D') action();
    });
    for (const k of ['UP', 'W']) key(k, () => this.navigate(-1));
    for (const k of ['DOWN', 'S']) key(k, () => this.navigate(1));
    for (const k of ['LEFT', 'A']) key(k, () => { this.rows[this.selectedIndex].adjust?.(-1); this.refresh(); });
    for (const k of ['RIGHT', 'D']) key(k, () => { this.rows[this.selectedIndex].adjust?.(1); this.refresh(); });
    for (const k of ['ENTER', 'SPACE']) key(k, () => { this.rows[this.selectedIndex].activate?.(); this.refresh(); });
    key('ESC', () => this.back());
    key('F11', () => this.toggleFullscreen());

    const refresh = () => this.refresh();
    this.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
    this.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
    this.game.events.on('music-settings', refresh);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.ENTER_FULLSCREEN, refresh);
      this.scale.off(Phaser.Scale.Events.LEAVE_FULLSCREEN, refresh);
      this.game.events.off('music-settings', refresh);
    });
    this.refresh();
  }

  /** Square − / + button as tall as the row. */
  private smallButton(x: number, y: number, size: number, text: string, name: string, action: () => void): Phaser.GameObjects.Text {
    return this.add.text(x, y, text, {
      fontFamily: FONT_UI, fontSize: '28px', fontStyle: 'bold', color: CSS.ivory, backgroundColor: '#242733',
      fixedWidth: size, fixedHeight: size, align: 'center', padding: { x: 0, y: (size - 36) / 2 },
    }).setOrigin(0, 0.5).setName(name).setInteractive({ useHandCursor: true }).on('pointerdown', action);
  }

  private navigate(delta: number): void {
    this.selectedIndex = (this.selectedIndex + delta + this.rows.length) % this.rows.length;
    this.refresh();
  }

  private refresh(): void {
    const page = this.rows[this.selectedIndex].page;
    // «Volver» keeps the page that was on screen.
    if (page !== undefined) this.page = page;
    this.pages.forEach((p, i) => {
      const on = i === this.page;
      p.container.setVisible(on);
      p.tab.setFillStyle(on ? C.primary : C.ink, on ? 0.98 : 0.84).setStrokeStyle(on ? 2.5 : 1.5, on ? C.gold : C.ivory, on ? 1 : 0.35);
      p.label.setColor(on ? CSS.white : '#d2ccc6');
    });
    const backIndex = this.rows.length - 1;
    this.rows.forEach((row, i) => {
      const o = this.rowObjects[i]; if (!o) return;
      const selected = i === this.selectedIndex, back = i === backIndex;
      o.bg.setFillStyle(back ? (selected ? C.primary : C.ink) : C.ink, selected ? 0.96 : 0.72);
      o.bg.setStrokeStyle(selected ? 2.5 : 1.5, selected ? C.gold : back ? C.ivory : C.ivory, selected ? 1 : back ? 0.65 : 0.2);
      o.label.setColor(back ? (selected ? CSS.white : CSS.ivory) : selected ? CSS.gold : CSS.ivory);
      o.value.setColor(selected ? CSS.tertiary : '#c9d7e0').setText(row.value());
      if (o.bar && row.level) {
        o.bar.setFillStyle(selected ? C.gold : C.tertiary);
        o.bar.setDisplaySize(Math.max(1, 150 * Phaser.Math.Clamp(row.level(), 0, 1)), 10);
      }
    });
  }

  /** Which of MOVE_PADS the saved settings describe. */
  private movePadIndex(): number {
    if (this.device.movePad === 'dpad') return 2;
    return this.device.floatingJoystick ? 1 : 0;
  }

  /** Joystick → joystick flotante → cruceta, wrapping around in both directions. */
  private stepMovePad(direction: number): void {
    const next = MOVE_PADS[(this.movePadIndex() + Math.sign(direction || 1) + MOVE_PADS.length) % MOVE_PADS.length];
    this.device = saveDeviceSettings({ movePad: next.movePad, floatingJoystick: next.floatingJoystick });
  }

  /** «Alta» ↔ «Rendimiento»; the menu and the next fight use it. */
  private toggleQuality(): void {
    this.device = saveDeviceSettings({ quality: this.device.quality === 'high' ? 'performance' : 'high' });
  }

  private toggleFullscreen(): void { toggleFullscreen(this.game); }

  private back(): void { this.scene.start('MenuScene', this.returnData); }
}
