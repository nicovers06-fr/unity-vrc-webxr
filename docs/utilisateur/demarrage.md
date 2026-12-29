# Démarrage

## Ouvrir l'éditeur

Ouvre l'éditeur dans ton navigateur : en production, c'est [unity-multi-vrc.nicovers06.fr](https://unity-multi-vrc.nicovers06.fr/). Aucune installation, aucun compte à créer pour éditer.

Au premier affichage, un écran d'accueil te demande :

1. **Ton pseudo** — 24 caractères maximum. Il est mémorisé uniquement dans le stockage local de ton navigateur, pour être pré-rempli à ta prochaine connexion depuis le même navigateur : il n'est jamais enregistré côté serveur comme préférence, donc la personne suivante ne retrouvera jamais ton pseudo. Dans une room, il est seulement envoyé au serveur pour reconnaître ton créateur synchronisé pendant la session : aucun autre client ne le reçoit (les autres créateurs s'affichent sous une étiquette générique « Créateur » et leur couleur).
2. **La couleur de ton avatar** — choisis une des 8 couleurs proposées.

Ensuite, trois choix :

- **Créer une room (code généré)** : tu démarres une session multi-joueurs ; tu choisis si le projet de la room est une **copie de ton projet solo** ou un **nouveau projet**, et l'éditeur génère un code du type `MAP-XXXX-XXXX` à partager à tes invités. **1 projet par room** : ton solo n'est jamais synchronisé ni écrasé, il sera restauré tel quel quand tu quitteras la room.
- **Rejoindre** : saisis le code qu'on t'a donné — ou ouvre le **lien d'invitation** reçu (`?room=MAP-XXXX-XXXX`), qui pré-remplit le code et ton pseudo s'il est mémorisé dans ton navigateur — puis clique sur **Rejoindre**. Le projet propre à cette room se charge ; ton projet solo est mis de côté intact.
- **Éditer en solo (sans room)** : tu entres directement dans l'éditeur, sans room. La **croix en haut à droite** de la popup (ou la touche **Échap**) fait exactement la même chose. Tu pourras créer ou rejoindre une room plus tard depuis l'onglet **Room & Vocal** en bas de l'écran, ou rouvrir cette popup sans recharger via **Window > Popup de démarrage** (ou le bouton **Popup de démarrage** de l'onglet Room & Vocal).

Si ta fenêtre est trop basse pour afficher toute la popup d'un coup, elle reste dans l'écran avec une petite marge en haut et en bas (environ 10 px) et son contenu défile à l'intérieur : fais défiler pour atteindre les boutons du bas, la croix en haut à droite reste toujours visible.

> Le bouton de création de room reste désactivé tant que le pseudo est vide. C'est normal : choisis un pseudo d'abord.

## Ta première map en 2 minutes

Si tu débutes, pars du modèle **Map VRChat** (c'est la scène par défaut) : un **VRCWorld** (le prefab SDK qui porte le VRC Scene Descriptor et définit le spawn — pas de Spawn Point séparé), un sol gris carrelé en damier **Udon / TypeScript** (logos en alternance, comme le sol de la scène par défaut VRChat), une lumière, une caméra, un cube et un miroir. Le nouveau sol concerne les **nouveaux projets** et les objets **Floor** du catalogue (même skin) : ton projet solo et tes rooms existantes gardent leur sol actuel, sauf les Floor restés à l'ancien aspect par défaut qui prennent le skin à l'ouverture ; tu peux appliquer ou retirer la texture sur n'importe quel objet via **Inspector > Mesh Renderer > Texture**. Elle est déjà valide pour VRChat.

1. Clique sur le **Cube** dans la Hierarchy (à gauche) ou directement dans la vue 3D : il se sélectionne et l'Inspector (à droite) affiche ses composants.
2. Appuie sur **W** (Move Tool) et glisse les flèches du gizmo pour le déplacer. **E** pour tourner, **R** pour redimensionner, **Q** pour l'outil Main (déplacer la vue).
3. Menu **GameObject > 3D Object > Sphere** : une sphère apparaît, sélectionnée, prête à placer.
4. Appuie sur **F** pour cadrer la caméra sur l'objet sélectionné (ou sur toute la map si rien n'est sélectionné).
5. Clique sur le bouton **Play** (au centre de la barre d'outils) : tu incarnes ton avatar au spawn du VRCWorld. **WASD/ZQSD** pour marcher, glisser la souris pour regarder, **Espace** pour sauter, **Shift** pour courir. Reclique sur Play (devenu Stop) pour revenir à l'édition : la scène est restaurée comme avant Play, comme dans Unity.
6. **Ctrl+S** pour sauvegarder ton projet (voir [Créer et gérer un projet](projet.md) pour savoir où il est sauvegardé selon ton mode d'accès).

## Solo ou multi ?

- **Solo** : ton projet personnel, jamais synchronisé avec qui que ce soit ; la sauvegarde dépend de ton mode d'accès (propriétaire ou invité, voir ci-dessous).
- **Multi** : jusqu'à 8 joueurs dans la même room, projet de la room synchronisé en quasi temps réel entre participants et vocal P2P. Chaque room a son projet, distinct de ton solo et des autres rooms. Le détail est dans [Multi-joueurs : rooms et vocal](multi-joueurs.md).

Tu peux passer de l'un à l'autre à tout moment depuis l'onglet **Room & Vocal** (panneau du bas) ou le menu **Window > Room & Vocal**.

## Propriétaire ou invité : où vit ton projet ?

L'éditeur distingue deux situations, et c'est important pour ne pas perdre ton travail :

- **Ton projet solo** (scène, prefabs, Blueprint ID) est enregistré **uniquement dans ce navigateur** (IndexedDB), que tu sois propriétaire ou invité : en solo, rien n'est envoyé au serveur. Tu le retrouves à la prochaine ouverture dans ce même navigateur. Le seul envoi de ton projet local a lieu si tu crées une room en choisissant de le copier ; rejoindre une room le met de côté intact et affiche la map de la room. **Ctrl+S** sauvegarde explicitement le projet du contexte courant (localement en solo, côté serveur en room), et la plupart des modifications sont aussi persistées automatiquement, dans ce contexte uniquement. Seules les préférences relais/TURN/couleur du propriétaire vivent côté serveur.
- **Invité** (lien public partagé, ou visiteur distant d'une instance auto-hébergée) : ton projet solo est lui aussi enregistré localement dans ton navigateur. Pour le transférer dans un autre navigateur, exporte-le : **File > Save As… (JSON de scène)** ou **Builder pour VRChat** (zip Unity). En multi, le projet de la room est conservé côté serveur (arrivants tardifs, retour dans la room), sans jamais toucher ton enregistrement local.

Dans les deux cas, l'export JSON et le zip VRChat sont toujours disponibles : c'est ta copie de sécurité universelle.

## Et ensuite ?

- Découvre [l'interface façon Unity](interface.md) en détail.
- Crée ton propre projet avec **File > New Project…** : voir [Créer et gérer un projet](projet.md).
- Un souci dès le départ ? La page [Dépannage](depannage.md) liste les erreurs réelles rencontrées et leurs solutions.
