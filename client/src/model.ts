// Modèle de scène façon Unity : GameObjects + Components, export .unity YAML
// (Force Text) + .meta + matériaux .mat + prefabs .prefab + métadonnées de
// projet (Blueprint ID, prefabs) + README d'import VRChat, import .unity
// texte / JSON de l'espace / projet zip (projectZip.ts), zip "stored" sans
// dépendance.
//
// Référence du projet (versions supportées par VRChat / Creator Companion,
// PAS Unity 6) : l'UX, l'export YAML et le README sont alignés dessus.
export const UNITY_REFERENCE_VERSION = "2022.3.22f1";
export const VRC_SDK_WORLDS_VERSION = "3.10.7";
export const UNITY_REFERENCE_LABEL = `Unity ${UNITY_REFERENCE_VERSION} · VRChat SDK Worlds ${VRC_SDK_WORLDS_VERSION}`;

import { compileScript, TS_TEMPLATE, type ScriptAsset } from "./udon";
import {
  BUILTIN_SHADER_GUID, customShaderAssetFileName, customShaderFileName, defaultMaterial,
  materialSourceGuids, normalizeCustomShaders, normalizeMaterial,
  normalizeMaterialSlot, shaderSpec, validateCustomShader,
  validateCustomShaderAsset,
  type CustomShaderAsset, type MaterialSettings, type MaterialSlotSettings,
} from "./shaders";
export type {
  CustomShaderAsset, MaterialSettings, MaterialSlotSettings,
} from "./shaders";
import {
  eulerDegFromQuatUnity, quatFromEulerDegUnity,
} from "./unityTransform";
import {
  decodeUnityYamlScalar, encodeUnityYamlScalar,
} from "./unityYaml";
import { unityMeshBounds } from "./unityMesh";
import { srgbHexToUnityMaterialRgb } from "./colorSpace";
import {
  normalizeSceneImportMeta, type SceneImportMeta,
} from "./importMeta";
export type { SceneImportMeta } from "./importMeta";
import type {
  TextHorizontalAlignment, TextOverflowMode, TextVerticalAlignment,
} from "./textLayout";
import {
  DEFAULT_FLOOR_TILING, DEFAULT_GROUND_COLOR, DEFAULT_GROUND_TEXTURE_FILE,
  DEFAULT_GROUND_TEXTURE_ID, DEFAULT_GROUND_TILING, defaultGroundPngBytes,
} from "./groundTexture";
export {
  DEFAULT_FLOOR_TILING, DEFAULT_GROUND_COLOR, DEFAULT_GROUND_TEXTURE_FILE,
  DEFAULT_GROUND_TEXTURE_ID, DEFAULT_GROUND_TEXTURE_LABEL, DEFAULT_GROUND_TILING,
} from "./groundTexture";
export type { ScriptAsset, ScriptLanguage } from "./udon";

export type Kind =
  | "empty" | "cube" | "sphere" | "capsule" | "cylinder" | "plane" | "quad"
  | "dirLight" | "pointLight" | "spotLight" | "camera" | "spawn"
  | "mirror" | "video" | "portal" | "pedestal" | "chair"
  // Prêts à poser (géométrie simple + composants préconfigurés, voir
  // READY_TO_PLACE_GROUPS et makeObject) :
  | "interactButton" | "door" | "teleportPad" | "teleportDestination"
  | "respawnZone" | "launchPad" | "movingPlatform" | "pickupProp"
  | "objectPoolSpawner" | "textPanel" | "billboardSign" | "imageFrame"
  | "urlInputPanel" | "bigVideoScreen" | "audioZone" | "placementZoneBox"
  | "sofa" | "bed" | "table" | "stairs" | "wall" | "floor" | "ceiling"
  | "ramp" | "barrier" | "decorativeLight"
  // Prêts à poser UI (Canvas World Space > éléments, voir makeReadyObjects) :
  | "uiCanvas" | "uiPanel" | "uiButton" | "uiToggle" | "uiSlider"
  | "uiInputField" | "uiText" | "uiImage" | "uiScrollView" | "uiDropdown";

export type PlacementPermission = "Unaffected" | "BlockHere" | "OnlyAllowHere";
export type ContactShape = "Sphere" | "Capsule" | "Box";
export type ConstraintType = "Position" | "Rotation" | "Scale" | "Parent" | "Aim" | "LookAt";
export type BillboardFacing = "Back" | "Forward" | "Up" | "Down" | "Left" | "Right";

// Composants attachables à TOUT objet (menu Component / Add Component).
// Noms vérifiés dans la documentation SDK Worlds (Scene Components,
// Common Components, PlayerObject, External URLs) : seuls de vrais
// composants y figurent. Écartés à dessein, car ce ne sont pas des
// composants à poser : VRCImageDownloader / VRCStringDownloader,
// VRCGraphics et VRCJSON (classes d'API Udon), VRC Animator Play Audio /
// Layer Control / Tracking Control / Locomotion Control (state behaviours
// d'avatar, pas de world), Network ID (attribué par l'utilitaire SDK dans
// Unity, pas un composant). Voir docs/utilisateur/objets-composants.md.
export interface VrcComponents {
  sceneDescriptor: { enabled: boolean; capacity: number; respawnHeight: number };
  objectSync: boolean;
  pickup: { enabled: boolean; proximity: number; orientation: "Any" | "Grip" | "Gun" };
  station: boolean;
  mirror: boolean;
  videoPlayer: boolean;
  portalMarker: boolean;
  audioSource: boolean;
  spatialAudio: boolean;
  avatarPedestal: boolean;
  uiShape: boolean;
  udonBehaviour: boolean;
  // --- SDK Worlds : réseau / persistance / contenu distant ---
  objectPool: { enabled: boolean; poolSize: number };
  playerObject: boolean;
  enablePersistence: boolean;
  urlInputField: boolean;
  placementZone: {
    enabled: boolean;
    portals: PlacementPermission; stickers: PlacementPermission;
    sharingPedestals: PlacementPermission; attachedItems: PlacementPermission;
  };
  billboard: { enabled: boolean; facing: BillboardFacing; allowTilt: boolean; smoothing: number };
  velocityTracker: boolean;
  cameraDolly: boolean;
  // --- Dynamics (worlds + avatars) : PhysBones, Contacts, Constraints ---
  physBone: {
    enabled: boolean; pull: number; spring: number; gravity: number;
    allowGrabbing: boolean; allowCollision: boolean;
  };
  physBoneCollider: { enabled: boolean; shape: ContactShape; radius: number; height: number };
  physBoneRoot: boolean;
  contactSender: { enabled: boolean; shape: ContactShape; radius: number; tags: string };
  contactReceiver: { enabled: boolean; shape: ContactShape; radius: number; tags: string };
  constraint: { enabled: boolean; type: ConstraintType; weight: number };
  // --- Unity (allowlistés en world) ---
  canvas: boolean;
  textMeshPro: {
    enabled: boolean; text: string; fontSize: number;
    // m_isOrthographic TMP (ADR-0053) : vrai = TextMeshProUGUI en
    // Canvas (fontSize en unités du rect, ex. 44 dans un Canvas
    // 900×260), faux = TextMeshPro 3D hors Canvas, dont le maillage
    // de texte est échelonné par fontSize × 0,1 (facteur TMP
    // « non orthographique ») : un libellé de bouton fontSize 0,32
    // vaut un em de 0,032 m, pas 0,32 m — sans ce champ l'aperçu
    // rendait le texte 10× trop grand sur son bouton.
    orthographic: boolean;
    // Alignement/auto-size/débordement TMP (ADR-0044) : sans eux la
    // pancarte d'arche sortait décalée/tronquée dans l'aperçu.
    alignment: TextHorizontalAlignment;
    verticalAlignment: TextVerticalAlignment;
    autoSizing: boolean; fontSizeMin: number; fontSizeMax: number;
    overflowMode: TextOverflowMode; color: string;
  };
  animator: { enabled: boolean; controller: string };
  particleSystem: { enabled: boolean; rate: number; maxParticles: number };
  // --- UI Unity (Canvas World Space, interactif via VRC UI Shape) ---
  canvasScaler: {
    enabled: boolean;
    uiScaleMode: "ConstantPixelSize" | "ScaleWithScreenSize" | "ConstantPhysicalSize";
    scaleFactor: number; referenceWidth: number; referenceHeight: number;
  };
  graphicRaycaster: boolean;
  uiButton: { enabled: boolean; text: string; interactable: boolean; normalColor: string };
  uiToggle: { enabled: boolean; label: string; isOn: boolean; interactable: boolean };
  uiSlider: {
    enabled: boolean; minValue: number; maxValue: number; value: number;
    wholeNumbers: boolean; interactable: boolean;
  };
  uiInputField: {
    enabled: boolean; placeholder: string; text: string;
    characterLimit: number; interactable: boolean;
  };
  uiText: {
    enabled: boolean; text: string; fontSize: number;
    alignment: "Left" | "Center" | "Right";
    verticalAlignment: TextVerticalAlignment;
    overflowMode: TextOverflowMode; color: string;
  };
  uiImage: { enabled: boolean; color: string; preserveAspect: boolean; raycastTarget: boolean };
  layoutGroup: {
    enabled: boolean; type: "Horizontal" | "Vertical" | "Grid";
    spacing: number; padding: number;
  };
  contentSizeFitter: {
    enabled: boolean;
    horizontalFit: "Unconstrained" | "MinSize" | "PreferredSize";
    verticalFit: "Unconstrained" | "MinSize" | "PreferredSize";
  };
  scrollRect: {
    enabled: boolean; horizontal: boolean; vertical: boolean;
    movementType: "Unrestricted" | "Elastic" | "Clamped"; scrollSensitivity: number;
  };
  uiDropdown: { enabled: boolean; options: string; value: number; interactable: boolean };
}
export const defaultVrc = (): VrcComponents => ({
  sceneDescriptor: { enabled: false, capacity: 16, respawnHeight: -10 },
  objectSync: false,
  pickup: { enabled: false, proximity: 0.2, orientation: "Any" },
  station: false, mirror: false, videoPlayer: false, portalMarker: false,
  audioSource: false, spatialAudio: false, avatarPedestal: false,
  uiShape: false, udonBehaviour: false,
  objectPool: { enabled: false, poolSize: 8 },
  playerObject: false, enablePersistence: false, urlInputField: false,
  placementZone: {
    enabled: false, portals: "BlockHere", stickers: "BlockHere",
    sharingPedestals: "Unaffected", attachedItems: "Unaffected",
  },
  billboard: { enabled: false, facing: "Back", allowTilt: false, smoothing: 0 },
  velocityTracker: false, cameraDolly: false,
  physBone: { enabled: false, pull: 0.2, spring: 0.2, gravity: 0, allowGrabbing: true, allowCollision: true },
  physBoneCollider: { enabled: false, shape: "Sphere", radius: 0.25, height: 0.5 },
  physBoneRoot: false,
  contactSender: { enabled: false, shape: "Sphere", radius: 0.25, tags: "Hand" },
  contactReceiver: { enabled: false, shape: "Sphere", radius: 0.25, tags: "Hand" },
  constraint: { enabled: false, type: "Position", weight: 1 },
  canvas: false,
  textMeshPro: {
    // Défaut orthographique : les panneaux créés dans l'éditeur sont
    // des Canvas World Space ; l'import pose la vraie valeur Unity.
    enabled: false, text: "Texte", fontSize: 1, orthographic: true,
    alignment: "Center",
    verticalAlignment: "Middle", autoSizing: false, fontSizeMin: 0,
    fontSizeMax: 0, overflowMode: "Overflow", color: "#ffffff",
  },
  animator: { enabled: false, controller: "" },
  particleSystem: { enabled: false, rate: 20, maxParticles: 200 },
  canvasScaler: {
    enabled: false, uiScaleMode: "ScaleWithScreenSize",
    scaleFactor: 1, referenceWidth: 1920, referenceHeight: 1080,
  },
  graphicRaycaster: false,
  uiButton: { enabled: false, text: "Bouton", interactable: true, normalColor: "#2c5d8a" },
  uiToggle: { enabled: false, label: "Option", isOn: false, interactable: true },
  uiSlider: { enabled: false, minValue: 0, maxValue: 1, value: 0.5, wholeNumbers: false, interactable: true },
  uiInputField: { enabled: false, placeholder: "Saisir un texte…", text: "", characterLimit: 0, interactable: true },
  uiText: {
    enabled: false, text: "Texte UI", fontSize: 24, alignment: "Center",
    verticalAlignment: "Middle", overflowMode: "Overflow", color: "#ffffff",
  },
  uiImage: { enabled: false, color: "#ffffff", preserveAspect: false, raycastTarget: true },
  layoutGroup: { enabled: false, type: "Vertical", spacing: 8, padding: 12 },
  contentSizeFitter: { enabled: false, horizontalFit: "PreferredSize", verticalFit: "PreferredSize" },
  scrollRect: { enabled: false, horizontal: false, vertical: true, movementType: "Elastic", scrollSensitivity: 20 },
  uiDropdown: { enabled: false, options: "Option A, Option B, Option C", value: 0, interactable: true },
});

// Fusion défensive : un projet ancien (JSON, room, prefab) sans les
// nouveaux champs reçoit les défauts, champ par champ.
export function normalizeVrc(raw: unknown): VrcComponents {
  const base = defaultVrc();
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<VrcComponents>;
  const merge = <T extends object>(def: T, val: unknown): T =>
    val && typeof val === "object" ? { ...def, ...(val as Partial<T>) } : def;
  return {
    ...base, ...o,
    sceneDescriptor: merge(base.sceneDescriptor, o.sceneDescriptor),
    pickup: merge(base.pickup, o.pickup),
    objectPool: merge(base.objectPool, o.objectPool),
    placementZone: merge(base.placementZone, o.placementZone),
    billboard: merge(base.billboard, o.billboard),
    physBone: merge(base.physBone, o.physBone),
    physBoneCollider: merge(base.physBoneCollider, o.physBoneCollider),
    contactSender: merge(base.contactSender, o.contactSender),
    contactReceiver: merge(base.contactReceiver, o.contactReceiver),
    constraint: merge(base.constraint, o.constraint),
    textMeshPro: merge(base.textMeshPro, o.textMeshPro),
    animator: merge(base.animator, o.animator),
    particleSystem: merge(base.particleSystem, o.particleSystem),
    canvasScaler: merge(base.canvasScaler, o.canvasScaler),
    uiButton: merge(base.uiButton, o.uiButton),
    uiToggle: merge(base.uiToggle, o.uiToggle),
    uiSlider: merge(base.uiSlider, o.uiSlider),
    uiInputField: merge(base.uiInputField, o.uiInputField),
    uiText: merge(base.uiText, o.uiText),
    uiImage: merge(base.uiImage, o.uiImage),
    layoutGroup: merge(base.layoutGroup, o.layoutGroup),
    contentSizeFitter: merge(base.contentSizeFitter, o.contentSizeFitter),
    scrollRect: merge(base.scrollRect, o.scrollRect),
    uiDropdown: merge(base.uiDropdown, o.uiDropdown),
  };
}

// ---------- Catalogue des composants (source unique) ----------
// Menus Component / Add Component, sections Inspector, placeholders
// d'export et outil WebMCP set_vrc_component lisent tous ce catalogue :
// ajouter un composant = une entrée ici + son champ dans VrcComponents.
export type VrcComponentKey = keyof VrcComponents;
export interface VrcFieldSpec {
  key: string; label: string;
  type: "number" | "boolean" | "select" | "text";
  options?: readonly string[]; step?: number; min?: number; max?: number;
}
export interface VrcComponentSpec {
  key: VrcComponentKey;
  label: string; // libellé menu + Inspector
  group: "VRChat SDK Worlds" | "Dynamics (PhysBones / Contacts / Constraints)" | "UI (Unity + VRChat)" | "Unity";
  description: string; // aide Inspector (français)
  exportName: string; // nom du composant à brancher dans Unity
  exportNote: string; // consigne reportée dans le placeholder
  fields: VrcFieldSpec[];
}
const PERMISSIONS = ["Unaffected", "BlockHere", "OnlyAllowHere"] as const;
const SHAPES = ["Sphere", "Capsule", "Box"] as const;
export const VRC_COMPONENT_CATALOG: VrcComponentSpec[] = [
  { key: "sceneDescriptor", label: "VRC Scene Descriptor", group: "VRChat SDK Worlds",
    description: "Décrit le monde VRChat (obligatoire, un seul par scène). Il est porté par le prefab VRCWorld, qui définit aussi le spawn.",
    exportName: "VRC_SceneDescriptor",
    exportNote: "Porté par le prefab VRCWorld (Packages > VRChat SDK - Worlds > Samples > UdonExampleScene > Prefabs > VRCWorld.prefab) : vérifier Spawns / Capacity / Respawn Height, ne pas ajouter un second descriptor à la main.",
    fields: [
      { key: "capacity", label: "Capacity", type: "number", step: 1, min: 1 },
      { key: "respawnHeight", label: "Respawn Y", type: "number", step: 1 },
    ] },
  { key: "objectSync", label: "VRC Object Sync", group: "VRChat SDK Worlds",
    description: "Synchronise position/rotation de ce GameObject entre joueurs.",
    exportName: "VRC_ObjectSync", exportNote: "Synchronise position/rotation entre joueurs.", fields: [] },
  { key: "pickup", label: "VRC Pickup", group: "VRChat SDK Worlds",
    description: "Objet ramassable. Requiert VRC Object Sync + Rigidbody + Collider.",
    exportName: "VRC_Pickup",
    exportNote: "Nécessite aussi VRC_ObjectSync + Rigidbody + Collider dans Unity.",
    fields: [
      { key: "proximity", label: "Proximity", type: "number", step: 0.05, min: 0 },
      { key: "orientation", label: "Orientation", type: "select", options: ["Any", "Grip", "Gun"] },
    ] },
  { key: "station", label: "VRC Station", group: "VRChat SDK Worlds",
    description: "Station assise (chaise, canapé, lit) : Player Mobility / Enter-Exit à régler dans Unity.",
    exportName: "VRC_Station", exportNote: "Régler Player Mobility / Enter-Exit dans Unity.", fields: [] },
  { key: "mirror", label: "VRC Mirror Reflection", group: "VRChat SDK Worlds",
    description: "Miroir VRChat (layer MirrorReflection, Reflect Layers à régler dans Unity).",
    exportName: "VRC_MirrorReflection", exportNote: "Layer MirrorReflection, Reflect Layers à régler dans Unity.", fields: [] },
  { key: "videoPlayer", label: "VRC Video Player / ProTV", group: "VRChat SDK Worlds",
    description: "Écran vidéo : importer ProTV (ou le VRC Video Player du SDK) dans Unity et brancher l'écran.",
    exportName: "VRC_VideoPlayer / ProTV (placeholder)",
    exportNote: "Importer ProTV (ou VRC Video Player du SDK) dans Unity et brancher l'écran.", fields: [] },
  { key: "portalMarker", label: "VRC Portal Marker", group: "VRChat SDK Worlds",
    description: "Portail vers un autre monde : World ID à renseigner dans Unity.",
    exportName: "VRC_PortalMarker", exportNote: "Renseigner le World ID dans Unity.", fields: [] },
  { key: "audioSource", label: "VRC Audio Source", group: "VRChat SDK Worlds",
    description: "Source audio VRChat (AudioSource Unity + spatialisation SDK).",
    exportName: "VRC_AudioSource", exportNote: "AudioSource Unity + spatialisation SDK.", fields: [] },
  { key: "spatialAudio", label: "VRC Spatial Audio Source", group: "VRChat SDK Worlds",
    description: "Audio spatialisé : Gain / Near / Far / Volumetric Radius à régler dans Unity.",
    exportName: "VRC_SpatialAudioSource", exportNote: "Gain / Near / Far / Volumetric Radius à régler dans Unity.", fields: [] },
  { key: "avatarPedestal", label: "VRC Avatar Pedestal", group: "VRChat SDK Worlds",
    description: "Piédestal d'avatar : Avatar ID (blueprint) à renseigner dans Unity.",
    exportName: "VRC_AvatarPedestal", exportNote: "Renseigner l'Avatar ID (blueprint) dans Unity.", fields: [] },
  { key: "uiShape", label: "VRC UI Shape", group: "VRChat SDK Worlds",
    description: "Rend un Canvas Unity interactif au laser VRChat.",
    exportName: "VRC_UIShape", exportNote: "Canvas Unity interactif au laser VRChat.", fields: [] },
  { key: "udonBehaviour", label: "Udon Behaviour (script .ts / .cs)", group: "VRChat SDK Worlds",
    description: "Programme Udon de l'objet : attache un script dans l'onglet Scripts.",
    exportName: "UdonBehaviour (placeholder)",
    exportNote: "Attacher un script .ts/.cs (onglet Scripts) ou créer le programme UdonSharp dans Unity.",
    fields: [] },
  { key: "objectPool", label: "VRC Object Pool", group: "VRChat SDK Worlds",
    description: "Pool d'objets réutilisables (VRCObjectPool) : les instances existent dans la scène, désactivées, et un script Udon les active/rend au pool. Pool Size = nombre d'instances à préparer dans Unity.",
    exportName: "VRC_ObjectPool (VRCObjectPool)",
    exportNote: "Créer les instances du pool dans la scène (désactivées), les référencer dans le composant, piloter TryToSpawn/Return via Udon.",
    fields: [{ key: "poolSize", label: "Pool Size", type: "number", step: 1, min: 1 }] },
  { key: "playerObject", label: "VRC Player Object", group: "VRChat SDK Worlds",
    description: "Template copié automatiquement pour chaque joueur qui rejoint (VRCPlayerObject) : inventaire, score, lampe… Le template est désactivé au runtime.",
    exportName: "VRC_PlayerObject (VRCPlayerObject)",
    exportNote: "Template copié par joueur ; retrouver les copies via Networking.GetPlayerObjects / FindComponentInPlayerObjects.",
    fields: [] },
  { key: "enablePersistence", label: "VRC Enable Persistence", group: "VRChat SDK Worlds",
    description: "Persiste les variables synchronisées de l'UdonBehaviour d'un PlayerObject entre visites (VRCEnablePersistence). Même GameObject que l'UdonBehaviour.",
    exportName: "VRC_EnablePersistence (VRCEnablePersistence)",
    exportNote: "À poser sur le même GameObject que l'UdonBehaviour du PlayerObject ; activer aussi la persistance dans le Scene Descriptor.",
    fields: [] },
  { key: "urlInputField", label: "VRC Url Input Field", group: "VRChat SDK Worlds",
    description: "Champ de saisie d'URL par le joueur (VRCUrlInputField, UI) : Udon lit un VRCUrl, jamais la chaîne brute. À combiner avec Canvas + VRC UI Shape.",
    exportName: "VRC_UrlInputField (VRCUrlInputField)",
    exportNote: "Champ UI sur Canvas + VRC UI Shape ; Udon lit GetUrl() (VRCUrl), la chaîne brute n'est pas exposée.",
    fields: [] },
  { key: "placementZone", label: "VRC Placement Zone", group: "VRChat SDK Worlds",
    description: "Boîte (taille = Scale de l'objet) contrôlant où les joueurs peuvent poser portails, stickers, sharing pedestals et objets attachés.",
    exportName: "VRC_PlacementZone",
    exportNote: "Boîte Center/Size dans Unity (ici : Scale de l'objet) ; Unaffected / Block Here / Only Allow Here par type de contenu.",
    fields: [
      { key: "portals", label: "Portals", type: "select", options: PERMISSIONS },
      { key: "stickers", label: "Stickers", type: "select", options: PERMISSIONS },
      { key: "sharingPedestals", label: "Sharing Pedestals", type: "select", options: PERMISSIONS },
      { key: "attachedItems", label: "Attached Items", type: "select", options: PERMISSIONS },
    ] },
  { key: "billboard", label: "VRC Billboard", group: "VRChat SDK Worlds",
    description: "Oriente l'objet vers le point de vue du joueur chaque frame (VRCBillboard) : panneaux, étiquettes, icônes.",
    exportName: "VRC_Billboard (VRCBillboard)",
    exportNote: "Add Component > VRChat > Worlds > VRC Billboard ; Facing Back (-Z) pour UI/texte, Forward (+Z) pour un modèle.",
    fields: [
      { key: "facing", label: "Facing", type: "select", options: ["Back", "Forward", "Up", "Down", "Left", "Right"] },
      { key: "allowTilt", label: "Allow Tilt", type: "boolean" },
      { key: "smoothing", label: "Smoothing Factor", type: "number", step: 0.05, min: 0, max: 1 },
    ] },
  { key: "velocityTracker", label: "VRC Velocity Tracker", group: "VRChat SDK Worlds",
    description: "Vitesse linéaire/angulaire lisible depuis Udon (VRCVelocityTracker.GetLinearVelocity…), sans boucle Update maison.",
    exportName: "VRC_VelocityTracker (VRCVelocityTracker)",
    exportNote: "Udon lit GetLinearVelocity / GetAngularVelocity (et variantes Fixed) ; zéro si le composant est désactivé.",
    fields: [] },
  { key: "cameraDolly", label: "VRC Camera Dolly", group: "VRChat SDK Worlds",
    description: "Animations de caméra dolly appliquées à la caméra utilisateur VRChat (cinématiques, visites guidées).",
    exportName: "VRC_CameraDolly",
    exportNote: "Brancher l'animation de dolly dans Unity (Animator + chemin de caméra).",
    fields: [] },
  { key: "physBone", label: "VRC Phys Bone", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Physique secondaire sur une chaîne d'os/transforms du monde (VRCPhysBone) : drapeaux, cordes, plantes. Limite monde : 1024 PhysBones + Colliders actifs.",
    exportName: "VRC_PhysBone (VRCPhysBone)",
    exportNote: "Régler Root Transform et la chaîne dans Unity ; Pull/Spring/Gravity reportés ci-dessous.",
    fields: [
      { key: "pull", label: "Pull", type: "number", step: 0.05, min: 0, max: 1 },
      { key: "spring", label: "Spring", type: "number", step: 0.05, min: 0, max: 1 },
      { key: "gravity", label: "Gravity", type: "number", step: 0.05, min: -1, max: 1 },
      { key: "allowGrabbing", label: "Allow Grabbing", type: "boolean" },
      { key: "allowCollision", label: "Allow Collision", type: "boolean" },
    ] },
  { key: "physBoneCollider", label: "VRC Phys Bone Collider", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Forme de collision contre laquelle les PhysBones rebondissent (VRCPhysBoneCollider).",
    exportName: "VRC_PhysBoneCollider (VRCPhysBoneCollider)",
    exportNote: "Shape/Radius/Height à reporter dans Unity ; compte dans la limite des 1024.",
    fields: [
      { key: "shape", label: "Shape Type", type: "select", options: SHAPES },
      { key: "radius", label: "Radius", type: "number", step: 0.05, min: 0 },
      { key: "height", label: "Height", type: "number", step: 0.05, min: 0 },
    ] },
  { key: "physBoneRoot", label: "VRC Phys Bone Root", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Transform racine d'un ensemble de PhysBones (VRCPhysBoneRoot).",
    exportName: "VRC_PhysBoneRoot (VRCPhysBoneRoot)",
    exportNote: "Racine de la collection de PhysBones enfants.",
    fields: [] },
  { key: "contactSender", label: "VRC Contact Sender", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Volume détecté par les Contact Receivers (VRCContactSender). Tags de collision séparés par des virgules (16 max, sensibles à la casse, PascalCase conseillé). Rayon max 3 m.",
    exportName: "VRC_ContactSender (VRCContactSender)",
    exportNote: "Shape/Radius/Collision Tags à reporter ; en world, régler aussi Content Types (worlds/avatars/items).",
    fields: [
      { key: "shape", label: "Shape Type", type: "select", options: SHAPES },
      { key: "radius", label: "Radius", type: "number", step: 0.05, min: 0, max: 3 },
      { key: "tags", label: "Collision Tags", type: "text" },
    ] },
  { key: "contactReceiver", label: "VRC Contact Receiver", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Détecte les Contact Senders et déclenche OnContactEnter/Exit sur les UdonBehaviours du même objet (VRCContactReceiver). Tags séparés par des virgules. Rayon max 3 m.",
    exportName: "VRC_ContactReceiver (VRCContactReceiver)",
    exportNote: "Événements OnContactEnter/OnContactExit vers l'UdonBehaviour du même GameObject.",
    fields: [
      { key: "shape", label: "Shape Type", type: "select", options: SHAPES },
      { key: "radius", label: "Radius", type: "number", step: 0.05, min: 0, max: 3 },
      { key: "tags", label: "Collision Tags", type: "text" },
    ] },
  { key: "constraint", label: "VRC Constraint", group: "Dynamics (PhysBones / Contacts / Constraints)",
    description: "Constraint VRChat (remplace les constraints Unity) : Position, Rotation, Scale, Parent, Aim ou LookAt, sources à brancher dans Unity.",
    exportName: "VRC_Constraint (VRCPositionConstraint / VRCRotationConstraint / …)",
    exportNote: "Choisir le type exact dans Unity et brancher les Sources ; Weight reporté ci-dessous.",
    fields: [
      { key: "type", label: "Type", type: "select", options: ["Position", "Rotation", "Scale", "Parent", "Aim", "LookAt"] },
      { key: "weight", label: "Weight", type: "number", step: 0.05, min: 0, max: 1 },
    ] },
  { key: "canvas", label: "Canvas (World Space)", group: "UI (Unity + VRChat)",
    description: "Canvas Unity en World Space : panneaux, menus, champs URL. Ajoute VRC UI Shape pour l'interaction au laser.",
    exportName: "Canvas (Unity, World Space)",
    exportNote: "Canvas Render Mode = World Space ; Event Camera gérée par VRChat, VRC UI Shape pour le laser.",
    fields: [] },
  { key: "textMeshPro", label: "TextMesh Pro", group: "UI (Unity + VRChat)",
    description: "Texte haute qualité (TextMeshPro, allowlisté en world) : panneaux, enseignes, compteurs.",
    exportName: "TextMeshPro (Unity)",
    exportNote: "Texte, taille, orthographic (Canvas UI) ou 3D, alignement, auto-size et débordement reportés ; police à régler dans Unity. Hors Canvas (orthographic décoché), TMP échelonne le texte par fontSize × 0,1.",
    fields: [
      { key: "text", label: "Text", type: "text" },
      { key: "fontSize", label: "Font Size", type: "number", step: 0.1, min: 0 },
      { key: "orthographic", label: "Orthographic (Canvas UI)", type: "boolean" },
      { key: "alignment", label: "Alignment", type: "select", options: ["Left", "Center", "Right", "Justified"] },
      { key: "verticalAlignment", label: "Vertical Alignment", type: "select", options: ["Top", "Middle", "Bottom"] },
      { key: "autoSizing", label: "Auto Size", type: "boolean" },
      { key: "fontSizeMin", label: "Font Size Min", type: "number", step: 0.1, min: 0 },
      { key: "fontSizeMax", label: "Font Size Max", type: "number", step: 0.1, min: 0 },
      { key: "overflowMode", label: "Overflow", type: "select", options: ["Overflow", "Ellipsis", "Truncate", "Masking"] },
      { key: "color", label: "Color", type: "text" },
    ] },
  { key: "animator", label: "Animator", group: "Unity",
    description: "Animator Unity : portes, plateformes, mécanismes animés (contrôleur à créer dans Unity, pilotable depuis Udon).",
    exportName: "Animator (Unity)",
    exportNote: "Créer/assigner l'Animator Controller nommé ci-dessous dans Unity.",
    fields: [{ key: "controller", label: "Controller", type: "text" }] },
  { key: "particleSystem", label: "Particle System", group: "Unity",
    description: "Particules Unity (feu, étincelles, pluie) : surveiller le budget Quest (Max Particles).",
    exportName: "ParticleSystem (Unity)",
    exportNote: "Rate over Time / Max Particles reportés ; forme et rendu à régler dans Unity.",
    fields: [
      { key: "rate", label: "Rate over Time", type: "number", step: 1, min: 0 },
      { key: "maxParticles", label: "Max Particles", type: "number", step: 10, min: 0 },
    ] },
  { key: "canvasScaler", label: "Canvas Scaler", group: "UI (Unity + VRChat)",
    description: "Échelle du Canvas (Unity CanvasScaler) : mode, facteur et résolution de référence.",
    exportName: "CanvasScaler (Unity UI)",
    exportNote: "UI Scale Mode / Scale Factor / Reference Resolution reportés ci-dessous.",
    fields: [
      { key: "uiScaleMode", label: "UI Scale Mode", type: "select", options: ["ConstantPixelSize", "ScaleWithScreenSize", "ConstantPhysicalSize"] },
      { key: "scaleFactor", label: "Scale Factor", type: "number", step: 0.1, min: 0 },
      { key: "referenceWidth", label: "Reference Width", type: "number", step: 10, min: 0 },
      { key: "referenceHeight", label: "Reference Height", type: "number", step: 10, min: 0 },
    ] },
  { key: "graphicRaycaster", label: "Graphic Raycaster", group: "UI (Unity + VRChat)",
    description: "Raycast des éléments UI du Canvas (Unity GraphicRaycaster) : requis pour cliquer boutons/toggles au laser VRChat, avec VRC UI Shape sur le Canvas.",
    exportName: "GraphicRaycaster (Unity UI)",
    exportNote: "À poser sur le Canvas, avec Canvas + VRC UI Shape.",
    fields: [] },
  { key: "uiButton", label: "Button (UI)", group: "UI (Unity + VRChat)",
    description: "Bouton Unity UI : texte, interactable, couleur normale. L'action (On Click) se branche sur un UdonBehaviour dans Unity.",
    exportName: "Button (Unity UI)",
    exportNote: "Texte/interactable/couleur reportés ; brancher On Click vers l'UdonBehaviour dans Unity.",
    fields: [
      { key: "text", label: "Text", type: "text" },
      { key: "interactable", label: "Interactable", type: "boolean" },
      { key: "normalColor", label: "Normal Color", type: "text" },
    ] },
  { key: "uiToggle", label: "Toggle (UI)", group: "UI (Unity + VRChat)",
    description: "Case à cocher Unity UI : libellé, état initial, interactable.",
    exportName: "Toggle (Unity UI)",
    exportNote: "Libellé/état reportés ; brancher On Value Changed vers l'UdonBehaviour dans Unity.",
    fields: [
      { key: "label", label: "Label", type: "text" },
      { key: "isOn", label: "Is On", type: "boolean" },
      { key: "interactable", label: "Interactable", type: "boolean" },
    ] },
  { key: "uiSlider", label: "Slider (UI)", group: "UI (Unity + VRChat)",
    description: "Curseur Unity UI : Min/Max/Value, nombres entiers, interactable (volume, difficulté…).",
    exportName: "Slider (Unity UI)",
    exportNote: "Min/Max/Value reportés ; brancher On Value Changed vers l'UdonBehaviour dans Unity.",
    fields: [
      { key: "minValue", label: "Min Value", type: "number", step: 0.1 },
      { key: "maxValue", label: "Max Value", type: "number", step: 0.1 },
      { key: "value", label: "Value", type: "number", step: 0.05 },
      { key: "wholeNumbers", label: "Whole Numbers", type: "boolean" },
      { key: "interactable", label: "Interactable", type: "boolean" },
    ] },
  { key: "uiInputField", label: "Input Field (UI)", group: "UI (Unity + VRChat)",
    description: "Champ de saisie texte Unity UI (TMP Input Field) : placeholder, texte initial, limite de caractères (0 = illimitée). Pour une URL VRChat, utilise plutôt VRC Url Input Field.",
    exportName: "TMP_InputField (Unity UI)",
    exportNote: "Placeholder/texte/limite reportés ; clavier VRChat via VRC UI Shape sur le Canvas.",
    fields: [
      { key: "placeholder", label: "Placeholder", type: "text" },
      { key: "text", label: "Text", type: "text" },
      { key: "characterLimit", label: "Character Limit", type: "number", step: 1, min: 0 },
      { key: "interactable", label: "Interactable", type: "boolean" },
    ] },
  { key: "uiText", label: "Text (UI)", group: "UI (Unity + VRChat)",
    description: "Texte Unity UI : contenu, taille, alignement, couleur hexadécimale.",
    exportName: "Text / TextMeshProUGUI (Unity UI)",
    exportNote: "Texte/taille/alignement/couleur reportés ; police à régler dans Unity.",
    fields: [
      { key: "text", label: "Text", type: "text" },
      { key: "fontSize", label: "Font Size", type: "number", step: 1, min: 0 },
      { key: "alignment", label: "Alignment", type: "select", options: ["Left", "Center", "Right"] },
      { key: "verticalAlignment", label: "Vertical Alignment", type: "select", options: ["Top", "Middle", "Bottom"] },
      { key: "overflowMode", label: "Overflow", type: "select", options: ["Overflow", "Ellipsis", "Truncate", "Masking"] },
      { key: "color", label: "Color", type: "text" },
    ] },
  { key: "uiImage", label: "Image (UI)", group: "UI (Unity + VRChat)",
    description: "Image Unity UI : couleur/teinte, Preserve Aspect, Raycast Target. Le sprite se branche dans Unity.",
    exportName: "Image (Unity UI)",
    exportNote: "Couleur/options reportées ; assigner le Source Image (sprite) dans Unity.",
    fields: [
      { key: "color", label: "Color", type: "text" },
      { key: "preserveAspect", label: "Preserve Aspect", type: "boolean" },
      { key: "raycastTarget", label: "Raycast Target", type: "boolean" },
    ] },
  { key: "layoutGroup", label: "Layout Group (UI)", group: "UI (Unity + VRChat)",
    description: "Dispose les enfants UI automatiquement : Horizontal, Vertical ou Grid, avec Spacing et Padding.",
    exportName: "Horizontal/Vertical/Grid Layout Group (Unity UI)",
    exportNote: "Type/spacing/padding reportés ; enfants UI disposés automatiquement dans Unity.",
    fields: [
      { key: "type", label: "Type", type: "select", options: ["Horizontal", "Vertical", "Grid"] },
      { key: "spacing", label: "Spacing", type: "number", step: 1, min: 0 },
      { key: "padding", label: "Padding", type: "number", step: 1, min: 0 },
    ] },
  { key: "contentSizeFitter", label: "Content Size Fitter (UI)", group: "UI (Unity + VRChat)",
    description: "Ajuste la taille de l'élément à son contenu (Horizontal/Vertical Fit).",
    exportName: "ContentSizeFitter (Unity UI)",
    exportNote: "Horizontal/Vertical Fit reportés ci-dessous.",
    fields: [
      { key: "horizontalFit", label: "Horizontal Fit", type: "select", options: ["Unconstrained", "MinSize", "PreferredSize"] },
      { key: "verticalFit", label: "Vertical Fit", type: "select", options: ["Unconstrained", "MinSize", "PreferredSize"] },
    ] },
  { key: "scrollRect", label: "Scroll Rect (UI)", group: "UI (Unity + VRChat)",
    description: "Zone défilante Unity UI : sens horizontal/vertical, Movement Type, sensibilité. Le Content enfant se branche dans Unity.",
    exportName: "ScrollRect (Unity UI)",
    exportNote: "Options reportées ; brancher Content/Viewport/Scrollbar dans Unity.",
    fields: [
      { key: "horizontal", label: "Horizontal", type: "boolean" },
      { key: "vertical", label: "Vertical", type: "boolean" },
      { key: "movementType", label: "Movement Type", type: "select", options: ["Unrestricted", "Elastic", "Clamped"] },
      { key: "scrollSensitivity", label: "Scroll Sensitivity", type: "number", step: 1, min: 0 },
    ] },
  { key: "uiDropdown", label: "Dropdown (UI)", group: "UI (Unity + VRChat)",
    description: "Liste déroulante Unity UI : options séparées par des virgules, index sélectionné, interactable.",
    exportName: "TMP_Dropdown (Unity UI)",
    exportNote: "Options/index reportés ; brancher On Value Changed vers l'UdonBehaviour dans Unity.",
    fields: [
      { key: "options", label: "Options", type: "text" },
      { key: "value", label: "Value (index)", type: "number", step: 1, min: 0 },
      { key: "interactable", label: "Interactable", type: "boolean" },
    ] },
];
export const vrcComponentSpec = (key: VrcComponentKey): VrcComponentSpec =>
  VRC_COMPONENT_CATALOG.find((c) => c.key === key) ?? (VRC_COMPONENT_CATALOG[0] as VrcComponentSpec);

export function isVrcComponentEnabled(vrc: VrcComponents, key: VrcComponentKey): boolean {
  const v = normalizeVrc(vrc)[key];
  return typeof v === "boolean" ? v : v.enabled;
}

// Active/retire un composant en conservant ses réglages (comme Unity :
// Remove puis re-Add repart des réglages gardés ici, pas d'un reset).
export function setVrcComponentEnabled(vrc: VrcComponents, key: VrcComponentKey, enabled: boolean): VrcComponents {
  const next = normalizeVrc(vrc);
  const cur = next[key];
  if (typeof cur === "boolean") (next as unknown as Record<string, unknown>)[key] = enabled;
  else (next as unknown as Record<string, unknown>)[key] = { ...cur, enabled };
  return next;
}

// Applique des réglages validés contre le catalogue (Inspector + WebMCP).
// Lève une erreur française nommant le champ fautif.
export function applyVrcSettings(
  vrc: VrcComponents, key: VrcComponentKey, settings: Record<string, unknown>,
): VrcComponents {
  const spec = vrcComponentSpec(key);
  const next = setVrcComponentEnabled(vrc, key, true);
  const cur = next[key];
  if (typeof cur === "boolean") {
    const keys = Object.keys(settings);
    if (keys.length) {
      throw new Error(`Le composant ${spec.label} n'a pas de réglage « ${keys[0]} » : seul enabled s'applique.`);
    }
    return next;
  }
  const target = { ...(cur as Record<string, unknown>) };
  for (const [fieldKey, value] of Object.entries(settings)) {
    const field = spec.fields.find((fld) => fld.key === fieldKey);
    if (!field) {
      throw new Error(`Réglage inconnu « ${fieldKey} » pour ${spec.label}. Réglages possibles : ${spec.fields.map((fld) => fld.key).join(", ") || "(aucun)"}.`);
    }
    if (field.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`Réglage « ${fieldKey} » de ${spec.label} : un nombre fini est attendu.`);
      }
      let v = value;
      if (field.min !== undefined) v = Math.max(field.min, v);
      if (field.max !== undefined) v = Math.min(field.max, v);
      if (field.step === 1) v = Math.round(v);
      target[fieldKey] = v;
    } else if (field.type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`Réglage « ${fieldKey} » de ${spec.label} : un booléen (true/false) est attendu.`);
      target[fieldKey] = value;
    } else if (field.type === "select") {
      if (typeof value !== "string" || !(field.options ?? []).includes(value)) {
        throw new Error(`Réglage « ${fieldKey} » de ${spec.label} : valeur « ${String(value)} » inconnue. Valeurs possibles : ${(field.options ?? []).join(", ")}.`);
      }
      target[fieldKey] = value;
    } else {
      if (typeof value !== "string") throw new Error(`Réglage « ${fieldKey} » de ${spec.label} : une chaîne de caractères est attendue.`);
      target[fieldKey] = value.slice(0, 500);
    }
  }
  (next as unknown as Record<string, unknown>)[key] = target;
  return next;
}

export type Vec3 = [number, number, number];

// ---- Interaction paramétrable (simulation Play + export) ----
// Rien n'est codé en dur : chaque objet portant un script choisit SA
// méthode d'interaction, LA fonction du script appelée, le texte affiché,
// la distance max et (méthode clavier) la touche. Réglages persistés dans
// le projet (scène JSON), synchronisés en room (upsertObject transporte
// l'objet entier) et reportés dans le placeholder UdonBehaviour exporté
// (Interaction Text / Proximity du SDK quand l'équivalent existe).
export type InteractionMethod = "click" | "proximity" | "key" | "hover";
export interface InteractionSettings {
  method: InteractionMethod;
  // Fonction du script appelée ; "" = automatique (Interact() si elle
  // existe, sinon la première méthode publique sans paramètre).
  functionName: string;
  // Texte d'interaction affiché ; "" = InteractionText du script, sinon
  // libellé par défaut. Équivalent SDK : Interaction Text de l'UdonBehaviour.
  text: string;
  // Distance max en mètres (visée clic/regard/touche, rayon de proximité).
  // Équivalent SDK : Proximity de l'UdonBehaviour / du VRC Pickup.
  maxDistance: number;
  // Touche clavier (méthode "key") : une lettre ou un chiffre, ex. "E".
  key: string;
}
export const INTERACTION_METHODS: { id: InteractionMethod; label: string; hint: string }[] = [
  { id: "click", label: "Clic / gâchette (Interact VRChat)", hint: "Viser l'objet affiche le texte ; clic gauche (bureau) ou gâchette (VR) appelle la fonction." },
  { id: "proximity", label: "Proximité (trigger enter)", hint: "La fonction est appelée quand le joueur entre dans le rayon (distance max), réarmée à la sortie." },
  { id: "key", label: "Touche clavier", hint: "Viser l'objet puis appuyer sur la touche choisie appelle la fonction." },
  { id: "hover", label: "Regard / survol (hover)", hint: "La fonction est appelée dès que l'objet est visé, réarmée quand le regard s'en détourne." },
];
export const defaultInteraction = (): InteractionSettings => ({
  method: "click", functionName: "", text: "", maxDistance: 6, key: "E",
});
export function normalizeInteraction(raw: unknown): InteractionSettings {
  const base = defaultInteraction();
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<InteractionSettings>;
  const method = INTERACTION_METHODS.some((m) => m.id === o.method) ? (o.method as InteractionMethod) : base.method;
  const maxDistance = typeof o.maxDistance === "number" && Number.isFinite(o.maxDistance)
    ? Math.min(30, Math.max(0.5, o.maxDistance)) : base.maxDistance;
  const keyRaw = typeof o.key === "string" ? o.key.trim().toUpperCase() : "";
  return {
    method,
    functionName: typeof o.functionName === "string" ? o.functionName.trim() : "",
    text: typeof o.text === "string" ? o.text : "",
    maxDistance,
    key: /^[A-Z0-9]$/.test(keyRaw) ? keyRaw : base.key,
  };
}

export interface GameObjectData {
  id: string;
  name: string;
  parentId: string | null;
  active: boolean;
  kind: Kind;
  pos: Vec3;
  rot: Vec3; // degrés, ordre XYZ (affichage Inspector Unity)
  scale: Vec3;
  color: string;
  roughness: number;
  metalness: number;
  // Shader Unity/VRChat du matériau + ses propriétés (shaders.ts).
  material: MaterialSettings;
  // Multi-matériaux du renderer (sous-meshes, ADR-0039) : liste complète
  // dans l'ordre Unity quand il y en a plusieurs (ou un matériau importé
  // à préserver) ; material/color/roughness/metalness reflètent le
  // premier slot. Absent = matériau unique historique.
  materials?: MaterialSlotSettings[];
  collider: "none" | "box" | "sphere" | "capsule";
  isTrigger: boolean;
  rigidbody: { enabled: boolean; mass: number; gravity: boolean; kinematic: boolean };
  tag: string;
  layer: string;
  light: { intensity: number; range: number; angle: number; color: string };
  cameraFov: number;
  vrc: VrcComponents;
  // Script attaché (TypeScript converti ou Udon# direct) via l'Udon
  // Behaviour ; null = aucun. Voir client/src/udon.ts.
  scriptId: string | null;
  // Interaction paramétrable de cet objet (méthode, fonction appelée,
  // texte, distance, touche) : voir InteractionSettings ci-dessus.
  interaction: InteractionSettings;
  // Instance d'un prefab officiel du SDK VRChat Worlds (catalogue
  // SDK_PREFABS ci-dessous) : l'id survit à la sauvegarde, à l'undo et à
  // la synchronisation room ; l'export référence le prefab d'origine du
  // package com.vrchat.worlds au lieu d'en inventer une copie.
  sdkPrefabId?: string;
  // Mesh importé d'un projet Unity réel (FBX/OBJ/glTF/terrain/mesh asset,
  // ADR-0038) : la géométrie parsée et le fichier d'origine vivent dans
  // IndexedDB (importedAssetStore.ts), la scène ne porte que la
  // référence + les bounds (placeholder à la bonne échelle quand la
  // géométrie n'est pas disponible localement, ex. autre créateur en
  // room). kind reste un kind mesh (cube) pour les catalogues/comptages.
  meshAsset?: ImportedMeshRef;
  // MeshRenderer/Image désactivé dans Unity (m_Enabled: 0, souvent via
  // une modification d'instance de prefab) : l'objet reste actif et ses
  // enfants visibles, seul son rendu propre est masqué. Absent = rendu
  // activé (défaut historique, aucun champ matérialisé).
  rendererEnabled?: boolean;
  // LODGroup Unity (classe 205, ADR-0041) : niveau LOD du renderer de
  // cet objet (0 = plus détaillé) et, pour les niveaux au-delà du plus
  // détaillé présent dans le groupe, masquage d'aperçu seulement —
  // comme Unity de près, seul le LOD le plus fin s'affiche, les autres
  // ne se superposent pas et ne « manquent » pas. rendererEnabled
  // n'est pas touché (l'export garde le m_Enabled d'origine).
  // Absents hors LODGroup.
  lodLevel?: number;
  lodPreviewHidden?: boolean;
  // RectTransform Unity (classe 224, Canvas World Space / UI, ADR-0042) :
  // ancres, position ancrée, sizeDelta et pivot tels que sérialisés.
  // pos reste la position locale du pivot (recalculée par
  // layoutRectTransforms à l'import, comme Unity recalcule
  // localPosition depuis anchoredPosition + ancres + taille du parent)
  // et scale reste m_LocalScale : la taille du rect (sizeDelta +
  // étirement des ancres) dimensionne le plan d'aperçu, pas l'échelle.
  // Absent hors RectTransform.
  rect?: RectTransformData;
  // SpriteRenderer Unity (ADR-0042) : m_Size du sprite ; scale porte
  // déjà taille × échelle locale (flip = signe), ce champ permet
  // d'appliquer un override m_Size sans perdre l'échelle locale.
  spriteSize?: [number, number];
  // Valeurs de champs publics du script attaché, relues d'un projet
  // Unity (modifications d'instance de prefab ou champs du
  // MonoBehaviour) : nom du champ -> valeur sérialisée Unity (texte).
  // Affichées/éditables dans l'Inspector Udon, reportées à l'export.
  // Absent quand vide.
  scriptFields?: Record<string, string>;
}

/** RectTransform Unity sérialisé (voir GameObjectData.rect, ADR-0042). */
export interface RectTransformData {
  anchorMin: [number, number];
  anchorMax: [number, number];
  anchoredPosition: [number, number];
  sizeDelta: [number, number];
  pivot: [number, number];
}

export function normalizeRect(raw: unknown): RectTransformData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Partial<RectTransformData>;
  const pair = (v: unknown, fallback: [number, number]): [number, number] =>
    Array.isArray(v) && v.length >= 2
      && Number.isFinite(v[0]) && Number.isFinite(v[1])
      ? [Number(v[0]), Number(v[1])] : fallback;
  return {
    anchorMin: pair(o.anchorMin, [0.5, 0.5]),
    anchorMax: pair(o.anchorMax, [0.5, 0.5]),
    anchoredPosition: pair(o.anchoredPosition, [0, 0]),
    sizeDelta: pair(o.sizeDelta, [100, 100]),
    pivot: pair(o.pivot, [0.5, 0.5]),
  };
}

/**
 * Mise en page RectTransform façon Unity (ADR-0042) : pour chaque
 * objet à rect, taille du rect = étirement des ancres dans le parent
 * + sizeDelta, et position locale du pivot =
 *   coinMinParent + anchorMin·tailleParent + anchoredPosition
 *   - pivot·sizeDelta + pivot·tailleRect
 * (offsetMin Unity = anchoredPosition - pivot·sizeDelta). Le parent
 * sans rect vaut un point (taille 0) ; la racine (Canvas World Space)
 * prend sizeDelta comme taille. Recalcule pos.x/pos.y des objets à
 * rect (pos.z inchangé) et renvoie la taille de chaque rect par id.
 * Sans ce calcul, une image ancrée en haut à gauche (anchor 0,1,
 * pivot 0,1) héritait de m_LocalPosition sérialisé ou, via une
 * modification d'instance, de anchoredPosition brut : pancartes et
 * images décalées de toute la demi-largeur du Canvas.
 */
export function layoutRectTransforms(
  objects: GameObjectData[],
  bakePos = true,
): Map<string, [number, number]> {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const sizes = new Map<string, [number, number]>();
  const visiting = new Set<string>();
  const layout = (o: GameObjectData): [number, number] | null => {
    if (!o.rect) return null;
    const cached = sizes.get(o.id);
    if (cached) return cached;
    if (visiting.has(o.id)) return o.rect.sizeDelta;
    visiting.add(o.id);
    const parent = o.parentId ? byId.get(o.parentId) : undefined;
    const parentSize = parent?.rect ? layout(parent) : null;
    const r = o.rect;
    let size: [number, number];
    if (parentSize && parent?.rect) {
      size = [
        (r.anchorMax[0] - r.anchorMin[0]) * parentSize[0] + r.sizeDelta[0],
        (r.anchorMax[1] - r.anchorMin[1]) * parentSize[1] + r.sizeDelta[1],
      ];
      const parentMin: [number, number] = [
        -parent.rect.pivot[0] * parentSize[0],
        -parent.rect.pivot[1] * parentSize[1],
      ];
      if (bakePos) o.pos = [
        parentMin[0] + r.anchorMin[0] * parentSize[0]
          + r.anchoredPosition[0] - r.pivot[0] * r.sizeDelta[0]
          + r.pivot[0] * size[0],
        parentMin[1] + r.anchorMin[1] * parentSize[1]
          + r.anchoredPosition[1] - r.pivot[1] * r.sizeDelta[1]
          + r.pivot[1] * size[1],
        o.pos[2],
      ];
    } else if (parent) {
      // RectTransform sous un Transform ordinaire : le parent est un
      // point, les ancres ne s'étirent sur rien.
      size = [
        r.sizeDelta[0] + (r.anchorMax[0] - r.anchorMin[0]) * 0,
        r.sizeDelta[1] + (r.anchorMax[1] - r.anchorMin[1]) * 0,
      ];
      if (bakePos) o.pos = [
        r.anchoredPosition[0] - r.pivot[0] * r.sizeDelta[0]
          + r.pivot[0] * size[0],
        r.anchoredPosition[1] - r.pivot[1] * r.sizeDelta[1]
          + r.pivot[1] * size[1],
        o.pos[2],
      ];
    } else {
      // Racine (Canvas) : pos sérialisée conservée, taille = sizeDelta
      // (les ancres d'une racine World Space ne s'étirent sur rien).
      size = [r.sizeDelta[0], r.sizeDelta[1]];
    }
    visiting.delete(o.id);
    sizes.set(o.id, size);
    return size;
  };
  for (const o of objects) layout(o);
  return sizes;
}

/** Référence d'un mesh importé (voir GameObjectData.meshAsset). */
export interface ImportedMeshRef {
  /** Id dans IndexedDB (mesh:<guid>:<nom>) ; "" si non résolu. */
  assetId: string;
  /** Nom de la géométrie dans le modèle source. */
  name: string;
  /** Chemin du fichier source dans le projet d'origine. */
  sourcePath: string;
  /** GUID Unity de l'asset source (référence exportée telle quelle). */
  sourceGuid: string;
  /** fileID du sous-asset mesh dans le fichier source (export). */
  sourceFileId: number;
  boundsMin: Vec3;
  boundsMax: Vec3;
  triangleCount: number;
  /** Raison honnête si la géométrie n'a pas pu être résolue/décodée. */
  unresolved?: string;
  /**
   * SkinnedMeshRenderer Unity (classe 137) : géométrie affichée en
   * pose de repos (bind pose) au transform de l'objet, skinning et
   * animations non rejoués — dit dans l'Inspector et le rapport.
   */
  skinned?: boolean;
}

export interface SceneData {
  name: string;
  objects: GameObjectData[];
  // Scripts du projet (.ts convertis en Udon# à l'export, .cs Udon#
  // directs exportés tels quels). Dans la scène : sauvegarde workspace et
  // synchronisation room les transportent comme les objets.
  scripts: ScriptAsset[];
  // Shaders custom du projet (Assets/Shaders/*.shader), créés/édités
  // dans le clone VS Code ou importés d'un zip : applicables depuis
  // l'Inspector, exportés même si aucun objet ne les utilise encore.
  // Optionnel : les anciens projets/rooms n'en ont pas (défaut []).
  customShaders?: CustomShaderAsset[];
  // Tampon d'import zip (ADR-0045) : version d'importeur + fichier/
  // scène d'origine, posé par projectZip.ts à chaque import. Voyage
  // avec la scène (solo IndexedDB, room, export round-trip) pour
  // proposer un réimport quand l'importeur avance : rouvrir un projet
  // déjà importé ne réapplique jamais les correctifs d'import.
  // Absent = projet créé dans l'éditeur ou importé avant ADR-0045.
  importMeta?: SceneImportMeta;
}

// ---------- VRCWorld = Scene Descriptor + spawn ----------
// Sur VRChat, le spawn n'est pas un objet séparé à valider en plus du
// descriptor : le prefab officiel VRCWorld porte le VRC Scene Descriptor
// et définit le spawn (son Transform, ou son enfant « Spawn Point »
// référencé dans Spawns). Un VRCWorld instancié depuis le catalogue SDK,
// importé d'un zip Unity (placeholder descriptor, prefab déplié…) ou
// relu d'un ancien JSON vaut donc descriptor + spawn, même si le champ
// sceneDescriptor.enabled n'a pas survécu à l'import (GUID SDK inconnu
// hors Unity). Le kind interne historique « spawn » désigne ce VRCWorld.
export function isVrcWorldObject(o: GameObjectData): boolean {
  return o.sdkPrefabId === "vrcWorld"
    || /^vrc[\s_-]*world(\s*\(\d+\))?$/i.test(o.name.trim());
}
export function hasSceneDescriptor(o: GameObjectData): boolean {
  return isVrcWorldObject(o) || normalizeVrc(o.vrc).sceneDescriptor.enabled;
}
const isSpawnPointName = (o: GameObjectData): boolean =>
  /^spawn[\s_-]*point(\s*\(\d+\))?$/i.test(o.name.trim());

// Normalise un VRCWorld reconnu (création, import Unity/JSON, ancien
// projet) : instance du prefab SDK, kind spawn, descriptor actif. Un
// enfant « Spawn Point » du VRCWorld devient le repère de spawn (kind
// spawn sans descriptor propre : c'est le Transform référencé par le
// descriptor du parent). Ne déplace rien et ne renomme rien.
export function normalizeVrcWorldObjects(objects: GameObjectData[]): GameObjectData[] {
  for (const o of objects) {
    if (!isVrcWorldObject(o)) continue;
    o.sdkPrefabId = "vrcWorld";
    o.kind = "spawn";
    o.vrc = normalizeVrc(o.vrc);
    o.vrc.sceneDescriptor.enabled = true;
    o.vrc.udonBehaviour = true; // réglages du monde du prefab
  }
  const byId = new Map(objects.map((o) => [o.id, o]));
  for (const o of objects) {
    if (isVrcWorldObject(o) || !isSpawnPointName(o)) continue;
    let cur = o.parentId ? byId.get(o.parentId) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (isVrcWorldObject(cur)) {
        o.kind = "spawn";
        o.vrc = normalizeVrc(o.vrc);
        o.vrc.sceneDescriptor.enabled = false;
        break;
      }
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  return objects;
}

// Objet dont le Transform sert de spawn (Play, entrée VR, export) :
// l'enfant « Spawn Point » du VRCWorld/descriptor s'il existe, sinon le
// VRCWorld/descriptor lui-même, sinon un ancien objet spawn.
export function findSpawnObject(scene: SceneData): GameObjectData | undefined {
  const active = scene.objects.filter((o) => o.active);
  const worlds = active.filter((o) => hasSceneDescriptor(o));
  for (const world of worlds) {
    const child = active.find((o) => o.id !== world.id
      && isSpawnPointName(o)
      && (() => {
        let cur: GameObjectData | undefined = o;
        const seen = new Set<string>();
        while (cur?.parentId && !seen.has(cur.id)) {
          seen.add(cur.id);
          if (cur.parentId === world.id) return true;
          cur = scene.objects.find((x) => x.id === cur?.parentId);
        }
        return false;
      })());
    if (child) return child;
  }
  return worlds[0]
    ?? active.find((o) => o.kind === "spawn")
    ?? active.find((o) => isSpawnPointName(o));
}

// Prefab du projet (Assets/Prefabs) : un GameObject modèle réutilisable.
// Voyage avec le projet complet (solo ou room), s'exporte en .prefab YAML
// + dans les métadonnées du zip pour un round-trip exact.
export interface ProjectPrefab { name: string; data: GameObjectData }

export const TAGS = ["Untagged", "Respawn", "Finish", "EditorOnly", "MainCamera", "Player", "GameController"];
export const LAYERS = ["Default", "TransparentFX", "Ignore Raycast", "Water", "UI", "Player", "PlayerLocal", "Environment", "Pickup", "PickupNoEnvironment", "MirrorReflection", "Walkthrough", "Reserved1", "Reserved2"];

let counter = 0;
export function newId(): string {
  counter += 1;
  return `go-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 7)}`;
}

const KIND_LABELS: Record<Kind, string> = {
  empty: "GameObject", cube: "Cube", sphere: "Sphere", capsule: "Capsule",
  cylinder: "Cylinder", plane: "Plane", quad: "Quad",
  dirLight: "Directional Light", pointLight: "Point Light", spotLight: "Spot Light",
  camera: "Camera", spawn: "VRCWorld",
  mirror: "Mirror", video: "Video Player (ProTV)", portal: "Portal Marker",
  pedestal: "Avatar Pedestal", chair: "Chair (VRC Station)",
  interactButton: "Interact Button", door: "Door", teleportPad: "Teleport Pad",
  teleportDestination: "Teleport Destination", respawnZone: "Respawn Zone",
  launchPad: "Launch Pad", movingPlatform: "Moving Platform",
  pickupProp: "Pickup Prop", objectPoolSpawner: "Object Pool Spawner",
  textPanel: "Text Panel", billboardSign: "Billboard Sign",
  imageFrame: "Image Frame", urlInputPanel: "URL Input Panel",
  bigVideoScreen: "Big Video Screen", audioZone: "Audio Zone",
  placementZoneBox: "Placement Zone", sofa: "Sofa (VRC Station)",
  bed: "Bed (VRC Station)", table: "Table", stairs: "Stairs",
  wall: "Wall", floor: "Floor", ceiling: "Ceiling", ramp: "Ramp",
  barrier: "Barrier", decorativeLight: "Decorative Light",
  uiCanvas: "Canvas (World Space)", uiPanel: "UI Panel (Menu)",
  uiButton: "Button (UI)", uiToggle: "Toggle (UI)", uiSlider: "Slider (UI)",
  uiInputField: "Input Field (UI)", uiText: "Text (UI)", uiImage: "Image (UI)",
  uiScrollView: "Scroll View (UI)", uiDropdown: "Dropdown (UI)",
};
export const kindLabel = (k: Kind) => KIND_LABELS[k] ?? k;
export const ALL_KINDS = Object.keys(KIND_LABELS) as Kind[];
const MESH_KINDS: Kind[] = [
  "cube", "sphere", "capsule", "cylinder", "plane", "quad", "mirror", "video",
  "pedestal", "chair", "interactButton", "door", "teleportPad",
  "teleportDestination", "respawnZone", "launchPad", "movingPlatform",
  "pickupProp", "objectPoolSpawner", "textPanel", "billboardSign",
  "imageFrame", "urlInputPanel", "bigVideoScreen", "audioZone",
  "placementZoneBox", "sofa", "bed", "table", "stairs", "wall", "floor",
  "ceiling", "ramp", "barrier",
  "uiCanvas", "uiPanel", "uiButton", "uiToggle", "uiSlider", "uiInputField",
  "uiText", "uiImage", "uiScrollView", "uiDropdown",
];
export const isMeshKind = (k: Kind) => MESH_KINDS.includes(k);
export const isLightKind = (k: Kind) =>
  k === "dirLight" || k === "pointLight" || k === "spotLight" || k === "decorativeLight";

// Objets prêts à poser du menu GameObject > VRChat, groupés comme dans le
// menu (et la doc). Chaque kind naît avec géométrie, collider et composants
// préconfigurés dans makeObject.
export const READY_TO_PLACE_GROUPS: { group: string; kinds: Kind[] }[] = [
  { group: "Essentiels VRChat", kinds: ["spawn", "mirror", "video", "portal", "pedestal", "chair"] },
  { group: "Interaction", kinds: ["interactButton", "door", "pickupProp", "objectPoolSpawner", "movingPlatform", "launchPad"] },
  { group: "Téléportation & zones", kinds: ["teleportPad", "teleportDestination", "respawnZone", "audioZone", "placementZoneBox"] },
  { group: "Écrans & panneaux", kinds: ["bigVideoScreen", "textPanel", "billboardSign", "imageFrame", "urlInputPanel"] },
  { group: "Mobilier", kinds: ["sofa", "bed", "table", "decorativeLight"] },
  { group: "Architecture", kinds: ["wall", "floor", "ceiling", "stairs", "ramp", "barrier"] },
  { group: "UI (Canvas World Space)", kinds: ["uiCanvas", "uiPanel", "uiButton", "uiToggle", "uiSlider", "uiInputField", "uiText", "uiImage", "uiScrollView", "uiDropdown"] },
];

// Ancien preset Floor (avant ADR-0032) : gris-bleu uni, matériau par
// défaut sans texture. Un Floor existant resté EXACTEMENT à cette
// apparence (couleur, roughness/metalness et matériau jamais touchés —
// seuls nom/position/échelle/rotation peuvent différer) reçoit le skin
// du sol par défaut à la relecture (parseSceneJson, prefabs relus).
// Tout matériau personnalisé explicite (autre couleur, shader, tiling,
// émission, opacité…) est conservé tel quel : rien n'est écrasé.
const LEGACY_FLOOR_COLOR = "#707a88";
export function applyFloorSkinIfLegacyDefault(o: GameObjectData): GameObjectData {
  if (o.kind !== "floor") return o;
  const m = normalizeMaterial(o.material, o.kind);
  const untouched = o.color?.toLowerCase() === LEGACY_FLOOR_COLOR
    && o.roughness === 0.6 && o.metalness === 0
    && m.shaderId === "standard" && m.opacity === 1
    && m.emissionColor === "#000000" && m.emissionIntensity === 0
    && m.cutoff === 0.5 && m.tilingX === 1 && m.tilingY === 1
    && m.textureId === "";
  if (!untouched) return o;
  // Tiling proportionnel à l'échelle : carreau de 2 m comme le Ground
  // du modèle, quelle que soit la taille du Floor existant.
  const axis = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v !== 0 ? Math.abs(v) : 1;
  const scale = Array.isArray(o.scale) ? o.scale : [1, 1, 1];
  const tiling = (v: unknown) =>
    Math.min(100, Math.max(0.01, DEFAULT_FLOOR_TILING * axis(v)));
  return {
    ...o,
    color: DEFAULT_GROUND_COLOR,
    roughness: 0.92,
    material: {
      ...m,
      textureId: DEFAULT_GROUND_TEXTURE_ID,
      tilingX: tiling(scale[0]),
      tilingY: tiling(scale[2]),
    },
  };
}

export function makeObject(kind: Kind, scene: SceneData, parentId: string | null = null): GameObjectData {
  const base = KIND_LABELS[kind];
  let name = base;
  let n = 1;
  while (scene.objects.some((o) => o.name === name)) { n += 1; name = `${base} (${n})`; }
  const defaults: Partial<Record<Kind, Partial<GameObjectData>>> = {
    plane: { scale: [2, 1, 2], color: "#707a88" },
    dirLight: { rot: [50, -30, 0], light: { intensity: 1.2, range: 10, angle: 30, color: "#fff2d9" } },
    camera: { pos: [0, 2, -8], tag: "MainCamera" },
    spawn: { pos: [0, 0, 0], color: "#4ade80", tag: "Respawn" },
    mirror: { pos: [0, 1.4, 4.5], scale: [3, 2, 1], color: "#cfe8ff", roughness: 0.05, metalness: 1, layer: "MirrorReflection" },
    video: { pos: [3.5, 1.6, 4.5], scale: [2.4, 1.35, 1], color: "#14181f" },
    portal: { pos: [-3.5, 1.2, 4.5], color: "#a78bfa" },
    pedestal: { pos: [2.5, 0.5, 0], color: "#8a919c" },
    chair: { pos: [-2.5, 0.45, 0], color: "#b07d4f" },
    cube: { color: "#c8ccd4" },
    sphere: { color: "#7db4e8" },
    capsule: { color: "#e8a87d" },
    cylinder: { color: "#9be89b" },
    quad: { color: "#e87db4" },
    // --- Prêts à poser : position/échelle/couleur sensées, collider et
    // trigger adaptés, composants préconfigurés plus bas. ---
    interactButton: { pos: [0, 1, 2], scale: [0.3, 0.3, 0.12], color: "#facc15" },
    door: { pos: [0, 1.1, 4], scale: [1.1, 2.2, 0.12], color: "#8a5a33" },
    teleportPad: { pos: [2, 0.06, 2], scale: [1.2, 0.12, 1.2], color: "#2dd4ee", collider: "capsule", isTrigger: true },
    teleportDestination: { pos: [2, 0.06, 6], scale: [1.2, 0.12, 1.2], color: "#4ade80", collider: "capsule", tag: "Respawn" },
    respawnZone: { pos: [0, 0.5, 0], scale: [4, 1, 4], color: "#fb7185", isTrigger: true },
    launchPad: { pos: [0, 0.12, 3], scale: [1.4, 0.24, 1.4], color: "#f97316", isTrigger: true },
    movingPlatform: { pos: [0, 1, 5], scale: [2.4, 0.25, 2.4], color: "#64748b", rigidbody: { enabled: true, mass: 10, gravity: false, kinematic: true } },
    pickupProp: { pos: [1, 0.6, 1], scale: [0.45, 0.45, 0.45], color: "#f472b6", collider: "capsule", layer: "Pickup", rigidbody: { enabled: true, mass: 0.5, gravity: true, kinematic: false } },
    objectPoolSpawner: { pos: [-2, 0.5, 2], scale: [0.8, 1, 0.8], color: "#38bdf8" },
    textPanel: { pos: [0, 1.8, 4.5], scale: [2.4, 1.2, 1], color: "#1e293b", collider: "none" },
    billboardSign: { pos: [0, 2.2, 3], scale: [1.8, 0.7, 1], color: "#312e81", collider: "none" },
    imageFrame: { pos: [-3, 1.7, 4.5], scale: [1.8, 1.2, 1], color: "#334155", collider: "none" },
    urlInputPanel: { pos: [3, 1.4, 4.5], scale: [1.8, 0.7, 1], color: "#0f172a", collider: "none", layer: "UI" },
    bigVideoScreen: { pos: [0, 2.4, 6], scale: [6, 3.375, 1], color: "#14181f", collider: "none" },
    audioZone: { pos: [4, 1.5, 0], scale: [3, 3, 3], color: "#a78bfa", collider: "sphere", isTrigger: true },
    placementZoneBox: { pos: [0, 1.5, 0], scale: [6, 3, 6], color: "#facc15", collider: "none" },
    sofa: { pos: [-3, 0.45, 1], scale: [2.2, 0.9, 0.95], color: "#5b8a72" },
    bed: { pos: [3.5, 0.35, 1], scale: [1.6, 0.7, 2.2], color: "#7d6ba8" },
    table: { pos: [0, 0.45, 1], scale: [1.8, 0.9, 1], color: "#9a6b43" },
    stairs: { pos: [4, 0.75, 4], scale: [1.6, 1.5, 3], color: "#94a3b8" },
    wall: { pos: [0, 1.5, 5], scale: [6, 3, 0.25], color: "#b8bec9" },
    // Floor : même skin que le sol par défaut (gris foncé + damier
    // Udon/TypeScript via defaultMaterial("floor"), ADR-0032).
    floor: { pos: [0, 0, 0], scale: [1, 1, 1], color: DEFAULT_GROUND_COLOR, roughness: 0.92 },
    ceiling: { pos: [0, 3.2, 0], rot: [180, 0, 0], scale: [1, 1, 1], color: "#d7dbe2", collider: "none" },
    ramp: { pos: [2.5, 0.5, 3], rot: [-18, 0, 0], scale: [1.6, 0.18, 3.2], color: "#a8b0bc" },
    barrier: { pos: [0, 0.55, 3.5], scale: [4, 1.1, 0.15], color: "#eab308" },
    decorativeLight: { pos: [2, 2.2, 2], color: "#ffd97a", light: { intensity: 0.8, range: 6, angle: 45, color: "#ffd9a0" } },
    // UI : plans sur layer UI, sans collider (interaction au laser via
    // VRC UI Shape sur le Canvas parent, voir makeReadyObjects).
    uiCanvas: { pos: [0, 1.6, 4], scale: [2, 1.2, 1], color: "#1e293b", collider: "none", layer: "UI" },
    uiPanel: { pos: [0, 1.6, 4], scale: [2, 1.4, 1], color: "#1e293b", collider: "none", layer: "UI" },
    uiButton: { pos: [0, 1.4, 4], scale: [1.2, 0.35, 1], color: "#2c5d8a", collider: "none", layer: "UI" },
    uiToggle: { pos: [0, 1.4, 4], scale: [1.2, 0.3, 1], color: "#334155", collider: "none", layer: "UI" },
    uiSlider: { pos: [0, 1.4, 4], scale: [1.4, 0.25, 1], color: "#475569", collider: "none", layer: "UI" },
    uiInputField: { pos: [0, 1.4, 4], scale: [1.6, 0.35, 1], color: "#0f172a", collider: "none", layer: "UI" },
    uiText: { pos: [0, 1.8, 4], scale: [1.8, 0.45, 1], color: "#1e293b", collider: "none", layer: "UI" },
    uiImage: { pos: [0, 1.6, 4], scale: [1.2, 0.9, 1], color: "#7db4e8", collider: "none", layer: "UI" },
    uiScrollView: { pos: [0, 1.6, 4], scale: [1.6, 1.2, 1], color: "#273449", collider: "none", layer: "UI" },
    uiDropdown: { pos: [0, 1.4, 4], scale: [1.4, 0.35, 1], color: "#334155", collider: "none", layer: "UI" },
  };
  const d = defaults[kind] ?? {};
  return {
    // Le prêt à poser « spawn » EST le VRCWorld (descriptor + spawn),
    // toujours à la racine comme le prefab SDK.
    id: newId(), name, parentId: kind === "spawn" ? null : parentId, active: true, kind,
    ...(kind === "spawn" ? { sdkPrefabId: "vrcWorld" } : {}),
    pos: d.pos ?? [0, kind === "plane" || kind === "quad" ? 0 : 0.5, 0],
    rot: d.rot ?? [0, 0, 0],
    scale: d.scale ?? [1, 1, 1],
    color: d.color ?? "#c8ccd4",
    roughness: d.roughness ?? 0.6, metalness: d.metalness ?? 0,
    material: d.material ?? defaultMaterial(kind),
    collider: d.collider ?? (isMeshKind(kind) ? "box" : "none"),
    isTrigger: d.isTrigger ?? false,
    rigidbody: d.rigidbody ?? { enabled: false, mass: 1, gravity: true, kinematic: false },
    tag: d.tag ?? "Untagged", layer: d.layer ?? "Default",
    light: d.light ?? { intensity: 1, range: 10, angle: 30, color: "#ffffff" },
    cameraFov: 60,
    scriptId: null,
    interaction: defaultInteraction(),
    vrc: (() => {
      const v = defaultVrc();
      if (kind === "spawn") { v.sceneDescriptor.enabled = true; v.udonBehaviour = true; }
      if (kind === "mirror") v.mirror = true;
      if (kind === "video" || kind === "bigVideoScreen") v.videoPlayer = true;
      if (kind === "portal") v.portalMarker = true;
      if (kind === "pedestal") v.avatarPedestal = true;
      if (kind === "chair" || kind === "sofa" || kind === "bed") v.station = true;
      // Interaction : comportement Udon à scripter (placeholder exporté).
      if (["interactButton", "door", "teleportPad", "respawnZone", "launchPad", "imageFrame"].includes(kind)) {
        v.udonBehaviour = true;
      }
      if (kind === "door" || kind === "movingPlatform") v.animator.enabled = true;
      if (kind === "movingPlatform") { v.objectSync = true; v.udonBehaviour = true; }
      if (kind === "pickupProp") { v.pickup.enabled = true; v.objectSync = true; }
      if (kind === "objectPoolSpawner") { v.objectPool.enabled = true; v.udonBehaviour = true; }
      if (kind === "textPanel") { v.canvas = true; v.textMeshPro.enabled = true; v.uiShape = true; }
      if (kind === "billboardSign") {
        v.canvas = true; v.textMeshPro.enabled = true; v.billboard.enabled = true;
        v.textMeshPro.text = "Bienvenue !";
      }
      if (kind === "urlInputPanel") { v.canvas = true; v.uiShape = true; v.urlInputField = true; v.udonBehaviour = true; }
      if (kind === "audioZone") { v.audioSource = true; v.spatialAudio = true; }
      if (kind === "placementZoneBox") v.placementZone.enabled = true;
      if (kind === "uiCanvas" || kind === "uiPanel") {
        v.canvas = true; v.canvasScaler.enabled = true;
        v.graphicRaycaster = true; v.uiShape = true;
      }
      if (kind === "uiPanel") { v.uiImage.enabled = true; v.layoutGroup.enabled = true; }
      if (kind === "uiButton") v.uiButton.enabled = true;
      if (kind === "uiToggle") v.uiToggle.enabled = true;
      if (kind === "uiSlider") v.uiSlider.enabled = true;
      if (kind === "uiInputField") v.uiInputField.enabled = true;
      if (kind === "uiText") v.uiText.enabled = true;
      if (kind === "uiImage") v.uiImage.enabled = true;
      if (kind === "uiScrollView") { v.scrollRect.enabled = true; v.uiImage.enabled = true; }
      if (kind === "uiDropdown") v.uiDropdown.enabled = true;
      return v;
    })(),
  };
}

// Création d'un prêt à poser, hiérarchie comprise : les éléments UI
// naissent sous un Canvas World Space (Canvas + Canvas Scaler + Graphic
// Raycaster + VRC UI Shape), comme Unity crée Canvas > Button/Toggle/…
// Le premier objet retourné est la racine (sélectionnée par l'UI) ; pour
// un élément UI, l'élément lui-même est le second objet.
// Si parentId désigne déjà un objet Canvas, l'élément s'y rattache
// directement sans créer de second Canvas.
export const UI_ELEMENT_KINDS: Kind[] = [
  "uiButton", "uiToggle", "uiSlider", "uiInputField", "uiText", "uiImage",
  "uiScrollView", "uiDropdown",
];
export function makeReadyObjects(
  kind: Kind, scene: SceneData, parentId: string | null = null,
): GameObjectData[] {
  if (!UI_ELEMENT_KINDS.includes(kind) && kind !== "uiPanel") {
    return [makeObject(kind, scene, parentId)];
  }
  const growing: SceneData = { ...scene, objects: [...scene.objects] };
  const parent = parentId ? scene.objects.find((o) => o.id === parentId) : undefined;
  const parentIsCanvas = Boolean(parent && normalizeVrc(parent.vrc).canvas);
  const objects: GameObjectData[] = [];
  let canvas: GameObjectData | null = null;
  if (!parentIsCanvas) {
    canvas = makeObject(kind === "uiPanel" ? "uiPanel" : "uiCanvas", growing, parentId);
    objects.push(canvas);
    growing.objects.push(canvas);
  }
  const canvasId = parentIsCanvas ? (parentId as string) : (canvas as GameObjectData).id;
  if (kind === "uiPanel") {
    // Canvas > Titre (Text) + Bouton, disposés par le Layout Group du panneau.
    const title = makeObject("uiText", growing, canvasId);
    title.name = "Titre"; title.pos = [0, 0.32, -0.02]; title.scale = [0.8, 0.18, 1];
    title.vrc.uiText.text = "Menu";
    objects.push(title); growing.objects.push(title);
    const button = makeObject("uiButton", growing, canvasId);
    button.pos = [0, -0.15, -0.02]; button.scale = [0.6, 0.16, 1];
    objects.push(button);
    return objects;
  }
  const element = makeObject(kind, growing, canvasId);
  // Position/échelle locales dans le Canvas (qui fait ~2 m de large).
  element.pos = [0, 0, -0.02];
  element.scale = kind === "uiScrollView" ? [0.8, 0.85, 1]
    : kind === "uiImage" ? [0.6, 0.7, 1]
    : [0.7, 0.22, 1];
  objects.push(element);
  return objects;
}


// ---------- Prefabs officiels du SDK VRChat Worlds ----------
// Liste fidèle à la documentation officielle « SDK Prefabs »
// (creators.vrchat.com/worlds/sdk-prefabs) : 8 familles, 9 fichiers
// (VRCVideoSync existe en AVPro et en Unity). Ce sont les prefabs
// d'exemple livrés dans le package com.vrchat.worlds, sous
// Samples/UdonExampleScene/Prefabs — pas des composants : Object Pool,
// Pickup, Player Object, Udon Behaviour, VRC UI Shape / Canvas sont des
// composants (catalogue VRC_COMPONENT_CATALOG), pas des prefabs SDK, et
// ne figurent donc pas ici. L'éditeur ne copie pas ces prefabs : il crée
// une instance placeholder reconnaissable (géométrie + composants
// préconfigurés) marquée sdkPrefabId, et l'export .unity/README
// référencent le chemin d'origine dans le package pour glisser le vrai
// prefab dans Unity à la place du placeholder.
export type SdkPrefabId =
  | "vrcWorld" | "vrcMirror" | "udonSyncPlayerAvPro" | "udonSyncPlayerUnity"
  | "avatarPedestal" | "vrcChair3" | "vrcPortalMarker"
  | "simplePenSystem" | "udonVariableSync";
export interface SdkPrefabSpec {
  id: SdkPrefabId;
  label: string; // nom officiel (doc SDK Prefabs)
  fileName: string; // fichier .prefab dans le package
  packagePath: string; // chemin complet dans com.vrchat.worlds
  description: string; // aide en français (panneau Project)
  kind: Kind; // géométrie/composants placeholder dans l'éditeur
  rootName: string; // nom de l'instance créée
  components: string[]; // composants préconfigurés (affichage)
  keywords: string; // recherche panneau Project (fr + en)
  rootOnly?: boolean; // doit rester à la racine de la hiérarchie
  setupNote: string; // réglage à faire dans Unity après remplacement
}
const SDK_PREFAB_DIR = "Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs";
export const SDK_PREFABS: SdkPrefabSpec[] = [
  {
    id: "vrcWorld", label: "VRCWorld", fileName: "VRCWorld.prefab",
    packagePath: `${SDK_PREFAB_DIR}/VRCWorld.prefab`,
    description: "Définit le monde VRChat : VRC Scene Descriptor (spawn, capacité, respawn) + réglages du monde. Un seul par scène.",
    kind: "spawn", rootName: "VRCWorld",
    components: ["VRC Scene Descriptor", "Udon Behaviour (réglages du monde)"],
    keywords: "world monde spawn descriptor scene descriptor pipeline",
    rootOnly: true,
    setupNote: "Vérifie Spawns / Capacity / Respawn Height et les réglages de déplacement (jump, walk, run) du prefab.",
  },
  {
    id: "vrcMirror", label: "VRCMirror", fileName: "VRCMirror.prefab",
    packagePath: `${SDK_PREFAB_DIR}/VRCMirror.prefab`,
    description: "Le miroir VRChat classique, prêt à poser (VRC Mirror Reflection, layer MirrorReflection).",
    kind: "mirror", rootName: "VRCMirror",
    components: ["VRC Mirror Reflection"],
    keywords: "mirror miroir reflection reflet",
    setupNote: "Règle les layers reflétés (Reflect Layers) dans l'Inspector du prefab.",
  },
  {
    id: "udonSyncPlayerAvPro", label: "VRCVideoSync (AVPro)", fileName: "UdonSyncPlayer (AVPro).prefab",
    packagePath: `${SDK_PREFAB_DIR}/VideoPlayers/UdonSyncPlayer (AVPro).prefab`,
    description: "Lecteur vidéo synchronisé Udon, moteur AVPro : accepte les livestreams (YouTube Live, Twitch…).",
    kind: "video", rootName: "UdonSyncPlayer (AVPro)",
    components: ["VRC Video Player (AVPro)", "Canvas + VRC UI Shape", "VRC Url Input Field", "Udon Behaviour (sync)"],
    keywords: "video vidéo player lecteur avpro livestream stream sync udonsyncplayer",
    setupNote: "Branche l'écran et le champ d'URL du prefab ; AVPro ne joue pas dans l'éditeur Unity, teste en Build & Test.",
  },
  {
    id: "udonSyncPlayerUnity", label: "VRCVideoSync (Unity)", fileName: "UdonSyncPlayer (Unity).prefab",
    packagePath: `${SDK_PREFAB_DIR}/VideoPlayers/UdonSyncPlayer (Unity).prefab`,
    description: "Lecteur vidéo synchronisé Udon, moteur vidéo Unity intégré : plus stable dans certains cas, pas de livestream.",
    kind: "video", rootName: "UdonSyncPlayer (Unity)",
    components: ["VRC Video Player (Unity)", "Canvas + VRC UI Shape", "VRC Url Input Field", "Udon Behaviour (sync)"],
    keywords: "video vidéo player lecteur unity sync udonsyncplayer",
    setupNote: "Branche l'écran et le champ d'URL du prefab ; le moteur Unity joue les liens directs (mp4/webm).",
  },
  {
    id: "avatarPedestal", label: "VRCAvatarPedestal", fileName: "AvatarPedestal.prefab",
    packagePath: `${SDK_PREFAB_DIR}/AvatarPedestal.prefab`,
    description: "Piédestal d'avatar : un clic (Interact) pour porter l'avatar affiché, via Udon.",
    kind: "pedestal", rootName: "AvatarPedestal",
    components: ["VRC Avatar Pedestal", "Udon Behaviour (Interact)"],
    keywords: "avatar pedestal piédestal wear porter",
    setupNote: "Renseigne le Blueprint ID de l'avatar (avtr_…) et Change Avatars On Use dans le prefab.",
  },
  {
    id: "vrcChair3", label: "VRCChair", fileName: "VRCChair3.prefab",
    packagePath: `${SDK_PREFAB_DIR}/VRCChair/VRCChair3.prefab`,
    description: "Chaise où les joueurs s'assoient d'un clic (VRC Station + programme Udon d'assise).",
    kind: "chair", rootName: "VRCChair3",
    components: ["VRC Station", "Udon Behaviour (Use Attached Station)"],
    keywords: "chair chaise station sit assis siège seat",
    setupNote: "Ajuste Enter/Exit Location de la Station à ton modèle de chaise.",
  },
  {
    id: "vrcPortalMarker", label: "VRCPortalMarker", fileName: "VRCPortalMarker.prefab",
    packagePath: `${SDK_PREFAB_DIR}/VRCPortalMarker.prefab`,
    description: "Portail vers un autre monde VRChat (VRC Portal Marker). Doit rester à la racine de la hiérarchie pour synchroniser sa destination.",
    kind: "portal", rootName: "VRCPortalMarker",
    components: ["VRC Portal Marker"],
    keywords: "portal portail marker monde world destination",
    rootOnly: true,
    setupNote: "Renseigne le World ID de destination ; garde le prefab à la racine de la scène (exigence du SDK).",
  },
  {
    id: "simplePenSystem", label: "Simple Pen System", fileName: "SimplePenSystem.prefab",
    packagePath: `${SDK_PREFAB_DIR}/SimplePenSystem.prefab`,
    description: "Stylo Udon pour dessiner en 3D dans le monde (Pickup + Object Sync + lignes synchronisées).",
    kind: "pickupProp", rootName: "SimplePenSystem",
    components: ["VRC Pickup", "VRC Object Sync", "Udon Behaviour (dessin)"],
    keywords: "pen stylo draw dessiner simple pen system ligne",
    setupNote: "Le prefab contient le stylo et ses lignes : place-le à portée des joueurs, près d'une surface de dessin.",
  },
  {
    id: "udonVariableSync", label: "Udon Variable Sync", fileName: "Udon Variable Sync.prefab",
    packagePath: `${SDK_PREFAB_DIR}/Udon Variable Sync.prefab`,
    description: "Exemple auto-documenté de synchronisation de variables Udon (Canvas UI + boutons/slider synchronisés).",
    kind: "uiPanel", rootName: "Udon Variable Sync",
    components: ["Canvas + VRC UI Shape", "Button / Slider (UI)", "Udon Behaviour (variables synchronisées)"],
    keywords: "udon variable sync synchronisation exemple canvas ui bouton slider",
    setupNote: "Exemple pédagogique : teste à deux clients (Build & Test) pour voir la synchronisation, puis adapte ou retire.",
  },
];
export const sdkPrefabById = (id: string | undefined): SdkPrefabSpec | undefined =>
  SDK_PREFABS.find((p) => p.id === id);
// Spec SDK d'un objet, y compris un VRCWorld importé sans sdkPrefabId
// (reconnu à son nom : il vaut prefab VRCWorld, descriptor + spawn).
export function sdkPrefabSpecOf(o: GameObjectData): SdkPrefabSpec | undefined {
  return sdkPrefabById(o.sdkPrefabId)
    ?? (isVrcWorldObject(o) ? sdkPrefabById("vrcWorld") : undefined);
}

// Instancie un prefab SDK dans la scène : hiérarchie placeholder
// reconnaissable (géométrie du kind + composants préconfigurés), racine
// marquée sdkPrefabId. Les prefabs rootOnly (VRCWorld, VRCPortalMarker)
// naissent toujours à la racine, comme l'exige le SDK pour le portail.
export function makeSdkPrefabObjects(
  id: SdkPrefabId, scene: SceneData, parentId: string | null = null,
): GameObjectData[] {
  const spec = sdkPrefabById(id);
  if (!spec) throw new Error(`Prefab SDK inconnu : « ${id} ». Prefabs SDK : ${SDK_PREFABS.map((p) => p.id).join(", ")}.`);
  const objects = makeReadyObjects(spec.kind, scene, spec.rootOnly ? null : parentId);
  const root = objects[0] as GameObjectData;
  let name = spec.rootName;
  let n = 1;
  while (scene.objects.some((o) => o.name === name)) { n += 1; name = `${spec.rootName} (${n})`; }
  root.name = name;
  root.sdkPrefabId = spec.id;
  const v = root.vrc;
  if (spec.id === "vrcWorld") {
    root.pos = [0, 0, 0];
    v.sceneDescriptor.enabled = true;
    v.udonBehaviour = true; // réglages du monde (jump/walk/run) du prefab
  }
  if (spec.id === "udonSyncPlayerAvPro" || spec.id === "udonSyncPlayerUnity") {
    v.videoPlayer = true;
    v.canvas = true; v.uiShape = true; v.urlInputField = true;
    v.udonBehaviour = true;
  }
  if (spec.id === "avatarPedestal" || spec.id === "vrcChair3") v.udonBehaviour = true;
  if (spec.id === "simplePenSystem") {
    // Stylo ramassable : fin et allongé, Pickup + Object Sync + Rigidbody
    // viennent du kind pickupProp, le programme de dessin du prefab.
    root.pos = [1, 0.9, 1];
    root.scale = [0.09, 0.38, 0.09];
    root.rot = [0, 0, 18];
    root.color = "#2dd4ee";
    v.udonBehaviour = true;
  }
  if (spec.id === "udonVariableSync") {
    v.udonBehaviour = true;
    const title = objects[1];
    if (title) { title.name = "Titre"; title.vrc.uiText.text = "Udon Variable Sync"; }
    const button = objects[2];
    if (button) button.vrc.uiButton.text = "Sync";
  }
  return objects;
}

// Nom de projet utilisable partout : affichage, nom de scène, fichiers de
// l'export VRChat (zip, .unity, .json). Les caractères interdits dans un nom
// de fichier deviennent des espaces ; un nom vide après nettoyage est refusé
// par l'UI.
export function cleanProjectName(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 64)
    .trim();
}

// Modèle « Map VRChat » : scène minimale valide (VRCWorld — Scene
// Descriptor + spawn —, sol, lumière, caméra, cube, miroir), nommée
// d'après le projet. Pas de Spawn Point séparé : sur VRChat, le spawn
// est le VRCWorld.
export function defaultScene(name = "SampleScene"): SceneData {
  const empty: SceneData = { name, objects: [], scripts: [] };
  const cam = makeObject("camera", empty);
  const light = makeObject("dirLight", empty);
  const ground = makeObject("plane", empty); ground.name = "Ground";
  // Sol par défaut : gris foncé carrelé façon scène par défaut VRChat,
  // logos Udon et TypeScript en alternance (texture procédurale
  // groundTexture.ts). Uniquement les NOUVEAUX projets/modèle : les
  // projets existants (solo sauvegardé, rooms) gardent leur sol (seuls
  // les objets Floor restés à l'ancien preset exact reçoivent le même
  // skin, ADR-0032), la texture ne vit que dans le matériau de ce
  // Ground-ci (réglable / retirable dans Inspector > Mesh Renderer >
  // Texture).
  ground.color = DEFAULT_GROUND_COLOR;
  ground.roughness = 0.92;
  ground.material = {
    ...ground.material,
    textureId: DEFAULT_GROUND_TEXTURE_ID,
    tilingX: DEFAULT_GROUND_TILING,
    tilingY: DEFAULT_GROUND_TILING,
  };
  const cube = makeObject("cube", empty); cube.pos = [0, 0.5, 2];
  const vrcWorld = makeObject("spawn", empty); vrcWorld.pos = [0, 0, -2];
  const mirror = makeObject("mirror", empty);
  return {
    name,
    objects: [vrcWorld, ground, cube, mirror, light, cam],
    scripts: [{ id: newId(), name: "InteractExample", language: "typescript", source: TS_TEMPLATE }],
  };
}

// Modèle « Vide » : caméra + lumière directionnelle seulement, comme une
// scène Unity neuve. Les validations VRChat signaleront le VRCWorld
// manquant (descriptor + spawn) jusqu'à son ajout depuis les prefabs SDK.
export function emptyScene(name = "EmptyScene"): SceneData {
  const empty: SceneData = { name, objects: [], scripts: [] };
  const cam = makeObject("camera", empty);
  const light = makeObject("dirLight", empty);
  return { name, objects: [cam, light], scripts: [] };
}

export function descendants(scene: SceneData, id: string): string[] {
  const out: string[] = [];
  const walk = (pid: string) => {
    for (const o of scene.objects) if (o.parentId === pid) { out.push(o.id); walk(o.id); }
  };
  walk(id);
  return out;
}

// ---------- Export Unity YAML ----------

// Mesh builtin Unity exporté pour chaque kind mesh : les prêts à poser
// composites (escalier, canapé…) s'exportent en primitive simple aux
// dimensions de l'objet, à remplacer par un vrai modèle dans Unity.
const BUILTIN_MESH: Partial<Record<Kind, number>> = {
  cube: 10202, sphere: 10207, capsule: 10208, cylinder: 10206, plane: 10209, quad: 10210,
  mirror: 10210, video: 10210, pedestal: 10206, chair: 10202,
  interactButton: 10202, door: 10202, teleportPad: 10206,
  teleportDestination: 10206, respawnZone: 10202, launchPad: 10202,
  movingPlatform: 10202, pickupProp: 10208, objectPoolSpawner: 10202,
  textPanel: 10210, billboardSign: 10210, imageFrame: 10210,
  urlInputPanel: 10210, bigVideoScreen: 10210, audioZone: 10207,
  placementZoneBox: 10202, sofa: 10202, bed: 10202, table: 10202,
  stairs: 10202, wall: 10202, floor: 10209, ceiling: 10209, ramp: 10202,
  barrier: 10202,
  uiCanvas: 10210, uiPanel: 10210, uiButton: 10210, uiToggle: 10210,
  uiSlider: 10210, uiInputField: 10210, uiText: 10210, uiImage: 10210,
  uiScrollView: 10210, uiDropdown: 10210,
};
const BUILTIN_GUID = "0000000000000000e000000000000000";

export function guidFrom(seed: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193, h3 = 0xdeadbeef, h4 = 0x41c64e6d;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x85ebca6b);
    h3 = Math.imul(h3 ^ c, 0xc2b2ae35); h4 = Math.imul(h4 ^ c, 0x27d4eb2f);
  }
  return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, "0")).join("");
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return [1, 1, 1];
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(5).replace(/0+$/, "").replace(/\.$/, ""));
// Euler degrés -> quaternion, ordre Unity Z puis X puis Y
// (q = qy·qx·qz, unityTransform.ts) : le m_LocalRotation exporté est
// exactement la rotation de l'Inspector, et l'import la relit à
// l'identique (ADR-0039).
const quat = (rot: Vec3): [number, number, number, number] =>
  quatFromEulerDegUnity(rot);

export interface ExportFile {
  path: string;
  content: string;
  // Fichier binaire généré (texture PNG du sol par défaut) : zipFiles
  // écrit ces octets tels quels, content reste "".
  binary?: Uint8Array;
}

/** Nom du .mat généré pour un slot matériau (dédup export/Inspector). */
export function materialNameForSlot(
  slot: MaterialSlotSettings, kind?: string,
): string {
  const m = normalizeMaterial(slot.settings, kind);
  let name = `Mat_${slot.color.replace("#", "")}_r${Math.round(slot.roughness * 100)}_m${Math.round(slot.metalness * 100)}`;
  if (m.shaderId !== "standard") name += `_${m.shaderId.replace(/[^a-z0-9]+/gi, "-")}`;
  if (m.opacity < 1) name += `_a${Math.round(m.opacity * 100)}`;
  if (m.emissionIntensity > 0) name += `_e${m.emissionColor.replace("#", "")}x${Math.round(m.emissionIntensity * 10)}`;
  if (shaderSpec(m.shaderId).preview === "cutout" || m.renderMode === "cutout") {
    name += `_cut${Math.round(m.cutoff * 100)}`;
  }
  if (m.tilingX !== 1 || m.tilingY !== 1) name += `_t${m.tilingX}x${m.tilingY}`;
  if (m.offsetX !== 0 || m.offsetY !== 0) name += `_o${m.offsetX}x${m.offsetY}`;
  if (m.textureId === DEFAULT_GROUND_TEXTURE_ID) name += "_udon-ts";
  if (m.textureId.startsWith("imported:tex:")) name += `_tex${m.textureId.slice(13, 21)}`;
  if (m.normalTextureId) name += `_n${m.normalTextureId.slice(13, 21)}`;
  if (m.emissionTextureId) name += `_em${m.emissionTextureId.slice(13, 21)}`;
  if (m.extraTextureSlots.length) {
    name += `_x${guidFrom(m.extraTextureSlots.map((s) => `${s.property}:${s.textureId}`).join("|")).slice(0, 8)}`;
  }
  if (m.doubleSided) name += "_ds";
  if (m.shaderId === "custom") name += `_${guidFrom(`shader:${m.customShaderName}:${m.customShaderCode}`).slice(0, 8)}`;
  return name;
}

export function materialName(o: GameObjectData): string {
  return materialNameForSlot(objectMaterialSlots(o)[0]!, o.kind);
}

/**
 * Slots matériau d'un objet, ordre du renderer Unity. Le premier slot
 * reflète toujours material/color/roughness/metalness de l'objet (les
 * champs historiques édités par l'Inspector/WebMCP) ; les suivants
 * viennent de `materials` (multi-matériaux importés).
 */
export function objectMaterialSlots(o: GameObjectData): MaterialSlotSettings[] {
  const first: MaterialSlotSettings = {
    color: o.color,
    roughness: o.roughness,
    metalness: o.metalness,
    settings: normalizeMaterial(o.material, o.kind),
  };
  if (!o.materials?.length) return [first];
  const rest = o.materials.slice(1)
    .map((slot) => normalizeMaterialSlot(slot, o.kind))
    .filter((slot): slot is MaterialSlotSettings => slot !== null);
  return [first, ...rest];
}

/**
 * GUID des fichiers d'origine à réinclure à l'export (modèles,
 * textures de tous les slots, .mat sources, terrains) : relus depuis
 * IndexedDB par l'appelant (loadImportedSourceFiles).
 */
export function collectImportedSourceGuids(scene: SceneData): string[] {
  const guids = new Set<string>();
  for (const o of scene.objects) {
    if (o.meshAsset?.sourceGuid) guids.add(o.meshAsset.sourceGuid);
    for (const slot of objectMaterialSlots(o)) {
      for (const guid of materialSourceGuids(slot.settings)) guids.add(guid);
    }
  }
  return [...guids];
}

export interface UnityExportOptions {
  // Blueprint ID du projet : reporté dans le placeholder Scene Descriptor
  // et les métadonnées du zip (round-trip File > Open Project…).
  blueprintId?: string;
  // Prefabs du projet : exportés en Assets/Prefabs/*.prefab + métadonnées.
  prefabs?: ProjectPrefab[];
  // Fichiers d'origine des assets importés (modèles, textures, terrains,
  // ADR-0038) relus depuis IndexedDB : réinclus tels quels, avec leur
  // .meta, pour que les références GUID de la scène restent valides.
  importedSourceFiles?: { path: string; bytes: Uint8Array; metaText?: string; guid: string }[];
}

export function buildUnityExport(scene: SceneData, opts: UnityExportOptions = {}): ExportFile[] {
  const files: ExportFile[] = [];
  // Matériau importé non édité : le .mat d'origine est réinclus tel
  // quel (importedSourceFiles) et référencé par son GUID — shader,
  // textures et réglages Unity exacts. Édité ici (sourceMaterialGuid
  // effacé) ou source absente : .mat régénéré depuis les réglages.
  const includedSourceGuids = new Set(
    (opts.importedSourceFiles ?? []).map((src) => src.guid),
  );
  const materialGuidForSlot = (
    slot: MaterialSlotSettings, kind?: string,
  ): string => {
    const m = normalizeMaterial(slot.settings, kind);
    return m.sourceMaterialGuid && includedSourceGuids.has(m.sourceMaterialGuid)
      ? m.sourceMaterialGuid
      : guidFrom(materialNameForSlot(slot, kind));
  };
  // fileIDs stables par objet
  const ids = new Map<string, { go: number; tr: number; extra: number[] }>();
  scene.objects.forEach((o, i) => {
    const base = 100000 + i * 100;
    ids.set(o.id, { go: base, tr: base + 1, extra: [base + 2, base + 3, base + 4, base + 5, base + 6, base + 7] });
  });
  const childrenOf = (pid: string | null) => scene.objects.filter((o) => o.parentId === pid);
  // Tailles de rect (ADR-0042) sans toucher aux positions éditées :
  // l'export réécrit un vrai RectTransform dont anchoredPosition est
  // recalculée depuis pos (déplacer une pancarte au gizmo survit).
  const rectSizes = layoutRectTransforms(scene.objects, false);
  const objectById = new Map(scene.objects.map((o) => [o.id, o]));
  const spawn = findSpawnObject(scene);
  const vrcWorld = scene.objects.find((o) => o.active && isVrcWorldObject(o));
  const descriptorObject = scene.objects.find((o) => o.active && hasSceneDescriptor(o));
  const docs: string[] = [];
  docs.push(`--- !u!29 &1
RenderSettings:
  m_ObjectHideFlags: 0
  serializedVersion: 9
  m_Fog: 0
  m_FogColor: {r: 0.5, g: 0.5, b: 0.5, a: 1}
  m_FogMode: 3
  m_FogDensity: 0.01
  m_LinearFogStart: 0
  m_LinearFogEnd: 300
  m_AmbientSkyColor: {r: 0.212, g: 0.227, b: 0.259, a: 1}
  m_AmbientEquatorColor: {r: 0.114, g: 0.125, b: 0.133, a: 1}
  m_AmbientGroundColor: {r: 0.047, g: 0.043, b: 0.035, a: 1}
  m_AmbientIntensity: 1
  m_AmbientMode: 0
  m_SkyboxMaterial: {fileID: 10304, guid: ${BUILTIN_GUID}, type: 0}`);
  docs.push(`--- !u!104 &2
LightmapSettings:
  m_ObjectHideFlags: 0
  serializedVersion: 12
  m_GIWorkflowMode: 1
  m_GISettings:
    m_BounceScale: 1
    m_IndirectOutputScale: 1
    m_AlbedoBoost: 1
    m_EnvironmentLightingMode: 0
    m_EnableBakedLightmaps: 1
    m_EnableRealtimeLightmaps: 0`);
  docs.push(`--- !u!157 &3
NavMeshSettings:
  serializedVersion: 2
  m_ObjectHideFlags: 0
  m_BuildSettings:
    serializedVersion: 3
    agentTypeID: 0
    agentRadius: 0.5
    agentHeight: 2
    agentSlope: 45
    agentClimb: 0.4`);

  for (const o of scene.objects) {
    const id = ids.get(o.id);
    if (!id) continue;
    let extraIdx = 0;
    const nextExtra = () => id.extra[extraIdx++] ?? id.go + 50 + extraIdx;
    const components: { fileID: number }[] = [{ fileID: id.tr }];
    const compDocs: string[] = [];

    // Objet RectTransform importé : pas de quad MeshFilter (le vrai
    // composant Image/Text/Canvas, placeholder documenté, dessine le
    // rect dans Unity ; un quad à l'échelle locale serait faux).
    if (isMeshKind(o.kind) && !o.rect) {
      const mf = nextExtra(); const mr = nextExtra();
      components.push({ fileID: mf }, { fileID: mr });
      compDocs.push(`--- !u!33 &${mf}
MeshFilter:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Mesh: ${o.meshAsset?.sourceGuid
        ? `{fileID: ${o.meshAsset.sourceFileId || 4300000}, guid: ${o.meshAsset.sourceGuid}, type: 3}`
        : `{fileID: ${BUILTIN_MESH[o.kind] ?? 10202}, guid: ${BUILTIN_GUID}, type: 0}`}`);
      const materialRefs = objectMaterialSlots(o)
        .map((slot) => `  - {fileID: 2100000, guid: ${materialGuidForSlot(slot, o.kind)}, type: 2}`)
        .join("\n");
      compDocs.push(`--- !u!23 &${mr}
MeshRenderer:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: ${o.rendererEnabled === false ? 0 : 1}
  m_CastShadows: 1
  m_ReceiveShadows: 1
  m_DynamicOccludee: 1
  m_Materials:
${materialRefs}
  m_SortingLayerID: 0
  m_SortingOrder: 0`);
    }
    if (o.collider !== "none" && isMeshKind(o.kind) && !o.rect) {
      const cid = nextExtra();
      components.push({ fileID: cid });
      const cls = o.collider === "box" ? 65 : o.collider === "sphere" ? 135 : 136;
      const name = o.collider === "box" ? "BoxCollider" : o.collider === "sphere" ? "SphereCollider" : "CapsuleCollider";
      const shape = o.collider === "box"
        ? `  m_Size: {x: 1, y: 1, z: 1}\n  m_Center: {x: 0, y: 0, z: 0}`
        : o.collider === "sphere"
          ? `  m_Radius: 0.5\n  m_Center: {x: 0, y: 0, z: 0}`
          : `  m_Radius: 0.5\n  m_Height: 2\n  m_Direction: 1\n  m_Center: {x: 0, y: 0, z: 0}`;
      compDocs.push(`--- !u!${cls} &${cid}
${name}:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Material: {fileID: 0}
  m_IsTrigger: ${o.isTrigger ? 1 : 0}
  m_Enabled: 1
${shape}`);
    }
    if (o.rigidbody.enabled) {
      const rid = nextExtra();
      components.push({ fileID: rid });
      compDocs.push(`--- !u!54 &${rid}
Rigidbody:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  serializedVersion: 2
  m_Mass: ${f(o.rigidbody.mass)}
  m_Drag: 0
  m_AngularDrag: 0.05
  m_UseGravity: ${o.rigidbody.gravity ? 1 : 0}
  m_IsKinematic: ${o.rigidbody.kinematic ? 1 : 0}
  m_Interpolate: 0
  m_Constraints: 0
  m_CollisionDetection: 0`);
    }
    if (isLightKind(o.kind)) {
      const lid = nextExtra();
      components.push({ fileID: lid });
      const [r, g, b] = hexToRgb(o.light.color);
      const type = o.kind === "dirLight" ? 1 : o.kind === "spotLight" ? 0 : 2;
      compDocs.push(`--- !u!108 &${lid}
Light:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: 1
  serializedVersion: 10
  m_Type: ${type}
  m_Color: {r: ${f(r)}, g: ${f(g)}, b: ${f(b)}, a: 1}
  m_Intensity: ${f(o.light.intensity)}
  m_Range: ${f(o.light.range)}
  m_SpotAngle: ${f(o.light.angle)}
  m_Shadows:
    m_Type: 0`);
    }
    if (o.kind === "camera") {
      const cid = nextExtra(); const aid = nextExtra();
      components.push({ fileID: cid }, { fileID: aid });
      compDocs.push(`--- !u!20 &${cid}
Camera:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: 1
  serializedVersion: 2
  m_ClearFlags: 1
  m_BackGroundColor: {r: 0.192, g: 0.302, b: 0.475, a: 0}
  near clip plane: 0.3
  far clip plane: 1000
  field of view: ${f(o.cameraFov)}
  orthographic: 0
  orthographic size: 5
  m_Depth: -1`);
      compDocs.push(`--- !u!81 &${aid}
AudioListener:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: 1`);
    }
    // Composants (VRChat SDK Worlds, Dynamics, Unity allowlistés) :
    // placeholders documentés champ par champ, pilotés par le catalogue
    // VRC_COMPONENT_CATALOG. Le vrai composant se branche dans Unity ;
    // voir README du zip.
    const vrcDocs: { name: string; fields: string; scriptGuid?: string }[] = [];
    const v = normalizeVrc(o.vrc);
    for (const spec of VRC_COMPONENT_CATALOG) {
      // Le descriptor est inhérent au VRCWorld : exporté même si le champ
      // enabled a été perdu à l'import (GUID SDK inconnu hors Unity).
      const enabled = spec.key === "sceneDescriptor"
        ? hasSceneDescriptor(o) : isVrcComponentEnabled(v, spec.key);
      if (!enabled) continue;
      if (spec.key === "udonBehaviour") {
        const attached = o.scriptId ? (scene.scripts ?? []).find((sc) => sc.id === o.scriptId) : undefined;
        if (attached) {
          const compiled = compileScript(attached);
          const inter = normalizeInteraction(o.interaction);
          const methodLabel = INTERACTION_METHODS.find((m) => m.id === inter.method)?.label ?? inter.method;
          const interLines = [
            `  # Interaction paramétrée dans l'éditeur (simulation Play) : méthode « ${methodLabel} », fonction appelée : ${inter.functionName || "automatique (Interact si présente)"}, distance max : ${inter.maxDistance} m${inter.method === "key" ? `, touche : ${inter.key}` : ""}.`,
            inter.text
              ? `  interactionText: ${JSON.stringify(inter.text)} # = Interaction Text de l'UdonBehaviour dans Unity`
              : "  # Texte d'interaction : celui du script (InteractionText) ou par défaut ; règle Interaction Text sur l'UdonBehaviour dans Unity si besoin.",
            `  proximity: ${f(inter.maxDistance)} # = Proximity de l'UdonBehaviour dans Unity (distance d'interaction)`,
            inter.method === "click"
              ? "  # Méthode clic/gâchette = Interact() natif VRChat : rien d'autre à brancher."
              : inter.method === "proximity"
                ? "  # Méthode proximité : dans Unity/VRChat, reproduis-la avec un Collider isTrigger + OnPlayerTriggerEnter dans le script (ou un VRC Pickup Proximity selon le cas)."
                : inter.method === "key"
                  ? `  # Méthode touche ${inter.key} : dans Unity/VRChat, lis la touche dans Update() du script (Input.GetKeyDown(KeyCode.${inter.key})) en vérifiant la distance au joueur.`
                  : "  # Méthode regard/hover : dans Unity/VRChat, reproduis-la par un raycast du joueur dans Update() du script (Networking.LocalPlayer) ou un trigger de visée.",
          ];
          const scriptFieldLines = Object.entries(o.scriptFields ?? {})
            .map(([fieldName, value]) => `  scriptField.${fieldName}: ${JSON.stringify(value)} # valeur du champ public à reporter dans l'Inspector Unity`);
          vrcDocs.push({
            name: `UdonBehaviour — script ${compiled.fileName} (${attached.language === "typescript" ? "converti depuis TypeScript" : "Udon# direct"})`,
            fields: `  # Script attaché dans l'éditeur : Assets/Scripts/${compiled.fileName} (GUID ci-dessous = celui de son .meta).\n  # Dans Unity, le SDK génère le programme UdonSharp depuis ce .cs : vérifie que l'UdonBehaviour pointe sur ce programme, puis règle les champs publics dans l'Inspector.\n${[...interLines, ...scriptFieldLines].join("\n")}`,
            scriptGuid: guidFrom(`script:${compiled.className}`),
          });
        } else {
          const scriptFieldLines = Object.entries(o.scriptFields ?? {})
            .map(([fieldName, value]) => `  scriptField.${fieldName}: ${JSON.stringify(value)} # valeur du champ public à reporter dans l'Inspector Unity`);
          vrcDocs.push({ name: spec.exportName, fields: [`  # Aucun script attaché dans l'éditeur : ${spec.exportNote} Aucun C# arbitraire n'est compatible VRChat.`, ...scriptFieldLines].join("\n") });
        }
        continue;
      }
      const state = v[spec.key];
      const lines: string[] = [];
      if (spec.key === "sceneDescriptor") {
        if (opts.blueprintId?.trim()) lines.push(`  blueprintId: ${opts.blueprintId.trim()}`);
        lines.push(`  capacity: ${f(v.sceneDescriptor.capacity)}`);
        lines.push(`  respawnHeightY: ${f(v.sceneDescriptor.respawnHeight)}`);
        const spawnTr = spawn && (spawn.id === o.id || descendants(scene, o.id).includes(spawn.id))
          ? (ids.get(spawn.id)?.tr ?? id.tr) : id.tr;
        lines.push(`  spawns:\n  - {fileID: ${spawnTr}}`);
      } else if (typeof state === "object") {
        for (const field of spec.fields) {
          const value = (state as Record<string, unknown>)[field.key];
          const rendered = typeof value === "number" ? f(value)
            : typeof value === "boolean" ? (value ? "true" : "false")
            : JSON.stringify(String(value ?? ""));
          const hint = spec.key === "pickup" && field.key === "orientation"
            ? " # Any=0, Grip=1, Gun=2 dans le SDK" : "";
          lines.push(`  ${field.key}: ${rendered}${hint}`);
        }
      }
      lines.push(`  # À brancher dans Unity : ${spec.exportNote}`);
      vrcDocs.push({ name: spec.exportName, fields: lines.join("\n") });
    }
    // Instance d'un prefab officiel du SDK : placeholder documenté qui
    // référence le prefab d'origine du package com.vrchat.worlds (aucune
    // copie inventée du prefab n'est exportée) — dans Unity, on glisse le
    // vrai prefab à la place de cet objet et de ses enfants placeholder.
    const sdkSpec = sdkPrefabSpecOf(o);
    if (sdkSpec) {
      vrcDocs.push({
        name: `Prefab SDK VRChat — ${sdkSpec.fileName}`,
        fields: [
          `  # Instance du prefab officiel du SDK Worlds ${VRC_SDK_WORLDS_VERSION} : ${sdkSpec.label}.`,
          `  # Prefab d'origine (package com.vrchat.worlds, non copié dans ce zip) :`,
          `  #   ${sdkSpec.packagePath}`,
          `  # Dans Unity : glisse ce prefab depuis Packages > VRChat SDK - Worlds > Samples > UdonExampleScene > Prefabs`,
          `  # à la place de cet objet placeholder (et de ses enfants), reporte son Transform, puis : ${sdkSpec.setupNote}`,
        ].join("\n"),
      });
    }
    for (const doc of vrcDocs) {
      const mid = nextExtra();
      components.push({ fileID: mid });
      compDocs.push(`--- !u!114 &${mid}
MonoBehaviour:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: 1
  m_EditorHideFlags: 0
  # PLACEHOLDER VRChat : ${doc.name} — remplace ce script manquant par le
  # composant du SDK Worlds (même nom) dans Unity, puis reporte les champs :
  m_Script: {fileID: 11500000, guid: ${doc.scriptGuid ?? "00000000000000000000000000000000"}, type: 3}
  m_Name:
  m_EditorClassIdentifier:
${doc.fields}`);
    }

    const layerIndex = Math.max(0, LAYERS.indexOf(o.layer));
    docs.push(`--- !u!1 &${id.go}
GameObject:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  serializedVersion: 6
  m_Component:
${components.map((c) => `  - component: {fileID: ${c.fileID}}`).join("\n")}
  m_Layer: ${layerIndex}
  m_Name: ${encodeUnityYamlScalar(o.name)}
  m_TagString: ${encodeUnityYamlScalar(o.tag)}
  m_Icon: {fileID: 0}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: ${o.active ? 1 : 0}`);

    const [qx, qy, qz, qw] = quat(o.rot);
    const parentTr = o.parentId ? (ids.get(o.parentId)?.tr ?? 0) : 0;
    const kids = childrenOf(o.id);
    const childrenYaml = kids.length
      ? "\n" + kids.map((k) => `  - {fileID: ${ids.get(k.id)?.tr ?? 0}}`).join("\n")
      : " []";
    if (o.rect) {
      // RectTransform réécrit tel quel (ADR-0042) : ancres/pivot/
      // sizeDelta d'origine, anchoredPosition recalculée depuis la
      // position locale courante (inverse de layoutRectTransforms).
      const r = o.rect;
      const parent = o.parentId ? objectById.get(o.parentId) : undefined;
      const parentSize = parent?.rect ? rectSizes.get(parent.id) : undefined;
      const size = rectSizes.get(o.id) ?? r.sizeDelta;
      const anchored: [number, number] = parent?.rect && parentSize
        ? [
          o.pos[0] + parent.rect.pivot[0] * parentSize[0]
            - r.anchorMin[0] * parentSize[0]
            + r.pivot[0] * r.sizeDelta[0] - r.pivot[0] * size[0],
          o.pos[1] + parent.rect.pivot[1] * parentSize[1]
            - r.anchorMin[1] * parentSize[1]
            + r.pivot[1] * r.sizeDelta[1] - r.pivot[1] * size[1],
        ]
        : parent
          ? [o.pos[0], o.pos[1]]
          : r.anchoredPosition;
      docs.push(`--- !u!224 &${id.tr}
RectTransform:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_LocalRotation: {x: ${f(qx)}, y: ${f(qy)}, z: ${f(qz)}, w: ${f(qw)}}
  m_LocalPosition: {x: ${f(o.pos[0])}, y: ${f(o.pos[1])}, z: ${f(o.pos[2])}}
  m_LocalScale: {x: ${f(o.scale[0])}, y: ${f(o.scale[1])}, z: ${f(o.scale[2])}}
  m_ConstrainProportionsScale: 0
  m_Children:${childrenYaml}
  m_Father: {fileID: ${parentTr}}
  m_AnchorMin: {x: ${f(r.anchorMin[0])}, y: ${f(r.anchorMin[1])}}
  m_AnchorMax: {x: ${f(r.anchorMax[0])}, y: ${f(r.anchorMax[1])}}
  m_AnchoredPosition: {x: ${f(anchored[0])}, y: ${f(anchored[1])}}
  m_SizeDelta: {x: ${f(r.sizeDelta[0])}, y: ${f(r.sizeDelta[1])}}
  m_Pivot: {x: ${f(r.pivot[0])}, y: ${f(r.pivot[1])}}`);
    } else {
      docs.push(`--- !u!4 &${id.tr}
Transform:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  serializedVersion: 2
  m_LocalRotation: {x: ${f(qx)}, y: ${f(qy)}, z: ${f(qz)}, w: ${f(qw)}}
  m_LocalPosition: {x: ${f(o.pos[0])}, y: ${f(o.pos[1])}, z: ${f(o.pos[2])}}
  m_LocalScale: {x: ${f(o.scale[0])}, y: ${f(o.scale[1])}, z: ${f(o.scale[2])}}
  m_ConstrainProportionsScale: 0
  m_Children:${childrenYaml}
  m_Father: {fileID: ${parentTr}}`);
    }
    docs.push(...compDocs);
  }

  const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${docs.join("\n")}
`;
  const sceneGuid = guidFrom(`scene:${scene.name}`);
  files.push({ path: `Assets/Scenes/${scene.name}.unity`, content: sceneYaml });
  files.push({
    path: `Assets/Scenes/${scene.name}.unity.meta`,
    content: `fileFormatVersion: 2\nguid: ${sceneGuid}\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
  });

  const mats = new Map<string, { slot: MaterialSlotSettings; kind: Kind }>();
  for (const o of scene.objects) {
    if (!isMeshKind(o.kind)) continue;
    for (const slot of objectMaterialSlots(o)) {
      const m = normalizeMaterial(slot.settings, o.kind);
      // .mat source réinclus tel quel : pas de régénération.
      if (m.sourceMaterialGuid && includedSourceGuids.has(m.sourceMaterialGuid)) {
        continue;
      }
      mats.set(materialNameForSlot(slot, o.kind), { slot, kind: o.kind });
    }
  }
  // Shaders custom ShaderLab : vrais fichiers Assets/Shaders/*.shader
  // (+ .meta), référencés par GUID depuis les .mat qui les utilisent.
  // Union : assets du projet (créés dans le clone VS Code, exportés même
  // inutilisés) + copies embarquées des matériaux custom. À nom de
  // fichier égal, la copie du matériau gagne (c'est elle que le .mat
  // référence, éditée en dernier dans l'Inspector ou synchronisée).
  const customShaders = new Map<string, { name: string; code: string }>();
  for (const asset of normalizeCustomShaders(scene.customShaders)) {
    customShaders.set(customShaderAssetFileName(asset), { name: asset.name, code: asset.code });
  }
  for (const { slot, kind } of mats.values()) {
    const m = normalizeMaterial(slot.settings, kind);
    if (m.shaderId === "custom") {
      customShaders.set(customShaderFileName(m), { name: m.customShaderName, code: m.customShaderCode });
    }
  }
  for (const [fileName, m] of customShaders) {
    files.push({ path: `Assets/Shaders/${fileName}`, content: m.code.endsWith("\n") ? m.code : `${m.code}\n` });
    files.push({
      path: `Assets/Shaders/${fileName}.meta`,
      content: `fileFormatVersion: 2\nguid: ${guidFrom(`shader:${m.name}`)}\nShaderImporter:\n  externalObjects: {}\n  defaultTextures: []\n  nonModifiableTextures: []\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    });
  }
  // Texture procédurale du sol par défaut (damier Udon/TypeScript,
  // groundTexture.ts) : vrai PNG généré en code (aucun binaire source
  // dans le repo) + .meta TextureImporter, référencé par GUID depuis
  // le _MainTex des matériaux qui l'utilisent.
  const groundTextureGuid = guidFrom(`texture:${DEFAULT_GROUND_TEXTURE_FILE}`);
  const usesGroundTexture = [...mats.values()]
    .some(({ slot, kind }) => normalizeMaterial(slot.settings, kind).textureId === DEFAULT_GROUND_TEXTURE_ID);
  if (usesGroundTexture) {
    files.push({
      path: `Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}`,
      content: "",
      binary: defaultGroundPngBytes(),
    });
    files.push({
      path: `Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}.meta`,
      content: `fileFormatVersion: 2\nguid: ${groundTextureGuid}\nTextureImporter:\n  internalIDToNameTable: []\n  externalObjects: {}\n  serializedVersion: 13\n  mipmaps:\n    mipMapMode: 0\n    enableMipMap: 1\n    sRGBTexture: 1\n    linearTexture: 0\n    fadeOut: 0\n    borderMipMap: 0\n    mipMapsPreserveCoverage: 0\n    alphaTestReferenceValue: 0.5\n    mipMapFadeDistanceStart: 1\n    mipMapFadeDistanceEnd: 3\n  bumpmap:\n    convertToNormalMap: 0\n    externalNormalMap: 0\n    heightScale: 0.25\n    normalMapFilter: 0\n  isReadable: 0\n  streamingMipmaps: 0\n  streamingMipmapsPriority: 0\n  vTOnly: 0\n  ignoreMasterTextureLimit: 0\n  grayScaleToAlpha: 0\n  generateCubemap: 6\n  cubemapConvolution: 0\n  seamlessCubemap: 0\n  textureFormat: 1\n  maxTextureSize: 2048\n  textureSettings:\n    serializedVersion: 2\n    filterMode: 1\n    aniso: 4\n    mipBias: 0\n    wrapU: 0\n    wrapV: 0\n    wrapW: 0\n  nPOTScale: 1\n  lightmap: 0\n  compressionQuality: 50\n  spriteMode: 0\n  spriteExtrude: 1\n  spriteMeshType: 1\n  alignment: 0\n  spritePivot: {x: 0.5, y: 0.5}\n  spritePixelsToUnits: 100\n  spriteBorder: {x: 0, y: 0, z: 0, w: 0}\n  spriteGenerateFallbackPhysicsShape: 1\n  alphaUsage: 1\n  alphaIsTransparency: 0\n  spriteTessellationDetail: -1\n  textureType: 0\n  textureShape: 1\n  singleChannelComponent: 0\n  flipbookRows: 1\n  flipbookColumns: 1\n  maxTextureSizeSet: 0\n  compressionQualitySet: 0\n  textureFormatSet: 0\n  ignorePngGamma: 0\n  applyGammaDecoding: 0\n  swizzle: 50462976\n  cookieLightType: 0\n  platformSettings: []\n  spriteSheet:\n    serializedVersion: 2\n    sprites: []\n    outline: []\n    physicsShape: []\n    bones: []\n    spriteID: \n    internalID: 0\n    vertices: []\n    indices: \n    edges: []\n    weights: []\n    secondaryTextures: []\n    nameFileIdTable: {}\n  spritePackingTag: \n  pSDRemoveMatte: 0\n  pSDShowRemoveMatteOption: 0\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    });
  }
  for (const [name, { slot, kind }] of mats) {
    // Couleurs matériau Unity fournies en sRGB (même en projet
    // Linear, Unity linéarise pour le shader) : le hex sRGB de
    // l'éditeur est réécrit tel quel dans le .mat régénéré,
    // aller-retour exact avec l'import (ADR-0056, corrige
    // l'ADR-0054 qui écrivait du linéaire et délavait à
    // l'import comme à l'export).
    const [r, g, b] = srgbHexToUnityMaterialRgb(slot.color);
    const m = normalizeMaterial(slot.settings, kind);
    const spec = shaderSpec(m.shaderId);
    const [er, eg, eb] = srgbHexToUnityMaterialRgb(m.emissionColor);
    // Référence shader : fileID built-in vérifié, GUID du .shader custom,
    // sinon placeholder documenté (Standard en attendant + marche à
    // suivre) — jamais de GUID inventé. Voir shaders.ts.
    let shaderRef: string;
    let shaderComment = "";
    if (m.shaderId === "custom") {
      shaderRef = `{fileID: 4800000, guid: ${guidFrom(`shader:${m.customShaderName}`)}, type: 3}`;
      shaderComment = `  # Shader custom : ${m.customShaderName} (Assets/Shaders/${customShaderFileName(m)}, inclus dans ce zip).\n`;
    } else if (spec.builtinFileId !== undefined) {
      shaderRef = `{fileID: ${spec.builtinFileId}, guid: ${BUILTIN_SHADER_GUID}, type: 0}`;
      shaderComment = `  # Shader visé : ${spec.name} (built-in Unity, fileID ${spec.builtinFileId}).\n`;
    } else {
      shaderRef = `{fileID: 46, guid: ${BUILTIN_SHADER_GUID}, type: 0}`;
      shaderComment = `  # Shader visé : ${spec.name}\n`
        + `  # À brancher dans Unity : sélectionne ce matériau, menu Shader > ${spec.name.split("/").join(" > ")}.\n`
        + (spec.platform === "quest"
          ? `  # (Shader VRChat/Mobile du SDK Worlds : son GUID dépend du package installé, il n'est donc pas inventé ici. Les propriétés ci-dessous sont déjà reportées.)\n`
          : `  # (Le GUID/fileID exact de ce shader n'est pas documenté de façon fiable hors Unity : la référence ci-dessous pointe sur Standard en attendant, propriétés déjà reportées.)\n`);
    }
    const floats: string[] = [];
    if (spec.props.includes("smoothness") || m.shaderId === "standard") floats.push(`    - _Glossiness: ${f(1 - slot.roughness)}`);
    if (spec.props.includes("metallic") || m.shaderId === "standard") floats.push(`    - _Metallic: ${f(slot.metalness)}`);
    if (spec.props.includes("cutoff") || m.renderMode === "cutout") floats.push(`    - _Cutoff: ${f(m.cutoff)}`);
    if (m.normalTextureId) floats.push(`    - _BumpScale: ${f(m.normalScale)}`);
    if (m.renderMode) {
      const modeValue = { opaque: 0, cutout: 1, fade: 2, transparent: 3 }[m.renderMode];
      floats.push(`    - _Mode: ${modeValue}`);
    }
    if (m.doubleSided) floats.push("    - _Cull: 0");
    const colors = [`    - _Color: {r: ${f(r)}, g: ${f(g)}, b: ${f(b)}, a: ${f(m.opacity)}}`];
    if (m.albedoProperty === "_BaseMap" || m.albedoProperty === "_BaseColorMap") {
      colors.push(`    - _BaseColor: {r: ${f(r)}, g: ${f(g)}, b: ${f(b)}, a: ${f(m.opacity)}}`);
    }
    if (spec.props.includes("emission") || m.emissionIntensity > 0 || m.emissionTextureId) {
      colors.push(`    - _EmissionColor: {r: ${f(er * m.emissionIntensity)}, g: ${f(eg * m.emissionIntensity)}, b: ${f(eb * m.emissionIntensity)}, a: 1}`);
    }
    // Tous les slots textures du .mat, comme Unity : albédo sous sa
    // propriété d'origine (_MainTex/_BaseMap…) + alias _MainTex quand
    // elle diffère (le shader de remplacement Standard la lit), normal,
    // émission, et les autres slots conservés tels quels.
    const hasGroundTexture = m.textureId === DEFAULT_GROUND_TEXTURE_ID;
    const texEnvLines: string[] = [];
    const texEnv = (
      property: string, guid: string,
      tilingX: number, tilingY: number, offsetX: number, offsetY: number,
    ): void => {
      texEnvLines.push(
        `    - ${property}:`,
        guid
          ? `        m_Texture: {fileID: 2800000, guid: ${guid}, type: 3}`
          : "        m_Texture: {fileID: 0}",
        `        m_Scale: {x: ${f(tilingX)}, y: ${f(tilingY)}}`,
        `        m_Offset: {x: ${f(offsetX)}, y: ${f(offsetY)}}`,
      );
    };
    const texGuid = (id: string): string =>
      id.startsWith("imported:tex:") ? id.slice("imported:tex:".length) : "";
    const albedoGuid = hasGroundTexture ? groundTextureGuid : texGuid(m.textureId);
    if (albedoGuid || (spec.props.includes("tiling")
      && (m.tilingX !== 1 || m.tilingY !== 1 || m.offsetX !== 0 || m.offsetY !== 0))) {
      texEnv(m.albedoProperty, albedoGuid, m.tilingX, m.tilingY, m.offsetX, m.offsetY);
      if (albedoGuid && m.albedoProperty !== "_MainTex") {
        texEnv("_MainTex", albedoGuid, m.tilingX, m.tilingY, m.offsetX, m.offsetY);
      }
    }
    if (m.normalTextureId) {
      texEnv("_BumpMap", texGuid(m.normalTextureId), m.tilingX, m.tilingY, m.offsetX, m.offsetY);
    }
    if (m.emissionTextureId) {
      texEnv("_EmissionMap", texGuid(m.emissionTextureId), m.tilingX, m.tilingY, m.offsetX, m.offsetY);
    }
    for (const extra of m.extraTextureSlots) {
      texEnv(extra.property, texGuid(extra.textureId),
        extra.tilingX, extra.tilingY, extra.offsetX, extra.offsetY);
    }
    const texEnvs = texEnvLines.length
      ? `    m_TexEnvs:\n${texEnvLines.join("\n")}`
      : "    m_TexEnvs: []";
    const keywords: string[] = [];
    if (m.normalTextureId) keywords.push("_NORMALMAP");
    if (m.emissionTextureId || m.emissionIntensity > 0) keywords.push("_EMISSION");
    if (m.renderMode === "cutout") keywords.push("_ALPHATEST_ON");
    if (m.renderMode === "fade") keywords.push("_ALPHABLEND_ON");
    if (m.renderMode === "transparent") keywords.push("_ALPHAPREMULTIPLY_ON");
    const validKeywords = keywords.length
      ? `m_ValidKeywords:\n${keywords.map((k) => `  - ${k}`).join("\n")}`
      : "m_ValidKeywords: []";
    const textureComment = hasGroundTexture
      ? `  # Texture : Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE} (sol par défaut / Floor : damier gris carrelé, logos Udon et TypeScript en alternance ; générée procéduralement par l'éditeur, incluse dans ce zip). _Color teinte la texture.\n`
      : "";
    files.push({
      path: `Assets/Materials/${name}.mat`,
      content: `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  serializedVersion: 8
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_Name: ${encodeUnityYamlScalar(name)}
${shaderComment}${textureComment}  m_Shader: ${shaderRef}
  m_Parent: {fileID: 0}
  m_ModifiedSerializedProperties: 0
  ${validKeywords}
  m_InvalidKeywords: []
  m_LightmapFlags: 4
  m_EnableInstancingVariants: 0
  m_DoubleSidedGI: 0
  m_CustomRenderQueue: -1
  stringTagMap: {}
  disabledShaderPasses: []
  m_SavedProperties:
    serializedVersion: 3
${texEnvs}
    m_Ints: []
${floats.length ? `    m_Floats:\n${floats.join("\n")}` : "    m_Floats: []"}
    m_Colors:
${colors.join("\n")}
`,
    });
    files.push({
      path: `Assets/Materials/${name}.mat.meta`,
      content: `fileFormatVersion: 2\nguid: ${guidFrom(name)}\nNativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: 2100000\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    });
  }

  // Scripts : TypeScript converti en Udon# (.cs) ou Udon# direct exporté
  // tel quel, dans Assets/Scripts/ avec .meta (GUID stable, référencé par
  // l'UdonBehaviour des objets attachés). Un script en erreur n'est jamais
  // exporté en C# faux : sa source et le rapport d'erreurs partent à la place.
  for (const script of scene.scripts ?? []) {
    const compiled = compileScript(script);
    if (compiled.ok && compiled.csharp) {
      files.push({ path: `Assets/Scripts/${compiled.fileName}`, content: compiled.csharp });
      files.push({
        path: `Assets/Scripts/${compiled.fileName}.meta`,
        content: `fileFormatVersion: 2\nguid: ${guidFrom(`script:${compiled.className}`)}\nMonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
      });
    } else {
      const ext = script.language === "typescript" ? "ts" : "cs";
      files.push({ path: `Assets/Scripts/${script.name}.${ext}.source.txt`, content: script.source });
      files.push({
        path: `Assets/Scripts/${script.name}.ERREURS.txt`,
        content: `Script « ${script.name} » (${script.language === "typescript" ? "TypeScript" : "Udon# direct"}) NON exporté en .cs : corrige ces erreurs dans l'éditeur (onglet Scripts) puis réexporte.\n\n`
          + compiled.issues.map((i) => `${i.level === "error" ? "ERREUR" : "Avertissement"}${i.line ? ` ligne ${i.line}` : ""} : ${i.message}`).join("\n") + "\n",
      });
    }
  }

  files.push({
    path: "ProjectSettings/ProjectVersion.txt",
    content: `m_EditorVersion: ${UNITY_REFERENCE_VERSION}\n`,
  });
  // Nom du projet (productName) : relu par File > Open Project… (zip).
  files.push({
    path: "ProjectSettings/ProjectSettings.asset",
    content: `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!129 &1\nPlayerSettings:\n  m_ObjectHideFlags: 0\n  serializedVersion: 26\n  productName: ${scene.name}\n  companyName: DefaultCompany\n`,
  });

  // Prefabs du projet : .prefab YAML (même génération que la scène, objet
  // racine seul — le modèle de prefab de l'éditeur est un GameObject) +
  // .meta. La copie exacte (réglages VRChat, script attaché) voyage aussi
  // dans VRChatEditorProject.json ci-dessous.
  for (const prefab of opts.prefabs ?? []) {
    const root: GameObjectData = { ...structuredClone(prefab.data), parentId: null };
    const prefabScene: SceneData = { name: prefab.name, objects: [root], scripts: scene.scripts ?? [], customShaders: scene.customShaders ?? [] };
    const sceneYaml = buildUnityExport(prefabScene).find((file) => file.path.endsWith(".unity"))?.content ?? "";
    // Un .prefab ne porte pas les réglages de scène (RenderSettings…).
    const yaml = sceneYaml
      .split(/^(?=--- !u!)/m)
      .filter((doc) => !/^--- !u!(29|104|157) /.test(doc))
      .join("");
    const safeName = cleanProjectName(prefab.name) || "Prefab";
    files.push({ path: `Assets/Prefabs/${safeName}.prefab`, content: yaml });
    files.push({
      path: `Assets/Prefabs/${safeName}.prefab.meta`,
      content: `fileFormatVersion: 2\nguid: ${guidFrom(`prefab:${prefab.name}`)}\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    });
  }

  // Assets importés d'un projet Unity réel (ADR-0038) : fichiers
  // d'origine réinclus tels quels (modèles FBX/OBJ/glTF, textures,
  // terrains) à leur chemin d'origine, .meta d'origine si connu (sinon
  // .meta minimal portant le GUID référencé) — la scène exportée les
  // référence par GUID, Unity les retrouve sans réassignation.
  const importedSources = opts.importedSourceFiles ?? [];
  const exportedPaths = new Set(files.map((file) => file.path));
  for (const source of importedSources) {
    if (!exportedPaths.has(source.path)) {
      files.push({ path: source.path, content: "", binary: source.bytes });
      exportedPaths.add(source.path);
    }
    const metaPath = `${source.path}.meta`;
    if (!exportedPaths.has(metaPath)) {
      files.push({
        path: metaPath,
        content: source.metaText
          ?? `fileFormatVersion: 2\nguid: ${source.guid}\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
      });
      exportedPaths.add(metaPath);
    }
  }
  const importedMeshObjects = scene.objects.filter((o) => o.meshAsset);
  const missingImportedSources = importedMeshObjects.filter(
    (o) => o.meshAsset && !importedSources.some((src) => src.guid === o.meshAsset?.sourceGuid),
  );

  // Métadonnées du projet pour rouvrir ce zip dans l'éditeur
  // (File > Open Project…) avec un round-trip exact : Blueprint ID et
  // prefabs du projet, que le YAML Unity seul ne porte pas fidèlement.
  // Ignoré par Unity ; la scène exacte voyage dans <Nom>.scene.json.
  files.push({
    path: "VRChatEditorProject.json",
    content: JSON.stringify({
      format: "unity-vrc-webxr-project",
      version: 1,
      sceneName: scene.name,
      blueprintId: opts.blueprintId ?? "",
      prefabs: opts.prefabs ?? [],
    }, null, 2),
  });
  files.push({
    path: "README-VRChat.md",
    content: `# ${scene.name} — import dans Unity + VRChat

Généré par l'éditeur de map WebXR. Ce n'est pas un build VRChat prêt à publier :
le build & publish se fait obligatoirement dans Unity avec le VRChat SDK.

Versions de référence du projet : **Unity ${UNITY_REFERENCE_VERSION}** et
**VRChat SDK Worlds ${VRC_SDK_WORLDS_VERSION}** (versions supportées par VRChat /
Creator Companion — pas Unity 6). Le fichier
\`ProjectSettings/ProjectVersion.txt\` du zip porte
\`m_EditorVersion: ${UNITY_REFERENCE_VERSION}\`.

## Étapes
1. Installe **Unity ${UNITY_REFERENCE_VERSION}** et crée un projet **Worlds** via le VRChat Creator Companion, qui installe le **VRChat SDK Worlds ${VRC_SDK_WORLDS_VERSION}**. N'ouvre pas le projet avec Unity 6 : VRChat ne le supporte pas.
2. Copie le dossier \`Assets/Scenes\` et \`Assets/Materials\`${usesGroundTexture ? ` (et \`Assets/Textures\` : la texture du sol par défaut / des Floor \`${DEFAULT_GROUND_TEXTURE_FILE}\`, damier Udon/TypeScript, référencée par le matériau du sol / des Floor)` : ""} de ce zip dans le dossier \`Assets\` de ton projet Unity (garde les fichiers \`.meta\` à côté de chaque asset, ils portent les GUID).
3. Ouvre \`Assets/Scenes/${scene.name}.unity\` dans Unity.
4. ${vrcWorld
    ? `Glisse le prefab officiel **VRCWorld** depuis \`Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/VRCWorld.prefab\` à la place de l'objet placeholder **${vrcWorld.name}** (Transform reporté : c'est lui le spawn). Il porte déjà le **VRC Scene Descriptor** : n'ajoute pas de descriptor à la main. Vérifie **Spawns** (le Transform du VRCWorld, ou son enfant Spawn Point s'il existe), **Capacity** et **Respawn Height** (valeurs de l'éditeur en commentaire dans le placeholder).`
    : descriptorObject
      ? `Sélectionne l'objet **${descriptorObject.name}** : remplace son placeholder par le vrai **VRC Scene Descriptor** du SDK Worlds — ou, mieux, glisse le prefab officiel **VRCWorld** (\`Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/VRCWorld.prefab\`) qui le porte déjà avec le spawn. Vérifie **Spawns**, **Capacity** et **Respawn Height**.`
      : "Ajoute le prefab officiel **VRCWorld** depuis `Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/VRCWorld.prefab` : il porte le **VRC Scene Descriptor** et définit le spawn. Place-le là où les joueurs doivent apparaître, puis vérifie **Spawns**, **Capacity** et **Respawn Height**."}
5. Vérifie les matériaux et leurs shaders dans \`Assets/Materials\` : chaque matériau porte le shader choisi dans l'éditeur (Inspector > Mesh Renderer > Shader) avec couleur/opacité, metallic, smoothness = 1 - roughness, émission, cutoff et tiling reportés. Standard, Standard (Specular setup) et Unlit/Color sont référencés directement (fileID built-in Unity) ; les shaders custom partent en vrais fichiers \`Assets/Shaders/*.shader\` (copie aussi ce dossier dans ton projet). Pour les autres shaders — dont les **VRChat/Mobile/*** du SDK, dont le GUID dépend du package installé — le \`.mat\` contient un commentaire « Shader visé : … » : sélectionne le matériau dans Unity puis menu **Shader** > le nom indiqué, les propriétés sont déjà en place.
6. Menu **VRChat SDK > Show Control Panel** : connecte ton compte, onglet Builder, **Build & Test** pour tester en local, puis **Build & Publish** pour publier (compte VRChat avec Trust Rank suffisant requis).

## Scripts (TypeScript → Udon# et Udon# direct)
${(scene.scripts ?? []).length ? (scene.scripts ?? []).map((sc) => {
    const c = compileScript(sc);
    return `- \`Assets/Scripts/${c.ok ? c.fileName : `${sc.name}.ERREURS.txt`}\` — ${sc.language === "typescript" ? "converti depuis le TypeScript de l'éditeur" : "Udon# direct, exporté tel quel"}${c.ok ? "" : " (EN ERREUR : voir le rapport, aucun C# faux n'a été généré)"}.`;
  }).join("\n") : "- Aucun script dans cette map (onglet Scripts de l'éditeur pour en créer)."}
Dans Unity, le SDK Worlds génère le programme UdonSharp depuis chaque .cs ;
vérifie que chaque UdonBehaviour de la scène pointe sur le bon programme et
règle ses champs publics. La compilation Udon finale est validée ici, dans
Unity — l'éditeur convertit/valide la structure, il ne compile pas l'Udon.

## Prefabs SDK VRChat instanciés
${scene.objects.filter((o) => sdkPrefabSpecOf(o)).length ? scene.objects.filter((o) => sdkPrefabSpecOf(o)).map((o) => {
    const spec = sdkPrefabSpecOf(o) as SdkPrefabSpec;
    return `- **${o.name}** — prefab officiel **${spec.label}** (\`${spec.fileName}\`), à glisser depuis \`${spec.packagePath}\` (Packages > VRChat SDK - Worlds > Samples > UdonExampleScene > Prefabs) à la place de l'objet placeholder du même nom (et de ses enfants), Transform reporté. ${spec.setupNote}`;
  }).join("\n") : "- Aucun prefab du SDK instancié dans cette map (panneau Project > Packages > VRChat SDK - Worlds > Prefabs dans l'éditeur)."}
Les prefabs du SDK ne sont **pas copiés** dans ce zip : ils appartiennent au
package \`com.vrchat.worlds\` de ton projet Unity, l'export les référence par
leur chemin d'origine et chaque instance est un placeholder documenté dans la
scène \`.unity\`.

## Prefabs du projet et réouverture dans l'éditeur
${(opts.prefabs ?? []).length ? (opts.prefabs ?? []).map((pf) => `- \`Assets/Prefabs/${cleanProjectName(pf.name) || "Prefab"}.prefab\` — prefab « ${pf.name} » du projet.`).join("\n") : "- Aucun prefab de projet dans cette map (Assets > Create Prefab from Selected dans l'éditeur)."}
Ce zip peut être **rouvert dans l'éditeur** (File > Open Project…) : la scène
exacte (\`${scene.name}.scene.json\`), les scripts attachés, les prefabs et le
Blueprint ID${opts.blueprintId ? ` (\`${opts.blueprintId}\`)` : ""} sont restaurés
tels quels grâce à \`VRChatEditorProject.json\` (fichier de métadonnées de
l'éditeur, ignoré par Unity). Un zip de projet Unity/VRChat sans ces fichiers
s'ouvre aussi : scène .unity YAML, scripts, matériaux et prefabs sont relus
au mieux depuis les fichiers Unity.

## Ce qui est exporté
- Hiérarchie, Transforms (position/rotation/échelle), état actif, Tag et Layer (index).
- Primitives Unity (Cube/Sphere/Capsule/Cylinder/Plane/Quad) via les meshes builtin.
- Lumières Directional/Point/Spot, Camera + AudioListener.
- Colliders Box/Sphere/Capsule (+ Is Trigger) et Rigidbody (masse, gravité, kinematic).

## Limites honnêtes
- Les composants VRChat / Dynamics / Unity allowlistés (VRC_SceneDescriptor, VRC_Pickup, VRC Object Pool, PlayerObject, Placement Zone, Billboard, PhysBones, Contacts, Constraints, Canvas, TextMeshPro, Animator, Particle System…) ne sont **pas** générés : chaque composant actif est un placeholder documenté à l'emplacement exact de l'objet, avec les réglages de l'éditeur reportés en commentaires. Remplace chaque placeholder par le vrai composant dans Unity (SDK Worlds pour les VRC_*, Unity pour Canvas/TextMeshPro/Animator/Particle System).
- Les objets prêts à poser composites (escalier, canapé, lit, table, porte…) s'exportent en primitive Unity simple aux dimensions de l'objet : remplace le mesh par ton modèle dans Unity si tu veux le détail. ${importedMeshObjects.length
    ? `Les ${importedMeshObjects.length} objet(s) à mesh importé d'un projet Unity référencent leur asset d'origine par GUID${importedSources.length ? ` et les ${importedSources.length} fichier(s) source sont réinclus tels quels dans ce zip (copie aussi leurs dossiers dans ton projet Unity, .meta compris)` : ""}${missingImportedSources.length ? ` ; ATTENTION : ${missingImportedSources.length} source(s) absente(s) du stockage local de ce navigateur (${missingImportedSources.slice(0, 5).map((o) => o.meshAsset?.sourcePath).join(", ")}) — leurs références GUID ne se résoudront que dans le projet Unity d'origine` : ""}.`
    : `Aucun mesh externe n'est inclus (seule texture : celle du sol par défaut / des Floor quand un matériau l'utilise, \`Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}\` générée procéduralement).`} Les prefabs officiels du SDK ne sont pas copiés : ils sont référencés par leur chemin dans le package com.vrchat.worlds (voir « Prefabs SDK VRChat instanciés » ci-dessus). Les GUID des matériaux générés sont stables pour ce zip ; si tu déplaces les fichiers sans leurs \`.meta\`, Unity régénérera les GUID et les références casseront.
- Les Layers utilisent les index par défaut d'Unity ; si ton projet définit d'autres layers, réassigne-les.
- L'éclairage n'est pas baké : lance un bake Lightmapping dans Unity si tu veux des lightmaps.
`,
  });
  files.push({ path: `${scene.name}.scene.json`, content: JSON.stringify(scene, null, 2) });
  return files;
}

// ---------- Import ----------

export function parseSceneJson(text: string): SceneData {
  const raw: unknown = JSON.parse(text);
  if (!raw || typeof raw !== "object") throw new Error("JSON de scène invalide.");
  const obj = raw as { name?: unknown; objects?: unknown; scripts?: unknown; customShaders?: unknown; importMeta?: unknown };
  if (!Array.isArray(obj.objects)) throw new Error("JSON de scène invalide : champ objects manquant.");
  const objects = (obj.objects as GameObjectData[]).map((o) => {
    const kind = ALL_KINDS.includes(o.kind as Kind) ? (o.kind as Kind) : "empty";
    const base = makeObject(kind, { name: "", objects: [], scripts: [] });
    // Floor existant resté à l'ancien preset exact : skin du sol par
    // défaut (ADR-0032) ; matériau personnalisé = intact.
    return applyFloorSkinIfLegacyDefault({
      ...base,
      ...o,
      kind,
      rigidbody: { ...base.rigidbody, ...(o.rigidbody ?? {}) },
      light: { ...base.light, ...(o.light ?? {}) },
      // Rétrocompatibilité : les anciens projets/rooms sans les nouveaux
      // champs de composants reçoivent leurs défauts.
      vrc: normalizeVrc(o.vrc),
      material: normalizeMaterial(o.material, kind),
      // Multi-matériaux (ADR-0039) : slots relus défensivement.
      materials: Array.isArray(o.materials)
        ? o.materials.map((slot) => normalizeMaterialSlot(slot, kind))
          .filter((slot): slot is MaterialSlotSettings => slot !== null)
        : undefined,
      interaction: normalizeInteraction(o.interaction),
      // Mesh importé (ADR-0038) : référence conservée si bien formée,
      // géométrie relue depuis IndexedDB par assetId.
      meshAsset: o.meshAsset && typeof o.meshAsset === "object"
        && typeof o.meshAsset.sourceGuid === "string"
        && Array.isArray(o.meshAsset.boundsMin) && Array.isArray(o.meshAsset.boundsMax)
        ? o.meshAsset : undefined,
      // Renderer désactivé / champs de script (ADR-0040) : relus
      // défensivement, absents quand ils valent le défaut.
      rendererEnabled: o.rendererEnabled === false ? false : undefined,
      lodLevel: typeof o.lodLevel === "number" && Number.isFinite(o.lodLevel)
        && o.lodLevel >= 0 ? Math.floor(o.lodLevel) : undefined,
      lodPreviewHidden: o.lodPreviewHidden === true ? true : undefined,
      rect: normalizeRect(o.rect),
      spriteSize: Array.isArray(o.spriteSize) && o.spriteSize.length >= 2
        && Number.isFinite(o.spriteSize[0]) && Number.isFinite(o.spriteSize[1])
        ? [Number(o.spriteSize[0]), Number(o.spriteSize[1])] : undefined,
      scriptFields: o.scriptFields && typeof o.scriptFields === "object"
        && !Array.isArray(o.scriptFields)
        && Object.keys(o.scriptFields).length
        ? Object.fromEntries(
          Object.entries(o.scriptFields)
            .filter(([k, v]) => /^[A-Za-z_][\w.[\]]*$/.test(k) && typeof v === "string")
            .map(([k, v]) => [k, v as string]),
        )
        : undefined,
      id: typeof o.id === "string" && o.id ? o.id : newId(),
    });
  });
  const scripts: ScriptAsset[] = Array.isArray(obj.scripts)
    ? (obj.scripts as ScriptAsset[]).filter(
        (sc) => sc && typeof sc.name === "string" && typeof sc.source === "string"
          && (sc.language === "typescript" || sc.language === "udonsharp"),
      ).map((sc) => ({ ...sc, id: typeof sc.id === "string" && sc.id ? sc.id : newId() }))
    : [];
  // Ancien projet / import : un VRCWorld sans descriptor actif relu du
  // JSON vaut quand même descriptor + spawn (voir normalizeVrcWorldObjects).
  const customShaders = normalizeCustomShaders(obj.customShaders);
  return {
    name: typeof obj.name === "string" ? obj.name : "ImportedScene",
    objects: normalizeVrcWorldObjects(objects),
    scripts,
    // Champ optionnel : absent quand vide (round-trip exact des
    // anciens projets, aucun tableau vide matérialisé).
    ...(customShaders.length ? { customShaders } : {}),
    // Tampon d'import (ADR-0045) relu défensivement, absent si
    // illisible ou projet non importé.
    ...(normalizeSceneImportMeta(obj.importMeta)
      ? { importMeta: normalizeSceneImportMeta(obj.importMeta) } : {}),
  };
}

const MESH_KIND: Record<number, Kind> = { 10202: "cube", 10207: "sphere", 10208: "capsule", 10206: "cylinder", 10209: "plane", 10210: "quad" };

export interface UnityYamlImportOptions {
  // Matériaux du projet par GUID (.mat + .meta) : couleur/roughness/
  // metalness + shader reconnu (commentaire « Shader visé », fileID
  // built-in, GUID d'un .shader du zip) appliqués via le MeshRenderer.
  materialsByGuid?: Map<string, {
    color: string; roughness: number; metalness: number;
    material?: Partial<MaterialSettings>;
  }>;
  // Scripts du projet par GUID de leur .meta : un MonoBehaviour qui
  // référence ce GUID devient le script attaché de l'objet (UdonBehaviour).
  scriptIdByGuid?: Map<string, string>;
  // Repli par nom de fichier (placeholder UdonBehaviour de notre export).
  scriptIdByFileName?: Map<string, string>;
  // Nom de fichier source par GUID (prefab/modèle du zip) : nomme les
  // placeholders d'instances de prefab et reconnaît les prefabs SDK.
  sourceNameByGuid?: Map<string, string>;
  // Vrai quand l'appelant (projectZip) va déplier les instances de
  // prefab : pas d'avertissement « non déplié » ici.
  prefabExpansionPlanned?: boolean;
  onWarning?: (message: string) => void;
  // Composants MonoBehaviour non modélisés, comptés par nom lisible
  // (classe, script du zip, signature reconnue) : quand fourni,
  // l'appelant (projectZip) regroupe scène + prefabs en UN
  // avertissement au lieu d'une ligne par fichier. Sans lui, un
  // avertissement compté est émis via onWarning.
  onUnrecognizedComponents?: (counts: Map<string, number>) => void;
}

/** Une modification d'instance de prefab (m_Modifications Unity). */
export interface UnityPrefabModification {
  targetFileId: number;
  targetGuid: string;
  propertyPath: string;
  value: string;
  objectReference?: { fileId: number; guid: string };
}

/**
 * Cibles racine d'une instance quand le mapping fileID exact est
 * inconnu (modèle FBX sans table du .meta, placeholder source absente,
 * ADR-0042). Unity écrit toujours le transform complet de la racine
 * (position + rotation) et son m_Name ; les overrides d'enfant sont
 * partiels ou portent un autre fileID. Appliquer toutes les
 * modifications m_LocalPosition/m_Name/m_IsActive à la racine — comme
 * avant — déplaçait/renommait/masquait tout le banc dès qu'un enfant
 * (dossier, pancarte, arche) avait un override dans la scène.
 * Renvoie les clés « guid:fileID » des cibles racine transform et
 * GameObject (null si indéterminable : rien n'est appliqué à la
 * racine plutôt que d'y appliquer l'override d'un enfant).
 */
export function prefabRootModificationTargets(
  modifications: UnityPrefabModification[],
): { transformKey: string | null; gameObjectKey: string | null } {
  const keyOf = (m: UnityPrefabModification) => `${m.targetGuid}:${m.targetFileId}`;
  const transformGroups = new Map<string, Set<string>>();
  const gameObjectGroups = new Map<string, Set<string>>();
  for (const mod of modifications) {
    const rootField = mod.propertyPath.split(".")[0] ?? "";
    if (/^(m_LocalPosition|m_LocalRotation|m_LocalScale|m_LocalEulerAnglesHint|m_AnchoredPosition)$/.test(rootField)) {
      const set = transformGroups.get(keyOf(mod)) ?? new Set<string>();
      set.add(mod.propertyPath);
      transformGroups.set(keyOf(mod), set);
    } else if (/^(m_Name|m_IsActive|m_TagString|m_Layer)$/.test(rootField)) {
      const set = gameObjectGroups.get(keyOf(mod)) ?? new Set<string>();
      set.add(rootField);
      gameObjectGroups.set(keyOf(mod), set);
    }
  }
  // Transform racine : groupe complet position xyz + rotation
  // (quaternion xyzw ou hint xyz) ; le premier dans l'ordre du fichier
  // si un enfant est lui aussi complètement overridé.
  let transformKey: string | null = null;
  for (const [key, paths] of transformGroups) {
    const hasPos = ["x", "y", "z"].every((a) => paths.has(`m_LocalPosition.${a}`));
    const hasRot = ["x", "y", "z", "w"].every((a) => paths.has(`m_LocalRotation.${a}`))
      || ["x", "y", "z"].every((a) => paths.has(`m_LocalEulerAnglesHint.${a}`));
    if (hasPos && hasRot) { transformKey = key; break; }
  }
  if (!transformKey) {
    // Unity ne sérialise que les composantes DIFFÉRENTES de la source :
    // un banc seulement déplacé (rotation/échelle inchangées) n'a que
    // m_LocalPosition.* sur sa racine, et un enfant overridé forme un
    // second groupe — exiger le groupe complet perdait la position de
    // la racine (ADR-0043). Le transform racine d'une instance est
    // toujours overridé et écrit en premier : premier groupe portant
    // une position (locale ou ancrée).
    for (const [key, paths] of transformGroups) {
      if ([...paths].some((path) => path.startsWith("m_LocalPosition.")
        || path.startsWith("m_AnchoredPosition."))) {
        transformKey = key;
        break;
      }
    }
    if (!transformKey && transformGroups.size === 1) {
      transformKey = [...transformGroups.keys()][0] ?? null;
    }
  }
  // GameObject racine : premier groupe portant m_Name dans l'ordre du
  // fichier (Unity écrit le nom d'instance de la racine ; un enfant
  // renommé/inactivé forme un groupe ultérieur, souvent plus fourni —
  // le préférer renommait la racine avec le nom de l'enfant).
  let gameObjectKey: string | null = null;
  const named = [...gameObjectGroups.entries()]
    .filter(([, fields]) => fields.has("m_Name"));
  if (named.length) gameObjectKey = named[0]?.[0] ?? null;
  else if (gameObjectGroups.size === 1) {
    gameObjectKey = [...gameObjectGroups.keys()][0] ?? null;
  }
  return { transformKey, gameObjectKey };
}

/** Instance de prefab lue dans un YAML (scène ou prefab imbriqué). */
export interface UnityPrefabInstanceInfo {
  fileId: number;
  sourceGuid: string;
  transformParentFileId: number;
  modifications: UnityPrefabModification[];
  // Objets/composants retirés dans l'instance (m_RemovedGameObjects /
  // m_RemovedComponents, ADR-0042) : sans eux, un banc retiré dans la
  // scène réapparaissait à sa place de prefab.
  removedGameObjects: { fileId: number; guid: string }[];
  removedComponents: { fileId: number; guid: string }[];
  // Composants ajoutés sur un enfant du prefab (m_AddedComponents) :
  // cible source + fileID du document ajouté dans ce fichier.
  addedComponents: {
    targetFileId: number; targetGuid: string; addedFileId: number;
  }[];
  /** Objet placeholder créé en attendant le dépliage (projectZip). */
  placeholderObjectId: string;
}

/**
 * Résultat détaillé du parse YAML : la scène + les correspondances
 * fileID Unity -> objets, indispensables pour déplier les instances de
 * prefab (modifications ciblées par fileID), reparenter les enfants
 * ajoutés sous un transform « stripped » et résoudre les meshes/terrains
 * par GUID (ADR-0038).
 */
export interface UnityYamlDetailed {
  scene: SceneData;
  goFileIdToObjectId: Map<number, string>;
  transformFileIdToObjectId: Map<number, string>;
  componentFileIdToObjectId: Map<number, string>;
  fatherFileIdByObjectId: Map<string, number>;
  prefabInstances: UnityPrefabInstanceInfo[];
  strippedFileIdToPrefab: Map<number, {
    prefabInstanceFileId: number; correspondingFileId: number;
    correspondingGuid: string; cls: number;
  }>;
  meshRefByObjectId: Map<string, { fileId: number; guid: string }>;
  terrainRefByObjectId: Map<string, { fileId: number; guid: string }>;
  materialGuidsByObjectId: Map<string, string[]>;
  // Classe Unity de chaque composant par fileID (23 MeshRenderer,
  // 108 Light, 114 MonoBehaviour + nom de classe lisible…) : permet
  // d'appliquer les modifications d'instance de prefab au bon champ
  // (m_Enabled d'un renderer ≠ m_Enabled d'un script).
  componentInfoByFileId: Map<number, { cls: number; className: string }>;
  // Sprite (SpriteRenderer 212, Image/RawImage UI) par objet : texture
  // à résoudre dans le zip (projectZip), comme les meshes par GUID.
  spriteRefByObjectId: Map<string, { fileId: number; guid: string }>;
  // Composants ajoutés sur un enfant de prefab : documents dont
  // m_GameObject est un GameObject « stripped » de ce fichier. Le
  // dépliage (projectZip) les rattache à l'objet cloné correspondant
  // (image/texte/mesh ajouté sur une arche ou un banc de prefab).
  addedComponentDocs: {
    fileId: number; cls: number; className: string; body: string;
    strippedGoFileId: number;
  }[];
  // Niveaux LOD dont le renderer est un document stripped (enfant de
  // prefab imbriqué) : résolus après dépliage par projectZip.
  lodByStrippedFileId: Map<number, { level: number; previewHidden: boolean }>;
  // Meshes embarqués dans ce fichier (documents !u!43, référencés
  // par fileID sans GUID : chemins/anneaux sculptés de la vallée,
  // overrides m_Mesh d'instance) : projectZip décode leur
  // m_VertexData (unityMesh.ts) et les persiste comme les autres
  // géométries importées (ADR-0054).
  embeddedMeshDocs: Map<number, { name: string; body: string }>;
}

// Classes réelles du SDK/Unity (m_EditorClassIdentifier) -> composants de
// l'éditeur. Les placeholders de notre propre export sont reconnus par leur
// nom documenté (exportName du catalogue).
export const UNITY_CLASS_TO_COMPONENT: Record<string, VrcComponentKey> = {
  VRCSceneDescriptor: "sceneDescriptor",
  VRCObjectSync: "objectSync",
  VRCPickup: "pickup",
  VRCStation: "station",
  VRCMirrorReflection: "mirror",
  VRCVideoPlayer: "videoPlayer",
  VRCPortalMarker: "portalMarker",
  VRCAudioSource: "audioSource",
  VRCSpatialAudioSource: "spatialAudio",
  VRCAvatarPedestal: "avatarPedestal",
  VRCUIShape: "uiShape",
  UdonBehaviour: "udonBehaviour",
  VRCObjectPool: "objectPool",
  VRCPlayerObject: "playerObject",
  VRCEnablePersistence: "enablePersistence",
  VRCUrlInputField: "urlInputField",
  VRCPlacementZone: "placementZone",
  VRCBillboard: "billboard",
  VRCVelocityTracker: "velocityTracker",
  VRCCameraDolly: "cameraDolly",
  VRCPhysBone: "physBone",
  VRCPhysBoneCollider: "physBoneCollider",
  VRCPhysBoneRoot: "physBoneRoot",
  VRCContactSender: "contactSender",
  VRCContactReceiver: "contactReceiver",
  VRCPositionConstraint: "constraint",
  VRCRotationConstraint: "constraint",
  VRCScaleConstraint: "constraint",
  VRCParentConstraint: "constraint",
  VRCAimConstraint: "constraint",
  VRCLookAtConstraint: "constraint",
  // Unity UI / TextMeshPro (MonoBehaviours du catalogue).
  CanvasScaler: "canvasScaler",
  GraphicRaycaster: "graphicRaycaster",
  Button: "uiButton",
  Toggle: "uiToggle",
  Slider: "uiSlider",
  TMP_InputField: "uiInputField",
  InputField: "uiInputField",
  Text: "uiText",
  TextMeshProUGUI: "textMeshPro",
  TextMeshPro: "textMeshPro",
  Image: "uiImage",
  RawImage: "uiImage",
  LayoutGroup: "layoutGroup",
  HorizontalLayoutGroup: "layoutGroup",
  VerticalLayoutGroup: "layoutGroup",
  GridLayoutGroup: "layoutGroup",
  ContentSizeFitter: "contentSizeFitter",
  ScrollRect: "scrollRect",
  TMP_Dropdown: "uiDropdown",
  Dropdown: "uiDropdown",
};

// Alias de champs Unity -> champs du catalogue, pour relire les vraies
// valeurs sérialisées (m_text, m_Interactable…) et pas seulement les
// placeholders de notre export.
export const UNITY_FIELD_ALIASES: Record<string, string[]> = {
  text: ["m_text", "m_Text"],
  fontSize: ["m_fontSize", "m_FontSize"],
  orthographic: ["m_isOrthographic"],
  autoSizing: ["m_enableAutoSizing"],
  fontSizeMin: ["m_fontSizeMin"],
  fontSizeMax: ["m_fontSizeMax"],
  interactable: ["m_Interactable"],
  isOn: ["m_IsOn"],
  minValue: ["m_MinValue"],
  maxValue: ["m_MaxValue"],
  value: ["m_Value"],
  wholeNumbers: ["m_WholeNumbers"],
  preserveAspect: ["m_PreserveAspect"],
  raycastTarget: ["m_RaycastTarget"],
  spacing: ["m_Spacing"],
  horizontal: ["m_Horizontal"],
  vertical: ["m_Vertical"],
  scrollSensitivity: ["m_ScrollSensitivity"],
  characterLimit: ["m_CharacterLimit"],
  scaleFactor: ["m_ScaleFactor"],
  capacity: ["capacity"],
  respawnHeight: ["respawnHeightY", "respawnHeight"],
  poolSize: ["poolSize", "m_PoolSize"],
  proximity: ["proximity", "m_Proximity"],
  pull: ["pull"],
  spring: ["spring"],
  gravity: ["gravity"],
  radius: ["radius"],
  height: ["height"],
  weight: ["weight"],
};

export function parseUnityYaml(
  text: string,
  fileName: string,
  opts: UnityYamlImportOptions = {},
): SceneData {
  return parseUnityYamlDetailed(text, fileName, opts).scene;
}

export function parseUnityYamlDetailed(
  text: string,
  fileName: string,
  opts: UnityYamlImportOptions = {},
): UnityYamlDetailed {
  if (!text.startsWith("%YAML")) {
    throw new Error("Fichier .unity binaire (ou non-YAML) : réexporte la scène en Force Text (Project Settings > Editor > Asset Serialization = Force Text) puis réimporte-la. Aucun export corrompu n'a été produit.");
  }
  const docs = text.split(/^--- !u!(\d+) &(-?\d+)( stripped)?\s*$/m);
  // docs: [prefix, classId, fileId, stripped?, body, ...]
  interface Doc { cls: number; fileId: number; body: string; stripped: boolean }
  const parsed: Doc[] = [];
  for (let i = 1; i + 3 <= docs.length - 1; i += 4) {
    parsed.push({
      cls: Number(docs[i]), fileId: Number(docs[i + 1]),
      stripped: Boolean(docs[i + 2]), body: docs[i + 3] ?? "",
    });
  }
  // [ \t]* et jamais \s* après « : » : \s traverse les sauts de ligne,
  // donc un champ à valeur vide (m_EditorClassIdentifier: suivi du
  // champ suivant) capturait la ligne suivante — c'est de là que
  // venaient les « composants non reconnus : 0, 2, m_Navigation,
  // serializationData… » du rapport d'import réel (ADR-0040).
  const field = (body: string, name: string) =>
    new RegExp(`^[ \\t]*${name}:[ \\t]*(.*)$`, "m").exec(body)?.[1]?.trim();
  // Valeur chaîne décodée façon Unity (\xE9 -> é, \n, guillemets) :
  // relire le scalaire brut donnait « Vall xE9e » (ADR-0044).
  const fieldString = (body: string, name: string): string | undefined => {
    const raw = field(body, name);
    return raw === undefined ? undefined : decodeUnityYamlScalar(raw);
  };
  const num = (body: string, name: string): number | undefined => {
    const raw = field(body, name);
    if (raw === undefined) return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
  };
  const vec = (body: string, name: string, fallback: Vec3 = [0, 0, 0]): Vec3 => {
    const m = new RegExp(`${name}: \\{x: ([-\\d.eE]+), y: ([-\\d.eE]+), z: ([-\\d.eE]+)`).exec(body);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : fallback;
  };
  // Quaternion Unity -> euler degrés Unity (ordre ZXY, inverse exact
  // de l'export) : voir unityTransform.ts / ADR-0039.
  const quatToEulerDeg = (x: number, y: number, z: number, w: number): Vec3 =>
    eulerDegFromQuatUnity([x, y, z, w]);
  const rgbToHex = (body: string, name: string): string | undefined => {
    const m = new RegExp(`${name}: \\{r: ([-\\d.eE]+), g: ([-\\d.eE]+), b: ([-\\d.eE]+)`).exec(body);
    if (!m) return undefined;
    const chan = (v: string) => Math.max(0, Math.min(255, Math.round(Number(v) * 255)))
      .toString(16).padStart(2, "0");
    return `#${chan(m[1] ?? "1")}${chan(m[2] ?? "1")}${chan(m[3] ?? "1")}`;
  };
  // Alpha d'une couleur Unity sérialisée (m_Color / m_fontColor) :
  // une Image/Sprite/texte à alpha 0 est invisible dans Unity — le
  // relire seulement en RGB le rendait blanc opaque ici (ADR-0051).
  const colorAlpha = (body: string, name: string): number | undefined => {
    const m = new RegExp(
      `${name}: \\{r: [-\\d.eE]+, g: [-\\d.eE]+, b: [-\\d.eE]+, a: ([-\\d.eE]+)\\}`,
    ).exec(body);
    if (!m) return undefined;
    const value = Number(m[1]);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
  };
  const gameObjects = new Map<number, Doc>();
  const transforms = new Map<number, Doc>(); // fileId transform -> doc
  const trByGo = new Map<number, Doc>();
  const meshByGo = new Map<number, Kind>();
  const materialByGo = new Map<number, string>();
  const colliderByGo = new Map<number, { type: GameObjectData["collider"]; isTrigger: boolean }>();
  const rigidbodyByGo = new Map<number, GameObjectData["rigidbody"]>();
  const lightByGo = new Map<number, { kind: Kind; intensity?: number; range?: number; angle?: number; color?: string }>();
  const cameraByGo = new Map<number, number>();
  const monoByGo = new Map<number, Doc[]>();
  const unityCompByGo = new Map<number, VrcComponentKey[]>();
  const meshRefByGo = new Map<number, { fileId: number; guid: string }>();
  const terrainRefByGo = new Map<number, { fileId: number; guid: string }>();
  const materialGuidsByGo = new Map<number, string[]>();
  const componentToGo = new Map<number, number>();
  const componentInfoByFileId: UnityYamlDetailed["componentInfoByFileId"] = new Map();
  const rendererEnabledByGo = new Map<number, boolean>();
  // RectTransform (224) par GameObject, SpriteRenderer (212) et
  // TextMesh (102) : pancartes/images/UI d'un projet réel (ADR-0042).
  const rectByGo = new Map<number, RectTransformData>();
  const spriteByGo = new Map<number, {
    fileId: number; guid: string; size: [number, number];
    flipX: boolean; flipY: boolean; color?: string; alpha?: number;
  }>();
  const textMeshByGo = new Map<number, {
    text: string; fontSize: number; color?: string; alpha?: number;
  }>();
  // Renderer réellement présent (MeshRenderer 23, Skinned 137,
  // Sprite 212, Terrain 218, Billboard 222) : un MeshFilter SEUL
  // (collider/trigger invisible dans Unity) ne rend rien (ADR-0051).
  const hasRendererByGo = new Set<number>();
  const meshFilterByGo = new Set<number>();
  // CanvasGroup (225) : alpha appliqué à l'objet et ses descendants.
  const canvasGroupAlphaByGo = new Map<number, number>();
  const addedComponentDocs: UnityYamlDetailed["addedComponentDocs"] = [];
  const strippedGoFileIds = new Set(
    parsed.filter((d) => d.stripped && d.cls === 1).map((d) => d.fileId),
  );
  // LODGroup (classe 205) : groupes bruts (niveaux -> fileID des
  // renderers), résolus après la boucle quand componentToGo est
  // complet — un LODGroup peut précéder ses renderers dans le fichier.
  const lodGroupsRaw: number[][][] = [];
  // SkinnedMeshRenderer (classe 137) par GameObject.
  const skinnedByGo = new Set<number>();
  // Nom de classe lisible d'un MonoBehaviour : m_EditorClassIdentifier
  // (« Assembly::Namespace.Classe », souvent VIDE dans les vrais
  // projets), sinon signature des champs sérialisés (UdonBehaviour =
  // serializationData/programSource, Selectable UI = m_Navigation…),
  // sinon nom du script du zip par GUID, sinon « script de package ».
  const monoClassName = (body: string): string => {
    const classId = fieldString(body, "m_EditorClassIdentifier") ?? "";
    const fromId = classId.split("::").pop()?.split(".").filter(Boolean).pop() ?? "";
    if (/^[A-Za-z_]\w*$/.test(fromId)) return fromId;
    const has = (name: string): boolean =>
      new RegExp(`^[ \\t]*${name}:`, "m").test(body);
    if (has("serializationData") || has("programSource")) return "UdonBehaviour";
    if (has("spawns") && has("capacity")) return "VRCSceneDescriptor";
    if (has("m_IsOn")) return "Toggle";
    if (has("m_MinValue") && has("m_MaxValue")) return "Slider";
    if (has("m_Options") && has("m_Template")) return "TMP_Dropdown";
    if (has("m_Placeholder") && has("m_TextComponent")) return "TMP_InputField";
    // TMP : m_isOrthographic distingue TextMeshProUGUI (Canvas, 1)
    // de TextMeshPro 3D hors Canvas (0, texte échelonné × 0,1 par
    // TMP, ADR-0053) — les deux partagent la même signature.
    if (has("m_text") || has("m_fontAsset")) {
      return /^\s*m_isOrthographic:\s*1\s*$/m.test(body)
        ? "TextMeshProUGUI" : "TextMeshPro";
    }
    if (has("m_Sprite") || has("m_PreserveAspect")) return "Image";
    if (has("m_Texture") && has("m_UVRect")) return "RawImage";
    if (has("m_ScrollSensitivity") || has("m_Content")) return "ScrollRect";
    if (has("m_Padding") && has("m_Spacing")) return "LayoutGroup";
    if (has("m_HorizontalFit") || has("m_VerticalFit")) return "ContentSizeFitter";
    if (has("m_UiScaleMode") || has("m_ReferenceResolution")) return "CanvasScaler";
    if (has("m_IgnoreReversedGraphics")) return "GraphicRaycaster";
    if (has("m_OnClick")) return "Button";
    if (has("m_Navigation") && has("m_Interactable")) return "Selectable UI (Button/Toggle/Slider)";
    const scriptGuid = /m_Script: \{fileID: \d+, guid: ([0-9a-fA-F]{32})/.exec(body)?.[1]?.toLowerCase();
    const sourceName = scriptGuid ? opts.sourceNameByGuid?.get(scriptGuid) : undefined;
    if (sourceName) return sourceName.replace(/\.(cs|ts)$/i, "");
    if (scriptGuid && scriptGuid !== "00000000000000000000000000000000") {
      return `script de package (GUID …${scriptGuid.slice(-6)})`;
    }
    return "MonoBehaviour sans classe identifiable";
  };
  const prefabDocs: Doc[] = [];
  const strippedFileIdToPrefab: UnityYamlDetailed["strippedFileIdToPrefab"] = new Map();
  // Meshes embarqués (!u!43) collectés avant la boucle : un
  // MeshFilter peut précéder le document Mesh qu'il référence par
  // fileID sans GUID (ADR-0054).
  const embeddedMeshDocs: UnityYamlDetailed["embeddedMeshDocs"] = new Map();
  for (const d of parsed) {
    if (d.cls === 43 && !d.stripped) {
      embeddedMeshDocs.set(d.fileId, {
        name: fieldString(d.body, "m_Name") ?? "Mesh embarqué",
        body: d.body,
      });
    }
  }
  for (const d of parsed) {
    if (d.stripped) {
      // Document « stripped » : enfant d'une instance de prefab présent
      // dans le fichier pour porter overrides/ajouts. Il ne devient pas
      // un GameObject fantôme (nom par défaut, échelle 0 : le bug qui
      // rendait les projets réels quasi vides) ; le dépliage du prefab
      // (projectZip) le rattache à l'objet cloné correspondant.
      const corr = /m_CorrespondingSourceObject: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(d.body);
      const inst = Number(/m_PrefabInstance: \{fileID: (-?\d+)\}/.exec(d.body)?.[1] ?? 0);
      strippedFileIdToPrefab.set(d.fileId, {
        prefabInstanceFileId: inst,
        correspondingFileId: Number(corr?.[1] ?? 0),
        correspondingGuid: (corr?.[2] ?? "").toLowerCase(),
        cls: d.cls,
      });
      continue;
    }
    if (d.cls === 1001) { prefabDocs.push(d); continue; }
    if (d.cls === 1) gameObjects.set(d.fileId, d);
    componentInfoByFileId.set(d.fileId, {
      cls: d.cls,
      className: d.cls === 114 ? monoClassName(d.body) : "",
    });
    const goRef = Number(/m_GameObject: \{fileID: (-?\d+)\}/.exec(d.body)?.[1] ?? 0);
    if (goRef) componentToGo.set(d.fileId, goRef);
    if (d.cls === 4 || d.cls === 224) { // Transform / RectTransform
      transforms.set(d.fileId, d);
      if (goRef) trByGo.set(goRef, d);
      if (d.cls === 224 && goRef) {
        const pair = (name: string, fallback: [number, number]): [number, number] => {
          const m = new RegExp(`${name}: \\{x: ([-\\d.eE]+), y: ([-\\d.eE]+)`).exec(d.body);
          return m ? [Number(m[1]), Number(m[2])] : fallback;
        };
        rectByGo.set(goRef, {
          anchorMin: pair("m_AnchorMin", [0.5, 0.5]),
          anchorMax: pair("m_AnchorMax", [0.5, 0.5]),
          anchoredPosition: pair("m_AnchoredPosition", [0, 0]),
          sizeDelta: pair("m_SizeDelta", [100, 100]),
          pivot: pair("m_Pivot", [0.5, 0.5]),
        });
      }
    }
    if (!goRef) continue;
    // Composant ajouté sur un enfant de prefab : son m_GameObject est
    // le GameObject stripped de l'enfant. Il ne s'attache à aucun objet
    // de ce fichier ; projectZip le rattache au clone déplié.
    if (strippedGoFileIds.has(goRef) && d.cls !== 4 && d.cls !== 224) {
      addedComponentDocs.push({
        fileId: d.fileId, cls: d.cls,
        className: d.cls === 114 ? monoClassName(d.body) : "",
        body: d.body, strippedGoFileId: goRef,
      });
      continue;
    }
    if (d.cls === 212) { // SpriteRenderer
      const spriteRef = /m_Sprite: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(d.body);
      const sizeM = /m_Size: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/.exec(d.body);
      hasRendererByGo.add(goRef);
      if (field(d.body, "m_Enabled") === "0") rendererEnabledByGo.set(goRef, false);
      spriteByGo.set(goRef, {
        fileId: Number(spriteRef?.[1] ?? 0),
        guid: (spriteRef?.[2] ?? "").toLowerCase(),
        size: sizeM ? [Number(sizeM[1]), Number(sizeM[2])] : [1, 1],
        flipX: field(d.body, "m_FlipX") === "1",
        flipY: field(d.body, "m_FlipY") === "1",
        color: rgbToHex(d.body, "m_Color"),
        alpha: colorAlpha(d.body, "m_Color"),
      });
    }
    if (d.cls === 102) { // TextMesh
      textMeshByGo.set(goRef, {
        text: fieldString(d.body, "m_Text") ?? "",
        fontSize: num(d.body, "m_FontSize") ?? 0,
        color: rgbToHex(d.body, "m_Color"),
        alpha: colorAlpha(d.body, "m_Color"),
      });
    }
    if (d.cls === 225) { // CanvasGroup : alpha du groupe UI
      if (field(d.body, "m_Enabled") !== "0") {
        const alpha = num(d.body, "m_Alpha");
        if (alpha !== undefined && alpha < 1) {
          canvasGroupAlphaByGo.set(goRef, Math.max(0, alpha));
        }
      }
    }
    // Renderers sans mesh propre modélisé (Trail 96, Line 120,
    // ParticleSystemRenderer 199, Billboard 222) : leur m_Enabled
    // compte quand même si l'objet porte aussi un mesh.
    if ([96, 120, 199, 222].includes(d.cls)) {
      hasRendererByGo.add(goRef);
      if (field(d.body, "m_Enabled") === "0") rendererEnabledByGo.set(goRef, false);
    }
    if (d.cls === 33 || d.cls === 137) { // MeshFilter / SkinnedMeshRenderer
      if (d.cls === 33) meshFilterByGo.add(goRef);
      const meshRef = /m_Mesh: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(d.body);
      const meshId = Number(meshRef?.[1] ?? 0);
      const meshGuid = (meshRef?.[2] ?? "").toLowerCase();
      if (meshGuid && meshGuid !== "0000000000000000f000000000000000"
        && meshGuid !== "0000000000000000e000000000000000") {
        // Mesh d'asset (FBX/OBJ/glTF/.asset) : résolu par GUID côté
        // projectZip ; en attendant, placeholder bounds 1 m signalé.
        meshRefByGo.set(goRef, { fileId: meshId, guid: meshGuid });
        meshByGo.set(goRef, "cube");
      } else if (!meshGuid && meshId !== 0 && embeddedMeshDocs.has(meshId)) {
        // Mesh embarqué dans ce fichier (!u!43 référencé par
        // fileID sans GUID : chemin sculpté de la vallée, transform
        // identité, géométrie en coordonnées monde locale) :
        // décodé par projectZip, placeholder aux bounds m_LocalAABB
        // en attendant — jamais le cube unité à l'origine (ADR-0054).
        meshRefByGo.set(goRef, { fileId: meshId, guid: "" });
        meshByGo.set(goRef, "cube");
      } else if (meshId !== 0) {
        meshByGo.set(goRef, MESH_KIND[meshId] ?? "cube");
      }
      // m_Mesh: {fileID: 0} (None) : aucun mesh dans Unity — ne pas
      // inventer un cube blanc (ADR-0051).
    }
    if (d.cls === 218) { // Terrain : TerrainData par GUID
      hasRendererByGo.add(goRef);
      const terrainRef = /m_TerrainData: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(d.body);
      if (terrainRef?.[2]) {
        terrainRefByGo.set(goRef, {
          fileId: Number(terrainRef[1] ?? 0), guid: terrainRef[2].toLowerCase(),
        });
        meshByGo.set(goRef, "cube");
      }
    }
    if (d.cls === 23 || d.cls === 137) { // MeshRenderer : matériaux
      hasRendererByGo.add(goRef);
      if (field(d.body, "m_Enabled") === "0") rendererEnabledByGo.set(goRef, false);
      // Slots m_Materials dans l'ordre, slot vide {fileID: 0} compris :
      // le sauter décalait les sous-meshes et le blanc par défaut
      // remplaçait le slot None (ADR-0051). GUID "" = slot vide.
      const materialsBlock = /m_Materials:\s*\n((?:[ \t]*- \{[^}]+\}\s*\n?)+)/
        .exec(d.body)?.[1] ?? "";
      const guids = [...materialsBlock.matchAll(
        /- \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/g,
      )].map((m) => (m[2] ?? "").toLowerCase());
      if (guids.length) {
        materialByGo.set(goRef, guids.find((g) => g) ?? "");
        materialGuidsByGo.set(goRef, guids);
      }
    }
    if (d.cls === 137) skinnedByGo.add(goRef); // SkinnedMeshRenderer
    if (d.cls === 205) { // LODGroup : m_LODs[].renderers[].renderer
      const levels: number[][] = [];
      const lodsBlock = /m_LODs:\s*\n([\s\S]*?)(?=\n  m_FadeMode:|\n  m_AnimateCrossFading:|\n  m_LastLODIsBillboard:|\n  m_LocalReferencePoint:|$)/.exec(d.body)?.[1] ?? "";
      for (const levelBlock of lodsBlock.split(/^  - screenRelativeHeight:/m).slice(1)) {
        const renderers = [...levelBlock.matchAll(/renderer: \{fileID: (-?\d+)\}/g)]
          .map((m) => Number(m[1] ?? 0)).filter((id) => id !== 0);
        levels.push(renderers);
      }
      if (levels.length) lodGroupsRaw.push(levels);
    }
    if (d.cls === 65 || d.cls === 135 || d.cls === 136) {
      colliderByGo.set(goRef, {
        type: d.cls === 65 ? "box" : d.cls === 135 ? "sphere" : "capsule",
        isTrigger: field(d.body, "m_IsTrigger") === "1",
      });
    }
    if (d.cls === 54) {
      rigidbodyByGo.set(goRef, {
        enabled: true,
        mass: num(d.body, "m_Mass") ?? 1,
        gravity: field(d.body, "m_UseGravity") !== "0",
        kinematic: field(d.body, "m_IsKinematic") === "1",
      });
    }
    if (d.cls === 108) {
      const t = Number(field(d.body, "m_Type") ?? 1);
      lightByGo.set(goRef, {
        kind: t === 1 ? "dirLight" : t === 2 ? "pointLight" : "spotLight",
        intensity: num(d.body, "m_Intensity"),
        range: num(d.body, "m_Range"),
        angle: num(d.body, "m_SpotAngle"),
        color: rgbToHex(d.body, "m_Color"),
      });
    }
    if (d.cls === 20) cameraByGo.set(goRef, num(d.body, "field of view") ?? 60);
    if (d.cls === 114) {
      const list = monoByGo.get(goRef) ?? [];
      list.push(d);
      monoByGo.set(goRef, list);
    }
    const unityComp: VrcComponentKey | undefined =
      d.cls === 223 ? "canvas"
      : d.cls === 95 ? "animator"
      : d.cls === 198 ? "particleSystem"
      : d.cls === 82 ? "audioSource"
      : undefined;
    if (unityComp) {
      const list = unityCompByGo.get(goRef) ?? [];
      list.push(unityComp);
      unityCompByGo.set(goRef, list);
    }
  }
  // Résolution LOD : niveau le plus fin présent dans chaque groupe =
  // affiché (même si Unity avait sérialisé son renderer désactivé,
  // état courant du LODGroup dans l'éditeur), niveaux suivants masqués
  // dans l'aperçu seulement. Sans ça, tous les LOD se superposent —
  // ou, si seul le LOD courant était activé dans le YAML, le modèle
  // semble absent dès qu'on s'éloigne.
  const lodByGo = new Map<number, { level: number; previewHidden: boolean }>();
  // Renderers LOD stripped (enfants de prefab imbriqué, ADR-0042) :
  // le niveau est résolu après dépliage, sinon tous les LOD d'un
  // modèle en prefab se superposaient (ou le fin restait masqué).
  const lodByStrippedFileId = new Map<number, { level: number; previewHidden: boolean }>();
  const strippedFileIds = new Set(
    parsed.filter((d) => d.stripped).map((d) => d.fileId),
  );
  for (const levels of lodGroupsRaw) {
    const present = levels
      .map((renderers, level) => ({ level, renderers }))
      .filter(({ renderers }) => renderers.some(
        (id) => componentToGo.has(id) || strippedFileIds.has(id),
      ));
    const shownLevel = present[0]?.level;
    for (const { level, renderers } of present) {
      for (const rendererId of renderers) {
        const go = componentToGo.get(rendererId);
        if (go) {
          const prev = lodByGo.get(go);
          if (!prev || level < prev.level) {
            lodByGo.set(go, { level, previewHidden: level !== shownLevel });
          }
        } else if (strippedFileIds.has(rendererId)) {
          const prev = lodByStrippedFileId.get(rendererId);
          if (!prev || level < prev.level) {
            lodByStrippedFileId.set(rendererId, {
              level, previewHidden: level !== shownLevel,
            });
          }
        }
      }
    }
  }
  if (!gameObjects.size && !prefabDocs.length) throw new Error("Aucun GameObject trouvé dans ce .unity YAML.");
  const idByGo = new Map<number, string>();
  for (const fileId of gameObjects.keys()) idByGo.set(fileId, newId());
  const goByTransform = new Map<number, number>();
  for (const [go, tr] of trByGo) goByTransform.set(tr.fileId, go);

  const fatherFileIdByObjectId = new Map<string, number>();
  const spriteRefByObjectId = new Map<string, { fileId: number; guid: string }>();
  const unrecognized = new Map<string, number>();
  const scene: SceneData = {
    name: fileName.replace(/\.(unity|prefab)$/i, "") || "ImportedScene",
    objects: [],
    scripts: [],
  };
  for (const [fileId, doc] of gameObjects) {
    const light = lightByGo.get(fileId);
    const kind = meshByGo.get(fileId) ?? light?.kind
      ?? (cameraByGo.has(fileId) ? "camera" : "empty");
    const o = makeObject(kind, scene);
    o.id = idByGo.get(fileId) ?? o.id;
    o.name = fieldString(doc.body, "m_Name") || o.name;
    o.active = field(doc.body, "m_IsActive") !== "0";
    o.tag = fieldString(doc.body, "m_TagString") || "Untagged";
    const layerIdx = Number(field(doc.body, "m_Layer") ?? 0);
    o.layer = LAYERS[layerIdx] ?? "Default";
    const collider = colliderByGo.get(fileId);
    o.collider = collider?.type ?? (isMeshKind(kind) ? "box" : "none");
    o.isTrigger = collider?.isTrigger ?? false;
    const rigidbody = rigidbodyByGo.get(fileId);
    if (rigidbody) o.rigidbody = rigidbody;
    if (light) {
      o.light = {
        intensity: light.intensity ?? o.light.intensity,
        range: light.range ?? o.light.range,
        angle: light.angle ?? o.light.angle,
        color: light.color ?? o.light.color,
      };
    }
    const fov = cameraByGo.get(fileId);
    if (fov !== undefined) o.cameraFov = fov;
    if (rendererEnabledByGo.get(fileId) === false) o.rendererEnabled = false;
    // MeshFilter sans aucun renderer (collider/trigger seul, zone
    // invisible Unity) : le mesh existe pour la physique, rien ne
    // se rend — pas un cube blanc dans l'aperçu (ADR-0051). Le
    // SkinnedMeshRenderer (137) est son propre renderer.
    if (meshFilterByGo.has(fileId) && !hasRendererByGo.has(fileId)
      && !skinnedByGo.has(fileId)) {
      o.rendererEnabled = false;
    }
    const lod = lodByGo.get(fileId);
    if (lod) {
      o.lodLevel = lod.level;
      if (lod.previewHidden) o.lodPreviewHidden = true;
      // LOD affiché : renderer forcé visible dans l'aperçu même si le
      // YAML le sérialisait désactivé (état LOD courant d'Unity).
      else delete o.rendererEnabled;
    }
    // Matériaux du renderer, dans l'ordre Unity (multi-matériaux =
    // sous-meshes) : le premier pilote color/material de l'objet, la
    // liste complète vit dans o.materials. Un GUID sans .mat dans le
    // zip garde un slot par défaut portant sa provenance (sourceMaterialGuid)
    // pour que l'export référence le vrai matériau du projet d'origine.
    const rendererGuids = materialGuidsByGo.get(fileId) ?? [];
    if (rendererGuids.length) {
      const slots: MaterialSlotSettings[] = rendererGuids.map((guid) => {
        if (!guid) {
          // Slot m_Materials vide (None) : Unity ne rend pas ce
          // sous-mesh en blanc — placeholder orange nommé, slot
          // conservé à sa place pour les sous-meshes (ADR-0051).
          return {
            color: "#ffffff", roughness: 0.5, metalness: 0,
            settings: normalizeMaterial(
              {
                unresolved: "slot matériau vide (None) dans le MeshRenderer Unity — placeholder orange dans l'aperçu, assigne un matériau dans Unity ou l'Inspector",
              }, kind,
            ),
          };
        }
        const parsed = opts.materialsByGuid?.get(guid);
        // Matériau built-in Unity (Default-Material, guid
        // f000…/e000…) : il n'est dans aucun zip, ce n'est pas un
        // .mat absent — le traiter en unresolved peignait en
        // filaire orange tous les objets au matériau par défaut
        // (capture v46, ADR-0047).
        if (!parsed && (guid === "0000000000000000f000000000000000"
          || guid === "0000000000000000e000000000000000")) {
          return {
            color: "#ffffff", roughness: 0.5, metalness: 0,
            settings: normalizeMaterial({}, kind),
          };
        }
        if (!parsed) {
          return {
            color: "#ffffff", roughness: 0.5, metalness: 0,
            settings: normalizeMaterial(
              {
                sourceMaterialGuid: guid,
                unresolved: "matériau .mat absent du zip (placeholder orange dans l'aperçu, référence GUID conservée pour Unity)",
              }, kind,
            ),
          };
        }
        return {
          color: parsed.color,
          roughness: parsed.roughness,
          metalness: parsed.metalness,
          settings: normalizeMaterial(
            { ...defaultMaterial(kind), ...(parsed.material ?? {}) }, kind,
          ),
        };
      });
      const first = slots[0];
      if (first) {
        o.color = first.color;
        o.roughness = first.roughness;
        o.metalness = first.metalness;
        o.material = first.settings;
      }
      if (slots.length > 1) o.materials = slots;
    }
    // Composants Unity natifs reconnus (Canvas, Animator…).
    let vrc = normalizeVrc(o.vrc);
    for (const key of unityCompByGo.get(fileId) ?? []) {
      vrc = setVrcComponentEnabled(vrc, key, true);
    }
    // MonoBehaviours : placeholders documentés de notre export, vraies
    // classes SDK/UI (m_EditorClassIdentifier ou signature des champs),
    // scripts du projet (GUID). Nom toujours lisible (monoClassName).
    // GUID de l'asset de police TMP (m_fontAsset/m_sharedMaterial) :
    // le MeshRenderer d'un TextMeshPro 3D porte ce matériau de
    // police (sous-asset .asset, pas un .mat) — le traiter en
    // « .mat absent du zip » peignait une étiquette placeholder
    // « Libellé » sur chaque bouton (ADR-0053).
    let tmpFontGuid = "";
    for (const mono of monoByGo.get(fileId) ?? []) {
      const scriptGuid = /m_Script: \{fileID: \d+, guid: ([0-9a-fA-F]{32})/.exec(mono.body)?.[1]?.toLowerCase();
      const placeholder = /# PLACEHOLDER VRChat : (.+?) —/.exec(mono.body)?.[1]?.trim();
      const className = componentInfoByFileId.get(mono.fileId)?.className
        || monoClassName(mono.body);
      let key: VrcComponentKey | undefined;
      if (placeholder) {
        if (placeholder.startsWith("Prefab SDK VRChat — ")) {
          const sdkFile = placeholder.replace("Prefab SDK VRChat — ", "").trim();
          const spec = SDK_PREFABS.find((pf) => pf.fileName === sdkFile);
          if (spec) o.sdkPrefabId = spec.id;
          continue;
        }
        if (placeholder.startsWith("UdonBehaviour")) key = "udonBehaviour";
        else key = VRC_COMPONENT_CATALOG.find((c) => c.exportName === placeholder)?.key;
      }
      if (!key && className) key = UNITY_CLASS_TO_COMPONENT[className];
      const attachedScriptId = (scriptGuid ? opts.scriptIdByGuid?.get(scriptGuid) : undefined)
        ?? (() => {
          const file = /script ([\w.-]+\.cs)/.exec(placeholder ?? "")?.[1];
          return file ? opts.scriptIdByFileName?.get(file) : undefined;
        })();
      if (attachedScriptId) {
        o.scriptId = attachedScriptId;
        key = "udonBehaviour";
      }
      if (!key) {
        const label = placeholder && !placeholder.startsWith("UdonBehaviour")
          ? placeholder : className;
        unrecognized.set(label, (unrecognized.get(label) ?? 0) + 1);
        continue;
      }
      if (className === "Image" || className === "RawImage") {
        const spriteRef = /m_(?:Sprite|Texture): \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(mono.body);
        if (spriteRef?.[2]) {
          spriteRefByObjectId.set(o.id, {
            fileId: Number(spriteRef[1] ?? 0),
            guid: spriteRef[2].toLowerCase(),
          });
        }
        const imageColor = rgbToHex(mono.body, "m_Color");
        if (imageColor) o.color = imageColor;
        // Alpha de l'Image/RawImage : 0 = invisible dans Unity,
        // pas un plan blanc opaque ici (ADR-0051).
        const imageAlpha = colorAlpha(mono.body, "m_Color");
        if (imageAlpha !== undefined && imageAlpha < 1) {
          o.material = {
            ...o.material, opacity: imageAlpha, renderMode: "transparent",
          };
        }
      }
      const monoEnabled = field(mono.body, "m_Enabled") !== "0";
      vrc = setVrcComponentEnabled(vrc, key, monoEnabled);
      if (!monoEnabled && (key === "uiImage" || key === "uiText" || key === "textMeshPro")) {
        o.rendererEnabled = false;
      }
      // Champs publics du script attaché (valeurs sérialisées Unity,
      // lignes scriptField.* de notre export) : conservés tels quels.
      if (attachedScriptId || key === "udonBehaviour") {
        const fields: Record<string, string> = { ...(o.scriptFields ?? {}) };
        for (const m of mono.body.matchAll(
          /^[ \t]*scriptField\.([A-Za-z_][\w.[\]]*):[ \t]*(.+?)[ \t]*(?:#.*)?$/gm,
        )) {
          const raw = (m[2] ?? "").trim();
          try {
            const parsed: unknown = JSON.parse(raw);
            fields[m[1] ?? ""] = typeof parsed === "string" ? parsed : raw;
          } catch {
            fields[m[1] ?? ""] = decodeUnityYamlScalar(raw);
          }
        }
        if (attachedScriptId) {
          // Champs sérialisés du MonoBehaviour (hors champs Unity m_*
          // et champs d'interaction de notre export).
          for (const m of mono.body.matchAll(
            /^ {2}([A-Za-z_]\w*):[ \t]*(\S.*?)[ \t]*$/gm,
          )) {
            const fieldName = m[1] ?? "";
            if (fieldName.startsWith("m_")
              || ["interactionText", "proximity", "serializationData",
                "programSource", "blueprintId"].includes(fieldName)) continue;
            if (!(fieldName in fields)) {
              fields[fieldName] = decodeUnityYamlScalar((m[2] ?? "").trim());
            }
          }
        }
        if (Object.keys(fields).length) o.scriptFields = fields;
      }
      // Réglages reportés dans le placeholder (ou champs homonymes réels).
      const spec = VRC_COMPONENT_CATALOG.find((c) => c.key === key);
      const state = vrc[key];
      if (spec && typeof state === "object") {
        const target = { ...(state as Record<string, unknown>) };
        for (const fSpec of spec.fields) {
          const raw = field(mono.body, fSpec.key)
            ?? (UNITY_FIELD_ALIASES[fSpec.key] ?? [])
              .map((alias) => field(mono.body, alias))
              .find((v) => v !== undefined);
          if (raw === undefined || raw === "") continue;
          if (fSpec.type === "number") {
            const value = Number(raw);
            if (Number.isFinite(value)) target[fSpec.key] = value;
          } else if (fSpec.type === "boolean") {
            target[fSpec.key] = raw === "true" || raw === "1";
          } else {
            target[fSpec.key] = decodeUnityYamlScalar(raw);
          }
        }
        // Alignements/débordement TMP et UI Text : enums numériques
        // Unity (m_horizontalAlignment 1/2/4/8, m_verticalAlignment
        // 1/2/4, m_overflowMode, m_Alignment TextAnchor 0..8) relus
        // en valeurs du catalogue (ADR-0044) ; la boucle générique
        // ci-dessus ne sait lire que les chaînes/booléens/nombres.
        if (key === "textMeshPro") {
          const h = num(mono.body, "m_horizontalAlignment");
          if (h !== undefined) {
            target.alignment = h === 1 ? "Left" : h === 4 ? "Right"
              : h === 8 ? "Justified" : "Center";
          }
          const vAlign = num(mono.body, "m_verticalAlignment");
          if (vAlign !== undefined) {
            target.verticalAlignment = vAlign === 1 ? "Top"
              : vAlign === 4 ? "Bottom" : "Middle";
          }
          const overflow = num(mono.body, "m_overflowMode");
          if (overflow !== undefined) {
            target.overflowMode = overflow === 1 ? "Ellipsis"
              : overflow === 2 ? "Masking" : overflow === 3 ? "Truncate"
              : "Overflow";
          }
          tmpFontGuid = (/m_(?:sharedMaterial|fontAsset): \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/
            .exec(mono.body)?.[1] ?? "").toLowerCase();
          const fontColor = rgbToHex(mono.body, "m_fontColor");
          if (fontColor) target.color = fontColor;
          const fontAlpha = colorAlpha(mono.body, "m_fontColor");
          if (fontAlpha !== undefined && fontAlpha < 1) {
            o.material = {
              ...o.material, opacity: fontAlpha, renderMode: "transparent",
            };
          }
        }
        if (key === "uiText") {
          const anchor = num(mono.body, "m_Alignment");
          if (anchor !== undefined) {
            target.alignment = anchor % 3 === 0 ? "Left"
              : anchor % 3 === 2 ? "Right" : "Center";
            target.verticalAlignment = anchor < 3 ? "Top"
              : anchor > 5 ? "Bottom" : "Middle";
          }
          const hOverflow = num(mono.body, "m_HorizontalOverflow");
          if (hOverflow !== undefined) {
            target.overflowMode = hOverflow === 1 ? "Overflow" : "Truncate";
          }
          const textColor = rgbToHex(mono.body, "m_Color");
          if (textColor) target.color = textColor;
          const textAlpha = colorAlpha(mono.body, "m_Color");
          if (textAlpha !== undefined && textAlpha < 1) {
            o.material = {
              ...o.material, opacity: textAlpha, renderMode: "transparent",
            };
          }
        }
        if (key === "sceneDescriptor") {
          const capacity = num(mono.body, "capacity");
          const respawn = num(mono.body, "respawnHeightY");
          if (capacity !== undefined) target.capacity = capacity;
          if (respawn !== undefined) target.respawnHeight = respawn;
        }
        (vrc as unknown as Record<string, unknown>)[key] = target;
      }
    }
    o.vrc = vrc;
    // Matériau de police TMP : pas un .mat absent (voir tmpFontGuid)
    // — unresolved effacé sur les slots qui le référencent, la
    // provenance GUID reste pour l'export.
    if (tmpFontGuid && vrc.textMeshPro.enabled) {
      const clearFontSlot = (settings: MaterialSettings): MaterialSettings => {
        if (settings.sourceMaterialGuid !== tmpFontGuid || !settings.unresolved) {
          return settings;
        }
        const { unresolved: _cleared, ...rest } = settings;
        return rest as MaterialSettings;
      };
      o.material = clearFontSlot(o.material);
      if (o.materials) {
        o.materials = o.materials.map((slot) => ({
          ...slot, settings: clearFontSlot(slot.settings),
        }));
      }
    }
    // Kind déduit prudemment des composants (import générique seulement :
    // le round-trip exact de notre export passe par le JSON de scène).
    if (!o.sdkPrefabId) {
      if (vrc.sceneDescriptor.enabled && (o.tag === "Respawn" || /spawn|vrcworld/i.test(o.name))) o.kind = "spawn";
      else if (vrc.mirror && (kind === "quad" || kind === "plane")) o.kind = "mirror";
      else if (vrc.portalMarker && kind === "empty") o.kind = "portal";
      else if (vrc.avatarPedestal && kind === "empty") o.kind = "pedestal";
      // UI / pancartes (ADR-0042) : sans kind mesh, une Image, un
      // texte TMP ou un Canvas importés n'étaient qu'un point gizmo
      // invisible à la place de la pancarte. Le plan d'aperçu prend
      // la taille du RectTransform (Editor3D), pas l'échelle locale.
      else if (kind === "empty" && vrc.canvas) o.kind = "uiCanvas";
      else if (kind === "empty" && vrc.uiImage.enabled) o.kind = "uiImage";
      else if (kind === "empty" && (vrc.uiText.enabled || vrc.textMeshPro.enabled)) o.kind = "uiText";
      else if (kind === "empty" && vrc.uiButton.enabled) o.kind = "uiButton";
      else if (kind === "empty" && vrc.uiToggle.enabled) o.kind = "uiToggle";
      else if (kind === "empty" && vrc.uiSlider.enabled) o.kind = "uiSlider";
      else if (kind === "empty" && vrc.uiInputField.enabled) o.kind = "uiInputField";
      else if (kind === "empty" && vrc.uiDropdown.enabled) o.kind = "uiDropdown";
      else if (kind === "empty" && vrc.scrollRect.enabled) o.kind = "uiScrollView";
      else if (kind === "empty" && spriteByGo.has(fileId)) o.kind = "imageFrame";
      else if (kind === "empty" && textMeshByGo.has(fileId)) o.kind = "textPanel";
    }
    // Kind déduit après makeObject("empty") : la couleur par défaut
    // de l'empty (gris clair) ne doit pas devenir le fond blanc du
    // plan UI — reprendre la couleur du kind déduit si intacte
    // (ADR-0047, « textes en blanc »).
    if (kind === "empty" && o.kind !== "empty"
      && o.color === "#c8ccd4") {
      const kindColors: Partial<Record<Kind, string>> = {
        uiCanvas: "#1e293b", uiPanel: "#1e293b", uiText: "#1e293b",
        textPanel: "#1e293b", uiButton: "#2c5d8a", uiToggle: "#334155",
        uiSlider: "#475569", uiInputField: "#0f172a",
        uiDropdown: "#334155", uiScrollView: "#273449",
        uiImage: "#7db4e8", imageFrame: "#334155",
      };
      const c = kindColors[o.kind];
      if (c) o.color = c;
    }
    const meshRef = meshRefByGo.get(fileId);
    const terrainRef = terrainRefByGo.get(fileId);
    if (meshRef || terrainRef) {
      const ref = meshRef ?? terrainRef;
      if (ref) {
        // Mesh embarqué (!u!43 sans GUID, ADR-0054) : nom et bounds
        // m_LocalAABB du document, placeholder à la vraie échelle
        // tant que projectZip n'a pas décodé la géométrie.
        const embedded = !ref.guid
          ? embeddedMeshDocs.get(ref.fileId) : undefined;
        const embeddedBounds = embedded
          ? unityMeshBounds(embedded.body) : null;
        o.meshAsset = {
          assetId: "", name: embedded?.name ?? o.name, sourcePath: "",
          sourceGuid: ref.guid,
          sourceFileId: ref.fileId,
          boundsMin: embeddedBounds?.min ?? [-0.5, -0.5, -0.5],
          boundsMax: embeddedBounds?.max ?? [0.5, 0.5, 0.5],
          triangleCount: 0,
          unresolved: terrainRef
            ? "terrain non résolu (asset TerrainData absent ou import sans zip)"
            : embedded
              ? "mesh embarqué dans la scène/prefab : géométrie décodée à l'import du zip du projet (placeholder aux bounds en import .unity seul)"
              : "mesh non résolu (asset absent du zip ou import sans zip)",
          ...(skinnedByGo.has(fileId) ? { skinned: true } : {}),
        };
      }
    }
    const tr = trByGo.get(fileId);
    if (tr) {
      o.pos = vec(tr.body, "m_LocalPosition");
      // Échelle absente = 1 (jamais 0 : un objet à échelle 0 est invisible).
      o.scale = vec(tr.body, "m_LocalScale", [1, 1, 1]);
      const q = /m_LocalRotation: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+), w: ([-\d.eE]+)\}/.exec(tr.body);
      if (q) o.rot = quatToEulerDeg(Number(q[1]), Number(q[2]), Number(q[3]), Number(q[4]));
      const father = Number(/m_Father: \{fileID: (-?\d+)\}/.exec(tr.body)?.[1] ?? 0);
      if (father) fatherFileIdByObjectId.set(o.id, father);
      const parentGo = father ? goByTransform.get(father) : undefined;
      o.parentId = parentGo ? (idByGo.get(parentGo) ?? null) : null;
    }
    const rect = rectByGo.get(fileId);
    if (rect) o.rect = rect;
    const sprite = spriteByGo.get(fileId);
    if (sprite) {
      // SpriteRenderer : taille monde = m_Size × échelle locale,
      // flip = échelle négative, comme Unity. Le plan d'aperçu fait
      // 1×1 : l'échelle porte donc la taille du sprite.
      if (sprite.guid) {
        spriteRefByObjectId.set(o.id, { fileId: sprite.fileId, guid: sprite.guid });
      }
      if (sprite.color) o.color = sprite.color;
      if (sprite.alpha !== undefined && sprite.alpha < 1) {
        o.material = {
          ...o.material, opacity: sprite.alpha, renderMode: "transparent",
        };
      }
      o.scale = [
        o.scale[0] * Math.abs(sprite.size[0]) * (sprite.flipX ? -1 : 1),
        o.scale[1] * Math.abs(sprite.size[1]) * (sprite.flipY ? -1 : 1),
        o.scale[2],
      ];
      o.spriteSize = [Math.abs(sprite.size[0]), Math.abs(sprite.size[1])];
      o.collider = "none";
    }
    const textMesh = textMeshByGo.get(fileId);
    if (textMesh) {
      const vrcText = normalizeVrc(o.vrc);
      o.vrc = {
        ...vrcText,
        textMeshPro: {
          ...vrcText.textMeshPro, enabled: true,
          text: textMesh.text,
          ...(textMesh.fontSize > 0 ? { fontSize: textMesh.fontSize } : {}),
        },
      };
      if (textMesh.color) o.color = textMesh.color;
      if (textMesh.alpha !== undefined && textMesh.alpha < 1) {
        o.material = {
          ...o.material, opacity: textMesh.alpha, renderMode: "transparent",
        };
      }
      o.collider = "none";
    }
    scene.objects.push(o);
  }
  if (lodGroupsRaw.length) {
    const hidden = scene.objects.filter((o) => o.lodPreviewHidden).length;
    opts.onWarning?.(
      `[LOD] ${lodGroupsRaw.length} LODGroup(s) : aperçu sur le niveau le plus fin de chaque groupe${hidden ? `, ${hidden} renderer(s) LOD supérieur(s) masqué(s) dans l'aperçu seulement (ils restent dans la Hierarchy et à l'export)` : ""} — Unity bascule de niveau selon la distance, l'éditeur ne rejoue pas cette bascule.`,
    );
  }
  if (skinnedByGo.size) {
    const names = scene.objects
      .filter((o) => o.meshAsset?.skinned).map((o) => o.name).slice(0, 8);
    opts.onWarning?.(
      `[Meshes] ${skinnedByGo.size} SkinnedMeshRenderer(s)${names.length ? ` (${names.join(", ")}${skinnedByGo.size > names.length ? ", …" : ""})` : ""} : géométrie affichée en pose de repos au transform de l'objet, skinning/animations non rejoués dans l'aperçu ; le fichier d'origine est conservé pour Unity.`,
    );
  }
  // Instances de prefab : placeholder visible au bon endroit (nom et
  // transform issus des modifications) en attendant le dépliage complet
  // par projectZip (prefab source du zip + overrides). Sans dépliage
  // (import .unity seul, source absente), le placeholder reste : jamais
  // un GameObject vide à l'origine.
  const prefabInstances: UnityPrefabInstanceInfo[] = [];
  for (const doc of prefabDocs) {
    const sourceGuid = (/m_SourcePrefab: \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(doc.body)?.[1] ?? "").toLowerCase();
    const transformParentFileId = Number(
      /m_TransformParent: \{fileID: (-?\d+)\}/.exec(doc.body)?.[1] ?? 0,
    );
    const modifications: UnityPrefabModification[] = [];
    const modRe = /- target: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?[^}]*\}\s*\n\s*propertyPath: (.+)\s*\n\s*value: (.*)\s*\n\s*objectReference: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/g;
    for (const m of doc.body.matchAll(modRe)) {
      modifications.push({
        targetFileId: Number(m[1]),
        targetGuid: (m[2] ?? "").toLowerCase(),
        propertyPath: (m[3] ?? "").trim(),
        value: decodeUnityYamlScalar((m[4] ?? "").trim()),
        // Référence sans GUID mais fileID non nul : asset embarqué
        // dans ce fichier (ex. override m_Mesh vers un Mesh !u!43
        // sculpté, ADR-0054) — la jeter gardait la géométrie du
        // prefab source à la place de celle de l'instance.
        objectReference: m[6] || Number(m[5] ?? 0) !== 0
          ? {
            fileId: Number(m[5] ?? 0),
            guid: (m[6] ?? "").toLowerCase(),
          }
          : undefined,
      });
    }
    // Objets/composants retirés ou ajoutés dans l'instance (ADR-0042).
    const removedRefs = (fieldName: string) => {
      const block = new RegExp(
        `${fieldName}:\\s*\\n((?:\\s*- \\{[^}]+\\}\\s*\\n?)+)`,
      ).exec(doc.body)?.[1] ?? "";
      return [...block.matchAll(/- \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/g)]
        .map((m) => ({
          fileId: Number(m[1] ?? 0),
          guid: (m[2] ?? "").toLowerCase(),
        }));
    };
    const removedGameObjects = removedRefs("m_RemovedGameObjects");
    const removedComponents = removedRefs("m_RemovedComponents");
    const addedComponents = [...doc.body.matchAll(
      /- targetCorrespondingSourceObject: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?[^}]*\}\s*\n\s*insertIndex: -?\d+\s*\n\s*addedComponent: \{fileID: (-?\d+)\}/g,
    )].map((m) => ({
      targetFileId: Number(m[1] ?? 0),
      targetGuid: (m[2] ?? "").toLowerCase(),
      addedFileId: Number(m[3] ?? 0),
    }));
    const sourceName = opts.sourceNameByGuid?.get(sourceGuid) ?? "";
    // Placeholder : seuls les mods de la RACINE (transform complet +
    // m_Name racine) le placent/nomment — un override d'enfant ne doit
    // pas déplacer tout le prefab (ADR-0042).
    const rootTargets = prefabRootModificationTargets(modifications);
    const isRootMod = (mod: UnityPrefabModification): boolean => {
      const key = `${mod.targetGuid}:${mod.targetFileId}`;
      return key === rootTargets.transformKey || key === rootTargets.gameObjectKey;
    };
    const nameMod = modifications.find(
      (mod) => mod.propertyPath === "m_Name" && isRootMod(mod),
    )?.value;
    const displayName = nameMod
      || sourceName.replace(/\.(prefab|fbx|obj|gltf|glb)$/i, "")
      || "Prefab (source absente)";
    const sdkSpec = SDK_PREFABS.find((pf) => pf.fileName === sourceName)
      ?? SDK_PREFABS.find((pf) => pf.rootName === displayName);
    const placeholder = makeObject(
      /^vrc[\s_-]*world(\s*\(\d+\))?$/i.test(displayName) ? "spawn" : "cube",
      scene,
    );
    placeholder.name = displayName;
    if (sdkSpec) placeholder.sdkPrefabId = sdkSpec.id;
    const pos: Vec3 = [0, 0, 0];
    const scale: Vec3 = [1, 1, 1];
    const quat = [0, 0, 0, 1];
    let hasQuat = false;
    for (const mod of modifications) {
      if (!isRootMod(mod)) continue;
      const value = Number(mod.value);
      if (!Number.isFinite(value)) {
        if (mod.propertyPath === "m_IsActive") placeholder.active = mod.value !== "0";
        continue;
      }
      const axis = (path: string): number =>
        path.endsWith(".x") ? 0 : path.endsWith(".y") ? 1 : path.endsWith(".z") ? 2 : -1;
      if (mod.propertyPath.startsWith("m_LocalPosition.")) {
        const a = axis(mod.propertyPath); if (a >= 0) pos[a] = value;
      } else if (mod.propertyPath.startsWith("m_AnchoredPosition.")) {
        // Pancarte Canvas dont la source est absente : la position
        // d'instance peut n'être sérialisée qu'en anchoredPosition.
        const a = axis(mod.propertyPath);
        if (a >= 0 && a < 2 && !modifications.some((m) => isRootMod(m)
          && m.propertyPath === `m_LocalPosition.${a === 0 ? "x" : "y"}`)) {
          pos[a] = value;
        }
      } else if (mod.propertyPath.startsWith("m_LocalScale.")) {
        const a = axis(mod.propertyPath); if (a >= 0) scale[a] = value;
      } else if (mod.propertyPath.startsWith("m_LocalRotation.")) {
        const a = mod.propertyPath.endsWith(".w") ? 3 : axis(mod.propertyPath);
        if (a >= 0) { quat[a] = value; hasQuat = true; }
      } else if (mod.propertyPath === "m_IsActive") {
        placeholder.active = value !== 0;
      }
    }
    placeholder.pos = pos;
    placeholder.scale = scale;
    if (hasQuat) placeholder.rot = quatToEulerDeg(quat[0] ?? 0, quat[1] ?? 0, quat[2] ?? 0, quat[3] ?? 1);
    placeholder.meshAsset = {
      assetId: "", name: displayName, sourcePath: sourceName,
      sourceGuid, sourceFileId: 0,
      boundsMin: [-0.5, -0.5, -0.5], boundsMax: [0.5, 0.5, 0.5],
      triangleCount: 0,
      unresolved: "instance de prefab non dépliée (source absente du zip ou import sans zip)",
    };
    if (transformParentFileId) {
      fatherFileIdByObjectId.set(placeholder.id, transformParentFileId);
      const parentGo = goByTransform.get(transformParentFileId);
      placeholder.parentId = parentGo ? (idByGo.get(parentGo) ?? null) : null;
    }
    scene.objects.push(placeholder);
    prefabInstances.push({
      fileId: doc.fileId, sourceGuid, transformParentFileId,
      modifications, removedGameObjects, removedComponents,
      addedComponents, placeholderObjectId: placeholder.id,
    });
  }
  // CanvasGroup alpha (ADR-0051) : multiplie l'opacité de l'objet
  // et de ses descendants, comme Unity — un panneau UI à alpha 0
  // (et ses enfants) ne doit pas réapparaître en blanc opaque.
  if (canvasGroupAlphaByGo.size) {
    const byId = new Map(scene.objects.map((o) => [o.id, o]));
    for (const [goFileId, alpha] of canvasGroupAlphaByGo) {
      const rootId = idByGo.get(goFileId);
      if (!rootId) continue;
      const queue = [rootId];
      const seen = new Set<string>();
      while (queue.length) {
        const id = queue.pop() ?? "";
        if (seen.has(id)) continue;
        seen.add(id);
        const target = byId.get(id);
        if (target) {
          target.material = {
            ...target.material,
            opacity: Math.max(0, Math.min(1, target.material.opacity * alpha)),
            renderMode: "transparent",
          };
          if (target.materials?.length) {
            target.materials = target.materials.map((slot) => ({
              ...slot,
              settings: {
                ...slot.settings,
                opacity: Math.max(0, Math.min(1, slot.settings.opacity * alpha)),
                renderMode: "transparent" as const,
              },
            }));
          }
        }
        for (const child of scene.objects) {
          if (child.parentId === id) queue.push(child.id);
        }
      }
    }
  }
  // Mise en page RectTransform (ADR-0042) : pos du pivot recalculée
  // depuis ancres/anchoredPosition/pivot et taille du parent, comme
  // Unity — le m_LocalPosition sérialisé d'un enfant UI peut être
  // périmé (layout group, canvas redimensionné) et anchoredPosition
  // brut décalait les pancartes de la demi-largeur du Canvas.
  layoutRectTransforms(scene.objects);
  // VRCWorld importé (prefab déplié, placeholder descriptor, GUID SDK
  // inconnu…) : descriptor + spawn inhérents, enfant Spawn Point repéré.
  normalizeVrcWorldObjects(scene.objects);
  if (unrecognized.size) {
    if (opts.onUnrecognizedComponents) {
      opts.onUnrecognizedComponents(unrecognized);
    } else {
      const parts = [...unrecognized.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([name, count]) => `${count}× ${name}`);
      opts.onWarning?.(
        `Composants MonoBehaviour non modélisés (objets conservés, réglages à vérifier dans Unity) : ${parts.join(", ")}${unrecognized.size > 12 ? ", …" : ""}.`,
      );
    }
  }
  if (prefabInstances.length && !opts.prefabExpansionPlanned) {
    opts.onWarning?.(
      `${prefabInstances.length} instance(s) de prefab non dépliée(s) (import sans le zip complet du projet) : placeholder visible au nom et au transform de l'instance — ouvre le zip du projet (File > Open Project…) pour déplier les prefabs et charger les modèles.`,
    );
  }
  const transformFileIdToObjectId = new Map<number, string>();
  for (const [trFileId, goFileId] of goByTransform) {
    const objectId = idByGo.get(goFileId);
    if (objectId) transformFileIdToObjectId.set(trFileId, objectId);
  }
  const componentFileIdToObjectId = new Map<number, string>();
  for (const [compFileId, goFileId] of componentToGo) {
    const objectId = idByGo.get(goFileId);
    if (objectId) componentFileIdToObjectId.set(compFileId, objectId);
  }
  const meshRefByObjectId = new Map<string, { fileId: number; guid: string }>();
  for (const [goFileId, ref] of meshRefByGo) {
    const objectId = idByGo.get(goFileId);
    if (objectId) meshRefByObjectId.set(objectId, ref);
  }
  const terrainRefByObjectId = new Map<string, { fileId: number; guid: string }>();
  for (const [goFileId, ref] of terrainRefByGo) {
    const objectId = idByGo.get(goFileId);
    if (objectId) terrainRefByObjectId.set(objectId, ref);
  }
  const materialGuidsByObjectId = new Map<string, string[]>();
  for (const [goFileId, guids] of materialGuidsByGo) {
    const objectId = idByGo.get(goFileId);
    if (objectId) materialGuidsByObjectId.set(objectId, guids);
  }
  return {
    scene,
    goFileIdToObjectId: idByGo,
    transformFileIdToObjectId,
    componentFileIdToObjectId,
    fatherFileIdByObjectId,
    prefabInstances,
    strippedFileIdToPrefab,
    meshRefByObjectId,
    terrainRefByObjectId,
    materialGuidsByObjectId,
    componentInfoByFileId,
    spriteRefByObjectId,
    addedComponentDocs,
    lodByStrippedFileId,
    embeddedMeshDocs,
  };
}

// ---------- Zip "stored" (sans compression) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zipFiles(files: ExportFile[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path);
    const data = file.binary ?? encoder.encode(file.content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: "application/zip" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- Validations & budgets VRChat ----------
export interface VrcIssue { level: "error" | "warning"; message: string }
export interface VrcBudgets {
  triangles: number; materials: number; realtimeLights: number;
  audioSources: number; pickups: number;
  physBones: number; contacts: number; objectSyncs: number;
  udonBehaviours: number; particles: number; canvases: number; uiElements: number;
  rankPC: string; rankQuest: string;
}
const TRIANGLES: Partial<Record<Kind, number>> = {
  cube: 12, chair: 12, quad: 2, plane: 200, mirror: 2, video: 2,
  sphere: 760, capsule: 720, cylinder: 224, pedestal: 224,
  interactButton: 24, door: 24, teleportPad: 224, teleportDestination: 224,
  respawnZone: 12, launchPad: 12, movingPlatform: 12, pickupProp: 720,
  objectPoolSpawner: 12, textPanel: 2, billboardSign: 2, imageFrame: 2,
  urlInputPanel: 2, bigVideoScreen: 2, audioZone: 760, placementZoneBox: 12,
  sofa: 60, bed: 60, table: 60, stairs: 60, wall: 12, floor: 200,
  ceiling: 200, ramp: 12, barrier: 12,
  uiCanvas: 2, uiPanel: 2, uiButton: 2, uiToggle: 2, uiSlider: 2,
  uiInputField: 2, uiText: 2, uiImage: 2, uiScrollView: 2, uiDropdown: 2,
};
export function vrcBudgets(scene: SceneData): VrcBudgets {
  const active = scene.objects.filter((o) => o.active);
  const triangles = active.reduce(
    (sum, o) => sum + (o.meshAsset?.triangleCount || (TRIANGLES[o.kind] ?? 0)), 0,
  );
  const materials = new Set(
    active.filter((o) => isMeshKind(o.kind))
      .flatMap((o) => objectMaterialSlots(o)
        .map((slot) => materialNameForSlot(slot, o.kind))),
  ).size;
  const realtimeLights = active.filter((o) => o.kind === "pointLight" || o.kind === "spotLight" || o.kind === "decorativeLight").length;
  const vrcOf = (o: GameObjectData) => normalizeVrc(o.vrc);
  const audioSources = active.filter((o) => { const v = vrcOf(o); return v.audioSource || v.spatialAudio; }).length;
  const pickups = active.filter((o) => vrcOf(o).pickup.enabled).length;
  // Limites Dynamics du SDK : 1024 PhysBones+Colliders actifs, 1024 Contacts.
  const physBones = active.reduce((sum, o) => {
    const v = vrcOf(o);
    return sum + (v.physBone.enabled ? 1 : 0) + (v.physBoneCollider.enabled ? 1 : 0);
  }, 0);
  const contacts = active.reduce((sum, o) => {
    const v = vrcOf(o);
    return sum + (v.contactSender.enabled ? 1 : 0) + (v.contactReceiver.enabled ? 1 : 0);
  }, 0);
  const objectSyncs = active.filter((o) => vrcOf(o).objectSync).length;
  const udonBehaviours = active.filter((o) => vrcOf(o).udonBehaviour || o.scriptId).length;
  const canvases = active.filter((o) => vrcOf(o).canvas).length;
  const uiElements = active.reduce((sum, o) => {
    const v = vrcOf(o);
    return sum + [v.uiButton.enabled, v.uiToggle.enabled, v.uiSlider.enabled,
      v.uiInputField.enabled, v.uiText.enabled, v.uiImage.enabled,
      v.scrollRect.enabled, v.uiDropdown.enabled, v.textMeshPro.enabled,
      v.urlInputField].filter(Boolean).length;
  }, 0);
  const particles = active.reduce((sum, o) => {
    const v = vrcOf(o);
    return sum + (v.particleSystem.enabled ? v.particleSystem.maxParticles : 0);
  }, 0);
  const rank = (triLimit: number, matLimit: number) =>
    triangles <= triLimit * 0.25 && materials <= matLimit * 0.4 ? "Excellent"
    : triangles <= triLimit * 0.6 && materials <= matLimit * 0.7 ? "Good"
    : triangles <= triLimit && materials <= matLimit ? "Medium" : "Poor / Very Poor";
  return {
    triangles, materials, realtimeLights, audioSources, pickups,
    physBones, contacts, objectSyncs, udonBehaviours, particles, canvases, uiElements,
    rankPC: rank(1_000_000, 100), rankQuest: rank(250_000, 30),
  };
}
export function validateVRChat(scene: SceneData, platform: "pc" | "quest"): VrcIssue[] {
  const issues: VrcIssue[] = [];
  const active = scene.objects.filter((o) => o.active);
  // VRCWorld = Scene Descriptor + spawn : une seule erreur actionnable
  // quand il manque, jamais « aucun Spawn Point » + « aucun descriptor »
  // séparés. Un descriptor manuel actif vaut aussi spawn (son Transform,
  // ou son enfant Spawn Point). Un Spawn Point seul ne définit pas le monde.
  const descriptors = active.filter((o) => hasSceneDescriptor(o));
  const vrcWorlds = active.filter((o) => isVrcWorldObject(o));
  if (!descriptors.length) {
    const loneSpawn = active.find((o) => o.kind === "spawn" || isSpawnPointName(o));
    issues.push({
      level: "error",
      message: loneSpawn
        ? `Aucun VRCWorld : « ${loneSpawn.name} » seul ne définit pas le monde VRChat. Ajoute le prefab VRCWorld depuis Project > Packages > VRChat SDK - Worlds > Prefabs : il porte le VRC Scene Descriptor et le spawn, place-le là où les joueurs doivent apparaître.`
        : "Aucun VRCWorld : sans lui, pas de VRC Scene Descriptor ni de spawn, VRChat refusera le build. Ajoute le prefab VRCWorld depuis Project > Packages > VRChat SDK - Worlds > Prefabs (il porte le descriptor et le spawn), puis place-le là où les joueurs doivent apparaître.",
    });
  }
  if (descriptors.length > 1 && vrcWorlds.length <= 1) {
    issues.push({ level: "warning", message: `${descriptors.length} VRC Scene Descriptors : un seul est attendu par scène (celui du VRCWorld).` });
  }
  const b = vrcBudgets(scene);
  const lightLimit = platform === "quest" ? 2 : 8;
  if (b.realtimeLights > lightLimit) issues.push({ level: "warning", message: `${b.realtimeLights} lumières temps réel (Point/Spot) : budget ${platform === "quest" ? "Quest" : "PC"} conseillé ≤ ${lightLimit}, préfère le baked.` });
  if (platform === "quest" && b.triangles > 250_000) issues.push({ level: "warning", message: `${b.triangles.toLocaleString("fr-FR")} triangles estimés : au-delà du budget Quest (~250k), rang ${b.rankQuest}.` });
  if (platform === "quest" && b.materials > 30) issues.push({ level: "warning", message: `${b.materials} matériaux : budget Quest conseillé ≤ 30 (draw calls).` });
  // Shaders : sur Quest, seuls les VRChat/Mobile sont autorisés (avatars)
  // / recommandés (mondes) ; le reste est signalé en une fois, avec le
  // remplacement conseillé, sans spammer un warning par objet.
  const shaderOf = (o: GameObjectData) => shaderSpec(normalizeMaterial(o.material, o.kind).shaderId);
  if (platform === "quest") {
    const pcShaders = new Map<string, number>();
    for (const o of active.filter((x) => isMeshKind(x.kind))) {
      const spec = shaderOf(o);
      if (spec.platform !== "quest") pcShaders.set(spec.name, (pcShaders.get(spec.name) ?? 0) + 1);
    }
    if (pcShaders.size) {
      const list = [...pcShaders.entries()].map(([name, n]) => `${name} ×${n}`).join(", ");
      issues.push({ level: "warning", message: `Shaders non Quest : ${list}. Sur Quest/Android, VRChat n'autorise que les shaders VRChat/Mobile (Standard Lite remplace Standard, Toon Lit remplace Unlit/Color) : change-les dans l'Inspector > Mesh Renderer > Shader, ou garde ce build pour PC.` });
    }
  }
  for (const o of active.filter((x) => isMeshKind(x.kind))) {
    const m = normalizeMaterial(o.material, o.kind);
    if (m.shaderId === "custom") {
      for (const issue of validateCustomShader(m)) {
        issues.push({ level: "warning", message: `${o.name} (shader custom ${m.customShaderName}) : ${issue}` });
      }
    }
    if (shaderSpec(m.shaderId).group === "Skybox") {
      issues.push({ level: "warning", message: `${o.name} : shader Skybox sur un mesh ordinaire — un skybox se règle dans Window > Rendering > Lighting > Skybox Material, pas sur un objet de la scène.` });
    }
  }
  for (const asset of normalizeCustomShaders(scene.customShaders)) {
    for (const issue of validateCustomShaderAsset(asset)) {
      issues.push({ level: "warning", message: `Shader custom du projet ${asset.name} (Assets/Shaders/${customShaderAssetFileName(asset)}) : ${issue}` });
    }
  }
  if (b.audioSources > 16) issues.push({ level: "warning", message: `${b.audioSources} sources audio : VRChat recommande de limiter les Audio Sources simultanées.` });
  for (const o of active) {
    const noColliderOk: Kind[] = ["mirror", "video", "bigVideoScreen", "textPanel", "billboardSign", "imageFrame", "urlInputPanel", "placementZoneBox", "ceiling", ...UI_ELEMENT_KINDS, "uiCanvas", "uiPanel"];
    if (isMeshKind(o.kind) && o.collider === "none" && !noColliderOk.includes(o.kind)) {
      issues.push({ level: "warning", message: `${o.name} : pas de Collider — les joueurs passeront au travers.` });
    }
    if (o.vrc?.pickup.enabled && !o.vrc.objectSync) {
      issues.push({ level: "warning", message: `${o.name} : VRC Pickup sans VRC Object Sync — l'objet ne se synchronisera pas entre joueurs.` });
    }
    if (o.vrc?.pickup.enabled && !o.rigidbody.enabled) {
      issues.push({ level: "warning", message: `${o.name} : VRC Pickup sans Rigidbody — requis par le SDK.` });
    }
    if (o.vrc?.mirror && o.layer !== "MirrorReflection") {
      issues.push({ level: "warning", message: `${o.name} : miroir hors layer MirrorReflection (layer actuel : ${o.layer}).` });
    }
  }
  if (b.physBones > 1024) issues.push({ level: "warning", message: `${b.physBones} PhysBones + Colliders actifs : limite VRChat 1024, au-delà ils cessent de fonctionner.` });
  if (b.contacts > 1024) issues.push({ level: "warning", message: `${b.contacts} Contacts actifs : limite VRChat 1024, au-delà ils cessent de fonctionner.` });
  if (platform === "quest" && b.particles > 1000) issues.push({ level: "warning", message: `${b.particles.toLocaleString("fr-FR")} particules max cumulées : budget Quest à surveiller (vise ≤ 1000).` });
  if (active.some((o) => o.kind === "teleportPad") && !active.some((o) => o.kind === "teleportDestination")) {
    issues.push({ level: "warning", message: "Teleport Pad sans Teleport Destination : ajoute une destination (GameObject > VRChat > Téléportation & zones) et branche le script de téléportation." });
  }
  for (const o of active) {
    const v = normalizeVrc(o.vrc);
    if (v.objectPool.enabled && v.objectPool.poolSize < 1) {
      issues.push({ level: "warning", message: `${o.name} : VRC Object Pool avec Pool Size < 1 — aucune instance à spawner.` });
    }
    if (v.playerObject && !v.udonBehaviour && !o.scriptId) {
      issues.push({ level: "warning", message: `${o.name} : VRC Player Object sans Udon Behaviour — chaque joueur recevra une copie sans logique ni variables synchronisées.` });
    }
    if (v.enablePersistence && !v.playerObject) {
      issues.push({ level: "warning", message: `${o.name} : VRC Enable Persistence hors PlayerObject — la persistance ne s'applique qu'aux PlayerObjects (même GameObject que l'UdonBehaviour).` });
    }
    if (v.urlInputField && !v.canvas && !v.uiShape) {
      issues.push({ level: "warning", message: `${o.name} : VRC Url Input Field sans Canvas ni VRC UI Shape — le champ ne sera ni visible ni cliquable au laser.` });
    }
    if (v.placementZone.enabled
      && [v.placementZone.portals, v.placementZone.stickers, v.placementZone.sharingPedestals, v.placementZone.attachedItems]
        .every((perm) => perm === "Unaffected")) {
      issues.push({ level: "warning", message: `${o.name} : VRC Placement Zone entièrement Unaffected — elle ne contrôle rien, règle au moins un type de contenu.` });
    }
    for (const [label, contact] of [["Contact Sender", v.contactSender], ["Contact Receiver", v.contactReceiver]] as const) {
      if (!contact.enabled) continue;
      const tags = contact.tags.split(",").map((t) => t.trim()).filter(Boolean);
      if (!tags.length) issues.push({ level: "warning", message: `${o.name} : VRC ${label} sans Collision Tag — aucun contact ne pourra matcher.` });
      if (tags.length > 16) issues.push({ level: "warning", message: `${o.name} : VRC ${label} avec ${tags.length} Collision Tags — maximum 16 dans le SDK.` });
      if (contact.radius > 3) issues.push({ level: "warning", message: `${o.name} : VRC ${label} rayon ${contact.radius} m — maximum 3 m dans le SDK.` });
    }
    if (v.textMeshPro.enabled && !v.textMeshPro.text.trim()) {
      issues.push({ level: "warning", message: `${o.name} : TextMesh Pro avec un texte vide.` });
    }
    if (v.animator.enabled && !v.animator.controller.trim()) {
      issues.push({ level: "warning", message: `${o.name} : Animator sans nom de Controller — à créer/assigner dans Unity.` });
    }
    if (v.constraint.enabled && (v.constraint.weight < 0 || v.constraint.weight > 1)) {
      issues.push({ level: "warning", message: `${o.name} : VRC Constraint Weight hors 0–1 (${v.constraint.weight}).` });
    }
    if (v.contactReceiver.enabled && !v.udonBehaviour && !o.scriptId) {
      issues.push({ level: "warning", message: `${o.name} : VRC Contact Receiver sans Udon Behaviour — OnContactEnter/Exit n'auront aucun receveur.` });
    }
  }
  // --- Validations UI (Canvas World Space + VRC UI Shape) ---
  const hasCanvasAncestor = (o: GameObjectData): boolean => {
    let cur: GameObjectData | undefined = o;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (normalizeVrc(cur.vrc).canvas) return true;
      cur = cur.parentId ? scene.objects.find((x) => x.id === cur?.parentId) : undefined;
    }
    return false;
  };
  for (const o of active) {
    const v = normalizeVrc(o.vrc);
    if (v.canvas && !v.uiShape) {
      issues.push({ level: "warning", message: `${o.name} : Canvas World Space sans VRC UI Shape — les joueurs ne pourront pas cliquer ses éléments au laser VRChat.` });
    }
    const interactive: [boolean, string][] = [
      [v.uiButton.enabled, "Button"], [v.uiToggle.enabled, "Toggle"],
      [v.uiSlider.enabled, "Slider"], [v.uiInputField.enabled, "Input Field"],
      [v.uiDropdown.enabled, "Dropdown"], [v.scrollRect.enabled, "Scroll Rect"],
      [v.urlInputField, "VRC Url Input Field"],
    ];
    for (const [on, label] of interactive) {
      if (on && !hasCanvasAncestor(o)) {
        issues.push({ level: "warning", message: `${o.name} : ${label} UI hors Canvas — mets-le sous un Canvas World Space (GameObject > VRChat > UI) pour qu'il soit visible et cliquable.` });
      }
    }
    if (v.uiText.enabled && !v.uiText.text.trim()) {
      issues.push({ level: "warning", message: `${o.name} : Text (UI) avec un texte vide.` });
    }
    if (v.uiButton.enabled && !v.uiButton.text.trim()) {
      issues.push({ level: "warning", message: `${o.name} : Button (UI) sans texte — les joueurs ne sauront pas ce qu'il fait.` });
    }
    if (v.uiSlider.enabled && v.uiSlider.minValue >= v.uiSlider.maxValue) {
      issues.push({ level: "warning", message: `${o.name} : Slider (UI) Min (${v.uiSlider.minValue}) ≥ Max (${v.uiSlider.maxValue}).` });
    }
    if (v.uiSlider.enabled && (v.uiSlider.value < v.uiSlider.minValue || v.uiSlider.value > v.uiSlider.maxValue)) {
      issues.push({ level: "warning", message: `${o.name} : Slider (UI) Value ${v.uiSlider.value} hors [${v.uiSlider.minValue}, ${v.uiSlider.maxValue}].` });
    }
    if (v.uiDropdown.enabled) {
      const options = v.uiDropdown.options.split(",").map((x) => x.trim()).filter(Boolean);
      if (!options.length) {
        issues.push({ level: "warning", message: `${o.name} : Dropdown (UI) sans option.` });
      } else if (v.uiDropdown.value < 0 || v.uiDropdown.value >= options.length) {
        issues.push({ level: "warning", message: `${o.name} : Dropdown (UI) index ${v.uiDropdown.value} hors des ${options.length} options.` });
      }
    }
    if (v.graphicRaycaster && !v.canvas) {
      issues.push({ level: "warning", message: `${o.name} : Graphic Raycaster sans Canvas sur le même objet — il se pose sur le Canvas.` });
    }
  }
  for (const script of scene.scripts ?? []) {
    const compiled = compileScript(script);
    for (const issue of compiled.issues) {
      issues.push({
        level: issue.level,
        message: `Script ${script.name}.${script.language === "typescript" ? "ts" : "cs"}${issue.line ? ` ligne ${issue.line}` : ""} : ${issue.message}`,
      });
    }
  }
  // Instances de prefabs officiels du SDK : racine obligatoire pour
  // VRCWorld / VRCPortalMarker, un seul VRCWorld, id connu du catalogue.
  const sdkInstances = active.filter((o) => o.sdkPrefabId || isVrcWorldObject(o));
  for (const o of sdkInstances) {
    const spec = sdkPrefabSpecOf(o);
    if (!spec) {
      issues.push({ level: "warning", message: `${o.name} : prefab SDK inconnu « ${o.sdkPrefabId} » — il ne correspond à aucun prefab du SDK Worlds ${VRC_SDK_WORLDS_VERSION} connu de l'éditeur, l'export ne pourra pas le référencer.` });
    } else if (spec.rootOnly && o.parentId) {
      issues.push({ level: "warning", message: `${o.name} : le prefab SDK ${spec.label} doit rester à la racine de la hiérarchie${spec.id === "vrcPortalMarker" ? " (exigence du SDK pour synchroniser la destination du portail)" : ""} — remets-le à la racine (Parent : aucun).` });
    }
  }
  if (vrcWorlds.length > 1) {
    issues.push({ level: "warning", message: `${vrcWorlds.length} instances du prefab SDK VRCWorld : un seul VRC Scene Descriptor est attendu par scène, supprime les doublons.` });
  }
  for (const o of active) {
    if (o.scriptId && !(scene.scripts ?? []).some((sc) => sc.id === o.scriptId)) {
      issues.push({ level: "error", message: `${o.name} : script attaché introuvable dans le projet (supprimé ?) — détache-le ou rattache un script existant.` });
    }
    if (o.vrc?.udonBehaviour && !o.scriptId && !sdkPrefabSpecOf(o)) {
      issues.push({ level: "warning", message: `${o.name} : Udon Behaviour sans script attaché — placeholder exporté, attache un script .ts/.cs dans l'onglet Scripts.` });
    }
  }
  if (!issues.length) issues.push({ level: "warning", message: "Aucun problème détecté : la map est prête à builder dans Unity (Build & Test via le SDK)." });
  return issues;
}
