// Assemble le bundle déployable autonome de l'application auto-hébergée.
//
//     bun run build:client
//     node scripts/bundle.mjs [--env-file .env] [--out bundle]
//
// Le bundle contient uniquement ce qu'il faut pour lancer le serveur
// unique sur la cible (alwaysdata…) avec Node >= 18 :
//   client/dist/                 le front buildé
//   server/standalone.mjs        front + back, un seul port
//   server/docs.mjs              rendu de la documentation utilisateur /docs
//   server/ai-proxy.mjs          proxy Gemini streaming de l'agent IA
//                                (clé GEMINI_API_KEY côté serveur, .env)
//   docs/utilisateur/            documentation utilisateur publique (/docs)
//   client/dist/llms.txt + agent-manifest.json  découverte agents
//                                (générés par scripts/agent-sync.mjs)
//   vscode/index.html            clone de VS Code (Monaco), servi sur
//                                /vscode par le standalone ; son README
//                                reste dans le repo, non servi
//   vscode/udon.d.ts             déclarations de types TypeScript des
//                                APIs Udon# (copie embarquée dans le
//                                clone, aussi servie sur /vscode/udon.d.ts)
//   vscode/UdonSharp.cs          stubs C# équivalents pour l'Udon#
//                                direct, générés depuis udon.d.ts
//                                (servis sur /vscode/UdonSharp.cs)
//   server/migrate.mjs           migration PostgreSQL dédiée
//   server/postgres/migrations/  migrations PostgreSQL
//   server/websocket-relay/      relais WebSocket (logique partagée)
//   package.json                 minimal : seule dépendance runtime `pg`
//   .env                         copie du fichier généré (secrets) —
//                                présent UNIQUEMENT dans le bundle
//                                déployé, jamais commité
//
// JAMAIS dans le bundle : docs/specs/ (specs fonctionnelles) et docs/adr/
// (décisions d'architecture). Ces documents internes vivent dans le repo
// uniquement et ne doivent pas être accessibles depuis le web ; le
// garde-fou en fin d'assemblage refuse tout bundle qui les contiendrait.
//
// Les dépendances de production s'installent ensuite dans le bundle :
//     npm --prefix bundle install --omit=dev --ignore-scripts --no-bin-links
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function argValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const outDir = path.resolve(rootDir, argValue('--out', 'bundle'));
const envFile = path.resolve(rootDir, argValue('--env-file', '.env'));

function fail(message) {
  console.error(`[bundle] ${message}`);
  process.exit(1);
}

// Garde-fou : le bundle est un dossier dédié dans le projet, jamais la
// racine elle-même (il est recréé de zéro à chaque assemblage).
if (outDir === rootDir || !outDir.startsWith(`${rootDir}${path.sep}`)) {
  fail(`dossier de sortie refusé : ${outDir} (doit être un sous-dossier du projet, ex. bundle/).`);
}

const requiredFiles = [
  'client/dist/index.html',
  'client/dist/llms.txt',
  'client/dist/agent-manifest.json',
  'server/standalone.mjs',
  'server/docs.mjs',
  'server/ai-proxy.mjs',
  'server/pwa-sw.mjs',
  'docs/utilisateur/index.md',
  'vscode/index.html',
  'vscode/udon.d.ts',
  'vscode/UdonSharp.cs',
  'server/migrate.mjs',
  'server/websocket-relay/relay.mjs',
  'server/websocket-relay/server.mjs',
];
for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(rootDir, file))) {
    fail(`fichier manquant : ${file}. Build d'abord le front (bun run build:client).`);
  }
}
const migrationsDir = path.join(rootDir, 'server', 'postgres', 'migrations');
const migrations = fs.existsSync(migrationsDir)
  ? fs.readdirSync(migrationsDir).filter((file) => /^\d{4}_.+\.sql$/.test(file)).sort()
  : [];
if (migrations.length === 0) fail('aucune migration PostgreSQL dans server/postgres/migrations/.');

if (!fs.existsSync(envFile)) {
  fail(`fichier d'environnement introuvable : ${path.relative(rootDir, envFile)}. Génère-le avant le bundle (voir .env.example).`);
}
const envText = fs.readFileSync(envFile, 'utf8');
for (const key of ['PORT', 'HOST', 'DATABASE_URL']) {
  const match = envText.match(new RegExp(`^${key}=(.+)$`, 'm'));
  if (!match || !match[1].trim()) {
    fail(`${key} absente ou vide dans ${path.relative(rootDir, envFile)} : le .env déployé doit contenir PORT, HOST et DATABASE_URL.`);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
const copy = (from, to) => {
  const destination = path.join(outDir, to);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(path.join(rootDir, from), destination, { recursive: true });
};
copy('client/dist', 'client/dist');
copy('server/standalone.mjs', 'server/standalone.mjs');
copy('server/docs.mjs', 'server/docs.mjs');
copy('server/ai-proxy.mjs', 'server/ai-proxy.mjs');
copy('server/pwa-sw.mjs', 'server/pwa-sw.mjs');
// Documentation utilisateur publique uniquement (servie sur /docs).
// docs/specs et docs/adr ne sont volontairement PAS copiés.
copy('docs/utilisateur', 'docs/utilisateur');
// Clone de VS Code : l'éditeur Monaco et ses déclarations de types Udon#
// sont déployés (le README du dossier reste dans le repo).
copy('vscode/index.html', 'vscode/index.html');
copy('vscode/udon.d.ts', 'vscode/udon.d.ts');
copy('vscode/UdonSharp.cs', 'vscode/UdonSharp.cs');
copy('server/migrate.mjs', 'server/migrate.mjs');
copy('server/postgres/migrations', 'server/postgres/migrations');
copy('server/websocket-relay/relay.mjs', 'server/websocket-relay/relay.mjs');
copy('server/websocket-relay/server.mjs', 'server/websocket-relay/server.mjs');

// package.json minimal du bundle : le runtime Node n'a besoin que de `pg`
// (le front est déjà buildé, le reste du serveur est sans dépendance).
let rootPackage = {};
try {
  rootPackage = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
} catch { /* valeurs par défaut ci-dessous */ }
const bundlePackage = {
  name: 'unity-vrc-webxr',
  version: typeof rootPackage.version === 'string' ? rootPackage.version : '0.1.0',
  private: true,
  type: 'module',
  engines: { node: '>=18' },
  scripts: {
    start: 'node server/standalone.mjs',
    migrate: 'node server/migrate.mjs',
  },
  dependencies: {
    pg: rootPackage.dependencies?.pg ?? '^8.13.1',
  },
};
fs.writeFileSync(path.join(outDir, 'package.json'), `${JSON.stringify(bundlePackage, null, 2)}\n`);

// Garde-fou non-exposition : specs fonctionnelles et ADR sont internes au
// repo, inaccessibles depuis le web. Si un jour un copier-coller les
// glissait dans le bundle, l'assemblage échoue ici plutôt que de les
// déployer en silence.
for (const forbidden of ['docs/specs', 'docs/adr', 'specs', 'adr']) {
  if (fs.existsSync(path.join(outDir, forbidden))) {
    fail(`document interne interdit dans le bundle : ${forbidden}/ (specs/ADR = repo uniquement, jamais déployés ni servis).`);
  }
}
const bundledDocs = fs.readdirSync(path.join(outDir, 'docs', 'utilisateur'))
  .filter((file) => file.endsWith('.md')).sort();
if (bundledDocs.length === 0) fail('aucune page de documentation utilisateur dans le bundle (docs/utilisateur/*.md).');

// Le .env généré (secrets) ne vit que dans le bundle déployé.
const bundleEnv = path.join(outDir, '.env');
fs.copyFileSync(envFile, bundleEnv);
fs.chmodSync(bundleEnv, 0o600);

console.log(`[bundle] bundle autonome assemblé dans ${path.relative(rootDir, outDir)}/ : front buildé, serveur unique, documentation utilisateur /docs (${bundledDocs.length} pages Markdown, specs/ADR exclus et vérifiés absents), clone VS Code /vscode, ${migrations.length} migration(s) PostgreSQL, relais, package.json (pg ${bundlePackage.dependencies.pg}), .env inclus (permissions 600).`);
console.log('[bundle] étape suivante : npm --prefix bundle install --omit=dev --ignore-scripts --no-bin-links');
