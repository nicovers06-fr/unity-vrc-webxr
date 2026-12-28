# ADR-0049 — Sélection Scene ↔ Hierarchy : révélation et mise en avant

Statut : accepté (2026-12-28). Précise ADR-0033 (hiérarchie
drag & drop) et ADR-0020 (téléphone spectateur).

## Contexte

Demande de Nicolas : « quand je sélectionne un objet sur la scène, il
doit être focus et mis en avant dans la hiérarchie également ». La
sélection était déjà unique et partagée (`selectedId`) : la ligne
Hierarchy passait en bleu **si elle était rendue**, mais un enfant de
modèle/prefab importé restait invisible tant que ses parents étaient
repliés, et une ligne hors zone visible n'était jamais scrollée. La
réciproque Hierarchy -> Scene existait déjà (gizmo + boîte de
sélection cyan via `Editor3D.sync` sur `selectedId`).

## Décision

- **Révélation à chaque changement de sélection**, quelle que soit
  l'origine : clic Scene / gâchette VR (tick dédié, donc re-cliquer
  l'objet déjà sélectionné re-révèle), WebMCP/agent, création,
  Inspector/Project — et reparentage distant en room de l'objet
  sélectionné (la chaîne d'ancêtres change). Sélection strictement
  locale : rien n'est synchronisé aux autres créateurs, pas de
  multi-sélection (inchangé, spec 01).
- **Dépliage de tous les parents** (`ancestorIds` +
  `expandedWithAncestors`, `hierarchy.ts`, logique pure testée) :
  ne replie jamais rien d'autre, même référence si déjà déplié,
  cycle de parenté importé tronqué proprement.
- **Scroll minimal** (`hierarchyScrollDelta`, pur testé) : ligne déjà
  entièrement visible = delta 0, aucun saut ; au-dessus = alignée en
  haut, en dessous = alignée en bas, marge 4 px, appliqué au seul
  conteneur `[data-hier-scroll]` (jamais `scrollIntoView`, qui
  scrollerait aussi les ancêtres de page).
- **Mise en avant** : ligne sélectionnée bleue comme Unity
  (`aria-pressed`) + ping bref orange -> bleu (`.hier-ping`, ~0,95 s,
  `prefers-reduced-motion` respecté) quand la ligne a dû être
  dépliée/scrollée ou que le clic vient de la Scene.
- **Jamais de vol de focus clavier** : aucun `focus()` sur la ligne ;
  Q/W/E/R, F et les raccourcis restent à la Scene après un clic 3D.
- **Recherche Hierarchy** qui masque l'objet sélectionné : effacée au
  moment de la sélection (jamais pendant la frappe) pour que la
  révélation aboutisse.
- **Onglet Hierarchy masqué / panneau fermé** : la ligne est absente
  du DOM, la révélation n'est pas marquée traitée et se rejoue au
  retour de l'onglet/panneau (deps dock/panels) ; déjà révélée, un
  changement de disposition ne re-scrolle pas.
- **Téléphone spectateur** : aucune révélation (pas de panneau,
  ADR-0020), sélection refusée comme avant.
- **Réciproque vérifiée** : clic Hierarchy -> `selectedId` -> sync
  Scene (gizmo + boîte cyan), aucun code nouveau nécessaire.

## Conséquences

- Tests : `client/test-hierarchy.ts` § ADR-0049 (ancêtres, cycle,
  dépliage sans repli, delta 0 si visible, alignements haut/bas,
  ligne plus haute que la vue) + probe navigateur (enfant replié
  sélectionné depuis la Scene/WebMCP, ligne visible et ping,
  re-clic, focus clavier conservé).
- Compteurs inchangés (71 outils WebMCP : la révélation suit
  `selectedId`, aucun outil nouveau).
