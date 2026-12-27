---
name: unity-vrc-composant
description: Ajouter ou modifier un objet prêt à poser ou un composant VRChat/Dynamics/UI/Unity dans l'éditeur (catalogues 42/42, Inspector, export placeholder, validations, WebMCP). À utiliser pour tout nouveau spawn/miroir/pickup/PhysBone/Canvas… ou réglage de composant.
---

# Ajouter un composant / prêt à poser VRChat

Lis d'abord `AGENTS.md`, `docs/specs/01-editeur.md`,
`docs/specs/02-export-vrchat.md`, ADR-0001/0011. Source de vérité :
`client/src/model.ts`.

## Prêt à poser (menu GameObject)

1. Ajoute le `Kind` au type `Kind`, son libellé `KIND_LABELS`, sa géométrie
   et ses composants préconfigurés dans `makeObject`, et le kind dans le
   bon groupe `READY_TO_PLACE_GROUPS` (compteur 42 → mets à jour partout).
2. Rendu 3D dans `client/src/Editor3D.ts` si géométrie nouvelle.
3. Le kind entre automatiquement dans l'énumération WebMCP
   `create_object.kind` (dérivée) — vérifie, ne code rien en dur.

## Composant attachable (menu Component)

1. Champ dans `VrcComponents` + valeur `defaultVrc()` + normalisation
   `normalizeVrc` (rétrocompatibilité anciens JSON/rooms/prefabs : un
   projet sans le champ doit se charger).
2. Entrée `VRC_COMPONENT_CATALOG` : `key`, `label`, `group`,
   `description` FR, `exportName`, `exportNote` (consigne Unity),
   `fields` typés. L'Inspector, le menu Component et l'outil WebMCP
   `set_vrc_component` lisent ce catalogue : rien d'autre à brancher.
3. Export : placeholder documenté dans le `.unity` YAML avec les réglages
   reportés (ADR-0011), jamais un faux composant SDK.
4. Validation/budget dans `validateVRChat` / `vrcBudgets` si le composant
   a une règle (unicité, dépendances Rigidbody/Collider, limites Quest).

## Vérification

```bash
bun client/test-catalog.ts     # création, réglages, placeholder, rétrocompat
bun run typecheck
node scripts/agent-sync.mjs && node scripts/agent-verify.mjs  # compteurs
```

Mets à jour dans le même changement : spec 01/02, doc utilisateur
`objets-composants.md`, compteurs (AGENTS.md, README, index doc) si 42
change. Grep du nouveau kind/key dans le code exporté avant push.
