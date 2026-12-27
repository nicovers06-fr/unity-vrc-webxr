// Éditeur de script avec coloration syntaxique TypeScript / Udon#.
//
// Principe (celui des éditeurs web légers) : un <textarea> transparent
// par-dessus une couche <pre> colorée. Le textarea garde curseur,
// sélection, frappe, IME et défilement natifs ; son texte est invisible
// (seul le curseur et le fond de sélection se voient), la couche colorée
// dessous affiche le même texte tokenisé par highlight.ts.
//
// Aide à l'écriture (complétion, survol, signature) : udonAssist.ts,
// sur le catalogue généré depuis vscode/udon.d.ts — mêmes définitions
// que les stubs C# du clone VS Code, pour les .cs comme les .ts.
// Complétion à la frappe (identifiant, point, @, [) et Ctrl+Espace,
// flèches + Tab/Entrée pour accepter, Échap pour fermer ; survol d'un
// symbole = signature + doc ; barre de signature dans un appel.
//
// Alignement caractère par caractère : même police monospace, même taille,
// même interligne (18px), même padding (8px), même tab-size, pas de
// retour à la ligne automatique (wrap="off" + white-space: pre), aucune
// graisse/italique dans la couche colorée (seules les couleurs changent,
// donc les chasses de caractères sont identiques). Le défilement du
// textarea est répercuté en transform sur la couche colorée et sur les
// numéros de ligne, sans re-rendu React à chaque pixel de scroll.

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { tokenizeScriptSyntax } from "./highlight";
import {
  getCompletions, getHover, getSignatureHelp,
  type AssistItem, type HoverInfo, type SignatureInfo,
} from "./udonAssist";
import type { ScriptLanguage } from "./udon";

const LINE_HEIGHT = 18;
const PADDING = 8;
const INDENT = "  ";

export function HighlightedCode({ source, language }: { source: string; language: ScriptLanguage }) {
  const tokens = useMemo(() => tokenizeScriptSyntax(source, language), [source, language]);
  return (
    <>
      {tokens.map((token, index) => (
        <span key={index} className={`tok-${token.kind}`}>
          {token.text}
        </span>
      ))}
    </>
  );
}

interface ScriptEditorProps {
  value: string;
  language: ScriptLanguage;
  ariaLabel: string;
  onChange: (next: string) => void;
  /** Lignes (1-based) en erreur de compilation, numéros en rouge. */
  errorLines?: ReadonlySet<number>;
}

interface CompletionState {
  items: AssistItem[];
  index: number;
  replaceStart: number;
  replaceEnd: number;
  left: number;
  top: number;
  navigated: boolean;
}

export function ScriptEditor({ value, language, ariaLabel, onChange, errorLines }: ScriptEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const codeRef = useRef<HTMLElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const currentLineRef = useRef<HTMLDivElement | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const activeLineRef = useRef(0);
  const [activeLine, setActiveLine] = useState(0);
  const [focused, setFocused] = useState(false);
  const [completion, setCompletion] = useState<CompletionState | null>(null);
  const [hover, setHover] = useState<{ info: HoverInfo; left: number; top: number } | null>(null);
  const [signature, setSignature] = useState<SignatureInfo | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const completionListRef = useRef<HTMLDivElement | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const charWidthRef = useRef(7.2);

  const lineCount = useMemo(() => value.split("\n").length, [value]);
  const gutterDigits = Math.max(2, String(lineCount).length);

  const measureCharWidth = (textarea: HTMLTextAreaElement) => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return charWidthRef.current;
    ctx.font = getComputedStyle(textarea).font;
    const width = ctx.measureText("MMMMMMMMMM").width / 10;
    if (width > 0) charWidthRef.current = width;
    return charWidthRef.current;
  };

  const caretCoords = (textarea: HTMLTextAreaElement, offset: number) => {
    const before = textarea.value.slice(0, offset);
    const line = before.split("\n").length - 1;
    const column = offset - (before.lastIndexOf("\n") + 1);
    const charWidth = measureCharWidth(textarea);
    return {
      left: PADDING + column * charWidth - textarea.scrollLeft,
      top: PADDING + line * LINE_HEIGHT - textarea.scrollTop,
    };
  };

  const openCompletion = (textarea: HTMLTextAreaElement, explicit: boolean) => {
    const offset = textarea.selectionStart;
    const result = getCompletions(textarea.value, offset, language);
    if (!result.items.length) {
      setCompletion(null);
      return;
    }
    // À la frappe, ne pas rouvrir sur un mot déjà complet et unique
    // (ex. après avoir tapé « Log » en entier) sauf demande explicite.
    const prefix = textarea.value.slice(result.replaceStart, offset);
    if (!explicit && result.items.length === 1 && result.items[0]?.label === prefix) {
      setCompletion(null);
      return;
    }
    const coords = caretCoords(textarea, result.replaceStart);
    // Popup en position fixe clampée au viewport : l'éditeur vit souvent
    // dans la zone du bas (hauteur ~130 px), un positionnement absolu
    // dans le conteneur ferait sortir la liste de l'écran.
    const rect = textarea.getBoundingClientRect();
    const popupHeight = Math.min(228, result.items.length * 42 + 10);
    const left = Math.max(4, Math.min(rect.left + coords.left, Math.max(4, window.innerWidth - 324)));
    const topBelow = rect.top + coords.top + LINE_HEIGHT + 2;
    const top = topBelow + popupHeight <= window.innerHeight - 4
      ? topBelow
      : Math.max(4, rect.top + coords.top - popupHeight - 2);
    setHover(null);
    setCompletion({
      items: result.items,
      index: 0,
      replaceStart: result.replaceStart,
      replaceEnd: result.replaceEnd,
      left,
      top,
      navigated: false,
    });
  };

  const acceptCompletion = (item: AssistItem) => {
    if (!completion) return;
    const { replaceStart, replaceEnd } = completion;
    let insert = item.insertText;
    let cursor = replaceStart + insert.length;
    const after = value.slice(replaceEnd);
    if (item.kind === "method" && !after.startsWith("(")) {
      insert = `${insert}()`;
      cursor = replaceStart + insert.length - 1;
    }
    const blankLine = /\n( *)\n/.exec(insert);
    if (blankLine) {
      cursor = replaceStart + blankLine.index + 1 + (blankLine[1]?.length ?? 0);
    }
    setCompletion(null);
    applyEdit(value.slice(0, replaceStart) + insert + after, cursor, cursor);
  };

  const updateSignature = (textarea: HTMLTextAreaElement) => {
    setSignature(getSignatureHelp(textarea.value, textarea.selectionStart, language));
  };

  const syncScroll = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const { scrollTop, scrollLeft } = textarea;
    if (codeRef.current) {
      codeRef.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }
    if (gutterRef.current) {
      gutterRef.current.style.transform = `translateY(${-scrollTop}px)`;
    }
    if (currentLineRef.current) {
      const top = PADDING + activeLineRef.current * LINE_HEIGHT - scrollTop;
      currentLineRef.current.style.transform = `translateY(${top}px)`;
    }
  };

  const updateActiveLine = (textarea: HTMLTextAreaElement) => {
    const line = textarea.value.slice(0, textarea.selectionStart).split("\n").length - 1;
    activeLineRef.current = line;
    setActiveLine(line);
  };

  // Après une modification programmatique (Tab, Entrée indentée), replacer
  // le curseur/sélection une fois la nouvelle valeur rendue, et resynchroniser
  // le scroll (le contenu a pu changer de hauteur/largeur).
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (textarea && pendingSelection.current) {
      const { start, end } = pendingSelection.current;
      pendingSelection.current = null;
      if (document.activeElement === textarea) {
        textarea.setSelectionRange(start, end);
        updateActiveLine(textarea);
      }
    }
    syncScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, language, activeLine, focused]);

  const applyEdit = (next: string, selectionStart: number, selectionEnd: number) => {
    pendingSelection.current = { start: selectionStart, end: selectionEnd };
    onChange(next);
  };

  const handleTab = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    const textarea = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = textarea;

    if (start === end && !event.shiftKey) {
      const next = value.slice(0, start) + INDENT + value.slice(end);
      applyEdit(next, start + INDENT.length, start + INDENT.length);
      return;
    }

    // Indentation / désindentation de toutes les lignes touchées.
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const selected = value.slice(lineStart, end);
    const lines = selected.split("\n");
    // Sélection qui se termine en début de ligne : cette dernière ligne
    // (vide dans la sélection) n'est pas indentée.
    const touched = selected.endsWith("\n") ? lines.length - 1 : lines.length;
    let firstDelta = 0;
    let totalDelta = 0;
    const nextLines = lines.map((line, index) => {
      if (index >= touched) return line;
      if (event.shiftKey) {
        const removed = line.startsWith("\t") ? 1 : Math.min(INDENT.length, line.match(/^ */)?.[0].length ?? 0);
        if (index === 0) firstDelta = -removed;
        totalDelta -= removed;
        return line.slice(removed);
      }
      if (line.trim() === "") return line;
      if (index === 0) firstDelta = INDENT.length;
      totalDelta += INDENT.length;
      return INDENT + line;
    });
    if (totalDelta === 0) return;
    const next = value.slice(0, lineStart) + nextLines.join("\n") + value.slice(end);
    const nextStart = Math.max(lineStart, start + firstDelta);
    applyEdit(next, nextStart, Math.max(nextStart, end + totalDelta));
  };

  const handleEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const textarea = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = textarea;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const beforeCursor = value.slice(lineStart, start);
    const indent = beforeCursor.match(/^[ \t]*/)?.[0] ?? "";
    const opensBlock = /[{[(]\s*$/.test(beforeCursor);
    const afterCursor = value.slice(end);
    const closesBlock = /^\s*[}\])]/.test(afterCursor);

    event.preventDefault();
    if (opensBlock && closesBlock) {
      // { | } -> accolade fermante repoussée sur sa propre ligne.
      const insertion = `\n${indent}${INDENT}\n${indent}`;
      const next = value.slice(0, start) + insertion + value.slice(end);
      const cursor = start + 1 + indent.length + INDENT.length;
      applyEdit(next, cursor, cursor);
      return;
    }
    const insertion = `\n${indent}${opensBlock ? INDENT : ""}`;
    const next = value.slice(0, start) + insertion + value.slice(end);
    const cursor = start + insertion.length;
    applyEdit(next, cursor, cursor);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === " ") {
      event.preventDefault();
      openCompletion(event.currentTarget, true);
      return;
    }
    if (completion) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp"
        || event.key === "PageDown" || event.key === "PageUp") {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1
          : event.key === "ArrowUp" ? -1
          : event.key === "PageDown" ? 8 : -8;
        setCompletion((current) => {
          if (!current) return current;
          const index = (current.index + delta + current.items.length) % current.items.length;
          requestAnimationFrame(() => {
            completionListRef.current
              ?.querySelector(`[data-completion-index="${index}"]`)
              ?.scrollIntoView({ block: "nearest" });
          });
          return { ...current, index, navigated: true };
        });
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setCompletion(null);
        return;
      }
      const selected = completion.items[completion.index];
      if (selected && event.key === "Tab" && !event.shiftKey) {
        event.preventDefault();
        acceptCompletion(selected);
        return;
      }
      if (selected && event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const prefix = value.slice(completion.replaceStart, event.currentTarget.selectionStart);
        if (completion.navigated || selected.label !== prefix) {
          event.preventDefault();
          acceptCompletion(selected);
          return;
        }
        setCompletion(null);
      }
    }
    if (event.key === "Tab") handleTab(event);
    else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) handleEnter(event);
  };

  const handleMouseMove = (event: MouseEvent<HTMLTextAreaElement>) => {
    if (completion) return;
    const textarea = event.currentTarget;
    const rect = textarea.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      const charWidth = measureCharWidth(textarea);
      const line = Math.floor((y + textarea.scrollTop - PADDING) / LINE_HEIGHT);
      const column = Math.round((x + textarea.scrollLeft - PADDING) / charWidth);
      const lines = textarea.value.split("\n");
      if (line < 0 || line >= lines.length || column < 0) {
        setHover(null);
        return;
      }
      let offset = column;
      for (let i = 0; i < line; i++) offset += (lines[i]?.length ?? 0) + 1;
      const info = getHover(textarea.value, offset, language);
      if (!info) {
        setHover(null);
        return;
      }
      const hoverTop = event.clientY + 20;
      setHover({
        info,
        left: Math.max(4, Math.min(event.clientX + 12, Math.max(4, window.innerWidth - 428))),
        top: hoverTop + 110 <= window.innerHeight - 4 ? hoverTop : Math.max(4, event.clientY - 116),
      });
    }, 350);
  };

  return (
    <div
      className="script-syntax-highlight flex flex-1 min-h-0 min-w-0 bg-[#1c1f24]"
      data-syntax-highlight={language}
    >
      <div
        aria-hidden="true"
        className="script-editor-gutter script-editor-text relative flex-none overflow-hidden bg-[var(--header)] border-r border-[var(--border)] select-none"
        style={{ width: `calc(${gutterDigits}ch + 22px)` }}
      >
        <div ref={gutterRef} className="script-editor-text" style={{ paddingTop: PADDING }}>
          {Array.from({ length: lineCount }, (_, index) => (
            <div
              key={index}
              className={
                errorLines?.has(index + 1)
                  ? "text-red-400 font-semibold"
                  : index === activeLine && focused
                    ? "text-[var(--accent)]"
                    : "text-zinc-500"
              }
              style={{ height: LINE_HEIGHT, paddingRight: 8, textAlign: "right" }}
            >
              {index + 1}
            </div>
          ))}
        </div>
      </div>
      <div ref={wrapRef} className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
        {focused && (
          <div
            ref={currentLineRef}
            aria-hidden="true"
            className="absolute left-0 right-0 top-0 bg-white/[0.045] pointer-events-none"
            style={{ height: LINE_HEIGHT }}
          />
        )}
        <pre
          aria-hidden="true"
          className="script-editor-layer absolute inset-0 m-0 overflow-hidden pointer-events-none"
        >
          <code
            ref={codeRef}
            className="script-editor-text block whitespace-pre"
            style={{ padding: PADDING, width: "max-content", minWidth: "100%", minHeight: "100%" }}
          >
            <HighlightedCode source={value} language={language} />
            {"\n"}
          </code>
        </pre>
        <textarea
          ref={textareaRef}
          aria-label={ariaLabel}
          className="script-editor-input script-editor-text absolute inset-0 w-full h-full whitespace-pre resize-none outline-none select-text"
          style={{ padding: PADDING }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap="off"
          value={value}
          onChange={(event) => {
            const textarea = event.currentTarget;
            updateActiveLine(textarea);
            onChange(textarea.value);
            setHover(null);
            updateSignature(textarea);
            const before = textarea.value.slice(0, textarea.selectionStart);
            const lastChar = before.slice(-1);
            if (/[\w.@\[]/.test(lastChar) || completion) {
              openCompletion(textarea, false);
            } else {
              setCompletion(null);
            }
          }}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          onSelect={(event) => {
            updateActiveLine(event.currentTarget);
            updateSignature(event.currentTarget);
          }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => {
            if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
            setHover(null);
          }}
          onMouseDown={() => setCompletion(null)}
          onFocus={(event) => {
            setFocused(true);
            updateActiveLine(event.currentTarget);
          }}
          onBlur={() => {
            setFocused(false);
            setCompletion(null);
            setHover(null);
            setSignature(null);
          }}
        />
        {signature && focused && (
          <div
            aria-live="polite"
            className="absolute left-2 right-2 bottom-1 z-20 pointer-events-none rounded border border-[var(--border)] bg-[var(--header)] px-2 py-1 text-[11.5px] mono shadow-lg"
          >
            <span className="text-[var(--dim)]">{signature.label.slice(0, signature.label.indexOf("(") + 1)}</span>
            {signature.params.map((param, index) => (
              <span key={index}>
                {index > 0 && <span className="text-[var(--dim)]">, </span>}
                <span className={index === signature.activeParam ? "text-[var(--accent)] font-semibold" : ""}>
                  {param}
                </span>
              </span>
            ))}
            <span className="text-[var(--dim)]">)</span>
          </div>
        )}
        {hover && !completion && (
          <div
            role="tooltip"
            className="fixed z-50 pointer-events-none max-w-[420px] rounded border border-[var(--border)] bg-[var(--header)] px-2.5 py-2 shadow-xl"
            style={{ left: hover.left, top: hover.top }}
          >
            <div className="mono text-[12px] text-[var(--text)] break-words">{hover.info.signature}</div>
            {hover.info.doc && (
              <div className="mt-1 text-[11.5px] leading-snug text-[var(--dim)]">{hover.info.doc}</div>
            )}
            {hover.info.namespace && (
              <div className="mt-1 text-[10.5px] mono text-[var(--dim)]">{hover.info.namespace}</div>
            )}
          </div>
        )}
        {completion && (
          <div
            ref={completionListRef}
            role="listbox"
            aria-label={language === "udonsharp" ? "Complétion Udon#" : "Complétion TypeScript"}
            className="fixed z-50 w-[320px] max-w-[calc(100vw-8px)] max-h-[228px] overflow-y-auto rounded border border-[var(--border)] bg-[var(--header)] shadow-xl py-1"
            style={{ left: completion.left, top: completion.top }}
          >
            {completion.items.map((item, index) => (
              <button
                key={`${item.label}-${item.detail}-${index}`}
                type="button"
                role="option"
                aria-selected={index === completion.index}
                data-completion-index={index}
                className={`block w-full text-left px-2.5 py-1 ${
                  index === completion.index ? "bg-[var(--sel)] text-white" : "text-[var(--text)]"
                }`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  acceptCompletion(item);
                }}
                onMouseEnter={() => setCompletion((current) =>
                  current ? { ...current, index } : current)}
              >
                <span className="mono text-[12px] font-semibold">{item.label}</span>
                <span className={`ml-2 mono text-[10.5px] ${index === completion.index ? "text-white/80" : "text-[var(--dim)]"}`}>
                  {item.detail}
                </span>
                {item.doc && index === completion.index && (
                  <span className="block text-[11px] leading-snug opacity-80">{item.doc}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
