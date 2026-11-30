// ============================================================
// FightScene — Main combat scene
// ============================================================

import Phaser from 'phaser';
import { CpuDifficulty, GAME_CONFIG, GameMode, normalizeDifficulty, normalizeMode } from '../config/gameConfig';
import { activeKeys, keyNameFromCode, loadBindings, REMAPPABLE } from '../input/Bindings';
import { AnimationRegistry } from '../animation/AnimationRegistry';
import { SpriteSheetLoader } from '../animation/SpriteSheetLoader';
import { prepareDriveAtlas } from '../animation/DriveSpriteAtlas';
import { PlayerFighter } from '../characters/PlayerFighter';
import { TrainingOpponent } from '../characters/TrainingOpponent';
import { ComputerOpponent } from '../characters/ComputerOpponent';
import { Fighter } from '../characters/Fighter';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { InputManager } from '../input/InputManager';
import { FacingSystem } from '../systems/FacingSystem';
import { FighterController, ImpactEvent } from '../systems/FighterController';
import { ImpactEffects } from '../ui/ImpactEffects';
import { CombatJuice } from '../ui/CombatJuice';
import { StageAtmosphere } from '../ui/StageAtmosphere';
import { StageProps } from '../systems/StageProps';
import { StageTravel } from '../systems/StageTravel';
import { HitEffects } from '../systems/HitEffects';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { orientationBlocked, toggleFullscreen } from '../systems/MobileShell';
import { DeviceSettings, loadDeviceSettings, performanceMode, vibrate } from '../systems/DeviceSettings';
import { ComboTracker } from '../systems/ComboTracker';
import { ComboDisplay } from '../ui/ComboDisplay';
import { DEFAULT_TRAINING, TrainingOptions, TrainingOverlay } from '../ui/TrainingOverlay';
import { RoundSystem, RoundWinner, RoundEndReason } from '../systems/RoundSystem';
import { HUD } from '../ui/HUD';
import { FightMessages } from '../ui/FightMessages';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { FighterChoice, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { CharacterManifest, createAliasLoader, createCharacterLoader, getManifest } from '../config/characters';
import { SuperMove } from '../combat/SuperMove';
import type { ArcadeRun } from '../config/arcade';
import { recordCombo, recordMatch, recordNetMatch } from '../systems/Stats';
import { FONT_UI } from '../ui/fonts';
import { CHIP_PRIMARY } from '../ui/theme';
import { preloadFighters } from '../ui/FighterLoading';
import { BANNER_STYLES, showBanner } from '../ui/EpicBanner';
import { showRematchBar } from '../ui/RematchBar';
import { LanClient } from '../net/LanClient';
import { NetConfig, NetHost, snapFighter } from '../net/NetHost';
import type { InputManager as InputManagerType } from '../input/InputManager';
import { FighterVoice } from '../systems/FighterVoice';
import { VOICE_RESULT_DELAY_MS, VOICE_ROUND_DELAY_MS } from '../config/voices';

/** Starting marks, reused at the start of every round. */
const PLAYER_START_X = GAME_CONFIG.STAGE_WIDTH * 0.35;
const OPPONENT_START_X = GAME_CONFIG.STAGE_WIDTH * 0.65;

export class FightScene extends Phaser.Scene {
  private manifest!: CharacterManifest;
  private playerManifest!: CharacterManifest;
  private opponentManifest!: CharacterManifest;

  private player!: PlayerFighter;
  private opponent!: Fighter;
  private mode: GameMode = 'cpu';
  private inputManager2: InputManager | null = null;
  private touchControls: TouchControls | null = null;
  /** Network match (NET-LAN): this browser is the host; player 2 is a guest's buttons. */
  private net?: NetConfig;
  private netHost: NetHost | null = null;
  private netNames?: [string, string];
  private wasPlayerDashing = false;
  private netEnded = false;
  private device: DeviceSettings = loadDeviceSettings();
  private difficulty: CpuDifficulty = GAME_CONFIG.DEFAULT_CPU_DIFFICULTY;
  /** Fixed CPU seed for tests; normal play leaves it undefined. */
  private cpuSeed?: number;
  /** Present when this fight is a step of the arcade ladder. */
  private arcade?: ArcadeRun;
  /** Practice-mode tools chosen in the pause (kept across restarts). */
  private training: TrainingOptions = { ...DEFAULT_TRAINING };
  private trainingOverlay: TrainingOverlay | null = null;
  private refillTimer = 0;
  private seenAttackSerial = 0;
  private playerChoice = normalizeChoice();
  private opponentChoice = normalizeChoice(undefined, 'amethyst');
  private bodyPhysics = new PhysicsSystem();

  private registry2!: AnimationRegistry;
  private loader!: SpriteSheetLoader;
  private opponentRegistry!: AnimationRegistry;
  private opponentLoader!: SpriteSheetLoader;

  private facingSystem = new FacingSystem();
  private fighterController = new FighterController();
  private superMove!: SuperMove;
  private impacts!: ImpactEffects | HitEffects;
  private juice!: CombatJuice;
  private atmosphere!: StageAtmosphere;
  private props!: StageProps;
  private travel!: StageTravel;
  private combos = new ComboTracker();
  private comboDisplay!: ComboDisplay;
  /** Remaining freeze after a hit connects (ms). Fighters stand still; the clock runs. */
  private hitstopMs = 0;
  /** Remaining presentation slowdown right after a K.O. (ms). */
  private koSlowMs = 0;
  private roundSystem!: RoundSystem;
  private hud!: HUD;
  private messages!: FightMessages;

  private debugKey!: Phaser.Input.Keyboard.Key;
  private inputManager!: InputManager;
  private stageIndex: number = 0;
  private stageBgImage!: Phaser.GameObjects.Image;
  private fighterShadows: Phaser.GameObjects.Ellipse[] = [];

  // Stage graphics
  private stageLayer!: Phaser.GameObjects.Container;

  constructor() {
    super({ key: 'FightScene' });
  }

  init(data: { manifest: CharacterManifest; net?: NetConfig; netNames?: [string, string]; stageIndex?: number; mode?: string; difficulty?: string; cpuSeed?: number; arcade?: ArcadeRun; training?: TrainingOptions; playerChoice?: FighterChoice; opponentChoice?: FighterChoice }): void {
    this.stageIndex = GAME_CONFIG.STAGES[data?.stageIndex ?? 0] ? data?.stageIndex ?? 0 : 0;
    this.mode = data?.arcade ? 'cpu' : normalizeMode(data?.mode);
    this.net = data?.net?.role === 'host' && LanClient.active ? data.net : undefined;
    this.netNames = data?.netNames;
    if (this.net) this.mode = 'versus';
    this.netHost = null; this.netEnded = false; this.wasPlayerDashing = false;
    this.difficulty = normalizeDifficulty(data?.difficulty);
    this.cpuSeed = data?.cpuSeed;
    this.arcade = data?.arcade;
    this.training = { ...DEFAULT_TRAINING, ...(data?.training ?? {}) };
    this.refillTimer = 0;
    this.playerChoice = normalizeChoice(data?.playerChoice);
    this.opponentChoice = normalizeChoice(data?.opponentChoice, 'amethyst');
    this.playerManifest = getManifest(this, this.playerChoice.characterId);
    this.opponentManifest = getManifest(this, this.opponentChoice.characterId);
    // Menu and selection scenes still receive this to return to the same state.
    this.manifest = data?.manifest ?? this.playerManifest;
  }

  /** Downloads the chosen fighters the first time they fight (MOB-01); a rematch loads nothing. */
  preload(): void {
    if (this.playerManifest && this.opponentManifest) {
      preloadFighters(this, [this.playerManifest.characterId, this.opponentManifest.characterId]);
    }
  }

  create(): void {
    isolateSceneKeyboard(this);
    this.hitstopMs = this.koSlowMs = 0;
    const audio = GameAudio.for(this);
    audio.play('music-fight');
    this.events.on(Phaser.Scenes.Events.PAUSE, audio.pause, audio);
    this.events.on(Phaser.Scenes.Events.RESUME, audio.resume, audio);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PAUSE, audio.pause, audio);
      this.events.off(Phaser.Scenes.Events.RESUME, audio.resume, audio);
      audio.stop();
    });

    if (!this.playerManifest || !this.opponentManifest) {
      console.error('[FightScene] No manifest found — returning to menu.');
      this.scene.start('MenuScene');
      return;
    }

    this.createStage();
    this.setupAnimations();
    this.createFighters();
    this.fighterShadows = [this.player, this.opponent].map(fighter =>
      this.add.ellipse(fighter.x, GAME_CONFIG.FLOOR_Y + 2, 150, 16, 0x09121a, 0.26).setDepth(1));
    this.createSystems();
    // No keyboard footer during the fight (Jorell): the keys are in the pause menu's move list.
    // On touch screens the chip becomes a thumb-sized pause button (TOUCH.MIN_TARGET).
    const touchPause = isTouchDevice(this.game), side = GAME_CONFIG.TOUCH.MIN_TARGET;
    this.add.text(GAME_CONFIG.WIDTH - 26, 92, touchPause ? 'II' : 'Pausa · Esc', {
      fontFamily: FONT_UI, fontSize: touchPause ? '30px' : '16px', fontStyle: 'bold', ...CHIP_PRIMARY, padding: { x: 12, y: 8 },
      ...(touchPause ? { fixedWidth: side, fixedHeight: side, align: 'center', padding: { x: 0, y: (side - 36) / 2 } } : {}),
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(60).setName('fight-pause').setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseFight());

    this.debugKey = this.input.keyboard!.addKey('F1');
    this.input.keyboard!.on('keydown-F1', () => {
      GAME_CONFIG.DEBUG_MODE = !GAME_CONFIG.DEBUG_MODE;
      GAME_CONFIG.SHOW_DEBUG_TEXT = GAME_CONFIG.DEBUG_MODE;
    });
    this.input.keyboard!.on('keydown-F2', () => { if (!this.arcade && !this.travel.active && !this.superMove.active) this.cycleStage(); });
    this.input.keyboard!.on('keydown-TAB', (event: KeyboardEvent) => {
      if (this.mode === 'training' && this.training.trials && !event.repeat) {
        event.preventDefault();
        this.trainingOverlay?.nextTrial();
      }
    });
    this.input.keyboard!.on('keydown-F11', () => toggleFullscreen(this.game));
    this.input.keyboard!.on('keydown-ESC', (event: KeyboardEvent) => { if (!event.repeat) this.pauseFight(); });
    this.game.events.on(Phaser.Core.Events.BLUR, this.pauseFight, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.BLUR, this.pauseFight, this);
      this.inputManager.destroy();
      this.inputManager2?.destroy();
      this.touchControls?.destroy();
      this.touchControls = null;
      this.roundSystem = undefined!;
      this.player = undefined!;
      this.opponent = undefined!;
      this.arcade = undefined;
    });
  }

  // ── Stage ─────────────────────────────────────────────────

  private createStage(): void {
    const W = GAME_CONFIG.STAGE_WIDTH;
    const H = GAME_CONFIG.STAGE_HEIGHT;
    const currentStage = GAME_CONFIG.STAGES[this.stageIndex] ?? GAME_CONFIG.STAGES[0];

    // Background image
    if (this.textures.exists(currentStage.textureKey)) {
      this.stageBgImage = this.add.image(W / 2 - (W - GAME_CONFIG.WIDTH) * .05, H / 2, currentStage.textureKey)
        .setDepth(0).setScrollFactor(.90, 1);
      this.stageBgImage.setDisplaySize(W, H);
    } else {
      this.drawCityBackground(W, H);
    }

    // Subtle stage-edge floor markers
    this.add.rectangle(40, GAME_CONFIG.FLOOR_Y - 12, 4, 28, 0xffb02e, 0.25).setDepth(3);
    this.add.rectangle(W - 40, GAME_CONFIG.FLOOR_Y - 12, 4, 28, 0xffb02e, 0.25).setDepth(3);
    this.device = loadDeviceSettings();
    this.atmosphere = new StageAtmosphere(this, this.stageIndex, performanceMode(this.device));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.atmosphere.destroy());

    // Debug grid
    if (GAME_CONFIG.DEBUG_MODE) {
      const dbg = this.add.graphics().setDepth(5);
      dbg.lineStyle(1, 0x444444, 0.3);
      for (let x = 0; x < W; x += 100) {
        dbg.lineBetween(x, 0, x, H);
      }
      for (let y = 0; y < H; y += 100) {
        dbg.lineBetween(0, y, W, y);
      }
      dbg.lineStyle(2, 0xff6600, 0.6);
      dbg.lineBetween(0, GAME_CONFIG.FLOOR_Y, W, GAME_CONFIG.FLOOR_Y);
    }

    // Camera setup
    // The top 80 px remain covered by the fixed HUD when following a double jump.
    this.cameras.main.setBounds(0, -80, W, GAME_CONFIG.HEIGHT + 80);
    this.cameras.main.scrollY = 0;
    this.cameras.main.setZoom(GAME_CONFIG.CAMERA_ZOOM);
  }

  private cycleStage(): void {
    this.enterStage((this.stageIndex + 1) % GAME_CONFIG.STAGES.length);
  }

  private enterStage(index: number): void {
    this.stageIndex = index;
    const currentStage = GAME_CONFIG.STAGES[this.stageIndex];
    if (this.stageBgImage && this.textures.exists(currentStage.textureKey)) {
      this.stageBgImage.setTexture(currentStage.textureKey);
      this.stageBgImage.setDisplaySize(GAME_CONFIG.STAGE_WIDTH, GAME_CONFIG.STAGE_HEIGHT);
    }
    this.atmosphere?.setStage(this.stageIndex);
    this.props.setStage(index);
  }

  private drawCityBackground(W: number, _H: number): void {
    const g = this.add.graphics().setDepth(0);

    // Buildings
    const buildings = [
      { x: 100, w: 120, h: 300, color: 0x1a1a3e },
      { x: 250, w: 80,  h: 200, color: 0x111128 },
      { x: 450, w: 140, h: 350, color: 0x0d0d20 },
      { x: 700, w: 90,  h: 280, color: 0x1a1a3e },
      { x: 900, w: 160, h: 320, color: 0x111128 },
      { x: 1100, w: 100, h: 250, color: 0x0d0d20 },
      { x: 1300, w: 130, h: 300, color: 0x1a1a3e },
      { x: 1500, w: 80,  h: 220, color: 0x111128 },
      { x: 1700, w: 150, h: 360, color: 0x0d0d20 },
      { x: 1950, w: 100, h: 280, color: 0x1a1a3e },
      { x: 2100, w: 120, h: 300, color: 0x111128 },
      { x: 2250, w: 80,  h: 200, color: 0x0d0d20 },
    ];

    for (const b of buildings) {
      g.fillStyle(b.color);
      g.fillRect(b.x, GAME_CONFIG.FLOOR_Y - b.h, b.w, b.h);

      // Windows
      g.fillStyle(0x334455, 0.8);
      for (let wy = GAME_CONFIG.FLOOR_Y - b.h + 20; wy < GAME_CONFIG.FLOOR_Y - 20; wy += 30) {
        for (let wx = b.x + 10; wx < b.x + b.w - 10; wx += 25) {
          if (Math.random() > 0.4) {
            g.fillRect(wx, wy, 12, 12);
          }
        }
      }
    }

    // Moon / light source
    g.fillStyle(0xddddff, 0.9);
    g.fillCircle(W * 0.8, 80, 40);
    g.fillStyle(0x8888dd, 0.2);
    g.fillCircle(W * 0.8, 80, 70);
  }

  // ── Animation Setup ───────────────────────────────────────

  private setupAnimations(): void {
    // Each fighter's textures are processed under its own character id.
    const player = createCharacterLoader(this, this.playerManifest);
    this.registry2 = player.registry;
    this.loader = player.loader;
    if (this.opponentManifest.characterId !== this.playerManifest.characterId) {
      createCharacterLoader(this, this.opponentManifest);
    }

    // The rival reuses those processed textures through a per-character alias, so its
    // animation keys never collide with the player's nor with a different earlier rival.
    const rival = createAliasLoader(this, `${this.opponentManifest.characterId}_rival`, this.opponentManifest);
    this.opponentRegistry = rival.registry;
    this.opponentLoader = rival.loader;
    if (this.playerChoice.characterId === 'cesar' || this.opponentChoice.characterId === 'cesar') {
      prepareDriveAtlas(this);
    }

    console.log(`[FightScene] Available animations: ${this.registry2.getAvailable().join(', ')}`);
  }

  // ── Fighters ──────────────────────────────────────────────


  private createFighters(): void {
    // On a network match player 2 is a guest's buttons, so player 1 keeps every key.
    const bindings = loadBindings(), versus = this.mode === 'versus' && !this.net;
    if (this.net && LanClient.active) this.netHost = new NetHost(this, LanClient.active, this.net.seats, () => this.onNetLeft());
    const p2KeySet = versus ? new Set(REMAPPABLE.flatMap(a => bindings.p2[a])) : null;
    const hideOnKey = (event: KeyboardEvent) => {
      if (!p2KeySet) return true;
      const name = keyNameFromCode(event.keyCode, Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>);
      return !name || !p2KeySet.has(name);
    };
    this.device = loadDeviceSettings();
    this.touchControls = isTouchDevice(this.game) ? new TouchControls(this, hideOnKey, this.device) : null;
    this.inputManager = new InputManager(this, activeKeys(bindings, 'p1', versus), 0, this.touchControls);
    this.inputManager2 = this.netHost ? this.netHost.inputFor(1) as unknown as InputManagerType
      : versus ? new InputManager(this, activeKeys(bindings, 'p2', true), 1) : null;

    this.player = new PlayerFighter({
      scene: this,
      registry: this.registry2,
      loader: this.loader,
      characterId: this.playerManifest.characterId,
      x: PLAYER_START_X,
      y: GAME_CONFIG.FLOOR_Y,
      maxHealth: rosterEntry(this.playerChoice.characterId).stats.maxHealth,
      scale: GAME_CONFIG.CHAR_SCALE,
      stats: rosterEntry(this.playerChoice.characterId).stats,
    }, this.inputManager);

    const opponentOptions = {
      scene: this,
      registry: this.opponentRegistry,
      loader: this.opponentLoader,
      characterId: this.opponentChoice.characterId,
      x: OPPONENT_START_X,
      y: GAME_CONFIG.FLOOR_Y,
      maxHealth: rosterEntry(this.opponentChoice.characterId).stats.maxHealth,
      scale: GAME_CONFIG.CHAR_SCALE,
      stats: rosterEntry(this.opponentChoice.characterId).stats,
    };
    this.opponent = this.mode === 'training' ? new TrainingOpponent(opponentOptions)
      : this.inputManager2 ? new PlayerFighter(opponentOptions, this.inputManager2)
        : new ComputerOpponent(opponentOptions, { difficulty: this.difficulty, seed: this.cpuSeed });
    this.player.sprite.setTint(fighterPalette(this.playerChoice).tint);
    this.opponent.sprite.setTint(fighterPalette(this.opponentChoice).tint);
    this.facingSystem.update(this.player, this.opponent);
    // Voice lines (AUD-02): only fighters with recorded lines speak; forward to guests in multiplayer.
    const relayVoice = (slot: number) => (key: string) => this.netHost?.event({ k: 'voice', x: slot, y: 0, s: key });
    const relaySfx = (key: string) => { if (key === 'voice-canto' || key === 'hit-special') this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: key }); };
    this.player.voice = FighterVoice.for(this, this.playerChoice.characterId, relayVoice(0));
    this.opponent.voice = FighterVoice.for(this, this.opponentChoice.characterId, relayVoice(1));
    this.player.onSound = relaySfx;
    this.opponent.onSound = relaySfx;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.player?.voice?.stop(); this.opponent?.voice?.stop(); });
  }

  // ── Systems ───────────────────────────────────────────────

  private createSystems(): void {
    this.props = new StageProps(this, event => this.onImpact(event), (a,d,damage) => this.scaleComboHit(a,d,damage), this.mode === 'versus');
    this.props.resetRound(this.stageIndex);
    this.travel = new StageTravel(this, index => this.enterStage(index));
    this.player.tryStageProp = () => this.props.reserve(this.player, this.opponent);
    this.opponent.tryStageProp = () => this.props.reserve(this.opponent, this.player);
    if (this.opponent instanceof ComputerOpponent) this.opponent.nearStageProp = () => !!this.props.nearby(this.opponent, this.player);
    this.superMove = new SuperMove(this, fighter =>
      rosterEntry(fighter === this.player ? this.playerChoice.characterId : this.opponentChoice.characterId),
      () => GAME_CONFIG.STAGES[this.stageIndex].textureKey);
    this.fighterController.onSuperHit = (attacker, defender) => {
      this.props.endAction();
      this.hitstopMs = 0; this.combos.reset(); this.comboDisplay.clear();
      this.netHost?.event({ k: 'combo-clear', x: 0, y: 0 });
      if (attacker === this.player && this.trainingOverlay?.recordTrialAction('SPECIAL_ATTACK')) {
        this.juice.showCallout(0, '¡RETO COMPLETADO!', '#8ef0b0');
      }
      this.juice.clearFlashes([this.player, this.opponent]);
      this.superMove.start(attacker, defender);
      this.netHost?.update(0, () => this.netSnapshot(), true);
    };
    this.comboDisplay = new ComboDisplay(this);
    this.combos = new ComboTracker();
    this.combos.onChange = (attacker, combo) => {
      const side = attacker === this.player ? 0 : 1;
      this.comboDisplay.show(side, combo);
      this.netHost?.event({ k: 'combo', x: side, y: combo.hits, s: String(combo.damage) });
    };
    this.combos.onEnd = (attacker, combo) => {
      const side = attacker === this.player ? 0 : 1;
      this.comboDisplay.end(side);
      this.netHost?.event({ k: 'combo-end', x: side, y: 0 });
      if (attacker === this.player) this.trainingOverlay?.resetTrialProgress();
      // Only human players set records: player 1 always, the rival only in a two-player match.
      if (attacker === this.player) recordCombo(combo.hits, combo.damage, this.playerChoice.characterId);
      else if (this.mode === 'versus') recordCombo(combo.hits, combo.damage, this.opponentChoice.characterId);
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.comboDisplay.destroy());
    this.trainingOverlay = this.mode === 'training' ? new TrainingOverlay(this, this.training, this.playerChoice.characterId) : null;
    this.seenAttackSerial = this.player.attackSerial;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.trainingOverlay?.destroy(); this.trainingOverlay = null; });
    // Contact sparks: pixel-art pixelfx bursts (GAME_CONFIG.HIT_EFFECTS) or the vector ones. CombatJuice adds the
    // rest (dust, afterimages, hit flash, callouts) and never draws contact sparks, so nothing is doubled.
    this.impacts = GAME_CONFIG.HIT_EFFECTS && !performanceMode(this.device) ? new HitEffects(this) : new ImpactEffects(this);
    this.juice = new CombatJuice(this);
    this.juice.register(this.player);
    this.juice.register(this.opponent);
    this.player.onThrowTech = () => this.juice.showCallout(0, '¡AGARRE ROTO!', '#7fd4ff');
    this.opponent.onThrowTech = () => this.juice.showCallout(1, '¡AGARRE ROTO!', '#7fd4ff');
    this.fighterController.onImpact = event => this.onImpact(event);
    this.fighterController.scaleHit = (attacker, defender, damage) => this.scaleComboHit(attacker, defender, damage);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.impacts.destroy(); this.juice.destroy(); });
    this.roundSystem = new RoundSystem(this);
    this.roundSystem.onRoundEnd = (winner, reason) => this.onRoundEnd(winner, reason);
    // Voiced fighters call the round after the announcer (AUD-02).
    this.roundSystem.onIntro = () => this.time.delayedCall(VOICE_ROUND_DELAY_MS, () => {
      this.player?.voice?.say('roundStart'); this.opponent?.voice?.say('roundStart');
    });

    const playerName = rosterEntry(this.playerChoice.characterId).name.toUpperCase();
    const opponentName = rosterEntry(this.opponentChoice.characterId).name.toUpperCase();
    const p1Tag = this.netNames?.[0] ? this.netNames[0].toUpperCase() : (this.mode === 'versus' ? 'JUGADOR 1' : 'JUGADOR');
    const p2Tag = this.netNames?.[1] ? this.netNames[1].toUpperCase() : 'JUGADOR 2';
    this.hud = new HUD(
      this,
      `${playerName} · ${p1Tag}`,
      this.mode === 'training' ? 'MUÑECO · PRÁCTICA' : this.mode === 'versus' ? `${opponentName} · ${p2Tag}`
        : `${opponentName} · CPU ${GAME_CONFIG.CPU_DIFFICULTY[this.difficulty].label.toUpperCase()}`,
      this.player.maxHealth,
      this.opponent.maxHealth,
      [this.playerChoice.characterId, this.opponentChoice.characterId],
      [fighterPalette(this.playerChoice).tint, fighterPalette(this.opponentChoice).tint],
    );
    this.messages = new FightMessages(this, this.mode === 'versus');
    this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);

    this.roundSystem.startRound();
  }

  /** Timeouts compare remaining health as a share, so a 125-HP fighter gets no free win. */
  private healthPct(fighter: Fighter): number {
    return fighter.currentHealth <= 0 ? 0 : fighter.currentHealth / fighter.maxHealth * GAME_CONFIG.MAX_HEALTH;
  }

  // ── Camera follow ─────────────────────────────────────────

  private updateCamera(): void {
    for (const [i, fighter] of [this.player, this.opponent].entries()) {
      const height = Math.max(0, GAME_CONFIG.FLOOR_Y - fighter.y);
      this.fighterShadows[i].setX(fighter.x).setScale(1 / (1 + height / 600))
        .setAlpha(0.26 / (1 + height / 300));
    }
    const midX = (this.player.x + this.opponent.x) / 2;
    const targetX = Phaser.Math.Clamp(
      midX - GAME_CONFIG.WIDTH / 2,
      0,
      GAME_CONFIG.STAGE_WIDTH - GAME_CONFIG.WIDTH,
    );
    this.cameras.main.scrollX = Phaser.Math.Linear(
      this.cameras.main.scrollX,
      targetX,
      0.08
    );
    const targetY = Phaser.Math.Clamp(Math.min(this.player.y, this.opponent.y) - (GAME_CONFIG.FLOOR_Y - 220), -80, 0);
    this.cameras.main.scrollY = Phaser.Math.Linear(this.cameras.main.scrollY, targetY, 0.12);
  }

  // ── Hit feel ──────────────────────────────────────────────

  private onImpact(event: ImpactEvent): void {
    const feel = GAME_CONFIG.HIT_FEEL;
    const strength = event.result === 'parried' ? 'parry'
      : event.result === 'blocked' ? 'block'
        : event.attack.causesKnockdown ? 'knockdown'
          : event.attack.feel ?? (event.attack.name.startsWith('HEAVY') ? 'heavy' : 'light');
    this.hitstopMs = Math.max(this.hitstopMs, strength === 'parry' ? GAME_CONFIG.PARRY.HITSTOP_MS : feel.HITSTOP_MS[strength]);
    if (event.result === 'hit') this.combos.registerHit(event.attacker, event.defender, event.damage);
    if (this.trainingOverlay && event.attacker === this.player) {
      this.trainingOverlay.recordContact(event.attack, Math.floor(event.attacker.combatState.stateTimer * 60 / 1000 + 1e-6));
      if (event.result === 'hit' && this.trainingOverlay.recordTrialAction(event.attack.name)) {
        this.juice.showCallout(0, '¡RETO COMPLETADO!', '#8ef0b0');
      }
    }
    this.impacts.spawn(event.x, event.y, strength === 'knockdown' ? 'heavy' : strength, event.defender.facingRight, !!event.crouchBlock);
    this.netHost?.event({ k: 'hit', x: Math.round(event.x), y: Math.round(event.y), s: strength });
    this.juice.flashHit(event.defender, event.result === 'blocked' || event.result === 'parried');
    // Phones: a short buzz for player 1's hits (stronger when hit), unless turned off.
    if (this.touchControls) {
      const buzz = GAME_CONFIG.TOUCH.VIBRATE_MS;
      if (event.defender === this.player && event.result === 'hit') vibrate(buzz.HURT, this.device);
      else if (event.attacker === this.player) vibrate(event.result === 'hit' ? buzz.HIT : buzz.BLOCKED, this.device);
    }
    const attackerSide: 0 | 1 = event.attacker === this.player ? 0 : 1;
    const defenderSide: 0 | 1 = attackerSide === 0 ? 1 : 0;
    if (event.result === 'parried') this.juice.showCallout(defenderSide, '¡GUARDIA JUSTA!', '#ffd84d');
    else if (event.counterHit) this.juice.showCallout(attackerSide, '¡CONTRAATAQUE!', '#ff8533');
    else if (event.openedGuard === 'low') this.juice.showCallout(attackerSide, '¡GOLPE BAJO!', '#ffd166');
    else if (event.openedGuard === 'overhead') this.juice.showCallout(attackerSide, '¡AÉREO!', '#ffd166');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && (strength === 'heavy' || strength === 'knockdown')) {
      const shake = feel.SHAKE[strength];
      this.cameras.main.shake(shake.duration, shake.intensity);
    }
    if (this.roundSystem.phase === 'FIGHT' && this.travel.begin(this.stageIndex, event)) {
      this.props.endAction();
      this.hitstopMs = 0;
      this.fighterShadows.forEach(shadow => shadow.setVisible(false));
    }
  }

  /** Damage scaling and limits for the next hit of a combo (GAME_CONFIG.COMBO). */
  private scaleComboHit(attacker: Fighter, defender: Fighter, damage: number): { damage: number; endCombo: boolean } {
    const c = GAME_CONFIG.COMBO, combo = this.combos.ongoing(attacker, defender);
    const prior = combo?.hits ?? 0, dealt = combo?.damage ?? 0;
    const scale = prior < c.FREE_HITS ? 1 : Math.max(c.MIN_SCALE, 1 - c.SCALE_STEP * (prior - c.FREE_HITS + 1));
    const room = Math.max(0, Math.floor(c.DAMAGE_CAP * defender.maxHealth) - dealt);
    const scaled = Math.min(room, Math.max(1, Math.round(damage * scale)));
    return { damage: scaled, endCombo: prior + 1 >= c.MAX_HITS || scaled >= room };
  }

  /** Practice tools toggled from the pause menu. */
  setTrainingOptions(options: TrainingOptions): void {
    this.training = { ...options };
    this.trainingOverlay?.setOptions(this.training);
  }

  get trainingOptions(): TrainingOptions { return { ...this.training }; }

  /** Feeds the practice overlay and refills health once the dummy is left alone. */
  private updateTraining(delta: number): void {
    const overlay = this.trainingOverlay;
    if (!overlay) return;
    overlay.tick(delta);
    overlay.recordInput(this.player.lastInput, this.player.facingRight);
    const dashing = this.player.combatState.state === 'DASHING' && !this.player.dashBack;
    if (dashing && !this.wasPlayerDashing) overlay.recordTrialAction('DASH');
    this.wasPlayerDashing = dashing;
    if (this.player.attackSerial !== this.seenAttackSerial) {
      this.seenAttackSerial = this.player.attackSerial;
      const def = this.player.getActiveAttackDef();
      if (def) overlay.recordAttack(def);
    }
    const busy = this.combos.get(this.player) !== null
      || ['HIT', 'STUNNED', 'KNOCKED_DOWN', 'GETTING_UP', 'BLOCKSTUN'].includes(this.opponent.combatState.state);
    const hurt = this.player.currentHealth < this.player.maxHealth || this.opponent.currentHealth < this.opponent.maxHealth;
    if (!this.training.refill || busy || !hurt) { this.refillTimer = 0; return; }
    this.refillTimer += delta;
    if (this.refillTimer >= GAME_CONFIG.TRAINING.REFILL_DELAY_MS) {
      this.refillTimer = 0;
      this.player.currentHealth = this.player.maxHealth;
      this.opponent.currentHealth = this.opponent.maxHealth;
    }
  }

  /** True while a landed hit holds both fighters still. */
  get inHitstop(): boolean { return this.hitstopMs > 0; }

  // ── Round callbacks ───────────────────────────────────────

  private onRoundEnd(winner: RoundWinner, reason: RoundEndReason): void {
    this.props.endAction();
    this.superMove.cancel();
    this.hitstopMs = 0;
    this.juice.clearFlashes([this.player, this.opponent]);
    this.combos.reset();
    this.comboDisplay.end(0); this.comboDisplay.end(1);
    if (reason === 'ko') {
      this.koSlowMs = 380;
      const fallen = winner === 'player' ? this.opponent : this.player;
      this.juice.spawnKoFlash(fallen.x, fallen.y);
    }
    const wins = this.roundSystem.wins;
    this.hud.setRoundWins(wins.player, wins.opponent);
    this.player.finishRound(winner === 'draw' ? 'IDLE' : winner === 'player' ? 'VICTORY' : 'DEFEAT');
    this.opponent.finishRound(winner === 'draw' ? 'IDLE' : winner === 'opponent' ? 'VICTORY' : 'DEFEAT');

    if (this.mode === 'training') {
      // Practice mode never ends the session: briefly show the K.O. / timeout and reset cleanly.
      this.messages.showRoundResult(winner, reason, { player: 0, opponent: 0 });
      this.time.delayedCall(GAME_CONFIG.ROUND_TRANSITION_MS, () => this.resetPracticeRound());
      return;
    }

    if (this.roundSystem.matchOver) {
      // Best of 3 decided (or round cap reached): announce the match and return to the menu.
      const matchWinner = this.roundSystem.matchWinner;
      recordMatch(this.mode, this.playerChoice.characterId, matchWinner);
      if (this.net) recordNetMatch(matchWinner === 'player');
      const winnerChoice = matchWinner === 'player' ? this.playerChoice : matchWinner === 'opponent' ? this.opponentChoice : null;
      const winnerEntry = winnerChoice ? rosterEntry(winnerChoice.characterId) : null;
      this.messages.showResult(matchWinner, reason, winnerEntry ? `${winnerEntry.name}: «${winnerEntry.victoryQuote}»` : undefined);
      this.netHost?.update(0, () => this.netSnapshot(), true);
      const winner = this.roundSystem.matchWinner;
      if (winner !== 'draw') this.time.delayedCall(VOICE_RESULT_DELAY_MS, () => {
        (winner === 'player' ? this.player : this.opponent)?.voice?.say('victory');
        (winner === 'player' ? this.opponent : this.player)?.voice?.say('defeat');
      });
      if (this.net || this.arcade) {
        this.time.delayedCall(GAME_CONFIG.MATCH_END_MS, () => this.leaveMatch(winner));
      } else {
        const w = this.roundSystem.wins;
        this.time.delayedCall(1100, () => showRematchBar(this, {
          summary: `${w.player} – ${w.opponent}`,
          autoMenuMs: 4200,
          onRematch: () => this.scene.start('FightScene', this.getMatchData()),
          onSelect: () => this.scene.start('SelectionScene', { ...this.getMatchData(), selectionPhase: 'fighters' }),
          onMenu: () => this.leaveMatch(winner),
        }));
      }
      return;
    }

    this.messages.showRoundResult(winner, reason, wins);
    this.netHost?.update(0, () => this.netSnapshot(), true);
    this.time.delayedCall(GAME_CONFIG.ROUND_TRANSITION_MS, () => this.startNextRound());
  }

  /** After the deciding round: back to the arcade ladder, or to the menu for a free match. */
  leaveMatch(winner: RoundWinner): void {
    if (this.net) {
      LanClient.active?.send({ t: 'end' });
      this.scene.start('LobbyScene', { setup: this.net.setup, rematch: true });
      return;
    }
    if (this.arcade) this.scene.start('ArcadeScene', { run: this.arcade, result: winner });
    else this.scene.start('MenuScene', this.getMatchData());
  }

  /** Puts both fighters back on their marks with full health and plays the next round's intro. */
  private startNextRound(): void {
    this.props.resetRound(this.stageIndex);
    this.player.resetForRound(PLAYER_START_X);
    this.opponent.resetForRound(OPPONENT_START_X);
    this.facingSystem.update(this.player, this.opponent);
    this.hud.update(this.player, this.opponent, GAME_CONFIG.ROUND_TIME);
    this.roundSystem.nextRound();
  }

  /** Resets both fighters and round counters in place so practice mode continues indefinitely. */
  private resetPracticeRound(): void {
    this.props.resetRound(this.stageIndex);
    this.player.resetForRound(PLAYER_START_X);
    this.opponent.resetForRound(OPPONENT_START_X);
    this.facingSystem.update(this.player, this.opponent);
    this.hud.setRoundWins(0, 0);
    this.hud.update(this.player, this.opponent, GAME_CONFIG.ROUND_TIME);
    this.roundSystem.reset();
  }

  // ── Network (NET-LAN) ─────────────────────────────────────

  /** What the guest draws: both fighters, the clock, the camera and the result. */
  private netSnapshot() {
    const cam = this.cameras.main, phase = this.roundSystem.phase, over = phase === 'END' && this.roundSystem.matchOver;
    const winner = this.roundSystem.matchWinner;
    return {
      kind: 'classic' as const, phase, time: this.roundSystem.timeLeft, cam: { x: cam.scrollX, y: cam.scrollY, zoom: cam.zoom },
      stage: this.stageIndex, round: this.roundSystem.round, wins: [this.roundSystem.wins.player, this.roundSystem.wins.opponent] as [number, number],
      f: [snapFighter(this.player), snapFighter(this.opponent)], super: this.superMove?.active ?? false,
      superInfo: this.superMove?.syncState(f => f === this.player ? 0 : f === this.opponent ? 1 : -1) ?? null,
      winner: over ? (winner === 'draw' ? null : winner === 'player' ? 'J1' : 'J2') : undefined,
    };
  }

  /** The guest left: the match cannot go on with one player, so it ends with a notice. */
  private onNetLeft(): void {
    if (this.netEnded) return;
    this.netEnded = true;
    showBanner(this, 'J2 SE DESCONECTÓ', { ...BANNER_STYLES.draw, caption: 'La pelea en red terminó', hold: 1800 });
    this.time.delayedCall(2000, () => this.scene.start('LobbyScene', { setup: this.net?.setup, rematch: true }));
  }

  // ── Pause ─────────────────────────────────────────────────

  private pauseFight(): void {
    if (!this.scene.isActive() || this.scene.isActive('PauseScene')) return;
    this.input.keyboard?.resetKeys();
    this.scene.launch('PauseScene', this.getMatchData());
    this.scene.pause();
  }

  getMatchData() {
    return { manifest: this.manifest, net: this.net, stageIndex: this.stageIndex, mode: this.mode, difficulty: this.difficulty, arcade: this.arcade,
      training: { ...this.training },
      playerChoice: { ...this.playerChoice }, opponentChoice: { ...this.opponentChoice } };
  }

  // ── Update ────────────────────────────────────────────────

  update(_time: number, delta: number): void {
    if (!this.roundSystem || !this.player || !this.opponent) return;
    this.netHost?.update(delta, () => this.netSnapshot());
    // A phone turned upright covers the game with «Gira el teléfono»: the fight waits in the pause.
    if (orientationBlocked()) { this.pauseFight(); return; }
    delta = Math.min(Math.max(delta, 0), 50);
    // Pixel sparks keep playing through hitstop, supers and the round end.
    if (this.impacts instanceof HitEffects) this.impacts.update(delta);
    if (this.travel.active) {
      this.travel.update(delta);
      this.atmosphere.update(delta);
      this.juice.update(delta, [this.player, this.opponent]);
      this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);
      if (!this.travel.active) {
        this.fighterShadows.forEach(shadow => shadow.setVisible(true));
        this.updateCamera();
      }
      return;
    }
    if (this.superMove.active) {
      this.superMove.update(delta);
      this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);
      if (!this.superMove.active) this.roundSystem.update(0, this.healthPct(this.player), this.healthPct(this.opponent));
      return;
    }

    // During round end, keep advancing animations so VICTORY and DEFEAT play out completely
    if (this.roundSystem.phase === 'END') {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let animDelta = delta;
      if (this.koSlowMs > 0) {
        this.koSlowMs = Math.max(0, this.koSlowMs - delta);
        if (!reduced) animDelta = delta * 0.35;
      }
      this.player.updatePresentation(animDelta);
      this.opponent.updatePresentation(animDelta);
      this.atmosphere?.update(animDelta);
      this.juice?.update(delta, [this.player, this.opponent]);
      this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);
      this.updateCamera();
      return;
    }

    if (this.roundSystem.phase !== 'FIGHT') {
      // Still update round intro
      this.roundSystem.update(delta, this.healthPct(this.player), this.healthPct(this.opponent));
      this.player.updatePresentation(delta);
      this.opponent.updatePresentation(delta);
      this.atmosphere?.update(delta);
      this.facingSystem.update(this.player, this.opponent);
      this.updateCamera();
      return;
    }

    if (this.hitstopMs > 0) {
      // Hitstop: fighters and their timers hold still while the round clock keeps its pace.
      this.hitstopMs = Math.max(0, this.hitstopMs - delta);
      this.roundSystem.update(delta, this.healthPct(this.player), this.healthPct(this.opponent));
      this.atmosphere?.update(delta);
      this.juice?.update(delta, [this.player, this.opponent]);
      this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);
      this.updateCamera();
      return;
    }

    // Update fighters
    this.facingSystem.update(this.player, this.opponent);
    if (this.opponent instanceof ComputerOpponent) this.opponent.think(delta, this.player);
    this.player.update(delta);
    this.opponent.update(delta);
    this.bodyPhysics.resolve(this.player, this.opponent);
    this.atmosphere?.update(delta);
    this.juice?.update(delta, [this.player, this.opponent]);

    // Facing
    this.facingSystem.update(this.player, this.opponent);

    // Collision detection (both directions)
    this.fighterController.checkCollisions(this.player, this.opponent);
    if (!this.superMove.active && !this.travel.active) this.fighterController.checkCollisions(this.opponent, this.player);
    if (this.superMove.active || this.travel.active) { this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft); return; }
    this.props.update(delta, this.player, this.opponent);
    this.combos.update();
    this.updateTraining(delta);

    // A gamepad's Start button pauses like Esc.
    if (this.player.lastInput?.pause || (this.opponent instanceof PlayerFighter && this.opponent.lastInput?.pause)) {
      this.pauseFight();
      return;
    }

    // Round logic
    this.roundSystem.update(delta, this.healthPct(this.player), this.healthPct(this.opponent));

    // HUD
    this.touchControls?.setSuperReady(this.player.superReady);
    this.hud.update(this.player, this.opponent, this.roundSystem.timeLeft);

    // Camera
    this.updateCamera();
  }
}
