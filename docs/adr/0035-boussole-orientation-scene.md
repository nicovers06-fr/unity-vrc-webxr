# ADR-0035 — Boussole d'orientation Unity de la vue Scene

Statut : accepté (demande du propriétaire, 2026-12-28, capture Unity à
l'appui : « il manque l'espèce de boussole qui se trouve en haut à
droite de l'éditeur de unity normalement »).

## Contexte

La vue Scene n'avait aucun indicateur d'orientation : impossible de
savoir d'un coup d'œil où sont les axes X/Y/Z, de passer en vue de
dessus/face/côté alignée, ni en projection orthographique, comme le
gizmo en haut à droite de la vue Scene d'Unity. La caméra n'existait
qu'en perspective.

## Décision

- **Boussole en haut à droite de la vue Scene** (`SceneCompass.tsx`,
  overlay SVG, modèle pur `sceneCompassModel.ts`) : cônes d'axes
  **X rouge / Y vert / Z bleu** avec lettres, extrémités négatives en
  petits cercles, axes de derrière atténués et dessinés en premier,
  cube central + libellé de projection. Elle suit l'orientation
  caméra en temps réel (lecture de l'état Editor3D à chaque frame
  d'affichage, re-rendu seulement si la projection change ; aucun
  rendu WebGL supplémentaire, la boucle unique anti-clignotement
  ADR-0029 reste celle d'Editor3D).
- **Clic sur une extrémité = vue alignée** (face -Z, dos +Z, droite
  +X, gauche -X, dessus +Y, dessous -Y, dans le repère main droite de
  l'éditeur où la caméra par défaut est en -Z) : point focal et
  distance conservés, axe actif entouré de blanc. **Clic au centre =
  bascule perspective/orthographique**, comme le cube d'Unity.
  **Glisser la boussole = orbiter** (seuil 4 px, le clic reste un
  clic). Chaque extrémité et le centre sont de vrais boutons
  (clavier, aria, `aria-pressed`). **Aucune molette ni clic milieu
  requis**, comme le reste de la caméra (invariant 13).
- **Vraie caméra orthographique** dans `Editor3D` : deux caméras de
  même pose (perspective + ortho), bascule par copie de pose, gizmo
  TransformControls et raycast de sélection sur la caméra active,
  frustum ortho = cadrage perspective au point focal
  (`orthoHalfHeight` : demi-hauteur = distance × tan(fov/2)), donc
  zoom dolly/boutons +/−/touches, pan, orbite et cadrage F identiques
  dans les deux modes. **Play et VR restent toujours en
  perspective** ; le choix ortho de la vue Scene est conservé et
  restauré au Stop / à la sortie VR (pose bureau restaurée comprise).
- **Orbite en quaternions** (yaw axe Y monde, pitch axe droit caméra,
  référence de roll tournée avec) au lieu de l'ancien orbite
  sphérique clampé : même sensation turntable à horizon de niveau en
  vue normale, mais continu aux pôles — depuis la vue de dessus
  alignée, glisser horizontalement fait tourner la map, glisser
  verticalement redescend dans la direction du geste, sans saut. Le
  pitch s'arrête juste avant les pôles (on ne passe pas par dessus) ;
  les vues exactement alignées s'obtiennent au clic boussole.
- **Téléphone spectateur : pas de boussole** (décision documentée) :
  vue 3D plein écran, aucun panneau (ADR-0020) ; la boussole
  encombrerait l'écran et ses zones tactiles entreraient en conflit
  avec l'orbite au doigt. Elle n'est montée que desktop/tablette en
  édition, dans l'onglet Scene (jamais en Play ni dans l'onglet
  Game, comme Unity). Tablette ≥ 768 px = PC, boussole comprise.
- **Parité WebMCP par extension, compteur inchangé (71)** :
  `set_editor_view` gagne `sceneView`
  (front/back/right/left/top/bottom, énumération dérivée de
  `SCENE_AXIS_VIEWS`, refusé en Play avec message français) et
  `projection` (perspective/orthographic) ; `get_editor_state`
  expose `sceneCamera {projection, alignedView, compassVisible}`.
  Sur téléphone, `set_editor_view` reste refusé comme les autres
  outils d'édition (garde ADR-0020), cohérent avec la boussole masquée.

## Conséquences

- Tests : `client/test-scene-compass.ts` (projection des axes face/
  dessus/défaut, vues alignées et tolérance, cadrage ortho, câblage
  montage desktop/tablette-édition, caméra ortho, parité WebMCP).
- Spec 01 §3, spec 06 (inventaire `set_editor_view`), doc utilisateur
  interface/raccourcis/webmcp, aide intégrée et aide viewport mis à
  jour dans le même changement. Compteurs inchangés (71 outils
  WebMCP, 42/42/9).
- Limite honnête : la projection orthographique ne change ni
  l'export ni le projet (état de vue local, jamais synchronisé en
  room, comme la disposition) ; en ortho, la sélection au clic et le
  gizmo fonctionnent, le zoom vers le curseur à la molette reste
  approché (le point focal glisse vers le rayon visé).
