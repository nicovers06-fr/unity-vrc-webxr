# ADR-0028 — Custom topbar uniquement quand la frame système est cachée

Statut : Accepté (2026-12-27, règle littérale de Nicolas).
Remplace le point 2 (affichage) d'[ADR-0027](0027-frame-custom-barre-titre-separee.md)
(le reste d'ADR-0027 — barre de titre maison séparée au-dessus des
menus inchangés, activation overlay guidée par bandeau chevron ▾,
parité WebMCP — reste en vigueur, ainsi qu'ADR-0026).

## Contexte

ADR-0027 affichait la barre de titre maison dès l'ouverture de la
PWA installée, overlay actif ou non : sans overlay, elle vivait sous
la barre de titre système (double barre). Correction littérale de
Nicolas, après test dans l'app installée : « Tant qu'on ne cache pas
la frame, n'affiche pas la custom topbar ».

## Décision

1. **La custom topbar ne s'affiche que lorsque la frame système est
   cachée** : `windowControlsOverlay.visible = true`
   (`shouldShowCustomTitlebar({ overlayVisible, preview, isPhone })`
   dans `client/src/pwa.ts`). Elle occupe alors la zone
   titlebar-area en fixe (`env(titlebar-area-*)` + spacer dans le
   flux), au-dessus de la barre de menus inchangée.
2. **PWA installée sans overlay** (frame système encore affichée,
   `frameCustom: "available"` ou `"unsupported"`) : **pas de custom
   topbar**. Le bandeau chevron ▾ > « Masquer la barre de titre »
   reste affiché en `available` pour guider l'activation (fermable,
   mémorisé localement, réaffichable via Help / WebMCP
   `frame_hint`) ; c'est le clic « Masquer la barre de titre » qui
   cache la frame et fait apparaître la topbar à sa place.
3. **Onglet navigateur** : absente (pas de fausse frame), sauf
   **aperçu explicite** conservé (Help > Aperçu de la frame custom /
   WebMCP `frame_preview`, étiqueté, zone boutons système simulée).
   Dans l'app installée sans frame cachée, l'aperçu n'affiche rien :
   il explique l'étape chevron.
4. **Téléphone spectateur** : jamais (ADR-0020).

## Conséquences

- Plus de double barre dans l'app installée avant l'étape chevron :
  fenêtre système classique + bandeau d'aide, puis frame custom
  complète dès que la frame est cachée (choix mémorisé par app côté
  navigateur).
- Sur les navigateurs sans overlay (Firefox/Safari), la frame
  système ne peut pas être cachée : pas de custom topbar, fenêtre
  classique, tout le reste inchangé.
- Messages Help / WebMCP / doc utilisateur alignés : « tant qu'on ne
  cache pas la frame, pas de custom topbar ».

## Alternatives envisagées

- **Barre maison toujours visible en installée (ADR-0027 point 2)** :
  rejetée par Nicolas (double barre tant que la frame système est
  affichée).
- **Aperçu aussi dans l'app installée sans overlay** : rejeté, il
  contredirait la règle ; l'aperçu explicite reste réservé à
  l'onglet navigateur.

Spec : [10-pwa-frame-custom.md](../specs/10-pwa-frame-custom.md).
