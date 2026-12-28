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

// Matrice 4×4 row-major : [A | t] sur les 3 premières lignes.
type Mat4 = number[];

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const DEG = Math.PI / 180;

// Rotation Euler XYZ en degrés, même convention que l'aperçu Three.js
// (R = Rx · Ry · Rz) et que le quaternion exporté (model.ts).
function localMatrix(o: GameObjectData): Mat4 {
  const [rx, ry, rz] = o.rot.map((d) => d * DEG) as Vec3;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rx·Ry·Rz, colonnes ensuite multipliées par l'échelle (T·R·S).
  const r = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const m = [...IDENTITY];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      m[row * 4 + col] = (r[row]?.[col] ?? 0) * (o.scale[col] ?? 1);
    }
    m[row * 4 + 3] = o.pos[row] ?? 0;
  }
  return m;
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[row * 4 + k] ?? 0) * (b[k * 4 + col] ?? 0);
      out[row * 4 + col] = sum;
    }
  }
  return out;
}

// Inverse affine [A|t] -> [A⁻¹ | -A⁻¹·t]. A singulière (échelle 0 sur un
// axe) : repli identité, le reparentage reste possible sans NaN.
function invertAffine(m: Mat4): Mat4 {
  const a = m[0] ?? 1, b = m[1] ?? 0, c = m[2] ?? 0;
  const d = m[4] ?? 0, e = m[5] ?? 1, f = m[6] ?? 0;
  const g = m[8] ?? 0, h = m[9] ?? 0, i = m[10] ?? 1;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return [...IDENTITY];
  const inv = [
    (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
  const t = [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
  const out = [...IDENTITY];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) out[row * 4 + col] = inv[row * 3 + col] ?? 0;
    out[row * 4 + 3] = -(
      (inv[row * 3] ?? 0) * (t[0] ?? 0)
      + (inv[row * 3 + 1] ?? 0) * (t[1] ?? 0)
      + (inv[row * 3 + 2] ?? 0) * (t[2] ?? 0)
    );
  }
  return out;
}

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

function decompose(m: Mat4): { pos: Vec3; rot: Vec3; scale: Vec3 } {
  const pos: Vec3 = [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
  const col = (c: number): Vec3 => [m[c] ?? 0, m[4 + c] ?? 0, m[8 + c] ?? 0];
  const cols = [col(0), col(1), col(2)];
  const scale: Vec3 = cols.map(
    (v) => Math.hypot(v[0], v[1], v[2]),
  ) as Vec3;
  // Déterminant négatif (échelle miroir) : le signe part sur l'axe X,
  // comme la décomposition TRS d'Unity.
  const det = (cols[0]?.[0] ?? 0) * ((cols[1]?.[1] ?? 0) * (cols[2]?.[2] ?? 0) - (cols[1]?.[2] ?? 0) * (cols[2]?.[1] ?? 0))
    - (cols[1]?.[0] ?? 0) * ((cols[0]?.[1] ?? 0) * (cols[2]?.[2] ?? 0) - (cols[0]?.[2] ?? 0) * (cols[2]?.[1] ?? 0))
    + (cols[2]?.[0] ?? 0) * ((cols[0]?.[1] ?? 0) * (cols[1]?.[2] ?? 0) - (cols[0]?.[2] ?? 0) * (cols[1]?.[1] ?? 0));
  if (det < 0) scale[0] = -scale[0];
  const r = cols.map((v, c) => {
    const s = scale[c] ?? 1;
    return (s === 0 ? [0, 0, 0] : v.map((x) => x / s)) as Vec3;
  });
  // R[row][col] = r[col][row]. Extraction Euler XYZ (R = Rx·Ry·Rz).
  const r02 = Math.min(1, Math.max(-1, r[2]?.[0] ?? 0));
  const y = Math.asin(r02);
  let x: number;
  let z: number;
  if (Math.abs(Math.cos(y)) > 1e-6) {
    x = Math.atan2(-(r[2]?.[1] ?? 0), r[2]?.[2] ?? 1);
    z = Math.atan2(-(r[1]?.[0] ?? 0), r[0]?.[0] ?? 1);
  } else {
    // Gimbal lock : Z absorbé dans X.
    x = Math.atan2(r[0]?.[1] ?? 0, r[1]?.[1] ?? 1);
    z = 0;
  }
  const clean = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
  return {
    pos: pos.map(clean) as Vec3,
    rot: [x / DEG, y / DEG, z / DEG].map(clean) as Vec3,
    scale: scale.map((v) => (v === 0 ? 0 : clean(v))) as Vec3,
  };
}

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
