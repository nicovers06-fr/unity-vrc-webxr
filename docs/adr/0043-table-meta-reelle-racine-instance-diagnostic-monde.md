# ADR-0043 — Table .meta au format réel, racine d'instance partielle, diagnostic positions monde

Statut : accepté (2026-12-28). Précise l'ADR-0042 (placement des
instances, RectTransform, sprites) et l'ADR-0039.

## Contexte

Réimport de la vallée après l'ADR-0042 : « Ben c'est toujours pas bon
les bancs et pancartes ». Audit des chemins restants, sans refaire
l'hypothèse ADR-0042 :

- **Table fileID du `.meta` illisible sur un vrai projet** : le
  format réel Unity 2022 de `internalIDToNameTable` est
  `- first: {1: 100000}` (**{classe: fileID}**), pas
  `{fileID: 100000}` — le format que le test ADR-0042 avait inventé.
  Le parseur ne matchait donc jamais : aucun override d'enfant de
  modèle (dossier/assise de banc, arche) n'était appliqué au bon
  nœud, et le MeshFilter d'un mesh de modèle retombait sur le choix
  par nom d'objet.
- **Racine d'instance seulement déplacée** : Unity ne sérialise que
  les composantes différentes de la source. Un banc déplacé sans
  rotation/échelle changées n'a que `m_LocalPosition.*` sur sa
  racine ; l'identification du groupe racine exigeait position +
  rotation complètes, donc avec un override d'enfant en plus, la
  position de racine était perdue (ou appliquée à l'enfant via la
  table). Le transform racine d'une instance est toujours overridé
  et écrit en premier.
- **Racine de modèle 100000/400000** : fileID conventionnels Unity
  (GameObject/Transform de la racine importée). Un FBX « Banc »
  contenant un nœud « Banc » mappait ces fileID sur l'enfant du même
  nom : la position d'instance partait sur l'enfant.
- **Noms de nœuds répétés** (pièces « Cube » d'un banc) : le mapping
  par nom prenait le premier nœud, override appliqué au mauvais.
- **Pancarte Canvas déplacée par `m_LocalPosition` seul** :
  `layoutRectTransforms` recalculait `pos.x/y` depuis
  `anchoredPosition` du prefab et renvoyait la pancarte à sa place
  de prefab. Même trou sur le placeholder source absente
  (`m_AnchoredPosition` seul ignoré).
- Chemins vérifiés sains et désormais testés chiffrés : variante de
  prefab chaînée (`m_SourcePrefab` → base, overrides via guid de la
  variante + fileID stripped), prefab imbriqué dans prefab imbriqué
  (stripped à deux niveaux), pancarte rotation Y 180 + échelle 0,01.

## Décision

- **Parseur `.meta` au format réel** `{classe: fileID}` (classe
  conservée : 1 GameObject, 4 Transform, 23 MeshRenderer, 33
  MeshFilter, 213 Mesh), ancien format `{fileID: …}` et
  `fileIDToRecycleName` toujours tolérés.
- **Racine modèle 100000/400000 → racine synthétique**, jamais un
  enfant homonyme. Nom porté par plusieurs nœuds = non mappé,
  override signalé (jamais appliqué au hasard).
- **Groupe racine d'instance** : groupe complet position+rotation
  préféré, sinon premier groupe portant une position (locale ou
  ancrée) — la racine est toujours écrite en premier par Unity.
- **RectTransform** : un mod `m_LocalPosition.x/y` sans
  `m_AnchoredPosition` du même axe synchronise l'ancre (parent non
  RectTransform : local = anchored) ; si les deux existent,
  l'anchored fait foi. Placeholder : `m_AnchoredPosition` seul lu.
- **Diagnostic positions monde** : le rapport d'import propose
  « Positions monde (diagnostic) », un fichier texte listant chaque
  objet importé (chemin Hierarchy complet, position monde Unity
  calculée, local/rot/scale) à comparer avec Unity pour chiffrer
  les écarts restants au lieu de les deviner
  (`formatWorldPositionsDiagnostic`, hierarchy.ts). L'outil WebMCP
  `get_object` expose aussi `worldPos` (extension, compteur 71
  inchangé). Aucun changement de schéma serveur.

## Limites honnêtes

- Override d'enfant de modèle dont le nom de nœud est répété dans
  le modèle : signalé non appliqué (la table Unity ne distingue pas
  les homonymes autrement que par fileID, sans chemin hiérarchique).
- Le zip réel de Nicolas n'étant pas accessible d'ici, la validation
  finale reste son réimport ; le diagnostic positions monde sert
  précisément à chiffrer ce qui resterait faux.

## Vérification

`client/test-import-placement.ts` : fixture `.meta` corrigée au
format réel `{classe: fileID}` ; banc réel (racine 400000 position
seule + assise overridée, monde chiffré), diagnostic listé, variante
chaînée + imbriqué deux niveaux (planche monde 13/0,5/14), pancarte
`m_LocalPosition` seul + rotY 180 + échelle 0,01. Suites
`test-project-zip.ts`, `test-imported-assets.ts`,
`test-unity-to-three.ts`, `test-hierarchy.ts`, `test-catalog.ts` et
typecheck verts.
