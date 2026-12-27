# Agents et orchestrateurs : Claude, Codex, OpenClaw et les autres

L'éditeur est **agentifié** : un agent peut le piloter, comprendre son code
et faire évoluer le projet, quel que soit l'orchestrateur que tu utilises.
Quatre surfaces complémentaires, chacune à sa place :

| Surface | Pour quoi | Où |
| --- | --- | --- |
| **WebMCP navigateur** | Piloter l'éditeur **ouvert** : 71 outils, tout ce qui se fait à la main | Dans la page (voir [WebMCP](webmcp.md)) |
| **MCP local** | Lire le repo, catalogues, documentation, lancer des vérifications sûres | `node agents/mcp/server.mjs` (stdio, zéro secret) |
| **Agent IA intégré** | Discuter et agir dans l'éditeur, avec confirmation | Menu IA (voir [L'agent IA intégré](ia.md)) |
| **`llms.txt` / manifeste** | Découverte par les agents web | `/llms.txt`, `/agent-manifest.json` |

## Le principe : une source unique

Tout part de **`AGENTS.md`** (instructions communes) et du dossier
**`agents/`** : 9 **skills** métier (composant VRChat, script Udon, outil
WebMCP, migration double, multi/room, doc, release, debug production,
import/export zip) et 6 **agents spécialistes** (`vrchat-world`,
`multiplayer-webrtc`, `scripts-udon`, `editor-webmcp`, `docs-specs`,
`qa-release`) qui référencent explicitement les skills qu'ils utilisent.

Les fichiers de chaque orchestrateur sont **générés** depuis cette source
par `node scripts/agent-sync.mjs` et contrôlés par
`node scripts/agent-verify.mjs` : aucun risque de copies divergentes.
`node scripts/agent-setup.mjs` vérifie ton environnement et réaffiche
l'enregistrement ci-dessous.

## Claude Code

Rien à enregistrer : à la racine du repo, Claude Code découvre
`CLAUDE.md` (qui importe `@AGENTS.md`), `.claude/skills/` (les 9 skills),
`.claude/agents/` (les 6 spécialistes, skills préchargés),
`.claude/settings.json` (hooks de vérification, aucun secret) et
`.mcp.json` (le MCP local). Lance `claude` à la racine du repo.

## Codex

Codex lit `AGENTS.md` et `.agents/skills/` ; les spécialistes sont dans
`.codex/agents/*.toml` et le MCP local est déclaré dans
`.codex/config.toml`. Lance `codex` à la racine du repo.

## OpenClaw

Pointe le **workspace OpenClaw sur la racine du repo** : `AGENTS.md`,
`SOUL.md`, `TOOLS.md`, `IDENTITY.md`, `USER.md` sont lus au démarrage, les
skills `skills/unity-vrc-*` (et `.agents/skills/`) sont découverts, et les
fiches spécialistes vivent dans `openclaw-agents/`. Si ton workspace est
ailleurs, copie ou lie symboliquement `skills/unity-vrc-*`, les fichiers
bootstrap et `openclaw-agents/` dedans, puis vérifie avec la commande de
liste des skills de ta version d'OpenClaw. Ces fichiers décrivent le
projet, jamais une personne : aucune donnée personnelle dedans.

## Les autres orchestrateurs

Shims générés aux emplacements conventionnels, tous pointant vers
`AGENTS.md` : Copilot (`.github/muse-instructions.md`,
`.github/agents/`, MCP `.vscode/mcp.json`), Cursor (`.cursor/rules/`,
`.cursor/agents/`, `.cursor/mcp.json`), Gemini (`GEMINI.md`,
`.gemini/agents/`, `.gemini/settings.json`), Windsurf
(`.windsurf/rules/`), Cline (`.muserules/`), Continue
(`.continue/rules/`), Aider (`CONVENTIONS.md`, `.aider.conf.yml`),
OpenCode (`opencode.json`, `.opencode/agent/`), Zed (`.rules`).

## Le MCP local en détail

`node agents/mcp/server.mjs` parle MCP en stdio, sans dépendance et sans
secret. Outils : vue d'ensemble du projet, compteurs réels du code
(71 outils WebMCP, 42 prêts à poser, 42 composants, 9 prefabs SDK), liste
des outils WebMCP, skills et spécialistes, documentation, lecture de
fichiers du repo (périmètre fermé : `.env` et bases locales refusés),
recherche code, checklists de changement par type, et vérifications sûres
en liste blanche (`agent-verify`, sync check, test relais, typecheck).
Il ne pilote pas l'éditeur ouvert — c'est WebMCP — et ne déploie rien.

## Faire évoluer l'agentification

Nouveau skill : crée `agents/skills/<nom>/SKILL.md`, lance
`node scripts/agent-sync.mjs && node scripts/agent-verify.mjs`.
Nouveau spécialiste : `agents/specialists/<nom>.md` avec ses `skills:`,
même sync — il apparaît dans les 8 formats d'agents. Nouvel orchestrateur :
ajoute son shim dans `scripts/agent-sync.mjs`, jamais une copie à la main.
