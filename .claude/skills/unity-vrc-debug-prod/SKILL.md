---
name: unity-vrc-debug-prod
description: Déboguer la production ou le standalone (health, actions, relais, proxy Gemini, docs, bundle) avec erreurs françaises et détail brut, sans secret ni action destructive. À utiliser quand quelque chose casse en ligne ou en auto-hébergé.
---

# Debug production / standalone

Lis `AGENTS.md`, specs 07/08, ADR-0003/0015. Production :
https://unity-multi-vrc.nicovers06.fr/ — commence par les preuves, pas
par les hypothèses.

## Triage

1. `GET /health` : front buildé, base (`ok`/erreur sanitisée), docs,
   clone VS Code, IA configurée (booléen), relais, uptime.
2. `GET /docs`, `/llms.txt`, `/agent-manifest.json` : doc et découverte
   agents servies ; `/specs`, `/adr`, traversées doivent répondre 404.
3. `POST /actions` : `{action, args}` → `{data}` ou `{error}` français ;
   action inconnue = 404, mauvais args = 400, base absente = 503 avec
   consigne `DATABASE_URL` / `docker compose up -d`. Le front, le relais
   et l'édition solo doivent survivre à une base absente (mode dégradé).
4. IA : `GET /ai/status` (booléen, jamais la clé) ; `POST /ai/chat` SSE —
   modèle demandé d'abord, backup si aucun morceau streamé en 10 s ;
   rejet amont = statut + corps brut dans l'erreur affichée. Ne jamais
   conclure « clé invalide » sans ce détail.
5. Multi : présence/heartbeat OK mais vocal KO = suspecter NAT/TURN
   avant le code ; relais `/relay` stats dans `/health`.

## Reproduire en local

```bash
node server/test-standalone.mjs    # bout en bout, faux upstream IA
node server/test-ai-proxy.mjs
node server/websocket-relay/test.mjs
node server/standalone.mjs         # puis /health sur le port .env
```

## Règles

- Erreur utilisateur en français + détail brut technique ; aucun secret
  (clé Gemini, mot de passe DB, TURN) dans un log, une réponse ou un
  rapport — `sanitizeDbError` est le modèle.
- Pas de restart/redeploy « pour voir » sans avoir lu l'erreur ; pas de
  migration prod à la main ; pas d'écriture destructive sur les rooms ou
  le workspace du propriétaire pour tester.
- Correctif = test de régression dans le test du domaine + spec/doc si le
  comportement public change + preuve `/health` après déploiement.
