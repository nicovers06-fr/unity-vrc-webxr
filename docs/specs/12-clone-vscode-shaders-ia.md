# Spec 12 — Clone VS Code : shaders custom, panneau assistant IA, frame custom

> Document interne (repo uniquement, jamais servi sur le web — ADR-0012).
> Décision associée : ADR-0030. Specs liées : 05 (scripts), 10 (PWA/frame),
> 11 (rendu/shaders).

## 1. Shaders custom dans le clone (`/vscode`)

- **Création** : menu Fichier > « Nouveau shader custom… », palette de
  commandes, ou menu contextuel d'un dossier de l'explorateur
  (`newCustomShaderFlow()`, `vscode/index.html`). Le fichier est créé dans
  `Assets/Shaders/MonShader.shader` (suffixe numérique si le nom existe),
  ouvert, et le renommage inline démarre immédiatement.
- **Template** ShaderLab Unity/VRChat aligné sur celui de l'éditeur
  (`customShaderTemplate`, `client/src/shaders.ts`) : nom
  `Shader "Custom/<Feuille>"`, Properties `_Color`/`_MainTex`, SubShader
  surface shader, FallBack Diffuse.
- **Langage Monaco `shaderlab`** (`registerShaderLabLanguage()`) :
  extensions `.shader`/`.cginc`/`.hlslinc`, coloration Monarch
  ShaderLab + HLSL/CG, complétion (mots-clés ShaderLab/HLSL, types,
  builtins Unity, propriétés `_…` déclarées dans le fichier, snippets
  surface/Properties/Tags/Pass), survol documentaire, diagnostics
  structurels conservateurs (déclaration `Shader "…"` absente, feuille
  ≠ nom de fichier, `SubShader`/`Properties` absents, accolades
  déséquilibrées). Aucune compilation ShaderLab réelle : elle reste
  dans Unity.
- **Renommage** : si la feuille du nom ShaderLab correspondait à l'ancien
  nom de fichier, elle suit le nouveau nom (`shaderCodeAfterRename`) ;
  un nom volontairement différent n'est pas touché. Suppression
  cohérente (onglet, modèle, explorateur, session).

## 2. Shaders custom comme assets du projet (éditeur)

- `SceneData.customShaders?: CustomShaderAsset[]` (`{id, name, code}`,
  nom ShaderLab complet) dans `client/src/model.ts` /
  `client/src/shaders.ts`. Champ optionnel, absent quand vide
  (round-trip exact des anciens projets).
- Voyage avec le projet solo, le projet de room (`sceneJson`), l'undo
  et la sync P2P (op `meta` de `client/src/projectSync.ts`, champ
  optionnel : un ancien client sans `customShaders` conserve les
  shaders locaux).
- **Session clone** (`client/src/vscodeSync.ts`) : `VsCodeSession.shaders`
  (`{id, name, path, code}`), anciennes sessions relues comme `[]`.
  Réconciliation par `id` (`reconcileVsCodeShaders`) : création,
  édition, renommage (les objets utilisant l'ancien nom suivent),
  suppression (les matériaux gardent leur copie embarquée
  `customShaderName/customShaderCode`, toujours exportée), collision de
  nom suffixée avec code aligné.
- **UI éditeur** : Project > dossier **Shaders** (tuiles `.shader`,
  double-clic = clone VS Code), Inspector > Mesh Renderer > Custom
  ShaderLab > sélecteur « Shader du projet ».
- **Export** : union assets du projet + copies embarquées des matériaux,
  `Assets/Shaders/<Feuille>.shader` + `.meta` même si inutilisé, `.mat`
  référençant le GUID du shader. Import zip : chaque `.shader` devient
  aussi un asset du projet. Jamais de GUID inventé.
- **WebMCP** (compteur inchangé, 71) : `list_materials` expose
  `customShaders` ; `set_material` custom crée/met à jour l'asset ;
  `open_vscode` envoie scripts + shaders.

## 3. Panneau assistant IA du clone

- Chat latéral droit façon VS Code Copilot Chat : icône étincelles de la
  barre d'activité, `Ctrl+Alt+I`, menu Affichage, palette. Historique de
  conversations persisté en `localStorage` du clone, streaming, bloc
  **Réflexion** (déplié pendant le travail, replié après), bouton Stop,
  contexte = liste des fichiers + fichier actif (retirable).
- **Modes** (sélecteur dans le compositeur, descriptions + coche) :
  **Ask par défaut** (répond sans modifier), **Plan** (plan détaillé
  sans appliquer), **Agent** (crée/modifie les fichiers du projet via
  outils `create_file`/`edit_file`/`delete_file`/`rename_file`/
  `read_file`, un appel par réponse, 6 tours max, actions visibles,
  **confirmation avant suppression, renommage ou écrasement** ; création
  sans confirmation ; chemins virtuels `types/…` refusés).
- **Modèles** (sélecteur type Copilot Chat) : **IA locale (Chrome)**
  uniquement si `LanguageModel.availability()` le permet — sinon option
  grisée avec la raison en français ; **Gemini 4 Hydrogène**
  (`gemini-4-hydrogen`), **Gemini 4 Hélium** (`gemini-4-helium`),
  **Gemini 3.5 Flash Lite** (`gemini-3.5-flash-lite`). Défaut
  automatique comme l'original : locale si compatible, sinon Hélium.
- **Proxy serveur** (`server/ai-proxy.mjs`, `POST /ai/chat` standalone) :
  `{messages, model?}`, liste blanche serveur
  `GEMINI_SELECTABLE_MODELS`, modèle invalide = HTTP 400 avec la liste
  attendue, clé uniquement côté serveur, API `/v1beta/interactions`,
  streaming SSE, timeout 10 s avant premier morceau conservé. Cascade
  selon le choix : Hydrogène → Hélium → Flash Lite ; Hélium → Flash
  Lite ; Flash Lite seul ; aucun choix = cascade historique de
  l'éditeur (Hélium → Flash Lite, Hydrogène jamais par défaut là-bas).
  `GET /ai/status` et `/health` exposent `selectableModels`.
  L'agent IA de l'éditeur n'envoie pas de modèle : comportement inchangé.
- Erreurs en français + détail brut dépliable ; flux vide = erreur
  explicite ; bascule de secours signalée dans la Réflexion.

## 4. Frame custom du clone

Même règle que l'app principale (ADR-0026/0027/0028), demande de
Nicolas : « Quand tu ouvre vscode en custom frame, il faut que tu gère
le déplacement de fenêtre au clique enfoncé sur la topbar ! Et quand on
desactive la custom frame, on fait disparaître la topbar comme pour
l'app principale ».

- Barre de titre maison **séparée** (`#custom-topbar` : logo VS Code
  à gauche, titre « VSCode », projet/session) au-dessus de la barre de
  menus. Titre de fenêtre toujours « VSCode » (`<title>` +
  `document.title`) ; le logo VS Code est aussi l'**icône de la
  fenêtre** (favicon SVG data-URI), et custom topbar active = **logo
  à gauche de la topbar, pas dans la barre de menus** en dessous
  (demande de Nicolas du 2026-12-28, remplace « aucun logo »).
- Visible **uniquement** frame système cachée
  (`windowControlsOverlay.visible` ou display-mode
  `window-controls-overlay`) ; frame réactivée ou onglet navigateur =
  topbar disparue. Aperçu explicite : menu Affichage / palette
  « Aperçu de la frame custom ». App installée sans overlay = bandeau
  chevron ▾ dismissible, comme l'app principale.
- **Déplacement de fenêtre au clic enfoncé** : `app-region: drag` sur la
  custom topbar (et la barre de menus en mode overlay), boutons/menus
  en `no-drag` ; paddings depuis `env(titlebar-area-*)` /
  `getTitlebarAreaRect()` pour ne jamais passer sous les boutons
  système ; suivi `geometrychange` + display-mode + resize.
- **Boutons à droite** (règle de Nicolas) : custom topbar **inactive**
  = pas de boutons — □ ✕ simulés à droite ; active en aperçu = boutons
  simulés visibles ; overlay réel = boutons de l'OS, simulés masqués.

## 5. Tests

- `client/test-vscode-sync.ts` : chemin/sanitize/réconciliation shaders.
- `client/test-shaders.ts` : asset exporté même inutilisé, `.meta`,
  round-trip JSON/zip, déduplication.
- `client/test-vscode-window.ts` : chat (modes/modèles/défaut Ask/local
  grisé), langage ShaderLab, frame custom (drag, visibilité, bandeau).
- `server/test-ai-proxy.mjs` : liste blanche, cascades, hydrogène
  d'abord puis secours, modèle arbitraire jamais appelé.
- `server/test-standalone.mjs` : modèle invalide 400,
  `selectableModels`, modèle choisi transmis au faux upstream.
- Vérification navigateur standalone local (headless) : ouverture chat,
  menus modèle/mode, erreur sans clé, création shader + sync session,
  aperçu frame custom. Limites sandbox : Monaco CDN inaccessible
  (403) et vraie IA locale/Gemini non exerçables là — voir ADR-0030.
