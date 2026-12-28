# Multi-joueurs : rooms et vocal

Éditez la même map à plusieurs, en temps réel, avec avatars et voix. Le multi repose sur des **rooms protégées par code** et un **mesh P2P WebRTC** : chaque joueur est connecté directement à tous les autres, pour les données comme pour le vocal. **8 joueurs maximum** par room.

## 1 projet par room, et le solo à part

C'est le fonctionnement confirmé de l'éditeur :

- **Ton projet solo** (celui que tu édites sans room) n'est **jamais synchronisé** : il n'est envoyé à personne, aucune room ne peut l'écraser, et tes éditions solo sont invisibles des autres. Il est enregistré uniquement dans l'IndexedDB de ce navigateur. Le seul envoi a lieu au moment où tu décides de créer une room en le copiant ; si tu rejoins une room, ton enregistrement local reste intact de côté, tu vois et édites la map de la room, et tu retrouves ton local tel quel en quittant.
- **Chaque room a SON projet** (projet remote) : scène, scripts, Blueprint ID et prefabs propres à cette room, sauvegardés côté serveur dans la room. Deux rooms = deux projets indépendants : modifier l'une ne touche ni l'autre ni ton solo.
- **Entrer dans une room** met ton projet solo de côté, intact. **Quitter la room** sauvegarde le projet de la room puis **restaure ton solo tel quel**. Revenir dans la room avec son code retrouve son projet.
- Le contexte courant est affiché en permanence (barre de menus et barre de statut) : **Projet : nom · Solo** ou **Projet : nom · Room MAP-XXXX-XXXX**.

## Créer une room

1. Choisis ton **pseudo** et ta couleur (écran d'accueil, ou onglet **Room & Vocal**).
2. Choisis explicitement le **projet de la room** : **copier ton projet solo** (copie ponctuelle au moment de la création, ensuite les deux sont indépendants et ton solo n'est jamais synchronisé) ou **nouveau projet** pour cette room (nom à saisir, modèle Map VRChat).
3. Clique sur **Créer une room** : un code du type `MAP-XXXX-XXXX` est généré.
4. Partage ce code à tes invités (bouton **Copier** dans l'onglet Room & Vocal), ou mieux : envoie-leur le **lien d'invitation** (voir ci-dessous). Le code est le seul « mot de passe » de la room : ne le publie pas si tu veux rester entre vous.

## Partager la room par lien

Menu **Multi > Copier le lien de la room** (aussi bouton **Copier le lien** dans l'onglet Room & Vocal, et icône lien dans la barre téléphone) : le lien est copié dans ton presse-papiers, avec la confirmation « Lien copié ». Si le navigateur refuse la copie automatique, le lien s'affiche dans un champ à copier manuellement.

Le lien contient le code dans l'URL, par exemple `https://unity-multi-vrc.nicovers06.fr/?room=MAP-XXXX-XXXX`. **Aucun pseudo n'est jamais dans le lien.**

Quand un invité ouvre le lien :

1. La popup de jonction s'ouvre avec le **code pré-rempli** depuis l'URL.
2. Son **pseudo est pré-rempli s'il est mémorisé dans son navigateur** (stockage local de son navigateur uniquement — jamais le tien) ; sinon il le saisit.
3. Il clique sur **Rejoindre** : la jonction se fait à ce moment-là, jamais automatiquement à l'ouverture du lien. Sur téléphone, il rejoint en **spectateur** (vue 3D seule, aucune édition envoyée).

Hors room, **Multi > Copier le lien de la room** est grisé : crée d'abord une room (**Multi > Créer une room…**). Tant que tu es dans la room sur le site auto-hébergé, l'adresse affichée par ton navigateur contient aussi `?room=CODE` : elle est partageable telle quelle, et le paramètre disparaît quand tu quittes la room.

## Rejoindre une room

1. Choisis ton pseudo et ta couleur (pseudo pré-rempli s'il est mémorisé dans ton navigateur).
2. Saisis le code reçu (`MAP-XXXX-XXXX`, majuscules automatiques) — ou ouvre directement le **lien d'invitation** reçu, qui pré-remplit le code — puis clique sur **Rejoindre**.
3. Le **projet de cette room** se charge. Ton projet solo est mis de côté intact — pas besoin de l'exporter avant : il sera restauré tel quel quand tu quitteras la room.

Erreurs possibles, affichées en clair : pseudo manquant, code manquant, **room introuvable** (vérifie le code), **room pleine** (8 joueurs déjà présents).

## Sur téléphone : spectateur de la room

Sur **téléphone** (largeur inférieure à 768 px, ou téléphone en paysage), tu peux **rejoindre** une room avec son code, mais tu es **spectateur en édition** : vue 3D plein écran seule, aucun panneau, aucune modification possible ni envoyée à la room — tu vois en direct l'édition des autres créateurs, leurs avatars et le vocal. En **Play**, l'interaction tactile reste possible (toucher un objet interactif, joystick, glisser pour regarder). La **création** de room se fait depuis une tablette ou un PC ; sur **tablette** (768 px et plus) et sur PC, tu as exactement la même interface et les mêmes droits d'édition. Le bouton **Help (?)** du téléphone ouvre l'aide minimale avec le lien vers cette documentation.

## Ce qui est synchronisé

- **Le projet de la room, en quasi temps réel** : chaque modification (créer, déplacer, renommer, scripts, Blueprint ID, prefabs…) est diffusée aux autres participants en **changements incrémentaux** (seuls les objets modifiés voyagent, environ 20 envois par seconde pendant un drag) via le DataChannel P2P : les autres voient le mouvement en continu, sans rechargement de scène. Le projet complet de la room est aussi enregistré côté serveur (snapshot débouncé) pour les arrivants tardifs, la resynchronisation et la persistance. Dernier arrivé, dernière version : si deux joueurs modifient le même objet en même temps, la version la plus récente gagne — coordonnez-vous au vocal !
- **Les avatars** : boule à 2 yeux à la couleur de chaque créateur, étiquette générique « Créateur » (aucun client ne reçoit le pseudo d'un autre), position et orientation suivies en continu (en bureau, ta présence suit ta caméra ; en VR, ta vraie tête).
- **Le vocal** : voir ci-dessous.
- **Pas synchronisés** : ton projet solo (jamais), ta sélection, ton outil actif, ton historique Undo, tes préférences. Les prefabs, eux, appartiennent au projet courant : ceux de la room sont partagés avec la room, ceux du solo restent au solo.

## Le vocal P2P

1. Rejoins une room (le micro n'existe qu'en room).
2. Clique sur **Activer le micro** (onglet Room & Vocal ou icône micro de la barre d'outils) et accepte la permission du navigateur.
3. Tu entends les joueurs dont la connexion vocale P2P est établie (pastille « vocal P2P » à côté de leur étiquette) ; l'icône micro indique qui a le micro actif.
4. Reclique pour couper ton micro. Le son va **de navigateur à navigateur** : aucun serveur ne transporte ni n'enregistre ta voix. Écho et bruit de fond sont réduits par le navigateur.

Si le micro est refusé, un message t'explique que le vocal sortant est désactivé mais que tu peux toujours entendre les autres. Vérifie la permission micro du navigateur pour ce site, puis réessaie.

## Quitter la room

Bouton **Quitter la room (restaurer mon projet solo)** dans l'onglet Room & Vocal : le projet de la room est sauvegardé côté serveur, puis ton projet solo est restauré tel qu'il était avant d'entrer. Rejoins la room avec son code pour retrouver son projet.

**File > New Project…** dans une room ne remplace que le projet de cette room (après confirmation, diffusé aux autres joueurs) : ton solo n'est pas touché. En solo, il ne remplace que ton projet solo.

## Signalisation : intégrée ou relais WebSocket

Pour que les navigateurs se trouvent, il faut une **signalisation** (échange des offres/réponses WebRTC). Deux modes, affichés dans l'onglet Room & Vocal et la barre de statut :

- **Signalisation intégrée** (défaut dans l'espace hébergé) : boîte aux lettres par room sur le serveur de l'espace. Rien à configurer.
- **Relais WebSocket** : sur une instance auto-hébergée, le relais du même serveur (`/relay`, même port) est utilisé automatiquement. Tu peux aussi renseigner l'URL `wss://…` de ton propre relais public dans **Edit > Preferences…** ; le code de room part alors dans le premier message, jamais dans l'URL. Si le relais est injoignable, la signalisation intégrée prend le relais et un avertissement s'affiche dans la Console.

Dans tous les cas, la signalisation ne transporte ni la voix ni les éditions : dès la connexion P2P établie, les changements incrémentaux passent en direct entre navigateurs. Le snapshot du projet de la room, lui, transite par le serveur de la room pour les arrivants tardifs et la persistance.

## NAT strict et serveur TURN

Par défaut, un serveur **STUN public** aide les navigateurs à se joindre. Certains réseaux (NAT strict, pare-feu d'entreprise, certains opérateurs mobiles) bloquent quand même le P2P direct : la présence et la scène restent synchronisées via le serveur, mais le vocal peut échouer — un message Console te le signale (« Connexion P2P échouée (NAT strict ?) »).

La solution est un **serveur TURN**, à renseigner dans **Edit > Preferences…** : URL (`turn:turn.exemple.fr:3478`), utilisateur et mot de passe. Tes identifiants TURN sont sauvegardés avec tes préférences si tu es propriétaire, ne sont jamais montrés aux invités, et ne transitent jamais par les outils WebMCP. Les réglages s'appliquent à la prochaine connexion à une room.

## Bonnes pratiques

- Un code = une session de travail. Crée une nouvelle room pour repartir proprement.
- Exporte un JSON de sauvegarde avant une grosse session à plusieurs.
- À 8 joueurs, chaque navigateur maintient 7 connexions : sur une connexion faible, réduisez le nombre de participants ou coupez les micros inutiles.
- Le pseudo fait 24 caractères maximum. Il est mémorisé uniquement dans le stockage local de ton navigateur (pré-rempli à ta prochaine connexion depuis le même navigateur) et envoyé au serveur seulement pour reconnaître ton créateur synchronisé pendant la session : aucun autre client ne le reçoit, et la prochaine personne qui rejoint ne retrouvera jamais ton pseudo.
