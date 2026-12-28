# ADR-0039 — Placement Unity exact et textures/matériaux façon Unity

Statut : accepté (2026-12-28). Précise l'ADR-0038 (import projet réel)
et l'ADR-0029 (rendu/shaders).

## Contexte

Réimport de la vallée alpine par Nicolas après l'ADR-0038 :
« c'est beaucoup mieux mais il y a plusieurs objets qui sont très mal
placés (très loin de leur vrai emplacement) et de plus il n'y a aucune
texture ! gère les textures de la même manière que sur unity ! »

Causes racines :

- **Rotation** : la conversion quaternion → Euler de l'import utilisait
  une formule ZYX, l'export composait `qx·qy·qz`, l'aperçu Three.js
  l'ordre par défaut `XYZ`. Unity `Quaternion.Euler(x,y,z)` applique
  Z, puis X, puis Y (`q = qy·qx·qz`, ordre Three.js `YXZ`) : toute
  rotation combinée importée était fausse, et les enfants d'un parent
  tourné partaient très loin.
- **FBX** : `PreRotation`/`PostRotation`, pivots, offsets,
  `RotationOrder`, transform géométrique et axes `GlobalSettings`
  (Z-haut) ignorés ; réglages ModelImporter du `.meta`
  (`globalScale`, `useFileScale`) ignorés (erreurs ×100) ; le transform
  d'instance de prefab écrasait le nœud racine du modèle au lieu de
  s'appliquer à une racine d'instance identité comme dans Unity ;
  modifications ciblant un prefab imbriqué par `guid + fileID`
  ignorées ; `node.matrix` glTF ignoré.
- **Textures** : seul `_MainTex` lu (pas `_BaseMap`, offset, normal
  map, émission, slots supplémentaires) ; TGA/PSD non décodés ;
  multi-matériaux réduits au premier slot ; couches de terrain
  ignorées ; surtout, les **matériaux embarqués des modèles**
  (FBX/OBJ/glTF) n'étaient pas extraits — le YAML de scène ne les
  contient pas, Unity les crée à l'import du modèle, donc les
  instances restaient grises sans texture.

## Décision

- **Algèbre Unity unique** (`client/src/unityTransform.ts`, pur et
  testé) : Euler ZXY/YXZ, quaternion, matrices 4×4, décomposition.
  `pos`/`rot`/`scale` restent les valeurs Unity telles quelles ;
  l'aperçu dessine les mêmes coordonnées numériques avec
  `rotation.set(..., "YXZ")`, le gizmo relit en YXZ, le reparentage
  Hierarchy et les modifications de prefab passent par la même
  algèbre.
- **Transforms FBX complets** composés en matrice
  (`T·Roff·Rp·Rpre·R·Rpost⁻¹·Rp⁻¹·Soff·Sp·S·Sp⁻¹`, `RotationOrder`),
  conversion d'axes `GlobalSettings` + unité par conjugaison
  `Φ·M·Φ⁻¹`, transform géométrique cuit dans une copie de géométrie
  par nœud. Le transform du nœud n'est **jamais** cuit dans un mesh
  référencé directement par un MeshFilter (Unity utilise les
  coordonnées locales du mesh ; le prefab déplié porte déjà le
  transform du GameObject).
- **ModelImporter `.meta`** appliqué comme Unity : `globalScale`
  toujours, `useFileScale: 0` ignore l'échelle du fichier FBX.
- **Instance de modèle = racine synthétique identité** au-dessus des
  nœuds du modèle ; les modifications d'instance s'y appliquent.
  Modifications de prefabs imbriqués résolues par `guid:fileID`
  récursif ; `m_Materials.Array.data[i]` → slot `i`.
- **Matériaux `.mat` façon Unity** : toutes les couleurs/floats/
  `m_TexEnvs`, albédo `_MainTex`/`_BaseMap`/…, normal, émission
  (couleur HDR décomposée), slots supplémentaires, tiling **et
  offset**, cutoff, `_Mode`/`_Surface`, mots-clés alpha, double face
  (`_Cull`), shader reconnu (built-in, custom du zip) et affiché dans
  l'Inspector. Un `.mat` d'origine **non édité est réutilisé tel quel**
  à l'export (GUID d'origine) ; toute édition (Inspector ou WebMCP)
  détache la provenance et régénère un `.mat` équivalent complet
  (propriété d'origine + alias `_MainTex`, `_BumpMap`, `_EmissionMap`,
  slots, keywords).
- **Textures** : PNG/JPG/WebP/GIF/BMP par le navigateur, **TGA et PSD
  décodés maison** (convertis en BMP pour l'aperçu, source d'origine
  conservée), réglages TextureImporter du `.meta` (sRGB, wrap, filtre,
  aniso, type ; normal map toujours linéaire). Formats non décodables
  (DDS/EXR/HDR…) : avertissement français explicite, couleur conservée,
  source réincluse.
- **Matériaux embarqués des modèles** extraits comme les `.mat`
  qu'Unity crée à l'import : FBX (diffuse/normal/émission liées par
  connexions `OP`), OBJ (`.mtl` via `mtllib`, `usemtl`, `map_Kd`…),
  glTF (PBR, alpha mode, double-sided, images embarquées). Textures
  cherchées à côté du modèle puis par nom dans le zip. Appliqués
  seulement si le renderer n'a pas de `.mat` explicite (le YAML fait
  foi, comme dans Unity).
- **Multi-matériaux par sous-mesh** : groupes de géométrie
  (FBX `LayerElementMaterial`, OBJ `usemtl`, primitives glTF),
  slots dans l'ordre Unity, aperçu Three.js par groupe, export
  `m_Materials` complet, Inspector listant les slots.
- **Terrain** : couches `TerrainLayer` (diffuse/normal, tiling =
  taille terrain / `m_TileSize`, offset), alphamap mélangée jusqu'à
  4 couches dans l'aperçu quand elle est résoluble ; sinon première
  couche + avertissement honnête.
- Compteurs inchangés : **71 outils WebMCP** (`set_material` gagne
  `offsetX/Y`, `list_materials` expose textures/slots/provenance),
  42 objets prêts à poser, 42 composants, 9 prefabs SDK. Aucun
  changement de schéma serveur.

## Limites honnêtes

- `.blend` toujours non décodé (placeholder motivé, exporter FBX/glTF
  depuis Blender) ; mesh `.asset` moderne `m_VertexData` binaire non
  décodé (placeholder aux bounds, source réincluse).
- SkinnedMeshRenderer : géométrie au repos, pas de skinning/animations.
- Shader Unity/VRChat/Poiyomi réel non exécuté dans le navigateur :
  aperçu approché, `.mat` source préservé pour Unity.
- Alphamap terrain parfois sous-asset binaire non résoluble : repli
  première couche.
- En room, géométries/textures importées non synchronisées entre
  créateurs : placeholders à la bonne échelle tant que l'autre n'a pas
  importé le même projet.
- DDS/EXR/HDR non décodés : avertissement explicite si rencontrés.

## Vérification

Tests chiffrés : `client/test-unity-transform.ts` (round-trips Euler
combinés, parent tourné), `client/test-imported-assets.ts`
(PreRotation, géométrique, Z-haut, matériaux FBX/OBJ/glTF, TGA/PSD
pixels exacts), `client/test-project-zip.ts` (instance modèle +
texture embarquée, ModelImporter `.meta`, prefab imbriqué par GUID,
`_BaseMap` TGA + normal + offset, multi-matériaux, terrain layers,
export `.mat` source). Le zip réel de Nicolas n'étant pas accessible
d'ici, la validation finale reste son réimport de la vallée.
