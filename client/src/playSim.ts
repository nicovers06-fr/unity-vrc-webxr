// Simulation Play des scripts Udon (TypeScript converti et Udon# direct) :
// un interpréteur honnête d'un sous-ensemble documenté, pas un compilateur
// C#/Udon dans le navigateur. Ce qui est simulé : champs, propriétés
// simples, Start/Awake/OnEnable/Update, la fonction d'interaction choisie
// par objet (voir InteractionSettings dans model.ts : méthode clic /
// proximité / touche / regard, fonction, texte, distance, touche — rien
// n'est codé en dur), if/else, for/while/foreach, opérateurs, chaînes et
// interpolations, Random.Range, Color, Vector3/Quaternion de base,
// Mathf, Debug.Log, GetComponent<Renderer>().material.color,
// gameObject.SetActive, transform.position/eulerAngles/localScale,
// GameObject.Find, Networking.LocalPlayer (nom + position),
// SendCustomEvent / SendCustomEventDelayedSeconds, DataList /
// DataDictionary de base. Tout le reste (réseau, vidéo, persistance,
// physique avancée, Input, Instantiate…) est signalé en Console en
// français, une fois par construction, jamais simulé en silence.
// L'état modifié pendant Play vit dans la scène de travail locale et est
// restauré à l'arrêt par le snapshot d'App.tsx, comme Unity.
import {
  normalizeInteraction, type GameObjectData, type InteractionSettings,
  type SceneData, type Vec3,
} from "./model";
import type { ScriptAsset } from "./udon";

// ------------------------------------------------------------------ API
export interface SimHost {
  getObject(id: string): GameObjectData | undefined;
  findObjectByName(name: string): GameObjectData | undefined;
  setColor(id: string, hex: string): void;
  setActive(id: string, active: boolean): void;
  setTransform(id: string, patch: { pos?: Vec3; rot?: Vec3; scale?: Vec3 }): void;
  setText(id: string, text: string): void;
  log(message: string, level: "log" | "warning" | "error"): void;
  playerName: string;
  playerPosition(): Vec3;
  teleportPlayer?(pos: Vec3): void;
  random?: () => number;
}

export interface InteractableInfo {
  objectId: string;
  objectName: string;
  label: string;
  method: InteractionSettings["method"];
  functionName: string;
  maxDistance: number;
  key: string;
}

export interface ScriptMethodInfo {
  name: string;
  paramCount: number;
  isPublic: boolean;
}

// ---------------------------------------------------------------- valeurs
type Value = number | string | boolean | null | SimValue | Value[];
interface SimValue { __sim: string; [key: string]: unknown }

const simVal = (kind: string, extra: Record<string, unknown> = {}): SimValue => ({ __sim: kind, ...extra });
const isSim = (v: Value | undefined, kind?: string): v is SimValue =>
  typeof v === "object" && v !== null && !Array.isArray(v) && (!kind || (v as SimValue).__sim === kind);

class SimError extends Error {}
class ReturnSignal { constructor(public value: Value) {} }
class BreakSignal {}
class ContinueSignal {}

function hexToColor(hex: string): SimValue {
  const m = /^#?([0-9a-f]{6})/i.exec(hex.trim());
  if (!m?.[1]) return simVal("Color", { r: 1, g: 1, b: 1, a: 1 });
  const n = parseInt(m[1], 16);
  return simVal("Color", { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 });
}
function colorToHex(c: SimValue): string {
  const chan = (v: unknown) => Math.max(0, Math.min(255, Math.round((typeof v === "number" ? v : 0) * 255)))
    .toString(16).padStart(2, "0");
  return `#${chan(c.r)}${chan(c.g)}${chan(c.b)}`;
}
const NAMED_COLORS: Record<string, [number, number, number, number]> = {
  red: [1, 0, 0, 1], green: [0, 1, 0, 1], blue: [0, 0, 1, 1], white: [1, 1, 1, 1],
  black: [0, 0, 0, 1], yellow: [1, 1, 0, 1], cyan: [0, 1, 1, 1], magenta: [1, 0, 1, 1],
  gray: [0.5, 0.5, 0.5, 1], grey: [0.5, 0.5, 0.5, 1], clear: [0, 0, 0, 0],
};
function namedColor(name: string): SimValue | null {
  const c = NAMED_COLORS[name];
  return c ? simVal("Color", { r: c[0], g: c[1], b: c[2], a: c[3] }) : null;
}
const vec = (x = 0, y = 0, z = 0, kind = "Vector3"): SimValue => simVal(kind, { x, y, z });
function stringify(v: Value): string {
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(stringify).join(", ");
  const sv = v as SimValue;
  if (sv.__sim === "Color") return `RGBA(${stringify(sv.r as number)}, ${stringify(sv.g as number)}, ${stringify(sv.b as number)}, ${stringify(sv.a as number)})`;
  if (sv.__sim === "Vector3" || sv.__sim === "Vector2") return `(${stringify(sv.x as number)}, ${stringify(sv.y as number)}, ${stringify(sv.z as number)})`;
  if (sv.__sim === "Enum") return String(sv.name);
  if (sv.__sim === "GameObject" || sv.__sim === "Transform" || sv.__sim === "Component") return String(sv.name ?? sv.__sim);
  if (sv.__sim === "DataToken") return stringify(sv.value as Value);
  return sv.__sim;
}
function truthy(v: Value): boolean {
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.length > 0;
  return true;
}
function valuesEqual(a: Value, b: Value): boolean {
  if (a === b) return true;
  if (isSim(a) && isSim(b) && a.__sim === b.__sim) {
    if (a.__sim === "Color") return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
    if (a.__sim === "Vector3" || a.__sim === "Vector2") return a.x === b.x && a.y === b.y && a.z === b.z;
    if (a.__sim === "Enum") return a.name === b.name;
    if ("id" in a && "id" in b) return a.id === b.id;
  }
  return false;
}

// ------------------------------------------------------------------ lexer
interface Token {
  kind: "ident" | "number" | "string" | "punct" | "eof";
  text: string;
  value?: number;
  isFloat?: boolean;
  parts?: (string | { expr: string })[];
  line: number;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;
  const push = (t: Token) => tokens.push(t);
  while (i < n) {
    const c = source[i] as string;
    if (c === "\n") { line += 1; i += 1; continue; }
    if (c === " " || c === "\t" || c === "\r") { i += 1; continue; }
    if (c === "/" && source[i + 1] === "/") { while (i < n && source[i] !== "\n") i += 1; continue; }
    if (c === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) { if (source[i] === "\n") line += 1; i += 1; }
      i += 2; continue;
    }
    if (c === "#" && (i === 0 || source[i - 1] === "\n")) { while (i < n && source[i] !== "\n") i += 1; continue; }
    // Chaînes : "..." , $"...{expr}..." , `...${expr}...` , 'c' , @"..."
    const interpPrefix = (c === "$" && source[i + 1] === '"') || (c === "$" && source[i + 1] === "@" && source[i + 2] === '"');
    if (c === '"' || c === "`" || interpPrefix || (c === "@" && source[i + 1] === '"')) {
      const startLine = line;
      const interpolated = interpPrefix || c === "`";
      const verbatim = c === "@" || (c === "$" && source[i + 1] === "@");
      const quote = c === "`" ? "`" : '"';
      i += interpPrefix ? (verbatim ? 3 : 2) : verbatim ? 2 : 1;
      const parts: (string | { expr: string })[] = [];
      let cur = "";
      while (i < n) {
        const ch = source[i] as string;
        if (!verbatim && ch === "\\" && i + 1 < n) {
          const esc = source[i + 1] as string;
          cur += esc === "n" ? "\n" : esc === "t" ? "\t" : esc === "r" ? "\r" : esc;
          i += 2; continue;
        }
        if (ch === quote) {
          if (verbatim && source[i + 1] === '"') { cur += '"'; i += 2; continue; }
          i += 1; break;
        }
        if (interpolated && ch === "{" && quote === '"') {
          if (source[i + 1] === "{") { cur += "{"; i += 2; continue; }
          let depth = 1; let expr = ""; i += 1;
          while (i < n && depth > 0) {
            const e = source[i] as string;
            if (e === "{") depth += 1;
            if (e === "}") { depth -= 1; if (depth === 0) { i += 1; break; } }
            expr += e; i += 1;
          }
          // Format C# {expr:0.00} / {expr,10} : on garde l'expression seule.
          const colon = expr.indexOf(":");
          parts.push(cur, { expr: colon > 0 && !expr.slice(0, colon).includes("?") ? expr.slice(0, colon) : expr });
          cur = ""; continue;
        }
        if (interpolated && ch === "$" && source[i + 1] === "{" && quote === "`") {
          let depth = 1; let expr = ""; i += 2;
          while (i < n && depth > 0) {
            const e = source[i] as string;
            if (e === "{") depth += 1;
            if (e === "}") { depth -= 1; if (depth === 0) { i += 1; break; } }
            expr += e; i += 1;
          }
          parts.push(cur, { expr });
          cur = ""; continue;
        }
        if (ch === "\n") line += 1;
        cur += ch; i += 1;
      }
      parts.push(cur);
      push({ kind: "string", text: parts.filter((p) => typeof p === "string").join(""), parts, line: startLine });
      continue;
    }
    if (c === "'" && source[i + 2] === "'") {
      push({ kind: "string", text: source[i + 1] as string, parts: [source[i + 1] as string], line });
      i += 3; continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(source[i + 1] ?? ""))) {
      const start = i;
      let isFloat = false;
      if (c === "0" && (source[i + 1] === "x" || source[i + 1] === "X")) {
        i += 2;
        while (i < n && /[0-9a-fA-F_]/.test(source[i] as string)) i += 1;
        push({ kind: "number", text: source.slice(start, i), value: parseInt(source.slice(start + 2, i).replace(/_/g, ""), 16), isFloat: false, line });
        continue;
      }
      while (i < n && /[0-9_]/.test(source[i] as string)) i += 1;
      if (source[i] === "." && /[0-9]/.test(source[i + 1] ?? "")) {
        isFloat = true; i += 1;
        while (i < n && /[0-9_]/.test(source[i] as string)) i += 1;
      }
      if (source[i] === "e" || source[i] === "E") {
        isFloat = true; i += 1;
        if (source[i] === "+" || source[i] === "-") i += 1;
        while (i < n && /[0-9]/.test(source[i] as string)) i += 1;
      }
      const suffix = source[i] ?? "";
      if ("fFdDmM".includes(suffix)) { isFloat = true; i += 1; }
      else if ("uUlL".includes(suffix)) { while (i < n && "uUlL".includes(source[i] as string)) i += 1; }
      push({ kind: "number", text: source.slice(start, i), value: Number(source.slice(start, i).replace(/[_fFdDmMuUlL]+$/, "")), isFloat, line });
      continue;
    }
    if (/[A-Za-z_$]/.test(c) || c.charCodeAt(0) > 127) {
      const start = i;
      while (i < n && /[A-Za-z0-9_$]/.test(source[i] as string)) i += 1;
      push({ kind: "ident", text: source.slice(start, i), line });
      continue;
    }
    const three = source.slice(i, i + 3);
    const two = source.slice(i, i + 2);
    if (["...", "??=", "<<=", ">>="].includes(three)) { push({ kind: "punct", text: three, line }); i += 3; continue; }
    if (["==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "=>", "?.", "??", "<<", ">>", "::"].includes(two)) {
      push({ kind: "punct", text: two, line }); i += 2; continue;
    }
    push({ kind: "punct", text: c, line });
    i += 1;
  }
  push({ kind: "eof", text: "", line });
  return tokens;
}

// ------------------------------------------------------------------ AST
type Node = { kind: string; line: number; [key: string]: unknown };

interface FieldDef { name: string; typeName: string; init: Node | null; line: number }
interface MethodDef { name: string; params: string[]; body: Node; isPublic: boolean; line: number }
interface PropertyDef { name: string; getter: Node | null; setter: Node | null }
interface ClassDef {
  className: string;
  fields: FieldDef[];
  methods: Map<string, MethodDef>;
  properties: Map<string, PropertyDef>;
  unsupported: string[];
}

const MODIFIERS = new Set([
  "public", "private", "protected", "internal", "static", "readonly", "const",
  "virtual", "override", "abstract", "sealed", "async", "partial", "extern",
  "volatile", "unsafe", "new", "export", "declare", "ref",
]);

class Parser {
  private pos = 0;
  unsupported: string[] = [];
  constructor(private tokens: Token[], private language: "typescript" | "udonsharp") {}
  peek(offset = 0): Token { return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)] as Token; }
  next(): Token { const t = this.peek(); if (this.pos < this.tokens.length - 1) this.pos += 1; return t; }
  at(text: string): boolean { return this.peek().text === text; }
  eat(text: string): boolean { if (this.at(text)) { this.next(); return true; } return false; }
  expect(text: string): Token {
    const t = this.next();
    if (t.text !== text) throw new SimError(`« ${text} » attendu, trouvé « ${t.text || "fin de fichier"} » (ligne ${t.line})`);
    return t;
  }
  expectIdent(): Token {
    const t = this.next();
    if (t.kind !== "ident") throw new SimError(`identifiant attendu, trouvé « ${t.text} » (ligne ${t.line})`);
    return t;
  }
  skipBalanced(open: string, close: string) {
    this.expect(open);
    let depth = 1;
    while (depth > 0 && this.peek().kind !== "eof") {
      const t = this.next();
      if (t.text === open) depth += 1;
      else if (t.text === close) depth -= 1;
    }
  }
  skipAttributes() {
    for (;;) {
      if (this.at("@")) { // décorateur TS
        this.next(); this.expectIdent();
        while (this.eat(".")) this.expectIdent();
        if (this.at("(")) this.skipBalanced("(", ")");
        continue;
      }
      if (this.at("[")) { this.skipBalanced("[", "]"); continue; }
      return;
    }
  }
  // Type C#/TS : ident (.ident)* (<...>)? ([])* (?)?
  parseTypeName(): string {
    let name = this.expectIdent().text;
    while (this.at(".") && this.peek(1).kind === "ident") { this.next(); name += `.${this.expectIdent().text}`; }
    if (this.at("<")) {
      let depth = 0;
      const inner: string[] = [];
      do {
        const t = this.next();
        if (t.text === "<") depth += 1;
        if (t.text === ">") depth -= 1;
        if (depth >= 1 && t.kind === "ident") inner.push(t.text);
      } while (depth > 0 && this.peek().kind !== "eof");
      name += `<${inner.join(",")}>`;
    }
    while (this.at("[") && this.peek(1).text === "]") { this.next(); this.next(); name += "[]"; }
    if (this.at("?")) this.next();
    return name;
  }

  parseClass(): ClassDef {
    // using / namespace / attributs avant la classe
    for (;;) {
      this.skipAttributes();
      if (this.at("using")) { while (!this.at(";") && this.peek().kind !== "eof") this.next(); this.eat(";"); continue; }
      if (this.at("namespace")) {
        this.next(); this.parseTypeName();
        if (this.at("{")) { this.next(); continue; }
        if (this.eat(";")) continue;
      }
      if (MODIFIERS.has(this.peek().text) && this.peek(1).text !== "class") { this.next(); continue; }
      break;
    }
    while (MODIFIERS.has(this.peek().text)) this.next();
    this.expect("class");
    const className = this.expectIdent().text;
    // héritage : : Base, IFoo  /  extends Base implements ...
    while (!this.at("{") && this.peek().kind !== "eof") this.next();
    this.expect("{");
    const def: ClassDef = {
      className, fields: [], methods: new Map(), properties: new Map(), unsupported: this.unsupported,
    };
    while (!this.at("}") && this.peek().kind !== "eof") {
      this.skipAttributes();
      if (this.eat(";")) continue;
      if (this.at("}")) break;
      this.parseMember(def, className);
    }
    this.expect("}");
    return def;
  }

  private parseMember(def: ClassDef, className: string) {
    const line = this.peek().line;
    let isPublic = this.language === "typescript";
    while (MODIFIERS.has(this.peek().text)) {
      const m = this.next().text;
      if (m === "public") isPublic = true;
      if (m === "private" || m === "protected") isPublic = false;
      if (m === "async") this.unsupported.push("méthode async (non simulée)");
    }
    this.skipAttributes();
    if (this.at("class") || this.at("struct") || this.at("enum") || this.at("interface")) {
      this.unsupported.push("type imbriqué (non simulé)");
      while (!this.at("{") && !this.at(";") && this.peek().kind !== "eof") this.next();
      if (this.at("{")) this.skipBalanced("{", "}"); else this.eat(";");
      return;
    }
    if (this.at("event")) {
      this.unsupported.push("événement C# event (non simulé)");
      while (!this.at(";") && !this.at("{") && this.peek().kind !== "eof") this.next();
      if (this.at("{")) this.skipBalanced("{", "}"); else this.eat(";");
      return;
    }
    // get/set TS : get Nom() { } / set Nom(v) { }
    if (this.language === "typescript" && (this.at("get") || this.at("set")) && this.peek(1).kind === "ident") {
      const accessor = this.next().text;
      const name = this.expectIdent().text;
      const params = this.parseParams();
      const body = this.parseBlock();
      const prop = def.properties.get(name) ?? { name, getter: null, setter: null };
      if (accessor === "get") prop.getter = body; else prop.setter = body;
      void params;
      def.properties.set(name, prop);
      return;
    }
    // Constructeur C# : NomClasse(...)
    if (this.peek().text === className && this.peek(1).text === "(") {
      this.next();
      const params = this.parseParams();
      if (this.at(":")) { while (!this.at("{") && this.peek().kind !== "eof") this.next(); }
      const body = this.at("{") ? this.parseBlock() : (this.eat(";"), { kind: "block", stmts: [], line } as Node);
      def.methods.set(".ctor", { name: ".ctor", params, body, isPublic, line });
      return;
    }
    if (this.language === "typescript") {
      const nameTok = this.expectIdent();
      const name = nameTok.text;
      if (this.at("(")) { // méthode TS
        const params = this.parseParams();
        if (this.eat(":")) this.parseTypeName();
        const body = this.at("{") ? this.parseBlock() : (this.eat(";"), { kind: "block", stmts: [], line } as Node);
        def.methods.set(name, { name, params, body, isPublic, line });
        return;
      }
      let typeName = "";
      if (this.eat(":")) typeName = this.parseTypeName();
      let init: Node | null = null;
      if (this.eat("=")) init = this.parseExpression();
      this.eat(";");
      def.fields.push({ name, typeName, init, line });
      return;
    }
    // C# : Type Nom ...
    const typeName = this.parseTypeName();
    // Opérateur / conversion : public static implicit operator ... -> ignoré
    if (this.at("operator")) {
      this.unsupported.push("opérateur surchargé (non simulé)");
      while (!this.at("{") && !this.at(";") && this.peek().kind !== "eof") this.next();
      if (this.at("{")) this.skipBalanced("{", "}"); else this.eat(";");
      return;
    }
    const nameTok = this.expectIdent();
    const name = nameTok.text;
    if (this.at("<")) { // méthode générique : sauter <T>
      let depth = 0;
      do { const t = this.next(); if (t.text === "<") depth += 1; if (t.text === ">") depth -= 1; }
      while (depth > 0 && this.peek().kind !== "eof");
    }
    if (this.at("(")) {
      const params = this.parseParams();
      if (this.at(":")) { while (!this.at("{") && this.peek().kind !== "eof") this.next(); }
      let body: Node;
      if (this.eat("=>")) { const expr = this.parseExpression(); this.eat(";"); body = { kind: "block", stmts: [{ kind: "return", expr, line }], line }; }
      else if (this.at("{")) body = this.parseBlock();
      else { this.eat(";"); body = { kind: "block", stmts: [], line }; }
      def.methods.set(name, { name, params, body, isPublic, line });
      return;
    }
    if (this.at("{")) { // propriété C#
      this.next();
      const prop: PropertyDef = { name, getter: null, setter: null };
      let autoInit: Node | null = null;
      while (!this.at("}") && this.peek().kind !== "eof") {
        while (MODIFIERS.has(this.peek().text)) this.next();
        const accessor = this.expectIdent().text;
        if (this.eat("=>")) {
          const expr = this.parseExpression(); this.eat(";");
          const body: Node = { kind: "block", stmts: [{ kind: accessor === "get" ? "return" : "expr", expr, line }], line };
          if (accessor === "get") prop.getter = body; else prop.setter = body;
        } else if (this.at("{")) {
          const body = this.parseBlock();
          if (accessor === "get") prop.getter = body; else prop.setter = body;
        } else this.eat(";");
      }
      this.expect("}");
      if (this.eat("=")) { autoInit = this.parseExpression(); this.eat(";"); }
      if (!prop.getter && !prop.setter) {
        // Propriété auto : champ déguisé.
        def.fields.push({ name, typeName, init: autoInit, line });
      } else {
        def.properties.set(name, prop);
        def.fields.push({ name: `__backing_${name}`, typeName, init: autoInit, line });
      }
      return;
    }
    if (this.eat("=>")) { // propriété expression-bodied
      const expr = this.parseExpression(); this.eat(";");
      def.properties.set(name, {
        name, getter: { kind: "block", stmts: [{ kind: "return", expr, line }], line }, setter: null,
      });
      return;
    }
    // Champ C# (éventuellement plusieurs : float a = 1, b = 2;)
    let init: Node | null = null;
    if (this.eat("=")) init = this.parseExpression();
    def.fields.push({ name, typeName, init, line });
    while (this.eat(",")) {
      const extra = this.expectIdent().text;
      let extraInit: Node | null = null;
      if (this.eat("=")) extraInit = this.parseExpression();
      def.fields.push({ name: extra, typeName, init: extraInit, line });
    }
    this.eat(";");
  }

  private parseParams(): string[] {
    this.expect("(");
    const params: string[] = [];
    while (!this.at(")") && this.peek().kind !== "eof") {
      this.skipAttributes();
      while (["ref", "out", "in", "params", "this"].includes(this.peek().text)) this.next();
      if (this.language === "typescript") {
        params.push(this.expectIdent().text);
        if (this.eat("?")) { /* optionnel */ }
        if (this.eat(":")) this.parseTypeName();
      } else {
        this.parseTypeName();
        params.push(this.expectIdent().text);
      }
      if (this.eat("=")) this.parseExpression();
      if (!this.eat(",")) break;
    }
    this.expect(")");
    return params;
  }

  parseBlock(): Node {
    const line = this.peek().line;
    this.expect("{");
    const stmts: Node[] = [];
    while (!this.at("}") && this.peek().kind !== "eof") stmts.push(this.parseStatement());
    this.expect("}");
    return { kind: "block", stmts, line };
  }

  private looksLikeDeclaration(): boolean {
    // var/let/const, ou Type Nom (=|;|,) avec Type capitalisé ou primitif.
    const t = this.peek();
    if (["var", "let", "const"].includes(t.text)) return true;
    if (t.kind !== "ident") return false;
    const prim = ["int", "float", "double", "bool", "string", "long", "byte", "char", "object", "uint", "short"];
    let idx = 0;
    // sauter un type qualifié/générique/tableau
    if (!prim.includes(t.text) && !/^[A-Z]/.test(t.text)) return false;
    idx += 1;
    while (this.peek(idx).text === "." && this.peek(idx + 1).kind === "ident") idx += 2;
    if (this.peek(idx).text === "<") {
      let depth = 0;
      while (this.peek(idx).kind !== "eof") {
        const tx = this.peek(idx).text; idx += 1;
        if (tx === "<") depth += 1;
        if (tx === ">") { depth -= 1; if (depth === 0) break; }
        if (idx > 12) return false;
      }
    }
    while (this.peek(idx).text === "[" && this.peek(idx + 1).text === "]") idx += 2;
    if (this.peek(idx).text === "?") idx += 1;
    if (this.peek(idx).kind !== "ident") return false;
    const after = this.peek(idx + 1).text;
    return ["=", ";", ",", "in"].includes(after);
  }

  private parseDeclaration(): Node {
    const line = this.peek().line;
    let typeName = "";
    if (["var", "let", "const"].includes(this.peek().text)) this.next();
    else typeName = this.parseTypeName();
    const decls: { name: string; init: Node | null }[] = [];
    for (;;) {
      const name = this.expectIdent().text;
      if (this.language === "typescript" && this.eat(":")) typeName = this.parseTypeName();
      let init: Node | null = null;
      if (this.eat("=")) init = this.parseExpression();
      decls.push({ name, init });
      if (!this.eat(",")) break;
    }
    return { kind: "decl", decls, typeName, line };
  }

  parseStatement(): Node {
    const t = this.peek();
    const line = t.line;
    if (this.at("{")) return this.parseBlock();
    if (this.eat(";")) return { kind: "empty", line };
    switch (t.text) {
      case "if": {
        this.next(); this.expect("("); const cond = this.parseExpression(); this.expect(")");
        const then = this.parseStatement();
        const otherwise = this.eat("else") ? this.parseStatement() : null;
        return { kind: "if", cond, then, otherwise, line };
      }
      case "while": {
        this.next(); this.expect("("); const cond = this.parseExpression(); this.expect(")");
        return { kind: "while", cond, body: this.parseStatement(), line };
      }
      case "do": {
        this.next(); const body = this.parseStatement();
        this.expect("while"); this.expect("("); const cond = this.parseExpression(); this.expect(")"); this.eat(";");
        return { kind: "dowhile", cond, body, line };
      }
      case "for": {
        this.next(); this.expect("(");
        // foreach C# : for (Type x in coll) n'existe pas, c'est foreach.
        let init: Node | null = null;
        if (!this.at(";")) init = this.looksLikeDeclaration() ? this.parseDeclaration() : { kind: "expr", expr: this.parseExpression(), line };
        this.expect(";");
        const cond = this.at(";") ? null : this.parseExpression();
        this.expect(";");
        const step = this.at(")") ? null : this.parseExpression();
        this.expect(")");
        return { kind: "for", init, cond, step, body: this.parseStatement(), line };
      }
      case "foreach": {
        this.next(); this.expect("(");
        if (["var"].includes(this.peek().text)) this.next(); else this.parseTypeName();
        const name = this.expectIdent().text;
        this.expect("in");
        const coll = this.parseExpression(); this.expect(")");
        return { kind: "foreach", name, coll, body: this.parseStatement(), line };
      }
      case "return": {
        this.next();
        const expr = this.at(";") || this.at("}") ? null : this.parseExpression();
        this.eat(";");
        return { kind: "return", expr, line };
      }
      case "break": this.next(); this.eat(";"); return { kind: "break", line };
      case "continue": this.next(); this.eat(";"); return { kind: "continue", line };
      case "try": {
        this.next();
        const body = this.parseBlock();
        let catchBody: Node | null = null;
        let catchName = "";
        while (this.at("catch")) {
          this.next();
          if (this.eat("(")) {
            this.parseTypeName();
            if (this.peek().kind === "ident") catchName = this.next().text;
            this.expect(")");
          }
          catchBody = this.parseBlock();
        }
        let finallyBody: Node | null = null;
        if (this.eat("finally")) finallyBody = this.parseBlock();
        return { kind: "try", body, catchBody, catchName, finallyBody, line };
      }
      case "switch": {
        this.unsupported.push("switch (non simulé)");
        this.next(); this.expect("("); this.parseExpression(); this.expect(")");
        if (this.at("{")) this.skipBalanced("{", "}");
        return { kind: "unsupported", what: "switch", line };
      }
      case "throw": {
        this.next();
        const expr = this.at(";") ? null : this.parseExpression();
        this.eat(";");
        return { kind: "throw", expr, line };
      }
      case "lock": case "using": case "fixed": case "unsafe": {
        this.unsupported.push(`${t.text} (non simulé)`);
        this.next();
        if (this.at("(")) this.skipBalanced("(", ")");
        return this.parseStatement();
      }
      default: break;
    }
    if (this.looksLikeDeclaration()) {
      const decl = this.parseDeclaration();
      this.eat(";");
      return decl;
    }
    const expr = this.parseExpression();
    this.eat(";");
    return { kind: "expr", expr, line };
  }

  // Expressions : affectations puis opérateurs par précédence.
  parseExpression(): Node {
    const left = this.parseTernary();
    const op = this.peek().text;
    if (["=", "+=", "-=", "*=", "/=", "%="].includes(op)) {
      const line = this.next().line;
      const value = this.parseExpression();
      return { kind: "assign", op, target: left, value, line };
    }
    return left;
  }
  private parseTernary(): Node {
    const cond = this.parseBinary(0);
    if (this.at("?") && this.peek(1).text !== ".") {
      const line = this.next().line;
      const then = this.parseExpression();
      this.expect(":");
      const otherwise = this.parseTernary();
      return { kind: "ternary", cond, then, otherwise, line };
    }
    return cond;
  }
  private static BIN_LEVELS: string[][] = [
    ["??"], ["||"], ["&&"], ["|"], ["^"], ["&"],
    ["==", "!="], ["<", ">", "<=", ">=", "is", "as"],
    ["<<", ">>"], ["+", "-"], ["*", "/", "%"],
  ];
  private parseBinary(level: number): Node {
    if (level >= Parser.BIN_LEVELS.length) return this.parseUnary();
    let left = this.parseBinary(level + 1);
    for (;;) {
      const op = this.peek().text;
      if (!(Parser.BIN_LEVELS[level] as string[]).includes(op)) return left;
      const line = this.next().line;
      if (op === "is" || op === "as") {
        const typeName = this.parseTypeName();
        left = { kind: op, value: left, typeName, line };
        continue;
      }
      const right = this.parseBinary(level + 1);
      left = { kind: "binary", op, left, right, line };
    }
  }
  private parseUnary(): Node {
    const t = this.peek();
    if (["!", "-", "+", "~", "++", "--"].includes(t.text)) {
      this.next();
      return { kind: "unary", op: t.text, value: this.parseUnary(), line: t.line };
    }
    if (t.text === "await") {
      this.next(); this.unsupported.push("await (non simulé)");
      return { kind: "unsupported", what: "await", line: t.line };
    }
    // Cast C# : (int)expr, (Vector3)expr — seulement si type connu/primitif/capitalisé suivi de )
    if (t.text === "(" && this.peek(1).kind === "ident") {
      const save = this.pos;
      try {
        this.next();
        const typeName = this.parseTypeName();
        if (this.at(")") && /^[A-Z]/.test(typeName) || this.at(")") && ["int", "float", "double", "bool", "string", "long", "byte", "char", "object"].includes(typeName)) {
          this.next();
          return { kind: "cast", typeName, value: this.parseUnary(), line: t.line };
        }
        this.pos = save;
      } catch { this.pos = save; }
    }
    return this.parsePostfix(this.parsePrimary());
  }
  private parsePostfix(expr: Node): Node {
    for (;;) {
      const t = this.peek();
      if (t.text === "." || t.text === "?.") {
        this.next();
        const name = this.expectIdent().text;
        expr = { kind: "member", object: expr, name, line: t.line };
        continue;
      }
      if (t.text === "[") {
        this.next();
        const index = this.parseExpression();
        this.expect("]");
        expr = { kind: "index", object: expr, index, line: t.line };
        continue;
      }
      if (t.text === "(") {
        const args = this.parseArgs();
        expr = { kind: "call", callee: expr, args, line: t.line };
        continue;
      }
      if (t.text === "<" && expr.kind === "member") {
        // Appel générique obj.Methode<T>(...) : vérifier la forme.
        const save = this.pos;
        let depth = 0; let ok = false; const types: string[] = [];
        while (this.peek().kind !== "eof") {
          const tk = this.next();
          if (tk.text === "<") depth += 1;
          else if (tk.text === ">") { depth -= 1; if (depth === 0) { ok = this.at("("); break; } }
          else if (depth === 1 && tk.kind === "ident") types.push(tk.text);
          if (this.pos - save > 10) break;
        }
        if (ok) {
          expr = { ...expr, generic: types.join(",") };
          continue;
        }
        this.pos = save;
        return expr;
      }
      if (t.text === "++" || t.text === "--") {
        this.next();
        expr = { kind: "postfix", op: t.text, value: expr, line: t.line };
        continue;
      }
      if (t.text === "!") { this.next(); continue; } // non-null assertion TS
      return expr;
    }
  }
  private parseArgs(): Node[] {
    this.expect("(");
    const args: Node[] = [];
    while (!this.at(")") && this.peek().kind !== "eof") {
      // argument nommé C# : nom: expr
      if (this.peek().kind === "ident" && this.peek(1).text === ":") { this.next(); this.next(); }
      if (this.at("out") || this.at("ref")) {
        const kind = this.next().text;
        let declare = false;
        let typeName = "";
        if (this.at("var")) { this.next(); declare = true; }
        else if (this.peek().kind === "ident" && this.peek(1).kind === "ident") { typeName = this.parseTypeName(); declare = true; }
        const name = this.expectIdent().text;
        args.push({ kind: "outarg", mode: kind, name, declare, typeName, line: this.peek().line });
      } else {
        args.push(this.parseExpression());
      }
      if (!this.eat(",")) break;
    }
    this.expect(")");
    return args;
  }
  private parsePrimary(): Node {
    const t = this.next();
    if (t.kind === "number") return { kind: "number", value: t.value ?? 0, isFloat: t.isFloat === true, line: t.line };
    if (t.kind === "string") return { kind: "string", parts: t.parts ?? [t.text], line: t.line };
    if (t.text === "(") {
      const inner = this.parseExpression();
      // Lambda (a, b) => ... ou tuple
      if (this.at(",")) {
        while (this.eat(",")) this.parseExpression();
        this.expect(")");
        if (this.eat("=>")) {
          this.unsupported.push("fonction fléchée / lambda (non simulée)");
          if (this.at("{")) this.skipBalanced("{", "}"); else this.parseExpression();
          return { kind: "unsupported", what: "lambda", line: t.line };
        }
        return inner;
      }
      this.expect(")");
      if (this.eat("=>")) {
        this.unsupported.push("fonction fléchée / lambda (non simulée)");
        if (this.at("{")) this.skipBalanced("{", "}"); else this.parseExpression();
        return { kind: "unsupported", what: "lambda", line: t.line };
      }
      return inner;
    }
    if (t.text === "[") { // tableau TS [1, 2, 3]
      const items: Node[] = [];
      while (!this.at("]") && this.peek().kind !== "eof") {
        items.push(this.parseExpression());
        if (!this.eat(",")) break;
      }
      this.expect("]");
      return { kind: "array", items, line: t.line };
    }
    if (t.kind === "ident") {
      if (t.text === "true") return { kind: "bool", value: true, line: t.line };
      if (t.text === "false") return { kind: "bool", value: false, line: t.line };
      if (t.text === "null" || t.text === "undefined") return { kind: "null", line: t.line };
      if (t.text === "this") return { kind: "this", line: t.line };
      if (t.text === "base") return { kind: "this", line: t.line };
      if (t.text === "new") {
        // new Type(args) / new Type[] {..} / new[] {..} / new() cible-typé
        if (this.at("(")) {
          const args = this.parseArgs();
          return { kind: "new", typeName: "", args, line: t.line };
        }
        if (this.at("[")) {
          this.skipBalanced("[", "]");
          const items = this.parseInitializerList();
          return { kind: "array", items, line: t.line };
        }
        const typeName = this.parseTypeName();
        if (this.at("[")) { // new Type[n] ou new Type[] {..}
          this.next();
          const size = this.at("]") ? null : this.parseExpression();
          this.expect("]");
          if (this.at("{")) return { kind: "array", items: this.parseInitializerList(), line: t.line };
          return { kind: "newarray", typeName, size, line: t.line };
        }
        const args = this.at("(") ? this.parseArgs() : [];
        let init: Node[] | null = null;
        if (this.at("{")) init = this.parseInitializerList();
        return { kind: "new", typeName, args, init, line: t.line };
      }
      if (t.text === "nameof" && this.at("(")) {
        this.next();
        let name = this.expectIdent().text;
        while (this.eat(".")) name = this.expectIdent().text;
        this.expect(")");
        return { kind: "string", parts: [name], line: t.line };
      }
      if (t.text === "typeof" && this.at("(")) {
        this.next(); const typeName = this.parseTypeName(); this.expect(")");
        return { kind: "type", typeName, line: t.line };
      }
      if (this.at("=>")) { // lambda x => ...
        this.next();
        this.unsupported.push("fonction fléchée / lambda (non simulée)");
        if (this.at("{")) this.skipBalanced("{", "}"); else this.parseExpression();
        return { kind: "unsupported", what: "lambda", line: t.line };
      }
      // Appel générique bare : GetComponent<MeshRenderer>()
      if (this.at("<")) {
        const save = this.pos;
        let depth = 0; let ok = false; const types: string[] = [];
        while (this.peek().kind !== "eof") {
          const tk = this.next();
          if (tk.text === "<") depth += 1;
          else if (tk.text === ">") { depth -= 1; if (depth === 0) { ok = this.at("("); break; } }
          else if (depth === 1 && tk.kind === "ident") types.push(tk.text);
          if (this.pos - save > 10) break;
        }
        if (ok) return { kind: "ident", name: t.text, generic: types.join(","), line: t.line };
        this.pos = save;
      }
      return { kind: "ident", name: t.text, line: t.line };
    }
    throw new SimError(`expression inattendue « ${t.text} » (ligne ${t.line})`);
  }
  private parseInitializerList(): Node[] {
    this.expect("{");
    const items: Node[] = [];
    while (!this.at("}") && this.peek().kind !== "eof") {
      // { x = 1, y = 2 } initialiseur d'objet : on garde les valeurs.
      if (this.peek().kind === "ident" && this.peek(1).text === "=") { this.next(); this.next(); }
      items.push(this.parseExpression());
      if (!this.eat(",")) break;
    }
    this.expect("}");
    return items;
  }
}

function parseScript(script: ScriptAsset): ClassDef {
  const parser = new Parser(tokenize(script.source), script.language);
  return parser.parseClass();
}

export function listScriptMethods(script: ScriptAsset): ScriptMethodInfo[] {
  try {
    const def = parseScript(script);
    return [...def.methods.values()]
      .filter((m) => m.name !== ".ctor")
      .map((m) => ({ name: m.name, paramCount: m.params.length, isPublic: m.isPublic }));
  } catch {
    return [];
  }
}

// Fonction d'interaction effective : choix explicite de l'objet, sinon
// Interact() si présente, sinon première méthode publique sans paramètre
// (hors messages Unity de cycle de vie).
const LIFECYCLE = new Set([
  "Awake", "Start", "Update", "FixedUpdate", "LateUpdate", "OnEnable", "OnDisable",
  "OnDestroy", "OnTriggerEnter", "OnTriggerExit", "OnCollisionEnter", "OnCollisionExit",
]);
export function resolveInteractionFunction(
  methods: ScriptMethodInfo[], settings: InteractionSettings,
): string | null {
  const callable = methods.filter((m) => m.paramCount === 0);
  if (settings.functionName) {
    return callable.some((m) => m.name === settings.functionName) ? settings.functionName : null;
  }
  if (callable.some((m) => m.name === "Interact")) return "Interact";
  const first = callable.find((m) => m.isPublic && !LIFECYCLE.has(m.name) && !m.name.startsWith("On"));
  return first?.name ?? null;
}

// ---------------------------------------------------------------- instance
interface Instance {
  objectId: string;
  script: ScriptAsset;
  def: ClassDef;
  fields: Map<string, Value>;
  interactionText: string;
  proximityInside: boolean;
  hoverInside: boolean;
}

interface Env {
  instance: Instance;
  scopes: Map<string, Value>[];
}

const KNOWN_STATICS = new Set([
  "Debug", "Random", "Mathf", "Color", "Color32", "Vector2", "Vector3", "Vector4",
  "Quaternion", "Time", "Input", "Networking", "GameObject", "Object", "Transform",
  "Physics", "Application", "Screen", "Cursor", "VRCJson", "PlayerData", "Math",
  "Convert", "String", "string", "int", "float", "double", "bool", "ColorUtility",
  "VRCPlayerApi", "Utilities", "VRCImageDownloader", "VRCStringDownloader",
]);

export class PlaySimulation {
  private instances = new Map<string, Instance>();
  private warned = new Set<string>();
  private delayed: { due: number; instance: Instance; method: string }[] = [];
  private elapsed = 0;
  private delta = 0;
  private steps = 0;
  private depth = 0;
  private disposed = false;

  constructor(scene: SceneData, private host: SimHost) {
    for (const obj of scene.objects) {
      if (!obj.scriptId) continue;
      const script = (scene.scripts ?? []).find((sc) => sc.id === obj.scriptId);
      if (!script) continue;
      try {
        const def = parseScript(script);
        for (const what of def.unsupported) {
          this.warnOnce(`Script ${script.name} : construction ${what} — ignorée en simulation Play, le reste du script tourne.`);
        }
        const instance: Instance = {
          objectId: obj.id, script, def, fields: new Map(),
          interactionText: "", proximityInside: false, hoverInside: false,
        };
        this.instances.set(obj.id, instance);
      } catch (err) {
        this.host.log(
          `Simulation Play : script ${script.name} illisible par l'interpréteur (${err instanceof Error ? err.message : String(err)}). Il ne tournera pas en Play ; la compilation finale reste dans Unity.`,
          "warning",
        );
      }
    }
  }

  private warnOnce(message: string) {
    if (this.warned.has(message)) return;
    this.warned.add(message);
    this.host.log(message, "warning");
  }
  private unsupported(instance: Instance, what: string, line?: number) {
    this.warnOnce(
      `Simulation Play : ${what} non simulé${line ? ` (ligne ${line})` : ""} dans ${instance.script.name} — ignoré ici, comportement réel dans VRChat/Unity.`,
    );
  }

  start() {
    for (const instance of this.instances.values()) {
      this.initFields(instance);
    }
    for (const name of ["Awake", "OnEnable", "Start"]) {
      for (const instance of this.instances.values()) {
        if (instance.def.methods.has(name)) this.invoke(instance, name, []);
      }
    }
    const count = this.interactables().size;
    if (count > 0) {
      this.host.log(`Play : ${count} objet${count > 1 ? "s" : ""} interactif${count > 1 ? "s" : ""} — vise un objet pour voir son texte d'interaction (méthode et fonction réglables dans l'Inspector, section Udon Behaviour).`, "log");
    }
  }

  dispose() { this.disposed = true; this.delayed = []; }

  private initFields(instance: Instance) {
    for (const field of instance.def.fields) {
      instance.fields.set(field.name, this.defaultForType(field.typeName));
    }
    for (const field of instance.def.fields) {
      if (!field.init) continue;
      try {
        const env: Env = { instance, scopes: [] };
        instance.fields.set(field.name, this.evaluate(field.init, env));
      } catch (err) {
        if (err instanceof SimError) this.unsupported(instance, `initialisation du champ ${field.name} (${err.message})`, field.line);
      }
    }
  }
  private defaultForType(typeName: string): Value {
    const base = typeName.replace(/\[\]$/, "").split(".").pop() ?? "";
    if (typeName.endsWith("[]")) return [];
    switch (base) {
      case "int": case "float": case "double": case "long": case "byte":
      case "uint": case "short": case "char": return 0;
      case "bool": case "boolean": return false;
      case "string": return "";
      case "Color": case "Color32": return simVal("Color", { r: 0, g: 0, b: 0, a: 0 });
      case "Vector2": return vec(0, 0, 0, "Vector2");
      case "Vector3": case "Vector4": return vec();
      case "Quaternion": return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
      default: return null;
    }
  }

  // Objets interactifs effectifs (script + fonction résolue), avec le
  // libellé à afficher : texte réglé sur l'objet, sinon InteractionText
  // du script, sinon libellé par défaut selon la méthode.
  interactables(): Map<string, InteractableInfo> {
    const result = new Map<string, InteractableInfo>();
    for (const instance of this.instances.values()) {
      const obj = this.host.getObject(instance.objectId);
      if (!obj || !obj.active) continue;
      const settings = normalizeInteraction(obj.interaction);
      const methods = [...instance.def.methods.values()]
        .map((m) => ({ name: m.name, paramCount: m.params.length, isPublic: m.isPublic }));
      const functionName = resolveInteractionFunction(methods, settings);
      if (!functionName) {
        if (settings.functionName) {
          this.warnOnce(`Simulation Play : la fonction « ${settings.functionName} » choisie pour ${obj.name} n'existe pas (ou prend des paramètres) dans ${instance.script.name} — objet non interactif. Choisis une autre fonction dans l'Inspector.`);
        }
        continue;
      }
      const baseLabel = settings.text || instance.interactionText || "Interagir";
      const label = settings.method === "key"
        ? `${baseLabel} — touche ${settings.key}`
        : baseLabel;
      result.set(obj.id, {
        objectId: obj.id, objectName: obj.name, label,
        method: settings.method, functionName,
        maxDistance: settings.maxDistance, key: settings.key,
      });
    }
    return result;
  }

  // Déclenche la fonction choisie pour cet objet (clic, gâchette, touche,
  // proximité, regard ou WebMCP). Renvoie false si non interactif.
  trigger(objectId: string, via = "interaction"): boolean {
    if (this.disposed) return false;
    const info = this.interactables().get(objectId);
    const instance = this.instances.get(objectId);
    if (!info || !instance) return false;
    this.host.log(`Play : ${via} sur ${info.objectName} → ${instance.script.name}.${info.functionName}()`, "log");
    this.invoke(instance, info.functionName, []);
    return true;
  }

  // Regard/survol : déclenche les objets en méthode « hover » à l'entrée
  // du regard, réarme à la sortie.
  setHovered(objectId: string | null) {
    for (const instance of this.instances.values()) {
      const info = this.interactables().get(instance.objectId);
      const inside = objectId === instance.objectId && info?.method === "hover";
      if (inside && !instance.hoverInside) {
        instance.hoverInside = true;
        this.trigger(instance.objectId, "regard");
      } else if (!inside) {
        instance.hoverInside = false;
      }
    }
  }

  // Libellé de proximité à afficher (joueur dans le rayon d'un objet en
  // méthode proximité), sinon null.
  proximityLabel(): InteractableInfo | null {
    const player = this.host.playerPosition();
    for (const info of this.interactables().values()) {
      if (info.method !== "proximity") continue;
      const obj = this.host.getObject(info.objectId);
      if (!obj) continue;
      const d = Math.hypot(obj.pos[0] - player[0], obj.pos[1] - player[1], obj.pos[2] - player[2]);
      if (d <= info.maxDistance) return info;
    }
    return null;
  }

  update(dt: number) {
    if (this.disposed) return;
    this.elapsed += dt;
    this.delta = dt;
    // Événements différés (SendCustomEventDelayedSeconds/Frames).
    const due = this.delayed.filter((d) => d.due <= this.elapsed);
    this.delayed = this.delayed.filter((d) => d.due > this.elapsed);
    for (const d of due) this.invoke(d.instance, d.method, []);
    // Proximité : entrée dans le rayon -> fonction, sortie -> réarmement.
    const player = this.host.playerPosition();
    for (const info of this.interactables().values()) {
      if (info.method !== "proximity") continue;
      const instance = this.instances.get(info.objectId);
      const obj = this.host.getObject(info.objectId);
      if (!instance || !obj) continue;
      const d = Math.hypot(obj.pos[0] - player[0], obj.pos[1] - player[1], obj.pos[2] - player[2]);
      if (d <= info.maxDistance && !instance.proximityInside) {
        instance.proximityInside = true;
        this.trigger(info.objectId, "proximité");
      } else if (d > info.maxDistance) {
        instance.proximityInside = false;
      }
    }
    for (const instance of this.instances.values()) {
      if (instance.def.methods.has("Update")) this.invoke(instance, "Update", []);
    }
  }

  // ------------------------------------------------------------ exécution
  private invoke(instance: Instance, methodName: string, args: Value[]): Value {
    const method = instance.def.methods.get(methodName);
    if (!method) {
      this.unsupported(instance, `méthode ${methodName}() introuvable`);
      return null;
    }
    if (this.depth > 64) {
      this.warnOnce(`Simulation Play : récursion trop profonde dans ${instance.script.name}.${methodName}() — arrêt de l'appel.`);
      return null;
    }
    this.depth += 1;
    this.steps = 0;
    try {
      const scope = new Map<string, Value>();
      method.params.forEach((p, i) => scope.set(p, args[i] ?? null));
      const env: Env = { instance, scopes: [scope] };
      this.exec(method.body, env);
      return null;
    } catch (err) {
      if (err instanceof ReturnSignal) return err.value;
      if (err instanceof SimError) {
        this.unsupported(instance, `${methodName}() interrompue : ${err.message}`);
        return null;
      }
      throw err;
    } finally {
      this.depth -= 1;
    }
  }

  private tick(instance: Instance) {
    this.steps += 1;
    if (this.steps > 200_000) {
      throw new SimError(`boucle trop longue dans ${instance.script.name} (garde-fou simulation)`);
    }
  }

  private exec(node: Node, env: Env): void {
    this.tick(env.instance);
    switch (node.kind) {
      case "block": {
        env.scopes.push(new Map());
        try {
          for (const stmt of node.stmts as Node[]) this.exec(stmt, env);
        } finally { env.scopes.pop(); }
        return;
      }
      case "empty": return;
      case "decl": {
        const scope = env.scopes[env.scopes.length - 1] ?? new Map();
        for (const decl of node.decls as { name: string; init: Node | null }[]) {
          scope.set(decl.name, decl.init ? this.evaluate(decl.init, env) : this.defaultForType(String(node.typeName ?? "")));
        }
        return;
      }
      case "expr": this.evaluate(node.expr as Node, env); return;
      case "if":
        if (truthy(this.evaluate(node.cond as Node, env))) this.exec(node.then as Node, env);
        else if (node.otherwise) this.exec(node.otherwise as Node, env);
        return;
      case "while":
        while (truthy(this.evaluate(node.cond as Node, env))) {
          this.tick(env.instance);
          try { this.exec(node.body as Node, env); }
          catch (e) { if (e instanceof BreakSignal) break; if (e instanceof ContinueSignal) continue; throw e; }
        }
        return;
      case "dowhile":
        do {
          this.tick(env.instance);
          try { this.exec(node.body as Node, env); }
          catch (e) { if (e instanceof BreakSignal) break; if (e instanceof ContinueSignal) continue; throw e; }
        } while (truthy(this.evaluate(node.cond as Node, env)));
        return;
      case "for": {
        env.scopes.push(new Map());
        try {
          if (node.init) this.exec(node.init as Node, env);
          while (!node.cond || truthy(this.evaluate(node.cond as Node, env))) {
            this.tick(env.instance);
            try { this.exec(node.body as Node, env); }
            catch (e) { if (e instanceof BreakSignal) break; if (!(e instanceof ContinueSignal)) throw e; }
            if (node.step) this.evaluate(node.step as Node, env);
          }
        } finally { env.scopes.pop(); }
        return;
      }
      case "foreach": {
        const coll = this.evaluate(node.coll as Node, env);
        const items: Value[] = Array.isArray(coll) ? coll
          : isSim(coll, "DataList") ? (coll.items as Value[])
          : typeof coll === "string" ? [...coll]
          : [];
        if (!Array.isArray(coll) && !isSim(coll, "DataList") && typeof coll !== "string") {
          this.unsupported(env.instance, "foreach sur une collection non simulée", node.line);
          return;
        }
        env.scopes.push(new Map());
        try {
          for (const item of items) {
            this.tick(env.instance);
            (env.scopes[env.scopes.length - 1] as Map<string, Value>).set(String(node.name), item);
            try { this.exec(node.body as Node, env); }
            catch (e) { if (e instanceof BreakSignal) break; if (e instanceof ContinueSignal) continue; throw e; }
          }
        } finally { env.scopes.pop(); }
        return;
      }
      case "return":
        throw new ReturnSignal(node.expr ? this.evaluate(node.expr as Node, env) : null);
      case "break": throw new BreakSignal();
      case "continue": throw new ContinueSignal();
      case "throw": {
        const v = node.expr ? this.evaluate(node.expr as Node, env) : null;
        throw new SimError(`exception du script : ${stringify(v)}`);
      }
      case "try": {
        try {
          this.exec(node.body as Node, env);
        } catch (e) {
          if (e instanceof ReturnSignal || e instanceof BreakSignal || e instanceof ContinueSignal) throw e;
          if (node.catchBody) {
            env.scopes.push(new Map([[String(node.catchName || "e"), e instanceof Error ? e.message : String(e)]]));
            try { this.exec(node.catchBody as Node, env); } finally { env.scopes.pop(); }
          } else throw e;
        } finally {
          if (node.finallyBody) this.exec(node.finallyBody as Node, env);
        }
        return;
      }
      case "unsupported":
        this.unsupported(env.instance, String(node.what), node.line);
        return;
      default:
        this.unsupported(env.instance, `instruction ${node.kind}`, node.line);
    }
  }

  private lookupLocal(env: Env, name: string): { found: boolean; value: Value } {
    for (let i = env.scopes.length - 1; i >= 0; i -= 1) {
      const scope = env.scopes[i] as Map<string, Value>;
      if (scope.has(name)) return { found: true, value: scope.get(name) as Value };
    }
    return { found: false, value: null };
  }
  private assignLocal(env: Env, name: string, value: Value): boolean {
    for (let i = env.scopes.length - 1; i >= 0; i -= 1) {
      const scope = env.scopes[i] as Map<string, Value>;
      if (scope.has(name)) { scope.set(name, value); return true; }
    }
    return false;
  }

  private selfGameObject(instance: Instance): SimValue {
    const obj = this.host.getObject(instance.objectId);
    return simVal("GameObject", { id: instance.objectId, name: obj?.name ?? instance.script.name });
  }

  private evaluate(node: Node, env: Env): Value {
    this.tick(env.instance);
    switch (node.kind) {
      case "number": return node.value as number;
      case "bool": return node.value as boolean;
      case "null": return null;
      case "string": {
        let out = "";
        for (const part of node.parts as (string | { expr: string })[]) {
          if (typeof part === "string") out += part;
          else {
            try {
              const sub = new Parser(tokenize(part.expr), env.instance.script.language);
              out += stringify(this.evaluate(sub.parseExpression(), env));
            } catch { out += ""; }
          }
        }
        return out;
      }
      case "array": return (node.items as Node[]).map((item) => this.evaluate(item, env));
      case "newarray": {
        const size = node.size ? Math.max(0, Math.floor(Number(this.evaluate(node.size as Node, env)) || 0)) : 0;
        return Array.from({ length: Math.min(size, 100_000) }, () => this.defaultForType(String(node.typeName)));
      }
      case "this": return simVal("Behaviour", { id: env.instance.objectId, name: env.instance.script.name });
      case "type": return simVal("TypeRef", { name: String(node.typeName) });
      case "unsupported":
        this.unsupported(env.instance, String(node.what), node.line);
        return null;
      case "ident": return this.evalIdent(node, env);
      case "member": {
        const obj = this.evaluate(node.object as Node, env);
        return this.getMember(obj, String(node.name), env, node.line);
      }
      case "index": {
        const obj = this.evaluate(node.object as Node, env);
        const index = this.evaluate(node.index as Node, env);
        return this.getIndex(obj, index, env, node.line);
      }
      case "call": return this.evalCall(node, env);
      case "new": return this.evalNew(node, env);
      case "assign": {
        const value = this.evaluate(node.value as Node, env);
        const op = String(node.op);
        const final = op === "=" ? value : this.applyBinary(op[0] as string, this.evaluate(node.target as Node, env), value, env, node.line);
        this.assign(node.target as Node, final, env);
        return final;
      }
      case "unary": {
        const op = String(node.op);
        if (op === "++" || op === "--") {
          const cur = Number(this.evaluate(node.value as Node, env)) || 0;
          const next = cur + (op === "++" ? 1 : -1);
          this.assign(node.value as Node, next, env);
          return next;
        }
        const v = this.evaluate(node.value as Node, env);
        if (op === "!") return !truthy(v);
        if (op === "-") return this.negate(v, env, node.line);
        if (op === "+") return Number(v) || 0;
        if (op === "~") return ~(Number(v) || 0);
        return v;
      }
      case "postfix": {
        const cur = Number(this.evaluate(node.value as Node, env)) || 0;
        this.assign(node.value as Node, cur + (node.op === "++" ? 1 : -1), env);
        return cur;
      }
      case "binary": {
        const op = String(node.op);
        if (op === "&&") {
          const left = this.evaluate(node.left as Node, env);
          return truthy(left) ? truthy(this.evaluate(node.right as Node, env)) : false;
        }
        if (op === "||") {
          const left = this.evaluate(node.left as Node, env);
          return truthy(left) ? true : truthy(this.evaluate(node.right as Node, env));
        }
        if (op === "??") {
          const left = this.evaluate(node.left as Node, env);
          return left !== null ? left : this.evaluate(node.right as Node, env);
        }
        const left = this.evaluate(node.left as Node, env);
        const right = this.evaluate(node.right as Node, env);
        return this.applyBinary(op, left, right, env, node.line);
      }
      case "ternary":
        return truthy(this.evaluate(node.cond as Node, env))
          ? this.evaluate(node.then as Node, env)
          : this.evaluate(node.otherwise as Node, env);
      case "cast": {
        const v = this.evaluate(node.value as Node, env);
        const typeName = String(node.typeName).split(".").pop() ?? "";
        if (typeName === "int" || typeName === "long" || typeName === "byte" || typeName === "uint" || typeName === "short") {
          return Math.trunc(Number(v) || 0);
        }
        if (typeName === "float" || typeName === "double") return Number(v) || 0;
        if (typeName === "string") return stringify(v);
        if (typeName === "bool") return truthy(v);
        return v;
      }
      case "is": {
        const v = this.evaluate(node.value as Node, env);
        const typeName = String(node.typeName).split(".").pop() ?? "";
        if (v === null) return false;
        if (isSim(v)) return v.__sim === typeName || (v.__sim === "Component" && v.compType === typeName);
        if (typeof v === "number") return ["int", "float", "double", "long"].includes(typeName);
        if (typeof v === "string") return typeName === "string";
        if (typeof v === "boolean") return typeName === "bool";
        return false;
      }
      case "as": return this.evaluate(node.value as Node, env);
      default:
        throw new SimError(`expression ${node.kind} non simulée`);
    }
  }

  private negate(v: Value, env: Env, line: number): Value {
    if (typeof v === "number") return -v;
    if (isSim(v, "Vector3") || isSim(v, "Vector2")) return vec(-(v.x as number), -(v.y as number), -(v.z as number), v.__sim);
    this.unsupported(env.instance, "négation sur ce type", line);
    return 0;
  }

  private applyBinary(op: string, left: Value, right: Value, env: Env, line: number): Value {
    if (op === "==") return valuesEqual(left, right);
    if (op === "!=") return !valuesEqual(left, right);
    if (op === "+" && (typeof left === "string" || typeof right === "string")) {
      return stringify(left) + stringify(right);
    }
    const isVec = (v: Value) => isSim(v, "Vector3") || isSim(v, "Vector2");
    if (isVec(left) && isVec(right) && (op === "+" || op === "-")) {
      const s = op === "+" ? 1 : -1;
      const l = left as SimValue; const r = right as SimValue;
      return vec((l.x as number) + s * (r.x as number), (l.y as number) + s * (r.y as number), (l.z as number) + s * (r.z as number), l.__sim);
    }
    if (isVec(left) && typeof right === "number" && (op === "*" || op === "/")) {
      const l = left as SimValue;
      const f = op === "*" ? right : 1 / right;
      return vec((l.x as number) * f, (l.y as number) * f, (l.z as number) * f, l.__sim);
    }
    if (typeof left === "number" && isVec(right) && op === "*") {
      const r = right as SimValue;
      return vec((r.x as number) * left, (r.y as number) * left, (r.z as number) * left, r.__sim);
    }
    if (isSim(left, "Color") && isSim(right, "Color") && (op === "+" || op === "-" || op === "*")) {
      const f = (a: unknown, b: unknown) => op === "+" ? (a as number) + (b as number)
        : op === "-" ? (a as number) - (b as number) : (a as number) * (b as number);
      return simVal("Color", { r: f(left.r, right.r), g: f(left.g, right.g), b: f(left.b, right.b), a: f(left.a, right.a) });
    }
    if (isSim(left, "Color") && typeof right === "number" && (op === "*" || op === "/")) {
      const f = op === "*" ? right : 1 / right;
      return simVal("Color", {
        r: (left.r as number) * f, g: (left.g as number) * f,
        b: (left.b as number) * f, a: (left.a as number) * f,
      });
    }
    const a = Number(left);
    const b = Number(right);
    if (Number.isNaN(a) || Number.isNaN(b)) {
      if (["<", ">", "<=", ">="].includes(op)) return false;
      this.unsupported(env.instance, `opérateur ${op} sur ces valeurs`, line);
      return 0;
    }
    switch (op) {
      case "+": return a + b;
      case "-": return a - b;
      case "*": return a * b;
      case "/": return b === 0 ? 0 : a / b;
      case "%": return b === 0 ? 0 : a % b;
      case "<": return a < b;
      case ">": return a > b;
      case "<=": return a <= b;
      case ">=": return a >= b;
      case "&": return a & b;
      case "|": return a | b;
      case "^": return a ^ b;
      case "<<": return a << b;
      case ">>": return a >> b;
      default: return 0;
    }
  }

  private evalIdent(node: Node, env: Env): Value {
    const name = String(node.name);
    const local = this.lookupLocal(env, name);
    if (local.found) return local.value;
    const instance = env.instance;
    if (instance.def.properties.has(name)) return this.getProperty(instance, name, env);
    if (instance.fields.has(name)) return instance.fields.get(name) as Value;
    // Membres hérités UdonSharpBehaviour / MonoBehaviour.
    switch (name) {
      case "transform": return simVal("Transform", { id: instance.objectId, name: this.host.getObject(instance.objectId)?.name ?? "" });
      case "gameObject": return this.selfGameObject(instance);
      case "name": return this.host.getObject(instance.objectId)?.name ?? instance.script.name;
      case "InteractionText": return instance.interactionText;
      case "enabled": return true;
      case "tag": return this.host.getObject(instance.objectId)?.tag ?? "Untagged";
      default: break;
    }
    if (KNOWN_STATICS.has(name) || /^[A-Z]/.test(name)) {
      return simVal("TypeRef", { name });
    }
    throw new SimError(`identifiant « ${name} » inconnu`);
  }

  private getProperty(instance: Instance, name: string, env: Env): Value {
    void env;
    const prop = instance.def.properties.get(name);
    if (!prop?.getter) return instance.fields.get(`__backing_${name}`) ?? null;
    try {
      this.exec(prop.getter, { instance, scopes: [new Map()] });
    } catch (e) {
      if (e instanceof ReturnSignal) return e.value;
      if (e instanceof SimError) { this.unsupported(instance, `getter ${name} (${e.message})`); return null; }
      throw e;
    }
    return null;
  }
  private setProperty(instance: Instance, name: string, value: Value, env: Env) {
    const prop = instance.def.properties.get(name);
    if (!prop?.setter) {
      instance.fields.set(`__backing_${name}`, value);
      return;
    }
    try {
      this.exec(prop.setter, { instance, scopes: [new Map([["value", value]]) ] });
    } catch (e) {
      if (e instanceof ReturnSignal) return;
      if (e instanceof SimError) { this.unsupported(instance, `setter ${name} (${e.message})`); return; }
      throw e;
    }
    void env;
  }

  private assign(target: Node, value: Value, env: Env) {
    const instance = env.instance;
    if (target.kind === "ident") {
      const name = String(target.name);
      if (this.assignLocal(env, name, value)) return;
      if (instance.def.properties.has(name)) { this.setProperty(instance, name, value, env); return; }
      if (instance.fields.has(name)) { instance.fields.set(name, value); return; }
      if (name === "InteractionText") { instance.interactionText = stringify(value); return; }
      if (name === "enabled") { this.unsupported(instance, "enabled = … (activation du behaviour)"); return; }
      // Variable non déclarée (TS tolérant) : locale implicite.
      const scope = env.scopes[env.scopes.length - 1];
      if (scope) { scope.set(name, value); return; }
      throw new SimError(`affectation à « ${name} » inconnu`);
    }
    if (target.kind === "member") {
      const obj = this.evaluate(target.object as Node, env);
      this.setMember(obj, String(target.name), value, env, target.line);
      return;
    }
    if (target.kind === "index") {
      const obj = this.evaluate(target.object as Node, env);
      const index = this.evaluate(target.index as Node, env);
      if (Array.isArray(obj) && typeof index === "number") { obj[index] = value; return; }
      if (isSim(obj, "DataList") && typeof index === "number") { (obj.items as Value[])[index] = value; return; }
      if (isSim(obj, "DataDictionary")) { (obj.map as Map<string, Value>).set(stringify(index), value); return; }
      this.unsupported(instance, "affectation par index sur ce type", target.line);
      return;
    }
    throw new SimError("cible d'affectation non simulée");
  }

  private getIndex(obj: Value, index: Value, env: Env, line: number): Value {
    if (Array.isArray(obj) && typeof index === "number") return obj[index] ?? null;
    if (typeof obj === "string" && typeof index === "number") return obj[index] ?? "";
    if (isSim(obj, "DataList") && typeof index === "number") {
      return simVal("DataToken", { value: (obj.items as Value[])[index] ?? null });
    }
    if (isSim(obj, "DataDictionary")) {
      return simVal("DataToken", { value: (obj.map as Map<string, Value>).get(stringify(index)) ?? null });
    }
    this.unsupported(env.instance, "indexation sur ce type", line);
    return null;
  }

  private objectOf(id: unknown): GameObjectData | undefined {
    return typeof id === "string" ? this.host.getObject(id) : undefined;
  }

  private getMember(obj: Value, name: string, env: Env, line: number): Value {
    const instance = env.instance;
    if (obj === null) throw new SimError(`accès .${name} sur null`);
    if (typeof obj === "string") {
      if (name === "Length" || name === "length") return obj.length;
      return simVal("BoundMethod", { receiver: obj, name });
    }
    if (Array.isArray(obj)) {
      if (name === "Length" || name === "length" || name === "Count") return obj.length;
      return simVal("BoundMethod", { receiver: obj, name });
    }
    if (typeof obj === "number" || typeof obj === "boolean") {
      return simVal("BoundMethod", { receiver: obj, name });
    }
    if (!isSim(obj)) return null;
    switch (obj.__sim) {
      case "TypeRef": return this.staticMember(String(obj.name), name, env, line);
      case "Behaviour": {
        if (instance.def.properties.has(name)) return this.getProperty(instance, name, env);
        if (instance.fields.has(name)) return instance.fields.get(name) as Value;
        if (name === "transform") return simVal("Transform", { id: instance.objectId });
        if (name === "gameObject") return this.selfGameObject(instance);
        if (name === "name") return this.host.getObject(instance.objectId)?.name ?? "";
        if (name === "InteractionText") return instance.interactionText;
        if (name === "enabled") return true;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "GameObject": {
        const data = this.objectOf(obj.id);
        if (name === "name") return data?.name ?? String(obj.name ?? "");
        if (name === "activeSelf" || name === "activeInHierarchy") return data?.active ?? false;
        if (name === "transform") return simVal("Transform", { id: obj.id, name: data?.name ?? "" });
        if (name === "tag") return data?.tag ?? "Untagged";
        if (name === "layer") return 0;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Transform": {
        const data = this.objectOf(obj.id);
        if (name === "position" || name === "localPosition") {
          return data ? vec(data.pos[0], data.pos[1], data.pos[2]) : vec();
        }
        if (name === "eulerAngles" || name === "localEulerAngles") {
          return data ? vec(data.rot[0], data.rot[1], data.rot[2]) : vec();
        }
        if (name === "localScale") return data ? vec(data.scale[0], data.scale[1], data.scale[2]) : vec(1, 1, 1);
        if (name === "rotation" || name === "localRotation") return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
        if (name === "gameObject") return simVal("GameObject", { id: obj.id, name: data?.name ?? "" });
        if (name === "name") return data?.name ?? "";
        if (name === "forward") return vec(0, 0, 1);
        if (name === "up") return vec(0, 1, 0);
        if (name === "right") return vec(1, 0, 0);
        if (name === "parent") {
          return data?.parentId ? simVal("Transform", { id: data.parentId }) : null;
        }
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Component": {
        const data = this.objectOf(obj.id);
        if (name === "material" || name === "sharedMaterial") return simVal("Material", { id: obj.id });
        if (name === "color") return hexToColor(data?.color ?? "#ffffff");
        if (name === "text") return data?.vrc.textMeshPro.text ?? data?.vrc.uiText.text ?? "";
        if (name === "enabled") return true;
        if (name === "transform") return simVal("Transform", { id: obj.id });
        if (name === "gameObject") return simVal("GameObject", { id: obj.id, name: data?.name ?? "" });
        if (name === "name") return data?.name ?? "";
        if (name === "intensity") return data?.light.intensity ?? 1;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Material": {
        const data = this.objectOf(obj.id);
        if (name === "color") return hexToColor(data?.color ?? "#ffffff");
        if (name === "name") return "Material (simulation)";
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Color": {
        if (["r", "g", "b", "a"].includes(name)) return obj[name] as number;
        if (name === "grayscale") return 0.299 * (obj.r as number) + 0.587 * (obj.g as number) + 0.114 * (obj.b as number);
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Vector3": case "Vector2": {
        if (["x", "y", "z"].includes(name)) return obj[name] as number;
        if (name === "magnitude") return Math.hypot(obj.x as number, obj.y as number, obj.z as number);
        if (name === "sqrMagnitude") return (obj.x as number) ** 2 + (obj.y as number) ** 2 + (obj.z as number) ** 2;
        if (name === "normalized") {
          const m = Math.hypot(obj.x as number, obj.y as number, obj.z as number) || 1;
          return vec((obj.x as number) / m, (obj.y as number) / m, (obj.z as number) / m, obj.__sim);
        }
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Quaternion": {
        if (["x", "y", "z", "w"].includes(name)) return obj[name] as number;
        if (name === "eulerAngles") return vec();
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Player": {
        if (name === "displayName") return this.host.playerName;
        if (name === "playerId") return 1;
        if (name === "isLocal") return true;
        if (name === "isMaster") return true;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "DataList": {
        if (name === "Count") return (obj.items as Value[]).length;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "DataDictionary": {
        if (name === "Count") return (obj.map as Map<string, Value>).size;
        if (name === "Keys") return [...(obj.map as Map<string, Value>).keys()];
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "DataToken": {
        const v = obj.value as Value;
        if (name === "String") return stringify(v);
        if (name === "Int" || name === "Long") return Math.trunc(Number(v) || 0);
        if (name === "Float" || name === "Double") return Number(v) || 0;
        if (name === "Bool") return truthy(v);
        if (name === "Reference") return v;
        if (name === "DataList" || name === "DataDictionary" || name === "Color" || name === "Vector3") return v;
        if (name === "TokenType") return simVal("Enum", { name: `TokenType.${v === null ? "Null" : typeof v === "string" ? "String" : typeof v === "boolean" ? "Bool" : "Double"}` });
        if (name === "IsNull") return v === null;
        return simVal("BoundMethod", { receiver: obj, name });
      }
      case "Enum": return simVal("BoundMethod", { receiver: obj, name });
      default:
        return simVal("BoundMethod", { receiver: obj, name });
    }
  }

  private setMember(obj: Value, name: string, value: Value, env: Env, line: number) {
    const instance = env.instance;
    if (obj === null) throw new SimError(`affectation .${name} sur null`);
    if (!isSim(obj)) { this.unsupported(instance, `affectation .${name}`, line); return; }
    switch (obj.__sim) {
      case "Behaviour":
        if (instance.def.properties.has(name)) { this.setProperty(instance, name, value, env); return; }
        if (instance.fields.has(name)) { instance.fields.set(name, value); return; }
        if (name === "InteractionText") { instance.interactionText = stringify(value); return; }
        if (name === "enabled") { this.unsupported(instance, "enabled = …", line); return; }
        this.unsupported(instance, `affectation .${name} sur le behaviour`, line);
        return;
      case "Material":
        if (name === "color" && isSim(value, "Color")) {
          this.host.setColor(String(obj.id), colorToHex(value));
          return;
        }
        this.unsupported(instance, `Material.${name} = …`, line);
        return;
      case "Component":
        if (name === "color" && isSim(value, "Color")) { this.host.setColor(String(obj.id), colorToHex(value)); return; }
        if (name === "text") { this.host.setText(String(obj.id), stringify(value)); return; }
        if (name === "enabled") { this.unsupported(instance, "component.enabled = …", line); return; }
        this.unsupported(instance, `${String(obj.compType ?? "Component")}.${name} = …`, line);
        return;
      case "Transform": {
        const id = String(obj.id);
        if ((name === "position" || name === "localPosition") && isSim(value)) {
          this.host.setTransform(id, { pos: [value.x as number, value.y as number, value.z as number] });
          return;
        }
        if ((name === "eulerAngles" || name === "localEulerAngles") && isSim(value)) {
          this.host.setTransform(id, { rot: [value.x as number, value.y as number, value.z as number] });
          return;
        }
        if (name === "localScale" && isSim(value)) {
          this.host.setTransform(id, { scale: [value.x as number, value.y as number, value.z as number] });
          return;
        }
        if (name === "rotation" || name === "localRotation") {
          this.unsupported(instance, "transform.rotation = Quaternion (utilise eulerAngles en simulation)", line);
          return;
        }
        this.unsupported(instance, `Transform.${name} = …`, line);
        return;
      }
      case "GameObject":
        if (name === "name") { this.unsupported(instance, "renommage d'objet en Play", line); return; }
        this.unsupported(instance, `GameObject.${name} = …`, line);
        return;
      case "Color": case "Vector3": case "Vector2": case "Quaternion":
        if (["r", "g", "b", "a", "x", "y", "z", "w"].includes(name)) { obj[name] = Number(value) || 0; return; }
        this.unsupported(instance, `${obj.__sim}.${name} = …`, line);
        return;
      case "TypeRef":
        this.unsupported(instance, `affectation statique ${String(obj.name)}.${name}`, line);
        return;
      default:
        this.unsupported(instance, `affectation .${name}`, line);
    }
  }

  private staticMember(typeName: string, name: string, env: Env, line: number): Value {
    const instance = env.instance;
    if (typeName === "Color" || typeName === "Color32") {
      const c = namedColor(name);
      if (c) return c;
    }
    if (typeName === "Vector3" || typeName === "Vector2") {
      const kind = typeName;
      const table: Record<string, [number, number, number]> = {
        zero: [0, 0, 0], one: [1, 1, 1], up: [0, 1, 0], down: [0, -1, 0],
        left: [-1, 0, 0], right: [1, 0, 0], forward: [0, 0, 1], back: [0, 0, -1],
        positiveInfinity: [Infinity, Infinity, Infinity], negativeInfinity: [-Infinity, -Infinity, -Infinity],
      };
      const v = table[name];
      if (v) return vec(v[0], v[1], v[2], kind);
    }
    if (typeName === "Quaternion" && name === "identity") return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
    if (typeName === "Time") {
      if (name === "time" || name === "timeSinceLevelLoad") return this.elapsed;
      if (name === "deltaTime" || name === "fixedDeltaTime" || name === "unscaledDeltaTime") return this.delta;
      if (name === "frameCount") return Math.round(this.elapsed * 60);
      if (name === "timeScale") return 1;
    }
    if (typeName === "Mathf") {
      if (name === "PI") return Math.PI;
      if (name === "Infinity") return Infinity;
      if (name === "NegativeInfinity") return -Infinity;
      if (name === "Deg2Rad") return Math.PI / 180;
      if (name === "Rad2Deg") return 180 / Math.PI;
      if (name === "Epsilon") return 1e-6;
    }
    if (typeName === "Networking" && name === "LocalPlayer") return simVal("Player", {});
    if (typeName === "Random" && name === "value") return (this.host.random ?? Math.random)();
    if (typeName === "Application" && name === "isEditor") return true;
    if (typeName === "Screen" && (name === "width" || name === "height")) return name === "width" ? 1920 : 1080;
    if (KNOWN_STATICS.has(typeName)) {
      return simVal("BoundMethod", { receiver: simVal("TypeRef", { name: typeName }), name });
    }
    // Type inconnu capitalisé : valeur d'énumération (KeyCode.Space…).
    void instance; void line;
    return simVal("Enum", { name: `${typeName}.${name}` });
  }

  private evalNew(node: Node, env: Env): Value {
    const instance = env.instance;
    const typeName = String(node.typeName).split(".").pop() ?? "";
    const args = (node.args as Node[]).map((a) => this.evaluate(a, env));
    const num = (i: number, fallback = 0) => typeof args[i] === "number" ? (args[i] as number) : fallback;
    switch (typeName) {
      case "Color": case "Color32":
        return simVal("Color", { r: num(0), g: num(1), b: num(2), a: num(3, 1) });
      case "Vector2": return vec(num(0), num(1), 0, "Vector2");
      case "Vector3": return vec(num(0), num(1), num(2));
      case "Vector4": return vec(num(0), num(1), num(2));
      case "Quaternion": return simVal("Quaternion", { x: num(0), y: num(1), z: num(2), w: num(3, 1) });
      case "DataList": return simVal("DataList", { items: [] as Value[] });
      case "DataDictionary": return simVal("DataDictionary", { map: new Map<string, Value>() });
      case "DataToken": return simVal("DataToken", { value: args[0] ?? null });
      case "": // new() cible-typé : approximation Color/Vector3 impossible à deviner
        this.unsupported(instance, "new() cible-typé", node.line);
        return null;
      default:
        this.unsupported(instance, `new ${typeName}(…)`, node.line);
        return simVal("Component", { id: instance.objectId, compType: typeName });
    }
  }

  private evalCall(node: Node, env: Env): Value {
    const instance = env.instance;
    const callee = node.callee as Node;
    const argNodes = node.args as Node[];
    const evalArgs = (): Value[] => argNodes.map((a) => a.kind === "outarg" ? null : this.evaluate(a, env));
    const assignOut = (index: number, value: Value) => {
      const arg = argNodes[index];
      if (arg?.kind === "outarg") {
        const scope = env.scopes[env.scopes.length - 1];
        if (arg.declare && scope) scope.set(String(arg.name), value);
        else this.assign({ kind: "ident", name: String(arg.name), line: arg.line }, value, env);
      }
    };

    // Appel bare : méthode propre, héritée, GetComponent<T>…
    if (callee.kind === "ident") {
      const name = String(callee.name);
      if (instance.def.methods.has(name)) return this.invoke(instance, name, evalArgs());
      return this.callInherited(name, callee, argNodes, evalArgs, assignOut, env, node.line);
    }
    if (callee.kind === "member") {
      const receiver = this.evaluate(callee.object as Node, env);
      const name = String(callee.name);
      const generic = typeof callee.generic === "string" ? callee.generic : "";
      return this.callMember(receiver, name, generic, argNodes, evalArgs, assignOut, env, node.line);
    }
    const fn = this.evaluate(callee, env);
    if (isSim(fn, "BoundMethod")) {
      return this.callMember(fn.receiver as Value, String(fn.name), "", argNodes, evalArgs, assignOut, env, node.line);
    }
    this.unsupported(instance, "appel de fonction non simulé", node.line);
    return null;
  }

  private callInherited(
    name: string, callee: Node, argNodes: Node[], evalArgs: () => Value[],
    assignOut: (i: number, v: Value) => void, env: Env, line: number,
  ): Value {
    const instance = env.instance;
    const generic = typeof callee.generic === "string" ? callee.generic : "";
    switch (name) {
      case "GetComponent": case "GetComponentInChildren": case "GetComponentInParent": {
        const typeName = generic || (argNodes[0] ? stringify(this.evaluate(argNodes[0], env)) : "Component");
        return simVal("Component", { id: instance.objectId, compType: typeName });
      }
      case "SendCustomEvent": {
        const target = stringify(evalArgs()[0] ?? "");
        if (instance.def.methods.has(target)) return this.invoke(instance, target, []);
        this.unsupported(instance, `SendCustomEvent("${target}") : méthode introuvable`, line);
        return null;
      }
      case "SendCustomEventDelayedSeconds": case "SendCustomEventDelayedFrames": {
        const args = evalArgs();
        const target = stringify(args[0] ?? "");
        const delay = typeof args[1] === "number" ? args[1] : 0;
        this.delayed.push({
          due: this.elapsed + (name.endsWith("Frames") ? delay / 60 : delay),
          instance, method: target,
        });
        return null;
      }
      case "SendCustomNetworkEvent":
        this.unsupported(instance, "SendCustomNetworkEvent (réseau VRChat)", line);
        return null;
      case "RequestSerialization":
        this.unsupported(instance, "RequestSerialization (synchronisation réseau)", line);
        return null;
      case "DisableInteractive": case "EnableInteractive":
        this.unsupported(instance, `${name} (état interactif VRChat)`, line);
        return null;
      case "print": {
        this.host.log(`[${instance.script.name}] ${stringify(evalArgs()[0] ?? "")}`, "log");
        return null;
      }
      default:
        void assignOut;
        this.unsupported(instance, `appel ${name}()`, line);
        return null;
    }
  }

  private callMember(
    receiver: Value, name: string, generic: string, argNodes: Node[],
    evalArgs: () => Value[], assignOut: (i: number, v: Value) => void,
    env: Env, line: number,
  ): Value {
    const instance = env.instance;
    // Statiques
    if (isSim(receiver, "TypeRef")) {
      return this.callStatic(String(receiver.name), name, argNodes, evalArgs, assignOut, env, line);
    }
    if (receiver === null) throw new SimError(`appel .${name}() sur null`);
    const args = evalArgs();
    const num = (i: number, fallback = 0) => typeof args[i] === "number" ? (args[i] as number) : fallback;

    if (typeof receiver === "string") {
      switch (name) {
        case "ToString": return receiver;
        case "Contains": return receiver.includes(stringify(args[0] ?? ""));
        case "StartsWith": return receiver.startsWith(stringify(args[0] ?? ""));
        case "EndsWith": return receiver.endsWith(stringify(args[0] ?? ""));
        case "ToUpper": case "ToUpperInvariant": return receiver.toUpperCase();
        case "ToLower": case "ToLowerInvariant": return receiver.toLowerCase();
        case "Trim": return receiver.trim();
        case "Replace": return receiver.split(stringify(args[0] ?? "")).join(stringify(args[1] ?? ""));
        case "Substring": return receiver.substring(num(0), args[1] !== undefined ? num(0) + num(1) : undefined);
        case "IndexOf": return receiver.indexOf(stringify(args[0] ?? ""));
        case "Split": return receiver.split(stringify(args[0] ?? " "));
        case "Equals": return receiver === stringify(args[0] ?? "");
        default: break;
      }
    }
    if (Array.isArray(receiver)) {
      if (name === "ToString") return stringify(receiver);
      this.unsupported(instance, `tableau.${name}()`, line);
      return null;
    }
    if (typeof receiver === "number") {
      if (name === "ToString") {
        const format = typeof args[0] === "string" ? args[0] : "";
        const decimals = /0\.0+/.exec(format)?.[0].length;
        return decimals ? receiver.toFixed(decimals - 2) : stringify(receiver);
      }
      this.unsupported(instance, `nombre.${name}()`, line);
      return null;
    }
    if (!isSim(receiver)) { this.unsupported(instance, `.${name}()`, line); return null; }

    switch (receiver.__sim) {
      case "Behaviour": {
        if (instance.def.methods.has(name)) return this.invoke(instance, name, args);
        return this.callInherited(name, { kind: "ident", name, generic, line }, argNodes, () => args, assignOut, env, line);
      }
      case "GameObject": {
        const id = String(receiver.id);
        if (name === "SetActive") { this.host.setActive(id, truthy(args[0] ?? false)); return null; }
        if (name === "GetComponent" || name === "GetComponentInChildren" || name === "GetComponentInParent") {
          return simVal("Component", { id, compType: generic || stringify(args[0] ?? "Component") });
        }
        if (name === "CompareTag") return (this.objectOf(id)?.tag ?? "Untagged") === stringify(args[0] ?? "");
        break;
      }
      case "Transform": {
        const id = String(receiver.id);
        const data = this.objectOf(id);
        if (name === "Translate" && isSim(args[0])) {
          const v = args[0] as SimValue;
          if (data) this.host.setTransform(id, {
            pos: [data.pos[0] + (v.x as number), data.pos[1] + (v.y as number), data.pos[2] + (v.z as number)],
          });
          return null;
        }
        if (name === "Rotate") {
          const v = isSim(args[0]) ? args[0] as SimValue : null;
          const euler: Vec3 = v
            ? [v.x as number, v.y as number, v.z as number]
            : [num(0), num(1), num(2)];
          if (data) this.host.setTransform(id, {
            rot: [data.rot[0] + euler[0], data.rot[1] + euler[1], data.rot[2] + euler[2]],
          });
          return null;
        }
        if (name === "GetComponent") return simVal("Component", { id, compType: generic || "Component" });
        if (name === "LookAt") { this.unsupported(instance, "transform.LookAt", line); return null; }
        break;
      }
      case "Component": {
        if (name === "GetComponent") return simVal("Component", { id: receiver.id, compType: generic || "Component" });
        if (name === "Play" || name === "PlayOneShot" || name === "Stop" || name === "Pause") {
          this.unsupported(instance, `audio ${name}()`, line);
          return null;
        }
        if (name === "SetTrigger" || name === "SetBool" || name === "SetFloat" || name === "SetInteger") {
          this.unsupported(instance, `Animator.${name}()`, line);
          return null;
        }
        break;
      }
      case "Material": {
        if (name === "SetColor" && isSim(args[1], "Color")) {
          this.host.setColor(String(receiver.id), colorToHex(args[1] as SimValue));
          return null;
        }
        if (name === "GetColor") return hexToColor(this.objectOf(receiver.id)?.color ?? "#ffffff");
        break;
      }
      case "Color": {
        if (name === "ToString") return stringify(receiver);
        break;
      }
      case "Vector3": case "Vector2": {
        if (name === "ToString") return stringify(receiver);
        break;
      }
      case "Player": {
        if (name === "GetPosition") {
          const p = this.host.playerPosition();
          return vec(p[0], p[1], p[2]);
        }
        if (name === "GetRotation") return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
        if (name === "TeleportTo" && isSim(args[0])) {
          const v = args[0] as SimValue;
          if (this.host.teleportPlayer) {
            this.host.teleportPlayer([v.x as number, v.y as number, v.z as number]);
          } else this.unsupported(instance, "TeleportTo", line);
          return null;
        }
        if (name === "SetVelocity" || name === "Immobilize" || name === "Respawn") {
          this.unsupported(instance, `VRCPlayerApi.${name}()`, line);
          return null;
        }
        break;
      }
      case "DataList": {
        const items = receiver.items as Value[];
        if (name === "Add") { items.push(args[0] ?? null); return null; }
        if (name === "Remove") { const i = items.indexOf(args[0] ?? null); if (i >= 0) items.splice(i, 1); return i >= 0; }
        if (name === "RemoveAt") { items.splice(num(0), 1); return null; }
        if (name === "Clear") { items.length = 0; return null; }
        if (name === "Contains") return items.some((v) => valuesEqual(v, args[0] ?? null));
        if (name === "TryGetValue") {
          const v = items[num(0)];
          assignOut(1, simVal("DataToken", { value: v ?? null }));
          return v !== undefined;
        }
        break;
      }
      case "DataDictionary": {
        const map = receiver.map as Map<string, Value>;
        if (name === "SetValue" || name === "Add") { map.set(stringify(args[0] ?? ""), args[1] ?? null); return null; }
        if (name === "TryGetValue") {
          const key = stringify(args[0] ?? "");
          assignOut(1, simVal("DataToken", { value: map.get(key) ?? null }));
          return map.has(key);
        }
        if (name === "ContainsKey") return map.has(stringify(args[0] ?? ""));
        if (name === "Remove") return map.delete(stringify(args[0] ?? ""));
        if (name === "Clear") { map.clear(); return null; }
        break;
      }
      case "DataToken": {
        if (name === "ToString") return stringify(receiver.value as Value);
        break;
      }
      case "Enum": {
        if (name === "ToString") return String(receiver.name).split(".").pop() ?? "";
        break;
      }
      default: break;
    }
    this.unsupported(instance, `${receiver.__sim}.${name}()`, line);
    return null;
  }

  private callStatic(
    typeName: string, name: string, argNodes: Node[], evalArgs: () => Value[],
    assignOut: (i: number, v: Value) => void, env: Env, line: number,
  ): Value {
    const instance = env.instance;
    const args = evalArgs();
    const num = (i: number, fallback = 0) => typeof args[i] === "number" ? (args[i] as number) : fallback;
    const rng = this.host.random ?? Math.random;

    if (typeName === "Debug") {
      const message = `[${instance.script.name}] ${stringify(args[0] ?? "")}`;
      if (name === "Log") { this.host.log(message, "log"); return null; }
      if (name === "LogWarning") { this.host.log(message, "warning"); return null; }
      if (name === "LogError" || name === "LogException") { this.host.log(message, "error"); return null; }
      this.unsupported(instance, `Debug.${name}()`, line);
      return null;
    }
    if (typeName === "Random") {
      if (name === "Range") {
        const a = num(0); const b = num(1);
        const floatArgs = argNodes.some((n) => n.kind === "number" && n.isFloat)
          || !Number.isInteger(a) || !Number.isInteger(b);
        if (floatArgs) return a + rng() * (b - a);
        return a + Math.floor(rng() * Math.max(0, b - a));
      }
      if (name === "ColorHSV") {
        return simVal("Color", { r: rng(), g: rng(), b: rng(), a: 1 });
      }
      this.unsupported(instance, `Random.${name}()`, line);
      return 0;
    }
    if (typeName === "Mathf" || typeName === "Math") {
      const a = num(0); const b = num(1); const c = num(2);
      switch (name) {
        case "Abs": return Math.abs(a);
        case "Min": return Math.min(a, b);
        case "Max": return Math.max(a, b);
        case "Clamp": return Math.min(Math.max(a, b), c);
        case "Clamp01": return Math.min(1, Math.max(0, a));
        case "Sin": return Math.sin(a);
        case "Cos": return Math.cos(a);
        case "Tan": return Math.tan(a);
        case "Asin": return Math.asin(a);
        case "Acos": return Math.acos(a);
        case "Atan": return Math.atan(a);
        case "Atan2": return Math.atan2(a, b);
        case "Sqrt": return Math.sqrt(Math.max(0, a));
        case "Pow": return Math.pow(a, b);
        case "Exp": return Math.exp(a);
        case "Log": return Math.log(a);
        case "Floor": case "FloorToInt": return Math.floor(a);
        case "Ceil": case "CeilToInt": return Math.ceil(a);
        case "Round": case "RoundToInt": return Math.round(a);
        case "Sign": return Math.sign(a) || 1;
        case "Lerp": return a + (b - a) * Math.min(1, Math.max(0, c));
        case "LerpUnclamped": return a + (b - a) * c;
        case "InverseLerp": return b === a ? 0 : Math.min(1, Math.max(0, (c - a) / (b - a)));
        case "Repeat": return b === 0 ? 0 : a - Math.floor(a / b) * b;
        case "PingPong": {
          const t = b === 0 ? 0 : a - Math.floor(a / (2 * b)) * 2 * b;
          return b - Math.abs(t - b);
        }
        case "MoveTowards": return Math.abs(b - a) <= c ? b : a + Math.sign(b - a) * c;
        case "Approximately": return Math.abs(a - b) < 1e-6;
        case "DeltaAngle": {
          let d = (b - a) % 360;
          if (d > 180) d -= 360;
          if (d < -180) d += 360;
          return d;
        }
        default: break;
      }
      this.unsupported(instance, `Mathf.${name}()`, line);
      return 0;
    }
    if (typeName === "Color" || typeName === "Color32") {
      if (name === "Lerp" && isSim(args[0], "Color") && isSim(args[1], "Color")) {
        const t = Math.min(1, Math.max(0, num(2)));
        const l = args[0] as SimValue; const r = args[1] as SimValue;
        const mix = (k: string) => (l[k] as number) + ((r[k] as number) - (l[k] as number)) * t;
        return simVal("Color", { r: mix("r"), g: mix("g"), b: mix("b"), a: mix("a") });
      }
      if (name === "HSVToRGB") {
        const h = num(0) * 360; const s = num(1); const v = num(2);
        const cc = v * s; const x = cc * (1 - Math.abs(((h / 60) % 2) - 1)); const m = v - cc;
        const seg = Math.floor(h / 60) % 6;
        const rgb: [number, number, number][] = [[cc, x, 0], [x, cc, 0], [0, cc, x], [0, x, cc], [x, 0, cc], [cc, 0, x]];
        const [r, g, b] = rgb[seg] ?? [0, 0, 0];
        return simVal("Color", { r: r + m, g: g + m, b: b + m, a: 1 });
      }
      this.unsupported(instance, `Color.${name}()`, line);
      return namedColor("white");
    }
    if (typeName === "ColorUtility") {
      if (name === "TryParseHtmlString") {
        const hex = stringify(args[0] ?? "");
        const ok = /^#?[0-9a-f]{6}$/i.test(hex.trim());
        assignOut(1, ok ? hexToColor(hex) : namedColor("white"));
        return ok;
      }
      if (name === "ToHtmlStringRGB" && isSim(args[0], "Color")) {
        return colorToHex(args[0] as SimValue).slice(1).toUpperCase();
      }
      this.unsupported(instance, `ColorUtility.${name}()`, line);
      return null;
    }
    if (typeName === "Vector3" || typeName === "Vector2") {
      const va = isSim(args[0]) ? args[0] as SimValue : null;
      const vb = isSim(args[1]) ? args[1] as SimValue : null;
      if (name === "Distance" && va && vb) {
        return Math.hypot((va.x as number) - (vb.x as number), (va.y as number) - (vb.y as number), (va.z as number) - (vb.z as number));
      }
      if (name === "Lerp" && va && vb) {
        const t = Math.min(1, Math.max(0, num(2)));
        const mix = (k: string) => (va[k] as number) + ((vb[k] as number) - (va[k] as number)) * t;
        return vec(mix("x"), mix("y"), mix("z"), typeName);
      }
      if (name === "Dot" && va && vb) {
        return (va.x as number) * (vb.x as number) + (va.y as number) * (vb.y as number) + (va.z as number) * (vb.z as number);
      }
      if (name === "Cross" && va && vb) {
        return vec(
          (va.y as number) * (vb.z as number) - (va.z as number) * (vb.y as number),
          (va.z as number) * (vb.x as number) - (va.x as number) * (vb.z as number),
          (va.x as number) * (vb.y as number) - (va.y as number) * (vb.x as number),
        );
      }
      if (name === "Scale" && va && vb) {
        return vec((va.x as number) * (vb.x as number), (va.y as number) * (vb.y as number), (va.z as number) * (vb.z as number), typeName);
      }
      if (name === "MoveTowards" && va && vb) {
        const d = Math.hypot((vb.x as number) - (va.x as number), (vb.y as number) - (va.y as number), (vb.z as number) - (va.z as number));
        const step = num(2);
        if (d <= step || d === 0) return vec(vb.x as number, vb.y as number, vb.z as number, typeName);
        const t = step / d;
        const mix = (k: string) => (va[k] as number) + ((vb[k] as number) - (va[k] as number)) * t;
        return vec(mix("x"), mix("y"), mix("z"), typeName);
      }
      this.unsupported(instance, `${typeName}.${name}()`, line);
      return vec();
    }
    if (typeName === "Quaternion") {
      if (name === "Euler") return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1, euler: [num(0), num(1), num(2)] });
      if (name === "AngleAxis" || name === "LookRotation" || name === "Slerp" || name === "Lerp") {
        this.unsupported(instance, `Quaternion.${name}() (rotation approchée identité)`, line);
        return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
      }
      this.unsupported(instance, `Quaternion.${name}()`, line);
      return simVal("Quaternion", { x: 0, y: 0, z: 0, w: 1 });
    }
    if (typeName === "Networking") {
      if (name === "IsOwner") return true;
      if (name === "IsMaster") return true;
      if (name === "SetOwner") { this.unsupported(instance, "Networking.SetOwner (propriété réseau)", line); return null; }
      if (name === "GetOwner") return simVal("Player", {});
      this.unsupported(instance, `Networking.${name}() (réseau VRChat)`, line);
      return null;
    }
    if (typeName === "GameObject") {
      if (name === "Find") {
        const found = this.host.findObjectByName(stringify(args[0] ?? ""));
        return found ? simVal("GameObject", { id: found.id, name: found.name }) : null;
      }
      this.unsupported(instance, `GameObject.${name}()`, line);
      return null;
    }
    if (typeName === "Object") {
      this.unsupported(instance, `Object.${name}() (Instantiate/Destroy non simulés)`, line);
      return null;
    }
    if (typeName === "Input") {
      this.unsupported(instance, `Input.${name}() (entrées non simulées : renvoie false/0)`, line);
      return name.startsWith("GetAxis") ? 0 : false;
    }
    if (typeName === "int" || typeName === "float" || typeName === "double" || typeName === "long") {
      if (name === "Parse") return Number(stringify(args[0] ?? "")) || 0;
      if (name === "TryParse") {
        const parsed = Number(stringify(args[0] ?? ""));
        assignOut(1, Number.isNaN(parsed) ? 0 : parsed);
        return !Number.isNaN(parsed);
      }
      this.unsupported(instance, `${typeName}.${name}()`, line);
      return 0;
    }
    if (typeName === "string" || typeName === "String") {
      if (name === "Format") {
        let out = stringify(args[0] ?? "");
        args.slice(1).forEach((a, i) => { out = out.split(`{${i}}`).join(stringify(a)); });
        return out;
      }
      if (name === "IsNullOrEmpty") return stringify(args[0] ?? "").length === 0;
      if (name === "Join") return (Array.isArray(args[1]) ? args[1] : []).map(stringify).join(stringify(args[0] ?? ""));
      this.unsupported(instance, `string.${name}()`, line);
      return "";
    }
    if (typeName === "Convert") {
      if (name.startsWith("ToInt")) return Math.trunc(Number(args[0]) || 0);
      if (name.startsWith("ToSingle") || name.startsWith("ToDouble")) return Number(args[0]) || 0;
      if (name === "ToString") return stringify(args[0] ?? "");
      if (name === "ToBoolean") return truthy(args[0] ?? null);
      this.unsupported(instance, `Convert.${name}()`, line);
      return null;
    }
    this.unsupported(instance, `${typeName}.${name}()`, line);
    return null;
  }
}
