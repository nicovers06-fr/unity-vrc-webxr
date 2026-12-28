// Test des conversions de transform Unity (client/src/unityTransform.ts,
// ADR-0039) : Euler Unity ZXY (ordre YXZ), quaternion, matrices,
// parent tourné + enfant — positions attendues chiffrées.
//
//   bun client/test-unity-transform.ts
import {
  decomposeMat4Unity, eulerDegFromQuatUnity, localMatrixUnity,
  mat4FromQuat, multiplyMat4, quatFromEulerDegOrder, quatFromEulerDegUnity,
  threeEulerDegToUnity,
  threePosToUnity, threeQuatToUnity, threeYawRadToUnity, transformPoint,
  unityEulerDegToThree, unityGeometryToThree, unityPosToThree,
  unityQuatToThree, unityYawRadToThree,
  type Vec3Tuple,
} from "./src/unityTransform";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const vecNear = (a: Vec3Tuple, b: Vec3Tuple, eps = 1e-6) =>
  near(a[0], b[0], eps) && near(a[1], b[1], eps) && near(a[2], b[2], eps);

// Round-trips Euler Unity <-> quaternion (rotations combinées : le cas
// qui plaçait les objets importés très loin de leur emplacement).
for (const euler of [
  [30, 50, 70], [-20, 130, 45], [80, -170, -60], [0, 90, 0],
  [90, 0, 0], [0, 0, 90], [-45, -45, -45],
] as Vec3Tuple[]) {
  const back = eulerDegFromQuatUnity(quatFromEulerDegUnity(euler));
  check(`Euler Unity round-trip [${euler.join(", ")}]`,
    vecNear(back, euler, 1e-4), JSON.stringify(back));
}

// Unity : rotation Y +90° envoie +Z (avant) vers +X (droite).
{
  const m = localMatrixUnity([0, 0, 0], [0, 90, 0], [1, 1, 1]);
  check("Unity Y90 : +Z -> +X",
    vecNear(transformPoint(m, [0, 0, 1]), [1, 0, 0], 1e-9));
  check("Unity Y90 : +X -> -Z",
    vecNear(transformPoint(m, [1, 0, 0]), [0, 0, -1], 1e-9));
}

// Parent tourné + enfant : position monde chiffrée.
// Parent à (10,0,0), rotation Y 90°, échelle 2 ; enfant local (1,2,3).
// Monde = (10,0,0) + Ry90 * (2,4,6) = (10,0,0) + (6,4,-2) = (16,4,-2).
{
  const parent = localMatrixUnity([10, 0, 0], [0, 90, 0], [2, 2, 2]);
  const child = localMatrixUnity([1, 2, 3], [0, 0, 0], [1, 1, 1]);
  const world = multiplyMat4(parent, child);
  check("parent Y90 échelle 2 + enfant (1,2,3) -> monde (16,4,-2)",
    vecNear(transformPoint(world, [0, 0, 0]), [16, 4, -2], 1e-9),
    JSON.stringify(transformPoint(world, [0, 0, 0])));
}

// Décomposition matrice -> pos/Euler Unity/échelle.
{
  const m = localMatrixUnity([3, -2, 5], [25, -60, 10], [2, 0.5, 1.5]);
  const d = decomposeMat4Unity(m);
  check("décomposition matrice Unity",
    vecNear(d.pos, [3, -2, 5], 1e-9)
    && vecNear(d.rotDeg, [25, -60, 10], 1e-4)
    && vecNear(d.scale, [2, 0.5, 1.5], 1e-9),
    JSON.stringify(d));
}

// ---- Conversion Unity (gaucher) -> Three.js (droitier), ADR-0041 ----
// Le bug « map complètement inversée » : dessiner les coordonnées
// Unity telles quelles dans Three.js montre le miroir. Scène en L
// asymétrique : spawn à l'origine face +Z, bras vers +X (droite) et
// bras vers +Z (avant). Après conversion, +X reste à droite et
// l'avant Unity +Z devient -Z Three.js (devant la caméra yaw 0) :
// le L garde sa forme, il n'est pas retourné.
{
  check("L asymétrique : objet Unity (+X droite, +Z avant) -> Three (+X, -Z)",
    vecNear(unityPosToThree([4, 1, 7]), [4, 1, -7], 1e-9)
    && vecNear(unityPosToThree([-3, 0, 7]), [-3, 0, -7], 1e-9)
    && vecNear(unityPosToThree([4, 0, -2]), [4, 0, 2], 1e-9));
  check("conversion position involutive (aller-retour exact)",
    vecNear(threePosToUnity(unityPosToThree([4, 1, 7])), [4, 1, 7], 1e-9));
  check("euler Unity (x,y,z) -> Three (-x,-y,z), involutif",
    vecNear(unityEulerDegToThree([30, 50, 70]), [-30, -50, 70], 1e-9)
    && vecNear(threeEulerDegToUnity([-30, -50, 70]), [30, 50, 70], 1e-9));
  check("cap spawn Unity 0 = caméra Three yaw 0 ; Unity +90 (vers +X) = Three -90",
    unityYawRadToThree(0) === 0
    && near(unityYawRadToThree(Math.PI / 2), -Math.PI / 2)
    && near(threeYawRadToUnity(-Math.PI / 2), Math.PI / 2));
}

// Hiérarchie convertie = monde converti : pour un parent tourné/
// échelle négative et un enfant, convertir chaque transform local
// (pos/euler, échelle inchangée) puis composer dans Three.js donne
// exactement le point monde Unity converti. C'est la conjugaison
// M·T·M⁻¹ ; un axe nié deux fois ou au mauvais endroit casse l'égalité.
{
  const parentU = localMatrixUnity([10, 2, -4], [15, 90, -30], [2, 1, -1]);
  const childU = localMatrixUnity([1, 2, 3], [-40, 20, 60], [1, 1, 1]);
  const worldU = transformPoint(multiplyMat4(parentU, childU), [0.5, -1, 2]);
  // Matrice Three.js d'un transform converti : euler converti lu en
  // YXZ Three.js = même formule d'Euler, échelle inchangée.
  const parentT = localMatrixUnity(
    unityPosToThree([10, 2, -4]), unityEulerDegToThree([15, 90, -30]), [2, 1, -1],
  );
  const childT = localMatrixUnity(
    unityPosToThree([1, 2, 3]), unityEulerDegToThree([-40, 20, 60]), [1, 1, 1],
  );
  const worldT = transformPoint(multiplyMat4(parentT, childT), unityPosToThree([0.5, -1, 2]));
  check("hiérarchie (rotation combinée + échelle Z négative) : monde Three = monde Unity converti",
    vecNear(worldT, unityPosToThree(worldU), 1e-9),
    `${JSON.stringify(worldT)} vs ${JSON.stringify(unityPosToThree(worldU))}`);
}

// Quaternion : Unity Y90 (avant +Z -> droite +X) devient Three Y-90
// (avant -Z -> droite +X), même geste visuel ; involution exacte.
{
  const qU = quatFromEulerDegUnity([0, 90, 0]);
  const qT = unityQuatToThree(qU);
  const qBack = threeQuatToUnity(qT);
  check("quaternion Unity Y90 -> Three Y-90, aller-retour exact",
    vecNear(eulerDegFromQuatUnity(qT), [0, -90, 0], 1e-4)
    && qBack.every((v, i) => near(v, qU[i] ?? 0, 1e-9)),
    JSON.stringify(eulerDegFromQuatUnity(qT)));
}

// Géométrie + texte lisible : un quad Unity dans le plan XY, normale
// -Z (face au spawn en -Z qui regarde +Z), u croissant vers +X
// (texte lisible). Converti : normale +Z Three.js (face à la caméra
// en +Z qui regarde -Z), u toujours vers +X (texte NON miroir),
// enroulement inversé pour garder la face avant devant, tableaux
// d'origine non mutés.
{
  const positions = new Float32Array([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
  ]);
  const normals = new Float32Array([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
  const index = new Uint32Array([0, 2, 1, 0, 3, 2]);
  const g = unityGeometryToThree(positions, normals, index);
  // Aire signée du premier triangle vu de +Z Three.js : positive =
  // enroulement anti-horaire = face avant vers +Z (normale convertie).
  const [ax, ay] = [g.positions[0] ?? 0, g.positions[1] ?? 0];
  const bi = (g.index[1] ?? 0) * 3, ci = (g.index[2] ?? 0) * 3;
  const area2 = ((g.positions[bi] ?? 0) - ax) * ((g.positions[ci + 1] ?? 0) - ay)
    - ((g.positions[bi + 1] ?? 0) - ay) * ((g.positions[ci] ?? 0) - ax);
  check("quad texte : normale -Z Unity -> +Z Three, face avant devant (aire > 0)",
    (g.normals?.[2] ?? 0) === 1 && area2 > 0, `aire2=${area2}`);
  check("quad texte : u vers +X conservé (sommet u=1 toujours à x=+0,5, pas de miroir)",
    (g.positions[3] ?? 0) === 0.5 && (g.positions[6] ?? 0) === 0.5);
  check("géométrie convertie : copies, source Unity non mutée",
    index[1] === 2 && normals[2] === -1 && g.index !== index);
  // Point asymétrique hors plan : (1, 2, 3) Unity -> (1, 2, -3) Three.
  const g2 = unityGeometryToThree(
    new Float32Array([1, 2, 3]), new Float32Array([0, 0, 1]), new Uint32Array([]),
  );
  check("sommet (1,2,3) -> (1,2,-3), normale (0,0,1) -> (0,0,-1)",
    vecNear([g2.positions[0] ?? 0, g2.positions[1] ?? 0, g2.positions[2] ?? 0], [1, 2, -3], 1e-9)
    && (g2.normals?.[2] ?? 0) === -1);
}

// Ordre d'Euler FBX (ADR-0050) : XYZ applique X, puis Y, puis Z sur
// le vecteur, soit R = Rz · Ry · Rx. Banc vallée : Lcl Rotation
// (-90, 126.4509, 0) — Rx(-90) envoie la hauteur géométrie +Z vers
// +Y (banc redressé), puis Ry oriente à plat. Composer dans l'ordre
// de la liste (Rx · Ry) inclinait le banc dans le sol.
{
  const m = mat4FromQuat(quatFromEulerDegOrder([-90, 126.4509, 0], [0, 1, 2]));
  const up = transformPoint(m, [0, 0, 1]);
  check("Euler FBX XYZ (-90,126.4509,0) : hauteur +Z -> +Y (banc redressé, pas incliné)",
    vecNear(up, [0, 1, 0], 1e-9), JSON.stringify(up));
  const m2 = mat4FromQuat(quatFromEulerDegOrder([90, 0, 90], [0, 1, 2]));
  check("Euler FBX XYZ (90,0,90) : +Y -> +Z (Rz·Rx, pas Rx·Rz)",
    vecNear(transformPoint(m2, [0, 1, 0]), [0, 0, 1], 1e-9),
    JSON.stringify(transformPoint(m2, [0, 1, 0])));
}

console.log(failed
  ? "TEST TRANSFORM UNITY : ÉCHEC"
  : "TEST TRANSFORM UNITY : OK (Euler ZXY/YXZ, parent tourné, décomposition, conversion Unity->Three anti-miroir)");
process.exit(failed ? 1 : 0);
