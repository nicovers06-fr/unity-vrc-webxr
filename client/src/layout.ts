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
