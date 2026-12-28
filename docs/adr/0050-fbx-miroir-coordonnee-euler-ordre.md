# ADR-0050 — FBX/OBJ en miroir de l'axe coordonnée (comme Unity) + ordre d'Euler FBX

Statut : accepté (2026-12-28). Corrige l'hypothèse de l'ADR-0046
(le modèle de la vallée est un FBX, pas un glTF ; le miroir X glTF
reste correct) et précise l'ADR-0039 (placement Unity exact).

## Contexte

Capture v48 de Nicolas : « il reste quand même les bancs, les
pancartes et certaines UIs qui ne sont pas du tout bien placées !
typiquement les bancs ont pas du tout la bonne inclinaison et
rentrent dans le sol », pancarte « Mon Portfolio » lue en miroir,
UIs Canvas flottantes à côté du modèle.

Le modèle « Vallée (vallee.glb converti) » de la scène est une
instance de **Vallee.fbx** (Blender : `axis_forward=-Z`,
`axis_up=Y`, GlobalSettings Up Y+, Front Z+, Coord X+,
UnitScaleFactor 100), racine d'instance rot Y 180°. Les correctifs
v46–v48 visaient glTF (miroir X), les aides d'aperçu et le cache de
rendu ; le chemin FBX gardait deux fautes qui, combinées, produisent
exactement la capture :

1. **Conversion d'axes FBX en miroir Z** (lignes droite/haut/-avant)
   au lieu de la conversion d'axes du FBX SDK telle qu'Unity
   l'applique : haut (UpAxis) et avant (FrontAxis) préservés, axe
   coordonnée (CoordAxis) nié — soit, en Y-haut, un miroir X
   diag(-1, 1, 1). Miroir Z et miroir X diffèrent d'un demi-tour Y :
   sous la racine d'instance à 180°, tout le modèle tombait à
   l'opposé des interactions Unity de la même scène (rose des vents
   monde (1.8, 0.3575, 10) au lieu du spawn (-1.8, 0.3679, -10) ;
   écran karaoké (12.86, 2.36, -8.38) au lieu du centre Unity
   (-12.86, 2.36, 8.38) où le ProTV est posé ; portails à l'opposé
   de leurs centres). Les UIs Canvas, elles, sont à leurs vraies
   coordonnées Unity : c'est le modèle qui n'était pas sous elles.
   La pancarte « Mon Portfolio XR » (local FBX brut
   (-0.4506, 4.499, 5.1129), rot (0, -15.2407, 0)) présentait sa
   face avant à l'opposé du spawn : texte lu en miroir par
   l'arrière, en DoubleSide.
2. **Ordre d'Euler FBX composé à l'envers** : pour le RotationOrder
   XYZ (défaut), la convention FBX/Blender applique X, puis Y, puis
   Z sur le vecteur, soit R = Rz · Ry · Rx (q = qz · qy · qx). Le
   code composait qx · qy · qz. Le banc porte Lcl Rotation
   (-90, 126.4509, 0) : Rx(-90) redresse la géométrie Z-haut, puis
   Ry(126.4509) oriente le banc à plat. Composé à l'envers, le banc
   ressortait en euler Unity (-36.4509, -90, -90), bounds monde
   Y -0.35..2.07 : incliné, rentrant dans le sol — la capture.
   Même faute pour l'arche (74.7593, 90, 90), les portails
   (30, ±90, ±90) et les parents de pancartes à rotation combinée
   (Directions (62.498, 90, 90), plan du domaine (-33, 90, 90)).

Vérification sur le fichier réel (Vallee.fbx du projet de Nicolas,
valeurs brutes relevées nœud par nœud) après correction, racine
d'instance Y 180° comprise :

- Banc · entrée : local Unity (6.2227, 0.8627, 13.2668),
  rot (-90, -126.4509, 0) ; monde (-6.223, 0.863, -13.267),
  bounds Y **0.340..1.385** — à plat sur le parvis.
- Rose des vents incrustée : monde **(-1.8, 0.3575, -10)** = spawn.
- Karaoké · écran violet : monde **(-12.859, 2.36, 8.38)**,
  bounds X -14.51..-11.20, Y 1.62..3.10 — le centre et la taille
  (3.31 × 1.48 m) relevés dans Unity, sous le ProTV et sa playlist.
- Portail 01 : monde (-1.955, 4.514, 24.21), bounds Y 2.98..6.05,
  sur son centre d'interaction.
- Mon Portfolio XR : monde (-0.451, 4.499, -5.113), face avant
  monde (-0.26, 0, -0.97) pointée vers le spawn : texte lisible à
  l'endroit depuis le parvis.
- Pancarte · Directions : parent local rot (-90, 27.502, 0),
  enfant texte « Karaoké ↑ » rot (90, 0, 0) — hiérarchie cohérente.

La chaîne glTF, elle, était déjà exacte et ne change pas :
géométrie/normales miroir X, enroulement inversé, UV V inversée
(origine haut-gauche glTF -> bas-gauche Unity), nœuds et
`node.matrix` conjugués par diag(-1, 1, 1) — position (-x, y, z),
quaternion (x, -y, -z, w), échelle inchangée. FBX/OBJ/glTF
convergent donc tous en miroir de l'axe « droite », haut et avant
préservés, puis la frontière de rendu Unity -> Three.js nie Z une
seule fois (ADR-0041) : aucun double miroir, texte à l'endroit.

## Décision

- `parseFbx` : conversion d'axes Φ de lignes **[-CoordAxis, UpAxis,
  FrontAxis]** (défaut Y-haut : diag(-1, 1, 1) ; Z-haut Max/Blender :
  (-x, z, -y) selon les signes). Géométrie transformée par Φ,
  enroulement inversé (det Φ = -1), chaque nœud conjugué
  Φ · M · Φ⁻¹ avant décomposition Unity, transform géométrique
  idem. UV FBX inchangées (origine bas-gauche, comme Unity).
- `quatFromEulerDegOrder` (`unityTransform.ts`) compose dans
  l'ordre FBX : axes appliqués dans l'ordre de la liste sur le
  vecteur, q = qDernier · … · qPremier (XYZ : qz · qy · qx).
  S'applique à Lcl Rotation, PreRotation, PostRotation et
  GeometricRotation, tous au RotationOrder du nœud.
- `parseObj` : miroir X (sommets et normales), enroulement inversé,
  comme l'import Unity des modèles droitiers Y-haut.
- Aperçu : culling comme Unity — matériau FrontSide sauf
  `doubleSided` (_Cull: 0 / glTF doubleSided), plan texte
  TMP/Canvas FrontSide. En DoubleSide systématique, pancartes,
  écrans et UIs se lisaient en miroir par l'arrière et semblaient
  flotter au mauvais endroit ; dans Unity leur dos est invisible.
- `IMPORTER_VERSION` 48 -> 49, `APP_VERSION` 2026.12.28.6 :
  bandeau de réimport pour les projets déjà importés (ADR-0045),
  rouvrir ne réapplique pas le correctif. Compteurs inchangés
  (71 outils WebMCP, 42/42/9), aucun changement de schéma serveur.

## Limites honnêtes

- Les overrides d'enfant d'instance de modèle (position/rotation
  d'un nœud FBX modifiés dans la scène) sont appliqués tels quels
  sur nos locaux conjugués ; si Unity stocke ces overrides dans le
  repère non conjugué du nœud, un override d'enfant peut encore
  décaler cet enfant (la racine, elle, est exacte). Aucun override
  d'enfant de transform dans la vallée ; à revalider sur un projet
  qui en porte.
- Un FBX dont les GlobalSettings décrivent un repère déjà gaucher
  (CoordAxisSign négatif) suit la même formule [-Coord, Up, Front] ;
  non testé sur un fichier réel de ce type.
- Validation finale : réimport du zip par Nicolas + capture du même
  angle (bancs à plat, pancarte lisible, UIs sur le modèle).

## Vérification

`client/test-imported-assets.ts` § ADR-0050 : fixture FBX ASCII
reconstruisant les nœuds bruts réels de la vallée (GlobalSettings
Y-haut, banc/pancarte/rose/écran karaoké/portail/directions) —
locaux Unity chiffrés, banc monde à plat bounds Y 0.340..1.385,
rose sur le spawn, écran sur le ProTV, portail sur son centre,
pancarte face au spawn (produit scalaire avant/spawn = 1.0000),
parent/enfant de pancarte cohérents. Attentes FBX ASCII/binaire,
PreRotation/géométrique, Z-haut et OBJ mises à jour en miroir X ;
`client/test-unity-transform.ts` : euler FBX XYZ (-90, 126.4509, 0)
envoie la hauteur +Z sur +Y. Suites `test-import-placement.ts` et
`test-project-zip.ts` : bounds FBX en miroir X. Diagnostic sur le
Vallee.fbx réel (94 nœuds) : valeurs monde ci-dessus.
