#!/usr/bin/env node
// Vérification de cohérence de l'agentification (tous orchestrateurs) :
// miroirs/shims à jour, frontmatter skills/spécialistes, liens relatifs
// valides, aucun secret, compteurs 71/42/42/9, non-exposition specs/ADR
// dans llms.txt et la doc publique agents, smoke test du MCP local.
//
//   node scripts/agent-verify.mjs [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { counters } from '../agents/mcp/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quiet = process.argv.includes('--quiet');
const failures = [];
const check = (name, cond, extra = '') => {
  if (!quiet) console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failures.push(name);
};
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// 1. Miroirs et shims à jour (source unique agents/ + AGENTS.md).
const sync = spawnSync('node', ['scripts/agent-sync.mjs', '--check', '--quiet'],
  { cwd: ROOT, encoding: 'utf8' });
check('miroirs/shims agents à jour', sync.status === 0,
  (sync.stderr || sync.stdout || '').trim().split('\n')[0] ?? '');

// 2. Compteurs réels du code.
const counts = counters();
check('compteurs 71 WebMCP / 42 prêts à poser / 42 composants / 9 prefabs SDK',
  counts.webmcpTools === 71 && counts.readyToPlace === 42
    && counts.components === 42 && counts.sdkPrefabs === 9,
  JSON.stringify(counts));
const manifest = JSON.parse(read('agent-manifest.json'));
check('manifeste aligné sur les compteurs du code',
  JSON.stringify(manifest.counters) === JSON.stringify(counts));

// 3. Skills : frontmatter name = dossier, description présente, 3 miroirs.
const skillNames = fs.readdirSync(path.join(ROOT, 'agents/skills')).sort();
for (const name of skillNames) {
  const text = read(`agents/skills/${name}/SKILL.md`);
  check(`skill ${name} frontmatter`,
    text.includes(`\nname: ${name}\n`) && /^description: .{40,}$/m.test(text));
  for (const mirror of [`.agents/skills/${name}/SKILL.md`,
    `.claude/skills/${name}/SKILL.md`, `skills/${name}/SKILL.md`]) {
    check(`skill ${name} miroir ${mirror}`, exists(mirror) && read(mirror) === text);
  }
}

// 4. Spécialistes : skills référencés existants, formats par orchestrateur.
const specialistFiles = fs.readdirSync(path.join(ROOT, 'agents/specialists'))
  .filter((f) => f.endsWith('.md')).sort();
for (const file of specialistFiles) {
  const text = read(`agents/specialists/${file}`);
  const name = text.match(/^name: (.+)$/m)?.[1];
  const skills = (text.match(/^skills: (.+)$/m)?.[1] ?? '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  check(`spécialiste ${name} skills valides`,
    skills.length > 0 && skills.every((s) => skillNames.includes(s)), skills.join(', '));
  for (const target of [`.claude/agents/${name}.md`, `.codex/agents/${name}.toml`,
    `.agents/agents/${name}.md`, `.github/agents/${name}.agent.md`,
    `.cursor/agents/${name}.md`, `.gemini/agents/${name}.md`,
    `.opencode/agent/${name}.md`, `openclaw-agents/${name}.md`]) {
    check(`spécialiste ${name} -> ${target}`,
      exists(target) && skills.every((s) => read(target).includes(s)));
  }
}

// 5. Entrées orchestrateurs présentes.
for (const rel of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CONVENTIONS.md',
  '.github/muse-instructions.md', '.cursor/rules/project.mdc',
  '.windsurf/rules/project.md', '.muserules/project.md',
  '.continue/rules/project.md', '.rules', '.aider.conf.yml', 'opencode.json',
  '.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json', '.gemini/settings.json',
  '.codex/config.toml', '.claude/settings.json', 'SOUL.md', 'TOOLS.md',
  'IDENTITY.md', 'USER.md', 'llms.txt', 'agent-manifest.json']) {
  check(`entrée orchestrateur ${rel}`, exists(rel));
}
check('CLAUDE.md importe @AGENTS.md', read('CLAUDE.md').includes('@AGENTS.md'));

// 6. Liens relatifs valides dans les documents agents.
const linkDocs = ['AGENTS.md', 'CLAUDE.md', 'agents/README.md',
  ...skillNames.map((n) => `agents/skills/${n}/SKILL.md`)];
for (const rel of linkDocs) {
  for (const match of read(rel).matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    const resolved = path.normalize(path.join(path.dirname(rel), target));
    check(`lien ${rel} -> ${target}`, exists(resolved));
  }
}

// 7. Aucun secret dans les fichiers agents (sources + générés).
const secretPatterns = [
  /sk-[A-Za-z0-9]{20,}/, /ghp_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/,
  /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(GEMINI_API_KEY|DATABASE_URL|POSTGRES_PASSWORD)\s*=\s*[^\s<][^\s]*/,
];
const agentFiles = [...linkDocs, 'llms.txt', 'agent-manifest.json', '.mcp.json',
  '.claude/settings.json', '.codex/config.toml', 'opencode.json',
  'SOUL.md', 'TOOLS.md', 'IDENTITY.md', 'USER.md'];
for (const rel of agentFiles) {
  const text = read(rel);
  check(`aucun secret dans ${rel}`, !secretPatterns.some((re) => re.test(text)));
}

// 8. Non-exposition : llms.txt et doc publique agents sans specs/ADR.
check('llms.txt sans lien specs/ADR',
  !/docs\/(specs|adr)|\/(specs|adr)\//.test(read('llms.txt')));
if (exists('docs/utilisateur/agents.md')) {
  check('doc publique agents sans lien specs/ADR',
    !/\]\([^)]*(specs|adr)/.test(read('docs/utilisateur/agents.md')));
}

// 9. Smoke test MCP local : initialize + tools/list + catalog_counts.
const smoke = await new Promise((resolve) => {
  const child = spawn('node', ['agents/mcp/server.mjs'], { cwd: ROOT });
  let out = '';
  const timer = setTimeout(() => { child.kill(); resolve({ ok: false, out }); }, 15_000);
  child.stdout.on('data', (d) => { out += d; });
  child.on('error', () => { clearTimeout(timer); resolve({ ok: false, out }); });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'catalog_counts', arguments: {} } })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_project_file', arguments: { path: '.env' } } })}\n`);
  setTimeout(() => { clearTimeout(timer); child.kill(); resolve({ ok: true, out }); }, 1500);
});
const replies = smoke.out.split('\n').filter(Boolean)
  .map((line) => { try { return JSON.parse(line); } catch { return null; } })
  .filter(Boolean);
const toolsReply = replies.find((r) => r.id === 2);
const countsReply = replies.find((r) => r.id === 3);
const envReply = replies.find((r) => r.id === 4);
check('MCP initialize + tools/list', Boolean(replies.find((r) => r.id === 1))
  && (toolsReply?.result?.tools?.length ?? 0) >= 8,
  `${toolsReply?.result?.tools?.length ?? 0} outils`);
check('MCP catalog_counts = compteurs du code',
  (countsReply?.result?.content?.[0]?.text ?? '').includes('"webmcpTools": 71'));
check('MCP refuse de lire .env', envReply?.result?.isError === true);

if (failures.length) {
  console.error(`[agent-verify] ÉCHEC : ${failures.length} contrôle(s) — ${failures.join(' ; ')}`);
  process.exit(1);
}
console.log(quiet
  ? '[agent-verify] OK : agentification cohérente (Claude/Codex/OpenClaw/autres).'
  : `[agent-verify] OK : ${skillNames.length} skills, ${specialistFiles.length} spécialistes, compteurs ${counts.webmcpTools}/${counts.readyToPlace}/${counts.components}/${counts.sdkPrefabs}, MCP local fonctionnel.`);
