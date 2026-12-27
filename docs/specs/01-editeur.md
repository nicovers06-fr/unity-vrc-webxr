# Spec 01 — Éditeur

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/App.tsx` (UI, menus, panneaux, dialogues), `client/src/Editor3D.ts` (vue 3D Three.js, gizmo, caméra, Play, VR), `client/src/model.ts` (modèle de scène, export/import YAML), `client/src/projectZip.ts` (ouverture de projet zip), `client/src/AiPanel.tsx` + `client/src/aiAgent.ts` (agent IA), `client/src/theme.css` (disposition Unity).

## 1. Objet

Éditeur de maps VRChat dans le navigateur, UX calquée sur l'éditeur Unity par défaut (référence Unity 2022.3.22f1 / SDK Worlds 3.10.7) : menus File/Edit/Assets/GameObject/Component/Window/IA/Help (IA : agent IA activable/désactivable, état local, LanguageModel Chrome prioritaire puis proxy Gemini serveur en cascade directe `gemini-4-helium` → `gemini-3.5-flash-lite`, timeout premier morceau 10 s par modèle avec coupure et bascule backup — ADR-0015), Hierarchy | Scene/Game | Inspector, Project/Console/VRChat SDK/Room & Vocal/Scripts en bas, barre de statut. Thème sombre unique (pas de mode clair). Mobile : panneaux en feuilles superposées (62dvh), navigation par la barre de statut, menus défilants horizontalement.

```mermaid
flowchart LR
    subgraph "Éditeur (client)"
        UI["App.tsx<br/>menus, Hierarchy, Inspector,<br/>panneaux, dialogues"]
        E3D["Editor3D.ts<br/>Three.js, gizmo,<br/>caméra, Play, VR"]
        MODEL["model.ts<br/>SceneData, export/import,<br/>validations, budgets"]
        UDON["udon.ts<br/>TS → Udon#, validation .cs"]
        NET["network.ts<br/>mesh WebRTC"]
        WMCP["webmcp.ts<br/>enregistrement des outils"]
    end
    UI <--> E3D
    UI --> MODEL
    MODEL --> UDON
    UI <--> NET
    UI --> WMCP
    UI -->|"POST ./actions"| SRV["Serveur<br/>(espace ou standalone)"]
    NET -->|"signalisation + snapshot"| SRV
```

## 2. Modèle de scène

`SceneData { name, objects: GameObjectData[], scripts: ScriptAsset[] }` (`model.ts`). Un `GameObjectData` porte : `id`, `name`, `parentId`, `active`, `kind`, `pos/rot/scale` (Vec3 ; rotation en degrés XYZ), `color`, `roughness`, `metalness`, `collider` (`none|box|sphere|capsule`), `isTrigger`, `rigidbody {enabled, mass, gravity, kinematic}`, `tag`, `layer`, `light {intensity, range, angle, color}`, `cameraFov`, `vrc: VrcComponents`, `scriptId`.

Types d'objets (`Kind`, 53) : base Unity (`empty`, `cube`, `sphere`, `capsule`, `cylinder`, `plane`, `quad`, `dirLight`, `pointLight`, `spotLight`, `camera`) + **42 prêts à poser** (`READY_TO_PLACE_GROUPS`, menu GameObject > VRChat en 7 groupes : Essentiels, Interaction, Téléportation & zones, Écrans & panneaux, Mobilier, Architecture, UI (Canvas World Space) — spawn, mirror, video, portal, pedestal, chair, interactButton, door, pickupProp, objectPoolSpawner, movingPlatform, launchPad, teleportPad, teleportDestination, respawnZone, audioZone, placementZoneBox, bigVideoScreen, textPanel, billboardSign, imageFrame, urlInputPanel, sofa, bed, table, decorativeLight, wall, floor, ceiling, stairs, ramp, barrier, uiCanvas, uiPanel, uiButton, uiToggle, uiSlider, uiInputField, uiText, uiImage, uiScrollView, uiDropdown). Création hiérarchique UI via `makeReadyObjects` : élément sous un Canvas World Space neuf (Canvas+Scaler+GraphicRaycaster+UI Shape) ou rattaché au Canvas parent existant ; uiPanel = Canvas + Titre + Bouton ; sélection = élément UI. Défauts par type dans `makeObject` (position/échelle/couleur, collider/trigger/rigidbody adaptés, composants préconfigurés : spawn→sceneDescriptor, mirror→mirror + layer MirrorReflection, pickupProp→pickup+objectSync+rigidbody+layer Pickup, urlInputPanel→canvas+uiShape+urlInputField+udon, sofa/bed→station, placementZoneBox→placementZone…). Géométries composites reconnaissables dans `Editor3D` (escalier à marches, canapé, lit, table, porte, barrière, bouton ; zones translucides ; texte des panneaux affiché), export en primitive simple (spec 02). Noms uniques par suffixe ` (n)`.

Composants attachables à tout objet : **catalogue unique** `VRC_COMPONENT_CATALOG` (`model.ts`, 42 entrées : 20 VRChat SDK Worlds, 6 Dynamics, 14 UI (Unity + VRChat), 2 Unity allowlistés), source des menus Component, de l'Add Component avec recherche, des sections Inspector génériques (champs typés number/boolean/select/text validés par `applyVrcSettings`), des placeholders d'export et de l'outil WebMCP `set_vrc_component`. État dans `VrcComponents` (booléens ou objets `{enabled, …réglages}`), `normalizeVrc` fusionne les défauts champ par champ (rétrocompatibilité anciens JSON/rooms/prefabs). Noms vérifiés dans la doc SDK Worlds ; écartés documentés : downloaders/VRCGraphics/VRCJSON (API Udon), Animator Play Audio/Layer/Tracking/Locomotion (state behaviours avatar), Network ID (utilitaire SDK).

Tags : Untagged, Respawn, Finish, EditorOnly, MainCamera, Player, GameController. Layers (14, ordre = index exporté) : Default, TransparentFX, Ignore Raycast, Water, UI, Player, PlayerLocal, Environment, Pickup, PickupNoEnvironment, MirrorReflection, Walkthrough, Reserved1, Reserved2.

Modèles de scène : `defaultScene(name)` = caméra, lumière directionnelle, Ground (plane), cube, spawn, miroir + script `InteractExample` TypeScript ; `emptyScene(name)` = caméra + lumière. `cleanProjectName` : caractères interdits fichier → espaces, 64 caractères max, vide = refusé par l'UI.

## 3. Édition

- Sélection unique (Hierarchy, clic 3D par raycast, VR gâchette, WebMCP). Inspector : en-tête (actif, nom, tag, layer, parent), Transform, Mesh Renderer, Collider, Rigidbody, Light, Camera, sections VRChat présentes, Add Component. Menus ⋮ par composant (Reset, Remove Component). Champs numériques : virgule décimale acceptée, validation Entrée/blur.
- Outils Q/W/E/R (Main/Déplacer/Rotation/Échelle), gizmo TransformControls, snap optionnel (translation 0,1/0,25/0,5/1 m, rotation 15°, échelle 0,1).
- Caméra Scene : Alt+glisser gauche orbite ; zoom molette vers curseur, Alt+glisser droit, boutons +/− (appui maintenu, facteurs 0,92/1,09), touches +/− (0,88/1,14) ; pan outil Main ou clic milieu ; vol clic droit + WASD/QE (Shift rapide) ; F cadre sélection ou map ; tactile 1 doigt orbite/tap-sélection, 2 doigts pincement + pan. Distance caméra bornée [0,5 ; 120].
- Hierarchy : recherche par nom (déplie), renommage double-clic/F2, menu contextuel (créer enfant, Rename, Duplicate, Delete, Set Parent avec exclusion soi+descendants, Activate/Deactivate), œil actif/inactif.
- Undo/Redo : piles de snapshots JSON de scène ; un glisser gizmo / saisie grip = une étape (snapshot pré-drag commité au relâcher) ; modifications distantes multi exclues de l'historique local ; plafond implicite par mémoire (pas de borne explicite — limite connue).
- Raccourcis : Ctrl+S, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, Ctrl+D, Ctrl+Shift+N, Q/W/E/R, F, Suppr/Retour arrière, Échap ; inactifs en saisie de champ ; Q/W/E/R suspendus pendant le vol clic droit et en Play (hors Ctrl+*).
- **Disposition locale (tailles + docking)** : zones redimensionnables par drag de bord (`LayoutSeparator`, bornées, double-clic/clavier) et **onglets déplaçables en drag & drop de zone en zone** façon Unity (9 onglets obligatoires Hierarchy/Scene/Game/Inspector/Project/Console/VRChat SDK/Room/Scripts + onglet IA optionnel, ABSENT par défaut (premier lancement, reset, ancienne disposition migrée : onglet IA automatique retiré, reste préservé) — il n'apparaît, placé en zone de droite, que si l'agent est activé ET le toggle unique « Afficher le panneau IA » du menu IA coché (activation seule = aucun onglet ; toggle décoché ou désactivation = onglet retiré ; sélection explicite persistée localement, zone dockée retrouvée au rechargement ; activer/déplacer un onglet IA absent ne le crée pas), chat conservé via hôte stable en portail ; 4 zones gauche/centre/droite/bas ; drag pointeur souris/tactile avec seuil, fantôme et indicateur d'insertion, réordonnancement intra-zone, zone vide repliée réapparaissant en bande de dépôt pendant le drag, clavier Alt+←/→ réordonner et Alt+↑/↓ changer de zone). Modèle pur dans `layout.ts` (`DockLayout`, `moveDockTab`, `normalizeDockLayout` réparateur), persisté **strictement en local** (`localStorage`, clés tailles + dock) : jamais dans le projet, les ops P2P ni le snapshot de room, jamais synchronisé entre créateurs. Scene/Game partagent un seul canvas WebGL (nœud hôte stable déplacé tel quel, moteur/caméra jamais recréés ; séparés dans deux zones, le dernier activé héberge la vue, l'autre propose de la ramener). Window > Réinitialiser la disposition (locale) remet tailles + docking par défaut, sans onglet IA (toggle panneau décoché, agent inchangé). **Contenus d'onglets responsive** : chaque zone est un conteneur mesuré (container queries CSS sur `.dock-zone`, seuils par contenu dans `theme.css`) ; quand le contenu horizontal ne tient plus dans la largeur réelle de la zone, il passe en **mode vertical** (Project/Scripts : arbre/liste au-dessus ; VRChat SDK 3→2→1 colonnes ; Inspector libellés au-dessus des champs ; Room/IA pleine largeur ; barre d'onglets repliée) sans scroll horizontal parasite. Parité WebMCP : `set_editor_view` `dockTab`/`dockZone`/`dockIndex`, `get_editor_state.dockLayout` (scope local-browser). Tests : `client/test-layout.ts` (déplacements, zone vide, réparation, persistance A/B, 0 op en room) + probe navigateur (drag bas→latéral et inverse, rechargement, reset).

## 4. Play / Pause / Step

```mermaid
stateDiagram-v2
    [*] --> Edit
    Edit --> Play: Play (snapshot scène,<br/>avatar au spawn)
    Play --> Paused: Pause
    Paused --> Play: Pause (reprise)
    Paused --> Paused: Step (1 frame physique 1/60 s)
    Play --> Edit: Stop (restaure le snapshot)
    Paused --> Edit: Stop (restaure le snapshot)
    Edit --> Play: Step (démarre Play)
```

Physique Play : gravité −9,81 m/s² sur les Rigidbody actifs, non-kinematic, avec gravité ; sol plancher à `|scaleY|/2` ; pas de collisions entre objets (limite connue). Avatar : WASD/ZQSD, glisser pour regarder, Espace saut, Shift course. La vue centrale bascule Game en Play, Scene au Stop.

## 5. Projet, sauvegarde, import

- **New Project…** : formulaire (nom validé, modèle vrchat/empty) → confirmation explicite listant les effets **par contexte** → création dans le contexte courant uniquement (ADR-0013) : en room, seul le projet de la room est remplacé (diffusé + sauvegardé dans la room, solo intact) ; en solo, seul le solo (sauvegarde workspace si propriétaire, aucune room touchée). Arrêt Play, reset sélection/historique/Blueprint ID du contexte, prefabs du projet conservés. Le cœur `createNewProject` est partagé avec l'outil WebMCP `new_project`. Contexte courant affiché en permanence (barre de menus + barre de statut : Projet · Solo / Room CODE).
- **New Scene** : `defaultScene()` remplace la scène, undoable, Blueprint ID et prefabs intacts.
- **Save (Ctrl+S)** : `saveProject` serveur si propriétaire ; invité = message explicite, session seulement. Persistance automatique débouncée côté propriétaire pour scène/prefabs/préférences.
- **Save As JSON** : téléchargement `<nom>.scene.json` (scène complète).
- **Import** `.json` (`parseSceneJson` : normalisation défensive, fusion des défauts VRChat, scripts filtrés par langage) et `.unity` YAML Force Text (`parseUnityYaml` : GameObject/Transform+RectTransform/MeshFilter builtin/MeshRenderer+matériau par GUID/Collider+isTrigger/Rigidbody/Light/Camera, MonoBehaviours reconnus — placeholders documentés de notre export, vraies classes SDK via `m_EditorClassIdentifier`, scripts du projet par GUID de `.meta` retrouvés attachés, composants Unity natifs Canvas/Animator/ParticleSystem/AudioSource, inconnus signalés en avertissement ; binaire refusé avec message ; aucun GameObject = erreur). Import = remplacement undoable, diffusé en multi.
- **Open Project… (.zip VRChat/Unity)** (`client/src/projectZip.ts`, ADR-0016) : File/Assets > Open Project… décompresse côté client (répertoire central ZIP lu à la main, stored + deflate `DecompressionStream`, CRC vérifié, seuls les fichiers reconnus sont extraits ; garde-fous 100 Mio / 5 000 entrées / 250 Mio décompressés / 20 Mio par fichier texte, chemins traversants refusés, zip64/multi-disques/chiffré refusés avec message). Dialogue de confirmation (résumé, avertissements, effets par contexte, choix de scène si plusieurs `Assets/Scenes/*.unity`, première par défaut signalée) avant tout remplacement ; zip invalide/sans scène/`.unity` binaire = erreur française + détail brut en Console, projet courant intact. Deux chemins : **round-trip exact** de notre export (`<nom>.scene.json` + `VRChatEditorProject.json` : scène, scripts attachés, Blueprint ID, prefabs identiques) ou **import générique** Unity/VRChat (scène YAML, scripts `.cs` Udon#/`*.ts` sous Assets retrouvés attachés par GUID, matériaux `.mat`, prefabs `.prefab` objet racine, `ProjectSettings` productName/version, Blueprint ID cherché scène → ProjectSettings → descriptor/PipelineManager, assets binaires comptés et signalés non importés, racine de projet avec dossier parent tolérée). Application = remplacement du projet du **contexte courant** via `replaceProjectInContext` (partagé avec New Project) : en room diffusé + sauvegardé dans la ligne de la room (1 projet par room, solo intact), en solo workspace propriétaire ou session invité ; prefabs importés remplacent ceux du contexte, Blueprint ID du zip, reset sélection/historique, arrêt Play. Parité WebMCP `import_project_zip` (base64, `scenePath` optionnel, consequential). Tests : `client/test-project-zip.ts` (round-trip, générique déflaté multi-scènes + choix, scripts attachés, YAML seul, refus).
- **Panneau IA — conversation** (`AiPanel.tsx`, ADR-0015 + addendum) : le gros bloc « IA locale indisponible » (raison française simple) n'apparaît qu'**une fois, au début de la conversation** (vérification `availability()` à l'ouverture, inséré en tête ; décision pure `localAiNotice` dans `aiAgent.ts` testée) ; jamais répété par message/réponse ; un changement de situation (disponible ↔ indisponible) ne produit qu'un **court avis** dans la Réflexion. Toutes les actions avant la réponse finale (statuts backend/modèle, bascules, appels d'outils WebMCP en cours puis fait/échec + détail, confirmations/refus, texte intermédiaire du modèle, courts avis) vivent dans un bloc **« Réflexion » dépliable** par demande : **déplié par défaut tant qu'il n'est pas terminé** (actions en direct), **replié par défaut une fois terminé** (choix manuel pendant le travail réinitialisé à la fin, dépliable/repliable manuellement ensuite, nombre d'étapes en en-tête) ; réponse finale streamée hors du bloc, confirmation d'action sensible hors du bloc, erreurs/arrêt/limite en message final visible. Arguments de confirmation tronqués (grosses valeurs type zip base64 jamais affichées en entier).
- **Prefabs du projet** : capture d'un seul GameObject (pas de sous-arbre — limite connue), nom = nom de l'objet (remplacement si doublon), instanciation par double-clic Project ou WebMCP, persistés avec le projet (propriétaire), conservés entre projets.
- **Prefabs officiels du SDK Worlds** : catalogue `SDK_PREFABS` (`model.ts`, 9 fichiers réels du package `com.vrchat.worlds` sous `Samples/UdonExampleScene/Prefabs`, liste fidèle à la doc officielle « SDK Prefabs » : VRCWorld, VRCMirror, UdonSyncPlayer AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync ; Object Pool/Pickup/Player Object/Udon Behaviour/UI Shape sont des composants, pas des prefabs). Section dédiée du panneau Project (arbre Packages > VRChat SDK - Worlds > Prefabs, visible aussi depuis Assets, recherche fr/en), menu Assets > Prefabs SDK VRChat, instanciation double-clic/bouton/glisser-déposer Scene (`instantiateSdkPrefab`/`makeSdkPrefabObjects` : géométrie du kind mappé + composants préconfigurés, racine marquée `sdkPrefabId`, racine forcée pour VRCWorld/VRCPortalMarker, hiérarchie Canvas pour Udon Variable Sync). `sdkPrefabId` voyage avec la scène (sauvegarde, undo, ops room) ; Inspector section « Prefab SDK » (chemin d'origine, détachement possible) ; validations dédiées (racine, double VRCWorld, id inconnu, programme Udon du prefab sans avertissement) ; export placeholder + README référencés vers le chemin d'origine, aucune copie du prefab (spec 02). WebMCP `list_sdk_prefabs`/`instantiate_sdk_prefab` (67 outils avec `open_vscode` et `import_project_zip`). Test : `client/test-catalog.ts` §6.
- **Blueprint ID** : champ Content Manager, persisté avec le projet, réinitialisé par New Project.
- **Preferences** : relais WebSocket, TURN (URL/user/mot de passe) ; persistées si propriétaire, session si invité ; appliquées à la prochaine connexion room.
- **Help > Documentation** : ouvre `/docs` en nouvel onglet (même origine en standalone ; documentation publique de production depuis l'espace hébergé) ; fenêtre bloquée = notice avec l'URL. Parité WebMCP via `set_editor_view` dialog=`documentation`.

## 6. Écran d'accueil et présence locale

Overlay initial : pseudo (max 24, requis pour créer/rejoindre), 8 couleurs d'avatar, créer/rejoindre/solo. Avatar : sphère colorée, 2 yeux, nametag pseudo, indicateur micro. Présence bureau = position caméra ; Play = avatar ; VR = tête réelle.

## 7. Limites connues

- Pas de multi-sélection, pas de terrain sculpté/meshes importés/textures, pas de C# Unity général (Udon uniquement) ; Animator/Canvas/TextMeshPro/Particle System sont des placeholders documentés, pas des éditeurs dédiés.
- Physique Play simplifiée (chute verticale, sol plat).
- Historique Undo sans borne explicite ; scènes limitées par les plafonds serveur (snapshot 600 000 caractères, voir spec 03/07).
- Un seul projet **solo**/workspace par instance (ligne `main`), pas de comptes utilisateurs ; en revanche un projet par room, indépendant du solo et des autres rooms (ADR-0013).
