# ADR-0044 — Encodage YAML/zip, racine de modèle unique, pancartes TMP, placeholders orange nommés

Statut : accepté (2026-12-28). Précise l'ADR-0039 (racine synthétique
des instances de modèle : remplacée pour les modèles à un seul nœud
de tête), l'ADR-0042 et l'ADR-0043.

## Contexte

Capture téléphone spectateur de Nicolas après l'ADR-0043 (vallée
alpine) : ensemble cohérent (montagnes, chalet, pont, place,
mini-golf), mais quatre restes visibles :

1. **Titre « Portfolio XR - Vall xE9e alp… »** : Unity sérialise les
   chaînes non ASCII en scalaire YAML double-quoté échappé
   (`productName: "Portfolio XR - Vall\xE9e alpine"`). La lecture
   retirait les guillemets sans décoder `\xE9`, puis
   `cleanProjectName` remplaçait l'antislash par un espace. Même trou
   sur `m_Name`, `m_text`/`m_Text`, les valeurs de modifications de
   prefab, les champs de script et les noms de la table fileID des
   `.meta`. En plus, les noms d'entrées zip étaient toujours décodés
   en UTF-8, flag bit 11 ignoré : un zip CP437 (vieux outils Windows)
   donnait des noms de scène/fichiers cassés.
2. **Pancarte d'arche « tfolio XR » tronquée/décalée** : le texte
   TMP/UI était un sprite centré à police fixe condensée par
   `fillText(maxWidth)`, 3 lignes max. Alignement Unity
   (gauche/centre/droite), taille de police du rect, auto-size TMP
   (`m_enableAutoSizing`, min/max) et mode de débordement
   (`m_overflowMode`) n'étaient ni relus ni rendus.
3. **Bancs en pièces éclatées, clôture/portillon décalé** : la racine
   synthétique systématique des instances de modèle (ADR-0039)
   composait le quaternion d'instance — qui contient déjà la
   pré-rotation d'axe du nœud racine FBX (ex. -90° X Blender, fileID
   100000/400000) — avec celle du nœud enfant : double rotation
   autour du pivot, pièces éclatées dès que l'instance est tournée
   dans la scène. De plus, les géométries homonymes d'un même modèle
   (« Cube », « Cube »…) partageaient le même `assetId` IndexedDB
   (`mesh:<guid>:<nom>`) : toutes les pièces prenaient la première
   géométrie enregistrée.
4. **Placeholders blancs** (rivière, sol) au lieu de l'orange nommé
   prévu : ce n'étaient pas les placeholders de mesh (filaire orange
   `depthTest: false`), mais des slots matériau par défaut blancs
   (`.mat` absent du zip) et des plans Image/Sprite dont la texture
   référencée est absente — rendus blancs en silence.

## Décision

- **Scalaires YAML façon Unity** (`client/src/unityYaml.ts`, source
  unique) : décodage double-quoté (`\xXX`, `\uXXXX`, `\UXXXXXXXX`,
  `\n`, `\"`, `\\`…), simple-quoté (`''`), plain ; encodage à
  l'export comme Unity (plain si sûr, sinon double-quoté `\xXX` /
  `\uXXXX`) pour `m_Name`/`m_TagString`/nom de `.mat`. Appliqué à
  `productName`, noms/tags d'objets, textes TMP/UI/TextMesh, champs
  du catalogue et de script, valeurs de modifications de prefab,
  noms de la table fileID des `.meta`.
- **Noms d'entrées zip** (`decodeZipEntryName`) : champ extra 0x7075
  (nom Unicode) prioritaire, sinon UTF-8 si flag bit 11, sinon
  UTF-8 strict quand les octets le sont vraiment, sinon CP437
  (spécification ZIP).
- **Racine de modèle unique fusionnée** : un FBX/OBJ à un seul nœud
  de tête n'a pas de racine synthétique — ce nœud EST la racine
  d'instance Unity (renommée au nom du fichier, fileID
  100000/400000), les modifications d'instance remplacent ses
  composantes de transform. Racine synthétique conservée pour les
  modèles multi-têtes et glTF/GLB (glTFast). Le chemin Hierarchy du
  diagnostic perd donc le niveau doublon (« Banc (1) / Assise »).
- **Géométries homonymes** : `assetId` suffixé par l'index de
  géométrie quand le nom est répété dans le modèle.
- **Pancartes TMP/UI** : alignement horizontal/vertical, auto-size
  + min/max, débordement et couleur relus (enums numériques
  `m_horizontalAlignment`/`m_verticalAlignment`/`m_overflowMode`,
  `m_Alignment` UI, `m_fontColor`), éditables dans l'Inspector
  (catalogue), mods d'instance appliqués. Rendu
  (`client/src/textLayout.ts`, pur) : plan exactement à la taille du
  RectTransform, retour à la ligne par mots, auto-size borné qui
  tient en largeur et hauteur, Ellipsis/Truncate comme TMP,
  balises rich-text retirées (`<br>` = saut de ligne). Sans rect :
  sprite ajusté par la même mise en page.
- **Placeholders orange nommés** : `MaterialSettings.unresolved`
  (raison honnête, optionnel, rétrocompatible) posé quand le `.mat`
  ou le sprite/texture référencé est absent du zip, effacé quand la
  texture se résout. Aperçu : filaire orange `depthTest: false` +
  étiquette du nom de l'objet ; même étiquette sur les placeholders
  de mesh, remplissage orange (plus de blanc). Compteurs inchangés
  (71 outils WebMCP, 42/42/9), aucun changement de schéma serveur.

## Limites honnêtes

- Le zip réel de Nicolas n'étant pas accessible d'ici, la validation
  finale reste son réimport ; le diagnostic positions monde
  (ADR-0043) sert à chiffrer ce qui resterait faux.
- Rich-text TMP (`<size>`, `<color>` par segment) : balises retirées
  dans l'aperçu, pas interprétées ; le texte d'origine est conservé.
- Géométrie choisie par nom de table `.meta` quand plusieurs
  géométries portent le même nom : première correspondance (la table
  Unity ne distingue pas les homonymes autrement que par fileID).
- Image UI sans aucun sprite assigné dans Unity (`m_Sprite: {fileID: 0}`) :
  rendue comme Unity (plan de la couleur `m_Color`), pas un
  placeholder — seul un sprite référencé mais absent est orange.

## Vérification

`client/test-import-placement.ts` § ADR-0044 : décodage/encodage
YAML aller-retour, noms zip CP437/UTF-8/0x7075, mise en page texte
(wrap, auto-size, ellipsis, alignements), import réel
`productName`/`m_Name`/`m_text` en `\xE9` + TMP aligné gauche
auto-size ellipsis, `.mat`/sprite absents marqués non résolus, banc
FBX racine unique tournée (assise monde chiffrée, pas de double
rotation), pièces homonymes à géométries distinctes.
`client/test-project-zip.ts` : instance modèle racine unique
fusionnée. Toutes les suites `client/test-*.ts` + typecheck verts.
