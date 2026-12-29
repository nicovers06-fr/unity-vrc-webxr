# ADR-0056 — Couleurs matériau .mat en sRGB et aperçu façon Unity/VRChat

Statut : accepté (2026-12-29). Corrige la partie couleur de
l'ADR-0054 (les meshes embarqués `!u!43` restent inchangés) et
précise les ADR-0039/0055.

## Contexte

Retour Nicolas après l'importeur v54, vallée alpine réimportée :
« Les boutons sont toujours pas texturés… Les supports de la
pancarte non plus… Le chemin non plus… Les cercles sous les
statues non plus… »

Diagnostic objet par objet sur le zip réel
(`Nicovers06WorldProject.zip`, scène `Nicovers06Vallee.unity`,
import relancé en local avant/après) :

- **Boutons** (Couper l'ambiance / Copier GitHub / Copier
  LinkedIn) : cubes scène, `BoutonPancarte.mat` Standard
  (fileID 46), `_MainTex` vide, `_Color {0.22, 0.33, 0.27}`,
  gloss 0,5. Aucune texture, aucun UV utile, pas de vertex
  color : couleur unie.
- **Supports de pancarte** (« Poteau pancarte » ×2, golf ×3) :
  cubes scène, `BoisPancarte.mat`, `_MainTex` vide,
  `_Color {0.4, 0.26, 0.18}`. Couleur unie brun bois.
- **Chemin** (« Zone Marvel/One Piece · chemin d'approche ») :
  mesh embarqué `!u!43` (62 sommets, canaux position+normale
  seulement, ni UV ni couleur), `CheminApproche.mat` sans
  texture, `_Color {0.55, 0.4, 0.26}`. Couleur unie sable/brun.
- **Cercles sous les statues** : dallages/bordures (cylindres
  scène) et anneaux (meshes embarqués 128 sommets, pos+normale)
  aux `.mat` sans texture (`Zone MarvelDallage {0.65, 0.59,
  0.53}`, bordures, anneaux dorés), plus socles/statue Iron Man
  en `IronManVertexColor` (shader custom `VertexColorLit`,
  entrée `COLOR`, couleurs de sommets FBX granite
  ~0,52/0,49/0,45 socles, ~0,59/0,58/0,55 statue).

Aucun de ces objets n'a de texture/atlas dans le projet source :
l'aspect VRChat vient de l'albédo uni exact + éclairage/ombres.
Or l'import v54 donnait des albédos délavés : bouton `#819b8e`
(sauge pâle), poteau `#aa8b76` (tan), chemin `#c4aa8b`,
dallage `#d3cac0` (quasi blanc), anneau doré `#d7aa9b`
(rosé). Échantillons capture VRChat de Nicolas (même pancarte,
même orientation de face que le fond crème texturé affiché
plein éclat) : boutons ~`#51634b` éclairés, poteaux brun
foncé, socle statue ~`#b0906e` au soleil.

Cause : l'ADR-0054 supposait les couleurs `.mat` sérialisées
en linéaire (projet Linear) et les convertissait
linéaire -> sRGB. C'est l'inverse : la doc Unity dit « When
using Linear color space, all material color properties are
supplied as sRGB colors, but are converted into linear values
when passed into shaders ». Le YAML porte la couleur sRGB de
l'Inspector ; Unity linéarise pour le shader, Three.js
linéarise pour le rendu (`ColorManagement`) : l'import doit
être l'identité. Confirmation croisée sur tous les `.mat` de
la vallée : les valeurs brutes sont les couleurs voulues
(FanionCarmin `#c20e0b`, EauRiviere `#297a8c`, PancarteGolf
`#24382e`, OuvertureTrou `#212926`, anneau doré One Piece
`#cca361`), les converties sont délavées.

Deuxième cause d'aspect délavé, au rendu : tone mapping ACES
(désature) + `RoomEnvironment` IBL blanc à pleine intensité
(spéculaire/env sur roughness 0,5–0,85). Unity/VRChat éclaire
la vallée au soleil (1,45, chaud) + ambiant trilight
(1,15), sans IBL de pièce ni tone mapping filmique par
défaut (Built-in RP).

Couleurs de sommets vérifiées : Unity ne les convertit pas
(le shader reçoit l'attribut brut ; `VertexColorLit` lit
`COLOR` tel quel). L'aperçu passe donc l'attribut sans
conversion, `vertexColors` actif seulement si le shader
source lit `COLOR` et que la géométrie porte l'attribut
(ADR-0055) — déjà le cas, confirmé sur le zip réel
(statue/plaque/socles `vertexColors: true`, couleur matériau
blanche, granite FBX persisté).

## Décision

- `client/src/colorSpace.ts` : `unityMaterialRgbToSrgbHex`
  (identité canal [0..1] -> octet) à l'import `.mat`
  (`_Color`/`_BaseColor`/`_EmissionColor` normalisée),
  `srgbHexToUnityMaterialRgb` (hex/255) à l'export d'un
  `.mat` régénéré : aller-retour exact (bouton réexporté
  `{0.22, 0.33, 0.27}`). Albédos vallée après import :
  boutons `#385445`, supports `#66422e`, chemin `#8c6642`,
  dallage Marvel `#a69687`, bordure `#634a45`, anneau doré
  Marvel `#ad6654`, One Piece dallage `#b09675`/doré
  `#cca361`.
- Aperçu `Editor3D.ts` façon Unity/VRChat : tone mapping
  `Neutral` (Khronos, préserve la teinte) exposition 1,12 au
  lieu d'ACES 1,02 ; `scene.environmentIntensity = 0.35`
  (RoomEnvironment en appoint) ; ambiant hémisphérique
  type trilight 0,95 (ciel clair, sol chaud).
- Aucune texture inventée pour chemins/anneaux/supports/
  boutons : le zip source n'en contient pas pour eux ;
  l'aspect vient de l'albédo exact, du shading par face/
  normale et des ombres.
- `IMPORTER_VERSION` 54 -> 55, `APP_VERSION` 2026.12.29.5 :
  bandeau de réimport (ADR-0045), les projets importés en
  v53/v54 portent les albédos délavés figés. Compteurs
  inchangés (71 outils WebMCP, 42/42/9), aucun changement de
  schéma serveur.

## Limites honnêtes

- L'éclairage d'aperçu reste une approximation (pas de
  lightmaps/GI Unity, ambiant fixe non relu depuis les
  RenderSettings de la scène importée) : teinte et saturation
  fidèles, valeur exacte selon l'angle du soleil importé.
- Validation finale : réimport du zip de la vallée par
  Nicolas + captures des mêmes angles (boutons verts foncés,
  supports bruns, chemin sable/brun, cercles granite).

## Vérification

Import du zip réel de la vallée en local avant/après
(526 objets) : les quatre familles passent des albédos
délavés ci-dessus aux albédos sRGB exacts ; statue/socles
`vertexColors` actifs. `client/test-import-placement.ts`
§ ADR-0056 : fixture aux valeurs réelles (bouton/poteau/
chemin/dallage + GUID réels), export `.mat` régénéré
`_Color ~{0.22, 0.33, 0.27}` ; `client/test-project-zip.ts`
`_BaseColor {0.5, 0.25, 0}` -> `#804000`.
