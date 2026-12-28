# Créer et gérer un projet

## Solo ou room : 1 projet par room

L'éditeur a toujours un **contexte** courant, affiché en permanence (barre de menus et barre de statut) : **Projet : nom · Solo local** ou **Projet : nom · Room MAP-XXXX-XXXX**.

- **Projet solo** : ton projet personnel, **jamais synchronisé** avec qui que ce soit. Enregistré uniquement dans l'IndexedDB de ce navigateur (propriétaire ou invité) : aucun envoi au serveur en solo. Le seul envoi a lieu si tu crées une room en le copiant.
- **Projet de room** (remote) : chaque room a le sien — scène, scripts, Blueprint ID, prefabs — synchronisé en quasi temps réel entre participants et sauvegardé côté serveur dans la room.
- Entrer dans une room met le solo de côté intact ; quitter la room le restaure tel quel. Modifier une room ne touche ni ton solo ni les autres rooms. Détail dans [Multi-joueurs](multi-joueurs.md).

## Nouveau projet : File > New Project…

1. Menu **File > New Project…**.
2. **Nom du projet** : lettres, chiffres et espaces (64 caractères maximum ; les caractères interdits dans un nom de fichier sont retirés automatiquement). Ce nom devient celui de la scène : il s'affiche dans la Hierarchy et sert à l'export (`MonProjet.unity`, `MonProjet-VRChat.zip`, `MonProjet.scene.json`).
3. **Modèle de départ** :
   - **Map VRChat** : scène minimale valide — **VRCWorld** (Scene Descriptor + spawn), sol, lumière directionnelle, caméra, cube, miroir, et un script d'exemple `InteractExample` en TypeScript.
   - **Vide** : caméra + lumière directionnelle seulement, comme une scène Unity neuve. À toi d'ajouter le **VRCWorld** depuis Project > Packages > VRChat SDK - Worlds > Prefabs : il porte le Scene Descriptor et le spawn (les validations VRChat te le signaleront).
4. Clique sur **Continuer** : un écran de confirmation liste exactement ce qui va se passer. Lis-le, puis **Créer le nouveau projet**.

Ce que fait la création, en toute transparence :

- Seul le projet du **contexte courant** est remplacé : en solo, ton enregistrement solo local dans ce navigateur ; en room, le projet de cette room, diffusé aux autres joueurs et sauvegardé dans la room. L'autre contexte n'est jamais touché — en particulier, ton solo mis de côté survit à un New Project en room.
- Le mode Play est arrêté, la sélection et l'historique Undo/Redo sont réinitialisés.
- Le **Blueprint ID du contexte courant est effacé** : nouveau projet = nouveau monde VRChat.
- Les **prefabs du projet courant sont conservés** : ce sont des assets réutilisables.

> Pour garder le travail actuel avant de créer un nouveau projet, annule et exporte-le d'abord : **File > Save As…** (JSON) ou **Builder pour VRChat** (zip).

## Ouvrir un projet existant : File > Open Project… (.zip)

Tu peux **ouvrir un projet VRChat/Unity sous forme de zip** : il est décompressé dans ton navigateur et importé comme **projet courant**.

1. Menu **File > Open Project… (.zip VRChat/Unity)** (raccourci **Ctrl+O**), puis choisis le fichier `.zip` du projet — ou **glisse-dépose directement le `.zip` sur la vue Scene** : c'est une dropzone géante (un cadre « Dépose ton projet VRChat (.zip) » apparaît pendant le glisser), avec exactement le même flux. Un fichier qui n'est pas un `.zip` est refusé avec un message clair. **Aucune limite de poids** : un gros projet Unity (plusieurs centaines de Mio, voire plusieurs Gio en zip64) s'ouvre aussi — le fichier est lu par tranches, les fichiers du projet sont extraits au fur et à mesure (avec une **progression affichée** pendant les gros imports), et les modèles/textures référencés par la scène sont réellement chargés (voir ci-dessous).
2. Un dialogue résume ce qui a été lu — nom du projet, scène, nombre d'objets, scripts (et combien sont attachés), prefabs, Blueprint ID, avertissements éventuels — et ce qui va arriver à ton projet actuel. **Rien n'est remplacé tant que tu n'as pas cliqué sur « Ouvrir le projet »** ; Annuler laisse tout intact.
3. Si le zip contient **plusieurs scènes**, le dialogue te laisse **choisir celle à ouvrir** (la première de `Assets/Scenes` est proposée par défaut).

Ce qui est reconnu dans le zip :

- **Notre propre export** (Builder pour VRChat) : réouverture en **round-trip exact** — même scène, mêmes scripts attachés, même Blueprint ID, mêmes prefabs. Exporter puis rouvrir redonne le même projet.
- **Un zip de projet Unity/VRChat générique** : scène `Assets/Scenes/*.unity` en **YAML texte** (Force Text ; un `.unity` binaire est refusé avec explication), scripts `Assets/**/*.cs` (Udon#) et `*.ts` — **retrouvés attachés** à leurs objets via les GUID des `.meta` —, matériaux `.mat` complets (couleur, roughness, metalness, textures, normal map, émission, tiling/offset), prefabs `.prefab` dépliés, `ProjectSettings` (nom du projet, version Unity), et le **Blueprint ID** s'il est présent dans la scène, le descriptor ou les réglages.
- Les **instances de prefab sont dépliées** : le prefab source du zip est instancié avec ses modifications (nom, position, échelle, matériau…), enfants compris, prefabs imbriqués aussi — y compris les objets/composants **ajoutés ou retirés** dans l'instance, les instances parentées sous l'enfant d'un autre prefab, et les overrides d'enfant d'un modèle FBX/OBJ/glTF (reliés au bon nœud par la table du `.meta` ; sans elle, ils sont signalés dans le rapport plutôt qu'appliqués à tout le modèle). Les **pancartes et images** suivent aussi : Canvas World Space et RectTransform (ancres, pivot, taille) recalculés comme Unity, SpriteRenderer et TextMesh à leur taille, textures d'images UI résolues dans le zip. Si la source n'est pas dans le zip (par exemple le **VRCWorld** du package SDK, souvent absent des zips de projet), un **placeholder visible** au nom et à la position de l'instance le remplace — un VRCWorld reste reconnu comme spawn + Scene Descriptor.
- Les **modèles 3D référencés** par la scène sont chargés : **FBX** (binaire et ASCII), **OBJ**, **glTF/GLB**, **terrains Unity** (aperçu échantillonné) et les **textures** des matériaux (PNG/JPG/WebP/GIF, et **TGA/PSD** décodés dans le navigateur), y compris les **matériaux embarqués des modèles** FBX/OBJ/glTF (ceux qu'Unity crée à l'import du modèle), les **multi-matériaux par sous-mesh** et les **couches de terrain**. Les objets sont placés comme dans Unity : rotations, pivots et échelles des modèles (réglages du `.meta` compris) sont respectés, et la map est affichée dans le même sens que dans Unity (pas en miroir : un objet à droite/devant dans Unity est à droite/devant ici, les textes se lisent à l'endroit ; les modèles FBX/OBJ/glTF sont convertis comme Unity les importe, bancs à plat et pancartes lisibles à l'endroit compris). Ils sont conservés dans ton navigateur (IndexedDB) : rouvrir le projet solo ne demande pas le zip, et l'export **Builder pour VRChat** réinclut les fichiers d'origine tels quels. En room, les autres créateurs voient un placeholder à la bonne échelle tant qu'ils n'ont pas importé le même projet.
- Ce qui ne peut pas être chargé (modèle `.blend`/`.dae`, mesh au format interne Unity, géométrie vide, asset absent du zip, texture DDS/EXR/HDR…) reste un **placeholder orange à la bonne échelle, avec son nom en étiquette** (visible même si l'objet est inactif ou son renderer désactivé, et sélectionnable dans la vue Scene ; l'étiquette reste petite quelle que soit l'échelle de l'objet), nommé dans les avertissements avec la raison — jamais un objet vide en silence. Les **LODGroup** s'affichent sur leur niveau le plus fin (les autres niveaux sont masqués dans l'aperçu seulement, ils restent dans la Hierarchy) et les **SkinnedMeshRenderer** en pose de repos, dit dans le rapport. Les assets non référencés par la scène (audio, animations…) sont comptés et signalés.
- **Noms et textes accentués** : les noms de projet/scène/objets et les textes de pancartes relus d'Unity gardent leurs accents (Unity les écrit échappés dans ses fichiers, l'éditeur les décode), et les zips créés par de vieux outils Windows (noms en CP437) sont relus correctement. Les **pancartes TextMeshPro/UI** gardent leur alignement, leur taille de police, leur auto-size et leur mode de débordement : le texte est disposé dans le panneau comme dans Unity, sans être tronqué ni décalé. Un **matériau ou un sprite absent du zip** s'affiche en **placeholder orange avec le nom de l'objet**, jamais en boîte blanche anonyme. Le matériau par défaut d'Unity et les matériaux embarqués des modèles FBX/glTF s'affichent normalement, et un Canvas ou un texte sans fond ne crée pas de rectangle blanc derrière le texte.
- **Import amélioré : réimporte ton zip** : chaque projet importé garde la version de l'importeur qui l'a produit. Si l'importeur s'améliore ensuite (placement, textures, encodage…), un **bandeau** te le dit à l'ouverture : rouvrir ton projet déjà importé ne réapplique pas les correctifs, il faut **réimporter le zip**. Ton zip source est conservé dans ton navigateur quand c'est possible : le bandeau propose alors **Réimporter le zip conservé (1 clic)** ; sinon, redépose le zip (Ctrl+O ou glisser-déposer sur la vue Scene). Attention : le réimport remplace le projet courant, les modifications faites depuis l'import sont perdues. La version de l'éditeur et de l'importeur est visible dans la barre de statut et dans **Help > À propos**.
- **Diagnostic positions monde** : dans la fenêtre de rapport d'import, le bouton **Positions monde (diagnostic)** télécharge un fichier texte listant chaque objet importé avec son chemin dans la Hierarchy et sa **position monde Unity calculée** (plus local/rotation/échelle). Pour chaque objet à modèle 3D, il donne aussi les **bounds monde de la géométrie réellement affichée** (min/max, centre, taille) et l'**écart entre le centre de la géométrie et la position du nœud** : on distingue ainsi un objet mal placé d'une géométrie décalée par rapport à son objet. L'en-tête indique les versions de l'éditeur et de l'importeur qui ont produit le fichier. Si un banc ou une pancarte reste mal placé, compare ces chiffres avec Unity : l'écart chiffré sur l'objet nommé permet d'identifier le chemin d'import fautif. Réimporter le zip sans recharger la page suffit : la géométrie affichée est bien celle du nouvel import, pas celle de l'ancien.
- **Invisibles et textures** : ce qui est invisible dans Unity reste invisible ici — mesh sans renderer (collider/trigger seul), renderer désactivé, objet inactif, nœud de modèle caché, Image/texte/CanvasGroup à alpha 0, matériau transparent à alpha 0. Et une texture (bois…) référencée mais absente du zip ou non décodable ne devient **jamais un blanc silencieux** : placeholder orange avec le nom de l'objet et la raison dans le rapport `[Textures]` de la Console (ou la couleur du matériau si elle est franche).
- **Rapport d'import regroupé** : les avertissements sont classés `[Meshes]`, `[Prefabs]`, `[Textures]`, `[Composants]`, comptés avec des exemples (noms d'objets, de matériaux…) plutôt qu'une ligne par problème. Les modifications d'instance de prefab sont chiffrées : combien **appliquées** (transform, matériau, lumière, collider, rigidbody, renderer désactivé, champs de composants et de scripts…), combien comprises mais **sans effet dans l'aperçu** (ombres, statique…), et le reste **par catégorie** (layout UI recalculé par Unity, références, cible introuvable ou ambiguë…) avec les valeurs du prefab source conservées. Les champs publics de tes scripts relus d'Unity sont éditables dans la section **Udon Behaviour** de l'Inspector.
- **Détails d'import** : les cibles de **blendshape** FBX (géométries « Phase… ») sont reconnues comme des déformations du mesh de base, affichée au repos, et signalées en une ligne ; les géométries en **lignes** ou en **points** sont représentées par des rubans/marqueurs ; les **textures embarquées** des modèles (dossier `.fbm`) sont extraites, et les références de textures sont cherchées dans tout le zip, chemins absolus Windows compris ; les textures **`.asset`** sont décodées (formats courants + DXT), les **RenderTexture** affichées en placeholder damier explicite (leur contenu est généré dans Unity au runtime). Si des meshes/textures sont **absents du zip** (package non inclus), le rapport le dit et suggère de réexporter avec `Packages/`.
- Garde-fous (ce ne sont pas des limites de poids) : chemins dangereux (traversée de dossier) refusés, sommes de contrôle vérifiées. Un zip invalide, sans scène ou corrompu est refusé avec un message en français (détail brut en Console) et **ton projet courant reste intact**. Si le navigateur sature réellement en mémoire sur un projet énorme, le message le dit tel quel, avec le détail brut.

L'ouverture remplace le projet du **contexte courant** uniquement, comme New Project : en room, seul le projet de la room est remplacé, diffusé aux autres créateurs et sauvegardé dans la room (ton solo mis de côté n'est pas touché) ; en solo, seul ton projet solo est remplacé. Les prefabs importés remplacent ceux du contexte courant, le Blueprint ID vient du zip, sélection et historique Undo/Redo sont réinitialisés. Un agent peut faire la même chose avec l'outil WebMCP `import_project_zip` (zip en base64, confirmation requise).

**Gros projets** (centaines de GameObjects, dizaines de scripts) : un **loader plein écran** montre l'avancement réel du chargement (lecture, extraction, analyse, construction, sauvegarde) dès que ça dure ; la sauvegarde du projet de room vers le serveur est compressée automatiquement, et si une sauvegarde échoue malgré tout (quota navigateur en solo, réseau/serveur en room), le projet **reste ouvert** dans l'éditeur, une **copie de secours locale** est gardée dans ton navigateur, et un bandeau rouge propose **Réessayer la sauvegarde**, **Restaurer la copie locale** ou **Ignorer** — même après fermeture de l'onglet, la copie est retrouvée au démarrage. Ton projet importé n'est jamais perdu en silence.

> Pour garder le travail actuel avant d'ouvrir un autre projet, annule et exporte-le d'abord : **File > Save As…** (JSON) ou **Builder pour VRChat** (zip, rouvrable ici même).

## New Scene

**File > New Scene** remplace la scène par le modèle Map VRChat par défaut (`SampleScene`), dans le projet courant, sans toucher au Blueprint ID ni aux prefabs. C'est annulable par **Ctrl+Z**.

## Sauvegarder

- **Ctrl+S** (ou File > Save, ou l'icône disquette) : sauvegarde le projet du contexte courant, et lui seul. **En room** : le projet de la room côté serveur (tout joueur, invité inclus). **En solo** : uniquement dans l'IndexedDB de ce navigateur, propriétaire ou invité, sans aucun envoi au serveur (voir [Démarrage](demarrage.md#proprietaire-ou-invite-ou-vit-ton-projet)).
- La plupart des modifications sont aussi persistées automatiquement, dans le contexte courant uniquement, avec un léger délai. En room, elles sont en plus diffusées aux autres participants en quasi temps réel (changements incrémentaux). Ctrl+S reste le geste « je sauvegarde maintenant » explicite.
- **File > Save As… (JSON de scène)** : télécharge `<NomDuProjet>.scene.json`, la scène complète (objets, composants VRChat, scripts). Réimportable ici même, partageable, versionnable. C'est ta copie de sécurité universelle, propriétaire ou invité.

## Importer une scène

**File > Open Scene… (.unity / .json)**, **Assets > Import New Asset…**, ou le bouton **Import .unity / .json** de l'onglet Project. Deux formats acceptés :

- **JSON de l'éditeur** (`.scene.json` exporté d'ici) : restauration complète, objets, composants VRChat et scripts inclus.
- **Scène Unity `.unity` en YAML texte** (Force Text) : l'éditeur reconstruit les GameObjects, la hiérarchie, les Transforms, les primitives builtin (Cube, Sphere, Capsule, Cylinder, Plane, Quad), les colliders, le Rigidbody, les lumières, les caméras et les composants VRChat reconnus ; les instances de prefab et meshes d'assets y sont des placeholders au nom/transform de l'instance (ouvre le zip complet du projet pour les déplier et charger les modèles). Un `.unity` **binaire est refusé** avec un message clair : réexporte ta scène Unity en Force Text (Project Settings > Editor > Asset Serialization = Force Text) puis réimporte-la. Pour un projet entier (scripts, matériaux, prefabs, Blueprint ID), préfère **File > Open Project…** avec le zip du projet.

L'import remplace la scène du contexte courant et est annulable par **Ctrl+Z**. En room, l'import est diffusé aux autres participants et sauvegardé dans le projet de la room ; ton solo n'est pas touché. En solo, aucune room n'est touchée.

## Prefabs du projet

Un prefab est un objet modèle que tu réutilises d'une map à l'autre. Les prefabs appartiennent au **projet courant** : ceux de ton solo restent au solo, ceux d'une room sont partagés et sauvegardés avec le projet de la room. Créer une room en copiant ton solo copie aussi ses prefabs comme point de départ, puis les deux listes divergent sans se toucher.

1. Sélectionne un objet, puis **Assets > Create Prefab from Selected** (ou crée-le depuis l'onglet Project). Il apparaît dans **Project > Prefabs** sous le nom de l'objet. Créer un prefab du même nom remplace l'ancien.
2. **Double-clique** un prefab dans Project pour l'instancier dans la scène (il devient la sélection, prêt à placer). Chaque instance est un objet indépendant : la modifier ne modifie pas le prefab.
3. Les prefabs sont sauvegardés avec le projet courant (enregistrement local en solo, projet de room côté serveur), et conservés quand tu crées un nouveau projet dans ce contexte.
4. Suppression : depuis l'onglet Project (ou l'outil WebMCP `delete_prefab`). Les instances déjà posées dans la scène ne sont pas touchées.

À ne pas confondre avec les **prefabs officiels du SDK VRChat Worlds** (Project > Packages > VRChat SDK - Worlds > Prefabs : VRCWorld, VRCMirror, lecteurs vidéo, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync) : ils appartiennent au SDK, pas à ton projet, et l'export les référence par leur chemin dans le package `com.vrchat.worlds` au lieu de les copier. Voir [Objets et composants VRChat](objets-composants.md).

Note honnête : un prefab capture **un** GameObject avec ses réglages (Transform, matériau, colliders, composants VRChat, script attaché), pas un sous-arbre entier. Pour un ensemble d'objets, exporte la scène en JSON ou duplique le parent (Ctrl+D duplique aussi les enfants).

## Blueprint ID

Après ton premier Build & Publish dans Unity, le SDK attribue à ton monde un **Blueprint ID** (`wrld_…`). Note-le dans l'onglet **VRChat SDK > Content Manager — Blueprint ID** : il est sauvegardé avec le projet du contexte courant (solo ou room — chaque room a le sien) pour retrouver ton monde d'une session à l'autre. Un nouveau projet le réinitialise volontairement, dans son contexte uniquement.

## Undo / Redo

**Ctrl+Z** annule, **Ctrl+Y** (ou Ctrl+Shift+Z) refait — y compris les créations, suppressions, imports, New Scene, et les modifications faites en VR ou par un agent WebMCP. Les glissers de gizmo et les saisies au grip comptent pour une seule étape d'historique. Les modifications reçues des autres joueurs en multi ne polluent pas ton historique.
