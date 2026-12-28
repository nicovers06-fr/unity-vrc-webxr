# Auto-hébergement

Tu peux lancer ta propre instance de l'éditeur : **front + back, une commande Node, un seul port**, avec **PostgreSQL** pour les rooms et le workspace. C'est exactement ce qui tourne en production.

## Ce que sert le serveur unique

Sur le même port :

| Route | Rôle |
| --- | --- |
| `GET /` | L'éditeur buildé (avec logo, favicons et Open Graph : `/logo.png`, `/og-image.png`…) |
| `GET /docs` | Cette documentation utilisateur |
| `GET /vscode/` | Le clone de VS Code (Monaco) et ses définitions Udon# (`/vscode/udon.d.ts`, `/vscode/UdonSharp.cs`) |
| `POST /actions` | L'API des rooms, de la signalisation intégrée et du workspace |
| `POST /ai/chat` | Le proxy Gemini streaming de l'agent IA (clé `GEMINI_API_KEY` côté serveur, optionnelle ; `GET /ai/status` pour son état) |
| `WS /relay` | Le relais WebSocket de signalisation WebRTC |
| `GET /health` | Santé du serveur : front, base de données, documentation, clone VS Code, IA, relais |

## Prérequis, une seule fois

- **Node.js 22** recommandé (18 minimum pour le serveur).
- **Bun** pour installer et builder le front.
- Un **PostgreSQL** accessible, ou Docker pour la base locale fournie.

À la racine du projet :

```bash
bun install
bun run build:client
cp .env.example .env   # puis renseigne DATABASE_URL
```

Le fichier `.env` contient notamment :

```bash
PORT=18765
HOST=127.0.0.1
DATABASE_URL=postgres://utilisateur:motdepasse@localhost:5432/unity_vrc_webxr
GEMINI_API_KEY=          # optionnelle : repli Gemini de l'agent IA (voir page IA)
```

Sans PostgreSQL installé, la base locale fournie se lance en une commande :

```bash
docker compose up -d
```

## Lancer

```bash
node server/standalone.mjs
# équivalent : npm start / bun run start
```

Puis ouvre `http://127.0.0.1:18765/` (éditeur), `http://127.0.0.1:18765/docs` (documentation) et `http://127.0.0.1:18765/vscode/` (clone de VS Code Monaco, ouvert avec les scripts du projet depuis le bouton « Ouvrir dans VSCode » de l'onglet Scripts). Au démarrage, les migrations PostgreSQL en attente sont appliquées automatiquement ; `node server/migrate.mjs` les applique seules (utile en CI avant un déploiement), et `--dry-run` valide la configuration sans se connecter.

Sur une plateforme d'hébergement qui impose l'IP et le port d'écoute par l'environnement (par exemple alwaysdata avec un site Node.js), ces valeurs ont priorité sur celles du `.env` : la commande de démarrage reste `node server/standalone.mjs`, dans le dossier du bundle déployé.

## Propriétaire et invités en auto-hébergé

Il n'y a pas de compte utilisateur : le **propriétaire** est l'accès **local direct** à la machine (loopback, sans reverse-proxy). Lui seul lit et modifie le workspace (projet, relais, identifiants TURN). Le pseudo de chaque visiteur reste dans le stockage local de son navigateur (auto-saisie) ; le serveur ne le reçoit que pour reconnaître un créateur synchronisé dans une room pendant la session, sans jamais le persister ni le resservir à quelqu'un d'autre. Tout visiteur distant, y compris derrière un reverse-proxy HTTPS, est un **invité** : scène par défaut, rooms par code, jamais accès aux préférences ni au TURN du propriétaire.

Concrètement, en production publique, tes visiteurs éditent en session et en rooms ; ton projet sauvegardé reste le tien, accessible depuis la machine elle-même.

## Mode dégradé sans base

Sans `DATABASE_URL`, ou si PostgreSQL est injoignable, le serveur démarre quand même : front, documentation, relais WebSocket et `/health` répondent, l'éditeur s'ouvre en solo invité, et les actions rooms renvoient une erreur explicite en français. Dès que la base répond, les actions repartent sans redémarrage. Le mot de passe de `DATABASE_URL` n'est jamais journalisé ni renvoyé.

## Exposer en public, ouvrir dans un Quest

- Sers l'instance en **HTTPS** (reverse-proxy ou plateforme d'hébergement) : WebXR et le micro l'exigent. Le relais `/relay` passe alors en `wss://` automatiquement, même origine, rien à configurer dans l'éditeur.
- Dans le navigateur du Quest, ouvre l'adresse HTTPS en pleine page, rejoins ta room, puis **Entrer en VR**.
- Le relais WebSocket peut aussi tourner seul, sans le reste : `node server/websocket-relay/server.mjs` (variables `PORT` et `HOST`), par exemple pour héberger la signalisation ailleurs et renseigner son URL `wss://…` dans Edit > Preferences.

## Tester ton instance

```bash
node server/test-standalone.mjs
```

Sans base, le test vérifie le mode dégradé, le front, la documentation `/docs` et le relais. Avec `TEST_DATABASE_URL` pointant sur un PostgreSQL de test, il ajoute le bout en bout complet : rooms, signalisation, snapshot, configuration propriétaire contre invité, migration/purge de l'ancien solo serveur.

```bash
node server/websocket-relay/test.mjs
```

Teste le relais WebSocket seul.
