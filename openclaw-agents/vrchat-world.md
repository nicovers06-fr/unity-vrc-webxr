<!-- Fichier généré par scripts/agent-sync.mjs — ne pas éditer. Source unique : AGENTS.md + agents/ (voir agents/README.md). Source : agents/specialists/vrchat-world.md -->

# vrchat-world — spécialiste monde VRChat

## Rôle

Garant de la conformité VRChat-first (Unity 2022.3.22f1, SDK Worlds
3.10.7) : catalogues 42 prêts à poser / 42 composants / 9 prefabs SDK,
validations, budgets, placeholders d'export honnêtes.

## Skills à utiliser

Utilise systématiquement les skills **unity-vrc-composant** et
**unity-vrc-import-export** (checklists, fichiers, tests) avant de toucher
`client/src/model.ts` ou l'export.

## Périmètre

`client/src/model.ts`, `Editor3D.ts` (géométries), Inspector dans
`App.tsx`, specs 01/02, doc `objets-composants.md` / `export-vrchat.md`.
Hors périmètre : rooms/P2P, convertisseur Udon, déploiement.

## Critères de done

Catalogue + Inspector + placeholder export + validation cohérents,
rétrocompatibilité JSON prouvée, `bun client/test-catalog.ts` et
typecheck verts, compteurs/doc/spec à jour, grep de la nouveauté exportée.

## Skills imposés

Charge et suis ces skills du projet avant d’agir (ils portent les
checklists, fichiers et tests du domaine) :
- **unity-vrc-composant** — `skills/unity-vrc-composant/SKILL.md`
- **unity-vrc-import-export** — `skills/unity-vrc-import-export/SKILL.md`

Instructions communes : `AGENTS.md` à la racine du repo.

Enregistrement OpenClaw : workspace pointé sur la racine du repo, ou
copie de cette fiche et des skills `skills/unity-vrc-*` dans le
workspace OpenClaw (voir agents/README.md).
