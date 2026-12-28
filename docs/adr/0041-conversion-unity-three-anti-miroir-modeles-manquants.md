# ADR-0041 — Conversion Unity → Three.js anti-miroir et modèles manquants toujours visibles

Statut : accepté (2026-12-28). Précise l'ADR-0039 (placement Unity)
et l'ADR-0040 (restes d'import) ; corrige le choix de repère de
l'ADR-0035 (boussole) et de l'ADR-0031/0032 (sol par défaut).

## Contexte

Réimport de la vallée alpine par Nicolas après l'ADR-0040 :
« Ok ça a l'air mieux au niveau du rendu mais les éléments ne sont
pas du tout à leur place ! On dirait que la map est complètement
inversée et puis il manque au minimum 2 modèles 3D ».

Cause racine de l'inversion : le modèle de scène stocke les valeurs
Unity telles quelles (repère **gaucher**, Y haut, +Z avant) et
l'aperçu Three.js (repère **droitier**, -Z avant) dessinait ces
mêmes coordonnées numériques. Positions relatives exactes, mais
monde affiché **en miroir** : un objet en +X/+Z Unity apparaissait
du mauvais côté, les textes/logos se lisaient à l'envers (le sol
par défaut compensait par un retournement d'U, ADR-0031). L'algèbre
Euler de l'ADR-0039 était exacte ; c'est la frontière de rendu qui
ne convertissait pas de repère.

Catégories de modèles « manquants » identifiées dans le code :

- **LODGroup** (classe 205) ignoré : tous les niveaux se
  superposaient, ou seul le LOD courant sérialisé activé par Unity
  s'affichait — le modèle semblait absent selon l'angle/distance.
- **Géométrie vide** (0 triangle) comptée « résolue » : mesh
  invisible, aucun placeholder, aucun nom dans le rapport.
- **Placeholder masqué** : renderer désactivé (`m_Enabled: 0`),
  objet ou parent inactif, bounds minuscules/échelle quasi nulle
  rendaient le placeholder d'un asset absent invisible et
  insélectionnable.
- **Bounds perdus** : les bounds `m_LocalAABB` d'un mesh `.asset`
  moderne n'étaient posés que si l'objet avait déjà un `meshAsset`
  (placeholder 1 m au lieu de la vraie échelle).
- **Formats non décodés** (.blend, .dae, .3ds…) : raison générique
  « format non pris en charge », sans nom de fichier ni marche à
  suivre. **SkinnedMeshRenderer** (classe 137) affiché en pose de
  repos sans être dit comme tel.

## Décision

- **Conversion unique à la frontière du rendu**
  (`client/src/unityTransform.ts`, pur et testé) : miroir
  M = diag(1, 1, -1), transform local converti par conjugaison
  M·T·M⁻¹ — position (x, y, -z), euler YXZ (-x, -y, z), quaternion
  (-x, -y, z, w), échelle inchangée (négative comprise), cap
  yaw → -yaw. X reste à droite, Y en haut, l'avant Unity +Z devient
  l'avant Three.js -Z : texte/logo lisible, scène asymétrique non
  retournée. Chaque conversion est involutive.
- **Géométrie importée** stockée en repère Unity (FBX/OBJ/glTF
  convertis à l'import, terrain/mesh `.asset` natifs) convertie
  **une seule fois au rendu** : Z nié sur positions/normales, sens
  des triangles inversé, UV inchangées, groupes de sous-meshes
  inchangés, tableaux stockés jamais mutés. Nier Z aussi à l'import
  réintroduirait le miroir.
- **Toutes les frontières d'`Editor3D`** convertissent dans les
  deux sens : sync des objets, pièces composites locales, centre
  des bounds placeholder, avatars (présence réseau en coordonnées
  Unity), spawn Play/VR, caméra par défaut derrière le spawn
  (Unity (6,5,-8) → Three.js (6,5,8)), gizmo et saisie VR relus en
  Unity, création VR, position/téléportation joueur des scripts
  Play (`playerPositionUnity`/`teleportPlayerUnity`). Le modèle,
  l'export `.unity`, le reparentage Hierarchy et WebMCP restent en
  coordonnées Unity — aucun changement de format ni de schéma.
- **Boussole** : axes Unity exprimés dans le monde Three.js (+Z
  Unity dessiné vers -Z Three.js) ; face = caméra côté -Z Unity,
  dessus = +Z Unity en haut d'écran et +X à droite (vue Top
  d'Unity). Sol par défaut : la DataTexture d'aperçu (sans flipY,
  rangée 0 = haut du raster, là où Unity lit le PNG v=1 en haut)
  demande V retourné dans l'aperçu seul (repeat.y négatif, parité
  du damier préservée, PNG exporté inchangé) pour des logos
  lisibles à l'endroit depuis le spawn, vérifié en capture.
- **LODGroup** parsé (classe 205) : niveau le plus fin présent
  affiché (renderer forcé visible même si le YAML le sérialisait
  désactivé, état LOD courant d'Unity), niveaux suivants masqués
  dans l'aperçu seulement (`lodLevel`/`lodPreviewHidden`,
  `rendererEnabled` et export intacts), rapport `[LOD]` compté,
  Inspector et WebMCP `get_object` exposent le niveau.
- **SkinnedMeshRenderer** marqué (`meshAsset.skinned`, préservé à
  la résolution du mesh) : pose de repos dite dans l'Inspector et
  le rapport `[Meshes]`, noms listés.
- **Placeholder toujours visible et sélectionnable** : filaire
  orange `depthTest: false` (traverse les autres meshes comme un
  gizmo), visible même renderer désactivé/objet ou parent inactif
  (ancêtres forcés visibles, leur propre mesh reste masqué),
  taille minimale lisible compensée localement, raycast bureau et
  VR exempté du masquage. Géométrie vide (0 triangle) = non résolue
  nommée avec bounds ; bounds `m_LocalAABB` transmis au placeholder
  dans tous les cas ; formats non décodés nommés avec le fichier et
  la marche à suivre (export FBX/glTF).
- Compteurs inchangés : **71 outils WebMCP** (`get_object` gagne
  `lodLevel`/`lodPreviewHidden`/`meshAsset.skinned`), 42 objets
  prêts à poser, 42 composants, 9 prefabs SDK.

## Limites honnêtes

- Le gizmo Three.js est droitier : son axe Z bleu pointe vers -Z
  Unity (un axe doit différer entre repères gaucher/droitier) ; le
  glisser reste cohérent à l'écran et la valeur Unity écrite est
  exacte, mais la flèche Z ne pointe pas « vers l'avant Unity »
  comme dans Unity. La boussole, elle, montre les vrais axes Unity.
- LOD : pas de bascule selon la distance, aperçu figé sur le niveau
  le plus fin ; le composant LODGroup n'est pas réexporté (les
  renderers et leurs `m_Enabled` d'origine le sont).
- Skinned : pose de repos au transform de l'objet, pas de skinning
  ni d'animations ; un personnage animé peut donc différer de sa
  pose Unity.
- .blend/.dae/.3ds toujours non décodés (placeholder nommé et
  visible, export FBX/glTF depuis l'outil d'origine) ; les 41
  meshes absents du zip de la vallée restent absents du zip —
  placeholders nommés dans le rapport, réexport avec `Packages/`
  ou `.unitypackage` d'origine.
- Normal maps : aperçu approché (tangentes dérivées des UV), le
  `.mat` source reste la référence Unity.

## Vérification

Tests chiffrés : `client/test-unity-transform.ts` (scène en L
asymétrique +X/+Z, hiérarchie rotation combinée + échelle Z
négative convertie = monde Unity converti, quad texte lisible
normale/enroulement, involutions), `client/test-scene-compass.ts`
(face/dessus/défaut dans le nouveau repère),
`client/test-unity-to-three.ts` (LODGroup 3 niveaux, skinned,
.blend/.asset moderne/modèle vide en placeholders nommés avec
bounds, câblage des deux frontières), suites existantes
`test-project-zip.ts` / `test-imported-assets.ts` /
`test-ground-texture.ts` vertes. Le zip réel de Nicolas n'étant pas
accessible d'ici, la validation finale reste son réimport de la
vallée : la map ne doit plus être inversée et chaque modèle
manquant doit apparaître en placeholder orange nommé dans le
rapport.
