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
// AUCUNE limite de poids imposée (ADR-0034, demande du propriétaire) :
// ni taille du zip, ni nombre d'entrées, ni taille décompressée totale
// ou par fichier, ni nombre de scripts. Pour tenir sur les très gros
// projets Unity, le zip n'est jamais chargé en entier en mémoire : la
// source est un Blob (le File choisi, relu par tranches via slice()),
// le répertoire central est lu en flux, et seuls les fichiers reconnus
// (scène, scripts, matériaux, prefabs, réglages…) sont extraits, eux
// aussi en flux (décompression + CRC + décodage texte incrémentaux).
// Les assets binaires ignorés ne sont ni lus ni décompressés : un zip
// de plusieurs Gio de textures s'ouvre sans les charger. Zip64 est pris
// en charge (projets > 4 Gio / > 65 535 entrées). Restent les
// garde-fous qui ne sont pas des limites de poids : chemins traversants
// (zip slip) refusés, CRC vérifié sur chaque fichier extrait,
// multi-disques / chiffrement / méthodes inconnues refusés avec un
// message français. Si le navigateur sature réellement (mémoire), l'erreur
// brute est remontée en français + détail, projet courant intact.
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

/** Progression d'ouverture d'un zip, pour l'affichage pendant les gros imports. */
export interface ProjectZipProgress {
  /** repertoire = lecture du répertoire central ; extraction = fichiers reconnus ; analyse = reconstruction du projet. */
  phase: "repertoire" | "extraction" | "analyse";
  /** Libellé français de l'étape en cours. */
  message: string;
  /** Fichier du zip en cours d'extraction, si applicable. */
  file?: string;
  /** Octets traités dans la phase (répertoire lu, ou octets compressés des fichiers reconnus). */
  doneBytes: number;
  /** Octets à traiter dans la phase (0 si inconnu). */
  totalBytes: number;
  /** Fichiers reconnus déjà extraits (phase extraction). */
  doneFiles: number;
  /** Fichiers reconnus à extraire (phase extraction). */
  totalFiles: number;
}

export type ProjectZipProgressCallback = (progress: ProjectZipProgress) => void;

/** Source d'un zip : le File/Blob choisi (lu par tranches, jamais en entier) ou des octets déjà en mémoire (base64 WebMCP, tests). */
export type ProjectZipSource = Blob | Uint8Array;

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

// Même table CRC32 que l'export (model.ts zipFiles), appliquée en flux.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32Update(crc: number, data: Uint8Array): number {
  let c = crc;
  for (const byte of data) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return c;
}

const fail = (message: string, detail = ""): never => {
  throw new ProjectZipError(message, detail);
};

const rawDetail = (err: unknown): string =>
  err instanceof Error ? `${err.name} : ${err.message}` : String(err);

/** Vrai si l'erreur ressemble à une saturation mémoire réelle du navigateur. */
function isSaturationError(err: unknown): boolean {
  if (err instanceof RangeError) return true;
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /out of memory|allocation failed|invalid array length|string length|maximum call stack|too large|exceeded/i.test(text);
}

/**
 * Convertit une erreur brute de lecture/décompression en ProjectZipError
 * française + détail brut : saturation mémoire réelle distinguée d'un
 * zip corrompu. Aucun plafond n'est imposé par l'éditeur ; si ça casse,
 * c'est le navigateur, et on le dit tel quel.
 */
function toProjectZipError(err: unknown, context: string): ProjectZipError {
  if (err instanceof ProjectZipError) return err;
  if (isSaturationError(err)) {
    return new ProjectZipError(
      `Le navigateur a saturé en mémoire pendant ${context} : l'éditeur n'impose aucune limite de poids, mais ce projet dépasse la mémoire disponible dans cet onglet. Ferme d'autres onglets, ou retire Library/ du zip (les assets binaires, eux, ne sont jamais chargés), puis réessaie. Le projet courant n'a pas été touché.`,
      rawDetail(err),
    );
  }
  return new ProjectZipError(
    `Ouverture du zip impossible pendant ${context} : le fichier est peut-être corrompu ou illisible. Le projet courant n'a pas été touché.`,
    rawDetail(err),
  );
}

const toBlob = (source: ProjectZipSource): Blob =>
  source instanceof Blob ? source : new Blob([source as BlobPart]);

/** Laisse le navigateur repeindre (progression) pendant les longues boucles. */
const yieldToUi = (): Promise<void> =>
  new Promise((resolve) => { setTimeout(resolve, 0); });

/** Lit une tranche du zip (jamais le fichier entier) ; bornes vérifiées par l'appelant. */
async function readSlice(blob: Blob, start: number, end: number, context: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await blob.slice(start, end).arrayBuffer());
  } catch (err) {
    throw toProjectZipError(err, context);
  }
}

const u64ToNumber = (value: bigint, what: string): number => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    fail(`Zip64 aberrant : ${what} dépasse ce que le navigateur peut adresser (${value}).`, `${what}=${value}`);
  }
  return Number(value);
};

/**
 * Lit le répertoire central en flux depuis le Blob : seule la queue du
 * fichier (fin de répertoire, ≤ 64 Kio + commentaire) puis le répertoire
 * lui-même sont lus, par tranches. Zip64 pris en charge (enregistrement
 * de fin zip64 + champs extra 0x0001) : aucun plafond de taille ni de
 * nombre d'entrées.
 */
async function readCentralDirectory(
  blob: Blob,
  onProgress?: ProjectZipProgressCallback,
): Promise<ZipEntry[]> {
  const size = blob.size;
  if (size < 22) {
    fail("Ce fichier n'est pas un zip : il est trop petit pour contenir un projet.", `taille=${size} octets`);
  }
  // End Of Central Directory : cherché depuis la fin (commentaire possible).
  const tailStart = Math.max(0, size - 22 - 0xffff);
  const tail = await readSlice(blob, tailStart, size, "la lecture de la fin du zip");
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) !== 0x06054b50) continue;
    // Le commentaire éventuel doit finir exactement à la fin du fichier.
    if (i + 22 + tailView.getUint16(i + 20, true) === tail.length) { eocd = i; break; }
    if (eocd < 0) eocd = i; // repli : premier candidat vu depuis la fin
  }
  if (eocd < 0) {
    fail(
      "Ce fichier n'est pas un zip valide (fin de répertoire introuvable) : vérifie que c'est bien l'archive .zip du projet, pas un fichier renommé.",
      `taille=${size} octets`,
    );
  }
  let disk = tailView.getUint16(eocd + 4, true);
  let cdDisk = tailView.getUint16(eocd + 6, true);
  let count = tailView.getUint16(eocd + 10, true);
  let cdSize = tailView.getUint32(eocd + 12, true);
  let cdOffset = tailView.getUint32(eocd + 16, true);
  const needsZip64 = count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff
    || disk === 0xffff || cdDisk === 0xffff;
  if (needsZip64) {
    // Localisateur zip64 : 20 octets juste avant l'EOCD classique.
    const eocdAbs = tailStart + eocd;
    if (eocdAbs < 20) {
      fail("Zip64 illisible : localisateur de fin de répertoire absent.", `eocd=${eocdAbs}`);
    }
    const locator = await readSlice(blob, eocdAbs - 20, eocdAbs, "la lecture du localisateur zip64");
    const locView = new DataView(locator.buffer, locator.byteOffset, locator.byteLength);
    if (locView.getUint32(0, true) !== 0x07064b50) {
      fail("Zip64 illisible : localisateur de fin de répertoire introuvable.", `eocd=${eocdAbs}`);
    }
    const zip64Disk = locView.getUint32(4, true);
    const zip64Offset = u64ToNumber(locView.getBigUint64(8, true), "offset zip64");
    const totalDisks = locView.getUint32(16, true);
    if (zip64Disk !== 0 || totalDisks > 1) {
      fail("Zip multi-disques non pris en charge : réexporte le projet en un seul fichier .zip.");
    }
    if (zip64Offset + 56 > size) {
      fail("Zip64 tronqué : enregistrement de fin de répertoire hors du fichier.", `offset=${zip64Offset} taille=${size}`);
    }
    const record = await readSlice(blob, zip64Offset, zip64Offset + 56, "la lecture de la fin de répertoire zip64");
    const recView = new DataView(record.buffer, record.byteOffset, record.byteLength);
    if (recView.getUint32(0, true) !== 0x06064b50) {
      fail("Zip64 illisible : enregistrement de fin de répertoire introuvable.", `offset=${zip64Offset}`);
    }
    disk = recView.getUint32(16, true);
    cdDisk = recView.getUint32(20, true);
    count = u64ToNumber(recView.getBigUint64(32, true), "nombre d'entrées");
    cdSize = u64ToNumber(recView.getBigUint64(40, true), "taille du répertoire");
    cdOffset = u64ToNumber(recView.getBigUint64(48, true), "offset du répertoire");
  }
  if (disk !== 0 || cdDisk !== 0) {
    fail("Zip multi-disques non pris en charge : réexporte le projet en un seul fichier .zip.");
  }
  if (cdOffset + cdSize > size) {
    fail("Zip tronqué ou corrompu : le répertoire central dépasse la fin du fichier.", `cdOffset=${cdOffset} cdSize=${cdSize} taille=${size}`);
  }
  onProgress?.({
    phase: "repertoire",
    message: `Lecture du répertoire du zip (${count} fichier(s))…`,
    doneBytes: 0, totalBytes: cdSize, doneFiles: 0, totalFiles: count,
  });
  // Répertoire central lu en flux : les entrées sont parsées au fur et à
  // mesure, le tampon consommé est jeté (un répertoire de millions
  // d'entrées ne tient jamais en entier en mémoire).
  const decoder = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  let buffer = new Uint8Array(0);
  let readBytes = 0;
  let parsed = 0;
  let lastYield = Date.now();
  const parseAvailable = (final: boolean): void => {
    let pos = 0;
    while (parsed < count) {
      if (buffer.length - pos < 46) break;
      const view = new DataView(buffer.buffer, buffer.byteOffset + pos, buffer.length - pos);
      if (view.getUint32(0, true) !== 0x02014b50) {
        fail("Zip corrompu : entrée du répertoire central illisible.", `entrée=${parsed} position=${cdOffset + readBytes - buffer.length + pos}`);
      }
      const nameLen = view.getUint16(28, true);
      const extraLen = view.getUint16(30, true);
      const commentLen = view.getUint16(32, true);
      const recordLen = 46 + nameLen + extraLen + commentLen;
      if (buffer.length - pos < recordLen) break;
      const flags = view.getUint16(8, true);
      const method = view.getUint16(10, true);
      const crc = view.getUint32(16, true);
      let compressedSize = view.getUint32(20, true);
      let uncompressedSize = view.getUint32(24, true);
      let localOffset = view.getUint32(42, true);
      let diskStart = view.getUint16(34, true);
      // Champs extra : zip64 (0x0001) porte, dans l'ordre, les valeurs
      // qui débordent des champs classiques (sentinelles 0xffffffff/0xffff).
      let extraPos = 46 + nameLen;
      const extraEnd = extraPos + extraLen;
      while (extraPos + 4 <= extraEnd) {
        const headerId = view.getUint16(extraPos, true);
        const fieldSize = view.getUint16(extraPos + 2, true);
        const fieldStart = extraPos + 4;
        if (fieldStart + fieldSize > extraEnd) break;
        if (headerId === 0x0001) {
          let p = fieldStart;
          const take64 = (what: string): number => {
            if (p + 8 > fieldStart + fieldSize) {
              fail("Zip64 corrompu : champ extra tronqué.", `entrée=${parsed} champ=${what}`);
            }
            const value = u64ToNumber(view.getBigUint64(p, true), what);
            p += 8;
            return value;
          };
          if (uncompressedSize === 0xffffffff) uncompressedSize = take64("taille décompressée");
          if (compressedSize === 0xffffffff) compressedSize = take64("taille compressée");
          if (localOffset === 0xffffffff) localOffset = take64("offset local");
          if (diskStart === 0xffff) {
            if (p + 4 > fieldStart + fieldSize) {
              fail("Zip64 corrompu : champ extra tronqué.", `entrée=${parsed} champ=disque`);
            }
            diskStart = view.getUint32(p, true);
          }
        }
        extraPos = fieldStart + fieldSize;
      }
      const path = decoder.decode(buffer.subarray(pos + 46, pos + 46 + nameLen)).replace(/\\/g, "/");
      pos += recordLen;
      parsed++;
      if (diskStart !== 0) {
        fail("Zip multi-disques non pris en charge : réexporte le projet en un seul fichier .zip.", `entrée=${path}`);
      }
      if (!path || path.endsWith("/")) continue; // dossier
      // Zip slip : aucun chemin absolu ni traversant n'est accepté, même
      // si on n'écrit rien sur disque (les chemins servent de clés).
      if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)
        || path.split("/").some((seg) => seg === "..")) {
        fail(`Zip refusé : chemin dangereux « ${path} » (traversée de dossier). Réexporte le projet proprement.`, `entrée=${path}`);
      }
      entries.push({
        path, method, crc, compressedSize, uncompressedSize, localOffset,
        encrypted: (flags & 0x1) !== 0,
      });
    }
    if (pos > 0) buffer = buffer.slice(pos);
    if (final && parsed < count) {
      fail("Zip tronqué : répertoire central incomplet.", `entrées lues=${parsed}/${count}`);
    }
  };
  try {
    const reader = blob.slice(cdOffset, cdOffset + cdSize).stream().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      readBytes += value.length;
      const merged = new Uint8Array(buffer.length + value.length);
      merged.set(buffer, 0);
      merged.set(value, buffer.length);
      buffer = merged;
      parseAvailable(false);
      onProgress?.({
        phase: "repertoire",
        message: `Lecture du répertoire du zip (${parsed}/${count} fichier(s))…`,
        doneBytes: readBytes, totalBytes: cdSize, doneFiles: parsed, totalFiles: count,
      });
      if (Date.now() - lastYield > 50) {
        lastYield = Date.now();
        await yieldToUi();
      }
    }
  } catch (err) {
    throw toProjectZipError(err, "la lecture du répertoire du zip");
  }
  parseAvailable(true);
  return entries;
}

/**
 * Extrait un fichier reconnu en flux : tranche compressée lue depuis le
 * Blob, décompression incrémentale, CRC et décodage texte au fil de
 * l'eau. Aucun plafond de taille ; `onBytes` rapporte les octets
 * décompressés traités pour la progression.
 */
async function extractEntryText(
  blob: Blob,
  entry: ZipEntry,
  onBytes?: (uncompressedDone: number) => void,
): Promise<string> {
  if (entry.encrypted) {
    fail(`Fichier chiffré dans le zip : « ${entry.path} ». Réexporte le projet sans mot de passe.`);
  }
  const header = await readSlice(
    blob, entry.localOffset, Math.min(blob.size, entry.localOffset + 30),
    `la lecture de l'en-tête de « ${entry.path} »`,
  );
  if (header.length < 30) {
    fail("Zip corrompu : en-tête local illisible.", `entrée=${entry.path} position=${entry.localOffset}`);
  }
  const headerView = new DataView(header.buffer, header.byteOffset, header.byteLength);
  if (headerView.getUint32(0, true) !== 0x04034b50) {
    fail("Zip corrompu : en-tête local illisible.", `entrée=${entry.path} position=${entry.localOffset}`);
  }
  const nameLen = headerView.getUint16(26, true);
  const extraLen = headerView.getUint16(28, true);
  const dataStart = entry.localOffset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > blob.size) {
    fail("Zip tronqué : données manquantes.", `entrée=${entry.path} fin=${dataEnd} taille=${blob.size}`);
  }
  let stream: ReadableStream<Uint8Array>;
  if (entry.method === 0) {
    stream = blob.slice(dataStart, dataEnd).stream();
  } else if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      fail("Ce navigateur ne sait pas décompresser les zip (DecompressionStream absent) : essaie avec Chrome/Edge récent.");
    }
    stream = blob.slice(dataStart, dataEnd).stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
  } else {
    stream = fail(
      `Méthode de compression zip non prise en charge (${entry.method}) pour « ${entry.path} » : réexporte en zip standard (stored/deflate).`,
      `entrée=${entry.path} méthode=${entry.method}`,
    );
  }
  const textDecoder = new TextDecoder("utf-8");
  const parts: string[] = [];
  let crc = 0xffffffff;
  let total = 0;
  let lastYield = Date.now();
  try {
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      crc = crc32Update(crc, value);
      total += value.length;
      parts.push(textDecoder.decode(value, { stream: true }));
      onBytes?.(total);
      if (Date.now() - lastYield > 50) {
        lastYield = Date.now();
        await yieldToUi();
      }
    }
    parts.push(textDecoder.decode());
  } catch (err) {
    if (err instanceof ProjectZipError) throw err;
    if (isSaturationError(err)) throw toProjectZipError(err, `l'extraction de « ${entry.path} »`);
    fail(
      `Décompression impossible pour « ${entry.path} » : le zip est peut-être corrompu.`,
      rawDetail(err),
    );
  }
  if (total !== entry.uncompressedSize) {
    fail("Zip corrompu : taille décompressée incohérente.", `entrée=${entry.path} attendu=${entry.uncompressedSize} obtenu=${total}`);
  }
  if (((crc ^ 0xffffffff) >>> 0) !== entry.crc) {
    fail("Zip corrompu : somme de contrôle (CRC) incohérente.", `entrée=${entry.path}`);
  }
  try {
    return parts.join("");
  } catch (err) {
    throw toProjectZipError(err, `l'assemblage de « ${entry.path} »`);
  }
}

const baseName = (path: string) => path.split("/").pop() ?? path;
const stripExt = (name: string) => name.replace(/\.[^.]+$/, "");
const isUnder = (path: string, root: string) => root === "" || path.startsWith(`${root}/`);
const relTo = (path: string, root: string) => (root === "" ? path : path.slice(root.length + 1));

/** Scènes candidates d'un zip de projet, triées (Assets/Scenes d'abord). Lit le seul répertoire central, par tranches. */
export async function listProjectZipScenes(source: ProjectZipSource): Promise<ProjectZipSceneChoice[]> {
  const entries = await readCentralDirectory(toBlob(source));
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
 * Décompresse et importe un projet VRChat/Unity depuis un zip, sans
 * aucune limite de poids : la source Blob/File est lue par tranches,
 * seuls les fichiers reconnus sont extraits en flux, les assets
 * binaires ignorés ne sont jamais chargés. Ne modifie rien : renvoie le
 * projet prêt à appliquer (la confirmation d'écrasement et
 * l'application dans le contexte solo/room sont du ressort de
 * l'appelant). `scenePath` choisit la scène quand le zip en contient
 * plusieurs (sinon la première, signalée dans warnings). `onProgress`
 * rapporte l'avancement (répertoire, extraction, analyse) pour les
 * gros zips.
 */
export async function importProjectZip(
  source: ProjectZipSource,
  opts: { scenePath?: string; fileName?: string; onProgress?: ProjectZipProgressCallback } = {},
): Promise<ImportedProject> {
  try {
    return await importProjectZipInner(source, opts);
  } catch (err) {
    throw toProjectZipError(err, "l'ouverture du projet");
  }
}

async function importProjectZipInner(
  source: ProjectZipSource,
  opts: { scenePath?: string; fileName?: string; onProgress?: ProjectZipProgressCallback },
): Promise<ImportedProject> {
  const blob = toBlob(source);
  const onProgress = opts.onProgress;
  const entries = await readCentralDirectory(blob, onProgress);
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

  // Progression d'extraction : dénominateur = fichiers reconnus qui
  // seront extraits (les assets binaires ignorés n'y figurent pas, ils
  // ne sont jamais lus). Un fichier lu hors prévision élargit le total.
  const planned = new Set<string>();
  let totalFiles = 0;
  let totalBytes = 0;
  const planEntry = (entry: ZipEntry): void => {
    if (planned.has(entry.path)) return;
    planned.add(entry.path);
    totalFiles++;
    totalBytes += entry.uncompressedSize;
  };
  for (const entry of entries) {
    if (!inProject(entry)) continue;
    const rel = relTo(entry.path, root);
    const recognized = entry.path === chosen.path
      || baseName(entry.path) === "VRChatEditorProject.json"
      || /\.scene\.json$/i.test(entry.path)
      || (/(^|\/)Assets\//i.test(rel) && /\.(cs|ts)$/i.test(entry.path) && !/\.d\.ts$/i.test(entry.path))
      || /\.(shader|mat)$/i.test(entry.path)
      || /\.(cs|ts|shader|mat)\.meta$/i.test(entry.path)
      || (/(^|\/)Assets\//i.test(rel) && /\.prefab$/i.test(entry.path))
      || (/(^|\/)ProjectSettings\//i.test(rel) && /\.(asset|txt)$/i.test(entry.path))
      || (/(descriptor|pipelinemanager)/i.test(baseName(entry.path))
        && /\.(asset|prefab|unity|json|txt)$/i.test(entry.path));
    if (recognized) planEntry(entry);
  }
  let doneFiles = 0;
  let doneBytes = 0;
  const reportExtraction = (file: string, partialBytes = 0): void => {
    onProgress?.({
      phase: "extraction",
      message: `Extraction des fichiers du projet (${doneFiles}/${totalFiles})…`,
      file,
      doneBytes: Math.min(totalBytes, doneBytes + partialBytes),
      totalBytes,
      doneFiles,
      totalFiles,
    });
  };
  // Cache : un même fichier (scène/descriptor, .meta partagés) n'est
  // extrait qu'une fois.
  const textCache = new Map<string, Promise<string>>();
  const readText = (entry: ZipEntry): Promise<string> => {
    const cached = textCache.get(entry.path);
    if (cached) return cached;
    planEntry(entry);
    reportExtraction(entry.path);
    const promise = extractEntryText(blob, entry, (partial) => reportExtraction(entry.path, partial))
      .then((text) => {
        doneFiles++;
        doneBytes += entry.uncompressedSize;
        reportExtraction(entry.path);
        return text;
      });
    textCache.set(entry.path, promise);
    return promise;
  };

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
  const scripts: ScriptAsset[] = [];
  const scriptIdByGuid = new Map<string, string>();
  const scriptIdByFileName = new Map<string, string>();
  const seenScriptNames = new Map<string, ScriptAsset>();
  // .ts d'abord : à nom égal, la source TypeScript prime sur le .cs compilé.
  const orderedScripts = [...scriptEntries]
    .sort((a, b) => Number(/\.cs$/i.test(a.path)) - Number(/\.cs$/i.test(b.path))
      || a.path.localeCompare(b.path));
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
  onProgress?.({
    phase: "extraction",
    message: `Extraction et reconstruction de la scène « ${chosen.name} »…`,
    file: chosen.path,
    doneBytes, totalBytes, doneFiles, totalFiles,
  });
  await yieldToUi();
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
    } else if (/\.(asset|txt)$/i.test(entry.path)) {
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

  onProgress?.({
    phase: "analyse",
    message: "Projet lu, préparation du résumé…",
    doneBytes: totalBytes, totalBytes, doneFiles, totalFiles,
  });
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
