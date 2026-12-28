// Test échelles d'aperçu bornées en monde (ADR-0047) :
//
//   bun client/test-preview-scale.ts
//
// Capture vallée v46 : « T'as tout pété... c'est des textes en
// blanc » — étiquettes de placeholder dimensionnées en local puis
// multipliées par l'échelle glTF (67,5) = textes de 162 m, filaires
// oranges géants, rectangles blancs derrière les textes UI.
import {
  placeholderLabelTransform, placeholderMinCompensation,
  rectObjectHasBackground, worldScaleOf,
} from "./src/previewScale";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

// Nœud glTF vallée : échelle 67,5, bounds locaux ~2 unités.
{
  const t = placeholderLabelTransform([2, 0.4, 2], 0, [67.5, 67.5, 67.5]);
  check("étiquette bornée à 3 m monde sous échelle 67,5",
    near(t.worldWidth, 3) && near(t.scale[0] * 67.5, 3)
    && near(t.scale[1] * 67.5, 0.75),
    JSON.stringify(t));
  check("étiquette juste au-dessus des bounds monde",
    near(t.yLocal * 67.5, 0.4 * 67.5 / 2 + 0.75 / 2 + 0.05),
    String(t.yLocal * 67.5));
}
// Petit objet : étiquette lisible 0,8 m minimum, pas regonflée.
{
  const t = placeholderLabelTransform([0.2, 0.2, 0.2], 0, [1, 1, 1]);
  check("étiquette petit objet 0,8 m", near(t.worldWidth, 0.8)
    && near(t.scale[0], 0.8), JSON.stringify(t));
}
// Compensation minimale : monde, ancêtres compris.
{
  const f = placeholderMinCompensation([1, 1, 1], [67.5, 67.5, 67.5]);
  check("placeholder déjà grand en monde : facteur 1",
    f.every((v) => v === 1), JSON.stringify(f));
  const g = placeholderMinCompensation([1, 1, 1], [0.0016, 0.0016, 0.0016]);
  check("placeholder minuscule (Canvas 0,0016) : porté à 0,3 m monde",
    near(g[0] * 0.0016, 0.3, 1e-4), JSON.stringify(g));
  // Échelle locale minuscule mais ancêtre immense : monde déjà grand.
  const byId = new Map([
    ["parent", { scale: [100, 100, 100] as [number, number, number], parentId: null }],
    ["enfant", { scale: [0.01, 0.01, 0.01] as [number, number, number], parentId: "parent" }],
  ]);
  const world = worldScaleOf(byId.get("enfant")!, byId);
  check("échelle monde = produit des ancêtres",
    world.every((v) => near(v, 1)), JSON.stringify(world));
  const h = placeholderMinCompensation([1, 1, 1], world);
  check("pas de regonflage ×200 sous ancêtre immense",
    h.every((v) => v === 1), JSON.stringify(h));
}
// Fond UI : Canvas/texte pur sans Image = aucun fond blanc.
check("Canvas importé sans fond", !rectObjectHasBackground("uiCanvas", true, false, false));
check("texte TMP pur sans fond blanc",
  !rectObjectHasBackground("uiText", true, true, false));
check("texte avec Image garde son fond",
  rectObjectHasBackground("uiText", true, true, true));
check("bouton garde son fond", rectObjectHasBackground("uiButton", true, true, false));
check("prêt à poser sans rect garde son panneau",
  rectObjectHasBackground("textPanel", false, true, false));

if (failed) process.exit(1);
console.log("Tous les tests échelles d'aperçu passent.");
