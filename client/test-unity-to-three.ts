// Test anti-miroir Unity -> Three.js + modèles manquants (ADR-0041) :
//
//   bun client/test-unity-to-three.ts
//
// Retour Nicolas après l'ADR-0040 : « les éléments ne sont pas du
// tout à leur place ! On dirait que la map est complètement inversée
// et puis il manque au minimum 2 modèles 3D ». Causes : l'aperçu
// dessinait les coordonnées Unity (gaucher) telles quelles dans
// Three.js (droitier) = monde en miroir ; et plusieurs catégories de
// modèles pouvaient rester invisibles sans placeholder (LODGroup,
// géométrie vide comptée résolue, placeholder masqué par renderer
// désactivé/objet inactif, bounds .asset perdus).
//
// Ici : parse Unity réel (LODGroup classe 205, SkinnedMeshRenderer
// classe 137), import zip synthétique (géométrie vide, .blend,
// mesh .asset moderne avec bounds), et câblage Editor3D/App vérifié
// dans les sources (conversion à l'entrée ET à la sortie du rendu).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseUnityYaml, zipFiles } from "./src/model";
import { importProjectZip } from "./src/projectZip";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const go = (id: number, name: string, active = 1) => `--- !u!1 &${id}
GameObject:
  m_Name: ${name}
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: ${active}
`;
const tr = (id: number, goId: number, x = 0, y = 0, z = 0, father = 0) => `--- !u!4 &${id}
Transform:
  m_GameObject: {fileID: ${goId}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: ${x}, y: ${y}, z: ${z}}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: ${father}}
`;
const meshFilter = (id: number, goId: number, guid: string) => `--- !u!33 &${id}
MeshFilter:
  m_GameObject: {fileID: ${goId}}
  m_Mesh: {fileID: 4300000, guid: ${guid}, type: 3}
`;
const meshRenderer = (id: number, goId: number, enabled = 1) => `--- !u!23 &${id}
MeshRenderer:
  m_GameObject: {fileID: ${goId}}
  m_Enabled: ${enabled}
  m_Materials: []
`;

// ---- LODGroup + SkinnedMeshRenderer (parse Unity) ----
{
  const guid = "ab".repeat(16);
  const yaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${go(100, "ChaletLOD")}${tr(101, 100)}
--- !u!205 &102
LODGroup:
  m_GameObject: {fileID: 100}
  m_Enabled: 1
  m_LODs:
  - screenRelativeHeight: 0.5
    fadeTransitionWidth: 0
    renderers:
    - renderer: {fileID: 203}
  - screenRelativeHeight: 0.2
    fadeTransitionWidth: 0
    renderers:
    - renderer: {fileID: 303}
  - screenRelativeHeight: 0.05
    fadeTransitionWidth: 0
    renderers:
    - renderer: {fileID: 403}
  m_FadeMode: 0
  m_AnimateCrossFading: 0
  m_LastLODIsBillboard: 0
  m_LocalReferencePoint: {x: 0, y: 0, z: 0}
  m_Size: 4
${go(200, "Chalet_LOD0")}${tr(201, 200, 0, 0, 0, 101)}${meshFilter(202, 200, guid)}${meshRenderer(203, 200, 0)}
${go(300, "Chalet_LOD1")}${tr(301, 300, 0, 0, 0, 101)}${meshFilter(302, 300, guid)}${meshRenderer(303, 300, 1)}
${go(400, "Chalet_LOD2")}${tr(401, 400, 0, 0, 0, 101)}${meshFilter(402, 400, guid)}${meshRenderer(403, 400, 1)}
${go(500, "Personnage")}${tr(501, 500, 2, 0, 3)}
--- !u!137 &502
SkinnedMeshRenderer:
  m_GameObject: {fileID: 500}
  m_Enabled: 1
  m_Materials: []
  m_Mesh: {fileID: 4300000, guid: ${guid}, type: 3}
  m_Bones: []
  m_RootBone: {fileID: 0}
`;
  const warnings: string[] = [];
  const scene = parseUnityYaml(yaml, "Lod.unity", {
    onWarning: (m) => warnings.push(m),
  });
  const byName = (n: string) => scene.objects.find((o) => o.name === n);
  check("LOD0 : niveau 0 affiché, renderer forcé visible malgré m_Enabled: 0 sérialisé",
    byName("Chalet_LOD0")?.lodLevel === 0
    && byName("Chalet_LOD0")?.lodPreviewHidden !== true
    && byName("Chalet_LOD0")?.rendererEnabled !== false,
    );
  check("LOD1/LOD2 : masqués dans l'aperçu seulement, rendererEnabled intact",
    byName("Chalet_LOD1")?.lodLevel === 1
    && byName("Chalet_LOD1")?.lodPreviewHidden === true
    && byName("Chalet_LOD1")?.rendererEnabled !== false
    && byName("Chalet_LOD2")?.lodPreviewHidden === true);
  check("SkinnedMeshRenderer : meshAsset.skinned, position Unity conservée",
    byName("Personnage")?.meshAsset?.skinned === true
    && JSON.stringify(byName("Personnage")?.pos) === "[2,0,3]");
  check("rapport : LODGroup et SkinnedMeshRenderer nommés, comptés",
    warnings.some((w) => w.startsWith("[LOD]") && w.includes("1 LODGroup"))
    && warnings.some((w) => w.startsWith("[Meshes]") && w.includes("SkinnedMeshRenderer") && w.includes("Personnage")),
    warnings.join(" | "));
}

// ---- Import zip : géométrie vide, .blend, mesh .asset moderne ----
{
  const G = {
    emptyObj: "11".repeat(16),
    blend: "22".repeat(16),
    meshAsset: "33".repeat(16),
  };
  const meta = (guid: string) => `fileFormatVersion: 2\nguid: ${guid}\n`;
  // OBJ avec un groupe sans face exploitable pour l'objet visé +
  // un vrai triangle ailleurs : le choix par nom tombe sur le groupe
  // vide… en fait parseObj ignore les groupes sans faces ; on teste
  // donc le mesh .asset moderne (bounds) et le .blend, et un OBJ
  // entièrement sans face (modèle illisible nommé).
  const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${go(100, "ModeleBlend", 0)}${tr(101, 100, 4, 0, 7)}${meshFilter(102, 100, G.blend)}${meshRenderer(103, 100, 0)}
${go(200, "ModeleAsset")}${tr(201, 200, -3, 1, 7)}${meshFilter(202, 200, G.meshAsset)}${meshRenderer(203, 200)}
${go(300, "ModeleVide")}${tr(301, 300, 4, 0, -2)}${meshFilter(302, 300, G.emptyObj)}${meshRenderer(303, 300)}
`;
  const meshAssetYaml = `%YAML 1.1
--- !u!43 &4300000
Mesh:
  m_Name: RocherAsset
  m_LocalAABB:
    m_Center: {x: 1, y: 2, z: 3}
    m_Extent: {x: 2, y: 1, z: 4}
  m_VertexData:
    _typelessdata: 00010203
`;
  const zip = zipFiles([
    { path: "Assets/Scenes/Main.unity", content: sceneYaml },
    { path: "Assets/Models/maison.blend", content: "BLENDER-fake" },
    { path: "Assets/Models/maison.blend.meta", content: meta(G.blend) },
    { path: "Assets/Models/rocher.asset", content: meshAssetYaml },
    { path: "Assets/Models/rocher.asset.meta", content: meta(G.meshAsset) },
    { path: "Assets/Models/vide.obj", content: "o Vide\nv 0 0 0\nv 1 0 0\n" },
    { path: "Assets/Models/vide.obj.meta", content: meta(G.emptyObj) },
  ]);
  const imported = await importProjectZip(
    new Uint8Array(await zip.arrayBuffer()),
  );
  const byName = (n: string) => imported.scene.objects.find((o) => o.name === n);
  const blend = byName("ModeleBlend");
  check(".blend : placeholder nommé, position Unity (+X/+Z) conservée, inactif+renderer off conservés",
    Boolean(blend?.meshAsset?.unresolved?.includes(".blend"))
    && JSON.stringify(blend?.pos) === "[4,0,7]"
    && blend?.active === false && blend?.rendererEnabled === false,
    JSON.stringify(blend?.meshAsset));
  const asset = byName("ModeleAsset");
  check("mesh .asset moderne : placeholder aux bounds m_LocalAABB (pas 1 m)",
    Boolean(asset?.meshAsset?.unresolved)
    && JSON.stringify(asset?.meshAsset?.boundsMin) === "[-1,1,-1]"
    && JSON.stringify(asset?.meshAsset?.boundsMax) === "[3,3,7]",
    JSON.stringify(asset?.meshAsset));
  const vide = byName("ModeleVide");
  check("modèle sans face : placeholder nommé dans le rapport, jamais invisible en silence",
    Boolean(vide?.meshAsset?.unresolved)
    && imported.warnings.some((w) => w.startsWith("[Meshes]") && w.includes("ModeleVide")),
    imported.warnings.join(" | "));
  check("rapport [Meshes] nomme chaque modèle manquant",
    imported.warnings.some((w) => w.startsWith("[Meshes]")
      && w.includes("ModeleBlend") && w.includes("ModeleAsset")),
    imported.warnings.join(" | "));
}

// ---- Câblage rendu : conversion aux deux frontières ----
{
  const read = (rel: string) => readFileSync(join(import.meta.dir, rel), "utf8");
  const editor = read("src/Editor3D.ts");
  const app = read("src/App.tsx");
  check("sync : pos/euler Unity convertis en Three.js",
    editor.includes("group.position.set(...unityPosToThree(o.pos))")
    && editor.includes("unityEulerDegToThree(o.rot)"));
  check("géométrie importée convertie une fois au rendu (Z nié + enroulement)",
    editor.includes("unityGeometryToThree(data.positions, data.normals, data.index)"));
  check("gizmo/saisie VR relus en Unity (readUnityTransform)",
    editor.includes("threePosToUnity([group.position.x")
    && editor.includes("threeEulerDegToUnity(["));
  check("spawn Play/VR et présence convertis, scripts Play en Unity",
    editor.includes("unityPosToThree(spawn)")
    && editor.includes("playerPositionUnity()")
    && app.includes("editorRef.current?.playerPositionUnity()")
    && app.includes("teleportPlayerUnity(pos)"));
  check("placeholder toujours visible : filaire depthTest false, ancêtres forcés, raycast exempté",
    editor.includes("depthTest: false")
    && editor.includes("placeholderVisibleIds")
    && editor.includes('hit.object.name.startsWith("mesh-placeholder")'));
  check("sol par défaut : logos lisibles (V retourné aperçu, repeat.y négatif)",
    editor.includes("tex.repeat.set(tilingX, -tilingY)")
    && editor.includes("groundChecker"));
  check("caméra par défaut derrière le spawn (Three.js 6,5,8)",
    editor.includes("position.set(6, 5, 8)")
    && !editor.includes("position.set(6, 5, -8)"));
}

console.log(failed
  ? "TEST UNITY->THREE : ÉCHEC"
  : "TEST UNITY->THREE : OK (anti-miroir, LOD, skinned, placeholders nommés)");
process.exit(failed ? 1 : 0);
