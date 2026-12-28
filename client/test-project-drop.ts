// Test de la dropzone géante de la vue Scene (client/src/projectDrop.ts,
// ADR-0040) : seuls les fichiers externes .zip ouvrent un projet, les
// drags internes (prefabs SDK, panneaux, hiérarchie) ne sont jamais
// interceptés, les non-zip sont refusés en français.
//
//   bun client/test-project-drop.ts
import { classifyProjectDrop, dragHasFiles, isZipFile } from "./src/projectDrop";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

check("dropzone : .zip reconnu (extension, casse, MIME)",
  isZipFile({ name: "vallee.zip", type: "" })
  && isZipFile({ name: "VALLEE.ZIP", type: "application/octet-stream" })
  && isZipFile({ name: "projet", type: "application/zip" })
  && !isZipFile({ name: "scene.unity", type: "" })
  && !isZipFile({ name: "photo.png", type: "image/png" }));

check("dropzone : drag interne sans Files jamais intercepté",
  dragHasFiles(["Files"])
  && !dragHasFiles(["application/x-sdk-prefab"])
  && !dragHasFiles(["text/plain"]));

const one = classifyProjectDrop([{ name: "vallee.zip", type: "application/zip" }]);
check("dropzone : un zip -> ouverture Open Project",
  one.kind === "zip" && one.extraCount === 0);

const mixed = classifyProjectDrop([
  { name: "notes.txt", type: "text/plain" },
  { name: "vallee.zip", type: "" },
  { name: "autre.zip", type: "" },
]);
check("dropzone : premier zip ouvert, autres fichiers comptés ignorés",
  mixed.kind === "zip" && mixed.file.name === "vallee.zip" && mixed.extraCount === 2);

const refused = classifyProjectDrop([{ name: "scene.unity", type: "" }]);
check("dropzone : non-zip refusé en français avec alternative",
  refused.kind === "refused"
  && refused.message.includes("n'est pas un .zip")
  && refused.message.includes("Open Scene"),
  refused.kind === "refused" ? refused.message : "");

const empty = classifyProjectDrop([]);
check("dropzone : dépôt vide refusé proprement",
  empty.kind === "refused" && empty.message.includes(".zip"));

console.log(failed
  ? "TEST DROPZONE PROJET : ÉCHEC"
  : "TEST DROPZONE PROJET : OK (zip seul accepté, drags internes intacts, refus FR — ADR-0040)");
process.exit(failed ? 1 : 0);
