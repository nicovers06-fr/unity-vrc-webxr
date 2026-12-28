// Conversions de transform façon Unity (ADR-0039) — source unique.
//
// Convention de la scène de l'éditeur : pos/rot/scale sont les valeurs
// Unity telles quelles (m_LocalPosition, euler degrés de l'Inspector,
// m_LocalScale), en repère gaucher Y haut / Z avant. L'aperçu Three.js
// est droitier : dessiner les mêmes coordonnées numériques y montre le
// monde EN MIROIR (retour Nicolas, vallée alpine : « la map est
// complètement inversée »). La conversion d'affichage ci-dessous
// (ADR-0041) nie donc Z — et lui seul — à la frontière du rendu :
// position (x, y, -z), euler YXZ (-x, -y, z), échelle inchangée,
// géométrie z nié + sens des triangles inversé. X reste à droite,
// Y en haut, l'avant Unity (+Z) devient l'avant Three.js (-Z) : un
// texte/logo se lit à l'endroit et un objet en +X/+Z reste du même
// côté relatif. Le modèle, l'export, le reparentage et WebMCP restent
// en coordonnées Unity ; seul Editor3D convertit, dans les deux sens
// (gizmo/saisie VR relus en Unity). L'algèbre Unity doit aussi être
// exacte :
//
// - Euler Unity : Quaternion.Euler(x, y, z) applique Z, puis X, puis Y,
//   soit q = qy · qx · qz (ordre Three.js "YXZ"). L'ancienne conversion
//   quaternion -> Euler (formule yaw/pitch/roll ZYX) n'était l'inverse
//   ni de l'export ni d'Unity : toute rotation combinée importée était
//   fausse, et les enfants d'un parent tourné partaient très loin de
//   leur vrai emplacement (retour Nicolas, import vallée alpine).
// - Matrices 4×4 row-major [A | t], composition T·R·S, décomposition
//   TRS (signe du déterminant sur X, comme Unity).
//
// Module pur, testé par client/test-unity-transform.ts.

export type Vec3Tuple = [number, number, number];
export type QuatTuple = [number, number, number, number]; // x, y, z, w
/** Matrice 4×4 row-major. */
export type Mat4 = number[];

export const DEG = Math.PI / 180;

export const identityMat4 = (): Mat4 => [
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
];

export function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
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

export function invertAffineMat4(m: Mat4): Mat4 {
  const a = m[0] ?? 1, b = m[1] ?? 0, c = m[2] ?? 0;
  const d = m[4] ?? 0, e = m[5] ?? 1, f = m[6] ?? 0;
  const g = m[8] ?? 0, h = m[9] ?? 0, i = m[10] ?? 1;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return identityMat4();
  const inv = [
    (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ];
  const t = [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
  const out = identityMat4();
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

export const translationMat4 = (t: Vec3Tuple): Mat4 => [
  1, 0, 0, t[0],
  0, 1, 0, t[1],
  0, 0, 1, t[2],
  0, 0, 0, 1,
];

export const scaleMat4 = (s: Vec3Tuple): Mat4 => [
  s[0], 0, 0, 0,
  0, s[1], 0, 0,
  0, 0, s[2], 0,
  0, 0, 0, 1,
];

export function quatMultiply(a: QuatTuple, b: QuatTuple): QuatTuple {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatNormalize(q: QuatTuple): QuatTuple {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(len) || len < 1e-12) return [0, 0, 0, 1];
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

const axisQuat = (axis: 0 | 1 | 2, deg: number): QuatTuple => {
  const q: QuatTuple = [0, 0, 0, Math.cos((deg * DEG) / 2)];
  q[axis] = Math.sin((deg * DEG) / 2);
  return q;
};

/**
 * Euler degrés -> quaternion, ordre Unity (Z appliqué, puis X, puis Y :
 * q = qy · qx · qz). C'est Quaternion.Euler d'Unity et l'ordre "YXZ"
 * de Three.js.
 */
export function quatFromEulerDegUnity(rot: Vec3Tuple): QuatTuple {
  return quatMultiply(
    axisQuat(1, rot[1]),
    quatMultiply(axisQuat(0, rot[0]), axisQuat(2, rot[2])),
  );
}

/**
 * Euler degrés -> quaternion pour un ordre d'axes explicite (FBX
 * RotationOrder) : les axes sont appliqués dans l'ordre donné sur le
 * vecteur, soit pour l'ordre XYZ la matrice R = Rz · Ry · Rx et le
 * quaternion q = qz · qy · qx (composition inverse de la liste).
 * C'est la convention FBX/Blender : le banc de la vallée alpine porte
 * Lcl Rotation (-90, 126.45, 0) en ordre XYZ — Rx(-90) redresse la
 * géométrie Z-haut, puis Ry(126.45) oriente le banc à plat. Composer
 * dans l'ordre de la liste (qx · qy · qz) inclinait le banc dans le
 * sol (ADR-0050).
 */
export function quatFromEulerDegOrder(
  rot: Vec3Tuple,
  order: readonly (0 | 1 | 2)[],
): QuatTuple {
  let q: QuatTuple = [0, 0, 0, 1];
  for (const axis of order) q = quatMultiply(axisQuat(axis, rot[axis]), q);
  return q;
}

/** Ordres FBX RotationOrder (0..5) -> axes appliqués dans l'ordre. */
export const FBX_ROTATION_ORDERS: Record<number, readonly (0 | 1 | 2)[]> = {
  0: [0, 1, 2], // XYZ
  1: [0, 2, 1], // XZY
  2: [1, 2, 0], // YZX
  3: [1, 0, 2], // YXZ
  4: [2, 0, 1], // ZXY
  5: [2, 1, 0], // ZYX
};

/**
 * Quaternion -> Euler degrés Unity (inverse exact de
 * quatFromEulerDegUnity, extraction YXZ : x ∈ [-90, 90]).
 */
export function eulerDegFromQuatUnity(qIn: QuatTuple): Vec3Tuple {
  const [x, y, z, w] = quatNormalize(qIn);
  // Matrice de rotation (row-major) du quaternion.
  const r00 = 1 - 2 * (y * y + z * z), r02 = 2 * (x * z + y * w);
  const r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w);
  const r20 = 2 * (x * z - y * w), r22 = 1 - 2 * (x * x + y * y);
  // R = Ry · Rx · Rz : r12 = -sin(x), r02/r22 = tan(y), r10/r11 = tan(z).
  const sinX = Math.min(1, Math.max(-1, -r12));
  const ex = Math.asin(sinX);
  let ey: number;
  let ez: number;
  if (Math.abs(Math.cos(ex)) > 1e-6) {
    ey = Math.atan2(r02, r22);
    ez = Math.atan2(r10, r11);
  } else {
    // Gimbal lock (x = ±90°) : Z absorbé dans Y, comme Unity.
    ey = Math.atan2(-r20, r00);
    ez = 0;
  }
  const clean = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v / DEG);
  return [clean(ex), clean(ey), clean(ez)];
}

export function mat4FromQuat(qIn: QuatTuple): Mat4 {
  const [x, y, z, w] = quatNormalize(qIn);
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0,
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0,
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
}

/** Matrice locale T·R·S d'un transform Unity (euler degrés Unity). */
export function localMatrixUnity(
  pos: Vec3Tuple, rotDeg: Vec3Tuple, scale: Vec3Tuple,
): Mat4 {
  return multiplyMat4(
    translationMat4(pos),
    multiplyMat4(mat4FromQuat(quatFromEulerDegUnity(rotDeg)), scaleMat4(scale)),
  );
}

/**
 * Décompose une matrice affine en pos / euler Unity / échelle.
 * Déterminant négatif (miroir) : signe sur X, comme Unity. Le
 * cisaillement éventuel (parent échelle non uniforme + rotation) est
 * approché au plus proche, comme le lossyScale d'Unity.
 */
export function decomposeMat4Unity(m: Mat4): {
  pos: Vec3Tuple; rotDeg: Vec3Tuple; scale: Vec3Tuple;
} {
  const pos: Vec3Tuple = [m[3] ?? 0, m[7] ?? 0, m[11] ?? 0];
  const col = (c: number): Vec3Tuple => [m[c] ?? 0, m[4 + c] ?? 0, m[8 + c] ?? 0];
  const cols = [col(0), col(1), col(2)];
  const scale: Vec3Tuple = [
    Math.hypot(...(cols[0] ?? [0, 0, 0])),
    Math.hypot(...(cols[1] ?? [0, 0, 0])),
    Math.hypot(...(cols[2] ?? [0, 0, 0])),
  ];
  const det = (cols[0]?.[0] ?? 0) * ((cols[1]?.[1] ?? 0) * (cols[2]?.[2] ?? 0) - (cols[1]?.[2] ?? 0) * (cols[2]?.[1] ?? 0))
    - (cols[1]?.[0] ?? 0) * ((cols[0]?.[1] ?? 0) * (cols[2]?.[2] ?? 0) - (cols[0]?.[2] ?? 0) * (cols[2]?.[1] ?? 0))
    + (cols[2]?.[0] ?? 0) * ((cols[0]?.[1] ?? 0) * (cols[1]?.[2] ?? 0) - (cols[0]?.[2] ?? 0) * (cols[1]?.[1] ?? 0));
  if (det < 0) scale[0] = -scale[0];
  const r = cols.map((v, c) => {
    const s = scale[c] ?? 1;
    return (s === 0 ? [0, 0, 0] : v.map((x) => x / s)) as Vec3Tuple;
  });
  // R[row][col] = r[col][row] ; extraction YXZ (R = Ry·Rx·Rz).
  const sinX = Math.min(1, Math.max(-1, -(r[2]?.[1] ?? 0)));
  const ex = Math.asin(sinX);
  let ey: number;
  let ez: number;
  if (Math.abs(Math.cos(ex)) > 1e-6) {
    ey = Math.atan2(r[2]?.[0] ?? 0, r[2]?.[2] ?? 1);
    ez = Math.atan2(r[0]?.[1] ?? 0, r[1]?.[1] ?? 1);
  } else {
    ey = Math.atan2(-(r[0]?.[2] ?? 0), r[0]?.[0] ?? 1);
    ez = 0;
  }
  const clean = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
  return {
    pos: pos.map(clean) as Vec3Tuple,
    rotDeg: [ex / DEG, ey / DEG, ez / DEG].map(clean) as Vec3Tuple,
    scale: scale.map((v) => (v === 0 ? 0 : clean(v))) as Vec3Tuple,
  };
}

/** Applique une matrice affine à un point. */
export function transformPoint(m: Mat4, p: Vec3Tuple): Vec3Tuple {
  return [
    (m[0] ?? 0) * p[0] + (m[1] ?? 0) * p[1] + (m[2] ?? 0) * p[2] + (m[3] ?? 0),
    (m[4] ?? 0) * p[0] + (m[5] ?? 0) * p[1] + (m[6] ?? 0) * p[2] + (m[7] ?? 0),
    (m[8] ?? 0) * p[0] + (m[9] ?? 0) * p[1] + (m[10] ?? 0) * p[2] + (m[11] ?? 0),
  ];
}

// ---------------------------------------------------------------------
// Conversion Unity (gaucher) <-> Three.js (droitier), ADR-0041.
//
// Miroir M = diag(1, 1, -1). Un transform local Unity T devient, dans
// le repère Three.js, M·T·M⁻¹ (conjugaison) : la composition des
// parents/enfants reste exacte puisque M·(T1·T2)·M⁻¹ =
// (M·T1·M⁻¹)·(M·T2·M⁻¹). D'où, pour T = translation·rotation·échelle :
//   position (x, y, z) -> (x, y, -z)
//   euler YXZ (x, y, z) -> (-x, -y, z)   [M·Ry·Rx·Rz·M = Ry(-y)·Rx(-x)·Rz(z)]
//   quaternion (x, y, z, w) -> (-x, -y, z, w)
//   échelle inchangée (y compris négative : M commute avec diag)
//   point/vecteur (x, y, z) -> (x, y, -z)
// Chaque conversion est sa propre inverse (involution) : les fonctions
// three*ToUnity* appliquent la même formule, nommées pour le sens lu.
// Nier un second axe, ou nier Z deux fois (import + rendu), réintroduit
// le miroir : les géométries importées sont stockées en repère Unity
// (importedAssets.ts) et converties une seule fois ici, au rendu.

/** Position Unity -> position Three.js (Z nié). */
export const unityPosToThree = (p: Vec3Tuple): Vec3Tuple => [p[0], p[1], -p[2]];
/** Position Three.js -> position Unity (Z nié, involution). */
export const threePosToUnity = (p: Vec3Tuple): Vec3Tuple => [p[0], p[1], -p[2]];

/** Direction Unity -> direction Three.js (Z nié, sans translation). */
export const unityDirToThree = unityPosToThree;
/** Direction Three.js -> direction Unity (Z nié, involution). */
export const threeDirToUnity = threePosToUnity;

/**
 * Euler degrés Unity (ordre YXZ) -> euler degrés Three.js (ordre YXZ) :
 * (-x, -y, z). Ex. Unity Y +90° (avant +Z vers droite +X) devient
 * Three.js Y -90° (avant -Z vers droite +X) : même geste visuel.
 */
export const unityEulerDegToThree = (rot: Vec3Tuple): Vec3Tuple =>
  [-rot[0], -rot[1], rot[2]];
/** Euler degrés Three.js (YXZ) -> euler degrés Unity (YXZ), involution. */
export const threeEulerDegToUnity = (rot: Vec3Tuple): Vec3Tuple =>
  [-rot[0], -rot[1], rot[2]];

/** Quaternion Unity -> quaternion Three.js : (-x, -y, z, w). */
export const unityQuatToThree = (q: QuatTuple): QuatTuple =>
  [-q[0], -q[1], q[2], q[3]];
/** Quaternion Three.js -> quaternion Unity, involution. */
export const threeQuatToUnity = (q: QuatTuple): QuatTuple =>
  [-q[0], -q[1], q[2], q[3]];

/**
 * Cap (yaw, radians) : Unity mesure depuis +Z vers +X, Three.js
 * depuis -Z vers -X pour un yaw positif — le même cap visuel vaut
 * donc -yaw dans l'autre repère. Spawn Unity yaw 0 (face +Z) =
 * caméra Three.js yaw 0 (face -Z).
 */
export const unityYawRadToThree = (yaw: number): number => -yaw;
export const threeYawRadToUnity = (yaw: number): number => -yaw;

/**
 * Géométrie stockée en repère Unity -> géométrie Three.js : Z nié sur
 * positions et normales, sens de chaque triangle inversé (le miroir
 * renverse l'enroulement ; sans inversion, les faces avant deviennent
 * des faces arrière et l'éclairage/les ombres partent à l'envers).
 * UV inchangées (le texte reste lisible), groupes de sous-meshes
 * inchangés (l'échange reste dans chaque triangle). Retourne des
 * copies : les tableaux stockés (IndexedDB) ne sont jamais mutés.
 */
export function unityGeometryToThree(
  positions: Float32Array,
  normals: Float32Array | null,
  index: Uint32Array,
): { positions: Float32Array; normals: Float32Array | null; index: Uint32Array } {
  const pos = new Float32Array(positions);
  for (let i = 2; i < pos.length; i += 3) pos[i] = -(pos[i] ?? 0);
  let nor: Float32Array | null = null;
  if (normals) {
    nor = new Float32Array(normals);
    for (let i = 2; i < nor.length; i += 3) nor[i] = -(nor[i] ?? 0);
  }
  const idx = new Uint32Array(index);
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const b = idx[i + 1] ?? 0;
    idx[i + 1] = idx[i + 2] ?? 0;
    idx[i + 2] = b;
  }
  return { positions: pos, normals: nor, index: idx };
}
