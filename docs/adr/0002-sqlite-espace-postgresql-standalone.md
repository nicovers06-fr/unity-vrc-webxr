# ADR-0002 — SQLite dans l'espace, PostgreSQL en standalone, migrations parallèles

Statut : accepté. Spec associée : [07 — Standalone et bases](../specs/07-standalone-postgresql.md).

## Contexte

Le produit vit à deux endroits : l'espace Muse hébergé (base SQLite intégrée imposée par la plateforme ; un stockage externe y bloquerait la publication du lien public) et l'instance auto-hébergée de production sur alwaysdata, où le propriétaire a demandé PostgreSQL. Le modèle de données est le même des deux côtés : `rooms`, `peers`, `signals`, `workspace_state`.

## Décision

Deux systèmes de migrations **parallèles**, même numérotation, même intention :

- `drizzle/NNNN_*.sql` — SQLite, espace Muse ;
- `server/postgres/migrations/NNNN_*.sql` — PostgreSQL, standalone, appliquées au démarrage et par `node server/migrate.mjs`, suivies dans `_migrations`, chacune en transaction.

Règle : tout changement de schéma = une migration dans **chaque** système, même numéro, jamais un seul des deux. La parité (tables et colonnes finales) est vérifiée automatiquement par `server/test-standalone.mjs` qui rejoue les deux jeux de migrations.

```mermaid
flowchart LR
    CH["Changement de schéma"] --> M1["drizzle/NNNN_*.sql<br/>SQLite"]
    CH --> M2["server/postgres/migrations/NNNN_*.sql<br/>PostgreSQL"]
    M1 --> ESP["Espace Muse"]
    M2 --> STD["Standalone / production"]
    M1 -. "parité testée en CI" .- M2
```

## Conséquences

- Même comportement fonctionnel des deux côtés ; le client ne connaît pas la base.
- Double écriture à chaque évolution de schéma, compensée par le test de parité.
- Types SQL tenus au plus petit dénominateur commun (texte, entiers, réels, JSON en texte).

## Alternatives envisagées

- **PostgreSQL partout** : impossible dans l'espace hébergé sans bloquer la publication.
- **SQLite partout** : rejeté par le propriétaire pour la production auto-hébergée.
- **ORM unique multi-dialecte** : le standalone doit rester quasi sans dépendance (seul `pg`) ; le SQL direct des deux côtés est plus simple et auditable.
