# ADR-0017 — Logo officiel (variante 2), méta-données et Open Graph

Statut : accepté (demande du propriétaire, 2026-12-27).

## Contexte

Le propriétaire a fait générer trois variantes de logo inspirées de
celui de Unity, intégrant le côté multi-créateurs et le côté VR, puis
choisi la **2e variante** : cube low-poly plein, casque VR posé dessus,
trois avatars « boule-à-2-yeux » (cyan, orange, violet) en orbite sur
fond sombre `#18141c` — remplacé le même jour, à sa demande, par la
**version fond transparent** (détourée, recadrée au contenu) dans
toute l'application. Il demande son intégration à l'application
(favicon, en-tête de l'éditeur, README du repo, page d'accueil de la
documentation `/docs`) et, à partir de ce logo, les méta-données et
Open Graph complets.

## Décision

- **Assets du logo en base64 texte, aucun PNG binaire dans le repo**
  (addendum 2026-12-27 : l'outil de push GitHub ne transporte que du
  texte UTF-8 et refusait les PNG — « snapshot file
  client/public/apple-touch-icon.png is not UTF-8 »). Déclinaisons
  depuis la source 1600×1600 stockées dans `client/public-assets/`
  en `*.png.b64` (favicon 64/32, apple-touch-icon 180, icônes
  manifest 192/512 — tous régénérés depuis la source transparente
  1141×1226 avec canal alpha, centrés dans leur carré — et
  `og-image.png` 1200×630 dédiée : logo + nom de l'application sur
  fond sombre composé `#18141c`, seule déclinaison opaque car les
  plateformes sociales gèrent mal la transparence) plus
  `manifest.webmanifest` (texte) ;
  `icon-512.png.b64` sert aussi de `logo.png` (même image 512×512,
  stockée une fois, en-tête de la documentation et barre de menus).
  Le README du repo référence le logo par son URL de production
  `https://unity-multi-vrc.nicovers06.fr/logo.png`, pas par un
  fichier binaire du repo.
- **Décodage au build, URLs stables inchangées** : `client/build.mjs`
  décode les `.b64` après le build Bun (signature PNG vérifiée, échec
  du build si corrompu) et écrit les vrais PNG à la racine de
  `client/dist/` (`/favicon.png`, `/logo.png`, `/og-image.png`… pour
  le standalone, `/docs` et les scrapers) **et** dans `dist/assets/`
  (chemins relatifs `./assets/…` de l'éditeur, servis aussi dans
  l'espace hébergé qui ne sert que `assets/`) ; le manifest suit le
  même double emplacement (icônes `./icon-*.png`, scope `../`,
  valables depuis les deux). Le bundle de production contient donc
  les PNG décodés, servis en `image/png` par le standalone (type
  `application/manifest+json` pour `.webmanifest`). Les href
  favicon/apple-touch-icon/manifest de `client/index.html` sont des
  placeholders `data:` réécrits par le build en `./assets/…` (Bun
  refuse de bundler un href vers un fichier absent des sources).
  La barre de menus affiche le logo en 22 px façon Unity via
  `./assets/logo.png`. Aucune dépendance ni génération au runtime.
- **Méta-données complètes** dans `client/index.html` (éditeur) et dans
  les pages `/docs` rendues par `server/docs.mjs` : `title`,
  `description`, `theme-color` `#18141c` (fond sombre du logo),
  favicon + apple-touch-icon + manifest (name, short_name « Map
  VRChat », icons 192/512, theme/background `#18141c`, display
  standalone), Open Graph (`og:title`, `og:description`, `og:type`
  website, `og:site_name`, `og:url`, `og:image` + type/dimensions/alt,
  `og:locale` fr_FR) et Twitter Card (`summary_large_image`, title,
  description, image, alt).
- **URLs** : chemins relatifs propres pour favicon/manifest dans
  l'éditeur (espace hébergé comme standalone) ; URLs absolues sur
  `https://unity-multi-vrc.nicovers06.fr` pour `og:url`/`og:image`/
  `twitter:image`, comme l'exigent les scrapers sociaux (la production
  est la référence canonique, y compris depuis l'espace hébergé). Les
  pages `/docs` (standalone uniquement) pointent favicon/logo en
  absolu même origine (`/favicon.png`, `/logo.png`) et leur `og:url`
  sur l'URL de production de la page.
- **Vérification** : `server/test-standalone.mjs` contrôle les balises
  servies sur `/` et `/docs` et le 200 (PNG/manifest) de chaque asset
  public ; contrôle manuel par curl du HTML et de l'image OG en
  standalone local.

## Conséquences

- Partager le lien de production (éditeur ou documentation) affiche une
  carte riche avec le logo ; l'onglet du navigateur et l'écran
  d'accueil mobile montrent le logo officiel.
- Aucun fichier binaire n'est nécessaire dans l'export du repo (hors
  `icon.webp` préexistant de l'espace, exclu du push) : toute
  régénération des déclinaisons se fait hors runtime depuis la source
  choisie, puis `base64 -w 76` vers `client/public-assets/` (voir son
  README).
- Specs/ADR restent hors web (ADR-0012) : seuls l'éditeur et la
  documentation utilisateur portent les méta-données.
