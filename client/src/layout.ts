// Disposition locale de l'éditeur (tailles des zones façon Unity).
//
// STRICTEMENT LOCALE : ces tailles vivent uniquement dans le navigateur de
// chaque créateur (localStorage de l'origine). Elles ne font partie ni du
// projet solo, ni du projet d'une room, ni des ops P2P, ni du snapshot
// serveur d'une room : redimensionner un panneau chez soi ne change donc
// jamais l'écran des autres participants, et chacun retrouve ses propres
// tailles au rechargement.
export interface EditorLayout {
  /** Largeur de la Hierarchy (px, bureau). */
  hierarchyWidth: number;
  /** Largeur de l'Inspector (px, bureau). */
  inspectorWidth: number;
  /** Hauteur du panneau du bas Project/Console/Scripts… (px, bureau). */
  bottomHeight: number;
  /** Largeur de l'arbre de dossiers dans l'onglet Project (px). */
  projectTreeWidth: number;
  /** Largeur de la liste des scripts dans l'onglet Scripts (px). */
  scriptListWidth: number;
  /** Hauteur du panneau mobile en feuille basse (% de la hauteur d'écran). */
  mobilePanelHeight: number;
}

// Disposition Unity par défaut, inchangée au premier lancement.
export const DEFAULT_EDITOR_LAYOUT: EditorLayout = {
  hierarchyWidth: 228,
  inspectorWidth: 308,
  bottomHeight: 196,
  projectTreeWidth: 150,
  scriptListWidth: 190,
  mobilePanelHeight: 62,
};

// Bornes dures : un panneau ne peut jamais être perdu par un drag.
export const EDITOR_LAYOUT_LIMITS: Record<keyof EditorLayout, { min: number; max: number }> = {
  hierarchyWidth: { min: 160, max: 520 },
  inspectorWidth: { min: 220, max: 560 },
  bottomHeight: { min: 120, max: 640 },
  projectTreeWidth: { min: 110, max: 360 },
  scriptListWidth: { min: 140, max: 440 },
  mobilePanelHeight: { min: 35, max: 88 },
};

export const EDITOR_LAYOUT_STORAGE_KEY = "unity-vrc-editor-layout-v1";

export function clampLayoutValue(key: keyof EditorLayout, value: number, maxOverride?: number): number {
  const limits = EDITOR_LAYOUT_LIMITS[key];
  const max = Math.max(limits.min, Math.min(limits.max, maxOverride ?? limits.max));
  if (!Number.isFinite(value)) return DEFAULT_EDITOR_LAYOUT[key];
  return Math.round(Math.min(max, Math.max(limits.min, value)));
}

export function normalizeEditorLayout(raw: unknown): EditorLayout {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pick = (key: keyof EditorLayout): number => {
    const value = record[key];
    return typeof value === "number" ? clampLayoutValue(key, value) : DEFAULT_EDITOR_LAYOUT[key];
  };
  return {
    hierarchyWidth: pick("hierarchyWidth"),
    inspectorWidth: pick("inspectorWidth"),
    bottomHeight: pick("bottomHeight"),
    projectTreeWidth: pick("projectTreeWidth"),
    scriptListWidth: pick("scriptListWidth"),
    mobilePanelHeight: pick("mobilePanelHeight"),
  };
}

export interface LayoutStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): LayoutStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // localStorage bloqué : disposition de session, défauts sinon.
  }
}

export function readEditorLayout(storage: LayoutStorage | null = browserStorage()): EditorLayout {
  if (!storage) return { ...DEFAULT_EDITOR_LAYOUT };
  try {
    const raw = storage.getItem(EDITOR_LAYOUT_STORAGE_KEY);
    return raw ? normalizeEditorLayout(JSON.parse(raw) as unknown) : { ...DEFAULT_EDITOR_LAYOUT };
  } catch {
    return { ...DEFAULT_EDITOR_LAYOUT };
  }
}

export function writeEditorLayout(
  layout: EditorLayout,
  storage: LayoutStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(EDITOR_LAYOUT_STORAGE_KEY, JSON.stringify(normalizeEditorLayout(layout)));
  } catch {
    // Stockage plein/bloqué : les tailles restent valables pour la session.
  }
}

// ---- Docking des onglets façon Unity (glisser-déposer de zone en zone) ----
// Même règle que les tailles : STRICTEMENT LOCAL à ce navigateur
// (localStorage), jamais dans le projet, les ops P2P ni le snapshot de
// room. Chaque créateur déplace ses onglets sans affecter les autres.
export type DockZoneId = "left" | "center" | "right" | "bottom";
export type DockTabId =
  | "hierarchy" | "scene" | "game" | "inspector" | "ai"
  | "project" | "console" | "vrcsdk" | "room" | "scripts";

export const DOCK_ZONES: DockZoneId[] = ["left", "center", "right", "bottom"];
export const DOCK_TABS: DockTabId[] = [
  "hierarchy", "scene", "game", "inspector", "ai",
  "project", "console", "vrcsdk", "room", "scripts",
];
export const DOCK_ZONE_LABELS: Record<DockZoneId, string> = {
  left: "gauche", center: "centre", right: "droite", bottom: "bas",
};
export const DOCK_TAB_LABELS: Record<DockTabId, string> = {
  hierarchy: "Hierarchy", scene: "Scene", game: "Game", inspector: "Inspector", ai: "IA",
  project: "Project", console: "Console", vrcsdk: "VRChat SDK",
  room: "Room & Vocal", scripts: "Scripts",
};

export interface DockLayout {
  zones: Record<DockZoneId, DockTabId[]>;
  active: Record<DockZoneId, DockTabId | null>;
  /** Vrai uniquement après sélection explicite du panneau IA dans le
   *  menu IA de la topbar (agent activé). Absent/false dans les
   *  anciennes dispositions : leur onglet IA est retiré à la migration. */
  aiPanelSelected: boolean;
}

// Disposition par défaut : Hierarchy à gauche, Scene/Game au centre,
// Inspector seul à droite, Project/Console/VRChat SDK/Room/Scripts en
// bas. AUCUN onglet IA par défaut (ni au premier lancement, ni après
// reset, ni dans une ancienne disposition migrée) : il n'apparaît que
// si l'agent est activé ET que le panneau IA est sélectionné dans le
// menu IA de la topbar — il se place alors en onglet de la zone de
// droite, déplaçable ensuite comme les autres.
export const DEFAULT_DOCK_LAYOUT: DockLayout = {
  zones: {
    left: ["hierarchy"],
    center: ["scene", "game"],
    right: ["inspector"],
    bottom: ["project", "console", "vrcsdk", "room", "scripts"],
  },
  active: { left: "hierarchy", center: "scene", right: "inspector", bottom: "project" },
  aiPanelSelected: false,
};

/** Onglets toujours présents (réparés s'ils manquent) ; "ai" est le
 *  seul optionnel : jamais réinjecté sans sélection explicite. */
export const MANDATORY_DOCK_TABS: DockTabId[] = DOCK_TABS.filter((t) => t !== "ai");

export function hasDockTab(layout: DockLayout, tab: DockTabId): boolean {
  return DOCK_ZONES.some((zone) => layout.zones[zone].includes(tab));
}

export const DOCK_LAYOUT_STORAGE_KEY = "unity-vrc-editor-dock-v1";

const isDockTab = (v: unknown): v is DockTabId =>
  typeof v === "string" && (DOCK_TABS as string[]).includes(v);

export function dockZoneOf(layout: DockLayout, tab: DockTabId): DockZoneId {
  for (const zone of DOCK_ZONES) if (layout.zones[zone].includes(tab)) return zone;
  return "center";
}

/** Répare toute disposition relue : onglets inconnus/doublons retirés,
 *  onglets obligatoires manquants remis dans leur zone Unity par défaut,
 *  onglet actif toujours valide (ou null si la zone est vide). L'onglet
 *  IA n'est conservé que si le panneau a été explicitement sélectionné
 *  (aiPanelSelected) ; sinon — premier lancement, reset, ancienne
 *  disposition migrée — il est retiré de toutes les zones. Si le panneau
 *  est sélectionné mais l'onglet absent (disposition abîmée), il est
 *  replacé à droite. */
export function normalizeDockLayout(raw: unknown): DockLayout {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawZones = record.zones && typeof record.zones === "object"
    ? (record.zones as Record<string, unknown>) : {};
  const rawActive = record.active && typeof record.active === "object"
    ? (record.active as Record<string, unknown>) : {};
  const zones = { left: [], center: [], right: [], bottom: [] } as Record<DockZoneId, DockTabId[]>;
  const seen = new Set<DockTabId>();
  for (const zone of DOCK_ZONES) {
    const list = Array.isArray(rawZones[zone]) ? rawZones[zone] : [];
    for (const tab of list) {
      if (isDockTab(tab) && !seen.has(tab)) { seen.add(tab); zones[zone].push(tab); }
    }
  }
  const aiPanelSelected = record.aiPanelSelected === true;
  if (!aiPanelSelected) {
    // Migration / défaut / reset : aucun onglet IA, où qu'il ait été.
    for (const zone of DOCK_ZONES) zones[zone] = zones[zone].filter((t) => t !== "ai");
    seen.delete("ai");
  }
  for (const tab of MANDATORY_DOCK_TABS) {
    if (!seen.has(tab)) zones[dockZoneOf(DEFAULT_DOCK_LAYOUT, tab)].push(tab);
  }
  if (aiPanelSelected && !seen.has("ai")) zones.right.push("ai");
  const active = {} as Record<DockZoneId, DockTabId | null>;
  for (const zone of DOCK_ZONES) {
    const wanted = rawActive[zone];
    active[zone] = isDockTab(wanted) && zones[zone].includes(wanted)
      ? wanted
      : (zones[zone][0] ?? null);
  }
  return { zones, active, aiPanelSelected };
}

/** Sélection explicite du panneau IA (menu IA, agent activé) : place
 *  l'onglet IA en zone de droite s'il est absent, ou l'amène au premier
 *  plan là où il a été docké s'il est déjà affiché. */
export function showAiDockTab(layout: DockLayout): DockLayout {
  const next = normalizeDockLayout({ ...layout, aiPanelSelected: true });
  next.active[dockZoneOf(next, "ai")] = "ai";
  return next;
}

/** Fermeture du panneau / désactivation de l'agent : retire l'onglet IA
 *  de sa zone (l'Inspector de préférence reprend le premier plan). */
export function removeAiDockTab(layout: DockLayout): DockLayout {
  const before = normalizeDockLayout(layout);
  const zone = hasDockTab(before, "ai") ? dockZoneOf(before, "ai") : null;
  const wasActive = zone !== null && before.active[zone] === "ai";
  const next = normalizeDockLayout({ ...before, aiPanelSelected: false });
  if (zone && wasActive && next.zones[zone].includes("inspector")) {
    next.active[zone] = "inspector";
  }
  return next;
}

/** Déplace un onglet vers une zone (à l'index de dépôt `targetIndex`,
 *  exprimé dans la liste d'origine : déposer avant l'onglet à cet index,
 *  ou en fin si index >= longueur). L'onglet déposé devient actif dans sa
 *  zone ; la zone source active son premier onglet restant (null si vide).
 *  Fonction pure : aucun effet de bord, testable hors navigateur. */
export function moveDockTab(
  layout: DockLayout,
  tab: DockTabId,
  targetZone: DockZoneId,
  targetIndex?: number,
): DockLayout {
  const next = normalizeDockLayout(layout);
  // Onglet IA absent (non sélectionné) : aucun déplacement ne le crée.
  if (!hasDockTab(next, tab)) return next;
  const sourceZone = dockZoneOf(next, tab);
  const sourceIndex = next.zones[sourceZone].indexOf(tab);
  next.zones[sourceZone].splice(sourceIndex, 1);
  let index = targetIndex === undefined ? next.zones[targetZone].length : targetIndex;
  if (sourceZone === targetZone && sourceIndex < index) index -= 1;
  index = Math.max(0, Math.min(next.zones[targetZone].length, Math.round(index)));
  next.zones[targetZone].splice(index, 0, tab);
  next.active[targetZone] = tab;
  if (sourceZone !== targetZone && !next.zones[sourceZone].includes(next.active[sourceZone] as DockTabId)) {
    next.active[sourceZone] = next.zones[sourceZone][0] ?? null;
  }
  return next;
}

export function activateDockTab(layout: DockLayout, tab: DockTabId): DockLayout {
  const next = normalizeDockLayout(layout);
  // Onglet IA absent (non sélectionné) : l'activer ne le crée pas.
  if (!hasDockTab(next, tab)) return next;
  next.active[dockZoneOf(next, tab)] = tab;
  return next;
}

export function readDockLayout(storage: LayoutStorage | null = browserStorage()): DockLayout {
  if (!storage) return normalizeDockLayout(DEFAULT_DOCK_LAYOUT);
  try {
    const raw = storage.getItem(DOCK_LAYOUT_STORAGE_KEY);
    return raw ? normalizeDockLayout(JSON.parse(raw) as unknown) : normalizeDockLayout(DEFAULT_DOCK_LAYOUT);
  } catch {
    return normalizeDockLayout(DEFAULT_DOCK_LAYOUT);
  }
}

export function writeDockLayout(
  layout: DockLayout,
  storage: LayoutStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(DOCK_LAYOUT_STORAGE_KEY, JSON.stringify(normalizeDockLayout(layout)));
  } catch {
    // Stockage plein/bloqué : la disposition reste valable pour la session.
  }
}

// ---- Panneaux gauche/droite/bas ouverts ou fermés (boutons swipe) ----
// Desktop/tablette uniquement (le téléphone spectateur n'a aucun
// panneau, ADR-0020) : chaque zone latérale/basse se ferme et se rouvre
// par un petit bouton détaché du panneau, avec animation de glissement.
// Même règle que tailles et docking : STRICTEMENT LOCAL à ce navigateur
// (localStorage), jamais dans le projet, les ops P2P ni le snapshot de
// room. Fermer un panneau ne change ni sa taille mémorisée (réouverture
// à la taille précédente) ni son docking.
export type PanelZoneId = "left" | "right" | "bottom";
export const PANEL_ZONES: PanelZoneId[] = ["left", "right", "bottom"];

export interface PanelVisibility {
  left: boolean;
  right: boolean;
  bottom: boolean;
}

export const DEFAULT_PANEL_VISIBILITY: PanelVisibility = { left: true, right: true, bottom: true };
export const PANEL_VISIBILITY_STORAGE_KEY = "unity-vrc-editor-panels-v1";

export function normalizePanelVisibility(raw: unknown): PanelVisibility {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pick = (zone: PanelZoneId): boolean =>
    typeof record[zone] === "boolean" ? record[zone] : DEFAULT_PANEL_VISIBILITY[zone];
  return { left: pick("left"), right: pick("right"), bottom: pick("bottom") };
}

export function togglePanelVisibility(
  visibility: PanelVisibility,
  zone: PanelZoneId,
  visible?: boolean,
): PanelVisibility {
  const current = normalizePanelVisibility(visibility);
  return { ...current, [zone]: visible ?? !current[zone] };
}

export function readPanelVisibility(
  storage: LayoutStorage | null = browserStorage(),
): PanelVisibility {
  if (!storage) return { ...DEFAULT_PANEL_VISIBILITY };
  try {
    const raw = storage.getItem(PANEL_VISIBILITY_STORAGE_KEY);
    return raw ? normalizePanelVisibility(JSON.parse(raw) as unknown) : { ...DEFAULT_PANEL_VISIBILITY };
  } catch {
    return { ...DEFAULT_PANEL_VISIBILITY };
  }
}

export function writePanelVisibility(
  visibility: PanelVisibility,
  storage: LayoutStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(PANEL_VISIBILITY_STORAGE_KEY, JSON.stringify(normalizePanelVisibility(visibility)));
  } catch {
    // Stockage plein/bloqué : l'état reste valable pour la session.
  }
}
