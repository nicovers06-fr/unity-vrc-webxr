// Test du relais : 2 joueurs même room+code, signal relayé, mauvais code isolé.
import { spawn } from 'node:child_process';
const PORT = 18799;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url).pathname, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  const queue = [], waiters = [];
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); (waiters.shift() ?? (x => queue.push(x)))(m); });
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
  a.send({ type: 'join', room: 'map-test', code: 'SECRET1', pseudo: 'Nico' });
  const wa = await a.next();
  check('A welcome, room vide', wa.type === 'welcome' && wa.peers.length === 0);
  b.send({ type: 'join', room: 'map-test', code: 'SECRET1', pseudo: 'Ruby' });
  const wb = await b.next();
  check('B voit A avec son pseudo', wb.peers.length === 1 && wb.peers[0].pseudo === 'Nico');
  const joined = await a.next();
  check('A notifié de Ruby', joined.type === 'peer-joined' && joined.pseudo === 'Ruby');
  a.send({ type: 'signal', to: wb.peerId, data: { kind: 'offer', sdp: 'fake-sdp' } });
  const sig = await b.next();
  check('offer relayée A -> B', sig.type === 'signal' && sig.from === wa.peerId && sig.data.sdp === 'fake-sdp');
  intrus.send({ type: 'join', room: 'map-test', code: 'MAUVAIS', pseudo: 'Intrus' });
  const wi = await intrus.next();
  check('mauvais code = room isolée vide', wi.type === 'welcome' && wi.peers.length === 0);
  b.ws.close();
  const left = await a.next();
  check('A notifié du départ de Ruby', left.type === 'peer-left');
  a.ws.close(); intrus.ws.close();
} catch (e) { console.error('ERREUR', e); failed = true; }
srv.kill('SIGTERM');
await wait(300);
process.exit(failed ? 1 : 0);
