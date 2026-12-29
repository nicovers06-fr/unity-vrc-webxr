// Assets 3D importés d'un projet Unity réel (ADR-0038) : parseurs maison,
// sans dépendance, pour les formats qu'Unity importe nativement et qu'on
// retrouve dans les zips de projet VRChat :
//   - FBX binaire ET ASCII (géométries, hiérarchie de Models, normales/UV)
//   - OBJ (groupes o/g)
//   - glTF / GLB (buffers embarqués ou .bin externe fourni par l'appelant)
//   - TerrainData Unity (.asset YAML, heightmap uint16)
//   - Mesh .asset YAML quand les sommets y sont en clair (ancien format)
//   - Texture2D .asset YAML (formats non compressés + DXT1/DXT5 décodés
//     maison) et RenderTexture .asset (dimensions, placeholder explicite)
//   - Géométries FBX sans faces (ADR-0040) : cibles de blendshape
//     (Geometry « Shape », sommets épars + Indexes, ex. les « Phase
//     01–11 » d'un FBX d'écume animée), lignes (Edges / polygones à
//     2 sommets) et nuages de points — représentées honnêtement
//     (rubans/marqueurs) ou signalées en groupe, jamais en 11 lignes
//     « sans sommets exploitables » ; médias FBX embarqués (Video/
//     Content) extraits comme textures du modèle.
//
// Convention de coordonnées : ces formats sont droitiers ; Unity est
// gaucher (Y haut, +Z vers l'avant). Comme l'import Unity, on convertit
// dans le repère Unity en miroirant l'axe « droite » et en gardant
// haut et avant : miroir X pour OBJ/FBX Y-haut (conversion d'axes
// FBX SDK d'Unity : Up et Front préservés, CoordAxis nié — miroiter
// Z à la place tournait tout le modèle FBX de 180° autour de Y par
// rapport à Unity : bancs/pancartes de la vallée alpine à l'opposé
// des interactions, pancarte « Mon Portfolio » lue en miroir par
// l'arrière, ADR-0050 ; le modèle de la vallée est un FBX converti
// depuis un glb, pas un glTF, ce qui avait fait accuser glTFast à
// tort en ADR-0046), miroir X aussi pour glTF/GLB (convention
// glTFast ≥ 4.x : l'avant glTF +Z reste l'avant Unity +Z),
// conversion d'axes complète pour FBX (GlobalSettings
// Up/Front/CoordAxis, ex. Z-haut), sens des triangles inversé quand
// la conversion miroite.
// L'échelle FBX suit UnitScaleFactor (cm -> m), comme le ModelImporter
// d'Unity avec « Use File Scale » ; projectZip applique ensuite les
// réglages du .meta (globalScale / useFileScale) par-dessus.
//
// Transforms de nœuds (ADR-0039) : le transform complet est composé en
// matrice avant décomposition — FBX PreRotation/PostRotation, pivots,
// offsets, RotationOrder, GeometricTranslation/Rotation/Scaling
// (cuits dans la géométrie du nœud, comme Unity), glTF matrix. Les
// ignorer plaçait les objets très loin de leur vrai emplacement.
//
// Matériaux embarqués : comme Unity, un modèle importé porte ses
// matériaux (FBX Material + textures liées, OBJ mtllib/usemtl, glTF
// materials/images) et ses sous-meshes (groupes par matériau). Sans
// eux, une instance FBX/OBJ/glTF n'avait aucune texture : le YAML de
// scène ne contient pas les matériaux du modèle, Unity les crée à
// l'import du modèle.
//
// Ce module est pur (aucun DOM) : testé par client/test-imported-assets.ts.
// La persistance (IndexedDB) vit dans importedAssetStore.ts, la résolution
// GUID -> fichier du zip dans projectZip.ts.
import {
  FBX_ROTATION_ORDERS, decomposeMat4Unity, invertAffineMat4,
  mat4FromQuat, multiplyMat4, quatFromEulerDegOrder, scaleMat4,
  translationMat4, transformPoint,
  type Mat4, type QuatTuple, type Vec3Tuple,
} from "./unityTransform";
import { decodeUnityMeshYaml, unityMeshBounds } from "./unityMesh";

export type { Vec3Tuple } from "./unityTransform";

/** Sous-mesh : plage d'index (triangles × 3) pour un matériau. */
export interface ImportedGeometryGroup {
  start: number;
  count: number;
  /** Position du matériau dans la liste du nœud (renderer Unity). */
  materialIndex: number;
}

export interface ImportedGeometry {
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  /**
   * Couleurs de sommets RGB linéaires (FBX LayerElementColor, glTF
   * COLOR_0, canal couleur d'un Mesh Unity), alignées sur positions.
   * Absent = le modèle n'en porte pas (ADR-0055).
   */
  colors?: Float32Array | null;
  index: Uint32Array;
  boundsMin: Vec3Tuple;
  boundsMax: Vec3Tuple;
  triangleCount: number;
  /** Sous-meshes par matériau (absent = un seul matériau). */
  groups?: ImportedGeometryGroup[];
}

/**
 * Matériau embarqué d'un modèle (FBX/OBJ/glTF), comme ceux qu'Unity
 * crée à l'import. Les textures sont référencées par nom/URI de fichier
 * (résolu dans le zip par projectZip) ou par image embarquée.
 */
export interface ImportedEmbeddedMaterial {
  name: string;
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
  emissionColor: string;
  emissionIntensity: number;
  cutoff: number;
  doubleSided: boolean;
  renderMode: "" | "opaque" | "cutout" | "fade" | "transparent";
  albedoTextureRef?: string;
  normalTextureRef?: string;
  emissionTextureRef?: string;
  /** Index dans ImportedModel.images (texture embarquée glTF/FBX). */
  albedoImageIndex?: number;
  normalImageIndex?: number;
  emissionImageIndex?: number;
}

export interface ImportedEmbeddedImage {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export interface ImportedModelNode {
  name: string;
  parentIndex: number; // -1 = racine
  pos: Vec3Tuple;
  rotDeg: Vec3Tuple;
  scale: Vec3Tuple;
  /** Index dans geometries, ou -1 (nœud vide / armature). */
  geometryIndex: number;
  /** Indices dans ImportedModel.materials, ordre du renderer Unity. */
  materialIndices?: number[];
  /** Nœud caché dans le fichier (FBX Visibility 0, glTF
   * KHR_node_visibility) : GameObject inactif comme à l'import
   * Unity, pas un élément blanc visible (ADR-0051). Absent = visible. */
  visible?: boolean;
}

export interface ImportedModel {
  format: "fbx" | "obj" | "gltf" | "glb" | "terrain" | "mesh-asset";
  geometries: { name: string; geometry: ImportedGeometry }[];
  nodes: ImportedModelNode[];
  materials?: ImportedEmbeddedMaterial[];
  images?: ImportedEmbeddedImage[];
  /** Mètres par unité du fichier (FBX UnitScaleFactor/100), si connu. */
  fileUnitScale?: number;
  warnings: string[];
}

export class ImportedAssetError extends Error {}

function fail(message: string): never {
  throw new ImportedAssetError(message);
}

function computeBounds(positions: Float32Array): { min: Vec3Tuple; max: Vec3Tuple } {
  const min: Vec3Tuple = [Infinity, Infinity, Infinity];
  const max: Vec3Tuple = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      const v = positions[i + axis] ?? 0;
      if (v < (min[axis] ?? 0)) min[axis] = v;
      if (v > (max[axis] ?? 0)) max[axis] = v;
    }
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

function finishGeometry(
  positions: Float32Array,
  normals: Float32Array | null,
  uvs: Float32Array | null,
  index: Uint32Array,
  colors?: Float32Array | null,
): ImportedGeometry {
  const { min, max } = computeBounds(positions);
  return {
    positions, normals, uvs, index,
    ...(colors?.length ? { colors } : {}),
    boundsMin: min, boundsMax: max,
    triangleCount: Math.floor(index.length / 3),
  };
}

/** Normales calculées par face (repli quand le fichier n'en fournit pas). */
function computeFlatNormals(positions: Float32Array, index: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = (index[t] ?? 0) * 3, b = (index[t + 1] ?? 0) * 3, c = (index[t + 2] ?? 0) * 3;
    const ux = (positions[b] ?? 0) - (positions[a] ?? 0);
    const uy = (positions[b + 1] ?? 0) - (positions[a + 1] ?? 0);
    const uz = (positions[b + 2] ?? 0) - (positions[a + 2] ?? 0);
    const vx = (positions[c] ?? 0) - (positions[a] ?? 0);
    const vy = (positions[c + 1] ?? 0) - (positions[a + 1] ?? 0);
    const vz = (positions[c + 2] ?? 0) - (positions[a + 2] ?? 0);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const base of [a, b, c]) {
      normals[base] = (normals[base] ?? 0) + nx;
      normals[base + 1] = (normals[base + 1] ?? 0) + ny;
      normals[base + 2] = (normals[base + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const len = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0) || 1;
    normals[i] = (normals[i] ?? 0) / len;
    normals[i + 1] = (normals[i + 1] ?? 0) / len;
    normals[i + 2] = (normals[i + 2] ?? 0) / len;
  }
  return normals;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const rgbHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0")).join("")}`;

/**
 * Réordonne les triangles par matériau et produit les groupes
 * (sous-meshes Unity) : l'index est trié par materialIndex croissant,
 * chaque groupe est une plage contiguë.
 */
function groupIndexByMaterial(
  index: number[],
  triMaterial: number[],
): { index: Uint32Array; groups?: ImportedGeometryGroup[] } {
  const triCount = Math.floor(index.length / 3);
  const order = Array.from({ length: triCount }, (_, i) => i)
    .sort((a, b) => (triMaterial[a] ?? 0) - (triMaterial[b] ?? 0));
  const out = new Uint32Array(index.length);
  const groups: ImportedGeometryGroup[] = [];
  order.forEach((tri, pos) => {
    out[pos * 3] = index[tri * 3] ?? 0;
    out[pos * 3 + 1] = index[tri * 3 + 1] ?? 0;
    out[pos * 3 + 2] = index[tri * 3 + 2] ?? 0;
    const materialIndex = triMaterial[tri] ?? 0;
    const last = groups[groups.length - 1];
    if (last && last.materialIndex === materialIndex) last.count += 3;
    else groups.push({ start: pos * 3, count: 3, materialIndex });
  });
  return groups.length > 1 ? { index: out, groups } : { index: out };
}

/** Transforme une géométrie par une matrice affine (positions + normales). */
export function transformGeometry(
  geometry: ImportedGeometry, m: Mat4,
): ImportedGeometry {
  const positions = new Float32Array(geometry.positions.length);
  for (let i = 0; i + 2 < geometry.positions.length; i += 3) {
    const p = transformPoint(m, [
      geometry.positions[i] ?? 0,
      geometry.positions[i + 1] ?? 0,
      geometry.positions[i + 2] ?? 0,
    ]);
    positions[i] = p[0]; positions[i + 1] = p[1]; positions[i + 2] = p[2];
  }
  let normals: Float32Array | null = null;
  if (geometry.normals) {
    // Normales : inverse-transposée de la partie linéaire.
    const inv = invertAffineMat4(m);
    normals = new Float32Array(geometry.normals.length);
    for (let i = 0; i + 2 < geometry.normals.length; i += 3) {
      const nx = geometry.normals[i] ?? 0;
      const ny = geometry.normals[i + 1] ?? 0;
      const nz = geometry.normals[i + 2] ?? 0;
      let ox = (inv[0] ?? 0) * nx + (inv[4] ?? 0) * ny + (inv[8] ?? 0) * nz;
      let oy = (inv[1] ?? 0) * nx + (inv[5] ?? 0) * ny + (inv[9] ?? 0) * nz;
      let oz = (inv[2] ?? 0) * nx + (inv[6] ?? 0) * ny + (inv[10] ?? 0) * nz;
      const len = Math.hypot(ox, oy, oz) || 1;
      ox /= len; oy /= len; oz /= len;
      normals[i] = ox; normals[i + 1] = oy; normals[i + 2] = oz;
    }
  }
  const { min, max } = computeBounds(positions);
  return {
    ...geometry, positions, normals,
    boundsMin: min, boundsMax: max,
  };
}

/**
 * Échelle globale d'import (ModelImporter globalScale / useFileScale du
 * .meta, appliqués par projectZip) : géométries et translations des
 * nœuds sont multipliées, les échelles locales restent — le monde
 * entier est multiplié par `factor`, comme dans Unity.
 */
export function scaleImportedModel(model: ImportedModel, factor: number): ImportedModel {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return model;
  const m = scaleMat4([factor, factor, factor]);
  return {
    ...model,
    geometries: model.geometries.map((g) => ({
      name: g.name, geometry: transformGeometry(g.geometry, m),
    })),
    nodes: model.nodes.map((n) => ({
      ...n,
      pos: [n.pos[0] * factor, n.pos[1] * factor, n.pos[2] * factor],
    })),
  };
}

// ------------------------------------------------- Textures TGA / PSD
// Unity importe nativement TGA et PSD ; le navigateur ne les décode
// pas. Décodeurs maison (pur, testés) -> RGBA -> BMP 32 bits (lisible
// par TextureLoader, orientation standard bas-haut comme un PNG).

export interface DecodedTexture {
  width: number;
  height: number;
  /** RGBA, ligne du haut d'abord. */
  rgba: Uint8Array;
}

/** TGA non compressé/RLE, niveaux de gris, palette, 16/24/32 bpp. */
export function decodeTga(bytes: Uint8Array): DecodedTexture {
  if (bytes.length < 18) fail("TGA trop petit pour être une image.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const idLength = bytes[0] ?? 0;
  const colorMapType = bytes[1] ?? 0;
  const imageType = bytes[2] ?? 0;
  const colorMapStart = view.getUint16(3, true);
  const colorMapLength = view.getUint16(5, true);
  const colorMapDepth = bytes[7] ?? 0;
  const width = view.getUint16(12, true);
  const height = view.getUint16(14, true);
  const depth = bytes[16] ?? 0;
  const descriptor = bytes[17] ?? 0;
  if (!width || !height) fail("TGA sans dimensions.");
  if (![1, 2, 3, 9, 10, 11].includes(imageType)) {
    fail(`TGA type ${imageType} non pris en charge (types 1/2/3/9/10/11 seulement).`);
  }
  let at = 18 + idLength;
  const palette: number[][] = [];
  if (colorMapType === 1) {
    const entryBytes = Math.ceil(colorMapDepth / 8);
    for (let i = 0; i < colorMapLength; i++) {
      palette.push(readTgaPixel(bytes, at + i * entryBytes, colorMapDepth));
    }
    at += colorMapLength * entryBytes;
  }
  const pixelBytes = Math.ceil(depth / 8);
  const total = width * height;
  const pixels: number[][] = [];
  const readOne = (offset: number): number[] => {
    if (imageType === 1 || imageType === 9) {
      const idx = depth === 8 ? (bytes[offset] ?? 0)
        : view.getUint16(offset, true);
      return palette[idx - colorMapStart] ?? palette[idx] ?? [255, 0, 255, 255];
    }
    return readTgaPixel(bytes, offset, depth);
  };
  if (imageType >= 9) {
    // RLE : paquets brut (0xxxxxxx) / répété (1xxxxxxx).
    while (pixels.length < total && at < bytes.length) {
      const header = bytes[at] ?? 0;
      at += 1;
      const count = (header & 0x7f) + 1;
      if (header & 0x80) {
        const px = readOne(at);
        at += pixelBytes;
        for (let i = 0; i < count; i++) pixels.push(px);
      } else {
        for (let i = 0; i < count; i++) {
          pixels.push(readOne(at));
          at += pixelBytes;
        }
      }
    }
  } else {
    for (let i = 0; i < total; i++) {
      pixels.push(readOne(at));
      at += pixelBytes;
    }
  }
  if (pixels.length < total) fail("TGA tronqué : données d'image incomplètes.");
  const flipY = (descriptor & 0x20) === 0; // origine bas-gauche par défaut
  const flipX = (descriptor & 0x10) !== 0;
  const rgba = new Uint8Array(total * 4);
  for (let y = 0; y < height; y++) {
    const srcY = flipY ? height - 1 - y : y;
    for (let x = 0; x < width; x++) {
      const srcX = flipX ? width - 1 - x : x;
      const px = pixels[srcY * width + srcX] ?? [0, 0, 0, 255];
      const o = (y * width + x) * 4;
      rgba[o] = px[0] ?? 0;
      rgba[o + 1] = px[1] ?? 0;
      rgba[o + 2] = px[2] ?? 0;
      rgba[o + 3] = px[3] ?? 255;
    }
  }
  return { width, height, rgba };
}

function readTgaPixel(bytes: Uint8Array, at: number, depth: number): number[] {
  if (depth === 8) {
    const v = bytes[at] ?? 0;
    return [v, v, v, 255];
  }
  if (depth === 16) {
    const v = (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
    const r = ((v >> 10) & 31) * 255 / 31;
    const g = ((v >> 5) & 31) * 255 / 31;
    const b = (v & 31) * 255 / 31;
    return [r, g, b, (v & 0x8000) ? 255 : 0];
  }
  if (depth === 24) return [bytes[at + 2] ?? 0, bytes[at + 1] ?? 0, bytes[at] ?? 0, 255];
  if (depth === 32) {
    return [bytes[at + 2] ?? 0, bytes[at + 1] ?? 0, bytes[at] ?? 0, bytes[at + 3] ?? 255];
  }
  return fail(`TGA ${depth} bits/pixel non pris en charge (8/16/24/32 seulement).`);
}

/**
 * PSD : image composite fusionnée (celle qu'Unity importe), 8/16 bits,
 * gris/RVB/CMJN, brut ou RLE PackBits par plan de canal.
 */
export function decodePsd(bytes: Uint8Array): DecodedTexture {
  if (bytes.length < 26
    || bytes[0] !== 0x38 || bytes[1] !== 0x42 || bytes[2] !== 0x50 || bytes[3] !== 0x53) {
    fail("PSD illisible : signature 8BPS absente.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = view.getUint16(12, false);
  const height = view.getUint32(14, false);
  const width = view.getUint32(18, false);
  const depth = view.getUint16(22, false);
  const colorMode = view.getUint16(24, false);
  if (!width || !height || (depth !== 8 && depth !== 16)) {
    fail(`PSD ${depth} bits non pris en charge (8/16 seulement).`);
  }
  if (![1, 3, 4].includes(colorMode)) {
    fail(`PSD mode couleur ${colorMode} non pris en charge (gris/RVB/CMJN seulement).`);
  }
  let at = 26;
  const skipSection = (lengthBytes: number): void => {
    const len = lengthBytes === 4
      ? view.getUint32(at, false) : Number(view.getBigUint64(at, false));
    at += lengthBytes + len;
  };
  skipSection(4); // données du mode couleur
  skipSection(4); // ressources image
  skipSection(4); // calques + masques (le composite suit)
  if (at + 2 > bytes.length) fail("PSD tronqué : image composite absente.");
  const compression = view.getUint16(at, false);
  at += 2;
  const planeSize = width * height;
  const bytesPerSample = depth / 8;
  const planes: Uint8Array[] = [];
  if (compression === 0) {
    for (let c = 0; c < channels; c++) {
      const plane = new Uint8Array(planeSize);
      for (let i = 0; i < planeSize; i++) {
        plane[i] = bytes[at + i * bytesPerSample] ?? 0;
      }
      at += planeSize * bytesPerSample;
      planes.push(plane);
    }
  } else if (compression === 1) {
    // RLE : table des longueurs de lignes (uint16 par ligne et canal),
    // puis PackBits ligne par ligne, canal par canal.
    at += channels * height * 2;
    for (let c = 0; c < channels; c++) {
      const plane = new Uint8Array(planeSize);
      let filled = 0;
      while (filled < planeSize && at < bytes.length) {
        const header = (bytes[at] ?? 0) << 24 >> 24; // int8
        at += 1;
        if (header >= 0) {
          const count = header + 1;
          for (let i = 0; i < count && filled < planeSize; i++) {
            plane[filled++] = bytes[at] ?? 0;
            at += bytesPerSample;
          }
        } else if (header !== -128) {
          const count = -header + 1;
          const value = bytes[at] ?? 0;
          at += bytesPerSample;
          for (let i = 0; i < count && filled < planeSize; i++) {
            plane[filled++] = value;
          }
        }
      }
      planes.push(plane);
    }
  } else {
    fail(`PSD compression ${compression} non prise en charge (brut/RLE seulement).`);
  }
  const rgba = new Uint8Array(planeSize * 4);
  const ch = (c: number, i: number): number => planes[c]?.[i] ?? 0;
  for (let i = 0; i < planeSize; i++) {
    const o = i * 4;
    if (colorMode === 1) {
      const v = ch(0, i);
      rgba[o] = v; rgba[o + 1] = v; rgba[o + 2] = v;
      rgba[o + 3] = channels > 1 ? ch(1, i) : 255;
    } else if (colorMode === 3) {
      rgba[o] = ch(0, i); rgba[o + 1] = ch(1, i); rgba[o + 2] = ch(2, i);
      rgba[o + 3] = channels > 3 ? ch(3, i) : 255;
    } else {
      // CMJN PSD : valeurs inversées (255 = pas d'encre).
      const c = 255 - ch(0, i), m = 255 - ch(1, i);
      const y = 255 - ch(2, i), k = 255 - ch(3, i);
      rgba[o] = 255 - Math.min(255, c + k);
      rgba[o + 1] = 255 - Math.min(255, m + k);
      rgba[o + 2] = 255 - Math.min(255, y + k);
      rgba[o + 3] = channels > 4 ? ch(4, i) : 255;
    }
  }
  return { width, height, rgba };
}

/** Encode RGBA (haut d'abord) en BMP 32 bits bas-haut, lisible navigateur. */
export function encodeBmp32(tex: DecodedTexture): Uint8Array {
  const { width, height, rgba } = tex;
  const rowBytes = width * 4;
  const dataSize = rowBytes * height;
  const out = new Uint8Array(54 + dataSize);
  const view = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d; // "BM"
  view.setUint32(2, out.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positif = lignes bas-haut
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true);
  view.setUint32(34, dataSize, true);
  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const s = (srcY * width + x) * 4;
      const d = 54 + y * rowBytes + x * 4;
      out[d] = rgba[s + 2] ?? 0;
      out[d + 1] = rgba[s + 1] ?? 0;
      out[d + 2] = rgba[s] ?? 0;
      out[d + 3] = rgba[s + 3] ?? 255;
    }
  }
  return out;
}

// ---------------------------------------------------------------- OBJ

/** Nom du fichier .mtl référencé par un OBJ (mtllib), si présent. */
export function objMaterialLibraryName(text: string): string {
  const m = /^\s*mtllib\s+(.+)$/m.exec(text);
  return m?.[1]?.trim().replace(/^"|"$/g, "") ?? "";
}

function parseMtl(text: string): Map<string, ImportedEmbeddedMaterial> {
  const materials = new Map<string, ImportedEmbeddedMaterial>();
  let current: ImportedEmbeddedMaterial | null = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const parts = trimmed.split(/\s+/);
    const head = (parts[0] ?? "").toLowerCase();
    const nums = parts.slice(1).map(Number);
    if (head === "newmtl") {
      const name = parts.slice(1).join(" ").trim() || "Material";
      current = {
        name, color: "#ffffff", roughness: 0.5, metalness: 0, opacity: 1,
        emissionColor: "#000000", emissionIntensity: 0, cutoff: 0.5,
        doubleSided: false, renderMode: "",
      };
      materials.set(name, current);
    } else if (!current) continue;
    else if (head === "kd" && nums.length >= 3) {
      current.color = rgbHex(nums[0] ?? 1, nums[1] ?? 1, nums[2] ?? 1);
    } else if (head === "ke" && nums.length >= 3) {
      const intensity = Math.max(nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0);
      if (intensity > 0) {
        current.emissionIntensity = Math.min(8, intensity);
        current.emissionColor = rgbHex(
          (nums[0] ?? 0) / intensity, (nums[1] ?? 0) / intensity,
          (nums[2] ?? 0) / intensity,
        );
      }
    } else if (head === "d" && nums.length >= 1) {
      current.opacity = clamp01(nums[0] ?? 1);
      if (current.opacity < 1) current.renderMode = "transparent";
    } else if (head === "tr" && nums.length >= 1) {
      current.opacity = clamp01(1 - (nums[0] ?? 0));
      if (current.opacity < 1) current.renderMode = "transparent";
    } else if (head === "ns" && nums.length >= 1) {
      // Exposant spéculaire Phong -> roughness approchée.
      current.roughness = clamp01(1 - Math.sqrt(clamp01((nums[0] ?? 0) / 1000)));
    } else if (head === "map_kd") {
      current.albedoTextureRef = parts.slice(1).join(" ").trim();
    } else if (head === "map_bump" || head === "bump" || head === "norm") {
      current.normalTextureRef = parts.slice(1).join(" ").trim();
    } else if (head === "map_ke") {
      current.emissionTextureRef = parts.slice(1).join(" ").trim();
    }
  }
  return materials;
}

export function parseObj(
  text: string, fileName = "model.obj", mtlText?: string,
): ImportedModel {
  const verts: number[] = [];
  const uvsRaw: number[] = [];
  const normalsRaw: number[] = [];
  const mtlMaterials = mtlText ? parseMtl(mtlText) : new Map();
  const materials: ImportedEmbeddedMaterial[] = [];
  const materialIndexByName = new Map<string, number>();
  const materialFor = (name: string): number => {
    const known = materialIndexByName.get(name);
    if (known !== undefined) return known;
    const fromMtl = mtlMaterials.get(name);
    materials.push(fromMtl ?? {
      name, color: "#ffffff", roughness: 0.5, metalness: 0, opacity: 1,
      emissionColor: "#000000", emissionIntensity: 0, cutoff: 0.5,
      doubleSided: false, renderMode: "",
    });
    materialIndexByName.set(name, materials.length - 1);
    return materials.length - 1;
  };
  interface Group {
    name: string;
    faces: { corners: [number, number, number][]; material: number }[];
  }
  const groups: Group[] = [];
  let current: Group = { name: fileName.replace(/\.obj$/i, ""), faces: [] };
  groups.push(current);
  let currentMaterial = -1;
  const resolve = (raw: string, count: number): number => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n === 0) return -1;
    return n > 0 ? n - 1 : count + n;
  };
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const parts = trimmed.split(/\s+/);
    const head = parts[0];
    // OBJ droitier Y-haut -> Unity gaucher : miroir X, comme l'import
    // Unity des modèles (haut et avant préservés, droite niée).
    if (head === "v") verts.push(-(Number(parts[1]) || 0), Number(parts[2]) || 0, Number(parts[3]) || 0);
    else if (head === "vt") uvsRaw.push(Number(parts[1]) || 0, Number(parts[2]) || 0);
    else if (head === "vn") normalsRaw.push(-(Number(parts[1]) || 0), Number(parts[2]) || 0, Number(parts[3]) || 0);
    else if (head === "usemtl") {
      const name = parts.slice(1).join(" ").trim();
      currentMaterial = name ? materialFor(name) : -1;
    } else if (head === "o" || head === "g") {
      const name = parts.slice(1).join(" ").trim();
      if (name) {
        if (current.faces.length) {
          current = { name, faces: [] };
          groups.push(current);
        } else current.name = name;
      }
    } else if (head === "f") {
      const corners: [number, number, number][] = [];
      for (const token of parts.slice(1)) {
        const [v, vt, vn] = token.split("/");
        corners.push([
          resolve(v ?? "", verts.length / 3),
          vt ? resolve(vt, uvsRaw.length / 2) : -1,
          vn ? resolve(vn, normalsRaw.length / 3) : -1,
        ]);
      }
      // Triangulation en éventail, sens inversé (miroir X).
      for (let i = 1; i + 1 < corners.length; i++) {
        const a = corners[0], b = corners[i + 1], c = corners[i];
        if (a && b && c) {
          current.faces.push({ corners: [a, b, c], material: currentMaterial });
        }
      }
    }
  }
  const geometries: ImportedModel["geometries"] = [];
  const nodes: ImportedModelNode[] = [];
  for (const group of groups) {
    if (!group.faces.length) continue;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    const triMaterial: number[] = [];
    // Matériaux du groupe, ordre de première apparition (renderer Unity).
    const groupMaterials: number[] = [];
    const localMaterial = (global: number): number => {
      const at = groupMaterials.indexOf(global);
      if (at >= 0) return at;
      groupMaterials.push(global);
      return groupMaterials.length - 1;
    };
    const dedup = new Map<string, number>();
    let hasUv = false;
    let hasNormal = false;
    for (const face of group.faces) {
      triMaterial.push(face.material >= 0 ? localMaterial(face.material) : 0);
      if (face.material < 0 && !groupMaterials.length) groupMaterials.push(-1);
      for (const [vi, ti, ni] of face.corners) {
        const key = `${vi}/${ti}/${ni}`;
        let id = dedup.get(key);
        if (id === undefined) {
          id = positions.length / 3;
          dedup.set(key, id);
          positions.push(verts[vi * 3] ?? 0, verts[vi * 3 + 1] ?? 0, verts[vi * 3 + 2] ?? 0);
          if (ni >= 0) {
            hasNormal = true;
            normals.push(normalsRaw[ni * 3] ?? 0, normalsRaw[ni * 3 + 1] ?? 0, normalsRaw[ni * 3 + 2] ?? 0);
          } else normals.push(0, 1, 0);
          if (ti >= 0) {
            hasUv = true;
            uvs.push(uvsRaw[ti * 2] ?? 0, uvsRaw[ti * 2 + 1] ?? 0);
          } else uvs.push(0, 0);
        }
        index.push(id);
      }
    }
    const posArr = new Float32Array(positions);
    const grouped = groupIndexByMaterial(index, triMaterial);
    const geometry = finishGeometry(
      posArr,
      hasNormal ? new Float32Array(normals) : computeFlatNormals(posArr, grouped.index),
      hasUv ? new Float32Array(uvs) : null,
      grouped.index,
    );
    if (grouped.groups) geometry.groups = grouped.groups;
    geometries.push({ name: group.name, geometry });
    nodes.push({
      name: group.name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
      scale: [1, 1, 1], geometryIndex: geometries.length - 1,
      materialIndices: groupMaterials.filter((m) => m >= 0),
    });
  }
  if (!geometries.length) fail(`OBJ sans face exploitable : ${fileName}`);
  return {
    format: "obj", geometries, nodes,
    ...(materials.length ? { materials } : {}),
    warnings: [],
  };
}

// ---------------------------------------------------------------- glTF

interface GltfAccessor {
  bufferView?: number; byteOffset?: number; componentType: number;
  count: number; type: string; normalized?: boolean;
}
interface GltfBufferView { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }

const GLTF_COMPONENT_SIZE: Record<number, number> = {
  5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4,
};
const GLTF_TYPE_COUNT: Record<string, number> = {
  SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16,
};

function readGltfAccessor(
  accessor: GltfAccessor,
  views: GltfBufferView[],
  buffers: Uint8Array[],
): Float64Array {
  const view = views[accessor.bufferView ?? -1];
  if (!view) fail("glTF : accessor sans bufferView (sparse non pris en charge).");
  const buffer = buffers[view.buffer];
  if (!buffer) fail("glTF : buffer externe introuvable dans le zip.");
  const compSize = GLTF_COMPONENT_SIZE[accessor.componentType] ?? 4;
  const comps = GLTF_TYPE_COUNT[accessor.type] ?? 1;
  const stride = view.byteStride && view.byteStride > compSize * comps
    ? view.byteStride : compSize * comps;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const dataView = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const out = new Float64Array(accessor.count * comps);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < comps; c++) {
      const at = start + i * stride + c * compSize;
      let value: number;
      switch (accessor.componentType) {
        case 5120: value = dataView.getInt8(at); break;
        case 5121: value = dataView.getUint8(at); break;
        case 5122: value = dataView.getInt16(at, true); break;
        case 5123: value = dataView.getUint16(at, true); break;
        case 5125: value = dataView.getUint32(at, true); break;
        default: value = dataView.getFloat32(at, true);
      }
      if (accessor.normalized) {
        const max = accessor.componentType === 5121 ? 255
          : accessor.componentType === 5123 ? 65535
          : accessor.componentType === 5120 ? 127 : 32767;
        value = Math.max(-1, value / max);
      }
      out[i * comps + c] = value;
    }
  }
  return out;
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s/g, "");
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * glTF/GLB : géométries + hiérarchie de nœuds. Les buffers externes
 * (.bin) sont fournis par l'appelant via `externalBuffer(uri)`.
 */
export function parseGltf(
  bytes: Uint8Array,
  fileName = "model.gltf",
  externalBuffer?: (uri: string) => Uint8Array | null,
): ImportedModel {
  const isGlb = bytes.length >= 12
    && new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === 0x46546c67;
  let jsonText: string;
  let binChunk: Uint8Array | null = null;
  if (isGlb) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 12;
    jsonText = "";
    while (at + 8 <= bytes.length) {
      const len = view.getUint32(at, true);
      const type = view.getUint32(at + 4, true);
      const data = bytes.subarray(at + 8, at + 8 + len);
      if (type === 0x4e4f534a) jsonText = new TextDecoder().decode(data);
      else if (type === 0x004e4942) binChunk = data;
      at += 8 + len;
    }
    if (!jsonText) fail(`GLB sans chunk JSON : ${fileName}`);
  } else {
    jsonText = new TextDecoder().decode(bytes);
  }
  interface GltfTextureInfo { index: number }
  let gltf: {
    buffers?: { uri?: string; byteLength: number }[];
    bufferViews?: GltfBufferView[];
    accessors?: GltfAccessor[];
    meshes?: {
      name?: string;
      primitives: {
        attributes: Record<string, number>; indices?: number;
        mode?: number; material?: number;
      }[];
    }[];
    nodes?: {
      name?: string; mesh?: number; children?: number[];
      translation?: number[]; rotation?: number[]; scale?: number[];
      matrix?: number[];
      extensions?: {
        KHR_node_visibility?: { visible?: boolean };
      };
    }[];
    scenes?: { nodes?: number[] }[];
    scene?: number;
    materials?: {
      name?: string;
      pbrMetallicRoughness?: {
        baseColorFactor?: number[];
        baseColorTexture?: GltfTextureInfo;
        metallicFactor?: number;
        roughnessFactor?: number;
      };
      normalTexture?: GltfTextureInfo & { scale?: number };
      emissiveTexture?: GltfTextureInfo;
      emissiveFactor?: number[];
      alphaMode?: string;
      alphaCutoff?: number;
      doubleSided?: boolean;
    }[];
    textures?: { source?: number; name?: string }[];
    images?: {
      uri?: string; mimeType?: string; bufferView?: number; name?: string;
    }[];
  };
  try {
    gltf = JSON.parse(jsonText) as typeof gltf;
  } catch (err) {
    fail(`glTF illisible (${fileName}) : ${err instanceof Error ? err.message : String(err)}`);
  }
  const buffers: Uint8Array[] = (gltf.buffers ?? []).map((buffer, i) => {
    if (!buffer.uri) {
      if (i === 0 && binChunk) return binChunk;
      return fail(`glTF : buffer ${i} sans URI hors GLB.`);
    }
    if (buffer.uri.startsWith("data:")) {
      const comma = buffer.uri.indexOf(",");
      return base64ToBytes(buffer.uri.slice(comma + 1));
    }
    const external = externalBuffer?.(decodeURIComponent(buffer.uri));
    if (!external) fail(`glTF : buffer externe « ${buffer.uri} » introuvable dans le zip.`);
    return external;
  });
  const views = gltf.bufferViews ?? [];
  const accessors = gltf.accessors ?? [];
  const warnings: string[] = [];

  // Images : embarquées (bufferView/data URI) ou externes (URI fichier,
  // résolue dans le zip par projectZip comme les textures Unity).
  const images: ImportedEmbeddedImage[] = [];
  const imageRefByIndex = new Map<number, { ref?: string; imageIndex?: number }>();
  (gltf.images ?? []).forEach((image, i) => {
    const name = image.name ?? `image${i}`;
    if (image.bufferView !== undefined) {
      const view = views[image.bufferView];
      const buffer = view ? buffers[view.buffer] : undefined;
      if (view && buffer) {
        const start = view.byteOffset ?? 0;
        images.push({
          name,
          mime: image.mimeType ?? "image/png",
          bytes: buffer.slice(start, start + view.byteLength),
        });
        imageRefByIndex.set(i, { imageIndex: images.length - 1 });
        return;
      }
    }
    if (image.uri?.startsWith("data:")) {
      const comma = image.uri.indexOf(",");
      const mime = /data:([^;,]+)/.exec(image.uri)?.[1] ?? "image/png";
      images.push({ name, mime, bytes: base64ToBytes(image.uri.slice(comma + 1)) });
      imageRefByIndex.set(i, { imageIndex: images.length - 1 });
      return;
    }
    if (image.uri) {
      imageRefByIndex.set(i, { ref: decodeURIComponent(image.uri) });
    }
  });
  const textureRef = (
    info: GltfTextureInfo | undefined,
  ): { ref?: string; imageIndex?: number } => {
    if (!info) return {};
    const source = gltf.textures?.[info.index]?.source;
    return source === undefined ? {} : (imageRefByIndex.get(source) ?? {});
  };
  const materials: ImportedEmbeddedMaterial[] = (gltf.materials ?? []).map(
    (mat, i) => {
      const pbr = mat.pbrMetallicRoughness ?? {};
      const base = pbr.baseColorFactor ?? [1, 1, 1, 1];
      const albedo = textureRef(pbr.baseColorTexture);
      const normal = textureRef(mat.normalTexture);
      const emission = textureRef(mat.emissiveTexture);
      const emissive = mat.emissiveFactor ?? [0, 0, 0];
      const intensity = Math.max(emissive[0] ?? 0, emissive[1] ?? 0, emissive[2] ?? 0);
      return {
        name: mat.name ?? `Material${i}`,
        color: rgbHex(base[0] ?? 1, base[1] ?? 1, base[2] ?? 1),
        roughness: clamp01(pbr.roughnessFactor ?? 1),
        metalness: clamp01(pbr.metallicFactor ?? 1),
        opacity: clamp01(base[3] ?? 1),
        emissionColor: intensity > 0
          ? rgbHex(
            (emissive[0] ?? 0) / intensity, (emissive[1] ?? 0) / intensity,
            (emissive[2] ?? 0) / intensity,
          )
          : "#000000",
        emissionIntensity: Math.min(8, intensity),
        cutoff: clamp01(mat.alphaCutoff ?? 0.5),
        doubleSided: mat.doubleSided === true,
        renderMode: mat.alphaMode === "MASK" ? "cutout"
          : mat.alphaMode === "BLEND" ? "transparent" : "opaque",
        ...(albedo.ref ? { albedoTextureRef: albedo.ref } : {}),
        ...(albedo.imageIndex !== undefined
          ? { albedoImageIndex: albedo.imageIndex } : {}),
        ...(normal.ref ? { normalTextureRef: normal.ref } : {}),
        ...(normal.imageIndex !== undefined
          ? { normalImageIndex: normal.imageIndex } : {}),
        ...(emission.ref ? { emissionTextureRef: emission.ref } : {}),
        ...(emission.imageIndex !== undefined
          ? { emissionImageIndex: emission.imageIndex } : {}),
      };
    },
  );

  const geometries: ImportedModel["geometries"] = [];
  const geometryIndexByMesh: number[] = [];
  const materialIndicesByMesh: number[][] = [];
  (gltf.meshes ?? []).forEach((mesh, meshIndex) => {
    // Primitives fusionnées, groupes par matériau (sous-meshes Unity).
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const triMaterial: number[] = [];
    const meshMaterials: number[] = [];
    const localMaterial = (global: number): number => {
      const at = meshMaterials.indexOf(global);
      if (at >= 0) return at;
      meshMaterials.push(global);
      return meshMaterials.length - 1;
    };
    let hasUv = false;
    let hasNormal = false;
    let hasColor = false;
    for (const primitive of mesh.primitives) {
      if (primitive.mode !== undefined && primitive.mode !== 4) {
        warnings.push(`glTF « ${mesh.name ?? meshIndex} » : primitive mode ${primitive.mode} ignorée (triangles seulement).`);
        continue;
      }
      const posAcc = accessors[primitive.attributes.POSITION ?? -1];
      if (!posAcc) continue;
      const pos = readGltfAccessor(posAcc, views, buffers);
      const base = positions.length / 3;
      for (let i = 0; i + 2 < pos.length; i += 3) {
        // glTFast : miroir X (avant +Z préservé), pas miroir Z.
        positions.push(-(pos[i] ?? 0), pos[i + 1] ?? 0, pos[i + 2] ?? 0);
      }
      const normalAcc = primitive.attributes.NORMAL !== undefined
        ? accessors[primitive.attributes.NORMAL] : undefined;
      if (normalAcc) {
        hasNormal = true;
        const nor = readGltfAccessor(normalAcc, views, buffers);
        for (let i = 0; i + 2 < nor.length; i += 3) {
          normals.push(-(nor[i] ?? 0), nor[i + 1] ?? 0, nor[i + 2] ?? 0);
        }
      } else {
        for (let i = 0; i < posAcc.count; i++) normals.push(0, 1, 0);
      }
      const uvAcc = primitive.attributes.TEXCOORD_0 !== undefined
        ? accessors[primitive.attributes.TEXCOORD_0] : undefined;
      if (uvAcc) {
        hasUv = true;
        const uv = readGltfAccessor(uvAcc, views, buffers);
        for (let i = 0; i + 1 < uv.length; i += 2) uvs.push(uv[i] ?? 0, 1 - (uv[i + 1] ?? 0));
      } else {
        for (let i = 0; i < posAcc.count; i++) uvs.push(0, 0);
      }
      // Couleurs de sommets COLOR_0 (linéaires, VEC3 ou VEC4).
      const colorAcc = primitive.attributes.COLOR_0 !== undefined
        ? accessors[primitive.attributes.COLOR_0] : undefined;
      if (colorAcc) {
        hasColor = true;
        const col = readGltfAccessor(colorAcc, views, buffers);
        const comps = GLTF_TYPE_COUNT[colorAcc.type] ?? 3;
        for (let i = 0; i < posAcc.count; i++) {
          colors.push(
            col[i * comps] ?? 1, col[i * comps + 1] ?? 1,
            col[i * comps + 2] ?? 1,
          );
        }
      } else {
        for (let i = 0; i < posAcc.count; i++) colors.push(1, 1, 1);
      }
      const local = primitive.material !== undefined
        ? localMaterial(primitive.material) : 0;
      const triStart = index.length / 3;
      if (primitive.indices !== undefined) {
        const idxAcc = accessors[primitive.indices];
        if (idxAcc) {
          const idx = readGltfAccessor(idxAcc, views, buffers);
          for (let t = 0; t + 2 < idx.length; t += 3) {
            index.push(base + (idx[t] ?? 0), base + (idx[t + 2] ?? 0), base + (idx[t + 1] ?? 0));
          }
        }
      } else {
        for (let t = 0; t + 2 < posAcc.count; t += 3) index.push(base + t, base + t + 2, base + t + 1);
      }
      for (let t = triStart; t < index.length / 3; t++) triMaterial.push(local);
    }
    if (!positions.length) {
      geometryIndexByMesh.push(-1);
      materialIndicesByMesh.push([]);
      return;
    }
    const posArr = new Float32Array(positions);
    const grouped = groupIndexByMaterial(index, triMaterial);
    const geometry = finishGeometry(
      posArr,
      hasNormal ? new Float32Array(normals) : computeFlatNormals(posArr, grouped.index),
      hasUv ? new Float32Array(uvs) : null,
      grouped.index,
      hasColor ? new Float32Array(colors) : null,
    );
    if (grouped.groups) geometry.groups = grouped.groups;
    geometries.push({ name: mesh.name ?? `Mesh${meshIndex}`, geometry });
    geometryIndexByMesh.push(geometries.length - 1);
    materialIndicesByMesh.push(meshMaterials);
  });
  if (!geometries.length) fail(`glTF sans géométrie exploitable : ${fileName}`);
  const nodes: ImportedModelNode[] = [];
  const gltfNodes = gltf.nodes ?? [];
  // Conversion repère glTF (droitier) -> Unity (gaucher) : miroir X,
  // comme glTFast ≥ 4.x (l'avant +Z glTF reste l'avant +Z Unity ;
  // position (-x, y, z), quaternion (x, -y, -z, w)). Miroiter Z —
  // l'ancien code — diffère d'un demi-tour Y : sous une racine
  // d'instance tournée de -180° (vallée alpine), bancs, pancartes et
  // portails tombaient à l'opposé de leurs interactions Unity
  // (diagnostic positions monde, ADR-0046). Conjugaison de matrice
  // (rotation exacte, pas d'euler approché) puis décomposition Unity :
  // la hiérarchie parent/enfants reste exacte, node.matrix compris.
  const mirrorX: Mat4 = [
    -1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
  const visit = (nodeIndex: number, parentIndex: number): void => {
    const node = gltfNodes[nodeIndex];
    if (!node) return;
    const myIndex = nodes.length;
    let local: Mat4;
    if (node.matrix && node.matrix.length === 16) {
      // glTF : matrice column-major.
      const cm = node.matrix;
      local = [
        cm[0] ?? 1, cm[4] ?? 0, cm[8] ?? 0, cm[12] ?? 0,
        cm[1] ?? 0, cm[5] ?? 1, cm[9] ?? 0, cm[13] ?? 0,
        cm[2] ?? 0, cm[6] ?? 0, cm[10] ?? 1, cm[14] ?? 0,
        0, 0, 0, 1,
      ];
    } else {
      const t = node.translation ?? [0, 0, 0];
      const q = node.rotation ?? [0, 0, 0, 1];
      const s = node.scale ?? [1, 1, 1];
      local = multiplyMat4(
        translationMat4([t[0] ?? 0, t[1] ?? 0, t[2] ?? 0]),
        multiplyMat4(
          mat4FromQuat([q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1] as QuatTuple),
          scaleMat4([s[0] ?? 1, s[1] ?? 1, s[2] ?? 1]),
        ),
      );
    }
    const unity = multiplyMat4(mirrorX, multiplyMat4(local, mirrorX));
    const { pos, rotDeg, scale } = decomposeMat4Unity(unity);
    nodes.push({
      name: node.name ?? `Node${nodeIndex}`,
      parentIndex,
      pos, rotDeg, scale,
      geometryIndex: node.mesh !== undefined ? (geometryIndexByMesh[node.mesh] ?? -1) : -1,
      materialIndices: node.mesh !== undefined
        ? (materialIndicesByMesh[node.mesh] ?? []) : [],
      ...(node.extensions?.KHR_node_visibility?.visible === false
        ? { visible: false } : {}),
    });
    for (const child of node.children ?? []) visit(child, myIndex);
  };
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes
    ?? gltfNodes.map((_, i) => i).filter((i) =>
      !gltfNodes.some((n) => (n.children ?? []).includes(i)));
  for (const root of roots) visit(root, -1);
  if (!nodes.length) {
    geometries.forEach((g, i) => nodes.push({
      name: g.name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
      scale: [1, 1, 1], geometryIndex: i,
      materialIndices: materialIndicesByMesh[i] ?? [],
    }));
  }
  return {
    format: isGlb ? "glb" : "gltf", geometries, nodes,
    ...(materials.length ? { materials } : {}),
    ...(images.length ? { images } : {}),
    warnings,
  };
}

// ---------------------------------------------------------------- FBX

interface FbxNode {
  name: string;
  // Uint8Array = propriété binaire « R » (média embarqué Video/Content) :
  // les octets sont conservés tels quels, jamais décodés en texte.
  props: (number | string | boolean | bigint | Float64Array | Int32Array | BigInt64Array | Uint8Array)[];
  children: FbxNode[];
}

const fbxChild = (node: FbxNode, name: string): FbxNode | undefined =>
  node.children.find((c) => c.name === name);
const fbxChildren = (node: FbxNode, name: string): FbxNode[] =>
  node.children.filter((c) => c.name === name);

function parseFbxBinary(bytes: Uint8Array): FbxNode {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // En-tête : "Kaydara FBX Binary  \0" + 2 octets + version uint32 à 23.
  const version = view.getUint32(23, true);
  const wide = version >= 7500;
  const decoder = new TextDecoder("utf-8");
  const readArray = (at: number, type: string): { value: Float64Array | Int32Array | BigInt64Array; next: number } => {
    const length = view.getUint32(at, true);
    const encoding = view.getUint32(at + 4, true);
    const compressedLength = view.getUint32(at + 8, true);
    let data = bytes.subarray(at + 12, at + 12 + compressedLength);
    if (encoding === 1) {
      // zlib : décompression synchrone indisponible partout ; on tente
      // DecompressionStream via le chemin async de l'appelant — ici on
      // signale proprement (voir parseFbx qui pré-décompresse).
      throw new ImportedAssetError("FBX : tableau compressé zlib non pré-décompressé.");
    }
    const elemSize = type === "d" || type === "l" ? 8 : type === "f" || type === "i" ? 4 : 1;
    data = data.subarray(0, length * elemSize);
    const copy = new Uint8Array(data.length);
    copy.set(data);
    let value: Float64Array | Int32Array | BigInt64Array;
    if (type === "d") value = new Float64Array(copy.buffer);
    else if (type === "f") value = Float64Array.from(new Float32Array(copy.buffer));
    else if (type === "i") value = new Int32Array(copy.buffer);
    else if (type === "l") value = new BigInt64Array(copy.buffer);
    else value = Float64Array.from(copy);
    return { value, next: at + 12 + compressedLength };
  };
  const parseNode = (at: number): { node: FbxNode | null; next: number } => {
    let pos = at;
    let endOffset: number, numProps: number, propListLen: number;
    if (wide) {
      endOffset = Number(view.getBigUint64(pos, true));
      numProps = Number(view.getBigUint64(pos + 8, true));
      propListLen = Number(view.getBigUint64(pos + 16, true));
      pos += 24;
    } else {
      endOffset = view.getUint32(pos, true);
      numProps = view.getUint32(pos + 4, true);
      propListLen = view.getUint32(pos + 8, true);
      pos += 12;
    }
    const nameLen = view.getUint8(pos);
    pos += 1;
    if (endOffset === 0) return { node: null, next: pos };
    const name = decoder.decode(bytes.subarray(pos, pos + nameLen));
    pos += nameLen;
    const props: FbxNode["props"] = [];
    const propsEnd = pos + propListLen;
    for (let i = 0; i < numProps && pos < propsEnd; i++) {
      const type = String.fromCharCode(view.getUint8(pos));
      pos += 1;
      switch (type) {
        case "Y": props.push(view.getInt16(pos, true)); pos += 2; break;
        case "C": props.push(view.getUint8(pos) !== 0); pos += 1; break;
        case "I": props.push(view.getInt32(pos, true)); pos += 4; break;
        case "F": props.push(view.getFloat32(pos, true)); pos += 4; break;
        case "D": props.push(view.getFloat64(pos, true)); pos += 8; break;
        case "L": props.push(view.getBigInt64(pos, true)); pos += 8; break;
        case "S":
        case "R": {
          const len = view.getUint32(pos, true);
          pos += 4;
          const raw = bytes.subarray(pos, pos + len);
          props.push(type === "S"
            ? decoder.decode(raw).replace(/\0.*$/s, "")
            : new Uint8Array(raw));
          pos += len;
          break;
        }
        case "f": case "d": case "l": case "i": case "b": {
          const { value, next } = readArray(pos, type);
          props.push(value);
          pos = next;
          break;
        }
        default:
          throw new ImportedAssetError(`FBX binaire : type de propriété inconnu « ${type} » dans ${name}.`);
      }
    }
    pos = propsEnd;
    const children: FbxNode[] = [];
    // Sentinelle de fin de liste d'enfants (13 ou 25 octets de zéros).
    const sentinel = wide ? 25 : 13;
    while (pos + sentinel <= endOffset) {
      const { node, next } = parseNode(pos);
      if (!node) { pos = next; break; }
      children.push(node);
      pos = next;
    }
    return { node: { name, props, children }, next: endOffset };
  };
  const root: FbxNode = { name: "", props: [], children: [] };
  let pos = 27;
  while (pos + 13 <= bytes.length) {
    const { node, next } = parseNode(pos);
    if (!node) break;
    root.children.push(node);
    if (next <= pos) break;
    pos = next;
  }
  if (!root.children.length) fail("FBX binaire illisible : aucun nœud racine.");
  return root;
}

/**
 * Les tableaux FBX binaires sont souvent compressés zlib. DecompressionStream
 * est asynchrone : on pré-décompresse en réécrivant le fichier avec des
 * tableaux stockés (encoding 0), puis le parseur synchrone relit le tout.
 * Renvoie les octets d'origine si aucun tableau compressé.
 */
export async function inflateFbxArrays(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.length < 27 || new TextDecoder().decode(bytes.subarray(0, 18)) !== "Kaydara FBX Binary") {
    return bytes;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(23, true);
  const wide = version >= 7500;
  // Collecte des zones compressées par parcours des en-têtes de nœuds.
  interface Zone { start: number; headerAt: number; compressedLength: number; length: number; elemSize: number }
  const zones: Zone[] = [];
  const walk = (at: number): number => {
    let pos = at;
    let endOffset: number, numProps: number, propListLen: number;
    if (wide) {
      endOffset = Number(view.getBigUint64(pos, true));
      numProps = Number(view.getBigUint64(pos + 8, true));
      propListLen = Number(view.getBigUint64(pos + 16, true));
      pos += 24;
    } else {
      endOffset = view.getUint32(pos, true);
      numProps = view.getUint32(pos + 4, true);
      propListLen = view.getUint32(pos + 8, true);
      pos += 12;
    }
    const nameLen = view.getUint8(pos);
    pos += 1;
    if (endOffset === 0) return pos;
    pos += nameLen;
    const propsEnd = pos + propListLen;
    for (let i = 0; i < numProps && pos < propsEnd; i++) {
      const type = String.fromCharCode(view.getUint8(pos));
      pos += 1;
      if (type === "Y") pos += 2;
      else if (type === "C") pos += 1;
      else if (type === "I" || type === "F") pos += 4;
      else if (type === "D" || type === "L") pos += 8;
      else if (type === "S" || type === "R") pos += 4 + view.getUint32(pos, true);
      else if ("fdl ib".includes(type)) {
        const length = view.getUint32(pos, true);
        const encoding = view.getUint32(pos + 4, true);
        const compressedLength = view.getUint32(pos + 8, true);
        if (encoding === 1) {
          zones.push({
            start: pos + 12, headerAt: pos, compressedLength, length,
            elemSize: type === "d" || type === "l" ? 8 : type === "f" || type === "i" ? 4 : 1,
          });
        }
        pos += 12 + compressedLength;
      } else return endOffset;
    }
    pos = propsEnd;
    const sentinel = wide ? 25 : 13;
    while (pos + sentinel <= endOffset) {
      const next = walk(pos);
      if (next <= pos) break;
      pos = next;
    }
    return endOffset;
  };
  let pos = 27;
  while (pos + 13 <= bytes.length) {
    const next = walk(pos);
    if (next <= pos) break;
    pos = next;
  }
  if (!zones.length) return bytes;
  if (typeof DecompressionStream === "undefined") {
    fail("FBX compressé (zlib) et navigateur sans DecompressionStream : réexporte le modèle en OBJ/glTF ou essaie Chrome/Edge récent.");
  }
  // Réécriture : chaque zone compressée devient stockée ; les offsets de
  // nœuds changent, donc on reconstruit par segments en corrigeant les
  // endOffset/propListLen via un second parcours sur le nouveau tampon.
  // Plus simple et robuste : décompresser chaque zone, puis reconstruire
  // l'arbre complet depuis les octets d'origine en remplaçant les zones
  // et en recalculant les en-têtes de nœuds par delta cumulé.
  const inflated = new Map<number, Uint8Array>();
  for (const zone of zones) {
    const compressed = bytes.subarray(zone.start, zone.start + zone.compressedLength);
    const stream = new Blob([compressed as BlobPart]).stream()
      .pipeThrough(new DecompressionStream("deflate"));
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    inflated.set(zone.headerAt, data.subarray(0, zone.length * zone.elemSize));
  }
  // Reconstruction récursive : lit un nœud, réémet en-tête + propriétés
  // (zones remplacées) + enfants, recalcule endOffset et propListLen.
  const rebuild = (at: number): { data: Uint8Array; next: number } => {
    let p = at;
    let endOffset: number, numProps: number, propListLen: number;
    if (wide) {
      endOffset = Number(view.getBigUint64(p, true));
      numProps = Number(view.getBigUint64(p + 8, true));
      propListLen = Number(view.getBigUint64(p + 16, true));
      p += 24;
    } else {
      endOffset = view.getUint32(p, true);
      numProps = view.getUint32(p + 4, true);
      propListLen = view.getUint32(p + 8, true);
      p += 12;
    }
    const nameLen = view.getUint8(p);
    p += 1;
    if (endOffset === 0) return { data: new Uint8Array(wide ? 25 : 13), next: p };
    const name = bytes.subarray(p, p + nameLen);
    p += nameLen;
    const propsStart = p;
    const propsEnd = p + propListLen;
    const propChunks: Uint8Array[] = [];
    for (let i = 0; i < numProps && p < propsEnd; i++) {
      const typeAt = p;
      const type = String.fromCharCode(view.getUint8(p));
      p += 1;
      if (type === "Y") p += 2;
      else if (type === "C") p += 1;
      else if (type === "I" || type === "F") p += 4;
      else if (type === "D" || type === "L") p += 8;
      else if (type === "S" || type === "R") p += 4 + view.getUint32(p, true);
      else if ("fdlib".includes(type)) {
        const length = view.getUint32(p, true);
        const encoding = view.getUint32(p + 4, true);
        const compressedLength = view.getUint32(p + 8, true);
        const data = inflated.get(p);
        if (encoding === 1 && data) {
          const header = new Uint8Array(1 + 12);
          header[0] = view.getUint8(typeAt);
          const hv = new DataView(header.buffer);
          hv.setUint32(1, length, true);
          hv.setUint32(5, 0, true);
          hv.setUint32(9, data.length, true);
          propChunks.push(header, data);
          p += 12 + compressedLength;
          continue;
        }
        p += 12 + compressedLength;
      } else {
        p = propsEnd;
        break;
      }
      propChunks.push(bytes.subarray(typeAt, p));
    }
    void propsStart;
    p = propsEnd;
    const childChunks: Uint8Array[] = [];
    const sentinel = wide ? 25 : 13;
    while (p + sentinel <= endOffset) {
      const child = rebuild(p);
      childChunks.push(child.data);
      if (child.next <= p) break;
      p = child.next;
    }
    const propsLength = propChunks.reduce((s, c) => s + c.length, 0);
    const childrenLength = childChunks.reduce((s, c) => s + c.length, 0);
    const headerSize = (wide ? 24 : 12) + 1 + nameLen;
    const total = headerSize + propsLength + childrenLength;
    const out = new Uint8Array(total);
    const ov = new DataView(out.buffer);
    // endOffset relatif : le parseur l'utilise comme position absolue ;
    // on émet donc un offset provisoire corrigé par l'appelant via un
    // marqueur — à la place, on stocke la longueur et on corrige après
    // assemblage complet (voir fixOffsets).
    if (wide) {
      ov.setBigUint64(0, BigInt(total), true);
      ov.setBigUint64(8, BigInt(numProps), true);
      ov.setBigUint64(16, BigInt(propsLength), true);
      out[24] = nameLen;
      out.set(name, 25);
    } else {
      ov.setUint32(0, total, true);
      ov.setUint32(4, numProps, true);
      ov.setUint32(8, propsLength, true);
      out[12] = nameLen;
      out.set(name, 13);
    }
    let at2 = headerSize;
    for (const chunk of propChunks) { out.set(chunk, at2); at2 += chunk.length; }
    for (const chunk of childChunks) { out.set(chunk, at2); at2 += chunk.length; }
    return { data: out, next: endOffset };
  };
  const chunks: Uint8Array[] = [bytes.subarray(0, 27)];
  pos = 27;
  while (pos + 13 <= bytes.length) {
    const { data, next } = rebuild(pos);
    if (next <= pos) break;
    chunks.push(data);
    pos = next;
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  // Correction des endOffset (émis en longueurs) en positions absolues.
  const outView = new DataView(out.buffer);
  const fix = (nodeAt: number): void => {
    let p = nodeAt;
    let length: number, numProps: number, propListLen: number;
    if (wide) {
      length = Number(outView.getBigUint64(p, true));
      numProps = Number(outView.getBigUint64(p + 8, true));
      propListLen = Number(outView.getBigUint64(p + 16, true));
      p += 24;
    } else {
      length = outView.getUint32(p, true);
      numProps = outView.getUint32(p + 4, true);
      propListLen = outView.getUint32(p + 8, true);
      p += 12;
    }
    const nameLen = outView.getUint8(p);
    p += 1;
    if (length === 0) return;
    if (wide) outView.setBigUint64(nodeAt, BigInt(nodeAt + length), true);
    else outView.setUint32(nodeAt, nodeAt + length, true);
    void numProps;
    p += nameLen + propListLen;
    const sentinel = wide ? 25 : 13;
    const end = nodeAt + length;
    while (p + sentinel <= end) {
      const childLen = wide
        ? Number(outView.getBigUint64(p, true)) : outView.getUint32(p, true);
      if (childLen === 0) break;
      fix(p);
      p += childLen;
    }
  };
  pos = 27;
  while (pos + 13 <= out.length) {
    const len = wide
      ? Number(outView.getBigUint64(pos, true)) : outView.getUint32(pos, true);
    if (len === 0) break;
    fix(pos);
    pos += len;
  }
  return out;
}

function parseFbxAscii(text: string): FbxNode {
  // Tokeniseur minimal : identifiants, nombres, chaînes, { } , : *
  const root: FbxNode = { name: "", props: [], children: [] };
  const stack: FbxNode[] = [root];
  let pending: FbxNode | null = null;
  const tokenRe = /"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*)|(-?\d+\.\d+(?:[eE][-+]?\d+)?|-?\d+(?:[eE][-+]?\d+)?)|([{}:,])/g;
  let expectArray = false;
  let arrayTarget: number[] | null = null;
  let match: RegExpExecArray | null;
  const current = () => stack[stack.length - 1] ?? root;
  while ((match = tokenRe.exec(text)) !== null) {
    const [, str, ident, num, punct] = match;
    if (str !== undefined) {
      if (pending) pending.props.push(str);
      continue;
    }
    if (num !== undefined) {
      const value = Number(num);
      if (arrayTarget) arrayTarget.push(value);
      else if (pending) pending.props.push(value);
      continue;
    }
    if (punct === "{") {
      if (pending) {
        current().children.push(pending);
        stack.push(pending);
        pending = null;
      }
      continue;
    }
    if (punct === "}") {
      if (arrayTarget) {
        // « Vertices: *12 { a: ... } » : le tableau appartient au nœud
        // empilé (Vertices), pas à un pending.
        const isInt = arrayTarget.every((v) => Number.isInteger(v));
        current().props.push(isInt ? Int32Array.from(arrayTarget) : Float64Array.from(arrayTarget));
        arrayTarget = null;
      }
      if (pending) { current().children.push(pending); pending = null; }
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (punct === ":" || punct === ",") continue;
    if (ident !== undefined) {
      if (ident === "a" && expectArray) {
        arrayTarget = [];
        expectArray = false;
        continue;
      }
      if (pending) current().children.push(pending);
      pending = { name: ident, props: [], children: [] };
      expectArray = false;
      // « Vertices: *12 { a: ... } » : le *n est un nombre après ':' ;
      // on le détecte par le caractère précédent le prochain nombre —
      // simplification : les nœuds-tableaux connus passent en mode array.
      if (["Vertices", "PolygonVertexIndex", "Normals", "NormalsIndex", "UV", "UVIndex", "Colors", "ColorIndex", "Materials", "Indexes", "Edges", "Points", "Weights", "Binormals", "Tangents"].includes(ident)) {
        expectArray = true;
      }
    }
  }
  if (pending) current().children.push(pending);
  if (!root.children.length) fail("FBX ASCII illisible : aucun nœud.");
  return root;
}

const fbxNumberArray = (node: FbxNode | undefined): Float64Array | Int32Array | null => {
  if (!node) return null;
  for (const prop of node.props) {
    if (prop instanceof Float64Array || prop instanceof Int32Array) return prop;
  }
  const numbers = node.props.filter((p): p is number => typeof p === "number");
  return numbers.length ? Float64Array.from(numbers) : null;
};

const fbxString = (node: FbxNode | undefined): string => {
  const prop = node?.props.find((p) => typeof p === "string");
  return typeof prop === "string" ? prop : "";
};

/** Valeur d'une propriété Properties70 : P: "Nom", "Type", "", "A", v... */
function fbxProperty70(node: FbxNode, name: string): number[] | null {
  const props70 = fbxChild(node, "Properties70");
  if (!props70) return null;
  for (const p of fbxChildren(props70, "P")) {
    if (p.props[0] === name) {
      return p.props.slice(4).filter((v): v is number => typeof v === "number");
    }
  }
  return null;
}

/**
 * Résultat d'une géométrie FBX : soit une géométrie d'aperçu, soit la
 * raison précise pour laquelle il n'y en a pas (regroupée par
 * l'appelant en un seul avertissement par catégorie, ADR-0040).
 * - blendshape : cible « Shape » (sommets épars + Indexes) d'un
 *   Deformer BlendShape — ce n'est pas un mesh autonome, le mesh de
 *   base porte l'aperçu au repos ;
 * - lines / points : géométrie rendue en rubans/marqueurs ;
 * - empty : aucun sommet ou aucune face exploitable ;
 * - unsupported : type FBX sans surface (NurbsCurve, NurbsSurface…).
 */
type FbxGeometryResult =
  | { geometry: ImportedGeometry; category: "mesh" | "lines" | "points" }
  | { geometry: null; category: "blendshape" | "empty" | "unsupported"; detail: string };

function fbxGeometry(
  node: FbxNode, convert: Mat4, mirrorWinding: boolean, subclass = "Mesh",
): FbxGeometryResult {
  const vertices = fbxNumberArray(fbxChild(node, "Vertices"));
  const polygonIndex = fbxNumberArray(fbxChild(node, "PolygonVertexIndex"));
  const sparseIndexes = fbxNumberArray(fbxChild(node, "Indexes"));
  const isShape = /^shape$/i.test(subclass)
    || (sparseIndexes !== null && sparseIndexes.length > 0
      && (!polygonIndex || polygonIndex.length === 0));
  if (isShape) {
    return {
      geometry: null, category: "blendshape",
      detail: `${sparseIndexes?.length ?? 0} sommet(s) déplacé(s)`,
    };
  }
  if (!/^mesh$/i.test(subclass) && subclass !== "") {
    return { geometry: null, category: "unsupported", detail: subclass };
  }
  if (!vertices || vertices.length < 3) {
    return { geometry: null, category: "empty", detail: "aucun sommet" };
  }
  const vertexCount = Math.floor(vertices.length / 3);
  const vertexAt = (v: number): Vec3Tuple => [
    vertices[v * 3] ?? 0, vertices[v * 3 + 1] ?? 0, vertices[v * 3 + 2] ?? 0,
  ];
  // Échelle du fichier (unités FBX -> mètres) pour dimensionner
  // rubans/marqueurs en mètres réels, quelle que soit l'unité du FBX.
  const unitScale = Math.hypot(convert[0] ?? 0, convert[4] ?? 0, convert[8] ?? 0) || 0.01;
  const bounds = computeBounds(Float32Array.from(vertices as ArrayLike<number>));
  const diag = Math.hypot(
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  );
  /** Rubans plats le long de segments (lignes FBX : Edges ou polygones à 2 sommets). */
  const lineGeometry = (segments: [number, number][]): ImportedGeometry => {
    const width = Math.max(diag * 0.003, 0.006 / unitScale);
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const [va, vb] of segments) {
      if (va < 0 || vb < 0 || va >= vertexCount || vb >= vertexCount) continue;
      const a = vertexAt(va);
      const b = vertexAt(vb);
      const dir: Vec3Tuple = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(...dir);
      if (len < 1e-9) continue;
      const axis: Vec3Tuple = Math.abs(dir[1] / len) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let side: Vec3Tuple = [
        dir[1] * axis[2] - dir[2] * axis[1],
        dir[2] * axis[0] - dir[0] * axis[2],
        dir[0] * axis[1] - dir[1] * axis[0],
      ];
      const sideLen = Math.hypot(...side) || 1;
      side = [
        (side[0] / sideLen) * width / 2,
        (side[1] / sideLen) * width / 2,
        (side[2] / sideLen) * width / 2,
      ];
      const base = positions.length / 3;
      positions.push(
        a[0] - side[0], a[1] - side[1], a[2] - side[2],
        a[0] + side[0], a[1] + side[1], a[2] + side[2],
        b[0] + side[0], b[1] + side[1], b[2] + side[2],
        b[0] - side[0], b[1] - side[1], b[2] - side[2],
      );
      uvs.push(0, 0, 0, 1, 1, 1, 1, 0);
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const posArr = new Float32Array(positions);
    const idxArr = new Uint32Array(index);
    return transformGeometry(
      finishGeometry(posArr, computeFlatNormals(posArr, idxArr),
        new Float32Array(uvs), idxArr),
      convert,
    );
  };
  /** Marqueurs octaédriques sur un nuage de points (échantillonné si énorme). */
  const pointGeometry = (points: number[]): ImportedGeometry => {
    const radius = Math.max(diag * 0.01, 0.03 / unitScale);
    const maxMarkers = 4000;
    const stride = Math.max(1, Math.ceil(points.length / maxMarkers));
    const positions: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < points.length; i += stride) {
      const v = points[i] ?? -1;
      if (v < 0 || v >= vertexCount) continue;
      const c = vertexAt(v);
      const base = positions.length / 3;
      positions.push(
        c[0] + radius, c[1], c[2], c[0] - radius, c[1], c[2],
        c[0], c[1] + radius, c[2], c[0], c[1] - radius, c[2],
        c[0], c[1], c[2] + radius, c[0], c[1], c[2] - radius,
      );
      index.push(
        base + 2, base, base + 4, base + 2, base + 4, base + 1,
        base + 2, base + 1, base + 5, base + 2, base + 5, base,
        base + 3, base + 4, base, base + 3, base + 1, base + 4,
        base + 3, base + 5, base + 1, base + 3, base, base + 5,
      );
    }
    const posArr = new Float32Array(positions);
    const idxArr = new Uint32Array(index);
    return transformGeometry(
      finishGeometry(posArr, computeFlatNormals(posArr, idxArr), null, idxArr),
      convert,
    );
  };
  if (!polygonIndex || polygonIndex.length === 0) {
    // Pas de faces : Edges (paires de sommets) = lignes, sinon points.
    const edges = fbxNumberArray(fbxChild(node, "Edges"));
    if (edges && edges.length >= 2) {
      const segments: [number, number][] = [];
      for (let i = 0; i + 1 < edges.length; i += 2) {
        segments.push([edges[i] ?? -1, edges[i + 1] ?? -1]);
      }
      const geometry = lineGeometry(segments);
      if (geometry.triangleCount > 0) return { geometry, category: "lines" };
    }
    const geometry = pointGeometry(
      Array.from({ length: vertexCount }, (_, i) => i),
    );
    return geometry.triangleCount > 0
      ? { geometry, category: "points" }
      : { geometry: null, category: "empty", detail: "sommets sans face ni arête" };
  }
  const layerValue = (
    layerName: string, dataName: string, indexName: string,
  ): { data: Float64Array | Int32Array; index: Int32Array | null; byPolygonVertex: boolean } | null => {
    // Plusieurs couches UV possibles : la première nommée UVChannel_1
    // (ou sans nom) est le canal principal qu'Unity utilise.
    const layers = fbxChildren(node, layerName);
    const layer = layers.find((l) => {
      const name = fbxString(fbxChild(l, "Name"));
      return name === "" || /uvchannel_1/i.test(name);
    }) ?? layers[0];
    if (!layer) return null;
    const data = fbxNumberArray(fbxChild(layer, dataName));
    if (!data) return null;
    const mapping = fbxString(fbxChild(layer, "MappingInformationType"));
    const reference = fbxString(fbxChild(layer, "ReferenceInformationType"));
    const indexNode = fbxNumberArray(fbxChild(layer, indexName));
    return {
      data,
      index: reference === "IndexToDirect" && indexNode
        ? Int32Array.from(indexNode as ArrayLike<number>) : null,
      byPolygonVertex: mapping === "ByPolygonVertex",
    };
  };
  const normalLayer = layerValue("LayerElementNormal", "Normals", "NormalsIndex");
  const uvLayer = layerValue("LayerElementUV", "UV", "UVIndex");
  // Couleurs de sommets (statue Iron Man de la vallée : le matériau
  // Nicovers06/VertexColorLit les lit, le diffuse FBX est gris
  // #cccccc — sans elles la statue et ses socles rendent gris uni,
  // ADR-0055). FBX stocke RGBA linéaire (Blender).
  const colorLayer = layerValue("LayerElementColor", "Colors", "ColorIndex");
  // Matériau par polygone (sous-meshes Unity) : ByPolygon ou AllSame,
  // index dans la liste des matériaux connectés au Model.
  const materialLayer = (() => {
    const layer = fbxChild(node, "LayerElementMaterial");
    if (!layer) return null;
    const data = fbxNumberArray(fbxChild(layer, "Materials"));
    if (!data) return null;
    return {
      data: Int32Array.from(data as ArrayLike<number>),
      mapping: fbxString(fbxChild(layer, "MappingInformationType")),
    };
  })();
  // Polygones -> triangles (éventail), sens inversé si conversion miroir.
  // Les polygones dégénérés (2 sommets = ligne, 1 = point, fréquents
  // dans les FBX d'effets/particules) sont représentés en rubans/
  // marqueurs au lieu de faire échouer toute la géométrie.
  const corners: { v: number; pv: number }[][] = [];
  const triMaterial: number[] = [];
  const lineSegments: [number, number][] = [];
  const lonePoints: number[] = [];
  let polygon: { v: number; pv: number }[] = [];
  let polygonIndexCount = 0;
  for (let pv = 0; pv < polygonIndex.length; pv++) {
    const raw = polygonIndex[pv] ?? 0;
    const v = raw < 0 ? ~raw : raw;
    polygon.push({ v, pv });
    if (raw < 0) {
      if (polygon.length === 2) {
        lineSegments.push([polygon[0]?.v ?? -1, polygon[1]?.v ?? -1]);
      } else if (polygon.length === 1) {
        lonePoints.push(polygon[0]?.v ?? -1);
      }
      const material = materialLayer
        ? (materialLayer.mapping === "AllSame"
          ? (materialLayer.data[0] ?? 0)
          : (materialLayer.data[polygonIndexCount] ?? 0))
        : 0;
      for (let i = 1; i + 1 < polygon.length; i++) {
        const a = mirrorWinding ? polygon[0] : polygon[0];
        const b = mirrorWinding ? polygon[i + 1] : polygon[i];
        const c = mirrorWinding ? polygon[i] : polygon[i + 1];
        if (a && b && c) {
          corners.push([a, b, c]);
          triMaterial.push(Math.max(0, material));
        }
      }
      polygon = [];
      polygonIndexCount++;
    }
  }
  if (!corners.length) {
    if (lineSegments.length) {
      const geometry = lineGeometry(lineSegments);
      if (geometry.triangleCount > 0) return { geometry, category: "lines" };
    }
    if (lonePoints.length) {
      const geometry = pointGeometry(lonePoints);
      if (geometry.triangleCount > 0) return { geometry, category: "points" };
    }
    return {
      geometry: null, category: "empty",
      detail: `${vertexCount} sommet(s), aucune face exploitable`,
    };
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const dedup = new Map<string, number>();
  const layerAt = (
    layer: ReturnType<typeof layerValue>, corner: { v: number; pv: number }, comps: number,
  ): number[] | null => {
    if (!layer) return null;
    const slot = layer.byPolygonVertex ? corner.pv : corner.v;
    const dataIndex = layer.index ? (layer.index[slot] ?? -1) : slot;
    if (dataIndex < 0) return null;
    const out: number[] = [];
    for (let c = 0; c < comps; c++) out.push(layer.data[dataIndex * comps + c] ?? 0);
    return out;
  };
  for (const tri of corners) {
    for (const corner of tri) {
      const n = layerAt(normalLayer, corner, 3);
      const uv = layerAt(uvLayer, corner, 2);
      const col = layerAt(colorLayer, corner, 4);
      const key = `${corner.v}|${n ? n.join(",") : ""}|${uv ? uv.join(",") : ""}|${col ? col.join(",") : ""}`;
      let id = dedup.get(key);
      if (id === undefined) {
        id = positions.length / 3;
        dedup.set(key, id);
        positions.push(
          vertices[corner.v * 3] ?? 0,
          vertices[corner.v * 3 + 1] ?? 0,
          vertices[corner.v * 3 + 2] ?? 0,
        );
        normals.push(n?.[0] ?? 0, n?.[1] ?? 1, n?.[2] ?? 0);
        uvs.push(uv?.[0] ?? 0, uv?.[1] ?? 0);
        colors.push(col?.[0] ?? 1, col?.[1] ?? 1, col?.[2] ?? 1);
      }
      index.push(id);
    }
  }
  const posArr = new Float32Array(positions);
  const grouped = groupIndexByMaterial(index, triMaterial);
  const raw = finishGeometry(
    posArr,
    normalLayer ? new Float32Array(normals) : computeFlatNormals(posArr, grouped.index),
    uvLayer ? new Float32Array(uvs) : null,
    grouped.index,
    colorLayer ? new Float32Array(colors) : null,
  );
  if (grouped.groups) raw.groups = grouped.groups;
  // Conversion FBX -> Unity (axes + échelle d'unité) sur positions et
  // normales ; l'ordre des triangles a déjà été inversé si miroir.
  let geometry = transformGeometry(raw, convert);
  // Lignes/points mêlés aux faces : fusionnés en rubans/marqueurs
  // (déjà convertis) pour ne rien perdre de la géométrie d'origine.
  const extras: ImportedGeometry[] = [];
  if (lineSegments.length) extras.push(lineGeometry(lineSegments));
  if (lonePoints.length) extras.push(pointGeometry(lonePoints));
  for (const extra of extras) {
    if (!extra.triangleCount) continue;
    const offset = geometry.positions.length / 3;
    const positionsAll = new Float32Array(
      geometry.positions.length + extra.positions.length,
    );
    positionsAll.set(geometry.positions, 0);
    positionsAll.set(extra.positions, geometry.positions.length);
    const normalsAll = geometry.normals && extra.normals
      ? (() => {
        const merged = new Float32Array(
          geometry.normals.length + extra.normals.length,
        );
        merged.set(geometry.normals, 0);
        merged.set(extra.normals, geometry.normals.length);
        return merged;
      })()
      : null;
    const indexAll = new Uint32Array(geometry.index.length + extra.index.length);
    indexAll.set(geometry.index, 0);
    extra.index.forEach((v, i) => { indexAll[geometry.index.length + i] = v + offset; });
    const uvsAll = geometry.uvs
      ? (() => {
        const merged = new Float32Array(
          geometry.uvs.length + (extra.positions.length / 3) * 2,
        );
        merged.set(geometry.uvs, 0);
        if (extra.uvs) merged.set(extra.uvs, geometry.uvs.length);
        return merged;
      })()
      : extra.uvs;
    const colorsAll = geometry.colors
      ? (() => {
        const merged = new Float32Array(
          geometry.colors.length + (extra.positions.length / 3) * 3,
        );
        merged.set(geometry.colors, 0);
        if (extra.colors) merged.set(extra.colors, geometry.colors.length);
        else merged.fill(1, geometry.colors.length);
        return merged;
      })()
      : null;
    geometry = {
      ...finishGeometry(positionsAll, normalsAll, uvsAll, indexAll, colorsAll),
      ...(geometry.groups ? { groups: geometry.groups } : {}),
    };
  }
  return { geometry, category: "mesh" };
}

/**
 * FBX (binaire pré-décompressé par inflateFbxArrays, ou ASCII) :
 * géométries + hiérarchie de Models via Connections, transforms
 * complets (PreRotation, pivots, offsets, RotationOrder, géométrique),
 * conversion d'axes GlobalSettings, matériaux et textures liés.
 */
export function parseFbx(bytes: Uint8Array, fileName = "model.fbx"): ImportedModel {
  const isBinary = bytes.length >= 18
    && new TextDecoder().decode(bytes.subarray(0, 18)) === "Kaydara FBX Binary";
  const root = isBinary
    ? parseFbxBinary(bytes)
    : parseFbxAscii(new TextDecoder().decode(bytes));
  const warnings: string[] = [];
  // Échelle d'unité : UnitScaleFactor (cm par unité FBX) -> mètres.
  let unitScale = 0.01;
  // Axes FBX -> Unity, conversion d'axes du FBX SDK telle qu'Unity
  // l'applique : lignes = -droite (CoordAxis nié), haut (UpAxis),
  // avant (FrontAxis), exprimés dans le repère FBX. Défaut Y-haut
  // (Maya/Blender) : miroir X diag(-1, 1, 1) — haut et avant
  // préservés, droite niée. L'ancien miroir Z (droite, haut,
  // -avant) différait d'un demi-tour Y : sous la racine d'instance
  // tournée de 180° de la vallée alpine, tout le modèle FBX
  // tombait à l'opposé des interactions Unity (rose des vents
  // (1.8, 10) au lieu du spawn (-1.8, -10), karaoké à l'opposé de
  // l'écran ProTV, pancarte lue en miroir par l'arrière, ADR-0050).
  // Z-haut (3ds Max/Blender) : (-x, z, -y) selon les signes, modèle
  // redressé.
  let axisConvert: Mat4 = [
    -1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
  const globalSettings = fbxChild(root, "GlobalSettings");
  if (globalSettings) {
    const factor = fbxProperty70(globalSettings, "UnitScaleFactor")?.[0];
    if (factor && factor > 0) unitScale = factor / 100;
    const axisVec = (axisName: string, signName: string): Vec3Tuple | null => {
      const axis = fbxProperty70(globalSettings, axisName)?.[0];
      const sign = fbxProperty70(globalSettings, signName)?.[0] ?? 1;
      if (axis === undefined || axis < 0 || axis > 2) return null;
      const v: Vec3Tuple = [0, 0, 0];
      v[axis as 0 | 1 | 2] = sign < 0 ? -1 : 1;
      return v;
    };
    const right = axisVec("CoordAxis", "CoordAxisSign");
    const up = axisVec("UpAxis", "UpAxisSign");
    const front = axisVec("FrontAxis", "FrontAxisSign");
    if (right && up && front) {
      axisConvert = [
        -right[0], -right[1], -right[2], 0,
        up[0], up[1], up[2], 0,
        front[0], front[1], front[2], 0,
        0, 0, 0, 1,
      ];
    }
  }
  const det3 = (m: Mat4): number =>
    (m[0] ?? 0) * ((m[5] ?? 0) * (m[10] ?? 0) - (m[6] ?? 0) * (m[9] ?? 0))
    - (m[1] ?? 0) * ((m[4] ?? 0) * (m[10] ?? 0) - (m[6] ?? 0) * (m[8] ?? 0))
    + (m[2] ?? 0) * ((m[4] ?? 0) * (m[9] ?? 0) - (m[5] ?? 0) * (m[8] ?? 0));
  const mirrorWinding = det3(axisConvert) < 0;
  // Φ : point FBX (unités du fichier) -> point Unity (mètres).
  const phi = multiplyMat4(scaleMat4([unitScale, unitScale, unitScale]), axisConvert);
  const phiInv = invertAffineMat4(phi);
  const objects = fbxChild(root, "Objects");
  if (!objects) fail(`FBX sans section Objects : ${fileName}`);

  // --- Matériaux et textures embarqués (comme l'import Unity) ---
  const materials: ImportedEmbeddedMaterial[] = [];
  const materialIndexById = new Map<string, number>();
  for (const node of fbxChildren(objects, "Material")) {
    const id = String(node.props[0] ?? "");
    const rawName = typeof node.props[1] === "string" ? node.props[1] : "";
    const name = rawName.split("\0")[0]?.replace(/^Material::/, "") || "Material";
    const diffuse = fbxProperty70(node, "DiffuseColor") ?? [1, 1, 1];
    const diffuseFactor = fbxProperty70(node, "DiffuseFactor")?.[0] ?? 1;
    const emissive = fbxProperty70(node, "EmissiveColor") ?? [0, 0, 0];
    const emissiveFactor = fbxProperty70(node, "EmissiveFactor")?.[0] ?? 1;
    const transparency = fbxProperty70(node, "TransparencyFactor")?.[0] ?? 0;
    const opacityProp = fbxProperty70(node, "Opacity")?.[0];
    const shininess = fbxProperty70(node, "Shininess")?.[0]
      ?? fbxProperty70(node, "ShininessExponent")?.[0] ?? 0;
    const eRgb = [
      (emissive[0] ?? 0) * emissiveFactor,
      (emissive[1] ?? 0) * emissiveFactor,
      (emissive[2] ?? 0) * emissiveFactor,
    ];
    const intensity = Math.max(...eRgb, 0);
    const opacity = clamp01(
      Math.min(1 - transparency, opacityProp ?? 1),
    );
    materialIndexById.set(id, materials.length);
    materials.push({
      name,
      color: rgbHex(
        (diffuse[0] ?? 1) * diffuseFactor,
        (diffuse[1] ?? 1) * diffuseFactor,
        (diffuse[2] ?? 1) * diffuseFactor,
      ),
      roughness: clamp01(1 - Math.sqrt(clamp01(shininess / 100))),
      metalness: 0,
      opacity,
      emissionColor: intensity > 0
        ? rgbHex(eRgb[0]! / intensity, eRgb[1]! / intensity, eRgb[2]! / intensity)
        : "#000000",
      emissionIntensity: Math.min(8, intensity),
      cutoff: 0.5,
      doubleSided: false,
      renderMode: opacity < 1 ? "transparent" : "",
    });
  }
  const textureRefById = new Map<string, string>();
  for (const node of fbxChildren(objects, "Texture")) {
    const id = String(node.props[0] ?? "");
    const ref = (fbxString(fbxChild(node, "RelativeFilename"))
      || fbxString(fbxChild(node, "FileName"))).replace(/\\/g, "/").replace(/\/{2,}/g, "/");
    if (ref) textureRefById.set(id, ref);
  }
  // Médias embarqués (Video/Content, « Embed Media » de Blender/Maya) :
  // Unity les extrait dans un dossier <modèle>.fbm à l'import — c'est
  // lui qu'on retrouve parfois référencé mais absent du zip. Ici les
  // octets sont lus directement dans le FBX et deviennent les textures
  // embarquées du modèle, comme les images glTF.
  const images: ImportedEmbeddedImage[] = [];
  const imageIndexByVideoId = new Map<string, number>();
  const imageIndexByFileName = new Map<string, number>();
  const imageMime = (bytes: Uint8Array, name: string): string => {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
    if (bytes[0] === 0x47 && bytes[1] === 0x49) return "image/gif";
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
    if (bytes.length > 12
      && new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF") return "image/webp";
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    return ext === "tga" ? "image/x-tga"
      : ext === "psd" ? "image/vnd.adobe.photoshop"
      : ext === "jpg" || ext === "jpeg" ? "image/jpeg"
      : "image/png";
  };
  const embeddedBytes = (node: FbxNode): Uint8Array | null => {
    const content = fbxChild(node, "Content");
    if (!content) return null;
    for (const prop of content.props) {
      if (prop instanceof Uint8Array && prop.length) return prop;
      if (typeof prop === "string" && prop.length > 32) {
        // FBX ASCII : contenu en base64 (parfois découpé en lignes).
        try { return base64ToBytes(prop.replace(/\s/g, "")); } catch { /* suivant */ }
      }
    }
    return null;
  };
  for (const node of [...fbxChildren(objects, "Video"), ...fbxChildren(objects, "Texture")]) {
    const bytes = embeddedBytes(node);
    if (!bytes) continue;
    const id = String(node.props[0] ?? "");
    const ref = (fbxString(fbxChild(node, "RelativeFilename"))
      || fbxString(fbxChild(node, "FileName"))
      || (typeof node.props[1] === "string" ? node.props[1] : ""))
      .replace(/\\/g, "/");
    const name = ref.split("/").pop()?.split("\0")[0] || `texture-${images.length + 1}.png`;
    imageIndexByVideoId.set(id, images.length);
    if (!imageIndexByFileName.has(name.toLowerCase())) {
      imageIndexByFileName.set(name.toLowerCase(), images.length);
    }
    images.push({ name, mime: imageMime(bytes, name), bytes });
  }
  const textureImageById = new Map<string, number>();
  for (const [id, ref] of textureRefById) {
    const byName = imageIndexByFileName.get(
      (ref.split("/").pop() ?? "").toLowerCase(),
    );
    if (byName !== undefined) textureImageById.set(id, byName);
    const direct = imageIndexByVideoId.get(id);
    if (direct !== undefined) textureImageById.set(id, direct);
  }

  const geometries: ImportedModel["geometries"] = [];
  const geometryIndexById = new Map<string, number>();
  const geometryNotes = new Map<string, string[]>();
  const noteGeometry = (category: string, name: string): void => {
    const list = geometryNotes.get(category) ?? [];
    list.push(name);
    geometryNotes.set(category, list);
  };
  for (const node of fbxChildren(objects, "Geometry")) {
    const id = String(node.props[0] ?? "");
    const rawName = typeof node.props[1] === "string" ? node.props[1] : "";
    const name = rawName.split("\0")[0]?.replace(/^Geometry::/, "") || fileName.replace(/\.fbx$/i, "");
    const subclass = typeof node.props[2] === "string"
      ? node.props[2].split("\0")[0] ?? "" : "";
    const result = fbxGeometry(node, phi, mirrorWinding, subclass);
    if (!result.geometry) {
      noteGeometry(result.category, name);
      continue;
    }
    if (result.category !== "mesh") noteGeometry(result.category, name);
    geometries.push({ name, geometry: result.geometry });
    geometryIndexById.set(id, geometries.length - 1);
  }
  // Un avertissement par catégorie, noms listés (jamais une ligne par
  // géométrie : les 11 « Phase » d'un même FBX tiennent en une ligne).
  const nameList = (names: string[]): string =>
    `${names.slice(0, 8).join(", ")}${names.length > 8 ? `, … (+${names.length - 8})` : ""}`;
  for (const [category, names] of geometryNotes) {
    if (category === "blendshape") {
      warnings.push(
        `FBX « ${fileName} » : ${names.length} cible(s) de blendshape (${nameList(names)}) — ce sont des déformations du mesh de base, pas des meshes autonomes : l'aperçu montre le mesh de base au repos, l'animation des blendshapes n'est pas rejouée ici ; le fichier d'origine est conservé pour Unity.`,
      );
    } else if (category === "lines" || category === "points") {
      warnings.push(
        `FBX « ${fileName} » : ${names.length} géométrie(s) en ${category === "lines" ? "lignes" : "points"} sans faces (${nameList(names)}) représentée(s) par ${category === "lines" ? "des rubans fins" : "des marqueurs"} dans l'aperçu.`,
      );
    } else if (category === "unsupported") {
      warnings.push(
        `FBX « ${fileName} » : ${names.length} géométrie(s) de type non surfacique (${nameList(names)} : courbes/surfaces NURBS…) ignorée(s) dans l'aperçu ; le fichier d'origine est conservé pour Unity.`,
      );
    } else {
      warnings.push(
        `FBX « ${fileName} » : ${names.length} géométrie(s) sans face exploitable (${nameList(names)}) ignorée(s) dans l'aperçu ; le fichier d'origine est conservé pour Unity.`,
      );
    }
  }
  // Déformeurs : skinning/blendshapes non rejoués (pose de repos).
  const deformerKinds = new Map<string, number>();
  for (const node of fbxChildren(objects, "Deformer")) {
    const subclass = typeof node.props[2] === "string"
      ? node.props[2].split("\0")[0] ?? "" : "";
    if (/^skin$/i.test(subclass)) {
      deformerKinds.set("skin", (deformerKinds.get("skin") ?? 0) + 1);
    }
  }
  if (deformerKinds.get("skin")) {
    warnings.push(
      `FBX « ${fileName} » : ${deformerKinds.get("skin")} déformeur(s) Skin — géométrie affichée en pose de repos, skinning et animations non rejoués dans l'aperçu ; le fichier d'origine est conservé pour Unity.`,
    );
  }
  if (!geometries.length) {
    const shapes = geometryNotes.get("blendshape")?.length ?? 0;
    fail(shapes
      ? `FBX sans mesh de base exploitable : ${fileName} ne contient que ${shapes} cible(s) de blendshape.`
      : `FBX sans géométrie exploitable : ${fileName}`);
  }

  interface FbxModel {
    id: string; name: string; pos: Vec3Tuple; rotDeg: Vec3Tuple; scale: Vec3Tuple;
    // Un Model peut porter plusieurs Geometry (géométrie partagée entre
    // Models aussi) : la première est le nœud principal, les suivantes
    // deviennent des nœuds enfants au même transform.
    geometryIndices: number[]; parentId: string;
    geometric: Mat4 | null;
    materialIndices: number[];
    visible: boolean;
  }
  const vec3Prop = (node: FbxNode, name: string, fallback: Vec3Tuple): Vec3Tuple => {
    const v = fbxProperty70(node, name);
    return v ? [v[0] ?? fallback[0], v[1] ?? fallback[1], v[2] ?? fallback[2]] : fallback;
  };
  const isIdentityVec = (v: Vec3Tuple, base: number): boolean =>
    v.every((x) => Math.abs(x - base) < 1e-9);
  const models = new Map<string, FbxModel>();
  for (const node of fbxChildren(objects, "Model")) {
    const id = String(node.props[0] ?? "");
    const rawName = typeof node.props[1] === "string" ? node.props[1] : "";
    const name = rawName.split("\0")[0]?.replace(/^Model::/, "") || "Model";
    // Transform complet FBX (formule Autodesk) :
    // T · Roff · Rp · Rpre · R · Rpost⁻¹ · Rp⁻¹ · Soff · Sp · S · Sp⁻¹
    // Chaque euler suit le RotationOrder du nœud (défaut XYZ :
    // R = Rz · Ry · Rx, voir quatFromEulerDegOrder — composer dans
    // l'ordre inverse inclinait bancs/portails/pancartes, ADR-0050).
    const t = vec3Prop(node, "Lcl Translation", [0, 0, 0]);
    const r = vec3Prop(node, "Lcl Rotation", [0, 0, 0]);
    const s = vec3Prop(node, "Lcl Scaling", [1, 1, 1]);
    const orderValue = fbxProperty70(node, "RotationOrder")?.[0] ?? 0;
    const order = FBX_ROTATION_ORDERS[orderValue] ?? FBX_ROTATION_ORDERS[0]!;
    const pre = vec3Prop(node, "PreRotation", [0, 0, 0]);
    const post = vec3Prop(node, "PostRotation", [0, 0, 0]);
    const rotPivot = vec3Prop(node, "RotationPivot", [0, 0, 0]);
    const rotOffset = vec3Prop(node, "RotationOffset", [0, 0, 0]);
    const scalePivot = vec3Prop(node, "ScalingPivot", [0, 0, 0]);
    const scaleOffset = vec3Prop(node, "ScalingOffset", [0, 0, 0]);
    const neg = (v: Vec3Tuple): Vec3Tuple => [-v[0], -v[1], -v[2]];
    const rotMat = (euler: Vec3Tuple): Mat4 =>
      mat4FromQuat(quatFromEulerDegOrder(euler, order));
    let local = translationMat4(t);
    local = multiplyMat4(local, translationMat4(rotOffset));
    local = multiplyMat4(local, translationMat4(rotPivot));
    if (!isIdentityVec(pre, 0)) local = multiplyMat4(local, rotMat(pre));
    local = multiplyMat4(local, rotMat(r));
    if (!isIdentityVec(post, 0)) {
      local = multiplyMat4(local, invertAffineMat4(rotMat(post)));
    }
    local = multiplyMat4(local, translationMat4(neg(rotPivot)));
    local = multiplyMat4(local, translationMat4(scaleOffset));
    local = multiplyMat4(local, translationMat4(scalePivot));
    local = multiplyMat4(local, scaleMat4(s));
    local = multiplyMat4(local, translationMat4(neg(scalePivot)));
    // Conversion dans le repère Unity : Mu = Φ · M · Φ⁻¹.
    const unityLocal = multiplyMat4(phi, multiplyMat4(local, phiInv));
    const { pos, rotDeg, scale } = decomposeMat4Unity(unityLocal);
    // Transform géométrique : s'applique à la géométrie seule (pas aux
    // enfants), cuit dans une copie de la géométrie plus bas.
    const gt = vec3Prop(node, "GeometricTranslation", [0, 0, 0]);
    const gr = vec3Prop(node, "GeometricRotation", [0, 0, 0]);
    const gs = vec3Prop(node, "GeometricScaling", [1, 1, 1]);
    const geometric = isIdentityVec(gt, 0) && isIdentityVec(gr, 0)
      && isIdentityVec(gs, 1)
      ? null
      : multiplyMat4(
        phi,
        multiplyMat4(
          multiplyMat4(
            translationMat4(gt),
            multiplyMat4(rotMat(gr), scaleMat4(gs)),
          ),
          phiInv,
        ),
      );
    // Visibilité du nœud (Blender/Maya : objet caché exporté) :
    // Unity l'importe en GameObject inactif — le rendre visible
    // blanc ici contredisait la scène Unity (ADR-0051).
    const visibility = fbxProperty70(node, "Visibility")?.[0];
    models.set(id, {
      id, name, pos, rotDeg, scale,
      geometryIndices: [], parentId: "", geometric, materialIndices: [],
      visible: visibility === undefined || visibility >= 0.5,
    });
  }
  // Matériau connecté à la Geometry plutôt qu'au Model (certains
  // exporteurs) : rattaché aux nœuds portant cette géométrie,
  // sinon matériau par défaut blanc malgré la texture bois.
  const materialIndicesByGeometry = new Map<number, number[]>();
  const connections = fbxChild(root, "Connections");
  if (connections) {
    for (const c of fbxChildren(connections, "C")) {
      const kind = c.props[0];
      const childId = String(c.props[1] ?? "");
      const parentId = String(c.props[2] ?? "");
      if (kind === "OO") {
        const model = models.get(childId);
        if (model && models.has(parentId)) model.parentId = parentId;
        const parentModel = models.get(parentId);
        if (parentModel && geometryIndexById.has(childId)) {
          const gi = geometryIndexById.get(childId) ?? -1;
          if (gi >= 0 && !parentModel.geometryIndices.includes(gi)) {
            parentModel.geometryIndices.push(gi);
          }
        }
        // Média embarqué -> Texture (connexion Video -> Texture).
        if (imageIndexByVideoId.has(childId) && textureRefById.has(parentId)) {
          textureImageById.set(parentId, imageIndexByVideoId.get(childId) ?? 0);
        }
        if (parentModel && materialIndexById.has(childId)) {
          parentModel.materialIndices.push(materialIndexById.get(childId) ?? 0);
        }
        if (materialIndexById.has(childId) && geometryIndexById.has(parentId)) {
          const gi = geometryIndexById.get(parentId) ?? -1;
          const list = materialIndicesByGeometry.get(gi) ?? [];
          list.push(materialIndexById.get(childId) ?? 0);
          materialIndicesByGeometry.set(gi, list);
        }
      } else if (kind === "OP") {
        // Texture -> propriété du matériau (DiffuseColor, NormalMap…).
        // Média embarqué d'abord (octets dans le FBX), sinon référence
        // de fichier cherchée dans le zip par projectZip.
        const materialIndex = materialIndexById.get(parentId);
        const ref = textureRefById.get(childId);
        const imageIndex = textureImageById.get(childId);
        const property = typeof c.props[3] === "string" ? c.props[3] : "";
        if (materialIndex !== undefined && (ref || imageIndex !== undefined)) {
          const material = materials[materialIndex];
          if (material) {
            // Propriétés diffuse selon l'exporteur : DiffuseColor
            // (Blender/Maya), baseColor/base_color_map (standard
            // surface, Arnold, 3ds Max « 3dsMax|Parameters|… »),
            // albedo… Sans elles, la texture bois du FBX n'était
            // jamais rattachée et le matériau restait blanc.
            if (/diffuse|base_?color|albedo/i.test(property)
              || (property === ""
                && material.albedoImageIndex === undefined
                && !material.albedoTextureRef)) {
              if (imageIndex !== undefined) material.albedoImageIndex = imageIndex;
              else material.albedoTextureRef = ref;
            } else if (/normal|bump/i.test(property)) {
              if (imageIndex !== undefined) material.normalImageIndex = imageIndex;
              else material.normalTextureRef = ref;
            } else if (/emissive|emission/i.test(property)) {
              if (imageIndex !== undefined) material.emissionImageIndex = imageIndex;
              else material.emissionTextureRef = ref;
            }
          }
        }
      }
    }
  }
  // Transform géométrique cuit dans une copie de géométrie par nœud.
  const geometricCache = new Map<string, number>();
  for (const model of models.values()) {
    if (!model.geometric || !model.geometryIndices.length) continue;
    model.geometryIndices = model.geometryIndices.map((geometryIndex) => {
      const key = `${geometryIndex}|${model.geometric?.map((v) => v.toFixed(6)).join(",")}`;
      let cloned = geometricCache.get(key);
      if (cloned === undefined) {
        const source = geometries[geometryIndex];
        if (!source || !model.geometric) return geometryIndex;
        geometries.push({
          name: source.name,
          geometry: transformGeometry(source.geometry, model.geometric),
        });
        cloned = geometries.length - 1;
        geometricCache.set(key, cloned);
      }
      return cloned;
    });
  }
  const nodes: ImportedModelNode[] = [];
  const nodeIndexByModelId = new Map<string, number>();
  const modelList = [...models.values()];
  // Parents d'abord (tri topologique simple, cycles coupés).
  const ordered: FbxModel[] = [];
  const placed = new Set<string>();
  let progress = true;
  while (ordered.length < modelList.length && progress) {
    progress = false;
    for (const model of modelList) {
      if (placed.has(model.id)) continue;
      if (!model.parentId || placed.has(model.parentId) || !models.has(model.parentId)) {
        ordered.push(model);
        placed.add(model.id);
        progress = true;
      }
    }
  }
  for (const model of modelList) if (!placed.has(model.id)) ordered.push(model);
  for (const model of ordered) {
    nodeIndexByModelId.set(model.id, nodes.length);
    const parentIndex = model.parentId
      ? (nodeIndexByModelId.get(model.parentId) ?? -1) : -1;
    nodes.push({
      name: model.name,
      parentIndex,
      pos: model.pos, rotDeg: model.rotDeg, scale: model.scale,
      geometryIndex: model.geometryIndices[0] ?? -1,
      materialIndices: model.materialIndices.length
        ? model.materialIndices
        : materialIndicesByGeometry.get(model.geometryIndices[0] ?? -1) ?? [],
      ...(model.visible ? {} : { visible: false }),
    });
    // Géométries supplémentaires du même Model : nœuds enfants au
    // transform identité (le parent porte déjà le transform du Model).
    for (const extraIndex of model.geometryIndices.slice(1)) {
      nodes.push({
        name: geometries[extraIndex]?.name ?? model.name,
        parentIndex: nodeIndexByModelId.get(model.id) ?? -1,
        pos: [0, 0, 0], rotDeg: [0, 0, 0], scale: [1, 1, 1],
        geometryIndex: extraIndex,
        materialIndices: model.materialIndices.length
          ? model.materialIndices
          : materialIndicesByGeometry.get(extraIndex) ?? [],
        ...(model.visible ? {} : { visible: false }),
      });
    }
  }
  if (!nodes.length) {
    geometries.forEach((g, i) => nodes.push({
      name: g.name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
      scale: [1, 1, 1], geometryIndex: i,
    }));
  }
  // Géométries orphelines (aucun Model) : nœud racine pour rester visibles.
  const used = new Set(nodes.map((n) => n.geometryIndex));
  geometries.forEach((g, i) => {
    if (!used.has(i)) {
      nodes.push({
        name: g.name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
        scale: [1, 1, 1], geometryIndex: i,
      });
    }
  });
  return {
    format: "fbx", geometries, nodes,
    ...(materials.length ? { materials } : {}),
    ...(images.length ? { images } : {}),
    fileUnitScale: unitScale,
    warnings,
  };
}

// ------------------------------------------------------- Terrain Unity

export interface TerrainParseResult {
  model: ImportedModel;
  size: Vec3Tuple;
  resolution: number;
  sampledResolution: number;
}

/**
 * TerrainData .asset YAML : m_Size + heightmap uint16 (hex ou base64
 * dans m_HeightData selon les versions). Aperçu échantillonné à
 * 129×129 max (LOD honnête, signalé) ; l'asset d'origine est réinclus
 * à l'export, Unity garde le terrain exact.
 */
export function parseTerrainDataYaml(text: string, fileName = "Terrain.asset"): TerrainParseResult {
  const sizeMatch = /m_Size: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}/.exec(text);
  const size: Vec3Tuple = sizeMatch
    ? [Number(sizeMatch[1]), Number(sizeMatch[2]), Number(sizeMatch[3])]
    : [100, 10, 100];
  const resolution = Number(/m_HeightmapResolution: (\d+)/.exec(text)?.[1]
    ?? /m_HeightmapWidth: (\d+)/.exec(text)?.[1] ?? 0);
  const heightRaw = /m_HeightData: ([0-9a-fA-F+/=\s]+)/.exec(text)?.[1]?.replace(/\s/g, "") ?? "";
  let heights: Uint16Array | null = null;
  if (heightRaw && resolution > 1) {
    let bytes: Uint8Array | null = null;
    if (/^[0-9a-fA-F]+$/.test(heightRaw) && heightRaw.length % 2 === 0) {
      bytes = new Uint8Array(heightRaw.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(heightRaw.slice(i * 2, i * 2 + 2), 16);
      }
    } else {
      try { bytes = base64ToBytes(heightRaw); } catch { bytes = null; }
    }
    if (bytes && bytes.length >= resolution * resolution * 2) {
      heights = new Uint16Array(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + resolution * resolution * 2),
      );
    }
  }
  const warnings: string[] = [];
  const sampled = heights ? Math.min(resolution, 129) : 2;
  if (heights && sampled < resolution) {
    warnings.push(
      `Terrain « ${fileName} » : heightmap ${resolution}×${resolution} échantillonnée à ${sampled}×${sampled} pour l'aperçu (l'asset d'origine est conservé pour l'export Unity).`,
    );
  }
  if (!heights) {
    warnings.push(
      `Terrain « ${fileName} » : heightmap illisible en YAML (format binaire interne), aperçu en plan plat à la taille du terrain (${size[0]}×${size[2]} m). L'asset d'origine est conservé pour l'export.`,
    );
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let z = 0; z < sampled; z++) {
    for (let x = 0; x < sampled; x++) {
      const fx = sampled === 1 ? 0 : x / (sampled - 1);
      const fz = sampled === 1 ? 0 : z / (sampled - 1);
      let h = 0;
      if (heights) {
        const sx = Math.round(fx * (resolution - 1));
        const sz = Math.round(fz * (resolution - 1));
        h = ((heights[sz * resolution + sx] ?? 0) / 65535) * size[1];
      }
      positions.push(fx * size[0], h, fz * size[2]);
      uvs.push(fx, fz);
    }
  }
  for (let z = 0; z + 1 < sampled; z++) {
    for (let x = 0; x + 1 < sampled; x++) {
      const a = z * sampled + x, b = a + 1, c = a + sampled, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(index);
  const geometry = finishGeometry(
    posArr, computeFlatNormals(posArr, idxArr), new Float32Array(uvs), idxArr,
  );
  const name = fileName.replace(/\.asset$/i, "");
  return {
    size, resolution, sampledResolution: sampled,
    model: {
      format: "terrain",
      geometries: [{ name, geometry }],
      nodes: [{
        name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
        scale: [1, 1, 1], geometryIndex: 0,
      }],
      warnings,
    },
  };
}

/**
 * Mesh .asset YAML : format moderne m_VertexData (_typelessdata
 * hexadécimal, décodé par unityMesh.ts, ADR-0054 — même décodeur
 * que les meshes embarqués dans une scène/prefab), ou ancien
 * format m_Vertices / m_Triangles en clair. Illisible (mesh
 * compressé…) : erreur honnête, placeholder aux bounds m_LocalAABB.
 */
export function parseUnityMeshAssetYaml(text: string, fileName = "Mesh.asset"): ImportedModel {
  const name = /m_Name: (.+)/.exec(text)?.[1]?.trim().replace(/^"|"$/g, "")
    || fileName.replace(/\.asset$/i, "");
  const decoded = decodeUnityMeshYaml(text, name);
  if (decoded) {
    return {
      format: "mesh-asset",
      geometries: [{ name: decoded.name || name, geometry: decoded.geometry }],
      nodes: [{
        name: decoded.name || name, parentIndex: -1, pos: [0, 0, 0],
        rotDeg: [0, 0, 0], scale: [1, 1, 1], geometryIndex: 0,
      }],
      warnings: [],
    };
  }
  const verticesBlock = /m_Vertices:\s*\n((?:\s*- \{x: [^}]+\}\s*\n?)+)/.exec(text)?.[1];
  const trianglesBlock = /m_Triangles:\s*\n((?:\s*- \d+\s*\n?)+)/.exec(text)?.[1];
  if (!verticesBlock || !trianglesBlock) {
    fail(
      `Mesh « ${name} » (${fileName}) au format interne Unity non décodable ici (m_VertexData illisible ou mesh compressé) : placeholder aux bounds de l'asset. Réexporte le modèle en FBX/OBJ/glTF pour le voir ici ; l'asset d'origine reste réinclus à l'export.`,
    );
  }
  const positions: number[] = [];
  for (const m of verticesBlock.matchAll(/\{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}/g)) {
    positions.push(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  const index: number[] = [];
  for (const m of trianglesBlock.matchAll(/- (\d+)/g)) index.push(Number(m[1]));
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(index);
  const geometry = finishGeometry(
    posArr, computeFlatNormals(posArr, idxArr), null, idxArr,
  );
  return {
    format: "mesh-asset",
    geometries: [{ name, geometry }],
    nodes: [{
      name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
      scale: [1, 1, 1], geometryIndex: 0,
    }],
    warnings: [],
  };
}

/** Bounds m_LocalAABB d'un Mesh .asset (placeholder à la bonne échelle). */
export function unityMeshAssetBounds(text: string): { min: Vec3Tuple; max: Vec3Tuple } | null {
  return unityMeshBounds(text);
}

// ------------------------------------------------- Texture .asset Unity

/** Noms lisibles des TextureFormat Unity les plus courants. */
export const UNITY_TEXTURE_FORMAT_NAMES: Record<number, string> = {
  1: "Alpha8", 2: "ARGB4444", 3: "RGB24", 4: "RGBA32", 5: "ARGB32",
  7: "RGB565", 9: "R16", 10: "DXT1 (BC1)", 12: "DXT5 (BC3)",
  13: "RGBA4444", 14: "BGRA32", 15: "RHalf", 16: "RGHalf",
  17: "RGBAHalf", 18: "RFloat", 19: "RGFloat", 20: "RGBAFloat",
  23: "BC4", 24: "BC5", 25: "BC6H", 26: "BC7",
  27: "DXT1Crunched", 28: "DXT5Crunched", 34: "ETC1",
  39: "ETC2_RGB", 40: "ETC2_RGBA1", 41: "ETC2_RGBA8",
  42: "ASTC_4x4", 43: "ASTC_5x5", 44: "ASTC_6x6", 45: "ASTC_8x8",
  46: "ASTC_10x10", 47: "ASTC_12x12", 63: "R8",
};

/** Décode un bloc DXT1/DXT5 (BC1/BC3) en RGBA, ligne du haut d'abord. */
function decodeDxt(
  data: Uint8Array, width: number, height: number, withAlpha: boolean,
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const blockBytes = withAlpha ? 16 : 8;
  const blocksX = Math.ceil(width / 4);
  const rgb565 = (v: number): [number, number, number] => [
    ((v >> 11) & 31) * 255 / 31,
    ((v >> 5) & 63) * 255 / 63,
    (v & 31) * 255 / 31,
  ];
  for (let by = 0; by < Math.ceil(height / 4); by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const at = (by * blocksX + bx) * blockBytes;
      if (at + blockBytes > data.length) continue;
      const view = new DataView(data.buffer, data.byteOffset + at, blockBytes);
      const alphas = new Array<number>(16).fill(255);
      let colorAt = 0;
      if (withAlpha) {
        const a0 = data[at] ?? 0;
        const a1 = data[at + 1] ?? 0;
        const table = [a0, a1];
        if (a0 > a1) {
          for (let i = 1; i <= 6; i++) table.push(Math.round((a0 * (7 - i) + a1 * i) / 7));
        } else {
          for (let i = 1; i <= 4; i++) table.push(Math.round((a0 * (5 - i) + a1 * i) / 5));
          table.push(0, 255);
        }
        let bits = 0n;
        for (let i = 0; i < 6; i++) bits |= BigInt(data[at + 2 + i] ?? 0) << BigInt(i * 8);
        for (let i = 0; i < 16; i++) {
          alphas[i] = table[Number((bits >> BigInt(i * 3)) & 7n)] ?? 255;
        }
        colorAt = 8;
      }
      const c0 = view.getUint16(colorAt, true);
      const c1 = view.getUint16(colorAt + 2, true);
      const p0 = rgb565(c0);
      const p1 = rgb565(c1);
      const palette: [number, number, number, number][] = [
        [p0[0], p0[1], p0[2], 255],
        [p1[0], p1[1], p1[2], 255],
        c0 > c1 || withAlpha
          ? [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3, (2 * p0[2] + p1[2]) / 3, 255]
          : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2, 255],
        c0 > c1 || withAlpha
          ? [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3, (p0[2] + 2 * p1[2]) / 3, 255]
          : [0, 0, 0, 0],
      ];
      const indices = view.getUint32(colorAt + 4, true);
      for (let i = 0; i < 16; i++) {
        const x = bx * 4 + (i % 4);
        const y = by * 4 + Math.floor(i / 4);
        if (x >= width || y >= height) continue;
        const color = palette[(indices >> (i * 2)) & 3] ?? palette[0]!;
        const o = (y * width + x) * 4;
        rgba[o] = Math.round(color[0]);
        rgba[o + 1] = Math.round(color[1]);
        rgba[o + 2] = Math.round(color[2]);
        rgba[o + 3] = withAlpha ? (alphas[i] ?? 255) : Math.round(color[3]);
      }
    }
  }
  return rgba;
}

/**
 * Texture2D .asset YAML (Force Text) : dimensions, format et données
 * pixels (`image data:` en hexadécimal, ligne du bas d'abord comme
 * dans Unity). Formats décodés : non compressés courants (RGBA32,
 * RGB24, ARGB32, BGRA32, Alpha8, RGB565, RGBA/ARGB4444, R8) et
 * DXT1/DXT5. Les autres (BC7, ASTC, ETC2, crunch, half/float…)
 * lèvent une erreur française nommant le format — l'appelant garde
 * la couleur du matériau et réinclut le fichier d'origine.
 */
export function parseUnityTextureAssetYaml(
  text: string, fileName = "Texture.asset",
): DecodedTexture & { name: string; format: number; formatName: string } {
  const name = /m_Name: (.+)/.exec(text)?.[1]?.trim()
    || fileName.replace(/\.asset$/i, "");
  const width = Number(/m_Width: (\d+)/.exec(text)?.[1] ?? 0);
  const height = Number(/m_Height: (\d+)/.exec(text)?.[1] ?? 0);
  const format = Number(/m_TextureFormat: (\d+)/.exec(text)?.[1] ?? -1);
  const formatName = UNITY_TEXTURE_FORMAT_NAMES[format] ?? `format ${format}`;
  if (!width || !height) {
    fail(`Texture « ${name} » (${fileName}) sans dimensions lisibles en YAML.`);
  }
  const streamPath = /m_StreamData:\s*\n\s*offset: \d+\s*\n\s*size: (\d+)\s*\n\s*path: (.+)/.exec(text);
  if (streamPath && Number(streamPath[1]) > 0 && (streamPath[2] ?? "").trim()) {
    fail(`Texture « ${name} » (${fileName}) en streaming Unity (données hors du .asset) : non décodée dans le navigateur.`);
  }
  // « image data: <taille> » précède souvent « _typelessdata: <hex> » :
  // on prend le candidat hexadécimal le plus long, jamais la taille.
  const hexCandidates = [
    ...[...text.matchAll(/(?:image data|_typelessdata):[ \t]*([0-9a-fA-F][0-9a-fA-F ]*)/g)]
      .map((m) => (m[1] ?? "").replace(/\s/g, "")),
    ...[...text.matchAll(/(?:image data|_typelessdata):[ \t]*\n((?:[ \t]*[0-9a-fA-F]+\n?)+)/g)]
      .map((m) => (m[1] ?? "").replace(/\s/g, "")),
  ].filter((h) => h.length >= 2 && h.length % 2 === 0);
  const hex = hexCandidates.sort((a, b) => b.length - a.length)[0] ?? "";
  if (!hex || hex.length % 2 !== 0) {
    fail(`Texture « ${name} » (${fileName}, ${formatName} ${width}×${height}) sans données pixels en clair dans le YAML : non décodée dans le navigateur.`);
  }
  const data = new Uint8Array(hex.length / 2);
  for (let i = 0; i < data.length; i++) {
    data[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  const total = width * height;
  let rgba: Uint8Array;
  const need = (bytesPerPixel: number): void => {
    if (data.length < total * bytesPerPixel) {
      fail(`Texture « ${name} » (${fileName}, ${formatName}) tronquée : ${data.length} octet(s) pour ${width}×${height}.`);
    }
  };
  if (format === 10 || format === 12) {
    rgba = decodeDxt(data, width, height, format === 12);
  } else if ([1, 2, 3, 4, 5, 7, 13, 14, 63].includes(format)) {
    const bpp = format === 1 || format === 63 ? 1
      : format === 2 || format === 7 || format === 13 ? 2
      : format === 3 ? 3 : 4;
    need(bpp);
    rgba = new Uint8Array(total * 4);
    for (let i = 0; i < total; i++) {
      const s = i * bpp;
      const o = i * 4;
      if (format === 4) { // RGBA32
        rgba[o] = data[s] ?? 0; rgba[o + 1] = data[s + 1] ?? 0;
        rgba[o + 2] = data[s + 2] ?? 0; rgba[o + 3] = data[s + 3] ?? 255;
      } else if (format === 5) { // ARGB32
        rgba[o] = data[s + 1] ?? 0; rgba[o + 1] = data[s + 2] ?? 0;
        rgba[o + 2] = data[s + 3] ?? 0; rgba[o + 3] = data[s] ?? 255;
      } else if (format === 14) { // BGRA32
        rgba[o] = data[s + 2] ?? 0; rgba[o + 1] = data[s + 1] ?? 0;
        rgba[o + 2] = data[s] ?? 0; rgba[o + 3] = data[s + 3] ?? 255;
      } else if (format === 3) { // RGB24
        rgba[o] = data[s] ?? 0; rgba[o + 1] = data[s + 1] ?? 0;
        rgba[o + 2] = data[s + 2] ?? 0; rgba[o + 3] = 255;
      } else if (format === 1) { // Alpha8
        rgba[o] = 255; rgba[o + 1] = 255; rgba[o + 2] = 255;
        rgba[o + 3] = data[s] ?? 255;
      } else if (format === 63) { // R8
        const v = data[s] ?? 0;
        rgba[o] = v; rgba[o + 1] = v; rgba[o + 2] = v; rgba[o + 3] = 255;
      } else { // 16 bits : RGB565 / RGBA4444 / ARGB4444 (little-endian)
        const v = (data[s] ?? 0) | ((data[s + 1] ?? 0) << 8);
        if (format === 7) {
          rgba[o] = ((v >> 11) & 31) * 255 / 31;
          rgba[o + 1] = ((v >> 5) & 63) * 255 / 63;
          rgba[o + 2] = (v & 31) * 255 / 31;
          rgba[o + 3] = 255;
        } else if (format === 13) { // RGBA4444
          rgba[o] = ((v >> 12) & 15) * 17;
          rgba[o + 1] = ((v >> 8) & 15) * 17;
          rgba[o + 2] = ((v >> 4) & 15) * 17;
          rgba[o + 3] = (v & 15) * 17;
        } else { // ARGB4444
          rgba[o] = ((v >> 8) & 15) * 17;
          rgba[o + 1] = ((v >> 4) & 15) * 17;
          rgba[o + 2] = (v & 15) * 17;
          rgba[o + 3] = ((v >> 12) & 15) * 17;
        }
      }
    }
  } else {
    fail(`Texture « ${name} » (${fileName}) au format ${formatName} : non décodée dans le navigateur (formats décodés : RGBA32/RGB24/ARGB32/BGRA32/Alpha8/RGB565/4444/R8, DXT1/DXT5).`);
  }
  // Unity stocke la ligne du bas d'abord (UV 0,0) ; DecodedTexture
  // attend la ligne du haut d'abord (comme TGA/PSD ci-dessus).
  const flipped = new Uint8Array(rgba.length);
  const rowBytes = width * 4;
  for (let y = 0; y < height; y++) {
    flipped.set(
      rgba.subarray((height - 1 - y) * rowBytes, (height - y) * rowBytes),
      y * rowBytes,
    );
  }
  return { width, height, rgba: flipped, name, format, formatName };
}

/**
 * RenderTexture .rendertexture / .asset YAML : aucune donnée pixels
 * (Unity la génère au runtime — caméra, miroir, écran vidéo…). On
 * relit nom + dimensions pour un placeholder explicite à la bonne
 * proportion dans l'aperçu.
 */
export function parseUnityRenderTextureYaml(
  text: string, fileName = "RenderTexture.rendertexture",
): { name: string; width: number; height: number } | null {
  if (!/RenderTexture:/.test(text)) return null;
  const name = /m_Name: (.+)/.exec(text)?.[1]?.trim()
    || fileName.replace(/\.(rendertexture|asset)$/i, "");
  const width = Number(/m_Width: (\d+)/.exec(text)?.[1] ?? 0) || 256;
  const height = Number(/m_Height: (\d+)/.exec(text)?.[1] ?? 0) || 256;
  return { name, width, height };
}

/** Choix de la géométrie d'un modèle pour un GameObject donné. */
export function pickGeometry(
  model: ImportedModel,
  goName: string,
): { index: number; matchedByName: boolean } {
  const wanted = goName.replace(/\s*\(\d+\)\s*$/, "").trim().toLowerCase();
  const byName = model.geometries.findIndex(
    (g) => g.name.replace(/\s*\(\d+\)\s*$/, "").trim().toLowerCase() === wanted,
  );
  if (byName >= 0) return { index: byName, matchedByName: true };
  if (model.geometries.length === 1) return { index: 0, matchedByName: false };
  // Sinon le plus gros mesh (souvent le corps principal) — signalé par
  // l'appelant, jamais silencieux.
  let best = 0;
  model.geometries.forEach((g, i) => {
    if (g.geometry.triangleCount > (model.geometries[best]?.geometry.triangleCount ?? 0)) best = i;
  });
  return { index: best, matchedByName: false };
}
