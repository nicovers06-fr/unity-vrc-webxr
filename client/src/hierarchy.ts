// Hiérarchie façon Unity (ADR-0033) : réordonner les frères,
// reparenter par glisser-déposer (sur un objet = enfant, à la racine =
// déparenté), créer des groupes (Empty parent). Logique pure, testée
// par client/test-hierarchy.ts ; l'UI (App.tsx), le menu contextuel,
// l'Inspector et l'outil WebMCP set_parent passent tous par ici, donc
// undo/redo, diffusion multi (ops + op d'ordre, projectSync.ts),
// sauvegarde et export .unity (m_Children/m_Father dans l'ordre des
// frères) s'appliquent à l'identique.
//
// Au reparentage, le transform MONDE est préservé comme dans Unity :
// le nouveau transform local est recalculé depuis les matrices monde
// de l'objet et du nouveau parent. Cas limite assumé (comme le
// lossyScale d'Unity) : un parent à échelle non uniforme combinée à
// une rotation introduit un cisaillement qu'un TRS ne peut pas
// représenter — la décomposition garde position/rotation/échelle au
// plus proche, sans cisaillement.
//
// L'ordre des frères EST l'ordre dans scene.objects (filtré par
// parentId) : réordonner déplace l'objet dans le tableau, ce que
// l'export et la Hierarchy relisent tels quels.

import {
  descendants, makeObject, sdkPrefabById,
  type GameObjectData, type SceneData, type Vec3,
} from "./model";
import {
  decomposeMat4Unity, identityMat4, invertAffineMat4, localMatrixUnity,
  multiplyMat4, type Mat4,
} from "./unityTransform";

// Matrice locale façon Unity : T·R·S, euler degrés ordre ZXY
// (unityTransform.ts, ADR-0039) — même convention que l'aperçu
// Three.js (rotation order "YXZ") et que le quaternion exporté.
const localMatrix = (o: GameObjectData): Mat4 =>
  localMatrixUnity(o.pos, o.rot, o.scale);
const multiply = multiplyMat4;
const invertAffine = invertAffineMat4;
const IDENTITY: Mat4 = identityMat4();

/** Matrice monde d'un objet (chaîne des parents, garde anti-boucle). */
export function worldMatrix(scene: SceneData, id: string): Mat4 {
  const chain: GameObjectData[] = [];
  const seen = new Set<string>();
  let current = scene.objects.find((o) => o.id === id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parentId
      ? scene.objects.find((o) => o.id === current?.parentId)
      : undefined;
  }
  return chain.reduce<Mat4>((acc, o) => multiply(acc, localMatrix(o)), [...IDENTITY]);
}

/** Position monde Unity d'un objet (diagnostic d'import, ADR-0043). */
export function worldPosition(scene: SceneData, id: string): Vec3 {
  const m = worldMatrix(scene, id);
  return [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
}

/**
 * Diagnostic d'import (ADR-0043) : position MONDE Unity calculée de
 * chaque objet, chemin Hierarchy complet, une ligne par objet —
 * exportable en fichier depuis le rapport d'import pour comparer
 * avec les positions affichées par Unity et chiffrer les écarts
 * (bancs/pancartes mal placés) au lieu de les deviner.
 */
export function formatWorldPositionsDiagnostic(scene: SceneData): string {
  const byId = new Map(scene.objects.map((o) => [o.id, o]));
  const pathOf = (o: GameObjectData): string => {
    const parts: string[] = [];
    let current: GameObjectData | undefined = o;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      parts.unshift(current.name);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return parts.join(" / ");
  };
  const fmt = (v: number): string =>
    (Math.abs(v) < 0.00005 ? 0 : v).toFixed(4).replace(/\.?0+$/, "");
  const lines = scene.objects.map((o) => {
    const w = worldPosition(scene, o.id);
    return `${pathOf(o)}\tmonde=(${fmt(w[0])}, ${fmt(w[1])}, ${fmt(w[2])})`
      + `\tlocal=(${fmt(o.pos[0])}, ${fmt(o.pos[1])}, ${fmt(o.pos[2])})`
      + `\trot=(${fmt(o.rot[0])}, ${fmt(o.rot[1])}, ${fmt(o.rot[2])})`
      + `\tscale=(${fmt(o.scale[0])}, ${fmt(o.scale[1])}, ${fmt(o.scale[2])})`
      + (o.active ? "" : "\t[inactif]");
  });
  return [
    `Positions monde Unity calculées à l'import — scène « ${scene.name} », ${scene.objects.length} GameObjects`,
    "Compare avec Unity (Inspector > Transform, position monde via le gizmo ou un script) :",
    "un écart chiffré sur un objet nommé suffit à identifier le chemin d'import fautif.",
    "",
    ...lines,
    "",
  ].join("\n");
}

const decompose = (m: Mat4): { pos: Vec3; rot: Vec3; scale: Vec3 } => {
  const { pos, rotDeg, scale } = decomposeMat4Unity(m);
  return { pos, rot: rotDeg, scale };
};

/**
 * Transform local que l'objet doit prendre sous newParentId pour
 * garder exactement son transform monde actuel (reparentage Unity).
 */
export function localTransformPreservingWorld(
  scene: SceneData, id: string, newParentId: string | null,
): { pos: Vec3; rot: Vec3; scale: Vec3 } {
  const world = worldMatrix(scene, id);
  if (!newParentId) return decompose(world);
  return decompose(multiply(invertAffine(worldMatrix(scene, newParentId)), world));
}

/** Frères (même parent), dans l'ordre de la Hierarchy. */
export const siblingsOf = (scene: SceneData, parentId: string | null): GameObjectData[] =>
  scene.objects.filter((o) => o.parentId === parentId);

/** Index parmi les frères, -1 si introuvable. */
export function siblingIndex(scene: SceneData, id: string): number {
  const obj = scene.objects.find((o) => o.id === id);
  if (!obj) return -1;
  return siblingsOf(scene, obj.parentId).findIndex((o) => o.id === id);
}

const isRootOnly = (o: GameObjectData): boolean =>
  o.kind === "spawn" || Boolean(sdkPrefabById(o.sdkPrefabId)?.rootOnly);

export type HierarchyResult =
  | { ok: true; scene: SceneData; object: GameObjectData }
  | { ok: false; error: string };

/**
 * Déplace un objet dans la hiérarchie : nouveau parent (null = racine)
 * et index parmi ses nouveaux frères (défaut : en dernier). Même parent
 * + même index = scène inchangée (même référence, aucun undo à pousser).
 * Reparentage = transform monde préservé.
 */
export function moveInHierarchy(
  scene: SceneData, id: string, targetParentId: string | null, index?: number,
): HierarchyResult {
  const obj = scene.objects.find((o) => o.id === id);
  if (!obj) return { ok: false, error: "Objet introuvable dans la hiérarchie." };
  if (targetParentId !== null && !scene.objects.some((o) => o.id === targetParentId)) {
    return { ok: false, error: "Parent cible introuvable dans la hiérarchie." };
  }
  const forbidden = new Set([id, ...descendants(scene, id)]);
  if (targetParentId && forbidden.has(targetParentId)) {
    const target = scene.objects.find((o) => o.id === targetParentId);
    return {
      ok: false,
      error: `Déplacement refusé : « ${target?.name ?? targetParentId} » est « ${obj.name} » lui-même ou un de ses descendants (boucle dans la hiérarchie).`,
    };
  }
  if (targetParentId && isRootOnly(obj)) {
    return {
      ok: false,
      error: `« ${obj.name} » doit rester à la racine de la hiérarchie (exigence du SDK VRChat) : il peut être réordonné parmi les objets racine, pas parenté.`,
    };
  }
  const siblings = siblingsOf(scene, targetParentId).filter((o) => o.id !== id);
  const targetIndex = Math.min(
    siblings.length,
    Math.max(0, index === undefined || !Number.isFinite(index) ? siblings.length : Math.round(index)),
  );
  const sameParent = obj.parentId === targetParentId;
  if (sameParent && targetIndex === siblingIndex(scene, id)) {
    return { ok: true, scene, object: obj };
  }
  const moved: GameObjectData = sameParent
    ? obj
    : { ...obj, parentId: targetParentId, ...localTransformPreservingWorld(scene, id, targetParentId) };
  const without = scene.objects.filter((o) => o.id !== id);
  const anchor = siblings[targetIndex];
  let insertAt: number;
  if (anchor) {
    insertAt = without.findIndex((o) => o.id === anchor.id);
  } else if (siblings.length) {
    const last = siblings[siblings.length - 1] as GameObjectData;
    insertAt = without.findIndex((o) => o.id === last.id) + 1;
  } else if (targetParentId) {
    // Premier enfant : juste après le parent dans le tableau.
    insertAt = without.findIndex((o) => o.id === targetParentId) + 1;
  } else {
    insertAt = without.length;
  }
  const objects = [...without.slice(0, insertAt), moved, ...without.slice(insertAt)];
  return { ok: true, scene: { ...scene, objects }, object: moved };
}

export type DropMode = "before" | "after" | "into";
export interface HierarchyDrop { parentId: string | null; index: number; mode: DropMode }

/**
 * Cible de dépôt du drag Hierarchy : ratio = position verticale du
 * pointeur dans la ligne cible (0 = haut, 1 = bas). Haut = insérer
 * avant (frère), bas = insérer après (frère), milieu = déposer SUR
 * l'objet (devient son enfant, en dernier). Null = dépôt refusé
 * (sur soi-même / un descendant, ou parenté d'un objet racine SDK).
 */
export function hierarchyDropTarget(
  scene: SceneData, draggedId: string, targetId: string, ratio: number,
): HierarchyDrop | null {
  const dragged = scene.objects.find((o) => o.id === draggedId);
  const target = scene.objects.find((o) => o.id === targetId);
  if (!dragged || !target) return null;
  if (new Set([draggedId, ...descendants(scene, draggedId)]).has(targetId)) return null;
  const mode: DropMode = ratio < 0.3 ? "before" : ratio > 0.7 ? "after" : "into";
  if (mode === "into") {
    if (isRootOnly(dragged)) return null;
    return { parentId: targetId, index: siblingsOf(scene, targetId).filter((o) => o.id !== draggedId).length, mode };
  }
  if (target.parentId && isRootOnly(dragged)) return null;
  const siblings = siblingsOf(scene, target.parentId).filter((o) => o.id !== draggedId);
  const at = siblings.findIndex((o) => o.id === targetId);
  return { parentId: target.parentId, index: at + (mode === "after" ? 1 : 0), mode };
}

/**
 * Crée un groupe : un Empty parent neuf qui reçoit les objets donnés
 * (transforms monde préservés, ordre donné = ordre des frères dans le
 * groupe). Un seul objet : le groupe prend son transform local, l'objet
 * devient enfant à l'identité locale. Plusieurs objets de même parent :
 * groupe sous ce parent, au centroïde local. Parents différents :
 * groupe à la racine, au centroïde monde.
 */
export function createGroup(
  scene: SceneData, ids: string[], name?: string,
): HierarchyResult {
  const uniqueIds = [...new Set(ids)];
  const objects = uniqueIds
    .map((id) => scene.objects.find((o) => o.id === id))
    .filter((o): o is GameObjectData => Boolean(o));
  if (!objects.length || objects.length !== uniqueIds.length) {
    return { ok: false, error: "Groupe refusé : au moins un objet est introuvable dans la hiérarchie." };
  }
  for (const o of objects) {
    if (isRootOnly(o)) {
      return { ok: false, error: `« ${o.name} » doit rester à la racine (SDK VRChat) : impossible de le mettre dans un groupe.` };
    }
    const clash = objects.find((other) => other.id !== o.id
      && descendants(scene, o.id).includes(other.id));
    if (clash) {
      return { ok: false, error: `Groupe refusé : « ${clash.name} » est déjà un descendant de « ${o.name} ».` };
    }
  }
  const first = objects[0] as GameObjectData;
  const sameParent = objects.every((o) => o.parentId === first.parentId);
  const groupParentId = sameParent ? first.parentId : null;
  const group = makeObject("empty", scene, groupParentId);
  const baseName = name?.trim() || "Group";
  group.name = baseName;
  let n = 1;
  while (scene.objects.some((o) => o.name === group.name)) {
    n += 1;
    group.name = `${baseName} (${n})`;
  }
  if (objects.length === 1) {
    group.pos = [...first.pos] as Vec3;
    group.rot = [...first.rot] as Vec3;
    group.scale = [...first.scale] as Vec3;
  } else {
    const points = objects.map((o) => (sameParent
      ? o.pos
      : decompose(worldMatrix(scene, o.id)).pos));
    group.pos = [0, 1, 2].map(
      (axis) => points.reduce((sum, p) => sum + (p[axis] ?? 0), 0) / points.length,
    ) as Vec3;
  }
  // Le groupe prend la place du premier objet dans le tableau (donc
  // parmi ses frères), puis chaque objet le rejoint dans l'ordre donné.
  const at = scene.objects.findIndex((o) => o.id === first.id);
  let next: SceneData = {
    ...scene,
    objects: [...scene.objects.slice(0, at), group, ...scene.objects.slice(at)],
  };
  for (let i = 0; i < objects.length; i++) {
    const moved = moveInHierarchy(next, (objects[i] as GameObjectData).id, group.id, i);
    if (!moved.ok) return moved;
    next = moved.scene;
  }
  const placed = next.objects.find((o) => o.id === group.id) as GameObjectData;
  return { ok: true, scene: next, object: placed };
}
