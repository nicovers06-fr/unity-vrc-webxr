// Décodage des Mesh Unity sérialisés en YAML (classe 43), qu'ils
// vivent dans un fichier .asset ou EMBARQUÉS dans une scène/prefab
// (ADR-0054).
//
// Contexte vallée alpine : « Zone Marvel · chemin d'approche »
// n'est pas un cube — son MeshFilter référence un Mesh embarqué
// dans la scène (m_Mesh: {fileID: 899042251}, sans GUID), géométrie
// de chemin sculptée (62 sommets, bounds centre (24.75, 0.08,
// -11.18), étendue (1.76, 0.28, 3.54), transform identité).
// L'importeur ne connaissait que les meshes par GUID (FBX/OBJ/
// glTF/.asset) et les primitives built-in : l'objet devenait un
// cube unité à l'origine, sans la forme ni la place du chemin.
// Même famille : anneaux des zones, appui rocheux, CascadeNappe,
// et les overrides m_Mesh d'instance FBX (« dégagement cascade » :
// falaise/forêt/escarpement sculptés remplaçant la géométrie FBX).
//
// Format relu (Unity 2022.3, Force Text) : m_SubMeshes (firstByte/
// indexCount/topology/baseVertex), m_IndexFormat (0 = uint16,
// 1 = uint32), m_IndexBuffer (hexadécimal petit-boutiste) et
// m_VertexData (m_VertexCount, m_Channels[14] stream/offset/
// format/dimension, _typelessdata hexadécimal). Canaux Unity :
// 0 position, 1 normale, 2 tangente, 3 couleur, 4 UV0, 5-11 UV1-7,
// 12 blend weights, 13 blend indices. Formats VertexAttributeFormat :
// 0 Float32, 1 Float16, 2 UNorm8, 3 SNorm8, 4 UNorm16, 5 SNorm16,
// 6 UInt8, 7 SInt8, 8 UInt16, 9 SInt16, 10 UInt32, 11 SInt32.
// Les streams sont concaténés dans _typelessdata (chaque stream :
// vertexCount × stride, stride = fin du canal le plus loin).
// Positions/normales/UV restent en repère Unity (conversion
// Three.js au rendu, ADR-0041), comme les autres géométries
// importées. Module pur, testé par client/test-import-placement.ts
// et client/test-imported-assets.ts.

export interface UnityMeshGeometry {
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  /** Couleurs de sommets RGB (canal 3), valeurs brutes du canal. */
  colors?: Float32Array | null;
  index: Uint32Array;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  triangleCount: number;
  /** Sous-meshes par matériau (absent = un seul matériau). */
  groups?: { start: number; count: number; materialIndex: number }[];
}

export interface UnityMeshDoc {
  name: string;
  geometry: UnityMeshGeometry;
}

const FORMAT_SIZE = [4, 2, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4];

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function float16ToFloat32(bits: number): number {
  const sign = (bits >> 15) & 1 ? -1 : 1;
  const exp = (bits >> 10) & 0x1f;
  const frac = bits & 0x3ff;
  if (exp === 0) return sign * (frac / 1024) * Math.pow(2, -14);
  if (exp === 0x1f) return frac ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  return sign * (1 + frac / 1024) * Math.pow(2, exp - 15);
}

function readChannelValue(
  view: DataView, at: number, format: number,
): number {
  switch (format) {
    case 0: return view.getFloat32(at, true);
    case 1: return float16ToFloat32(view.getUint16(at, true));
    case 2: return view.getUint8(at) / 255;
    case 3: return Math.max(-1, view.getInt8(at) / 127);
    case 4: return view.getUint16(at, true) / 65535;
    case 5: return Math.max(-1, view.getInt16(at, true) / 32767);
    case 6: return view.getUint8(at);
    case 7: return view.getInt8(at);
    case 8: return view.getUint16(at, true);
    case 9: return view.getInt16(at, true);
    case 10: return view.getUint32(at, true);
    case 11: return view.getInt32(at, true);
    default: return 0;
  }
}

interface Channel {
  stream: number;
  offset: number;
  format: number;
  dimension: number;
}

/**
 * Décode un document Mesh Unity (corps YAML d'un !u!43, ou fichier
 * .asset complet). Renvoie null si le format n'est pas le
 * m_VertexData moderne décodable (ancien m_Vertices en clair,
 * mesh compressé m_CompressedMesh, données tronquées…) —
 * l'appelant garde alors un placeholder aux bounds + raison.
 */
export function decodeUnityMeshYaml(
  text: string, fallbackName = "Mesh",
): UnityMeshDoc | null {
  const name = /^ {2}m_Name: (.+)$/m.exec(text)?.[1]?.trim()
    .replace(/^"|"$/g, "") || fallbackName;
  const vertexCount = Number(
    /m_VertexCount: (\d+)/.exec(text)?.[1] ?? 0,
  );
  if (!vertexCount) return null;
  const channels: Channel[] = [
    ...text.matchAll(
      /- stream: (\d+)\s*\n\s*offset: (\d+)\s*\n\s*format: (\d+)\s*\n\s*dimension: (\d+)/g,
    ),
  ].map((m) => ({
    stream: Number(m[1]), offset: Number(m[2]),
    format: Number(m[3]), dimension: Number(m[4]),
  }));
  const position = channels[0];
  if (!position || position.dimension < 3) return null;
  const dataHex = /_typelessdata:[ \t]*([0-9a-fA-F]+)/.exec(text)?.[1];
  if (!dataHex) return null;
  const data = hexToBytes(dataHex);
  const dataSize = Number(/m_DataSize: (\d+)/.exec(text)?.[1] ?? data.length);
  if (data.length < Math.min(dataSize, data.length)) return null;

  // Stride et début de chaque stream dans _typelessdata.
  const strideByStream = new Map<number, number>();
  for (const channel of channels) {
    if (!channel.dimension) continue;
    const end = channel.offset
      + channel.dimension * (FORMAT_SIZE[channel.format] ?? 4);
    strideByStream.set(
      channel.stream,
      Math.max(strideByStream.get(channel.stream) ?? 0, end),
    );
  }
  const streamStarts = (align: number): Map<number, number> => {
    const starts = new Map<number, number>();
    let cursor = 0;
    for (const stream of [...strideByStream.keys()].sort((a, b) => a - b)) {
      if (align > 1) cursor = Math.ceil(cursor / align) * align;
      starts.set(stream, cursor);
      cursor += vertexCount * (strideByStream.get(stream) ?? 0);
    }
    return starts;
  };
  let starts = streamStarts(1);
  const totalOf = (map: Map<number, number>): number => Math.max(
    0,
    ...[...map.entries()].map(
      ([stream, start]) => start + vertexCount * (strideByStream.get(stream) ?? 0),
    ),
  );
  if (totalOf(starts) > data.length) {
    // Certaines sérialisations alignent le début de chaque stream.
    const aligned = streamStarts(16);
    if (totalOf(aligned) <= data.length) starts = aligned;
    else return null;
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const readChannel = (
    channel: Channel | undefined, components: number,
  ): Float32Array | null => {
    if (!channel || channel.dimension < components) return null;
    const stride = strideByStream.get(channel.stream) ?? 0;
    const start = starts.get(channel.stream) ?? 0;
    const size = FORMAT_SIZE[channel.format] ?? 4;
    const out = new Float32Array(vertexCount * components);
    for (let v = 0; v < vertexCount; v++) {
      for (let c = 0; c < components; c++) {
        out[v * components + c] = readChannelValue(
          view,
          start + v * stride + channel.offset + c * size,
          channel.format,
        );
      }
    }
    return out;
  };
  const positions = readChannel(position, 3);
  if (!positions) return null;
  const normals = readChannel(channels[1], 3);
  const uvs = readChannel(channels[4], 2);
  // Canal 3 = couleurs de sommets (souvent UNorm8 RGBA) : relues
  // telles quelles, comme l'entrée COLOR du shader Unity (ADR-0055).
  const colors = readChannel(channels[3], 3);

  // Index : m_IndexBuffer hexadécimal, uint16 (format 0) ou
  // uint32 (format 1) ; sous-meshes triangles (topology 0)
  // seulement — lignes/points ne sont pas des surfaces rendues
  // par un MeshRenderer standard.
  const indexFormat = Number(/m_IndexFormat: (\d+)/.exec(text)?.[1] ?? 0);
  const indexSize = indexFormat === 1 ? 4 : 2;
  const indexHex = /m_IndexBuffer:[ \t]*([0-9a-fA-F]+)/.exec(text)?.[1] ?? "";
  const indexBytes = hexToBytes(indexHex);
  const indexView = new DataView(
    indexBytes.buffer, indexBytes.byteOffset, indexBytes.byteLength,
  );
  const subMeshes = [
    ...text.matchAll(
      /firstByte: (\d+)\s*\n\s*indexCount: (\d+)\s*\n\s*topology: (\d+)\s*\n\s*baseVertex: (-?\d+)/g,
    ),
  ].map((m) => ({
    firstByte: Number(m[1]), indexCount: Number(m[2]),
    topology: Number(m[3]), baseVertex: Number(m[4]),
  }));
  const index: number[] = [];
  const groups: { start: number; count: number; materialIndex: number }[] = [];
  const readIndex = (at: number): number => (indexSize === 4
    ? indexView.getUint32(at, true)
    : indexView.getUint16(at, true));
  if (subMeshes.length) {
    subMeshes.forEach((sub, materialIndex) => {
      if (sub.topology !== 0 || !sub.indexCount) return;
      const start = index.length;
      for (let i = 0; i < sub.indexCount; i++) {
        const at = sub.firstByte + i * indexSize;
        if (at + indexSize > indexBytes.length) break;
        index.push(readIndex(at) + sub.baseVertex);
      }
      if (index.length > start) {
        groups.push({
          start, count: index.length - start, materialIndex,
        });
      }
    });
  } else {
    for (let at = 0; at + indexSize <= indexBytes.length; at += indexSize) {
      index.push(readIndex(at));
    }
  }
  if (!index.length) return null;

  const boundsMin: [number, number, number] = [
    Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ];
  const boundsMax: [number, number, number] = [
    Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (let i = 0; i < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      const value = positions[i + axis] ?? 0;
      if (value < (boundsMin[axis] ?? 0)) boundsMin[axis] = value;
      if (value > (boundsMax[axis] ?? 0)) boundsMax[axis] = value;
    }
  }
  return {
    name,
    geometry: {
      positions, normals, uvs,
      ...(colors ? { colors } : {}),
      index: new Uint32Array(index),
      boundsMin, boundsMax,
      triangleCount: Math.floor(index.length / 3),
      ...(groups.length > 1 ? { groups } : {}),
    },
  };
}

/** Bounds m_LocalAABB d'un document Mesh (placeholder à l'échelle). */
export function unityMeshBounds(
  text: string,
): { min: [number, number, number]; max: [number, number, number] } | null {
  const center = /m_LocalAABB:\s*\n\s*m_Center: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}\s*\n\s*m_Extent: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}/
    .exec(text);
  if (!center) return null;
  const c = [Number(center[1]), Number(center[2]), Number(center[3])];
  const e = [Number(center[4]), Number(center[5]), Number(center[6])];
  return {
    min: [(c[0] ?? 0) - (e[0] ?? 0), (c[1] ?? 0) - (e[1] ?? 0), (c[2] ?? 0) - (e[2] ?? 0)],
    max: [(c[0] ?? 0) + (e[0] ?? 0), (c[1] ?? 0) + (e[1] ?? 0), (c[2] ?? 0) + (e[2] ?? 0)],
  };
}
