// ============================================================
// LobbyScene — «En red»: create or join a room on the local network, pick fighters, start (NET-LAN)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { FIGHTER_ROSTER, rosterEntry } from '../config/roster';
import { playUiSound } from '../config/characters';
import { isolateSceneKeyboard } from '../input/SceneKeyboard';
import { GameAudio } from '../systems/GameAudio';
import { LanClient, LanMessage } from '../net/LanClient';
import type { NetSeat } from '../net/NetHost';
import type { SlotSetup } from './CaidaLibreScene';
import type { PlaySetup } from './ModeSelectScene';
import { platformMap } from '../systems/PlatformWorld';
import { drawArcadeBackdrop } from '../ui/PanelChrome';
import { ensureFaceTexture } from '../ui/selection/fighterFaces';
import { SLOT_COLORS } from '../ui/PlatformArena';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

type View = 'connecting' | 'offline' | 'menu' | 'join' | 'room';
interface RoomInfo { code: string; kind: string; players: number; max: number; host: string }

export class LobbyScene extends Phaser.Scene {
  view: View = 'connecting';
  setup: PlaySetup = { kind: 'classic', where: 'lan', humans: 2, fighters: 2 };
  rooms: RoomInfo[] = [];
  typed = '';
  error = '';
  /** Fighter chosen by each player (by peer id); the host keeps the truth and shares it. */
  picks: Record<string, string> = {};
  map = 0;
  stocks: number = GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
  private client: LanClient | null = null;
  private offs: (() => void)[] = [];
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;
  private refresh?: Phaser.Time.TimerEvent;

  constructor() { super({ key: 'LobbyScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; rematch?: boolean }): void {
    this.returnData = { ...(data ?? {}) };
    if (data?.setup) this.setup = { ...data.setup, where: 'lan' };
    this.error = ''; this.typed = '';
    this.view = data?.rematch && LanClient.active?.code ? 'room' : 'connecting';
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.8);
    this.content = this.add.container(0, 0);
    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => this.onKey(event));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offs.forEach(off => off()); this.offs = []; this.refresh?.remove(); });
    if (this.view === 'room') { this.attach(LanClient.active!); this.render(); return; }
    this.render();
    LanClient.connect().then(client => { if (!this.sys.isActive()) return; this.attach(client); this.view = 'menu'; this.askRooms(); this.render(); })
      .catch(() => { if (this.sys.isActive()) { this.view = 'offline'; this.render(); } });
  }

  private get isHost(): boolean { return this.client?.role === 'host'; }
  private get touch(): boolean { return this.game.device.input.touch || navigator.maxTouchPoints > 0; }

  private attach(client: LanClient): void {
    this.client = client;
    const on = (type: string, handler: (m: LanMessage) => void) => this.offs.push(client.on(type, m => { if (this.sys.isActive()) handler(m); }));
    on('rooms', m => { this.rooms = m.rooms as RoomInfo[]; this.render(); });
    on('created', m => { client.code = String(m.code); client.role = 'host'; this.picks = { [client.you]: FIGHTER_ROSTER[0].id }; this.view = 'room'; this.render(); });
    on('joined', m => {
      client.code = String(m.code); client.role = 'guest';
      this.setup = { ...this.setup, kind: m.kind === 'caidaLibre' ? 'caidaLibre' : 'classic' };
      this.view = 'room'; this.render();
    });
    on('error', m => { this.error = String(m.reason ?? 'Error'); this.render(); });
    on('peer-joined', m => { this.picks[String(m.id)] = FIGHTER_ROSTER[Object.keys(this.picks).length % FIGHTER_ROSTER.length].id; this.share(); this.render(); });
    on('peer-left', m => { delete this.picks[String(m.id)]; this.share(); this.render(); });
    on('players', () => this.render());
    on('host-left', () => { this.error = 'El anfitrión cerró la sala.'; client.code = ''; client.role = null; this.view = 'menu'; this.askRooms(); this.render(); });
    on('closed', () => { this.view = 'offline'; this.render(); });
    on('relay', m => {
      const data = m.data as { type?: string; characterId?: string; picks?: Record<string, string>; map?: number; stocks?: number } | undefined;
      if (!data) return;
      if (this.isHost && data.type === 'pick' && data.characterId) { this.picks[String(m.from)] = rosterEntry(data.characterId).id; this.share(); this.render(); }
      if (!this.isHost && data.type === 'lobby') { this.picks = data.picks ?? {}; this.map = data.map ?? 0; this.stocks = data.stocks ?? this.stocks; this.render(); }
    });
    on('start', m => { if (!this.isHost) this.scene.start('NetViewScene', m.data as object); });
    if (this.view === 'room' && this.isHost) this.share();
    if (this.view === 'room' && !this.isHost) client.relay({ type: 'pick', characterId: this.myPick() });
  }

  private askRooms(): void {
    this.client?.send({ t: 'list' });
    this.refresh?.remove();
    this.refresh = this.time.addEvent({ delay: 2000, loop: true, callback: () => { if (this.view === 'menu' || this.view === 'join') this.client?.send({ t: 'list' }); } });
  }

  /** Host: everyone's picks and the match settings, to all guests. */
  private share(): void { if (this.isHost) this.client?.relay({ type: 'lobby', picks: this.picks, map: this.map, stocks: this.stocks }); }

  private myPick(): string { return this.picks[this.client?.you ?? ''] ?? FIGHTER_ROSTER[0].id; }

  private pick(characterId: string): void {
    if (!this.client) return;
    this.picks[this.client.you] = characterId;
    if (this.isHost) this.share(); else this.client.relay({ type: 'pick', characterId });
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  createRoom(): void {
    const max = this.setup.kind === 'classic' ? 2 : GAME_CONFIG.PLATFORM.MAX_FIGHTERS;
    this.client?.send({ t: 'create', kind: this.setup.kind, max, name: 'J1' });
  }

  join(code: string): void { this.error = ''; this.client?.send({ t: 'join', code, name: `J${(this.rooms.find(r => r.code === code)?.players ?? 1) + 1}` }); }

  /** Host: builds the match and tells everyone to start. */
  start(): void {
    const client = this.client;
    if (!client || !this.isHost) return;
    const guests = client.players.filter(p => !p.host);
    if (!guests.length) { this.error = 'Espera a que se una al menos otra persona.'; this.render(); return; }
    const seats: NetSeat[] = guests.map((g, i) => ({ slot: i + 1, peer: g.id }));
    let scene: string, match: Record<string, unknown>;
    if (this.setup.kind === 'classic') {
      scene = 'FightScene';
      match = { mode: 'versus', stageIndex: 0, playerChoice: { characterId: this.myPick(), paletteId: 'original' },
        opponentChoice: { characterId: this.picks[guests[0].id] ?? FIGHTER_ROSTER[1].id, paletteId: this.picks[guests[0].id] === this.myPick() ? 'amethyst' : 'original' } };
    } else {
      scene = 'CaidaLibreScene';
      const total = Math.max(this.setup.fighters, 1 + guests.length);
      const used = new Set([this.myPick(), ...guests.map(g => this.picks[g.id])]);
      const cpu = FIGHTER_ROSTER.map(f => f.id).filter(id => !used.has(id));
      const slots: SlotSetup[] = [{ characterId: this.myPick(), control: 'p1' }, ...guests.map(g => ({ characterId: this.picks[g.id] ?? 'tilin', control: 'remote' as const, peer: g.id }))];
      while (slots.length < total) slots.push({ characterId: cpu[(slots.length - 1) % Math.max(1, cpu.length)] ?? 'tilin', control: 'cpu' });
      const seen = new Map<string, number>();
      slots.forEach(s => { const n = seen.get(s.characterId) ?? 0; seen.set(s.characterId, n + 1); s.paletteId = ['original', 'amethyst', 'mint', 'coral'][n % 4]; });
      match = { mode: 'cpu', rules: { kind: 'caidaLibre', stocks: this.stocks, timeLimit: null, fighters: total, map: this.map }, slots,
        playerChoice: { characterId: this.myPick(), paletteId: 'original' }, opponentChoice: { characterId: slots[1].characterId, paletteId: slots[1].paletteId } };
    }
    const net = { role: 'host', seats, setup: this.setup };
    client.send({ t: 'start', data: { kind: this.setup.kind, scene, match, seats, setup: this.setup } });
    this.scene.start(scene, { ...match, net });
  }

  private leaveRoom(): void { this.client?.leave(); this.picks = {}; this.view = 'menu'; this.askRooms(); this.render(); }

  private back(): void {
    if (this.view === 'room') { this.leaveRoom(); return; }
    if (this.view === 'join') { this.view = 'menu'; this.render(); return; }
    this.client?.close();
    this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: this.setup.kind });
  }

  private onKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    if (event.key === 'Escape') { this.back(); return; }
    if (this.view === 'join') {
      if (event.key === 'Backspace') this.typed = this.typed.slice(0, -1);
      else if (event.key === 'Enter' && this.typed.length === 4) this.join(this.typed);
      else if (/^[a-zA-Z0-9]$/.test(event.key) && this.typed.length < 4) this.typed += event.key.toUpperCase();
      this.render();
      return;
    }
    if (this.view === 'menu') {
      if (event.key === 'Enter' || event.key === 'c' || event.key === 'C') this.createRoom();
      else if (event.key === 'u' || event.key === 'U') { this.view = 'join'; this.render(); }
      return;
    }
    if (this.view === 'room') {
      const ids = FIGHTER_ROSTER.map(f => f.id), i = ids.indexOf(this.myPick());
      if (event.key === 'ArrowLeft' || event.key === 'a') this.pick(ids[Phaser.Math.Wrap(i - 1, 0, ids.length)]);
      else if (event.key === 'ArrowRight' || event.key === 'd') this.pick(ids[Phaser.Math.Wrap(i + 1, 0, ids.length)]);
      else if (event.key === 'Enter') this.start();
      else if ((event.key === 'b' || event.key === 'B') && this.isHost) { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; this.share(); this.render(); }
    }
  }

  private button(x: number, y: number, w: number, label: string, name: string, action: () => void, primary = false): void {
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 56;
    const bg = this.add.rectangle(x, y, w, h, primary ? C.primary : 0x1f6fd6, primary ? 1 : 0.65).setStrokeStyle(2, 0x7fd4ff, 0.85)
      .setName(name).setInteractive({ useHandCursor: true });
    bg.on('pointerdown', action);
    this.content.add([bg, this.add.text(x, y, label, { fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '26px' : '21px', fontStyle: primary ? 'normal' : 'bold', color: '#ffffff' }).setOrigin(0.5)]);
  }

  private text(x: number, y: number, value: string, size = 20, color: string = CSS.ivory, name?: string): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, { fontFamily: FONT_UI, fontSize: `${size}px`, fontStyle: 'bold', color, align: 'center', wordWrap: { width: 1000 } }).setOrigin(0.5);
    if (name) t.setName(name);
    this.content.add(t);
    return t;
  }

  render(): void {
    this.content.removeAll(true);
    const W = GAME_CONFIG.WIDTH, mode = this.setup.kind === 'classic' ? 'COMBATE CLÁSICO' : 'CAÍDA LIBRE';
    this.content.add(this.add.text(96, 30, `EN RED · ${mode}`, { fontFamily: FONT_IMPACT, fontSize: '46px', color: '#fff7ec' }));
    this.content.add(this.add.text(100, 92, 'Todos en la misma Wi-Fi, con la dirección que muestra «npm run lan».', { fontFamily: FONT_UI, fontSize: '18px', color: '#7fd4ff' }));
    if (this.error) this.text(W / 2, 140, this.error, 19, '#ffb02e', 'lobby-error');
    if (this.view === 'connecting') { this.text(W / 2, 330, 'Buscando el servidor de la red…', 26); return; }
    if (this.view === 'offline') {
      this.text(W / 2, 300, 'No hay un servidor de juego en red aquí.', 28, CSS.ivory, 'lobby-offline');
      this.text(W / 2, 370, 'En un PC de la casa, dentro de la carpeta del juego, ejecuta «npm run lan».\nLuego abre en cada equipo la dirección que muestra (http://192.168.x.x:3030).\nLa versión publicada en internet no incluye el servidor.', 19, '#d3dce2');
      this.button(W / 2, 520, 300, 'Volver', 'lobby-back', () => this.back());
      return;
    }
    if (this.view === 'menu' || this.view === 'join') {
      this.button(W / 2 - 230, 210, 380, 'Crear sala', 'lobby-create', () => this.createRoom(), true);
      this.button(W / 2 + 230, 210, 380, 'Unirse con código', 'lobby-join', () => { this.view = 'join'; this.typed = ''; this.render(); });
      if (this.view === 'join') this.text(W / 2, 290, `Código: ${this.typed.padEnd(4, '_')}   (escribe las 4 letras y Enter, o toca una sala)`, 22, '#ffb02e', 'lobby-code');
      this.text(W / 2, 340, this.rooms.length ? 'Salas abiertas en la red' : 'Todavía no hay salas abiertas', 20, '#7fd4ff');
      this.rooms.slice(0, 4).forEach((room, i) => {
        const label = `${room.code} · ${room.kind === 'caidaLibre' ? 'Caída Libre' : 'Clásico'} · ${room.players}/${room.max}`;
        this.button(W / 2, 400 + i * (this.touch ? 80 : 64), 560, label, `lobby-room-${room.code}`, () => this.join(room.code));
      });
      this.button(170, 660, 220, 'Volver', 'lobby-back', () => this.back());
      return;
    }
    // In a room.
    const client = this.client!;
    this.text(W / 2, 150, `Sala ${client.code}`, 40, '#ffb02e', 'lobby-room-code');
    this.text(W / 2, 192, this.isHost ? 'Comparte este código. Cuando estén todos, «¡A pelear!».' : 'Esperando a que el anfitrión empiece…', 18, '#d3dce2');
    client.players.forEach((p, i) => {
      const x = W / 2 + (i - (client.players.length - 1) / 2) * 190, y = 290, id = this.picks[p.id] ?? FIGHTER_ROSTER[0].id;
      const color = SLOT_COLORS[i % SLOT_COLORS.length];
      this.content.add(this.add.rectangle(x, y, 170, 150, C.ink, 0.7).setStrokeStyle(p.id === client.you ? 5 : 2, color));
      const face = ensureFaceTexture(this, id);
      if (face) this.content.add(this.add.image(x, y - 18, face).setDisplaySize(90, 90));
      this.text(x, y + 48, `J${i + 1} · ${rosterEntry(id).name}${p.host ? ' (anfitrión)' : ''}${p.id === client.you ? ' · tú' : ''}`, 14);
    });
    // Your fighter: tap a face (or ← →).
    const tile = this.touch ? 80 : 70;
    FIGHTER_ROSTER.forEach((f, i) => {
      const x = W / 2 + (i - (FIGHTER_ROSTER.length - 1) / 2) * (tile + 8), y = 440, on = f.id === this.myPick();
      const frame = this.add.rectangle(x, y, tile, tile, C.ivory, on ? 0.8 : 0.3).setStrokeStyle(on ? 4 : 1, on ? C.primary : C.ivory)
        .setName(`lobby-pick-${f.id}`).setInteractive({ useHandCursor: true });
      frame.on('pointerdown', () => this.pick(f.id));
      this.content.add(frame);
      const face = ensureFaceTexture(this, f.id);
      if (face) this.content.add(this.add.image(x, y, face).setDisplaySize(tile - 8, tile - 8));
    });
    if (this.setup.kind === 'caidaLibre') {
      this.text(W / 2, 515, `Mapa: ${platformMap(this.map).name} · Vidas: ${this.stocks} · Luchadores: ${Math.max(this.setup.fighters, client.players.length)} (el resto CPU)`, 18, '#7fd4ff');
      if (this.isHost) this.button(W / 2 - 400, 585, 260, 'Cambiar mapa', 'lobby-map', () => { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; this.share(); this.render(); });
    }
    this.button(W / 2 - 130, 655, 240, 'Salir de la sala', 'lobby-leave', () => this.leaveRoom());
    if (this.isHost) this.button(W / 2 + 160, 655, 300, '¡A pelear!', 'lobby-start', () => this.start(), true);
  }
}
