// Panneau de chat de l'agent IA intégré (menu IA de la topbar) : aucun
// onglet par défaut, il ne se place en zone de droite que si l'agent est
// activé et le toggle « Afficher le panneau IA » coché, déplaçable
// ensuite de zone en zone. Responsive selon la largeur de sa zone
// (container queries dans theme.css : en-tête et zone de saisie passent
// en vertical quand c'est trop étroit).
//
// Voie prioritaire : LanguageModel de Chrome (modèle local, téléchargé au
// premier appel avec progression). Si elle est indisponible, le gros bloc
// d'explication en français simple n'apparaît qu'UNE fois, au début de la
// conversation (jamais répété à chaque message) ; un changement de
// situation en cours de conversation ne produit qu'un court avis, dans le
// bloc Réflexion. Bascule automatique Gemini via le proxy serveur en
// streaming (./ai/chat, clé côté serveur uniquement).
//
// Toutes les actions avant le message de réponse finale (statuts, appels
// d'outils WebMCP et leurs résultats, étapes intermédiaires du modèle,
// courts avis) vivent dans un bloc « Réflexion » dépliable : DÉPLIÉ par
// défaut tant que l'agent travaille (on voit les actions en direct),
// REPLIÉ par défaut une fois terminé, dépliable/repliable manuellement
// ensuite. La réponse finale reste hors du bloc, visible normalement.
// Les outils consequential demandent une confirmation explicite ici même
// avant exécution (dialogue visible, hors Réflexion). Bouton Stop pendant
// le streaming, erreurs en français simple + détail brut copiable.
import { useEffect, useRef, useState } from "react";
import { Bot, Brain, ChevronDown, Copy, Loader2, Send, Sparkles, Square, X } from "lucide-react";
import {
  buildAiSystemPrompt, explainLanguageModelUnavailable, getLanguageModel,
  isLanguageModelUsable, languageModelAvailability, localAiNotice,
  parseToolCalls, streamGeminiProxy, streamLanguageModel, stripToolBlocks,
  type AiChatMessage, type AiToolCall, type LanguageModelAvailability,
} from "./aiAgent";
import type { WebMcpTool } from "./webmcp";

interface ReflectionStep {
  id: number;
  kind: "status" | "tool" | "assistant" | "notice";
  text: string;
  detail?: string;
  toolName?: string;
}

type ChatEntry =
  | {
      id: number;
      role: "user" | "assistant" | "system";
      text: string;
      detail?: string;
    }
  | {
      id: number;
      role: "reflection";
      steps: ReflectionStep[];
      // Terminée = réponse finale (ou erreur/arrêt) atteinte : le bloc se
      // replie par défaut. openOverride = choix manuel de l'utilisateur,
      // réinitialisé à la fin pour appliquer le repli par défaut.
      done: boolean;
      openOverride?: boolean;
    };

interface PendingConfirm {
  call: AiToolCall;
  resolve: (ok: boolean) => void;
}

const MAX_TOOL_ROUNDS = 6;

/** Résumé d'arguments pour la confirmation : les grosses valeurs (ex. un
 *  zip en base64 pour import_project_zip) sont tronquées, jamais affichées
 *  en entier dans le dialogue. */
function summarizeArgs(args: Record<string, unknown>): string {
  const shown: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    shown[key] = typeof value === "string" && value.length > 160
      ? `${value.slice(0, 80)}… (${value.length} caractères)`
      : value;
  }
  return JSON.stringify(shown);
}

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
  // Dernière disponibilité LanguageModel observée dans CETTE conversation :
  // pilote l'avis unique (localAiNotice). null = pas encore observée.
  const localStatusRef = useRef<LanguageModelAvailability | null>(null);
  const toolsRef = useRef(props.tools);
  toolsRef.current = props.tools;
  const summaryRef = useRef(props.sceneSummary);
  summaryRef.current = props.sceneSummary;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries, pending, download]);

  // Désactivation / fermeture du panneau : tout appel en cours est coupé.
  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const nextId = (): number => {
    idRef.current += 1;
    return idRef.current;
  };
  const push = (entry: ChatEntry): number => {
    setEntries((prev) => [...prev, entry]);
    return entry.id;
  };
  const patchText = (id: number, text: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id && e.role !== "reflection" ? { ...e, text } : e)));
  };
  const addStep = (reflectionId: number, step: Omit<ReflectionStep, "id">): number => {
    const id = nextId();
    setEntries((prev) => prev.map((e) => (
      e.id === reflectionId && e.role === "reflection"
        ? { ...e, steps: [...e.steps, { ...step, id }] }
        : e
    )));
    return id;
  };
  const patchStep = (reflectionId: number, stepId: number, patch: Partial<Omit<ReflectionStep, "id">>) => {
    setEntries((prev) => prev.map((e) => (
      e.id === reflectionId && e.role === "reflection"
        ? { ...e, steps: e.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)) }
        : e
    )));
  };
  // Fin du travail de l'agent pour une demande : la Réflexion se replie
  // par défaut (choix manuel pendant le travail réinitialisé), ou
  // disparaît si elle n'a aucune étape à montrer.
  const finishReflection = (reflectionId: number) => {
    setEntries((prev) => prev.flatMap((e) => {
      if (e.id !== reflectionId || e.role !== "reflection") return [e];
      if (e.steps.length === 0) return [];
      return [{ ...e, done: true, openOverride: undefined }];
    }));
  };

  /**
   * Enregistre une observation de disponibilité de l'IA locale et affiche
   * l'avis correspondant : gros bloc UNE fois au début de la conversation
   * (inséré en tête), court avis dans la Réflexion si la situation change
   * ensuite, rien si elle est inchangée.
   */
  const noteLocalAvailability = (status: LanguageModelAvailability, reflectionId?: number) => {
    const notice = localAiNotice(localStatusRef.current, status);
    localStatusRef.current = status;
    if (notice === "full") {
      const entry: ChatEntry = {
        id: nextId(),
        role: "system",
        text: `${explainLanguageModelUnavailable(status)} Je passe donc par Gemini (via le serveur) pour cette conversation.`,
      };
      setEntries((prev) => [entry, ...prev]);
    } else if (notice === "short-unavailable" || notice === "short-available") {
      const text = notice === "short-unavailable"
        ? "L'IA locale de Chrome n'est plus disponible : je passe par Gemini."
        : "L'IA locale de Chrome est de nouveau disponible : je l'utilise en priorité.";
      if (reflectionId !== undefined) {
        addStep(reflectionId, { kind: "notice", text });
      } else {
        push({ id: nextId(), role: "system", text });
      }
    }
  };

  // Début de la conversation : on vérifie une fois la disponibilité de
  // l'IA locale (availability() ne télécharge rien) pour poser, si
  // besoin, le gros bloc d'explication en tête — une seule fois.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const status = await languageModelAvailability(getLanguageModel());
      if (cancelled) return;
      noteLocalAvailability(status);
      if (status === "available") setBackend("IA locale Chrome (LanguageModel)");
      else if (status === "downloadable" || status === "downloading") {
        setBackend("IA locale Chrome — modèle téléchargé au premier appel");
      } else setBackend("Gemini via le serveur (IA locale indisponible)");
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmTool = (call: AiToolCall): Promise<boolean> =>
    new Promise((resolve) => setPending({ call, resolve }));

  const executeTool = async (call: AiToolCall, reflectionId: number): Promise<string> => {
    const tool = toolsRef.current.find((t) => t.name === call.name);
    if (!tool) {
      addStep(reflectionId, {
        kind: "tool",
        text: `Outil inconnu : ${call.name}`,
        toolName: call.name,
      });
      return JSON.stringify({ ok: false, error: `Outil inconnu : ${call.name}` });
    }
    if (tool.annotations?.consequential) {
      addStep(reflectionId, {
        kind: "notice",
        text: `Confirmation demandée pour l'action sensible ${call.name}…`,
        toolName: call.name,
      });
      const ok = await confirmTool(call);
      if (!ok) {
        addStep(reflectionId, {
          kind: "notice",
          text: `Action ${call.name} refusée par toi : elle n'a pas été exécutée.`,
          toolName: call.name,
        });
        return JSON.stringify({ ok: false, error: "Refusée par l'utilisateur" });
      }
    }
    const stepId = addStep(reflectionId, {
      kind: "tool",
      text: `${call.name}(${summarizeArgs(call.args)}) → en cours…`,
      toolName: call.name,
    });
    const result = await tool.execute(call.args);
    const text = result.content.map((c) => c.text).join("\n");
    patchStep(reflectionId, stepId, {
      text: `${call.name}(${summarizeArgs(call.args)}) → ${result.isError ? "échec" : "fait"}`,
      detail: text.slice(0, 2000),
    });
    return text.slice(0, 6000);
  };

  /** Un tour de modèle, en streaming, voie locale d'abord puis Gemini.
   *  Tous ses statuts vont dans la Réflexion de la demande. */
  const runModelTurn = async (
    history: AiChatMessage[],
    prompt: string,
    signal: AbortSignal,
    reflectionId: number,
    round: number,
    onDelta: (full: string) => void,
  ): Promise<string> => {
    const statusStepId = addStep(reflectionId, {
      kind: "status",
      text: round === 0 ? "Je prépare la réponse…" : "Je continue après les actions…",
    });
    const tools = toolsRef.current.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      consequential: t.annotations?.consequential === true,
    }));
    const systemPrompt = buildAiSystemPrompt(tools, summaryRef.current);
    const lm = getLanguageModel();
    const status = await languageModelAvailability(lm);
    noteLocalAvailability(status, reflectionId);
    if (lm && isLanguageModelUsable(status)) {
      setBackend(status === "available"
        ? "IA locale Chrome (LanguageModel)"
        : "IA locale Chrome — téléchargement du modèle…");
      patchStep(reflectionId, statusStepId, {
        text: status === "available"
          ? "IA locale Chrome répond…"
          : "IA locale Chrome : téléchargement du modèle, puis réponse…",
      });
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
        patchStep(reflectionId, statusStepId, { text: "IA locale Chrome a répondu." });
        return text;
      } catch (err) {
        setDownload(null);
        if (err instanceof Error && err.name === "AbortError") throw err;
        addStep(reflectionId, {
          kind: "notice",
          text: "L'IA locale de Chrome a échoué sur cette demande, je bascule sur Gemini.",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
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
          if (model && model !== event.model) {
            addStep(reflectionId, {
              kind: "notice",
              text: `Bascule sur le modèle de secours ${event.model}.`,
            });
          }
          model = event.model;
          setBackend(`Gemini · ${model}`);
          patchStep(reflectionId, statusStepId, { text: `Gemini · ${model} répond…` });
        } else if (event.type === "delta") {
          full += event.text;
          onDelta(full);
        }
      },
    });
    if (model) {
      setBackend(`Gemini · ${model}`);
      patchStep(reflectionId, statusStepId, { text: `Gemini · ${model} a répondu.` });
    }
    return text;
  };

  const send = async () => {
    const prompt = input.trim();
    if (!prompt || busy) return;
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    push({ id: nextId(), role: "user", text: prompt });
    // La Réflexion de cette demande : dépliée tant qu'elle n'est pas
    // terminée. La réponse finale streamera dans l'entrée assistant qui
    // la suit, hors du bloc ; si un tour intermédiaire appelle des
    // outils, son texte visible rejoint la Réflexion.
    const reflectionId = push({ id: nextId(), role: "reflection", steps: [], done: false });
    const finalId = push({ id: nextId(), role: "assistant", text: "" });
    let history = [...historyRef.current];
    let currentPrompt = prompt;
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const raw = await runModelTurn(
          history, currentPrompt, controller.signal, reflectionId, round,
          (full) => { patchText(finalId, stripToolBlocks(full) || "…"); },
        );
        const calls = parseToolCalls(raw);
        const visible = stripToolBlocks(raw);
        history = [
          ...history,
          { role: "user", content: currentPrompt },
          { role: "assistant", content: raw },
        ];
        historyRef.current = history;
        if (calls.length === 0) {
          patchText(finalId, visible || "(réponse vide)");
          break;
        }
        // Tour intermédiaire : ce n'est pas la réponse finale, son texte
        // visible passe dans la Réflexion avant l'exécution des actions.
        if (visible) addStep(reflectionId, { kind: "assistant", text: visible });
        patchText(finalId, "");
        const results: string[] = [];
        for (const call of calls) {
          results.push(`Résultat de ${call.name} : ${await executeTool(call, reflectionId)}`);
          if (controller.signal.aborted) break;
        }
        if (controller.signal.aborted) break;
        if (round === MAX_TOOL_ROUNDS - 1) {
          push({
            id: nextId(),
            role: "system",
            text: "Limite d'actions enchaînées atteinte pour cette demande — dis-moi si je dois continuer.",
          });
          break;
        }
        currentPrompt = `${results.join("\n")}\nContinue : si la demande initiale est terminée, réponds en texte simple sans bloc tool.`;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        push({ id: nextId(), role: "system", text: "Réponse arrêtée." });
      } else {
        const detail = (err as { detail?: string })?.detail ?? "";
        push({
          id: nextId(),
          role: "system",
          text: err instanceof Error ? err.message : `Échec de l'agent IA : ${String(err)}`,
          detail: detail || undefined,
        });
      }
    } finally {
      finishReflection(reflectionId);
      setBusy(false);
      setDownload(null);
      abortRef.current = null;
    }
  };

  const detailBlock = (detail: string) => (
    <details className="mt-1">
      <summary className="cursor-pointer text-[11px]">Détail</summary>
      <pre className="whitespace-pre-wrap break-words text-[11px] mt-1 select-text">{detail}</pre>
      <button
        type="button"
        className="btn !py-0.5 !px-2 text-[11px] mt-1"
        onClick={() => void navigator.clipboard?.writeText(detail).catch(() => undefined)}
      >
        <Copy size={11} /> Copier le détail
      </button>
    </details>
  );

  const hasConversation = entries.some((e) => e.role === "user");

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
        {entries.map((entry) => {
          if (entry.role === "reflection") {
            if (entry.steps.length === 0 && entry.done) return null;
            // Dépliée par défaut tant qu'elle n'est pas terminée, repliée
            // par défaut une fois terminée ; le clic manuel prime ensuite.
            const open = entry.openOverride ?? !entry.done;
            const stepCount = entry.steps.length;
            return (
              <div key={entry.id} className="rounded bg-[var(--surface)] px-2.5 py-1.5">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`Réflexion${entry.done ? " terminée" : " en cours"}, ${stepCount} étape${stepCount > 1 ? "s" : ""} — ${open ? "replier" : "déplier"}`}
                  className="flex items-center gap-1.5 w-full text-left text-[11.5px] text-[var(--dim)] cursor-pointer"
                  onClick={() => setEntries((prev) => prev.map((e) => (
                    e.id === entry.id && e.role === "reflection"
                      ? { ...e, openOverride: !open }
                      : e
                  )))}
                >
                  {entry.done
                    ? <Brain size={12} className="flex-none text-[var(--accent)]" />
                    : <Loader2 size={12} className="flex-none animate-spin text-[var(--accent)]" />}
                  <span className="font-semibold">
                    {entry.done ? "Réflexion" : "Réflexion en cours…"}
                  </span>
                  <span>
                    · {stepCount} étape{stepCount > 1 ? "s" : ""}
                  </span>
                  <ChevronDown
                    size={13}
                    className={`ml-auto flex-none transition-transform ${open ? "" : "-rotate-90"}`}
                  />
                </button>
                {open && (
                  <div className="mt-1.5 space-y-1.5">
                    {entry.steps.length === 0 && (
                      <p className="text-[11.5px] text-[var(--dim)]">Je m'y mets…</p>
                    )}
                    {entry.steps.map((step) => (
                      <div
                        key={step.id}
                        className={`text-[11.5px] whitespace-pre-wrap break-words ${
                          step.kind === "assistant" ? "text-[var(--text)]" : "text-[var(--dim)]"
                        } ${step.kind === "tool" ? "mono" : ""}`}
                      >
                        {step.text}
                        {step.detail && detailBlock(step.detail)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }
          if (entry.text === "") return null;
          return (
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
                {entry.detail && detailBlock(entry.detail)}
              </div>
            </div>
          );
        })}
        {!hasConversation && (
          <p className="text-[var(--dim)]">
            Demande-moi quelque chose sur ta map, par exemple « ajoute un cube rouge
            à côté du spawn » ou « qu'est-ce qui bloque la validation VRChat ? ».
            Les actions sensibles te demandent confirmation avant d'être exécutées,
            et tout ce que je fais avant ma réponse finale se replie dans le bloc
            Réflexion.
          </p>
        )}
        {pending && (
          <div className="border border-[var(--accent)] rounded px-3 py-2 bg-[var(--surface)]" role="alertdialog" aria-label="Confirmation d'action IA">
            <p className="text-[12.5px]">
              L'agent veut exécuter <strong className="mono">{pending.call.name}</strong>
              {" "}avec <span className="mono break-all">{summarizeArgs(pending.call.args)}</span>.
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
