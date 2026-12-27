# Spec 10 — PWA installable et frame custom (Window Controls Overlay)

> Document interne (repo uniquement, jamais servi sur le web — ADR-0012).
> Décision : [ADR-0026](../adr/0026-pwa-frame-custom-window-controls-overlay.md).
> Doc utilisateur : `docs/utilisateur/pwa-installation.md` (`/docs/pwa-installation`).

## 1. Périmètre

- Installation et service worker : **production auto-hébergée
  (standalone) uniquement**. Dans l'espace Muse hébergé (iframe, URL
  interne non partageable), aucun service worker n'est enregistré et
  Help > Installer l'application… explique d'installer depuis la
  production en l'ouvrant (message clair, pas de lien mort).
- Frame custom quand **Window Controls Overlay** est actif
  (Chrome/Edge bureau, app installée) ; replis : fenêtre classique
  (Firefox/Safari/onglet), plein écran mobile avec mode téléphone
  spectateur inchangé (ADR-0020).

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
  page, bundles hashés, icônes, manifest (jamais og-image/llms/manifeste
  agent). Aucun `sw.js` dans `client/dist` : le build de l'espace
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
- Navigation : réseau d'abord, repli `index.html` précaché hors-ligne
  (le `?room=CODE` reste dans l'URL). Assets hashés : cache d'abord ;
  manifest/icônes à URL stable : stale-while-revalidate.
- Mise à jour propre : le nouveau SW attend (`waiting`), l'éditeur
  affiche un bandeau « Nouvelle version… » (Mettre à jour et
  recharger / Plus tard) et l'entrée Help correspondante ; activation
  sur message `SKIP_WAITING` puis rechargement sur
  `controllerchange`. Vérification à l'ouverture, toutes les heures et
  au retour de visibilité. Activation : purge des anciens caches,
  `clients.claim()`.

## 4. Frame custom (`client/src/pwa.ts` + `App.tsx` + `theme.css`)

- Détection : `navigator.windowControlsOverlay.visible` ou
  `matchMedia("(display-mode: window-controls-overlay)")` ; géométrie
  suivie via `geometrychange` + `resize`. Installée :
  display-mode overlay/standalone/minimal-ui ou
  `navigator.standalone` (iOS) ; `fullscreen` seul (F11) ne prouve
  rien.
- La **barre de menus Unity existante** devient la barre de titre (une
  seule topbar, aucun doublon) : classe `pwa-titlebar`
  (`app-region: drag`, contrôles `no-drag`), hauteur et marges depuis
  `getTitlebarAreaRect()` via `titlebarInsets()` — place réservée aux
  boutons système à droite (Windows) ou à gauche (macOS), repli CSS
  `env(titlebar-area-*)`. Dropdowns des menus décalés à la hauteur de
  titre réelle.
- **Aucun bouton — □ ✕ maison** : l'API ne permet pas de minimiser/
  fermer honnêtement ; les boutons système restent dans le coin libre.
  Double-clic sur la zone draggable = agrandir/restaurer natif.
- `document.title` = projet (+ room) — barre des tâches, dock, onglet.
- Téléphone : jamais de frame custom (`overlayVisible && !isPhone`),
  barre spectateur inchangée.

## 5. Installation et fichiers ouverts

- `beforeinstallprompt` capturé (peut précéder `loadWorkspace`),
  déclenché uniquement en standalone via Help > Installer
  l'application… ; `appinstalled` met à jour l'état (« Application
  installée ✓ »). Invite indisponible (Firefox/Safari/refus) : message
  français avec le chemin manuel et le lien doc.
- `launchQueue` (file_handlers) : `.zip` → `openProjectZipFile`
  (confirmation avant remplacement), `.unity`/`.json` → `importFile`,
  même chemins que File > Open ; téléphone spectateur = refus clair ;
  extension inconnue = refus clair.

## 6. WebMCP (71 outils)

`application_pwa` (consequential) : `status` (état complet, lecture),
`install` (même fonction que le menu Help), `check_update`,
`apply_update` (refus explicite si aucune mise à jour en attente).
`get_editor_state` expose aussi `pwa`. Compteur 70 → 71 partout
(AGENTS.md, agent-sync/verify, docs, specs).

## 7. Tests

- `bun client/test-pwa.ts` : manifest valide, icônes présentes,
  display modes, enregistrement standalone uniquement, overlay simulé
  Windows/macOS (marges), routage fichiers, bypass cache (miroir
  pwa.ts ↔ sw.js), mise à jour sur accord, topbar unique, CSS
  app-region/env.
- `node server/test-standalone.mjs` : `/sw.js` et
  `/manifest.webmanifest` servis avec les bons types et `no-cache`.
- Non vérifiable ici : installation réelle et overlay réel
  (Chrome/Edge bureau + fenêtre installée) — à confirmer par
  Nicolas sur la production après déploiement.
