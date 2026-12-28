#!/usr/bin/env node
// Synchronisation agentification : source unique -> miroirs et shims de
// tous les orchestrateurs. À relancer après toute édition de AGENTS.md,
// agents/skills/, agents/specialists/ ou agents/openclaw/.
//
//   node scripts/agent-sync.mjs           écrit les fichiers générés
//   node scripts/agent-sync.mjs --check   échoue si un généré est périmé
//   node scripts/agent-sync.mjs --check --quiet   une ligne de résumé
//
// Sources : AGENTS.md, CLAUDE.md, agents/skills/<nom>/SKILL.md,
// agents/specialists/*.md, agents/openclaw/*.md.
// Générés : .agents/skills, .claude/skills, skills (OpenClaw),
// spécialistes .claude/agents + .codex/agents (TOML) + .agents/agents +
// .github/agents (Copilot) + .cursor/agents + .gemini/agents +
// .opencode/agent + openclaw-agents (fiches), bootstrap OpenClaw racine,
// shims Gemini/Copilot/Cursor/Windsurf/Cline/Continue/Aider/Zed,
// configs MCP (.mcp.json, .cursor/mcp.json, .vscode/mcp.json,
// .gemini/settings.json, .codex/config.toml, opencode.json),
// .claude/settings.json (hooks sûrs), llms.txt, agent-manifest.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { counters } from '../agents/mcp/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const quiet = process.argv.includes('--quiet');
const GENERATED = 'Fichier généré par scripts/agent-sync.mjs — ne pas éditer. '
  + 'Source unique : AGENTS.md + agents/ (voir agents/README.md).';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z-]+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  return { meta, body: match[2] };
}

const skillNames = fs.readdirSync(path.join(ROOT, 'agents/skills')).sort();
const specialists = fs.readdirSync(path.join(ROOT, 'agents/specialists'))
  .filter((f) => f.endsWith('.md')).sort()
  .map((file) => {
    const { meta, body } = parseFrontmatter(read(`agents/specialists/${file}`));
    return {
      name: meta.name, description: meta.description,
      skills: (meta.skills ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      tools: meta.tools ?? 'Read, Grep, Glob',
      body: body.trim(),
    };
  });
const counts = counters();

const outputs = new Map(); // rel -> content
const put = (rel, content) => outputs.set(rel, content.endsWith('\n') ? content : `${content}\n`);

// ---- Skills miroitées (Claude, Codex/.agents, OpenClaw skills/) ----
for (const name of skillNames) {
  const content = read(`agents/skills/${name}/SKILL.md`);
  put(`.agents/skills/${name}/SKILL.md`, content);
  put(`.claude/skills/${name}/SKILL.md`, content);
  put(`skills/${name}/SKILL.md`, content);
}

// ---- Spécialistes : un format par orchestrateur, skills explicites ----
const skillsSection = (spec, skillRoot) => [
  '',
  '## Skills imposés',
  '',
  'Charge et suis ces skills du projet avant d’agir (ils portent les',
  'checklists, fichiers et tests du domaine) :',
  ...spec.skills.map((s) => `- **${s}** — \`${skillRoot}/${s}/SKILL.md\``),
  '',
  'Instructions communes : `AGENTS.md` à la racine du repo.',
].join('\n');

for (const spec of specialists) {
  // Claude Code : .claude/agents/<nom>.md, frontmatter skills préchargés.
  put(`.claude/agents/${spec.name}.md`, [
    '---',
    `name: ${spec.name}`,
    `description: ${spec.description}`,
    `tools: ${spec.tools}`,
    'skills:',
    ...spec.skills.map((s) => `  - ${s}`),
    '---',
    `<!-- ${GENERATED} Source : agents/specialists/${spec.name}.md -->`,
    '',
    spec.body,
    skillsSection(spec, '.claude/skills'),
  ].join('\n'));
  // Codex : .codex/agents/<nom>.toml
  const codexInstructions = `${spec.body}\n${skillsSection(spec, '.agents/skills')}`
    .replaceAll('\\', '\\\\').replaceAll('"""', '\\"\\"\\"');
  put(`.codex/agents/${spec.name}.toml`, [
    `# ${GENERATED} Source : agents/specialists/${spec.name}.md`,
    `name = ${JSON.stringify(spec.name)}`,
    `description = ${JSON.stringify(spec.description)}`,
    'developer_instructions = """',
    codexInstructions,
    '"""',
  ].join('\n'));
  // Fiches génériques (.agents = Codex/Copilot/Gemini/Antigravity/Grok/Muse)
  put(`.agents/agents/${spec.name}.md`, [
    '---',
    `name: ${spec.name}`,
    `description: ${spec.description}`,
    `skills: [${spec.skills.join(', ')}]`,
    '---',
    `<!-- ${GENERATED} Source : agents/specialists/${spec.name}.md -->`,
    '',
    spec.body,
    skillsSection(spec, '.agents/skills'),
  ].join('\n'));
  // Copilot : .github/agents/<nom>.agent.md
  put(`.github/agents/${spec.name}.agent.md`, [
    '---',
    `description: ${spec.description}`,
    '---',
    `<!-- ${GENERATED} Source : agents/specialists/${spec.name}.md -->`,
    '',
    spec.body,
    skillsSection(spec, '.agents/skills'),
  ].join('\n'));
  // Cursor / Gemini CLI / OpenCode : agents markdown à leurs emplacements.
  for (const [dir, skillRoot] of [
    ['.cursor/agents', '.agents/skills'],
    ['.gemini/agents', '.agents/skills'],
    ['.opencode/agent', '.agents/skills'],
  ]) {
    put(`${dir}/${spec.name}.md`, [
      '---',
      `name: ${spec.name}`,
      `description: ${spec.description}`,
      '---',
      `<!-- ${GENERATED} Source : agents/specialists/${spec.name}.md -->`,
      '',
      spec.body,
      skillsSection(spec, skillRoot),
    ].join('\n'));
  }
  // OpenClaw : fiche workspace (rôle + skills du dossier skills/).
  put(`openclaw-agents/${spec.name}.md`, [
    `<!-- ${GENERATED} Source : agents/specialists/${spec.name}.md -->`,
    '',
    spec.body,
    skillsSection(spec, 'skills'),
    '',
    'Enregistrement OpenClaw : workspace pointé sur la racine du repo, ou',
    'copie de cette fiche et des skills `skills/unity-vrc-*` dans le',
    'workspace OpenClaw (voir agents/README.md).',
  ].join('\n'));
}

// ---- Bootstrap OpenClaw à la racine du workspace ----
for (const file of ['SOUL.md', 'TOOLS.md', 'IDENTITY.md', 'USER.md']) {
  put(file, `<!-- ${GENERATED} Source : agents/openclaw/${file} -->\n\n${read(`agents/openclaw/${file}`)}`);
}

// ---- Shims instructions (pointent vers AGENTS.md, jamais de copie) ----
const shim = (title, extra = '') => [
  `<!-- ${GENERATED} -->`,
  '',
  `# ${title} — Éditeur de map Unity WebXR VRChat`,
  '',
  'Lis et suis **`AGENTS.md`** à la racine du repo : source unique des',
  'instructions (produit VRChat-first, architecture, commandes, invariants,',
  'workflow, déploiement). Skills métier : `.agents/skills/unity-vrc-*`.',
  'Agents spécialistes : `.agents/agents/*.md` (chacun référence ses skills).',
  'MCP local (lecture/vérifications, zéro secret) : `node agents/mcp/server.mjs`.',
  'WebMCP navigateur : 71 outils dans l’éditeur ouvert (parité UI).',
  ...(extra ? ['', extra] : []),
].join('\n');

put('GEMINI.md', shim('GEMINI.md (Gemini CLI / Antigravity)',
  'Agents spécialistes aussi dans `.gemini/agents/` ; MCP déclaré dans `.gemini/settings.json`.'));
put('.github/muse-instructions.md', shim('Instructions Copilot',
  'Agents spécialistes Copilot : `.github/agents/*.agent.md` ; MCP VS Code : `.vscode/mcp.json`.'));
put('.cursor/rules/project.mdc', [
  '---',
  'description: Éditeur de map Unity WebXR VRChat — règles projet (source AGENTS.md)',
  'alwaysApply: true',
  '---',
  '',
  shim('Règles Cursor',
    'Agents spécialistes : `.cursor/agents/` ; MCP déclaré dans `.cursor/mcp.json`.'),
].join('\n'));
put('.windsurf/rules/project.md', shim('Règles Windsurf'));
put('.muserules/project.md', shim('Règles Cline'));
put('.continue/rules/project.md', shim('Règles Continue'));
put('.rules', shim('Règles Zed'));
put('CONVENTIONS.md', shim('Conventions Aider',
  'Aider lit ce fichier et `AGENTS.md` via `.aider.conf.yml` (read-only).'));
put('.aider.conf.yml', [
  `# ${GENERATED}`,
  'read:',
  '  - AGENTS.md',
  '  - CONVENTIONS.md',
].join('\n'));

// ---- Configs MCP locales (stdio, zéro secret) ----
const mcpServer = { command: 'node', args: ['agents/mcp/server.mjs'] };
put('.mcp.json', JSON.stringify({ mcpServers: { 'unity-vrc-editor': mcpServer } }, null, 2));
put('.cursor/mcp.json', JSON.stringify({ mcpServers: { 'unity-vrc-editor': mcpServer } }, null, 2));
put('.vscode/mcp.json', JSON.stringify({ servers: { 'unity-vrc-editor': { type: 'stdio', ...mcpServer } } }, null, 2));
put('.gemini/settings.json', JSON.stringify({ mcpServers: { 'unity-vrc-editor': mcpServer } }, null, 2));
put('.codex/config.toml', [
  `# ${GENERATED}`,
  '# Codex lit AGENTS.md + .agents/skills ; spécialistes dans .codex/agents/.',
  '[mcp_servers.unity-vrc-editor]',
  'command = "node"',
  'args = ["agents/mcp/server.mjs"]',
].join('\n'));
put('opencode.json', JSON.stringify({
  $schema: 'https://opencode.ai/config.json',
  instructions: ['AGENTS.md'],
  mcp: {
    'unity-vrc-editor': { type: 'local', command: ['node', 'agents/mcp/server.mjs'], enabled: true },
  },
}, null, 2));

// ---- Claude Code : hooks sûrs (vérification seule, aucun secret) ----
put('.claude/settings.json', JSON.stringify({
  hooks: {
    SessionStart: [{
      hooks: [{ type: 'command', command: 'node scripts/agent-verify.mjs --quiet' }],
    }],
    PostToolUse: [{
      matcher: 'Edit|Write|MultiEdit',
      hooks: [{ type: 'command', command: 'node scripts/agent-sync.mjs --check --quiet' }],
    }],
  },
  permissions: {
    deny: ['Read(./.env)', 'Bash(git push --force:*)', 'Bash(rm -rf:*)'],
  },
}, null, 2));

// ---- Découverte publique : llms.txt + manifeste machine ----
put('llms.txt', [
  '# Éditeur de map Unity WebXR VRChat',
  '',
  '> Éditeur de map VRChat-first dans le navigateur, calqué sur Unity',
  '> (Unity 2022.3.22f1, VRChat SDK Worlds 3.10.7) : édition solo ou en',
  '> rooms protégées par code, vocal P2P, WebXR, scripts TypeScript vers',
  '> Udon#, export zip Unity. Production : https://unity-multi-vrc.nicovers06.fr/',
  '',
  '## Documentation',
  '',
  '- [Documentation utilisateur](https://unity-multi-vrc.nicovers06.fr/docs) : démarrage, interface, objets VRChat, scripts, multi, VR, export, WebMCP, agents, dépannage. Chaque page existe en Markdown brut (/docs/<page>.md).',
  '- [Piloter avec WebMCP](https://unity-multi-vrc.nicovers06.fr/docs/webmcp) : les 71 outils structurés de l’éditeur ouvert (parité UI complète).',
  '- [Agents et orchestrateurs](https://unity-multi-vrc.nicovers06.fr/docs/agents) : Claude Code, Codex, OpenClaw et les autres, skills et MCP local.',
  '',
  '## Surfaces agent',
  '',
  `- WebMCP navigateur : ${counts.webmcpTools} outils dans la page ouverte (objets, composants VRChat, scripts, projet, Play, rooms, prefabs, export), annotations readOnly/consequential, erreurs en français.`,
  '- MCP local stdio (repo) : node agents/mcp/server.mjs — lecture projet/catalogues/docs, recherche, vérifications sûres, zéro secret.',
  '- Agent IA intégré : menu IA, LanguageModel Chrome en priorité, proxy Gemini serveur sinon, confirmation pour les actions sensibles. Clone VS Code (/vscode) : shaders custom synchronisés (Assets/Shaders), panneau assistant IA Ask (défaut)/Agent/Plan, modèle au choix (locale si compatible, Gemini 4 Hydrogène/Hélium, 3.5 Flash Lite via proxy serveur liste blanche), custom topbar draggable frame cachée uniquement.',
  `- Catalogue : ${counts.readyToPlace} objets prêts à poser, ${counts.components} composants attachables, ${counts.sdkPrefabs} prefabs officiels du SDK VRChat Worlds.`,
  '',
  '## Limites honnêtes',
  '',
  '- Export en placeholders documentés à brancher dans Unity ; Build & Publish dans Unity avec le SDK Worlds.',
  '- Téléphone : spectateur en édition ; tablette et PC : éditeur complet.',
  '- Multi mesh P2P 8 joueurs maximum ; sans TURN, certains NAT stricts peuvent bloquer le vocal.',
].join('\n'));

put('agent-manifest.json', JSON.stringify({
  name: 'unity-vrc-webxr-editor',
  title: 'Éditeur de map Unity WebXR VRChat',
  production: 'https://unity-multi-vrc.nicovers06.fr/',
  reference: { unity: '2022.3.22f1', vrchatSdkWorlds: '3.10.7' },
  counters: counts,
  instructions: 'AGENTS.md',
  skills: skillNames.map((name) => ({
    name,
    source: `agents/skills/${name}/SKILL.md`,
    mirrors: [`.agents/skills/${name}/SKILL.md`, `.claude/skills/${name}/SKILL.md`, `skills/${name}/SKILL.md`],
  })),
  specialists: specialists.map((s) => ({
    name: s.name, skills: s.skills,
    agents: {
      claude: `.claude/agents/${s.name}.md`,
      codex: `.codex/agents/${s.name}.toml`,
      generic: `.agents/agents/${s.name}.md`,
      copilot: `.github/agents/${s.name}.agent.md`,
      cursor: `.cursor/agents/${s.name}.md`,
      gemini: `.gemini/agents/${s.name}.md`,
      opencode: `.opencode/agent/${s.name}.md`,
      openclaw: `openclaw-agents/${s.name}.md`,
    },
  })),
  orchestrators: {
    claudeCode: ['CLAUDE.md', '.claude/skills/', '.claude/agents/', '.claude/settings.json', '.mcp.json'],
    codex: ['AGENTS.md', '.agents/skills/', '.codex/agents/', '.codex/config.toml'],
    openclaw: ['AGENTS.md', 'SOUL.md', 'TOOLS.md', 'IDENTITY.md', 'USER.md', 'skills/', 'openclaw-agents/'],
    copilot: ['.github/muse-instructions.md', '.github/agents/', '.vscode/mcp.json'],
    cursor: ['.cursor/rules/project.mdc', '.cursor/agents/', '.cursor/mcp.json'],
    gemini: ['GEMINI.md', '.gemini/agents/', '.gemini/settings.json'],
    windsurf: ['.windsurf/rules/project.md'],
    cline: ['.muserules/project.md'],
    continue: ['.continue/rules/project.md'],
    aider: ['CONVENTIONS.md', '.aider.conf.yml'],
    opencode: ['opencode.json', '.opencode/agent/'],
    zed: ['.rules'],
  },
  mcpLocal: { transport: 'stdio', command: 'node', args: ['agents/mcp/server.mjs'], secrets: false },
  webmcp: { tools: counts.webmcpTools, surface: 'navigateur, éditeur ouvert, parité UI complète' },
  docs: 'https://unity-multi-vrc.nicovers06.fr/docs',
}, null, 2));

// ---- Écriture ou contrôle ----
const stale = [];
for (const [rel, content] of outputs) {
  if (checkOnly) {
    if (!exists(rel) || read(rel) !== content) stale.push(rel);
  } else {
    const abs = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

if (checkOnly && stale.length) {
  console.error(`[agent-sync] ${stale.length} fichier(s) généré(s) périmé(s) : ${stale.join(', ')}`);
  console.error('[agent-sync] relance : node scripts/agent-sync.mjs');
  process.exit(1);
}
if (!quiet) {
  console.log(checkOnly
    ? `[agent-sync] OK : ${outputs.size} fichiers générés à jour (${skillNames.length} skills x3 miroirs, ${specialists.length} spécialistes x8 formats, shims + configs MCP + llms.txt + manifeste).`
    : `[agent-sync] ${outputs.size} fichiers générés écrits (${skillNames.length} skills x3 miroirs, ${specialists.length} spécialistes x8 formats, shims + configs MCP + llms.txt + manifeste, compteurs ${counts.webmcpTools}/${counts.readyToPlace}/${counts.components}/${counts.sdkPrefabs}).`);
} else if (checkOnly) {
  console.log('[agent-sync] miroirs agents à jour.');
}
