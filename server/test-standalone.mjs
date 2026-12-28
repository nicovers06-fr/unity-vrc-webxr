// Test du serveur auto-hébergé : FRONT + BACK sur UN port, base PostgreSQL.
//
//   node server/test-standalone.mjs
//
// Sans PostgreSQL disponible, le test vérifie le mode dégradé honnête :
//   1. DATABASE_URL absent  -> /health database:"absent", front servi,
//      loadServerConfig invité, createRoom = erreur claire en français (503),
//      relais WebSocket /relay fonctionnel, le tout sur le même port.
//      Documentation : /docs + pages liées en 200 (rendu et .md brut),
//      specs fonctionnelles et ADR du repo en 404 sous toutes leurs URL.
//   2. DATABASE_URL invalide -> /health database:"erreur" sans jamais
//      exposer le mot de passe, front toujours servi.
// Avec un vrai PostgreSQL (le tien, ou `docker compose up -d`) :
//
//   TEST_DATABASE_URL=postgres://unity_vrc:unity_vrc@localhost:5432/unity_vrc_webxr \
//     node server/test-standalone.mjs
//
// ajoute le bout en bout complet : createRoom/joinRoom/heartbeat/
// postSignal/pollSignals/saveScene/getScene, configuration propriétaire
// vs invité via reverse-proxy (TURN jamais exposé), migration unique de
// l'ancien solo serveur puis purge, et le scénario 1 projet par room :
// room A nommée/modifiée, ancien solo intact jusqu'à purge, room B
// différente, retour dans A = son projet retrouvé.
// Nécessite Node >= 22 (WebSocket + fetch globaux côté test) ; le serveur
// lui-même tourne sous Node >= 18 (+ pilote pg installé).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 18798;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failed = true;
};

function startServer(extraEnv) {
  const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', ...extraEnv };
  if (!('DATABASE_URL' in extraEnv)) delete env.DATABASE_URL;
  if (!('GEMINI_API_KEY' in extraEnv)) delete env.GEMINI_API_KEY;
  if (!('GEMINI_INTERACTIONS_URL' in extraEnv)) delete env.GEMINI_INTERACTIONS_URL;
  const srv = spawn(process.execPath, ['server/standalone.mjs'], {
    cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.log = '';
  srv.stdout.on('data', (d) => { srv.log += d; });
  srv.stderr.on('data', (d) => { srv.log += d; });
  return srv;
}
async function waitHealth(srv) {
  for (let i = 0; i < 80; i++) {
    try { return await (await fetch(`${BASE}/health`)).json(); } catch { await wait(400); }
  }
  throw new Error('serveur injoignable\n' + srv.log);
}
async function actionRaw(name, args, headers = {}) {
  const res = await fetch(`${BASE}/actions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ action: name, args }),
  });
  return { status: res.status, body: await res.json() };
}
async function action(name, args, headers = {}) {
  const { status, body } = await actionRaw(name, args, headers);
  if (status !== 200 || body.error) throw new Error(`${name}: HTTP ${status} ${body.error ?? ''}`);
  return body.data;
}
function wsClient() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/relay`);
  const queue = [], waiters = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    (waiters.shift() ?? ((x) => queue.push(x)))(m);
  });
  const next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r)));
  return {
    ws,
    nextOfType: async (type) => { for (;;) { const m = await next(); if (m.type === type) return m; } },
    send: (o) => ws.send(JSON.stringify(o)),
    open: () => new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); }),
  };
}
async function checkFront(health) {
  const res = await fetch(`${BASE}/`);
  const html = await res.text();
  if (health.front) {
    check('GET / sert le front buildé (éditeur)', res.status === 200
      && html.includes('Éditeur de map Unity WebXR VRChat'));
    // Logo + méta-données / Open Graph (ADR-0017) : balises complètes dans
    // le HTML servi, assets publics à URL stable servis en 200.
    check('GET / porte les méta-données et Open Graph complets',
      html.includes('name="description"') && html.includes('name="theme-color" content="#18141c"')
      && html.includes('rel="icon"') && /favicon[^"]*\.png/.test(html)
      && html.includes('rel="apple-touch-icon"') && /apple-touch-icon[^"]*\.png/.test(html)
      && html.includes('rel="manifest"') && /manifest[^"]*\.webmanifest/.test(html)
      && html.includes('property="og:title"') && html.includes('property="og:description"')
      && html.includes('property="og:type" content="website"')
      && html.includes('property="og:url" content="https://unity-multi-vrc.nicovers06.fr/"')
      && html.includes('property="og:image" content="https://unity-multi-vrc.nicovers06.fr/og-image.png"')
      && html.includes('name="twitter:card" content="summary_large_image"')
      && html.includes('name="twitter:image" content="https://unity-multi-vrc.nicovers06.fr/og-image.png"'));
    // PNG décodés au build depuis client/public-assets/*.png.b64 (aucun
    // binaire dans le repo) : 200 image/png à la racine (URLs stables
    // favicon/logo/OG) et sous /assets/ (chemins relatifs de l'éditeur).
    for (const assetPath of ['/favicon.png', '/favicon-32.png', '/apple-touch-icon.png',
      '/icon-192.png', '/icon-512.png', '/logo.png', '/og-image.png', '/manifest.webmanifest',
      '/assets/favicon.png', '/assets/logo.png', '/assets/manifest.webmanifest']) {
      const assetRes = await fetch(`${BASE}${assetPath}`);
      const body = Buffer.from(await assetRes.arrayBuffer());
      const isPng = body.length > 8 && body[0] === 0x89 && body[1] === 0x50;
      const contentType = assetRes.headers.get('content-type') ?? '';
      check(`GET ${assetPath} servi en 200 (${assetPath.endsWith('.png') ? 'image/png' : 'manifest'})`,
        assetRes.status === 200 && (assetPath.endsWith('.png')
          ? isPng && contentType.includes('image/png')
          : body.toString('utf8').includes('"short_name"')),
        `HTTP ${assetRes.status} ${contentType}`);
    }
    // PWA (ADR-0026) : manifest installable (overlay puis standalone),
    // service worker à la racine avec version/précache injectés, les
    // deux en no-cache (aucun piège de version périmée), bypass API.
    const manifestRes = await fetch(`${BASE}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    check('GET /manifest.webmanifest installable (display_override overlay puis standalone, no-cache)',
      manifestRes.status === 200
      && JSON.stringify(manifest.display_override) === JSON.stringify(['window-controls-overlay', 'standalone'])
      && manifest.display === 'standalone'
      && Array.isArray(manifest.icons) && manifest.icons.length >= 2
      && Array.isArray(manifest.shortcuts) && manifest.shortcuts.length === 3
      && Array.isArray(manifest.file_handlers)
      && (manifestRes.headers.get('cache-control') ?? '').includes('no-cache'),
      `HTTP ${manifestRes.status} ${manifestRes.headers.get('cache-control')}`);
    const swRes = await fetch(`${BASE}/sw.js`);
    const swText = await swRes.text();
    check('GET /sw.js service worker versionné, précache interface, bypass /actions, no-cache',
      swRes.status === 200
      && (swRes.headers.get('content-type') ?? '').includes('javascript')
      && (swRes.headers.get('cache-control') ?? '').includes('no-cache')
      && !swText.includes('__SW_VERSION__') && !swText.includes('__PRECACHE_URLS__')
      && swText.includes('unity-vrc-editor-') && swText.includes('"./index.html"')
      && swText.includes('"/actions"') && swText.includes('"/ai/"')
      && swText.includes('"SKIP_WAITING"'),
      `HTTP ${swRes.status} ${swRes.headers.get('cache-control')}`);
    const asset = html.match(/(?:src|href)="(\.\/assets\/[^"]+|\/assets\/[^"]+)"/)?.[1];
    if (asset) {
      const assetRes = await fetch(new URL(asset, `${BASE}/`));
      check('asset du front servi sur le même port', assetRes.status === 200, asset);
    }
  } else {
    check('GET / sans dist sert les instructions de build', res.status === 503
      && html.includes('bun run build:client'));
  }
}
// Documentation : /docs sert la doc utilisateur (rendue + Markdown brut),
// et les specs fonctionnelles / ADR du repo restent inaccessibles (404)
// sous toutes leurs formes d'URL. Ce contrôle tourne sans base : la doc
// ne dépend pas de PostgreSQL.
async function checkDocs(health) {
  check('/health docs: true (documentation utilisateur présente)', health.docs === true,
    JSON.stringify(health));
  const index = await fetch(`${BASE}/docs`);
  const indexHtml = await index.text();
  check('GET /docs sert la documentation rendue (200 + navigation)',
    index.status === 200 && indexHtml.includes('/docs/demarrage') && indexHtml.includes('<h1'),
    `HTTP ${index.status}`);
  check('GET /docs porte logo, favicon et Open Graph (ADR-0017)',
    indexHtml.includes('src="/logo.png"') && indexHtml.includes('href="/favicon.png"')
    && indexHtml.includes('name="theme-color" content="#18141c"')
    && indexHtml.includes('property="og:url" content="https://unity-multi-vrc.nicovers06.fr/docs"')
    && indexHtml.includes('property="og:image" content="https://unity-multi-vrc.nicovers06.fr/og-image.png"')
    && indexHtml.includes('name="twitter:card" content="summary_large_image"'));
  const page = await fetch(`${BASE}/docs/demarrage`);
  const pageHtml = await page.text();
  check('GET /docs/demarrage page liée rendue (200)',
    page.status === 200 && pageHtml.includes('<h1'), `HTTP ${page.status}`);
  const raw = await fetch(`${BASE}/docs/demarrage.md`);
  const rawText = await raw.text();
  check('GET /docs/demarrage.md Markdown brut (200)',
    raw.status === 200 && (raw.headers.get('content-type') ?? '').includes('text/markdown')
      && rawText.startsWith('#'),
    `HTTP ${raw.status} ${raw.headers.get('content-type')}`);
  // Agentification : page doc agents + découverte llms/manifeste.
  const agentsPage = await fetch(`${BASE}/docs/agents`);
  const agentsHtml = await agentsPage.text();
  check('GET /docs/agents page orchestrateurs rendue (200, Claude/Codex/OpenClaw)',
    agentsPage.status === 200 && agentsHtml.includes('OpenClaw')
      && agentsHtml.includes('Claude Code') && agentsHtml.includes('Codex'),
    `HTTP ${agentsPage.status}`);
  if (health.front) {
    const llms = await fetch(`${BASE}/llms.txt`);
    const llmsText = await llms.text();
    check('GET /llms.txt découverte agents (200, sans specs/ADR)',
      llms.status === 200 && llmsText.includes('WebMCP')
        && !llmsText.includes('docs/specs') && !llmsText.includes('docs/adr'),
      `HTTP ${llms.status}`);
    const manifestRes = await fetch(`${BASE}/agent-manifest.json`);
    const manifest = await manifestRes.json().catch(() => null);
    check('GET /agent-manifest.json compteurs 71/42/42/9',
      manifestRes.status === 200 && manifest?.counters?.webmcpTools === 71
        && manifest?.counters?.readyToPlace === 42
        && manifest?.counters?.components === 42
        && manifest?.counters?.sdkPrefabs === 9,
      `HTTP ${manifestRes.status}`);
    check('/health agents llms+manifest présents',
      health.agents?.llms === true && health.agents?.manifest === true,
      JSON.stringify(health.agents));
  }
  // Non-exposition des documents internes : specs + ADR, toutes formes.
  for (const forbidden of [
    '/docs/specs', '/docs/adr', '/docs/specs/', '/docs/adr/',
    '/docs/specs/README.md', '/docs/adr/README.md',
    '/specs', '/adr', '/specs/README.md', '/adr/README.md',
    '/docs/%2e%2e%2fspecs%2fREADME.md', '/docs/..%2fadr%2fREADME.md',
    '/README.md', '/docs/page-inexistante',
  ]) {
    const res = await fetch(`${BASE}${forbidden}`);
    const body = await res.text();
    check(`GET ${forbidden} = 404 (specs/ADR jamais servis)`,
      res.status === 404 && !body.includes('ADR') && !body.includes('Spécification'),
      `HTTP ${res.status}`);
  }
}
// Clone de VS Code : servi sur /vscode (même origine que l'éditeur),
// redirection /vscode -> /vscode/ avec query de session conservée,
// déclarations de types Udon# servies, et aucun autre fichier du
// dossier vscode/ exposé.
async function checkVsCode(health) {
  check('/health vscode: true (clone VS Code présent)', health.vscode === true,
    JSON.stringify(health));
  const redirect = await fetch(`${BASE}/vscode?session=test-session`, { redirect: 'manual' });
  check('GET /vscode redirige vers /vscode/ (session conservée)',
    redirect.status === 302 && redirect.headers.get('location') === '/vscode/?session=test-session',
    `HTTP ${redirect.status} -> ${redirect.headers.get('location')}`);
  const page = await fetch(`${BASE}/vscode/`);
  const html = await page.text();
  check('GET /vscode/ sert le clone Monaco (200 + intégration éditeur)',
    page.status === 200 && html.includes('Clone de VS Code')
      && html.includes('monaco-editor') && html.includes('unity-vrc-webxr:vscode-sessions')
      && html.includes('vscode-scripts-updated')
      && html.includes('UDON_TYPES_LIB')
      && html.includes("addTypeLib(udonTypesContent(), 'file:///types/udon.d.ts', false, true)")
      && html.includes('UDON_CSHARP_LIB')
      && html.includes('UDON_CSHARP_CATALOG')
      && html.includes("registerCompletionItemProvider('csharp'")
      && html.includes("registerHoverProvider('csharp'")
      && html.includes("registerSignatureHelpProvider('csharp'")
      && html.includes("registerDefinitionProvider('csharp'")
      && html.includes('monaco.editor.registerEditorOpener({')
      && html.includes('declare class UdonSharpBehaviour')
      && html.includes('public abstract class UdonSharpBehaviour'),
    `HTTP ${page.status}, ${html.length} caractères`);
  const dts = await fetch(`${BASE}/vscode/udon.d.ts`);
  const dtsBody = await dts.text();
  check('GET /vscode/udon.d.ts sert les déclarations Udon# (200)',
    dts.status === 200 && dtsBody.includes('declare class UdonSharpBehaviour')
      && dtsBody.includes('declare class Networking')
      && dtsBody.includes('declare type int = number;'),
    `HTTP ${dts.status}, ${dtsBody.length} caractères`);
  const cs = await fetch(`${BASE}/vscode/UdonSharp.cs`);
  const csBody = await cs.text();
  check('GET /vscode/UdonSharp.cs sert les stubs C# Udon# (200)',
    cs.status === 200 && csBody.includes('public abstract class UdonSharpBehaviour')
      && csBody.includes('namespace VRC.SDKBase')
      && csBody.includes('public sealed class UdonSyncedAttribute')
      && csBody.includes('out RaycastHit hitInfo'),
    `HTTP ${cs.status}, ${csBody.length} caractères`);
  const readme = await fetch(`${BASE}/vscode/README.md`);
  check('GET /vscode/README.md = 404 (README repo uniquement)',
    readme.status === 404, `HTTP ${readme.status}`);
}
async function checkRelay(code) {
  const a = wsClient(), b = wsClient();
  await Promise.all([a.open(), b.open()]);
  a.send({ type: 'join', room: code, code, pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a' });
  const wa = await a.nextOfType('welcome');
  check('WS /relay join A (peerId respecté)', wa.peerId === 'peer-aaaa');
  b.send({ type: 'join', room: code, code, pseudo: 'Ruby', peerId: 'peer-bbbb', color: '#2dd4ee' });
  const peersMsg = await b.nextOfType('peers');
  check('WS /relay liste peers format éditeur, aucun pseudo reçu', peersMsg.peers.length === 2
    && peersMsg.peers.every((p) => !('pseudo' in p))
    && peersMsg.peers.some((p) => p.id === 'peer-aaaa'));
  a.send({ type: 'signal', room: code, from: 'peer-aaaa', to: 'peer-bbbb', payload: { kind: 'sdp', sdp: 'fake-offer' } });
  const sig = await b.nextOfType('signal');
  check('WS /relay signal A -> B (payload, sans pseudo)', sig.from === 'peer-aaaa' && sig.payload.sdp === 'fake-offer' && !('pseudo' in sig));
  a.ws.close(); b.ws.close();
}

// Parité des deux systèmes de migrations parallèles : SQLite (drizzle/,
// espace Muse) et PostgreSQL (server/postgres/migrations/, standalone),
// même numérotation. On rejoue les CREATE/DROP TABLE des deux jeux et on
// compare les tables et colonnes finales.
function finalSchema(dir) {
  const tables = new Map();
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8')
      .replace(/--.*$/gm, '')
      .replace(/-->\s*statement-breakpoint/g, '');
    for (const m of sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+(\w+)\s*\(([\s\S]*?)\);/g)) {
      const columns = m[2].split('\n')
        .map((line) => line.trim().replace(/,$/, ''))
        .filter(Boolean)
        .map((line) => line.split(/\s+/)[0])
        .filter((name) => !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)$/i.test(name));
      tables.set(m[1], columns);
    }
    for (const m of sql.matchAll(/DROP TABLE(?:\s+IF EXISTS)?\s+(\w+)\s*;/g)) tables.delete(m[1]);
    for (const m of sql.matchAll(/ALTER TABLE\s+(\w+)\s+ADD COLUMN\s+(\w+)/g)) {
      const columns = tables.get(m[1]);
      if (columns && !columns.includes(m[2])) columns.push(m[2]);
    }
  }
  return { files, tables };
}
const sqlite = finalSchema(path.join(root, 'drizzle'));
const postgres = finalSchema(path.join(root, 'server', 'postgres', 'migrations'));
check('migrations parallèles : même numérotation SQLite/PostgreSQL',
  JSON.stringify(sqlite.files.map((f) => f.slice(0, 4)))
    === JSON.stringify(postgres.files.map((f) => f.slice(0, 4))),
  `sqlite ${sqlite.files.join(', ')} | postgres ${postgres.files.join(', ')}`);
for (const table of ['rooms', 'peers', 'signals', 'workspace_state']) {
  check(`parité table ${table} (colonnes identiques)`,
    JSON.stringify(sqlite.tables.get(table)) === JSON.stringify(postgres.tables.get(table)),
    `sqlite [${sqlite.tables.get(table)}] | postgres [${postgres.tables.get(table)}]`);
}
check('parité complète : aucun écart de tables',
  JSON.stringify([...sqlite.tables.keys()].sort()) === JSON.stringify([...postgres.tables.keys()].sort()));

try {
  // --- 1. Sans DATABASE_URL : dégradé clair, front + relais actifs.
  let srv = startServer({});
  let health = await waitHealth(srv);
  check('sans DATABASE_URL : /health database absent', health.ok === true && health.database === 'absent',
    JSON.stringify(health));
  await checkFront(health);
  await checkDocs(health);
  await checkVsCode(health);
  const wsGuest = await action('loadServerConfig', {});
  check('sans base : loadServerConfig invité standalone (éditeur ouvrable en solo)',
    wsGuest.isOwner === false && wsGuest.standalone === true);
  const noDb = await actionRaw('createRoom', { pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a', sceneJson: '{}' });
  check('sans base : createRoom = 503 erreur claire en français',
    noDb.status === 503 && /DATABASE_URL/.test(noDb.body.error ?? ''), noDb.body.error);
  // Gros projet (bug 2026-12-28 : import 220 objets/22 scripts -> 502) :
  // un corps de 2 Mio n'est plus détruit (ancien plafond 1 Mio), et un
  // corps au-delà de 32 Mio reçoit un 413 JSON français propre.
  const bigScene = JSON.stringify({ name: 'Gros projet', objects: [], padding: 'x'.repeat(2 * 1024 * 1024) });
  const bigSave = await actionRaw('createRoom', {
    pseudo: 'Nico', peerId: 'peer-big', color: '#ff7a1a',
    sceneJson: bigScene, prefabsJson: '[]', blueprintId: '',
  });
  check('gros projet room : corps 2 Mio accepté (503 sans base en JSON, pas de connexion détruite/502)',
    bigSave.status === 503 && /DATABASE_URL/.test(bigSave.body.error ?? ''),
    `HTTP ${bigSave.status} ${JSON.stringify(bigSave.body).slice(0, 160)}`);
  const hugeRes = await fetch(`${BASE}/actions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'createRoom', args: { pseudo: 'Nico', peerId: 'peer-big', color: '#ff7a1a', sceneJson: 'y'.repeat(33 * 1024 * 1024) } }),
  });
  const hugeBody = await hugeRes.json();
  check('corps > 32 Mio : 413 JSON français (jamais de socket détruite)',
    hugeRes.status === 413 && /trop volumineux/.test(hugeBody.error ?? ''),
    `HTTP ${hugeRes.status} ${hugeBody.error ?? ''}`);
  const soloSave = await actionRaw('saveProject', { sceneJson: '{}' });
  check('solo local : action saveProject absente du serveur (aucun envoi solo possible)',
    soloSave.status === 404 && /action inconnue/.test(soloSave.body.error ?? ''),
    `HTTP ${soloSave.status} ${soloSave.body.error ?? ''}`);
  // Agent IA sans clé : statut booléen, flux SSE d'erreur française,
  // aucune clé dans les réponses.
  const aiStatus = await (await fetch(`${BASE}/ai/status`)).json();
  check('IA : /ai/status sans clé (cascade directe helium -> flash-lite, timeout premier morceau 10 s)',
    aiStatus.geminiConfigured === false
    && JSON.stringify(aiStatus.models) === JSON.stringify(
      ['gemini-4-helium', 'gemini-3.5-flash-lite'])
    && aiStatus.firstChunkTimeoutMs === 10_000
    && JSON.stringify(aiStatus.selectableModels) === JSON.stringify(
      ['gemini-4-hydrogen', 'gemini-4-helium', 'gemini-3.5-flash-lite']),
    JSON.stringify(aiStatus));
  check('IA : /health annonce le repli Gemini non configuré, même cascade et timeout',
    health.ai?.geminiConfigured === false
    && JSON.stringify(health.ai?.models) === JSON.stringify(
      ['gemini-4-helium', 'gemini-3.5-flash-lite'])
    && health.ai?.firstChunkTimeoutMs === 10_000,
    JSON.stringify(health.ai));
  const aiChat = await fetch(`${BASE}/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'salut' }] }),
  });
  const aiBody = await aiChat.text();
  check('IA : /ai/chat sans clé = SSE erreur no_api_key en français',
    aiChat.status === 200 && /text\/event-stream/.test(aiChat.headers.get('content-type') ?? '')
    && aiBody.includes('no_api_key') && aiBody.includes('GEMINI_API_KEY'),
    aiBody.slice(0, 200));
  check('IA : /ai/chat SSE anti-buffering (x-accel-buffering no, no-transform)',
    aiChat.headers.get('x-accel-buffering') === 'no'
    && /no-transform/.test(aiChat.headers.get('cache-control') ?? ''),
    JSON.stringify(Object.fromEntries(aiChat.headers)));
  const aiBad = await fetch(`${BASE}/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: 'pas une liste' }),
  });
  check('IA : /ai/chat messages invalides = 400', aiBad.status === 400);
  const aiBadModel = await fetch(`${BASE}/ai/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'salut' }],
      model: 'gemini-9-ultra',
    }),
  });
  const aiBadModelBody = await aiBadModel.text();
  check('IA : /ai/chat modèle hors liste blanche = 400 + liste attendue',
    aiBadModel.status === 400 && aiBadModelBody.includes('gemini-4-hydrogen'),
    aiBadModelBody.slice(0, 200));
  await checkRelay('MAP-TEST-0001');
  srv.kill('SIGTERM'); await wait(500);

  // --- 1bis. Agent IA AVEC clé, faux upstream Gemini LENT (régression
  // bug production 2026-12-27 « flux SSE fermé sans delta ni done » :
  // le standalone écoutait req.on('close'), qui sous Node se déclenche
  // dès le corps de requête lu — l'appel Gemini était aborté en
  // quelques ms et le client ne recevait que l'événement model).
  // Ici l'upstream met 400 ms à répondre : le flux client doit quand
  // même contenir model + delta + done. Helium est rejeté en 404 par
  // le faux upstream (modèle inconnu) : cascade vers le backup, qui
  // streame au format officiel Interactions.
  {
    const upstreamCalls = [];
    const upstream = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        upstreamCalls.push({ url: req.url, headers: req.headers, body });
        setTimeout(() => {
          if (body.model === 'gemini-4-helium') {
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: { message: 'model not found (faux upstream)' } }));
            return;
          }
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write('event: interaction.created\n'
            + `data: ${JSON.stringify({ interaction: { id: 'v1_test', status: 'in_progress', object: 'interaction', model: body.model }, event_type: 'interaction.created' })}\n\n`);
          setTimeout(() => {
            res.write('event: step.delta\n'
              + `data: ${JSON.stringify({ index: 1, delta: { text: 'Bonjour depuis le backup.', type: 'text' }, event_type: 'step.delta' })}\n\n`);
            res.write('event: interaction.completed\n'
              + `data: ${JSON.stringify({ interaction: { id: 'v1_test', status: 'completed', object: 'interaction', model: body.model }, event_type: 'interaction.completed' })}\n\n`);
            res.end('event: done\ndata: [DONE]\n\n');
          }, 200);
        }, 400);
      });
    });
    await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
    const upstreamPort = upstream.address().port;
    srv = startServer({
      GEMINI_API_KEY: 'cle-de-test-fictive',
      GEMINI_INTERACTIONS_URL: `http://127.0.0.1:${upstreamPort}/v1beta/interactions?alt=sse`,
    });
    health = await waitHealth(srv);
    const startedAt = Date.now();
    const aiRes = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: 'Tu es un agent.' },
          { role: 'user', content: 'dis bonjour' },
        ],
      }),
    });
    const aiText = await aiRes.text();
    const elapsed = Date.now() - startedAt;
    const aiEvents = aiText.split('\n')
      .filter((l) => l.startsWith('data: '))
      .map((l) => JSON.parse(l.slice(6)));
    check('IA régression req-close : upstream lent, flux client complet (model, delta, done)',
      aiEvents.some((e) => e.type === 'delta' && e.text === 'Bonjour depuis le backup.')
      && aiEvents[aiEvents.length - 1]?.type === 'done'
      && elapsed >= 800,
      `${elapsed} ms, événements: ${aiEvents.map((e) => e.type).join(',')}`);
    check('IA régression : cascade helium rejeté (404) puis backup, requête officielle champ par champ',
      upstreamCalls.length === 2
      && upstreamCalls[0].body.model === 'gemini-4-helium'
      && upstreamCalls[1].body.model === 'gemini-3.5-flash-lite'
      && upstreamCalls.every((c) => c.url === '/v1beta/interactions?alt=sse'
        && c.headers['x-goog-api-key'] === 'cle-de-test-fictive'
        && c.headers['api-revision'] === '2026-05-20'
        && c.body.system_instruction === 'Tu es un agent.'
        && c.body.store === false && c.body.stream === true
        && JSON.stringify(c.body.input) === JSON.stringify([
          { type: 'user_input', content: [{ type: 'text', text: 'dis bonjour' }] },
        ])),
      JSON.stringify(upstreamCalls.map((c) => c.body.model)));
    // Modèle choisi par le panneau IA du clone : hydrogène essayé
    // d'abord (le faux upstream le sert), flash lite seul sans secours.
    const aiHydrogen = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'dis bonjour' }],
        model: 'gemini-4-hydrogen',
      }),
    });
    const aiHydrogenText = await aiHydrogen.text();
    check('IA modèle choisi : hydrogène appelé en premier et servi',
      aiHydrogen.status === 200
      && upstreamCalls[2]?.body.model === 'gemini-4-hydrogen'
      && aiHydrogenText.includes('gemini-4-hydrogen'),
      JSON.stringify(upstreamCalls.map((c) => c.body.model)));
    const aiFlash = await fetch(`${BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'dis bonjour' }],
        model: 'gemini-3.5-flash-lite',
      }),
    });
    await aiFlash.text();
    check('IA modèle choisi : flash lite seul, aucun secours derrière',
      upstreamCalls.length === 4
      && upstreamCalls[3]?.body.model === 'gemini-3.5-flash-lite',
      JSON.stringify(upstreamCalls.map((c) => c.body.model)));
    srv.kill('SIGTERM'); await wait(500);
    upstream.close();
  }

  // --- 2. DATABASE_URL invalide : erreur sans fuite de mot de passe.
  srv = startServer({ DATABASE_URL: 'postgres://user:motdepasse-secret@127.0.0.1:1/unity_vrc_webxr' });
  health = await waitHealth(srv);
  for (let i = 0; i < 25 && health.database !== 'erreur'; i++) { await wait(400); health = await (await fetch(`${BASE}/health`)).json(); }
  check('DATABASE_URL invalide : /health database erreur', health.database === 'erreur',
    JSON.stringify(health));
  check('mot de passe jamais exposé (health + logs)',
    !JSON.stringify(health).includes('motdepasse-secret') && !srv.log.includes('motdepasse-secret'));
  await checkFront(health);
  srv.kill('SIGTERM'); await wait(500);

  // --- 3. Vrai PostgreSQL si fourni : bout en bout complet.
  if (process.env.TEST_DATABASE_URL) {
    srv = startServer({ DATABASE_URL: process.env.TEST_DATABASE_URL });
    health = await waitHealth(srv);
    for (let i = 0; i < 25 && health.database !== 'ok'; i++) { await wait(400); health = await (await fetch(`${BASE}/health`)).json(); }
    check('PostgreSQL réel : /health database ok', health.database === 'ok', JSON.stringify(health));
    await checkFront(health);
    const scene = JSON.stringify({ name: 'TestScene', objects: [] });
    const created = await action('createRoom', { pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a', sceneJson: scene });
    check('POST /actions createRoom', created.ok === true && /^MAP-/.test(created.code), created.code);
    const joined = await action('joinRoom', { code: created.code, pseudo: 'Ruby', peerId: 'peer-bbbb', color: '#2dd4ee' });
    check('POST /actions joinRoom + snapshot', joined.ok === true && joined.peers.length === 2 && joined.sceneJson === scene);
    check('aucun pseudo reçu dans les peers (joinRoom)', joined.peers.every((p) => !('pseudo' in p)));
    const hb = await action('heartbeat', { code: created.code, peerId: 'peer-aaaa', pos: [1, 1.6, 2], yaw: 0.5, mic: true });
    check('heartbeat présence', hb.ok === true && hb.peers.some((p) => p.id === 'peer-aaaa' && p.mic === true && p.pos[0] === 1));
    await action('postSignal', { code: created.code, fromPeer: 'peer-aaaa', toPeer: 'peer-bbbb', payload: JSON.stringify({ kind: 'sdp', sdp: 'offer' }) });
    const polled = await action('pollSignals', { code: created.code, peerId: 'peer-bbbb', afterId: 0 });
    check('postSignal/pollSignals', polled.ok === true && polled.signals.length === 1 && polled.signals[0].fromPeer === 'peer-aaaa');
    const saved = await action('saveScene', { code: created.code, peerId: 'peer-bbbb', sceneJson: '{"name":"V2","objects":[]}' });
    const fetched = await action('getScene', { code: created.code, peerId: 'peer-aaaa' });
    check('saveScene/getScene', saved.ok === true && saved.sceneVersion === 2 && fetched.sceneJson.includes('V2'));
    // --- 1 projet par room : A nommée/modifiée, solo intact, B différente,
    // retour dans A = projet de A retrouvé. Le solo n'est jamais
    // synchronisé ni écrasé par un projet remote.
    const soloScene = JSON.stringify({ name: 'Ancien Projet Solo Serveur', objects: [], scripts: [] });
    const pg = (await import('pg')).default;
    const seedClient = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await seedClient.connect();
    await seedClient.query(
      `INSERT INTO workspace_state (id, scene_json, prefabs_json, blueprint_id, updated_at)
       VALUES ('main', $1, '[]', 'wrld_solo', $2)
       ON CONFLICT (id) DO UPDATE SET scene_json = EXCLUDED.scene_json,
         prefabs_json = EXCLUDED.prefabs_json, blueprint_id = EXCLUDED.blueprint_id`,
      [soloScene, Date.now()],
    );
    await seedClient.end();
    const legacyGuest = await action('loadLegacySoloProject', {}, { 'x-forwarded-for': '203.0.113.7' });
    check('ancien solo serveur : invité ne le reçoit jamais',
      legacyGuest.ok === false && legacyGuest.sceneJson === '');
    const sceneA = JSON.stringify({ name: 'Projet Room A', objects: [{ id: 'a1', name: 'CubeA' }], scripts: [] });
    const roomA = await action('createRoom', {
      pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a',
      sceneJson: sceneA, blueprintId: 'wrld_a', prefabsJson: '[{"name":"PrefabA","data":{"id":"pa"}}]',
    });
    check('room A créée avec son projet complet (blueprint + prefabs)',
      roomA.ok === true && roomA.blueprintId === 'wrld_a' && roomA.prefabsJson.includes('PrefabA'), roomA.code);
    const sceneAv2 = JSON.stringify({ name: 'Projet Room A v2', objects: [{ id: 'a1', name: 'CubeA2' }], scripts: [] });
    await action('saveScene', {
      code: roomA.code, peerId: 'peer-aaaa', sceneJson: sceneAv2,
      blueprintId: 'wrld_a2', prefabsJson: '[{"name":"PrefabA2","data":{"id":"pa2"}}]',
    });
    const soloAfterA = await action('loadLegacySoloProject', {});
    check('ancien solo intact après création + édition de la room A (migration pas encore faite)',
      soloAfterA.ok === true && soloAfterA.hasProject === true
      && soloAfterA.sceneJson === soloScene && soloAfterA.blueprintId === 'wrld_solo');
    const sceneB = JSON.stringify({ name: 'Projet Room B', objects: [], scripts: [] });
    const roomB = await action('createRoom', {
      pseudo: 'Nico', peerId: 'peer-aaaa', color: '#ff7a1a',
      sceneJson: sceneB, blueprintId: '', prefabsJson: '[]',
    });
    check('room B différente de A (autre code, autre projet)',
      roomB.ok === true && roomB.code !== roomA.code && roomB.sceneJson === sceneB);
    const backInA = await action('joinRoom', { code: roomA.code, pseudo: 'Nico', peerId: 'peer-cccc', color: '#ff7a1a' });
    check('retour dans A : projet de A retrouvé (v2, blueprint, prefabs)',
      backInA.ok === true && backInA.sceneJson === sceneAv2
      && backInA.blueprintId === 'wrld_a2' && backInA.prefabsJson.includes('PrefabA2'));
    const backInB = await action('joinRoom', { code: roomB.code, pseudo: 'Ruby', peerId: 'peer-dddd', color: '#2dd4ee' });
    check('room B inchangée par les éditions de A',
      backInB.ok === true && backInB.sceneJson === sceneB && backInB.blueprintId === '');
    const soloFinal = await action('loadLegacySoloProject', {});
    check('ancien solo toujours intact après A + B (jamais synchronisé par les rooms)',
      soloFinal.sceneJson === soloScene && soloFinal.blueprintId === 'wrld_solo');
    // Gros projet synthétique > anciens plafonds (600 000 car. / 1 Mio) :
    // sauvegardé et relu en entier, sans troncature.
    const bigSoloScene = JSON.stringify({
      name: 'Portfolio XR synthétique',
      objects: Array.from({ length: 220 }, (_, i) => ({ id: `o${i}`, name: `GameObject (${i})`, padding: 'z'.repeat(6000) })),
      scripts: Array.from({ length: 22 }, (_, i) => ({ id: `s${i}`, code: 'c'.repeat(20000) })),
    });
    check('gros projet synthétique > 1 Mio', bigSoloScene.length > 1024 * 1024, `${bigSoloScene.length} caractères`);
    const bigRoom = await action('createRoom', {
      pseudo: 'Nico', peerId: 'peer-big', color: '#ff7a1a',
      sceneJson: bigSoloScene, prefabsJson: '[]', blueprintId: 'wrld_big',
    });
    const bigLoaded = await action('getScene', { code: bigRoom.code, peerId: 'peer-big' });
    check('gros projet room : createRoom + relecture exacts (aucune troncature)',
      bigRoom.ok === true && bigLoaded.sceneJson === bigSoloScene && bigLoaded.blueprintId === 'wrld_big',
      `relu ${bigLoaded.sceneJson.length}/${bigSoloScene.length} caractères`);
    const wsOwner = await action('loadServerConfig', {});
    check('loadServerConfig loopback = propriétaire, standalone, sans projet solo', wsOwner.isOwner === true && wsOwner.standalone === true && !('sceneJson' in wsOwner));
    // Le pseudo n'est JAMAIS une préférence serveur : même envoyé par un
    // ancien client, il est ignoré/purgé et absent de loadServerConfig
    // (propriétaire comme invité) — il ne vit que dans le localStorage
    // du navigateur de chacun.
    await action('savePreferences', { pseudo: 'Nico', color: '#ff7a1a', relayUrl: '', turnUrl: 'turn:exemple.fr:3478', turnUser: 'u', turnCred: 'secret-test' });
    const wsAfterPrefs = await action('loadServerConfig', {});
    check('pseudo absent de loadServerConfig propriétaire (jamais stocké serveur)',
      !('pseudo' in wsAfterPrefs));
    const guest = await action('loadServerConfig', {}, { 'x-forwarded-for': '203.0.113.7' });
    check('loadServerConfig via reverse-proxy = invité, TURN jamais exposé, aucun pseudo ni projet',
      guest.isOwner === false && guest.turnCred === '' && guest.turnUrl === '' && !('pseudo' in guest) && !('sceneJson' in guest));
    const guestSave = await action('savePreferences',
      { color: '#fff', relayUrl: '', turnUrl: '', turnUser: '', turnCred: '' },
      { 'x-forwarded-for': '203.0.113.7' });
    check('savePreferences invité refusé', guestSave.ok === false);
    const clearGuest = await action('clearLegacySoloProject', {}, { 'x-forwarded-for': '203.0.113.7' });
    check('purge ancien solo : invité refusé', clearGuest.ok === false);
    const cleared = await action('clearLegacySoloProject', {});
    const legacyAfterClear = await action('loadLegacySoloProject', {});
    check('migration douce : purge propriétaire efface scène/prefabs/blueprint hérités',
      cleared.ok === true && legacyAfterClear.ok === true
      && legacyAfterClear.hasProject === false && legacyAfterClear.sceneJson === ''
      && legacyAfterClear.prefabsJson === '[]' && legacyAfterClear.blueprintId === '');
    await checkRelay(created.code);
    srv.kill('SIGTERM'); await wait(500);
  } else {
    console.log('INFO TEST_DATABASE_URL non fourni : bout en bout PostgreSQL réel non testé ici (voir en-tête du fichier).');
  }
} catch (e) {
  console.error('ERREUR', e);
  failed = true;
}
console.log(failed ? 'TEST STANDALONE : ÉCHEC' : 'TEST STANDALONE : OK (front + back, un seul port)');
process.exit(failed ? 1 : 0);
