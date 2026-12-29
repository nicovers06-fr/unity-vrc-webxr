# ADR-0054 — Couleurs matériau linéaires et meshes embarqués dans la scène

Statut : accepté (2026-12-29). Précise les ADR-0038/0039 (import
réel, matériaux) et ADR-0053 (boutons de la pancarte).

## Contexte

Deux captures v52 de Nicolas sur la vallée alpine réimportée :

- « Il manque la texture de couleur des boutons ! » : les 3
  boutons sous la pancarte (Couper l'ambiance sonore / Copier
  GitHub / Copier LinkedIn), vert foncé uni dans VRChat,
  apparaissaient quasi noirs dans l'éditeur.
- « C'est censé être le chemin qui va à la zone Marvel mais il
  n'a ni la texture d'un chemin ni est au bon endroit » : « Zone
  Marvel · chemin d'approche » sélectionné = un cube à l'origine.

Diagnostic sur le zip réel :

- Les boutons sont des cubes scène (mesh built-in 10202) au
  matériau `BoutonPancarte.mat`, **sans texture** (`_MainTex`
  vide), `_Color: {r: 0.22, g: 0.33, b: 0.27}`. Le projet est en
  espace couleur **Linear** (`m_ActiveColorSpace: 1`, requis
  VRChat) : les couleurs `.mat` du YAML sont linéaires. L'import
  les lisait telles quelles en hex sRGB (`#385445`), puis
  Three.js les re-linéarisait : double conversion, vert quasi
  noir. Confirmation croisée : `CheminApproche.mat`
  `_Color {0.55, 0.4, 0.26}` lu `#8c6642` (brun foncé) au lieu
  du tan sableux `#c4aa8b` des captures VRChat.
- Le chemin Marvel est un GameObject scène au Transform identité
  dont le MeshFilter référence `{fileID: 899042251}` **sans
  GUID** : un document `--- !u!43 Mesh:` **embarqué dans la
  scène** (géométrie sculptée en coordonnées locales/monde,
  62 sommets, 180 indices, bounds centre
  (24,75 ; 0,08 ; −11,18)). L'importeur ne connaissait que les
  meshes par GUID et les primitives built-in : cube unité à
  l'origine. 14 documents Mesh embarqués dans la scène : chemins
  et anneaux Marvel/One Piece, appui rocheux, CascadeNappe, et 6
  overrides `m_Mesh` d'instance FBX (« dégagement cascade » :
  forêt, falaise, escarpement, affleurements, grand arc, eau —
  jusqu'à 113 418 sommets, index uint32, multi-sous-meshes).
  Les `objectReference: {fileID: X}` sans GUID des modifications
  d'instance étaient en outre jetés au parse.

## Décision

- Couleurs de **matériau** `.mat` converties linéaire → sRGB à
  l'import (`_Color`/`_BaseColor` effectif, `_EmissionColor`
  normalisée par son intensité), sRGB → linéaire à l'export
  d'un `.mat` régénéré (`client/src/colorSpace.ts`, source
  unique). Portée volontairement limitée aux matériaux :
  `m_Color` Image/Text/TMP/Sprite/Light et couleurs embarquées
  FBX/OBJ/glTF inchangés (déjà conformes à l'œil sur la vallée,
  ex. fond « Mes profils » vert très foncé des deux côtés).
  BoutonPancarte → `#819b8e`, CheminApproche → `#c4aa8b`
  (albédo ; l'éclairage de l'aperçu assombrit ensuite).
- Meshes embarqués `!u!43` décodés (`client/src/unityMesh.ts` :
  `m_VertexData` canaux position/normale/UV0, formats
  VertexAttributeFormat 0–11, streams concaténés, index
  uint16/uint32, sous-meshes topology 0 + baseVertex) et
  persistés en IndexedDB comme les modèles. Références
  couvertes : MeshFilter scène/prefab sans GUID, MeshFilter
  ajouté dans une instance, override `m_Mesh` d'instance vers
  un mesh embarqué (cible par table fileID, ou repli par nom
  **unique** quand la cible est un hash ModelImporter sans
  table — « Forêt alpine sculptée (dégagement cascade) » →
  nœud « Forêt alpine sculptée », bounds quasi identiques).
- Export : le document d'origine est réémis en
  `Assets/Meshes/<nom>.asset` (GUID déterministe par contenu,
  `.meta` NativeFormatImporter `mainObjectFileID: 4300000`) et
  référencé par GUID dans la scène exportée — Unity retrouve le
  mesh sculpté, pas un cube. Le même décodeur sert les meshes
  `.asset` modernes (format `m_VertexData`, auparavant refusé).
- Illisible (0 triangle, données tronquées) : placeholder aux
  bounds `m_LocalAABB` + raison nommée dans le rapport
  `[Meshes]`, jamais un cube unité à l'origine ni un blanc
  silencieux. Les décodés sont comptés dans le rapport
  (`[Meshes] Embarqués décodés`).
- `IMPORTER_VERSION` 52 -> 53, `APP_VERSION` 2026.12.29.3 :
  bandeau de réimport (ADR-0045). Compteurs inchangés (71 outils
  WebMCP, 42/42/9 — parité par les champs existants
  color/meshAsset), aucun changement de schéma serveur.

## Limites honnêtes

- Le repli par nom unique des overrides `m_Mesh` ne s'applique
  que si un seul nœud du modèle correspond ; sinon l'override
  reste signalé non appliqué, comme avant.
- Tangentes/couleurs de sommets/UV1+ des meshes embarqués non
  relus (position/normale/UV0 seulement, comme les autres
  formats) ; le document d'origine réémis les conserve pour
  Unity.
- Validation finale : réimport du zip de la vallée par Nicolas
  + captures des mêmes angles (boutons verts, chemin Marvel à
  sa place avec sa couleur sableuse).

## Vérification

Import du zip réel de la vallée en local : 3 boutons `#819b8e`,
chemin Marvel 60 triangles aux bounds réels et couleur
`#c4aa8b`, 14 meshes embarqués décodés (8 scène + 6 overrides
dégagement cascade, slots multi-matériaux conservés), aucun
mesh unresolved nouveau. `client/test-import-placement.ts`
§ ADR-0054 : valeurs réelles BoutonPancarte/CheminApproche,
mesh embarqué 62 sommets/60 triangles aux bounds du chemin,
rapport nommé, export `.asset` + `.meta` référencé, `.mat`
régénéré réécrit en linéaire.
