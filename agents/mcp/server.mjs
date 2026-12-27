#!/usr/bin/env node
// Serveur MCP local (stdio, JSON-RPC ligne par ligne) de l'éditeur de map
// Unity WebXR VRChat. Zéro dépendance, zéro secret : lecture du repo
// (projet, catalogues, documentation, specs/ADR locaux), recherche code et
// vérifications sûres en liste blanche. Il ne pilote PAS l'éditeur ouvert
// (c'est WebMCP, 71 outils dans la page), ne déploie rien, ne lit ni .env
// ni app.db, et refuse toute traversée de chemin.
//
// Déclaré dans .mcp.json (Claude), .codex/config.toml (Codex),
// .cursor/mcp.json, .vscode/mcp.json, .gemini/settings.json, opencode.json.
// Lancement manuel : node agents/mcp/server.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_READ_BYTES = 200_000;
const DENY_BASENAMES = new Set(['.env', 'app.db', 'app.db-shm', 'app.db-wal', 'bun.lock']);
const DENY_DIRS = new Set(['node_modules', '.space-build', '.space-build-cloudflare',
  '.space-build-cvm', '.harness', 'audits', 'bundle', 'dist', '.git']);
const READABLE_PREFIXES = ['agents/', 'docs/', 'client/src/', 'server/', 'scripts/',
  'drizzle/', 'vscode/'];
const READABLE_ROOT_FILES = new Set(['AGENTS.md', 'CLAUDE.md', 'README.md', 'GEMINI.md',
  'CONVENTIONS.md', 'llms.txt', 'agent-manifest.json', 'package.json', 'space.json',
  '.env.example', 'SOUL.md', 'TOOLS.md', 'IDENTITY.md', 'USER.md']);

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

export function counters() {
  const app = readText('client/src/App.tsx');
  const webmcpTools = [...app.matchAll(/name: "([a-z][a-z0-9_]*)",/g)].length;
  const model = readText('client/src/model.ts');
  const readyBlock = model.slice(model.indexOf('READY_TO_PLACE_GROUPS'),
    model.indexOf('export function makeObject'));
  const readyToPlace = [...readyBlock.matchAll(/kinds: \[([^\]]*)\]/g)]
    .reduce((n, m) => n + [...m[1].matchAll(/"/g)].length / 2, 0);
  const catalogStart = model.indexOf('VRC_COMPONENT_CATALOG: VrcComponentSpec[] = [');
  const catalogBlock = model.slice(catalogStart,
    model.indexOf('export const vrcComponentSpec', catalogStart));
  // Entrées du catalogue indentées de 2 espaces ; les champs (fields) de 6.
  const components = [...catalogBlock.matchAll(/\n  \{ key: "/g)].length;
  const sdkBlock = model.slice(model.indexOf('SDK_PREFABS: SdkPrefabSpec[] = ['));
  const sdkPrefabs = [...sdkBlock.matchAll(/\n    id: "/g)].length;
  return { webmcpTools, readyToPlace, components, sdkPrefabs };
}

function listSkills() {
  const dir = path.join(ROOT, 'agents', 'skills');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().map((name) => {
    const text = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8');
    const desc = text.match(/^description: (.+)$/m)?.[1] ?? '';
    return { name, description: desc, path: `agents/skills/${name}/SKILL.md` };
  });
}

function listSpecialists() {
  const dir = path.join(ROOT, 'agents', 'specialists');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((file) => {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    return {
      name: text.match(/^name: (.+)$/m)?.[1] ?? file.replace(/\.md$/, ''),
      description: text.match(/^description: (.+)$/m)?.[1] ?? '',
      skills: (text.match(/^skills: (.+)$/m)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      path: `agents/specialists/${file}`,
    };
  });
}

function safeRead(relInput) {
  const rel = String(relInput ?? '').replaceAll('\\', '/').replace(/^\.\//, '');
  if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
    throw new Error(`Chemin refusé : ${relInput} (relatif au repo, sans ..).`);
  }
  const base = path.posix.basename(rel);
  if (DENY_BASENAMES.has(base) || (base.startsWith('.env') && base !== '.env.example')) {
    throw new Error(`Fichier refusé : ${rel} (secret ou base locale, jamais exposé par le MCP).`);
  }
  if (rel.split('/').some((seg) => DENY_DIRS.has(seg))) {
    throw new Error(`Chemin refusé : ${rel} (dossier généré/interne).`);
  }
  const allowed = READABLE_ROOT_FILES.has(rel)
    || READABLE_PREFIXES.some((p) => rel.startsWith(p));
  if (!allowed) {
    throw new Error(`Chemin hors périmètre MCP : ${rel}. Lis AGENTS.md ou utilise list_docs / search_project.`);
  }
  const abs = path.join(ROOT, rel);
  if (!abs.startsWith(`${ROOT}${path.sep}`) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error(`Fichier introuvable : ${rel}.`);
  }
  const buf = fs.readFileSync(abs);
  const truncated = buf.length > MAX_READ_BYTES;
  return { path: rel, truncated, content: buf.subarray(0, MAX_READ_BYTES).toString('utf8') };
}

function searchProject(query, maxResults = 40) {
  const q = String(query ?? '').trim();
  if (q.length < 2) throw new Error('Requête trop courte (2 caractères minimum).');
  const limit = Math.min(Math.max(Number(maxResults) || 40, 1), 100);
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (hits.length >= limit) return;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(ROOT, abs).replaceAll(path.sep, '/');
      if (entry.isDirectory()) {
        if (!DENY_DIRS.has(entry.name) && !entry.name.startsWith('.claude')
          && !entry.name.startsWith('.agents')) walk(abs);
      } else if (/\.(ts|tsx|mjs|js|md|json|toml|yml|yaml|sql|css|html)$/.test(entry.name)
        && !DENY_BASENAMES.has(entry.name) && fs.statSync(abs).size < 600_000) {
        const lines = fs.readFileSync(abs, 'utf8').split('\n');
        lines.forEach((line, i) => {
          if (hits.length < limit && line.toLowerCase().includes(q.toLowerCase())) {
            hits.push({ path: rel, line: i + 1, text: line.trim().slice(0, 200) });
          }
        });
      }
    }
  };
  walk(ROOT);
  return { query: q, hits };
}

const VERIFY_COMMANDS = {
  'agent-verify': ['node', ['scripts/agent-verify.mjs']],
  'agent-sync-check': ['node', ['scripts/agent-sync.mjs', '--check']],
  'relay-test': ['node', ['server/websocket-relay/test.mjs']],
  'typecheck': ['bun', ['run', 'typecheck']],
};

function runVerification(kind) {
  const entry = VERIFY_COMMANDS[kind];
  if (!entry) {
    throw new Error(`Vérification inconnue : ${kind}. Choix : ${Object.keys(VERIFY_COMMANDS).join(', ')}.`);
  }
  const [cmd, args] = entry;
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: ROOT, timeout: 180_000 });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (err) => resolve({ kind, ok: false, output: `Lancement impossible (${cmd}) : ${err.message}` }));
    child.on('close', (code) => resolve({
      kind, ok: code === 0, exitCode: code, output: out.slice(-8000),
    }));
  });
}

const TOOLS = [
  {
    name: 'project_overview',
    description: 'Vue d’ensemble du projet : produit, compteurs (WebMCP/prêts à poser/composants/prefabs SDK), skills et spécialistes disponibles, surfaces agent.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => ({
      product: 'Éditeur de map Unity WebXR VRChat (VRChat-first, Unity 2022.3.22f1, SDK Worlds 3.10.7)',
      production: 'https://unity-multi-vrc.nicovers06.fr/',
      counters: counters(),
      skills: listSkills().map((s) => s.name),
      specialists: listSpecialists().map((s) => ({ name: s.name, skills: s.skills })),
      surfaces: {
        webmcp: '71 outils dans l’éditeur ouvert (parité UI) — piloter la map',
        mcpLocal: 'ce serveur — lire/vérifier le repo, zéro secret',
        aiIntegrated: 'menu IA : LanguageModel Chrome puis proxy Gemini serveur',
      },
      startHere: 'AGENTS.md',
    }),
  },
  {
    name: 'catalog_counts',
    description: 'Compteurs réels lus dans le code : outils WebMCP, objets prêts à poser, composants, prefabs officiels du SDK.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => counters(),
  },
  {
    name: 'list_webmcp_tools',
    description: 'Noms des outils WebMCP définis dans client/src/App.tsx (registre de parité UI).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => ({
      tools: [...readText('client/src/App.tsx').matchAll(/name: "([a-z][a-z0-9_]*)",/g)].map((m) => m[1]),
    }),
  },
  {
    name: 'list_agent_skills',
    description: 'Skills métier (source agents/skills) et agents spécialistes avec les skills que chacun utilise.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => ({ skills: listSkills(), specialists: listSpecialists() }),
  },
  {
    name: 'list_docs',
    description: 'Pages de documentation utilisateur (/docs), specs et ADR locaux (repo uniquement, jamais servis sur le web).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: () => ({
      utilisateur: fs.readdirSync(path.join(ROOT, 'docs/utilisateur')).filter((f) => f.endsWith('.md')).sort(),
      specs: fs.readdirSync(path.join(ROOT, 'docs/specs')).filter((f) => f.endsWith('.md')).sort(),
      adr: fs.readdirSync(path.join(ROOT, 'docs/adr')).filter((f) => f.endsWith('.md')).sort(),
    }),
  },
  {
    name: 'read_project_file',
    description: 'Lit un fichier du repo dans le périmètre autorisé (agents/, docs/, client/src/, server/, scripts/, racine documentaire). Refuse .env, bases locales, dossiers générés et traversées.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Chemin relatif au repo, ex. docs/specs/06-webmcp.md' } },
      required: ['path'], additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: (args) => safeRead(args.path),
  },
  {
    name: 'search_project',
    description: 'Recherche texte insensible à la casse dans les sources et la doc (hors dossiers générés et secrets).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        maxResults: { type: 'number', description: '1 à 100, défaut 40' },
      },
      required: ['query'], additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: (args) => searchProject(args.query, args.maxResults),
  },
  {
    name: 'run_verification',
    description: 'Lance une vérification sûre en liste blanche (agent-verify, agent-sync-check, relay-test, typecheck). Aucune commande libre, aucun déploiement.',
    inputSchema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: Object.keys(VERIFY_COMMANDS) } },
      required: ['kind'], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: (args) => runVerification(args.kind),
  },
  {
    name: 'get_change_checklist',
    description: 'Checklist de changement par type (composant, script, webmcp, migration, multi, doc, release, debug, import-export) avec le skill à suivre.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['composant', 'script', 'webmcp', 'migration', 'multi', 'doc', 'release', 'debug', 'import-export'],
        },
      },
      required: ['kind'], additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: (args) => {
      const map = {
        composant: 'unity-vrc-composant', script: 'unity-vrc-script-udon',
        webmcp: 'unity-vrc-webmcp', migration: 'unity-vrc-migration',
        multi: 'unity-vrc-multi-room', doc: 'unity-vrc-doc-spec-adr',
        release: 'unity-vrc-release', debug: 'unity-vrc-debug-prod',
        'import-export': 'unity-vrc-import-export',
      };
      const skill = map[args.kind];
      return {
        kind: args.kind, skill,
        checklist: safeRead(`agents/skills/${skill}/SKILL.md`).content,
        always: 'AGENTS.md invariants + parité WebMCP + spec/doc dans le même changement + grep avant push.',
      };
    },
  },
];

const RESOURCES = [
  { uri: 'agents://overview', name: 'AGENTS.md', description: 'Instructions communes tous orchestrateurs', mimeType: 'text/markdown', file: 'AGENTS.md' },
  { uri: 'agents://manifest', name: 'agent-manifest.json', description: 'Manifeste machine des surfaces agent', mimeType: 'application/json', file: 'agent-manifest.json' },
  { uri: 'agents://llms', name: 'llms.txt', description: 'Découverte publique agents web', mimeType: 'text/plain', file: 'llms.txt' },
  { uri: 'agents://docs-index', name: 'Documentation utilisateur', description: 'Index /docs', mimeType: 'text/markdown', file: 'docs/utilisateur/index.md' },
  { uri: 'agents://specs-index', name: 'Specs (local)', description: 'Index des specs, repo uniquement', mimeType: 'text/markdown', file: 'docs/specs/README.md' },
];

const PROMPTS = [
  { name: 'add-vrchat-component', description: 'Ajouter un composant/prêt à poser VRChat', skill: 'unity-vrc-composant' },
  { name: 'add-webmcp-tool', description: 'Ajouter un outil WebMCP en parité UI', skill: 'unity-vrc-webmcp' },
  { name: 'release-check', description: 'Vérifier avant release/déploiement', skill: 'unity-vrc-release' },
  { name: 'debug-production', description: 'Trier un incident production', skill: 'unity-vrc-debug-prod' },
];

async function handle(msg) {
  const { id, method, params = {} } = msg;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (method) {
      case 'initialize':
        return reply({
          protocolVersion: params.protocolVersion ?? '2024-11-05',
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: { name: 'unity-vrc-editor', version: '1.0.0' },
          instructions: 'Lis AGENTS.md. WebMCP pilote l’éditeur ouvert ; ce MCP lit et vérifie le repo, sans secret.',
        });
      case 'ping': return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS.map(({ run, ...tool }) => tool) });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params.name);
        if (!tool) return fail(-32602, `Outil inconnu : ${params.name}`);
        const data = await tool.run(params.arguments ?? {});
        return reply({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
      }
      case 'resources/list':
        return reply({ resources: RESOURCES.map(({ file, ...r }) => r) });
      case 'resources/read': {
        const res = RESOURCES.find((r) => r.uri === params.uri);
        if (!res) return fail(-32602, `Ressource inconnue : ${params.uri}`);
        return reply({ contents: [{ uri: res.uri, mimeType: res.mimeType, text: readText(res.file) }] });
      }
      case 'prompts/list':
        return reply({ prompts: PROMPTS.map(({ skill, ...p }) => p) });
      case 'prompts/get': {
        const prompt = PROMPTS.find((p) => p.name === params.name);
        if (!prompt) return fail(-32602, `Prompt inconnu : ${params.name}`);
        return reply({
          description: prompt.description,
          messages: [{
            role: 'user',
            content: { type: 'text', text: safeRead(`agents/skills/${prompt.skill}/SKILL.md`).content },
          }],
        });
      }
      default:
        if (id === undefined || id === null) return null; // notification
        return fail(-32601, `Méthode inconnue : ${method}`);
    }
  } catch (err) {
    if (method === 'tools/call') {
      return reply({
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: err.message }) }],
        isError: true,
      });
    }
    return fail(-32603, err instanceof Error ? err.message : String(err));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const out = await handle(msg);
      if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
    }
  });
}
