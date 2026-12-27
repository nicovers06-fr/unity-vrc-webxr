---
name: unity-vrc-script-udon
description: Écrire, convertir ou déboguer un script TypeScript vers Udon# ou Udon# direct, définitions de types udon.d.ts/UdonSharp.cs, simulation Play et interaction paramétrable. À utiliser pour toute logique de map ou évolution du convertisseur.
---

# Scripts TypeScript → Udon# / Udon# direct

Lis `AGENTS.md`, `docs/specs/05-scripts-ts-udon.md`, ADR-0010/0018/0019.
Fichiers : `client/src/udon.ts` (convertisseur), `udonAssist.ts` (aide),
`highlight.ts`, `ScriptEditor.tsx`, `playSim.ts` (simulation),
`vscode/udon.d.ts` (source des types), `scripts/generate-udon-types.mjs`.

## Écrire un script de map

- TypeScript : **une classe exportée**, champs publics typés, méthodes
  `Start`/`Update`/`Interact` et méthodes propres, `if/else`, `for/while`,
  appels courants (`Debug.Log`, `transform.position`,
  `gameObject.SetActive`, `Networking.LocalPlayer`). Hors sous-ensemble
  (imports, async, fléchées, map/filter…) = erreur FR avec ligne, jamais
  du C# faux en silence : passe alors en Udon# direct.
- `@UdonSynced` / `[UdonSynced]` pour l'état synchronisé ; ownership via
  `Networking.SetOwner` avant de modifier un objet synchronisé.
- Interaction : méthode (clic/proximité/touche/regard), fonction appelée,
  texte, distance, touche — par objet, dans l'Inspector (section Udon
  Behaviour) ou outil WebMCP `set_interaction` ; déclenchement Play via
  `interact_object`.
- Vérifie avec `compile_script` (WebMCP) ou l'onglet Scripts : le C#
  généré ou les erreurs ligne par ligne. Compilation Udon finale =
  Unity + SDK Worlds, toujours.

## Faire évoluer le convertisseur / les types

1. Nouvelle construction TS supportée : `udon.ts` + test
   `client/test-udon-types.ts` / `test-udon-csharp.ts` + spec 05 + doc
   `scripts.md`. Refus explicite FR pour ce qui reste hors sous-ensemble.
2. Nouvelle API typée : édite `vscode/udon.d.ts` (source unique), puis
   `node scripts/generate-udon-types.mjs` régénère `UdonSharp.cs`, le
   catalogue et les copies du clone VS Code. Ne jamais éditer les générés.
3. Simulation Play : `playSim.ts` doit rester honnête — ce qui n'est pas
   simulable (réseau, vidéo) est signalé en Console FR, pas simulé faux.

```bash
bun client/test-udon-types.ts && bun client/test-udon-csharp.ts
bun client/test-play-sim.ts && bun run typecheck
```
