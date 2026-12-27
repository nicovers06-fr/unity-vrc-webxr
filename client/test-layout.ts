// Test de la disposition locale redimensionnable (layout.ts) :
//
//   bun client/test-layout.ts
//
// Vérifie : défauts Unity inchangés, bornes min/max, persistance par
// navigateur, et surtout la non-synchronisation — redimensionner chez un
// participant n'émet aucune op P2P et ne touche pas la disposition d'un
// second participant (les tailles ne vivent ni dans le projet ni dans
// projectSync).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultScene } from "./src/model";
import { diffProject, type ProjectState } from "./src/projectSync";
import {
  DEFAULT_DOCK_LAYOUT, DEFAULT_EDITOR_LAYOUT, DEFAULT_PANEL_VISIBILITY,
  DOCK_LAYOUT_STORAGE_KEY, EDITOR_LAYOUT_LIMITS, EDITOR_LAYOUT_STORAGE_KEY,
  PANEL_VISIBILITY_STORAGE_KEY, activateDockTab, dockZoneOf,
  hasDockTab, moveDockTab, normalizeDockLayout, normalizeEditorLayout,
  normalizePanelVisibility, readDockLayout, readEditorLayout,
  readPanelVisibility, removeAiDockTab, showAiDockTab, togglePanelVisibility,
  writeDockLayout, writeEditorLayout, writePanelVisibility, type LayoutStorage,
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
check("premier lancement / reset = disposition Unity sans onglet IA",
  JSON.stringify(readDockLayout(fakeStorage())) === JSON.stringify(DEFAULT_DOCK_LAYOUT)
  && !hasDockTab(DEFAULT_DOCK_LAYOUT, "ai")
  && DEFAULT_DOCK_LAYOUT.aiPanelSelected === false);
check("zone de droite par défaut = Inspector seul, aucun onglet IA nulle part",
  DEFAULT_DOCK_LAYOUT.zones.right.join(",") === "inspector"
  && DEFAULT_DOCK_LAYOUT.active.right === "inspector"
  && Object.values(DEFAULT_DOCK_LAYOUT.zones).flat().length === 9);
{
  // Bas -> droite (Console à côté de l'Inspector), puis retour en bas.
  const moved = moveDockTab(DEFAULT_DOCK_LAYOUT, "console", "right");
  check("onglet du bas déposé dans la zone de droite",
    moved.zones.right.join(",") === "inspector,console"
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
  check("disposition relue réparée (9 onglets obligatoires, sans IA, actifs valides)",
    allTabs.length === 9 && new Set(allTabs).size === 9 && !allTabs.includes("ai")
    && repaired.zones.left.join(",") === "console,hierarchy"
    && repaired.active.left === "console"
    && repaired.active.center === "game");
  const legacy = normalizeDockLayout({
    zones: { left: ["hierarchy"], center: ["scene", "game"], right: ["inspector"], bottom: ["scripts", "project", "console", "vrcsdk", "room"] },
    active: { left: "hierarchy", center: "scene", right: "inspector", bottom: "scripts" },
  });
  check("ancienne disposition sans IA : reste sans IA, reste inchangé",
    !hasDockTab(legacy, "ai") && legacy.zones.right.join(",") === "inspector"
    && legacy.zones.bottom.join(",") === "scripts,project,console,vrcsdk,room"
    && legacy.active.bottom === "scripts" && legacy.active.right === "inspector");
  // Ancienne disposition AVEC onglet IA automatique (sans sélection
  // explicite persistée) : migration = onglet IA retiré, reste préservé.
  const legacyWithAi = normalizeDockLayout({
    zones: { left: ["hierarchy"], center: ["scene", "game"], right: ["inspector", "ai"], bottom: ["project", "console", "vrcsdk", "room", "scripts"] },
    active: { left: "hierarchy", center: "scene", right: "ai", bottom: "project" },
  });
  check("ancienne disposition avec IA automatique : onglet IA retiré à la migration",
    !hasDockTab(legacyWithAi, "ai") && legacyWithAi.aiPanelSelected === false
    && legacyWithAi.zones.right.join(",") === "inspector"
    && legacyWithAi.active.right === "inspector");
  const legacyAiBottom = normalizeDockLayout({
    zones: { left: ["hierarchy"], center: ["scene", "game"], right: ["inspector"], bottom: ["project", "ai", "console", "vrcsdk", "room", "scripts"] },
    active: { left: "hierarchy", center: "scene", right: "inspector", bottom: "ai" },
  });
  check("ancienne IA dockée en bas sans sélection : retirée aussi, actif réparé",
    !hasDockTab(legacyAiBottom, "ai") && legacyAiBottom.active.bottom === "project");
  // Activation seule (sans toggle panneau) : la disposition par défaut
  // ne contient toujours aucun onglet IA, et ni l'activation ni le
  // déplacement de l'onglet absent ne le créent.
  check("activation seule sans sélection du panneau = pas d'onglet IA",
    !hasDockTab(activateDockTab(DEFAULT_DOCK_LAYOUT, "ai"), "ai")
    && !hasDockTab(moveDockTab(DEFAULT_DOCK_LAYOUT, "ai", "right"), "ai"));
  // Toggle panneau actif (agent activé) : onglet IA à droite, actif.
  const aiShown = showAiDockTab(DEFAULT_DOCK_LAYOUT);
  check("activation + toggle panneau = onglet IA en zone de droite, au premier plan",
    aiShown.zones.right.join(",") === "inspector,ai" && aiShown.active.right === "ai"
    && aiShown.aiPanelSelected === true && dockZoneOf(aiShown, "ai") === "right");
  const aiMoved = moveDockTab(aiShown, "ai", "bottom");
  check("onglet IA affiché déplaçable comme les autres (droite -> bas)",
    dockZoneOf(aiMoved, "ai") === "bottom" && aiMoved.active.bottom === "ai"
    && aiMoved.zones.right.join(",") === "inspector" && aiMoved.aiPanelSelected === true);
  check("toggle panneau réactivé : premier plan là où l'onglet est docké",
    showAiDockTab(aiMoved).active.bottom === "ai"
    && dockZoneOf(showAiDockTab(aiMoved), "ai") === "bottom");
  // Toggle inactif / désactivation de l'agent : onglet retiré.
  const aiHidden = removeAiDockTab(aiMoved);
  check("masquer le panneau / désactiver l'IA = onglet IA retiré",
    !hasDockTab(aiHidden, "ai") && aiHidden.aiPanelSelected === false
    && aiHidden.active.bottom === "project");
  check("réafficher après masquage = onglet IA replacé à droite",
    showAiDockTab(aiHidden).zones.right.join(",") === "inspector,ai");
  check("dock illisible = défaut Unity sans onglet IA",
    JSON.stringify(normalizeDockLayout(42)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
  // Persistance locale : A déplace, B inchangé, rechargement de A fidèle.
  const dockA = fakeStorage(); const dockB = fakeStorage();
  writeDockLayout(moveDockTab(DEFAULT_DOCK_LAYOUT, "scripts", "right", 0), dockA);
  check("participant A retrouve son docking après rechargement",
    readDockLayout(dockA).zones.right.join(",") === "scripts,inspector");
  check("participant B garde la disposition Unity par défaut",
    JSON.stringify(readDockLayout(dockB)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
  check("clé dock locale unique, sans projet ni code de room",
    [...dockA.data.keys()].join(",") === DOCK_LAYOUT_STORAGE_KEY
    && !(dockA.data.get(DOCK_LAYOUT_STORAGE_KEY) ?? "").includes("objects")
    && !(dockA.data.get(DOCK_LAYOUT_STORAGE_KEY) ?? "").includes("roomCode"));
  // Sélection explicite persistée : rechargement = onglet retrouvé là
  // où il a été docké (disposition locale), toggle toujours coché.
  const dockAi = fakeStorage();
  writeDockLayout(moveDockTab(showAiDockTab(DEFAULT_DOCK_LAYOUT), "ai", "bottom"), dockAi);
  const reloadedAi = readDockLayout(dockAi);
  check("panneau IA sélectionné retrouvé après rechargement, zone conservée",
    reloadedAi.aiPanelSelected === true && dockZoneOf(reloadedAi, "ai") === "bottom");
  check("autre navigateur sans sélection : aucun onglet IA",
    !hasDockTab(readDockLayout(fakeStorage()), "ai"));
  // En room : déplacer des onglets n'émet aucune op, projet inchangé.
  const beforeDock = structuredClone(roomProject);
  writeDockLayout(moveDockTab(readDockLayout(dockA), "hierarchy", "bottom"), dockA);
  check("docking en room = 0 op P2P, projet de room inchangé",
    diffProject(beforeDock, roomProject).length === 0
    && JSON.stringify(roomProject) === JSON.stringify(beforeDock));
  check("second participant toujours sur son docking après les déplacements de A",
    JSON.stringify(readDockLayout(dockB)) === JSON.stringify(DEFAULT_DOCK_LAYOUT));
}

// 6. Panneaux ouverts/fermés (boutons swipe desktop/tablette) : défauts
//    ouverts, bascule par zone, persistance locale A/B, réparation,
//    taille mémorisée intacte à la réouverture, 0 op en room.
check("panneaux ouverts par défaut (gauche/droite/bas)",
  JSON.stringify(readPanelVisibility(fakeStorage())) === JSON.stringify(DEFAULT_PANEL_VISIBILITY)
  && DEFAULT_PANEL_VISIBILITY.left && DEFAULT_PANEL_VISIBILITY.right && DEFAULT_PANEL_VISIBILITY.bottom);
{
  const closed = togglePanelVisibility(DEFAULT_PANEL_VISIBILITY, "left");
  check("fermer la gauche ne touche ni droite ni bas",
    !closed.left && closed.right && closed.bottom);
  check("rouvrir la gauche (bascule inverse)",
    togglePanelVisibility(closed, "left").left);
  check("état explicite (menu Window / WebMCP) respecté",
    !togglePanelVisibility(DEFAULT_PANEL_VISIBILITY, "bottom", false).bottom
    && togglePanelVisibility(closed, "left", true).left);
  check("visibilité illisible/partielle réparée (défauts ouverts)",
    JSON.stringify(normalizePanelVisibility("n'importe quoi")) === JSON.stringify(DEFAULT_PANEL_VISIBILITY)
    && JSON.stringify(normalizePanelVisibility({ left: false, right: "oui" }))
      === JSON.stringify({ left: false, right: true, bottom: true }));
  const panelsA = fakeStorage(); const panelsB = fakeStorage();
  writePanelVisibility({ left: false, right: true, bottom: false }, panelsA);
  check("participant A retrouve ses panneaux fermés après rechargement",
    JSON.stringify(readPanelVisibility(panelsA)) === JSON.stringify({ left: false, right: true, bottom: false }));
  check("participant B garde ses panneaux ouverts (défauts)",
    JSON.stringify(readPanelVisibility(panelsB)) === JSON.stringify(DEFAULT_PANEL_VISIBILITY));
  check("clé panneaux locale unique, sans projet ni code de room",
    [...panelsA.data.keys()].join(",") === PANEL_VISIBILITY_STORAGE_KEY
    && !(panelsA.data.get(PANEL_VISIBILITY_STORAGE_KEY) ?? "").includes("scene")
    && !(panelsA.data.get(PANEL_VISIBILITY_STORAGE_KEY) ?? "").includes("room"));
  // Fermer/rouvrir ne change pas la taille mémorisée : la réouverture
  // retrouve la taille précédente (les deux états sont indépendants).
  const sized = fakeStorage();
  writeEditorLayout({ ...DEFAULT_EDITOR_LAYOUT, hierarchyWidth: 340, bottomHeight: 300 }, sized);
  writePanelVisibility(togglePanelVisibility(DEFAULT_PANEL_VISIBILITY, "left", false), sized);
  writePanelVisibility(togglePanelVisibility(readPanelVisibility(sized), "left", true), sized);
  check("fermer puis rouvrir retrouve la taille précédente",
    readEditorLayout(sized).hierarchyWidth === 340 && readEditorLayout(sized).bottomHeight === 300
    && readPanelVisibility(sized).left);
  // En room : fermer des panneaux n'émet aucune op, projet inchangé.
  const beforePanels = structuredClone(roomProject);
  writePanelVisibility({ left: false, right: false, bottom: false }, panelsA);
  check("fermer les panneaux en room = 0 op P2P, projet de room inchangé",
    diffProject(beforePanels, roomProject).length === 0
    && JSON.stringify(roomProject) === JSON.stringify(beforePanels));
  check("second participant toujours panneaux ouverts après fermeture chez A",
    JSON.stringify(readPanelVisibility(panelsB)) === JSON.stringify(DEFAULT_PANEL_VISIBILITY));
}

// 7. Non-régression « panneaux doublés / onglets superposés »
//    (signalé 2026-12-27 : Hierarchy dédoublée à gauche, Inspector
//    resté peint sous VRChat SDK à droite, Project/Scripts/Room
//    superposés en bas). Cause racine : la section de chaque zone et
//    son bouton toggle partageaient la même clé React key={zone}
//    ("left"/"right"/"bottom") alors qu'ils sont frères dans la
//    grille — réconciliation cassée, anciennes sections jamais
//    démontées (DOM mesuré : 13 zones, Hierarchy ×4 ; le centre, sans
//    toggle, restait unique). Correctif : clés namespacées
//    dock-zone-*/panel-toggle-* (+ séparateurs). Durcissement associé :
//    will-change réservé à l'animation swipe (jamais permanent) et
//    fond opaque des contenus, dans theme.css.
{
  const app = readFileSync(join(import.meta.dir, "src", "App.tsx"), "utf8");
  const css = readFileSync(join(import.meta.dir, "src", "theme.css"), "utf8");
  const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
  check("une seule instance de chaque zone (gauche/centre/droite/bas)",
    (["left", "center", "right", "bottom"] as const)
      .every((zone) => count(app, `renderDockZone("${zone}")`) === 1));
  check("un seul contenu d'onglet rendu par zone : l'actif uniquement",
    count(app, "data-tab-content={active}") === 1
    && count(app, "{renderTabContent(active)}") === 1);
  check("clés React namespacées zone vs toggle (cause racine du doublage)",
    count(app, "key={`dock-zone-${zone}`}") === 1
    && count(app, "key={`panel-toggle-${zone}`}") === 1
    && !/^\s*key=\{zone\}$/m.test(app));
  const baseInner = css.match(/(?:^|\n)\.panel-swipe-inner \{([^}]*)\}/)?.[1] ?? "";
  check("pas de will-change permanent sur .panel-swipe-inner (ghosting)",
    baseInner.length > 0 && !baseInner.includes("will-change"));
  check("fond opaque sur .panel-swipe-inner et .dock-content (effacement)",
    baseInner.includes("background: var(--panel)")
    && /\.dock-content \{[^}]*background: var\(--panel\)/.test(css));
  check("will-change réservé à l'animation swipe (closing/opening)",
    /\.panel-swipe-closing \.panel-swipe-inner, \.panel-swipe-opening \.panel-swipe-inner \{\s*will-change: transform;/.test(css));
}

console.log(failed ? "TEST LAYOUT : ÉCHEC" : "TEST LAYOUT : OK (local, borné, jamais synchronisé)");
process.exit(failed ? 1 : 0);
