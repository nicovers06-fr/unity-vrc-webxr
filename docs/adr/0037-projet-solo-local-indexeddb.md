# ADR-0037 — Projet solo 100 % local (IndexedDB), envoi uniquement à la création d'une room, loader de map

Statut : accepté (2026-12-28). Remplace la partie « stockage du solo »
de l'ADR-0013 (1 projet par room et solo jamais synchronisé restent) et
précise l'ADR-0036 (compression/copie de secours : désormais projets de
room et échecs de sauvegarde, l'action `saveProject` n'existe plus).

## Contexte

Question de Nicolas : « mais déjà je comprend pas pourquoi quand je
reste en local, le fichier est envoyé au serveur ». Il avait raison :
en solo propriétaire, l'autosave envoyait le projet au serveur
(`saveProject`, workspace `workspace_state`), alors que rester en local
ne devrait rien envoyer. Règle exacte ensuite : « L'envoie est fait
uniquement au moment où je décide de creer une room ! Si je rejoins une
room, je garde mon enregistrement local et je récupère en affichage la
map de la room ! » Ajout dans le même lot : « n'hésite pas à afficher un
loader le temps du chargement de la map si elle est grosse ».

## Décision

- **Solo 100 % local** : le projet solo (scène, scripts, prefabs,
  Blueprint ID) est enregistré uniquement dans l'IndexedDB du
  navigateur (`client/src/localSoloProject.ts`), propriétaire comme
  invité. Aucune action serveur `saveProject` n'existe plus, ni dans
  l'espace hébergé ni dans le standalone ; le contrat client ne la
  connaît pas. Autosave débouncée et Ctrl+S écrivent en local, avec
  message Console explicite sur l'endroit de sauvegarde.
- **Seul envoi du projet local** : créer une room en choisissant de
  copier le projet solo — la copie devient le projet de la room
  (`createRoom`). Créer une room avec un nouveau projet n'envoie pas le
  solo. Rejoindre une room n'envoie pas le solo : l'enregistrement
  local est sauvegardé localement puis mis de côté intact, la map de la
  room est affichée/éditée (ses éditions sont synchronisées et
  sauvegardées côté room, sinon le multi serait cassé), et quitter la
  room restaure l'enregistrement local tel quel.
- **Serveur = rooms + relais + préférences relais** : signalisation,
  projet de chaque room, et pour le propriétaire uniquement
  couleur/relais/TURN (`loadServerConfig` / `savePreferences`). Le
  pseudo reste strictement local (ADR-0021), jamais renvoyé à un client.
- **Migration douce, une fois** : si aucun projet local n'existe dans ce
  navigateur, que la migration n'y a pas encore été vérifiée et que
  l'utilisateur est le propriétaire, l'ancien solo serveur est récupéré
  une fois (`loadLegacySoloProject`), écrit en IndexedDB, marqué migré,
  puis la copie serveur est purgée (`clearLegacySoloProject` ; retry à
  chaque ouverture tant que la purge n'est pas confirmée). Un invité ne
  reçoit jamais l'ancien solo ni les identifiants TURN. Si un projet
  local existe déjà, il fait foi et l'ancien solo n'est pas récupéré
  par-dessus. Aucun changement de schéma : les colonnes héritées de
  `workspace_state` ne servent plus qu'à cette migration, puis sont
  purgées.
- **Loader de chargement de map** : overlay plein écran dès qu'une
  opération dépasse 250 ms (pas de flash sur petite map) — chargement
  initial, lecture/extraction/analyse d'un zip, construction de la
  scène, sauvegarde locale, envoi/récupération room, restauration
  locale. Pourcentage uniquement quand les octets traités sont connus
  (lecture/extraction) ; sinon segment indéterminé + libellé de phase,
  jamais de faux pourcentage.

## Conséquences

- Le solo est par navigateur et par origine : il n'est pas synchronisé
  entre navigateurs. Pour transférer/partager : export zip/JSON, ou
  création d'une room en copiant le projet.
- Un invité garde désormais son solo dans son navigateur (avant :
  session seulement) ; un téléphone spectateur lit/affiche sans jamais
  écraser l'enregistrement local.
- Échec d'écriture locale (quota, navigateur) : projet gardé ouvert,
  copie de secours IndexedDB + bandeau Réessayer (ADR-0036), erreur
  française + détail brut, rien envoyé au serveur.
- Enregistrement local illisible : copie brute mise en quarantaine dans
  le store de secours avant tout remplacement, jamais d'écrasement
  silencieux.

## Alternatives rejetées

- `localStorage` seul : trop petit pour les gros projets (scripts,
  prefabs) — IndexedDB n'a pas cette limite pratique.
- Garder `saveProject` pour le propriétaire : contraire à la règle
  explicite de Nicolas.
- Ne pas purger l'ancien solo serveur : il resterait une copie serveur
  du projet local, exactement ce que la règle interdit.

## Tests

`client/test-local-solo-project.ts` (décision de migration, garde-fous
source aucun envoi solo, loader), `client/test-project-payload.ts`
(plafonds room, absence de `saveProject`), `server/test-standalone.mjs`
(action `saveProject` inconnue, ancien solo seedé en base intact
pendant les rooms, invité refusé, purge propriétaire, gros projet de
room exact).
