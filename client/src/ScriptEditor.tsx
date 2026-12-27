// Éditeur de script avec coloration syntaxique TypeScript / Udon#.
//
// Principe (celui des éditeurs web légers) : un <textarea> transparent
// par-dessus une couche <pre> colorée. Le textarea garde curseur,
// sélection, frappe, IME et défilement natifs ; son texte est invisible
// (seul le curseur et le fond de sélection se voient), la couche colorée
// dessous affiche le même texte tokenisé par highlight.ts.
//
// Alignement caractère par caractère : même police monospace, même taille,
// même interligne (18px), même padding (8px), même tab-size, pas de
// retour à la ligne automatique (wrap="off" + white-space: pre), aucune
// graisse/italique dans la couche colorée (seules les couleurs changent,
// donc les chasses de caractères sont identiques). Le défilement du
// textarea est répercuté en transform sur la couche colorée et sur les
// numéros de ligne, sans re-rendu React à chaque pixel de scroll.

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { tokenizeScriptSyntax } from "./highlight";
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

export function ScriptEditor({ value, language, ariaLabel, onChange, errorLines }: ScriptEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const codeRef = useRef<HTMLElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const currentLineRef = useRef<HTMLDivElement | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const activeLineRef = useRef(0);
  const [activeLine, setActiveLine] = useState(0);
  const [focused, setFocused] = useState(false);

  const lineCount = useMemo(() => value.split("\n").length, [value]);
  const gutterDigits = Math.max(2, String(lineCount).length);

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
    if (event.key === "Tab") handleTab(event);
    else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) handleEnter(event);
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
      <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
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
            updateActiveLine(event.currentTarget);
            onChange(event.currentTarget.value);
          }}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          onSelect={(event) => updateActiveLine(event.currentTarget)}
          onFocus={(event) => {
            setFocused(true);
            updateActiveLine(event.currentTarget);
          }}
          onBlur={() => setFocused(false)}
        />
      </div>
    </div>
  );
}
