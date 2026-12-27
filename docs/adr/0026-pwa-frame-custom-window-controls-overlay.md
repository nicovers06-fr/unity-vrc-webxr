# ADR-0026 — PWA installable et frame custom (Window Controls Overlay)

Statut : Accepté (2026-12-27, demande explicite de Nicolas : « Oui,
fais la PWA avec frame custom »). Point 4 (barre de menus en barre
de titre) remplacé par [ADR-0027](0027-frame-custom-barre-titre-separee.md)
(barre de titre maison séparée, au-dessus des menus).

## Contexte

L'éditeur de production (standalone, unity-multi-vrc.nicovers06.fr)
avait déjà un manifest minimal et les icônes du logo (ADR-0017), mais
pas de service worker, pas d'invite d'installation dans l'UI et la
barre de titre système du navigateur en fenêtre installée. Nicolas
demande une PWA où « on refait complètement la frame custom », en
connaissance des limites annoncées : Chrome/Edge bureau pour
l'overlay, boutons système conservés dans le coin, mobile plein écran,
Firefox/Safari en fenêtre classique, et rien d'installable depuis
l'iframe de l'espace Muse hébergé.

## Décision

1. **Manifest installable complet** (`client/public-assets/manifest.webmanifest`) :
   `display_override: ["window-controls-overlay", "standalone"]`,
   icônes existantes, thème/fond, shortcuts (éditeur, docs, VSCode),
   `file_handlers` (.zip projet, .unity/.json scène — mêmes chemins
   d'import que File > Open, confirmation conservée),
   `launch_handler: focus-existing`. Pas de `protocol_handlers` (le
   lien https de room suffit, ADR-0022), pas de screenshots inventées.
2. **Service worker d'interface uniquement**
   (`server/pwa-sw.mjs`, généré et servi dynamiquement en `/sw.js` par
   le standalone — aucun sw.js dans le dist, dont le build de l'espace
   hébergé n'accepte qu'un seul bundle JS) : démarrage hors-ligne de l'UI, **jamais** de cache pour
   `/actions`, `/ai/`, `/relay`, `/health`, `/docs`, `/vscode` (rooms,
   secrets, données vivantes). Mise à jour proposée par bandeau,
   activation sur accord (`SKIP_WAITING`), `sw.js`/manifest servis en
   `no-cache` : aucun piège de version périmée.
3. **Enregistrement standalone uniquement** (`client/src/pwa.ts`) :
   serveur auto-hébergé + contexte sécurisé + premier niveau. Dans
   l'espace Muse, Help > Installer l'application… explique et ouvre
   la production (pas de lien mort, pas d'invite impossible).
4. **Frame custom = barre de menus Unity** quand l'overlay est actif :
   `app-region: drag` sur la zone vide, `no-drag` sur les contrôles,
   hauteur/marges depuis `getTitlebarAreaRect()` (place réservée aux
   boutons système, repli `env(titlebar-area-*)`). **Aucun faux bouton
   — □ ✕ maison** : l'API ne le permet pas honnêtement, on compose
   avec les boutons de l'OS. Une seule topbar, jamais de doublon ;
   téléphone spectateur inchangé (ADR-0020).
5. **Parité WebMCP** : outil `application_pwa` (71 outils) appelant les
   mêmes fonctions que le menu Help ; état PWA dans `get_editor_state`.

## Conséquences

- Chrome/Edge bureau : app installée sans barre de titre système,
  menus Unity en barre de titre, déplacement/double-clic natifs,
  ouverture de fichiers depuis l'OS, démarrage hors-ligne de l'UI.
- Firefox/Safari/onglet : fenêtre classique, éditeur inchangé ;
  mobile installé : plein écran, spectateur téléphone inchangé.
- Le cache ne contient que l'interface : rooms, vocal et IA exigent
  toujours le réseau, aucun secret en cache.
- Chaque déploiement change `sw.js` (hash de build) : mise à jour
  détectée, proposée, jamais imposée en pleine édition.

## Alternatives envisagées

- **Boutons — □ ✕ maison** : rejetés, `window.close()`/minimisation ne
  sont pas disponibles honnêtement pour une PWA ; un faux fermer qui
  ne ferme pas est pire que les boutons système.
- **Frame custom aussi dans l'espace Muse** : impossible (iframe,
  pas d'installation, pas d'overlay) — message clair à la place.
- **Cache des réponses API pour un vrai hors-ligne rooms** : rejeté,
  données vivantes et secrets (TURN, préférences) ne vont pas en cache.
- **Electron/Tauri** : hors périmètre, la PWA couvre le besoin sans
  binaire à distribuer.

Spec : [10-pwa-frame-custom.md](../specs/10-pwa-frame-custom.md).
