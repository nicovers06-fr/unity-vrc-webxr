// Test du relais seul : 2 joueurs même room+code, signal relayé (protocole
// historique "data" ET protocole éditeur "payload" + peerId fourni),
// mauvais code isolé. Nécessite Node >= 22 (WebSocket global côté test) ;
// le serveur lui-même tourne sous Node >= 18.
import { spawn } from 'node:child_process';
const PORT = 18799;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url).pathname, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/relay`);
  const queue = [], waiters = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.type === 'peers') { client.lastPeers = m.peers; return; } // format éditeur, vérifié à part
    (waiters.shift() ?? (x => queue.push(x)))(m);
  });
  return { ws, next: () => queue.length ? Promise.resolve(queue.shift()) : new Promise(r => waiters.push(r)),
           send: o => ws.send(JSON.stringify(o)),
           open: () => new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); }) };
}
let failed = false;
const check = (name, cond) => { console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${name}`); if (!cond) failed = true; };
try {
  await wait(600);
  const health = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
  check('health ok', health.ok === true);
  const a = client(), b = client(), intrus = client();
  await Promise.all([a.open(), b.open(), intrus.open()]);
  // A rejoint comme l'éditeur : peerId + color fournis, room = code.
  a.send({ type: 'join', room: 'MAP-TEST-0001', code: 'MAP-TEST-0001', pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a' });
  const wa = await a.next();
  check('A welcome, room vide, peerId respecté', wa.type === 'welcome' && wa.peers.length === 0 && wa.peerId === 'peer-aaaa');
  b.send({ type: 'join', room: 'MAP-TEST-0001', code: 'MAP-TEST-0001', pseudo: 'Ruby', peerId: 'peer-bbbb', color: '#2dd4ee' });
  const wb = await b.next();
  check('B voit A SANS son pseudo (aucun pseudo reçu)', wb.peers.length === 1 && wb.peers[0].peerId === 'peer-aaaa' && !('pseudo' in wb.peers[0]) && !('pseudo' in wb));
  const joined = await a.next();
  check('A notifié de l\'arrivée, sans pseudo', joined.type === 'peer-joined' && joined.peerId === 'peer-bbbb' && !('pseudo' in joined));
  await wait(150);
  check('liste peers format éditeur reçue (id/color, aucun pseudo)', Array.isArray(client.lastPeers)
    && client.lastPeers.length === 2
    && client.lastPeers.every(p => !('pseudo' in p))
    && client.lastPeers.some(p => p.id === 'peer-aaaa' && p.color === '#ff7a1a'));
  // Protocole éditeur : payload
  a.send({ type: 'signal', room: 'MAP-TEST-0001', from: 'peer-aaaa', to: 'peer-bbbb', payload: { kind: 'sdp', sdp: 'fake-offer' } });
  const sig = await b.next();
  check('signal payload relayé A -> B, sans pseudo', sig.type === 'signal' && sig.from === 'peer-aaaa' && sig.payload.sdp === 'fake-offer' && !('pseudo' in sig));
  // Ancien protocole : data
  b.send({ type: 'signal', to: 'peer-aaaa', data: { kind: 'answer', sdp: 'fake-answer' } });
  const sig2 = await a.next();
  check('signal data relayé B -> A', sig2.type === 'signal' && sig2.from === 'peer-bbbb' && sig2.data.sdp === 'fake-answer');
  intrus.send({ type: 'join', room: 'map-test', code: 'MAUVAIS', pseudo: 'Intrus' });
  const wi = await intrus.next();
  check('mauvais code = room isolée vide', wi.type === 'welcome' && wi.peers.length === 0);
  b.ws.close();
  const left = await a.next();
  check('A notifié du départ, sans pseudo', left.type === 'peer-left' && !('pseudo' in left));
  a.ws.close(); intrus.ws.close();
} catch (e) { console.error('ERREUR', e); failed = true; }
srv.kill('SIGTERM');
await wait(300);
process.exit(failed ? 1 : 0);
