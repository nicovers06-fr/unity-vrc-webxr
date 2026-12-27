#!/usr/bin/env node
// Test de l'agentification : cohérence complète (agent-verify), setup en
// mode contrôle, et protocole MCP local au-delà du smoke test (resources,
// prompts, refus traversée, checklist). Lancement : node scripts/test-agents.mjs
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failed = true;
};

const verify = spawnSync('node', ['scripts/agent-verify.mjs', '--quiet'],
  { cwd: ROOT, encoding: 'utf8' });
check('agent-verify (miroirs, liens, secrets, compteurs, MCP)', verify.status === 0,
  (verify.stderr || '').trim().split('\n')[0] ?? '');

const setup = spawnSync('node', ['scripts/agent-setup.mjs', '--check'],
  { cwd: ROOT, encoding: 'utf8' });
check('agent-setup --check', setup.status === 0
  && setup.stdout.includes('Claude Code') && setup.stdout.includes('Codex')
  && setup.stdout.includes('OpenClaw'));

const out = await new Promise((resolve) => {
  const child = spawn('node', ['agents/mcp/server.mjs'], { cwd: ROOT });
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; });
  const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  send({ jsonrpc: '2.0', id: 2, method: 'resources/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'prompts/list' });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_project_file', arguments: { path: '../.env' } } });
  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_change_checklist', arguments: { kind: 'webmcp' } } });
  send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'list_agent_skills', arguments: {} } });
  setTimeout(() => { child.kill(); resolve(buf); }, 1500);
});
const replies = out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const byId = (id) => replies.find((r) => r.id === id);
check('MCP resources/list', (byId(2)?.result?.resources?.length ?? 0) >= 5);
check('MCP prompts/list', (byId(3)?.result?.prompts?.length ?? 0) >= 4);
check('MCP refuse la traversée ../.env', byId(4)?.result?.isError === true);
check('MCP checklist webmcp -> skill unity-vrc-webmcp',
  (byId(5)?.result?.content?.[0]?.text ?? '').includes('unity-vrc-webmcp'));
const skillsText = byId(6)?.result?.content?.[0]?.text ?? '';
check('MCP skills + spécialistes référencés',
  skillsText.includes('unity-vrc-composant') && skillsText.includes('vrchat-world'));

if (failed) process.exit(1);
console.log('[test-agents] OK : agentification cohérente et MCP local conforme.');
