# ADR-0053 — Échelle de police TextMeshPro 3D (libellés de boutons géants)

Statut : accepté (2026-12-29). Précise les ADR-0042 (RectTransform)
et ADR-0044 (pancartes TMP/UI).

## Contexte

Capture v51 de Nicolas, sous la pancarte de présentation :
« Juste en dessous de l'UI il y a ce qui est censé être des
boutons… Là il n'y a que les textes, trop gros » puis correction :
« le fond de bouton est bien là, seul le texte est 1000 fois trop
grand ».

Diagnostic sur le zip réel de la vallée : ces boutons ne sont pas
des boutons Canvas. « Bouton GitHub » est un cube 3D
(0,52×0,20×0,06, matériau BoutonPancarte) avec un enfant
« Libellé » RectTransform 0,95×0,35, échelle compensée
(1,923077, 5, 1), portant un **TextMeshPro 3D** (hors Canvas) :
`m_fontSize: 0,32`, `m_isOrthographic: 0`. Le panneau voisin
(« Panneau lien copiable ») est lui un Canvas World Space avec
**TextMeshProUGUI** `m_fontSize: 44`, `m_isOrthographic: 1`.

TMP échelonne son maillage de texte par
`fontSize / pointSize × (isOrthographic ? 1 : 0,1)` (source TMP
3.0.6 du projet) : en Canvas l'em vaut fontSize unités du rect
(44 dans un Canvas 900×260), hors Canvas l'em vaut
fontSize × 0,1 unité monde (0,32 → em de 0,032 m ; « Copier
GitHub » ≈ 0,20 m de large sur le bouton de 0,52 m, d'après les
avances de glyphes LiberationSans SDF). L'aperçu rendait fontSize
tel quel en unités du rect : texte **10× trop grand**, débordant
de son fond. Deux défauts voisins :

- `drawPanelText` plafonnait les pixels par unité à un rect d'au
  moins 1 unité : un libellé de 0,13 m (mini-golf) dessiné sur
  1024 px valait 1024 px/unité au lieu de ~7877, police ~8× trop
  petite une fois le facteur TMP appliqué.
- Le MeshRenderer d'un TextMeshPro 3D porte le matériau de
  police (sous-asset de l'asset `.asset` de police, pas un
  `.mat`) : traité en « .mat absent du zip », il peignait une
  étiquette placeholder noire « Libellé » sur chaque bouton.

## Décision

- `VrcComponents.textMeshPro.orthographic` (défaut vrai : panneaux
  Canvas créés dans l'éditeur) relu de `m_isOrthographic` à
  l'import (scène, prefab, composant ajouté, override d'instance
  via l'alias catalogue), éditable dans l'Inspector, reporté dans
  le placeholder d'export et par WebMCP (champ du catalogue,
  compteur 71 inchangé). La signature MonoBehaviour distingue
  désormais TextMeshProUGUI (1) de TextMeshPro (0).
- Rendu : `tmpFontSizeInRectUnits(fontSize, orthographic)` dans
  `textLayout.ts` (pur, testé) convertit fontSize/fontSizeMin/
  fontSizeMax en unités du rect avant `layoutPanelText` ;
  `panelTextPxPerUnit` sans plancher sur la largeur du rect.
  UI Text legacy et TMP UGUI inchangés.
- Matériau de police TMP jamais unresolved : GUID
  `m_sharedMaterial`/`m_fontAsset` reconnu au parse `.unity`,
  asset `.asset` + TMP activé reconnu en post-traitement zip et
  dans `applyMaterialSlot` ; provenance GUID conservée pour
  l'export.
- `IMPORTER_VERSION` 51 -> 52, `APP_VERSION` 2026.12.29.2 :
  bandeau de réimport pour les projets déjà importés (ADR-0045).
  Compteurs inchangés (71 outils WebMCP, 42/42/9), aucun
  changement de schéma serveur.

## Limites honnêtes

- La police d'aperçu reste la police système en gras, pas le SDF
  LiberationSans : largeurs approchées, échelle exacte.
- Un TextMeshPro 3D créé dans l'éditeur via le catalogue garde le
  défaut orthographique (Canvas) tant que la case n'est pas
  décochée dans l'Inspector.
- Validation finale : réimport du zip de la vallée par Nicolas +
  capture du même angle (libellés dans leurs boutons, panneau
  Canvas inchangé).

## Vérification

Import du zip réel de la vallée en local : 17 TextMeshPro 3D
(`orthographic: false`, dont les 3 libellés fontSize 0,32 ->
em 0,032) et 18 TextMeshProUGUI (`orthographic: true`, fontSize
44/40/6/5 inchangés), aucun matériau TMP unresolved, fonds de
boutons inchangés.
`client/test-import-placement.ts` § ADR-0053 : valeurs réelles du
bouton GitHub (cube, rect, échelle compensée, fontSize,
m_isOrthographic), titre Canvas 44, px/unité petit rect, parse
`.unity` seul.
