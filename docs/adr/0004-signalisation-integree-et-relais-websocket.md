# ADR-0004 — Signalisation intégrée par défaut, relais WebSocket en option/auto

Statut : accepté. Spec associée : [03 — Multi P2P/WebRTC](../specs/03-multi-p2p-webrtc.md).

## Contexte

Le mesh WebRTC exige une signalisation (échange SDP/ICE) avant la connexion directe. Dans l'espace Muse hébergé, aucun serveur WebSocket public n'est joignable par les navigateurs des joueurs ; en auto-hébergé, un relais WebSocket même origine est naturel et plus réactif que du polling. Le propriétaire disposait déjà d'un relais WebSocket local.

## Décision

Deux canaux de signalisation, même protocole de payloads, choix automatique :

1. **Intégrée** (défaut espace) : boîte aux lettres par room via les actions serveur (`postSignal`/`pollSignals`, poll 900 ms, curseur, TTL 5 min, appartenance vérifiée).
2. **Relais WebSocket** : automatique en standalone (`/relay`, même port) sans configuration ; ou URL `wss://` publique configurée dans Preferences. Authentification dans le premier message, jamais dans l'URL ; clé room hachée.

Repli automatique : relais injoignable ou fermé → signalisation intégrée + avertissement Console. Création/jonction/heartbeat/snapshot passent toujours par les actions serveur, quel que soit le canal.

```mermaid
flowchart TD
    START["Entrée en room"] --> Q{"URL relais configurée<br/>ou mode standalone ?"}
    Q -->|oui| WS["Relais WebSocket<br/>join dans le 1er message"]
    Q -->|non| INT["Signalisation intégrée<br/>poll 900 ms"]
    WS -->|échec / fermeture| INT
    WS --> P2P["Mesh WebRTC direct"]
    INT --> P2P
```

## Structure de données : messages de signalisation

Les deux canaux transportent le **même payload de négociation** (`SignalPayload`) ; seule l'enveloppe change. En intégré, le payload est sérialisé en JSON texte dans `signals.payload` (ADR-0002) et récupéré par curseur (`pollSignals`, `afterId`) ; via le relais, il voyage dans des messages JSON WebSocket typés par `type` (`server/websocket-relay/relay.mjs`, client dans `client/src/network.ts`).

```mermaid
classDiagram
    class SignalPayload {
        +string kind — sdp ou ice
    }
    class SdpPayload {
        +RTCSessionDescriptionInit sdp — type offer ou answer, plus le SDP
    }
    class IcePayload {
        +RTCIceCandidateInit candidate — candidate.toJSON
    }
    class JoinMessage {
        +string type — join, premier message obligatoire
        +string room — code de room MAP-XXXX-XXXX
        +string code — même code, authentification
        +string pseudo
        +string peerId — optionnel, généré par le relais si absent ou pris
        +string color — couleur d avatar hex
    }
    class WelcomeMessage {
        +string type — welcome
        +string peerId — peerId retenu par le relais
        +string pseudo
        +List~LegacyPeer~ peers — membres déjà présents
    }
    class LegacyPeer {
        +string peerId
        +string pseudo
    }
    class PeersMessage {
        +string type — peers, rediffusé à chaque entrée ou sortie
        +List~PeerInfo~ peers — format éditeur
    }
    class PeerInfo {
        +string id — peerId
        +string pseudo
        +string color
        +List~number~ pos — défaut [0, 1.6, 4] côté relais
        +number yaw — défaut 0 côté relais
        +boolean mic — défaut false côté relais
    }
    class PeerJoinedMessage {
        +string type — peer-joined
        +string peerId
        +string pseudo
    }
    class PeerLeftMessage {
        +string type — peer-left
        +string peerId
        +string pseudo
    }
    class SignalMessage {
        +string type — signal
        +string to — peerId destinataire, émission
        +string from — peerId émetteur, réception
        +string pseudo — réception
        +SignalPayload payload — data accepté en alias historique
    }
    class BroadcastMessage {
        +string type — broadcast, secours présence si le P2P échoue
        +string from — peerId émetteur, réception
        +string pseudo — réception
        +object payload — libre, data accepté en alias
    }
    class PingMessage {
        +string type — ping, réponse pong avec le même t
        +number t
    }
    class ErrorMessage {
        +string type — error, suivi d une fermeture
        +string error — raison en français
    }
    SignalPayload <|-- SdpPayload : kind sdp
    SignalPayload <|-- IcePayload : kind ice
    SignalMessage "1" *-- "1" SignalPayload : payload
    WelcomeMessage "1" *-- "0..*" LegacyPeer : peers
    PeersMessage "1" *-- "0..*" PeerInfo : peers
```

Points de structure à retenir :

- **Négociation** : `offer`/`answer` voyagent en `SdpPayload` (`kind: "sdp"`), les candidats en `IcePayload` (`kind: "ice"`), émis au fil de l'eau par `onicecandidate`. Le client applique la négociation parfaite WebRTC (rollback en cas de collision d'offres) quel que soit le canal.
- **Clé de room du relais** : `sha256(room:code)`, jamais stockée ni journalisée en clair ; le code n'apparaît que dans le premier message `join`, jamais dans l'URL. En intégré, l'équivalent est `rooms.code_hash` (ADR-0002) et l'appartenance de l'émetteur est vérifiée en base avant tout dépôt.
- **`PeerInfo` du relais est partiel** : `pos`/`yaw`/`mic` y sont des valeurs par défaut, la présence fine vient du heartbeat des actions serveur et du DataChannel P2P (ADR-0005) ; le client fusionne en gardant la présence déjà connue.
- **Limites** : 8 joueurs par room des deux côtés, message WebSocket 128 Kio max, `join` exigé sous 5 s, payload intégré 120 000 caractères max et TTL 5 min.

## Conséquences

- Le multi fonctionne partout sans configuration, plus vite en auto-hébergé.
- Deux chemins à maintenir, mais payloads et logique de négociation partagés côté client ; logique relais partagée entre lanceur seul et standalone.
- Le polling intégré ajoute au plus ~900 ms à l'établissement d'une connexion : acceptable à l'entrée en room.

## Alternatives envisagées

- **Relais WebSocket uniquement** : impossible dans l'espace hébergé (pas d'endpoint public).
- **Polling uniquement** : plus simple, mais latence et charge inutiles en production auto-hébergée où le relais même origine est gratuit.
- **Service de signalisation tiers** : dépendance et confidentialité rejetées ; le code de room ne doit pas partir chez un tiers.

## Addendum (2026-12-27, audit documentation)

Depuis l'ADR-0021, le diagramme ci-dessus est corrigé sur un point : le `pseudo` du message `join` sert uniquement à reconnaître le créateur côté relais pendant la session ; il n'est **jamais rediffusé** — `welcome` (`peers` = `{peerId}`), `peers` (`PeerInfo` sans pseudo), `peer-joined`/`peer-left` (`{peerId}`), `signal` et `broadcast` (`{from, payload}`) ne contiennent aucun pseudo. Aucun client ne reçoit le pseudo de qui que ce soit.
