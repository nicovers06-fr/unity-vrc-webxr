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
  multiplyMat4, transformPoint, type Mat4,
} from "./unityTransform";
import { APP_VERSION, IMPORTER_VERSION } from "./importMeta";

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

/** Bounds monde Unity de la géométrie rendue d'un objet (ADR-0048). */
export interface MeshWorldBounds {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  size: Vec3;
  /** Centre des bounds monde − position monde du nœud. */
  centerOffset: Vec3;
  centerOffsetLength: number;
}

/**
 * Bounds MONDE de la géométrie qu'Editor3D rend pour cet objet :
 * les 8 coins des bounds locales du mesh importé
 * (meshAsset.boundsMin/Max, repère Unity) transformés par la
 * matrice monde du nœud — exactement le transform appliqué au
 * rendu (groupe Three.js converti, mesh enfant identité). C'est
 * l'écart nœud vs mesh que le diagnostic positions monde seul ne
 * montrait pas : un banc dont le nœud est juste mais dont la
 * géométrie est décalée (origine bakée, miroir d'une ancienne
 * conversion, cache périmé) se voit ici chiffré, centre et taille
 * compris. Null sans mesh importé.
 */
export function meshWorldBounds(scene: SceneData, id: string): MeshWorldBounds | null {
  const object = scene.objects.find((o) => o.id === id);
  if (!object?.meshAsset) return null;
  const { boundsMin, boundsMax } = object.meshAsset;
  const m = worldMatrix(scene, id);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const x of [boundsMin[0], boundsMax[0]]) {
    for (const y of [boundsMin[1], boundsMax[1]]) {
      for (const z of [boundsMin[2], boundsMax[2]]) {
        const p = transformPoint(m, [x, y, z]);
        for (let axis = 0; axis < 3; axis++) {
          if ((p[axis] ?? 0) < (min[axis] ?? 0)) min[axis] = p[axis] ?? 0;
          if ((p[axis] ?? 0) > (max[axis] ?? 0)) max[axis] = p[axis] ?? 0;
        }
      }
    }
  }
  const center: Vec3 = [
    ((min[0] ?? 0) + (max[0] ?? 0)) / 2,
    ((min[1] ?? 0) + (max[1] ?? 0)) / 2,
    ((min[2] ?? 0) + (max[2] ?? 0)) / 2,
  ];
  const node: Vec3 = [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
  const centerOffset: Vec3 = [
    center[0] - node[0], center[1] - node[1], center[2] - node[2],
  ];
  return {
    min, max, center,
    size: [
      (max[0] ?? 0) - (min[0] ?? 0),
      (max[1] ?? 0) - (min[1] ?? 0),
      (max[2] ?? 0) - (min[2] ?? 0),
    ],
    centerOffset,
    centerOffsetLength: Math.hypot(...centerOffset),
  };
}

/**
 * Diagnostic d'import (ADR-0043, enrichi ADR-0048) : position MONDE
 * Unity calculée de chaque objet, chemin Hierarchy complet, une
 * ligne par objet — exportable en fichier depuis le rapport
 * d'import pour comparer avec les positions affichées par Unity et
 * chiffrer les écarts (bancs/pancartes mal placés) au lieu de les
 * deviner. Pour chaque objet à mesh importé, la ligne porte aussi
 * les bounds MONDE de la géométrie rendue (meshWorldBounds), leur
 * centre et l'écart centre−nœud : un nœud juste avec une géométrie
 * décalée (origine bakée, miroir périmé) se distingue d'un nœud mal
 * placé. L'en-tête porte les versions app/importeur et le tampon
 * d'import de la scène : deux fichiers identiques ou d'une ancienne
 * version se reconnaissent au premier coup d'œil, sans ambiguïté
 * sur le réimport qui les a produits.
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
  const vec = (v: Vec3): string => `(${fmt(v[0])}, ${fmt(v[1])}, ${fmt(v[2])})`;
  const lines = scene.objects.map((o) => {
    const w = worldPosition(scene, o.id);
    let line = `${pathOf(o)}\tmonde=${vec(w)}`
      + `\tlocal=${vec(o.pos)}`
      + `\trot=${vec(o.rot)}`
      + `\tscale=${vec(o.scale)}`
      + (o.active ? "" : "\t[inactif]");
    if (o.meshAsset) {
      const bounds = meshWorldBounds(scene, o.id);
      line += `\tmesh=« ${o.meshAsset.name} »`
        + (o.meshAsset.assetId ? `\tasset=${o.meshAsset.assetId}` : "\tasset=(placeholder)")
        + `\ttriangles=${o.meshAsset.triangleCount}`
        + `\tboundsLocal=[${vec(o.meshAsset.boundsMin)} .. ${vec(o.meshAsset.boundsMax)}]`;
      if (bounds) {
        line += `\tboundsMonde=[${vec(bounds.min)} .. ${vec(bounds.max)}]`
          + `\tcentreMonde=${vec(bounds.center)}`
          + `\ttailleMonde=${vec(bounds.size)}`
          + `\técartCentreNœud=${vec(bounds.centerOffset)} |écart|=${fmt(bounds.centerOffsetLength)}`;
      }
      if (o.meshAsset.unresolved) line += `\t[mesh non résolu : ${o.meshAsset.unresolved}]`;
    }
    return line;
  });
  const meta = scene.importMeta;
  return [
    `Positions monde Unity calculées à l'import — scène « ${scene.name} », ${scene.objects.length} GameObjects`,
    `Éditeur v${APP_VERSION} · importeur zip v${IMPORTER_VERSION}`
      + (meta
        ? ` · scène importée avec l'importeur v${meta.importerVersion} depuis « ${meta.fileName} » (${meta.scenePath})`
        : " · scène sans tampon d'import (créée dans l'éditeur ou importée avant l'estampillage)"),
    "Compare avec Unity (Inspector > Transform, position monde via le gizmo ou un script) :",
    "un écart chiffré sur un objet nommé suffit à identifier le chemin d'import fautif.",
    "boundsMonde/centreMonde = géométrie réellement rendue (bounds locales du mesh × matrice monde du nœud) ;",
    "écartCentreNœud = centre des bounds monde − position monde du nœud (origine de géométrie décalée = écart non nul).",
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

/**
 * Ancêtres d'un objet, de la racine au parent direct (ADR-0049 :
 * sélection Scene -> Hierarchy, on déplie tous les parents pour rendre
 * la ligne visible). Cycle ou parent absent = chaîne tronquée proprement,
 * jamais de boucle infinie sur une scène importée/room incohérente.
 */
export function ancestorIds(scene: SceneData, id: string): string[] {
  const byId = new Map(scene.objects.map((o) => [o.id, o]));
  const chain: string[] = [];
  const seen = new Set<string>([id]);
  let current = byId.get(id);
  while (current?.parentId && !seen.has(current.parentId)) {
    const parent = byId.get(current.parentId);
    if (!parent) break;
    chain.unshift(parent.id);
    seen.add(parent.id);
    current = parent;
  }
  return chain;
}

/**
 * Ensemble « déplié » augmenté des ancêtres à révéler. Même référence
 * si tout est déjà déplié (aucun re-rendu, aucun saut) ; ne replie
 * jamais rien d'autre.
 */
export function expandedWithAncestors(
  expanded: ReadonlySet<string>, ancestors: readonly string[],
): ReadonlySet<string> {
  if (ancestors.every((a) => expanded.has(a))) return expanded;
  const next = new Set(expanded);
  for (const a of ancestors) next.add(a);
  return next;
}

/**
 * Delta de scrollTop à appliquer au conteneur Hierarchy pour amener la
 * ligne sélectionnée dans la zone visible (ADR-0049). Ligne déjà
 * entièrement visible (marge comprise) = 0, aucun saut. Au-dessus =
 * alignée en haut (+ marge), en dessous = alignée en bas (− marge) ;
 * ligne plus haute que la vue = alignée en haut. Coordonnées en px
 * viewport (getBoundingClientRect ligne et conteneur).
 */
export function hierarchyScrollDelta(
  rowTop: number, rowBottom: number,
  viewTop: number, viewBottom: number,
  margin = 4,
): number {
  if (rowTop >= viewTop + margin && rowBottom <= viewBottom - margin) return 0;
  if (rowTop < viewTop + margin || rowBottom - rowTop >= viewBottom - viewTop) {
    return rowTop - viewTop - margin;
  }
  return rowBottom - viewBottom + margin;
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
