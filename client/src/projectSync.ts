// Synchronisation fluide du projet REMOTE (celui de la room) entre
// participants : diffusion incrémentale des changements (ops) en
// DataChannel P2P, throttlée côté émetteur (voir App.tsx), au lieu de
// renvoyer le projet complet à chaque édition. Le projet solo n'utilise
// jamais ce module : il n'est synchronisé avec personne.
//
// Une op est volontairement simple et idempotente (dernier écrivain
// gagne, comme le reste du multi) :
// - upsertObject : un GameObject créé ou modifié (Transform, matériau,
//   composants VRChat, script attaché…) ;
// - deleteObject : un GameObject supprimé ;
// - order : ordre complet des objets (réordonnancement Hierarchy,
//   ADR-0033 — un déplacement pur ne change aucun objet, sans cette
//   op les autres créateurs ne verraient pas le nouvel ordre) ;
// - meta : nom du projet, scripts, shaders custom du projet,
//   Blueprint ID, prefabs du projet.
// Le snapshot serveur de la room (projet complet) reste le filet de
// sécurité : arrivants tardifs, resynchronisation, persistance.
import type { CustomShaderAsset, GameObjectData, SceneData } from "./model";
import type { ScriptAsset } from "./udon";

export interface ProjectPrefab { name: string; data: GameObjectData }

export interface ProjectState {
  scene: SceneData;
  blueprintId: string;
  prefabs: ProjectPrefab[];
}

export type ProjectOp =
  | { kind: "upsertObject"; object: GameObjectData }
  | { kind: "deleteObject"; id: string }
  | { kind: "order"; ids: string[] }
  | {
      kind: "meta";
      name: string;
      scripts: ScriptAsset[];
      // Optionnel : un ancien client ne l'envoie pas (on garde alors les
      // shaders locaux) ; un client actuel envoie toujours la liste.
      customShaders?: CustomShaderAsset[];
      blueprintId: string;
      prefabs: ProjectPrefab[];
    };

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// Diff incrémental entre le dernier état synchronisé et l'état courant.
// Pendant un drag de gizmo, seul l'objet déplacé part sur le réseau
// (quelques centaines d'octets), pas la scène entière.
export function diffProject(prev: ProjectState, next: ProjectState): ProjectOp[] {
  const ops: ProjectOp[] = [];
  const prevById = new Map(prev.scene.objects.map((o) => [o.id, o]));
  const nextIds = new Set(next.scene.objects.map((o) => o.id));
  for (const object of next.scene.objects) {
    const before = prevById.get(object.id);
    if (!before || !sameJson(before, object)) ops.push({ kind: "upsertObject", object });
  }
  for (const object of prev.scene.objects) {
    if (!nextIds.has(object.id)) ops.push({ kind: "deleteObject", id: object.id });
  }
  // Ordre des objets (frères de la Hierarchy) : diffusé dès qu'il
  // change, création/suppression comprises — le récepteur réordonne
  // après upserts/deletes, les ids inconnus/absents sont ignorés.
  const prevOrder = prev.scene.objects.map((o) => o.id);
  const nextOrder = next.scene.objects.map((o) => o.id);
  if (!sameJson(prevOrder, nextOrder)) ops.push({ kind: "order", ids: nextOrder });
  if (
    prev.scene.name !== next.scene.name
    || prev.blueprintId !== next.blueprintId
    || !sameJson(prev.scene.scripts ?? [], next.scene.scripts ?? [])
    || !sameJson(prev.scene.customShaders ?? [], next.scene.customShaders ?? [])
    || !sameJson(prev.prefabs, next.prefabs)
  ) {
    ops.push({
      kind: "meta",
      name: next.scene.name,
      scripts: next.scene.scripts ?? [],
      customShaders: next.scene.customShaders ?? [],
      blueprintId: next.blueprintId,
      prefabs: next.prefabs,
    });
  }
  return ops;
}

// Applique des ops reçues d'un autre participant au projet de la room.
// Sans op order, l'ordre des objets existants est conservé (la
// Hierarchy ne saute pas) et les nouveaux arrivent à la fin, comme une
// création locale ; une op order impose l'ordre de l'émetteur.
export function applyProjectOps(prev: ProjectState, ops: ProjectOp[]): ProjectState {
  let objects = prev.scene.objects;
  let { name, scripts } = { name: prev.scene.name, scripts: prev.scene.scripts ?? [] };
  let customShaders = prev.scene.customShaders ?? [];
  let blueprintId = prev.blueprintId;
  let prefabs = prev.prefabs;
  for (const op of ops) {
    if (op.kind === "upsertObject") {
      const index = objects.findIndex((o) => o.id === op.object.id);
      objects = index >= 0
        ? objects.map((o) => (o.id === op.object.id ? op.object : o))
        : [...objects, op.object];
    } else if (op.kind === "deleteObject") {
      objects = objects.filter((o) => o.id !== op.id);
    } else if (op.kind === "order") {
      const rank = new Map(op.ids.map((id, i) => [id, i]));
      objects = [...objects].sort(
        (x, y) => (rank.get(x.id) ?? Number.MAX_SAFE_INTEGER)
          - (rank.get(y.id) ?? Number.MAX_SAFE_INTEGER),
      );
    } else if (op.kind === "meta") {
      name = op.name;
      scripts = op.scripts;
      if (op.customShaders) customShaders = op.customShaders;
      blueprintId = op.blueprintId;
      prefabs = op.prefabs;
    }
  }
  return { scene: { name, objects, scripts, customShaders }, blueprintId, prefabs };
}
