# Relais WebSocket — signalisation WebRTC

Relais de **signalisation** WebRTC pour l'éditeur de map Unity WebXR /
VRChat. Il ne transporte ni l'audio ni les données de jeu : il met les
joueurs d'une même room en relation (offer / answer / ICE), puis tout passe
en **P2P WebRTC, vocal compris, directement de client en client**.

La logique du relais vit dans **`relay.mjs`** et est partagée, sans copie
divergente, par deux lanceurs :

- **`server.mjs`** (ce dossier) : le relais seul, Node >= 18, zéro
  dépendance — service systemd, hébergement du seul relais, etc. ;
- **`../standalone.mjs`** : le serveur auto-hébergé complet, **front +
  back en une commande Node sur un seul port** (`node
  server/standalone.mjs` depuis la racine), où le relais répond en upgrade
  WebSocket sur `/relay` du même serveur HTTP que l'éditeur et l'API des
  rooms. C'est le mode recommandé pour auto-héberger tout le projet
  (voir le README à la racine, section « Auto-hébergement »).

## Lancer / vérifier (relais seul)

```bash
node server.mjs                       # ws://127.0.0.1:18765 par défaut
PORT=18765 HOST=127.0.0.1 node server.mjs
curl http://127.0.0.1:18765/health
node test.mjs                         # test bout en bout (2 joueurs,
                                      # signaux payload + data relayés,
                                      # mauvais code isolé)
```

Depuis la racine du repo : `node server/websocket-relay/server.mjs` et
`node server/websocket-relay/test.mjs`. `PORT`/`HOST` viennent de
l'environnement ou du fichier `.env` à la racine du projet (chargé
automatiquement, sans écraser l'environnement déjà défini). Le test
demande Node >= 22 (WebSocket global côté test) ; le serveur tourne sous
Node >= 18.

## Service systemd (Linux)

```bash
bash install.sh                       # installe le service + vérifie /health
systemctl status vrchat-map-relay --no-pager
```

`install.sh` est idempotent (si le relais répond déjà sur `/health`, il ne
touche à rien) et crée un service `vrchat-map-relay` avec `Restart=always` :
le relais redémarre tout seul en cas de crash et au redémarrage de la
machine. `PORT` / `HOST` sont pris en compte à l'installation. Le service
lance `server.mjs`, qui importe `relay.mjs` dans le même dossier : garde
les deux fichiers ensemble.

## Hébergement public

Par défaut le relais écoute en `127.0.0.1` : les navigateurs des joueurs ne
peuvent pas l'atteindre directement. Pour l'utiliser depuis l'éditeur,
héberge-le sur un serveur public derrière un reverse-proxy TLS et renseigne
`wss://ton-domaine/…` dans les préférences de l'éditeur (un navigateur en
HTTPS refuse un `ws://` en clair). Exemple nginx :

```nginx
location /relay/ {
    proxy_pass http://127.0.0.1:18765;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

En auto-hébergé complet (`server/standalone.mjs`), pas d'URL à renseigner :
l'éditeur utilise automatiquement le relais `/relay` de la même origine,
même port que le front et le back. Sans relais public ni standalone,
l'éditeur de l'espace Muse utilise sa signalisation intégrée (via ses
actions serveur) et le multi-joueurs fonctionne sans rien héberger.

## Protocole

Authentification dans le **premier message**, jamais dans l'URL :

```json
→ {"type":"join","room":"MAP-XXXX-XXXX","code":"MAP-XXXX-XXXX","pseudo":"Nico","peerId":"peer-…","color":"#ff7a1a"}
← {"type":"welcome","peerId":"…","peers":[{"peerId":"…","pseudo":"Ruby"}]}
← {"type":"peers","peers":[{"id":"…","pseudo":"Ruby","color":"#2dd4ee","pos":[0,1.6,4],"yaw":0,"mic":false}]}
← {"type":"peer-joined","peerId":"…","pseudo":"…"}
← {"type":"peer-left","peerId":"…","pseudo":"…"}
→ {"type":"signal","to":"<peerId>","payload":{"kind":"sdp|ice",…}}
← {"type":"signal","from":"<peerId>","pseudo":"…","payload":{…}}
→ {"type":"broadcast","payload":{…}}   (secours présence si le P2P échoue)
← {"type":"broadcast","from":"<peerId>","pseudo":"…","payload":{…}}
→ {"type":"ping","t":123}
← {"type":"pong","t":123}
```

`peerId`/`color` sont optionnels au join : l'éditeur fournit les siens
(identité stable, déjà connue des actions serveur), sinon le relais génère
un `peerId`. L'ancien champ `data` reste accepté à la place de `payload`,
et les messages relayés portent les deux. La liste `peers` au format
éditeur (`id/pseudo/color/pos/yaw/mic`) est diffusée à chaque arrivée et
départ ; `pos/yaw/mic` y sont des valeurs par défaut, la présence fine
vient du DataChannel P2P et du heartbeat des actions serveur.

La room n'existe que pour qui connaît `room` + `code` (clé
`sha256(room:code)`) : un mauvais code tombe dans une room vide isolée.
8 joueurs max par room (mesh P2P), messages de 128 Kio max, premier message
`join` attendu sous 5 secondes, ping/pong WebSocket toutes les 30 secondes.
`GET /health` renvoie `{ok, service, rooms, peers, uptimeSec}`.
