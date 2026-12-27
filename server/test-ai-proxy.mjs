// Test du proxy Gemini de l'agent IA (server/ai-proxy.mjs) :
//
//   node server/test-ai-proxy.mjs
//
// Faux serveur Gemini (fetchFn injecté) : API Interactions, body sortant
// {"model","system_instruction","input":[étapes],"store":false,
// "stream":true} (aucun champ "messages"), streaming
// SSE step.delta, cascade gemini-4-hydrogen -> gemini-4-helium ->
// gemini-3.5-flash-lite, clé absente, clé en en-tête jamais en URL, échec
// en plein flux sans rejeu, validation des messages internes.
import { GEMINI_MODELS, createGeminiChat, toGeminiBody, validateAiMessages } from './ai-proxy.mjs';

let failed = false;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failed = true;
};

// Flux SSE au format Interactions : interaction.created, step.start,
// step.delta {delta:{type:"text",text}}, interaction.completed.
const sseResponse = (chunks) => new Response(
  'event: interaction.created\n'
  + `data: ${JSON.stringify({ interaction: { id: 'v1_test', status: 'in_progress' }, event_type: 'interaction.created' })}\n\n`
  + 'event: step.start\n'
  + `data: ${JSON.stringify({ index: 0, step: { type: 'thought' }, event_type: 'step.start' })}\n\n`
  + 'event: step.delta\n'
  + `data: ${JSON.stringify({ index: 0, delta: { signature: 'abc', type: 'thought_signature' }, event_type: 'step.delta' })}\n\n`
  + chunks.map((text) => 'event: step.delta\n' + `data: ${JSON.stringify({
    index: 1, delta: { text, type: 'text' }, event_type: 'step.delta',
  })}\n\n`).join('')
  + 'event: interaction.completed\n'
  + `data: ${JSON.stringify({ interaction: { id: 'v1_test', status: 'completed' }, event_type: 'interaction.completed' })}\n\n`,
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
      const body = JSON.parse(opts.body);
      calls.push({ url, headers: opts.headers, body });
      if (body.model === 'gemini-4-hydrogen') {
        return new Response('model not found', { status: 404 });
      }
      return sseResponse(['Je vais ', 'ajouter un cube.']);
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('cascade hydrogen -> helium', result.ok && result.model === 'gemini-4-helium');
  check('ordre des modèles essayés (champ model du body)',
    calls.length === 2
    && calls[0].body.model === 'gemini-4-hydrogen'
    && calls[1].body.model === 'gemini-4-helium');
  check('endpoint Interactions en SSE (chemin /v1beta/interactions)',
    calls.every((c) => new URL(c.url).pathname === '/v1beta/interactions'
      && c.url === 'https://generativelanguage.googleapis.com/v1beta/interactions?alt=sse'));
  check('streaming delta par delta',
    events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Je vais ajouter un cube.');
  check('événements model puis done',
    events[0].type === 'model' && events[events.length - 1].type === 'done');
  check('clé en en-tête, jamais dans l\'URL',
    calls.every((c) => c.headers['x-goog-api-key'] === 'cle-de-test-fictive'
      && !c.url.includes('cle-de-test-fictive')));
  check('body sortant Interactions, sans "messages" ni ancien format',
    calls.every((c) => Object.keys(c.body).sort().join(',')
        === 'input,model,store,stream,system_instruction'
      && c.body.stream === true && c.body.store === false
      && !('messages' in c.body) && !('contents' in c.body)
      && !('systemInstruction' in c.body)));
  check('prompt système en system_instruction officiel',
    calls[1].body.system_instruction === 'Tu es un agent.');
  check('conversation en étapes stateless user_input/model_output',
    JSON.stringify(calls[1].body.input) === JSON.stringify([
      { type: 'user_input', content: [{ type: 'text', text: 'ajoute un cube rouge' }] },
    ]));
}

// 2. Tous les modèles échouent : erreur française + détail, dans l'ordre.
{
  const tried = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url, opts) => {
      tried.push(JSON.parse(opts.body).model);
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
        'event: step.delta\n'
        + `data: ${JSON.stringify({ index: 1, delta: { text: 'Début ', type: 'text' }, event_type: 'step.delta' })}\n\n`
        + 'event: error\n'
        + `data: ${JSON.stringify({ error: { message: 'coupure' }, event_type: 'error' })}\n\n`,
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

// 6. toGeminiBody : forme complète officielle, historique multi-tours.
{
  const body = toGeminiBody('gemini-4-hydrogen', [
    { role: 'system', content: 'SYS' },
    { role: 'user', content: 'salut' },
    { role: 'assistant', content: 'bonjour' },
    { role: 'user', content: 'ajoute un cube' },
  ]);
  check('toGeminiBody = {model, system_instruction, input:[étapes], store:false, stream:true}',
    JSON.stringify(body) === JSON.stringify({
      model: 'gemini-4-hydrogen',
      system_instruction: 'SYS',
      input: [
        { type: 'user_input', content: [{ type: 'text', text: 'salut' }] },
        { type: 'model_output', content: [{ type: 'text', text: 'bonjour' }] },
        { type: 'user_input', content: [{ type: 'text', text: 'ajoute un cube' }] },
      ],
      store: false,
      stream: true,
    }));
  const bare = toGeminiBody('gemini-3.5-flash-lite', [{ role: 'user', content: 'salut' }]);
  check('sans prompt système : pas de system_instruction',
    !('system_instruction' in bare) && bare.input.length === 1);
}

console.log(failed ? 'TEST PROXY IA : ÉCHEC' : 'TEST PROXY IA : OK (Interactions {model,system_instruction,input:[étapes],store:false,stream}, cascade, clé serveur uniquement)');
process.exit(failed ? 1 : 0);
