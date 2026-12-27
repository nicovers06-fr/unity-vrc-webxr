---
name: unity-vrc-multi-room
description: Fonctionnalité multi-joueurs rooms, signalisation, mesh WebRTC P2P, vocal, lien d'invitation, sync de projet. À utiliser pour tout changement create/join/leave, ops de synchronisation, avatars, micro ou relais.
---

# Multi-joueurs : rooms et P2P

Lis `AGENTS.md`, `docs/specs/03-multi-p2p-webrtc.md`, ADR-0004/0005/0013/
0021/0022. Fichiers : `client/src/network.ts`, `projectSync.ts`,
`roomLink.ts`, `pseudoStorage.ts`, actions rooms des deux serveurs,
`server/websocket-relay/`.

## Invariants

1. **1 projet par room** : créer une room crée/choisit SON projet
   (copie ou nouveau) ; rejoindre charge le projet de la room et met le
   solo de côté intact ; quitter flush la room et restaure le solo.
   Aucune écriture croisée, jamais.
2. Sync édition : ops incrémentales P2P DataChannel (~50 ms) +
   `saveScene` serveur pour arrivants tardifs/resync ; version de scène
   et auteur suivis (`sceneVersion`, `sceneUpdatedBy`).
3. Mesh WebRTC **8 joueurs max**, vocal P2P ; signalisation intégrée
   (actions) par défaut, relais WebSocket `/relay` en auto/option.
   TURN : préférences propriétaire, jamais exposé aux invités ni WebMCP.
4. Pseudo : `localStorage` uniquement, présence session côté serveur,
   **aucun client ne reçoit le pseudo de personne** ; lien d'invitation
   `?room=MAP-XXXX-XXXX` sans pseudo, code + pseudo local pré-remplis,
   jonction au clic Rejoindre. Code de room hashé côté serveur, transite
   en corps de requête, jamais en URL d'API.
5. Téléphone : spectateur en édition, Play tactile, join/leave/micro
   autorisés ; création de room refusée comme l'UI.
6. Disposition/panneaux/IA : strictement locaux, hors sync.

## Vérification

```bash
bun client/test-room-link.ts && bun client/test-project-sync.ts
bun client/test-pseudo-storage.ts && bun client/test-phone-mode.ts
node server/websocket-relay/test.mjs && node server/test-standalone.mjs
bun run typecheck
```

Parité WebMCP (`create_room`, `join_room`, `leave_room`, `get_room_state`,
`get_room_link`, `set_microphone`) dans le même changement ; spec 03 + doc
`multi-joueurs.md` à jour. Un test 2 créateurs réel reste la preuve finale :
dis honnêtement s'il n'a pas eu lieu.
