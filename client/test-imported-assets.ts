// Test des parseurs d'assets importés (client/src/importedAssets.ts,
// ADR-0038) : OBJ, glTF/GLB, FBX ASCII et binaire (tableaux zlib),
// TerrainData Unity, Mesh .asset.
//
//   bun client/test-imported-assets.ts
import {
  decodePsd, decodeTga, encodeBmp32, inflateFbxArrays, parseFbx,
  parseGltf, parseObj, parseTerrainDataYaml, parseUnityMeshAssetYaml,
  pickGeometry, unityMeshAssetBounds,
} from "./src/importedAssets";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// ---- OBJ : deux groupes, UV/normales, indices négatifs ----
{
  const obj = `
o Sol
v -10 0 -10
v 10 0 -10
v 10 0 10
v -10 0 10
vt 0 0
vt 1 0
vt 1 1
vt 0 1
vn 0 1 0
f 1/1/1 2/2/1 3/3/1 4/4/1
o Rocher
v 0 0 0
v 2 0 0
v 1 3 0
f -3 -2 -1
`;
  const model = parseObj(obj, "vallee.obj");
  check("OBJ : 2 géométries (groupes)", model.geometries.length === 2);
  const sol = model.geometries[0]?.geometry;
  check("OBJ : sol 2 triangles, bounds 20×20, UV présentes",
    sol?.triangleCount === 2
    && sol.boundsMax[0] === 10 && sol.boundsMin[2] === -10
    && sol.uvs !== null);
  check("OBJ : pickGeometry par nom",
    pickGeometry(model, "Rocher").index === 1
    && pickGeometry(model, "Inconnu").index === 0);
}

// ---- glTF JSON embarqué + GLB ----
{
  const positions = new Float32Array([0, 0, 0, 4, 0, 0, 0, 3, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const buffer = new Uint8Array(positions.byteLength + indices.byteLength);
  buffer.set(new Uint8Array(positions.buffer), 0);
  buffer.set(new Uint8Array(indices.buffer), positions.byteLength);
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ uri: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...buffer))}`, byteLength: buffer.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR" },
    ],
    meshes: [{ name: "Triangle", primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes: [{ name: "Racine", mesh: 0, translation: [1, 2, 3] }],
    scenes: [{ nodes: [0] }],
  };
  const model = parseGltf(new TextEncoder().encode(JSON.stringify(gltf)), "tri.gltf");
  check("glTF : géométrie + nœud (Z miroité)",
    model.geometries[0]?.geometry.triangleCount === 1
    && model.nodes[0]?.pos[2] === -3);
  // GLB : même JSON + chunk BIN.
  const jsonBytes = new TextEncoder().encode(JSON.stringify({
    ...gltf, buffers: [{ byteLength: buffer.length }],
  }));
  const pad = (n: number) => (4 - (n % 4)) % 4;
  const glb = new Uint8Array(12 + 8 + jsonBytes.length + pad(jsonBytes.length)
    + 8 + buffer.length + pad(buffer.length));
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, glb.length, true);
  view.setUint32(12, jsonBytes.length + pad(jsonBytes.length), true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonBytes, 20);
  for (let i = 0; i < pad(jsonBytes.length); i++) glb[20 + jsonBytes.length + i] = 0x20;
  const binAt = 20 + jsonBytes.length + pad(jsonBytes.length);
  view.setUint32(binAt, buffer.length + pad(buffer.length), true);
  view.setUint32(binAt + 4, 0x004e4942, true);
  glb.set(buffer, binAt + 8);
  const glbModel = parseGltf(glb, "tri.glb");
  check("GLB : géométrie lue depuis le chunk BIN",
    glbModel.format === "glb" && glbModel.geometries[0]?.geometry.triangleCount === 1);
}

// ---- FBX ASCII ----
const FBX_ASCII = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXHeaderVersion: 1003
  FBXVersion: 7400
}
GlobalSettings:  {
  Version: 1000
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Chalet", "Mesh" {
    Vertices: *12 {
      a: 0,0,0, 6,0,0, 6,0,4, 0,3,2
    }
    PolygonVertexIndex: *6 {
      a: 0,1,-3, 0,2,-4
    }
    LayerElementNormal: 0 {
      MappingInformationType: "ByPolygonVertex"
      ReferenceInformationType: "Direct"
      Normals: *18 {
        a: 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0
      }
    }
    LayerElementUV: 0 {
      MappingInformationType: "ByPolygonVertex"
      ReferenceInformationType: "IndexToDirect"
      UV: *8 {
        a: 0,0, 1,0, 1,1, 0,1
      }
      UVIndex: *6 {
        a: 0,1,2, 0,2,3
      }
    }
  }
  Model: 2001, "Model::Chalet", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",1,2,3
      P: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",2001,0
}
`;
{
  const model = parseFbx(new TextEncoder().encode(FBX_ASCII), "chalet.fbx");
  const geo = model.geometries[0]?.geometry;
  check("FBX ASCII : géométrie nommée, 2 triangles, UV+normales",
    model.geometries[0]?.name === "Chalet"
    && geo?.triangleCount === 2 && geo.uvs !== null && geo.normals !== null);
  check("FBX ASCII : bounds en mètres (UnitScaleFactor 100), Z miroité",
    geo?.boundsMax[0] === 6 && geo.boundsMin[2] === -4 && geo.boundsMax[1] === 3);
  check("FBX ASCII : nœud Model relié à la géométrie, translation miroir Z",
    model.nodes[0]?.geometryIndex === 0 && model.nodes[0]?.pos[2] === -3);
}

// ---- FBX binaire (tableau Vertices compressé zlib) ----
type FbxProp =
  | { t: "L"; v: bigint } | { t: "S"; v: string } | { t: "D"; v: number }
  | { t: "d"; v: Float64Array; compress?: boolean }
  | { t: "i"; v: Int32Array };
interface FbxTestNode { name: string; props: FbxProp[]; children: FbxTestNode[] }

async function encodeFbxNode(node: FbxTestNode, at: number): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const propChunks: Uint8Array[] = [];
  for (const prop of node.props) {
    if (prop.t === "L") {
      const b = new Uint8Array(9);
      b[0] = 0x4c;
      new DataView(b.buffer).setBigInt64(1, prop.v, true);
      propChunks.push(b);
    } else if (prop.t === "S") {
      const raw = encoder.encode(prop.v);
      const b = new Uint8Array(5 + raw.length);
      b[0] = 0x53;
      new DataView(b.buffer).setUint32(1, raw.length, true);
      b.set(raw, 5);
      propChunks.push(b);
    } else if (prop.t === "D") {
      const b = new Uint8Array(9);
      b[0] = 0x44;
      new DataView(b.buffer).setFloat64(1, prop.v, true);
      propChunks.push(b);
    } else {
      const raw = new Uint8Array(prop.v.buffer, prop.v.byteOffset, prop.v.byteLength);
      let data = raw;
      let encoding = 0;
      if (prop.t === "d" && prop.compress) {
        const stream = new Blob([raw as BlobPart]).stream()
          .pipeThrough(new CompressionStream("deflate"));
        data = new Uint8Array(await new Response(stream).arrayBuffer());
        encoding = 1;
      }
      const b = new Uint8Array(13 + data.length);
      b[0] = prop.t.charCodeAt(0);
      const v = new DataView(b.buffer);
      v.setUint32(1, prop.v.length, true);
      v.setUint32(5, encoding, true);
      v.setUint32(9, data.length, true);
      b.set(data, 13);
      propChunks.push(b);
    }
  }
  const propsLength = propChunks.reduce((sum, c) => sum + c.length, 0);
  const headerSize = 13 + node.name.length;
  let childAt = at + headerSize + propsLength;
  const childChunks: Uint8Array[] = [];
  for (const child of node.children) {
    const encoded = await encodeFbxNode(child, childAt);
    childChunks.push(encoded);
    childAt += encoded.length;
  }
  const sentinel = node.children.length ? 13 : 0;
  const total = headerSize + propsLength
    + childChunks.reduce((sum, c) => sum + c.length, 0) + sentinel;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, at + total, true);
  view.setUint32(4, node.props.length, true);
  view.setUint32(8, propsLength, true);
  out[12] = node.name.length;
  out.set(encoder.encode(node.name), 13);
  let pos = headerSize;
  for (const chunk of propChunks) { out.set(chunk, pos); pos += chunk.length; }
  for (const chunk of childChunks) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

{
  const p70 = (name: string, values: number[]): FbxTestNode => ({
    name: "P",
    props: [
      { t: "S", v: name }, { t: "S", v: name }, { t: "S", v: "" },
      { t: "S", v: "A" }, ...values.map((v): FbxProp => ({ t: "D", v })),
    ],
    children: [],
  });
  const roots: FbxTestNode[] = [
    {
      name: "GlobalSettings", props: [],
      children: [{
        name: "Properties70", props: [],
        children: [p70("UnitScaleFactor", [1])], // cm : échelle 0,01
      }],
    },
    {
      name: "Objects", props: [],
      children: [
        {
          name: "Geometry",
          props: [
            { t: "L", v: 1001n }, { t: "S", v: "Rocher\0\u0001Geometry" },
            { t: "S", v: "Mesh" },
          ],
          children: [
            {
              name: "Vertices", props: [{
                t: "d", compress: true,
                v: new Float64Array([0, 0, 0, 200, 0, 0, 0, 300, 0]),
              }], children: [],
            },
            {
              name: "PolygonVertexIndex",
              props: [{ t: "i", v: new Int32Array([0, 1, -3]) }],
              children: [],
            },
          ],
        },
        {
          name: "Model",
          props: [
            { t: "L", v: 2001n }, { t: "S", v: "Rocher\0\u0001Model" },
            { t: "S", v: "Mesh" },
          ],
          children: [{
            name: "Properties70", props: [],
            children: [p70("Lcl Translation", [100, 0, 50])],
          }],
        },
      ],
    },
    {
      name: "Connections", props: [],
      children: [
        { name: "C", props: [{ t: "S", v: "OO" }, { t: "L", v: 1001n }, { t: "L", v: 2001n }], children: [] },
        { name: "C", props: [{ t: "S", v: "OO" }, { t: "L", v: 2001n }, { t: "L", v: 0n }], children: [] },
      ],
    },
  ];
  const header = new Uint8Array(27);
  header.set(new TextEncoder().encode("Kaydara FBX Binary  \0"), 0);
  header[21] = 0x1a;
  new DataView(header.buffer).setUint32(23, 7400, true);
  const chunks: Uint8Array[] = [header];
  let at = 27;
  for (const root of roots) {
    const encoded = await encodeFbxNode(root, at);
    chunks.push(encoded);
    at += encoded.length;
  }
  chunks.push(new Uint8Array(13));
  const bytes = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let pos = 0;
  for (const chunk of chunks) { bytes.set(chunk, pos); pos += chunk.length; }
  const inflated = await inflateFbxArrays(bytes);
  const model = parseFbx(inflated, "rocher.fbx");
  const geo = model.geometries[0]?.geometry;
  check("FBX binaire zlib : géométrie décompressée, échelle cm->m",
    model.geometries[0]?.name === "Rocher"
    && geo?.triangleCount === 1
    && Math.abs((geo?.boundsMax[0] ?? 0) - 2) < 1e-6
    && Math.abs((geo?.boundsMax[1] ?? 0) - 3) < 1e-6,
    `bounds=${JSON.stringify(geo?.boundsMax)}`);
  check("FBX binaire : nœud + translation convertie",
    model.nodes[0]?.geometryIndex === 0
    && Math.abs((model.nodes[0]?.pos[0] ?? 0) - 1) < 1e-6
    && Math.abs((model.nodes[0]?.pos[2] ?? 0) + 0.5) < 1e-6);
}

// ---- Terrain Unity ----
{
  const heights = new Uint16Array([0, 32768, 65535, 0, 32768, 65535, 0, 32768, 65535]);
  const hex = [...new Uint8Array(heights.buffer)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const yaml = `%YAML 1.1
--- !u!156 &15600000
TerrainData:
  m_Name: ValleeTerrain
  m_Heightmap:
    m_HeightmapResolution: 3
    m_HeightData: ${hex}
  m_Size: {x: 100, y: 20, z: 80}
`;
  const terrain = parseTerrainDataYaml(yaml, "ValleeTerrain.asset");
  const geo = terrain.model.geometries[0]?.geometry;
  check("Terrain : heightmap décodée, taille et hauteur max",
    terrain.resolution === 3
    && geo?.boundsMax[0] === 100 && geo.boundsMax[2] === 80
    && Math.abs((geo?.boundsMax[1] ?? 0) - 20) < 0.01);
  const flat = parseTerrainDataYaml(
    "TerrainData:\n  m_Size: {x: 50, y: 10, z: 50}\n", "Plat.asset",
  );
  check("Terrain sans heightmap lisible : plan plat + avertissement",
    flat.model.geometries[0]?.geometry.boundsMax[0] === 50
    && flat.model.warnings.length > 0);
}

// ---- Mesh .asset ----
{
  const yaml = `Mesh:
  m_Name: AncienMesh
  m_Vertices:
  - {x: 0, y: 0, z: 0}
  - {x: 1, y: 0, z: 0}
  - {x: 0, y: 1, z: 0}
  m_Triangles:
  - 0
  - 1
  - 2
`;
  const model = parseUnityMeshAssetYaml(yaml, "AncienMesh.asset");
  check("Mesh .asset clair : géométrie lue",
    model.geometries[0]?.geometry.triangleCount === 1);
  let threw = false;
  try {
    parseUnityMeshAssetYaml("Mesh:\n  m_VertexData:\n    _typelessdata: aabb\n", "Moderne.asset");
  } catch { threw = true; }
  check("Mesh .asset moderne : refus honnête (pas de faux mesh)", threw);
  const bounds = unityMeshAssetBounds(`Mesh:
  m_LocalAABB:
    m_Center: {x: 1, y: 2, z: 3}
    m_Extent: {x: 4, y: 5, z: 6}
`);
  check("Mesh .asset : bounds m_LocalAABB pour placeholder",
    bounds?.min[0] === -3 && bounds.max[2] === 9);
}


// ---- FBX : PreRotation Blender, pivot, géométrique, matériaux/textures ----
{
  const fbx = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXHeaderVersion: 1003
  FBXVersion: 7400
}
GlobalSettings:  {
  Version: 1000
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",1
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Rocher", "Mesh" {
    Vertices: *12 {
      a: 0,0,0, 200,0,0, 0,300,0, 0,0,400
    }
    PolygonVertexIndex: *6 {
      a: 0,1,-3, 0,2,-4
    }
    LayerElementMaterial: 0 {
      MappingInformationType: "ByPolygon"
      ReferenceInformationType: "IndexToDirect"
      Materials: *2 {
        a: 0,1
      }
    }
  }
  Material: 3001, "Material::Pierre", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.5,0.25,0
    }
  }
  Material: 3002, "Material::Mousse", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0,1,0
    }
  }
  Texture: 4001, "Texture::pierre", "" {
    RelativeFilename: "Textures\\\\pierre.png"
  }
  Model: 2001, "Model::Rocher", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",100,200,300
      P: "PreRotation", "Vector3D", "Vector", "",-90,0,0
      P: "GeometricTranslation", "Vector3D", "Vector", "",100,0,0
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",3001,2001
  C: "OO",3002,2001
  C: "OP",4001,3001, "DiffuseColor"
  C: "OO",2001,0
}
`;
  const model = parseFbx(new TextEncoder().encode(fbx), "rocher.fbx");
  const node = model.nodes[0];
  check("FBX PreRotation -90 X : pos (1,2,-3) m, rot Unity [90,0,0]",
    Math.abs((node?.pos[0] ?? 0) - 1) < 1e-9
    && Math.abs((node?.pos[1] ?? 0) - 2) < 1e-9
    && Math.abs((node?.pos[2] ?? 0) + 3) < 1e-9
    && Math.abs((node?.rotDeg[0] ?? 0) - 90) < 1e-6,
    JSON.stringify(node));
  const geo = model.geometries[node?.geometryIndex ?? 0]?.geometry;
  check("FBX GeometricTranslation 100 cm cuite : bounds X décalées de +1 m",
    Math.abs((geo?.boundsMin[0] ?? 0) - 1) < 1e-9
    && Math.abs((geo?.boundsMax[0] ?? 0) - 3) < 1e-9,
    JSON.stringify(geo && [geo.boundsMin, geo.boundsMax]));
  check("FBX LayerElementMaterial : 2 groupes de sous-mesh",
    geo?.groups?.length === 2
    && geo.groups[0]?.materialIndex === 0
    && geo.groups[1]?.materialIndex === 1,
    JSON.stringify(geo?.groups));
  check("FBX matériaux embarqués + texture diffuse liée",
    model.materials?.length === 2
    && model.materials[0]?.name === "Pierre"
    && model.materials[0]?.albedoTextureRef === "Textures/pierre.png"
    && node?.materialIndices?.join(",") === "0,1",
    JSON.stringify(model.materials));
}

// ---- FBX Z-haut (3ds Max) redressé ----
{
  const fbx = `; FBX 7.4.0 project file
GlobalSettings:  {
  Version: 1000
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",1
    P: "UpAxis", "int", "Integer", "",2
    P: "UpAxisSign", "int", "Integer", "",1
    P: "FrontAxis", "int", "Integer", "",1
    P: "FrontAxisSign", "int", "Integer", "",-1
    P: "CoordAxis", "int", "Integer", "",0
    P: "CoordAxisSign", "int", "Integer", "",1
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Tour", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 100,0,0, 0,0,500
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Model: 2001, "Model::Tour", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",2001,0
}
`;
  const model = parseFbx(new TextEncoder().encode(fbx), "tour.fbx");
  const geo = model.geometries[0]?.geometry;
  check("FBX Z-haut : hauteur Z 500 cm -> Y Unity 5 m",
    Math.abs((geo?.boundsMax[1] ?? 0) - 5) < 1e-9
    && Math.abs((geo?.boundsMax[0] ?? 0) - 1) < 1e-9,
    JSON.stringify(geo && [geo.boundsMin, geo.boundsMax]));
}

// ---- OBJ + MTL : usemtl, groupes, map_Kd ----
{
  const obj = `mtllib maison.mtl
o Maison
v 0 0 0
v 1 0 0
v 0 1 0
v 0 0 1
vt 0 0
vt 1 0
vt 0 1
usemtl Mur
f 1/1 2/2 3/3
usemtl Toit
f 1/1 3/3 4/2
`;
  const mtl = `newmtl Mur
Kd 0.8 0.2 0.2
map_Kd textures/mur.png
newmtl Toit
Kd 0.1 0.1 0.9
`;
  const model = parseObj(obj, "maison.obj", mtl);
  const geo = model.geometries[0]?.geometry;
  check("OBJ usemtl : 2 groupes, matériaux + map_Kd",
    geo?.groups?.length === 2
    && model.materials?.length === 2
    && model.materials[0]?.albedoTextureRef === "textures/mur.png"
    && model.nodes[0]?.materialIndices?.join(",") === "0,1",
    JSON.stringify(model.materials));
}

// ---- glTF : node.matrix + matériaux PBR par primitive ----
{
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const buffer = new Uint8Array(positions.byteLength + indices.byteLength);
  buffer.set(new Uint8Array(positions.buffer), 0);
  buffer.set(new Uint8Array(indices.buffer), positions.byteLength);
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ uri: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...buffer))}`, byteLength: buffer.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
    ],
    materials: [
      { name: "Rouge", pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.5 } },
      { name: "Bleu", pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 0.5] }, alphaMode: "BLEND", doubleSided: true },
    ],
    meshes: [{
      name: "DeuxFaces",
      primitives: [
        { attributes: { POSITION: 0 }, indices: 1, material: 0 },
        { attributes: { POSITION: 0 }, indices: 1, material: 1 },
      ],
    }],
    nodes: [{
      name: "Place",
      mesh: 0,
      // Matrice column-major : translation (5, 6, 7) glTF -> Unity (5,6,-7).
      matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1],
    }],
    scenes: [{ nodes: [0] }],
  };
  const model = parseGltf(new TextEncoder().encode(JSON.stringify(gltf)), "deux.gltf");
  const geo = model.geometries[0]?.geometry;
  check("glTF node.matrix : translation (5,6,-7) Unity",
    model.nodes[0]?.pos[0] === 5 && model.nodes[0]?.pos[1] === 6
    && model.nodes[0]?.pos[2] === -7,
    JSON.stringify(model.nodes[0]?.pos));
  check("glTF primitives : 2 groupes + matériaux PBR (alpha/double-sided)",
    geo?.groups?.length === 2
    && model.materials?.length === 2
    && model.materials[1]?.renderMode === "transparent"
    && model.materials[1]?.doubleSided === true
    && Math.abs((model.materials[1]?.opacity ?? 0) - 0.5) < 1e-9,
    JSON.stringify(model.materials));
}

// ---- TGA RLE + PSD brut : pixels exacts ----
{
  // TGA 2×1, 24 bpp, RLE, origine haut-gauche (descriptor 0x20).
  // Pixels BGR : rouge (0,0,255), vert (0,255,0).
  const tga = new Uint8Array([
    0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 24, 0x20,
    1, 0, 0, 255, 0, 255, 0,
  ]);
  const img = decodeTga(tga);
  check("TGA RLE : pixels rouge/vert exacts",
    img.width === 2 && img.height === 1
    && img.rgba[0] === 255 && img.rgba[1] === 0 && img.rgba[3] === 255
    && img.rgba[4] === 0 && img.rgba[5] === 255,
    JSON.stringify([...img.rgba]));
  const bmp = encodeBmp32(img);
  check("BMP32 : en-tête BM + taille",
    bmp[0] === 0x42 && bmp[1] === 0x4d && bmp.length === 54 + 2 * 4);
}
{
  // PSD 2×1 RVB 8 bits brut : R=[255,0], G=[0,255], B=[0,0].
  const psd = new Uint8Array([
    0x38, 0x42, 0x50, 0x53, 0, 1, 0, 0, 0, 0, 0, 0, 0, 3,
    0, 0, 0, 1, 0, 0, 0, 2, 0, 8, 0, 3,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 255, 0, 0, 255, 0, 0,
  ]);
  const img = decodePsd(psd);
  check("PSD brut : pixels rouge/vert exacts",
    img.width === 2 && img.rgba[0] === 255 && img.rgba[5] === 255
    && img.rgba[3] === 255,
    JSON.stringify([...img.rgba]));
}


console.log(failed ? "TEST ASSETS IMPORTÉS : ÉCHEC" : "TEST ASSETS IMPORTÉS : OK (OBJ+MTL, glTF/GLB matériaux, FBX PreRotation/pivot/géométrique/Z-haut/matériaux, TGA/PSD, terrain, mesh .asset)");
process.exit(failed ? 1 : 0);
