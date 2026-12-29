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
  UNITY_CLASS_TO_COMPONENT, UNITY_FIELD_ALIASES, VRC_COMPONENT_CATALOG,
  applyFloorSkinIfLegacyDefault, cleanProjectName, guidFrom, makeObject,
  materialNameForSlot, newId, normalizeVrc, objectMaterialSlots,
  collectImportedSourceGuids, layoutRectTransforms, normalizeVrcWorldObjects,
  parseSceneJson, parseUnityYaml, parseUnityYamlDetailed,
  prefabRootModificationTargets, setVrcComponentEnabled,
  type GameObjectData, type ProjectPrefab, type SceneData,
  type UnityPrefabInstanceInfo, type UnityYamlDetailed,
} from "./model";
import {
  decodePsd, decodeTga, encodeBmp32, inflateFbxArrays,
  objMaterialLibraryName, parseFbx, parseGltf, parseObj,
  parseTerrainDataYaml, parseUnityMeshAssetYaml,
  parseUnityRenderTextureYaml, parseUnityTextureAssetYaml, pickGeometry,
  scaleImportedModel, unityMeshAssetBounds,
  type ImportedModel,
} from "./importedAssets";
import { eulerDegFromQuatUnity, quatFromEulerDegUnity } from "./unityTransform";
import { decodeUnityMeshYaml } from "./unityMesh";
import { unityMaterialRgbToSrgbHex } from "./colorSpace";
import { decodeUnityYamlScalar } from "./unityYaml";
import { formatWorldPositionsDiagnostic } from "./hierarchy";
import {
  meshRecord, type StoredImportedAsset,
} from "./importedAssetStore";
import type { ScriptAsset } from "./udon";
import { DEFAULT_GROUND_TEXTURE_FILE, DEFAULT_GROUND_TEXTURE_ID } from "./groundTexture";
import { APP_VERSION, IMPORTER_VERSION } from "./importMeta";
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
  /** Diagnostic ADR-0043 : positions monde Unity calculées, une ligne
   * par objet (chemin Hierarchy), téléchargeable depuis le rapport
   * d'import pour comparer avec Unity et chiffrer les écarts. */
  worldPositionsText: string;
}

// Table CP437 (octets 0x80-0xFF) : encodage historique des noms
// d'entrées zip quand le flag UTF-8 (bit 11) est absent — les zips
// créés par de vieux outils Windows y écrivent « Vallée » en
// 0x82 pour le é. Décoder ces noms en UTF-8 donnait des caractères
// de remplacement / noms de scène cassés (ADR-0044).
const CP437_HIGH = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";

/**
 * Décode le nom d'une entrée zip : champ extra 0x7075 (nom Unicode,
 * prioritaire), sinon UTF-8 si le flag bit 11 est posé, sinon UTF-8
 * strict quand les octets le sont vraiment (outils qui oublient le
 * flag), sinon CP437 (spécification ZIP).
 */
export function decodeZipEntryName(
  nameBytes: Uint8Array,
  flags: number,
  extraBytes?: Uint8Array,
): string {
  if (extraBytes) {
    let pos = 0;
    while (pos + 4 <= extraBytes.length) {
      const headerId = (extraBytes[pos] ?? 0) | ((extraBytes[pos + 1] ?? 0) << 8);
      const fieldSize = (extraBytes[pos + 2] ?? 0) | ((extraBytes[pos + 3] ?? 0) << 8);
      const fieldStart = pos + 4;
      if (fieldStart + fieldSize > extraBytes.length) break;
      // 0x7075 : version (1 octet) + CRC32 du nom d'origine (4) + nom UTF-8.
      if (headerId === 0x7075 && fieldSize > 5) {
        try {
          return new TextDecoder("utf-8", { fatal: true })
            .decode(extraBytes.subarray(fieldStart + 5, fieldStart + fieldSize));
        } catch { /* champ illisible : repli sur le nom principal */ }
      }
      pos = fieldStart + fieldSize;
    }
  }
  if (flags & 0x800) return new TextDecoder("utf-8").decode(nameBytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(nameBytes);
  } catch {
    return [...nameBytes].map((byte) =>
      byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH[byte - 0x80] ?? "?",
    ).join("");
  }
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
      const path = decodeZipEntryName(
        buffer.subarray(pos + 46, pos + 46 + nameLen),
        flags,
        buffer.subarray(pos + 46 + nameLen, pos + 46 + nameLen + extraLen),
      ).replace(/\\/g, "/");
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
  // Couleurs .mat fournies en sRGB par Unity, même en projet
  // Linear (doc Unity : converties en linéaire seulement pour le
  // shader) : lues telles quelles en hex sRGB de l'éditeur
  // (ADR-0056, corrige l'ADR-0054 qui les convertissait
  // linéaire -> sRGB et délavait boutons/supports/chemin/
  // cercles de la vallée : #819b8e/#aa8b76/#c4aa8b/#d3cac0 au
  // lieu de #385445/#66422e/#8c6642/#a69687). L'export d'un
  // .mat régénéré réécrit les canaux sRGB tels quels (model.ts).
  const rgb = (c: [number, number, number, number]) =>
    unityMaterialRgbToSrgbHex(c[0], c[1], c[2]);
  const baseColor = colors.get("_Color") ?? colors.get("_BaseColor")
    ?? colors.get("_TintColor") ?? colors.get("_MainColor")
    ?? colors.get("_Tint") ?? colors.get("_AlbedoColor")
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
      material.emissionColor = unityMaterialRgbToSrgbHex(
        emission[0] / intensity, emission[1] / intensity,
        emission[2] / intensity,
      );
    }
  }
  const cutoff = floats.get("_Cutoff") ?? floats.get("_AlphaClipThreshold");
  if (cutoff !== undefined) material.cutoff = Math.max(0, Math.min(1, cutoff));
  const bumpScale = floats.get("_BumpScale") ?? floats.get("_NormalScale");
  if (bumpScale !== undefined) material.normalScale = bumpScale;
  if (floats.get("_Cull") === 0) material.doubleSided = true;
  // Mots-clés actifs seulement : m_ValidKeywords (m_InvalidKeywords
  // liste les mots-clés REFUSÉS par le shader — les compter rendait
  // transparent un matériau opaque, ou l'inverse selon le cas).
  const keywords = new Set<string>();
  const validBlock = /^ {2}m_ValidKeywords:\s*\n((?: {2}- _[A-Z0-9_]+\s*\n?)+)/m
    .exec(text)?.[1] ?? "";
  for (const m of validBlock.matchAll(/- (_[A-Z0-9_]+)/g)) {
    keywords.add(m[1] ?? "");
  }
  // Ancien format Unity : m_ShaderKeywords: _ALPHABLEND_ON _EMISSION
  // sur une seule ligne (matériaux créés avant m_ValidKeywords) —
  // sans lui, un matériau transparent/invisible redevenait opaque
  // blanc dans l'aperçu (ADR-0051).
  for (const m of text.matchAll(/^ {2}m_ShaderKeywords:[ \t]*(.*)$/gm)) {
    for (const kw of (m[1] ?? "").split(/\s+/)) {
      if (/^_[A-Z0-9_]+$/.test(kw)) keywords.add(kw);
    }
  }
  // _Mode (Standard Built-in) : 0 opaque, 1 cutout, 2 fade,
  // 3 transparent. _Surface (URP) : 0 opaque, 1 transparent — les
  // confondre rendait un transparent URP en cutout (alpha ignoré,
  // blanc opaque, ADR-0052). _AlphaClip (URP) = 1 : cutout.
  const mode = floats.get("_Mode");
  const surface = floats.get("_Surface");
  if (keywords.has("_ALPHATEST_ON") || mode === 1
    || floats.get("_AlphaClip") === 1) material.renderMode = "cutout";
  else if (keywords.has("_ALPHABLEND_ON") || mode === 2) material.renderMode = "fade";
  else if (keywords.has("_ALPHAPREMULTIPLY_ON") || mode === 3
    || (mode === undefined && surface === 1)) {
    material.renderMode = "transparent";
  } else if (mode === 0 || surface === 0) material.renderMode = "opaque";
  // Blend explicite du .mat (Standard réglé à la main, shaders
  // VRChat/Poiyomi, Legacy Transparent) : _SrcBlend/_DstBlend en
  // enum BlendMode Unity (SrcAlpha=5, One=1, OneMinusSrcAlpha=10).
  // SrcAlpha/OneMinusSrcAlpha ou One/OneMinusSrcAlpha = alpha
  // blending même sans _Mode ni mot-clé ni queue personnalisée
  // (m_CustomRenderQueue: -1 = queue du shader, ADR-0052).
  if (!material.renderMode || material.renderMode === "opaque") {
    const src = floats.get("_SrcBlend");
    const dst = floats.get("_DstBlend");
    if ((src === 5 || src === 1) && dst === 10) {
      material.renderMode = src === 1 ? "transparent" : "fade";
    } else if (src === 5 && dst === 1) {
      material.renderMode = "transparent";
    }
  }
  // File de rendu personnalisée (shaders Legacy/Transparent, VRChat
  // Mobile…) : queue >= 3000 = transparent dans Unity même sans
  // _Mode ni mot-clé ; 2450 = alpha-test. Sans ça, l'alpha de la
  // texture/couleur était ignoré et l'invisible devenait blanc.
  const renderQueue = Number(
    /^ {2}m_CustomRenderQueue: (-?\d+)\s*$/m.exec(text)?.[1] ?? -1,
  );
  if (!material.renderMode && renderQueue >= 3000) {
    material.renderMode = "transparent";
  } else if (!material.renderMode && renderQueue >= 2450 && renderQueue < 3000) {
    material.renderMode = "cutout";
  }
  if (material.renderMode === "cutout" && material.cutoff === undefined) {
    material.cutoff = 0.5;
  }
  // Alpha porté par un float dédié (_Alpha/_Opacity, shaders
  // custom/VRChat) plutôt que par _Color.a.
  const alphaFloat = floats.get("_Alpha") ?? floats.get("_Opacity");
  if (alphaFloat !== undefined && Number.isFinite(alphaFloat)) {
    material.opacity = Math.min(
      material.opacity ?? 1, Math.max(0, Math.min(1, alphaFloat)),
    );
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
    "_Diffuse", "_ColorMap", "_Tex", "_MainTexture", "_DiffuseTexture",
    "_AlbedoTexture", "_BaseTexture", "_Texture", "_DiffuseTex",
    "_Albedo", "_BaseTex", "_MainAlbedoMap", "_ColorTex", "_ColorTexture",
  ];
  const NORMAL_PROPS = ["_BumpMap", "_NormalMap", "_DetailNormalMap"];
  const EMISSION_PROPS = ["_EmissionMap", "_EmissiveMap", "_EmissionTex"];
  const pickSlot = (props: string[]): TexSlot | undefined =>
    props.map((prop) => texSlots.find((s) => s.property === prop && s.guid))
      .find((s) => s !== undefined)
    ?? props.map((prop) => texSlots.find((s) => s.property === prop))
      .find((s) => s !== undefined);
  let albedo = pickSlot(ALBEDO_PROPS);
  if (!albedo?.guid) {
    // ShaderGraph / shader custom : référence albédo au nom libre
    // (_Texture2D_…, _Bois…). Un slot texture GUIDé inconnu dont le
    // nom évoque l'albédo, ou l'unique slot GUIDé du matériau, est
    // l'albédo — sinon la texture bois restait dans les slots
    // « extra » et l'aperçu rendait la couleur blanche (ADR-0051).
    const knownNonAlbedo = new Set([...NORMAL_PROPS, ...EMISSION_PROPS]);
    const unknownGuided = texSlots.filter(
      (s) => s.guid && !knownNonAlbedo.has(s.property)
        && !/normal|bump|emission|mask|metal|rough|smooth|occlusion|height|specular/i
          .test(s.property),
    );
    albedo = unknownGuided.find(
      (s) => /tex|map|color|albedo|diffuse|base/i.test(s.property),
    ) ?? (unknownGuided.length === 1 ? unknownGuided[0] : undefined)
      ?? albedo;
  }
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
  // Shader custom du zip : sa transparence vit dans le ShaderLab
  // (Tags RenderType/Queue, Blend, ZWrite, Cull), pas dans le .mat
  // (m_CustomRenderQueue: -1, aucun _Mode) — sans la relire, un
  // support transparent custom (TunnelOverlay de la vallée :
  // RenderType=Transparent, Blend SrcAlpha OneMinusSrcAlpha,
  // ZWrite Off, _Color.a piloté) rendait blanc opaque (ADR-0052).
  // Shader custom lisant les couleurs de sommets (entrée COLOR du
  // ShaderLab, ex. Nicovers06/VertexColorLit de la statue Iron Man) :
  // l'aperçu doit multiplier par l'attribut couleur de la géométrie,
  // sinon statue/socles rendent le gris #cccccc du diffuse FBX
  // (ADR-0055). Le .mat d'origine reste réinclus tel quel à l'export.
  if (custom && /:\s*COLOR\b|COLOR0\b|vertex\s*:\s*color/i.test(custom.code)) {
    material.vertexColors = true;
  }
  if (custom && (!material.renderMode || material.renderMode === "opaque")) {
    const code = custom.code;
    if (/RenderType\s*=\s*"?TransparentCutout/i.test(code)
      || /Queue\s*=\s*"?AlphaTest/i.test(code)) {
      material.renderMode = "cutout";
      if (material.cutoff === undefined) material.cutoff = 0.5;
    } else if (/RenderType\s*=\s*"?Transparent/i.test(code)
      || /Queue\s*=\s*"?(Transparent|Overlay)/i.test(code)
      || /Blend\s+(SrcAlpha|One)\s+OneMinusSrcAlpha/i.test(code)
      || /Blend\s+SrcAlpha\s+One\b/i.test(code)) {
      material.renderMode = "transparent";
    }
    if (/^\s*Cull\s+Off\b/im.test(code)) material.doubleSided = true;
  }
  const gloss = floats.get("_Glossiness") ?? floats.get("_Smoothness");
  const metallic = floats.get("_Metallic");
  // URP/HDRP : l'albédo est _BaseMap et sa teinte/alpha _BaseColor
  // (_Color y est un héritage souvent blanc opaque) — relire
  // _Color d'abord rendait l'invisible blanc et déteignait le bois.
  const effectiveColor = albedo
    && ["_BaseMap", "_BaseColorMap", "_BaseTexture", "_BaseTex"]
      .includes(albedo.property)
    && colors.get("_BaseColor")
    ? colors.get("_BaseColor") ?? baseColor
    : baseColor;
  if (effectiveColor !== baseColor) {
    material.opacity = Math.min(
      material.opacity ?? 1,
      Math.max(0, Math.min(1, effectiveColor[3])),
    );
  }
  return {
    color: rgb(effectiveColor),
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
    terrains: 0, textures: 0, embeddedMeshes: 0,
  };
  const unresolvedMeshReasons = new Map<string, number>();
  // Meshes embarqués décodés (ADR-0054) : information, pas un échec.
  const embeddedMeshReasons = new Map<string, number>();
  // Supports FBX sans matériau rendus invisibles (ADR-0052) :
  // information, pas un échec — ligne dédiée du rapport.
  const invisibleSupportReasons = new Map<string, number>();
  const unresolvedPrefabReasons = new Map<string, number>();
  // Noms d'exemple par raison (rapport regroupé mais concret : on sait
  // QUELS objets/assets manquent, sans 41 lignes).
  const reasonExamples = new Map<string, string[]>();
  const noteReason = (
    map: Map<string, number>, reason: string, example?: string,
  ): void => {
    map.set(reason, (map.get(reason) ?? 0) + 1);
    if (example) {
      const list = reasonExamples.get(reason) ?? [];
      if (!list.includes(example) && list.length < 24) list.push(example);
      reasonExamples.set(reason, list);
    }
  };
  const examplesText = (reason: string, max = 8): string => {
    const list = reasonExamples.get(reason) ?? [];
    if (!list.length) return "";
    return ` (${list.slice(0, max).join(", ")}${list.length > max ? `, …` : ""})`;
  };
  // Composants MonoBehaviour non modélisés, regroupés scène + prefabs
  // en un seul avertissement compté par nom lisible (ADR-0040).
  const unrecognizedComponents = new Map<string, number>();
  const collectUnrecognized = (counts: Map<string, number>): void => {
    for (const [name, count] of counts) {
      unrecognizedComponents.set(
        name, (unrecognizedComponents.get(name) ?? 0) + count,
      );
    }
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
  const textureInfoReasons = new Map<string, number>();
  /** Damier magenta/gris explicite (RenderTexture : contenu généré au runtime). */
  const placeholderTextureBytes = (width: number, height: number): Uint8Array => {
    const w = Math.max(16, Math.min(512, width));
    const h = Math.max(16, Math.min(512, Math.round(w * height / Math.max(1, width))));
    const rgba = new Uint8Array(w * h * 4);
    const cell = Math.max(8, Math.floor(w / 8));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const magenta = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
        rgba[o] = magenta ? 217 : 64;
        rgba[o + 1] = magenta ? 70 : 64;
        rgba[o + 2] = magenta ? 190 : 72;
        rgba[o + 3] = 255;
      }
    }
    return encodeBmp32({ width: w, height: h, rgba });
  };
  /**
   * Résout une texture par GUID comme Unity : fichier du zip, réglages
   * TextureImporter du .meta (sRGB, wrap, filtre, aniso, type), décodage
   * PNG/JPG/WebP/GIF/BMP par le navigateur, TGA/PSD et Texture2D .asset
   * (non compressé + DXT1/DXT5) par nos décodeurs, RenderTexture en
   * placeholder damier explicite (contenu généré au runtime), Sprite
   * .asset via sa texture atlas. Source d'origine toujours conservée.
   */
  const resolveTexture = async (
    guid: string, contextName = "",
  ): Promise<boolean> => {
    const id = `tex:${guid}`;
    if (importedAssets.has(id)) return true;
    const path = pathByGuid.get(guid);
    const entry = path ? byPath.get(path) : undefined;
    if (!path || !entry) {
      noteReason(
        unresolvedTextureReasons,
        "texture référencée absente du zip (package non inclus ?)",
        contextName
          ? `${contextName} (GUID …${guid.slice(-6)})`
          : `GUID …${guid.slice(-6)}`,
      );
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
          `texture .${ext} non décodée`,
          `${baseName(path)} : ${err instanceof Error ? err.message : String(err)}`,
        );
        return false;
      }
    }
    if (ext === "asset" || ext === "rendertexture") {
      const text = new TextDecoder().decode(bytes);
      const renderTexture = parseUnityRenderTextureYaml(text, baseName(path));
      if (renderTexture) {
        previewBytes = placeholderTextureBytes(
          renderTexture.width, renderTexture.height,
        );
        mime = "image/bmp";
        noteReason(
          textureInfoReasons,
          "RenderTexture affichée en placeholder damier (contenu généré au runtime dans Unity : caméra/miroir/écran, rien à décoder dans le zip)",
          `${renderTexture.name} ${renderTexture.width}×${renderTexture.height}`,
        );
      } else if (/^Sprite:/m.test(text)) {
        // Sprite .asset : aperçu = texture atlas référencée (le
        // découpage exact du sprite reste dans Unity).
        const atlasGuid = /m_Texture: \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(text)?.[1]?.toLowerCase();
        if (atlasGuid && atlasGuid !== guid && await resolveTexture(atlasGuid, baseName(path))) {
          const atlas = importedAssets.get(`tex:${atlasGuid}`);
          if (atlas) {
            importedAssets.set(id, {
              ...atlas, id, name: baseName(path),
              sourcePath: relProjectPath(path), sourceGuid: guid,
            });
            importStats.textures++;
            noteReason(
              textureInfoReasons,
              "Sprite .asset affiché via sa texture atlas entière (découpage du sprite conservé pour Unity)",
              baseName(path),
            );
            return true;
          }
        }
        noteReason(
          unresolvedTextureReasons,
          "Sprite .asset dont la texture atlas est absente du zip",
          baseName(path),
        );
        return false;
      } else {
        try {
          previewBytes = encodeBmp32(
            parseUnityTextureAssetYaml(text, baseName(path)),
          );
          mime = "image/bmp";
        } catch (err) {
          noteReason(
            unresolvedTextureReasons,
            "texture .asset non décodée",
            err instanceof Error ? err.message : String(err),
          );
          return false;
        }
      }
    }
    if (!mime) {
      noteReason(
        unresolvedTextureReasons,
        `texture .${ext} non décodée dans le navigateur (aperçu couleur, source conservée à l'export)`,
        baseName(path),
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
  // Couleur quasi blanche : sans texture, l'aperçu serait le blanc
  // silencieux signalé (bois devenu blanc) — placeholder orange
  // nommé à la place. Couleur franche : elle reste affichée, la
  // raison est dans le rapport [Textures] (ADR-0051).
  const isWhiteish = (hex: string): boolean => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return false;
    const v = parseInt(m[1] ?? "ffffff", 16);
    return ((v >> 16) & 255) >= 242 && ((v >> 8) & 255) >= 242
      && (v & 255) >= 242;
  };
  // Textures des matériaux : tous les slots résolus par GUID.
  for (const material of materialsByGuid.values()) {
    const resolvedByGuid = new Map<string, boolean>();
    for (const guid of material.textureGuids) {
      resolvedByGuid.set(
        guid, await resolveTexture(guid, `matériau « ${material.name} »`),
      );
    }
    const m = material.material;
    if (material.albedoGuid && !m.textureId) {
      m.textureId = `imported:tex:${material.albedoGuid}`;
      m.textureName = textureNameByGuid.get(material.albedoGuid) ?? "";
      if (resolvedByGuid.get(material.albedoGuid) === false
        && isWhiteish(material.color)) {
        m.unresolved = `texture albédo du matériau « ${material.name} » absente du zip ou non décodée (GUID …${material.albedoGuid.slice(-6)}) — placeholder orange dans l'aperçu au lieu du blanc, référence conservée pour Unity`;
      }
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
    // Références FBX/OBJ/glTF : relatives, absolues Windows
    // (C:\Users\…\Textures\bois.png), avec ../, encodées URI, ou vers
    // le dossier média <modèle>.fbm qu'Unity extrait à l'import FBX.
    let cleanRef = ref.replace(/\\/g, "/");
    try { cleanRef = decodeURIComponent(cleanRef); } catch { /* brut */ }
    cleanRef = cleanRef.replace(/^[a-zA-Z]:\//, "/").replace(/^\.\//, "");
    const modelDir = modelPath.slice(0, modelPath.length - baseName(modelPath).length);
    const searchable = entries.filter(
      (e) => !/(^|\/)(Library|Temp|obj)\//i.test(e.path),
    );
    const byPathLower = new Map(
      searchable.map((e) => [e.path.toLowerCase(), e]),
    );
    const findPath = (candidate: string): ZipEntry | undefined =>
      byPath.get(candidate) ?? byPathLower.get(candidate.toLowerCase());
    // Chemin relatif résolu segment par segment (../ compris).
    const resolveRelative = (baseDir: string, rel: string): string => {
      const parts = (rel.startsWith("/") ? [] : baseDir.split("/").filter(Boolean));
      for (const seg of rel.split("/")) {
        if (!seg || seg === ".") continue;
        if (seg === "..") parts.pop();
        else parts.push(seg);
      }
      return parts.join("/");
    };
    let entry = [
      resolveRelative(modelDir, cleanRef),
      resolveRelative(root ? `${root}/` : "", cleanRef),
      cleanRef.replace(/^\//, ""),
      `${modelDir}${baseName(cleanRef)}`,
    ].map(findPath).find((e) => e !== undefined);
    if (!entry) {
      // Suffixe de chemin le plus long : « Textures/bois.png » retrouvé
      // n'importe où dans le zip (Assets, Packages, dossier .fbm…),
      // insensible à la casse, préférence au voisinage du modèle.
      const segments = cleanRef.split("/").filter(Boolean);
      for (let take = segments.length; take >= 1 && !entry; take--) {
        const suffix = `/${segments.slice(-take).join("/")}`.toLowerCase();
        const matches = searchable.filter(
          (e) => `/${e.path}`.toLowerCase().endsWith(suffix),
        );
        entry = matches.find((e) => e.path.startsWith(modelDir))
          ?? matches.sort((a, b) => a.path.length - b.path.length)[0];
      }
    }
    if (!entry && /\.fbm$/i.test(cleanRef)) {
      // Référence au dossier média lui-même (« vallee.fbm ») : Unity y
      // extrait les textures embarquées du FBX. S'il est dans le zip,
      // on prend son image unique (ou la première, signalée) ; sinon
      // les octets embarqués du FBX ont déjà été utilisés en amont.
      const folder = baseName(cleanRef).toLowerCase();
      const images = searchable.filter((e) =>
        e.path.toLowerCase().includes(`/${folder}/`)
        && /\.(png|jpe?g|webp|gif|bmp|tga|psd)$/i.test(e.path));
      entry = images.find((e) => e.path.startsWith(modelDir)) ?? images[0];
      if (entry && images.length > 1) {
        noteReason(
          textureInfoReasons,
          "dossier média .fbm référencé sans nom de fichier : première image du dossier utilisée pour l'aperçu",
          `${baseName(cleanRef)} -> ${baseName(entry.path)} (${images.length} images)`,
        );
      }
    }
    if (!entry) {
      const isFbm = /\.fbm(\/|$)/i.test(cleanRef);
      noteReason(
        unresolvedTextureReasons,
        isFbm
          ? "texture de modèle dans un dossier .fbm absent du zip (média embarqué du FBX non retrouvé : réexporte le modèle avec ses textures, ou ajoute le dossier .fbm au zip)"
          : "texture de modèle introuvable dans le zip (cherchée à côté du modèle, par suffixe de chemin et par nom dans tout le zip)",
        `${baseName(cleanRef)} (modèle ${baseName(modelPath)})`,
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
    const resolved = await resolveTexture(guid);
    // Fichier trouvé mais non décodable (EXR/HDR/DDS…) : ne pas
    // promettre une texture à l'aperçu, il rendrait du blanc
    // silencieux — le slot portera la raison (ADR-0051).
    return {
      textureId: resolved ? `imported:tex:${guid}` : "",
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
      : image.mime === "image/webp" ? "webp"
      : image.mime === "image/x-tga" ? "tga"
      : image.mime === "image/vnd.adobe.photoshop" ? "psd" : "png";
    const safeName = image.name.replace(/[^A-Za-z0-9_.-]+/g, "_") || "texture";
    const fileName = /\.[a-z0-9]+$/i.test(safeName) ? safeName : `${safeName}.${ext}`;
    const sourcePath = `Assets/Textures/${fileName}`;
    // Aperçu décodable par le navigateur seulement : un média
    // embarqué EXR/HDR/DDS ou TGA/PSD illisible ne doit pas être
    // promis comme texture (blanc silencieux, ADR-0051) ; sa source
    // reste conservée ci-dessous pour l'export Unity.
    let previewOk = ["image/png", "image/jpeg", "image/webp",
      "image/gif", "image/bmp"].includes(image.mime);
    if (!importedAssets.has(`tex:${guid}`)) {
      // Média embarqué TGA/PSD (FBX) : aperçu BMP décodé, source gardée.
      let previewBytes = image.bytes;
      let mime = image.mime;
      if (ext === "tga" || ext === "psd") {
        try {
          previewBytes = encodeBmp32(
            ext === "tga" ? decodeTga(image.bytes) : decodePsd(image.bytes),
          );
          mime = "image/bmp";
          previewOk = true;
        } catch (err) {
          previewOk = false;
          noteReason(
            unresolvedTextureReasons,
            `texture embarquée .${ext} non décodée`,
            `${fileName} : ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      } else if (!previewOk) {
        noteReason(
          unresolvedTextureReasons,
          "texture embarquée au format non décodé dans le navigateur (aperçu sans texture, source conservée à l'export)",
          fileName,
        );
      }
      if (previewOk) {
        importedAssets.set(`tex:${guid}`, {
          id: `tex:${guid}`, kind: "texture", name: fileName,
          sourcePath, sourceGuid: guid,
          bytes: previewBytes.buffer.slice(
            previewBytes.byteOffset, previewBytes.byteOffset + previewBytes.byteLength,
          ) as ArrayBuffer,
          mime,
          srgb: true,
        });
        importStats.textures++;
      }
    } else {
      previewOk = true;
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
    return {
      textureId: previewOk ? `imported:tex:${guid}` : "",
      textureName: fileName,
    };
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
      // Texture albédo référencée par le modèle mais introuvable /
      // non décodable, couleur blanche : placeholder orange nommé
      // au lieu du bois devenu blanc silencieux (ADR-0051).
      const albedoMissing = !albedo.textureId
        && Boolean(embedded.albedoTextureRef
          || embedded.albedoImageIndex !== undefined);
      slots.push({
        color: embedded.color,
        roughness: embedded.roughness,
        metalness: embedded.metalness,
        settings: normalizeMaterial({
          shaderId: "standard",
          opacity: embedded.opacity,
          ...(albedoMissing && isWhiteish(embedded.color)
            ? {
              unresolved: `texture albédo « ${albedo.textureName || embedded.albedoTextureRef || "embarquée"} » du matériau modèle « ${embedded.name} » introuvable dans le zip ou non décodée — placeholder orange dans l'aperçu au lieu du blanc (voir rapport [Textures])`,
            }
            : {}),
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
  // Table fileID -> nom du .meta ModelImporter (internalIDToNameTable /
  // fileIDToRecycleName, ADR-0042) : c'est elle qui relie les
  // modifications d'instance (ciblées par fileID généré par Unity) au
  // nœud FBX/OBJ/glTF visé — racine, dossier de banc, arche — et le
  // fileID d'un MeshFilter à sa géométrie exacte. Sans elle, tout
  // override d'enfant de modèle retombait sur la racine synthétique.
  // Format RÉEL d'un .meta ModelImporter Unity 2022 (ADR-0043) :
  //   internalIDToNameTable:
  //   - first: {1: 100000}      <- {classeUnity: fileID}, pas {fileID: …}
  //     second: Banc
  //   - first: {213: 4300000}   <- Mesh
  //     second: Dossier
  // L'ancien parseur cherchait {fileID: …} (format inventé par le
  // test ADR-0042) : la table ne se lisait JAMAIS sur un vrai projet,
  // donc aucun override d'enfant de modèle (banc, arche) n'était
  // appliqué au bon nœud. La classe est conservée : elle distingue
  // GameObject (1) / Transform (4) / MeshFilter (33) / MeshRenderer
  // (23) / Mesh (213) portant le même nom.
  const modelFileIdNamesByGuid = new Map<
    string, Map<number, { cls: number; name: string }>
  >();
  const parseModelFileIdNames = (
    metaText: string,
  ): Map<number, { cls: number; name: string }> => {
    const names = new Map<number, { cls: number; name: string }>();
    for (const m of metaText.matchAll(
      /- first: \{(\d+): (-?\d+)\}\s*\n\s*second: (.+)/g,
    )) {
      const name = decodeUnityYamlScalar((m[3] ?? "").trim());
      if (name) names.set(Number(m[2] ?? 0), { cls: Number(m[1] ?? 0), name });
    }
    // Ancien format toléré (fileID seul, classe inconnue = 0).
    for (const m of metaText.matchAll(
      /- first: \{fileID: (-?\d+)\}\s*\n\s*second: (.+)/g,
    )) {
      const name = decodeUnityYamlScalar((m[2] ?? "").trim());
      const fileId = Number(m[1] ?? 0);
      if (name && !names.has(fileId)) names.set(fileId, { cls: 0, name });
    }
    const recycle = /fileIDToRecycleName:\s*\n((?:\s+-?\d+: .+\n?)+)/.exec(metaText)?.[1] ?? "";
    for (const m of recycle.matchAll(/^\s+(-?\d+): (.+)$/gm)) {
      const name = decodeUnityYamlScalar((m[2] ?? "").trim());
      const fileId = Number(m[1] ?? 0);
      if (name && !names.has(fileId)) names.set(fileId, { cls: 0, name });
    }
    return names;
  };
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
          modelErrorByGuid.set(
            guid,
            `modèle .${ext} « ${baseName(path)} » non décodé dans le navigateur (formats chargés : FBX/OBJ/glTF/GLB ; .blend/.dae/.3ds passent par l'outil 3D d'origine dans Unity) — placeholder visible, exporte-le en FBX/glTF pour le voir ici`,
          );
          return null;
        }
        // Réglages ModelImporter du .meta, comme Unity : globalScale
        // multiplie toujours ; useFileScale=0 ignore l'échelle du
        // fichier FBX (unités brutes = mètres). Les ignorer donnait des
        // modèles ×100 ou ÷100, très loin de leur emplacement.
        const metaEntry = byPath.get(`${path}.meta`);
        if (metaEntry) {
          const metaText = await readText(metaEntry);
          const fileIdNames = parseModelFileIdNames(metaText);
          if (fileIdNames.size) modelFileIdNamesByGuid.set(guid, fileIdNames);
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

  /**
   * Pose un matériau sur un slot du renderer (modification prefab) :
   * .mat du zip, matériau built-in Unity (Default-Material, jamais
   * « absent du zip »), ou sous-asset matériau d'un modèle
   * FBX/OBJ/glTF (GUID du modèle, fileID du .meta — glTFast/FBX
   * créent ces sous-assets, ils n'ont pas de .mat dans le zip :
   * les traiter en unresolved peignait le modèle en filaire orange
   * alors que son matériau embarqué est connu, ADR-0047).
   */
  const applyMaterialSlot = async (
    o: GameObjectData, slotIndex: number, guid: string,
    fileId?: number,
  ): Promise<void> => {
    const material = materialsByGuid.get(guid);
    let slot: MaterialSlotSettings | undefined = material
      ? {
        color: material.color,
        roughness: material.roughness,
        metalness: material.metalness,
        settings: normalizeMaterial(
          { ...o.material, ...material.material }, o.kind,
        ),
      }
      : guid === "0000000000000000f000000000000000"
        || guid === "0000000000000000e000000000000000"
        ? {
          color: "#ffffff", roughness: 0.5, metalness: 0,
          settings: normalizeMaterial({}, o.kind),
        }
        : undefined;
    if (!slot) {
      const modelPath = pathByGuid.get(guid);
      if (modelPath && extOf(modelPath) === "asset"
        && normalizeVrc(o.vrc).textMeshPro.enabled) {
        // Matériau de police TMP (sous-asset .asset) : pas un .mat
        // absent, pas d'étiquette placeholder sur le libellé
        // (ADR-0053) ; provenance GUID conservée pour l'export.
        slot = {
          color: "#ffffff", roughness: 0.5, metalness: 0,
          settings: normalizeMaterial(
            { sourceMaterialGuid: guid }, o.kind,
          ),
        };
      } else if (modelPath && ["fbx", "obj", "gltf", "glb"].includes(extOf(modelPath))) {
        const model = await loadModel(guid);
        if (model?.materials?.length) {
          const subName = fileId !== undefined
            ? modelFileIdNamesByGuid.get(guid)?.get(fileId)?.name
            : undefined;
          let index = subName
            ? model.materials.findIndex((m) => m.name === subName)
            : -1;
          if (index < 0) index = Math.min(slotIndex, model.materials.length - 1);
          const embedded = await embeddedMaterialSlots(model, [index], modelPath);
          const first = embedded[0];
          if (first) {
            slot = {
              ...first,
              settings: normalizeMaterial({
                ...first.settings,
                sourceMaterialGuid: guid,
                sourceMaterialName: model.materials[index]?.name ?? first.settings.sourceMaterialName,
              }, o.kind),
            };
          }
        }
      }
    }
    slot ??= {
      color: "#ffffff", roughness: 0.5, metalness: 0,
      settings: normalizeMaterial({
        sourceMaterialGuid: guid,
        unresolved: "matériau .mat absent du zip (placeholder orange dans l'aperçu, référence GUID conservée pour Unity)",
      }, o.kind),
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
   * Round-trip exact (notre export réouvert) : la scène JSON fige les
   * couleurs/réglages au moment de l'export. Si cet export venait d'un
   * importeur plus ancien (albédos délavés ADR-0054, voire blancs
   * d'avant ADR-0051), réimporter le zip — y compris via le bandeau
   * « réimport en un clic » quand le zip conservé est notre export —
   * rendait ces anciennes valeurs pour toujours : « visuellement rien
   * n'a changé » (retour Nicolas v55, chemin/cercle blancs à grille,
   * boutons rosés, alors que l'import générique du zip Unity donne
   * les bons albédos). Les .mat du zip, eux, portent la vérité Unity
   * (source réincluse telle quelle si non éditée, régénérée depuis
   * les réglages sinon) : chaque slot est donc rafraîchi depuis le
   * .mat correspondant — par GUID source, sinon par le GUID
   * déterministe du .mat régénéré (nom encodant couleur/réglages,
   * donc même valeur pour un matériau édité ici). Un slot sans .mat
   * dans le zip (matériau embarqué de modèle, source absente) garde
   * ses valeurs JSON. Renvoie le nombre de slots réellement changés.
   */
  const refreshExactSceneMaterials = (objects: GameObjectData[]): number => {
    let changed = 0;
    for (const o of objects) {
      const slots = objectMaterialSlots(o);
      let objectChanged = false;
      const nextSlots = slots.map((slot) => {
        const settings = normalizeMaterial(slot.settings, o.kind);
        const parsed = (settings.sourceMaterialGuid
          ? materialsByGuid.get(settings.sourceMaterialGuid)
          : undefined)
          ?? materialsByGuid.get(guidFrom(materialNameForSlot(slot, o.kind)));
        if (!parsed) return slot;
        const next: MaterialSlotSettings = {
          color: parsed.color,
          roughness: parsed.roughness,
          metalness: parsed.metalness,
          settings: normalizeMaterial({
            ...slot.settings,
            ...parsed.material,
            // Champs texture/provenance : le .mat fait foi, y compris
            // quand il n'a plus d'albédo/normal/émission (un ancien
            // textureId figé dans le JSON ne doit pas survivre).
            textureId: parsed.material.textureId ?? "",
            textureName: parsed.material.textureName ?? "",
            normalTextureId: parsed.material.normalTextureId ?? "",
            normalTextureName: parsed.material.normalTextureName ?? "",
            emissionTextureId: parsed.material.emissionTextureId ?? "",
            emissionTextureName: parsed.material.emissionTextureName ?? "",
            extraTextureSlots: parsed.material.extraTextureSlots ?? [],
            unresolved: parsed.material.unresolved,
            vertexColors: parsed.material.vertexColors,
            sourceMaterialGuid: parsed.guid ?? settings.sourceMaterialGuid,
            sourceMaterialName: parsed.name,
          }, o.kind),
        };
        if (next.color !== slot.color
          || Math.abs(next.roughness - slot.roughness) > 1e-6
          || Math.abs(next.metalness - slot.metalness) > 1e-6
          || next.settings.textureId !== settings.textureId
          || next.settings.unresolved !== settings.unresolved) {
          changed++;
          objectChanged = true;
          return next;
        }
        return slot;
      });
      if (!objectChanged) continue;
      const first = nextSlots[0];
      if (first) {
        o.color = first.color;
        o.roughness = first.roughness;
        o.metalness = first.metalness;
        o.material = first.settings;
      }
      if (o.materials?.length || nextSlots.length > 1) o.materials = nextSlots;
    }
    return changed;
  };

  /**
   * Id IndexedDB d'une géométrie de modèle : nom seul quand il est
   * unique dans le modèle, suffixé par l'index sinon — les pièces
   * homonymes d'un banc FBX (« Cube », « Cube »…) partageaient la
   * première géométrie enregistrée et le banc partait en éclats
   * (ADR-0044).
   */
  const meshAssetId = (guid: string, model: ImportedModel, index: number): string => {
    const name = model.geometries[index]?.name ?? "";
    const duplicated = model.geometries.filter((g) => g.name === name).length > 1;
    return duplicated ? `mesh:${guid}:${name}#${index}` : `mesh:${guid}:${name}`;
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
    const wasSkinned = o.meshAsset?.skinned === true;
    const unresolved = (
      reason: string,
      bounds?: { min: [number, number, number]; max: [number, number, number] },
    ): void => {
      importStats.meshesUnresolved++;
      noteReason(
        unresolvedMeshReasons, reason,
        path
          ? `« ${o.name} » (${baseName(path)})`
          : `« ${o.name} » (asset GUID …${ref.guid.slice(-6)})`,
      );
      o.meshAsset = {
        assetId: "", name: pickName ?? o.name,
        sourcePath: path ? relProjectPath(path) : "",
        sourceGuid: ref.guid, sourceFileId: ref.fileId,
        boundsMin: bounds?.min ?? o.meshAsset?.boundsMin ?? [-0.5, -0.5, -0.5],
        boundsMax: bounds?.max ?? o.meshAsset?.boundsMax ?? [0.5, 0.5, 0.5],
        triangleCount: 0, unresolved: reason,
        ...(wasSkinned ? { skinned: true } : {}),
      };
    };
    if (!path || !entry) {
      unresolved("asset référencé absent du zip — placeholder 1 m au transform de l'objet (bounds inconnus) ; réexporte le zip en incluant Packages/ et les assets du package d'origine, ou importe le .unitypackage correspondant dans Unity puis re-zippe le projet");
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
        if (!geometry || geometry.triangleCount === 0) {
          unresolved(`terrain « ${baseName(path)} » sans géométrie exploitable (0 triangle) — placeholder aux bounds, asset d'origine conservé pour Unity`);
          return;
        }
        const assetId = `mesh:${ref.guid}:terrain`;
        importedAssets.set(assetId, meshRecord(
          assetId, baseName(path), relProjectPath(path), ref.guid, geometry,
        ));
        o.meshAsset = {
          assetId, name: baseName(path), sourcePath: relProjectPath(path),
          sourceGuid: ref.guid, sourceFileId: ref.fileId,
          boundsMin: geometry.boundsMin, boundsMax: geometry.boundsMax,
          triangleCount: geometry.triangleCount,
          ...(wasSkinned ? { skinned: true } : {}),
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
        if (!geometry || geometry.triangleCount === 0) {
          unresolved(
            `mesh .asset « ${baseName(path)} » sans géométrie exploitable (0 triangle) — placeholder aux bounds de l'asset`,
            unityMeshAssetBounds(text) ?? undefined,
          );
          return;
        }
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
          ...(wasSkinned ? { skinned: true } : {}),
        };
        importStats.meshesResolved++;
      } catch (err) {
        // Bounds m_LocalAABB transmis au placeholder même si l'objet
        // n'avait pas encore de meshAsset (ils étaient perdus).
        unresolved(
          err instanceof Error ? err.message : String(err),
          unityMeshAssetBounds(text) ?? undefined,
        );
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
    // Géométrie exacte par fileID du .meta (ADR-0042) : le nom de
    // l'objet dans la scène (renommé « Banc (1) ») ne désigne pas le
    // mesh ; sans table, repli historique par nom puis par taille.
    const geometryNameByFileId = modelFileIdNamesByGuid.get(ref.guid)
      ?.get(ref.fileId)?.name;
    const exactIndex = geometryNameByFileId
      ? model.geometries.findIndex((g) => g.name === geometryNameByFileId)
      : -1;
    const pick = exactIndex >= 0
      ? { index: exactIndex, matchedByName: true }
      : pickGeometry(model, pickName ?? o.name);
    const picked = model.geometries[pick.index];
    if (!picked) { unresolved("modèle sans géométrie"); return; }
    if (picked.geometry.triangleCount === 0) {
      // Géométrie présente mais vide (0 triangle) : comptée résolue
      // avant, elle rendait le modèle invisible sans placeholder.
      unresolved(
        `géométrie « ${picked.name} » de « ${baseName(path)} » vide (0 triangle exploitable) — placeholder aux bounds, fichier d'origine conservé pour Unity`,
        { min: picked.geometry.boundsMin, max: picked.geometry.boundsMax },
      );
      return;
    }
    if (!pick.matchedByName && model.geometries.length > 1) {
      noteReason(
        unresolvedMeshReasons,
        `mesh choisi par taille dans « ${baseName(path)} » (nom d'objet sans correspondance exacte — vérifie dans Unity)`,
        `« ${o.name} » -> « ${picked.name} »`,
      );
    }
    const assetId = meshAssetId(ref.guid, model, pick.index);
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
      ...(wasSkinned ? { skinned: true } : {}),
    };
    importStats.meshesResolved++;
    // Matériaux embarqués du modèle (nœud portant cette géométrie) :
    // appliqués si le renderer de la scène n'a pas de .mat explicite.
    // Le nœud exact fait foi : géométrie FBX sans matériau connecté
    // = support invisible (ADR-0052), pas le matériau d'un autre
    // nœud pris en repli (il peignait le support en bois/dalle).
    const exactNode = model.nodes.find(
      (n) => n.geometryIndex === pick.index,
    );
    const node = exactNode?.materialIndices?.length
      ? exactNode
      : exactNode
        ? undefined
        : model.nodes.find((n) => n.materialIndices?.length);
    if (node?.materialIndices?.length) {
      applyEmbeddedSlots(
        o, await embeddedMaterialSlots(model, node.materialIndices, path),
      );
    } else if (exactNode && model.format === "fbx"
      && exactNode.materialIndices !== undefined
      && !o.materials?.length && !o.material.sourceMaterialGuid) {
      o.rendererEnabled = false;
      noteReason(
        invisibleSupportReasons,
        "géométrie FBX sans matériau connecté (support de collision invisible dans Unity, renderer désactivé dans l'aperçu, mesh et collider conservés)",
        `« ${o.name} » (${baseName(path)})`,
      );
    }
  };

  /**
   * Mesh embarqué dans la scène/prefab (!u!43 référencé par fileID
   * sans GUID, ADR-0054) : géométrie m_VertexData décodée
   * (unityMesh.ts), persistée en IndexedDB comme les modèles, et
   * document d'origine réémis en Assets/Meshes/<nom>.asset à
   * l'export (GUID déterministe par contenu) pour que Unity
   * retrouve le mesh sculpté — chemins/anneaux de la vallée,
   * overrides m_Mesh « dégagement cascade ». Illisible :
   * placeholder aux bounds m_LocalAABB + raison, jamais un cube
   * unité à l'origine.
   */
  const resolveEmbeddedMesh = (
    o: GameObjectData,
    doc: { name: string; body: string },
  ): void => {
    const wasSkinned = o.meshAsset?.skinned === true;
    const decoded = decodeUnityMeshYaml(doc.body, doc.name);
    if (!decoded || decoded.geometry.triangleCount === 0) {
      importStats.meshesUnresolved++;
      const reason = `mesh embarqué « ${doc.name} » non décodable ici (m_VertexData illisible ou 0 triangle) — placeholder aux bounds m_LocalAABB, document d'origine conservé dans la scène Unity`;
      noteReason(unresolvedMeshReasons, reason, `« ${o.name} »`);
      o.meshAsset = {
        assetId: "", name: doc.name, sourcePath: "", sourceGuid: "",
        sourceFileId: o.meshAsset?.sourceFileId ?? 0,
        boundsMin: o.meshAsset?.boundsMin ?? [-0.5, -0.5, -0.5],
        boundsMax: o.meshAsset?.boundsMax ?? [0.5, 0.5, 0.5],
        triangleCount: 0, unresolved: reason,
        ...(wasSkinned ? { skinned: true } : {}),
      };
      return;
    }
    const guid = guidFrom(`embedded-mesh:${doc.name}:${doc.body}`);
    const fileStem = cleanProjectName(doc.name) || "Mesh";
    const sourcePath = `Assets/Meshes/${fileStem}.asset`;
    const assetId = `mesh:${guid}:${doc.name}`;
    if (!importedAssets.has(assetId)) {
      importedAssets.set(assetId, meshRecord(
        assetId, doc.name, sourcePath, guid, decoded.geometry,
      ));
      importStats.embeddedMeshes++;
      noteReason(
        embeddedMeshReasons,
        "mesh embarqué dans la scène/prefab décodé (m_VertexData) et réémis en Assets/Meshes/*.asset à l'export",
        `« ${doc.name} »`,
      );
    }
    if (!importedAssets.has(`src:${guid}`)) {
      const bytes = new TextEncoder().encode(
        `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!43 &4300000\n${doc.body.endsWith("\n") ? doc.body : `${doc.body}\n`}`,
      );
      importedAssets.set(`src:${guid}`, {
        id: `src:${guid}`, kind: "source",
        name: `${fileStem}.asset`, sourcePath, sourceGuid: guid,
        bytes: bytes.buffer.slice(
          bytes.byteOffset, bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
        metaText: `fileFormatVersion: 2\nguid: ${guid}\nNativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: 4300000\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
      });
    }
    o.meshAsset = {
      assetId, name: doc.name, sourcePath, sourceGuid: guid,
      sourceFileId: 4300000,
      boundsMin: decoded.geometry.boundsMin,
      boundsMax: decoded.geometry.boundsMax,
      triangleCount: decoded.geometry.triangleCount,
      ...(wasSkinned ? { skinned: true } : {}),
    };
    importStats.meshesResolved++;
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
    // Classe du composant ciblé par « guid:fileID » et par fileID seul
    // (m_Enabled d'un MeshRenderer ≠ m_Enabled d'un script).
    componentInfoByKey: Map<string, { cls: number; className: string }>;
    rootObjectId: string;
    // Template de modèle 3D (FBX/OBJ/glTF) : racine synthétique +
    // nœuds ; les cibles racine sont identifiées par groupe de mods
    // (ADR-0042), les enfants par la table fileID du .meta.
    isModel?: boolean;
    // Clés guid:fileID présentes dans plusieurs instances du même
    // prefab imbriqué : cible indécidable, jamais appliquée au hasard
    // sur le mauvais banc/arche (ADR-0042).
    ambiguousGuidFileIds?: Set<string>;
  }
  const templateCache = new Map<string, Promise<PrefabTemplate | null>>();
  const templateErrorByGuid = new Map<string, string>();
  // Bilan des modifications d'instance (ADR-0040) : appliquées, sans
  // effet dans l'aperçu (comprises mais non modélisées), et non
  // appliquées regroupées par catégorie avec exemples de champs.
  let appliedMods = 0;
  const noPreviewMods = new Map<string, number>();
  const ignoredModCategories = new Map<string, number>();

  const quatToEulerDeg = (
    x: number, y: number, z: number, w: number,
  ): [number, number, number] => eulerDegFromQuatUnity([x, y, z, w]);

  const applyModifications = async (
    clones: GameObjectData[],
    fileIdToObjectId: Map<number, string>,
    guidFileIdToObjectId: Map<string, string>,
    componentInfoByKey: Map<string, { cls: number; className: string }>,
    rootObjectId: string,
    instance: UnityPrefabInstanceInfo,
    templateFlags: {
      isModel?: boolean; ambiguousGuidFileIds?: Set<string>;
      // Meshes embarqués du fichier qui porte l'instance (override
      // m_Mesh sans GUID, ADR-0054).
      embeddedMeshDocs?: Map<number, { name: string; body: string }>;
    } = {},
  ): Promise<void> => {
    const byId = new Map(clones.map((o) => [o.id, o]));
    const quatByObject = new Map<string, [number, number, number, number]>();
    const eulerHintByObject = new Map<string, [number, number, number]>();
    const rootish = /^(m_Name|m_IsActive|m_TagString|m_Layer|m_LocalPosition\.|m_LocalRotation\.|m_LocalScale\.|m_LocalEulerAnglesHint\.|m_AnchoredPosition\.)/;
    // Instance de modèle (FBX/OBJ/glTF, ADR-0042) : les fileID cibles
    // sont ceux du ModelImporter, reliés aux nœuds par la table du
    // .meta quand elle existe. La racine est identifiée par son
    // groupe de mods complet (transform + m_Name) et part toujours
    // sur la racine synthétique ; un override d'enfant sans table est
    // signalé, jamais appliqué à la racine (il déplaçait tout le
    // modèle à la position locale de l'enfant).
    const rootTargets = prefabRootModificationTargets(instance.modifications);
    const meshClones = clones.filter((o) => o.meshAsset?.assetId);
    // Overrides matériau d'enfants de modèle sans table fileID
    // (internalIDToNameTable vide dans les .fbx.meta Unity 2022 de la
    // vallée) : différés puis appariés par nom après la boucle
    // (ADR-0055) au lieu d'être jetés — logo Marvel Studios, statue
    // vertex-color, eaux/fanions/plan du domaine.
    const deferredMaterialMods: {
      slotIndex: number; guid: string; fileId?: number;
    }[] = [];
    const ignore = (category: string, example: string): void => {
      noteReason(ignoredModCategories, category, example);
    };
    const noPreview = (category: string, example: string): void => {
      noteReason(noPreviewMods, category, example);
    };
    const categorize = (propertyPath: string): string => {
      const rootField = propertyPath.split(".")[0] ?? propertyPath;
      if (/^(m_SizeDelta|m_AnchorMin|m_AnchorMax|m_Pivot|m_Padding|m_ChildAlignment|m_ChildForceExpandWidth|m_ChildForceExpandHeight|m_ChildControlWidth|m_ChildControlHeight|m_ChildScaleWidth|m_ChildScaleHeight|m_StartCorner|m_StartAxis|m_CellSize|m_Constraint|m_ConstraintCount|m_MinWidth|m_MinHeight|m_PreferredWidth|m_PreferredHeight|m_FlexibleWidth|m_FlexibleHeight|m_LayoutPriority|m_IgnoreLayout)$/.test(rootField)) {
        return "mise en page UI LayoutGroup (recalculée par Unity, positions sérialisées conservées)";
      }
      if (/^(m_Navigation|m_Transition|m_Colors|m_SpriteState|m_AnimationTriggers|m_TargetGraphic|m_OnClick|m_OnValueChanged|m_OnEndEdit|m_OnSelect|m_OnDeselect)$/.test(rootField)) {
        return "navigation/événements UI (branchements Unity)";
      }
      if (/^(m_CastShadows|m_ReceiveShadows|m_DynamicOccludee|m_SortingLayerID|m_SortingOrder|m_StaticEditorFlags|m_LightmapIndex|m_LightmapScaleOffset|m_ProbeAnchor|m_RenderingLayerMask|m_RendererPriority|m_AdditionalVertexStreams|m_MotionVectors|m_ReflectionProbeUsage|m_LightProbeUsage|m_OcclusionCulling|m_AllowOcclusionWhenDynamic|m_NavMeshLayer|m_Icon)$/.test(rootField)) {
        return "rendu/ombres/statique (sans effet dans l'aperçu)";
      }
      if (/^(m_Center|m_Size|m_Radius|m_Height|m_Direction|m_Convex|m_CookingOptions|m_Material|m_IncludeLayers|m_ExcludeLayers|m_LayerOverridePriority|m_ProvidesContacts|m_ContactOffset|m_Drag|m_AngularDrag|m_Constraints|m_CollisionDetection|m_Interpolate|m_SleepThreshold|m_MaxDepenetrationVelocity|m_CenterOfMass|m_InertiaTensor)$/.test(rootField)) {
        return "physique détaillée (dimensions de collider, drag, contraintes…)";
      }
      if (/^(m_Volume|m_Pitch|m_Loop|m_PlayOnAwake|m_SpatialBlend|m_MinDistance|m_MaxDistance|m_RolloffMode|m_DopplerLevel|m_Spread|m_Priority|m_Mute|m_BypassEffects|m_OutputAudioMixerGroup)$/.test(rootField)) {
        return "audio détaillé (volume, spatialisation…)";
      }
      if (/^(m_Controller|m_Avatar|m_ApplyRootMotion|m_UpdateMode|m_CullingMode|m_AnimatePhysics)$/.test(rootField)) {
        return "animation (Animator Controller/Avatar)";
      }
      if (/^(near clip plane|far clip plane|m_ClearFlags|m_CullingMask|m_Depth|orthographic|orthographic size|m_TargetTexture|m_HDR|m_AllowMSAA)$/.test(rootField)) {
        return "caméra détaillée (clipping, culling mask…)";
      }
      if (rootField === "m_ConstrainProportionsScale") {
        return "réglages d'éditeur Unity (sans effet dans l'aperçu)";
      }
      if (/\.Array\./.test(propertyPath)) {
        return "tableaux de champs (Array.data/size non modélisés)";
      }
      if (/^(m_|serializationData|programSource)/.test(rootField)) {
        return "propriétés de composants Unity non modélisées";
      }
      return "champs de scripts non modélisés (script absent ou champ inconnu)";
    };
    // Champ du catalogue visé par un propertyPath (direct ou alias Unity).
    const catalogFieldFor = (
      target: GameObjectData, propertyPath: string, className: string,
    ): { key: string; fieldKey: string; type: string } | null => {
      const rootField = propertyPath.split(".")[0] ?? "";
      const candidates = VRC_COMPONENT_CATALOG.filter((spec) =>
        spec.fields.some((f) => f.key === rootField
          || (UNITY_FIELD_ALIASES[f.key] ?? []).includes(rootField)));
      if (!candidates.length) return null;
      const classKey = UNITY_CLASS_TO_COMPONENT[className];
      const spec = candidates.find((c) => c.key === classKey)
        ?? candidates.find((c) => {
          const state = normalizeVrc(target.vrc)[c.key];
          return typeof state === "boolean" ? state : state.enabled;
        })
        ?? (candidates.length === 1 ? candidates[0] : undefined);
      if (!spec) return null;
      const fieldSpec = spec.fields.find((f) => f.key === rootField
        || (UNITY_FIELD_ALIASES[f.key] ?? []).includes(rootField));
      return fieldSpec
        ? { key: spec.key, fieldKey: fieldSpec.key, type: fieldSpec.type }
        : null;
    };
    for (const mod of instance.modifications) {
      // Repli racine/mesh unique réservé aux instances de MODÈLE
      // (fileID ModelImporter inconnus, template sans fileID) : dans
      // un prefab déplié, une cible inconnue reste « cible
      // introuvable », elle n'écrase pas la racine.
      const modKey = `${mod.targetGuid}:${mod.targetFileId}`;
      const isModelInstance = templateFlags.isModel === true
        || fileIdToObjectId.size === 0;
      const isRootTarget = isModelInstance
        && (modKey === rootTargets.transformKey
          || modKey === rootTargets.gameObjectKey);
      const ambiguous = templateFlags.ambiguousGuidFileIds?.has(modKey) === true;
      const targetId = (isRootTarget ? rootObjectId : undefined)
        ?? (ambiguous ? undefined
          : mod.targetGuid
            ? guidFileIdToObjectId.get(modKey)
            : undefined)
        ?? (ambiguous ? undefined : fileIdToObjectId.get(mod.targetFileId))
        ?? (isModelInstance
          && (/^m_Materials\.Array\.data\[\d+\]$/.test(mod.propertyPath)
          || mod.propertyPath === "m_Mesh" || mod.propertyPath === "m_Enabled")
          && meshClones.length === 1
          ? meshClones[0]?.id : undefined);
      let target = targetId ? byId.get(targetId) : undefined;
      if (!target && mod.propertyPath === "m_Mesh"
        && mod.objectReference && !mod.objectReference.guid
        && templateFlags.embeddedMeshDocs?.has(mod.objectReference.fileId)) {
        // Cible introuvable (fileID hash du ModelImporter, table
        // internalIDToNameTable vide) mais override vers un Mesh
        // embarqué nommé d'après le nœud (« Forêt alpine sculptée
        // (dégagement cascade) » -> nœud « Forêt alpine sculptée »,
        // bounds quasi identiques vérifiées sur la vallée) : repli
        // par nom UNIQUE seulement, jamais au hasard (ADR-0054).
        const doc = templateFlags.embeddedMeshDocs.get(
          mod.objectReference.fileId,
        )!;
        const candidates = clones.filter((o) =>
          doc.name === o.name
          || doc.name.startsWith(`${o.name} (`)
          || (o.meshAsset?.name
            && doc.name.startsWith(`${o.meshAsset.name} (`)));
        if (candidates.length === 1) target = candidates[0];
      }
      if (!target) {
        const materialSlotMatch = /^m_Materials\.Array\.data\[(\d+)\]$/
          .exec(mod.propertyPath);
        if (!ambiguous && isModelInstance && materialSlotMatch
          && mod.objectReference?.guid) {
          deferredMaterialMods.push({
            slotIndex: Number(materialSlotMatch[1] ?? 0),
            guid: mod.objectReference.guid,
            fileId: mod.objectReference.fileId,
          });
          continue;
        }
        ignore(
          ambiguous
            ? "cible ambiguë (même prefab imbriqué instancié plusieurs fois : override non appliqué plutôt que sur le mauvais objet)"
            : isModelInstance && rootish.test(mod.propertyPath)
              ? "override d'enfant de modèle sans table fileID dans le .meta (non appliqué à la racine, qui reste à sa place)"
              : "cible introuvable dans le prefab déplié (fileID d'un prefab imbriqué absent ou d'un modèle)",
          mod.propertyPath.split(".")[0] ?? mod.propertyPath,
        );
        continue;
      }
      const info = (mod.targetGuid
        ? componentInfoByKey.get(`${mod.targetGuid}:${mod.targetFileId}`)
        : undefined)
        ?? componentInfoByKey.get(String(mod.targetFileId));
      const cls = info?.cls ?? 0;
      const className = info?.className ?? "";
      const axis = mod.propertyPath.endsWith(".x") ? 0
        : mod.propertyPath.endsWith(".y") ? 1
        : mod.propertyPath.endsWith(".z") ? 2 : -1;
      const value = Number(mod.value);
      const rootField = mod.propertyPath.split(".")[0] ?? mod.propertyPath;
      const ref = mod.objectReference;
      const apply = (): void => { appliedMods++; };

      if (mod.propertyPath === "m_Name" && mod.value) { target.name = mod.value; apply(); }
      else if (mod.propertyPath === "m_IsActive") { target.active = mod.value !== "0"; apply(); }
      else if (mod.propertyPath === "m_TagString" && mod.value) { target.tag = mod.value; apply(); }
      else if (mod.propertyPath === "m_Layer" && Number.isFinite(value)) {
        target.layer = ["Default", "TransparentFX", "Ignore Raycast", "Water", "UI", "Player", "PlayerLocal", "Environment", "Pickup", "PickupNoEnvironment", "MirrorReflection", "Walkthrough", "Reserved1", "Reserved2"][value] ?? target.layer;
        apply();
      } else if (mod.propertyPath.startsWith("m_LocalPosition.") && axis >= 0 && Number.isFinite(value)) {
        target.pos[axis as 0 | 1 | 2] = value;
        // RectTransform (pancarte Canvas) : Unity sérialise parfois
        // seulement m_LocalPosition sur la racine d'instance ; sans
        // synchroniser anchoredPosition, layoutRectTransforms
        // écrasait pos.x/y avec l'ancienne ancre du prefab et la
        // pancarte repartait à sa place de prefab (ADR-0043). Si un
        // m_AnchoredPosition du même axe existe dans l'instance, il
        // fait foi (parent RectTransform : local ≠ anchored).
        if (target.rect && axis < 2
          && !instance.modifications.some((m) =>
            m.targetGuid === mod.targetGuid
            && m.targetFileId === mod.targetFileId
            && m.propertyPath === `m_AnchoredPosition.${axis === 0 ? "x" : "y"}`)) {
          target.rect.anchoredPosition[axis as 0 | 1] = value;
        }
        apply();
      } else if (/^m_(AnchoredPosition|SizeDelta|AnchorMin|AnchorMax|Pivot)\.[xy]$/.test(mod.propertyPath)
        && axis >= 0 && axis < 2 && Number.isFinite(value)) {
        // RectTransform (ADR-0042) : le mod porte sur le rect, la
        // position du pivot est recalculée par layoutRectTransforms
        // après dépliage (ancres + taille du parent). Écrire
        // anchoredPosition brut dans pos décalait les pancartes.
        target.rect = target.rect ?? {
          anchorMin: [0.5, 0.5], anchorMax: [0.5, 0.5],
          anchoredPosition: [target.pos[0], target.pos[1]],
          sizeDelta: [100, 100], pivot: [0.5, 0.5],
        };
        const rectField = mod.propertyPath.startsWith("m_AnchoredPosition")
          ? "anchoredPosition"
          : mod.propertyPath.startsWith("m_SizeDelta") ? "sizeDelta"
          : mod.propertyPath.startsWith("m_AnchorMin") ? "anchorMin"
          : mod.propertyPath.startsWith("m_AnchorMax") ? "anchorMax"
          : "pivot";
        target.rect[rectField][axis as 0 | 1] = value;
        apply();
      } else if (/^m_Size\.[xy]$/.test(mod.propertyPath)
        && axis >= 0 && axis < 2 && Number.isFinite(value)) {
        // SpriteRenderer m_Size : scale porte taille × échelle locale,
        // on remplace le facteur taille en gardant l'échelle locale.
        const oldSize = target.spriteSize?.[axis as 0 | 1] ?? 0;
        if (oldSize > 0) {
          target.scale[axis as 0 | 1] *= Math.abs(value) / oldSize;
        } else {
          target.scale[axis as 0 | 1] = Math.abs(value)
            * (target.scale[axis as 0 | 1] < 0 ? -1 : 1);
        }
        target.spriteSize = target.spriteSize ?? [1, 1];
        target.spriteSize[axis as 0 | 1] = Math.abs(value);
        apply();
      } else if (mod.propertyPath.startsWith("m_LocalScale.") && axis >= 0 && Number.isFinite(value)) {
        target.scale[axis as 0 | 1 | 2] = value; apply();
      } else if (mod.propertyPath.startsWith("m_LocalRotation.") && Number.isFinite(value)) {
        // Quaternion partiel (seules les composantes changées sont
        // sérialisées) : partir de la rotation du template, pas de
        // l'identité, sinon les axes non modifiés retombent à 0.
        const quat = quatByObject.get(target.id)
          ?? [...quatFromEulerDegUnity(target.rot)] as [number, number, number, number];
        const a = mod.propertyPath.endsWith(".w") ? 3 : axis;
        if (a >= 0) quat[a as 0 | 1 | 2 | 3] = value;
        quatByObject.set(target.id, quat);
        apply();
      } else if (mod.propertyPath.startsWith("m_LocalEulerAnglesHint.") && axis >= 0 && Number.isFinite(value)) {
        const hint = eulerHintByObject.get(target.id) ?? [...target.rot] as [number, number, number];
        hint[axis as 0 | 1 | 2] = value;
        eulerHintByObject.set(target.id, hint);
        apply();
      } else if (/^m_Materials\.Array\.data\[(\d+)\]$/.test(mod.propertyPath) && ref?.guid) {
        const slotIndex = Number(
          /^m_Materials\.Array\.data\[(\d+)\]$/.exec(mod.propertyPath)?.[1] ?? 0,
        );
        await applyMaterialSlot(target, slotIndex, ref.guid, ref.fileId);
        apply();
      } else if (mod.propertyPath === "m_Materials.Array.size" && Number.isFinite(value)) {
        const size = Math.max(0, Math.floor(value));
        const slots = target.materials ? [...target.materials] : [{
          color: target.color, roughness: target.roughness,
          metalness: target.metalness, settings: target.material,
        }];
        while (slots.length < size) slots.push(slots[slots.length - 1] ?? slots[0]!);
        target.materials = size > 1 ? slots.slice(0, size) : undefined;
        apply();
      } else if (mod.propertyPath === "m_Mesh" && ref?.guid) {
        await resolveMeshObject(target, {
          fileId: ref.fileId, guid: ref.guid,
        }, false);
        apply();
      } else if (mod.propertyPath === "m_Mesh" && ref
        && templateFlags.embeddedMeshDocs?.has(ref.fileId)) {
        // Override vers un Mesh embarqué dans la scène (sculpté,
        // « dégagement cascade » de la vallée) : il remplace la
        // géométrie du prefab/modèle, comme dans Unity (ADR-0054).
        resolveEmbeddedMesh(
          target, templateFlags.embeddedMeshDocs.get(ref.fileId)!,
        );
        apply();
      } else if (mod.propertyPath === "m_Enabled") {
        const enabled = mod.value !== "0";
        const classKey = UNITY_CLASS_TO_COMPONENT[className];
        if (cls === 23 || cls === 137 || cls === 212 || cls === 222
          || classKey === "uiImage" || classKey === "uiText"
          || classKey === "textMeshPro") {
          target.rendererEnabled = enabled ? undefined : false;
          apply();
        } else if ([65, 135, 136].includes(cls)) {
          target.collider = enabled
            ? (cls === 65 ? "box" : cls === 135 ? "sphere" : "capsule")
            : "none";
          apply();
        } else if (cls === 95) {
          target.vrc = setVrcComponentEnabled(target.vrc, "animator", enabled);
          apply();
        } else if (cls === 82) {
          target.vrc = setVrcComponentEnabled(target.vrc, "audioSource", enabled);
          apply();
        } else if (cls === 198) {
          target.vrc = setVrcComponentEnabled(target.vrc, "particleSystem", enabled);
          apply();
        } else if (cls === 223) {
          target.vrc = setVrcComponentEnabled(target.vrc, "canvas", enabled);
          apply();
        } else if (cls === 108) {
          if (!enabled) target.light = { ...target.light, intensity: 0 };
          apply();
        } else if (classKey) {
          target.vrc = setVrcComponentEnabled(target.vrc, classKey, enabled);
          apply();
        } else if (target.scriptId || normalizeVrc(target.vrc).udonBehaviour) {
          target.vrc = setVrcComponentEnabled(target.vrc, "udonBehaviour", enabled);
          apply();
        } else {
          ignore("activation de composant non identifié", className || "m_Enabled");
        }
      } else if (/^m_(Color|BackGroundColor|fontColor)\.[rgba]$/.test(mod.propertyPath)
        && Number.isFinite(value)) {
        const channel = mod.propertyPath.endsWith(".r") ? 0
          : mod.propertyPath.endsWith(".g") ? 1
          : mod.propertyPath.endsWith(".b") ? 2 : 3;
        const chan = Math.max(0, Math.min(255, Math.round(value * 255)))
          .toString(16).padStart(2, "0");
        const setChannel = (hex: string): string => {
          const rgb = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)];
          if (channel < 3) rgb[channel] = chan;
          return `#${rgb.join("")}`;
        };
        if (cls === 108 || /Light$/.test(target.kind)) {
          target.light = { ...target.light, color: setChannel(target.light.color) };
        } else if (rootField === "m_fontColor") {
          const vrc = normalizeVrc(target.vrc);
          target.vrc = {
            ...vrc,
            textMeshPro: {
              ...vrc.textMeshPro, enabled: true,
              color: setChannel(vrc.textMeshPro.color),
            },
          };
        } else {
          target.color = setChannel(target.color);
          if (channel === 3) {
            target.material = { ...target.material, opacity: Math.max(0, Math.min(1, value)) };
          }
        }
        apply();
      } else if (mod.propertyPath === "m_Alpha" && Number.isFinite(value)) {
        // CanvasGroup alpha en override d'instance : 0 = panneau UI
        // invisible dans Unity (descendants du template déjà posés
        // par parseUnityYamlDetailed quand le groupe y est).
        target.material = {
          ...target.material,
          opacity: Math.max(0, Math.min(1, value)),
          renderMode: "transparent",
        };
        apply();
      } else if (mod.propertyPath === "m_Intensity" && Number.isFinite(value)) {
        target.light = { ...target.light, intensity: value }; apply();
      } else if (mod.propertyPath === "m_Range" && Number.isFinite(value)
        && (cls === 108 || /Light$/.test(target.kind))) {
        target.light = { ...target.light, range: value }; apply();
      } else if (mod.propertyPath === "m_SpotAngle" && Number.isFinite(value)) {
        target.light = { ...target.light, angle: value }; apply();
      } else if (mod.propertyPath === "m_Type" && cls === 108 && Number.isFinite(value)) {
        target.kind = value === 1 ? "dirLight" : value === 2 ? "pointLight" : "spotLight";
        apply();
      } else if ((mod.propertyPath === "field of view" || mod.propertyPath === "m_FieldOfView")
        && Number.isFinite(value)) {
        target.cameraFov = value; apply();
      } else if (mod.propertyPath === "m_IsTrigger") {
        target.isTrigger = mod.value !== "0"; apply();
      } else if (mod.propertyPath === "m_Mass" && Number.isFinite(value)) {
        target.rigidbody = { ...target.rigidbody, enabled: true, mass: value }; apply();
      } else if (mod.propertyPath === "m_UseGravity") {
        target.rigidbody = { ...target.rigidbody, enabled: true, gravity: mod.value !== "0" }; apply();
      } else if (mod.propertyPath === "m_IsKinematic") {
        target.rigidbody = { ...target.rigidbody, enabled: true, kinematic: mod.value !== "0" }; apply();
      } else if (mod.propertyPath === "m_Spacing" && Number.isFinite(value)) {
        const vrc = normalizeVrc(target.vrc);
        target.vrc = {
          ...vrc,
          layoutGroup: { ...vrc.layoutGroup, enabled: true, spacing: value },
        };
        apply();
      } else if (/^m_Padding\.m_(Left|Right|Top|Bottom)$/.test(mod.propertyPath)
        && Number.isFinite(value)) {
        const vrc = normalizeVrc(target.vrc);
        target.vrc = {
          ...vrc,
          layoutGroup: { ...vrc.layoutGroup, enabled: true, padding: value },
        };
        apply();
      } else if (/^spawns\.Array\.data\[\d+\]$/.test(mod.propertyPath)) {
        const spawnId = ref && !ref.guid
          ? fileIdToObjectId.get(ref.fileId)
            ?? guidFileIdToObjectId.get(`${instance.sourceGuid}:${ref.fileId}`)
          : undefined;
        const spawn = spawnId ? byId.get(spawnId) : undefined;
        if (spawn) {
          if (spawn.kind === "empty") spawn.kind = "spawn";
          target.scriptFields = {
            ...(target.scriptFields ?? {}), spawns: spawn.name,
          };
          apply();
        } else {
          ignore("références d'objets internes non résolues", "spawns");
        }
      } else if (/^(spawns|m_Materials)\.Array\.size$/.test(mod.propertyPath)) {
        apply();
      } else if (ref?.guid && /^(m_Sprite|m_Texture|m_MainTex|m_AlbedoMap|m_BaseMap)$/.test(rootField)) {
        if (await resolveTexture(ref.guid, `« ${target.name} »`)) {
          const { unresolved: _cleared, ...material } = target.material;
          target.material = {
            ...material,
            textureId: `imported:tex:${ref.guid}`,
            textureName: textureNameByGuid.get(ref.guid) ?? "",
          };
          apply();
        } else {
          target.material = {
            ...target.material,
            unresolved: `sprite/texture absent du zip (GUID …${ref.guid.slice(-6)}) — placeholder orange dans l'aperçu, référence conservée pour Unity`,
          };
          ignore("textures référencées absentes du zip", rootField);
        }
      } else if (ref?.guid && rootField === "m_Material") {
        await applyMaterialSlot(target, 0, ref.guid, ref.fileId);
        apply();
      } else if (ref?.guid) {
        ignore(
          "références d'assets non modélisées (audio, contrôleur, avatar, programme Udon, police…)",
          `${rootField} -> ${sourceNameByGuid.get(ref.guid) ?? `GUID …${ref.guid.slice(-6)}`}`,
        );
      } else if (ref && ref.fileId !== 0) {
        // Référence interne au prefab : résolue vers l'objet cloné et
        // conservée par nom dans les champs du script/composant.
        const refId = fileIdToObjectId.get(ref.fileId)
          ?? (mod.targetGuid
            ? guidFileIdToObjectId.get(`${mod.targetGuid}:${ref.fileId}`)
            : undefined);
        const refObject = refId ? byId.get(refId) : undefined;
        if (refObject && /^[A-Za-z_]\w*$/.test(rootField)) {
          target.scriptFields = {
            ...(target.scriptFields ?? {}),
            [mod.propertyPath]: refObject.name,
          };
          apply();
        } else {
          ignore("références d'objets internes non résolues", rootField);
        }
      } else if (/^(m_horizontalAlignment|m_verticalAlignment|m_overflowMode|m_Alignment)$/.test(rootField)
        && Number.isFinite(value)) {
        // Enums numériques TMP/UI Text (ADR-0044) : alignement et
        // débordement de la pancarte, pas des champs du catalogue.
        const vrc = normalizeVrc(target.vrc);
        if (rootField === "m_Alignment") {
          target.vrc = {
            ...vrc,
            uiText: {
              ...vrc.uiText, enabled: true,
              alignment: value % 3 === 0 ? "Left"
                : value % 3 === 2 ? "Right" : "Center",
              verticalAlignment: value < 3 ? "Top"
                : value > 5 ? "Bottom" : "Middle",
            },
          };
        } else {
          target.vrc = {
            ...vrc,
            textMeshPro: {
              ...vrc.textMeshPro, enabled: true,
              ...(rootField === "m_horizontalAlignment"
                ? {
                  alignment: (value === 1 ? "Left" : value === 4 ? "Right"
                    : value === 8 ? "Justified" : "Center") as typeof vrc.textMeshPro.alignment,
                }
                : rootField === "m_verticalAlignment"
                  ? {
                    verticalAlignment: (value === 1 ? "Top"
                      : value === 4 ? "Bottom" : "Middle") as typeof vrc.textMeshPro.verticalAlignment,
                  }
                  : {
                    overflowMode: (value === 1 ? "Ellipsis"
                      : value === 2 ? "Masking" : value === 3 ? "Truncate"
                      : "Overflow") as typeof vrc.textMeshPro.overflowMode,
                  }),
            },
          };
        }
        apply();
      } else if (catalogFieldFor(target, mod.propertyPath, className)) {
        const found = catalogFieldFor(target, mod.propertyPath, className)!;
        const vrc = normalizeVrc(target.vrc);
        const state = vrc[found.key as keyof typeof vrc];
        if (typeof state === "object") {
          const next: Record<string, unknown> = { ...(state as Record<string, unknown>), enabled: true };
          next[found.fieldKey] = found.type === "number" ? value
            : found.type === "boolean" ? mod.value !== "0" && mod.value !== "false"
            : mod.value.replace(/^"|"$/g, "");
          (vrc as unknown as Record<string, unknown>)[found.key] = next;
          target.vrc = vrc;
          apply();
        } else {
          ignore(categorize(mod.propertyPath), rootField);
        }
      } else if (/^[A-Za-z_]\w*(\.[A-Za-z_]\w*|\[\d+\])*$/.test(mod.propertyPath)
        && !rootField.startsWith("m_")
        && (target.scriptId || normalizeVrc(target.vrc).udonBehaviour)) {
        // Champ public du script Udon attaché : valeur conservée
        // (Inspector Udon + export), comme Unity la sérialise.
        target.scriptFields = {
          ...(target.scriptFields ?? {}),
          [mod.propertyPath]: mod.value,
        };
        apply();
      } else {
        const category = categorize(mod.propertyPath);
        if (category.includes("sans effet dans l'aperçu")) {
          noPreview(category, rootField);
        } else {
          ignore(category, rootField);
        }
      }
    }
    // Appariement des overrides matériau différés (ADR-0055) : le
    // .meta du modèle ne relie pas les fileID ModelImporter aux
    // nœuds (table vide), mais le nom du .mat désigne sa cible —
    // « MarvelStudios » -> nœud « Logo Marvel Studios » (matériau
    // embarqué « Marvel Studios · impression »), « FanionCarmin01 »
    // -> « Drapeau · trou 01 » slot « Fanion carmin », « EauCascade »
    // -> « Cascade · surface… », « PlanDuDomaine » -> « Plan du
    // domaine · impression ». Score par jetons (nom du nœud ×2, noms
    // des matériaux embarqués ×1), glouton décroissant, jamais deux
    // overrides sur le même nœud. Reste : si les overrides restants
    // partagent un seul .mat et égalent en nombre les nœuds mesh non
    // appariés (statue/plaque/socles Iron Man -> IronManVertexColor),
    // ils les couvrent tous. Sinon : signalé non appliqué, pas deviné.
    if (deferredMaterialMods.length) {
      const tokensOf = (name: string): Set<string> => new Set(
        name.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
          .normalize("NFD").replace(/[̀-ͯ]/g, "")
          .toLowerCase().split(/[^a-z0-9]+/)
          .filter((t) => t && !["de", "du", "des", "la", "le", "les", "et"].includes(t))
          .map((t) => (/^\d+$/.test(t) ? String(Number(t)) : t)),
      );
      const slotNamesOf = (o: GameObjectData): string[] =>
        (o.materials ?? [{ settings: o.material }])
          .map((s) => s.settings.sourceMaterialName ?? "");
      const matNameOf = (guid: string): string =>
        materialsByGuid.get(guid)?.name
        ?? baseName(pathByGuid.get(guid) ?? "").replace(/\.[^.]+$/, "");
      const scoreOf = (guid: string, o: GameObjectData): number => {
        const matTokens = tokensOf(matNameOf(guid));
        let score = 0;
        for (const token of tokensOf(o.name)) {
          if (matTokens.has(token)) score += 2;
        }
        for (const slotName of slotNamesOf(o)) {
          for (const token of tokensOf(slotName)) {
            if (matTokens.has(token)) score += 1;
          }
        }
        return score;
      };
      const slotIndexFor = (
        mod: { slotIndex: number; guid: string }, o: GameObjectData,
      ): number => {
        const matTokens = tokensOf(matNameOf(mod.guid));
        let best = -1;
        let bestScore = 0;
        slotNamesOf(o).forEach((slotName, i) => {
          let score = 0;
          for (const token of tokensOf(slotName)) {
            if (matTokens.has(token)) score += 1;
          }
          if (score > bestScore) { bestScore = score; best = i; }
        });
        return best >= 0 ? best : mod.slotIndex;
      };
      const pairs = deferredMaterialMods.flatMap((mod, modIndex) =>
        meshClones.map((o) => ({ mod, modIndex, o, score: scoreOf(mod.guid, o) })),
      ).filter((p) => p.score > 0)
        .sort((a, b) => b.score - a.score);
      const usedMods = new Set<number>();
      const usedClones = new Set<string>();
      for (const pair of pairs) {
        if (usedMods.has(pair.modIndex) || usedClones.has(pair.o.id)) continue;
        usedMods.add(pair.modIndex);
        usedClones.add(pair.o.id);
        await applyMaterialSlot(
          pair.o, slotIndexFor(pair.mod, pair.o), pair.mod.guid, pair.mod.fileId,
        );
        appliedMods++;
      }
      const remaining = deferredMaterialMods
        .map((mod, modIndex) => ({ mod, modIndex }))
        .filter(({ modIndex }) => !usedMods.has(modIndex));
      const unmatchedClones = meshClones.filter((o) => !usedClones.has(o.id));
      const remainingGuids = new Set(remaining.map(({ mod }) => mod.guid));
      if (remaining.length && remainingGuids.size === 1
        && remaining.length === unmatchedClones.length) {
        for (const [i, { mod }] of remaining.entries()) {
          const o = unmatchedClones[i];
          if (!o) continue;
          await applyMaterialSlot(o, slotIndexFor(mod, o), mod.guid, mod.fileId);
          appliedMods++;
        }
      } else {
        for (const { mod } of remaining) {
          ignore(
            "override matériau d'enfant de modèle sans table fileID, cible non identifiable par nom (non appliqué plutôt qu'au hasard)",
            `m_Materials -> ${matNameOf(mod.guid)}`,
          );
        }
      }
    }
    for (const [objectId, hint] of eulerHintByObject) {
      if (quatByObject.has(objectId)) continue;
      const target = byId.get(objectId);
      if (target) target.rot = hint;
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
    componentInfoByKey: Map<string, { cls: number; className: string }>;
    ambiguousGuidFileIds: Set<string>;
  }> => {
    const objects = detailed.scene.objects;
    const strippedResolved = new Map<number, string>();
    const guidFileIdToObjectId = new Map<string, string>();
    const ambiguousGuidFileIds = new Set<string>();
    const componentInfoByKey = new Map<string, { cls: number; className: string }>();
    // Racines dépliées dont le parent est un transform stripped
    // (instance parentée sous l'enfant d'un autre prefab, ADR-0042) :
    // reparentées après la boucle, quand tous les stripped sont
    // résolus — sinon la racine restait à la racine de la scène avec
    // sa position locale relative à l'enfant de prefab.
    const expandedRoots: { cloneRootId: string; transformParentFileId: number }[] = [];
    for (const instance of detailed.prefabInstances) {
      const placeholderIndex = objects.findIndex(
        (o) => o.id === instance.placeholderObjectId,
      );
      const placeholder = placeholderIndex >= 0 ? objects[placeholderIndex] : undefined;
      if (!placeholder) continue;
      if (stack.includes(instance.sourceGuid)) {
        importStats.prefabsUnresolved++;
        noteReason(unresolvedPrefabReasons, "prefab récursif (cycle) coupé", placeholder.name);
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
        noteReason(unresolvedPrefabReasons, reason, placeholder.name);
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
          // Même prefab imbriqué instancié plusieurs fois : la clé
          // guid:fileID désigne plusieurs objets. On la retire et on
          // la marque ambiguë plutôt que d'appliquer l'override de
          // l'un sur l'autre (deux bancs/arches déplacés d'un coup).
          const existing = guidFileIdToObjectId.get(key);
          if (existing && existing !== clonedId) {
            guidFileIdToObjectId.delete(key);
            ambiguousGuidFileIds.add(key);
          } else if (!ambiguousGuidFileIds.has(key)) {
            guidFileIdToObjectId.set(key, clonedId);
          }
        }
      }
      for (const key of template.ambiguousGuidFileIds ?? []) {
        ambiguousGuidFileIds.add(key);
        guidFileIdToObjectId.delete(key);
      }
      for (const [key, info] of template.componentInfoByKey) {
        componentInfoByKey.set(key, info);
      }
      await applyModifications(
        clones, cloneFileIdMap, cloneGuidFileIdMap,
        template.componentInfoByKey, cloneRootId, instance,
        {
          isModel: template.isModel,
          ambiguousGuidFileIds: template.ambiguousGuidFileIds,
          embeddedMeshDocs: detailed.embeddedMeshDocs,
        },
      );
      // Objets retirés dans l'instance (m_RemovedGameObjects) : le
      // clone et ses descendants disparaissent, comme dans Unity.
      const removedIds = new Set<string>();
      for (const ref of instance.removedGameObjects) {
        const removedId = (ref.guid
          ? cloneGuidFileIdMap.get(`${ref.guid}:${ref.fileId}`)
          : undefined) ?? cloneFileIdMap.get(ref.fileId);
        if (removedId) removedIds.add(removedId);
      }
      if (removedIds.size) {
        let grew = true;
        while (grew) {
          grew = false;
          for (const clone of clones) {
            if (clone.parentId && removedIds.has(clone.parentId)
              && !removedIds.has(clone.id)) {
              removedIds.add(clone.id);
              grew = true;
            }
          }
        }
        for (let i = clones.length - 1; i >= 0; i--) {
          if (removedIds.has(clones[i]?.id ?? "")) clones.splice(i, 1);
        }
      }
      // Composants retirés (m_RemovedComponents) : rendu/collider/
      // composant du catalogue éteint sur l'objet visé.
      for (const ref of instance.removedComponents) {
        const targetId = (ref.guid
          ? cloneGuidFileIdMap.get(`${ref.guid}:${ref.fileId}`)
          : undefined) ?? cloneFileIdMap.get(ref.fileId);
        const target = clones.find((o) => o.id === targetId);
        if (!target) continue;
        const info = template.componentInfoByKey.get(
          ref.guid ? `${ref.guid}:${ref.fileId}` : String(ref.fileId),
        ) ?? template.componentInfoByKey.get(String(ref.fileId));
        const cls = info?.cls ?? 0;
        if (cls === 23 || cls === 137 || cls === 212) {
          target.rendererEnabled = false;
        } else if (cls === 33) {
          delete target.meshAsset;
          if (target.kind === "cube") target.kind = "empty";
          target.rendererEnabled = false;
        } else if ([65, 135, 136].includes(cls)) {
          target.collider = "none";
        } else if (cls === 54) {
          target.rigidbody = { ...target.rigidbody, enabled: false };
        } else if (cls === 108) {
          target.light = { ...target.light, intensity: 0 };
        } else if (cls === 223) {
          target.vrc = setVrcComponentEnabled(target.vrc, "canvas", false);
        } else if (info?.className) {
          const classKey = UNITY_CLASS_TO_COMPONENT[info.className];
          if (classKey) {
            target.vrc = setVrcComponentEnabled(target.vrc, classKey, false);
            if (classKey === "uiImage" || classKey === "uiText"
              || classKey === "textMeshPro") {
              target.rendererEnabled = false;
            }
          }
        }
      }
      expandedRoots.push({
        cloneRootId, transformParentFileId: instance.transformParentFileId,
      });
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
    // Instances parentées sous l'enfant d'un autre prefab : la racine
    // dépliée prend le parent stripped résolu (ADR-0042).
    for (const { cloneRootId, transformParentFileId } of expandedRoots) {
      const parentId = strippedResolved.get(transformParentFileId);
      const root = objects.find((o) => o.id === cloneRootId);
      if (root && parentId && parentId !== cloneRootId) {
        root.parentId = parentId;
      }
    }
    // Niveaux LOD sur renderers stripped (enfants de prefab).
    for (const [strippedFileId, lod] of detailed.lodByStrippedFileId) {
      const objectId = strippedResolved.get(strippedFileId);
      const target = objects.find((o) => o.id === objectId);
      if (!target) continue;
      target.lodLevel = lod.level;
      if (lod.previewHidden) target.lodPreviewHidden = true;
      else delete target.rendererEnabled;
    }
    // Composants ajoutés sur un enfant de prefab (ADR-0042) : image,
    // texte, mesh, collider… posés dans la scène sur un banc/arche de
    // prefab. Sans eux, la pancarte ajoutée n'existait pas ici.
    for (const doc of detailed.addedComponentDocs) {
      const targetId = strippedResolved.get(doc.strippedGoFileId);
      const target = objects.find((o) => o.id === targetId);
      if (!target) continue;
      const body = doc.body;
      const enabled = !/^\s*m_Enabled:\s*0\s*$/m.test(body);
      if (doc.cls === 33) {
        const meshRef = /m_Mesh: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(body);
        if (meshRef?.[2]) {
          target.kind = "cube";
          target.meshAsset = {
            assetId: "", name: target.name, sourcePath: "",
            sourceGuid: meshRef[2].toLowerCase(),
            sourceFileId: Number(meshRef[1] ?? 0),
            boundsMin: [-0.5, -0.5, -0.5], boundsMax: [0.5, 0.5, 0.5],
            triangleCount: 0, unresolved: "mesh ajouté sur un enfant de prefab",
          };
          await resolveMeshObject(target, {
            fileId: Number(meshRef[1] ?? 0),
            guid: meshRef[2].toLowerCase(),
          }, false);
        } else if (meshRef
          && detailed.embeddedMeshDocs.has(Number(meshRef[1] ?? 0))) {
          // MeshFilter ajouté référençant un Mesh embarqué (ADR-0054).
          target.kind = "cube";
          resolveEmbeddedMesh(
            target,
            detailed.embeddedMeshDocs.get(Number(meshRef[1] ?? 0))!,
          );
        }
      } else if (doc.cls === 23 || doc.cls === 137) {
        const refs = [...body.matchAll(/- \{fileID: (-?\d+), guid: ([0-9a-fA-F]{32})/g)];
        for (const [i, m] of refs.entries()) {
          await applyMaterialSlot(
            target, i, (m[2] ?? "").toLowerCase(), Number(m[1] ?? 0),
          );
        }
        target.rendererEnabled = enabled ? undefined : false;
      } else if (doc.cls === 212) {
        const spriteRef = /m_Sprite: \{fileID: (-?\d+)(?:, guid: ([0-9a-fA-F]{32}))?/.exec(body);
        const sizeM = /m_Size: \{x: ([-\d.eE]+), y: ([-\d.eE]+)\}/.exec(body);
        const size: [number, number] = sizeM
          ? [Math.abs(Number(sizeM[1])), Math.abs(Number(sizeM[2]))] : [1, 1];
        if (target.kind === "empty") target.kind = "imageFrame";
        target.spriteSize = size;
        target.scale = [
          target.scale[0] * size[0]
            * (/^\s*m_FlipX:\s*1\s*$/m.test(body) ? -1 : 1),
          target.scale[1] * size[1]
            * (/^\s*m_FlipY:\s*1\s*$/m.test(body) ? -1 : 1),
          target.scale[2],
        ];
        target.rendererEnabled = enabled ? undefined : false;
        if (spriteRef?.[2]
          && await resolveTexture(spriteRef[2].toLowerCase(), `« ${target.name} »`)) {
          target.material = {
            ...target.material,
            textureId: `imported:tex:${spriteRef[2].toLowerCase()}`,
            textureName: textureNameByGuid.get(spriteRef[2].toLowerCase()) ?? "",
          };
        }
      } else if (doc.cls === 102) {
        const text = decodeUnityYamlScalar(
          /^\s*m_Text:\s*(.*)$/m.exec(body)?.[1] ?? "",
        );
        const vrc = normalizeVrc(target.vrc);
        target.vrc = {
          ...vrc,
          textMeshPro: { ...vrc.textMeshPro, enabled: true, text },
        };
        if (target.kind === "empty") target.kind = "textPanel";
      } else if ([65, 135, 136].includes(doc.cls)) {
        target.collider = doc.cls === 65 ? "box"
          : doc.cls === 135 ? "sphere" : "capsule";
        target.isTrigger = /^\s*m_IsTrigger:\s*1\s*$/m.test(body);
      } else if (doc.cls === 223) {
        target.vrc = setVrcComponentEnabled(target.vrc, "canvas", enabled);
        if (target.kind === "empty") target.kind = "uiCanvas";
      } else if (doc.cls === 114 && doc.className) {
        const classKey = UNITY_CLASS_TO_COMPONENT[doc.className];
        if (classKey) {
          target.vrc = setVrcComponentEnabled(target.vrc, classKey, enabled);
          if (target.kind === "empty") {
            if (classKey === "uiImage") target.kind = "uiImage";
            else if (classKey === "uiText" || classKey === "textMeshPro") target.kind = "uiText";
            else if (classKey === "uiButton") target.kind = "uiButton";
          }
          const rawText = /^\s*m_(?:text|Text):\s*(.*)$/m.exec(body)?.[1];
          const text = rawText === undefined
            ? undefined : decodeUnityYamlScalar(rawText);
          if (text && (classKey === "textMeshPro" || classKey === "uiText")) {
            const vrc = normalizeVrc(target.vrc);
            target.vrc = classKey === "textMeshPro"
              ? {
                ...vrc,
                textMeshPro: {
                  ...vrc.textMeshPro, enabled: true, text,
                  // m_isOrthographic (ADR-0053) : TMP 3D hors Canvas
                  // (0, texte × 0,1) vs UGUI Canvas (1).
                  ...(/^\s*m_isOrthographic:/m.test(body)
                    ? {
                      orthographic:
                        /^\s*m_isOrthographic:\s*1\s*$/m.test(body),
                    }
                    : {}),
                  ...(/^\s*m_fontSize:\s*([-\d.eE]+)/m.exec(body)?.[1]
                    ? {
                      fontSize: Number(
                        /^\s*m_fontSize:\s*([-\d.eE]+)/m.exec(body)?.[1],
                      ),
                    }
                    : {}),
                },
              }
              : { ...vrc, uiText: { ...vrc.uiText, enabled: true, text } };
          }
          if (classKey === "uiImage") {
            const spriteRef = /m_(?:Sprite|Texture): \{fileID: -?\d+, guid: ([0-9a-fA-F]{32})/.exec(body);
            if (spriteRef?.[1]) {
              const spriteGuid = spriteRef[1].toLowerCase();
              if (await resolveTexture(spriteGuid, `« ${target.name} »`)) {
                const { unresolved: _cleared, ...material } = target.material;
                target.material = {
                  ...material,
                  textureId: `imported:tex:${spriteGuid}`,
                  textureName: textureNameByGuid.get(spriteGuid) ?? "",
                };
              } else {
                target.material = {
                  ...target.material,
                  unresolved: `sprite/texture absent du zip (GUID …${spriteGuid.slice(-6)}) — placeholder orange dans l'aperçu, référence conservée pour Unity`,
                };
              }
            }
          }
        }
      }
    }
    // Meshes / terrains référencés par GUID, et meshes embarqués
    // dans ce fichier (référence fileID sans GUID, ADR-0054).
    for (const [objectId, ref] of detailed.meshRefByObjectId) {
      const o = objects.find((candidate) => candidate.id === objectId);
      if (!o || !o.meshAsset || o.meshAsset.assetId) continue;
      if (ref.guid) {
        await resolveMeshObject(o, ref, false);
      } else {
        const doc = detailed.embeddedMeshDocs.get(ref.fileId);
        if (doc) resolveEmbeddedMesh(o, doc);
      }
    }
    for (const [objectId, ref] of detailed.terrainRefByObjectId) {
      const o = objects.find((candidate) => candidate.id === objectId);
      if (o && o.meshAsset && !o.meshAsset.assetId) {
        await resolveMeshObject(o, ref, true);
      }
    }
    // Sprites / images UI référencés par GUID : texture du zip sur le
    // matériau (le plan d'aperçu prend la taille du rect/sprite).
    for (const [objectId, ref] of detailed.spriteRefByObjectId) {
      const o = objects.find((candidate) => candidate.id === objectId);
      if (!o || !ref.guid) continue;
      if (await resolveTexture(ref.guid, `« ${o.name} »`)) {
        const { unresolved: _cleared, ...material } = o.material;
        o.material = {
          ...material,
          textureId: `imported:tex:${ref.guid}`,
          textureName: textureNameByGuid.get(ref.guid) ?? "",
        };
      } else {
        // Sprite/texture absent du zip : placeholder orange nommé
        // dans l'aperçu, pas un plan blanc silencieux (ADR-0044).
        o.material = {
          ...o.material,
          unresolved: `sprite/texture absent du zip (GUID …${ref.guid.slice(-6)}) — placeholder orange dans l'aperçu, référence conservée pour Unity`,
        };
      }
    }
    // Matériaux unresolved dont le GUID est en fait un modèle du
    // zip (sous-asset glTFast/FBX) ou le built-in Unity : résolus
    // depuis le matériau embarqué / par défaut, pas en filaire
    // orange sur un objet résolu (ADR-0047).
    for (const o of objects) {
      const slots = o.materials ?? [{
        color: o.color, roughness: o.roughness, metalness: o.metalness,
        settings: o.material,
      }];
      for (const [i, slot] of slots.entries()) {
        const guid = slot.settings.sourceMaterialGuid;
        if (!slot.settings.unresolved || !guid) continue;
        const path = pathByGuid.get(guid);
        if (guid === "0000000000000000f000000000000000"
          || guid === "0000000000000000e000000000000000"
          || (path && ["fbx", "obj", "gltf", "glb"].includes(extOf(path)))) {
          await applyMaterialSlot(o, i, guid);
        } else if (path && extOf(path) === "asset"
          && normalizeVrc(o.vrc).textMeshPro.enabled) {
          // Matériau de police TMP (sous-asset de l'asset de
          // police .asset, porté par le MeshRenderer du
          // TextMeshPro 3D) : pas un .mat absent — sans cela une
          // étiquette placeholder « Libellé » couvrait chaque
          // bouton importé (ADR-0053). Provenance GUID conservée.
          const { unresolved: _cleared, ...settings } = slot.settings;
          const cleared = { ...slot, settings };
          if (o.materials) o.materials[i] = cleared;
          if (i === 0) o.material = settings;
        }
      }
    }
    // Layout RectTransform final (ADR-0042) : après dépliage et
    // reparentages, le parent Canvas réel donne la taille de référence
    // des ancres — pancartes/images à leur vraie place.
    layoutRectTransforms(objects);
    normalizeVrcWorldObjects(objects);
    return {
      stripped: strippedResolved, guidFileIdToObjectId,
      componentInfoByKey, ambiguousGuidFileIds,
    };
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
            onUnrecognizedComponents: collectUnrecognized,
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
        const componentInfoByKey = new Map(processed.componentInfoByKey);
        for (const [fileId, info] of detailed.componentInfoByFileId) {
          componentInfoByKey.set(String(fileId), info);
          componentInfoByKey.set(`${guid}:${fileId}`, info);
        }
        return {
          objects, fileIdToObjectId, guidFileIdToObjectId,
          componentInfoByKey,
          rootObjectId: root.id,
          ambiguousGuidFileIds: processed.ambiguousGuidFileIds,
        };
      }
      if (["fbx", "obj", "gltf", "glb"].includes(ext)) {
        // Prefab de modèle : quand le fichier a PLUSIEURS nœuds de
        // tête (ou glTF, importé par glTFast), Unity crée une racine
        // d'instance identité au-dessus des nœuds. Quand un FBX/OBJ a
        // UN seul nœud de tête, ce nœud EST la racine d'instance
        // Unity (fileID 100000/400000, renommée au nom du fichier) :
        // les modifications d'instance remplacent ses composantes de
        // transform. L'ancienne racine synthétique systématique
        // composait le quaternion d'instance (qui contient déjà la
        // pré-rotation d'axe du nœud racine, ex. -90° X Blender) AVEC
        // celle du nœud enfant : bancs/clôtures tournés deux fois,
        // pièces éclatées autour du pivot (ADR-0044, capture vallée).
        const model = await loadModel(guid);
        if (!model) {
          templateErrorByGuid.set(
            guid, modelErrorByGuid.get(guid) ?? "modèle illisible",
          );
          return null;
        }
        const templateScene: SceneData = { name: baseName(path), objects: [], scripts: [] };
        const nodeObjects: GameObjectData[] = [];
        for (const node of model.nodes) {
          const o = makeObject(node.geometryIndex >= 0 ? "cube" : "empty", templateScene);
          o.name = node.name;
          // Nœud caché du modèle (FBX Visibility 0 / glTF
          // KHR_node_visibility) : inactif comme à l'import Unity,
          // pas un élément blanc visible (ADR-0051).
          if (node.visible === false) o.active = false;
          o.pos = [...node.pos];
          o.rot = [...node.rotDeg];
          o.scale = [...node.scale];
          const picked = node.geometryIndex >= 0
            ? model.geometries[node.geometryIndex] : undefined;
          if (picked && picked.geometry.triangleCount === 0) {
            const reason = `géométrie « ${picked.name} » de « ${baseName(path)} » vide (0 triangle exploitable) — placeholder aux bounds, fichier d'origine conservé pour Unity`;
            importStats.meshesUnresolved++;
            noteReason(unresolvedMeshReasons, reason, `« ${node.name} » (${baseName(path)})`);
            o.meshAsset = {
              assetId: "", name: picked.name, sourcePath: relProjectPath(path),
              sourceGuid: guid, sourceFileId: 0,
              boundsMin: picked.geometry.boundsMin,
              boundsMax: picked.geometry.boundsMax,
              triangleCount: 0, unresolved: reason,
            };
          } else if (picked) {
            const assetId = meshAssetId(guid, model, node.geometryIndex);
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
            } else if (model.format === "fbx"
              && node.materialIndices !== undefined) {
              // Géométrie FBX sans aucun matériau connecté : support
              // de collision invisible dans Unity (« Collision
              // tablier passerelle », « Collision escalier
              // terrasse » de la vallée — les seuls nœuds sans
              // matériau du FBX réel, panneaux blancs entre les
              // garde-corps et marches blanches sur la capture
              // v50). Sans ça, l'objet gardait la couleur par
              // défaut opaque. Mesh/collider/sélection conservés,
              // renderer désactivé comme Unity (ADR-0052). OBJ et
              // glTF gardent leur matériau par défaut (spec glTF :
              // blanc) : seul le FBX sans matériau est un support.
              o.rendererEnabled = false;
              noteReason(
                invisibleSupportReasons,
                "géométrie FBX sans matériau connecté (support de collision invisible dans Unity, renderer désactivé dans l'aperçu, mesh et collider conservés)",
                `« ${node.name} » (${baseName(path)})`,
              );
            }
          }
          nodeObjects.push(o);
        }
        const topIndices = model.nodes
          .map((node, i) => (node.parentIndex < 0 ? i : -1))
          .filter((i) => i >= 0);
        const mergeSingleRoot = (ext === "fbx" || ext === "obj")
          && topIndices.length === 1;
        let root: GameObjectData;
        let objects: GameObjectData[];
        if (mergeSingleRoot) {
          // Le nœud de tête unique devient la racine d'instance, au
          // nom du fichier comme dans Unity ; son transform local
          // (pré-rotation d'axe comprise) est celui que les mods
          // d'instance remplacent composante par composante.
          root = nodeObjects[topIndices[0] ?? 0] ?? nodeObjects[0]!;
          root.name = stripExt(baseName(path));
          root.parentId = null;
          objects = nodeObjects;
          model.nodes.forEach((node, i) => {
            const o = nodeObjects[i];
            if (o && o !== root) {
              o.parentId = node.parentIndex >= 0
                ? nodeObjects[node.parentIndex]?.id ?? root.id
                : root.id;
            }
          });
        } else {
          root = makeObject("empty", templateScene);
          root.name = stripExt(baseName(path));
          objects = [root, ...nodeObjects];
          model.nodes.forEach((node, i) => {
            const o = nodeObjects[i];
            if (o) {
              o.parentId = node.parentIndex >= 0
                ? nodeObjects[node.parentIndex]?.id ?? root.id
                : root.id;
            }
          });
        }
        // Mapping fileID -> nœud par la table du .meta (ADR-0042) :
        // les overrides d'enfant (dossier de banc déplacé, arche
        // tournée) visent enfin le bon nœud. Nom de géométrie -> nœud
        // qui la porte ; nom de nœud -> premier nœud de ce nom.
        const fileIdToObjectId = new Map<number, string>();
        const guidFileIdToObjectId = new Map<string, string>();
        const fileIdNames = modelFileIdNamesByGuid.get(guid);
        if (fileIdNames) {
          for (const [fileId, { cls, name }] of fileIdNames) {
            // Racine du modèle importé : fileID conventionnels Unity
            // 100000 (GameObject) / 400000 (Transform) — ils visent la
            // racine d'instance (nœud de tête unique fusionné, ou
            // racine synthétique multi-têtes), jamais un nœud enfant
            // du même nom (ADR-0043/0044).
            if (fileId === 100000 || fileId === 400000) {
              fileIdToObjectId.set(fileId, root.id);
              guidFileIdToObjectId.set(`${guid}:${fileId}`, root.id);
              continue;
            }
            const candidates = nodeObjects.filter((o, i) => cls === 213
              ? o.meshAsset?.name === name
              : o.name === name || model.nodes[i]?.name === name
                || o.meshAsset?.name === name);
            // Nom porté par plusieurs nœuds (pièces « Cube » répétées
            // d'un banc) : cible indécidable, non mappée — l'override
            // sera signalé plutôt qu'appliqué au mauvais nœud.
            const nodeObject = candidates.length === 1 ? candidates[0] : undefined;
            if (nodeObject) {
              fileIdToObjectId.set(fileId, nodeObject.id);
              guidFileIdToObjectId.set(`${guid}:${fileId}`, nodeObject.id);
            }
          }
        }
        return {
          objects,
          fileIdToObjectId,
          guidFileIdToObjectId,
          componentInfoByKey: new Map(),
          rootObjectId: root.id,
          isModel: true,
        };
      }
      templateErrorByGuid.set(
        guid,
        ext === "blend"
          ? `modèle .blend « ${baseName(path)} » : Unity l'importe via Blender, le navigateur ne le décode pas — placeholder visible au nom/transform de l'instance, exporte-le en FBX/glTF depuis Blender pour le voir ici`
          : `source de prefab au format .${ext} non décodée dans le navigateur (« ${baseName(path)} », formats chargés : .prefab/FBX/OBJ/glTF/GLB) — placeholder visible au nom/transform de l'instance, exporte le modèle en FBX/glTF pour le voir ici`,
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
        onUnrecognizedComponents: collectUnrecognized,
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
    // Matériaux rafraîchis depuis les .mat du zip (ADR-0057) : la
    // scène JSON d'un export ancien figeait albédos délavés/blancs,
    // le réimport (bandeau compris, zip conservé = notre export) ne
    // changeait rien visuellement. Scène + prefabs du projet.
    const refreshedMaterials = refreshExactSceneMaterials(scene.objects)
      + refreshExactSceneMaterials((metaPrefabs ?? []).map((pf) => pf.data));
    if (refreshedMaterials > 0) {
      warnings.push(
        `[Matériaux] ${refreshedMaterials} slot(s) matériau rafraîchi(s) depuis les .mat du zip : les couleurs/réglages figés dans la scène JSON de l'export (ancien importeur) ne masquent plus les .mat source.`,
      );
    }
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
          // Pas de collectUnrecognized ici : ces prefabs sont déjà
          // comptés via leur dépliage en scène (évite le double compte).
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
        productName = decodeUnityYamlScalar(
          /^\s*productName:\s*(.+)$/m.exec(text)?.[1] ?? "",
        );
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

  // Bilan honnête et regroupé de l'import (ADR-0038/0040) : une ligne
  // par catégorie, comptée, avec exemples — jamais 41 lignes ni des
  // noms de champs bruts.
  const grouped = (map: Map<string, number>, max = 8): string =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([reason, count]) => `${count}× ${reason}${examplesText(reason)}`)
      .join(" ; ");
  if (importStats.prefabsUnresolved > 0) {
    warnings.push(
      `[Prefabs] ${importStats.prefabsUnresolved} instance(s) non dépliée(s), placeholder visible au nom/transform de l'instance : ${grouped(unresolvedPrefabReasons)}.`,
    );
  }
  if (invisibleSupportReasons.size > 0) {
    warnings.push(
      `[Meshes] Supports invisibles : ${grouped(invisibleSupportReasons)}.`,
    );
  }
  if (embeddedMeshReasons.size > 0) {
    warnings.push(
      `[Meshes] Embarqués décodés : ${grouped(embeddedMeshReasons)}.`,
    );
  }
  if (importStats.meshesUnresolved > 0) {
    warnings.push(
      `[Meshes] ${importStats.meshesUnresolved} mesh(es) non résolu(s), placeholder à l'échelle des bounds quand ils sont connus (1 m sinon, dit dans la raison) : ${grouped(unresolvedMeshReasons)}.`,
    );
  }
  const noPreviewTotal = [...noPreviewMods.values()].reduce((a, b) => a + b, 0);
  const ignoredTotal = [...ignoredModCategories.values()].reduce((a, b) => a + b, 0);
  if (appliedMods > 0 || ignoredTotal > 0 || noPreviewTotal > 0) {
    warnings.push(
      `[Prefabs] Modifications d'instance : ${appliedMods} appliquée(s)`
      + `${noPreviewTotal ? `, ${noPreviewTotal} comprise(s) mais sans effet dans l'aperçu (${grouped(noPreviewMods, 4)})` : ""}`
      + `${ignoredTotal ? `, ${ignoredTotal} non appliquée(s) — ${grouped(ignoredModCategories)} — valeurs du prefab source conservées pour celles-ci, vérifie dans Unity` : ""}.`,
    );
  }
  if (unrecognizedComponents.size > 0) {
    const total = [...unrecognizedComponents.values()].reduce((a, b) => a + b, 0);
    const names = [...unrecognizedComponents.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([name, count]) => `${name} ×${count}`)
      .join(", ");
    warnings.push(
      `[Composants] ${total} composant(s) non modélisé(s) dans l'éditeur (objets et transforms conservés, réglages à vérifier dans Unity) : ${names}${unrecognizedComponents.size > 14 ? `, et ${unrecognizedComponents.size - 14} autre(s) type(s)` : ""}.`,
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
  if (textureInfoReasons.size > 0) {
    warnings.push(`[Textures] ${grouped(textureInfoReasons)}.`);
  }
  if (unresolvedTextureReasons.size > 0) {
    warnings.push(
      `[Textures] Non affichées dans l'aperçu (couleur du matériau conservée, fichiers d'origine réinclus à l'export quand ils sont dans le zip) : ${grouped(unresolvedTextureReasons)}.`,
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
  // Tampon d'import (ADR-0045) : version d'importeur + zip/scène
  // d'origine, sur la scène elle-même (solo/room/export). Quand
  // l'importeur avancera, l'ouverture de ce projet proposera le
  // réimport au lieu de laisser croire que « ça a rien changé ».
  scene = {
    ...scene,
    importMeta: {
      importerVersion: IMPORTER_VERSION,
      fileName: opts.fileName ?? "",
      scenePath: chosen.path,
      importedAt: Date.now(),
    },
  };
  const attachedScriptCount = scene.objects.filter((o) => o.scriptId).length;
  const summary = `Projet « ${projectName} » (éditeur v${APP_VERSION}, importeur zip v${IMPORTER_VERSION}) : scène ${chosen.path}, ${scene.objects.length} GameObjects, `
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
    warnings: [...new Set(warnings)],
    summary,
    worldPositionsText: formatWorldPositionsDiagnostic(scene),
  };
}
