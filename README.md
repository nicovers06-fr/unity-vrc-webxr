# unity-vrc-webxr — Éditeur de map Unity WebXR pour VRChat

<p align="center">
  <img src="https://unity-multi-vrc.nicovers06.fr/logo.png" alt="Logo de l'éditeur : cube low-poly surmonté d'un casque VR, trois avatars boule-à-2-yeux en orbite" width="220">
</p>

Un éditeur de map **type Unity**, dans le navigateur et en **WebXR**, pensé
d'abord pour créer des maps destinées à **VRChat**, et utilisable à plusieurs
en même temps : rooms protégées par code (**1 projet par room**, synchronisé
en quasi temps réel entre participants ; le projet solo n'est jamais
synchronisé ni écrasé), avatars
« boule avec 2 yeux » avec nametag, et canal vocal **P2P WebRTC** de client
en client.

Version de référence, celle supportée par VRChat via le Creator Companion
(pas Unity 6) :

- **Unity 2022.3.22f1**
- **VRChat SDK Worlds 3.10.7**

> Projet indépendant, sans affiliation avec Unity Technologies ni VRChat Inc.
> L'UX reprend les codes de l'éditeur Unity (disposition des panneaux, menus,
> raccourcis) pour que les créateurs de mondes VRChat s'y retrouvent.

## Documentation

- **Documentation utilisateur (publique, sur le web)** :
  <https://unity-multi-vrc.nicovers06.fr/docs> — démarrage, interface,
  projet, objets et composants VRChat, scripts TypeScript/Udon#,
  multi-joueurs et vocal, contrôles VR Quest, export vers Unity, les
  70 outils WebMCP, agent IA, raccourcis, auto-hébergement et
  dépannage. Elle est
  servie par le serveur auto-hébergé sur `/docs` (chaque page aussi en
  Markdown brut via `/docs/<page>.md`), accessible depuis l'éditeur par
  le menu **Help > Documentation** (nouvel onglet), et sa source
  versionnée vit dans [`docs/utilisateur/`](docs/utilisateur/).
- **Spécifications fonctionnelles (internes, repo uniquement)** :
  [`docs/specs/`](docs/specs/) — specs par domaine avec diagrammes
  Mermaid. **Inaccessibles depuis le web** : elles ne sont ni copiées
  dans le bundle de déploiement, ni servies par le serveur (404 sur
  `/specs`, `/docs/specs` et tout `.md` hors `/docs`), ni liées depuis
  l'éditeur ou la documentation publique.
- **ADR — décisions d'architecture (internes, repo uniquement)** :
  [`docs/adr/`](docs/adr/) — décisions numérotées (VRChat-first,
  SQLite/PostgreSQL et migrations parallèles, front+back un seul port,
  mesh WebRTC, déploiement SCP, WebMCP, TypeScript → Udon#…) avec
  diagrammes Mermaid. Même règle que les specs : **inaccessibles depuis
  le web**, jamais dans le bundle, 404 sur `/adr` et `/docs/adr`.

## Ce que fait l'éditeur

- **Disposition Unity** : menus File / Edit / Assets / GameObject / Component /
  Window / Multi / IA / Help, Hierarchy à gauche, Scene/Game au centre,
  Inspector à droite, Project/Console en bas, panneau VRChat SDK et
  Room & Vocal. Logo officiel à fond transparent (favicon, icônes,
  Open Graph/Twitter complets).
  **Zones redimensionnables façon Unity** (Hierarchy, Inspector, panneau du
  bas, arbre Project, liste Scripts) par drag
  souris/tactile du bord, double-clic pour réinitialiser une zone,
  Window > Réinitialiser la disposition (locale), ou clavier sur un bord
  focalisé (flèches, PageUp/PageDown, Origine). Tailles **strictement
  locales** à chaque navigateur (localStorage), bornées, retrouvées au
  rechargement, et **jamais synchronisées** avec les autres créateurs
  d'une room : elles ne font partie ni du projet, ni des ops P2P, ni du
  snapshot serveur de la room. **Onglets déplaçables de zone en zone**
  (docking façon Unity, drag & drop souris/tactile ou Alt+flèches au
  clavier), même règle strictement locale. **Panneaux gauche/droite/bas
  fermables en swipe** (desktop/tablette) par de petits boutons détachés
  (verticaux à gauche/droite, horizontal en bas), toujours visibles
  panneau fermé pour rouvrir à la taille précédente, état strictement
  local. Contenus d'onglets **responsive** : trop étroit pour l'horizontal,
  un contenu passe en mode vertical selon la largeur réelle de sa zone.
  **Sur téléphone** (< 768 px ou paysage tactile) : vue 3D plein écran
  seule, aucun panneau, **spectateur strict en édition** (édition des
  autres visible en direct, aucune modification envoyée), Play tactile,
  barre minimale Édition/Play + room + micro + Help vers `/docs` ;
  création de room refusée, jonction autorisée. **Tablette (≥ 768 px) =
  PC** : même interface, mêmes droits.
- **Agent IA intégré** (menu **IA** de la topbar, activable/désactivable,
  état local à chaque navigateur ; désactivé = aucun appel ; **aucun
  onglet IA par défaut** : l'activation seule n'affiche rien, le toggle
  « Afficher le panneau IA » le place alors en zone de droite) : priorité à
  l'API `LanguageModel` de Chrome (modèle local téléchargé au premier
  appel, progression affichée), sinon repli **Gemini** en streaming via
  la route serveur `POST /ai/chat` (démarrage direct sur
  `gemini-4-helium`, backup `gemini-3.5-flash-lite` ; si un modèle
  n'envoie aucun morceau de réponse streamée au bout de 10 secondes,
  sa connexion est coupée et le serveur passe au backup), clé lue côté
  serveur uniquement dans `GEMINI_API_KEY`. L'agent agit sur l'éditeur via les
  mêmes outils que WebMCP, confirmation pour les actions sensibles.
  Voir `docs/utilisateur/ia.md`.
- **1 projet par room, solo à part** : le projet solo n'est jamais
  synchronisé ; chaque room a son projet complet (scène, scripts, Blueprint
  ID, prefabs) sauvegardé côté serveur et synchronisé en quasi temps réel
  entre participants (ops incrémentales P2P throttlées à 50 ms + snapshot
  serveur). Créer une room : copie ponctuelle du solo ou nouveau projet, au
  choix. Entrer met le solo de côté intact, quitter le restaure. Contexte
  courant affiché en permanence (Projet · Solo / Room CODE).
- **Nouveau projet** : File > New Project… (nom + modèle « Map VRChat »
  minimale valide ou « Vide » caméra + lumière), avec confirmation explicite
  avant remplacement, **dans le contexte courant uniquement** : en room seul
  le projet de la room est remplacé (solo intact), en solo seul le solo.
  Sélection et historique undo/redo réinitialisés, Blueprint ID du contexte
  effacé, prefabs du projet conservés. Le nom du projet nomme la scène et
  l'export VRChat (`.unity`, zip).
- **Ouvrir un projet (.zip VRChat/Unity)** : File/Assets > Open Project…
  décompresse côté client (garde-fous taille/entrées/chemins), dialogue de
  résumé + confirmation avant remplacement du projet du contexte courant,
  choix de scène si plusieurs `.unity`. **Round-trip exact** de notre
  export (scène, scripts attachés, Blueprint ID, prefabs) ; import
  générique Unity/VRChat sinon (scène YAML Force Text, scripts `.cs`/`.ts`
  retrouvés attachés par GUID, matériaux, prefabs racine, Blueprint ID,
  assets binaires comptés et signalés non importés).
- **Édition de scène** : GameObjects (primitives, lumières, caméra) et
  **42 objets VRChat prêts à poser** en 7 groupes (menu GameObject > VRChat :
  Essentiels — spawn, miroir, vidéo, portail, piédestal, chaise ; Interaction
  — bouton Interact, porte, pickup, object pool spawner, plateforme mobile,
  launch pad ; Téléportation & zones — teleport pad/destination, respawn,
  audio, placement zone ; Écrans & panneaux — grand écran, panneau texte,
  billboard, cadre image, panneau URL ; Mobilier — canapé, lit, table,
  lumière décorative ; Architecture — mur, sol, plafond, escalier, rampe,
  barrière ; **UI Canvas World Space** — Canvas, panneau/menu, bouton,
  toggle, slider, input field, texte, image, scroll view, dropdown, créés
  sous un Canvas + VRC UI Shape comme Unity), Transform, matériaux
  (couleur, roughness, metalness), colliders, Rigidbody, tags et layers
  VRChat par défaut, prefabs, undo/redo, Play/Pause/Step.
- **Caméra créateur sans molette obligatoire** : Alt + glisser gauche pour
  orbiter, Alt + glisser droit / boutons +/− / touches +/− pour zoomer,
  outil Main (Q) + glisser pour le pan, clic droit maintenu + WASD/QE pour
  voler, F pour cadrer. Molette, pincement trackpad et clic milieu restent
  actifs pour ceux qui en ont.
- **Raccourcis Unity** : Q/W/E/R (outils), Ctrl+D (dupliquer), Ctrl+Z/Y,
  Ctrl+S, F (cadrer), Suppr…
- **42 composants sur tout objet** (menu Component / Add Component avec
  recherche, sections Inspector avec réglages) : **20 VRChat SDK Worlds**
  (Scene Descriptor, Object Sync, Pickup, Station, Mirror, Portal Marker,
  Video Player/ProTV, Avatar Pedestal, Audio / Spatial Audio, UI Shape,
  UdonBehaviour, Object Pool, Player Object, Enable Persistence, Url Input
  Field, Placement Zone, Billboard, Velocity Tracker, Camera Dolly),
  **6 Dynamics** (Phys Bone, Phys Bone Collider, Phys Bone Root, Contact
  Sender/Receiver, Constraint), **14 UI** (Canvas, Canvas Scaler, Graphic
  Raycaster, Button, Toggle, Slider, Input Field, Text, Image, Layout
  Group, Content Size Fitter, Scroll Rect, Dropdown, TextMesh Pro) et
  **2 Unity** allowlistés en world (Animator, Particle System). À l'export,
  chacun devient un placeholder documenté avec tous ses réglages en
  commentaires. **Écartés** car ce ne sont pas des composants à poser :
  `VRCImageDownloader`/`VRCStringDownloader`, `VRCGraphics`, `VRCJSON`
  (classes d'API Udon), VRC Animator Play Audio / Layer / Tracking /
  Locomotion Control (*state behaviours* d'avatar), Network ID (utilitaire
  SDK).
- **9 prefabs officiels du SDK VRChat Worlds** (VRCWorld, VRCMirror,
  lecteurs vidéo AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker,
  SimplePenSystem, Udon Variable Sync) dans Project > Packages > VRChat
  SDK - Worlds > Prefabs, avec recherche, instanciables d'un double-clic /
  bouton / glisser-déposer, distincts des prefabs personnels ; à l'export,
  placeholder documenté référençant le chemin d'origine du package
  `com.vrchat.worlds`, aucune copie du prefab.
- **Simulation Play + interaction paramétrable** : Play simule les scripts
  attachés (TS et Udon# direct, interpréteur honnête : Start/Update,
  Random/Color/material.color, SetActive, transform, Debug.Log…), vise un
  objet interactif pour voir son texte et clique (gâchette en VR) pour
  déclencher. Méthode (clic/proximité/touche clavier/regard), fonction
  appelée, texte, distance max et touche se règlent **par objet** dans
  l'Inspector (Udon Behaviour > Interaction), persistés, synchronisés en
  room, reportés au placeholder exporté. Stop restaure le snapshot.
- **Scripts TypeScript → Udon# et Udon# direct** : onglet Scripts du panneau
  du bas (coloration syntaxique TS/Udon#, complétion/hover/signature,
  numéros de ligne, erreurs en français avec ligne, aperçu du C# généré),
  ou **clone de VS Code** (Monaco, `/vscode` même origine en auto-hébergé,
  aller-retour automatique des scripts) avec **définitions de types Udon#
  pour TypeScript et pour le C# direct** (générées depuis `udon.d.ts`). Un script `.ts` est converti en UdonSharp `.cs` à
  l'export ; un script `.cs` Udon# direct est exporté tel quel. Les deux
  s'attachent à un objet via son Udon Behaviour et partent dans
  `Assets/Scripts/` du zip avec leur `.meta`. Voir la section dédiée.
- **Outils WebMCP** : tout ce qui se fait à la main est aussi exposé comme
  70 outils structurés qu'un agent compatible WebMCP peut découvrir et
  appeler (objets, Transform, composants, scripts, projet, Play, rooms,
  prefabs, export). Voir la section dédiée.
- **Validations VRChat SDK** en direct : erreurs et warnings (spawn manquant,
  Pickup sans Object Sync/Rigidbody, miroir hors layer `MirrorReflection`…)
  et budgets de performance PC/Quest.
- **Export prêt pour Unity** : le bouton Builder télécharge un zip contenant
  la scène `.unity` en YAML (Force Text), les `.meta`, les matériaux `.mat`,
  les scripts `Assets/Scripts/*.cs`, les prefabs du projet,
  `ProjectSettings/ProjectVersion.txt` (`m_EditorVersion: 2022.3.22f1`) +
  `ProjectSettings.asset`, un README d'import pas à pas pour un projet
  Worlds créé via le Creator Companion, et `<nom>.scene.json` +
  `VRChatEditorProject.json` pour rouvrir le zip ici même en round-trip
  exact. Réimport possible aussi depuis un `.unity` texte ou un JSON.
- **WebXR** : bouton « Entrer en VR » (session `immersive-vr`, `local-floor`)
  avec les **deux manettes Quest** : modèles en main (GAUCHE cyan / DROITE
  orange), rayons de pointage et point d'impact, **gâchette** pour
  sélectionner l'objet pointé (vide = désélectionner), **grip maintenu** pour
  saisir et déplacer l'objet avec la main, **stick gauche** pour se déplacer
  dans la map selon le regard, **stick droit** ←/→ pour la rotation crantée
  de 30° (snap turn) et ↑/↓ pour monter/descendre, **A/X** pour dupliquer la
  sélection ou créer un cube devant soi, **B/Y** pour supprimer la sélection,
  **clic stick gauche** pour undo, **clic stick droit** pour afficher/masquer
  l'aide. L'aide s'affiche dans le casque au démarrage de la session (et dans
  Help bureau + Console). Sélection, saisie, création et suppression sont
  synchronisées avec l'Inspector, l'undo et le multi ; la présence envoyée aux
  autres joueurs suit la tête réelle dans la map. Attention : dans une iframe
  sans permission `xr`, le navigateur refuse l'entrée VR ; l'éditeur affiche
  alors le message en français **et** l'erreur brute, et il faut ouvrir la
  page en pleine page dans le navigateur du casque.

## Scripts : TypeScript → Udon# et Udon# direct

L'onglet **Scripts** (panneau du bas) gère les scripts du projet courant :
sauvegardés avec le projet solo en solo (jamais synchronisés), synchronisés
en quasi temps réel avec le projet de la room en multi. Deux langages,
même gestion (créer, renommer, supprimer, attacher/détacher à un objet via
son Udon Behaviour, template de départ pour chaque langage) :

- **TypeScript (`.ts`)** : converti en UdonSharp (`.cs`) à la compilation,
  c'est-à-dire à l'export VRChat. Le `.cs` généré part dans
  `Assets/Scripts/` du zip avec son `.meta`, les `using UdonSharp /
  UnityEngine / VRC.SDKBase / VRC.Udon`, une classe héritant de
  `UdonSharpBehaviour`, et le composant exporté dans la scène référence ce
  programme au lieu du placeholder générique.
- **Udon# direct (`.cs`)** : écrit tel quel, exporté **sans conversion**
  dans `Assets/Scripts/` avec son `.meta`, attachable de la même façon.
  Validation de base avant export (classe héritant de
  `UdonSharpBehaviour`, `using` attendus, accolades équilibrées) avec
  avertissements en français — le navigateur ne compile pas le C#.

Quand choisir : TypeScript pour écrire vite avec des types explicites ;
Udon# direct pour tout ce que le sous-ensemble converti ne couvre pas (API
SDK avancées, attributs fins…).

Sous-ensemble TypeScript converti, honnêtement : une classe exportée
(`export class Nom extends UdonSharpBehaviour`), champs publics typés
(`number`/`int`/`float`, `string`, `boolean`, `Vector3`, `GameObject`,
`Transform`, `AudioSource`, `Color`… et tableaux `T[]`), méthodes
`Start`/`Update`/`Interact` (et événements Udon connus en `override`) et
méthodes propres typées, `if`/`else`, `for`/`for…of`/`while`, opérateurs
(`===` → `==`), template literals, `console.log` → `Debug.Log`,
`Math.` → `Mathf.`, appels Unity/VRChat courants (`Debug.Log`,
`transform.position`, `gameObject.SetActive`, `Networking.LocalPlayer`…),
`// @UdonSynced` avant un champ pour l'attribut de synchronisation. Toute
construction hors sous-ensemble (imports, `async`/`await`, fonctions
fléchées, `map`/`filter`, génériques…) produit une **erreur en français
avec numéro de ligne**, affichée dans l'onglet Scripts et les validations
VRChat (bloquante pour le Build) : jamais de C# silencieusement faux. Un
script en erreur n'est pas exporté en `.cs` ; sa source et un rapport
`ERREURS.txt` partent à la place.

Dans les deux langages, la **compilation Udon finale reste validée dans
Unity avec le SDK Worlds** : l'éditeur convertit/valide la structure, le
SDK génère le programme Udon depuis le `.cs`.

Aide à l'écriture, dans l'onglet Scripts comme dans le clone VS Code
(`/vscode`, Monaco, auto-hébergé uniquement, aller-retour automatique des
modifications par session localStorage, aucun script ni code de room dans
l'URL) : **coloration syntaxique** TypeScript et Udon#, **complétion,
hover et aide de signature**, et **définitions de types Udon#** pour les
deux langages — `vscode/udon.d.ts` (TypeScript, servi sur
`/vscode/udon.d.ts`) et `vscode/UdonSharp.cs` (stubs C# générés depuis la
même source par `scripts/generate-udon-types.mjs`, servis sur
`/vscode/UdonSharp.cs`, jamais à ajouter à un projet Unity). F12 /
Ctrl+clic atteint la définition ; le contrôle des noms inconnus du
catalogue C# reste conservateur (avertissements non bloquants, pas de
compilateur C# dans le navigateur).

## Outils WebMCP : tout faire par un agent

L'éditeur enregistre **70 outils WebMCP** (API expérimentale
`document.modelContext`, repli `navigator.modelContext`) couvrant tout ce
qui se fait à la main. Chaque outil appelle les **mêmes fonctions que
l'UI** : undo/redo, diffusion multi-joueurs, sauvegarde workspace et
validations VRChat s'appliquent à l'identique. Sans l'API (navigateur
normal), rien n'est enregistré, un log Console discret l'indique, et
l'éditeur fonctionne exactement comme avant. La liste et l'état
d'enregistrement sont visibles dans **Help > Outils WebMCP**.

Annotations honnêtes : `readOnly` (14 outils) pour les lectures,
`consequential` (17 outils) pour les actions destructrices ou externes
(suppression, nouveau projet, room, micro, export, import, VR, ouverture
du clone VS Code) — un agent ne doit les appeler qu'avec l'accord de
l'utilisateur. Les identifiants et le mot de passe TURN ne transitent
**jamais** par WebMCP (ni lecture ni écriture) : ils se règlent dans
Edit > Preferences. Les objets se référencent par id ou nom exact
(`list_objects`), les erreurs reviennent en français exploitable.

### Lecture (readOnly)

- `get_editor_state` (`readOnly`) — État complet de l'éditeur : projet/scène et contexte (solo ou room, solo mis de côté), nombre d'objets, sélection, outil actif, snap, Play/Pause, onglets, panneaux et leurs tailles locales (`panelSizes`, scope `local-browser`, jamais synchronisées), plateforme VRChat, Blueprint ID du projet courant, propriétaire/invité, historique undo/redo, prefabs du projet courant et room (code, joueurs, micro).
- `list_objects` (`readOnly`) — Hiérarchie complète de la scène : chaque GameObject avec id, nom, type, parent, actif, position/rotation/échelle. Les id servent de référence aux autres outils.
- `get_object` (`readOnly`) — Détail complet d'un GameObject (comme l'Inspector) : Transform, matériau, collider, rigidbody, lumière/caméra et tous les composants VRChat avec leurs réglages.
- `validate_vrchat` (`readOnly`) — Validations VRChat de la map (spawn, Scene Descriptor, colliders, pickups, miroirs, budgets) et budgets performance estimés avec rang PC/Quest, comme l'onglet VRChat SDK.
- `list_prefabs` (`readOnly`) — Liste des prefabs personnels (Assets/Prefabs) avec le type et le nom de l'objet source.
- `list_sdk_prefabs` (`readOnly`) — Les 9 prefabs officiels du SDK VRChat Worlds (recherche optionnelle), distincts des prefabs personnels.
- `list_materials` (`readOnly`) — Matériaux utilisés dans la scène (Assets/Materials) : nom du .mat, couleur, roughness, metalness et objets qui l'utilisent.
- `get_preferences` (`readOnly`) — Préférences non secrètes : pseudo (local à ce navigateur), couleur d'avatar, URL du relais WebSocket, mode auto-hébergé, propriétaire/invité, plateforme, Blueprint ID, et si un serveur TURN est configuré (jamais ses identifiants ni son mot de passe).
- `get_room_state` (`readOnly`) — État multi-joueurs : room rejointe ou non, code, lien d'invitation, signalisation, joueurs présents (couleur, micro, vocal P2P connecté), micro local.
- `get_room_link` (`readOnly`) — Lien d'invitation de la room active (`?room=CODE`, jamais de pseudo), sans toucher au presse-papiers ; erreur explicite hors room.
- `get_console_logs` (`readOnly`) — Derniers messages de la Console de l'éditeur (log/warning/error), comme l'onglet Console.
- `list_scripts` (`readOnly`) — Liste les scripts du projet (onglet Scripts) : nom, langage (typescript converti en Udon# à l'export, ou udonsharp direct exporté tel quel), objets attachés, et état de compilation de chacun.
- `get_script` (`readOnly`) — Source complète d'un script du projet (par nom ou id), avec son langage et les objets auxquels il est attaché.
- `compile_script` (`readOnly`) — Compile un script (ou tous sans paramètre) : TypeScript converti en C# UdonSharp, Udon# direct validé structurellement (classe : UdonSharpBehaviour, using, accolades — pas de compilation C# dans le navigateur). Renvoie le C# qui partira dans le zip et/ou les erreurs françaises avec numéros de ligne. La compilation Udon finale reste validée dans Unity + SDK.

### Objets

- `create_object` — Crée un GameObject comme le menu GameObject : Empty, primitives 3D (cube, sphere, capsule, cylinder, plane, quad), lumières (dirLight, pointLight, spotLight), camera, et les **42 objets VRChat prêts à poser** (`kind` énumère tout le catalogue : spawn, mirror, video, portal, pedestal, chair, interactButton, door, pickupProp, objectPoolSpawner, movingPlatform, launchPad, teleportPad, teleportDestination, respawnZone, audioZone, placementZoneBox, bigVideoScreen, textPanel, billboardSign, imageFrame, urlInputPanel, sofa, bed, table, decorativeLight, wall, floor, ceiling, stairs, ramp, barrier, uiCanvas, uiPanel, uiButton, uiToggle, uiSlider, uiInputField, uiText, uiImage, uiScrollView, uiDropdown ; les éléments UI naissent sous un Canvas World Space + VRC UI Shape). L'objet créé devient la sélection.
- `delete_object` (`consequential`) — Supprime un GameObject et tous ses enfants (comme Suppr dans la Hierarchy). Annulable par undo.
- `duplicate_object` — Duplique un GameObject et son sous-arbre (comme Ctrl+D), décalé de +0,6 m en X sauf si une position est fournie. La copie devient la sélection.
- `rename_object` — Renomme un GameObject (comme F2 dans la Hierarchy ou le champ nom de l'Inspector).
- `set_parent` — Reparente un GameObject (comme Set Parent / le champ Parent de l'Inspector). parent=null pour le remettre à la racine. Refuse un parent qui est l'objet lui-même ou un de ses descendants.
- `set_object_active` — Active ou désactive un GameObject (case de l'Inspector / œil de la Hierarchy). Un objet inactif n'est ni rendu, ni compté dans les budgets VRChat.
- `set_tag_layer` — Règle le Tag et/ou le Layer d'un GameObject (menus de l'Inspector, tags et layers Unity/VRChat réels de l'éditeur).

### Transform et caméra

- `set_transform` — Règle le Transform absolu d'un objet (champs Position/Rotation/Scale de l'Inspector) : position en mètres, rotation en degrés, échelle. Chaque champ est optionnel.
- `move_object` — Déplace un objet relativement à sa position actuelle (delta en mètres), comme un glisser avec l'outil Move.
- `rotate_object` — Tourne un objet relativement à sa rotation actuelle (delta en degrés, ordre XYZ comme l'Inspector).
- `scale_object` — Multiplie l'échelle d'un objet par un facteur (nombre unique = uniforme, ou [fx, fy, fz] par axe), comme l'outil Scale.
- `reset_transform` — Réinitialise le Transform d'un objet (menu ⋮ > Reset de l'Inspector) : position 0,0,0, rotation 0, échelle 1.
- `focus_object` — Cadre la caméra de la vue Scene sur un objet (touche F avec une sélection).
- `frame_all` — Cadre la caméra de la vue Scene sur toute la map (touche F sans sélection).
- `zoom_camera` — Zoome la vue Scene sans molette (boutons +/−) : factor < 1 zoome avant (0.92 = un cran +), factor > 1 zoome arrière (1.09 = un cran −).

### Matériaux et composants

- `set_material` — Règle le matériau d'un objet mesh (Mesh Renderer de l'Inspector) : couleur #rrggbb, roughness et metalness entre 0 et 1. Le nom du .mat exporté en découle.
- `set_collider` — Règle le Collider d'un objet mesh (Component > Physics / Inspector) : box, sphere, capsule ou none (retrait), et Is Trigger.
- `set_rigidbody` — Règle le Rigidbody d'un objet (Component > Physics / Inspector) : activation, masse (kg), gravité, kinematic. La physique simplifiée du Play l'utilise.
- `set_light` — Règle une lumière (Inspector Light) : couleur #rrggbb, intensité, portée (Point/Spot), angle du cône (Spot).
- `set_camera_fov` — Règle le champ de vision (Field of View, degrés) d'un objet Camera.
- `set_vrc_component` — Active/désactive un des **42 composants du catalogue** sur un objet (menu Component / Add Component) et règle ses champs d'Inspector via `settings` validés : SDK Worlds (sceneDescriptor capacity/respawnHeight, objectSync, pickup proximity/orientation, station, mirror — bascule aussi le layer MirrorReflection, videoPlayer, portalMarker, audioSource, spatialAudio, avatarPedestal, uiShape, udonBehaviour, objectPool poolSize, playerObject, enablePersistence, urlInputField, placementZone, billboard, velocityTracker, cameraDolly), Dynamics (physBone pull/spring…, physBoneCollider, physBoneRoot, contactSender/Receiver tags, constraint), UI (canvas, canvasScaler, graphicRaycaster, uiButton, uiToggle, uiSlider, uiInputField, uiText, uiImage, layoutGroup, contentSizeFitter, scrollRect, uiDropdown, textMeshPro) et Unity (animator, particleSystem).

### Projet et scène

- `new_project` (`consequential`) — Crée un nouveau projet (File > New Project…) dans le contexte courant : en room seul le projet de la room est remplacé (solo intact), en solo seul le solo. Réinitialise sélection, historique undo/redo et Blueprint ID, conserve les prefabs du projet. DESTRUCTIF pour le projet du contexte courant.
- `new_scene` (`consequential`) — Nouvelle scène (File > New Scene) dans le projet courant : remplace les objets (annulable par undo), sans toucher au Blueprint ID ni aux prefabs.
- `rename_scene` — Renomme la scène/le projet courant (le nom sert à l'export VRChat : .unity et zip).
- `save_project` (`consequential`) — Sauvegarde le projet du contexte courant, comme Ctrl+S : projet de la room côté serveur en room (tout joueur), projet solo dans l'espace en solo (propriétaire uniquement).
- `export_scene_json` (`consequential`) — Exporte la scène en JSON réimportable (File > Save As…) : le JSON complet est renvoyé dans sceneJson ; download=true déclenche aussi le téléchargement du fichier .scene.json comme le menu.
- `export_vrchat_zip` (`consequential`) — Builder pour VRChat : génère le zip Unity (.unity YAML Force Text, .meta, matériaux, ProjectSettings/ProjectVersion.txt, README d'import) comme le bouton. download=true (défaut) déclenche le téléchargement ; includeBase64=true renvoie aussi le zip encodé en base64 (raisonnable pour une map de primitives). Le Build & Publish final se fait dans Unity + SDK Worlds.
- `import_scene_json` (`consequential`) — Importe une scène JSON de l'éditeur passée en paramètre (remplace la scène courante, annulable par undo), comme File > Open Scene… avec un .json.
- `import_unity_scene` (`consequential`) — Importe une scène .unity YAML (Force Text) passée en paramètre, comme File > Open Scene… avec un .unity. Un .unity binaire est refusé avec explication. Remplace la scène courante (annulable par undo).
- `import_project_zip` (`consequential`) — Ouvre un projet VRChat/Unity en zip (base64, `scenePath` optionnel si plusieurs scènes) comme projet du contexte courant, round-trip exact de notre export, comme File > Open Project… Renvoie résumé et avertissements.
- `set_blueprint_id` — Règle le Blueprint ID VRChat du projet du contexte courant (wrld_…, champ Content Manager de l'onglet VRChat SDK), persisté avec ce projet (solo ou room). Chaîne vide pour l'effacer.

### Édition et vue

- `select_object` — Sélectionne un GameObject dans la Hierarchy/Scene/Inspector, ou désélectionne avec object=null.
- `undo` — Annule la dernière modification (Ctrl+Z), y compris celles faites à la main, en VR ou par un autre outil WebMCP.
- `redo` — Refait la dernière modification annulée (Ctrl+Y).
- `set_play_state` — Play / Pause / reprise / Step / Stop comme les boutons centrés d'Unity. Play incarne l'avatar au Spawn (physique simplifiée) ; Stop restaure la scène d'avant Play. step avance une frame de physique en Play/Pause.
- `set_tool` — Outil d'édition actif de la barre d'outils : hand (Main, Q), translate (Déplacer, W), rotate (Rotation, E), scale (Échelle, R).
- `set_snap` — Snap to Grid de la barre d'outils : activation et incrément de grille en mètres (0.1, 0.25, 0.5 ou 1, comme le menu déroulant).
- `set_editor_view` — Disposition de l'éditeur comme le menu Window et les onglets : vue centrale Scene/Game, onglet du bas (Project, Console, VRChat SDK, Room, Scripts), panneaux Hierarchy/Inspector/bas affichés ou masqués (swipe), docking des onglets (`dockTab`/`dockZone`/`dockIndex`), agent IA (`aiEnabled`/`aiPanel`, état local), tailles locales des zones (`hierarchyWidth`/`inspectorWidth`/`bottomHeight`/`projectTreeWidth`/`scriptListWidth` en px, `resetLayout` ; bornées, persistées dans ce navigateur uniquement, jamais synchronisées avec la room), plateforme VRChat PC/Quest, dossier Project, recherche Hierarchy, et ouverture d'un dialogue (Aide, Preferences, aide VR, New Project, documentation, popup de démarrage hors room).
- `clear_console` — Vide la Console de l'éditeur (bouton Clear de l'onglet Console).
- `set_preferences` — Règle les préférences non secrètes : pseudo (localStorage de ce navigateur uniquement, jamais côté serveur), couleur d'avatar #rrggbb, URL du relais WebSocket public (wss://…, chaîne vide = signalisation intégrée ou /relay auto-hébergé). Persistées dans l'espace si propriétaire, appliquées à la prochaine connexion room. Les identifiants TURN ne transitent jamais par WebMCP : ils se règlent dans Edit > Preferences.
- `enter_vr` (`consequential`) — Entre en VR immersive WebXR (bouton « Entrer en VR »), rig au Spawn, manettes Quest actives. Exige un casque/navigateur WebXR et souvent un geste utilisateur : en fenêtre intégrée sans permission, l'aide VR s'ouvre comme au clic.

### Multi-joueurs

- `create_room` (`consequential`) — Crée une room protégée par un code généré (MAP-XXXX-XXXX) avec SON projet (`projectSource` copy = copie ponctuelle du solo, new = nouveau projet `projectName`/`template`), comme le bouton « Créer une room ». Le solo reste intact, restauré à la sortie. Renvoie le code et le lien d'invitation `?room=CODE` à partager (max 8 joueurs, mesh P2P, vocal).
- `join_room` (`consequential`) — Rejoint une room existante par son code (MAP-XXXX-XXXX) : charge le projet propre à cette room, solo mis de côté intact, comme le bouton « Rejoindre ». Renvoie aussi le lien d'invitation.
- `leave_room` (`consequential`) — Quitte la room (bouton « Quitter la room ») : projet de la room sauvegardé côté serveur, projet solo restauré tel quel.
- `set_microphone` (`consequential`) — Active ou coupe le micro du canal vocal P2P de la room (bouton micro), avec la permission navigateur habituelle.

### Prefabs

- `create_prefab` — Crée un prefab personnel depuis un objet (Assets > Create Prefab from Selected), sauvegardé dans l'espace si propriétaire. Un prefab du même nom est remplacé.
- `instantiate_prefab` — Instancie un prefab personnel dans la scène (double-clic dans Project > Prefabs), éventuellement sous un parent et à une position. L'instance devient la sélection.
- `delete_prefab` (`consequential`) — Supprime un prefab personnel (Assets/Prefabs), persisté dans l'espace si propriétaire. Les instances déjà dans la scène ne sont pas touchées.
- `instantiate_sdk_prefab` — Instancie un des 9 prefabs officiels du SDK Worlds (énumération = ids du catalogue, parent/position optionnels, racine forcée pour VRCWorld/VRCPortalMarker).

### Scripts

- `create_script` — Crée un script dans le projet (onglet Scripts) : language=typescript pour un .ts converti en Udon# à l'export, language=udonsharp pour un .cs Udon# direct exporté tel quel. Sans source, le template de départ du langage est utilisé (classe renommée).
- `update_script` — Remplace la source d'un script (et/ou le renomme, classe renommée dans la source), comme l'éditeur de l'onglet Scripts. Renvoie l'état de compilation après modification.
- `delete_script` (`consequential`) — Supprime un script du projet et le détache des objets qui l'utilisaient (annulable par undo).
- `attach_script` — Attache un script à un GameObject via son Udon Behaviour (active le composant), ou détache avec script=null. À l'export, le composant référence le .cs généré/tel quel dans Assets/Scripts/.
- `set_interaction` — Règle l'interaction Play d'un objet : méthode (clic/proximité/touche/regard), fonction du script appelée, texte, distance max, touche — par objet, persisté, synchronisé en room, reporté au placeholder exporté.
- `interact_object` — Déclenche en Play la fonction d'interaction choisie pour un objet.
- `open_vscode` (`consequential`) — Ouvre le clone VS Code (`/vscode`, Monaco) avec les scripts du projet courant, aller-retour automatique des modifications ; auto-hébergé uniquement, explication sinon.

## Multi-joueurs

- Le joueur choisit un **pseudo** avant de rejoindre. Il est mémorisé
  uniquement dans le **localStorage de son navigateur** (auto-saisie à la
  prochaine connexion), envoyé au serveur uniquement pour reconnaître le
  créateur synchronisé pendant la session, jamais persisté comme
  préférence partagée et **jamais rediffusé** : aucun client ne reçoit le
  pseudo de qui que ce soit, les autres créateurs s'affichent en
  « Créateur » avec leur couleur (avatar boule avec 2 yeux).
- **Rooms protégées par code** (`MAP-XXXX-XXXX`) : le code n'est jamais
  stocké en clair côté serveur (hash SHA-256) et transite, pour la
  signalisation, dans le corps des requêtes, jamais dans une URL de
  signalisation. **Partage par lien** (menu **Multi > Copier le lien de
  la room**) : le lien d'invitation `?room=MAP-XXXX-XXXX` ne contient que
  le code, jamais de pseudo ; l'ouverture pré-remplit le code et le
  pseudo local de l'invité s'il existe, la jonction se fait au clic
  **Rejoindre**, jamais automatiquement.
- **8 joueurs max** par room : c'est un mesh P2P complet, chaque client est
  connecté à chaque autre (au-delà, il faudrait une SFU).
- **1 projet par room** : chaque room stocke son projet complet (scène,
  scripts, Blueprint ID, prefabs) côté serveur ; le projet solo n'est
  jamais synchronisé ni écrasé (mis de côté à l'entrée, restauré à la
  sortie). Deux rooms = deux projets indépendants.
- Présence, positions et **ops incrémentales du projet remote** (objets
  modifiés seulement, throttle 50 ms) passent par des DataChannels WebRTC ;
  le **vocal** passe en piste audio WebRTC, directement de client en
  client. Le serveur ne transporte ni l'audio ni les éditions en régime
  établi : signalisation (offer / answer / ICE) et snapshot du projet de la
  room pour les arrivants tardifs, la persistance et la resynchronisation.
- STUN public par défaut ; un serveur **TURN** optionnel peut être configuré
  dans les préférences (utile derrière des NAT stricts). Sans TURN, certains
  réseaux empêcheront la connexion P2P directe.

## Architecture

```text
client/                  Frontend React + Three.js (éditeur, WebXR)
  src/App.tsx            UI complète (menus, panneaux, Inspector, SDK, rooms)
  src/Editor3D.ts        Rendu 3D, gizmos, caméra, avatars, session WebXR
  src/model.ts           Modèle de scène, export/import .unity YAML, validations
  src/udon.ts            Scripts TypeScript -> UdonSharp + validation Udon# direct
  src/webmcp.ts          Enregistrement des 70 outils WebMCP (annotations honnêtes)
  src/network.ts         Mesh WebRTC P2P (DataChannel + vocal), signalisation
  src/projectSync.ts     Ops incrémentales du projet remote (diff/apply)
  src/layout.ts          Tailles, docking des onglets et panneaux swipe
                         (localStorage, bornés, jamais synchronisés)
  src/AiPanel.tsx        Panneau de l'agent IA (bloc Réflexion dépliable)
  src/aiAgent.ts         Agent IA : LanguageModel Chrome, repli Gemini
  src/ScriptEditor.tsx   Éditeur de scripts (coloration, complétion)
  src/highlight.ts       Tokenizer syntaxique TypeScript / Udon#
  src/udonAssist.ts      Complétion/hover/signature scripts (TS + C#)
  src/udonCatalog.generated.ts  Catalogue Udon# généré (définitions C#)
  src/playSim.ts         Simulation Play des scripts + interaction
  src/projectZip.ts      Ouverture de projet .zip (round-trip exact)
  src/phoneMode.ts       Mode téléphone spectateur / tablette = PC
  src/pseudoStorage.ts   Pseudo localStorage uniquement (auto-saisie)
  src/roomLink.ts        Lien d'invitation ?room=CODE (sans pseudo)
  src/vscodeSync.ts      Aller-retour des scripts avec le clone VS Code
  src/LayoutSeparator.tsx Séparateurs redimensionnables (drag souris/
                         tactile, clavier, double-clic = reset)
  test-*.ts              Tests bun : sync/isolation solo, disposition
                         locale, catalogue 42/42 + prefabs SDK, zip
                         round-trip, simulation Play, définitions
                         TS/C#, clone VS Code, téléphone, lien room,
                         pseudo local, agent IA, coloration…
  src/api.ts             Client RPC typé vers les actions serveur
server/
  standalone.mjs         Serveur auto-hébergé : FRONT + BACK, une commande
                         Node, un seul port (front statique, POST /actions,
                         relais WebSocket /relay, documentation utilisateur
                         /docs, clone VS Code /vscode, proxy IA /ai/chat,
                         /health) + PostgreSQL
  docs.mjs               Rendu HTML de la documentation utilisateur
                         publique (docs/utilisateur/*.md, liste blanche)
  ai-proxy.mjs           Proxy Gemini streaming (Interactions API,
                         clé GEMINI_API_KEY côté serveur uniquement)
  test-standalone.mjs    Test du serveur unique (dégradé sans base, bout
                         en bout complet avec TEST_DATABASE_URL)
  migrate.mjs            Migration PostgreSQL dédiée (même code qu'au
                         démarrage du standalone, lançable seule / en CI)
  src/actions.ts         Actions serveur : rooms (1 projet par room),
                         signalisation intégrée, projet solo et
                         préférences du propriétaire
  src/schema.ts          Schéma Drizzle (SQLite) : rooms, peers, signals,
                         workspace_state
  postgres/migrations/   Migrations PostgreSQL du standalone, miroir
                         numéroté des migrations SQLite de drizzle/
  websocket-relay/       Relais WebSocket de signalisation (logique partagée
                         relay.mjs ; lanceur autonome server.mjs, Node >= 18,
                         zéro dépendance)
drizzle/                 Migrations SQLite de la base intégrée de l'espace
docs/
  utilisateur/           Documentation utilisateur publique, servie sur
                         /docs (Help > Documentation) et copiée dans le
                         bundle de déploiement
  specs/                 Spécifications fonctionnelles (Mermaid) —
                         INTERNES : repo uniquement, jamais déployées
                         ni servies sur le web
  adr/                   ADR, décisions d'architecture (Mermaid) —
                         INTERNES : repo uniquement, jamais déployés
                         ni servis sur le web
vscode/                  Clone de VS Code (Monaco) servi sur /vscode :
                         index.html, udon.d.ts (définitions TypeScript),
                         UdonSharp.cs (stubs C# générés)
client/public-assets/    Logo transparent, favicons, icônes et Open Graph
                         en base64 texte (*.png.b64, décodés au build)
scripts/bundle.mjs       Assemble le bundle déployable autonome (bundle/ ;
                         doc utilisateur, clone VS Code et proxy IA
                         inclus, specs/ADR exclus et vérifiés absents,
                         sinon échec d'assemblage)
scripts/generate-udon-types.mjs  Génère les définitions C# depuis
                         vscode/udon.d.ts (source unique)
.github/workflows/       CI/CD : tests PostgreSQL réel, puis build, bundle,
                         migration, déploiement alwaysdata via SCP et
                         redémarrage du site via l'API REST alwaysdata
docker-compose.yml       PostgreSQL local optionnel (volume persistant)
space.json               Métadonnées de l'espace Muse d'origine
```

Deux modes de signalisation, au choix dans les préférences :

1. **Intégrée (défaut dans l'espace)** : boîte aux lettres via les actions
   serveur (`createRoom`, `joinRoom`, `heartbeat`, `postSignal`,
   `pollSignals`, `saveScene`, `getScene`, `leaveRoom`). Le multi
   fonctionne dès l'ouverture, sans rien héberger.
2. **Relais WebSocket** : si une URL `wss://…` est configurée, la
   signalisation passe par ce relais. En auto-hébergé, aucune URL à
   configurer : l'éditeur utilise automatiquement le relais `/relay` du
   même serveur, sur le même port.

Le projet solo (scène, prefabs, Blueprint ID) et les préférences (
couleur, URL du relais, TURN) sont réservés au propriétaire : dans
l'espace Muse, ils vivent dans sa base SQLite intégrée ; en auto-hébergé,
dans la table `workspace_state` de PostgreSQL, accessible uniquement en
loopback direct (voir plus bas). Un invité part de la scène par défaut et
conserve son travail via export ou room par code.

## Auto-hébergement : front + back, une commande Node, un seul port

Oui : le **front** (l'éditeur) et le **back** complet (API des rooms,
signalisation, relais WebSocket) se lancent avec **une seule commande
Node, sur un seul port** :

```bash
node server/standalone.mjs
# équivalent : npm start   /   bun run start
```

Sur ce même port (`PORT`, défaut `18765` ; `HOST`, défaut `127.0.0.1`) :

| Route | Rôle |
|---|---|
| `GET /` | le front : l'éditeur buildé (`client/dist`), en statique (logo transparent, favicons, Open Graph : `/logo.png`, `/og-image.png`…) |
| `GET /docs` | la documentation utilisateur publique (chaque page aussi en Markdown brut `/docs/<page>.md`) |
| `GET /vscode/` | le clone de VS Code (Monaco) et ses définitions Udon# (`/vscode/udon.d.ts`, `/vscode/UdonSharp.cs`) |
| `POST /actions` | le back : API des actions serveur, compatible avec le client existant (`{action, args}` → `{data}`) — rooms, signalisation intégrée, snapshot du projet de la room, projet solo + préférences du propriétaire local |
| `POST /ai/chat` | le proxy Gemini streaming de l'agent IA (`GET /ai/status` pour son état ; clé `GEMINI_API_KEY` côté serveur, optionnelle) |
| `WS /relay` | le relais WebSocket de signalisation WebRTC (même logique partagée que `server/websocket-relay/relay.mjs`, pas une copie divergente) |
| `GET /health` | santé : front buildé ou non, état de la base, documentation, clone VS Code, IA, relais |

URL locale par défaut : <http://127.0.0.1:18765/>.

### Prérequis, une seule fois (ensuite la commande unique suffit)

Noir sur blanc : la commande unique suppose les dépendances installées et
le front buildé **une première fois**. À la racine du repo :

```bash
bun install            # ou : npm install   (installe aussi le pilote pg)
bun run build:client   # build du front dans client/dist
cp .env.example .env   # puis renseigne DATABASE_URL (voir ci-dessous)
node server/standalone.mjs
```

Si `client/dist` est absent au démarrage, le serveur tente le build
automatiquement quand `bun` et `node_modules` sont présents ; sinon il
sert à `/` une page d'instructions claire pendant que le back (actions,
relais, `/health`) fonctionne déjà. Après ce premier build, chaque
démarrage est bien la seule commande `node server/standalone.mjs`.

### Base de données : PostgreSQL en auto-hébergé, SQLite dans l'espace

- **Espace Muse hébergé : SQLite intégré** (Drizzle, `server/src/schema.ts`,
  migrations `drizzle/*.sql`). Un stockage externe y bloquerait la
  publication du lien public, donc l'espace ne parle à aucun PostgreSQL.
- **Serveur auto-hébergé : PostgreSQL**, via `DATABASE_URL` (obligatoire
  pour le back rooms/workspace, documentée dans
  [`.env.example`](.env.example) — jamais de vrai secret commité).
  Format type :
  `postgres://utilisateur:motdepasse@localhost:5432/unity_vrc_webxr`
  (utilisateur, mot de passe, hôte, port 5432, nom de la base ; caractères
  spéciaux du mot de passe encodés en `%XX`, base distante TLS :
  `?sslmode=require` — détails et exemples dans `.env.example`).
  Pilote `pg`, déclaré dans `package.json`. L'espace Muse hébergé, lui,
  n'utilise pas ce `.env`.

Même modèle de données des deux côtés : `rooms`, `peers`, `signals`,
`workspace_state`. Et donc **deux systèmes de migrations parallèles**,
même numérotation, même intention :

- `drizzle/0001…0005_*.sql` — SQLite, espace Muse (mécanisme de la
  plateforme, inchangé) ;
- `server/postgres/migrations/0001…0005_*.sql` — PostgreSQL, appliquées
  automatiquement au démarrage du standalone, chacune dans sa
  transaction, suivies dans la table `_migrations`.

Règle de maintenance schéma, équivalent de la règle espace + repo :
**tout changement de schéma = une migration dans CHAQUE système, même
numéro, même intention ; jamais un seul des deux.** La parité
tables/colonnes des deux jeux est vérifiée par
`node server/test-standalone.mjs`.

Pas de PostgreSQL sous la main ? Le [`docker-compose.yml`](docker-compose.yml)
fourni lance une base locale (volume persistant, port publié en
`127.0.0.1` uniquement), sans l'imposer — la commande Node reste unique
côté app :

```bash
docker compose up -d   # PostgreSQL local (optionnel)
node server/standalone.mjs
```

Avec ce compose, l'exemple cohérent par défaut dans `.env` est
`DATABASE_URL=postgres://unity_vrc:unity_vrc@localhost:5432/unity_vrc_webxr`.
Le mot de passe `unity_vrc` est un mot de passe par défaut pour le
**local uniquement** : change-le (dans `DATABASE_URL` et
`POSTGRES_PASSWORD`, en gardant les deux cohérents) avant toute
exposition.

Sans `DATABASE_URL`, ou base injoignable, le serveur démarre en **mode
dégradé clair** : front, documentation `/docs`, clone `/vscode`, proxy
IA, relais `/relay` et `/health` répondent (avec
`database: "absent"` ou `"erreur"`, sans jamais exposer le mot de passe),
l'éditeur s'ouvre en solo invité, et les actions rooms renvoient une
erreur explicite en français. Dès que la base répond, les actions
repartent sans redémarrage.

### Propriétaire / invité en auto-hébergé

Hors espace Muse, il n'y a pas d'identité Muse. Le workspace (projet
solo, relais, **identifiants TURN**) n'est lisible et modifiable
que depuis la machine elle-même : requête **loopback directe**
(`127.0.0.1`/`::1`) **sans** en-tête `X-Forwarded-For`. Tout visiteur
distant ou passant par un reverse-proxy est un **invité** : scène par
défaut, rooms par code, et jamais les préférences ni les identifiants
TURN du propriétaire. Ouvre donc l'éditeur en local pour ton projet, et
partage l'URL publique pour inviter des joueurs dans tes rooms.

### Exposer en public / ouvrir dans un Quest

Par défaut le serveur écoute en `127.0.0.1`. Pour l'ouvrir en pleine page
dans le navigateur d'un Quest (VR immersive WebXR) ou inviter des joueurs
distants, mets-le derrière un reverse-proxy TLS : un navigateur en HTTPS
refuse un `ws://` en clair, et WebXR exige un contexte sécurisé. Le
proxy doit transmettre HTTP **et** l'upgrade WebSocket de `/relay` sur le
même port, par exemple nginx :

```nginx
location / {
    proxy_pass http://127.0.0.1:18765;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

L'éditeur détecte le mode auto-hébergé et utilise automatiquement
`wss://ton-domaine/relay` (même origine, même port) si aucune URL de
relais n'est configurée dans Edit > Preferences. Le `X-Forwarded-For`
est important : c'est lui qui fait des visiteurs distants des invités
(sans accès au workspace/TURN), pendant que ton accès loopback direct
reste propriétaire.

### Tester

```bash
node server/test-standalone.mjs   # parité des migrations + mode dégradé
                                  # sans base + front/relais sur un port
TEST_DATABASE_URL=postgres://unity_vrc:unity_vrc@localhost:5432/unity_vrc_webxr \
  node server/test-standalone.mjs # + bout en bout complet contre ton
                                  # PostgreSQL (ou celui du docker-compose)
```

Les tests demandent Node >= 22 (WebSocket/fetch globaux côté test) ; le
serveur lui-même tourne sous Node >= 18.

## Déploiement GitHub Actions → alwaysdata

Le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
automatise, dans cet ordre :

1. **Tests** : checkout, Node.js 22 + Bun, installation, typecheck, test
   du relais WebSocket, build du front, migration dédiée et test du
   serveur unique contre un **vrai PostgreSQL** (service container
   éphémère `postgres:16-alpine`, `TEST_DATABASE_URL` pointant dessus) —
   le bout en bout rooms/workspace est donc exercé en CI.
2. **Génération du `.env`** depuis les secrets GitHub : `PORT=18765` et
   `HOST=127.0.0.1` en valeurs fixes de repli (pas des secrets),
   `DATABASE_URL` depuis l'unique secret du même nom, et `GEMINI_API_KEY`
   depuis le secret optionnel du même nom (vide si absent : repli Gemini
   désactivé proprement). Le `.env` généré
   n'est jamais commité et n'est jamais publié en artefact téléchargeable.
3. **Build et bundle** : build du front, puis `node scripts/bundle.mjs`
   assemble un dossier `bundle/` autonome (front buildé,
   `server/standalone.mjs`, `server/docs.mjs`, `server/ai-proxy.mjs`,
   documentation utilisateur `docs/utilisateur/`, clone VS Code
   `vscode/` + définitions Udon#, `server/migrate.mjs`, migrations
   PostgreSQL, relais WebSocket, `package.json` minimal et le `.env`
   généré ; specs/ADR exclus et vérifiés absents), et les
   dépendances de production du runtime Node (`pg`) sont installées dans
   le bundle (`npm --prefix bundle install --omit=dev`).
4. **Migration PostgreSQL** : `node server/migrate.mjs` depuis le bundle,
   avec le même secret `DATABASE_URL` que celui écrit dans le `.env`
   déployé — un seul secret, deux usages, aucun doublon. La base doit
   donc être joignable depuis les runners GitHub. La migration est
   idempotente (table `_migrations`) et le serveur la revérifie aussi à
   chaque démarrage.
5. **Déploiement alwaysdata** via `appleboy/scp-action@v1`, authentification
   par **mot de passe uniquement** (aucun champ `key` / `key_path` /
   `passphrase`) et **sans fingerprint** (aucun champ `fingerprint` :
   l'identité de l'hôte SSH n'est donc pas vérifiée, c'est le choix
   demandé). Port SSH **22 en dur** dans le workflow, pas de secret.
6. **Redémarrage du site** (job `restart`, après le déploiement) via
   l'**API REST alwaysdata** :
   `POST https://api.alwaysdata.com/v1/site/{SITE_ID}/restart/` en
   authentification Basic, utilisateur `APIKEY account=[compte]` et mot
   de passe vide. Le nom de compte est réutilisé depuis le secret
   `ALWAYSDATA_USERNAME` ; seuls le token API et l'ID du site sont des
   secrets supplémentaires (voir ci-dessous). Échec clair en français si
   un secret manque ou si l'API répond autre chose qu'un 2xx ; le token
   n'apparaît jamais dans les logs.

Déclencheurs : **push sur `main`** et **lancement manuel**
(`workflow_dispatch`) uniquement ; les jobs de déploiement et de
redémarrage sont en plus verrouillés sur la branche `main`, donc aucun
déploiement ni redémarrage depuis une pull request ni depuis une autre
branche. Une concurrence (`alwaysdata-production`, sans annulation)
empêche deux déploiements/redémarrages simultanés, et les permissions du
workflow sont minimales (`contents: read`).

### Secrets GitHub à renseigner (sept obligatoires + un optionnel, aucun doublon)

Dans le repo GitHub : **Settings > Secrets and variables > Actions >
New repository secret**. Ce sont les seuls secrets nécessaires — pas de
secret pour le port SSH (22 en dur), pas de secrets `PORT`/`HOST`
(valeurs fixes du `.env` généré), pas de secret de compte pour l'API
(`ALWAYSDATA_USERNAME` est réutilisé en `account=`), aucune valeur
dérivable redemandée :

| Secret | Rôle | Exemple fictif |
|---|---|---|
| `DATABASE_URL` | URL PostgreSQL de production, réutilisée pour la migration en CI **et** écrite dans le `.env` déployé | `postgres://utilisateur:motdepasse@hote-postgresql.alwaysdata.net:5432/base_unity_vrc_webxr` |
| `ALWAYSDATA_HOST` | Hôte SSH du compte alwaysdata | `ssh-compte.alwaysdata.net` |
| `ALWAYSDATA_USERNAME` | Utilisateur SSH du compte alwaysdata, réutilisé comme `account=` pour l'API REST | `compte` |
| `ALWAYSDATA_PASSWORD` | Mot de passe SSH du compte alwaysdata (pas celui de la base) | `mot-de-passe-ssh-du-compte` |
| `ALWAYSDATA_TARGET` | Dossier de destination du bundle sur alwaysdata (dossier dédié à l'app) | `/home/compte/www/unity-vrc-webxr` |
| `ALWAYSDATA_API_TOKEN` | Token API alwaysdata, pour le redémarrage du site via l'API REST | `token-api-alwaysdata` |
| `ALWAYSDATA_SITE_ID` | ID numérique du site Node.js alwaysdata à redémarrer | `123456` |
| `GEMINI_API_KEY` *(optionnel)* | Clé API Google Gemini du repli de l'agent IA, écrite dans le `.env` déployé et lue côté serveur uniquement. Absent = repli Gemini désactivé proprement (l'IA locale de Chrome reste utilisable). Attention quota : la route `/ai/chat` est publique, règle un quota côté Google AI Studio | `cle-gemini-fictive` |

Où trouver les deux secrets du redémarrage, dans l'administration
alwaysdata :

- **`ALWAYSDATA_API_TOKEN`** : menu **Profil**, section token API
  (l'authentification à deux facteurs, 2FA, doit être activée sur le
  compte pour pouvoir générer le token).
- **`ALWAYSDATA_SITE_ID`** : **Web > Sites**, l'ID numérique du site
  Node.js de l'application (visible sur la page du site).

### Configuration du site Node.js sur alwaysdata

Crée (une fois) un site de type **Node.js** dans **Web > Sites** :

- **Répertoire de travail** : le dossier visé par `ALWAYSDATA_TARGET`
  (par exemple `www/unity-vrc-webxr`).
- **Commande** : `node server/standalone.mjs`
- **Version Node.js** : 22 (ou une autre version supportée >= 18).

alwaysdata impose l'IP et le port d'écoute du site et les fournit via
les variables d'environnement `HOST`/`IP` et `PORT` : le serveur leur
donne priorité sur les valeurs fixes de repli du `.env` déployé
(`HOST=127.0.0.1`, `PORT=18765`), qui ne servent qu'hors plateforme.
`DATABASE_URL`, elle, est lue dans le `.env` déployé à la racine du
bundle. Le dossier cible doit être dédié à l'application : le
déploiement écrase les fichiers du bundle (`overwrite`) mais ne supprime
pas les fichiers étrangers déjà présents.

### Redémarrage après déploiement (automatique)

SCP copie les fichiers, mais ne redémarre pas le processus Node déjà en
cours : c'est le job `restart` du workflow qui s'en charge, juste après
le déploiement, via l'API REST alwaysdata
(`POST /v1/site/{ALWAYSDATA_SITE_ID}/restart/`, authentification Basic
`ALWAYSDATA_API_TOKEN account=ALWAYSDATA_USERNAME`, mot de passe vide).
Aucune intervention manuelle n'est nécessaire : après un run vert, la
nouvelle version est chargée — vérifie simplement la route `/health` du
site (front, base `ok`, relais). Si le job `restart` échoue (secret
manquant, token ou ID de site invalide), le déploiement SCP, lui, a déjà
eu lieu : corrige le secret concerné et relance le workflow, ou
redémarre le site à la main dans **Web > Sites > Redémarrer**.

## Lancer le relais WebSocket seul

Le relais reste aussi lançable seul, comme avant (hébergement du seul
relais derrière un reverse-proxy, service systemd) : Node >= 18, zéro
dépendance, logique partagée avec le standalone via `relay.mjs`.

```bash
node server/websocket-relay/server.mjs
# ou : PORT=18765 HOST=127.0.0.1 node server/websocket-relay/server.mjs
curl http://127.0.0.1:18765/health
node server/websocket-relay/test.mjs   # test bout en bout
```

Configuration : copie [`.env.example`](.env.example) en `.env` et remplis
les valeurs — `PORT`/`HOST` pour le serveur unique comme pour le relais
seul, `DATABASE_URL` pour le back auto-hébergé, `POSTGRES_*` pour le
docker-compose optionnel. Le `.env` est chargé automatiquement par les
serveurs (sans écraser l'environnement déjà défini) et ne doit jamais
être commité (il est ignoré par `.gitignore`, contrairement à
`.env.example`). L'URL du relais public et le TURN restent des
préférences dans l'éditeur (Edit > Preferences), pas des variables
d'environnement.

- Écoute par défaut : `127.0.0.1:18765` (`PORT` / `HOST` modifiables).
- Pour un usage public du relais seul, héberge-le derrière un
  reverse-proxy TLS et renseigne l'URL `wss://ton-domaine/…` dans
  l'éditeur. Exemple nginx dans
  [`server/websocket-relay/README.md`](server/websocket-relay/README.md).
- `server/websocket-relay/install.sh` l'installe en service systemd
  (`Restart=always`, redémarrage automatique) sur une machine Linux.

### Protocole de signalisation

Authentification dans le **premier message**, jamais dans l'URL :

```json
→ {"type":"join","room":"MAP-XXXX-XXXX","code":"MAP-XXXX-XXXX","pseudo":"Nico","peerId":"peer-…","color":"#ff7a1a"}
← {"type":"welcome","peerId":"…","peers":[{"peerId":"…"}]}
← {"type":"peers","peers":[{"id":"…","color":"#2dd4ee","pos":[0,1.6,4],"yaw":0,"mic":false}]}
← {"type":"peer-joined","peerId":"…"}
← {"type":"peer-left","peerId":"…"}
→ {"type":"signal","to":"<peerId>","payload":{"kind":"sdp|ice",…}}
← {"type":"signal","from":"<peerId>","payload":{…}}
→ {"type":"broadcast","payload":{…}}
← {"type":"broadcast","from":"<peerId>","payload":{…}}
→ {"type":"ping","t":123}
← {"type":"pong","t":123}
```

`peerId`/`color` sont optionnels au join (sans eux, le relais génère un
`peerId`) ; l'ancien champ `data` reste accepté à la place de `payload`.
Le `pseudo` du join sert uniquement à reconnaître le créateur côté
relais pendant la session : il n'est jamais rediffusé (aucun message
ci-dessus n'en contient).
La room n'existe que pour qui connaît `room` + `code` (clé
`sha256(room:code)`) : un mauvais code tombe dans une room vide isolée.
8 joueurs max par room, messages de 128 Kio max, `GET /health` pour la
santé.

## L'éditeur lui-même

Ce code est celui d'un **espace Muse** (TypeScript) : dans l'espace, les
actions serveur (`server/src/actions.ts`) tournent sur la plateforme Muse,
via son SDK `@hatch/space-sdk` (voir `space.json`), avec sa base SQLite
intégrée. Ce SDK est **privé** : il n'existe pas sur npm public, donc il
n'est **pas** une dépendance de ce repo et la CI ne l'installe jamais. Le
client, lui, est découplé du SDK : client API fetch maison
(`client/src/api.ts`, protocole `POST ./actions` commun aux deux serveurs)
et build Bun + plugin Tailwind officiel (`client/build.mjs`), uniquement
des paquets publics. `bun run typecheck` couvre donc le périmètre public
(le client) ; `server/src/actions.ts`, réservé à l'espace hébergé, n'est
ni typechecké, ni buildé, ni déployé par la CI — le back auto-hébergé est
`server/standalone.mjs`, qui implémente le même contrat d'actions sur
PostgreSQL. Le même code se lance ainsi **en auto-hébergé** hors plateforme
(front + back, une commande Node, un seul port) : voir la section
« Auto-hébergement » ci-dessus. Le lockfile de la plateforme n'est pas
inclus car il référence des chemins locaux.

```bash
bun install          # paquets publics uniquement
bun run typecheck    # client (périmètre public)
bun run build        # build du front (client/dist)
node server/standalone.mjs   # auto-hébergé : front + back, un seul port
```

## Limites honnêtes

- **Le build et l'upload VRChat finaux se font dans Unity** avec le SDK
  Worlds (Creator Companion) : cet éditeur prépare une map prête à builder,
  il ne publie pas directement sur VRChat. Les composants VRChat exportés
  sont des placeholders documentés champ par champ, à brancher dans Unity.
- Mesh P2P : **8 joueurs max** par room, et la qualité du vocal dépend des
  connexions de chacun. Sans serveur TURN, certains NAT bloqueront le P2P.
- La VR immersive exige une page pleine page autorisée WebXR (pas d'iframe
  sans permission `xr`) et un casque/navigateur compatible.
- Aucune donnée utilisateur n'est dans ce repo : ni rooms, ni pseudos, ni
  identifiants TURN, ni Blueprint ID, ni base de données.
- **Scripts** : la conversion TypeScript → Udon# couvre le sous-ensemble
  documenté plus haut ; le reste est refusé avec erreur explicite, pas
  converti en C# approximatif. Le Udon# direct n'est validé que
  structurellement. Dans les deux cas, la compilation Udon finale est
  validée dans Unity + SDK Worlds.
- **WebMCP** est une API expérimentale : sans navigateur compatible
  (Chrome avec le flag WebMCP), les outils ne sont simplement pas exposés.
  L'entrée VR et l'activation du micro restent soumises aux permissions et
  gestes du navigateur, même via un outil.

## Maintenance — espace et repo synchronisés

Règle du projet : **toute évolution met à jour les deux**, l'espace Muse
(qui fait tourner l'éditeur) **et** ce repo GitHub (qui en publie le code
source complet, le serveur auto-hébergé et le relais WebSocket). Ni l'un ni
l'autre ne doit prendre de l'avance : chaque nouvelle demande sur ce projet
se termine par la mise à jour de l'espace, la ré-exportation du code dans
ce repo, et la vérification du résultat sur GitHub.

Équivalent côté schéma, avec les deux bases (SQLite intégré dans l'espace,
PostgreSQL en auto-hébergé) : **tout changement de schéma = une migration
dans chaque système, même numéro, même intention** — `drizzle/NNNN_*.sql`
et `server/postgres/migrations/NNNN_*.sql`. Jamais un seul des deux. La
parité tables/colonnes est contrôlée par `node server/test-standalone.mjs`.

## Licence

Voir le fichier `LICENSE` du repo.


## Agents & orchestrateurs

Le repo est agentifié pour Claude Code, Codex, OpenClaw et les autres orchestrateurs (Copilot, Cursor, Gemini, Windsurf, Cline, Aider, Continue, OpenCode, Zed…) : source unique `AGENTS.md` + `agents/` (9 skills métier, 6 agents spécialistes branchés sur leurs skills, serveur MCP local), fichiers par outil générés par `npm run agent:sync`, cohérence vérifiée par `npm run agent:verify`. Voir `agents/README.md`, `agent-manifest.json`, `llms.txt` et la doc `/docs/agents`.
