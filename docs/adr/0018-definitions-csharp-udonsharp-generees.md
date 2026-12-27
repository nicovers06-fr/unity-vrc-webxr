# ADR-0018 — Définitions de types Udon# pour le C# direct, générées depuis la source TypeScript

Statut : Accepté (2026-12-27).

## Contexte

Les déclarations de types des APIs Udon# / Unity / VRChat ne couvraient que le TypeScript (`vscode/udon.d.ts`, modèle Monaco `types/udon.d.ts` du clone VS Code). Un script Udon# direct (`.cs`) n'avait que la coloration syntaxique : ni complétion, ni hover, ni F12, ni soulignement d'erreur — alors que le projet de base VRChat importé en zip contient un `InteractExample.cs`. Demande du propriétaire : « intègre toutes les définitions de types de udon# pour le c# aussi », dans le clone VS Code **et** dans l'éditeur de scripts intégré, sans divergence entre les deux catalogues.

## Décision

**Une seule source de vérité : `vscode/udon.d.ts`.** Un générateur Node sans dépendance (`scripts/generate-udon-types.mjs`, `bun run generate:udon-types`, mode `--check`) en dérive toutes les formes C# :

- `vscode/UdonSharp.cs` : stubs C# lisibles (namespaces réels, ~200 types/attributs, ~1 600 membres), servis sur `/vscode/UdonSharp.cs`, ouverts dans le clone comme fichier virtuel lecture seule `types/UdonSharp.cs`, jamais synchronisés comme script, jamais exportés dans le zip VRChat, jamais à ajouter à un projet Unity (ils redéclarent les types réels du SDK).
- `client/src/udonCatalog.generated.ts` : catalogue structuré consommé par `client/src/udonAssist.ts` (complétion, hover, signatures, résolution de définition, contrôle des noms) pour l'onglet Scripts intégré, `.cs` comme `.ts`.
- Copies embarquées du clone (`UDON_CSHARP_LIB`, `UDON_CSHARP_CATALOG`) pour les providers Monaco C# maison : complétion, hover, aide de signature, F12/Ctrl+clic vers `types/UdonSharp.cs` (ligne exacte `stubLine` du catalogue) ou vers la vraie classe d'un autre script du projet, diagnostics conservateurs (`monaco.editor.setModelMarkers`, source « Udon# »).

Écarts C#-only explicites dans le générateur, parce que TypeScript ne peut pas les exprimer : paramètres `out`/`ref` réels (`Physics.Raycast(..., out RaycastHit)`, `DataList.TryGetValue(..., out DataToken)`, `SmoothDamp(ref …)`…), surcharges entières écrasées par l'alias `number` (`Random.Range(int, int)`, `Mathf.Abs/Min/Max/Clamp(int, …)`), opérateurs surchargés (Vector2/3/4, Quaternion, Color, Matrix4x4), `System.String` compact, attributs Unity/System courants, `UdonSyncMode`, `SendCustomNetworkEvent(..., params object[])`.

## Limites honnêtes

- **Pas de compilateur C# dans le navigateur.** Le contrôle est une résolution de noms conservatrice : attribut/type/membre inconnus sur receveur de type connu = signalés ; receveur inconnu = aucun diagnostic (pas de faux positifs sur un script Udon# valide typique). Pas d'inférence fine ni de contrôle complet des surcharges par types d'arguments.
- Dans l'éditeur intégré, ces diagnostics sont des **avertissements non bloquants** à l'export ; dans le clone, soulignement visible. La compilation Udon finale reste dans Unity + SDK Worlds.
- Les fichiers générés ne s'éditent pas à la main : toute évolution passe par `udon.d.ts` ou les tables d'écarts du générateur, puis régénération (`--check` détecte la divergence, testé).

## Conséquences

- Tests : `client/test-udon-csharp.ts` (génération à jour, couverture de toutes les déclarations `udon.d.ts`, signatures `out`/`ref`/opérateurs, `stubLine` exacts, script C# de référence riche = zéro diagnostic, vraie erreur signalée, complétion/hover/signature/F12, providers du clone, exclusion sync/export), `server/test-standalone.mjs` (`GET /vscode/UdonSharp.cs`).
- Aucune nouvelle source externe : le catalogue C# est dérivé du catalogue existant, lui-même aligné sur la documentation VRChat Creator / UdonSharp / Unity (voir `DATA-PLAN.md`).

## Alternatives envisagées

- Écrire les stubs C# à la main : divergence TS/C# garantie à terme, rejeté.
- Embarquer un vrai compilateur C# (Roslyn WASM) : poids, complexité et références SDK absentes ; disproportionné pour de l'aide à l'écriture, rejeté.
- Ne couvrir que le clone VS Code : l'onglet Scripts intégré resterait sans aide, contraire à la demande.
