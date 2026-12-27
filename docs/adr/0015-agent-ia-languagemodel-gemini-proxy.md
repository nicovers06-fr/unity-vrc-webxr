# ADR-0015 — Agent IA : LanguageModel Chrome en priorité, proxy Gemini streaming côté serveur

Statut : accepté (demande du propriétaire, 2026-12-27).

## Contexte

Le propriétaire demande un agent IA intégré à l'éditeur, activable ou
désactivable via un menu de la topbar : priorité à l'API `LanguageModel`
de Chrome (Prompt API, modèle local téléchargé au premier appel), sinon
Gemini en commençant **directement** sur `gemini-4-helium`, avec
`gemini-3.5-flash-lite` en backup. La clé API est fournie en variable
d'environnement ; une route API serveur en streaming fait proxy pour
Gemini (jamais pour LanguageModel, qui est local). Si LanguageModel est
indisponible, l'éditeur explique simplement pourquoi. Ajustement du
propriétaire (2026-12-27) : si un modèle Gemini n'envoie aucun morceau
de réponse streamée au bout de **10 secondes**, couper sa connexion et
passer au backup.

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
  jamais loggée. Cascade directe `gemini-4-helium` →
  `gemini-3.5-flash-lite` (backup) : échec avant tout texte = modèle
  suivant ; échec en plein flux = pas de rejeu. **Timeout premier
  morceau de 10 s, appliqué à chaque modèle** (`GEMINI_FIRST_CHUNK_TIMEOUT_MS`
  dans `server/ai-proxy.mjs`, exposé par `GET /ai/status` et `/health`) :
  le délai court dès l'appel au modèle ; si aucun morceau de réponse
  streamée (premier delta texte `step.delta` — les événements
  techniques et de pensée ne comptent pas) n'est arrivé au bout de
  10 s, la connexion du modèle courant est coupée (abort propre à la
  tentative) et la cascade passe au backup. Une fois le premier
  morceau reçu, ce critère ne coupe plus rien. L'abandon utilisateur
  (Stop / déconnexion) reste distinct : il arrête tout, sans bascule.
  Clé absente = erreur française claire dans le flux.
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
  Correction 2026-12-27 (bug production « flux SSE fermé sans delta
  ni done », seul l'événement `model` arrivait) : la cause n'était ni
  le schéma Interactions (revérifié champ par champ contre la doc
  officielle : endpoint, en-têtes `x-goog-api-key` + `Api-Revision:
  2026-05-20`, `system_instruction` chaîne, étapes
  `user_input`/`model_output`, `store: false`, `stream: true`,
  événements `step.delta`/`error`/`done`) ni le parseur, mais le
  standalone qui détectait la déconnexion via `req.on('close')` —
  sous Node cet événement se déclenche dès le corps de requête lu,
  donc l'appel Gemini était aborté en quelques ms. Déconnexion =
  `res.on('close')` avant fin de réponse. Le propriétaire a confirmé
  que la même requête fonctionne depuis Bruno (endpoint, clé et
  modèle `gemini-4-helium` bons) : la cascade garde donc l'ID demandé
  tel quel — la page modèle officielle liste `gemini-helium`, et si
  l'upstream rejetait un jour l'ID demandé, statut + corps brut
  s'afficheront et le backup prendra le relais. Toute erreur upstream affiche
  désormais statut HTTP, événements vus et début du flux brut.
  Régression couverte par `server/test-standalone.mjs` (faux upstream
  lent + rejet 404 puis backup streamé).
- **Espace Muse hébergé** : pas de route Gemini (aucune clé là-bas) ;
  LanguageModel reste utilisable, le 404 du proxy est expliqué
  simplement dans le panneau.
- **Agentique réel** : même registre d'outils que WebMCP (66 outils à l'époque, 67 depuis ADR-0016). Le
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
  protocole d'outils, client SSE, état local, cascade et timeout
  miroirs), `server/test-ai-proxy.mjs`
  (faux Gemini Interactions : body exact sans `messages`,
  `system_instruction`, étapes stateless, cascade directe
  helium → flash-lite, streaming `step.delta`, timeout premier morceau
  à délai injectable — modèle muet avant en-têtes ou flux muet coupé
  par abort puis backup, premier morceau rapide sans bascule malgré
  suite lente, timeout sur chaque modèle, abandon utilisateur sans
  bascule —, clé absente, clé jamais en URL),
  `server/test-standalone.mjs` (`/ai/status` et `/health` : cascade
  sans modèle retiré et `firstChunkTimeoutMs` 10 000, `/ai/chat` sans
  clé), grep du bundle client (aucune clé).
- Les noms de modèles sont ceux demandés par le propriétaire ; s'ils ne
  sont pas accessibles avec sa clé, la cascade le dit explicitement
  (détail des échecs) au lieu de simuler une réponse.

## Addendum 2026-12-27 — flux sans texte (bug production)

Signalé en production : seul l'événement `{"type":"model",...}`
arrivait, puis plus rien. Durcissement du streaming, aligné sur le
guide officiel (https://aistudio.google.com/docs/streaming.md) :
parseur SSE par blocs d'événement (data multi-lignes recollées, JSON
après un `data:` vide rattaché, CRLF, découpage réseau arbitraire),
format complet `interaction.created` → `step.delta` texte →
`interaction.completed` → `[DONE]`, repli sur le texte complet de
`interaction.completed`/réponse JSON si aucun delta, et surtout :
un flux terminé **sans aucun texte** est un échec explicite —
bascule sur le backup, puis erreur française avec le brut
(événements vus, début du flux) — jamais un `done` vide silencieux.
Côté serveur : en-têtes anti-buffering (`x-accel-buffering: no`,
`cache-control: no-cache, no-transform`), `flushHeaders`, socket
sans délai, heartbeat SSE en commentaire. Côté client : même
parseur par blocs, heartbeats ignorés, flux sans texte = erreur
explicite dans le panneau.

## Addendum 2026-12-27 — conversation : avis unique et bloc Réflexion

Demande du propriétaire : ne pas répéter le gros bloc « IA locale
indisponible » à chaque message, et passer en réflexion toutes les
actions avant la réponse finale.

- **Avis unique** : la disponibilité LanguageModel est vérifiée au
  début de la conversation (`availability()` à l'ouverture du panneau,
  sans téléchargement) ; si l'IA locale est indisponible, le gros bloc
  d'explication en français simple est inséré **une seule fois, en
  tête de la conversation**. La décision est une fonction pure
  (`localAiNotice` dans `client/src/aiAgent.ts`, testée dans
  `client/test-ai-agent.ts`) : première observation indisponible =
  gros bloc ; situation inchangée = aucun avis, quel que soit le
  nombre de messages ; changement de situation (disponible ↔
  indisponible) = **court avis** dans le bloc Réflexion, jamais le
  gros bloc.
- **Bloc « Réflexion » dépliable** par demande (`AiPanel.tsx`) :
  statuts (backend, modèle, bascule backup), appels d'outils WebMCP
  (en cours → fait/échec + détail copiable), confirmations/refus,
  texte intermédiaire du modèle et courts avis y vivent ; la réponse
  finale streamée reste **hors** du bloc. **Déplié par défaut tant
  qu'il n'est pas terminé** (actions visibles en direct), **replié
  par défaut une fois terminé** (le choix manuel pendant le travail
  est réinitialisé à la fin pour appliquer ce défaut, puis
  dépliage/repliage manuel libre, nombre d'étapes en en-tête). La
  confirmation d'action sensible reste hors du bloc ; erreurs, arrêt
  et limite d'actions sont des messages finaux visibles. Les
  arguments de confirmation sont tronqués (un zip base64 de
  `import_project_zip`, ADR-0016, n'est jamais affiché en entier).
- Le registre d'outils de l'agent suit WebMCP : **67 outils** depuis
  `import_project_zip` (ADR-0016), **70 outils** depuis
  `set_interaction`/`interact_object` (ADR-0019) et `get_room_link`
  (ADR-0022) — addendum d'audit documentation, 2026-12-27.
