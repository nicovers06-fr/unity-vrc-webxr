// Vue Scene 3D façon Unity : grille, gizmo TransformControls, sélection au clic,
// caméra créateur aux gestes Unity (Alt+glisser gauche = orbite, molette ou
// Alt+glisser droit = zoom, clic milieu = pan, clic droit + WASD/QE = vol),
// avatars boules à 2 yeux avec nametag, WebXR immersive-vr avec les deux
// manettes Quest : rayons de pointage, sélection à la gâchette, saisie au grip,
// déplacement au stick gauche, snap turn + hauteur au stick droit.
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  isLightKind, isMeshKind, layoutRectTransforms, normalizeVrc,
  objectMaterialSlots,
  type GameObjectData, type SceneData, type Vec3,
} from "./model";
import {
  alignedBlockY, alignedLineX, layoutPanelText, panelTextPxPerUnit,
  tmpFontSizeInRectUnits, type PanelTextSpec,
} from "./textLayout";
import {
  normalizeMaterial, shaderSpec, type MaterialSlotSettings,
} from "./shaders";
import { DEFAULT_GROUND_TEXTURE_ID, renderDefaultGroundPixels } from "./groundTexture";
import {
  cachedImportedMesh, cachedImportedTexture, ensureImportedMesh,
  ensureImportedTexture, importedAssetRevision, onImportedAssetsLoaded,
} from "./importedAssetStore";
import { ViewportResizeGate } from "./viewportResize";
import {
  placeholderLabelTransform, placeholderMinCompensation,
  rectObjectHasBackground, worldScaleOf, type ScaleTuple,
} from "./previewScale";
import {
  alignedSceneView, orthoHalfHeight, projectCompassAxes, SCENE_VIEW_SPECS,
  toggleSceneProjection,
  type ProjectedCompassAxis, type SceneAxisView, type SceneProjection, type Vec3Tuple,
} from "./sceneCompassModel";
import type { InteractableInfo } from "./playSim";
import {
  threeDirToUnity, threeEulerDegToUnity, threePosToUnity,
  threeYawRadToUnity, unityEulerDegToThree,
  unityGeometryToThree, unityPosToThree, unityYawRadToThree,
} from "./unityTransform";

// Repères (ADR-0041) : le modèle de scène, l'export, WebMCP et les
// callbacks vers App.tsx sont en coordonnées Unity (gaucher, +Z
// avant). Ce module rend en Three.js (droitier, -Z avant) : TOUT ce
// qui entre ici (sync, spawn, présence des autres) est converti par
// unityTransform.ts (Z nié, euler (-x,-y,z)), et tout ce qui en sort
// (gizmo, saisie VR, présence locale, création VR, position joueur
// pour les scripts) est reconverti en Unity. Dessiner les coordonnées
// Unity telles quelles montrait la map en miroir. Caméra, rig VR,
// playerPos/playerYaw et avatars internes vivent en Three.js.

export type { SceneAxisView, SceneProjection } from "./sceneCompassModel";

/** État de la boussole d'orientation (overlay SceneCompass + WebMCP). */
export interface SceneCompassState {
  projection: SceneProjection;
  /** Vue alignée courante (face/dos/droite/gauche/dessus/dessous) ou null. */
  alignedView: SceneAxisView | null;
  /** Extrémités d'axes projetées écran, de la plus lointaine à la plus proche. */
  axes: ProjectedCompassAxis[];
}

export type ToolMode = "hand" | "translate" | "rotate" | "scale";
// label : étiquette locale générique (aucun pseudo reçu des autres).
// pos/yaw en coordonnées Unity (cap depuis +Z vers +X), convertis au
// rendu des avatars — le réseau ne transporte jamais de Three.js.
export interface Presence { id: string; label: string; color: string; pos: Vec3; yaw: number; mic: boolean }

export type EnterVRResult = "started" | "blocked" | "unsupported" | "refused";

// Aide unique, affichée dans le casque au démarrage de la session VR, dans la
// Console et dans la fenêtre d'aide bureau : les trois surfaces disent la même
// chose. Mapping gamepad Quest vérifié (xr-standard) : gâchette = bouton 0,
// grip = 1, clic stick = 3, A/X = 4, B/Y = 5, stick = axes 2/3.
export const VR_CONTROL_LINES: [string, string][] = [
  ["Gâchette", "Sélectionner l'objet pointé (en Play : interagir avec l'objet visé)"],
  ["Grip maintenu", "Saisir l'objet pointé et le déplacer avec la main"],
  ["Stick gauche", "Se déplacer dans la map (selon le regard)"],
  ["Stick droit ← →", "Rotation crantée de 30° (snap turn)"],
  ["Stick droit ↑ ↓", "Monter / descendre"],
  ["A / X", "Dupliquer la sélection, ou créer un cube devant soi"],
  ["B / Y", "Supprimer la sélection"],
  ["Clic stick gauche", "Undo"],
  ["Clic stick droit", "Afficher / masquer cette aide"],
];

// WebXR exige la permission « xr-spatial-tracking » : quand l'éditeur est
// affiché dans une fenêtre intégrée (iframe) sans cette permission, le
// navigateur refuse isSessionSupported avec « Access to the feature "xr" is
// disallowed by permissions policy ». Cette détection sert à guider
// l'utilisateur ; l'erreur brute du navigateur reste affichée dans la
// Console, après le message clair en français (demande explicite).
export function xrBlockedByPermissionsPolicy(): boolean {
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature(feature: string): boolean };
      featurePolicy?: { allowsFeature(feature: string): boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === "function") {
      return !policy.allowsFeature("xr-spatial-tracking");
    }
  } catch { /* politique illisible : on laisse enterVR() trancher */ }
  return false;
}

function isPermissionsPolicyRefusal(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  return name === "SecurityError"
    || /permissions policy|disallowed|xr-spatial-tracking|feature "xr"/i.test(message);
}


// Texture procédurale du sol par défaut (damier Udon/TypeScript,
// groundTexture.ts) : mêmes pixels que le PNG exporté vers Unity.
// Clonée par matériau pour porter son tiling (repeat) sans partager
// l'état entre objets.
let groundTextureBase: THREE.DataTexture | null = null;
function groundTexture(tilingX: number, tilingY: number): THREE.DataTexture {
  if (!groundTextureBase) {
    const size = 512;
    groundTextureBase = new THREE.DataTexture(
      renderDefaultGroundPixels(size), size, size, THREE.RGBAFormat,
    );
    groundTextureBase.colorSpace = THREE.SRGBColorSpace;
    groundTextureBase.wrapS = THREE.RepeatWrapping;
    groundTextureBase.wrapT = THREE.RepeatWrapping;
    groundTextureBase.anisotropy = 8;
    groundTextureBase.needsUpdate = true;
  }
  const tex = groundTextureBase.clone();
  // Sol (plane/floor/ceiling tourné à plat, rotation.x = -90°) :
  // DataTexture sans flipY (rangée 0 = haut du raster, v=0) là où
  // Unity lit le PNG exporté v=1 en haut : l'aperçu doit retourner V
  // (repeat.y négatif) pour que les logos Udon/TS se lisent à
  // l'endroit depuis le spawn, comme dans Unity — vérifié en
  // capture (sans : miroir horizontal « nobu » ; U seul nié :
  // tourné de 180°). Aperçu seul, PNG exporté inchangé, parité du
  // damier préservée. updateObjectVisual réapplique le signe.
  tex.userData.groundChecker = true;
  tex.repeat.set(tilingX, -tilingY);
  tex.needsUpdate = true;
  return tex;
}

interface Callbacks {
  onSelect: (id: string | null) => void;
  onTransform: (id: string, pos: Vec3, rot: Vec3, scale: Vec3, commit: boolean) => void;
  // Saisie VR annulée sans changement (objet supprimé à distance, aucun
  // mouvement) : l'app doit oublier le snapshot pré-saisie, sinon le prochain
  // drag hériterait d'un undo périmé.
  onTransformCancel: () => void;
  // Boutons VR A/X, B/Y et clic stick gauche : l'app applique ses actions
  // d'édition habituelles (undo et diffusion multi inclus).
  onVrPrimary: (selectedId: string | null, createPos: Vec3) => void;
  onVrDelete: (selectedId: string | null) => void;
  onVrUndo: () => void;
  onLog: (msg: string, type: "log" | "warning" | "error") => void;
  // Simulation Play : objet interactif visé (libellé à afficher) et
  // déclenchement (clic bureau / gâchette VR). Méthode et fonction
  // appelées sont réglées par objet (InteractionSettings), jamais ici.
  onInteractHover: (info: InteractableInfo | null) => void;
  onInteract: (objectId: string, via: string) => void;
}

type VrHand = "left" | "right" | "none";

interface VrPanel {
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
}

interface VrControllerState {
  index: number;
  target: THREE.Group; // target ray space (pointage)
  grip: THREE.Group; // grip space (modèle en main + saisie)
  model: THREE.Group;
  ray: THREE.Mesh;
  rayMaterial: THREE.MeshBasicMaterial;
  hitMarker: THREE.Mesh;
  accentMaterials: THREE.MeshStandardMaterial[];
  gripPad: THREE.Mesh;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  source: XRInputSource | null;
  handedness: VrHand;
  hoverId: string | null;
  buttons: boolean[];
  snapArmed: boolean;
}

interface VrGrab {
  controllerIndex: number;
  id: string;
  group: THREE.Group;
  // Transform monde de l'objet relativement à la main, figée à la saisie :
  // l'objet suit ensuite la main en 1:1 (position + orientation).
  relative: THREE.Matrix4;
  startPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  lastEmit: number;
}

function makeVrPanel(width: number, height: number, canvasW: number, canvasH: number): VrPanel {
  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, side: THREE.DoubleSide }),
  );
  mesh.renderOrder = 30;
  mesh.visible = false;
  return { mesh, canvas, ctx, texture };
}

function drawVrHelpPanel(panel: VrPanel) {
  const { ctx, canvas, texture } = panel;
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(16,19,24,0.88)";
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(45,212,238,0.75)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ff7a1a";
  ctx.font = "bold 46px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Contrôles VR — manettes Quest", 44, 58);
  let y = 128;
  for (const [key, action] of VR_CONTROL_LINES) {
    ctx.fillStyle = "#2dd4ee";
    ctx.font = "bold 35px system-ui, sans-serif";
    ctx.fillText(key, 44, y);
    ctx.fillStyle = "#e8eaed";
    ctx.font = "35px system-ui, sans-serif";
    ctx.fillText(action, 430, y, w - 474);
    y += 52;
  }
  ctx.fillStyle = "#9aa4b2";
  ctx.font = "30px system-ui, sans-serif";
  ctx.fillText("Gâchette sur ce panneau ou clic stick droit : masquer l'aide.", 44, h - 42);
  texture.needsUpdate = true;
}

function drawVrToast(panel: VrPanel, text: string) {
  const { ctx, canvas, texture } = panel;
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(16,19,24,0.85)";
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,122,26,0.8)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2, w - 56);
  texture.needsUpdate = true;
}

function drawControllerLabel(canvas: HTMLCanvasElement, texture: THREE.CanvasTexture, text: string, color: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "rgba(10,12,16,0.78)";
  ctx.beginPath();
  ctx.roundRect(18, 22, canvas.width - 36, canvas.height - 44, 30);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = "bold 52px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  texture.needsUpdate = true;
}

// Modèle de manette simple mais lisible : manche, tête, anneau de tracking,
// gâchette, grip latéral, stick et boutons A/B (ou X/Y), étiquette GAUCHE /
// DROITE. La couleur d'accent suit la main (cyan = gauche, orange = droite).
function buildControllerModel(): {
  model: THREE.Group;
  accentMaterials: THREE.MeshStandardMaterial[];
  gripPad: THREE.Mesh;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
} {
  const model = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: "#20242b", roughness: 0.45, metalness: 0.2 });
  const accent = new THREE.MeshStandardMaterial({ color: "#a78bfa", roughness: 0.35, metalness: 0.1, emissive: "#2a1a4d" });
  const accentMaterials = [accent];

  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.11, 6, 16), dark);
  handle.position.set(0, -0.055, 0.012);
  handle.rotation.x = -0.48;
  model.add(handle);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 18), dark);
  head.scale.set(1, 0.78, 1.25);
  head.position.set(0, 0.025, -0.025);
  model.add(head);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 10, 36), accent);
  ring.position.set(0, 0.058, -0.008);
  ring.rotation.x = 0.35;
  model.add(ring);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.07, 0.018), accent);
  trigger.position.set(0, -0.018, -0.062);
  trigger.rotation.x = -0.35;
  model.add(trigger);

  const gripPad = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.075, 0.04), accent);
  gripPad.position.set(0.033, -0.055, 0.01);
  gripPad.rotation.x = -0.48;
  model.add(gripPad);

  const stickBase = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.016, 20), dark);
  stickBase.position.set(0, 0.07, 0.008);
  const stickCap = new THREE.Mesh(new THREE.SphereGeometry(0.019, 20, 14), accent);
  stickCap.scale.y = 0.55;
  stickCap.position.set(0, 0.082, 0.008);
  model.add(stickBase, stickCap);

  for (const side of [-1, 1]) {
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 16), side < 0 ? dark : accent);
    button.position.set(side * 0.03, 0.064, 0.038);
    model.add(button);
  }

  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 384;
  labelCanvas.height = 128;
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture, depthTest: false, transparent: true }));
  label.scale.set(0.19, 0.063, 1);
  label.position.set(0, 0.165, 0.02);
  label.renderOrder = 25;
  model.add(label);
  drawControllerLabel(labelCanvas, labelTexture, "MANETTE", "#a78bfa");

  return { model, accentMaterials, gripPad, labelCanvas, labelTexture };
}

function applyDeadzone(value: number, deadzone = 0.18): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  return Math.sign(value) * Math.min(1, (abs - deadzone) / (1 - deadzone));
}

function geometryFor(kind: GameObjectData["kind"]): THREE.BufferGeometry {
  switch (kind) {
    case "sphere": case "audioZone": return new THREE.SphereGeometry(0.5, 32, 20);
    case "capsule": case "pickupProp": return new THREE.CapsuleGeometry(0.5, 1, 8, 20);
    case "cylinder":
      // Cylindre builtin Unity : rayon 0,5, hauteur 2 — à hauteur 1
      // les piliers/arches importés étaient écrasés de moitié.
      return new THREE.CylinderGeometry(0.5, 0.5, 2, 28);
    case "teleportPad": case "teleportDestination":
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
    case "plane": case "floor": case "ceiling": return new THREE.PlaneGeometry(10, 10);
    case "quad": case "mirror": case "video": case "textPanel":
    case "billboardSign": case "imageFrame": case "urlInputPanel":
    case "bigVideoScreen": case "uiCanvas": case "uiPanel": case "uiButton":
    case "uiToggle": case "uiSlider": case "uiInputField": case "uiText":
    case "uiImage": case "uiScrollView": case "uiDropdown":
      return new THREE.PlaneGeometry(1, 1);
    case "pedestal": return new THREE.CylinderGeometry(0.5, 0.6, 1, 28);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

// Prêts à poser composites : reconnaissables dans la vue Scene (l'export
// .unity reste une primitive simple aux dimensions de l'objet).
// Chaque pièce est un mesh "mesh-part" avec un facteur d'ombrage relatif
// à la couleur de l'objet (userData.shade), recalculé à chaque sync.
const COMPOSITE_PARTS: Partial<Record<GameObjectData["kind"], {
  size: [number, number, number]; at: [number, number, number]; shade: number;
}[]>> = {
  stairs: [0, 1, 2, 3, 4].map((i) => ({
    size: [1, 0.2 + i * 0.2, 0.2] as [number, number, number],
    at: [0, -0.4 + i * 0.1, -0.4 + i * 0.2] as [number, number, number],
    shade: 0.85 + i * 0.06,
  })),
  sofa: [
    { size: [1, 0.45, 1], at: [0, -0.28, 0], shade: 1 },
    { size: [1, 0.75, 0.22], at: [0, 0.05, 0.39], shade: 0.85 },
    { size: [0.16, 0.55, 1], at: [-0.42, -0.1, 0], shade: 0.9 },
    { size: [0.16, 0.55, 1], at: [0.42, -0.1, 0], shade: 0.9 },
  ],
  bed: [
    { size: [1, 0.55, 1], at: [0, -0.22, 0], shade: 1 },
    { size: [1, 0.9, 0.12], at: [0, 0.05, 0.44], shade: 0.75 },
    { size: [0.7, 0.22, 0.3], at: [0, 0.12, 0.28], shade: 1.35 },
  ],
  table: [
    { size: [1, 0.12, 1], at: [0, 0.44, 0], shade: 1.1 },
    { size: [0.09, 0.88, 0.09], at: [-0.42, -0.06, -0.42], shade: 0.8 },
    { size: [0.09, 0.88, 0.09], at: [0.42, -0.06, -0.42], shade: 0.8 },
    { size: [0.09, 0.88, 0.09], at: [-0.42, -0.06, 0.42], shade: 0.8 },
    { size: [0.09, 0.88, 0.09], at: [0.42, -0.06, 0.42], shade: 0.8 },
  ],
  door: [
    { size: [1, 1, 1], at: [0, 0, 0], shade: 1 },
    { size: [0.1, 0.06, 0.5], at: [0.38, 0, -0.4], shade: 1.8 },
  ],
  barrier: [
    { size: [1, 0.3, 1], at: [0, 0.25, 0], shade: 1 },
    { size: [0.06, 1, 1.6], at: [-0.45, 0, 0], shade: 0.55 },
    { size: [0.06, 1, 1.6], at: [0.45, 0, 0], shade: 0.55 },
  ],
  interactButton: [
    { size: [1, 1, 0.6], at: [0, 0, 0.2], shade: 0.45 },
    { size: [0.62, 0.62, 0.7], at: [0, 0, -0.25], shade: 1.15 },
  ],
};

// Libellé affiché sur les panneaux/éléments UI dans la vue Scene.
// Spec complète (ADR-0044) : alignement, taille de police du rect,
// auto-size TMP et débordement — l'ancien sprite centré à police fixe
// condensée décalait/tronquait les pancartes (« tfolio XR »).
function panelTextSpecOf(o: GameObjectData): PanelTextSpec | null {
  const v = normalizeVrc(o.vrc);
  const base: PanelTextSpec = {
    text: "", alignment: "Center", verticalAlignment: "Middle",
    fontSize: 0, autoSizing: true, fontSizeMin: 0, fontSizeMax: 0,
    overflowMode: "Overflow", color: "#ffffff", wrap: true,
  };
  if (v.textMeshPro.enabled && v.textMeshPro.text) {
    // Unités du rect (ADR-0053) : Canvas UGUI = fontSize tel quel,
    // TMP 3D hors Canvas = fontSize × 0,1 (facteur TMP non
    // orthographique) — sinon le libellé d'un bouton importé
    // (fontSize 0,32, rect 0,95×0,35, échelle compensée) débordait
    // 10× trop grand de son fond.
    const inRect = (size: number): number =>
      tmpFontSizeInRectUnits(size, v.textMeshPro.orthographic);
    return {
      ...base, text: v.textMeshPro.text,
      alignment: v.textMeshPro.alignment,
      verticalAlignment: v.textMeshPro.verticalAlignment,
      fontSize: inRect(v.textMeshPro.fontSize),
      autoSizing: v.textMeshPro.autoSizing,
      fontSizeMin: inRect(v.textMeshPro.fontSizeMin),
      fontSizeMax: inRect(v.textMeshPro.fontSizeMax),
      overflowMode: v.textMeshPro.overflowMode,
      color: v.textMeshPro.color,
    };
  }
  if (v.uiText.enabled && v.uiText.text) {
    return {
      ...base, text: v.uiText.text,
      alignment: v.uiText.alignment,
      verticalAlignment: v.uiText.verticalAlignment,
      fontSize: v.uiText.fontSize,
      autoSizing: false,
      overflowMode: v.uiText.overflowMode,
      color: v.uiText.color,
      wrap: v.uiText.overflowMode !== "Overflow",
    };
  }
  if (v.uiButton.enabled && v.uiButton.text) return { ...base, text: v.uiButton.text };
  if (v.uiToggle.enabled && v.uiToggle.label) {
    return { ...base, text: v.uiToggle.label, alignment: "Left" };
  }
  if (v.uiInputField.enabled) {
    const text = v.uiInputField.text || v.uiInputField.placeholder;
    return text ? { ...base, text, alignment: "Left" } : null;
  }
  if (v.uiDropdown.enabled) {
    const options = v.uiDropdown.options.split(",").map((x) => x.trim()).filter(Boolean);
    return { ...base, text: `${options[v.uiDropdown.value] ?? ""} ▾`, alignment: "Left" };
  }
  if (v.urlInputField) return { ...base, text: "https://…", alignment: "Left" };
  return null;
}

/** Dessine le texte disposé (textLayout) dans un canvas W×H px. */
function drawPanelText(
  canvas: HTMLCanvasElement,
  spec: PanelTextSpec,
  rectWidth: number,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const pxPerUnit = panelTextPxPerUnit(canvas.width, rectWidth);
  const specPx: PanelTextSpec = {
    ...spec,
    fontSize: spec.fontSize * pxPerUnit,
    fontSizeMin: spec.fontSizeMin * pxPerUnit,
    fontSizeMax: spec.fontSizeMax * pxPerUnit,
  };
  const measure = (line: string, fontSize: number): number => {
    ctx.font = `bold ${Math.max(1, fontSize)}px system-ui, sans-serif`;
    return ctx.measureText(line).width;
  };
  const laid = layoutPanelText(specPx, canvas.width, canvas.height, measure);
  ctx.fillStyle = spec.color;
  ctx.font = `bold ${Math.max(1, laid.fontSize)}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const blockY = alignedBlockY(
    spec.verticalAlignment, canvas.height, laid.lines.length * laid.lineHeight,
  );
  laid.lines.forEach((line, i) => {
    const x = alignedLineX(spec.alignment, canvas.width, measure(line, laid.fontSize));
    ctx.fillText(line, x, blockY + (i + 0.5) * laid.lineHeight);
  });
}

/**
 * Texte de pancarte RectTransform : un plan exactement à la taille du
 * rect (ancrage/pivot déjà dans la position de l'objet), texte disposé
 * dedans comme TMP — plus de sprite centré qui déborde du panneau.
 */
function textPlane(spec: PanelTextSpec, rectSize: [number, number]): THREE.Mesh {
  const width = Math.max(0.01, Math.abs(rectSize[0]));
  const height = Math.max(0.01, Math.abs(rectSize[1]));
  const canvas = document.createElement("canvas");
  const longSide = 1024;
  if (width >= height) {
    canvas.width = longSide;
    canvas.height = Math.max(64, Math.round(longSide * height / width));
  } else {
    canvas.height = longSide;
    canvas.width = Math.max(64, Math.round(longSide * width / height));
  }
  drawPanelText(canvas, spec, width);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    // Face avant seulement, comme TMP/Canvas dans Unity (Cull Back) :
    // en DoubleSide, le texte se lisait en miroir par l'arrière et
    // les UIs semblaient flotter au mauvais endroit (ADR-0050).
    new THREE.MeshBasicMaterial({
      map: tex, transparent: true, side: THREE.FrontSide, depthWrite: false,
    }),
  );
  mesh.name = "panel-text";
  mesh.position.z = 0.06;
  mesh.renderOrder = 5;
  return mesh;
}

/** Texte sans RectTransform (panneau prêt à poser) : sprite ajusté. */
function textSprite(spec: PanelTextSpec, width = 0.92, height = 0.23): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 256;
  drawPanelText(canvas, {
    ...spec,
    fontSize: spec.fontSize > 0 && spec.fontSize <= 4
      ? spec.fontSize * 64 : 92,
    autoSizing: true, fontSizeMin: 24, fontSizeMax: 110,
  }, 1024);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.name = "panel-text";
  sprite.scale.set(width, height, 1);
  // Devant le panneau, côté spectateur : -Z Unity = +Z Three.js.
  sprite.position.z = 0.06;
  sprite.renderOrder = 5;
  return sprite;
}

function nametagSprite(label: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = "bold 52px system-ui, sans-serif";
    const w = Math.min(500, ctx.measureText(label).width + 48);
    ctx.fillStyle = "rgba(10,12,16,0.72)";
    const x = (512 - w) / 2;
    ctx.beginPath();
    ctx.roundRect(x, 26, w, 76, 18);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + 30, 64, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, 256 + 14, 66, w - 70);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(1.5, 0.375, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * Étiquette du nom d'un placeholder (modèle/matériau/texture non
 * résolu) : orange nommé dans la vue, pas une boîte blanche anonyme
 * (ADR-0044). Taille bornée en unités MONDE (≤ 3 m, ADR-0047) :
 * l'échelle locale du sprite est contre-échelonnée par
 * updateObjectVisual avec l'échelle monde de l'objet — sans cela un
 * nœud glTF à échelle 67,5 portait un texte de 162 m (capture v46
 * « textes en blanc »). Ici, pose initiale à échelle monde 1.
 */
function placeholderLabel(
  name: string, size: Vec3, boundsCenterLocalY = 0,
): THREE.Sprite {
  const label = nametagSprite(name, "#ff7a1a");
  const t = placeholderLabelTransform(size, boundsCenterLocalY, [1, 1, 1]);
  label.scale.set(t.scale[0], t.scale[1], 1);
  label.position.y = t.yLocal;
  label.userData.placeholderBoundsSize = size;
  label.userData.placeholderBoundsCenterY = boundsCenterLocalY;
  label.name = "placeholder-label";
  label.renderOrder = 16;
  return label;
}

function makeAvatar(p: Presence): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 32, 24),
    new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.45, metalness: 0.05 }),
  );
  body.castShadow = true;
  group.add(body);
  const eyeGeo = new THREE.SphereGeometry(0.075, 20, 16);
  const white = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.25 });
  const pupilGeo = new THREE.SphereGeometry(0.038, 16, 12);
  const black = new THREE.MeshStandardMaterial({ color: "#111318", roughness: 0.3 });
  // Yeux sur la face avant Three.js (-Z = avant Unity +Z converti).
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, white);
    eye.position.set(side * 0.12, 0.08, -0.27);
    const pupil = new THREE.Mesh(pupilGeo, black);
    pupil.position.set(side * 0.12, 0.08, -0.335);
    group.add(eye, pupil);
  }
  const tag = nametagSprite(p.label, p.color);
  tag.position.y = 0.62;
  tag.name = "nametag";
  group.add(tag);
  return group;
}

export class Editor3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  // Deux caméras Scene, même pose : perspective (défaut, et toujours en
  // Play/VR) et orthographique (boussole d'orientation, centre = bascule
  // comme Unity). `camera` est la caméra active du rendu/raycast/gizmo ;
  // la bascule copie la pose, le point focal et la distance ne bougent
  // pas, et le frustum ortho cadre comme la perspective au point focal
  // (orthoHalfHeight) : zoom/pan/orbite/selection/gizmo marchent pareil.
  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private projection: SceneProjection = "perspective";
  private viewportAspect = 1;
  private rig = new THREE.Group();
  private camTarget = new THREE.Vector3(0, 0.6, 0);
  // Haut d'écran courant, référence de roll pour lookAt : +Y en vue
  // normale, +Z/-Z en vue de dessus/dessous alignée (boussole). Sans
  // lui, lookAt au pôle (+Y) serait indéfini et l'orbite depuis la vue
  // de dessus sauterait. Resynchronisé après chaque lookAt.
  private camUpHint = new THREE.Vector3(0, 1, 0);
  private drag: { mode: "orbit" | "pan" | "dolly" | "look"; pointerId: number; lastX: number; lastY: number; moved: boolean; touchSelect: boolean } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private gizmo: TransformControls;
  private objects = new Map<string, THREE.Group>();
  private avatars = new Map<string, THREE.Group>();
  private root = new THREE.Group();
  private avatarRoot = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private keys = new Set<string>();
  private rightHeld = false;
  private disposed = false;
  private cb: Callbacks;
  private container: HTMLElement;
  tool: ToolMode = "translate";
  snap = 0;
  playMode = false;
  // Mode téléphone spectateur (phoneMode.ts) : en édition, aucune
  // sélection, aucun gizmo, aucune saisie — la caméra tactile (orbite,
  // pincement, pan) reste active pour regarder l'édition des autres.
  // En Play, l'interaction tactile reste possible.
  spectator = false;
  // Joystick tactile Play (mobile) : strafe/avance dans [-1, 1].
  private touchMove = { x: 0, z: 0 };
  // Position joueur en Three.js (spawn Unity (0,·,-2) converti).
  playerPos = new THREE.Vector3(0, 1.6, 2);
  playerYaw = 0;
  playerPitch = 0;
  private velY = 0;
  physicsStep: ((dt: number) => void) | null = null;
  paused = false;
  private lastTime = performance.now();
  private selectionBox: THREE.BoxHelper | null = null;
  private selectionBoxTarget: THREE.Group | null = null;
  // ---- État VR ----
  private vrControllers: VrControllerState[] = [];
  private vrGrab: VrGrab | null = null;
  private vrHelpPanel: VrPanel;
  private vrToastPanel: VrPanel;
  private vrSessionActive = false;
  private vrStartedAt = 0;
  private vrHelpUntil = 0;
  private vrHelpPinned = false;
  private vrToastUntil = 0;
  private vrNoControllerWarned = false;
  private vrReferenceFloor = true;
  private pendingVrSpawn: Vec3 | null = null;
  private desktopCameraState: {
    cameraPos: THREE.Vector3;
    cameraQuat: THREE.Quaternion;
    camTarget: THREE.Vector3;
    camUpHint: THREE.Vector3;
    rigPos: THREE.Vector3;
    rigQuat: THREE.Quaternion;
    fov: number;
  } | null = null;
  private lastScene: SceneData | null = null;
  private lastSelectedId: string | null = null;
  // Géométries/textures importées (ADR-0038) : caches Three.js par
  // assetId + révision d'asset (ADR-0048 : un réimport dans la même
  // session remplace la géométrie d'un assetId déterministe, ex.
  // miroir glTF corrigé ; clé assetId seul = ancienne géométrie
  // rendue sous les nouveaux transforms de nœuds, bancs/pancartes
  // décalés), re-sync quand IndexedDB livre un asset (placeholder
  // -> vraie géométrie).
  private importedGeometries = new Map<string, THREE.BufferGeometry>();
  private importedTextures = new Map<string, THREE.Texture>();
  // Clones de texture par clé de cache (ADR-0055) : un clone créé
  // avant la fin du décodage de l'image garde image=undefined pour
  // toujours (Texture.clone copie la référence du moment) — toutes
  // les images importées rendues au premier build restaient noires/
  // blanches. Au chargement, l'image est posée sur chaque clone.
  private importedTextureClones = new Map<string, Set<THREE.Texture>>();
  private unsubscribeImportedAssets: (() => void) | null = null;
  // Simulation Play : interactifs effectifs (fournis par App/playSim).
  private interactables = new Map<string, InteractableInfo>();
  private hoverInteractId: string | null = null;
  private vrHoverInteractId: string | null = null;
  private playPointer: { x: number; y: number } | null = null;
  private playClick: { x: number; y: number; at: number; pointerId: number } | null = null;
  private lastHoverCheck = 0;
  // Anti-clignotement : resize coalescé appliqué dans la boucle rAF
  // (voir viewportResize.ts) + compteur de frames (diagnostic/preuve).
  private resizeGate = new ViewportResizeGate();
  frameCount = 0;
  get resizeAppliedCount(): number { return this.resizeGate.appliedCount; }

  constructor(container: HTMLElement, cb: Callbacks) {
    this.container = container;
    this.cb = cb;
    // alpha:false + clearColor opaque : même si un buffer fraîchement
    // réalloué était présenté, il montrerait le fond de la scène, pas
    // un flash transparent/blanc. powerPreference : GPU discret si dispo.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(new THREE.Color("#54687e"), 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Aperçu façon Unity/VRChat (ADR-0056) : le Built-in RP
    // n'applique pas de tone mapping filmique par défaut ; ACES
    // désaturait et délavait les couleurs unies importées
    // (boutons verts, supports bois, chemin, cercles de la
    // vallée « toujours pas texturés »). Neutral (Khronos)
    // préserve la teinte, exposition légèrement relevée pour
    // compenser l'environnement réduit ci-dessous.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType("local-floor");
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.touchAction = "none";

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // RoomEnvironment à pleine intensité = IBL d'intérieur blanc
    // qui délave les albédos unis (spéculaire/env sur roughness
    // 0,5-0,85) ; Unity/VRChat éclaire la vallée au soleil +
    // ambiant trilight, sans IBL de pièce. Environnement réduit
    // à un appoint (ADR-0056) : les couleurs importées gardent
    // leur saturation (vert bouton, brun bois, sable, granite).
    this.scene.environmentIntensity = 0.35;
    this.scene.background = new THREE.Color("#54687e");
    // Brouillard lointain : les grosses maps importées (vallée, terrain)
    // ne doivent pas disparaître dans le fog à 45 m.
    this.scene.fog = new THREE.Fog("#54687e", 90, 600);

    this.perspCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 3000);
    // Derrière le spawn, regard vers l'avant Unity : caméra Unity
    // (6,5,-8) convertie en Three.js (6,5,8) (ADR-0041).
    this.perspCamera.position.set(6, 5, 8);
    // near négatif : en ortho, rien ne doit être clippé entre la caméra
    // et le point focal quand on zoome fort (la distance ne sert qu'au
    // cadrage, pas à la profondeur).
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 500);
    this.orthoCamera.position.copy(this.perspCamera.position);
    this.camera = this.perspCamera;
    this.rig.add(this.perspCamera, this.orthoCamera);
    this.scene.add(this.rig, this.root, this.avatarRoot);

    const grid = new THREE.GridHelper(60, 60, 0x9aa4b2, 0x5b6572);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    grid.position.y = 0.01;
    this.scene.add(grid);
    // Ambiant type trilight Unity (RenderSettings vallée :
    // ciel clair, sol chaud, intensité 1,15) plutôt qu'un
    // éclairage de studio : compense l'environnement réduit
    // sans délaver (ADR-0056).
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a5348, 0.95));

    this.lookAtTarget();
    this.syncOrthoFrustum();

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setMode("translate");
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener("dragging-changed", (e) => {
      if (!(e as unknown as { value: boolean }).value) this.emitTransform(true);
    });
    this.gizmo.addEventListener("objectChange", () => this.emitTransform(false));

    // ---- VR : aide + toast accrochés à la tête, manettes dans le rig ----
    // Le rig contient la caméra ET les manettes : déplacer/tourner le rig
    // déplace l'utilisateur entier dans la map (locomotion), pendant que le
    // tracking local (tête + mains) reste géré par WebXR en local-floor.
    this.vrHelpPanel = makeVrPanel(1.28, 0.8, 1280, 800);
    drawVrHelpPanel(this.vrHelpPanel);
    this.vrHelpPanel.mesh.position.set(0, -0.04, -1.45);
    this.vrHelpPanel.mesh.rotation.x = 0.08;
    this.perspCamera.add(this.vrHelpPanel.mesh);
    this.vrToastPanel = makeVrPanel(0.92, 0.13, 1024, 144);
    this.vrToastPanel.mesh.position.set(0, -0.46, -1.25);
    this.vrToastPanel.mesh.rotation.x = 0.22;
    this.perspCamera.add(this.vrToastPanel.mesh);
    this.setupVrControllers();
    this.renderer.xr.addEventListener("sessionstart", this.onVrSessionStart);
    this.renderer.xr.addEventListener("sessionend", this.onVrSessionEnd);

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("wheel", this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("blur", this.onBlur);
    this.unsubscribeImportedAssets = onImportedAssetsLoaded(() => {
      if (!this.disposed && this.lastScene) this.sync(this.lastScene, this.lastSelectedId);
    });
    this.resize();
    this.applyPendingResize();
    // Boucle UNIQUE : setAnimationLoop = requestAnimationFrame fenêtre
    // hors VR, rAF XR en session immersive. Jamais de second rAF ni de
    // setInterval de rendu ; annulée dans dispose().
    this.renderer.setAnimationLoop(this.tick);
  }

  // Les deux manettes : target ray (rayon de pointage) + grip (modèle en
  // main), toutes deux enfants du rig pour suivre la locomotion. Three.js
  // met leurs matrices à jour depuis les poses WebXR et relaie les événements
  // select/squeeze de la session.
  private setupVrControllers() {
    for (let index = 0; index < 2; index++) {
      const target = this.renderer.xr.getController(index);
      const grip = this.renderer.xr.getControllerGrip(index);
      const { model, accentMaterials, gripPad, labelCanvas, labelTexture } = buildControllerModel();
      grip.add(model);

      // Rayon : cylindre fin étendu de 0 à -1 en Z local, mis à l'échelle
      // jusqu'au point d'impact (ou 10 m dans le vide).
      const rayGeometry = new THREE.CylinderGeometry(0.0032, 0.0016, 1, 10, 1, true);
      rayGeometry.rotateX(Math.PI / 2);
      rayGeometry.translate(0, 0, -0.5);
      const rayMaterial = new THREE.MeshBasicMaterial({
        color: "#a78bfa", transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide,
      });
      const ray = new THREE.Mesh(rayGeometry, rayMaterial);
      ray.scale.z = 10;
      ray.renderOrder = 18;
      ray.frustumCulled = false;
      target.add(ray);
      const emitter = new THREE.Mesh(
        new THREE.SphereGeometry(0.011, 16, 12),
        new THREE.MeshBasicMaterial({ color: "#ffffff", depthTest: false, transparent: true, opacity: 0.95 }),
      );
      emitter.renderOrder = 19;
      target.add(emitter);

      const hitMarker = new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 20, 14),
        new THREE.MeshBasicMaterial({ color: "#2dd4ee", depthTest: false, transparent: true, opacity: 0.95 }),
      );
      hitMarker.renderOrder = 20;
      hitMarker.visible = false;
      this.scene.add(hitMarker);

      target.visible = false;
      grip.visible = false;
      this.rig.add(target, grip);

      const state: VrControllerState = {
        index, target, grip, model, ray, rayMaterial, hitMarker,
        accentMaterials, gripPad, labelCanvas, labelTexture,
        source: null, handedness: "none", hoverId: null, buttons: [], snapArmed: true,
      };
      this.vrControllers.push(state);

      target.addEventListener("connected", (event) => this.onVrControllerConnected(state, event.data));
      target.addEventListener("disconnected", () => this.onVrControllerDisconnected(state));
      target.addEventListener("selectstart", (event) => {
        state.source = event.data;
        this.onVrSelect(state);
      });
      target.addEventListener("squeezestart", (event) => {
        state.source = event.data;
        this.onVrGrabStart(state);
      });
      target.addEventListener("squeezeend", () => this.onVrGrabEnd(state));
    }
  }

  private vrHandLabel(hand: VrHand): string {
    return hand === "left" ? "gauche" : hand === "right" ? "droite" : "sans main assignée";
  }

  private onVrControllerConnected(state: VrControllerState, source: XRInputSource) {
    state.source = source;
    state.handedness = source.handedness;
    state.buttons = [];
    state.snapArmed = true;
    const color = source.handedness === "left" ? "#2dd4ee" : source.handedness === "right" ? "#ff7a1a" : "#a78bfa";
    for (const mat of state.accentMaterials) {
      mat.color.set(color);
      mat.emissive.set(color).multiplyScalar(0.22);
    }
    state.rayMaterial.color.set(color);
    (state.hitMarker.material as THREE.MeshBasicMaterial).color.set(color);
    // Le grip est sur la face interne : à droite de la manette gauche, à
    // gauche de la manette droite.
    state.gripPad.position.x = source.handedness === "right" ? -0.033 : 0.033;
    drawControllerLabel(
      state.labelCanvas, state.labelTexture,
      source.handedness === "left" ? "GAUCHE" : source.handedness === "right" ? "DROITE" : "MANETTE",
      color,
    );
    // Modèle + rayon seulement pour de vraies manettes pointées ; le hand
    // tracking / gaze garde select/squeeze sans faux modèle en main.
    const trackedPointer = source.targetRayMode === "tracked-pointer";
    state.model.visible = trackedPointer;
    state.ray.visible = trackedPointer;
    const profile = source.profiles[0] ? ` (${source.profiles[0]})` : "";
    this.cb.onLog(`Manette VR ${this.vrHandLabel(source.handedness)} connectée${profile} : rayon, gâchette, grip et stick actifs.`, "log");
    if (this.vrSessionActive) this.showVrToast(`Manette ${this.vrHandLabel(source.handedness)} connectée`);
  }

  private onVrControllerDisconnected(state: VrControllerState) {
    if (this.vrGrab?.controllerIndex === state.index) this.finishVrGrab(true);
    state.source = null;
    state.handedness = "none";
    state.hoverId = null;
    state.buttons = [];
    state.hitMarker.visible = false;
    this.cb.onLog("Manette VR déconnectée.", "warning");
    if (this.vrSessionActive) this.showVrToast("Manette déconnectée — réveille-la pour la reconnecter");
  }

  private showVrToast(text: string, durationMs = 2600) {
    drawVrToast(this.vrToastPanel, text);
    this.vrToastUntil = performance.now() + durationMs;
    this.vrToastPanel.mesh.visible = this.vrSessionActive;
  }

  get flyHeld() { return this.rightHeld; }

  // Zoom sans molette : boutons +/− de la vue Scene et touches +/− du clavier.
  zoomBy(factor: number) {
    if (!this.playMode && !this.vrSessionActive) this.dollyBy(factor);
  }

  // ---- Boussole d'orientation Unity (sceneCompassModel.ts) ----
  // En haut à droite de la vue Scene (overlay DOM SceneCompass.tsx,
  // desktop/tablette en édition uniquement ; masquée sur téléphone
  // spectateur, en Play et en VR) : axes X rouge / Y vert / Z bleu qui
  // suivent la caméra, clic sur une extrémité = vue alignée, clic au
  // centre = bascule perspective/orthographique, glisser = orbiter.
  // Aucune molette ni clic milieu requis.

  get projectionMode(): SceneProjection { return this.projection; }

  /** État courant pour l'overlay boussole et get_editor_state (WebMCP). */
  compassState(): SceneCompassState {
    const q = this.camera.quaternion;
    const basis = (x: number, y: number, z: number): Vec3Tuple => {
      const v = new THREE.Vector3(x, y, z).applyQuaternion(q);
      return [v.x, v.y, v.z];
    };
    const offset = this.camera.position.clone().sub(this.camTarget);
    return {
      projection: this.projection,
      alignedView: alignedSceneView([offset.x, offset.y, offset.z]),
      axes: projectCompassAxes(basis(1, 0, 0), basis(0, 1, 0), basis(0, 0, 1)),
    };
  }

  /**
   * Vue alignée façon clic sur un cône de la boussole Unity : la caméra
   * se place du côté de l'axe, point focal et distance conservés.
   * Édition uniquement (refusée en Play/VR, où la caméra est l'avatar).
   */
  alignSceneView(view: SceneAxisView): boolean {
    if (this.playMode || this.vrSessionActive) return false;
    const spec = SCENE_VIEW_SPECS[view];
    const dist = THREE.MathUtils.clamp(this.camera.position.distanceTo(this.camTarget), 0.5, 120);
    const offset = new THREE.Vector3(...spec.offset).multiplyScalar(dist);
    this.camera.position.copy(this.camTarget).add(offset);
    this.camUpHint.set(...spec.up);
    this.lookAtTarget();
    return true;
  }

  /**
   * Bascule perspective/orthographique de la vue Scene (centre de la
   * boussole). En Play/VR la caméra reste perspective ; le choix
   * s'applique au retour en édition, comme la vue Scene d'Unity garde
   * son mode pendant que la vue Game tourne.
   */
  setProjection(projection: SceneProjection): SceneProjection {
    this.projection = projection;
    this.applyActiveCamera();
    return this.projection;
  }

  toggleProjection(): SceneProjection {
    return this.setProjection(toggleSceneProjection(this.projection));
  }

  /** Orbite par glisser sur la boussole (même geste que Alt+glisser). */
  orbitByPixels(dx: number, dy: number) {
    if (this.playMode || this.vrSessionActive) return;
    this.orbitBy(dx, dy);
  }

  // Caméra active selon le mode : perspective en Play/VR toujours,
  // sinon le choix de la boussole. La pose est copiée d'une caméra à
  // l'autre ; le gizmo TransformControls suit (il gère l'ortho).
  private applyActiveCamera() {
    const desired = this.playMode || this.vrSessionActive || this.projection === "perspective"
      ? this.perspCamera
      : this.orthoCamera;
    if (desired === this.camera) { this.syncOrthoFrustum(); return; }
    desired.position.copy(this.camera.position);
    desired.quaternion.copy(this.camera.quaternion);
    desired.up.copy(this.camera.up);
    this.camera = desired;
    if (this.gizmo) this.gizmo.camera = desired;
    this.syncOrthoFrustum();
  }

  // Frustum ortho recalculé depuis la distance au point focal : même
  // cadrage que la perspective au centre, zoom dolly identique.
  private syncOrthoFrustum() {
    const dist = this.camera.position.distanceTo(this.camTarget);
    const halfH = orthoHalfHeight(dist, this.perspCamera.fov);
    const halfW = halfH * Math.max(this.viewportAspect, 0.1);
    const o = this.orthoCamera;
    if (Math.abs(o.top - halfH) > 1e-6 || Math.abs(o.right - halfW) > 1e-6) {
      o.left = -halfW;
      o.right = halfW;
      o.top = halfH;
      o.bottom = -halfH;
      o.updateProjectionMatrix();
    }
  }

  // lookAt du point focal avec la référence de roll courante
  // (camUpHint), resynchronisée sur le haut d'écran réel ensuite :
  // continu aux pôles (vue de dessus/dessous alignée), horizon de
  // niveau en orbite normale.
  private lookAtTarget() {
    this.camera.up.copy(this.camUpHint);
    this.camera.lookAt(this.camTarget);
    const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    if (screenUp.lengthSq() > 0.5) this.camUpHint.copy(screenUp.normalize());
    this.camera.up.copy(this.camUpHint);
  }

  private onBlur = () => { this.keys.clear(); this.rightHeld = false; this.drag = null; this.pointers.clear(); };
  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
    if (e.code === "Equal" || e.code === "NumpadAdd") this.zoomBy(0.88);
    else if (e.code === "Minus" || e.code === "NumpadSubtract") this.zoomBy(1.14);
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private raycastAt(clientX: number, clientY: number): { id: string; distance: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.raycaster.far = Infinity;
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      let hidden = false;
      let found: THREE.Object3D | null = null;
      // Placeholder de modèle manquant : toujours visible et
      // sélectionnable, même sous un parent inactif (ADR-0041).
      const isPlaceholder = hit.object.name.startsWith("mesh-placeholder");
      while (node && node !== this.root) {
        if (!node.visible && !isPlaceholder) hidden = true;
        if (!found && node.userData.goId) found = node;
        node = node.parent;
      }
      if (!hidden && found?.userData.goId) {
        return { id: found.userData.goId as string, distance: hit.distance };
      }
    }
    return null;
  }

  private pickAt(clientX: number, clientY: number) {
    this.cb.onSelect(this.raycastAt(clientX, clientY)?.id ?? null);
  }

  // ---- Simulation Play : visée + déclenchement des interactifs ----
  setInteractables(infos: Map<string, InteractableInfo>) {
    this.interactables = infos;
    if (this.hoverInteractId && !infos.has(this.hoverInteractId)) {
      this.hoverInteractId = null;
      this.cb.onInteractHover(null);
    }
  }

  private aimableAt(clientX: number, clientY: number): InteractableInfo | null {
    const hit = this.raycastAt(clientX, clientY);
    if (!hit) return null;
    const info = this.interactables.get(hit.id);
    if (!info || info.method === "proximity") return null;
    return hit.distance <= info.maxDistance ? info : null;
  }

  private updatePlayHover() {
    if (!this.playMode || this.vrSessionActive || this.paused) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const point = this.playPointer ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const info = this.aimableAt(point.x, point.y);
    const id = info?.objectId ?? null;
    if (id !== this.hoverInteractId) {
      this.hoverInteractId = id;
      this.cb.onInteractHover(info);
    }
  }

  // Gestes caméra Unity (vue Scene, hors Play) :
  // Alt+glisser gauche = orbite · Alt+glisser droit = zoom · milieu = pan ·
  // droit maintenu = regard + vol WASD/QE · Hand Tool (Q) + glisser gauche = pan ·
  // tactile : 1 doigt = orbite (tap = sélection), 2 doigts = pincement zoom + pan.
  private onPointerDown = (e: PointerEvent) => {
    if (this.playMode && !this.vrSessionActive) {
      this.playPointer = { x: e.clientX, y: e.clientY };
      if (e.button === 0 || e.pointerType === "touch") {
        this.playClick = { x: e.clientX, y: e.clientY, at: performance.now(), pointerId: e.pointerId };
      }
      return;
    }
    if (this.vrSessionActive) return;
    if ((this.gizmo as unknown as { dragging: boolean }).dragging) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      if (a && b) this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.drag = null;
      return;
    }
    const start = (mode: NonNullable<typeof this.drag>["mode"], touchSelect = false) => {
      this.drag = { mode, pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, moved: false, touchSelect };
    };
    if (e.pointerType === "touch") { start("orbit", true); return; }
    if (e.button === 1) { e.preventDefault(); start("pan"); return; }
    if (e.button === 2) {
      if (e.altKey) { start("dolly"); return; }
      this.rightHeld = true;
      start("look");
      return;
    }
    if (e.button !== 0) return;
    if (e.altKey) { start("orbit"); return; }
    if (this.tool === "hand") { start("pan"); return; }
    // Spectateur (téléphone) : glisser = orbiter, jamais sélectionner.
    if (this.spectator) { start("orbit"); return; }
    this.pickAt(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.playMode && !this.vrSessionActive) {
      this.playPointer = { x: e.clientX, y: e.clientY };
      this.updatePlayHover();
      return;
    }
    if (this.vrSessionActive) return;
    const prev = this.pointers.get(e.pointerId);
    if (prev) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2 && prev) {
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0 && dist > 0) this.dollyBy(this.pinchDist / dist);
      this.pinchDist = dist;
      this.panBy(e.clientX - prev.x, e.clientY - prev.y);
      return;
    }
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
    if (drag.mode === "orbit") this.orbitBy(dx, dy);
    else if (drag.mode === "pan") this.panBy(dx, dy);
    else if (drag.mode === "dolly") this.dollyBy(Math.exp(dy * 0.006));
    else this.lookBy(dx, dy);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.playMode && !this.vrSessionActive) {
      const click = this.playClick;
      this.playClick = null;
      this.playPointer = { x: e.clientX, y: e.clientY };
      // Clic (pas un glisser-regard) sur un interactif en méthode clic :
      // déclenche la fonction choisie pour cet objet.
      if (click && click.pointerId === e.pointerId && !this.paused
        && Math.hypot(e.clientX - click.x, e.clientY - click.y) < 7
        && performance.now() - click.at < 800) {
        const info = this.aimableAt(e.clientX, e.clientY);
        if (info && info.method === "click") this.cb.onInteract(info.objectId, "clic");
      }
      this.updatePlayHover();
      return;
    }
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (e.button === 2) this.rightHeld = false;
    const drag = this.drag;
    if (drag && drag.pointerId === e.pointerId) {
      if (drag.touchSelect && !drag.moved && !this.playMode && !this.spectator) this.pickAt(e.clientX, e.clientY);
      this.drag = null;
    }
  };

  // Orbite turntable façon Unity, en quaternions : yaw autour de l'axe
  // Y monde, pitch autour de l'axe droit de la caméra, référence de
  // roll (camUpHint) tournée avec. Équivalent à l'ancien orbite
  // sphérique en vue normale (horizon de niveau), mais continu aux
  // pôles : depuis la vue de dessus alignée (boussole), glisser
  // horizontalement fait tourner la map sur elle-même et glisser
  // verticalement redescend dans la direction du geste, sans saut.
  // Le pitch s'arrête juste avant les pôles (on ne passe pas par
  // dessus) ; les vues exactement alignées s'obtiennent au clic boussole.
  private orbitBy(dx: number, dy: number) {
    const offset = this.camera.position.clone().sub(this.camTarget);
    const dist = offset.length();
    if (dist < 1e-6) return;
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -dx * 0.005);
    offset.applyQuaternion(yaw);
    this.camUpHint.applyQuaternion(yaw);
    // Pitch borné : angle polaire dans [0,03 ; π-0,03] en approchant un
    // pôle, libre en s'en éloignant (départ d'une vue alignée).
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).applyQuaternion(yaw);
    let pitchAngle = -dy * 0.005;
    const polar = Math.acos(THREE.MathUtils.clamp(offset.y / dist, -1, 1));
    const candidate = offset.clone().applyQuaternion(
      new THREE.Quaternion().setFromAxisAngle(right, pitchAngle),
    );
    const candidatePolar = Math.acos(THREE.MathUtils.clamp(candidate.y / dist, -1, 1));
    const minPolar = 0.03;
    if (candidatePolar < minPolar && candidatePolar < polar && polar > minPolar) {
      pitchAngle *= (polar - minPolar) / Math.max(polar - candidatePolar, 1e-9);
    } else if (candidatePolar > Math.PI - minPolar && candidatePolar > polar && polar < Math.PI - minPolar) {
      pitchAngle *= (Math.PI - minPolar - polar) / Math.max(candidatePolar - polar, 1e-9);
    }
    const pitch = new THREE.Quaternion().setFromAxisAngle(right, pitchAngle);
    offset.applyQuaternion(pitch);
    this.camUpHint.applyQuaternion(pitch);
    this.camera.position.copy(this.camTarget).add(offset);
    this.lookAtTarget();
  }

  private panBy(dx: number, dy: number) {
    const dist = this.camera.position.distanceTo(this.camTarget);
    const scale = dist * 0.0016;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    const move = right.multiplyScalar(-dx * scale).add(up.multiplyScalar(dy * scale));
    this.camera.position.add(move);
    this.camTarget.add(move);
    this.lookAtTarget();
  }

  private dollyBy(factor: number) {
    const offset = this.camera.position.clone().sub(this.camTarget);
    const dist = THREE.MathUtils.clamp(offset.length() * factor, 0.5, 120);
    offset.setLength(dist);
    this.camera.position.copy(this.camTarget).add(offset);
    this.lookAtTarget();
    this.syncOrthoFrustum();
  }

  private lookBy(dx: number, dy: number) {
    const dist = this.camera.position.distanceTo(this.camTarget);
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ");
    euler.y -= dx * 0.0035;
    euler.x = THREE.MathUtils.clamp(euler.x - dy * 0.0035, -1.45, 1.45);
    euler.z = 0;
    this.camera.quaternion.setFromEuler(euler);
    // Orientation à horizon de niveau : la référence de roll suit.
    this.camUpHint.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    this.camera.up.copy(this.camUpHint);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.camTarget.copy(this.camera.position).add(forward.multiplyScalar(Math.max(dist, 1)));
  }

  private onWheel = (e: WheelEvent) => {
    if (this.playMode || this.vrSessionActive) return;
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const factor = Math.exp(delta * 0.0012);
    // Zoom vers le curseur : le point focal glisse vers le rayon visé en zoomant.
    if (factor < 1) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const dist = this.camera.position.distanceTo(this.camTarget);
      const point = this.raycaster.ray.at(dist, new THREE.Vector3());
      const shift = point.sub(this.camTarget).multiplyScalar((1 - factor) * 0.7);
      this.camTarget.add(shift);
      this.camera.position.add(shift);
    }
    this.dollyBy(factor);
  };

  /**
   * Transform d'un groupe Three.js relu en coordonnées Unity pour
   * App.tsx (gizmo, saisie VR) : position Z niée, euler YXZ
   * (-x,-y,z), échelle inchangée (ADR-0041). Sans cette reconversion,
   * déplacer un objet dans la vue écrirait sa position en miroir
   * dans la scène Unity exportée.
   */
  private readUnityTransform(group: THREE.Group): { pos: Vec3; rot: Vec3; scale: Vec3 } {
    group.rotation.reorder("YXZ");
    const e = group.rotation;
    return {
      pos: threePosToUnity([group.position.x, group.position.y, group.position.z]),
      rot: threeEulerDegToUnity([
        (e.x * 180) / Math.PI, (e.y * 180) / Math.PI, (e.z * 180) / Math.PI,
      ]),
      scale: [group.scale.x, group.scale.y, group.scale.z],
    };
  }

  private emitTransform(commit: boolean) {
    if (this.spectator) return;
    const obj = this.gizmo.object;
    if (!obj?.userData.goId) return;
    const t = this.readUnityTransform(obj as THREE.Group);
    this.cb.onTransform(obj.userData.goId as string, t.pos, t.rot, t.scale, commit);
    this.refreshSelectionBox();
  }

  setTool(tool: ToolMode) {
    this.tool = tool;
    if (tool !== "hand") this.gizmo.setMode(tool);
    // En VR, la sélection/saisie passe par les manettes : pas de gizmo bureau
    // dans le casque. En spectateur téléphone : pas de gizmo du tout.
    this.gizmo.enabled = tool !== "hand" && !this.playMode && !this.vrSessionActive && !this.spectator;
    if (tool === "hand" || this.vrSessionActive || this.spectator) this.gizmo.detach();
  }

  // Bascule spectateur téléphone (voir phoneMode.ts) : coupe gizmo et
  // contour de sélection immédiatement, les restaure au retour
  // tablette/PC. Ne touche ni à la scène ni à la caméra.
  setSpectator(spectator: boolean) {
    if (this.spectator === spectator) return;
    this.spectator = spectator;
    if (spectator) {
      this.gizmo.detach();
      this.gizmo.enabled = false;
      this.gizmo.getHelper().visible = false;
      this.refreshSelectionBox();
      if (this.vrGrab) this.finishVrGrab(false);
    } else {
      if (!this.playMode) this.gizmo.getHelper().visible = true;
      this.setTool(this.tool);
      if (this.lastScene) this.sync(this.lastScene, this.lastSelectedId);
    }
  }

  // Joystick tactile Play : x = strafe droite, z = avance, dans [-1, 1].
  setTouchMove(x: number, z: number) {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.z = Math.max(-1, Math.min(1, z));
  }
  touchJump() {
    if (this.playMode && !this.paused && this.playerPos.y <= 1.61) this.velY = 4.2;
  }
  setSnap(increment: number) {
    this.snap = increment;
    this.gizmo.translationSnap = increment > 0 ? increment : null;
    this.gizmo.rotationSnap = increment > 0 ? THREE.MathUtils.degToRad(15) : null;
    this.gizmo.scaleSnap = increment > 0 ? 0.1 : null;
  }

  sync(sceneData: SceneData, selectedId: string | null) {
    this.lastScene = sceneData;
    this.lastSelectedId = selectedId;
    const seen = new Set<string>();
    // Placeholders de modèles manquants (mesh non résolu ou géométrie
    // pas encore livrée par IndexedDB) : toujours visibles et
    // sélectionnables, même objet/parent inactif ou renderer désactivé
    // — sinon un modèle absent du zip reste introuvable (ADR-0041).
    // Les ancêtres d'un placeholder sont forcés visibles (leur propre
    // mesh reste masqué si inactif, voir updateObjectVisual).
    const byId = new Map(sceneData.objects.map((o) => [o.id, o]));
    const placeholderVisibleIds = new Set<string>();
    for (const o of sceneData.objects) {
      const placeholderShown = !!o.meshAsset
        && (!o.meshAsset.assetId || !cachedImportedMesh(o.meshAsset.assetId));
      if (!placeholderShown) continue;
      let current: GameObjectData | undefined = o;
      while (current && !placeholderVisibleIds.has(current.id)) {
        placeholderVisibleIds.add(current.id);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
    }
    // Tailles de RectTransform (ADR-0042) : le plan UI prend la
    // taille du rect (ancres + sizeDelta), l'échelle locale reste
    // celle d'Unity (souvent 0,01 sur un Canvas World Space).
    const rectSizes = layoutRectTransforms(sceneData.objects, false);
    for (const o of sceneData.objects) {
      seen.add(o.id);
      let group = this.objects.get(o.id);
      const panelText = JSON.stringify(panelTextSpecOf(o));
      const previewFamily = shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).preview;
      const meshAssetKey = this.meshAssetKeyOf(o);
      const textureKey = this.materialKeyOf(o);
      const rectSize = o.rect ? rectSizes.get(o.id) : undefined;
      const rectKey = rectSize ? `${rectSize[0]}x${rectSize[1]}` : "";
      if (!group || group.userData.kind !== o.kind || group.userData.panelText !== panelText
        || group.userData.previewFamily !== previewFamily
        || group.userData.textureId !== textureKey
        || group.userData.meshAssetKey !== meshAssetKey
        || group.userData.rectKey !== rectKey) {
        if (group) { group.parent?.remove(group); }
        group = this.buildObject(o, rectSize);
        group.userData.rectKey = rectKey;
        this.objects.set(o.id, group);
      }
      // parent
      const parentGroup = o.parentId ? this.objects.get(o.parentId) : undefined;
      const desiredParent = parentGroup ?? this.root;
      if (group.parent !== desiredParent) desiredParent.add(group);
      const draggingThis = (this.gizmo as unknown as { dragging: boolean }).dragging && this.gizmo.object === group;
      if (!draggingThis) {
        // Unity (gaucher) -> Three.js (droitier), ADR-0041 : position
        // Z niée, euler YXZ (-x,-y,z), échelle inchangée. L'ordre YXZ
        // reste celui d'Unity (Z, puis X, puis Y), pas le XYZ par
        // défaut qui plaçait les rotations combinées très loin.
        group.position.set(...unityPosToThree(o.pos));
        const rotThree = unityEulerDegToThree(o.rot);
        group.rotation.set(
          THREE.MathUtils.degToRad(rotThree[0]),
          THREE.MathUtils.degToRad(rotThree[1]),
          THREE.MathUtils.degToRad(rotThree[2]),
          "YXZ",
        );
        group.scale.set(...o.scale);
      }
      group.visible = o.active || placeholderVisibleIds.has(o.id);
      // Échelle monde (ancêtres compris) : les aides d'aperçu
      // (étiquettes, placeholders) sont bornées en monde, pas en
      // local (ADR-0047).
      this.updateObjectVisual(group, o, worldScaleOf(o, byId));
    }
    for (const [id, group] of this.objects) {
      if (!seen.has(id)) { group.parent?.remove(group); this.objects.delete(id); }
    }
    // gizmo + selection outline (outline seule en VR, gizmo bureau masqué ;
    // rien en spectateur téléphone)
    const selected = selectedId ? this.objects.get(selectedId) : undefined;
    if (selected && this.tool !== "hand" && !this.playMode && !this.vrSessionActive && !this.spectator) {
      if (this.gizmo.object !== selected) this.gizmo.attach(selected);
    } else if (this.gizmo.object) this.gizmo.detach();
    this.refreshSelectionBox(selected);
  }

  private refreshSelectionBox(selected?: THREE.Group) {
    if (this.spectator) {
      if (this.selectionBox) { this.scene.remove(this.selectionBox); this.selectionBox.dispose(); this.selectionBox = null; }
      this.selectionBoxTarget = null;
      return;
    }
    const target = selected ?? (this.gizmo.object as THREE.Group | undefined)
      ?? (this.lastSelectedId ? this.objects.get(this.lastSelectedId) : undefined);
    if (target && target.visible) {
      if (this.selectionBox && this.selectionBoxTarget === target) {
        this.selectionBox.update();
        return;
      }
      if (this.selectionBox) { this.scene.remove(this.selectionBox); this.selectionBox.dispose(); }
      this.selectionBox = new THREE.BoxHelper(target, 0x2dd4ee);
      this.selectionBoxTarget = target;
      this.scene.add(this.selectionBox);
      return;
    }
    if (this.selectionBox) { this.scene.remove(this.selectionBox); this.selectionBox.dispose(); this.selectionBox = null; }
    this.selectionBoxTarget = null;
  }

  // Matériau d'aperçu selon la famille du shader choisi (shaders.ts) :
  // lit/custom = PBR approché, unlit/toon/transparent/cutout/additive =
  // couleur plate. Approximation honnête : le vrai shader Unity/VRChat
  // ne tourne pas dans le navigateur, il s'applique à l'export .mat.
  /**
   * Clé de reconstruction d'un mesh importé : assetId + révision
   * d'asset (ADR-0048) + bounds. La révision seule distingue deux
   * géométries de mêmes bounds (miroir X vs Z sur un mesh symétrique
   * en bounds) : sans elle, un réimport dans la même session gardait
   * l'ancienne géométrie sous les nouveaux transforms de nœuds.
   */
  private meshAssetKeyOf(o: GameObjectData): string {
    if (!o.meshAsset) return "";
    const { assetId, boundsMin, boundsMax } = o.meshAsset;
    return `${assetId}#${assetId ? importedAssetRevision(assetId) : 0}`
      + `|${assetId && cachedImportedMesh(assetId) ? "geo" : "bounds"}`
      + `|${boundsMin.join(",")}|${boundsMax.join(",")}`;
  }

  private importedGeometry(assetId: string): THREE.BufferGeometry | null {
    const cacheKey = `${assetId}#${importedAssetRevision(assetId)}`;
    const cached = this.importedGeometries.get(cacheKey);
    if (cached) return cached;
    const data = cachedImportedMesh(assetId);
    if (!data) return null;
    // Géométrie stockée en repère Unity (FBX/OBJ/glTF convertis à
    // l'import, terrain/mesh .asset natifs) -> Three.js : Z nié,
    // normales Z niées, enroulement inversé, UV inchangées
    // (ADR-0041). Une seule conversion, ici au rendu : nier Z aussi
    // à l'import réintroduirait le miroir.
    const converted = unityGeometryToThree(data.positions, data.normals, data.index);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(converted.positions, 3));
    if (converted.normals) geometry.setAttribute("normal", new THREE.BufferAttribute(converted.normals, 3));
    else geometry.computeVertexNormals();
    if (data.uvs) geometry.setAttribute("uv", new THREE.BufferAttribute(data.uvs, 2));
    // Couleurs de sommets (ADR-0055) : alignées sur les positions,
    // l'inversion d'enroulement ne touche que l'index.
    if (data.colors?.length) {
      geometry.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
    }
    geometry.setIndex(new THREE.BufferAttribute(converted.index, 1));
    // Sous-meshes multi-matériaux (FBX LayerElementMaterial, OBJ
    // usemtl, primitives glTF) : groupes Three.js par slot.
    geometry.clearGroups();
    for (const g of data.groups ?? []) {
      geometry.addGroup(g.start, g.count, g.materialIndex);
    }
    geometry.computeBoundingSphere();
    // Révisions précédentes du même asset : disposées (GPU), jamais
    // rendues — un réimport ne doit pas empiler les anciennes
    // géométries ni les resservir (ADR-0048).
    for (const [key, old] of this.importedGeometries) {
      if (key.startsWith(`${assetId}#`)) {
        old.dispose();
        this.importedGeometries.delete(key);
      }
    }
    this.importedGeometries.set(cacheKey, geometry);
    return geometry;
  }

  /** Clé de reconstruction : toutes les textures de tous les slots. */
  /**
   * Clé de reconstruction matériau : textures (révision d'asset,
   * ADR-0048) ET valeurs de slot (couleur, roughness, shader,
   * vertexColors, double face…). Un réimport dans la même session
   * réutilise les mêmes id d'objets (round-trip exact) : sans les
   * valeurs de slot dans la clé, l'ancien matériau Three.js survivait
   * au nouvel import et l'aperçu gardait les anciennes couleurs
   * (« visuellement rien n'a changé », ADR-0057). La couleur seule
   * était déjà réappliquée par updateObjectVisual, mais pas les
   * champs cuits à la création du matériau (vertexColors, side,
   * famille, map) : la clé complète rend le rebuild systématique.
   */
  private materialKeyOf(o: GameObjectData): string {
    const parts: string[] = [];
    for (const slot of objectMaterialSlots(o)) {
      const m = slot.settings;
      parts.push([
        slot.color, slot.roughness, slot.metalness, m.shaderId,
        m.opacity, m.renderMode, m.doubleSided ? "ds" : "",
        m.vertexColors ? "vc" : "", m.emissionColor, m.emissionIntensity,
        m.tilingX, m.tilingY, m.offsetX, m.offsetY,
      ].join(":"));
      if (m.unresolved) parts.push(`unresolved:${m.unresolved}`);
      const ids = [
        m.textureId, m.normalTextureId, m.emissionTextureId,
        ...(m.extraTextureSlots ?? []).map((x) => x.textureId),
        ...(m.terrainLayers ?? []).flatMap((l) => [l.textureId, l.normalTextureId]),
        m.terrainAlphamapTextureId ?? "",
      ];
      for (const id of ids) {
        if (!id) continue;
        parts.push(id.startsWith("imported:")
          ? `${id}#${importedAssetRevision(id.slice("imported:".length))}|${cachedImportedTexture(id.slice("imported:".length)) ? "tex" : "wait"}`
          : id);
      }
    }
    const groups = o.meshAsset?.assetId
      ? cachedImportedMesh(o.meshAsset.assetId)?.groups?.length ?? 0 : 0;
    return `${parts.join(";")}|g${groups}|s${objectMaterialSlots(o).length}`;
  }

  private importedTexture(
    assetId: string,
    tilingX: number,
    tilingY: number,
    offsetX = 0,
    offsetY = 0,
    linear = false,
  ): THREE.Texture | undefined {
    const cacheKey = `${assetId}#${importedAssetRevision(assetId)}`;
    let base = this.importedTextures.get(cacheKey);
    const data = cachedImportedTexture(assetId);
    if (!base) {
      if (!data) {
        ensureImportedTexture(assetId);
        return undefined;
      }
      const url = URL.createObjectURL(new Blob([data.bytes as BlobPart], { type: data.mime }));
      base = new THREE.TextureLoader().load(url, (loaded) => {
        URL.revokeObjectURL(url);
        // Clones créés pendant le décodage : image posée après coup
        // + needsUpdate, sinon ils échantillonnent une texture vide
        // pour toujours (images importées « non chargées », ADR-0055).
        for (const clone of this.importedTextureClones.get(cacheKey) ?? []) {
          clone.image = loaded.image;
          clone.needsUpdate = true;
        }
      }, undefined, () => URL.revokeObjectURL(url));
      // Révisions précédentes disposées, comme les géométries (ADR-0048).
      for (const [key, old] of this.importedTextures) {
        if (key.startsWith(`${assetId}#`)) {
          old.dispose();
          this.importedTextures.delete(key);
          this.importedTextureClones.delete(key);
        }
      }
      this.importedTextures.set(cacheKey, base);
    }
    const tex = base.clone();
    // Clone avant décodage : enregistré pour recevoir l'image au
    // chargement ; clone après : image déjà partagée par clone().
    if (!tex.image) {
      const clones = this.importedTextureClones.get(cacheKey) ?? new Set();
      clones.add(tex);
      this.importedTextureClones.set(cacheKey, clones);
    }
    // Réglages TextureImporter du .meta, comme Unity : sRGB (jamais
    // pour une normal map), wrap Repeat/Clamp, filtre, anisotropie.
    tex.colorSpace = linear || data?.srgb === false
      ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.wrapS = data?.wrapU === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = data?.wrapV === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (data?.filterMode === 0) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestMipmapNearestFilter;
    } else if (data?.filterMode === 2) {
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
    }
    tex.anisotropy = Math.min(16, Math.max(1, data?.aniso ?? 8));
    tex.repeat.set(tilingX, tilingY);
    tex.offset.set(offsetX, offsetY);
    tex.needsUpdate = true;
    return tex;
  }

  private slotTexture(
    textureId: string,
    tilingX: number,
    tilingY: number,
    offsetX: number,
    offsetY: number,
    linear = false,
  ): THREE.Texture | undefined {
    return textureId.startsWith("imported:")
      ? this.importedTexture(
        textureId.slice("imported:".length), tilingX, tilingY,
        offsetX, offsetY, linear,
      )
      : undefined;
  }

  private previewMaterial(
    o: GameObjectData,
    slot?: MaterialSlotSettings,
    geometryHasColors = false,
  ): THREE.MeshStandardMaterial | THREE.MeshBasicMaterial {
    const material = normalizeMaterial(
      slot?.settings ?? o.material, o.kind,
    );
    const family = shaderSpec(material.shaderId).preview;
    // Texture procédurale (sol par défaut Udon/TypeScript) : multipliée
    // par la couleur de l'objet, comme _Color × _MainTex dans Unity.
    const map = material.textureId === DEFAULT_GROUND_TEXTURE_ID
      ? groundTexture(material.tilingX, material.tilingY)
      : this.slotTexture(
        material.textureId, material.tilingX, material.tilingY,
        material.offsetX, material.offsetY,
      );
    const color = slot?.color ?? o.color;
    if (material.unresolved && !map) {
      // Matériau/texture absent du zip : placeholder orange filaire
      // toujours visible, jamais le blanc silencieux du slot par
      // défaut (ADR-0044). L'étiquette du nom est posée par
      // buildObject.
      return new THREE.MeshBasicMaterial({
        color: "#ff7a1a", wireframe: true, transparent: true,
        // Profondeur normale (ADR-0047) : pas de filaire x-ray
        // géant à travers la scène.
        opacity: 0.9, depthTest: true, side: THREE.DoubleSide,
      });
    }
    if (family === "lit" || family === "custom") {
      const normalMap = this.slotTexture(
        material.normalTextureId, material.tilingX, material.tilingY,
        material.offsetX, material.offsetY, true,
      );
      const emissiveMap = this.slotTexture(
        material.emissionTextureId, material.tilingX, material.tilingY,
        material.offsetX, material.offsetY,
      );
      return new THREE.MeshStandardMaterial({
        color, map,
        // Shader source à couleurs de sommets (VertexColorLit) :
        // seulement si la géométrie porte l'attribut, sinon Three.js
        // échantillonnerait un attribut absent (noir).
        vertexColors: material.vertexColors === true && geometryHasColors,
        normalMap,
        normalScale: new THREE.Vector2(
          material.normalScale, material.normalScale,
        ),
        emissiveMap,
        emissive: material.emissionColor,
        emissiveIntensity: material.emissionIntensity,
        roughness: slot?.roughness ?? o.roughness,
        metalness: slot?.metalness ?? o.metalness,
        // Cull Back comme Unity sauf matériau double face (_Cull: 0 /
        // doubleSided glTF) : en DoubleSide systématique, pancartes et
        // écrans se lisaient en miroir par l'arrière (ADR-0050).
        side: material.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
    }
    return new THREE.MeshBasicMaterial({
      color, map,
      vertexColors: material.vertexColors === true && geometryHasColors,
      side: material.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
  }

  /** Matériaux d'aperçu de tous les slots (multi-matériaux Unity). */
  private previewMaterials(
    o: GameObjectData,
    geometryHasColors = false,
  ): (THREE.MeshStandardMaterial | THREE.MeshBasicMaterial)[] {
    return objectMaterialSlots(o).map(
      (slot) => this.previewMaterial(o, slot, geometryHasColors),
    );
  }

  /**
   * Terrain multi-couches : mélange des diffus par l'alphamap (RGBA =
   * poids des 4 premières couches), tiling/offset par couche, comme
   * le shader Terrain Unity. Sans alphamap : matériau standard de la
   * première couche (previewMaterial).
   */
  private terrainMaterial(o: GameObjectData): THREE.Material | null {
    const material = normalizeMaterial(o.material, o.kind);
    const layers = material.terrainLayers ?? [];
    if (layers.length < 2 || !material.terrainAlphamapTextureId) return null;
    const alphaMap = this.slotTexture(
      material.terrainAlphamapTextureId, 1, 1, 0, 0, true,
    );
    if (!alphaMap) return null;
    const white = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]), 1, 1,
    );
    white.needsUpdate = true;
    const uniforms: Record<string, { value: unknown }> = {
      alphaMap: { value: alphaMap },
    };
    for (let i = 0; i < 4; i++) {
      const layer = layers[i];
      uniforms[`map${i}`] = {
        value: layer
          ? this.slotTexture(
            layer.textureId, 1, 1, 0, 0,
          ) ?? white
          : white,
      };
      uniforms[`tiling${i}`] = {
        value: new THREE.Vector4(
          layer?.tilingX ?? 1, layer?.tilingY ?? 1,
          layer?.offsetX ?? 0, layer?.offsetY ?? 0,
        ),
      };
    }
    return new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D alphaMap;
        uniform sampler2D map0; uniform sampler2D map1;
        uniform sampler2D map2; uniform sampler2D map3;
        uniform vec4 tiling0; uniform vec4 tiling1;
        uniform vec4 tiling2; uniform vec4 tiling3;
        varying vec2 vUv;
        vec3 layer(sampler2D tex, vec4 tiling) {
          return texture2D(tex, vUv * tiling.xy + tiling.zw).rgb;
        }
        void main() {
          vec4 weights = texture2D(alphaMap, vUv);
          float total = max(weights.r + weights.g + weights.b + weights.a, 0.0001);
          vec3 color = (
            layer(map0, tiling0) * weights.r
            + layer(map1, tiling1) * weights.g
            + layer(map2, tiling2) * weights.b
            + layer(map3, tiling3) * weights.a
          ) / total;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }

  private buildObject(
    o: GameObjectData,
    rectSize?: [number, number],
  ): THREE.Group {
    const group = new THREE.Group();
    group.userData.goId = o.id;
    group.userData.kind = o.kind;
    group.userData.panelText = JSON.stringify(panelTextSpecOf(o));
    group.userData.previewFamily = shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).preview;
    group.userData.textureId = this.materialKeyOf(o);
    group.userData.meshAssetKey = this.meshAssetKeyOf(o);
    // Mesh importé d'un projet Unity (ADR-0038) : vraie géométrie quand
    // elle est en cache/IndexedDB, sinon placeholder filaire aux bounds
    // (bonne échelle, jamais invisible) le temps du chargement ou si
    // l'asset est absent de ce navigateur.
    if (o.meshAsset) {
      const assetId = o.meshAsset.assetId;
      const geometry = assetId ? this.importedGeometry(assetId) : null;
      if (geometry) {
        const materials = this.previewMaterials(
          o, geometry.hasAttribute("color"),
        );
        const groupCount = geometry.groups.length;
        const meshMaterial = this.terrainMaterial(o)
          ?? (groupCount > 0 && materials.length > 1
            ? Array.from(
              { length: Math.max(...geometry.groups.map((g) => g.materialIndex ?? 0), 0) + 1 },
              (_, i) => materials[Math.min(i, materials.length - 1)]!,
            )
            : materials[0]!);
        const mesh = new THREE.Mesh(geometry, meshMaterial);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.name = "mesh";
        group.add(mesh);
        if (objectMaterialSlots(o).some((slot) => slot.settings.unresolved)) {
          const [minX, minY, minZ] = o.meshAsset.boundsMin;
          const [maxX, maxY, maxZ] = o.meshAsset.boundsMax;
          const label = placeholderLabel(o.name, [
            Math.max(0.05, maxX - minX),
            Math.max(0.05, maxY - minY),
            Math.max(0.05, maxZ - minZ),
          ], (minY + maxY) / 2);
          label.position.x = (minX + maxX) / 2;
          label.position.z = -(minZ + maxZ) / 2;
          group.add(label);
        }
      } else {
        if (assetId) ensureImportedMesh(assetId);
        const [minX, minY, minZ] = o.meshAsset.boundsMin;
        const [maxX, maxY, maxZ] = o.meshAsset.boundsMax;
        const size: Vec3 = [
          Math.max(0.05, maxX - minX), Math.max(0.05, maxY - minY), Math.max(0.05, maxZ - minZ),
        ];
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(...size),
          new THREE.MeshBasicMaterial({
            color: "#ff7a1a", wireframe: true, transparent: true, opacity: 0.9,
            // Profondeur normale (ADR-0047) : le filaire x-ray
            // (depthTest false, ADR-0041) dessinait les bounds
            // géants du terrain/montagnes à travers toute la scène
            // (capture v46). L'étiquette bornée reste le repère
            // toujours visible pour retrouver le modèle manquant.
            depthTest: true,
          }),
        );
        // Centre des bounds Unity converti (Z nié) ; taille inchangée.
        box.position.set((minX + maxX) / 2, (minY + maxY) / 2, -(minZ + maxZ) / 2);
        box.name = "mesh-placeholder";
        box.renderOrder = 15;
        box.userData.placeholderSize = size;
        group.add(box);
        const fill = new THREE.Mesh(
          new THREE.BoxGeometry(...size),
          new THREE.MeshBasicMaterial({
            color: "#ff7a1a", transparent: true, opacity: 0.18, depthWrite: false,
          }),
        );
        fill.position.copy(box.position);
        fill.name = "mesh-placeholder-fill";
        fill.userData.placeholderSize = size;
        group.add(fill);
        const label = placeholderLabel(o.name, size, box.position.y);
        label.position.x = box.position.x;
        label.position.z = box.position.z;
        group.add(label);
      }
      return group;
    }
    const parts = COMPOSITE_PARTS[o.kind];
    if (parts) {
      for (const part of parts) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(...part.size), this.previewMaterial(o));
        // Pièces définies en local Unity (dossier canapé +Z, bouton
        // -Z…) converties en Three.js (Z nié, ADR-0041).
        piece.position.set(part.at[0], part.at[1], -part.at[2]);
        piece.castShadow = true; piece.receiveShadow = true;
        piece.name = "mesh-part";
        piece.userData.shade = part.shade;
        group.add(piece);
      }
    } else if (isMeshKind(o.kind)) {
      const mesh = new THREE.Mesh(geometryFor(o.kind), this.previewMaterial(o));
      mesh.castShadow = o.kind !== "plane" && o.kind !== "floor" && o.kind !== "ceiling";
      mesh.receiveShadow = true;
      if (o.kind === "plane" || o.kind === "floor" || o.kind === "ceiling") mesh.rotation.x = -Math.PI / 2;
      // RectTransform importé : plan 1×1 dimensionné par le rect
      // (unités Canvas), pas par l'échelle locale (ADR-0042).
      if (rectSize) mesh.scale.set(rectSize[0], rectSize[1], 1);
      // Émission/transparence par défaut des kinds (écrans, pads, zones)
      // vivent dans MaterialSettings (defaultMaterial) et sont appliquées
      // par updateObjectVisual, réglables dans l'Inspector.
      if (["respawnZone", "audioZone", "placementZoneBox"].includes(o.kind)) mesh.castShadow = false;
      const textSpec = panelTextSpecOf(o);
      if (textSpec) {
        group.add(rectSize ? textPlane(textSpec, rectSize) : textSprite(textSpec));
      }
      // Canvas / texte pur importés (RectTransform) : aucun fond
      // dans Unity, seul le texte s'affiche. Le plan de base gris
      // clair du kind créait d'immenses rectangles blancs derrière
      // chaque texte (capture v46, ADR-0047).
      if (!rectObjectHasBackground(
        o.kind, !!rectSize, !!textSpec,
        normalizeVrc(o.vrc).uiImage.enabled,
      )) {
        mesh.userData.hideBaseMesh = true;
        mesh.visible = false;
      }
      if (objectMaterialSlots(o).some((slot) => slot.settings.unresolved)) {
        group.add(placeholderLabel(o.name, rectSize
          ? [Math.abs(rectSize[0]), Math.abs(rectSize[1]), 0.1]
          : [1, 1, 1]));
      }
      if (o.kind === "uiToggle") {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.5, 0.05),
          new THREE.MeshBasicMaterial({ color: o.vrc?.uiToggle?.isOn ? "#4ade80" : "#64748b" }),
        );
        box.position.set(-0.4 * (rectSize?.[0] ?? 1), 0, 0.04);
        if (rectSize) box.scale.set(rectSize[0], rectSize[1], 1);
        group.add(box);
      }
      if (o.kind === "uiSlider") {
        const v = o.vrc?.uiSlider;
        const ratio = v && v.maxValue > v.minValue
          ? Math.min(1, Math.max(0, (v.value - v.minValue) / (v.maxValue - v.minValue))) : 0.5;
        const track = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.12, 0.03),
          new THREE.MeshBasicMaterial({ color: "#94a3b8" }),
        );
        track.position.set(0, 0, 0.03);
        if (rectSize) track.scale.set(rectSize[0], rectSize[1], 1);
        const handle = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 16, 12),
          new THREE.MeshBasicMaterial({ color: "#facc15" }),
        );
        handle.position.set(
          (-0.45 + ratio * 0.9) * (rectSize?.[0] ?? 1), 0, 0.06,
        );
        if (rectSize) handle.scale.set(rectSize[1], rectSize[1], 1);
        group.add(track, handle);
      }
      mesh.name = "mesh";
      group.add(mesh);
    } else if (isLightKind(o.kind)) {
      const light = o.kind === "dirLight"
        ? new THREE.DirectionalLight(o.light.color, o.light.intensity)
        : o.kind === "pointLight"
          ? new THREE.PointLight(o.light.color, o.light.intensity, o.light.range)
          : new THREE.SpotLight(o.light.color, o.light.intensity, o.light.range, THREE.MathUtils.degToRad(o.light.angle));
      light.name = "light";
      if (o.kind === "dirLight" || o.kind === "spotLight") {
        // Direction de la lumière = avant Unity +Z = -Z Three.js local.
        const target = new THREE.Object3D();
        target.position.set(0, 0, -1);
        group.add(target);
        (light as THREE.DirectionalLight | THREE.SpotLight).target = target;
      }
      if (o.kind === "dirLight") {
        light.castShadow = true;
        (light as THREE.DirectionalLight).shadow.camera.left = -20;
        (light as THREE.DirectionalLight).shadow.camera.right = 20;
        (light as THREE.DirectionalLight).shadow.camera.top = 20;
        (light as THREE.DirectionalLight).shadow.camera.bottom = -20;
        light.position.set(0, 0, 0);
      }
      group.add(light);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 16, 12),
        new THREE.MeshBasicMaterial({ color: "#ffd97a" }),
      );
      bulb.name = "gizmo-icon";
      group.add(bulb);
    } else if (o.kind === "camera") {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.6, 4),
        new THREE.MeshStandardMaterial({ color: "#e8eaed", roughness: 0.4, wireframe: true }),
      );
      // Pointe du cône vers -Z Three.js = avant Unity +Z (caméra).
      cone.rotation.x = -Math.PI / 2;
      cone.name = "gizmo-icon";
      group.add(cone);
    } else if (o.kind === "spawn") {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.045, 10, 40),
        new THREE.MeshStandardMaterial({ color: "#4ade80", emissive: "#14532d", roughness: 0.4 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.6, 10),
        new THREE.MeshStandardMaterial({ color: "#4ade80", roughness: 0.4 }),
      );
      pole.position.y = 0.8;
      group.add(ring, pole);
    } else if (o.kind === "portal") {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.07, 12, 48),
        new THREE.MeshStandardMaterial({ color: "#a78bfa", emissive: "#4c1d95", roughness: 0.35 }),
      );
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.8, 40),
        new THREE.MeshBasicMaterial({ color: "#7c5cd6", transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      );
      group.add(ring, disc);
    } else {
      const dot = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12),
        new THREE.MeshBasicMaterial({ color: "#c8ccd4", wireframe: true }),
      );
      dot.name = "gizmo-icon";
      group.add(dot);
    }
    return group;
  }

  private updateObjectVisual(
    group: THREE.Group, o: GameObjectData,
    worldScale: ScaleTuple = [Math.abs(o.scale[0]) || 1, Math.abs(o.scale[1]) || 1, Math.abs(o.scale[2]) || 1],
  ) {
    const slots = objectMaterialSlots(o);
    // MeshRenderer/Image désactivé (m_Enabled: 0, ADR-0040) : seul le
    // mesh direct de l'objet est masqué, enfants et gizmo restent —
    // comme Unity. Exceptions ADR-0041 : le placeholder d'un modèle
    // manquant reste toujours visible/sélectionnable (même renderer
    // désactivé ou objet inactif), et les LOD au-delà du plus fin
    // sont masqués dans l'aperçu seulement (lodPreviewHidden).
    for (const child of group.children) {
      if (child.name === "placeholder-label") {
        child.visible = true;
        // Contre-échelle monde (ADR-0047) : étiquette ≤ 3 m monde
        // quelle que soit l'échelle de l'objet/ancêtres.
        const size = child.userData.placeholderBoundsSize as Vec3 | undefined;
        if (size) {
          const t = placeholderLabelTransform(
            size,
            (child.userData.placeholderBoundsCenterY as number | undefined) ?? 0,
            worldScale,
          );
          child.scale.set(t.scale[0], t.scale[1], 1);
          child.position.y = t.yLocal;
        }
      } else if (child.name === "mesh-placeholder" || child.name === "mesh-placeholder-fill") {
        child.visible = true;
        // Taille minimale lisible en MONDE (ADR-0047) : bounds
        // minuscules ou échelle quasi nulle ne doivent pas rendre
        // le placeholder invisible, mais la compensation tient
        // compte des ancêtres — sous un ancêtre immense, un
        // placeholder déjà grand en monde n'est pas regonflé ×200.
        const size = child.userData.placeholderSize as Vec3 | undefined;
        if (size) {
          child.scale.set(...placeholderMinCompensation(size, worldScale));
        }
      } else if (child.name === "mesh" || child.name === "mesh-part"
        || child.name === "panel-text") {
        child.visible = o.active && o.rendererEnabled !== false
          && o.lodPreviewHidden !== true
          && child.userData.hideBaseMesh !== true
          // Texte alpha 0 (m_fontColor/m_Color/CanvasGroup, ADR-0051) :
          // invisible comme dans Unity, pas un texte blanc forcé.
          && !(child.name === "panel-text"
            && normalizeMaterial(o.material, o.kind).opacity <= 0);
        if (child.name === "panel-text"
          && (child instanceof THREE.Mesh || child instanceof THREE.Sprite)) {
          const mat = child.material as THREE.Material & { opacity?: number };
          if (typeof mat.opacity === "number") {
            mat.opacity = normalizeMaterial(o.material, o.kind).opacity;
            mat.transparent = true;
          }
        }
      }
    }
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (child.name !== "mesh" && child.name !== "mesh-part") return;
      const mats = Array.isArray(child.material)
        ? child.material : [child.material];
      mats.forEach((rawMat, slotIndex) => {
        if (!(rawMat instanceof THREE.MeshStandardMaterial)
          && !(rawMat instanceof THREE.MeshBasicMaterial)) return;
        const mat = rawMat;
        const slot = slots[Math.min(slotIndex, slots.length - 1)];
        const material = normalizeMaterial(slot?.settings ?? o.material, o.kind);
        const spec = shaderSpec(material.shaderId);
        for (const tex of [
          mat.map,
          mat instanceof THREE.MeshStandardMaterial ? mat.normalMap : null,
          mat instanceof THREE.MeshStandardMaterial ? mat.emissiveMap : null,
        ]) {
          if (!tex) continue;
          // Damier du sol par défaut : V retourné dans l'aperçu
          // (voir groundTexture) — repeat.y négatif.
          const signY = tex.userData.groundChecker === true ? -1 : 1;
          tex.repeat.set(material.tilingX, signY * material.tilingY);
          tex.offset.set(material.offsetX, material.offsetY);
        }
        if (material.unresolved && !mat.map) {
          mat.color.set("#ff7a1a");
          if (!mat.wireframe) { mat.wireframe = true; mat.needsUpdate = true; }
          mat.transparent = true;
          mat.opacity = 0.9;
          // Profondeur normale (ADR-0047), pas de x-ray géant.
          mat.depthTest = true;
          mat.depthWrite = false;
          return;
        }
        if (mat.wireframe && o.kind !== "camera") {
          mat.wireframe = false;
          mat.needsUpdate = true;
        }
        mat.depthTest = true;
        const shade = typeof child.userData.shade === "number" ? child.userData.shade : 1;
        mat.color.set(slot?.color ?? o.color).multiplyScalar(shade);
        // Transparence / cutout / additif : famille du shader et mode
        // de rendu du .mat (_Mode : opaque/cutout/fade/transparent).
        const cutout = spec.preview === "cutout"
          || material.renderMode === "cutout";
        const transparent = spec.preview === "transparent"
          || spec.preview === "additive"
          || material.renderMode === "fade"
          || material.renderMode === "transparent"
          || material.opacity < 1;
        mat.transparent = transparent && !cutout;
        mat.opacity = cutout ? 1 : material.opacity;
        const nextAlphaTest = cutout ? material.cutoff : 0;
        if ((mat.alphaTest > 0) !== (nextAlphaTest > 0)) mat.needsUpdate = true;
        mat.alphaTest = nextAlphaTest;
        mat.depthWrite = !mat.transparent;
        mat.blending = spec.preview === "additive" ? THREE.AdditiveBlending : THREE.NormalBlending;
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.roughness = slot?.roughness ?? o.roughness;
          mat.metalness = slot?.metalness ?? o.metalness;
          // Émission : couleur réglée, ou couleur de l'objet si intensité
          // posée sans couleur (défaut historique des pads/boutons).
          const emission = material.emissionColor !== "#000000"
            ? material.emissionColor : (slot?.color ?? o.color);
          mat.emissive.set(emission);
          mat.emissiveIntensity = material.emissionIntensity;
          mat.normalScale.set(material.normalScale, material.normalScale);
        } else if (material.emissionIntensity > 0) {
          // Unlit/toon émissif : couleur poussée hors tone mapping.
          mat.toneMapped = false;
          mat.color.multiplyScalar(1 + material.emissionIntensity * 0.6);
        } else {
          mat.toneMapped = true;
        }
      });
    });
    const light = group.getObjectByName("light") as THREE.Light | undefined;
    if (light) {
      light.color.set(o.light.color);
      light.intensity = o.kind === "dirLight" ? o.light.intensity : o.light.intensity * 12;
      if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) light.distance = o.light.range;
      if (light instanceof THREE.SpotLight) light.angle = THREE.MathUtils.degToRad(o.light.angle);
    }
  }

  syncAvatars(presences: Presence[], selfId: string) {
    const seen = new Set<string>();
    for (const p of presences) {
      if (p.id === selfId) continue;
      seen.add(p.id);
      let avatar = this.avatars.get(p.id);
      if (!avatar || avatar.userData.label !== p.label) {
        if (avatar) this.avatarRoot.remove(avatar);
        avatar = makeAvatar(p);
        avatar.userData.label = p.label;
        const posThree = unityPosToThree(p.pos);
        avatar.position.set(posThree[0], posThree[1] - 0.35, posThree[2]);
        this.avatars.set(p.id, avatar);
        this.avatarRoot.add(avatar);
      }
      const targetThree = unityPosToThree(p.pos);
      avatar.userData.target = new THREE.Vector3(
        targetThree[0], targetThree[1] - 0.35, targetThree[2],
      );
      // Cap Unity -> yaw Three.js de l'avatar (yeux en -Z local).
      avatar.userData.targetYaw = unityYawRadToThree(p.yaw);
    }
    for (const [id, avatar] of this.avatars) {
      if (!seen.has(id)) { this.avatarRoot.remove(avatar); this.avatars.delete(id); }
    }
  }

  focusOn(id: string) {
    const group = this.objects.get(id);
    if (!group) return;
    const box = new THREE.Box3().setFromObject(group);
    const center = box.isEmpty() ? group.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 0.5);
    const dist = THREE.MathUtils.clamp(radius / Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov / 2)) * 1.15, 2, 40);
    const dir = this.camera.position.clone().sub(this.camTarget);
    if (dir.lengthSq() < 0.001) dir.set(1, 0.7, 1);
    dir.normalize().multiplyScalar(dist);
    this.camTarget.copy(center);
    this.camera.position.copy(center).add(dir);
    this.lookAtTarget();
  }

  // F sans sélection : cadrer la map entière.
  frameAll() {
    const box = new THREE.Box3();
    for (const group of this.objects.values()) {
      if (group.visible) box.expandByObject(group);
    }
    if (box.isEmpty()) {
      this.camTarget.set(0, 0.6, 0);
      this.camera.position.set(6, 5, 8);
      this.lookAtTarget();
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 1);
    const dist = THREE.MathUtils.clamp(radius / Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov / 2)) * 1.1, 4, 90);
    const dir = this.camera.position.clone().sub(this.camTarget);
    if (dir.lengthSq() < 0.001) dir.set(1, 0.7, -1);
    dir.normalize().multiplyScalar(dist);
    this.camTarget.copy(center);
    this.camera.position.copy(center).add(dir);
    this.lookAtTarget();
  }

  async enterVR(spawnPos?: Vec3): Promise<EnterVRResult> {
    if (this.vrSessionActive) return "started";
    this.pendingVrSpawn = spawnPos ?? null;
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean>; requestSession(m: string, o?: object): Promise<XRSession> } }).xr;
    if (!xr) {
      if (xrBlockedByPermissionsPolicy()) {
        this.cb.onLog("VR immersive bloquée par la fenêtre intégrée qui affiche l'éditeur (permission WebXR non accordée à cette fenêtre) : ouvre l'espace en plein écran dans le navigateur du casque pour entrer en VR. Mode bureau complet actif en attendant.", "warning");
        return "blocked";
      }
      this.cb.onLog("WebXR non disponible dans ce navigateur : mode bureau complet actif.", "warning");
      return "unsupported";
    }
    try {
      const supported = await xr.isSessionSupported("immersive-vr");
      if (!supported) { this.cb.onLog("Aucun casque VR détecté (immersive-vr non supporté) : mode bureau complet actif.", "warning"); return "unsupported"; }
      const session = await xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor"] });
      // local-floor est demandé en optionnel : s'il n'est pas accordé, on
      // retombe sur local (origine à hauteur des yeux) et le rig compense,
      // plutôt que de faire échouer setSession dans Three.js.
      const enabled = session.enabledFeatures;
      this.vrReferenceFloor = !enabled || enabled.includes("local-floor");
      this.renderer.xr.setReferenceSpaceType(this.vrReferenceFloor ? "local-floor" : "local");
      await this.renderer.xr.setSession(session);
      this.cb.onLog(
        `Session WebXR immersive-vr démarrée (${this.vrReferenceFloor ? "local-floor" : "local, sol compensé"}). Contrôles VR : `
        + VR_CONTROL_LINES.map(([key, action]) => `${key} = ${action.toLowerCase()}`).join(" · ")
        + ".",
        "log",
      );
      return "started";
    } catch (err) {
      // Message clair en français d'abord, puis l'erreur brute exacte du
      // navigateur, intégrale et copiable (demande explicite de Nicolas).
      const raw = err instanceof Error ? err.message : String(err);
      if (isPermissionsPolicyRefusal(err)) {
        this.cb.onLog("VR immersive bloquée par la fenêtre intégrée qui affiche l'éditeur (permission WebXR non accordée à cette fenêtre) : ouvre l'espace en plein écran dans le navigateur du casque pour entrer en VR. Mode bureau complet actif en attendant. Erreur brute du navigateur ci-dessous :", "warning");
        this.cb.onLog(raw, "error");
        return "blocked";
      }
      this.cb.onLog("Entrée VR refusée par le navigateur ou le casque : vérifie que le casque est prêt, puis réessaie. Mode bureau complet actif. Erreur brute du navigateur ci-dessous :", "warning");
      this.cb.onLog(raw, "error");
      return "refused";
    }
  }
  get inVR() { return this.renderer.xr.isPresenting; }

  // ---- Session VR : entrée / sortie ----
  // À l'entrée, on sauvegarde la caméra bureau, on place le rig au spawn (ou
  // à la position Play) et on masque le gizmo. À la sortie, tout est restauré
  // à l'identique : aucun rig résiduel, aucune caméra bureau déplacée.
  private onVrSessionStart = () => {
    if (this.vrSessionActive) return;
    this.desktopCameraState = {
      cameraPos: this.camera.position.clone(),
      cameraQuat: this.camera.quaternion.clone(),
      camTarget: this.camTarget.clone(),
      camUpHint: this.camUpHint.clone(),
      rigPos: this.rig.position.clone(),
      rigQuat: this.rig.quaternion.clone(),
      fov: this.perspCamera.fov,
    };
    this.vrSessionActive = true;
    // VR = perspective toujours, même si la vue Scene bureau est en
    // orthographique (boussole) : la pose est copiée, le mode bureau
    // sera restauré à la sortie de session.
    this.applyActiveCamera();
    this.camera.up.set(0, 1, 0);
    this.vrStartedAt = performance.now();
    this.vrNoControllerWarned = false;
    this.vrHelpPinned = false;
    this.vrHelpUntil = performance.now() + 14_000;
    this.vrHelpPanel.mesh.visible = true;
    this.drag = null;
    this.rightHeld = false;
    this.keys.clear();
    this.gizmo.detach();
    this.gizmo.enabled = false;
    this.gizmo.getHelper().visible = false;

    let floorPos: THREE.Vector3;
    let yaw: number;
    if (this.playMode) {
      floorPos = new THREE.Vector3(this.playerPos.x, this.playerPos.y - 1.6, this.playerPos.z);
      yaw = this.playerYaw;
    } else if (this.pendingVrSpawn) {
      // Spawn en coordonnées Unity -> rig Three.js (ADR-0041).
      const spawnThree = unityPosToThree(this.pendingVrSpawn);
      floorPos = new THREE.Vector3(spawnThree[0], spawnThree[1], spawnThree[2]);
      const toTarget = this.camTarget.clone().sub(floorPos);
      toTarget.y = 0;
      yaw = toTarget.lengthSq() > 0.25 ? Math.atan2(-toTarget.x, -toTarget.z) : 0;
    } else {
      floorPos = new THREE.Vector3(this.playerPos.x, this.playerPos.y - 1.6, this.playerPos.z);
      yaw = this.playerYaw;
    }
    this.placeVrRig(floorPos, yaw);
    // Pose locale neutre en attendant la première pose trackée.
    this.camera.position.set(0, this.vrReferenceFloor ? 1.6 : 0, 0);
    this.camera.quaternion.identity();
    this.showVrToast("Contrôles VR actifs — aide affichée", 3200);
    this.cb.onLog("Entrée VR : rig placé au spawn, manettes actives (rayons visibles dès qu'elles sont réveillées).", "log");
  };

  private onVrSessionEnd = () => {
    if (this.vrGrab) this.finishVrGrab(true);
    this.vrSessionActive = false;
    this.vrHelpPanel.mesh.visible = false;
    this.vrToastPanel.mesh.visible = false;
    for (const state of this.vrControllers) {
      state.source = null;
      state.handedness = "none";
      state.hoverId = null;
      state.buttons = [];
      state.hitMarker.visible = false;
      state.target.visible = false;
      state.grip.visible = false;
    }
    const saved = this.desktopCameraState;
    if (saved) {
      this.rig.position.copy(saved.rigPos);
      this.rig.quaternion.copy(saved.rigQuat);
      this.perspCamera.position.copy(saved.cameraPos);
      this.perspCamera.quaternion.copy(saved.cameraQuat);
      this.perspCamera.fov = saved.fov;
      this.perspCamera.updateProjectionMatrix();
      this.camTarget.copy(saved.camTarget);
      this.camUpHint.copy(saved.camUpHint);
      this.desktopCameraState = null;
      // Retour au mode bureau (orthographique si la boussole l'avait
      // choisi avant la VR), pose restaurée copiée dans la caméra active.
      this.camera = this.perspCamera;
      this.applyActiveCamera();
      this.lookAtTarget();
    } else {
      this.rig.position.set(0, 0, 0);
      this.rig.quaternion.identity();
    }
    this.gizmo.getHelper().visible = true;
    this.resize();
    if (this.lastScene) this.sync(this.lastScene, this.lastSelectedId);
    this.setTool(this.tool);
    this.cb.onLog("Sortie VR : caméra bureau restaurée.", "log");
  };

  private placeVrRig(floorPos: THREE.Vector3, yaw: number) {
    this.rig.position.set(floorPos.x, floorPos.y + (this.vrReferenceFloor ? 0 : 1.6), floorPos.z);
    this.rig.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.rig.updateMatrixWorld(true);
  }

  private vrFloorY(): number {
    return this.rig.position.y - (this.vrReferenceFloor ? 0 : 1.6);
  }

  // Tête réelle dans la map : pose locale WebXR (caméra XR de Three.js)
  // transformée par le rig. C'est cette position qui part en présence multi.
  private vrHeadPose(): { pos: THREE.Vector3; quat: THREE.Quaternion; forward: THREE.Vector3 } {
    const xrCamera = this.renderer.xr.getCamera();
    const pos = this.rig.localToWorld(xrCamera.position.clone());
    const quat = this.rig.quaternion.clone().multiply(xrCamera.quaternion);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    return { pos, quat, forward };
  }

  // ---- Pointage VR ----
  private vrRaycast(state: VrControllerState): { id: string; group: THREE.Group; point: THREE.Vector3; distance: number } | null {
    state.target.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    state.target.getWorldPosition(origin);
    state.target.getWorldQuaternion(quat);
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 25;
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      let hidden = false;
      let found: THREE.Object3D | null = null;
      // Placeholder de modèle manquant : toujours visible et
      // sélectionnable, même sous un parent inactif (ADR-0041).
      const isPlaceholder = hit.object.name.startsWith("mesh-placeholder");
      while (node && node !== this.root) {
        if (!node.visible && !isPlaceholder) hidden = true;
        if (!found && node.userData.goId) found = node;
        node = node.parent;
      }
      if (!hidden && found?.userData.goId) {
        return {
          id: found.userData.goId as string,
          group: found as THREE.Group,
          point: hit.point.clone(),
          distance: hit.distance,
        };
      }
    }
    return null;
  }

  private vrRayHitsHelp(state: VrControllerState): boolean {
    if (!this.vrHelpPanel.mesh.visible) return false;
    state.target.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    state.target.getWorldPosition(origin);
    state.target.getWorldQuaternion(quat);
    this.raycaster.set(origin, new THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize());
    this.raycaster.far = 25;
    this.vrHelpPanel.mesh.updateWorldMatrix(true, false);
    return this.raycaster.intersectObject(this.vrHelpPanel.mesh, false).length > 0;
  }

  private updateVrHover(state: VrControllerState) {
    const tracked = state.source?.targetRayMode === "tracked-pointer" && state.target.visible;
    if (!tracked) {
      state.hoverId = null;
      state.hitMarker.visible = false;
      return;
    }
    const hit = this.vrRaycast(state);
    state.hoverId = hit?.id ?? null;
    if (this.playMode) {
      const info = hit ? this.interactables.get(hit.id) : undefined;
      const aimable = info && info.method !== "proximity" && hit && hit.distance <= info.maxDistance ? info : null;
      const aimId = aimable?.objectId ?? null;
      if (aimId !== this.vrHoverInteractId) {
        this.vrHoverInteractId = aimId;
        this.cb.onInteractHover(aimable);
        if (aimable) {
          this.showVrToast(
            aimable.method === "click" ? `${aimable.label} — gâchette pour interagir` : aimable.label,
            2400,
          );
        }
      }
    }
    const grabbingThis = this.vrGrab?.controllerIndex === state.index;
    const length = hit ? Math.max(hit.distance, 0.05) : 10;
    state.ray.scale.z = length;
    state.rayMaterial.opacity = hit || grabbingThis ? 0.95 : 0.55;
    if (hit) {
      state.hitMarker.position.copy(hit.point);
      const s = THREE.MathUtils.clamp(hit.distance * 0.035, 0.6, 2.2);
      state.hitMarker.scale.setScalar(s);
      state.hitMarker.visible = true;
    } else {
      state.hitMarker.visible = false;
    }
  }

  private onVrSelect(state: VrControllerState) {
    if (!this.vrSessionActive) return;
    if (this.vrRayHitsHelp(state)) {
      this.vrHelpPinned = false;
      this.vrHelpUntil = 0;
      this.vrHelpPanel.mesh.visible = false;
      this.showVrToast("Aide masquée — clic stick droit pour la rouvrir");
      return;
    }
    if (this.vrGrab) {
      this.showVrToast("Relâche le grip avant de changer de sélection");
      return;
    }
    const hit = this.vrRaycast(state);
    if (this.playMode && hit) {
      const info = this.interactables.get(hit.id);
      if (info && info.method === "click" && hit.distance <= info.maxDistance && !this.paused) {
        this.cb.onInteract(info.objectId, "gâchette VR");
        this.showVrToast(info.label, 1600);
        return;
      }
    }
    if (this.spectator) {
      this.showVrToast("Spectateur : édition désactivée sur téléphone", 1800);
      return;
    }
    this.cb.onSelect(hit?.id ?? null);
    this.showVrToast(hit ? "Objet sélectionné — grip pour le saisir" : "Sélection effacée", 1800);
  }

  // ---- Saisie VR (grip) ----
  private emitGroupTransform(group: THREE.Group, commit: boolean) {
    const t = this.readUnityTransform(group);
    this.cb.onTransform(group.userData.goId as string, t.pos, t.rot, t.scale, commit);
    this.refreshSelectionBox(group);
  }

  private onVrGrabStart(state: VrControllerState) {
    if (!this.vrSessionActive || this.vrGrab || this.spectator) return;
    if (this.vrRayHitsHelp(state)) return;
    const hit = this.vrRaycast(state);
    if (!hit) {
      this.showVrToast("Grip : vise un objet pour le saisir", 2000);
      return;
    }
    this.cb.onSelect(hit.id);
    state.grip.updateWorldMatrix(true, false);
    hit.group.updateWorldMatrix(true, false);
    const relative = state.grip.matrixWorld.clone().invert().multiply(hit.group.matrixWorld);
    this.vrGrab = {
      controllerIndex: state.index,
      id: hit.id,
      group: hit.group,
      relative,
      startPos: hit.group.position.clone(),
      startQuat: hit.group.quaternion.clone(),
      lastEmit: performance.now(),
    };
    // Premier émission non-commit : l'app fige le snapshot pré-saisie pour
    // l'undo, exactement comme le début d'un drag gizmo bureau.
    this.emitGroupTransform(hit.group, false);
    this.showVrToast("Objet saisi — déplace la main, relâche le grip pour poser", 2200);
  }

  private applyVrGrab() {
    const grab = this.vrGrab;
    if (!grab) return;
    const state = this.vrControllers[grab.controllerIndex];
    if (!state || this.objects.get(grab.id) !== grab.group) {
      // Objet supprimé (localement ou à distance) pendant la saisie.
      this.vrGrab = null;
      this.cb.onTransformCancel();
      this.showVrToast("Saisie annulée : objet supprimé");
      return;
    }
    state.grip.updateWorldMatrix(true, false);
    const desiredWorld = state.grip.matrixWorld.clone().multiply(grab.relative);
    const parent = grab.group.parent;
    let local = desiredWorld;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      local = parent.matrixWorld.clone().invert().multiply(desiredWorld);
    }
    local.decompose(grab.group.position, grab.group.quaternion, grab.group.scale);
    grab.group.updateMatrixWorld(true);
    this.refreshSelectionBox(grab.group);
    const now = performance.now();
    if (now - grab.lastEmit >= 60) {
      grab.lastEmit = now;
      this.emitGroupTransform(grab.group, false);
    }
  }

  private finishVrGrab(commit: boolean) {
    const grab = this.vrGrab;
    if (!grab) return;
    if (commit && this.objects.get(grab.id) === grab.group) {
      this.applyVrGrab();
      const moved = grab.group.position.distanceTo(grab.startPos) > 0.001
        || grab.group.quaternion.angleTo(grab.startQuat) > 0.002;
      this.vrGrab = null;
      if (moved) {
        this.emitGroupTransform(grab.group, true);
        this.showVrToast("Objet posé", 1600);
      } else {
        this.cb.onTransformCancel();
      }
      return;
    }
    this.vrGrab = null;
    this.cb.onTransformCancel();
  }

  private onVrGrabEnd(state: VrControllerState) {
    if (this.vrGrab?.controllerIndex === state.index) this.finishVrGrab(true);
  }

  // ---- Locomotion + boutons VR ----
  private vrControllerFor(hand: VrHand): VrControllerState | undefined {
    return this.vrControllers.find((c) => c.source && c.handedness === hand)
      ?? this.vrControllers.find((c) => c.source && c.handedness === "none" && c.index === (hand === "left" ? 0 : 1));
  }

  private rotateRigAroundHead(angle: number) {
    const head = this.vrHeadPose().pos;
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const offset = this.rig.position.clone().sub(head).applyQuaternion(rotation);
    this.rig.position.copy(head).add(offset);
    this.rig.quaternion.premultiply(rotation);
    this.rig.updateMatrixWorld(true);
  }

  private updateVrLocomotion(dt: number) {
    const left = this.vrControllerFor("left");
    const right = this.vrControllerFor("right");
    const head = this.vrHeadPose();
    const forward = head.forward.clone();
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();
    const rightVec = new THREE.Vector3(-forward.z, 0, forward.x);

    const leftPad = left?.source?.gamepad;
    if (leftPad) {
      const x = applyDeadzone(leftPad.axes[2] ?? 0);
      const y = applyDeadzone(leftPad.axes[3] ?? 0);
      if (x !== 0 || y !== 0) {
        // Stick avant (y = -1) = avancer dans la direction du regard.
        const move = forward.multiplyScalar(-y).add(rightVec.multiplyScalar(x));
        if (move.lengthSq() > 1) move.normalize();
        this.rig.position.add(move.multiplyScalar(2.4 * dt));
        const horizontal = Math.hypot(this.rig.position.x, this.rig.position.z);
        if (horizontal > 90) {
          const scale = 90 / horizontal;
          this.rig.position.x *= scale;
          this.rig.position.z *= scale;
        }
      }
    }

    const rightPad = right?.source?.gamepad;
    if (right && rightPad) {
      const x = rightPad.axes[2] ?? 0;
      const y = rightPad.axes[3] ?? 0;
      // Snap turn cranté : un cran de 30° par poussée franche, réarmé quand
      // le stick revient près du centre. Pas de rotation continue = pas de
      // nausée forcée.
      if (Math.abs(x) < 0.35) right.snapArmed = true;
      if (right.snapArmed && Math.abs(x) > 0.65 && Math.abs(x) >= Math.abs(y) * 0.8) {
        this.rotateRigAroundHead(x > 0 ? -Math.PI / 6 : Math.PI / 6);
        right.snapArmed = false;
      }
      // Hauteur : stick droit avant = monter, arrière = descendre.
      const vertical = applyDeadzone(-y, 0.22);
      if (vertical !== 0 && Math.abs(y) > Math.abs(x) * 0.65) {
        this.rig.position.y += vertical * 1.7 * dt;
        const floorY = THREE.MathUtils.clamp(this.vrFloorY(), -1, 40);
        this.rig.position.y = floorY + (this.vrReferenceFloor ? 0 : 1.6);
      }
    }
    this.rig.updateMatrixWorld(true);
  }

  private updateVrButtons() {
    for (const state of this.vrControllers) {
      const pad = state.source?.gamepad;
      if (!pad) { state.buttons = []; continue; }
      const pressed = (i: number) => pad.buttons[i]?.pressed === true;
      const was = (i: number) => state.buttons[i] === true;
      const hand: VrHand = state.handedness !== "none" ? state.handedness : state.index === 0 ? "left" : "right";

      // A / X (bouton 4) : dupliquer la sélection ou créer un cube devant soi.
      if (pressed(4) && !was(4) && !this.spectator) {
        if (this.vrGrab) {
          this.showVrToast("Relâche le grip avant de créer / dupliquer");
        } else {
          const head = this.vrHeadPose();
          const forward = head.forward.clone();
          forward.y = 0;
          if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
          forward.normalize();
          const pos = head.pos.clone().add(forward.multiplyScalar(1.5));
          pos.y = Math.max(0.5, head.pos.y - 0.25);
          // Position de création reconvertie en Unity pour App.tsx.
          this.cb.onVrPrimary(
            this.lastSelectedId, threePosToUnity([pos.x, pos.y, pos.z]),
          );
          this.showVrToast(this.lastSelectedId ? "Sélection dupliquée" : "Cube créé devant toi");
        }
      }
      // B / Y (bouton 5) : supprimer la sélection (undo : clic stick gauche).
      if (pressed(5) && !was(5) && !this.spectator) {
        if (this.vrGrab) {
          this.showVrToast("Relâche le grip avant de supprimer");
        } else if (this.lastSelectedId) {
          this.cb.onVrDelete(this.lastSelectedId);
          this.showVrToast("Sélection supprimée — clic stick gauche : undo", 3200);
        } else {
          this.showVrToast("Rien à supprimer : sélectionne d'abord un objet");
        }
      }
      // Clic stick (bouton 3) : gauche = undo, droite = aide.
      if (pressed(3) && !was(3)) {
        if (hand === "left") {
          if (this.spectator) {
            // Spectateur : pas d'undo.
          } else if (this.vrGrab) {
            this.showVrToast("Relâche le grip avant l'undo");
          } else {
            this.cb.onVrUndo();
            this.showVrToast("Undo");
          }
        } else if (this.vrHelpPanel.mesh.visible) {
          this.vrHelpPinned = false;
          this.vrHelpUntil = 0;
          this.vrHelpPanel.mesh.visible = false;
          this.showVrToast("Aide masquée");
        } else {
          this.vrHelpPinned = true;
          this.vrHelpPanel.mesh.visible = true;
        }
      }
      state.buttons = pad.buttons.map((b) => b.pressed);
    }
  }

  private updateVr(dt: number) {
    const now = performance.now();
    if (!this.vrHelpPinned && this.vrHelpPanel.mesh.visible && now > this.vrHelpUntil) {
      this.vrHelpPanel.mesh.visible = false;
    }
    if (this.vrToastPanel.mesh.visible && now > this.vrToastUntil) {
      this.vrToastPanel.mesh.visible = false;
    }
    if (!this.vrNoControllerWarned && now - this.vrStartedAt > 3000
      && !this.vrControllers.some((c) => c.source?.targetRayMode === "tracked-pointer")) {
      this.vrNoControllerWarned = true;
      this.cb.onLog("VR : aucune manette détectée pour l'instant. Réveille les deux manettes Quest (bouton Meta / appui sur une touche) : les rayons apparaîtront dès leur connexion.", "warning");
      this.showVrToast("Aucune manette détectée — réveille les manettes Quest", 4200);
    }
    this.updateVrLocomotion(dt);
    this.updateVrButtons();
    if (this.vrGrab) this.applyVrGrab();
    for (const state of this.vrControllers) this.updateVrHover(state);
    const head = this.vrHeadPose();
    this.playerPos.copy(head.pos);
    this.playerYaw = Math.atan2(-head.forward.x, -head.forward.z);
  }

  startPlay(spawn: Vec3) {
    this.playMode = true;
    // Play/Game = perspective toujours ; le mode orthographique de la
    // vue Scene (boussole) est conservé et restauré au Stop.
    this.applyActiveCamera();
    this.gizmo.detach();
    this.drag = null;
    this.rightHeld = false;
    // Spawn Unity -> joueur Three.js ; yaw 0 = face -Z Three.js =
    // avant Unity +Z depuis le spawn (ADR-0041).
    const spawnThree = unityPosToThree(spawn);
    this.playerPos.set(spawnThree[0], Math.max(spawn[1], 0) + 1.6, spawnThree[2]);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.velY = 0;
    if (this.vrSessionActive) {
      this.placeVrRig(
        new THREE.Vector3(spawnThree[0], Math.max(spawn[1], 0), spawnThree[2]),
        this.playerYaw,
      );
    }
  }
  stopPlay() {
    this.playMode = false;
    this.interactables = new Map();
    this.playClick = null;
    if (this.hoverInteractId || this.vrHoverInteractId) {
      this.hoverInteractId = null;
      this.vrHoverInteractId = null;
      this.cb.onInteractHover(null);
    }
    if (this.vrSessionActive) return; // la caméra bureau sera restaurée à la sortie VR
    this.camera.position.set(6, 5, 8);
    this.camTarget.set(0, 0.6, 0);
    this.camUpHint.set(0, 1, 0);
    this.lookAtTarget();
    // Restaure l'orthographique si la boussole l'avait choisi.
    this.applyActiveCamera();
    this.lookAtTarget();
  }

  private tick = () => {
    if (this.disposed) return;
    // Resize appliqué ICI, dans la frame, juste avant le rendu : la
    // réallocation du buffer et le dessin sont présentés ensemble,
    // aucun buffer effacé ne clignote entre deux frames.
    this.applyPendingResize();
    this.frameCount += 1;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    try {
      // avatars : interpolation douce
      for (const avatar of this.avatars.values()) {
        const target = avatar.userData.target as THREE.Vector3 | undefined;
        if (target) avatar.position.lerp(target, 0.25);
        const ty = avatar.userData.targetYaw as number | undefined;
        if (typeof ty === "number") avatar.rotation.y += (ty - avatar.rotation.y) * 0.25;
      }
      if (this.vrSessionActive) this.updateVr(dt);
      if (this.playMode && !this.paused) {
        this.physicsStep?.(dt);
        // Visée Play rafraîchie même souris immobile (déplacement WASD).
        if (now - this.lastHoverCheck > 120) {
          this.lastHoverCheck = now;
          this.updatePlayHover();
        }
        // En VR, la locomotion vient des manettes (updateVr), pas du clavier.
        if (!this.vrSessionActive) this.movePlayer(dt);
      }
      if (!this.playMode && this.rightHeld && !this.vrSessionActive) this.flyCamera(dt);
      // Frustum ortho aligné sur la distance courante (zoom/pan/vol).
      if (this.camera === this.orthoCamera) this.syncOrthoFrustum();
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      this.cb.onLog(`Erreur rendu : ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  };

  private flyCamera(dt: number) {
    const speed = (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 14 : 6) * dt;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
    const move = new THREE.Vector3();
    // Codes physiques (position WASD) : sur AZERTY ça donne ZQSD + A bas / E haut, comme Unity.
    if (this.keys.has("KeyW")) move.add(forward);
    if (this.keys.has("KeyS")) move.sub(forward);
    if (this.keys.has("KeyD")) move.add(right);
    if (this.keys.has("KeyA")) move.sub(right);
    if (this.keys.has("KeyE")) move.y += 1;
    if (this.keys.has("KeyQ")) move.y -= 1;
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      this.camera.position.add(move);
      this.camTarget.add(move);
    }
  }

  private movePlayer(dt: number) {
    const speed = (this.keys.has("ShiftLeft") ? 7 : 3.6) * dt;
    const sin = Math.sin(this.playerYaw), cos = Math.cos(this.playerYaw);
    const move = new THREE.Vector3();
    if (this.keys.has("KeyW") || this.keys.has("KeyZ") || this.keys.has("ArrowUp")) move.add(new THREE.Vector3(-sin, 0, -cos));
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) move.add(new THREE.Vector3(sin, 0, cos));
    if (this.keys.has("KeyA") || this.keys.has("KeyQ") || this.keys.has("ArrowLeft")) move.add(new THREE.Vector3(-cos, 0, sin));
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) move.add(new THREE.Vector3(cos, 0, -sin));
    // Joystick tactile (Play mobile) : avance/strafe analogiques.
    if (this.touchMove.z !== 0) move.add(new THREE.Vector3(-sin, 0, -cos).multiplyScalar(this.touchMove.z));
    if (this.touchMove.x !== 0) move.add(new THREE.Vector3(cos, 0, -sin).multiplyScalar(this.touchMove.x));
    if (move.lengthSq() > 1) move.normalize();
    if (move.lengthSq() > 0) this.playerPos.add(move.multiplyScalar(speed));
    if (this.keys.has("ArrowLeft")) this.playerYaw += dt * 1.8;
    if (this.keys.has("ArrowRight")) this.playerYaw -= dt * 1.8;
    // gravité simple jusqu'au sol (yeux à 1,6 m)
    this.velY -= 9.81 * dt;
    this.playerPos.y += this.velY * dt;
    if (this.playerPos.y <= 1.6) { this.playerPos.y = 1.6; this.velY = 0; }
    if (this.keys.has("Space") && this.playerPos.y <= 1.61) this.velY = 4.2;
    if (!this.renderer.xr.isPresenting) {
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0, "YXZ");
    }
  }

  lookDelta(dx: number, dy: number) {
    if (!this.playMode) return;
    this.playerYaw -= dx * 0.0035;
    this.playerPitch = Math.max(-1.4, Math.min(1.4, this.playerPitch - dy * 0.0035));
  }

  /** Position joueur en coordonnées Unity (scripts Play, ADR-0041). */
  playerPositionUnity(): Vec3 {
    return threePosToUnity([this.playerPos.x, this.playerPos.y, this.playerPos.z]);
  }

  /** Téléportation joueur depuis des coordonnées Unity (scripts Play). */
  teleportPlayerUnity(pos: Vec3) {
    const posThree = unityPosToThree(pos);
    this.playerPos.set(posThree[0], posThree[1], posThree[2]);
  }

  /**
   * Présence locale en coordonnées Unity (pos + cap depuis +Z vers
   * +X) pour le réseau : les autres clients la reconvertissent au
   * rendu de l'avatar (syncAvatars), jamais de Three.js sur le fil.
   */
  editorPresence(): { pos: Vec3; yaw: number } {
    if (this.vrSessionActive) {
      const head = this.vrHeadPose();
      this.playerPos.copy(head.pos);
      this.playerYaw = Math.atan2(-head.forward.x, -head.forward.z);
      return {
        pos: threePosToUnity([head.pos.x, head.pos.y, head.pos.z]),
        yaw: threeYawRadToUnity(this.playerYaw),
      };
    }
    if (this.playMode) {
      return {
        pos: this.playerPositionUnity(),
        yaw: threeYawRadToUnity(this.playerYaw),
      };
    }
    const t = this.camTarget;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const dirUnity = threeDirToUnity([dir.x, dir.y, dir.z]);
    return {
      pos: threePosToUnity([t.x, Math.max(t.y, 0.4) + 1.2, t.z]),
      yaw: Math.atan2(dirUnity[0], dirUnity[2]),
    };
  }

  /**
   * Demande de resize (ResizeObserver, sortie VR…) : enregistrée et
   * dédupliquée/coalescée par le gate, appliquée à la prochaine frame
   * dans tick() — jamais de setSize() immédiat hors frame, qui
   * effaçait le buffer présenté et faisait clignoter la vue.
   */
  resize() {
    if (this.disposed) return;
    this.resizeGate.request(
      this.container.clientWidth || 1,
      this.container.clientHeight || 1,
      window.devicePixelRatio || 1,
    );
  }

  private applyPendingResize() {
    const size = this.resizeGate.take();
    if (!size) return;
    // updateStyle=false : la taille CSS du canvas suit le conteneur
    // (100%), seuls le buffer et l'aspect changent — pas de relayout
    // qui redéclencherait le ResizeObserver en boucle.
    this.renderer.setPixelRatio(size.pixelRatio);
    this.renderer.setSize(size.width, size.height, false);
    this.viewportAspect = size.width / size.height;
    this.perspCamera.aspect = this.viewportAspect;
    this.perspCamera.updateProjectionMatrix();
    this.syncOrthoFrustum();
  }

  dispose() {
    this.disposed = true;
    this.unsubscribeImportedAssets?.();
    this.unsubscribeImportedAssets = null;
    this.renderer.xr.removeEventListener("sessionstart", this.onVrSessionStart);
    this.renderer.xr.removeEventListener("sessionend", this.onVrSessionEnd);
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
    window.removeEventListener("blur", this.onBlur);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
