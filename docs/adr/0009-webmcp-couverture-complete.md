# ADR-0009 — WebMCP : couverture complète de l'UI manuelle, annotations honnêtes

Statut : accepté. Spec associée : [06 — WebMCP](../specs/06-webmcp.md).

## Contexte

Le propriétaire a demandé des outils WebMCP avec une exigence claire : « on doit pouvoir faire tout ce qu'on peut faire à la main ». Une couverture partielle (quelques actions de démonstration) ne satisfait pas l'usage visé : piloter réellement l'éditeur par un agent, y compris scripts, rooms et export.

## Décision

Exposer **65 outils** (63 à la décision, + `list_sdk_prefabs`/`instantiate_sdk_prefab` avec les prefabs officiels du SDK) couvrant toutes les familles de l'UI (lecture, objets, Transform/caméra, matériaux/composants, projet/scène, édition/vue, multi, prefabs, scripts), chacun appelant les **mêmes fonctions** que l'interface manuelle. Annotations honnêtes : 13 `readOnly`, 15 `consequential` (destructif/externe : suppression, nouveau projet/scène, sauvegarde, exports/imports, enter VR, rooms, micro, suppression prefab/script). Erreurs françaises structurées. Identifiants TURN jamais exposés. Sans API WebMCP dans le navigateur, aucun enregistrement, éditeur inchangé, liste visible dans Help.

Règle de maintenance : toute nouvelle fonction manuelle ajoute ou étend un outil dans le même changement.

## Conséquences

- Un agent peut construire, corriger, valider et exporter une map de bout en bout, sous le contrôle des confirmations `consequential` du client.
- Surface d'outils large à maintenir : la parité est une discipline, pas un automatisme ; les descriptions françaises font partie du contrat.
- Vérification par découverte et appels réels (CLI WebMCP du propriétaire) plutôt que par la seule lecture du code.

## Alternatives envisagées

- **Sous-ensemble d'outils « principaux »** : rejeté, contraire à l'exigence de parité.
- **API REST agent séparée** : rejeté, WebMCP est le canal demandé et l'agent agit dans la session visible de l'utilisateur.
- **Tout marquer consequential / rien marquer** : rejeté, annotations mensongères dans les deux sens ; la distinction lecture / réversible / conséquent est l'information utile au client.

## Addendum (2026-12-27, audit documentation)

Le compte a suivi la règle de parité : **70 outils** au 2026-12-27 (14 `readOnly`, 17 `consequential`), après `open_vscode` (ADR-0014), `import_project_zip` (ADR-0016), `set_interaction`/`interact_object` (ADR-0019) et `get_room_link` (ADR-0022). Les chiffres de la décision ci-dessus (65/13/15) sont ceux du moment de la décision ; l'inventaire courant fait foi dans la spec 06 et la page utilisateur WebMCP.
