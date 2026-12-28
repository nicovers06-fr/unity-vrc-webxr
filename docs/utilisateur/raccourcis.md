# Raccourcis clavier et souris

Les raccourcis suivent ceux d'Unity. Ils sont inactifs pendant que tu écris dans un champ (nom, pseudo, code de room, script…) : taper un « w » dans un nom ne change pas d'outil.

## Outils et édition

| Raccourci | Action |
| --- | --- |
| **Q** | Hand Tool (Main) : glisser pour déplacer la vue (pan) |
| **W** | Move Tool : déplacer l'objet sélectionné au gizmo |
| **E** | Rotate Tool : tourner |
| **R** | Scale Tool : redimensionner |
| **F** | Cadrer la sélection ; sans sélection, cadrer toute la map |
| **Ctrl+O** | Open Project… : ouvrir un projet VRChat/Unity en `.zip` (ou glisser-déposer le `.zip` directement sur la vue Scene, dropzone géante) |
| **Ctrl+D** | Duplicate (objet + enfants, décalé de 0,6 m en X) |
| **Suppr** (ou Retour arrière) | Delete (objet + enfants, annulable) |
| **Ctrl+Shift+N** | Create Empty |
| **F2** (menu contextuel Hierarchy) | Rename |
| **Échap** | Fermer les menus et désélectionner |

## Zones de l'éditeur

| Geste | Action |
| --- | --- |
| **Petit bouton détaché d'un panneau** (desktop/tablette) | Fermer/rouvrir le panneau gauche/droite (bouton vertical) ou du bas (bouton horizontal) en swipe ; visible panneau fermé, réouverture à la taille précédente, état local |
| **Glisser le bord d'une zone** (souris/tactile) | Redimensionner Hierarchy, Inspector, panneau du bas, arbre Project, liste Scripts (desktop/tablette ; sur téléphone, aucun panneau, vue 3D seule en spectateur) |
| **Double-clic sur un bord** | Réinitialiser la taille de cette zone |
| **Bord focalisé + flèches** | Ajuster la taille au clavier (Maj = pas plus grand) |
| **Bord focalisé + PageUp/PageDown** | Grand pas |
| **Bord focalisé + Origine** | Taille par défaut de la zone |
| **Glisser un onglet** (souris/tactile) | Déplacer l'onglet dans une autre zone (gauche/centre/droite/bas) ou le réordonner dans sa zone |
| **Glisser dans la Hierarchy** (souris, tactile par la poignée ⠿) | Haut/bas d'une ligne = réordonner, milieu = déposer sur un objet (enfant), nom de scène/zone vide = racine ; Échap annule, position monde conservée |
| **Ligne Hierarchy + Alt+↑/↓** | Réordonner parmi les frères |
| **Ligne Hierarchy + Alt+→ / Alt+←** | Parenter sous l'objet au-dessus / déparenter d'un niveau |
| **Onglet focalisé + Alt+←/→** | Réordonner l'onglet dans sa zone |
| **Onglet focalisé + Alt+↑/↓** | Déplacer l'onglet vers la zone précédente/suivante |

Tailles, docking des onglets et panneaux ouverts/fermés sont strictement locaux à ton navigateur : jamais synchronisés avec les autres créateurs d'une room. **Window > Réinitialiser la disposition (locale)** remet toutes les zones et les onglets par défaut, sans onglet IA (il ne réapparaît que via le toggle **IA > Afficher le panneau IA**, agent activé). Chaque contenu d'onglet est responsive : trop étroit pour son contenu horizontal, il passe en mode vertical (empilé) selon la largeur de sa zone.

## Projet

| Raccourci | Action |
| --- | --- |
| **Ctrl+S** | Save : sauvegarder le projet (propriétaire) |
| **Ctrl+Z** | Undo |
| **Ctrl+Y** ou **Ctrl+Shift+Z** | Redo |

Sur macOS, **Cmd** remplace Ctrl pour ces raccourcis.

## Caméra de la vue Scene

| Geste | Action |
| --- | --- |
| **Alt + glisser gauche** | Orbiter autour du point focal |
| **Boussole (haut à droite de la vue Scene)** | Axes X rouge / Y vert / Z bleu façon Unity suivant la caméra : clic sur un axe = vue alignée (face/dos/droite/gauche/dessus/dessous), clic au centre = bascule perspective/orthographique, glisser = orbiter — sans molette ni clic milieu, boutons accessibles au clavier ; desktop/tablette en édition uniquement (pas sur téléphone spectateur, ni en Play/Game) |
| **Molette** / pincement trackpad | Zoom avant / arrière (vers le curseur) |
| **Alt + glisser droit** | Zoom |
| **Boutons +/−** (bas à droite de la vue) | Zoom sans molette, appui maintenu accepté |
| **Touches + / −** | Zoom sans molette |
| **Outil Main (Q) + glisser gauche** | Pan (déplacer la vue), sans clic milieu |
| **Clic milieu glissé** | Pan, si ta souris a un clic milieu |
| **Clic droit maintenu + WASD/QE** | Vol dans la Scene : W/A/S/D avancer/gauche/reculer/droite, Q bas, E haut, Shift rapide |
| **Clic gauche** | Sélectionner l'objet pointé (vide = désélectionner) |
| **Tactile : 1 doigt** | Orbiter ; tap = sélection |
| **Tactile : 2 doigts** | Pincement zoom + pan |

> Pas de molette, pas de clic milieu ? Tout reste faisable : boutons +/− ou touches +/− pour zoomer, outil Main (Q) pour le pan, Alt + glisser pour orbiter et zoomer, clic droit + WASD/QE pour voler. La molette et le clic milieu restent supportés quand ils existent.

Pendant le vol au clic droit, les touches Q/W/E/R servent au déplacement et ne changent pas d'outil : relâche le clic droit pour retrouver les raccourcis d'outils.

## Play

| Contrôle | Action |
| --- | --- |
| **WASD / ZQSD** | Marcher avec ton avatar |
| **Glisser la souris** | Regarder autour |
| **Espace** | Sauter |
| **Shift** | Courir |
| **Clic gauche sur un objet interactif** | Déclencher sa fonction (méthode clic ; texte d'interaction affiché en visant) |
| **Touche réglée sur l'objet** (défaut E) | Déclencher en visant, si sa méthode est « touche clavier » |

La méthode d'interaction (clic, proximité, touche, regard), la fonction appelée, le texte, la distance et la touche se règlent par objet dans l'Inspector, section Udon Behaviour. En Play, les raccourcis d'édition (outils, suppression…) sont désactivés ; Ctrl+S, Undo/Redo et Duplicate restent actifs. Stop restaure la scène d'avant Play.

## VR (manettes Quest)

| Contrôle | Action |
| --- | --- |
| Gâchette | Sélectionner l'objet pointé (en Play : interagir avec l'objet visé) |
| Grip maintenu | Saisir et déplacer l'objet pointé |
| Stick gauche | Se déplacer selon le regard |
| Stick droit ← → | Snap turn 30° |
| Stick droit ↑ ↓ | Monter / descendre |
| A / X | Dupliquer, ou créer un cube devant soi |
| B / Y | Supprimer la sélection |
| Clic stick gauche | Undo |
| Clic stick droit | Afficher / masquer l'aide |

Détail dans [VR sur Quest](vr-quest.md).
