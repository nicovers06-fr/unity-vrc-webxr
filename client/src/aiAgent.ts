// Agent IA intégré à l'éditeur.
//
// Priorité absolue : l'API LanguageModel de Chrome (Prompt API, modèle
// local Gemini Nano) quand elle est disponible — téléchargement du modèle
// au premier appel, avec progression. Sinon, bascule automatique vers
// Gemini via la route proxy du serveur auto-hébergé (POST ./ai/chat, en
// streaming SSE) : la clé GEMINI_API_KEY ne vit que côté serveur, jamais
// dans ce client. Modèles Gemini, dans l'ordre (miroir de
// server/ai-proxy.mjs, qui fait foi) : gemini-4-helium directement,
// puis gemini-3.5-flash-lite en backup. Côté serveur, si un modèle
// n'envoie aucun morceau de réponse streamée au bout de 10 secondes,
// sa connexion est coupée et la cascade passe au backup ; une fois le
// premier morceau reçu, ce critère ne coupe plus rien.
//
// L'agent agit sur l'éditeur via le même registre d'outils que WebMCP
// (webmcp.ts) : il émet des blocs ```tool {"name": "...", "args": {...}}```
// que le panneau exécute (confirmation utilisateur pour les outils
// consequential), puis le résultat lui est renvoyé pour continuer.

export const GEMINI_MODELS = [
  "gemini-4-helium",
  "gemini-3.5-flash-lite",
] as const;

/** Modèles Gemini sélectionnables (panneau IA du clone VS Code) :
 *  miroir de la liste blanche serveur (server/ai-proxy.mjs). Sans choix,
 *  la cascade par défaut ci-dessus s'applique (hélium direct). */
export const GEMINI_SELECTABLE_MODELS = [
  "gemini-4-hydrogen",
  "gemini-4-helium",
  "gemini-3.5-flash-lite",
] as const;
export type GeminiSelectableModel = (typeof GEMINI_SELECTABLE_MODELS)[number];

/** Délai maximal avant le premier morceau de réponse streamée, par
 *  modèle Gemini (miroir de server/ai-proxy.mjs, qui l'applique) :
 *  passé 10 s sans le moindre morceau, le serveur coupe la connexion
 *  du modèle et passe au backup. */
export const GEMINI_FIRST_CHUNK_TIMEOUT_MS = 10_000;

export const AI_ENABLED_STORAGE_KEY = "unity-vrc-editor-ai-v1";

export interface AiStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): AiStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** État activé/désactivé : strictement local à ce navigateur, jamais
 *  synchronisé avec la room. Désactivé par défaut : aucun appel, aucun
 *  téléchargement tant que l'utilisateur n'active pas via le menu IA. */
export function readAiEnabled(storage: AiStorage | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(AI_ENABLED_STORAGE_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === "object"
      && (parsed as { enabled?: unknown }).enabled === true);
  } catch {
    return false;
  }
}

export function writeAiEnabled(
  enabled: boolean,
  storage: AiStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(AI_ENABLED_STORAGE_KEY, JSON.stringify({ enabled }));
  } catch {
    // Stockage bloqué : l'état reste valable pour la session.
  }
}

// ---- LanguageModel (Chrome Prompt API) ----

export type LanguageModelAvailability =
  | "available" | "downloadable" | "downloading" | "unavailable" | "absent";

export interface LanguageModelSessionLike {
  promptStreaming: (
    input: string,
    opts?: { signal?: AbortSignal },
  ) => AsyncIterable<string>;
  destroy?: () => void;
}

export interface LanguageModelLike {
  availability: () => Promise<string>;
  create: (opts?: {
    initialPrompts?: { role: string; content: string }[];
    monitor?: (m: {
      addEventListener: (type: string, cb: (e: { loaded: number }) => void) => void;
    }) => void;
    signal?: AbortSignal;
  }) => Promise<LanguageModelSessionLike>;
}

export function getLanguageModel(): LanguageModelLike | null {
  try {
    const lm = (globalThis as { LanguageModel?: unknown }).LanguageModel;
    if (lm && typeof lm === "object"
      && typeof (lm as LanguageModelLike).availability === "function"
      && typeof (lm as LanguageModelLike).create === "function") {
      return lm as LanguageModelLike;
    }
    return null;
  } catch {
    return null;
  }
}

export async function languageModelAvailability(
  lm: LanguageModelLike | null = getLanguageModel(),
): Promise<LanguageModelAvailability> {
  if (!lm) return "absent";
  try {
    const status = await lm.availability();
    if (status === "available" || status === "downloadable"
      || status === "downloading" || status === "unavailable") return status;
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Explication simple, sans jargon, de l'indisponibilité de l'IA locale. */
export function explainLanguageModelUnavailable(
  status: LanguageModelAvailability,
  env: { isSecureContext?: boolean; userAgent?: string } = {},
): string {
  const ua = env.userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const secure = env.isSecureContext
    ?? (typeof window !== "undefined" ? window.isSecureContext : true);
  if (!secure) {
    return "L'IA locale de Chrome exige une page sécurisée (https ou localhost) : "
      + "cette page ne l'est pas, donc elle ne peut pas démarrer ici.";
  }
  if (status === "absent") {
    if (/Edg\//.test(ua)) {
      return "Tu es sur Edge : l'IA locale intégrée (LanguageModel) est une fonction "
        + "de Chrome, elle n'existe pas dans ce navigateur.";
    }
    if (/Firefox|FxiOS/.test(ua)) {
      return "Tu es sur Firefox : l'IA locale intégrée (LanguageModel) est une fonction "
        + "de Chrome, elle n'existe pas dans ce navigateur.";
    }
    if (/Safari/.test(ua) && !/Chrome|Chromium/.test(ua)) {
      return "Tu es sur Safari : l'IA locale intégrée (LanguageModel) est une fonction "
        + "de Chrome, elle n'existe pas dans ce navigateur.";
    }
    return "Ce navigateur ne propose pas l'IA locale intégrée de Chrome "
      + "(LanguageModel) : soit ce n'est pas Chrome, soit ta version de Chrome "
      + "est trop ancienne pour l'avoir.";
  }
  if (status === "unavailable") {
    return "Chrome est bien là, mais il dit que son IA locale ne peut pas tourner "
      + "sur cette machine : en général, il faut assez de place disque libre pour "
      + "le modèle et un ordinateur assez récent (mémoire et processeur graphique). "
      + "Rien à réparer de ton côté dans l'éditeur.";
  }
  return "L'IA locale de Chrome n'est pas disponible pour le moment.";
}

export function isLanguageModelUsable(status: LanguageModelAvailability): boolean {
  return status === "available" || status === "downloadable" || status === "downloading";
}

export type LocalAiNotice = "full" | "short-unavailable" | "short-available" | null;

/**
 * Décide quel avis afficher pour l'IA locale, sans jamais répéter le
 * gros bloc d'explication : celui-ci n'apparaît qu'à la PREMIÈRE
 * observation si l'IA locale est indisponible (au début de la
 * conversation). Ensuite, seul un changement de situation
 * (disponible <-> indisponible) produit un court avis ; à situation
 * inchangée, aucun avis, quel que soit le nombre de messages.
 */
export function localAiNotice(
  previous: LanguageModelAvailability | null,
  next: LanguageModelAvailability,
): LocalAiNotice {
  if (previous === null) return isLanguageModelUsable(next) ? null : "full";
  if (isLanguageModelUsable(previous) && !isLanguageModelUsable(next)) return "short-unavailable";
  if (!isLanguageModelUsable(previous) && isLanguageModelUsable(next)) return "short-available";
  return null;
}

/** Fusionne un chunk de streaming : certains navigateurs envoient le texte
 *  cumulé, d'autres le delta. Renvoie le texte complet à afficher. */
export function mergeStreamChunk(accumulated: string, chunk: string): string {
  if (!chunk) return accumulated;
  if (chunk.startsWith(accumulated)) return chunk;
  if (accumulated.endsWith(chunk)) return accumulated;
  return accumulated + chunk;
}

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  consequential: boolean;
}

/** Prompt système : rôle, état de la scène, catalogue d'outils et protocole
 *  d'appel. Les descriptions d'outils sont tronquées pour tenir dans le
 *  contexte du modèle local. */
export function buildAiSystemPrompt(tools: AiToolInfo[], sceneSummary: string): string {
  const catalog = tools.map((t) => {
    const props = (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
    const params = Object.keys(props).join(", ");
    const desc = t.description.length > 220 ? `${t.description.slice(0, 220)}…` : t.description;
    return `- ${t.name}(${params})${t.consequential ? " [confirmation requise]" : ""} : ${desc}`;
  }).join("\n");
  return [
    "Tu es l'agent IA intégré à un éditeur de maps Unity WebXR pour VRChat, calqué sur Unity.",
    "Tu réponds en français, simplement et brièvement. Tu connais l'état courant de la scène ci-dessous.",
    "",
    `État de la scène : ${sceneSummary}`,
    "",
    "Tu peux agir sur l'éditeur avec ces outils :",
    catalog,
    "",
    "Pour appeler un outil, écris exactement un bloc de ce format, seul, sans texte autour :",
    "```tool",
    "{\"name\": \"nom_de_l_outil\", \"args\": { }}",
    "```",
    "Un seul appel par réponse. Après l'exécution, on te renverra le résultat :",
    "continue alors, ou réponds en texte simple quand la demande est terminée.",
    "N'invente jamais un outil absent de la liste. Pour une simple question, réponds en texte, sans bloc tool.",
    "Les outils [confirmation requise] demandent l'accord de l'utilisateur avant exécution : c'est normal, propose-les quand même si la demande l'exige.",
  ].join("\n");
}

export interface AiToolCall {
  name: string;
  args: Record<string, unknown>;
}

/** Extrait les appels d'outils d'une réponse du modèle (blocs ```tool). */
export function parseToolCalls(text: string): AiToolCall[] {
  const calls: AiToolCall[] = [];
  const re = /```tool\s*\n?([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    try {
      const parsed: unknown = JSON.parse((m[1] ?? "").trim());
      if (parsed && typeof parsed === "object") {
        const rec = parsed as Record<string, unknown>;
        const name = typeof rec.name === "string" ? rec.name
          : typeof rec.tool === "string" ? rec.tool : null;
        if (name) {
          const args = rec.args && typeof rec.args === "object" && !Array.isArray(rec.args)
            ? (rec.args as Record<string, unknown>) : {};
          calls.push({ name, args });
        }
      }
    } catch {
      // Bloc illisible : ignoré, le texte reste affiché tel quel.
    }
  }
  return calls;
}

/** Retire les blocs tool du texte affiché (remplacés par les cartes d'action). */
export function stripToolBlocks(text: string): string {
  return text.replace(/```tool\s*\n?[\s\S]*?```/g, "").trim();
}

/** Streaming LanguageModel : crée la session (télécharge le modèle au
 *  premier appel, progression via onDownloadProgress 0..1), puis streame. */
export async function streamLanguageModel(opts: {
  lm: LanguageModelLike;
  systemPrompt: string;
  history: AiChatMessage[];
  prompt: string;
  signal?: AbortSignal;
  onDownloadProgress?: (loaded: number) => void;
  onDelta: (fullText: string) => void;
}): Promise<string> {
  const initialPrompts = [
    { role: "system", content: opts.systemPrompt },
    ...opts.history
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content })),
  ];
  const session = await opts.lm.create({
    initialPrompts,
    signal: opts.signal,
    monitor: (monitor) => {
      monitor.addEventListener("downloadprogress", (e) => {
        opts.onDownloadProgress?.(Math.max(0, Math.min(1, e.loaded)));
      });
    },
  });
  try {
    let full = "";
    for await (const chunk of session.promptStreaming(opts.prompt, { signal: opts.signal })) {
      full = mergeStreamChunk(full, chunk);
      opts.onDelta(full);
    }
    return full;
  } finally {
    session.destroy?.();
  }
}

// ---- Proxy Gemini (serveur auto-hébergé, SSE) ----

export type GeminiProxyEvent =
  | { type: "model"; model: string }
  | { type: "delta"; text: string }
  | { type: "error"; message: string; detail?: string; code?: string }
  | { type: "done"; model: string };

export class AiProxyError extends Error {
  detail: string;
  code: string;
  constructor(message: string, detail = "", code = "") {
    super(message);
    this.detail = detail;
    this.code = code;
  }
}

/** Client du proxy Gemini : POST {messages} vers ./ai/chat (même origine),
 *  lit le flux SSE événement par événement. Aucune clé côté client. */
export async function streamGeminiProxy(opts: {
  url: string;
  messages: AiChatMessage[];
  /** Modèle choisi (liste blanche serveur) ; absent = cascade par défaut. */
  model?: GeminiSelectableModel;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
  onEvent: (event: GeminiProxyEvent) => void;
}): Promise<string> {
  const fetchFn = opts.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await fetchFn(opts.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: opts.messages,
        ...(opts.model ? { model: opts.model } : {}),
      }),
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new AiProxyError(
      "Le serveur de l'éditeur est injoignable pour joindre Gemini. "
      + "Dans l'espace Muse hébergé, il n'y a pas de route Gemini : "
      + "seule l'IA locale de Chrome peut y répondre. Sur le serveur "
      + "auto-hébergé, vérifie que le serveur tourne.",
      err instanceof Error ? err.message : String(err),
      "proxy_unreachable",
    );
  }
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new AiProxyError(
      res.status === 404
        ? "Il n'y a pas de route Gemini ici : dans l'espace Muse hébergé, "
          + "seule l'IA locale de Chrome peut répondre. Le repli Gemini "
          + "fonctionne sur le serveur auto-hébergé (production), avec la "
          + "clé Gemini configurée côté serveur (variable d'environnement)."
        : `Le serveur a refusé la demande Gemini (HTTP ${res.status}).`,
      detail.slice(0, 500),
      `proxy_http_${res.status}`,
    );
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  let sawError: AiProxyError | null = null;
  let sawDone = false;
  // Parseur SSE par blocs d'événement : data: multi-lignes recollées,
  // commentaires heartbeat ignorés, morceaux affichés dès l'arrivée.
  let dataLines: string[] = [];
  const flushEvent = () => {
    if (dataLines.length === 0) return;
    const payload = dataLines.join("\n").trim();
    dataLines = [];
    if (!payload || payload === "[DONE]") return;
    let event: GeminiProxyEvent;
    try {
      event = JSON.parse(payload) as GeminiProxyEvent;
    } catch {
      return;
    }
    opts.onEvent(event);
    if (event.type === "delta") full += event.text;
    if (event.type === "done") sawDone = true;
    if (event.type === "error") {
      sawError = new AiProxyError(event.message, event.detail ?? "", event.code ?? "");
    }
  };
  const handleLine = (line: string) => {
    const clean = line.replace(/\r$/, "");
    if (clean === "") { flushEvent(); return; }
    if (clean.startsWith(":")) return;
    if (clean.startsWith("data:")) {
      dataLines.push(clean.slice(5).replace(/^ /, ""));
      return;
    }
    if (clean.startsWith("event:") || clean.startsWith("id:")
      || clean.startsWith("retry:")) return;
    dataLines.push(clean);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl = buffer.indexOf("\n");
    while (nl >= 0) {
      handleLine(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      nl = buffer.indexOf("\n");
    }
  }
  buffer += decoder.decode();
  if (buffer) handleLine(buffer);
  flushEvent();
  if (sawError) throw sawError;
  if (!full) {
    // Flux fermé sans le moindre texte (ex. seul l'événement model est
    // arrivé) : erreur explicite, jamais une réponse vide silencieuse.
    throw new AiProxyError(
      "Gemini n'a renvoyé aucun texte : le flux s'est fermé sans réponse. "
      + "Réessaie ; si ça persiste, le détail brut ci-dessous aidera à diagnostiquer.",
      sawDone ? "événement done reçu sans aucun delta texte"
        : "flux SSE fermé sans delta ni done",
      "empty_stream",
    );
  }
  return full;
}
