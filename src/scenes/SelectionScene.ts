import Phaser from 'phaser';
import { isTouchDevice } from '../ui/TouchControls';
import { performanceMode } from '../systems/DeviceSettings';
import { CLASSIC_STAGES, REGIONAL_STAGES, neighbouringStage } from '../config/stageRoute';
import { ASSET_BASE } from '../config/assetBase';
import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG, GAME_MODES, GameMode, normalizeDifficulty, normalizeMode } from '../config/gameConfig';
import { FighterChoice, FIGHTER_PALETTES, FIGHTER_ROSTER, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { COMMAND_MOVES } from '../combat/AttackDefinition';
import { AnimationRegistry } from '../animation/AnimationRegistry';
import { SpriteSheetLoader, SpriteSheetOptions } from '../animation/SpriteSheetLoader';
import { animationUrls, getManifest, menuArtKey, playUiSound } from '../config/characters';
import { SelectionBackdrop } from '../ui/selection/SelectionBackdrop';
import { ensureFaceTexture } from '../ui/selection/fighterFaces';
import { ensureGlowTexture, Title3D } from '../ui/menu/MenuEffects';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { FONT_UI, FONT_IMPACT, FONT_NAME } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

interface SelectionData {
  manifest?: { assetPath: string; animations: Record<string, string[]>; spriteSheet?: SpriteSheetOptions };
  stageIndex?: number;
  mode?: string;
  difficulty?: string;
  playerChoice?: FighterChoice;
  opponentChoice?: FighterChoice;
  selectionPhase?: 'fighters' | 'stage';
}

/** Fire colours of the VS, matching the fighters' names: extrusion (far, near) and face (top, bottom). */
const VS_FIRE = { side: [C.ink, C.primaryDeep] as [number, number], face: [C.gold, C.primary] as [number, number] };

const MODE_LABELS: Record<GameMode, string> = { cpu: 'CPU', training: 'Práctica', versus: 'Jugador 2' };

type Animatable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.AlphaSingle;
/** Starting offsets for an entrance: x/y are added, every other property is multiplied. */
type EnterFrom = Partial<Record<'x' | 'y' | 'scaleX' | 'scaleY' | 'alpha', number>>;

/**
 * Fighter, arena and versus screens. Every change rebuilds `content` at its final layout
 * (so clicks resolve instantly) and then plays entrances on top; nothing here blocks input.
 */
export class SelectionScene extends Phaser.Scene {
  private manifest!: NonNullable<SelectionData['manifest']>;
  private playerChoice = normalizeChoice();
  private opponentChoice = normalizeChoice(undefined, 'amethyst');
  private stageIndex = 0;
  private mode: GameMode = 'cpu';
  private difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
  private phase: 'fighters' | 'stage' | 'versus' = 'fighters';
  private activeSide: 'player' | 'opponent' = 'player';
  private content!: Phaser.GameObjects.Container;
  private title!: Phaser.GameObjects.Text;
  private steps!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;
  private helpBar!: Phaser.GameObjects.Rectangle;
  private transition?: Phaser.Time.TimerEvent;
  /** IDLE animation key per character id. */
  private idleKeys = new Map<string, string>();
  private hitTargets: { bounds: Phaser.Geom.Rectangle; action: () => void }[] = [];
  private backdrop!: SelectionBackdrop;
  /** Objects outside `content` that belong to the current render (3D titles, flashes). */
  private extras: { destroy(): void }[] = [];
  /** Burst played over the next screen when the matchup is accepted; cleared by any later render. */
  private flourish: { destroy(): void }[] = [];
  /** Per-frame ambient animation of the current render; receives seconds. */
  private live: ((t: number) => void)[] = [];
  private bucket?: Animatable[];
  private clock = 0;
  private pointerX = 0;
  private pointerY = 0;
  /** What the previous render showed, to animate only what changed. */
  private shown: { phase?: string; player?: string; opponent?: string; stage?: number } = {};
  private get motion(): boolean { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  constructor() { super({ key: 'SelectionScene' }); }
  init(data: SelectionData): void {
    this.manifest = data?.manifest ?? getManifest(this, FIGHTER_ROSTER[0].id);
    this.playerChoice = normalizeChoice(data?.playerChoice);
    this.opponentChoice = normalizeChoice(data?.opponentChoice, 'amethyst');
    this.stageIndex = GAME_CONFIG.STAGES[data?.stageIndex ?? 0] ? data?.stageIndex ?? 0 : 0;
    this.mode = normalizeMode(data?.mode);
    this.difficulty = normalizeDifficulty(data?.difficulty);
    this.phase = data?.selectionPhase === 'stage' ? 'stage' : 'fighters';
    this.activeSide = 'player'; this.transition = undefined;
    this.syncPalettes();
    this.extras = []; this.flourish = []; this.live = []; this.shown = {}; this.clock = 0; this.pointerX = 0; this.pointerY = 0;
  }
  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    if (this.phase === 'fighters') announce(this, 'select');
    this.backdrop = new SelectionBackdrop(this);
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.pointerX = Phaser.Math.Clamp((pointer.x - 640) / 640, -1, 1);
      this.pointerY = Phaser.Math.Clamp((pointer.y - 360) / 360, -1, 1);
    });
    this.input.on('gameout', () => { this.pointerX = 0; this.pointerY = 0; });
    this.helpBar = this.add.rectangle(640, 677, 1280, 86, C.ivory, 0.72).setDepth(20);
    this.title = this.add.text(48, 30, '', { fontFamily: FONT_IMPACT, fontSize: '46px', color: CSS.ivory }).setStroke(CSS.ink, 6).setDepth(30);
    this.steps = this.add.text(50, 88, '', { fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: CSS.tertiary }).setStroke(CSS.ink, 4).setDepth(30);
    this.help = this.add.text(48, 683, '', { fontFamily: FONT_UI, fontSize: '15px', fontStyle: 'bold', color: CSS.ink }).setDepth(30);
    this.content = this.add.container(0, 0).setDepth(25);
    // Rendering replaces the preview objects. Resolve clicks against current bounds
    // immediately, without waiting for Phaser's next interactive-object queue flush.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const target = [...this.hitTargets].reverse().find(item => item.bounds.contains(pointer.x, pointer.y));
      target?.action();
    });
    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.navigate(-1));
    for (const k of ['RIGHT', 'D']) key(k, () => this.navigate(1));
    key('TAB', () => this.phase === 'stage' ? this.switchStagePage() : this.changeSide());
    key('Q', () => this.cycleFighter(-1));
    key('E', () => this.cycleFighter(1));
    key('R', () => { if (this.phase === 'fighters') this.randomFighter(); });
    key('X', () => this.cycleDifficulty());
    for (const k of ['UP', 'W']) key(k, () => this.phase === 'stage' ? this.navigate(-3) : this.changeSide());
    for (const k of ['DOWN', 'S']) key(k, () => this.phase === 'stage' ? this.navigate(3) : this.changeSide());
    for (const k of ['ENTER', 'SPACE']) key(k, () => this.confirm());
    key('ESC', () => this.back());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.transition?.remove(); this.showVideo(false); });
    this.render();
  }
  private text(x: number, y: number, value: string, size = 20, color: string = CSS.ivory, centered = false, headline = false) {
    const text = this.add.text(x, y, value, { fontFamily: headline ? FONT_IMPACT : FONT_UI, fontSize: size + 'px', color });
    if (centered) text.setOrigin(0.5, 0);
    this.content.add(text); this.bucket?.push(text); return text;
  }
  private rectangle(x: number, y: number, width: number, height: number, color: number, alpha = 1) {
    const rect = this.add.rectangle(x, y, width, height, color, alpha);
    this.content.add(rect); this.bucket?.push(rect); return rect;
  }
  private button(x: number, y: number, width: number, label: string, action: () => void, primary = false) {
    // Primary: Electric Orange chip; secondary: ink glass. Hover rims them in gold.
    const rect = this.clickable(this.rectangle(x, y, width, this.buttonHeight(46), primary ? C.primary : C.ink, primary ? 1 : 0.82), action);
    rect.on('pointerover', () => rect.setStrokeStyle(3, C.gold));
    rect.on('pointerout', () => rect.setStrokeStyle());
    this.text(x, y - 14, label, 22, primary ? CSS.white : CSS.ivory, true, primary);
  }
  /** True on touch screens: buttons and faces grow to TOUCH.MIN_TARGET. */
  private get touch(): boolean { return isTouchDevice(this.game); }
  private buttonHeight(height: number): number { return this.touch ? Math.max(height, GAME_CONFIG.TOUCH.MIN_TARGET) : height; }
  private clickable(rect: Phaser.GameObjects.Rectangle, action: () => void) {
    this.hitTargets.push({ bounds: rect.getBounds(), action });
    return rect.setInteractive({ useHandCursor: true });
  }
  /** Slices a fighter's IDLE sheet on demand (only needed on the versus screen or as fallback). */
  private ensureIdle(characterId: string): string {
    const cached = this.idleKeys.get(characterId);
    if (cached) return cached;
    const manifest = getManifest(this, characterId);
    const loader = new SpriteSheetLoader(this, new AnimationRegistry(), characterId, manifest.assetPath, null, manifest.spriteSheet);
    loader.loadAnimationFromUrls('IDLE', animationUrls(manifest, 'IDLE'));
    const key = loader.getPhaserAnimKey('IDLE');
    this.idleKeys.set(characterId, key);
    return key;
  }
  private preview(x: number, y: number, scale: number, choice: FighterChoice, flip = false) {
    const animKey = this.ensureIdle(choice.characterId);
    const sprite = this.add.sprite(x, y, `${choice.characterId}_IDLE_0`).setOrigin(0.5, 0.975).setScale(scale * 2 * rosterEntry(choice.characterId).stats.size)
      .setTint(fighterPalette(choice).tint).setFlipX(flip).play(animKey);
    this.content.add(sprite); this.bucket?.push(sprite); return sprite;
  }
  /** Adds any other object to the content (and to the group being collected). */
  private place<T extends Animatable>(object: T): T { this.content.add(object); this.bucket?.push(object); return object; }
  /** Runs `build` and returns everything it created, to animate it as one group. */
  private collect(build: () => void): Animatable[] {
    const outer = this.bucket, group: Animatable[] = [];
    this.bucket = group; build(); this.bucket = outer;
    outer?.push(...group);
    return group;
  }
  /** Plays objects from an offset state into the layout they already have. No-op without motion. */
  private enter(targets: Animatable[], from: EnterFrom, config: { duration?: number; delay?: number; ease?: string; onComplete?: () => void } = {}): void {
    if (!this.motion) { config.onComplete?.(); return; }
    targets.forEach((target, index) => {
      const to: Record<string, number> = {};
      for (const [key, value] of Object.entries(from) as [keyof EnterFrom, number][]) {
        to[key] = target[key];
        target[key] = key === 'x' || key === 'y' ? target[key] + value : target[key] * value;
      }
      this.tweens.add({ targets: target, ...to, duration: config.duration ?? 380, delay: config.delay ?? 0,
        ease: config.ease ?? 'Cubic.easeOut', onComplete: index === 0 ? config.onComplete : undefined });
    });
  }
  /** Glowing pedestal in perspective with rings that ripple outward and a spotlight above. */
  private pedestal(x: number, y: number, width: number, accent: number, active: boolean): void {
    const light = this.place(this.add.image(x, y - width * 0.62, ensureGlowTexture(this)).setDisplaySize(width * 1.25, width * 1.7)
      .setTint(accent).setBlendMode(Phaser.BlendModes.ADD).setAlpha(active ? 0.3 : 0.14));
    this.place(this.add.ellipse(x, y, width, width * 0.15, accent, active ? 0.3 : 0.14));
    const rings = [0, 0.5].map(offset => {
      const ring = this.place(this.add.ellipse(x, y, width, width * 0.15).setStrokeStyle(2, accent, 1).setBlendMode(Phaser.BlendModes.ADD));
      ring.isFilled = false;
      return { ring, offset };
    });
    rings.forEach(({ ring }) => ring.setAlpha(active ? 0.5 : 0.2));
    this.live.push(t => {
      for (const { ring, offset } of rings) {
        const f = (t * 0.45 + offset) % 1;
        ring.setScale(0.7 + f * 0.75).setAlpha((1 - f) * (active ? 0.8 : 0.3));
      }
      if (active) light.setAlpha(0.28 + Math.sin(t * 2.2) * 0.05);
    });
  }
  /** Border that breathes, for whatever is currently chosen. */
  private pulseBorder(rect: Phaser.GameObjects.Rectangle, width: number, color: number): void {
    this.live.push(t => rect.setStrokeStyle(width, color, 0.62 + Math.sin(t * 4) * 0.38));
  }
  /** Extruded 3D lettering that slams onto the screen (or simply appears without motion). */
  private slamTitle(x: number, y: number, word: string, fontSize: number, colors: { side?: [number, number]; face?: [number, number] },
    slam: { from: number; delay: number; shake: number; volume: number } | null): void {
    const title = new Title3D(this, x, y, [word], 26, { fontSize, centered: true, shine: false, ...colors });
    const line = title.lines[0];
    this.extras.push(title);
    this.live.push(() => title.update(this.pointerX, this.pointerY));
    const pulse = () => { if (this.motion) this.tweens.add({ targets: line, scale: 1.06, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }); };
    if (!slam) { pulse(); return; }
    const land = () => {
      playUiSound(this, 'menu-impact', slam.volume);
      if (!this.motion) return;
      this.cameras.main.shake(180, slam.shake);
      const flash = this.add.image(line.x, line.y, ensureGlowTexture(this)).setDepth(25).setBlendMode(Phaser.BlendModes.ADD).setScale(0.5, 0.2);
      this.extras.push(flash);
      this.tweens.add({ targets: flash, scaleX: 3, scaleY: 0.9, alpha: 0, duration: 450, ease: 'Cubic.easeOut' });
      pulse();
    };
    if (!this.motion) { land(); return; }
    line.setScale(slam.from).setAlpha(0);
    this.tweens.add({ targets: line, scale: 1, alpha: 1, duration: 280, delay: slam.delay, ease: 'Quart.easeIn', onComplete: land });
  }
  private render(): void {
    this.hitTargets = [];
    this.tweens.killAll();
    this.live = [];
    this.extras.forEach(extra => extra.destroy()); this.extras = [];
    this.flourish.forEach(item => item.destroy()); this.flourish = [];
    this.content.removeAll(true);
    this.title.setPosition(48, 30).setAlpha(1); this.steps.setPosition(50, 88).setAlpha(1);
    this.help.setOrigin(0, 0).setPosition(48, 683);
    this.syncPalettes();
    this.showVideo(this.phase === 'fighters');
    // Over the video the controls float on the picture, without the dark bar.
    this.helpBar.setVisible(this.phase !== 'fighters');
    this.help.setStroke(CSS.ink, this.phase === 'fighters' ? 4 : 0).setColor(this.phase === 'fighters' ? CSS.ivory : CSS.ink);
    const fresh = this.shown.phase !== this.phase;
    const now = { phase: this.phase, player: this.playerChoice.characterId + this.playerChoice.paletteId,
      opponent: this.opponentChoice.characterId + this.opponentChoice.paletteId, stage: this.stageIndex };
    if (this.phase === 'fighters') this.renderFighters(fresh, { player: !fresh && now.player !== this.shown.player, opponent: !fresh && now.opponent !== this.shown.opponent });
    else if (this.phase === 'stage') this.renderStages(fresh, !fresh && now.stage !== this.shown.stage);
    else this.renderVersus();
    if (fresh) {
      if (this.shown.phase) playUiSound(this, 'menu-whoosh', 0.45);
      this.enter([this.title, this.steps], { x: -36, alpha: 0 }, { duration: 320 });
    }
    this.shown = now;
  }
  /** The fighter screen plays its own looping, muted video behind the (transparent) canvas. */
  private showVideo(on: boolean): void {
    // «Rendimiento» keeps the still backdrop: no 7 MB video to download and decode on a phone.
    const element = document.getElementById('selection-video-bg') as HTMLVideoElement | null;
    const video = performanceMode() ? null : element;
    this.backdrop.setVisible(!on || !video);
    if (!video) { if (element) { element.style.display = 'none'; element.pause(); } return; }
    if (on && !video.getAttribute('src')) video.src = `${ASSET_BASE}/assets/menu/fondo%20menu%20personajes.mp4`;
    video.muted = true;
    video.style.display = on ? 'block' : 'none';
    if (on && this.motion) void video.play().catch(() => undefined);
    else video.pause();
  }
  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50), motion = this.motion;
    this.backdrop.update(dt, this.pointerX, this.pointerY, motion);
    if (!motion) return;
    this.clock += dt;
    for (const animate of this.live) animate(this.clock / 1000);
  }
  /** Full-body art of a choice, rising from its corner; falls back to the sprite when a fighter has no art. */
  private portrait(x: number, foot: number, height: number, choice: FighterChoice, flip: boolean): Animatable {
    height *= rosterEntry(choice.characterId).heightCm / 183;
    const key = menuArtKey(choice.characterId);
    if (!this.textures.exists(key)) return this.preview(x, Math.min(foot, 630), 0.5, choice, flip);
    const source = this.textures.get(key).getSourceImage();
    return this.place(this.add.image(x, foot, key).setOrigin(0.5, 1).setDisplaySize(height * source.width / source.height, height)
      .setTint(fighterPalette(choice).tint).setFlipX(flip).setName(`selection-portrait-${flip ? 'opponent' : 'player'}`));
  }
  /** Colours are no longer picked here: a mirror match tints the rival so the two can be told apart. */
  private syncPalettes(): void {
    const mirror = this.opponentChoice.characterId === this.playerChoice.characterId;
    this.playerChoice.paletteId = FIGHTER_PALETTES[0].id;
    this.opponentChoice.paletteId = FIGHTER_PALETTES[mirror ? 1 : 0].id;
  }
  private renderFighters(fresh: boolean, changed: { player: boolean; opponent: boolean }): void {
    this.title.setText('ELIGE TU LUCHADOR');
    this.steps.setText('Luchadores   /   Escenario');
    this.help.setText('Q E / ← →  Luchador     Tab / ↑ ↓  Lado     X  Dificultad     Enter  Confirmar     Esc  Volver')
      .setOrigin(0.5, 0).setX(640);
    const rivalTag = this.mode === 'cpu' ? 'CPU' : this.mode === 'versus' ? '2P' : 'PRÁCTICA';
    // Each chosen fighter stands large on its side, cut by the bottom edge, with a big name in the corner.
    for (const side of ['player', 'opponent'] as const) {
      const player = side === 'player', x = player ? 205 : 1075, out = player ? 1 : -1;
      const edge = player ? 34 : 1246, origin = player ? 0 : 1;
      const choice = player ? this.playerChoice : this.opponentChoice;
      const accent = player ? C.primary : C.tertiary, active = this.activeSide === side;
      let art!: Animatable;
      const card = this.collect(() => {
        this.clickable(this.rectangle(x, 400, 400, 600, 0x000000, 0), () => { this.activeSide = side; this.render(); });
        const glow = this.place(this.add.image(x, 380, ensureGlowTexture(this)).setDisplaySize(520, 640)
          .setTint(accent).setBlendMode(Phaser.BlendModes.ADD).setAlpha(active ? 0.3 : 0));
        if (active) this.live.push(t => glow.setAlpha(0.26 + Math.sin(t * 2.2) * 0.06));
        art = this.portrait(x, 790, 700, choice, !player);
        const label = this.text(edge, 564, player ? '1P · Tu personaje' : rivalTag + ' · Rival', 18, CSS.ivory)
          .setOrigin(origin, 0).setFontStyle('bold').setStroke(CSS.ink, 5);
        this.text(edge + out * (label.width + 12), 566, `${rosterEntry(choice.characterId).heightCm} cm`, 15, CSS.gold)
          .setOrigin(origin, 0).setStroke(CSS.ink, 4).setName(`selection-height-${side}`);
        // Fire-coloured name, outlined so it reads over the art, shrinking to stay in its corner.
        const name = this.text(edge, 584, rosterEntry(choice.characterId).name.toUpperCase(), 84, CSS.gold, false, true)
          // Fighter names use FONT_NAME, with a hard ink offset instead of a soft shadow.
          .setFontFamily(FONT_NAME).setOrigin(origin, 0).setStroke(CSS.ink, 10).setShadow(5, 5, CSS.ink, 0, true, true);
        if (name.width > 380) name.setFontSize(Math.floor(84 * 380 / name.width));
        const fill = name.context.createLinearGradient(0, 0, 0, name.height);
        fill.addColorStop(0.15, CSS.gold); fill.addColorStop(0.6, CSS.primary); fill.addColorStop(0.95, CSS.secondary);
        name.setFill(fill);
      });
      // Sides slide in from off-screen; a changed fighter pops up in place.
      if (fresh) this.enter(card, { x: -out * 160, alpha: 0 }, { duration: 460, delay: 60 });
      else if (changed[side]) this.enter([art], { x: -out * 70, y: 40, alpha: 0.2 }, { duration: 300, ease: 'Back.easeOut' });
    }
    const activeChoice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    // Small faces of the whole roster in one row at the top centre, with each side's cursor.
    // On touch screens every face is at least TOUCH.MIN_TARGET wide, so the row grows.
    const STEP = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET + 8 : Math.min(80, 384 / Math.max(1, FIGHTER_ROSTER.length - 1));
    const TILE = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET + 2 : Math.min(70, STEP - 6), TOP = 132;
    FIGHTER_ROSTER.forEach((fighter, index) => {
      const x = 640 + (index - (FIGHTER_ROSTER.length - 1) / 2) * STEP, y = TOP;
      const p1 = this.playerChoice.characterId === fighter.id, p2 = this.opponentChoice.characterId === fighter.id;
      const tile = this.collect(() => {
        const frame = this.rectangle(x, y, TILE, TILE, C.ivory, 0.42).setStrokeStyle(1.5, C.ivory, 0.9);
        this.clickable(frame, () => { activeChoice.characterId = fighter.id; this.render(); });
        const face = ensureFaceTexture(this, fighter.id);
        if (face) this.place(this.add.image(x, y, face).setDisplaySize(TILE - 4, TILE - 4).setName(`selection-face-${fighter.id}`));
        this.rectangle(x, y + TILE / 2 - 9, TILE - 4, 16, C.ink, 0.82);
        this.text(x, y + TILE / 2 - 17, fighter.name.toUpperCase(), 13, p1 || p2 ? CSS.ivory : '#e6e1e5', true).setFontStyle('bold');
        // Cursors: 1P outside in pink, the rival just inside in aqua, so both show on the same face.
        if (p1) {
          const cursor = this.rectangle(x, y, TILE + 4, TILE + 4, 0x000000, 0).setStrokeStyle(3, C.primary);
          if (this.activeSide === 'player') this.pulseBorder(cursor, 3, C.primary);
          this.text(x - TILE / 2 - 2, y - TILE / 2 - 9, '1P', 13, CSS.white).setFontStyle('bold').setBackgroundColor(CSS.primary).setPadding(4, 0);
        }
        if (p2) {
          const cursor = this.rectangle(x, y, TILE - 4, TILE - 4, 0x000000, 0).setStrokeStyle(3, C.tertiary);
          if (this.activeSide === 'opponent') this.pulseBorder(cursor, 3, C.tertiary);
          this.text(x + TILE / 2 + 2, y - TILE / 2 - 9, rivalTag === 'PRÁCTICA' ? 'PR' : rivalTag, 13, CSS.ink).setFontStyle('bold').setBackgroundColor(CSS.tertiary).setPadding(4, 0).setOrigin(1, 0);
        }
      });
      if (fresh) this.enter(tile, { y: -34, alpha: 0 }, { duration: 380, delay: 300 + index * 70, ease: 'Back.easeOut' });
    });
    // A big VS alone in the middle.
    this.slamTitle(640, 224, 'VS', 112, VS_FIRE,
      fresh ? { from: 2.8, delay: 260, shake: 0.004, volume: 0.35 } : null);

    // Clear side switcher (◀ 1P · TÚ | ? Azar | RIVAL ▶) so mouse/touch/keyboard players
    // always know at a glance which side they are picking.
    const tabY = this.touch ? 350 : 344, tabH = this.buttonHeight(38);
    const tabs = this.collect(() => {
      const pOn = this.activeSide === 'player', oOn = !pOn;
      const makeTab = (x: number, w: number, label: string, on: boolean, accent: number, name: string, action: () => void) => {
        const bg = this.clickable(
          this.rectangle(x, tabY, w, tabH, on ? accent : C.ink, on ? 0.96 : 0.78)
            .setStrokeStyle(on ? 2.5 : 1.5, on ? C.gold : C.ivory, on ? 1 : 0.45).setName(name),
          action,
        );
        bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
        bg.on('pointerout', () => bg.setStrokeStyle(on ? 2.5 : 1.5, on ? C.gold : C.ivory, on ? 1 : 0.45));
        const txtColor = on ? (accent === C.tertiary ? CSS.ink : CSS.white) : CSS.ivory;
        this.text(x, tabY - 10, label, 16, txtColor, true, false).setFontStyle('bold');
      };
      makeTab(640 - 154, 152, '◀ 1P · TÚ', pOn, C.primary, 'selection-side-player', () => { this.activeSide = 'player'; this.render(); });
      makeTab(640, 126, '? Azar (R)', false, C.gold, 'selection-random', () => this.randomFighter());
      makeTab(640 + 154, 152, `${rivalTag} ▶`, oOn, C.tertiary, 'selection-side-opponent', () => { this.activeSide = 'opponent'; this.render(); });
    });
    if (fresh) this.enter(tabs, { y: 20, alpha: 0 }, { duration: 300, delay: 360 });

    // Compact fighter profile card for the active side: 3 stat bars + unique Command Special & Super.
    const activeEntry = rosterEntry(activeChoice.characterId);
    const cmdLabel = COMMAND_MOVES[activeEntry.stats.commandMove]?.label ?? 'Especial';
    const cardY = this.touch ? 426 : 434, cardW = 456, cardH = this.touch ? 64 : 84;
    const cardAccent = this.activeSide === 'player' ? C.primary : C.tertiary;
    const statsCard = this.collect(() => {
      this.rectangle(640, cardY, cardW, cardH, C.ink, 0.84).setStrokeStyle(2, cardAccent, 0.85);
      this.rectangle(640 - cardW / 2 + 3, cardY, 6, cardH - 4, cardAccent, 1);
      const topRowY = cardY - cardH / 2 + (this.touch ? 6 : 10);
      this.text(640 - cardW / 2 + 18, topRowY, `Especial: ${cmdLabel}`, 14, CSS.gold).setFontStyle('bold');
      this.text(640 + cardW / 2 - 14, topRowY, `Súper: ${activeEntry.power}`, 14, CSS.tertiary).setOrigin(1, 0).setFontStyle('bold');
      const bars: [string, number, number][] = [
        ['VIDA', Phaser.Math.Clamp((activeEntry.stats.maxHealth - 70) / 60, 0.25, 1), 0x45e68b],
        ['VELOCIDAD', Phaser.Math.Clamp(((activeEntry.stats.walkSpeed + activeEntry.stats.attackSpeed) / 2 - 0.65) / 0.65, 0.2, 1), C.tertiary],
        ['PODER', Phaser.Math.Clamp((activeEntry.stats.damage - 0.72) / 0.52, 0.25, 1), C.primary],
      ];
      const barY = cardY + (this.touch ? 12 : 16);
      const bw = 122, bStep = 144, bStart = 640 - bStep;
      bars.forEach(([label, frac, fill], bi) => {
        const bx = bStart + bi * bStep;
        this.text(bx - bw / 2, barY - 19, label, 11, '#d3dce2').setFontStyle('bold');
        this.rectangle(bx, barY, bw, 10, 0x262934, 0.95).setStrokeStyle(1, C.ivory, 0.25);
        const fillW = Math.max(8, Math.round((bw - 2) * frac));
        this.rectangle(bx - bw / 2 + 1 + fillW / 2, barY, fillW, 8, fill, 0.95);
      });
    });
    if (fresh) this.enter(statsCard, { y: 24, alpha: 0 }, { duration: 320, delay: 390 });

    // 2×2 grid of equal buttons: match settings on top (Rival · CPU), navigation below (Volver · Continuar).
    // Without a CPU the Rival button spans the whole top row.
    const COL = 232, W = 220, left = 640 - COL / 2, right = 640 + COL / 2;
    const [top, bottom] = this.touch ? [506, 586] : [528, 584];
    const modeIdx = GAME_MODES.indexOf(this.mode), diffIdx = CPU_DIFFICULTIES.indexOf(this.difficulty);
    const row = this.collect(() => {
      const cycleMode = () => { this.mode = GAME_MODES[(GAME_MODES.indexOf(this.mode) + 1) % GAME_MODES.length]; this.render(); };
      if (this.mode === 'cpu') {
        this.arcadeButton(left, top, W, 'Rival: ' + MODE_LABELS[this.mode], cycleMode, false, [modeIdx, GAME_MODES.length]);
        this.arcadeButton(right, top, W, 'CPU: ' + GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label, () => this.cycleDifficulty(), false, [diffIdx, CPU_DIFFICULTIES.length]);
      } else this.arcadeButton(640, top, COL + W, 'Rival: ' + MODE_LABELS[this.mode], cycleMode, false, [modeIdx, GAME_MODES.length]);
      this.arcadeButton(left, bottom, W, 'Volver', () => this.back());
      this.arcadeButton(right, bottom, W, 'Continuar', () => this.confirm(), true);
    });
    if (fresh) this.enter(row, { y: 40, alpha: 0 }, { duration: 340, delay: 420 });
  }
  /** Dark plate with a cream outline; optional step pips show cycling choices at a glance. */
  private arcadeButton(x: number, y: number, width: number, label: string, action: () => void, primary = false, pips?: [number, number]): void {
    const h = this.buttonHeight(44);
    const rect = this.clickable(this.rectangle(x, y, width, h, primary ? C.primary : C.ink, primary ? 1 : 0.86), action)
      .setStrokeStyle(2, primary ? C.gold : C.ivory, primary ? 0.95 : 0.72);
    rect.on('pointerover', () => rect.setStrokeStyle(3, C.gold, 1));
    rect.on('pointerout', () => rect.setStrokeStyle(2, primary ? C.gold : C.ivory, primary ? 0.95 : 0.72));
    this.text(x, y - (pips ? 16 : 13), label, 20, primary ? CSS.white : CSS.ivory, true, primary);
    if (pips) {
      const [activeIdx, total] = pips;
      const py = y + h / 2 - 7;
      for (let i = 0; i < total; i++) {
        const px = x + (i - (total - 1) / 2) * 18;
        this.rectangle(px, py, i === activeIdx ? 12 : 6, 4, i === activeIdx ? C.gold : C.ivory, i === activeIdx ? 1 : 0.35);
      }
    }
  }
  private renderStages(fresh: boolean, changed: boolean): void {
    this.title.setText('ELIGE EL ESCENARIO');
    const regional = REGIONAL_STAGES.includes(this.stageIndex);
    this.steps.setText(regional ? 'Arica y Parinacota  /  Circuito costero' : 'Arenas clásicas');
    const controls = 'Flechas  Escenario     Tab  Cambiar circuito     Enter  Pelear     Esc  Volver';
    this.help.setText(regional ? controls + '       Un golpe fuerte en el borde lleva al sector vecino' : controls);
    const stage = GAME_CONFIG.STAGES[this.stageIndex];
    // Wide window onto the arena: the camera pans slowly inside it instead of squashing the image.
    const source = this.textures.get(stage.textureKey).getSourceImage(), fit = 650 / source.width, band = 174 / fit;
    const image = this.place(this.add.image(890, 218, stage.textureKey));
    const window = this.rectangle(890, 218, 650, 174, 0x000000, 0).setStrokeStyle(3, C.ink);
    if (band < source.height) {
      const pan = (f: number) => {
        const top = (source.height - band) * f;
        image.setCrop(0, top, source.width, band);
        image.setPosition(890 + this.pointerX * 5, 218 - (top + band / 2 - source.height / 2) * fit);
      };
      image.setScale(fit); pan(0.5);
      this.live.push(t => pan(0.5 + Math.sin(t * 0.35) * 0.3));
    } else image.setDisplaySize(650, 174);
    const name = this.text(58, 137, stage.name, 35, CSS.ivory, false, true).setStroke(CSS.ink, 5);
    const titleWidth = 470;
    if (name.width > titleWidth) name.setFontSize(Math.floor(35 * titleWidth / name.width));
    // A new arena swings open like a door, around its vertical axis.
    if (fresh || changed) {
      this.enter([image, window], { scaleX: 0.04 }, { duration: 340, ease: 'Back.easeOut', delay: fresh ? 120 : 0 });
      this.enter([name], { x: -28, alpha: 0 }, { duration: 300, delay: fresh ? 120 : 0 });
    }
    this.text(60, 210, rosterEntry(this.playerChoice.characterId).name, 26, CSS.primary).setFontFamily(FONT_NAME).setStroke(CSS.ivory, 4);
    this.text(60, 245, 'vs. ' + rosterEntry(this.opponentChoice.characterId).name, 26, CSS.ivory).setFontFamily(FONT_NAME).setStroke(CSS.ink, 4);
    this.text(60, 280, this.mode === 'cpu' ? 'Combate contra CPU · ' + GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label : this.mode === 'versus' ? 'Dos jugadores' : 'Muñeco de práctica', 17, CSS.ivory).setFontStyle('bold').setStroke(CSS.ink, 3);
    if (regional) {
      const left = neighbouringStage(this.stageIndex, -1)!, right = neighbouringStage(this.stageIndex, 1)!;
      this.text(890, 298, '← ' + GAME_CONFIG.STAGES[left].name + '    ·    ' + GAME_CONFIG.STAGES[right].name + ' →', 14, CSS.ivory, true).setStroke(CSS.ink, 3);
    }
    (regional ? REGIONAL_STAGES : CLASSIC_STAGES).forEach((index, i) => {
      const entry = GAME_CONFIG.STAGES[index];
      const x = 230 + (i % 3) * 410, y = 386 + Math.floor(i / 3) * 142, selected = this.stageIndex === index;
      let thumb!: Phaser.GameObjects.Image, border!: Phaser.GameObjects.Rectangle;
      const tile = this.collect(() => {
        thumb = this.place(this.add.image(x, y - 13, entry.textureKey).setDisplaySize(360, 102));
        this.rectangle(x, y + 45, 360, 32, C.ink, 0.86);
        this.text(x, y + 33, entry.name, 18, selected ? CSS.gold : CSS.ivory, true);
        border = this.rectangle(x, y, 360, 124, 0x000000, 0).setStrokeStyle(selected ? 4 : 2, selected ? C.tertiary : C.ink);
        this.clickable(border, () => { this.stageIndex = index; this.render(); });
        if (selected) {
          this.pulseBorder(border, 4, C.tertiary);
          this.text(x - 172, y - 54, 'Elegido', 14, CSS.ink).setFontStyle('bold').setBackgroundColor(CSS.gold).setPadding(7, 3);
        }
      });
      // Tiles flip up one after another; the newly chosen one pops forward.
      if (fresh) this.enter(tile, { scaleY: 0.04, alpha: 0 }, { duration: 400, delay: 160 + i * 55, ease: 'Back.easeOut' });
      else if (selected && changed) this.enter([thumb, border], { scaleX: 0.9, scaleY: 0.9 }, { duration: 260, ease: 'Back.easeOut' });
    });
    const buttonsY = this.touch ? 618 : 630;
    this.button(164, buttonsY, 216, 'Luchadores', () => this.back());
    this.button(640, buttonsY, 300, regional ? 'Ver arenas clásicas' : 'Ver circuito de Arica', () => this.switchStagePage());
    this.button(1072, buttonsY, 288, '¡A pelear!', () => this.confirm(), true);
  }
  private renderVersus(): void {
    this.title.setText('COMBATE LISTO'); this.steps.setText('Luchadores ✓   /   Escenario ✓');
    this.help.setText('Esc  Volver a la selección');
    const stage = GAME_CONFIG.STAGES[this.stageIndex];
    const arena = this.place(this.add.image(640, 370, stage.textureKey).setDisplaySize(1280, 540).setAlpha(0.45));
    this.enter([arena], { scaleX: 1.2, scaleY: 1.2, alpha: 0 }, { duration: 950 });
    // Both fighters charge in from their corners and stop face to face.
    for (const player of [true, false]) {
      const choice = player ? this.playerChoice : this.opponentChoice, x = player ? 330 : 950;
      const fighter = this.collect(() => {
        this.pedestal(x, 568, 300, player ? C.primary : C.tertiary, true);
        this.preview(x, 570, 0.5, choice, !player);
      });
      this.enter(fighter, { x: player ? -560 : 560 }, { duration: 420, ease: 'Back.easeOut' });
    }
    const names = this.collect(() => {
      this.text(310, 145, rosterEntry(this.playerChoice.characterId).name.toUpperCase(), 52, CSS.primary, true, true).setFontFamily(FONT_NAME).setStroke(CSS.ink, 7);
      this.text(970, 145, rosterEntry(this.opponentChoice.characterId).name.toUpperCase(), 52, CSS.tertiary, true, true).setFontFamily(FONT_NAME).setStroke(CSS.ink, 7);
      this.text(310, 207, '1P', 21, CSS.ivory, true).setFontStyle('bold').setStroke(CSS.ink, 4);
      this.text(970, 207, MODE_LABELS[this.mode], 21, CSS.ivory, true).setFontStyle('bold').setStroke(CSS.ink, 4);
    });
    this.enter(names, { y: -46, alpha: 0 }, { duration: 340, delay: 140 });
    this.slamTitle(640, 270, 'VS', 112, VS_FIRE, { from: 3.4, delay: 240, shake: 0.011, volume: 0.85 });
    if (this.motion) {
      // A blade of light crosses the screen as the VS lands.
      const slash = this.add.rectangle(-300, 360, 150, 1200, 0xffffff, 0.22).setAngle(24).setDepth(27).setBlendMode(Phaser.BlendModes.ADD);
      this.extras.push(slash);
      this.tweens.add({ targets: slash, x: 1600, duration: 460, delay: 300, ease: 'Cubic.easeIn' });
    }
    const banner = this.collect(() => {
      this.rectangle(640, 622, 680, 50, C.ink, 0.82).setStrokeStyle(2, C.primary);
      this.text(640, 606, stage.name, 26, CSS.ivory, true);
    });
    this.enter(banner, { y: 50, alpha: 0 }, { duration: 320, delay: 320 });
  }
  private navigate(delta: number): void {
    if (this.phase === 'versus') return;
    playUiSound(this, 'menu-move', 0.4);
    if (this.phase === 'stage') {
      const page = REGIONAL_STAGES.includes(this.stageIndex) ? REGIONAL_STAGES : CLASSIC_STAGES;
      this.stageIndex = page[(page.indexOf(this.stageIndex) + delta + page.length) % page.length];
    }
    else { this.cycleFighter(delta, false); return; }
    this.render();
  }
  private switchStagePage(): void {
    this.stageIndex = REGIONAL_STAGES.includes(this.stageIndex) ? CLASSIC_STAGES[0] : REGIONAL_STAGES[0];
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }
  private cycleFighter(delta: number, sound = true): void {
    if (this.phase !== 'fighters') return;
    if (sound) playUiSound(this, 'menu-move', 0.4);
    const choice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    const index = FIGHTER_ROSTER.findIndex(f => f.id === choice.characterId);
    choice.characterId = FIGHTER_ROSTER[(index + delta + FIGHTER_ROSTER.length) % FIGHTER_ROSTER.length].id;
    this.render();
  }
  private randomFighter(): void {
    if (this.phase !== 'fighters') return;
    const choice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    const others = FIGHTER_ROSTER.filter(f => f.id !== choice.characterId);
    const pick = others[Math.floor(Math.random() * others.length)] ?? FIGHTER_ROSTER[0];
    choice.characterId = pick.id;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }
  private changeSide(): void {
    if (this.phase !== 'fighters') return;
    this.activeSide = this.activeSide === 'player' ? 'opponent' : 'player'; this.render();
  }
  private confirm(): void {
    if (this.phase === 'versus') return;
    if (this.phase === 'fighters') {
      this.phase = 'stage';
      this.render();
      this.acceptBurst();
      return;
    }
    else {
      this.phase = 'versus';
      this.transition = this.time.delayedCall(1000, () => this.scene.start('FightScene', this.matchData()));
    }
    this.render();
  }
  /**
   * Accepting the matchup: a fire VS grows out of the centre and fades, with a ring, a flash and a
   * hit. It plays on top of the arena screen, which is already interactive underneath.
   */
  private acceptBurst(): void {
    playUiSound(this, 'menu-impact', 0.7);
    if (!this.motion) return;
    const title = new Title3D(this, 640, 236, ['VS'], 40, { fontSize: 120, centered: true, shine: false, ...VS_FIRE });
    const line = title.lines[0];
    const glow = this.add.image(640, line.y, ensureGlowTexture(this)).setDepth(39).setTint(C.primary)
      .setBlendMode(Phaser.BlendModes.ADD).setScale(0.6).setAlpha(0.9);
    const ring = this.add.circle(640, line.y, 70).setStrokeStyle(10, C.gold, 1).setDepth(39).setBlendMode(Phaser.BlendModes.ADD);
    ring.isFilled = false;
    this.flourish.push(title, glow, ring);
    this.cameras.main.flash(220, 255, 120, 40).shake(240, 0.008);
    // Punch up, then swell past the screen while fading out.
    this.tweens.chain({ targets: line, tweens: [
      { scale: 1.35, duration: 110, ease: 'Back.easeOut' },
      { scale: 4.2, alpha: 0, duration: 520, ease: 'Cubic.easeIn' },
    ], onComplete: () => title.destroy() });
    this.tweens.add({ targets: glow, scaleX: 5, scaleY: 2.4, alpha: 0, duration: 560, ease: 'Cubic.easeOut', onComplete: () => glow.destroy() });
    this.tweens.add({ targets: ring, scale: 9, alpha: 0, duration: 520, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
  }
  /** Easy → Normal → Hard → Easy. Only on the fighter screen and against the CPU. */
  private cycleDifficulty(): void {
    if (this.phase !== 'fighters' || this.mode !== 'cpu') return;
    this.difficulty = CPU_DIFFICULTIES[(CPU_DIFFICULTIES.indexOf(this.difficulty) + 1) % CPU_DIFFICULTIES.length];
    this.render();
  }
  private back(): void {
    if (this.phase === 'fighters') { this.scene.start('MenuScene', this.matchData()); return; }
    this.transition?.remove(); this.transition = undefined;
    this.phase = this.phase === 'versus' ? 'stage' : 'fighters'; this.render();
  }
  private matchData() {
    return { manifest: this.manifest, stageIndex: this.stageIndex, mode: this.mode, difficulty: this.difficulty,
      playerChoice: { ...this.playerChoice }, opponentChoice: { ...this.opponentChoice } };
  }
}
