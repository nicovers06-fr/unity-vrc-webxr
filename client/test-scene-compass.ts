// Test boussole d'orientation Unity (haut à droite de la vue Scene) :
//
//   bun client/test-scene-compass.ts
//
// Modèle pur (sceneCompassModel.ts) : projection des axes X rouge/Y vert/
// Z bleu dans le repère écran caméra, vues alignées face/dos/droite/
// gauche/dessus/dessous, cadrage orthographique = perspective au point
// focal. Câblage vérifié dans les sources : overlay monté desktop/
// tablette en édition uniquement (jamais téléphone spectateur, Play
// ou onglet Game), caméra ortho réelle dans Editor3D (Play/VR toujours
// perspective), parité WebMCP par extension de set_editor_view
// (compteur 71 inchangé) + sceneCamera dans get_editor_state.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COMPASS_AXES, SCENE_AXIS_VIEWS, SCENE_VIEW_SPECS, alignedSceneView,
  orthoHalfHeight, projectCompassAxes, sceneProjectionLabelFr,
  toggleSceneProjection, type Vec3Tuple,
} from "./src/sceneCompassModel";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const dot = (a: Vec3Tuple, b: Vec3Tuple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---- Catalogue d'axes façon Unity ----
check("6 extrémités d'axes", COMPASS_AXES.length === 6);
check("X rouge / Y vert / Z bleu",
  COMPASS_AXES.find((a) => a.id === "+x")?.color === "#e5484d"
  && COMPASS_AXES.find((a) => a.id === "+y")?.color === "#46a758"
  && COMPASS_AXES.find((a) => a.id === "+z")?.color === "#3e7bfa");
check("chaque extrémité mène à une vue alignée distincte",
  new Set(COMPASS_AXES.map((a) => a.view)).size === 6
  && COMPASS_AXES.every((a) => SCENE_AXIS_VIEWS.includes(a.view)));

// ---- Vues alignées : offset unitaire, haut d'écran perpendiculaire ----
for (const view of SCENE_AXIS_VIEWS) {
  const spec = SCENE_VIEW_SPECS[view];
  check(`vue ${view} : offset unitaire + haut perpendiculaire`,
    near(Math.hypot(...spec.offset), 1) && near(Math.hypot(...spec.up), 1)
    && near(dot(spec.offset, spec.up), 0));
}
// Offsets en monde Three.js : face = caméra côté -Z Unity = +Z
// Three.js (ADR-0041), dos = côté +Z Unity = -Z Three.js.
check("face = caméra -Z Unity (+Z Three), dos = +Z Unity (-Z Three), dessus = +Y",
  SCENE_VIEW_SPECS.front.offset[2] === 1
  && SCENE_VIEW_SPECS.back.offset[2] === -1
  && SCENE_VIEW_SPECS.top.offset[1] === 1
  && SCENE_VIEW_SPECS.bottom.offset[1] === -1
  && SCENE_VIEW_SPECS.top.up[2] === -1
  && SCENE_VIEW_SPECS.bottom.up[2] === 1);
check("axe +Z Unity dessiné vers -Z Three.js (anti-miroir)",
  COMPASS_AXES.find((a) => a.id === "+z")?.direction[2] === -1
  && COMPASS_AXES.find((a) => a.id === "-z")?.direction[2] === 1);

// ---- Détection de vue alignée ----
check("offset +Y détecté dessus", alignedSceneView([0, 12, 0]) === "top");
check("offset +Z Three détecté face (-Z Unity)", alignedSceneView([0, 0, 3]) === "front");
check("offset diagonal = aucune vue alignée", alignedSceneView([6, 5, 8]) === null);
check("offset nul = aucune vue", alignedSceneView([0, 0, 0]) === null);
check("tolérance 2° : quasi-dessus accepté, 10° refusé",
  alignedSceneView([0, Math.cos(0.02), Math.sin(0.02)]) === "top"
  && alignedSceneView([0, Math.cos(0.18), Math.sin(0.18)]) === null);

// ---- Projection écran ----
// Vue de face Unity (caméra côté -Z Unity = +Z Three.js, regard vers
// l'avant Unity) : droite écran = +X, haut = +Y, arrière (vers
// spectateur) = +Z Three.js = -Z Unity.
const front = projectCompassAxes([1, 0, 0], [0, 1, 0], [0, 0, 1]);
const byId = (axes: typeof front, id: string) => axes.find((a) => a.id === id);
check("face : +X vers la droite écran (comme Unity, pas en miroir)", near(byId(front, "+x")?.x ?? 0, 1));
check("face : +Y vers le haut écran (y SVG négatif)", near(byId(front, "+y")?.y ?? 0, -1));
check("face : -Z vers le spectateur (profondeur +1), +Z derrière",
  near(byId(front, "-z")?.depth ?? 0, 1) && near(byId(front, "+z")?.depth ?? 0, -1));
check("tri de rendu : plus lointain d'abord",
  front.every((a, i) => i === 0 || (front[i - 1]?.depth ?? 0) <= a.depth));

// Vue de dessus alignée (caméra +Y, haut d'écran +Z Unity = -Z
// Three.js) : droite écran = +X, haut écran = +Z Unity, +Y vers le
// spectateur (centre de la boussole) — nord en haut, est à droite.
const top = projectCompassAxes([1, 0, 0], [0, 0, -1], [0, 1, 0]);
check("dessus : +Y au centre vers le spectateur",
  near(byId(top, "+y")?.x ?? 9, 0) && near(byId(top, "+y")?.y ?? 9, 0)
  && near(byId(top, "+y")?.depth ?? 0, 1));
check("dessus : +Z Unity en haut écran, +X à droite",
  near(byId(top, "+z")?.y ?? 0, -1) && near(byId(top, "+x")?.x ?? 0, 1));

// Caméra par défaut Three.js (6,5,8) vers l'origine = caméra Unity
// (6,5,-8), derrière le spawn, regard vers l'avant Unity : Y en haut,
// +X en bas à droite, +Z Unity derrière en haut à droite atténué,
// -Z Unity en bas à gauche proche — la boussole reflète l'orientation
// réelle, comme celle d'Unity.
const offset: Vec3Tuple = [6, 4.4, 8];
const len = Math.hypot(...offset);
const backward: Vec3Tuple = [offset[0] / len, offset[1] / len, offset[2] / len];
const rightRaw: Vec3Tuple = [backward[2], 0, -backward[0]];
const rightLen = Math.hypot(...rightRaw);
const right: Vec3Tuple = [rightRaw[0] / rightLen, 0, rightRaw[2] / rightLen];
const up: Vec3Tuple = [
  backward[1] * right[2] - backward[2] * right[1],
  backward[2] * right[0] - backward[0] * right[2],
  backward[0] * right[1] - backward[1] * right[0],
];
const def = projectCompassAxes(right, up, backward);
check("vue par défaut : +Y en haut, +X bas-droite, -Z Unity bas-gauche, +Z Unity derrière",
  (byId(def, "+y")?.y ?? 0) < -0.5
  && (byId(def, "+x")?.y ?? 0) > 0 && (byId(def, "+x")?.x ?? 0) > 0
  && (byId(def, "-z")?.y ?? 0) > 0 && (byId(def, "-z")?.x ?? 0) < 0
  && (byId(def, "+z")?.depth ?? 0) < 0,
  JSON.stringify(def.map((a) => [a.id, +a.x.toFixed(2), +a.y.toFixed(2)])));

// ---- Orthographique : même cadrage que la perspective au focal ----
check("ortho demi-hauteur = dist * tan(fov/2)",
  near(orthoHalfHeight(10, 60), 10 * Math.tan(Math.PI / 6), 1e-12));
check("ortho distance bornée (zoom extrême)",
  near(orthoHalfHeight(0, 60), 0.5 * Math.tan(Math.PI / 6), 1e-12));
check("bascule projection aller-retour",
  toggleSceneProjection("perspective") === "orthographic"
  && toggleSceneProjection("orthographic") === "perspective"
  && sceneProjectionLabelFr("orthographic") === "Orthographique");

// ---- Câblage sources ----
const read = (rel: string) => readFileSync(join(import.meta.dir, rel), "utf8");
const app = read("src/App.tsx");
const editor = read("src/Editor3D.ts");
const compass = read("src/SceneCompass.tsx");

check("boussole montée Scene + édition + non-téléphone uniquement",
  app.includes('tab === "scene" && playState === "edit" && !isPhone')
  && app.includes("<SceneCompass editorRef={editorRef} />"));
check("overlay : boutons accessibles axe + centre, glisser orbite",
  compass.includes("Vue alignée ${spec.labelFr}")
  && compass.includes("Basculer en projection")
  && compass.includes("orbitByPixels")
  && compass.includes("alignSceneView(axis.view)")
  && compass.includes("toggleProjection()"));
check("Editor3D : vraie caméra orthographique, gizmo suit la caméra active",
  editor.includes("new THREE.OrthographicCamera")
  && editor.includes("this.gizmo.camera = desired")
  && editor.includes("syncOrthoFrustum"));
check("Play/VR toujours perspective, ortho restauré au retour édition",
  editor.includes("this.playMode || this.vrSessionActive || this.projection === \"perspective\""));
check("vues alignées refusées en Play/VR côté moteur",
  editor.includes("if (this.playMode || this.vrSessionActive) return false;"));
check("clic axe/centre : capture pointeur seulement après seuil de drag (sinon click avalé)",
  (() => {
    const compass = read("src/SceneCompass.tsx");
    const down = compass.slice(compass.indexOf("const onPointerDown"), compass.indexOf("const onPointerMove"));
    const move = compass.slice(compass.indexOf("const onPointerMove"), compass.indexOf("const endDrag"));
    return !down.includes("currentTarget.setPointerCapture") && move.includes("currentTarget.setPointerCapture");
  })());
check("lookAtTarget appelle camera.lookAt (pas de récursion sur lui-même)",
  /private lookAtTarget\(\) \{[^}]*this\.camera\.lookAt\(this\.camTarget\);/.test(editor)
  && !/private lookAtTarget\(\) \{[^}]*this\.lookAtTarget\(\);/.test(editor));
check("orbite quaternion continue aux pôles (plus de sphérique clampé)",
  editor.includes("setFromAxisAngle") && !editor.includes("THREE.Spherical"));
check("WebMCP : set_editor_view étendu sceneView/projection (71 inchangé)",
  app.includes('sceneView: { type: "string", enum: [...SCENE_AXIS_VIEWS]')
  && app.includes('projection: { type: "string", enum: ["perspective", "orthographic"]')
  && app.includes("webmcpTools: 71"));
check("WebMCP : sceneCamera exposé dans get_editor_state",
  app.includes("sceneCamera: {") && app.includes("compassVisible"));

if (failed) process.exit(1);
console.log("Tous les tests boussole Scene passent.");
