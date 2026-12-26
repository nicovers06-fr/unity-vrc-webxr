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

## Conséquences

- Zéro coût média serveur, latence minimale, confidentialité de la voix (client-à-client).
- Coût par pair en O(n) connexions et flux audio : 8 est le plafond honnête ; au-delà, refus explicite « Room pleine ».
- NAT strict sans TURN = vocal direct possiblement bloqué, mais présence et scène synchronisées via serveur (dégradation gracieuse documentée).
- Conflits d'édition : dernier écrivain gagne, scène entière ; pas d'OT/CRDT à cette échelle.

## Alternatives envisagées

- **SFU (mediasoup, LiveKit…)** : rejeté, exploitation disproportionnée, dépendances lourdes, contraire à l'auto-hébergement une-commande.
- **Édition via serveur uniquement (pas de P2P)** : rejeté, pas de vocal et latence d'édition ; le snapshot serveur seul reste le filet de sécurité.
- **Plafond plus élevé en mesh** : rejeté, dégradation audio/CPU prévisible ; mieux vaut un refus clair.
