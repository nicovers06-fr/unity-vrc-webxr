// Test de l'agent IA intégré (client/src/aiAgent.ts) :
//
//   bun client/test-ai-agent.ts
//
// LanguageModel simulé (disponible, téléchargeable avec progression,
// indisponible avec raisons en français simple), protocole d'outils,
// client du proxy Gemini en SSE (faux fetch), état activé/désactivé
// strictement local. Le proxy serveur est testé par
// server/test-ai-proxy.mjs (cascade de modèles, clé absente).
import {
  AI_ENABLED_STORAGE_KEY, GEMINI_FIRST_CHUNK_TIMEOUT_MS, GEMINI_MODELS,
  buildAiSystemPrompt,
  explainLanguageModelUnavailable, languageModelAvailability, localAiNotice,
  mergeStreamChunk, parseToolCalls, readAiEnabled, streamGeminiProxy,
  streamLanguageModel, stripToolBlocks, writeAiEnabled,
  type AiStorage, type LanguageModelLike,
} from "./src/aiAgent";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const fakeStorage = (): AiStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
};

// 1. Activé/désactivé : local, désactivé par défaut, A/B indépendants.
{
  const a = fakeStorage(); const b = fakeStorage();
  check("désactivé par défaut (aucun appel, aucun téléchargement)", readAiEnabled(a) === false);
  writeAiEnabled(true, a);
  check("activation persistée localement", readAiEnabled(a) === true);
  check("autre navigateur inchangé", readAiEnabled(b) === false);
  writeAiEnabled(false, a);
  check("désactivation persistée", readAiEnabled(a) === false);
  check("une seule clé locale", [...a.data.keys()].join(",") === AI_ENABLED_STORAGE_KEY);
}

// 2. Modèles Gemini dans l'ordre demandé : démarrage direct sur
//    helium, backup flash-lite, timeout premier morceau 10 s (appliqué
//    côté serveur, miroir ici).
check("cascade Gemini directe helium -> 3.5-flash-lite",
  GEMINI_MODELS.join(",") === "gemini-4-helium,gemini-3.5-flash-lite");
check("timeout premier morceau Gemini = 10 s",
  GEMINI_FIRST_CHUNK_TIMEOUT_MS === 10_000);

// 3. Raisons d'indisponibilité en français simple, selon le statut réel.
check("raison : page non sécurisée",
  /page sécurisée/.test(explainLanguageModelUnavailable("absent", { isSecureContext: false })));
check("raison : Firefox",
  /Firefox/.test(explainLanguageModelUnavailable("absent", { isSecureContext: true, userAgent: "Mozilla/5.0 Firefox/140" })));
check("raison : Edge",
  /Edge/.test(explainLanguageModelUnavailable("absent", { isSecureContext: true, userAgent: "Mozilla/5.0 Chrome/140 Edg/140" })));
check("raison : Chrome mais machine insuffisante",
  /place disque/.test(explainLanguageModelUnavailable("unavailable", { isSecureContext: true, userAgent: "Chrome/140" })));
check("raison : navigateur sans LanguageModel",
  /ne propose pas/.test(explainLanguageModelUnavailable("absent", { isSecureContext: true, userAgent: "Chrome/120" })));

// 3bis. Avis IA locale : gros bloc UNE fois au début, court avis si la
// situation change, rien à situation inchangée (jamais répété par message).
check("avis : première observation indisponible = gros bloc",
  localAiNotice(null, "absent") === "full" && localAiNotice(null, "unavailable") === "full");
check("avis : première observation disponible = aucun bloc",
  localAiNotice(null, "available") === null && localAiNotice(null, "downloadable") === null);
check("avis : indisponible répété = aucun nouvel avis",
  localAiNotice("absent", "absent") === null && localAiNotice("absent", "unavailable") === null
  && localAiNotice("unavailable", "unavailable") === null);
check("avis : devient indisponible = court avis",
  localAiNotice("available", "unavailable") === "short-unavailable"
  && localAiNotice("downloadable", "absent") === "short-unavailable");
check("avis : redevient disponible = court avis",
  localAiNotice("absent", "available") === "short-available"
  && localAiNotice("unavailable", "downloading") === "short-available");

// 4. Disponibilité + streaming LanguageModel simulé (téléchargement inclus).
{
  const progress: number[] = [];
  const lm: LanguageModelLike = {
    availability: async () => "downloadable",
    create: async (opts) => {
      opts?.monitor?.({
        addEventListener: (_type, cb) => { cb({ loaded: 0.4 }); cb({ loaded: 1 }); },
      });
      return {
        promptStreaming: async function* () {
          yield "Je vais ";
          yield "Je vais ajouter un cube.";
        },
        destroy: () => undefined,
      };
    },
  };
  check("availability downloadable", await languageModelAvailability(lm) === "downloadable");
  check("availability absente sans API", await languageModelAvailability(null) === "absent");
  const deltas: string[] = [];
  const full = await streamLanguageModel({
    lm,
    systemPrompt: "sys",
    history: [],
    prompt: "ajoute un cube",
    onDownloadProgress: (loaded) => progress.push(loaded),
    onDelta: (text) => deltas.push(text),
  });
  check("progression de téléchargement remontée", progress.join(",") === "0.4,1");
  check("streaming cumulé fusionné sans doublon",
    full === "Je vais ajouter un cube." && deltas[deltas.length - 1] === full);
  check("mergeStreamChunk delta", mergeStreamChunk("abc", "def") === "abcdef");
  check("mergeStreamChunk cumulé", mergeStreamChunk("abc", "abcdef") === "abcdef");
}

// 5. Protocole d'outils.
{
  const text = "D'accord.\n```tool\n{\"name\": \"create_object\", \"args\": {\"kind\": \"cube\", \"color\": \"#ff0000\"}}\n```";
  const calls = parseToolCalls(text);
  check("appel d'outil parsé",
    calls.length === 1 && calls[0]?.name === "create_object"
    && calls[0]?.args.kind === "cube");
  check("bloc tool retiré du texte affiché", stripToolBlocks(text) === "D'accord.");
  check("texte simple = aucun appel", parseToolCalls("Bonjour !").length === 0);
  check("bloc illisible ignoré", parseToolCalls("```tool\npas du json\n```").length === 0);
  const prompt = buildAiSystemPrompt(
    [{ name: "create_object", description: "Crée un objet", inputSchema: { properties: { kind: {} } }, consequential: false },
     { name: "delete_object", description: "Supprime", inputSchema: { properties: {} }, consequential: true }],
    "SampleScene, 6 objets",
  );
  check("prompt système : scène + outils + confirmation",
    prompt.includes("SampleScene") && prompt.includes("create_object(kind)")
    && prompt.includes("[confirmation requise]") && prompt.includes("```tool"));
}

// 6. Client proxy Gemini : SSE parsé, modèle annoncé, erreur propre.
{
  const sse = [
    'data: {"type":"model","model":"gemini-4-helium"}',
    "",
    'data: {"type":"delta","text":"Bon"}',
    "",
    'data: {"type":"delta","text":"jour"}',
    "",
    'data: {"type":"done","model":"gemini-4-helium"}',
    "",
  ].join("\n");
  const events: string[] = [];
  const text = await streamGeminiProxy({
    url: "http://local/ai/chat",
    messages: [{ role: "user", content: "salut" }],
    fetchFn: async () => new Response(sse, {
      status: 200, headers: { "content-type": "text/event-stream" },
    }),
    onEvent: (e) => events.push(e.type),
  });
  check("proxy SSE : texte assemblé en streaming", text === "Bonjour");
  check("proxy SSE : événements model/delta/done",
    events.join(",") === "model,delta,delta,done");

  let message = "";
  try {
    await streamGeminiProxy({
      url: "http://local/ai/chat",
      messages: [{ role: "user", content: "salut" }],
      fetchFn: async () => new Response(
        'data: {"type":"error","code":"no_api_key","message":"Clé absente côté serveur","detail":"GEMINI_API_KEY absente"}\n\n',
        { status: 200, headers: { "content-type": "text/event-stream" } },
      ),
      onEvent: () => undefined,
    });
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  check("proxy SSE : erreur clé absente remontée en français", /Clé absente/.test(message));

  message = "";
  try {
    await streamGeminiProxy({
      url: "http://local/ai/chat",
      messages: [{ role: "user", content: "salut" }],
      fetchFn: async () => new Response("not found", { status: 404 }),
      onEvent: () => undefined,
    });
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  check("proxy 404 (espace hébergé) expliqué simplement",
    /espace Muse hébergé/.test(message) && /IA locale de Chrome/.test(message));

  // Bug production 2026-12-27 : seul l'événement model arrive, puis le
  // flux se ferme -> erreur explicite, pas une réponse vide silencieuse.
  message = "";
  try {
    await streamGeminiProxy({
      url: "http://local/ai/chat",
      messages: [{ role: "user", content: "salut" }],
      fetchFn: async () => new Response(
        'data: {"type":"model","model":"gemini-4-helium"}\n\n',
        { status: 200, headers: { "content-type": "text/event-stream" } },
      ),
      onEvent: () => undefined,
    });
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  check("proxy flux sans texte : erreur explicite, pas de silence",
    /aucun texte/.test(message));

  // Heartbeats (commentaires SSE) et data: multi-lignes tolérés.
  const heartbeatText = await streamGeminiProxy({
    url: "http://local/ai/chat",
    messages: [{ role: "user", content: "salut" }],
    fetchFn: async () => new Response(
      ': heartbeat\n\n'
      + 'data: {"type":"model","model":"gemini-4-helium"}\n\n'
      + 'data: {"type":"delta",\n'
      + 'data: "text":"Salut"}\n\n'
      + 'data: {"type":"done","model":"gemini-4-helium"}\n\n',
      { status: 200, headers: { "content-type": "text/event-stream" } },
    ),
    onEvent: () => undefined,
  });
  check("proxy heartbeat + data multi-lignes parsés", heartbeatText === "Salut");
}

console.log(failed ? "TEST IA : ÉCHEC" : "TEST IA : OK (local d'abord, Gemini en repli, état local)");
process.exit(failed ? 1 : 0);
