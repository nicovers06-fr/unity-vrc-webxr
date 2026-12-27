// Test des déclarations de types TypeScript des APIs Udon# / Unity /
// VRChat (vscode/udon.d.ts) :
//
//   bun client/test-udon-types.ts
//
// Vérifie, avec le vrai compilateur TypeScript et les mêmes options que
// le clone de VS Code en workspace VRChat (strict, champs Inspector sans
// initialiseur, références nullables, décorateurs @UdonSynced) :
// - la copie embarquée dans vscode/index.html (UDON_TYPES_LIB, chargée
//   dans Monaco comme fichier virtuel lecture seule types/udon.d.ts)
//   est identique au fichier canonique
//   vscode/udon.d.ts ;
// - le script exact du template InteractExample (celui de la capture :
//   UdonSharpBehaviour, int, GameObject, Color, Debug.Log) ne produit
//   AUCUN diagnostic — plus aucun soulignement rouge ;
// - un script Networking / VRCPlayerApi / Vector3 / Time / Mathf /
//   DataList / @UdonSynced non plus, et le convertisseur TS -> Udon#
//   l'accepte avec les using générés ;
// - une vraie erreur utilisateur (identifiant inconnu, mauvais type)
//   produit toujours des diagnostics : rien n'est désactivé en douce.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { compileTypeScript, TS_TEMPLATE, type ScriptAsset } from "./src/udon";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dtsPath = path.join(rootDir, "vscode", "udon.d.ts");
const dts = readFileSync(dtsPath, "utf8");
const cloneHtml = readFileSync(path.join(rootDir, "vscode", "index.html"), "utf8");

// Copie embarquée identique au fichier canonique.
const embeddedMatch = /var UDON_TYPES_LIB = `\n([\s\S]*?)\n`;/.exec(cloneHtml);
check("UDON_TYPES_LIB présent dans le clone", embeddedMatch !== null);
check(
  "copie embarquée identique à vscode/udon.d.ts",
  embeddedMatch?.[1] === dts.replace(/\n$/, ""),
);
check(
  "déclarations ouvertes comme vrai modèle Monaco lecture seule (types/udon.d.ts)",
  cloneHtml.includes("var UDON_TYPES_PATH = 'types/udon.d.ts';")
    && cloneHtml.includes("getOrCreateModel(UDON_TYPES_PATH)")
    // extraLib seulement pour le worker JavaScript : côté TypeScript le
    // modèle suffit, sinon chaque déclaration serait doublée.
    && cloneHtml.includes("addTypeLib(udonTypesContent(), 'file:///types/udon.d.ts', false, true)"),
);
check(
  "« Atteindre la définition » : opener Monaco + retour Alt+←",
  cloneHtml.includes("monaco.editor.registerEditorOpener({")
    && cloneHtml.includes("function registerDefinitionOpener()")
    && cloneHtml.includes("monaco.KeyMod.Alt | monaco.KeyCode.LeftArrow, navigateBack"),
);
check(
  "options du dialecte limitées au workspace VRChat",
  cloneHtml.includes("function isUdonWorkspace()")
    && cloneHtml.includes("options.strictPropertyInitialization = false")
    && cloneHtml.includes("options.experimentalDecorators = true"),
);
for (const name of [
  "UdonSharpBehaviour", "UdonBehaviour", "GameObject", "Transform",
  "Vector3", "Quaternion", "Color", "Debug", "Time", "Mathf", "Random",
  "Input", "Physics", "RaycastHit", "Collider", "Rigidbody", "Renderer",
  "Material", "AudioSource", "Animator", "Networking", "VRCPlayerApi",
  "VRCUrl", "DataToken", "DataList", "DataDictionary", "VRCJson",
  "TextMeshProUGUI", "VRCPickup", "VRCStation",
]) {
  check(`déclaration ${name}`, new RegExp(`declare (class|enum|function|type) ${name}\\b`).test(dts));
}
check("alias primitifs int/float/bool",
  dts.includes("declare type int = number;")
  && dts.includes("declare type float = number;")
  && dts.includes("declare type bool = boolean;"));
check("décorateur @UdonSynced déclaré", dts.includes("declare function UdonSynced"));

// Scripts types : zéro diagnostic attendu.
const networkScript = `export class NetworkExample extends UdonSharpBehaviour {
  @UdonSynced
  public isOn: bool = false;
  public label: TextMeshProUGUI;
  public speed: float = 1.5;
  public home: Transform;
  public data: DataList;
  public url: VRCUrl;
  public player: VRCPlayerApi;

  Start(): void {
    this.data = new DataList();
    this.data.Add("bonjour");
    this.data.Add(42);
    const dict: DataDictionary = new DataDictionary();
    dict.SetValue("compteur", this.data.Count);
    const token: DataToken = dict.TryGetValue("compteur", TokenType.Int);
    Debug.Log(token.Int);
    this.player = Networking.LocalPlayer;
    Debug.Log(this.player.displayName);
  }

  Update(): void {
    const t: float = Time.deltaTime * this.speed;
    this.transform.position = Vector3.Lerp(this.transform.position, this.home.position, t);
    this.transform.Rotate(new Vector3(0, Mathf.Clamp(Time.time, 0, 10), 0));
    if (Input.GetKeyDown(KeyCode.Space)) {
      this.SendCustomEventDelayedSeconds("Reset", 2.0);
    }
  }

  Interact(): void {
    Networking.SetOwner(Networking.LocalPlayer, this.gameObject);
    this.isOn = !this.isOn;
    this.RequestSerialization();
    this.label.text = this.isOn ? "Allumé" : "Éteint";
    this.label.color = this.isOn ? Color.yellow : Color.gray;
  }

  OnPlayerJoined(player: VRCPlayerApi): void {
    Debug.Log(player.displayName + " " + Vector3.Distance(player.GetPosition(), this.transform.position));
    if (Networking.IsOwner(this.gameObject)) {
      this.RequestSerialization();
    }
  }

  OnDeserialization(): void {
    this.gameObject.SetActive(this.isOn);
  }

  Reset(): void {
    this.transform.position = Vector3.zero;
    this.transform.rotation = Quaternion.identity;
  }
}
`;

const brokenScript = `export class Broken extends UdonSharpBehaviour {
  public count: int = "pas un nombre";
  Start(): void {
    Debug.Log(identifiantInconnu);
    this.methodeQuiNexistePas();
  }
}
`;

function diagnosticsFor(fileName: string, source: string): ts.Diagnostic[] {
  const dir = mkdtempSync(path.join(tmpdir(), "udon-types-"));
  const filePath = path.join(dir, fileName);
  writeFileSync(filePath, source);
  const program = ts.createProgram([dtsPath, filePath], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    strict: true,
    strictPropertyInitialization: false,
    strictNullChecks: false,
    experimentalDecorators: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  });
  return [...program.getSemanticDiagnostics(), ...program.getSyntacticDiagnostics()]
    .filter((d) => d.file?.fileName === filePath);
}

function describe(diagnostics: ts.Diagnostic[]): string {
  return diagnostics
    .map((d) => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`)
    .join(" ; ");
}

const templateDiagnostics = diagnosticsFor("InteractExample.ts", TS_TEMPLATE);
check(
  "InteractExample (capture) : zéro diagnostic",
  templateDiagnostics.length === 0,
  describe(templateDiagnostics),
);

const networkDiagnostics = diagnosticsFor("NetworkExample.ts", networkScript);
check(
  "Networking/VRCPlayerApi/Vector3/Time/Mathf/DataList : zéro diagnostic",
  networkDiagnostics.length === 0,
  describe(networkDiagnostics),
);

const brokenDiagnostics = diagnosticsFor("Broken.ts", brokenScript);
check(
  "vraie erreur utilisateur : diagnostics toujours présents",
  brokenDiagnostics.some((d) => d.code === 2304)
    && brokenDiagnostics.some((d) => d.code === 2322)
    && brokenDiagnostics.some((d) => d.code === 2339),
  describe(brokenDiagnostics),
);

// Le convertisseur accepte les mêmes types que les déclarations.
const asset: ScriptAsset = {
  id: "test-network", name: "NetworkExample",
  language: "typescript", source: networkScript,
};
const compiled = compileTypeScript(asset);
check(
  "convertisseur TS -> Udon# : script réseau accepté",
  compiled.ok && compiled.csharp !== null,
  compiled.issues.map((i) => `ligne ${i.line} : ${i.message}`).join(" ; "),
);
check(
  "using générés pour Data Containers et TextMeshPro",
  (compiled.csharp ?? "").includes("using VRC.SDK3.Data;")
    && (compiled.csharp ?? "").includes("using TMPro;")
    && (compiled.csharp ?? "").includes("[UdonSynced]"),
);
const templateCompiled = compileTypeScript({
  id: "test-template", name: "InteractExample",
  language: "typescript", source: TS_TEMPLATE,
});
check(
  "convertisseur : template sans using superflu",
  templateCompiled.ok
    && !(templateCompiled.csharp ?? "").includes("VRC.SDK3.Data")
    && !(templateCompiled.csharp ?? "").includes("TMPro"),
);

if (failed) {
  console.error("Échecs des déclarations de types Udon#.");
  process.exit(1);
}
console.log("Déclarations de types Udon# : tous les contrôles passent.");
