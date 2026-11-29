// ============================================================
// LanClient — Hybrid network connection: local LAN WebSocket (/lan) or serverless WebRTC P2P
// ============================================================

import { P2pTransport } from './P2pTransport';

/** A message from the room server (scripts/lan-server.mjs) or P2pTransport. */
export interface LanMessage { t: string; [key: string]: unknown }
export interface LanPlayer { id: string; name: string; host: boolean }
export type NetTransportMode = 'lan' | 'p2p';

type Handler = (message: LanMessage) => void;

interface Transport {
  readonly open: boolean;
  send(message: LanMessage): void;
  close(): void;
}

/** Static hosting domains that never expose a local /lan WebSocket server (itch.io, GitHub Pages). */
const STATIC_HOST = /\.(itch\.zone|itch\.io|github\.io|netlify\.app|vercel\.app)$/i;

/**
 * One network session shared by every scene while the game is open (the lobby, the host's fight
 * and the guests' view).
 * - When served by `npm run lan` (or Vite dev with proxy), connects to the local `/lan` WebSocket
 *   for offline Wi-Fi rooms with automatic room discovery.
 * - When hosted on static sites like itch.io or GitHub Pages (no `/lan` server), seamlessly falls
 *   back to serverless WebRTC P2P (`P2pTransport` / Trystero): zero server to turn on, free, and
 *   automatically routes direct device-to-device traffic over the same Wi-Fi once paired.
 */
export class LanClient {
  private static current: LanClient | null = null;
  private readonly handlers = new Map<string, Set<Handler>>();
  you = '';
  code = '';
  role: 'host' | 'guest' | null = null;
  players: LanPlayer[] = [];

  private constructor(private readonly transport: Transport, readonly mode: NetTransportMode) {}

  /** The open connection, if any. */
  static get active(): LanClient | null { return LanClient.current?.open ? LanClient.current : null; }

  /** Address of the local room server: the page's own host, path /lan. */
  static url(): string {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.host}/lan`;
  }

  /** Connects to the local `/lan` server if available, else starts serverless WebRTC P2P. */
  static async connect(timeoutMs = 1500): Promise<LanClient> {
    if (LanClient.active) return LanClient.active;
    if (!STATIC_HOST.test(location.hostname)) {
      try {
        return await LanClient.connectLan(timeoutMs);
      } catch {
        // No local /lan server here: fall through to serverless WebRTC P2P.
      }
    }
    return LanClient.connectP2p();
  }

  private static connectLan(timeoutMs: number): Promise<LanClient> {
    return new Promise((resolve, reject) => {
      let socket: WebSocket;
      try { socket = new WebSocket(LanClient.url()); } catch (error) { reject(error); return; }
      let settled = false;
      const transport: Transport = {
        get open() { return socket.readyState === WebSocket.OPEN; },
        send(message) { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); },
        close() { socket.close(); },
      };
      const client = new LanClient(transport, 'lan');
      socket.addEventListener('message', event => {
        let message: LanMessage;
        try { message = JSON.parse(String(event.data)); } catch { return; }
        client.dispatch(message);
      });
      socket.addEventListener('close', () => {
        if (!settled) { settled = true; clearTimeout(timer); reject(new Error('closed')); return; }
        client.onClosed();
      });
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.close();
        reject(new Error('timeout'));
      }, timeoutMs);
      const off = client.on('hello', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        off();
        LanClient.current = client;
        resolve(client);
      });
      socket.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('unreachable'));
      });
    });
  }

  private static async connectP2p(): Promise<LanClient> {
    if (typeof RTCPeerConnection === 'undefined' || navigator.onLine === false) {
      throw new Error('offline');
    }
    const ref: { current: LanClient | null } = { current: null };
    const p2p = new P2pTransport(msg => {
      if (msg.t === 'closed') ref.current?.onClosed();
      else ref.current?.dispatch(msg);
    });
    const id = await p2p.init();
    const client = new LanClient(p2p, 'p2p');
    ref.current = client;
    client.you = id;
    LanClient.current = client;
    return client;
  }

  private dispatch(message: LanMessage): void {
    if (message.t === 'hello') this.you = String(message.you);
    if (Array.isArray(message.players)) this.players = message.players as LanPlayer[];
    this.handlers.get(message.t)?.forEach(handler => handler(message));
    this.handlers.get('*')?.forEach(handler => handler(message));
  }

  private onClosed(): void {
    if (LanClient.current === this) LanClient.current = null;
    this.handlers.get('closed')?.forEach(handler => handler({ t: 'closed' }));
  }

  get open(): boolean { return this.transport.open; }

  send(message: LanMessage): void { if (this.open) this.transport.send(message); }

  /** Sends a payload to the host (from a guest), or to the guests (from the host; `to` picks one). */
  relay(data: unknown, to?: string): void { this.send({ t: 'relay', data, ...(to ? { to } : {}) }); }

  /** Subscribes to a message type ('*' for all, 'closed' when the connection drops). Returns the unsubscribe. */
  on(type: string, handler: Handler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }

  leave(): void { this.send({ t: 'leave' }); this.code = ''; this.role = null; this.players = []; }

  close(): void { this.leave(); this.transport.close(); }
}
