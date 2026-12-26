# Multi-joueurs : rooms et vocal

Éditez la même map à plusieurs, en temps réel, avec avatars et voix. Le multi repose sur des **rooms protégées par code** et un **mesh P2P WebRTC** : chaque joueur est connecté directement à tous les autres, pour les données comme pour le vocal. **8 joueurs maximum** par room.

## Créer une room

1. Choisis ton **pseudo** et ta couleur (écran d'accueil, ou onglet **Room & Vocal**).
2. Clique sur **Créer une room** : ta scène actuelle devient la scène de la room, et un code du type `MAP-XXXX-XXXX` est généré.
3. Partage ce code à tes invités (bouton **Copier** dans l'onglet Room & Vocal). Le code est le seul « mot de passe » de la room : ne le publie pas si tu veux rester entre vous.

## Rejoindre une room

1. Choisis ton pseudo et ta couleur.
2. Saisis le code reçu (`MAP-XXXX-XXXX`, majuscules automatiques) et clique sur **Rejoindre**.
3. La scène de la room se charge et remplace ta scène locale. Pense à exporter ton travail solo en JSON avant, si tu veux le garder.

Erreurs possibles, affichées en clair : pseudo manquant, code manquant, **room introuvable** (vérifie le code), **room pleine** (8 joueurs déjà présents).

## Ce qui est synchronisé

- **La scène** : chaque modification (créer, déplacer, renommer, scripts, import…) est diffusée aux autres joueurs et enregistrée comme snapshot côté serveur, pour les arrivants tardifs et la resynchronisation. Dernier arrivé, dernière version : si deux joueurs modifient en même temps, la version la plus récente gagne — coordonnez-vous au vocal !
- **Les avatars** : boule à 2 yeux à ta couleur, pseudo en nametag, position et orientation suivies en continu (en bureau, ta présence suit ta caméra ; en VR, ta vraie tête).
- **Le vocal** : voir ci-dessous.
- **Pas synchronisés** : ta sélection, ton outil actif, ton historique Undo, tes prefabs personnels, tes préférences.

## Le vocal P2P

1. Rejoins une room (le micro n'existe qu'en room).
2. Clique sur **Activer le micro** (onglet Room & Vocal ou icône micro de la barre d'outils) et accepte la permission du navigateur.
3. Tu entends les joueurs dont la connexion vocale P2P est établie (pastille « vocal P2P » à côté de leur pseudo) ; l'icône micro indique qui a le micro actif.
4. Reclique pour couper ton micro. Le son va **de navigateur à navigateur** : aucun serveur ne transporte ni n'enregistre ta voix. Écho et bruit de fond sont réduits par le navigateur.

Si le micro est refusé, un message t'explique que le vocal sortant est désactivé mais que tu peux toujours entendre les autres. Vérifie la permission micro du navigateur pour ce site, puis réessaie.

## Quitter la room

Bouton **Quitter la room** dans l'onglet Room & Vocal : tu repasses en édition solo, ta scène locale est conservée telle quelle. Créer un nouveau projet quitte aussi la room automatiquement, avant de remplacer la scène.

## Signalisation : intégrée ou relais WebSocket

Pour que les navigateurs se trouvent, il faut une **signalisation** (échange des offres/réponses WebRTC). Deux modes, affichés dans l'onglet Room & Vocal et la barre de statut :

- **Signalisation intégrée** (défaut dans l'espace hébergé) : boîte aux lettres par room sur le serveur de l'espace. Rien à configurer.
- **Relais WebSocket** : sur une instance auto-hébergée, le relais du même serveur (`/relay`, même port) est utilisé automatiquement. Tu peux aussi renseigner l'URL `wss://…` de ton propre relais public dans **Edit > Preferences…** ; le code de room part alors dans le premier message, jamais dans l'URL. Si le relais est injoignable, la signalisation intégrée prend le relais et un avertissement s'affiche dans la Console.

Dans tous les cas, la signalisation ne transporte ni la voix ni les éditions : dès la connexion P2P établie, tout passe en direct entre navigateurs. Le snapshot de scène, lui, transite par le serveur de la room pour les arrivants tardifs.

## NAT strict et serveur TURN

Par défaut, un serveur **STUN public** aide les navigateurs à se joindre. Certains réseaux (NAT strict, pare-feu d'entreprise, certains opérateurs mobiles) bloquent quand même le P2P direct : la présence et la scène restent synchronisées via le serveur, mais le vocal peut échouer — un message Console te le signale (« Connexion P2P échouée (NAT strict ?) »).

La solution est un **serveur TURN**, à renseigner dans **Edit > Preferences…** : URL (`turn:turn.exemple.fr:3478`), utilisateur et mot de passe. Tes identifiants TURN sont sauvegardés avec tes préférences si tu es propriétaire, ne sont jamais montrés aux invités, et ne transitent jamais par les outils WebMCP. Les réglages s'appliquent à la prochaine connexion à une room.

## Bonnes pratiques

- Un code = une session de travail. Crée une nouvelle room pour repartir proprement.
- Exporte un JSON de sauvegarde avant une grosse session à plusieurs.
- À 8 joueurs, chaque navigateur maintient 7 connexions : sur une connexion faible, réduisez le nombre de participants ou coupez les micros inutiles.
- Le pseudo fait 24 caractères maximum ; choisissez des pseudos distincts pour vous reconnaître dans la Hierarchy des présences.
