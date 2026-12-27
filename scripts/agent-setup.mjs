#!/usr/bin/env node
// Installation/vérification de l'agentification pour tous les
// orchestrateurs : contrôle l'environnement (Node, Bun), régénère les
// miroirs/shims, vérifie la cohérence, puis affiche l'enregistrement
// exact par orchestrateur (Claude Code, Codex, OpenClaw en priorité).
//
//   node scripts/agent-setup.mjs [--check] [--orchestrator claude|codex|openclaw|autres]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const onlyIdx = process.argv.indexOf('--orchestrator');
const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null;

const version = (cmd) => {
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? (r.stdout || r.stderr).trim().split('\n')[0] : null;
};
const nodeVersion = version('node');
const bunVersion = version('bun');
console.log(`[agent-setup] Node : ${nodeVersion ?? 'ABSENT (requis >= 18 pour le MCP local et le standalone)'}`);
console.log(`[agent-setup] Bun : ${bunVersion ?? 'absent (requis pour build/typecheck/tests client, pas pour le MCP)'}`);
if (!nodeVersion) process.exit(1);

const run = (args) => spawnSync('node', args, { cwd: ROOT, stdio: 'inherit' }).status;
if (!checkOnly && run(['scripts/agent-sync.mjs']) !== 0) process.exit(1);
if (run(['scripts/agent-verify.mjs', '--quiet']) !== 0) {
  console.error('[agent-setup] vérification en échec : corrige ci-dessus, puis relance.');
  process.exit(1);
}

const sections = {
  claude: [
    'Claude Code — rien à enregistrer, découverte à la racine du repo :',
    '  CLAUDE.md (@AGENTS.md), .claude/skills/ (9 skills),',
    '  .claude/agents/ (6 spécialistes, skills préchargés),',
    '  .claude/settings.json (hooks de vérification), .mcp.json (MCP local).',
    '  Lance `claude` à la racine ; /agents et /mcp doivent lister le projet.',
  ],
  codex: [
    'Codex — découverte à la racine du repo :',
    '  AGENTS.md, .agents/skills/ (9 skills), .codex/agents/*.toml',
    '  (6 spécialistes), .codex/config.toml (MCP local unity-vrc-editor).',
    '  Lance `codex` à la racine du repo.',
  ],
  openclaw: [
    'OpenClaw — pointe le workspace sur la racine du repo :',
    '  AGENTS.md + SOUL.md + TOOLS.md + IDENTITY.md + USER.md lus au',
    '  démarrage, skills/unity-vrc-* (et .agents/skills/) découverts,',
    '  fiches spécialistes dans openclaw-agents/.',
    '  Workspace ailleurs : copie ou lie skills/unity-vrc-*, les fichiers',
    '  bootstrap et openclaw-agents/ dans ton workspace OpenClaw, puis',
    '  vérifie avec la commande de liste des skills de ta version.',
    '  Aucune donnée personnelle dans ces fichiers (projet uniquement).',
  ],
  autres: [
    'Autres orchestrateurs — shims générés, tous vers AGENTS.md :',
    '  Copilot .github/muse-instructions.md + .github/agents/ + .vscode/mcp.json',
    '  Cursor .cursor/rules/project.mdc + .cursor/agents/ + .cursor/mcp.json',
    '  Gemini GEMINI.md + .gemini/agents/ + .gemini/settings.json',
    '  Windsurf .windsurf/rules/ · Cline .muserules/ · Continue .continue/rules/',
    '  Aider CONVENTIONS.md + .aider.conf.yml · OpenCode opencode.json + .opencode/agent/',
    '  Zed .rules · découverte web llms.txt + agent-manifest.json',
    '  WebMCP navigateur : 70 outils dans l’éditeur ouvert (parité UI).',
  ],
};
for (const [key, lines] of Object.entries(sections)) {
  if (only && only !== key) continue;
  console.log(`\n${lines.join('\n')}`);
}
console.log('\n[agent-setup] OK. Source unique : AGENTS.md + agents/ ; après édition : node scripts/agent-sync.mjs');
