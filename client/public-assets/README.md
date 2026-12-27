# Assets publics du logo (base64 texte)

Logo officiel (variante 2 : cube low-poly, casque VR, trois avatars
boule-à-2-yeux en orbite) en **version fond transparent** (détourée,
recadrée au contenu), décliné en favicon, apple-touch-icon, icônes du
manifest et logo de la barre de menus / de la doc — tous avec canal
alpha. Seule l'image Open Graph 1200×630 garde un fond sombre composé
`#18141c` avec le logo transparent posé dessus (les plateformes
sociales gèrent mal la transparence) (ADR-0017).

Ces images sont stockées **en base64 dans des fichiers texte**
(`*.png.b64`, lignes de 76 caractères), jamais en PNG binaire dans le
repo : l'outil de push GitHub ne transporte que du texte UTF-8 et
refuse les binaires. `client/build.mjs` les décode au build et écrit
les vrais PNG dans `client/dist/` (racine : URLs stables
`/favicon.png`, `/logo.png`, `/og-image.png`… pour le standalone et
les scrapers Open Graph ; et `dist/assets/` : chemins relatifs de
l'éditeur, servis aussi dans l'espace hébergé). Le bundle de
production contient donc les PNG décodés, servis en `image/png`.

`icon-512.png.b64` sert à la fois d'icône manifest 512×512 et de
`logo.png` (même image 512×512, stockée une seule fois).

Régénérer une déclinaison depuis un PNG source :

```sh
base64 -w 76 nouveau.png > client/public-assets/favicon.png.b64
```

Vérifier un décodage :

```sh
base64 -d client/public-assets/og-image.png.b64 > /tmp/og-image.png
file /tmp/og-image.png   # PNG image data, 1200 x 630
```
