# ADR-0015 — Agent IA : LanguageModel Chrome en priorité, proxy Gemini streaming côté serveur

Statut : accepté (demande du propriétaire, 2026-12-27).

## Contexte

Le propriétaire demande un agent IA intégré à l'éditeur, activable ou
désactivable via un menu de la topbar : priorité à l'API `LanguageModel`
de Chrome (Prompt API, modèle local téléchargé au premier appel), sinon
Gemini avec les modèles `gemini-4-hydrogen`, puis `gemini-4-helium`, puis
`gemini-3.5-flash-lite` en cascade. La clé API est fournie en variable
d'environnement ; une route API serveur en streaming fait proxy pour
Gemini (jamais pour LanguageModel, qui est local). Si LanguageModel est
indisponible, l'éditeur explique simplement pourquoi.

## Décision

- **Menu IA** dans la topbar : activer/désactiver + ouvrir/fermer le
  panneau de chat. État **strictement local** (`localStorage`,
  `unity-vrc-editor-ai-v1`), jamais synchronisé avec la room. Désactivé
  (défaut) = panneau fermé, aucun appel, aucun téléchargement ;
  réactivation immédiate.
- **Priorité LanguageModel** (`client/src/aiAgent.ts`, panneau
  `client/src/AiPanel.tsx`) : `availability()` décide
  (available/downloadable/downloading), `create({monitor})` remonte la
  progression de téléchargement au premier appel, `promptStreaming`
  streame (chunks cumulés ou delta fusionnés). Indisponible = raison en
  français simple selon le statut réel (navigateur non Chrome, page non
  sécurisée, machine insuffisante…), puis bascule Gemini automatique.
- **Proxy Gemini serveur** (`server/ai-proxy.mjs`, route standalone
  `POST /ai/chat` en SSE + `GET /ai/status`) : clé lue uniquement dans
  `GEMINI_API_KEY` (environnement ou `.env` du serveur), transmise en
  en-tête `x-goog-api-key` — jamais dans le bundle client, jamais en URL,
  jamais loggée. Cascade des trois modèles demandés : échec avant tout
  texte = modèle suivant ; échec en plein flux = pas de rejeu. Clé
  absente = erreur française claire dans le flux.
  Format d'appel (corrigé le 2026-12-27 sur demande du propriétaire,
  doc officielle consultée : https://aistudio.google.com/docs/text-generation.md
  et https://aistudio.google.com/docs/get-started?codelanguage=rest&hl=id) :
  API **Interactions**, `POST /v1beta/interactions?alt=sse`, body
  `{"model", "system_instruction", "input", "store": false, "stream": true}`
  — **aucun champ `messages`** (l'ancien format `contents`/
  `systemInstruction` de `streamGenerateContent` est abandonné).
  Prompt système = champ racine officiel `system_instruction` (contexte
  scène + protocole d'outils), renvoyé à chaque tour car propre à
  chaque interaction. Conversation en contexte = mode **stateless**
  officiel : `store: false` + `input` en tableau d'étapes
  `user_input`/`model_output` (contenu `[{type:"text", text}]`), plutôt
  que `previous_interaction_id` : l'éditeur renvoie déjà l'historique
  complet à chaque tour, la cascade peut changer de modèle, et rien
  n'est stocké côté Google. Réponse streamée parsée au format réel :
  événements SSE typés, texte en `step.delta` (`delta.type === "text"`),
  deltas de pensée ignorés. Limite honnête : les étapes `thought`
  (signatures) du modèle ne sont pas conservées entre tours puisque
  l'historique est reconstruit depuis le texte visible ; le protocole
  d'outils étant textuel (pas de function calling natif), cela ne
  bloque pas la boucle d'outils. Limite de débit par IP
  (30 demandes / 10 min) car la route est publique comme le reste du
  serveur : le quota de la clé du propriétaire est consommable par les
  visiteurs, risque documenté (quota Google AI Studio recommandé).
- **Espace Muse hébergé** : pas de route Gemini (aucune clé là-bas) ;
  LanguageModel reste utilisable, le 404 du proxy est expliqué
  simplement dans le panneau.
- **Agentique réel** : même registre d'outils que WebMCP (66 outils). Le
  modèle émet des blocs ` ```tool {"name","args"} ``` ` exécutés par le
  panneau, résultat renvoyé au modèle (6 tours max). Outils
  `consequential` = confirmation explicite de l'utilisateur dans le
  panneau avant exécution. Streaming visible des deux voies, bouton
  Stop, erreurs françaises + détail brut copiable.
- **Déploiement** : `deploy.yml` génère le `.env` déployé ; pour que le
  repli Gemini fonctionne en production, le secret GitHub
  **`GEMINI_API_KEY`** doit être créé par le propriétaire (même nom que
  la variable) — le workflow l'écrit dans le `.env` du bundle s'il
  existe, sinon ligne vide = repli désactivé proprement.

## Conséquences

- Tests : `client/test-ai-agent.ts` (LanguageModel simulé, raisons,
  protocole d'outils, client SSE, état local), `server/test-ai-proxy.mjs`
  (faux Gemini Interactions : body exact sans `messages`,
  `system_instruction`, étapes stateless, cascade, streaming
  `step.delta`, clé absente, clé jamais en URL),
  `server/test-standalone.mjs` (`/ai/status`, `/ai/chat` sans clé),
  grep du bundle client (aucune clé).
- Les noms de modèles sont ceux demandés par le propriétaire ; s'ils ne
  sont pas accessibles avec sa clé, la cascade le dit explicitement
  (détail des échecs) au lieu de simuler une réponse.
