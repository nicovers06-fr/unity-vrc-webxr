# ADR-0008 — Restart du site via l'API REST alwaysdata après déploiement

Statut : accepté. Spec associée : [08 — CI/CD](../specs/08-ci-cd-alwaysdata.md).

## Contexte

Le déploiement SCP remplace les fichiers, mais le processus Node déjà lancé continue de servir l'ancien code (front, serveur, documentation). Sans restart, chaque déploiement exigeait une action manuelle dans l'admin alwaysdata — facile à oublier, et la production pouvait rester silencieusement en retard.

## Décision

Job `restart` après le déploiement : `POST https://api.alwaysdata.com/v1/site/{ALWAYSDATA_SITE_ID}/restart/`, authentifié par `ALWAYSDATA_API_TOKEN`, nom de compte réutilisé depuis `ALWAYSDATA_USERNAME` (aucun secret doublon). Deux secrets ajoutés seulement (`ALWAYSDATA_API_TOKEN`, `ALWAYSDATA_SITE_ID`), total sept. Échecs explicites en français (secret manquant, ID invalide, réponse API), token jamais journalisé.

```mermaid
sequenceDiagram
    participant CI as GitHub Actions
    participant AD as alwaysdata (fichiers)
    participant API as API alwaysdata
    participant SITE as Site Node.js
    CI->>AD: SCP du bundle (nouveau code + .env)
    CI->>API: POST /v1/site/{id}/restart/ (token)
    API->>SITE: redémarrage du processus
    SITE-->>CI: nouvelle version servie (/, /docs, /health)
```

## Conséquences

- Push sur `main` = production réellement à jour, documentation `/docs` comprise, sans geste manuel.
- Le token API alwaysdata devient un secret critique supplémentaire dans GitHub (2FA requis pour le générer, révocable dans le profil).
- Un échec de restart fait échouer le workflow visiblement plutôt que de laisser une production périmée en silence.

## Alternatives envisagées

- **Restart manuel dans l'admin** : rejeté, oubli prévisible.
- **Toucher un fichier / tuer le processus en SSH** : fragile et hors du modèle alwaysdata ; l'API est la voie supportée.
- **Watcher de fichiers dans le serveur** : rejeté, complexité et redémarrages partiels en pleine copie SCP.
