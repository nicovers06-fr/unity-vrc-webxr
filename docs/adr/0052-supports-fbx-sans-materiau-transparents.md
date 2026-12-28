# ADR-0052 — Supports FBX sans matériau (pont/escalier blancs) + transparence .mat

Statut : accepté (2026-12-29). Précise les ADR-0039/0051
(textures/matériaux, invisibles et texture bois).

## Contexte

Capture v50 de Nicolas : « ça n'a rien changé. Typiquement le
blanc sur le pont ou les marches d'escalier sont censés être
transparents ! » Panneaux blancs entre les garde-corps du pont,
marches d'escalier blanches.

Diagnostic sur le zip réel de la vallée
(`Nicovers06WorldProject.zip`, scène 526 objets, `Vallee.fbx`
94 nœuds, 54 matériaux embarqués) :

- Le pont (« Passerelle · tablier cintré et garde-corps »,
  matériaux Mélèze doré / Bois clair / Bois teinté) et l'escalier
  (« Escalier sinueux de la terrasse », Dalle 0/2) sont corrects.
- Les blancs sont deux autres nœuds du même FBX :
  « Collision tablier passerelle » (432 triangles, les panneaux
  entre garde-corps) et « Collision escalier terrasse »
  (30 triangles, les marches). Ce sont les **seuls** nœuds
  géométrie du FBX **sans aucun matériau connecté**
  (`materialIndices: []`) : supports de collision invisibles
  dans Unity.
- L'importeur v50 ne leur appliquait aucun slot matériau et
  l'objet gardait la couleur par défaut opaque `#c8ccd4` :
  blanc silencieux, exactement le signalement. L'ADR-0051 ne
  couvrait pas ce chemin (il visait MeshFilter/scène/UI/.mat).
- Vérifié à l'import du zip réel : avant, ces deux objets
  étaient les seuls meshes actifs rendus sans matériau source ;
  après, `rendererEnabled: false`, pont et escalier inchangés.

Chemins transparents voisins audités dans les `.mat` réels du
projet (TunnelOverlay custom : `RenderType=Transparent`,
`Queue=Overlay`, `Blend SrcAlpha OneMinusSrcAlpha`, `ZWrite Off`,
`_Color.a` 0, `m_CustomRenderQueue: -1`) :

1. Shader custom : transparence portée par le ShaderLab
   (Tags/Blend), pas par le `.mat` — non relue.
2. Blend explicite `_SrcBlend/_DstBlend` (Standard réglé à la
   main, VRChat/Poiyomi, Legacy Transparent) sans `_Mode` ni
   mot-clé ni queue personnalisée — ignoré.
3. `_Surface` URP (0 opaque, 1 transparent) confondu avec
   `_Mode` Built-in (1 = cutout) : transparent URP rendu cutout,
   alpha ignoré.
4. `m_InvalidKeywords` comptés comme mots-clés actifs.

## Décision

- Nœud FBX avec géométrie et **aucun matériau connecté**
  (`materialIndices: []`, format `fbx` uniquement) : support
  invisible — `rendererEnabled: false`, mesh/collider/
  sélection/export conservés (export `m_Enabled: 0`), ligne
  « [Meshes] Supports invisibles : … » nommée dans le rapport
  d'import. Vaut pour le template d'instance de modèle et pour
  un MeshFilter de scène référençant cette géométrie sans .mat
  explicite (le repli « matériau d'un autre nœud » est supprimé
  quand le nœud exact existe). OBJ/glTF gardent leur matériau
  par défaut (spec glTF : blanc) ; géométrie orpheline sans
  Model inchangée.
- `.mat` : blend `_SrcBlend/_DstBlend` relu (SrcAlpha=5,
  One=1, OneMinusSrcAlpha=10 → fade/transparent) ; shader
  custom du zip relu (Tags RenderType Transparent/
  TransparentCutout, Queue Transparent/Overlay/AlphaTest,
  Blend SrcAlpha…, `Cull Off` → double face) ; `_Surface` URP
  distingué de `_Mode`, `_AlphaClip` = cutout ; seuls
  `m_ValidKeywords` comptent ; alpha `_Tint`/`_AlbedoColor`
  relus comme couleur de base.
- `IMPORTER_VERSION` 50 -> 51, `APP_VERSION` 2026.12.29.1 :
  bandeau de réimport pour les projets déjà importés
  (ADR-0045). Compteurs inchangés (71 outils WebMCP, 42/42/9),
  aucun changement de schéma serveur.

## Limites honnêtes

- Un nœud FBX sans matériau que l'auteur voulait visible en
  blanc par défaut Unity devient invisible ici ; il reste dans
  la Hierarchy, sélectionnable, et réactivable dans
  l'Inspector (renderer). Le rapport d'import le nomme.
- Les overrides d'enfant de modèle à fileID hash (table
  `internalIDToNameTable` vide, `fileIdsGeneration: 2`) restent
  non mappés quand ils visent un enfant précis : signalés dans
  le rapport, jamais appliqués au hasard.
- Validation finale : réimport du zip de la vallée par Nicolas
  + capture du même angle (pont sans panneaux blancs, marches
  de l'escalier en dallage).

## Vérification

Import du zip réel de la vallée en local : « Collision tablier
passerelle » et « Collision escalier terrasse »
`rendererEnabled: false`, « Passerelle · tablier… » bois et
« Escalier sinueux… » dallage inchangés, tunnels custom
transparents alpha 0.
`client/test-project-zip.ts` § 13 : fixture FBX pont bois +
deux supports sans matériau (invisibles, mesh conservé,
rapport nommé), blend sans _Mode, shader custom overlay,
_Surface URP, mot-clé invalide ignoré.
