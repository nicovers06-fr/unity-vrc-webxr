// Tests solo 100 % local + loader de chargement de map (ADR-0037).
// Règle de Nicolas : « L'envoie est fait uniquement au moment où je
// décide de creer une room ! Si je rejoins une room, je garde mon
// enregistrement local et je récupère en affichage la map de la room ! »
// Décision pure de migration + garde-fous source (aucun envoi solo,
// loader réel sans faux pourcentage).
//
//   bun client/test-local-solo-project.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shouldLoadLegacySoloProject } from "./src/localSoloProject";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

// --- Décision pure de migration douce ---
check("migration : propriétaire sans projet local, jamais vérifiée -> récupérer l'ancien solo",
  shouldLoadLegacySoloProject({ hasLocalProject: false, migrationChecked: false, isOwner: true }));
check("migration : projet local présent -> le local fait foi, pas de récupération",
  !shouldLoadLegacySoloProject({ hasLocalProject: true, migrationChecked: false, isOwner: true }));
check("migration : déjà vérifiée dans ce navigateur -> pas de seconde récupération",
  !shouldLoadLegacySoloProject({ hasLocalProject: false, migrationChecked: true, isOwner: true }));
check("migration : invité -> jamais l'ancien solo du propriétaire",
  !shouldLoadLegacySoloProject({ hasLocalProject: false, migrationChecked: false, isOwner: false }));

// --- Garde-fous source : aucun envoi solo ---
const app = read("client/src/App.tsx");
const api = read("client/src/api.ts");
const actions = read("server/src/actions.ts");
const standalone = read("server/standalone.mjs");
const localSolo = read("client/src/localSoloProject.ts");

check("stockage solo : IndexedDB navigateur, marqueur de migration",
  localSolo.includes("indexedDB") && localSolo.includes("legacy-server-migration")
  && localSolo.includes("SOLO_LOCAL_STORAGE_LABEL"));
check("aucune action saveProject/loadWorkspace (client, hébergé, standalone)",
  !api.includes("saveProject") && !api.includes("loadWorkspace")
  && !actions.includes("saveProject:") && !actions.includes("loadWorkspace:")
  && !standalone.includes("saveProject:") && !standalone.includes("loadWorkspace:"));
check("contrat migration : loadServerConfig + loadLegacySoloProject + clearLegacySoloProject partout",
  ["loadServerConfig", "loadLegacySoloProject", "clearLegacySoloProject"]
    .every((n) => api.includes(n) && actions.includes(n) && standalone.includes(n)));
check("autosave solo : persistSoloProject local, jamais le serveur",
  app.includes("await persistSoloProject(project)")
  && app.includes("saveLocalSoloProject({")
  && !app.includes("api.saveProject"));
check("Console claire : solo local, aucun envoi, seul envoi = création de room en copiant",
  app.includes("Il n'est pas envoyé au serveur en solo")
  && app.includes("créer une room en copiant")
  && app.includes("Projet solo sauvegardé localement dans ce navigateur"));
check("join room : enregistrement local mis de côté intact, map de la room affichée",
  app.includes("mis de côté intact") && app.includes("restauré à la sortie"));
check("purge legacy réessayée tant qu'elle n'est pas confirmée (pas seulement source legacy)",
  app.includes("if (!legacyServerClearedRef.current && isOwner)")
  && app.includes("localSoloSourceRef"));

// --- Loader : seuil court, phases réelles, jamais de faux % ---
check("loader : seuil d'affichage 250 ms (pas de flash sur petite map)",
  app.includes("window.setTimeout") && app.includes("}, 250)"));
for (const phase of ["lecture", "extraction", "analyse", "construction",
  "sauvegarde-locale", "envoi-room", "reception-room", "restauration-locale"]) {
  check(`loader : phase « ${phase} » présente`, app.includes(`"${phase}"`));
}
check("loader : pourcentage uniquement si totalBytes > 0, sinon indéterminé sans aria-valuenow",
  app.includes("mapLoad.totalBytes > 0")
  && app.includes("aria-valuenow={mapLoadPercent ?? undefined}")
  && app.includes("map-load-indeterminate"));
check("loader : overlay plein écran role dialog + statut aria-live",
  app.includes('aria-label="Chargement de la map en cours"')
  && app.includes('role="status" aria-live="polite"'));

console.log(failed ? "TEST SOLO LOCAL + LOADER : ÉCHEC" : "TEST SOLO LOCAL + LOADER : OK");
process.exit(failed ? 1 : 0);
