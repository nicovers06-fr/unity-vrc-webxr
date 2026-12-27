# ADR-0005 — Mesh WebRTC P2P, 8 joueurs maximum, pas de SFU

Statut : accepté. Spec associée : [03 — Multi P2P/WebRTC](../specs/03-multi-p2p-webrtc.md).

## Contexte

Le multi sert à éditer une map ensemble et à se parler : petits groupes, scènes légères (snapshot JSON ≤ 600 000 caractères), voix. Un serveur média (SFU) apporterait de l'échelle mais une infrastructure lourde à héberger et à opérer pour un projet personnel auto-hébergé.

## Décision

Mesh P2P complet : chaque pair maintient une `RTCPeerConnection` vers chaque autre (DataChannel présence/scène + piste audio). Plafond dur **8 joueurs**, appliqué côté serveur (joinRoom), côté relais et affiché dans l'UI. STUN public par défaut, TURN optionnel configurable par le propriétaire pour les NAT stricts. Le serveur ne voit ni l'audio ni les éditions en régime établi ; il conserve seulement le snapshot de scène versionné.

```mermaid
flowchart TB
    A["Joueur A"] <--> B["Joueur B"]
    A <--> C["Joueur C"]
    A <--> D["Joueur D"]
    B <--> C
    B <--> D
    C <--> D
    S["Serveur : rooms, snapshot,<br/>signalisation seulement"]
    A -.-> S
    B -.-> S
    C -.-> S
    D -.-> S
```

## Structure de données : messages DataChannel et connexions par pair

Après la signalisation (ADR-0004), tout circule en P2P : un `DataMessage` JSON par DataChannel (`client/src/network.ts`), plus la piste audio `getUserMedia` sur la même `RTCPeerConnection`. Le serveur ne voit ni l'un ni l'autre en régime établi.

```mermaid
classDiagram
    class DataMessage {
        +string t — presence, scene ou hello
    }
    class PresenceMessage {
        +List~number~ pos — position [x, y, z], émise toutes les 120 ms
        +number yaw — orientation horizontale
        +boolean mic — micro ouvert ou non
    }
    class SceneMessage {
        +string sceneJson — SceneData complet en JSON, dernier écrivain gagne
    }
    class HelloMessage {
        +string pseudo
        +string color — couleur d avatar hex
    }
    class PeerConn {
        +RTCPeerConnection pc — une par autre joueur, max 7
        +RTCDataChannel dc — null tant que le canal n est pas ouvert
        +HTMLAudioElement audio — lecture de la voix du pair
        +boolean makingOffer — négociation parfaite WebRTC
    }
    class RoomNetwork {
        +string peerId — peer-… généré localement
        +string code — code de room, mémoire seulement
        +string mode — integree ou relais, voir ADR-0004
        +List~PeerInfo~ peers — présence fusionnée serveur et P2P
        +number signalCursor — curseur pollSignals, canal intégré
    }
    DataMessage <|-- PresenceMessage : t presence
    DataMessage <|-- SceneMessage : t scene
    DataMessage <|-- HelloMessage : t hello
    RoomNetwork "1" *-- "0..7" PeerConn : une connexion par pair
    PeerConn "1" --> "0..*" DataMessage : DataChannel JSON
```

La scène voyage entière (`sceneJson`, même format que le snapshot serveur de l'ADR-0002 et le modèle de l'ADR-0001) : pas d'opérations incrémentales, pas d'OT/CRDT, dernier écrivain gagne. La présence fine (`presence`, 120 ms) double le heartbeat serveur (positions en base, TTL 20 s) qui sert de filet quand le P2P ne s'établit pas.

## Conséquences

- Zéro coût média serveur, latence minimale, confidentialité de la voix (client-à-client).
- Coût par pair en O(n) connexions et flux audio : 8 est le plafond honnête ; au-delà, refus explicite « Room pleine ».
- NAT strict sans TURN = vocal direct possiblement bloqué, mais présence et scène synchronisées via serveur (dégradation gracieuse documentée).
- Conflits d'édition : dernier écrivain gagne, scène entière ; pas d'OT/CRDT à cette échelle.

## Alternatives envisagées

- **SFU (mediasoup, LiveKit…)** : rejeté, exploitation disproportionnée, dépendances lourdes, contraire à l'auto-hébergement une-commande.
- **Édition via serveur uniquement (pas de P2P)** : rejeté, pas de vocal et latence d'édition ; le snapshot serveur seul reste le filet de sécurité.

## Addendum (2026-12-27, audit documentation)

La partie « la scène voyage entière, pas d'opérations incrémentales » ci-dessus est remplacée par l'ADR-0013 : ops incrémentales P2P throttlées à 50 ms + snapshot serveur en filet, 1 projet par room et solo jamais synchronisé. Le mesh complet, le plafond de 8 joueurs et l'absence de SFU restent la décision en vigueur. De même, aucun pseudo n'est rediffusé aux clients (ADR-0021).
- **Plafond plus élevé en mesh** : rejeté, dégradation audio/CPU prévisible ; mieux vaut un refus clair.
