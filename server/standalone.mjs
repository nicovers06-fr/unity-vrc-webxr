// Serveur auto-hébergé : FRONT + BACK, une commande Node, un seul port.
//
//     node server/standalone.mjs
//     # équivalent : npm start / bun run start
//
// Sur le MÊME port (PORT, défaut 18765 ; HOST, défaut 127.0.0.1 ; les
// variables HOST/IP et PORT fournies par la plateforme d'hébergement —
// par exemple alwaysdata — ont priorité sur les valeurs de repli du .env) :
//   GET  /              le front : l'éditeur buildé (client/dist), en statique
//   POST /actions       le back : API des actions serveur, compatible avec le
//                       client existant (POST {action, args} -> {data})
//                       rooms (1 projet complet par room), signalisation
//                       intégrée, projet solo + préférences du
//                       propriétaire local
//   WS   /relay         le relais WebSocket de signalisation WebRTC
//                       (même logique partagée que server/websocket-relay/)
//   GET  /vscode        clone de VS Code (vscode/index.html, exporté de
//                       l'espace Muse « Clone de VS Code » : Monaco +
//                       IndexedDB), même origine que l'éditeur. Le
//                       bouton « Ouvrir dans VSCode » l'ouvre avec les
//                       scripts du projet courant (session localStorage
//                       référencée par un id opaque, jamais les scripts
//                       dans l'URL) et les modifications reviennent dans
//                       l'éditeur. /vscode redirige vers /vscode/ en
//                       conservant la query (?session=…).
//                       /vscode/udon.d.ts sert les déclarations de
//                       types TypeScript des APIs Udon# et
//                       /vscode/UdonSharp.cs les stubs C# équivalents
//                       pour l'Udon# direct (copies embarquées dans le
//                       clone, générées depuis le même catalogue) ;
//                       aucun autre fichier de vscode/ n'est exposé.
//   GET  /docs          documentation utilisateur (docs/utilisateur/*.md,
//                       rendue en HTML, navigation incluse ; /docs/<page>
//                       pour chaque page, /docs/<page>.md pour le Markdown
//                       brut). Liste blanche stricte : les specs
//                       fonctionnelles (docs/specs/) et les ADR (docs/adr/)
//                       du repo ne sont JAMAIS servis (404), ni copiés dans
//                       le bundle de déploiement.
//   POST /ai/chat       proxy Gemini en streaming (SSE) pour l'agent IA :
//                       clé GEMINI_API_KEY côté serveur uniquement (jamais
//                       dans le bundle client, jamais en URL, jamais
//                       loggée), modèles en cascade gemini-4-helium ->
//                       gemini-3.5-flash-lite (backup). Si un modèle
//                       n'envoie aucun morceau de réponse streamée au
//                       bout de 10 secondes, sa connexion est coupée
//                       et la cascade passe au backup (une fois le
//                       premier morceau reçu, plus de coupure sur ce
//                       critère).
//                       GET /ai/status dit si la clé est configurée
//                       (booléen, jamais la clé). Sans clé : erreur
//                       claire en français dans le flux. Attention : la
//                       route est publique comme le reste du serveur —
//                       qui peut ouvrir l'éditeur peut consommer le
//                       quota de la clé (limite de débit par IP ci-dessous,
//                       quota à régler côté Google AI Studio).
//   GET  /health        santé du serveur unique (front, base, relais, docs)
//
// Base de données : PostgreSQL, via DATABASE_URL (obligatoire pour le back
// rooms/relais ; voir .env.example). Même modèle de données que
// l'espace Muse — rooms, peers, signals, workspace_state — avec DEUX
// systèmes de migrations parallèles, même numérotation, même intention :
// drizzle/*.sql (SQLite, espace Muse) et server/postgres/migrations/*.sql
// (PostgreSQL, appliquées automatiquement au démarrage ci-dessous via le
// code partagé de server/migrate.mjs — aussi lançable seul avec
// « node server/migrate.mjs », par exemple depuis la CI avant un
// déploiement — et suivies dans la table _migrations). Tout changement de
// schéma = une migration
// dans CHAQUE système, même numéro, jamais un seul des deux. L'espace Muse
// hébergé, lui, garde sa base
// SQLite intégrée : un stockage externe y bloquerait la publication du
// lien public. Ici, en auto-hébergé, c'est PostgreSQL, et le
// docker-compose.yml à la racine lance une base locale en une commande si
// tu n'en as pas déjà une (optionnel, jamais imposé).
//
// Dépendance : le pilote `pg` (déclaré dans package.json, installé par
// bun install / npm install). Le reste est du Node >= 18 sans dépendance.
// Sans DATABASE_URL, ou base injoignable, le serveur démarre quand même en
// mode dégradé clair : front, relais WebSocket et /health répondent,
// l'éditeur s'ouvre en solo invité, et les actions rooms renvoient une
// erreur explicite en français (jamais un crash silencieux). Dès que la
// base répond, les actions repartent sans redémarrage (nouvelle tentative
// au plus toutes les 10 secondes).
//
// 1 projet par room : chaque ligne rooms porte SON projet complet
// (scene_json + blueprint_id + prefabs_json, migration 0004), distinct du
// projet solo LOCAL (IndexedDB du navigateur, ADR-0037) et des autres
// rooms. Le serveur ne sauvegarde jamais le solo : l'envoi du projet
// local n'a lieu qu'à la création d'une room qui le copie comme projet
// de room. Rejoindre une room ne touche pas l'enregistrement local.
//
// Propriétaire / invité hors espace Muse : il n'y a pas d'identité Muse
// ici. Les préférences relais/TURN et l'ancien solo serveur en attente de
// migration locale (jamais le pseudo, local au navigateur de chacun) ne
// sont lisibles et modifiables que depuis la machine elle-même (requête
// loopback 127.0.0.1/::1 SANS en-tête X-Forwarded-For) : c'est le mode
// mono-utilisateur local. Tout visiteur distant ou passant par un
// reverse-proxy est un invité : son projet solo vit dans son navigateur,
// il rejoint les rooms par code, et ne reçoit JAMAIS les préférences ni
// les identifiants TURN du propriétaire. En mode auto-hébergé, l'éditeur utilise
// automatiquement le relais de la même origine (ws(s)://hôte/relay) si
// aucune URL de relais n'est configurée dans les préférences.
//
// Front buildé : si client/dist est absent au démarrage, le serveur tente
// un build automatique (bun run build:client) quand bun et node_modules
// sont présents ; sinon il sert une page d'instructions claire à / pendant
// que le back fonctionne déjà. Le prérequis exact, une seule fois :
// installer les dépendances et builder le client (voir README, section
// « Auto-hébergement »). Ensuite, la commande ci-dessus suffit côté app.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRelay, loadDotEnv, MAX_PEERS_PER_ROOM } from './websocket-relay/relay.mjs';
import { runPostgresMigrations } from './migrate.mjs';
import { serveDocs, docsAvailable } from './docs.mjs';
import { buildServiceWorker } from './pwa-sw.mjs';
import {
  GEMINI_FIRST_CHUNK_TIMEOUT_MS, GEMINI_INTERACTIONS_URL, GEMINI_MODELS,
  GEMINI_SELECTABLE_MODELS, createGeminiChat, validateAiMessages, validateAiModel,
} from './ai-proxy.mjs';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(serverDir, '..');
// Une plateforme d'hébergement (alwaysdata…) impose l'IP et le port
// d'écoute via l'environnement (HOST/IP et PORT) : ces valeurs, capturées
// AVANT le chargement du .env, ont priorité sur les valeurs de repli
// écrites dans le .env déployé.
const platformPort = process.env.PORT;
const platformHost = process.env.HOST || process.env.IP;
loadDotEnv(path.join(rootDir, '.env'));

const PORT = Number(platformPort || process.env.PORT || 18765);
const HOST = platformHost || process.env.HOST || process.env.IP || '127.0.0.1';
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const DIST_DIR = path.join(rootDir, 'client', 'dist');
// Documentation utilisateur publique uniquement. docs/specs et docs/adr
// (repo seulement) ne sont référencés nulle part dans ce serveur.
const DOCS_DIR = path.join(rootDir, 'docs', 'utilisateur');
// Clone de VS Code (Monaco) : fichier unique exporté, servi sur /vscode,
// plus les déclarations de types Udon# canoniques : vscode/udon.d.ts
// (TypeScript) et vscode/UdonSharp.cs (stubs C#, générés du même catalogue).
const VSCODE_INDEX = path.join(rootDir, 'vscode', 'index.html');
const VSCODE_UDON_DTS = path.join(rootDir, 'vscode', 'udon.d.ts');
const VSCODE_UDON_CS = path.join(rootDir, 'vscode', 'UdonSharp.cs');
const startedAt = Date.now();

const PEER_TTL_MS = 20_000;
const SIGNAL_TTL_MS = 5 * 60_000;
// Corps POST /actions : 32 Mio. L'ancien plafond de 1 Mio détruisait la
// connexion sur les gros projets importés (220 GameObjects + scripts =
// JSON > 1 Mio) et le reverse-proxy alwaysdata répondait 502 (bug
// 2026-12-28). Les payloads projet sont en plus compressés côté client
// (gz1:, ADR-0036) ; ce plafond couvre le clair sans CompressionStream.
// Au-delà : 413 JSON français propre, jamais de socket détruite.
const MAX_BODY_BYTES = 32 * 1024 * 1024;
// Plafond sceneJson/prefabsJson (caractères), miroir de
// server/src/actions.ts. Jamais de troncature silencieuse : au-delà,
// erreur française explicite (l'ancien slice à 600 000 corrompait le JSON).
const MAX_PROJECT_JSON_CHARS = 16_000_000;
// Agent IA : clé Gemini lue côté serveur uniquement (environnement ou
// .env chargé ci-dessus). Jamais exposée au client, jamais loggée.
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
// Endpoint Interactions officiel par défaut. GEMINI_INTERACTIONS_URL
// (environnement serveur uniquement) permet de pointer un faux serveur
// en test ou un endpoint alternatif auto-hébergé ; en production, ne
// pas le définir.
const geminiChat = createGeminiChat({
  apiKey: GEMINI_API_KEY,
  interactionsUrl: process.env.GEMINI_INTERACTIONS_URL || GEMINI_INTERACTIONS_URL,
});
// Limite de débit simple par IP pour /ai/chat (la clé est celle du
// propriétaire : on borne la consommation par visiteur).
const AI_RATE_LIMIT = 30;
const AI_RATE_WINDOW_MS = 10 * 60_000;
const aiRateByIp = new Map();
function aiRateLimited(ip) {
  const now = Date.now();
  const hits = (aiRateByIp.get(ip) ?? []).filter((t) => now - t < AI_RATE_WINDOW_MS);
  if (hits.length >= AI_RATE_LIMIT) { aiRateByIp.set(ip, hits); return true; }
  hits.push(now);
  aiRateByIp.set(ip, hits);
  return false;
}

// ---------------------------------------------------------- PostgreSQL ---
let pool = null;
let dbStatus = 'absent'; // 'absent' | 'ok' | 'erreur'
let dbError = '';
let lastDbAttempt = 0;

class DbUnavailable extends Error {}
function dbUnavailableMessage() {
  if (!DATABASE_URL) {
    return 'Base PostgreSQL non configurée : définis DATABASE_URL dans .env (ex. postgres://user:password@localhost:5432/unity_vrc_webxr), ou lance la base fournie avec « docker compose up -d ». Front, relais et édition solo restent disponibles.';
  }
  return `Base PostgreSQL injoignable (${dbError || 'erreur inconnue'}) : vérifie DATABASE_URL et que PostgreSQL tourne (ou « docker compose up -d »). Front, relais et édition solo restent disponibles.`;
}
function sanitizeDbError(err) {
  // Ne jamais journaliser ni renvoyer le mot de passe de DATABASE_URL.
  let msg = err instanceof Error ? err.message : String(err);
  if (DATABASE_URL) msg = msg.split(DATABASE_URL).join('postgres://…');
  msg = msg.replace(/postgres(?:ql)?:\/\/[^\s'"]+/g, 'postgres://…');
  return msg.slice(0, 300);
}
async function initDb() {
  lastDbAttempt = Date.now();
  if (!DATABASE_URL) {
    dbStatus = 'absent';
    dbError = 'DATABASE_URL manquante';
    console.error('[standalone] DATABASE_URL manquante : le back rooms/workspace est désactivé (front + relais + /health actifs).');
    console.error('[standalone]   Renseigne DATABASE_URL dans .env (voir .env.example), ou lance la base locale : docker compose up -d');
    return;
  }
  let pg;
  try {
    pg = await import('pg');
  } catch {
    dbStatus = 'erreur';
    dbError = 'pilote pg introuvable (dépendances non installées)';
    console.error('[standalone] Pilote PostgreSQL « pg » introuvable : lance « bun install » (ou « npm install ») à la racine du projet, puis redémarre.');
    return;
  }
  try {
    pool = new pg.default.Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
    pool.on('error', (err) => {
      dbStatus = 'erreur';
      dbError = sanitizeDbError(err);
      console.error(`[standalone] Erreur PostgreSQL : ${dbError}`);
    });
    const applied = await runPostgresMigrations(pool);
    dbStatus = 'ok';
    dbError = '';
    console.log(`[standalone] PostgreSQL connecté, migrations à jour (${applied} appliquée(s) au démarrage ; rooms, peers, signals, préférences relais).`);
  } catch (err) {
    dbStatus = 'erreur';
    dbError = sanitizeDbError(err);
    console.error(`[standalone] PostgreSQL injoignable : ${dbError}`);
    console.error('[standalone]   Vérifie DATABASE_URL et que PostgreSQL tourne (ou « docker compose up -d »). Nouvelle tentative automatique à la prochaine action rooms.');
    try { await pool?.end(); } catch { /* déjà fermé */ }
    pool = null;
  }
}
async function ensureDb() {
  if (dbStatus === 'ok' && pool) return pool;
  if (DATABASE_URL && Date.now() - lastDbAttempt > 10_000) await initDb();
  if (dbStatus === 'ok' && pool) return pool;
  throw new DbUnavailable(dbUnavailableMessage());
}

// ------------------------------------------------------------- utilitaires
function hashCode(code) {
  return crypto.createHash('sha256').update(`vrchat-map-room:${String(code).trim().toUpperCase()}`).digest('hex');
}
function genCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const pick = (n) => Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join('');
  return `MAP-${pick(4)}-${pick(4)}`;
}
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function strProject(v, field) {
  if (typeof v !== 'string') return '';
  if (v.length > MAX_PROJECT_JSON_CHARS) {
    throw new BadArgs(`${field} trop volumineux : ${v.length} caractères (plafond ${MAX_PROJECT_JSON_CHARS}). Le projet reste ouvert dans l'éditeur ; exporte le zip/JSON pour le conserver.`);
  }
  return v;
}
async function listPeers(db, roomHash) {
  await db.query('DELETE FROM peers WHERE last_seen < $1', [Date.now() - PEER_TTL_MS]);
  const { rows } = await db.query(
    'SELECT id, color, pos, yaw, mic FROM peers WHERE room_hash = $1', [roomHash]);
  return rows.map((r) => {
    let pos = [0, 1.6, 4];
    try {
      const parsed = JSON.parse(r.pos);
      if (Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')) pos = parsed;
    } catch { /* défaut */ }
    // Aucun pseudo renvoyé aux clients (reconnaissance serveur uniquement).
    return { id: r.id, color: r.color, pos, yaw: r.yaw, mic: r.mic === 1 };
  });
}
async function upsertPeer(db, peerId, roomHash, pseudo, color) {
  await db.query(
    `INSERT INTO peers (id, room_hash, pseudo, color, last_seen) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (id) DO UPDATE SET room_hash = EXCLUDED.room_hash,
       pseudo = EXCLUDED.pseudo, color = EXCLUDED.color, last_seen = EXCLUDED.last_seen`,
    [peerId, roomHash, pseudo, color, Date.now()]);
}
function isLocalOwner(req) {
  const addr = req.socket.remoteAddress ?? '';
  const loopback = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  // Derrière un reverse-proxy, toutes les requêtes arrivent en loopback :
  // la présence de X-Forwarded-For signifie « visiteur distant », donc
  // invité. Le propriétaire local accède en direct, sans proxy.
  return loopback && !req.headers['x-forwarded-for'];
}
class BadArgs extends Error {}
function need(cond, message) { if (!cond) throw new BadArgs(message); }
function joinFields(args) {
  const pseudo = str(args.pseudo, 24).trim();
  const peerId = str(args.peerId, 64);
  const color = str(args.color, 16);
  need(pseudo.length >= 1, 'pseudo requis (24 caractères max)');
  need(peerId.length >= 4, 'peerId requis');
  return { pseudo, peerId, color };
}
async function roomOf(db, args) {
  const code = str(args.code, 32);
  need(code.trim().length >= 4, 'code de room requis');
  const roomHash = hashCode(code);
  const { rows } = await db.query('SELECT * FROM rooms WHERE code_hash = $1', [roomHash]);
  return { roomHash, room: rows[0] ?? null };
}
async function requirePeer(db, args, roomHash) {
  const peerId = str(args.peerId, 64);
  const { rows } = await db.query('SELECT id FROM peers WHERE id = $1 AND room_hash = $2', [peerId, roomHash]);
  return rows.length > 0;
}
const guestServerConfig = () => ({
  isOwner: false, standalone: true, color: '#ff7a1a',
  relayUrl: '', turnUrl: '', turnUser: '', turnCred: '',
});

// ------------------------------------------------- actions (miroir de
// server/src/actions.ts, même contrat pour le client existant) ----------
const actions = {
  async createRoom(args) {
    const db = await ensureDb();
    const { pseudo, peerId, color } = joinFields(args);
    const sceneJson = strProject(args.sceneJson, 'sceneJson');
    const blueprintId = str(args.blueprintId, 128);
    const prefabsJson = typeof args.prefabsJson === 'string' ? strProject(args.prefabsJson, 'prefabsJson') : '[]';
    const now = Date.now();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = genCode();
      const roomHash = hashCode(code);
      const { rows } = await db.query('SELECT code_hash FROM rooms WHERE code_hash = $1', [roomHash]);
      if (rows.length) continue;
      await db.query(
        'INSERT INTO rooms (code_hash, scene_json, blueprint_id, prefabs_json, scene_version, updated_by, created_at, updated_at) VALUES ($1,$2,$3,$4,1,$5,$6,$6)',
        [roomHash, sceneJson, blueprintId, prefabsJson, peerId, now]);
      await upsertPeer(db, peerId, roomHash, pseudo, color);
      return { ok: true, code, peers: await listPeers(db, roomHash), sceneJson, blueprintId, prefabsJson, sceneVersion: 1, error: null };
    }
    return { ok: false, code: '', peers: [], sceneJson: '', blueprintId: '', prefabsJson: '[]', sceneVersion: 0, error: 'Impossible de générer un code libre, réessaie.' };
  },
  async joinRoom(args) {
    const db = await ensureDb();
    const { pseudo, peerId, color } = joinFields(args);
    const { roomHash, room } = await roomOf(db, args);
    if (!room) return { ok: false, peers: [], sceneJson: '', blueprintId: '', prefabsJson: '[]', sceneVersion: 0, error: 'Room introuvable : vérifie le code.' };
    const current = await listPeers(db, roomHash);
    if (!current.some((p) => p.id === peerId) && current.length >= MAX_PEERS_PER_ROOM) {
      return { ok: false, peers: current, sceneJson: '', blueprintId: '', prefabsJson: '[]', sceneVersion: 0, error: `Room pleine (max ${MAX_PEERS_PER_ROOM} joueurs en mesh P2P).` };
    }
    await upsertPeer(db, peerId, roomHash, pseudo, color);
    return {
      ok: true, peers: await listPeers(db, roomHash), sceneJson: room.scene_json,
      blueprintId: room.blueprint_id ?? '', prefabsJson: room.prefabs_json ?? '[]',
      sceneVersion: room.scene_version, error: null,
    };
  },
  async heartbeat(args) {
    const db = await ensureDb();
    const { roomHash, room } = await roomOf(db, args);
    if (!room) return { ok: false, peers: [], sceneVersion: 0, sceneUpdatedBy: '' };
    const pos = Array.isArray(args.pos) && args.pos.length === 3 && args.pos.every((v) => typeof v === 'number')
      ? args.pos : [0, 1.6, 4];
    await db.query(
      'UPDATE peers SET pos = $1, yaw = $2, mic = $3, last_seen = $4 WHERE id = $5 AND room_hash = $6',
      [JSON.stringify(pos), typeof args.yaw === 'number' ? args.yaw : 0, args.mic === true ? 1 : 0,
       Date.now(), str(args.peerId, 64), roomHash]);
    return { ok: true, peers: await listPeers(db, roomHash), sceneVersion: room.scene_version, sceneUpdatedBy: room.updated_by };
  },
  async postSignal(args) {
    const db = await ensureDb();
    const { roomHash, room } = await roomOf(db, args);
    if (!room) return { ok: false };
    const fromPeer = str(args.fromPeer, 64);
    const { rows } = await db.query('SELECT id FROM peers WHERE id = $1 AND room_hash = $2', [fromPeer, roomHash]);
    if (!rows.length) return { ok: false };
    await db.query('DELETE FROM signals WHERE created_at < $1', [Date.now() - SIGNAL_TTL_MS]);
    await db.query(
      'INSERT INTO signals (room_hash, from_peer, to_peer, payload, created_at) VALUES ($1,$2,$3,$4,$5)',
      [roomHash, fromPeer, str(args.toPeer, 64), str(args.payload, 120_000), Date.now()]);
    return { ok: true };
  },
  async pollSignals(args) {
    const db = await ensureDb();
    const { roomHash, room } = await roomOf(db, args);
    const afterId = Number.isInteger(args.afterId) && args.afterId >= 0 ? args.afterId : 0;
    if (!room) return { ok: false, signals: [], lastId: afterId };
    const { rows } = await db.query(
      `SELECT id, from_peer, payload FROM signals
       WHERE room_hash = $1 AND to_peer = $2 AND id > $3 ORDER BY id ASC LIMIT 100`,
      [roomHash, str(args.peerId, 64), afterId]);
    return {
      ok: true,
      signals: rows.map((r) => ({ id: Number(r.id), fromPeer: r.from_peer, payload: r.payload })),
      lastId: rows.length ? Number(rows[rows.length - 1].id) : afterId,
    };
  },
  async saveScene(args) {
    const db = await ensureDb();
    const { roomHash, room } = await roomOf(db, args);
    if (!room) return { ok: false, sceneVersion: 0 };
    if (!(await requirePeer(db, args, roomHash))) return { ok: false, sceneVersion: room.scene_version };
    const version = room.scene_version + 1;
    await db.query(
      `UPDATE rooms SET scene_json = $1,
         blueprint_id = COALESCE($2, blueprint_id),
         prefabs_json = COALESCE($3, prefabs_json),
         scene_version = $4, updated_by = $5, updated_at = $6
       WHERE code_hash = $7`,
      [strProject(args.sceneJson, 'sceneJson'),
       typeof args.blueprintId === 'string' ? str(args.blueprintId, 128) : null,
       typeof args.prefabsJson === 'string' ? strProject(args.prefabsJson, 'prefabsJson') : null,
       version, str(args.peerId, 64), Date.now(), roomHash]);
    return { ok: true, sceneVersion: version };
  },
  async getScene(args) {
    const db = await ensureDb();
    const { roomHash, room } = await roomOf(db, args);
    if (!room || !(await requirePeer(db, args, roomHash))) {
      return { ok: false, sceneJson: '', blueprintId: '', prefabsJson: '[]', sceneVersion: 0 };
    }
    return {
      ok: true, sceneJson: room.scene_json, blueprintId: room.blueprint_id ?? '',
      prefabsJson: room.prefabs_json ?? '[]', sceneVersion: room.scene_version,
    };
  },
  async loadServerConfig(_args, req) {
    // Sans base : session invité dégradée, l'éditeur s'ouvre quand même
    // (le projet solo est local au navigateur, ADR-0037).
    let db;
    try { db = await ensureDb(); } catch { return guestServerConfig(); }
    const owner = isLocalOwner(req);
    if (!owner) return guestServerConfig();
    const { rows } = await db.query("SELECT * FROM workspace_state WHERE id = 'main'");
    const ws = rows[0];
    return {
      isOwner: true,
      standalone: true,
      color: ws?.color ?? '#ff7a1a',
      relayUrl: ws?.relay_url ?? '',
      turnUrl: ws?.turn_url ?? '',
      turnUser: ws?.turn_user ?? '',
      turnCred: ws?.turn_cred ?? '',
    };
  },
  async loadLegacySoloProject(_args, req) {
    // Migration douce, une fois : ancien solo serveur du propriétaire,
    // récupéré par un navigateur sans projet local, puis purgé par
    // clearLegacySoloProject après écriture locale réussie.
    if (!isLocalOwner(req)) {
      return {
        ok: false, isOwner: false, hasProject: false, sceneJson: '',
        prefabsJson: '[]', blueprintId: '',
        error: "Ancien projet solo réservé à l'accès local (loopback, sans reverse-proxy) du serveur auto-hébergé.",
      };
    }
    let db;
    try { db = await ensureDb(); } catch (err) {
      return {
        ok: false, isOwner: true, hasProject: false, sceneJson: '',
        prefabsJson: '[]', blueprintId: '', error: err.message,
      };
    }
    const { rows } = await db.query("SELECT * FROM workspace_state WHERE id = 'main'");
    const ws = rows[0];
    const sceneJson = ws?.scene_json ?? '';
    return {
      ok: true,
      isOwner: true,
      hasProject: sceneJson.length > 0,
      sceneJson,
      prefabsJson: ws?.prefabs_json ?? '[]',
      blueprintId: ws?.blueprint_id ?? '',
      error: null,
    };
  },
  async clearLegacySoloProject(_args, req) {
    if (!isLocalOwner(req)) {
      return { ok: false, error: "Purge de l'ancien projet solo réservée à l'accès local (loopback, sans reverse-proxy) du serveur auto-hébergé." };
    }
    let db;
    try { db = await ensureDb(); } catch (err) { return { ok: false, error: err.message }; }
    await db.query(
      `INSERT INTO workspace_state (id, scene_json, prefabs_json, blueprint_id, updated_at)
       VALUES ('main', '', '[]', '', $1)
       ON CONFLICT (id) DO UPDATE SET scene_json = '', prefabs_json = '[]',
         blueprint_id = '', updated_at = EXCLUDED.updated_at`,
      [Date.now()]);
    return { ok: true, error: null };
  },
  async savePreferences(args, req) {
    if (!isLocalOwner(req)) {
      return { ok: false, error: 'Préférences persistées réservées à l\'accès local (loopback, sans reverse-proxy) du serveur auto-hébergé.' };
    }
    let db;
    try { db = await ensureDb(); } catch (err) { return { ok: false, error: err.message }; }
    await db.query(
      // pseudo forcé à '' : purge l'ancien stockage partagé, le pseudo ne
      // vit que dans le localStorage du navigateur de chacun.
      `INSERT INTO workspace_state (id, pseudo, color, relay_url, turn_url, turn_user, turn_cred, updated_at)
       VALUES ('main', '', $1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET pseudo = '', color = EXCLUDED.color,
         relay_url = EXCLUDED.relay_url, turn_url = EXCLUDED.turn_url,
         turn_user = EXCLUDED.turn_user, turn_cred = EXCLUDED.turn_cred,
         updated_at = EXCLUDED.updated_at`,
      [str(args.color, 16) || '#ff7a1a', str(args.relayUrl, 512),
       str(args.turnUrl, 512), str(args.turnUser, 256), str(args.turnCred, 256), Date.now()]);
    return { ok: true, error: null };
  },
  async leaveRoom(args) {
    let db;
    try { db = await ensureDb(); } catch { return { ok: true }; }
    const { roomHash } = await roomOf(db, args);
    await db.query('DELETE FROM peers WHERE id = $1 AND room_hash = $2', [str(args.peerId, 64), roomHash]);
    return { ok: true };
  },
};

// ------------------------------------------------------------------ front
function frontBuilt() {
  return fs.existsSync(path.join(DIST_DIR, 'index.html'));
}
// Bundle front réellement servi (ADR-0045) : asset JS référencé par
// index.html + version du service worker généré, exposés dans /health
// pour vérifier en production quel build tourne, sans deviner.
function frontBundleInfo() {
  try {
    const indexHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
    const bundle = /\.\/assets\/([^"]+\.js)"/.exec(indexHtml)?.[1] ?? null;
    const sw = buildServiceWorker(DIST_DIR);
    const swVersion = sw ? /const SW_VERSION = "([^"]+)"/.exec(sw)?.[1] ?? null : null;
    return { bundle, swVersion };
  } catch {
    return { bundle: null, swVersion: null };
  }
}
function tryBuildFront() {
  if (frontBuilt()) return true;
  if (!fs.existsSync(path.join(rootDir, 'node_modules'))) return false;
  console.log('[standalone] client/dist absent : tentative de build du front (bun run build:client)…');
  const res = spawnSync('bun', ['run', 'build:client'], { cwd: rootDir, stdio: 'inherit' });
  if (res.error || res.status !== 0) {
    console.error('[standalone] build automatique impossible (bun absent ou échec) : voir les instructions servies à /.');
    return false;
  }
  return frontBuilt();
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm', '.map': 'application/json',
};
function serveFront(req, res, pathname) {
  if (!frontBuilt()) {
    res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>Éditeur de map Unity WebXR VRChat — front à builder</title></head>
<body style="font-family:system-ui;background:#1e2126;color:#e8eaed;padding:2rem;max-width:44rem;margin:auto">
<h1>Le back tourne, le front n'est pas encore buildé</h1>
<p>Ce serveur unique sert déjà, sur ce même port : l'API des rooms
(<code>POST /actions</code>), le relais WebSocket (<code>/relay</code>) et
<code>/health</code>. Il manque le client buildé (<code>client/dist</code>).</p>
<p>Prérequis, une seule fois, à la racine du projet :</p>
<pre style="background:#14161a;padding:1rem;overflow:auto">bun install
bun run build:client</pre>
<p>Puis relance la commande unique :</p>
<pre style="background:#14161a;padding:1rem;overflow:auto">node server/standalone.mjs</pre>
<p>Ensuite, cette même commande suffit à chaque démarrage : front + back,
un seul port.</p></body></html>`);
  }
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.normalize(path.join(DIST_DIR, rel));
  if (file.startsWith(DIST_DIR) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    const ext = path.extname(file).toLowerCase();
    // PWA (ADR-0026) : manifest en no-cache (le service worker, servi
    // dynamiquement en /sw.js ci-dessus, aussi) — sinon version
    // périmée piégée ; les assets hashés restent immuables un an.
    const noCache = ext === '.html' || ext === '.webmanifest';
    res.writeHead(200, {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'cache-control': noCache ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    return fs.createReadStream(file).pipe(res);
  }
  // SPA : toute autre route GET sert l'éditeur.
  res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
  return fs.createReadStream(path.join(DIST_DIR, 'index.html')).pipe(res);
}

// ---------------------------------------------------------------- serveur
const relay = createRelay();
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://standalone');
  const pathname = decodeURIComponent(url.pathname);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');

  // PWA (ADR-0026) : service worker généré depuis client/dist (version
  // + précache), servi en no-cache pour qu'une mise à jour soit toujours
  // détectée. Aucun sw.js dans le dist (build espace hébergé : un seul
  // bundle JS) ; l'enregistrement côté client est standalone uniquement.
  if (pathname === '/sw.js' && req.method === 'GET') {
    const sw = buildServiceWorker(DIST_DIR);
    if (!sw) {
      res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
      return res.end('Service worker indisponible : front non buildé (bun run build:client).');
    }
    res.writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-cache',
      'service-worker-allowed': '/',
    });
    return res.end(sw);
  }

  if (pathname === '/health' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({
      ok: true, service: 'unity-vrc-webxr-standalone', front: frontBuilt(),
      frontBundle: frontBundleInfo(),
      database: dbStatus, ...(dbStatus === 'ok' ? {} : { databaseError: dbError }),
      docs: docsAvailable(DOCS_DIR),
      agents: {
        llms: fs.existsSync(path.join(DIST_DIR, 'llms.txt')),
        manifest: fs.existsSync(path.join(DIST_DIR, 'agent-manifest.json')),
        webmcpTools: 71, mcpLocal: 'node agents/mcp/server.mjs (repo, stdio)',
      },
      vscode: fs.existsSync(VSCODE_INDEX),
      ai: {
        geminiConfigured: Boolean(GEMINI_API_KEY), models: GEMINI_MODELS,
        selectableModels: GEMINI_SELECTABLE_MODELS,
        firstChunkTimeoutMs: GEMINI_FIRST_CHUNK_TIMEOUT_MS,
      },
      relay: relay.stats(), uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    }));
  }

  if (pathname === '/actions') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'POST attendu : {action, args}' }));
    }
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // On draine sans stocker (mémoire bornée) puis 413 JSON propre :
        // détruire la socket faisait répondre 502 au reverse-proxy.
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', async () => {
      if (tooLarge) {
        res.writeHead(413, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({
          error: `Corps de requête trop volumineux : ${size} octets (plafond ${MAX_BODY_BYTES} octets). Le projet reste ouvert dans l'éditeur ; exporte le zip/JSON pour le conserver.`,
        }));
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: 'corps JSON invalide' }));
      }
      const handler = actions[body?.action];
      if (!handler) {
        res.writeHead(404, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: `action inconnue : ${String(body?.action)}` }));
      }
      try {
        const data = await handler(body.args ?? {}, req);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data }));
      } catch (err) {
        const status = err instanceof BadArgs ? 400 : err instanceof DbUnavailable ? 503 : 500;
        if (status === 500) console.error('[standalone] erreur action', body.action, sanitizeDbError(err));
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'erreur serveur' }));
      }
    });
    return;
  }

  // Agent IA : statut (booléen, jamais la clé) + proxy Gemini en SSE.
  if (pathname === '/ai/status' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({
      geminiConfigured: Boolean(GEMINI_API_KEY), models: GEMINI_MODELS,
      selectableModels: GEMINI_SELECTABLE_MODELS,
      firstChunkTimeoutMs: GEMINI_FIRST_CHUNK_TIMEOUT_MS,
    }));
  }
  if (pathname === '/ai/chat') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'POST attendu : {messages}' }));
    }
    if (aiRateLimited(req.socket.remoteAddress ?? 'inconnue')) {
      res.writeHead(429, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        error: 'Trop de demandes IA depuis cette adresse : réessaie dans quelques minutes.',
      }));
    }
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 256 * 1024) { req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', async () => {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: 'corps JSON invalide' }));
      }
      const messages = validateAiMessages(body?.messages);
      if (!messages) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: 'messages invalides (liste de {role, content} attendue)' }));
      }
      // Modèle choisi (panneau IA du clone VS Code) : liste blanche
      // serveur uniquement ; absent = cascade par défaut de l'éditeur
      // (hélium -> flash lite). La clé reste côté serveur.
      const model = validateAiModel(body?.model);
      if (model === false) {
        res.writeHead(400, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({
          error: `modèle invalide (attendu : un de ${GEMINI_SELECTABLE_MODELS.join(', ')}, ou aucun)`,
        }));
      }
      // Streaming SSE sans buffering : en-têtes anti-buffering pour le
      // reverse-proxy (alwaysdata/nginx), en-têtes envoyés tout de
      // suite, socket sans délai, et heartbeat en commentaire SSE pour
      // garder le flux ouvert pendant que le modèle réfléchit. Chaque
      // morceau est écrit dès son arrivée (res.write immédiat).
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.flushHeaders();
      req.socket.setNoDelay(true);
      const abort = new AbortController();
      // Déconnexion du client = fermeture de la RÉPONSE avant sa fin.
      // Surtout pas req.on('close') : sous Node, l'événement 'close' de
      // la requête entrante se déclenche dès le corps entièrement lu
      // (quelques ms après 'end'), pas à la déconnexion — l'écouter ici
      // abortait l'appel Gemini immédiatement, et le client ne recevait
      // que l'événement model avant une fermeture sans delta ni done
      // (bug production 2026-12-27, reproduit en local).
      res.on('close', () => { if (!res.writableEnded) abort.abort(); });
      const emit = (event) => {
        if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
      };
      const heartbeat = setInterval(() => {
        if (!res.writableEnded) res.write(': heartbeat\n\n');
      }, 10_000);
      heartbeat.unref?.();
      try {
        await geminiChat(messages, emit, abort.signal, { model });
      } catch (err) {
        // Jamais de fermeture silencieuse : toute défaillance inattendue
        // du proxy devient un événement error lisible côté client.
        if (!abort.signal.aborted) {
          emit({
            type: 'error',
            code: 'proxy_error',
            message: 'Le proxy Gemini du serveur a échoué de façon inattendue. Réessaie ta demande.',
            detail: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        clearInterval(heartbeat);
      }
      if (!res.writableEnded) res.end();
    });
    return;
  }

  // Clone de VS Code : /vscode -> /vscode/ (query ?session=… conservée),
  // puis le fichier unique du clone et ses déclarations de types Udon#.
  // Aucun autre fichier de vscode/ n'est servi (le README du dossier
  // reste dans le repo).
  if (pathname === '/vscode/udon.d.ts' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!fs.existsSync(VSCODE_UDON_DTS)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? undefined
        : 'Déclarations de types Udon# absentes de ce déploiement (vscode/udon.d.ts manquant).\n');
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(VSCODE_UDON_DTS).pipe(res);
  }
  if (pathname === '/vscode/UdonSharp.cs' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!fs.existsSync(VSCODE_UDON_CS)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? undefined
        : 'Définitions C# Udon# absentes de ce déploiement (vscode/UdonSharp.cs manquant).\n');
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(VSCODE_UDON_CS).pipe(res);
  }
  if (pathname === '/vscode' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(302, { location: `/vscode/${url.search}` });
    return res.end();
  }
  if ((pathname === '/vscode/' || pathname === '/vscode/index.html')
    && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!fs.existsSync(VSCODE_INDEX)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? undefined
        : 'Clone VS Code absent de ce déploiement (vscode/index.html manquant).\n');
    }
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(VSCODE_INDEX).pipe(res);
  }

  // Documentation utilisateur publique : /docs + pages en liste blanche.
  if (serveDocs(req, res, pathname, DOCS_DIR)) return;

  // Garde-fou specs/ADR : ces documents internes (repo uniquement) ne sont
  // servis sous AUCUNE route. Sans ce refus explicite, le repli SPA
  // ci-dessous répondrait l'éditeur en 200 sur ces chemins ; on veut un
  // 404 clair, y compris pour tout .md demandé hors de /docs.
  if (
    pathname === '/specs' || pathname.startsWith('/specs/')
    || pathname === '/adr' || pathname.startsWith('/adr/')
    || pathname.endsWith('.md')
  ) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end(req.method === 'HEAD' ? undefined : 'Introuvable.\n');
  }

  if (req.method === 'GET' || req.method === 'HEAD') return serveFront(req, res, pathname);
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Introuvable.\n');
});

server.on('upgrade', (req, socket) => {
  const pathname = new URL(req.url ?? '/', 'http://standalone').pathname;
  if (pathname === '/relay' || pathname === '/relay/') return relay.handleUpgrade(req, socket);
  socket.destroy();
});

tryBuildFront();
void initDb();
server.listen(PORT, HOST, () => {
  console.log(`[standalone] front + back sur UN seul port : http://${HOST}:${PORT}/`);
  console.log(`[standalone]   front  : ${frontBuilt() ? 'éditeur servi à /' : 'client/dist absent, instructions servies à / (bun install && bun run build:client, une fois)'}`);
  console.log('[standalone]   back   : POST /actions (rooms, signalisation intégrée, workspace local) — PostgreSQL via DATABASE_URL');
  console.log(`[standalone]   relais : ws://${HOST}:${PORT}/relay (signalisation WebRTC, même port)`);
  console.log(`[standalone]   docs   : http://${HOST}:${PORT}/docs (documentation utilisateur${docsAvailable(DOCS_DIR) ? '' : ' — docs/utilisateur absent, /docs répondra 404'} ; specs/ADR du repo jamais servis)`);
  console.log(`[standalone]   vscode : http://${HOST}:${PORT}/vscode/ (clone de VS Code Monaco, scripts du projet via le bouton « Ouvrir dans VSCode »${fs.existsSync(VSCODE_INDEX) ? '' : ' — vscode/index.html absent, /vscode répondra 404'})`);
  console.log(`[standalone]   ia     : POST /ai/chat (proxy Gemini streaming, modèles ${GEMINI_MODELS.join(' -> ')} ; clé GEMINI_API_KEY ${GEMINI_API_KEY ? 'configurée côté serveur' : 'ABSENTE : repli Gemini désactivé, message clair dans l\'éditeur'})`);
  console.log(`[standalone]   santé  : http://${HOST}:${PORT}/health`);
  console.log('[standalone]   propriétaire = accès loopback direct (sans reverse-proxy) ; tout visiteur distant est invité, sans accès aux préférences/TURN.');
});
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`[standalone] ${sig}, arrêt propre`);
    relay.close();
    void pool?.end().catch(() => undefined);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
