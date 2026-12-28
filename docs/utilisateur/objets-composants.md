# Objets et composants VRChat

## Créer des objets

Menu **GameObject** (ou Assets > Create, ou clic droit dans la Hierarchy pour créer un enfant de l'objet visé) :

| Catégorie | Objets |
| --- | --- |
| — | Create Empty (Ctrl+Shift+N) : un GameObject vide, parfait comme parent de groupe |
| 3D Object | Cube, Sphere, Capsule, Cylinder, Plane, Quad |
| Light | Directional Light, Point Light, Spot Light |
| — | Camera (tag MainCamera) |
| VRChat (prêts à poser) | 42 objets en 7 groupes : Essentiels VRChat, Interaction, Téléportation & zones, Écrans & panneaux, Mobilier, Architecture, UI (Canvas World Space) (détail plus bas) |

Les noms sont uniques automatiquement (`Cube`, `Cube (2)`…). Chaque objet naît avec des réglages sensés : les primitives mesh ont un Box Collider, le miroir est sur le layer MirrorReflection avec un matériau très lisse et métallique, le **VRCWorld** porte déjà le VRC Scene Descriptor et définit le spawn, etc.

## Réglages de base (Inspector)

- **Nom, actif, Tag, Layer, Parent** en en-tête. Les tags proposés : Untagged, Respawn, Finish, EditorOnly, MainCamera, Player, GameController. Les layers incluent ceux de VRChat : Default, Player, PlayerLocal, Environment, Pickup, MirrorReflection, Walkthrough…
- **Transform** : Position en mètres, Rotation en degrés (ordre XYZ, comme l'Inspector Unity), Scale. Au gizmo : W déplacer, E tourner, R redimensionner, avec Snap to Grid si activé.
- **Mesh Renderer** : **shader** Unity/VRChat (catalogue groupé : Standard, Unlit, VRChat/Mobile Quest, Skybox, Particules, UI/Sprites, custom ShaderLab — voir [Matériaux et shaders](shaders.md)), couleur, et les propriétés du shader (opacité, Roughness, Metalness, émission, cutoff, tiling). Le nom du matériau exporté en découle : même réglage = même matériau partagé, donc moins de draw calls.
- **Collider** : Box, Sphere, Capsule ou Aucun ; **Is Trigger** pour traverser en détectant (zones d'événements Udon). Sans collider, les joueurs passent au travers : les validations VRChat te le signalent (sauf miroir et écran vidéo, volontairement sans).
- **Rigidbody** : Mass, Use Gravity, Is Kinematic. En Play, un Rigidbody avec gravité tombe jusqu'au sol (physique simplifiée de l'éditeur ; la vraie physique est celle d'Unity / VRChat).
- **Light** : couleur, Intensity, Range, Spot Angle. Attention aux budgets : les lumières Point/Spot temps réel coûtent cher, surtout sur Quest (voir [Exporter vers VRChat](export-vrchat.md)).
- **Camera** : Field of View en degrés.

## Les objets VRChat prêts à poser (42)

Menu **GameObject > VRChat (prêts à poser)**, en 7 groupes. Chaque objet naît avec une géométrie reconnaissable dans la vue Scene, un collider adapté et ses composants déjà préconfigurés (réglables dans l'Inspector, retirables comme les autres).

### Essentiels VRChat

- **VRCWorld (spawn + VRC Scene Descriptor)** : le prefab SDK qui définit le monde — sur VRChat, le spawn c'est le VRCWorld (son Transform, ou son enfant Spawn Point), pas un objet séparé. **Obligatoire** pour builder, un seul par scène, à la racine. Réglages : **Capacity** (défaut 16) et **Respawn Y** (défaut −10). Aussi instanciable depuis Project > Packages > VRChat SDK - Worlds > Prefabs.
- **Mirror** : miroir VRChat (VRC Mirror Reflection), layer MirrorReflection automatique.
- **Video Player / ProTV** : écran vidéo ; placeholder à l'export, ProTV (ou le VRC Video Player du SDK) se branche dans Unity.
- **Portal Marker** : portail vers un autre monde ; World ID dans Unity.
- **Avatar Pedestal** : piédestal d'avatar ; Avatar ID (blueprint) dans Unity.
- **Chair (VRC Station)** : chaise où les joueurs peuvent s'asseoir.

### Interaction

- **Interact Button** : bouton jaune + Udon Behaviour — attache-lui un script (onglet Scripts) pour son action.
- **Door** : porte + Animator + Udon Behaviour (ouverture à scripter/animer).
- **Pickup Prop** : objet ramassable complet (VRC Pickup + Object Sync + Rigidbody + layer Pickup).
- **Object Pool Spawner** : VRC Object Pool (Pool Size réglable) + Udon Behaviour pour spawner/rendre les instances.
- **Moving Platform** : plateforme + Object Sync + Animator + Rigidbody kinematic + Udon Behaviour.
- **Launch Pad** : pad trigger + Udon Behaviour (trampoline : le script applique la vélocité).

### Téléportation & zones

- **Teleport Pad** : pad trigger + Udon Behaviour ; pose aussi une **Teleport Destination** (la validation te prévient si elle manque) et branche le script qui déplace le joueur.
- **Teleport Destination** : point d'arrivée (tag Respawn).
- **Respawn Zone** : zone trigger translucide + Udon Behaviour (respawn quand on y tombe/entre).
- **Audio Zone** : sphère trigger + Audio Source + Spatial Audio Source (ambiance localisée).
- **Placement Zone** : boîte translucide VRC Placement Zone — sa taille est le Scale de l'objet ; règle Portals / Stickers / Sharing Pedestals / Attached Items (Unaffected, Block Here, Only Allow Here).

### Écrans & panneaux

- **Big Video Screen** : écran vidéo grand format 16:9 (6 m), Video Player / ProTV.
- **Text Panel** : panneau Canvas + TextMesh Pro + VRC UI Shape ; le texte se règle dans l'Inspector (section TextMesh Pro) et s'affiche dans la vue Scene.
- **Billboard Sign** : enseigne Canvas + TextMesh Pro + VRC Billboard (elle fait toujours face au joueur ; Facing / Allow Tilt / Smoothing réglables).
- **Image Frame** : cadre + Udon Behaviour — le téléchargement d'image se fait en Udon (`VRCImageDownloader` est une classe d'API Udon, pas un composant : voir « Écartés » plus bas).
- **URL Input Panel** : Canvas + VRC UI Shape + VRC Url Input Field + Udon Behaviour (le joueur saisit une URL, Udon la lit en `VRCUrl`).

### Mobilier

- **Sofa (VRC Station)** et **Bed (VRC Station)** : canapé et lit où s'asseoir/s'allonger (stations), géométrie composite dans la vue Scene.
- **Table** : plateau + 4 pieds.
- **Decorative Light** : lumière ponctuelle chaude décorative (compte dans le budget lumières temps réel).

### Architecture

- **Wall**, **Floor**, **Ceiling**, **Stairs** (5 marches), **Ramp**, **Barrier** : construction rapide de pièces et parcours. **Floor** naît avec le skin du sol par défaut (gris carrelé en damier Udon / TypeScript, réglable ou retirable dans **Inspector > Mesh Renderer > Texture**) ; un Floor déjà posé resté à l'ancien aspect par défaut prend ce skin à l'ouverture du projet, un matériau personnalisé n'est jamais écrasé. À l'export, ces objets composites deviennent une primitive Unity simple à leurs dimensions : remplace le mesh par ton modèle dans Unity si tu veux le détail.

### UI (Canvas World Space)

Les éléments UI naissent **sous un Canvas World Space** (Canvas + Canvas Scaler + Graphic Raycaster + **VRC UI Shape** pour le laser VRChat), comme Unity crée Canvas > Button/Toggle/… Si tu crées un élément en enfant d'un Canvas existant (clic droit dans la Hierarchy), il s'y rattache directement sans second Canvas. Le libellé de chaque élément s'affiche dans la vue Scene.

- **Canvas (World Space)** : le panneau de base, prêt pour le laser.
- **UI Panel (Menu)** : panneau complet — Canvas + fond Image + Layout Group, avec un **Titre** (Text) et un **Bouton** enfants.
- **Button (UI)** : texte, interactable, couleur normale réglables ; l'action se branche sur un UdonBehaviour dans Unity.
- **Toggle (UI)** : libellé, état initial (Is On), interactable.
- **Slider (UI)** : Min/Max/Value, Whole Numbers, interactable (volume, difficulté…).
- **Input Field (UI)** : placeholder, texte initial, limite de caractères. Pour saisir une **URL VRChat**, utilise plutôt le panneau URL (VRC Url Input Field).
- **Text (UI)** : texte, taille, alignement, couleur.
- **Image (UI)** : couleur/teinte, Preserve Aspect, Raycast Target ; le sprite se branche dans Unity.
- **Scroll View (UI)** : zone défilante (Scroll Rect + fond Image) ; Content/Scrollbar dans Unity.
- **Dropdown (UI)** : options séparées par des virgules, index sélectionné, interactable.

Validations UI : un Canvas sans VRC UI Shape est signalé (non cliquable au laser), un élément interactif hors Canvas aussi, ainsi que textes vides, Slider Min ≥ Max ou Value hors bornes, Dropdown sans option ou index hors liste.

## Les prefabs officiels du SDK VRChat Worlds (9)

Panneau **Project > Packages > VRChat SDK - Worlds > Prefabs** (visible aussi depuis **Assets**, avec **recherche** : « miroir », « chaise », « portail »…), ou menu **Assets > Prefabs SDK VRChat (Packages)**. Ce sont les prefabs d'exemple livrés dans le package `com.vrchat.worlds` (`Samples/UdonExampleScene/Prefabs`), tels que listés par la documentation officielle « SDK Prefabs » — **distincts de tes prefabs personnels** (Assets/Prefabs) : ils ne se suppriment pas, ne se sauvegardent pas avec ton projet, et sont toujours là.

| Prefab SDK | Fichier | À quoi il sert |
| --- | --- | --- |
| **VRCWorld** | `VRCWorld.prefab` | Définit le monde : VRC Scene Descriptor (spawn, capacité, respawn) + réglages du monde. Un seul par scène, à la racine. |
| **VRCMirror** | `VRCMirror.prefab` | Le miroir VRChat classique, prêt à poser. |
| **VRCVideoSync (AVPro)** | `UdonSyncPlayer (AVPro).prefab` | Lecteur vidéo synchronisé Udon, moteur AVPro : accepte les livestreams. |
| **VRCVideoSync (Unity)** | `UdonSyncPlayer (Unity).prefab` | Lecteur vidéo synchronisé Udon, moteur Unity intégré : plus stable dans certains cas, pas de livestream. |
| **VRCAvatarPedestal** | `AvatarPedestal.prefab` | Piédestal d'avatar : un clic pour porter l'avatar affiché (Blueprint ID à renseigner dans Unity). |
| **VRCChair** | `VRCChair3.prefab` | Chaise où les joueurs s'assoient d'un clic (VRC Station). |
| **VRCPortalMarker** | `VRCPortalMarker.prefab` | Portail vers un autre monde. **Doit rester à la racine** de la hiérarchie (exigence du SDK). |
| **Simple Pen System** | `SimplePenSystem.prefab` | Stylo Udon pour dessiner en 3D (Pickup + Object Sync + lignes synchronisées). |
| **Udon Variable Sync** | `Udon Variable Sync.prefab` | Exemple auto-documenté de synchronisation de variables Udon (Canvas UI). |

**Instancier** : double-clic sur la tuile, bouton **Instancier**, ou glisser-déposer sur la vue Scene. L'instance naît avec une géométrie reconnaissable et ses composants préconfigurés (réglables dans l'Inspector, section « Prefab SDK » avec le chemin d'origine), elle devient la sélection, et tout fonctionne comme un objet normal : undo, duplication, multi-joueurs, sauvegarde avec le projet courant.

**À l'export**, le prefab du SDK n'est **pas copié** dans le zip (il appartient au package `com.vrchat.worlds` de ton projet Unity) : chaque instance est un placeholder documenté dans la scène `.unity`, et le README du zip te dit quel prefab glisser depuis `Packages > VRChat SDK - Worlds > Samples > UdonExampleScene > Prefabs` à la place de l'objet placeholder, Transform reporté, avec le réglage à vérifier (Blueprint ID avatar, World ID portail, écran/URL vidéo…).

Note : **Object Pool, Pickup, Player Object, Udon Behaviour, VRC UI Shape / Canvas** ne sont pas des prefabs du SDK, ce sont des **composants** — ils sont dans le catalogue ci-dessous, à ajouter sur n'importe quel objet.

## Ajouter des composants à n'importe quel objet (42)

Sélectionne l'objet, puis menu **Component** (groupes Physics / Mesh / VRChat SDK Worlds / Dynamics / UI / Unity) ou bouton **Add Component** en bas de l'Inspector — avec **recherche** (« physbone », « pool », « canvas »…). Chaque composant présent apparaît en section dans l'Inspector avec ses réglages, retirable via **⋮ > Remove Component** (les réglages sont conservés si tu le rajoutes).

### VRChat SDK Worlds

- **VRC Scene Descriptor** : Capacity, Respawn Y — porté par le VRCWorld (voir plus haut), pas à ajouter à la main sur un Spawn Point.
- **VRC Object Sync** : synchronise position/rotation entre joueurs. Indispensable pour les pickups.
- **VRC Pickup** : Proximity (défaut 0,2 m), Orientation (Any / Grip / Gun). Exige Object Sync + Rigidbody + Collider.
- **VRC Station**, **VRC Mirror Reflection**, **VRC Video Player / ProTV**, **VRC Portal Marker**, **VRC Avatar Pedestal** : comme les prêts à poser.
- **VRC Audio Source** et **VRC Spatial Audio Source** : audio du monde, spatialisé pour la seconde. Les budgets comptent tes sources.
- **VRC UI Shape** : Canvas interactif au laser VRChat.
- **Udon Behaviour** : attache un script (onglet Scripts) ; sans script, placeholder documenté + validation.
- **VRC Object Pool** : pool d'instances réutilisables, **Pool Size** réglable. Dans Unity, les instances existent dans la scène (désactivées) et un script Udon les active/rend.
- **VRC Player Object** : template copié automatiquement pour chaque joueur (inventaire, score…). À combiner avec un Udon Behaviour.
- **VRC Enable Persistence** : persiste les variables synchronisées du PlayerObject entre visites ; même GameObject que l'UdonBehaviour (la validation vérifie le PlayerObject).
- **VRC Url Input Field** : saisie d'URL par le joueur sur un Canvas (UI Shape recommandé) ; Udon lit un `VRCUrl`, jamais la chaîne brute.
- **VRC Placement Zone** : contrôle où poser portails/stickers/pedestals/objets attachés (4 réglages Unaffected / Block Here / Only Allow Here).
- **VRC Billboard** : oriente l'objet vers le joueur (Facing, Allow Tilt, Smoothing Factor 0–1).
- **VRC Velocity Tracker** : vitesse linéaire/angulaire lisible depuis Udon, sans boucle Update.
- **VRC Camera Dolly** : animations de caméra dolly pour la caméra utilisateur (cinématiques).

### Dynamics (PhysBones / Contacts / Constraints)

- **VRC Phys Bone** : physique secondaire (drapeaux, cordes…) — Pull, Spring, Gravity, Allow Grabbing, Allow Collision. Limite monde : 1024 PhysBones + Colliders actifs (comptés dans les budgets).
- **VRC Phys Bone Collider** : forme de collision des PhysBones (Shape, Radius, Height).
- **VRC Phys Bone Root** : racine d'un ensemble de PhysBones.
- **VRC Contact Sender / VRC Contact Receiver** : volumes qui se détectent (Shape, Radius ≤ 3 m, Collision Tags séparés par des virgules, 16 max). Le Receiver déclenche `OnContactEnter/Exit` sur l'UdonBehaviour du même objet. Limite : 1024 Contacts actifs.
- **VRC Constraint** : Position / Rotation / Scale / Parent / Aim / LookAt + Weight (sources à brancher dans Unity) — remplace les constraints Unity.

### UI (Unity + VRChat)

- **Canvas (World Space)** : panneaux et menus ; ajoute VRC UI Shape pour le laser (validation si absent).
- **Canvas Scaler** : UI Scale Mode, Scale Factor, résolution de référence.
- **Graphic Raycaster** : raycast des éléments du Canvas (à poser sur le Canvas).
- **Button (UI)** : Text, Interactable, Normal Color.
- **Toggle (UI)** : Label, Is On, Interactable.
- **Slider (UI)** : Min/Max/Value, Whole Numbers, Interactable.
- **Input Field (UI)** : Placeholder, Text, Character Limit, Interactable.
- **Text (UI)** : Text, Font Size, Alignment, Color.
- **Image (UI)** : Color, Preserve Aspect, Raycast Target.
- **Layout Group (UI)** : Horizontal/Vertical/Grid, Spacing, Padding.
- **Content Size Fitter (UI)** : Horizontal/Vertical Fit.
- **Scroll Rect (UI)** : Horizontal/Vertical, Movement Type, Scroll Sensitivity.
- **Dropdown (UI)** : Options (virgules), Value (index), Interactable.
- **TextMesh Pro** : texte haute qualité (Text, Font Size).

### Unity (allowlistés en world)

- **Animator** : mécanismes animés (Controller à créer dans Unity, pilotable depuis Udon).
- **Particle System** : particules (Rate over Time, Max Particles — surveillé dans les budgets Quest).

### Écartés, et pourquoi

Ce ne sont **pas** des composants à poser, donc ils ne sont pas dans le catalogue (les inventer produirait des placeholders faux) :

- **VRCImageDownloader / VRCStringDownloader**, **VRCGraphics**, **VRCJSON** : classes d'API Udon, utilisées depuis un script (voir Image Frame et les scripts).
- **VRC Animator Play Audio / Layer Control / Tracking Control / Locomotion Control** : *state behaviours* d'avatar, pas de world.
- **Network ID** : attribué par l'utilitaire SDK dans Unity, pas un composant qu'on ajoute à la main.

## Ce qui se passe à l'export, en toute honnêteté

Les composants Unity de base (Transform, MeshFilter/Renderer, colliders, Rigidbody, Light, Camera) sont exportés **pour de vrai** dans la scène `.unity`. Les composants du catalogue (VRChat, Dynamics, Canvas/TextMeshPro/Animator/Particle System) sont exportés en **placeholders documentés** : un MonoBehaviour « script manquant » à l'emplacement exact, avec **tous les champs que tu as réglés** écrits en commentaires (poolSize, tags, texte, pull/spring…), à remplacer par le vrai composant dans Unity. Le README du zip guide le remplacement. Détail complet dans [Exporter vers VRChat](export-vrchat.md).

Exception : un **Udon Behaviour avec script attaché** référence le vrai fichier `.cs` exporté dans `Assets/Scripts/` (GUID stable) ; dans Unity, le SDK génère le programme UdonSharp depuis ce script.

## Dupliquer, reparenter, organiser

- **Ctrl+D** duplique l'objet sélectionné **et ses enfants**, décalé de 0,6 m en X.
- **Glisser-déposer dans la Hierarchy** : haut/bas d'une ligne = réordonner parmi les frères, milieu = déposer sur un objet (il devient son enfant), nom de la scène / zone vide = racine. Au tactile, glisse par la poignée ⠿ ; au clavier, **Alt+↑/↓/←/→**. La position monde de l'objet est toujours conservée au reparentage, comme dans Unity.
- **Grouper dans un Empty** (clic droit Hierarchy) : crée un groupe (Empty parent « Group », renommable) contenant l'objet, à sa place dans la hiérarchie — pratique pour ranger « Décor », « Gameplay »… puis déplacer le groupe d'un bloc.
- **Set Parent** (clic droit Hierarchy, ou champ Parent de l'Inspector) : reparenter ou remettre à la racine, position monde conservée. Un objet ne peut pas devenir enfant de lui-même ou de ses descendants, et le **VRCWorld** reste toujours à la racine.
- **Suppr** supprime l'objet et ses enfants (annulable par Ctrl+Z).
- L'**œil** de la Hierarchy désactive un objet sans le supprimer : il disparaît de la vue, des budgets et de l'export actif.
