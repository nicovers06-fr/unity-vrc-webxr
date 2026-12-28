# Piloter l'éditeur avec WebMCP

**WebMCP** permet à un agent compatible de découvrir et d'appeler des outils structurés exposés par une page web. Cet éditeur expose **71 outils** qui couvrent **tout ce qui se fait à la main** : objets, Transform, matériaux, composants VRChat, scripts, projet, Play, rooms, prefabs, export.

Chaque outil appelle exactement les mêmes fonctions que l'interface manuelle : Undo/Redo, diffusion multi-joueurs, sauvegarde du projet et validations VRChat s'appliquent à l'identique. Tu vois le résultat dans l'éditeur, en direct.

## Prérequis

WebMCP est une API navigateur expérimentale (draft W3C). Il faut un navigateur compatible, par exemple Chrome avec le flag WebMCP activé, et un client/agent WebMCP pour découvrir et appeler les outils de la page ouverte.

Sans l'API, rien ne casse : l'éditeur fonctionne exactement comme avant, un message discret dans la Console indique que les outils ne sont pas exposés, et la liste complète reste visible dans **Help > Outils WebMCP**, avec l'état d'enregistrement dans ton navigateur.

## Annotations : readOnly et consequential

- **`readOnly`** (14 outils) : lecture seule, aucun effet de bord. Un agent peut les appeler librement pour comprendre l'état de ta map.
- **`consequential`** (17 outils) : action destructrice ou externe — suppression, nouveau projet, sauvegarde, export, import, room, micro, VR, ouverture du clone VS Code. Un client WebMCP sérieux demande ton accord avant de les appeler (par exemple un flag de confirmation côté CLI).
- Les autres outils modifient l'éditeur de façon réversible (Undo) sans conséquence externe.

Les identifiants et le mot de passe **TURN ne transitent jamais par WebMCP**, ni en lecture ni en écriture. Les préférences exposées sont limitées au pseudo, à la couleur, à l'URL du relais et à l'état propriétaire/standalone.

## Les 71 outils

### Lecture (readOnly)

| Outil | Rôle |
| --- | --- |
| `get_editor_state` | État complet : projet, objets, sélection, outil, snap, Play, onglets, tailles locales des zones (`panelSizes`) et docking des onglets par zone (`dockLayout`), jamais synchronisés, room, Undo |
| `list_objects` | Hiérarchie complète avec id, nom, type, parent, Transform |
| `get_object` | Détail d'un GameObject, comme l'Inspector |
| `validate_vrchat` | Validations VRChat et budgets (PC ou Quest) |
| `list_prefabs` | Prefabs personnels du projet courant |
| `list_sdk_prefabs` | Prefabs officiels du SDK VRChat Worlds (9 fichiers, recherche optionnelle) |
| `list_materials` | Matériaux utilisés (shader, plateforme Quest/PC) + catalogue complet des 31 shaders Unity/VRChat |
| `get_preferences` | Préférences non secrètes |
| `get_room_state` | Room, code, lien d'invitation, signalisation, joueurs, vocal |
| `get_room_link` | Lien d'invitation de la room active (`?room=CODE`, sans pseudo) |
| `get_console_logs` | Derniers messages de la Console |
| `list_scripts` | Scripts du projet, langage et attachements |
| `get_script` | Source complète d'un script |
| `compile_script` | Compile un script (ou tous) : C# généré ou erreurs |

### Objets

| Outil | Rôle |
| --- | --- |
| `create_object` | Créer Empty, primitives, lumières, caméra et les 42 objets VRChat prêts à poser (`kind` énumère tout le catalogue) |
| `delete_object` | Supprimer un objet et ses enfants — **consequential** |
| `duplicate_object` | Dupliquer un objet et son sous-arbre |
| `rename_object` | Renommer |
| `set_parent` | Déplacer dans la Hierarchy : reparenter, racine, réordonner (`index` parmi les frères) ou créer un groupe Empty (`createGroup`) — position monde conservée |
| `set_object_active` | Activer / désactiver |
| `set_tag_layer` | Tag et Layer |

### Transform et caméra

| Outil | Rôle |
| --- | --- |
| `set_transform` | Position / rotation / échelle absolues |
| `move_object` | Déplacement relatif (delta en mètres) |
| `rotate_object` | Rotation relative (delta en degrés) |
| `scale_object` | Échelle par facteur, uniforme ou par axe |
| `reset_transform` | Position 0,0,0, rotation 0, échelle 1 |
| `focus_object` | Cadrer la caméra sur un objet (touche F) |
| `frame_all` | Cadrer toute la map |
| `zoom_camera` | Zoomer sans molette, par facteur |

### Matériaux et composants

| Outil | Rôle |
| --- | --- |
| `set_material` | Shader Unity/VRChat (catalogue), couleur, opacité, roughness, metalness, émission, cutoff, tiling, code ShaderLab custom |
| `set_collider` | Box / Sphere / Capsule / aucun, Is Trigger |
| `set_rigidbody` | Activation, masse, gravité, kinematic |
| `set_light` | Couleur, intensité, portée, angle |
| `set_camera_fov` | Champ de vision d'une caméra |
| `set_vrc_component` | Activer/régler un des 42 composants du catalogue sur un objet (`component` + `settings` : poolSize, tags, texte, pull…) |

### Projet et scène

| Outil | Rôle |
| --- | --- |
| `new_project` | Nouveau projet dans le contexte courant, solo ou room (File > New Project…) — **consequential** |
| `new_scene` | Nouvelle scène — **consequential** |
| `rename_scene` | Renommer la scène / le projet |
| `save_project` | Sauvegarder le projet du contexte courant, solo ou room (Ctrl+S) — **consequential** |
| `export_scene_json` | Exporter le JSON de scène — **consequential** |
| `export_vrchat_zip` | Générer le zip Unity VRChat — **consequential** |
| `import_scene_json` | Importer une scène JSON — **consequential** |
| `import_unity_scene` | Importer une scène `.unity` YAML — **consequential** |
| `import_project_zip` | Ouvrir un projet VRChat/Unity en zip (base64, `scenePath` si plusieurs scènes) comme projet courant solo/room, round-trip exact de notre export — **consequential** |
| `set_blueprint_id` | Blueprint ID du monde |

### Édition et vue

| Outil | Rôle |
| --- | --- |
| `select_object` | Sélectionner (ou désélectionner) |
| `undo` / `redo` | Annuler / refaire |
| `set_play_state` | Play, Pause, reprise, Step, Stop |
| `set_tool` | Outil Main / Déplacer / Rotation / Échelle |
| `set_snap` | Snap to Grid et incrément |
| `set_editor_view` | Onglets, docking façon Unity (`dockTab` hierarchy/scene/game/inspector/ai/project/console/vrcsdk/room/scripts + `dockZone` left/center/right/bottom + `dockIndex` : déplace l'onglet comme le drag & drop, aucun onglet `ai` par défaut : il ne se déplace/s'active que s'il est déjà affiché, sinon sans effet), panneaux et leurs tailles locales (`hierarchyWidth`, `inspectorWidth`, `bottomHeight`, `projectTreeWidth`, `scriptListWidth`, `mobilePanelHeight`, `resetLayout` tailles + docking — navigateur uniquement, jamais synchronisées avec la room), agent IA (`aiEnabled` seul n'affiche aucun onglet ; `aiPanel=true`, agent activé, place l'onglet IA en zone de droite comme le toggle du menu IA, `aiPanel=false` le retire ; `resetLayout` le retire aussi ; état local), plateforme, dialogues (dont popup de démarrage et documentation), boussole d'orientation Unity (`sceneView` front/back/right/left/top/bottom = vue alignée, `projection` perspective/orthographic ; `get_editor_state` expose `sceneCamera`) |
| `clear_console` | Vider la Console |
| `set_preferences` | Pseudo, couleur, URL du relais |
| `enter_vr` | Entrer en VR immersive — **consequential** |

### Multi-joueurs

| Outil | Rôle |
| --- | --- |
| `create_room` | Créer une room protégée par code, avec son projet (`projectSource` copy/new) — **consequential** |
| `join_room` | Rejoindre une room par son code (charge son projet, solo mis de côté intact) — **consequential** |
| `leave_room` | Quitter la room (projet de la room sauvegardé, solo restauré) — **consequential** |
| `set_microphone` | Activer / couper le micro — **consequential** |

### Prefabs

| Outil | Rôle |
| --- | --- |
| `create_prefab` | Créer un prefab depuis un objet |
| `instantiate_prefab` | Instancier un prefab dans la scène |
| `delete_prefab` | Supprimer un prefab personnel — **consequential** |
| `instantiate_sdk_prefab` | Instancier un prefab officiel du SDK (VRCWorld, VRCMirror, vidéo AVPro/Unity, pedestal, chaise, portail, stylo, variable sync) |

### Scripts

| Outil | Rôle |
| --- | --- |
| `create_script` | Créer un script TypeScript ou Udon# direct |
| `update_script` | Remplacer la source, renommer |
| `delete_script` | Supprimer et détacher — **consequential** |
| `attach_script` | Attacher / détacher via l'Udon Behaviour |
| `set_interaction` | Régler l'interaction d'un objet (méthode clic/proximité/touche/regard, fonction du script, texte, distance, touche) |
| `interact_object` | Déclencher en Play la fonction d'interaction choisie pour un objet |
| `open_vscode` | Ouvrir le clone VS Code (Monaco) avec les scripts du projet, retour automatique des modifications — **consequential** (auto-hébergé uniquement, explication sinon) |
| `application_pwa` | État PWA (dont frame custom active/disponible), réafficher l'aide d'activation frame custom (chevron ▾), aperçu de la barre de titre custom, installer l'application, vérifier/appliquer une mise à jour — **consequential** (installation depuis la production uniquement, explication sinon ; voir [Installer l'application (PWA)](pwa-installation.md)) |

## Exemples d'enchaînements pour un agent

- **Construire une pièce** : `new_project` (modèle Map VRChat), puis `create_object` pour les murs, `set_transform` pour les placer, `set_material` pour les couleurs, `validate_vrchat` pour vérifier, `export_vrchat_zip` pour livrer.
- **Corriger une map** : `validate_vrchat` pour lister les problèmes, `list_objects` pour retrouver les objets fautifs, `set_collider` / `set_vrc_component` pour corriger, `validate_vrchat` à nouveau.
- **Session à plusieurs** : `create_room`, partager le lien d'invitation renvoyé (`?room=CODE`, aussi via `get_room_link`), `get_room_state` pour suivre les joueurs, `set_microphone` pour le vocal.
- **Script interactif** : `create_script` en TypeScript, `attach_script` sur un cube, `compile_script` pour récupérer le C# ou les erreurs ligne par ligne.

Sur **téléphone** (mode spectateur), les outils d'édition sont refusés avec un message explicite, comme l'interface tactile : seules les lectures et les actions non éditantes (caméra, Play, interaction, rejoindre/quitter une room, micro, lien d'invitation) restent autorisées. Exceptions assumées : tes identifiants TURN ne transitent jamais par WebMCP, et `get_room_link` renvoie le lien sans toucher à ton presse-papiers.

Les erreurs d'outils sont renvoyées en français, de façon exploitable par l'agent (objet introuvable, nom ambigu avec les id candidats, paramètre invalide avec les valeurs possibles…), jamais en exception brute illisible.

WebMCP pilote l'éditeur **ouvert**. Pour faire évoluer le projet lui-même avec Claude Code, Codex, OpenClaw ou un autre orchestrateur (skills, agents spécialistes, MCP local), voir [Agents et orchestrateurs](agents.md).
