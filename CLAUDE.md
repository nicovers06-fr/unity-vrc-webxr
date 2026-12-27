# CLAUDE.md — Éditeur de map Unity WebXR VRChat

@AGENTS.md

## Compléments Claude Code

- **Skills projet** : `.claude/skills/<nom>/SKILL.md` — miroirs générés de
  `agents/skills/` par `node scripts/agent-sync.mjs`. Édite la source dans
  `agents/skills/`, jamais le miroir, puis relance la sync.
- **Sous-agents spécialistes** : `.claude/agents/*.md` (générés depuis
  `agents/specialists/`) — `editor-webmcp`, `vrchat-world`,
  `multiplayer-webrtc`, `scripts-udon`, `docs-specs`, `qa-release`.
  Chacun déclare ses skills dans le frontmatter `skills:` et les charge
  avant d'agir. Délègue-leur les revues de domaine ; ils lisent les
  mêmes invariants que toi.
- **MCP local** : `.mcp.json` déclare le serveur `unity-vrc-editor`
  (`node agents/mcp/server.mjs`, stdio, zéro secret) : lecture projet /
  catalogues / docs / specs, recherche code, vérifications sûres. Pour
  piloter l'éditeur **ouvert**, c'est WebMCP (70 outils dans la page),
  pas ce MCP.
- **Hooks** : `.claude/settings.json` lance `agent-verify --quiet` en
  début de session et `agent-sync --check --quiet` après édition. Si un
  hook signale un miroir périmé : `node scripts/agent-sync.mjs`, puis
  revérifie. Aucun hook ne déploie, ne pousse ni ne lit de secret.
- Avant tout push : grep de la nouveauté dans le code exporté + diff du
  commit vérifié sur GitHub (voir AGENTS.md, workflow §6). Jamais
  `.github/workflows/`.
