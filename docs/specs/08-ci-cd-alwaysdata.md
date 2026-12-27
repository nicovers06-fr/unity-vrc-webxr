# Spec 08 — CI/CD alwaysdata

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : workflow GitHub Actions `.github/workflows/deploy.yml` du repo public (copié manuellement par le propriétaire : le jeton de l'agent n'a pas la permission `workflows`), `scripts/bundle.mjs`, `server/test-standalone.mjs`, `server/websocket-relay/test.mjs`. Décisions : ADR-0006, ADR-0007, ADR-0008. Production : https://unity-multi-vrc.nicovers06.fr/ (`/health` OK, base ok, vérifié en ligne).

## 1. Chaîne complète

```mermaid
flowchart TD
    PUSH["Push main / déclenchement manuel"] --> TESTS["Job tests<br/>PostgreSQL réel en service container"]
    TESTS --> T1["bun install (paquets publics uniquement)"]
    T1 --> T2["typecheck client"]
    T2 --> T3["test relais WebSocket"]
    T3 --> T4["build front"]
    T4 --> T5["migration PostgreSQL (base de test)"]
    T5 --> T6["test standalone bout en bout<br/>front, docs /docs, 404 specs/ADR,<br/>rooms, workspace, relais"]
    T6 -->|"main uniquement"| DEPLOY["Job déploiement"]
    DEPLOY --> ENV["Génération .env depuis les secrets"]
    ENV --> BUNDLE["build + bundle autonome<br/>(scripts/bundle.mjs)"]
    BUNDLE --> MIG["Migration PostgreSQL production"]
    MIG --> SCP["Déploiement SCP alwaysdata<br/>appleboy/scp-action, password,<br/>sans fingerprint, port 22"]
    SCP --> RESTART["Job restart<br/>POST api.alwaysdata.com/v1/site/{id}/restart/"]
    RESTART --> PROD["Production à jour<br/>éditeur /, doc /docs, /health"]
```

Ordre imposé : tests (vrai PostgreSQL) → `.env` depuis les secrets → build + bundle → migration → déploiement SCP → restart API. Déclenchement : push sur `main` + manuel ; déploiement verrouillé sur `main`.

## 2. Secrets (7 obligatoires + 1 optionnel, aucun doublon)

| Secret | Usage |
| --- | --- |
| `DATABASE_URL` | URL PostgreSQL production : migration CI + `.env` déployé (doit être joignable depuis les runners GitHub) |
| `ALWAYSDATA_HOST` | Hôte SSH |
| `ALWAYSDATA_USERNAME` | Utilisateur SSH ; réutilisé comme nom de compte pour l'API restart |
| `ALWAYSDATA_PASSWORD` | Mot de passe SSH (pas celui de la base) |
| `ALWAYSDATA_TARGET` | Dossier de destination du bundle |
| `ALWAYSDATA_API_TOKEN` | Token API alwaysdata (profil, 2FA requis) pour le restart |
| `ALWAYSDATA_SITE_ID` | ID numérique du site Node.js |
| `GEMINI_API_KEY` *(optionnel)* | Clé Gemini du repli de l'agent IA (ADR-0015), écrite dans le `.env` déployé ; absente = repli désactivé proprement |

Pas de secret PORT/HOST (fixes dans le `.env`, priorité aux valeurs alwaysdata à l'exécution), pas de secret de port SSH (22 en dur). Le `.env` généré contient donc `PORT`/`HOST` fixes, `DATABASE_URL` et `GEMINI_API_KEY` (vide si le secret optionnel est absent).

## 3. Bundle déployé (`scripts/bundle.mjs`)

Contenu : `client/dist/` (front + logo/icônes/Open Graph), `server/standalone.mjs`, `server/docs.mjs`, `server/ai-proxy.mjs` (proxy Gemini, ADR-0015), `docs/utilisateur/` (documentation publique `/docs`), `vscode/index.html` + `vscode/udon.d.ts` + `vscode/UdonSharp.cs` (clone VS Code `/vscode` et définitions Udon#, ADR-0014/0018 ; son README n'est pas copié), `server/migrate.mjs`, `server/postgres/migrations/`, `server/websocket-relay/{relay,server}.mjs`, `package.json` minimal (seule dépendance runtime `pg`, Node ≥ 18), `.env` généré (permissions 600, présent uniquement dans le bundle, jamais commité).

Garde-fous d'assemblage : fichiers requis présents (dont `docs/utilisateur/index.md`), au moins une migration PostgreSQL, `.env` contenant PORT/HOST/DATABASE_URL non vides, dossier de sortie = sous-dossier dédié, et **refus si `docs/specs`, `docs/adr`, `specs` ou `adr` se retrouvent dans le bundle** (specs/ADR internes au repo, jamais déployés). Installation production : `npm --prefix bundle install --omit=dev --ignore-scripts --no-bin-links`. Commande alwaysdata : `node server/standalone.mjs`, répertoire de travail = cible, Node 22.

La documentation utilisateur voyage donc avec chaque déploiement : `https://unity-multi-vrc.nicovers06.fr/docs` sert la version du commit déployé, sans étape supplémentaire. Aucune modification du workflow n'a été nécessaire pour l'ajout de `/docs` (le bundle l'inclut, le SCP déploie le bundle entier, le restart recharge le serveur).

## 4. Restart alwaysdata

Après SCP, job dédié : `POST https://api.alwaysdata.com/v1/site/{ALWAYSDATA_SITE_ID}/restart/` authentifié par `ALWAYSDATA_API_TOKEN`, compte = `ALWAYSDATA_USERNAME`. Échec clair en français si secret manquant, ID invalide ou réponse API en erreur ; token jamais journalisé. Logique testée en simulation (succès, 401, secret manquant, ID invalide) ; l'appel réel se vérifie à chaque run de production.

## 5. Contraintes connues

- Le workflow lui-même n'est pas poussable par l'agent (permission GitHub `workflows` absente, 403 vérifié) : le propriétaire copie `deploy.yml` dans le repo. Tout changement de workflow doit lui être livré en fichier à recopier, en le signalant explicitement.
- SCP ne redémarre pas Node : d'où le job restart API (ADR-0008).
- `DATABASE_URL` de production doit accepter les connexions depuis les runners GitHub pour la migration CI.
- Espace Muse et repo public sont synchronisés à chaque demande (règle du propriétaire) : l'export repo exclut les données locales, secrets et artefacts d'audit (`.gitignore`), et le `package.json` du repo ne contient que des paquets publics (ADR-0006).
- La CI ne lance pas les tests client `client/test-*.ts` ni `server/test-ai-proxy.mjs` : ils sont exécutés localement avant export (bun) ; la CI couvre typecheck client, relais, build front, migration et test standalone bout en bout (qui inclut les régressions du proxy IA contre un faux upstream).
