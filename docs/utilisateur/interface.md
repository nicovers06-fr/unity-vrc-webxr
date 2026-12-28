# L'interface façon Unity

L'éditeur reprend la disposition par défaut d'Unity. De haut en bas, de gauche à droite :

- **Barre de menus** : File, Edit, Assets, GameObject, Component, Window, Multi, IA, Help. **Multi > Copier le lien de la room** copie le lien d'invitation de la room active (code dans l'URL, `?room=MAP-XXXX-XXXX`, jamais de pseudo dedans).
- **Barre d'outils** : outils Main / Déplacer / Rotation / Échelle (Q / W / E / R), Undo, Redo, Save, Snap to Grid, puis **Play / Pause / Step** centrés comme dans Unity, et à droite **Entrer en VR**, le micro et **Builder pour VRChat**.
- **Hierarchy** à gauche, **Scene / Game** au centre, **Inspector** à droite. **Aucun onglet IA par défaut** : il ne se place en zone de droite que si l'agent est activé **et** le toggle **IA > Afficher le panneau IA** coché (voir [Agent IA](ia.md)).
- **Panneau du bas** : onglets Project, Console, VRChat SDK, Room & Vocal, Scripts.
- **Barre de statut** en bas : sélection courante, nombre de GameObjects, version de référence Unity / SDK, état multi, et le lien **Aide / raccourcis**.

**Sur téléphone** (largeur inférieure à 768 px, ou téléphone en paysage), l'éditeur passe en **mode spectateur** : uniquement la vue 3D plein écran, **aucun panneau** (pas de Hierarchy, Inspector, Project, Console ni menus d'édition). En **Édition**, tu ne peux pas modifier la map : tu vois en direct l'édition des autres créateurs de la room (leurs avatars et le vocal restent actifs), et aucune modification n'est envoyée depuis ton téléphone. En **Play**, tu peux interagir au tactile : touche un objet interactif pour déclencher sa fonction, glisse pour regarder, joystick pour marcher, bouton **Saut**. La barre du haut ne garde que la bascule **Édition / Play**, l'indicateur de room (ou **Rejoindre** pour entrer dans une room avec son code), le micro et l'icône **lien** (copier le lien d'invitation de la room) si tu es en room, et le bouton **Help (?)** qui ouvre l'aide minimale avec le lien vers cette documentation. La création de room se fait depuis une tablette ou un PC ; sur téléphone, tu rejoins une room existante ou tu regardes ton projet solo.

**Sur tablette** (768 px de large et plus) **et sur PC**, rien ne change : même interface complète et mêmes droits d'édition. Le menu **Window** permet d'afficher ou masquer chaque panneau, d'ouvrir directement le panneau VRChat SDK, Room & Vocal ou la Console, et d'**ouvrir le clone de VS Code** avec les scripts du projet (auto-hébergé ; voir [Scripts](scripts.md)).

## La boussole d'orientation (vue Scene)

En **haut à droite de la vue Scene**, comme dans Unity, la **boussole d'orientation** montre les axes de la map : **X en rouge, Y en vert, Z en bleu**, avec les extrémités négatives en petits cercles. Elle tourne en temps réel avec ta caméra : les axes de derrière sont atténués. Ce sont les vrais axes Unity de ta map : en vue de face, X est à droite et Z part devant ; en vue de dessus, Z est en haut et X à droite, comme dans Unity.

- **Clique un axe** (ou son extrémité négative) pour **aligner la vue** : face, dos, droite, gauche, dessus ou dessous. Le point que tu regardes et la distance ne bougent pas, seule l'orientation s'aligne ; l'axe actif est entouré de blanc.
- **Clique le cube au centre** pour basculer entre **Perspective** et **Orthographique** (le libellé sous la boussole indique le mode courant). En orthographique, les parallèles restent parallèles, pratique pour aligner des objets ; le cadrage au centre, le zoom (boutons +/−, touches +/−), le pan et le gizmo fonctionnent comme en perspective. Play et la VR restent toujours en perspective ; ton choix est retrouvé en revenant en édition.
- **Glisse la boussole** pour orbiter autour du point focal, sans molette ni clic milieu. Chaque axe et le centre sont aussi des boutons accessibles au clavier.

La boussole n'apparaît que sur **tablette et PC, en édition, dans l'onglet Scene** : pas sur téléphone (mode spectateur, vue 3D seule), ni en Play, ni dans l'onglet Game — comme dans Unity. C'est un état de vue local à ton navigateur, jamais synchronisé avec les autres créateurs d'une room.

## Fermer et rouvrir les panneaux (desktop/tablette)

Sur **tablette et PC**, chaque panneau a un **petit bouton détaché** à côté de lui : bouton **vertical** pour le panneau de gauche (Hierarchy) et celui de droite (Inspector), bouton **horizontal** pour le panneau du bas (Project / Console…). Clique dessus : le panneau se ferme avec une **animation de swipe** (il glisse vers son bord) et la vue 3D prend la place. Le même bouton **reste visible panneau fermé**, collé au bord de l'écran : clique-le pour rouvrir le panneau, qui revient **à sa taille précédente** avec l'animation inverse. Le menu **Window** (Hierarchy / Inspector / Project / Console) fait la même chose.

Comme les tailles et le docking, l'état ouvert/fermé est **strictement local** à ton navigateur : retrouvé au rechargement, jamais synchronisé avec les autres créateurs d'une room. **Window > Réinitialiser la disposition (locale)** rouvre les trois panneaux. Sur téléphone, il n'y a ni panneau ni bouton (vue 3D seule, spectateur).

## Zones redimensionnables (locales)

Comme dans Unity, les zones se redimensionnent en **glissant leur bord** à la souris ou au tactile : Hierarchy, Inspector, panneau du bas (Project / Console / VRChat SDK / Room & Vocal / Scripts), arbre de dossiers de Project et liste des scripts. Sur téléphone, il n'y a pas de panneau à redimensionner (vue 3D seule, spectateur en édition) ; sur tablette et PC, les bords se glissent au tactile comme à la souris. Les curseurs deviennent `col-resize` / `row-resize` sur les bords, et chaque zone a des tailles minimale et maximale : un panneau ne peut jamais être perdu, et la vue Scene garde toujours sa place.

- **Double-clic sur un bord** : réinitialise la taille de cette zone.
- **Window > Réinitialiser la disposition (locale)** : remet toutes les zones aux tailles Unity par défaut.
- **Clavier** : clique ou tabule jusqu'à un bord pour le focaliser, puis flèches pour ajuster (Maj = pas plus grand), PageUp/PageDown pour un grand pas, Origine pour la taille par défaut. Aucune molette n'est requise.

La disposition est **strictement locale** : tes tailles sont conservées dans ton navigateur uniquement et retrouvées au rechargement. Elles ne font partie ni de ton projet solo, ni du projet d'une room, et ne sont **jamais synchronisées** avec les autres créateurs : en multi, redimensionner tes panneaux ne change jamais l'écran des autres participants, et chacun garde sa propre disposition.

## Onglets déplaçables de zone en zone (docking)

Comme dans Unity, **tous les onglets affichés se déplacent en drag & drop** : Hierarchy, Scene, Game, Inspector, Project, Console, VRChat SDK, Room & Vocal, Scripts — et l'onglet **IA** quand il est affiché. Par défaut, il n'y a **aucun onglet IA** : le menu **IA** distingue activer/désactiver l'agent et le toggle **Afficher le panneau IA** (coché = onglet placé en zone de droite, décoché = onglet retiré) ; **Window > Réinitialiser la disposition (locale)** retire aussi l'onglet IA. Glisse un onglet (souris ou tactile, sans molette ni clic milieu) sur une autre zone — gauche, centre, droite ou bas — : un indicateur orange montre où il s'insérera, et tu peux aussi **réordonner** les onglets dans une même zone. Une zone dont tu retires tous les onglets se replie proprement ; pendant un glisser, elle réapparaît en bande « Déposer ici » pour pouvoir y redéposer un onglet.

- **Clavier** : focalise un onglet, puis **Alt+←/→** pour le réordonner dans sa zone, **Alt+↑/↓** pour le déplacer vers la zone précédente/suivante.
- **Scene et Game** partagent la même vue 3D : si tu les sépares dans deux zones, le canvas s'affiche dans le dernier des deux activé, l'autre propose un bouton pour y ramener la vue.
- **Window > Réinitialiser la disposition (locale)** remet tailles **et** onglets à la disposition Unity par défaut, sans onglet IA.
- Même règle que les tailles : le docking est **strictement local** à ton navigateur, retrouvé au rechargement, jamais synchronisé avec les autres créateurs d'une room.

## Contenus d'onglets responsive (mode vertical)

Chaque contenu d'onglet s'adapte à la **largeur réelle de sa zone** (pas seulement à celle de la fenêtre, puisque les zones se redimensionnent et les onglets se déplacent). Si le contenu horizontal ne tient plus, il **passe en mode vertical** (empilé) au lieu de déborder ou d'exiger un défilement horizontal :

- **Project** : l'arbre de dossiers passe au-dessus des assets, en pastilles qui se replient.
- **Scripts** : la liste des scripts passe au-dessus de l'éditeur.
- **VRChat SDK** : 3 colonnes (Builder / Validations / Budgets) → 2 → 1 colonne verticale.
- **Inspector** : Tag et Layer s'empilent, les libellés passent au-dessus de leurs champs, Position/Rotation/Scale replient leurs axes.
- **Room & Vocal** et **IA** : champs et boutons en pleine largeur, empilés.
- **Hierarchy / Console** : noms tronqués proprement, filtres de Console repliés sur plusieurs lignes.
- La barre d'onglets d'une zone se replie elle aussi sur plusieurs lignes quand elle est trop étroite.

Déplace par exemple Scripts ou Project dans la zone de droite (étroite) : le contenu passe en vertical tout seul, et redevient horizontal si tu le remets en bas ou élargis la zone.

## Les menus

### File

- **New Project…** : crée un nouveau projet (nom + modèle de départ, avec confirmation). Voir [Créer et gérer un projet](projet.md).
- **Open Project… (.zip VRChat/Unity)** : ouvre un projet VRChat/Unity en zip, **sans limite de poids** (lu par tranches, seuls les fichiers reconnus sont extraits, progression affichée sur les gros zips, zip64 accepté) — résumé + confirmation avant remplacement du projet courant (solo ou room), choix de scène si le zip en contient plusieurs. Notre export zip se rouvre en round-trip exact. Voir [Créer et gérer un projet](projet.md).
- **New Scene** : remplace la scène par le modèle Map VRChat par défaut (annulable par Undo).
- **Open Scene… (.unity / .json)** : importe une scène exportée d'ici (JSON) ou une scène Unity en YAML texte (Force Text).
- **Save** (Ctrl+S) : sauvegarde le projet côté serveur si tu es propriétaire.
- **Save As… (JSON de scène)** : télécharge la scène complète en JSON réimportable — ta copie de sécurité.
- **Build Settings… (VRChat)** et **Builder pour VRChat (.zip Unity)** : génèrent le zip d'export Unity. Voir [Exporter vers VRChat](export-vrchat.md).

### Edit

- **Undo / Redo** (Ctrl+Z / Ctrl+Y), **Duplicate** (Ctrl+D), **Delete** (Suppr).
- **Preferences… (relais / TURN)** : URL du relais WebSocket public et serveur TURN optionnel pour le multi. Voir [Multi-joueurs](multi-joueurs.md).

### Assets

- **Create** : même menu de création que GameObject.
- **Import New Asset… (.unity / .json)** : comme File > Open Scene.
- **Create Prefab from Selected** : transforme l'objet sélectionné en prefab personnel réutilisable (Assets/Prefabs).
- **Prefabs SDK VRChat (Packages)** : instancier un des 9 prefabs officiels du SDK Worlds (VRCWorld, VRCMirror, lecteurs vidéo AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync), ou ouvrir leur dossier dans Project.

### GameObject

Créer des objets : **Create Empty** (Ctrl+Shift+N), **3D Object** (Cube, Sphere, Capsule, Cylinder, Plane, Quad), **Light** (Directional, Point, Spot), **Camera**, et **VRChat (prêts à poser)** : les **42 objets** du catalogue en 7 groupes (Essentiels VRChat, Interaction, Téléportation & zones, Écrans & panneaux, Mobilier, Architecture, UI Canvas World Space — spawn, miroir, vidéo, bouton interactif, porte, pickup, téléporteurs, zones, écrans, canapé, lit, escalier, Canvas et ses éléments…). L'objet créé devient la sélection. Détail dans [Objets et composants VRChat](objets-composants.md).

### Component

Ajouter des composants à l'objet sélectionné : **Physics** (Box / Sphere / Capsule Collider, Rigidbody), **Mesh** (Mesh Renderer), **VRChat SDK Worlds** (20 composants : Scene Descriptor, Object Sync, Pickup, Station, Mirror, Video, Portal, Audio, Spatial Audio, Pedestal, UI Shape, Udon, Object Pool, Player Object, Enable Persistence, Url Input Field, Placement Zone, Billboard, Velocity Tracker, Camera Dolly), **Dynamics** (Phys Bone, Phys Bone Collider, Phys Bone Root, Contact Sender/Receiver, Constraint), **UI** (Canvas, Canvas Scaler, Graphic Raycaster, Button, Toggle, Slider, Input Field, Text, Image, Layout Group, Content Size Fitter, Scroll Rect, Dropdown, TextMesh Pro), **Unity** (Animator, Particle System). Le bouton **Add Component** de l'Inspector offre la même liste avec recherche.

### Window

Afficher / masquer Hierarchy, Inspector, Project / Console (même swipe que les petits boutons détachés des panneaux, état local) ; **Réinitialiser la disposition (locale)** (tailles des zones, docking des onglets et panneaux rouverts, dans ton navigateur uniquement) ; ouvrir VRChat SDK (Control Panel), Room & Vocal, Console ; **Entrer en VR (WebXR)**.

### Help

- **Documentation** : ouvre cette documentation (`/docs`) dans un nouvel onglet.
- **Raccourcis Unity**, **Outils WebMCP**, **Limites VRChat / multi** : la fenêtre d'aide intégrée.
- **Scripts TypeScript / Udon#** : ouvre l'onglet Scripts.

## Hierarchy

La liste des GameObjects de ta scène, en arbre : les enfants sont indentés sous leur parent.

- **Clic** : sélectionner (l'Inspector, le gizmo et la boîte cyan dans la Scene suivent).
- **Sélection depuis la Scene** : cliquer un objet dans la vue 3D le révèle ici aussi, comme dans Unity — ses parents se déplient automatiquement (même un enfant profond d'un modèle importé), la liste scrolle juste ce qu'il faut pour montrer sa ligne si elle était hors de la zone visible (aucun saut si elle y était déjà), et la ligne sélectionnée passe en bleu avec un bref éclair orange pour la repérer. Ça marche aussi pour une sélection faite par l'agent IA / WebMCP, et re-cliquer l'objet déjà sélectionné dans la Scene re-révèle sa ligne. Le clavier reste à la Scene : Q/W/E/R continuent de fonctionner juste après le clic.
- **Glisser-déposer** (souris sur la ligne, tactile par la poignée ⠿ à gauche) : dépose en **haut/bas d'une ligne** pour réordonner parmi les frères (trait orange d'insertion), **au milieu d'une ligne** pour déposer l'objet **sur** un autre (il devient son enfant), ou sur le **nom de la scène / la zone vide** pour le remettre à la **racine**. **Échap** annule pendant le glisser. La position de l'objet dans la vue 3D ne change jamais quand tu le reparents, comme dans Unity.
- **Clavier** (ligne sélectionnée au clavier) : **Alt+↑/↓** réordonner, **Alt+→** parenter sous l'objet au-dessus, **Alt+←** déparenter d'un niveau.
- **Double-clic** ou **F2** (menu contextuel) : renommer.
- **Clic droit** : menu contextuel complet — créer un enfant, Rename, Duplicate, Delete, **Grouper dans un Empty (groupe)**, **Monter/Descendre dans la Hierarchy**, **Set Parent** (reparenter, ou remettre à la racine), Activate / Deactivate.
- **Œil** à droite de chaque ligne : activer / désactiver l'objet (un objet inactif n'est ni rendu ni exporté comme actif).
- **Recherche** en haut du panneau : filtre par nom, en dépliant l'arbre.
- Bouton **+** en haut du panneau : menu de création, sous l'objet sélectionné si tu veux un enfant.

## Vue Scene et vue Game

- **Scene** : la vue d'édition 3D. Clique un objet pour le sélectionner, glisse le gizmo pour le transformer.
- **Game** : ce que voit le joueur. Hors Play, un bandeau t'invite à appuyer sur Play ; en Play, tu incarnes ton avatar au spawn du VRCWorld.

Gestes caméra de la vue Scene (détail complet dans [Raccourcis](raccourcis.md)) :

- **Alt + glisser gauche** : orbiter autour du point focal.
- **Zoom** : molette, pincement trackpad, **Alt + glisser droit**, boutons **+/−** en bas à droite de la vue (appui maintenu accepté), ou touches **+ / −**. Aucune molette n'est requise.
- **Pan** (déplacer la vue) : outil Main (**Q**) + glisser, ou clic milieu glissé si ta souris en a un.
- **Vol** : clic droit maintenu + **WASD/QE** (Q bas, E haut, Shift rapide), comme dans Unity.
- **F** : cadrer la sélection, ou toute la map si rien n'est sélectionné.
- **Tactile** : un doigt pour orbiter (tap = sélection), deux doigts pour pincer-zoomer et déplacer.

En multi, les joueurs présents s'affichent en pastilles en haut à gauche de la vue, avec leur couleur, l'état de leur micro et la connexion vocale P2P.

## Inspector

Quand un objet est sélectionné, l'Inspector affiche ses composants en sections dépliables, chacune avec son menu **⋮** (Reset, Remove Component…) :

- **En-tête** : case actif, nom, type d'objet, **Tag** et **Layer** (listes Unity / VRChat réelles), **Parent**.
- **Transform** : Position (mètres), Rotation (degrés, ordre XYZ), Scale. Menu ⋮ > Reset pour revenir à 0,0,0 / 0° / échelle 1.
- **Mesh Renderer** (objets mesh) : nom du matériau généré, couleur, **Roughness** et **Metalness** (0 à 1). Deux objets avec la même couleur et les mêmes roughness/metalness partagent le même matériau à l'export.
- **Collider** : type (Box / Sphere / Capsule / Aucun) et **Is Trigger**.
- **Rigidbody** : Mass (kg), Use Gravity, Is Kinematic.
- **Light** : couleur, Intensity, Range (Point/Spot), Spot Angle (Spot).
- **Camera** : Field of View (degrés).
- **Composants** présents sur l'objet, chacun avec ses réglages : par exemple VRC Scene Descriptor (Capacity, Respawn Y), VRC Pickup (Proximity, Orientation), VRC Object Pool (Pool Size), VRC Phys Bone (Pull, Spring, Gravity…), TextMesh Pro (Text, Font Size), Udon Behaviour (script attaché). Voir [Objets et composants VRChat](objets-composants.md).
- **Add Component** en bas : ajouter Physics, Mesh ou un composant VRChat SDK Worlds, comme le menu Component.

Les champs numériques acceptent la virgule décimale (`1,5`) et se valident avec Entrée ou en quittant le champ.

## Panneau du bas

- **Project** : tes assets — dossiers Assets, Scenes, Materials, Prefabs, Scripts — plus, comme dans Unity, **Packages > VRChat SDK - Worlds > Prefabs** : les 9 prefabs officiels du SDK, avec recherche, distincts de tes prefabs personnels. Double-clique un prefab (personnel ou SDK) pour l'instancier — ou bouton **Instancier** / glisser-déposer sur la Scene pour les prefabs SDK —, clique un matériau pour sélectionner un objet qui l'utilise, clique un script pour l'ouvrir. Le bouton Import .unity / .json y est aussi.
- **Console** : les messages de l'éditeur (log, warning, error), filtrables par type, avec bouton Clear. C'est là que les erreurs détaillées s'affichent, en français.
- **VRChat SDK** : le Control Panel façon SDK — plateforme cible PC / Quest, Build & Test, Build & Publish (guidé), Blueprint ID, validations VRChat et budgets de performance. Voir [Exporter vers VRChat](export-vrchat.md).
- **Room & Vocal** : créer une room (choix du projet de la room : copie du solo ou nouveau projet) / rejoindre une room (charge son projet, solo restauré à la sortie — 1 projet par room), code à partager, joueurs présents, micro, réglages relais / TURN. Le contexte courant (Projet · Solo / Room CODE) est affiché dans la barre de menus et la barre de statut.
- **Scripts** : créer, éditer (coloration syntaxique TypeScript et Udon#), attacher et compiler tes scripts, ou les ouvrir dans le clone de VS Code (Monaco) avec retour automatique des modifications. Voir [Scripts](scripts.md).

## Play, Pause, Step

- **Play** : snapshot de la scène, avatar incarné au spawn du VRCWorld, physique simple active (les Rigidbody avec gravité tombent au sol), **scripts simulés** : vise un objet interactif pour voir son texte d'interaction, **clique dessus** (gâchette en VR) pour déclencher sa fonction — méthode (clic/proximité/touche/regard), fonction appelée, texte, distance et touche se règlent par objet dans l'Inspector, section Udon Behaviour. WASD/ZQSD + glisser pour regarder, Espace sauter, Shift courir.
- **Pause** : fige la physique et le temps de jeu, sans quitter Play.
- **Step** : avance d'une frame de physique (1/60 s). Hors Play, Step démarre Play.
- **Stop** (recliquer Play) : la scène est restaurée à l'état d'avant Play, exactement comme dans Unity. Tes expériences en Play ne cassent jamais ta map.

## Snap to Grid

Le bouton aimant de la barre d'outils active l'accrochage à la grille pour le gizmo : incrément de déplacement au choix (0,1 / 0,25 / 0,5 / 1 m), rotation par pas de 15°, échelle par pas de 0,1.
