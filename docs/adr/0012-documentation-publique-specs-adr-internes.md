# ADR-0012 — Documentation utilisateur publique sur /docs, specs/ADR hors web

Statut : accepté. Specs associées : [07 — Standalone et /docs](../specs/07-standalone-postgresql.md), [08 — CI/CD](../specs/08-ci-cd-alwaysdata.md).

## Contexte

Demande du propriétaire, production en ligne : générer depuis le code source une **documentation utilisateur complète en Markdown, accessible depuis le web sur `/docs`**, et des **specs fonctionnelles + ADR complets avec diagrammes Mermaid, inaccessibles depuis le web**. Point d'entrée demandé ensuite : menu **Help > Documentation**. Le risque à traiter : qu'un document interne se retrouve servi par accident (copie dans le bundle, route statique trop large, repli SPA répondant 200).

## Décision

Trois ensembles distincts dans le repo, un seul public :

- `docs/utilisateur/*.md` : documentation publique, servie par le standalone sur `/docs` (rendu HTML + navigation) et `/docs/<page>.md` (brut), incluse dans le bundle de déploiement, donc déployée en production à chaque push.
- `docs/specs/*.md` et `docs/adr/*.md` : internes au repo, diagrammes Mermaid inclus, **jamais** copiés dans le bundle, servis sous **aucune** route, sans lien depuis l'app ni la doc publique.

Garanties par construction, pas par convention :

1. Serveur : liste blanche `DOC_PAGES` sur `docs/utilisateur/` uniquement, slug `[a-z0-9-]+`, aucun parcours de dossier ; tout autre chemin sous `/docs/` = 404 ; garde-fou explicite `/specs*`, `/adr*`, `*.md` hors docs = 404 avant le repli SPA.
2. Bundle : copie de `docs/utilisateur/` seulement ; assemblage refusé si `docs/specs`, `docs/adr`, `specs` ou `adr` apparaissent dans le bundle.
3. Test CI : `checkDocs` vérifie `/docs` et pages liées en 200 (rendu et brut) et 404 sur les formes d'URL internes, traversées encodées comprises.
4. Rendu Markdown maison sans dépendance (cohérent ADR-0003), HTML échappé, liens en liste blanche.
5. Entrée UI Help > Documentation : `/docs` même origine en standalone/production, documentation publique de production depuis l'espace hébergé ; parité WebMCP `set_editor_view`.

```mermaid
flowchart TB
    subgraph "Repo"
        U["docs/utilisateur/*.md<br/>PUBLIC"]
        SP["docs/specs/*.md<br/>INTERNE"]
        AD["docs/adr/*.md<br/>INTERNE"]
    end
    U -->|"bundle (copie + garde-fou)"| B["Bundle déployé"]
    SP -. "jamais copié, assemblage refusé si présent" .-> B
    AD -. "jamais copié" .-> B
    B --> WEB["Web : /docs 200<br/>/docs/specs, /adr… 404"]
    SP --> DEV["Lecture repo uniquement"]
    AD --> DEV
```

## Conséquences

- Les utilisateurs ont un guide complet, versionné avec le code, déployé avec lui, accessible depuis Help.
- Specs et ADR peuvent être francs (risques, compromis, détails d'exploitation) sans exposition web.
- Ajouter une page publique = créer le `.md` + l'ajouter à `DOC_PAGES` ; oublier la liste blanche donne un 404 visible, pas une fuite.
- Le README du repo pointe vers les deux ensembles en disant lequel est web et lequel ne l'est pas.

## Alternatives envisagées

- **Tout publier sur /docs** : rejeté, contraire à la demande explicite d'inaccessibilité des specs/ADR.
- **Documentation sur un site séparé** : rejeté, dérive par rapport au code et déploiement supplémentaire ; ici la doc part avec le bundle.
- **Servir le dossier docs/ en statique** : rejeté, c'est précisément le chemin de fuite à éviter ; la liste blanche par page est la garantie.
- **Générateur de site (VitePress…)** : rejeté pour l'instant, dépendances et build supplémentaires alors qu'un rendu maison suffit au sous-ensemble utilisé.
