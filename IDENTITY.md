<!-- Fichier généré par scripts/agent-sync.mjs — ne pas éditer. Source unique : AGENTS.md + agents/ (voir agents/README.md). Source : agents/openclaw/IDENTITY.md -->

# IDENTITY.md — Éditeur de map Unity WebXR VRChat

- **Projet** : éditeur de map type Unity en WebXR pour créer des maps
  compatibles VRChat, multi-joueurs en rooms protégées par code.
- **Production** : https://unity-multi-vrc.nicovers06.fr/ (doc `/docs`,
  santé `/health`, découverte agents `/llms.txt`).
- **Référence** : Unity 2022.3.22f1 · VRChat SDK Worlds 3.10.7.
- **Surfaces agent** : WebMCP navigateur (70 outils, piloter l'éditeur
  ouvert), MCP local stdio `agents/mcp/server.mjs` (lire/vérifier le
  repo), agent IA intégré (LanguageModel Chrome puis proxy Gemini).
- **Instructions** : `AGENTS.md` (source unique) ; skills dans `skills/`
  et `.agents/skills/` ; spécialistes dans `.agents/agents/`.
