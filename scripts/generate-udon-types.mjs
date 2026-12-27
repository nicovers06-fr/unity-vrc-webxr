// Générateur des définitions C# / Udon# depuis le catalogue TypeScript.
//
// Source unique de vérité : vscode/udon.d.ts (déclarations du dialecte
// TypeScript -> UdonSharp, vérifiées dans la doc VRChat Creator /
// UdonSharp / Unity 2022.3). Ce script en dérive, sans ressaisie :
//
//   - vscode/UdonSharp.cs               stubs C# lisibles (namespaces
//                                       réels, signatures C# avec out/ref,
//                                       attributs, opérateurs), lecture
//                                       seule dans le clone VS Code sous
//                                       types/UdonSharp.cs, jamais
//                                       synchronisés ni exportés ;
//   - client/src/udonCatalog.generated.ts
//                                       catalogue structuré (types,
//                                       membres, signatures, docs, ligne
//                                       dans les stubs) pour l'aide de
//                                       l'onglet Scripts intégré ;
//   - les copies embarquées du clone   UDON_TYPES_LIB (identique à
//                                       udon.d.ts), UDON_CSHARP_LIB
//                                       (identique à UdonSharp.cs) et
//                                       UDON_CSHARP_CATALOG (même
//                                       catalogue en JSON) dans
//                                       vscode/index.html, entre marqueurs.
//
// Usage :  node scripts/generate-udon-types.mjs [--check]
// --check ne réécrit rien et échoue si un fichier généré a divergé
// (utilisé par client/test-udon-csharp.ts via les fonctions exportées).
//
// Écarts C# assumés et documentés ici (le TypeScript ne peut pas les
// exprimer, ce ne sont pas des API inventées) :
// - paramètres out/ref réels (Physics.Raycast, VRCJson.Try..., TryGetValue
//   des Data Containers, SmoothDamp, Plane.Raycast, Color.RGBToHSV,
//   TryParseHtmlString) : SIGNATURE_OVERRIDES ci-dessous ;
// - surcharges écrasées par l'alias number (Random.Range(int, int),
//   Mathf.Abs/Min/Max/Clamp int) et opérateurs C# surchargés
//   (Vector/Quaternion/Color/Matrix4x4) : EXTRA_MEMBERS ;
// - System.String (la lib TypeScript le couvre côté .ts, rien ne le
//   couvre côté .cs), attributs Unity courants ([Space], [TextArea]...),
//   UdonSyncMode ([UdonSynced(UdonSyncMode.Smooth)]), SendCustomNetworkEvent
//   avec arguments ([NetworkCallable]) et événements différés sur
//   UdonBehaviour : EXTRA_TYPES / EXTRA_MEMBERS ;
// - les types aplatis du dialecte (VRCPlayerApiTrackingDataType...) sont
//   déclarés à plat dans leur namespace, avec l'alias imbriqué réel
//   (VRCPlayerApi.TrackingDataType) connu du catalogue pour la
//   complétion et F12.
// Aucun compilateur C# ne tourne dans le navigateur : les stubs décrivent
// l'API pour la complétion, le survol, les signatures, F12 et un contrôle
// conservateur des noms ; la compilation Udon finale reste dans Unity.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ------------------------------------------------------------------ */
/* Tables d'écarts C# (voir en-tête)                                   */
/* ------------------------------------------------------------------ */

const NAMESPACE_OVERRIDES = {
  BehaviourSyncMode: 'UdonSharp',
  RectTransformAxis: 'UnityEngine',
  CanvasScalerScaleMode: 'UnityEngine.UI',
  GraphicRaycasterBlockingObjects: 'UnityEngine.UI',
  ImageType: 'UnityEngine.UI',
  ImageFillMethod: 'UnityEngine.UI',
  DropdownOptionData: 'UnityEngine.UI',
  TMP_DropdownOptionData: 'TMPro',
  VRCPlayerApiTrackingDataType: 'VRC.SDKBase',
  VRCPlayerApiTrackingData: 'VRC.SDKBase',
  VRCPlayerApiTeleportOrientation: 'VRC.SDKBase',
  VRCPickupPickupHand: 'VRC.SDK3.Components',
  VRCSceneDescriptorSpawnOrder: 'VRC.SDK3.Components',
  PlayerDataInfo: 'VRC.SDK3.Persistence',
  ShadowCastingMode: 'UnityEngine.Rendering',
  Animation: 'UnityEngine',
  Image: 'UnityEngine.UI',
  Text: 'UnityEngine.UI',
  UnityEvent: 'UnityEngine.Events',
  UIBehaviour: 'UnityEngine.EventSystems',
  UdonSynced: 'UdonSharp',
  FieldChangeCallback: 'UdonSharp',
  UdonBehaviourSyncMode: 'UdonSharp',
  SerializeField: 'UnityEngine',
  Header: 'UnityEngine',
  Tooltip: 'UnityEngine',
  Range: 'UnityEngine',
  HideInInspector: 'UnityEngine',
  RequireComponent: 'UnityEngine',
  AddComponentMenu: 'UnityEngine',
  NetworkCallable: 'VRC.Udon.Common.Interfaces',
};

// Événements VRChat redéfinissables (public virtual dans les stubs) ;
// les autres méthodes de UdonSharpBehaviour sont des appels, pas des overrides.
const UDON_EVENTS = new Set([
  'PostLateUpdate', 'Interact', 'OnPickup', 'OnDrop', 'OnPickupUseDown',
  'OnPickupUseUp', 'OnPlayerJoined', 'OnPlayerLeft', 'OnPlayerRespawn',
  'OnPlayerTriggerEnter', 'OnPlayerTriggerStay', 'OnPlayerTriggerExit',
  'OnPlayerCollisionEnter', 'OnPlayerCollisionStay', 'OnPlayerCollisionExit',
  'OnAvatarChanged', 'OnAvatarEyeHeightChanged', 'OnLanguageChanged',
  'OnPreSerialization', 'OnPostSerialization', 'OnDeserialization',
  'OnOwnershipTransferred', 'OnOwnershipRequest', 'OnMasterTransferred',
  'OnStationEntered', 'OnStationExited', 'OnVideoReady', 'OnVideoStart',
  'OnVideoPlay', 'OnVideoPause', 'OnVideoEnd', 'OnVideoLoop', 'OnVideoError',
  'OnImageLoadSuccess', 'OnImageLoadError', 'OnStringLoadSuccess',
  'OnStringLoadError', 'OnPlayerDataUpdated', 'OnPlayerRestored',
  'OnContactEnter', 'OnContactExit', 'InputJump', 'InputUse', 'InputGrab',
  'InputDrop', 'InputMoveHorizontal', 'InputMoveVertical',
  'InputLookHorizontal', 'InputLookVertical',
]);

const STRUCTS = new Set([
  'Vector2', 'Vector3', 'Vector4', 'Quaternion', 'Color', 'Color32',
  'Rect', 'Bounds', 'Ray', 'Plane', 'Matrix4x4', 'LayerMask', 'Keyframe',
  'RaycastHit', 'ContactPoint', 'AnimatorStateInfo', 'DateTime', 'TimeSpan',
  'DataToken', 'SerializationResult',
]);

const ABSTRACTS = new Set([
  'UnityObject', 'Component', 'Behaviour', 'MonoBehaviour', 'Collider',
  'Joint', 'Renderer', 'Graphic', 'MaskableGraphic', 'Selectable',
  'UIBehaviour', 'TMP_Text', 'BaseVRCVideoPlayer', 'Texture',
  'ScriptableObject', 'UdonSharpBehaviour',
]);

// Signatures C# réelles quand le dialecte TypeScript a dû adapter
// (out/ref, retour booléen). Clé : "Type.Membre" (surcharge unique visée,
// distinguée par le nombre de paramètres quand il y en a plusieurs).
const SIGNATURE_OVERRIDES = {
  'Physics.Raycast:ray: Ray, hitInfo': 'public static bool Raycast(Ray ray, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal)',
  'Physics.Raycast:origin: Vector3, direction: Vector3, hitInfo': 'public static bool Raycast(Vector3 origin, Vector3 direction, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal)',
  'Collider.Raycast': 'public bool Raycast(Ray ray, out RaycastHit hitInfo, float maxDistance)',
  'Color.RGBToHSV': 'public static void RGBToHSV(Color rgbColor, out float H, out float S, out float V)',
  'ColorUtility.TryParseHtmlString': 'public static bool TryParseHtmlString(string htmlString, out Color color)',
  'Plane.Raycast': 'public bool Raycast(Ray ray, out float enter)',
  'Vector3.SmoothDamp': 'public static Vector3 SmoothDamp(Vector3 current, Vector3 target, ref Vector3 currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f)',
  'Mathf.SmoothDamp': 'public static float SmoothDamp(float current, float target, ref float currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f)',
  'Mathf.SmoothDampAngle': 'public static float SmoothDampAngle(float current, float target, ref float currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f)',
  'DataList.TryGetValue': 'public bool TryGetValue(int index, out DataToken token, TokenType tokenType = TokenType.Error)',
  'DataDictionary.TryGetValue': 'public bool TryGetValue(DataToken key, out DataToken token, TokenType tokenType = TokenType.Error)',
  'VRCJson.TryDeserializeFromJson': 'public static bool TryDeserializeFromJson(string json, out DataToken result)',
  'VRCJson.TrySerializeToJson': 'public static bool TrySerializeToJson(DataToken token, JsonExportType exportType, out DataToken result)',
};

// Membres C#-only ajoutés à un type du catalogue (voir en-tête).
// signature = signature C# complète ; returnType sert à enchaîner
// (complétion après le point).
const EXTRA_MEMBERS = {
  Random: [
    { name: 'Range', kind: 'method', isStatic: true, returnType: 'int', params: ['int minInclusive', 'int maxExclusive'], signature: 'public static int Range(int minInclusive, int maxExclusive)', doc: 'C# : surcharge entière (max exclusif), écrasée par l’alias number côté TypeScript.' },
  ],
  Mathf: [
    { name: 'Abs', kind: 'method', isStatic: true, returnType: 'int', params: ['int value'], signature: 'public static int Abs(int value)', doc: 'C# : surcharge entière.' },
    { name: 'Min', kind: 'method', isStatic: true, returnType: 'int', params: ['int a', 'int b'], signature: 'public static int Min(int a, int b)', doc: 'C# : surcharge entière.' },
    { name: 'Max', kind: 'method', isStatic: true, returnType: 'int', params: ['int a', 'int b'], signature: 'public static int Max(int a, int b)', doc: 'C# : surcharge entière.' },
    { name: 'Clamp', kind: 'method', isStatic: true, returnType: 'int', params: ['int value', 'int min', 'int max'], signature: 'public static int Clamp(int value, int min, int max)', doc: 'C# : surcharge entière.' },
  ],
  MonoBehaviour: [
    { name: 'print', kind: 'method', isStatic: true, returnType: 'void', params: ['object message'], signature: 'public static void print(object message)', doc: 'UnityEngine.MonoBehaviour.print : alias de Debug.Log, message Unity courant.' },
  ],
  UdonBehaviour: [
    { name: 'SendCustomEventDelayedSeconds', kind: 'method', isStatic: false, returnType: 'void', params: ['string eventName', 'float delaySeconds', 'EventTiming eventTiming = EventTiming.Update'], signature: 'public void SendCustomEventDelayedSeconds(string eventName, float delaySeconds, EventTiming eventTiming = EventTiming.Update)', doc: 'Appelle une méthode publique de ce programme après un délai en secondes.' },
    { name: 'SendCustomEventDelayedFrames', kind: 'method', isStatic: false, returnType: 'void', params: ['string eventName', 'int delayFrames', 'EventTiming eventTiming = EventTiming.Update'], signature: 'public void SendCustomEventDelayedFrames(string eventName, int delayFrames, EventTiming eventTiming = EventTiming.Update)', doc: 'Appelle une méthode publique de ce programme après un délai en frames.' },
    { name: 'SendCustomNetworkEvent', kind: 'method', isStatic: false, returnType: 'void', params: ['NetworkEventTarget target', 'string eventName', 'params object[] parameters'], signature: 'public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName, params object[] parameters)', doc: 'C# : variante avec arguments, pour les méthodes [NetworkCallable] (SDK récent).' },
  ],
  UdonSharpBehaviour: [
    { name: 'SendCustomNetworkEvent', kind: 'method', isStatic: false, returnType: 'void', params: ['NetworkEventTarget target', 'string eventName', 'params object[] parameters'], signature: 'public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName, params object[] parameters)', doc: 'C# : variante avec arguments, pour les méthodes [NetworkCallable] (SDK récent).' },
  ],
};

// Opérateurs C# surchargés (non typables en TypeScript, voir udon.d.ts).
const OPERATORS = {
  Vector2: ['public static Vector2 operator +(Vector2 a, Vector2 b)', 'public static Vector2 operator -(Vector2 a, Vector2 b)', 'public static Vector2 operator -(Vector2 a)', 'public static Vector2 operator *(Vector2 a, float d)', 'public static Vector2 operator *(float d, Vector2 a)', 'public static Vector2 operator /(Vector2 a, float d)', 'public static bool operator ==(Vector2 lhs, Vector2 rhs)', 'public static bool operator !=(Vector2 lhs, Vector2 rhs)'],
  Vector3: ['public static Vector3 operator +(Vector3 a, Vector3 b)', 'public static Vector3 operator -(Vector3 a, Vector3 b)', 'public static Vector3 operator -(Vector3 a)', 'public static Vector3 operator *(Vector3 a, float d)', 'public static Vector3 operator *(float d, Vector3 a)', 'public static Vector3 operator /(Vector3 a, float d)', 'public static bool operator ==(Vector3 lhs, Vector3 rhs)', 'public static bool operator !=(Vector3 lhs, Vector3 rhs)'],
  Vector4: ['public static Vector4 operator +(Vector4 a, Vector4 b)', 'public static Vector4 operator -(Vector4 a, Vector4 b)', 'public static Vector4 operator -(Vector4 a)', 'public static Vector4 operator *(Vector4 a, float d)', 'public static Vector4 operator *(float d, Vector4 a)', 'public static Vector4 operator /(Vector4 a, float d)', 'public static bool operator ==(Vector4 lhs, Vector4 rhs)', 'public static bool operator !=(Vector4 lhs, Vector4 rhs)'],
  Quaternion: ['public static Quaternion operator *(Quaternion lhs, Quaternion rhs)', 'public static Vector3 operator *(Quaternion rotation, Vector3 point)', 'public static bool operator ==(Quaternion lhs, Quaternion rhs)', 'public static bool operator !=(Quaternion lhs, Quaternion rhs)'],
  Color: ['public static Color operator +(Color a, Color b)', 'public static Color operator -(Color a, Color b)', 'public static Color operator *(Color a, Color b)', 'public static Color operator *(Color a, float b)', 'public static Color operator *(float b, Color a)', 'public static Color operator /(Color a, float b)', 'public static bool operator ==(Color lhs, Color rhs)', 'public static bool operator !=(Color lhs, Color rhs)'],
  Matrix4x4: ['public static Matrix4x4 operator *(Matrix4x4 lhs, Matrix4x4 rhs)', 'public static Vector4 operator *(Matrix4x4 lhs, Vector4 vector)'],
};

// Types C#-only (voir en-tête) : même forme que le catalogue parsé.
const EXTRA_TYPES = [
  {
    name: 'UdonSyncMode', kind: 'enum', namespace: 'UdonSharp', csOnly: true,
    doc: 'UdonSharp.UdonSyncMode : interpolation d’un champ [UdonSynced] (None, Linear, Smooth).',
    members: [
      { name: 'None', kind: 'enumMember', signature: 'None = 0', value: '0' },
      { name: 'Linear', kind: 'enumMember', signature: 'Linear = 1', value: '1' },
      { name: 'Smooth', kind: 'enumMember', signature: 'Smooth = 2', value: '2' },
    ],
  },
  {
    name: 'String', kind: 'class', namespace: 'System', csOnly: true, aliases: ['string'],
    doc: 'System.String : chaîne de caractères (string). Côté TypeScript, la lib du langage couvre ces membres.',
    members: [
      { name: 'Length', kind: 'property', isStatic: false, returnType: 'int', signature: 'public int Length { get; }', doc: 'Nombre de caractères.' },
      { name: 'Contains', kind: 'method', isStatic: false, returnType: 'bool', params: ['string value'], signature: 'public bool Contains(string value)' },
      { name: 'StartsWith', kind: 'method', isStatic: false, returnType: 'bool', params: ['string value'], signature: 'public bool StartsWith(string value)' },
      { name: 'EndsWith', kind: 'method', isStatic: false, returnType: 'bool', params: ['string value'], signature: 'public bool EndsWith(string value)' },
      { name: 'IndexOf', kind: 'method', isStatic: false, returnType: 'int', params: ['string value'], signature: 'public int IndexOf(string value)' },
      { name: 'Substring', kind: 'method', isStatic: false, returnType: 'string', params: ['int startIndex', 'int length = -1'], signature: 'public string Substring(int startIndex, int length = -1)' },
      { name: 'Replace', kind: 'method', isStatic: false, returnType: 'string', params: ['string oldValue', 'string newValue'], signature: 'public string Replace(string oldValue, string newValue)' },
      { name: 'ToLower', kind: 'method', isStatic: false, returnType: 'string', params: [], signature: 'public string ToLower()' },
      { name: 'ToUpper', kind: 'method', isStatic: false, returnType: 'string', params: [], signature: 'public string ToUpper()' },
      { name: 'Trim', kind: 'method', isStatic: false, returnType: 'string', params: [], signature: 'public string Trim()' },
      { name: 'Split', kind: 'method', isStatic: false, returnType: 'string[]', params: ['params char[] separator'], signature: 'public string[] Split(params char[] separator)' },
      { name: 'Equals', kind: 'method', isStatic: false, returnType: 'bool', params: ['string value'], signature: 'public bool Equals(string value)' },
      { name: 'ToString', kind: 'method', isStatic: false, returnType: 'string', params: [], signature: 'public override string ToString()' },
      { name: 'Format', kind: 'method', isStatic: true, returnType: 'string', params: ['string format', 'params object[] args'], signature: 'public static string Format(string format, params object[] args)' },
      { name: 'IsNullOrEmpty', kind: 'method', isStatic: true, returnType: 'bool', params: ['string value'], signature: 'public static bool IsNullOrEmpty(string value)' },
      { name: 'IsNullOrWhiteSpace', kind: 'method', isStatic: true, returnType: 'bool', params: ['string value'], signature: 'public static bool IsNullOrWhiteSpace(string value)' },
      { name: 'Join', kind: 'method', isStatic: true, returnType: 'string', params: ['string separator', 'params string[] values'], signature: 'public static string Join(string separator, params string[] values)' },
      { name: 'Concat', kind: 'method', isStatic: true, returnType: 'string', params: ['params object[] args'], signature: 'public static string Concat(params object[] args)' },
      { name: 'Empty', kind: 'property', isStatic: true, returnType: 'string', signature: 'public static string Empty { get; }' },
    ],
  },
];

// Attributs Unity / System courants absents du dialecte TypeScript.
const EXTRA_ATTRIBUTES = [
  { name: 'Space', namespace: 'UnityEngine', params: ['float height = 8f'], doc: '[Space] / [Space(hauteur)] : espace vertical dans l’Inspector Unity.' },
  { name: 'TextArea', namespace: 'UnityEngine', params: ['int minLines = 3', 'int maxLines = 3'], doc: '[TextArea] : champ texte multiligne dans l’Inspector Unity.' },
  { name: 'Multiline', namespace: 'UnityEngine', params: ['int lines = 3'], doc: '[Multiline] : champ texte multiligne dans l’Inspector Unity.' },
  { name: 'Min', namespace: 'UnityEngine', params: ['float min'], doc: '[Min(valeur)] : valeur minimale dans l’Inspector Unity.' },
  { name: 'NonSerialized', namespace: 'System', params: [], doc: '[NonSerialized] : champ exclu de la sérialisation Unity.' },
  { name: 'Serializable', namespace: 'System', params: [], doc: '[Serializable] : type sérialisable par Unity.' },
  { name: 'DisallowMultipleComponent', namespace: 'UnityEngine', params: [], doc: '[DisallowMultipleComponent] : un seul exemplaire du composant par objet.' },
  { name: 'DefaultExecutionOrder', namespace: 'UnityEngine', params: ['int order'], doc: '[DefaultExecutionOrder(ordre)] : ordre d’exécution des messages Unity.' },
  { name: 'FormerlySerializedAs', namespace: 'UnityEngine.Serialization', params: ['string oldName'], doc: '[FormerlySerializedAs("ancienNom")] : renommage de champ sérialisé.' },
];

/* ------------------------------------------------------------------ */
/* Parsing de vscode/udon.d.ts                                         */
/* ------------------------------------------------------------------ */

function cleanDoc(rawLines) {
  return rawLines
    .map((line) => line.replace(/^\s*\/?\*+\/?/, '').replace(/\*\/\s*$/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Découpe une liste de paramètres TypeScript en respectant <>, (), {}.
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '<' || ch === '(' || ch === '{' || ch === '[') depth++;
    if (ch === '>' || ch === ')' || ch === '}' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const PRIMITIVE_DEFAULTS = {
  bool: 'false', byte: '0', sbyte: '0', short: '0', ushort: '0', int: '0',
  uint: '0', long: '0', ulong: '0', float: '0f', double: '0', char: "'\\0'",
  string: 'null',
};

export function convertType(tsType) {
  let type = String(tsType).trim();
  if (type.includes('|')) {
    const parts = type.split('|').map((p) => p.trim());
    if (parts.includes('DataToken')) return 'DataToken';
    type = parts.find((p) => p !== 'null' && p !== 'undefined') ?? 'object';
  }
  const fn = /^\(.*\)\s*=>\s*(.+)$/.exec(type);
  if (fn) {
    const inner = splitTopLevel(type.slice(1, type.lastIndexOf(')')));
    const argTypes = inner.map((p) => convertType(p.split(':').slice(1).join(':') || 'object'));
    if (argTypes.length === 0) return 'Action';
    return `Action<${argTypes.join(', ')}>`;
  }
  if (type.startsWith('{')) return 'object';
  const array = /^(.+)\[\]$/.exec(type);
  if (array) return `${convertType(array[1])}[]`;
  const generic = /^(\w+)<(.+)>$/.exec(type);
  if (generic) {
    const inner = splitTopLevel(generic[2]).map(convertType).join(', ');
    return `${generic[1]}<${inner}>`;
  }
  if (type === 'any' || type === 'unknown') return 'object';
  if (type === 'number') return 'float';
  if (type === 'boolean') return 'bool';
  if (type === 'UnityObject') return 'Object';
  return type;
}

// Défauts C# réels des paramètres optionnels courants (le défaut
// générique 0/default serait trompeur : maxDistance, layerMask...).
const PARAM_DEFAULTS = {
  maxDistance: 'float.PositiveInfinity',
  layerMask: '-5',
  relativeTo: 'Space.Self',
  eventTiming: 'EventTiming.Update',
  queryTriggerInteraction: 'QueryTriggerInteraction.UseGlobal',
  volumeScale: '1f',
  volume: '1f',
  pixelsPerUnit: '100f',
  updateMipmaps: 'true',
  worldPositionStays: 'true',
  mode: 'ForceMode.Force',
  stopBehavior: 'ParticleSystemStopBehavior.StopEmittingAndClear',
};

function defaultFor(csType) {
  if (PRIMITIVE_DEFAULTS[csType]) return PRIMITIVE_DEFAULTS[csType];
  if (STRUCTS.has(csType)) return 'default';
  return 'default';
}

// Paramètres TypeScript -> paramètres C# ("type nom", défaut si optionnel).
function convertParams(tsParams) {
  if (!tsParams.trim()) return [];
  return splitTopLevel(tsParams).map((part) => {
    const match = /^(\.\.\.)?(\w+)(\?)?\s*:\s*(.+)$/.exec(part);
    if (!match) return part;
    const [, rest, name, optional, rawType] = match;
    let csType = convertType(rawType);
    if (rest) return `params ${csType} ${name}`;
    if (optional) return `${csType} ${name} = ${PARAM_DEFAULTS[name] ?? defaultFor(csType)}`;
    return `${csType} ${name}`;
  });
}

function namespaceFromDoc(name, doc) {
  if (NAMESPACE_OVERRIDES[name]) return NAMESPACE_OVERRIDES[name];
  const match = /^([A-Za-z][\w]*(?:\.[A-Za-z][\w]*)+)\s*:/.exec(doc || '');
  if (match) {
    const parts = match[1].split('.');
    // "UnityEngine.Transform" -> UnityEngine ; "VRC.SDK3.Data.DataList"
    // -> VRC.SDK3.Data ; nom imbriqué (…GraphicRaycaster.BlockingObjects)
    // déjà couvert par NAMESPACE_OVERRIDES.
    return parts.slice(0, -1).join('.');
  }
  return 'UnityEngine';
}

function parseMember(line, doc, ownerName) {
  const text = line.trim().replace(/;$/, '');
  let match = /^constructor\((.*)\)$/.exec(text);
  if (match) {
    const params = convertParams(match[1]);
    return {
      name: ownerName, kind: 'constructor', isStatic: false, returnType: ownerName,
      params, doc, tsSignature: text,
      signature: `public ${ownerName}(${params.join(', ')})`,
    };
  }
  match = /^\[(\w+):\s*([^\]]+)\]:\s*(.+)$/.exec(text);
  if (match) {
    const returnType = convertType(match[3]);
    return {
      name: 'this', kind: 'indexer', isStatic: false, returnType,
      params: [`${convertType(match[2])} ${match[1]}`], doc, tsSignature: text,
      signature: `public ${returnType} this[${convertType(match[2])} ${match[1]}] { get; set; }`,
    };
  }
  match = /^(static\s+)?(readonly\s+)?(\w+):\s*(.+)$/.exec(text);
  if (match) {
    const isStatic = Boolean(match[1]);
    const readonly = Boolean(match[2]);
    const returnType = convertType(match[4]);
    return {
      name: match[3], kind: 'property', isStatic, returnType, doc, tsSignature: text,
      signature: `public ${isStatic ? 'static ' : ''}${returnType} ${match[3]} { get;${readonly ? '' : ' set;'} }`,
    };
  }
  match = /^(static\s+)?(\w+)(<[^>]+>)?\((.*)\):\s*(.+)$/.exec(text);
  if (match) {
    const isStatic = Boolean(match[1]);
    const generics = match[3] ?? '';
    const params = convertParams(match[4]);
    const returnType = convertType(match[5]);
    const constraint = generics.includes('extends')
      ? ` where ${generics.slice(1, -1).split('extends')[0].trim()} : ${convertType(generics.slice(1, -1).split('extends')[1].trim())}`
      : '';
    const genericNames = generics
      ? `<${splitTopLevel(generics.slice(1, -1)).map((g) => g.split('extends')[0].trim()).join(', ')}>`
      : '';
    const isEvent = ownerName === 'UdonSharpBehaviour' && !isStatic && UDON_EVENTS.has(match[2]);
    const isUnityMessage = ownerName === 'MonoBehaviour' && !isStatic;
    const modifier = isUnityMessage
      ? 'protected virtual '
      : isEvent
        ? 'public virtual '
        : `public ${isStatic ? 'static ' : ''}`;
    return {
      name: match[2], kind: 'method', isStatic, returnType, params, doc,
      tsSignature: text,
      signature: `${modifier}${returnType} ${match[2]}${genericNames}(${params.join(', ')})${constraint}`,
    };
  }
  throw new Error(`Membre non parsé dans ${ownerName} : ${line}`);
}

export function parseCatalog(dts) {
  const types = [];
  const aliases = []; // { qualified, target }
  const lines = dts.split('\n');
  let pendingDoc = [];
  let inDoc = false;
  let current = null; // type en cours de lecture
  let inNamespace = null;

  const flushDoc = () => {
    const doc = cleanDoc(pendingDoc);
    pendingDoc = [];
    return doc;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inDoc) {
      pendingDoc.push(line);
      if (trimmed.endsWith('*/')) inDoc = false;
      continue;
    }
    if (trimmed.startsWith('/**')) {
      pendingDoc = [line];
      if (!trimmed.endsWith('*/') || trimmed === '/**') inDoc = true;
      continue;
    }
    if (trimmed.startsWith('/*')) continue; // bandeau de section / commentaire membre
    if (!trimmed) continue;
    if (trimmed.startsWith('//')) continue;

    if (current) {
      if (trimmed === '}') {
        types.push(current);
        current = null;
        pendingDoc = [];
        continue;
      }
      const doc = flushDoc();
      if (current.kind === 'enum') {
        const match = /^(\w+)\s*=\s*(-?\d+),?$/.exec(trimmed);
        if (!match) throw new Error(`Membre d’enum non parsé dans ${current.name} : ${line}`);
        current.members.push({
          name: match[1], kind: 'enumMember', value: match[2], doc,
          tsSignature: trimmed.replace(/,$/, ''),
          signature: `${match[1]} = ${match[2]}`,
        });
      } else {
        current.members.push(parseMember(trimmed, doc, current.name));
      }
      continue;
    }

    if (inNamespace) {
      if (trimmed === '}') {
        inNamespace = null;
        continue;
      }
      const match = /^type\s+(\w+)\s*=\s*(\w+);$/.exec(trimmed);
      if (match) aliases.push({ qualified: `${inNamespace}.${match[1]}`, target: match[2] });
      continue;
    }

    const doc = flushDoc();
    let match = /^declare type (\w+) = (\w+);$/.exec(trimmed);
    if (match) {
      types.push({
        name: match[1], kind: 'primitive', namespace: '', doc, members: [],
        tsSignature: trimmed,
      });
      continue;
    }
    match = /^declare function (\w+)\((.*)\): any;$/.exec(trimmed);
    if (match) {
      const name = match[1];
      let params = convertParams(match[2].replace(/\.\.\.args: any\[\]/, '...args: object[]'));
      if (name === 'UdonSynced') params = ['UdonSyncMode syncMode = UdonSyncMode.None'];
      if (name === 'RequireComponent') params = ['params Type[] requiredComponents'];
      if (name === 'SerializeField' || name === 'HideInInspector' || name === 'NetworkCallable') params = [];
      types.push({
        name, kind: 'attribute', namespace: namespaceFromDoc(name, doc), doc,
        stubName: `${name}Attribute`,
        members: [{
          name, kind: 'constructor', isStatic: false, returnType: name, params, doc,
          tsSignature: trimmed.replace(/;$/, ''),
          signature: `public ${name}Attribute(${params.join(', ')})`,
        }],
      });
      continue;
    }
    match = /^declare enum (\w+) \{$/.exec(trimmed);
    if (match) {
      current = {
        name: match[1], kind: 'enum', namespace: namespaceFromDoc(match[1], doc),
        doc, members: [],
      };
      continue;
    }
    match = /^declare namespace (\w+) \{$/.exec(trimmed);
    if (match) {
      inNamespace = match[1];
      continue;
    }
    match = /^(?:declare class|interface) (\w+)(<[^>]+>)?(?: extends ([\w.]+))? \{$/.exec(trimmed);
    if (match) {
      const name = match[1];
      current = {
        name,
        kind: STRUCTS.has(name) ? 'struct' : 'class',
        namespace: namespaceFromDoc(name, doc),
        base: match[3] ? convertType(match[3]) : undefined,
        generics: match[2] ?? undefined,
        doc,
        members: [],
      };
      if (name === 'UnityObject') current.stubName = 'Object';
      continue;
    }
    throw new Error(`Ligne de déclaration non parsée (ligne ${i + 1}) : ${line}`);
  }
  if (current) throw new Error(`Type non fermé : ${current.name}`);

  // Alias imbriqués réels (VRCPlayerApi.TrackingDataType…) rattachés au type cible.
  for (const alias of aliases) {
    const target = types.find((t) => t.name === alias.target);
    if (target) {
      target.aliases = [...(target.aliases ?? []), alias.qualified];
    }
  }

  // Écarts C#-only : types, attributs, membres, opérateurs.
  for (const extra of EXTRA_TYPES) types.push(structuredClone(extra));
  for (const attr of EXTRA_ATTRIBUTES) {
    types.push({
      name: attr.name, kind: 'attribute', namespace: attr.namespace, doc: attr.doc,
      stubName: `${attr.name}Attribute`, csOnly: true,
      members: [{
        name: attr.name, kind: 'constructor', isStatic: false, returnType: attr.name,
        params: attr.params, doc: attr.doc,
        signature: `public ${attr.name}Attribute(${attr.params.join(', ')})`,
      }],
    });
  }
  for (const [typeName, members] of Object.entries(EXTRA_MEMBERS)) {
    const type = types.find((t) => t.name === typeName);
    if (!type) throw new Error(`EXTRA_MEMBERS : type inconnu ${typeName}`);
    type.members.push(...structuredClone(members));
  }
  for (const [typeName, operators] of Object.entries(OPERATORS)) {
    const type = types.find((t) => t.name === typeName);
    if (!type) throw new Error(`OPERATORS : type inconnu ${typeName}`);
    for (const signature of operators) {
      const name = /operator\s*(\S+)\(/.exec(signature)?.[1] ?? 'operator';
      const params = splitTopLevel(signature.slice(signature.indexOf('(') + 1, -1));
      type.members.push({
        name: `operator ${name}`, kind: 'operator', isStatic: true,
        returnType: convertType(signature.replace(/^public static /, '').split(' operator')[0]),
        params, signature,
        doc: 'Opérateur C# surchargé (non typable dans le dialecte TypeScript).',
      });
    }
    // == / != exigent Equals / GetHashCode en C# lisible.
    type.members.push(
      { name: 'Equals', kind: 'method', isStatic: false, returnType: 'bool', params: ['object obj'], signature: 'public override bool Equals(object obj)' },
      { name: 'GetHashCode', kind: 'method', isStatic: false, returnType: 'int', params: [], signature: 'public override int GetHashCode()' },
    );
  }

  // UnityEvent<T> du catalogue + UnityEvent non générique réel.
  const unityEvent = types.find((t) => t.name === 'UnityEvent');
  if (unityEvent) {
    unityEvent.generics = '<T>';
    unityEvent.members = unityEvent.members.map((member) => ({
      ...member,
      signature: member.signature
        .replace('Action<void>', 'Action<T>')
        .replace('void Invoke(T arg = default)', 'void Invoke(T arg)'),
      params: (member.params ?? []).map((p) => p.replace('Action<void>', 'Action<T>')),
    }));
    const index = types.indexOf(unityEvent);
    types.splice(index, 0, {
      name: 'UnityEvent', kind: 'class', namespace: 'UnityEngine.Events',
      doc: 'UnityEngine.Events.UnityEvent : événement Inspector sans argument (Button.onClick).',
      members: [
        { name: 'AddListener', kind: 'method', isStatic: false, returnType: 'void', params: ['Action call'], signature: 'public void AddListener(Action call)' },
        { name: 'RemoveListener', kind: 'method', isStatic: false, returnType: 'void', params: ['Action call'], signature: 'public void RemoveListener(Action call)' },
        { name: 'RemoveAllListeners', kind: 'method', isStatic: false, returnType: 'void', params: [], signature: 'public void RemoveAllListeners()' },
        { name: 'Invoke', kind: 'method', isStatic: false, returnType: 'void', params: [], signature: 'public void Invoke()' },
      ],
    });
  }

  // Overrides de signatures out/ref, distinguées par arité si besoin.
  for (const type of types) {
    const byName = new Map();
    for (const member of type.members) {
      byName.set(member.name, [...(byName.get(member.name) ?? []), member]);
    }
    for (const member of type.members) {
      const plainKey = `${type.name}.${member.name}`;
      const substringKey = Object.keys(SIGNATURE_OVERRIDES).find((key) =>
        key.startsWith(`${plainKey}:`)
        && (member.tsSignature ?? '').includes(key.slice(plainKey.length + 1)));
      const override = (substringKey ? SIGNATURE_OVERRIDES[substringKey] : undefined)
        ?? (byName.get(member.name).length === 1 ? SIGNATURE_OVERRIDES[plainKey] : undefined);
      if (override) {
        member.signature = override;
        member.params = splitTopLevel(override.slice(override.indexOf('(') + 1, override.lastIndexOf(')')));
        const ret = /^(?:public|protected)(?:\s+(?:static|virtual|override))*\s+(\S+)\s+\w+/.exec(override);
        if (ret) member.returnType = ret[1];
      }
    }
  }

  // Nettoyage : pas de champs undefined dans le catalogue sérialisé.
  for (const type of types) {
    for (const key of Object.keys(type)) if (type[key] === undefined) delete type[key];
    for (const member of type.members) {
      for (const key of Object.keys(member)) if (member[key] === undefined || member[key] === '') delete member[key];
      if (!member.params?.length) delete member.params;
    }
  }
  return types;
}

/* ------------------------------------------------------------------ */
/* Rendu des stubs C# (vscode/UdonSharp.cs)                            */
/* ------------------------------------------------------------------ */

function docComment(doc, indent) {
  if (!doc) return [];
  const words = doc.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > 92 && current) {
      lines.push(current.trim());
      current = word;
    } else {
      current += ` ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.map((line) => `${indent}/// ${line}`);
}

function memberBody(member) {
  if (member.kind === 'property' || member.kind === 'indexer') return '';
  if (member.returnType === 'void' || member.kind === 'constructor') return ' { }';
  return ' => default;';
}

// Rend les stubs et annote chaque type/membre avec sa ligne (stubLine,
// 1-based) pour F12 dans le clone. Mute le catalogue passé.
export function renderCsharpStubs(catalog) {
  const lines = [];
  const push = (line = '') => lines.push(line);
  push('// Définitions de types C# / Udon# des APIs UdonSharp, Unity et VRChat,');
  push('// pour écrire des scripts Udon# directs (.cs) avec la même aide que');
  push('// les scripts TypeScript : complétion, survol, signatures, F12');
  push('// « Atteindre la définition » et contrôle conservateur des noms.');
  push('//');
  push('// FICHIER GÉNÉRÉ par scripts/generate-udon-types.mjs depuis');
  push('// vscode/udon.d.ts, la source unique du catalogue (mêmes types,');
  push('// mêmes membres, mêmes docs). Ne pas éditer à la main : modifier');
  push('// udon.d.ts (ou les tables d’écarts C# du générateur), puis relancer');
  push('//   node scripts/generate-udon-types.mjs');
  push('//');
  push('// Lecture seule dans le clone VS Code (types/UdonSharp.cs) et servi');
  push('// sur /vscode/UdonSharp.cs. Ce n’est PAS un script du projet :');
  push('// jamais synchronisé comme script utilisateur, jamais exporté dans');
  push('// le zip VRChat, et à ne surtout pas ajouter à un projet Unity (il');
  push('// redéclare les types réels du SDK Worlds). Il décrit l’API pour');
  push('// l’éditeur ; aucun compilateur C# ne tourne dans le navigateur et');
  push('// la compilation Udon finale reste validée dans Unity + SDK Worlds.');
  push('//');
  push('// Signatures C# réelles quand le dialecte TypeScript a dû adapter :');
  push('// paramètres out/ref (Physics.Raycast, VRCJson.Try…, TryGetValue des');
  push('// Data Containers, SmoothDamp…), surcharges entières écrasées par');
  push('// l’alias number (Random.Range(int, int)…), opérateurs surchargés');
  push('// (Vector3 + Vector3, Quaternion * Vector3…), attributs');
  push('// [UdonSynced(UdonSyncMode.Smooth)], [FieldChangeCallback("…")],');
  push('// [UdonBehaviourSyncMode(BehaviourSyncMode.Manual)], [NetworkCallable].');
  push('// Les types aplatis du dialecte (VRCPlayerApiTrackingDataType…) sont');
  push('// déclarés à plat ; l’alias imbriqué réel (VRCPlayerApi.TrackingDataType)');
  push('// est connu de la complétion et de F12.');
  push('');

  const byNamespace = new Map();
  for (const type of catalog) {
    if (type.kind === 'primitive') continue;
    if (!byNamespace.has(type.namespace)) byNamespace.set(type.namespace, []);
    byNamespace.get(type.namespace).push(type);
  }

  for (const [namespace, types] of byNamespace) {
    push(`namespace ${namespace}`);
    push('{');
    types.forEach((type, typeIndex) => {
      if (typeIndex > 0) push('');
      for (const line of docComment(type.doc, '    ')) push(line);
      if (type.aliases?.length) {
        push(`    /// Alias imbriqué réel : ${type.aliases.join(', ')}.`);
      }
      type.stubLine = lines.length + 1;
      const stubName = type.stubName ?? type.name;
      if (type.kind === 'enum') {
        push(`    public enum ${stubName}`);
        push('    {');
        for (const member of type.members) {
          for (const line of docComment(member.doc, '        ')) push(line);
          member.stubLine = lines.length + 1;
          push(`        ${member.signature},`);
        }
        push('    }');
        return;
      }
      if (type.kind === 'attribute') {
        push(`    public sealed class ${stubName} : Attribute`);
        push('    {');
        for (const member of type.members) {
          member.stubLine = lines.length + 1;
          push(`        ${member.signature} { }`);
        }
        push('    }');
        return;
      }
      const allStatic = type.members.length > 0
        && type.members.every((m) => m.isStatic && m.kind !== 'constructor');
      const modifiers = [
        'public',
        ABSTRACTS.has(type.name) ? 'abstract' : '',
        allStatic && type.kind === 'class' && !type.base && !ABSTRACTS.has(type.name) ? 'static' : '',
        type.kind === 'struct' ? 'struct' : 'class',
      ].filter(Boolean).join(' ');
      const generics = type.generics ?? '';
      const base = type.base ? ` : ${type.base}` : '';
      push(`    ${modifiers} ${stubName}${generics}${base}`);
      push('    {');
      type.members.forEach((member, memberIndex) => {
        if (memberIndex > 0 && member.doc) push('');
        for (const line of docComment(member.doc, '        ')) push(line);
        member.stubLine = lines.length + 1;
        push(`        ${member.signature}${memberBody(member)}`);
      });
      push('    }');
    });
    push('}');
    push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/* ------------------------------------------------------------------ */
/* Catalogue structuré (éditeur intégré + clone)                       */
/* ------------------------------------------------------------------ */

export function renderCatalogTs(catalog) {
  const body = catalog.map((type) => `  ${JSON.stringify(type)},`).join('\n');
  return `// Catalogue structuré des APIs Udon# / Unity / VRChat, GÉNÉRÉ par
// scripts/generate-udon-types.mjs depuis vscode/udon.d.ts (source
// unique, partagée avec les stubs C# vscode/UdonSharp.cs et la copie
// embarquée du clone VS Code). Ne pas éditer à la main : modifier
// udon.d.ts puis relancer \`node scripts/generate-udon-types.mjs\`.
// Consommé par client/src/udonAssist.ts (complétion, survol, signatures
// et contrôle des noms dans l'onglet Scripts, .cs comme .ts).

export interface UdonCatalogMember {
  name: string;
  kind: "method" | "property" | "constructor" | "indexer" | "enumMember" | "operator";
  signature: string;
  tsSignature?: string;
  doc?: string;
  isStatic?: boolean;
  returnType?: string;
  params?: string[];
  value?: string;
  stubLine?: number;
}

export interface UdonCatalogType {
  name: string;
  kind: "class" | "struct" | "enum" | "attribute" | "primitive";
  namespace: string;
  base?: string;
  generics?: string;
  doc?: string;
  stubName?: string;
  aliases?: string[];
  csOnly?: boolean;
  tsSignature?: string;
  stubLine?: number;
  members: UdonCatalogMember[];
}

export const UDON_CATALOG: UdonCatalogType[] = [
${body}
];
`;
}

function escapeTemplateLiteral(text) {
  return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
}

// Réinjecte les trois copies embarquées dans vscode/index.html.
// UDON_TYPES_LIB existe déjà (remplacement du contenu) ; le bloc C# est
// délimité par des marqueurs, créé juste après UDON_TYPES_LIB si absent.
export function embedInClone(cloneHtml, dts, csharp, catalog) {
  let html = cloneHtml.replace(
    /var UDON_TYPES_LIB = `\n[\s\S]*?\n`;/,
    () => `var UDON_TYPES_LIB = \`\n${escapeTemplateLiteral(dts.replace(/\n$/, ''))}\n\`;`,
  );
  if (!html.includes('var UDON_TYPES_LIB')) {
    throw new Error('UDON_TYPES_LIB introuvable dans vscode/index.html');
  }
  const catalogJson = JSON.stringify(catalog).replace(/<\/script/g, '<\\/script');
  const block = [
    '// UDON-CSHARP-GENERATED-BEGIN — généré par scripts/generate-udon-types.mjs, ne pas éditer.',
    `var UDON_CSHARP_LIB = \`\n${escapeTemplateLiteral(csharp.replace(/\n$/, ''))}\n\`;`,
    `var UDON_CSHARP_CATALOG = ${catalogJson};`,
    '// UDON-CSHARP-GENERATED-END',
  ].join('\n');
  if (html.includes('// UDON-CSHARP-GENERATED-BEGIN')) {
    html = html.replace(
      /\/\/ UDON-CSHARP-GENERATED-BEGIN[\s\S]*?\/\/ UDON-CSHARP-GENERATED-END/,
      () => block,
    );
  } else {
    html = html.replace(
      /(var UDON_TYPES_LIB = `\n[\s\S]*?\n`;)/,
      (match) => `${match}\n\n${block}`,
    );
  }
  return html;
}

export function generateAll() {
  const dts = fs.readFileSync(path.join(rootDir, 'vscode', 'udon.d.ts'), 'utf8');
  const catalog = parseCatalog(dts);
  const csharp = renderCsharpStubs(catalog);
  const catalogTs = renderCatalogTs(catalog);
  const cloneHtml = fs.readFileSync(path.join(rootDir, 'vscode', 'index.html'), 'utf8');
  const nextCloneHtml = embedInClone(cloneHtml, dts, csharp, catalog);
  return { dts, catalog, csharp, catalogTs, cloneHtml, nextCloneHtml };
}

function main() {
  const check = process.argv.includes('--check');
  const { catalog, csharp, catalogTs, cloneHtml, nextCloneHtml } = generateAll();
  const targets = [
    { file: path.join(rootDir, 'vscode', 'UdonSharp.cs'), content: csharp, label: 'vscode/UdonSharp.cs' },
    { file: path.join(rootDir, 'client', 'src', 'udonCatalog.generated.ts'), content: catalogTs, label: 'client/src/udonCatalog.generated.ts' },
    { file: path.join(rootDir, 'vscode', 'index.html'), content: nextCloneHtml, label: 'vscode/index.html (copies embarquées)' },
  ];
  let diverged = false;
  for (const target of targets) {
    const current = fs.existsSync(target.file) ? fs.readFileSync(target.file, 'utf8') : null;
    if (current === target.content) {
      console.log(`OK (à jour) ${target.label}`);
    } else if (check) {
      diverged = true;
      console.error(`DIVERGÉ ${target.label} : relancer node scripts/generate-udon-types.mjs`);
    } else {
      fs.writeFileSync(target.file, target.content);
      console.log(`Généré ${target.label} (${target.content.length} caractères)`);
    }
  }
  const typeCount = catalog.filter((t) => t.kind !== 'primitive').length;
  const memberCount = catalog.reduce((sum, t) => sum + t.members.length, 0);
  console.log(`Catalogue : ${typeCount} types/attributs, ${memberCount} membres, depuis vscode/udon.d.ts.`);
  if (diverged) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
