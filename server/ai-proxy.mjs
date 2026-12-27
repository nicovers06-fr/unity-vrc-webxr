// Proxy Gemini en streaming pour l'agent IA de l'éditeur.
//
// Route servie par le standalone : POST /ai/chat { messages } -> flux SSE
// d'événements {type:"model"|"delta"|"error"|"done"}. La clé API vit
// UNIQUEMENT côté serveur, dans la variable d'environnement
// GEMINI_API_KEY (voir .env.example) : jamais dans le bundle client,
// jamais dans une URL (en-tête x-goog-api-key), jamais loggée.
//
// Modèles essayés dans l'ordre, en cascade : si un modèle échoue AVANT
// d'avoir émis le moindre texte, on passe au suivant ; un échec en plein
// flux n'est pas rejoué (le texte déjà affiché ne doit pas doubler).
//   1. gemini-4-hydrogen
//   2. gemini-4-helium
//   3. gemini-3.5-flash-lite
// Miroir côté client : GEMINI_MODELS dans client/src/aiAgent.ts.

export const GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-helium',
  'gemini-3.5-flash-lite',
];

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const AI_MAX_MESSAGES = 40;
export const AI_MAX_MESSAGE_CHARS = 24_000;

function toGeminiBody(messages) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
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

async function streamOneModel({ model, apiKey, body, fetchFn, signal, emit }) {
  const url = `${GEMINI_BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      // Clé en en-tête uniquement : jamais dans l'URL, jamais loggée.
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = res.body ? await res.text().catch(() => '') : '';
    const err = new Error(`Gemini ${model} : HTTP ${res.status}`);
    err.detail = detail.slice(0, 500);
    err.status = res.status;
    throw err;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let emitted = 0;
  const handleLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let parsed;
    try { parsed = JSON.parse(payload); } catch { return; }
    if (parsed?.error) {
      const err = new Error(`Gemini ${model} : ${parsed.error.message ?? 'erreur du modèle'}`);
      err.detail = JSON.stringify(parsed.error).slice(0, 500);
      err.emitted = emitted;
      throw err;
    }
    const parts = parsed?.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      if (typeof part?.text === 'string' && part.text) {
        emitted += part.text.length;
        emit({ type: 'delta', text: part.text });
      }
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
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
  return emitted;
}

/**
 * Crée le gestionnaire de chat Gemini.
 * emit(event) reçoit {type:"model"|"delta"|"error"|"done", ...}.
 * Ne lève pas : les échecs deviennent des événements error en français
 * simple, avec le détail brut séparé (copiable côté client).
 */
export function createGeminiChat({ apiKey, fetchFn = fetch, models = GEMINI_MODELS } = {}) {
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
    const body = toGeminiBody(messages);
    const failures = [];
    for (const model of models) {
      let emitted = 0;
      const trackingEmit = (event) => {
        if (event.type === 'delta') emitted += event.text.length;
        emit(event);
      };
      try {
        emit({ type: 'model', model });
        await streamOneModel({ model, apiKey, body, fetchFn, signal, emit: trackingEmit });
        emit({ type: 'done', model });
        return { ok: true, model };
      } catch (err) {
        if (err?.name === 'AbortError') return { ok: false, code: 'aborted' };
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
        // Sinon : modèle suivant dans la cascade.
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
