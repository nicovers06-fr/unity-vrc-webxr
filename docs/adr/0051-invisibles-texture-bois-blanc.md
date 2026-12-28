# ADR-0051 — Invisibles rendus blancs et texture bois blanche

Statut : accepté (2026-12-28). Précise les ADR-0039/0040/0044
(textures/matériaux, restes d'import, placeholders nommés).

## Contexte

Placement confirmé parfait par Nicolas après l'ADR-0050
(importeur v49) : « Parfait maintenant il y a des éléments qui sont
censés etre invisibles et qui sont blancs et d'autres qui sont
censé avoir une texture de bois qui sont blanc aussi ».

Audit des chemins qui produisaient du blanc silencieux :

**Invisibles devenus blancs**

1. `MeshFilter` **sans aucun renderer** (collider/trigger seul,
   zone invisible Unity) : le kind mesh était déduit du seul
   MeshFilter et rendu en cube gris clair.
2. `MeshFilter` avec `m_Mesh: {fileID: 0}` (None) : kind cube
   inventé, rendu blanc.
3. Slot `m_Materials` vide `{fileID: 0}` : sauté par le parseur,
   ce qui décalait les slots des sous-meshes et remplaçait le
   slot None par le blanc par défaut.
4. Alpha ignoré : `m_Color.a` d'Image/RawImage, SpriteRenderer,
   TextMesh, `m_fontColor.a` TMP et `m_Color.a` UI Text relus en
   RGB seulement ; `CanvasGroup` (classe 225, `m_Alpha`) inconnu —
   un panneau UI à alpha 0 et ses enfants réapparaissaient opaques.
5. Matériau transparent ancien format : mots-clés sur la ligne
   `m_ShaderKeywords: _ALPHABLEND_ON` (avant `m_ValidKeywords`)
   non relus, `m_CustomRenderQueue` >= 3000 ignorée, alpha porté
   par un float `_Alpha`/`_Opacity` ignoré.
6. URP/HDRP : albédo `_BaseMap` mais teinte/alpha relus sur
   `_Color` (héritage souvent blanc opaque) au lieu de
   `_BaseColor`.
7. Nœud de modèle caché : FBX `Visibility: 0` et glTF
   `KHR_node_visibility` non relus, rendus visibles.

**Bois devenu blanc**

8. Texture albédo référencée mais absente du zip / non décodable
   (EXR/HDR/DDS, TGA/PSD illisible, média embarqué non décodable) :
   slot sans texture et couleur blanche, aucun placeholder — le
   blanc silencieux exact du signalement. Idem matériau embarqué
   de modèle dont la référence texture est introuvable.
9. Propriété albédo au nom libre (ShaderGraph `_Texture2D_…`,
   `_DiffuseTexture`, `_AlbedoTexture`…) : la texture restait
   dans les slots « extra », jamais affichée.
10. FBX : texture connectée en propriété `baseColor` /
    `Maya|baseColor` / `3dsMax|Parameters|base_color_map`
    (standard surface, Arnold, 3ds Max) non rattachée — seul
    `DiffuseColor` était reconnu ; matériau connecté à la
    Geometry plutôt qu'au Model ignoré.

## Décision

- MeshFilter sans renderer (23/137/212/218/222) :
  `rendererEnabled: false` (mesh direct masqué, enfants et
  sélection Hierarchy conservés, comme Unity). MeshFilter None :
  aucun kind mesh inventé. Slot matériau vide : slot conservé à
  sa place, placeholder orange nommé (`unresolved`).
- Alpha relu partout : Image/RawImage, SpriteRenderer, TextMesh,
  TMP, UI Text -> `material.opacity` + mode transparent ;
  CanvasGroup multiplie l'opacité de l'objet et de ses
  descendants ; override d'instance `m_Alpha` appliqué ; texte de
  pancarte masqué à opacité 0 dans l'aperçu.
- `.mat` : `m_ShaderKeywords` ligne unique, file de rendu
  personnalisée (>= 3000 transparent, 2450–2999 cutout),
  `_Alpha`/`_Opacity`, `_BaseColor` prioritaire quand l'albédo
  est `_BaseMap`/`_BaseColorMap`/`_BaseTexture`/`_BaseTex`.
- Albédo : noms de propriétés élargis ; à défaut, slot texture
  GUIDé inconnu au nom albédo-évocateur, ou unique slot GUIDé du
  matériau (hors normal/émission/masque…), pris comme albédo.
- Texture albédo non résolue et couleur quasi blanche :
  `unresolved` nommé (placeholder orange + étiquette, raison dans
  le rapport `[Textures]`), jamais le blanc silencieux. Couleur
  franche : elle reste affichée (fidèle à Unity texture None),
  raison au rapport. Fichier trouvé mais non décodable : plus de
  texture promise à l'aperçu, source conservée pour l'export.
- FBX : `Visibility` < 0,5 et glTF `KHR_node_visibility: false`
  -> nœud `visible: false` -> GameObject inactif à l'import,
  comme Unity. Texture diffuse reconnue sur
  `diffuse|base_color|albedo` (préfixes Maya/3dsMax compris),
  matériau connecté à la Geometry rattaché à ses nœuds,
  propriété matériau `Opacity` relue.
- `IMPORTER_VERSION` 49 -> 50, `APP_VERSION` 2026.12.28.7 :
  bandeau de réimport pour les projets déjà importés (ADR-0045).
  Compteurs inchangés (71 outils WebMCP, 42/42/9), aucun
  changement de schéma serveur.

## Limites honnêtes

- Un matériau dont le shader custom discarde les fragments
  (invisible par code ShaderLab) reste rendu avec son aperçu
  approché : le vrai shader ne tourne pas dans le navigateur.
- CanvasGroup appliqué à l'import en opacité des objets : un
  réexport écrit cette opacité dans les matériaux/UI, le
  CanvasGroup d'origine n'est pas recréé tel quel.
- Validation finale : réimport du zip de la vallée par Nicolas +
  capture du même angle ; si un blanc persiste, son nom dans la
  Hierarchy + le rapport `[Textures]` de la Console diront
  exactement quel slot/quelle texture est en cause.

## Vérification

`client/test-project-zip.ts` § 12 : fixture scène + `.mat`
(MeshFilter+collider sans renderer masqué, MeshFilter None sans
cube, slot vide nommé + slot bois texturé, texture albédo absente
placeholder nommé + rapport, `_Color` alpha 0 ancien format,
`_BaseColor` alpha/teinte avec `_BaseMap`, slot ShaderGraph pris
comme albédo, CanvasGroup alpha 0 sur enfant UI).
`client/test-imported-assets.ts` § ADR-0051 : FBX ASCII nœud
`Visibility 0` caché, texture `Maya|baseColor` et matériau
connecté à la Geometry rattachés.
