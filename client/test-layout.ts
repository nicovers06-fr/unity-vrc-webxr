// Test de la disposition locale redimensionnable (layout.ts) :
//
//   bun client/test-layout.ts
//
// Vérifie : défauts Unity inchangés, bornes min/max, persistance par
// navigateur, et surtout la non-synchronisation — redimensionner chez un
// participant n'émet aucune op P2P et ne touche pas la disposition d'un
// second participant (les tailles ne vivent ni dans le projet ni dans
// projectSync).
import { defaultScene } from "./src/model";
import { diffProject, type ProjectState } from "./src/projectSync";
import {
  DEFAULT_DOCK_LAYOUT, DEFAULT_EDITOR_LAYOUT, DOCK_LAYOUT_STORAGE_KEY,
  EDITOR_LAYOUT_LIMITS, EDITOR_LAYOUT_STORAGE_KEY, activateDockTab, dockZoneOf,
  moveDockTab, normalizeDockLayout, normalizeEditorLayout, readDockLayout,
  readEditorLayout, writeDockLayout, writeEditorLayout, type LayoutStorage,
} from "./src/layout";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const fakeStorage = (): LayoutStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
};

// 1. Premier lancement : disposition Unity par défaut inchangée.
check("défauts Unity inchangés (228 / 308 / 196 / 150 / 190 / 62)",
  DEFAULT_EDITOR_LAYOUT.hierarchyWidth === 228
  && DEFAULT_EDITOR_LAYOUT.inspectorWidth === 308
  && DEFAULT_EDITOR_LAYOUT.bottomHeight === 196
  && DEFAULT_EDITOR_LAYOUT.projectTreeWidth === 150
  && DEFAULT_EDITOR_LAYOUT.scriptListWidth === 190
  && DEFAULT_EDITOR_LAYOUT.mobilePanelHeight === 62);
check("stockage vide = défauts",
  JSON.stringify(readEditorLayout(fakeStorage())) === JSON.stringify(DEFAULT_EDITOR_LAYOUT));

// 2. Bornes : aucune zone ne peut être perdue ni envahir l'écran.
const clamped = normalizeEditorLayout({
  hierarchyWidth: 10, inspectorWidth: 5000, bottomHeight: Number.NaN,
  projectTreeWidth: -50, scriptListWidth: 9999, mobilePanelHeight: 500,
});
check("bornes min/max appliquées, valeurs invalides = défaut",
  clamped.hierarchyWidth === EDITOR_LAYOUT_LIMITS.hierarchyWidth.min
  && clamped.inspectorWidth === EDITOR_LAYOUT_LIMITS.inspectorWidth.max
  && clamped.bottomHeight === DEFAULT_EDITOR_LAYOUT.bottomHeight
  && clamped.projectTreeWidth === EDITOR_LAYOUT_LIMITS.projectTreeWidth.min
  && clamped.scriptListWidth === EDITOR_LAYOUT_LIMITS.scriptListWidth.max
  && clamped.mobilePanelHeight === EDITOR_LAYOUT_LIMITS.mobilePanelHeight.max,
  JSON.stringify(clamped));
check("contenu illisible = défauts",
  JSON.stringify(normalizeEditorLayout("n'importe quoi")) === JSON.stringify(DEFAULT_EDITOR_LAYOUT));

// 3. Persistance locale par navigateur : A redimensionne, B ne bouge pas.
const browserA = fakeStorage();
const browserB = fakeStorage();
writeEditorLayout({ ...DEFAULT_EDITOR_LAYOUT, hierarchyWidth: 340, inspectorWidth: 420, bottomHeight: 300 }, browserA);
const layoutA = readEditorLayout(browserA);
const layoutB = readEditorLayout(browserB);
check("participant A retrouve ses tailles après rechargement",
  layoutA.hierarchyWidth === 340 && layoutA.inspectorWidth === 420 && layoutA.bottomHeight === 300);
check("participant B garde ses propres tailles (défauts)",
  JSON.stringify(layoutB) === JSON.stringify(DEFAULT_EDITOR_LAYOUT));
check("une seule clé locale, sans projet ni code de room",
  [...browserA.data.keys()].join(",") === EDITOR_LAYOUT_STORAGE_KEY
  && !(browserA.data.get(EDITOR_LAYOUT_STORAGE_KEY) ?? "").includes("scene")
  && !(browserA.data.get(EDITOR_LAYOUT_STORAGE_KEY) ?? "").includes("room"));

// 4. En room : redimensionner n'émet aucune op et le projet partagé est
//    bit pour bit identique avant/après (la disposition n'y figure pas).
const roomProject: ProjectState = { scene: defaultScene("Projet Room"), blueprintId: "wrld_room", prefabs: [] };
const beforeResize = structuredClone(roomProject);
writeEditorLayout({ ...layoutA, hierarchyWidth: 500, bottomHeight: 520 }, browserA);
check("redimensionnement en room = 0 op P2P",
  diffProject(beforeResize, roomProject).length === 0);
check("projet de room inchangé par le redimensionnement",
  JSON.stringify(roomProject) === JSON.stringify(beforeResize));
check("second participant toujours sur ses tailles après le resize de A",
  JSON.stringify(readEditorLayout(browserB)) === JSON.stringify(DEFAULT_EDITOR_LAYOUT)
  && readEditorLayout(browserA).hierarchyWidth === 500);

// 5. Docking des onglets : défaut Unity, déplacement de zone en zone,
//    réordonnancement, zone vide, réparation, persistance locale A/B,
//    et 0 op en room (la disposition des onglets n'est pas dans le projet).
check("dock par défaut = disposition Unity + IA à droite",
  JSON.stringify(readDockLayout(fakeStorage())) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
check("onglet IA en zone de droite par défaut, avec l'Inspector",
  DEFAULT_DOCK_LAYOUT.zones.right.join(",") === "inspector,ai"
  && DEFAULT_DOCK_LAYOUT.active.right === "inspector"
  && dockZoneOf(DEFAULT_DOCK_LAYOUT, "ai") === "right");
{
  // Bas -> droite (Console à côté de l'Inspector), puis retour en bas.
  const moved = moveDockTab(DEFAULT_DOCK_LAYOUT, "console", "right");
  check("onglet du bas déposé dans la zone de droite",
    moved.zones.right.join(",") === "inspector,ai,console"
    && !moved.zones.bottom.includes("console")
    && moved.active.right === "console"
    && dockZoneOf(moved, "console") === "right");
  const back = moveDockTab(moved, "console", "bottom", 1);
  check("onglet latéral redéposé en bas à l'index visé",
    back.zones.bottom.join(",") === "project,console,vrcsdk,room,scripts"
    && back.active.bottom === "console");
  // Réordonnancement intra-zone : Scripts avant Project (dépose index 0),
  // puis Project déposé en fin (index = longueur).
  const reordered = moveDockTab(DEFAULT_DOCK_LAYOUT, "scripts", "bottom", 0);
  check("réordonnancement dans la même zone",
    reordered.zones.bottom.join(",") === "scripts,project,console,vrcsdk,room");
  const toEnd = moveDockTab(DEFAULT_DOCK_LAYOUT, "project", "bottom", 5);
  check("dépose en fin de zone (index ajusté après retrait)",
    toEnd.zones.bottom.join(",") === "console,vrcsdk,room,scripts,project");
  // Zone vide proprement gérée : Hierarchy part au centre, gauche vide.
  const emptied = moveDockTab(DEFAULT_DOCK_LAYOUT, "hierarchy", "center");
  check("zone vide : aucun onglet, actif null, pas de trou cassé",
    emptied.zones.left.length === 0 && emptied.active.left === null
    && emptied.zones.center.join(",") === "scene,game,hierarchy");
  const refilled = moveDockTab(emptied, "hierarchy", "left");
  check("zone vide re-remplie par un dépôt",
    refilled.zones.left.join(",") === "hierarchy" && refilled.active.left === "hierarchy");
  // Activation simple.
  check("activation d'un onglet dans sa zone",
    activateDockTab(DEFAULT_DOCK_LAYOUT, "scripts").active.bottom === "scripts");
  // Réparation : inconnus/doublons retirés, manquants remis par défaut.
  const repaired = normalizeDockLayout({
    zones: { left: ["console", "console", "nimporte-quoi"], center: ["scene"], right: [], bottom: ["project"] },
    active: { left: "scripts", center: "game", right: "inspector", bottom: "project" },
  });
  const allTabs = Object.values(repaired.zones).flat();
  check("disposition relue réparée (10 onglets, sans doublon, actifs valides)",
    allTabs.length === 10 && new Set(allTabs).size === 10
    && repaired.zones.left.join(",") === "console,hierarchy"
    && repaired.zones.right.includes("ai")
    && repaired.active.left === "console"
    && repaired.active.center === "game");
  const legacy = normalizeDockLayout({
    zones: { left: ["hierarchy"], center: ["scene", "game"], right: ["inspector"], bottom: ["scripts", "project", "console", "vrcsdk", "room"] },
    active: { left: "hierarchy", center: "scene", right: "inspector", bottom: "scripts" },
  });
  check("ancienne disposition sans IA : onglet IA ajouté à droite, reste inchangé",
    legacy.zones.right.join(",") === "inspector,ai"
    && legacy.zones.bottom.join(",") === "scripts,project,console,vrcsdk,room"
    && legacy.active.bottom === "scripts" && legacy.active.right === "inspector");
  const aiMoved = moveDockTab(DEFAULT_DOCK_LAYOUT, "ai", "bottom");
  check("onglet IA déplaçable comme les autres (droite -> bas)",
    dockZoneOf(aiMoved, "ai") === "bottom" && aiMoved.active.bottom === "ai"
    && aiMoved.zones.right.join(",") === "inspector");
  check("dock illisible = défaut Unity + IA à droite",
    JSON.stringify(normalizeDockLayout(42)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
  // Persistance locale : A déplace, B inchangé, rechargement de A fidèle.
  const dockA = fakeStorage(); const dockB = fakeStorage();
  writeDockLayout(moveDockTab(DEFAULT_DOCK_LAYOUT, "scripts", "right", 0), dockA);
  check("participant A retrouve son docking après rechargement",
    readDockLayout(dockA).zones.right.join(",") === "scripts,inspector,ai");
  check("participant B garde la disposition Unity par défaut",
    JSON.stringify(readDockLayout(dockB)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
  check("clé dock locale unique, sans projet ni code de room",
    [...dockA.data.keys()].join(",") === DOCK_LAYOUT_STORAGE_KEY
    && !(dockA.data.get(DOCK_LAYOUT_STORAGE_KEY) ?? "").includes("objects")
    && !(dockA.data.get(DOCK_LAYOUT_STORAGE_KEY) ?? "").includes("roomCode"));
  // En room : déplacer des onglets n'émet aucune op, projet inchangé.
  const beforeDock = structuredClone(roomProject);
  writeDockLayout(moveDockTab(readDockLayout(dockA), "hierarchy", "bottom"), dockA);
  check("docking en room = 0 op P2P, projet de room inchangé",
    diffProject(beforeDock, roomProject).length === 0
    && JSON.stringify(roomProject) === JSON.stringify(beforeDock));
  check("second participant toujours sur son docking après les déplacements de A",
    JSON.stringify(readDockLayout(dockB)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
}

console.log(failed ? "TEST LAYOUT : ÉCHEC" : "TEST LAYOUT : OK (local, borné, jamais synchronisé)");
process.exit(failed ? 1 : 0);
