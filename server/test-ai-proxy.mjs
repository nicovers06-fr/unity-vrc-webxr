// Test du proxy Gemini de l'agent IA (server/ai-proxy.mjs) :
//
//   node server/test-ai-proxy.mjs
//
// Faux serveur Gemini (fetchFn injecté) : API Interactions, body sortant
// {"model","system_instruction","input":[étapes],"store":false,
// "stream":true} (aucun champ "messages"), streaming SSE step.delta,
// cascade directe gemini-4-helium -> gemini-3.5-flash-lite (aucun autre
// modèle appelé), timeout premier morceau (10 s en production, délai
// injectable ici) : modèle muet coupé (abort) puis backup, premier
// morceau rapide = pas de bascule même si la suite traîne, clé absente,
// clé en en-tête jamais en URL, échec en plein flux sans rejeu,
// abandon utilisateur distinct du timeout, validation des messages.
import {
  GEMINI_FIRST_CHUNK_TIMEOUT_MS, GEMINI_MODELS, GEMINI_SELECTABLE_MODELS,
  createGeminiChat, geminiCascadeFor, toGeminiBody, validateAiMessages,
  validateAiModel,
} from './ai-proxy.mjs';

let failed = false;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failed = true;
};
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Flux SSE au format officiel du guide streaming Interactions
// (https://aistudio.google.com/docs/streaming.md, consulté 2026-12-27) :
// interaction.created, interaction.status_update, step.start thought,
// step.delta thought_signature, step.stop, step.start model_output,
// step.delta {delta:{text,type:"text"}}, step.stop,
// interaction.completed (JSON après un « data: » vide, comme dans
// l'exemple officiel), event done / data: [DONE].
const sseText = (chunks) => 'event: interaction.created\n'
  + `data: ${JSON.stringify({ interaction: { id: 'v1_test', status: 'in_progress', object: 'interaction', model: 'gemini-4-helium' }, event_type: 'interaction.created' })}\n\n`
  + 'event: interaction.status_update\n'
  + `data: ${JSON.stringify({ interaction_id: 'v1_test', status: 'in_progress', event_type: 'interaction.status_update' })}\n\n`
  + 'event: step.start\n'
  + `data: ${JSON.stringify({ index: 0, step: { type: 'thought' }, event_type: 'step.start' })}\n\n`
  + 'event: step.delta\n'
  + `data: ${JSON.stringify({ index: 0, delta: { signature: 'abc', type: 'thought_signature' }, event_type: 'step.delta' })}\n\n`
  + 'event: step.stop\n'
  + `data: ${JSON.stringify({ index: 0, event_type: 'step.stop' })}\n\n`
  + 'event: step.start\n'
  + `data: ${JSON.stringify({ index: 1, step: { type: 'model_output' }, event_type: 'step.start' })}\n\n`
  + chunks.map((text) => 'event: step.delta\n' + `data: ${JSON.stringify({
    index: 1, delta: { text, type: 'text' }, event_type: 'step.delta',
  })}\n\n`).join('')
  + 'event: step.stop\n'
  + `data: ${JSON.stringify({ index: 1, event_type: 'step.stop' })}\n\n`
  + 'event: interaction.completed\n'
  + 'data: \n'
  + `${JSON.stringify({ interaction: { id: 'v1_test', status: 'completed', usage: { total_tokens: 346, total_input_tokens: 11, total_output_tokens: 90 }, object: 'interaction', model: 'gemini-4-helium' }, event_type: 'interaction.completed' })}\n\n`
  + 'event: done\n'
  + 'data: [DONE]\n\n';
const sseResponse = (chunks) => new Response(sseText(chunks), {
  status: 200, headers: { 'content-type': 'text/event-stream' },
});
const deltaEvent = (text) => 'event: step.delta\n'
  + `data: ${JSON.stringify({ index: 1, delta: { text, type: 'text' }, event_type: 'step.delta' })}\n\n`;
const messages = [
  { role: 'system', content: 'Tu es un agent.' },
  { role: 'user', content: 'ajoute un cube rouge' },
];

// 0. Cascade et timeout de production.
check('cascade directe helium -> flash-lite, aucun autre modèle',
  GEMINI_MODELS.join(',') === 'gemini-4-helium,gemini-3.5-flash-lite');
check('timeout premier morceau de production = 10 s',
  GEMINI_FIRST_CHUNK_TIMEOUT_MS === 10_000);

// 1. Cascade : helium échoue (404), le backup flash-lite répond.
{
  const calls = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, headers: opts.headers, body });
      if (body.model === 'gemini-4-helium') {
        return new Response('model not found', { status: 404 });
      }
      return sseResponse(['Je vais ', 'ajouter un cube.']);
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('démarrage direct sur helium, backup flash-lite après échec',
    result.ok && result.model === 'gemini-3.5-flash-lite');
  check('ordre des modèles essayés (champ model du body)',
    calls.length === 2
    && calls[0].body.model === 'gemini-4-helium'
    && calls[1].body.model === 'gemini-3.5-flash-lite');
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
  check('en-têtes officiels champ par champ, rien d\'autre (content-type, x-goog-api-key, Api-Revision)',
    calls.every((c) => JSON.stringify(Object.keys(c.headers).sort())
        === JSON.stringify(['Api-Revision', 'content-type', 'x-goog-api-key'])
      && c.headers['content-type'] === 'application/json'
      && c.headers['Api-Revision'] === '2026-05-20'));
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
  check('cascade complète essayée dans l\'ordre, aucun autre modèle',
    tried.join(',') === 'gemini-4-helium,gemini-3.5-flash-lite');
  check('échec total expliqué en français avec détail',
    !result.ok && error?.code === 'all_models_failed'
    && /Aucun des modèles Gemini/.test(error.message)
    && error.detail.includes('gemini-4-helium')
    && error.detail.includes('gemini-3.5-flash-lite'));
  check('rejet upstream : statut HTTP + corps brut dans le détail affiché',
    error.detail.includes('statut HTTP upstream: 429')
    && error.detail.includes('corps brut upstream: quota'));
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

// 4. Échec en plein flux : pas de rejeu sur le backup.
{
  const tried = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url, opts) => {
      tried.push(JSON.parse(opts.body).model);
      return new Response(
        deltaEvent('Début ')
        + 'event: error\n'
        + `data: ${JSON.stringify({ error: { message: 'coupure' }, event_type: 'error' })}\n\n`,
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('échec en plein flux : un seul modèle essayé, texte conservé',
    tried.join(',') === 'gemini-4-helium' && !result.ok && result.code === 'mid_stream'
    && events.some((e) => e.type === 'delta' && e.text === 'Début '));
}

// 5. Timeout premier morceau, serveur muet avant les en-têtes : helium
//    ne répond jamais (fetch en attente), au bout du délai injecté sa
//    connexion est coupée (abort) et le backup répond.
{
  const tried = [];
  const signals = new Map();
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    firstChunkTimeoutMs: 60,
    fetchFn: (url, opts) => {
      const { model } = JSON.parse(opts.body);
      tried.push(model);
      signals.set(model, opts.signal);
      if (model === 'gemini-4-helium') {
        // Serveur muet : la promesse ne se règle que sur abort, comme
        // le vrai fetch quand la connexion est coupée.
        return new Promise((_, reject) => {
          opts.signal.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          }, { once: true });
        });
      }
      return Promise.resolve(sseResponse(['Réponse du backup.']));
    },
  });
  const startedAt = Date.now();
  const result = await chat(messages, (e) => events.push(e));
  const elapsed = Date.now() - startedAt;
  check('muet avant en-têtes : abort après le délai puis backup répond',
    result.ok && result.model === 'gemini-3.5-flash-lite' && elapsed >= 50,
    `${elapsed} ms`);
  check('muet avant en-têtes : connexion helium coupée (signal aborté)',
    signals.get('gemini-4-helium')?.aborted === true
    && signals.get('gemini-3.5-flash-lite')?.aborted === false);
  check('muet avant en-têtes : ordre helium puis backup, texte du backup seul',
    tried.join(',') === 'gemini-4-helium,gemini-3.5-flash-lite'
    && events.filter((e) => e.type === 'model').map((e) => e.model).join(',')
      === 'gemini-4-helium,gemini-3.5-flash-lite'
    && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Réponse du backup.');
}

// 6. Timeout premier morceau, flux muet après les en-têtes : helium
//    répond 200 mais n'envoie aucun morceau ; coupé, backup répond.
//    Les événements techniques/pensée ne comptent pas comme morceau.
{
  const tried = [];
  const signals = new Map();
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    firstChunkTimeoutMs: 60,
    fetchFn: async (url, opts) => {
      const { model } = JSON.parse(opts.body);
      tried.push(model);
      signals.set(model, opts.signal);
      if (model === 'gemini-4-helium') {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            // Événements techniques + pensée, mais aucun texte.
            controller.enqueue(encoder.encode(
              'event: interaction.created\n'
              + `data: ${JSON.stringify({ interaction: { id: 'v1_muet', status: 'in_progress' }, event_type: 'interaction.created' })}\n\n`
              + 'event: step.delta\n'
              + `data: ${JSON.stringify({ index: 0, delta: { signature: 'abc', type: 'thought_signature' }, event_type: 'step.delta' })}\n\n`,
            ));
            opts.signal.addEventListener('abort', () => {
              try { controller.error(new Error('aborted')); } catch { /* déjà fermé */ }
            }, { once: true });
          },
        });
        return new Response(stream, {
          status: 200, headers: { 'content-type': 'text/event-stream' },
        });
      }
      return sseResponse(['Backup après flux muet.']);
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('flux muet après en-têtes : coupé puis backup répond',
    result.ok && result.model === 'gemini-3.5-flash-lite'
    && tried.join(',') === 'gemini-4-helium,gemini-3.5-flash-lite');
  check('flux muet : connexion helium coupée, aucun texte helium affiché',
    signals.get('gemini-4-helium')?.aborted === true
    && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Backup après flux muet.');
}

// 7. Premier morceau rapide : pas de bascule, même si la suite du flux
//    traîne bien au-delà du délai premier morceau.
{
  const tried = [];
  const signals = new Map();
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    firstChunkTimeoutMs: 60,
    fetchFn: async (url, opts) => {
      const { model } = JSON.parse(opts.body);
      tried.push(model);
      signals.set(model, opts.signal);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(deltaEvent('Premier morceau. ')));
          setTimeout(() => {
            controller.enqueue(encoder.encode(deltaEvent('Suite lente.')));
            controller.close();
          }, 200);
        },
      });
      return new Response(stream, {
        status: 200, headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  const startedAt = Date.now();
  const result = await chat(messages, (e) => events.push(e));
  const elapsed = Date.now() - startedAt;
  check('premier morceau rapide : aucune bascule malgré suite lente',
    result.ok && result.model === 'gemini-4-helium'
    && tried.join(',') === 'gemini-4-helium' && elapsed >= 180,
    `${elapsed} ms`);
  check('premier morceau rapide : connexion non coupée, texte complet',
    signals.get('gemini-4-helium')?.aborted === false
    && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Premier morceau. Suite lente.');
}

// 8. Timeout appliqué à chaque modèle : helium ET backup muets, les
//    deux connexions sont coupées, erreur totale avec le détail.
{
  const signals = new Map();
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    firstChunkTimeoutMs: 50,
    fetchFn: (url, opts) => {
      const { model } = JSON.parse(opts.body);
      signals.set(model, opts.signal);
      return new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        }, { once: true });
      });
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  const error = events.find((e) => e.type === 'error');
  check('timeout sur chaque modèle : les deux connexions coupées',
    !result.ok && result.code === 'all_models_failed'
    && signals.get('gemini-4-helium')?.aborted === true
    && signals.get('gemini-3.5-flash-lite')?.aborted === true);
  check('timeout sur chaque modèle : détail explicite pour les deux',
    /aucun morceau de réponse/.test(error?.detail ?? '')
    && error.detail.includes('gemini-4-helium')
    && error.detail.includes('gemini-3.5-flash-lite'));
}

// 9. Abandon utilisateur (Stop) pendant l'attente : pas de bascule sur
//    le backup, résultat aborted — distinct du timeout premier morceau.
{
  const tried = [];
  const events = [];
  const abort = new AbortController();
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: (url, opts) => {
      tried.push(JSON.parse(opts.body).model);
      return new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        }, { once: true });
      });
    },
  });
  const pending = chat(messages, (e) => events.push(e), abort.signal);
  await wait(20);
  abort.abort();
  const result = await pending;
  check('abandon utilisateur : aborted, backup jamais essayé',
    !result.ok && result.code === 'aborted'
    && tried.join(',') === 'gemini-4-helium'
    && !events.some((e) => e.type === 'error'));
}

// 10. Validation des messages.
check('messages valides acceptés', validateAiMessages(messages)?.length === 2);
check('messages invalides rejetés',
  validateAiMessages(null) === null
  && validateAiMessages([]) === null
  && validateAiMessages([{ role: 'root', content: 'x' }]) === null
  && validateAiMessages([{ role: 'user', content: 42 }]) === null);

// 11. toGeminiBody : forme complète officielle, historique multi-tours.
{
  const body = toGeminiBody('gemini-4-helium', [
    { role: 'system', content: 'SYS' },
    { role: 'user', content: 'salut' },
    { role: 'assistant', content: 'bonjour' },
    { role: 'user', content: 'ajoute un cube' },
  ]);
  check('toGeminiBody = {model, system_instruction, input:[étapes], store:false, stream:true}',
    JSON.stringify(body) === JSON.stringify({
      model: 'gemini-4-helium',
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

// 12. Format officiel complet, livré octet par octet (découpage réseau
//     arbitraire, CRLF compris) : le texte arrive en plusieurs morceaux.
{
  const events = [];
  const wire = sseText(['1, 2, 3, ', '4, 5, 6, ', '7, 8, 9.']).replaceAll('\n', '\r\n');
  const bytes = new TextEncoder().encode(wire);
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async () => new Response(new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } }),
  });
  const result = await chat(messages, (e) => events.push(e));
  const deltas = events.filter((e) => e.type === 'delta');
  check('format officiel octet par octet : texte entier en plusieurs morceaux',
    result.ok && deltas.length === 3
    && deltas.map((e) => e.text).join('') === '1, 2, 3, 4, 5, 6, 7, 8, 9.');
}

// 13. Flux terminé sans texte (bug production : seul model arrivait) :
//     bascule backup, pas de done vide silencieux.
{
  const tried = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async (url, opts) => {
      const { model } = JSON.parse(opts.body);
      tried.push(model);
      if (model === 'gemini-4-helium') return sseResponse([]);
      return sseResponse(['Réponse du backup.']);
    },
  });
  const result = await chat(messages, (e) => events.push(e));
  check('flux sans texte : backup essayé, texte du backup seul',
    result.ok && result.model === 'gemini-3.5-flash-lite'
    && tried.join(',') === 'gemini-4-helium,gemini-3.5-flash-lite'
    && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Réponse du backup.');
}

// 14. Les deux modèles rendent un flux sans texte : erreur française
//     avec le brut (événements vus) en détail, jamais de silence.
{
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async () => sseResponse([]),
  });
  const result = await chat(messages, (e) => events.push(e));
  const error = events.find((e) => e.type === 'error');
  check('flux sans texte partout : erreur + brut des événements',
    !result.ok && error?.code === 'all_models_failed'
    && /sans aucun morceau de texte/.test(error.detail)
    && error.detail.includes('interaction.created')
    && !events.some((e) => e.type === 'done'));
  check('flux sans texte : statut upstream + événements vus + début brut affichés',
    error.detail.includes('statut HTTP upstream: 200')
    && error.detail.includes('événements vus: interaction.created')
    && error.detail.includes('début du flux brut: event: interaction.created'));
}

// 15. Aucun delta mais texte complet dans interaction.completed
//     (steps model_output) : relayé au lieu d'une réponse vide.
{
  const events = [];
  const completed = 'event: interaction.completed\n'
    + `data: ${JSON.stringify({
      interaction: {
        id: 'v1_test', status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Texte complet de fin.' }] }],
      },
      event_type: 'interaction.completed',
    })}\n\n`
    + 'event: done\ndata: [DONE]\n\n';
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async () => new Response(completed, {
      status: 200, headers: { 'content-type': 'text/event-stream' },
    }),
  });
  const result = await chat(messages, (e) => events.push(e));
  check('texte complet en interaction.completed relayé sans delta',
    result.ok && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Texte complet de fin.');
}

// 16. Réponse JSON non streamée (interaction nue avec steps) : relayée.
{
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async () => new Response(JSON.stringify({
      id: 'v1_test', status: 'completed', object: 'interaction',
      steps: [
        { type: 'thought', content: [] },
        { type: 'model_output', content: [{ type: 'text', text: 'Réponse JSON.' }] },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  const result = await chat(messages, (e) => events.push(e));
  check('réponse JSON non streamée relayée',
    result.ok && events.filter((e) => e.type === 'delta').map((e) => e.text).join('')
      === 'Réponse JSON.');
}

// 17. Erreur officielle en cours de flux après du texte : message
//     français + brut, texte conservé, pas de rejeu.
{
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'cle-de-test-fictive',
    fetchFn: async () => new Response(
      deltaEvent('Début ')
      + 'event: error\n'
      + `data: ${JSON.stringify({ error: { message: 'Deadline expired before operation could complete.', code: 'gateway_timeout' }, event_type: 'error' })}\n\n`,
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    ),
  });
  const result = await chat(messages, (e) => events.push(e));
  const error = events.find((e) => e.type === 'error');
  check('erreur en cours de flux : français + brut gateway_timeout',
    !result.ok && result.code === 'mid_stream'
    && /interrompue en cours de route/.test(error.message)
    && error.detail.includes('gateway_timeout'));
}

// 18. Modèle choisi (panneau IA du clone VS Code) : liste blanche
//     serveur, cascade choisi -> secours suivants, défaut inchangé.
{
  check('liste blanche sélectionnable hydrogène/hélium/flash-lite',
    GEMINI_SELECTABLE_MODELS.join(',') === 'gemini-4-hydrogen,gemini-4-helium,gemini-3.5-flash-lite');
  check('validateAiModel absent = défaut (null)',
    validateAiModel(undefined) === null && validateAiModel(null) === null && validateAiModel('') === null);
  check('validateAiModel hydrogène accepté',
    validateAiModel('gemini-4-hydrogen') === 'gemini-4-hydrogen');
  check('validateAiModel hors liste refusé',
    validateAiModel('gemini-9-ultra') === false && validateAiModel(42) === false
    && validateAiModel('local') === false);
  check('cascade hydrogène -> hélium -> flash lite',
    geminiCascadeFor('gemini-4-hydrogen').join(',') === 'gemini-4-hydrogen,gemini-4-helium,gemini-3.5-flash-lite');
  check('cascade flash lite seule',
    geminiCascadeFor('gemini-3.5-flash-lite').join(',') === 'gemini-3.5-flash-lite');
  check('cascade défaut = hélium -> flash lite (hydrogène jamais par défaut)',
    geminiCascadeFor(null).join(',') === GEMINI_MODELS.join(',')
    && !GEMINI_MODELS.includes('gemini-4-hydrogen'));

  // Hydrogène choisi mais muet/rejeté avant texte : secours hélium.
  const called = [];
  const events = [];
  const chat = createGeminiChat({
    apiKey: 'test-key',
    fetchFn: async (url, init) => {
      const model = JSON.parse(init.body).model;
      called.push(model);
      if (model === 'gemini-4-hydrogen') {
        return new Response('{"error":{"message":"model not found"}}', { status: 404 });
      }
      return new Response(deltaEvent('Réponse hélium.'), {
        status: 200, headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  const result = await chat(messages, (e) => events.push(e), undefined, { model: 'gemini-4-hydrogen' });
  check('hydrogène choisi essayé d’abord, secours hélium',
    result.ok && called.join(',') === 'gemini-4-hydrogen,gemini-4-helium'
    && events.some((e) => e.type === 'done' && e.model === 'gemini-4-helium'),
    called.join(','));

  // Modèle hors liste blanche passé au chat : cascade par défaut, jamais appelé.
  const called2 = [];
  const chat2 = createGeminiChat({
    apiKey: 'test-key',
    fetchFn: async (url, init) => {
      called2.push(JSON.parse(init.body).model);
      return new Response(deltaEvent('OK.'), {
        status: 200, headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  await chat2(messages, () => {}, undefined, { model: 'modele-arbitraire' });
  check('modèle arbitraire jamais appelé (défaut hélium)',
    called2.join(',') === 'gemini-4-helium', called2.join(','));
}

console.log(failed ? 'TEST PROXY IA : ÉCHEC' : 'TEST PROXY IA : OK (Interactions {model,system_instruction,input:[étapes],store:false,stream}, format SSE officiel complet, cascade helium -> flash-lite + modèle choisi liste blanche (hydrogène/hélium/flash-lite), timeout premier morceau 10 s avec abort + backup, flux sans texte = bascule/erreur avec brut, clé serveur uniquement)');
process.exit(failed ? 1 : 0);
