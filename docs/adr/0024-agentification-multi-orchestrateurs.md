# ADR-0024 — Agentification multi-orchestrateurs, source unique générée

Statut : Accepté (2026-12-27).

## Contexte

Le projet doit être évolutif par les orchestrateurs d'agents du marché,
surtout Claude Code, Codex et OpenClaw, en s'appuyant sur toutes ses
fonctionnalités et sa base de code. Chaque outil a ses conventions
(`CLAUDE.md`/`.claude/skills`/`.claude/agents`/`.mcp.json` ;
`AGENTS.md`/`.agents/skills` pour Codex et consorts ; `skills/` + bootstrap
workspace pour OpenClaw ; shims Cursor/Windsurf/Cline/Continue/Aider/Zed/
Copilot/Gemini/OpenCode). Copier les instructions dans chaque format
garantit une dérive silencieuse, déjà observée sur les compteurs WebMCP.

## Décision

**Source unique + génération scriptée + vérification.**
`AGENTS.md` porte les instructions communes ; `agents/skills/` les 9
skills métier ; `agents/specialists/` les 6 agents spécialistes déclarant
leurs `skills:` ; `agents/openclaw/` le bootstrap workspace ;
`agents/mcp/server.mjs` le MCP local stdio zéro secret.
`scripts/agent-sync.mjs` génère miroirs, fiches spécialistes par format,
shims, configs MCP, hooks Claude sûrs, `llms.txt` et `agent-manifest.json`
(compteurs lus dans le code). `scripts/agent-verify.mjs` échoue si un
généré est périmé, un lien cassé, un secret présent ou un compteur faux.
WebMCP reste la surface runtime (éditeur ouvert), le MCP local la surface
repo (lecture/vérifications en liste blanche), sans se recouvrir.

## Conséquences

- Ajouter un orchestrateur = un template dans le générateur, pas une copie.
- Les fichiers générés portent un en-tête « ne pas éditer » et la source.
- Le bundle déploie `llms.txt`/`agent-manifest.json` (découverte publique)
  mais jamais specs/ADR (ADR-0012 inchangé).
- Les hooks Claude ne font que vérifier ; aucun agent ne pousse
  `.github/workflows/` ni n'écrase le `package.json` public.

## Alternatives envisagées

- Copies manuelles par orchestrateur : rejetées (dérive prouvée).
- Uniquement `AGENTS.md` : rejeté, Claude/OpenClaw/Cursor perdent skills,
  spécialistes et MCP déclarés.
- Serveur MCP distant hébergé : rejeté, surface d'attaque et secrets ;
  le local stdio suffit, WebMCP couvre le runtime.
