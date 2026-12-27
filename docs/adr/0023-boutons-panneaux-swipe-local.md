# ADR-0023 — Boutons détachés de fermeture des panneaux (swipe), état local

Statut : Accepté (2026-12-27).

## Contexte

Demande du propriétaire : « En mode desktop/tablette, met des petits boutons verticaux légèrement séparé des panneaux de gauche et de droite et horizontale pour le panneau du bas qui permettront de fermer les panneaux avec une animation de swipe ! C'est mêmes boutons resteront visibles en mode fermés pour pouvoir les re ouvrir ».

Jusque-là, masquer un panneau passait uniquement par le menu Window (sans animation, sans persistance : tout revenait ouvert au rechargement). Les tailles des zones et le docking des onglets sont déjà strictement locaux à chaque navigateur (`client/src/layout.ts`, `localStorage`, jamais synchronisés avec la room) ; le téléphone spectateur n'a aucun panneau (ADR-0020) et ne doit pas changer.

## Décision

**Un petit bouton détaché par panneau** (gauche, droite, bas), desktop/tablette uniquement :

- **Forme et place** : bouton vertical (22×72 px) pour les panneaux gauche/droite, horizontal (72×22 px) pour le panneau du bas, séparé du panneau de 6 px quand il est ouvert (il flotte sur le bord de la vue 3D, centré sur la hauteur/largeur utile), collé au bord de l'écran (6 px) quand le panneau est fermé. Il **reste toujours visible** pour rouvrir, avec un chevron pointant dans le sens du swipe. Masqué si la zone est vide (aucun onglet docké : rien à fermer) et pendant un drag d'onglet (les bandes de dépôt du docking doivent rester atteignables).
- **Animation swipe** (~280 ms) : à la fermeture, le contenu du panneau glisse vers son bord (gauche → gauche, droite → droite, bas → bas) pendant que la grille se replie (transition `grid-template-columns/rows`, active uniquement pendant l'animation pour ne pas freiner le redimensionnement par drag) ; le bouton suit le bord. Ouverture = animation inverse. Le contenu garde sa taille figée pendant le glissement (pas d'écrasement), le panneau fermé est démonté à la fin de l'animation (zone réduite au seul bouton). `prefers-reduced-motion` : bascule instantanée, sans animation.
- **État strictement local** : ouvert/fermé par zone dans le modèle pur `layout.ts` (`PanelVisibility`, clé `localStorage` `unity-vrc-editor-panels-v1`, réparation des valeurs illisibles, défauts ouverts), au même titre que les tailles et le docking : jamais dans le projet solo, le projet d'une room, les ops P2P ni le snapshot serveur ; fermer ses panneaux ne change jamais l'écran des autres créateurs, et chacun retrouve son état au rechargement.
- **Compatibilité** : fermer/rouvrir ne touche ni la taille mémorisée (réouverture à la taille précédente, séparateurs de redimensionnement inchangés, masqués pendant le swipe) ni le docking (onglets et onglet actif conservés ; activer/déplacer un onglet vers une zone fermée la rouvre avec le même swipe ; zone vide repliée et bande de dépôt pendant le drag inchangées). Le menu Window (Hierarchy / Inspector / Project / Console), WebMCP `set_editor_view` (`showHierarchy`/`showInspector`/`showBottom`) et Window > Réinitialiser la disposition passent par le même chemin animé et persisté ; le reset rouvre les trois panneaux.
- **Accessibilité** : vrais boutons (clavier Entrée/Espace, focus visible), `aria-expanded`, `aria-controls` vers la zone, libellé « Fermer/Ouvrir le panneau gauche/droite/bas (onglet actif) », panneau en fermeture retiré de l'arbre d'accessibilité.
- **Téléphone inchangé** : la grille et les boutons n'existent pas en mode téléphone spectateur (< 768 px, ADR-0020 ; media query de garde en plus dans `theme.css`) ; tablette (≥ 768 px) = PC, boutons compris.

## Correctif ghosting (2026-12-27, même jour)

Bug signalé par le propriétaire sur production : panneaux « doublés » — Hierarchy dédoublée à gauche, contenu Inspector superposé à l'onglet VRChat SDK à droite, Project/Scripts/Room superposés en bas. **Cause racine** : la section de chaque zone (`renderDockZone`) et son bouton toggle (`renderPanelToggle`) partageaient la même clé React `key={zone}` (`left`/`right`/`bottom`) alors qu'ils sont frères dans la grille — réconciliation cassée, les anciennes sections n'étaient jamais démontées et s'accumulaient à chaque rendu (DOM mesuré en reproduction : 13 zones, Hierarchy ×4, Inspector/Project ×4 ; le centre, sans bouton toggle, restait unique). Correctif : clés namespacées `dock-zone-*` / `panel-toggle-*` (et clés sur les séparateurs de grille). Durcissement associé dans `theme.css` : `will-change` uniquement pendant l'animation swipe (jamais permanent sur `.panel-swipe-inner`), fond opaque `var(--panel)` sur `.panel-swipe-inner` et `.dock-content`. Non-régression : `client/test-layout.ts` §7 (une instance par zone, seul l'onglet actif rendu, clés namespacées, pas de will-change permanent, fond opaque) + comptage DOM en navigateur (4 zones, 4 contenus).

## Conséquences

- La vue 3D peut occuper tout l'écran sur desktop/tablette (trois panneaux fermés) sans perdre l'accès aux panneaux : trois petits boutons aux bords suffisent à les rouvrir, à leur taille précédente.
- Un panneau fermé au rechargement reste fermé (préférence locale) ; Window > Réinitialiser la disposition (locale) rouvre tout.
- Vérification : `client/test-layout.ts` §6 (défauts, bascule, persistance A/B, réparation, taille conservée, 0 op en room) + probe navigateur desktop (fermer/rouvrir chaque panneau, animation et bouton visibles fermé, persistance au rechargement) et téléphone (aucun bouton, vue 3D seule).

## Alternatives envisagées

- Boutons intégrés dans l'en-tête de chaque panneau : invisibles une fois le panneau fermé, contraires à la demande (bouton détaché, visible fermé).
- Panneau fermé réduit à une bande d'onglets verticale façon IDE : plus de surface, réintroduit des onglets cliquables en mode fermé ; écarté au profit du seul bouton demandé, le docking existant gardant son rôle.
- État synchronisé en room (tout le monde voit les mêmes panneaux) : contraire à la règle de disposition strictement locale déjà en vigueur pour tailles et docking ; écarté.
