import Phaser from 'phaser';
import { CpuDifficulty, GAME_CONFIG, GameMode, normalizeDifficulty, normalizeMode } from '../config/gameConfig';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { SpriteSheetOptions } from '../animation/SpriteSheetLoader';
import { GameAudio } from '../systems/GameAudio';
import { toggleFullscreen } from '../systems/MobileShell';
import { performanceMode } from '../systems/DeviceSettings';
import { isTouchDevice } from '../ui/TouchControls';
import { FighterChoice, FIGHTER_ROSTER, normalizeChoice, RosterEntry } from '../config/roster';
import { manifestKey, menuArtKey, playUiSound } from '../config/characters';
import { EmberField, GodRays, GroundPulse, Title3D } from '../ui/menu/MenuEffects';
import { CLASSIC_CARD_KEY, drawMenuIcon, drawSlantedPlate, ensureModeCardTextures, LOCURA_CARD_KEY } from '../ui/menu/ModeCardsArt';
import { FONT_UI, FONT_IMPACT, FONT_NAME } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

interface MenuManifest {
  assetPath: string;
  animations: Record<string, string[]>;
  spriteSheet?: SpriteSheetOptions;
}

const HERO_X = 970, HERO_FOOT = 650, HERO_W = 400, HERO_H = 600;
/** Where the painted sun sits relative to the centre of the coast image. */
const SUN_OFFSET = { x: 128, y: -72 };
/** How long each fighter stays on the title screen before the next one turns in. */
const SHOWCASE_INTERVAL = 6500;
/** Consumed once per page load so returning from a room to MenuScene does not auto-rejoin. */
let consumedRoomInvite = false;

/**
 * Animated Arica title scene with a 3D look: a cinematic intro (camera dolly, title slam,
 * the fighter turning into place), perspective embers, sun rays and an extruded title.
 * Art responds to the pointer; the menu rows never move sideways so they stay easy to hit.
 */
export class MenuScene extends Phaser.Scene {
  private manifest!: MenuManifest;
  private selectedIndex = 0;
  private selectedStageIndex = 0;
  private mode: GameMode = 'cpu';
  private difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
  private rows: Phaser.GameObjects.Container[] = [];
  private menuItems: Phaser.GameObjects.Text[] = [];
  private menuSubs: Phaser.GameObjects.Text[] = [];
  private rowPlates: Phaser.GameObjects.Graphics[] = [];
  private rowHits: Phaser.GameObjects.Rectangle[] = [];
  private modeChevron!: Phaser.GameObjects.Graphics;
  private modeDrawer!: Phaser.GameObjects.Container;
  private modeCardFrames: Phaser.GameObjects.Rectangle[] = [];
  modeOpen = false;
  modeChoice: 0 | 1 = 0;
  private coast!: Phaser.GameObjects.Image;
  /** A perspective plane in WebGL (so it can turn in 3D), a flat image in Canvas. */
  private hero!: Phaser.GameObjects.Plane | Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Ellipse;
  private title!: Title3D;
  private rays!: GodRays;
  private embersBack!: EmberField;
  private embersFront!: EmberField;
  private pulse!: GroundPulse;
  private cursor!: Phaser.GameObjects.Rectangle;
  /** Values the intro tweens toward zero; positionArt adds them on top of the parallax. */
  private intro = { spin: 0, rise: 0 };
  /** Roster in random order; the title screen cycles through it. */
  private showcase: RosterEntry[] = [];
  private showcaseIndex = 0;
  private heroTexts: Phaser.GameObjects.Text[] = [];
  private swapping = false;
  private introDone = false;
  private leaving = false;
  private pointerX = 0;
  private pointerY = 0;
  private viewX = 0;
  private viewY = 0;
  private elapsed = 0;
  private reducedMotion = false;
  private playerChoice = normalizeChoice();
  private opponentChoice = normalizeChoice(undefined, 'amethyst');

  // Mode picker expands in place (Clásico / Locura); audio & fullscreen live in Configuración.
  private get options(): { label: string; sub: string; icon: 'swords' | 'arcade' | 'gear' | 'stats'; action: () => void }[] {
    return [
      { label: 'Elegir modo', sub: 'Clásico 1v1 · Locura (2–6) · Práctica · En red', icon: 'swords', action: () => this.activateModeRow() },
      { label: 'MODO ARCADE', sub: 'Escalera de rivales, jefe final y créditos', icon: 'arcade', action: () => this.goTo('ArcadeScene') },
      { label: 'CONFIGURACIÓN', sub: 'Audio, pantalla completa, teclas y controles táctiles', icon: 'gear', action: () => this.goTo('SettingsScene') },
      { label: 'ESTADÍSTICAS', sub: 'Victorias, mejor combo, arcade, Caída Libre y red', icon: 'stats', action: () => this.goTo('StatsScene') },
    ];
  }

  constructor() { super({ key: 'MenuScene' }); }

  init(data: { manifest?: MenuManifest; stageIndex?: number; mode?: string; difficulty?: string; playerChoice?: FighterChoice; opponentChoice?: FighterChoice }): void {
    this.manifest = data?.manifest ?? this.cache.json.get(manifestKey(FIGHTER_ROSTER[0].id));
    this.selectedStageIndex = data?.stageIndex ?? this.selectedStageIndex;
    this.mode = data?.mode ? normalizeMode(data.mode) : this.mode;
    this.difficulty = normalizeDifficulty(data?.difficulty ?? this.difficulty);
    this.playerChoice = normalizeChoice(data?.playerChoice ?? this.playerChoice);
    this.opponentChoice = normalizeChoice(data?.opponentChoice ?? this.opponentChoice, 'amethyst');
    this.selectedIndex = 0;
    this.modeOpen = false;
    this.modeChoice = 0;
    this.rows = []; this.menuItems = []; this.menuSubs = []; this.rowPlates = []; this.rowHits = []; this.modeCardFrames = [];
    this.pointerX = 0; this.pointerY = 0; this.viewX = 0; this.viewY = 0; this.elapsed = 0;
    this.intro = { spin: 0, rise: 0 }; this.introDone = false; this.leaving = false;
    this.showcase = Phaser.Utils.Array.Shuffle([...FIGHTER_ROSTER]);
    this.showcaseIndex = 0; this.swapping = false;
  }
  /** Fighter currently shown on the title screen. */
  get featured(): RosterEntry { return this.showcase[this.showcaseIndex]; }

  create(): void {
    isolateSceneKeyboard(this);
    // Direct invite link (?room=XXXX): jump straight into LobbyScene and join automatically.
    if (!consumedRoomInvite) {
      consumedRoomInvite = true;
      const room = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
      if (room && /^[A-Z0-9]{4}$/.test(room)) {
        this.scene.start('LobbyScene', {
          manifest: this.manifest, stageIndex: this.selectedStageIndex, mode: this.mode, difficulty: this.difficulty,
          playerChoice: this.playerChoice, opponentChoice: this.opponentChoice,
          setup: { kind: 'classic', where: 'lan', humans: 2, fighters: 2 },
          autoJoin: room,
        });
        return;
      }
    }
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.drawBackground();
    const credit = this.add.text(68, 35, 'Creado por Jorell', { fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.ink }).setDepth(10);
    this.title = new Title3D(this, 62, 69, ['FIGHTER', 'FAMILY'], 10, { side: [C.ink, C.primaryDeep], face: [C.cream, C.primary], shine: !performanceMode() });
    const tagline = this.add.text(67, 278, 'Arica es tu escenario.', {
      fontFamily: FONT_UI, fontSize: '22px', fontStyle: 'bold', color: CSS.primary, stroke: CSS.ivory, strokeThickness: 4,
    }).setDepth(10);
    const heroTexts = this.createHero();
    this.buildMenu();
    if (this.touchLayout) this.addFullscreenButton();
    // No footer and no key hints on the title screen (Jorell).
    const hints: Phaser.GameObjects.Text[] = [];
    // «Rendimiento» (default on phones): fewer embers and no shader sweeps.
    const lite = performanceMode(), quality = GAME_CONFIG.QUALITY;
    this.embersBack = new EmberField(this, lite ? quality.MENU_EMBERS_BACK : 70, 3, 1.4, 3.2);
    this.embersFront = new EmberField(this, lite ? quality.MENU_EMBERS_FRONT : 22, 14, 0.45, 1.3);
    this.pulse = new GroundPulse(this, 3);
    this.positionArt();
    if (this.reducedMotion) this.skipIntro(); else this.playIntro(credit, tagline, heroTexts, hints);
    this.time.addEvent({ delay: SHOWCASE_INTERVAL, loop: true, callback: () => this.nextFighter() });
    GameAudio.for(this).play('music-menu');

    for (const key of ['UP', 'W']) this.input.keyboard!.on('keydown-' + key, () => this.navigate(-1));
    for (const key of ['DOWN', 'S']) this.input.keyboard!.on('keydown-' + key, () => this.navigate(1));
    for (const key of ['LEFT', 'A']) this.input.keyboard!.on('keydown-' + key, () => {
      if (this.modeOpen && this.selectedIndex === 0) this.selectModeCard(0);
    });
    for (const key of ['RIGHT', 'D']) this.input.keyboard!.on('keydown-' + key, () => {
      if (this.modeOpen && this.selectedIndex === 0) this.selectModeCard(1);
    });
    for (const key of ['ENTER', 'SPACE']) this.input.keyboard!.on('keydown-' + key, (event: KeyboardEvent) => {
      if (!event.repeat) this.options[this.selectedIndex]?.action();
    });
    this.input.keyboard!.on('keydown-ESC', (event: KeyboardEvent) => {
      if (!event.repeat && this.modeOpen) this.setModeOpen(false);
    });
    this.input.keyboard!.on('keydown-H', (event: KeyboardEvent) => {
      if (!event.repeat) this.goTo('TutorialScene');
    });
    this.input.keyboard!.on('keydown-F11', () => this.toggleFullscreen());
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const refreshMotion = () => {
      this.reducedMotion = media.matches;
      if (this.reducedMotion) { this.skipIntro(); this.viewX = 0; this.viewY = 0; this.elapsed = 0; this.positionArt(); }
      this.setAmbientMotion(!this.reducedMotion);
    };
    refreshMotion(); media.addEventListener('change', refreshMotion);
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.pointerX = Phaser.Math.Clamp((pointer.x - 640) / 640, -1, 1);
      this.pointerY = Phaser.Math.Clamp((pointer.y - 360) / 360, -1, 1);
    });
    this.input.on('gameout', () => { this.pointerX = 0; this.pointerY = 0; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { media.removeEventListener('change', refreshMotion); this.pulse.stop(); });
  }

  private drawBackground(): void {
    this.coast = this.add.image(640, 360, 'menu_arica_coast').setName('menu-coast').setDisplaySize(1324, 745);
    this.rays = new GodRays(this, 1);
    if (!this.textures.exists('menu_arica_shade')) {
      const texture = this.textures.createCanvas('menu_arica_shade', 1280, 720)!;
      const ctx = texture.context;
      const shade = ctx.createLinearGradient(0, 0, 1120, 0);
      // A wash of ivory glass on the left, where the title and the menu sit.
      shade.addColorStop(0, 'rgba(253,251,247,0.62)');
      shade.addColorStop(0.46, 'rgba(253,251,247,0.42)');
      shade.addColorStop(0.72, 'rgba(253,251,247,0.08)');
      shade.addColorStop(1, 'rgba(253,251,247,0)');
      ctx.fillStyle = shade; ctx.fillRect(0, 0, 1280, 720);
      const vignette = ctx.createLinearGradient(0, 540, 0, 720);
      vignette.addColorStop(0, 'rgba(18,17,20,0)'); vignette.addColorStop(1, 'rgba(18,17,20,0.35)');
      ctx.fillStyle = vignette; ctx.fillRect(0, 540, 1280, 180);
      texture.refresh();
    }
    this.add.image(640, 360, 'menu_arica_shade').setDepth(2);
  }

  private createHero(): Phaser.GameObjects.Text[] {
    this.shadow = this.add.ellipse(HERO_X, HERO_FOOT - 9, 310, 28, C.ink, 0.45).setDepth(3);
    const art = menuArtKey(this.featured.id);
    if (this.renderer.type === Phaser.WEBGL) {
      const plane = this.add.plane(HERO_X, HERO_FOOT - HERO_H / 2, art);
      plane.setViewHeight(HERO_H);
      this.hero = plane;
    } else {
      this.hero = this.add.image(HERO_X, HERO_FOOT, art).setOrigin(0.5, 1).setDisplaySize(HERO_W, HERO_H).setFlipX(true);
    }
    this.hero.setName('menu-fighter').setDepth(4);
    // Clicking/tapping the featured 3D hero flips straight to the next roster fighter.
    const heroHit = this.add.rectangle(HERO_X, HERO_FOOT - HERO_H / 2, HERO_W, HERO_H, 0x000000, 0)
      .setDepth(5).setInteractive({ useHandCursor: true });
    heroHit.on('pointerdown', () => this.nextFighter());
    this.heroTexts = [
      this.add.text(650, 123, '', {
        // The featured fighter's name in the name face (FONT_NAME), like every fighter name.
        fontFamily: FONT_NAME, fontSize: '62px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
        shadow: { offsetX: 4, offsetY: 4, color: CSS.ink, blur: 0, fill: true, stroke: true },
      }).setDepth(12),
      this.add.text(654, 207, '', {
        fontFamily: FONT_UI, fontSize: '21px', fontStyle: 'bold', color: CSS.ivory, lineSpacing: 3, stroke: CSS.ink, strokeThickness: 4,
      }).setDepth(12),
      this.add.text(654, 583, '', { fontFamily: FONT_UI, fontSize: '21px', fontStyle: 'bold', color: CSS.tertiary, stroke: CSS.ink, strokeThickness: 4 }).setDepth(13),
      this.add.text(654, 617, '', { fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 3, wordWrap: { width: 230 } }).setDepth(13),
    ];
    this.describeFeatured();
    return this.heroTexts;
  }

  private describeFeatured(): void {
    const fighter = this.featured;
    const [name, motto, power, blurb] = this.heroTexts;
    name.setText(fighter.name.toUpperCase());
    motto.setText(fighter.motto);
    power.setText(fighter.power);
    blurb.setText(fighter.description.replace(/\n/g, ' '));
    if (this.hero.texture.key !== menuArtKey(fighter.id)) this.hero.setTexture(menuArtKey(fighter.id));
  }

  /** Turns the current fighter away in 3D and brings the next one of the shuffled roster in. */
  nextFighter(): void {
    if (this.leaving || this.swapping || this.showcase.length < 2) return;
    this.showcaseIndex = (this.showcaseIndex + 1) % this.showcase.length;
    if (this.reducedMotion || !this.introDone) { this.describeFeatured(); return; }
    this.swapping = true;
    playUiSound(this, 'menu-whoosh', 0.35);
    this.tweens.add({ targets: this.heroTexts, alpha: 0, duration: 220 });
    this.tweens.add({
      targets: this.intro, spin: Math.PI / 2, duration: 280, ease: 'Cubic.easeIn',
      onComplete: () => {
        this.describeFeatured();
        this.intro.spin = -Math.PI / 2;
        this.burst(HERO_X, HERO_FOOT - 20);
        this.tweens.add({ targets: this.intro, spin: 0, duration: 520, ease: 'Back.easeOut', onComplete: () => { this.swapping = false; } });
        this.tweens.add({ targets: this.heroTexts, alpha: 1, duration: 320 });
      },
    });
    if (!(this.hero instanceof Phaser.GameObjects.Plane)) {
      this.tweens.add({ targets: this.hero, alpha: 0, duration: 260, yoyo: true, hold: 40 });
    }
  }

  /** Cinematic entrance, about 1.6 s. Input works from the first frame. */
  private playIntro(credit: Phaser.GameObjects.Text, tagline: Phaser.GameObjects.Text,
    heroTexts: Phaser.GameObjects.Text[], hints: Phaser.GameObjects.Text[]): void {
    const cam = this.cameras.main;
    cam.fadeIn(650, 6, 17, 27);
    cam.setZoom(1.16);
    this.tweens.add({ targets: cam, zoom: 1, duration: 1500, ease: 'Expo.easeOut' });
    // The fighter swings round in 3D and rises into her stance.
    this.intro = { spin: 1.25, rise: 46 };
    this.tweens.add({ targets: this.intro, spin: 0, duration: 1400, delay: 250, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: this.intro, rise: 0, duration: 900, delay: 250, ease: 'Back.easeOut' });
    this.hero.setAlpha(0);
    this.tweens.add({ targets: this.hero, alpha: 1, duration: 600, delay: 250 });
    // Title lines slam in from the screen towards their place, one after the other.
    this.title.lines.forEach((line, i) => {
      line.setScale(2.6).setAlpha(0);
      this.tweens.add({
        targets: line, scale: 1, alpha: 1, duration: 360, delay: 260 + i * 190, ease: 'Quart.easeIn',
        onComplete: () => {
          if (this.leaving) return;
          cam.shake(150, 0.0045 + i * 0.002); this.burst(line.x, line.y);
          playUiSound(this, 'menu-impact', 0.5 + i * 0.2);
        },
      });
    });
    const fadeUp = (targets: Phaser.GameObjects.Text[], delay: number) => targets.forEach((t, i) => {
      const y = t.y; t.setAlpha(0).setY(y + 14);
      this.tweens.add({ targets: t, alpha: 1, y, duration: 450, delay: delay + i * 80, ease: 'Cubic.easeOut' });
    });
    fadeUp([credit], 120);
    fadeUp([tagline], 760);
    fadeUp(heroTexts, 900);
    fadeUp(hints, 1250);
    // Menu rows flip open around their horizontal axis like cards.
    this.rows.forEach((row, i) => {
      row.setScale(1, 0).setAlpha(0);
      this.tweens.add({ targets: row, scaleY: 1, alpha: 1, duration: 420, delay: 820 + i * 110, ease: 'Back.easeOut' });
    });
    this.cursor.setAlpha(0);
    this.tweens.add({ targets: this.cursor, alpha: 1, duration: 300, delay: 1150 });
    this.time.delayedCall(1250, () => { this.introDone = true; this.updateSelection(); });
    this.setAmbientMotion(true);
  }

  /** Jumps straight to the final layout (reduced motion, or motion turned off mid-intro). */
  private skipIntro(): void {
    this.tweens.killAll();
    this.cameras.main.resetFX(); this.cameras.main.setZoom(1);
    this.intro = { spin: 0, rise: 0 }; this.swapping = false;
    this.children.list.forEach(child => {
      const obj = child as Phaser.GameObjects.Components.Alpha & Phaser.GameObjects.GameObject;
      if (obj.name !== 'menu-shine' && typeof obj.setAlpha === 'function' && !this.isEffect(child)) obj.setAlpha(1);
    });
    this.title.lines.forEach(line => line.setScale(1));
    this.rows.forEach(row => row.setScale(1));
    this.introDone = true;
    this.updateSelection();
  }

  private isEffect(child: Phaser.GameObjects.GameObject): boolean {
    return child === this.shadow || child === this.rays?.rays || child === this.rays?.glow || child.name === 'menu-embers'
      || child.name === 'menu-burst' || child.type === 'Ellipse';
  }

  /** Ambient life (embers, rays, floor pulses) only runs when motion is welcome. */
  private setAmbientMotion(on: boolean): void {
    this.embersBack?.setVisible(on); this.embersFront?.setVisible(on);
    this.pulse?.stop();
    if (on) this.pulse.start(() => ({ x: this.shadow.x, y: this.shadow.y }));
  }

  /** A quick ring of sparks where a title line lands. */
  private burst(x: number, y: number): void {
    const flash = this.add.image(x, y, 'menu_sun_glow').setDepth(9).setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.5, 0.18).setAlpha(0.9).setName('menu-burst');
    this.tweens.add({ targets: flash, scaleX: 1.9, scaleY: 0.5, alpha: 0, duration: 420, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
  }

  private rowPositions(open = this.modeOpen): number[] {
    if (this.touchLayout) {
      return open ? [320, 526, 604, 682] : [352, 434, 516, 598];
    }
    return open ? [342, 548, 606, 664] : [362, 438, 502, 566];
  }

  private drawerY(): number {
    return this.touchLayout ? 424 : 446;
  }

  private buildMenu(): void {
    ensureModeCardTextures(this);
    this.rows.forEach(row => row.destroy());
    this.modeDrawer?.destroy();
    this.rows = []; this.menuItems = []; this.menuSubs = []; this.rowPlates = []; this.rowHits = []; this.modeCardFrames = [];
    const positions = this.rowPositions(false);
    const W = 524;
    this.cursor?.destroy();
    this.cursor = this.add.rectangle(52, positions[0], 7, 62, C.primary, 1).setDepth(16).setName('menu-cursor');

    // Expandable mode drawer directly under «Elegir modo» (Clásico vs Locura)
    this.modeDrawer = this.add.container(64, this.drawerY()).setDepth(14).setVisible(false).setName('menu-mode-drawer');
    const drawerH = this.touchLayout ? 124 : 134;
    const drawerBg = this.add.graphics();
    drawerBg.fillStyle(0x0c0e14, 0.72).fillRoundedRect(4, -drawerH / 2 + 4, W - 12, drawerH, 8);
    drawerBg.fillStyle(0x1b2330, 0.94).fillRoundedRect(0, -drawerH / 2, W - 12, drawerH, 8);
    drawerBg.lineStyle(2, 0x5c6f88, 0.85).strokeRoundedRect(0, -drawerH / 2, W - 12, drawerH, 8);
    this.modeDrawer.add(drawerBg);

    const cardDefs: { idx: 0 | 1; key: string; name: string; title: string; sub: string; badge: string; badgeBg: number; badgeColor: string; accent: number; target: string }[] = [
      {
        idx: 0, key: CLASSIC_CARD_KEY, name: 'menu-mode-classic',
        title: 'CLÁSICO', sub: '1v1 · Práctica · Torneo · En red',
        badge: 'Combate Tradicional', badgeBg: 0xd93d26, badgeColor: CSS.white,
        accent: C.primary, target: 'SelectionScene',
      },
      {
        idx: 1, key: LOCURA_CARD_KEY, name: 'menu-mode-locura',
        title: 'LOCURA', sub: 'Caída Libre · Ítems · Eventos',
        badge: '¡Caos Total!', badgeBg: 0xf5c400, badgeColor: CSS.ink,
        accent: C.gold, target: 'CaidaSelectScene',
      },
    ];
    const cardW = 240, cardH = this.touchLayout ? 108 : 114;
    cardDefs.forEach((c, idx) => {
      const cx = idx === 0 ? 128 : W - 140;
      const art = this.add.image(cx, 0, c.key).setDisplaySize(cardW, cardH);
      // Soft dark lower-left scrim so the crisp white title & subtitle pop cleanly over the 3D art
      const scrim = this.add.graphics();
      scrim.fillGradientStyle(0x0c1018, 0x0c1018, 0x0c1018, 0x0c1018, 0.12, 0.0, 0.82, 0.56)
        .fillRect(cx - cardW / 2, -cardH / 2 + 26, cardW, cardH - 26);
      const frame = this.add.rectangle(cx, 0, cardW, cardH, 0x000000, 0)
        .setStrokeStyle(2.5, c.accent, 0.85).setName(c.name).setInteractive({ useHandCursor: true });
      const title = this.add.text(cx - cardW / 2 + 11, 5, c.title, {
        fontFamily: FONT_IMPACT, fontSize: '24px', color: CSS.white, stroke: CSS.ink, strokeThickness: 5,
      }).setOrigin(0, 0.5);
      const sub = this.add.text(cx - cardW / 2 + 11, 24, c.sub, {
        fontFamily: FONT_UI, fontSize: '11.5px', fontStyle: 'bold', color: '#eef4fa', stroke: CSS.ink, strokeThickness: 3,
      }).setOrigin(0, 0.5);
      const pillW = cardW - 36, pillY = cardH / 2 - 12;
      const pill = this.add.rectangle(cx, pillY, pillW, 20, c.badgeBg, 0.98).setStrokeStyle(1.5, C.ink, 0.9);
      const pillTxt = this.add.text(cx, pillY, c.badge, {
        fontFamily: FONT_UI, fontSize: '11.5px', fontStyle: 'bold', color: c.badgeColor,
      }).setOrigin(0.5);
      frame.on('pointerover', () => { this.selectedIndex = 0; this.modeChoice = c.idx; this.updateModeCards(); });
      frame.on('pointerdown', () => { this.modeChoice = c.idx; this.launchModeCard(c.idx); });
      this.modeCardFrames.push(frame);
      this.modeDrawer.add([art, scrim, title, sub, pill, pillTxt, frame]);
    });

    this.options.forEach((option, i) => {
      const row = this.add.container(64, positions[i]).setDepth(15).setData('baseY', positions[i]);
      const rowH = this.rowHeight(i);
      const plate = this.add.graphics();
      const iconG = this.add.graphics();
      drawMenuIcon(iconG, option.icon, 36, 0, i === 0 ? 0xffffff : 0xdbe3ee);
      const hit = this.add.rectangle(0, 0, W, rowH, 0x000000, 0).setOrigin(0, 0.5)
        .setName(`menu-row-${i}`).setInteractive({ useHandCursor: true });
      const text = this.add.text(64, i === 0 ? -9 : -8, option.label, {
        fontFamily: i === 0 ? FONT_IMPACT : FONT_UI,
        fontSize: i === 0 ? '30px' : '19px', fontStyle: i === 0 ? 'normal' : 'bold', color: CSS.white,
      }).setOrigin(0, 0.5);
      const sub = this.add.text(64, i === 0 ? 15 : 12, option.sub, {
        fontFamily: FONT_UI,
        fontSize: i === 0 ? '12.5px' : '11.5px', fontStyle: 'bold', color: i === 0 ? '#fff2cc' : '#a8b7c9',
      }).setOrigin(0, 0.5);
      row.add([plate, iconG, text, sub, hit]);
      if (i === 0) {
        this.modeChevron = this.add.graphics();
        this.drawChevron(false, W - 36);
        row.add(this.modeChevron);
      }
      hit.on('pointerover', () => { this.selectedIndex = i; this.updateSelection(); });
      hit.on('pointerdown', () => {
        this.selectedIndex = i;
        if (i === 0) this.setModeOpen(!this.modeOpen);
        else this.options[i].action();
      });
      this.rows.push(row); this.menuItems.push(text); this.menuSubs.push(sub); this.rowPlates.push(plate); this.rowHits.push(hit);
    });
    this.updateSelection();
  }

  private activateModeRow(): void {
    if (!this.modeOpen) this.setModeOpen(true);
    else this.launchModeCard(this.modeChoice);
  }

  private selectModeCard(choice: 0 | 1): void {
    if (this.modeChoice === choice) return;
    this.modeChoice = choice;
    playUiSound(this, 'menu-move', 0.4);
    this.updateModeCards();
  }

  private launchModeCard(choice: 0 | 1): void {
    if (choice === 0) this.goTo('SelectionScene');
    else this.goTo('CaidaSelectScene');
  }

  private drawChevron(open: boolean, cx = 488): void {
    if (!this.modeChevron) return;
    const g = this.modeChevron;
    g.clear().lineStyle(3.2, 0xffffff, 0.98);
    if (open) {
      g.beginPath().moveTo(cx - 8, 4).lineTo(cx, -4).lineTo(cx + 8, 4).strokePath();
    } else {
      g.beginPath().moveTo(cx - 8, -4).lineTo(cx, 4).lineTo(cx + 8, -4).strokePath();
    }
  }

  setModeOpen(open: boolean): void {
    if (this.modeOpen === open) return;
    this.modeOpen = open;
    playUiSound(this, open ? 'menu-whoosh' : 'menu-move', 0.42);
    const positions = this.rowPositions(open);
    this.drawChevron(open);

    this.rows.forEach((row, i) => {
      const h = this.rowHeight(i);
      this.rowHits[i]?.setDisplaySize(524, h);
      row.setData('baseY', positions[i]);
      if (this.reducedMotion || !this.introDone) {
        row.setY(positions[i]);
      } else {
        this.tweens.killTweensOf(row);
        this.tweens.add({ targets: row, y: positions[i], duration: 220, ease: 'Cubic.easeOut' });
      }
    });

    if (open) {
      this.modeDrawer.setVisible(true).setY(this.drawerY());
      if (!this.reducedMotion && this.introDone) {
        this.tweens.killTweensOf(this.modeDrawer);
        this.modeDrawer.setScale(1, 0.15).setAlpha(0);
        this.tweens.add({ targets: this.modeDrawer, scaleY: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
      } else {
        this.modeDrawer.setScale(1, 1).setAlpha(1);
      }
    } else {
      if (!this.reducedMotion && this.introDone) {
        this.tweens.killTweensOf(this.modeDrawer);
        this.tweens.add({
          targets: this.modeDrawer, scaleY: 0.15, alpha: 0, duration: 150, ease: 'Cubic.easeIn',
          onComplete: () => { if (!this.modeOpen) this.modeDrawer.setVisible(false); },
        });
      } else {
        this.modeDrawer.setVisible(false);
      }
    }
    this.updateSelection();
  }

  private updateModeCards(): void {
    this.modeCardFrames.forEach((frame, idx) => {
      const on = this.modeOpen && this.selectedIndex === 0 && this.modeChoice === idx;
      const base = idx === 0 ? C.primary : C.gold;
      frame.setStrokeStyle(on ? 4 : 2, on ? C.ivory : base, on ? 1 : 0.78);
    });
  }

  private navigate(delta: number): void {
    playUiSound(this, 'menu-move', 0.4);
    this.selectedIndex = (this.selectedIndex + delta + this.options.length) % this.options.length;
    this.updateSelection();
  }
  private updateSelection(): void {
    const W = 524;
    this.rowPlates.forEach((plate, i) => {
      const selected = i === this.selectedIndex;
      const h = this.rowHeight(i);
      const fill = i === 0 ? C.primary : selected ? 0x161d28 : 0x222a38;
      const alpha = i === 0 ? 0.98 : selected ? 0.96 : 0.88;
      const stroke = i === 0 ? (selected ? C.gold : 0xffaa70) : (selected ? C.primary : 0xc6d3e1);
      drawSlantedPlate(plate, W, h, 11, fill, alpha, stroke, selected ? 1 : 0.65, selected ? 2.5 : 1.5);
      this.menuItems[i].setColor(i === 0 || selected ? CSS.white : '#eef2f7');
      this.menuSubs[i]?.setColor(i === 0 ? '#fff1c2' : selected ? CSS.gold : '#aab9c9');
      const row = this.rows[i];
      row.postFX?.clear();
      if (selected && !this.lite) row.postFX?.addShine(0.9, 0.18, 5);
      if (this.introDone && !this.reducedMotion) {
        if (!this.tweens.isTweening(row)) {
          this.tweens.add({ targets: row, scale: selected ? 1.025 : 1, duration: 160, ease: 'Back.easeOut' });
        }
      } else if (this.introDone) row.setScale(1);
    });
    this.updateModeCards();
    const target = this.rows[this.selectedIndex];
    if (!this.cursor || !target) return;
    const height = this.rowHeight(this.selectedIndex), y = target.getData('baseY') as number;
    if (this.reducedMotion || !this.introDone) { this.cursor.setPosition(52, y).setScale(1, height / 62); return; }
    this.tweens.killTweensOf(this.cursor);
    this.tweens.add({ targets: this.cursor, y, scaleY: height / 62, duration: 200, ease: 'Cubic.easeOut' });
  }
  /** Phones: a big corner button for fullscreen (and the landscape lock on Android). */
  private addFullscreenButton(): void {
    const size = GAME_CONFIG.TOUCH.MIN_TARGET, x = GAME_CONFIG.WIDTH - 24 - size / 2, y = 24 + size / 2;
    const button = this.add.rectangle(x, y, size, size, C.ink, 0.55).setStrokeStyle(2, C.ivory, 0.85).setDepth(20)
      .setName('menu-fullscreen').setInteractive({ useHandCursor: true });
    const icon = this.add.graphics().setDepth(21).lineStyle(4, C.ivory, 1);
    const a = 16, b = 7;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      icon.strokePoints([new Phaser.Math.Vector2(x + sx * a, y + sy * (a - b)), new Phaser.Math.Vector2(x + sx * a, y + sy * a),
      new Phaser.Math.Vector2(x + sx * (a - b), y + sy * a)]);
    }
    button.on('pointerdown', () => this.toggleFullscreen());
  }
  private get lite(): boolean { return performanceMode(); }
  private get touchLayout(): boolean { return isTouchDevice(this.game); }
  private rowHeight(i: number): number {
    if (this.touchLayout) return GAME_CONFIG.TOUCH.MIN_TARGET;
    if (i === 0) return this.modeOpen ? 58 : 62;
    return this.modeOpen ? 48 : 54;
  }
  private toggleFullscreen(): void {
    toggleFullscreen(this.game);
  }
  private goTo(scene: string, selectionPhase: 'fighters' | 'stage' = 'fighters'): void {
    if (this.leaving) return;
    this.leaving = true;
    const start = () => this.startScene(scene, selectionPhase);
    if (this.reducedMotion) { start(); return; }
    // Dive into the screen: quick push-in, flash and fade, then the next scene.
    const cam = this.cameras.main;
    const row = this.rows[this.selectedIndex];
    if (row) { this.tweens.killTweensOf(row); this.tweens.add({ targets: row, scale: 1.08, duration: 120, yoyo: true }); }
    playUiSound(this, 'menu-whoosh', 0.55);
    cam.flash(140, 255, 236, 200);
    this.tweens.add({ targets: cam, zoom: 1.22, duration: 300, ease: 'Cubic.easeIn' });
    cam.fadeOut(300, 6, 17, 27);
    this.time.delayedCall(310, start);
  }
  private startScene(scene: string, selectionPhase: 'fighters' | 'stage'): void {
    const extra = scene === 'CaidaSelectScene'
      ? { setup: { kind: 'caidaLibre' as const, where: 'local' as const, humans: 1, fighters: 4 } }
      : {};
    this.scene.start(scene, {
      manifest: this.manifest, stageIndex: this.selectedStageIndex, mode: this.mode, difficulty: this.difficulty,
      playerChoice: this.playerChoice, opponentChoice: this.opponentChoice, selectionPhase, ...extra,
    });
  }
  private positionArt(): void {
    const drift = this.reducedMotion ? 0 : Math.sin(this.elapsed / 9000) * 1.5;
    this.coast.setPosition(640 - this.viewX * 8 + drift, 360 - this.viewY * 5);
    this.rays?.place(this.coast.x + SUN_OFFSET.x, this.coast.y + SUN_OFFSET.y);
    const x = HERO_X - this.viewX * 24 + drift * 2, foot = HERO_FOOT - this.viewY * 8 + this.intro.rise;
    const breath = this.reducedMotion ? 0 : Math.sin(this.elapsed / 650);
    if (this.hero instanceof Phaser.GameObjects.Plane) {
      this.hero.setPosition(x, foot - HERO_H / 2);
      // Turn the fighter toward the pointer: real perspective, not a flat slide.
      this.hero.modelRotation.y = Math.PI + this.viewX * 0.32 + this.intro.spin;
      this.hero.modelRotation.x = -this.viewY * 0.08;
      this.hero.modelRotation.z = breath * 0.006;
    } else {
      this.hero.setPosition(x, foot);
    }
    this.shadow.setPosition(x - this.viewX * 10, HERO_FOOT - 9 - this.viewY * 8).setScale(1 + breath * 0.02, 1);
    this.title?.update(this.viewX, this.viewY);
  }
  update(_time: number, delta: number): void {
    if (this.reducedMotion) return;
    const dt = Math.min(delta, 50), ease = 1 - Math.exp(-dt / 140);
    this.elapsed += dt;
    this.viewX = Phaser.Math.Linear(this.viewX, this.pointerX, ease);
    this.viewY = Phaser.Math.Linear(this.viewY, this.pointerY, ease);
    this.positionArt();
    this.rays.update(dt);
    this.embersBack.update(dt, this.viewX, this.viewY);
    this.embersFront.update(dt, this.viewX, this.viewY);
  }
}
