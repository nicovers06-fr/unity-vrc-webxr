# ADR-0040 — Restes d'import corrigés et dropzone géante de la vue Scene

Statut : accepté (2026-12-28). Précise l'ADR-0038 (import projet réel)
et l'ADR-0039 (placement/textures).

## Contexte

Rapport d'import réel de la vallée alpine de Nicolas après l'ADR-0039
(528 GameObjects, 13 prefabs dépliés, 99 meshes, 49 textures) :
« Oui, corrige ces restes d'import ». Restes signalés : géométries
« Phase 01–11 » du FBX `CascadeEcume.fbx` ignorées, 638 modifications
d'instance de prefab non appliquées, textures `.asset` /
`.rendertexture` / dossiers `.fbm` non affichées, 15 textures et
41 meshes absents du zip, avertissements MonoBehaviour illisibles
(`0`, `2`, `serializationData`, `m_Navigation`…). Dans le même lot :
« Convertis aussi la zone de visu de la scène en dropzone géante pour
déposer un zip … raccourcie pour Ouvrir un projet VRChat ! »

Causes racines :

- **FBX « Phase »** : ce sont des cibles de blendshape (`Geometry` de
  sous-classe `Shape`, sommets épars + `Indexes`, sans
  `PolygonVertexIndex`), pas des meshes autonomes. Le parseur les
  traitait comme des meshes vides. Même famille : géométries en
  lignes (`Edges`, polygones à 2 sommets), nuages de points, médias
  embarqués `Video`/`Content` (le dossier `<modèle>.fbm` qu'Unity
  extrait) jamais lus, propriétés binaires `R` décodées en texte
  avec perte.
- **MonoBehaviour illisibles** : le regex de lecture de champ
  `^\s*nom:\s*(.*)$` traversait les sauts de ligne (`\s*` après `:`) :
  `m_EditorClassIdentifier:` vide capturait le champ suivant
  (`m_Navigation:`, `serializationData:`, `0`…).
- **Modifications de prefab** : seules ~8 propriétés étaient appliquées,
  `m_Enabled` compté appliqué en no-op, compteur global sans
  catégories ni exemples ; le repli « racine » des instances de modèle
  s'appliquait aussi aux prefabs dépliés (cible inconnue écrasant la
  racine). Meshes builtin Unity (GUID `…e000…`) comptés absents.
- **Textures** : `.asset` Texture2D jamais décodées, RenderTexture
  sans placeholder explicite, références modèle cherchées seulement à
  côté du modèle (pas les chemins absolus Windows, pas les suffixes,
  pas les dossiers `.fbm` ailleurs dans le zip).

## Décision

- **FBX** (`importedAssets.ts`) : géométrie catégorisée
  (mesh/lignes/points/blendshape/vide/non surfacique) ; blendshapes =
  1 avertissement regroupé nommant les cibles, mesh de base au repos ;
  lignes = rubans fins à l'échelle réelle, points = marqueurs
  octaédriques échantillonnés ; médias embarqués extraits et liés aux
  matériaux (TGA/PSD décodés pour l'aperçu, source conservée) ;
  déformeurs Skin signalés une fois (pose de repos) ; Model à
  plusieurs Geometry = enfants identité.
- **Textures** : Texture2D `.asset` YAML décodée (RGBA32/RGB24/
  ARGB32/BGRA32/Alpha8/RGB565/4444/R8, DXT1/DXT5 ; BC7/ASTC/ETC2/
  crunch/streaming = refus français nommant le format) ; RenderTexture
  = placeholder damier magenta/gris aux proportions, dit comme tel ;
  Sprite `.asset` = atlas entier affiché, dit comme tel ; références
  modèle résolues par chemin relatif (`../` compris), chemin absolu
  Windows, suffixe de chemin et nom dans tout le zip (casse
  insensible, `Packages/` inclus), dossier `.fbm` cherché partout.
- **Modifications d'instance** (`projectZip.ts`) : classe du composant
  ciblé connue (`guid:fileID`, prefabs imbriqués compris) ; appliquées
  en plus : EulerHint, AnchoredPosition, taille des slots matériau,
  couleur/opacité, lumière (intensité/range/angle/type/couleur), FOV
  caméra, trigger, rigidbody, `m_Enabled` selon le composant
  (renderer → `rendererEnabled`, collider, Animator, AudioSource,
  particules, Canvas, catalogue, Udon), champs catalogue par alias
  Unity (`m_Interactable`, `m_text`, `capacity`…), champs publics du
  script attaché conservés en `scriptFields` (Inspector Udon éditable,
  export `scriptField.<nom>`, WebMCP `set_vrc_component`), sprite/
  texture/matériau par GUID, références internes résolues par nom,
  `spawns`. Bilan chiffré : appliquées / comprises sans effet dans
  l'aperçu / non appliquées par catégorie avec exemples de champs.
  Aucun no-op inconnu n'est compté « appliqué ».
- **Rapport regroupé** : préfixes `[Meshes]`, `[Prefabs]`,
  `[Textures]`, `[Composants]`, comptes + exemples (objets, matériaux,
  GUID), suggestion package manquant pour les absents, avertissements
  dédoublonnés (clés React). MonoBehaviour nommés par classe
  (`m_EditorClassIdentifier` lu sans traverser les lignes, sinon
  signature : UdonBehaviour, Button, Toggle, Slider, TMP, Image,
  ScrollRect, LayoutGroup… sinon script du zip ou GUID de package),
  comptés par nom lisible, sans double compte des prefabs du projet.
- **Renderer désactivé** : `rendererEnabled` masque le mesh direct
  seulement (enfants conservés, comme Unity), case Inspector
  « Mesh Renderer », WebMCP `set_object_active.rendererEnabled`,
  export `m_Enabled: 0`. Compteur WebMCP inchangé (71).
- **Dropzone Scene** (`projectDrop.ts` pur + App) : glisser un fichier
  externe sur la vue Scene (édition, desktop/tablette) affiche
  l'overlay « Dépose ton projet VRChat (.zip) » ; drop = même flux que
  File > Open Project… (loader, confirmation, solo local). Seul le
  type `Files` active la dropzone : drags internes (prefabs SDK,
  panneaux, hiérarchie, gizmos) jamais interceptés. Non-zip refusé en
  français avec alternative. **Ctrl+O** (Cmd+O) = Open Project…,
  affiché dans le menu File et l'aide. Jamais sur téléphone
  spectateur ni en Play.

## Conséquences

- Le compteur de modifications non appliquées baisse parce que plus
  de propriétés sont réellement appliquées ; le reste est classé
  (mise en page UI, navigation/événements, physique/audio détaillés,
  références d'assets/objets, cible introuvable…) au lieu d'un chiffre
  opaque. Validation finale : réimport de la vallée par Nicolas (le
  zip réel n'est pas accessible depuis l'environnement de build).
- Tests synthétiques chiffrés : `test-imported-assets.ts` (Phase
  01–03, lignes, points, média embarqué, RGBA32/DXT1/BC7,
  RenderTexture), `test-project-zip.ts` (19 mods : 14 appliquées,
  1 sans effet aperçu, 4 catégorisées ; textures .asset/RT/absente,
  .fbm absolu, mesh absent, MonoBehaviour lisibles),
  `test-project-drop.ts` (dropzone).
- Limites honnêtes : blendshape et skinning non rejoués (pose de
  repos), RenderTexture placeholder (contenu runtime), Sprite = atlas
  entier, formats texture BC7/ASTC/ETC2/crunch/half/float non décodés,
  champs de script conservés en texte à rebrancher dans Unity,
  références internes partiellement catégorisées, layout UI
  RectTransform non modélisé.
