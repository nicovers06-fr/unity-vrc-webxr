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

## Structure de données

Schéma identique des deux côtés (`server/src/schema.ts` côté SQLite, migrations PostgreSQL côté standalone). Aucune clé étrangère déclarée : les relations sont logiques (marquées `FK` ci-dessous) et le nettoyage est applicatif, par TTL.

```mermaid
erDiagram
    rooms {
        text code_hash PK "SHA-256 de vrchat-map-room:CODE, code jamais en clair"
        text scene_json "projet de la room : SceneData en JSON, 600 000 car. max"
        text blueprint_id "Blueprint ID du projet de la room (0004)"
        text prefabs_json "prefabs du projet de la room en JSON (0004)"
        int scene_version "incrémenté à chaque saveScene"
        text updated_by "peerId du dernier auteur du snapshot"
        int created_at "epoch ms"
        int updated_at "epoch ms"
    }
    peers {
        text id PK "peerId généré par le client"
        text room_hash FK "vers rooms.code_hash, relation logique"
        text pseudo "24 car. max"
        text color "couleur d avatar hex"
        text pos "JSON [x, y, z], défaut [0, 1.6, 4]"
        real yaw "orientation horizontale, radians"
        int mic "0 ou 1"
        int last_seen "epoch ms, TTL 20 s sans heartbeat"
    }
    signals {
        int id PK "auto-incrément, curseur de pollSignals"
        text room_hash FK "vers rooms.code_hash, relation logique"
        text from_peer "peerId émetteur, appartenance vérifiée"
        text to_peer "peerId destinataire"
        text payload "JSON SDP ou ICE, 120 000 car. max, voir ADR-0004"
        int created_at "epoch ms, TTL 5 min"
    }
    workspace_state {
        text id PK "ligne unique main"
        text scene_json "SceneData du propriétaire en JSON, voir ADR-0001"
        text prefabs_json "tableau Prefab en JSON, défaut []"
        text blueprint_id "blueprint VRChat du monde"
        text pseudo "héritée, toujours vide depuis 0005 (ADR-0021)"
        text color "couleur d avatar, défaut #ff7a1a"
        text relay_url "URL wss du relais, seule valeur lue par un invité"
        text turn_url "serveur TURN, propriétaire uniquement"
        text turn_user "propriétaire uniquement"
        text turn_cred "propriétaire uniquement, jamais exposé"
        int updated_at "epoch ms"
    }
    _migrations {
        text id PK "nom de fichier de migration, PostgreSQL uniquement"
        int applied_at "epoch ms, BIGINT côté PostgreSQL"
    }
    rooms ||--o{ peers : "contient, max 8 joueurs"
    rooms ||--o{ signals : "boîte aux lettres de signalisation"
```

`workspace_state` est indépendante des rooms : une seule ligne `main`, projet **solo** et préférences du propriétaire, jamais lue par un invité hormis `relay_url`, jamais lue ni écrite par une room (1 projet par room, ADR-0013). Le contenu de `scene_json` et `prefabs_json` est le modèle de scène décrit dans l'ADR-0001, sérialisé en JSON texte (plus petit dénominateur commun des deux dialectes).

Correspondance des deux jeux de migrations, même numéro, même intention :

| # | SQLite — `drizzle/` (espace) | PostgreSQL — `server/postgres/migrations/` (standalone) |
| --- | --- | --- |
| 0001 | `0001_initial.sql` : tables d'échafaudage `entries`, `entry_details` | `0001_initial.sql` : volontairement vide (`SELECT 1`), garde la correspondance des numéros |
| 0002 | `0002_rooms_peers_signals.sql` : supprime l'échafaudage, crée `rooms`, `peers`, `signals` | `0002_rooms_peers_signals.sql` : crée les mêmes tables + index `peers_room_hash_idx`, `signals_room_to_idx` |
| 0003 | `0003_workspace_state.sql` : crée `workspace_state` | `0003_workspace_state.sql` : crée la même table |
| 0004 | `0004_room_project_blueprint_prefabs.sql` : `rooms.blueprint_id` + `rooms.prefabs_json` (projet complet par room, ADR-0013) | `0004_room_project_blueprint_prefabs.sql` : mêmes colonnes |
| 0005 | `0005_purge_pseudo_workspace.sql` : purge du pseudo partagé de `workspace_state` (ADR-0021) | `0005_purge_pseudo_workspace.sql` : même purge |

Correspondance des types : epoch ms `INTEGER` (SQLite) → `BIGINT` (PostgreSQL), `REAL` → `DOUBLE PRECISION`, `INTEGER PRIMARY KEY AUTOINCREMENT` → `BIGSERIAL`, `TEXT` inchangé. Toute évolution future ajoute la paire `NNNN` suivante dans les deux systèmes, jamais un seul.

## Conséquences

- Même comportement fonctionnel des deux côtés ; le client ne connaît pas la base.
- Double écriture à chaque évolution de schéma, compensée par le test de parité.
- Types SQL tenus au plus petit dénominateur commun (texte, entiers, réels, JSON en texte).

## Alternatives envisagées

- **PostgreSQL partout** : impossible dans l'espace hébergé sans bloquer la publication.
- **SQLite partout** : rejeté par le propriétaire pour la production auto-hébergée.
- **ORM unique multi-dialecte** : le standalone doit rester quasi sans dépendance (seul `pg`) ; le SQL direct des deux côtés est plus simple et auditable.
