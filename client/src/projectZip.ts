// Ouverture d'un projet VRChat/Unity depuis un zip (File > Open Project…) :
// décompression 100 % côté client, sans dépendance (lecture du répertoire
// central ZIP, méthodes stored + deflate via DecompressionStream).
//
// Deux chemins d'import :
// 1. Zip de NOTRE export (Builder pour VRChat) : <Nom>.scene.json +
//    VRChatEditorProject.json donnent un round-trip EXACT (scène, scripts
//    attachés, Blueprint ID, prefabs du projet).
// 2. Zip de projet Unity/VRChat générique : Assets/Scenes/*.unity (YAML
//    Force Text ; choix si plusieurs scènes), Assets/**/*.cs Udon# et
//    *.ts, matériaux .mat, prefabs .prefab, ProjectSettings (nom du
//    projet, Blueprint ID si présent dans la scène/le descriptor) relus
//    au mieux. Les assets binaires (textures, meshes, audio…) ne sont pas
//    importés : ils sont comptés et signalés, jamais silencieusement
//    perdus.
//
// Garde-fous : taille du zip, nombre d'entrées, taille décompressée
// totale et par fichier texte extrait, chemins traversants (zip slip)
// refusés, CRC vérifié sur chaque fichier extrait, seuls les fichiers
// reconnus sont décompressés (pas de zip bomb par les assets ignorés).
// Un zip invalide ou sans scène lève ProjectZipError (message français +
// détail brut) AVANT toute modification du projet courant.
import {
  applyFloorSkinIfLegacyDefault, cleanProjectName, newId, normalizeVrc,
  parseSceneJson, parseUnityYaml,
  type GameObjectData, type ProjectPrefab, type SceneData,
} from "./model";
import type { ScriptAsset } from "./udon";
import { DEFAULT_GROUND_TEXTURE_FILE, DEFAULT_GROUND_TEXTURE_ID } from "./groundTexture";
import {
  BUILTIN_SHADER_GUID, shaderByBuiltinFileId, shaderByName,
  type CustomShaderAsset, type MaterialSettings,
} from "./shaders";

export const MAX_PROJECT_ZIP_BYTES = 100 * 1024 * 1024;
export const MAX_PROJECT_ZIP_ENTRIES = 5000;
export const MAX_PROJECT_ZIP_UNCOMPRESSED = 250 * 1024 * 1024;
const MAX_TEXT_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SCRIPTS = 500;

export class ProjectZipError extends Error {
  detail: string;
  constructor(message: string, detail = "") {
    super(message);
    this.detail = detail;
  }
}

export interface ProjectZipSceneChoice {
  path: string;
  name: string;
}

export interface ImportedProject {
  scene: SceneData;
  blueprintId: string;
  prefabs: ProjectPrefab[];
  /** Nom du projet (ProjectSettings/productName ou scène). */
  projectName: string;
  /** Fichier scène choisi dans le zip. */
  scenePath: string;
  /** Toutes les scènes du zip (choix possible si plusieurs). */
  scenes: ProjectZipSceneChoice[];
  /** true si le round-trip exact de notre export a été utilisé. */
  exactRoundTrip: boolean;
  attachedScriptCount: number;
  warnings: string[];
  summary: string;
}

interface ZipEntry {
  path: string;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  encrypted: boolean;
}

// Même table CRC32 que l'export (model.ts zipFiles).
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

const fail = (message: string, detail = ""): never => {
  throw new ProjectZipError(message, detail);
};

function readCentralDirectory(bytes: Uint8Array): ZipEntry[] {
  if (bytes.length > MAX_PROJECT_ZIP_BYTES) {
    fail(
      `Zip trop gros : ${Math.round(bytes.length / 1024 / 1024)} Mio (limite ${MAX_PROJECT_ZIP_BYTES / 1024 / 1024} Mio pour l'ouverture dans l'éditeur). Allège le projet (textures, Library/) puis réessaie.`,
      `taille=${bytes.length} octets`,
    );
  }
  if (bytes.length < 22) {
    fail("Ce fichier n'est pas un zip : il est trop petit pour contenir un projet.", `taille=${bytes.length} octets`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End Of Central Directory : cherché depuis la fin (commentaire possible).
  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) {
    fail(
      "Ce fichier n'est pas un zip valide (fin de répertoire introuvable) : vérifie que c'est bien l'archive .zip du projet, pas un fichier renommé.",
      `premiers octets=${[...bytes.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(" ")}`,
    );
  }
  const disk = view.getUint16(eocd + 4, true);
  const cdDisk = view.getUint16(eocd + 6, true);
  const count = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || cdDisk !== 0) {
    fail("Zip multi-disques non pris en charge : réexporte le projet en un seul fichier .zip.");
  }
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    fail("Zip64 (très gros projet) non pris en charge par l'ouverture dans l'éditeur : allège le projet (retire Library/ et les gros assets) puis réessaie.");
  }
  if (count > MAX_PROJECT_ZIP_ENTRIES) {
    fail(
      `Zip trop fourni : ${count} fichiers (limite ${MAX_PROJECT_ZIP_ENTRIES}). Retire Library/, Temp/ et les dossiers de build du zip, puis réessaie.`,
      `entrées=${count}`,
    );
  }
  if (cdOffset + cdSize > bytes.length) {
    fail("Zip tronqué ou corrompu : le répertoire central dépasse la fin du fichier.", `cdOffset=${cdOffset} cdSize=${cdSize} taille=${bytes.length}`);
  }
  const decoder = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  let pos = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      fail("Zip corrompu : entrée du répertoire central illisible.", `entrée=${i} position=${pos}`);
    }
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      fail("Zip64 (très gros projet) non pris en charge par l'ouverture dans l'éditeur : allège le projet puis réessaie.");
    }
    const rawName = bytes.slice(pos + 46, pos + 46 + nameLen);
    const path = decoder.decode(rawName).replace(/\\/g, "/");
    pos += 46 + nameLen + extraLen + commentLen;
    if (!path || path.endsWith("/")) continue; // dossier
    // Zip slip : aucun chemin absolu ni traversant n'est accepté, même
    // si on n'écrit rien sur disque (les chemins servent de clés).
    if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)
      || path.split("/").some((seg) => seg === "..")) {
      fail(`Zip refusé : chemin dangereux « ${path} » (traversée de dossier). Réexporte le projet proprement.`, `entrée=${path}`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_PROJECT_ZIP_UNCOMPRESSED) {
      fail(
        `Projet trop gros une fois décompressé (plus de ${MAX_PROJECT_ZIP_UNCOMPRESSED / 1024 / 1024} Mio) : retire Library/ et les gros assets du zip, puis réessaie.`,
        `décompressé>=${totalUncompressed} octets`,
      );
    }
    entries.push({
      path, method, crc, compressedSize, uncompressedSize, localOffset,
      encrypted: (flags & 0x1) !== 0,
    });
  }
  return entries;
}

async function extractEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted) {
    fail(`Fichier chiffré dans le zip : « ${entry.path} ». Réexporte le projet sans mot de passe.`);
  }
  if (entry.uncompressedSize > MAX_TEXT_FILE_BYTES) {
    fail(
      `Fichier trop gros dans le zip : « ${entry.path} » (${Math.round(entry.uncompressedSize / 1024 / 1024)} Mio, limite ${MAX_TEXT_FILE_BYTES / 1024 / 1024} Mio par fichier texte).`,
      `entrée=${entry.path} taille=${entry.uncompressedSize}`,
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pos = entry.localOffset;
  if (pos + 30 > bytes.length || view.getUint32(pos, true) !== 0x04034b50) {
    fail("Zip corrompu : en-tête local illisible.", `entrée=${entry.path} position=${pos}`);
  }
  const nameLen = view.getUint16(pos + 26, true);
  const extraLen = view.getUint16(pos + 28, true);
  const dataStart = pos + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) {
    fail("Zip tronqué : données manquantes.", `entrée=${entry.path} fin=${dataEnd} taille=${bytes.length}`);
  }
  const compressed = bytes.slice(dataStart, dataEnd);
  let data: Uint8Array = new Uint8Array(0);
  if (entry.method === 0) {
    data = compressed;
  } else if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      fail("Ce navigateur ne sait pas décompresser les zip (DecompressionStream absent) : essaie avec Chrome/Edge récent.");
    }
    try {
      const stream = new Blob([compressed as BlobPart]).stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.length;
          if (total > MAX_TEXT_FILE_BYTES) {
            await reader.cancel().catch(() => undefined);
            fail(`Fichier trop gros une fois décompressé : « ${entry.path} ».`, `entrée=${entry.path}`);
          }
          chunks.push(value);
        }
      }
      data = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
    } catch (err) {
      if (err instanceof ProjectZipError) throw err;
      fail(
        `Décompression impossible pour « ${entry.path} » : le zip est peut-être corrompu.`,
        err instanceof Error ? err.message : String(err),
      );
    }
  } else {
    fail(
      `Méthode de compression zip non prise en charge (${entry.method}) pour « ${entry.path} » : réexporte en zip standard (stored/deflate).`,
      `entrée=${entry.path} méthode=${entry.method}`,
    );
  }
  if (data.length !== entry.uncompressedSize) {
    fail("Zip corrompu : taille décompressée incohérente.", `entrée=${entry.path} attendu=${entry.uncompressedSize} obtenu=${data.length}`);
  }
  if (crc32(data) !== entry.crc) {
    fail("Zip corrompu : somme de contrôle (CRC) incohérente.", `entrée=${entry.path}`);
  }
  return data;
}

const baseName = (path: string) => path.split("/").pop() ?? path;
const stripExt = (name: string) => name.replace(/\.[^.]+$/, "");
const isUnder = (path: string, root: string) => root === "" || path.startsWith(`${root}/`);
const relTo = (path: string, root: string) => (root === "" ? path : path.slice(root.length + 1));

/** Scènes candidates d'un zip de projet, triées (Assets/Scenes d'abord). */
export function listProjectZipScenes(bytes: Uint8Array): ProjectZipSceneChoice[] {
  const entries = readCentralDirectory(bytes);
  return sceneChoices(entries);
}

function sceneChoices(entries: ZipEntry[]): ProjectZipSceneChoice[] {
  const scenes = entries
    .filter((e) => /\.unity$/i.test(e.path))
    .filter((e) => !/(^|\/)(Library|Temp|obj|Packages)\//i.test(e.path))
    .map((e) => ({
      path: e.path,
      name: stripExt(baseName(e.path)),
      rank: /(^|\/)Assets\/Scenes\//i.test(e.path) ? 0
        : /(^|\/)Assets\//i.test(e.path) ? 1 : 2,
    }))
    .sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path));
  return scenes.map(({ path, name }) => ({ path, name }));
}

type ParsedMaterial = {
  color: string; roughness: number; metalness: number;
  material: Partial<MaterialSettings>;
};

// Relit un .mat Unity : couleur/opacité, glossiness/metallic, émission,
// cutoff, tiling, et le SHADER — par le commentaire « Shader visé » de
// notre export, par le fileID built-in connu (Standard/Unlit…), ou par
// le GUID d'un .shader du zip (custom, code relu tel quel). Un shader
// inconnu (GUID d'un package, ex. VRChat/Mobile sans commentaire) reste
// Standard dans l'éditeur et est signalé par l'appelant via shaderName.
function parseMaterial(
  text: string,
  customShadersByGuid: Map<string, { name: string; code: string }> = new Map(),
): ParsedMaterial | null {
  const color = /- _Color: \{r: ([-\d.eE]+), g: ([-\d.eE]+), b: ([-\d.eE]+)(?:, a: ([-\d.eE]+))?/.exec(text)
    ?? /_BaseColor: \{r: ([-\d.eE]+), g: ([-\d.eE]+), b: ([-\d.eE]+)(?:, a: ([-\d.eE]+))?/.exec(text);
  if (!color) return null;
  const chan = (v: string | undefined) => Math.max(0, Math.min(255, Math.round(Number(v ?? 1) * 255)))
    .toString(16).padStart(2, "0");
  const gloss = /- _Glossiness: ([-\d.eE]+)/.exec(text)?.[1]
    ?? /- _Smoothness: ([-\d.eE]+)/.exec(text)?.[1];
  const metallic = /- _Metallic: ([-\d.eE]+)/.exec(text)?.[1];
  const material: Partial<MaterialSettings> = {};
  if (color[4] !== undefined) material.opacity = Math.max(0, Math.min(1, Number(color[4])));
  const emission = /- _EmissionColor: \{r: ([-\d.eE]+), g: ([-\d.eE]+), b: ([-\d.eE]+)/.exec(text);
  if (emission) {
    const rgb = [Number(emission[1]), Number(emission[2]), Number(emission[3])];
    const intensity = Math.max(...rgb, 0);
    if (intensity > 0) {
      material.emissionIntensity = Math.min(8, intensity);
      material.emissionColor = `#${rgb.map((v) => chan(String(v / intensity))).join("")}`;
    }
  }
  const cutoff = /- _Cutoff: ([-\d.eE]+)/.exec(text)?.[1];
  if (cutoff !== undefined) material.cutoff = Math.max(0, Math.min(1, Number(cutoff)));
  // Texture procédurale du sol par défaut : reconnue au commentaire de
  // notre export (le PNG lui-même n'est pas importé, il est régénéré).
  if (text.includes(`# Texture : Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}`)) {
    material.textureId = DEFAULT_GROUND_TEXTURE_ID;
  }
  const tiling = /- _MainTex:\s*\n\s*m_Texture: \{[^}]*\}\s*\n\s*m_Scale: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/.exec(text);
  if (tiling) {
    material.tilingX = Number(tiling[1]);
    material.tilingY = Number(tiling[2]);
  }
  // Shader : commentaire de notre export d'abord (nom exact du catalogue
  // ou nom custom), puis référence m_Shader.
  const aimed = /# Shader (?:visé|custom) : (.+?)(?: \(|\s*$)/m.exec(text)?.[1]?.trim();
  const aimedSpec = aimed ? shaderByName(aimed) : undefined;
  const ref = /m_Shader: \{fileID: (\d+), guid: ([0-9a-fA-F]{32})/.exec(text);
  const custom = ref ? customShadersByGuid.get((ref[2] ?? "").toLowerCase()) : undefined;
  if (custom) {
    material.shaderId = "custom";
    material.customShaderName = custom.name;
    material.customShaderCode = custom.code;
  } else if (aimedSpec) {
    material.shaderId = aimedSpec.id;
  } else if (aimed) {
    // Nom custom sans .shader dans le zip : gardé comme custom à recréer.
    material.shaderId = "custom";
    material.customShaderName = aimed;
  } else if (ref && (ref[2] ?? "").toLowerCase() === BUILTIN_SHADER_GUID) {
    const spec = shaderByBuiltinFileId(Number(ref[1]));
    if (spec) material.shaderId = spec.id;
  }
  return {
    color: `#${chan(color[1])}${chan(color[2])}${chan(color[3])}`,
    roughness: gloss !== undefined ? Math.max(0, Math.min(1, 1 - Number(gloss))) : 0.5,
    metalness: metallic !== undefined ? Math.max(0, Math.min(1, Number(metallic))) : 0,
    material,
  };
}

const BLUEPRINT_RE = /wrld_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;

/**
 * Décompresse et importe un projet VRChat/Unity depuis les octets d'un
 * zip. Ne modifie rien : renvoie le projet prêt à appliquer (la
 * confirmation d'écrasement et l'application dans le contexte solo/room
 * sont du ressort de l'appelant). `scenePath` choisit la scène quand le
 * zip en contient plusieurs (sinon la première, signalée dans warnings).
 */
export async function importProjectZip(
  bytes: Uint8Array,
  opts: { scenePath?: string; fileName?: string } = {},
): Promise<ImportedProject> {
  const entries = readCentralDirectory(bytes);
  const byPath = new Map<string, ZipEntry>();
  const warnings: string[] = [];
  for (const entry of entries) {
    if (byPath.has(entry.path)) warnings.push(`Fichier en double dans le zip (dernier gardé) : ${entry.path}`);
    byPath.set(entry.path, entry);
  }
  const scenes = sceneChoices(entries);
  if (scenes.length === 0) {
    fail(
      "Aucune scène Unity (.unity) dans ce zip : ce n'est pas un projet VRChat/Unity complet, ou la scène est hors de Assets/. Le projet courant n'a pas été touché.",
      `fichiers=${entries.length} exemples=${entries.slice(0, 8).map((e) => e.path).join(", ")}`,
    );
  }
  const chosen = (opts.scenePath
    ? scenes.find((sc) => sc.path === opts.scenePath)
    : scenes[0]) ?? fail(
      `Scène « ${opts.scenePath} » introuvable dans le zip. Scènes présentes : ${scenes.map((sc) => sc.path).join(", ")}.`,
    );
  if (!opts.scenePath && scenes.length > 1) {
    warnings.push(
      `Plusieurs scènes dans le zip (${scenes.map((sc) => sc.name).join(", ")}) : « ${chosen.name} » ouverte par défaut. Rouvre le zip en choisissant l'autre scène si besoin.`,
    );
  }
  // Racine du projet : préfixe avant Assets/ de la scène choisie (zip avec
  // dossier parent « MonProjet/Assets/… » ou Assets/ à la racine).
  const assetsIdx = chosen.path.toLowerCase().indexOf("assets/");
  const root = assetsIdx > 0 ? chosen.path.slice(0, assetsIdx - 1) : "";
  const inProject = (e: ZipEntry) => isUnder(e.path, root)
    && !/(^|\/)(Library|Temp|obj)\//i.test(relTo(e.path, root));

  const textDecoder = new TextDecoder("utf-8");
  const readText = async (entry: ZipEntry): Promise<string> =>
    textDecoder.decode(await extractEntry(bytes, entry));

  // --- Métadonnées de notre export (round-trip exact) ---
  let exactScene: SceneData | null = null;
  let metaBlueprint = "";
  let metaPrefabs: ProjectPrefab[] | null = null;
  const metaEntry = entries.find((e) => baseName(e.path) === "VRChatEditorProject.json" && inProject(e));
  if (metaEntry) {
    try {
      const meta = JSON.parse(await readText(metaEntry)) as {
        format?: unknown; sceneName?: unknown; blueprintId?: unknown; prefabs?: unknown;
      };
      if (meta.format === "unity-vrc-webxr-project") {
        if (typeof meta.blueprintId === "string") metaBlueprint = meta.blueprintId;
        if (Array.isArray(meta.prefabs)) {
          metaPrefabs = (meta.prefabs as ProjectPrefab[])
            .filter((pf) => pf && typeof pf.name === "string" && Boolean(pf.data))
            .map((pf) => ({
              name: pf.name,
              // Prefab Floor à l'ancien preset exact : skin (ADR-0032).
              data: applyFloorSkinIfLegacyDefault(
                { ...pf.data, vrc: normalizeVrc(pf.data.vrc) } as GameObjectData,
              ),
            }));
        }
        const sceneJsonEntry = entries.find(
          (e) => e.path === `${root ? `${root}/` : ""}${String(meta.sceneName ?? "")}.scene.json`,
        ) ?? entries.find((e) => /\.scene\.json$/i.test(e.path) && inProject(e));
        if (sceneJsonEntry && stripExt(baseName(sceneJsonEntry.path)).replace(/\.scene$/, "") === chosen.name) {
          exactScene = parseSceneJson(await readText(sceneJsonEntry));
        }
      }
    } catch (err) {
      if (err instanceof ProjectZipError) throw err;
      warnings.push("Métadonnées VRChatEditorProject.json illisibles : import générique Unity utilisé à la place.");
    }
  }

  // --- Scripts du projet (.cs Udon#, .ts TypeScript) + GUID des .meta ---
  const scriptEntries = entries.filter((e) => inProject(e)
    && /(^|\/)Assets\//i.test(relTo(e.path, root))
    && /\.(cs|ts)$/i.test(e.path)
    && !/\.d\.ts$/i.test(e.path));
  if (scriptEntries.length > MAX_SCRIPTS) {
    warnings.push(`${scriptEntries.length} scripts dans le zip : seuls les ${MAX_SCRIPTS} premiers sont importés.`);
  }
  const scripts: ScriptAsset[] = [];
  const scriptIdByGuid = new Map<string, string>();
  const scriptIdByFileName = new Map<string, string>();
  const seenScriptNames = new Map<string, ScriptAsset>();
  // .ts d'abord : à nom égal, la source TypeScript prime sur le .cs compilé.
  const orderedScripts = [...scriptEntries]
    .sort((a, b) => Number(/\.cs$/i.test(a.path)) - Number(/\.cs$/i.test(b.path))
      || a.path.localeCompare(b.path))
    .slice(0, MAX_SCRIPTS);
  for (const entry of orderedScripts) {
    const source = await readText(entry);
    const language = /\.ts$/i.test(entry.path) ? "typescript" as const : "udonsharp" as const;
    const className = language === "typescript"
      ? /export\s+class\s+(\w+)/.exec(source)?.[1]
      : /class\s+(\w+)\s*:\s*UdonSharpBehaviour/.exec(source)?.[1]
        ?? /public\s+class\s+(\w+)/.exec(source)?.[1];
    const name = className ?? stripExt(baseName(entry.path));
    if (seenScriptNames.has(name)) {
      warnings.push(`Script « ${name} » en double (${entry.path}) : première version gardée.`);
      continue;
    }
    const script: ScriptAsset = { id: newId(), name, language, source };
    scripts.push(script);
    seenScriptNames.set(name, script);
    scriptIdByFileName.set(`${name}.cs`, script.id);
    const meta = byPath.get(`${entry.path}.meta`);
    if (meta) {
      const guid = /^guid: ([0-9a-fA-F]{32})/m.exec(await readText(meta))?.[1]?.toLowerCase();
      if (guid) scriptIdByGuid.set(guid, script.id);
    }
  }

  // --- Shaders custom (.shader + GUID des .meta) ---
  // Chaque .shader du zip devient aussi un asset du projet
  // (SceneData.customShaders, éditable dans le clone VS Code,
  // applicable depuis l'Inspector), pas seulement une référence de .mat.
  const customShadersByGuid = new Map<string, { name: string; code: string }>();
  const shaderAssets: CustomShaderAsset[] = [];
  for (const entry of entries.filter((e) => inProject(e) && /\.shader$/i.test(e.path))) {
    const code = await readText(entry);
    const name = /Shader\s+"([^"]+)"/.exec(code)?.[1] ?? stripExt(baseName(entry.path));
    if (!shaderAssets.some((a) => a.name === name)) {
      shaderAssets.push({ id: newId(), name, code });
    }
    const meta = byPath.get(`${entry.path}.meta`);
    const guid = meta
      ? /^guid: ([0-9a-fA-F]{32})/m.exec(await readText(meta))?.[1]?.toLowerCase()
      : undefined;
    if (guid) customShadersByGuid.set(guid, { name, code });
  }

  // --- Matériaux (.mat + GUID des .meta) ---
  const materialsByGuid = new Map<string, ParsedMaterial>();
  for (const entry of entries.filter((e) => inProject(e) && /\.mat$/i.test(e.path))) {
    const material = parseMaterial(await readText(entry), customShadersByGuid);
    if (!material) continue;
    const meta = byPath.get(`${entry.path}.meta`);
    const guid = meta
      ? /^guid: ([0-9a-fA-F]{32})/m.exec(await readText(meta))?.[1]?.toLowerCase()
      : undefined;
    if (guid) materialsByGuid.set(guid, material);
  }

  // --- Scène ---
  let scene: SceneData = { name: "", objects: [], scripts: [] };
  let blueprintId = metaBlueprint;
  if (exactScene) {
    scene = exactScene;
  } else {
    const sceneEntry = byPath.get(chosen.path) as ZipEntry;
    const sceneText = await readText(sceneEntry);
    try {
      scene = parseUnityYaml(sceneText, baseName(chosen.path), {
        materialsByGuid,
        scriptIdByGuid,
        scriptIdByFileName,
        onWarning: (message) => warnings.push(message),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      fail(`Scène « ${chosen.path} » refusée : ${msg} Le projet courant n'a pas été touché.`, `scène=${chosen.path}`);
    }
    scene.scripts = scripts;
    if (shaderAssets.length) scene.customShaders = shaderAssets;
    if (!blueprintId) blueprintId = BLUEPRINT_RE.exec(sceneText)?.[0] ?? "";
  }
  if (exactScene) {
    // Scripts du zip absents du JSON (ajoutés après export) : conservés.
    const known = new Set(scene.scripts.map((sc) => sc.name));
    for (const script of scripts) {
      if (!known.has(script.name)) scene.scripts.push(script);
    }
    // Shaders du zip absents du JSON (ajoutés après export) : conservés.
    const knownShaders = new Set((scene.customShaders ?? []).map((a) => a.name));
    const mergedShaders = [
      ...(scene.customShaders ?? []),
      ...shaderAssets.filter((a) => !knownShaders.has(a.name)),
    ];
    if (mergedShaders.length) scene.customShaders = mergedShaders;
    else delete scene.customShaders;
  }

  // --- Prefabs du projet (.prefab YAML) si pas de métadonnées exactes ---
  let prefabs: ProjectPrefab[] = metaPrefabs ?? [];
  if (!metaPrefabs) {
    for (const entry of entries.filter((e) => inProject(e)
      && /(^|\/)Assets\//i.test(relTo(e.path, root)) && /\.prefab$/i.test(e.path))) {
      const text = await readText(entry);
      if (!text.startsWith("%YAML")) {
        warnings.push(`Prefab binaire ignoré (Force Text requis) : ${entry.path}`);
        continue;
      }
      try {
        const prefabScene = parseUnityYaml(text, baseName(entry.path), {
          materialsByGuid, scriptIdByGuid, scriptIdByFileName,
          onWarning: (message) => warnings.push(`${baseName(entry.path)} : ${message}`),
        });
        const rootObject = prefabScene.objects.find((o) => o.parentId === null)
          ?? prefabScene.objects[0];
        if (!rootObject) continue;
        if (prefabScene.objects.length > 1) {
          warnings.push(
            `Prefab « ${stripExt(baseName(entry.path))} » : ${prefabScene.objects.length} objets, seul l'objet racine est importé (modèle de prefab de l'éditeur).`,
          );
        }
        prefabs.push({
          name: stripExt(baseName(entry.path)),
          data: { ...rootObject, parentId: null },
        });
      } catch (err) {
        warnings.push(`Prefab illisible ignoré : ${entry.path} (${err instanceof Error ? err.message : String(err)})`);
      }
    }
  }

  // --- ProjectSettings : nom du projet + Blueprint ID éventuel ---
  let productName = "";
  let editorVersion = "";
  for (const entry of entries.filter((e) => inProject(e)
    && /(^|\/)ProjectSettings\//i.test(relTo(e.path, root)))) {
    if (/ProjectVersion\.txt$/i.test(entry.path)) {
      editorVersion = /m_EditorVersion:\s*(\S+)/.exec(await readText(entry))?.[1] ?? "";
    } else if (/\.(asset|txt)$/i.test(entry.path) && entry.uncompressedSize <= MAX_TEXT_FILE_BYTES) {
      const text = await readText(entry);
      if (!productName) {
        productName = /^\s*productName:\s*(.+)$/m.exec(text)?.[1]?.trim().replace(/^"|"$/g, "") ?? "";
      }
      if (!blueprintId) blueprintId = BLUEPRINT_RE.exec(text)?.[0] ?? "";
    }
  }
  if (!blueprintId) {
    // Descriptor / PipelineManager éventuels sous Assets.
    for (const entry of entries.filter((e) => inProject(e)
      && /(descriptor|pipelinemanager)/i.test(baseName(e.path))
      && /\.(asset|prefab|unity|json|txt)$/i.test(e.path))) {
      const found = BLUEPRINT_RE.exec(await readText(entry))?.[0];
      if (found) { blueprintId = found; break; }
    }
  }

  // Nom du projet : le JSON exact fait foi ; sinon productName Unity,
  // sinon nom de la scène choisie.
  let projectName = scene.name;
  if (!exactScene && productName) {
    const cleaned = cleanProjectName(productName);
    if (cleaned) {
      projectName = cleaned;
      if (cleaned !== scene.name) {
        warnings.push(`Nom du projet lu dans ProjectSettings : « ${cleaned} » (scène « ${chosen.name} »).`);
        scene = { ...scene, name: cleaned };
      }
    }
  }
  if (editorVersion && editorVersion !== "2022.3.22f1") {
    warnings.push(`Projet Unity ${editorVersion} : la référence VRChat de l'éditeur est Unity 2022.3.22f1 — vérifie la compatibilité dans Unity.`);
  }

  // Assets non importés : comptés et signalés, jamais perdus en silence.
  const ignored = entries.filter((e) => inProject(e)
    && /\.(png|jpe?g|tga|psd|fbx|obj|blend|wav|mp3|ogg|mp4|anim|controller|overridecontroller|ttf|otf|shader|compute|rendertexture|lighting|exr|hdr)$/i.test(e.path));
  if (ignored.length) {
    warnings.push(
      `${ignored.length} asset(s) binaire(s) non importé(s) (textures, meshes, audio, animations…) : l'éditeur travaille en primitives — réimporte-les dans Unity au moment du Build & Publish. Exemples : ${ignored.slice(0, 5).map((e) => baseName(e.path)).join(", ")}${ignored.length > 5 ? "…" : ""}.`,
    );
  }

  const attachedScriptCount = scene.objects.filter((o) => o.scriptId).length;
  const summary = `Projet « ${projectName} » : scène ${chosen.path}, ${scene.objects.length} GameObjects, `
    + `${scene.scripts.length} script(s) (${attachedScriptCount} attaché(s)), `
    + `${prefabs.length} prefab(s)${blueprintId ? `, Blueprint ID ${blueprintId}` : ", sans Blueprint ID"}`
    + `${exactScene ? " — round-trip exact de l'export de l'éditeur" : " — import générique Unity/VRChat"}.`;
  return {
    scene,
    blueprintId,
    prefabs,
    projectName,
    scenePath: chosen.path,
    scenes,
    exactRoundTrip: Boolean(exactScene),
    attachedScriptCount,
    warnings,
    summary,
  };
}
