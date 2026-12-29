# Spec 02 — Export VRChat

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/model.ts` (`buildUnityExport(scene, {blueprintId, prefabs})`, `validateVRChat`, `vrcBudgets`, `zipFiles`), onglet VRChat SDK dans `client/src/App.tsx`, compilation scripts `client/src/udon.ts` (spec 05), réouverture du zip `client/src/projectZip.ts` (spec 01, ADR-0016).

## 1. Principe

VRChat-first : l'éditeur prépare une map prête à builder ; **Build & Publish obligatoirement dans Unity + SDK Worlds**. Référence figée : Unity 2022.3.22f1, SDK Worlds 3.10.7, portée par `ProjectSettings/ProjectVersion.txt` du zip et l'UI. Les composants Unity de base sont exportés réellement en YAML ; les composants VRChat sont des placeholders documentés (ADR-0011), sauf Udon Behaviour avec script attaché qui référence le vrai `.cs`.

```mermaid
flowchart TD
    A["Scène courante<br/>(objets + scripts)"] --> B{"validateVRChat<br/>plateforme PC/Quest"}
    B -->|"erreurs bloquantes"| C["Boutons Build désactivés<br/>liste ✕ / ⚠ dans l'onglet SDK"]
    B -->|"aucune erreur"| D["buildUnityExport(scene)"]
    D --> E["Assets/Scenes/&lt;nom&gt;.unity<br/>YAML Force Text + .meta"]
    D --> F["Assets/Materials/Mat_*.mat<br/>+ .meta (GUID stables)"]
    D --> G["Assets/Scripts/*.cs<br/>TS converti / Udon# direct<br/>ou .source.txt + ERREURS.txt"]
    D --> H["ProjectSettings/ProjectVersion.txt + ProjectSettings.asset<br/>Assets/Prefabs/*.prefab<br/>README-VRChat.md<br/>&lt;nom&gt;.scene.json + VRChatEditorProject.json"]
    E & F & G & H --> I["zipFiles : zip stored<br/>sans compression, CRC32 maison"]
    I --> J["Téléchargement<br/>&lt;nom&gt;-VRChat.zip"]
    J --> K["Unity 2022.3.22f1 + SDK Worlds<br/>brancher placeholders,<br/>Build & Test, Build & Publish"]
```

## 2. Validations (`validateVRChat`)

Entrée : scène + plateforme `pc|quest`. Sortie : liste `{level: error|warning, message}` en français, affichée dans l'onglet SDK et renvoyée par l'outil WebMCP `validate_vrchat`. Seuls les objets **actifs** comptent.

Erreurs bloquantes :

- aucun VRCWorld actif ni descriptor manuel actif (VRCWorld = Scene Descriptor + spawn, ADR-0025 ; une seule erreur actionnable proposant le prefab VRCWorld depuis Project > Packages > VRChat SDK - Worlds > Prefabs, jamais deux erreurs spawn/descriptor séparées ; un Spawn Point seul ne définit pas le monde) ;
- script attaché introuvable dans le projet ;
- toute erreur de compilation de script (préfixée fichier + ligne).

Avertissements :

- plus d'un VRCWorld / Scene Descriptor (un seul attendu) ;
- lumières temps réel (Point/Spot) > 8 (PC) ou > 2 (Quest) ;
- Quest : triangles estimés > 250 000 ; matériaux > 30 ;
- sources audio (audioSource ou spatialAudio) > 16 ;
- mesh sans collider (sauf mirror/video/écrans/panneaux/placement zone/ceiling) ;
- pickup sans objectSync ; pickup sans rigidbody ;
- miroir hors layer MirrorReflection ;
- PhysBones+Colliders > 1024 ; Contacts > 1024 ; Quest : particules max cumulées > 1000 ;
- Teleport Pad sans Teleport Destination ;
- Object Pool poolSize < 1 ; PlayerObject sans Udon ; Enable Persistence hors PlayerObject ;
- Url Input Field sans Canvas/UI Shape ; Placement Zone entièrement Unaffected ;
- Contact Sender/Receiver : tags vides, > 16 tags, rayon > 3 m ; Contact Receiver sans Udon ;
- TextMeshPro texte vide ; Animator sans Controller ; Constraint Weight hors 0–1 ;
- UI : Canvas sans VRC UI Shape ; élément interactif (Button/Toggle/Slider/Input Field/Dropdown/Scroll Rect/Url Input) hors Canvas (ancêtres parcourus) ; Text/Button UI vides ; Slider Min ≥ Max ou Value hors bornes ; Dropdown sans option/index hors liste ; Graphic Raycaster sans Canvas ;
- Udon Behaviour sans script ;
- avertissements de scripts.
- Aucun problème : un avertissement « prête à builder » (jamais une liste vide).

## 3. Budgets (`vrcBudgets`)

Estimation locale, rang réel calculé par le SDK au build. Triangles par type actif (table `TRIANGLES`, 53 kinds : primitives et prêts à poser, composites estimés). Matériaux : nombre de `materialName` distincts parmi les mesh actifs. Comptés aussi : lumières temps réel (Point/Spot/Decorative), sources audio, pickups, PhysBones+Colliders (/1024), Contacts (/1024), Object Sync, Udon Behaviours, particules max cumulées, Canvas UI et éléments UI. Rang : Excellent/Good/Medium/Poor selon fractions des limites (PC : 1 000 000 triangles, 100 matériaux ; Quest : 250 000, 30).

## 4. Contenu du zip (`buildUnityExport`)

- **Scène `.unity`** : en-tête YAML 1.1 + tag Unity ; RenderSettings, LightmapSettings, NavMeshSettings par défaut ; par objet : GameObject (layer par index, tag, actif), Transform (position, quaternion depuis degrés XYZ, échelle, enfants/parent), MeshFilter (mesh builtin : cube 10202, sphere 10207, capsule 10208, cylinder 10206, plane 10209, quad/mirror/video 10210, pedestal 10206, chair 10202), MeshRenderer (matériau par GUID), Collider (classes 65/135/136, isTrigger), Rigidbody (masse, gravité, kinematic), Light (type, couleur, intensité, portée, angle), Camera + AudioListener (FOV). fileID stables : base `100000 + index*100`.
- **Placeholders composants** : un MonoBehaviour `!u!114` par composant actif du catalogue (42 possibles, un par entrée de `VRC_COMPONENT_CATALOG`), `m_Script` GUID zéro (sauf script attaché : GUID du `.cs`), commentaire « PLACEHOLDER VRChat : <nom à brancher> » + **tous les réglages** en commentaires (`poolSize: 12`, `tags: "Hand, Head"`, `text: "…"`, pull/spring…) + consigne de branchement. Générés par boucle sur `VRC_COMPONENT_CATALOG`, pas codés en dur par composant. Mesh des prêts à poser : primitive builtin correspondante (quad pour panneaux/écrans, cylindre pour pads, capsule pickup, sphère audioZone, plane floor/ceiling, cube pour le reste).
- **Matériaux `.mat`** : shader du catalogue `shaders.ts` (31 shaders Unity/VRChat, spec 11) ; `_Color` (alpha = opacité), `_Glossiness = 1 − roughness`, `_Metallic`, `_Cutoff`, `_EmissionColor`, tiling ; texture procédurale du sol par défaut / des Floor (ADR-0031/0032) si utilisée : vrai PNG généré `Assets/Textures/UdonTypeScriptGround.png` + `.meta` TextureImporter, `_MainTex` référencé par GUID + commentaire « # Texture : … » (relu à l'import générique), nom du matériau suffixé `_udon-ts`, README mentionnant `Assets/Textures`. Référence shader : fileID built-in vérifié, GUID du `.shader` custom (`Assets/Shaders/`), sinon commentaire « Shader visé » + Standard en attendant (aucun GUID inventé). GUID déterministe (hash FNV-like `guidFrom`) depuis le nom : stable entre exports du même contenu.
- **Encodage, racine de modèle, pancartes, placeholders** (ADR-0044) : chaînes YAML Unity décodées/encodées comme Unity (`\xE9` → é : productName, noms, textes TMP, valeurs de modifications), noms d'entrées zip CP437/UTF-8 (flag bit 11) / champ 0x7075 ; modèle FBX/OBJ à un seul nœud de tête = ce nœud est la racine d'instance (mods en remplacement, pas de double pré-rotation ; racine synthétique seulement multi-têtes/glTF), géométries homonymes à assetId distincts ; pancartes TMP/UI relues avec alignement/auto-size/débordement/couleur et rendues en plan à la taille du rect (wrap, auto-size borné, ellipsis), échelle de police TMP façon Unity (ADR-0053 : `m_isOrthographic` relu, TextMeshPro 3D hors Canvas échelonné fontSize × 0,1, UGUI Canvas tel quel, matériau de police jamais unresolved) ; `.mat`/sprite absents du zip = placeholder orange nommé dans l'aperçu (`MaterialSettings.unresolved`), jamais un blanc silencieux ; couleurs matériau `.mat` relues en sRGB tel que Unity les fournit, identité à l'import et à l'export `.mat` régénéré, aller-retour exact (ADR-0056, corrige l'ADR-0054) ; meshes embarqués `!u!43` dans la scène/prefab décodés (`m_VertexData`, overrides `m_Mesh` d'instance compris) et réémis en `Assets/Meshes/*.asset` à l'export, illisible = placeholder aux bounds `m_LocalAABB` + raison (ADR-0054).
- **Version d'importeur + réimport** (ADR-0045) : chaque import zip estampille la scène (`SceneData.importMeta` : version d'importeur, fichier, scène) ; un projet importé par une version plus ancienne (ou avant l'estampillage, détecté via meshes/matériaux importés) affiche à l'ouverture le bandeau « L'import a été amélioré, réimporte ton zip » — rouvrir ne réapplique jamais les correctifs d'import. Zip source du dernier import conservé en IndexedDB locale (jamais serveur) pour réimport en un clic ; version éditeur/importeur visible (statut, Help/À propos, Console, résumé d'import, WebMCP `get_editor_state.import` + `import_project_zip reimportStored`, 71 inchangé). Tout correctif d'import incrémente `IMPORTER_VERSION`.
- **RectTransform importés** (ADR-0042) : réécrits en vrais docs `RectTransform` (classe 224, ancres/pivot/sizeDelta d'origine, anchoredPosition recalculée depuis la position éditée), sans quad MeshFilter parasite ; le composant Image/Texte/Canvas reste un placeholder documenté à rebrancher. À l'import, le placement suit Unity : table fileID du `.meta` modèle pour les overrides d'enfant, parent stripped, objets/composants retirés/ajoutés d'instance, RectTransform recalculé (ancres/pivot), SpriteRenderer/TextMesh dimensionnés, cible ambiguë signalée jamais appliquée au mauvais exemplaire.
- **Scripts** : `Assets/Scripts/<Classe>.cs` + `.meta` (GUID `guidFrom("script:<Classe>")`) si compilation OK ; sinon `<nom>.<ts|cs>.source.txt` + `<nom>.ERREURS.txt`. Jamais de C# faux.
- **Prefabs du projet** : `Assets/Prefabs/<Nom>.prefab` + `.meta` (YAML de l'objet racine, réglages de scène retirés) pour chaque prefab du contexte courant.
- **ProjectSettings** : `ProjectVersion.txt` (référence Unity) + `ProjectSettings.asset` (`productName` = nom du projet, relu à l'ouverture zip).
- **Blueprint ID** : reporté dans le placeholder Scene Descriptor (`blueprintId:`) et les métadonnées ci-dessous.
- **`README-VRChat.md`** : étapes d'import personnalisées (nom de scène, VRCWorld à glisser depuis le package SDK à la place du placeholder — aucun descriptor à ajouter à la main —, scripts, prefabs SDK et du projet, réouverture dans l'éditeur), limites honnêtes.
- **`<nom>.scene.json` + `VRChatEditorProject.json`** : round-trip éditeur exact via File > Open Project… (scène complète + Blueprint ID + prefabs du projet ; métadonnées ignorées par Unity), **matériaux rafraîchis depuis les `.mat` du zip** (ADR-0057 : un export d'importeur ancien ne fige plus ses albédos délavés/blancs au réimport, bandeau 1 clic compris ; matériau édité ici préservé via le `.mat` régénéré). Test : `client/test-project-zip.ts` §1 (export → import = même projet) + §1b (export ancien figé réimporté, albédos restaurés).
- **Zip** : format stored (sans compression), CRC32 implémenté localement, noms UTF-8 ; aucune dépendance.

## 5. Parcours Unity attendu

Projet Worlds via Creator Companion (Unity 2022.3.22f1, SDK 3.10.7) → copier Assets/Scenes+Materials+Scripts+Prefabs avec `.meta` → ouvrir la scène → remplacer chaque placeholder par le composant SDK homonyme et reporter les champs → vérifier programmes UdonSharp et champs publics → matériaux/lightmap → Control Panel : Build & Test puis Build & Publish (privé d'abord, Trust Rank requis) → noter le Blueprint ID dans l'éditeur.

## 6. Limites connues

- Aucun asset externe (mesh, texture, Animator) ; primitives builtin uniquement. Instances de prefabs officiels du SDK (`sdkPrefabId`) : placeholder MonoBehaviour documenté dans la `.unity` + section README « Prefabs SDK VRChat instanciés » référençant le chemin d'origine `Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/…` à glisser dans Unity à la place du placeholder (Transform reporté, réglage à vérifier par prefab) — aucune copie du prefab SDK dans le zip.
- Layers par index selon la liste éditeur ; projet Unity différent = réassignation manuelle.
- Éclairage non baké ; NavMesh/RenderSettings par défaut.
- Estimation de rang approximative (pas de draw calls réels, pas d'occlusion).
- Le zip n'est pas un package Unity (`.unitypackage`) : copie de dossiers manuelle, guidée par le README.
