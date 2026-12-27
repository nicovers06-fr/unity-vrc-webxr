# ADR-0003 — Front + back + relais + docs : un serveur Node, un seul port

Statut : accepté. Spec associée : [07 — Standalone](../specs/07-standalone-postgresql.md).

## Contexte

L'auto-hébergement cible alwaysdata (site Node.js : une commande, un port imposé par la plateforme) et doit rester simple pour un particulier : pas de reverse-proxy à configurer, pas de services multiples, HTTPS fourni par l'hébergeur pour WebXR et le micro.

## Décision

Un seul processus Node (`node server/standalone.mjs`, Node ≥ 18, seule dépendance runtime `pg`) sert sur le même port :

- `GET /` le front buildé, `GET /docs` la documentation utilisateur, `POST /actions` l'API, `WS /relay` la signalisation WebSocket, `GET /health` la santé.

Les variables `HOST`/`IP` et `PORT` de la plateforme, capturées avant le `.env`, ont priorité sur les valeurs de repli du `.env`. Sans base, mode dégradé explicite (front/docs/relais/health actifs, rooms en erreur française, reprise automatique). Le relais reste aussi lançable seul (`server/websocket-relay/server.mjs`) avec la même logique partagée, sans copie divergente.

```mermaid
flowchart TB
    subgraph "Un port (PORT)"
        S["server/standalone.mjs"]
        S --> F["GET / front"]
        S --> D["GET /docs documentation"]
        S --> A["POST /actions API"]
        S --> R["WS /relay signalisation"]
        S --> H["GET /health"]
    end
    A --> PG[("PostgreSQL")]
```

## Conséquences

- Déploiement = copier un bundle, lancer une commande ; le relais même origine évite toute configuration CORS/WS séparée.
- Le serveur est un fichier conséquent mais sans framework : audit facile, démarrage rapide.
- Pas de montée en charge horizontale : un processus, un pool PostgreSQL de 5. Adapté à l'usage visé (rooms de 8, un workspace).

## Alternatives envisagées

- **Front statique + back séparé + relais séparé** : rejeté, trois déploiements et configurations d'origine pour aucun bénéfice à cette échelle.
- **Framework web (Express/Fastify)** : rejeté, dépendance et surface supplémentaires ; `node:http` suffit et garde le bundle minimal.

## Addendum (2026-12-27, audit documentation)

Le même port sert depuis aussi le clone VS Code (`GET /vscode`, `/vscode/udon.d.ts`, `/vscode/UdonSharp.cs`, ADR-0014/0018), le proxy Gemini de l'agent IA (`GET /ai/status`, `POST /ai/chat`, ADR-0015) et les assets logo/icônes/Open Graph du front buildé (ADR-0017). La décision « un processus, un port » est inchangée ; la table des routes courante est dans la spec 07.
