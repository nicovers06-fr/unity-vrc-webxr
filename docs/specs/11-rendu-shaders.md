# Spec 11 — Rendu de la vue principale et shaders Unity/VRChat

Décision : [ADR-0029](../adr/0029-rendu-sans-clignotement-shaders-unity-vrchat.md).
Doc utilisateur : `docs/utilisateur/shaders.md` (`/docs/shaders`).

## Rendu sans clignotement (`Editor3D.ts`, `viewportResize.ts`)

- Boucle **unique** `renderer.setAnimationLoop(this.tick)` :
  requestAnimationFrame fenêtre hors VR, rAF XR en session immersive.
  Annulée dans `dispose()` (`setAnimationLoop(null)`), aucun second
  rAF ni `setInterval` de rendu, aucun `setState` React par frame
  (les callbacks ne partent que sur interaction/Play).
- `Editor3D.resize()` (ResizeObserver, sortie VR) **n'applique rien** :
  il enregistre la demande dans `ViewportResizeGate` (déduplication
  taille+pixelRatio, coalescing : seule la dernière demande compte,
  aller-retour vers la taille appliquée = aucune réallocation).
  `tick()` applique le resize en attente **juste avant**
  `renderer.render()` : la réallocation du drawing buffer (qui
  l'efface) et le rendu sont présentés dans la même frame — c'était
  la cause du clignotement (setSize hors frame + buffer vide présenté).
- Canvas CSS 100%×100% du conteneur, `setSize(w, h, false)` (aucun
  style px, pas de boucle ResizeObserver), pixelRatio ∈ [0.5, 2],
  renderer `alpha: false`, `powerPreference: "high-performance"`,
  clearColor opaque = fond de scène.
- Preuve/diagnostic : `Editor3D.frameCount`,
  `Editor3D.resizeAppliedCount`, exposés en WebMCP
  `get_editor_state` → `renderLoop`. Test :
  `bun client/test-viewport-resize.ts`.

## Shaders (`shaders.ts`, source unique)

- `SHADER_CATALOG` : 31 shaders — Unity Built-in RP, VRChat/Mobile
  (Quest), Skybox, Particules, UI/Sprites, custom ShaderLab. Champs :
  `id`, `name` (nom exact du menu Shader d'Unity), `group`,
  `description` FR, `platform` (`quest`|`pc`), `preview`
  (`lit|unlit|transparent|cutout|additive|toon|custom`), `props`
  éditables, `builtinFileId` quand vérifié (Standard 46, Standard
  Specular 10752, Unlit/Color 10755).
- Modèle : `GameObjectData.material: MaterialSettings`
  (`shaderId`, `opacity`, `emissionColor`, `emissionIntensity`,
  `cutoff`, `tilingX/Y`, `customShaderName`, `customShaderCode`) ;
  `color`/`roughness`/`metalness` restent sur l'objet.
  `normalizeMaterial(raw, kind)` : défauts par kind, bornes, repli
  Standard si id inconnu — anciens JSON/rooms/prefabs compatibles.
- Inspector (Mesh Renderer) : sélecteur groupé par `group`, badge
  Quest OK/PC, description, propriétés selon `props`, éditeur
  ShaderLab custom (template `CUSTOM_SHADER_TEMPLATE`, contrôles
  `validateCustomShader`). Project > Materials : tuile par matériau
  avec nom du shader.
- Aperçu Scene (`Editor3D.previewMaterial`/`updateObjectVisual`) :
  famille `lit|custom` = `MeshStandardMaterial` (roughness/metalness/
  émission), autres = `MeshBasicMaterial` plat ; transparence,
  alphaTest (cutout), blending additif selon la famille. Rebuild de
  l'objet si la famille change. Approximation assumée et documentée.
- Export (`model.ts:buildUnityExport`) : nom de matériau
  `materialName` inclut shader/opacité/émission/cutoff/tiling/custom.
  `.mat` : `_Color` (alpha = opacité), `_Glossiness`, `_Metallic`,
  `_Cutoff`, `_EmissionColor` HDR, tiling `_MainTex` ; référence
  shader = fileID built-in vérifié, GUID du `.shader` custom exporté
  dans `Assets/Shaders/`, sinon commentaire « Shader visé : … » +
  marche à suivre + Standard en attendant (aucun GUID inventé).
  README du zip : section matériaux/shaders.
- Import (`projectZip.ts:parseMaterial`) : shader reconnu par
  commentaire « Shader visé/custom », fileID built-in, ou GUID d'un
  `.shader` du zip (nom + code relus) ; opacité/émission/cutoff/
  tiling relus. Shader inconnu sans commentaire = Standard.
  Invisibles et texture jamais blanc silencieux (ADR-0051) :
  MeshFilter sans renderer/None, slot matériau vide nommé, alpha
  Image/Sprite/texte/CanvasGroup, `m_ShaderKeywords` ancien
  format + file de rendu + `_Alpha`, `_BaseColor` avec `_BaseMap`,
  albédo ShaderGraph/noms élargis, texture albédo non résolue =
  placeholder orange nommé (couleur franche conservée), nœud
  modèle caché inactif, texture FBX `baseColor` rattachée.
  Supports transparents (ADR-0052) : géométrie FBX sans aucun
  matériau connecté = support de collision invisible
  (`rendererEnabled: false`, mesh/collider conservés, rapport
  « [Meshes] Supports invisibles » nommé ; OBJ/glTF gardent leur
  matériau par défaut), blend `_SrcBlend/_DstBlend` relu sans
  `_Mode`, transparence du shader custom relue dans le ShaderLab
  (Tags RenderType/Queue, Blend, Cull Off), `_Surface` URP
  distingué de `_Mode`, seuls `m_ValidKeywords` comptent.
- Validations (`validateVRChat`) : Quest → un avertissement agrégé
  « Shaders non Quest » avec remplacement conseillé ; Skybox sur mesh
  signalé ; erreurs de structure ShaderLab par objet.
- WebMCP (compteur inchangé, 71) : `set_material` étendu (énumération
  `SHADER_IDS` dérivée du catalogue, opacité/émission/cutoff/tiling/
  custom, erreurs FR), `list_materials` renvoie matériaux + catalogue
  complet, `list_objects`/`get_object` exposent le shader.
- Tests : `bun client/test-shaders.ts` (catalogue, défauts, export
  .mat/.shader, validations, import zip sans JSON exact).

## Limites connues

- Pas de Shader Graph, pas de compilation ShaderLab dans le
  navigateur (contrôle de structure seulement) ; le shader
  Unity/VRChat/Poiyomi réel n'est pas exécuté, aperçu approché.
- DDS/EXR/HDR non décodés (avertissement explicite, source conservée).
- Les GUID des shaders VRChat/Mobile dépendent du package SDK
  installé : branchement en un clic par matériau dans Unity,
  documenté dans chaque `.mat` concerné et le README du zip.

## Placement et textures façon Unity (ADR-0039)

- Rotations en algèbre Unity (Euler ZXY, ordre YXZ) partout : import
  YAML/quaternion, aperçu Three.js, gizmo, reparentage, modifications
  de prefab (`client/src/unityTransform.ts`).
- Transforms FBX complets (Pre/PostRotation, pivots, offsets,
  RotationOrder, géométrique), axes GlobalSettings, ModelImporter
  `.meta` (`globalScale`/`useFileScale`), racine synthétique des
  instances de modèle, modifications de prefabs imbriqués par GUID.
- Matériaux `.mat` complets (albédo `_MainTex`/`_BaseMap`, normal,
  émission, slots, tiling + offset, cutoff, mode de rendu, double
  face) ; `.mat` source réutilisé tel quel tant que non édité.
- Textures PNG/JPG/WebP/GIF/BMP + TGA/PSD décodés maison, réglages
  TextureImporter (sRGB, wrap, filtre, aniso) ; matériaux embarqués
  FBX/OBJ/glTF extraits ; multi-matériaux par sous-mesh (groupes) ;
  couches de terrain + alphamap.
- Tests : `bun client/test-unity-transform.ts`,
  `bun client/test-imported-assets.ts`, `bun client/test-project-zip.ts`.

## Conversion Unity → Three.js anti-miroir (ADR-0041)

- Le modèle/export/WebMCP sont en coordonnées Unity (gaucher, +Z
  avant) ; le rendu Three.js (droitier, -Z avant) convertit à la
  frontière (`unityTransform.ts`) : position (x,y,-z), euler YXZ
  (-x,-y,z), quaternion (-x,-y,z,w), échelle inchangée, cap -yaw.
  Géométrie importée (stockée Unity) convertie une fois au rendu :
  Z nié positions/normales, enroulement inversé, UV inchangées.
  Gizmo/saisie VR/présence/scripts Play reconvertis en Unity à la
  sortie. Boussole : axes Unity dans le monde Three.js (+Z Unity =
  -Z Three.js), face côté -Z Unity, dessus nord (+Z Unity) en haut.
- Modèles manquants : LODGroup (classe 205) aperçu sur le niveau le
  plus fin, niveaux supérieurs masqués aperçu seulement ;
  SkinnedMeshRenderer en pose de repos dite comme telle ;
  placeholder orange visible/sélectionnable (même inactif/renderer
  désactivé) en profondeur normale, étiquette du nom bornée à 3 m
  monde contre-échelonnée et compensation de taille minimale en
  monde ancêtres compris (`previewScale.ts`, ADR-0047 — jamais
  dimensionnées en local puis multipliées par l'échelle glTF) ;
  Canvas/texte pur RectTransform sans fond blanc ; géométrie vide
  et formats non décodés (.blend/.dae…) nommés dans le rapport
  `[Meshes]`.
- Tests : `bun client/test-unity-transform.ts`,
  `bun client/test-unity-to-three.ts`, `bun client/test-scene-compass.ts`,
  `bun client/test-preview-scale.ts`.

## Images importées, overrides de modèle, couleurs de sommets (ADR-0055)

- Texture importée : la base se décode en asynchrone, les clones
  par slot (tiling/offset/wrap/sRGB) sont créés tout de suite ;
  à la fin du décodage l'image est posée sur chaque clone créé
  entre-temps (`importedTextureClones`, clé `assetId#révision`),
  sinon ils échantillonnent une texture vide pour toujours
  (« images non chargées », écran ProTV noir). URL blob révoquée
  succès/erreur, registre purgé au dispose de l'ancienne révision.
- Overrides `m_Materials.Array.data[n]` d'enfants de modèle
  (FBX/OBJ/glTF) sans cible fileID (`.meta`
  `internalIDToNameTable: []`) : appariement sémantique prudent
  par jetons normalisés (nom du nœud poids 2, matériaux
  embarqués poids 1, contre le nom du `.mat`), glouton sans
  doublon, slot au meilleur recouvrement, règle de reste
  (un seul GUID = tous les nœuds mesh restants), sinon signalé
  non appliqué — jamais deviné. Le chemin fileID exact
  (ADR-0043) reste prioritaire quand la table existe.
- Couleurs de sommets : FBX `LayerElementColor`, glTF
  `COLOR_0`, mesh Unity canal 3 ; persistées IndexedDB ;
  `material.vertexColors` seulement si le shader source lit
  `COLOR`, rendu seulement si la géométrie porte l'attribut
  `color` (jamais d'attribut absent noir).
- Chemins/anneaux sculptés sans texture ni UV dans le projet
  source : couleur unie fidèle, aucune texture inventée.
- Tests : `bun client/test-import-placement.ts` (fixture
  IronMan/logo/socles, valeurs vallée).

## Couleurs matériau sRGB et aperçu Unity/VRChat (ADR-0056)

- Propriété couleur de matériau Unity = fournie en **sRGB**
  même en projet Linear (Unity linéarise pour le shader,
  Three.js linéarise pour le rendu) : import `.mat` identité
  (`unityMaterialRgbToSrgbHex`), export `.mat` régénéré en
  sRGB (`srgbHexToUnityMaterialRgb`), aller-retour exact.
  Ne jamais convertir linéaire -> sRGB à l'import : albédos
  délavés (boutons vallée #819b8e au lieu de #385445,
  supports #aa8b76/#66422e, chemin #c4aa8b/#8c6642, dallage
  #d3cac0/#a69687 — ADR-0054 corrigé).
- Couleurs de sommets : attribut brut sans conversion, comme
  Unity (le shader source décide, ex. `VertexColorLit` lit
  `COLOR` tel quel) ; rendu seulement si `vertexColors` et
  attribut présents.
- Aperçu : tone mapping Neutral (pas ACES, qui désature),
  `scene.environmentIntensity = 0.35` (RoomEnvironment en
  appoint, pas d'IBL de pièce à pleine intensité), ambiant
  hémisphérique type trilight Unity.
- Tests : `bun client/test-import-placement.ts` § ADR-0056
  (quatre objets vallée aux valeurs/GUID réels, export
  aller-retour), `bun client/test-project-zip.ts`
  (`_BaseColor` sRGB).

## Round-trip exact : matériaux relus depuis les .mat (ADR-0057)

- Réouvrir notre export ne fige plus les albédos de l'importeur
  qui l'a produit : chaque slot matériau (scène + prefabs du
  projet) est rafraîchi depuis le `.mat` du zip (GUID source,
  sinon GUID déterministe du `.mat` régénéré — matériau édité
  ici préservé), relu par le parseur courant. Sans cela,
  réimporter l'export (bandeau 1 clic quand le zip conservé est
  cet export) rendait délavés/blancs pour toujours (« visuellement
  rien n'a changé » v55, chemin/cercle blancs à grille, boutons
  rosés). Slot sans `.mat` dans le zip = valeurs JSON conservées,
  aucune couleur inventée ; nombre de slots rafraîchis dit dans
  les avertissements `[Matériaux]`.
- Clé de reconstruction Editor3D (`materialKeyOf`) : valeurs de
  slot + textures/révisions — un réimport même session/mêmes id
  ne garde aucun matériau Three.js ancien.
- Test : `bun client/test-project-zip.ts` §1b (export ancien
  figé délavé/blanc réimporté, albédos restaurés, édité préservé).
