// Séparateur redimensionnable façon Unity : drag souris/tactile (Pointer
// Events), clavier (flèches, PageUp/PageDown, Origine = réinitialiser),
// double-clic = taille par défaut de la zone. Aucun geste molette requis.
// Le composant ne connaît que des deltas : la taille résultante est un état
// strictement local à ce navigateur (voir layout.ts), jamais synchronisé.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

export interface LayoutSeparatorProps {
  /** Libellé accessible, ex. « Redimensionner la Hierarchy ». */
  label: string;
  /** vertical = bord gauche/droit (drag horizontal) ; horizontal = bord bas/haut. */
  orientation: "vertical" | "horizontal";
  /** Taille actuelle de la zone (px, ou % pour le panneau mobile). */
  value: number;
  min: number;
  max: number;
  /**
   * Sens du drag : +1 quand tirer vers la droite/le bas agrandit la zone
   * (Hierarchy, arbre Project, liste Scripts), -1 quand tirer vers la
   * gauche/le haut l'agrandit (Inspector, panneau du bas, feuille mobile).
   */
  direction: 1 | -1;
  /** Nouvelle taille demandée (déjà bornée par l'appelant si besoin). */
  onResize: (value: number) => void;
  /** Unités de taille par pixel de drag (1 par défaut ; %/px sur mobile). */
  scale?: number;
  /** Pas clavier en unités de taille (8 par défaut). */
  keyboardStep?: number;
  /** Fin de geste (pointerup, touche) : persistance locale. */
  onCommit: () => void;
  /** Double-clic / touche Origine : retour à la taille par défaut. */
  onReset: () => void;
  className?: string;
  style?: CSSProperties;
}

export function LayoutSeparator(props: LayoutSeparatorProps) {
  const dragRef = useRef<{ pointerId: number; start: number; startValue: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const vertical = props.orientation === "vertical";

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    props.onCommit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = (props.keyboardStep ?? 8) * (e.shiftKey ? 3 : 1);
    let delta: number | null = null;
    if (e.key === "Home") {
      e.preventDefault();
      props.onReset();
      return;
    }
    if (vertical && e.key === "ArrowRight") delta = step;
    else if (vertical && e.key === "ArrowLeft") delta = -step;
    else if (!vertical && e.key === "ArrowDown") delta = step;
    else if (!vertical && e.key === "ArrowUp") delta = -step;
    else if (e.key === "PageDown") delta = step * 4;
    else if (e.key === "PageUp") delta = -step * 4;
    if (delta === null) return;
    e.preventDefault();
    props.onResize(props.value + delta * props.direction);
    props.onCommit();
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={props.label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-valuemin={Math.round(props.min)}
      aria-valuemax={Math.round(props.max)}
      aria-valuenow={Math.round(props.value)}
      title={`${props.label} — glisser pour redimensionner (local, non synchronisé), double-clic pour réinitialiser`}
      data-layout-separator={props.label}
      className={`layout-separator ${vertical ? "layout-separator-vertical" : "layout-separator-horizontal"}${dragging ? " dragging" : ""} ${props.className ?? ""}`}
      style={props.style}
      onDoubleClick={(e) => { e.preventDefault(); props.onReset(); }}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
          pointerId: e.pointerId,
          start: vertical ? e.clientX : e.clientY,
          startValue: props.value,
        };
        setDragging(true);
        document.body.style.cursor = vertical ? "col-resize" : "row-resize";
        document.body.style.userSelect = "none";
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        const delta = (vertical ? e.clientX : e.clientY) - drag.start;
        props.onResize(drag.startValue + delta * props.direction * (props.scale ?? 1));
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
