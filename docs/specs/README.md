# Spécifications fonctionnelles — documents internes

> **Inaccessible depuis le web.** Ces spécifications vivent dans le repo uniquement : elles ne sont pas copiées dans le bundle de déploiement (`scripts/bundle.mjs` refuse tout bundle les contenant), le serveur standalone ne les sert sous aucune route (`/docs/specs`, `/specs`, traversées… = 404, vérifié par `server/test-standalone.mjs`), et aucun lien depuis l'application ou la documentation publique ne pointe vers elles.
>
> La documentation publique est dans `docs/utilisateur/`, servie sur `/docs`. Les décisions d'architecture sont dans `docs/adr/`.

Ces specs décrivent le comportement **réel** du code source, pas un idéal : chaque règle cite le fichier qui l'implémente, et les limites connues sont signalées comme telles. Quand le code et une spec divergent, le code fait foi et la spec doit être corrigée dans le même changement.

## Sommaire

| # | Domaine | Fichier |
| --- | --- | --- |
| 01 | Éditeur (interface Unity, scène, Play, prefabs, import) | [01-editeur.md](01-editeur.md) |
| 02 | Export VRChat (validations, budgets, zip Unity, placeholders) | [02-export-vrchat.md](02-export-vrchat.md) |
| 03 | Multi-joueurs P2P / WebRTC (rooms, signalisation, vocal) | [03-multi-p2p-webrtc.md](03-multi-p2p-webrtc.md) |
| 04 | VR WebXR (session, manettes Quest, présence) | [04-vr-webxr.md](04-vr-webxr.md) |
| 05 | Scripts TypeScript → Udon# et Udon# direct | [05-scripts-ts-udon.md](05-scripts-ts-udon.md) |
| 06 | WebMCP (71 outils, annotations, parité UI) | [06-webmcp.md](06-webmcp.md) |
| 07 | Standalone, PostgreSQL/SQLite, modèle de données, documentation /docs | [07-standalone-postgresql.md](07-standalone-postgresql.md) |
| 08 | CI/CD alwaysdata (tests, bundle, SCP, restart API) | [08-ci-cd-alwaysdata.md](08-ci-cd-alwaysdata.md) |
| 09 | Agentification multi-orchestrateurs (source unique, skills, spécialistes, MCP local) | [09-agentification.md](09-agentification.md) |
| 10 | PWA installable et frame custom (Window Controls Overlay, service worker, installation standalone) | [10-pwa-frame-custom.md](10-pwa-frame-custom.md) |
| 11 | Rendu sans clignotement (resize dans la frame rAF) et shaders Unity/VRChat (catalogue, export .mat, custom ShaderLab) | [11-rendu-shaders.md](11-rendu-shaders.md) |
| 12 | Clone VS Code : shaders custom synchronisés, panneau assistant IA (Ask/Agent/Plan, modèles au choix), frame custom draggable | [12-clone-vscode-shaders-ia.md](12-clone-vscode-shaders-ia.md) |

## Vue d'ensemble du système

```mermaid
flowchart TB
    subgraph Navigateurs
        B1["Éditeur bureau<br/>React + Three.js"]
        B2["Éditeur Quest<br/>WebXR immersive-vr"]
        AG["Agent WebMCP<br/>(navigateur compatible)"]
    end
    subgraph "Serveur unique (standalone) ou espace hébergé"
        FRONT["Front statique<br/>GET /"]
        DOCS["Documentation utilisateur<br/>GET /docs (liste blanche)"]
        API["Actions serveur<br/>POST /actions"]
        RELAY["Relais WebSocket<br/>WS /relay"]
        DB[("PostgreSQL (standalone)<br/>SQLite (espace)")]
    end
    B1 --> FRONT
    B1 --> DOCS
    B2 --> FRONT
    AG -. "71 outils" .-> B1
    B1 <--> API
    B2 <--> API
    B1 <--> RELAY
    API --> DB
    B1 <-. "mesh WebRTC P2P<br/>DataChannel + vocal" .-> B2
```

## Conventions

- **Exigence** : comportement vérifiable du code actuel.
- **Limite connue** : écart assumé, documenté aussi côté utilisateur quand il le concerne.
- Les constantes citées (délais, maxima, versions) sont celles du code au moment de la rédaction ; les fichiers cités font foi.
- Référence produit : Unity **2022.3.22f1**, VRChat SDK Worlds **3.10.7** (`client/src/model.ts`, `UNITY_REFERENCE_VERSION` / `VRC_SDK_WORLDS_VERSION`).
