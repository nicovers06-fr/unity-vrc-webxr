# ADR-0038 — Import d'un projet Unity réel : prefabs dépliés, meshes/textures/terrains résolus par GUID

Statut : accepté (2026-12-28). Précise l'ADR-0016 (ouverture zip) et
l'ADR-0034 (sans limite de poids) ; lève la limite « pas de meshes
importés » de la spec 01.

## Contexte

Premier import d'un vrai projet par Nicolas (Portfolio XR vallée
alpine, zip 106 Mio, 220 GameObjects) : « il manque plaaaaaaaaaaaaain
de trucs ! déjà j'ai quasiment aucun gros modèle 3D… Il y a pas le
VRCWorld… Il y a pas le sol ni rien du tout en faite ! C'est
complètement vide ». Cause racine : l'import générique ignorait les
`PrefabInstance` (classe 1001) et transformait les documents
« stripped » (enfants d'instances de prefab) en GameObjects fantômes
— nom par défaut « GameObject (n) », échelle 0 donc invisibles — et
tout `MeshFilter` non-built-in devenait un cube d'1 m sans résolution
du GUID vers l'asset du zip. Les assets binaires n'étaient jamais
chargés, par conception initiale.

## Décision

- **Index GUID → fichier** : tous les `.meta` sous `Assets/` et
  `Packages/` du zip sont lus (flux, progression) ; chaque référence
  Unity (`m_Mesh`, `m_SourcePrefab`, `m_TerrainData`, `_MainTex`,
  matériaux) se résout vers le vrai fichier.
- **Instances de prefab dépliées** : le prefab source du zip est parsé
  (`parseUnityYamlDetailed`), cloné par instance, modifications
  appliquées par fileID cible (nom, actif, tag/layer, position/
  rotation/échelle, matériau, mesh) ; prefabs imbriqués récursifs
  (cycles coupés et signalés), enfants ajoutés sous un transform
  stripped reparentés sur l'objet déplié, prefab de modèle
  (FBX/OBJ/glTF) déplié en hiérarchie de nœuds. Source absente du zip
  (ex. VRCWorld du package SDK non inclus) : placeholder visible au
  nom/transform de l'instance, reconnu spawn + descriptor si c'est un
  VRCWorld — jamais un objet vide à l'origine. Les documents stripped
  ne créent plus de GameObjects fantômes ; une échelle absente vaut 1.
- **Meshes réels parsés maison, sans dépendance**
  (`client/src/importedAssets.ts`) : FBX binaire (tableaux zlib
  pré-décompressés via `DecompressionStream`) et ASCII, OBJ (groupes),
  glTF/GLB (buffers embarqués ou `.bin` externe), TerrainData Unity
  (heightmap uint16, aperçu échantillonné 129×129 max, signalé), Mesh
  `.asset` quand les sommets sont en clair. Convention Unity : miroir
  Z, échelle FBX `UnitScaleFactor` (cm → m). Choix de géométrie par
  nom d'objet, sinon la plus grosse — signalé, jamais silencieux.
- **Textures des matériaux** (`_MainTex` PNG/JPG/WebP/GIF) affichées
  dans la Scene ; TGA/PSD non décodés, signalés, couleur conservée.
- **Persistance locale des assets** (`client/src/importedAssetStore.ts`,
  IndexedDB séparée) : géométries parsées, textures et fichiers
  d'origine, hors de la scène JSON (qui ne porte que références +
  bounds). Rouvrir le solo ne demande pas le zip ; la sauvegarde de
  scène reste légère. En room, les références voyagent sans les
  octets : les autres créateurs voient un placeholder filaire à la
  bonne échelle (bounds) tant qu'ils n'ont pas importé le même projet
  — limite honnête, dite en Console à l'import.
- **Export fidèle** : les fichiers d'origine référencés sont réinclus
  tels quels (chemin + `.meta` d'origine), `m_Mesh`/`_MainTex`
  référencent les GUID d'origine ; source absente du navigateur =
  avertissement explicite dans le README du zip. La réouverture du zip
  exporté relit les géométries depuis les sources réincluses.
- **Non résolu = visible + motivé** : placeholder aux bounds quand ils
  sont connus (m_LocalAABB, taille terrain), raisons agrégées en
  Console (asset absent, format non pris en charge, modifications de
  prefab non modélisées comptées). Résumé d'import chiffré (prefabs
  dépliés/en placeholder, meshes chargés/non résolus, terrains,
  textures). Chargement progressif avec le loader existant, aucune
  limite de poids ajoutée (ADR-0034).

## Limites honnêtes

- `.blend` non décodé (Unity passe par Blender) : placeholder motivé,
  exporter en FBX/glTF depuis Blender.
- Mesh `.asset` au format interne moderne (`m_VertexData` binaire) non
  décodé : placeholder aux bounds, asset réinclus à l'export.
- SkinnedMeshRenderer : géométrie au repos, pas de skinning/animations.
- Matériaux multiples d'un mesh : premier matériau d'aperçu (les GUID
  sont conservés dans le détail d'import) ; modifications de champs de
  scripts/références d'objets des instances comptées non appliquées.
- Terrain : aperçu échantillonné, pas d'édition sculptée ; l'asset
  d'origine reste la référence Unity.
- Room : géométries non synchronisées entre créateurs (voir ci-dessus).

## Preuve

`client/test-imported-assets.ts` (OBJ, glTF/GLB, FBX ASCII + binaire
zlib, terrain, mesh .asset) et `client/test-project-zip.ts` §6
(projet synthétique type vallée : chalet déplié + stripped + enfant
ajouté, VRCWorld sans source, terrain, FBX/OBJ, texture, placeholder
motivé, export avec sources, réouverture). Le projet réel de Nicolas
reste à retester par lui en production.
