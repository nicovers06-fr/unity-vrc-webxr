# ADR-0031 — Sol par défaut : damier gris carrelé, logos Udon et TypeScript en alternance (texture procédurale)

Statut : Accepté (2026-12-28, demande de Nicolas : « Modifie le sol
par défaut en prenant comme référence cette image (plus
spécifiquement les logos et la couleur) mais alterne les logo de udon
et de typescript », capture Unity de la scène par défaut VRChat :
sol gris foncé carrelé, grille fine, logo « udon » en filigrane
répété sur chaque carreau).

## Contexte

1. Le Ground du modèle « Map VRChat » (`defaultScene`) était un plane
   gris-bleu uni (`#707a88`), sans rapport avec le sol de la scène
   par défaut VRChat de la référence (gris ~`#606063` éclairé,
   carreaux à joints et sous-grille, « udon » en filigrane).
2. L'éditeur scripts en TypeScript → Udon# : Nicolas veut les deux
   logos en alternance, pas seulement Udon.
3. Contraintes du repo : aucun PNG binaire source (push GitHub
   UTF-8 uniquement, ADR-0017), export Unity honnête (ADR-0011/0029 :
   jamais de GUID inventé), projets existants jamais écrasés
   (1 projet par room, ADR-0013).

## Décision

- **Texture procédurale en code pur** (`client/src/groundTexture.ts`) :
  raster 512×512, 2×2 carreaux en damier subtil, joints + sous-grille
  4×4 + points d'intersection comme la référence ; carreaux pairs =
  mot « udon » en filigrane sombre, carreaux impairs = carré bleu
  TypeScript « TS » blanc. Logos en tracés vectoriels (segments +
  arcs) rendus par champ de distance signé : nets, déterministes,
  sans police ni image source. Le même raster sert à l'aperçu Scene
  (`THREE.DataTexture`, clonée par matériau pour le tiling) et à
  l'export (encodeur PNG pur, blocs zlib stockés).
- **Valeurs claires multipliées par la couleur** : la texture est
  claire, la couleur du matériau (`#4e4e52`, gris de la référence)
  la teinte — dans l'éditeur comme dans Unity (`_Color × _MainTex`).
  Régler Color/Tiling dans l'Inspector reste donc significatif.
- **Portée strictement « nouveau projet »** : seul le Ground de
  `defaultScene()` naît avec `material.textureId =
  "udon-typescript-checker"` et tiling 5×5 (carreau de 2 m sur le
  plane 20×20 m). `MaterialSettings.textureId` (défaut `""`) est
  normalisé défensivement : un ancien projet/room sans ce champ
  garde son sol intact, rien n'est migré en douce. Un plane/floor
  ajouté à la main ne reçoit pas la texture d'office.
- **Réglable et retirable** : Inspector > Mesh Renderer > Texture
  (Aucune / Sol Udon-TypeScript), parité WebMCP `set_material`
  (`texture`, compteur 71 inchangé) et `list_materials`
  (`textureId`).
- **Export Unity cohérent** : si un matériau utilise la texture,
  vrai fichier `Assets/Textures/UdonTypeScriptGround.png` (généré,
  `ExportFile.binary`) + `.meta` TextureImporter (wrap Repeat,
  sRGB, aniso 4), `_MainTex` du `.mat` référencé par le GUID du
  `.meta` avec le tiling, commentaire « # Texture : … » dans le
  `.mat`, README d'import mentionnant `Assets/Textures`. Le nom du
  matériau est suffixé `_udon-ts`. Réouverture : round-trip exact
  (scene.json) et import générique (reconnaissance au commentaire
  du `.mat`, le PNG est régénéré, pas importé).

## Conséquences

- Nouveau projet / New Scene / nouvelle room « nouveau projet » :
  sol damier Udon/TypeScript immédiat, exportable tel quel.
- Projet solo sauvegardé et rooms existantes : inchangés jusqu'à ce
  que Nicolas applique la texture lui-même (Inspector ou WebMCP).
- Zip d'export ~0,8 Mio plus lourd quand la texture est utilisée
  (PNG 512 stocké non compressé) ; Unity le compressera à l'import.
- Tests : `client/test-ground-texture.ts` (modèle, non-écrasement
  des anciens projets, alternance des logos au pixel, PNG, export,
  round-trips).
