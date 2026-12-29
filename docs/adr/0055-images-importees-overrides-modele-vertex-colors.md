# ADR-0055 — Images importées, overrides matériau de modèle et couleurs de sommets

Statut : accepté (2026-12-29). Précise les ADR-0038/0039/0041
(import réel, placement, anti-miroir), ADR-0048 (révision
d'asset) et ADR-0054 (meshes embarqués, couleurs linéaires).

## Contexte

Retours v53 de Nicolas sur la vallée alpine réimportée :
« le chemin n'est pas texturé et les cercles sous les statues
non plus d'ailleurs », logo Marvel Studios sans image, puis
« impression d'images en général non chargées », et ProTV
« pas visible au bon endroit ».

Diagnostic sur le zip réel
(`Nicovers06WorldProject.zip`, scène `Nicovers06Vallee.unity`) :

- **Chemins d'approche et anneaux/dallages Marvel/One Piece :
  aucune texture dans le projet source.** Meshes embarqués
  `!u!43` (chemin 62 sommets, anneaux 128) sans UV0 ni canal
  couleur (position + normale seulement), un seul slot
  matériau, `.mat` Standard sans `_MainTex`
  (`CheminApproche.mat` `_Color {0,55;0,4;0,26}` → `#c4aa8b`
  depuis ADR-0054 ; anneaux dorés/bordures et dallages idem).
  L'aperçu couleur unie est fidèle à Unity : on n'invente pas
  de texture.
- **Le logo Marvel Studios et les socles/statue, eux, avaient
  un vrai bug.** Le logo est un nœud de `IronMan.fbx` dont le
  matériau embarqué référence un `.fbm` absolu du poste
  d'origine ; la scène pose un override d'instance
  `m_Materials.Array.data[0]` vers `MarvelStudios.mat`
  (`_MainTex` GUID `4f25fdd8…` = `iron-man-0.png`, 1400×314).
  De même 5 overrides vers `IronManVertexColor.mat` (shader
  custom `Nicovers06/VertexColorLit`, entrée `COLOR`) pour la
  statue, la plaque et les 3 socles — les « cercles sous les
  statues » gris `#cccccc`. Tous ces overrides étaient jetés :
  ils visent des enfants de modèle par fileID Unity, et tous
  les `.fbx.meta` de la vallée ont `internalIDToNameTable: []`
  (Vallee, IronMan, LuffyGear5, MiniGolf, CascadeEcume).
  12 overrides matériau perdus au total (Vallee : eaux,
  plan du domaine, 3 fanions ; IronMan : 6). L'algorithme
  Unity de fileID ModelImporter n'a pas été retrouvé
  (MD5/SHA/xxHash/FNV testés, aucun match).
- **Couleurs de sommets jamais lues** : `IronMan.fbx` porte
  10 `LayerElementColor` (statue 29 350 sommets, granite
  ~0,561/0,545/0,522 linéaire ; plaque et socles idem).
  Aucun support dans l'éditeur : diffuse FBX gris rendu tel
  quel.
- **Cause commune « images non chargées » au rendu** :
  l'import est sain (58 références texture albédo/normal/
  émission vérifiées, 0 manquante ; PNG/JPG décodables, GUID
  et bytes IndexedDB corrects). Dans `Editor3D.importedTexture`,
  la texture de base est chargée en asynchrone puis **clonée
  immédiatement** pour le tiling/offset/wrap/sRGB par slot.
  Un clone créé avant la fin du décodage copie
  `image = undefined` et ne reçoit jamais l'image de la base :
  il échantillonne une texture vide pour toujours, jusqu'à un
  rebuild fortuit. D'où des images absentes au premier
  affichage, certaines apparaissant après d'autres rebuilds.
- **ProTV** : placement importé exact (Main Screen monde
  (−12,86 ; 2,36 ; 8,34), face à l'écran violet FBX
  (−12,86 ; 2,36 ; 8,38), contrôles MediaControls en place,
  texture `ProTV_Logo_16x9.png` résolue). « Pas visible »
  = le bug de clone ci-dessus (écran noir/vide), pas un
  déplacement.

## Décision

1. **Clones de texture mis à jour après décodage**
   (`Editor3D.ts`) : registre des clones par clé
   `assetId#révision` ; à la fin du chargement, l'image est
   posée sur chaque clone créé pendant le décodage
   (`clone.image = loaded.image`, `needsUpdate`), sans
   rebuild. URL blob révoquée en succès et en erreur ;
   registre purgé au dispose de l'ancienne révision
   (ADR-0048). Tiling/offset/wrap/sRGB restent par clone.
2. **Overrides `m_Materials.Array.data[n]` d'enfants de
   modèle sans cible fileID : appariement sémantique
   prudent** (`projectZip.ts`). Score par jetons normalisés
   (camelCase séparé, accents retirés, mots vides français
   retirés, nombres normalisés) : nom du nœud clone poids 2,
   noms des matériaux embarqués de ses slots poids 1, contre
   le nom du `.mat`. Glouton par score décroissant, jamais
   deux overrides sur le même nœud ; slot choisi = slot
   embarqué partageant le plus de jetons (fanions : override
   `data[1]`, bon slot visuel 2), sinon index d'origine.
   Règle de reste : si les overrides restants partagent un
   seul GUID `.mat` et égalent exactement le nombre de nœuds
   mesh non appariés, ils les couvrent tous (statue/plaque/
   socles). Sinon override signalé non appliqué avec
   catégorie française explicite — jamais deviné, un faux
   appariement serait pire qu'un signalement.
   Résultat vallée : modifications appliquées 285 → 297
   (+12), logo `MarvelStudios`/`iron-man-0.png`, statue et
   socles `IronManVertexColor`, fanions, eaux et plan du
   domaine restaurés.
3. **Couleurs de sommets** : lues du FBX
   (`LayerElementColor`, RGBA supposé, alpha ignoré, dedup
   des coins incluant la couleur), du glTF (`COLOR_0`
   VEC3/VEC4) et des meshes Unity embarqués/`.asset`
   (canal 3, valeurs brutes). Persistées en IndexedDB avec
   la géométrie (anciens records sans couleurs relisibles).
   `MaterialSettings.vertexColors` posé à l'import quand le
   shader custom du zip lit `COLOR` ; le rendu n'active
   `vertexColors` Three.js que si le matériau le déclare
   **et** que la géométrie porte l'attribut `color`
   (comme Unity Standard qui ignore les couleurs de
   sommets ; jamais d'attribut absent = noir).
4. **Chemins/anneaux inchangés** : couleur unie source,
   documentée honnêtement (aucune texture/UV/couleur de
   sommet à appliquer dans le zip).

Importeur v54 (réimport via le bandeau, ADR-0045) : les
géométries IndexedDB sans couleurs et les matériaux sans
override doivent être relus.

## Conséquences

- Images importées (sprites, Image UI, `_MainTex`, logo
  Marvel Studios, écran ProTV) affichées dès le décodage,
  sans rebuild.
- Statue, plaque et socles Iron Man en granite coloré par
  sommets ; fanions carmin, eaux animées et plan du domaine
  avec leurs vrais matériaux.
- Appariement par nom : conservateur, refus/report en cas
  d'ambiguïté ; si Unity écrit un jour la table fileID dans
  les `.meta`, le chemin exact (ADR-0043) reste prioritaire.
- Compteurs inchangés : 71 outils WebMCP, 42 objets prêts à
  poser, 42 composants, 9 prefabs SDK. Aucun changement de
  schéma serveur.
