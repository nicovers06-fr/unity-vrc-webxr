# Agentification — source unique, tous orchestrateurs

Ce dossier est la **source unique** de l'agentification du projet. Tout le
reste est généré par `node scripts/agent-sync.mjs` et vérifié par
`node scripts/agent-verify.mjs` (miroirs à jour, liens valides, aucun
secret, compteurs 71/42/42/9, smoke test MCP). N'édite jamais un fichier
généré : édite la source, relance la sync.

## Sources (à éditer)

| Source | Contenu |
| --- | --- |
| `AGENTS.md` (racine) | Instructions communes à tous les orchestrateurs |
| `CLAUDE.md` (racine) | `@AGENTS.md` + compléments Claude Code |
| `agents/skills/<nom>/SKILL.md` | 9 skills métier réutilisables |
| `agents/specialists/*.md` | 6 agents spécialistes utilisant les skills (`skills:` en frontmatter) : `editor-webmcp`, `vrchat-world`, `multiplayer-webrtc`, `scripts-udon`, `docs-specs`, `qa-release` |
| `agents/openclaw/{SOUL,TOOLS,IDENTITY,USER}.md` | Bootstrap workspace OpenClaw (projet, sans données personnelles) |
| `agents/mcp/server.mjs` | Serveur MCP local stdio, zéro dépendance, zéro secret |

## Générés (ne pas éditer)

| Cible | Orchestrateur |
| --- | --- |
| `.agents/skills/`, `.agents/agents/` | Codex, Copilot, Gemini, Antigravity, Grok, Muse |
| `.claude/skills/`, `.claude/agents/`, `.claude/settings.json` | Claude Code (agents avec `skills:` en frontmatter) |
| `.codex/agents/*.toml` | Codex (agents spécialistes, skills imposés dans les instructions) |
| `.github/agents/*.agent.md` | Copilot (agents spécialistes, skills imposés) |
| `.cursor/agents/`, `.gemini/agents/`, `.opencode/agent/` | Cursor, Gemini, OpenCode (agents spécialistes, skills imposés) |
| `skills/`, `openclaw-agents/`, `SOUL.md`, `TOOLS.md`, `IDENTITY.md`, `USER.md` | OpenClaw (agents spécialistes, skills imposés) |
| `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `.gemini/settings.json`, `.codex/config.toml`, `opencode.json` | MCP local déclaré partout où le format est connu |
| `GEMINI.md`, `.github/muse-instructions.md`, `.cursor/rules/project.mdc`, `.windsurf/rules/project.md`, `.muserules/project.md`, `.continue/rules/project.md`, `CONVENTIONS.md` + `.aider.conf.yml`, `.rules` (Zed) | Shims pointant vers `AGENTS.md` |
| `llms.txt`, `agent-manifest.json` | Découverte publique (servis par le standalone, compteurs du code) |

## Surfaces agent, qui fait quoi

1. **WebMCP navigateur** (runtime) : 71 outils dans la page ouverte, parité
   complète avec l'UI manuelle. C'est la surface pour *piloter l'éditeur*.
2. **MCP local stdio** (`agents/mcp/server.mjs`) : lecture du repo,
   catalogues, docs/specs, recherche, vérifications sûres en liste blanche.
   C'est la surface pour *comprendre et vérifier le projet* depuis
   Claude/Codex/OpenClaw/Cursor/VS Code/Gemini/OpenCode.
3. **Agent IA intégré** (menu IA) : LanguageModel Chrome d'abord, proxy
   Gemini serveur sinon ; agit via le même registre que WebMCP, avec
   confirmation pour les actions `consequential`.
4. **`llms.txt` / `agent-manifest.json`** : découverte par les agents web,
   sans exposer specs/ADR (repo uniquement).

## Enregistrement par orchestrateur

- **Claude Code** : rien à faire, `CLAUDE.md` + `.claude/` + `.mcp.json`
  sont découverts à la racine du repo.
- **Codex** : `AGENTS.md` + `.agents/skills/` découverts ; MCP déclaré
  dans `.codex/config.toml`.
- **OpenClaw** : pointe le workspace sur la racine du repo — `AGENTS.md`,
  `SOUL.md`, `TOOLS.md`, `IDENTITY.md`, `USER.md` et `skills/` (et
  `.agents/skills/`) sont lus au démarrage. Si ton workspace OpenClaw est
  ailleurs, copie ou lie symboliquement `skills/unity-vrc-*` et les
  fichiers bootstrap, puis vérifie avec la commande de liste des skills
  de ta version d'OpenClaw. Aucune donnée personnelle dans ces fichiers :
  ils décrivent le projet, pas une personne.
- **Cursor / Windsurf / Cline / Continue / Zed / Copilot / Gemini /
  Aider / OpenCode** : shims générés à leurs emplacements conventionnels,
  tous renvoient à `AGENTS.md` ; MCP déclaré quand le format le permet.

## Évoluer

Nouveau skill : crée `agents/skills/<nom>/SKILL.md` (frontmatter
`name` = dossier, `description` déclenchante), lance
`node scripts/agent-sync.mjs && node scripts/agent-verify.mjs`, mets à
jour spec 09 / doc utilisateur si la surface publique change.
Nouvel orchestrateur : ajoute son shim dans `scripts/agent-sync.mjs`
(template pointant vers `AGENTS.md`), jamais une copie divergente.
