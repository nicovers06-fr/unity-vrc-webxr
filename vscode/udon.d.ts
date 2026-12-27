// Déclarations de types TypeScript pour les APIs Udon# / Unity / VRChat,
// utilisées par le dialecte TypeScript -> UdonSharp de l'éditeur de map.
//
// Ce fichier est la source canonique, versionnée dans le repo. Le clone de
// VS Code (vscode/index.html) en embarque une copie identique, ouverte
// dans Monaco comme vrai fichier du workspace en lecture seule
// (types/udon.d.ts) : les identifiants légitimes (UdonSharpBehaviour,
// int, GameObject, Color, Debug.Log, Networking.LocalPlayer...) ne sont
// plus soulignés en rouge, l'autocomplétion / le survol Monaco profitent
// des mêmes déclarations, et « Atteindre la définition » (F12,
// Ctrl+clic) saute dans ce fichier à la déclaration visée.
// Un test (client/test-udon-types.ts) vérifie que la copie embarquée est
// identique à ce fichier et que des scripts types ne produisent aucun
// diagnostic, alors qu'une vraie erreur utilisateur en produit toujours.
//
// Ce fichier n'est PAS un script du projet : il n'est ni synchronisé comme
// script utilisateur (seuls Assets/Scripts/*.ts|*.cs le sont), ni exporté
// dans le zip VRChat. Il peut aussi servir tel quel dans un vrai VS Code
// (le placer à la racine du workspace TypeScript).
//
// Noms et membres vérifiés dans la documentation VRChat Creator
// (creators.vrchat.com/worlds/udon), la documentation UdonSharp et l'API
// Unity 2022.3 (version du SDK Worlds 3.10.7). Aucune API inventée : les
// classes Unity non exposées à Udon (SceneManager, Resources, PlayerPrefs)
// sont volontairement absentes.
//
// Approximations nécessaires du dialecte TypeScript (documentées aussi
// dans docs/utilisateur/scripts.md) :
// - int / float / double / byte... sont des alias de number, bool de
//   boolean : TypeScript ne distingue pas les nombres C#, la division
//   entière et le suffixe 1.5f n'existent pas dans le dialecte.
// - Les opérateurs C# surchargés (Vector3 + Vector3, Quaternion *
//   Vector3, Color * float) ne sont pas typables en TypeScript : écrire
//   new Vector3(a.x + b.x, ...) ou passer par Transform.Translate /
//   Vector3.Lerp. Le convertisseur laisserait passer l'opérateur vers le
//   C#, mais Monaco le soulignerait : c'est une limite du typage, pas du
//   script.
// - Les paramètres C# out / ref (Physics.Raycast, VRCJson.Try...) sont
//   déclarés en paramètre optionnel ordinaire : le résultat se lit sur
//   l'objet passé, comme en C# après l'appel.
// - Les champs publics sont réglés dans l'Inspector Unity et les
//   références C# sont nullables : en session éditeur de map (ou quand
//   Assets/Scripts/*.ts existe), le clone désactive donc
//   strictPropertyInitialization et strictNullChecks, et active
//   experimentalDecorators pour @UdonSynced. Les autres diagnostics
//   (identifiant inconnu, mauvais type d'argument...) restent actifs.
// - GetComponent<T>() est déclaré pour Monaco, mais le convertisseur
//   TypeScript -> Udon# refuse les génériques : préférer un champ typé
//   réglé dans l'Inspector, ou écrire le script en Udon# direct.
// - Image / Text / Animation fusionnent avec les interfaces DOM du même
//   nom (approximation inévitable dans un fichier de déclarations
//   globales) : leurs membres Unity sont utilisables en position de type.
// - La compilation Udon finale reste validée dans Unity + SDK Worlds :
//   ces déclarations décrivent l'API, elles ne compilent rien.

/* ------------------------------------------------------------------ */
/* Types primitifs du dialecte (alias C#)                              */
/* ------------------------------------------------------------------ */

/** Entier C# (alias de number : pas de division entière en TypeScript). */
declare type int = number;
/** Flottant simple précision C# (alias de number, sans suffixe f). */
declare type float = number;
/** Flottant double précision C# (alias de number). */
declare type double = number;
/** Booléen C# (alias de boolean). */
declare type bool = boolean;
/** Octet non signé C# (alias de number). */
declare type byte = number;
/** Octet signé C# (alias de number). */
declare type sbyte = number;
/** Entier court signé C# (alias de number). */
declare type short = number;
/** Entier court non signé C# (alias de number). */
declare type ushort = number;
/** Entier non signé C# (alias de number). */
declare type uint = number;
/** Entier long signé C# (alias de number). */
declare type long = number;
/** Entier long non signé C# (alias de number). */
declare type ulong = number;
/** Caractère C# (alias de string). */
declare type char = string;

/* ------------------------------------------------------------------ */
/* Attributs UdonSharp / Unity, écrits en décorateurs TypeScript       */
/* ------------------------------------------------------------------ */

/**
 * Champ synchronisé réseau ([UdonSynced] en Udon#). Écrire
 * @UdonSynced (ou // @UdonSynced) juste avant le champ ; le convertisseur
 * génère l'attribut C#. Penser Networking.SetOwner + RequestSerialization
 * (sync Manual) pour pousser une nouvelle valeur.
 */
declare function UdonSynced(...args: any[]): any;
/** [FieldChangeCallback("NomPropriete")] : callback quand le champ synchronisé change. */
declare function FieldChangeCallback(propertyName: string): any;
/** [UdonBehaviourSyncMode(BehaviourSyncMode.Manual)] sur la classe. */
declare function UdonBehaviourSyncMode(mode: BehaviourSyncMode): any;
/** Mode de synchronisation d'un UdonBehaviour. */
declare enum BehaviourSyncMode {
  None = 0,
  Continuous = 1,
  Manual = 2,
}
/** [SerializeField] : champ privé visible dans l'Inspector Unity. */
declare function SerializeField(...args: any[]): any;
/** [Header("Titre")] : titre de section dans l'Inspector Unity. */
declare function Header(header: string): any;
/** [Tooltip("...")] : aide au survol dans l'Inspector Unity. */
declare function Tooltip(tooltip: string): any;
/** [Range(min, max)] : curseur dans l'Inspector Unity. */
declare function Range(min: float, max: float): any;
/** [HideInInspector] : champ public masqué dans l'Inspector Unity. */
declare function HideInInspector(...args: any[]): any;
/** [RequireComponent(typeof(...))] : composant requis sur le même objet. */
declare function RequireComponent(...args: any[]): any;
/** [AddComponentMenu("...")] : entrée du menu Add Component. */
declare function AddComponentMenu(menuName: string): any;
/** [NetworkCallable] : méthode appelable par SendCustomNetworkEvent avec arguments (SDK récent). */
declare function NetworkCallable(...args: any[]): any;

/* ------------------------------------------------------------------ */
/* Base Unity : Object, Component, Behaviour, MonoBehaviour            */
/* ------------------------------------------------------------------ */

/**
 * UnityEngine.Object. Nommé UnityObject ici car Object est déjà le type
 * JavaScript/TypeScript ; le dialecte utilise object (minuscule) ou le
 * type concret du champ.
 */
declare class UnityObject {
  name: string;
  static Instantiate<T extends UnityObject>(original: T): T;
  static Instantiate<T extends UnityObject>(original: T, position: Vector3, rotation: Quaternion): T;
  static Instantiate<T extends UnityObject>(original: T, parent: Transform): T;
  static Instantiate<T extends UnityObject>(original: T, position: Vector3, rotation: Quaternion, parent: Transform): T;
  static Destroy(obj: UnityObject, delay?: float): void;
  static DontDestroyOnLoad(target: UnityObject): void;
  static FindObjectOfType<T extends UnityObject>(): T;
  static FindObjectsOfType<T extends UnityObject>(): T[];
  ToString(): string;
}

/** UnityEngine.Component : base de tout composant attaché à un GameObject. */
declare class Component extends UnityObject {
  readonly gameObject: GameObject;
  readonly transform: Transform;
  tag: string;
  CompareTag(tag: string): bool;
  GetComponent<T extends Component>(): T;
  GetComponent(type: string): Component;
  GetComponentInChildren<T extends Component>(includeInactive?: bool): T;
  GetComponentsInChildren<T extends Component>(includeInactive?: bool): T[];
  GetComponentInParent<T extends Component>(includeInactive?: bool): T;
  GetComponentsInParent<T extends Component>(includeInactive?: bool): T[];
}

/** UnityEngine.Behaviour : composant activable/désactivable. */
declare class Behaviour extends Component {
  enabled: bool;
  readonly isActiveAndEnabled: bool;
}

/** UnityEngine.ScriptableObject (rare en world, base de certains assets). */
declare class ScriptableObject extends UnityObject {
  static CreateInstance<T extends ScriptableObject>(): T;
}

/** UnityEngine.Collision : informations d'une collision physique. */
declare class Collision {
  readonly collider: Collider;
  readonly rigidbody: Rigidbody;
  readonly transform: Transform;
  readonly gameObject: GameObject;
  readonly relativeVelocity: Vector3;
  readonly impulse: Vector3;
  readonly contactCount: int;
  GetContact(index: int): ContactPoint;
}

/** UnityEngine.ContactPoint : un point de contact d'une collision. */
declare class ContactPoint {
  readonly point: Vector3;
  readonly normal: Vector3;
  readonly separation: float;
  readonly thisCollider: Collider;
  readonly otherCollider: Collider;
}

/** UnityEngine.ControllerColliderHit : collision d'un CharacterController. */
declare class ControllerColliderHit extends Collision {
  readonly point: Vector3;
  readonly normal: Vector3;
  readonly moveDirection: Vector3;
  readonly moveLength: float;
}

/**
 * UnityEngine.MonoBehaviour : messages Unity (Start, Update...) et base
 * de UdonSharpBehaviour. Invoke / coroutines n'existent pas en Udon :
 * utiliser SendCustomEventDelayedSeconds / DelayedFrames.
 */
declare class MonoBehaviour extends Behaviour {
  Awake(): void;
  Start(): void;
  OnEnable(): void;
  OnDisable(): void;
  Update(): void;
  FixedUpdate(): void;
  LateUpdate(): void;
  OnDestroy(): void;
  OnTriggerEnter(other: Collider): void;
  OnTriggerStay(other: Collider): void;
  OnTriggerExit(other: Collider): void;
  OnCollisionEnter(collision: Collision): void;
  OnCollisionStay(collision: Collision): void;
  OnCollisionExit(collision: Collision): void;
  OnControllerColliderHit(hit: ControllerColliderHit): void;
  OnParticleCollision(other: GameObject): void;
  OnMouseDown(): void;
  OnMouseUp(): void;
  OnMouseEnter(): void;
  OnMouseExit(): void;
  OnMouseDrag(): void;
  OnBecameVisible(): void;
  OnBecameInvisible(): void;
  OnApplicationFocus(hasFocus: bool): void;
  OnApplicationPause(pauseStatus: bool): void;
}

/* ------------------------------------------------------------------ */
/* GameObject et Transform                                             */
/* ------------------------------------------------------------------ */

/** UnityEngine.PrimitiveType : formes de GameObject.CreatePrimitive. */
declare enum PrimitiveType {
  Sphere = 0,
  Capsule = 1,
  Cylinder = 2,
  Cube = 3,
  Plane = 4,
  Quad = 5,
}

/** UnityEngine.GameObject : un objet de la scène et ses composants. */
declare class GameObject extends UnityObject {
  constructor(name?: string);
  readonly transform: Transform;
  readonly activeSelf: bool;
  readonly activeInHierarchy: bool;
  isStatic: bool;
  layer: int;
  tag: string;
  SetActive(value: bool): void;
  CompareTag(tag: string): bool;
  GetComponent<T extends Component>(): T;
  GetComponent(type: string): Component;
  GetComponentInChildren<T extends Component>(includeInactive?: bool): T;
  GetComponentsInChildren<T extends Component>(includeInactive?: bool): T[];
  GetComponentInParent<T extends Component>(includeInactive?: bool): T;
  GetComponentsInParent<T extends Component>(includeInactive?: bool): T[];
  AddComponent<T extends Component>(): T;
  static Find(name: string): GameObject;
  static FindWithTag(tag: string): GameObject;
  static FindGameObjectsWithTag(tag: string): GameObject[];
  static CreatePrimitive(type: PrimitiveType): GameObject;
}

/** UnityEngine.Transform : position, rotation, échelle et hiérarchie. */
declare class Transform extends Component {
  position: Vector3;
  localPosition: Vector3;
  rotation: Quaternion;
  localRotation: Quaternion;
  eulerAngles: Vector3;
  localEulerAngles: Vector3;
  localScale: Vector3;
  readonly lossyScale: Vector3;
  readonly forward: Vector3;
  readonly right: Vector3;
  readonly up: Vector3;
  parent: Transform;
  readonly root: Transform;
  readonly childCount: int;
  readonly hierarchyCount: int;
  Translate(translation: Vector3, relativeTo?: Space): void;
  Translate(x: float, y: float, z: float, relativeTo?: Space): void;
  Rotate(eulers: Vector3, relativeTo?: Space): void;
  Rotate(xAngle: float, yAngle: float, zAngle: float, relativeTo?: Space): void;
  RotateAround(point: Vector3, axis: Vector3, angle: float): void;
  LookAt(target: Transform, worldUp?: Vector3): void;
  LookAt(worldPosition: Vector3, worldUp?: Vector3): void;
  SetParent(parent: Transform, worldPositionStays?: bool): void;
  SetPositionAndRotation(position: Vector3, rotation: Quaternion): void;
  GetChild(index: int): Transform;
  Find(name: string): Transform;
  IsChildOf(parent: Transform): bool;
  DetachChildren(): void;
  TransformPoint(position: Vector3): Vector3;
  InverseTransformPoint(position: Vector3): Vector3;
  TransformDirection(direction: Vector3): Vector3;
  InverseTransformDirection(direction: Vector3): Vector3;
}

/** UnityEngine.Space : repère local ou monde (Transform.Translate/Rotate). */
declare enum Space {
  World = 0,
  Self = 1,
}

/** UnityEngine.RectTransform : Transform des éléments UI Canvas. */
declare class RectTransform extends Transform {
  anchoredPosition: Vector2;
  anchoredPosition3D: Vector3;
  sizeDelta: Vector2;
  anchorMin: Vector2;
  anchorMax: Vector2;
  pivot: Vector2;
  readonly rect: Rect;
  offsetMin: Vector2;
  offsetMax: Vector2;
  SetSizeWithCurrentAnchors(axis: RectTransformAxis, size: float): void;
}

/** Axe de RectTransform.SetSizeWithCurrentAnchors. */
declare enum RectTransformAxis {
  Horizontal = 0,
  Vertical = 1,
}

/* ------------------------------------------------------------------ */
/* Mathématiques Unity : vecteurs, quaternion, couleur, formes         */
/* ------------------------------------------------------------------ */

/** UnityEngine.Vector2 : vecteur / point 2D. */
declare class Vector2 {
  constructor(x?: float, y?: float);
  x: float;
  y: float;
  readonly magnitude: float;
  readonly sqrMagnitude: float;
  readonly normalized: Vector2;
  Set(newX: float, newY: float): void;
  Scale(scale: Vector2): void;
  Normalize(): void;
  ToString(): string;
  static readonly zero: Vector2;
  static readonly one: Vector2;
  static readonly up: Vector2;
  static readonly down: Vector2;
  static readonly left: Vector2;
  static readonly right: Vector2;
  static Distance(a: Vector2, b: Vector2): float;
  static Dot(a: Vector2, b: Vector2): float;
  static Lerp(a: Vector2, b: Vector2, t: float): Vector2;
  static MoveTowards(current: Vector2, target: Vector2, maxDistanceDelta: float): Vector2;
  static ClampMagnitude(vector: Vector2, maxLength: float): Vector2;
  static Angle(from: Vector2, to: Vector2): float;
  static SignedAngle(from: Vector2, to: Vector2): float;
  static Min(a: Vector2, b: Vector2): Vector2;
  static Max(a: Vector2, b: Vector2): Vector2;
  static Scale(a: Vector2, b: Vector2): Vector2;
  static Reflect(inDirection: Vector2, inNormal: Vector2): Vector2;
  static Perpendicular(inDirection: Vector2): Vector2;
}

/** UnityEngine.Vector3 : vecteur / point 3D (positions, directions). */
declare class Vector3 {
  constructor(x?: float, y?: float, z?: float);
  x: float;
  y: float;
  z: float;
  readonly magnitude: float;
  readonly sqrMagnitude: float;
  readonly normalized: Vector3;
  Set(newX: float, newY: float, newZ: float): void;
  Scale(scale: Vector3): void;
  Normalize(): void;
  ToString(): string;
  static readonly zero: Vector3;
  static readonly one: Vector3;
  static readonly up: Vector3;
  static readonly down: Vector3;
  static readonly left: Vector3;
  static readonly right: Vector3;
  static readonly forward: Vector3;
  static readonly back: Vector3;
  static readonly positiveInfinity: Vector3;
  static readonly negativeInfinity: Vector3;
  static Distance(a: Vector3, b: Vector3): float;
  static Dot(a: Vector3, b: Vector3): float;
  static Cross(a: Vector3, b: Vector3): Vector3;
  static Lerp(a: Vector3, b: Vector3, t: float): Vector3;
  static LerpUnclamped(a: Vector3, b: Vector3, t: float): Vector3;
  static Slerp(a: Vector3, b: Vector3, t: float): Vector3;
  static MoveTowards(current: Vector3, target: Vector3, maxDistanceDelta: float): Vector3;
  static RotateTowards(current: Vector3, target: Vector3, maxRadiansDelta: float, maxMagnitudeDelta: float): Vector3;
  static ClampMagnitude(vector: Vector3, maxLength: float): Vector3;
  static Angle(from: Vector3, to: Vector3): float;
  static SignedAngle(from: Vector3, to: Vector3, axis: Vector3): float;
  static Project(vector: Vector3, onNormal: Vector3): Vector3;
  static ProjectOnPlane(vector: Vector3, planeNormal: Vector3): Vector3;
  static Reflect(inDirection: Vector3, inNormal: Vector3): Vector3;
  static Min(a: Vector3, b: Vector3): Vector3;
  static Max(a: Vector3, b: Vector3): Vector3;
  static Scale(a: Vector3, b: Vector3): Vector3;
  /** C# : ref currentVelocity ; ici l'objet passé porte la vélocité. */
  static SmoothDamp(current: Vector3, target: Vector3, currentVelocity: Vector3, smoothTime: float, maxSpeed?: float, deltaTime?: float): Vector3;
}

/** UnityEngine.Vector4 : vecteur 4D (souvent paramètres de shader). */
declare class Vector4 {
  constructor(x?: float, y?: float, z?: float, w?: float);
  x: float;
  y: float;
  z: float;
  w: float;
  readonly magnitude: float;
  readonly sqrMagnitude: float;
  readonly normalized: Vector4;
  Set(newX: float, newY: float, newZ: float, newW: float): void;
  Scale(scale: Vector4): void;
  Normalize(): void;
  ToString(): string;
  static readonly zero: Vector4;
  static readonly one: Vector4;
  static Distance(a: Vector4, b: Vector4): float;
  static Dot(a: Vector4, b: Vector4): float;
  static Lerp(a: Vector4, b: Vector4, t: float): Vector4;
  static MoveTowards(current: Vector4, target: Vector4, maxDistanceDelta: float): Vector4;
  static Scale(a: Vector4, b: Vector4): Vector4;
  static Min(a: Vector4, b: Vector4): Vector4;
  static Max(a: Vector4, b: Vector4): Vector4;
}

/** UnityEngine.Quaternion : rotation 3D. */
declare class Quaternion {
  constructor(x?: float, y?: float, z?: float, w?: float);
  x: float;
  y: float;
  z: float;
  w: float;
  eulerAngles: Vector3;
  readonly normalized: Quaternion;
  Set(newX: float, newY: float, newZ: float, newW: float): void;
  SetLookRotation(view: Vector3, up?: Vector3): void;
  ToString(): string;
  static readonly identity: Quaternion;
  static Euler(x: float, y: float, z: float): Quaternion;
  static Euler(euler: Vector3): Quaternion;
  static AngleAxis(angle: float, axis: Vector3): Quaternion;
  static LookRotation(forward: Vector3, upwards?: Vector3): Quaternion;
  static Lerp(a: Quaternion, b: Quaternion, t: float): Quaternion;
  static Slerp(a: Quaternion, b: Quaternion, t: float): Quaternion;
  static RotateTowards(from: Quaternion, to: Quaternion, maxDegreesDelta: float): Quaternion;
  static Angle(a: Quaternion, b: Quaternion): float;
  static Dot(a: Quaternion, b: Quaternion): float;
  static Inverse(rotation: Quaternion): Quaternion;
  static Normalize(q: Quaternion): Quaternion;
  static FromToRotation(fromDirection: Vector3, toDirection: Vector3): Quaternion;
}

/** UnityEngine.Color : couleur RGBA en flottants 0..1. */
declare class Color {
  constructor(r?: float, g?: float, b?: float, a?: float);
  r: float;
  g: float;
  b: float;
  a: float;
  readonly grayscale: float;
  readonly maxColorComponent: float;
  ToString(): string;
  static readonly red: Color;
  static readonly green: Color;
  static readonly blue: Color;
  static readonly white: Color;
  static readonly black: Color;
  static readonly yellow: Color;
  static readonly cyan: Color;
  static readonly magenta: Color;
  static readonly gray: Color;
  static readonly grey: Color;
  static readonly clear: Color;
  static Lerp(a: Color, b: Color, t: float): Color;
  static LerpUnclamped(a: Color, b: Color, t: float): Color;
  static HSVToRGB(H: float, S: float, V: float, hdr?: bool): Color;
  /** C# : out H, S, V ; ici les valeurs reviennent dans un objet. */
  static RGBToHSV(rgbColor: Color): { H: float; S: float; V: float };
}

/** UnityEngine.Color32 : couleur RGBA en octets 0..255. */
declare class Color32 {
  constructor(r?: byte, g?: byte, b?: byte, a?: byte);
  r: byte;
  g: byte;
  b: byte;
  a: byte;
  ToString(): string;
  static Lerp(a: Color32, b: Color32, t: float): Color32;
}

/** UnityEngine.ColorUtility : conversions couleur <-> hexadécimal. */
declare class ColorUtility {
  /** C# : out color ; ici l'objet passé reçoit la couleur parsée. */
  static TryParseHtmlString(htmlString: string, color?: Color): bool;
  static ToHtmlStringRGB(color: Color): string;
  static ToHtmlStringRGBA(color: Color): string;
}

/** UnityEngine.Rect : rectangle 2D (UI, zones). */
declare class Rect {
  constructor(x?: float, y?: float, width?: float, height?: float);
  x: float;
  y: float;
  width: float;
  height: float;
  position: Vector2;
  size: Vector2;
  center: Vector2;
  readonly min: Vector2;
  readonly max: Vector2;
  readonly xMin: float;
  readonly xMax: float;
  readonly yMin: float;
  readonly yMax: float;
  Contains(point: Vector2): bool;
  Overlaps(other: Rect): bool;
  Set(x: float, y: float, width: float, height: float): void;
  ToString(): string;
}

/** UnityEngine.Bounds : boîte englobante alignée sur les axes. */
declare class Bounds {
  constructor(center?: Vector3, size?: Vector3);
  center: Vector3;
  size: Vector3;
  extents: Vector3;
  readonly min: Vector3;
  readonly max: Vector3;
  Contains(point: Vector3): bool;
  Intersects(bounds: Bounds): bool;
  Encapsulate(point: Vector3): void;
  Expand(amount: float): void;
  ClosestPoint(point: Vector3): Vector3;
  ToString(): string;
}

/** UnityEngine.Ray : rayon origine + direction (Physics.Raycast). */
declare class Ray {
  constructor(origin?: Vector3, direction?: Vector3);
  origin: Vector3;
  direction: Vector3;
  GetPoint(distance: float): Vector3;
  ToString(): string;
}

/** UnityEngine.Plane : plan infini normal + distance. */
declare class Plane {
  constructor(inNormal?: Vector3, inPoint?: Vector3);
  normal: Vector3;
  distance: float;
  GetDistanceToPoint(point: Vector3): float;
  GetSide(point: Vector3): bool;
  ClosestPointOnPlane(point: Vector3): Vector3;
  /** C# : out enter ; ici la distance revient en valeur de retour. */
  Raycast(ray: Ray): float;
  Flip(): void;
}

/** UnityEngine.Matrix4x4 : matrice de transformation 4x4. */
declare class Matrix4x4 {
  readonly determinant: float;
  readonly inverse: Matrix4x4;
  readonly transpose: Matrix4x4;
  MultiplyPoint(point: Vector3): Vector3;
  MultiplyPoint3x4(point: Vector3): Vector3;
  MultiplyVector(vector: Vector3): Vector3;
  GetColumn(index: int): Vector4;
  GetRow(index: int): Vector4;
  SetColumn(index: int, column: Vector4): void;
  SetRow(index: int, row: Vector4): void;
  ToString(): string;
  static readonly identity: Matrix4x4;
  static readonly zero: Matrix4x4;
  static TRS(pos: Vector3, q: Quaternion, s: Vector3): Matrix4x4;
  static Translate(vector: Vector3): Matrix4x4;
  static Rotate(q: Quaternion): Matrix4x4;
  static Scale(vector: Vector3): Matrix4x4;
  static LookAt(from: Vector3, to: Vector3, up: Vector3): Matrix4x4;
  static Inverse(m: Matrix4x4): Matrix4x4;
  static Transpose(m: Matrix4x4): Matrix4x4;
}

/** UnityEngine.LayerMask : masque de layers pour la physique. */
declare class LayerMask {
  value: int;
  static GetMask(...layerNames: string[]): int;
  static NameToLayer(layerName: string): int;
  static LayerToName(layer: int): string;
}

/** UnityEngine.AnimationCurve : courbe d'animation éditable. */
declare class AnimationCurve {
  constructor(...keys: Keyframe[]);
  readonly length: int;
  Evaluate(time: float): float;
  AddKey(time: float, value: float): int;
  RemoveKey(index: int): void;
  static Linear(timeStart: float, valueStart: float, timeEnd: float, valueEnd: float): AnimationCurve;
  static EaseInOut(timeStart: float, valueStart: float, timeEnd: float, valueEnd: float): AnimationCurve;
  static Constant(timeStart: float, timeEnd: float, value: float): AnimationCurve;
}

/** UnityEngine.Keyframe : un point d'une AnimationCurve. */
declare class Keyframe {
  constructor(time?: float, value?: float, inTangent?: float, outTangent?: float);
  time: float;
  value: float;
  inTangent: float;
  outTangent: float;
}

/* ------------------------------------------------------------------ */
/* Services Unity statiques : Debug, Time, Mathf, Random, Input...     */
/* ------------------------------------------------------------------ */

/** UnityEngine.Debug : journal de la console Unity / VRChat. */
declare class Debug {
  static Log(message: any, context?: UnityObject): void;
  static LogWarning(message: any, context?: UnityObject): void;
  static LogError(message: any, context?: UnityObject): void;
  static LogException(exception: any, context?: UnityObject): void;
  static DrawLine(start: Vector3, end: Vector3, color?: Color, duration?: float): void;
  static DrawRay(start: Vector3, dir: Vector3, color?: Color, duration?: float): void;
}

/** UnityEngine.Time : horloge du jeu (secondes). */
declare class Time {
  static readonly time: float;
  static readonly deltaTime: float;
  static readonly fixedDeltaTime: float;
  static readonly unscaledDeltaTime: float;
  static readonly smoothDeltaTime: float;
  static readonly realtimeSinceStartup: float;
  static readonly timeSinceLevelLoad: float;
  static readonly frameCount: int;
  static timeScale: float;
  static maximumDeltaTime: float;
  static fixedTime: float;
}

/** UnityEngine.Mathf : fonctions mathématiques flottantes. */
declare class Mathf {
  static readonly PI: float;
  static readonly Infinity: float;
  static readonly NegativeInfinity: float;
  static readonly Deg2Rad: float;
  static readonly Rad2Deg: float;
  static readonly Epsilon: float;
  static Abs(f: float): float;
  static Sign(f: float): float;
  static Min(a: float, b: float): float;
  static Max(a: float, b: float): float;
  static Clamp(value: float, min: float, max: float): float;
  static Clamp01(value: float): float;
  static Lerp(a: float, b: float, t: float): float;
  static LerpUnclamped(a: float, b: float, t: float): float;
  static LerpAngle(a: float, b: float, t: float): float;
  static InverseLerp(a: float, b: float, value: float): float;
  static SmoothStep(from: float, to: float, t: float): float;
  static MoveTowards(current: float, target: float, maxDelta: float): float;
  static MoveTowardsAngle(current: float, target: float, maxDelta: float): float;
  static PingPong(t: float, length: float): float;
  static Repeat(t: float, length: float): float;
  static Round(f: float): float;
  static Floor(f: float): float;
  static Ceil(f: float): float;
  static RoundToInt(f: float): int;
  static FloorToInt(f: float): int;
  static CeilToInt(f: float): int;
  static Sqrt(f: float): float;
  static Pow(f: float, p: float): float;
  static Exp(power: float): float;
  static Log(f: float, p?: float): float;
  static Log10(f: float): float;
  static Sin(f: float): float;
  static Cos(f: float): float;
  static Tan(f: float): float;
  static Asin(f: float): float;
  static Acos(f: float): float;
  static Atan(f: float): float;
  static Atan2(y: float, x: float): float;
  static Approximately(a: float, b: float): bool;
  static DeltaAngle(current: float, target: float): float;
  /** C# : ref currentVelocity ; ici l'objet passé porte la vélocité. */
  static SmoothDamp(current: float, target: float, currentVelocity: float, smoothTime: float, maxSpeed?: float, deltaTime?: float): float;
  static SmoothDampAngle(current: float, target: float, currentVelocity: float, smoothTime: float, maxSpeed?: float, deltaTime?: float): float;
}

/** UnityEngine.Random : hasard (Range max exclusif pour les entiers). */
declare class Random {
  static readonly value: float;
  static readonly insideUnitSphere: Vector3;
  static readonly insideUnitCircle: Vector2;
  static readonly onUnitSphere: Vector3;
  static readonly rotation: Quaternion;
  static Range(min: float, max: float): float;
  static InitState(seed: int): void;
  static ColorHSV(hueMin?: float, hueMax?: float, saturationMin?: float, saturationMax?: float, valueMin?: float, valueMax?: float, alphaMin?: float, alphaMax?: float): Color;
}

/** UnityEngine.KeyCode : touches clavier / manette (sous-ensemble courant). */
declare enum KeyCode {
  None = 0,
  Backspace = 8,
  Tab = 9,
  Return = 13,
  Escape = 27,
  Space = 32,
  Alpha0 = 48,
  Alpha1 = 49,
  Alpha2 = 50,
  Alpha3 = 51,
  Alpha4 = 52,
  Alpha5 = 53,
  Alpha6 = 54,
  Alpha7 = 55,
  Alpha8 = 56,
  Alpha9 = 57,
  A = 97,
  B = 98,
  C = 99,
  D = 100,
  E = 101,
  F = 102,
  G = 103,
  H = 104,
  I = 105,
  J = 106,
  K = 107,
  L = 108,
  M = 109,
  N = 110,
  O = 111,
  P = 112,
  Q = 113,
  R = 114,
  S = 115,
  T = 116,
  U = 117,
  V = 118,
  W = 119,
  X = 120,
  Y = 121,
  Z = 122,
  F1 = 282,
  F2 = 283,
  F3 = 284,
  F4 = 285,
  F5 = 286,
  F6 = 287,
  F7 = 288,
  F8 = 289,
  F9 = 290,
  F10 = 291,
  F11 = 292,
  F12 = 293,
  LeftShift = 304,
  RightShift = 303,
  LeftControl = 306,
  RightControl = 305,
  LeftAlt = 308,
  RightAlt = 307,
  UpArrow = 273,
  DownArrow = 274,
  RightArrow = 275,
  LeftArrow = 276,
  Insert = 277,
  Home = 278,
  End = 279,
  PageUp = 280,
  PageDown = 281,
  Delete = 127,
  Mouse0 = 323,
  Mouse1 = 324,
  Mouse2 = 325,
  JoystickButton0 = 330,
  JoystickButton1 = 331,
  JoystickButton2 = 332,
  JoystickButton3 = 333,
}

/** UnityEngine.Input : clavier / souris / axes (desktop surtout). */
declare class Input {
  static readonly mousePosition: Vector3;
  static readonly anyKey: bool;
  static readonly anyKeyDown: bool;
  static readonly touchCount: int;
  static GetKey(key: KeyCode): bool;
  static GetKey(name: string): bool;
  static GetKeyDown(key: KeyCode): bool;
  static GetKeyDown(name: string): bool;
  static GetKeyUp(key: KeyCode): bool;
  static GetKeyUp(name: string): bool;
  static GetMouseButton(button: int): bool;
  static GetMouseButtonDown(button: int): bool;
  static GetMouseButtonUp(button: int): bool;
  static GetAxis(axisName: string): float;
  static GetAxisRaw(axisName: string): float;
  static GetButton(buttonName: string): bool;
  static GetButtonDown(buttonName: string): bool;
  static GetButtonUp(buttonName: string): bool;
}

/** UnityEngine.RuntimePlatform : plateforme d'exécution (sous-ensemble). */
declare enum RuntimePlatform {
  OSXEditor = 0,
  OSXPlayer = 1,
  WindowsPlayer = 2,
  WindowsEditor = 7,
  Android = 11,
  LinuxPlayer = 13,
  LinuxEditor = 16,
  WebGLPlayer = 17,
}

/** UnityEngine.Application : informations sur l'application. */
declare class Application {
  static readonly platform: RuntimePlatform;
  static readonly isEditor: bool;
  static readonly isPlaying: bool;
  static readonly isMobilePlatform: bool;
  static readonly version: string;
  static readonly unityVersion: string;
  static targetFrameRate: int;
  static Quit(): void;
}

/** UnityEngine.CursorLockMode : verrouillage du curseur souris. */
declare enum CursorLockMode {
  None = 0,
  Locked = 1,
  Confined = 2,
}

/** UnityEngine.Cursor : curseur souris (desktop). */
declare class Cursor {
  static visible: bool;
  static lockState: CursorLockMode;
}

/** System.Convert : conversions de types, exposé à Udon. */
declare class Convert {
  static ToBoolean(value: any): bool;
  static ToByte(value: any): byte;
  static ToChar(value: any): char;
  static ToDouble(value: any): double;
  static ToInt32(value: any): int;
  static ToInt64(value: any): long;
  static ToSingle(value: any): float;
  static ToString(value: any): string;
  static ToUInt32(value: any): uint;
}

/** System.DateTime : date et heure. */
declare class DateTime {
  static readonly Now: DateTime;
  static readonly UtcNow: DateTime;
  static readonly Today: DateTime;
  readonly Year: int;
  readonly Month: int;
  readonly Day: int;
  readonly Hour: int;
  readonly Minute: int;
  readonly Second: int;
  readonly Millisecond: int;
  ToString(): string;
}

/** System.TimeSpan : durée. */
declare class TimeSpan {
  readonly TotalSeconds: double;
  readonly TotalMilliseconds: double;
  readonly TotalMinutes: double;
  readonly TotalHours: double;
  readonly TotalDays: double;
  static FromSeconds(value: double): TimeSpan;
  static FromMilliseconds(value: double): TimeSpan;
  static FromMinutes(value: double): TimeSpan;
  ToString(): string;
}

/* ------------------------------------------------------------------ */
/* Physique Unity                                                      */
/* ------------------------------------------------------------------ */

/** UnityEngine.QueryTriggerInteraction : triggers dans les raycasts. */
declare enum QueryTriggerInteraction {
  UseGlobal = 0,
  Ignore = 1,
  Collide = 2,
}

/** UnityEngine.RaycastHit : résultat d'un raycast physique. */
declare class RaycastHit {
  readonly point: Vector3;
  readonly normal: Vector3;
  readonly distance: float;
  readonly collider: Collider;
  readonly rigidbody: Rigidbody;
  readonly transform: Transform;
  readonly textureCoord: Vector2;
  readonly barycentricCoordinate: Vector3;
}

/**
 * UnityEngine.Physics : raycasts et requêtes physiques.
 * C# : Physics.Raycast(ray, out hit, maxDistance) ; dans le dialecte,
 * passer un RaycastHit en deuxième argument, il reçoit le résultat.
 */
declare class Physics {
  static gravity: Vector3;
  static queriesHitTriggers: bool;
  static Raycast(ray: Ray, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static Raycast(ray: Ray, hitInfo: RaycastHit, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static Raycast(origin: Vector3, direction: Vector3, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static Raycast(origin: Vector3, direction: Vector3, hitInfo: RaycastHit, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static RaycastAll(ray: Ray, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): RaycastHit[];
  static Linecast(start: Vector3, end: Vector3, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static SphereCast(ray: Ray, radius: float, maxDistance?: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static OverlapSphere(position: Vector3, radius: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): Collider[];
  static OverlapBox(center: Vector3, halfExtents: Vector3, orientation?: Quaternion, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): Collider[];
  static CheckSphere(position: Vector3, radius: float, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static CheckBox(center: Vector3, halfExtents: Vector3, orientation?: Quaternion, layerMask?: int, queryTriggerInteraction?: QueryTriggerInteraction): bool;
  static IgnoreCollision(collider1: Collider, collider2: Collider, ignore?: bool): void;
  static GetIgnoreLayerCollision(layer1: int, layer2: int): bool;
  static IgnoreLayerCollision(layer1: int, layer2: int, ignore?: bool): void;
}

/** UnityEngine.PhysicMaterial : frottement et rebond d'un collider. */
declare class PhysicMaterial extends UnityObject {
  dynamicFriction: float;
  staticFriction: float;
  bounciness: float;
}

/** UnityEngine.Collider : forme de collision / trigger. */
declare class Collider extends Component {
  enabled: bool;
  isTrigger: bool;
  readonly attachedRigidbody: Rigidbody;
  readonly bounds: Bounds;
  material: PhysicMaterial;
  sharedMaterial: PhysicMaterial;
  ClosestPoint(position: Vector3): Vector3;
  Raycast(ray: Ray, hitInfo: RaycastHit, maxDistance: float): bool;
}

/** UnityEngine.BoxCollider : collider boîte. */
declare class BoxCollider extends Collider {
  center: Vector3;
  size: Vector3;
}

/** UnityEngine.SphereCollider : collider sphère. */
declare class SphereCollider extends Collider {
  center: Vector3;
  radius: float;
}

/** UnityEngine.CapsuleCollider : collider capsule. */
declare class CapsuleCollider extends Collider {
  center: Vector3;
  radius: float;
  height: float;
  direction: int;
}

/** UnityEngine.MeshCollider : collider sur la géométrie d'un mesh. */
declare class MeshCollider extends Collider {
  sharedMesh: Mesh;
  convex: bool;
}

/** UnityEngine.ForceMode : mode d'application d'une force. */
declare enum ForceMode {
  Force = 0,
  Acceleration = 1,
  Impulse = 2,
  VelocityChange = 3,
}

/** UnityEngine.RigidbodyConstraints : axes figés d'un Rigidbody. */
declare enum RigidbodyConstraints {
  None = 0,
  FreezePositionX = 2,
  FreezePositionY = 4,
  FreezePositionZ = 8,
  FreezeRotationX = 16,
  FreezeRotationY = 32,
  FreezeRotationZ = 64,
  FreezePosition = 14,
  FreezeRotation = 112,
  FreezeAll = 126,
}

/** UnityEngine.CollisionDetectionMode : détection de collision. */
declare enum CollisionDetectionMode {
  Discrete = 0,
  Continuous = 1,
  ContinuousDynamic = 2,
  ContinuousSpeculative = 3,
}

/** UnityEngine.Rigidbody : corps physique dynamique. */
declare class Rigidbody extends Component {
  velocity: Vector3;
  angularVelocity: Vector3;
  mass: float;
  drag: float;
  angularDrag: float;
  useGravity: bool;
  isKinematic: bool;
  freezeRotation: bool;
  detectCollisions: bool;
  constraints: RigidbodyConstraints;
  collisionDetectionMode: CollisionDetectionMode;
  position: Vector3;
  rotation: Quaternion;
  centerOfMass: Vector3;
  readonly worldCenterOfMass: Vector3;
  maxAngularVelocity: float;
  sleepThreshold: float;
  AddForce(force: Vector3, mode?: ForceMode): void;
  AddForceAtPosition(force: Vector3, position: Vector3, mode?: ForceMode): void;
  AddTorque(torque: Vector3, mode?: ForceMode): void;
  AddExplosionForce(explosionForce: float, explosionPosition: Vector3, explosionRadius: float, upwardsModifier?: float, mode?: ForceMode): void;
  MovePosition(position: Vector3): void;
  MoveRotation(rotation: Quaternion): void;
  Sleep(): void;
  WakeUp(): void;
  IsSleeping(): bool;
  GetPointVelocity(worldPoint: Vector3): Vector3;
  ClosestPointOnBounds(position: Vector3): Vector3;
}

/** UnityEngine.CollisionFlags : résultat de CharacterController.Move. */
declare enum CollisionFlags {
  None = 0,
  Sides = 1,
  Above = 2,
  Below = 4,
  CollidedSides = 1,
  CollidedAbove = 2,
  CollidedBelow = 4,
}

/** UnityEngine.CharacterController : contrôleur de personnage capsule. */
declare class CharacterController extends Collider {
  readonly isGrounded: bool;
  readonly velocity: Vector3;
  height: float;
  radius: float;
  center: Vector3;
  slopeLimit: float;
  stepOffset: float;
  skinWidth: float;
  minMoveDistance: float;
  Move(motion: Vector3): CollisionFlags;
  SimpleMove(speed: Vector3): bool;
}

/** UnityEngine.Joint : liaison physique de base. */
declare class Joint extends Component {
  connectedBody: Rigidbody;
  breakForce: float;
  breakTorque: float;
  readonly currentForce: Vector3;
  readonly currentTorque: Vector3;
}

/** UnityEngine.HingeJoint : charnière (porte, levier). */
declare class HingeJoint extends Joint {
  anchor: Vector3;
  axis: Vector3;
  useLimits: bool;
  useMotor: bool;
  useSpring: bool;
  readonly angle: float;
  readonly velocity: float;
}

/** UnityEngine.SpringJoint : ressort physique. */
declare class SpringJoint extends Joint {
  anchor: Vector3;
  spring: float;
  damper: float;
  minDistance: float;
  maxDistance: float;
}

/** UnityEngine.FixedJoint : liaison rigide. */
declare class FixedJoint extends Joint {
  anchor: Vector3;
}

/* ------------------------------------------------------------------ */
/* Rendu, matériaux, textures                                          */
/* ------------------------------------------------------------------ */

/** UnityEngine.Shader : programme de rendu d'un matériau. */
declare class Shader extends UnityObject {
  static Find(name: string): Shader;
  readonly isSupported: bool;
}

/** UnityEngine.Texture : base des textures. */
declare class Texture extends UnityObject {
  width: int;
  height: int;
  readonly isReadable: bool;
}

/** UnityEngine.Texture2D : texture 2D modifiable par code. */
declare class Texture2D extends Texture {
  constructor(width: int, height: int);
  GetPixel(x: int, y: int): Color;
  SetPixel(x: int, y: int, color: Color): void;
  GetPixels(): Color[];
  SetPixels(colors: Color[]): void;
  Apply(updateMipmaps?: bool, makeNoLongerReadable?: bool): void;
  static readonly blackTexture: Texture2D;
  static readonly whiteTexture: Texture2D;
}

/** UnityEngine.Sprite : image 2D pour l'UI. */
declare class Sprite extends UnityObject {
  readonly texture: Texture2D;
  readonly rect: Rect;
  readonly pivot: Vector2;
  readonly bounds: Bounds;
  static Create(texture: Texture2D, rect: Rect, pivot: Vector2, pixelsPerUnit?: float): Sprite;
}

/** UnityEngine.Font : police de caractères (UI legacy). */
declare class Font extends UnityObject {
  readonly fontSize: int;
}

/** UnityEngine.Material : matériau de rendu, paramètres de shader. */
declare class Material extends UnityObject {
  constructor(shader: Shader);
  shader: Shader;
  color: Color;
  mainTexture: Texture;
  mainTextureOffset: Vector2;
  mainTextureScale: Vector2;
  renderQueue: int;
  SetColor(name: string, value: Color): void;
  GetColor(name: string): Color;
  SetFloat(name: string, value: float): void;
  GetFloat(name: string): float;
  SetInt(name: string, value: int): void;
  GetInt(name: string): int;
  SetVector(name: string, value: Vector4): void;
  GetVector(name: string): Vector4;
  SetTexture(name: string, value: Texture): void;
  GetTexture(name: string): Texture;
  SetTextureOffset(name: string, value: Vector2): void;
  SetTextureScale(name: string, value: Vector2): void;
  HasProperty(name: string): bool;
  EnableKeyword(keyword: string): void;
  DisableKeyword(keyword: string): void;
  IsKeywordEnabled(keyword: string): bool;
  CopyPropertiesFromMaterial(mat: Material): void;
}

/** UnityEngine.Mesh : géométrie (sommets, triangles, UV). */
declare class Mesh extends UnityObject {
  vertices: Vector3[];
  normals: Vector3[];
  uv: Vector2[];
  triangles: int[];
  colors: Color[];
  bounds: Bounds;
  readonly vertexCount: int;
  readonly isReadable: bool;
  Clear(): void;
  RecalculateNormals(): void;
  RecalculateBounds(): void;
  RecalculateTangents(): void;
}

/** UnityEngine.MeshFilter : porte le Mesh rendu par un MeshRenderer. */
declare class MeshFilter extends Component {
  mesh: Mesh;
  sharedMesh: Mesh;
}

/** UnityEngine.Renderer : base des composants qui dessinent. */
declare class Renderer extends Component {
  enabled: bool;
  material: Material;
  sharedMaterial: Material;
  materials: Material[];
  sharedMaterials: Material[];
  readonly bounds: Bounds;
  readonly isVisible: bool;
  sortingOrder: int;
  sortingLayerName: string;
  shadowCastingMode: ShadowCastingMode;
  receiveShadows: bool;
}

/** UnityEngine.Rendering.ShadowCastingMode : ombres projetées. */
declare enum ShadowCastingMode {
  Off = 0,
  On = 1,
  TwoSided = 2,
  ShadowsOnly = 3,
}

/** UnityEngine.MeshRenderer : rend un MeshFilter. */
declare class MeshRenderer extends Renderer {
}

/** UnityEngine.SkinnedMeshRenderer : mesh déformé par un squelette. */
declare class SkinnedMeshRenderer extends Renderer {
  sharedMesh: Mesh;
  rootBone: Transform;
  bones: Transform[];
  quality: SkinQuality;
  updateWhenOffscreen: bool;
}

/** UnityEngine.SkinQuality : qualité de skinning. */
declare enum SkinQuality {
  Auto = 0,
  Bone1 = 1,
  Bone2 = 2,
  Bone4 = 4,
}

/** UnityEngine.LineRenderer : ligne 3D entre points. */
declare class LineRenderer extends Renderer {
  positionCount: int;
  startWidth: float;
  endWidth: float;
  widthMultiplier: float;
  startColor: Color;
  endColor: Color;
  useWorldSpace: bool;
  loop: bool;
  numCornerVertices: int;
  numCapVertices: int;
  SetPosition(index: int, position: Vector3): void;
  GetPosition(index: int): Vector3;
  SetPositions(positions: Vector3[]): void;
  GetPositions(positions: Vector3[]): int;
  Simplify(tolerance: float): void;
}

/** UnityEngine.TrailRenderer : traînée derrière un objet en mouvement. */
declare class TrailRenderer extends Renderer {
  time: float;
  startWidth: float;
  endWidth: float;
  widthMultiplier: float;
  startColor: Color;
  endColor: Color;
  emitting: bool;
  readonly positionCount: int;
  Clear(): void;
  SetPosition(index: int, position: Vector3): void;
  GetPosition(index: int): Vector3;
}

/** UnityEngine.TextMesh : texte 3D simple (legacy). */
declare class TextMesh extends Component {
  text: string;
  fontSize: int;
  characterSize: float;
  color: Color;
  font: Font;
  anchor: TextAnchor;
  alignment: TextAlignment;
}

/** UnityEngine.TextAnchor : ancrage d'un TextMesh. */
declare enum TextAnchor {
  UpperLeft = 0,
  UpperCenter = 1,
  UpperRight = 2,
  MiddleLeft = 3,
  MiddleCenter = 4,
  MiddleRight = 5,
  LowerLeft = 6,
  LowerCenter = 7,
  LowerRight = 8,
}

/** UnityEngine.TextAlignment : alignement d'un TextMesh. */
declare enum TextAlignment {
  Left = 0,
  Center = 1,
  Right = 2,
}

/* ------------------------------------------------------------------ */
/* Lumière, caméra, audio, animation, particules                       */
/* ------------------------------------------------------------------ */

/** UnityEngine.LightType : type de lumière. */
declare enum LightType {
  Spot = 0,
  Directional = 1,
  Point = 2,
  Area = 3,
  Rectangle = 3,
  Disc = 4,
}

/** UnityEngine.LightShadows : ombres d'une lumière. */
declare enum LightShadows {
  None = 0,
  Hard = 1,
  Soft = 2,
}

/** UnityEngine.Light : source de lumière. */
declare class Light extends Behaviour {
  type: LightType;
  color: Color;
  intensity: float;
  range: float;
  spotAngle: float;
  innerSpotAngle: float;
  shadows: LightShadows;
  shadowStrength: float;
  bounceIntensity: float;
  cullingMask: int;
  cookie: Texture;
  flare: Flare;
}

/** UnityEngine.Flare : halo lumineux. */
declare class Flare extends UnityObject {
}

/** UnityEngine.CameraClearFlags : effacement avant rendu caméra. */
declare enum CameraClearFlags {
  Skybox = 1,
  Color = 2,
  SolidColor = 2,
  Depth = 3,
  Nothing = 4,
}

/** UnityEngine.Camera : caméra de rendu (Camera.main). */
declare class Camera extends Behaviour {
  static readonly main: Camera;
  static readonly current: Camera;
  static readonly allCamerasCount: int;
  fieldOfView: float;
  nearClipPlane: float;
  farClipPlane: float;
  aspect: float;
  orthographic: bool;
  orthographicSize: float;
  backgroundColor: Color;
  clearFlags: CameraClearFlags;
  cullingMask: int;
  depth: float;
  readonly pixelWidth: int;
  readonly pixelHeight: int;
  readonly velocity: Vector3;
  ScreenToWorldPoint(position: Vector3): Vector3;
  WorldToScreenPoint(position: Vector3): Vector3;
  ViewportToWorldPoint(position: Vector3): Vector3;
  WorldToViewportPoint(position: Vector3): Vector3;
  ScreenPointToRay(position: Vector3): Ray;
  ViewportPointToRay(position: Vector3): Ray;
}

/** UnityEngine.AudioClip : son chargé. */
declare class AudioClip extends UnityObject {
  readonly length: float;
  readonly samples: int;
  readonly frequency: int;
  readonly channels: int;
  readonly loadInBackground: bool;
}

/** UnityEngine.AudioSource : lecture de sons 2D / 3D spatialisés. */
declare class AudioSource extends Behaviour {
  clip: AudioClip;
  volume: float;
  pitch: float;
  loop: bool;
  mute: bool;
  playOnAwake: bool;
  spatialBlend: float;
  minDistance: float;
  maxDistance: float;
  dopplerLevel: float;
  spread: float;
  rolloffMode: AudioRolloffMode;
  time: float;
  readonly isPlaying: bool;
  readonly isVirtual: bool;
  Play(delay?: float): void;
  PlayDelayed(delay: float): void;
  PlayScheduled(time: double): void;
  PlayOneShot(clip: AudioClip, volumeScale?: float): void;
  Pause(): void;
  UnPause(): void;
  Stop(): void;
  static PlayClipAtPoint(clip: AudioClip, position: Vector3, volume?: float): void;
}

/** UnityEngine.AudioRolloffMode : atténuation du son avec la distance. */
declare enum AudioRolloffMode {
  Logarithmic = 0,
  Linear = 1,
  Custom = 2,
}

/** UnityEngine.AudioListener : oreille de la scène (volume global). */
declare class AudioListener extends Behaviour {
  static volume: float;
  static pause: bool;
}

/** UnityEngine.AnimatorStateInfo : état courant d'un Animator. */
declare class AnimatorStateInfo {
  readonly normalizedTime: float;
  readonly length: float;
  readonly speed: float;
  readonly fullPathHash: int;
  readonly shortNameHash: int;
  IsName(name: string): bool;
  IsTag(tag: string): bool;
}

/** UnityEngine.Animator : machine à états d'animation. */
declare class Animator extends Behaviour {
  speed: float;
  readonly isInitialized: bool;
  readonly hasRootMotion: bool;
  applyRootMotion: bool;
  updateMode: AnimatorUpdateMode;
  cullingMode: AnimatorCullingMode;
  GetBool(name: string): bool;
  SetBool(name: string, value: bool): void;
  GetFloat(name: string): float;
  SetFloat(name: string, value: float, dampTime?: float, deltaTime?: float): void;
  GetInteger(name: string): int;
  SetInteger(name: string, value: int): void;
  SetTrigger(name: string): void;
  ResetTrigger(name: string): void;
  Play(stateName: string, layer?: int, normalizedTime?: float): void;
  CrossFade(stateName: string, normalizedTransitionDuration: float, layer?: int, normalizedTimeOffset?: float): void;
  GetCurrentAnimatorStateInfo(layerIndex: int): AnimatorStateInfo;
  GetNextAnimatorStateInfo(layerIndex: int): AnimatorStateInfo;
  IsInTransition(layerIndex: int): bool;
  Rebind(): void;
  Update(deltaTime: float): void;
}

/** UnityEngine.AnimatorUpdateMode : horloge de l'Animator. */
declare enum AnimatorUpdateMode {
  Normal = 0,
  AnimatePhysics = 1,
  UnscaledTime = 2,
}

/** UnityEngine.AnimatorCullingMode : optimisation hors écran. */
declare enum AnimatorCullingMode {
  AlwaysAnimate = 0,
  CullUpdateTransforms = 1,
  CullCompletely = 2,
}

/**
 * UnityEngine.Animation : animations legacy. Interface fusionnée avec
 * l'interface DOM du même nom (voir l'en-tête du fichier).
 */
interface Animation extends Component {
  clip: AnimationClip;
  isPlaying: bool;
  playAutomatically: bool;
  wrapMode: WrapMode;
  Play(animation?: string): bool;
  Stop(name?: string): void;
  Rewind(name?: string): void;
  IsPlaying(name: string): bool;
  Blend(animation: string, targetWeight?: float, fadeLength?: float): void;
  CrossFade(animation: string, fadeLength?: float): void;
}

/** UnityEngine.AnimationClip : clip d'animation. */
declare class AnimationClip extends UnityObject {
  readonly length: float;
  readonly frameRate: float;
  wrapMode: WrapMode;
  readonly isLooping: bool;
}

/** UnityEngine.WrapMode : comportement en fin d'animation. */
declare enum WrapMode {
  Default = 0,
  Once = 1,
  Loop = 2,
  PingPong = 4,
  ClampForever = 8,
}

/** UnityEngine.ParticleSystem : système de particules. */
declare class ParticleSystem extends Component {
  readonly isPlaying: bool;
  readonly isPaused: bool;
  readonly isStopped: bool;
  readonly isEmitting: bool;
  readonly particleCount: int;
  readonly time: float;
  Play(withChildren?: bool): void;
  Pause(withChildren?: bool): void;
  Stop(withChildren?: bool, stopBehavior?: ParticleSystemStopBehavior): void;
  Clear(withChildren?: bool): void;
  Emit(count: int): void;
  Simulate(t: float, withChildren?: bool, restart?: bool): void;
}

/** UnityEngine.ParticleSystemStopBehavior : arrêt des particules. */
declare enum ParticleSystemStopBehavior {
  StopEmittingAndClear = 0,
  StopEmitting = 1,
}

/* ------------------------------------------------------------------ */
/* UI Unity (Canvas) et TextMeshPro                                    */
/* ------------------------------------------------------------------ */

/** UnityEngine.Events.UnityEvent : événement Inspector (Button.onClick...). */
declare class UnityEvent<T = void> {
  AddListener(call: (arg: T) => void): void;
  RemoveListener(call: (arg: T) => void): void;
  RemoveAllListeners(): void;
  Invoke(arg?: T): void;
}

/** UnityEngine.EventSystems.UIBehaviour : base des composants UI. */
declare class UIBehaviour extends MonoBehaviour {
  IsActive(): bool;
  IsDestroyed(): bool;
}

/** UnityEngine.UI.Graphic : élément UI dessinable. */
declare class Graphic extends UIBehaviour {
  color: Color;
  material: Material;
  raycastTarget: bool;
  readonly rectTransform: RectTransform;
  readonly canvas: Canvas;
  SetAllDirty(): void;
  SetLayoutDirty(): void;
  SetVerticesDirty(): void;
  SetMaterialDirty(): void;
  CrossFadeColor(targetColor: Color, duration: float, ignoreTimeScale: bool, useAlpha: bool): void;
  CrossFadeAlpha(alpha: float, duration: float, ignoreTimeScale: bool): void;
}

/** UnityEngine.UI.MaskableGraphic : Graphic masquable (Image, Text). */
declare class MaskableGraphic extends Graphic {
  maskable: bool;
  isMaskingGraphic: bool;
}

/** UnityEngine.UI.Selectable : élément UI interactif. */
declare class Selectable extends UIBehaviour {
  interactable: bool;
  targetGraphic: Graphic;
  Select(): void;
}

/** UnityEngine.RenderMode : mode d'affichage d'un Canvas. */
declare enum RenderMode {
  ScreenSpaceOverlay = 0,
  ScreenSpaceCamera = 1,
  WorldSpace = 2,
}

/** UnityEngine.Canvas : surface UI (World Space en VRChat, + VRC UI Shape). */
declare class Canvas extends Behaviour {
  renderMode: RenderMode;
  worldCamera: Camera;
  sortingOrder: int;
  sortingLayerName: string;
  scaleFactor: float;
  readonly rootCanvas: Canvas;
  readonly isRootCanvas: bool;
  overrideSorting: bool;
  pixelPerfect: bool;
}

/** UnityEngine.UI.CanvasScaler : mise à l'échelle d'un Canvas. */
declare class CanvasScaler extends UIBehaviour {
  uiScaleMode: CanvasScalerScaleMode;
  referenceResolution: Vector2;
  scaleFactor: float;
  referencePixelsPerUnit: float;
  dynamicPixelsPerUnit: float;
}

/** UnityEngine.UI.CanvasScaler.ScaleMode : mode du CanvasScaler. */
declare enum CanvasScalerScaleMode {
  ConstantPixelSize = 0,
  ScaleWithScreenSize = 1,
  ConstantPhysicalSize = 2,
}

/** UnityEngine.UI.GraphicRaycaster : raycast UI (laser VRChat via UI Shape). */
declare class GraphicRaycaster extends Component {
  ignoreReversedGraphics: bool;
  blockingObjects: GraphicRaycasterBlockingObjects;
}

/** UnityEngine.UI.GraphicRaycaster.BlockingObjects : blocage du raycast UI. */
declare enum GraphicRaycasterBlockingObjects {
  None = 0,
  TwoD = 1,
  ThreeD = 2,
  All = 3,
}

/** UnityEngine.UI.Button : bouton UI (onClick branché dans l'Inspector). */
declare class Button extends Selectable {
  onClick: UnityEvent;
}

/** UnityEngine.UI.Toggle : case à cocher UI. */
declare class Toggle extends Selectable {
  isOn: bool;
  onValueChanged: UnityEvent<bool>;
  graphic: Graphic;
  SetIsOnWithoutNotify(value: bool): void;
}

/** UnityEngine.UI.Slider : curseur UI. */
declare class Slider extends Selectable {
  value: float;
  minValue: float;
  maxValue: float;
  wholeNumbers: bool;
  normalizedValue: float;
  onValueChanged: UnityEvent<float>;
  SetValueWithoutNotify(input: float): void;
}

/** UnityEngine.UI.InputField : champ de saisie UI legacy. */
declare class InputField extends Selectable {
  text: string;
  characterLimit: int;
  readOnly: bool;
  isFocused: bool;
  placeholder: Graphic;
  onValueChanged: UnityEvent<string>;
  onEndEdit: UnityEvent<string>;
  ActivateInputField(): void;
  DeactivateInputField(): void;
  SetTextWithoutNotify(input: string): void;
}

/** UnityEngine.UI.ScrollRect : zone défilante UI. */
declare class ScrollRect extends UIBehaviour {
  content: RectTransform;
  horizontal: bool;
  vertical: bool;
  velocity: Vector2;
  normalizedPosition: Vector2;
  horizontalNormalizedPosition: float;
  verticalNormalizedPosition: float;
  onValueChanged: UnityEvent<Vector2>;
  StopMovement(): void;
}

/** UnityEngine.UI.Dropdown : liste déroulante UI legacy. */
declare class Dropdown extends Selectable {
  value: int;
  options: DropdownOptionData[];
  captionText: Graphic;
  onValueChanged: UnityEvent<int>;
  ClearOptions(): void;
  AddOptions(options: string[]): void;
  RefreshShownValue(): void;
  Show(): void;
  Hide(): void;
  SetValueWithoutNotify(input: int): void;
}

/** UnityEngine.UI.Dropdown.OptionData : une option de Dropdown. */
declare class DropdownOptionData {
  constructor(text?: string, image?: Sprite);
  text: string;
  image: Sprite;
}

/**
 * UnityEngine.UI.Image : image UI. Interface fusionnée avec le
 * constructeur DOM du même nom (voir l'en-tête du fichier).
 */
interface Image extends MaskableGraphic {
  sprite: Sprite;
  overrideSprite: Sprite;
  type: ImageType;
  fillMethod: ImageFillMethod;
  fillAmount: float;
  fillClockwise: bool;
  fillOrigin: int;
  preserveAspect: bool;
  SetNativeSize(): void;
}

/** UnityEngine.UI.Image.Type : mode d'affichage d'une Image UI. */
declare enum ImageType {
  Simple = 0,
  Sliced = 1,
  Tiled = 2,
  Filled = 3,
}

/** UnityEngine.UI.Image.FillMethod : remplissage d'une Image UI. */
declare enum ImageFillMethod {
  Horizontal = 0,
  Vertical = 1,
  Radial90 = 2,
  Radial180 = 3,
  Radial360 = 4,
}

/**
 * UnityEngine.UI.Text : texte UI legacy. Interface fusionnée avec
 * l'interface DOM du même nom (voir l'en-tête du fichier) ; en VRChat,
 * préférer TextMeshProUGUI.
 */
interface Text extends MaskableGraphic {
  text: string;
  font: Font;
  fontSize: int;
  fontStyle: FontStyle;
  alignment: TextAnchor;
  lineSpacing: float;
  readonly preferredWidth: float;
  readonly preferredHeight: float;
}

/** UnityEngine.FontStyle : style de police. */
declare enum FontStyle {
  Normal = 0,
  Bold = 1,
  Italic = 2,
  BoldAndItalic = 3,
}

/** TMPro.TextAlignmentOptions : alignement TextMeshPro (sous-ensemble). */
declare enum TextAlignmentOptions {
  TopLeft = 257,
  Top = 258,
  TopRight = 260,
  Left = 513,
  Center = 514,
  Right = 516,
  BottomLeft = 1025,
  Bottom = 1026,
  BottomRight = 1028,
}

/** TMPro.TMP_Text : base des textes TextMeshPro. */
declare class TMP_Text extends MaskableGraphic {
  text: string;
  fontSize: float;
  fontSizeMin: float;
  fontSizeMax: float;
  enableAutoSizing: bool;
  alignment: TextAlignmentOptions;
  readonly textBounds: Bounds;
  ForceMeshUpdate(): void;
}

/** TMPro.TextMeshProUGUI : texte TextMeshPro sur Canvas. */
declare class TextMeshProUGUI extends TMP_Text {
}

/** TMPro.TextMeshPro : texte TextMeshPro 3D dans le monde. */
declare class TextMeshPro extends TMP_Text {
}

/** TMPro.TMP_InputField : champ de saisie TextMeshPro. */
declare class TMP_InputField extends Selectable {
  text: string;
  characterLimit: int;
  readOnly: bool;
  isFocused: bool;
  placeholder: Graphic;
  textComponent: TMP_Text;
  onValueChanged: UnityEvent<string>;
  onEndEdit: UnityEvent<string>;
  onSelect: UnityEvent<string>;
  onDeselect: UnityEvent<string>;
  ActivateInputField(): void;
  DeactivateInputField(): void;
  SetTextWithoutNotify(input: string): void;
}

/** TMPro.TMP_Dropdown : liste déroulante TextMeshPro. */
declare class TMP_Dropdown extends Selectable {
  value: int;
  options: TMP_DropdownOptionData[];
  captionText: TMP_Text;
  onValueChanged: UnityEvent<int>;
  ClearOptions(): void;
  AddOptions(options: string[]): void;
  RefreshShownValue(): void;
  Show(): void;
  Hide(): void;
  SetValueWithoutNotify(input: int): void;
}

/** TMPro.TMP_Dropdown.OptionData : une option de TMP_Dropdown. */
declare class TMP_DropdownOptionData {
  constructor(text?: string, image?: Sprite);
  text: string;
  image: Sprite;
}

/* ------------------------------------------------------------------ */
/* VRChat : UdonBehaviour, événements, réseau                          */
/* ------------------------------------------------------------------ */

/** VRC.Udon.Common.Interfaces.NetworkEventTarget : destinataires d'un événement réseau. */
declare enum NetworkEventTarget {
  All = 0,
  Owner = 1,
}

/** VRC.Udon.Common.Enums.EventTiming : moment d'exécution d'un événement différé. */
declare enum EventTiming {
  Update = 0,
  LateUpdate = 1,
  FixedUpdate = 2,
  PostLateUpdate = 3,
}

/** VRC.Udon.Common.HandType : main concernée par un événement d'input. */
declare enum HandType {
  LEFT = 0,
  RIGHT = 1,
}

/** VRC.Udon.Common.UdonInputEventArgs : arguments des événements Input*. */
declare class UdonInputEventArgs {
  readonly handType: HandType;
  readonly floatValue: float;
  readonly boolValue: bool;
}

/** VRC.Udon.Common.SerializationResult : résultat de OnPostSerialization. */
declare class SerializationResult {
  readonly success: bool;
  readonly byteCount: int;
}

/** VRC.SDK3.Video.Components.VideoError : erreurs des lecteurs vidéo. */
declare enum VideoError {
  Unknown = 0,
  RateLimited = 1,
  PlayerError = 2,
  AccessDenied = 3,
  InvalidURL = 4,
}

/**
 * VRC.Udon.UdonBehaviour : programme Udon attaché à un objet. C'est le
 * type d'un champ référençant un autre script (SendCustomEvent...).
 */
declare class UdonBehaviour extends MonoBehaviour {
  /** Texte affiché quand le joueur vise l'objet interactif. */
  InteractionText: string;
  /** Désactive l'interaction (Interact) sur cet objet. */
  DisableInteractive: bool;
  /** Appelle une méthode publique de ce programme, localement. */
  SendCustomEvent(eventName: string): void;
  /** Appelle une méthode publique sur les clients visés (All / Owner). */
  SendCustomNetworkEvent(target: NetworkEventTarget, eventName: string): void;
  /** Demande l'envoi des variables [UdonSynced] (sync Manual, owner). */
  RequestSerialization(): void;
  GetProgramVariable(name: string): object;
  SetProgramVariable(name: string, value: object): void;
}

/**
 * UdonSharp.UdonSharpBehaviour : classe de base de tout script du
 * dialecte (export class MonScript extends UdonSharpBehaviour).
 * Les événements ci-dessous sont les méthodes à redéfinir dans le
 * script ; le convertisseur génère public override pour les événements
 * VRChat reconnus. Start / Update / Awake... sont les messages Unity.
 */
declare class UdonSharpBehaviour extends MonoBehaviour {
  /** Texte affiché quand le joueur vise l'objet interactif. */
  InteractionText: string;
  /** Désactive l'interaction (Interact) sur cet objet. */
  DisableInteractive: bool;

  /* Méthodes appelables sur son propre programme */
  SendCustomEvent(eventName: string): void;
  SendCustomEventDelayedSeconds(eventName: string, delaySeconds: float, eventTiming?: EventTiming): void;
  SendCustomEventDelayedFrames(eventName: string, delayFrames: int, eventTiming?: EventTiming): void;
  SendCustomNetworkEvent(target: NetworkEventTarget, eventName: string): void;
  RequestSerialization(): void;
  GetProgramVariable(name: string): object;
  SetProgramVariable(name: string, value: object): void;

  /* Cycle de vie et interaction */
  PostLateUpdate(): void;
  Interact(): void;
  OnPickup(): void;
  OnDrop(): void;
  OnPickupUseDown(): void;
  OnPickupUseUp(): void;

  /* Joueurs */
  OnPlayerJoined(player: VRCPlayerApi): void;
  OnPlayerLeft(player: VRCPlayerApi): void;
  OnPlayerRespawn(player: VRCPlayerApi): void;
  OnPlayerTriggerEnter(player: VRCPlayerApi): void;
  OnPlayerTriggerStay(player: VRCPlayerApi): void;
  OnPlayerTriggerExit(player: VRCPlayerApi): void;
  OnPlayerCollisionEnter(player: VRCPlayerApi): void;
  OnPlayerCollisionStay(player: VRCPlayerApi): void;
  OnPlayerCollisionExit(player: VRCPlayerApi): void;
  OnAvatarChanged(player: VRCPlayerApi): void;
  OnAvatarEyeHeightChanged(player: VRCPlayerApi, prevEyeHeightAsMeters: float): void;
  OnLanguageChanged(language: string): void;

  /* Réseau et synchronisation */
  OnPreSerialization(): void;
  OnPostSerialization(result: SerializationResult): void;
  OnDeserialization(): void;
  OnOwnershipTransferred(newOwner: VRCPlayerApi): void;
  OnOwnershipRequest(requestingPlayer: VRCPlayerApi, newOwner: VRCPlayerApi): bool;
  OnMasterTransferred(newMaster: VRCPlayerApi): void;

  /* Station (chaise) */
  OnStationEntered(player: VRCPlayerApi): void;
  OnStationExited(player: VRCPlayerApi): void;

  /* Lecteurs vidéo */
  OnVideoReady(): void;
  OnVideoStart(): void;
  OnVideoPlay(): void;
  OnVideoPause(): void;
  OnVideoEnd(): void;
  OnVideoLoop(): void;
  OnVideoError(videoError: VideoError): void;

  /* Chargement distant (images / chaînes) */
  OnImageLoadSuccess(result: IVRCImageDownload): void;
  OnImageLoadError(result: IVRCImageDownload): void;
  OnStringLoadSuccess(result: IVRCStringDownload): void;
  OnStringLoadError(result: IVRCStringDownload): void;

  /* Persistance joueur */
  OnPlayerDataUpdated(player: VRCPlayerApi, infos: PlayerDataInfo[]): void;
  OnPlayerRestored(player: VRCPlayerApi): void;

  /* Contacts Dynamics */
  OnContactEnter(contactInfo: ContactEnterInfo): void;
  OnContactExit(contactInfo: ContactExitInfo): void;

  /* Inputs VRChat (valeur + main concernée) */
  InputJump(value: bool, args: UdonInputEventArgs): void;
  InputUse(value: bool, args: UdonInputEventArgs): void;
  InputGrab(value: bool, args: UdonInputEventArgs): void;
  InputDrop(value: bool, args: UdonInputEventArgs): void;
  InputMoveHorizontal(value: float, args: UdonInputEventArgs): void;
  InputMoveVertical(value: float, args: UdonInputEventArgs): void;
  InputLookHorizontal(value: float, args: UdonInputEventArgs): void;
  InputLookVertical(value: float, args: UdonInputEventArgs): void;
}

/** VRC.SDKBase.Utilities : utilitaires VRChat. */
declare class Utilities {
  /** Vrai si l'objet (joueur, composant...) est valide et non détruit. */
  static IsValid(obj: any): bool;
}

/**
 * VRC.SDKBase.Networking : joueur local, ownership et horloge serveur.
 * Seul l'owner d'un objet peut modifier ses variables synchronisées :
 * Networking.SetOwner(Networking.LocalPlayer, gameObject) avant d'écrire.
 */
declare class Networking {
  static readonly LocalPlayer: VRCPlayerApi;
  static readonly Master: VRCPlayerApi;
  static readonly InstanceOwner: VRCPlayerApi;
  static readonly IsMaster: bool;
  static readonly IsInstanceOwner: bool;
  static readonly IsNetworkSettled: bool;
  static readonly IsClogged: bool;
  static GetOwner(obj: GameObject): VRCPlayerApi;
  static IsOwner(obj: GameObject): bool;
  static IsOwner(player: VRCPlayerApi, obj: GameObject): bool;
  static SetOwner(player: VRCPlayerApi, obj: GameObject): void;
  static GetServerTimeInMilliseconds(): int;
  static GetServerTimeInSeconds(): double;
  static GetPlayerObjects(player: VRCPlayerApi): GameObject[];
  static FindComponentInPlayerObjects(player: VRCPlayerApi, componentType: string): Component;
}

/* ------------------------------------------------------------------ */
/* VRChat : VRCPlayerApi                                               */
/* ------------------------------------------------------------------ */

/** UnityEngine.HumanBodyBones : os de l'avatar (sous-ensemble courant). */
declare enum HumanBodyBones {
  Hips = 0,
  LeftUpperLeg = 1,
  RightUpperLeg = 2,
  LeftLowerLeg = 3,
  RightLowerLeg = 4,
  LeftFoot = 5,
  RightFoot = 6,
  Spine = 7,
  Chest = 8,
  Neck = 9,
  Head = 10,
  LeftShoulder = 11,
  RightShoulder = 12,
  LeftUpperArm = 13,
  RightUpperArm = 14,
  LeftLowerArm = 15,
  RightLowerArm = 16,
  LeftHand = 17,
  RightHand = 18,
  LeftToes = 19,
  RightToes = 20,
  LeftEye = 21,
  RightEye = 22,
  Jaw = 23,
  UpperChest = 54,
  LastBone = 55,
}

/**
 * VRC.SDKBase.VRCPlayerApi : un joueur de l'instance.
 * Networking.LocalPlayer est le joueur local ; tester Utilities.IsValid
 * avant d'utiliser un joueur reçu en événement.
 */
declare class VRCPlayerApi {
  readonly displayName: string;
  readonly playerId: int;
  readonly isLocal: bool;
  readonly isMaster: bool;
  readonly isInstanceOwner: bool;
  readonly isSuper: bool;
  readonly isSuspended: bool;
  readonly isSilenced: bool;
  readonly isVR: bool;
  readonly isInVR: bool;

  GetPosition(): Vector3;
  GetRotation(): Quaternion;
  GetVelocity(): Vector3;
  SetVelocity(velocity: Vector3): void;
  TeleportTo(position: Vector3, rotation: Quaternion): void;
  TeleportTo(position: Vector3, rotation: Quaternion, teleportOrientation: VRCPlayerApiTeleportOrientation, lerpOnRemote?: bool): void;
  Respawn(): void;
  Immobilize(immobilize: bool): void;
  UseAttachedStation(): void;
  IsPlayerGrounded(): bool;

  GetBonePosition(bone: HumanBodyBones): Vector3;
  GetBoneRotation(bone: HumanBodyBones): Quaternion;
  GetTrackingData(trackingDataType: VRCPlayerApiTrackingDataType): VRCPlayerApiTrackingData;
  GetAvatarEyeHeightAsMeters(): float;
  SetAvatarEyeHeightByMeters(height: float): void;
  SetAvatarEyeHeightByMultiplier(multiplier: float): void;
  GetAvatarEyeHeightAsMultiplier(): float;

  SetRunSpeed(speed: float): void;
  GetRunSpeed(): float;
  SetWalkSpeed(speed: float): void;
  GetWalkSpeed(): float;
  SetStrafeSpeed(speed: float): void;
  GetStrafeSpeed(): float;
  SetJumpImpulse(impulse: float): void;
  GetJumpImpulse(): float;
  SetGravityStrength(strength: float): void;
  GetGravityStrength(): float;

  GetPickupInHand(hand: VRCPickupPickupHand): VRCPickup;
  PlayHapticEventInHand(hand: VRCPickupPickupHand, duration: float, amplitude: float, frequency: float): void;

  SetVoiceDistanceNear(distance: float): void;
  SetVoiceDistanceFar(distance: float): void;
  SetVoiceGain(gain: float): void;
  SetVoiceLowpass(enabled: bool): void;
  SetAvatarAudioNearRadius(distance: float): void;
  SetAvatarAudioFarRadius(distance: float): void;
  SetAvatarAudioGain(gain: float): void;
  SetAvatarAudioForceSpatial(forceSpatial: bool): void;
  SetAvatarAudioCustomCurve(allow: bool): void;

  SetPlayerTag(tagName: string, tagValue: string): void;
  GetPlayerTag(tagName: string): string;
  ClearPlayerTags(): void;

  static GetPlayerById(playerId: int): VRCPlayerApi;
  static GetPlayerCount(): int;
  /** C# : remplit le tableau passé et renvoie le nombre de joueurs. */
  static GetPlayers(players: VRCPlayerApi[]): int;
}

/**
 * VRC.SDKBase.VRCPlayerApi.TrackingDataType, déclaré à plat pour le
 * dialecte ; VRCPlayerApi.TrackingDataType reste utilisable en type via
 * l'alias dans le namespace ci-dessous.
 */
declare enum VRCPlayerApiTrackingDataType {
  Head = 0,
  LeftHand = 1,
  RightHand = 2,
}

/** VRC.SDKBase.VRCPlayerApi.TrackingData : pose suivie (tête, mains). */
declare class VRCPlayerApiTrackingData {
  readonly position: Vector3;
  readonly rotation: Quaternion;
}

/** VRC.SDKBase.VRCPlayerApi.TeleportOrientation : orientation au téléport. */
declare enum VRCPlayerApiTeleportOrientation {
  Default = 0,
  AlignRoomWithSpawnPoint = 1,
  AlignPlayerWithSpawnPoint = 2,
}

declare namespace VRCPlayerApi {
  type TrackingDataType = VRCPlayerApiTrackingDataType;
  type TrackingData = VRCPlayerApiTrackingData;
  type TeleportOrientation = VRCPlayerApiTeleportOrientation;
}

/* ------------------------------------------------------------------ */
/* VRChat : composants SDK utilisables depuis un script                */
/* ------------------------------------------------------------------ */

/** VRC.SDK3.Components.VRCPickup.PickupHand : main qui tient un pickup. */
declare enum VRCPickupPickupHand {
  None = 0,
  Left = 1,
  Right = 2,
}

declare namespace VRCPickup {
  type PickupHand = VRCPickupPickupHand;
}

/** VRC.SDK3.Components.VRCPickup : objet ramassable par les joueurs. */
declare class VRCPickup extends MonoBehaviour {
  InteractionText: string;
  UseText: string;
  readonly IsHeld: bool;
  readonly currentPlayer: VRCPlayerApi;
  readonly currentHand: VRCPickupPickupHand;
  pickupable: bool;
  allowManipulationWhenEquipped: bool;
  throwVelocityBoostScale: float;
  throwVelocityBoostMinSpeed: float;
  Drop(): void;
}

/** VRC.SDK3.Components.VRCStation : siège / station joueur. */
declare class VRCStation extends MonoBehaviour {
  stationEnterPlayerLocation: Transform;
  stationExitPlayerLocation: Transform;
  disableStationExit: bool;
  UseStation(player: VRCPlayerApi): void;
  ExitStation(player: VRCPlayerApi): void;
}

/** VRC.SDK3.Components.VRCObjectPool : réserve d'objets réutilisables. */
declare class VRCObjectPool extends MonoBehaviour {
  pool: GameObject[];
  TryToSpawn(): GameObject;
  Return(obj: GameObject): void;
}

/** VRC.SDK3.Components.VRCObjectSync : synchronisation transform réseau. */
declare class VRCObjectSync extends MonoBehaviour {
  Respawn(): void;
  SetGravity(useGravity: bool): void;
  SetKinematic(kinematic: bool): void;
  FlagDiscontinuity(): void;
}

/** VRC.SDK3.Components.VRCMirrorReflection : miroir VRChat. */
declare class VRCMirrorReflection extends MonoBehaviour {
}

/** VRC.SDK3.Components.VRCSceneDescriptor : spawn et réglages du monde. */
declare class VRCSceneDescriptor extends MonoBehaviour {
  spawnPoints: Transform[];
  spawnRadius: float;
  spawnOrder: VRCSceneDescriptorSpawnOrder;
  respawnHeightY: float;
  ForbidUserPortals: bool;
}

/** Ordre des points de spawn du VRCSceneDescriptor. */
declare enum VRCSceneDescriptorSpawnOrder {
  Sequential = 0,
  Random = 1,
  First = 2,
}

/** VRC.SDK3.Components.VRCAvatarPedestal : piédestal d'avatar. */
declare class VRCAvatarPedestal extends MonoBehaviour {
  ChangeAvatarsOnUse: bool;
  scale: float;
}

/** VRC.SDK3.Components.VRCPortalMarker : portail vers un autre monde. */
declare class VRCPortalMarker extends MonoBehaviour {
}

/** VRC.SDK3.Components.VRCUIShape : rend un Canvas interactif au laser. */
declare class VRCUIShape extends MonoBehaviour {
}

/** VRC.SDK3.Components.VRCBillboard : objet toujours face au joueur. */
declare class VRCBillboard extends MonoBehaviour {
}

/** VRC.SDK3.Components.VRCVelocityTracker : vélocité mesurée d'un objet. */
declare class VRCVelocityTracker extends MonoBehaviour {
  readonly Velocity: Vector3;
  readonly AngularVelocity: Vector3;
}

/** VRC.SDK3.Components.VRCEnablePersistence : persistance d'un PlayerObject. */
declare class VRCEnablePersistence extends MonoBehaviour {
}

/**
 * VRC.SDKBase.VRCUrl : URL externe autorisée. Constructible seulement
 * dans l'éditeur Unity (champ Inspector) ou lue via VRCUrlInputField ;
 * Udon ne peut pas fabriquer une VRCUrl à l'exécution.
 */
declare class VRCUrl {
  constructor(url: string);
  Get(): string;
  static readonly Empty: VRCUrl;
  static IsNullOrEmpty(vrcUrl: VRCUrl): bool;
}

/** VRC.SDK3.Components.VRCUrlInputField : saisie d'URL par le joueur. */
declare class VRCUrlInputField extends MonoBehaviour {
  GetUrl(): VRCUrl;
  SetUrl(url: VRCUrl): void;
}

/** VRC.SDK3.Video.Components.Base.BaseVRCVideoPlayer : base lecteur vidéo. */
declare class BaseVRCVideoPlayer extends MonoBehaviour {
  Loop: bool;
  readonly IsPlaying: bool;
  readonly IsReady: bool;
  LoadURL(url: VRCUrl): void;
  PlayURL(url: VRCUrl): void;
  Play(): void;
  Pause(): void;
  Stop(): void;
  GetTime(): float;
  SetTime(value: float): void;
  GetDuration(): float;
  GetVideoTexture(): Texture;
}

/** VRC.SDK3.Video.Components.VRCUnityVideoPlayer : lecteur vidéo Unity. */
declare class VRCUnityVideoPlayer extends BaseVRCVideoPlayer {
}

/** VRC.SDK3.Video.Components.AVPro.VRCAVProVideoPlayer : lecteur AVPro. */
declare class VRCAVProVideoPlayer extends BaseVRCVideoPlayer {
}

/** VRC.SDK3.Image.IVRCImageDownload : résultat de OnImageLoadSuccess/Error. */
declare class IVRCImageDownload {
  readonly Result: Texture2D;
  readonly Error: string;
  readonly ErrorCode: int;
}

/** VRC.SDK3.Image.TextureInfo : réglages d'une image téléchargée. */
declare class TextureInfo {
  GenerateMipMaps: bool;
  WrapModeU: TextureWrapMode;
  WrapModeV: TextureWrapMode;
  FilterMode: FilterMode;
  AnisoLevel: int;
  MaterialProperty: string;
}

/** UnityEngine.TextureWrapMode : répétition d'une texture. */
declare enum TextureWrapMode {
  Repeat = 0,
  Clamp = 1,
  Mirror = 2,
  MirrorOnce = 3,
}

/** UnityEngine.FilterMode : filtrage d'une texture. */
declare enum FilterMode {
  Point = 0,
  Bilinear = 1,
  Trilinear = 2,
}

/** VRC.SDK3.Image.VRCImageDownloader : télécharge une image distante. */
declare class VRCImageDownloader {
  constructor();
  DownloadImage(url: VRCUrl, material: Material, udonBehaviour: UdonBehaviour, textureInfo?: TextureInfo): void;
  Dispose(): void;
}

/** VRC.SDK3.StringLoading.IVRCStringDownload : résultat de OnStringLoadSuccess/Error. */
declare class IVRCStringDownload {
  readonly Result: string;
  readonly Error: string;
  readonly ErrorCode: int;
}

/** VRC.SDK3.StringLoading.VRCStringDownloader : télécharge une chaîne distante. */
declare class VRCStringDownloader {
  static LoadUrl(url: VRCUrl, udonBehaviour: UdonBehaviour): void;
}

/** VRC.Dynamics.ContactEnterInfo : contact Dynamics entrant. */
declare class ContactEnterInfo {
  readonly sender: Component;
  readonly receiver: Component;
}

/** VRC.Dynamics.ContactExitInfo : contact Dynamics sortant. */
declare class ContactExitInfo {
  readonly sender: Component;
  readonly receiver: Component;
}

/* ------------------------------------------------------------------ */
/* VRChat : persistance joueur (PlayerData)                            */
/* ------------------------------------------------------------------ */

/** VRC.SDK3.Persistence.PlayerData.Info : une clé modifiée (OnPlayerDataUpdated). */
declare class PlayerDataInfo {
  readonly key: string;
}

declare namespace PlayerData {
  type Info = PlayerDataInfo;
}

/**
 * VRC.SDK3.Persistence.PlayerData : données persistées par joueur entre
 * visites (activer la persistance dans le Scene Descriptor). Écrire
 * seulement les données du joueur local.
 */
declare class PlayerData {
  static HasKey(player: VRCPlayerApi, key: string): bool;
  static GetBool(player: VRCPlayerApi, key: string): bool;
  static SetBool(key: string, value: bool): void;
  static GetInt(player: VRCPlayerApi, key: string): int;
  static SetInt(key: string, value: int): void;
  static GetFloat(player: VRCPlayerApi, key: string): float;
  static SetFloat(key: string, value: float): void;
  static GetString(player: VRCPlayerApi, key: string): string;
  static SetString(key: string, value: string): void;
  static GetVector3(player: VRCPlayerApi, key: string): Vector3;
  static SetVector3(key: string, value: Vector3): void;
  static GetQuaternion(player: VRCPlayerApi, key: string): Quaternion;
  static SetQuaternion(key: string, value: Quaternion): void;
  static GetColor(player: VRCPlayerApi, key: string): Color;
  static SetColor(key: string, value: Color): void;
}

/* ------------------------------------------------------------------ */
/* VRChat : Data Containers (VRC.SDK3.Data) et JSON                    */
/* ------------------------------------------------------------------ */

/** VRC.SDK3.Data.TokenType : type contenu dans un DataToken. */
declare enum TokenType {
  Null = 0,
  Boolean = 1,
  SByte = 2,
  Byte = 3,
  Short = 4,
  UShort = 5,
  Int = 6,
  UInt = 7,
  Long = 8,
  ULong = 9,
  Float = 10,
  Double = 11,
  String = 12,
  DataList = 13,
  DataDictionary = 14,
  Reference = 15,
  Error = 16,
}

/** VRC.SDK3.Data.DataError : erreur portée par un DataToken. */
declare enum DataError {
  None = 0,
  TypeMismatch = 1,
  TypeUnsupported = 2,
  ValueUnsupported = 3,
  KeyNotFound = 4,
  IndexOutOfRange = 5,
  DictionaryKeyNotFound = 6,
}

/**
 * VRC.SDK3.Data.DataToken : une valeur (primitif, DataList,
 * DataDictionary ou référence) dans un Data Container. En C# la
 * conversion depuis un primitif est implicite ; dans le dialecte,
 * new DataToken(valeur) ou passer le primitif directement aux méthodes
 * Add / SetValue déclarées ci-dessous.
 */
declare class DataToken {
  constructor(value?: any);
  readonly TokenType: TokenType;
  readonly IsNull: bool;
  readonly IsReference: bool;
  readonly Error: DataError;
  readonly Boolean: bool;
  readonly SByte: sbyte;
  readonly Byte: byte;
  readonly Short: short;
  readonly UShort: ushort;
  readonly Int: int;
  readonly UInt: uint;
  readonly Long: long;
  readonly ULong: ulong;
  readonly Float: float;
  readonly Double: double;
  readonly String: string;
  readonly DataList: DataList;
  readonly DataDictionary: DataDictionary;
  readonly Reference: object;
  DeepClone(): DataToken;
  ToString(): string;
}

/**
 * VRC.SDK3.Data.DataList : liste ordonnée de DataToken (équivalent
 * List sans génériques, Udon ne les supporte pas). Non synchronisable
 * directement : passer par VRCJson en chaîne [UdonSynced].
 */
declare class DataList {
  constructor();
  readonly Count: int;
  Capacity: int;
  [index: int]: DataToken;
  Add(token: DataToken | string | number | bool): void;
  Insert(index: int, token: DataToken | string | number | bool): void;
  Remove(token: DataToken | string | number | bool): bool;
  RemoveAt(index: int): void;
  Clear(): void;
  Contains(token: DataToken | string | number | bool): bool;
  IndexOf(token: DataToken | string | number | bool, startIndex?: int): int;
  /** C# : out token ; ici le token est renvoyé (Error si absent). */
  TryGetValue(index: int, tokenType?: TokenType): DataToken;
  ShallowClone(): DataList;
  DeepClone(): DataList;
  ToString(): string;
}

/**
 * VRC.SDK3.Data.DataDictionary : dictionnaire clé/valeur de DataToken.
 * Pour VRCJson, seules les clés string sont sérialisables.
 */
declare class DataDictionary {
  constructor();
  readonly Count: int;
  [key: string]: DataToken;
  SetValue(key: DataToken | string | number, value: DataToken | string | number | bool): void;
  /** C# : out token ; ici le token est renvoyé (Error si absent). */
  TryGetValue(key: DataToken | string | number, tokenType?: TokenType): DataToken;
  Remove(key: DataToken | string | number): bool;
  Clear(): void;
  ContainsKey(key: DataToken | string | number): bool;
  GetKeys(): DataList;
  GetValues(): DataList;
  ShallowClone(): DataDictionary;
  DeepClone(): DataDictionary;
  ToString(): string;
}

/** VRC.SDK3.Data.JsonExportType : format de sortie VRCJson. */
declare enum JsonExportType {
  Minify = 0,
  Beautify = 1,
}

/**
 * VRC.SDK3.Data.VRCJson : conversion Data Containers <-> JSON.
 * C# : TryDeserializeFromJson(json, out token) ; dans le dialecte,
 * passer un DataToken en deuxième argument, il reçoit le résultat
 * (ou le message d'erreur si la fonction renvoie false).
 */
declare class VRCJson {
  static TryDeserializeFromJson(json: string, result?: DataToken): bool;
  static TrySerializeToJson(token: DataToken, exportType: JsonExportType, result?: DataToken): bool;
}
