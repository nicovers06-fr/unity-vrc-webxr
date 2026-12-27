<!-- Fichier généré par scripts/agent-sync.mjs — ne pas éditer. Source unique : AGENTS.md + agents/ (voir agents/README.md). -->

# Conventions Aider — Éditeur de map Unity WebXR VRChat

Lis et suis **`AGENTS.md`** à la racine du repo : source unique des
instructions (produit VRChat-first, architecture, commandes, invariants,
workflow, déploiement). Skills métier : `.agents/skills/unity-vrc-*`.
Agents spécialistes : `.agents/agents/*.md` (chacun référence ses skills).
MCP local (lecture/vérifications, zéro secret) : `node agents/mcp/server.mjs`.
WebMCP navigateur : 71 outils dans l’éditeur ouvert (parité UI).

Aider lit ce fichier et `AGENTS.md` via `.aider.conf.yml` (read-only).
