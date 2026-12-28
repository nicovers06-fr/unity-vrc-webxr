// Test de la synchronisation fluide du projet remote (ops incrémentales)
// et de l'isolation solo/room au niveau du modèle :
//
//   bun client/test-project-sync.ts
//
// Vérifie : un drag ne diffuse que l'objet déplacé, création/suppression/
// meta convergent chez un second participant, et le projet solo n'est
// jamais touché par les ops d'une room (il n'utilise pas ce module).
import { defaultScene, makeObject } from "./src/model";
import { moveInHierarchy } from "./src/hierarchy";
import { applyProjectOps, diffProject, type ProjectState } from "./src/projectSync";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const solo: ProjectState = { scene: defaultScene("Projet Solo"), blueprintId: "wrld_solo", prefabs: [] };
const soloBefore = JSON.stringify(solo);

// Room A et participant B partent du même projet remote.
const roomA: ProjectState = { scene: defaultScene("Projet Room A"), blueprintId: "wrld_a", prefabs: [] };
let participantB: ProjectState = structuredClone(roomA);

// 1. Drag : un seul objet déplacé -> une seule op upsert.
const dragged = structuredClone(roomA);
const cube = dragged.scene.objects.find((o) => o.kind === "cube");
if (!cube) throw new Error("cube absent du modèle");
cube.pos = [3, 1.5, -2];
const dragOps = diffProject(roomA, dragged);
check("drag = 1 op upsertObject (pas de projet complet)",
  dragOps.length === 1 && dragOps[0]?.kind === "upsertObject",
  JSON.stringify(dragOps.map((o) => o.kind)));
participantB = applyProjectOps(participantB, dragOps);
check("participant B voit le déplacement (quasi temps réel)",
  participantB.scene.objects.find((o) => o.id === cube.id)?.pos.join(",") === "3,1.5,-2");

// 2. Création + suppression + meta (nom, blueprint, prefabs, scripts).
const edited = structuredClone(dragged);
const sphere = makeObject("sphere", edited.scene);
edited.scene.objects.push(sphere);
edited.scene.objects = edited.scene.objects.filter((o) => o.kind !== "mirror");
edited.scene.name = "Projet Room A v2";
edited.blueprintId = "wrld_a2";
edited.prefabs = [{ name: "SpherePrefab", data: sphere }];
edited.scene.scripts = [...(edited.scene.scripts ?? []),
  { id: "script-1", name: "RemoteScript", language: "udonsharp", source: "// remote" }];
const editOps = diffProject(dragged, edited);
check("édition mixte = upsert + delete + meta",
  editOps.some((o) => o.kind === "upsertObject")
  && editOps.some((o) => o.kind === "deleteObject")
  && editOps.some((o) => o.kind === "meta"),
  JSON.stringify(editOps.map((o) => o.kind)));
participantB = applyProjectOps(participantB, editOps);
check("participant B converge exactement sur le projet remote",
  JSON.stringify(participantB.scene.objects.map((o) => o.id).sort())
    === JSON.stringify(edited.scene.objects.map((o) => o.id).sort())
  && participantB.scene.name === "Projet Room A v2"
  && participantB.blueprintId === "wrld_a2"
  && participantB.prefabs.length === 1
  && (participantB.scene.scripts ?? []).some((sc) => sc.name === "RemoteScript"));

// 2bis. Réordonnancement Hierarchy pur (ADR-0033) : aucun objet ne
// change, seule une op order voyage, B voit le nouvel ordre des frères.
const reordered = structuredClone(edited);
const firstRoot = reordered.scene.objects.find((o) => o.parentId === null);
if (!firstRoot) throw new Error("aucun objet racine");
const moved = moveInHierarchy(reordered.scene, firstRoot.id, null, 99);
if (!moved.ok) throw new Error(moved.error);
reordered.scene = moved.scene;
const orderOps = diffProject(edited, reordered);
check("réordonnancement pur = 1 op order",
  orderOps.length === 1 && orderOps[0]?.kind === "order",
  JSON.stringify(orderOps.map((o) => o.kind)));
participantB = applyProjectOps(participantB, orderOps);
check("participant B voit le nouvel ordre des frères",
  JSON.stringify(participantB.scene.objects.map((o) => o.id))
    === JSON.stringify(reordered.scene.objects.map((o) => o.id)));

// 3. Aucun changement -> aucune op (pas de trafic d'écho).
check("état identique = 0 op", diffProject(edited, structuredClone(edited)).length === 0);

// 4. Room B indépendante : ses ops ne touchent ni A ni le solo.
const roomB: ProjectState = { scene: defaultScene("Projet Room B"), blueprintId: "", prefabs: [] };
const roomBEdited = structuredClone(roomB);
roomBEdited.scene.objects[0]!.name = "Caméra B";
const roomBOps = diffProject(roomB, roomBEdited);
check("room B : ops propres à B", roomBOps.length === 1);
check("projet solo jamais touché par les ops remote",
  JSON.stringify(solo) === soloBefore && solo.scene.name === "Projet Solo");
check("projet room A jamais touché par les ops de B (non appliquées)",
  edited.scene.name === "Projet Room A v2");

console.log(failed ? "TEST PROJECT SYNC : ÉCHEC" : "TEST PROJECT SYNC : OK (ops incrémentales, solo isolé)");
process.exit(failed ? 1 : 0);
