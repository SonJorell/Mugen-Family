import Phaser from 'phaser';
import { isTouchDevice } from '../ui/TouchControls';
import { performanceMode } from '../systems/DeviceSettings';
import { CLASSIC_STAGES, REGIONAL_STAGES } from '../config/stageRoute';
import { ASSET_BASE } from '../config/assetBase';
import { CPU_DIFFICULTIES, CpuDifficulty, GAME_CONFIG, GAME_MODES, GameMode, normalizeDifficulty, normalizeMode } from '../config/gameConfig';
import { FighterChoice, FIGHTER_PALETTES, FIGHTER_ROSTER, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { ensureBrushRingTexture, ensureCirclePetTexture, normalizePet, PET_KINDS, petInfo, PetKind } from '../combat/PetAssists';
import { AnimationRegistry } from '../animation/AnimationRegistry';
import { SpriteSheetLoader, SpriteSheetOptions } from '../animation/SpriteSheetLoader';
import { animationUrls, getManifest, playUiSound } from '../config/characters';
import { SelectionBackdrop } from '../ui/selection/SelectionBackdrop';
import { ensureCrispPortraitTexture, ensureTileFaceTexture } from '../ui/selection/fighterFaces';
import { ensureGlowTexture, Title3D } from '../ui/menu/MenuEffects';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio, JUKEBOX_TRACKS, jukeboxShortLabel, JukeboxTrack, normalizeJukeboxTrack } from '../systems/GameAudio';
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
  playerAssist?: PetKind;
  opponentAssist?: PetKind;
  musicTrack?: JukeboxTrack;
  selectionPhase?: 'fighters' | 'assist' | 'stage';
}

/** Fire colours of the VS, matching the fighters' names: extrusion (far, near) and face (top, bottom). */
const VS_FIRE = { side: [C.ink, C.primaryDeep] as [number, number], face: [C.gold, C.primary] as [number, number] };

const MODE_LABELS: Record<GameMode, string> = { cpu: 'CPU', training: 'Práctica', versus: 'Jugador 2' };
const ORDERED_STAGES: readonly number[] = [...REGIONAL_STAGES, ...CLASSIC_STAGES];

type Animatable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.AlphaSingle;
/** Starting offsets for an entrance: x/y are added, every other property is multiplied. */
type EnterFrom = Partial<Record<'x' | 'y' | 'scaleX' | 'scaleY' | 'alpha', number>>;

export type SelectionFocus = 'fighter' | 'assist' | 'stage';

/**
 * All-in-one Classic combat selection screen: fighters strip (+ Azar), large corner portraits,
 * circular Refuerzo medallions beside each fighter (↑↓ after picking fighter or direct click),
 * integrated center Stage selector (◀▶), corner stat bars, and 1-click launch into VS / FightScene.
 */
export class SelectionScene extends Phaser.Scene {
  private manifest!: NonNullable<SelectionData['manifest']>;
  playerChoice = normalizeChoice();
  opponentChoice = normalizeChoice(undefined, 'amethyst');
  playerAssist: PetKind = 'polar';
  opponentAssist: PetKind = 'toffe';
  musicTrack: JukeboxTrack = 'auto';
  stageIndex = 0;
  mode: GameMode = 'cpu';
  difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
  phase: 'fighters' | 'versus' = 'fighters';
  focus: SelectionFocus = 'fighter';
  activeSide: 'player' | 'opponent' = 'player';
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
  private shown: { phase?: string; player?: string; opponent?: string; pAssist?: string; oAssist?: string; stage?: number } = {};
  private get motion(): boolean { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  constructor() { super({ key: 'SelectionScene' }); }

  init(data: SelectionData): void {
    this.manifest = data?.manifest ?? getManifest(this, FIGHTER_ROSTER[0].id);
    this.playerChoice = normalizeChoice(data?.playerChoice);
    this.opponentChoice = normalizeChoice(data?.opponentChoice, 'amethyst');
    this.playerAssist = normalizePet(data?.playerAssist, 'polar');
    this.opponentAssist = normalizePet(data?.opponentAssist, this.playerAssist === 'toffe' ? 'polar' : 'toffe');
    this.musicTrack = normalizeJukeboxTrack(data?.musicTrack);
    this.stageIndex = GAME_CONFIG.STAGES[data?.stageIndex ?? 0] ? data?.stageIndex ?? 0 : 0;
    this.mode = normalizeMode(data?.mode);
    this.difficulty = normalizeDifficulty(data?.difficulty);
    this.phase = 'fighters';
    this.focus = data?.selectionPhase === 'stage' ? 'stage' : data?.selectionPhase === 'assist' ? 'assist' : 'fighter';
    this.activeSide = 'player';
    this.transition = undefined;
    this.syncPalettes();
    this.extras = []; this.flourish = []; this.live = []; this.shown = {}; this.clock = 0; this.pointerX = 0; this.pointerY = 0;
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    if (this.focus === 'fighter') announce(this, 'select');
    this.backdrop = new SelectionBackdrop(this);
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.pointerX = Phaser.Math.Clamp((pointer.x - 640) / 640, -1, 1);
      this.pointerY = Phaser.Math.Clamp((pointer.y - 360) / 360, -1, 1);
    });
    this.input.on('gameout', () => { this.pointerX = 0; this.pointerY = 0; });
    this.helpBar = this.add.rectangle(640, 686, 1280, 56, C.ink, 0.55).setDepth(20);
    this.title = this.add.text(46, 22, '', { fontFamily: FONT_IMPACT, fontSize: '44px', color: CSS.ivory }).setStroke(CSS.ink, 6).setDepth(30);
    this.steps = this.add.text(48, 76, '', { fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: CSS.tertiary }).setStroke(CSS.ink, 4).setDepth(30);
    this.help = this.add.text(640, 684, '', { fontFamily: FONT_UI, fontSize: '13.5px', fontStyle: 'bold', color: CSS.ivory })
      .setOrigin(0.5, 0).setStroke(CSS.ink, 4).setDepth(30);
    this.content = this.add.container(0, 0).setDepth(25);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const target = [...this.hitTargets].reverse().find(item => item.bounds.contains(pointer.x, pointer.y));
      target?.action();
    });

    const key = (name: string, action: () => void) => this.input.keyboard!.on('keydown-' + name, (event: KeyboardEvent) => {
      event.preventDefault(); if (!event.repeat) action();
    });
    for (const k of ['LEFT', 'A']) key(k, () => this.navigateHorizontal(-1));
    for (const k of ['RIGHT', 'D']) key(k, () => this.navigateHorizontal(1));
    for (const k of ['UP', 'W']) key(k, () => this.navigateVertical(-1));
    for (const k of ['DOWN', 'S']) key(k, () => this.navigateVertical(1));
    key('TAB', () => this.focus === 'stage' ? this.switchStagePage() : this.changeSide());
    key('Q', () => this.cycleFighter(-1));
    key('E', () => this.cycleFighter(1));
    key('R', () => this.focus === 'assist' ? this.randomAssist() : this.randomFighter());
    key('M', () => this.cycleMusic());
    key('T', () => this.openTournament());
    key('N', () => this.openLan());
    key('X', () => this.cycleDifficulty());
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

  /** True on touch screens: buttons and faces grow to TOUCH.MIN_TARGET. */
  private get touch(): boolean { return isTouchDevice(this.game); }
  private buttonHeight(height: number): number { return this.touch ? Math.max(height, GAME_CONFIG.TOUCH.MIN_TARGET) : height; }

  private clickable(rect: Phaser.GameObjects.Rectangle, action: () => void) {
    this.hitTargets.push({ bounds: rect.getBounds(), action });
    return rect.setInteractive({ useHandCursor: true });
  }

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
    const sprite = this.add.sprite(x, y, `${choice.characterId}_IDLE_0`).setOrigin(0.5, 0.975)
      .setScale(scale * 2 * rosterEntry(choice.characterId).stats.size)
      .setTint(fighterPalette(choice).tint).setFlipX(flip).play(animKey);
    this.content.add(sprite); this.bucket?.push(sprite); return sprite;
  }

  private place<T extends Animatable>(object: T): T { this.content.add(object); this.bucket?.push(object); return object; }

  private collect(build: () => void): Animatable[] {
    const outer = this.bucket, group: Animatable[] = [];
    this.bucket = group; build(); this.bucket = outer;
    outer?.push(...group);
    return group;
  }

  private enter(targets: Animatable[], from: EnterFrom, config: { duration?: number; delay?: number; ease?: string; onComplete?: () => void } = {}): void {
    if (!this.motion) { config.onComplete?.(); return; }
    targets.forEach((target, index) => {
      const to: Record<string, number> = {};
      for (const [key, value] of Object.entries(from) as [keyof EnterFrom, number][]) {
        to[key] = target[key];
        target[key] = key === 'x' || key === 'y' ? target[key] + value : target[key] * value;
      }
      this.tweens.add({
        targets: target, ...to, duration: config.duration ?? 380, delay: config.delay ?? 0,
        ease: config.ease ?? 'Cubic.easeOut', onComplete: index === 0 ? config.onComplete : undefined,
      });
    });
  }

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

  private pulseBorder(rect: Phaser.GameObjects.Rectangle, width: number, color: number): void {
    this.live.push(t => rect.setStrokeStyle(width, color, 0.62 + Math.sin(t * 4) * 0.38));
  }

  private slamTitle(x: number, y: number, word: string, fontSize: number, colors: { side?: [number, number]; face?: [number, number] },
    slam: { from: number; delay: number; shake: number; volume: number } | null): void {
    const title = new Title3D(this, x, y, [word], 26, { fontSize, centered: true, shine: false, ...colors });
    const line = title.lines[0];
    this.extras.push(title);
    this.live.push(() => title.update(this.pointerX, this.pointerY));
    const pulse = () => { if (this.motion) this.tweens.add({ targets: line, scale: 1.05, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }); };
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
    this.title.setPosition(46, 22).setAlpha(1);
    this.steps.setPosition(48, 76).setAlpha(1);
    this.help.setOrigin(0.5, 0).setPosition(640, 686).setVisible(!this.touch);
    this.syncPalettes();
    this.showVideo(this.phase === 'fighters');
    this.helpBar.setVisible(this.phase === 'versus');

    const fresh = this.shown.phase !== this.phase;
    const now = {
      phase: this.phase,
      player: this.playerChoice.characterId + this.playerChoice.paletteId,
      opponent: this.opponentChoice.characterId + this.opponentChoice.paletteId,
      pAssist: this.playerAssist,
      oAssist: this.opponentAssist,
      stage: this.stageIndex,
    };

    if (this.phase === 'fighters') {
      this.renderUnified(fresh, {
        player: !fresh && now.player !== this.shown.player,
        opponent: !fresh && now.opponent !== this.shown.opponent,
        pAssist: !fresh && now.pAssist !== this.shown.pAssist,
        oAssist: !fresh && now.oAssist !== this.shown.oAssist,
        stage: !fresh && now.stage !== this.shown.stage,
      });
    } else {
      this.renderVersus();
    }

    if (fresh) {
      if (this.shown.phase) playUiSound(this, 'menu-whoosh', 0.45);
      this.enter([this.title, this.steps], { x: -36, alpha: 0 }, { duration: 320 });
    }
    this.shown = now;
  }

  private showVideo(on: boolean): void {
    const element = document.getElementById('selection-video-bg') as HTMLVideoElement | null;
    const useVideo = on && this.motion && !performanceMode() && !!element;
    this.backdrop.setVisible(!useVideo);
    if (!element) return;
    if (!useVideo) { element.style.display = 'none'; element.pause(); return; }
    if (!element.getAttribute('src')) element.src = `${ASSET_BASE}/assets/menu/fondo%20menu%20personajes.mp4`;
    element.muted = true;
    element.style.display = 'block';
    void element.play().catch(() => { this.backdrop.setVisible(true); element.style.display = 'none'; });
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50), motion = this.motion;
    this.backdrop.update(dt, this.pointerX, this.pointerY, motion);
    if (!motion) return;
    this.clock += dt;
    for (const animate of this.live) animate(this.clock / 1000);
  }

  private portrait(x: number, foot: number, height: number, choice: FighterChoice, flip: boolean): Animatable {
    height *= rosterEntry(choice.characterId).heightCm / 183;
    const key = ensureCrispPortraitTexture(this, choice.characterId, 780);
    if (!this.textures.exists(key)) return this.preview(x, Math.min(foot, 630), 0.5, choice, flip);
    const source = this.textures.get(key).getSourceImage();
    return this.place(this.add.image(x, foot, key).setOrigin(0.5, 1).setDisplaySize(height * source.width / source.height, height)
      .setTint(fighterPalette(choice).tint).setFlipX(flip).setName(`selection-portrait-${flip ? 'opponent' : 'player'}`));
  }

  private syncPalettes(): void {
    const mirror = this.opponentChoice.characterId === this.playerChoice.characterId;
    this.playerChoice.paletteId = FIGHTER_PALETTES[0].id;
    this.opponentChoice.paletteId = FIGHTER_PALETTES[mirror ? 1 : 0].id;
  }

  private renderUnified(fresh: boolean, changed: { player: boolean; opponent: boolean; pAssist: boolean; oAssist: boolean; stage: boolean }): void {
    const stage = GAME_CONFIG.STAGES[this.stageIndex];
    const regional = REGIONAL_STAGES.includes(this.stageIndex);
    const rivalTag = this.mode === 'cpu' ? 'CPU' : this.mode === 'versus' ? '2P' : 'PRÁCTICA';

    this.title.setText('SELECCIÓN DE COMBATE');
    const fMark = this.focus === 'fighter' ? '▸ Luchador' : 'Luchador ✓';
    const aMark = this.focus === 'assist' ? '▸ Refuerzo' : this.focus === 'stage' ? 'Refuerzo ✓' : 'Refuerzo';
    const sMark = this.focus === 'stage' ? `▸ Escenario: ${stage.name}` : `Escenario: ${stage.name}`;
    this.steps.setText(`${fMark}  |  ${aMark}  |  ${sMark}`);

    if (this.focus === 'fighter') {
      this.help.setText('Q E / ← → Luchador  ·  Tab Lado  ·  ↑ ↓ Refuerzo  ·  Enter Confirmar  ·  Esc Volver');
    } else if (this.focus === 'assist') {
      this.help.setText('↑ ↓ Refuerzo  ·  Tab Lado  ·  R Azar  ·  Enter Elegir Escenario  ·  Esc Luchador');
    } else {
      this.help.setText('← → Escenario  ·  Tab Circuito  ·  M Música  ·  Enter ¡A pelear!  ·  Esc Refuerzo');
    }

    // ── Top-right quick utility chips (Música, Torneo, En red) ──
    const utilY = this.touch ? 50 : 48;
    const utilH = this.buttonHeight(38);
    const utilChips: [number, number, string, string, number, () => void][] = [
      [874, 134, `♪ ${jukeboxShortLabel(this.musicTrack)}`, 'selection-music', C.gold, () => this.cycleMusic()],
      [1022, 138, '🏆 Torneo', 'selection-tournament', C.primary, () => this.openTournament()],
      [1168, 132, '🌐 En red', 'selection-lan', C.tertiary, () => this.openLan()],
    ];
    for (const [ux, uw, label, name, accent, action] of utilChips) {
      const rect = this.clickable(
        this.rectangle(ux, utilY, uw, utilH, C.ink, 0.86).setStrokeStyle(2, accent, 0.85).setName(name),
        action,
      );
      rect.on('pointerover', () => rect.setStrokeStyle(3, C.gold, 1));
      rect.on('pointerout', () => rect.setStrokeStyle(2, accent, 0.85));
      this.text(ux, utilY - 9, label, 14.5, CSS.ivory, true).setFontStyle('bold');
    }

    // ── Left & Right Full-Body Fighter Portraits + Corner Nameplates + Stat Bars ──
    for (const side of ['player', 'opponent'] as const) {
      const player = side === 'player', x = player ? 185 : 1095, out = player ? 1 : -1;
      const edge = player ? 28 : 1252, origin = player ? 0 : 1;
      const choice = player ? this.playerChoice : this.opponentChoice;
      const entry = rosterEntry(choice.characterId);
      const accent = player ? C.primary : C.tertiary;
      const active = this.activeSide === side;
      let art!: Animatable;

      const card = this.collect(() => {
        this.clickable(this.rectangle(x, 420, 360, 540, 0x000000, 0), () => {
          this.activeSide = side;
          playUiSound(this, 'menu-move', 0.35);
          this.render();
        });
        const glow = this.place(this.add.image(x, 380, ensureGlowTexture(this)).setDisplaySize(500, 620)
          .setTint(accent).setBlendMode(Phaser.BlendModes.ADD).setAlpha(active ? 0.3 : 0.06));
        if (active) this.live.push(t => glow.setAlpha(0.24 + Math.sin(t * 2.2) * 0.06));
        art = this.portrait(x, 785, 690, choice, !player);

        // Corner fighter tag + height
        const label = this.text(edge, 554, player ? '1P · TU PERSONAJE' : `${rivalTag} · RIVAL`, 16, CSS.ivory)
          .setOrigin(origin, 0).setFontStyle('bold').setStroke(CSS.ink, 5);
        this.text(edge + out * (label.width + 10), 556, `${entry.heightCm} cm`, 13.5, CSS.gold)
          .setOrigin(origin, 0).setStroke(CSS.ink, 4).setName(`selection-height-${side}`);

        // Fire-gradient fighter name
        const name = this.text(edge, 574, entry.name.toUpperCase(), 78, CSS.gold, false, true)
          .setFontFamily(FONT_NAME).setOrigin(origin, 0).setStroke(CSS.ink, 9).setShadow(4, 4, CSS.ink, 0, true, true);
        if (name.width > 348) name.setFontSize(Math.floor(78 * 348 / name.width));
        const fill = name.context.createLinearGradient(0, 0, 0, name.height);
        fill.addColorStop(0.15, CSS.gold); fill.addColorStop(0.6, CSS.primary); fill.addColorStop(0.95, CSS.secondary);
        name.setFill(fill);

        // 3 compact stat bars directly under each fighter's name (Vida · Velocidad · Poder)
        const bars: [string, number, number][] = [
          ['Vida', Phaser.Math.Clamp((entry.stats.maxHealth - 70) / 60, 0.25, 1), 0x45e68b],
          ['Velocidad', Phaser.Math.Clamp(((entry.stats.walkSpeed + entry.stats.attackSpeed) / 2 - 0.65) / 0.65, 0.22, 1), C.tertiary],
          ['Poder', Phaser.Math.Clamp((entry.stats.damage - 0.72) / 0.52, 0.25, 1), C.primary],
        ];
        const bw = 86, bgap = 12, blockW = bw * 3 + bgap * 2;
        const startX = player ? edge : edge - blockW;
        const barY = 684;
        bars.forEach(([bLabel, frac, bColor], bi) => {
          const bx = startX + bi * (bw + bgap) + bw / 2;
          this.text(bx - bw / 2, barY - 21, bLabel, 12.5, CSS.ivory).setFontStyle('bold').setStroke(CSS.ink, 3);
          this.rectangle(bx, barY, bw, 10, 0x1a1d26, 0.92).setStrokeStyle(1.5, C.ivory, 0.85);
          const fillW = Math.max(8, Math.round((bw - 4) * frac));
          this.rectangle(bx - bw / 2 + 2 + fillW / 2, barY, fillW, 6, bColor, 1);
        });
      });

      if (fresh) this.enter(card, { x: -out * 150, alpha: 0 }, { duration: 440, delay: 50 });
      else if (changed[side]) this.enter([art], { x: -out * 64, y: 36, alpha: 0.25 }, { duration: 280, ease: 'Back.easeOut' });
    }

    // ── Circular Hand-Brushed Refuerzo Medallions beside each fighter ──
    for (const side of ['player', 'opponent'] as const) {
      const player = side === 'player';
      const pet = player ? this.playerAssist : this.opponentAssist;
      const info = petInfo(pet);
      const cx = player ? 314 : 966;
      const cy = this.touch ? 440 : 468;
      const radius = this.touch ? 44 : 50;
      const focused = this.focus === 'assist' && this.activeSide === side;
      const accent = player ? C.primary : C.tertiary;
      const assistChanged = player ? changed.pAssist : changed.oAssist;

      const badge = this.collect(() => {
        // Outer soft aura behind the brushstroke medallion
        const glow = this.place(this.add.image(cx, cy, ensureGlowTexture(this))
          .setDisplaySize(radius * 3.4, radius * 3.4)
          .setTint(focused ? C.gold : accent).setBlendMode(Phaser.BlendModes.ADD).setAlpha(focused ? 0.52 : 0.25));
        if (focused) this.live.push(t => glow.setAlpha(0.42 + Math.sin(t * 5) * 0.16));

        // Properly framed circular pet portrait (ears & snouts 100% unclipped)
        const circleKey = ensureCirclePetTexture(this, pet);
        const img = this.place(this.add.image(cx, cy, circleKey).setDisplaySize(radius * 2 - 4, radius * 2 - 4)
          .setName(`selection-assist-img-${side}`));
        if (!player) img.setFlipX(true);

        // Hand-painted brushstroke circle frame with bristles & paint splatters
        const brushKey = ensureBrushRingTexture(this, focused ? C.gold : accent, focused);
        const brushSize = Math.round((radius * 2) * (240 / 168));
        const brush = this.place(this.add.image(cx, cy, brushKey).setDisplaySize(brushSize, brushSize)
          .setName(`selection-assist-brush-${side}`));
        if (!player) brush.setFlipX(true);
        if (focused) this.live.push(t => brush.setAngle(Math.sin(t * 2.4) * 3.5));

        // Generous circular hit target (>= 104x104)
        this.clickable(
          this.rectangle(cx, cy, radius * 2 + 16, radius * 2 + 16, 0x000000, 0).setName(`selection-assist-${side}`),
          () => {
            this.activeSide = side;
            this.focus = 'assist';
            this.cycleAssist(1);
          },
        );

        // Top «REFUERZO» tag & bottom pet name clear of the brush splatters
        this.text(cx, cy - radius - (focused ? 40 : 28), 'REFUERZO', 13, focused ? CSS.gold : CSS.ivory, true)
          .setFontStyle('bold').setStroke(CSS.ink, 4);
        this.text(cx, cy + radius + (focused ? 22 : 12), info.name.toUpperCase(), 20, focused ? CSS.gold : CSS.ivory, true, true)
          .setStroke(CSS.ink, 5).setName(`selection-assist-name-${side}`);

        // Subtle ▲ / ▼ arrows when selecting Refuerzo with ↑/↓
        if (focused) {
          this.text(cx, cy - radius - 24, '▲', 14, CSS.gold, true).setStroke(CSS.ink, 3);
          this.text(cx, cy + radius + 7, '▼', 14, CSS.gold, true).setStroke(CSS.ink, 3);
        }
      });

      if (fresh) this.enter(badge, { scaleX: 0.5, scaleY: 0.5, alpha: 0 }, { duration: 360, delay: 240, ease: 'Back.easeOut' });
      else if (assistChanged) this.enter(badge, { scaleX: 0.85, scaleY: 0.85 }, { duration: 220, ease: 'Back.easeOut' });
    }

    // ── Top-Center 8-Tile Roster Strip (7 Fighters + ? Azar) ──
    const activeChoice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    const totalTiles = FIGHTER_ROSTER.length + 1;
    const TILE = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 68;
    const STEP = this.touch ? TILE + 6 : 76;
    const TOP = this.touch ? 138 : 146;

    FIGHTER_ROSTER.forEach((fighter, index) => {
      const x = 640 + (index - (totalTiles - 1) / 2) * STEP, y = TOP;
      const p1 = this.playerChoice.characterId === fighter.id;
      const p2 = this.opponentChoice.characterId === fighter.id;
      const tile = this.collect(() => {
        const frame = this.rectangle(x, y, TILE, TILE, C.ivory, 0.35).setStrokeStyle(2, C.ivory, 0.9);
        this.clickable(frame, () => {
          activeChoice.characterId = fighter.id;
          this.focus = 'fighter';
          playUiSound(this, 'menu-move', 0.4);
          this.render();
        });
        const face = ensureTileFaceTexture(this, fighter.id, TILE - 4, TILE - 4);
        if (face) this.place(this.add.image(x, y, face).setDisplaySize(TILE - 4, TILE - 4).setName(`selection-face-${fighter.id}`));
        this.rectangle(x, y + TILE / 2 - 9, TILE - 4, 16, C.ink, 0.84);
        this.text(x, y + TILE / 2 - 17, fighter.name.toUpperCase(), 12.5, p1 || p2 ? CSS.ivory : '#e6e1e5', true).setFontStyle('bold');

        if (p1) {
          const cursor = this.rectangle(x, y, TILE + 4, TILE + 4, 0x000000, 0).setStrokeStyle(3.5, C.primary);
          if (this.activeSide === 'player' && this.focus === 'fighter') this.pulseBorder(cursor, 3.5, C.primary);
        }
        if (p2) {
          const cursor = this.rectangle(x, y, TILE - 3, TILE - 3, 0x000000, 0).setStrokeStyle(3.5, C.tertiary);
          if (this.activeSide === 'opponent' && this.focus === 'fighter') this.pulseBorder(cursor, 3.5, C.tertiary);
        }
        if (p1) {
          this.text(x - TILE / 2 - 2, y - TILE / 2 - 19, '1P', 12, CSS.white)
            .setFontStyle('bold').setBackgroundColor(CSS.primary).setPadding(5, 1);
        }
        if (p2) {
          const tagX = p1 ? x + TILE / 2 + 2 : x - TILE / 2 - 2;
          const tagOrigin = p1 ? 1 : 0;
          this.text(tagX, y - TILE / 2 - 19, rivalTag === 'PRÁCTICA' ? 'PR' : rivalTag, 12, CSS.ink)
            .setFontStyle('bold').setBackgroundColor(CSS.tertiary).setPadding(5, 1).setOrigin(tagOrigin, 0);
        }
      });
      if (fresh) this.enter(tile, { y: -28, alpha: 0 }, { duration: 340, delay: 160 + index * 45, ease: 'Back.easeOut' });
    });

    // 8th tile: ? Azar
    {
      const rx = 640 + (FIGHTER_ROSTER.length - (totalTiles - 1) / 2) * STEP, ry = TOP;
      const rndTile = this.collect(() => {
        const bg = this.rectangle(rx, ry, TILE, TILE, C.ivory, 0.86).setStrokeStyle(2, C.ivory, 1).setName('selection-random');
        this.clickable(bg, () => this.randomFighter());
        bg.on('pointerover', () => bg.setStrokeStyle(3, C.gold, 1));
        bg.on('pointerout', () => bg.setStrokeStyle(2, C.ivory, 1));
        this.text(rx, ry - 26, '?', 34, CSS.ink, true, true);
        this.rectangle(rx, ry + TILE / 2 - 9, TILE - 4, 16, C.ink, 0.88);
        this.text(rx, ry + TILE / 2 - 17, 'Azar', 12.5, CSS.ivory, true).setFontStyle('bold');
      });
      if (fresh) this.enter(rndTile, { y: -28, alpha: 0 }, { duration: 340, delay: 160 + FIGHTER_ROSTER.length * 45, ease: 'Back.easeOut' });
    }

    // ── Center 3D VS Emblem (elevated cleanly above the Stage card with generous breathing room) ──
    this.slamTitle(640, this.touch ? 202 : 216, 'VS', this.touch ? 62 : 76, VS_FIRE,
      fresh ? { from: 2.5, delay: 200, shake: 0.004, volume: 0.35 } : null);

    // ── Upgraded Center Stage Selector Panel (ESCENARIO) ──
    const stW = 468, stH = this.touch ? 178 : 196;
    const stY = this.touch ? 344 : 408;
    const stFocused = this.focus === 'stage';
    const orderPos = Math.max(0, ORDERED_STAGES.indexOf(this.stageIndex));
    const stageCard = this.collect(() => {
      // Dark outer arcade bezel + top electric accent
      const outer = this.rectangle(640, stY, stW, stH, 0x12151e, 0.94)
        .setStrokeStyle(stFocused ? 3.5 : 2, stFocused ? C.gold : C.ivory, stFocused ? 1 : 0.82);
      if (stFocused) this.pulseBorder(outer, 3.5, C.gold);

      // Header bar: ESCENARIO + map counter & circuit tag
      const hdrH = 26;
      const hdrY = stY - stH / 2 + hdrH / 2;
      this.rectangle(640, hdrY, stW - 4, hdrH, 0x1c2230, 0.98);
      this.rectangle(640, stY - stH / 2 + 2.5, stW - 4, 3, stFocused ? C.gold : C.primary, 0.95);
      this.text(640 - stW / 2 + 14, hdrY - 8, 'ESCENARIO', 14, stFocused ? CSS.gold : CSS.ivory)
        .setFontStyle('bold');
      this.text(640 + stW / 2 - 14, hdrY - 8, `${orderPos + 1}/${ORDERED_STAGES.length} · ${regional ? 'ARICA' : 'CLÁSICAS'}`, 12.5, regional ? CSS.tertiary : CSS.gold)
        .setOrigin(1, 0).setFontStyle('bold');

      // Wide high-clarity map preview (aspect cover centered at iconic horizon with gentle pan)
      const dotsH = 18;
      const prevW = stW - 6;
      const prevH = stH - hdrH - dotsH - 4;
      const prevY = stY - stH / 2 + hdrH + prevH / 2 + 1;
      const src = this.textures.get(stage.textureKey).getSourceImage();
      const cover = Math.max(prevW / src.width, prevH / src.height);
      const cropW = Math.min(src.width, prevW / cover);
      const cropH = Math.min(src.height, prevH / cover);
      const img = this.place(this.add.image(640, prevY, stage.textureKey).setName('selection-stage-preview'));
      img.setScale(cover);
      const pan = (f: number) => {
        const left = (src.width - cropW) * f;
        const top = (src.height - cropH) * 0.44;
        img.setCrop(left, top, cropW, cropH);
        img.setPosition(
          640 - (left + cropW / 2 - src.width / 2) * cover,
          prevY - (top + cropH / 2 - src.height / 2) * cover,
        );
      };
      pan(0.5);
      if (src.width - cropW > 8) {
        this.live.push(t => pan(0.5 + Math.sin(t * 0.35) * 0.35));
      }

      // Rich bottom caption scrim + prominent clickable ◀ ▶ arrow pills
      const scrimH = 50;
      const scrimY = prevY + prevH / 2 - scrimH / 2;
      this.rectangle(640, scrimY, prevW, scrimH, 0x0d1018, 0.78);

      const leftArrowBg = this.rectangle(640 - prevW / 2 + 24, scrimY, 34, 34, 0x1d2433, 0.92)
        .setStrokeStyle(1.5, stFocused ? C.gold : C.ivory, 0.85);
      const rightArrowBg = this.rectangle(640 + prevW / 2 - 24, scrimY, 34, 34, 0x1d2433, 0.92)
        .setStrokeStyle(1.5, stFocused ? C.gold : C.ivory, 0.85);
      this.text(leftArrowBg.x - 1, scrimY - 10, '◀', 18, stFocused ? CSS.gold : CSS.ivory, true).setFontStyle('bold');
      this.text(rightArrowBg.x + 1, scrimY - 10, '▶', 18, stFocused ? CSS.gold : CSS.ivory, true).setFontStyle('bold');

      const nameTxt = this.text(640, scrimY - 21, stage.name, 19.5, CSS.ivory, true)
        .setFontStyle('bold').setStroke(CSS.ink, 4).setName('selection-stage-name');
      if (nameTxt.width > prevW - 104) nameTxt.setFontSize(Math.floor(19.5 * (prevW - 104) / nameTxt.width));
      this.text(640, scrimY + 4, regional ? 'Arica y Parinacota · Escenarios conectados' : 'Arenas clásicas', 12, '#cfdbe8', true).setFontStyle('bold');

      // Bottom 9-dot map indicator strip (shows all 9 arenas at a glance)
      const dotsY = stY + stH / 2 - dotsH / 2;
      this.rectangle(640, dotsY, stW - 4, dotsH, 0x141822, 0.98);
      const dotPitch = 20;
      const dotsStart = 640 - ((ORDERED_STAGES.length - 1) * dotPitch) / 2;
      ORDERED_STAGES.forEach((stIdx, i) => {
        const dx = dotsStart + i * dotPitch;
        const active = stIdx === this.stageIndex;
        const isArica = REGIONAL_STAGES.includes(stIdx);
        const dotColor = active ? C.gold : isArica ? C.tertiary : C.ivory;
        this.rectangle(dx, dotsY, active ? 14 : 6, active ? 5 : 4, dotColor, active ? 1 : 0.42);
      });

      // Generous left / right click targets covering the stage preview + arrows (>= 230 x 146)
      const prevHit = this.clickable(
        this.rectangle(640 - prevW / 4, prevY, prevW / 2, prevH, 0x000000, 0).setName('selection-stage-prev'),
        () => { this.focus = 'stage'; this.cycleStage(-1); },
      );
      prevHit.on('pointerover', () => leftArrowBg.setFillStyle(C.primary, 0.95).setStrokeStyle(2, C.gold, 1));
      prevHit.on('pointerout', () => leftArrowBg.setFillStyle(0x1d2433, 0.92).setStrokeStyle(1.5, stFocused ? C.gold : C.ivory, 0.85));

      const nextHit = this.clickable(
        this.rectangle(640 + prevW / 4, prevY, prevW / 2, prevH, 0x000000, 0).setName('selection-stage-next'),
        () => { this.focus = 'stage'; this.cycleStage(1); },
      );
      nextHit.on('pointerover', () => rightArrowBg.setFillStyle(C.primary, 0.95).setStrokeStyle(2, C.gold, 1));
      nextHit.on('pointerout', () => rightArrowBg.setFillStyle(0x1d2433, 0.92).setStrokeStyle(1.5, stFocused ? C.gold : C.ivory, 0.85));
    });
    if (fresh) this.enter(stageCard, { y: 24, alpha: 0 }, { duration: 340, delay: 280 });
    else if (changed.stage) this.enter(stageCard, { scaleX: 0.96, scaleY: 0.96 }, { duration: 180, ease: 'Back.easeOut' });

    // ── Bottom 2×2 Arcade Action Grid (Rival · Dificultad / Volver · ¡A PELEAR!) ──
    const COL = 230, W = 218, left = 640 - COL / 2, right = 640 + COL / 2;
    const [top, bottom] = this.touch ? [492, 574] : [544, 602];
    const modeIdx = GAME_MODES.indexOf(this.mode);
    const diffIdx = CPU_DIFFICULTIES.indexOf(this.difficulty);

    const row = this.collect(() => {
      const cycleMode = () => {
        this.mode = GAME_MODES[(GAME_MODES.indexOf(this.mode) + 1) % GAME_MODES.length];
        playUiSound(this, 'menu-move', 0.4);
        this.render();
      };
      if (this.mode === 'cpu') {
        this.arcadeButton(left, top, W, 'Rival: ' + MODE_LABELS[this.mode], cycleMode, false, [modeIdx, GAME_MODES.length], 'selection-mode');
        this.arcadeButton(right, top, W, 'Dificultad: ' + GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label, () => this.cycleDifficulty(), false, [diffIdx, CPU_DIFFICULTIES.length], 'selection-diff');
      } else {
        this.arcadeButton(640, top, COL + W, 'Rival: ' + MODE_LABELS[this.mode], cycleMode, false, [modeIdx, GAME_MODES.length], 'selection-mode');
      }
      this.arcadeButton(left, bottom, W, 'Volver', () => this.scene.start('MenuScene', this.matchData()), false, undefined, 'selection-back');
      this.arcadeButton(right, bottom, W, '¡A PELEAR!', () => this.launchVersus(), true, undefined, 'selection-fight');
    });
    if (fresh) this.enter(row, { y: 34, alpha: 0 }, { duration: 340, delay: 340 });
  }

  private arcadeButton(
    x: number, y: number, width: number, label: string, action: () => void,
    primary = false, pips?: [number, number], name?: string,
  ): void {
    const h = this.buttonHeight(46);
    const rect = this.clickable(
      this.rectangle(x, y, width, h, primary ? C.primary : 0x252a34, primary ? 1 : 0.9),
      action,
    ).setStrokeStyle(2, primary ? C.gold : C.ivory, primary ? 0.95 : 0.78);
    if (name) rect.setName(name);
    rect.on('pointerover', () => rect.setStrokeStyle(3, C.gold, 1));
    rect.on('pointerout', () => rect.setStrokeStyle(2, primary ? C.gold : C.ivory, primary ? 0.95 : 0.78));
    this.text(x, y - (pips ? 15 : 13), label, primary ? 23 : 18.5, primary ? CSS.white : CSS.ivory, true, primary)
      .setFontStyle(primary ? 'normal' : 'bold');
    if (pips) {
      const [activeIdx, total] = pips;
      const py = y + h / 2 - 7;
      for (let i = 0; i < total; i++) {
        const px = x + (i - (total - 1) / 2) * 16;
        this.rectangle(px, py, i === activeIdx ? 12 : 6, 4, i === activeIdx ? C.gold : C.ivory, i === activeIdx ? 1 : 0.35);
      }
    }
  }

  private renderVersus(): void {
    this.title.setText('COMBATE LISTO');
    this.steps.setText('Luchadores ✓  |  Refuerzos ✓  |  Escenario ✓');
    this.help.setText('Esc  Volver a la selección').setVisible(true);
    const stage = GAME_CONFIG.STAGES[this.stageIndex];
    const arena = this.place(this.add.image(640, 370, stage.textureKey).setDisplaySize(1280, 540).setAlpha(0.45));
    this.enter([arena], { scaleX: 1.2, scaleY: 1.2, alpha: 0 }, { duration: 950 });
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
      this.text(310, 207, `1P · Refuerzo: ${petInfo(this.playerAssist).name}`, 20, CSS.ivory, true).setFontStyle('bold').setStroke(CSS.ink, 4);
      this.text(970, 207, `${MODE_LABELS[this.mode]} · Refuerzo: ${petInfo(this.opponentAssist).name}`, 20, CSS.ivory, true).setFontStyle('bold').setStroke(CSS.ink, 4);
    });
    this.enter(names, { y: -46, alpha: 0 }, { duration: 340, delay: 140 });
    this.slamTitle(640, 270, 'VS', 112, VS_FIRE, { from: 3.4, delay: 240, shake: 0.011, volume: 0.85 });
    if (this.motion) {
      const slash = this.add.rectangle(-300, 360, 150, 1200, 0xffffff, 0.22).setAngle(24).setDepth(27).setBlendMode(Phaser.BlendModes.ADD);
      this.extras.push(slash);
      this.tweens.add({ targets: slash, x: 1600, duration: 460, delay: 300, ease: 'Cubic.easeIn' });
    }
    const banner = this.collect(() => {
      this.rectangle(640, 614, 680, 50, C.ink, 0.82).setStrokeStyle(2, C.primary);
      this.text(640, 598, stage.name, 26, CSS.ivory, true);
    });
    this.enter(banner, { y: 50, alpha: 0 }, { duration: 320, delay: 320 });
  }

  // ── Navigation & Actions ─────────────────────────────────

  private navigateHorizontal(delta: number): void {
    if (this.phase === 'versus') return;
    if (this.focus === 'stage') { this.cycleStage(delta); return; }
    if (this.focus === 'assist') { this.cycleAssist(delta); return; }
    this.cycleFighter(delta);
  }

  private navigateVertical(delta: number): void {
    if (this.phase === 'versus') return;
    if (this.focus === 'stage') { this.switchStagePage(); return; }
    this.cycleAssist(delta);
  }

  cycleStage(delta: number): void {
    if (this.phase === 'versus') return;
    const pos = ORDERED_STAGES.indexOf(this.stageIndex);
    const next = ORDERED_STAGES[(pos + delta + ORDERED_STAGES.length) % ORDERED_STAGES.length];
    this.stageIndex = next;
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private switchStagePage(): void {
    if (this.phase === 'versus') return;
    this.stageIndex = REGIONAL_STAGES.includes(this.stageIndex) ? CLASSIC_STAGES[0] : REGIONAL_STAGES[0];
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  cycleAssist(delta: number, sound = true): void {
    if (this.phase === 'versus') return;
    if (sound) playUiSound(this, 'menu-move', 0.4);
    const cur = this.activeSide === 'player' ? this.playerAssist : this.opponentAssist;
    const next = PET_KINDS[(PET_KINDS.indexOf(cur) + delta + PET_KINDS.length) % PET_KINDS.length];
    if (this.activeSide === 'player') this.playerAssist = next;
    else this.opponentAssist = next;
    this.render();
  }

  private randomAssist(): void {
    if (this.phase === 'versus') return;
    const cur = this.activeSide === 'player' ? this.playerAssist : this.opponentAssist;
    const others = PET_KINDS.filter(p => p !== cur);
    const next = others[Math.floor(Math.random() * others.length)] ?? PET_KINDS[0];
    if (this.activeSide === 'player') this.playerAssist = next;
    else this.opponentAssist = next;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  cycleMusic(): void {
    if (this.phase === 'versus') return;
    const idx = JUKEBOX_TRACKS.findIndex(t => t.id === this.musicTrack);
    this.musicTrack = JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length].id;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  private cycleFighter(delta: number, sound = true): void {
    if (this.phase === 'versus') return;
    if (sound) playUiSound(this, 'menu-move', 0.4);
    const choice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    const index = FIGHTER_ROSTER.findIndex(f => f.id === choice.characterId);
    choice.characterId = FIGHTER_ROSTER[(index + delta + FIGHTER_ROSTER.length) % FIGHTER_ROSTER.length].id;
    this.render();
  }

  private randomFighter(): void {
    if (this.phase === 'versus') return;
    const choice = this.activeSide === 'player' ? this.playerChoice : this.opponentChoice;
    const others = FIGHTER_ROSTER.filter(f => f.id !== choice.characterId);
    const pick = others[Math.floor(Math.random() * others.length)] ?? FIGHTER_ROSTER[0];
    choice.characterId = pick.id;
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  private changeSide(): void {
    if (this.phase === 'versus') return;
    this.activeSide = this.activeSide === 'player' ? 'opponent' : 'player';
    playUiSound(this, 'menu-move', 0.35);
    this.render();
  }

  openTournament(): void {
    if (this.phase === 'versus') return;
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('TournamentScene', this.matchData());
  }

  openLan(): void {
    if (this.phase === 'versus') return;
    playUiSound(this, 'menu-whoosh', 0.5);
    this.scene.start('LobbyScene', {
      ...this.matchData(),
      setup: { kind: 'classic', where: 'lan', humans: 2, fighters: 2 },
    });
  }

  confirm(): void {
    if (this.phase === 'versus') return;
    if (this.focus === 'fighter') {
      this.focus = 'assist';
      playUiSound(this, 'menu-whoosh', 0.42);
      this.render();
      return;
    }
    if (this.focus === 'assist') {
      this.focus = 'stage';
      playUiSound(this, 'menu-whoosh', 0.42);
      this.render();
      return;
    }
    this.launchVersus();
  }

  launchVersus(): void {
    if (this.phase === 'versus') return;
    this.phase = 'versus';
    this.transition = this.time.delayedCall(1000, () => this.scene.start('FightScene', this.matchData()));
    this.render();
  }

  private cycleDifficulty(): void {
    if (this.phase === 'versus' || this.mode !== 'cpu') return;
    this.difficulty = CPU_DIFFICULTIES[(CPU_DIFFICULTIES.indexOf(this.difficulty) + 1) % CPU_DIFFICULTIES.length];
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private back(): void {
    if (this.phase === 'versus') {
      this.transition?.remove();
      this.transition = undefined;
      this.phase = 'fighters';
      this.focus = 'stage';
      this.render();
      return;
    }
    if (this.focus === 'stage') { this.focus = 'assist'; playUiSound(this, 'menu-move', 0.35); this.render(); return; }
    if (this.focus === 'assist') { this.focus = 'fighter'; playUiSound(this, 'menu-move', 0.35); this.render(); return; }
    this.scene.start('MenuScene', this.matchData());
  }

  private matchData() {
    return {
      manifest: this.manifest,
      stageIndex: this.stageIndex,
      mode: this.mode,
      difficulty: this.difficulty,
      playerChoice: { ...this.playerChoice },
      opponentChoice: { ...this.opponentChoice },
      playerAssist: this.playerAssist,
      opponentAssist: this.opponentAssist,
      ...(this.musicTrack !== 'auto' ? { musicTrack: this.musicTrack } : {}),
    };
  }
}
