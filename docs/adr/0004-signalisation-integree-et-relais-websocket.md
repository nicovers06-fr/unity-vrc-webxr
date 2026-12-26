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

## Conséquences

- Le multi fonctionne partout sans configuration, plus vite en auto-hébergé.
- Deux chemins à maintenir, mais payloads et logique de négociation partagés côté client ; logique relais partagée entre lanceur seul et standalone.
- Le polling intégré ajoute au plus ~900 ms à l'établissement d'une connexion : acceptable à l'entrée en room.

## Alternatives envisagées

- **Relais WebSocket uniquement** : impossible dans l'espace hébergé (pas d'endpoint public).
- **Polling uniquement** : plus simple, mais latence et charge inutiles en production auto-hébergée où le relais même origine est gratuit.
- **Service de signalisation tiers** : dépendance et confidentialité rejetées ; le code de room ne doit pas partir chez un tiers.
