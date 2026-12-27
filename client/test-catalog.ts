// Test du catalogue élargi (prêts à poser + composants sur tout objet) :
//
//   bun client/test-catalog.ts
//
// Vérifie : chaque objet prêt à poser se crée avec ses composants
// préconfigurés, chaque composant du catalogue s'ajoute à un cube avec
// ses réglages, l'export .unity contient un placeholder documenté par
// composant actif (réglages reportés), les validations associées se
// déclenchent, et un ancien JSON sans les nouveaux champs se charge
// (rétrocompatibilité projets/rooms/prefabs).
import {
  ALL_KINDS, READY_TO_PLACE_GROUPS, SDK_PREFABS, VRC_COMPONENT_CATALOG,
  applyVrcSettings, buildUnityExport, defaultScene, findSpawnObject,
  isVrcComponentEnabled, isVrcWorldObject, makeObject, makeReadyObjects,
  makeSdkPrefabObjects, parseSceneJson,
  sdkPrefabById, setVrcComponentEnabled, validateVRChat,
  vrcBudgets, type SceneData,
} from "./src/model";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// 1. Chaque prêt à poser se crée, nommé, avec au moins son intention.
const scene: SceneData = defaultScene("Catalogue");
const readyKinds = READY_TO_PLACE_GROUPS.flatMap((g) => g.kinds);
check("42 objets prêts à poser dans les groupes du menu", readyKinds.length === 42,
  `${readyKinds.length}`);
for (const kind of readyKinds) {
  const obj = makeObject(kind, scene);
  scene.objects.push(obj);
  check(`création ${kind}`, Boolean(obj.name) && obj.kind === kind, obj.name);
}
check("tous les kinds du catalogue sont créables",
  ALL_KINDS.every((k) => makeObject(k, scene).kind === k), `${ALL_KINDS.length} kinds`);
const byKind = (k: string) => scene.objects.find((o) => o.kind === k);
check("pickupProp : Pickup + Object Sync + Rigidbody + layer Pickup",
  Boolean(byKind("pickupProp")?.vrc.pickup.enabled && byKind("pickupProp")?.vrc.objectSync
    && byKind("pickupProp")?.rigidbody.enabled && byKind("pickupProp")?.layer === "Pickup"));
check("teleportPad : trigger + Udon Behaviour",
  Boolean(byKind("teleportPad")?.isTrigger && byKind("teleportPad")?.vrc.udonBehaviour));
check("sofa/bed : VRC Station", Boolean(byKind("sofa")?.vrc.station && byKind("bed")?.vrc.station));
check("urlInputPanel : Canvas + UI Shape + Url Input Field",
  Boolean(byKind("urlInputPanel")?.vrc.canvas && byKind("urlInputPanel")?.vrc.uiShape
    && byKind("urlInputPanel")?.vrc.urlInputField));
check("placementZoneBox : Placement Zone activée",
  Boolean(byKind("placementZoneBox")?.vrc.placementZone.enabled));
check("decorativeLight : lumière ponctuelle réglée",
  (byKind("decorativeLight")?.light.range ?? 0) > 0);

// 1b. UI : hiérarchie Canvas > élément respectée à la création.
const uiScene: SceneData = { name: "UI", objects: [], scripts: [] };
const buttonObjs = makeReadyObjects("uiButton", uiScene);
check("uiButton : Canvas parent + bouton enfant",
  buttonObjs.length === 2
  && buttonObjs[0]?.kind === "uiCanvas"
  && buttonObjs[1]?.kind === "uiButton"
  && buttonObjs[1]?.parentId === buttonObjs[0]?.id);
check("uiButton : Canvas avec UI Shape + Graphic Raycaster, bouton interactable",
  Boolean(buttonObjs[0]?.vrc.canvas && buttonObjs[0]?.vrc.uiShape
    && buttonObjs[0]?.vrc.graphicRaycaster && buttonObjs[1]?.vrc.uiButton.enabled
    && buttonObjs[1]?.vrc.uiButton.interactable));
uiScene.objects.push(...buttonObjs);
const panelObjs = makeReadyObjects("uiPanel", uiScene);
check("uiPanel : panneau Canvas + titre + bouton enfants",
  panelObjs.length === 3 && panelObjs[1]?.parentId === panelObjs[0]?.id
  && panelObjs[2]?.parentId === panelObjs[0]?.id);
uiScene.objects.push(...panelObjs);
const canvasId = buttonObjs[0]?.id ?? null;
const sliderObjs = makeReadyObjects("uiSlider", uiScene, canvasId);
check("uiSlider sous un Canvas existant : pas de second Canvas",
  sliderObjs.length === 1 && sliderObjs[0]?.parentId === canvasId);
uiScene.objects.push(...sliderObjs);
const uiMessages = validateVRChat(uiScene, "pc").map((i) => i.message).join("\n");
check("UI valide : aucun avertissement Canvas/élément",
  !uiMessages.includes("sans VRC UI Shape") && !uiMessages.includes("hors Canvas"));
const orphanUi: SceneData = { name: "OrphanUI", objects: [], scripts: [] };
const loneButton = makeObject("uiButton", orphanUi);
const loneCanvas = makeObject("uiCanvas", orphanUi);
loneCanvas.vrc.uiShape = false;
orphanUi.objects.push(loneButton, loneCanvas);
const orphanMessages = validateVRChat(orphanUi, "pc").map((i) => i.message).join("\n");
check("validation : bouton hors Canvas", orphanMessages.includes("Button UI hors Canvas"));
check("validation : Canvas sans VRC UI Shape", orphanMessages.includes("sans VRC UI Shape"));

// 2. Chaque composant du catalogue s'ajoute à un cube, avec réglages.
check("42 composants au catalogue", VRC_COMPONENT_CATALOG.length === 42,
  `${VRC_COMPONENT_CATALOG.length}`);
const cubeScene: SceneData = { name: "Composants", objects: [], scripts: [] };
const cube = makeObject("cube", cubeScene);
cubeScene.objects.push(cube);
let vrc = cube.vrc;
for (const spec of VRC_COMPONENT_CATALOG) {
  const settings: Record<string, unknown> = {};
  for (const field of spec.fields) {
    settings[field.key] = field.type === "number" ? (field.min ?? 0) + 1
      : field.type === "boolean" ? true
      : field.type === "select" ? (field.options?.[0] ?? "")
      : `valeur-${field.key}`;
  }
  vrc = applyVrcSettings(vrc, spec.key, settings);
  check(`composant ${spec.key} sur un cube`, isVrcComponentEnabled(vrc, spec.key));
}
cube.vrc = vrc;
// Réglages précis reportés tels quels.
cube.vrc = applyVrcSettings(cube.vrc, "objectPool", { poolSize: 12 });
cube.vrc = applyVrcSettings(cube.vrc, "contactReceiver", { radius: 1.5, tags: "Hand, Head" });
cube.vrc = applyVrcSettings(cube.vrc, "textMeshPro", { text: "Bonjour VRChat" });
check("réglages appliqués (poolSize, tags, texte)",
  cube.vrc.objectPool.poolSize === 12
  && cube.vrc.contactReceiver.tags === "Hand, Head"
  && cube.vrc.textMeshPro.text === "Bonjour VRChat");
let rejected = false;
try { applyVrcSettings(cube.vrc, "objectPool", { inconnu: 1 }); } catch { rejected = true; }
check("réglage inconnu refusé en français", rejected);
cube.vrc = setVrcComponentEnabled(cube.vrc, "objectPool", false);
check("retrait conserve les réglages",
  !cube.vrc.objectPool.enabled && cube.vrc.objectPool.poolSize === 12);
cube.vrc = setVrcComponentEnabled(cube.vrc, "objectPool", true);

// 3. Export : un placeholder par composant actif, réglages reportés.
const files = buildUnityExport(cubeScene);
const unity = files.find((file) => file.path.endsWith(".unity"))?.content ?? "";
for (const spec of VRC_COMPONENT_CATALOG) {
  check(`export placeholder ${spec.key}`,
    unity.includes(`PLACEHOLDER VRChat : ${spec.exportName.split(" (")[0]}`));
}
check("export : poolSize reporté", unity.includes("poolSize: 12"));
check("export : tags reportés", unity.includes('tags: "Hand, Head"'));
check("export : texte reporté", unity.includes('text: "Bonjour VRChat"'));
const readme = files.find((file) => file.path === "README-VRChat.md")?.content ?? "";
check("README : placeholders du catalogue documentés",
  readme.includes("Object Pool") && readme.includes("PhysBones"));

// Export de la scène complète des prêts à poser : pas de fileID en double.
const sceneFiles = buildUnityExport(scene);
const sceneUnity = sceneFiles.find((file) => file.path.endsWith(".unity"))?.content ?? "";
const fileIds = [...sceneUnity.matchAll(/^--- !u!\d+ &(\d+)$/gm)].map((m) => m[1]);
check("export prêts à poser : fileID uniques",
  new Set(fileIds).size === fileIds.length, `${fileIds.length} documents`);
check("export : lumière décorative en Light type Point",
  sceneUnity.includes("Light:") && sceneUnity.includes("m_Type: 2"));

// 4. Validations + budgets des nouveaux composants.
const budgets = vrcBudgets(cubeScene);
check("budgets : physBones/contacts/objectSyncs/udon comptés",
  budgets.physBones === 2 && budgets.contacts === 2
  && budgets.objectSyncs === 1 && budgets.udonBehaviours === 1,
  JSON.stringify(budgets));
const badScene: SceneData = { name: "Bad", objects: [], scripts: [] };
const pad = makeObject("teleportPad", badScene);
const orphan = makeObject("cube", badScene);
orphan.vrc = applyVrcSettings(orphan.vrc, "enablePersistence", {});
orphan.vrc = applyVrcSettings(orphan.vrc, "urlInputField", {});
orphan.vrc = applyVrcSettings(orphan.vrc, "contactSender", { tags: "" });
badScene.objects.push(pad, orphan);
const messages = validateVRChat(badScene, "pc").map((i) => i.message).join("\n");
check("validation : teleport pad sans destination", messages.includes("Teleport Pad sans Teleport Destination"));
check("validation : persistance hors PlayerObject", messages.includes("Enable Persistence hors PlayerObject"));
check("validation : url input sans canvas", messages.includes("Url Input Field sans Canvas"));
check("validation : contact sans tag", messages.includes("sans Collision Tag"));

// 5. Rétrocompatibilité : ancien JSON (avant catalogue) sans nouveaux champs.
const legacy = JSON.stringify({
  name: "AncienneMap",
  objects: [{
    id: "go-legacy", name: "Cube", parentId: null, active: true, kind: "cube",
    pos: [0, 0.5, 0], rot: [0, 0, 0], scale: [1, 1, 1], color: "#c8ccd4",
    roughness: 0.6, metalness: 0, collider: "box", isTrigger: false,
    rigidbody: { enabled: false, mass: 1, gravity: true, kinematic: false },
    tag: "Untagged", layer: "Default",
    light: { intensity: 1, range: 10, angle: 30, color: "#ffffff" },
    cameraFov: 60, scriptId: null,
    vrc: {
      sceneDescriptor: { enabled: false, capacity: 16, respawnHeight: -10 },
      objectSync: true,
      pickup: { enabled: true, proximity: 0.3, orientation: "Grip" },
      station: false, mirror: false, videoPlayer: false, portalMarker: false,
      audioSource: false, spatialAudio: false, avatarPedestal: false,
      uiShape: false, udonBehaviour: false,
    },
  }],
  scripts: [],
});
const loaded = parseSceneJson(legacy);
const loadedCube = loaded.objects[0];
check("ancien JSON : anciens réglages conservés",
  Boolean(loadedCube?.vrc.objectSync && loadedCube.vrc.pickup.proximity === 0.3
    && loadedCube.vrc.pickup.orientation === "Grip"));
check("ancien JSON : nouveaux composants aux défauts",
  Boolean(loadedCube && !loadedCube.vrc.objectPool.enabled
    && loadedCube.vrc.objectPool.poolSize === 8
    && !loadedCube.vrc.physBone.enabled
    && loadedCube.vrc.placementZone.portals === "BlockHere"));
check("ancien JSON : export sans erreur",
  buildUnityExport(loaded).some((file) => file.path.endsWith(".unity")));

// 6. Prefabs officiels du SDK VRChat Worlds (Packages > VRChat SDK -
// Worlds > Prefabs) : 9 fichiers réels, instances marquées sdkPrefabId,
// composants préconfigurés, export référencé vers com.vrchat.worlds.
check("9 prefabs SDK officiels au catalogue", SDK_PREFABS.length === 9,
  SDK_PREFABS.map((pf) => pf.fileName).join(", "));
check("chemins package com.vrchat.worlds",
  SDK_PREFABS.every((pf) => pf.packagePath.startsWith(
    "Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/")));
const sdkScene: SceneData = { name: "SdkPrefabs", objects: [], scripts: [] };
for (const pf of SDK_PREFABS) {
  const objs = makeSdkPrefabObjects(pf.id, sdkScene);
  const root = objs[0];
  check(`instanciation prefab SDK ${pf.id}`,
    Boolean(root && root.sdkPrefabId === pf.id && root.name === pf.rootName), root?.name);
  sdkScene.objects.push(...objs);
}
const sdkRoot = (id: string) => sdkScene.objects.find((o) => o.sdkPrefabId === id);
check("VRCWorld : Scene Descriptor + racine + spawn",
  Boolean(sdkRoot("vrcWorld")?.vrc.sceneDescriptor.enabled
    && sdkRoot("vrcWorld")?.parentId === null && sdkRoot("vrcWorld")?.kind === "spawn"));
check("VRCMirror : Mirror + layer MirrorReflection",
  Boolean(sdkRoot("vrcMirror")?.vrc.mirror && sdkRoot("vrcMirror")?.layer === "MirrorReflection"));
check("UdonSyncPlayer AVPro/Unity : Video + Canvas/UI Shape/Url Input/Udon",
  ["udonSyncPlayerAvPro", "udonSyncPlayerUnity"].every((id) => {
    const o = sdkRoot(id);
    return Boolean(o?.vrc.videoPlayer && o.vrc.canvas && o.vrc.uiShape
      && o.vrc.urlInputField && o.vrc.udonBehaviour);
  }));
check("AvatarPedestal / VRCChair3 / VRCPortalMarker : composants du SDK",
  Boolean(sdkRoot("avatarPedestal")?.vrc.avatarPedestal
    && sdkRoot("vrcChair3")?.vrc.station
    && sdkRoot("vrcPortalMarker")?.vrc.portalMarker
    && sdkRoot("vrcPortalMarker")?.parentId === null));
check("SimplePenSystem : Pickup + Object Sync + Rigidbody + Udon",
  Boolean(sdkRoot("simplePenSystem")?.vrc.pickup.enabled
    && sdkRoot("simplePenSystem")?.vrc.objectSync
    && sdkRoot("simplePenSystem")?.rigidbody.enabled
    && sdkRoot("simplePenSystem")?.vrc.udonBehaviour));
const varSync = sdkRoot("udonVariableSync");
check("Udon Variable Sync : Canvas UI Shape + titre/bouton enfants",
  Boolean(varSync?.vrc.canvas && varSync.vrc.uiShape && varSync.vrc.udonBehaviour
    && sdkScene.objects.filter((o) => o.parentId === varSync.id).length === 2));
// RootOnly : un parent demandé est ignoré (racine obligatoire).
const parentCube = makeObject("cube", sdkScene);
sdkScene.objects.push(parentCube);
const portalChild = makeSdkPrefabObjects("vrcPortalMarker", sdkScene, parentCube.id)[0];
check("VRCPortalMarker forcé à la racine même avec parent demandé",
  portalChild?.parentId === null && portalChild.name === "VRCPortalMarker (2)");
// Export : placeholder + README référencent le prefab d'origine.
const sdkFiles = buildUnityExport(sdkScene);
const sdkUnity = sdkFiles.find((file) => file.path.endsWith(".unity"))?.content ?? "";
const sdkReadme = sdkFiles.find((file) => file.path === "README-VRChat.md")?.content ?? "";
for (const pf of SDK_PREFABS) {
  check(`export référence prefab SDK ${pf.id}`,
    sdkUnity.includes(`PLACEHOLDER VRChat : Prefab SDK VRChat — ${pf.fileName}`)
    && sdkUnity.includes(pf.packagePath) && sdkReadme.includes(pf.packagePath));
}
check("README : section Prefabs SDK + non-copie du package",
  sdkReadme.includes("## Prefabs SDK VRChat instanciés")
  && sdkReadme.includes("ne sont **pas copiés**"));
// Validations SDK : portail reparenté, double VRCWorld, id inconnu,
// pas d'avertissement Udon sans script pour les programmes du prefab.
const sdkMessages = validateVRChat(sdkScene, "pc").map((i) => i.message).join("\n");
check("validation SDK : aucun avertissement Udon sans script (programmes du prefab)",
  !sdkMessages.includes("Udon Behaviour sans script"));
const badSdk: SceneData = { name: "BadSdk", objects: [], scripts: [] };
const badParent = makeObject("cube", badSdk);
const badPortal = makeSdkPrefabObjects("vrcPortalMarker", badSdk)[0];
if (badPortal) badPortal.parentId = badParent.id;
const world1 = makeSdkPrefabObjects("vrcWorld", badSdk)[0];
const world2 = makeSdkPrefabObjects("vrcWorld", badSdk)[0];
const unknown = makeObject("cube", badSdk);
unknown.sdkPrefabId = "prefabInventé";
badSdk.objects.push(badParent, ...(badPortal ? [badPortal] : []),
  ...(world1 ? [world1] : []), ...(world2 ? [world2] : []), unknown);
const badSdkMessages = validateVRChat(badSdk, "pc").map((i) => i.message).join("\n");
check("validation SDK : portail hors racine signalé",
  badSdkMessages.includes("doit rester à la racine"));
check("validation SDK : double VRCWorld signalé",
  badSdkMessages.includes("instances du prefab SDK VRCWorld"));
check("validation SDK : id inconnu signalé",
  badSdkMessages.includes("prefab SDK inconnu"));
// Rétrocompatibilité : sdkPrefabId survit au JSON (sauvegarde/room/undo).
const roundTrip = parseSceneJson(JSON.stringify(sdkScene));
check("sdkPrefabId conservé après aller-retour JSON",
  roundTrip.objects.filter((o) => sdkPrefabById(o.sdkPrefabId)).length === 9);

// 7. VRCWorld = Scene Descriptor + spawn (pas de Spawn Point séparé).
// Régression : un projet importé contenant VRCWorld + Spawn Point
// affichait « Aucun Spawn Point » + « Aucun VRC Scene Descriptor ».
{
  const errorsOf = (sc: SceneData) =>
    validateVRChat(sc, "pc").filter((i) => i.level === "error");
  const def = defaultScene("Base");
  const world = def.objects[0];
  check("scène de départ : VRCWorld en tête, descriptor + spawn, pas de Spawn Point séparé",
    Boolean(world && isVrcWorldObject(world) && world.sdkPrefabId === "vrcWorld"
      && world.kind === "spawn" && world.vrc.sceneDescriptor.enabled
      && !def.objects.some((o) => o.name === "Spawn Point")));
  check("scène de départ : aucune erreur de validation", errorsOf(def).length === 0,
    errorsOf(def).map((i) => i.message).join(" | "));
  const readyScene: SceneData = { name: "Ready", objects: [], scripts: [] };
  const readyParent = makeObject("cube", readyScene);
  readyScene.objects.push(readyParent);
  const readyWorld = makeReadyObjects("spawn", readyScene, readyParent.id)[0];
  check("prêt à poser spawn = VRCWorld à la racine (descriptor + prefab SDK)",
    Boolean(readyWorld && readyWorld.name === "VRCWorld" && readyWorld.parentId === null
      && readyWorld.sdkPrefabId === "vrcWorld" && readyWorld.vrc.sceneDescriptor.enabled));
  // Projet importé relu d'un JSON : VRCWorld sans descriptor actif
  // (GUID SDK perdu à l'import Unity) + enfant Spawn Point.
  const imported = parseSceneJson(JSON.stringify({
    name: "ProjetBaseMondeVRChat",
    objects: [
      { id: "w", name: "VRCWorld", parentId: null, active: true, kind: "empty",
        pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], color: "#ffffff",
        roughness: 0.6, metalness: 0, collider: "none", isTrigger: false,
        rigidbody: { enabled: false, mass: 1, gravity: true, kinematic: false },
        tag: "Untagged", layer: "Default",
        light: { intensity: 1, range: 10, angle: 30, color: "#ffffff" },
        cameraFov: 60, scriptId: null, vrc: {} },
      { id: "sp", name: "Spawn Point", parentId: "w", active: true, kind: "empty",
        pos: [0, 0, -2], rot: [0, 0, 0], scale: [1, 1, 1], color: "#ffffff",
        roughness: 0.6, metalness: 0, collider: "none", isTrigger: false,
        rigidbody: { enabled: false, mass: 1, gravity: true, kinematic: false },
        tag: "Untagged", layer: "Default",
        light: { intensity: 1, range: 10, angle: 30, color: "#ffffff" },
        cameraFov: 60, scriptId: null, vrc: {} },
    ],
    scripts: [],
  }));
  const importedWorld = imported.objects.find((o) => o.name === "VRCWorld");
  check("import JSON : VRCWorld reconnu descriptor + spawn, Spawn Point enfant repéré",
    Boolean(importedWorld?.sdkPrefabId === "vrcWorld" && importedWorld.kind === "spawn"
      && importedWorld.vrc.sceneDescriptor.enabled
      && findSpawnObject(imported)?.name === "Spawn Point"));
  check("import JSON : 0 erreur spawn/descriptor", errorsOf(imported).length === 0,
    errorsOf(imported).map((i) => i.message).join(" | "));
  // Même sans normalisation (scène en mémoire, descriptor désactivé) :
  const rawWorld = makeObject("empty", readyScene);
  rawWorld.name = "VRCWorld";
  const rawScene: SceneData = { name: "Raw", objects: [rawWorld], scripts: [] };
  check("VRCWorld seul (descriptor inhérent) : 0 erreur", errorsOf(rawScene).length === 0);
  const manual = makeObject("cube", readyScene);
  manual.vrc.sceneDescriptor.enabled = true;
  check("descriptor manuel seul : vaut spawn, 0 erreur",
    errorsOf({ name: "Manual", objects: [manual], scripts: [] }).length === 0);
  const emptyErrors = errorsOf({ name: "Vide", objects: [], scripts: [] });
  check("scène sans rien : une seule erreur VRCWorld actionnable",
    emptyErrors.length === 1
    && emptyErrors[0]!.message.includes("Aucun VRCWorld")
    && emptyErrors[0]!.message.includes("Project > Packages > VRChat SDK - Worlds > Prefabs")
    && !emptyErrors[0]!.message.includes("Aucun Spawn Point")
    && !emptyErrors[0]!.message.includes("Add Component"),
    emptyErrors.map((i) => i.message).join(" | "));
  const lone = makeObject("empty", readyScene);
  lone.name = "Spawn Point";
  const loneErrors = errorsOf({ name: "Lone", objects: [lone], scripts: [] });
  check("Spawn Point seul : erreur VRCWorld (il ne définit pas le monde)",
    loneErrors.length === 1 && loneErrors[0]!.message.includes("Aucun VRCWorld")
    && loneErrors[0]!.message.includes("seul ne définit pas le monde"));
  const defFiles = buildUnityExport(def);
  const defReadme = defFiles.find((file) => file.path === "README-VRChat.md")?.content ?? "";
  const defUnity = defFiles.find((file) => file.path.endsWith(".unity"))?.content ?? "";
  check("export : README = glisser le vrai VRCWorld, aucun Add Component descriptor",
    defReadme.includes("Glisse le prefab officiel **VRCWorld**")
    && defReadme.includes("n'ajoute pas de descriptor à la main")
    && !defReadme.includes("Add Component > **VRC Scene Descriptor**")
    && defUnity.includes("PLACEHOLDER VRChat : Prefab SDK VRChat — VRCWorld.prefab")
    && defUnity.includes("PLACEHOLDER VRChat : VRC_SceneDescriptor"));
}

if (failed) {
  console.error("\nÉCHECS dans le test du catalogue.");
  process.exit(1);
}
console.log("\nCatalogue OK : prêts à poser, composants, prefabs SDK, export, validations, rétrocompatibilité.");
