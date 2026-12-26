# ADR-0006 — Découplage du SDK privé pour une CI publique en paquets publics

Statut : accepté. Spec associée : [08 — CI/CD](../specs/08-ci-cd-alwaysdata.md).

## Contexte

L'espace Muse hébergé fournit un SDK privé (`@hatch/space-sdk`) absent de npm public. Le repo GitHub public et sa CI ont échoué en 404 à `bun install` tant que le client en dépendait (incident réel, capture Quest du propriétaire, 2026-12-26). Le même code doit tourner dans l'espace hébergé, en local et en CI publique.

## Décision

Découpler le client du SDK privé :

- client API maison (`client/src/api.ts`) : `POST ./actions {action, args}` → `{data} | {error}`, types reflétant le contrat serveur ;
- limites de champs locales (`client/src/fields.ts`) au lieu des macros du SDK ;
- build front Bun + plugin Tailwind officiel (`client/build.mjs`), paquets publics uniquement ;
- seul `server/src/actions.ts` (espace hébergé) garde le SDK, hors périmètre CI du repo ;
- `package.json` du repo : uniquement des versions publiques (three, react, drizzle-orm, lucide-react, zod, pg…).

```mermaid
flowchart LR
    subgraph "Code partagé"
        CLIENT["Client React<br/>api.ts maison, aucun SDK privé"]
        STD["standalone.mjs"]
    end
    CLIENT --> ESP["Espace Muse<br/>actions.ts + SDK privé"]
    CLIENT --> STD
    STD --> PROD["Production alwaysdata"]
    CLIENT --> CI["CI GitHub publique<br/>bun install sans 404"]
```

## Conséquences

- CI publique verte : install, typecheck, tests, build, bundle, déploiement.
- Contrat d'actions maintenu manuellement en trois endroits (`api.ts`, `actions.ts`, `standalone.mjs`) : risque de divergence assumé, mitigé par les types et les tests.
- Aucune fonctionnalité du SDK privé côté client (pas de stockage navigateur du SDK : la persistance passe par les actions serveur, ce qui a aussi débloqué la publication du lien public).

## Alternatives envisagées

- **Publier/vendoriser le SDK privé** : rejeté, ce n'est pas notre paquet et la CI resterait fragile.
- **Deux clients distincts** : rejeté, divergence garantie.
- **Retirer la CI publique** : rejeté, le déploiement automatique alwaysdata en dépend.
