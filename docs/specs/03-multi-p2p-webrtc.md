# Spec 03 — Multi-joueurs P2P / WebRTC

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/network.ts` (mesh WebRTC), `client/src/projectSync.ts` (ops incrémentales), actions rooms dans `server/src/actions.ts` (espace/SQLite) et `server/standalone.mjs` (PostgreSQL), relais `server/websocket-relay/relay.mjs`. Décisions : ADR-0004 (signalisation), ADR-0005 (mesh 8 joueurs), ADR-0013 (1 projet par room, solo non synchronisé, sync fluide), ADR-0021 (pseudo local), ADR-0022 (partage par lien `?room=CODE`).

## 1. Modèle

Rooms protégées par code `MAP-XXXX-XXXX` (alphabet sans caractères ambigus, génération serveur, 5 tentatives anti-collision). Le code n'est **jamais stocké en clair** (SHA-256 salé `vrchat-map-room:<CODE>`) et transite, pour la signalisation, dans le corps des requêtes ou le premier message WebSocket — jamais dans une URL de signalisation. Seule exception explicite, demandée par le propriétaire : le **lien d'invitation** `?room=MAP-XXXX-XXXX` (§8, ADR-0022), qui ne contient que le code, jamais de pseudo. Maximum **8 joueurs** (mesh complet : n−1 connexions par pair). Pseudo ≤ 24 caractères, couleur avatar, peerId client `peer-…`. Le pseudo n'est **jamais persisté comme préférence partagée** (ADR-0021) : auto-saisie depuis le `localStorage` du navigateur de chacun uniquement ; il est envoyé au serveur/relais uniquement pour reconnaître un créateur synchronisé pendant la session (ligne `peers` expirée par TTL) et n'est jamais rediffusé : aucun client ne reçoit le pseudo de qui que ce soit (listes `peers`, messages relais et `hello` P2P sans pseudo ; étiquette locale générique « Créateur »).

**1 projet par room** (ADR-0013) : chaque room possède son projet complet (scène + scripts, Blueprint ID, prefabs) dans sa ligne `rooms` ; le projet solo du workspace n'est jamais synchronisé, jamais envoyé à une room, jamais écrasé par un projet remote. Entrer met le solo de côté intact, quitter le restaure après flush du projet de la room. Créer une room = choix explicite copie ponctuelle du solo ou nouveau projet.

Le serveur ne transporte ni audio ni éditions en régime établi : DataChannel WebRTC (présence, ops incrémentales du projet remote) + piste audio `getUserMedia` (écho/bruit réduits). Le serveur conserve le **snapshot du projet de la room** versionné pour arrivants tardifs, persistance et resynchronisation.

## 2. Séquence de connexion

```mermaid
sequenceDiagram
    participant A as Joueur A (hôte)
    participant S as Serveur (actions + relais)
    participant B as Joueur B
    A->>S: createRoom(pseudo, peerId, couleur, sceneJson, blueprintId, prefabsJson)
    S-->>A: code MAP-XXXX-XXXX, peers, projet de la room, sceneVersion=1
    B->>S: joinRoom(code, pseudo, peerId, couleur)
    S-->>B: peers, projet complet de la room, sceneVersion
    Note over A,B: découverte mutuelle via heartbeat (1,5 s)<br/>et/ou messages peers du relais
    A->>S: signal offer SDP (postSignal ou WS /relay)
    S-->>B: signal offer (pollSignals 900 ms ou WS)
    B->>S: signal answer + candidats ICE
    S-->>A: answer + ICE
    A<<->>B: RTCPeerConnection (STUN public, TURN optionnel)
    A<<->>B: DataChannel "data" : presence (120 ms), ops incrémentales (throttle 50 ms)
    A<<->>B: piste audio si micro activé
    loop présence
        A->>S: heartbeat(pos, yaw, mic) → peers, sceneVersion
    end
```

Négociation : initiateur stable (peerId lexicographiquement inférieur crée le DataChannel), pattern polite/impolite avec rollback en cas d'offres croisées. Échec ICE (`failed`) : log français NAT strict + conseil TURN ; présence et projet de la room restent synchronisés via le snapshot serveur.

## 3. Signalisation : deux canaux

| | Intégrée (défaut espace) | Relais WebSocket |
| --- | --- | --- |
| Transport | actions `postSignal` / `pollSignals` (poll 900 ms, curseur `afterId`, max 100 signaux) | WS `/relay` du standalone (auto si standalone sans URL configurée) ou URL `wss://` configurée |
| Auth | code dans le corps, expéditeur vérifié membre de la room | premier message `join {room, code, pseudo, peerId, color}`, clé room = sha256(room:code) |
| Messages | payload JSON `{kind: sdp|ice, …}`, ≤ 120 000 caractères, TTL 5 min | `welcome`, `peers` (format éditeur), `peer-joined/left`, `signal`, `broadcast`, `ping` ; message ≤ 128 Kio, join timeout 5 s |
| Repli | — | relais injoignable/fermé → signalisation intégrée + avertissement Console |

Dans les deux modes, création/jonction/heartbeat/snapshot passent par les actions serveur (le relais ne connaît pas le projet).

## 4. Synchronisation du projet remote (fluide) — et solo jamais synchronisé

- **Solo** : aucune diffusion, aucune lecture/écriture room, aucun envoi serveur ; autosave uniquement dans l'IndexedDB du navigateur (propriétaire et invité, ADR-0037). Seul envoi du projet local : création d'une room en le copiant. Rejoindre = enregistrement local intact mis de côté, map de la room affichée/éditée, restauration intacte à la sortie. Édition solo invisible des autres, par construction (l'autosave est strictement par contexte, timers revérifiés au déclenchement).
- **Remote, chemin chaud** : toute mutation locale en room produit des **ops incrémentales** (`diffProject` : `upsertObject` / `deleteObject` / `order` ordre complet des objets dès qu'il change — réordonnancement Hierarchy ADR-0033, un déplacement pur ne change aucun objet / `meta` nom+scripts+Blueprint+prefabs) diffusées en DataChannel `{t:"ops", ops}`, **throttlées à 50 ms** leading+trailing (pas débouncées : un drag est visible en continu chez les autres, ~20 envois/s, seuls les objets modifiés voyagent). Réception : `applyProjectOps` sur le projet de la room, réconciliation 3D par id, pas de rechargement de scène, historique local non pollué.
- **Remote, snapshot serveur** : `saveScene` du projet complet (scène + Blueprint ID + prefabs), débouncé 900 ms, version incrémentée, `updatedBy` = peerId. Flush explicite à Ctrl+S, à la sortie de room et à New Project en room (avec diffusion `{t:"project"}`).
- Heartbeat renvoie `sceneVersion`/`sceneUpdatedBy` : version supérieure d'un autre pair → `getScene` puis application du projet de la room (hors Play) — filet de sécurité si des ops ont été manquées (coupure P2P, arrivant tardif entre deux snapshots).
- Arrivant tardif : projet complet de `joinRoom`, puis ops en direct.
- Conflits : dernier écrivain gagne, par objet pour les ops (pas d'OT/CRDT — limite connue assumée, coordination vocale).
- Plafonds (ADR-0036) : scène/prefabs 16 M caractères (payloads compressés gzip+base64 `gz1:` côté client, stockés opaques), Blueprint 128 (schéma d'action) ; corps HTTP standalone ≤ 32 Mio (413 JSON français au-delà, jamais de socket détruite) ; retry client 502/503/504 sur actions idempotentes.
- Tests : `client/test-project-sync.ts` (diff/apply/convergence/solo intact) ; scénario isolation A/B/solo dans `server/test-standalone.mjs` avec PostgreSQL réel.

## 5. Présence et vocal

- Présence rapide DataChannel toutes les 120 ms `{pos, yaw, mic}` ; heartbeat serveur 1,5 s en repli et pour la découverte ; TTL pair serveur 20 s (nettoyage à chaque lecture).
- Avatar distant : sphère couleur du joueur, 2 yeux, nametag, icône micro ; pastilles UI avec état vocal P2P (`ontrack`).
- Micro : `getUserMedia({audio:{echoCancellation, noiseSuppression}})`, piste ajoutée aux connexions existantes et futures, coupure par `track.enabled` ; refus = log français, écoute toujours possible. Micro uniquement en room.
- ICE : STUN `stun.l.google.com:19302` par défaut ; TURN optionnel depuis les préférences (jamais exposé aux invités ni via WebMCP).

## 6. Départ et nettoyage

Sortie de room (client) : flush du projet de la room (diffusion + `saveScene`), arrêt timers, fermeture WS et RTCPeerConnections, arrêt des pistes micro, suppression du pair côté serveur, **restauration du projet solo mis de côté**. Fermeture d'onglet sans leave : expiration du pair par TTL 20 s, projet de la room conservé dans sa ligne. Les rooms et leurs projets ne sont pas purgés automatiquement (limite connue : croissance base à surveiller en production publique).

## 7. Sécurité

- Code = secret partagé ; hash au repos ; vérification d'appartenance pour `postSignal`, `saveScene`, `getScene`.
- Aucune identité vérifiée des joueurs (pseudo déclaratif) : modèle « lien + code » assumé.
- TURN credentials : propriétaire uniquement (spec 07), jamais dans les réponses invité, jamais via WebMCP.
- Relais : room inexistante pour qui ne connaît pas room+code ; plafond 8 pairs par room aussi côté relais.

## 8. Partage par lien d'invitation (ADR-0022)

- **Menu Multi** (topbar, entre Window et IA) : « Copier le lien de la room » copie `…/?room=MAP-XXXX-XXXX` dans le presse-papiers (confirmation « Lien copié : … » ; presse-papiers refusé ⇒ lien affiché en champ sélectionnable pour copie manuelle). Même action : bouton « Copier le lien » de l'onglet Room & Vocal et icône lien de la barre téléphone. Hors room, l'entrée est grisée et le menu propose « Créer une room… » / « Rejoindre une room… » (popup de démarrage). Le menu expose aussi copier le code, Room & Vocal et quitter la room.
- **Format** : paramètre de requête `?room=CODE` généré (modèle pur `client/src/roomLink.ts`, test `client/test-room-link.ts`) ; lecture tolérante : minuscules, forme compacte sans tirets et repli `#room=CODE` acceptés, code illisible signalé dans la popup sans pré-remplissage. **Aucun pseudo dans le lien** (ADR-0021) : les paramètres d'identité éventuels de l'URL de base sont retirés à la génération.
- **Base du lien** : origine + chemin courants en standalone (le lien pointe sur l'instance qui héberge la room, y compris auto-hébergée sur un autre domaine) ; production publique depuis l'espace Muse hébergé, dont l'URL de fenêtre intégrée n'est pas partageable (même règle que Help > Documentation).
- **Ouverture du lien** : popup de jonction avec code pré-rempli depuis l'URL et pseudo pré-rempli depuis le `localStorage` du navigateur de l'invité s'il existe (sinon saisie), puis clic explicite sur **Rejoindre** (ou Entrée) — jamais de jonction automatique. Téléphone : même flux, jonction en spectateur (ADR-0020).
- **Adresse affichée** (standalone uniquement) : `history.replaceState` pose `?room=CODE` à l'entrée/création de room et le retire à la sortie ; recharger la page retrouve donc la popup pré-remplie.
- **WebMCP** : `get_room_link` (readOnly, 71 outils) renvoie `{code, link}` sans toucher au presse-papiers, erreur explicite hors room ; `create_room`/`join_room`/`get_room_state` exposent aussi `link`.
