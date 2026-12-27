// Test du proxy Gemini de l'agent IA (server/ai-proxy.mjs) :
//
//   node server/test-ai-proxy.mjs
//
// Faux serveur Gemini (fetchFn injecté) : streaming SSE, cascade de
// modèles gemini-4-hydrogen -> gemini-4-helium -> gemini-3.5-flash-lite,
// clé absente, clé en en-tête jamais en URL, échec en plein flux sans
// rejeu, validation des messages.
import { GEMINI_MODELS, createGeminiChat, validateAiMessages } from './ai-proxy.mjs';

let failed = false;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failed = true;
};

const sseResponse = (chunks) => new Response(
  chunks.map((text) => `data: ${JSON.stringify({
    candidates: [{ content: { parts: [{ text }] } }],
  })}\n\n`).join(''),
  { status: 200, headers: { 'content-type': 'text/event-stream' } },
);
const messages = [
  { role: 'system', content: 'Tu es un agent.' },
  { role: 'user', content: 'ajoute un cube rouge' },
];

// 1. Cascade : hydrogen échoue (404), helium répond en streaming.
{
  const calls = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url, opts) => {
      calls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
      if (url.includes('gemini-4-hydrogen')) {
        return new Response('model not found', { status: 404 });
      }
      return sseResponse(['Je vais ', 'ajouter un cube.']);
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('cascade hydrogen -> helium', result.ok && result.model === 'gemini-4-helium');
  check('ordre des modèles essayés',
    calls.length === 2
    && calls[0].url.includes('gemini-4-hydrogen')
    && calls[1].url.includes('gemini-4-helium'));
  check('streaming delta par delta',
    events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Je vais ajouter un cube.');
  check('événements model puis done',
    events[0].type === 'model' && events[events.length - 1].type === 'done');
  check('clé en en-tête, jamais dans l\'URL',
    calls.every((c) => c.headers['x-goog-api-key'] === 'cle-de-test-fictive'
      && !c.url.includes('cle-de-test-fictive')));
  check('systemInstruction + contents transmis',
    calls[1].body.systemInstruction.parts[0].text === 'Tu es un agent.'
    && calls[1].body.contents[0].role === 'user');
}

// 2. Tous les modèles échouent : erreur française + détail, dans l'ordre.
{
  const tried = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url) => {
      tried.push(GEMINI_MODELS.find((m) => url.includes(m)));
      return new Response('quota', { status: 429 });
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  const error = events.find((e) => e.type === 'error');
  check('cascade complète essayée dans l\'ordre',
    tried.join(',') === GEMINI_MODELS.join(','));
  check('échec total expliqué en français avec détail',
    !result.ok && error?.code === 'all_models_failed'
    && /Aucun des modèles Gemini/.test(error.message)
    && error.detail.includes('gemini-4-hydrogen'));
}

// 3. Clé absente : aucun appel réseau, message clair.
{
  let called = false;
  const events = [];
  const chat = createGeminiChat({
    apiKey: '',
    fetchFn: async () => { called = true; return sseResponse(['x']); },
  });
  const result = await chat(messages, (e) => events.push(e));
  const error = events.find((e) => e.type === 'error');
  check('clé absente : aucun appel, erreur no_api_key en français',
    !called && !result.ok && error?.code === 'no_api_key'
    && /GEMINI_API_KEY/.test(error.message));
}

// 4. Échec en plein flux : pas de rejeu sur le modèle suivant.
{
  const tried = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url) => {
      tried.push(url);
      return new Response(
        `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Début ' }] } }] })}\n\n`
        + `data: ${JSON.stringify({ error: { message: 'coupure' } })}\n\n`,
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('échec en plein flux : un seul modèle essayé, texte conservé',
    tried.length === 1 && !result.ok && result.code === 'mid_stream'
    && events.some((e) => e.type === 'delta' && e.text === 'Début '));
}

// 5. Validation des messages.
check('messages valides acceptés', validateAiMessages(messages)?.length === 2);
check('messages invalides rejetés',
  validateAiMessages(null) === null
  && validateAiMessages([]) === null
  && validateAiMessages([{ role: 'root', content: 'x' }]) === null
  && validateAiMessages([{ role: 'user', content: 42 }]) === null);

console.log(failed ? 'TEST PROXY IA : ÉCHEC' : 'TEST PROXY IA : OK (streaming, cascade, clé serveur uniquement)');
process.exit(failed ? 1 : 0);
