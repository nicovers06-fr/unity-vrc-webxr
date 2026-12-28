// Tests payloads projet compressés + sauvegarde gros projet (ADR-0036).
// Bug 2026-12-28 : import zip 106 Mio, 220 GameObjects, 22 scripts ->
// sauvegarde HTTP 502 (corps > 1 Mio détruit par le standalone, plafond
// 600 000 caractères tronquant en silence). Ici : projet synthétique
// comparable, JSON > 1 Mio, compression gz1: sous l'ancien plafond,
// round-trip exact, clair hérité lisible, et garde-fous source (413 JSON
// au lieu de destroy, plafonds relevés des deux serveurs, projet jamais
// perdu : copie IndexedDB + bandeau Réessayer).
//
//   bun client/test-project-payload.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPRESSED_PROJECT_PREFIX, decodeProjectPayload, encodeProjectPayload,
  isCompressedProjectPayload,
} from "./src/projectPayload";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// Projet synthétique comparable à « Portfolio XR - Vallée alpine » :
// 220 GameObjects normalisés (vrc complet) + 22 scripts Udon# volumineux.
const vrc = {
  pickup: { enabled: false, allowManipulationWhenEquipped: false, orientation: "Any", autoHold: "AutoDetect", interactionText: "Use", useText: "Use" },
  objectSync: { enabled: false, allowCollisionOwnershipTransfer: false },
  station: { enabled: false, canUseStationFromStation: true, playerMobility: "Mobile" },
  portalMarker: { enabled: false, roomId: "", offset: [0, 0, 0] },
  mirror: { enabled: false, reflectLayers: -1, disablePixelLights: false, maximumAntialiasing: 1 },
  videoPlayer: { enabled: false, url: "", loop: false },
  audioSource: { enabled: false, spatialize: true, gain: 10, far: 40, near: 0 },
  light: { enabled: false, type: "Point", color: "#ffffff", intensity: 1, range: 10, shadows: false },
  camera: { enabled: false, fieldOfView: 60, nearClip: 0.1, farClip: 100 },
  collider: { enabled: true, isTrigger: false, size: [1, 1, 1], center: [0, 0, 0], radius: 0.5, height: 2 },
  rigidbody: { enabled: false, mass: 1, drag: 0, angularDrag: 0.05, useGravity: true, isKinematic: false },
  animator: { enabled: false, controller: "", applyRootMotion: false },
  canvas: { enabled: false, renderMode: "WorldSpace", sortingOrder: 0 },
  textMeshPro: { enabled: false, text: "", fontSize: 36, color: "#ffffff" },
  image: { enabled: false, sprite: "", color: "#ffffff", raycastTarget: true },
  button: { enabled: false, interactable: true },
  slider: { enabled: false, minValue: 0, maxValue: 1, value: 0.5 },
  toggle: { enabled: false, isOn: false },
  inputField: { enabled: false, text: "", placeholder: "" },
  scrollRect: { enabled: false, horizontal: true, vertical: true },
  particleSystem: { enabled: false, maxParticles: 1000, duration: 5, looping: true },
  terrain: { enabled: false, heightmapResolution: 513 },
};
const objects = Array.from({ length: 220 }, (_, i) => ({
  id: `obj-${i.toString(36)}-portfolio-xr`,
  name: i === 0 ? "Portfolio XR - Vallée alpine" : `GameObject (${i})`,
  parentId: i === 0 ? null : "obj-0-portfolio-xr",
  kind: ["empty", "cube", "sphere", "plane", "cylinder"][i % 5],
  position: [Math.sin(i) * 40, (i % 17) * 0.75, Math.cos(i) * 40],
  rotation: [0, (i * 37) % 360, 0],
  scale: [1 + (i % 7) * 0.5, 1, 1 + (i % 5) * 0.25],
  active: true,
  tag: "Untagged",
  layer: 0,
  material: { shader: "VRChat/Mobile/Standard Lite", color: "#8a94a6", texture: "", metallic: 0, smoothness: 0.5 },
  scriptIds: i % 10 === 0 ? [`script-${i / 10}`] : [],
  vrc: structuredClone(vrc),
}));
const scriptBody = (n: number) => [
  "using UdonSharp;",
  "using UnityEngine;",
  "using VRC.SDKBase;",
  "",
  `public class PortfolioScript${n} : UdonSharpBehaviour`,
  "{",
  ...Array.from({ length: 260 }, (_, i) =>
    `    [UdonSynced] private float _value${i} = ${i}.5f; // état synchronisé ${i} du script ${n}, vallée alpine`),
  "    public override void Interact() { RequestSerialization(); }",
  "}",
].join("\n");
const scene = {
  name: "Portfolio XR - Vallée alpine",
  objects,
  scripts: Array.from({ length: 22 }, (_, i) => ({
    id: `script-${i}`, name: `PortfolioScript${i}`, language: "csharp", code: scriptBody(i),
  })),
  customShaders: [],
};
const sceneJson = JSON.stringify(scene);
check("projet synthétique : 220 objets, 22 scripts", objects.length === 220 && scene.scripts.length === 22);
const sceneBytes = new TextEncoder().encode(sceneJson).length;
check("JSON clair > 1 Mio en octets (l'ancien corps standalone détruisait la connexion -> 502)",
  sceneBytes > 1024 * 1024, `${sceneJson.length} caractères, ${sceneBytes} octets`);
check("JSON clair > ancien plafond 600 000 (troncature silencieuse avant)",
  sceneJson.length > 600_000);

const encoded = await encodeProjectPayload(sceneJson);
check("payload compressé préfixé gz1:", isCompressedProjectPayload(encoded)
  && encoded.startsWith(COMPRESSED_PROJECT_PREFIX));
check("payload compressé < ancien plafond 600 000 caractères",
  encoded.length < 600_000, `${encoded.length} caractères (ratio ${(sceneJson.length / encoded.length).toFixed(1)}x)`);
check("payload compressé très inférieur au corps HTTP relevé (32 Mio)",
  encoded.length < 32 * 1024 * 1024);
const decoded = await decodeProjectPayload(encoded);
check("round-trip compression exact (aucune perte)", decoded === sceneJson);
check("scène décompressée relisible (220 objets, 22 scripts)",
  (() => { const s = JSON.parse(decoded); return s.objects.length === 220 && s.scripts.length === 22; })());

const small = JSON.stringify({ name: "Petite", objects: [] });
check("petit payload : clair inchangé (lisible en base)", (await encodeProjectPayload(small)) === small);
check("clair hérité (ancien format sans préfixe) : lu tel quel",
  (await decodeProjectPayload(small)) === small);
check("prefabs vides : clair inchangé", (await encodeProjectPayload("[]")) === "[]");

// Garde-fous source : les deux serveurs + UI jamais-perdu.
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const standalone = read("server/standalone.mjs");
const actions = read("server/src/actions.ts");
const api = read("client/src/api.ts");
const app = read("client/src/App.tsx");
check("standalone : corps HTTP relevé à 32 Mio", standalone.includes("MAX_BODY_BYTES = 32 * 1024 * 1024"));
check("standalone : 413 JSON français, plus de req.destroy() sur /actions",
  standalone.includes("writeHead(413") && !/size > MAX_BODY_BYTES\) \{ req\.destroy/.test(standalone));
check("standalone : plafond projet 16 M sans troncature silencieuse (strProject)",
  standalone.includes("MAX_PROJECT_JSON_CHARS = 16_000_000")
  && standalone.includes("function strProject")
  && !standalone.includes("600_000"));
check("espace hébergé : plafond projet room 16 M (createRoom + saveScene, miroir standalone)",
  (actions.match(/z\.string\(\)\.max\(16_000_000\)/g) ?? []).length === 4
  && !actions.includes("600_000"));
check("api.ts : compression à la frontière + retry 502/503/504 idempotent",
  api.includes("encodeProjectPayload") && api.includes("decodeProjectPayload")
  && api.includes("RETRYABLE_ACTIONS") && api.includes("[502, 503, 504]"));
check("App : échec de sauvegarde = copie IndexedDB + bandeau Réessayer (jamais perdu)",
  app.includes("noteSaveFailure") && app.includes("saveProjectBackup")
  && app.includes("Réessayer la sauvegarde") && app.includes("Restaurer la copie locale"));
check("App : copie locale effacée seulement par une sauvegarde du même contexte/room/projet",
  app.includes("failure.context !== context || failure.roomCode !== roomCode")
  && app.includes("failure.projectName !== projectName")
  && !app.includes("noteSaveSuccess()"));
check("App : réessai bloqué inter-contexte (jamais sauvegarder/effacer depuis le mauvais contexte)",
  app.includes("saveFailure.context === \"room\" && roomCodeRef.current !== saveFailure.roomCode")
  && app.includes("saveFailure.context === \"solo\" && roomCodeRef.current"));
check("solo local : aucune action serveur saveProject (ni hébergé, ni standalone, ni client)",
  !actions.includes("saveProject:") && !standalone.includes("saveProject:")
  && !api.includes("saveProject") && !app.includes("api.saveProject"));
check("App : l'ouverture d'un projet ne « refuse » plus sur échec de sauvegarde",
  /noteSaveFailure\(project, "solo", null/.test(app)
  && /noteSaveFailure\(project, "room", code/.test(app));

console.log(failed ? "TEST PAYLOAD PROJET : ÉCHEC" : "TEST PAYLOAD PROJET : OK");
process.exit(failed ? 1 : 0);
