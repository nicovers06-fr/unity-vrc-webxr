# ADR-0021 — Pseudo strictement local (localStorage), jamais côté serveur

Statut : Accepté (2026-12-27).

## Contexte

Bug de vie privée signalé par le propriétaire : « quand quelqu'un rejoint une room la prochaine personne qui essaie de rejoindre retrouve le dernier pseudo saisis ! Il ne faut pas ! Le pseudo est stocké en local stockage pour une auto saisie a la prochaine connexion c'est tout ! »

Cause : le pseudo faisait partie des préférences persistées côté serveur (`workspace_state.pseudo`, via `savePreferences` / `loadWorkspace`, espace SQLite et standalone PostgreSQL). Le workspace étant partagé (une seule ligne `main`), le dernier pseudo saisi pouvait être relu et pré-rempli pour la personne suivante.

## Décision

**Le pseudo ne vit que dans le `localStorage` du navigateur de chacun** (`client/src/pseudoStorage.ts`, clé `unity-vrc-editor-pseudo-v1`, 24 caractères max) : pré-remplissage en auto-saisie à la prochaine connexion depuis le même navigateur, champ vide (ou son propre pseudo) pour tout autre navigateur/personne. Effacer le champ efface la valeur mémorisée.

**Aucune écriture ni lecture serveur du pseudo comme préférence** :

- `loadWorkspace` ne renvoie plus de champ `pseudo` (espace et standalone, propriétaire comme invité) ; `savePreferences` ne l'accepte plus dans son contrat client (`client/src/api.ts`, `client/src/fields.ts`).
- La colonne héritée `workspace_state.pseudo` est **purgée** (migration `0005_purge_pseudo_workspace` dans les deux systèmes, SQLite `drizzle/` et PostgreSQL `server/postgres/migrations/`) et forcée à `''` par chaque `savePreferences` (un ancien client qui l'enverrait encore est ignoré). La colonne reste en place pour compatibilité de schéma, toujours vide.
- Le pseudo n'entre ni dans le projet solo, ni dans le snapshot/les ops d'une room, ni dans les prefabs.

**Envoi serveur uniquement, aucun client ne reçoit le pseudo de qui que ce soit** : dans une room, le pseudo est envoyé au serveur (ou au relais) uniquement pour reconnaître le créateur synchronisé pendant la session — `createRoom`/`joinRoom`, ligne `peers` expirée par TTL (20 s sans heartbeat), premier message `join` du relais WebSocket. Il n'est **jamais rediffusé** : les listes `peers` des réponses (`createRoom`/`joinRoom`/`heartbeat`, espace et standalone), les messages du relais (`welcome`/`peers`/`peer-joined`/`peer-left`/`signal`/`broadcast`) et le message `hello` P2P ne contiennent aucun pseudo. Chaque client affiche les autres créateurs sous une étiquette locale générique (« Créateur » + fin du peerId, couleur d'avatar) ; seul son propre pseudo, lu dans son `localStorage`, lui est affiché.

**WebMCP** : `set_preferences`/`get_preferences` manipulent le pseudo de session ; l'écriture aboutit au même `localStorage` local, jamais au serveur.

## Conséquences

- Deux navigateurs distincts ne partagent jamais de pseudo : vérifié par `client/test-pseudo-storage.ts` (stockages distincts, auto-saisie même navigateur, effacement, borne 24) et par `server/test-standalone.mjs` (`pseudo` absent de `loadWorkspace` propriétaire et invité, même après un `savePreferences` d'ancien client).
- Changer de navigateur = ressaisir son pseudo une fois. C'est le comportement demandé.
- Les autres préférences serveur du propriétaire (couleur, relais, TURN) sont inchangées.

## Alternatives envisagées

- Garder le pseudo serveur mais réservé au propriétaire : c'est précisément la fuite observée dès que le workspace est partagé (proxy, lien public) ; rejeté.
- Ne rien mémoriser du tout : perd l'auto-saisie demandée ; rejeté.
- Cookie : envoyé au serveur à chaque requête, contraire à l'intention ; rejeté au profit du `localStorage`.
