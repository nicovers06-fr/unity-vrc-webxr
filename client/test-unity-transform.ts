// Test des conversions de transform Unity (client/src/unityTransform.ts,
// ADR-0039) : Euler Unity ZXY (ordre YXZ), quaternion, matrices,
// parent tourné + enfant — positions attendues chiffrées.
//
//   bun client/test-unity-transform.ts
import {
  decomposeMat4Unity, eulerDegFromQuatUnity, localMatrixUnity,
  multiplyMat4, quatFromEulerDegUnity, transformPoint,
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

console.log(failed
  ? "TEST TRANSFORM UNITY : ÉCHEC"
  : "TEST TRANSFORM UNITY : OK (Euler ZXY/YXZ, parent tourné, décomposition)");
process.exit(failed ? 1 : 0);
