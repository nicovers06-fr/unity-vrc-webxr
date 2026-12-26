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
- **Nouveau projet** : File > New Project… (nom + modèle « Map VRChat »
  minimale valide ou « Vide » caméra + lumière), avec confirmation explicite
  avant remplacement : sortie propre de la room en cours, sélection et
  historique undo/redo réinitialisés, Blueprint ID effacé, prefabs personnels
  conservés, sauvegarde workspace mise à jour pour le propriétaire. Le nom du
  projet nomme la scène et l'export VRChat (`.unity`, zip).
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
- **WebXR** : bouton « Entrer en VR » (session `immersive-vr`, `local-floor`)
  avec les **deux manettes Quest** : modèles en main (GAUCHE cyan / DROITE
  orange), rayons de pointage et point d'impact, **gâchette** pour
  sélectionner l'objet pointé (vide = désélectionner), **grip maintenu** pour
  saisir et déplacer l'objet avec la main, **stick gauche** pour se déplacer
  dans la map selon le regard, **stick droit** ←/→ pour la rotation crantée
  de 30° (snap turn) et ↑/↓ pour monter/descendre, **A/X** pour dupliquer la
  sélection ou créer un cube devant soi, **B/Y** pour supprimer la sélection,
  **clic stick gauche** pour undo, **clic stick droit** pour afficher/masquer
  l'aide. L'aide s'affiche dans le casque au démarrage de la session (et dans
  Help bureau + Console). Sélection, saisie, création et suppression sont
  synchronisées avec l'Inspector, l'undo et le multi ; la présence envoyée aux
  autres joueurs suit la tête réelle dans la map. Attention : dans une iframe
  sans permission `xr`, le navigateur refuse l'entrée VR ; l'éditeur affiche
  alors le message en français **et** l'erreur brute, et il faut ouvrir la
  page en pleine page dans le navigateur du casque.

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
  standalone.mjs         Serveur auto-hébergé : FRONT + BACK, une commande
                         Node, un seul port (front statique, POST /actions,
                         relais WebSocket /relay, /health) + PostgreSQL
  test-standalone.mjs    Test du serveur unique (dégradé sans base, bout
                         en bout complet avec TEST_DATABASE_URL)
  migrate.mjs            Migration PostgreSQL dédiée (même code qu'au
                         démarrage du standalone, lançable seule / en CI)
  src/actions.ts         Actions serveur : rooms, signalisation intégrée,
                         snapshot de scène, projet et préférences du
                         propriétaire
  src/schema.ts          Schéma Drizzle (SQLite) : rooms, peers, signals,
                         workspace_state
  postgres/migrations/   Migrations PostgreSQL du standalone, miroir
                         numéroté des migrations SQLite de drizzle/
  websocket-relay/       Relais WebSocket de signalisation (logique partagée
                         relay.mjs ; lanceur autonome server.mjs, Node >= 18,
                         zéro dépendance)
drizzle/                 Migrations SQLite de la base intégrée de l'espace
scripts/bundle.mjs       Assemble le bundle déployable autonome (bundle/)
.github/workflows/       CI/CD : tests PostgreSQL réel, puis build, bundle,
                         migration, déploiement alwaysdata via SCP et
                         redémarrage du site via l'API REST alwaysdata
docker-compose.yml       PostgreSQL local optionnel (volume persistant)
space.json               Métadonnées de l'espace Muse d'origine
```

Deux modes de signalisation, au choix dans les préférences :

1. **Intégrée (défaut dans l'espace)** : boîte aux lettres via les actions
   serveur (`createRoom`, `joinRoom`, `heartbeat`, `postSignal`,
   `pollSignals`, `saveScene`, `getScene`, `leaveRoom`). Le multi
   fonctionne dès l'ouverture, sans rien héberger.
2. **Relais WebSocket** : si une URL `wss://…` est configurée, la
   signalisation passe par ce relais. En auto-hébergé, aucune URL à
   configurer : l'éditeur utilise automatiquement le relais `/relay` du
   même serveur, sur le même port.

Le projet solo (scène, prefabs, Blueprint ID) et les préférences (pseudo,
couleur, URL du relais, TURN) sont réservés au propriétaire : dans
l'espace Muse, ils vivent dans sa base SQLite intégrée ; en auto-hébergé,
dans la table `workspace_state` de PostgreSQL, accessible uniquement en
loopback direct (voir plus bas). Un invité part de la scène par défaut et
conserve son travail via export ou room par code.

## Auto-hébergement : front + back, une commande Node, un seul port

Oui : le **front** (l'éditeur) et le **back** complet (API des rooms,
signalisation, relais WebSocket) se lancent avec **une seule commande
Node, sur un seul port** :

```bash
node server/standalone.mjs
# équivalent : npm start   /   bun run start
```

Sur ce même port (`PORT`, défaut `18765` ; `HOST`, défaut `127.0.0.1`) :

| Route | Rôle |
|---|---|
| `GET /` | le front : l'éditeur buildé (`client/dist`), en statique |
| `POST /actions` | le back : API des actions serveur, compatible avec le client existant (`{action, args}` → `{data}`) — rooms, signalisation intégrée, snapshot de scène, projet + préférences du propriétaire local |
| `WS /relay` | le relais WebSocket de signalisation WebRTC (même logique partagée que `server/websocket-relay/relay.mjs`, pas une copie divergente) |
| `GET /health` | santé : front buildé ou non, état de la base, relais |

URL locale par défaut : <http://127.0.0.1:18765/>.

### Prérequis, une seule fois (ensuite la commande unique suffit)

Noir sur blanc : la commande unique suppose les dépendances installées et
le front buildé **une première fois**. À la racine du repo :

```bash
bun install            # ou : npm install   (installe aussi le pilote pg)
bun run build:client   # build du front dans client/dist
cp .env.example .env   # puis renseigne DATABASE_URL (voir ci-dessous)
node server/standalone.mjs
```

Si `client/dist` est absent au démarrage, le serveur tente le build
automatiquement quand `bun` et `node_modules` sont présents ; sinon il
sert à `/` une page d'instructions claire pendant que le back (actions,
relais, `/health`) fonctionne déjà. Après ce premier build, chaque
démarrage est bien la seule commande `node server/standalone.mjs`.

### Base de données : PostgreSQL en auto-hébergé, SQLite dans l'espace

- **Espace Muse hébergé : SQLite intégré** (Drizzle, `server/src/schema.ts`,
  migrations `drizzle/*.sql`). Un stockage externe y bloquerait la
  publication du lien public, donc l'espace ne parle à aucun PostgreSQL.
- **Serveur auto-hébergé : PostgreSQL**, via `DATABASE_URL` (obligatoire
  pour le back rooms/workspace, documentée dans
  [`.env.example`](.env.example) — jamais de vrai secret commité).
  Format type :
  `postgres://utilisateur:motdepasse@localhost:5432/unity_vrc_webxr`
  (utilisateur, mot de passe, hôte, port 5432, nom de la base ; caractères
  spéciaux du mot de passe encodés en `%XX`, base distante TLS :
  `?sslmode=require` — détails et exemples dans `.env.example`).
  Pilote `pg`, déclaré dans `package.json`. L'espace Muse hébergé, lui,
  n'utilise pas ce `.env`.

Même modèle de données des deux côtés : `rooms`, `peers`, `signals`,
`workspace_state`. Et donc **deux systèmes de migrations parallèles**,
même numérotation, même intention :

- `drizzle/0001…0003_*.sql` — SQLite, espace Muse (mécanisme de la
  plateforme, inchangé) ;
- `server/postgres/migrations/0001…0003_*.sql` — PostgreSQL, appliquées
  automatiquement au démarrage du standalone, chacune dans sa
  transaction, suivies dans la table `_migrations`.

Règle de maintenance schéma, équivalent de la règle espace + repo :
**tout changement de schéma = une migration dans CHAQUE système, même
numéro, même intention ; jamais un seul des deux.** La parité
tables/colonnes des deux jeux est vérifiée par
`node server/test-standalone.mjs`.

Pas de PostgreSQL sous la main ? Le [`docker-compose.yml`](docker-compose.yml)
fourni lance une base locale (volume persistant, port publié en
`127.0.0.1` uniquement), sans l'imposer — la commande Node reste unique
côté app :

```bash
docker compose up -d   # PostgreSQL local (optionnel)
node server/standalone.mjs
```

Avec ce compose, l'exemple cohérent par défaut dans `.env` est
`DATABASE_URL=postgres://unity_vrc:unity_vrc@localhost:5432/unity_vrc_webxr`.
Le mot de passe `unity_vrc` est un mot de passe par défaut pour le
**local uniquement** : change-le (dans `DATABASE_URL` et
`POSTGRES_PASSWORD`, en gardant les deux cohérents) avant toute
exposition.

Sans `DATABASE_URL`, ou base injoignable, le serveur démarre en **mode
dégradé clair** : front, relais `/relay` et `/health` répondent (avec
`database: "absent"` ou `"erreur"`, sans jamais exposer le mot de passe),
l'éditeur s'ouvre en solo invité, et les actions rooms renvoient une
erreur explicite en français. Dès que la base répond, les actions
repartent sans redémarrage.

### Propriétaire / invité en auto-hébergé

Hors espace Muse, il n'y a pas d'identité Muse. Le workspace (projet
solo, pseudo, relais, **identifiants TURN**) n'est lisible et modifiable
que depuis la machine elle-même : requête **loopback directe**
(`127.0.0.1`/`::1`) **sans** en-tête `X-Forwarded-For`. Tout visiteur
distant ou passant par un reverse-proxy est un **invité** : scène par
défaut, rooms par code, et jamais les préférences ni les identifiants
TURN du propriétaire. Ouvre donc l'éditeur en local pour ton projet, et
partage l'URL publique pour inviter des joueurs dans tes rooms.

### Exposer en public / ouvrir dans un Quest

Par défaut le serveur écoute en `127.0.0.1`. Pour l'ouvrir en pleine page
dans le navigateur d'un Quest (VR immersive WebXR) ou inviter des joueurs
distants, mets-le derrière un reverse-proxy TLS : un navigateur en HTTPS
refuse un `ws://` en clair, et WebXR exige un contexte sécurisé. Le
proxy doit transmettre HTTP **et** l'upgrade WebSocket de `/relay` sur le
même port, par exemple nginx :

```nginx
location / {
    proxy_pass http://127.0.0.1:18765;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

L'éditeur détecte le mode auto-hébergé et utilise automatiquement
`wss://ton-domaine/relay` (même origine, même port) si aucune URL de
relais n'est configurée dans Edit > Preferences. Le `X-Forwarded-For`
est important : c'est lui qui fait des visiteurs distants des invités
(sans accès au workspace/TURN), pendant que ton accès loopback direct
reste propriétaire.

### Tester

```bash
node server/test-standalone.mjs   # parité des migrations + mode dégradé
                                  # sans base + front/relais sur un port
TEST_DATABASE_URL=postgres://unity_vrc:unity_vrc@localhost:5432/unity_vrc_webxr \
  node server/test-standalone.mjs # + bout en bout complet contre ton
                                  # PostgreSQL (ou celui du docker-compose)
```

Les tests demandent Node >= 22 (WebSocket/fetch globaux côté test) ; le
serveur lui-même tourne sous Node >= 18.

## Déploiement GitHub Actions → alwaysdata

Le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
automatise, dans cet ordre :

1. **Tests** : checkout, Node.js 22 + Bun, installation, typecheck, test
   du relais WebSocket, build du front, migration dédiée et test du
   serveur unique contre un **vrai PostgreSQL** (service container
   éphémère `postgres:16-alpine`, `TEST_DATABASE_URL` pointant dessus) —
   le bout en bout rooms/workspace est donc exercé en CI.
2. **Génération du `.env`** depuis les secrets GitHub : `PORT=18765` et
   `HOST=127.0.0.1` en valeurs fixes de repli (pas des secrets), et
   `DATABASE_URL` depuis l'unique secret du même nom. Le `.env` généré
   n'est jamais commité et n'est jamais publié en artefact téléchargeable.
3. **Build et bundle** : build du front, puis `node scripts/bundle.mjs`
   assemble un dossier `bundle/` autonome (front buildé,
   `server/standalone.mjs`, `server/migrate.mjs`, migrations PostgreSQL,
   relais WebSocket, `package.json` minimal et le `.env` généré), et les
   dépendances de production du runtime Node (`pg`) sont installées dans
   le bundle (`npm --prefix bundle install --omit=dev`).
4. **Migration PostgreSQL** : `node server/migrate.mjs` depuis le bundle,
   avec le même secret `DATABASE_URL` que celui écrit dans le `.env`
   déployé — un seul secret, deux usages, aucun doublon. La base doit
   donc être joignable depuis les runners GitHub. La migration est
   idempotente (table `_migrations`) et le serveur la revérifie aussi à
   chaque démarrage.
5. **Déploiement alwaysdata** via `appleboy/scp-action@v1`, authentification
   par **mot de passe uniquement** (aucun champ `key` / `key_path` /
   `passphrase`) et **sans fingerprint** (aucun champ `fingerprint` :
   l'identité de l'hôte SSH n'est donc pas vérifiée, c'est le choix
   demandé). Port SSH **22 en dur** dans le workflow, pas de secret.
6. **Redémarrage du site** (job `restart`, après le déploiement) via
   l'**API REST alwaysdata** :
   `POST https://api.alwaysdata.com/v1/site/{SITE_ID}/restart/` en
   authentification Basic, utilisateur `APIKEY account=[compte]` et mot
   de passe vide. Le nom de compte est réutilisé depuis le secret
   `ALWAYSDATA_USERNAME` ; seuls le token API et l'ID du site sont des
   secrets supplémentaires (voir ci-dessous). Échec clair en français si
   un secret manque ou si l'API répond autre chose qu'un 2xx ; le token
   n'apparaît jamais dans les logs.

Déclencheurs : **push sur `main`** et **lancement manuel**
(`workflow_dispatch`) uniquement ; les jobs de déploiement et de
redémarrage sont en plus verrouillés sur la branche `main`, donc aucun
déploiement ni redémarrage depuis une pull request ni depuis une autre
branche. Une concurrence (`alwaysdata-production`, sans annulation)
empêche deux déploiements/redémarrages simultanés, et les permissions du
workflow sont minimales (`contents: read`).

### Secrets GitHub à renseigner (exactement sept, aucun doublon)

Dans le repo GitHub : **Settings > Secrets and variables > Actions >
New repository secret**. Ce sont les seuls secrets nécessaires — pas de
secret pour le port SSH (22 en dur), pas de secrets `PORT`/`HOST`
(valeurs fixes du `.env` généré), pas de secret de compte pour l'API
(`ALWAYSDATA_USERNAME` est réutilisé en `account=`), aucune valeur
dérivable redemandée :

| Secret | Rôle | Exemple fictif |
|---|---|---|
| `DATABASE_URL` | URL PostgreSQL de production, réutilisée pour la migration en CI **et** écrite dans le `.env` déployé | `postgres://utilisateur:motdepasse@hote-postgresql.alwaysdata.net:5432/base_unity_vrc_webxr` |
| `ALWAYSDATA_HOST` | Hôte SSH du compte alwaysdata | `ssh-compte.alwaysdata.net` |
| `ALWAYSDATA_USERNAME` | Utilisateur SSH du compte alwaysdata, réutilisé comme `account=` pour l'API REST | `compte` |
| `ALWAYSDATA_PASSWORD` | Mot de passe SSH du compte alwaysdata (pas celui de la base) | `mot-de-passe-ssh-du-compte` |
| `ALWAYSDATA_TARGET` | Dossier de destination du bundle sur alwaysdata (dossier dédié à l'app) | `/home/compte/www/unity-vrc-webxr` |
| `ALWAYSDATA_API_TOKEN` | Token API alwaysdata, pour le redémarrage du site via l'API REST | `token-api-alwaysdata` |
| `ALWAYSDATA_SITE_ID` | ID numérique du site Node.js alwaysdata à redémarrer | `123456` |

Où trouver les deux secrets du redémarrage, dans l'administration
alwaysdata :

- **`ALWAYSDATA_API_TOKEN`** : menu **Profil**, section token API
  (l'authentification à deux facteurs, 2FA, doit être activée sur le
  compte pour pouvoir générer le token).
- **`ALWAYSDATA_SITE_ID`** : **Web > Sites**, l'ID numérique du site
  Node.js de l'application (visible sur la page du site).

### Configuration du site Node.js sur alwaysdata

Crée (une fois) un site de type **Node.js** dans **Web > Sites** :

- **Répertoire de travail** : le dossier visé par `ALWAYSDATA_TARGET`
  (par exemple `www/unity-vrc-webxr`).
- **Commande** : `node server/standalone.mjs`
- **Version Node.js** : 22 (ou une autre version supportée >= 18).

alwaysdata impose l'IP et le port d'écoute du site et les fournit via
les variables d'environnement `HOST`/`IP` et `PORT` : le serveur leur
donne priorité sur les valeurs fixes de repli du `.env` déployé
(`HOST=127.0.0.1`, `PORT=18765`), qui ne servent qu'hors plateforme.
`DATABASE_URL`, elle, est lue dans le `.env` déployé à la racine du
bundle. Le dossier cible doit être dédié à l'application : le
déploiement écrase les fichiers du bundle (`overwrite`) mais ne supprime
pas les fichiers étrangers déjà présents.

### Redémarrage après déploiement (automatique)

SCP copie les fichiers, mais ne redémarre pas le processus Node déjà en
cours : c'est le job `restart` du workflow qui s'en charge, juste après
le déploiement, via l'API REST alwaysdata
(`POST /v1/site/{ALWAYSDATA_SITE_ID}/restart/`, authentification Basic
`ALWAYSDATA_API_TOKEN account=ALWAYSDATA_USERNAME`, mot de passe vide).
Aucune intervention manuelle n'est nécessaire : après un run vert, la
nouvelle version est chargée — vérifie simplement la route `/health` du
site (front, base `ok`, relais). Si le job `restart` échoue (secret
manquant, token ou ID de site invalide), le déploiement SCP, lui, a déjà
eu lieu : corrige le secret concerné et relance le workflow, ou
redémarre le site à la main dans **Web > Sites > Redémarrer**.

## Lancer le relais WebSocket seul

Le relais reste aussi lançable seul, comme avant (hébergement du seul
relais derrière un reverse-proxy, service systemd) : Node >= 18, zéro
dépendance, logique partagée avec le standalone via `relay.mjs`.

```bash
node server/websocket-relay/server.mjs
# ou : PORT=18765 HOST=127.0.0.1 node server/websocket-relay/server.mjs
curl http://127.0.0.1:18765/health
node server/websocket-relay/test.mjs   # test bout en bout
```

Configuration : copie [`.env.example`](.env.example) en `.env` et remplis
les valeurs — `PORT`/`HOST` pour le serveur unique comme pour le relais
seul, `DATABASE_URL` pour le back auto-hébergé, `POSTGRES_*` pour le
docker-compose optionnel. Le `.env` est chargé automatiquement par les
serveurs (sans écraser l'environnement déjà défini) et ne doit jamais
être commité (il est ignoré par `.gitignore`, contrairement à
`.env.example`). L'URL du relais public et le TURN restent des
préférences dans l'éditeur (Edit > Preferences), pas des variables
d'environnement.

- Écoute par défaut : `127.0.0.1:18765` (`PORT` / `HOST` modifiables).
- Pour un usage public du relais seul, héberge-le derrière un
  reverse-proxy TLS et renseigne l'URL `wss://ton-domaine/…` dans
  l'éditeur. Exemple nginx dans
  [`server/websocket-relay/README.md`](server/websocket-relay/README.md).
- `server/websocket-relay/install.sh` l'installe en service systemd
  (`Restart=always`, redémarrage automatique) sur une machine Linux.

### Protocole de signalisation

Authentification dans le **premier message**, jamais dans l'URL :

```json
→ {"type":"join","room":"MAP-XXXX-XXXX","code":"MAP-XXXX-XXXX","pseudo":"Nico","peerId":"peer-…","color":"#ff7a1a"}
← {"type":"welcome","peerId":"…","peers":[{"peerId":"…","pseudo":"Ruby"}]}
← {"type":"peers","peers":[{"id":"…","pseudo":"Ruby","color":"#2dd4ee","pos":[0,1.6,4],"yaw":0,"mic":false}]}
← {"type":"peer-joined","peerId":"…","pseudo":"…"}
← {"type":"peer-left","peerId":"…","pseudo":"…"}
→ {"type":"signal","to":"<peerId>","payload":{"kind":"sdp|ice",…}}
← {"type":"signal","from":"<peerId>","pseudo":"…","payload":{…}}
→ {"type":"broadcast","payload":{…}}
← {"type":"broadcast","from":"<peerId>","pseudo":"…","payload":{…}}
→ {"type":"ping","t":123}
← {"type":"pong","t":123}
```

`peerId`/`color` sont optionnels au join (sans eux, le relais génère un
`peerId`) ; l'ancien champ `data` reste accepté à la place de `payload`.
La room n'existe que pour qui connaît `room` + `code` (clé
`sha256(room:code)`) : un mauvais code tombe dans une room vide isolée.
8 joueurs max par room, messages de 128 Kio max, `GET /health` pour la
santé.

## L'éditeur lui-même

Ce code est celui d'un **espace Muse** (TypeScript) : dans l'espace, les
actions serveur (`server/src/actions.ts`) tournent sur la plateforme Muse,
via son SDK `@hatch/space-sdk` (voir `space.json`), avec sa base SQLite
intégrée. Ce SDK est **privé** : il n'existe pas sur npm public, donc il
n'est **pas** une dépendance de ce repo et la CI ne l'installe jamais. Le
client, lui, est découplé du SDK : client API fetch maison
(`client/src/api.ts`, protocole `POST ./actions` commun aux deux serveurs)
et build Bun + plugin Tailwind officiel (`client/build.mjs`), uniquement
des paquets publics. `bun run typecheck` couvre donc le périmètre public
(le client) ; `server/src/actions.ts`, réservé à l'espace hébergé, n'est
ni typechecké, ni buildé, ni déployé par la CI — le back auto-hébergé est
`server/standalone.mjs`, qui implémente le même contrat d'actions sur
PostgreSQL. Le même code se lance ainsi **en auto-hébergé** hors plateforme
(front + back, une commande Node, un seul port) : voir la section
« Auto-hébergement » ci-dessus. Le lockfile de la plateforme n'est pas
inclus car il référence des chemins locaux.

```bash
bun install          # paquets publics uniquement
bun run typecheck    # client (périmètre public)
bun run build        # build du front (client/dist)
node server/standalone.mjs   # auto-hébergé : front + back, un seul port
```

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
source complet, le serveur auto-hébergé et le relais WebSocket). Ni l'un ni
l'autre ne doit prendre de l'avance : chaque nouvelle demande sur ce projet
se termine par la mise à jour de l'espace, la ré-exportation du code dans
ce repo, et la vérification du résultat sur GitHub.

Équivalent côté schéma, avec les deux bases (SQLite intégré dans l'espace,
PostgreSQL en auto-hébergé) : **tout changement de schéma = une migration
dans chaque système, même numéro, même intention** — `drizzle/NNNN_*.sql`
et `server/postgres/migrations/NNNN_*.sql`. Jamais un seul des deux. La
parité tables/colonnes est contrôlée par `node server/test-standalone.mjs`.

## Licence

Voir le fichier `LICENSE` du repo.
