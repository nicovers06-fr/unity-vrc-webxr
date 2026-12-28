# ADR-0030 — Clone VS Code : shaders custom synchronisés, panneau assistant IA (Ask/Agent/Plan, modèles au choix), frame custom draggable

Statut : Accepté (2026-12-28, demandes de Nicolas : « Dans le clone vs
code, ajoute la possibilité de créer des shaders custom ! Et du coup
dans le clone de vs code ajoute le panneau assistant IA comme sur le
vrai vs code ! Ici tu donnera le choix entre l'ia local (uniquement si
le navigateur est compatible), gemini 4 hydrogène, gemini 4 hélium et
gemini 3.5 flash lite de la même manière que c'est fait dans
l'original ! On aura également le choix entre le mode agent ou le mode
ask ! Par défaut on sera en mode ask ! Idem on aura un mode plan ! »
puis « Quand tu ouvre vscode en custom frame, il faut que tu gère le
déplacement de fenêtre au clique enfoncé sur la topbar ! Et quand on
desactive la custom frame, on fait disparaître la topbar comme pour
l'app principale »).

## Contexte

1. Les shaders custom existaient côté éditeur (ADR-0029 : catalogue,
   code ShaderLab embarqué dans chaque matériau), mais pas comme
   fichiers du projet éditables dans le clone VS Code, là où vivent
   déjà les scripts.
2. L'assistant IA existait dans l'éditeur (ADR-0015 : LanguageModel
   d'abord, proxy Gemini Hélium → Flash Lite), mais pas dans le clone,
   et sans choix de modèle ni modes Ask/Agent/Plan façon VS Code.
3. Le clone n'avait pas de frame custom : sa barre de titre/menus
   restait affichée telle quelle dans la fenêtre installée, sans zone
   de déplacement de fenêtre.

## Décision

### Shaders custom = assets du projet

- `SceneData.customShaders?: CustomShaderAsset[]` (`{id, name, code}`),
  optionnel et absent quand vide. Le shader voyage avec le projet
  (solo, room, undo, sync P2P op `meta` optionnelle), s'exporte en
  `Assets/Shaders/<Feuille>.shader` + `.meta` même inutilisé, se
  relit à l'import zip, s'applique depuis l'Inspector
  (« Shader du projet ») et se voit dans Project > Shaders.
- Session clone étendue (`shaders`, rétrocompatible) : création dans
  `Assets/Shaders/` avec template ShaderLab, langage Monaco
  `shaderlab` (coloration ShaderLab/HLSL, complétion, survol,
  diagnostics structurels), renommage/suppression réconciliés par
  `id`. Renommer/éditer un asset met à jour les objets utilisateurs ;
  supprimer l'asset ne casse pas les matériaux (copie embarquée
  conservée et exportée). Aucun GUID de shader inventé.

### Panneau assistant IA du clone

- Chat latéral droit façon Copilot Chat (historique local, streaming,
  bloc Réflexion, Stop, contexte fichiers + fichier actif).
- Modes **Ask (défaut) / Agent / Plan** : Ask et Plan ne modifient
  rien ; Agent écrit via outils fichiers visibles, confirmation avant
  suppression/renommage/écrasement, `types/…` refusé.
- Modèles au choix dans le compositeur : **IA locale** uniquement si
  le navigateur est compatible (sinon grisée avec raison),
  **Gemini 4 Hydrogène**, **Gemini 4 Hélium**, **Gemini 3.5 Flash
  Lite**. Défaut automatique : locale si compatible, sinon Hélium.
- Proxy serveur étendu en liste blanche (`GEMINI_SELECTABLE_MODELS`,
  `validateAiModel`, `geminiCascadeFor`) : `{messages, model?}`,
  invalide = 400, clé serveur uniquement, `/v1beta/interactions`,
  streaming, timeout premier morceau inchangé. Cascade : choisi →
  secours suivants. **Hydrogène est un choix explicite du clone** ;
  le défaut de l'éditeur reste Hélium → Flash Lite (aucun modèle
  envoyé par l'agent de l'éditeur). L'identifiant
  `gemini-4-hydrogen` suit le motif existant `gemini-4-helium` ; si
  l'upstream le rejette, statut + corps brut sont affichés et la
  cascade bascule sur Hélium puis Flash Lite.
- Compteurs inchangés (71 outils WebMCP, 42/42/9) : parité par
  extension de `list_materials` / `set_material` / `open_vscode`,
  pas de nouvel outil.

### Frame custom du clone

- Même règle que l'app principale (ADR-0027/0028) : barre de titre
  maison séparée au-dessus des menus, visible uniquement frame
  système cachée (`windowControlsOverlay.visible`), disparue dès que
  la frame est réactivée ou en onglet (aperçu explicite excepté),
  bandeau chevron si installée sans overlay.
- Déplacement de fenêtre au clic enfoncé : `app-region: drag` sur la
  topbar (et la barre de menus en overlay), contrôles `no-drag`,
  zone des boutons système réservée (`env(titlebar-area-*)` /
  `getTitlebarAreaRect()`), faux boutons maison masqués en overlay.

## Conséquences

- Un shader custom se crée/édite comme un script, revient dans le
  projet, s'applique aux objets et s'exporte ; la compilation
  ShaderLab réelle reste dans Unity (diagnostics du clone
  structurels seulement).
- Le choix de modèle expose Hydrogène dans le clone sans changer le
  comportement par défaut de l'éditeur ; un identifiant refusé par
  l'upstream dégrade en secours visible, jamais en échec silencieux.
- Vérification : tests unitaires/serveur + navigateur headless sur le
  standalone local. Limites honnêtes du sandbox de build : Monaco
  (CDN) inaccessible, vraie IA locale et vrai appel Gemini non
  exerçables — prouvés par faux upstream, erreurs claires et état
  grisé motivé ; à confirmer sur la production par Nicolas.

## Alternatives envisagées

- Shader custom uniquement embarqué dans les matériaux (statu quo
  ADR-0029) : rejeté, pas de fichier projet ni d'édition clone.
- Nouvel outil WebMCP dédié shaders/IA du clone : rejeté, les outils
  existants couvrent la parité et le compteur 71 fait foi.
- Cacher toute la barre de menus du clone hors overlay : rejeté,
  l'app principale garde ses menus sous la custom topbar ; même
  règle ici.

## Amendement 2026-12-28 — logo dans la topbar

Demande de Nicolas : « quand la custom top bar est activée, met le
logo vscode à gauche de la top bar ». Le logo VS Code s'affiche donc
à gauche de la custom topbar (pas dans la barre de menus en dessous,
où il reste masqué en frame custom) ; icône de fenêtre et titre
« VSCode » inchangés. Remplace le point « aucun logo en haut à
gauche » de la décision ci-dessus.
