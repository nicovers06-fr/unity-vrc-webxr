// Relais WebSocket de signalisation WebRTC — lanceur autonome (relais seul).
//
// Pour lancer le FRONT + le BACK complet sur un seul port, c'est
// server/standalone.mjs (à la racine du projet) :
//     node server/standalone.mjs
// Ce fichier-ci ne lance que le relais, comme avant (service systemd de
// install.sh, hébergement du seul relais derrière un reverse-proxy…).
// La logique du relais est partagée : voir relay.mjs, même dossier.
//
// Zéro dépendance (Node >= 18). PORT (défaut 18765) et HOST (défaut
// 127.0.0.1) viennent de l'environnement ou du fichier .env à la racine
// du projet (../../.env) s'il existe.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRelay, loadDotEnv } from './relay.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv(path.join(here, '..', '..', '.env'));

const PORT = Number(process.env.PORT || 18765);
const HOST = process.env.HOST || '127.0.0.1';
const startedAt = Date.now();
const relay = createRelay();

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    const { rooms, peers } = relay.stats();
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'vrchat-map-editor-relay', rooms, peers, uptimeSec: Math.floor((Date.now() - startedAt) / 1000) }));
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Relais de signalisation WebRTC — Éditeur de map Unity WebXR / VRChat.\nConnecte-toi en WebSocket, premier message : {"type":"join","room":"...","code":"...","pseudo":"..."}\nSanté : /health\nFront + back sur un seul port : node server/standalone.mjs (racine du projet).\n');
});

server.on('upgrade', (req, socket) => relay.handleUpgrade(req, socket));
server.listen(PORT, HOST, () => console.log(`[relay] écoute sur ws://${HOST}:${PORT} (santé : http://${HOST}:${PORT}/health)`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { console.log(`[relay] ${sig}, arrêt propre`); relay.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
