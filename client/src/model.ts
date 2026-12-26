// Modèle de scène façon Unity : GameObjects + Components, export .unity YAML
// (Force Text) + .meta + matériaux .mat + README d'import VRChat, import
// .unity texte / JSON de l'espace, zip "stored" sans dépendance.
//
// Référence du projet (versions supportées par VRChat / Creator Companion,
// PAS Unity 6) : l'UX, l'export YAML et le README sont alignés dessus.
export const UNITY_REFERENCE_VERSION = "2022.3.22f1";
export const VRC_SDK_WORLDS_VERSION = "3.10.7";
export const UNITY_REFERENCE_LABEL = `Unity ${UNITY_REFERENCE_VERSION} · VRChat SDK Worlds ${VRC_SDK_WORLDS_VERSION}`;

import { compileScript, TS_TEMPLATE, type ScriptAsset } from "./udon";
export type { ScriptAsset, ScriptLanguage } from "./udon";

export type Kind =
  | "empty" | "cube" | "sphere" | "capsule" | "cylinder" | "plane" | "quad"
  | "dirLight" | "pointLight" | "spotLight" | "camera" | "spawn"
  | "mirror" | "video" | "portal" | "pedestal" | "chair";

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
}
export const defaultVrc = (): VrcComponents => ({
  sceneDescriptor: { enabled: false, capacity: 16, respawnHeight: -10 },
  objectSync: false,
  pickup: { enabled: false, proximity: 0.2, orientation: "Any" },
  station: false, mirror: false, videoPlayer: false, portalMarker: false,
  audioSource: false, spatialAudio: false, avatarPedestal: false,
  uiShape: false, udonBehaviour: false,
});

export type Vec3 = [number, number, number];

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
}

export interface SceneData {
  name: string;
  objects: GameObjectData[];
  // Scripts du projet (.ts convertis en Udon# à l'export, .cs Udon#
  // directs exportés tels quels). Dans la scène : sauvegarde workspace et
  // synchronisation room les transportent comme les objets.
  scripts: ScriptAsset[];
}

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
  camera: "Camera", spawn: "Spawn Point",
  mirror: "Mirror", video: "Video Player (ProTV)", portal: "Portal Marker",
  pedestal: "Avatar Pedestal", chair: "Chair (VRC Station)",
};
export const kindLabel = (k: Kind) => KIND_LABELS[k];
export const isMeshKind = (k: Kind) => ["cube", "sphere", "capsule", "cylinder", "plane", "quad", "mirror", "video", "pedestal", "chair"].includes(k);
export const isLightKind = (k: Kind) => k === "dirLight" || k === "pointLight" || k === "spotLight";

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
  };
  const d = defaults[kind] ?? {};
  return {
    id: newId(), name, parentId, active: true, kind,
    pos: d.pos ?? [0, kind === "plane" || kind === "quad" ? 0 : 0.5, 0],
    rot: d.rot ?? [0, 0, 0],
    scale: d.scale ?? [1, 1, 1],
    color: d.color ?? "#c8ccd4",
    roughness: d.roughness ?? 0.6, metalness: d.metalness ?? 0,
    collider: isMeshKind(kind) ? "box" : "none",
    isTrigger: false,
    rigidbody: { enabled: false, mass: 1, gravity: true, kinematic: false },
    tag: d.tag ?? "Untagged", layer: d.layer ?? "Default",
    light: d.light ?? { intensity: 1, range: 10, angle: 30, color: "#ffffff" },
    cameraFov: 60,
    scriptId: null,
    vrc: (() => {
      const v = defaultVrc();
      if (kind === "spawn") v.sceneDescriptor.enabled = true;
      if (kind === "mirror") v.mirror = true;
      if (kind === "video") v.videoPlayer = true;
      if (kind === "portal") v.portalMarker = true;
      if (kind === "pedestal") v.avatarPedestal = true;
      if (kind === "chair") v.station = true;
      return v;
    })(),
  };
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

// Modèle « Map VRChat » : scène minimale valide (sol, spawn + Scene
// Descriptor, lumière, caméra, cube, miroir), nommée d'après le projet.
export function defaultScene(name = "SampleScene"): SceneData {
  const empty: SceneData = { name, objects: [], scripts: [] };
  const cam = makeObject("camera", empty);
  const light = makeObject("dirLight", empty);
  const ground = makeObject("plane", empty); ground.name = "Ground";
  const cube = makeObject("cube", empty); cube.pos = [0, 0.5, 2];
  const spawn = makeObject("spawn", empty); spawn.pos = [0, 0, -2];
  const mirror = makeObject("mirror", empty);
  return {
    name,
    objects: [cam, light, ground, cube, spawn, mirror],
    scripts: [{ id: newId(), name: "InteractExample", language: "typescript", source: TS_TEMPLATE }],
  };
}

// Modèle « Vide » : caméra + lumière directionnelle seulement, comme une
// scène Unity neuve. Les validations VRChat signaleront le spawn/descriptor
// manquants jusqu'à leur ajout.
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

const BUILTIN_MESH: Partial<Record<Kind, number>> = {
  cube: 10202, sphere: 10207, capsule: 10208, cylinder: 10206, plane: 10209, quad: 10210,
  mirror: 10210, video: 10210, pedestal: 10206, chair: 10202,
};
const BUILTIN_GUID = "0000000000000000e000000000000000";

function guidFrom(seed: string): string {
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
const quat = (rot: Vec3): [number, number, number, number] => {
  const [x, y, z] = rot.map((d) => (d * Math.PI) / 360) as unknown as Vec3; // demi-angles
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
};

export interface ExportFile { path: string; content: string }

export function materialName(o: GameObjectData): string {
  return `Mat_${o.color.replace("#", "")}_r${Math.round(o.roughness * 100)}_m${Math.round(o.metalness * 100)}`;
}

export function buildUnityExport(scene: SceneData): ExportFile[] {
  const files: ExportFile[] = [];
  // fileIDs stables par objet
  const ids = new Map<string, { go: number; tr: number; extra: number[] }>();
  scene.objects.forEach((o, i) => {
    const base = 100000 + i * 100;
    ids.set(o.id, { go: base, tr: base + 1, extra: [base + 2, base + 3, base + 4, base + 5, base + 6, base + 7] });
  });
  const childrenOf = (pid: string | null) => scene.objects.filter((o) => o.parentId === pid);
  const spawn = scene.objects.find((o) => o.kind === "spawn");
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

    if (isMeshKind(o.kind)) {
      const mf = nextExtra(); const mr = nextExtra();
      components.push({ fileID: mf }, { fileID: mr });
      compDocs.push(`--- !u!33 &${mf}
MeshFilter:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Mesh: {fileID: ${BUILTIN_MESH[o.kind] ?? 10202}, guid: ${BUILTIN_GUID}, type: 0}`);
      const matGuid = guidFrom(materialName(o));
      compDocs.push(`--- !u!23 &${mr}
MeshRenderer:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id.go}}
  m_Enabled: 1
  m_CastShadows: 1
  m_ReceiveShadows: 1
  m_DynamicOccludee: 1
  m_Materials:
  - {fileID: 2100000, guid: ${matGuid}, type: 2}
  m_SortingLayerID: 0
  m_SortingOrder: 0`);
    }
    if (o.collider !== "none" && isMeshKind(o.kind)) {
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
      const type = o.kind === "dirLight" ? 1 : o.kind === "pointLight" ? 2 : 0;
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
    // Composants VRChat SDK Worlds : placeholders documentés champ par champ.
    // Le vrai script (GUID du SDK) se branche dans Unity ; voir README du zip.
    const vrcDocs: { name: string; fields: string; scriptGuid?: string }[] = [];
    const v = o.vrc ?? defaultVrc();
    if (v.sceneDescriptor.enabled) vrcDocs.push({
      name: "VRC_SceneDescriptor",
      fields: `  capacity: ${f(v.sceneDescriptor.capacity)}\n  respawnHeightY: ${f(v.sceneDescriptor.respawnHeight)}\n  spawns:\n  - {fileID: ${id.tr}}\n  # À brancher dans Unity : Add Component > VRC Scene Descriptor,\n  # puis vérifier Spawns / Capacity / Respawn Height.`,
    });
    if (v.objectSync) vrcDocs.push({ name: "VRC_ObjectSync", fields: "  # Synchronise position/rotation de ce GameObject entre joueurs." });
    if (v.pickup.enabled) vrcDocs.push({
      name: "VRC_Pickup",
      fields: `  proximity: ${f(v.pickup.proximity)}\n  orientation: ${v.pickup.orientation} # Any=0, Grip=1, Gun=2 dans le SDK\n  # Nécessite aussi VRC_ObjectSync + Rigidbody + Collider dans Unity.`,
    });
    if (v.station) vrcDocs.push({ name: "VRC_Station", fields: "  # Station assise (chaise) : régler Player Mobility / Enter-Exit dans Unity." });
    if (v.mirror) vrcDocs.push({ name: "VRC_MirrorReflection", fields: "  # Miroir VRChat : layer MirrorReflection, Reflect Layers à régler dans Unity." });
    if (v.videoPlayer) vrcDocs.push({ name: "VRC_VideoPlayer / ProTV (placeholder)", fields: "  # Lecteur vidéo : importer ProTV (ou VRC Video Player du SDK) dans Unity et brancher l'écran." });
    if (v.portalMarker) vrcDocs.push({ name: "VRC_PortalMarker", fields: "  # Portail vers un autre monde : renseigner le World ID dans Unity." });
    if (v.audioSource) vrcDocs.push({ name: "VRC_AudioSource", fields: "  # Source audio VRChat (AudioSource Unity + spatialisation SDK)." });
    if (v.spatialAudio) vrcDocs.push({ name: "VRC_SpatialAudioSource", fields: "  # Audio spatialisé : Gain / Near / Far / Volumetric Radius à régler dans Unity." });
    if (v.avatarPedestal) vrcDocs.push({ name: "VRC_AvatarPedestal", fields: "  # Piédestal d'avatar : renseigner l'Avatar ID (blueprint) dans Unity." });
    if (v.uiShape) vrcDocs.push({ name: "VRC_UIShape", fields: "  # Rend un Canvas Unity interactif au laser VRChat." });
    if (v.udonBehaviour) {
      const attached = o.scriptId ? (scene.scripts ?? []).find((sc) => sc.id === o.scriptId) : undefined;
      if (attached) {
        const compiled = compileScript(attached);
        vrcDocs.push({
          name: `UdonBehaviour — script ${compiled.fileName} (${attached.language === "typescript" ? "converti depuis TypeScript" : "Udon# direct"})`,
          fields: `  # Script attaché dans l'éditeur : Assets/Scripts/${compiled.fileName} (GUID ci-dessous = celui de son .meta).\n  # Dans Unity, le SDK génère le programme UdonSharp depuis ce .cs : vérifie que l'UdonBehaviour pointe sur ce programme, puis règle les champs publics dans l'Inspector.`,
          scriptGuid: guidFrom(`script:${compiled.className}`),
        } as { name: string; fields: string });
      } else {
        vrcDocs.push({ name: "UdonBehaviour (placeholder)", fields: "  # Aucun script attaché dans l'éditeur : attache un script .ts/.cs (onglet Scripts) ou crée le programme UdonSharp dans Unity. Aucun C# arbitraire n'est compatible VRChat." });
      }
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
  m_Name: ${o.name}
  m_TagString: ${o.tag}
  m_Icon: {fileID: 0}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: ${o.active ? 1 : 0}`);

    const [qx, qy, qz, qw] = quat(o.rot);
    const parentTr = o.parentId ? (ids.get(o.parentId)?.tr ?? 0) : 0;
    const kids = childrenOf(o.id);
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
  m_Children:${kids.length ? "\n" + kids.map((k) => `  - {fileID: ${ids.get(k.id)?.tr ?? 0}}`).join("\n") : " []"}
  m_Father: {fileID: ${parentTr}}`);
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

  const mats = new Map<string, GameObjectData>();
  for (const o of scene.objects) if (isMeshKind(o.kind)) mats.set(materialName(o), o);
  for (const [name, o] of mats) {
    const [r, g, b] = hexToRgb(o.color);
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
  m_Name: ${name}
  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}
  m_Parent: {fileID: 0}
  m_ModifiedSerializedProperties: 0
  m_ValidKeywords: []
  m_InvalidKeywords: []
  m_LightmapFlags: 4
  m_EnableInstancingVariants: 0
  m_DoubleSidedGI: 0
  m_CustomRenderQueue: -1
  stringTagMap: {}
  disabledShaderPasses: []
  m_SavedProperties:
    serializedVersion: 3
    m_TexEnvs: []
    m_Ints: []
    m_Floats:
    - _Glossiness: ${f(1 - o.roughness)}
    - _Metallic: ${f(o.metalness)}
    m_Colors:
    - _Color: {r: ${f(r)}, g: ${f(g)}, b: ${f(b)}, a: 1}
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
2. Copie le dossier \`Assets/Scenes\` et \`Assets/Materials\` de ce zip dans le dossier \`Assets\` de ton projet Unity (garde les fichiers \`.meta\` à côté de chaque asset, ils portent les GUID).
3. Ouvre \`Assets/Scenes/${scene.name}.unity\` dans Unity.
4. Sélectionne l'objet **${spawn?.name ?? "Spawn Point"}** : il contient un MonoBehaviour placeholder (script manquant, GUID à zéro). Supprime ce composant, puis Add Component > **VRC Scene Descriptor** (VRChat SDK - Worlds). Assigne le Transform du spawn dans le champ **Spawns** du descriptor (et règle Capacity / Respawn Height).
5. Vérifie les matériaux : chaque primitive utilise un matériau Standard généré dans \`Assets/Materials\` (couleur, metallic, smoothness = 1 - roughness). Remplace-les par tes propres matériaux/textures si besoin.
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

## Ce qui est exporté
- Hiérarchie, Transforms (position/rotation/échelle), état actif, Tag et Layer (index).
- Primitives Unity (Cube/Sphere/Capsule/Cylinder/Plane/Quad) via les meshes builtin.
- Lumières Directional/Point/Spot, Camera + AudioListener.
- Colliders Box/Sphere/Capsule (+ Is Trigger) et Rigidbody (masse, gravité, kinematic).

## Limites honnêtes
- Les composants VRChat (VRC_SceneDescriptor, VRC_Pickup, Udon, mirrors, portals…) ne sont **pas** générés : seul un placeholder documenté marque l'emplacement du spawn. Ajoute-les dans Unity via le SDK.
- Aucun mesh externe, texture, prefab ou script n'est inclus : seuls les assets ci-dessus existent. Les GUID des matériaux générés sont stables pour ce zip ; si tu déplaces les fichiers sans leurs \`.meta\`, Unity régénérera les GUID et les références casseront.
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
  const obj = raw as { name?: unknown; objects?: unknown; scripts?: unknown };
  if (!Array.isArray(obj.objects)) throw new Error("JSON de scène invalide : champ objects manquant.");
  const objects = (obj.objects as GameObjectData[]).map((o) => ({
    ...makeObject((o.kind as Kind) ?? "empty", { name: "", objects: [], scripts: [] }),
    ...o,
    vrc: { ...defaultVrc(), ...(o.vrc ?? {}),
      sceneDescriptor: { ...defaultVrc().sceneDescriptor, ...(o.vrc?.sceneDescriptor ?? {}) },
      pickup: { ...defaultVrc().pickup, ...(o.vrc?.pickup ?? {}) } },
    id: typeof o.id === "string" && o.id ? o.id : newId(),
  }));
  const scripts: ScriptAsset[] = Array.isArray(obj.scripts)
    ? (obj.scripts as ScriptAsset[]).filter(
        (sc) => sc && typeof sc.name === "string" && typeof sc.source === "string"
          && (sc.language === "typescript" || sc.language === "udonsharp"),
      ).map((sc) => ({ ...sc, id: typeof sc.id === "string" && sc.id ? sc.id : newId() }))
    : [];
  return { name: typeof obj.name === "string" ? obj.name : "ImportedScene", objects, scripts };
}

const MESH_KIND: Record<number, Kind> = { 10202: "cube", 10207: "sphere", 10208: "capsule", 10206: "cylinder", 10209: "plane", 10210: "quad" };

export function parseUnityYaml(text: string, fileName: string): SceneData {
  if (!text.startsWith("%YAML")) {
    throw new Error("Fichier .unity binaire (ou non-YAML) : réexporte la scène en Force Text (Project Settings > Editor > Asset Serialization = Force Text) puis réimporte-la. Aucun export corrompu n'a été produit.");
  }
  const docs = text.split(/^--- !u!(\d+) &(\d+)\s*$/m);
  // docs: [prefix, classId, fileId, body, classId, fileId, body, ...]
  interface Doc { cls: number; fileId: number; body: string }
  const parsed: Doc[] = [];
  for (let i = 1; i + 2 < docs.length + 1 && i + 2 <= docs.length - 1; i += 3) {
    parsed.push({ cls: Number(docs[i]), fileId: Number(docs[i + 1]), body: docs[i + 2] ?? "" });
  }
  const field = (body: string, name: string) => new RegExp(`^\\s*${name}:\\s*(.*)$`, "m").exec(body)?.[1]?.trim();
  const vec = (body: string, name: string): Vec3 => {
    const m = new RegExp(`${name}: \\{x: ([-\\d.eE]+), y: ([-\\d.eE]+), z: ([-\\d.eE]+)`).exec(body);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  };
  const gameObjects = new Map<number, Doc>();
  const transforms = new Map<number, Doc>(); // fileId transform -> doc
  const trByGo = new Map<number, Doc>();
  const meshByGo = new Map<number, Kind>();
  const colliderByGo = new Map<number, GameObjectData["collider"]>();
  const lightByGo = new Map<number, Kind>();
  const cameraGos = new Set<number>();
  for (const d of parsed) {
    if (d.cls === 1) gameObjects.set(d.fileId, d);
    if (d.cls === 4) {
      transforms.set(d.fileId, d);
      const go = Number(/m_GameObject: \{fileID: (\d+)\}/.exec(d.body)?.[1] ?? 0);
      if (go) trByGo.set(go, d);
    }
    const goRef = Number(/m_GameObject: \{fileID: (\d+)\}/.exec(d.body)?.[1] ?? 0);
    if (d.cls === 33 && goRef) {
      const meshId = Number(/m_Mesh: \{fileID: (\d+)/.exec(d.body)?.[1] ?? 0);
      meshByGo.set(goRef, MESH_KIND[meshId] ?? "cube");
    }
    if ((d.cls === 65 || d.cls === 135 || d.cls === 136) && goRef) {
      colliderByGo.set(goRef, d.cls === 65 ? "box" : d.cls === 135 ? "sphere" : "capsule");
    }
    if (d.cls === 108 && goRef) {
      const t = Number(field(d.body, "m_Type") ?? 1);
      lightByGo.set(goRef, t === 1 ? "dirLight" : t === 2 ? "pointLight" : "spotLight");
    }
    if (d.cls === 20 && goRef) cameraGos.add(goRef);
  }
  if (!gameObjects.size) throw new Error("Aucun GameObject trouvé dans ce .unity YAML.");
  const idByGo = new Map<number, string>();
  for (const fileId of gameObjects.keys()) idByGo.set(fileId, newId());
  const goByTransform = new Map<number, number>();
  for (const [go, tr] of trByGo) goByTransform.set(tr.fileId, go);

  const scene: SceneData = { name: fileName.replace(/\.unity$/i, "") || "ImportedScene", objects: [], scripts: [] };
  for (const [fileId, doc] of gameObjects) {
    const kind = meshByGo.get(fileId) ?? lightByGo.get(fileId) ?? (cameraGos.has(fileId) ? "camera" : "empty");
    const o = makeObject(kind, scene);
    o.id = idByGo.get(fileId) ?? o.id;
    o.name = field(doc.body, "m_Name") ?? o.name;
    o.active = field(doc.body, "m_IsActive") !== "0";
    o.tag = field(doc.body, "m_TagString") ?? "Untagged";
    const layerIdx = Number(field(doc.body, "m_Layer") ?? 0);
    o.layer = LAYERS[layerIdx] ?? "Default";
    o.collider = colliderByGo.get(fileId) ?? (isMeshKind(kind) ? "box" : "none");
    const tr = trByGo.get(fileId);
    if (tr) {
      o.pos = vec(tr.body, "m_LocalPosition");
      o.scale = vec(tr.body, "m_LocalScale");
      const q = /m_LocalRotation: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+), w: ([-\d.eE]+)\}/.exec(tr.body);
      if (q) {
        const [x, y, z, w] = [Number(q[1]), Number(q[2]), Number(q[3]), Number(q[4])];
        const sinr = 2 * (w * x + y * z), cosr = 1 - 2 * (x * x + y * y);
        const sinp = Math.max(-1, Math.min(1, 2 * (w * y - z * x)));
        const siny = 2 * (w * z + x * y), cosy = 1 - 2 * (y * y + z * z);
        o.rot = [
          (Math.atan2(sinr, cosr) * 180) / Math.PI,
          (Math.asin(sinp) * 180) / Math.PI,
          (Math.atan2(siny, cosy) * 180) / Math.PI,
        ];
      }
      const father = Number(/m_Father: \{fileID: (\d+)\}/.exec(tr.body)?.[1] ?? 0);
      const parentGo = father ? goByTransform.get(father) : undefined;
      o.parentId = parentGo ? (idByGo.get(parentGo) ?? null) : null;
    }
    scene.objects.push(o);
  }
  return scene;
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
    const data = encoder.encode(file.content);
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
  audioSources: number; pickups: number; rankPC: string; rankQuest: string;
}
const TRIANGLES: Partial<Record<Kind, number>> = {
  cube: 12, chair: 12, quad: 2, plane: 200, mirror: 2, video: 2,
  sphere: 760, capsule: 720, cylinder: 224, pedestal: 224,
};
export function vrcBudgets(scene: SceneData): VrcBudgets {
  const active = scene.objects.filter((o) => o.active);
  const triangles = active.reduce((sum, o) => sum + (TRIANGLES[o.kind] ?? 0), 0);
  const materials = new Set(active.filter((o) => isMeshKind(o.kind)).map(materialName)).size;
  const realtimeLights = active.filter((o) => o.kind === "pointLight" || o.kind === "spotLight").length;
  const audioSources = active.filter((o) => o.vrc?.audioSource || o.vrc?.spatialAudio).length;
  const pickups = active.filter((o) => o.vrc?.pickup.enabled).length;
  const rank = (triLimit: number, matLimit: number) =>
    triangles <= triLimit * 0.25 && materials <= matLimit * 0.4 ? "Excellent"
    : triangles <= triLimit * 0.6 && materials <= matLimit * 0.7 ? "Good"
    : triangles <= triLimit && materials <= matLimit ? "Medium" : "Poor / Very Poor";
  return {
    triangles, materials, realtimeLights, audioSources, pickups,
    rankPC: rank(1_000_000, 100), rankQuest: rank(250_000, 30),
  };
}
export function validateVRChat(scene: SceneData, platform: "pc" | "quest"): VrcIssue[] {
  const issues: VrcIssue[] = [];
  const active = scene.objects.filter((o) => o.active);
  const spawns = active.filter((o) => o.kind === "spawn");
  const descriptors = active.filter((o) => o.vrc?.sceneDescriptor.enabled);
  if (!spawns.length) issues.push({ level: "error", message: "Aucun Spawn Point : les joueurs n'ont nulle part où apparaître (GameObject > VRChat > Spawn Point)." });
  if (!descriptors.length) issues.push({ level: "error", message: "Aucun VRC Scene Descriptor : VRChat refusera le build (Add Component > VRC Scene Descriptor sur le Spawn)." });
  if (descriptors.length > 1) issues.push({ level: "warning", message: `${descriptors.length} VRC Scene Descriptors : un seul est attendu par scène.` });
  const b = vrcBudgets(scene);
  const lightLimit = platform === "quest" ? 2 : 8;
  if (b.realtimeLights > lightLimit) issues.push({ level: "warning", message: `${b.realtimeLights} lumières temps réel (Point/Spot) : budget ${platform === "quest" ? "Quest" : "PC"} conseillé ≤ ${lightLimit}, préfère le baked.` });
  if (platform === "quest" && b.triangles > 250_000) issues.push({ level: "warning", message: `${b.triangles.toLocaleString("fr-FR")} triangles estimés : au-delà du budget Quest (~250k), rang ${b.rankQuest}.` });
  if (platform === "quest" && b.materials > 30) issues.push({ level: "warning", message: `${b.materials} matériaux : budget Quest conseillé ≤ 30 (draw calls).` });
  if (b.audioSources > 16) issues.push({ level: "warning", message: `${b.audioSources} sources audio : VRChat recommande de limiter les Audio Sources simultanées.` });
  for (const o of active) {
    if (isMeshKind(o.kind) && o.collider === "none" && o.kind !== "mirror" && o.kind !== "video") {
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
  for (const script of scene.scripts ?? []) {
    const compiled = compileScript(script);
    for (const issue of compiled.issues) {
      issues.push({
        level: issue.level,
        message: `Script ${script.name}.${script.language === "typescript" ? "ts" : "cs"}${issue.line ? ` ligne ${issue.line}` : ""} : ${issue.message}`,
      });
    }
  }
  for (const o of active) {
    if (o.scriptId && !(scene.scripts ?? []).some((sc) => sc.id === o.scriptId)) {
      issues.push({ level: "error", message: `${o.name} : script attaché introuvable dans le projet (supprimé ?) — détache-le ou rattache un script existant.` });
    }
    if (o.vrc?.udonBehaviour && !o.scriptId) {
      issues.push({ level: "warning", message: `${o.name} : Udon Behaviour sans script attaché — placeholder exporté, attache un script .ts/.cs dans l'onglet Scripts.` });
    }
  }
  if (!issues.length) issues.push({ level: "warning", message: "Aucun problème détecté : la map est prête à builder dans Unity (Build & Test via le SDK)." });
  return issues;
}
