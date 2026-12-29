// Test placement d'import (ADR-0042) :
//
//   bun client/test-import-placement.ts
//
// Retour Nicolas après l'anti-miroir (ADR-0041) : « Il y a encore
// beaucoup d'objets mal placés ! Les bancs, les pancartes, les images
// les petits arches de portails etc ». Catégories diagnostiquées et
// vérifiées ici en positions MONDE chiffrées (composition des
// transforms locaux façon Unity) :
//  - instance de modèle FBX : override d'enfant appliqué à la racine
//    (tout le banc déplacé), table fileID du .meta ignorée ;
//  - instance parentée sous l'enfant d'un autre prefab (parent
//    stripped) restée à la racine de la scène ;
//  - RectTransform : ancres/pivot/sizeDelta ignorés, anchoredPosition
//    brut écrit dans pos (pancartes/images décalées du Canvas) ;
//  - SpriteRenderer/TextMesh non parsés (point gizmo invisible) ;
//  - objets/composants retirés ou ajoutés dans une instance ignorés ;
//  - même prefab imbriqué plusieurs fois : override appliqué au
//    mauvais exemplaire ;
//  - quaternion partiel reparti de l'identité ;
//  - LODGroup sur renderer stripped ; cylindre Unity hauteur 2.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildUnityExport, layoutRectTransforms, parseUnityYaml, zipFiles,
  type GameObjectData,
} from "./src/model";
import { decodeZipEntryName, importProjectZip } from "./src/projectZip";
import {
  decodeUnityYamlScalar, encodeUnityYamlScalar,
} from "./src/unityYaml";
import {
  alignedLineX, layoutPanelText, panelTextPxPerUnit,
  tmpFontSizeInRectUnits,
} from "./src/textLayout";
import {
  eulerDegFromQuatUnity, localMatrixUnity, multiplyMat4,
  quatFromEulerDegUnity, transformPoint,
} from "./src/unityTransform";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const near = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) < eps;
const worldPos = (objects: GameObjectData[], o: GameObjectData) => {
  const byId = new Map(objects.map((x) => [x.id, x]));
  const chain: GameObjectData[] = [];
  let current: GameObjectData | undefined = o;
  while (current) {
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  let m = localMatrixUnity(chain[0]?.pos ?? [0, 0, 0], chain[0]?.rot ?? [0, 0, 0], chain[0]?.scale ?? [1, 1, 1]);
  for (const node of chain.slice(1)) {
    m = multiplyMat4(m, localMatrixUnity(node.pos, node.rot, node.scale));
  }
  return transformPoint(m, [0, 0, 0]);
};
const meta = (guid: string, extra = "") =>
  `fileFormatVersion: 2\nguid: ${guid}\n${extra}`;
const zipOf = async (files: { path: string; content: string }[]) =>
  new Uint8Array(await zipFiles(files).arrayBuffer());
const mod = (
  fileId: number, guid: string, propertyPath: string, value: string | number,
) => `    - target: {fileID: ${fileId}, guid: ${guid}, type: 3}
      propertyPath: ${propertyPath}
      value: ${value}
      objectReference: {fileID: 0}
`;
const rootMods = (
  goId: number, trId: number, guid: string, name: string,
  pos: [number, number, number],
) => mod(goId, guid, "m_Name", name)
  + mod(trId, guid, "m_LocalPosition.x", pos[0])
  + mod(trId, guid, "m_LocalPosition.y", pos[1])
  + mod(trId, guid, "m_LocalPosition.z", pos[2])
  + mod(trId, guid, "m_LocalRotation.x", 0)
  + mod(trId, guid, "m_LocalRotation.y", 0)
  + mod(trId, guid, "m_LocalRotation.z", 0)
  + mod(trId, guid, "m_LocalRotation.w", 1)
  + mod(trId, guid, "m_LocalScale.x", 1)
  + mod(trId, guid, "m_LocalScale.y", 1)
  + mod(trId, guid, "m_LocalScale.z", 1);
const instance = (
  fileId: number, sourceGuid: string, parentFileId: number,
  modifications: string, extra = "",
) => `--- !u!1001 &${fileId}
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: ${parentFileId}}
    m_Modifications:
${modifications}${extra}    m_RemovedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${sourceGuid}, type: 3}
`;

// ---- Banc FBX : override d'enfant + table fileID du .meta ----
{
  const G = { bench: "11".repeat(16) };
  const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Dossier", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Model: 2001, "Model::Banc", "Null" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
  Model: 2002, "Model::Dossier", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0.5,0
    }
  }
}
Connections:  {
  C: "OO",1001,2002
  C: "OO",2002,2001
  C: "OO",2001,0
}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.bench, 0,
    rootMods(111, 112, G.bench, "Banc placé", [10, 0, 5])
    + mod(113, G.bench, "m_LocalPosition.x", 0)
    + mod(113, G.bench, "m_LocalPosition.y", 1)
    + mod(113, G.bench, "m_LocalPosition.z", -0.3)
    + mod(114, G.bench, "m_Name", "Dossier déplacé")
    + mod(114, G.bench, "m_IsActive", 0))}`;
  const metaTable = `ModelImporter:
  internalIDToNameTable:
  - first: {1: 111}
    second: Banc
  - first: {4: 112}
    second: Banc
  - first: {4: 113}
    second: Dossier
  - first: {1: 114}
    second: Dossier
  - first: {213: 4300000}
    second: Dossier
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/Banc.fbx", content: fbx },
    { path: "Assets/Models/Banc.fbx.meta", content: meta(G.bench, metaTable) },
  ]));
  const root = imported.scene.objects.find((o) => o.name === "Banc placé");
  const dossier = imported.scene.objects.find((o) => o.name === "Dossier déplacé");
  check("banc FBX : racine à sa place malgré l'override d'enfant",
    Boolean(root) && root?.pos.join(",") === "10,0,5" && root?.active === true,
    JSON.stringify(root && { pos: root.pos, active: root.active }));
  check("banc FBX : dossier overridé via la table fileID (monde 10,1,4.7), inactif seul",
    Boolean(dossier) && dossier?.active === false
    && near(worldPos(imported.scene.objects, dossier as GameObjectData)[0], 10)
    && near(worldPos(imported.scene.objects, dossier as GameObjectData)[1], 1)
    && near(worldPos(imported.scene.objects, dossier as GameObjectData)[2], 4.7),
    JSON.stringify(dossier && worldPos(imported.scene.objects, dossier)));

  // Sans table .meta : l'override d'enfant est signalé, jamais
  // appliqué à la racine.
  const noTable = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/Banc.fbx", content: fbx },
    { path: "Assets/Models/Banc.fbx.meta", content: meta(G.bench) },
  ]));
  const root2 = noTable.scene.objects.find((o) => o.name === "Banc placé");
  const dossier2 = noTable.scene.objects.find((o) => o.name === "Dossier");
  check("banc FBX sans table : racine intacte, dossier à sa place FBX, override signalé",
    root2?.pos.join(",") === "10,0,5"
    && Boolean(dossier2)
    && near(worldPos(noTable.scene.objects, dossier2 as GameObjectData)[1], 0.5)
    && noTable.warnings.some((w) => /override d'enfant de modèle/.test(w)),
    JSON.stringify({ root: root2?.pos, warnings: noTable.warnings }));
}

// ---- Pancarte parentée sous l'enfant d'un autre prefab ----
{
  const G = { outer: "22".repeat(16), sign: "33".repeat(16) };
  const outer = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Portail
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
  m_Name: Support
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 2, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
`;
  const sign = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &3000
GameObject:
  m_Name: Pancarte
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &3001
Transform:
  m_GameObject: {fileID: 3000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &3002
MeshFilter:
  m_GameObject: {fileID: 3000}
  m_Mesh: {fileID: 10210, guid: 0000000000000000e000000000000000, type: 0}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.outer, 0, rootMods(1000, 1001, G.outer, "Portail", [0, 0, 0]))}--- !u!1 &7000 stripped
GameObject:
  m_CorrespondingSourceObject: {fileID: 2000, guid: ${G.outer}, type: 3}
  m_PrefabInstance: {fileID: 9001}
  m_PrefabAsset: {fileID: 0}
--- !u!4 &7001 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 2001, guid: ${G.outer}, type: 3}
  m_PrefabInstance: {fileID: 9001}
  m_PrefabAsset: {fileID: 0}
${instance(9002, G.sign, 7001, rootMods(3000, 3001, G.sign, "Pancarte", [0, 1.5, 0]))}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/Portail.prefab", content: outer },
    { path: "Assets/Prefabs/Portail.prefab.meta", content: meta(G.outer) },
    { path: "Assets/Prefabs/Pancarte.prefab", content: sign },
    { path: "Assets/Prefabs/Pancarte.prefab.meta", content: meta(G.sign) },
  ]));
  const support = imported.scene.objects.find((o) => o.name === "Support");
  const pancarte = imported.scene.objects.find((o) => o.name === "Pancarte");
  check("pancarte sous enfant de prefab : parent Support, monde (2,1.5,0)",
    Boolean(pancarte) && pancarte?.parentId === support?.id
    && near(worldPos(imported.scene.objects, pancarte as GameObjectData)[0], 2)
    && near(worldPos(imported.scene.objects, pancarte as GameObjectData)[1], 1.5),
    JSON.stringify(pancarte && {
      parentId: pancarte.parentId, support: support?.id,
      world: worldPos(imported.scene.objects, pancarte),
    }));
}

// ---- Canvas World Space : image ancrée + pancarte UI en prefab ----
{
  const G = { tex: "44".repeat(16), signUi: "55".repeat(16) };
  const signUi = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &3000
GameObject:
  m_Name: PancarteUI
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
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 100, y: 50}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!114 &3002
MonoBehaviour:
  m_GameObject: {fileID: 3000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: fe87c0e1cc204ed48ad3b37840f39efc, type: 3}
  m_EditorClassIdentifier: UnityEngine.UI::UnityEngine.UI.Image
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_Sprite: {fileID: 21300000, guid: ${G.tex}, type: 3}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: CanvasPancartes
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &1001
RectTransform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 1.6, z: 4}
  m_LocalScale: {x: 0.01, y: 0.01, z: 0.01}
  m_Children:
  - {fileID: 2001}
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 800, y: 600}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!223 &1002
Canvas:
  m_GameObject: {fileID: 1000}
  m_Enabled: 1
  m_RenderMode: 2
--- !u!1 &2000
GameObject:
  m_Name: ImageCoin
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &2001
RectTransform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
  m_AnchorMin: {x: 0, y: 1}
  m_AnchorMax: {x: 0, y: 1}
  m_AnchoredPosition: {x: 20, y: -20}
  m_SizeDelta: {x: 200, y: 100}
  m_Pivot: {x: 0, y: 1}
--- !u!114 &2002
MonoBehaviour:
  m_GameObject: {fileID: 2000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: fe87c0e1cc204ed48ad3b37840f39efc, type: 3}
  m_EditorClassIdentifier: UnityEngine.UI::UnityEngine.UI.Image
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_Sprite: {fileID: 21300000, guid: ${G.tex}, type: 3}
${instance(9001, G.signUi, 1001,
    rootMods(3000, 3001, G.signUi, "PancarteUI", [0, 0, 0])
    + mod(3001, G.signUi, "m_AnchoredPosition.x", 100)
    + mod(3001, G.signUi, "m_SizeDelta.x", 300))}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/PancarteUI.prefab", content: signUi },
    { path: "Assets/Prefabs/PancarteUI.prefab.meta", content: meta(G.signUi) },
    { path: "Assets/Textures/pancarte.png", content: "PNG-FACTICE" },
    { path: "Assets/Textures/pancarte.png.meta", content: meta(G.tex) },
  ]));
  const canvas = imported.scene.objects.find((o) => o.name === "CanvasPancartes");
  const image = imported.scene.objects.find((o) => o.name === "ImageCoin");
  const pancarte = imported.scene.objects.find((o) => o.name === "PancarteUI");
  const sizes = layoutRectTransforms(imported.scene.objects, false);
  check("canvas : kind uiCanvas, rect 800×600 conservé",
    canvas?.kind === "uiCanvas" && canvas?.rect?.sizeDelta.join(",") === "800,600",
    JSON.stringify(canvas && { kind: canvas.kind, rect: canvas.rect }));
  check("image ancrée haut-gauche : pivot local (-380,280), monde (-3.8,4.4,4), texture résolue",
    image?.kind === "uiImage"
    && near(image?.pos[0] ?? 0, -380) && near(image?.pos[1] ?? 0, 280)
    && near(worldPos(imported.scene.objects, image as GameObjectData)[0], -3.8)
    && near(worldPos(imported.scene.objects, image as GameObjectData)[1], 4.4)
    && image?.material.textureId === `imported:tex:${G.tex}`
    && sizes.get(image?.id ?? "")?.join(",") === "200,100",
    JSON.stringify(image && {
      pos: image.pos, world: worldPos(imported.scene.objects, image),
      texture: image.material.textureId,
    }));
  check("pancarte UI en prefab : anchored/sizeDelta overridés (x=100, largeur 300)",
    Boolean(pancarte) && near(pancarte?.pos[0] ?? 0, 100)
    && sizes.get(pancarte?.id ?? "")?.join(",") === "300,50"
    && pancarte?.material.textureId === `imported:tex:${G.tex}`,
    JSON.stringify(pancarte && {
      pos: pancarte.pos, size: sizes.get(pancarte.id),
    }));
  const files = buildUnityExport(imported.scene, {});
  const unity = files.find((f) => f.path.endsWith(".unity"))?.content ?? "";
  check("export : vrai RectTransform réécrit (224, ancres, anchored recalculée)",
    unity.includes("--- !u!224") && unity.includes("m_AnchorMin: {x: 0, y: 1}")
    && unity.includes("m_AnchoredPosition: {x: 20, y: -20}"),
    unity.slice(unity.indexOf("!u!224"), unity.indexOf("!u!224") + 400));
}

// ---- SpriteRenderer + TextMesh (pancartes/images 3D) ----
{
  const G = { tex: "66".repeat(16) };
  const scene = parseUnityYaml(`%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Affiche
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &1001
Transform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 2, z: 3}
  m_LocalScale: {x: 2, y: 2, z: 2}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!212 &1002
SpriteRenderer:
  m_GameObject: {fileID: 1000}
  m_Enabled: 1
  m_Color: {r: 1, g: 0.5, b: 0, a: 1}
  m_Sprite: {fileID: 21300000, guid: ${G.tex}, type: 3}
  m_Size: {x: 1.5, y: 0.5}
  m_FlipX: 1
  m_FlipY: 0
--- !u!1 &2000
GameObject:
  m_Name: TextePancarte
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: -1, y: 2, z: 3}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!102 &2002
TextMesh:
  m_GameObject: {fileID: 2000}
  m_Text: Bienvenue
  m_FontSize: 48
  m_Color: {r: 1, g: 1, b: 1, a: 1}
`, "Test.unity");
  const affiche = scene.objects.find((o) => o.name === "Affiche");
  const texte = scene.objects.find((o) => o.name === "TextePancarte");
  check("sprite : kind image, échelle taille×locale + flip (-3,1,2), couleur",
    affiche?.kind === "imageFrame"
    && affiche?.scale.join(",") === "-3,1,2"
    && affiche?.color === "#ff8000",
    JSON.stringify(affiche && { kind: affiche.kind, scale: affiche.scale }));
  check("textmesh : kind textPanel, texte conservé",
    texte?.kind === "textPanel"
    && texte?.vrc.textMeshPro.text === "Bienvenue",
    JSON.stringify(texte && { kind: texte.kind, vrc: texte.vrc.textMeshPro }));
}

// ---- Arche : objet retiré, composant ajouté/retiré, quat partiel ----
{
  const G = { arch: "77".repeat(16), tex: "88".repeat(16) };
  const arch = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Arche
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
  m_Father: {fileID: 0}
--- !u!1 &2000
GameObject:
  m_Name: PilierGauche
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0.258819, y: 0, z: 0, w: 0.9659258}
  m_LocalPosition: {x: -1, y: 1, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
--- !u!33 &2002
MeshFilter:
  m_GameObject: {fileID: 2000}
  m_Mesh: {fileID: 10206, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &2003
MeshRenderer:
  m_GameObject: {fileID: 2000}
  m_Enabled: 1
  m_Materials: []
--- !u!1 &3000
GameObject:
  m_Name: PilierDroit
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &3001
Transform:
  m_GameObject: {fileID: 3000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 1, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
`;
  const yawQuat = quatFromEulerDegUnity([30, 90, 0]);
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.arch, 0,
    rootMods(1000, 1001, G.arch, "Arche", [5, 0, 0])
    + mod(2001, G.arch, "m_LocalRotation.y", yawQuat[1])
    + mod(2001, G.arch, "m_LocalRotation.w", yawQuat[3]),
    `    m_RemovedGameObjects:
    - {fileID: 3000, guid: ${G.arch}, type: 3}
    m_AddedComponents:
    - targetCorrespondingSourceObject: {fileID: 2000, guid: ${G.arch}, type: 3}
      insertIndex: -1
      addedComponent: {fileID: 8002}
`)}--- !u!1 &8000 stripped
GameObject:
  m_CorrespondingSourceObject: {fileID: 2000, guid: ${G.arch}, type: 3}
  m_PrefabInstance: {fileID: 9001}
  m_PrefabAsset: {fileID: 0}
--- !u!114 &8002
MonoBehaviour:
  m_GameObject: {fileID: 8000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: fe87c0e1cc204ed48ad3b37840f39efc, type: 3}
  m_EditorClassIdentifier: UnityEngine.UI::UnityEngine.UI.Image
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_Sprite: {fileID: 21300000, guid: ${G.tex}, type: 3}
`;
  // m_RemovedComponents est dans le bloc instance ci-dessus (vide) :
  // on le remplace par le renderer du pilier gauche.
  const sceneWithRemoved = scene.replace(
    "    m_RemovedComponents: []",
    `    m_RemovedComponents:
    - {fileID: 2003, guid: ${G.arch}, type: 3}`,
  );
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: sceneWithRemoved },
    { path: "Assets/Prefabs/Arche.prefab", content: arch },
    { path: "Assets/Prefabs/Arche.prefab.meta", content: meta(G.arch) },
    { path: "Assets/Textures/arche.png", content: "PNG-FACTICE" },
    { path: "Assets/Textures/arche.png.meta", content: meta(G.tex) },
  ]));
  const pilier = imported.scene.objects.find((o) => o.name === "PilierGauche");
  const expectedRot = eulerDegFromQuatUnity([
    Math.sin(15 * Math.PI / 180), yawQuat[1], 0, yawQuat[3],
  ]);
  check("arche : pilier droit retiré dans l'instance absent",
    !imported.scene.objects.some((o) => o.name === "PilierDroit"),
    imported.scene.objects.map((o) => o.name).join(","));
  check("arche : Image ajoutée sur le pilier (texture), renderer retiré masqué",
    pilier?.material.textureId === `imported:tex:${G.tex}`
    && pilier?.rendererEnabled === false,
    JSON.stringify(pilier && {
      texture: pilier.material.textureId,
      rendererEnabled: pilier.rendererEnabled,
    }));
  check("arche : quaternion partiel garde l'axe X du template (pas identité)",
    Boolean(pilier)
    && near(pilier?.rot[0] ?? 0, expectedRot[0], 1e-3)
    && Math.abs(pilier?.rot[0] ?? 0) > 1,
    JSON.stringify({ rot: pilier?.rot, expectedRot }));
}

// ---- Même prefab imbriqué deux fois : override ambigu non appliqué ----
{
  const G = { inner: "99".repeat(16), outer: "aa".repeat(16) };
  const inner = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: BancSimple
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
  m_Name: Assise
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0.5, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
`;
  const outer = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: Terrasse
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
${instance(9001, G.inner, 1001, rootMods(1000, 1001, G.inner, "BancSimple", [-2, 0, 0]))}${instance(9002, G.inner, 1001, rootMods(1000, 1001, G.inner, "BancSimple", [2, 0, 0]))}`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.outer, 0,
    rootMods(1000, 1001, G.outer, "Terrasse", [0, 0, 0])
    + mod(2001, G.inner, "m_LocalPosition.x", 7))}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/BancSimple.prefab", content: inner },
    { path: "Assets/Prefabs/BancSimple.prefab.meta", content: meta(G.inner) },
    { path: "Assets/Prefabs/Terrasse.prefab", content: outer },
    { path: "Assets/Prefabs/Terrasse.prefab.meta", content: meta(G.outer) },
  ]));
  const assises = imported.scene.objects.filter((o) => o.name === "Assise");
  check("deux bancs imbriqués : override ambigu appliqué à aucun, signalé",
    assises.length === 2 && assises.every((o) => o.pos[0] === 0)
    && imported.warnings.some((w) => /cible ambiguë/.test(w)),
    JSON.stringify({
      assises: assises.map((o) => o.pos),
      warnings: imported.warnings,
    }));
}

// ---- LODGroup sur renderer stripped + cylindre Unity ----
{
  const G = { inner: "bb".repeat(16) };
  const inner = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: RocherLOD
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
  m_Name: LODFin
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
--- !u!33 &2002
MeshFilter:
  m_GameObject: {fileID: 2000}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &2003
MeshRenderer:
  m_GameObject: {fileID: 2000}
  m_Enabled: 0
  m_Materials: []
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.inner, 0, rootMods(1000, 1001, G.inner, "RocherLOD", [3, 0, 0]))}--- !u!23 &8003 stripped
MeshRenderer:
  m_CorrespondingSourceObject: {fileID: 2003, guid: ${G.inner}, type: 3}
  m_PrefabInstance: {fileID: 9001}
  m_PrefabAsset: {fileID: 0}
--- !u!1 &5000
GameObject:
  m_Name: GroupeLOD
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &5001
Transform:
  m_GameObject: {fileID: 5000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 3, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!205 &5002
LODGroup:
  m_GameObject: {fileID: 5000}
  m_LODs:
  - screenRelativeHeight: 0.5
    fadeTransitionWidth: 0
    renderers:
    - renderer: {fileID: 8003}
  - screenRelativeHeight: 0.1
    fadeTransitionWidth: 0
    renderers:
    - renderer: {fileID: 6003}
  m_FadeMode: 0
--- !u!1 &6000
GameObject:
  m_Name: LODGrossier
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &6001
Transform:
  m_GameObject: {fileID: 6000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 3, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &6002
MeshFilter:
  m_GameObject: {fileID: 6000}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &6003
MeshRenderer:
  m_GameObject: {fileID: 6000}
  m_Enabled: 1
  m_Materials: []
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/RocherLOD.prefab", content: inner },
    { path: "Assets/Prefabs/RocherLOD.prefab.meta", content: meta(G.inner) },
  ]));
  const fin = imported.scene.objects.find((o) => o.name === "LODFin");
  const grossier = imported.scene.objects.find((o) => o.name === "LODGrossier");
  check("LOD stripped : niveau fin affiché (renderer forcé), grossier masqué aperçu",
    fin?.lodLevel === 0 && !fin?.lodPreviewHidden
    && fin?.rendererEnabled !== false
    && grossier?.lodLevel === 1 && grossier?.lodPreviewHidden === true,
    JSON.stringify({ fin, grossier }));
  const editor = readFileSync(join(import.meta.dir, "src/Editor3D.ts"), "utf8");
  check("cylindre Unity hauteur 2 dans l'aperçu",
    editor.includes("new THREE.CylinderGeometry(0.5, 0.5, 2, 28)"));
  check("plan UI dimensionné par le rect dans l'aperçu",
    editor.includes("mesh.scale.set(rectSize[0], rectSize[1], 1)"));
}

// ---- ADR-0043 : chemins restants bancs/pancartes ----
// (a) Banc FBX réel : table .meta {classe: fileID}, racine 100000/400000
//     du même nom que le nœud enfant, instance seulement déplacée
//     (m_LocalPosition seul sur la racine, pas de rotation sérialisée)
//     + override d'enfant. Avant : table illisible, racine non
//     identifiée, position perdue ou appliquée à l'enfant.
{
  const G = { bench: "44".repeat(16) };
  const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Assise", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Model: 2001, "Model::Banc", "Null" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
  Model: 2002, "Model::Assise", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0.45,0
    }
  }
}
Connections:  {
  C: "OO",1001,2002
  C: "OO",2002,2001
  C: "OO",2001,0
}
`;
  const metaTable = `ModelImporter:
  internalIDToNameTable:
  - first: {1: 100000}
    second: Banc
  - first: {4: 400000}
    second: Banc
  - first: {1: 555001}
    second: Assise
  - first: {4: 555002}
    second: Assise
  - first: {213: 4300000}
    second: Assise
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.bench, 0,
    mod(100000, G.bench, "m_Name", "Banc (1)")
    + mod(400000, G.bench, "m_LocalPosition.x", 7)
    + mod(400000, G.bench, "m_LocalPosition.y", 0)
    + mod(400000, G.bench, "m_LocalPosition.z", -3)
    + mod(555002, G.bench, "m_LocalPosition.y", 0.6))}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/Banc.fbx", content: fbx },
    { path: "Assets/Models/Banc.fbx.meta", content: meta(G.bench, metaTable) },
  ]));
  const root = imported.scene.objects.find((o) => o.name === "Banc (1)");
  const assise = imported.scene.objects.find((o) => o.name === "Assise");
  check("ADR-0043 banc réel : racine 400000 à (7,0,-3), assise overridée monde (7,0.6,-3)",
    root?.pos.join(",") === "7,0,-3" && Boolean(assise)
    && near(worldPos(imported.scene.objects, assise as GameObjectData)[0], 7)
    && near(worldPos(imported.scene.objects, assise as GameObjectData)[1], 0.6)
    && near(worldPos(imported.scene.objects, assise as GameObjectData)[2], -3),
    JSON.stringify({ root: root?.pos, assise: assise && worldPos(imported.scene.objects, assise) }));
  check("ADR-0043 diagnostic : positions monde listées avec chemin Hierarchy",
    imported.worldPositionsText.includes("Banc (1) / Assise\tmonde=(7, 0.6, -3)"),
    imported.worldPositionsText);
}

// (b) Variante de prefab chaînée + imbriqué dans imbriqué : la scène
//     override l'enfant via le guid de la variante et le fileID
//     stripped de la variante ; le banc intérieur est à deux niveaux.
{
  const G = { base: "55".repeat(16), variant: "66".repeat(16), inner: "77".repeat(16) };
  const go = (id: number, name: string) => `--- !u!1 &${id}
GameObject:
  m_Name: ${name}
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
`;
  const tr = (id: number, goId: number, pos: string, children: number[], father: number) => `--- !u!4 &${id}
Transform:
  m_GameObject: {fileID: ${goId}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: ${pos}}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:${children.length ? "\n" + children.map((c) => `  - {fileID: ${c}}`).join("\n") : " []"}
  m_Father: {fileID: ${father}}
`;
  const head = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
  // Prefab intérieur : racine + enfant "Planche" à y=0.5.
  const inner = head + go(1000, "BancInt") + tr(1001, 1000, "0, y: 0, z: 0", [2001], 0)
    + go(2000, "Planche") + tr(2001, 2000, "0, y: 0.5, z: 0", [], 1001);
  // Prefab base : racine + instance du banc intérieur à x=2 (stripped).
  const base = head + go(3000, "Terrasse") + tr(3001, 3000, "0, y: 0, z: 0", [], 0)
    + `--- !u!1 &4000 stripped
GameObject:
  m_CorrespondingSourceObject: {fileID: 1000, guid: ${G.inner}, type: 3}
  m_PrefabInstance: {fileID: 5000}
  m_PrefabAsset: {fileID: 0}
--- !u!4 &4001 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 1001, guid: ${G.inner}, type: 3}
  m_PrefabInstance: {fileID: 5000}
  m_PrefabAsset: {fileID: 0}
` + instance(5000, G.inner, 3001, rootMods(1000, 1001, G.inner, "BancInt", [2, 0, 0]));
  // Variante : instance de la base, banc intérieur déplacé à x=3 via
  // stripped de la variante (guid variante, fileID stripped 4001 de base
  // référencé comme corresponding dans la variante).
  const variant = head
    + `--- !u!1 &6000 stripped
GameObject:
  m_CorrespondingSourceObject: {fileID: 3000, guid: ${G.base}, type: 3}
  m_PrefabInstance: {fileID: 7000}
  m_PrefabAsset: {fileID: 0}
--- !u!4 &6001 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 3001, guid: ${G.base}, type: 3}
  m_PrefabInstance: {fileID: 7000}
  m_PrefabAsset: {fileID: 0}
--- !u!4 &6002 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 4001, guid: ${G.base}, type: 3}
  m_PrefabInstance: {fileID: 7000}
  m_PrefabAsset: {fileID: 0}
` + instance(7000, G.base, 0,
      rootMods(3000, 3001, G.base, "TerrasseVar", [0, 0, 0])
      + mod(4001, G.base, "m_LocalPosition.x", 3));
  // Scène : instance de la variante à (10,0,10), planche via guid
  // variante + stripped 6002 (transform du banc intérieur).
  const scene = head + instance(9000, G.variant, 0,
    rootMods(3000, 3001, G.base, "TerrasseScene", [10, 0, 10])
    + mod(6002, G.variant, "m_LocalPosition.z", 4));
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/BancInt.prefab", content: inner },
    { path: "Assets/Prefabs/BancInt.prefab.meta", content: meta(G.inner) },
    { path: "Assets/Prefabs/Terrasse.prefab", content: base },
    { path: "Assets/Prefabs/Terrasse.prefab.meta", content: meta(G.base) },
    { path: "Assets/Prefabs/TerrasseVar.prefab", content: variant },
    { path: "Assets/Prefabs/TerrasseVar.prefab.meta", content: meta(G.variant) },
  ]));
  const planche = imported.scene.objects.find((o) => o.name === "Planche");
  const w = planche ? worldPos(imported.scene.objects, planche) : [NaN, NaN, NaN];
  check("ADR-0043 variante+imbriqué 2 niveaux : planche monde (13,0.5,14)",
    near(w[0] ?? NaN, 13) && near(w[1] ?? NaN, 0.5) && near(w[2] ?? NaN, 14),
    JSON.stringify({ w, warnings: imported.warnings }));
}

// (c) Pancarte Canvas en prefab : instance déplacée par
//     m_LocalPosition seul (pas de m_AnchoredPosition sérialisé),
//     rotation Y 180, échelle 0.01 — le recalcul d'ancres ne doit
//     pas la renvoyer à sa place de prefab.
{
  const G = { sign: "88".repeat(16) };
  const head = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
  const sign = head + `--- !u!1 &1000
GameObject:
  m_Name: Pancarte
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &1001
RectTransform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 1.6, z: 0}
  m_LocalScale: {x: 0.01, y: 0.01, z: 0.01}
  m_Children:
  - {fileID: 2001}
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 1.6}
  m_SizeDelta: {x: 200, y: 100}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!223 &1002
Canvas:
  m_GameObject: {fileID: 1000}
  m_Enabled: 1
  m_RenderMode: 2
--- !u!1 &2000
GameObject:
  m_Name: Texte
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &2001
RectTransform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 1001}
  m_AnchorMin: {x: 0, y: 0}
  m_AnchorMax: {x: 1, y: 1}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 0, y: 0}
  m_Pivot: {x: 0.5, y: 0.5}
`;
  const scene = head + instance(9000, G.sign, 0,
    mod(1000, G.sign, "m_Name", "Pancarte placée")
    + mod(1001, G.sign, "m_LocalPosition.x", 5)
    + mod(1001, G.sign, "m_LocalPosition.y", 2)
    + mod(1001, G.sign, "m_LocalPosition.z", -6)
    + mod(1001, G.sign, "m_LocalRotation.y", 1)
    + mod(1001, G.sign, "m_LocalRotation.w", 0));
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Prefabs/Pancarte.prefab", content: sign },
    { path: "Assets/Prefabs/Pancarte.prefab.meta", content: meta(G.sign) },
  ]));
  const root = imported.scene.objects.find((o) => o.name === "Pancarte placée");
  const texte = imported.scene.objects.find((o) => o.name === "Texte");
  const w = texte ? worldPos(imported.scene.objects, texte) : [NaN, NaN, NaN];
  check("ADR-0043 pancarte : racine (5,2,-6) rotY180 scale0.01, texte monde (5,2,-6)",
    root?.pos.join(",") === "5,2,-6"
    && near(Math.abs(root?.rot[1] ?? 0), 180, 1e-3)
    && near(root?.scale[0] ?? 0, 0.01)
    && near(w[0] ?? NaN, 5) && near(w[1] ?? NaN, 2) && near(w[2] ?? NaN, -6),
    JSON.stringify({ root: root && { pos: root.pos, rot: root.rot, scale: root.scale }, w }));
}


// ---- ADR-0044 : capture vallée (titre xE9, pancarte tronquée,
// bancs éclatés, placeholders blancs) ----

// (a) Scalaires YAML Unity : \xE9 décodé, encodage aller-retour.
{
  check("ADR-0044 YAML : \"Vall\\xE9e\" décodé en Vallée",
    decodeUnityYamlScalar('"Portfolio XR - Vall\\xE9e alpine"')
      === "Portfolio XR - Vallée alpine");
  check("ADR-0044 YAML : \\n, \\u, simple-quoté et plain",
    decodeUnityYamlScalar('"Ligne 1\\nLigne 2 \\u00e0"') === "Ligne 1\nLigne 2 à"
    && decodeUnityYamlScalar("'l''entr\\u00e9e'") === "l'entr\\u00e9e"
    && decodeUnityYamlScalar("Banc") === "Banc");
  const encoded = encodeUnityYamlScalar("Pancarte à l'entrée");
  check("ADR-0044 YAML : encodage façon Unity + aller-retour",
    encoded === '"Pancarte \\xE0 l\'entr\\xE9e"'
    && decodeUnityYamlScalar(encoded) === "Pancarte à l'entrée"
    && encodeUnityYamlScalar("Banc") === "Banc",
    encoded);
}

// (b) Noms d'entrées zip : flag UTF-8, CP437 sans flag, champ 0x7075.
{
  const cp437 = new Uint8Array([... "Assets/Vall"].map((c) => c.charCodeAt(0))
    .concat([0x82], [..."e.unity"].map((c) => c.charCodeAt(0))));
  check("ADR-0044 zip : nom CP437 sans flag UTF-8 décodé",
    decodeZipEntryName(cp437, 0) === "Assets/Vallée.unity",
    decodeZipEntryName(cp437, 0));
  const utf8 = new TextEncoder().encode("Assets/Vallée.unity");
  check("ADR-0044 zip : nom UTF-8 avec ou sans flag",
    decodeZipEntryName(utf8, 0x800) === "Assets/Vallée.unity"
    && decodeZipEntryName(utf8, 0) === "Assets/Vallée.unity");
  const unicodeName = new TextEncoder().encode("Assets/Vallée.unity");
  const extra = new Uint8Array(4 + 5 + unicodeName.length);
  extra[0] = 0x75; extra[1] = 0x70;
  const fieldSize = 5 + unicodeName.length;
  extra[2] = fieldSize & 0xff; extra[3] = fieldSize >> 8;
  extra[4] = 1;
  extra.set(unicodeName, 9);
  check("ADR-0044 zip : champ extra 0x7075 prioritaire",
    decodeZipEntryName(cp437, 0, extra) === "Assets/Vallée.unity");
}

// (c) Mise en page texte : wrap, auto-size borné, ellipsis, alignement.
{
  const measure = (line: string, fontSize: number) => line.length * fontSize * 0.5;
  const spec = {
    text: "Portfolio XR Expériences", alignment: "Left" as const,
    verticalAlignment: "Middle" as const, fontSize: 40,
    autoSizing: false, fontSizeMin: 0, fontSizeMax: 0,
    overflowMode: "Overflow" as const, color: "#ffffff", wrap: true,
  };
  const wrapped = layoutPanelText(spec, 300, 200, measure);
  check("ADR-0044 texte : retour à la ligne dans le rect",
    wrapped.lines.length === 2
    && wrapped.lines.every((l) => measure(l, wrapped.fontSize) <= 300),
    JSON.stringify(wrapped));
  const auto = layoutPanelText(
    { ...spec, autoSizing: true, fontSizeMin: 10, fontSizeMax: 80 },
    300, 60, measure,
  );
  check("ADR-0044 texte : auto-size réduit pour tenir en hauteur",
    auto.fontSize < 80 && auto.fontSize >= 10
    && auto.lines.length * auto.lineHeight <= 60 + 1e-6,
    JSON.stringify(auto));
  const ellipsis = layoutPanelText(
    { ...spec, text: "Portfolio XR", wrap: false, overflowMode: "Ellipsis" },
    120, 60, measure,
  );
  check("ADR-0044 texte : débordement Ellipsis tronqué proprement",
    ellipsis.truncated && (ellipsis.lines[0] ?? "").endsWith("…")
    && measure(ellipsis.lines[0] ?? "", ellipsis.fontSize) <= 120,
    JSON.stringify(ellipsis));
  check("ADR-0044 texte : alignement gauche/centre/droite",
    alignedLineX("Left", 300, 100) === 0
    && alignedLineX("Center", 300, 100) === 100
    && alignedLineX("Right", 300, 100) === 200);
}

// (d) Projet réel : productName \xE9, nom d'objet et texte TMP décodés,
// alignement/auto-size/débordement relus, matériau absent marqué.
{
  const G = { mat: "ab".repeat(16), sprite: "cd".repeat(16) };
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1000
GameObject:
  m_Name: "Pancarte \\xE0 l'entr\\xE9e"
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &1001
RectTransform:
  m_GameObject: {fileID: 1000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 2, z: 0}
  m_LocalScale: {x: 0.01, y: 0.01, z: 0.01}
  m_Children: []
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 400, y: 100}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!114 &1002
MonoBehaviour:
  m_GameObject: {fileID: 1000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${"00".repeat(16)}, type: 3}
  m_Name:
  m_EditorClassIdentifier: Unity.TextMeshPro::TMPro.TextMeshProUGUI
  m_text: "Portfolio XR\\nExp\\xE9riences XR"
  m_fontSize: 36
  m_enableAutoSizing: 1
  m_fontSizeMin: 18
  m_fontSizeMax: 72
  m_horizontalAlignment: 1
  m_verticalAlignment: 2
  m_overflowMode: 1
  m_fontColor: {r: 1, g: 0.5, b: 0, a: 1}
--- !u!1 &2000
GameObject:
  m_Name: BoiteBlanche
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &2001
Transform:
  m_GameObject: {fileID: 2000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 3, y: 0.5, z: -2}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &2002
MeshFilter:
  m_GameObject: {fileID: 2000}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &2003
MeshRenderer:
  m_GameObject: {fileID: 2000}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.mat}, type: 2}
--- !u!1 &3000
GameObject:
  m_Name: ImageSansSprite
  m_TagString: Untagged
  m_Layer: 5
  m_IsActive: 1
--- !u!224 &3001
RectTransform:
  m_GameObject: {fileID: 3000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 1, y: 1, z: 0}
  m_LocalScale: {x: 0.01, y: 0.01, z: 0.01}
  m_Children: []
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 100, y: 100}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!114 &3002
MonoBehaviour:
  m_GameObject: {fileID: 3000}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: ${"00".repeat(16)}, type: 3}
  m_Name:
  m_EditorClassIdentifier: UnityEngine.UI::UnityEngine.UI.Image
  m_Sprite: {fileID: 21300000, guid: ${G.sprite}, type: 3}
  m_PreserveAspect: 1
  m_Color: {r: 1, g: 1, b: 1, a: 1}
`;
  const settings = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!129 &1
PlayerSettings:
  productName: "Portfolio XR - Vall\\xE9e alpine"
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Vallée.unity", content: scene },
    { path: "ProjectSettings/ProjectSettings.asset", content: settings },
  ]));
  check("ADR-0044 titre : productName \\xE9 décodé (plus de « Vall xE9e »)",
    imported.projectName === "Portfolio XR - Vallée alpine",
    imported.projectName);
  const pancarte = imported.scene.objects.find((o) => o.name.startsWith("Pancarte"));
  const tmp = pancarte?.vrc.textMeshPro;
  check("ADR-0044 pancarte : nom/texte décodés, alignement gauche, auto-size, ellipsis",
    pancarte?.name === "Pancarte à l'entrée"
    && tmp?.text === "Portfolio XR\nExpériences XR"
    && tmp?.alignment === "Left" && tmp?.verticalAlignment === "Middle"
    && tmp?.autoSizing === true && tmp?.fontSizeMin === 18
    && tmp?.fontSizeMax === 72 && tmp?.overflowMode === "Ellipsis"
    && tmp?.color === "#ff8000",
    JSON.stringify({ name: pancarte?.name, tmp }));
  const boite = imported.scene.objects.find((o) => o.name === "BoiteBlanche");
  const image = imported.scene.objects.find((o) => o.name === "ImageSansSprite");
  check("ADR-0044 placeholders : .mat/sprite absents marqués non résolus (orange nommé)",
    Boolean(boite?.material.unresolved) && Boolean(image?.material.unresolved),
    JSON.stringify({
      boite: boite?.material.unresolved, image: image?.material.unresolved,
    }));
}

// (e) Banc FBX racine unique tournée : les mods d'instance remplacent
// le transform du nœud racine (pré-rotation comprise), pas de double
// rotation par racine synthétique.
{
  const G = { bench: "ef".repeat(16) };
  const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
  Geometry: 1001, "Geometry::Assise", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
  Model: 2001, "Model::Banc", "Null" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
      P: "Lcl Rotation", "Lcl Rotation", "", "A",-90,0,0
    }
  }
  Model: 2002, "Model::Assise", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0.45,0
    }
  }
}
Connections:  {
  C: "OO",1001,2002
  C: "OO",2002,2001
  C: "OO",2001,0
}
`;
  // Rotation d'instance Unity : base du nœud racine convertie
  // (Rx +90 après conjugaison miroir Z) puis yaw +30 dans Unity.
  const q = quatFromEulerDegUnity([90, 30, 0]);
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.bench, 0,
    mod(100000, G.bench, "m_Name", "Banc tourné")
    + mod(400000, G.bench, "m_LocalPosition.x", 10)
    + mod(400000, G.bench, "m_LocalPosition.y", 0)
    + mod(400000, G.bench, "m_LocalPosition.z", 5)
    + mod(400000, G.bench, "m_LocalRotation.x", q[0])
    + mod(400000, G.bench, "m_LocalRotation.y", q[1])
    + mod(400000, G.bench, "m_LocalRotation.z", q[2])
    + mod(400000, G.bench, "m_LocalRotation.w", q[3])
    + mod(400000, G.bench, "m_LocalScale.x", 1)
    + mod(400000, G.bench, "m_LocalScale.y", 1)
    + mod(400000, G.bench, "m_LocalScale.z", 1))}`;
  const metaTable = `ModelImporter:
  internalIDToNameTable:
  - first: {1: 100000}
    second: Banc
  - first: {4: 400000}
    second: Banc
  - first: {1: 555001}
    second: Assise
  - first: {4: 555002}
    second: Assise
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/Banc.fbx", content: fbx },
    { path: "Assets/Models/Banc.fbx.meta", content: meta(G.bench, metaTable) },
  ]));
  const root = imported.scene.objects.find((o) => o.name === "Banc tourné");
  const assise = imported.scene.objects.find((o) => o.name === "Assise");
  const w = assise ? worldPos(imported.scene.objects, assise) : [NaN, NaN, NaN];
  // R = Ry(30)·Rx(90) appliquée à (0, 0.45, 0) = (0.225, 0, 0.3897).
  check("ADR-0044 banc tourné : racine unique fusionnée, assise monde (10.225, 0, 5.39)",
    Boolean(root) && root?.parentId === null
    && assise?.parentId === root?.id
    && near(w[0] ?? NaN, 10.225, 1e-3) && near(w[1] ?? NaN, 0, 1e-3)
    && near(w[2] ?? NaN, 5.3897, 1e-3),
    JSON.stringify({ root: root && { pos: root.pos, rot: root.rot }, w }));
}

// (f) Géométries homonymes : assetId distincts, pas de pièce partagée.
{
  const G = { bench: "98".repeat(16) };
  const geo = (id: number, x: number) => `  Geometry: ${id}, "Geometry::Cube", "Mesh" {
    Vertices: *9 {
      a: ${x},0,0, ${x + 1},0,0, ${x},1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
  }
`;
  const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
${geo(1001, 0)}${geo(1002, 5)}  Model: 2001, "Model::Banc", "Null" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
  Model: 2002, "Model::PiedGauche", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",-0.8,0,0
    }
  }
  Model: 2003, "Model::PiedDroit", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0.8,0,0
    }
  }
}
Connections:  {
  C: "OO",1001,2002
  C: "OO",1002,2003
  C: "OO",2002,2001
  C: "OO",2003,2001
  C: "OO",2001,0
}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.bench, 0, rootMods(100000, 400000, G.bench, "Banc", [0, 0, 0]))}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/Banc.fbx", content: fbx },
    { path: "Assets/Models/Banc.fbx.meta", content: meta(G.bench) },
  ]));
  const gauche = imported.scene.objects.find((o) => o.name === "PiedGauche");
  const droit = imported.scene.objects.find((o) => o.name === "PiedDroit");
  check("ADR-0044 pièces homonymes : géométries distinctes (assetId + bounds miroir X ADR-0050)",
    Boolean(gauche?.meshAsset?.assetId) && Boolean(droit?.meshAsset?.assetId)
    && gauche?.meshAsset?.assetId !== droit?.meshAsset?.assetId
    && near(gauche?.meshAsset?.boundsMin[0] ?? NaN, -1)
    && near(droit?.meshAsset?.boundsMin[0] ?? NaN, -6),
    JSON.stringify({
      gauche: gauche?.meshAsset, droit: droit?.meshAsset,
    }));
}


// ---- ADR-0047 : matériau built-in + sous-asset matériau glTF ----
// Capture v46 « textes en blanc » / filaires oranges géants : le
// Default-Material built-in (guid f000…) et les sous-assets matériau
// d'un modèle glTF (GUID du modèle, pas de .mat dans le zip)
// étaient traités en « .mat absent du zip » = filaire orange
// unresolved sur des objets pourtant résolus.
{
  const gltfGuid = "47".repeat(16);
  const gltf = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "PancarteTexte", mesh: 0, scale: [67.5, 67.5, 67.5] }],
    meshes: [{ name: "PancarteTexte", primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{
      name: "BoisPancarte",
      pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] },
    }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{
      byteLength: 36,
      uri: "data:application/octet-stream;base64,"
        + Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer)
          .toString("base64"),
    }],
  });
  const go = (id: number, name: string, meshRef: string, matRef: string) => `--- !u!1 &${id}
GameObject:
  m_Component:
  - component: {fileID: ${id + 1}}
  - component: {fileID: ${id + 2}}
  - component: {fileID: ${id + 3}}
  m_Name: ${name}
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &${id + 2}
MeshFilter:
  m_GameObject: {fileID: ${id}}
  m_Mesh: ${meshRef}
--- !u!23 &${id + 3}
MeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Materials:
  - ${matRef}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${go(100, "CubeDefaut",
    "{fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}",
    "{fileID: 10303, guid: 0000000000000000f000000000000000, type: 0}")}
${go(200, "PancarteTexte",
    `{fileID: 4300000, guid: ${gltfGuid}, type: 3}`,
    `{fileID: 2100000, guid: ${gltfGuid}, type: 3}`)}`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/vallee.gltf", content: gltf },
    { path: "Assets/Models/vallee.gltf.meta", content: meta(gltfGuid) },
  ]));
  const cube = imported.scene.objects.find((o) => o.name === "CubeDefaut");
  check("ADR-0047 matériau built-in Unity : pas unresolved orange",
    Boolean(cube) && !cube?.material.unresolved,
    JSON.stringify(cube?.material));
  const pancarte = imported.scene.objects.find((o) => o.name === "PancarteTexte");
  check("ADR-0047 sous-asset matériau glTF résolu depuis l'embarqué (rouge)",
    Boolean(pancarte) && !pancarte?.material.unresolved
    && pancarte?.color === "#ff0000",
    JSON.stringify({ color: pancarte?.color, material: pancarte?.material }));
}


// ---- ADR-0053 : libellés de boutons TMP 3D 10× trop grands ----
// Capture v51 : sous la pancarte, fond de bouton présent mais texte
// démesuré. Valeurs réelles du zip vallée : bouton cube 0,52×0,20×
// 0,06, enfant Libellé RectTransform 0,95×0,35 échelle compensée
// (1,923077, 5, 1), TextMeshPro 3D fontSize 0,32 m_isOrthographic 0.
// TMP échelonne le texte non orthographique par fontSize × 0,1 :
// em de 0,032 m. Le Canvas voisin (Panneau lien copiable) est en
// TextMeshProUGUI fontSize 44 m_isOrthographic 1 : em de 44 unités
// du rect, inchangé.
{
  check("ADR-0053 TMP 3D : em = fontSize × 0,1 (0,32 -> 0,032)",
    near(tmpFontSizeInRectUnits(0.32, false), 0.032, 1e-9)
    && near(tmpFontSizeInRectUnits(18, false), 1.8, 1e-9));
  check("ADR-0053 TMP UGUI Canvas : em = fontSize (44 -> 44)",
    tmpFontSizeInRectUnits(44, true) === 44);
  check("ADR-0053 px/unité petit rect sans plancher (0,13 m)",
    near(panelTextPxPerUnit(1024, 0.13), 1024 / 0.13, 1e-6)
    && near(panelTextPxPerUnit(1024, 900), 1024 / 900, 1e-9));
  const measure = (line: string, fontSize: number) =>
    line.length * fontSize * 0.5;
  const laid = layoutPanelText({
    text: "Copier GitHub", alignment: "Center",
    verticalAlignment: "Middle",
    fontSize: tmpFontSizeInRectUnits(0.32, false),
    autoSizing: false, fontSizeMin: 0, fontSizeMax: 0,
    overflowMode: "Overflow", color: "#ffffff", wrap: true,
  }, 0.95, 0.35, measure);
  check("ADR-0053 « Copier GitHub » tient en une ligne dans le rect 0,95×0,35",
    laid.lines.length === 1
    && measure(laid.lines[0] ?? "", laid.fontSize) <= 0.95,
    JSON.stringify(laid));

  const fontGuid = "8f586378b4e144a9851e7b34d9b748ee";
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &100
GameObject:
  m_Name: Bouton GitHub
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 2.845953, y: 0.9330019, z: -7.847691}
  m_LocalScale: {x: 0.52, y: 0.2, z: 0.06}
  m_Children:
  - {fileID: 201}
  m_Father: {fileID: 0}
--- !u!33 &102
MeshFilter:
  m_GameObject: {fileID: 100}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &103
MeshRenderer:
  m_GameObject: {fileID: 100}
  m_Enabled: 1
  m_Materials:
  - {fileID: 10303, guid: 0000000000000000f000000000000000, type: 0}
--- !u!1 &200
GameObject:
  m_Name: "Libell\\xE9"
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!224 &201
RectTransform:
  m_GameObject: {fileID: 200}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: -0.6}
  m_LocalScale: {x: 1.923077, y: 5, z: 1}
  m_Children: []
  m_Father: {fileID: 101}
  m_AnchorMin: {x: 0.5, y: 0.5}
  m_AnchorMax: {x: 0.5, y: 0.5}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: 0.95, y: 0.35}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!23 &202
MeshRenderer:
  m_GameObject: {fileID: 200}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2180264, guid: ${fontGuid}, type: 2}
--- !u!114 &203
MonoBehaviour:
  m_GameObject: {fileID: 200}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: 9541d86e2fd84c1d9990edf0852d74ab, type: 3}
  m_text: Copier GitHub
  m_fontAsset: {fileID: 11400000, guid: ${fontGuid}, type: 2}
  m_sharedMaterial: {fileID: 2180264, guid: ${fontGuid}, type: 2}
  m_fontColor: {r: 0.96, g: 0.93, b: 0.86, a: 1}
  m_fontSize: 0.32
  m_enableAutoSizing: 0
  m_fontSizeMin: 18
  m_fontSizeMax: 72
  m_HorizontalAlignment: 2
  m_VerticalAlignment: 512
  m_overflowMode: 0
  m_isOrthographic: 0
--- !u!1 &300
GameObject:
  m_Name: Titre
  m_TagString: Untagged
  m_Layer: 0
  m_IsActive: 1
--- !u!224 &301
RectTransform:
  m_GameObject: {fileID: 300}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
  m_AnchorMin: {x: 0, y: 0.68}
  m_AnchorMax: {x: 1, y: 1}
  m_AnchoredPosition: {x: 0, y: 0}
  m_SizeDelta: {x: -40, y: 0}
  m_Pivot: {x: 0.5, y: 0.5}
--- !u!114 &302
MonoBehaviour:
  m_GameObject: {fileID: 300}
  m_Enabled: 1
  m_Script: {fileID: 11500000, guid: f4688fdb7df04437aeb418b961361dc5, type: 3}
  m_text: Cliquez le champ
  m_fontSize: 44
  m_isOrthographic: 1
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    {
      path: "Assets/TextMesh Pro/Resources/Fonts & Materials/LiberationSans SDF.asset",
      content: "%YAML 1.1\n",
    },
    {
      path: "Assets/TextMesh Pro/Resources/Fonts & Materials/LiberationSans SDF.asset.meta",
      content: meta(fontGuid),
    },
  ]));
  const label = imported.scene.objects.find((o) => o.name === "Libellé");
  const tmp = label?.vrc.textMeshPro;
  check("ADR-0053 import Libellé : TMP 3D orthographic=false, fontSize 0,32 conservé",
    Boolean(label) && tmp?.enabled === true
    && tmp?.orthographic === false && near(tmp?.fontSize ?? 0, 0.32, 1e-9)
    && tmp?.text === "Copier GitHub",
    JSON.stringify(tmp));
  check("ADR-0053 import Libellé : matériau de police TMP pas unresolved (pas de pastille)",
    Boolean(label) && !label?.material.unresolved
    && label?.material.sourceMaterialGuid === fontGuid,
    JSON.stringify(label?.material));
  const button = imported.scene.objects.find((o) => o.name === "Bouton GitHub");
  check("ADR-0053 fond de bouton inchangé (cube 0,52×0,20×0,06)",
    Boolean(button) && button?.kind === "cube"
    && near(button?.scale[0] ?? 0, 0.52) && near(button?.scale[1] ?? 0, 0.2),
    JSON.stringify(button?.scale));
  const title = imported.scene.objects.find((o) => o.name === "Titre");
  check("ADR-0053 import Titre Canvas : UGUI orthographic=true, fontSize 44",
    title?.vrc.textMeshPro.orthographic === true
    && title?.vrc.textMeshPro.fontSize === 44,
    JSON.stringify(title?.vrc.textMeshPro));
  // Parse .unity seul (sans zip) : même discrimination, matériau de
  // police reconnu par le GUID m_sharedMaterial.
  const direct = parseUnityYaml(scene, "Test.unity");
  const directLabel = direct.objects.find((o) => o.name === "Libellé");
  check("ADR-0053 parse .unity seul : orthographic=false, police pas unresolved",
    directLabel?.vrc.textMeshPro.orthographic === false
    && !directLabel?.material.unresolved,
    JSON.stringify({
      tmp: directLabel?.vrc.textMeshPro,
      material: directLabel?.material,
    }));
}

// ---- ADR-0054/0056 : couleur matériau sRGB + mesh embarqué ----
// Valeurs réelles vallée (2026-12-29) : BoutonPancarte.mat sans
// texture, _Color sRGB {0.22, 0.33, 0.27} = vert foncé #385445
// (capture VRChat Nicolas ~#51634b éclairé ; l'ADR-0054 le
// convertissait linéaire -> sRGB en #819b8e sauge délavé,
// corrigé ADR-0056 : Unity fournit les couleurs matériau en
// sRGB et linéarise pour le shader) ; supports BoisPancarte
// {0.4, 0.26, 0.18} = brun #66422e ; dallage granite
// {0.65, 0.59, 0.53} = #a69687 ; « Zone Marvel · chemin
// d'approche » = Mesh !u!43 embarqué 62 sommets/60 triangles,
// bounds [22.997,-0.206,-14.720]..[26.510,0.360,-7.635],
// matériau CheminApproche _Color sRGB {0.55, 0.4, 0.26} =
// sable/brun #8c6642. Aucune texture/UV dans le zip source
// pour ces quatre objets : couleur unie, aspect VRChat par
// l'albédo exact + éclairage d'aperçu (Neutral, env réduit).
{
  const G = {
    bouton: "a28ad8fa0eddfab22ab2185b478c35fb",
    chemin: "fa5fe4a8108f9a20a90093ce3d051d3b",
    bois: "a58a342f72b38a630ae0ff6b548bf306",
    dallage: "30164082499131463a71671903804954",
  };
  const mat = (name: string, color: string) => `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  m_Name: ${name}
  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}
  m_SavedProperties:
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: 0}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
    m_Colors:
    - _Color: ${color}
`;
  // 62 sommets (31 paires) couvrant les bounds réels du chemin.
  const min: [number, number, number] = [22.9971466, -0.206165, -14.7204533];
  const max: [number, number, number] = [26.5099163, 0.36, -7.6346407];
  const verts: number[] = [];
  for (let i = 0; i < 31; i++) {
    const t = i / 30;
    const z = min[2] + (max[2] - min[2]) * t;
    const y = min[1] + (max[1] - min[1]) * t;
    verts.push(min[0], y, z, 0, 1, 0, max[0], y, z, 0, 1, 0);
  }
  const indices: number[] = [];
  for (let i = 0; i < 30; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const hex = (bytes: Uint8Array) =>
    [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const vertexHex = hex(new Uint8Array(new Float32Array(verts).buffer));
  const indexHex = hex(new Uint8Array(new Uint16Array(indices).buffer));
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &100
GameObject:
  m_Name: Bouton GitHub
  m_Component:
  - component: {fileID: 101}
  - component: {fileID: 102}
  - component: {fileID: 103}
  m_IsActive: 1
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_LocalPosition: {x: 2.845953, y: 0.9330019, z: -7.847691}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalScale: {x: 0.52, y: 0.2, z: 0.06}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &102
MeshFilter:
  m_GameObject: {fileID: 100}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &103
MeshRenderer:
  m_GameObject: {fileID: 100}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.bouton}, type: 2}
--- !u!1 &200
GameObject:
  m_Name: Zone Marvel · chemin d'approche
  m_Component:
  - component: {fileID: 201}
  - component: {fileID: 202}
  - component: {fileID: 203}
  m_IsActive: 1
--- !u!4 &201
Transform:
  m_GameObject: {fileID: 200}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &202
MeshFilter:
  m_GameObject: {fileID: 200}
  m_Mesh: {fileID: 899042251}
--- !u!23 &203
MeshRenderer:
  m_GameObject: {fileID: 200}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.chemin}, type: 2}
--- !u!1 &300
GameObject:
  m_Name: Poteau pancarte
  m_Component:
  - component: {fileID: 301}
  - component: {fileID: 302}
  - component: {fileID: 303}
  m_IsActive: 1
--- !u!4 &301
Transform:
  m_GameObject: {fileID: 300}
  m_LocalPosition: {x: 2.8728206, y: 1.1593568, z: -7.096883}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalScale: {x: 0.13, y: 1.75, z: 0.08}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &302
MeshFilter:
  m_GameObject: {fileID: 300}
  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &303
MeshRenderer:
  m_GameObject: {fileID: 300}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.bois}, type: 2}
--- !u!1 &400
GameObject:
  m_Name: Zone Marvel · dallage
  m_Component:
  - component: {fileID: 401}
  - component: {fileID: 402}
  - component: {fileID: 403}
  m_IsActive: 1
--- !u!4 &401
Transform:
  m_GameObject: {fileID: 400}
  m_LocalPosition: {x: 22.7, y: 0.33, z: -16.4}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalScale: {x: 5.7, y: 0.03, z: 5.7}
  m_Children: []
  m_Father: {fileID: 0}
--- !u!33 &402
MeshFilter:
  m_GameObject: {fileID: 400}
  m_Mesh: {fileID: 10206, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &403
MeshRenderer:
  m_GameObject: {fileID: 400}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${G.dallage}, type: 2}
--- !u!43 &899042251
Mesh:
  m_Name: Zone Marvel · chemin d'approche
  m_SubMeshes:
  - serializedVersion: 2
    firstByte: 0
    indexCount: 180
    topology: 0
    baseVertex: 0
    firstVertex: 0
    vertexCount: 62
    localAABB:
      m_Center: {x: 24.753532, y: 0.07691746, z: -11.177547}
      m_Extent: {x: 1.7563848, y: 0.2830825, z: 3.5429063}
  m_IndexFormat: 0
  m_IndexBuffer: ${indexHex}
  m_VertexData:
    serializedVersion: 3
    m_VertexCount: 62
    m_Channels:
    - stream: 0
      offset: 0
      format: 0
      dimension: 3
    - stream: 0
      offset: 12
      format: 0
      dimension: 3
    - stream: 0
      offset: 0
      format: 0
      dimension: 0
    - stream: 0
      offset: 0
      format: 0
      dimension: 0
    - stream: 0
      offset: 0
      format: 0
      dimension: 4
    m_DataSize: ${62 * 24}
    _typelessdata: ${vertexHex}
  m_LocalAABB:
    m_Center: {x: 24.753532, y: 0.07691746, z: -11.177547}
    m_Extent: {x: 1.7563848, y: 0.2830825, z: 3.5429063}
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    {
      path: "Assets/Materials/BoutonPancarte.mat",
      content: mat("BoutonPancarte", "{r: 0.22, g: 0.33, b: 0.27, a: 1}"),
    },
    {
      path: "Assets/Materials/BoutonPancarte.mat.meta",
      content: meta(G.bouton),
    },
    {
      path: "Assets/Materials/CheminApproche.mat",
      content: mat("CheminApproche", "{r: 0.55, g: 0.4, b: 0.26, a: 1}"),
    },
    {
      path: "Assets/Materials/CheminApproche.mat.meta",
      content: meta(G.chemin),
    },
    {
      path: "Assets/Materials/BoisPancarte.mat",
      content: mat("BoisPancarte", "{r: 0.4, g: 0.26, b: 0.18, a: 1}"),
    },
    {
      path: "Assets/Materials/BoisPancarte.mat.meta",
      content: meta(G.bois),
    },
    {
      path: "Assets/Materials/Zone MarvelDallage.mat",
      content: mat("Zone MarvelDallage", "{r: 0.65, g: 0.59, b: 0.53, a: 1}"),
    },
    {
      path: "Assets/Materials/Zone MarvelDallage.mat.meta",
      content: meta(G.dallage),
    },
  ]));
  const bouton = imported.scene.objects.find((o) => o.name === "Bouton GitHub");
  check("ADR-0056 bouton : _Color sRGB {0.22,0.33,0.27} -> vert foncé #385445 (pas #819b8e délavé ADR-0054)",
    bouton?.color === "#385445" && !bouton?.material.unresolved,
    JSON.stringify({ color: bouton?.color, material: bouton?.material }));
  const chemin = imported.scene.objects.find(
    (o) => o.name === "Zone Marvel · chemin d'approche",
  );
  check("ADR-0054 chemin Marvel : mesh embarqué décodé (60 triangles, bounds réels, transform identité)",
    chemin?.meshAsset?.triangleCount === 60
    && near(chemin?.meshAsset?.boundsMin[0] ?? 0, min[0], 1e-3)
    && near(chemin?.meshAsset?.boundsMax[2] ?? 0, max[2], 1e-3)
    && chemin?.pos[0] === 0 && chemin?.scale[0] === 1
    && !chemin?.meshAsset?.unresolved,
    JSON.stringify(chemin?.meshAsset));
  check("ADR-0056 chemin Marvel : couleur CheminApproche sRGB {0.55,0.4,0.26} -> sable/brun #8c6642",
    chemin?.color === "#8c6642", chemin?.color);
  const poteau = imported.scene.objects.find((o) => o.name === "Poteau pancarte");
  const dallage = imported.scene.objects.find(
    (o) => o.name === "Zone Marvel · dallage",
  );
  check("ADR-0056 supports/cercles : BoisPancarte brun #66422e, dallage granite #a69687 (pas tan/quasi blanc)",
    poteau?.color === "#66422e" && dallage?.color === "#a69687",
    JSON.stringify({ poteau: poteau?.color, dallage: dallage?.color }));
  check("ADR-0054 rapport : mesh embarqué décodé nommé",
    imported.warnings.some((w) => w.includes("Embarqués décodés")
      && w.includes("chemin d'approche")),
    JSON.stringify(imported.warnings));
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
  const meshAssetFile = files.find(
    (f) => f.path === "Assets/Meshes/Zone Marvel · chemin d'approche.asset",
  );
  const meshMeta = files.find(
    (f) => f.path === "Assets/Meshes/Zone Marvel · chemin d'approche.asset.meta",
  );
  const sceneFile = files.find((f) => f.path.endsWith(".unity"));
  check("ADR-0054 export : mesh embarqué réémis en .asset + .meta GUID, référencé par la scène",
    Boolean(meshAssetFile) && Boolean(meshMeta)
    && Boolean(chemin?.meshAsset?.sourceGuid)
    && Boolean(sceneFile?.content.includes(
      `guid: ${chemin?.meshAsset?.sourceGuid}`,
    )),
    JSON.stringify(files.map((f) => f.path)));
  // .mat régénéré (matériau édité, provenance effacée) : couleur
  // réécrite en sRGB Unity (hex/255), aller-retour exact.
  const edited = structuredClone(imported.scene);
  const editedBouton = edited.objects.find((o) => o.name === "Bouton GitHub");
  if (editedBouton) {
    editedBouton.material = {
      ...editedBouton.material, sourceMaterialGuid: "",
    };
  }
  const editedFiles = buildUnityExport(edited, {});
  const regenerated = editedFiles.find(
    (f) => f.path.endsWith(".mat") && /Bouton/.test(f.path),
  ) ?? editedFiles.find((f) => f.path.endsWith(".mat"));
  const regeneratedText = regenerated?.content
    ?? (regenerated?.binary
      ? new TextDecoder().decode(regenerated.binary) : "");
  check("ADR-0056 export .mat régénéré : _Color sRGB ~{0.22, 0.33, 0.27}",
    /_Color: \{r: 0\.2[12]\d*, g: 0\.3[23]\d*, b: 0\.2[67]\d*, a: 1/.test(regeneratedText),
    `${regenerated?.path} :: ${regeneratedText.slice(0, 1200)}`);
}

// ---- ADR-0055 : overrides matériau de modèle sans table fileID,
// couleurs de sommets, logo texturé ----
// Valeurs réelles vallée (2026-12-29) : IronMan.fbx.meta
// internalIDToNameTable vide, 6 overrides m_Materials d'instance
// (5× IronManVertexColor shader Nicovers06/VertexColorLit entrée
// COLOR, 1× MarvelStudios _MainTex iron-man-0.png) tous jetés :
// statue/socles gris #cccccc, logo sans image. Géométries FBX avec
// LayerElementColor (granite ~0,56/0,55/0,52), diffuse gris.
{
  const G = {
    model: "4319db320b25b90b4adc26984fcf0895",
    vertexMat: "e203000de56b2ba49ac55dfc746df8d5",
    logoMat: "ce54f95e48f3dad12a54dee9acf55599",
    logoTex: "4f25fdd8a7b256e44b4cdb75089ad243",
    shader: "bb29cb3842130f245af08b9d75c219ae",
  };
  const geo = (id: number, name: string, colors: string) => `  Geometry: ${id}, "Geometry::${name}", "Mesh" {
    Vertices: *9 {
      a: 0,0,0, 1,0,0, 0,1,0
    }
    PolygonVertexIndex: *3 {
      a: 0,1,-3
    }
    LayerElementColor: 0 {
      MappingInformationType: "ByPolygonVertex"
      ReferenceInformationType: "Direct"
      Colors: *12 {
        a: ${colors}
      }
    }
  }
`;
  const fbx = `FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",100
  }
}
Objects:  {
${geo(1001, "Statue", "0.561,0.545,0.522,1, 0.612,0.592,0.569,1, 0.5,0.48,0.45,1")}${geo(1002, "Logo", "1,1,1,1, 1,1,1,1, 1,1,1,1")}${geo(1003, "Socle", "0.522,0.494,0.459,1, 0.549,0.522,0.486,1, 0.46,0.44,0.41,1")}  Material: 3001, "Material::Pierre · statue", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.8,0.8,0.8
    }
  }
  Material: 3002, "Material::Marvel Studios · impression", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.8,0.8,0.8
    }
  }
  Material: 3003, "Material::Pierre · socle", "" {
    Properties70:  {
      P: "DiffuseColor", "Color", "", "A",0.8,0.8,0.8
    }
  }
  Model: 2001, "Model::Iron Man · statue en granit", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
    }
  }
  Model: 2002, "Model::Logo Marvel Studios", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,-1,0
    }
  }
  Model: 2003, "Model::Socle · assise 1", "Mesh" {
    Properties70:  {
      P: "Lcl Translation", "Lcl Translation", "", "A",0,-2,0
    }
  }
}
Connections:  {
  C: "OO",1001,2001
  C: "OO",3001,2001
  C: "OO",1002,2002
  C: "OO",3002,2002
  C: "OO",1003,2003
  C: "OO",3003,2003
  C: "OO",2001,0
  C: "OO",2002,0
  C: "OO",2003,0
}
`;
  const matMod = (fileId: number, matGuid: string) => `    - target: {fileID: ${fileId}, guid: ${G.model}, type: 3}
      propertyPath: m_Materials.Array.data[0]
      value: 
      objectReference: {fileID: 2100000, guid: ${matGuid}, type: 2}
`;
  const scene = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
${instance(9001, G.model, 0,
    rootMods(919132149155446097, 400000, G.model, "Iron Man", [20, 0, -10])
    + matMod(-7118454092329239666, G.vertexMat)
    + matMod(-5979441561932349678, G.logoMat)
    + matMod(-4386388836263544877, G.vertexMat))}`;
  const mat = (name: string, shaderGuid: string, mainTexGuid: string) => `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  m_Name: ${name}
  m_Shader: {fileID: 4800000, guid: ${shaderGuid}, type: 3}
  m_SavedProperties:
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: ${mainTexGuid ? 2800000 : 0}${mainTexGuid ? `, guid: ${mainTexGuid}, type: 3` : ""}}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
    m_Colors:
    - _Color: {r: 1, g: 1, b: 1, a: 1}
`;
  const imported = await importProjectZip(await zipOf([
    { path: "Assets/Scenes/Test.unity", content: scene },
    { path: "Assets/Models/IronMan.fbx", content: fbx },
    {
      path: "Assets/Models/IronMan.fbx.meta",
      content: meta(G.model, "ModelImporter:\n  internalIDToNameTable: []\n"),
    },
    {
      path: "Assets/Materials/IronManVertexColor.mat",
      content: mat("IronManVertexColor", G.shader, ""),
    },
    {
      path: "Assets/Materials/IronManVertexColor.mat.meta",
      content: meta(G.vertexMat),
    },
    {
      path: "Assets/Materials/MarvelStudios.mat",
      content: mat("MarvelStudios", "0000000000000000f000000000000000", G.logoTex),
    },
    {
      path: "Assets/Materials/MarvelStudios.mat.meta",
      content: meta(G.logoMat),
    },
    { path: "Assets/Textures/iron-man-0.png", content: "PNG" },
    { path: "Assets/Textures/iron-man-0.png.meta", content: meta(G.logoTex) },
    {
      path: "Assets/Shaders/VertexColorLit.shader",
      content: 'Shader "Nicovers06/VertexColorLit"\n{\n  SubShader {\n    CGPROGRAM\n    struct Input { float2 uv_MainTex; float4 color : COLOR; };\n    ENDCG\n  }\n}\n',
    },
    {
      path: "Assets/Shaders/VertexColorLit.shader.meta",
      content: meta(G.shader),
    },
  ]));
  const statue = imported.scene.objects.find(
    (o) => o.name === "Iron Man · statue en granit",
  );
  const logo = imported.scene.objects.find(
    (o) => o.name === "Logo Marvel Studios",
  );
  const socle = imported.scene.objects.find(
    (o) => o.name === "Socle · assise 1",
  );
  check("ADR-0055 logo : override MarvelStudios apparié par nom, texture iron-man-0.png",
    logo?.material.sourceMaterialName === "MarvelStudios"
    && logo?.material.textureName === "iron-man-0.png"
    && logo?.material.textureId === `imported:tex:${G.logoTex}`,
    JSON.stringify(logo?.material));
  check("ADR-0055 statue/socle : override IronManVertexColor (reste), vertexColors actif",
    statue?.material.sourceMaterialName === "IronManVertexColor"
    && statue?.material.vertexColors === true
    && socle?.material.sourceMaterialName === "IronManVertexColor"
    && socle?.material.vertexColors === true,
    JSON.stringify({
      statue: statue?.material.sourceMaterialName,
      socle: socle?.material.sourceMaterialName,
    }));
  const statueAsset = imported.assets.find(
    (a) => a.kind === "mesh" && a.id === statue?.meshAsset?.assetId,
  );
  const statueColors = statueAsset?.colors
    ? new Float32Array(statueAsset.colors) : null;
  check("ADR-0055 couleurs de sommets FBX persistées (granite 0,561/0,545/0,522)",
    Boolean(statueColors)
    && [...(statueColors ?? [])].some((v) => near(v, 0.561, 1e-3))
    && [...(statueColors ?? [])].some((v) => near(v, 0.612, 1e-3)),
    JSON.stringify(statueColors && [...statueColors].slice(0, 9)));
}

if (failed) {
  console.error("test-import-placement : ÉCHECS");
  process.exit(1);
}
console.log("test-import-placement : tout est vert");
