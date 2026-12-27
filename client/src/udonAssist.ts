// Aide à l'écriture des scripts Udon# directs (.cs) — et, par le même
// catalogue, des scripts TypeScript (.ts) — dans l'onglet Scripts intégré :
// complétion, survol, aide de signature et contrôle conservateur des noms.
//
// Source unique : UDON_CATALOG (client/src/udonCatalog.generated.ts),
// généré depuis vscode/udon.d.ts par scripts/generate-udon-types.mjs,
// partagé avec les stubs C# vscode/UdonSharp.cs et le clone VS Code
// (qui embarque le même catalogue en JSON et réimplémente ces providers
// côté Monaco). Aucun compilateur C# ne tourne dans le navigateur : ce
// module résout les noms connus du catalogue (types, membres hérités,
// variables déclarées, enchaînements Receiver.Member) et ne signale que
// des erreurs certaines (type inconnu en déclaration, membre inconnu sur
// un receveur connu, attribut inconnu). Tout le reste — inférence fine,
// surcharges par types d'arguments, règles UdonSharp — reste validé dans
// Unity + SDK Worlds à la compilation Udon finale.

import { UDON_CATALOG, type UdonCatalogMember, type UdonCatalogType } from "./udonCatalog.generated";
import type { ScriptLanguage } from "./udon";

export interface AssistItem {
  label: string;
  kind: "type" | "method" | "property" | "enumMember" | "attribute" | "keyword" | "snippet" | "field" | "namespace";
  detail: string;
  doc?: string;
  insertText: string;
}

export interface CompletionResult {
  items: AssistItem[];
  replaceStart: number;
  replaceEnd: number;
}

export interface HoverInfo {
  title: string;
  signature: string;
  doc?: string;
  namespace?: string;
}

export interface SignatureInfo {
  label: string;
  params: string[];
  activeParam: number;
  doc?: string;
}

export interface CSharpIssue {
  line: number; // 1-based
  column: number; // 1-based
  length: number;
  message: string;
}

export interface DefinitionInfo {
  typeName: string;
  memberName?: string;
  namespace: string;
  stubLine: number; // ligne 1-based dans vscode/UdonSharp.cs
}

export interface ProjectClass {
  name: string;
  members?: { name: string; kind: string; returnType?: string; signature?: string }[];
}

/* ------------------------------------------------------------------ */
/* Index du catalogue                                                  */
/* ------------------------------------------------------------------ */

const TYPES_BY_NAME = new Map<string, UdonCatalogType[]>();
const TYPE_BY_ALIAS = new Map<string, UdonCatalogType>();
const NAMESPACES = new Set<string>();
for (const type of UDON_CATALOG) {
  const list = TYPES_BY_NAME.get(type.name) ?? [];
  list.push(type);
  TYPES_BY_NAME.set(type.name, list);
  if (type.namespace) NAMESPACES.add(type.namespace);
  for (const alias of type.aliases ?? []) TYPE_BY_ALIAS.set(alias, type);
}
const ATTRIBUTES = UDON_CATALOG.filter((t) => t.kind === "attribute");
const PRIMITIVES = UDON_CATALOG.filter((t) => t.kind === "primitive");

export function catalogType(name: string): UdonCatalogType | null {
  const clean = name.replace(/<.*>$/, "").replace(/\[\]$/, "");
  if (clean === "Object") return TYPES_BY_NAME.get("UnityObject")?.[0] ?? null;
  if (clean === "string") return TYPES_BY_NAME.get("String")?.[0] ?? null;
  const list = TYPES_BY_NAME.get(clean);
  if (!list?.length) return null;
  // UnityEvent (non générique) avant UnityEvent<T> pour un nom nu.
  return list.find((t) => !t.generics) ?? list[0] ?? null;
}

function baseType(type: UdonCatalogType): UdonCatalogType | null {
  return type.base ? catalogType(type.base) : null;
}

/** Membres d'un type, héritage compris (le plus proche gagne). */
export function membersOf(type: UdonCatalogType): UdonCatalogMember[] {
  const seen = new Set<string>();
  const out: UdonCatalogMember[] = [];
  let current: UdonCatalogType | null = type;
  while (current) {
    for (const member of current.members) {
      const key = `${member.name}|${member.signature}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(member);
    }
    current = baseType(current);
  }
  return out;
}

function findMembers(type: UdonCatalogType, name: string): UdonCatalogMember[] {
  return membersOf(type).filter((m) => m.name === name);
}

// Membres pseudo des primitifs et tableaux (System.Int32.ToString etc.),
// absents du catalogue car la lib TypeScript les couvre côté .ts.
const PRIMITIVE_MEMBERS: UdonCatalogMember[] = [
  { name: "ToString", kind: "method", returnType: "string", params: [], signature: "public override string ToString()" },
  { name: "ToString", kind: "method", returnType: "string", params: ["string format"], signature: "public string ToString(string format)" },
  { name: "Equals", kind: "method", returnType: "bool", params: ["object obj"], signature: "public override bool Equals(object obj)" },
  { name: "GetHashCode", kind: "method", returnType: "int", params: [], signature: "public override int GetHashCode()" },
];
const ARRAY_MEMBERS: UdonCatalogMember[] = [
  { name: "Length", kind: "property", returnType: "int", signature: "public int Length { get; }" },
  { name: "GetLength", kind: "method", returnType: "int", params: ["int dimension"], signature: "public int GetLength(int dimension)" },
];
const PRIMITIVE_NAMES = new Set([
  "int", "float", "double", "bool", "char", "byte", "sbyte", "short",
  "ushort", "uint", "long", "ulong", "decimal", "object", "void",
]);

/* ------------------------------------------------------------------ */
/* Masquage chaînes / commentaires (offsets préservés)                 */
/* ------------------------------------------------------------------ */

/**
 * Remplace le contenu des chaînes et commentaires par des espaces, en
 * préservant longueur et retours à la ligne. Les trous d'interpolation
 * $"…{code}…" restent visibles : c'est du vrai code.
 */
export function maskSource(source: string): string {
  const out = source.split("");
  const blank = (from: number, to: number) => {
    for (let i = from; i < to && i < out.length; i++) {
      if (out[i] !== "\n") out[i] = " ";
    }
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i] ?? "";
    const next = source[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      blank(i, end < 0 ? source.length : end);
      i = end < 0 ? source.length : end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? source.length : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    // Chaînes : "…", $"…", @"…", $@"…", '…' (char), `…` (template TS)
    const stringStart = /^(?:\$@|@\$|\$|@)?["'`]/.exec(source.slice(i, i + 3));
    if (stringStart && (ch === '"' || ch === "'" || ch === "`" || ch === "$" || ch === "@")) {
      const prefix = stringStart[0];
      const quote = prefix[prefix.length - 1] ?? '"';
      const verbatim = prefix.includes("@");
      const interpolated = prefix.includes("$") || quote === "`";
      let j = i + prefix.length;
      let holeDepth = 0;
      while (j < source.length) {
        const c = source[j] ?? "";
        if (holeDepth > 0) {
          if (c === "{") holeDepth++;
          else if (c === "}") {
            holeDepth--;
            if (holeDepth === 0) { out[j] = " "; j++; continue; }
          }
          j++;
          continue;
        }
        if (!verbatim && c === "\\") { blank(j, j + 2); j += 2; continue; }
        if (interpolated && ((quote === "`" && c === "$" && source[j + 1] === "{") || (quote !== "`" && c === "{"))) {
          if (source[j + 1] === "{") { blank(j, j + 2); j += 2; continue; }
          blank(j, quote === "`" ? j + 2 : j + 1);
          j += quote === "`" ? 2 : 1;
          holeDepth = 1;
          continue;
        }
        if (c === quote) {
          if (verbatim && source[j + 1] === quote) { blank(j, j + 2); j += 2; continue; }
          j++;
          break;
        }
        if (c === "\n" && quote !== "`" && !verbatim) break;
        blank(j, j + 1);
        j++;
      }
      blank(i, i + prefix.length);
      if (j > i && source[j - 1] === quote) blank(j - 1, j);
      i = j;
      continue;
    }
    i++;
  }
  return out.join("");
}

/* ------------------------------------------------------------------ */
/* Déclarations du script courant                                      */
/* ------------------------------------------------------------------ */

interface Declared {
  className: string;
  baseName: string;
  /** nom de variable/champ/paramètre -> nom de type déclaré */
  variables: Map<string, string>;
  /** var x = <expression> : expression à résoudre pour inférer le type */
  varExpressions: Map<string, string>;
  ownMembers: UdonCatalogMember[];
  /** classes/enums/structs déclarés dans le même fichier */
  localTypeNames: Set<string>;
}

const CS_TYPE_PATTERN = "[A-Za-z_]\\w*(?:\\.[A-Za-z_]\\w*)*(?:<[^;{}()]+>)?(?:\\[\\])?";

function parseDeclared(source: string, language: ScriptLanguage): Declared {
  const masked = maskSource(source);
  const variables = new Map<string, string>();
  const varExpressions = new Map<string, string>();
  const ownMembers: UdonCatalogMember[] = [];
  let className = "";
  let baseName = "UdonSharpBehaviour";

  if (language === "typescript") {
    const cls = /class\s+(\w+)(?:\s+extends\s+(\w+))?/.exec(masked);
    if (cls?.[1]) className = cls[1];
    if (cls?.[2]) baseName = cls[2];
    const fieldRe = /(?:^|[;{}\n])\s*(?:public|private|protected|readonly|\s)*?(\w+)\s*:\s*([\w[\]]+)\s*(?=[=;\n])/gm;
    for (const match of masked.matchAll(fieldRe)) {
      if (match[1] && match[2]) {
        variables.set(match[1], match[2]);
        ownMembers.push({ name: match[1], kind: "property", returnType: match[2], signature: `${match[1]}: ${match[2]}` });
      }
    }
    const paramRe = /(\w+)\s*:\s*([\w[\]]+)\s*(?=[,)])/g;
    for (const match of masked.matchAll(paramRe)) {
      if (match[1] && match[2] && !variables.has(match[1])) variables.set(match[1], match[2]);
    }
    const methodRe = /(?:^|[;{}\n])\s*(?:public|private|protected|\s)*?(\w+)\s*\(([^)]*)\)\s*(?::\s*([\w[\]]+))?\s*\{/gm;
    for (const match of masked.matchAll(methodRe)) {
      if (match[1] && !["if", "for", "while", "switch", "catch"].includes(match[1])) {
        ownMembers.push({
          name: match[1], kind: "method", returnType: match[3] ?? "void",
          params: match[2] ? match[2].split(",").map((p) => p.trim()) : [],
          signature: `${match[1]}(${match[2] ?? ""})${match[3] ? `: ${match[3]}` : ""}`,
        });
      }
    }
  } else {
    const cls = /class\s+(\w+)(?:\s*:\s*([\w.]+))?/.exec(masked);
    if (cls?.[1]) className = cls[1];
    if (cls?.[2]) baseName = cls[2].split(".").pop() ?? baseName;
    const declRe = new RegExp(
      `(?:^|[;{}()\\n])\\s*(?:public|private|protected|internal|static|readonly|const|sealed|override|virtual|new|\\s)*?(${CS_TYPE_PATTERN})\\s+(\\w+)\\s*(?=[=;,\\])]|\\bin\\b)`,
      "gm",
    );
    for (const match of masked.matchAll(declRe)) {
      const type = match[1];
      const name = match[2];
      if (!type || !name) continue;
      if (["return", "new", "case", "using", "namespace", "class"].includes(type)) continue;
      variables.set(name, type);
    }
    // Paramètres de méthodes : (Type nom, out Type nom, params Type[] nom)
    const paramsRe = /\(([^()]*)\)/g;
    for (const match of masked.matchAll(paramsRe)) {
      for (const part of (match[1] ?? "").split(",")) {
        const param = /^\s*(?:out|ref|in|params)?\s*([A-Za-z_][\w.<>\[\]]*)\s+(\w+)\s*(?:=.*)?$/.exec(part);
        if (param?.[1] && param[2] && !variables.has(param[2])) {
          variables.set(param[2], param[1]);
        }
      }
    }
    const varRe = /\bvar\s+(\w+)\s*=\s*([^;\n]+)/g;
    for (const match of masked.matchAll(varRe)) {
      if (match[1] && match[2]) varExpressions.set(match[1], match[2].trim());
    }
    const foreachRe = /foreach\s*\(\s*(?:var|[\w.<>\[\]]+)\s+(\w+)\s+in\s+([^)]+)\)/g;
    for (const match of masked.matchAll(foreachRe)) {
      if (match[1] && match[2]) varExpressions.set(match[1], `(${match[2].trim()})[0]`);
    }
    // Membres propres (champs et méthodes) pour this. et le contrôle.
    const fieldRe = new RegExp(
      `(?:^|[;{}\\n])\\s*(?:public|private|protected|internal|static|readonly|const|\\s)*?(${CS_TYPE_PATTERN})\\s+(\\w+)\\s*(?=[=;])`,
      "gm",
    );
    for (const match of masked.matchAll(fieldRe)) {
      if (match[1] && match[2] && match[1] !== "return") {
        ownMembers.push({
          name: match[2], kind: "property", returnType: match[1],
          signature: `${match[1]} ${match[2]}`,
        });
      }
    }
    const methodRe = new RegExp(
      `(?:^|[;{}\\n])\\s*(?:public|private|protected|internal|static|override|virtual|sealed|new|\\s)*?(${CS_TYPE_PATTERN}|void)\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*(?:\\{|=>)`,
      "gm",
    );
    for (const match of masked.matchAll(methodRe)) {
      if (match[1] && match[2] && !["if", "for", "foreach", "while", "switch", "catch", "using", "lock"].includes(match[2])) {
        ownMembers.push({
          name: match[2], kind: "method", returnType: match[1],
          params: match[3] ? match[3].split(",").map((p) => p.trim()) : [],
          signature: `${match[1]} ${match[2]}(${match[3] ?? ""})`,
        });
      }
    }
  }

  const localTypeNames = new Set<string>();
  for (const match of masked.matchAll(/\b(?:class|struct|enum|interface)\s+(\w+)/g)) {
    if (match[1]) localTypeNames.add(match[1]);
  }

  // Propriétés héritées utilisables comme receveurs (transform, gameObject…)
  const base = catalogType(baseName);
  if (base) {
    for (const member of membersOf(base)) {
      if (member.kind === "property" && member.returnType && !variables.has(member.name)) {
        variables.set(member.name, member.returnType);
      }
    }
  }
  return { className, baseName, variables, varExpressions, ownMembers, localTypeNames };
}

/* ------------------------------------------------------------------ */
/* Résolution d'un receveur (chaîne A.B.C)                             */
/* ------------------------------------------------------------------ */

interface ResolvedReceiver {
  type: UdonCatalogType | null;
  typeName: string;
  /** true si le receveur est un nom de type (membres statiques / enum) */
  isStaticContext: boolean;
  isArray: boolean;
  projectClass?: ProjectClass;
  ownClass?: boolean;
}

function stripType(typeName: string): { name: string; isArray: boolean } {
  const isArray = /\[\]$/.test(typeName.trim());
  const name = typeName.trim().replace(/\[\]$/, "").replace(/<.*>$/, "");
  return { name: name.split(".").pop() ?? name, isArray };
}

function resolveTypeName(
  typeName: string,
  declared: Declared,
  projectClasses: ProjectClass[],
): ResolvedReceiver {
  const { name, isArray } = stripType(typeName);
  if (name === declared.className && name) {
    return { type: catalogType(declared.baseName), typeName: name, isStaticContext: false, isArray, ownClass: true };
  }
  const project = projectClasses.find((c) => c.name === name);
  if (project) return { type: null, typeName: name, isStaticContext: false, isArray, projectClass: project };
  return { type: catalogType(name), typeName: name, isStaticContext: false, isArray };
}

function membersForReceiver(receiver: ResolvedReceiver, declared: Declared): UdonCatalogMember[] {
  if (receiver.isArray) return ARRAY_MEMBERS;
  if (PRIMITIVE_NAMES.has(receiver.typeName)) return PRIMITIVE_MEMBERS;
  if (receiver.projectClass) {
    return (receiver.projectClass.members ?? []).map((m) => ({
      name: m.name,
      kind: (m.kind === "method" ? "method" : "property") as UdonCatalogMember["kind"],
      returnType: m.returnType,
      signature: m.signature ?? `${m.returnType ?? "void"} ${m.name}`,
    }));
  }
  if (!receiver.type) return [];
  const members = membersOf(receiver.type);
  return receiver.ownClass ? [...declared.ownMembers, ...members] : members;
}

interface ChainSegment {
  name: string;
  genericArg?: string;
  isCall: boolean;
  isIndex: boolean;
}

function parseChain(chain: string): ChainSegment[] {
  const segments: ChainSegment[] = [];
  const re = /([A-Za-z_]\w*)(?:<([^<>]*)>)?(\s*\([^()]*\))?(\s*\[[^\]]*\])?/g;
  for (const match of chain.matchAll(re)) {
    if (!match[1]) continue;
    segments.push({
      name: match[1],
      genericArg: match[2]?.trim(),
      isCall: Boolean(match[3]),
      isIndex: Boolean(match[4]),
    });
  }
  return segments;
}

/**
 * Résout le type d'une expression receveur ("Networking.LocalPlayer",
 * "transform", "player", "this", "GetComponent<MeshRenderer>()"…).
 * Retourne null si le receveur est inconnu (aucun contrôle alors).
 */
function resolveReceiver(
  chain: string,
  declared: Declared,
  projectClasses: ProjectClass[],
  depth = 0,
): ResolvedReceiver | null {
  if (depth > 6) return null;
  const segments = parseChain(chain.trim().replace(/^\(+|\)+$/g, ""));
  if (!segments.length) return null;
  const first = segments[0];
  if (!first) return null;

  let receiver: ResolvedReceiver | null = null;
  let index = 1;
  if (first.name === "this" || first.name === "base") {
    receiver = {
      type: catalogType(declared.baseName), typeName: declared.className || declared.baseName,
      isStaticContext: false, isArray: false, ownClass: first.name === "this",
    };
  } else if (first.isCall && (first.name === "GetComponent" || first.name === "GetComponentInChildren"
    || first.name === "GetComponentInParent" || first.name === "AddComponent")) {
    if (!first.genericArg) return null;
    receiver = resolveTypeName(first.genericArg, declared, projectClasses);
  } else if (catalogType(first.name) || TYPE_BY_ALIAS.has(first.name)
    || projectClasses.some((c) => c.name === first.name) || first.name === declared.className) {
    // Nom de type : contexte statique, sauf appel de constructeur via new
    // (géré par l'appelant) ou indexation.
    receiver = { ...resolveTypeName(first.name, declared, projectClasses), isStaticContext: true };
    if (first.isIndex) receiver = { ...receiver, isStaticContext: false };
  } else if (declared.variables.has(first.name)) {
    receiver = resolveTypeName(declared.variables.get(first.name) ?? "", declared, projectClasses);
    if (first.isIndex && receiver.isArray) {
      receiver = resolveTypeName(receiver.typeName, declared, projectClasses);
    }
  } else if (declared.varExpressions.has(first.name)) {
    receiver = resolveExpressionType(declared.varExpressions.get(first.name) ?? "", declared, projectClasses, depth + 1);
    if (!receiver) return null;
    if (first.isIndex && receiver.isArray) {
      receiver = resolveTypeName(receiver.typeName, declared, projectClasses);
    }
  } else if (NAMESPACES.has(first.name) || [...NAMESPACES].some((ns) => ns.startsWith(`${first.name}.`))) {
    // UnityEngine.Vector3.zero : sauter les segments de namespace.
    let qualified = first.name;
    while (index < segments.length) {
      const segment = segments[index];
      if (!segment) break;
      const candidate = `${qualified}.${segment.name}`;
      if (catalogType(segment.name) && NAMESPACES.has(qualified)) {
        receiver = { ...resolveTypeName(segment.name, declared, projectClasses), isStaticContext: true };
        index++;
        break;
      }
      if (![...NAMESPACES].some((ns) => ns === candidate || ns.startsWith(`${candidate}.`))) return null;
      qualified = candidate;
      index++;
    }
    if (!receiver) return null;
  } else {
    return null;
  }

  for (; index < segments.length; index++) {
    const segment = segments[index];
    if (!segment || !receiver) return null;
    // Alias imbriqué réel : VRCPlayerApi.TrackingDataType, PlayerData.Info…
    const alias = TYPE_BY_ALIAS.get(`${receiver.typeName}.${segment.name}`);
    if (alias && receiver.isStaticContext) {
      receiver = { type: alias, typeName: alias.name, isStaticContext: true, isArray: false };
      continue;
    }
    if (segment.name === "Length" && receiver.isArray) {
      receiver = { type: null, typeName: "int", isStaticContext: false, isArray: false };
      continue;
    }
    const candidates = membersForReceiver(receiver, declared)
      .filter((m) => m.name === segment.name);
    const member = candidates[0];
    if (!member) return null;
    let returnType = member.returnType ?? "void";
    if (segment.genericArg && (segment.name.startsWith("GetComponent") || segment.name === "AddComponent"
      || segment.name === "Instantiate" || segment.name === "FindObjectOfType")) {
      returnType = segment.genericArg;
    }
    receiver = resolveTypeName(returnType, declared, projectClasses);
    if (segment.isIndex && receiver.isArray) {
      receiver = resolveTypeName(receiver.typeName, declared, projectClasses);
    }
  }
  return receiver;
}

function resolveExpressionType(
  expression: string,
  declared: Declared,
  projectClasses: ProjectClass[],
  depth = 0,
): ResolvedReceiver | null {
  const expr = expression.trim();
  const newMatch = /^new\s+([\w.<>\[\]]+)\s*\(/.exec(expr);
  if (newMatch?.[1]) return resolveTypeName(newMatch[1], declared, projectClasses);
  const castMatch = /^\(([\w.<>\[\]]+)\)\s*(.+)$/.exec(expr);
  if (castMatch?.[1]) return resolveTypeName(castMatch[1], declared, projectClasses);
  if (/^"/.test(expr) || expr.startsWith("$\"")) {
    return { type: catalogType("String"), typeName: "string", isStaticContext: false, isArray: false };
  }
  const chainMatch = /^\(?([A-Za-z_][\w.<>\[\]()\s]*?)\)?(?:\[[^\]]*\])?$/.exec(expr);
  if (chainMatch?.[1]) {
    const receiver = resolveReceiver(chainMatch[1], declared, projectClasses, depth);
    if (receiver && /\[[^\]]*\]$/.test(expr) && receiver.isArray) {
      return resolveTypeName(receiver.typeName, declared, projectClasses);
    }
    return receiver;
  }
  return null;
}

/** Chaîne receveur juste avant un point, ou null. */
function receiverChainBefore(masked: string, wordStart: number): string | null {
  const before = masked.slice(0, wordStart);
  const match = /([A-Za-z_]\w*(?:<[^<>]*>)?(?:\([^()]*\))?(?:\[[^\]]*\])?(?:\s*\.\s*[A-Za-z_]\w*(?:<[^<>]*>)?(?:\([^()]*\))?(?:\[[^\]]*\])?)*)\s*\.\s*$/.exec(before);
  return match?.[1]?.replace(/\s+/g, "") ?? null;
}

function wordRangeAt(source: string, offset: number): { start: number; end: number; word: string } {
  let start = offset;
  let end = offset;
  while (start > 0 && /[\w]/.test(source[start - 1] ?? "")) start--;
  while (end < source.length && /[\w]/.test(source[end] ?? "")) end++;
  return { start, end, word: source.slice(start, end) };
}

/* ------------------------------------------------------------------ */
/* Complétion                                                          */
/* ------------------------------------------------------------------ */

const CS_KEYWORDS = [
  "public", "private", "protected", "internal", "static", "readonly",
  "const", "virtual", "override", "sealed", "abstract", "void", "return",
  "if", "else", "for", "foreach", "while", "do", "switch", "case",
  "default", "break", "continue", "new", "this", "base", "null", "true",
  "false", "var", "using", "namespace", "class", "struct", "enum",
  "out", "ref", "params", "in", "is", "as", "typeof", "nameof",
];
const TS_KEYWORDS = [
  "export", "class", "extends", "public", "private", "protected",
  "readonly", "static", "return", "if", "else", "for", "of", "while",
  "switch", "case", "default", "break", "continue", "new", "this",
  "null", "true", "false", "const", "let", "var", "void",
];

function memberItem(member: UdonCatalogMember, language: ScriptLanguage): AssistItem {
  return {
    label: member.name,
    kind: member.kind === "enumMember" ? "enumMember"
      : member.kind === "property" || member.kind === "indexer" ? "property" : "method",
    detail: language === "typescript" && member.tsSignature ? member.tsSignature : member.signature,
    doc: member.doc,
    insertText: member.name,
  };
}

function typeItem(type: UdonCatalogType): AssistItem {
  return {
    label: type.name,
    kind: type.kind === "attribute" ? "attribute" : "type",
    detail: type.namespace ? `${type.namespace}.${type.stubName ?? type.name}` : type.name,
    doc: type.doc,
    insertText: type.name,
  };
}

function filterItems(items: AssistItem[], prefix: string): AssistItem[] {
  const lower = prefix.toLowerCase();
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.label}|${item.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const matched = lower
    ? unique.filter((item) => item.label.toLowerCase().includes(lower))
    : unique;
  matched.sort((a, b) => {
    const aStart = a.label.toLowerCase().startsWith(lower) ? 0 : 1;
    const bStart = b.label.toLowerCase().startsWith(lower) ? 0 : 1;
    return aStart - bStart || a.label.localeCompare(b.label);
  });
  return matched.slice(0, 80);
}

export function getCompletions(
  source: string,
  offset: number,
  language: ScriptLanguage,
  projectClasses: ProjectClass[] = [],
): CompletionResult {
  const masked = maskSource(source);
  const { start, end, word } = wordRangeAt(masked, offset);
  const prefix = masked.slice(start, offset);
  const before = masked.slice(0, start);
  const declared = parseDeclared(source, language);
  const result = (items: AssistItem[]): CompletionResult => ({
    items: filterItems(items, prefix),
    replaceStart: start,
    replaceEnd: end,
  });

  // using VRC.… : namespaces du catalogue
  if (language === "udonsharp" && /\busing\s+[\w.]*$/.test(masked.slice(0, offset))) {
    const partial = /using\s+([\w.]*)$/.exec(masked.slice(0, offset))?.[1] ?? "";
    return {
      items: filterItems(
        [...NAMESPACES].sort().map((ns) => ({
          label: ns, kind: "namespace" as const, detail: `using ${ns};`, insertText: ns,
        })),
        partial,
      ),
      replaceStart: offset - partial.length,
      replaceEnd: end,
    };
  }

  // Attributs : [UdonSynced…] en C#, @UdonSynced en TypeScript
  const attributeContext = language === "udonsharp"
    ? /(?:^|\n)[ \t]*\[[^\]\n]*$/.test(before) && !before.trimEnd().endsWith("]")
    : /@\w*$/.test(masked.slice(0, offset));
  if (attributeContext) {
    return result(ATTRIBUTES.map((attr) => ({
      ...typeItem(attr),
      detail: attr.members[0]?.signature ?? attr.name,
    })));
  }

  // Receveur.Membre
  const chain = receiverChainBefore(masked, start);
  if (chain) {
    const receiver = resolveReceiver(chain, declared, projectClasses);
    if (!receiver) return { items: [], replaceStart: start, replaceEnd: end };
    const items: AssistItem[] = [];
    if (receiver.type?.kind === "enum") {
      items.push(...receiver.type.members.map((m) => memberItem(m, language)));
    } else {
      for (const member of membersForReceiver(receiver, declared)) {
        if (member.kind === "constructor" || member.kind === "operator") continue;
        if (receiver.isStaticContext && !member.isStatic) continue;
        if (!receiver.isStaticContext && member.isStatic && !receiver.ownClass) continue;
        items.push(memberItem(member, language));
      }
      // Alias imbriqués : VRCPlayerApi.TrackingDataType, PlayerData.Info…
      if (receiver.isStaticContext) {
        for (const [qualified, target] of TYPE_BY_ALIAS) {
          if (qualified.startsWith(`${receiver.typeName}.`)) {
            const nested = qualified.slice(receiver.typeName.length + 1);
            items.push({
              label: nested, kind: "type",
              detail: `${target.namespace}.${target.name} (alias ${qualified})`,
              doc: target.doc, insertText: nested,
            });
          }
        }
      }
    }
    return result(items);
  }

  // new Type…
  if (/\bnew\s+$/.test(before) || /\bnew\s+\w*$/.test(masked.slice(0, offset))) {
    return result(
      UDON_CATALOG
        .filter((t) => (t.kind === "class" || t.kind === "struct") && !t.generics)
        .map(typeItem),
    );
  }

  // Contexte nu : types, primitifs, mots-clés, membres hérités, variables,
  // et squelettes d'événements au niveau classe.
  const items: AssistItem[] = [];
  for (const type of UDON_CATALOG) {
    if (type.kind === "attribute") continue;
    if (type.generics) continue;
    items.push(typeItem(type));
  }
  for (const project of projectClasses) {
    items.push({
      label: project.name, kind: "type", detail: `script du projet ${project.name}`,
      insertText: project.name,
    });
  }
  if (declared.className) {
    items.push({
      label: declared.className, kind: "type", detail: `classe du script ${declared.className}`,
      insertText: declared.className,
    });
  }
  for (const keyword of language === "udonsharp" ? CS_KEYWORDS : TS_KEYWORDS) {
    items.push({ label: keyword, kind: "keyword", detail: "mot-clé", insertText: keyword });
  }
  const base = catalogType(declared.baseName);
  if (base) {
    for (const member of membersOf(base)) {
      if (member.kind === "constructor" || member.kind === "operator") continue;
      items.push(memberItem(member, language));
    }
  }
  for (const member of declared.ownMembers) items.push(memberItem(member, language));
  const memberNames = new Set(items.map((item) => item.label));
  for (const [name, type] of declared.variables) {
    if (memberNames.has(name)) continue; // déjà proposé comme membre hérité/propre
    items.push({ label: name, kind: "field", detail: `${type} ${name}`, insertText: name });
  }

  // Squelettes d'événements / messages Unity au niveau de la classe.
  const depth = (masked.slice(0, offset).match(/\{/g) ?? []).length
    - (masked.slice(0, offset).match(/\}/g) ?? []).length;
  if (depth === 1 && base) {
    const eventBase = catalogType("UdonSharpBehaviour");
    const messageBase = catalogType("MonoBehaviour");
    const events = [
      ...(eventBase ? eventBase.members.filter((m) => m.signature.includes("virtual")) : []),
      ...(messageBase ? messageBase.members : []),
    ];
    for (const member of events) {
      const params = (member.params ?? []).join(", ");
      const isMessage = messageBase?.members.some((m) => m.name === member.name);
      const insertText = language === "udonsharp"
        ? isMessage
          ? `void ${member.name}(${params})\n{\n    \n}`
          : `public override ${member.returnType ?? "void"} ${member.name}(${params})\n{\n    \n}`
        : `${member.name}(${params}): ${member.returnType ?? "void"} {\n  \n}`;
      items.push({
        label: member.name,
        kind: "snippet",
        detail: language === "udonsharp"
          ? isMessage ? `void ${member.name}(${params}) — message Unity`
            : `public override ${member.returnType ?? "void"} ${member.name}(${params})`
          : `${member.name}(${params}): ${member.returnType ?? "void"}`,
        doc: member.doc,
        insertText,
      });
    }
  }
  void word;
  return result(items);
}

/* ------------------------------------------------------------------ */
/* Survol et définition                                                */
/* ------------------------------------------------------------------ */

function resolveWord(
  source: string,
  offset: number,
  language: ScriptLanguage,
  projectClasses: ProjectClass[],
): { type: UdonCatalogType; member?: UdonCatalogMember } | null {
  const masked = maskSource(source);
  const { start, word } = wordRangeAt(masked, offset);
  if (!word) return null;
  const declared = parseDeclared(source, language);

  const chain = receiverChainBefore(masked, start);
  if (chain) {
    const receiver = resolveReceiver(chain, declared, projectClasses);
    if (receiver?.type) {
      const alias = TYPE_BY_ALIAS.get(`${receiver.typeName}.${word}`);
      if (alias) return { type: alias };
      const member = findMembers(receiver.type, word)[0]
        ?? membersForReceiver(receiver, declared).find((m) => m.name === word);
      if (member) return { type: receiver.type, member };
    }
    return null;
  }

  // Attribut [Nom] / @Nom
  const beforeChar = masked.slice(0, start).trimEnd().slice(-1);
  if (beforeChar === "[" || beforeChar === "@" || beforeChar === ",") {
    const attribute = ATTRIBUTES.find((a) => a.name === word);
    if (attribute) return { type: attribute };
  }
  const type = catalogType(word);
  if (type) return { type };
  const primitive = PRIMITIVES.find((p) => p.name === word);
  if (primitive) return { type: primitive };
  // Membre hérité ou propre appelé nu (Interact, SendCustomEvent…)
  const base = catalogType(declared.baseName);
  if (base) {
    const member = findMembers(base, word)[0];
    if (member) {
      let owner: UdonCatalogType | null = base;
      while (owner && !owner.members.some((m) => m.name === word)) owner = baseType(owner);
      return { type: owner ?? base, member };
    }
  }
  return null;
}

export function getHover(
  source: string,
  offset: number,
  language: ScriptLanguage,
  projectClasses: ProjectClass[] = [],
): HoverInfo | null {
  const resolved = resolveWord(source, offset, language, projectClasses);
  if (!resolved) return null;
  const { type, member } = resolved;
  if (member) {
    return {
      title: `${type.name}.${member.name}`,
      signature: language === "typescript" && member.tsSignature ? member.tsSignature : member.signature,
      doc: member.doc,
      namespace: type.namespace || undefined,
    };
  }
  return {
    title: type.name,
    signature: type.kind === "primitive"
      ? (type.tsSignature ?? type.name)
      : `${type.namespace ? `${type.namespace}.` : ""}${type.stubName ?? type.name}${type.base ? ` : ${type.base}` : ""}`,
    doc: type.doc,
    namespace: type.namespace || undefined,
  };
}

export function resolveDefinition(
  source: string,
  offset: number,
  language: ScriptLanguage,
  projectClasses: ProjectClass[] = [],
): DefinitionInfo | null {
  const resolved = resolveWord(source, offset, language, projectClasses);
  if (!resolved) return null;
  const { type, member } = resolved;
  const stubLine = member?.stubLine ?? type.stubLine;
  if (!stubLine) return null;
  return {
    typeName: type.name,
    memberName: member?.name,
    namespace: type.namespace,
    stubLine,
  };
}

/* ------------------------------------------------------------------ */
/* Aide de signature                                                   */
/* ------------------------------------------------------------------ */

export function getSignatureHelp(
  source: string,
  offset: number,
  language: ScriptLanguage,
  projectClasses: ProjectClass[] = [],
): SignatureInfo | null {
  const masked = maskSource(source);
  const before = masked.slice(0, offset);
  // Parenthèse ouvrante non fermée la plus proche, virgules au même niveau.
  let depth = 0;
  let activeParam = 0;
  let openIndex = -1;
  for (let i = before.length - 1; i >= 0; i--) {
    const ch = before[i] ?? "";
    if (ch === ")" || ch === "]") depth++;
    else if (ch === "(" || ch === "[") {
      if (depth === 0) { openIndex = i; break; }
      depth--;
    } else if (ch === "," && depth === 0) {
      activeParam++;
    }
  }
  if (openIndex < 0) return null;
  const head = before.slice(0, openIndex);
  const nameMatch = /([A-Za-z_]\w*)\s*$/.exec(head);
  if (!nameMatch?.[1]) return null;
  const name = nameMatch[1];
  const declared = parseDeclared(source, language);

  let candidates: UdonCatalogMember[] = [];
  const chain = receiverChainBefore(masked, openIndex - name.length);
  if (chain) {
    const receiver = resolveReceiver(chain, declared, projectClasses);
    if (receiver) {
      candidates = membersForReceiver(receiver, declared).filter((m) => m.name === name);
    }
  } else if (/\bnew\s+$/.test(head.slice(0, head.length - name.length))) {
    const type = catalogType(name);
    if (type) candidates = type.members.filter((m) => m.kind === "constructor");
  } else if (head.trimEnd().endsWith("[") || /\[[\w\s,]*$/.test(head.slice(0, head.length - name.length))) {
    const attribute = ATTRIBUTES.find((a) => a.name === name);
    if (attribute) candidates = attribute.members;
  } else {
    const base = catalogType(declared.baseName);
    if (base) candidates = findMembers(base, name);
    if (!candidates.length) {
      candidates = declared.ownMembers.filter((m) => m.name === name);
    }
  }
  if (!candidates.length) return null;
  const chosen = candidates.find((m) => (m.params?.length ?? 0) > activeParam)
    ?? candidates[candidates.length - 1];
  if (!chosen) return null;
  return {
    label: language === "typescript" && chosen.tsSignature ? chosen.tsSignature : chosen.signature,
    params: chosen.params ?? [],
    activeParam: Math.min(activeParam, Math.max(0, (chosen.params?.length ?? 1) - 1)),
    doc: chosen.doc,
  };
}

/* ------------------------------------------------------------------ */
/* Contrôle conservateur des noms C# (diagnostics)                     */
/* ------------------------------------------------------------------ */

const KNOWN_EXTRA_TYPES = new Set([
  // Types C# / Unity courants hors catalogue : ne jamais les signaler.
  "String", "Object", "Type", "Exception", "Action", "Func", "List",
  "Dictionary", "HashSet", "IEnumerable", "IEnumerator", "Coroutine",
  "WaitForSeconds", "NavMeshAgent", "EventSystem", "CanvasGroup",
  "LayoutGroup", "HorizontalLayoutGroup", "VerticalLayoutGroup",
  "GridLayoutGroup", "ContentSizeFitter", "AspectRatioFitter",
  "Outline", "Shadow", "Mask", "RectMask2D", "Skybox", "FlareLayer",
  "Terrain", "WindZone", "Cloth", "TextMeshProUGUI", "TMP_FontAsset",
]);

function isKnownTypeName(
  rawType: string,
  declared: Declared,
  projectClasses: ProjectClass[],
): boolean {
  const { name } = stripType(rawType);
  if (PRIMITIVE_NAMES.has(name) || name === "string" || name === "var") return true;
  if (name === declared.className || declared.localTypeNames.has(name)) return true;
  if (projectClasses.some((c) => c.name === name)) return true;
  if (KNOWN_EXTRA_TYPES.has(name)) return true;
  if (catalogType(name)) return true;
  if (TYPE_BY_ALIAS.has(rawType.trim())) return true;
  // Générique : vérifier aussi les arguments (UnityEvent<MonType>).
  const generic = /<(.+)>$/.exec(rawType.trim().replace(/\[\]$/, ""));
  if (generic?.[1]) {
    return generic[1].split(",").every((inner) => isKnownTypeName(inner.trim(), declared, projectClasses));
  }
  return false;
}

function lineColumn(source: string, index: number): { line: number; column: number } {
  const before = source.slice(0, index);
  const line = before.split("\n").length;
  const column = index - before.lastIndexOf("\n");
  return { line, column };
}

/**
 * Diagnostics C# conservateurs : seuls les noms certainement inconnus
 * sont signalés (attribut, type en déclaration, base de classe,
 * `new Type`, membre sur un receveur de type connu). Un script Udon#
 * valide typique ne produit aucun diagnostic ; la compilation finale
 * reste dans Unity.
 */
export function checkCSharp(source: string, projectClasses: ProjectClass[] = []): CSharpIssue[] {
  const masked = maskSource(source);
  const declared = parseDeclared(source, "udonsharp");
  const issues: CSharpIssue[] = [];
  const seen = new Set<string>();
  const report = (index: number, length: number, message: string) => {
    const { line, column } = lineColumn(source, index);
    const key = `${line}:${column}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({ line, column, length, message });
  };

  // Attributs inconnus : [Nom] / [Nom(...), Autre] en début de ligne.
  const attributeRe = /(?:^|\n)([ \t]*)\[([^\]\n]+)\]/g;
  for (const match of masked.matchAll(attributeRe)) {
    const content = match[2] ?? "";
    const contentStart = (match.index ?? 0) + (match[0].indexOf("[") + 1);
    let cursor = 0;
    for (const part of content.split(",")) {
      const nameMatch = /^\s*([A-Za-z_]\w*)/.exec(part);
      if (nameMatch?.[1]) {
        const name = nameMatch[1];
        if (!ATTRIBUTES.some((a) => a.name === name)) {
          report(
            contentStart + cursor + part.indexOf(name),
            name.length,
            `Attribut « ${name} » inconnu : les attributs Udon#/Unity connus sont ${ATTRIBUTES.map((a) => a.name).join(", ")}.`,
          );
        }
      }
      cursor += part.length + 1;
    }
  }

  // Base de classe inconnue.
  const classRe = /class\s+(\w+)\s*:\s*([\w.]+)/g;
  for (const match of masked.matchAll(classRe)) {
    const base = match[2] ?? "";
    if (base && !isKnownTypeName(base, declared, projectClasses)) {
      report(
        (match.index ?? 0) + match[0].indexOf(base),
        base.length,
        `Classe de base « ${base} » inconnue : un script Udon# hérite de UdonSharpBehaviour.`,
      );
    }
  }

  // Types inconnus en déclaration (champ, locale, paramètre, retour).
  const declRe = new RegExp(
    `(?:^|[;{}()\\n])\\s*(?:public|private|protected|internal|static|readonly|const|sealed|override|virtual|new|out|ref|params|\\s)*?(${CS_TYPE_PATTERN})\\s+(\\w+)\\s*(?=[=;,\\])]|\\bin\\b|\\()`,
    "gm",
  );
  for (const match of masked.matchAll(declRe)) {
    const type = match[1] ?? "";
    const name = match[2] ?? "";
    if (!type || !name) continue;
    if (["return", "new", "case", "using", "namespace", "class", "if", "for",
      "foreach", "while", "switch", "catch", "else", "lock"].includes(type)) continue;
    if (["if", "for", "foreach", "while", "switch", "catch", "return"].includes(name)) continue;
    if (!isKnownTypeName(type, declared, projectClasses)) {
      report(
        (match.index ?? 0) + match[0].indexOf(type),
        type.length,
        `Type « ${type} » inconnu : il n’est ni dans les définitions Udon#/Unity/VRChat, ni un script du projet. Vérifie l’orthographe et le using.`,
      );
    }
  }

  // new TypeInconnu(
  const newRe = /\bnew\s+([A-Za-z_][\w.]*)\s*(?:<[^>]*>)?\s*\(/g;
  for (const match of masked.matchAll(newRe)) {
    const type = match[1] ?? "";
    if (type && !isKnownTypeName(type, declared, projectClasses)) {
      report(
        (match.index ?? 0) + match[0].indexOf(type),
        type.length,
        `Type « ${type} » inconnu après new : il n’est pas dans les définitions Udon#/Unity/VRChat.`,
      );
    }
  }

  // Membre inconnu sur un receveur de type connu : Receiver.Membre
  const chainRe = /[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)+/g;
  for (const match of masked.matchAll(chainRe)) {
    const chain = match[0].replace(/\s+/g, "");
    const segments = chain.split(".");
    const first = segments[0] ?? "";
    // using X.Y; et déclarations de namespace : pas des accès membres.
    const lineStart = masked.lastIndexOf("\n", match.index ?? 0) + 1;
    const lineHead = masked.slice(lineStart, match.index ?? 0).trim();
    if (lineHead === "using" || lineHead === "namespace") continue;
    if (NAMESPACES.has(chain)) continue;

    // Résoudre segment par segment pour pointer le premier inconnu.
    let receiver: ResolvedReceiver | null = null;
    let consumed = 0;
    // Préfixe namespace éventuel : UnityEngine.Vector3.zero
    let qualified = "";
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i] ?? "";
      const candidate = qualified ? `${qualified}.${segment}` : segment;
      if (NAMESPACES.has(candidate) || [...NAMESPACES].some((ns) => ns.startsWith(`${candidate}.`))) {
        qualified = candidate;
        consumed = i + 1;
        continue;
      }
      break;
    }
    if (consumed > 0 && consumed < segments.length) {
      const typeName = segments[consumed] ?? "";
      if (!catalogType(typeName) && !isKnownTypeName(typeName, declared, projectClasses)) {
        const index = (match.index ?? 0) + chain.indexOf(typeName, qualified.length);
        report(index, typeName.length, `Type « ${typeName} » inconnu dans le namespace ${qualified}.`);
        continue;
      }
      receiver = { ...resolveTypeName(typeName, declared, projectClasses), isStaticContext: true };
      consumed++;
    } else if (first === "this" || first === "base") {
      receiver = {
        type: catalogType(declared.baseName), typeName: declared.className || declared.baseName,
        isStaticContext: false, isArray: false, ownClass: first === "this",
      };
      consumed = 1;
    } else if (catalogType(first) || projectClasses.some((c) => c.name === first)
      || first === declared.className) {
      receiver = { ...resolveTypeName(first, declared, projectClasses), isStaticContext: true };
      consumed = 1;
    } else if (declared.variables.has(first)) {
      receiver = resolveTypeName(declared.variables.get(first) ?? "", declared, projectClasses);
      consumed = 1;
    } else if (declared.varExpressions.has(first)) {
      receiver = resolveExpressionType(declared.varExpressions.get(first) ?? "", declared, projectClasses);
      consumed = 1;
    } else {
      continue; // receveur inconnu : aucun diagnostic (conservateur)
    }
    if (!receiver) continue;

    let searchFrom = segments.slice(0, consumed).join(".").length;
    for (let i = consumed; i < segments.length; i++) {
      const segment = segments[i] ?? "";
      const segmentIndex = chain.indexOf(segment, searchFrom);
      searchFrom = segmentIndex + segment.length;
      const alias = TYPE_BY_ALIAS.get(`${receiver.typeName}.${segment}`);
      if (alias && receiver.isStaticContext) {
        receiver = { type: alias, typeName: alias.name, isStaticContext: true, isArray: false };
        continue;
      }
      if (segment === "Length" && receiver.isArray) {
        receiver = { type: null, typeName: "int", isStaticContext: false, isArray: false };
        continue;
      }
      // Type hors catalogue mais connu (List, Coroutine…) : on s'arrête.
      if (!receiver.type && !receiver.projectClass && !PRIMITIVE_NAMES.has(receiver.typeName)
        && receiver.typeName !== "string") {
        break;
      }
      const member = membersForReceiver(receiver, declared).find((m) => m.name === segment);
      if (!member) {
        report(
          (match.index ?? 0) + segmentIndex,
          segment.length,
          `« ${segment} » n’existe pas sur ${receiver.typeName} dans les définitions Udon#/Unity/VRChat. Vérifie l’orthographe (complétion après le point).`,
        );
        break;
      }
      receiver = resolveTypeName(member.returnType ?? "void", declared, projectClasses);
    }
  }

  return issues.sort((a, b) => a.line - b.line || a.column - b.column);
}
