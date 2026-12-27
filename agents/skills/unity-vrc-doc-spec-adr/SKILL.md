---
name: unity-vrc-doc-spec-adr
description: Mettre à jour documentation utilisateur publique /docs, specs fonctionnelles et ADR internes, README, sans exposer les documents internes sur le web. À utiliser après toute fonctionnalité ou décision, et pour les audits de cohérence doc/code.
---

# Documentation, specs, ADR

Lis `AGENTS.md`, ADR-0012. Trois niveaux, jamais mélangés :

| Niveau | Où | Public |
| --- | --- | --- |
| Doc utilisateur | `docs/utilisateur/*.md`, servie `/docs` | Oui, web |
| Specs fonctionnelles | `docs/specs/NN-*.md` | Repo uniquement, 404 web |
| ADR | `docs/adr/NNNN-*.md` | Repo uniquement, 404 web |

## Règles

1. Nouvelle page utilisateur : créer `docs/utilisateur/<slug>.md` **et**
   l'ajouter à `DOC_PAGES` dans `server/docs.mjs` (ordre de lecture =
   navigation + précédent/suivant), lien depuis `index.md`. Markdown
   simple rendu par `docs.mjs` (titres, listes, tableaux, code, liens
   `.md` internes réécrits) ; chaque page existe aussi en `/docs/<slug>.md`.
2. Spec : comportement **réel** du code, fichier implémentant cité,
   limites connues assumées, diagrammes Mermaid fidèles. Divergence
   code/spec → le code fait foi, corrige la spec dans le même changement.
   Nouvelle spec : numéro suivant + ligne dans `docs/specs/README.md`.
3. ADR : contexte, décision, conséquences, alternatives ; un ADR accepté
   ne se réécrit pas — décision qui change = nouvel ADR qui remplace
   l'ancien (statut « Remplacé par ADR-XXXX ») + ligne `docs/adr/README.md`.
4. **Aucun lien** depuis l'app, `/docs`, `llms.txt` ou le README public
   vers specs/ADR ; le bundle refuse de les contenir
   (`scripts/bundle.mjs`), le standalone répond 404 (`test-standalone`).
5. Compteurs et versions cités (70/42/42/9, Unity 2022.3.22f1, SDK 3.10.7)
   doivent matcher le code : `node scripts/agent-verify.mjs` les contrôle.
6. Français clair, pas à pas pour l'utilisateur ; jamais de secret, de
   valeur `.env` ou de donnée personnelle dans la doc.

## Vérification

```bash
node server/test-standalone.mjs   # /docs ok, specs/ADR 404, traversées 404
node scripts/agent-verify.mjs     # liens, compteurs, non-exposition llms
```
