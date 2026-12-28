# ADR-0048 — Révision d'asset (cache géométrie invalidé au réimport) + diagnostic bounds monde

Statut : accepté (2026-12-28). Précise ADR-0046 (miroir X glTF),
ADR-0045 (réimport en un clic) et ADR-0043 (diagnostic positions
monde).

## Contexte

Après les mises à jour v46 (miroir X) puis v47, Nicolas confirme :
le diagnostic positions monde téléchargé après réimport est
strictement identique au précédent, et bancs/pancartes restent mal
placés visuellement. Réexamen du chemin géométrie vs nœud :

- Les nœuds du modèle existent déjà dans la hiérarchie (instance
  dépliée, transforms de scène) ; la géométrie extraite par
  sous-asset ne réapplique pas le transform du nœud glTF
  (`parseGltf` : sommets miroir X seuls, transform dans le nœud —
  vérifié par test chiffré, bounds décalées de l'origine non bakées).
  Pas de double transform dans le parseur.
- **Le double/mauvais transform était dans le cache de rendu** :
  les géométries/textures Three.js d'`Editor3D` étaient cachées par
  `assetId` seul, jamais invalidées. Or l'assetId est déterministe
  (`mesh:<guid>:<nom>`) : un réimport dans la même session (bandeau
  ADR-0045, zip conservé) remplace la géométrie en cache mémoire +
  IndexedDB (`saveImportedAssets`) et les transforms de nœuds de
  la scène, mais `Editor3D.importedGeometry(assetId)` resservait
  l'**ancienne** géométrie Three.js — conversion précédente, ex.
  miroir Z — sous les **nouveaux** transforms miroir X. Résultat :
  terrain/montagnes à peu près en place, pièces asymétriques
  (bancs, pancartes, arches de portails) décalées/tournées par
  rapport à leur nœud, alors que le diagnostic positions monde
  (nœuds seuls) ne pouvait pas le montrer. Même défaut pour les
  textures importées.
- Le diagnostic ne portait ni version ni bounds de géométrie :
  impossible de distinguer « nœud mal placé », « géométrie décalée
  par rapport au nœud » et « fichier d'un ancien import ».

## Décision

- **Révision d'asset** (`client/src/importedAssetStore.ts`) :
  chaque remplacement du cache mémoire (sauvegarde d'import,
  chargement IndexedDB) incrémente `importedAssetRevision(assetId)`.
  `Editor3D` clé ses caches géométrie/texture Three.js et ses clés
  de reconstruction (`meshAssetKeyOf`, `textureKeyOf`) par
  `assetId#révision` et dispose les révisions précédentes. Un
  réimport même session rend donc la géométrie du nouvel import,
  même à bounds identiques (miroir X vs Z sur mesh symétrique en
  bounds).
- **Diagnostic bounds monde** (`client/src/hierarchy.ts`) :
  `meshWorldBounds(scene, id)` transforme les 8 coins des bounds
  locales du mesh importé par la matrice monde du nœud — le
  transform exact du rendu. Le fichier « Positions monde
  (diagnostic) » porte, par objet à mesh : nom/asset du mesh,
  triangles, `boundsLocal`, `boundsMonde`, `centreMonde`,
  `tailleMonde`, `écartCentreNœud` (+ norme) et la raison si mesh
  non résolu. L'en-tête porte versions app/importeur et le tampon
  d'import de la scène (version, fichier, scène) : un fichier
  d'ancien import se reconnaît immédiatement. Parité WebMCP :
  `get_object` renvoie aussi `meshBoundsWorld` (compteur 71
  inchangé).
- `IMPORTER_VERSION` 47 → 48, `APP_VERSION` 2026.12.28.5 : les
  projets v47 affichent le bandeau de réimport ; le réimport en un
  clic dans la même session est justement le chemin corrigé.
  Aucun changement de schéma serveur, compteurs inchangés
  (71 outils WebMCP, 42/42/9).

## Limites honnêtes

- Le zip réel de Nicolas n'est pas accessible d'ici : la preuve
  finale reste son réimport v48 + capture, et si un écart persiste,
  le nouveau diagnostic chiffrera nœud vs géométrie (centre/écart)
  objet par objet au lieu de positions de nœuds seules.
- Les bounds monde sont celles des bounds locales du mesh
  (boîte englobante), pas des sommets un par un : exactes pour
  l'écart centre−nœud et la taille, majorantes en rotation forte
  comme toute AABB monde.

## Vérification

- `client/test-hierarchy.ts` §9 : cas calculé à la main (racine
  -180°, banc local (1,2,3) échelle 2, bounds locales décalées :
  monde nœud (-1,2,-3), bounds monde min(-2,2,-3.5) max(0,4,-2.5),
  centre (-1,3,-3), écart (0,1,0)) + pancarte parent origine
  Rx-90/enfant texte décalé (centre monde à 0,007 m du nœud
  enfant) + en-tête versions/tampon et ligne diagnostic complète.
- `client/test-imported-assets.ts` § ADR-0048 : glTF sommets bakés
  décalés (bounds (2,0,0)..(4,1,0)) + nœud translation/rotation/
  échelle — géométrie miroir X seule (bounds (-4,0,0)..(-2,1,0),
  transform nœud non baké), nœud Unity chiffré ; révision d'asset
  incrémentée à chaque sauvegarde même assetId.
- Typecheck client + serveur.
