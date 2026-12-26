# Relais WebSocket — signalisation WebRTC

Relais de **signalisation** WebRTC pour l'éditeur de map Unity WebXR /
VRChat. Il ne transporte ni l'audio ni les données de jeu : il met les
joueurs d'une même room en relation (offer / answer / ICE), puis tout passe
en **P2P WebRTC, vocal compris, directement de client en client**.

Node >= 18, **zéro dépendance** : un seul fichier, `server.mjs`.

## Lancer / vérifier

```bash
node server.mjs                       # ws://127.0.0.1:18765 par défaut
PORT=18765 HOST=127.0.0.1 node server.mjs
curl http://127.0.0.1:18765/health
node test.mjs                         # test bout en bout (2 joueurs,
                                      # signal relayé, mauvais code isolé)
```

Depuis la racine du repo : `node server/websocket-relay/server.mjs` et
`node server/websocket-relay/test.mjs`.

## Service systemd (Linux)

```bash
bash install.sh                       # installe le service + vérifie /health
systemctl status vrchat-map-relay --no-pager
```

`install.sh` est idempotent (si le relais répond déjà sur `/health`, il ne
touche à rien) et crée un service `vrchat-map-relay` avec `Restart=always` :
le relais redémarre tout seul en cas de crash et au redémarrage de la
machine. `PORT` / `HOST` sont pris en compte à l'installation.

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

Sans relais public, l'éditeur utilise sa signalisation intégrée (via ses
actions serveur) et le multi-joueurs fonctionne sans rien héberger.

## Protocole

Authentification dans le **premier message**, jamais dans l'URL :

```json
→ {"type":"join","room":"map-42","code":"XXXXXX","pseudo":"Nico"}
← {"type":"welcome","peerId":"…","peers":[{"peerId":"…","pseudo":"Ruby"}]}
← {"type":"peer-joined","peerId":"…","pseudo":"…"}
← {"type":"peer-left","peerId":"…","pseudo":"…"}
→ {"type":"signal","to":"<peerId>","data":{"kind":"offer|answer|ice",…}}
← {"type":"signal","from":"<peerId>","pseudo":"…","data":{…}}
→ {"type":"broadcast","data":{…}}   (secours présence si le P2P échoue)
← {"type":"broadcast","from":"<peerId>","pseudo":"…","data":{…}}
→ {"type":"ping","t":123}
← {"type":"pong","t":123}
```

La room n'existe que pour qui connaît `room` + `code` (clé
`sha256(room:code)`) : un mauvais code tombe dans une room vide isolée.
8 joueurs max par room (mesh P2P), messages de 64 Kio max, premier message
`join` attendu sous 5 secondes, ping/pong WebSocket toutes les 30 secondes.
`GET /health` renvoie `{ok, service, rooms, peers, uptimeSec}`.
