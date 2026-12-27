// Test des définitions de types Udon# pour le C# direct (pendant C# de
// vscode/udon.d.ts) :
//
//   bun client/test-udon-csharp.ts
//
// Source unique de vérité : vscode/udon.d.ts. scripts/generate-udon-types.mjs
// en dérive vscode/UdonSharp.cs (stubs C# lisibles, lecture seule dans le
// clone sous types/UdonSharp.cs, jamais synchronisés ni exportés),
// client/src/udonCatalog.generated.ts (aide de l'onglet Scripts) et les
// copies embarquées du clone (UDON_CSHARP_LIB / UDON_CSHARP_CATALOG).
// Vérifie : génération à jour, couverture du catalogue, signatures C#
// réelles (out/ref, opérateurs, attributs), stubLine exacts (F12),
// contrôle conservateur des noms (script valide = zéro diagnostic,
// vraie erreur = signalée), complétion/hover/signature/définition,
// providers Monaco du clone et exclusion sync/export des stubs.
// Limite honnête : pas de compilateur C# dans le navigateur, la
// compilation Udon finale reste dans Unity + SDK Worlds.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UDON_CATALOG } from "./src/udonCatalog.generated";
import {
  checkCSharp, getCompletions, getHover, getSignatureHelp, resolveDefinition,
} from "./src/udonAssist";
import { CS_TEMPLATE, compileScript, type ScriptAsset } from "./src/udon";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(rootDir, rel), "utf8");
const stubs = read("vscode/UdonSharp.cs");
const stubLines = stubs.split("\n");
const cloneHtml = read("vscode/index.html");
const dts = read("vscode/udon.d.ts");

// ---- Génération à jour (source unique, zéro divergence TS/C#) ----
{
  let out = "";
  let code = 0;
  try {
    out = execFileSync("node", ["scripts/generate-udon-types.mjs", "--check"], {
      cwd: rootDir, encoding: "utf8",
    });
  } catch (err) {
    code = 1;
    out = String((err as { stdout?: string }).stdout ?? err);
  }
  check("générateur à jour (--check)", code === 0, out.trim().split("\n").join(" | "));
  check("copies embarquées du clone présentes",
    cloneHtml.includes("UDON_CSHARP_LIB") && cloneHtml.includes("UDON_CSHARP_CATALOG"));
}

// ---- Couverture du catalogue ----
{
  check("catalogue complet (~200 types, ~1600 membres)",
    UDON_CATALOG.length >= 200
    && UDON_CATALOG.reduce((n, t) => n + t.members.length, 0) >= 1600,
    `${UDON_CATALOG.length} types, ${UDON_CATALOG.reduce((n, t) => n + t.members.length, 0)} membres`);
  const names = new Set(UDON_CATALOG.map((t) => t.name));
  for (const required of [
    "UdonSharpBehaviour", "UdonBehaviour", "GameObject", "Transform", "Debug",
    "Networking", "VRCPlayerApi", "DataList", "DataDictionary", "VRCJson",
    "Color", "Vector3", "Quaternion", "Random", "Mathf", "Physics",
    "TextMeshProUGUI", "VRCUnityVideoPlayer", "PlayerData",
    "UdonSynced", "FieldChangeCallback", "UdonBehaviourSyncMode",
  ]) {
    check(`type ${required} au catalogue C#`, names.has(required));
  }
  // Chaque déclaration nommée de udon.d.ts est au catalogue (hors alias
  // primitifs type X = number et UnityObject -> Object documenté).
  const declared = [...dts.matchAll(/^declare (?:abstract )?(?:class|interface|enum|namespace) (\w+)/gm)]
    .map((m) => m[1] as string);
  const missing = declared.filter((name) => !names.has(name) && name !== "UnityObject");
  check("toutes les déclarations udon.d.ts couvertes côté C#",
    missing.length === 0, missing.slice(0, 8).join(", "));
}

// ---- Stubs C# : namespaces, attributs, signatures réelles ----
{
  for (const fragment of [
    "namespace UdonSharp",
    "public abstract class UdonSharpBehaviour : MonoBehaviour",
    "namespace VRC.SDKBase",
    "namespace VRC.Udon",
    "class UdonSyncedAttribute",
    "class FieldChangeCallbackAttribute",
    "UdonSyncMode",
    "public static void Log(object message",
    "out RaycastHit hitInfo",
    "out DataToken",
    "ref Vector3 currentVelocity",
    "public static Vector3 operator +",
    "public virtual void Interact()",
    "jamais synchronisé comme script utilisateur, jamais exporté",
  ]) {
    check(`stubs contiennent « ${fragment} »`, stubs.includes(fragment));
  }
  check("en-tête : ne pas ajouter à Unity, pas de compilateur navigateur",
    /ne pas ajouter|n'ajoute pas|pas ajouter/i.test(stubs.slice(0, 3000))
    && stubs.slice(0, 3000).includes("Unity"));
}

// ---- stubLine : F12 pointe sur la vraie ligne ----
{
  let bad = 0;
  let checked = 0;
  for (const type of UDON_CATALOG) {
    if (type.stubLine) {
      checked += 1;
      const line = stubLines[type.stubLine - 1] ?? "";
      if (!line.includes(type.stubName ?? type.name)) bad += 1;
    }
    for (const member of type.members) {
      if (!member.stubLine) continue;
      checked += 1;
      const line = stubLines[member.stubLine - 1] ?? "";
      if (!line.includes(member.name)) bad += 1;
    }
  }
  check("stubLine exacts (types + membres)", bad === 0 && checked > 1500,
    `${checked} lignes vérifiées, ${bad} fausses`);
}

// ---- Script C# de référence : zéro diagnostic ----
const REFERENCE_CS = `using UdonSharp;
using UnityEngine;
using VRC.SDKBase;
using VRC.Udon;
using VRC.SDK3.Data;
using TMPro;

[UdonBehaviourSyncMode(BehaviourSyncMode.Manual)]
public class ReferenceReseau : UdonSharpBehaviour
{
    [UdonSynced, FieldChangeCallback(nameof(IsOn))]
    private bool _isOn;
    public bool IsOn
    {
        get => _isOn;
        set { _isOn = value; Refresh(); }
    }
    public TextMeshProUGUI label;
    public Transform target;
    private DataList _list = new DataList();
    private DataDictionary _dict = new DataDictionary();

    void Start()
    {
        InteractionText = "Basculer";
        var player = Networking.LocalPlayer;
        string message = $"Joueur {player.displayName} prêt";
        Debug.Log(message + " (" + message.Length + ")");
        _dict.SetValue("compteur", new DataToken(3));
        if (_dict.TryGetValue("compteur", out DataToken token))
        {
            Debug.Log("Compteur : " + token.Int);
        }
        Vector3 pos = Vector3.Lerp(Vector3.zero, Vector3.up * 2f, 0.5f);
        transform.position = pos + Vector3.zero;
        if (Input.GetKeyDown(KeyCode.Space)) Interact();
        SendCustomEventDelayedSeconds(nameof(Reset), 2f);
        if (Physics.Raycast(transform.position, Vector3.forward, out RaycastHit hit, 10f))
        {
            Debug.Log(hit.collider.name);
        }
        var rend = GetComponent<MeshRenderer>();
        rend.material.color = Color.yellow;
        Networking.SetOwner(player, gameObject);
        RequestSerialization();
        var tracking = VRCPlayerApi.TrackingDataType.Head;
        Debug.Log(tracking.ToString());
    }

    public override void Interact()
    {
        IsOn = !IsOn;
    }

    public void Reset()
    {
        transform.rotation = Quaternion.identity;
    }

    private void Refresh()
    {
        if (label != null)
        {
            label.text = IsOn ? "ON" : "OFF";
            label.color = IsOn ? Color.green : Color.red;
        }
    }

    public override void OnDeserialization()
    {
        Refresh();
    }
}
`;
{
  const issues = checkCSharp(REFERENCE_CS);
  check("script C# de référence riche : zéro diagnostic", issues.length === 0,
    issues.map((i) => `L${i.line} ${i.message}`).join(" | "));
  check("template Udon# direct : zéro diagnostic",
    checkCSharp(CS_TEMPLATE).length === 0,
    checkCSharp(CS_TEMPLATE).map((i) => i.message).join(" | "));
  const broken = `using UdonSharp;
using UnityEngine;
public class Casse : UdonSharpBehaviour
{
    [UdonSyncd]
    public TypeInconnu champ;
    void Start()
    {
        Debug.Logg("x");
        var p = Networking.LocalPlayerr;
        var y = new AutreInconnu();
    }
}
`;
  const brokenIssues = checkCSharp(broken);
  check("vraies erreurs signalées (attribut/type/membres inconnus)",
    brokenIssues.length >= 4
    && brokenIssues.some((i) => i.message.includes("UdonSyncd"))
    && brokenIssues.some((i) => i.message.includes("TypeInconnu"))
    && brokenIssues.some((i) => i.message.includes("Logg")),
    brokenIssues.map((i) => i.message).join(" | "));
  // validateUdonSharp remonte en avertissements non bloquants.
  const compiled = compileScript({
    id: "x", name: "Casse", language: "udonsharp", source: broken,
  } satisfies ScriptAsset);
  check("validation export : avertissements, jamais bloquant",
    compiled.ok && compiled.issues.some((i) => i.level === "warning"));
}

// ---- Complétion / hover / signature / définition (onglet Scripts) ----
{
  const at = (src: string, marker: string) => src.indexOf(marker) + marker.length;
  const debugSrc = "public class A : UdonSharpBehaviour { void Start() { Debug. } }";
  const debugItems = getCompletions(debugSrc, at(debugSrc, "Debug."), "udonsharp").items
    .map((i) => i.label);
  check("complétion Debug. (Log, LogWarning, LogError…)",
    ["Log", "LogWarning", "LogError", "DrawLine"].every((m) => debugItems.includes(m)),
    debugItems.join(", "));
  const netSrc = "public class A : UdonSharpBehaviour { void Start() { var p = Networking.Loc } }";
  const netItems = getCompletions(netSrc, at(netSrc, "Networking.Loc"), "udonsharp").items
    .map((i) => i.label);
  check("complétion Networking.Loc -> LocalPlayer", netItems[0] === "LocalPlayer",
    netItems.slice(0, 4).join(", "));
  const attrSrc = "[Udon\npublic class A : UdonSharpBehaviour { }";
  const attrItems = getCompletions(attrSrc, at(attrSrc, "[Udon"), "udonsharp").items
    .map((i) => i.label);
  check("complétion attribut [Udon…]",
    attrItems.includes("UdonSynced") && attrItems.includes("UdonBehaviourSyncMode"),
    attrItems.join(", "));
  const classSrc = "public class A : UdonSharpBehaviour {\n  Inter\n}";
  const classItems = getCompletions(classSrc, at(classSrc, "Inter"), "udonsharp").items;
  check("squelette d'événement Interact proposé",
    classItems.some((i) => i.insertText.includes("override void Interact()")),
    classItems.map((i) => i.label).join(", "));

  const hoverSrc = "public class A : UdonSharpBehaviour { void Start() { Debug.Log(\"x\"); } }";
  const hover = getHover(hoverSrc, at(hoverSrc, "Debug.Log") - 1, "udonsharp");
  check("hover Debug.Log (signature + namespace)",
    hover?.signature.includes("void Log(object message") === true
    && hover.namespace === "UnityEngine",
    hover ? `${hover.signature} [${hover.namespace}]` : "null");
  const sigSrc = "public class A : UdonSharpBehaviour { void Start() { Debug.Log( } }";
  const sig = getSignatureHelp(sigSrc, at(sigSrc, "Debug.Log("), "udonsharp");
  check("aide de signature Debug.Log(",
    sig?.params[0]?.includes("object message") === true && sig.activeParam === 0,
    sig ? sig.params.join(", ") : "null");
  const defType = resolveDefinition(hoverSrc, at(hoverSrc, "UdonSharpBehaviour") - 1, "udonsharp");
  check("F12 UdonSharpBehaviour -> ligne des stubs",
    defType !== null
    && (stubLines[defType.stubLine - 1] ?? "").includes("class UdonSharpBehaviour"),
    defType ? `ligne ${defType.stubLine}` : "null");
  const defLog = resolveDefinition(hoverSrc, at(hoverSrc, "Debug.Log") - 1, "udonsharp");
  check("F12 Debug.Log -> ligne des stubs",
    defLog !== null
    && (stubLines[defLog.stubLine - 1] ?? "").includes("void Log("),
    defLog ? `ligne ${defLog.stubLine}` : "null");
}

// ---- Clone VS Code : providers + fichier virtuel + exclusions ----
{
  for (const fragment of [
    "types/UdonSharp.cs",
    "registerCompletionItemProvider('csharp'",
    "registerHoverProvider('csharp'",
    "registerSignatureHelpProvider('csharp'",
    "registerDefinitionProvider('csharp'",
    "udon-csharp",
  ]) {
    check(`clone : « ${fragment} »`, cloneHtml.includes(fragment));
  }
  // Les stubs ne sont ni synchronisés ni exportés : seuls Assets/Scripts
  // directs voyagent, types/ est virtuel lecture seule.
  const vscodeSync = read("client/src/vscodeSync.ts");
  check("sync clone : types/ jamais importé comme script",
    !vscodeSync.includes("UdonSharp.cs") || vscodeSync.includes("types/"));
  const projectZip = read("client/src/projectZip.ts");
  check("export zip : aucun UdonSharp.cs / types/",
    !projectZip.includes("UdonSharp.cs"));
}

console.log(failed ? "\nÉCHECS présents." : "\nTous les contrôles définitions C# passent.");
process.exit(failed ? 1 : 0);
