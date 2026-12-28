// Test des parseurs d'assets importés (client/src/importedAssets.ts,
// ADR-0038) : OBJ, glTF/GLB, FBX ASCII et binaire (tableaux zlib),
// TerrainData Unity, Mesh .asset.
//
//   bun client/test-imported-assets.ts
import {
  decodePsd, decodeTga, encodeBmp32, inflateFbxArrays, parseFbx,
  parseGltf, parseObj, parseTerrainDataYaml, parseUnityMeshAssetYaml,
  parseUnityRenderTextureYaml, parseUnityTextureAssetYaml,
  pickGeometry, unityMeshAssetBounds,
} from "./src/importedAssets";
import {
  localMatrixUnity, multiplyMat4, quatFromEulerDegUnity, transformPoint,
  type Vec3Tuple,
} from "./src/unityTransform";
import {
  cachedImportedMesh, importedAssetRevision, meshRecord,
  saveImportedAssets,
} from "./src/importedAssetStore";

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
  check("glTF : géométrie + nœud (X miroité, façon glTFast)",
    model.geometries[0]?.geometry.triangleCount === 1
    && model.nodes[0]?.pos[0] === -1 && model.nodes[0]?.pos[1] === 2
    && model.nodes[0]?.pos[2] === 3
    && model.geometries[0]?.geometry.boundsMin[0] === -4
    && model.geometries[0]?.geometry.boundsMax[0] === 0);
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
  check("FBX ASCII : bounds en mètres (UnitScaleFactor 100), X miroité (ADR-0050)",
    geo?.boundsMin[0] === -6 && geo.boundsMax[0] === 0
    && geo.boundsMax[2] === 4 && geo.boundsMax[1] === 3);
  check("FBX ASCII : nœud Model relié à la géométrie, translation miroir X",
    model.nodes[0]?.geometryIndex === 0
    && model.nodes[0]?.pos[0] === -1 && model.nodes[0]?.pos[2] === 3);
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
  check("FBX binaire zlib : géométrie décompressée, échelle cm->m, X miroité",
    model.geometries[0]?.name === "Rocher"
    && geo?.triangleCount === 1
    && Math.abs((geo?.boundsMin[0] ?? 0) + 2) < 1e-6
    && Math.abs((geo?.boundsMax[1] ?? 0) - 3) < 1e-6,
    `bounds=${JSON.stringify(geo?.boundsMax)}`);
  check("FBX binaire : nœud + translation convertie (miroir X)",
    model.nodes[0]?.geometryIndex === 0
    && Math.abs((model.nodes[0]?.pos[0] ?? 0) + 1) < 1e-6
    && Math.abs((model.nodes[0]?.pos[2] ?? 0) - 0.5) < 1e-6);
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
  check("FBX PreRotation -90 X : pos (-1,2,3) m, rot Unity [-90,0,0] (miroir X)",
    Math.abs((node?.pos[0] ?? 0) + 1) < 1e-9
    && Math.abs((node?.pos[1] ?? 0) - 2) < 1e-9
    && Math.abs((node?.pos[2] ?? 0) - 3) < 1e-9
    && Math.abs((node?.rotDeg[0] ?? 0) + 90) < 1e-6,
    JSON.stringify(node));
  const geo = model.geometries[node?.geometryIndex ?? 0]?.geometry;
  check("FBX GeometricTranslation 100 cm cuite : bounds X décalées de -1 m (miroir X)",
    Math.abs((geo?.boundsMin[0] ?? 0) + 3) < 1e-9
    && Math.abs((geo?.boundsMax[0] ?? 0) + 1) < 1e-9,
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
  check("FBX Z-haut : hauteur Z 500 cm -> Y Unity 5 m, X miroité",
    Math.abs((geo?.boundsMax[1] ?? 0) - 5) < 1e-9
    && Math.abs((geo?.boundsMin[0] ?? 0) + 1) < 1e-9,
    JSON.stringify(geo && [geo.boundsMin, geo.boundsMax]));
}


// ---- ADR-0051 : nœud FBX caché + texture bois baseColor ----
// Objet caché dans Blender (Visibility 0) : inactif comme à
// l'import Unity, pas blanc visible. Texture connectée en
// « baseColor » (standard surface) et matériau connecté à la
// Geometry : la texture bois doit être rattachée, pas perdue.
{
  const fbx = `; FBX 7.4.0 project file
GlobalSettings:  {
  Version: 1000
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::BancBois", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Geometry: 1002, "Geometry::ZoneCachee", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Material: 3001, "Material::Bois", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",1,1,1
    }
  }
  Texture: 4001, "Texture::bois", "" {
    RelativeFilename: "Textures\\\\bois.png"
  }
  Model: 2001, "Model::BancBois", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
  Model: 2002, "Model::ZoneCachee", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",2,0,0
      P: "Visibility", "Visibility", "", "A",0
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",1002,2002
  C: "OO",3001,1001
  C: "OP",4001,3001, "Maya|baseColor"
  C: "OO",2001,0
  C: "OO",2002,0
}
`;
  const model = parseFbx(new TextEncoder().encode(fbx), "banc.fbx");
  const banc = model.nodes.find((n) => n.name === "BancBois");
  const zone = model.nodes.find((n) => n.name === "ZoneCachee");
  check("FBX Visibility 0 : nœud caché (inactif Unity), pas blanc",
    zone?.visible === false && banc?.visible === undefined,
    JSON.stringify(model.nodes));
  check("FBX texture baseColor + matériau sur Geometry : bois rattaché",
    model.materials?.[0]?.albedoTextureRef === "Textures/bois.png"
    && banc?.materialIndices?.join(",") === "0",
    JSON.stringify({ materials: model.materials, banc }));
}

// ---- ADR-0050 : FBX vallée alpine, valeurs brutes réelles ----
// Le modèle « Vallée (vallee.glb converti) » est un FBX (Blender,
// axis_forward=-Z, axis_up=Y : GlobalSettings Up Y+, Front Z+,
// Coord X+, UnitScaleFactor 100), instance racine rot Y 180° dans la
// scène Unity. Valeurs Lcl brutes relevées dans le fichier réel :
// banc (-90, 126.4509, 0), pancarte (0, -15.2407, 0), rose Rx-90.
// Conversion Unity = miroir de l'axe coordonnée (X) + euler FBX
// XYZ composé Rz·Ry·Rx : banc à plat (bounds monde Y 0,34..1,39,
// avant : incliné, Y -0,35..2,07, dans le sol), rose sur le spawn
// (-1.8, -10), écran karaoké sur le ProTV (-12.86, 2.36, 8.38),
// portail 01 sur son centre, pancarte face au spawn (texte lisible
// à l'endroit, avant : lue en miroir par l'arrière).
{
  const box = (hx: number, hy: number, hz: number) => {
    const v: number[] = [];
    for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) v.push(x, y, z);
    // 6 faces (quads, index négatif = fin de polygone FBX).
    const f = [0, 1, 3, -3, 4, 6, 7, -6, 0, 4, 5, -2, 2, 3, 7, -7, 0, 2, 6, -5, 1, 5, 7, -4];
    return { v: v.join(","), f: f.join(",") };
  };
  const bench = box(1, 0.4716, 0.4666);
  const sign = box(1, 0.0977, 0.0031);
  const plane = box(1, 1, 0.0032);
  const model3d = (id: number, name: string, t: string, r: string, sc: string) => `
  Model: ${id}, "Model::${name}", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",${t}
      P: "Lcl Rotation", "Lcl Rotation", "", "A",${r}
      P: "Lcl Scaling", "Lcl Scaling", "", "A",${sc}
    }
  }`;
  const geom = (id: number, name: string, b: { v: string; f: string }) => `
  Geometry: ${id}, "Geometry::${name}", "Mesh" {
    Vertices: *24 { a: ${b.v} }
    PolygonVertexIndex: *24 { a: ${b.f} }
  }`;
  const fbx = `; FBX 7.4.0 project file
GlobalSettings:  {
  Properties70:  {
    P: "UpAxis", "int", "Integer", "",1
    P: "UpAxisSign", "int", "Integer", "",1
    P: "FrontAxis", "int", "Integer", "",2
    P: "FrontAxisSign", "int", "Integer", "",1
    P: "CoordAxis", "int", "Integer", "",0
    P: "CoordAxisSign", "int", "Integer", "",1
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
${geom(1001, "Banc", bench)}${geom(1002, "Pancarte", sign)}${geom(1003, "Rose", plane)}
${model3d(2001, "Banc · entrée", "-6.2227,0.8627,13.2668", "-90,126.4509,0", "1.12,1.12,1.12")}
${model3d(2002, "Mon Portfolio XR", "-0.4506,4.499,5.1129", "0,-15.2407,0", "1.66,1.66,1.66")}
${model3d(2003, "Rose des vents incrustée", "-1.8,0.3575,10", "-90,0,0", "2.35,2.35,2.35")}
${model3d(2004, "Karaoké · écran violet", "-12.8588,2.36,-8.38", "-90,0,0", "1.6538,1.6538,1.6538")}
${model3d(2005, "Portail 01 · cadre ouvert", "-1.9546,4.5136,-24.21", "-90,60,0", "1.5336,1.5336,1.5336")}
${model3d(2006, "Pancarte · Directions", "-2.7525,0,-0.5591", "-90,-27.502,0", "1,1,1")}
${model3d(2007, "Karaoké  ↑", "1.6979,-5.282,1.7602", "90,0,0", "0.4846,0.4846,0.4846")}
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",1002,2002
  C: "OO",1003,2003
  C: "OO",1003,2004
  C: "OO",1001,2005
  C: "OO",1002,2007
  C: "OO",2007,2006
  C: "OO",2001,0
  C: "OO",2002,0
  C: "OO",2003,0
  C: "OO",2004,0
  C: "OO",2005,0
  C: "OO",2006,0
}
`;
  const model = parseFbx(new TextEncoder().encode(fbx), "Vallee.fbx");
  const byName = new Map(model.nodes.map((n) => [n.name, n]));
  const root = localMatrixUnity([0, 0, 0], [0, 180, 0], [1, 1, 1]);
  const worldMatrixOf = (name: string) => {
    const chain: typeof model.nodes = [];
    let cur = byName.get(name);
    while (cur) { chain.unshift(cur); cur = model.nodes[cur.parentIndex]; }
    let m = root;
    for (const n of chain) m = multiplyMat4(m, localMatrixUnity(n.pos, n.rotDeg, n.scale));
    return m;
  };
  const near = (a: Vec3Tuple, b: Vec3Tuple, eps = 1e-3) =>
    a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < eps);
  const banc = byName.get("Banc · entrée");
  check("FBX vallée ADR-0050 : banc local Unity pos (6.2227,.8627,13.2668) rot (-90,-126.4509,0)",
    !!banc && near(banc.pos, [6.2227, 0.8627, 13.2668])
    && near(banc.rotDeg, [-90, -126.4509, 0], 1e-3),
    JSON.stringify(banc && [banc.pos, banc.rotDeg]));
  // Bounds monde du banc : à plat sur le sol du parvis, pas incliné.
  const bancGeo = model.geometries[banc?.geometryIndex ?? 0]?.geometry;
  const bancM = worldMatrixOf("Banc · entrée");
  let minY = Infinity, maxY = -Infinity;
  if (bancGeo) {
    const p = bancGeo.positions;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const w = transformPoint(bancM, [p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0]);
      minY = Math.min(minY, w[1]); maxY = Math.max(maxY, w[1]);
    }
  }
  check("FBX vallée ADR-0050 : banc monde à plat, bounds Y 0,34..1,39 (pas dans le sol)",
    Math.abs(minY - 0.34) < 0.01 && Math.abs(maxY - 1.385) < 0.01,
    `boundsY=${minY.toFixed(3)}..${maxY.toFixed(3)}`);
  check("FBX vallée ADR-0050 : rose sur le spawn, écran karaoké sur le ProTV, portail 01 sur son centre",
    near(transformPoint(worldMatrixOf("Rose des vents incrustée"), [0, 0, 0]), [-1.8, 0.3575, -10])
    && near(transformPoint(worldMatrixOf("Karaoké · écran violet"), [0, 0, 0]), [-12.8588, 2.36, 8.38])
    && near(transformPoint(worldMatrixOf("Portail 01 · cadre ouvert"), [0, 0, 0]), [-1.9546, 4.5136, 24.21]));
  // Pancarte : centre monde (-0.4506,4.499,-5.1129), face avant (+Z
  // local) tournée vers le spawn (-1.8,-10) : texte lisible à
  // l'endroit depuis le parvis, pas en miroir par l'arrière.
  const signM = worldMatrixOf("Mon Portfolio XR");
  const signCentre = transformPoint(signM, [0, 0, 0]);
  const signFront = transformPoint(signM, [0, 0, 1])
    .map((v, i) => v - (signCentre[i] ?? 0)) as Vec3Tuple;
  const toSpawn: Vec3Tuple = [-1.8 - signCentre[0], 0, -10 - signCentre[2]];
  const dot = (signFront[0] * toSpawn[0] + signFront[2] * toSpawn[2])
    / (Math.hypot(signFront[0], signFront[2]) * Math.hypot(toSpawn[0], toSpawn[2]));
  check("FBX vallée ADR-0050 : pancarte Mon Portfolio face au spawn (texte à l'endroit)",
    near(signCentre, [-0.4506, 4.499, -5.1129]) && dot > 0.99,
    `centre=${JSON.stringify(signCentre)} dot=${dot.toFixed(4)}`);
  const directions = byName.get("Pancarte · Directions");
  const karaokeUp = byName.get("Karaoké  ↑");
  check("FBX vallée ADR-0050 : pancarte Directions parent Rx-90/yaw, enfant texte Rx+90",
    !!directions && near(directions.pos, [2.7525, 0, -0.5591])
    && near(directions.rotDeg, [-90, 27.502, 0], 1e-3)
    && !!karaokeUp && near(karaokeUp.pos, [-1.6979, -5.282, 1.7602])
    && near(karaokeUp.rotDeg, [90, 0, 0], 1e-3),
    JSON.stringify([directions?.rotDeg, karaokeUp?.pos, karaokeUp?.rotDeg]));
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
  check("OBJ miroir X (ADR-0050) : bounds X négatives, Z préservé",
    geo?.boundsMin[0] === -1 && geo.boundsMax[0] === 0
    && geo.boundsMax[2] === 1);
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
      // Matrice column-major : translation (5, 6, 7) glTF -> Unity (-5,6,7).
      matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1],
    }],
    scenes: [{ nodes: [0] }],
  };
  const model = parseGltf(new TextEncoder().encode(JSON.stringify(gltf)), "deux.gltf");
  const geo = model.geometries[0]?.geometry;
  check("glTF node.matrix : translation (-5,6,7) Unity (miroir X)",
    model.nodes[0]?.pos[0] === -5 && model.nodes[0]?.pos[1] === 6
    && model.nodes[0]?.pos[2] === 7,
    JSON.stringify(model.nodes[0]?.pos));
  check("glTF primitives : 2 groupes + matériaux PBR (alpha/double-sided)",
    geo?.groups?.length === 2
    && model.materials?.length === 2
    && model.materials[1]?.renderMode === "transparent"
    && model.materials[1]?.doubleSided === true
    && Math.abs((model.materials[1]?.opacity ?? 0) - 0.5) < 1e-9,
    JSON.stringify(model.materials));
}

// ---- ADR-0046 : glTF miroir X (glTFast), fixture du diagnostic réel ----
// Diagnostic positions monde de Nicolas (vallée alpine, 526 objets,
// importeur v45) : le modèle « Vallée (vallee.glb converti) » est une
// instance racine rot=(0,-180,0) ; sous l'ancien miroir Z, ses nœuds
// tombaient à l'opposé des interactions Unity (rose des vents monde
// (1.8,10) vs spawn (-1.8,-10), karaoké (12.85,-8.298) vs écran ProTV
// (-12.86,8.34), portails loin de leurs centres d'interaction).
// glTFast ≥ 4.x inverse X, pas Z. La fixture reconstruit les nœuds
// glTF exacts qui produisaient les valeurs locales du diagnostic sous
// miroir Z (translation glTF = (x, y, -z) de l'ancien local, quaternion
// glTF = (-qx, -qy, qz, qw) de l'ancien euler), puis vérifie les
// valeurs Unity attendues sous miroir X : local (-x, y, -z), monde
// sous racine -180° = ancien local (x, y, z) — la rose retombe sur le
// spawn, les portails sur leurs centres, la pancarte Navigation et
// ses enfants texte gardent leur hiérarchie.
{
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const buffer = new Uint8Array(positions.byteLength + indices.byteLength);
  buffer.set(new Uint8Array(positions.buffer), 0);
  buffer.set(new Uint8Array(indices.buffer), positions.byteLength);
  // [nom, ancien local diagnostic, ancien euler diagnostic, échelle]
  const diag: [string, Vec3Tuple, Vec3Tuple, number][] = [
    ["Rose des vents incrustée", [-1.8, 0.3575, -10], [90, 0, 0], 2.35],
    ["Banc · entrée", [-6.2227, 0.8627, -13.2668], [-36.4509, -90, -90], 1.12],
    ["Banc · face au parvis", [3.6682, 0.8627, -9.6482], [3.6812, 90, 90.0001], 1.12],
    ["Portail 01 · cadre ouvert", [-1.9546, 4.5136, 24.21], [30, -90, -90], 1.5336],
    ["Portail 02 · cadre ouvert", [1.7, 4.5136, 26.32], [90, 0, 0], 1.5336],
    ["Portail 03 · cadre ouvert", [5.3546, 4.5136, 24.21], [30, 90, 90], 1.5336],
    ["Pancarte · Navigation", [0, -0.2279, 0], [90, 0, 0], 1],
  ];
  const gltfNode = (name: string, oldPos: Vec3Tuple, oldRot: Vec3Tuple, s: number, children?: number[]) => {
    const q = quatFromEulerDegUnity(oldRot);
    return {
      name, mesh: 0,
      translation: [oldPos[0], oldPos[1], -oldPos[2]],
      rotation: [-q[0], -q[1], q[2], q[3]],
      scale: [s, s, s],
      ...(children ? { children } : {}),
    };
  };
  const nodes = diag.map(([name, pos, rot, s], i) =>
    gltfNode(name, pos, rot, s, i === diag.length - 1 ? [diag.length, diag.length + 1] : undefined));
  // Enfants texte de la pancarte Navigation (ancien local diagnostic).
  nodes.push(gltfNode("Accueil", [-10.2567, -7.282, -2.3882], [-90, 0, 0], 0.2861));
  nodes.push(gltfNode("À propos", [-10.2542, -7.282, -1.1713], [-90, 0, 0], 0.3742));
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
    meshes: [{ name: "Piece", primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes,
    scenes: [{ nodes: diag.map((_, i) => i) }],
  };
  const model = parseGltf(new TextEncoder().encode(JSON.stringify(gltf)), "vallee.glb");
  const byName = new Map(model.nodes.map((n) => [n.name, n]));
  const root = localMatrixUnity([0, 0, 0], [0, -180, 0], [1, 1, 1]);
  const worldOf = (name: string): Vec3Tuple => {
    const chain: typeof model.nodes = [];
    let cur = byName.get(name);
    while (cur) { chain.unshift(cur); cur = model.nodes[cur.parentIndex]; }
    let m = root;
    for (const n of chain) m = multiplyMat4(m, localMatrixUnity(n.pos, n.rotDeg, n.scale));
    return transformPoint(m, [0, 0, 0]);
  };
  const near = (a: Vec3Tuple, b: Vec3Tuple, eps = 1e-3) =>
    a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < eps);
  // Local Unity = (-x, y, -z) de l'ancien local ; monde = ancien local.
  for (const [name, oldPos] of diag) {
    const n = byName.get(name);
    check(`glTF miroir X : ${name} local + monde sous racine -180°`,
      !!n && near(n.pos, [-oldPos[0], oldPos[1], -oldPos[2]])
      && near(worldOf(name), oldPos),
      `${name} local=${JSON.stringify(n?.pos)} monde=${JSON.stringify(worldOf(name))}`);
  }
  check("glTF miroir X : rose des vents sur le spawn (-1.8,-10)",
    near(worldOf("Rose des vents incrustée"), [-1.8, 0.3575, -10]));
  check("glTF miroir X : portails 01/02/03 sur leurs centres d'interaction",
    near(worldOf("Portail 01 · cadre ouvert"), [-1.9546, 4.5136, 24.21])
    && near(worldOf("Portail 02 · cadre ouvert"), [1.7, 4.5136, 26.32])
    && near(worldOf("Portail 03 · cadre ouvert"), [5.3546, 4.5136, 24.21]));
  // Pancarte Navigation : parent Rx-90 (miroir X), enfants Rx+90,
  // monde calculé à la main : (-10.2567, 2.1603, -7.282) pour Accueil.
  const nav = byName.get("Pancarte · Navigation");
  const accueil = byName.get("Accueil");
  check("glTF miroir X : pancarte Navigation parent/enfants cohérents",
    !!nav && !!accueil
    && accueil.parentIndex === model.nodes.indexOf(nav)
    && near(nav.rotDeg, [-90, 0, 0], 1e-4)
    && near(accueil.rotDeg, [90, 0, 0], 1e-4)
    && near(accueil.pos, [10.2567, -7.282, 2.3882])
    && near(worldOf("Accueil"), [-10.2567, 2.1603, -7.282]),
    `nav rot=${JSON.stringify(nav?.rotDeg)} accueil local=${JSON.stringify(accueil?.pos)} monde=${JSON.stringify(worldOf("Accueil"))}`);
  // Orientation des bancs : quaternion Unity = (-qx, qy, -qz, qw) de
  // l'ancien euler diagnostic (conjugaison Ry180 entre miroirs).
  for (const [name, , oldRot] of diag.slice(1, 3)) {
    const n = byName.get(name);
    const qOld = quatFromEulerDegUnity(oldRot);
    const qNew = n ? quatFromEulerDegUnity(n.rotDeg) : [0, 0, 0, 0];
    const dot = Math.abs(-qOld[0] * (qNew[0] ?? 0) + qOld[1] * (qNew[1] ?? 0)
      - qOld[2] * (qNew[2] ?? 0) + qOld[3] * (qNew[3] ?? 0));
    check(`glTF miroir X : orientation ${name} (quaternion, pas d'euler approché)`,
      dot > 0.999999, `${name} rot=${JSON.stringify(n?.rotDeg)} dot=${dot}`);
  }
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


// ---- ADR-0040 : blendshapes « Phase », lignes, points, média embarqué ----
{
  // CascadeEcume-like : mesh de base + 3 cibles Shape « Phase 01-03 »
  // (sommets épars + Indexes, sans PolygonVertexIndex), une géométrie
  // en lignes (Edges), un nuage de points, texture PNG embarquée.
  const png1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const fbx = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Ecume", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 100,0,0, 0,100,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Geometry: 1002, "Geometry::Phase 01", "Shape" {
    Vertices: *6 {
      a: 0,10,0, 50,10,0
    }
    Indexes: *2 {
      a: 0,1
    }
  }
  Geometry: 1003, "Geometry::Phase 02", "Shape" {
    Vertices: *3 {
      a: 0,20,0
    }
    Indexes: *1 {
      a: 0
    }
  }
  Geometry: 1004, "Geometry::Phase 03", "Shape" {
    Vertices: *3 {
      a: 0,30,0
    }
    Indexes: *1 {
      a: 2
    }
  }
  Geometry: 1005, "Geometry::Filet", "Mesh" {
    Vertices: *6 {
      a: 0,0,0, 100,0,0, 100,100,0
    }
    Edges: *4 {
      a: 0,1, 1,2
    }
  }
  Geometry: 1006, "Geometry::Gouttes", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 50,50,0, 100,0,0
    }
  }
  Material: 3001, "Material::EcumeMat", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",1,1,1
    }
  }
  Texture: 4001, "Texture::ecume", "" {
    RelativeFilename: "vallee.fbm\\ecume.png"
  }
  Video: 5001, "Video::ecume", "Clip" {
    Filename: "C:\\Users\\nicolas\\vallee.fbm\\ecume.png"
    RelativeFilename: "vallee.fbm\\ecume.png"
    Content: "${png1x1}"
  }
  Model: 2001, "Model::Ecume", "Mesh" {
  }
  Model: 2002, "Model::Filet", "Mesh" {
  }
  Model: 2003, "Model::Gouttes", "Mesh" {
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",1005,2002
  C: "OO",1006,2003
  C: "OO",3001,2001
  C: "OP",4001,3001, "DiffuseColor"
  C: "OO",5001,4001
  C: "OO",2001,0
  C: "OO",2002,0
  C: "OO",2003,0
}
`;
  const model = parseFbx(new TextEncoder().encode(fbx), "CascadeEcume.fbx");
  check("FBX Phase : mesh de base chargé, cibles Shape exclues des géométries",
    model.geometries.some((g) => g.name === "Ecume")
    && !model.geometries.some((g) => g.name.startsWith("Phase")),
    model.geometries.map((g) => g.name).join(","));
  const blendWarnings = model.warnings.filter((w) => w.includes("blendshape"));
  check("FBX Phase : 1 seul avertissement blendshape regroupé (3 cibles nommées)",
    blendWarnings.length === 1
    && blendWarnings[0]!.includes("3 cible(s)")
    && blendWarnings[0]!.includes("Phase 01")
    && blendWarnings[0]!.includes("Phase 03"),
    JSON.stringify(model.warnings));
  const filet = model.geometries.find((g) => g.name === "Filet")?.geometry;
  check("FBX lignes (Edges) : rubans triangulés non vides",
    (filet?.triangleCount ?? 0) >= 4, `tri=${filet?.triangleCount}`);
  const gouttes = model.geometries.find((g) => g.name === "Gouttes")?.geometry;
  check("FBX points sans faces : marqueurs octaédriques (3 points)",
    (gouttes?.triangleCount ?? 0) === 24, `tri=${gouttes?.triangleCount}`);
  check("FBX média embarqué .fbm : image PNG extraite et liée au matériau",
    model.images?.length === 1
    && model.images[0]?.mime === "image/png"
    && model.materials?.[0]?.albedoImageIndex === 0,
    JSON.stringify(model.images?.map((i) => [i.name, i.mime])));
}

// ---- ADR-0040 : Texture2D .asset YAML + RenderTexture ----
{
  // RGBA32 2×2 : Unity stocke la ligne du bas d'abord.
  const rgba32 = `%YAML 1.1
--- !u!28 &2800000
Texture2D:
  m_Name: damier
  m_Width: 2
  m_Height: 2
  m_TextureFormat: 4
  image data: 8
  _typelessdata: 00ff00ff0000ffff ff0000ff ffffffff
`;
  const img = parseUnityTextureAssetYaml(rgba32, "damier.asset");
  check("Texture2D .asset RGBA32 : pixels exacts, ligne du haut d'abord",
    img.width === 2 && img.height === 2
    && img.rgba[0] === 255 && img.rgba[1] === 0
    && img.rgba[4] === 255 && img.rgba[5] === 255
    && img.rgba[8] === 0 && img.rgba[9] === 255,
    JSON.stringify([...img.rgba]));
  // DXT1 4×4 tout rouge : color0=0xF800, indices 0.
  const dxt1 = `%YAML 1.1
--- !u!28 &2800000
Texture2D:
  m_Name: rouge
  m_Width: 4
  m_Height: 4
  m_TextureFormat: 10
  _typelessdata: 00f8000000000000
`;
  const dxt = parseUnityTextureAssetYaml(dxt1, "rouge.asset");
  check("Texture2D .asset DXT1 : bloc décodé rouge opaque",
    dxt.width === 4 && dxt.rgba[0] === 255 && dxt.rgba[1] === 0
    && dxt.rgba[3] === 255,
    JSON.stringify([...dxt.rgba.slice(0, 4)]));
  let bc7Error = "";
  try {
    parseUnityTextureAssetYaml(
      rgba32.replace("m_TextureFormat: 4", "m_TextureFormat: 26"),
      "bc7.asset",
    );
  } catch (err) { bc7Error = err instanceof Error ? err.message : String(err); }
  check("Texture2D .asset BC7 : refus français nommant le format",
    bc7Error.includes("BC7"), bc7Error);
  const rt = parseUnityRenderTextureYaml(`%YAML 1.1
--- !u!84 &8400000
RenderTexture:
  m_Name: EcranVideo
  m_Width: 1280
  m_Height: 720
`);
  check("RenderTexture YAML : nom + dimensions relus",
    rt?.name === "EcranVideo" && rt.width === 1280 && rt.height === 720,
    JSON.stringify(rt));
}


// ---- ADR-0048 : origine géométrie glTF (pas de double transform) ----
// Le transform du nœud glTF vit dans le nœud Unity (instance
// dépliée), la géométrie extraite par sous-asset ne doit PAS le
// réappliquer : sommets bakés décalés de l'origine (bounds glTF
// min(2,0,0) max(4,1,0), centre (3,0.5,0)) + nœud translation
// (10,2,-5) rotation Y+90° échelle 2. Attendu Unity : géométrie
// miroir X seule, bounds min(-4,0,0) max(-2,1,0) — si le transform
// du nœud était cuit dans les sommets, les bounds seraient autour
// de (-10,2,-5) et le rendu appliquerait le transform deux fois.
// Nœud Unity : pos (-10,2,-5), rot Y-90° (conjugaison miroir X),
// échelle 2 inchangée.
{
  const positions = new Float32Array([2, 0, 0, 4, 0, 0, 2, 1, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const buffer = new Uint8Array(positions.byteLength + indices.byteLength);
  buffer.set(new Uint8Array(positions.buffer), 0);
  buffer.set(new Uint8Array(indices.buffer), positions.byteLength);
  const s = Math.SQRT1_2;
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
    meshes: [{ name: "Banc", primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes: [{
      name: "Banc · entrée", mesh: 0,
      translation: [10, 2, -5], rotation: [0, s, 0, s], scale: [2, 2, 2],
    }],
    scenes: [{ nodes: [0] }],
  };
  const model = parseGltf(new TextEncoder().encode(JSON.stringify(gltf)), "vallee.glb");
  const geo = model.geometries[0]?.geometry;
  const node = model.nodes[0];
  const near3 = (a: readonly number[] | undefined, b: number[]) =>
    Boolean(a && a.every((v, i) => Math.abs(v - (b[i] ?? NaN)) < 1e-6));
  check("ADR-0048 glTF : géométrie miroir X seule, transform nœud non baké (bounds -4..-2)",
    Boolean(geo && near3(geo.boundsMin, [-4, 0, 0]) && near3(geo.boundsMax, [-2, 1, 0])),
    JSON.stringify(geo && [geo.boundsMin, geo.boundsMax]));
  check("ADR-0048 glTF : nœud Unity pos (-10,2,-5) rot Y-90 échelle 2",
    Boolean(node && near3(node.pos, [-10, 2, -5])
      && near3(node.rotDeg, [0, -90, 0]) && near3(node.scale, [2, 2, 2])),
    JSON.stringify(node));
  // Révision d'asset : réimport même session = même assetId,
  // géométrie remplacée, révision incrémentée à chaque sauvegarde
  // (Editor3D clé ses caches Three.js dessus, ADR-0048). IndexedDB
  // absent sous bun : l'écriture échoue après la mise en cache,
  // comme dans un navigateur qui la refuse — la révision doit
  // quand même avancer.
  if (geo) {
    const id = "mesh:test-adr0048:Banc";
    const before = importedAssetRevision(id);
    const save = async (g: typeof geo) => {
      try {
        await saveImportedAssets([meshRecord(id, "Banc", "Assets/vallee.glb", "test", g)]);
      } catch { /* IndexedDB absent en test : cache + révision seuls */ }
    };
    await save(geo);
    const afterFirst = importedAssetRevision(id);
    const mirrored = {
      ...geo,
      positions: new Float32Array(geo.positions.map((v, i) => (i % 3 === 2 ? -v : v))),
      boundsMin: [-4, 0, 0] as Vec3Tuple, boundsMax: [-2, 1, 0] as Vec3Tuple,
    };
    await save(mirrored);
    check("ADR-0048 : révision d'asset incrémentée à chaque réimport même assetId",
      afterFirst === before + 1 && importedAssetRevision(id) === before + 2
      && cachedImportedMesh(id) !== null,
      `avant=${before} après1=${afterFirst} après2=${importedAssetRevision(id)}`);
  }
}

console.log(failed ? "TEST ASSETS IMPORTÉS : ÉCHEC" : "TEST ASSETS IMPORTÉS : OK (OBJ+MTL, glTF/GLB matériaux + miroir X ADR-0046 + origine/révision ADR-0048, FBX miroir coordonnée + euler ordre ADR-0050 (fixture vallée réelle), PreRotation/pivot/géométrique/Z-haut/matériaux, TGA/PSD, terrain, mesh .asset, blendshapes/lignes/points/média embarqué + Texture2D .asset/RenderTexture ADR-0040)");
process.exit(failed ? 1 : 0);
