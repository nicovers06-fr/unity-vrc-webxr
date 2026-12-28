// Tests version d'importeur + réimport proposé (ADR-0045).
// « ça a rien changé » : un projet déjà importé rouvert tel quel ne
// réapplique pas les correctifs d'import. Tampon sur la scène, état
// d'import (à jour / ancien / pré-estampillage / créé ici), bandeau,
// zip source conservé, version visible.
//
//   bun client/test-import-meta.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  APP_VERSION, APP_VERSION_LABEL, IMPORTER_VERSION, normalizeSceneImportMeta,
  outdatedImportDismissKey, outdatedImportMessage, readOutdatedImportDismissed,
  sceneImportStatus, writeOutdatedImportDismissed,
} from "./src/importMeta";
import {
  normalizeStoredSourceZipMeta, storedZipMatchesProject,
} from "./src/sourceZipStore";
import { parseSceneJson } from "./src/model";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

// --- Versions ---
check("versions présentes et lisibles", APP_VERSION.length > 0 && IMPORTER_VERSION >= 45
  && APP_VERSION_LABEL.includes(APP_VERSION) && APP_VERSION_LABEL.includes(String(IMPORTER_VERSION)));

// --- État d'import ---
const meta = (v: number) => ({ importerVersion: v, fileName: "vallee.zip", scenePath: "Assets/Scenes/Main.unity", importedAt: 1 });
check("tampon à jour -> current",
  sceneImportStatus({ name: "Vallée", importMeta: meta(IMPORTER_VERSION), objects: [] }).kind === "current");
check("tampon plus ancien -> outdated avec sa version",
  (() => { const s = sceneImportStatus({ name: "Vallée", importMeta: meta(IMPORTER_VERSION - 1), objects: [] });
    return s.kind === "outdated" && s.importerVersion === IMPORTER_VERSION - 1; })());
check("sans tampon + mesh importé -> ancien import pré-estampillage",
  (() => { const s = sceneImportStatus({ name: "Vallée", objects: [{ meshAsset: { assetId: "mesh:x" } }] });
    return s.kind === "outdated" && s.importerVersion === 0 && s.meta === null; })());
check("sans tampon + matériau non résolu -> ancien import",
  sceneImportStatus({ name: "Vallée", objects: [{ material: { unresolved: ".mat absent" } }] }).kind === "outdated");
check("sans tampon sans trace d'import -> créé ici, pas de bandeau",
  sceneImportStatus({ name: "Nouvelle map", objects: [{}] }).kind === "not-imported");

// --- Message bandeau ---
const outdated = sceneImportStatus({ name: "Vallée", objects: [{ meshAsset: {} }] });
check("message : import amélioré + rouvrir ne réapplique pas + réimport",
  outdated.kind === "outdated"
  && outdatedImportMessage("Vallée", outdated, true).includes("L'import a été amélioré")
  && outdatedImportMessage("Vallée", outdated, true).includes("ne réapplique pas")
  && outdatedImportMessage("Vallée", outdated, true).includes("un clic")
  && outdatedImportMessage("Vallée", outdated, false).includes("Ctrl+O"));

// --- Fermeture mémorisée par projet + version ---
const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
};
check("fermeture : pas fermé au départ", !readOutdatedImportDismissed(storage, "Vallée"));
writeOutdatedImportDismissed(storage, "Vallée");
check("fermeture mémorisée pour ce projet/version",
  readOutdatedImportDismissed(storage, "Vallée")
  && !readOutdatedImportDismissed(storage, "Autre")
  && !readOutdatedImportDismissed(storage, "Vallée", IMPORTER_VERSION + 1)
  && outdatedImportDismissKey("Vallée").includes(String(IMPORTER_VERSION)));

// --- Tampon relu défensivement + round-trip JSON scène ---
check("tampon corrompu rejeté", normalizeSceneImportMeta({ importerVersion: "45" }) === undefined
  && normalizeSceneImportMeta(null) === undefined);
const parsed = parseSceneJson(JSON.stringify({
  name: "Vallée", objects: [], scripts: [], importMeta: meta(44),
}));
check("parseSceneJson conserve le tampon d'import",
  parsed.importMeta?.importerVersion === 44 && parsed.importMeta?.fileName === "vallee.zip");

// --- Zip source conservé : métadonnées + correspondance projet ---
const zipMeta = normalizeStoredSourceZipMeta({
  fileName: "vallee.zip", scenePath: "Assets/Scenes/Main.unity",
  projectName: "Vallée", importerVersion: 44, size: 123, savedAt: 1,
});
check("métadonnées zip conservé relues", zipMeta?.fileName === "vallee.zip" && zipMeta.size === 123);
check("métadonnées zip corrompues rejetées",
  normalizeStoredSourceZipMeta({ fileName: "", size: 0 }) === null);
check("zip conservé correspond par nom de projet ou fichier d'origine",
  storedZipMatchesProject(zipMeta, { name: "Vallée" })
  && storedZipMatchesProject(zipMeta, { name: "Renommée", importFileName: "vallee.zip" })
  && !storedZipMatchesProject(zipMeta, { name: "Autre projet" })
  && !storedZipMatchesProject(null, { name: "Vallée" }));

// --- Garde-fous source : tampon, bandeau, version visible, WebMCP ---
const app = read("client/src/App.tsx");
const projectZip = read("client/src/projectZip.ts");
const sourceZipStore = read("client/src/sourceZipStore.ts");
check("import zip estampille la scène (importeur + fichier + scène)",
  projectZip.includes("importMeta: {") && projectZip.includes("importerVersion: IMPORTER_VERSION")
  && projectZip.includes("importeur zip v${IMPORTER_VERSION}"));
check("zip source conservé en IndexedDB local, métadonnées séparées du Blob",
  sourceZipStore.includes("indexedDB") && sourceZipStore.includes("current-meta")
  && sourceZipStore.includes("current-blob") && app.includes("saveStoredSourceZip(source"));
check("bandeau réimport + boutons 1 clic / sélecteur + Ignorer",
  app.includes("data-reimport-banner") && app.includes("Réimporter le zip conservé (1 clic)")
  && app.includes("Réimporter mon zip…") && app.includes("writeOutdatedImportDismissed"));
check("version visible : statut, Help/À propos, Console démarrage",
  app.includes("importeur v{IMPORTER_VERSION}") && app.includes("À propos — ${APP_VERSION_LABEL}")
  && app.includes("${APP_VERSION_LABEL}. Éditeur prêt"));
check("WebMCP parité : état import + reimportStored, compteur inchangé",
  app.includes("reimportProposed") && app.includes("reimportStored")
  && app.includes("webmcpTools: 71"));

if (failed) {
  console.error("[test-import-meta] ÉCHECS ci-dessus.");
  process.exit(1);
}
console.log("[test-import-meta] OK : tampon d'importeur, bandeau de réimport, zip source conservé, version visible.");
