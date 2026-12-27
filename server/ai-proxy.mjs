// Proxy Gemini en streaming pour l'agent IA de l'éditeur.
//
// Route servie par le standalone : POST /ai/chat { messages } (format
// interne éditeur -> serveur) -> flux SSE d'événements
// {type:"model"|"delta"|"error"|"done"}. L'appel sortant vers Gemini
// suit l'API Interactions officielle — body de base
// {"model": "...", "input": ..., "stream": true}, SANS champ "messages" —
// avec les mécanismes officiels pour le prompt système et la
// conversation en contexte (doc consultée le 2026-12-27 :
// https://aistudio.google.com/docs/text-generation.md, sections
// « System instructions » et « Stateless conversations », et
// https://aistudio.google.com/docs/get-started?codelanguage=rest&hl=id
// pour le streaming SSE step.delta) :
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
// par gemini-4-helium : si un modèle échoue AVANT d'avoir émis le
// moindre texte, on passe au suivant ; un échec en plein flux n'est pas
// rejoué (le texte déjà affiché ne doit pas doubler).
//   1. gemini-4-helium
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

// Délai maximal avant le premier morceau de réponse streamée, par
// modèle. Injectable dans createGeminiChat (tests) ; 10 s en production.
export const GEMINI_FIRST_CHUNK_TIMEOUT_MS = 10_000;

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions?alt=sse';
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

async function streamOneModel({
  model, apiKey, messages, fetchFn, signal, emit,
  firstChunkTimeoutMs = GEMINI_FIRST_CHUNK_TIMEOUT_MS,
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
  const timeoutError = () => {
    const err = new Error(
      `Gemini ${model} : aucun morceau de réponse après ${formatTimeout(timeoutMs)}, `
      + 'connexion coupée et bascule sur le modèle de secours',
    );
    err.code = 'first_chunk_timeout';
    err.emitted = 0;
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
    const res = await awaitFirstChunk(fetchFn(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        // Clé en en-tête uniquement : jamais dans l'URL, jamais loggée.
        'x-goog-api-key': apiKey,
        'Api-Revision': GEMINI_API_REVISION,
      },
      body: JSON.stringify(toGeminiBody(model, messages)),
      signal: controller.signal,
    }));
    if (timedOut && emitted === 0) {
      res.body?.cancel?.().catch(() => {});
      throw timeoutError();
    }
    if (!res.ok || !res.body) {
      const detail = res.body ? await awaitFirstChunk(res.text().catch(() => '')) : '';
      if (timedOut && emitted === 0) throw timeoutError();
      const err = new Error(`Gemini ${model} : HTTP ${res.status}`);
      err.detail = detail.slice(0, 500);
      err.status = res.status;
      throw err;
    }
    reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let parsed;
      try { parsed = JSON.parse(payload); } catch { return; }
      // Format Interactions : événements typés (event_type). Le texte arrive
      // en step.delta avec delta {type:"text", text:"..."} ; les deltas de
      // pensée (thought_signature…) et les autres événements sont ignorés.
      // Seul un delta texte compte comme premier morceau de réponse : les
      // événements techniques ou de pensée ne désarment pas le timeout.
      const errorPayload = parsed?.error
        ?? (parsed?.event_type === 'error' ? parsed : null)
        ?? (parsed?.interaction?.status === 'failed' ? parsed.interaction : null);
      if (errorPayload) {
        const err = new Error(`Gemini ${model} : ${errorPayload.message ?? 'erreur du modèle'}`);
        err.detail = JSON.stringify(errorPayload).slice(0, 500);
        err.emitted = emitted;
        throw err;
      }
      if (parsed?.event_type === 'step.delta'
        && parsed.delta?.type === 'text'
        && typeof parsed.delta.text === 'string' && parsed.delta.text) {
        if (emitted === 0) clearTimer();
        emitted += parsed.delta.text.length;
        emit({ type: 'delta', text: parsed.delta.text });
      }
    };
    for (;;) {
      const { done, value } = await awaitFirstChunk(reader.read());
      if (timedOut && emitted === 0) throw timeoutError();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        handleLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        nl = buffer.indexOf('\n');
      }
    }
    if (buffer.trim()) handleLine(buffer);
    if (timedOut && emitted === 0) throw timeoutError();
    return emitted;
  } catch (err) {
    // Timeout premier morceau (et pas un abandon de l'utilisateur) :
    // erreur typée pour que la cascade passe au backup.
    if (timedOut && emitted === 0 && !signal?.aborted) throw timeoutError();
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
} = {}) {
  return async function geminiChat(messages, emit, signal) {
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
    for (const model of models) {
      let emitted = 0;
      const trackingEmit = (event) => {
        if (event.type === 'delta') emitted += event.text.length;
        emit(event);
      };
      try {
        emit({ type: 'model', model });
        await streamOneModel({
          model, apiKey, messages, fetchFn, signal, emit: trackingEmit, firstChunkTimeoutMs,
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
        failures.push(`${model} : ${err instanceof Error ? err.message : String(err)}`);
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
        + `${models.join(', ')}). Vérifie la clé GEMINI_API_KEY du serveur `
        + 'et que ces modèles sont bien accessibles avec elle, puis réessaie.',
      detail: failures.join('\n'),
    });
    return { ok: false, code: 'all_models_failed' };
  };
}
