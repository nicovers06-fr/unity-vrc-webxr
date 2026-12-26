// Relais WebSocket de signalisation WebRTC — logique partagée.
//
// Utilisé par DEUX lanceurs, sans copie divergente :
//   - server/websocket-relay/server.mjs : le relais seul (historique) ;
//   - server/standalone.mjs : front + back sur un seul port, relais en
//     upgrade WebSocket sur /relay du même serveur HTTP.
//
// Zéro dépendance (Node >= 18). Ne transporte NI l'audio NI les données de
// jeu : il met les joueurs d'une même room en relation (offer/answer/ICE),
// ensuite tout passe en P2P WebRTC, vocal compris, de client en client.
//
// Protocole (JSON, authentification dans le PREMIER message, jamais dans
// l'URL) :
//   -> {type:"join", room:"MAP-XXXX-XXXX", code:"MAP-XXXX-XXXX",
//       pseudo:"Nico", peerId:"peer-…", color:"#ff7a1a"}
//      (peerId/color optionnels : sans peerId, le relais en génère un)
//   <- {type:"welcome", peerId, peers:[{peerId,pseudo}]}
//   <- {type:"peers", peers:[{id,pseudo,color,pos,yaw,mic}]}  (format éditeur)
//   <- {type:"peer-joined", peerId, pseudo} / {type:"peer-left", peerId}
//   -> {type:"signal", to:peerId, payload:{kind:"sdp"|"ice", ...}}
//      ("data" accepté aussi, pour l'ancien protocole)
//   <- {type:"signal", from:peerId, pseudo, payload, data}
//   -> {type:"broadcast", payload}  (secours présence si le P2P échoue)
//   <- {type:"broadcast", from:peerId, pseudo, payload, data}
// La room n'existe que pour qui connaît room + code (clé = sha256(room:code)).
import crypto from 'node:crypto';
import fs from 'node:fs';

export const MAX_PEERS_PER_ROOM = 8; // mesh WebRTC : au-delà, il faut une SFU
const MAX_MESSAGE_BYTES = 128 * 1024;
const JOIN_TIMEOUT_MS = 5000;

/**
 * Charge un fichier .env simple (KEY=VALUE, # = commentaire) dans
 * process.env, SANS écraser les variables déjà présentes dans
 * l'environnement. Aucune dépendance type dotenv.
 */
export function loadDotEnv(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return false; }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
  return true;
}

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

export function createRelay({ log = console.log } = {}) {
  const rooms = new Map(); // roomKey -> Map<peerId, client>

  const peersLegacy = (key) =>
    [...(rooms.get(key)?.values() ?? [])].map((c) => ({ peerId: c.peerId, pseudo: c.pseudo }));
  // Format PeerInfo de l'éditeur (client/src/network.ts). pos/yaw/mic sont
  // des valeurs par défaut : la présence fine vient du DataChannel P2P et
  // du heartbeat des actions serveur, le relais ne sert qu'à découvrir les
  // joueurs et à transporter la signalisation.
  const peersEditor = (key) =>
    [...(rooms.get(key)?.values() ?? [])].map((c) => ({
      id: c.peerId, pseudo: c.pseudo, color: c.color, pos: [0, 1.6, 4], yaw: 0, mic: false,
    }));
  function broadcastRoom(key, obj, exceptPeerId = null) {
    for (const c of rooms.get(key)?.values() ?? []) if (c.peerId !== exceptPeerId) sendJSON(c, obj);
  }
  function broadcastPeers(key) {
    broadcastRoom(key, { type: 'peers', peers: peersEditor(key) });
  }
  function leaveRoom(client) {
    if (!client.roomKey) return;
    const key = client.roomKey;
    const room = rooms.get(key);
    if (room) {
      room.delete(client.peerId);
      broadcastRoom(key, { type: 'peer-left', peerId: client.peerId, pseudo: client.pseudo });
      if (room.size === 0) rooms.delete(key);
      else broadcastPeers(key);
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
      const members = rooms.get(key);
      // L'éditeur fournit son peerId (stable, déjà connu des actions
      // serveur) : on le respecte s'il est valide et libre, sinon on en
      // génère un comme avant.
      const wanted = typeof msg.peerId === 'string' ? msg.peerId.slice(0, 64) : '';
      client.peerId = wanted && !members.has(wanted) ? wanted : crypto.randomUUID();
      if (!members.has(client.peerId) && members.size >= MAX_PEERS_PER_ROOM) {
        sendJSON(client, { type: 'error', error: `room pleine (${MAX_PEERS_PER_ROOM} joueurs max en mesh P2P)` });
        return client.socket.destroy();
      }
      client.roomKey = key;
      client.pseudo = pseudo;
      client.color = typeof msg.color === 'string' && msg.color ? msg.color.slice(0, 16) : '#ff7a1a';
      clearTimeout(client.joinTimer);
      const existing = peersLegacy(key);
      members.set(client.peerId, client);
      sendJSON(client, { type: 'welcome', peerId: client.peerId, pseudo, peers: existing });
      broadcastRoom(key, { type: 'peer-joined', peerId: client.peerId, pseudo }, client.peerId);
      broadcastPeers(key);
      log(`[relay] ${pseudo} (${client.peerId}) rejoint une room (${members.size} joueur(s))`);
      return;
    }
    if (msg.type === 'signal' && typeof msg.to === 'string') {
      const target = rooms.get(client.roomKey)?.get(msg.to);
      const payload = msg.payload !== undefined ? msg.payload : msg.data;
      if (target) sendJSON(target, { type: 'signal', from: client.peerId, pseudo: client.pseudo, payload, data: payload });
    } else if (msg.type === 'broadcast') {
      const payload = msg.payload !== undefined ? msg.payload : msg.data;
      broadcastRoom(client.roomKey, { type: 'broadcast', from: client.peerId, pseudo: client.pseudo, payload, data: payload }, client.peerId);
    } else if (msg.type === 'ping') {
      sendJSON(client, { type: 'pong', t: msg.t ?? null });
    }
  }

  /** À brancher sur l'événement 'upgrade' d'un serveur HTTP Node. */
  function handleUpgrade(req, socket) {
    const key = req.headers['sec-websocket-key'];
    if (!key) return socket.destroy();
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const client = {
      socket, peerId: crypto.randomUUID(), pseudo: null, color: '#ff7a1a',
      roomKey: null, alive: true, fragments: [],
    };
    client.joinTimer = setTimeout(() => { if (!client.roomKey) socket.destroy(); }, JOIN_TIMEOUT_MS);
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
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
  }

  function stats() {
    let peers = 0;
    for (const r of rooms.values()) peers += r.size;
    return { rooms: rooms.size, peers };
  }
  function close() {
    for (const room of rooms.values()) for (const c of room.values()) c.socket.destroy();
    rooms.clear();
  }
  return { handleUpgrade, stats, close };
}
