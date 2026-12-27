---
name: unity-vrc-release
description: Release et déploiement alwaysdata (CI, bundle, SCP, restart API, /health), export repo public sans écraser package.json, vérification grep et diff GitHub. À utiliser pour publier une version ou préparer un push.
---

# Release / déploiement

Lis `AGENTS.md`, `docs/specs/08-ci-cd-alwaysdata.md`, ADR-0006/0007/0008.
Production : https://unity-multi-vrc.nicovers06.fr/.

## Avant de pousser

1. Pipeline local vert : `bun run typecheck`, tests client du domaine
   (`bun client/test-*.ts`), `node server/test-standalone.mjs`,
   `node server/websocket-relay/test.mjs`, `bun run build:client`,
   `node scripts/agent-verify.mjs`.
2. Réexport complet espace → repo en **préservant le `package.json`
   public** (jamais celui de l'espace, dépendances `file:` locales) ;
   n'y ajouter que des scripts publics valides. Images base64 texte
   uniquement, push UTF-8.
3. **Grep de la nouveauté** dans le code exporté : elle doit exister dans
   ce qui part. Après push, **vérifier le diff du commit sur GitHub**
   (un commit vide a déjà été livré) avant d'annoncer « terminé ».
4. `.github/workflows/` : jamais poussé par un agent (permission
   `workflows` absente), le propriétaire copie le workflow lui-même.
5. Aucun secret dans le diff : `.env` non commité, valeurs jamais dans
   code/doc/logs ; seuls les noms vivent dans `.env.example`.

## Déploiement (CI alwaysdata)

Build front → `node scripts/bundle.mjs --env-file .env --out bundle`
(specs/ADR exclus et vérifiés absents, doc `/docs` incluse) → SCP par mot
de passe → migration PostgreSQL `node server/migrate.mjs` → restart via
API alwaysdata → preuve `GET /health` (front, base, docs, relais, IA
configurée booléen). En cas d'échec : erreur française + détail brut
(statut/corps amont), jamais de succès silencieux ni de retry aveugle sur
une étape qui a pu commiter.

## Après

Vérifie en ligne : `/`, `/docs`, `/health`, `/llms.txt`,
`/agent-manifest.json`, et la fonctionnalité livrée elle-même. Annonce
avec le commit et la preuve, limites honnêtes incluses.
