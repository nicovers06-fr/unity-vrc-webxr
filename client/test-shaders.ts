// Test des shaders Unity/VRChat :
//
//   bun client/test-shaders.ts
//
// Catalogue (Unity Built-in, VRChat/Mobile Quest, Skybox, Particules,
// UI/Sprites, custom ShaderLab), export .mat (fileID built-in vérifié,
// placeholder documenté sinon, vrai .shader custom), import zip
// (reconnaissance du shader), validations Quest et rétrocompatibilité
// des anciens projets sans bloc matériau.
import {
  buildUnityExport, defaultScene, makeObject, materialName, parseSceneJson,
  validateVRChat, zipFiles, type SceneData,
} from "./src/model";
import {
  SHADER_CATALOG, customShaderTemplate, normalizeCustomShaders, normalizeMaterial,
  shaderSpec, validateCustomShader,
} from "./src/shaders";
import { importProjectZip } from "./src/projectZip";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// 1. Catalogue complet et cohérent.
check("catalogue ≥ 28 shaders", SHADER_CATALOG.length >= 28, `${SHADER_CATALOG.length}`);
for (const name of [
  "Standard", "Unlit/Color", "Unlit/Texture", "Unlit/Transparent",
  "Skybox/Procedural", "Particles/Additive", "UI/Default", "Sprites/Default",
  "VRChat/Mobile/Standard Lite", "VRChat/Mobile/Diffuse", "VRChat/Mobile/Toon Lit",
  "VRChat/Mobile/Toon Standard", "VRChat/Mobile/MatCap Lit",
  "VRChat/Mobile/Worlds/Supersampled UI", "VRChat/Mobile/Particles/Additive",
]) {
  check(`catalogue contient ${name}`, SHADER_CATALOG.some((s) => s.name === name));
}
check("ids uniques", new Set(SHADER_CATALOG.map((s) => s.id)).size === SHADER_CATALOG.length);
check("tous les VRChat/Mobile sont Quest",
  SHADER_CATALOG.filter((s) => s.name.startsWith("VRChat/Mobile")).every((s) => s.platform === "quest"));
check("Standard fileID built-in 46", shaderSpec("standard").builtinFileId === 46);
check("Unlit/Color fileID built-in 10755", shaderSpec("unlit-color").builtinFileId === 10755);

// 2. Défauts + rétrocompatibilité.
const scene: SceneData = defaultScene("Shaders");
const cube = makeObject("cube", scene);
check("défaut Standard opaque", cube.material.shaderId === "standard" && cube.material.opacity === 1);
const zone = makeObject("respawnZone", scene);
check("zone translucide par défaut", zone.material.shaderId === "unlit-transparent" && zone.material.opacity === 0.22);
const old = parseSceneJson(JSON.stringify({
  name: "Ancien",
  objects: [{ id: "a", name: "Cube", kind: "cube", color: "#ff0000", roughness: 0.5, metalness: 0 }],
  scripts: [],
}));
check("ancien JSON sans matériau chargé", old.objects[0]?.material.shaderId === "standard");

// 3. Export .mat par famille de shader.
cube.material = normalizeMaterial({
  ...cube.material, shaderId: "vrc-standard-lite", opacity: 0.8,
  emissionColor: "#00ff00", emissionIntensity: 2, tilingX: 3, tilingY: 2,
}, "cube");
const unlit = makeObject("sphere", scene);
unlit.material = normalizeMaterial({ ...unlit.material, shaderId: "unlit-color" }, "sphere");
const custom = makeObject("capsule", scene);
custom.material = normalizeMaterial({
  ...custom.material, shaderId: "custom",
  customShaderName: "Custom/Glow",
  customShaderCode: 'Shader "Custom/Glow"\n{\n Properties { _Color ("Color", Color) = (1,1,1,1) }\n SubShader { Pass {} }\n}\n',
}, "capsule");
scene.objects.push(cube, unlit, custom);
const files = buildUnityExport(scene);
const matOf = (o: typeof cube) => files.find((f) => f.path === `Assets/Materials/${materialName(o)}.mat`)?.content ?? "";
const cubeMat = matOf(cube);
check("mat VRChat/Mobile : commentaire Shader visé", cubeMat.includes("# Shader visé : VRChat/Mobile/Standard Lite"));
check("mat VRChat/Mobile : marche à suivre Unity", cubeMat.includes("menu Shader > VRChat > Mobile > Standard Lite"));
check("mat : alpha/opacité reportée", cubeMat.includes("a: 0.8"));
check("mat : émission HDR reportée", cubeMat.includes("- _EmissionColor: {r: 0, g: 2, b: 0, a: 1}"));
check("mat : tiling reporté", cubeMat.includes("m_Scale: {x: 3, y: 2}"));
check("mat Unlit/Color : fileID built-in direct",
  matOf(unlit).includes("m_Shader: {fileID: 10755, guid: 0000000000000000f000000000000000, type: 0}"));
const shaderFile = files.find((f) => f.path === "Assets/Shaders/Glow.shader");
check("shader custom exporté en .shader", Boolean(shaderFile?.content.includes('Shader "Custom/Glow"')));
check("shader custom .meta présent", files.some((f) => f.path === "Assets/Shaders/Glow.shader.meta"));
check("mat custom référence le GUID du .shader",
  /m_Shader: \{fileID: 4800000, guid: [0-9a-f]{32}, type: 3\}/.test(matOf(custom)));
check("README explique les shaders", (files.find((f) => f.path === "README-VRChat.md")?.content ?? "")
  .includes("Shader visé"));

// 4. Validations Quest + custom invalide.
const questIssues = validateVRChat(scene, "quest");
check("Quest signale les shaders non VRChat/Mobile",
  questIssues.some((i) => i.message.includes("Shaders non Quest") && i.message.includes("Unlit/Color")));
const pcIssues = validateVRChat(scene, "pc");
check("PC ne signale pas les shaders Quest", !pcIssues.some((i) => i.message.includes("Shaders non Quest")));
const broken = normalizeMaterial({
  ...cube.material, shaderId: "custom", customShaderName: "Custom/X",
  customShaderCode: 'Shader "Custom/Y" {',
}, "cube");
check("ShaderLab invalide détecté", validateCustomShader(broken).length >= 2,
  validateCustomShader(broken).join(" | "));

// 5. Import zip : shader reconnu depuis les .mat (sans le JSON exact,
// pour prouver la relecture Unity), custom relu depuis son .shader.
const zip = zipFiles(files.filter((f) => !f.path.endsWith(".scene.json") && f.path !== "VRChatEditorProject.json"));
const imported = await importProjectZip(new Uint8Array(await zip.arrayBuffer()));
const byName = (n: string) => imported.scene.objects.find((o) => o.name === n);
check("import : VRChat/Mobile/Standard Lite reconnu",
  byName(cube.name)?.material.shaderId === "vrc-standard-lite",
  byName(cube.name)?.material.shaderId);
check("import : opacité relue", Math.abs((byName(cube.name)?.material.opacity ?? 0) - 0.8) < 0.01);
check("import : Unlit/Color reconnu par fileID",
  byName(unlit.name)?.material.shaderId === "unlit-color");
check("import : shader custom + code relus",
  byName(custom.name)?.material.shaderId === "custom"
  && (byName(custom.name)?.material.customShaderCode.includes('Shader "Custom/Glow"') ?? false));

// 6. Shader custom du PROJET (créé dans le clone VS Code) : exporté même
// inutilisé, relu en asset à l'import, JSON aller-retour.
{
  const projectScene: SceneData = {
    ...defaultScene("ProjetShaders"),
    customShaders: [{
      id: "shader-lave", name: "Custom/Lave",
      code: customShaderTemplate("Custom/Lave"),
    }],
  };
  const projectFiles = buildUnityExport(projectScene);
  const shaderFile = projectFiles.find((f) => f.path === "Assets/Shaders/Lave.shader");
  check("asset projet exporté même inutilisé",
    !!shaderFile && shaderFile.content.includes('Shader "Custom/Lave"'));
  check("asset projet .meta exporté",
    projectFiles.some((f) => f.path === "Assets/Shaders/Lave.shader.meta"));
  const roundTrip = parseSceneJson(JSON.stringify(projectScene));
  check("asset projet JSON aller-retour",
    roundTrip.customShaders?.length === 1
    && roundTrip.customShaders[0]?.name === "Custom/Lave");
  const zip2 = zipFiles(projectFiles.filter(
    (f) => !f.path.endsWith(".scene.json") && f.path !== "VRChatEditorProject.json"));
  const imported2 = await importProjectZip(new Uint8Array(await zip2.arrayBuffer()));
  check("asset projet relu depuis le zip Unity",
    (imported2.scene.customShaders ?? []).some((a) => a.name === "Custom/Lave"));
  check("normalizeCustomShaders déduplique par nom",
    normalizeCustomShaders([
      { id: "a", name: "Custom/X", code: customShaderTemplate("Custom/X") },
      { id: "b", name: "Custom/X", code: customShaderTemplate("Custom/X") },
      { name: 42 },
    ]).length === 1);
}

if (failed) process.exit(1);
console.log("Tous les tests shaders passent.");
