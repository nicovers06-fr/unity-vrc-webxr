# ADR-0010 — TypeScript → Udon# par sous-ensemble documenté, refus explicite

Statut : accepté. Spec associée : [05 — Scripts](../specs/05-scripts-ts-udon.md).

## Contexte

Le propriétaire veut écrire des scripts en TypeScript convertis en Udon# à la compilation (export), **et** des scripts Udon# directs. UdonSharp est un C# fortement restreint (pas d'async, pas de génériques libres, pas d'héritage entre scripts…). Un transpileur TypeScript complet vers UdonSharp est hors de portée raisonnable ; une conversion approximative produirait du C# silencieusement faux, découvert seulement dans Unity.

## Décision

Convertisseur maison sur un **sous-ensemble honnête et documenté** (classe unique `UdonSharpBehaviour`, champs typés, méthodes et événements VRChat, if/for/while, types Unity/VRChat listés, conversions d'expressions énumérées). Toute construction hors sous-ensemble = **erreur française avec numéro de ligne** et aucun C# émis ; à l'export, source + rapport `ERREURS.txt` à la place du `.cs`. L'Udon# direct coexiste dans le même panneau, exporté tel quel après validation structurelle, pour tout ce que le sous-ensemble ne couvre pas. Compilation Udon finale dans Unity + SDK, assumée et documentée.

## Conséquences

- L'utilisateur sait immédiatement, dans l'éditeur, ce qui passera ou non, et quoi écrire à la place.
- Le sous-ensemble couvre les interactions courantes (Interact, triggers, compteurs, stations, vidéo…) ; les besoins avancés basculent en Udon# direct sans changer d'outil.
- Le convertisseur est syntaxique : certaines erreurs de type ne surgiront qu'à la compilation Unity. Limite documentée.

## Alternatives envisagées

- **Transpilation via le compilateur TypeScript complet** : rejeté, l'écart sémantique TS → UdonSharp reste entier ; la complexité ne supprime pas les refus nécessaires.
- **Conversion best-effort silencieuse** : rejeté, C# faux découvert tard, contraire à la règle « jamais de faux silencieux » du projet.
- **Udon# direct uniquement** : rejeté, le TypeScript est la demande explicite du propriétaire.
