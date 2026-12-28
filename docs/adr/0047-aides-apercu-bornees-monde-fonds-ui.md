# ADR-0047 — Aides d'aperçu bornées en monde, fonds UI, matériaux built-in/sous-assets

Statut : accepté (2026-12-28). Précise ADR-0041 (placeholders
toujours visibles) et ADR-0044 (placeholders orange nommés) ; le
miroir X glTF d'ADR-0046 est inchangé (bancs/pancartes/portails
restent à leur place, diagnostic positions monde).

## Contexte

Capture vallée après réimport v46 : « T'as tout pété... c'est des
textes en blanc » — scène noyée sous d'immenses plans blancs
texturés de texte répété et des filaires oranges géants, vallée
minuscule au centre. Diagnostic (le miroir X n'y est pour rien :
il ne change aucune échelle) :

- **Étiquettes de placeholder dimensionnées en local** : sprite de
  2,4 unités locales sur un nœud glTF à échelle 67,5 (« pied des
  montagnes ») = texte blanc de 162 m ; idem compensation de taille
  minimale ×200 calculée sur l'échelle locale seule, regonflée par
  les ancêtres.
- **Filaire x-ray** : placeholder et matériau unresolved en
  `depthTest: false` dessinaient les bounds géants du
  terrain/montagnes à travers toute la scène.
- **Fond blanc des textes** : Canvas et texte pur RectTransform
  recevaient le plan de base gris clair du kind (kind déduit après
  `makeObject("empty")`), immense rectangle blanc derrière chaque
  texte — Unity ne rend aucun fond pour un Canvas/TMP sans Image.
- **Matériaux faussement unresolved** : le Default-Material
  built-in Unity (guid `f000…`/`e000…`, dans aucun zip) et les
  sous-assets matériau d'un modèle FBX/OBJ/glTF (GUID du modèle,
  pas de `.mat` dans le zip) étaient traités en « .mat absent du
  zip » = filaire orange sur des objets pourtant résolus.

## Décision

- `client/src/previewScale.ts` (pur, testé) : étiquette de
  placeholder ≤ 3 m **monde** (contre-échelle par l'échelle monde,
  ancêtres compris), compensation de taille minimale calculée en
  monde (0,3 m, facteur 1 si déjà grand en monde), fond d'objet
  RectTransform (Canvas/texte pur sans Image = aucun fond ;
  Image/bouton/prêt à poser gardent le leur).
- `Editor3D` : échelle monde par objet transmise à
  `updateObjectVisual` ; filaire placeholder/unresolved en
  profondeur normale (l'étiquette bornée reste le repère toujours
  visible, ADR-0041) ; plan de base masqué pour Canvas/texte pur
  importés.
- Import : matériau built-in = matériau par défaut blanc, jamais
  unresolved ; sous-asset matériau de modèle résolu depuis le
  matériau embarqué (nom du `.meta` par fileID, sinon slot), dans
  les modifications d'instance, les composants ajoutés et en
  post-traitement des slots unresolved de la scène. Kind UI déduit
  : couleur du kind reprise si la couleur empty par défaut est
  intacte.
- `IMPORTER_VERSION` 46 → 47, `APP_VERSION` 2026.12.28.4 : bandeau
  de réimport sur les projets v46. Compteurs inchangés
  (71 outils WebMCP, 42/42/9), aucun changement de schéma serveur.

## Limites honnêtes

- Un placeholder de modèle réellement absent garde ses bounds
  réels (un terrain absent = grande boîte), mais en profondeur
  normale et étiquette ≤ 3 m : il ne noie plus la scène.
- Le zip réel de Nicolas n'étant pas accessible d'ici, la
  validation finale reste son réimport + capture du même angle.

## Vérification

`client/test-preview-scale.ts` : étiquette 3 m monde sous échelle
67,5, compensation monde ancêtres compris, fond Canvas/texte pur.
`client/test-import-placement.ts` § ADR-0047 : fixture scène +
modèle glTF échelle 67,5 — matériau built-in non unresolved,
sous-asset matériau glTF résolu en rouge embarqué. Suites
import/placement/catalogue et typecheck verts.
