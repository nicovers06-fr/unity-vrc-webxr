# ADR-0057 — Round-trip exact : matériaux rafraîchis depuis les .mat du zip

Statut : accepté (2026-12-29). Précise les ADR-0038 (round-trip
exact), 0045 (réimport), 0048 (révision d'asset) et 0056
(couleurs sRGB).

## Contexte

Retour Nicolas après l'importeur v55, vallée réimportée :
« oui ben visuellement rien n'a changé ». Capture v55 : chemin et
cercle sous la statue **blancs à grille**, boutons sous la pancarte
rosés/clairs au lieu du vert foncé, supports clairs — alors que
l'import générique du zip Unity réel donne les bons albédos
(boutons `#385445`, supports `#66422e`, chemin `#8c6642`, dallage
`#a69687`, vérifié en local sur `Nicovers06WorldProject.zip`,
526 objets) et que l'éclairage d'aperçu ne peut pas blanchir ces
albédos (cube témoin `#c8ccd4` rendu ~`#bfc1c7`/`#d5d8e1` : un
chemin `#8c6642` ou même délavé `#c4aa8b` ne rend pas `#f0eff1`).

Cause reproduite en local (import zip réel → export → réimport) :
le **round-trip exact** de notre export (`<Nom>.scene.json` +
`VRChatEditorProject.json`) restaurait la scène JSON telle quelle,
sans jamais relire les `.mat` pourtant présents dans le zip
(sources réincluses telles quelles si non éditées). Un export
produit par un importeur ancien fige donc ses albédos délavés
(ADR-0054 : bouton `#819b8e`, chemin `#c4aa8b`, dallage
`#d3cac0`) ou blancs (avant ADR-0051) **pour toujours** : chaque
réimport de cet export — y compris le bandeau « réimport en un
clic » quand le zip source conservé en IndexedDB est notre propre
export — rendait les anciennes valeurs, et les correctifs
d'importeur (v53/v54/v55) restaient invisibles. Reproduction
chiffrée avant correction : export aux couleurs figées ci-dessus
réimporté → mêmes couleurs figées, `exactRoundTrip: true`, alors
que `Assets/Materials/BoutonPancarte.mat` du même zip porte
`_Color {0.22, 0.33, 0.27}`.

Deuxième verrou, même session : la clé de reconstruction Editor3D
ne contenait pas les valeurs de slot matériau. Un réimport
réutilisant les mêmes id d'objets (round-trip exact) conservait
l'ancien matériau Three.js pour les champs cuits à sa création
(`vertexColors`, face, famille, map) — seule la couleur était
réappliquée par `updateObjectVisual`.

## Décision

- `client/src/projectZip.ts` (`refreshExactSceneMaterials`) : en
  round-trip exact, chaque slot matériau de la scène **et des
  prefabs du projet** est rafraîchi depuis le `.mat` correspondant
  du zip — par GUID source (`sourceMaterialGuid`, matériau non
  édité : le `.mat` source réinclus fait foi), sinon par le GUID
  déterministe du `.mat` régénéré (`guidFrom(materialNameForSlot)`,
  nom encodant couleur/réglages : un matériau édité ici retrouve
  ses propres valeurs, rien n'est écrasé). Couleur, roughness,
  metalness et réglages (textures albédo/normal/émission, slots
  extra, `unresolved`, `vertexColors`, provenance) viennent du
  `.mat` relu par le parseur courant — donc avec les correctifs
  de l'importeur courant. Un slot sans `.mat` dans le zip
  (matériau embarqué de modèle, source absente) garde ses valeurs
  JSON. Le nombre de slots réellement changés est dit dans les
  avertissements d'import (`[Matériaux] N slot(s)…`), jamais en
  silence.
- `client/src/Editor3D.ts` (`materialKeyOf`, ex-`textureKeyOf`) :
  la clé de reconstruction inclut les valeurs de slot (couleur,
  roughness, metalness, shader, opacité, mode de rendu, double
  face, `vertexColors`, émission, tiling/offset) en plus des
  textures/révisions d'asset (ADR-0048) : un réimport même
  session/mêmes id reconstruit le matériau, aucun état visuel
  ancien ne survit.
- `IMPORTER_VERSION` 55 -> 56, `APP_VERSION` 2026.12.29.6 : le
  bandeau de réimport (ADR-0045) se réaffiche pour les projets
  importés en v55 et avant, et le réimport — zip Unity d'origine
  comme notre export conservé — applique enfin les albédos
  corrects. Compteurs inchangés (71 outils WebMCP, 42/42/9),
  aucun changement de schéma serveur.

## Limites honnêtes

- Si le zip d'export ne contient ni le `.mat` source ni un `.mat`
  régénéré retrouvable (sources IndexedDB perdues avant export),
  le slot garde ses valeurs JSON figées : aucune couleur n'est
  inventée. Réimporter le zip Unity d'origine reste la voie de
  récupération complète.
- La géométrie/les transforms du round-trip restent exacts
  (JSON) : seul le matériau est relu depuis les `.mat`, comme
  Unity relit ses assets à l'ouverture du projet.
- Validation finale : rechargement + réimport par Nicolas,
  boutons vert foncé, supports brun bois, chemin sable/brun,
  cercles granite/anneaux — les quatre familles de la capture v55.

## Vérification

- Reproduction zip réel avant/après : export vallée aux couleurs
  figées délavées/blanches réimporté → bouton `#385445`, chemin
  `#8c6642`, dallage `#a69687`, poteau `#66422e`, 52 slots
  rafraîchis signalés.
- `client/test-project-zip.ts` §1b (ADR-0057) : export ancien
  figé (bouton délavé, chemin blanc, prefab poteau délavé,
  matériau édité ici) réimporté → albédos `.mat` restaurés,
  matériau édité préservé, avertissement `[Matériaux]` présent ;
  §1 round-trip inchangé (scène identique quand les `.mat`
  concordent déjà).
