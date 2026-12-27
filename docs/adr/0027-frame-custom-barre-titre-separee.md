# ADR-0027 — Frame custom : barre de titre maison séparée, au-dessus des menus

Statut : Accepté (2026-12-27, correction littérale de Nicolas).
Remplace le point 4 d'[ADR-0026](0026-pwa-frame-custom-window-controls-overlay.md)
(le reste d'ADR-0026 — manifest, service worker, enregistrement
standalone, parité WebMCP — reste en vigueur).

## Contexte

ADR-0026 faisait de la barre de menus Unity la barre de titre quand
Window Controls Overlay est actif. Retours réels de Nicolas, dans
l'app PWA installée : « Mais la frame est pas custom là », puis après
activation du chevron ▾ « il y a pas de frame custom ça fait juste
disparaître la frame d'origine », et enfin la correction littérale :
« Parceque la frame custom pour toi c'est la top bar de menu ? Pas du
tout ! Il faut refaire la top bar avec le titre de l'app et tout ».
La frame custom attendue est une vraie barre de titre d'application
desktop, séparée, pas la topbar de menus recyclée.

S'ajoute le piège Chromium stable : le manifest rend l'overlay
possible, mais la fenêtre installée s'ouvre avec la barre de titre
système tant que l'utilisateur n'a pas cliqué le chevron ▾ dans le
coin de la fenêtre > « Masquer la barre de titre » (choix mémorisé
par app). Sans aide, l'utilisateur conclut que la frame n'existe pas.

## Décision

1. **Barre de titre maison séparée**, au-dessus de la barre de menus
   Unity qui reste en dessous, inchangée : logo, titre
   « Éditeur de map Unity WebXR VRChat » + sous-titre, projet/room
   courant à droite, fond sombre + liseré accent, 44 px, zone
   draggable (`app-region: drag`, contrôles `no-drag`), boutons
   fenêtre composés avec les boutons système de l'overlay (place
   réservée à droite sous Windows, à gauche sous macOS ; aucun faux
   bouton — □ ✕ maison).
2. **Affichage** : PWA installée = toujours visible (frame maison,
   overlay ou non — sans overlay elle vit sous la barre système,
   avec overlay elle occupe la zone titlebar-area en fixe,
   `env(titlebar-area-*)` + spacer dans le flux) ; onglet navigateur
   = absente (pas de fausse frame dans un onglet), sauf aperçu
   explicite (Help > Aperçu de la frame custom, étiqueté, zone
   boutons système simulée) ; téléphone spectateur = jamais
   (ADR-0020).
3. **Activation overlay guidée** : détection installée + API
   `windowControlsOverlay` présente + `visible=false`
   (`frameCustom: "available"`) → bandeau bleu non intrusif
   « clique le chevron ▾ en haut à droite de la fenêtre, puis
   « Masquer la barre de titre »… », fermable (localStorage local
   uniquement), réaffichable via Help ; libellé Help selon l'état
   (active / available / installée / installer) ; parité WebMCP
   `application_pwa` (`status` avec `frameCustom`, `frame_hint`,
   `frame_preview`).

## Conséquences

- App installée : frame d'application desktop complète dès
  l'ouverture, même avant l'étape chevron ; après le chevron, la
  barre maison fusionne avec la fenêtre et la barre système
  disparaît, choix mémorisé par le navigateur.
- Onglet : éditeur inchangé, aucune fausse frame ; l'aperçu permet
  de voir/capturer la barre avant installation.
- La barre de menus garde son rôle et son aspect Unity dans tous les
  modes ; les dropdowns se décalent sous les deux barres.

## Alternatives envisagées

- **Barre de menus = barre de titre (ADR-0026 point 4)** : rejetée
  par Nicolas, illisible comme frame (« ça fait juste disparaître la
  frame d'origine »).
- **Barre maison aussi en onglet** : rejetée, fausse frame dans un
  onglet navigateur ; aperçu explicite à la place.
- **Barre maison seulement overlay actif** : rejetée, l'app installée
  sans overlay (Firefox/Safari, ou avant le chevron) perdrait sa
  frame alors que c'est une fenêtre d'application.

Spec : [10-pwa-frame-custom.md](../specs/10-pwa-frame-custom.md).
