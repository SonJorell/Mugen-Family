// ============================================================
// LobbyScene — «En red»: create or join a room (LAN server or serverless WebRTC P2P on itch.io)
// with custom nicknames, in-room mode/stocks/CPU switching, palettes, ready state and invite links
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
import { isPetKind, PET_KINDS, petInfo, PetKind } from '../combat/PetAssists';
import { drawArcadeBackdrop, hardShadow } from '../ui/PanelChrome';
import { ensureFaceTexture } from '../ui/selection/fighterFaces';
import { SLOT_COLORS } from '../ui/PlatformArena';
import { FONT_IMPACT, FONT_UI } from '../ui/fonts';
import { C, CSS } from '../ui/theme';

type View = 'connecting' | 'offline' | 'menu' | 'join' | 'room';
interface RoomInfo { code: string; kind: string; players: number; max: number; host: string }
const ITEM_LABELS: Record<ItemMode, string> = { all: 'Todos', completo: 'Solo Completo', none: 'Ninguno' };
const NICK_KEY = 'fighter-nick';

function loadNickname(): string {
  try { return (localStorage.getItem(NICK_KEY) ?? '').trim().slice(0, 12); } catch { return ''; }
}
function saveNickname(nick: string): string {
  const clean = nick.trim().replace(/\s+/g, ' ').slice(0, 12);
  try { if (clean) localStorage.setItem(NICK_KEY, clean); else localStorage.removeItem(NICK_KEY); } catch { /* optional */ }
  return clean;
}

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
  nickname = '';
  /** Fighter chosen by each player (by peer id); the host keeps the truth and shares it. */
  picks: Record<string, string> = {};
  /** Palette id chosen by each player (by peer id). */
  palettes: Record<string, string> = {};
  /** Refuerzo assist pet chosen by each player in Classic rooms (by peer id). */
  assists: Record<string, PetKind> = {};
  /** Optional custom nickname per player (by peer id). */
  names: Record<string, string> = {};
  /** Ready status per guest (by peer id). */
  ready: Record<string, boolean> = {};
  stageIndex = 0;
  map = 0;
  stocks: number = GAME_CONFIG.PLATFORM.STOCKS.DEFAULT;
  itemsMode: ItemMode = 'all';
  teams = false;
  private autoJoin = '';
  private editingNick = false;
  private client: LanClient | null = null;
  private offs: (() => void)[] = [];
  private returnData: Record<string, unknown> = {};
  private content!: Phaser.GameObjects.Container;
  private refresh?: Phaser.Time.TimerEvent;
  private noticeTimer?: Phaser.Time.TimerEvent;
  private codeInput: HTMLInputElement | null = null;
  private nickInput: HTMLInputElement | null = null;

  constructor() { super({ key: 'LobbyScene' }); }

  init(data: Record<string, unknown> & { setup?: PlaySetup; rematch?: boolean; autoJoin?: string }): void {
    this.returnData = { ...(data ?? {}) };
    if (data?.setup) {
      this.setup = { ...data.setup, where: 'lan' };
      if (typeof data.setup.teams === 'boolean') this.teams = data.setup.teams;
    }
    this.error = ''; this.notice = ''; this.typed = ''; this.joiningCode = ''; this.editingNick = false;
    this.nickname = loadNickname();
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
      this.destroyNickInput();
      this.offs.forEach(off => off());
      this.offs = [];
      this.refresh?.remove();
      this.noticeTimer?.remove();
    });
    if (this.view === 'room') {
      const client = LanClient.active!;
      const alive = new Set(client.players.map(p => p.id));
      for (const id of Object.keys(this.picks)) {
        if (!alive.has(id)) { delete this.picks[id]; delete this.palettes[id]; delete this.assists[id]; delete this.names[id]; delete this.ready[id]; }
      }
      for (const id of Object.keys(this.ready)) this.ready[id] = false;
      if (!this.picks[client.you]) this.picks[client.you] = FIGHTER_ROSTER[0].id;
      if (!this.palettes[client.you]) this.palettes[client.you] = FIGHTER_PALETTES[0].id;
      if (!this.assists[client.you]) this.assists[client.you] = 'polar';
      if (this.nickname) this.names[client.you] = this.nickname;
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
      this.assists = { [client.you]: 'polar' };
      this.names = this.nickname ? { [client.you]: this.nickname } : {};
      this.ready = {};
      this.view = 'room'; this.render();
    });
    on('joined', m => {
      this.joiningCode = '';
      client.code = String(m.code); client.role = 'guest';
      this.setup = { ...this.setup, kind: m.kind === 'caidaLibre' ? 'caidaLibre' : 'classic' };
      this.ready = {};
      this.view = 'room';
      if (this.nickname) client.relay({ type: 'nick', name: this.nickname });
      this.render();
    });
    on('error', m => { this.joiningCode = ''; this.error = String(m.reason ?? 'Error'); this.render(); });
    on('peer-joined', m => {
      const id = String(m.id);
      const idx = Object.keys(this.picks).length;
      this.picks[id] = FIGHTER_ROSTER[idx % FIGHTER_ROSTER.length].id;
      this.palettes[id] = FIGHTER_PALETTES[idx % FIGHTER_PALETTES.length].id;
      this.assists[id] = PET_KINDS[idx % PET_KINDS.length];
      const incomingName = typeof m.name === 'string' && !/^J\d+$/.test(m.name) ? m.name.trim().slice(0, 12) : '';
      if (incomingName) this.names[id] = incomingName;
      this.ready[id] = false;
      this.share(); this.render();
    });
    on('peer-left', m => {
      const id = String(m.id);
      delete this.picks[id]; delete this.palettes[id]; delete this.assists[id]; delete this.names[id]; delete this.ready[id];
      this.share(); this.render();
    });
    on('players', () => this.render());
    on('host-left', () => {
      this.joiningCode = '';
      this.error = 'El anfitrión cerró la sala.'; client.code = ''; client.role = null;
      this.view = 'menu'; this.askRooms(); this.render();
    });
    on('closed', () => { this.joiningCode = ''; this.view = 'offline'; this.render(); });
    on('relay', m => {
      const data = m.data as {
        type?: string; characterId?: string; paletteId?: string; assist?: string; name?: string; value?: boolean;
        kind?: string; fighters?: number;
        picks?: Record<string, string>; palettes?: Record<string, string>; assists?: Record<string, PetKind>; names?: Record<string, string>; ready?: Record<string, boolean>;
        stageIndex?: number; map?: number; stocks?: number; itemsMode?: string; teams?: boolean;
      } | undefined;
      if (!data) return;
      const from = String(m.from ?? '');
      if (this.isHost && data.type === 'pick' && data.characterId) {
        this.picks[from] = rosterEntry(data.characterId).id;
        if (data.paletteId && FIGHTER_PALETTES.some(p => p.id === data.paletteId)) this.palettes[from] = data.paletteId;
        if (typeof data.name === 'string' && data.name.trim()) this.names[from] = data.name.trim().slice(0, 12);
        this.share(); this.render();
      }
      if (this.isHost && data.type === 'palette' && data.paletteId) {
        if (FIGHTER_PALETTES.some(p => p.id === data.paletteId)) {
          this.palettes[from] = data.paletteId;
          this.share(); this.render();
        }
      }
      if (this.isHost && data.type === 'assist' && data.assist && isPetKind(data.assist)) {
        this.assists[from] = data.assist;
        this.share(); this.render();
      }
      if (this.isHost && data.type === 'nick' && typeof data.name === 'string') {
        const clean = data.name.trim().slice(0, 12);
        if (clean) this.names[from] = clean; else delete this.names[from];
        this.share(); this.render();
      }
      if (this.isHost && data.type === 'ready' && typeof data.value === 'boolean') {
        this.ready[from] = data.value;
        this.share(); this.render();
      }
      if (!this.isHost && data.type === 'lobby') {
        this.picks = data.picks ?? {};
        this.palettes = data.palettes ?? {};
        this.assists = data.assists ?? {};
        this.names = data.names ?? {};
        this.ready = data.ready ?? {};
        if (data.kind === 'classic' || data.kind === 'caidaLibre') {
          this.setup = { ...this.setup, kind: data.kind, fighters: typeof data.fighters === 'number' ? data.fighters : this.setup.fighters };
        }
        if (typeof data.stageIndex === 'number') this.stageIndex = data.stageIndex % GAME_CONFIG.STAGES.length;
        this.map = data.map ?? 0;
        this.stocks = data.stocks ?? this.stocks;
        if (data.itemsMode) this.itemsMode = normalizeItemMode(data.itemsMode);
        if (typeof data.teams === 'boolean') this.teams = data.teams;
        this.render();
      }
    });
    on('start', m => { if (!this.isHost) this.scene.start('NetViewScene', m.data as object); });
    if (this.view === 'room' && this.isHost) this.share();
    if (this.view === 'room' && !this.isHost) client.relay({ type: 'pick', characterId: this.myPick(), paletteId: this.myPalette(), name: this.nickname });
  }

  private askRooms(): void {
    if (this.isP2p) { this.rooms = []; return; }
    this.client?.send({ t: 'list' });
    this.refresh?.remove();
    this.refresh = this.time.addEvent({ delay: 2000, loop: true, callback: () => { if (this.view === 'menu' || this.view === 'join') this.client?.send({ t: 'list' }); } });
  }

  /** Host: everyone's picks, palettes, nicknames, ready flags and match settings, to all guests. */
  private share(): void {
    if (this.isHost) {
      this.client?.relay({
        type: 'lobby', kind: this.setup.kind, fighters: this.setup.fighters,
        picks: this.picks, palettes: this.palettes, assists: this.assists, names: this.names, ready: this.ready,
        stageIndex: this.stageIndex, map: this.map, stocks: this.stocks, itemsMode: this.itemsMode, teams: this.teams,
      });
    }
  }

  private myPick(): string { return this.picks[this.client?.you ?? ''] ?? FIGHTER_ROSTER[0].id; }
  private myPalette(): string { return this.palettes[this.client?.you ?? ''] ?? FIGHTER_PALETTES[0].id; }
  private myAssist(): PetKind { return this.assists[this.client?.you ?? ''] ?? 'polar'; }
  private myReady(): boolean { return !!this.ready[this.client?.you ?? '']; }

  private pick(characterId: string): void {
    if (!this.client) return;
    this.picks[this.client.you] = characterId;
    if (this.isHost) this.share(); else this.client.relay({ type: 'pick', characterId, paletteId: this.myPalette(), name: this.nickname });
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

  cycleAssist(): void {
    if (!this.client) return;
    const next = PET_KINDS[(PET_KINDS.indexOf(this.myAssist()) + 1) % PET_KINDS.length];
    this.assists[this.client.you] = next;
    if (this.isHost) this.share(); else this.client.relay({ type: 'assist', assist: next });
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  /** Guest toggles ready check; synced cleanly to host and all room peers. */
  toggleReady(): void {
    if (!this.client || this.isHost) return;
    const next = !this.myReady();
    this.ready[this.client.you] = next;
    this.client.relay({ type: 'ready', value: next });
    playUiSound(this, 'menu-move', 0.5);
    this.render();
  }

  /** Host toggles 2-Team mode (Azul vs Rojo) inside an open Caída Libre room. */
  toggleTeams(): void {
    if (!this.isHost || this.setup.kind !== 'caidaLibre') return;
    this.teams = !this.teams;
    this.share();
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  /** Host switches Clásico ↔ Caída Libre inside the same open room (no need to recreate room). */
  toggleMode(): void {
    if (!this.isHost) return;
    if (this.setup.kind === 'classic') {
      const n = Math.max(4, this.client?.players.length ?? 2);
      this.setup = { ...this.setup, kind: 'caidaLibre', fighters: Math.min(GAME_CONFIG.PLATFORM.MAX_FIGHTERS, n) };
    } else {
      if ((this.client?.players.length ?? 1) > 2) {
        this.error = 'Clásico es para 2 personas; salgan los demás para cambiar.';
        this.render();
        return;
      }
      this.setup = { ...this.setup, kind: 'classic', fighters: 2 };
    }
    this.error = '';
    this.share();
    playUiSound(this, 'menu-move', 0.45);
    this.render();
  }

  /** Sets & persists this player's custom nickname (shown on room cards & in-fight HUD). */
  setNickname(value: string): void {
    this.nickname = saveNickname(value);
    if (this.client?.you) {
      if (this.nickname) this.names[this.client.you] = this.nickname;
      else delete this.names[this.client.you];
      if (this.view === 'room') {
        if (this.isHost) this.share();
        else this.client.relay({ type: 'nick', name: this.nickname });
      }
    }
    this.editingNick = false;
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
    // Allow up to MAX_FIGHTERS on the room server/P2P so the host can switch Clásico ↔ Caída Libre in-room.
    const max = this.setup.kind === 'classic' ? 2 : GAME_CONFIG.PLATFORM.MAX_FIGHTERS;
    this.client?.send({ t: 'create', kind: this.setup.kind, max, name: this.nickname || 'J1' });
  }

  join(code: string): void {
    const clean = extractRoomCode(code);
    if (!/^[A-Z0-9]{4}$/.test(clean)) { this.error = 'Escribe las 4 letras o números de la sala.'; this.render(); return; }
    this.error = '';
    this.joiningCode = clean;
    const fallbackName = `J${(this.rooms.find(r => r.code === clean)?.players ?? 1) + 1}`;
    this.client?.send({ t: 'join', code: clean, name: this.nickname || fallbackName });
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
      const p1Name = this.names[client.you] || 'J1';
      const p2Name = this.names[guests[0].id] || 'J2';
      match = {
        mode: 'versus', stageIndex: this.stageIndex,
        netNames: [p1Name, p2Name],
        playerChoice: { characterId: p1Char, paletteId: p1Pal },
        opponentChoice: { characterId: p2Char, paletteId: p2Pal },
        playerAssist: this.myAssist(),
        opponentAssist: this.assists[guests[0].id] ?? (this.myAssist() === 'toffe' ? 'polar' : 'toffe'),
      };
    } else {
      scene = 'CaidaLibreScene';
      const total = Math.max(this.setup.fighters, 1 + guests.length);
      const used = new Set([this.myPick(), ...guests.map(g => this.picks[g.id])]);
      const cpu = FIGHTER_ROSTER.map(f => f.id).filter(id => !used.has(id));
      const slots: SlotSetup[] = [
        { characterId: this.myPick(), paletteId: this.myPalette(), control: 'p1', ...(this.names[client.you] ? { name: this.names[client.you] } : {}) },
        ...guests.map(g => ({
          characterId: this.picks[g.id] ?? 'tilin',
          paletteId: this.palettes[g.id] ?? 'original',
          control: 'remote' as const,
          peer: g.id,
          ...(this.names[g.id] ? { name: this.names[g.id] } : {}),
        })),
      ];
      while (slots.length < total) slots.push({ characterId: cpu[(slots.length - 1) % Math.max(1, cpu.length)] ?? 'tilin', control: 'cpu' });
      const seen = new Map<string, Set<string>>();
      slots.forEach((s, i) => {
        const taken = seen.get(s.characterId) ?? new Set<string>();
        seen.set(s.characterId, taken);
        const preferred = s.paletteId && !taken.has(s.paletteId) ? s.paletteId : FIGHTER_PALETTES.find(p => !taken.has(p.id))?.id ?? 'original';
        s.paletteId = preferred;
        taken.add(preferred);
        if (this.teams) s.team = i % 2 === 0 ? 0 : 1;
      });
      match = {
        mode: 'cpu',
        rules: {
          kind: 'caidaLibre', stocks: this.stocks, timeLimit: null, fighters: total, map: this.map,
          ...(this.itemsMode !== 'all' ? { items: this.itemsMode } : {}),
          ...(this.teams ? { teams: true } : {}),
        },
        slots,
        playerChoice: { characterId: this.myPick(), paletteId: slots[0].paletteId },
        opponentChoice: { characterId: slots[1].characterId, paletteId: slots[1].paletteId },
      };
    }
    const net = { role: 'host', seats, setup: this.setup };
    client.send({ t: 'start', data: { kind: this.setup.kind, scene, match, seats, setup: this.setup } });
    this.scene.start(scene, { ...match, net });
  }

  private leaveRoom(): void { this.joiningCode = ''; this.notice = ''; this.client?.leave(); this.picks = {}; this.palettes = {}; this.assists = {}; this.names = {}; this.ready = {}; this.view = 'menu'; this.askRooms(); this.render(); }

  private back(): void {
    if (this.editingNick) { this.editingNick = false; this.render(); return; }
    if (this.view === 'room') { this.leaveRoom(); return; }
    if (this.view === 'join') { this.joiningCode = ''; this.view = 'menu'; this.render(); return; }
    this.client?.close();
    this.scene.start('ModeSelectScene', { ...this.returnData, lastMode: this.setup.kind });
  }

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

  private syncNickInput(show: boolean): void {
    if (!show) { this.destroyNickInput(); return; }
    if (!this.nickInput) {
      const host = document.getElementById('game-container') ?? document.body;
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 12;
      input.autocomplete = 'off';
      input.placeholder = 'Tu apodo';
      input.value = this.nickname;
      input.setAttribute('aria-label', 'Apodo de jugador');
      input.style.cssText = [
        'position:absolute', 'top:10%', 'right:6%', 'z-index:25',
        'width:min(210px,38vw)', 'padding:8px 12px', 'font:700 18px/1.2 sans-serif',
        'color:#fff7ec', 'background:rgba(18,17,20,0.95)',
        'border:2px solid #7fd4ff', 'border-radius:8px', 'outline:none',
      ].join(';');
      input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter') this.setNickname(input.value);
        else if (e.key === 'Escape') { this.editingNick = false; this.render(); }
      });
      input.addEventListener('blur', () => {
        if (this.editingNick) this.setNickname(input.value);
      });
      host.appendChild(input);
      this.nickInput = input;
      input.focus();
      input.select();
    }
  }

  private destroyNickInput(): void {
    if (!this.nickInput) return;
    this.nickInput.remove();
    this.nickInput = null;
  }

  private onKey(event: KeyboardEvent): void {
    if (event.repeat) return;
    if (document.activeElement === this.codeInput || document.activeElement === this.nickInput) return;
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
      else if ((event.key === 'e' || event.key === 'E') && this.setup.kind === 'classic') this.cycleAssist();
      else if ((event.key === 'r' || event.key === 'R') && !this.isHost) this.toggleReady();
      else if ((event.key === 'm' || event.key === 'M') && this.isHost) this.toggleMode();
      else if (event.key === 'Enter') this.start();
      else if ((event.key === 'b' || event.key === 'B') && this.isHost) {
        if (this.setup.kind === 'caidaLibre') this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length;
        else this.stageIndex = (this.stageIndex + 1) % GAME_CONFIG.STAGES.length;
        this.share(); this.render();
      } else if ((event.key === 'v' || event.key === 'V') && this.isHost && this.setup.kind === 'caidaLibre') {
        const { MIN, MAX } = GAME_CONFIG.PLATFORM.STOCKS;
        this.stocks = this.stocks >= MAX ? MIN : this.stocks + 1;
        this.share(); this.render();
      } else if ((event.key === 'n' || event.key === 'N') && this.isHost && this.setup.kind === 'caidaLibre') {
        const minF = Math.max(2, this.client?.players.length ?? 2);
        const nextF = this.setup.fighters >= GAME_CONFIG.PLATFORM.MAX_FIGHTERS ? minF : this.setup.fighters + 1;
        this.setup = { ...this.setup, fighters: nextF };
        this.share(); this.render();
      } else if (this.isHost && this.setup.kind === 'caidaLibre' && (event.key === 't' || event.key === 'T')) {
        this.toggleTeams();
      } else if ((event.key === 'g' || event.key === 'G') && this.isHost && this.setup.kind === 'caidaLibre') {
        this.itemsMode = ITEM_MODES[(ITEM_MODES.indexOf(this.itemsMode) + 1) % ITEM_MODES.length];
        this.share(); this.render();
      }
    }
  }

  private button(x: number, y: number, w: number, label: string, name: string, action: () => void, primary = false, fill?: number, accent?: number): void {
    const h = this.touch ? Math.min(GAME_CONFIG.TOUCH.MIN_TARGET, 58) : 48;
    const stroke = primary ? C.gold : accent ?? C.ivory;
    hardShadow(this, x, y, w, h, 4).forEach(s => this.content.add(s));
    const bg = this.add.rectangle(x, y, w, h, fill ?? (primary ? C.primary : C.ink), primary || fill !== undefined ? 0.96 : 0.88)
      .setStrokeStyle(primary ? 2.5 : 1.5, stroke, primary ? 1 : 0.72).setName(name).setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setStrokeStyle(2.5, C.gold, 1));
    bg.on('pointerout', () => bg.setStrokeStyle(primary ? 2.5 : 1.5, stroke, primary ? 1 : 0.72));
    bg.on('pointerdown', action);
    this.content.add([bg, this.add.text(x, y, label, {
      fontFamily: primary ? FONT_IMPACT : FONT_UI, fontSize: primary ? '24px' : '16.5px', fontStyle: primary ? 'normal' : 'bold',
      color: primary ? CSS.white : CSS.ivory,
    }).setOrigin(0.5)]);
  }

  private text(x: number, y: number, value: string, size = 20, color: string = CSS.ivory, name?: string): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, value, {
      fontFamily: FONT_UI, fontSize: `${size}px`, fontStyle: 'bold', color, align: 'center', wordWrap: { width: 1000 },
      stroke: CSS.ink, strokeThickness: 3,
    }).setOrigin(0.5);
    if (name) t.setName(name);
    this.content.add(t);
    return t;
  }

  render(): void {
    this.content.removeAll(true);
    this.syncCodeInput(this.view === 'join');
    this.syncNickInput(this.editingNick);
    const W = GAME_CONFIG.WIDTH, mode = this.setup.kind === 'classic' ? 'COMBATE CLÁSICO' : 'CAÍDA LIBRE';
    this.content.add(this.add.text(64, 24, `EN RED · ${mode}`, {
      fontFamily: FONT_IMPACT, fontSize: '46px', color: CSS.ivory, stroke: CSS.ink, strokeThickness: 6,
    }));
    const subtitle = this.isP2p
      ? 'Conexión directa P2P (misma Wi-Fi o internet) · Sin servidor que encender'
      : 'Red local activa · Crea una sala o únete a una en la misma Wi-Fi';
    this.content.add(this.add.text(68, 86, subtitle, { fontFamily: FONT_UI, fontSize: '17px', fontStyle: 'bold', color: CSS.gold }));
    // Nickname pill top-right (tap to set your player name).
    if (!this.editingNick && this.view !== 'connecting' && this.view !== 'offline') {
      this.button(W - 156, 58, 232, `Apodo: ${this.nickname || 'Definir'}`, 'lobby-nick', () => { this.editingNick = true; this.render(); }, false, C.ink, C.tertiary);
    }
    if (this.error) this.text(W / 2, 114, this.error, 17, CSS.gold, 'lobby-error');
    else if (this.notice) this.text(W / 2, 114, this.notice, 17, '#8ef0b0', 'lobby-notice');
    if (this.view === 'connecting') { this.text(W / 2, 330, 'Preparando conexión en red…', 26); return; }
    if (this.view === 'offline') {
      this.text(W / 2, 300, 'Sin conexión para jugar en red.', 28, CSS.ivory, 'lobby-offline');
      this.text(W / 2, 375, 'Conéctate a Wi-Fi / internet para usar salas P2P con código,\no ejecuta «npm run lan» en un PC local para jugar en red sin internet.', 19, '#d8d2cc');
      this.button(W / 2, 520, 300, '‹  Volver', 'lobby-back', () => this.back());
      return;
    }
    if (this.view === 'menu' || this.view === 'join') {
      this.button(W / 2 - 220, 198, 380, 'Crear sala  ▶', 'lobby-create', () => this.createRoom(), true);
      this.button(W / 2 + 220, 198, 380, 'Unirse con código', 'lobby-join', () => { this.view = 'join'; this.typed = ''; this.joiningCode = ''; this.render(); this.codeInput?.focus(); }, false, C.ink, C.tertiary);
      if (this.view === 'join') {
        if (this.joiningCode) {
          this.text(W / 2, 350, `Conectando a la sala ${this.joiningCode}…`, 22, CSS.gold, 'lobby-code');
        } else {
          this.text(W / 2, 345, `Código: ${this.typed.padEnd(4, '_')}   (escribe las 4 letras o pega un enlace)`, 20, CSS.gold, 'lobby-code');
          this.button(W / 2 - 140, 428, 220, 'Pegar código', 'lobby-paste', () => this.pasteCode(), false, C.ink, C.gold);
          if (this.typed.length === 4) this.button(W / 2 + 140, 428, 240, 'Entrar  ▶', 'lobby-join-submit', () => this.join(this.typed), true);
        }
      } else if (this.isP2p) {
        hardShadow(this, W / 2, 382, 820, 130, 5).forEach(s => this.content.add(s));
        this.content.add(this.add.rectangle(W / 2, 382, 820, 130, C.ink, 0.82).setStrokeStyle(1.5, C.gold, 0.45));
        this.content.add(this.add.rectangle(W / 2, 320, 816, 4, C.tertiary, 0.9));
        this.text(W / 2, 382, 'Crea una sala para obtener un código de 4 letras o un enlace directo\ny compártelo con quienes estén en tu misma Wi-Fi (o en otra casa).', 20, '#e8e2dc');
      } else {
        this.text(W / 2, 318, this.rooms.length ? 'SALAS ABIERTAS EN LA RED' : 'Todavía no hay salas abiertas en la red local', 19, CSS.tertiary);
        this.rooms.slice(0, 4).forEach((room, i) => {
          const label = `${room.code}  ·  ${room.kind === 'caidaLibre' ? 'Caída Libre' : 'Clásico'}  ·  ${room.players}/${room.max} jugadores`;
          this.button(W / 2, 382 + i * (this.touch ? 74 : 58), 580, label, `lobby-room-${room.code}`, () => this.join(room.code), false, C.ink, C.tertiary);
        });
      }
      this.button(170, 626, 220, '‹  Volver', 'lobby-back', () => this.back());
      return;
    }
    // In a room.
    const client = this.client!;
    this.text(W / 2 - 140, 152, `SALA ${client.code}`, 36, CSS.gold, 'lobby-room-code');
    this.button(W / 2 + 135, 152, 220, 'Copiar enlace', 'lobby-copy', () => this.copyInvite(), false, C.ink, C.gold);
    if (this.isHost) {
      this.button(W / 2 + 390, 152, 240, `Modo: ${this.setup.kind === 'classic' ? 'Clásico' : 'Caída Libre'}`, 'lobby-mode', () => this.toggleMode(), false, C.ink, C.tertiary);
    }
    this.text(W / 2, 194, this.isHost ? 'Comparte el código o enlace directo. Puedes cambiar de modo aquí mismo.' : 'Elige tu luchador, tu color y pulsa «Listo».', 15.5, '#d8d2cc');
    client.players.forEach((p, i) => {
      const x = W / 2 + (i - (client.players.length - 1) / 2) * 194, y = 286, id = this.picks[p.id] ?? FIGHTER_ROSTER[0].id;
      const pal = FIGHTER_PALETTES.find(pl => pl.id === (this.palettes[p.id] ?? 'original')) ?? FIGHTER_PALETTES[0];
      const teamColor = this.setup.kind === 'caidaLibre' && this.teams ? (i % 2 === 0 ? 0x38b6ff : 0xff4d4d) : undefined;
      const color = teamColor ?? SLOT_COLORS[i % SLOT_COLORS.length];
      const isReady = !p.host && !!this.ready[p.id];
      hardShadow(this, x, y, 178, 152, 4).forEach(s => this.content.add(s));
      this.content.add(this.add.rectangle(x, y, 178, 152, C.ink, 0.88).setStrokeStyle(p.id === client.you ? 3.5 : 2, isReady ? 0x6ef293 : p.id === client.you ? C.gold : color));
      this.content.add(this.add.rectangle(x, y - 73, 174, 5, isReady ? 0x6ef293 : color, 1));
      const face = ensureFaceTexture(this, id);
      if (face) this.content.add(this.add.image(x, y - 20, face).setDisplaySize(84, 84).setTint(pal.tint));
      const who = this.names[p.id] || `J${i + 1}`;
      const teamSuffix = teamColor !== undefined ? (i % 2 === 0 ? ' · Azul' : ' · Rojo') : '';
      this.text(x, y + 36, `${who} · ${rosterEntry(id).name}${p.host ? ' ★' : ''}`, 14);
      this.text(x, y + 57, isReady ? `${pal.name}${teamSuffix} · ✓ Listo` : `${pal.name}${teamSuffix}${p.id === client.you ? ' · tú' : ''}`, 12, isReady ? '#8ef0b0' : teamColor !== undefined ? (i % 2 === 0 ? '#7fd4ff' : '#ff8a8a') : CSS.tertiary);
    });
    // Your fighter: tap a face (or ← →).
    const tile = this.touch ? 74 : 66;
    FIGHTER_ROSTER.forEach((f, i) => {
      const x = W / 2 + (i - (FIGHTER_ROSTER.length - 1) / 2) * (tile + 8), y = 418, on = f.id === this.myPick();
      const frame = this.add.rectangle(x, y, tile, tile, C.ink, on ? 0.95 : 0.72).setStrokeStyle(on ? 3.5 : 1.5, on ? C.gold : C.ivory, on ? 1 : 0.55)
        .setName(`lobby-pick-${f.id}`).setInteractive({ useHandCursor: true });
      frame.on('pointerdown', () => this.pick(f.id));
      this.content.add(frame);
      const face = ensureFaceTexture(this, f.id);
      if (face) this.content.add(this.add.image(x, y, face).setDisplaySize(tile - 8, tile - 8));
    });
    const myPalName = FIGHTER_PALETTES.find(pl => pl.id === this.myPalette())?.name ?? 'Original';
    if (this.setup.kind === 'caidaLibre') {
      const totalF = Math.max(this.setup.fighters, client.players.length);
      const teamLabel = this.teams ? '2 Equipos (Azul vs Rojo)' : 'Todos vs Todos';
      this.text(W / 2, 480, `Mapa: ${platformMap(this.map).name}  ·  ${teamLabel}  ·  Objetos: ${ITEM_LABELS[this.itemsMode]}  ·  Vidas: ${this.stocks}  ·  Luchadores: ${totalF}`, 15.5, CSS.tertiary);
      if (this.isHost) {
        this.button(W / 2 - 495, 540, 186, 'Cambiar mapa', 'lobby-map', () => { this.map = (this.map + 1) % GAME_CONFIG.PLATFORM.MAPS.length; this.share(); this.render(); }, false, C.ink, C.tertiary);
        this.button(W / 2 - 297, 540, 186, this.teams ? 'Equipos: Azul/Rojo' : 'Modo: Todos', 'lobby-teams', () => this.toggleTeams(), false, this.teams ? 0x1e3c58 : C.ink, this.teams ? 0x38b6ff : C.tertiary);
        this.button(W / 2 - 99, 540, 186, `Objetos: ${ITEM_LABELS[this.itemsMode]}`, 'lobby-items', () => {
          this.itemsMode = ITEM_MODES[(ITEM_MODES.indexOf(this.itemsMode) + 1) % ITEM_MODES.length];
          this.share(); this.render();
        });
        this.button(W / 2 + 99, 540, 186, `Vidas: ${this.stocks}`, 'lobby-stocks', () => {
          const { MIN, MAX } = GAME_CONFIG.PLATFORM.STOCKS;
          this.stocks = this.stocks >= MAX ? MIN : this.stocks + 1;
          this.share(); this.render();
        });
        this.button(W / 2 + 297, 540, 186, `Luchadores: ${totalF}`, 'lobby-fighters', () => {
          const minF = Math.max(2, client.players.length);
          const nextF = totalF >= GAME_CONFIG.PLATFORM.MAX_FIGHTERS ? minF : totalF + 1;
          this.setup = { ...this.setup, fighters: nextF };
          this.share(); this.render();
        });
        this.button(W / 2 + 495, 540, 186, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette(), false, C.ink, C.gold);
      } else {
        this.button(W / 2 - 140, 540, 230, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette(), false, C.ink, C.gold);
        this.button(W / 2 + 140, 540, 230, this.myReady() ? '✓ ¡Listo!' : 'Marcar Listo', 'lobby-ready', () => this.toggleReady(), false, this.myReady() ? 0x24854c : C.ink, this.myReady() ? 0x8ef0b0 : C.tertiary);
      }
    } else {
      const stage = GAME_CONFIG.STAGES[this.stageIndex] ?? GAME_CONFIG.STAGES[0];
      const myPetName = petInfo(this.myAssist()).name;
      this.text(W / 2, 480, `Escenario: ${stage.name}  ·  Tu refuerzo: ${myPetName}`, 18, CSS.tertiary);
      if (this.isHost) {
        this.button(W / 2 - 280, 540, 260, 'Cambiar escenario', 'lobby-stage', () => { this.stageIndex = (this.stageIndex + 1) % GAME_CONFIG.STAGES.length; this.share(); this.render(); }, false, C.ink, C.tertiary);
        this.button(W / 2, 540, 240, `Refuerzo: ${myPetName}`, 'lobby-assist', () => this.cycleAssist(), false, C.ink, C.tertiary);
        this.button(W / 2 + 270, 540, 230, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette(), false, C.ink, C.gold);
      } else {
        this.button(W / 2 - 260, 540, 220, `Refuerzo: ${myPetName}`, 'lobby-assist', () => this.cycleAssist(), false, C.ink, C.tertiary);
        this.button(W / 2, 540, 210, `Color: ${myPalName}`, 'lobby-palette', () => this.cyclePalette(), false, C.ink, C.gold);
        this.button(W / 2 + 250, 540, 220, this.myReady() ? '✓ ¡Listo!' : 'Marcar Listo', 'lobby-ready', () => this.toggleReady(), false, this.myReady() ? 0x24854c : C.ink, this.myReady() ? 0x8ef0b0 : C.tertiary);
      }
    }
    this.button(W / 2 - 150, 628, 240, 'Salir de la sala', 'lobby-leave', () => this.leaveRoom());
    if (this.isHost) this.button(W / 2 + 150, 628, 300, '¡A PELEAR!  ▶', 'lobby-start', () => this.start(), true);
  }
}
