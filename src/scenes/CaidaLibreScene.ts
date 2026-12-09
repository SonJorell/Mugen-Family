// ============================================================
// CaidaLibreScene — «Caída Libre»: platform fight for 2 to 6 fighters, everyone against everyone (FUN-10)
// ============================================================

import Phaser from 'phaser';
import { CpuDifficulty, effectiveItemMode, GAME_CONFIG, GameMode, MatchRules, normalizeDifficulty, normalizeMode, normalizeRules } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, FighterChoice, fighterPalette, normalizeChoice, rosterEntry } from '../config/roster';
import { createAliasLoader, createCharacterLoader, getManifest } from '../config/characters';
import { activeKeys, keyNameFromCode, loadBindings, REMAPPABLE } from '../input/Bindings';
import { InputManager } from '../input/InputManager';
import type { KeyBindings } from '../input/InputMapping';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { Fighter } from '../characters/Fighter';
import { PlayerFighter } from '../characters/PlayerFighter';
import { ComputerOpponent } from '../characters/ComputerOpponent';
import { TrainingOpponent } from '../characters/TrainingOpponent';
import { FighterController, ImpactEvent } from '../systems/FighterController';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { ComboTracker } from '../systems/ComboTracker';
import { FighterVoice } from '../systems/FighterVoice';
import { GameAudio, JukeboxTrack, normalizeJukeboxTrack } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { recordCaidaMatch } from '../systems/Stats';
import { orientationBlocked, toggleFullscreen } from '../systems/MobileShell';
import { DeviceSettings, loadDeviceSettings, performanceMode, vibrate } from '../systems/DeviceSettings';
import { PlatformWorld, platformMap } from '../systems/PlatformWorld';
import { PlatformMatch } from '../systems/PlatformMatch';
import { HitEffects } from '../systems/HitEffects';
import { ImpactEffects } from '../ui/ImpactEffects';
import { CombatJuice } from '../ui/CombatJuice';
import { ComboDisplay } from '../ui/ComboDisplay';
import { ArenaSlot, PlatformArena, platformBackdropKey, preloadPlatformBackdrop, showArenaToast } from '../ui/PlatformArena';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { BANNER_STYLES, showBanner } from '../ui/EpicBanner';
import { showVictoryCinematic, VICTORY_SHOT_MS } from '../ui/VictoryCinematic';
import { showRematchBar } from '../ui/RematchBar';
import { preloadFighters } from '../ui/FighterLoading';
import { DEFAULT_TRAINING, TrainingOptions } from '../ui/TrainingOverlay';
import { FONT_UI } from '../ui/fonts';
import { C, CHIP_PRIMARY } from '../ui/theme';
import { VOICE_RESULT_DELAY_MS, VOICE_ROUND_DELAY_MS } from '../config/voices';
import { LanClient } from '../net/LanClient';
import { NetConfig, NetHost, snapFighter } from '../net/NetHost';
import { platformBot } from '../net/RemoteInput';
import { CompletoItem } from '../combat/CompletoItem';
import { ArenaPickups, MARKET_ITEMS, preloadPickupTextures, showSteam } from '../combat/ArenaPickups';
import { isPetKind, petDamage, PetAssists, preloadPets } from '../combat/PetAssists';
import { SuperMove } from '../combat/SuperMove';

/** Who drives a slot: keyboard (and pad and touch) of J1 or J2, an extra gamepad, the CPU, or a practice dummy. */
export type SlotControl = 'p1' | 'p2' | 'pad' | 'cpu' | 'dummy' | 'remote';
export interface SlotSetup { characterId: string; paletteId?: string; control: SlotControl; pad?: number; difficulty?: string; peer?: string; team?: 0 | 1; name?: string }

interface SlotState extends ArenaSlot { control: SlotControl; choice: FighterChoice; input?: InputManager }

export interface CaidaLibreData {
  rules?: Partial<MatchRules>;
  mode?: string;
  difficulty?: string;
  cpuSeed?: number;
  playerChoice?: FighterChoice;
  opponentChoice?: FighterChoice;
  /** Explicit seats (tests, or a future seat menu); otherwise built from the choices and the rules. */
  slots?: SlotSetup[];
  /** Network match (NET-LAN): this browser is the host; 'remote' seats are guests' buttons. */
  net?: NetConfig;
  stageIndex?: number;
  musicTrack?: JukeboxTrack;
  manifest?: unknown;
}

/** Gamepads plugged in now (indices), read straight from the browser. */
function connectedPads(): number[] {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()] : [];
  return pads.flatMap((pad, i) => pad ? [i] : []);
}

/**
 * Seats of a match: J1 with its choice, the second seat with the rival choice (J2 in a
 * two-player match, a dummy in practice, the CPU otherwise), then more fighters from the roster.
 * An extra seat is a human when a gamepad with its number is plugged in (3rd and 4th pads).
 */
export function buildSlots(rules: MatchRules, mode: GameMode, player: FighterChoice, rival: FighterChoice, pads = connectedPads()): SlotSetup[] {
  const slots: SlotSetup[] = [
    { ...player, control: 'p1' },
    { ...rival, control: mode === 'versus' ? 'p2' : mode === 'training' ? 'dummy' : 'cpu' },
  ];
  const used = new Set([player.characterId, rival.characterId]);
  const pool = [...FIGHTER_ROSTER.filter(f => !used.has(f.id)), ...FIGHTER_ROSTER];
  for (let i = 2; i < rules.fighters; i++) {
    const characterId = pool[(i - 2) % pool.length].id;
    const human = mode !== 'training' && pads.includes(i);
    slots.push({ characterId, paletteId: FIGHTER_PALETTES[i % FIGHTER_PALETTES.length].id,
      control: human ? 'pad' : mode === 'training' ? 'dummy' : 'cpu', pad: human ? i : undefined });
  }
  return slots;
}

/** Keys bound to nothing: a seat driven only by its gamepad. */
const NO_KEYS = Object.fromEntries(REMAPPABLE.map(action => [action, []])) as unknown as KeyBindings;

export class CaidaLibreScene extends Phaser.Scene {
  private pets!: PetAssists;
  private rules: MatchRules = normalizeRules({ kind: 'caidaLibre' });
  private mode: GameMode = 'cpu';
  private difficulty: CpuDifficulty = 'normal';
  private musicTrack: JukeboxTrack = 'auto';
  private cpuSeed?: number;
  private playerChoice = normalizeChoice();
  private opponentChoice = normalizeChoice(undefined, 'amethyst');
  private setups: SlotSetup[] = [];
  private data0: CaidaLibreData = {};

  private slots: SlotState[] = [];
  private fighters: Fighter[] = [];
  private world!: PlatformWorld;
  private arena!: PlatformArena;
  private match!: PlatformMatch;
  private controller = new FighterController();
  private bodies = new PhysicsSystem();
  private combos = new ComboTracker();
  private comboDisplay!: ComboDisplay;
  private impacts!: ImpactEffects | HitEffects;
  private juice!: CombatJuice;
  private touchControls: TouchControls | null = null;
  private device: DeviceSettings = loadDeviceSettings();
  phase: 'intro' | 'fight' | 'end' = 'intro';
  /** Slot of the winner once the match is over (null = draw). */
  winner: number | null = null;
  /** Winning team (0 = Azul, 1 = Rojo) when playing in teams mode, or null. */
  winnerTeam: 0 | 1 | null = null;
  /** K.O.s scored per slot during this match. */
  kos: number[] = [];
  /** Completos broken per slot during this match. */
  completosBroken: number[] = [];
  private lastAttacker: ({ slot: number; ageMs: number } | null)[] = [];
  private hitstopMs = 0;
  /** Seconds left, or Infinity without a clock. */
  timeLeft = Infinity;
  private clock?: Phaser.GameObjects.Text;
  private net?: NetConfig;
  private netHost: NetHost | null = null;
  completo!: CompletoItem;
  pickups!: ArenaPickups;
  superMove!: SuperMove;
  private backdropKey = GAME_CONFIG.STAGES[0].textureKey;

  constructor() { super({ key: 'CaidaLibreScene' }); }

  init(data: CaidaLibreData): void {
    this.data0 = { ...(data ?? {}) };
    this.rules = normalizeRules({ ...(data?.rules ?? {}), kind: 'caidaLibre' });
    this.mode = normalizeMode(data?.mode);
    this.difficulty = normalizeDifficulty(data?.difficulty);
    this.musicTrack = normalizeJukeboxTrack(data?.musicTrack);
    this.cpuSeed = data?.cpuSeed;
    this.playerChoice = normalizeChoice(data?.playerChoice);
    this.opponentChoice = normalizeChoice(data?.opponentChoice, 'amethyst');
    this.setups = (data?.slots?.length ? data.slots : buildSlots(this.rules, this.mode, this.playerChoice, this.opponentChoice))
      .slice(0, GAME_CONFIG.PLATFORM.MAX_FIGHTERS)
      .map(s => ({ ...s, characterId: rosterEntry(s.characterId).id }));
    this.slots = []; this.fighters = [];
    this.phase = 'intro'; this.winner = null; this.winnerTeam = null; this.hitstopMs = 0;
    this.kos = this.setups.map(() => 0);
    this.completosBroken = this.setups.map(() => 0);
    this.lastAttacker = this.setups.map(() => null);
    this.timeLeft = this.rules.timeLimit ?? Infinity;
    this.combos = new ComboTracker();
    this.net = data?.net?.role === 'host' && LanClient.active ? data.net : undefined;
    this.netHost = null;
    // Without a room, a remote seat is played by the CPU.
    if (!this.net) this.setups = this.setups.map(s => s.control === 'remote' ? { ...s, control: 'cpu' } : s);
  }

  /** Every fighter of the match downloads before the fight starts, behind the loading screen (MOB-01). */
  preload(): void {
    if (effectiveItemMode(this.rules) === 'all') preloadPets(this);
    if (effectiveItemMode(this.rules) === 'all') preloadPickupTextures(this);
    preloadPlatformBackdrop(this, platformMap(this.rules.map));
    preloadFighters(this, this.setups.map(s => s.characterId));
  }

  create(): void {
    isolateSceneKeyboard(this);
    const audio = GameAudio.for(this);
    audio.playFight(this.musicTrack);
    this.events.on(Phaser.Scenes.Events.PAUSE, audio.pause, audio);
    this.events.on(Phaser.Scenes.Events.RESUME, audio.resume, audio);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.PAUSE, audio.pause, audio);
      this.events.off(Phaser.Scenes.Events.RESUME, audio.resume, audio);
      audio.stop();
      this.slots.forEach(s => { s.input?.destroy(); s.fighter.voice?.stop(); });
      this.touchControls?.destroy(); this.touchControls = null;
    });

    if (this.net && LanClient.active) this.netHost = new NetHost(this, LanClient.active, this.net.seats, slot => this.onNetLeft(slot));
    this.world = new PlatformWorld(platformMap(this.rules.map));
    this.backdropKey = platformBackdropKey(this.world.map);
    this.arena = new PlatformArena(this, this.world);
    this.createFighters();
    this.createSystems();
    this.createInterface();
    this.startIntro();
  }

  // ── Fighters ──────────────────────────────────────────────

  private createFighters(): void {
    this.device = loadDeviceSettings();
    const bindings = loadBindings(), versus = this.setups.some(s => s.control === 'p2');
    const p2Keys = versus ? new Set(REMAPPABLE.flatMap(a => bindings.p2[a])) : null;
    const hideOnKey = (event: KeyboardEvent) => {
      if (!p2Keys) return true;
      const name = keyNameFromCode(event.keyCode, Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>);
      return !name || !p2Keys.has(name);
    };
    const hasLocalP1 = this.setups.some(s => s.control === 'p1');
    this.touchControls = isTouchDevice(this.game) && hasLocalP1 ? new TouchControls(this, hideOnKey, this.device) : null;
    // Each fighter's art is processed once; every seat gets its own alias, so two seats can be the same fighter.
    for (const id of new Set(this.setups.map(s => s.characterId))) createCharacterLoader(this, getManifest(this, id));

    this.setups.forEach((setup, i) => {
      const entry = rosterEntry(setup.characterId), manifest = getManifest(this, setup.characterId);
      const { registry, loader } = createAliasLoader(this, `${setup.characterId}_seat${i}`, manifest);
      const x = this.world.respawn[i % this.world.respawn.length];
      const options = { scene: this, registry, loader, characterId: setup.characterId, x, y: this.world.groundAt(x),
        maxHealth: entry.stats.maxHealth, scale: GAME_CONFIG.CHAR_SCALE, stats: entry.stats };
      let input: InputManager | undefined;
      let fighter: Fighter;
      if (setup.control === 'p1') {
        input = new InputManager(this, activeKeys(bindings, 'p1', versus), 0, this.touchControls);
        fighter = new PlayerFighter(options, input);
      } else if (setup.control === 'p2') {
        input = new InputManager(this, activeKeys(bindings, 'p2', true), 1);
        fighter = new PlayerFighter(options, input);
      } else if (setup.control === 'pad') {
        input = new InputManager(this, NO_KEYS, setup.pad ?? i);
        fighter = new PlayerFighter(options, input);
      } else if (setup.control === 'remote' && this.netHost?.inputFor(i)) {
        fighter = new PlayerFighter(options, this.netHost.inputFor(i) as unknown as InputManager);
      } else if (setup.control === 'dummy') {
        fighter = new TrainingOpponent(options);
      } else {
        fighter = new ComputerOpponent(options, { difficulty: normalizeDifficulty(setup.difficulty ?? this.difficulty),
          seed: this.cpuSeed === undefined ? undefined : this.cpuSeed + i });
      }
      fighter.world = this.world;
      fighter.y = this.world.groundAt(x);
      fighter.sprite.setPosition(fighter.x, fighter.y);
      const choice = { characterId: setup.characterId, paletteId: setup.paletteId ?? 'original' };
      const tint = fighterPalette(choice).tint;
      fighter.sprite.setTint(tint);
      fighter.voice = FighterVoice.for(this, setup.characterId, key => this.netHost?.event({ k: 'voice', x: i, y: 0, s: key }));
      fighter.onSound = key => { if (key === 'voice-canto' || key === 'hit-special') this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: key }); };
      const humanNumber = setup.control === 'p1' ? 1 : setup.control === 'p2' ? 2 : setup.control === 'pad' ? (setup.pad ?? i) + 1
        : setup.control === 'remote' ? i + 1 : 0;
      const baseTag = setup.name?.trim() || (humanNumber ? `J${humanNumber}` : setup.control === 'dummy' ? 'MUÑECO' : 'CPU');
      const team: 0 | 1 | undefined = this.rules.teams ? (setup.team ?? (i % 2 === 0 ? 0 : 1)) : undefined;
      const tag = team !== undefined ? `${baseTag}·${team === 0 ? 'A' : 'R'}` : baseTag;
      this.slots.push({ fighter, characterId: setup.characterId, tint, tag, team, control: setup.control, choice, input });
      this.fighters.push(fighter);
    });
    this.faceNearest();
  }

  // ── Systems ───────────────────────────────────────────────

  private createSystems(): void {
    this.impacts = GAME_CONFIG.HIT_EFFECTS && !performanceMode(this.device) ? new HitEffects(this) : new ImpactEffects(this);
    this.juice = new CombatJuice(this);
    this.fighters.forEach(f => this.juice.register(f));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.impacts.destroy(); this.juice.destroy(); this.comboDisplay?.destroy(); this.completo?.destroy(); this.pickups?.destroy(); this.pets?.destroy();
    });
    this.superMove = new SuperMove(this, f => rosterEntry(f.characterId), () => this.backdropKey);
    this.controller.onSuperHit = (attacker, defender) => {
      this.pets.clear();
      if (this.phase !== 'fight') return;
      this.combos.reset(); this.comboDisplay.clear();
      this.netHost?.event({ k: 'combo-clear', x: 0, y: 0 });
      if (attacker.stats.special === 'broom' && this.cache.audio.exists('sfx-pan-clang')) {
        this.sound.play('sfx-pan-clang', { volume: 0.78 });
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'sfx-pan-clang' });
      }
      this.superMove.start(attacker, defender);
      this.netHost?.update(0, () => this.netSnapshot(), true);
    };
    this.controller.onImpact = event => this.onImpact(event);
    this.controller.scaleHit = (attacker, defender, damage) => this.scaleComboHit(attacker, defender, damage);
    const itemsMode = effectiveItemMode(this.rules);
    this.completo = new CompletoItem(this, this.world, itemsMode !== 'none');
    this.completo.onSpawn = () => {
      if (this.cache.audio.exists('menu-whoosh')) this.sound.play('menu-whoosh', { volume: 0.6 });
      this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'menu-whoosh' });
      this.netHost?.event({ k: 'toast', x: C.gold, y: 0, s: '¡EL COMPLETO!', c: 'Rómpelo para cargar tu Súper' });
      showArenaToast(this, '¡EL COMPLETO!', 'Rómpelo para cargar tu Súper', C.gold);
    };
    this.completo.onHit = (_attacker, x, y) => {
      this.impacts.spawn(x, y, 'light', true, false);
      if (this.cache.audio.exists('hit-light')) this.sound.play('hit-light', { volume: 0.7 });
      this.netHost?.event({ k: 'hit', x: Math.round(x), y: Math.round(y), s: 'light' });
    };
    this.completo.onBroken = (attacker, x, y) => {
      const slotIdx = this.fighters.indexOf(attacker);
      if (slotIdx >= 0) this.completosBroken[slotIdx] = (this.completosBroken[slotIdx] ?? 0) + 1;
      this.impacts.spawn(x, y, 'heavy', true, false);
      this.juice.spawnKoFlash(x, y);
      if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.85 });
      this.netHost?.event({ k: 'hit', x: Math.round(x), y: Math.round(y), s: 'heavy' });
      this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'hit-special' });
      const name = rosterEntry(attacker.characterId).name.toUpperCase();
      this.netHost?.event({ k: 'toast', x: C.primary, y: 0, s: `¡COMPLETO DE ${name}!`, c: 'Pulsa O / SP en tierra' });
      showArenaToast(this, `¡COMPLETO DE ${name}!`, 'Pulsa O / SP en tierra', C.primary);
    };
    this.pickups = new ArenaPickups(this, this.world, itemsMode === 'all');
    this.pickups.canHit = (owner, victim) => owner === victim || !this.sameTeam(owner, victim);
    this.pets = new PetAssists(this, owner => this.alive().filter(f => f !== owner && !this.sameTeam(f, owner)),
      (owner, victim, pet, fromRight) => {
        const result = victim.receiveHit(petDamage[pet].smash, 12, 0, false, fromRight);
        if (result === 'hit') this.pickups.onHazardHit?.(owner, victim);
        if (result === 'ignored') return;
        const effect = result === 'hit' ? 'heavy' : result === 'blocked' ? 'block' : 'parry';
        this.impacts.spawn(victim.x, victim.y - 65, effect, victim.facingRight, false);
        this.netHost?.event({ k: 'hit', x: victim.x, y: victim.y - 65, s: effect });
      });
    this.pets.onClash = (_aOwner, _bOwner, _aPet, _bPet, cx, cy) => {
      if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.72 });
      if (this.cache.audio.exists('hit-block')) this.sound.play('hit-block', { volume: 0.75, detune: 450 });
      this.netHost?.event({ k: 'assist-clash', x: Math.round(cx), y: Math.round(cy) });
      showArenaToast(this, '¡CHOQUE DE REFUERZOS!', 'Se anularon mutuamente', C.gold, 1100);
    };
    this.pickups.onHazardHit = (owner, victim) => {
      const victimSlot = this.fighters.indexOf(victim), slot = this.fighters.indexOf(owner);
      this.lastAttacker[victimSlot] = owner === victim || this.sameTeam(owner, victim) ? null : {slot, ageMs: 0};
    };
    this.pickups.onSteam = (x, y) => {
      showSteam(this, x, y);
      if (this.cache.audio.exists('sfx-olla-steam')) this.sound.play('sfx-olla-steam', { volume: 0.78 });
      this.netHost?.event({ k: 'steam', x, y });
    };
    this.pickups.onCollect = (fighter, kind, x, y, caption) => {
      if (isPetKind(kind)) {
        this.pets.summon(kind, fighter);
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'sfx-pet-bark' });
      } else if (kind === 'trompo') {
        if (this.cache.audio.exists('sfx-trompo-whir')) this.sound.play('sfx-trompo-whir', { volume: 0.76 });
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'sfx-trompo-whir' });
      } else if (kind === 'olla') {
        if (this.cache.audio.exists('sfx-olla-steam')) this.sound.play('sfx-olla-steam', { volume: 0.45, detune: 350 });
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'sfx-olla-steam' });
      } else if (kind === 'empanada') {
        if (this.cache.audio.exists('menu-move')) this.sound.play('menu-move', { volume: 0.85, detune: 550 });
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'menu-move' });
      } else {
        if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.55, detune: 520 });
        this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'hit-special' });
      }
      this.impacts.spawn(x, y, kind === 'empanada' ? 'block' : 'parry', true, false);
      const name = rosterEntry(fighter.characterId).name.toUpperCase();
      const title = MARKET_ITEMS[kind].name.toUpperCase() + ' · ' + name;
      const accent = MARKET_ITEMS[kind].color;
      this.netHost?.event({ k: 'toast', x: accent, y: 0, s: title, c: caption });
      showArenaToast(this, title, caption, accent, 1250);
    };
    this.comboDisplay = new ComboDisplay(this);
    // The combo counter shows J1's and J2's combos (local or network), on their sides.
    this.combos.onChange = (attacker, combo) => {
      const side = this.slots.findIndex(s => s.fighter === attacker);
      if (side === 0 || (side === 1 && (this.slots[1].control === 'p2' || this.slots[1].control === 'remote'))) {
        this.comboDisplay.show(side, combo);
        this.netHost?.event({ k: 'combo', x: side, y: combo.hits, s: String(combo.damage) });
      }
    };
    this.combos.onEnd = attacker => {
      const side = this.slots.findIndex(s => s.fighter === attacker);
      if (side === 0 || side === 1) {
        this.comboDisplay.end(side);
        this.netHost?.event({ k: 'combo-end', x: side, y: 0 });
      }
    };
    this.match = new PlatformMatch(this.world, this.fighters, this.rules.stocks);
    this.match.onStockLost = (slot, x, y) => this.onStockLost(slot, x, y);
  }

  private createInterface(): void {
    this.arena.createHud(this.slots, this.rules.stocks, !!this.rules.timeLimit);
    const touch = isTouchDevice(this.game), side = GAME_CONFIG.TOUCH.MIN_TARGET;
    this.add.text(GAME_CONFIG.WIDTH - 22, 14, touch ? 'II' : 'Pausa · Esc', {
      fontFamily: FONT_UI, fontSize: touch ? '30px' : '16px', fontStyle: 'bold', ...CHIP_PRIMARY, padding: { x: 12, y: 8 },
      ...(touch ? { fixedWidth: side, fixedHeight: side, align: 'center', padding: { x: 0, y: (side - 36) / 2 } } : {}),
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(60).setName('fight-pause').setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseFight());
    if (this.rules.timeLimit) {
      this.clock = this.add.text(26, 14, '', { fontFamily: FONT_UI, fontSize: '28px', fontStyle: 'bold', color: '#fff7ec', stroke: '#121114', strokeThickness: 5 })
        .setOrigin(0, 0).setScrollFactor(0).setDepth(60).setName('caida-clock');
    }
    this.input.keyboard!.on('keydown-ESC', (event: KeyboardEvent) => { if (!event.repeat) this.pauseFight(); });
    this.input.keyboard!.on('keydown-F11', () => toggleFullscreen(this.game));
    this.game.events.on(Phaser.Core.Events.BLUR, this.pauseFight, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.pauseFight, this));
  }

  private startIntro(): void {
    this.phase = 'intro';
    const name = platformMap(this.rules.map).name.toUpperCase();
    showArenaToast(this, name, this.rules.teams ? '2 Equipos' : 'Caída Libre', C.tertiary, 1100);
    this.time.delayedCall(VOICE_ROUND_DELAY_MS, () => this.fighters.forEach(f => f.voice?.say('roundStart')));
    this.time.delayedCall(1200, () => {
      announce(this, 'fight');
      showBanner(this, '¡PELEA!', { ...BANNER_STYLES.fight, fontSize: 108, hold: 450, depth: 200 });
      this.time.delayedCall(650, () => { if (this.phase === 'intro') this.phase = 'fight'; });
    });
  }

  // ── Fight ─────────────────────────────────────────────────

  private alive(): Fighter[] { return this.match.alive.map(slot => this.fighters[slot]); }

  private sameTeam(a: Fighter, b: Fighter): boolean {
    if (!this.rules.teams) return false;
    const sa = this.slots.find(s => s.fighter === a), sb = this.slots.find(s => s.fighter === b);
    return sa?.team !== undefined && sa.team === sb?.team;
  }

  /** The rival a fighter cares about: the nearest enemy, or a weakened one not much further away. */
  private targetFor(fighter: Fighter): Fighter | null {
    const rivals = this.alive().filter(f => f !== fighter && !this.sameTeam(fighter, f));
    if (!rivals.length) return null;
    const score = (f: Fighter) => Math.hypot(f.x - fighter.x, (f.y - fighter.y) * 0.6) - f.percent * 1.5;
    return rivals.reduce((best, f) => score(f) < score(best) ? f : best);
  }

  private faceNearest(): void {
    for (const fighter of this.fighters) {
      const rivals = this.fighters.filter(f => f !== fighter && !this.sameTeam(fighter, f));
      const nearest = rivals.reduce((best, f) => Math.abs(f.x - fighter.x) < Math.abs(best.x - fighter.x) ? f : best, rivals[0]);
      if (nearest) fighter.updateFacing(nearest.x);
    }
  }

  private onImpact(event: ImpactEvent): void {
    const feel = GAME_CONFIG.HIT_FEEL;
    const strength = event.result === 'parried' ? 'parry'
      : event.result === 'blocked' ? 'block'
        : event.attack.causesKnockdown ? 'knockdown'
          : event.attack.feel ?? (event.attack.name.startsWith('HEAVY') ? 'heavy' : 'light');
    this.hitstopMs = Math.max(this.hitstopMs, strength === 'parry' ? GAME_CONFIG.PARRY.HITSTOP_MS : feel.HITSTOP_MS[strength]);
    if (event.result === 'hit') {
      this.combos.registerHit(event.attacker, event.defender, event.damage);
      const aIdx = this.fighters.indexOf(event.attacker), dIdx = this.fighters.indexOf(event.defender);
      if (aIdx >= 0 && dIdx >= 0 && aIdx !== dIdx) this.lastAttacker[dIdx] = { slot: aIdx, ageMs: 0 };
    }
    this.impacts.spawn(event.x, event.y, strength === 'knockdown' ? 'heavy' : strength, event.defender.facingRight, !!event.crouchBlock);
    this.netHost?.event({ k: 'hit', x: Math.round(event.x), y: Math.round(event.y), s: strength });
    this.juice.flashHit(event.defender, event.result === 'blocked' || event.result === 'parried');
    const p1 = this.fighters[0];
    if (this.touchControls) {
      const buzz = GAME_CONFIG.TOUCH.VIBRATE_MS;
      if (event.defender === p1 && event.result === 'hit') vibrate(buzz.HURT, this.device);
      else if (event.attacker === p1) vibrate(event.result === 'hit' ? buzz.HIT : buzz.BLOCKED, this.device);
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && (strength === 'heavy' || strength === 'knockdown')) {
      const shake = feel.SHAKE[strength];
      this.cameras.main.shake(shake.duration, shake.intensity);
    }
  }

  /** Damage scaling for the next hit of a combo (GAME_CONFIG.COMBO), as in the classic fight. */
  private scaleComboHit(attacker: Fighter, defender: Fighter, damage: number): { damage: number; endCombo: boolean } {
    const c = GAME_CONFIG.COMBO, combo = this.combos.ongoing(attacker, defender);
    const prior = combo?.hits ?? 0;
    const scale = prior < c.FREE_HITS ? 1 : Math.max(c.MIN_SCALE, 1 - c.SCALE_STEP * (prior - c.FREE_HITS + 1));
    return { damage: Math.max(1, Math.round(damage * scale)), endCombo: prior + 1 >= c.MAX_HITS };
  }

  /** A fighter crossed a blast zone: credit K.O. to recent attacker and play blast burst. */
  private onStockLost(slot: number, x: number, y: number): void {
    const recent = this.lastAttacker[slot];
    if (recent && recent.ageMs <= 8000 && recent.slot !== slot) {
      this.kos[recent.slot] = (this.kos[recent.slot] ?? 0) + 1;
    }
    this.lastAttacker[slot] = null;
    const at = this.arena.exitPoint(x, y);
    this.impacts.spawn(at.x, at.y, 'heavy', x < at.x, false);
    this.juice.spawnKoFlash(at.x, at.y);
    if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.9 });
    this.netHost?.event({ k: 'sfx', x: 0, y: 0, s: 'hit-special' });
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.cameras.main.shake(260, 0.012);
    if (this.match.stocks[slot] > 0) this.fighters[slot].voice?.say('knockdown');
  }

  /** The last fighter (or last team in teams mode) with stocks wins; on timeout, highest score wins. */
  private checkEnd(): void {
    const alive = this.match.alive;
    const timeout = this.timeLeft <= 0;
    if (this.rules.teams) {
      const aliveTeams = [...new Set(alive.map(s => this.slots[s].team).filter((t): t is 0 | 1 => t !== undefined))];
      if (aliveTeams.length > 1 && !timeout) return;
      if (aliveTeams.length === 1) {
        this.winnerTeam = aliveTeams[0];
        this.endMatch(alive[0] ?? null, timeout);
        return;
      }
      if (timeout) {
        const scoreTeam = (team: 0 | 1) => alive.filter(s => this.slots[s].team === team).reduce((sum, s) => sum + this.match.score(s), 0);
        const s0 = scoreTeam(0), s1 = scoreTeam(1);
        this.winnerTeam = s0 === s1 ? null : s0 > s1 ? 0 : 1;
        const rep = this.winnerTeam === null ? null : alive.find(s => this.slots[s].team === this.winnerTeam) ?? null;
        this.endMatch(rep, true);
        return;
      }
      this.winnerTeam = null;
      this.endMatch(null, false);
      return;
    }
    if (alive.length > 1 && !timeout) return;
    let winner: number | null = alive.length === 1 ? alive[0] : null;
    if (timeout && alive.length > 1) {
      const scores = alive.map(slot => this.match.score(slot)), best = Math.max(...scores);
      const leaders = alive.filter((_, i) => scores[i] === best);
      winner = leaders.length === 1 ? leaders[0] : null;
    }
    this.endMatch(winner, timeout);
  }

  private endMatch(winner: number | null, timeout: boolean): void {
    this.superMove?.cancel();
    this.completo?.hide();
    this.pickups?.clear();
    this.phase = 'end';
    this.pets.clear();
    this.winner = winner;
    this.hitstopMs = 0;
    this.combos.reset();
    this.comboDisplay.end(0); this.comboDisplay.end(1);
    const anyHuman = this.slots.some(s => s.control !== 'cpu' && s.control !== 'dummy');
    if (this.mode !== 'training' && anyHuman) {
      const p1Won = this.rules.teams
        ? (this.winnerTeam !== null && this.slots[0]?.team === this.winnerTeam)
        : winner === 0;
      recordCaidaMatch(p1Won, this.kos[0] ?? 0, this.completosBroken[0] ?? 0, Boolean(this.net));
    }
    if (timeout) announce(this, 'time');
    const verdictDelay = timeout ? 1000 : 300;
    this.time.delayedCall(verdictDelay, () => {
      if (winner === null) {
        announce(this, 'draw');
        showBanner(this, 'EMPATE', { ...BANNER_STYLES.draw, caption: 'Nadie cae', hold: 2300 });
        return;
      }
      const slot = this.slots[winner], team = this.winnerTeam;
      const humanWon = !anyHuman ? true : (team === null ? slot.control !== 'cpu' && slot.control !== 'dummy' : this.slots[0].team === team);
      announce(this, humanWon ? 'victory' : 'defeat');
      showVictoryCinematic(this, slot.characterId, slot.fighter.sprite, this.backdropKey,
        team === null ? 'VICTORIA · ' + slot.tag : (team === 0 ? 'GANA EQUIPO AZUL' : 'GANA EQUIPO ROJO'),
        team === null ? C.gold : (team === 0 ? 0x38b6ff : 0xff4d4d));
      this.time.delayedCall(VOICE_RESULT_DELAY_MS, () => slot.fighter.voice?.say('victory'));
    });
    this.fighters.forEach((f, i) => { if (this.match.stocks[i] > 0) f.finishRound(i === winner ? 'VICTORY' : 'IDLE'); });
    // finishRound puts fighters on the main floor: keep them where they stood.
    this.fighters.forEach((f, i) => { if (this.match.stocks[i] > 0) { f.y = this.world.groundAt(f.x); f.sprite.setPosition(f.x, f.y); } });
    this.netHost?.update(0, () => this.netSnapshot(), true);
    if (this.net) {
      this.time.delayedCall(GAME_CONFIG.MATCH_END_MS, () => {
        LanClient.active?.send({ t: 'end' });
        this.scene.start('LobbyScene', { setup: this.net!.setup, rematch: true });
      });
    } else {
      const p1Kos = this.kos[0] ?? 0, p1Comp = this.completosBroken[0] ?? 0;
      const summary = anyHuman
        ? `J1: ${p1Kos} K.O.${p1Comp ? ` · ${p1Comp} Completo${p1Comp === 1 ? '' : 's'}` : ''}`
        : 'Exhibición CPU vs CPU';
      this.time.delayedCall(winner === null ? 1100 : verdictDelay + VICTORY_SHOT_MS, () => showRematchBar(this, {
        summary,
        autoMenuMs: 4200,
        onRematch: () => this.scene.start('CaidaLibreScene', this.getMatchData()),
        onSelect: () => this.scene.start('CaidaSelectScene', this.getMatchData()),
        onMenu: () => this.scene.start('MenuScene', this.getMatchData()),
      }));
    }
  }

  // ── Network (NET-LAN) ─────────────────────────────────────

  /** What the guests draw: every fighter with its % and stocks, the camera and the result. */
  private netSnapshot() {
    const cam = this.cameras.main;
    return {
      kind: 'caidaLibre' as const, phase: this.phase, time: Number.isFinite(this.timeLeft) ? Math.ceil(this.timeLeft) : 0,
      cam: { x: cam.scrollX, y: cam.scrollY, zoom: cam.zoom },
      f: this.fighters.map((f, i) => snapFighter(f, this.match.stocks[i])),
      super: this.superMove?.active ?? false,
      superInfo: this.superMove?.syncState(f => this.fighters.indexOf(f)) ?? null,
      item: this.completo?.snapshot() ?? null,
      pickups: this.pickups?.snapshot() ?? [],
      pets: this.pets?.snapshot(),
      worldTime: Number(this.world.time.toFixed(3)),
      kos: [...this.kos],
      winner: this.phase === 'end' ? (this.winner === null ? null : this.slots[this.winner].tag) : undefined,
      winnerSlot: this.phase === 'end' ? this.winner ?? undefined : undefined,
      winnerTeam: this.phase === 'end' ? this.winnerTeam ?? undefined : undefined,
    };
  }

  /** A guest left: its seat goes on as a CPU (a simple bot drives its buttons). */
  private onNetLeft(slot: number): void {
    const input = this.netHost?.inputFor(slot), fighter = this.fighters[slot];
    if (!input || !fighter) return;
    input.bot = platformBot(fighter, () => this.alive());
    this.slots[slot].tag = 'CPU';
    const tag = this.children.getByName(`caida-tag-${slot}`) as Phaser.GameObjects.Text | null;
    tag?.setText('CPU');
  }

  // ── Pause ─────────────────────────────────────────────────

  private pauseFight(): void {
    if (!this.scene.isActive() || this.scene.isActive('PauseScene') || this.phase === 'end') return;
    this.input.keyboard?.resetKeys();
    this.scene.launch('PauseScene', { ...this.getMatchData(), from: 'CaidaLibreScene' });
    this.scene.pause();
  }

  getMatchData() {
    return { ...this.data0, net: this.net, rules: { ...this.rules }, mode: this.mode, difficulty: this.difficulty,
      playerChoice: { ...this.playerChoice }, opponentChoice: { ...this.opponentChoice },
      slots: this.data0.slots, training: { ...DEFAULT_TRAINING } };
  }

  /** The pause menu's practice tools belong to the classic fight. */
  get trainingOptions(): TrainingOptions { return { ...DEFAULT_TRAINING }; }
  setTrainingOptions(_options: TrainingOptions): void { /* not used here */ }

  // ── Update ────────────────────────────────────────────────

  update(_time: number, delta: number): void {
    if (!this.match) return;
    this.netHost?.update(delta, () => this.netSnapshot());
    if (orientationBlocked()) { this.pauseFight(); return; }
    delta = Math.min(Math.max(delta, 0), 50);
    if (this.impacts instanceof HitEffects) this.impacts.update(delta);
    this.juice.update(delta, this.fighters);
    if (this.phase !== 'fight') {
      this.fighters.forEach(f => f.updatePresentation(delta));
      this.arena.updateHud(this.match.stocks);
      this.arena.updateCamera(this.alive());
      return;
    }
    if (this.superMove.active) {
      this.superMove.update(delta);
      this.arena.updateHud(this.match.stocks);
      return;
    }
    if (this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - delta);
      this.arena.updateHud(this.match.stocks);
      this.arena.updateCamera(this.alive());
      return;
    }
    const alive = this.alive();
    this.world.update(delta);
    this.arena.updateMovingPlatforms();
    this.faceNearest();
    const completoTarget = this.completo.active ? { x: this.completo.x, y: this.completo.y } : null;
    const hazards = this.pickups.activeHazards();
    for (const fighter of alive) {
      if (fighter instanceof ComputerOpponent) {
        const target = this.targetFor(fighter);
        if (target) {
          const pickup = this.pickups.bestPickupFor(fighter.x, fighter.y, fighter.percent);
          fighter.think(delta, target, completoTarget, { hazards, pickup });
        }
      }
      fighter.update(delta);
    }
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) this.bodies.resolve(alive[i], alive[j]);
    for (const attacker of alive) for (const defender of alive) {
      if (attacker !== defender && !this.sameTeam(attacker, defender)) this.controller.checkCollisions(attacker, defender);
    }
    for (const entry of this.lastAttacker) if (entry) entry.ageMs += delta;
    if (!this.superMove.active) {
      this.completo.update(delta, alive);
      this.pickups.update(delta, alive);
      this.pets.update(delta);
    }
    this.match.update();
    this.combos.update();
    if (Number.isFinite(this.timeLeft)) {
      this.timeLeft = Math.max(0, this.timeLeft - delta / 1000);
      this.clock?.setText(String(Math.ceil(this.timeLeft)));
    }
    this.touchControls?.setSuperReady(this.slots[0]?.fighter.superReady ?? false);
    this.arena.updateHud(this.match.stocks, this.kos);
    this.arena.updateCamera(this.alive());
    if (this.slots.some(s => s.fighter instanceof PlayerFighter && s.fighter.lastInput?.pause)) { this.pauseFight(); return; }
    this.checkEnd();
  }
}
