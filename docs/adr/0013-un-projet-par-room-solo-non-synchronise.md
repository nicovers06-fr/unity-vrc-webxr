# ADR-0013 — 1 projet par room, projet solo jamais synchronisé, sync remote fluide

Statut : accepté (stockage du solo remplacé par ADR-0037 : IndexedDB navigateur, aucun envoi serveur en solo). Specs associées : [01 — Éditeur](../specs/01-editeur.md), [03 — Multi-joueurs](../specs/03-multi-p2p-webrtc.md), [07 — Standalone et bases](../specs/07-standalone-postgresql.md). Remplace la partie « snapshot de scène » de l'ADR-0005 (le mesh et le plafond de 8 joueurs restent).

## Contexte

Constat du propriétaire : « J'ai l'impression qu'il n'y a que 1 seul projet ! Il faudrait 1 projet par room ! » Vérification du code d'alors : chaque room avait bien son `rooms.scene_json`, mais le client écrasait le projet solo du workspace avec la scène de la room rejointe (autosave propriétaire inconditionnelle), gardait la scène de la room comme solo après la sortie, et Blueprint ID + prefabs étaient globaux. En pratique, un seul projet survivait. Précision du propriétaire : « les projets solo ne doivent pas être synchronisés ; les projets remote seront synchronisés de manière fluide ».

## Décision

**Deux contextes étanches, un seul actif à la fois :**

- **Projet solo** : workspace propriétaire (`workspace_state`, ligne `main`) ou session invité. Aucune synchronisation réseau, jamais envoyé à une room, jamais écrasé par un projet remote. Sauvegarde locale/workspace uniquement.
- **Projet remote** : un par room, stocké dans la ligne `rooms` de cette room — `scene_json` (scène + scripts) + `blueprint_id` + `prefabs_json` (migration 0004, paire SQLite/PostgreSQL). Deux rooms = deux projets indépendants.

**Transitions :**

- Créer une room : choix explicite dans l'UI — copie ponctuelle du projet solo courant ou nouveau projet (nom + modèle). La copie est un instantané au moment de la création ; ensuite les deux projets sont indépendants et le solo n'est jamais synchronisé.
- Rejoindre : charge le projet complet de la room. Le solo est mis de côté en mémoire (persisté avant bascule si propriétaire) et restauré tel quel à la sortie, après flush du projet de la room dans sa ligne serveur.
- Déjà en room A puis créer/rejoindre B : A est quittée proprement d'abord (flush + restauration solo) — aucun projet ne fuit d'une room à l'autre.
- File > New Project… agit dans le contexte courant uniquement : en room, seul le projet de la room est remplacé (diffusé + sauvegardé) ; en solo, seul le solo.
- Autosave, Ctrl+S, Blueprint ID, prefabs, import, undo/redo, sélection : strictement par contexte. Les timers d'autosave capturent leurs valeurs et revérifient le contexte au déclenchement ; l'historique ne traverse jamais une bascule.

**Synchronisation fluide du projet remote** (`client/src/projectSync.ts`) :

- Ops incrémentales DataChannel `{t:"ops", ops}` : `upsertObject`, `deleteObject`, `meta` (nom, scripts, Blueprint ID, prefabs), calculées par diff contre le dernier état synchronisé.
- Émission **throttlée à 50 ms** (leading + trailing, pas débouncée) : pendant un drag ou une saisie de script, les participants voient le mouvement en continu (~20 envois/s, seuls les objets modifiés voyagent).
- Réception : application des ops au projet de la room ; l'éditeur 3D réconcilie par id (`Editor3D.sync`), pas de rechargement de scène.
- Snapshot serveur du projet complet (`saveScene`, débouncé 900 ms, versionné) : arrivants tardifs, persistance, resynchronisation. Heartbeat : version serveur plus récente d'un autre pair → recharge du projet de la room (filet de sécurité si des ops ont été manquées).
- Messages `{t:"project"}` (point de synchronisation explicite : Ctrl+S, sortie, nouveau projet) et `{t:"scene"}` (ancien client) toujours acceptés en réception.
- Conflits : dernier écrivain gagne, par objet pour les ops (pas d'OT/CRDT — limite assumée, coordination vocale).

```mermaid
flowchart TB
    subgraph Client["Éditeur (un contexte actif)"]
        SOLO["Projet solo<br/>jamais synchronisé"]
        ROOM["Projet remote<br/>de la room rejointe"]
        SOLO -. "mis de côté intact<br/>à l'entrée, restauré à la sortie" .-> ROOM
    end
    SOLO --> WS[("workspace_state<br/>propriétaire uniquement")]
    ROOM -->|"ops incrémentales 50 ms<br/>DataChannel P2P"| PEERS["Autres participants"]
    ROOM -->|"snapshot complet débouncé<br/>saveScene versionné"| DB[("rooms<br/>scene_json + blueprint_id<br/>+ prefabs_json")]
    DB -->|"joinRoom / getScene"| ROOM
```

## Structure de données

```mermaid
classDiagram
    class ProjectSnapshot {
        +SceneData scene
        +string blueprintId
        +Prefab[] prefabs
    }
    class ProjectOp {
        <<union>>
        upsertObject(GameObjectData)
        deleteObject(id)
        meta(name, scripts, blueprintId, prefabs)
    }
    ProjectSnapshot --> ProjectOp : "diffProject(prev, next)"
    ProjectOp --> ProjectSnapshot : "applyProjectOps(prev, ops)"
```

Côté base, `rooms` gagne `blueprint_id` et `prefabs_json` (migration 0004 des deux systèmes, voir ADR-0002 mis à jour) ; les rooms existantes gardent leur scène, blueprint/prefabs démarrent vides. `saveScene`/`createRoom` acceptent ces champs en optionnel : un ancien client qui les omet conserve les valeurs de la room.

## Conséquences

- Le solo du propriétaire survit à toute session multi ; revenir dans une room retrouve son projet.
- Trafic DataChannel très réduit en édition (un objet par op) et latence perçue ~50 ms + RTT P2P, contre 180 ms de debounce + projet complet avant.
- Le snapshot serveur reste un projet complet : un arrivant tardif converge même sans P2P, au prix d'une recharge complète (réconciliée par id côté 3D).
- Tests : `client/test-project-sync.ts` (diff/apply, convergence d'un second participant, solo intact), scénario d'isolation A/B/solo dans `server/test-standalone.mjs` (PostgreSQL réel quand `TEST_DATABASE_URL` est fourni), parité des migrations 0004 vérifiée des deux côtés.

## Alternatives envisagées

- **Garder le snapshot complet débouncé** : rejeté — drag figé chez les autres jusqu'à la fin du geste, trafic proportionnel à la scène entière.
- **OT/CRDT** : rejeté pour l'instant — complexité disproportionnée pour 8 joueurs coordonnés au vocal ; les ops par objet laissent la porte ouverte.
- **Un projet solo par utilisateur côté serveur multi-comptes** : hors périmètre, le workspace reste mono-utilisateur (ADR-0002).
