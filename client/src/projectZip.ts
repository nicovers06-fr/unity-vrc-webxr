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
//    au mieux. Les assets référencés par la scène sont résolus par GUID
//    (.meta) et réellement chargés (ADR-0038) : instances de prefab
//    dépliées avec leurs modifications (VRCWorld compris), meshes
//    FBX/OBJ/glTF/GLB et terrains parsés (importedAssets.ts), textures
//    des matériaux ; géométries et fichiers d'origine partent en
//    IndexedDB (importedAssetStore.ts) pour rouvrir sans le zip et
//    réexporter fidèlement. Ce qui ne peut pas être résolu/décodé reste
//    un placeholder visible à la bonne échelle, listé en avertissements
//    avec sa raison — jamais un GameObject vide silencieux. Les assets
//    non référencés (audio, animations…) sont comptés et signalés.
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
  applyFloorSkinIfLegacyDefault, cleanProjectName, makeObject, newId, normalizeVrc,
  collectImportedSourceGuids, normalizeVrcWorldObjects, parseSceneJson,
  parseUnityYaml, parseUnityYamlDetailed,
  type GameObjectData, type ProjectPrefab, type SceneData,
  type UnityPrefabInstanceInfo, type UnityYamlDetailed,
} from "./model";
import {
  decodePsd, decodeTga, encodeBmp32, inflateFbxArrays,
  objMaterialLibraryName, parseFbx, parseGltf, parseObj,
  parseTerrainDataYaml, parseUnityMeshAssetYaml, pickGeometry,
  scaleImportedModel, unityMeshAssetBounds,
  type ImportedModel,
} from "./importedAssets";
import { eulerDegFromQuatUnity } from "./unityTransform";
import {
  meshRecord, type StoredImportedAsset,
} from "./importedAssetStore";
import type { ScriptAsset } from "./udon";
import { DEFAULT_GROUND_TEXTURE_FILE, DEFAULT_GROUND_TEXTURE_ID } from "./groundTexture";
import {
  BUILTIN_SHADER_GUID, normalizeMaterial, shaderByBuiltinFileId, shaderByName,
  type CustomShaderAsset, type MaterialSettings, type MaterialSlotSettings,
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
  /** Assets importés à persister en IndexedDB (géométries, textures, sources). */
  assets: StoredImportedAsset[];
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

function fail(message: string, detail = ""): never {
  throw new ProjectZipError(message, detail);
}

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
async function extractEntryBytes(
  blob: Blob,
  entry: ZipEntry,
  onBytes?: (uncompressedDone: number) => void,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  await extractEntryStream(blob, entry, (chunk) => chunks.push(chunk), onBytes);
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

async function extractEntryText(
  blob: Blob,
  entry: ZipEntry,
  onBytes?: (uncompressedDone: number) => void,
): Promise<string> {
  const textDecoder = new TextDecoder("utf-8");
  const parts: string[] = [];
  await extractEntryStream(blob, entry, (chunk) => {
    parts.push(textDecoder.decode(chunk, { stream: true }));
  }, onBytes);
  parts.push(textDecoder.decode());
  try {
    return parts.join("");
  } catch (err) {
    throw toProjectZipError(err, `l'assemblage de « ${entry.path} »`);
  }
}

async function extractEntryStream(
  blob: Blob,
  entry: ZipEntry,
  onChunk: (chunk: Uint8Array) => void,
  onBytes?: (uncompressedDone: number) => void,
): Promise<void> {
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
      onChunk(value);
      onBytes?.(total);
      if (Date.now() - lastYield > 50) {
        lastYield = Date.now();
        await yieldToUi();
      }
    }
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
  /** GUID du .mat (posé par l'appelant depuis le .meta). */
  guid?: string;
  name: string;
  /** GUID de toutes les textures référencées (à résoudre dans le zip). */
  textureGuids: string[];
  albedoGuid?: string;
  normalGuid?: string;
  emissionGuid?: string;
};

// Relit un .mat Unity comme Unity le voit (ADR-0039) : tous les slots
// textures de m_TexEnvs (albédo _MainTex/_BaseMap/_AlbedoMap…, normal
// _BumpMap/_NormalMap, émission _EmissionMap, autres slots conservés
// tels quels), tiling ET offset par slot, couleurs (_Color/_BaseColor),
// glossiness/metallic, émission, cutoff, mode de rendu (_Mode +
// mots-clés _ALPHATEST_ON/_ALPHABLEND_ON/_ALPHAPREMULTIPLY_ON),
// double face (_Cull), et le SHADER — commentaire « Shader visé » de
// notre export, fileID built-in connu, ou GUID d'un .shader du zip
// (custom, code relu). Un shader inconnu (package VRChat/Poiyomi…)
// garde l'aperçu Standard mais le .mat source est conservé et
// réutilisé tel quel à l'export : rien n'est perdu.
function parseMaterial(
  text: string,
  customShadersByGuid: Map<string, { name: string; code: string }> = new Map(),
): ParsedMaterial | null {
  if (!/^Material:/m.test(text) && !text.includes("m_SavedProperties")) return null;
  const name = /^ {2}m_Name: (.+)$/m.exec(text)?.[1]?.trim() || "Material";
  const colors = new Map<string, [number, number, number, number]>();
  for (const m of text.matchAll(
    /- (_[A-Za-z0-9_]+): \{r: ([-\d.eE]+), g: ([-\d.eE]+), b: ([-\d.eE]+)(?:, a: ([-\d.eE]+))?\}/g,
  )) {
    colors.set(m[1] ?? "", [
      Number(m[2]), Number(m[3]), Number(m[4]),
      m[5] !== undefined ? Number(m[5]) : 1,
    ]);
  }
  const floats = new Map<string, number>();
  for (const m of text.matchAll(/- (_[A-Za-z0-9_]+): ([-\d.eE]+)\s*$/gm)) {
    floats.set(m[1] ?? "", Number(m[2]));
  }
  const chan = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
    .toString(16).padStart(2, "0");
  const rgb = (c: [number, number, number, number]) =>
    `#${chan(c[0])}${chan(c[1])}${chan(c[2])}`;
  const baseColor = colors.get("_Color") ?? colors.get("_BaseColor")
    ?? colors.get("_TintColor") ?? colors.get("_MainColor")
    ?? [1, 1, 1, 1] as [number, number, number, number];
  const material: Partial<MaterialSettings> = {
    opacity: Math.max(0, Math.min(1, baseColor[3])),
    sourceMaterialName: name,
  };
  const emission = colors.get("_EmissionColor");
  if (emission) {
    const intensity = Math.max(emission[0], emission[1], emission[2], 0);
    if (intensity > 0) {
      material.emissionIntensity = Math.min(8, intensity);
      material.emissionColor = `#${[emission[0], emission[1], emission[2]]
        .map((v) => chan(v / intensity)).join("")}`;
    }
  }
  const cutoff = floats.get("_Cutoff") ?? floats.get("_AlphaClipThreshold");
  if (cutoff !== undefined) material.cutoff = Math.max(0, Math.min(1, cutoff));
  const bumpScale = floats.get("_BumpScale") ?? floats.get("_NormalScale");
  if (bumpScale !== undefined) material.normalScale = bumpScale;
  if (floats.get("_Cull") === 0) material.doubleSided = true;
  const keywords = new Set(
    [...text.matchAll(/^ {2}- (_[A-Z0-9_]+)\s*$/gm)].map((m) => m[1] ?? ""),
  );
  const mode = floats.get("_Mode") ?? floats.get("_Surface");
  if (keywords.has("_ALPHATEST_ON") || mode === 1) material.renderMode = "cutout";
  else if (keywords.has("_ALPHABLEND_ON") || mode === 2) material.renderMode = "fade";
  else if (keywords.has("_ALPHAPREMULTIPLY_ON") || mode === 3) {
    material.renderMode = "transparent";
  } else if (mode === 0) material.renderMode = "opaque";
  if (material.renderMode === "cutout" && material.cutoff === undefined) {
    material.cutoff = 0.5;
  }

  // Slots textures : chaque entrée m_TexEnvs avec son GUID/tiling/offset.
  interface TexSlot {
    property: string; guid: string;
    tilingX: number; tilingY: number; offsetX: number; offsetY: number;
  }
  const texSlots: TexSlot[] = [];
  for (const m of text.matchAll(
    /- (_[A-Za-z0-9_]+):\s*\n\s*m_Texture: \{fileID: -?\d+(?:, guid: ([0-9a-fA-F]{32}))?[^}]*\}\s*\n\s*m_Scale: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}\s*\n\s*m_Offset: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/g,
  )) {
    texSlots.push({
      property: m[1] ?? "",
      guid: (m[2] ?? "").toLowerCase(),
      tilingX: Number(m[3]), tilingY: Number(m[4]),
      offsetX: Number(m[5]), offsetY: Number(m[6]),
    });
  }
  const ALBEDO_PROPS = [
    "_MainTex", "_BaseMap", "_BaseColorMap", "_AlbedoMap", "_DiffuseMap",
    "_Diffuse", "_ColorMap", "_Tex", "_MainTexture",
  ];
  const NORMAL_PROPS = ["_BumpMap", "_NormalMap", "_DetailNormalMap"];
  const EMISSION_PROPS = ["_EmissionMap", "_EmissiveMap", "_EmissionTex"];
  const pickSlot = (props: string[]): TexSlot | undefined =>
    props.map((prop) => texSlots.find((s) => s.property === prop && s.guid))
      .find((s) => s !== undefined)
    ?? props.map((prop) => texSlots.find((s) => s.property === prop))
      .find((s) => s !== undefined);
  const albedo = pickSlot(ALBEDO_PROPS);
  const normal = pickSlot(NORMAL_PROPS);
  const emissionTex = pickSlot(EMISSION_PROPS);
  const usedProps = new Set(
    [albedo, normal, emissionTex].filter(Boolean).map((s) => s?.property),
  );
  // Texture procédurale du sol par défaut : reconnue au commentaire de
  // notre export (le PNG lui-même n'est pas importé, il est régénéré).
  if (text.includes(`# Texture : Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}`)) {
    material.textureId = DEFAULT_GROUND_TEXTURE_ID;
  }
  if (albedo) {
    material.albedoProperty = albedo.property;
    material.tilingX = albedo.tilingX;
    material.tilingY = albedo.tilingY;
    material.offsetX = albedo.offsetX;
    material.offsetY = albedo.offsetY;
  }
  const extraTextureSlots: MaterialSettings["extraTextureSlots"] = [];
  for (const slot of texSlots) {
    if (!slot.guid || usedProps.has(slot.property)) continue;
    extraTextureSlots.push({
      property: slot.property,
      textureId: `imported:tex:${slot.guid}`,
      textureName: "",
      tilingX: slot.tilingX, tilingY: slot.tilingY,
      offsetX: slot.offsetX, offsetY: slot.offsetY,
    });
  }
  if (extraTextureSlots.length) material.extraTextureSlots = extraTextureSlots;

  // Shader : commentaire de notre export d'abord (nom exact du catalogue
  // ou nom custom), puis référence m_Shader.
  const aimed = /# Shader (?:visé|custom) : (.+?)(?: \(|\s*$)/m.exec(text)?.[1]?.trim();
  const aimedSpec = aimed ? shaderByName(aimed) : undefined;
  const ref = /m_Shader: \{fileID: (-?\d+), guid: ([0-9a-fA-F]{32})/.exec(text);
  const custom = ref ? customShadersByGuid.get((ref[2] ?? "").toLowerCase()) : undefined;
  if (custom) {
    material.shaderId = "custom";
    material.customShaderName = custom.name;
    material.customShaderCode = custom.code;
    material.sourceShaderName = custom.name;
  } else if (aimedSpec) {
    material.shaderId = aimedSpec.id;
    material.sourceShaderName = aimedSpec.name;
  } else if (aimed) {
    material.shaderId = "custom";
    material.customShaderName = aimed;
    material.sourceShaderName = aimed;
  } else if (ref && (ref[2] ?? "").toLowerCase() === BUILTIN_SHADER_GUID) {
    const spec = shaderByBuiltinFileId(Number(ref[1]));
    if (spec) {
      material.shaderId = spec.id;
      material.sourceShaderName = spec.name;
    }
  }
  const gloss = floats.get("_Glossiness") ?? floats.get("_Smoothness");
  const metallic = floats.get("_Metallic");
  return {
    color: rgb(baseColor),
    roughness: gloss !== undefined ? Math.max(0, Math.min(1, 1 - gloss)) : 0.5,
    metalness: metallic !== undefined ? Math.max(0, Math.min(1, metallic)) : 0,
    material,
    name,
    textureGuids: texSlots.filter((s) => s.guid).map((s) => s.guid),
    // GUID par slot, consommés par la résolution textures de l'appelant
    // via les champs ci-dessous (non typés dans ParsedMaterial public).
    ...(albedo?.guid ? { albedoGuid: albedo.guid } : {}),
    ...(normal?.guid ? { normalGuid: normal.guid } : {}),
    ...(emissionTex?.guid ? { emissionGuid: emissionTex.guid } : {}),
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
      || /\.meta$/i.test(entry.path)
      || /\.prefab$/i.test(entry.path)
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
  const bytesCache = new Map<string, Promise<Uint8Array>>();
  const readBytes = (entry: ZipEntry): Promise<Uint8Array> => {
    const cached = bytesCache.get(entry.path);
    if (cached) return cached;
    planEntry(entry);
    reportExtraction(entry.path);
    const promise = extractEntryBytes(blob, entry, (partial) => reportExtraction(entry.path, partial))
      .then((bytes) => {
        doneFiles++;
        doneBytes += entry.uncompressedSize;
        reportExtraction(entry.path);
        return bytes;
      });
    bytesCache.set(entry.path, promise);
    return promise;
  };

  // --- Index GUID -> fichier (tous les .meta Assets/Packages) ---
  // C'est lui qui permet de résoudre MeshFilter m_Mesh, PrefabInstance
  // m_SourcePrefab, TerrainData et _MainTex vers les vrais fichiers du
  // zip (ADR-0038). Les .meta sont petits ; lecture en flux, progression.
  const pathByGuid = new Map<string, string>();
  const sourceNameByGuid = new Map<string, string>();
  for (const entry of entries) {
    if (!inProject(entry) || !/\.meta$/i.test(entry.path)) continue;
    const rel = relTo(entry.path, root);
    if (!/(^|\/)(Assets|Packages)\//i.test(rel)) continue;
    const guid = /^guid: ([0-9a-fA-F]{32})/m.exec(await readText(entry))?.[1]?.toLowerCase();
    if (!guid) continue;
    const assetPath = entry.path.replace(/\.meta$/i, "");
    if (!pathByGuid.has(guid)) pathByGuid.set(guid, assetPath);
    sourceNameByGuid.set(guid, baseName(assetPath));
  }

  // Assets importés à persister (IndexedDB) + statistiques d'import.
  const importedAssets = new Map<string, StoredImportedAsset>();
  const importStats = {
    meshesResolved: 0, meshesUnresolved: 0,
    prefabsExpanded: 0, prefabsUnresolved: 0,
    terrains: 0, textures: 0,
  };
  const unresolvedMeshReasons = new Map<string, number>();
  const unresolvedPrefabReasons = new Map<string, number>();
  const noteReason = (map: Map<string, number>, reason: string): void => {
    map.set(reason, (map.get(reason) ?? 0) + 1);
  };
  const relProjectPath = (path: string): string => relTo(path, root);
  /** Enregistre le fichier d'origine (réexport fidèle) une seule fois. */
  const recordSource = async (guid: string, path: string, bytes: Uint8Array): Promise<void> => {
    const id = `src:${guid}`;
    if (importedAssets.has(id)) return;
    const metaEntry = byPath.get(`${path}.meta`);
    importedAssets.set(id, {
      id, kind: "source", name: baseName(path),
      sourcePath: relProjectPath(path), sourceGuid: guid,
      bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      metaText: metaEntry ? await readText(metaEntry) : undefined,
    });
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
    if (guid) {
      material.guid = guid;
      material.material.sourceMaterialGuid = guid;
      materialsByGuid.set(guid, material);
    }
  }

  // --- Résolution des assets référencés (ADR-0038/0039) ---
  const IMAGE_MIME: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", bmp: "image/bmp",
  };
  const extOf = (path: string): string =>
    (path.split(".").pop() ?? "").toLowerCase();
  const guidByPath = new Map<string, string>();
  for (const [guid, path] of pathByGuid) guidByPath.set(path, guid);
  const textureNameByGuid = new Map<string, string>();
  const unresolvedTextureReasons = new Map<string, number>();
  /**
   * Résout une texture par GUID comme Unity : fichier du zip, réglages
   * TextureImporter du .meta (sRGB, wrap, filtre, aniso, type), décodage
   * PNG/JPG/WebP/GIF/BMP par le navigateur et TGA/PSD par nos décodeurs
   * (convertis en BMP pour l'aperçu, source d'origine conservée).
   */
  const resolveTexture = async (guid: string): Promise<boolean> => {
    const id = `tex:${guid}`;
    if (importedAssets.has(id)) return true;
    const path = pathByGuid.get(guid);
    const entry = path ? byPath.get(path) : undefined;
    if (!path || !entry) {
      noteReason(unresolvedTextureReasons, "texture référencée absente du zip");
      return false;
    }
    textureNameByGuid.set(guid, baseName(path));
    const bytes = await readBytes(entry);
    // Source toujours conservée (export fidèle), même si l'aperçu ne
    // sait pas décoder le format.
    await recordSource(guid, path, bytes);
    const ext = extOf(path);
    let previewBytes = bytes;
    let mime = IMAGE_MIME[ext];
    if (ext === "tga" || ext === "psd") {
      try {
        previewBytes = encodeBmp32(ext === "tga" ? decodeTga(bytes) : decodePsd(bytes));
        mime = "image/bmp";
      } catch (err) {
        noteReason(
          unresolvedTextureReasons,
          `texture .${ext} non décodée (${err instanceof Error ? err.message : String(err)})`,
        );
        return false;
      }
    }
    if (!mime) {
      noteReason(
        unresolvedTextureReasons,
        `texture .${ext} non décodée dans le navigateur (aperçu couleur, source conservée à l'export)`,
      );
      return false;
    }
    const metaEntry = byPath.get(`${path}.meta`);
    const metaText = metaEntry ? await readText(metaEntry) : "";
    const metaNum = (field: string): number | undefined => {
      const raw = new RegExp(`^\\s*${field}:\\s*([-\\d.]+)`, "m").exec(metaText)?.[1];
      return raw === undefined ? undefined : Number(raw);
    };
    importedAssets.set(id, {
      id, kind: "texture", name: baseName(path),
      sourcePath: relProjectPath(path), sourceGuid: guid,
      bytes: previewBytes.buffer.slice(
        previewBytes.byteOffset, previewBytes.byteOffset + previewBytes.byteLength,
      ) as ArrayBuffer,
      mime,
      srgb: metaNum("sRGBTexture") !== 0,
      wrapU: metaNum("wrapU"),
      wrapV: metaNum("wrapV"),
      filterMode: metaNum("filterMode"),
      aniso: metaNum("aniso"),
      textureType: metaNum("textureType"),
    });
    importStats.textures++;
    return true;
  };
  // Textures des matériaux : tous les slots résolus par GUID.
  for (const material of materialsByGuid.values()) {
    for (const guid of material.textureGuids) await resolveTexture(guid);
    const m = material.material;
    if (material.albedoGuid && !m.textureId) {
      m.textureId = `imported:tex:${material.albedoGuid}`;
      m.textureName = textureNameByGuid.get(material.albedoGuid) ?? "";
    }
    if (material.normalGuid) {
      m.normalTextureId = `imported:tex:${material.normalGuid}`;
      m.normalTextureName = textureNameByGuid.get(material.normalGuid) ?? "";
    }
    if (material.emissionGuid) {
      m.emissionTextureId = `imported:tex:${material.emissionGuid}`;
      m.emissionTextureName = textureNameByGuid.get(material.emissionGuid) ?? "";
      // Émission Unity : sans couleur d'émission ni mot-clé, la map ne
      // s'affiche pas ; avec une map seule, Unity la multiplie par
      // _EmissionColor (souvent blanc HDR) — aperçu à intensité 1.
      if (!m.emissionIntensity) {
        m.emissionIntensity = 1;
        if (!m.emissionColor || m.emissionColor === "#000000") {
          m.emissionColor = "#ffffff";
        }
      }
    }
    for (const slot of m.extraTextureSlots ?? []) {
      const guid = slot.textureId.slice("imported:tex:".length);
      slot.textureName = textureNameByGuid.get(guid) ?? "";
    }
  }

  /**
   * Texture référencée par nom de fichier (matériau embarqué FBX/OBJ/
   * glTF) : cherchée à côté du modèle, puis par nom dans tout le projet
   * (comme la recherche de textures du ModelImporter Unity). Renvoie
   * l'id « imported:tex:<guid> » ou "" si introuvable.
   */
  const resolveTextureByRef = async (
    ref: string, modelPath: string,
  ): Promise<{ textureId: string; textureName: string }> => {
    const cleanRef = ref.replace(/\\/g, "/").replace(/^\.\//, "");
    const modelDir = modelPath.slice(0, modelPath.length - baseName(modelPath).length);
    const candidates = [
      `${modelDir}${cleanRef}`,
      cleanRef,
      `${root ? `${root}/` : ""}${cleanRef}`,
    ];
    let entry = candidates.map((c) => byPath.get(c)).find((e) => e !== undefined);
    if (!entry) {
      const wanted = baseName(cleanRef).toLowerCase();
      const matches = entries.filter(
        (e) => inProject(e) && baseName(e.path).toLowerCase() === wanted,
      );
      entry = matches.find((e) => e.path.startsWith(modelDir)) ?? matches[0];
    }
    if (!entry) {
      noteReason(
        unresolvedTextureReasons,
        `texture de modèle « ${baseName(cleanRef)} » introuvable dans le zip`,
      );
      return { textureId: "", textureName: baseName(cleanRef) };
    }
    let guid = guidByPath.get(entry.path);
    if (!guid) {
      // Pas de .meta : GUID synthétique stable depuis le chemin, source
      // réincluse à l'export avec un .meta TextureImporter généré.
      const digest = await crypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(`texture:${relProjectPath(entry.path)}`),
      );
      guid = [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
      if (!pathByGuid.has(guid)) pathByGuid.set(guid, entry.path);
    }
    await resolveTexture(guid);
    return {
      textureId: `imported:tex:${guid}`,
      textureName: baseName(entry.path),
    };
  };

  /** Texture embarquée (glTF bufferView, FBX) -> asset texture + source. */
  const resolveEmbeddedImage = async (
    image: { name: string; mime: string; bytes: Uint8Array },
  ): Promise<{ textureId: string; textureName: string }> => {
    const digest = await crypto.subtle.digest(
      "SHA-256", image.bytes as BufferSource,
    );
    const guid = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
    const ext = image.mime === "image/jpeg" ? "jpg"
      : image.mime === "image/webp" ? "webp" : "png";
    const safeName = image.name.replace(/[^A-Za-z0-9_-]+/g, "_") || "texture";
    const fileName = /\.[a-z0-9]+$/i.test(safeName) ? safeName : `${safeName}.${ext}`;
    const sourcePath = `Assets/Textures/${fileName}`;
    if (!importedAssets.has(`tex:${guid}`)) {
      importedAssets.set(`tex:${guid}`, {
        id: `tex:${guid}`, kind: "texture", name: fileName,
        sourcePath, sourceGuid: guid,
        bytes: image.bytes.buffer.slice(
          image.bytes.byteOffset, image.bytes.byteOffset + image.bytes.byteLength,
        ) as ArrayBuffer,
        mime: image.mime,
        srgb: true,
      });
      importStats.textures++;
    }
    if (!importedAssets.has(`src:${guid}`)) {
      importedAssets.set(`src:${guid}`, {
        id: `src:${guid}`, kind: "source", name: fileName,
        sourcePath, sourceGuid: guid,
        bytes: image.bytes.buffer.slice(
          image.bytes.byteOffset, image.bytes.byteOffset + image.bytes.byteLength,
        ) as ArrayBuffer,
        metaText: `fileFormatVersion: 2\nguid: ${guid}\nTextureImporter:\n  serializedVersion: 13\n  mipmaps:\n    sRGBTexture: 1\n  textureType: 0\n  textureShape: 1\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
      });
    }
    return { textureId: `imported:tex:${guid}`, textureName: fileName };
  };

  /**
   * Slots matériau depuis les matériaux embarqués d'un modèle (FBX/OBJ/
   * glTF), textures résolues dans le zip — l'équivalent des .mat
   * qu'Unity crée à l'import du modèle.
   */
  const embeddedMaterialSlots = async (
    model: ImportedModel,
    materialIndices: number[],
    modelPath: string,
  ): Promise<MaterialSlotSettings[]> => {
    const slots: MaterialSlotSettings[] = [];
    for (const index of materialIndices) {
      const embedded = model.materials?.[index];
      if (!embedded) continue;
      const resolveRef = async (
        ref: string | undefined, imageIndex: number | undefined,
      ): Promise<{ textureId: string; textureName: string }> => {
        if (imageIndex !== undefined && model.images?.[imageIndex]) {
          return resolveEmbeddedImage(model.images[imageIndex]);
        }
        if (ref) return resolveTextureByRef(ref, modelPath);
        return { textureId: "", textureName: "" };
      };
      const albedo = await resolveRef(
        embedded.albedoTextureRef, embedded.albedoImageIndex,
      );
      const normal = await resolveRef(
        embedded.normalTextureRef, embedded.normalImageIndex,
      );
      const emission = await resolveRef(
        embedded.emissionTextureRef, embedded.emissionImageIndex,
      );
      slots.push({
        color: embedded.color,
        roughness: embedded.roughness,
        metalness: embedded.metalness,
        settings: normalizeMaterial({
          shaderId: "standard",
          opacity: embedded.opacity,
          emissionColor: embedded.emissionColor,
          emissionIntensity: embedded.emissionIntensity
            || (emission.textureId ? 1 : 0),
          cutoff: embedded.cutoff,
          renderMode: embedded.renderMode,
          doubleSided: embedded.doubleSided,
          textureId: albedo.textureId,
          textureName: albedo.textureName,
          normalTextureId: normal.textureId,
          normalTextureName: normal.textureName,
          emissionTextureId: emission.textureId,
          emissionTextureName: emission.textureName,
          sourceMaterialName: embedded.name,
        }),
      });
    }
    return slots;
  };

  const modelCache = new Map<string, Promise<ImportedModel | null>>();
  const modelErrorByGuid = new Map<string, string>();
  const loadModel = (guid: string): Promise<ImportedModel | null> => {
    const cached = modelCache.get(guid);
    if (cached) return cached;
    const promise = (async (): Promise<ImportedModel | null> => {
      const path = pathByGuid.get(guid);
      const entry = path ? byPath.get(path) : undefined;
      if (!path || !entry) {
        modelErrorByGuid.set(guid, "asset absent du zip");
        return null;
      }
      const ext = extOf(path);
      try {
        const bytes = await readBytes(entry);
        await recordSource(guid, path, bytes);
        let model: ImportedModel;
        if (ext === "fbx") {
          model = parseFbx(await inflateFbxArrays(bytes), baseName(path));
        } else if (ext === "obj") {
          const text = new TextDecoder().decode(bytes);
          // Bibliothèque de matériaux OBJ (mtllib) à côté du modèle.
          let mtlText: string | undefined;
          const mtlName = objMaterialLibraryName(text);
          if (mtlName) {
            const dir = path.slice(0, path.length - baseName(path).length);
            const mtlEntry = byPath.get(`${dir}${mtlName}`)
              ?? entries.find(
                (e) => inProject(e)
                  && baseName(e.path).toLowerCase() === baseName(mtlName).toLowerCase(),
              );
            if (mtlEntry) mtlText = await readText(mtlEntry);
          }
          model = parseObj(text, baseName(path), mtlText);
        } else if (ext === "gltf" || ext === "glb") {
          // Buffers externes (.bin) : extraits à côté du .gltf.
          const external = new Map<string, Uint8Array>();
          if (ext === "gltf") {
            try {
              const json = JSON.parse(new TextDecoder().decode(bytes)) as {
                buffers?: { uri?: string }[];
              };
              const dir = path.slice(0, path.length - baseName(path).length);
              for (const buffer of json.buffers ?? []) {
                if (!buffer.uri || buffer.uri.startsWith("data:")) continue;
                const uri = decodeURIComponent(buffer.uri);
                const sibling = byPath.get(`${dir}${uri}`)
                  ?? entries.find((e) => e.path.endsWith(`/${uri}`));
                if (sibling) external.set(uri, await readBytes(sibling));
              }
            } catch { /* parseGltf signalera l'erreur exacte */ }
          }
          model = parseGltf(bytes, baseName(path), (uri) => external.get(uri) ?? null);
        } else {
          modelErrorByGuid.set(guid, `format .${ext} non pris en charge`);
          return null;
        }
        // Réglages ModelImporter du .meta, comme Unity : globalScale
        // multiplie toujours ; useFileScale=0 ignore l'échelle du
        // fichier FBX (unités brutes = mètres). Les ignorer donnait des
        // modèles ×100 ou ÷100, très loin de leur emplacement.
        const metaEntry = byPath.get(`${path}.meta`);
        if (metaEntry) {
          const metaText = await readText(metaEntry);
          const globalScale = Number(
            /^\s*globalScale:\s*([-\d.eE]+)/m.exec(metaText)?.[1] ?? 1,
          );
          const useFileScale = /^\s*useFileScale:\s*(\d)/m.exec(metaText)?.[1];
          let factor = Number.isFinite(globalScale) && globalScale > 0
            ? globalScale : 1;
          if (ext === "fbx" && useFileScale === "0" && model.fileUnitScale) {
            factor /= model.fileUnitScale;
          }
          if (factor !== 1) model = scaleImportedModel(model, factor);
        }
        for (const warning of model.warnings) warnings.push(warning);
        return model;
      } catch (err) {
        modelErrorByGuid.set(
          guid,
          err instanceof Error ? err.message : String(err),
        );
        return null;
      }
    })();
    modelCache.set(guid, promise);
    return promise;
  };

  /** Pose un matériau .mat sur un slot du renderer (modification prefab). */
  const applyMaterialSlot = (
    o: GameObjectData, slotIndex: number, guid: string,
  ): void => {
    const material = materialsByGuid.get(guid);
    const slot: MaterialSlotSettings = material
      ? {
        color: material.color,
        roughness: material.roughness,
        metalness: material.metalness,
        settings: normalizeMaterial(
          { ...o.material, ...material.material }, o.kind,
        ),
      }
      : {
        color: "#ffffff", roughness: 0.5, metalness: 0,
        settings: normalizeMaterial({ sourceMaterialGuid: guid }, o.kind),
      };
    const slots = o.materials ? [...o.materials] : [{
      color: o.color, roughness: o.roughness, metalness: o.metalness,
      settings: o.material,
    }];
    while (slots.length <= slotIndex) slots.push(slots[slots.length - 1] ?? slot);
    slots[slotIndex] = slot;
    if (slots.length > 1) o.materials = slots;
    const first = slots[0];
    if (first) {
      o.color = first.color;
      o.roughness = first.roughness;
      o.metalness = first.metalness;
      o.material = first.settings;
    }
  };

  /** Pose des slots embarqués (modèle) si le renderer n'a pas de .mat. */
  const applyEmbeddedSlots = (
    o: GameObjectData, slots: MaterialSlotSettings[],
  ): void => {
    if (!slots.length) return;
    // Un renderer avec .mat explicites (scène/prefab YAML) fait foi,
    // comme dans Unity ; les matériaux du modèle ne servent que sans.
    if (o.materials?.length || o.material.sourceMaterialGuid) return;
    if (slots.length > 1) o.materials = slots;
    const first = slots[0];
    if (first) {
      o.color = first.color;
      o.roughness = first.roughness;
      o.metalness = first.metalness;
      o.material = first.settings;
    }
  };

  /**
   * Résout le mesh/terrain d'un objet par GUID : géométrie parsée +
   * enregistrement IndexedDB, ou placeholder bounds + raison honnête.
   */
  const resolveMeshObject = async (
    o: GameObjectData,
    ref: { fileId: number; guid: string },
    isTerrain: boolean,
    pickName?: string,
  ): Promise<void> => {
    const path = pathByGuid.get(ref.guid);
    const entry = path ? byPath.get(path) : undefined;
    const unresolved = (reason: string): void => {
      importStats.meshesUnresolved++;
      noteReason(unresolvedMeshReasons, reason);
      o.meshAsset = {
        assetId: "", name: pickName ?? o.name,
        sourcePath: path ? relProjectPath(path) : "",
        sourceGuid: ref.guid, sourceFileId: ref.fileId,
        boundsMin: o.meshAsset?.boundsMin ?? [-0.5, -0.5, -0.5],
        boundsMax: o.meshAsset?.boundsMax ?? [0.5, 0.5, 0.5],
        triangleCount: 0, unresolved: reason,
      };
    };
    if (!path || !entry) {
      unresolved("asset référencé absent du zip (package non inclus ?)");
      return;
    }
    const ext = extOf(path);
    if (ext === "asset") {
      const text = await readText(entry);
      await recordSource(ref.guid, path, new TextEncoder().encode(text));
      if (isTerrain || /TerrainData|m_Heightmap/.test(text)) {
        const terrain = parseTerrainDataYaml(text, baseName(path));
        for (const warning of terrain.model.warnings) warnings.push(warning);
        const geometry = terrain.model.geometries[0]?.geometry;
        if (!geometry) { unresolved("terrain sans géométrie"); return; }
        const assetId = `mesh:${ref.guid}:terrain`;
        importedAssets.set(assetId, meshRecord(
          assetId, baseName(path), relProjectPath(path), ref.guid, geometry,
        ));
        o.meshAsset = {
          assetId, name: baseName(path), sourcePath: relProjectPath(path),
          sourceGuid: ref.guid, sourceFileId: ref.fileId,
          boundsMin: geometry.boundsMin, boundsMax: geometry.boundsMax,
          triangleCount: geometry.triangleCount,
        };
        importStats.terrains++;
        importStats.meshesResolved++;
        // Couches du terrain (TerrainLayer) + alphamap, comme Unity :
        // diffuse/normal par couche, tiling = taille terrain / tileSize.
        const layerGuids = [...text.matchAll(
          /m_TerrainLayers:\s*\n((?:\s*- \{[^}]+\}\s*\n?)+)/g,
        )].flatMap((block) => [...(block[1] ?? "").matchAll(
          /guid: ([0-9a-fA-F]{32})/g,
        )].map((m) => (m[1] ?? "").toLowerCase()));
        const layers: NonNullable<MaterialSettings["terrainLayers"]> = [];
        for (const layerGuid of layerGuids) {
          const layerPath = pathByGuid.get(layerGuid);
          const layerEntry = layerPath ? byPath.get(layerPath) : undefined;
          if (!layerPath || !layerEntry) continue;
          const layerText = await readText(layerEntry);
          await recordSource(
            layerGuid, layerPath, new TextEncoder().encode(layerText),
          );
          const diffuseGuid = /m_DiffuseTexture: \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(layerText)?.[1]?.toLowerCase();
          const normalGuid = /m_NormalMapTexture: \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(layerText)?.[1]?.toLowerCase();
          const tileSize = /m_TileSize: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/.exec(layerText);
          const tileOffset = /m_TileOffset: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/.exec(layerText);
          const tileX = Number(tileSize?.[1] ?? 0) || terrain.size[0];
          const tileY = Number(tileSize?.[2] ?? 0) || terrain.size[2];
          if (!diffuseGuid) continue;
          await resolveTexture(diffuseGuid);
          if (normalGuid) await resolveTexture(normalGuid);
          layers.push({
            textureId: `imported:tex:${diffuseGuid}`,
            textureName: textureNameByGuid.get(diffuseGuid) ?? "",
            normalTextureId: normalGuid ? `imported:tex:${normalGuid}` : "",
            tilingX: terrain.size[0] / tileX,
            tilingY: terrain.size[2] / tileY,
            offsetX: Number(tileOffset?.[1] ?? 0) / tileX,
            offsetY: Number(tileOffset?.[2] ?? 0) / tileY,
            color: "#ffffff",
          });
        }
        if (layers.length) {
          const first = layers[0]!;
          o.material = normalizeMaterial({
            ...o.material,
            textureId: first.textureId,
            textureName: first.textureName,
            normalTextureId: first.normalTextureId,
            tilingX: first.tilingX,
            tilingY: first.tilingY,
            offsetX: first.offsetX,
            offsetY: first.offsetY,
            terrainLayers: layers,
          }, o.kind);
          o.color = "#ffffff";
          o.roughness = 1;
          o.metalness = 0;
          const alphamapGuid = /m_AlphamapTextures:\s*\n\s*- \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(text)?.[1]?.toLowerCase();
          if (alphamapGuid && layers.length > 1
            && await resolveTexture(alphamapGuid)) {
            o.material.terrainAlphamapTextureId = `imported:tex:${alphamapGuid}`;
          }
        }
        return;
      }
      try {
        const model = parseUnityMeshAssetYaml(text, baseName(path));
        const geometry = model.geometries[0]?.geometry;
        if (!geometry) { unresolved("mesh .asset sans géométrie"); return; }
        const assetId = `mesh:${ref.guid}:${model.geometries[0]?.name ?? o.name}`;
        importedAssets.set(assetId, meshRecord(
          assetId, model.geometries[0]?.name ?? o.name,
          relProjectPath(path), ref.guid, geometry,
        ));
        o.meshAsset = {
          assetId, name: model.geometries[0]?.name ?? o.name,
          sourcePath: relProjectPath(path), sourceGuid: ref.guid,
          sourceFileId: ref.fileId,
          boundsMin: geometry.boundsMin, boundsMax: geometry.boundsMax,
          triangleCount: geometry.triangleCount,
        };
        importStats.meshesResolved++;
      } catch (err) {
        const bounds = unityMeshAssetBounds(text);
        if (bounds && o.meshAsset) {
          o.meshAsset.boundsMin = bounds.min;
          o.meshAsset.boundsMax = bounds.max;
        }
        unresolved(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    if (ext === "blend") {
      unresolved("modèle .blend : Unity l'importe via Blender, le navigateur ne le décode pas — exporte-le en FBX/glTF depuis Blender pour le voir ici");
      return;
    }
    const model = await loadModel(ref.guid);
    if (!model) {
      unresolved(modelErrorByGuid.get(ref.guid) ?? "modèle illisible");
      return;
    }
    const pick = pickGeometry(model, pickName ?? o.name);
    const picked = model.geometries[pick.index];
    if (!picked) { unresolved("modèle sans géométrie"); return; }
    if (!pick.matchedByName && model.geometries.length > 1) {
      noteReason(
        unresolvedMeshReasons,
        `mesh choisi par taille dans « ${baseName(path)} » (nom d'objet sans correspondance exacte — vérifie dans Unity)`,
      );
    }
    const assetId = `mesh:${ref.guid}:${picked.name}`;
    if (!importedAssets.has(assetId)) {
      importedAssets.set(assetId, meshRecord(
        assetId, picked.name, relProjectPath(path), ref.guid, picked.geometry,
      ));
    }
    o.meshAsset = {
      assetId, name: picked.name, sourcePath: relProjectPath(path),
      sourceGuid: ref.guid, sourceFileId: ref.fileId,
      boundsMin: picked.geometry.boundsMin,
      boundsMax: picked.geometry.boundsMax,
      triangleCount: picked.geometry.triangleCount,
    };
    importStats.meshesResolved++;
    // Matériaux embarqués du modèle (nœud portant cette géométrie) :
    // appliqués si le renderer de la scène n'a pas de .mat explicite.
    const node = model.nodes.find(
      (n) => n.geometryIndex === pick.index && n.materialIndices?.length,
    ) ?? model.nodes.find((n) => n.materialIndices?.length);
    if (node?.materialIndices?.length) {
      applyEmbeddedSlots(
        o, await embeddedMaterialSlots(model, node.materialIndices, path),
      );
    }
  };

  // --- Dépliage des instances de prefab ---
  interface PrefabTemplate {
    objects: GameObjectData[];
    fileIdToObjectId: Map<number, string>;
    // Cibles de modifications par « guidSource:fileID » : les mods
    // d'objets de prefabs imbriqués portent le GUID du prefab imbriqué,
    // pas celui du prefab racine — sans cette clé ils étaient ignorés
    // et les objets imbriqués restaient à leur place par défaut.
    guidFileIdToObjectId: Map<string, string>;
    rootObjectId: string;
  }
  const templateCache = new Map<string, Promise<PrefabTemplate | null>>();
  const templateErrorByGuid = new Map<string, string>();
  const ignoredModsByGuid = new Map<string, number>();

  const quatToEulerDeg = (
    x: number, y: number, z: number, w: number,
  ): [number, number, number] => eulerDegFromQuatUnity([x, y, z, w]);

  const applyModifications = async (
    clones: GameObjectData[],
    fileIdToObjectId: Map<number, string>,
    guidFileIdToObjectId: Map<string, string>,
    rootObjectId: string,
    instance: UnityPrefabInstanceInfo,
  ): Promise<void> => {
    const byId = new Map(clones.map((o) => [o.id, o]));
    const quatByObject = new Map<string, [number, number, number, number]>();
    const rootish = /^(m_Name|m_IsActive|m_LocalPosition\.|m_LocalRotation\.|m_LocalScale\.)/;
    // Instance de modèle (FBX/OBJ/glTF) : les fileID cibles sont ceux
    // générés par le ModelImporter Unity, inconnus ici. Le transform de
    // racine part sur la racine synthétique ; un mod matériau/mesh part
    // sur l'unique objet à mesh quand il n'y en a qu'un.
    const meshClones = clones.filter((o) => o.meshAsset?.assetId);
    for (const mod of instance.modifications) {
      const targetId = (mod.targetGuid
        ? guidFileIdToObjectId.get(`${mod.targetGuid}:${mod.targetFileId}`)
        : undefined)
        ?? fileIdToObjectId.get(mod.targetFileId)
        ?? (rootish.test(mod.propertyPath) ? rootObjectId : undefined)
        ?? ((/^m_Materials\.Array\.data\[\d+\]$/.test(mod.propertyPath)
          || mod.propertyPath === "m_Mesh") && meshClones.length === 1
          ? meshClones[0]?.id : undefined);
      const target = targetId ? byId.get(targetId) : undefined;
      if (!target) {
        ignoredModsByGuid.set(
          instance.sourceGuid,
          (ignoredModsByGuid.get(instance.sourceGuid) ?? 0) + 1,
        );
        continue;
      }
      const axis = mod.propertyPath.endsWith(".x") ? 0
        : mod.propertyPath.endsWith(".y") ? 1
        : mod.propertyPath.endsWith(".z") ? 2 : -1;
      const value = Number(mod.value);
      if (mod.propertyPath === "m_Name" && mod.value) target.name = mod.value;
      else if (mod.propertyPath === "m_IsActive") target.active = mod.value !== "0";
      else if (mod.propertyPath === "m_TagString" && mod.value) target.tag = mod.value;
      else if (mod.propertyPath === "m_Layer" && Number.isFinite(value)) {
        target.layer = ["Default", "TransparentFX", "Ignore Raycast", "Water", "UI", "Player", "PlayerLocal", "Environment", "Pickup", "PickupNoEnvironment", "MirrorReflection", "Walkthrough", "Reserved1", "Reserved2"][value] ?? target.layer;
      } else if (mod.propertyPath.startsWith("m_LocalPosition.") && axis >= 0 && Number.isFinite(value)) {
        target.pos[axis as 0 | 1 | 2] = value;
      } else if (mod.propertyPath.startsWith("m_LocalScale.") && axis >= 0 && Number.isFinite(value)) {
        target.scale[axis as 0 | 1 | 2] = value;
      } else if (mod.propertyPath.startsWith("m_LocalRotation.") && Number.isFinite(value)) {
        const quat = quatByObject.get(target.id) ?? [0, 0, 0, 1];
        const a = mod.propertyPath.endsWith(".w") ? 3 : axis;
        if (a >= 0) quat[a as 0 | 1 | 2 | 3] = value;
        quatByObject.set(target.id, quat);
      } else if (/^m_Materials\.Array\.data\[(\d+)\]$/.test(mod.propertyPath)
        && mod.objectReference?.guid) {
        const slotIndex = Number(
          /^m_Materials\.Array\.data\[(\d+)\]$/.exec(mod.propertyPath)?.[1] ?? 0,
        );
        applyMaterialSlot(target, slotIndex, mod.objectReference.guid);
      } else if (mod.propertyPath === "m_Mesh" && mod.objectReference?.guid) {
        await resolveMeshObject(target, {
          fileId: mod.objectReference.fileId, guid: mod.objectReference.guid,
        }, false);
      } else if (mod.propertyPath === "m_Enabled") {
        // Activation de composant : sans effet sur le modèle d'objets.
      } else {
        ignoredModsByGuid.set(
          instance.sourceGuid,
          (ignoredModsByGuid.get(instance.sourceGuid) ?? 0) + 1,
        );
      }
    }
    for (const [objectId, quat] of quatByObject) {
      const target = byId.get(objectId);
      if (target) target.rot = quatToEulerDeg(quat[0], quat[1], quat[2], quat[3]);
    }
  };

  const processDetailed = async (
    detailed: UnityYamlDetailed,
    stack: string[],
  ): Promise<{
    stripped: Map<number, string>;
    guidFileIdToObjectId: Map<string, string>;
  }> => {
    const objects = detailed.scene.objects;
    const strippedResolved = new Map<number, string>();
    const guidFileIdToObjectId = new Map<string, string>();
    for (const instance of detailed.prefabInstances) {
      const placeholderIndex = objects.findIndex(
        (o) => o.id === instance.placeholderObjectId,
      );
      const placeholder = placeholderIndex >= 0 ? objects[placeholderIndex] : undefined;
      if (!placeholder) continue;
      if (stack.includes(instance.sourceGuid)) {
        importStats.prefabsUnresolved++;
        noteReason(unresolvedPrefabReasons, "prefab récursif (cycle) coupé");
        if (placeholder.meshAsset) {
          placeholder.meshAsset.unresolved = "prefab récursif (cycle) : placeholder conservé";
        }
        continue;
      }
      const template = await expandPrefabTemplate(instance.sourceGuid, stack);
      if (!template) {
        importStats.prefabsUnresolved++;
        const reason = templateErrorByGuid.get(instance.sourceGuid)
          ?? "source de prefab absente du zip";
        noteReason(unresolvedPrefabReasons, reason);
        if (placeholder.meshAsset) placeholder.meshAsset.unresolved = reason;
        continue;
      }
      // Clone du modèle déplié (ids frais, parents remappés).
      const idMap = new Map<string, string>();
      const clones = template.objects.map((o) => {
        const clone = structuredClone(o);
        clone.id = newId();
        idMap.set(o.id, clone.id);
        return clone;
      });
      for (const clone of clones) {
        if (clone.parentId) clone.parentId = idMap.get(clone.parentId) ?? null;
      }
      const cloneRootId = idMap.get(template.rootObjectId) ?? clones[0]?.id ?? "";
      const cloneRoot = clones.find((o) => o.id === cloneRootId);
      if (cloneRoot) cloneRoot.parentId = placeholder.parentId;
      const cloneFileIdMap = new Map<number, string>();
      for (const [fileId, objectId] of template.fileIdToObjectId) {
        const clonedId = idMap.get(objectId);
        if (clonedId) cloneFileIdMap.set(fileId, clonedId);
      }
      const cloneGuidFileIdMap = new Map<string, string>();
      for (const [key, objectId] of template.guidFileIdToObjectId) {
        const clonedId = idMap.get(objectId);
        if (clonedId) {
          cloneGuidFileIdMap.set(key, clonedId);
          guidFileIdToObjectId.set(key, clonedId);
        }
      }
      await applyModifications(
        clones, cloneFileIdMap, cloneGuidFileIdMap, cloneRootId, instance,
      );
      // Enfants ajoutés dans la scène sous le placeholder : rattachés
      // à la racine dépliée.
      for (const o of objects) {
        if (o.parentId === placeholder.id) o.parentId = cloneRootId;
      }
      objects.splice(placeholderIndex, 1, ...clones);
      for (const [strippedFileId, info] of detailed.strippedFileIdToPrefab) {
        if (info.prefabInstanceFileId !== instance.fileId) continue;
        const clonedId = (info.correspondingGuid
          ? cloneGuidFileIdMap.get(
            `${info.correspondingGuid}:${info.correspondingFileId}`,
          )
          : undefined)
          ?? cloneFileIdMap.get(info.correspondingFileId);
        if (clonedId) strippedResolved.set(strippedFileId, clonedId);
      }
      importStats.prefabsExpanded++;
    }
    // Enfants ajoutés sous un transform stripped : reparentés sur
    // l'objet déplié correspondant.
    for (const o of objects) {
      const father = detailed.fatherFileIdByObjectId.get(o.id);
      if (father && strippedResolved.has(father)) {
        o.parentId = strippedResolved.get(father) ?? o.parentId;
      }
    }
    // Meshes / terrains référencés par GUID.
    for (const [objectId, ref] of detailed.meshRefByObjectId) {
      const o = objects.find((candidate) => candidate.id === objectId);
      if (o && o.meshAsset && !o.meshAsset.assetId) {
        await resolveMeshObject(o, ref, false);
      }
    }
    for (const [objectId, ref] of detailed.terrainRefByObjectId) {
      const o = objects.find((candidate) => candidate.id === objectId);
      if (o && o.meshAsset && !o.meshAsset.assetId) {
        await resolveMeshObject(o, ref, true);
      }
    }
    normalizeVrcWorldObjects(objects);
    return { stripped: strippedResolved, guidFileIdToObjectId };
  };

  const expandPrefabTemplate = (
    guid: string,
    stack: string[],
  ): Promise<PrefabTemplate | null> => {
    const cached = templateCache.get(guid);
    if (cached) return cached;
    const promise = (async (): Promise<PrefabTemplate | null> => {
      const path = pathByGuid.get(guid);
      const entry = path ? byPath.get(path) : undefined;
      if (!path || !entry) {
        templateErrorByGuid.set(
          guid,
          "source de prefab absente du zip (package SDK non inclus ? placeholder au nom/transform de l'instance)",
        );
        return null;
      }
      const ext = extOf(path);
      if (ext === "prefab") {
        const text = await readText(entry);
        if (!text.startsWith("%YAML")) {
          templateErrorByGuid.set(guid, `prefab binaire « ${baseName(path)} » (Force Text requis dans Unity)`);
          return null;
        }
        await recordSource(guid, path, new TextEncoder().encode(text));
        let detailed: UnityYamlDetailed;
        try {
          detailed = parseUnityYamlDetailed(text, baseName(path), {
            materialsByGuid, scriptIdByGuid, scriptIdByFileName,
            sourceNameByGuid, prefabExpansionPlanned: true,
            onWarning: (message) => warnings.push(`${baseName(path)} : ${message}`),
          });
        } catch (err) {
          templateErrorByGuid.set(
            guid,
            `prefab « ${baseName(path)} » illisible : ${err instanceof Error ? err.message : String(err)}`,
          );
          return null;
        }
        const processed = await processDetailed(detailed, [...stack, guid]);
        const objects = detailed.scene.objects;
        const root = objects.find((o) => o.parentId === null) ?? objects[0];
        if (!root) {
          templateErrorByGuid.set(guid, `prefab « ${baseName(path)} » vide`);
          return null;
        }
        const fileIdToObjectId = new Map<number, string>([
          ...detailed.goFileIdToObjectId,
          ...detailed.transformFileIdToObjectId,
          ...detailed.componentFileIdToObjectId,
          ...processed.stripped,
        ]);
        const guidFileIdToObjectId = new Map<string, string>(
          processed.guidFileIdToObjectId,
        );
        for (const [fileId, objectId] of fileIdToObjectId) {
          guidFileIdToObjectId.set(`${guid}:${fileId}`, objectId);
        }
        return {
          objects, fileIdToObjectId, guidFileIdToObjectId,
          rootObjectId: root.id,
        };
      }
      if (["fbx", "obj", "gltf", "glb"].includes(ext)) {
        // Prefab de modèle : Unity crée une racine d'instance identité
        // au-dessus des nœuds du fichier 3D ; les modifications de
        // l'instance (position/rotation/échelle) s'appliquent à cette
        // racine, pas au nœud racine du modèle (qui porte souvent la
        // pré-rotation d'axe Blender). Sans racine synthétique, le
        // transform d'instance écrasait celui du modèle : objets très
        // loin de leur emplacement.
        const model = await loadModel(guid);
        if (!model) {
          templateErrorByGuid.set(
            guid, modelErrorByGuid.get(guid) ?? "modèle illisible",
          );
          return null;
        }
        const templateScene: SceneData = { name: baseName(path), objects: [], scripts: [] };
        const root = makeObject("empty", templateScene);
        root.name = stripExt(baseName(path));
        const objects: GameObjectData[] = [root];
        for (const node of model.nodes) {
          const o = makeObject(node.geometryIndex >= 0 ? "cube" : "empty", templateScene);
          o.name = node.name;
          o.pos = [...node.pos];
          o.rot = [...node.rotDeg];
          o.scale = [...node.scale];
          const picked = node.geometryIndex >= 0
            ? model.geometries[node.geometryIndex] : undefined;
          if (picked) {
            const assetId = `mesh:${guid}:${picked.name}`;
            if (!importedAssets.has(assetId)) {
              importedAssets.set(assetId, meshRecord(
                assetId, picked.name, relProjectPath(path), guid, picked.geometry,
              ));
            }
            o.meshAsset = {
              assetId, name: picked.name, sourcePath: relProjectPath(path),
              sourceGuid: guid, sourceFileId: 0,
              boundsMin: picked.geometry.boundsMin,
              boundsMax: picked.geometry.boundsMax,
              triangleCount: picked.geometry.triangleCount,
            };
            importStats.meshesResolved++;
            // Matériaux embarqués du modèle + textures du zip : les
            // .mat qu'Unity crée à l'import du modèle.
            if (node.materialIndices?.length) {
              applyEmbeddedSlots(
                o,
                await embeddedMaterialSlots(model, node.materialIndices, path),
              );
            }
          }
          objects.push(o);
        }
        model.nodes.forEach((node, i) => {
          const o = objects[i + 1];
          if (o) {
            o.parentId = node.parentIndex >= 0
              ? objects[node.parentIndex + 1]?.id ?? root.id
              : root.id;
          }
        });
        return {
          objects,
          fileIdToObjectId: new Map(),
          guidFileIdToObjectId: new Map(),
          rootObjectId: root.id,
        };
      }
      templateErrorByGuid.set(
        guid, `source de prefab au format .${ext} non pris en charge (« ${baseName(path)} »)`,
      );
      return null;
    })();
    templateCache.set(guid, promise);
    return promise;
  };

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
    let detailed: UnityYamlDetailed;
    try {
      detailed = parseUnityYamlDetailed(sceneText, baseName(chosen.path), {
        materialsByGuid,
        scriptIdByGuid,
        scriptIdByFileName,
        sourceNameByGuid,
        prefabExpansionPlanned: true,
        onWarning: (message) => warnings.push(message),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      fail(`Scène « ${chosen.path} » refusée : ${msg} Le projet courant n'a pas été touché.`, `scène=${chosen.path}`);
    }
    scene = detailed.scene;
    // Dépliage des prefabs + résolution meshes/terrains par GUID
    // (loader : phase analyse, fichiers extraits au fil de l'eau).
    onProgress?.({
      phase: "analyse",
      message: "Dépliage des prefabs et chargement des modèles 3D…",
      doneBytes, totalBytes, doneFiles, totalFiles,
    });
    await yieldToUi();
    await processDetailed(detailed, []);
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
    // Meshes/textures importés : géométries relues depuis les fichiers
    // source réinclus dans le zip (autre navigateur, IndexedDB vide).
    for (const o of scene.objects) {
      if (o.meshAsset?.sourceGuid && !o.meshAsset.assetId) {
        await resolveMeshObject(o, {
          fileId: o.meshAsset.sourceFileId, guid: o.meshAsset.sourceGuid,
        }, false, o.meshAsset.name);
      } else if (o.meshAsset?.sourceGuid) {
        // Géométrie déjà référencée par le JSON exact : recharger
        // l'asset depuis la source réincluse si le zip la contient.
        await resolveMeshObject(o, {
          fileId: o.meshAsset.sourceFileId, guid: o.meshAsset.sourceGuid,
        }, false, o.meshAsset.name);
      }
    }
    // Toutes les textures de tous les slots + .mat sources.
    for (const guid of collectImportedSourceGuids(scene)) {
      if (pathByGuid.has(guid)) await resolveTexture(guid);
    }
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
          sourceNameByGuid, prefabExpansionPlanned: true,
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

  // Bilan honnête de la résolution d'assets (ADR-0038) : ce qui est
  // chargé, ce qui reste en placeholder et pourquoi.
  if (importStats.prefabsUnresolved > 0) {
    const reasons = [...unresolvedPrefabReasons.entries()]
      .map(([reason, count]) => `${count}× ${reason}`).join(" ; ");
    warnings.push(
      `${importStats.prefabsUnresolved} instance(s) de prefab non dépliée(s), placeholder visible au nom/transform de l'instance : ${reasons}.`,
    );
  }
  if (importStats.meshesUnresolved > 0) {
    const reasons = [...unresolvedMeshReasons.entries()]
      .slice(0, 6)
      .map(([reason, count]) => `${count}× ${reason}`).join(" ; ");
    warnings.push(
      `${importStats.meshesUnresolved} mesh(es) non résolu(s), placeholder à l'échelle des bounds quand ils sont connus : ${reasons}.`,
    );
  }
  const ignoredMods = [...ignoredModsByGuid.values()].reduce((a, b) => a + b, 0);
  if (ignoredMods > 0) {
    warnings.push(
      `${ignoredMods} modification(s) d'instance de prefab non appliquée(s) (propriétés de composants non modélisées : champs de scripts, références d'objets…) : les valeurs du prefab source sont conservées, vérifie dans Unity.`,
    );
  }
  // Sources de tout ce que la scène utilise (textures de tous les
  // slots, .mat d'origine, meshes, couches terrain) : export fidèle.
  for (const guid of collectImportedSourceGuids(scene)) {
    const path = pathByGuid.get(guid);
    const entry = path ? byPath.get(path) : undefined;
    if (path && entry && !importedAssets.has(`src:${guid}`)) {
      await recordSource(guid, path, await readBytes(entry));
    }
  }
  if (unresolvedTextureReasons.size > 0) {
    const reasons = [...unresolvedTextureReasons.entries()]
      .slice(0, 6)
      .map(([reason, count]) => `${count}× ${reason}`).join(" ; ");
    warnings.push(
      `Textures non affichées dans l'aperçu (couleur du matériau conservée, fichiers d'origine réinclus à l'export quand ils sont dans le zip) : ${reasons}.`,
    );
  }
  if (importedAssets.size > 0) {
    warnings.push(
      `${importedAssets.size} asset(s) importé(s) conservé(s) dans ce navigateur (IndexedDB : géométries, textures, fichiers d'origine) : rouvrir le projet solo ne demandera pas le zip, et l'export réinclura les fichiers d'origine. En room, les autres créateurs verront des placeholders à la bonne échelle tant qu'ils n'auront pas importé le même projet.`,
    );
  }
  // Assets non référencés/non importés : comptés, jamais perdus en silence.
  const importedSourcePaths = new Set(
    [...importedAssets.values()]
      .filter((a) => a.kind === "source")
      .map((a) => a.sourcePath),
  );
  const ignored = entries.filter((e) => inProject(e)
    && /\.(png|jpe?g|tga|psd|fbx|obj|blend|wav|mp3|ogg|mp4|anim|controller|overridecontroller|ttf|otf|compute|rendertexture|lighting|exr|hdr)$/i.test(e.path)
    && !importedSourcePaths.has(relProjectPath(e.path)));
  if (ignored.length) {
    warnings.push(
      `${ignored.length} asset(s) du zip non chargé(s) dans l'éditeur (audio, animations, modèles/textures non référencés par la scène…) : ils restent dans ton projet Unity d'origine. Exemples : ${ignored.slice(0, 5).map((e) => baseName(e.path)).join(", ")}${ignored.length > 5 ? "…" : ""}.`,
    );
  }

  onProgress?.({
    phase: "analyse",
    message: "Projet lu, préparation du résumé…",
    doneBytes: totalBytes, totalBytes, doneFiles, totalFiles,
  });
  const attachedScriptCount = scene.objects.filter((o) => o.scriptId).length;
  const summary = `Projet « ${projectName} » : scène ${chosen.path}, ${scene.objects.length} GameObjects, `
    + `${importStats.prefabsExpanded} instance(s) de prefab dépliée(s)`
    + `${importStats.prefabsUnresolved ? ` (${importStats.prefabsUnresolved} en placeholder)` : ""}, `
    + `${importStats.meshesResolved} mesh(es) chargé(s)`
    + `${importStats.meshesUnresolved ? ` (${importStats.meshesUnresolved} non résolu(s))` : ""}`
    + `${importStats.terrains ? `, ${importStats.terrains} terrain(s)` : ""}`
    + `${importStats.textures ? `, ${importStats.textures} texture(s)` : ""}, `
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
    assets: [...importedAssets.values()],
    warnings,
    summary,
  };
}
