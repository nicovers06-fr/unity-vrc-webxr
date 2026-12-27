// Test de la coloration syntaxique TypeScript / Udon# :
//
//   bun client/test-highlight.ts
//
// Vérifie l'invariant d'alignement (concaténation des jetons = source
// exacte) et la classification des constructions des deux langages :
// mots-clés, contrôle, types, classes, méthodes, propriétés, chaînes
// (dont interpolées), nombres, commentaires, @UdonSynced / [UdonSynced].
import { tokenizeScriptSyntax, type ScriptTokenKind } from "./src/highlight";
import { CS_TEMPLATE, TS_TEMPLATE, type ScriptLanguage } from "./src/udon";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const kindOf = (source: string, language: ScriptLanguage, text: string): ScriptTokenKind | null =>
  tokenizeScriptSyntax(source, language).find((t) => t.text === text)?.kind ?? null;

const expectKind = (
  label: string,
  source: string,
  language: ScriptLanguage,
  text: string,
  kind: ScriptTokenKind,
) => check(`${label} : « ${text} » = ${kind}`, kindOf(source, language, text) === kind,
  `reçu ${kindOf(source, language, text)}`);

// 1. Invariant d'alignement sur les templates et des cas limites.
const roundTrips: [string, ScriptLanguage][] = [
  [TS_TEMPLATE, "typescript"],
  [CS_TEMPLATE, "udonsharp"],
  ["", "typescript"],
  ["\n\n  \t\n", "udonsharp"],
  ["const s = `a ${this.x + `imbriqué ${1}`} b`; // fin", "typescript"],
  ['string s = $"score {score} / {max}";', "udonsharp"],
  ['string v = @"C:\\chemin\\""guillemet""";', "udonsharp"],
  ["/* bloc\n   multi */ int x = 0xFF; // ligne", "udonsharp"],
  ["let r = /a\\/b[\\/]/gi; let q = a / b / 2;", "typescript"],
  ["string brut = \"\"\"texte \"avec\" guillemets\"\"\";", "udonsharp"],
  ["char c = '\\''; float f = .5f;", "udonsharp"],
  ["#region Zone\nint x;\n#endregion", "udonsharp"],
  ["const inacheve = \"sans fin", "typescript"],
];
for (const [source, language] of roundTrips) {
  const joined = tokenizeScriptSyntax(source, language).map((t) => t.text).join("");
  check(`round-trip ${language} ${JSON.stringify(source.slice(0, 28))}`, joined === source);
}

// 2. TypeScript : le template et les constructions du sous-ensemble.
expectKind("TS", TS_TEMPLATE, "typescript", "export", "keyword");
expectKind("TS", TS_TEMPLATE, "typescript", "class", "keyword");
expectKind("TS", TS_TEMPLATE, "typescript", "InteractExample", "type");
expectKind("TS", TS_TEMPLATE, "typescript", "extends", "keyword");
expectKind("TS", TS_TEMPLATE, "typescript", "UdonSharpBehaviour", "type");
expectKind("TS", TS_TEMPLATE, "typescript", "public", "keyword");
expectKind("TS", TS_TEMPLATE, "typescript", "clickCount", "property");
expectKind("TS", TS_TEMPLATE, "typescript", "int", "primitive");
expectKind("TS", TS_TEMPLATE, "typescript", "GameObject", "type");
expectKind("TS", TS_TEMPLATE, "typescript", "Color", "type");
expectKind("TS", TS_TEMPLATE, "typescript", "Start", "method");
expectKind("TS", TS_TEMPLATE, "typescript", "void", "primitive");
expectKind("TS", TS_TEMPLATE, "typescript", "Debug", "type");
expectKind("TS", TS_TEMPLATE, "typescript", "Log", "method");
expectKind("TS", TS_TEMPLATE, "typescript", "Interact", "method");
expectKind("TS", TS_TEMPLATE, "typescript", "this", "constant");
expectKind("TS", TS_TEMPLATE, "typescript", "if", "control");
expectKind("TS", TS_TEMPLATE, "typescript", "null", "constant");
expectKind("TS", TS_TEMPLATE, "typescript", "SetActive", "method");
expectKind("TS", TS_TEMPLATE, "typescript", "0", "number");
check("TS : chaîne du template colorée",
  tokenizeScriptSyntax(TS_TEMPLATE, "typescript").some(
    (t) => t.kind === "string" && t.text.includes("InteractExample prêt")));
check("TS : commentaire du template coloré",
  tokenizeScriptSyntax(TS_TEMPLATE, "typescript").some(
    (t) => t.kind === "comment" && t.text.startsWith("// Script TypeScript")));
expectKind("TS décorateur", "@UdonSynced\npublic score: int = 0;", "typescript", "@UdonSynced", "decorator");
expectKind("TS template literal", "Debug.Log(`score ${this.score}`);", "typescript", "score", "property");
check("TS : interpolation ${ } en ponctuation",
  tokenizeScriptSyntax("Debug.Log(`score ${this.score}`);", "typescript")
    .some((t) => t.kind === "punctuation" && t.text === "${"));
expectKind("TS regex", "let r = /ab+c/gi;", "typescript", "/ab+c/gi", "regexp");
expectKind("TS division", "let q = total / count;", "typescript", "/", "operator");
expectKind("TS champ privé", "this.#compteur = 1;", "typescript", "#compteur", "variable");

// 3. Udon# (C#) : le template et les constructions du SDK.
expectKind("CS", CS_TEMPLATE, "udonsharp", "using", "keyword");
expectKind("CS", CS_TEMPLATE, "udonsharp", "UdonSharp", "namespace");
expectKind("CS", CS_TEMPLATE, "udonsharp", "UnityEngine", "namespace");
expectKind("CS", CS_TEMPLATE, "udonsharp", "VRC", "namespace");
expectKind("CS", CS_TEMPLATE, "udonsharp", "SDKBase", "namespace");
expectKind("CS", CS_TEMPLATE, "udonsharp", "public", "keyword");
expectKind("CS", CS_TEMPLATE, "udonsharp", "class", "keyword");
expectKind("CS", CS_TEMPLATE, "udonsharp", "InteractExampleDirect", "type");
expectKind("CS", CS_TEMPLATE, "udonsharp", "UdonSharpBehaviour", "type");
expectKind("CS", CS_TEMPLATE, "udonsharp", "int", "primitive");
expectKind("CS", CS_TEMPLATE, "udonsharp", "clickCount", "variable");
expectKind("CS", CS_TEMPLATE, "udonsharp", "GameObject", "type");
expectKind("CS", CS_TEMPLATE, "udonsharp", "target", "variable");
expectKind("CS", CS_TEMPLATE, "udonsharp", "void", "primitive");
expectKind("CS", CS_TEMPLATE, "udonsharp", "Start", "method");
expectKind("CS", CS_TEMPLATE, "udonsharp", "override", "keyword");
expectKind("CS", CS_TEMPLATE, "udonsharp", "Interact", "method");
expectKind("CS", CS_TEMPLATE, "udonsharp", "if", "control");
expectKind("CS", CS_TEMPLATE, "udonsharp", "null", "constant");
expectKind("CS", CS_TEMPLATE, "udonsharp", "SetActive", "method");
expectKind("CS attribut", "[UdonSynced] public int score;", "udonsharp", "[UdonSynced", "decorator");
expectKind("CS attribut args", '[Header("Score")] public int score;', "udonsharp", "[Header", "decorator");
check("CS : chaîne dans l'attribut colorée",
  tokenizeScriptSyntax('[Header("Score")] public int score;', "udonsharp")
    .some((t) => t.kind === "string" && t.text === '"Score"'));
expectKind("CS index tableau", "int v = scores[index];", "udonsharp", "index", "variable");
expectKind("CS type tableau", "public int[] scores;", "udonsharp", "scores", "variable");
expectKind("CS Vector3", "Vector3 pos = new Vector3(0f, 1.5f, -2f);", "udonsharp", "Vector3", "type");
expectKind("CS nombre float", "float f = 1.5f;", "udonsharp", "1.5f", "number");
expectKind("CS propriété", "transform.position = Vector3.zero;", "udonsharp", "position", "property");
expectKind("CS interpolation", 'Debug.Log($"score {score}");', "udonsharp", "score", "variable");
expectKind("CS préprocesseur", "#region Zone\nint x;", "udonsharp", "#region Zone", "preprocessor");
expectKind("CS paramètre typé", "void OnPlayerJoined(VRCPlayerApi player) { }", "udonsharp", "VRCPlayerApi", "type");
expectKind("CS paramètre nom", "void OnPlayerJoined(VRCPlayerApi player) { }", "udonsharp", "player", "variable");

if (failed) {
  console.error("Échecs de coloration syntaxique.");
  process.exit(1);
}
console.log("Coloration syntaxique TS + Udon# : tous les contrôles passent.");
