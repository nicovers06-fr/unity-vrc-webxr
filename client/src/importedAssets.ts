// Assets 3D importés d'un projet Unity réel (ADR-0038) : parseurs maison,
// sans dépendance, pour les formats qu'Unity importe nativement et qu'on
// retrouve dans les zips de projet VRChat :
//   - FBX binaire ET ASCII (géométries, hiérarchie de Models, normales/UV)
//   - OBJ (groupes o/g)
//   - glTF / GLB (buffers embarqués ou .bin externe fourni par l'appelant)
//   - TerrainData Unity (.asset YAML, heightmap uint16)
//   - Mesh .asset YAML quand les sommets y sont en clair (ancien format)
//
// Convention de coordonnées : ces formats sont droitiers (Y haut, +Z vers
// l'observateur) ; Unity est gaucher (Y haut, +Z vers l'avant). Comme
// l'import Unity, on miroite Z (positions et normales) et on inverse le
// sens des triangles. L'échelle FBX suit UnitScaleFactor (cm -> m), comme
// le ModelImporter d'Unity avec « Use File Scale ».
//
// Ce module est pur (aucun DOM) : testé par client/test-imported-assets.ts.
// La persistance (IndexedDB) vit dans importedAssetStore.ts, la résolution
// GUID -> fichier du zip dans projectZip.ts.

export type Vec3Tuple = [number, number, number];

export interface ImportedGeometry {
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  index: Uint32Array;
  boundsMin: Vec3Tuple;
  boundsMax: Vec3Tuple;
  triangleCount: number;
}

export interface ImportedModelNode {
  name: string;
  parentIndex: number; // -1 = racine
  pos: Vec3Tuple;
  rotDeg: Vec3Tuple;
  scale: Vec3Tuple;
  /** Index dans geometries, ou -1 (nœud vide / armature). */
  geometryIndex: number;
}

export interface ImportedModel {
  format: "fbx" | "obj" | "gltf" | "glb" | "terrain" | "mesh-asset";
  geometries: { name: string; geometry: ImportedGeometry }[];
  nodes: ImportedModelNode[];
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
): ImportedGeometry {
  const { min, max } = computeBounds(positions);
  return {
    positions, normals, uvs, index,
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

// ---------------------------------------------------------------- OBJ

export function parseObj(text: string, fileName = "model.obj"): ImportedModel {
  const verts: number[] = [];
  const uvsRaw: number[] = [];
  const normalsRaw: number[] = [];
  interface Group { name: string; faces: [number, number, number][][] }
  const groups: Group[] = [];
  let current: Group = { name: fileName.replace(/\.obj$/i, ""), faces: [] };
  groups.push(current);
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
    if (head === "v") verts.push(Number(parts[1]) || 0, Number(parts[2]) || 0, -(Number(parts[3]) || 0));
    else if (head === "vt") uvsRaw.push(Number(parts[1]) || 0, Number(parts[2]) || 0);
    else if (head === "vn") normalsRaw.push(Number(parts[1]) || 0, Number(parts[2]) || 0, -(Number(parts[3]) || 0));
    else if (head === "o" || head === "g") {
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
      // Triangulation en éventail, sens inversé (miroir Z).
      for (let i = 1; i + 1 < corners.length; i++) {
        const a = corners[0], b = corners[i + 1], c = corners[i];
        if (a && b && c) current.faces.push([a, b, c]);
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
    const dedup = new Map<string, number>();
    let hasUv = false;
    let hasNormal = false;
    for (const face of group.faces) {
      for (const [vi, ti, ni] of face) {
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
    const idxArr = new Uint32Array(index);
    geometries.push({
      name: group.name,
      geometry: finishGeometry(
        posArr,
        hasNormal ? new Float32Array(normals) : computeFlatNormals(posArr, idxArr),
        hasUv ? new Float32Array(uvs) : null,
        idxArr,
      ),
    });
    nodes.push({
      name: group.name, parentIndex: -1, pos: [0, 0, 0], rotDeg: [0, 0, 0],
      scale: [1, 1, 1], geometryIndex: geometries.length - 1,
    });
  }
  if (!geometries.length) fail(`OBJ sans face exploitable : ${fileName}`);
  return { format: "obj", geometries, nodes, warnings: [] };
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
  let gltf: {
    buffers?: { uri?: string; byteLength: number }[];
    bufferViews?: GltfBufferView[];
    accessors?: GltfAccessor[];
    meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[] }[];
    nodes?: {
      name?: string; mesh?: number; children?: number[];
      translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[];
    }[];
    scenes?: { nodes?: number[] }[];
    scene?: number;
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
  const geometries: ImportedModel["geometries"] = [];
  const geometryIndexByMesh: number[] = [];
  (gltf.meshes ?? []).forEach((mesh, meshIndex) => {
    // Primitives fusionnées en une géométrie (un seul matériau d'aperçu).
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    let hasUv = false;
    let hasNormal = false;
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
        positions.push(pos[i] ?? 0, pos[i + 1] ?? 0, -(pos[i + 2] ?? 0));
      }
      const normalAcc = primitive.attributes.NORMAL !== undefined
        ? accessors[primitive.attributes.NORMAL] : undefined;
      if (normalAcc) {
        hasNormal = true;
        const nor = readGltfAccessor(normalAcc, views, buffers);
        for (let i = 0; i + 2 < nor.length; i += 3) {
          normals.push(nor[i] ?? 0, nor[i + 1] ?? 0, -(nor[i + 2] ?? 0));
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
    }
    if (!positions.length) {
      geometryIndexByMesh.push(-1);
      return;
    }
    const posArr = new Float32Array(positions);
    const idxArr = new Uint32Array(index);
    geometries.push({
      name: mesh.name ?? `Mesh${meshIndex}`,
      geometry: finishGeometry(
        posArr,
        hasNormal ? new Float32Array(normals) : computeFlatNormals(posArr, idxArr),
        hasUv ? new Float32Array(uvs) : null,
        idxArr,
      ),
    });
    geometryIndexByMesh.push(geometries.length - 1);
  });
  if (!geometries.length) fail(`glTF sans géométrie exploitable : ${fileName}`);
  const nodes: ImportedModelNode[] = [];
  const gltfNodes = gltf.nodes ?? [];
  const quatToEulerDeg = (q: number[]): Vec3Tuple => {
    const [x = 0, y = 0, z = 0, w = 1] = q;
    const sinr = 2 * (w * x + y * z), cosr = 1 - 2 * (x * x + y * y);
    const sinp = Math.max(-1, Math.min(1, 2 * (w * y - z * x)));
    const siny = 2 * (w * z + x * y), cosy = 1 - 2 * (y * y + z * z);
    // Miroir Z : rotations X/Y inversées.
    return [
      -(Math.atan2(sinr, cosr) * 180) / Math.PI,
      -(Math.asin(sinp) * 180) / Math.PI,
      (Math.atan2(siny, cosy) * 180) / Math.PI,
    ];
  };
  const visit = (nodeIndex: number, parentIndex: number): void => {
    const node = gltfNodes[nodeIndex];
    if (!node) return;
    const myIndex = nodes.length;
    const t = node.translation ?? [0, 0, 0];
    nodes.push({
      name: node.name ?? `Node${nodeIndex}`,
      parentIndex,
      pos: [t[0] ?? 0, t[1] ?? 0, -(t[2] ?? 0)],
      rotDeg: node.rotation ? quatToEulerDeg(node.rotation) : [0, 0, 0],
      scale: [
        node.scale?.[0] ?? 1, node.scale?.[1] ?? 1, node.scale?.[2] ?? 1,
      ],
      geometryIndex: node.mesh !== undefined ? (geometryIndexByMesh[node.mesh] ?? -1) : -1,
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
    }));
  }
  return { format: isGlb ? "glb" : "gltf", geometries, nodes, warnings };
}

// ---------------------------------------------------------------- FBX

interface FbxNode {
  name: string;
  props: (number | string | boolean | bigint | Float64Array | Int32Array | BigInt64Array)[];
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
          props.push(type === "S" ? decoder.decode(raw).replace(/\0.*$/s, "") : decoder.decode(raw));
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
      if (["Vertices", "PolygonVertexIndex", "Normals", "NormalsIndex", "UV", "UVIndex", "Colors", "ColorIndex"].includes(ident)) {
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

function fbxGeometry(node: FbxNode, unitScale: number): ImportedGeometry | null {
  const vertices = fbxNumberArray(fbxChild(node, "Vertices"));
  const polygonIndex = fbxNumberArray(fbxChild(node, "PolygonVertexIndex"));
  if (!vertices || !polygonIndex || vertices.length < 9) return null;
  const layerValue = (
    layerName: string, dataName: string, indexName: string,
  ): { data: Float64Array | Int32Array; index: Int32Array | null; byPolygonVertex: boolean } | null => {
    const layer = fbxChild(node, layerName);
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
  // Polygones -> triangles (éventail), sens inversé (miroir Z).
  const corners: { v: number; pv: number }[][] = [];
  let polygon: { v: number; pv: number }[] = [];
  for (let pv = 0; pv < polygonIndex.length; pv++) {
    const raw = polygonIndex[pv] ?? 0;
    const v = raw < 0 ? ~raw : raw;
    polygon.push({ v, pv });
    if (raw < 0) {
      for (let i = 1; i + 1 < polygon.length; i++) {
        const a = polygon[0], b = polygon[i + 1], c = polygon[i];
        if (a && b && c) corners.push([a, b, c]);
      }
      polygon = [];
    }
  }
  if (!corners.length) return null;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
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
      const key = `${corner.v}|${n ? n.join(",") : ""}|${uv ? uv.join(",") : ""}`;
      let id = dedup.get(key);
      if (id === undefined) {
        id = positions.length / 3;
        dedup.set(key, id);
        positions.push(
          (vertices[corner.v * 3] ?? 0) * unitScale,
          (vertices[corner.v * 3 + 1] ?? 0) * unitScale,
          -(vertices[corner.v * 3 + 2] ?? 0) * unitScale,
        );
        normals.push(n?.[0] ?? 0, n?.[1] ?? 1, -(n?.[2] ?? 0));
        uvs.push(uv?.[0] ?? 0, uv?.[1] ?? 0);
      }
      index.push(id);
    }
  }
  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(index);
  return finishGeometry(
    posArr,
    normalLayer ? new Float32Array(normals) : computeFlatNormals(posArr, idxArr),
    uvLayer ? new Float32Array(uvs) : null,
    idxArr,
  );
}

/**
 * FBX (binaire pré-décompressé par inflateFbxArrays, ou ASCII) :
 * géométries + hiérarchie de Models via Connections.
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
  const globalSettings = fbxChild(root, "GlobalSettings");
  if (globalSettings) {
    const factor = fbxProperty70(globalSettings, "UnitScaleFactor")?.[0];
    if (factor && factor > 0) unitScale = factor / 100;
  }
  const objects = fbxChild(root, "Objects");
  if (!objects) fail(`FBX sans section Objects : ${fileName}`);
  const geometryById = new Map<string, { name: string; geometry: ImportedGeometry }>();
  const geometries: ImportedModel["geometries"] = [];
  const geometryIndexById = new Map<string, number>();
  for (const node of fbxChildren(objects, "Geometry")) {
    const id = String(node.props[0] ?? "");
    const rawName = typeof node.props[1] === "string" ? node.props[1] : "";
    const name = rawName.split("\0")[0]?.replace(/^Geometry::/, "") || fileName.replace(/\.fbx$/i, "");
    const geometry = fbxGeometry(node, unitScale);
    if (!geometry) {
      warnings.push(`FBX « ${fileName} » : géométrie « ${name} » sans sommets exploitables, ignorée.`);
      continue;
    }
    geometryById.set(id, { name, geometry });
    geometries.push({ name, geometry });
    geometryIndexById.set(id, geometries.length - 1);
  }
  if (!geometries.length) fail(`FBX sans géométrie exploitable : ${fileName}`);
  interface FbxModel {
    id: string; name: string; pos: Vec3Tuple; rotDeg: Vec3Tuple; scale: Vec3Tuple;
    geometryIndex: number; parentId: string;
  }
  const models = new Map<string, FbxModel>();
  for (const node of fbxChildren(objects, "Model")) {
    const id = String(node.props[0] ?? "");
    const rawName = typeof node.props[1] === "string" ? node.props[1] : "";
    const name = rawName.split("\0")[0]?.replace(/^Model::/, "") || "Model";
    const t = fbxProperty70(node, "Lcl Translation") ?? [0, 0, 0];
    const r = fbxProperty70(node, "Lcl Rotation") ?? [0, 0, 0];
    const s = fbxProperty70(node, "Lcl Scaling") ?? [1, 1, 1];
    models.set(id, {
      id, name,
      pos: [(t[0] ?? 0) * unitScale, (t[1] ?? 0) * unitScale, -(t[2] ?? 0) * unitScale],
      // Miroir Z : rotations X/Y inversées.
      rotDeg: [-(r[0] ?? 0), -(r[1] ?? 0), r[2] ?? 0],
      scale: [s[0] ?? 1, s[1] ?? 1, s[2] ?? 1],
      geometryIndex: -1,
      parentId: "",
    });
  }
  const connections = fbxChild(root, "Connections");
  if (connections) {
    for (const c of fbxChildren(connections, "C")) {
      if (c.props[0] !== "OO") continue;
      const childId = String(c.props[1] ?? "");
      const parentId = String(c.props[2] ?? "");
      const model = models.get(childId);
      if (model && models.has(parentId)) model.parentId = parentId;
      const parentModel = models.get(parentId);
      if (parentModel && geometryIndexById.has(childId)) {
        parentModel.geometryIndex = geometryIndexById.get(childId) ?? -1;
      }
    }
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
    nodes.push({
      name: model.name,
      parentIndex: model.parentId ? (nodeIndexByModelId.get(model.parentId) ?? -1) : -1,
      pos: model.pos, rotDeg: model.rotDeg, scale: model.scale,
      geometryIndex: model.geometryIndex,
    });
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
  return { format: "fbx", geometries, nodes, warnings };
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
 * Mesh .asset YAML : seuls les anciens formats exposent m_Vertices /
 * m_Triangles en clair. Le format moderne (m_VertexData _typelessdata)
 * n'est pas décodé : erreur honnête, placeholder à l'échelle des bounds
 * m_LocalAABB quand ils sont présents.
 */
export function parseUnityMeshAssetYaml(text: string, fileName = "Mesh.asset"): ImportedModel {
  const name = /m_Name: (.+)/.exec(text)?.[1]?.trim() || fileName.replace(/\.asset$/i, "");
  const verticesBlock = /m_Vertices:\s*\n((?:\s*- \{x: [^}]+\}\s*\n?)+)/.exec(text)?.[1];
  const trianglesBlock = /m_Triangles:\s*\n((?:\s*- \d+\s*\n?)+)/.exec(text)?.[1];
  if (!verticesBlock || !trianglesBlock) {
    fail(
      `Mesh « ${name} » (${fileName}) au format interne Unity (m_VertexData binaire) : géométrie non décodée dans le navigateur, placeholder aux bounds de l'asset. Réexporte le modèle en FBX/OBJ/glTF pour le voir ici ; l'asset d'origine reste réinclus à l'export.`,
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
  const center = /m_LocalAABB:\s*\n\s*m_Center: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}\s*\n\s*m_Extent: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}/.exec(text);
  if (!center) return null;
  const c = [Number(center[1]), Number(center[2]), Number(center[3])];
  const e = [Number(center[4]), Number(center[5]), Number(center[6])];
  return {
    min: [(c[0] ?? 0) - (e[0] ?? 0), (c[1] ?? 0) - (e[1] ?? 0), (c[2] ?? 0) - (e[2] ?? 0)],
    max: [(c[0] ?? 0) + (e[0] ?? 0), (c[1] ?? 0) + (e[1] ?? 0), (c[2] ?? 0) + (e[2] ?? 0)],
  };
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
