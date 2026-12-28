# ADR-0029 — Rendu sans clignotement (resize dans la frame rAF) et shaders Unity/VRChat en catalogue

Statut : Accepté (2026-12-28, demandes de Nicolas : « gère le
clignotement de la vue principale… requestAnimationFrame » puis
« ajoute la gestion des shaders et particulièrement ceux Unity/VRChat »).

## Contexte

1. **Clignotement de la vue Scene.** La boucle de rendu utilisait déjà
   `renderer.setAnimationLoop` (requestAnimationFrame fenêtre, rAF XR
   en session). La cause réelle : le `ResizeObserver` appelait
   `renderer.setSize()` immédiatement, entre deux frames. `setSize`
   réalloue le drawing buffer WebGL et l'efface ; le compositeur
   pouvait présenter ce buffer vide avant le prochain rendu → flash,
   surtout pendant les animations de panneaux (swipe), les drags de
   séparateurs et les changements de layout. En plus, `setSize` était
   appelé même à taille inchangée (déclenchement initial du
   ResizeObserver, layouts voisins), et le style px du canvas pouvait
   relancer le layout.
2. **Shaders.** Les matériaux ne géraient que couleur/roughness/
   metalness et l'export pointait toujours sur le shader Standard.

## Décision

### Rendu

- **Boucle unique** `setAnimationLoop` (rAF), annulée au démontage
  (`dispose`), aucun `setState` React par frame, compteur de frames
  exposé (`Editor3D.frameCount`, WebMCP `get_editor_state.renderLoop`).
- **Resize coalescé dans la frame** (`client/src/viewportResize.ts`,
  `ViewportResizeGate`) : `Editor3D.resize()` ne fait qu'enregistrer
  la demande (dédupliquée, seule la dernière compte) ; `tick()`
  l'applique juste avant `renderer.render()`. Réallocation + rendu
  sont présentés ensemble, aucun buffer effacé ne clignote.
- Canvas en taille CSS 100% du conteneur, `setSize(w, h, false)`
  (pas de style px, pas de boucle ResizeObserver), pixelRatio
  plafonné à 2 et stable, renderer `alpha: false` + clearColor
  opaque (un buffer frais montre le fond de scène, pas un flash).
- Test `client/test-viewport-resize.ts` : déduplication, coalescing
  de rafale, aller-retour sans réallocation, bornes.

### Shaders

- **Catalogue source unique** `client/src/shaders.ts` (31 entrées) :
  Unity Built-in RP (Standard, Standard Specular, Unlit/*, Legacy,
  Mobile), VRChat/Mobile Quest (Standard Lite, Diffuse, Bumped
  Diffuse, Bumped Mapped Specular, MatCap Lit, Toon Lit, Toon
  Standard, Worlds/Supersampled UI, Particles Additive/Multiply),
  Skybox, Particules, UI/Sprites, custom ShaderLab. Chaque entrée :
  nom Unity exact, groupe, description FR, plateforme Quest/PC,
  famille d'aperçu, propriétés éditables, fileID built-in si vérifié.
- **Modèle** : `GameObjectData.material` (`MaterialSettings` : shader,
  opacité, émission, cutoff, tiling, nom+code custom) ; color/
  roughness/metalness restent sur l'objet (compatibilité).
  `normalizeMaterial` fusionne les défauts par kind (zones
  translucides Unlit/Transparent, écrans/pads émissifs) pour les
  anciens projets/rooms/prefabs.
- **Inspector** : sélecteur groupé, badge Quest/PC, propriétés selon
  le shader, éditeur ShaderLab custom (template, contrôle de
  structure). **Aperçu Scene approché par famille** (lit PBR, plat
  unlit/toon, transparent, cutout, additif), étiqueté comme tel.
- **Export .mat honnête** : Unity référence un shader par fileID+GUID,
  jamais par nom. FileID built-in vérifiés écrits tels quels
  (Standard 46, Standard Specular 10752, Unlit/Color 10755, guid
  `0000000000000000f000000000000000`). Custom : vrai
  `Assets/Shaders/*.shader` + `.meta`, référencé par GUID. Autres
  (dont VRChat/Mobile, GUID dépendant du package SDK) : commentaire
  « Shader visé : … » + marche à suivre dans Unity, référence
  Standard en attendant, propriétés déjà reportées — **jamais de GUID
  inventé** (même honnêteté que les placeholders ADR-0011).
- **Import zip** : shader reconnu par le commentaire « Shader visé »,
  le fileID built-in, ou le GUID d'un `.shader` du zip (code relu).
- **Validations** : plateforme Quest = avertissement agrégé des
  shaders non VRChat/Mobile avec remplacement conseillé ; shader
  Skybox sur mesh signalé ; ShaderLab custom contrôlé.
- **WebMCP parité sans changer le compteur (71)** : `set_material`
  étendu (shader énuméré depuis le catalogue, opacité, émission,
  cutoff, tiling, custom) et `list_materials` renvoie le catalogue.

## Conséquences

- La vue principale ne présente plus de buffer effacé lors des
  resize/animations de panneaux ; preuve par test du gate +
  compteurs `frameCount`/`resizeAppliedCount` lisibles en WebMCP.
- Un monde Quest peut être préparé avec les bons shaders dès
  l'éditeur ; le branchement final des VRChat/Mobile reste un clic
  par matériau dans Unity (documenté dans le .mat et le README du
  zip), faute de GUID fiable hors du package SDK installé.
- Pas de Shader Graph, pas de textures importées : les slots texture
  (tiling reporté) se branchent dans Unity. Aperçu navigateur
  approché, jamais présenté comme le rendu Unity.
