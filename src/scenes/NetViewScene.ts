// ============================================================
// NetViewScene — A guest's view of a network match: draws the host's state, plays full Super
// cinematics and character voices/SFX, and sends the guest's buttons (NET-LAN / P2P)
// ============================================================

import Phaser from 'phaser';
import { effectiveItemMode, GAME_CONFIG, type MatchRules, normalizeRules } from '../config/gameConfig';
import { createCharacterLoader, getManifest } from '../config/characters';
import { FighterChoice, FighterStats, fighterPalette, rosterEntry } from '../config/roster';
import { activeKeys, keyLabel, loadBindings } from '../input/Bindings';
import { STAGE_INTERACTION } from '../config/stageRoute';
import { ClassicBackdrop } from '../ui/ClassicBackdrop';
import { PROP_HEIGHTS, PROP_NOUNS } from '../systems/StageProps';
import { drawSonicWaveGraphics, type WaveStyle } from '../combat/SonicWave';
import { InputManager } from '../input/InputManager';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import type { Fighter } from '../characters/Fighter';
import { GameAudio } from '../systems/GameAudio';
import { announce } from '../systems/Announcer';
import { PlatformWorld, platformMap } from '../systems/PlatformWorld';
import { LanClient, LanMessage } from '../net/LanClient';
import type { NetSeat, Snapshot } from '../net/NetHost';
import type { SlotSetup } from './CaidaLibreScene';
import { HUD } from '../ui/HUD';
import { ComboDisplay } from '../ui/ComboDisplay';
import { ImpactEffects } from '../ui/ImpactEffects';
import { platformBackdropKey, PlatformArena, preloadPlatformBackdrop, showArenaToast } from '../ui/PlatformArena';
import { CLASSIC_VERDICT_MS, showVictoryCinematic } from '../ui/VictoryCinematic';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { BANNER_STYLES, showBanner } from '../ui/EpicBanner';
import { preloadFighters } from '../ui/FighterLoading';
import { COMPLETO_TEXTURE_KEY, drawCompletoAura, ensureCompletoTexture } from '../combat/CompletoItem';
import { drawPickupGlow, preloadPickupTextures, pickupRotation, pickupTextureKey, showSteam } from '../combat/ArenaPickups';
import { normalizePet, PetDisplay, PetKind, preloadPets, showAssistBurst, showAssistClash } from '../combat/PetAssists';
import { createSuperSequence, SuperSync } from '../combat/SuperMove';
import type { SuperSequence } from '../combat/SuperSequence';
import { FONT_UI } from '../ui/fonts';
import { C, CHIP_PRIMARY } from '../ui/theme';

interface StartData {
  kind: 'classic' | 'caidaLibre';
  match: {
    stageIndex?: number; netNames?: [string, string];
    playerChoice?: FighterChoice; opponentChoice?: FighterChoice;
    playerAssist?: PetKind; opponentAssist?: PetKind;
    slots?: SlotSetup[]; rules?: Partial<MatchRules>;
  };
  seats: NetSeat[];
  setup?: unknown;
}

/** A drawn fighter: the host decides everything, the guest only shows it (and feeds SuperSequence). */
interface ViewFighter {
  sprite: Phaser.GameObjects.Image; waves: Phaser.GameObjects.Graphics[];
  pans: Phaser.GameObjects.Image[];
  stats: FighterStats;
  // Fields the HUD and SuperSequence read (shared with the real fight).
  currentHealth: number; maxHealth: number; energy: number; superReady: boolean; boosted: boolean; attackBoosted: boolean; inSuper: boolean; percent: number;
  combatState: { state: string }; x: number; y: number; getDebugInfo: () => Record<string, string>;
  from?: { x: number; y: number }; to?: { x: number; y: number };
}

export class NetViewScene extends Phaser.Scene {
  private pets!: PetDisplay;
  private start!: StartData;
  private client: LanClient | null = null;
  private offs: (() => void)[] = [];
  private ids: string[] = [];
  private views: ViewFighter[] = [];
  private input1!: InputManager;
  private touchControls: TouchControls | null = null;
  private hud?: HUD;
  private comboDisplay?: ComboDisplay;
  private world?: PlatformWorld;
  private arena?: PlatformArena;
  private stage?: ClassicBackdrop;
  private impacts!: ImpactEffects;
  private itemSprite?: Phaser.GameObjects.Image;
  private itemAura?: Phaser.GameObjects.Graphics;
  private pickupGlow?: Phaser.GameObjects.Graphics;
  private pickupSprites = new Map<number, Phaser.GameObjects.Image>();
  private propSprites = new Map<string, { image: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse }>();
  private propHint?: Phaser.GameObjects.Text;
  private grabKeysLabel = 'U + J';
  private pingText?: Phaser.GameObjects.Text;
  private reconnectText?: Phaser.GameObjects.Text;
  private pingTimerMs = 0;
  private lastInputKey = '';
  private sinceInputSendMs = 0;
  /** Latest measured round-trip latency to host (ms), or null before first pong. */
  pingMs: number | null = null;
  /** Full super cinematic running locally on the guest in lockstep with the host. */
  netSuper: SuperSequence | null = null;
  private netSuperKey = '';
  private netSuperElapsed = 0;
  private netSuperDmg = 0;
  private netSuperSound?: Phaser.Sound.BaseSound;
  /** Per-slot voice channels so each fighter cuts only its own prior voice line. */
  private voiceChannels = new Map<number, Phaser.Sound.BaseSound>();
  /** Voice & SFX keys played on this guest (kept lightweight for sync checks). */
  readonly playedAudio: string[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** Last snapshot drawn, and time since it arrived (for interpolation). */
  last: Snapshot | null = null;
  private sinceSnap = 0;
  private phase = '';
  private leaving = false;
  /** Seat this guest plays. */
  slot = 1;

  constructor() { super({ key: 'NetViewScene' }); }

  init(data: StartData): void {
    this.start = data;
    this.client = LanClient.active;
    this.slot = data.seats.find(s => s.peer === this.client?.you)?.slot ?? 1;
    this.ids = data.kind === 'classic'
      ? [data.match.playerChoice?.characterId ?? 'tilin', data.match.opponentChoice?.characterId ?? 'tilin'].map(id => rosterEntry(id).id)
      : (data.match.slots ?? []).map(s => rosterEntry(s.characterId).id);
    this.views = []; this.last = null; this.phase = ''; this.leaving = false;
    this.netSuper = null; this.netSuperKey = ''; this.netSuperElapsed = 0; this.netSuperDmg = 0;
    this.pingMs = null; this.pingTimerMs = 0; this.lastInputKey = ''; this.sinceInputSendMs = 0;
    this.playedAudio.length = 0;
  }

  preload(): void {
    preloadPets(this);
    if (this.start.kind !== 'classic') {
      if (effectiveItemMode(this.start.match.rules) === 'all') preloadPickupTextures(this);
      const rules = normalizeRules({ kind: 'caidaLibre', map: this.start.match.rules?.map });
      preloadPlatformBackdrop(this, platformMap(rules.map));
    }
    preloadFighters(this, this.ids);
  }

  create(): void {
    this.pets = new PetDisplay(this);
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-fight');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopNetSuper();
      this.voiceChannels.forEach(s => { if (!s.pendingRemove) { s.stop(); s.destroy(); } });
      this.voiceChannels.clear();
      this.pickupSprites.forEach(sp => sp.destroy());
      this.pickupSprites.clear();
      this.propSprites.forEach(p => { p.image.destroy(); p.shadow.destroy(); });
      this.propSprites.clear();
      this.propHint?.destroy();
      this.views.forEach(v => { v.waves.forEach(w => w.destroy()); v.pans.forEach(p => p.destroy()); });
      this.pets?.destroy();
      this.comboDisplay?.destroy();
      this.offs.forEach(off => off()); this.offs = [];
      this.input1?.destroy(); this.touchControls?.destroy();
      GameAudio.for(this).stop();
    });
    for (const id of new Set(this.ids)) createCharacterLoader(this, getManifest(this, id));
    const kind = this.start.kind;
    if (kind === 'classic') {
      const stage = GAME_CONFIG.STAGES[this.start.match.stageIndex ?? 0] ?? GAME_CONFIG.STAGES[0];
      if (this.textures.exists(stage.textureKey)) {
        this.stage = new ClassicBackdrop(this, stage.textureKey);
      }
      const rise = GAME_CONFIG.CLASSIC_CAMERA_RISE;
      this.cameras.main.setBounds(0, -rise, GAME_CONFIG.STAGE_WIDTH, GAME_CONFIG.HEIGHT + rise);
    } else {
      const rules = normalizeRules({ kind: 'caidaLibre', map: this.start.match.rules?.map ?? 0, stocks: this.start.match.rules?.stocks });
      this.world = new PlatformWorld(platformMap(rules.map));
      this.arena = new PlatformArena(this, this.world);
    }
    this.views = this.ids.map((id, i) => {
      const choice = kind === 'classic' ? (i === 0 ? this.start.match.playerChoice : this.start.match.opponentChoice)
        : { characterId: id, paletteId: this.start.match.slots?.[i]?.paletteId ?? 'original' };
      const entry = rosterEntry(id);
      const sprite = this.add.image(-9999, -9999, '__DEFAULT').setOrigin(GAME_CONFIG.CHAR_ANCHOR_X, GAME_CONFIG.CHAR_ANCHOR_Y).setDepth(10)
        .setTint(fighterPalette(choice ?? { characterId: id, paletteId: 'original' }).tint).setName(`net-fighter-${i}`);
      return { sprite, waves: [], pans: [], stats: entry.stats,
        currentHealth: entry.stats.maxHealth, maxHealth: entry.stats.maxHealth,
        energy: 0, superReady: false, boosted: false, attackBoosted: false, inSuper: false, percent: 0, combatState: { state: 'IDLE' }, x: 0, y: 0, getDebugInfo: () => ({}) };
    });
    const names = this.ids.map((id, i) => {
      const nick = this.start.match.netNames?.[i]?.toUpperCase();
      return `${rosterEntry(id).name.toUpperCase()} · ${nick || `J${i + 1}`}`;
    });
    const guestKeys = activeKeys(loadBindings(), 'p1', false);
    if (kind === 'classic') {
      const p1A = normalizePet(this.start.match.playerAssist, 'polar');
      const p2A = normalizePet(this.start.match.opponentAssist, p1A === 'toffe' ? 'polar' : 'toffe');
      const guestAssistKey = keyLabel(guestKeys.ASSIST?.[0] ?? 'H');
      this.hud = new HUD(this, names[0], names[1], this.views[0].maxHealth, this.views[1].maxHealth, [this.ids[0], this.ids[1]],
        [this.views[0].sprite.tintTopLeft, this.views[1].sprite.tintTopLeft],
        [p1A, p2A], [this.slot === 0 ? guestAssistKey : '', this.slot === 1 ? guestAssistKey : '']);
    } else {
      const slots = this.start.match.slots ?? [];
      let person = 0;
      this.arena!.createHud(this.views.map((v, i) => ({
        fighter: v as unknown as Fighter, characterId: this.ids[i], tint: v.sprite.tintTopLeft,
        tag: slots[i]?.name || (slots[i]?.control === 'cpu' ? 'CPU' : `J${++person}`),
        team: slots[i]?.team,
      })), this.start.match.rules?.stocks ?? GAME_CONFIG.PLATFORM.STOCKS.DEFAULT, !!this.start.match.rules?.timeLimit);
    }
    this.comboDisplay = new ComboDisplay(this);
    this.impacts = new ImpactEffects(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.impacts.destroy());
    if (kind === 'caidaLibre') {
      ensureCompletoTexture(this);
      this.pickupGlow = this.add.graphics().setDepth(13);
      this.itemAura = this.add.graphics().setDepth(14).setVisible(false);
      this.itemSprite = this.add.image(-9999, -9999, COMPLETO_TEXTURE_KEY).setDepth(15).setVisible(false);
    }
    // This guest's buttons: keyboard of J1, the first pad and the touch joystick/buttons.
    this.touchControls = isTouchDevice(this.game) ? new TouchControls(this, undefined, undefined, kind === 'classic') : null;
    this.grabKeysLabel = `${keyLabel(guestKeys.LIGHT_PUNCH[0])} + ${keyLabel(guestKeys.LIGHT_KICK[0])}`;
    this.input1 = new InputManager(this, guestKeys, 0, this.touchControls);
    if (kind === 'classic') {
      this.propHint = this.add.text(0, 0, '', {
        fontFamily: FONT_UI, fontSize: '15px', color: '#fff5d4',
        backgroundColor: '#202d38', padding: { x: 8, y: 4 },
      }).setOrigin(0.5, 1).setDepth(12).setVisible(false);
    }
    const chipY = kind === 'caidaLibre' ? 14 : 92;
    this.add.text(GAME_CONFIG.WIDTH - 26, chipY, 'Salir', {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', ...CHIP_PRIMARY, padding: { x: 14, y: 10 },
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(60).setName('net-leave').setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.leave('Saliste de la sala.'));
    this.pingText = this.add.text(GAME_CONFIG.WIDTH - 108, chipY + 8, 'Red: …', {
      fontFamily: FONT_UI, fontSize: '14px', fontStyle: 'bold', color: '#8ef0b0', backgroundColor: 'rgba(18,17,20,0.72)',
      padding: { x: 8, y: 4 },
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(60).setName('net-ping');
    this.reconnectText = this.add.text(GAME_CONFIG.WIDTH / 2, 64, 'Reconectando con el anfitrión…', {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', color: '#ffd24d', backgroundColor: 'rgba(18,17,20,0.85)',
      padding: { x: 14, y: 6 },
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(90).setVisible(false).setName('net-reconnect');
    this.input.keyboard!.on('keydown-ESC', () => this.leave('Saliste de la sala.'));

    const client = this.client;
    if (!client) { this.leave('Se perdió la conexión.'); return; }
    this.offs.push(client.on('relay', (m: LanMessage) => {
      const data = m.data as (Snapshot | { type?: string; t?: number }) | undefined;
      if (data?.type === 'snap') this.onSnapshot(data as Snapshot);
      else if (data?.type === 'pong' && typeof data.t === 'number') this.onPong(data.t);
      else if (data?.type === 'lobby') this.returnToLobby();
    }));
    this.offs.push(client.on('end', () => this.returnToLobby()));
    this.offs.push(client.on('start', (m: LanMessage) => {
      if (!this.leaving && m.data) this.scene.restart(m.data as StartData);
    }));
    this.offs.push(client.on('host-left', () => this.leave('El anfitrión cerró la sala.')));
    this.offs.push(client.on('closed', () => this.leave('Se perdió la conexión.')));
    // Measure latency immediately on entering the match.
    client.relay({ type: 'ping', t: performance.now() });
  }

  private onPong(sentAt: number): void {
    const ms = Math.max(1, Math.round(performance.now() - sentAt));
    this.pingMs = ms;
    const color = ms < 60 ? '#8ef0b0' : ms < 120 ? '#ffd24d' : '#ff8c42';
    this.pingText?.setText(`Red: ${ms} ms`).setColor(color);
  }

  private playGuestVoice(slot: number, key: string): void {
    if (!this.cache.audio.exists(key)) return;
    const prev = this.voiceChannels.get(slot);
    if (prev && !prev.pendingRemove) { prev.stop(); prev.destroy(); }
    const sound = this.sound.add(key, { volume: 0.9 });
    sound.once(Phaser.Sound.Events.COMPLETE, () => {
      sound.destroy();
      if (this.voiceChannels.get(slot) === sound) this.voiceChannels.delete(slot);
    });
    sound.play();
    this.voiceChannels.set(slot, sound);
    this.playedAudio.push(key);
  }

  private syncNetSuper(info: SuperSync | null | undefined): void {
    if (!info) { this.stopNetSuper(); return; }
    const key = `${info.a}:${info.d}:${info.r ? 1 : 0}:${info.bg}`;
    const attacker = this.views[info.a], defender = this.views[info.d];
    if (!attacker || !defender) return;
    if (!this.netSuper || this.netSuperKey !== key) {
      this.stopNetSuper();
      this.netSuperKey = key;
      this.netSuperElapsed = info.t;
      this.netSuperDmg = info.dmg;
      const attackerEntry = rosterEntry(this.ids[info.a]);
      const defenderId = this.ids[info.d];
      this.netSuper = createSuperSequence({
        scene: this,
        attacker: attacker as unknown as Fighter,
        defender: defender as unknown as Fighter,
        attackerEntry,
        defenderId,
        stageTexture: this.textures.exists(info.bg) ? info.bg : GAME_CONFIG.STAGES[0].textureKey,
        fromRight: info.r,
        casterOrigin: { x: attacker.x, y: attacker.y },
      });
      if (this.cache.audio.exists(this.netSuper.soundKey)) {
        this.netSuperSound = this.sound.add(this.netSuper.soundKey, { volume: 0.72 });
        this.netSuperSound.play();
        this.playedAudio.push(this.netSuper.soundKey);
      }
      if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.65 });
      this.netSuper.render(this.netSuperElapsed, this.netSuperDmg, this.reduced.matches);
    } else {
      // Smoothly pull local clock toward host elapsed time without jerky jumps.
      if (Math.abs(info.t - this.netSuperElapsed) > 90) this.netSuperElapsed = info.t;
      else this.netSuperElapsed = Phaser.Math.Linear(this.netSuperElapsed, info.t, 0.35);
      this.netSuperDmg = Math.max(this.netSuperDmg, info.dmg);
    }
  }

  private stopNetSuper(): void {
    if (this.netSuper) {
      this.netSuper.layer.destroy();
      this.netSuper = null;
    }
    this.netSuperKey = '';
    if (this.netSuperSound && !this.netSuperSound.pendingRemove) {
      this.netSuperSound.stop();
      this.netSuperSound.destroy();
    }
    this.netSuperSound = undefined;
  }

  private onSnapshot(snap: Snapshot): void {
    this.pets.draw(snap.pets ?? []);
    this.last = snap; this.sinceSnap = 0;
    snap.f.forEach((f, i) => {
      const v = this.views[i];
      if (!v) return;
      v.from = { x: v.sprite.x === -9999 ? f.x : v.sprite.x, y: v.sprite.y === -9999 ? f.y : v.sprite.y };
      v.to = { x: f.x, y: f.y };
      if (this.textures.exists(f.k) && v.sprite.texture.key !== f.k) v.sprite.setTexture(f.k);
      v.sprite.setFlipX(f.fx).setAlpha(f.a).setVisible(f.v).setScale(f.s, f.sy).setDepth(f.d).setTint(f.tint);
      v.currentHealth = f.hp; v.maxHealth = f.mhp; v.energy = f.e; v.superReady = f.e >= 100; v.boosted = !!f.boost; v.inSuper = !!snap.super; v.percent = f.pct;
      v.attackBoosted = !!f.attackBoost;
      v.combatState.state = f.state; v.x = f.x; v.y = f.y;
      let waveIdx = 0, panIdx = 0;
      for (const [x, y, dir, rawStyle, rawAge] of f.waves) {
        const style: WaveStyle = rawStyle ?? (v.stats.special === 'broom' ? 'pan' : 'sonic');
        if (style === 'pan') {
          let pan = v.pans[panIdx++];
          if (!pan) {
            pan = this.add.image(x, y, 'mai-pan').setDisplaySize(90, 46).setDepth(18);
            v.pans.push(pan);
          }
          pan.setPosition(x, y).setRotation(x * 0.012).setFlipX(dir < 0).setVisible(true);
          continue;
        }
        let g = v.waves[waveIdx++];
        if (!g) {
          g = this.add.graphics().setDepth(18);
          v.waves.push(g);
        }
        g.clear().setVisible(true);
        drawSonicWaveGraphics(g, x, y, dir, style, rawAge ?? 0);
      }
      for (let wi = waveIdx; wi < v.waves.length; wi++) v.waves[wi].clear().setVisible(false);
      for (let pi = panIdx; pi < v.pans.length; pi++) v.pans[pi].setVisible(false);
    });
    if (this.start.kind === 'classic') {
      const seenProps = new Set<string>();
      for (const p of snap.props ?? []) {
        seenProps.add(p.slot);
        let entry = this.propSprites.get(p.slot);
        if (!entry && this.textures.exists('arica-' + p.k)) {
          const h = PROP_HEIGHTS[p.k];
          const image = this.add.image(p.x, p.y, 'arica-' + p.k).setDepth(10.2).setName('net-prop-' + p.k);
          image.setScale(h / image.height);
          const shadow = this.add.ellipse(p.shX, GAME_CONFIG.FLOOR_Y + 1, image.displayWidth * 0.88, 9, 0x18222b, 0.35).setDepth(1);
          entry = { image, shadow };
          this.propSprites.set(p.slot, entry);
        }
        if (entry) {
          entry.image.setPosition(p.x, p.y).setRotation(p.r).setVisible(p.v);
          entry.shadow.setX(p.shX).setScale(p.shS).setVisible(p.v);
        }
      }
      for (const [slotKey, entry] of this.propSprites) {
        if (!seenProps.has(slotKey)) { entry.image.destroy(); entry.shadow.destroy(); this.propSprites.delete(slotKey); }
      }
      if (this.propHint) {
        const me = this.views[this.slot], rival = this.views[this.slot === 0 ? 1 : 0];
        const canGrabProp = !!me && !!rival && !me.inSuper && me.currentHealth > 0
          && Math.abs(me.y - GAME_CONFIG.FLOOR_Y) < 6
          && Math.abs(rival.x - me.x) >= STAGE_INTERACTION.grabPriority;
        const nearProp = canGrabProp
          ? (snap.props ?? []).find(p => p.state === 'ground' && p.v && Math.abs(me.x - p.home) <= STAGE_INTERACTION.pickupRadius)
          : undefined;
        this.propHint.setVisible(!!nearProp);
        if (nearProp) {
          const alt = this.input.gamepad?.gamepads[0]?.connected || !!this.touchControls;
          const label = (alt ? 'Puño + patada suaves' : this.grabKeysLabel) + ' · Lanzar ' + PROP_NOUNS[nearProp.k];
          this.propHint.setText(label).setPosition(nearProp.home, GAME_CONFIG.FLOOR_Y - PROP_HEIGHTS[nearProp.k] - 8);
        }
      }
    }
    if (this.world && typeof snap.worldTime === 'number') {
      this.world.setTime(snap.worldTime);
      this.arena?.updateMovingPlatforms();
    }
    this.syncNetSuper(snap.superInfo);
    if (this.itemSprite && this.itemAura) {
      if (snap.item) {
        this.itemSprite.setPosition(snap.item.x, snap.item.y).setRotation(Math.sin(snap.item.t * 3.2) * 0.14).setVisible(true);
        this.itemAura.setVisible(true);
        drawCompletoAura(this.itemAura, snap.item.x, snap.item.y, snap.item.t, snap.item.hp / Math.max(1, snap.item.max));
      } else {
        this.itemSprite.setVisible(false);
        this.itemAura.clear().setVisible(false);
      }
    }
    if (this.pickupGlow) {
      this.pickupGlow.clear();
      const activeIds = new Set<number>();
      for (const p of snap.pickups ?? []) {
        activeIds.add(p.id);
        let sp = this.pickupSprites.get(p.id);
        if (!sp) {
          sp = this.add.image(p.x, p.y, pickupTextureKey(p.k)).setDepth(14);
          this.pickupSprites.set(p.id, sp);
        }
        sp.setPosition(p.x, p.y).setVisible(true);
        sp.setRotation(pickupRotation(p.k, !!p.armed, p.t));
        drawPickupGlow(this.pickupGlow, p.k, p.x, p.y, p.t, !!p.armed);
      }
      for (const [id, sp] of this.pickupSprites.entries()) {
        if (!activeIds.has(id)) { sp.destroy(); this.pickupSprites.delete(id); }
      }
    }
    const cam = this.cameras.main;
    cam.setZoom(snap.cam.zoom);
    cam.setScroll(snap.cam.x, snap.cam.y);
    if (this.stage && snap.stage !== undefined) {
      const key = GAME_CONFIG.STAGES[snap.stage]?.textureKey;
      if (key && this.stage.texture.key !== key && this.textures.exists(key)) this.stage.setStage(key);
    }
    if (this.start.kind === 'classic') this.stage?.followCamera(cam.scrollY);
    if (snap.wins && this.hud) this.hud.setRoundWins(snap.wins[0], snap.wins[1]);
    for (const e of snap.ev) {
      if (e.k === 'hit') {
        const impact = e.s === 'parry' ? 'parry' : e.s === 'block' ? 'block' : e.s === 'light' ? 'light' : 'heavy';
        this.impacts.spawn(e.x, e.y, impact, true, false);
        const sound = e.s === 'parry' ? 'hit-special' : e.s === 'block' ? 'hit-block' : e.s === 'light' ? 'hit-light' : 'hit-heavy';
        if (this.cache.audio.exists(sound)) this.sound.play(sound, { volume: 0.6 });
      } else if (e.k === 'voice' && e.s) {
        this.playGuestVoice(e.x, e.s);
      } else if (e.k === 'sfx' && e.s && this.cache.audio.exists(e.s)) {
        this.sound.play(e.s, { volume: 0.72 });
        this.playedAudio.push(e.s);
      } else if (e.k === 'combo') {
        this.comboDisplay?.show(e.x, { hits: e.y, damage: Number(e.s ?? 0) });
      } else if (e.k === 'combo-end') {
        this.comboDisplay?.end(e.x);
      } else if (e.k === 'combo-clear') {
        this.comboDisplay?.clear();
      } else if (e.k === 'steam') {
        showSteam(this, e.x, e.y);
        if (this.cache.audio.exists('sfx-olla-steam')) this.sound.play('sfx-olla-steam', { volume: 0.78 });
        this.playedAudio.push('sfx-olla-steam');
      } else if (e.k === 'assist-clash') {
        showAssistClash(this, e.x, e.y);
        if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.72 });
        if (this.cache.audio.exists('hit-block')) this.sound.play('hit-block', { volume: 0.75, detune: 450 });
        if (!this.reduced.matches) this.cameras.main.shake(140, 0.006);
        showArenaToast(this, '¡CHOQUE DE REFUERZOS!', 'Se anularon mutuamente', C.gold, 1100);
      } else if (e.k === 'assist-burst') {
        showAssistBurst(this, e.x, e.y, normalizePet(e.s));
        if (this.cache.audio.exists('hit-special')) this.sound.play('hit-special', { volume: 0.72, detune: 280 });
        if (this.cache.audio.exists('sfx-pet-bark')) this.sound.play('sfx-pet-bark', { volume: 0.7, detune: 160 });
        if (!this.reduced.matches) this.cameras.main.shake(150, 0.007);
        showArenaToast(this, '¡ROMPE-COMBO!', 'Refuerzo defensivo activado', C.gold, 1050);
      } else if (e.k === 'toast' && e.s) {
        showArenaToast(this, e.s, e.c ?? '', e.x || C.gold);
      } else if (e.k === 'banner' && e.s) {
        showArenaToast(this, e.s, e.c ?? '', e.x === 1 ? C.primary : C.gold);
      }
    }
    if (snap.phase !== this.phase) this.onPhase(snap);
  }

  private onPhase(snap: Snapshot): void {
    const previous = this.phase;
    this.phase = snap.phase;
    if (snap.phase === 'INTRO') {
      const round = snap.round ?? 1;
      showBanner(this, `ROUND ${round}`, { ...BANNER_STYLES.round, hold: 750, depth: 200 });
    } else if (snap.phase === 'FIGHT' || snap.phase === 'fight') {
      if (previous) { announce(this, 'fight'); showBanner(this, '¡PELEA!', { ...BANNER_STYLES.fight, hold: 520, depth: 200 }); }
    } else if (snap.phase === 'END' || snap.phase === 'end') {
      if (snap.winner !== undefined) {
        const index = snap.winnerSlot;
        if (index !== undefined && this.views[index]) {
          const team = snap.winnerTeam;
          const won = team === undefined ? this.slot === index : (this.start.match.slots?.[this.slot]?.team ?? this.slot % 2) === team;
          const backdrop = snap.kind === 'caidaLibre' && this.world ? platformBackdropKey(this.world.map)
            : (GAME_CONFIG.STAGES[snap.stage ?? 0] ?? GAME_CONFIG.STAGES[0]).textureKey;
          const label = team === undefined ? 'VICTORIA · ' + snap.winner : (team === 0 ? 'GANA EQUIPO AZUL' : 'GANA EQUIPO ROJO');
          const delay = snap.kind === 'classic' ? CLASSIC_VERDICT_MS : (this.start.match.rules?.timeLimit && snap.time === 0 ? 1000 : 300);
          this.time.delayedCall(delay, () => {
            announce(this, won ? 'victory' : 'defeat');
            showVictoryCinematic(this, this.ids[index], this.views[index].sprite, backdrop, label,
              team === undefined ? undefined : (team === 0 ? 0x38b6ff : 0xff4d4d));
          });
          return;
        }
        const won = snap.winner === `J${this.slot + 1}`;
        announce(this, snap.winner === null ? 'draw' : won ? 'victory' : 'defeat');
        showBanner(this, snap.winner === null ? 'EMPATE' : won ? '¡VICTORIA!' : `¡GANA ${snap.winner}!`, { ...BANNER_STYLES.victory, hold: 2000 });
      } else {
        announce(this, 'ko');
        showBanner(this, 'K.O.', { ...BANNER_STYLES.ko, hold: 900, depth: 200 });
      }
    }
  }

  /** Match ended on host: stay in the room and go back to LobbyScene together for a rematch. */
  private returnToLobby(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.stopNetSuper();
    this.scene.start(LanClient.active?.code ? 'LobbyScene' : 'MenuScene', { setup: this.start.setup, rematch: true });
  }

  /** Leaves the match: back to the lobby while the room is open, else to the menu. */
  private leave(note: string): void {
    if (this.leaving) return;
    this.leaving = true;
    this.stopNetSuper();
    showBanner(this, note.toUpperCase().slice(0, 24), { ...BANNER_STYLES.draw, caption: note, hold: 1400 });
    this.time.delayedCall(1500, () => {
      if (note.startsWith('Saliste')) this.client?.leave();
      this.scene.start(LanClient.active?.code ? 'LobbyScene' : 'MenuScene', { setup: this.start.setup, rematch: true });
    });
  }

  update(_time: number, delta: number): void {
    this.sinceSnap += delta;
    this.pingTimerMs += delta;
    this.sinceInputSendMs += delta;
    if (this.pingTimerMs >= 1000 && this.client && !this.leaving) {
      this.pingTimerMs = 0;
      this.client.relay({ type: 'ping', t: performance.now() });
    }
    this.reconnectText?.setVisible(!!this.last && this.sinceSnap > 1500 && !this.leaving);
    // Smart input throttling: transmit immediately whenever buttons change, plus a 100 ms heartbeat while held.
    if (this.client && !this.leaving) {
      const state = this.input1.getState();
      const key = `${+!!state.moveLeft}${+!!state.moveRight}${+!!state.jump}${+!!state.crouch}${+!!state.block}${+!!state.lightPunch}${+!!state.heavyPunch}${+!!state.lightKick}${+!!state.heavyKick}${+!!state.special}${+!!state.dash}${+!!state.taunt}${+!!state.assist}${+!!state.pause}`;
      if (key !== this.lastInputKey || this.sinceInputSendMs >= 100) {
        this.lastInputKey = key;
        this.sinceInputSendMs = 0;
        this.client.relay({ type: 'input', state });
      }
    }
    this.touchControls?.setSuperReady(this.views[this.slot]?.superReady ?? false);
    if (this.last?.assists) {
      const mine = this.last.assists[this.slot];
      this.touchControls?.setAssistReady(mine ? mine.cd <= 0 && !mine.active : true);
    }
    // Advance full super cinematic smoothly at 60 FPS on the guest.
    if (this.netSuper) {
      this.netSuperElapsed = Math.min(this.netSuper.duration, this.netSuperElapsed + Math.min(delta, 50));
      this.netSuper.render(this.netSuperElapsed, this.netSuperDmg, this.reduced.matches);
    }
    // Smooth movement between two snapshots (about 33 ms apart).
    const k = Math.min(1, this.sinceSnap / (1000 / 30));
    for (const v of this.views) if (v.from && v.to) v.sprite.setPosition(v.from.x + (v.to.x - v.from.x) * k, v.from.y + (v.to.y - v.from.y) * k);
    if (this.last) {
      if (this.hud) {
        this.hud.update(this.views[0] as unknown as Fighter, this.views[1] as unknown as Fighter, this.last.time);
        if (this.last.assists) {
          const [a0, a1] = this.last.assists;
          this.hud.updateAssists([
            { pet: a0.pet, remainingMs: a0.cd, totalMs: a0.max, ready: a0.cd <= 0 && !a0.active, active: a0.active },
            { pet: a1.pet, remainingMs: a1.cd, totalMs: a1.max, ready: a1.cd <= 0 && !a1.active, active: a1.active },
          ]);
        }
      }
      if (this.arena) this.arena.updateHud(this.last.f.map(f => f.st), this.last.kos);
    }
  }
}
