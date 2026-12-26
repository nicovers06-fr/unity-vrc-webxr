# unity-vrc-webxr — Éditeur de map Unity WebXR pour VRChat

Un éditeur de map **type Unity**, dans le navigateur et en **WebXR**, pensé
d'abord pour créer des maps destinées à **VRChat**, et utilisable à plusieurs
en même temps : rooms protégées par code, édition synchronisée, avatars
« boule avec 2 yeux » avec nametag, et canal vocal **P2P WebRTC** de client
en client.

Version de référence, celle supportée par VRChat via le Creator Companion
(pas Unity 6) :

- **Unity 2022.3.22f1**
- **VRChat SDK Worlds 3.10.7**

> Projet indépendant, sans affiliation avec Unity Technologies ni VRChat Inc.
> L'UX reprend les codes de l'éditeur Unity (disposition des panneaux, menus,
> raccourcis) pour que les créateurs de mondes VRChat s'y retrouvent.

## Ce que fait l'éditeur

- **Disposition Unity** : menus File / Edit / Assets / GameObject / Component /
  Window / Help, Hierarchy à gauche, Scene/Game au centre, Inspector à
  droite, Project/Console en bas, panneau VRChat SDK et Room & Vocal.
- **Édition de scène** : GameObjects (primitives, lumières, caméra, spawn,
  miroir, écran vidéo, portail, piédestal d'avatar, chaise…), Transform,
  matériaux (couleur, roughness, metalness), colliders, Rigidbody, tags et
  layers VRChat par défaut, prefabs, undo/redo, Play/Pause/Step.
- **Caméra créateur sans molette obligatoire** : Alt + glisser gauche pour
  orbiter, Alt + glisser droit / boutons +/− / touches +/− pour zoomer,
  outil Main (Q) + glisser pour le pan, clic droit maintenu + WASD/QE pour
  voler, F pour cadrer. Molette, pincement trackpad et clic milieu restent
  actifs pour ceux qui en ont.
- **Raccourcis Unity** : Q/W/E/R (outils), Ctrl+D (dupliquer), Ctrl+Z/Y,
  Ctrl+S, F (cadrer), Suppr…
- **Composants VRChat** : Scene Descriptor, Object Sync, Pickup, Station,
  Mirror, Portal Marker, Video Player (ProTV), Avatar Pedestal, Audio /
  Spatial Audio, UI Shape, UdonBehaviour (placeholder documenté).
- **Validations VRChat SDK** en direct : erreurs et warnings (spawn manquant,
  Pickup sans Object Sync/Rigidbody, miroir hors layer `MirrorReflection`…)
  et budgets de performance PC/Quest.
- **Export prêt pour Unity** : le bouton Builder télécharge un zip contenant
  la scène `.unity` en YAML (Force Text), les `.meta`, les matériaux `.mat`,
  `ProjectSettings/ProjectVersion.txt` (`m_EditorVersion: 2022.3.22f1`) et un
  README d'import pas à pas pour un projet Worlds créé via le Creator
  Companion. Réimport possible depuis un export `.unity` texte ou JSON.
- **WebXR** : bouton « Entrer en VR » (session `immersive-vr`). Attention :
  dans une iframe sans permission `xr`, le navigateur refuse l'entrée VR ;
  l'éditeur affiche alors le message en français **et** l'erreur brute, et il
  faut ouvrir la page en pleine page dans le navigateur du casque.

## Multi-joueurs

- Le joueur choisit un **pseudo** avant de rejoindre ; il s'affiche en
  **nametag** au-dessus de son avatar (une boule avec 2 yeux, couleur au
  choix).
- **Rooms protégées par code** (`MAP-XXXX-XXXX`) : le code n'est jamais
  stocké en clair côté serveur (hash SHA-256) et transite dans le corps des
  requêtes, jamais dans une URL.
- **8 joueurs max** par room : c'est un mesh P2P complet, chaque client est
  connecté à chaque autre (au-delà, il faudrait une SFU).
- Présence, positions et éditions de scène passent par des DataChannels
  WebRTC ; le **vocal** passe en piste audio WebRTC, directement de client
  en client. Le serveur ne transporte ni l'audio ni les données de jeu : il
  ne sert qu'à la signalisation (offer / answer / ICE) et au snapshot de
  scène pour les arrivants tardifs.
- STUN public par défaut ; un serveur **TURN** optionnel peut être configuré
  dans les préférences (utile derrière des NAT stricts). Sans TURN, certains
  réseaux empêcheront la connexion P2P directe.

## Architecture

```text
client/                  Frontend React + Three.js (éditeur, WebXR)
  src/App.tsx            UI complète (menus, panneaux, Inspector, SDK, rooms)
  src/Editor3D.ts        Rendu 3D, gizmos, caméra, avatars, session WebXR
  src/model.ts           Modèle de scène, export/import .unity YAML, validations
  src/network.ts         Mesh WebRTC P2P (DataChannel + vocal), signalisation
  src/api.ts             Client RPC typé vers les actions serveur
server/
  src/actions.ts         Actions serveur : rooms, signalisation intégrée,
                         snapshot de scène, projet et préférences du
                         propriétaire
  src/schema.ts          Schéma Drizzle (SQLite) : rooms, peers, signals,
                         workspace_state
  websocket-relay/       Relais WebSocket de signalisation autonome
                         (Node >= 18, zéro dépendance)
drizzle/                 Migrations SQL de la base intégrée
space.json               Métadonnées de l'espace Muse d'origine
```

Deux modes de signalisation, au choix dans les préférences :

1. **Intégrée (défaut)** : boîte aux lettres via les actions serveur
   (`createRoom`, `joinRoom`, `heartbeat`, `postSignal`, `pollSignals`,
   `saveScene`, `getScene`, `leaveRoom`). Le multi fonctionne dès
   l'ouverture, sans rien héberger.
2. **Relais WebSocket externe** : si une URL `wss://…` est configurée, la
   signalisation passe par le relais de `server/websocket-relay/`. Utile pour
   héberger la signalisation sur son propre serveur.

Le projet solo (scène, prefabs, Blueprint ID) et les préférences (pseudo,
couleur, URL du relais, TURN) sont stockés dans la base intégrée de
l'espace, réservés au propriétaire : un invité du lien public part de la
scène par défaut et conserve son travail via export ou room par code.

## Lancer le relais WebSocket

Le relais est autonome : Node >= 18, aucune dépendance à installer.

```bash
node server/websocket-relay/server.mjs
# ou : PORT=18765 HOST=127.0.0.1 node server/websocket-relay/server.mjs
curl http://127.0.0.1:18765/health
node server/websocket-relay/test.mjs   # test bout en bout
```

Configuration : copie [`.env.example`](.env.example) en `.env` et remplis
les valeurs. Seules `PORT` et `HOST` (du relais) sont lues par le code ;
l'URL du relais public et le TURN sont des préférences dans l'éditeur
(Edit > Preferences), pas des variables d'environnement — le modèle
l'explique en commentaire. Le `.env` réel ne doit jamais être commité
(il est ignoré par `.gitignore`, contrairement à `.env.example`).

- Écoute par défaut : `ws://127.0.0.1:18765` (`PORT` / `HOST` modifiables).
- Pour un usage public, héberge-le derrière un reverse-proxy TLS et
  renseigne l'URL `wss://ton-domaine/…` dans l'éditeur (un navigateur en
  HTTPS refuse un `ws://` en clair). Exemple nginx dans
  [`server/websocket-relay/README.md`](server/websocket-relay/README.md).
- `server/websocket-relay/install.sh` l'installe en service systemd
  (`Restart=always`, redémarrage automatique) sur une machine Linux.

### Protocole de signalisation

Authentification dans le **premier message**, jamais dans l'URL :

```json
→ {"type":"join","room":"map-42","code":"XXXXXX","pseudo":"Nico"}
← {"type":"welcome","peerId":"…","peers":[{"peerId":"…","pseudo":"Ruby"}]}
← {"type":"peer-joined","peerId":"…","pseudo":"…"}
← {"type":"peer-left","peerId":"…","pseudo":"…"}
→ {"type":"signal","to":"<peerId>","data":{"kind":"offer|answer|ice",…}}
← {"type":"signal","from":"<peerId>","pseudo":"…","data":{…}}
→ {"type":"broadcast","data":{…}}
← {"type":"broadcast","from":"<peerId>","pseudo":"…","data":{…}}
→ {"type":"ping","t":123}
← {"type":"pong","t":123}
```

La room n'existe que pour qui connaît `room` + `code` (clé
`sha256(room:code)`) : un mauvais code tombe dans une room vide isolée.
8 joueurs max par room, messages de 64 Kio max, `GET /health` pour la santé.

## L'éditeur lui-même

Ce code est celui d'un **espace Muse** (TypeScript) : le frontend React et
les actions serveur tournent sur la plateforme Muse, via le SDK
`@hatch/space-sdk` (voir `space.json`). Les versions des dépendances dans
`package.json` sont celles utilisées par l'espace ; le lockfile de la
plateforme n'est pas inclus car il référence des chemins locaux.

```bash
bun install
bun run typecheck
bun run build        # build client + serveur (nécessite le SDK de la plateforme)
```

Le relais WebSocket, lui, se lance et se teste de façon totalement autonome
avec Node, sans la plateforme.

## Limites honnêtes

- **Le build et l'upload VRChat finaux se font dans Unity** avec le SDK
  Worlds (Creator Companion) : cet éditeur prépare une map prête à builder,
  il ne publie pas directement sur VRChat. Les composants VRChat exportés
  sont des placeholders documentés champ par champ, à brancher dans Unity.
- Mesh P2P : **8 joueurs max** par room, et la qualité du vocal dépend des
  connexions de chacun. Sans serveur TURN, certains NAT bloqueront le P2P.
- La VR immersive exige une page pleine page autorisée WebXR (pas d'iframe
  sans permission `xr`) et un casque/navigateur compatible.
- Aucune donnée utilisateur n'est dans ce repo : ni rooms, ni pseudos, ni
  identifiants TURN, ni Blueprint ID, ni base de données.

## Maintenance — espace et repo synchronisés

Règle du projet : **toute évolution met à jour les deux**, l'espace Muse
(qui fait tourner l'éditeur) **et** ce repo GitHub (qui en publie le code
source complet et le relais WebSocket). Ni l'un ni l'autre ne doit prendre de
l'avance : chaque nouvelle demande sur ce projet se termine par la mise à
jour de l'espace, la ré-exportation du code dans ce repo, et la vérification
du résultat sur GitHub.

## Licence

Voir le fichier `LICENSE` du repo.
