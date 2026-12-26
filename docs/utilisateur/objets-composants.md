# Objets et composants VRChat

## Créer des objets

Menu **GameObject** (ou Assets > Create, ou clic droit dans la Hierarchy pour créer un enfant de l'objet visé) :

| Catégorie | Objets |
| --- | --- |
| — | Create Empty (Ctrl+Shift+N) : un GameObject vide, parfait comme parent de groupe |
| 3D Object | Cube, Sphere, Capsule, Cylinder, Plane, Quad |
| Light | Directional Light, Point Light, Spot Light |
| — | Camera (tag MainCamera) |
| VRChat | Spawn Point + VRC Scene Descriptor, Mirror, Video Player / ProTV, Portal Marker, Avatar Pedestal, Chair (VRC Station) |

Les noms sont uniques automatiquement (`Cube`, `Cube (2)`…). Chaque objet naît avec des réglages sensés : les primitives mesh ont un Box Collider, le miroir est sur le layer MirrorReflection avec un matériau très lisse et métallique, le spawn porte déjà le VRC Scene Descriptor, etc.

## Réglages de base (Inspector)

- **Nom, actif, Tag, Layer, Parent** en en-tête. Les tags proposés : Untagged, Respawn, Finish, EditorOnly, MainCamera, Player, GameController. Les layers incluent ceux de VRChat : Default, Player, PlayerLocal, Environment, Pickup, MirrorReflection, Walkthrough…
- **Transform** : Position en mètres, Rotation en degrés (ordre XYZ, comme l'Inspector Unity), Scale. Au gizmo : W déplacer, E tourner, R redimensionner, avec Snap to Grid si activé.
- **Mesh Renderer** : couleur, Roughness (0 = miroir lisse, 1 = mat), Metalness. Le nom du matériau exporté en découle (`Mat_<couleur>_r<roughness>_m<metalness>`) : même réglage = même matériau partagé, donc moins de draw calls.
- **Collider** : Box, Sphere, Capsule ou Aucun ; **Is Trigger** pour traverser en détectant (zones d'événements Udon). Sans collider, les joueurs passent au travers : les validations VRChat te le signalent (sauf miroir et écran vidéo, volontairement sans).
- **Rigidbody** : Mass, Use Gravity, Is Kinematic. En Play, un Rigidbody avec gravité tombe jusqu'au sol (physique simplifiée de l'éditeur ; la vraie physique est celle d'Unity / VRChat).
- **Light** : couleur, Intensity, Range, Spot Angle. Attention aux budgets : les lumières Point/Spot temps réel coûtent cher, surtout sur Quest (voir [Exporter vers VRChat](export-vrchat.md)).
- **Camera** : Field of View en degrés.

## Les objets VRChat prêts à poser

- **Spawn Point + VRC Scene Descriptor** : là où les joueurs apparaissent. **Obligatoire** pour builder. Réglages dans l'Inspector : **Capacity** (joueurs max du monde, défaut 16) et **Respawn Y** (hauteur sous laquelle un joueur tombé réapparaît, défaut −10). Un seul Scene Descriptor par scène.
- **Mirror** : miroir VRChat (VRC Mirror Reflection), layer MirrorReflection automatique. Si tu changes son layer, la validation te prévient.
- **Video Player / ProTV** : écran vidéo. À l'export, c'est un placeholder : dans Unity, importe ProTV (ou le VRC Video Player du SDK) et branche l'écran.
- **Portal Marker** : portail vers un autre monde ; le World ID se renseigne dans Unity.
- **Avatar Pedestal** : piédestal d'avatar ; l'Avatar ID (blueprint) se renseigne dans Unity.
- **Chair (VRC Station)** : chaise où les joueurs peuvent s'asseoir ; mobilité et entrées/sorties se règlent dans Unity.

## Ajouter des composants VRChat à un objet

Sélectionne l'objet, puis menu **Component > VRChat SDK Worlds** ou bouton **Add Component** en bas de l'Inspector :

- **VRC Scene Descriptor** : capacity et respawn height (voir ci-dessus).
- **VRC Object Sync** : synchronise position/rotation de l'objet entre joueurs dans VRChat. Indispensable pour les pickups.
- **VRC Pickup** : l'objet peut être ramassé. Réglages : **Proximity** (distance de saisie, défaut 0,2 m) et **Orientation** (Any / Grip / Gun). Exige aussi Object Sync + Rigidbody + Collider : les validations vérifient les deux premiers.
- **VRC Station** : station assise.
- **VRC Mirror Reflection** : miroir (bascule aussi le layer sur MirrorReflection).
- **VRC Video Player / ProTV**, **VRC Portal Marker**, **VRC Avatar Pedestal** : comme les objets prêts à poser.
- **VRC Audio Source** et **VRC Spatial Audio Source** : sources audio du monde, spatialisées pour la seconde (gain, distances near/far à régler dans Unity). Les budgets comptent tes sources audio : VRChat recommande de limiter les sources simultanées.
- **VRC UI Shape** : rend un Canvas Unity interactif au laser VRChat.
- **Udon Behaviour** : le programme Udon de l'objet. Attache-lui un script depuis l'onglet **Scripts** (voir [Scripts TypeScript et Udon#](scripts.md)) ; sans script, un placeholder documenté est exporté et la validation te le signale.

Chaque composant VRChat présent apparaît en section dans l'Inspector, retirable via son menu **⋮ > Remove Component**.

## Ce qui se passe à l'export, en toute honnêteté

Les composants Unity de base (Transform, MeshFilter/Renderer, colliders, Rigidbody, Light, Camera) sont exportés **pour de vrai** dans la scène `.unity`. Les composants **VRChat** sont exportés en **placeholders documentés** : un MonoBehaviour « script manquant » à l'emplacement exact, avec les champs que tu as réglés écrits en commentaires (capacity, proximity, orientation…), à remplacer par le vrai composant du SDK dans Unity. Le README du zip te guide objet par objet. Détail complet dans [Exporter vers VRChat](export-vrchat.md).

Exception : un **Udon Behaviour avec script attaché** référence le vrai fichier `.cs` exporté dans `Assets/Scripts/` (GUID stable) ; dans Unity, le SDK génère le programme UdonSharp depuis ce script.

## Dupliquer, reparenter, organiser

- **Ctrl+D** duplique l'objet sélectionné **et ses enfants**, décalé de 0,6 m en X.
- **Set Parent** (clic droit Hierarchy, ou champ Parent de l'Inspector) : ranger les objets en groupes (un Empty parent « Décor », « Gameplay »…). Un objet ne peut pas devenir enfant de lui-même ou de ses descendants.
- **Suppr** supprime l'objet et ses enfants (annulable par Ctrl+Z).
- L'**œil** de la Hierarchy désactive un objet sans le supprimer : il disparaît de la vue, des budgets et de l'export actif.
