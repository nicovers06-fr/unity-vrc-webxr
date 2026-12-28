// Aller-retour des scripts ET des shaders custom du projet entre
// l'éditeur de map et le clone de VS Code
// (vscode/index.html, servi par le standalone sur /vscode, même origine).
//
// Transport, sans jamais mettre les scripts (ni le code de room) dans
// l'URL : une session par ouverture, stockée dans le localStorage de la
// même origine sous VSCODE_SESSIONS_KEY, référencée dans l'URL du clone
// par un identifiant de session opaque (?session=<id>). Le clone importe
// les scripts comme fichiers Assets/Scripts/*.ts|*.cs dans son
// IndexedDB, puis réécrit la session à chaque modification (scan de son
// arborescence) et prévient l'éditeur via BroadcastChannel ; l'éditeur
// réconcilie alors les scripts du projet courant (modifiés, créés,
// renommés, supprimés dans le clone). Une session « dirty » non appliquée
// (éditeur fermé ou autre contexte) est conservée et appliquée au retour
// dans le bon contexte : aucune modification du clone n'est perdue en
// silence. Dernier écrivain gagne si le même script est édité des deux
// côtés en même temps.
//
// Dans l'espace Muse hébergé, /vscode même origine n'existe pas : le
// bouton affiche un message clair au lieu d'ouvrir un lien mort (voir
// openVsCode dans App.tsx). Le protocole ci-dessous est dupliqué, en
// JavaScript vanilla, dans vscode/index.html (section « Intégration
// éditeur de map VRChat ») : toute évolution se répercute des deux côtés.

import { cleanScriptName, type ScriptAsset, type ScriptLanguage } from "./udon";
import {
  customShaderAssetFileName, customShaderLeaf, customShaderNameForFile,
  type CustomShaderAsset,
} from "./shaders";

export const VSCODE_SESSIONS_KEY = "unity-vrc-webxr:vscode-sessions";
export const VSCODE_CHANNEL = "unity-vrc-webxr-vscode";
export const VSCODE_SCRIPTS_DIR = "Assets/Scripts";
export const VSCODE_SHADERS_DIR = "Assets/Shaders";

export interface VsCodeScriptFile {
  id: string;
  name: string;
  language: ScriptLanguage;
  path: string; // Assets/Scripts/<Nom>.ts|cs
  source: string;
}

export interface VsCodeShaderFile {
  id: string;
  /** Nom ShaderLab complet ("Custom/MonShader"), déduit du code. */
  name: string;
  path: string; // Assets/Shaders/<Feuille>.shader
  code: string;
}

export interface VsCodeSession {
  version: 1;
  sessionId: string;
  // Contexte d'origine : "solo:<nom du projet>" ou "room:<code>".
  // Le code de room ne vit que dans le localStorage de la même origine,
  // jamais dans l'URL du clone (seul sessionId y figure).
  contextKey: string;
  contextLabel: string;
  projectName: string;
  scripts: VsCodeScriptFile[];
  // Shaders custom du projet (Assets/Shaders/*.shader). Optionnel dans
  // les anciennes sessions relues : défaut [].
  shaders?: VsCodeShaderFile[];
  updatedBy: "editor" | "vscode";
  // true = modifications du clone pas encore appliquées dans l'éditeur.
  dirty: boolean;
  updatedAt: number;
}

export function vscodeContextKey(roomCode: string | null, projectName: string): string {
  return roomCode ? `room:${roomCode}` : `solo:${projectName}`;
}

export function vscodeScriptPath(script: Pick<ScriptAsset, "name" | "language">): string {
  return `${VSCODE_SCRIPTS_DIR}/${script.name}.${script.language === "typescript" ? "ts" : "cs"}`;
}

export function scriptToVsCodeFile(script: ScriptAsset): VsCodeScriptFile {
  return {
    id: script.id,
    name: script.name,
    language: script.language,
    path: vscodeScriptPath(script),
    source: script.source,
  };
}

export function vscodeShaderPath(name: string): string {
  return `${VSCODE_SHADERS_DIR}/${customShaderLeaf(name)}.shader`;
}

export function shaderToVsCodeFile(asset: CustomShaderAsset): VsCodeShaderFile {
  return {
    id: asset.id,
    name: asset.name,
    path: vscodeShaderPath(asset.name),
    code: asset.code,
  };
}

const SCRIPT_PATH_RE = /^Assets\/Scripts\/([^/]+)\.(ts|cs)$/i;
const SHADER_PATH_RE = /^Assets\/Shaders\/([^/]+)\.shader$/i;

/** Valide/normalise un fichier shader venu du localStorage (donnée relue).
 *  Le nom ShaderLab fait foi depuis le code (Shader "…") ; à défaut, il
 *  est déduit du nom de fichier (Custom/<Feuille>). */
export function sanitizeVsCodeShaderFile(raw: unknown): VsCodeShaderFile | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const path = typeof record.path === "string" ? record.path : "";
  const match = SHADER_PATH_RE.exec(path);
  if (!match?.[1]) return null;
  const code = typeof record.code === "string" ? record.code.slice(0, 60_000) : "";
  const declared = /Shader\s+"([^"]+)"/.exec(code)?.[1]?.trim();
  const name = (declared || (typeof record.name === "string" && record.name.trim()
    ? record.name.trim() : customShaderNameForFile(match[1]))).slice(0, 80);
  const id = typeof record.id === "string" && record.id.trim()
    ? record.id.slice(0, 128)
    : `vscode:${vscodeShaderPath(name)}`;
  return { id, name, path: vscodeShaderPath(name), code };
}

/** Valide/normalise un fichier script venu du localStorage (donnée relue). */
export function sanitizeVsCodeScriptFile(raw: unknown): VsCodeScriptFile | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const path = typeof record.path === "string" ? record.path : "";
  const match = SCRIPT_PATH_RE.exec(path);
  if (!match?.[1] || !match[2]) return null;
  const name = cleanScriptName(match[1]);
  if (!name) return null;
  const language: ScriptLanguage = match[2].toLowerCase() === "ts" ? "typescript" : "udonsharp";
  const source = typeof record.source === "string" ? record.source.slice(0, 600_000) : "";
  const id = typeof record.id === "string" && record.id.trim()
    ? record.id.slice(0, 128)
    : `vscode:${path}`;
  return { id, name, language, path: vscodeScriptPath({ name, language }), source };
}

export function sanitizeVsCodeSession(raw: unknown): VsCodeSession | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.sessionId !== "string" || !record.sessionId) return null;
  if (typeof record.contextKey !== "string" || !record.contextKey) return null;
  const scriptsRaw = Array.isArray(record.scripts) ? record.scripts : [];
  const scripts: VsCodeScriptFile[] = [];
  const seenPaths = new Set<string>();
  for (const item of scriptsRaw) {
    const file = sanitizeVsCodeScriptFile(item);
    if (!file || seenPaths.has(file.path)) continue;
    seenPaths.add(file.path);
    scripts.push(file);
  }
  const shadersRaw = Array.isArray(record.shaders) ? record.shaders : [];
  const shaders: VsCodeShaderFile[] = [];
  const seenShaderPaths = new Set<string>();
  for (const item of shadersRaw) {
    const file = sanitizeVsCodeShaderFile(item);
    if (!file || seenShaderPaths.has(file.path)) continue;
    seenShaderPaths.add(file.path);
    shaders.push(file);
  }
  return {
    version: 1,
    sessionId: record.sessionId.slice(0, 128),
    contextKey: record.contextKey.slice(0, 256),
    contextLabel: typeof record.contextLabel === "string" ? record.contextLabel.slice(0, 256) : "",
    projectName: typeof record.projectName === "string" ? record.projectName.slice(0, 256) : "",
    scripts,
    shaders,
    updatedBy: record.updatedBy === "vscode" ? "vscode" : "editor",
    dirty: record.dirty === true,
    updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : 0,
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readVsCodeSessions(storage: StorageLike | null = defaultStorage()): VsCodeSession[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VSCODE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeVsCodeSession)
      .filter((session): session is VsCodeSession => session !== null);
  } catch {
    return [];
  }
}

/**
 * Écrit (ou remplace) une session, en élaguant les anciennes : on garde
 * toutes les sessions dirty (modifications du clone non appliquées,
 * jamais jetées) et les 6 plus récentes au total.
 */
export function writeVsCodeSession(
  session: VsCodeSession,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  const others = readVsCodeSessions(storage).filter((s) => s.sessionId !== session.sessionId);
  const kept = [session, ...others]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((s, index) => s.dirty || index < 6);
  try {
    storage.setItem(VSCODE_SESSIONS_KEY, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
}

export interface VsCodeReconcileResult {
  scripts: ScriptAsset[];
  changed: string[];
  added: string[];
  removed: string[];
}

/**
 * Réconcilie les scripts du projet avec l'état venu du clone : mise à
 * jour par id (source, nom, langage), ajout des fichiers créés dans le
 * clone, retrait des fichiers supprimés. Un renommage de fichier dans le
 * clone renomme aussi la classe dans la source, comme le renommage dans
 * l'onglet Scripts. Fonction pure, testée par client/test-vscode-sync.ts.
 */
export function reconcileVsCodeScripts(
  current: ScriptAsset[],
  incoming: VsCodeScriptFile[],
): VsCodeReconcileResult {
  const incomingById = new Map(incoming.map((file) => [file.id, file]));
  const changed: string[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  const scripts: ScriptAsset[] = [];

  for (const script of current) {
    const file = incomingById.get(script.id);
    if (!file) {
      removed.push(script.name);
      continue;
    }
    incomingById.delete(script.id);
    let source = file.source;
    if (file.name !== script.name) {
      source = source
        .replace(new RegExp(`(export\\s+class\\s+)${script.name}\\b`), `$1${file.name}`)
        .replace(new RegExp(`(class\\s+)${script.name}\\b`), `$1${file.name}`);
    }
    if (source !== script.source || file.name !== script.name || file.language !== script.language) {
      changed.push(file.name);
      scripts.push({ id: script.id, name: file.name, language: file.language, source });
    } else {
      scripts.push(script);
    }
  }
  for (const file of incomingById.values()) {
    // Nom déjà pris par un autre script (ex. Foo.ts et Foo.cs créés dans
    // le clone) : suffixe numérique, comme la création dans l'éditeur.
    let name = file.name;
    let n = 1;
    while (scripts.some((sc) => sc.name === name)) {
      n += 1;
      name = `${file.name}${n}`;
    }
    added.push(name);
    scripts.push({ id: file.id, name, language: file.language, source: file.source });
  }
  return { scripts, changed, added, removed };
}

export interface VsCodeShaderReconcileResult {
  shaders: CustomShaderAsset[];
  changed: string[];
  added: string[];
  removed: string[];
  /** Renommages (même id, nom ShaderLab différent) : les objets dont le
   *  matériau référence l'ancien nom doivent suivre. */
  renamed: { from: string; to: string; code: string }[];
}

/**
 * Réconcilie les shaders custom du projet avec l'état venu du clone :
 * mise à jour par id (code, nom ShaderLab), ajout des .shader créés,
 * retrait des supprimés. Fonction pure, testée par
 * client/test-vscode-sync.ts. Le nom de fichier suit le nom ShaderLab
 * (customShaderAssetFileName), comme à l'export.
 */
export function reconcileVsCodeShaders(
  current: CustomShaderAsset[],
  incoming: VsCodeShaderFile[],
): VsCodeShaderReconcileResult {
  const incomingById = new Map(incoming.map((file) => [file.id, file]));
  const changed: string[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  const renamed: { from: string; to: string; code: string }[] = [];
  const shaders: CustomShaderAsset[] = [];

  for (const asset of current) {
    const file = incomingById.get(asset.id);
    if (!file) {
      removed.push(asset.name);
      continue;
    }
    incomingById.delete(asset.id);
    if (file.name !== asset.name) {
      renamed.push({ from: asset.name, to: file.name, code: file.code });
      changed.push(file.name);
      shaders.push({ id: asset.id, name: file.name, code: file.code });
    } else if (file.code !== asset.code) {
      changed.push(file.name);
      shaders.push({ id: asset.id, name: file.name, code: file.code });
    } else {
      shaders.push(asset);
    }
  }
  for (const file of incomingById.values()) {
    // Nom ShaderLab déjà pris (ex. deux fichiers déclarant le même
    // Shader "…") : suffixe numérique sur la feuille, code aligné.
    let name = file.name;
    let code = file.code;
    let n = 1;
    while (shaders.some((a) => a.name === name)) {
      n += 1;
      name = `${file.name}${n}`;
      code = code.replace(/Shader\s+"[^"]+"/, `Shader "${name}"`);
    }
    added.push(name);
    shaders.push({ id: file.id, name, code });
  }
  return { shaders, changed, added, removed, renamed };
}

/** Nom de fichier exporté d'un asset (ré-export pour les appelants). */
export { customShaderAssetFileName };
