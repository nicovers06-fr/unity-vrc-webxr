// Boussole d'orientation de la vue Scene (le gizmo en haut à droite de
// l'éditeur Unity) : modèle pur, sans Three.js ni DOM, partagé par
// Editor3D (caméra perspective/orthographique, vues alignées, orbite),
// le composant d'overlay SceneCompass.tsx (rendu SVG + gestes) et
// l'outil WebMCP set_editor_view (parité UI, compteur inchangé).
//
// Repère : les axes sont ceux d'Unity (gaucher, +Z avant), exprimés
// dans le monde Three.js (droitier) où l'aperçu les dessine après
// conversion anti-miroir (ADR-0041 : Z nié, unityTransform.ts).
// L'axe +Z Unity pointe donc vers -Z Three.js, +X et +Y sont
// inchangés. Les vues alignées portent les noms Unity : face = caméra
// du côté -Z Unity (offset Three.js +Z, regard vers l'avant Unity),
// dos = caméra du côté +Z Unity (offset -Z), droite = +X, gauche =
// -X, dessus = +Y, dessous = -Y. Cliquer un cône d'axe (+X rouge,
// +Y vert, +Z bleu, comme Unity) place la caméra du côté de cet axe
// Unity, en gardant le point focal et la distance ; les extrémités
// négatives (petits cercles) donnent les vues opposées. Le centre
// bascule perspective/orthographique, comme le cube central d'Unity,
// et glisser la boussole orbite la caméra.

export type Vec3Tuple = [number, number, number];

export type SceneProjection = "perspective" | "orthographic";

export type SceneAxisView = "front" | "back" | "right" | "left" | "top" | "bottom";

export const SCENE_AXIS_VIEWS: readonly SceneAxisView[] = [
  "front", "back", "right", "left", "top", "bottom",
];

export interface SceneViewSpec {
  view: SceneAxisView;
  /** Direction caméra - point focal (unitaire, monde Three.js) pour la vue alignée. */
  offset: Vec3Tuple;
  /** Haut d'écran de la vue alignée (unitaire, perpendiculaire à offset). */
  up: Vec3Tuple;
  /** Libellé français court (aide, aria, documentation). */
  labelFr: string;
}

// Haut d'écran des vues dessus/dessous : continuité avec l'orbite
// depuis la vue de face (caméra côté -Z Unity, haut +Y) en passant par
// le dessus — le haut d'écran devient +Z Unity en vue de dessus (nord
// en haut, +X à droite, comme la vue Top d'Unity), -Z Unity en vue de
// dessous. En coordonnées Three.js : haut = -Z (dessus) / +Z (dessous).
export const SCENE_VIEW_SPECS: Record<SceneAxisView, SceneViewSpec> = {
  front: { view: "front", offset: [0, 0, 1], up: [0, 1, 0], labelFr: "Face (-Z)" },
  back: { view: "back", offset: [0, 0, -1], up: [0, 1, 0], labelFr: "Dos (+Z)" },
  right: { view: "right", offset: [1, 0, 0], up: [0, 1, 0], labelFr: "Droite (+X)" },
  left: { view: "left", offset: [-1, 0, 0], up: [0, 1, 0], labelFr: "Gauche (-X)" },
  top: { view: "top", offset: [0, 1, 0], up: [0, 0, -1], labelFr: "Dessus (+Y)" },
  bottom: { view: "bottom", offset: [0, -1, 0], up: [0, 0, 1], labelFr: "Dessous (-Y)" },
};

export type CompassAxisId = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";

export interface CompassAxis {
  id: CompassAxisId;
  axis: "x" | "y" | "z";
  sign: 1 | -1;
  /** Direction de l'axe Unity dans le monde Three.js (unitaire ; +Z Unity = -Z Three.js). */
  direction: Vec3Tuple;
  /** Lettre affichée sur le cône (extrémités positives uniquement). */
  letter: "X" | "Y" | "Z";
  /** Couleur Unity de l'axe. */
  color: string;
  /** Vue alignée obtenue en cliquant cette extrémité. */
  view: SceneAxisView;
}

// Couleurs des axes Unity : X rouge, Y vert, Z bleu.
export const COMPASS_AXES: readonly CompassAxis[] = [
  { id: "+x", axis: "x", sign: 1, direction: [1, 0, 0], letter: "X", color: "#e5484d", view: "right" },
  { id: "-x", axis: "x", sign: -1, direction: [-1, 0, 0], letter: "X", color: "#e5484d", view: "left" },
  { id: "+y", axis: "y", sign: 1, direction: [0, 1, 0], letter: "Y", color: "#46a758", view: "top" },
  { id: "-y", axis: "y", sign: -1, direction: [0, -1, 0], letter: "Y", color: "#46a758", view: "bottom" },
  { id: "+z", axis: "z", sign: 1, direction: [0, 0, -1], letter: "Z", color: "#3e7bfa", view: "back" },
  { id: "-z", axis: "z", sign: -1, direction: [0, 0, 1], letter: "Z", color: "#3e7bfa", view: "front" },
];

export interface ProjectedCompassAxis extends CompassAxis {
  /** Coordonnées écran normalisées dans [-1, 1], y vers le bas (SVG). */
  x: number;
  y: number;
  /** Profondeur : > 0 = l'extrémité pointe vers le spectateur. */
  depth: number;
}

const dot = (a: Vec3Tuple, b: Vec3Tuple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Projette les 6 extrémités d'axes dans le repère écran de la caméra.
 * `right`, `up`, `backward` sont les axes caméra en coordonnées monde Three.js
 * (backward = direction du point focal vers la caméra, soit l'axe +Z
 * local de la caméra Three.js). Le résultat est trié du plus lointain
 * au plus proche pour le rendu (les axes de derrière d'abord, atténués).
 */
export function projectCompassAxes(
  right: Vec3Tuple,
  up: Vec3Tuple,
  backward: Vec3Tuple,
): ProjectedCompassAxis[] {
  return COMPASS_AXES
    .map((axis) => ({
      ...axis,
      x: dot(axis.direction, right),
      y: -dot(axis.direction, up),
      depth: dot(axis.direction, backward),
    }))
    .sort((a, b) => a.depth - b.depth);
}

/**
 * Vue alignée correspondant à une direction caméra - point focal
 * (monde Three.js), ou
 * null si la caméra n'est pas (à la tolérance près) sur un axe. Sert à
 * surligner l'axe actif dans la boussole et à exposer l'état WebMCP.
 */
export function alignedSceneView(offsetDirection: Vec3Tuple, toleranceDeg = 2): SceneAxisView | null {
  const length = Math.hypot(offsetDirection[0], offsetDirection[1], offsetDirection[2]);
  if (length < 1e-9) return null;
  const dir: Vec3Tuple = [
    offsetDirection[0] / length,
    offsetDirection[1] / length,
    offsetDirection[2] / length,
  ];
  const cosTol = Math.cos((toleranceDeg * Math.PI) / 180);
  for (const view of SCENE_AXIS_VIEWS) {
    if (dot(dir, SCENE_VIEW_SPECS[view].offset) >= cosTol) return view;
  }
  return null;
}

/**
 * Demi-hauteur du frustum orthographique qui cadre, au plan du point
 * focal, exactement comme la caméra perspective de fov donné à la même
 * distance : basculer perspective/orthographique ne change donc pas le
 * cadrage au centre, et zoomer (dolly) zoome pareil dans les deux modes.
 */
export function orthoHalfHeight(distance: number, fovDeg: number): number {
  const dist = Math.max(distance, 0.5);
  return dist * Math.tan(((fovDeg / 2) * Math.PI) / 180);
}

export function toggleSceneProjection(projection: SceneProjection): SceneProjection {
  return projection === "perspective" ? "orthographic" : "perspective";
}

export function sceneProjectionLabelFr(projection: SceneProjection): string {
  return projection === "perspective" ? "Perspective" : "Orthographique";
}
