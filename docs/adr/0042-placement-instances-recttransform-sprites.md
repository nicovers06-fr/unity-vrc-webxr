# ADR-0042 — Placement des instances, RectTransform, sprites et pancartes

Statut : accepté (2026-12-28). Précise l'ADR-0038 (import projet
réel), l'ADR-0039 (placement Unity), l'ADR-0040 (restes d'import) et
l'ADR-0041 (anti-miroir).

## Contexte

Réimport de la vallée alpine par Nicolas après l'ADR-0041 :
« Il y a encore beaucoup d'objets mal placés ! Les bancs, les
pancartes, les images les petits arches de portails etc ».

Le miroir global était corrigé ; restaient les catégories dont le
placement ne suit pas le transform sérialisé simple :

- **Instance de modèle (FBX/OBJ/glTF)** : les modifications
  d'instance ciblant un enfant du modèle (dossier de banc déplacé,
  arche tournée, enfant renommé/inactivé) retombaient sur la racine
  synthétique — tout le modèle prenait la position locale de
  l'enfant. La table fileID → nom du `.meta` ModelImporter
  (`internalIDToNameTable` / `fileIDToRecycleName`), qui relie chaque
  fileID généré par Unity à son nœud, n'était pas lue. Le MeshFilter
  d'un mesh de modèle était aussi choisi au nom de l'objet de scène
  (renommé « Banc (1) ») au lieu du fileID du sous-asset.
- **Instance parentée sous l'enfant d'un autre prefab** : le parent
  est un transform « stripped » ; la racine dépliée restait à la
  racine de la scène avec sa position locale relative à l'enfant.
- **RectTransform (Canvas World Space, pancartes, images UI)** :
  ancres/pivot/sizeDelta ignorés, `m_AnchoredPosition` écrit brut
  dans la position locale (décalage de la demi-largeur du Canvas),
  taille du rect absente (plan 1×1 à l'échelle locale 0,01), et
  Image/Texte/Canvas sans kind mesh = point gizmo invisible.
- **SpriteRenderer (212) et TextMesh (102)** non parsés : images et
  pancartes 3D invisibles ou sans taille (m_Size, flip, couleur).
- **Objets/composants retirés ou ajoutés dans une instance**
  (`m_RemovedGameObjects`, `m_RemovedComponents`,
  `m_AddedComponents`) ignorés : un pilier retiré réapparaissait,
  une image ajoutée sur une arche n'existait pas.
- **Même prefab imbriqué instancié plusieurs fois** : la clé
  `guid:fileID` du second exemplaire écrasait celle du premier, un
  override pouvait s'appliquer au mauvais banc.
- **Quaternion partiel** : seules les composantes modifiées sont
  sérialisées ; repartir de l'identité remettait les autres axes à 0.
- **LODGroup sur renderer stripped** (enfant de prefab) non résolu ;
  **cylindre builtin** dessiné à hauteur 1 au lieu de 2 (Unity).

## Décision

- **Table fileID du `.meta` modèle** lue à l'import
  (`modelFileIdNamesByGuid`) : modifications d'enfant appliquées au
  nœud visé, MeshFilter résolu à sa géométrie exacte. La racine
  d'instance est identifiée par son groupe de modifications complet
  (transform + premier `m_Name`, `prefabRootModificationTargets`) et
  part toujours sur la racine synthétique ; sans table, un override
  d'enfant est signalé dans le rapport, jamais appliqué à la racine.
  Même règle pour le placeholder d'une source absente.
- **Reparentage stripped des racines dépliées** après résolution de
  tous les stripped du fichier (ordre des instances indifférent).
- **RectTransform modélisé** (`GameObjectData.rect`, optionnel) :
  ancres, anchoredPosition, sizeDelta, pivot conservés ;
  `layoutRectTransforms` recalcule la position du pivot façon Unity
  (offsetMin = anchoredPosition − pivot·sizeDelta, taille =
  étirement des ancres + sizeDelta, parent Canvas réel après
  dépliage) ; les modifications d'instance
  anchored/sizeDelta/ancres/pivot portent sur le rect. L'aperçu
  dimensionne le plan UI par la taille du rect (label compris),
  l'échelle locale reste celle d'Unity. L'export réécrit un vrai
  `RectTransform` (classe 224) avec anchoredPosition recalculée
  depuis la position éditée, sans quad MeshFilter parasite.
  Kinds déduits : Canvas/Image/Texte/boutons… deviennent leurs kinds
  UI, texture du sprite Image/RawImage résolue dans le zip.
- **SpriteRenderer** : kind image, échelle = m_Size × échelle locale
  (flip en signe, `spriteSize` conservé pour les overrides m_Size),
  couleur et texture résolues. **TextMesh** : kind panneau texte,
  texte et taille conservés.
- **Retirés/ajoutés d'instance appliqués** : objets retirés (et
  descendants) supprimés du clone, composants retirés éteints
  (renderer/collider/catalogue), composants ajoutés rattachés à
  l'enfant déplié (mesh, matériaux, sprite, texte, collider, Canvas,
  Image/Texte UI avec texture).
- **Cible ambiguë jamais appliquée au hasard** : clé `guid:fileID`
  présente dans plusieurs exemplaires du même prefab imbriqué →
  override signalé « cible ambiguë », aucun exemplaire déplacé.
- **Quaternion partiel** initialisé depuis la rotation du template.
- **LOD stripped** résolu après dépliage (niveau fin affiché,
  supérieurs masqués aperçu seulement, comme ADR-0041).
- **Cylindre builtin** hauteur 2 dans l'aperçu (pads inchangés).
- Compteurs inchangés : **71 outils WebMCP** (`get_object` expose
  `rect`/`spriteSize`), 42 objets prêts à poser, 42 composants,
  9 prefabs SDK. Aucun changement de schéma serveur ; `rect` et
  `spriteSize` sont des champs optionnels de la scène JSON
  (rétrocompatibles, absents hors import UI/sprite).

## Limites honnêtes

- LayoutGroup/ContentSizeFitter : positions sérialisées conservées,
  le recalcul de mise en page d'Unity n'est pas rejoué (un enfant
  déplacé par un layout group dans Unity après sauvegarde peut
  différer).
- Sprite : texture entière du zip (le rect de découpe d'un atlas
  Sprite n'est pas appliqué), draw modes sliced/tiled approchés par
  m_Size.
- Override d'enfant de modèle sans table fileID dans le `.meta`
  (zip sans .meta) : signalé, non appliqué — la racine et les nœuds
  restent à leur place du modèle.
- Override ciblant un prefab imbriqué instancié plusieurs fois sans
  fileID stripped distinctif : signalé ambigu, non appliqué.
- Constraints Unity/VRC (ParentConstraint…) : transform sérialisé
  affiché, la contrainte runtime n'est pas rejouée dans l'aperçu.
- Le zip réel de Nicolas n'étant pas accessible d'ici, la validation
  finale reste son réimport de la vallée.

## Vérification

`client/test-import-placement.ts` : positions monde chiffrées par
catégorie — banc FBX (racine intacte, dossier overridé via table
fileID, sans table signalé), pancarte sous enfant de prefab
(monde 2,1.5,0), image ancrée haut-gauche de Canvas (pivot
−380,280, monde −3.8,4.4,4), pancarte UI en prefab
(anchored/sizeDelta overridés), export RectTransform, sprite
(échelle/flip), TextMesh, arche (retiré/ajouté/quaternion partiel),
deux bancs imbriqués (ambigu signalé), LOD stripped, cylindre.
Suites existantes `test-project-zip.ts` (bilan de mods mis à jour :
m_SizeDelta appliqué), `test-unity-to-three.ts`,
`test-imported-assets.ts`, `test-catalog.ts` vertes.
