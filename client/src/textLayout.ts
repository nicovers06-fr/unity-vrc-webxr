// Mise en page des textes de pancartes (TextMeshPro / UI Text,
// ADR-0044) — logique pure, sans DOM : Editor3D fournit la mesure
// canvas, les tests une mesure proportionnelle.
//
// Avant : un sprite centré, police fixe 92 px condensée par
// fillText(maxWidth), 3 lignes max — l'alignement Unity (gauche/
// centre/droite), la taille de police du rect, l'auto-size TMP et le
// mode de débordement étaient ignorés : la pancarte d'arche
// « Portfolio XR » sortait décalée/tronquée à gauche (capture
// Nicolas, vallée alpine, 2026-12-28). Ici : retour à la ligne par
// mots dans la largeur du rect, auto-size borné (fontSizeMin/Max)
// qui réduit jusqu'à tenir, débordement Ellipsis/Truncate comme TMP.

export type TextHorizontalAlignment = "Left" | "Center" | "Right" | "Justified";
export type TextVerticalAlignment = "Top" | "Middle" | "Bottom";
export type TextOverflowMode = "Overflow" | "Ellipsis" | "Truncate" | "Masking";

export interface PanelTextSpec {
  text: string;
  alignment: TextHorizontalAlignment;
  verticalAlignment: TextVerticalAlignment;
  /** Taille de police en unités du rect (TMP m_fontSize) ; 0 = auto. */
  fontSize: number;
  autoSizing: boolean;
  fontSizeMin: number;
  fontSizeMax: number;
  overflowMode: TextOverflowMode;
  color: string;
  /** Retour à la ligne par mots (TMP wrapping / UI Horizontal Overflow Wrap). */
  wrap: boolean;
}

export interface LaidOutText {
  lines: string[];
  /** Taille de police finale, mêmes unités que l'entrée. */
  fontSize: number;
  lineHeight: number;
  /** Vrai si le texte a dû être tronqué (ellipsis ou lignes coupées). */
  truncated: boolean;
}

/** Mesure la largeur d'une ligne à une taille de police donnée. */
export type MeasureText = (line: string, fontSize: number) => number;

/**
 * Taille de police TMP en unités du rect (ADR-0053). TMP échelonne
 * son maillage de texte par
 * `fontSize / pointSize × (isOrthographic ? 1 : 0,1)` : en Canvas
 * (TextMeshProUGUI, orthographique) l'em vaut fontSize unités du
 * rect (44 dans un Canvas 900×260) ; hors Canvas (TextMeshPro 3D,
 * libellés de boutons/pancartes) l'em vaut fontSize × 0,1 unité
 * monde (0,32 → em de 0,032 m sur un bouton de 0,52×0,20 m).
 * Rendre fontSize tel quel en unités du rect donnait un texte
 * 10× trop grand, débordant de son bouton (capture vallée v51).
 * Vaut aussi pour fontSizeMin/fontSizeMax (auto-size).
 */
export function tmpFontSizeInRectUnits(
  fontSize: number,
  orthographic: boolean,
): number {
  return orthographic ? fontSize : fontSize * 0.1;
}

/**
 * Pixels du canvas de texte par unité du rect. Aucun plancher à 1
 * sur la largeur du rect : un libellé de 0,13 m de large dessiné
 * sur 1024 px vaut ~7877 px/unité — plafonner à 1024 px/unité
 * rendait sa police ~8× trop petite une fois le facteur TMP 3D
 * appliqué (ADR-0053).
 */
export function panelTextPxPerUnit(
  canvasWidth: number,
  rectWidth: number,
): number {
  return canvasWidth / Math.max(0.01, Math.abs(rectWidth));
}

const ELLIPSIS = "…";

/** Découpe un paragraphe en lignes tenant dans maxWidth (mots entiers). */
function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  fontSize: number,
  measure: MeasureText,
  wrap: boolean,
): string[] {
  if (!wrap || maxWidth <= 0) return [paragraph];
  const words = paragraph.split(/(\s+)/).filter((w) => w.length > 0);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  const pushWord = (word: string): void => {
    // Mot seul plus large que le rect : coupé caractère par caractère
    // (TMP casse les mots trop longs plutôt que déborder du rect).
    let rest = word;
    while (rest.length > 1 && measure(rest, fontSize) > maxWidth) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut), fontSize) > maxWidth) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    current = rest;
  };
  for (const word of words) {
    if (/^\s+$/.test(word)) {
      if (current && measure(current + word, fontSize) <= maxWidth) current += word;
      continue;
    }
    if (!current) { pushWord(word); continue; }
    const candidate = current.endsWith(" ") || current.endsWith("\t")
      ? current + word
      : `${current} ${word}`;
    if (measure(candidate, fontSize) <= maxWidth) current = candidate;
    else {
      lines.push(current.trimEnd());
      current = "";
      pushWord(word);
    }
  }
  if (current || !lines.length) lines.push(current.trimEnd());
  return lines;
}

function layoutAt(
  spec: PanelTextSpec,
  maxWidth: number,
  fontSize: number,
  measure: MeasureText,
): string[] {
  // Balises rich-text TMP/Unity (<b>, <size=50%>, <color=…>) : l'aperçu
  // ne les interprète pas, elles ne doivent pas s'afficher telles
  // quelles sur la pancarte. <br> = saut de ligne.
  const plain = spec.text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "");
  return plain.split("\n").flatMap((paragraph) =>
    wrapParagraph(paragraph, maxWidth, fontSize, measure, spec.wrap));
}

/**
 * Dispose le texte dans un rect (largeur/hauteur en unités rect,
 * police en mêmes unités). Auto-size : la plus grande taille entre
 * fontSizeMin et fontSizeMax qui tient en largeur ET en hauteur,
 * comme TMP (recherche dichotomique bornée). Sans auto-size, la
 * taille demandée est gardée et le débordement suit overflowMode.
 */
export function layoutPanelText(
  spec: PanelTextSpec,
  rectWidth: number,
  rectHeight: number,
  measure: MeasureText,
): LaidOutText {
  const width = Math.max(1, Math.abs(rectWidth));
  const height = Math.max(1, Math.abs(rectHeight));
  const lineHeightOf = (fontSize: number): number => fontSize * 1.2;
  const fits = (fontSize: number): boolean => {
    const lines = layoutAt(spec, width, fontSize, measure);
    return lines.length * lineHeightOf(fontSize) <= height
      && lines.every((line) => measure(line, fontSize) <= width);
  };

  let fontSize = spec.fontSize > 0 ? spec.fontSize : height * 0.5;
  if (spec.autoSizing) {
    const max = spec.fontSizeMax > 0 ? spec.fontSizeMax : fontSize;
    const min = spec.fontSizeMin > 0 ? Math.min(spec.fontSizeMin, max) : max * 0.1;
    if (fits(max)) {
      fontSize = max;
    } else if (!fits(min)) {
      fontSize = min;
    } else {
      let lo = min;
      let hi = max;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      fontSize = lo;
    }
  }

  let lines = layoutAt(spec, width, fontSize, measure);
  let truncated = false;
  const maxLines = Math.max(1, Math.floor(height / lineHeightOf(fontSize)));
  if (lines.length > maxLines && spec.overflowMode !== "Overflow") {
    truncated = true;
    lines = lines.slice(0, maxLines);
    if (spec.overflowMode === "Ellipsis" && lines.length) {
      let last = lines[lines.length - 1] ?? "";
      while (last.length > 0 && measure(last + ELLIPSIS, fontSize) > width) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[lines.length - 1] = last + ELLIPSIS;
    }
  }
  // Ligne unique plus large que le rect sans wrap : ellipsis/truncate
  // coupe, Overflow laisse déborder (comme TMP).
  if (spec.overflowMode === "Ellipsis" || spec.overflowMode === "Truncate") {
    lines = lines.map((line) => {
      if (measure(line, fontSize) <= width) return line;
      truncated = true;
      const suffix = spec.overflowMode === "Ellipsis" ? ELLIPSIS : "";
      let cut = line;
      while (cut.length > 0 && measure(cut + suffix, fontSize) > width) {
        cut = cut.slice(0, -1);
      }
      return cut.trimEnd() + suffix;
    });
  }
  return { lines, fontSize, lineHeight: lineHeightOf(fontSize), truncated };
}

/** X de départ d'une ligne selon l'alignement (unités rect, origine gauche). */
export function alignedLineX(
  alignment: TextHorizontalAlignment,
  rectWidth: number,
  lineWidth: number,
): number {
  if (alignment === "Right") return rectWidth - lineWidth;
  if (alignment === "Center") return (rectWidth - lineWidth) / 2;
  return 0; // Left / Justified (justifié approché à gauche dans l'aperçu)
}

/** Y du haut du bloc de texte selon l'alignement vertical (origine haut). */
export function alignedBlockY(
  alignment: TextVerticalAlignment,
  rectHeight: number,
  blockHeight: number,
): number {
  if (alignment === "Bottom") return rectHeight - blockHeight;
  if (alignment === "Middle") return (rectHeight - blockHeight) / 2;
  return 0;
}
