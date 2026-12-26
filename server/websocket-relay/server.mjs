// Relais WebSocket de signalisation WebRTC — Éditeur de map Unity WebXR / VRChat
// Zéro dépendance (Node >= 18). Ne transporte NI l'audio NI les données de jeu :
// il met les joueurs d'une même room en relation (offer/answer/ICE), ensuite
// tout passe en P2P WebRTC, vocal compris, directement de client en client.
//
// Protocole (JSON, authentification dans le PREMIER message, jamais dans l'URL) :
//   -> {type:"join", room:"map-42", code:"XXXXXX", pseudo:"Nico"}
//   <- {type:"welcome", peerId, peers:[{peerId,pseudo}]}
//   <- {type:"peer-joined", peerId, pseudo} / {type:"peer-left", peerId}
//   -> {type:"signal", to:peerId, data:{kind:"offer"|"answer"|"ice", ...}}
//   <- {type:"signal", from:peerId, pseudo, data}
//   -> {type:"broadcast", data}  (secours présence si le P2P échoue)
//   <- {type:"broadcast", from:peerId, pseudo, data}
// La room n'existe que pour qui connaît room + code (clé = sha256(room:code)).
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 18765);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_PEERS_PER_ROOM = 8; // mesh WebRTC : au-delà, il faut une SFU
const MAX_MESSAGE_BYTES = 64 * 1024;
const JOIN_TIMEOUT_MS = 5000;
const startedAt = Date.now();

const rooms = new Map(); // roomKey -> Map<peerId, client>

function roomKey(room, code) {
  return crypto.createHash('sha256').update(`${room}:${code}`).digest('hex');
}
function sendFrame(socket, opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  header[0] = 0x80 | opcode;
  if (!socket.destroyed) socket.write(Buffer.concat([header, payload]));
}
function sendJSON(client, obj) { sendFrame(client.socket, 0x1, Buffer.from(JSON.stringify(obj))); }
function peersOf(key) {
  return [...(rooms.get(key)?.values() ?? [])].map(c => ({ peerId: c.peerId, pseudo: c.pseudo }));
}
function broadcastRoom(key, obj, exceptPeerId = null) {
  for (const c of rooms.get(key)?.values() ?? []) if (c.peerId !== exceptPeerId) sendJSON(c, obj);
}
function leaveRoom(client) {
  if (!client.roomKey) return;
  const room = rooms.get(client.roomKey);
  if (room) {
    room.delete(client.peerId);
    broadcastRoom(client.roomKey, { type: 'peer-left', peerId: client.peerId, pseudo: client.pseudo });
    if (room.size === 0) rooms.delete(client.roomKey);
  }
  client.roomKey = null;
}
function handleMessage(client, text) {
  let msg;
  try { msg = JSON.parse(text); } catch { return; }
  if (!client.roomKey) {
    if (msg.type !== 'join') { sendJSON(client, { type: 'error', error: 'join attendu en premier message' }); return client.socket.destroy(); }
    const room = String(msg.room || '').slice(0, 64);
    const code = String(msg.code || '').slice(0, 64);
    const pseudo = String(msg.pseudo || 'Joueur').slice(0, 32).trim() || 'Joueur';
    if (!room || !code) { sendJSON(client, { type: 'error', error: 'room et code requis' }); return client.socket.destroy(); }
    const key = roomKey(room, code);
    if (!rooms.has(key)) rooms.set(key, new Map());
    if (rooms.get(key).size >= MAX_PEERS_PER_ROOM) {
      sendJSON(client, { type: 'error', error: `room pleine (${MAX_PEERS_PER_ROOM} joueurs max en mesh P2P)` });
      return client.socket.destroy();
    }
    client.roomKey = key; client.pseudo = pseudo;
    clearTimeout(client.joinTimer);
    const existing = peersOf(key);
    rooms.get(key).set(client.peerId, client);
    sendJSON(client, { type: 'welcome', peerId: client.peerId, pseudo, peers: existing });
    broadcastRoom(key, { type: 'peer-joined', peerId: client.peerId, pseudo }, client.peerId);
    console.log(`[relay] ${pseudo} (${client.peerId}) rejoint une room (${rooms.get(key).size} joueur(s))`);
    return;
  }
  if (msg.type === 'signal' && typeof msg.to === 'string') {
    const target = rooms.get(client.roomKey)?.get(msg.to);
    if (target) sendJSON(target, { type: 'signal', from: client.peerId, pseudo: client.pseudo, data: msg.data });
  } else if (msg.type === 'broadcast') {
    broadcastRoom(client.roomKey, { type: 'broadcast', from: client.peerId, pseudo: client.pseudo, data: msg.data }, client.peerId);
  } else if (msg.type === 'ping') {
    sendJSON(client, { type: 'pong', t: msg.t ?? null });
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    let peers = 0; for (const r of rooms.values()) peers += r.size;
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'vrchat-map-editor-relay', rooms: rooms.size, peers, uptimeSec: Math.floor((Date.now() - startedAt) / 1000) }));
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Relais de signalisation WebRTC — Éditeur de map Unity WebXR / VRChat.\nConnecte-toi en WebSocket, premier message : {"type":"join","room":"...","code":"...","pseudo":"..."}\nSanté : /health\n');
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const client = { socket, peerId: crypto.randomUUID(), pseudo: null, roomKey: null, alive: true, fragments: [] };
  client.joinTimer = setTimeout(() => { if (!client.roomKey) socket.destroy(); }, JOIN_TIMEOUT_MS);
  let buffer = Buffer.alloc(0);
  socket.on('data', chunk => {
    client.alive = true;
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let len = buffer[1] & 0x7f, offset = 2;
      if (len === 126) { if (buffer.length < 4) return; len = buffer.readUInt16BE(2); offset = 4; }
      else if (len === 127) { if (buffer.length < 10) return; len = Number(buffer.readBigUInt64BE(2)); offset = 10; }
      if (len > MAX_MESSAGE_BYTES) return socket.destroy();
      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + len) return;
      let payload = buffer.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
      }
      buffer = buffer.subarray(offset + maskLen + len);
      if (opcode === 0x8) { sendFrame(socket, 0x8, Buffer.alloc(0)); return socket.end(); }
      if (opcode === 0x9) { sendFrame(socket, 0xA, payload); continue; }
      if (opcode === 0xA) { client.alive = true; continue; }
      if (opcode === 0x1 || opcode === 0x0) {
        client.fragments.push(payload);
        if (fin) { handleMessage(client, Buffer.concat(client.fragments).toString('utf8')); client.fragments = []; }
      }
    }
  });
  const cleanup = () => { clearTimeout(client.joinTimer); leaveRoom(client); };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
  client.pingTimer = setInterval(() => {
    if (!client.alive) return socket.destroy();
    client.alive = false;
    sendFrame(socket, 0x9, Buffer.alloc(0));
  }, 30000);
  socket.on('close', () => clearInterval(client.pingTimer));
});

server.listen(PORT, HOST, () => console.log(`[relay] écoute sur ws://${HOST}:${PORT} (santé : http://${HOST}:${PORT}/health)`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { console.log(`[relay] ${sig}, arrêt propre`); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
