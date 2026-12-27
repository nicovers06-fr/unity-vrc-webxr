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
  DEFAULT_EDITOR_LAYOUT, EDITOR_LAYOUT_LIMITS, EDITOR_LAYOUT_STORAGE_KEY,
  normalizeEditorLayout, readEditorLayout, writeEditorLayout, type LayoutStorage,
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

console.log(failed ? "TEST LAYOUT : ÉCHEC" : "TEST LAYOUT : OK (local, borné, jamais synchronisé)");
process.exit(failed ? 1 : 0);
