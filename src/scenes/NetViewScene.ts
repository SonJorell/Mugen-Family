// ============================================================
// NetViewScene — A guest's view of a network match: draws the host's state, sends the buttons (NET-LAN)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG, normalizeRules } from '../config/gameConfig';
import { createCharacterLoader, getManifest } from '../config/characters';
import { FighterChoice, fighterPalette, rosterEntry } from '../config/roster';
import { activeKeys, loadBindings } from '../input/Bindings';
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
import { ImpactEffects } from '../ui/ImpactEffects';
import { PlatformArena } from '../ui/PlatformArena';
import { TouchControls, isTouchDevice } from '../ui/TouchControls';
import { BANNER_STYLES, showBanner } from '../ui/EpicBanner';
import { preloadFighters } from '../ui/FighterLoading';
import { FONT_UI } from '../ui/fonts';
import { CHIP_PRIMARY } from '../ui/theme';

interface StartData {
  kind: 'classic' | 'caidaLibre';
  match: { stageIndex?: number; playerChoice?: FighterChoice; opponentChoice?: FighterChoice; slots?: SlotSetup[]; rules?: { map?: number; stocks?: number } };
  seats: NetSeat[];
  setup?: unknown;
}

/** A drawn fighter: the host decides everything, the guest only shows it. */
interface ViewFighter {
  sprite: Phaser.GameObjects.Image; waves: Phaser.GameObjects.Graphics;
  // Fields the HUD reads (the HUD is shared with the real fight).
  currentHealth: number; maxHealth: number; energy: number; superReady: boolean; inSuper: boolean; percent: number;
  combatState: { state: string }; x: number; y: number; getDebugInfo: () => Record<string, string>;
  from?: { x: number; y: number }; to?: { x: number; y: number };
}

export class NetViewScene extends Phaser.Scene {
  private start!: StartData;
  private client: LanClient | null = null;
  private offs: (() => void)[] = [];
  private ids: string[] = [];
  private views: ViewFighter[] = [];
  private input1!: InputManager;
  private touchControls: TouchControls | null = null;
  private hud?: HUD;
  private arena?: PlatformArena;
  private stage?: Phaser.GameObjects.Image;
  private impacts!: ImpactEffects;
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
  }

  preload(): void { preloadFighters(this, this.ids); }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-fight');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offs.forEach(off => off()); this.offs = []; this.input1?.destroy(); this.touchControls?.destroy(); GameAudio.for(this).stop(); });
    for (const id of new Set(this.ids)) createCharacterLoader(this, getManifest(this, id));
    const kind = this.start.kind;
    if (kind === 'classic') {
      const stage = GAME_CONFIG.STAGES[this.start.match.stageIndex ?? 0] ?? GAME_CONFIG.STAGES[0];
      const W = GAME_CONFIG.STAGE_WIDTH, H = GAME_CONFIG.STAGE_HEIGHT;
      if (this.textures.exists(stage.textureKey)) {
        this.stage = this.add.image(W / 2 - (W - GAME_CONFIG.WIDTH) * .05, H / 2, stage.textureKey).setDepth(0).setScrollFactor(.9, 1).setDisplaySize(W, H);
      }
      this.cameras.main.setBounds(0, -80, W, GAME_CONFIG.HEIGHT + 80);
    } else {
      const rules = normalizeRules({ kind: 'caidaLibre', map: this.start.match.rules?.map ?? 0, stocks: this.start.match.rules?.stocks });
      this.arena = new PlatformArena(this, new PlatformWorld(platformMap(rules.map)));
    }
    this.views = this.ids.map((id, i) => {
      const choice = kind === 'classic' ? (i === 0 ? this.start.match.playerChoice : this.start.match.opponentChoice)
        : { characterId: id, paletteId: this.start.match.slots?.[i]?.paletteId ?? 'original' };
      const entry = rosterEntry(id);
      const sprite = this.add.image(-9999, -9999, '__DEFAULT').setOrigin(GAME_CONFIG.CHAR_ANCHOR_X, GAME_CONFIG.CHAR_ANCHOR_Y).setDepth(10)
        .setTint(fighterPalette(choice ?? { characterId: id, paletteId: 'original' }).tint).setName(`net-fighter-${i}`);
      return { sprite, waves: this.add.graphics().setDepth(12), currentHealth: entry.stats.maxHealth, maxHealth: entry.stats.maxHealth,
        energy: 0, superReady: false, inSuper: false, percent: 0, combatState: { state: 'IDLE' }, x: 0, y: 0, getDebugInfo: () => ({}) };
    });
    const names = this.ids.map((id, i) => `${rosterEntry(id).name.toUpperCase()} · J${i + 1}`);
    if (kind === 'classic') {
      this.hud = new HUD(this, names[0], names[1], this.views[0].maxHealth, this.views[1].maxHealth, [this.ids[0], this.ids[1]],
        [this.views[0].sprite.tintTopLeft, this.views[1].sprite.tintTopLeft]);
    } else {
      const slots = this.start.match.slots ?? [];
      let person = 0;
      this.arena!.createHud(this.views.map((v, i) => ({
        fighter: v as unknown as Fighter, characterId: this.ids[i], tint: v.sprite.tintTopLeft,
        tag: slots[i]?.control === 'cpu' ? 'CPU' : `J${++person}`,
      })), this.start.match.rules?.stocks ?? GAME_CONFIG.PLATFORM.STOCKS.DEFAULT);
    }
    this.impacts = new ImpactEffects(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.impacts.destroy());
    // This guest's buttons: keyboard of J1, the first pad and the touch buttons.
    this.touchControls = isTouchDevice(this.game) ? new TouchControls(this) : null;
    this.input1 = new InputManager(this, activeKeys(loadBindings(), 'p1', false), 0, this.touchControls);
    this.add.text(GAME_CONFIG.WIDTH - 26, kind === 'classic' ? 92 : 92, 'Salir', {
      fontFamily: FONT_UI, fontSize: '16px', fontStyle: 'bold', ...CHIP_PRIMARY, padding: { x: 14, y: 10 },
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(60).setName('net-leave').setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.leave('Saliste de la sala.'));
    this.input.keyboard!.on('keydown-ESC', () => this.leave('Saliste de la sala.'));

    const client = this.client;
    if (!client) { this.leave('Se perdió la conexión.'); return; }
    this.offs.push(client.on('relay', (m: LanMessage) => {
      const data = m.data as Snapshot | undefined;
      if (data?.type === 'snap') this.onSnapshot(data);
    }));
    this.offs.push(client.on('host-left', () => this.leave('El anfitrión cerró la sala.')));
    this.offs.push(client.on('closed', () => this.leave('Se perdió la conexión.')));
  }

  private onSnapshot(snap: Snapshot): void {
    this.last = snap; this.sinceSnap = 0;
    snap.f.forEach((f, i) => {
      const v = this.views[i];
      if (!v) return;
      v.from = { x: v.sprite.x === -9999 ? f.x : v.sprite.x, y: v.sprite.y === -9999 ? f.y : v.sprite.y };
      v.to = { x: f.x, y: f.y };
      if (this.textures.exists(f.k) && v.sprite.texture.key !== f.k) v.sprite.setTexture(f.k);
      v.sprite.setFlipX(f.fx).setAlpha(f.a).setVisible(f.v).setScale(f.s, f.sy).setDepth(f.d).setTint(f.tint);
      v.currentHealth = f.hp; v.maxHealth = f.mhp; v.energy = f.e; v.superReady = f.e >= 100; v.percent = f.pct;
      v.combatState.state = f.state; v.x = f.x; v.y = f.y;
      v.waves.clear();
      for (const [x, y, dir] of f.waves) {
        v.waves.lineStyle(4, 0x9fe8e1, 0.9).strokeEllipse(x, y, 60, 90);
        v.waves.lineStyle(3, 0xf5bd75, 0.8).strokeEllipse(x - dir * 18, y, 40, 70);
      }
    });
    const cam = this.cameras.main;
    cam.setZoom(snap.cam.zoom);
    cam.setScroll(snap.cam.x, snap.cam.y);
    if (this.stage && snap.stage !== undefined) {
      const key = GAME_CONFIG.STAGES[snap.stage]?.textureKey;
      if (key && this.stage.texture.key !== key && this.textures.exists(key)) this.stage.setTexture(key).setDisplaySize(GAME_CONFIG.STAGE_WIDTH, GAME_CONFIG.STAGE_HEIGHT);
    }
    if (snap.wins && this.hud) this.hud.setRoundWins(snap.wins[0], snap.wins[1]);
    for (const e of snap.ev) {
      if (e.k === 'hit') {
        this.impacts.spawn(e.x, e.y, (e.s === 'block' ? 'block' : e.s === 'light' ? 'light' : 'heavy') as never, true, false);
        const sound = e.s === 'block' ? 'hit-block' : e.s === 'light' ? 'hit-light' : 'hit-heavy';
        if (this.cache.audio.exists(sound)) this.sound.play(sound, { volume: 0.6 });
      }
    }
    if (snap.phase !== this.phase) this.onPhase(snap);
  }

  private onPhase(snap: Snapshot): void {
    const previous = this.phase;
    this.phase = snap.phase;
    if (snap.phase === 'FIGHT' || snap.phase === 'fight') {
      if (previous) { announce(this, 'fight'); showBanner(this, '¡PELEA!', { ...BANNER_STYLES.fight, hold: 520, depth: 200 }); }
    } else if ((snap.phase === 'END' || snap.phase === 'end') && snap.winner !== undefined) {
      const won = snap.winner === `J${this.slot + 1}`;
      announce(this, snap.winner === null ? 'draw' : won ? 'victory' : 'defeat');
      showBanner(this, snap.winner === null ? 'EMPATE' : won ? '¡VICTORIA!' : `¡GANA ${snap.winner}!`, { ...BANNER_STYLES.victory, hold: 2000 });
    }
  }

  /** Leaves the match: back to the lobby while the room is open, else to the menu. */
  private leave(note: string): void {
    if (this.leaving) return;
    this.leaving = true;
    showBanner(this, note.toUpperCase().slice(0, 24), { ...BANNER_STYLES.draw, caption: note, hold: 1400 });
    this.time.delayedCall(1500, () => {
      if (note.startsWith('Saliste')) this.client?.leave();
      this.scene.start(LanClient.active?.code ? 'LobbyScene' : 'MenuScene', { setup: this.start.setup, rematch: true });
    });
  }

  update(_time: number, delta: number): void {
    this.sinceSnap += delta;
    // Buttons to the host, every frame.
    if (this.client && !this.leaving) this.client.relay({ type: 'input', state: this.input1.getState() });
    // Smooth movement between two snapshots (about 33 ms apart).
    const k = Math.min(1, this.sinceSnap / (1000 / 30));
    for (const v of this.views) if (v.from && v.to) v.sprite.setPosition(v.from.x + (v.to.x - v.from.x) * k, v.from.y + (v.to.y - v.from.y) * k);
    if (this.last) {
      if (this.hud) this.hud.update(this.views[0] as unknown as Fighter, this.views[1] as unknown as Fighter, this.last.time);
      if (this.arena) this.arena.updateHud(this.last.f.map(f => f.st));
    }
  }
}
