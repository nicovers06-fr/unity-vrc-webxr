// Test de la hiérarchie Unity-like (ADR-0033) :
//
//   bun client/test-hierarchy.ts
//
// Réordonner les frères (haut/bas), déposer sur un objet (parenter),
// déposer à la racine (déparenter), créer des groupes (Empty parent),
// transform monde préservé au reparentage, refus des boucles et des
// objets racine SDK, export .unity (m_Children/m_Father, ordre des
// frères). La sync multi de l'ordre est testée dans
// test-project-sync.ts, l'undo par les snapshots de scène (App.tsx).
import { buildUnityExport, defaultScene, makeObject, type SceneData } from "./src/model";
import {
  ancestorIds, createGroup, expandedWithAncestors,
  formatWorldPositionsDiagnostic, hierarchyDropTarget,
  hierarchyScrollDelta, localTransformPreservingWorld, meshWorldBounds,
  moveInHierarchy, siblingIndex, siblingsOf, worldMatrix, worldPosition,
} from "./src/hierarchy";
import { APP_VERSION, IMPORTER_VERSION } from "./src/importMeta";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const vecNear = (a: readonly number[], b: readonly number[], eps = 1e-6) =>
  a.length === b.length && a.every((v, i) => near(v, b[i] ?? NaN, eps));
const matNear = (a: number[], b: number[], eps = 1e-6) => vecNear(a, b, eps);
const rootNames = (s: SceneData) => siblingsOf(s, null).map((o) => o.name).join(",");

// Scène : A, B, C à la racine ; B tourné/décalé pour le transform monde.
const scene: SceneData = { name: "Hier", objects: [], scripts: [] };
const a = makeObject("cube", scene); a.name = "A"; a.pos = [0, 0.5, 0];
const b = makeObject("cube", scene); b.name = "B";
b.pos = [2, 1, 0]; b.rot = [0, 90, 0]; b.scale = [2, 2, 2];
const c = makeObject("sphere", scene); c.name = "C"; c.pos = [4, 0.5, 0];
scene.objects = [a, b, c];

// 1. Réordonner parmi les frères (haut/bas), sans toucher au transform.
const down = moveInHierarchy(scene, a.id, null, 2);
check("réordonner A en dernier", down.ok && rootNames(down.scene) === "B,C,A",
  down.ok ? rootNames(down.scene) : down.error);
check("réordonner ne touche pas au transform",
  down.ok && vecNear(down.object.pos, a.pos) && down.object.parentId === null);
const up = down.ok ? moveInHierarchy(down.scene, a.id, null, 0) : down;
check("réordonner A en premier", up.ok && rootNames(up.scene) === "A,B,C");
const noop = moveInHierarchy(scene, b.id, null, 1);
check("même parent + même index = scène inchangée (aucun undo)",
  noop.ok && noop.scene === scene);
const clamped = moveInHierarchy(scene, a.id, null, 99);
check("index borné en fin de frères", clamped.ok && rootNames(clamped.scene) === "B,C,A");

// 2. Déposer SUR un objet : parenter, transform monde préservé.
const worldBefore = worldMatrix(scene, c.id);
const into = moveInHierarchy(scene, c.id, b.id);
check("déposer C sur B : C devient enfant de B",
  into.ok && into.object.parentId === b.id && siblingIndex(into.scene, c.id) === 0);
check("reparentage : matrice monde identique",
  into.ok && matNear(worldMatrix(into.scene, c.id), worldBefore, 1e-9));
// B à [2,1,0], rotY 90, échelle 2 : C monde [4,.5,0] -> local [0,-.25,1]
// (échelle locale 0,5), rotation locale compensée -90 en Y.
check("reparentage : local recalculé (pos/échelle)",
  into.ok && vecNear(into.object.pos, [0, -0.25, 1], 1e-9)
  && vecNear(into.object.scale, [0.5, 0.5, 0.5], 1e-9),
  into.ok ? JSON.stringify([into.object.pos, into.object.scale]) : into.error);

// 3. Déposer à la racine : déparenter, monde préservé.
const out = into.ok ? moveInHierarchy(into.scene, c.id, null, 0) : into;
check("déparenter C à la racine en premier",
  out.ok && out.object.parentId === null && rootNames(out.scene) === "C,A,B",
  out.ok ? rootNames(out.scene) : out.error);
check("déparentage : matrice monde identique",
  out.ok && matNear(worldMatrix(out.scene, c.id), worldBefore, 1e-9)
  && vecNear(out.object.pos, [4, 0.5, 0], 1e-9));

// 4. Boucles et objets racine SDK refusés.
const loop = into.ok ? moveInHierarchy(into.scene, b.id, c.id) : into;
check("parenter dans son descendant refusé", !loop.ok && loop.error.includes("descendant"));
const self = moveInHierarchy(scene, a.id, a.id);
check("se parenter soi-même refusé", !self.ok);
const withSpawn = defaultScene("SpawnRoot");
const spawn = withSpawn.objects.find((o) => o.kind === "spawn");
const ground = withSpawn.objects.find((o) => o.name === "Ground");
const spawnInto = spawn && ground ? moveInHierarchy(withSpawn, spawn.id, ground.id) : null;
check("VRCWorld parenté refusé (racine SDK)", Boolean(spawnInto && !spawnInto.ok));
const spawnReorder = spawn ? moveInHierarchy(withSpawn, spawn.id, null, 3) : null;
check("VRCWorld réordonné à la racine accepté",
  Boolean(spawnReorder?.ok && siblingIndex(spawnReorder.scene, spawn?.id ?? "") === 3));

// 5. Cible de dépôt selon la hauteur dans la ligne.
check("dépôt haut de ligne = avant (frère)",
  hierarchyDropTarget(scene, c.id, b.id, 0.1)?.mode === "before"
  && hierarchyDropTarget(scene, c.id, b.id, 0.1)?.index === 1);
check("dépôt bas de ligne = après (frère)",
  hierarchyDropTarget(scene, a.id, b.id, 0.9)?.mode === "after"
  && hierarchyDropTarget(scene, a.id, b.id, 0.9)?.index === 1);
check("dépôt milieu de ligne = sur l'objet (enfant)",
  hierarchyDropTarget(scene, a.id, b.id, 0.5)?.mode === "into"
  && hierarchyDropTarget(scene, a.id, b.id, 0.5)?.parentId === b.id);
check("dépôt sur soi-même refusé", hierarchyDropTarget(scene, a.id, a.id, 0.5) === null);
check("dépôt sur un descendant refusé",
  into.ok && hierarchyDropTarget(into.scene, b.id, c.id, 0.5) === null
  && hierarchyDropTarget(into.scene, b.id, c.id, 0.1) === null);

// 6. Groupe (Empty parent) : un objet, puis plusieurs.
const grouped = createGroup(scene, [a.id]);
const groupObj = grouped.ok ? grouped.object : null;
const groupedA = grouped.ok ? grouped.scene.objects.find((o) => o.id === a.id) : null;
check("groupe d'un objet : Empty parent créé à sa place",
  Boolean(groupObj && groupObj.kind === "empty" && groupObj.name === "Group"
  && groupedA?.parentId === groupObj.id
  && grouped.ok && rootNames(grouped.scene) === "Group,B,C"),
  grouped.ok ? rootNames(grouped.scene) : grouped.error);
check("groupe d'un objet : monde préservé, local identité",
  Boolean(grouped.ok && matNear(worldMatrix(grouped.scene, a.id), worldMatrix(scene, a.id), 1e-9)
  && groupedA && vecNear(groupedA.pos, [0, 0, 0], 1e-9)));
const grouped2 = createGroup(scene, [a.id, c.id], "Mes objets");
check("groupe de deux objets : nom, ordre des frères, mondes préservés",
  grouped2.ok && grouped2.object.name === "Mes objets"
  && siblingsOf(grouped2.scene, grouped2.object.id).map((o) => o.name).join(",") === "A,C"
  && matNear(worldMatrix(grouped2.scene, a.id), worldMatrix(scene, a.id), 1e-9)
  && matNear(worldMatrix(grouped2.scene, c.id), worldMatrix(scene, c.id), 1e-9));
const groupedName = grouped.ok ? createGroup(grouped.scene, [b.id]) : grouped;
check("nom de groupe unique (Group (2))",
  groupedName.ok && groupedName.object.name === "Group (2)");
const groupSpawn = spawn ? createGroup(withSpawn, [spawn.id]) : null;
check("grouper le VRCWorld refusé", Boolean(groupSpawn && !groupSpawn.ok));

// 7. Transform local préservant le monde, parents imbriqués tournés.
const nested: SceneData = { name: "Nested", objects: [], scripts: [] };
const p1 = makeObject("empty", nested); p1.name = "P1";
p1.pos = [1, 2, 3]; p1.rot = [10, 20, 30]; p1.scale = [1.5, 1.5, 1.5];
const p2 = makeObject("empty", nested); p2.name = "P2"; p2.parentId = p1.id;
p2.pos = [0.5, -1, 2]; p2.rot = [-15, 45, 5]; p2.scale = [0.8, 0.8, 0.8];
const leaf = makeObject("cube", nested); leaf.name = "Leaf";
leaf.pos = [-3, 0.5, 4]; leaf.rot = [0, -30, 12];
nested.objects = [p1, p2, leaf];
const leafWorld = worldMatrix(nested, leaf.id);
const leafInto = moveInHierarchy(nested, leaf.id, p2.id);
check("parents imbriqués tournés/échelonnés : monde préservé",
  leafInto.ok && matNear(worldMatrix(leafInto.scene, leaf.id), leafWorld, 1e-9));
const backToRoot = leafInto.ok
  ? localTransformPreservingWorld(leafInto.scene, leaf.id, null) : null;
check("retour racine : pos/rot d'origine retrouvées",
  Boolean(backToRoot && vecNear(backToRoot.pos, leaf.pos, 1e-9)
  && vecNear(backToRoot.rot, leaf.rot, 1e-7)),
  backToRoot ? JSON.stringify(backToRoot) : "");

// 8. Export .unity : m_Father/m_Children et ordre des frères fidèles.
const exported = grouped2.ok ? buildUnityExport(grouped2.scene) : [];
const unity = exported.find((f) => f.path.endsWith(".unity"))?.content ?? "";
const fatherOf = (name: string): string => {
  const go = new RegExp(`m_Name: ${name}\\n`).exec(unity);
  if (!go) return "";
  const after = unity.slice(go.index);
  return /m_Father: \{fileID: (-?\d+)\}/.exec(after)?.[1] ?? "";
};
check("export : groupe à la racine, A/C enfants du groupe",
  fatherOf("Mes objets") === "0" && fatherOf("A") !== "0"
  && fatherOf("A") === fatherOf("C") && fatherOf("B") === "0",
  JSON.stringify([fatherOf("Mes objets"), fatherOf("A"), fatherOf("C"), fatherOf("B")]));

// 9. ADR-0048 : bounds MONDE de la géométrie rendue + diagnostic
// enrichi. Cas calculé à la main : racine rotY -180° (instance
// vallée), enfant local (1,2,3) échelle 2, bounds locales
// min(-0.5,0,-0.25) max(0.5,1,0.25) (centre local (0,0.5,0)).
// Monde nœud = Ry180·(1,2,3) = (-1,2,-3) ; centre monde =
// Ry180·((1,2,3)+2·(0,0.5,0)) = (-1,3,-3) ; bounds monde
// min(-2,2,-3.5) max(0,4,-2.5), taille (2,2,1), écart (0,1,0).
{
  const diag: SceneData = {
    name: "Diag", objects: [], scripts: [],
    importMeta: {
      importerVersion: IMPORTER_VERSION, fileName: "vallee.zip",
      scenePath: "Assets/Scenes/Main.unity", importedAt: 0,
    },
  };
  const root = makeObject("empty", diag); root.name = "Vallée (vallee.glb converti)";
  root.pos = [0, 0, 0]; root.rot = [0, -180, 0];
  const bench = makeObject("cube", diag); bench.name = "Banc · entrée";
  bench.parentId = root.id;
  bench.pos = [1, 2, 3]; bench.scale = [2, 2, 2];
  bench.meshAsset = {
    assetId: "mesh:abc:Banc", name: "Banc", sourcePath: "Assets/vallee.glb",
    sourceGuid: "abc", sourceFileId: 4300000,
    boundsMin: [-0.5, 0, -0.25], boundsMax: [0.5, 1, 0.25],
    triangleCount: 120,
  };
  // Pancarte : parent à l'origine tourné Rx-90 (miroir X glTFast),
  // enfant texte décalé — le centre monde doit suivre l'enfant.
  const sign = makeObject("empty", diag); sign.name = "Pancarte · Navigation";
  sign.parentId = root.id; sign.pos = [0, -0.2279, 0]; sign.rot = [-90, 0, 0];
  const label = makeObject("cube", diag); label.name = "Accueil";
  label.parentId = sign.id;
  label.pos = [10.2567, -7.282, 2.3882]; label.rot = [90, 0, 0];
  label.scale = [0.2861, 0.2861, 0.2861];
  label.meshAsset = {
    assetId: "mesh:abc:Accueil", name: "Accueil",
    sourcePath: "Assets/vallee.glb", sourceGuid: "abc",
    sourceFileId: 4300001,
    boundsMin: [-1, -0.2, 0], boundsMax: [1, 0.2, 0.05],
    triangleCount: 24,
  };
  diag.objects = [root, bench, sign, label];
  check("ADR-0048 : nœud banc monde (-1,2,-3) sous racine -180°",
    vecNear(worldPosition(diag, bench.id), [-1, 2, -3], 1e-9),
    JSON.stringify(worldPosition(diag, bench.id)));
  const bb = meshWorldBounds(diag, bench.id);
  check("ADR-0048 : bounds monde banc chiffrées (min/max/centre/taille/écart)",
    Boolean(bb
      && vecNear(bb.min, [-2, 2, -3.5], 1e-9)
      && vecNear(bb.max, [0, 4, -2.5], 1e-9)
      && vecNear(bb.center, [-1, 3, -3], 1e-9)
      && vecNear(bb.size, [2, 2, 1], 1e-9)
      && vecNear(bb.centerOffset, [0, 1, 0], 1e-9)
      && near(bb.centerOffsetLength, 1, 1e-9)),
    JSON.stringify(bb));
  check("ADR-0048 : sans mesh importé, bounds monde null",
    meshWorldBounds(diag, root.id) === null);
  // Enfant pancarte : monde nœud = (-10.2567, 2.1603, -7.282)
  // (ADR-0046) ; centre des bounds à 0.025·0.2861 ≈ 0.0072 du nœud
  // le long de l'avant local — petit écart, pas les 10 m du parent.
  const lb = meshWorldBounds(diag, label.id);
  check("ADR-0048 : pancarte enfant — centre monde près du nœud enfant, pas du parent origine",
    Boolean(lb
      && vecNear(worldPosition(diag, label.id), [-10.2567, 2.1603, -7.282], 1e-3)
      && lb.centerOffsetLength < 0.02
      && Math.abs(lb.center[0] + 10.2567) < 0.02),
    JSON.stringify(lb));
  const text = formatWorldPositionsDiagnostic(diag);
  check("ADR-0048 : diagnostic porte versions app/importeur + tampon scène",
    text.includes(`Éditeur v${APP_VERSION} · importeur zip v${IMPORTER_VERSION}`)
    && text.includes(`scène importée avec l'importeur v${IMPORTER_VERSION} depuis « vallee.zip »`),
    text.split("\n").slice(0, 3).join(" | "));
  const benchLine = text.split("\n").find((l) => l.includes("Banc · entrée")) ?? "";
  check("ADR-0048 : ligne banc = monde nœud + bounds monde + écart chiffrés",
    benchLine.includes("monde=(-1, 2, -3)")
    && benchLine.includes("boundsMonde=[(-2, 2, -3.5) .. (0, 4, -2.5)]")
    && benchLine.includes("centreMonde=(-1, 3, -3)")
    && benchLine.includes("écartCentreNœud=(0, 1, 0) |écart|=1")
    && benchLine.includes("mesh=« Banc »")
    && benchLine.includes("asset=mesh:abc:Banc"),
    benchLine);
}

// ---- ADR-0049 : sélection Scene -> Hierarchy (révélation) ----
// Enfant profond de modèle/prefab : tous les parents dépliés, scroll
// seulement si la ligne est hors zone visible, aucun saut sinon.
{
  const s: SceneData = { name: "Reveal", objects: [] };
  const root = makeObject("empty", s); root.name = "Modèle importé";
  const mid = makeObject("empty", s); mid.name = "Armature"; mid.parentId = root.id;
  const leaf = makeObject("cube", s); leaf.name = "Banc"; leaf.parentId = mid.id;
  const other = makeObject("empty", s); other.name = "Autre racine";
  s.objects.push(root, mid, leaf, other);
  check("ADR-0049 : ancêtres racine -> parent direct",
    JSON.stringify(ancestorIds(s, leaf.id)) === JSON.stringify([root.id, mid.id]));
  check("ADR-0049 : racine sans ancêtre, inconnu sans ancêtre",
    ancestorIds(s, root.id).length === 0 && ancestorIds(s, "absent").length === 0);
  // Cycle importé/room incohérent : tronqué, pas de boucle.
  const cycA = makeObject("empty", s); cycA.name = "CycleA";
  const cycB = makeObject("empty", s); cycB.name = "CycleB"; cycB.parentId = cycA.id;
  cycA.parentId = cycB.id;
  const cyc: SceneData = { name: "Cycle", objects: [cycA, cycB] };
  check("ADR-0049 : cycle de parenté tronqué proprement",
    ancestorIds(cyc, cycA.id).length === 1);
  const collapsed = new Set<string>([other.id]);
  const revealed = expandedWithAncestors(collapsed, ancestorIds(s, leaf.id));
  check("ADR-0049 : déplie tous les parents, ne replie rien d'autre",
    revealed.has(root.id) && revealed.has(mid.id) && revealed.has(other.id)
    && !collapsed.has(root.id));
  check("ADR-0049 : déjà déplié = même référence (aucun re-rendu)",
    expandedWithAncestors(revealed, [root.id, mid.id]) === revealed);
  // Scroll : vue 100..400, marge 4.
  check("ADR-0049 : ligne déjà visible = delta 0 (aucun saut)",
    hierarchyScrollDelta(150, 174, 100, 400) === 0
    && hierarchyScrollDelta(104, 128, 100, 400) === 0
    && hierarchyScrollDelta(372, 396, 100, 400) === 0);
  check("ADR-0049 : ligne au-dessus alignée en haut + marge",
    hierarchyScrollDelta(20, 44, 100, 400) === -84);
  check("ADR-0049 : ligne en dessous alignée en bas − marge",
    hierarchyScrollDelta(500, 524, 100, 400) === 128);
  check("ADR-0049 : ligne partiellement masquée en bas scrollée du minimum",
    hierarchyScrollDelta(390, 414, 100, 400) === 18);
  check("ADR-0049 : ligne plus haute que la vue alignée en haut",
    hierarchyScrollDelta(50, 500, 100, 400) === -54);
}

if (failed) {
  console.error("test-hierarchy : ÉCHECS ci-dessus");
  process.exit(1);
}
console.log("test-hierarchy : tout passe");
