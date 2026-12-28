# Spec 10 — PWA installable et frame custom (Window Controls Overlay)

> Document interne (repo uniquement, jamais servi sur le web — ADR-0012).
> Décisions : [ADR-0026](../adr/0026-pwa-frame-custom-window-controls-overlay.md)
> (PWA/SW), [ADR-0027](../adr/0027-frame-custom-barre-titre-separee.md)
> (barre de titre maison séparée, remplace le point 4 d'ADR-0026) et
> [ADR-0028](../adr/0028-custom-topbar-frame-cachee-uniquement.md)
> (custom topbar uniquement frame système cachée, remplace le point 2
> d'ADR-0027).
> Doc utilisateur : `docs/utilisateur/pwa-installation.md` (`/docs/pwa-installation`).

## 1. Périmètre

- Installation et service worker : **production auto-hébergée
  (standalone) uniquement**. Dans l'espace Muse hébergé (iframe, URL
  interne non partageable), aucun service worker n'est enregistré et
  Help > Installer l'application… explique d'installer depuis la
  production en l'ouvrant (message clair, pas de lien mort).
- Frame custom = **barre de titre maison séparée** au-dessus des
  menus inchangés (ADR-0027), affichée **uniquement quand la frame
  système est cachée** (ADR-0028, règle de Nicolas : « Tant qu'on ne
  cache pas la frame, n'affiche pas la custom topbar ») :
  `windowControlsOverlay.visible = true` (Chrome/Edge bureau) ;
  PWA installée sans overlay = pas de custom topbar, bandeau chevron
  pour guider l'activation ; absente en onglet (aperçu explicite),
  plein écran mobile avec mode téléphone spectateur inchangé
  (ADR-0020).

## 2. Manifest (`client/public-assets/manifest.webmanifest`)

Copié par `client/build.mjs` à la racine du dist et dans `dist/assets/`
(chemins relatifs `../` valables depuis les deux emplacements, comme
les icônes). Champs :

| Champ | Valeur |
| --- | --- |
| `name` / `short_name` | Éditeur de map Unity WebXR VRChat / Map VRChat |
| `id` / `start_url` / `scope` | `../` (racine du standalone) |
| `display` | `standalone` |
| `display_override` | `["window-controls-overlay", "standalone"]` |
| `theme_color` / `background_color` | `#18141c` |
| `icons` | 192×192 et 512×512 `purpose: any` (logo ADR-0017, base64 texte) |
| `shortcuts` | Ouvrir l'éditeur (`../`), Documentation (`../docs`), Scripts dans VSCode (`../vscode/`) |
| `file_handlers` | `.zip` (projet), `.unity`/`.json` (scène), action `../` |
| `launch_handler` | `client_mode: focus-existing` |
| `categories`, `lang`, `dir`, `orientation` | developer/productivity/entertainment, fr, ltr, any |

Pas de `protocol_handlers` (le lien de room https `?room=CODE` couvre
le partage, ADR-0022) et pas de screenshots (aucune capture de
production versionnée à jour ; ne pas en inventer).

## 3. Service worker (`server/pwa-sw.mjs` → servi en `/sw.js`)

- Le standalone génère et sert `/sw.js` dynamiquement
  (`buildServiceWorker(distDir)`, no-cache, `Service-Worker-Allowed: /`) :
  version = hash template + HTML + manifest + noms d'assets, précache =
  page, assets JS/CSS **référencés par index.html** (ADR-0045 : jamais
  tout `dist/assets`, où les déploiements accumulent d'anciens bundles
  hashés qui gonflaient/faisaient échouer l'installation du SW),
  icônes, manifest (jamais og-image/llms/manifeste agent). Aucun `sw.js` dans `client/dist` : le build de l'espace
  hébergé n'y accepte qu'un seul bundle JS. Tout déploiement change les
  octets de `/sw.js` : détection de mise à jour par le navigateur.
- Servi en `no-cache` par le standalone (comme le manifest) : aucun
  piège de version périmée. Assets hashés immuables un an.
- Enregistrement (`client/src/pwa.ts`, `shouldRegisterServiceWorker`) :
  standalone + contexte sécurisé + API présente + fenêtre de premier
  niveau. Scope `./` (`/sw.js` à la racine).
- Fetch : **GET même-origine uniquement**. Bypass total (jamais en
  cache) : `/actions`, `/ai/`, `/relay`, `/health`, `/docs`,
  `/vscode` — rooms, projet solo, préférences/TURN, proxy IA et
  documentation vivante ne transitent pas par le cache.
- Navigation : réseau d'abord **revalidé `no-cache`** (ADR-0045, jamais d'index périmé du cache HTTP), repli `index.html` précaché hors-ligne
  (le `?room=CODE` reste dans l'URL). Assets hashés : cache d'abord ;
  manifest/icônes à URL stable : stale-while-revalidate.
- Mise à jour propre et **forcée détectée** (ADR-0045) : le nouveau SW
  attend (`waiting`), l'éditeur affiche un bandeau « Nouvelle
  version, recharger » (purge de **tous** les caches de l'origine
  avant activation/rechargement, sans toucher IndexedDB/localStorage)
  / Plus tard, et l'entrée Help correspondante ; activation sur
  message `SKIP_WAITING` puis rechargement sur `controllerchange`.
  Vérification à l'ouverture, au retour de visibilité, au focus, au
  retour en ligne, puis toutes les 5 minutes. Activation : purge des
  anciens caches, `clients.claim()`. Version éditeur/importeur
  visible (statut, Help/À propos, Console) ; `/health` expose
  `frontBundle` (bundle servi + version SW).

## 4. Frame custom (`client/src/pwa.ts` + `App.tsx` + `theme.css`)

- Détection : `navigator.windowControlsOverlay.visible` ou
  `matchMedia("(display-mode: window-controls-overlay)")` ; géométrie
  suivie via `geometrychange` + `resize`. Installée :
  display-mode overlay/standalone/minimal-ui ou
  `navigator.standalone` (iOS) ; `fullscreen` seul (F11) ne prouve
  rien.
- **Activation manuelle Chromium** (retour Nicolas 2026-12-27, app
  installée : « Mais la frame est pas custom là ») : le manifest rend
  l'overlay possible, mais la fenêtre installée s'ouvre avec la barre
  de titre normale tant que l'utilisateur n'a pas cliqué le chevron ▾
  dans le coin de la fenêtre > « Masquer la barre de titre » (choix
  mémorisé par app côté navigateur). `pwa.ts` expose donc
  `overlaySupported` (API présente) et la synthèse `frameCustom` :
  `active` (overlay visible) / `available` (installée + API +
  `visible=false`) / `unsupported` (installée sans API) / `browser`
  (onglet). En `available` hors téléphone : bandeau bleu non intrusif
  sous la barre de menus (« Frame custom disponible : clique le
  chevron ▾ en haut à droite de la fenêtre, puis « Masquer la barre
  de titre »… », schéma chevron, lien guide), fermable — fermeture
  mémorisée en localStorage (`unity-vrc-frame-custom-hint-dismissed`,
  local uniquement), réaffichable via Help > « Frame custom
  disponible : l'activer (chevron ▾)… » (libellé Help selon l'état :
  active / available / installée / installer) et WebMCP
  `application_pwa` `action=frame_hint` (même fonction
  `showFrameCustomHint`, message clair dans les autres états).
  `status`/`get_editor_state.pwa` exposent `frameCustom` +
  `frameCustomHint` en `available`.
- **Barre de titre maison séparée** (ADR-0027, correction littérale
  de Nicolas : « la frame custom pour toi c'est la top bar de menu ?
  Pas du tout ! Il faut refaire la top bar avec le titre de l'app et
  tout ») : élément distinct **au-dessus de la barre de menus Unity,
  qui reste en dessous** (menus File/Edit/… directs, sans logo —
  le logo vit dans la barre de titre maison, le favicon et la doc —
  Projet :…).
  Logo 30 px, titre « Éditeur de map Unity WebXR VRChat » + sous-titre,
  projet/room à droite, fond sombre dégradé + liseré accent, 44 px,
  `app-region: drag`, contrôles `no-drag`.
  Affichage (`shouldShowCustomTitlebar({ overlayVisible, preview,
  isPhone })`, ADR-0028) : **uniquement frame système cachée**
  (`overlayVisible = true` : fixe sur la zone titlebar-area,
  `theme.css` `.pwa-titlebar-overlay`, `top/padding` depuis
  `env(titlebar-area-x/y/width/height)`, pleine largeur sous les
  boutons système, spacer `titlebarInsets.spacerHeight` dans le
  flux, marges inline depuis `getTitlebarAreaRect()`, boutons système
  réservés à droite Windows / à gauche macOS) ; **PWA installée sans
  overlay = pas de custom topbar** (bandeau chevron en `available`) ;
  **onglet navigateur = absente** (pas de fausse frame), sauf aperçu
  explicite ; téléphone = jamais.
  Dropdowns des menus décalés sous barre maison + barre de menus
  (`menuBarTop + 30`).
- **Aperçu de la frame custom** (Help en onglet / WebMCP
  `frame_preview`) : même barre de titre maison rendue en simulation
  overlay (rect façon Windows, 138 px réservés à droite, étiquette
  « Aperçu », bouton Quitter), session uniquement — permet de voir le
  résultat avant installation et de capturer/tester l'overlay
  simulé. En installée sans frame cachée, l'aperçu n'affiche rien et
  explique l'étape chevron (ADR-0028) ; frame cachée, il répond que
  la barre est déjà là.
- **Aucun bouton — □ ✕ maison** : l'API ne permet pas de minimiser/
  fermer honnêtement ; les boutons système restent dans le coin libre.
  Double-clic sur la zone draggable = agrandir/restaurer natif.
- `document.title` = projet (+ room) — barre des tâches, dock, onglet.
- Téléphone : jamais de barre maison (`shouldShowCustomTitlebar`
  exclut `isPhone`), barre spectateur inchangée.

## 5. Installation et fichiers ouverts

- `beforeinstallprompt` capturé (peut précéder `loadServerConfig`),
  déclenché uniquement en standalone via Help > Installer
  l'application… ; `appinstalled` met à jour l'état (« Application
  installée ✓ »). Invite indisponible (Firefox/Safari/refus) : message
  français avec le chemin manuel et le lien doc.
- `launchQueue` (file_handlers) : `.zip` → `openProjectZipFile`
  (confirmation avant remplacement), `.unity`/`.json` → `importFile`,
  même chemins que File > Open ; téléphone spectateur = refus clair ;
  extension inconnue = refus clair.

## 6. WebMCP (71 outils)

`application_pwa` (consequential) : `status` (état complet dont
`frameCustom`, lecture), `frame_hint` (réaffiche le bandeau
d'activation chevron, même fonction que Help), `frame_preview`
(bascule l'aperçu de la barre de titre maison), `install` (même
fonction que le menu Help), `check_update`, `apply_update` (refus
explicite si aucune mise à jour en attente).
`get_editor_state` expose aussi `pwa`. Compteur 70 → 71 partout
(AGENTS.md, agent-sync/verify, docs, specs).

## 7. Tests

- `bun client/test-pwa.ts` : manifest valide, icônes présentes,
  display modes, trois états frame custom simulés (frame cachée =
  topbar affichée / installée sans overlay = pas de topbar, bandeau
  chevron / onglet = absente, aperçu explicite) +
  fermeture mémorisée/réaffichage, enregistrement standalone
  uniquement, overlay simulé Windows/macOS (marges), routage
  fichiers, bypass cache (miroir
  pwa.ts ↔ sw.js), mise à jour sur accord, topbar unique, CSS
  app-region/env.
- `node server/test-standalone.mjs` : `/sw.js` et
  `/manifest.webmanifest` servis avec les bons types et `no-cache`.
- Non vérifiable ici : installation réelle et overlay réel
  (Chrome/Edge bureau + fenêtre installée) — à confirmer par
  Nicolas sur la production après déploiement.
