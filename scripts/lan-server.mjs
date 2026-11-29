// Fighter Family on the local network (NET-LAN). No dependencies: Node's http and crypto only.
//
//   npm run lan            builds the game, then runs this server
//   node scripts/lan-server.mjs [port]   serves an existing dist/ (default port 3030)
//
// It serves the built game (dist/) and keeps the rooms on a WebSocket at /lan. A room is only a
// relay: the browser that creates it (the host) simulates the fight; the others send their
// buttons and receive the state. Phones and PCs on the same Wi-Fi open the address it prints.
import http from 'node:http';
import { createHash, randomInt } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import os from 'node:os';

const PORT = Number(process.argv[2] ?? process.env.LAN_PORT ?? 3030);
const ROOT = resolve(join(import.meta.dirname, '..', process.env.LAN_DIST ?? 'dist'));
const ROOT_PREFIX = ROOT.endsWith(sep) ? ROOT : ROOT + sep;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.txt': 'text/plain', '.svg': 'image/svg+xml',
};

// ── Static files (streamed + HTTP Range for mobile <video>) ──

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  let reqPath = decodeURIComponent(url.pathname).replace(/\/{2,}/g, '/');
  if (reqPath === '/lan/rooms') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(roomList()));
    return;
  }
  if (reqPath.endsWith('/')) reqPath += 'index.html';
  const file = resolve(normalize(join(ROOT, reqPath)));
  if ((file !== ROOT && !file.startsWith(ROOT_PREFIX)) || !existsSync(file)) {
    res.writeHead(404); res.end('No encontrado'); return;
  }
  const stat = statSync(file);
  if (!stat.isFile()) { res.writeHead(404); res.end('No encontrado'); return; }
  const contentType = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) { res.writeHead(416, { 'content-range': `bytes */${stat.size}` }); res.end(); return; }
    const start = match[1] ? parseInt(match[1], 10) : Math.max(0, stat.size - parseInt(match[2], 10));
    const end = match[2] ? Math.min(stat.size - 1, parseInt(match[2], 10)) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}` }); res.end(); return;
    }
    res.writeHead(206, {
      'content-type': contentType,
      'content-range': `bytes ${start}-${end}/${stat.size}`,
      'accept-ranges': 'bytes',
      'content-length': end - start + 1,
      'cache-control': 'no-cache',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'content-type': contentType,
    'content-length': stat.size,
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
});

// ── Minimal WebSocket (RFC 6455): text frames, ping, close ───

function accept(key) {
  return createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}

function frame(text) {
  const data = Buffer.from(text);
  const head = data.length < 126 ? Buffer.from([0x81, data.length])
    : data.length < 65536 ? Buffer.from([0x81, 126, data.length >> 8, data.length & 255])
      : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([(data.length >>> 24) & 255, (data.length >>> 16) & 255, (data.length >>> 8) & 255, data.length & 255])]);
  return Buffer.concat([head, data]);
}

class Peer {
  constructor(socket) {
    this.id = randomInt(1e9).toString(36);
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.room = null;
    this.name = 'Jugador';
  }
  send(message) {
    if (!this.socket.destroyed && this.socket.writable) this.socket.write(frame(JSON.stringify(message)));
  }
  /** Splits the incoming bytes into frames; calls back with each text message. */
  read(chunk, onText, onClose) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const b = this.buffer;
      if (b.length < 2) return;
      const opcode = b[0] & 15, masked = (b[1] & 128) !== 0;
      let length = b[1] & 127, offset = 2;
      if (length === 126) { if (b.length < 4) return; length = b.readUInt16BE(2); offset = 4; }
      else if (length === 127) { if (b.length < 10) return; length = Number(b.readBigUInt64BE(2)); offset = 10; }
      const maskAt = offset; if (masked) offset += 4;
      if (b.length < offset + length) return;
      const payload = Buffer.from(b.subarray(offset, offset + length));
      if (masked) for (let i = 0; i < payload.length; i++) payload[i] ^= b[maskAt + (i & 3)];
      this.buffer = b.subarray(offset + length);
      if (opcode === 1) onText(payload.toString('utf8'));
      else if (opcode === 8) { onClose(); return; }
      else if (opcode === 9 && payload.length < 126 && !this.socket.destroyed && this.socket.writable) {
        this.socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload]));
      }
    }
  }
}

// ── Rooms ────────────────────────────────────────────────────

/** code → { code, kind, max, host: Peer, guests: Map<id, Peer>, started: boolean } */
const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode() {
  for (;;) {
    const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

function roomList() {
  return [...rooms.values()].filter(r => !r.started).map(r => ({ code: r.code, kind: r.kind, players: 1 + r.guests.size, max: r.max, host: r.host.name }));
}

function players(room) {
  return [{ id: room.host.id, name: room.host.name, host: true }, ...[...room.guests.values()].map(p => ({ id: p.id, name: p.name, host: false }))];
}

function leave(peer) {
  const room = peer.room;
  if (!room) return;
  peer.room = null;
  if (room.host === peer) {
    for (const guest of room.guests.values()) { guest.room = null; guest.send({ t: 'host-left' }); }
    rooms.delete(room.code);
  } else {
    room.guests.delete(peer.id);
    room.host.send({ t: 'peer-left', id: peer.id, players: players(room) });
    for (const guest of room.guests.values()) guest.send({ t: 'players', players: players(room) });
  }
}

function handle(peer, message) {
  switch (message.t) {
    case 'create': {
      leave(peer);
      peer.name = String(message.name ?? 'Anfitrión').slice(0, 16);
      const room = { code: newCode(), kind: message.kind === 'caidaLibre' ? 'caidaLibre' : 'classic', max: Math.max(2, Math.min(6, Number(message.max) || 2)), host: peer, guests: new Map(), started: false };
      rooms.set(room.code, room); peer.room = room;
      peer.send({ t: 'created', code: room.code, you: peer.id, players: players(room) });
      break;
    }
    case 'list': peer.send({ t: 'rooms', rooms: roomList() }); break;
    case 'join': {
      const room = rooms.get(String(message.code ?? '').toUpperCase());
      if (!room) { peer.send({ t: 'error', reason: 'Esa sala no existe.' }); break; }
      if (room.started) { peer.send({ t: 'error', reason: 'La pelea de esa sala ya empezó.' }); break; }
      if (1 + room.guests.size >= room.max) { peer.send({ t: 'error', reason: 'La sala está llena.' }); break; }
      leave(peer);
      peer.name = String(message.name ?? 'Invitado').slice(0, 16);
      room.guests.set(peer.id, peer); peer.room = room;
      peer.send({ t: 'joined', code: room.code, kind: room.kind, you: peer.id, players: players(room) });
      room.host.send({ t: 'peer-joined', id: peer.id, name: peer.name, players: players(room) });
      for (const guest of room.guests.values()) if (guest !== peer) guest.send({ t: 'players', players: players(room) });
      break;
    }
    case 'end': {
      const room = peer.room;
      if (room && room.host === peer) {
        room.started = false;
        for (const guest of room.guests.values()) guest.send({ t: 'end', from: peer.id });
      }
      break;
    }
    case 'start': if (peer.room?.host === peer) peer.room.started = true; // falls through: the host's start message reaches everyone
    // eslint-disable-next-line no-fallthrough
    case 'relay': {
      const room = peer.room;
      if (!room) break;
      const out = { t: message.t, from: peer.id, data: message.data };
      if (room.host === peer) {
        const target = message.to ? room.guests.get(message.to) : null;
        if (target) target.send(out); else for (const guest of room.guests.values()) guest.send(out);
      } else room.host.send(out);
      break;
    }
    case 'leave': leave(peer); break;
    default: break;
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!req.url?.startsWith('/lan') || req.headers.upgrade?.toLowerCase() !== 'websocket' || typeof key !== 'string') {
    socket.destroy(); return;
  }
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept(key)}`, '', ''].join('\r\n'));
  socket.setNoDelay(true);
  const peer = new Peer(socket);
  const close = () => { leave(peer); socket.destroy(); };
  socket.on('data', chunk => peer.read(chunk, text => { try { handle(peer, JSON.parse(text)); } catch { /* bad message */ } }, close));
  socket.on('close', () => leave(peer));
  socket.on('error', () => leave(peer));
  peer.send({ t: 'hello', you: peer.id });
});

function sortLanIps(ips) {
  const rank = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
  return [...ips].sort((a, b) => rank(a) - rank(b));
}

server.listen(PORT, '0.0.0.0', () => {
  if (!existsSync(join(ROOT, 'index.html'))) console.log(`\n⚠  No hay build en ${ROOT}. Ejecuta «npm run build» o usa «npm run lan».`);
  const ips = sortLanIps(Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address));
  console.log('\nFighter Family · Juego en red (misma Wi-Fi)\n');
  console.log(`  En este PC:        http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  Celulares y PCs:   http://${ip}:${PORT}`);
  console.log('\nAbre la dirección en cada equipo conectado a la misma red, elige «En red» y crea o únete a una sala.');
  console.log('Si un celular no conecta en Windows, permite Node.js en el Firewall para redes privadas (puerto ' + PORT + ').');
  console.log('Ctrl+C para cerrar.\n');
});
