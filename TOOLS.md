<!-- Fichier généré par scripts/agent-sync.mjs — ne pas éditer. Source unique : AGENTS.md + agents/ (voir agents/README.md). Source : agents/openclaw/TOOLS.md -->

# TOOLS.md — outils du projet (workspace OpenClaw)

## Commandes

```bash
bun install && bun run typecheck && bun run build:client
node server/standalone.mjs            # front+back+relais+docs, un port
node server/test-standalone.mjs       # bout en bout standalone
node scripts/agent-sync.mjs           # régénère miroirs/shims agents
node scripts/agent-verify.mjs         # cohérence agentification
node scripts/agent-setup.mjs          # environnement + enregistrement
node agents/mcp/server.mjs            # MCP local stdio (zéro secret)
```

## Surfaces

- **WebMCP** : 70 outils dans l'éditeur ouvert (parité UI) — piloter la map.
- **MCP local** : lecture repo/catalogues/docs/specs, recherche,
  vérifications sûres — comprendre et vérifier, ne déploie rien.
- **Skills** : `skills/unity-vrc-*` (composant, script Udon, WebMCP,
  migration, multi-room, doc/spec/ADR, release, debug prod, import/export).
- **Spécialistes** : `.agents/agents/*.md`, chacun référence ses skills.

## Notes locales

Ajoute ici uniquement des notes d'environnement non sensibles (chemins,
ports, versions d'outils). Jamais de secret, de token ou de donnée
personnelle : ce fichier est versionné.
