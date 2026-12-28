// Proxy Gemini en streaming pour l'agent IA de l'éditeur.
//
// Route servie par le standalone : POST /ai/chat { messages } (format
// interne éditeur -> serveur) -> flux SSE d'événements
// {type:"model"|"delta"|"error"|"done"}. L'appel sortant vers Gemini
// suit l'API Interactions officielle — body de base
// {"model": "...", "input": ..., "stream": true}, SANS champ "messages" —
// avec les mécanismes officiels pour le prompt système et la
// conversation en contexte (docs consultées le 2026-12-27 :
// https://aistudio.google.com/docs/text-generation.md, sections
// « System instructions » et « Stateless conversations »,
// https://aistudio.google.com/docs/get-started?codelanguage=rest&hl=id
// pour le streaming SSE, et le guide dédié
// https://aistudio.google.com/docs/streaming.md pour le format exact
// des événements streamés : interaction.created,
// interaction.status_update, step.start / step.delta (delta
// {type:"text", text}) / step.stop, interaction.completed, event
// error {error:{message,code}}, puis event done / data: [DONE]) :
//   - prompt système (contexte scène + protocole d'outils WebMCP) :
//     champ racine "system_instruction" (chaîne), renvoyé à chaque tour
//     car il est propre à chaque interaction ;
//   - conversation : mode stateless officiel, "store": false et "input"
//     = tableau d'étapes [{type:"user_input"|"model_output",
//     content:[{type:"text", text}]}] dans l'ordre. Pas de
//     previous_interaction_id : l'historique complet est déjà renvoyé par
//     l'éditeur à chaque tour, la cascade peut changer de modèle en cours
//     de route, et rien n'est stocké côté Google.
// La clé API vit
// UNIQUEMENT côté serveur, dans la variable d'environnement
// GEMINI_API_KEY (voir .env.example) : jamais dans le bundle client,
// jamais dans une URL (en-tête x-goog-api-key), jamais loggée.
//
// Modèles essayés dans l'ordre, en cascade, en commençant DIRECTEMENT
// par Helium : si un modèle échoue AVANT d'avoir émis le moindre
// texte, on passe au suivant ; un échec en plein flux n'est pas
// rejoué (le texte déjà affiché ne doit pas doubler).
//   1. gemini-4-helium (tel que demandé par le propriétaire, qui a
//      vérifié le 2026-12-27 que la même requête fonctionne depuis
//      Bruno : endpoint, clé et modèle sont bons, le bug était dans
//      notre code — voir standalone.mjs, déconnexion res.on('close')).
//      Note : la page modèle officielle liste « gemini-helium »
//      (https://aistudio.google.com/docs/models/gemini-helium) ; si
//      l'upstream rejetait un jour l'ID demandé, le statut et le corps
//      brut s'affichent dans l'erreur et le backup prend le relais.
//   2. gemini-3.5-flash-lite (backup)
// Timeout premier morceau, appliqué à CHAQUE modèle de la cascade : si
// au bout de 10 secondes aucun morceau de réponse streamée (premier
// delta texte step.delta) n'est arrivé, la connexion du modèle courant
// est coupée (abort) et on passe au backup. Une fois le premier morceau
// reçu, ce critère ne coupe plus rien : la réponse peut prendre son
// temps entre morceaux. Miroir côté client : GEMINI_MODELS dans
// client/src/aiAgent.ts.

export const GEMINI_MODELS = [
  'gemini-4-helium',
  'gemini-3.5-flash-lite',
];

// Modèles Gemini SÉLECTIONNABLES par le client (panneau assistant IA du
// clone VS Code, sélecteur type Copilot Chat) : liste blanche serveur —
// le client envoie un id, jamais une clé ni un modèle arbitraire. Ordre
// = ordre de secours : le modèle choisi est essayé d'abord, puis ceux
// qui le suivent dans cette liste (hydrogène -> hélium -> flash lite).
// Sans modèle demandé, la cascade par défaut de l'éditeur ci-dessus
// s'applique (hélium direct, hydrogène jamais par défaut).
export const GEMINI_SELECTABLE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-helium',
  'gemini-3.5-flash-lite',
];

/**
 * Valide le modèle demandé par le client.
 * - absent (undefined/null/"") -> null : cascade par défaut de l'éditeur ;
 * - id de la liste blanche -> l'id ;
 * - autre chose -> false : demande refusée (400 côté standalone).
 */
export function validateAiModel(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'string' && GEMINI_SELECTABLE_MODELS.includes(raw)) return raw;
  return false;
}

/** Cascade pour un modèle choisi : lui d'abord, puis les secours qui le
 *  suivent dans la liste blanche. Sans choix : cascade par défaut. */
export function geminiCascadeFor(model) {
  if (!model) return GEMINI_MODELS;
  const index = GEMINI_SELECTABLE_MODELS.indexOf(model);
  return index >= 0 ? GEMINI_SELECTABLE_MODELS.slice(index) : GEMINI_MODELS;
}

// Délai maximal avant le premier morceau de réponse streamée, par
// modèle. Injectable dans createGeminiChat (tests) ; 10 s en production.
export const GEMINI_FIRST_CHUNK_TIMEOUT_MS = 10_000;

// Endpoint officiel Interactions en SSE (exemple REST multi-tours de
// la doc : POST /v1beta/interactions?alt=sse, en-têtes x-goog-api-key
// + Api-Revision). Injectable dans createGeminiChat (tests faux
// serveur, endpoint alternatif auto-hébergé) ; officiel par défaut.
export const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions?alt=sse';
const GEMINI_API_REVISION = '2026-05-20';
export const AI_MAX_MESSAGES = 40;
export const AI_MAX_MESSAGE_CHARS = 24_000;

// Conversation interne -> étapes officielles de l'API Interactions
// (mode stateless) : user -> user_input, assistant -> model_output,
// contenu texte typé. Aucun champ "messages" ne part vers Gemini.
export function toGeminiSteps(messages) {
  return messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      type: m.role === 'assistant' ? 'model_output' : 'user_input',
      content: [{ type: 'text', text: m.content }],
    }));
}

// Body sortant de l'API Interactions : model + input (étapes) + stream,
// plus system_instruction (prompt système officiel) quand il y en a un,
// et store:false (stateless officiel : pas de stockage côté Google,
// historique renvoyé en entier à chaque tour).
export function toGeminiBody(model, messages) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  return {
    model,
    ...(system ? { system_instruction: system } : {}),
    input: toGeminiSteps(messages),
    store: false,
    stream: true,
  };
}

export function validateAiMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  if (raw.length > AI_MAX_MESSAGES) return null;
  const messages = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') return null;
    if (!['system', 'user', 'assistant'].includes(m.role)) return null;
    if (typeof m.content !== 'string' || m.content.length > AI_MAX_MESSAGE_CHARS) return null;
    messages.push({ role: m.role, content: m.content });
  }
  return messages;
}

function formatTimeout(timeoutMs) {
  return timeoutMs % 1000 === 0 ? `${timeoutMs / 1000} s` : `${timeoutMs} ms`;
}

// Texte d'une interaction complète (réponse non streamée, ou événement
// interaction.completed qui porterait steps/output_text) : sert de
// repli quand aucun delta texte n'a été émis, pour ne jamais rendre
// une réponse vide en silence.
export function extractInteractionText(interaction) {
  if (!interaction || typeof interaction !== 'object') return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text) {
    return interaction.output_text;
  }
  if (!Array.isArray(interaction.steps)) return '';
  const parts = [];
  for (const step of interaction.steps) {
    if (!step || step.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? step.content : [];
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text);
    }
    if (typeof step.text === 'string') parts.push(step.text);
  }
  return parts.join('');
}

async function streamOneModel({
  model, apiKey, messages, fetchFn, signal, emit,
  firstChunkTimeoutMs = GEMINI_FIRST_CHUNK_TIMEOUT_MS,
  interactionsUrl = GEMINI_INTERACTIONS_URL,
}) {
  const timeoutMs = Number.isFinite(firstChunkTimeoutMs) && firstChunkTimeoutMs > 0
    ? firstChunkTimeoutMs
    : null;
  // Contrôleur propre à cette tentative : il reçoit l'abandon de
  // l'utilisateur (signal parent, bouton Stop / déconnexion) ET le
  // timeout premier morceau, qui coupe la connexion de CE modèle pour
  // passer au backup sans abandonner la demande entière.
  const controller = new AbortController();
  let emitted = 0;
  let timedOut = false;
  let reader = null;
  // Diagnostic upstream, joint à CHAQUE erreur de cette tentative pour
  // qu'un retest soit diagnosticable en une capture : statut HTTP,
  // types d'événements SSE vus, début du flux brut.
  let upstreamStatus = null;
  const seenEventTypes = [];
  let rawSample = '';
  const diagnosticDetail = () => `statut HTTP upstream: ${upstreamStatus ?? 'aucun (pas de réponse reçue)'}\n`
    + `événements vus: ${seenEventTypes.join(', ') || 'aucun'}\n`
    + `début du flux brut: ${rawSample.slice(0, 500) || '(vide)'}`;
  const timeoutError = () => {
    const err = new Error(
      `Gemini ${model} : aucun morceau de réponse après ${formatTimeout(timeoutMs)}, `
      + 'connexion coupée et bascule sur le modèle de secours',
    );
    err.code = 'first_chunk_timeout';
    err.emitted = 0;
    err.detail = diagnosticDetail();
    return err;
  };
  // Le timeout fait aussi échouer l'attente en cours (fetch, lecture du
  // flux) même si le transport traîne à honorer l'abort : la bascule
  // vers le backup ne doit jamais rester bloquée sur un modèle muet.
  let rejectOnTimeout = null;
  const timeoutPromise = timeoutMs
    ? new Promise((_, reject) => { rejectOnTimeout = reject; })
    : null;
  // Évite un rejet non géré si le timeout tombe hors d'une attente ;
  // les Promise.race ci-dessous voient quand même le rejet.
  timeoutPromise?.catch(() => {});
  const timer = timeoutMs
    ? setTimeout(() => {
      // Premier morceau déjà reçu : ce critère ne coupe plus rien.
      if (emitted > 0) return;
      timedOut = true;
      controller.abort();
      reader?.cancel().catch(() => {});
      rejectOnTimeout?.(timeoutError());
    }, timeoutMs)
    : null;
  const clearTimer = () => { if (timer) clearTimeout(timer); };
  // Attente bornée par le timeout tant qu'aucun morceau n'est arrivé ;
  // ensuite, attente normale sans coupure sur ce critère.
  const awaitFirstChunk = (promise) => (timeoutPromise && emitted === 0
    ? Promise.race([promise, timeoutPromise])
    : promise);
  const onParentAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener?.('abort', onParentAbort, { once: true });
  try {
    const res = await awaitFirstChunk(fetchFn(interactionsUrl, {
      method: 'POST',
      // En-têtes exactement ceux de l'exemple REST officiel (et d'un
      // appel Bruno qui fonctionne, vérifié par le propriétaire) :
      // Content-Type, x-goog-api-key, Api-Revision. Rien d'autre —
      // pas d'Accept maison, la clé jamais dans l'URL ni loggée.
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': GEMINI_API_REVISION,
      },
      body: JSON.stringify(toGeminiBody(model, messages)),
      signal: controller.signal,
    }));
    upstreamStatus = res.status;
    if (timedOut && emitted === 0) {
      res.body?.cancel?.().catch(() => {});
      throw timeoutError();
    }
    if (!res.ok || !res.body) {
      const detail = res.body ? await awaitFirstChunk(res.text().catch(() => '')) : '';
      if (timedOut && emitted === 0) throw timeoutError();
      // Modèle rejeté / clé refusée / quota : statut + corps brut
      // upstream dans le détail, jamais un flux vide inexpliqué.
      const err = new Error(`Gemini ${model} : HTTP ${res.status}`);
      err.detail = `statut HTTP upstream: ${res.status}\n`
        + `corps brut upstream: ${detail.slice(0, 500) || '(vide)'}`;
      err.status = res.status;
      throw err;
    }
    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completedText = '';
    const emitText = (text) => {
      if (!text) return;
      if (emitted === 0) clearTimer();
      emitted += text.length;
      emit({ type: 'delta', text });
    };
    const handlePayload = (payload) => {
      const trimmed = payload.trim();
      if (!trimmed || trimmed === '[DONE]') return;
      let parsed;
      try { parsed = JSON.parse(trimmed); } catch { return; }
      // Format Interactions officiel (guide streaming) : événements typés
      // (event_type). Le texte arrive en step.delta avec delta
      // {type:"text", text:"..."} ; les deltas de pensée
      // (thought_signature, thought_summary) et les événements
      // techniques (interaction.created/status_update, step.start/stop)
      // sont ignorés. Seul un delta texte compte comme premier morceau
      // de réponse : ils ne désarment pas le timeout premier morceau.
      const eventType = typeof parsed?.event_type === 'string' ? parsed.event_type : '';
      if (eventType && seenEventTypes.length < 40) seenEventTypes.push(eventType);
      const errorPayload = parsed?.error
        ?? (eventType === 'error' ? parsed : null)
        ?? (parsed?.interaction?.status === 'failed' ? parsed.interaction : null);
      if (errorPayload) {
        const err = new Error(`Gemini ${model} : ${errorPayload.message ?? 'erreur du modèle'}`);
        err.detail = `${JSON.stringify(errorPayload).slice(0, 500)}\n${diagnosticDetail()}`;
        err.emitted = emitted;
        throw err;
      }
      if (eventType === 'step.delta'
        && (parsed.delta?.type === 'text' || parsed.delta?.type === undefined)
        && typeof parsed.delta?.text === 'string') {
        emitText(parsed.delta.text);
        return;
      }
      // Repli : interaction.completed (ou objet interaction nu) portant
      // le texte complet, utilisé seulement si aucun delta n'est venu.
      const whole = extractInteractionText(parsed?.interaction ?? parsed);
      if (whole) completedText = whole;
    };
    // Parseur SSE par blocs d'événement (ligne vide = fin d'événement),
    // pas ligne à ligne : les data: multi-lignes sont recollées, et le
    // JSON que l'exemple officiel met après un « data: » vide, sur la
    // ligne suivante sans préfixe, est rattaché à l'événement courant.
    let dataLines = [];
    const flushEvent = () => {
      if (dataLines.length === 0) return;
      const payload = dataLines.join('\n');
      dataLines = [];
      handlePayload(payload);
    };
    const handleLine = (line) => {
      const clean = line.replace(/\r$/, '');
      if (clean === '') { flushEvent(); return; }
      if (clean.startsWith(':')) return; // commentaire SSE (heartbeat)
      if (clean.startsWith('data:')) {
        dataLines.push(clean.slice(5).replace(/^ /, ''));
        return;
      }
      if (clean.startsWith('event:') || clean.startsWith('id:')
        || clean.startsWith('retry:')) return;
      // Ligne nue (continuation JSON sans préfixe data:) : rattachée.
      dataLines.push(clean);
    };
    for (;;) {
      const { done, value } = await awaitFirstChunk(reader.read());
      if (timedOut && emitted === 0) throw timeoutError();
      if (done) break;
      const chunkText = decoder.decode(value, { stream: true });
      if (rawSample.length < 600) rawSample += chunkText.slice(0, 600 - rawSample.length);
      buffer += chunkText;
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        handleLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf('\n');
      }
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
    flushEvent();
    if (timedOut && emitted === 0) throw timeoutError();
    // Aucun delta mais un texte complet dans l'événement de fin (ou une
    // réponse JSON non streamée) : on le relaie plutôt que du vide.
    if (emitted === 0 && completedText) emitText(completedText);
    if (emitted === 0) {
      // Flux terminé sans le moindre texte : échec explicite (cascade
      // vers le backup, puis erreur française + brut), jamais un
      // « done » vide silencieux après le seul événement model.
      const err = new Error(
        `Gemini ${model} : flux terminé sans aucun morceau de texte `
        + `(événements reçus : ${seenEventTypes.join(', ') || 'aucun'})`,
      );
      err.code = 'empty_stream';
      err.detail = diagnosticDetail();
      err.emitted = 0;
      throw err;
    }
    return emitted;
  } catch (err) {
    // Timeout premier morceau (et pas un abandon de l'utilisateur) :
    // erreur typée pour que la cascade passe au backup.
    if (timedOut && emitted === 0 && !signal?.aborted) throw timeoutError();
    // Échec réseau / lecture sans détail propre : joindre le
    // diagnostic upstream (statut, événements, brut) pour la capture.
    if (err && typeof err === 'object' && !err.detail
      && err.name !== 'AbortError' && !signal?.aborted) {
      err.detail = diagnosticDetail();
    }
    throw err;
  } finally {
    clearTimer();
    signal?.removeEventListener?.('abort', onParentAbort);
  }
}

/**
 * Crée le gestionnaire de chat Gemini.
 * emit(event) reçoit {type:"model"|"delta"|"error"|"done", ...}.
 * Ne lève pas : les échecs deviennent des événements error en français
 * simple, avec le détail brut séparé (copiable côté client).
 * firstChunkTimeoutMs : délai maximal avant le premier morceau de
 * réponse streamée, par modèle (défaut GEMINI_FIRST_CHUNK_TIMEOUT_MS,
 * 10 s) ; passé ce délai sans le moindre morceau, la connexion du
 * modèle est coupée et la cascade passe au backup. Injectable pour
 * les tests.
 */
export function createGeminiChat({
  apiKey,
  fetchFn = fetch,
  models = GEMINI_MODELS,
  firstChunkTimeoutMs = GEMINI_FIRST_CHUNK_TIMEOUT_MS,
  interactionsUrl = GEMINI_INTERACTIONS_URL,
} = {}) {
  return async function geminiChat(messages, emit, signal, options = {}) {
    // Modèle choisi par le client (déjà validé par validateAiModel côté
    // standalone ; revérifié ici : un id hors liste blanche retombe sur
    // la cascade par défaut, jamais sur un modèle arbitraire).
    const requested = validateAiModel(options?.model);
    const cascade = requested ? geminiCascadeFor(requested) : models;
    if (!apiKey) {
      emit({
        type: 'error',
        code: 'no_api_key',
        message: "L'IA locale de Chrome n'est pas disponible ici, et le repli "
          + 'Gemini n\'est pas configuré sur ce serveur : il manque la clé '
          + 'GEMINI_API_KEY dans les variables d\'environnement du serveur '
          + '(voir .env.example). Rien à saisir dans l\'éditeur : la clé ne '
          + 'doit jamais passer par le navigateur.',
        detail: 'GEMINI_API_KEY absente côté serveur',
      });
      return { ok: false, code: 'no_api_key' };
    }
    const failures = [];
    for (const model of cascade) {
      let emitted = 0;
      const trackingEmit = (event) => {
        if (event.type === 'delta') emitted += event.text.length;
        emit(event);
      };
      try {
        emit({ type: 'model', model });
        await streamOneModel({
          model, apiKey, messages, fetchFn, signal, emit: trackingEmit,
          firstChunkTimeoutMs, interactionsUrl,
        });
        emit({ type: 'done', model });
        return { ok: true, model };
      } catch (err) {
        // Abandon de l'utilisateur (Stop / déconnexion) : on arrête tout,
        // sans essayer le backup. Le timeout premier morceau, lui, arrive
        // en erreur typée first_chunk_timeout et continue la cascade.
        if (signal?.aborted || err?.name === 'AbortError') {
          return { ok: false, code: 'aborted' };
        }
        failures.push(`${model} : ${err instanceof Error ? err.message : String(err)}`
          + (err?.detail ? `\n  brut : ${err.detail}` : ''));
        if (emitted > 0) {
          // Échec en plein flux : pas de rejeu sur un autre modèle.
          emit({
            type: 'error',
            code: 'mid_stream',
            message: `La réponse de ${model} s'est interrompue en cours de route. `
              + 'Le texte déjà affiché est conservé ; réessaie ta demande.',
            detail: failures.join('\n'),
          });
          return { ok: false, code: 'mid_stream', model };
        }
        // Sinon (échec ou timeout premier morceau avant tout texte) :
        // modèle suivant dans la cascade.
      }
    }
    emit({
      type: 'error',
      code: 'all_models_failed',
      message: "Aucun des modèles Gemini n'a répondu ("
        + `${cascade.join(', ')}). Vérifie la clé GEMINI_API_KEY du serveur `
        + 'et que ces modèles sont bien accessibles avec elle, puis réessaie.',
      detail: failures.join('\n'),
    });
    return { ok: false, code: 'all_models_failed' };
  };
}
