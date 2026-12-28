# ADR-0046 — Conversion glTF/GLB en miroir X (glTFast), pas miroir Z

Statut : accepté (2026-12-28). Précise l'ADR-0039 (placement Unity
exact) pour les modèles glTF/GLB ; FBX et OBJ inchangés.

## Contexte

« Ben c'est toujours pas bon les bancs et pancartes » — puis le
diagnostic positions monde de Nicolas (526 GameObjects, importeur
v45) a chiffré le problème. Les bancs, pancartes et portails sont des
nœuds du modèle « Vallée (vallee.glb converti) », instance racine
`rot=(0,-180,0)`. Sous l'ancien code, leurs positions monde tombaient
à l'opposé des interactions Unity de la même scène :

- Rose des vents du modèle monde `(1.8, 0.3575, 10)` vs
  « Spawn · rose des vents du parvis » `(-1.8, 0.3679, -10)` ;
- Karaoké du modèle `(12.8509, 2.4357, -8.298)` vs écran ProTV
  `(-12.86, 2.36, 8.34)` ;
- Portail 01/02/03 loin de leurs centres d'interaction
  (Monopoly `(-1.8437, 24.1089)`, Nocturne `(1.6546, 26.177)`,
  Chess `(5.2164, 24.1516)` en XZ) ;
- bancs à euler décomposés incohérents (`(-36.4509,-90,-90)` vs
  `(3.6812,90,90.0001)`), pancartes parents à l'origine avec enfants
  texte décalés (Navigation/Accueil monde `(10.2567, 2.1603, 7.282)`).

Cause : la conversion glTF (droitier) → Unity (gaucher) de
`parseGltf` miroirait l'axe **Z** (position `(x,y,-z)`, quaternion
`(-x,-y,z,w)`). Or Unity importe le glTF via **glTFast**, qui depuis
sa 4.x inverse l'axe **X** — l'avant glTF `+Z` reste l'avant Unity
`+Z` (position `(-x,y,z)`, quaternion `(x,-y,-z,w)` ; guide de
migration glTFast : les modèles importés par l'ancienne convention
apparaissent tournés de 180° autour de Y). Miroir X et miroir Z
diffèrent exactement d'un demi-tour Y : combiné à la racine
d'instance `-180°` posée dans Unity pour orienter la vallée, tout le
modèle était tourné de 180° par rapport aux interactions, bancs et
pancartes compris. La hiérarchie elle-même était exacte (conjugaison
de matrice), c'est la convention d'axe qui était fausse.

## Décision

- `parseGltf` (`client/src/importedAssets.ts`) convertit en **miroir
  X** partout, comme glTFast ≥ 4.x : positions et normales de
  géométrie `(-x, y, z)`, sens des triangles inversé (le miroir
  renverse l'enroulement), UV V inversée comme avant, et chaque nœud
  (translation/rotation/échelle **ou** `node.matrix` column-major)
  conjugué par `diag(-1,1,1)` avant décomposition Unity — la
  composition parent/enfants reste exacte, aucun euler approché.
- FBX (axes GlobalSettings, miroir Z Y-haut) et OBJ (miroir Z, import
  Unity natif) ne changent pas.
- `IMPORTER_VERSION` 45 → 46, `APP_VERSION` 2026.12.28.3 : les
  projets déjà importés affichent le bandeau de réimport (ADR-0045),
  rouvrir ne réapplique pas le correctif. Compteurs inchangés
  (71 outils WebMCP, 42/42/9), aucun changement de schéma serveur.

## Limites honnêtes

- Un projet Unity ayant importé son glTF avec glTFast < 4.x (ancienne
  convention miroir Z, avant 2023) ou un autre importeur en miroir Z
  verrait son modèle tourné de 180° ici ; la convention retenue est
  celle de glTFast actuel, confirmée par le diagnostic de la vallée
  (rose sur le spawn, karaoké sur l'écran ProTV, portails sur leurs
  centres). Le zip réel de Nicolas n'étant pas accessible d'ici, la
  validation finale reste son réimport + capture.
- Les géométries glTF déjà persistées en IndexedDB par un import
  v45 gardent l'ancien miroir jusqu'au réimport du zip (bandeau).

## Vérification

`client/test-imported-assets.ts` § ADR-0046 : fixture reconstruisant
les nœuds glTF exacts du diagnostic (rose des vents, Banc · entrée,
Banc · face au parvis, Portail 01/02/03, Pancarte · Navigation +
enfants texte Accueil/À propos) — local Unity `(-x,y,-z)` de
l'ancien local, monde sous racine `-180°` égal à l'ancien local
(rose `(-1.8,-10)` sur le spawn, portails sur leurs centres,
Accueil monde `(-10.2567, 2.1603, -7.282)`, parent Navigation
Rx-90 / enfants Rx+90, orientations bancs vérifiées au quaternion).
Attentes glTF existantes mises à jour (translation, `node.matrix`,
bounds géométrie en miroir X) ; suites FBX/OBJ inchangées et vertes.
