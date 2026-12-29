# AGENTS.md — Éditeur de map Unity WebXR VRChat

Source unique d'instructions pour **tous les orchestrateurs d'agents**
(Claude Code, Codex, OpenClaw, Copilot, Cursor, Gemini, Windsurf, Cline,
Aider, Continue, OpenCode, Zed, Muse…). Les fichiers spécifiques à chaque
outil (`CLAUDE.md`, `GEMINI.md`, `.github/muse-instructions.md`,
`.cursor/rules/`, …) sont des **shims générés** qui pointent ici : ne les
édite jamais à la main. Les skills métier vivent dans `agents/skills/`
(source unique) et sont miroitées par `node scripts/agent-sync.mjs` vers
`.agents/skills/`, `.claude/skills/` et `skills/` (OpenClaw). Voir
[agents/README.md](agents/README.md) et `agent-manifest.json`.

## Produit

Éditeur de map **VRChat-first** dans le navigateur, UX/UI/DX calquées sur
Unity : Hierarchy / Scene / Inspector / Project / Console, gizmos, Play,
scripts TypeScript → Udon# (ou Udon# direct), multi-joueurs P2P en rooms
protégées par code avec vocal, WebXR (Quest), export zip Unity.
Référence figée : **Unity 2022.3.22f1 · VRChat SDK Worlds 3.10.7**
(`UNITY_REFERENCE_VERSION` / `VRC_SDK_WORLDS_VERSION` dans
`client/src/model.ts`). Pas Unity 6 : VRChat ne le supporte pas.
Production : https://unity-multi-vrc.nicovers06.fr/ — doc utilisateur
publique sur `/docs`, specs/ADR **jamais** servis sur le web.

Compteurs qui font foi (vérifiés par `scripts/agent-verify.mjs`) :
**71 outils WebMCP · 42 objets prêts à poser · 42 composants · 9 prefabs
officiels du SDK**. Si ton changement les modifie, mets à jour code, spec,
doc utilisateur, README et ce fichier dans le même changement, puis relance
`node scripts/agent-sync.mjs` (le manifeste et `llms.txt` portent les
compteurs).

## Architecture

| Zone | Rôle |
| --- | --- |
| `client/src/App.tsx` | Éditeur React complet + registre des 71 outils WebMCP (mêmes fonctions que l'UI) |
| `client/src/model.ts` | Modèle de scène, catalogues (42 prêts à poser, 42 composants, 9 prefabs SDK), validations/budgets VRChat, export `.unity` YAML (multi-matériaux par slot, `.mat` source réutilisé si non édité) |
| `client/src/unityTransform.ts` | Algèbre de transform Unity pure (ADR-0039) + conversion Unity gaucher -> Three.js droitier anti-miroir (ADR-0041 : Z nié, euler (-x,-y,z), géométrie enroulement inversé) : Euler ZXY/YXZ, quaternion, matrices 4×4, décomposition — source unique import/aperçu/gizmo/reparentage/prefabs |
| `client/src/Editor3D.ts` | Rendu Three.js (boucle rAF unique, resize coalescé dans la frame : `viewportResize.ts`, anti-clignotement), gizmos, WebXR, avatars, aperçu matériau par famille de shader, rotation YXZ, multi-matériaux par groupe, normal/émission, terrain multi-couches alphamap |
| `client/src/colorSpace.ts`, `unityMesh.ts` | Couleurs matériau sRGB Unity <-> éditeur, identité (ADR-0056) + décodeur Mesh Unity YAML `m_VertexData` (meshes embarqués !u!43 scène/prefab et `.asset` modernes, ADR-0054) |
| `client/src/unityYaml.ts`, `textLayout.ts` | Scalaires YAML façon Unity (décodage/encodage `\xE9`, ADR-0044) + mise en page texte pancartes TMP/UI pure (wrap, auto-size borné, ellipsis, alignements) |
| `client/src/previewScale.ts` | Échelles d'aperçu bornées en monde (ADR-0047) : étiquette placeholder ≤ 3 m, compensation minimale monde ancêtres compris, fond Canvas/texte pur |
| `client/src/groundTexture.ts` | Texture procédurale du sol par défaut et du preset Floor (damier gris Udon/TypeScript alternés, ADR-0031/0032) : même raster aperçu Scene + PNG export Unity, aucun binaire source ; Ground des nouveaux projets + Floor (anciens Floor au défaut exact migrés à la relecture, matériau personnalisé intact) |
| `client/src/shaders.ts`, `viewportResize.ts` | Catalogue des 31 shaders Unity/VRChat (source unique Inspector/aperçu/export/import/validations/WebMCP) + gate de resize anti-clignotement |
| `client/src/udon.ts`, `udonAssist.ts`, `highlight.ts`, `ScriptEditor.tsx` | Sous-ensemble TS → UdonSharp, aide à l'écriture, coloration syntaxique |
| `client/src/playSim.ts` | Simulation Play des scripts + interaction paramétrable par objet |
| `client/src/projectZip.ts` | Import/export zip projet Unity (round-trip exact de notre export) : **aucune limite de poids** (ADR-0034), Blob lu par tranches, répertoire + extraction en flux, zip64, progression, menu Open Project unique dans File ; index GUID (.meta), dépliage des instances de prefab (racine synthétique modèle, modifications imbriquées par GUID) + résolution meshes/textures/matériaux/terrains façon Unity (ADR-0038/0039/0040/0041 : LODGroup/skinned/géométrie vide nommés, modifications d'instance appliquées/catégorisées chiffrées, rapport regroupé) ; `client/src/projectDrop.ts` : dropzone géante vue Scene + Ctrl+O (ADR-0040) |
| `client/src/importedAssets.ts`, `importedAssetStore.ts` | Assets importés d'un projet réel (ADR-0038/0039) : parseurs maison FBX binaire/ASCII (transforms complets, axes, matériaux/textures, groupes), OBJ+MTL, glTF/GLB (PBR, node.matrix), TGA/PSD, TerrainData, mesh .asset clair, blendshapes/lignes/points FBX, médias embarqués `.fbm`, Texture2D `.asset` décodée/RenderTexture placeholder (ADR-0040) ; persistance IndexedDB des géométries/textures/sources hors scène JSON (références + bounds dans la scène, placeholders à la bonne échelle si absent, export avec fichiers d'origine) |
| `client/src/network.ts`, `projectSync.ts`, `roomLink.ts`, `pseudoStorage.ts` | Mesh WebRTC P2P, ops de sync (dont op `order` du réordonnancement Hierarchy), lien `?room=CODE`, pseudo local |
| `client/src/projectPayload.ts`, `projectBackup.ts`, `api.ts` | Gros projets (ADR-0036) : sceneJson/prefabsJson compressés gzip+base64 `gz1:` à la frontière API (stockés opaques par les deux serveurs, aucune migration), retry 502/503/504 idempotent, copie locale IndexedDB + bandeau Réessayer si la sauvegarde échoue (projet jamais perdu) |
| `client/src/sceneCompassModel.ts`, `SceneCompass.tsx` | Boussole d'orientation Unity (ADR-0035) : modèle pur axes X/Y/Z + vues alignées + cadrage ortho, overlay SVG haut-droite de la vue Scene (clic axe = vue alignée, centre = perspective/orthographique, glisser = orbiter, boutons clavier/aria) ; caméra ortho réelle dans Editor3D, Play/VR toujours perspective ; desktop/tablette édition uniquement, jamais téléphone spectateur |
| `client/src/hierarchy.ts` | Hiérarchie Unity-like (ADR-0033) : réordonner/parenter/déparenter/grouper (Empty parent), transform monde préservé au reparentage, cible de dépôt du drag, révélation de la sélection Scene -> Hierarchy (ADR-0049 : `ancestorIds`/`expandedWithAncestors`/`hierarchyScrollDelta`) — logique pure partagée UI/clavier/WebMCP |
| `client/src/aiAgent.ts`, `AiPanel.tsx` | Agent IA intégré : LanguageModel Chrome d'abord, proxy Gemini ensuite |
| `client/src/webmcp.ts` | Enregistrement WebMCP (`document.modelContext`) |
| `client/src/layout.ts`, `LayoutSeparator.tsx`, `phoneMode.ts` | Docking/panneaux **locaux**, mode téléphone spectateur |
| `client/src/pwa.ts`, `server/pwa-sw.mjs`, `client/public-assets/manifest.webmanifest` | PWA installable (standalone uniquement) + frame custom Window Controls Overlay, service worker d'interface sans cache API/secrets (ADR-0026, spec 10) |
| `client/src/importMeta.ts`, `sourceZipStore.ts` | Versions éditeur/importeur (source unique, ADR-0045), tampon d'import sur la scène, état d'import/bandeau de réimport, zip source du dernier import conservé en IndexedDB locale pour réimport en un clic |
| `client/src/localSoloProject.ts` | Projet solo **100 % local** (ADR-0037) : IndexedDB navigateur (scène/prefabs/Blueprint ID + marqueur de migration), aucun envoi serveur en solo ; migration unique de l'ancien solo serveur puis purge |
| `server/src/actions.ts` + `schema.ts` | Actions de l'espace hébergé (SQLite, Drizzle) : rooms, signaux, configuration relais/TURN propriétaire, migration/purge ancien solo — **aucune sauvegarde du solo** |
| `server/standalone.mjs` | Serveur auto-hébergé Node, **un seul port** : front, `POST /actions`, `WS /relay`, `/docs`, `/vscode`, `/ai/*`, `/health`, `/llms.txt`, `/agent-manifest.json` |
| `server/docs.mjs` | Rendu `/docs` depuis `docs/utilisateur/*.md` (liste blanche `DOC_PAGES`) |
| `server/ai-proxy.mjs` | Proxy Gemini streaming SSE, clé côté serveur uniquement, modèle choisi en liste blanche (`GEMINI_SELECTABLE_MODELS` : hydrogène/hélium/flash-lite, cascade choisi → secours) |
| `server/websocket-relay/` | Relais de signalisation WebRTC (logique partagée) |
| `vscode/` | Clone VS Code (Monaco) servi sur `/vscode`, `udon.d.ts` + `UdonSharp.cs` générés ; shaders custom `Assets/Shaders/*.shader` synchronisés (`client/src/vscodeSync.ts`), panneau assistant IA Ask/Agent/Plan + modèles au choix, frame custom draggable (spec 12, ADR-0030) |
| `agents/` | Source unique agentification : skills, sous-agents Claude, bootstrap OpenClaw, serveur MCP local |
| `docs/utilisateur/` | Doc publique `/docs` · `docs/specs/`, `docs/adr/` internes repo uniquement |

Deux runtimes, **un seul contrat** : espace hébergé (SQLite, `drizzle/*.sql`)
et standalone (PostgreSQL, `server/postgres/migrations/*.sql`).
`client/src/api.ts` reflète le contrat des deux serveurs : toute évolution
d'action se répercute dans `server/src/actions.ts`, `server/standalone.mjs`
**et** `client/src/api.ts`.

## Commandes réelles

```bash
bun install                      # dépendances (paquets publics dans le repo)
bun run typecheck                # client + serveur, strict
bun run build:client             # front -> client/dist (Bun + Tailwind)
node server/standalone.mjs       # front + back + relais + docs, un port (voir .env.example)
node server/websocket-relay/test.mjs
node server/test-standalone.mjs  # bout en bout standalone (faux upstream IA inclus)
node server/test-ai-proxy.mjs
bun client/test-catalog.ts       # + les autres client/test-*.ts (un par domaine, dont test-shaders.ts et test-viewport-resize.ts)
node scripts/agent-sync.mjs      # régénère miroirs skills + shims orchestrateurs
node scripts/agent-verify.mjs    # cohérence agentification (miroirs, liens, secrets, compteurs, MCP)
node scripts/agent-setup.mjs     # vérifie l'environnement + instructions par orchestrateur
node agents/mcp/server.mjs       # serveur MCP local stdio (lecture + vérifications sûres)
node scripts/bundle.mjs --env-file .env --out bundle   # bundle déployable alwaysdata
```

Dans l'espace Muse hébergé, le build/publication passe par les outils
web-artifact du builder (pas `bun run build` à la main) et `app.db` ne se
manipule jamais en sqlite direct. Dans le repo public, les commandes
ci-dessus font foi.

## Invariants — ne jamais casser

1. **1 projet par room, solo jamais synchronisé** (ADR-0013) : chaque room
   stocke son projet complet ; l'enregistrement solo local (IndexedDB
   navigateur, ADR-0037) n'est ni lu ni écrit par une room, ni écrasé en
   rejoignant/quittant. Sync remote par
   ops incrémentales P2P (~50 ms), sauvegarde serveur pour les arrivants
   tardifs.
2. **Pseudo strictement local** (ADR-0021/0022) : `localStorage` du
   navigateur uniquement (auto-saisie), envoyé au serveur seulement pour
   reconnaître le créateur synchronisé en session, **jamais persisté comme
   préférence, jamais renvoyé à un client** (les autres s'affichent
   « Créateur » + couleur), jamais dans l'URL (le lien de room ne porte
   que `?room=MAP-XXXX-XXXX`, jonction au clic Rejoindre, pas automatique).
3. **Téléphone spectateur** (ADR-0020) : < 768 px (ou tactile paysage bas)
   = vue 3D seule, aucun panneau, édition refusée UI **et** WebMCP
   (`phoneWebMcpBlocked`) ; tablette ≥ 768 px et PC = éditeur complet.
4. **Disposition strictement locale** (ADR-0023) : tailles de zones,
   docking d'onglets, panneaux fermés/ouverts (boutons détachés swipe
   desktop/tablette) vivent en `localStorage`, jamais synchronisés avec
   les créateurs d'une room.
5. **IA intégrée** (ADR-0015) : LanguageModel Chrome (Gemini Nano) en
   priorité si `availability()` le dit, sinon proxy Gemini serveur en
   streaming ; clé `GEMINI_API_KEY` côté serveur uniquement, jamais dans
   le bundle client, une URL ou un log. Agent désactivé par défaut, état
   local, confirmation utilisateur pour les outils `consequential`.
6. **WebMCP = parité complète** (ADR-0009, spec 06) : tout ce qui se fait
   à la main passe par un outil appelant les mêmes fonctions que l'UI
   (undo, diffusion multi, persistance, validations identiques).
   Annotations honnêtes `readOnly`/`consequential`, descriptions et
   erreurs en français exploitables, énumérations dérivées des catalogues
   (jamais codées en dur). Jamais exposés : identifiants TURN, copie
   presse-papiers (l'outil renvoie le lien), conversation IA elle-même.
7. **Migrations parallèles** (ADR-0002) : tout changement de schéma =
   `server/src/schema.ts` + nouvelle migration `drizzle/NNNN_*.sql` +
   même numéro `server/postgres/migrations/NNNN_*.sql`, jamais un seul
   des deux, jamais réécrire une migration appliquée.
8. **Images en base64 texte** (ADR-0017) : logo/favicon/OG dans
   `client/public-assets/*.png.b64`, décodés au build ; aucun PNG binaire
   dans le repo (push GitHub UTF-8 uniquement).
9. **`package.json` public jamais écrasé** par celui de l'espace hébergé
   (dépendances `file:` locales) ; n'y ajouter que des scripts publics
   valides (`node scripts/…`, `bun …`).
10. **Specs/ADR jamais sur le web** (ADR-0012) : pas dans le bundle
    (`scripts/bundle.mjs` refuse), aucune route standalone, aucun lien
    depuis l'app, `/docs` ou `llms.txt`. Doc utilisateur = `docs/utilisateur/`
    + entrée dans `DOC_PAGES` (`server/docs.mjs`).
11. **Erreurs en français + détail brut** : message utilisateur français
    exploitable, et quand un amont échoue (Gemini, DB), statut + corps brut
    dans l'erreur affichée/loggée — jamais d'échec silencieux, jamais de
    secret dans le message.
12. **Export VRChat honnête** (ADR-0011) : composants VRChat/Dynamics/UI en
    placeholders documentés à brancher dans Unity, réglages reportés ;
    Build & Publish obligatoirement dans Unity. Ne jamais promettre un
    build prêt à publier.
13. **Sans molette ni clic milieu** : zoom boutons +/− et touches, pan outil
    Main (Q), clavier complet — sans retirer molette/clic milieu.
14. **PWA/frame custom** (ADR-0026/0027/0028) : installation et service worker sur le standalone uniquement (espace Muse = message clair vers la production), cache d'interface seulement (jamais `/actions`, `/ai/`, `/relay`, `/health`, `/docs`, `/vscode`), mise à jour proposée jamais imposée, frame custom = **barre de titre maison séparée au-dessus de la barre de menus** (logo dans la barre de titre uniquement, pas dans la barre de menus où File/Edit/… commencent directement ; titre de l'app, projet/room, drag/no-drag, place réservée aux boutons système, **aucun faux — □ ✕ maison**), affichée **uniquement quand la frame système est cachée** (`windowControlsOverlay.visible=true` ; « Tant qu'on ne cache pas la frame, n'affiche pas la custom topbar ») — PWA installée sans overlay = pas de custom topbar, bandeau chevron ▾ « Masquer la barre de titre » pour guider l'activation ; absente en onglet (aperçu Help explicite), téléphone spectateur inchangé.
15. **Jamais de cartes imbriquées** dans l'UI ; paddings de blocs égaux ;
    asymétrie bienvenue quand elle sert la lisibilité Unity.
16. **Rendu sans clignotement + shaders** (ADR-0029, spec 11) : boucle
    unique `setAnimationLoop` (rAF fenêtre / XR), resize **jamais**
    appliqué hors frame — coalescé/dédupliqué par
    `viewportResize.ts` et appliqué dans `tick()` juste avant le rendu
    (un `setSize` entre frames efface le buffer présenté = flash).
    Shaders : catalogue source unique `shaders.ts` (31 Unity/VRChat,
    dont VRChat/Mobile Quest + custom ShaderLab) lu par Inspector,
    aperçu Scene approché, export `.mat`, import zip, validations
    Quest et WebMCP (`set_material`/`list_materials`, compteur 71
    inchangé) ; export honnête : fileID built-in vérifié ou vrai
    `.shader` custom, sinon commentaire « Shader visé » — jamais de
    GUID de shader inventé.
17. **Clone VS Code : shaders + IA + frame** (ADR-0030, spec 12) :
    shaders custom = assets du projet (`SceneData.customShaders`,
    optionnel/absent si vide) créés/édités dans le clone
    (`Assets/Shaders/*.shader`, langage Monaco `shaderlab`), retour
    synchronisé par session (réconciliation par id, suppression sans
    casser les copies embarquées des matériaux), export `.shader` +
    `.mat`, Project > Shaders, Inspector « Shader du projet ».
    Panneau assistant IA du clone : **Ask par défaut** (aucune
    écriture), Plan (aucune écriture), Agent (outils fichiers
    visibles, confirmation avant suppression/renommage/écrasement,
    `types/…` refusé) ; modèle au choix — IA locale uniquement si
    `LanguageModel.availability()` le permet (sinon grisée + raison),
    Gemini 4 Hydrogène / Hélium / 3.5 Flash Lite via proxy serveur
    liste blanche (clé serveur uniquement, cascade choisi → secours,
    hydrogène jamais par défaut dans l'éditeur). Frame custom du
    clone = même règle que l'app principale : topbar maison séparée
    **draggable au clic enfoncé** (`app-region: drag`, contrôles
    no-drag, boutons système réservés), visible uniquement frame
    système cachée, disparue frame réactivée (aperçu explicite
    excepté) ; custom topbar inactive = **pas de boutons — □ ✕
    simulés à droite**, active = **logo VS Code à gauche de la
    topbar** (pas dans la barre de menus en dessous ; logo aussi en
    icône de fenêtre/favicon, titre de fenêtre « VSCode »,
    boutons OS en overlay réel).
18. **Boussole d'orientation Scene** (ADR-0035) : axes X rouge/Y vert/
    Z bleu suivant la caméra en haut à droite de la vue Scene, clic
    axe = vue alignée (face/dos/droite/gauche/dessus/dessous, focal +
    distance conservés), centre = perspective/orthographique (vraie
    caméra ortho même pose, frustum = cadrage perspective au focal,
    gizmo/sélection/zoom/pan identiques ; Play/VR toujours
    perspective, choix restauré au retour édition), glisser =
    orbiter (orbite quaternion turntable continue aux pôles, pitch
    arrêté avant les pôles). Desktop/tablette en édition, onglet
    Scene uniquement : jamais téléphone spectateur, Play ni Game.
    État de vue local, jamais synchronisé ; parité WebMCP par
    extension `set_editor_view` sceneView/projection +
    `get_editor_state.sceneCamera` (compteur 71 inchangé).

19. **Gros projets jamais perdus** (ADR-0036) : sceneJson/prefabsJson
    compressés `gz1:` à la frontière `api.ts` (clair hérité lisible,
    petits payloads en clair), plafonds miroir des deux serveurs
    (16 M caractères, corps standalone 32 Mio, 413 JSON français —
    jamais `req.destroy()`, jamais de troncature silencieuse), retry
    502/503/504 sur actions idempotentes seulement, et échec de
    sauvegarde = projet gardé ouvert + copie IndexedDB locale
    (contexte solo/room noté, jamais restaurée dans un autre contexte)
    + bandeau Réessayer/Restaurer/Ignorer avec erreur brute.
20. **Solo 100 % local + loader de map** (ADR-0037) : en solo, le projet
    vit uniquement dans l'IndexedDB du navigateur (propriétaire et
    invité) — aucune action `saveProject` serveur. Règle de Nicolas :
    l'envoi du projet local a lieu uniquement à la création d'une room
    en le copiant ; rejoindre une room garde l'enregistrement local
    intact de côté, affiche/édite la map de la room, retour intact.
    Ancien solo serveur : récupération unique propriétaire si aucun
    projet local, écriture locale, purge serveur (retry tant que non
    confirmée), invité jamais servi. Loader plein écran dès 250 ms
    (lecture/extraction/analyse/construction/sauvegarde locale/envoi
    room) : pourcentage uniquement si octets connus, sinon phase
    indéterminée — jamais de faux pourcentage.

21. **Import projet réel jamais vide** (ADR-0038) : index GUID de tous
    les `.meta` Assets/Packages ; instances de prefab dépliées
    (modifications par fileID, imbriqués, enfants stripped reparentés,
    source absente = placeholder nommé/transformé, VRCWorld =
    spawn+descriptor) ; meshes FBX/OBJ/glTF/terrain et textures
    `_MainTex` réellement chargés, persistés en IndexedDB hors scène
    JSON (en room, placeholders bounds pour les autres créateurs) ;
    export réincluant les fichiers d'origine par GUID ; tout
    non-résolu = placeholder visible + raison en Console, jamais un
    GameObject fantôme stripped ni une échelle 0.

22. **Placement Unity + textures façon Unity** (ADR-0039) : rotations
    en algèbre Unity (Euler ZXY = ordre YXZ Three.js) partout —
    jamais XYZ/ZYX ; transforms FBX complets (Pre/PostRotation,
    pivots, offsets, RotationOrder, géométrique cuit par nœud, axes
    GlobalSettings), ModelImporter `.meta` (`globalScale`/
    `useFileScale`), instance de modèle = racine synthétique identité
    (modifications d'instance dessus, pas sur le nœud racine du
    modèle), modifications de prefabs imbriqués par `guid:fileID`.
    Textures/matériaux comme Unity : `.mat` complet
    (`_MainTex`/`_BaseMap`, normal, émission, slots, tiling + offset,
    cutoff, mode de rendu, double face), matériaux embarqués
    FBX/OBJ/glTF extraits (le YAML de scène ne les contient pas),
    multi-matériaux par sous-mesh (groupes), couches de terrain +
    alphamap, TGA/PSD décodés maison, réglages TextureImporter
    (sRGB/wrap/filtre/aniso, normal linéaire) ; `.mat` d'origine
    réutilisé tel quel tant que non édité, édition = provenance
    détachée + `.mat` régénéré.

23. **Restes d'import + dropzone Scene** (ADR-0040) : blendshapes FBX
    (« Phase… ») = déformations signalées regroupées, mesh de base au
    repos (jamais « géométrie sans sommets ») ; lignes/points
    représentés ; médias embarqués `.fbm` extraits, références texture
    cherchées dans tout le zip (absolu Windows, suffixe, casse) ;
    Texture2D `.asset` décodée (formats courants/DXT, sinon refus FR
    nommant le format), RenderTexture = placeholder damier dit comme
    tel ; modifications d'instance appliquées au maximum modélisable
    (classe du composant ciblée, `scriptFields`, `rendererEnabled`),
    bilan chiffré appliquées/sans effet aperçu/non appliquées par
    catégorie avec exemples — jamais de no-op compté appliqué, repli
    racine réservé aux instances de modèle ; MonoBehaviour nommés par
    classe lisible (jamais de champ brut), rapport regroupé
    `[Meshes]/[Prefabs]/[Textures]/[Composants]` dédoublonné. Vue Scene
    = dropzone géante `.zip` (overlay au drag `Files` externe
    seulement, drags internes intacts, non-zip refusé FR, jamais
    téléphone spectateur ni Play) + **Ctrl+O** = Open Project…, même
    flux loader/confirmation/solo local.

24. **Anti-miroir Unity → Three.js + modèles manquants** (ADR-0041) :
    modèle/export/WebMCP/réseau en coordonnées Unity (gaucher +Z
    avant) ; le rendu Three.js (droitier -Z avant) convertit à la
    frontière (`unityTransform.ts` : pos (x,y,-z), euler YXZ
    (-x,-y,z), quaternion (-x,-y,z,w), échelle inchangée, cap -yaw ;
    géométrie stockée Unity convertie une fois au rendu, Z nié +
    enroulement inversé, UV intactes) et reconvertit à la sortie
    (gizmo, saisie/création VR, présence, scripts Play). Jamais les
    coordonnées Unity telles quelles dans Three.js (map en miroir),
    jamais Z nié deux fois. Boussole = axes Unity dans le monde
    Three.js (+Z Unity vers -Z Three.js, dessus nord en haut).
    LODGroup (205) : niveau le plus fin affiché, supérieurs masqués
    aperçu seulement (`lodPreviewHidden`, export intact) ;
    SkinnedMeshRenderer (137) pose de repos dite ; placeholder de
    modèle manquant toujours visible/sélectionnable (filaire
    depthTest false, même inactif/renderer désactivé, taille
    minimale), géométrie vide et formats non décodés (.blend/.dae)
    nommés dans le rapport `[Meshes]`.

25. **Table .meta réelle + diagnostic monde** (ADR-0043) :
    `internalIDToNameTable` d'un `.meta` ModelImporter Unity 2022 =
    `{classe: fileID}` (1/4/23/33/213), jamais `{fileID: …}` (format
    inventé par un test, table illisible sur vrai projet) ; racine
    modèle 100000/400000 = racine synthétique, jamais l'enfant
    homonyme ; nom de nœud répété = non mappé, override signalé.
    Groupe racine d'instance : Unity ne sérialise que les
    composantes différentes (banc seulement déplacé = position
    seule) — premier groupe portant une position si pas de groupe
    complet. Pancarte RectTransform : `m_LocalPosition` seul
    synchronise `anchoredPosition` (sinon le layout renvoie la
    pancarte au prefab). Diagnostic : bouton « Positions monde »
    du rapport d'import (chemin Hierarchy + monde Unity calculé,
    fichier téléchargeable) + `get_object.worldPos` WebMCP
    (compteur 71 inchangé).

26. **Encodage + racine modèle + pancartes + placeholders orange**
    (ADR-0044) : chaînes YAML Unity décodées/encodées par
    `unityYaml.ts` (`\xE9` = é : productName, noms, textes, mods —
    jamais relire un scalaire brut), noms d'entrées zip par
    `decodeZipEntryName` (0x7075 > flag UTF-8 > UTF-8 strict >
    CP437). FBX/OBJ à un seul nœud de tête : ce nœud EST la racine
    d'instance (mods en remplacement ; racine synthétique seulement
    multi-têtes/glTF — la composer doublait la pré-rotation d'axe,
    bancs éclatés) ; géométries homonymes = assetId suffixé par
    l'index. Pancartes TMP/UI : alignement/auto-size/débordement/
    couleur relus + mods, rendu plan au rect par `textLayout.ts`
    (wrap, auto-size borné, ellipsis ; rich-text retiré, pas
    interprété). `.mat`/sprite absent du zip =
    `MaterialSettings.unresolved` -> filaire orange nommé dans
    l'aperçu, jamais un blanc silencieux ; étiquette du nom aussi
    sur les placeholders de mesh.

27. **Version d'importeur + réimport + MAJ forcée** (ADR-0045) :
    tout correctif changeant le résultat d'un import zip incrémente
    `IMPORTER_VERSION` (`importMeta.ts`) dans le même changement ;
    chaque scène importée porte `importMeta` (version/fichier/scène),
    un projet importé par une version plus ancienne — ou avant
    l'estampillage, détecté via meshes/matériaux importés — affiche le
    bandeau « L'import a été amélioré, réimporte ton zip » (rouvrir ne
    réapplique jamais les correctifs) avec réimport en un clic depuis
    le zip source conservé en IndexedDB locale quand il correspond au
    projet, sinon sélecteur de fichier ; fermeture mémorisée par
    projet+version ; téléphone spectateur = bandeau visible, réimport
    tablette/PC. Version éditeur/importeur visible (statut, Help/À
    propos, Console, résumé d'import, WebMCP `get_editor_state.import`
    + `import_project_zip reimportStored`, compteur 71 inchangé).
    Service worker : vérification au démarrage/visible/focus/online +
    5 min, bandeau « Nouvelle version, recharger » purgeant tous les
    caches (jamais IndexedDB/localStorage), navigation revalidée
    `no-cache`, précache limité aux assets référencés par index.html
    (anciens bundles accumulés en prod = installation SW gonflée/en
    échec), `/health` expose `frontBundle` (bundle + version SW).

28. **glTF miroir X, jamais Z** (ADR-0046) : Unity importe le
    glTF/GLB via glTFast ≥ 4.x, qui inverse l'axe X (avant +Z
    préservé : position (-x,y,z), quaternion (x,-y,-z,w)) ;
    `parseGltf` conjugue géométrie/normales/nœuds/`node.matrix` par
    diag(-1,1,1), enroulement inversé. Miroiter Z diffère d'un
    demi-tour Y : sous une racine d'instance -180°, bancs/pancartes/
    portails tombaient à l'opposé des interactions (diagnostic
    positions monde vallée : rose vs spawn, karaoké vs écran ProTV).
    FBX/OBJ : miroir de l'axe coordonnée, ADR-0050 (invariant 32).

29. **Aides d'aperçu bornées en monde + fonds UI** (ADR-0047) :
    étiquette de placeholder ≤ 3 m monde et compensation de taille
    minimale calculées avec l'échelle monde (ancêtres compris,
    `previewScale.ts`) — jamais dimensionnées en local puis
    multipliées par l'échelle du nœud (glTF 67,5 = texte de 162 m,
    « textes en blanc » v46) ; filaire placeholder/unresolved en
    profondeur normale (pas de x-ray géant, étiquette bornée seule
    toujours visible) ; Canvas et texte pur RectTransform sans fond
    (aucun rectangle blanc derrière le texte, Image/bouton gardent
    le leur) ; matériau built-in Unity (guid f000…/e000…) et
    sous-assets matériau d'un modèle FBX/OBJ/glTF (GUID du modèle)
    résolus (défaut/embarqué), jamais « .mat absent du zip » orange
    sur un objet résolu.
30. **Révision d'asset + diagnostic bounds monde** (ADR-0048) :
    l'assetId d'une géométrie/texture importée est déterministe
    (`mesh:<guid>:<nom>`) — tout remplacement du cache
    (`importedAssetStore.ts`, sauvegarde d'import ou chargement
    IndexedDB) incrémente `importedAssetRevision(assetId)`, et les
    caches Three.js d'Editor3D + clés de reconstruction sont cléés
    `assetId#révision` (anciennes révisions disposées). Jamais de
    cache rendu par assetId seul : un réimport dans la même session
    rendait l'ancienne géométrie (miroir précédent) sous les
    nouveaux transforms de nœuds — bancs/pancartes décalés alors
    que le diagnostic nœuds était juste. La géométrie glTF extraite
    ne bake jamais le transform du nœud (miroir X des sommets
    seuls, test bounds chiffré). Diagnostic positions monde :
    en-tête versions app/importeur + tampon scène, et par mesh
    `boundsMonde`/`centreMonde`/`écartCentreNœud`
    (`meshWorldBounds`, `hierarchy.ts`) ; parité WebMCP
    `get_object.meshBoundsWorld` (compteur 71 inchangé).
31. **Sélection Scene ↔ Hierarchy** (ADR-0049) : tout changement de
    `selectedId` (clic Scene/VR — re-clic du même objet compris via
    tick —, WebMCP/agent, création, reparentage distant en room de
    l'objet sélectionné) révèle la ligne Hierarchy : tous les
    parents dépliés (`ancestorIds`/`expandedWithAncestors`, jamais
    de repli d'autre chose), scroll minimal du seul conteneur
    `[data-hier-scroll]` (`hierarchyScrollDelta` : delta 0 si déjà
    entièrement visible, jamais `scrollIntoView`), ligne bleue
    Unity + ping bref si révélée, recherche masquant l'objet effacée
    à la sélection, onglet/panneau masqué = révélation rejouée à son
    retour. **Jamais de `focus()`** sur la ligne (Q/W/E/R restent à
    la Scene). Réciproque Hierarchy -> Scene = gizmo + boîte cyan
    via le sync `selectedId`. Sélection strictement locale, jamais
    synchronisée en room, pas de multi-sélection ; téléphone
    spectateur inchangé. Compteur 71 inchangé.

32. **FBX/OBJ miroir coordonnée + Euler FBX** (ADR-0050) : le modèle
    de la vallée est un **FBX** (converti depuis un glb), pas un
    glTF. Conversion d'axes FBX = lignes [-CoordAxis, UpAxis,
    FrontAxis] (Y-haut : miroir X diag(-1,1,1), haut/avant préservés
    comme l'import Unity) ; OBJ miroir X aussi. Jamais miroir Z :
    il diffère d'un demi-tour Y et, sous une racine d'instance à
    180°, met tout le modèle à l'opposé des interactions (rose vs
    spawn, karaoké vs ProTV, pancarte lue en miroir, UIs Canvas
    « flottantes » alors qu'elles sont à leur place). Euler FBX au
    RotationOrder du nœud composé axes appliqués dans l'ordre sur
    le vecteur (XYZ : R = Rz·Ry·Rx, `quatFromEulerDegOrder`) :
    Lcl Rotation banc (-90, 126.4509, 0) = Rx(-90) redresse puis
    Ry oriente à plat (bounds monde Y 0.340..1.385) ; composé à
    l'envers, banc incliné dans le sol (Y -0.35..2.07). Aperçu :
    culling FrontSide comme Unity sauf matériau `doubleSided`,
    plan texte TMP/Canvas FrontSide (jamais de texte en miroir par
    l'arrière).
33. **Invisibles + texture jamais blanc silencieux** (ADR-0051) :
    MeshFilter sans renderer (collider/trigger seul) =
    `rendererEnabled false`, MeshFilter None = aucun cube inventé,
    slot `m_Materials` vide conservé nommé (pas de décalage de
    sous-meshes) ; alpha relu partout (Image/Sprite/TextMesh/TMP/UI
    Text `m_Color.a`/`m_fontColor.a`, CanvasGroup 225 sur objet +
    descendants, override `m_Alpha`, texte masqué à opacité 0) ;
    `.mat` ancien format `m_ShaderKeywords` ligne unique, file de
    rendu >= 3000 transparent / 2450 cutout, `_Alpha`/`_Opacity`,
    `_BaseColor` prioritaire avec `_BaseMap` ; albédo noms élargis
    + slot ShaderGraph inconnu unique ; texture albédo non résolue
    + couleur quasi blanche = placeholder orange nommé + raison
    `[Textures]` (couleur franche conservée), fichier non
    décodable jamais promis comme texture ; nœud modèle caché
    (FBX `Visibility` 0, glTF `KHR_node_visibility`) = inactif ;
    texture FBX `baseColor`/`albedo` (préfixes Maya/3dsMax) et
    matériau connecté à la Geometry rattachés.

34. **Supports FBX sans matériau + transparence .mat** (ADR-0052) :
    géométrie FBX sans aucun matériau connecté = support de
    collision invisible (`rendererEnabled false`, mesh/collider/
    sélection/export conservés, rapport « [Meshes] Supports
    invisibles » nommé) — « Collision tablier passerelle » /
    « Collision escalier terrasse » de la vallée, seuls nœuds sans
    matériau du FBX réel, rendus blancs opaques en v50 ; OBJ/glTF
    gardent leur matériau par défaut, nœud exact fait foi (pas de
    repli matériau d'un autre nœud). `.mat` : blend
    `_SrcBlend/_DstBlend` relu sans `_Mode`, transparence du
    shader custom relue dans le ShaderLab (Tags RenderType/Queue,
    Blend, Cull Off), `_Surface` URP (1 = transparent) distingué
    de `_Mode` Built-in (1 = cutout), seuls `m_ValidKeywords`
    comptent (jamais `m_InvalidKeywords`).
35. **Échelle de police TMP** (ADR-0053) : `m_isOrthographic`
    relu et conservé (`textMeshPro.orthographic`, défaut vrai =
    Canvas de l'éditeur) ; rendu en unités du rect via
    `tmpFontSizeInRectUnits` (`textLayout.ts`) : TextMeshProUGUI
    Canvas = fontSize tel quel, TextMeshPro 3D hors Canvas =
    fontSize × 0,1 (facteur TMP non orthographique ; libellé de
    bouton vallée 0,32 = em de 0,032 m, rendu 10× trop grand en
    v51), min/max auto-size idem ; px/unité du canvas de texte
    sans plancher sur petit rect. Matériau de police TMP
    (sous-asset `.asset`, `m_sharedMaterial`/`m_fontAsset`) jamais
    unresolved — pas d'étiquette placeholder « Libellé » sur les
    boutons, provenance GUID conservée.
36. **Couleurs matériau sRGB + meshes embarqués** (ADR-0054
    meshes, ADR-0056 couleurs) : une propriété couleur de
    matériau Unity est fournie en **sRGB** même en projet
    Linear (Unity linéarise pour le shader, Three.js pour le
    rendu) — import `.mat` identité (`colorSpace.ts`,
    BoutonPancarte {0.22,0.33,0.27} -> #385445 vert foncé,
    BoisPancarte -> #66422e, CheminApproche -> #8c6642,
    dallage -> #a69687) et export `.mat` régénéré en sRGB,
    aller-retour exact. Ne jamais convertir linéaire -> sRGB
    à l'import (ADR-0054 : albédos délavés #819b8e/#aa8b76/
    #c4aa8b/#d3cac0, « toujours pas texturés »). `m_Color`
    Image/Text/TMP/Sprite/Light et couleurs embarquées
    FBX/OBJ/glTF non convertis non plus. Meshes `!u!43`
    embarqués dans la scène/prefab (référence fileID sans GUID :
    chemins/anneaux sculptés vallée) décodés par `unityMesh.ts`
    (`m_VertexData` pos/normale/UV0, index 16/32, sous-meshes),
    persistés IndexedDB, overrides `m_Mesh` d'instance appliqués
    (table fileID ou repli nom unique « (dégagement cascade) »),
    document d'origine réémis `Assets/Meshes/<nom>.asset` + `.meta`
    NativeFormatImporter à l'export (GUID déterministe contenu) ;
    illisible = placeholder bounds `m_LocalAABB` + raison
    `[Meshes]`, jamais cube unité à l'origine. Même décodeur pour
    les meshes `.asset` modernes.
37. **Images importées + overrides modèle + vertex colors**
    (ADR-0055) : clone de texture créé avant décodage =
    `image undefined` pour toujours — les clones par slot sont
    enregistrés (`importedTextureClones`, clé `assetId#révision`)
    et reçoivent l'image à la fin du chargement, sans rebuild
    (logo Marvel Studios, écran ProTV, « images non chargées »).
    Overrides `m_Materials.Array.data[n]` d'enfants de modèle
    sans table fileID `.meta` (`internalIDToNameTable: []`) :
    appariement sémantique prudent par jetons normalisés (nœud
    poids 2, matériaux embarqués poids 1, contre nom du `.mat`),
    glouton sans doublon, slot au meilleur recouvrement, règle
    de reste un seul GUID = tous les nœuds mesh restants, sinon
    signalé non appliqué — jamais deviné, fileID exact prioritaire.
    Couleurs de sommets FBX `LayerElementColor`/glTF `COLOR_0`/
    mesh Unity canal 3 persistées IndexedDB ;
    `material.vertexColors` seulement si le shader source lit
    `COLOR`, rendu seulement si l'attribut `color` existe.
    Chemins/anneaux sans texture ni UV dans le zip source =
    couleur unie fidèle, jamais de texture inventée.
38. **Aperçu façon Unity/VRChat** (ADR-0056) : tone mapping
    Neutral (jamais ACES, qui désature les couleurs unies),
    `scene.environmentIntensity = 0.35` (RoomEnvironment en
    appoint, pas d'IBL blanc à pleine intensité), ambiant
    hémisphérique type trilight. Boutons/supports/chemin/
    cercles de la vallée n'ont ni texture ni UV dans le zip
    source : aspect VRChat = albédo sRGB exact + shading/
    ombres, aucune texture inventée. Couleurs de sommets
    rendues brutes comme Unity (shader `COLOR` tel quel).
    Round-trip exact (ADR-0057) : réouvrir notre export
    rafraîchit chaque slot matériau (scène + prefabs) depuis
    les `.mat` du zip (GUID source, sinon GUID du `.mat`
    régénéré = matériau édité préservé) — la scène JSON d'un
    export ancien ne fige plus albédos délavés/blancs au
    réimport, bandeau 1 clic compris quand le zip conservé est
    cet export (« visuellement rien n'a changé » v55) ; slot
    sans `.mat` dans le zip = valeurs JSON, jamais de couleur
    inventée, slots rafraîchis dits en `[Matériaux]`. Clé de
    reconstruction Editor3D = valeurs de slot + textures/
    révisions (réimport même session/mêmes id sans ancien
    matériau Three.js).

## Workflow de changement

1. Lis la spec du domaine (`docs/specs/`) et les ADR liés avant de coder ;
   en cas de divergence, le code fait foi et la spec se corrige dans le
   même changement.
2. Choisis le skill métier dans `agents/skills/` (composant VRChat,
   script Udon, outil WebMCP, migration double, multi/room, doc/spec/ADR,
   release, debug production, import/export zip) et suis sa checklist.
3. Toute fonction manuelle nouvelle ajoute/étend un outil WebMCP dans le
   même changement ; toute page doc nouvelle entre dans `DOC_PAGES` ;
   toute décision structurante donne un ADR (nouveau numéro, jamais
   réécrire un ADR accepté).
4. Tests : le `client/test-*.ts` du domaine + typecheck + tests serveur
   concernés ; nouveau comportement = nouveau test ou extension.
5. `node scripts/agent-sync.mjs && node scripts/agent-verify.mjs` si tu as
   touché `agents/`, les compteurs, la doc ou les shims.
6. Avant push : **grep du code exporté** pour la nouveauté (elle doit
   exister dans ce qui part), vérifier le diff du commit sur GitHub après
   push — un commit vide a déjà été livré et repéré. Ne jamais annoncer
   « terminé » sans cette preuve.
7. `.github/workflows/` n'est **jamais** poussé par un agent (permission
   `workflows` absente) : le propriétaire copie le workflow lui-même.

## Déploiement et secrets

CI/CD alwaysdata (spec 08, ADR-0006/0007/0008) : build front, bundle
(`scripts/bundle.mjs`, specs/ADR exclus et vérifiés absents), SCP par mot
de passe, restart via API alwaysdata, `/health` en preuve. Secrets
uniquement en variables d'environnement / `.env` non commité (voir
`.env.example` pour les **noms** : `PORT`, `HOST`, `DATABASE_URL`,
`GEMINI_API_KEY`, `POSTGRES_*`) : jamais de valeur dans le code, la doc,
un shim agent, un log ou un commit. Le serveur MCP local et les hooks
Claude ne lisent aucun secret.

## Limites honnêtes

Pas tout Unity (pas de terrain sculpté, meshes importés, textures,
éditeur Animator/Canvas dédié) ; mesh P2P 8 joueurs max, NAT strict sans
TURN peut bloquer le vocal ; WebXR exige casque/navigateur compatibles en
pleine page ; WebMCP est une API navigateur expérimentale (les outils
vivent dans la page ouverte, aucun repli serveur) ; le MCP local lit le
repo et lance des vérifications sûres, il ne pilote pas l'éditeur ouvert
(c'est WebMCP) et ne déploie rien.
