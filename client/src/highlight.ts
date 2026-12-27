// Coloration syntaxique des scripts TypeScript (.ts) et Udon# (.cs).
//
// Tokenizer maison, sans dépendance : il découpe la source en jetons
// (mots-clés, contrôle, types, classes, méthodes, propriétés, chaînes,
// nombres, commentaires, décorateurs/attributs, constantes, ponctuation)
// que ScriptEditor.tsx rend dans une couche colorée alignée caractère par
// caractère sous le textarea d'édition.
//
// Invariant essentiel pour l'alignement : la concaténation des textes des
// jetons reproduit la source à l'identique (aucun caractère perdu, ajouté
// ou réordonné). Vérifié par client/test-highlight.ts.

import type { ScriptLanguage } from "./udon";

export type ScriptTokenKind =
  | "plain"
  | "keyword"
  | "control"
  | "primitive"
  | "type"
  | "namespace"
  | "method"
  | "property"
  | "variable"
  | "string"
  | "regexp"
  | "number"
  | "comment"
  | "decorator"
  | "constant"
  | "preprocessor"
  | "punctuation"
  | "operator";

export interface ScriptToken {
  kind: ScriptTokenKind;
  text: string;
}

// Mots de contrôle de flux : colorés différemment des autres mots-clés,
// comme dans VS Code / Rider (if/for/return en violet, class/public en bleu).
const CONTROL_WORDS = new Set([
  "if", "else", "for", "foreach", "while", "do", "switch", "case", "default",
  "break", "continue", "return", "throw", "try", "catch", "finally", "yield",
  "await", "in", "of", "is", "as",
]);

const TS_KEYWORDS = new Set([
  "export", "class", "extends", "implements", "public", "private", "protected",
  "readonly", "static", "abstract", "async", "function", "constructor", "get",
  "set", "interface", "type", "enum", "namespace", "declare", "override",
  "import", "from", "new", "typeof", "instanceof", "delete", "void", "let",
  "const", "var", "keyof", "infer", "satisfies", "accessor",
]);

const CS_KEYWORDS = new Set([
  "using", "namespace", "class", "struct", "interface", "enum", "public",
  "private", "protected", "internal", "static", "readonly", "const", "virtual",
  "override", "abstract", "sealed", "async", "new", "typeof", "nameof", "get",
  "set", "add", "remove", "event", "delegate", "operator", "implicit",
  "explicit", "extern", "unsafe", "fixed", "lock", "checked", "unchecked",
  "stackalloc", "partial", "record", "init", "required", "scoped", "out",
  "ref", "params", "where", "when", "global", "alias", "assembly", "module",
  "field", "property", "method", "param", "type", "var", "dynamic",
]);

const TS_PRIMITIVES = new Set([
  "string", "number", "boolean", "any", "unknown", "never", "symbol", "bigint",
  "int", "float", "double", "bool", "object", "void",
]);

const CS_PRIMITIVES = new Set([
  "string", "int", "float", "double", "bool", "char", "byte", "sbyte", "short",
  "ushort", "uint", "long", "ulong", "decimal", "object", "void", "nint", "nuint",
]);

const CONSTANTS = new Set([
  "true", "false", "null", "undefined", "this", "base", "super", "NaN", "Infinity",
]);

// Types Unity / VRChat / UdonSharp reconnus nommément (en plus de
// l'heuristique PascalCase) : ils restent « type » même après un point
// (UnityEngine.Vector3) ou avant une parenthèse (new Vector3(...)).
const KNOWN_TYPES = new Set([
  "UdonSharpBehaviour", "UdonBehaviour", "UdonSynced", "FieldChangeCallback",
  "UdonBehaviourSyncMode", "SyncMode", "GameObject", "Transform", "RectTransform",
  "Vector2", "Vector3", "Vector4", "Quaternion", "Color", "Color32", "Matrix4x4",
  "AudioSource", "AudioClip", "Renderer", "MeshRenderer", "SkinnedMeshRenderer",
  "Material", "Mesh", "MeshFilter", "Collider", "BoxCollider", "SphereCollider",
  "CapsuleCollider", "MeshCollider", "Rigidbody", "Light", "Camera", "Canvas",
  "Animator", "Animation", "ParticleSystem", "Component", "Behaviour",
  "MonoBehaviour", "Object", "ScriptableObject", "Texture", "Texture2D", "Sprite",
  "Shader", "Font", "TextMesh", "LineRenderer", "TrailRenderer", "Joint",
  "HingeJoint", "SpringJoint", "CharacterController", "NavMeshAgent",
  "VRCPlayerApi", "VRCUrl", "VRCStation", "VRCMirrorReflection", "Networking",
  "Debug", "Mathf", "Time", "Input", "Physics", "Random", "Application",
  "Screen", "Cursor", "PlayerPrefs", "Resources", "SceneManager", "ColorUtility",
  "String", "Int32", "Int64", "Single", "Double", "Boolean", "DateTime",
  "TimeSpan", "Exception", "Array", "List", "Dictionary", "HashSet",
  "DataList", "DataDictionary", "DataToken", "SerializeField", "Header",
  "Range", "Tooltip", "Space", "HideInInspector", "RequireComponent",
  "AddComponentMenu", "TextMeshPro", "TextMeshProUGUI", "Image", "Button",
  "Toggle", "Slider", "InputField", "ScrollRect", "Dropdown", "EventSystem",
  "GraphicRaycaster", "CanvasScaler", "Rect", "Bounds", "Ray", "RaycastHit",
  "Plane", "LayerMask", "WaitForSeconds", "Coroutine", "IEnumerator",
]);

const MULTI_OPERATORS = [
  ">>>=", "...", "===", "!==", "**=", "<<=", ">>=", "&&=", "||=", "??=",
  "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=",
  "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", ">>>", "**", "::",
  "->", "..",
];

const IDENT_START = /[\p{L}_$]/u;
const IDENT_PART = /[\p{L}\p{N}_$]/u;
const NUMBER_RE =
  /(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*)?\.\d[\d_]*(?:[eE][+-]?\d+)?|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)[fFmMdDuUlL]*/y;

interface PrevToken {
  kind: ScriptTokenKind;
  text: string;
}

export function tokenizeScriptSyntax(source: string, language: ScriptLanguage): ScriptToken[] {
  const tokens: ScriptToken[] = [];
  const keywords = language === "typescript" ? TS_KEYWORDS : CS_KEYWORDS;
  const primitives = language === "typescript" ? TS_PRIMITIVES : CS_PRIMITIVES;
  let i = 0;
  const len = source.length;

  const push = (kind: ScriptTokenKind, text: string) => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push({ kind, text });
  };

  const nextNonSpaceChar = (from: number): string => {
    let j = from;
    while (j < len && (source[j] === " " || source[j] === "\t")) j++;
    return source[j] ?? "";
  };

  // Identifiant qui suit un « : » (détection champ/paramètre typé en TS).
  const identifierAfterColon = (colonIndex: number): string => {
    let j = colonIndex + 1;
    while (j < len && (source[j] === " " || source[j] === "\t")) j++;
    let word = "";
    while (j < len && IDENT_PART.test(source[j] ?? "")) {
      word += source[j];
      j++;
    }
    return word;
  };

  const classifyIdentifier = (
    word: string,
    prev: PrevToken | null,
    pending: "type" | "namespace" | null,
    wordEnd: number,
  ): ScriptTokenKind => {
    if (pending === "namespace" && word !== "static" && !keywords.has(word)) return "namespace";
    if (pending === "type") return "type";
    const nextChar = nextNonSpaceChar(wordEnd);
    if (prev?.text === ".") {
      if (KNOWN_TYPES.has(word)) return "type";
      return nextChar === "(" ? "method" : "property";
    }
    if (CONSTANTS.has(word)) return "constant";
    if (primitives.has(word)) return "primitive";
    if (CONTROL_WORDS.has(word)) return "control";
    if (keywords.has(word)) return "keyword";
    if (KNOWN_TYPES.has(word)) return "type";
    // Nom déclaré après un type : public GameObject target / int compteur.
    if (prev && (prev.kind === "type" || prev.kind === "primitive" || prev.kind === "namespace")) {
      return nextChar === "(" ? "method" : "variable";
    }
    if (nextChar === "(") {
      // new Vector3(...) : constructeur de type, pas une méthode.
      if (prev?.text === "new" && /^[A-Z]/.test(word)) return "type";
      return "method";
    }
    if (nextChar === ":") {
      // Champ/paramètre typé (clickCount: int), argument nommé C#
      // (count: 1), clé d'objet ({ x: 1 }) — mais pas l'opérande d'un
      // ternaire (cond ? a : b).
      const colonIndex = source.indexOf(":", wordEnd);
      const after = colonIndex >= 0 ? identifierAfterColon(colonIndex) : "";
      const afterIsType = primitives.has(after) || KNOWN_TYPES.has(after) || /^[A-Z]/.test(after);
      const prevIsDecl =
        prev === null ||
        ["{", ";", ",", "(", "public", "private", "protected", "readonly", "static"].includes(prev.text);
      if (afterIsType || prevIsDecl) return "property";
    }
    if (/^[A-Z]/.test(word)) return "type";
    return "variable";
  };

  interface StringStart {
    prefixLen: number;
    quote: string;
    verbatim: boolean;
    interpolated: boolean;
    rawQuotes: number; // >= 3 : chaîne brute C# """..."""
  }

  const stringStartAt = (pos: number): StringStart | null => {
    const rest = source.slice(pos, pos + 8);
    if (language === "udonsharp") {
      const raw = /^(\$\$|\$)?("{3,})/.exec(rest);
      if (raw?.[2]) {
        return {
          prefixLen: (raw[1] ?? "").length,
          quote: '"',
          verbatim: true,
          interpolated: Boolean(raw[1]),
          rawQuotes: raw[2].length,
        };
      }
      const prefixed = /^(\$@|@\$|\$|@)"/.exec(rest);
      if (prefixed?.[1]) {
        return {
          prefixLen: prefixed[1].length,
          quote: '"',
          verbatim: prefixed[1].includes("@"),
          interpolated: prefixed[1].includes("$"),
          rawQuotes: 0,
        };
      }
      if (rest.startsWith('"')) {
        return { prefixLen: 0, quote: '"', verbatim: false, interpolated: false, rawQuotes: 0 };
      }
      if (rest.startsWith("'")) {
        return { prefixLen: 0, quote: "'", verbatim: false, interpolated: false, rawQuotes: 0 };
      }
      return null;
    }
    const ch = rest[0] ?? "";
    if (ch === '"' || ch === "'" || ch === "`") {
      return { prefixLen: 0, quote: ch, verbatim: false, interpolated: ch === "`", rawQuotes: 0 };
    }
    return null;
  };

  // Consomme une chaîne (et, pour les interpolations, le code entre
  // accolades via scanCode récursif). i est sur le premier caractère.
  const scanString = (start: StringStart) => {
    const segStart0 = i;
    i += start.prefixLen + (start.rawQuotes || 1);
    if (start.rawQuotes >= 3) {
      const closing = '"'.repeat(start.rawQuotes);
      const end = source.indexOf(closing, i);
      i = end === -1 ? len : end + start.rawQuotes;
      push("string", source.slice(segStart0, i));
      return;
    }
    let segStart = segStart0;
    while (i < len) {
      const ch = source[i] ?? "";
      if (!start.verbatim && ch === "\\") {
        i += 2;
        continue;
      }
      if (start.verbatim && ch === start.quote && source[i + 1] === start.quote) {
        i += 2;
        continue;
      }
      if (ch === start.quote) {
        i++;
        push("string", source.slice(segStart, i));
        return;
      }
      if (start.quote !== "`" && ch === "\n") {
        // Chaîne non fermée : on s'arrête avant le saut de ligne.
        push("string", source.slice(segStart, i));
        return;
      }
      if (start.interpolated && language === "typescript" && ch === "$" && source[i + 1] === "{") {
        push("string", source.slice(segStart, i));
        push("punctuation", "${");
        i += 2;
        scanCode(true);
        if (source[i] === "}") {
          push("punctuation", "}");
          i++;
        }
        segStart = i;
        continue;
      }
      if (start.interpolated && language === "udonsharp" && ch === "{") {
        if (source[i + 1] === "{") {
          i += 2; // {{ = accolade littérale
          continue;
        }
        push("string", source.slice(segStart, i));
        push("punctuation", "{");
        i++;
        scanCode(true);
        if (source[i] === "}") {
          push("punctuation", "}");
          i++;
        }
        segStart = i;
        continue;
      }
      if (start.interpolated && language === "udonsharp" && ch === "}" && source[i + 1] === "}") {
        i += 2; // }} = accolade littérale
        continue;
      }
      i++;
    }
    push("string", source.slice(segStart, i));
  };

  // Expression régulière TypeScript : seulement là où une valeur est
  // attendue (après opérateur/mot-clé), jamais après un identifiant,
  // un nombre, « ) » ou « ] » (là, « / » est une division).
  const regexEndAt = (pos: number, prev: PrevToken | null): number => {
    if (language !== "typescript") return -1;
    const allowed =
      prev === null ||
      prev.kind === "operator" ||
      prev.kind === "control" ||
      ["(", "[", "{", ";", ",", ":", "?", "=", "return", "typeof", "case", "new", "delete", "void"].includes(prev.text);
    if (!allowed) return -1;
    let j = pos + 1;
    let inClass = false;
    while (j < len) {
      const ch = source[j] ?? "";
      if (ch === "\n") return -1;
      if (ch === "\\") {
        j += 2;
        continue;
      }
      if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      else if (ch === "/" && !inClass) {
        j++;
        while (j < len && /[a-z]/i.test(source[j] ?? "")) j++;
        return j;
      }
      j++;
    }
    return -1;
  };

  // Attribut C# [UdonSynced] / [Header("...")] : crochet en position de
  // déclaration (début, après { } ; ] ( ,) suivi d'un nom PascalCase.
  // Un index tableau arr[i] ou un type int[] ne matche pas (prev différent).
  const attributeNameEndAt = (pos: number, prev: PrevToken | null): number => {
    if (language !== "udonsharp") return -1;
    const allowedPrev =
      prev === null || ["{", "}", ";", "]", "(", ","].includes(prev.text);
    if (!allowedPrev) return -1;
    const match = /^\[\s*([A-Za-z_][\w]*(?:\s*\.\s*[A-Za-z_][\w]*)*)\s*(?=[(\]])/.exec(
      source.slice(pos),
    );
    if (!match?.[1]) return -1;
    const first = match[1].split(".")[0]?.trim() ?? "";
    if (!/^[A-Z]/.test(first) && !KNOWN_TYPES.has(first)) return -1;
    return pos + match[0].length;
  };

  function scanCode(inInterpolation: boolean) {
    let braceDepth = 0;
    let prev: PrevToken | null = null;
    let pending: "type" | "namespace" | null = null;
    let atLineStart = true;

    while (i < len) {
      const ch = source[i] ?? "";

      if (inInterpolation && ch === "}" && braceDepth === 0) return;

      // Espaces (conservés tels quels pour l'alignement).
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        let j = i;
        while (j < len && " \t\r\n".includes(source[j] ?? "")) j++;
        const text = source.slice(i, j);
        push("plain", text);
        if (text.includes("\n")) atLineStart = true;
        i = j;
        continue;
      }

      // Commentaires // … et /* … */ (y compris /// doc C#).
      if (ch === "/" && source[i + 1] === "/") {
        let j = i;
        while (j < len && source[j] !== "\n") j++;
        push("comment", source.slice(i, j));
        i = j;
        atLineStart = false;
        continue;
      }
      if (ch === "/" && source[i + 1] === "*") {
        const end = source.indexOf("*/", i + 2);
        const j = end === -1 ? len : end + 2;
        push("comment", source.slice(i, j));
        i = j;
        atLineStart = false;
        continue;
      }

      // Directive préprocesseur C# en début de ligne (#region, #if…).
      if (language === "udonsharp" && ch === "#" && atLineStart) {
        let j = i;
        while (j < len && source[j] !== "\n") j++;
        push("preprocessor", source.slice(i, j));
        prev = { kind: "preprocessor", text: "#" };
        i = j;
        atLineStart = false;
        continue;
      }

      // Chaînes et caractères.
      const stringStart = stringStartAt(i);
      if (stringStart) {
        scanString(stringStart);
        prev = { kind: "string", text: stringStart.quote };
        pending = null;
        atLineStart = false;
        continue;
      }

      // Expression régulière TypeScript.
      if (ch === "/") {
        const end = regexEndAt(i, prev);
        if (end > i) {
          push("regexp", source.slice(i, end));
          prev = { kind: "regexp", text: "/" };
          pending = null;
          atLineStart = false;
          i = end;
          continue;
        }
      }

      // Nombres (décimal, hex, binaire, exposant, suffixes f/m/u/l).
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(source[i + 1] ?? ""))) {
        NUMBER_RE.lastIndex = i;
        const match = NUMBER_RE.exec(source);
        if (match?.[0]) {
          push("number", match[0]);
          prev = { kind: "number", text: match[0] };
          pending = null;
          atLineStart = false;
          i += match[0].length;
          continue;
        }
      }

      // Décorateur TypeScript @UdonSynced.
      if (language === "typescript" && ch === "@" && IDENT_START.test(source[i + 1] ?? "")) {
        let j = i + 1;
        while (j < len && IDENT_PART.test(source[j] ?? "")) j++;
        push("decorator", source.slice(i, j));
        prev = { kind: "decorator", text: source.slice(i + 1, j) };
        pending = null;
        atLineStart = false;
        i = j;
        continue;
      }

      // Identifiant verbatim C# (@class, @event…).
      if (language === "udonsharp" && ch === "@" && IDENT_START.test(source[i + 1] ?? "")) {
        let j = i + 1;
        while (j < len && IDENT_PART.test(source[j] ?? "")) j++;
        push("variable", source.slice(i, j));
        prev = { kind: "variable", text: source.slice(i + 1, j) };
        pending = null;
        atLineStart = false;
        i = j;
        continue;
      }

      // Champ privé TypeScript #compteur.
      if (language === "typescript" && ch === "#" && IDENT_START.test(source[i + 1] ?? "")) {
        let j = i + 1;
        while (j < len && IDENT_PART.test(source[j] ?? "")) j++;
        push("variable", source.slice(i, j));
        prev = { kind: "variable", text: source.slice(i, j) };
        pending = null;
        atLineStart = false;
        i = j;
        continue;
      }

      // Attribut C# [UdonSynced] : crochet + nom pointé en couleur
      // décorateur, arguments ensuite scannés normalement.
      if (ch === "[") {
        const nameEnd = attributeNameEndAt(i, prev);
        if (nameEnd > i) {
          push("decorator", source.slice(i, nameEnd));
          prev = { kind: "decorator", text: "[" };
          pending = null;
          atLineStart = false;
          i = nameEnd;
          continue;
        }
      }

      // Identifiants et mots-clés.
      if (IDENT_START.test(ch)) {
        let j = i;
        while (j < len && IDENT_PART.test(source[j] ?? "")) j++;
        const word = source.slice(i, j);
        const kind = classifyIdentifier(word, prev, pending, j);
        push(kind, word);
        if (prev?.text !== ".") {
          if (["class", "interface", "enum", "struct", "record"].includes(word)) pending = "type";
          else if (word === "namespace") pending = "namespace";
          else if (word === "using" && language === "udonsharp") pending = "namespace";
          else if (word === "extends" || word === "implements") pending = "type";
          else if (pending === "namespace" && kind === "namespace") pending = "namespace";
          else if (pending === "namespace" && word === "static") pending = "namespace";
          else pending = null;
        } else if (pending !== "namespace") {
          pending = null;
        }
        prev = { kind, text: word };
        atLineStart = false;
        i = j;
        continue;
      }

      // Opérateurs multi-caractères.
      const multi = MULTI_OPERATORS.find((op) => source.startsWith(op, i));
      if (multi) {
        push("operator", multi);
        prev = { kind: "operator", text: multi };
        if (pending === "namespace" && multi !== ".") pending = null;
        atLineStart = false;
        i += multi.length;
        continue;
      }

      // Ponctuation et opérateurs simples.
      const isPunctuation = "{}()[];,:.".includes(ch);
      push(isPunctuation ? "punctuation" : "operator", ch);
      if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      if (pending === "namespace" && ch !== ".") pending = null;
      if (pending === "type" && ch === "{") pending = null;
      prev = { kind: isPunctuation ? "punctuation" : "operator", text: ch };
      atLineStart = false;
      i++;
    }
  }

  scanCode(false);
  return tokens;
}
