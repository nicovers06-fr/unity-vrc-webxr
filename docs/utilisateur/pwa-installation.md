# Installer l'application (PWA) et frame custom

L'éditeur peut s'**installer comme une vraie application** depuis la
production auto-hébergée
[unity-multi-vrc.nicovers06.fr](https://unity-multi-vrc.nicovers06.fr/) :
icône sur le bureau ou l'écran d'accueil, fenêtre propre sans barre
d'adresse, démarrage hors-ligne de l'interface.

La **frame custom** est une **vraie barre de titre maison, séparée**,
au-dessus de la barre de menus Unity (qui reste en dessous, inchangée) :
**logo, titre « Éditeur de map Unity WebXR VRChat », projet et room
courants**, liseré orange, zone draggable — comme une application
desktop complète. Elle ne s'affiche **que lorsque la frame système
est cachée** : tant qu'on ne cache pas la frame, pas de custom
topbar. Dans un **onglet navigateur, elle est absente** aussi (pas de
fausse frame dans un onglet — mais tu peux la prévisualiser via
**Help > Aperçu de la frame custom…**).

> **Tu ne vois pas la barre maison dans l'app installée ? Il reste
> une étape sur Chrome/Edge.** Le navigateur ouvre d'abord la fenêtre
> installée avec sa frame système affichée — et donc **sans custom
> topbar** : clique le **chevron ▾ en haut à droite de la fenêtre**,
> puis **« Masquer la barre de titre »**. La frame système disparaît
> et la barre maison apparaît à sa place. Le choix est **mémorisé
> pour l'application**. L'éditeur détecte cet état et affiche un
> bandeau bleu d'aide tant que ce n'est pas fait (voir plus bas).

> **Important** : l'installation se fait depuis la production
> auto-hébergée, **pas depuis l'espace Muse intégré** (fenêtre
> embarquée, non installable). Si tu es dans l'espace Muse, le menu
> **Help > Installer l'application…** ouvre la production dans un
> nouvel onglet pour toi.

## Installer sur PC (Chrome / Edge) — pas à pas

1. Ouvre [unity-multi-vrc.nicovers06.fr](https://unity-multi-vrc.nicovers06.fr/)
   dans **Chrome** ou **Edge** (bureau).
2. Clique le menu **Help** de l'éditeur, puis **Installer
   l'application…**. Tu peux aussi cliquer l'**icône d'installation**
   dans la barre d'adresse du navigateur (écran avec flèche, à droite).
3. Le navigateur affiche une confirmation : clique **Installer**.
4. L'application s'ouvre dans **sa propre fenêtre**. Une icône
   « Map VRChat » est ajoutée au bureau / menu Démarrer / Launchpad,
   et l'app peut être épinglée à la barre des tâches ou au dock.
5. À ce stade, la fenêtre a encore sa **frame système** et **pas de
   custom topbar** (c'est normal : tant qu'on ne cache pas la frame,
   la barre maison ne s'affiche pas). L'éditeur affiche un **bandeau
   bleu** d'aide en haut.
6. **Cache la frame système** (étape chevron, une seule fois) : clique
   le **chevron ▾ en haut à droite de la fenêtre** (à côté des
   boutons minimiser / agrandir / fermer), puis **« Masquer la barre
   de titre »**. La frame système disparaît et la **barre de titre
   maison apparaît à sa place** : **logo, titre « Éditeur de map
   Unity WebXR VRChat », projet et room**, liseré orange — et **en
   dessous, la barre de menus Unity inchangée** (File / Edit / Assets /
   GameObject / Component / Window / Multi / IA / Help). Les boutons
   système restent dans le coin (Windows : haut-droit ; macOS :
   haut-gauche — vrais boutons, aucun faux bouton maison).
   Chrome/Edge **mémorise ce choix pour l'application**. Le bandeau
   bleu peut être fermé avec **J'ai compris** (fermeture mémorisée
   sur ce navigateur) et réaffiché via **Help > Frame custom
   disponible : l'activer (chevron ▾)…**.
7. Pour **déplacer la fenêtre**, glisse une zone vide de la **barre de
   titre maison**. **Double-clic** dessus = agrandir / restaurer,
   comme une barre de titre classique. Pour revenir en arrière : même
   chevron ▾, puis **« Afficher la barre de titre »** (la frame
   système réapparaît et la custom topbar disparaît).

```
Fenêtre installée, frame système PAS encore cachée
(pas de custom topbar, bandeau bleu d'aide dans l'éditeur) :

┌──────────────────────────────────────────────────────────┐
│ Map VRChat                        [ ▾ ]  [ — ] [ □ ] [ ✕ ] │ ← frame système
├──────────────────────────────────────────────────────────┤
│ File  Edit  Assets  …  Help            Projet : …  Solo  │ ← barre de menus (sans logo)
│ …                                                        │
└──────────────────────────────────────────────────────────┘
                              ↑
              1. clique ce chevron ▾
              2. puis « Masquer la barre de titre »

Après : la frame système disparaît, la barre de titre maison
apparaît à sa place en haut de la fenêtre (logo, titre de l'app,
projet/room, boutons système dans le coin), la barre de menus
reste en dessous, inchangée.
```

Le menu Help te dit où tu en es : **« Application installée ✓ — frame
custom active »** (frame cachée, custom topbar affichée), **« Frame
custom disponible : l'activer (chevron ▾)… »** (frame encore
affichée, pas de topbar : il reste l'étape 6), ou **« Application
installée ✓ »** (navigateur sans overlay : frame système impossible
à cacher, donc pas de custom topbar, voir ci-dessous).

## Installer sur téléphone / tablette — pas à pas

1. Ouvre [unity-multi-vrc.nicovers06.fr](https://unity-multi-vrc.nicovers06.fr/)
   dans le navigateur du téléphone ou de la tablette.
2. **Android (Chrome)** : menu ⋮ du navigateur > **Installer
   l'application** (ou « Ajouter à l'écran d'accueil »), puis
   **Installer**.
3. **iPhone / iPad (Safari)** : bouton **Partager** > **Sur l'écran
   d'accueil** > **Ajouter**.
4. Lance l'app depuis son icône : elle s'ouvre **en plein écran**,
   sans barre d'adresse. Sur **téléphone**, le mode spectateur est
   inchangé (vue 3D seule, Play tactile, aucun panneau) ; sur
   **tablette** (768 px et plus), tu gardes l'éditeur complet.

## Firefox et Safari (bureau)

Ces navigateurs ne supportent pas le Window Controls Overlay : la
frame système ne peut pas être cachée, donc **pas de custom topbar**
dans l'app installée (tant qu'on ne cache pas la frame, on ne
l'affiche pas) :

- **Firefox** : pas d'installation PWA bureau comparable ; utilise
  l'éditeur dans un onglet, ou crée un raccourci bureau. La fenêtre
  reste classique, tout le reste (menus, rooms, VR) fonctionne.
- **Safari macOS** : Fichier > **Ajouter au Dock** crée une app web
  dans sa fenêtre classique, sans custom topbar.

Dans tous les cas, aucun faux bouton de fenêtre n'est dessiné : seuls
les vrais boutons du système ferment/minimisent la fenêtre.

## Hors-ligne : ce qui marche, ce qui ne marche pas

Un **service worker** met en cache l'interface (page, code, icônes)
pour que l'application **démarre hors-ligne** et s'ouvre vite.

- ✅ Hors-ligne : l'interface s'affiche, tu peux regarder ton projet
  solo déjà chargé et préparer une map.
- ❌ Hors-ligne : les **rooms** (créer/rejoindre/synchroniser), le
  **vocal**, l'**agent IA** serveur et la sauvegarde serveur exigent
  le réseau. Dès que la connexion revient, tout repart.
- 🔒 **Aucune donnée de room, aucun pseudo, aucun secret** (relais,
  TURN, clé IA) n'est mis en cache : seules l'interface et ses images
  le sont.

## Mises à jour

Quand une nouvelle version est déployée, l'application la détecte et
affiche un bandeau vert **« Nouvelle version de l'application
disponible »** avec deux choix :

- **Mettre à jour et recharger** : active la nouvelle version tout de
  suite (pense à sauvegarder ton projet avant, Ctrl+S) ;
- **Plus tard** : tu continues sur la version actuelle, le bandeau se
  ferme ; la mise à jour reste proposée dans **Help > Mettre à jour
  l'application…**.

Rien n'est jamais remplacé sans ton accord, et tu ne peux pas rester
piégé sur une vieille version : la vérification se fait à chaque
ouverture et toutes les heures.

## Ouvrir un fichier avec l'application installée

Une fois installée (Chrome/Edge), l'application sait ouvrir :

- un **projet `.zip`** (export VRChat/Unity) — confirmation demandée
  avant de remplacer le projet courant, comme File > Open Project… ;
- une **scène `.unity`** (YAML texte) ou **`.json`** — comme
  File > Open Scene….

Double-clique le fichier et choisis « Map VRChat », ou glisse-le sur
l'icône de l'app. Sur téléphone, le fichier est refusé avec un message
clair : le téléphone est spectateur, l'édition se fait sur tablette
ou PC.

## Raccourcis de l'application

Clic droit sur l'icône installée (barre des tâches / dock) :
**Ouvrir l'éditeur**, **Documentation**, **Scripts dans VSCode**.

## Dépannage installation

- **« Installer l'application… » répond que l'invite est
  indisponible** : le navigateur a déjà proposé l'installation et elle
  a été refusée, ou il ne la supporte pas (Firefox/Safari). Utilise le
  menu du navigateur (icône d'installation dans la barre d'adresse,
  ou « Ajouter à l'écran d'accueil »), ou réessaie après quelques
  visites.
- **« Ça fait juste disparaître la frame d'origine »** : après le
  chevron ▾, la barre système disparaît mais aucune barre maison
  n'apparaît. La vraie frame custom doit occuper le haut de la
  fenêtre : logo, titre « Éditeur de map Unity WebXR VRChat »,
  projet/room, liseré orange, **au-dessus de la barre de menus**.
  Ferme complètement l'app puis rouvre-la (la nouvelle version de
  l'interface se charge, bandeau de mise à jour si proposé). En
  onglet navigateur, compare avec **Help > Aperçu de la frame
  custom…**, qui affiche la même barre en simulation. Si l'aperçu est
  correct mais pas la fenêtre installée, réactive via le chevron ▾
  (« Afficher » puis « Masquer la barre de titre »), ou
  désinstalle/réinstalle l'app.
- **La frame n'est pas custom dans l'app installée** : si la frame
  système est encore affichée, c'est normal qu'il n'y ait **pas de
  custom topbar** (tant qu'on ne cache pas la frame, on ne l'affiche
  pas) — clique le **chevron ▾ en haut à droite de la fenêtre**, puis
  **« Masquer la barre de titre »** (choix mémorisé par app) ; bandeau
  bleu réaffichable via **Help > Frame custom disponible : l'activer
  (chevron ▾)…**. Si le chevron n'existe pas : vérifie que tu es bien
  dans la **fenêtre installée** (en onglet navigateur la topbar est
  absente par design — aperçu via Help), sur **Chrome ou Edge
  bureau** à jour, app installée depuis la production après la mise
  en place de la PWA ; sinon désinstalle puis réinstalle l'app (tes
  projets vivent côté serveur), puis refais l'étape chevron. Sur
  Firefox/Safari et sur mobile, pas de custom topbar (frame
  impossible à cacher / téléphone spectateur), c'est normal.
- **L'app installée semble périmée** : ferme-la complètement puis
  rouvre-la ; si un bandeau de mise à jour apparaît, clique **Mettre
  à jour et recharger**. En dernier recours, désinstalle l'app
  (clic droit sur l'icône > Désinstaller) puis réinstalle-la : tes
  projets solo et rooms vivent côté serveur, pas dans l'app.
- **Désinstaller** : clic droit sur l'icône > Désinstaller (Windows),
  ou glisser l'app à la corbeille (macOS), ou appui long > Désinstaller
  (mobile). Aucun projet n'est perdu.
