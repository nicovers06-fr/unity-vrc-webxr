# ADR-0022 — Partage d'une room par lien `?room=CODE`, menu Multi

Statut : Accepté (2026-12-27).

## Contexte

Demande du propriétaire : « Met en place une fonctionnalité de partage par lien avec le code dans l'url ! Met un menu "Multi" dans la topbar et un sous menu "Copier le lien de la room" », précisée ensuite : « Ce lien pré-remplie le code et le pseudo si dans localstorage. Puis quand je clique sur rejoindre je rejoins la room ».

Jusque-là, inviter supposait de transmettre le code `MAP-XXXX-XXXX` séparément de l'adresse du site, et l'invité devait le recopier. Le code ne transitait jamais dans une URL (signalisation dans le corps des requêtes ou le premier message WebSocket, hash au repos). L'ADR-0021 vient en outre de verrouiller le pseudo en `localStorage` strictement local : le lien ne doit en aucun cas le transporter.

## Décision

**Format `?room=MAP-XXXX-XXXX`** (paramètre de requête), généré par le modèle pur `client/src/roomLink.ts` :

- Menu **Multi** dans la topbar (entre Window et IA) : « Copier le lien de la room » copie le lien dans le presse-papiers avec confirmation visible « Lien copié : … » ; si le navigateur refuse la copie, le lien s'affiche dans un champ sélectionnable pour copie manuelle. Mêmes actions en raccourci : bouton « Copier le lien » de l'onglet Room & Vocal, icône lien de la barre téléphone. Hors room, l'entrée est grisée et le menu propose « Créer une room… » / « Rejoindre une room… ». Le menu regroupe aussi copier le code, Room & Vocal et quitter la room.
- **Aucun pseudo dans l'URL, jamais** : la génération retire tout paramètre d'identité (`pseudo`, `name`, `player`, `username`) présent dans l'URL de base et n'ajoute que `room`. Le pseudo de l'invité vient de son propre `localStorage` (ADR-0021) ou de sa saisie.
- **Base du lien** : origine + chemin courants en standalone (production auto-hébergée ou autre domaine : le lien pointe sur l'instance qui héberge la room) ; production publique `https://unity-multi-vrc.nicovers06.fr/` depuis l'espace Muse hébergé, dont l'URL de fenêtre intégrée n'est pas partageable (même règle que Help > Documentation, ADR-0012).
- **Ouverture du lien** : la popup de jonction s'ouvre avec le code pré-rempli depuis l'URL et le pseudo pré-rempli depuis le `localStorage` local s'il existe ; la jonction n'a lieu qu'au clic explicite sur **Rejoindre** (ou Entrée dans les champs) — jamais automatiquement. Téléphone : même flux, jonction en spectateur (ADR-0020). Lecture tolérante : minuscules, forme compacte sans tirets et repli `#room=CODE` acceptés ; paramètre illisible signalé dans la popup, sans pré-remplissage.
- **Adresse affichée** en standalone : `history.replaceState` pose `?room=CODE` à l'entrée/création de room et le retire à la sortie, donc l'adresse du navigateur reste partageable et un rechargement retrouve la popup pré-remplie. Dans l'espace hébergé, l'URL interne n'est pas touchée.
- **WebMCP** : nouvel outil readOnly `get_room_link` (70 outils) renvoyant `{code, link}` sans toucher au presse-papiers, erreur explicite hors room ; `create_room`/`join_room`/`get_room_state` exposent aussi `link`.

La signalisation est inchangée : le code continue de transiter dans le corps des requêtes / le premier message WebSocket et reste hashé au repos. Le lien d'invitation est la seule URL portant le code, à la demande explicite du propriétaire : quiconque possède le lien possède le code, exactement comme le code partagé à la main — le modèle « lien + code » de la spec 03 §7 devient littéral.

## Conséquences

- Inviter = envoyer un lien ; l'invité n'a qu'à vérifier son pseudo et cliquer Rejoindre, sur PC, tablette ou téléphone spectateur.
- Un lien fuité donne accès à la room (comme le code fuité) : ne pas le publier si la session doit rester entre invités. Le code reste le seul secret ; aucun pseudo, aucune identité n'y est attaché.
- Depuis l'espace hébergé, le lien copié pointe sur la production : une room créée dans l'espace n'existe pas en production. C'est le même compromis assumé que la documentation ; l'usage de partage visé est la production.
- Vérification : `client/test-room-link.ts` (format, normalisation, repli `#room=`, pseudo jamais propagé, bases standalone/espace, nettoyage à la sortie) ; spec 03 §8, spec 06 (70 outils), documentation utilisateur multi-joueurs.

## Alternatives envisagées

- `#room=CODE` en format généré : le fragment n'est pas envoyé au serveur (marginalement plus discret dans les logs), mais moins lisible/copiable et incohérent avec l'adresse affichée synchronisée ; retenu seulement en lecture tolérante. Le `?room=` demandé (« le code dans l'url ») est le format généré.
- Jonction automatique à l'ouverture si un pseudo est mémorisé : explicitement écartée par le propriétaire (« quand je clique sur rejoindre je rejoins la room ») ; le clic reste la confirmation.
- Lien court / token d'invitation distinct du code (révocable, expiration) : plus de surface serveur pour un besoin non demandé ; le code est déjà le secret partagé. À reconsidérer si des invitations publiques ou révocables deviennent nécessaires.
