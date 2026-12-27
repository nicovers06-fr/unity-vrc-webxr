// Panneau de chat de l'agent IA intégré (menu IA de la topbar) : aucun
// onglet par défaut, il ne se place en zone de droite que si l'agent est
// activé et le toggle « Afficher le panneau IA » coché, déplaçable
// ensuite de zone en zone. Responsive selon la largeur de sa zone
// (container queries dans theme.css : en-tête et zone de saisie passent
// en vertical quand c'est trop étroit).
//
// Voie prioritaire : LanguageModel de Chrome (modèle local, téléchargé au
// premier appel avec progression). Indisponible = explication simple en
// français + bascule automatique Gemini via le proxy serveur en streaming
// (./ai/chat, clé côté serveur uniquement). L'agent agit via le même
// registre d'outils que WebMCP ; les outils consequential demandent une
// confirmation explicite ici même avant exécution. Bouton Stop pendant le
// streaming, erreurs en français simple + détail brut copiable.
import { useEffect, useRef, useState } from "react";
import { Bot, Copy, Send, Sparkles, Square, X } from "lucide-react";
import {
  buildAiSystemPrompt, explainLanguageModelUnavailable, getLanguageModel,
  languageModelAvailability, parseToolCalls, streamGeminiProxy,
  streamLanguageModel, stripToolBlocks,
  type AiChatMessage, type AiToolCall,
} from "./aiAgent";
import type { WebMcpTool } from "./webmcp";

interface ChatEntry {
  id: number;
  role: "user" | "assistant" | "system";
  text: string;
  detail?: string;
  toolName?: string;
}

interface PendingConfirm {
  call: AiToolCall;
  resolve: (ok: boolean) => void;
}

const MAX_TOOL_ROUNDS = 6;

export function AiPanel(props: {
  tools: WebMcpTool[];
  sceneSummary: string;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [backend, setBackend] = useState<string>("IA locale Chrome si disponible, sinon Gemini");
  const [download, setDownload] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const idRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<AiChatMessage[]>([]);
  const toolsRef = useRef(props.tools);
  toolsRef.current = props.tools;
  const summaryRef = useRef(props.sceneSummary);
  summaryRef.current = props.sceneSummary;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries, pending, download]);

  // Désactivation / fermeture du panneau : tout appel en cours est coupé.
  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const push = (entry: Omit<ChatEntry, "id">): number => {
    idRef.current += 1;
    const id = idRef.current;
    setEntries((prev) => [...prev, { ...entry, id }]);
    return id;
  };
  const patch = (id: number, text: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, text } : e)));
  };

  const confirmTool = (call: AiToolCall): Promise<boolean> =>
    new Promise((resolve) => setPending({ call, resolve }));

  const executeTool = async (call: AiToolCall): Promise<string> => {
    const tool = toolsRef.current.find((t) => t.name === call.name);
    if (!tool) return JSON.stringify({ ok: false, error: `Outil inconnu : ${call.name}` });
    if (tool.annotations?.consequential) {
      const ok = await confirmTool(call);
      if (!ok) {
        push({
          role: "system",
          text: `Action ${call.name} refusée par toi : elle n'a pas été exécutée.`,
          toolName: call.name,
        });
        return JSON.stringify({ ok: false, error: "Refusée par l'utilisateur" });
      }
    }
    const result = await tool.execute(call.args);
    const text = result.content.map((c) => c.text).join("\n");
    push({
      role: "system",
      text: `${call.name}(${JSON.stringify(call.args)}) → ${result.isError ? "échec" : "fait"}`,
      detail: text.slice(0, 2000),
      toolName: call.name,
    });
    return text.slice(0, 6000);
  };

  /** Un tour de modèle, en streaming, voie locale d'abord puis Gemini. */
  const runModelTurn = async (
    history: AiChatMessage[],
    prompt: string,
    signal: AbortSignal,
    onDelta: (full: string) => void,
  ): Promise<string> => {
    const tools = toolsRef.current.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      consequential: t.annotations?.consequential === true,
    }));
    const systemPrompt = buildAiSystemPrompt(tools, summaryRef.current);
    const lm = getLanguageModel();
    const status = await languageModelAvailability(lm);
    if (lm && (status === "available" || status === "downloadable" || status === "downloading")) {
      setBackend(status === "available"
        ? "IA locale Chrome (LanguageModel)"
        : "IA locale Chrome — téléchargement du modèle…");
      try {
        const text = await streamLanguageModel({
          lm,
          systemPrompt,
          history,
          prompt,
          signal,
          onDownloadProgress: (loaded) => {
            setDownload(loaded);
            if (loaded >= 1) setDownload(null);
          },
          onDelta,
        });
        setDownload(null);
        setBackend("IA locale Chrome (LanguageModel)");
        return text;
      } catch (err) {
        setDownload(null);
        if (err instanceof Error && err.name === "AbortError") throw err;
        push({
          role: "system",
          text: "L'IA locale de Chrome a échoué sur cette demande, je bascule sur Gemini.",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      push({
        role: "system",
        text: `${explainLanguageModelUnavailable(status)} Je passe donc par Gemini (via le serveur).`,
      });
    }
    // Repli Gemini via le proxy serveur (streaming SSE, clé côté serveur).
    let model = "";
    const messages: AiChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: prompt },
    ];
    let full = "";
    const text = await streamGeminiProxy({
      url: new URL("./ai/chat", window.location.href).toString(),
      messages,
      signal,
      onEvent: (event) => {
        if (event.type === "model") {
          model = event.model;
          setBackend(`Gemini · ${model}`);
        } else if (event.type === "delta") {
          full += event.text;
          onDelta(full);
        }
      },
    });
    if (model) setBackend(`Gemini · ${model}`);
    return text;
  };

  const send = async () => {
    const prompt = input.trim();
    if (!prompt || busy) return;
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    push({ role: "user", text: prompt });
    let history = [...historyRef.current];
    let currentPrompt = prompt;
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const entryId = push({ role: "assistant", text: "" });
        const raw = await runModelTurn(history, currentPrompt, controller.signal, (full) => {
          patch(entryId, stripToolBlocks(full) || "…");
        });
        const calls = parseToolCalls(raw);
        const visible = stripToolBlocks(raw);
        patch(entryId, visible || (calls.length ? "" : "(réponse vide)"));
        history = [
          ...history,
          { role: "user", content: currentPrompt },
          { role: "assistant", content: raw },
        ];
        historyRef.current = history;
        if (calls.length === 0) break;
        const results: string[] = [];
        for (const call of calls) {
          results.push(`Résultat de ${call.name} : ${await executeTool(call)}`);
          if (controller.signal.aborted) break;
        }
        if (controller.signal.aborted) break;
        currentPrompt = `${results.join("\n")}\nContinue : si la demande initiale est terminée, réponds en texte simple sans bloc tool.`;
        if (round === MAX_TOOL_ROUNDS - 1) {
          push({ role: "system", text: "Limite d'actions enchaînées atteinte pour cette demande — dis-moi si je dois continuer." });
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        push({ role: "system", text: "Réponse arrêtée." });
      } else {
        const detail = (err as { detail?: string })?.detail ?? "";
        push({
          role: "system",
          text: err instanceof Error ? err.message : `Échec de l'agent IA : ${String(err)}`,
          detail: detail || undefined,
        });
      }
    } finally {
      setBusy(false);
      setDownload(null);
      abortRef.current = null;
    }
  };

  return (
    <aside aria-label="Agent IA" className="ai-panel">
      <div className="ai-head panel-head !h-auto py-1.5">
        <Sparkles size={14} className="text-[var(--accent)] flex-none" />
        <span className="text-[12.5px] font-semibold">Agent IA</span>
        <span className="ai-backend text-[11px] text-[var(--dim)] truncate flex-1 min-w-0" title={backend}>{backend}</span>
        <button
          type="button"
          aria-label="Fermer le panneau IA"
          title="Masquer le panneau IA (retire son onglet ; l'agent reste activé)"
          className="tool-btn"
          onClick={props.onClose}
        >
          <X size={14} />
        </button>
      </div>
      {download !== null && (
        <div className="px-3 py-2 border-b border-[var(--border)] text-[11.5px] text-[var(--dim)]">
          Téléchargement du modèle local de Chrome (premier appel seulement) : {Math.round(download * 100)} %
          <div className="h-1.5 mt-1.5 bg-[var(--surface2)] rounded overflow-hidden">
            <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${Math.round(download * 100)}%` }} />
          </div>
        </div>
      )}
      <div ref={scrollRef} className="flex-1 min-h-0 min-w-0 overflow-y-auto px-3 py-2 space-y-2.5 text-[12.5px] leading-relaxed">
        {entries.length === 0 && (
          <p className="text-[var(--dim)]">
            Demande-moi quelque chose sur ta map, par exemple « ajoute un cube rouge
            à côté du spawn » ou « qu'est-ce qui bloque la validation VRChat ? ».
            Je réponds avec l'IA locale de Chrome si elle est disponible, sinon
            avec Gemini via le serveur. Les actions sensibles te demandent
            confirmation avant d'être exécutées.
          </p>
        )}
        {entries.filter((e) => e.text !== "").map((entry) => (
          <div key={entry.id} className={entry.role === "user" ? "text-right" : ""}>
            <div
              className={`inline-block text-left max-w-full whitespace-pre-wrap break-words rounded px-2.5 py-1.5 ${
                entry.role === "user"
                  ? "bg-[var(--sel)] text-white"
                  : entry.role === "system"
                    ? "bg-[var(--surface)] text-[var(--dim)] text-[11.5px]"
                    : "bg-[var(--surface)] text-[var(--text)]"
              }`}
            >
              {entry.role === "assistant" && <Bot size={12} className="inline mr-1.5 text-[var(--accent)]" />}
              {entry.text}
              {entry.detail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-[11px]">Détail</summary>
                  <pre className="whitespace-pre-wrap break-words text-[11px] mt-1 select-text">{entry.detail}</pre>
                  <button
                    type="button"
                    className="btn !py-0.5 !px-2 text-[11px] mt-1"
                    onClick={() => void navigator.clipboard?.writeText(entry.detail ?? "").catch(() => undefined)}
                  >
                    <Copy size={11} /> Copier le détail
                  </button>
                </details>
              )}
            </div>
          </div>
        ))}
        {pending && (
          <div className="border border-[var(--accent)] rounded px-3 py-2 bg-[var(--surface)]" role="alertdialog" aria-label="Confirmation d'action IA">
            <p className="text-[12.5px]">
              L'agent veut exécuter <strong className="mono">{pending.call.name}</strong>
              {" "}avec <span className="mono break-all">{JSON.stringify(pending.call.args)}</span>.
              C'est une action sensible : tu confirmes ?
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => { const p = pending; setPending(null); p.resolve(true); }}
              >
                Confirmer
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => { const p = pending; setPending(null); p.resolve(false); }}
              >
                Refuser
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="ai-composer flex-none border-t border-[var(--border)] p-2 pb-safe">
        <textarea
          aria-label="Message pour l'agent IA"
          className="field flex-1 min-w-0 w-full resize-none"
          rows={2}
          placeholder="Demande à l'agent IA… (Entrée pour envoyer)"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        {busy ? (
          <button
            type="button"
            aria-label="Arrêter la réponse IA"
            title="Arrêter la réponse"
            className="btn flex-none"
            onClick={() => abortRef.current?.abort()}
          >
            <Square size={13} /> Stop
          </button>
        ) : (
          <button
            type="button"
            aria-label="Envoyer à l'agent IA"
            title="Envoyer"
            className="btn btn-accent flex-none"
            disabled={!input.trim()}
            onClick={() => void send()}
          >
            <Send size={13} /> Envoyer
          </button>
        )}
      </div>
    </aside>
  );
}
