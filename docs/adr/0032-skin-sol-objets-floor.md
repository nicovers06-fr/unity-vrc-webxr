# ADR-0032 — Skin du sol par défaut appliqué aussi aux objets Floor

Statut : Accepté (2026-12-28, demande de Nicolas : « Applique ce skin
sur les objets Floor également », suite de l'ADR-0031).

## Contexte

L'ADR-0031 a donné au Ground du modèle « Map VRChat » le damier gris
Udon / TypeScript, mais le preset **Floor** du catalogue
(GameObject > VRChat > Architecture) naissait toujours en gris-bleu uni
(`#707a88`, matériau par défaut sans texture) : poser un Floor à côté
du Ground donnait deux sols visiblement différents.

## Décision

- **Preset Floor skinné** : `makeObject("floor")` naît avec la couleur
  du sol par défaut (`#4e4e52`), roughness 0,92 et la texture
  `udon-typescript-checker` (`defaultMaterial("floor")` dans
  `shaders.ts`). Tiling 2,5×2,5 (`DEFAULT_FLOOR_TILING`) : le plane
  Floor fait 10×10 m à l'échelle 1, contre 20×20 m pour le Ground
  (tiling 5) — même carreau de 2 m des deux côtés.
- **Floor existants au défaut exact migrés à la relecture** :
  `applyFloorSkinIfLegacyDefault` (`model.ts`), appliqué dans
  `parseSceneJson` (projet solo, snapshot de room, import JSON/zip,
  undo) et à la relecture des prefabs du projet. Un Floor dont
  l'apparence est restée exactement à l'ancien preset (couleur
  `#707a88`, roughness 0,6, metalness 0, matériau standard sans
  texture, tiling 1, aucune émission/opacité) reçoit le skin, avec un
  tiling proportionnel à son échelle pour garder le carreau de 2 m.
  Nom, position, rotation et échelle sont conservés.
- **Matériau personnalisé jamais écrasé** : autre couleur, shader,
  tiling, émission ou opacité = objet intact. Retirer explicitement la
  texture d'un Floor skinné (Inspector > Mesh Renderer > Texture >
  Aucune) n'est pas réimposé à la relecture.
- **Export inchangé et cohérent** : même texture procédurale, même PNG
  `Assets/Textures/UdonTypeScriptGround.png` + `_MainTex` dès qu'un
  matériau (Ground ou Floor) l'utilise, nom de matériau suffixé
  `_udon-ts`, README d'import mentionnant le sol / les Floor.

## Conséquences

- Tout nouveau Floor posé (menu, WebMCP `create_object`, prefab
  instancié depuis un Floor skinné) porte le skin d'office, réglable /
  retirable comme le Ground.
- Les Floor déjà posés dans le projet solo et les rooms prennent le
  skin à la prochaine ouverture, sauf personnalisation explicite.
- Le Ground plane des projets existants reste inchangé (ADR-0031) :
  seuls les objets de kind `floor` sont concernés.
- Tests : `client/test-ground-texture.ts` (preset, migration ancien
  défaut + tiling à l'échelle, non-écrasement couleur/tiling/shader,
  retrait explicite non réimposé, export Floor seul).
