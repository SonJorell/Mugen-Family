// ============================================================
// LobbyScene — «En red»: create or join a room (LAN server or serverless WebRTC P2P on itch.io)
// ============================================================

import Phaser from 'phaser';
import { GAME_CONFIG, ITEM_MODES, ItemMode, normalizeItemMode } from '../config/gameConfig';
import { FIGHTER_PALETTES, FIGHTER_ROSTER, rosterEntry } from '../config/roster';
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
const ITEM_LABELS: Record<ItemMode, string> = { all: 'Todos', completo: 'Solo Completo', none: 'Ninguno' };

/** Extracts a 4-character room code from raw text or an invite URL (`?room=XXXX`). */
function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/[?&]room=([A-Za-z0-9]{4})\b/i);
  if (match) return match[1].toUpperCase();
  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export class LobbyScene extends Phaser.Scene {
  view: View = 'connecting';
  setup: PlaySetup = { kind: 'classic', where: 'lan', humans: 2, fighters: 2 };
  rooms: RoomInfo[] = [];
  typed = '';
  joiningCode = '';
  error = '';
  notice = '';
  /** Fighter chosen by each player (by peer id); the host keeps the truth and shares it. */
  picks: Record<string, string> = {};
  /** Palette id chosen by each player (by peer id). */
  palettes: Record<string, string> = {};
  stageIndex = 0;
  map = 0;
  stocks: number = GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
  itemsMode: ItemMode = 'all';
  private autoJoin = '';
  private client: LanClient | null = null;
  private offs: (() => void)[] = [];
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;
  private refresh?: Phaser.Time.TimerEvent;
  private noticeTimer?: Phaser.Time.TimerEvent;
  private codeInput: HTMLInputElement | null = null;

  constructor() { super({ key: 'LobbyScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; rematch?: boolean; autoJoin?: string }): void {
    this.returnData = { ...(data ?? {}) };
    if (data?.setup) this.setup = { ...data.setup, where: 'lan' };
    this.error = ''; this.notice = ''; this.typed = ''; this.joiningCode = '';
    this.autoJoin = typeof data?.autoJoin === 'string' ? extractRoomCode(data.autoJoin) : '';
    this.view = data?.rematch && LanClient.active?.code ? 'room' : 'connecting';
  }

  create(): void {
    isolateSceneKeyboard(this);
    GameAudio.for(this).play('music-menu');
    drawArcadeBackdrop(this, 0.8);
    this.content = this.add.container(0, 0);
    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => this.onKey(event));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroyCodeInput();
      this.offs.forEach(off => off());
      this.offs = [];
      this.refresh?.remove();
      this.noticeTimer?.remove();
    });
    if (this.view === 'room') {
      const client = LanClient.active!;
      const alive = new Set(client.players.map(p => p.id));
      for (const id of Object.keys(this.picks)) if (!alive.has(id)) { delete this.picks[id]; delete this.palettes[id]; }
      if (!this.picks[client.you]) this.picks[client.you] = FIGHTER_ROSTER[0].id;
      if (!this.palettes[client.you]) this.palettes[client.you] = FIGHTER_PALETTES[0].id;
      this.attach(client);
      if (this.isHost) { client.send({ t: 'end' }); this.share(); }
      this.render();
      return;
    }
    this.render();
    LanClient.connect().then(client => {
      if (!this.sys.isActive()) return;
      this.attach(client);
      if (this.autoJoin.length === 4) {
        const code = this.autoJoin;
        this.autoJoin = '';
        this.view = 'join';
        this.typed = code;
        this.join(code);
        return;
      }
      this.view = 'menu';
      this.askRooms();
      this.render();
    }).catch(() => { if (this.sys.isActive()) { this.view = 'offline'; this.render(); } });
  }

  private get isHost(): boolean { return this.client?.role === 'host'; }
  private get isP2p(): boolean { return this.client?.mode === 'p2p'; }
  private get touch(): boolean { return this.game.device.input.touch || navigator.maxTouchPoints > 0; }

  private attach(client: LanClient): void {
    this.client = client;
    const on = (type: string, handler: (m: LanMessage) => void) => this.offs.push(client.on(type, m => { if (this.sys.isActive()) handler(m); }));
    on('rooms', m => { this.rooms = m.rooms as RoomInfo[]; this.render(); });
    on('created', m => {
      this.joiningCode = '';
      client.code = String(m.code); client.role = 'host';
      this.picks = { [client.you]: FIGHTER_ROSTER[0].id };
      this.palettes = { [client.you]: FIGHTER_PALETTES[0].id };
      this.view = 'room'; this.render();
    });
    on('joined', m => {
      this.joiningCode = '';
      client.code = String(m.code); client.role = 'guest';
      this.setup = { ...this.setup, kind: m.kind === 'caidaLibre' ? 'caidaLibre' : 'classic' };
      this.view = 'room'; this.render();
    });
    on('error', m => { this.joiningCode = ''; this.error = String(m.reason ?? 'Error'); this.render(); });
    on('peer-joined', m => {
      const idx = Object.keys(this.picks).length;
      this.picks[String(m.id)] = FIGHTER_ROSTER[idx % FIGHTER_ROSTER.length].id;
      this.palettes[String(m.id)] = FIGHTER_PALETTES[idx % FIGHTER_PALETTES.length].id;
      this.share(); this.render();
    });
    on('peer-left', m => { delete this.picks[String(m.id)]; delete this.palettes[String(m.id)]; this.share(); this.render(); });
    on('players', () => this.render());
    on('host-left', () => {
      this.joiningCode = '';
      this.error = 'El anfitrión cerró la sala.'; client.code = ''; client.role = null;
      this.view = 'menu'; this.askRooms(); this.render();
    });
    on('closed', () => { this.joiningCode = ''; this.view = 'offline'; this.render(); });
    on('relay', m => {
      const data = m.data as {
        type?: string; characterId?: string; paletteId?: string;
        picks?: Record<string, string>; palettes?: Record<string, string>;
        stageIndex?: number; map?: number; stocks?: number; itemsMode?: string;
      } | undefined;
      if (!data) return;
      if (this.isHost && data.type === 'pick' && data.characterId) {
        this.picks[String(m.from)] = rosterEntry(data.characterId).id;
        if (data.paletteId && FIGHTER_PALETTES.some(p => p.id === data.paletteId)) this.palettes[String(m.from)] = data.paletteId;
        this.share(); this.render();
      }
      if (this.isHost && data.type === 'palette' && data.paletteId) {
        if (FIGHTER_PALETTES.some(p => p.id === data.paletteId)) {
          this.palettes[String(m.from)] = data.paletteId;
          this.share(); this.render();
        }
      }
      if (!this.isHost && data.type === 'lobby') {
        this.picks = data.picks ?? {};
        this.palettes = data.palettes ?? {};
        if (typeof data.stageIndex === 'number') this.stageIndex = data.stageIndex % GAME_CONFIG.STAGES.length;
        this.map = data.map ?? 0;
        this.stocks = data.stocks ?? this.stocks;
        if (data.itemsMode) this.itemsMode = normalizeItemMode(data.itemsMode);
        this.render();
      }
    });
    on('start', m => { if (!this.isHost) this.scene.start('NetViewScene', m.data as object); });
    if (this.view === 'room' && this.isHost) this.share();
    if (this.view === 'room' && !this.isHost) client.relay({ type: 'pick', characterId: this.myPick(), paletteId: this.myPalette() });
  }

  private askRooms(): void {
    if (this.isP2p) { this.rooms = []; return; }
    this.client?.send({ t: 'list' });
    this.refresh?.remove();
    this.refresh = this.time.addEvent({ delay: 2000, loop: true, callback: () => { if (this.view === 'menu' || this.view === 'join') this.client?.send({ t: 'list' }); } });
  }

  /** Host: everyone's picks, palettes and the match settings, to all guests. */
  private share(): void {
    if (this.isHost) {
      this.client?.relay({
        type: 'lobby', picks: this.picks, palettes: this.palettes,
        stageIndex: this.stageIndex, map: this.map, stocks: this.stocks, itemsMode: this.itemsMode,
      });
    }
  }

  private myPick(): string { return this.picks[this.client?.you ?? ''] ?? FIGHTER_ROSTER[0].id; }
  private myPalette(): string { return this.palettes[this.client?.you ?? ''] ?? FIGHTER_PALETTES[0].id; }

  private pick(characterId: string): void {
    if (!this.client) return;
    this.picks[this.client.you] = characterId;
    if (this.isHost) this.share(); else this.client.relay({ type: 'pick', characterId, paletteId: this.myPalette() });
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private cyclePalette(): void {
    if (!this.client) return;
    const ids = FIGHTER_PALETTES.map(p => p.id);
    const next = ids[(ids.indexOf(this.myPalette() as typeof ids[number]) + 1) % ids.length];
    this.palettes[this.client.you] = next;
    if (this.isHost) this.share(); else this.client.relay({ type: 'palette', paletteId: next });
    playUiSound(this, 'menu-move', 0.4);
    this.render();
  }

  private flashNotice(text: string): void {
    this.notice = text;
    this.noticeTimer?.remove();
    this.noticeTimer = this.time.delayedCall(2600, () => {
      this.notice = '';
      if (this.sys.isActive()) this.render();
    });
    this.render();
  }

  /** Builds a direct invite link for this room (`?room=XXXX`). */
  inviteUrl(): string {
    const code = this.client?.code ?? '';
    return `${window.location.origin}${window.location.pathname}?room=${code}`;
  }

  private copyInvite(): void {
    const code = this.client?.code;
    if (!code) return;
    const url = this.inviteUrl();
    const done = () => { playUiSound(this, 'menu-move', 0.5); this.flashNotice(`¡Enlace copiado! (${code})`); };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(() => this.fallbackCopy(url, done));
    } else {
      this.fallbackCopy(url, done);
    }
  }

  private fallbackCopy(text: string, onDone: () => void): void {
    try {
      const el = document.createElement('textarea');
      el.value = text; el.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(el); el.select(); document.execCommand('copy'); el.remove();
      onDone();
    } catch {
      this.flashNotice(`Código de sala: ${this.client?.code ?? ''}`);
    }
  }

  private pasteCode(): void {
    if (!navigator.clipboard?.readText) {
      this.codeInput?.focus();
      this.flashNotice('Pega el código dentro del recuadro.');
      return;
    }
    navigator.clipboard.readText().then(text => {
      const code = extractRoomCode(text);
      if (!code) { this.error = 'No se encontró un código de 4 letras en el portapapeles.'; this.render(); return; }
      this.error = '';
      this.typed = code;
      if (this.codeInput) this.codeInput.value = code;
      this.render();
      if (code.length === 4) this.join(code);
    }).catch(() => {
      this.codeInput?.focus();
      this.flashNotice('Toca el recuadro para pegar el código.');
    });
  }

  createRoom(): void {
    this.error = '';
    this.joiningCode = '';
    const max = this.setup.kind === 'classic' ? 2 : GAME_CONFIG.PLATFORM.MAX_FIGHTERS;
    this.client?.send({ t: 'create', kind: this.setup.kind, max, name: 'J1' });
  }

  join(code: string): void {
    const clean = extractRoomCode(code);
    if (!/^[A-Z0-9]{4}$/.test(clean)) { this.error = 'Escribe las 4 letras o números de la sala.'; this.render(); return; }
    this.error = '';
    this.joiningCode = clean;
    this.client?.send({ t: 'join', code: clean, name: `J${(this.rooms.find(r => r.code === clean)?.players ?? 1) + 1}` });
    this.render();
  }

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
      const p1Char = this.myPick(), p2Char = this.picks[guests[0].id] ?? FIGHTER_ROSTER[1].id;
      const p1Pal = this.myPalette();
      let p2Pal = this.palettes[guests[0].id] ?? 'original';
      if (p2Char === p1Char && p2Pal === p1Pal) p2Pal = p1Pal === 'original' ? 'amethyst' : 'original';
      match = {
        mode: 'versus', stageIndex: this.stageIndex,
        playerChoice: { characterId: p1Char, paletteId: p1Pal },
        opponentChoice: { characterId: p2Char, paletteId: p2Pal },
      };
    } else {
      scene = 'CaidaLibreScene';
      const total = Math.max(this.setup.fighters, 1 + guests.length);
      const used = new Set([this.myPick(), ...guests.map(g => this.picks[g.id])]);
      const cpu = FIGHTER_ROSTER.map(f => f.id).filter(id => !used.has(id));
      const slots: SlotSetup[] = [
        { characterId: this.myPick(), paletteId: this.myPalette(), control: 'p1' },
        ...guests.map(g => ({ characterId: this.picks[g.id] ?? 'tilin', paletteId: this.palettes[g.id] ?? 'original', control: 'remote' as const, peer: g.id })),
      ];
      while (slots.length < total) slots.push({ characterId: cpu[(slots.length - 1) % Math.max(1, cpu.length)] ?? 'tilin', control: 'cpu' });
      const seen = new Map<string, Set<string>>();
      slots.forEach(s => {
        const taken = seen.get(s.characterId) ?? new Set<string>();
        seen.set(s.characterId, taken);
        const preferred = s.paletteId && !taken.has(s.paletteId) ? s.paletteId : FIGHTER_PALETTES.find(p => !taken.has(p.id))?.id ?? 'original';
        s.paletteId = preferred;
        taken.add(preferred);
      });
      match = {
        mode: 'cpu',
        rules: { kind: 'caidaLibre', stocks: this.stocks, timeLimit: null, fighters: total, map: this.map, ...(this.itemsMode !== 'all' ? { items: this.itemsMode } : {}) },
        slots,
        playerChoice: { characterId: this.myPick(), paletteId: slots[0].paletteId },
        opponentChoice: { characterId: slots[1].characterId, paletteId: slots[1].paletteId },
      };
    }
    const net = { role: 'host', seats, setup: this.setup };
    client.send({ t: 'start', data: { kind: this.setup.kind, scene, match, seats, setup: this.setup } });
    this.scene.start(scene, { ...match, net });
  }

  private leaveRoom(): void { this.joiningCode = ''; this.notice = ''; this.client?.leave(); this.picks = {}; this.palettes = {}; this.view = 'menu'; this.askRooms(); this.render(); }

  private back(): void {
    if (this.view === 'room') { this.leaveRoom(); return; }
    if (this.view === 'join') { this.joiningCode = ''; this.view = 'menu'; this.render(); return; }
    this.client?.close();
    this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: this.setup.kind });
  }

  /** Native text field in «join» view so phones open the virtual keyboard to enter the 4-char code or paste a link. */
  private syncCodeInput(show: boolean): void {
    if (!show) { this.destroyCodeInput(); return; }
    if (!this.codeInput) {
      const host = document.getElementById('game-container') ?? document.body;
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 64;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.placeholder = 'ABCD';
      input.setAttribute('aria-label', 'Código de sala de 4 letras');
      input.style.cssText = [
        'position:absolute', 'top:38%', 'left:50%', 'transform:translate(-50%,-50%)', 'z-index:20',
        'width:min(240px,46vw)', 'padding:10px 16px', 'font:700 28px/1.2 monospace', 'letter-spacing:8px',
        'text-align:center', 'text-transform:uppercase', 'color:#fff7ec', 'background:rgba(18,17,20,0.92)',
        'border:3px solid #ff6a1f', 'border-radius:10px', 'outline:none',
      ].join(';');
      input.addEventListener('input', () => {
        const clean = extractRoomCode(input.value);
        if (input.value !== clean) input.value = clean;
        this.typed = clean;
        this.render();
      });
      input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter' && this.typed.length === 4) this.join(this.typed);
        else if (e.key === 'Escape') this.back();
      });
      host.appendChild(input);
      this.codeInput = input;
      if (this.touch) input.focus();
    }
    if (this.codeInput.value !== this.typed) this.codeInput.value = this.typed;
    this.codeInput.disabled = !!this.joiningCode;
  }

  private destroyCodeInput(): void {
    if (!this.codeInput) return;
    this.codeInput.remove();
    this.codeInput = null;
  }

  private onKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    if (document.activeElement === this.codeInput) return;
    if (event.key === 'Escape') { this.back(); return; }
    if (this.view === 'join') {
      if (this.joiningCode) return;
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
      else if (event.key === 'p' || event.key === 'P') this.cyclePalette();
      else if (event.key === 'Enter') this.start();
      else if ((event.key === 'b' || event.key === 'B') && this.isHost) {
        if (this.setup.kind === 'caidaLibre') this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length;
        else this.stageIndex = (this.stageIndex + 1) % GAME_CONFIG.STAGES.length;
        this.share(); this.render();
      } else if ((event.key === 'g' || event.key === 'G') && this.isHost && this.setup.kind === 'caidaLibre') {
        this.itemsMode = ITEM_MODES[(ITEM_MODES.indexOf(this.itemsMode) + 1) % ITEM_MODES.length];
        this.share(); this.render();
      }
    }
  }

  private button(x: number, y: number, w: number, label: string, name: string, action: () => void, primary = false): void {
    const h = this.touch ? GAME_CONFIG.TOUCH.MIN_TARGET : 56;
    const bg = this.add.rectangle(x, y, w, h, primary ? C.primary : 0x1f6fd6, primary ? 1 : 0.65).setStrokeStyle(2, 0x7fd4ff, 0.85)
      .setName(name).setInteractive({ useHandCursor: true });
    bg.on('pointerdown', action);
    this.content.add([bg, this.add.text(x, y, label, { fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '26px' : '19px', fontStyle: primary ? 'normal' : 'bold', color: '#ffffff' }).setOrigin(0.5)]);
  }

  private text(x: number, y: number, value: string, size = 20, color: string = CSS.ivory, name?: string): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, { fontFamily: FONT_UI, fontSize: `${size}px`, fontStyle: 'bold', color, align: 'center', wordWrap: { width: 1000 } }).setOrigin(0.5);
    if (name) t.setName(name);
    this.content.add(t);
    return t;
  }

  render(): void {
    this.content.removeAll(true);
    this.syncCodeInput(this.view === 'join');
    const W = GAME_CONFIG.WIDTH, mode = this.setup.kind === 'classic' ? 'COMBATE CLÁSICO' : 'CAÍDA LIBRE';
    this.content.add(this.add.text(96, 30, `EN RED · ${mode}`, { fontFamily: FONT_IMPACT, fontSize: '46px', color: '#fff7ec' }));
    const subtitle = this.isP2p
      ? 'Conexión directa P2P (misma Wi-Fi o internet) · Sin servidor que encender.'
      : 'Red local activa · Crea una sala o únete a una en la misma Wi-Fi.';
    this.content.add(this.add.text(100, 92, subtitle, { fontFamily: FONT_UI, fontSize: '18px', color: '#7fd4ff' }));
    if (this.error) this.text(W / 2, 130, this.error, 19, '#ffb02e', 'lobby-error');
    else if (this.notice) this.text(W / 2, 130, this.notice, 19, '#8ef0b0', 'lobby-notice');
    if (this.view === 'connecting') { this.text(W / 2, 330, 'Preparando conexión en red…', 26); return; }
    if (this.view === 'offline') {
      this.text(W / 2, 300, 'Sin conexión para jugar en red.', 28, CSS.ivory, 'lobby-offline');
      this.text(W / 2, 375, 'Conéctate a Wi-Fi / internet para usar salas P2P con código,\no ejecuta «npm run lan» en un PC local para jugar en red sin internet.', 19, '#d3dce2');
      this.button(W / 2, 520, 300, 'Volver', 'lobby-back', () => this.back());
      return;
    }
    if (this.view === 'menu' || this.view === 'join') {
      this.button(W / 2 - 230, 195, 380, 'Crear sala', 'lobby-create', () => this.createRoom(), true);
      this.button(W / 2 + 230, 195, 380, 'Unirse con código', 'lobby-join', () => { this.view = 'join'; this.typed = ''; this.joiningCode = ''; this.render(); this.codeInput?.focus(); });
      if (this.view === 'join') {
        if (this.joiningCode) {
          this.text(W / 2, 350, `Conectando a la sala ${this.joiningCode}…`, 22, '#ffb02e', 'lobby-code');
        } else {
          this.text(W / 2, 345, `Código: ${this.typed.padEnd(4, '_')}   (escribe las 4 letras o pega un enlace)`, 20, '#ffb02e', 'lobby-code');
          this.button(W / 2 - 140, 425, 220, 'Pegar código', 'lobby-paste', () => this.pasteCode());
          if (this.typed.length === 4) this.button(W / 2 + 140, 425, 240, 'Entrar', 'lobby-join-submit', () => this.join(this.typed), true);
        }
      } else if (this.isP2p) {
        this.text(W / 2, 360, 'Crea una sala para obtener un código de 4 letras o un enlace directo\ny compártelo con quienes estén en tu misma Wi-Fi (o en otra casa).', 21, '#d3dce2');
      } else {
        this.text(W / 2, 340, this.rooms.length ? 'Salas abiertas en la red' : 'Todavía no hay salas abiertas', 20, '#7fd4ff');
        this.rooms.slice(0, 4).forEach((room, i) => {
          const label = `${room.code} · ${room.kind === 'caidaLibre' ? 'Caída Libre' : 'Clásico'} · ${room.players}/${room.max}`;
          this.button(W / 2, 400 + i * (this.touch ? 80 : 64), 560, label, `lobby-room-${room.code}`, () => this.join(room.code));
        });
      }
      this.button(170, 660, 220, 'Volver', 'lobby-back', () => this.back());
      return;
    }
    // In a room.
    const client = this.client!;
    this.text(W / 2 - 110, 152, `Sala ${client.code}`, 40, '#ffb02e', 'lobby-room-code');
    this.button(W / 2 + 170, 152, 230, 'Copiar enlace', 'lobby-copy', () => this.copyInvite());
    this.text(W / 2, 198, this.isHost ? 'Comparte el código o el enlace directo. Cuando estén todos, «¡A pelear!».' : 'Esperando a que el anfitrión empiece…', 17, '#d3dce2');
    client.players.forEach((p, i) => {
      const x = W / 2 + (i - (client.players.length - 1) / 2) * 190, y = 290, id = this.picks[p.id] ?? FIGHTER_ROSTER[0].id;
      const pal = FIGHTER_PALETTES.find(pl => pl.id === (this.palettes[p.id] ?? 'original')) ?? FIGHTER_PALETTES[0];
      const color = SLOT_COLORS[i % SLOT_COLORS.length];
      this.content.add(this.add.rectangle(x, y, 174, 150, C.ink, 0.72).setStrokeStyle(p.id === client.you ? 5 : 2, color));
      const face = ensureFaceTexture(this, id);
      if (face) this.content.add(this.add.image(x, y - 20, face).setDisplaySize(86, 86).setTint(pal.tint));
      this.text(x, y + 40, `J${i + 1} · ${rosterEntry(id).name}${p.host ? ' ★' : ''}${p.id === client.you ? ' (tú)' : ''}`, 14);
      this.text(x, y + 60, pal.name, 12, '#7fd4ff');
    });
    // Your fighter: tap a face (or ← →).
    const tile = this.touch ? 76 : 68;
    FIGHTER_ROSTER.forEach((f, i) => {
      const x = W / 2 + (i - (FIGHTER_ROSTER.length - 1) / 2) * (tile + 8), y = 434, on = f.id === this.myPick();
      const frame = this.add.rectangle(x, y, tile, tile, C.ivory, on ? 0.8 : 0.3).setStrokeStyle(on ? 4 : 1, on ? C.primary : C.ivory)
        .setName(`lobby-pick-${f.id}`).setInteractive({ useHandCursor: true });
      frame.on('pointerdown', () => this.pick(f.id));
      this.content.add(frame);
      const face = ensureFaceTexture(this, f.id);
      if (face) this.content.add(this.add.image(x, y, face).setDisplaySize(tile - 8, tile - 8));
    });
    const myPalName = FIGHTER_PALETTES.find(pl => pl.id === this.myPalette())?.name ?? 'Original';
    if (this.setup.kind === 'caidaLibre') {
      this.text(W / 2, 502, `Mapa: ${platformMap(this.map).name} · Objetos: ${ITEM_LABELS[this.itemsMode]} · Vidas: ${this.stocks} · Luchadores: ${Math.max(this.setup.fighters, client.players.length)}`, 17, '#7fd4ff');
      if (this.isHost) {
        this.button(W / 2 - 360, 568, 230, 'Cambiar mapa', 'lobby-map', () => { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; this.share(); this.render(); });
        this.button(W / 2 - 110, 568, 240, `Objetos: ${ITEM_LABELS[this.itemsMode]}`, 'lobby-items', () => {
          this.itemsMode = ITEM_MODES[(ITEM_MODES.indexOf(this.itemsMode) + 1) % ITEM_MODES.length];
          this.share(); this.render();
        });
        this.button(W / 2 + 165, 568, 230, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette());
      } else {
        this.button(W / 2, 568, 250, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette());
      }
    } else {
      const stage = GAME_CONFIG.STAGES[this.stageIndex] ?? GAME_CONFIG.STAGES[0];
      this.text(W / 2, 502, `Escenario: ${stage.name}`, 18, '#7fd4ff');
      if (this.isHost) {
        this.button(W / 2 - 160, 568, 280, 'Cambiar escenario', 'lobby-stage', () => { this.stageIndex = (this.stageIndex + 1) % GAME_CONFIG.STAGES.length; this.share(); this.render(); });
        this.button(W / 2 + 160, 568, 250, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette());
      } else {
        this.button(W / 2, 568, 250, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette());
      }
    }
    this.button(W / 2 - 140, 655, 240, 'Salir de la sala', 'lobby-leave', () => this.leaveRoom());
    if (this.isHost) this.button(W / 2 + 150, 655, 300, '¡A pelear!', 'lobby-start', () => this.start(), true);
  }
}
