# Spec 06 — WebMCP

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : définitions des outils dans `client/src/App.tsx` (registre `wm`/`wmRef`), enregistrement `client/src/webmcp.ts`. Décision : ADR-0009. Liste publique : documentation utilisateur, page WebMCP.

## 1. Principe de parité

**Tout ce qui se fait à la main se fait en WebMCP.** Chaque outil appelle les mêmes fonctions que l'UI (création, mutation, room, export, scripts…) : Undo, diffusion multi, persistance et validations s'appliquent à l'identique. Toute nouvelle fonction manuelle doit ajouter ou étendre un outil dans le même changement (exemple : Help > Documentation ⇒ `set_editor_view` dialog=`documentation`).

## 2. Enregistrement

```mermaid
sequenceDiagram
    participant UI as Éditeur (App.tsx)
    participant WM as webmcp.ts
    participant NAV as Navigateur
    participant AG as Agent WebMCP
    UI->>WM: registerWebMcpTools(71 outils, log)
    WM->>NAV: document.modelContext ?? navigator.modelContext
    alt API absente
        WM-->>UI: available=false, log Console discret<br/>éditeur inchangé, liste dans Help
    else API présente
        loop chaque outil
            WM->>NAV: registerTool({name, description, inputSchema,<br/>annotations readOnlyHint/consequentialHint, execute})
        end
        WM-->>UI: registered n/71, échecs éventuels loggés
        AG->>NAV: découverte des outils
        AG->>UI: execute(args) via le navigateur
        UI-->>AG: {content:[{type:"text", text: JSON {ok, …}}], isError?}
    end
```

- Format d'enregistrement prouvé sur Chrome WebMCP (2026-12-26) : annotations déclarées `readOnlyHint` / `consequentialHint`, ressorties `readOnly` / `consequential` côté découverte.
- Enveloppe `wrapTool` : toute mutation ferme l'écran d'accueil (l'utilisateur voit le résultat) ; exceptions converties en erreurs françaises structurées, jamais brutes.
- Résultats : JSON lisible `{ok:true, …}` ou `{ok:false, error}` avec `isError`.

## 3. Inventaire (71 outils)

- **Lecture readOnly (14)** : `get_editor_state`, `list_objects`, `get_object`, `validate_vrchat`, `list_prefabs`, `list_sdk_prefabs` (recherche optionnelle, catalogue `SDK_PREFABS`), `list_materials`, `get_preferences`, `get_room_state`, `get_room_link` (lien d'invitation `?room=CODE` de la room active, sans pseudo, erreur explicite hors room), `get_console_logs`, `list_scripts`, `get_script`, `compile_script`.
- **Objets** : `create_object`, `delete_object`†, `duplicate_object`, `rename_object`, `set_parent` (déplacement Hierarchy ADR-0033 : `parent` id/nom/null racine, `index` parmi les frères pour réordonner, `createGroup`/`groupName` pour un groupe Empty parent, transform monde préservé ; résumés d'objets avec `siblingIndex`), `set_object_active`, `set_tag_layer`.
- **Transform/caméra** : `set_transform`, `move_object`, `rotate_object`, `scale_object`, `reset_transform`, `focus_object`, `frame_all`, `zoom_camera`.
- **Matériaux/composants** : `set_material`, `set_collider`, `set_rigidbody`, `set_light`, `set_camera_fov`, `set_vrc_component` (énumération = les 42 clés de `VRC_COMPONENT_CATALOG`, réglages via `settings` validés par `applyVrcSettings`, anciens paramètres capacity/respawnHeight/proximity/orientation conservés en alias ; `create_object.kind` énumère les 53 kinds dont les 42 prêts à poser ; `list_objects`/`get_object` exposent les composants actifs de chaque objet).
- **Projet/scène** : `new_project`†, `new_scene`†, `rename_scene`, `save_project`†, `export_scene_json`†, `export_vrchat_zip`†, `import_scene_json`†, `import_unity_scene`†, `import_project_zip`† (zip base64 + `fileName`/`scenePath` optionnels, projet importé comme projet courant solo/room, round-trip exact de notre export, résumé + avertissements renvoyés ; même cœur que File > Open Project…), `set_blueprint_id`.
- **Édition/vue** : `select_object`, `undo`, `redo`, `set_play_state`, `set_tool`, `set_snap`, `set_editor_view` (onglets, docking `dockTab`/`dockZone`/`dockIndex`, agent IA `aiEnabled`/`aiPanel` — état local —, panneaux, plateforme, dossier Project, recherche Hierarchy, dialogues help/settings/vrHelp/newProject/documentation/startup — popup de démarrage Window, hors room comme le menu —, boussole d'orientation Unity `sceneView` front/back/right/left/top/bottom + `projection` perspective/orthographic, ADR-0035, refusé en Play ; `get_editor_state.sceneCamera` expose projection/vue alignée/boussole visible), `clear_console`, `set_preferences`, `enter_vr`†.
- **Multi** : `create_room`† (paramètres `projectSource` copy/new, `projectName`, `template` : projet propre à la room ; renvoie code + lien d'invitation `?room=CODE`), `join_room`† (charge le projet de la room, solo mis de côté ; renvoie aussi le lien), `leave_room`† (flush room + restauration solo), `set_microphone`†. `get_editor_state`/`get_room_state` exposent le contexte (`context` solo/room, `roomCode`, `soloProjectName`, lien de la room) ; aucun outil ne peut écrire dans l'autre contexte (ADR-0013). Partage par lien : ADR-0022.
- **Prefabs** : `create_prefab`, `instantiate_prefab`, `delete_prefab`† (prefabs du projet courant) ; `instantiate_sdk_prefab` (prefabs officiels du SDK, énumération = ids de `SDK_PREFABS`, parent/position optionnels, racine forcée pour VRCWorld/VRCPortalMarker). `list_objects`/`get_object`/`get_editor_state` exposent `sdkPrefab`/`sdkPrefabCount`/`sdkPrefabInstances` ; `set_editor_view.projectFolder` accepte `Packages`, `VRChat SDK - Worlds`, `SDK Prefabs`.
- **Scripts** : `create_script`, `update_script`, `delete_script`†, `attach_script`, `open_vscode`† (clone VS Code /vscode avec les scripts du projet courant, aller-retour des modifications ; repli explicatif hors standalone, URL de session renvoyée si l'onglet est bloqué).
- **Application PWA** : `application_pwa`† (status/frame_hint/frame_preview/install/check_update/apply_update, mêmes fonctions que Help > Installer l'application / Frame custom… / Mettre à jour ; installation production standalone uniquement, explication dans l'espace Muse ; `get_editor_state.pwa` expose installée/overlay/`frameCustom` (active/available/unsupported/browser — available = bandeau chevron ▾ « Masquer la barre de titre ») /mise à jour — ADR-0026, spec 10).
- **Interaction Play** : `set_interaction` (méthode click/proximity/key/hover, fonction du script appelée, texte, distance max, touche — par objet, persisté/synchronisé/exporté en placeholder), `interact_object` (déclenche en Play la fonction choisie). `get_editor_state` expose `playInteractables`/`playHover` ; `get_object` expose script, méthodes et réglages d'interaction.

† = `consequential` (18 au total). Descriptions et schémas d'entrée en français, `additionalProperties:false`, énumérations fermées (kinds, tags, layers, composants…).

## 4. Conventions d'arguments

- Référence d'objet : id ou nom exact ; omis = sélection ; nom ambigu = erreur listant les id candidats ; introuvable = erreur guidant vers `list_objects`.
- Validation stricte côté outil : types, vecteurs [x,y,z] finis, couleurs `#rrggbb`, énumérations avec valeurs possibles dans le message d'erreur.
- Exports : JSON renvoyé dans le résultat (`sceneJson`, téléchargement optionnel) ; zip généré et téléchargé comme le menu, métadonnées renvoyées.
- **Jamais exposés** : identifiants/mot de passe TURN (ni lecture ni écriture) ; `get_preferences` expose pseudo, couleur, URL relais, standalone, propriétaire, `turnConfigured` booléen seulement.

## 5. Vérification

Découverte et appels réels effectués avec le CLI WebMCP du propriétaire contre le serveur local (2026-12-26) : 63 outils découverts à l'époque (71 depuis l'ajout des prefabs SDK, de `open_vscode`, de `import_project_zip`, de `set_interaction`/`interact_object` (ADR-0019, couverts par `client/test-play-sim.ts`), puis de `get_room_link` (ADR-0022, modèle couvert par `client/test-room-link.ts`) et de `application_pwa` (ADR-0026, couvert par `client/test-pwa.ts`) — ce dernier couvert côté modèle par `client/test-project-zip.ts`, `list_sdk_prefabs`/`instantiate_sdk_prefab` par `client/test-catalog.ts`), lectures et mutations appelées, refus des consequential sans confirmation vérifié (`delete_object`). Non vérifié par ce canal : room réelle complète et entrée VR casque (dépendent de l'environnement).

## 5 bis. Parité auditée (2026-12-27)

Audit de parité complet contre l'UI manuelle, fonctionnalité récente par fonctionnalité récente : partage de room par lien (`get_room_link` readOnly + `link` dans create/join/get_room_state, copie presse-papiers volontairement hors outil), panneaux swipe (`set_editor_view` showHierarchy/showInspector/showBottom + `get_editor_state.panels`, état local), téléphone spectateur (garde `phoneWebMcpBlocked` : lectures + caméra/Play/interaction/join/leave/micro autorisés, toute édition refusée avec le message spectateur, création de room comprise), interaction paramétrable (`set_interaction`/`interact_object`), import zip (`import_project_zip`), IA (`set_editor_view` aiEnabled/aiPanel ; l'agent IA utilise ce même registre), définitions TS/C# (aide à l'écriture, pas une action : `compile_script` + `open_vscode` couvrent l'actionnable), logo/Open Graph (non pertinent, aucun réglage manuel), popup de démarrage (`set_editor_view` dialog=`startup`, ajouté à cet audit), PWA/frame custom (`application_pwa` status/frame_hint/frame_preview/install/check_update/apply_update + `get_editor_state.pwa`, ADR-0026 ; frame_hint = réaffichage du bandeau d'activation chevron, même fonction que Help). Énumérations dérivées des catalogues, jamais codées en dur : `create_object.kind` = 53 kinds, `set_vrc_component.component` = 42 clés, `instantiate_sdk_prefab.id` = 9 ids, tags/layers/méthodes d'interaction fermés. Exceptions assumées et documentées : identifiants TURN jamais exposés, copie presse-papiers (l'outil renvoie le lien), conversation IA elle-même (l'agent WebMCP est l'interlocuteur).

## 6. Limites connues

- API expérimentale : disponibilité selon navigateur/flags ; aucun repli serveur (les outils vivent dans la page ouverte).
- L'agent agit dans la session de l'utilisateur : mêmes droits propriétaire/invité que l'UI.
