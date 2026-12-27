// Scripts de la map : TypeScript (.ts) converti en UdonSharp (.cs) à
// l'export, ou Udon# direct (.cs) exporté tel quel. Les deux vivent dans la
// scène (sauvegarde workspace + synchronisation room incluses) et
// s'attachent à un GameObject via son Udon Behaviour.
//
// Le convertisseur TypeScript couvre un sous-ensemble honnête et documenté
// (voir Help) : une classe exportée, champs typés, méthodes Start/Update/
// Interact et méthodes propres, if/else, for/while, opérateurs, appels
// Unity/VRChat courants. Toute construction hors sous-ensemble produit une
// erreur française avec numéro de ligne — jamais de C# silencieusement faux.
// La compilation Udon finale reste validée dans Unity + SDK Worlds.

import { checkCSharp } from "./udonAssist";

export type ScriptLanguage = "typescript" | "udonsharp";

export interface ScriptAsset {
  id: string;
  name: string; // nom de classe / fichier sans extension
  language: ScriptLanguage;
  source: string;
}

export interface ScriptIssue {
  line: number; // 1-based, 0 = fichier entier
  level: "error" | "warning";
  message: string;
}

export interface CompileResult {
  ok: boolean;
  className: string;
  fileName: string; // <ClassName>.cs
  csharp: string | null;
  issues: ScriptIssue[];
}

export const TS_TEMPLATE = `// Script TypeScript converti en Udon# (UdonSharp) à l'export VRChat.
// Attache ce script à un objet, puis interagis avec lui en VRChat :
// chaque Interact change la couleur et compte les interactions.
export class InteractExample extends UdonSharpBehaviour {
  public clickCount: int = 0;
  public target: GameObject;
  public highlightColor: Color;

  Start(): void {
    Debug.Log("InteractExample prêt");
  }

  Interact(): void {
    this.clickCount = this.clickCount + 1;
    if (this.target != null) {
      this.target.SetActive(this.clickCount % 2 == 0);
    }
    Debug.Log("Interactions : " + this.clickCount);
  }
}
`;

export const CS_TEMPLATE = `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;
using VRC.Udon;

// Script Udon# direct : exporté tel quel dans Assets/Scripts/ du zip.
// La compilation Udon finale se valide dans Unity avec le SDK Worlds.
public class InteractExampleDirect : UdonSharpBehaviour
{
    public int clickCount = 0;
    public GameObject target;

    void Start()
    {
        Debug.Log("InteractExampleDirect prêt");
    }

    public override void Interact()
    {
        clickCount = clickCount + 1;
        if (target != null)
        {
            target.SetActive(clickCount % 2 == 0);
        }
        Debug.Log("Interactions : " + clickCount);
    }
}
`;

// Types acceptés en champ / paramètre / retour. Alignés sur les
// déclarations TypeScript des APIs Udon# (vscode/udon.d.ts, chargées
// dans le clone de VS Code) : un type reconnu par Monaco doit aussi
// être convertible, sinon le soulignement disparaît dans le clone mais
// l'export échoue. Les using correspondants sont générés plus bas,
// seulement quand le script utilise ces namespaces.
const TYPE_MAP: Record<string, string> = {
  number: "float", float: "float", int: "int", double: "double",
  string: "string", boolean: "bool", bool: "bool", void: "void",
  byte: "byte", sbyte: "sbyte", short: "short", ushort: "ushort",
  uint: "uint", long: "long", ulong: "ulong", char: "char",
  Vector2: "Vector2", Vector3: "Vector3", Vector4: "Vector4",
  Quaternion: "Quaternion", Color: "Color", Color32: "Color32",
  Rect: "Rect", Bounds: "Bounds", Ray: "Ray", RaycastHit: "RaycastHit",
  Plane: "Plane", Matrix4x4: "Matrix4x4", LayerMask: "LayerMask",
  AnimationCurve: "AnimationCurve", Keyframe: "Keyframe",
  GameObject: "GameObject", Transform: "Transform",
  RectTransform: "RectTransform", Component: "Component",
  Behaviour: "Behaviour", MonoBehaviour: "MonoBehaviour",
  AudioSource: "AudioSource", AudioClip: "AudioClip",
  AudioListener: "AudioListener",
  Renderer: "Renderer", MeshRenderer: "MeshRenderer",
  SkinnedMeshRenderer: "SkinnedMeshRenderer", MeshFilter: "MeshFilter",
  Mesh: "Mesh", Material: "Material", Shader: "Shader",
  Texture: "Texture", Texture2D: "Texture2D", Sprite: "Sprite",
  Font: "Font", TextMesh: "TextMesh",
  Collider: "Collider", BoxCollider: "BoxCollider",
  SphereCollider: "SphereCollider", CapsuleCollider: "CapsuleCollider",
  MeshCollider: "MeshCollider", CharacterController: "CharacterController",
  Rigidbody: "Rigidbody", Joint: "Joint", HingeJoint: "HingeJoint",
  SpringJoint: "SpringJoint", FixedJoint: "FixedJoint",
  Collision: "Collision", ContactPoint: "ContactPoint",
  Light: "Light", Camera: "Camera", Animator: "Animator",
  Animation: "Animation", AnimationClip: "AnimationClip",
  ParticleSystem: "ParticleSystem", LineRenderer: "LineRenderer",
  TrailRenderer: "TrailRenderer",
  Canvas: "Canvas", CanvasScaler: "CanvasScaler",
  GraphicRaycaster: "GraphicRaycaster", Graphic: "Graphic",
  Button: "Button", Toggle: "Toggle", Slider: "Slider",
  InputField: "InputField", ScrollRect: "ScrollRect",
  Dropdown: "Dropdown", Image: "Image", Text: "Text",
  TextMeshProUGUI: "TextMeshProUGUI", TextMeshPro: "TextMeshPro",
  TMP_Text: "TMP_Text", TMP_InputField: "TMP_InputField",
  TMP_Dropdown: "TMP_Dropdown",
  KeyCode: "KeyCode", ForceMode: "ForceMode", Space: "Space",
  PrimitiveType: "PrimitiveType", RenderMode: "RenderMode",
  CursorLockMode: "CursorLockMode", LightType: "LightType",
  VRCPlayerApi: "VRCPlayerApi", VRCUrl: "VRCUrl",
  UdonBehaviour: "UdonBehaviour",
  NetworkEventTarget: "NetworkEventTarget", EventTiming: "EventTiming",
  HandType: "HandType", UdonInputEventArgs: "UdonInputEventArgs",
  SerializationResult: "SerializationResult", VideoError: "VideoError",
  HumanBodyBones: "HumanBodyBones",
  VRCUrlInputField: "VRCUrlInputField", VRCPickup: "VRCPickup",
  VRCStation: "VRCStation", VRCObjectPool: "VRCObjectPool",
  VRCObjectSync: "VRCObjectSync", VRCMirrorReflection: "VRCMirrorReflection",
  VRCSceneDescriptor: "VRCSceneDescriptor",
  VRCAvatarPedestal: "VRCAvatarPedestal", VRCPortalMarker: "VRCPortalMarker",
  VRCUIShape: "VRCUIShape", VRCBillboard: "VRCBillboard",
  VRCVelocityTracker: "VRCVelocityTracker",
  VRCUnityVideoPlayer: "VRCUnityVideoPlayer",
  VRCAVProVideoPlayer: "VRCAVProVideoPlayer",
  DataToken: "DataToken", DataList: "DataList",
  DataDictionary: "DataDictionary", TokenType: "TokenType",
  DataError: "DataError", JsonExportType: "JsonExportType",
  IVRCImageDownload: "IVRCImageDownload",
  IVRCStringDownload: "IVRCStringDownload", TextureInfo: "TextureInfo",
  ContactEnterInfo: "ContactEnterInfo", ContactExitInfo: "ContactExitInfo",
  PlayerDataInfo: "PlayerData.Info",
  object: "object",
};

// Using supplémentaires générés seulement si le script nomme un type ou
// une API du namespace : le .cs exporté reste minimal et compilable
// dans un projet Unity + SDK Worlds standard.
const EXTRA_USINGS: { using: string; names: RegExp }[] = [
  { using: "using VRC.SDK3.Data;", names: /\b(DataToken|DataList|DataDictionary|TokenType|DataError|JsonExportType|VRCJson)\b/ },
  { using: "using VRC.SDK3.Components;", names: /\b(VRCUrlInputField|VRCPickup|VRCStation|VRCObjectPool|VRCObjectSync|VRCMirrorReflection|VRCSceneDescriptor|VRCAvatarPedestal|VRCPortalMarker|VRCUIShape|VRCBillboard|VRCVelocityTracker|VRCEnablePersistence)\b/ },
  { using: "using VRC.SDK3.Video.Components;", names: /\bVRCUnityVideoPlayer\b/ },
  { using: "using VRC.SDK3.Video.Components.AVPro;", names: /\bVRCAVProVideoPlayer\b/ },
  { using: "using VRC.SDK3.Image;", names: /\b(VRCImageDownloader|IVRCImageDownload|TextureInfo)\b/ },
  { using: "using VRC.SDK3.StringLoading;", names: /\b(VRCStringDownloader|IVRCStringDownload)\b/ },
  { using: "using VRC.SDK3.Persistence;", names: /\b(PlayerData|PlayerDataInfo)\b/ },
  { using: "using VRC.Dynamics;", names: /\b(ContactEnterInfo|ContactExitInfo)\b/ },
  { using: "using UnityEngine.UI;", names: /\b(CanvasScaler|GraphicRaycaster|Graphic|MaskableGraphic|Selectable|Button|Toggle|Slider|InputField|ScrollRect|Dropdown|Image|Text)\b/ },
  { using: "using TMPro;", names: /\b(TextMeshProUGUI|TextMeshPro|TMP_Text|TMP_InputField|TMP_Dropdown|TextAlignmentOptions)\b/ },
];

function mapType(raw: string, line: number, issues: ScriptIssue[]): string | null {
  const t = raw.trim();
  const array = /^(.+)\[\]$/.exec(t);
  if (array?.[1]) {
    const inner = mapType(array[1], line, issues);
    return inner ? `${inner}[]` : null;
  }
  const mapped = TYPE_MAP[t];
  if (!mapped) {
    issues.push({
      line, level: "error",
      message: `Type « ${t} » non supporté par la conversion TypeScript → Udon#. Types supportés : ${Object.keys(TYPE_MAP).join(", ")} (et tableaux T[]). Pour ce type, écris le script en Udon# direct (.cs).`,
    });
    return null;
  }
  return mapped;
}

// Constructions TypeScript hors sous-ensemble : refusées explicitement.
const UNSUPPORTED: { re: RegExp; message: string }[] = [
  { re: /^\s*import\s/, message: "Les imports TypeScript ne sont pas convertis : les using UdonSharp/UnityEngine/VRC.SDKBase sont générés automatiquement. Retire cette ligne." },
  { re: /^\s*export\s+(default|const|let|var|function|interface|type|enum)\b/, message: "Seule « export class Nom extends UdonSharpBehaviour » est supportée au niveau du fichier." },
  { re: /\basync\b|\bawait\b/, message: "async/await n'existe pas en UdonSharp : utilise Update() ou SendCustomEventDelayedSeconds." },
  { re: /=>/, message: "Les fonctions fléchées (=>) ne sont pas supportées en UdonSharp : déclare une méthode nommée dans la classe." },
  { re: /\bfunction\s+\w+\s*\(/, message: "Les fonctions libres ne sont pas supportées : déclare une méthode dans la classe." },
  { re: /^\s*(interface|type|enum)\s+\w+/, message: "interface/type/enum TypeScript non supportés en UdonSharp : utilise les types Unity/VRChat listés dans l'aide, ou écris en Udon# direct." },
  { re: /\.(map|filter|forEach|reduce|find|some|every)\s*\(/, message: "Les méthodes de tableau map/filter/forEach… n'existent pas en UdonSharp : utilise une boucle for." },
  { re: /\.\.\./, message: "La syntaxe spread (...) n'est pas supportée en UdonSharp." },
  { re: /\bnew\s+(Promise|Map|Set|WeakMap|WeakSet)\b/, message: "Promise/Map/Set n'existent pas en UdonSharp." },
  { re: /\bconsole\.(warn|error|info|debug)\s*\(/, message: "Utilise Debug.Log / Debug.LogWarning / Debug.LogError (Unity) plutôt que console.*." },
  { re: /<[^<>\n]+>\s*\(/, message: "Les génériques TypeScript ne sont pas supportés en UdonSharp." },
  { re: /\btypeof\b|\binstanceof\b/, message: "typeof/instanceof TypeScript ne sont pas convertis en Udon#." },
  { re: /\?\./, message: "L'optional chaining (?.) n'est pas converti : teste explicitement != null." },
];

const EVENT_OVERRIDES = new Set([
  "Interact", "OnPlayerJoined", "OnPlayerLeft", "OnPlayerTriggerEnter",
  "OnPlayerTriggerExit", "OnPlayerTriggerStay", "OnPlayerCollisionEnter",
  "OnPlayerCollisionExit", "OnPlayerCollisionStay", "OnPlayerRespawn",
  "OnPickup", "OnDrop", "OnPickupUseDown", "OnPickupUseUp",
  "OnOwnershipTransferred", "OnOwnershipRequest", "OnDeserialization",
  "OnPreSerialization", "OnPostSerialization", "OnMasterTransferred",
  "OnVideoReady", "OnVideoStart", "OnVideoPlay", "OnVideoPause",
  "OnVideoEnd", "OnVideoLoop", "OnVideoError",
  "OnStationEntered", "OnStationExited",
  "OnAvatarChanged", "OnAvatarEyeHeightChanged", "OnLanguageChanged",
  "OnImageLoadSuccess", "OnImageLoadError",
  "OnStringLoadSuccess", "OnStringLoadError",
  "OnPlayerDataUpdated", "OnPlayerRestored",
  "OnContactEnter", "OnContactExit", "PostLateUpdate",
  "InputJump", "InputUse", "InputGrab", "InputDrop",
  "InputMoveHorizontal", "InputMoveVertical",
  "InputLookHorizontal", "InputLookVertical",
]);

function convertExpression(expr: string): string {
  let out = expr;
  // Template literals `texte ${expr} suite` -> $"texte {expr} suite"
  out = out.replace(/`([^`]*)`/g, (_m, inner: string) => `$"${inner.replace(/\$\{/g, "{")}"`);
  out = out.replace(/===/g, "==").replace(/!==/g, "!=");
  out = out.replace(/\bconsole\.log\s*\(/g, "Debug.Log(");
  out = out.replace(/\bMath\./g, "Mathf.");
  // new Vector3(...) / new Color(...) : identiques en C#. new Array() non.
  return out;
}

function convertParams(raw: string, line: number, issues: ScriptIssue[]): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts: string[] = [];
  for (const part of trimmed.split(",")) {
    const m = /^\s*(\w+)\s*(?::\s*([\w[\]]+))?\s*(?:=\s*(.+))?$/.exec(part);
    if (!m?.[1]) {
      issues.push({ line, level: "error", message: `Paramètre illisible : « ${part.trim()} ». Forme attendue : nom: Type.` });
      return null;
    }
    if (!m[2]) {
      issues.push({ line, level: "error", message: `Paramètre « ${m[1]} » sans type : Udon# exige un type explicite (ex. ${m[1]}: float).` });
      return null;
    }
    const type = mapType(m[2], line, issues);
    if (!type) return null;
    parts.push(`${type} ${m[1]}${m[3] ? ` = ${convertExpression(m[3].trim())}` : ""}`);
  }
  return parts.join(", ");
}

export function compileTypeScript(script: ScriptAsset): CompileResult {
  const issues: ScriptIssue[] = [];
  const lines = script.source.split("\n");
  let className = "";
  let classLine = 0;
  const body: string[] = [];
  let depth = 0; // profondeur d'accolades dans la classe (1 = membres)
  let pendingSynced = false;
  let sawClass = false;
  let classClosed = false;

  const indent = (d: number) => "    ".repeat(Math.max(1, d));

  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1;
    const line = rawLine.replace(/\r$/, "");
    const trimmed = line.trim();

    for (const u of UNSUPPORTED) {
      if (u.re.test(line) && !trimmed.startsWith("//")) {
        issues.push({ line: lineNo, level: "error", message: u.message });
      }
    }

    if (!sawClass) {
      if (!trimmed || trimmed.startsWith("//")) {
        if (trimmed.startsWith("//")) body.push(`// ${trimmed.slice(2).trim()}`);
        return;
      }
      const cls = /^export\s+class\s+(\w+)(?:\s+extends\s+(\w+))?\s*\{?\s*$/.exec(trimmed);
      if (cls?.[1]) {
        sawClass = true;
        className = cls[1];
        classLine = lineNo;
        if (cls[2] && cls[2] !== "UdonSharpBehaviour") {
          issues.push({ line: lineNo, level: "error", message: `La classe doit hériter de UdonSharpBehaviour (reçu : extends ${cls[2]}). UdonSharp ne supporte pas l'héritage entre scripts utilisateur.` });
        }
        if (trimmed.endsWith("{")) depth = 1;
        return;
      }
      issues.push({ line: lineNo, level: "error", message: `Hors de la classe, seul un commentaire ou « export class Nom extends UdonSharpBehaviour { » est attendu (reçu : « ${trimmed.slice(0, 60)} »).` });
      return;
    }

    if (classClosed) {
      if (trimmed && !trimmed.startsWith("//")) {
        issues.push({ line: lineNo, level: "error", message: "Contenu après la fin de la classe : un seul script UdonSharp = une seule classe par fichier." });
      }
      return;
    }

    if (depth === 0) {
      // Ligne « { » seule après la déclaration de classe.
      if (trimmed === "{") { depth = 1; return; }
      if (!trimmed || trimmed.startsWith("//")) return;
      issues.push({ line: lineNo, level: "error", message: `Accolade ouvrante de la classe attendue (reçu : « ${trimmed.slice(0, 60)} »).` });
      return;
    }

    const opens = (line.match(/\{/g) ?? []).length;
    const closes = (line.match(/\}/g) ?? []).length;

    if (depth === 1) {
      // ---- Niveau membres de la classe ----
      if (trimmed === "}") { depth = 0; classClosed = true; return; }
      if (!trimmed) { body.push(""); return; }
      if (trimmed.startsWith("//")) {
        if (/^\/\/\s*@UdonSynced\b/.test(trimmed)) pendingSynced = true;
        else body.push(`${indent(1)}${trimmed}`);
        return;
      }
      if (/^@UdonSynced\b/.test(trimmed)) { pendingSynced = true; return; }

      // Méthode : [public|private|protected] nom(params) [: type] {
      const method = /^(public|private|protected)?\s*(\w+)\s*\(([^)]*)\)\s*(?::\s*([\w[\]]+))?\s*(\{.*)?$/.exec(trimmed);
      const field = /^(public|private|protected)?\s*(readonly\s+)?(\w+)\s*:\s*([\w[\]]+)\s*(?:=\s*(.+?))?;?\s*$/.exec(trimmed);
      if (method?.[2] && !field) {
        const name = method[2];
        const params = convertParams(method[3] ?? "", lineNo, issues);
        const retRaw = method[4] ?? "void";
        const ret = mapType(retRaw, lineNo, issues);
        if (params === null || !ret) return;
        let modifier = method[1] ?? "";
        if (EVENT_OVERRIDES.has(name)) modifier = "public override";
        else if (!modifier && name !== "Start" && name !== "Update") modifier = "public";
        if (pendingSynced) {
          issues.push({ line: lineNo, level: "warning", message: "@UdonSynced sur une méthode ignoré : l'attribut concerne les champs." });
          pendingSynced = false;
        }
        body.push(`${indent(1)}${modifier ? modifier + " " : ""}${ret} ${name}(${params})`);
        const rest = (method[5] ?? "").trim();
        if (rest === "{") { body.push(`${indent(1)}{`); depth = 2; }
        else if (rest.startsWith("{") && rest.endsWith("}")) {
          // Méthode sur une ligne : Nom(): void { … }
          body.push(`${indent(1)}{`);
          const inner = rest.slice(1, -1).trim();
          if (inner) body.push(`${indent(2)}${convertExpression(inner)}`);
          body.push(`${indent(1)}}`);
          depth = 1;
        }
        else if (rest.startsWith("{")) {
          body.push(`${indent(1)}{`);
          const inner = rest.slice(1).trim();
          if (inner) body.push(`${indent(2)}${convertExpression(inner)}`);
          depth = 2;
        }
        else depth = 1.5 as unknown as number; // accolade sur la ligne suivante
        return;
      }
      if (field?.[3] && field[4]) {
        const type = mapType(field[4], lineNo, issues);
        if (!type) return;
        const modifier = field[1] ?? "public";
        if (pendingSynced) { body.push(`${indent(1)}[UdonSynced]`); pendingSynced = false; }
        const init = field[5] ? ` = ${convertExpression(field[5].trim())}` : "";
        body.push(`${indent(1)}${modifier} ${type} ${field[3]}${init};`);
        return;
      }
      issues.push({
        line: lineNo, level: "error",
        message: `Membre de classe non reconnu : « ${trimmed.slice(0, 70)} ». Formes supportées : « public nom: Type = valeur; » et « NomMethode(param: Type): Type { … } ».`,
      });
      return;
    }

    if ((depth as unknown as number) === 1.5) {
      if (trimmed === "{") { body.push(`${indent(1)}{`); depth = 2; return; }
      issues.push({ line: lineNo, level: "error", message: `Accolade ouvrante de méthode attendue (reçu : « ${trimmed.slice(0, 60)} »).` });
      depth = 2;
      return;
    }

    // ---- Corps de méthode (depth >= 2) ----
    let converted = convertExpression(trimmed);
    // Déclarations locales typées : const/let/var nom: Type = expr;
    const decl = /^(const|let|var)\s+(\w+)\s*(?::\s*([\w[\]]+))?\s*(?:=\s*(.+?))?;?$/.exec(converted);
    if (decl?.[2]) {
      if (decl[3]) {
        const type = mapType(decl[3], lineNo, issues);
        if (!type) return;
        converted = `${type} ${decl[2]}${decl[4] ? ` = ${decl[4]}` : ""};`;
      } else {
        converted = `var ${decl[2]}${decl[4] ? ` = ${decl[4]}` : ""};`;
      }
      body.push(`${indent(depth)}${converted}`);
      return;
    }
    // for (let i = 0; i < n; i++) / for (const x of liste)
    const forOf = /^for\s*\(\s*(?:const|let|var)\s+(\w+)\s+of\s+(.+)\)\s*\{?$/.exec(converted);
    if (forOf?.[1] && forOf[2]) {
      body.push(`${indent(depth)}foreach (var ${forOf[1]} in ${forOf[2]})${trimmed.endsWith("{") ? " {" : ""}`);
      depth += opens - closes;
      return;
    }
    converted = converted.replace(
      /^for\s*\(\s*(?:const|let|var)\s+(\w+)\s*(?::\s*[\w[\]]+)?\s*=/,
      "for (int $1 =",
    );
    const lineDepth = trimmed.startsWith("}") ? depth - 1 : depth;
    if (trimmed) body.push(`${indent(lineDepth)}${converted}`);
    else body.push("");
    depth += opens - closes;
    if (depth < 1) {
      issues.push({ line: lineNo, level: "error", message: "Accolade fermante en trop." });
      depth = 1;
    }
  });

  if (!sawClass) {
    issues.push({ line: 0, level: "error", message: "Aucune classe trouvée : le script doit contenir « export class Nom extends UdonSharpBehaviour { … } »." });
  } else if (!classClosed) {
    issues.push({ line: classLine, level: "error", message: `Classe ${className} non fermée : accolade fermante finale manquante.` });
  }
  if (className && script.name && className !== script.name) {
    issues.push({
      line: classLine, level: "warning",
      message: `La classe s'appelle ${className} mais le script ${script.name} : le fichier exporté sera ${className}.cs (Unity exige classe = fichier). Renomme le script pour aligner.`,
    });
  }

  const hasError = issues.some((i) => i.level === "error");
  const header = [
    "using UdonSharp;",
    "using UnityEngine;",
    "using VRC.SDKBase;",
    "using VRC.Udon;",
    ...EXTRA_USINGS.filter((extra) => extra.names.test(script.source)).map((extra) => extra.using),
    "",
    `// Généré depuis le script TypeScript « ${script.name}.ts » de l'éditeur de map WebXR.`,
    "// Ne pas éditer ce .cs à la main dans Unity : modifie le .ts puis réexporte.",
    `public class ${className} : UdonSharpBehaviour`,
    "{",
  ];
  // Retire les commentaires de tête dupliqués dans le corps (avant la classe).
  const csharp = hasError ? null : [...header, ...body, "}", ""].join("\n");
  return {
    ok: !hasError,
    className: className || script.name,
    fileName: `${className || script.name}.cs`,
    csharp,
    issues,
  };
}

// Validation de base d'un Udon# direct : pas de compilation C# dans le
// navigateur, seulement les contrôles structurels honnêtes, plus le
// contrôle conservateur des noms contre les définitions C# générées
// (avertissements non bloquants, voir udonAssist.ts).
export function validateUdonSharp(script: ScriptAsset): CompileResult {
  const issues: ScriptIssue[] = [];
  const src = script.source;
  const lines = src.split("\n");
  const classMatch = /class\s+(\w+)\s*:\s*([^{]+)\{/.exec(src);
  let className = script.name;
  if (!classMatch?.[1]) {
    issues.push({ line: 0, level: "error", message: "Aucune classe trouvée : un script Udon# direct doit déclarer « public class Nom : UdonSharpBehaviour { … } »." });
  } else {
    className = classMatch[1];
    if (!(classMatch[2] ?? "").includes("UdonSharpBehaviour")) {
      issues.push({ line: 0, level: "error", message: `La classe ${className} n'hérite pas de UdonSharpBehaviour : VRChat ne pourra pas l'utiliser comme programme Udon.` });
    }
    if (className !== script.name) {
      issues.push({ line: 0, level: "warning", message: `La classe s'appelle ${className} mais le script ${script.name} : Unity exige classe = fichier, le zip contiendra ${className}.cs.` });
    }
  }
  for (const needed of ["using UdonSharp;", "using UnityEngine;"]) {
    if (!src.includes(needed)) {
      issues.push({ line: 0, level: "warning", message: `« ${needed} » absent : il est attendu dans un script UdonSharp (ajoute-le en tête du fichier).` });
    }
  }
  let balance = 0;
  let minBalance = 0;
  lines.forEach((l) => {
    const code = l.replace(/\/\/.*$/, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
    balance += (code.match(/\{/g) ?? []).length - (code.match(/\}/g) ?? []).length;
    minBalance = Math.min(minBalance, balance);
  });
  if (balance !== 0 || minBalance < 0) {
    issues.push({ line: 0, level: "error", message: `Accolades déséquilibrées (solde ${balance}) : vérifie les { } du script.` });
  }
  // Contrôle conservateur des noms contre les définitions C# / Udon#
  // générées depuis le catalogue (udonAssist.ts) : attribut, type ou
  // membre certainement inconnu. Avertissements seulement — jamais
  // bloquants pour l'export, la compilation finale reste dans Unity.
  for (const issue of checkCSharp(src)) {
    issues.push({ line: issue.line, level: "warning", message: issue.message });
  }
  const hasError = issues.some((i) => i.level === "error");
  return {
    ok: !hasError,
    className,
    fileName: `${className}.cs`,
    csharp: hasError ? null : (src.endsWith("\n") ? src : `${src}\n`),
    issues,
  };
}

export function compileScript(script: ScriptAsset): CompileResult {
  return script.language === "typescript" ? compileTypeScript(script) : validateUdonSharp(script);
}

export function cleanScriptName(raw: string): string {
  const cleaned = raw.replace(/\.(ts|cs)$/i, "").replace(/[^A-Za-z0-9_]/g, "");
  if (!cleaned) return "";
  return /^[0-9]/.test(cleaned) ? `Script${cleaned}` : cleaned;
}
