// Boussole d'orientation Unity, en haut à droite de la vue Scene
// (desktop/tablette, édition uniquement — App.tsx ne la monte ni sur
// téléphone spectateur, ni en Play, ni dans l'onglet Game) : cônes
// d'axes X rouge / Y vert / Z bleu qui suivent l'orientation caméra en
// temps réel, extrémités négatives en petits cercles, cube central =
// bascule perspective/orthographique, glisser = orbiter. Aucune
// molette ni clic milieu requis ; chaque extrémité et le centre sont
// de vrais boutons (clavier, lecteurs d'écran).
//
// L'état caméra est lu dans Editor3D à chaque frame d'affichage et
// l'overlay ne se re-rend que si la projection a réellement changé :
// aucun rendu WebGL supplémentaire, la boucle unique de rendu reste
// celle d'Editor3D (setAnimationLoop, anti-clignotement ADR-0029).
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { Editor3D, SceneCompassState } from "./Editor3D";
import { SCENE_VIEW_SPECS, sceneProjectionLabelFr, type CompassAxisId } from "./sceneCompassModel";

const SIZE = 104;
const CENTER = SIZE / 2;
const RADIUS_POS = 34;
const RADIUS_NEG = 27;

function sameState(a: SceneCompassState | null, b: SceneCompassState): boolean {
  if (!a || a.projection !== b.projection || a.alignedView !== b.alignedView) return false;
  return a.axes.every((axis, i) => {
    const other = b.axes[i];
    return other !== undefined
      && axis.id === other.id
      && Math.abs(axis.x - other.x) < 0.0015
      && Math.abs(axis.y - other.y) < 0.0015
      && Math.abs(axis.depth - other.depth) < 0.0015;
  });
}

export function SceneCompass({ editorRef }: { editorRef: RefObject<Editor3D | null> }) {
  const [state, setState] = useState<SceneCompassState | null>(null);
  const [hover, setHover] = useState<CompassAxisId | "center" | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; lastX: number; lastY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(0);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const editor = editorRef.current;
      if (editor) {
        const next = editor.compassState();
        setState((prev) => (sameState(prev, next) ? prev : next));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [editorRef]);

  if (!state) return null;
  const projectionLabel = sceneProjectionLabelFr(state.projection);
  const otherLabel = sceneProjectionLabelFr(state.projection === "perspective" ? "orthographic" : "perspective");

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    // Pas de setPointerCapture ici : capturer dès le pointerdown
    // retargette le click sur le conteneur et les boutons axe/centre ne
    // le reçoivent jamais. La capture ne se fait qu'au franchissement du
    // seuil de drag (onPointerMove), quand ce n'est plus un clic.
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // Seuil de 4 px depuis le départ : un vrai glisser orbite (le
    // déplacement accumulé est appliqué d'un coup au franchissement),
    // un clic reste un clic sur l'axe ou le centre.
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 4) return;
    if (!drag.moved) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    }
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.moved = true;
    if (dx !== 0 || dy !== 0) editorRef.current?.orbitByPixels(dx, dy);
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved) suppressClickRef.current = performance.now();
    dragRef.current = null;
  };
  const clickGuard = () => performance.now() - suppressClickRef.current < 250;

  return (
    <div
      className="scene-compass absolute top-1.5 right-1.5 z-20 select-none"
      style={{ width: SIZE, height: SIZE + 16 }}
      role="group"
      aria-label={`Boussole d'orientation de la vue Scene, projection ${projectionLabel.toLowerCase()}${state.alignedView ? `, vue ${SCENE_VIEW_SPECS[state.alignedView].labelFr}` : ""}. Cliquer un axe aligne la vue, le centre bascule perspective et orthographique, glisser orbite.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="block pointer-events-none"
        aria-hidden="true"
        style={{ filter: "drop-shadow(0 1px 3px rgba(0,0,0,.65))" }}
      >
        {state.axes.map((axis) => {
          const radius = axis.sign > 0 ? RADIUS_POS : RADIUS_NEG;
          const ex = CENTER + axis.x * radius;
          const ey = CENTER + axis.y * radius;
          const dim = axis.depth < 0;
          const active = state.alignedView === axis.view;
          const hovered = hover === axis.id;
          return (
            <g key={axis.id} opacity={dim ? 0.45 : 1}>
              <line
                x1={CENTER}
                y1={CENTER}
                x2={ex}
                y2={ey}
                stroke={axis.color}
                strokeWidth={axis.sign > 0 ? 2.4 : 1.6}
                strokeLinecap="round"
              />
              {axis.sign > 0 ? (
                <>
                  <circle
                    cx={ex}
                    cy={ey}
                    r={hovered || active ? 11 : 10}
                    fill={axis.color}
                    stroke={active ? "#ffffff" : "rgba(0,0,0,.45)"}
                    strokeWidth={active ? 2 : 1}
                  />
                  <text
                    x={ex}
                    y={ey}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="11"
                    fontWeight="700"
                    fill="#ffffff"
                  >
                    {axis.letter}
                  </text>
                </>
              ) : (
                <circle
                  cx={ex}
                  cy={ey}
                  r={hovered || active ? 6 : 5}
                  fill="rgba(20,22,26,.85)"
                  stroke={active ? "#ffffff" : axis.color}
                  strokeWidth={active ? 2 : 1.6}
                />
              )}
            </g>
          );
        })}
        {/* Cube central Unity : bascule perspective / orthographique. */}
        <g opacity={hover === "center" ? 1 : 0.92}>
          <polygon
            points={`${CENTER},${CENTER - 9} ${CENTER + 8},${CENTER - 4.5} ${CENTER},${CENTER} ${CENTER - 8},${CENTER - 4.5}`}
            fill={state.projection === "orthographic" ? "#f5c542" : "#cfd6df"}
            stroke="rgba(0,0,0,.5)"
            strokeWidth="0.8"
          />
          <polygon
            points={`${CENTER - 8},${CENTER - 4.5} ${CENTER},${CENTER} ${CENTER},${CENTER + 9} ${CENTER - 8},${CENTER + 4.5}`}
            fill={state.projection === "orthographic" ? "#c79a2e" : "#8d97a5"}
            stroke="rgba(0,0,0,.5)"
            strokeWidth="0.8"
          />
          <polygon
            points={`${CENTER + 8},${CENTER - 4.5} ${CENTER},${CENTER} ${CENTER},${CENTER + 9} ${CENTER + 8},${CENTER + 4.5}`}
            fill={state.projection === "orthographic" ? "#e0af36" : "#aeb8c4"}
            stroke="rgba(0,0,0,.5)"
            strokeWidth="0.8"
          />
        </g>
      </svg>
      <div
        aria-hidden="true"
        className="pointer-events-none text-center text-[10px] font-semibold leading-4 text-white/90"
        style={{ textShadow: "0 1px 3px rgba(0,0,0,.8)" }}
      >
        {projectionLabel}
      </div>
      {state.axes.map((axis) => {
        const radius = axis.sign > 0 ? RADIUS_POS : RADIUS_NEG;
        const ex = CENTER + axis.x * radius;
        const ey = CENTER + axis.y * radius;
        const spec = SCENE_VIEW_SPECS[axis.view];
        return (
          <button
            key={axis.id}
            type="button"
            className="scene-compass-btn"
            style={{ left: ex - 13, top: ey - 13, width: 26, height: 26 }}
            aria-label={`Vue alignée ${spec.labelFr}`}
            aria-pressed={state.alignedView === axis.view}
            title={`Vue ${spec.labelFr} — glisser la boussole pour orbiter`}
            onPointerEnter={() => setHover(axis.id)}
            onPointerLeave={() => setHover((h) => (h === axis.id ? null : h))}
            onFocus={() => setHover(axis.id)}
            onBlur={() => setHover((h) => (h === axis.id ? null : h))}
            onClick={() => {
              if (clickGuard()) return;
              editorRef.current?.alignSceneView(axis.view);
            }}
          />
        );
      })}
      <button
        type="button"
        className="scene-compass-btn"
        style={{ left: CENTER - 14, top: CENTER - 14, width: 28, height: 28 }}
        aria-label={`Basculer en projection ${otherLabel.toLowerCase()} (actuel : ${projectionLabel.toLowerCase()})`}
        title={`Projection ${projectionLabel} — cliquer pour passer en ${otherLabel.toLowerCase()}, glisser pour orbiter`}
        onPointerEnter={() => setHover("center")}
        onPointerLeave={() => setHover((h) => (h === "center" ? null : h))}
        onFocus={() => setHover("center")}
        onBlur={() => setHover((h) => (h === "center" ? null : h))}
        onClick={() => {
          if (clickGuard()) return;
          editorRef.current?.toggleProjection();
        }}
      />
    </div>
  );
}
