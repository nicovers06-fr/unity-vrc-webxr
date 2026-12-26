# Spec 03 — Multi-joueurs P2P / WebRTC

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/network.ts` (mesh WebRTC), actions rooms dans `server/src/actions.ts` (espace/SQLite) et `server/standalone.mjs` (PostgreSQL), relais `server/websocket-relay/relay.mjs`. Décisions : ADR-0004 (signalisation), ADR-0005 (mesh 8 joueurs).

## 1. Modèle

Rooms protégées par code `MAP-XXXX-XXXX` (alphabet sans caractères ambigus, génération serveur, 5 tentatives anti-collision). Le code n'est **jamais stocké en clair** (SHA-256 salé `vrchat-map-room:<CODE>`), transite dans le corps des requêtes ou le premier message WebSocket, jamais dans une URL. Maximum **8 joueurs** (mesh complet : n−1 connexions par pair). Pseudo ≤ 24 caractères, couleur avatar, peerId client `peer-…`.

Le serveur ne transporte ni audio ni éditions en régime établi : DataChannel WebRTC (présence, scène) + piste audio `getUserMedia` (écho/bruit réduits). Le serveur conserve le **snapshot de scène** versionné pour arrivants tardifs et resynchronisation.

## 2. Séquence de connexion

```mermaid
sequenceDiagram
    participant A as Joueur A (hôte)
    participant S as Serveur (actions + relais)
    participant B as Joueur B
    A->>S: createRoom(pseudo, peerId, couleur, sceneJson)
    S-->>A: code MAP-XXXX-XXXX, peers, sceneVersion=1
    B->>S: joinRoom(code, pseudo, peerId, couleur)
    S-->>B: peers, snapshot sceneJson, sceneVersion
    Note over A,B: découverte mutuelle via heartbeat (1,5 s)<br/>et/ou messages peers du relais
    A->>S: signal offer SDP (postSignal ou WS /relay)
    S-->>B: signal offer (pollSignals 900 ms ou WS)
    B->>S: signal answer + candidats ICE
    S-->>A: answer + ICE
    A<<->>B: RTCPeerConnection (STUN public, TURN optionnel)
    A<<->>B: DataChannel "data" : presence (120 ms), scene
    A<<->>B: piste audio si micro activé
    loop présence
        A->>S: heartbeat(pos, yaw, mic) → peers, sceneVersion
    end
```

Négociation : initiateur stable (peerId lexicographiquement inférieur crée le DataChannel), pattern polite/impolite avec rollback en cas d'offres croisées. Échec ICE (`failed`) : log français NAT strict + conseil TURN ; présence et scène restent synchronisées via serveur.

## 3. Signalisation : deux canaux

| | Intégrée (défaut espace) | Relais WebSocket |
| --- | --- | --- |
| Transport | actions `postSignal` / `pollSignals` (poll 900 ms, curseur `afterId`, max 100 signaux) | WS `/relay` du standalone (auto si standalone sans URL configurée) ou URL `wss://` configurée |
| Auth | code dans le corps, expéditeur vérifié membre de la room | premier message `join {room, code, pseudo, peerId, color}`, clé room = sha256(room:code) |
| Messages | payload JSON `{kind: sdp|ice, …}`, ≤ 120 000 caractères, TTL 5 min | `welcome`, `peers` (format éditeur), `peer-joined/left`, `signal`, `broadcast`, `ping` ; message ≤ 128 Kio, join timeout 5 s |
| Repli | — | relais injoignable/fermé → signalisation intégrée + avertissement Console |

Dans les deux modes, création/jonction/heartbeat/snapshot passent par les actions serveur (le relais ne connaît pas la scène).

## 4. Synchronisation de scène

- Toute mutation locale en room : diffusion DataChannel `{t:"scene", sceneJson}` aux pairs connectés + `saveScene` serveur (version incrémentée, `updatedBy` = peerId).
- Heartbeat renvoie `sceneVersion`/`sceneUpdatedBy` : si version supérieure d'un autre pair et aucun DataChannel scène depuis 3 s, `fetchScene` (getScene) puis application distante (hors Play).
- Arrivant tardif : snapshot de `joinRoom`.
- Conflits : dernier écrivain gagne, scène entière (pas d'OT/CRDT — limite connue assumée, coordination vocale).
- Plafond snapshot : 600 000 caractères (schéma d'action) ; corps HTTP standalone ≤ 1 Mio.

## 5. Présence et vocal

- Présence rapide DataChannel toutes les 120 ms `{pos, yaw, mic}` ; heartbeat serveur 1,5 s en repli et pour la découverte ; TTL pair serveur 20 s (nettoyage à chaque lecture).
- Avatar distant : sphère couleur du joueur, 2 yeux, nametag, icône micro ; pastilles UI avec état vocal P2P (`ontrack`).
- Micro : `getUserMedia({audio:{echoCancellation, noiseSuppression}})`, piste ajoutée aux connexions existantes et futures, coupure par `track.enabled` ; refus = log français, écoute toujours possible. Micro uniquement en room.
- ICE : STUN `stun.l.google.com:19302` par défaut ; TURN optionnel depuis les préférences (jamais exposé aux invités ni via WebMCP).

## 6. Départ et nettoyage

`leaveRoom` : arrêt timers, fermeture WS et RTCPeerConnections, arrêt des pistes micro, suppression du pair côté serveur. Fermeture d'onglet sans leave : expiration par TTL 20 s. Les rooms et snapshots ne sont pas purgés automatiquement (limite connue : croissance base à surveiller en production publique).

## 7. Sécurité

- Code = secret partagé ; hash au repos ; vérification d'appartenance pour `postSignal`, `saveScene`, `getScene`.
- Aucune identité vérifiée des joueurs (pseudo déclaratif) : modèle « lien + code » assumé.
- TURN credentials : propriétaire uniquement (spec 07), jamais dans les réponses invité, jamais via WebMCP.
- Relais : room inexistante pour qui ne connaît pas room+code ; plafond 8 pairs par room aussi côté relais.
