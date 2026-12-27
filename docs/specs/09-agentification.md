# Spec 09 — Agentification multi-orchestrateurs

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : source unique `AGENTS.md` + `agents/` (skills,
spécialistes, bootstrap OpenClaw, MCP local), générateur
`scripts/agent-sync.mjs`, vérification `scripts/agent-verify.mjs`,
installation `scripts/agent-setup.mjs`, test `scripts/test-agents.mjs`.
Décision : ADR-0024. Doc publique : page « Agents et orchestrateurs ».

## 1. Principe

Le projet est évolutif par **tous les orchestrateurs du marché**, surtout
Claude Code, Codex et OpenClaw, sans duplication qui dérive : une source
unique, des miroirs/shims **générés**, un contrôle de cohérence scripté.
Quatre surfaces : WebMCP navigateur (piloter l'éditeur ouvert, spec 06),
MCP local stdio (lire/vérifier le repo), agent IA intégré (spec 01,
ADR-0015), `llms.txt` + `agent-manifest.json` (découverte web).

## 2. Source unique et générés

| Source (éditée) | Générés (jamais édités) |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md` | shims `GEMINI.md`, Copilot, Cursor, Windsurf, Cline, Continue, Aider, Zed |
| `agents/skills/<nom>/SKILL.md` (9) | `.agents/skills/`, `.claude/skills/`, `skills/` (OpenClaw) |
| `agents/specialists/*.md` (6) | `.claude/agents/`, `.codex/agents/*.toml`, `.agents/agents/`, `.github/agents/`, `.cursor/agents/`, `.gemini/agents/`, `.opencode/agent/`, `openclaw-agents/` |
| `agents/openclaw/*.md` | `SOUL.md`, `TOOLS.md`, `IDENTITY.md`, `USER.md` racine |
| compteurs du code | `llms.txt`, `agent-manifest.json` |

Chaque spécialiste déclare `skills:` en frontmatter source ; le générateur
les répercute en frontmatter quand le format le supporte (Claude `skills:`,
`.agents` `skills: [...]`) et en section « Skills imposés » partout, avec
rôle, périmètre, outils et critères de done du corps source.
Configs MCP générées : `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`,
`.gemini/settings.json`, `.codex/config.toml`, `opencode.json`.
Hooks Claude (`.claude/settings.json`) : vérification seule
(`agent-verify --quiet` en session, `agent-sync --check` après édition),
permissions deny `.env`/force-push/`rm -rf`, aucun secret, aucune action
destructive automatique.

## 3. MCP local

`agents/mcp/server.mjs` : stdio JSON-RPC, zéro dépendance, zéro secret.
`initialize/ping/tools/list/tools/call/resources/*/prompts/*`. Outils :
`project_overview`, `catalog_counts`, `list_webmcp_tools`,
`list_agent_skills`, `list_docs`, `read_project_file` (périmètre fermé,
`.env`/bases/générés/traversées refusés), `search_project`,
`run_verification` (liste blanche : agent-verify, sync-check, relay-test,
typecheck), `get_change_checklist`. Il ne pilote pas l'éditeur ouvert
(WebMCP), ne déploie pas, n'écrit rien.

## 4. Runtime

Le standalone sert `/llms.txt` et `/agent-manifest.json` (copiés dans
`client/dist` par `client/build.mjs` depuis la racine générée, bundle
inclus) et `/health` expose `agents` (présence + compteurs). L'éditeur
expose Help > Agents & orchestrateurs et `set_editor_view`
dialog=`agents` (parité WebMCP) ; `get_editor_state.agents` décrit les
surfaces. Specs/ADR restent hors web, hors `llms.txt`, hors doc publique.

## 5. Vérification

`node scripts/agent-verify.mjs` : sync à jour, compteurs 70/42/42/9 lus
dans le code, frontmatter/miroirs des 9 skills, 6 spécialistes × 8 formats
avec skills référencés, entrées orchestrateurs, liens relatifs, scan
secrets, non-exposition, smoke MCP (dont refus `.env`).
`node scripts/test-agents.mjs` ajoute setup et protocole MCP étendu.
Limites : les formats d'orchestrateurs évoluent ; un format qui change se
corrige dans `agent-sync.mjs` (un seul endroit), jamais dans les générés.
