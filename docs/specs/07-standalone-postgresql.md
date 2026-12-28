# Spec 07 — Standalone, bases de données, modèle de données, documentation /docs

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `server/standalone.mjs`, `server/docs.mjs`, `server/migrate.mjs`, `server/websocket-relay/`, actions espace `server/src/actions.ts` + `server/src/schema.ts`, client API `client/src/api.ts`. Décisions : ADR-0002, ADR-0003, ADR-0006, ADR-0012.

## 1. Deux hébergements, un contrat

```mermaid
flowchart TB
    subgraph "Client unique (React)"
        API["api.ts : POST ./actions {action, args} → {data} | {error}"]
    end
    subgraph "Espace Muse hébergé"
        ACT["server/src/actions.ts<br/>defineAction + zod, ctx.viewer.isOwner"]
        SQLITE[("SQLite intégré<br/>drizzle/*.sql")]
        ACT --> SQLITE
    end
    subgraph "Auto-hébergé (production)"
        STD["server/standalone.mjs<br/>Node ≥ 18, un port"]
        PG[("PostgreSQL<br/>server/postgres/migrations/*.sql")]
        STD --> PG
    end
    API --> ACT
    API --> STD
```

Le client ne dépend d'aucun SDK privé : protocole maison `POST ./actions`. Toute évolution d'action se répercute dans `client/src/api.ts`, `server/src/actions.ts` et `server/standalone.mjs` (miroir manuel, même contrat).

Actions (12) : `createRoom`, `joinRoom`, `heartbeat`, `postSignal`, `pollSignals`, `saveScene`, `getScene`, `leaveRoom`, `loadServerConfig`, `loadLegacySoloProject`, `clearLegacySoloProject`, `savePreferences`. Aucune action de sauvegarde du solo : le projet solo est 100 % local (IndexedDB navigateur, ADR-0037) ; `loadLegacySoloProject`/`clearLegacySoloProject` ne servent qu'à la migration unique de l'ancien solo serveur (propriétaire uniquement), puis purge.

## 2. Standalone : routes sur un port

| Route | Comportement |
| --- | --- |
| `GET /` et assets | Front buildé `client/dist` (cache immutable assets, no-cache HTML) ; absent = tentative de build bun si `node_modules` présent, sinon page d'instructions 503 |
| `GET /docs`, `/docs/<page>`, `/docs/<page>.md` | Documentation utilisateur rendue / Markdown brut, liste blanche `DOC_PAGES` sur `docs/utilisateur/` uniquement |
| `GET /vscode`, `/vscode/`, `/vscode/udon.d.ts`, `/vscode/UdonSharp.cs` | Clone VS Code (Monaco) et définitions de types Udon# TS/C# (ADR-0014/0018) ; `/vscode/README.md` = 404 |
| `GET /ai/status`, `POST /ai/chat` | Statut et proxy Gemini streaming de l'agent IA (ADR-0015), clé `GEMINI_API_KEY` côté serveur uniquement |
| `GET /logo.png`, `/favicon*.png`, `/icon-*.png`, `/og-image.png`, `/manifest.webmanifest` (+ `/assets/…`) | Logo transparent, icônes et Open Graph buildés dans `client/dist` (ADR-0017) |
| `POST /actions` | API ci-dessus ; corps ≤ 32 Mio (413 JSON français au-delà, ADR-0036) ; erreurs JSON françaises (400 args, 404 action inconnue, 503 base absente) |
| `WS /relay` | Relais de signalisation (upgrade du même serveur HTTP) |
| `GET /health` | `{ok, service, front, database: absent|ok|erreur, docs, vscode, ai:{geminiConfigured, models, firstChunkTimeoutMs}, relay:{rooms,peers}, uptimeSec}` ; mot de passe DB et clé Gemini jamais exposés |
| `/specs*`, `/adr*`, `*.md` hors `/docs` | **404 explicite** (garde-fou non-exposition, avant le repli SPA) |
| Autres GET | Repli SPA (index.html) |

Configuration : `PORT` (défaut 18765), `HOST`/`IP` (défaut 127.0.0.1) ; les variables de la plateforme d'hébergement, capturées avant chargement du `.env`, ont priorité sur le `.env`. `DATABASE_URL` obligatoire pour rooms/workspace. `GEMINI_API_KEY` optionnelle (repli Gemini de l'agent IA, ADR-0015 ; absente = repli désactivé proprement), `GEMINI_INTERACTIONS_URL` pour surcharger l'endpoint. En-têtes `x-content-type-options: nosniff`, `referrer-policy: same-origin`. Arrêt propre SIGTERM/SIGINT.

Mode dégradé sans base : front + docs + clone VS Code + proxy IA + relais + health actifs, `loadServerConfig` invité standalone (solo local navigateur utilisable), actions rooms en 503 français ; nouvelle tentative DB au plus toutes les 10 s, reprise sans redémarrage.

## 3. Propriétaire / invité

| | Espace Muse | Standalone |
| --- | --- | --- |
| Propriétaire | `ctx.viewer.isOwner === true` | requête loopback (127.0.0.1/::1) **sans** `X-Forwarded-For` |
| Invité | lien public | visiteur distant ou via reverse-proxy |
| Workspace lu | propriétaire : tout ; invité : défauts + `relayUrl` seulement | propriétaire : tout ; invité : défauts, `relayUrl` vide (relais même origine auto), TURN jamais |
| Écritures workspace | propriétaire seulement (erreur explicite sinon) | idem (accès local) |
| `standalone` renvoyé | `false` | `true` (déclenche relais `/relay` auto et lien doc même origine) |

## 4. Modèle de données

```mermaid
erDiagram
    rooms {
        text code_hash PK "SHA-256 du code, jamais en clair"
        text scene_json "projet de la room (scène+scripts, clair ou gz1: compressé), ≤ 16 M car."
        text blueprint_id "Blueprint ID du projet de la room (0004)"
        text prefabs_json "prefabs du projet de la room (0004)"
        int scene_version
        text updated_by "peerId"
        int created_at
        int updated_at
    }
    peers {
        text id PK "peerId client"
        text room_hash "FK logique → rooms"
        text pseudo "session uniquement : reconnaître le créateur synchronisé, jamais rediffusé ni persisté en préférence (ADR-0021)"
        text color
        text pos "JSON [x,y,z]"
        real yaw
        int mic
        int last_seen "TTL 20 s"
    }
    signals {
        int id PK "auto-incrément, curseur poll"
        text room_hash
        text from_peer
        text to_peer
        text payload "SDP/ICE JSON, ≤ 120 000 car."
        int created_at "TTL 5 min"
    }
    workspace_state {
        text id PK "ligne unique main — projet SOLO uniquement"
        text scene_json
        text prefabs_json
        text blueprint_id
        text pseudo
        text color
        text relay_url
        text turn_url
        text turn_user
        text turn_cred
        int updated_at
    }
    rooms ||--o{ peers : "contient"
    rooms ||--o{ signals : "boîte aux lettres"
```

Pas de clés étrangères déclarées (nettoyage applicatif par TTL) ; `_migrations` (PostgreSQL uniquement) suit les migrations appliquées.

## 5. Migrations parallèles

Deux systèmes, même numérotation, même intention : `drizzle/NNNN_*.sql` (SQLite, espace) et `server/postgres/migrations/NNNN_*.sql` (PostgreSQL, standalone). **Tout changement de schéma = une migration dans chaque système, même numéro.** Actuel : 0001 initial, 0002 rooms/peers/signals, 0003 workspace_state, 0004 projet complet par room (blueprint/prefabs, ADR-0013), 0005 purge du pseudo partagé de `workspace_state` (ADR-0021 : pseudo en localStorage local uniquement, serveur = présence de session seulement). PostgreSQL : appliquées au démarrage du standalone et par `node server/migrate.mjs` (`--dry-run` sans connexion), chacune en transaction, suivies dans `_migrations`, réexécution sans danger. Parité vérifiée par `server/test-standalone.mjs` (rejeu des CREATE/DROP/ALTER ADD COLUMN, comparaison tables/colonnes).

## 6. Documentation /docs et non-exposition

- Source publique : `docs/utilisateur/*.md` (14 pages dont l'accueil `index`, ordre `DOC_PAGES` dans `server/docs.mjs`). Rendu Markdown maison sans dépendance (titres, listes, tableaux, code, citations, liens ; HTML échappé, href en liste blanche, liens `.md` relatifs réécrits en `/docs/<slug>`), navigation latérale, précédent/suivant, lien Markdown brut.
- Bundle : `docs/utilisateur/` + `server/docs.mjs` inclus ; `docs/specs/` et `docs/adr/` **jamais copiés**, garde-fou d'assemblage dans `scripts/bundle.mjs`.
- Serveur : seules les pages de la liste blanche sont lues (aucun parcours de dossier, slug `[a-z0-9-]+`) ; tout le reste sous `/docs/` = 404 ; garde-fou `/specs*`, `/adr*`, `*.md` hors docs = 404.
- Test : `checkDocs` dans `server/test-standalone.mjs` (200 rendu/brut, 404 sur 14 formes d'URL internes et traversées encodées).
- Entrée UI : Help > Documentation (spec 01 §5). Aucun lien vers specs/ADR depuis l'app ni la doc publique.

## 7. Limites connues

- Miroir manuel des actions espace/standalone : risque de divergence, mitigé par le contrat typé `api.ts` et les tests standalone.
- Workspace mono-utilisateur (une ligne `main`, projet solo) ; pas de comptes. Les projets de room, eux, sont multiples (un par room, ADR-0013).
- Rooms/projets de room non purgés automatiquement.
- Rendu Markdown volontairement partiel (sous-ensemble de la doc utilisateur) ; seules les images même origine à la racine (logo de la page d'accueil) ou https sont rendues.
