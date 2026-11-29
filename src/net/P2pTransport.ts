// ============================================================
// P2pTransport — Serverless WebRTC P2P room transport via Trystero (Nostr signaling)
// ============================================================
//
// Lets players on itch.io / GitHub Pages (static HTTPS, no Node server running) create and join
// 4-letter rooms directly from the browser. Nostr relays only pair the peers for ~1 s; once
// connected, WebRTC automatically picks local LAN candidates on the same Wi-Fi (or STUN online)
// so inputs and snapshots travel straight peer-to-peer with no server cost or maintenance.

import type { Room } from 'trystero';
import type { LanMessage, LanPlayer } from './LanClient';

const APP_ID = 'fighter-family-arica-v1';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const JOIN_TIMEOUT_MS = 12000;
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

type WireAction = {
  send: (data: LanMessage, options?: { target?: string | string[] | null }) => Promise<void>;
  onMessage: (handler: (data: LanMessage, context: { peerId: string }) => unknown) => () => void;
};

type TrysteroModule = typeof import('trystero');

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => LETTERS[b % LETTERS.length]).join('');
}

/**
 * Mirrors the exact message protocol of `scripts/lan-server.mjs` over WebRTC DataChannels, so
 * LobbyScene, NetHost and NetViewScene work identically on LAN and on itch.io.
 */
export class P2pTransport {
  private trystero: TrysteroModule | null = null;
  private room: Room | null = null;
  private ctrl: WireAction | null = null;
  private game: WireAction | null = null;
  private selfId = '';
  private role: 'host' | 'guest' | null = null;
  private code = '';
  private kind: 'classic' | 'caidaLibre' = 'classic';
  private max = 2;
  private started = false;
  private hostName = 'J1';
  private hostId = '';
  private guests = new Map<string, string>();
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private joinPendingName = 'Invitado';
  private closed = false;

  constructor(private readonly emit: (message: LanMessage) => void) {}

  get open(): boolean { return !this.closed; }

  async init(): Promise<string> {
    this.trystero = await import('trystero');
    // Generate a session id until a room gives us Trystero's peerId.
    this.selfId = `p2p-${randomCode().toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
    return this.selfId;
  }

  send(message: LanMessage): void {
    if (this.closed) return;
    switch (message.t) {
      case 'list':
        // Serverless P2P has no global room directory: players join with the 4-letter code.
        this.emit({ t: 'rooms', rooms: [] });
        break;
      case 'create':
        void this.createRoom(message);
        break;
      case 'join':
        void this.joinRoomByCode(String(message.code ?? '').trim().toUpperCase(), String(message.name ?? 'Invitado').slice(0, 16));
        break;
      case 'start':
        if (this.role === 'host' && this.room) {
          this.started = true;
          this.sendCtrl({ t: 'start', from: this.selfId, data: message.data });
        }
        break;
      case 'end':
        if (this.role === 'host' && this.room) {
          this.started = false;
          this.sendCtrl({ t: 'end', from: this.selfId });
        }
        break;
      case 'relay':
        this.sendRelay(message.data, typeof message.to === 'string' ? message.to : undefined);
        break;
      case 'leave':
        this.leaveRoom();
        break;
      default:
        break;
    }
  }

  close(): void {
    if (this.closed) return;
    this.leaveRoom();
    this.closed = true;
    this.emit({ t: 'closed' });
  }

  private players(): LanPlayer[] {
    return [
      { id: this.selfId, name: this.hostName, host: true },
      ...[...this.guests.entries()].map(([id, name]) => ({ id, name, host: false })),
    ];
  }

  private sendCtrl(msg: LanMessage, target?: string): void {
    if (!this.ctrl) return;
    void this.ctrl.send(msg, target ? { target } : undefined).catch(() => undefined);
  }

  private sendRelay(data: unknown, to?: string): void {
    if (!this.game) return;
    const payload: LanMessage = { t: 'relay', from: this.selfId, data };
    if (this.role === 'host') {
      const target = to ?? [...this.guests.keys()];
      if (Array.isArray(target) && target.length === 0) return;
      void this.game.send(payload, { target }).catch(() => undefined);
    } else if (this.role === 'guest' && this.hostId) {
      void this.game.send(payload, { target: this.hostId }).catch(() => undefined);
    }
  }

  private async openTrysteroRoom(code: string): Promise<Room> {
    if (!this.trystero) this.trystero = await import('trystero');
    const room = this.trystero.joinRoom({
      appId: APP_ID,
      identity: 'none',
      relayConfig: { redundancy: 5, warnOnRelayFailure: false },
      rtcConfig: { iceServers: ICE_SERVERS },
    }, `ff-${code}`);
    const self = await room.getSelf();
    this.selfId = self.peerId;
    this.room = room;
    this.ctrl = room.makeAction('ctrl') as unknown as WireAction;
    this.game = room.makeAction('game') as unknown as WireAction;
    return room;
  }

  private async createRoom(message: LanMessage): Promise<void> {
    this.leaveRoom();
    const code = randomCode();
    this.role = 'host';
    this.code = code;
    this.kind = message.kind === 'caidaLibre' ? 'caidaLibre' : 'classic';
    this.max = Math.max(2, Math.min(6, Number(message.max) || 2));
    this.started = false;
    this.hostName = String(message.name ?? 'J1').slice(0, 16);
    this.guests.clear();

    try {
      const room = await this.openTrysteroRoom(code);
      if (this.closed || this.code !== code) { void room.leave(); return; }

      this.ctrl!.onMessage((msg, { peerId }) => this.onHostCtrl(peerId, msg));
      this.game!.onMessage((msg, { peerId }) => {
        if (this.guests.has(peerId) && msg.t === 'relay') this.emit({ t: 'relay', from: peerId, data: msg.data });
      });
      room.onPeerLeave(({ peerId }) => this.removeGuest(peerId));

      this.emit({ t: 'hello', you: this.selfId });
      this.emit({ t: 'created', code, you: this.selfId, players: this.players() });
    } catch {
      this.leaveRoom();
      this.emit({ t: 'error', reason: 'No se pudo abrir la sala P2P. Revisa tu conexión.' });
    }
  }

  private onHostCtrl(peerId: string, msg: LanMessage): void {
    if (this.role !== 'host') return;
    if (msg.t === 'bye') { this.removeGuest(peerId); return; }
    if (msg.t !== 'join-req') return;
    if (this.guests.has(peerId)) {
      this.sendCtrl({ t: 'joined', code: this.code, kind: this.kind, you: peerId, host: this.selfId, players: this.players() }, peerId);
      return;
    }
    if (this.started) { this.sendCtrl({ t: 'error', reason: 'La pelea de esa sala ya empezó.' }, peerId); return; }
    if (1 + this.guests.size >= this.max) { this.sendCtrl({ t: 'error', reason: 'La sala está llena.' }, peerId); return; }
    const name = String(msg.name ?? `J${this.guests.size + 2}`).slice(0, 16);
    this.guests.set(peerId, name);
    const list = this.players();
    this.sendCtrl({ t: 'joined', code: this.code, kind: this.kind, you: peerId, host: this.selfId, players: list }, peerId);
    this.emit({ t: 'peer-joined', id: peerId, name, players: list });
    for (const other of this.guests.keys()) if (other !== peerId) this.sendCtrl({ t: 'players', players: list }, other);
  }

  private removeGuest(peerId: string): void {
    if (this.role !== 'host' || !this.guests.has(peerId)) return;
    this.guests.delete(peerId);
    const list = this.players();
    this.emit({ t: 'peer-left', id: peerId, players: list });
    for (const other of this.guests.keys()) this.sendCtrl({ t: 'players', players: list }, other);
  }

  private async joinRoomByCode(code: string, name: string): Promise<void> {
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      this.emit({ t: 'error', reason: 'Escribe un código de 4 letras o números.' });
      return;
    }
    this.leaveRoom();
    this.role = 'guest';
    this.code = code;
    this.hostId = '';
    this.joinPendingName = name;

    try {
      const room = await this.openTrysteroRoom(code);
      if (this.closed || this.code !== code) { void room.leave(); return; }

      const askJoin = (peerId: string) => {
        if (!this.hostId && this.role === 'guest') {
          this.sendCtrl({ t: 'join-req', name: this.joinPendingName }, peerId);
          setTimeout(() => {
            if (!this.hostId && this.role === 'guest' && this.code === code) {
              this.sendCtrl({ t: 'join-req', name: this.joinPendingName }, peerId);
            }
          }, 1500);
        }
      };

      this.ctrl!.onMessage((msg, { peerId }) => this.onGuestCtrl(peerId, msg));
      this.game!.onMessage((msg, { peerId }) => {
        if (peerId === this.hostId && msg.t === 'relay') this.emit({ t: 'relay', from: peerId, data: msg.data });
      });
      room.onPeerJoin(({ peerId }) => askJoin(peerId));
      room.onPeerLeave(({ peerId }) => {
        if (peerId === this.hostId) {
          this.leaveRoom();
          this.emit({ t: 'host-left' });
        }
      });

      // Ask any peer that may already have paired during setup.
      for (const peerId of Object.keys(room.getPeers())) askJoin(peerId);

      this.joinTimer = setTimeout(() => {
        if (!this.hostId && this.role === 'guest' && this.code === code) {
          this.leaveRoom();
          this.emit({ t: 'error', reason: `No se encontró la sala ${code}. Revisa el código.` });
        }
      }, JOIN_TIMEOUT_MS);
    } catch {
      this.leaveRoom();
      this.emit({ t: 'error', reason: 'No se pudo conectar por WebRTC. Revisa tu conexión.' });
    }
  }

  private onGuestCtrl(peerId: string, msg: LanMessage): void {
    if (this.role !== 'guest') return;
    if (msg.t === 'joined' && !this.hostId) {
      if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
      this.hostId = String(msg.host ?? peerId);
      this.emit({ t: 'hello', you: this.selfId });
      this.emit({ t: 'joined', code: String(msg.code ?? this.code), kind: msg.kind, you: this.selfId, players: msg.players });
      return;
    }
    if (msg.t === 'error' && !this.hostId) {
      if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
      this.leaveRoom();
      this.emit(msg);
      return;
    }
    if (peerId !== this.hostId) return;
    if (msg.t === 'host-left') { this.leaveRoom(); this.emit({ t: 'host-left' }); return; }
    if (msg.t === 'players' || msg.t === 'start' || msg.t === 'end') this.emit(msg);
  }

  private leaveRoom(): void {
    if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
    if (this.room) {
      if (this.role === 'host') this.sendCtrl({ t: 'host-left' });
      else if (this.role === 'guest' && this.hostId) this.sendCtrl({ t: 'bye' }, this.hostId);
      const old = this.room;
      this.room = null;
      this.ctrl = null;
      this.game = null;
      // Brief microtask delay lets the bye/host-left packet flush before tearing down DataChannels.
      setTimeout(() => { void old.leave().catch(() => undefined); }, 40);
    }
    this.role = null;
    this.code = '';
    this.hostId = '';
    this.started = false;
    this.guests.clear();
  }
}
