// Test de l'ouverture de projet VRChat/Unity en zip (client/src/projectZip.ts) :
//
//   bun client/test-project-zip.ts
//
// Round-trip exact export -> import (scène, scripts attachés, Blueprint ID,
// prefabs), import générique Unity déflaté (multi-scènes + choix, scripts
// retrouvés attachés par GUID, matériaux, prefabs, ProjectSettings), zip
// invalide / sans scène / .unity binaire / zip slip refusés proprement,
// et AUCUNE limite de poids (ADR-0034) : zip > 100 Mio lu par tranches
// depuis un Blob, zip64, > 5 000 entrées, > 500 scripts, fichier texte
// > 20 Mio, progression rapportée, menu Open Project unique (File).
import {
  buildUnityExport, defaultScene, makeObject, validateVRChat, zipFiles,
  type ProjectPrefab,
} from "./src/model";
import { importProjectZip, listProjectZipScenes, ProjectZipError } from "./src/projectZip";
import { quatFromEulerDegUnity } from "./src/unityTransform";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// Mini-constructeur de zip déflaté (méthode 8) pour simuler un zip de
// projet Unity produit par un outil externe (notre export est "stored").
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
const crc32 = (data: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function makeZip(files: { path: string; content: string | Uint8Array }[], method: 0 | 8 = 8): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path);
    const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
    const compressed = method === 8 ? await deflate(data) : data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, method, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, compressed.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, compressed);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, method, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, compressed.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + compressed.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, c) => sum + c.length, 0));
  let pos = 0;
  for (const chunk of all) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

// 1. Round-trip exact : exporter puis réimporter redonne le même projet.
{
  const scene = defaultScene("MaMap");
  const cube = scene.objects.find((o) => o.kind === "cube");
  const script = scene.scripts[0];
  if (cube && script) {
    cube.scriptId = script.id;
    cube.vrc.udonBehaviour = true;
    cube.color = "#ff0000";
  }
  const prefabObject = makeObject("chair", scene);
  const prefabs: ProjectPrefab[] = [{ name: "ChaisePref", data: prefabObject }];
  const blueprintId = "wrld_123e4567-e89b-12d3-a456-426614174000";
  const files = buildUnityExport(scene, { blueprintId, prefabs });
  check("export : métadonnées + prefab + ProjectSettings présents",
    files.some((f) => f.path === "VRChatEditorProject.json")
    && files.some((f) => f.path === "Assets/Prefabs/ChaisePref.prefab")
    && files.some((f) => f.path === "ProjectSettings/ProjectSettings.asset")
    && files.some((f) => f.path.endsWith(".unity") && f.content.includes(blueprintId)));
  const bytes = new Uint8Array(await zipFiles(files).arrayBuffer());
  const imported = await importProjectZip(bytes, { fileName: "MaMap-VRChat.zip" });
  check("round-trip : exact", imported.exactRoundTrip);
  check("round-trip : scène identique (objets, scripts attachés, hors tampon d'import ADR-0045)",
    JSON.stringify({ ...imported.scene, importMeta: undefined }) === JSON.stringify(scene));
  check("round-trip : tampon d'importeur posé (version + fichier + scène)",
    (imported.scene.importMeta?.importerVersion ?? 0) >= 45
    && imported.scene.importMeta?.fileName === "MaMap-VRChat.zip"
    && Boolean(imported.scene.importMeta?.scenePath));
  check("round-trip : Blueprint ID et prefabs identiques",
    imported.blueprintId === blueprintId
    && JSON.stringify(imported.prefabs) === JSON.stringify(prefabs));
  check("round-trip : script attaché compté", imported.attachedScriptCount === 1);
}

// 1b. ADR-0057 : round-trip exact d'un export ANCIEN (scène JSON aux
// albédos figés délavés/blancs d'un importeur précédent) : les slots
// sont rafraîchis depuis les .mat du zip — sinon réimporter notre
// export (bandeau « 1 clic » quand le zip conservé est cet export)
// ne changeait rien visuellement (vallée v55 : boutons rosés,
// chemin/cercle blancs, alors que les .mat source sont corrects).
{
  const matText = (name: string, r: number, g: number, b: number, gloss: number) => `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  serializedVersion: 8
  m_Name: ${name}
  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}
  m_SavedProperties:
    serializedVersion: 3
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: 0}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
    m_Floats:
    - _Glossiness: ${gloss}
    - _Metallic: 0
    m_Colors:
    - _Color: {r: ${r}, g: ${g}, b: ${b}, a: 1}
    - _EmissionColor: {r: 0, g: 0, b: 0, a: 1}
`;
  const metaText = (guid: string) =>
    `fileFormatVersion: 2\nguid: ${guid}\nNativeFormatImporter:\n  externalObjects: {}\n`;
  const boutonGuid = "a28ad8fa0eddfab22ab2185b478c35fb";
  const cheminGuid = "fa5fe4a8108f9a20a90093ce3d051d3b";
  const boisGuid = "a58a342f72b38a630ae0ff6b548bf306";
  const scene = defaultScene("ValleeFigee");
  const bouton = makeObject("cube", scene);
  bouton.name = "Bouton GitHub";
  bouton.color = "#819b8e"; // albédo délavé figé (ADR-0054)
  bouton.material = {
    ...bouton.material,
    sourceMaterialGuid: boutonGuid, sourceMaterialName: "BoutonPancarte",
  };
  const chemin = makeObject("cylinder", scene);
  chemin.name = "Zone Marvel · chemin d'approche";
  chemin.color = "#ffffff"; // blanc figé (avant ADR-0051)
  chemin.material = {
    ...chemin.material,
    sourceMaterialGuid: cheminGuid, sourceMaterialName: "CheminApproche",
  };
  // Matériau édité ici (provenance détachée) : sa couleur doit survivre.
  const edite = makeObject("cube", scene);
  edite.name = "Cube édité";
  edite.color = "#123456";
  scene.objects.push(bouton, chemin, edite);
  const poteau = makeObject("cube", scene);
  poteau.name = "Poteau pancarte";
  poteau.color = "#aa8b76";
  poteau.material = {
    ...poteau.material,
    sourceMaterialGuid: boisGuid, sourceMaterialName: "BoisPancarte",
  };
  const prefabs: ProjectPrefab[] = [{ name: "PoteauPref", data: poteau }];
  const encoder = new TextEncoder();
  const files = buildUnityExport(scene, {
    prefabs,
    importedSourceFiles: [
      {
        path: "Assets/Materials/BoutonPancarte.mat", guid: boutonGuid,
        bytes: encoder.encode(matText("BoutonPancarte", 0.22, 0.33, 0.27, 0.5)),
        metaText: metaText(boutonGuid),
      },
      {
        path: "Assets/Materials/CheminApproche.mat", guid: cheminGuid,
        bytes: encoder.encode(matText("CheminApproche", 0.55, 0.4, 0.26, 0.15)),
        metaText: metaText(cheminGuid),
      },
      {
        path: "Assets/Materials/BoisPancarte.mat", guid: boisGuid,
        bytes: encoder.encode(matText("BoisPancarte", 0.4, 0.26, 0.18, 0.15)),
        metaText: metaText(boisGuid),
      },
    ],
  });
  const bytes = new Uint8Array(await zipFiles(files).arrayBuffer());
  const imported = await importProjectZip(bytes, { fileName: "ValleeFigee-VRChat.zip" });
  const byName = (name: string) =>
    imported.scene.objects.find((o) => o.name === name);
  check("ADR-0057 round-trip ancien : exact + bouton rafraîchi #819b8e -> #385445 depuis BoutonPancarte.mat",
    imported.exactRoundTrip && byName("Bouton GitHub")?.color === "#385445",
    byName("Bouton GitHub")?.color);
  check("ADR-0057 round-trip ancien : chemin blanc figé -> sable/brun #8c6642 depuis CheminApproche.mat",
    byName("Zone Marvel · chemin d'approche")?.color === "#8c6642",
    byName("Zone Marvel · chemin d'approche")?.color);
  check("ADR-0057 round-trip ancien : prefab rafraîchi #aa8b76 -> brun bois #66422e",
    imported.prefabs[0]?.data.color === "#66422e",
    imported.prefabs[0]?.data.color);
  check("ADR-0057 round-trip ancien : matériau édité ici préservé (#123456)",
    byName("Cube édité")?.color === "#123456", byName("Cube édité")?.color);
  check("ADR-0057 round-trip ancien : rafraîchissement dit dans les avertissements",
    imported.warnings.some((w) => w.includes("[Matériaux]") && w.includes("rafraîchi")),
    imported.warnings.filter((w) => w.includes("[Matériaux]")).join(" | "));
}

// 2. Import générique Unity (zip déflaté, dossier parent, multi-scènes).
{
  const scriptGuid = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const materialGuid = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const blueprintId = "wrld_123e4567-e89b-12d3-a456-426614174001";
  const mainUnity = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &100
GameObject:
  m_Component:
  - component: {fileID: 101}
  - component: {fileID: 102}
  - component: {fileID: 103}
  - component: {fileID: 104}
  m_Layer: 0
  m_Name: CubeRouge
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 2, z: 3}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &102
MeshFilter:
  m_GameObject: {fileID: 100}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &103
MeshRenderer:
  m_GameObject: {fileID: 100}
  m_Materials:
  - {fileID: 2100000, guid: ${materialGuid}, type: 2}
--- !u!114 &104
MonoBehaviour:
  m_GameObject: {fileID: 100}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${scriptGuid}, type: 3}
  m_Name:
  m_EditorClassIdentifier: Assembly-CSharp::Compteur
`;
  const otherUnity = mainUnity.replace("CubeRouge", "AutreCube");
  const bytes = await makeZip([
    { path: "MonMonde/Assets/Scenes/Main.unity", content: mainUnity },
    { path: "MonMonde/Assets/Scenes/Other.unity", content: otherUnity },
    {
      path: "MonMonde/Assets/Scripts/Compteur.cs",
      content: "using UdonSharp;\npublic class Compteur : UdonSharpBehaviour { public int n = 0; }\n",
    },
    { path: "MonMonde/Assets/Scripts/Compteur.cs.meta", content: `fileFormatVersion: 2\nguid: ${scriptGuid}\n` },
    {
      path: "MonMonde/Assets/Materials/Rouge.mat",
      content: "%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: Rouge\n  m_SavedProperties:\n    m_Floats:\n    - _Glossiness: 0.25\n    - _Metallic: 0.5\n    m_Colors:\n    - _Color: {r: 1, g: 0, b: 0, a: 1}\n",
    },
    { path: "MonMonde/Assets/Materials/Rouge.mat.meta", content: `fileFormatVersion: 2\nguid: ${materialGuid}\n` },
    { path: "MonMonde/Assets/Prefabs/Sphere.prefab", content: mainUnity.replace("CubeRouge", "SpherePrefab") },
    {
      path: "MonMonde/ProjectSettings/ProjectSettings.asset",
      content: `%YAML 1.1\n--- !u!129 &1\nPlayerSettings:\n  productName: Mon Monde VRChat\n  blueprintId: ${blueprintId}\n`,
    },
    { path: "MonMonde/ProjectSettings/ProjectVersion.txt", content: "m_EditorVersion: 2022.3.22f1\n" },
    { path: "MonMonde/Assets/Textures/mur.png", content: "PNG factice" },
  ]);
  check("générique : 2 scènes listées", (await listProjectZipScenes(bytes)).length === 2);
  const imported = await importProjectZip(bytes);
  check("générique : première scène par défaut + avertissement multi-scènes",
    imported.scenePath.endsWith("Main.unity")
    && imported.warnings.some((w) => /Plusieurs scènes/.test(w)));
  const cube = imported.scene.objects.find((o) => o.name === "CubeRouge");
  check("générique : objet, position et matériau relus",
    Boolean(cube) && cube?.pos.join(",") === "1,2,3" && cube?.color === "#ff0000"
    && Math.abs((cube?.roughness ?? 0) - 0.75) < 1e-9 && cube?.metalness === 0.5);
  check("générique : script retrouvé attaché par GUID",
    imported.attachedScriptCount === 1
    && imported.scene.scripts[0]?.name === "Compteur"
    && cube?.scriptId === imported.scene.scripts[0]?.id
    && cube?.vrc.udonBehaviour === true);
  check("générique : prefab, nom de projet et Blueprint ID relus",
    imported.prefabs.length === 1 && imported.prefabs[0]?.name === "Sphere"
    && imported.projectName === "Mon Monde VRChat"
    && imported.blueprintId === blueprintId);
  check("générique : asset binaire signalé, pas perdu en silence",
    imported.warnings.some((w) => /asset\(s\) du zip non chargé/.test(w)));
  const other = await importProjectZip(bytes, { scenePath: "MonMonde/Assets/Scenes/Other.unity" });
  check("générique : choix explicite de l'autre scène",
    other.scene.objects.some((o) => o.name === "AutreCube")
    && !other.warnings.some((w) => /Plusieurs scènes/.test(w)));
}

// 3. Notre export sans JSON : import générique depuis le YAML seul
//    (placeholders VRChat + script attaché par GUID de .meta).
{
  const scene = defaultScene("YamlSeul");
  const cube = scene.objects.find((o) => o.kind === "cube");
  const script = scene.scripts[0];
  if (cube && script) { cube.scriptId = script.id; cube.vrc.udonBehaviour = true; }
  const blueprintId = "wrld_123e4567-e89b-12d3-a456-426614174002";
  const files = buildUnityExport(scene, { blueprintId })
    .filter((f) => !f.path.endsWith(".scene.json") && f.path !== "VRChatEditorProject.json");
  const bytes = new Uint8Array(await zipFiles(files).arrayBuffer());
  const imported = await importProjectZip(bytes);
  check("yaml seul : pas de round-trip exact, scène relue",
    !imported.exactRoundTrip && imported.scene.objects.length === scene.objects.length);
  check("yaml seul : script attaché et Blueprint ID retrouvés",
    imported.attachedScriptCount === 1 && imported.blueprintId === blueprintId);
  const spawn = imported.scene.objects.find((o) => o.vrc.sceneDescriptor.enabled);
  check("yaml seul : Scene Descriptor relu avec sa capacité",
    Boolean(spawn) && (spawn?.vrc.sceneDescriptor.capacity ?? 0) > 0);
  check("yaml seul : VRCWorld relu comme descriptor + spawn, 0 erreur",
    Boolean(spawn && spawn.name === "VRCWorld" && spawn.sdkPrefabId === "vrcWorld"
      && spawn.kind === "spawn")
    && validateVRChat(imported.scene, "pc").every((i) => i.level !== "error"));
}

// 3b. Projet Unity générique avec VRCWorld déplié (descriptor = GUID SDK
// inconnu hors Unity, enfant Spawn Point) : reconnu descriptor + spawn,
// aucune erreur absurde « Aucun Spawn Point / Aucun descriptor ».
{
  const worldUnity = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &100
GameObject:
  m_Component:
  - component: {fileID: 101}
  - component: {fileID: 102}
  m_Layer: 0
  m_Name: VRCWorld
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:
  - {fileID: 201}
  m_Father: {fileID: 0}
--- !u!114 &102
MonoBehaviour:
  m_GameObject: {fileID: 100}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: cccccccccccccccccccccccccccccccc, type: 3}
  m_Name:
  m_EditorClassIdentifier:
  capacity: 16
--- !u!1 &200
GameObject:
  m_Component:
  - component: {fileID: 201}
  m_Layer: 0
  m_Name: Spawn Point
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &201
Transform:
  m_GameObject: {fileID: 200}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: -2}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 101}
`;
  const bytes = await makeZip([
    { path: "ProjetBaseMondeVRChat/Assets/Scenes/Main.unity", content: worldUnity },
    { path: "ProjetBaseMondeVRChat/ProjectSettings/ProjectVersion.txt", content: "m_EditorVersion: 2022.3.22f1\n" },
  ]);
  const imported = await importProjectZip(bytes);
  const world = imported.scene.objects.find((o) => o.name === "VRCWorld");
  const spawnPoint = imported.scene.objects.find((o) => o.name === "Spawn Point");
  check("zip Unity VRCWorld : reconnu prefab SDK, descriptor + spawn",
    Boolean(world && world.sdkPrefabId === "vrcWorld" && world.kind === "spawn"
      && world.vrc.sceneDescriptor.enabled
      && spawnPoint?.kind === "spawn" && !spawnPoint.vrc.sceneDescriptor.enabled),
    JSON.stringify(imported.scene.objects.map((o) => [o.name, o.kind, o.sdkPrefabId])));
  const errors = validateVRChat(imported.scene, "pc").filter((i) => i.level === "error");
  check("zip Unity VRCWorld : 0 erreur spawn/descriptor", errors.length === 0,
    errors.map((i) => i.message).join(" | "));
}

// 4. Refus propres : zip invalide, sans scène, .unity binaire, zip slip.
{
  const expectError = async (name: string, bytes: Uint8Array, pattern: RegExp) => {
    try {
      await importProjectZip(bytes);
      check(name, false, "aucune erreur levée");
    } catch (err) {
      check(name, err instanceof ProjectZipError && pattern.test(err.message),
        err instanceof Error ? err.message : String(err));
    }
  };
  await expectError("refus : pas un zip",
    new TextEncoder().encode("ceci n'est pas un zip du tout, vraiment pas"),
    /pas un zip valide/);
  await expectError("refus : zip sans scène",
    await makeZip([{ path: "Assets/Scripts/Foo.cs", content: "public class Foo {}" }]),
    /Aucune scène Unity/);
  await expectError("refus : .unity binaire",
    await makeZip([{ path: "Assets/Scenes/Bin.unity", content: "\x00\x01\x02binaire" }]),
    /binaire/);
  await expectError("refus : zip slip",
    await makeZip([
      { path: "../evil.unity", content: "%YAML 1.1\n" },
      { path: "Assets/Scenes/Main.unity", content: "%YAML 1.1\n" },
    ]),
    /chemin dangereux/);
  const good = await makeZip([{ path: "Assets/Scenes/Main.unity", content: "%YAML 1.1\n--- !u!1 &1\nGameObject:\n  m_Name: X\n  m_TagString: Untagged\n  m_Layer: 0\n  m_IsActive: 1\n" }], 0);
  const corrupted = new Uint8Array(good);
  const dataPos = corrupted.indexOf(0x25); // '%' du YAML stocké
  if (dataPos > 0) corrupted[dataPos] = 0x24;
  await expectError("refus : CRC incohérent", corrupted, /CRC|corrompu/);
}

// 5. Aucune limite de poids (ADR-0034) : anciens plafonds tous dépassés.
{
  const sceneYaml = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!1 &100\nGameObject:\n  m_Component:\n  - component: {fileID: 101}\n  m_Layer: 0\n  m_Name: GrosProjet\n  m_TagString: Untagged\n  m_IsActive: 1\n--- !u!4 &101\nTransform:\n  m_GameObject: {fileID: 100}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 0, y: 0, z: 0}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children: []\n  m_Father: {fileID: 0}\n";
  const encoder = new TextEncoder();

  // 5a. Zip de plus de 100 Mio (ancien plafond) : un gros asset binaire
  // stocké, jamais lu ; la source Blob est lue par tranches.
  {
    const sceneData = encoder.encode(sceneYaml);
    const bigSize = 112 * 1024 * 1024;
    const entriesMeta = [
      { path: "Assets/Scenes/Main.unity", data: sceneData, size: sceneData.length, crc: crc32(sceneData) },
      { path: "Assets/Textures/enorme.png", data: null, size: bigSize, crc: 0 },
    ];
    const parts: BlobPart[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const meta of entriesMeta) {
      const name = encoder.encode(meta.path);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(8, 0, true);
      local.setUint32(14, meta.crc, true);
      local.setUint32(18, meta.size, true);
      local.setUint32(22, meta.size, true);
      local.setUint16(26, name.length, true);
      parts.push(new Uint8Array(local.buffer), name);
      if (meta.data) parts.push(meta.data as BlobPart);
      else {
        const chunk = new Uint8Array(8 * 1024 * 1024);
        for (let sent = 0; sent < bigSize; sent += chunk.length) parts.push(chunk as BlobPart);
      }
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint32(16, meta.crc, true);
      cen.setUint32(20, meta.size, true);
      cen.setUint32(24, meta.size, true);
      cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + meta.size;
    }
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entriesMeta.length, true);
    end.setUint16(10, entriesMeta.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    const blob = new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
    check("sans limite : zip de plus de 100 Mio construit", blob.size > 100 * 1024 * 1024,
      `${Math.round(blob.size / 1024 / 1024)} Mio`);
    const phases: string[] = [];
    const imported = await importProjectZip(blob, {
      fileName: "gros-projet.zip",
      onProgress: (p) => { if (phases[phases.length - 1] !== p.phase) phases.push(p.phase); },
    });
    check("sans limite : zip > 100 Mio ouvert, asset binaire signalé non chargé",
      imported.scene.objects.some((o) => o.name === "GrosProjet")
      && imported.warnings.some((w) => /asset\(s\) du zip non chargé/.test(w)));
    check("sans limite : progression rapportée (répertoire, extraction, analyse)",
      phases.join(",") === "repertoire,extraction,analyse", phases.join(","));
  }

  // 5b. Zip64 : sentinelles dans l'EOCD et le répertoire central,
  // vraies valeurs dans l'enregistrement zip64 et les champs extra.
  {
    const files = [
      { path: "Assets/Scenes/Main.unity", content: sceneYaml },
      { path: "Assets/Scripts/Zip64.cs", content: "public class Zip64 : UdonSharpBehaviour {}\n" },
    ];
    const chunks: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const file of files) {
      const name = encoder.encode(file.path);
      const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 45, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      chunks.push(new Uint8Array(local.buffer), name, data);
      const extra = new DataView(new ArrayBuffer(4 + 24));
      extra.setUint16(0, 0x0001, true);
      extra.setUint16(2, 24, true);
      extra.setBigUint64(4, BigInt(data.length), true);
      extra.setBigUint64(12, BigInt(data.length), true);
      extra.setBigUint64(20, BigInt(offset), true);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 45, true);
      cen.setUint16(6, 45, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, 0xffffffff, true);
      cen.setUint32(24, 0xffffffff, true);
      cen.setUint16(28, name.length, true);
      cen.setUint16(30, extra.byteLength, true);
      cen.setUint32(42, 0xffffffff, true);
      central.push(new Uint8Array(cen.buffer), name, new Uint8Array(extra.buffer));
      offset += 30 + name.length + data.length;
    }
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const zip64Record = new DataView(new ArrayBuffer(56));
    zip64Record.setUint32(0, 0x06064b50, true);
    zip64Record.setBigUint64(4, 44n, true);
    zip64Record.setUint16(12, 45, true);
    zip64Record.setUint16(14, 45, true);
    zip64Record.setBigUint64(24, BigInt(files.length), true);
    zip64Record.setBigUint64(32, BigInt(files.length), true);
    zip64Record.setBigUint64(40, BigInt(centralSize), true);
    zip64Record.setBigUint64(48, BigInt(offset), true);
    const locator = new DataView(new ArrayBuffer(20));
    locator.setUint32(0, 0x07064b50, true);
    locator.setBigUint64(8, BigInt(offset + centralSize), true);
    locator.setUint32(16, 1, true);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 0xffff, true);
    end.setUint16(10, 0xffff, true);
    end.setUint32(12, 0xffffffff, true);
    end.setUint32(16, 0xffffffff, true);
    const all = [...chunks, ...central,
      new Uint8Array(zip64Record.buffer), new Uint8Array(locator.buffer),
      new Uint8Array(end.buffer)];
    const bytes = new Uint8Array(all.reduce((sum, c) => sum + c.length, 0));
    let pos = 0;
    for (const chunk of all) { bytes.set(chunk, pos); pos += chunk.length; }
    const imported = await importProjectZip(bytes);
    check("sans limite : zip64 ouvert (scène + script)",
      imported.scene.objects.some((o) => o.name === "GrosProjet")
      && imported.scene.scripts.some((s) => s.name === "Zip64"));
  }

  // 5c. Plus de 5 000 entrées et plus de 500 scripts : tous importés.
  {
    const files = [{ path: "Assets/Scenes/Main.unity", content: sceneYaml }];
    for (let i = 0; i < 501; i++) {
      files.push({
        path: `Assets/Scripts/Script${i}.cs`,
        content: `public class Script${i} : UdonSharpBehaviour {}\n`,
      });
    }
    for (let i = 0; i < 4600; i++) {
      files.push({ path: `Assets/Docs/note${i}.txt`, content: "note\n" });
    }
    const imported = await importProjectZip(await makeZip(files));
    check("sans limite : > 5 000 entrées, 501 scripts tous importés",
      imported.scene.scripts.length === 501
      && !imported.warnings.some((w) => /seuls les/.test(w)),
      `${imported.scene.scripts.length} scripts`);
  }

  // 5d. Fichier texte de plus de 20 Mio une fois décompressé.
  {
    const bigScript = `public class Enorme : UdonSharpBehaviour {}\n//${"a".repeat(21 * 1024 * 1024)}\n`;
    const imported = await importProjectZip(await makeZip([
      { path: "Assets/Scenes/Main.unity", content: sceneYaml },
      { path: "Assets/Scripts/Enorme.cs", content: bigScript },
    ]));
    check("sans limite : script de plus de 20 Mio importé en entier",
      (imported.scene.scripts[0]?.source.length ?? 0) > 20 * 1024 * 1024);
  }

  // 5e. Menu Open Project unique : dans File, plus dans Assets.
  {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const app = readFileSync(join(import.meta.dir, "src", "App.tsx"), "utf8");
    const occurrences = app.split('{ label: "Open Project… (.zip VRChat/Unity)"').length - 1;
    const assetsMenu = app.slice(app.indexOf("    Assets: ["), app.indexOf("    GameObject:"));
    check("menu : Open Project une seule fois, dans File (absent d'Assets)",
      occurrences === 1 && !assetsMenu.includes("Open Project"),
      `${occurrences} occurrence(s)`);
  }
}


  // 6. Projet réel type vallée alpine (ADR-0038) : instances de prefab
  // dépliées (chalet + enfant stripped + enfant ajouté), VRCWorld sans
  // source dans le zip (placeholder spawn), terrain, gros modèle FBX,
  // OBJ + matériau texturé, prefab inconnu en placeholder motivé.
  {
    const GUID = {
      chaletPrefab: "a".repeat(32),
      chaletFbx: "b".repeat(32),
      rockObj: "c".repeat(32),
      terrain: "d".repeat(32),
      material: "e".repeat(32),
      texture: "f".repeat(32),
      vrcWorldAbsent: "1".repeat(32),
      unknownPrefab: "2".repeat(32),
    };
    const meta = (guid: string) =>
      `fileFormatVersion: 2\nguid: ${guid}\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`;
    const fbxAscii = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Toit", "Mesh" {
    Vertices: *12 {
      a: 0,0,0, 8,0,0, 8,0,6, 4,3,3
    }
    PolygonVertexIndex: *6 {
      a: 0,1,-3, 0,2,-4
    }
  }
  Model: 2001, "Model::Toit", "Mesh" {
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
    const chaletPrefab = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Chalet
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &1001
Transform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:
  - {fileID: 2001}
  m_Father: {fileID: 0}
--- !u!1 &2000
GameObject:
  m_Name: Toit
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 2.5, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
--- !u!33 &2002
MeshFilter:
  m_GameObject: {fileID: 2000}
  m_Mesh: {fileID: 4300000, guid: ${GUID.chaletFbx}, type: 3}
--- !u!23 &2003
MeshRenderer:
  m_GameObject: {fileID: 2000}
  m_Materials:
  - {fileID: 2100000, guid: ${GUID.material}, type: 2}
`;
    const heights = new Uint16Array([0, 32768, 65535, 0, 32768, 65535, 0, 32768, 65535]);
    const heightHex = [...new Uint8Array(heights.buffer)]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    const sceneYamlValley = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1001 &9001
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 1000, guid: ${GUID.chaletPrefab}, type: 3}
      propertyPath: m_Name
      value: Chalet de la vallée
      objectReference: {fileID: 0}
    - target: {fileID: 1001, guid: ${GUID.chaletPrefab}, type: 3}
      propertyPath: m_LocalPosition.x
      value: 10
      objectReference: {fileID: 0}
    - target: {fileID: 1001, guid: ${GUID.chaletPrefab}, type: 3}
      propertyPath: m_LocalPosition.z
      value: 5
      objectReference: {fileID: 0}
    - target: {fileID: 1001, guid: ${GUID.chaletPrefab}, type: 3}
      propertyPath: m_LocalScale.x
      value: 2
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${GUID.chaletPrefab}, type: 3}
--- !u!4 &7001 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 2001, guid: ${GUID.chaletPrefab}, type: 3}
  m_PrefabInstance: {fileID: 9001}
  m_PrefabAsset: {fileID: 0}
--- !u!1 &3000
GameObject:
  m_Name: Panneau ajouté
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &3001
Transform:
  m_GameObject: {fileID: 3000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 4, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 7001}
--- !u!1001 &9002
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 111, guid: ${GUID.vrcWorldAbsent}, type: 3}
      propertyPath: m_Name
      value: VRCWorld
      objectReference: {fileID: 0}
    - target: {fileID: 112, guid: ${GUID.vrcWorldAbsent}, type: 3}
      propertyPath: m_LocalPosition.y
      value: 1
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${GUID.vrcWorldAbsent}, type: 3}
--- !u!1001 &9003
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 222, guid: ${GUID.unknownPrefab}, type: 3}
      propertyPath: m_Name
      value: Mystère
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${GUID.unknownPrefab}, type: 3}
--- !u!1 &4000
GameObject:
  m_Name: Sol vallée
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &4001
Transform:
  m_GameObject: {fileID: 4000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: -50, y: 0, z: -40}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!218 &4002
Terrain:
  m_GameObject: {fileID: 4000}
  m_TerrainData: {fileID: 15600000, guid: ${GUID.terrain}, type: 2}
--- !u!1 &5000
GameObject:
  m_Name: Rocher
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &5001
Transform:
  m_GameObject: {fileID: 5000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 3, y: 0, z: -2}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &5002
MeshFilter:
  m_GameObject: {fileID: 5000}
  m_Mesh: {fileID: 4300000, guid: ${GUID.rockObj}, type: 3}
--- !u!23 &5003
MeshRenderer:
  m_GameObject: {fileID: 5000}
  m_Materials:
  - {fileID: 2100000, guid: ${GUID.material}, type: 2}
`;
    const imported = await importProjectZip(await makeZip([
      { path: "Vallee/Assets/Scenes/Vallee.unity", content: sceneYamlValley },
      { path: "Vallee/Assets/Prefabs/Chalet.prefab", content: chaletPrefab },
      { path: "Vallee/Assets/Prefabs/Chalet.prefab.meta", content: meta(GUID.chaletPrefab) },
      { path: "Vallee/Assets/Models/chalet.fbx", content: fbxAscii },
      { path: "Vallee/Assets/Models/chalet.fbx.meta", content: meta(GUID.chaletFbx) },
      {
        path: "Vallee/Assets/Models/rocher.obj",
        content: "o Rocher\nv 0 0 0\nv 3 0 0\nv 0 4 0\nf 1 2 3\n",
      },
      { path: "Vallee/Assets/Models/rocher.obj.meta", content: meta(GUID.rockObj) },
      {
        path: "Vallee/Assets/Terrain/ValleeTerrain.asset",
        content: `%YAML 1.1\n--- !u!156 &15600000\nTerrainData:\n  m_Name: ValleeTerrain\n  m_Heightmap:\n    m_HeightmapResolution: 3\n    m_HeightData: ${heightHex}\n  m_Size: {x: 100, y: 20, z: 80}\n`,
      },
      { path: "Vallee/Assets/Terrain/ValleeTerrain.asset.meta", content: meta(GUID.terrain) },
      {
        path: "Vallee/Assets/Materials/Bois.mat",
        content: `%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: Bois\n  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}\n  m_SavedProperties:\n    m_TexEnvs:\n    - _MainTex:\n        m_Texture: {fileID: 2800000, guid: ${GUID.texture}, type: 3}\n        m_Scale: {x: 2, y: 2}\n        m_Offset: {x: 0, y: 0}\n    m_Colors:\n    - _Color: {r: 0.5, g: 0.25, b: 0.1, a: 1}\n`,
      },
      { path: "Vallee/Assets/Materials/Bois.mat.meta", content: meta(GUID.material) },
      { path: "Vallee/Assets/Textures/bois.png", content: "PNG-FACTICE" },
      { path: "Vallee/Assets/Textures/bois.png.meta", content: meta(GUID.texture) },
      {
        path: "Vallee/ProjectSettings/ProjectSettings.asset",
        content: "PlayerSettings:\n  productName: Portfolio XR - Vallée alpine\n",
      },
    ]));
    const byName = (name: string) =>
      imported.scene.objects.find((o) => o.name === name);
    const chalet = byName("Chalet de la vallée");
    const toit = byName("Toit");
    const panneau = byName("Panneau ajouté");
    check("vallée : prefab chalet déplié (nom/pos/échelle des modifications)",
      Boolean(chalet) && chalet?.pos[0] === 10 && chalet.pos[2] === 5
      && chalet.scale[0] === 2,
      JSON.stringify(chalet && { pos: chalet.pos, scale: chalet.scale }));
    check("vallée : enfant du prefab présent, mesh FBX résolu par GUID",
      Boolean(toit) && toit?.parentId === chalet?.id
      && Boolean(toit?.meshAsset?.assetId)
      && toit?.meshAsset?.boundsMin[0] === -8 // miroir X FBX (ADR-0050)
      && !toit?.meshAsset?.unresolved,
      JSON.stringify(toit?.meshAsset));
    check("vallée : enfant ajouté sous transform stripped reparenté sur Toit",
      panneau?.parentId === toit?.id);
    check("vallée : aucun GameObject fantôme stripped",
      !imported.scene.objects.some((o) => /^GameObject( \(\d+\))?$/.test(o.name))
      && imported.scene.objects.every((o) => o.scale.some((v) => v !== 0)));
    const vrcWorld = byName("VRCWorld");
    check("vallée : VRCWorld présent (spawn + descriptor) malgré source absente",
      vrcWorld?.kind === "spawn"
      && vrcWorld?.sdkPrefabId === "vrcWorld"
      && vrcWorld?.vrc.sceneDescriptor.enabled === true
      && vrcWorld?.pos[1] === 1);
    const sol = byName("Sol vallée");
    check("vallée : terrain résolu (bounds 100×80, hauteur)",
      Boolean(sol?.meshAsset?.assetId)
      && sol?.meshAsset?.boundsMax[0] === 100
      && sol?.meshAsset?.boundsMax[2] === 80);
    const rocher = byName("Rocher");
    check("vallée : OBJ résolu + matériau texturé importé",
      Boolean(rocher?.meshAsset?.assetId)
      && rocher?.material.textureId === `imported:tex:${GUID.texture}`);
    const mystere = byName("Mystère");
    check("vallée : prefab inconnu en placeholder motivé, pas vide",
      Boolean(mystere?.meshAsset?.unresolved)
      && imported.warnings.some((w) => /non dépliée/.test(w)));
    check("vallée : assets à persister (mesh/texture/sources)",
      imported.assets.some((a) => a.kind === "mesh")
      && imported.assets.some((a) => a.kind === "texture")
      && imported.assets.some((a) => a.kind === "source" && a.sourcePath.endsWith("chalet.fbx"))
      && imported.assets.some((a) => a.kind === "source" && a.sourcePath.endsWith("bois.png")),
      imported.assets.map((a) => a.id).join(", "));
    check("vallée : résumé chiffré (prefabs dépliés, meshes, terrain)",
      /1 instance\(s\) de prefab dépliée\(s\)/.test(imported.summary)
      && /terrain\(s\)/.test(imported.summary),
      imported.summary);

    // Export fidèle : sources réincluses + références GUID.
    const sourceFiles = imported.assets
      .filter((a) => a.kind === "source" && a.bytes)
      .map((a) => ({
        path: a.sourcePath, bytes: new Uint8Array(a.bytes as ArrayBuffer),
        metaText: a.metaText, guid: a.sourceGuid,
      }));
    const files = buildUnityExport(imported.scene, {
      blueprintId: imported.blueprintId,
      prefabs: imported.prefabs,
      importedSourceFiles: sourceFiles,
    });
    const sceneFile = files.find((f) => f.path.endsWith(".unity"));
    check("vallée export : modèle/texture/terrain d'origine réinclus + .meta",
      files.some((f) => f.path === "Assets/Models/chalet.fbx" && f.binary)
      && files.some((f) => f.path === "Assets/Models/chalet.fbx.meta")
      && files.some((f) => f.path === "Assets/Textures/bois.png")
      && files.some((f) => f.path === "Assets/Terrain/ValleeTerrain.asset"));
    check("vallée export : m_Mesh et matériau référencent les GUID d'origine, .mat source réinclus",
      Boolean(sceneFile?.content.includes(`guid: ${GUID.chaletFbx}`))
      && Boolean(sceneFile?.content.includes(`guid: ${GUID.material}`))
      && files.some((f) => f.path.endsWith(".mat")
        && (f.content.includes(`guid: ${GUID.texture}`)
          || (f.binary
            && new TextDecoder().decode(f.binary).includes(`guid: ${GUID.texture}`)))));
    // Réouverture du zip exporté (autre navigateur) : meshes relus
    // depuis les sources réincluses.
    const reopened = await importProjectZip(
      new Uint8Array(await zipFiles(files).arrayBuffer()),
    );
    const toit2 = reopened.scene.objects.find((o) => o.name === "Toit");
    check("vallée réouverture : round-trip exact + mesh relu depuis la source",
      reopened.exactRoundTrip && Boolean(toit2?.meshAsset?.assetId)
      && !toit2?.meshAsset?.unresolved,
      JSON.stringify(toit2?.meshAsset));
  }


  // ---- Placement + textures façon Unity (ADR-0039) ----
  {
    const G = {
      model: "11".repeat(16),
      matBase: "22".repeat(16),
      texTga: "33".repeat(16),
      texNormal: "44".repeat(16),
      matSecond: "55".repeat(16),
      innerPrefab: "66".repeat(16),
      outerPrefab: "77".repeat(16),
      terrainData: "88".repeat(16),
      layer: "99".repeat(16),
      layerTex: "aa".repeat(16),
      modelTex: "bb".repeat(16),
    };
    const meta2 = (guid: string, extra = "") =>
      `fileFormatVersion: 2\nguid: ${guid}\n${extra}`;
    const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",1
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Rocher", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 100,0,0, 0,200,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Material: 3001, "Material::Pierre", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.6,0.6,0.6
    }
  }
  Texture: 4001, "Texture::pierre", "" {
    RelativeFilename: "Textures/pierre.png"
  }
  Model: 2001, "Model::Rocher", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
      P: "PreRotation", "Vector3D", "Vector", "",-90,0,0
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",3001,2001
  C: "OP",4001,3001, "DiffuseColor"
  C: "OO",2001,0
}
`;
    const innerPrefab = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Inner
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &1001
Transform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:
  - {fileID: 2001}
  m_Father: {fileID: 0}
--- !u!1 &2000
GameObject:
  m_Name: Cible
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
`;
    const outerPrefab = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Outer
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &1001
Transform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!1001 &9001
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 1001}
    m_Modifications: []
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${G.innerPrefab}, type: 3}
`;
    const quat = quatFromEulerDegUnity([30, 50, 70]);
    const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1001 &9001
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_Name
      value: Rocher placé
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalPosition.x
      value: 10
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalPosition.y
      value: 1
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalPosition.z
      value: -4
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalRotation.x
      value: ${quat[0]}
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalRotation.y
      value: ${quat[1]}
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalRotation.z
      value: ${quat[2]}
      objectReference: {fileID: 0}
    - target: {fileID: 2001, guid: ${G.model}, type: 3}
      propertyPath: m_LocalRotation.w
      value: ${quat[3]}
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${G.model}, type: 3}
--- !u!1001 &9002
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 2001, guid: ${G.innerPrefab}, type: 3}
      propertyPath: m_LocalPosition.x
      value: 7
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${G.outerPrefab}, type: 3}
--- !u!1 &5000
GameObject:
  m_Name: Mur
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &5001
Transform:
  m_GameObject: {fileID: 5000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &5002
MeshFilter:
  m_GameObject: {fileID: 5000}
  m_Mesh: {fileID: 4300000, guid: ${G.model}, type: 3}
--- !u!23 &5003
MeshRenderer:
  m_GameObject: {fileID: 5000}
  m_Materials:
  - {fileID: 2100000, guid: ${G.matBase}, type: 2}
  - {fileID: 2100000, guid: ${G.matSecond}, type: 2}
--- !u!1 &6000
GameObject:
  m_Name: TerrainTest
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &6001
Transform:
  m_GameObject: {fileID: 6000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!218 &6002
Terrain:
  m_GameObject: {fileID: 6000}
  m_TerrainData: {fileID: 15600000, guid: ${G.terrainData}, type: 2}
`;
    const tga = new Uint8Array([
      0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 24, 0x20,
      1, 0, 0, 255, 0, 255, 0,
    ]);
    const heights = new Uint16Array(9);
    const heightHex = [...new Uint8Array(heights.buffer)]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    const imported = await importProjectZip(await makeZip([
      { path: "Proj/Assets/Scenes/Test.unity", content: sceneYaml },
      { path: "Proj/Assets/Models/rocher.fbx", content: fbx },
      {
        path: "Proj/Assets/Models/rocher.fbx.meta",
        content: meta2(G.model, "ModelImporter:\n  globalScale: 0.02\n  useFileScale: 0\n"),
      },
      { path: "Proj/Assets/Models/Textures/pierre.png", content: "PNG-FACTICE" },
      { path: "Proj/Assets/Models/Textures/pierre.png.meta", content: meta2(G.modelTex) },
      { path: "Proj/Assets/Prefabs/Inner.prefab", content: innerPrefab },
      { path: "Proj/Assets/Prefabs/Inner.prefab.meta", content: meta2(G.innerPrefab) },
      { path: "Proj/Assets/Prefabs/Outer.prefab", content: outerPrefab },
      { path: "Proj/Assets/Prefabs/Outer.prefab.meta", content: meta2(G.outerPrefab) },
      {
        path: "Proj/Assets/Materials/Mur.mat",
        content: `%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: Mur\n  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}\n  m_SavedProperties:\n    m_TexEnvs:\n    - _BaseMap:\n        m_Texture: {fileID: 2800000, guid: ${G.texTga}, type: 3}\n        m_Scale: {x: 3, y: 4}\n        m_Offset: {x: 0.25, y: 0.5}\n    - _BumpMap:\n        m_Texture: {fileID: 2800000, guid: ${G.texNormal}, type: 3}\n        m_Scale: {x: 1, y: 1}\n        m_Offset: {x: 0, y: 0}\n    m_Colors:\n    - _BaseColor: {r: 1, g: 1, b: 1, a: 1}\n`,
      },
      { path: "Proj/Assets/Materials/Mur.mat.meta", content: meta2(G.matBase) },
      {
        path: "Proj/Assets/Materials/Second.mat",
        content: `%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: Second\n  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}\n  m_SavedProperties:\n    m_TexEnvs: []\n    m_Colors:\n    - _Color: {r: 0, g: 0, b: 1, a: 1}\n`,
      },
      { path: "Proj/Assets/Materials/Second.mat.meta", content: meta2(G.matSecond) },
      { path: "Proj/Assets/Textures/mur.tga", content: tga },
      {
        path: "Proj/Assets/Textures/mur.tga.meta",
        content: meta2(G.texTga, "TextureImporter:\n  sRGBTexture: 1\n  textureType: 0\n"),
      },
      { path: "Proj/Assets/Textures/mur_n.png", content: "PNG-FACTICE" },
      {
        path: "Proj/Assets/Textures/mur_n.png.meta",
        content: meta2(G.texNormal, "TextureImporter:\n  sRGBTexture: 0\n  textureType: 1\n"),
      },
      {
        path: "Proj/Assets/Terrain/Data.asset",
        content: `%YAML 1.1\n--- !u!156 &15600000\nTerrainData:\n  m_Name: Data\n  m_Heightmap:\n    m_HeightmapResolution: 3\n    m_HeightData: ${heightHex}\n  m_Size: {x: 100, y: 20, z: 80}\n  m_TerrainLayers:\n  - {fileID: 11400000, guid: ${G.layer}, type: 2}\n`,
      },
      { path: "Proj/Assets/Terrain/Data.asset.meta", content: meta2(G.terrainData) },
      {
        path: "Proj/Assets/Terrain/Herbe.asset",
        content: `%YAML 1.1\n--- !u!114 &11400000\nTerrainLayer:\n  m_Name: Herbe\n  m_DiffuseTexture: {fileID: 2800000, guid: ${G.layerTex}, type: 3}\n  m_TileSize: {x: 25, y: 20}\n  m_TileOffset: {x: 0, y: 0}\n`,
      },
      { path: "Proj/Assets/Terrain/Herbe.asset.meta", content: meta2(G.layer) },
      { path: "Proj/Assets/Textures/herbe.png", content: "PNG-FACTICE" },
      { path: "Proj/Assets/Textures/herbe.png.meta", content: meta2(G.layerTex) },
    ]));
    const byName = (name: string) =>
      imported.scene.objects.find((o) => o.name === name);
    const root = byName("Rocher placé");
    // ADR-0044 : FBX à un seul nœud de tête = ce nœud EST la racine
    // d'instance Unity (mesh + matériau embarqué sur la racine, mods
    // d'instance en remplacement, pas de double pré-rotation).
    const node = root;
    check("instance modèle : racine unique fusionnée au transform d'instance (pos + Euler Unity combiné)",
      Boolean(root) && root?.pos.join(",") === "10,1,-4"
      && Math.abs((root?.rot[0] ?? 0) - 30) < 1e-3
      && Math.abs((root?.rot[1] ?? 0) - 50) < 1e-3
      && Math.abs((root?.rot[2] ?? 0) - 70) < 1e-3,
      JSON.stringify(root && { pos: root.pos, rot: root.rot }));
    check("instance modèle : racine = nœud FBX porteur du mesh (pas d'enfant doublon)",
      Boolean(node?.meshAsset?.assetId)
      && !imported.scene.objects.some(
        (o) => o.name === "Rocher" && o.parentId === root?.id,
      ),
      JSON.stringify(node && { pos: node.pos, rot: node.rot, mesh: node.meshAsset?.name }));
    check("instance modèle : matériau embarqué + texture du zip (aucun .mat YAML)",
      node?.material.textureId === `imported:tex:${G.modelTex}`
      && node?.material.textureName === "pierre.png",
      JSON.stringify(node?.material));
    check("ModelImporter .meta : useFileScale 0 + globalScale 0.02 -> bounds X -2..0 m (miroir X)",
      Math.abs((node?.meshAsset?.boundsMin[0] ?? 0) + 2) < 1e-6
      && Math.abs((node?.meshAsset?.boundsMax[0] ?? 0)) < 1e-6,
      JSON.stringify(node?.meshAsset));
    const cible = byName("Cible");
    check("prefab imbriqué : modification ciblée par GUID appliquée (x=7)",
      cible?.pos[0] === 7, JSON.stringify(cible?.pos));
    const mur = byName("Mur");
    check("renderer multi-matériaux : 2 slots dans l'ordre Unity",
      mur?.materials?.length === 2
      && mur.materials[1]?.color === "#0000ff",
      JSON.stringify(mur?.materials));
    check(".mat _BaseMap TGA + _BumpMap + tiling/offset résolus",
      mur?.material.textureId === `imported:tex:${G.texTga}`
      && mur?.material.normalTextureId === `imported:tex:${G.texNormal}`
      && mur?.material.tilingX === 3 && mur?.material.tilingY === 4
      && mur?.material.offsetX === 0.25 && mur?.material.offsetY === 0.5,
      JSON.stringify(mur?.material));
    check("TGA décodée pour l'aperçu (asset texture BMP) + source conservée",
      imported.assets.some((a) => a.id === `tex:${G.texTga}` && a.mime === "image/bmp")
      && imported.assets.some((a) => a.id === `src:${G.texTga}`));
    const terrain = byName("TerrainTest");
    check("terrain : couche diffuse + tiling taille/tileSize (4×4)",
      terrain?.material.textureId === `imported:tex:${G.layerTex}`
      && terrain?.material.terrainLayers?.length === 1
      && terrain?.material.tilingX === 4 && terrain?.material.tilingY === 4,
      JSON.stringify(terrain?.material));
    const sourceFiles = imported.assets
      .filter((a) => a.kind === "source" && a.bytes)
      .map((a) => ({
        path: a.sourcePath, bytes: new Uint8Array(a.bytes as ArrayBuffer),
        metaText: a.metaText, guid: a.sourceGuid,
      }));
    const files = buildUnityExport(imported.scene, {
      blueprintId: imported.blueprintId,
      prefabs: imported.prefabs,
      importedSourceFiles: sourceFiles,
    });
    const sceneFile = files.find((f) => f.path.endsWith(".unity"));
    check("export : .mat source réutilisé (GUID), textures/modèle réinclus",
      Boolean(sceneFile?.content.includes(`guid: ${G.matBase}`))
      && files.some((f) => f.path.endsWith("pierre.png"))
      && files.some((f) => f.path.endsWith("mur.tga"))
      && files.some((f) => f.path.endsWith("rocher.fbx")));
  }

// ADR-0040 : restes d'import (rapport vallée alpine) — modifications
// d'instance appliquées/catégorisées, MonoBehaviour lisibles, textures
// .asset/.rendertexture/.fbm/absentes, mesh absent regroupé.
{
  const G = {
    prefab: "11111111111111111111111111111111",
    script: "22222222222222222222222222222222",
    matAsset: "33333333333333333333333333333333",
    texAsset: "44444444444444444444444444444444",
    matRt: "55555555555555555555555555555555",
    renderTex: "66666666666666666666666666666666",
    texAbsent: "77777777777777777777777777777777",
    matAbsent: "88888888888888888888888888888888",
    meshAbsent: "99999999999999999999999999999999",
    obj: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab",
    unknownScript: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbc",
  };
  const mod = (target: number, propertyPath: string, value: string) =>
    `    - target: {fileID: ${target}, guid: ${G.prefab}, type: 3}\n`
    + `      propertyPath: ${propertyPath}\n      value: ${value}\n`
    + `      objectReference: {fileID: 0}\n`;
  const prefabYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Component:
  - component: {fileID: 1001}
  - component: {fileID: 1002}
  m_Name: Ecran
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &1001
Transform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:
  - {fileID: 2001}
  - {fileID: 3001}
  - {fileID: 4001}
  m_Father: {fileID: 0}
--- !u!114 &1002
MonoBehaviour:
  m_GameObject: {fileID: 1000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${G.script}, type: 3}
  m_Name:
  m_EditorClassIdentifier: Assembly-CSharp::Compteur
  vitesse: 2
--- !u!1 &2000
GameObject:
  m_Component:
  - component: {fileID: 2001}
  - component: {fileID: 2002}
  m_Name: Lampe
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 2, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
--- !u!108 &2002
Light:
  m_GameObject: {fileID: 2000}
  m_Enabled: 1
  m_Type: 2
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_Intensity: 1
  m_Range: 8
--- !u!1 &3000
GameObject:
  m_Component:
  - component: {fileID: 3001}
  - component: {fileID: 3002}
  m_Name: Bouton
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &3001
RectTransform:
  m_GameObject: {fileID: 3000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 160, y: 40}
--- !u!114 &3002
MonoBehaviour:
  m_GameObject: {fileID: 3000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${G.unknownScript}, type: 3}
  m_Name:
  m_EditorClassIdentifier:
  m_Navigation:
    m_Mode: 3
  m_Interactable: 1
  m_OnClick:
    m_PersistentCalls:
      m_Calls: []
--- !u!1 &4000
GameObject:
  m_Component:
  - component: {fileID: 4001}
  - component: {fileID: 4002}
  - component: {fileID: 4003}
  - component: {fileID: 4004}
  - component: {fileID: 4005}
  m_Name: Corps
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &4001
Transform:
  m_GameObject: {fileID: 4000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 1, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
--- !u!33 &4002
MeshFilter:
  m_GameObject: {fileID: 4000}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &4003
MeshRenderer:
  m_GameObject: {fileID: 4000}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.matAsset}, type: 2}
--- !u!65 &4004
BoxCollider:
  m_GameObject: {fileID: 4000}
  m_IsTrigger: 0
  m_Size: {x: 1, y: 1, z: 1}
--- !u!54 &4005
Rigidbody:
  m_GameObject: {fileID: 4000}
  m_Mass: 1
  m_UseGravity: 1
  m_IsKinematic: 0
`;
  const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1001 &9001
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
${mod(1000, "m_Name", "Ecran principal")}${mod(1001, "m_LocalPosition.x", "10")}${mod(1001, "m_LocalEulerAnglesHint.y", "45")}${mod(1002, "vitesse", "7")}${mod(4003, "m_Enabled", "0")}${mod(2002, "m_Intensity", "3")}${mod(2002, "m_Color.r", "1")}${mod(2002, "m_Color.g", "0")}${mod(2002, "m_Color.b", "0")}${mod(4004, "m_IsTrigger", "1")}${mod(4005, "m_Mass", "5")}${mod(4005, "m_UseGravity", "0")}${mod(3002, "m_Interactable", "0")}${mod(3001, "m_AnchoredPosition.x", "12")}${mod(3001, "m_SizeDelta.x", "200")}${mod(3002, "m_Navigation.m_Mode", "0")}${mod(4003, "m_CastShadows", "0")}${mod(4000, "champInconnu", "42")}${mod(9999, "m_LocalPosition.x", "1")}    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${G.prefab}, type: 3}
--- !u!1 &5000
GameObject:
  m_Component:
  - component: {fileID: 5001}
  - component: {fileID: 5002}
  - component: {fileID: 5003}
  - component: {fileID: 5004}
  m_Name: VideoProTV
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &5001
Transform:
  m_GameObject: {fileID: 5000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 3, z: -4}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!114 &5002
MonoBehaviour:
  m_GameObject: {fileID: 5000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${G.unknownScript}, type: 3}
  m_Name:
  m_EditorClassIdentifier:
  serializationData:
    SerializedBytes: []
  programSource: {fileID: 0}
--- !u!114 &5003
MonoBehaviour:
  m_GameObject: {fileID: 5000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${G.unknownScript}, type: 3}
  m_Name:
  m_EditorClassIdentifier:
  m_Navigation:
    m_Mode: 3
  m_Interactable: 1
  m_OnClick:
    m_PersistentCalls:
      m_Calls: []
--- !u!23 &5004
MeshRenderer:
  m_GameObject: {fileID: 5000}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.matRt}, type: 2}
--- !u!1 &6000
GameObject:
  m_Component:
  - component: {fileID: 6001}
  - component: {fileID: 6002}
  - component: {fileID: 6003}
  m_Name: SansMesh
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &6001
Transform:
  m_GameObject: {fileID: 6000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 5, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &6002
MeshFilter:
  m_GameObject: {fileID: 6000}
  m_Mesh: {fileID: 4300000, guid: ${G.meshAbsent}, type: 3}
--- !u!23 &6003
MeshRenderer:
  m_GameObject: {fileID: 6000}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.matAbsent}, type: 2}
--- !u!1 &7000
GameObject:
  m_Component:
  - component: {fileID: 7001}
  - component: {fileID: 7002}
  - component: {fileID: 7003}
  m_Name: RocherFbm
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &7001
Transform:
  m_GameObject: {fileID: 7000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: -5, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &7002
MeshFilter:
  m_GameObject: {fileID: 7000}
  m_Mesh: {fileID: 4300000, guid: ${G.obj}, type: 3}
--- !u!23 &7003
MeshRenderer:
  m_GameObject: {fileID: 7000}
  m_Enabled: 1
  m_Materials: []
`;
  const mat = (name: string, texGuid: string) => `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: ${name}
  m_SavedProperties:
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: 2800000, guid: ${texGuid}, type: 3}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
`;
  const bytes = await makeZip([
    { path: "Assets/Scenes/Main.unity", content: sceneYaml },
    { path: "Assets/Prefabs/Ecran.prefab", content: prefabYaml },
    { path: "Assets/Prefabs/Ecran.prefab.meta", content: `fileFormatVersion: 2\nguid: ${G.prefab}\n` },
    {
      path: "Assets/Scripts/Compteur.cs",
      content: "using UdonSharp;\npublic class Compteur : UdonSharpBehaviour { public int vitesse = 2; }\n",
    },
    { path: "Assets/Scripts/Compteur.cs.meta", content: `fileFormatVersion: 2\nguid: ${G.script}\n` },
    { path: "Assets/Materials/Damier.mat", content: mat("Damier", G.texAsset) },
    { path: "Assets/Materials/Damier.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.matAsset}\n` },
    {
      path: "Assets/Textures/damier.asset",
      content: `%YAML 1.1\n--- !u!28 &2800000\nTexture2D:\n  m_Name: damier\n  m_Width: 2\n  m_Height: 2\n  m_TextureFormat: 4\n  image data: 16\n  _typelessdata: 00ff00ff0000ffffff0000ffffffffff\n`,
    },
    { path: "Assets/Textures/damier.asset.meta", content: `fileFormatVersion: 2\nguid: ${G.texAsset}\n` },
    { path: "Assets/Materials/Video.mat", content: mat("Video", G.renderTex) },
    { path: "Assets/Materials/Video.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.matRt}\n` },
    {
      path: "Assets/Textures/EcranVideo.rendertexture",
      content: `%YAML 1.1\n--- !u!84 &8400000\nRenderTexture:\n  m_Name: EcranVideo\n  m_Width: 1280\n  m_Height: 720\n`,
    },
    { path: "Assets/Textures/EcranVideo.rendertexture.meta", content: `fileFormatVersion: 2\nguid: ${G.renderTex}\n` },
    { path: "Assets/Materials/SansTex.mat", content: mat("SansTex", G.texAbsent) },
    { path: "Assets/Materials/SansTex.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.matAbsent}\n` },
    {
      path: "Assets/Models/rocher.obj",
      content: "mtllib rocher.mtl\no Rocher\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\nusemtl Pierre\nf 1/1 2/2 3/3\n",
    },
    { path: "Assets/Models/rocher.obj.meta", content: `fileFormatVersion: 2\nguid: ${G.obj}\n` },
    {
      path: "Assets/Models/rocher.mtl",
      content: "newmtl Pierre\nKd 1 1 1\nmap_Kd C:\\Users\\nicolas\\Projet\\Assets\\Models\\vallee.fbm\\pierre.png\n",
    },
    { path: "Assets/Models/vallee.fbm/pierre.png", content: "PNG pierre" },
    { path: "ProjectSettings/ProjectVersion.txt", content: "m_EditorVersion: 2022.3.22f1\n" },
  ]);
  const imported = await importProjectZip(bytes);
  const byName = (name: string) => imported.scene.objects.find((o) => o.name === name);
  const ecran = byName("Ecran principal");
  check("mods prefab : nom, position, EulerHint et champ script appliqués",
    Boolean(ecran) && ecran?.pos[0] === 10
    && Math.abs((ecran?.rot[1] ?? 0) - 45) < 1e-6
    && ecran?.scriptFields?.vitesse === "7",
    JSON.stringify(ecran && [ecran.pos, ecran.rot, ecran.scriptFields]));
  const corps = byName("Corps");
  check("mods prefab : renderer désactivé, trigger, rigidbody appliqués",
    corps?.rendererEnabled === false && corps?.isTrigger === true
    && corps?.rigidbody.mass === 5 && corps?.rigidbody.gravity === false,
    JSON.stringify(corps && [corps.rendererEnabled, corps.isTrigger, corps.rigidbody]));
  const lampe = byName("Lampe");
  check("mods prefab : lumière intensité + couleur appliquées",
    lampe?.light.intensity === 3 && lampe?.light.color === "#ff0000",
    JSON.stringify(lampe?.light));
  const bouton = byName("Bouton");
  check("mods prefab : AnchoredPosition + m_Interactable appliqués",
    bouton?.pos[0] === 12
    && bouton?.vrc.uiButton.enabled === true
    && bouton?.vrc.uiButton.interactable === false,
    JSON.stringify(bouton && [bouton.pos, bouton.vrc.uiButton]));
  const modsWarning = imported.warnings.find((w) => w.includes("Modifications d'instance"));
  const appliedCount = Number(/(\d+) appliquée/.exec(modsWarning ?? "")?.[1] ?? 0);
  // ADR-0042 : m_SizeDelta est désormais appliqué au RectTransform
  // (plus dans le reste catégorisé), AnchoredPosition recalculée.
  check("mods prefab : bilan chiffré, reste catégorisé avec exemples",
    appliedCount >= 15
    && bouton?.rect?.sizeDelta[0] === 200
    && !modsWarning?.includes("m_SizeDelta")
    && Boolean(modsWarning?.includes("cible introuvable"))
    && Boolean(modsWarning?.includes("sans effet dans l'aperçu")),
    modsWarning ?? imported.warnings.join(" | "));
  const compWarning = imported.warnings.find((w) => w.startsWith("[Composants]"));
  check("MonoBehaviour : noms lisibles regroupés, aucun token brut",
    !imported.warnings.some((w) => /\[Composants\].*(serializationData|m_Navigation|×0|« 0 »|« 2 »)/.test(w)),
    compWarning ?? "(aucun composant non modélisé)");
  check("texture .asset : décodée et enregistrée comme asset texture",
    imported.assets.some((a) => a.id === `tex:${G.texAsset}` && a.mime === "image/bmp"));
  check("RenderTexture : placeholder + avertissement explicite regroupé",
    imported.assets.some((a) => a.id === `tex:${G.renderTex}`)
    && imported.warnings.some((w) => w.startsWith("[Textures]") && w.includes("RenderTexture")),
    imported.warnings.filter((w) => w.startsWith("[Textures]")).join(" | "));
  check("texture absente : regroupée avec contexte matériau",
    imported.warnings.some((w) => w.startsWith("[Textures]")
      && w.includes("absente") && w.includes("SansTex")),
    imported.warnings.filter((w) => w.startsWith("[Textures]")).join(" | "));
  check("mesh absent : regroupé, placeholder nommé, suggestion package",
    imported.warnings.some((w) => w.startsWith("[Meshes]")
      && w.includes("SansMesh") && w.includes("Packages/")),
    imported.warnings.filter((w) => w.startsWith("[Meshes]")).join(" | "));
  const rocher = byName("RocherFbm");
  check("texture modèle .fbm : chemin absolu Windows retrouvé dans le zip",
    rocher?.material.textureName === "pierre.png",
    JSON.stringify(rocher?.material));
  check("rapport : aucun avertissement en double",
    new Set(imported.warnings).size === imported.warnings.length);
}


// 12. Invisibles blancs + texture bois blanche (ADR-0051) : mesh
// sans renderer, MeshFilter None, slot matériau vide, alpha
// Image/CanvasGroup/_Color ancien format, _BaseColor URP, texture
// albédo absente (placeholder nommé) et slot ShaderGraph.
{
  const G = {
    boisMat: "c1".repeat(16), boisTex: "c2".repeat(16),
    absentMat: "c3".repeat(16), absentTex: "c4".repeat(16),
    alphaMat: "c5".repeat(16), baseMat: "c6".repeat(16),
    sgMat: "c7".repeat(16), sgTex: "c8".repeat(16),
    spriteTex: "c9".repeat(16),
  };
  const go = (id: number, name: string, comps: number[]) => `--- !u!1 &${id}
GameObject:
  m_Component:
${comps.map((c) => `  - component: {fileID: ${c}}`).join("\n")}
  m_Layer: 0
  m_Name: ${name}
  m_TagString: Untagged
  m_IsActive: 1
`;
  const tr = (id: number, goId: number, father = 0, children: number[] = []) => `--- !u!4 &${id}
Transform:
  m_GameObject: {fileID: ${goId}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: [${children.map((c) => `{fileID: ${c}}`).join(", ")}]
  m_Father: {fileID: ${father}}
`;
  const cubeFilter = (id: number, goId: number) => `--- !u!33 &${id}
MeshFilter:
  m_GameObject: {fileID: ${goId}}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
`;
  const renderer = (id: number, goId: number, mats: string) => `--- !u!23 &${id}
MeshRenderer:
  m_GameObject: {fileID: ${goId}}
  m_Enabled: 1
  m_Materials:
${mats}`;
  const matRef = (guid: string) => `  - {fileID: 2100000, guid: ${guid}, type: 2}\n`;
  const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${go(100, "ZoneInvisible", [101, 102, 103])}${tr(101, 100)}${cubeFilter(102, 100)}--- !u!64 &103
MeshCollider:
  m_GameObject: {fileID: 100}
  m_IsTrigger: 1
${go(200, "MeshNone", [201, 202, 203])}${tr(201, 200)}--- !u!33 &202
MeshFilter:
  m_GameObject: {fileID: 200}
  m_Mesh: {fileID: 0}
${renderer(203, 200, matRef(G.boisMat))}${go(300, "SlotVideBois", [301, 302, 303])}${tr(301, 300)}${cubeFilter(302, 300)}${renderer(303, 300, `  - {fileID: 0}\n${matRef(G.boisMat)}`)}${go(400, "BoisAbsent", [401, 402, 403])}${tr(401, 400)}${cubeFilter(402, 400)}${renderer(403, 400, matRef(G.absentMat))}${go(500, "InvisibleAlpha", [501, 502, 503])}${tr(501, 500)}${cubeFilter(502, 500)}${renderer(503, 500, matRef(G.alphaMat))}${go(600, "BaseColorAlpha", [601, 602, 603])}${tr(601, 600)}${cubeFilter(602, 600)}${renderer(603, 600, matRef(G.baseMat))}${go(700, "BoisShaderGraph", [701, 702, 703])}${tr(701, 700)}${cubeFilter(702, 700)}${renderer(703, 700, matRef(G.sgMat))}${go(800, "PanneauGroupe", [801, 802])}${tr(801, 800, 0, [901])}--- !u!225 &802
CanvasGroup:
  m_GameObject: {fileID: 800}
  m_Enabled: 1
  m_Alpha: 0
${go(900, "ImageEnfant", [901, 902])}${tr(901, 900, 801)}--- !u!114 &902
MonoBehaviour:
  m_GameObject: {fileID: 900}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${"d1".repeat(16)}, type: 3}
  m_Name:
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_Sprite: {fileID: 21300000, guid: ${G.spriteTex}, type: 3}
  m_PreserveAspect: 1
`;
  const mat = (name: string, body: string) => `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: ${name}
${body}`;
  const texSlot = (prop: string, guid: string) => `    - ${prop}:
        m_Texture: {fileID: 2800000, guid: ${guid}, type: 3}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
`;
  const bytes = await makeZip([
    { path: "Assets/Scenes/Main.unity", content: sceneYaml },
    {
      path: "Assets/Materials/Bois.mat",
      content: mat("Bois", `  m_SavedProperties:
    m_TexEnvs:
${texSlot("_MainTex", G.boisTex)}    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
`),
    },
    { path: "Assets/Materials/Bois.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.boisMat}\n` },
    { path: "Assets/Textures/bois.png", content: "PNG bois" },
    { path: "Assets/Textures/bois.png.meta", content: `fileFormatVersion: 2\nguid: ${G.boisTex}\n` },
    {
      path: "Assets/Materials/BoisAbsent.mat",
      content: mat("BoisAbsent", `  m_SavedProperties:
    m_TexEnvs:
${texSlot("_MainTex", G.absentTex)}    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
`),
    },
    { path: "Assets/Materials/BoisAbsent.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.absentMat}\n` },
    {
      path: "Assets/Materials/Invisible.mat",
      content: mat("Invisible", `  m_CustomRenderQueue: 3000
  m_ShaderKeywords: _ALPHABLEND_ON
  m_SavedProperties:
    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 0}
`),
    },
    { path: "Assets/Materials/Invisible.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.alphaMat}\n` },
    {
      path: "Assets/Materials/Base.mat",
      content: mat("Base", `  m_SavedProperties:
    m_TexEnvs:
${texSlot("_BaseMap", G.boisTex)}    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
    - _BaseColor: {r: 0.5, g: 0.25, b: 0, a: 0}
`),
    },
    { path: "Assets/Materials/Base.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.baseMat}\n` },
    {
      path: "Assets/Materials/ShaderGraphBois.mat",
      content: mat("ShaderGraphBois", `  m_SavedProperties:
    m_TexEnvs:
${texSlot("_Texture2D_9f3a", G.sgTex)}    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
`),
    },
    { path: "Assets/Materials/ShaderGraphBois.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.sgMat}\n` },
    { path: "Assets/Textures/bois-sg.png", content: "PNG sg" },
    { path: "Assets/Textures/bois-sg.png.meta", content: `fileFormatVersion: 2\nguid: ${G.sgTex}\n` },
    { path: "Assets/Textures/sprite.png", content: "PNG sprite" },
    { path: "Assets/Textures/sprite.png.meta", content: `fileFormatVersion: 2\nguid: ${G.spriteTex}\n` },
  ]);
  const imported = await importProjectZip(bytes);
  const byName = (name: string) =>
    imported.scene.objects.find((o) => o.name === name);
  check("invisible : MeshFilter+collider sans renderer masqué (pas blanc)",
    byName("ZoneInvisible")?.rendererEnabled === false,
    JSON.stringify(byName("ZoneInvisible")));
  check("invisible : MeshFilter None n'invente pas de cube",
    byName("MeshNone")?.kind === "empty" && !byName("MeshNone")?.meshAsset,
    JSON.stringify(byName("MeshNone")?.kind));
  const slotVide = byName("SlotVideBois");
  check("bois : slot matériau vide conservé nommé, slot bois texturé",
    slotVide?.materials?.length === 2
    && Boolean(slotVide.materials[0]?.settings.unresolved?.includes("slot matériau vide"))
    && slotVide.materials[1]?.settings.textureId === `imported:tex:${G.boisTex}`
    && !slotVide.materials[1]?.settings.unresolved,
    JSON.stringify(slotVide?.materials));
  check("bois : texture albédo absente = placeholder nommé, pas blanc",
    Boolean(byName("BoisAbsent")?.material.unresolved?.includes("texture albédo"))
    && imported.warnings.some((w) => w.startsWith("[Textures]") && w.includes("BoisAbsent")),
    JSON.stringify(byName("BoisAbsent")?.material));
  check("invisible : _Color alpha 0 + m_ShaderKeywords ancien format",
    byName("InvisibleAlpha")?.material.opacity === 0
    && byName("InvisibleAlpha")?.material.renderMode !== "opaque"
    && byName("InvisibleAlpha")?.material.renderMode !== "",
    JSON.stringify(byName("InvisibleAlpha")?.material));
  check("invisible/bois : _BaseColor (alpha+teinte sRGB {0.5,0.25,0} -> #804000, ADR-0056) prime avec _BaseMap",
    byName("BaseColorAlpha")?.material.opacity === 0
    && byName("BaseColorAlpha")?.color === "#804000"
    && byName("BaseColorAlpha")?.material.textureId === `imported:tex:${G.boisTex}`,
    JSON.stringify(byName("BaseColorAlpha")));
  check("bois : slot ShaderGraph inconnu unique pris comme albédo",
    byName("BoisShaderGraph")?.material.textureId === `imported:tex:${G.sgTex}`,
    JSON.stringify(byName("BoisShaderGraph")?.material));
  check("invisible : CanvasGroup alpha 0 appliqué aux enfants UI",
    byName("ImageEnfant")?.material.opacity === 0,
    JSON.stringify(byName("ImageEnfant")?.material));
}


// 13. Supports transparents pont/escalier (ADR-0052, capture v50) :
// dans le FBX réel de la vallée, « Collision tablier passerelle »
// (432 tris) et « Collision escalier terrasse » (30 tris) sont les
// seuls nœuds géométrie SANS matériau connecté — rendus blancs
// opaques (panneaux entre garde-corps, marches blanches). Plus :
// blend _SrcBlend/_DstBlend sans _Mode, shader custom transparent
// (Tags/Blend ShaderLab, _Color.a 0 type TunnelOverlay réel),
// _Surface URP transparent (pas cutout), mot-clé invalide ignoré.
{
  const G = {
    fbx: "e1".repeat(16), blendMat: "e2".repeat(16),
    overlayMat: "e3".repeat(16), overlayShader: "e4".repeat(16),
    urpMat: "e5".repeat(16), invalidMat: "e6".repeat(16),
  };
  const geom = (id: number, name: string) => `
  Geometry: ${id}, "Geometry::${name}", "Mesh" {
    Vertices: *9 { a: 0,0,0, 100,0,0, 0,100,0 }
    PolygonVertexIndex: *3 { a: 0,1,-3 }
  }`;
  const model = (id: number, name: string, x: number) => `
  Model: ${id}, "Model::${name}", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",${x},0,0
    }
  }`;
  const fbx = `; FBX 7.4.0 project file
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {${geom(1001, "Passerelle tablier")}${geom(1002, "Collision tablier passerelle")}${geom(1003, "Collision escalier terrasse")}
  Material: 3001, "Material::Bois clair", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.56,0.31,0.13
    }
  }${model(2001, "Passerelle · tablier cintré et garde-corps", 0)}${model(2002, "Collision tablier passerelle", 200)}${model(2003, "Collision escalier terrasse", 400)}
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",1002,2002
  C: "OO",1003,2003
  C: "OO",3001,2001
  C: "OO",2001,0
  C: "OO",2002,0
  C: "OO",2003,0
}
`;
  const go = (id: number, name: string, matGuid: string) => `--- !u!1 &${id}
GameObject:
  m_Component:
  - component: {fileID: ${id + 1}}
  - component: {fileID: ${id + 2}}
  - component: {fileID: ${id + 3}}
  m_Layer: 0
  m_Name: ${name}
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &${id + 2}
MeshFilter:
  m_GameObject: {fileID: ${id}}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &${id + 3}
MeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${matGuid}, type: 2}
`;
  const sceneYaml = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1001 &9001
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
    - target: {fileID: 100000, guid: ${G.fbx}, type: 3}
      propertyPath: m_Name
      value: Vallee
      objectReference: {fileID: 0}
    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${G.fbx}, type: 3}
${go(1000, "BlendTransparent", G.blendMat)}${go(2000, "OverlayCustom", G.overlayMat)}${go(3000, "UrpTransparent", G.urpMat)}${go(4000, "MotCleInvalide", G.invalidMat)}`;
  const mat = (name: string, body: string) => `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: ${name}
${body}`;
  const bytes = await makeZip([
    { path: "Assets/Scenes/Main.unity", content: sceneYaml },
    { path: "Assets/Models/Vallee.fbx", content: fbx },
    { path: "Assets/Models/Vallee.fbx.meta", content: `fileFormatVersion: 2\nguid: ${G.fbx}\n` },
    {
      path: "Assets/Materials/Blend.mat",
      content: mat("Blend", `  m_CustomRenderQueue: -1
  m_SavedProperties:
    m_Floats:
    - _SrcBlend: 5
    - _DstBlend: 10
    - _ZWrite: 0
    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 0.25}
`),
    },
    { path: "Assets/Materials/Blend.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.blendMat}\n` },
    {
      path: "Assets/Materials/Overlay.mat",
      content: mat("Overlay", `  m_Shader: {fileID: 4800000, guid: ${G.overlayShader}, type: 3}
  m_CustomRenderQueue: -1
  m_SavedProperties:
    m_Colors:
    - _Color: {r: 0.77, g: 0.6, b: 1, a: 0}
`),
    },
    { path: "Assets/Materials/Overlay.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.overlayMat}\n` },
    {
      path: "Assets/Shaders/TunnelOverlay.shader",
      content: `Shader "Nicovers06/TunnelOverlay"
{
    Properties { _Color ("Color", Color) = (1, 0.68, 0.40, 0) }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Overlay" }
        Cull Off
        ZWrite Off
        Blend SrcAlpha OneMinusSrcAlpha
        Pass { CGPROGRAM
        ENDCG }
    }
}
`,
    },
    { path: "Assets/Shaders/TunnelOverlay.shader.meta", content: `fileFormatVersion: 2\nguid: ${G.overlayShader}\n` },
    {
      path: "Assets/Materials/Urp.mat",
      content: mat("Urp", `  m_SavedProperties:
    m_Floats:
    - _Surface: 1
    m_Colors:
    - _BaseColor: {r: 1, g: 1, b: 1, a: 0.5}
`),
    },
    { path: "Assets/Materials/Urp.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.urpMat}\n` },
    {
      path: "Assets/Materials/Invalid.mat",
      content: mat("Invalid", `  m_ValidKeywords: []
  m_InvalidKeywords:
  - _ALPHABLEND_ON
  m_SavedProperties:
    m_Colors:
    - _Color: {r: 0.5, g: 0.25, b: 0.1, a: 1}
`),
    },
    { path: "Assets/Materials/Invalid.mat.meta", content: `fileFormatVersion: 2\nguid: ${G.invalidMat}\n` },
  ]);
  const imported = await importProjectZip(bytes);
  const byName = (name: string) =>
    imported.scene.objects.find((o) => o.name === name);
  check("support pont : géométrie FBX sans matériau invisible, mesh conservé",
    byName("Collision tablier passerelle")?.rendererEnabled === false
    && Boolean(byName("Collision tablier passerelle")?.meshAsset?.assetId),
    JSON.stringify(byName("Collision tablier passerelle")?.rendererEnabled));
  check("support escalier : géométrie FBX sans matériau invisible",
    byName("Collision escalier terrasse")?.rendererEnabled === false,
    JSON.stringify(byName("Collision escalier terrasse")?.rendererEnabled));
  check("pont bois : nœud FBX avec matériau toujours visible",
    byName("Passerelle · tablier cintré et garde-corps")?.rendererEnabled !== false
    && byName("Passerelle · tablier cintré et garde-corps")?.material.sourceMaterialName === "Bois clair",
    JSON.stringify(byName("Passerelle · tablier cintré et garde-corps")?.material));
  check("supports invisibles nommés dans le rapport d'import",
    imported.warnings.some((w) => w.includes("Supports invisibles")
      && w.includes("Collision tablier passerelle")
      && w.includes("Collision escalier terrasse")),
    JSON.stringify(imported.warnings));
  check("transparent : blend SrcAlpha/OneMinusSrcAlpha sans _Mode = fade alpha 0.25",
    byName("BlendTransparent")?.material.renderMode === "fade"
    && byName("BlendTransparent")?.material.opacity === 0.25,
    JSON.stringify(byName("BlendTransparent")?.material));
  check("transparent : shader custom Tags/Blend + _Color.a 0 = transparent invisible",
    byName("OverlayCustom")?.material.renderMode === "transparent"
    && byName("OverlayCustom")?.material.opacity === 0
    && byName("OverlayCustom")?.material.doubleSided === true,
    JSON.stringify(byName("OverlayCustom")?.material));
  check("transparent : _Surface URP = transparent, pas cutout",
    byName("UrpTransparent")?.material.renderMode === "transparent"
    && byName("UrpTransparent")?.material.opacity === 0.5,
    JSON.stringify(byName("UrpTransparent")?.material));
  check("opaque : mot-clé invalide _ALPHABLEND_ON ignoré",
    byName("MotCleInvalide")?.material.renderMode !== "fade"
    && byName("MotCleInvalide")?.material.opacity === 1,
    JSON.stringify(byName("MotCleInvalide")?.material));
}

console.log(failed ? "TEST ZIP PROJET : ÉCHEC" : "TEST ZIP PROJET : OK (round-trip exact, générique Unity, prefabs/meshes/terrain/textures ADR-0038, placement + textures ADR-0039, restes d'import ADR-0040, refus propres, aucune limite de poids)");
process.exit(failed ? 1 : 0);
