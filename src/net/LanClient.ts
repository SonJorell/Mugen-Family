// ============================================================
// LanClient — Connection to the room server of «npm run lan» (NET-LAN)
// ============================================================

/** A message from the room server (see scripts/lan-server.mjs). */
export interface LanMessage { t: string; [key: string]: unknown }
export interface LanPlayer { id: string; name: string; host: boolean }

type Handler = (message: LanMessage) => void;

/**
 * One WebSocket to the room server, shared by every scene while the game is open (the lobby, the
 * host's fight and the guests' view). The server lives on the same address as the page (/lan);
 * on GitHub Pages there is none and `connect` fails, which the lobby explains.
 */
export class LanClient {
  private static current: LanClient | null = null;
  private readonly handlers = new Map<string, Set<Handler>>();
  you = '';
  code = '';
  role: 'host' | 'guest' | null = null;
  players: LanPlayer[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', event => {
      let message: LanMessage;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.t === 'hello') this.you = String(message.you);
      if (Array.isArray(message.players)) this.players = message.players as LanPlayer[];
      this.handlers.get(message.t)?.forEach(handler => handler(message));
      this.handlers.get('*')?.forEach(handler => handler(message));
    });
    socket.addEventListener('close', () => {
      if (LanClient.current === this) LanClient.current = null;
      this.handlers.get('closed')?.forEach(handler => handler({ t: 'closed' }));
    });
  }

  /** The open connection, if any. */
  static get active(): LanClient | null { return LanClient.current?.open ? LanClient.current : null; }

  /** Address of the room server: the page's own host, path /lan. */
  static url(): string {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${location.host}/lan`;
  }

  /** Connects (or reuses the connection). Rejects when no server answers within `timeoutMs`. */
  static connect(timeoutMs = 2500): Promise<LanClient> {
    if (LanClient.active) return Promise.resolve(LanClient.active);
    return new Promise((resolve, reject) => {
      let socket: WebSocket;
      try { socket = new WebSocket(LanClient.url()); } catch (error) { reject(error); return; }
      const client = new LanClient(socket);
      const timer = setTimeout(() => { socket.close(); reject(new Error('timeout')); }, timeoutMs);
      const off = client.on('hello', () => { clearTimeout(timer); off(); LanClient.current = client; resolve(client); });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('unreachable')); });
    });
  }

  get open(): boolean { return this.socket.readyState === WebSocket.OPEN; }

  send(message: LanMessage): void { if (this.open) this.socket.send(JSON.stringify(message)); }

  /** Sends a payload to the host (from a guest), or to the guests (from the host; `to` picks one). */
  relay(data: unknown, to?: string): void { this.send({ t: 'relay', data, ...(to ? { to } : {}) }); }

  /** Subscribes to a message type ('*' for all, 'closed' when the connection drops). Returns the unsubscribe. */
  on(type: string, handler: Handler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }

  leave(): void { this.send({ t: 'leave' }); this.code = ''; this.role = null; this.players = []; }

  close(): void { this.leave(); this.socket.close(); }
}
