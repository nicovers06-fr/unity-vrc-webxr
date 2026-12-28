// Test du protocole d'aller-retour éditeur <-> clone VS Code :
//
//   bun client/test-vscode-sync.ts
//
// Vérifie la réconciliation des scripts (modification, création,
// renommage avec classe renommée, suppression, collision de noms), la
// validation des sessions relues depuis localStorage, et l'élagage des
// sessions (une session dirty — modifications du clone non appliquées —
// n'est jamais jetée).
import {
  readVsCodeSessions, reconcileVsCodeScripts, reconcileVsCodeShaders,
  sanitizeVsCodeSession, sanitizeVsCodeShaderFile,
  scriptToVsCodeFile, shaderToVsCodeFile, vscodeContextKey, writeVsCodeSession,
  type VsCodeScriptFile, type VsCodeSession, type VsCodeShaderFile,
} from "./src/vscodeSync";
import { customShaderTemplate, type CustomShaderAsset } from "./src/shaders";
import type { ScriptAsset } from "./src/udon";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const tsScript: ScriptAsset = {
  id: "script-1", name: "Bouton", language: "typescript",
  source: "export class Bouton extends UdonSharpBehaviour {\n}\n",
};
const csScript: ScriptAsset = {
  id: "script-2", name: "Porte", language: "udonsharp",
  source: "public class Porte : UdonSharpBehaviour { }\n",
};

// Chemins et contextes.
check("chemin .ts", scriptToVsCodeFile(tsScript).path === "Assets/Scripts/Bouton.ts");
check("chemin .cs", scriptToVsCodeFile(csScript).path === "Assets/Scripts/Porte.cs");
check("contexte solo", vscodeContextKey(null, "MaMap") === "solo:MaMap");
check("contexte room", vscodeContextKey("MAP-ABCD-1234", "MaMap") === "room:MAP-ABCD-1234");

// Modification dans le clone.
{
  const incoming: VsCodeScriptFile[] = [
    { ...scriptToVsCodeFile(tsScript), source: "// modifié dans VSCode\n" + tsScript.source },
    scriptToVsCodeFile(csScript),
  ];
  const result = reconcileVsCodeScripts([tsScript, csScript], incoming);
  check("modification détectée", result.changed.join() === "Bouton" && result.added.length === 0 && result.removed.length === 0);
  check("source mise à jour", result.scripts[0]?.source.startsWith("// modifié dans VSCode"));
  check("script inchangé conservé tel quel", result.scripts[1] === csScript);
}

// Aucun changement : réconciliation identité.
{
  const result = reconcileVsCodeScripts(
    [tsScript, csScript],
    [scriptToVsCodeFile(tsScript), scriptToVsCodeFile(csScript)],
  );
  check("sans changement", result.changed.length + result.added.length + result.removed.length === 0);
}

// Création d'un fichier dans le clone.
{
  const incoming = [
    scriptToVsCodeFile(tsScript),
    { id: "vscode:Assets/Scripts/Nouveau.ts", name: "Nouveau", language: "typescript" as const, path: "Assets/Scripts/Nouveau.ts", source: "export class Nouveau extends UdonSharpBehaviour {}\n" },
  ];
  const result = reconcileVsCodeScripts([tsScript], incoming);
  check("création détectée", result.added.join() === "Nouveau" && result.scripts.length === 2);
}

// Collision de noms à la création (Foo.ts créé alors que Foo.cs existe).
{
  const incoming = [
    scriptToVsCodeFile(csScript),
    { id: "vscode:Assets/Scripts/Porte.ts", name: "Porte", language: "typescript" as const, path: "Assets/Scripts/Porte.ts", source: "export class Porte extends UdonSharpBehaviour {}\n" },
  ];
  const result = reconcileVsCodeScripts([csScript], incoming);
  check("collision suffixée", result.added.join() === "Porte2" && result.scripts[1]?.name === "Porte2");
}

// Renommage de fichier dans le clone : id conservé, classe renommée.
{
  const incoming: VsCodeScriptFile[] = [
    { id: "script-1", name: "GrandBouton", language: "typescript", path: "Assets/Scripts/GrandBouton.ts", source: tsScript.source },
  ];
  const result = reconcileVsCodeScripts([tsScript], incoming);
  check("renommage détecté", result.changed.join() === "GrandBouton" && result.removed.length === 0);
  check("classe renommée dans la source",
    result.scripts[0]?.source.includes("export class GrandBouton") === true);
  check("id conservé (attachements préservés)", result.scripts[0]?.id === "script-1");
}

// Suppression dans le clone.
{
  const result = reconcileVsCodeScripts([tsScript, csScript], [scriptToVsCodeFile(tsScript)]);
  check("suppression détectée", result.removed.join() === "Porte" && result.scripts.length === 1);
}

// Validation d'une session relue (données localStorage non fiables).
{
  const session = sanitizeVsCodeSession({
    sessionId: "abc", contextKey: "solo:MaMap", projectName: "MaMap",
    contextLabel: "Projet solo", updatedBy: "vscode", dirty: true, updatedAt: 42,
    scripts: [
      { id: "s1", path: "Assets/Scripts/Bouton.ts", source: "code" },
      { id: "s2", path: "Assets/Scripts/mon script.cs", source: "code" },
      { id: "s3", path: "../etc/passwd.ts", source: "hors dossier" },
      { id: "s4", path: "Assets/Scripts/Bouton.ts", source: "doublon" },
      { path: "Assets/Scripts/SansId.cs", source: "code" },
      "nimporte quoi",
    ],
  });
  check("session validée", session !== null && session.dirty && session.updatedBy === "vscode");
  check("scripts filtrés/normalisés",
    session?.scripts.map((s) => s.path).join(",")
      === "Assets/Scripts/Bouton.ts,Assets/Scripts/monscript.cs,Assets/Scripts/SansId.cs",
    session?.scripts.map((s) => s.path).join(","));
  check("langage déduit de l'extension",
    session?.scripts[1]?.language === "udonsharp" && session?.scripts[0]?.language === "typescript");
  check("session invalide rejetée", sanitizeVsCodeSession({ scripts: [] }) === null);
  check("session non-objet rejetée", sanitizeVsCodeSession("x") === null);
}

// Élagage : les sessions dirty survivent, les anciennes propres partent.
{
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
  const make = (id: string, dirty: boolean, updatedAt: number): VsCodeSession => ({
    version: 1, sessionId: id, contextKey: "solo:MaMap", contextLabel: "Projet solo",
    projectName: "MaMap", scripts: [], updatedBy: dirty ? "vscode" : "editor",
    dirty, updatedAt,
  });
  writeVsCodeSession(make("dirty-ancienne", true, 1), storage);
  for (let i = 0; i < 8; i++) writeVsCodeSession(make(`propre-${i}`, false, 10 + i), storage);
  const sessions = readVsCodeSessions(storage);
  check("session dirty jamais élaguée", sessions.some((s) => s.sessionId === "dirty-ancienne"));
  check("sessions propres élaguées à 6 récentes",
    sessions.filter((s) => !s.dirty).length <= 6, `${sessions.length} sessions gardées`);
  writeVsCodeSession(make("dirty-ancienne", false, 100), storage);
  check("remplacement par sessionId sans doublon",
    readVsCodeSessions(storage).filter((s) => s.sessionId === "dirty-ancienne").length === 1);
}

// Shaders custom du projet : chemin, sanitize, réconciliation complète.
{
  const lava: CustomShaderAsset = {
    id: "shader-1", name: "Custom/Lave", code: customShaderTemplate("Custom/Lave"),
  };
  check("chemin .shader", shaderToVsCodeFile(lava).path === "Assets/Shaders/Lave.shader");
  const sanitized = sanitizeVsCodeShaderFile({
    id: "shader-1", path: "Assets/Shaders/Lave.shader",
    name: "Custom/Autre", code: lava.code,
  });
  check("nom ShaderLab depuis le code (pas le champ name)",
    sanitized?.name === "Custom/Lave" && sanitized?.path === "Assets/Shaders/Lave.shader");
  check("shader hors Assets/Shaders rejeté",
    sanitizeVsCodeShaderFile({ path: "Assets/Scripts/X.shader", code: lava.code }) === null);
  check("nom déduit du fichier sans déclaration",
    sanitizeVsCodeShaderFile({ path: "Assets/Shaders/Glace.shader", code: "// vide" })?.name === "Custom/Glace");

  // Création dans le clone.
  const created: VsCodeShaderFile[] = [shaderToVsCodeFile(lava)];
  const addResult = reconcileVsCodeShaders([], created);
  check("shader créé dans le clone ajouté",
    addResult.added.join() === "Custom/Lave" && addResult.shaders[0]?.code === lava.code);

  // Édition + renommage (même id) : renamed signalé pour les objets.
  const renamedCode = customShaderTemplate("Custom/Magma");
  const renameResult = reconcileVsCodeShaders([lava], [
    { id: "shader-1", name: "Custom/Magma", path: "Assets/Shaders/Magma.shader", code: renamedCode },
  ]);
  check("renommage shader détecté par id",
    renameResult.renamed.length === 1
    && renameResult.renamed[0]?.from === "Custom/Lave"
    && renameResult.renamed[0]?.to === "Custom/Magma"
    && renameResult.shaders[0]?.name === "Custom/Magma");

  // Suppression dans le clone.
  const delResult = reconcileVsCodeShaders([lava], []);
  check("shader supprimé dans le clone retiré",
    delResult.removed.join() === "Custom/Lave" && delResult.shaders.length === 0);

  // Collision de nom ShaderLab : suffixe + code aligné.
  const collision = reconcileVsCodeShaders([lava], [
    shaderToVsCodeFile(lava),
    { id: "shader-2", name: "Custom/Lave", path: "Assets/Shaders/Lave.shader", code: lava.code },
  ]);
  check("collision de nom shader suffixée",
    collision.shaders.some((a) => a.name === "Custom/Lave2"
      && a.code.includes('Shader "Custom/Lave2"')));

  // Session avec shaders relue/normalisée, ancienne session sans shaders.
  const session = sanitizeVsCodeSession({
    version: 1, sessionId: "s1", contextKey: "solo:MaMap", contextLabel: "Projet solo",
    projectName: "MaMap", scripts: [], dirty: true, updatedBy: "vscode", updatedAt: 1,
    shaders: [shaderToVsCodeFile(lava), { path: "ailleurs/X.shader", code: "" }],
  });
  check("session shaders filtrés/normalisés",
    session?.shaders?.length === 1 && session.shaders[0]?.path === "Assets/Shaders/Lave.shader");
  const oldSession = sanitizeVsCodeSession({
    version: 1, sessionId: "s0", contextKey: "solo:MaMap", contextLabel: "Projet solo",
    projectName: "MaMap", scripts: [], dirty: false, updatedBy: "editor", updatedAt: 1,
  });
  check("ancienne session sans shaders = []", oldSession?.shaders?.length === 0);
}

if (failed) {
  console.error("Échecs du protocole VSCode.");
  process.exit(1);
}
console.log("Protocole éditeur <-> clone VS Code : tous les contrôles passent.");
