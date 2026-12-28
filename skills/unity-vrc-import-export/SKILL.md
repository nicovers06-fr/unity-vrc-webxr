---
name: unity-vrc-import-export
description: Import/export projet zip Unity/VRChat, scène .unity YAML, JSON de scène, round-trip exact, placeholders et README d'import. À utiliser pour File Open Project, export VRChat ou compatibilité Unity 2022.3.22f1.
---

# Import / export zip Unity–VRChat

Lis `AGENTS.md`, `docs/specs/02-export-vrchat.md`, ADR-0001/0011/0016.
Fichiers : `client/src/projectZip.ts`, `model.ts` (`buildUnityExport`,
`parseSceneJson`), doc utilisateur `export-vrchat.md` / `projet.md`.

## Export

- Zip Unity : scène `.unity` YAML texte (Force Text), `.meta` stables,
  matériaux, scripts `.cs` (TS converti ou Udon# direct) dans
  `Assets/Scripts/`, `ProjectSettings/ProjectVersion.txt` aligné
  **2022.3.22f1**, README d'import pas à pas.
- Composants VRChat/Dynamics/UI : **placeholders documentés** à
  l'emplacement de l'objet, réglages reportés, consigne « Add Component »
  précise (ADR-0011). Prefabs officiels SDK : référence au package
  `com.vrchat.worlds`, jamais d'asset SDK redistribué.
- Validations/budgets avant export (`validateVRChat`, rangs PC/Quest) ;
  erreurs bloquantes en français, jamais d'export silencieusement faux.
- Build & Publish = Unity + SDK Worlds 3.10.7, toujours dit honnêtement.

## Import

- `File > Open Project…` (menu unique, pas dans Assets) / outil
  `import_project_zip` : zip base64, `fileName`/`scenePath` optionnels,
  résumé + avertissements renvoyés, confirmation avant remplacement du
  contexte courant (solo ou room, jamais l'autre). Round-trip exact de
  **notre** export ; un projet Unity tiers est importé au mieux avec
  avertissements explicites.
- **Aucune limite de poids** (ADR-0034) : ne jamais réintroduire de
  plafond (taille zip/entrées/décompressé/fichier/scripts). Source
  `Blob`/`File` lue par tranches, répertoire central en flux, seuls les
  fichiers reconnus extraits en flux (CRC + décodage incrémentaux),
  assets binaires jamais lus, zip64 accepté, progression affichée.
  Garde-fous conservés : zip slip, CRC, multi-disques/chiffré. Saturation
  navigateur réelle = erreur française + détail brut.
- `.unity` binaire = refus expliqué (YAML texte uniquement) ; JSON de
  scène rétrocompatible (`normalizeVrc`, anciens champs tolérés).

## Vérification

```bash
bun client/test-project-zip.ts
bun client/test-catalog.ts     # placeholders par composant actif
bun run typecheck
```

Tout nouveau champ de scène/composant doit survivre au round-trip
export → import : ajoute l'assertion au test zip dans le même changement.
Parité WebMCP : `export_vrchat_zip`, `export_scene_json`,
`import_project_zip`, `import_unity_scene`, `import_scene_json`.
