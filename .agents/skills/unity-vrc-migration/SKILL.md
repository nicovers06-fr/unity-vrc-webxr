---
name: unity-vrc-migration
description: Modifier le schéma de données avec migrations parallèles SQLite (espace hébergé) et PostgreSQL (standalone), même numéro, contrat actions synchronisé. À utiliser pour toute table/colonne rooms, peers, signals ou workspace.
---

# Migration double SQLite + PostgreSQL

Lis `AGENTS.md`, `docs/specs/07-standalone-postgresql.md`, ADR-0002/0013/0021.
Deux runtimes, un contrat : espace hébergé SQLite/Drizzle, standalone
PostgreSQL/Node. **Jamais un seul des deux.**

## Checklist

1. `server/src/schema.ts` : table/colonne Drizzle, défauts sûrs pour les
   lignes existantes.
2. Nouvelle migration `drizzle/NNNN_<nom>.sql` (numéro suivant, jamais
   réécrire une migration appliquée ; `--> statement-breakpoint` entre
   instructions) **et** `server/postgres/migrations/NNNN_<nom>.sql` même
   numéro, dialecte PostgreSQL.
3. Actions des deux côtés : `server/src/actions.ts` **et**
   `server/standalone.mjs`, contrat reflété dans `client/src/api.ts`
   (requête + réponse), descriptions d'action en une phrase.
4. Invariants données : code de room hashé SHA-256 jamais en clair ni en
   URL ; pseudo jamais persisté comme préférence ni renvoyé à un client ;
   projet de room et projet solo dans des lignes distinctes ; TURN
   propriétaire uniquement.
5. Purge des valeurs héritées si un champ change de sens (exemple :
   migration 0005 pseudo) — dans les deux dialectes.

## Vérification

```bash
bun run typecheck
node server/test-standalone.mjs   # migrations PG + actions bout en bout
node server/websocket-relay/test.mjs
```

Spec 07 + ADR nouveau si la décision est structurante. En production, la
migration PostgreSQL tourne via `node server/migrate.mjs` dans le pipeline
de déploiement (spec 08) : ne jamais migrer la prod à la main sans preuve
`/health`.
