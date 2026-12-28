// Test anti-clignotement de la vue principale :
//
//   bun client/test-viewport-resize.ts
//
// Le ResizeObserver ne doit jamais appliquer un resize hors frame
// (setSize efface le buffer présenté => flash). Le gate déduplique et
// coalesce les demandes ; Editor3D n'applique que dans sa boucle
// requestAnimationFrame unique, juste avant le rendu.
import { ViewportResizeGate } from "./src/viewportResize";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const gate = new ViewportResizeGate();

// Première demande : appliquée une fois, à la frame suivante.
check("première demande acceptée", gate.request(800, 600, 2) === true);
check("rien d'appliqué avant la frame", gate.appliedCount === 0 && gate.size === null);
const first = gate.take();
check("appliquée dans la frame", first?.width === 800 && first?.height === 600 && gate.appliedCount === 1);
check("take() suivant vide", gate.take() === null);

// Doublons (ResizeObserver initial, layouts voisins) : ignorés, aucun
// setSize donc aucun buffer effacé.
check("doublon ignoré", gate.request(800, 600, 2) === false);
check("doublon sans application", gate.take() === null && gate.appliedCount === 1);

// Rafale pendant une animation de panneau : seule la dernière taille
// compte, appliquée une seule fois.
for (let w = 810; w <= 900; w += 10) gate.request(w, 600, 2);
const burst = gate.take();
check("rafale coalescée sur la dernière taille", burst?.width === 900 && gate.appliedCount === 2,
  `applied=${gate.appliedCount} ignored=${gate.ignoredCount}`);

// Aller-retour qui revient à la taille appliquée : aucune réallocation.
gate.request(850, 600, 2);
gate.request(900, 600, 2);
check("retour à la taille appliquée = aucun resize", gate.take() === null && gate.appliedCount === 2);

// Changement de pixelRatio seul (déplacement entre écrans) : appliqué.
check("pixelRatio différent accepté", gate.request(900, 600, 1) === true);
check("pixelRatio appliqué", gate.take()?.pixelRatio === 1 && gate.appliedCount === 3);

// Bornes : jamais de taille nulle, pixelRatio plafonné à 2.
const gate2 = new ViewportResizeGate();
gate2.request(0, -5, 4);
const clamped = gate2.take();
check("bornes taille/pixelRatio", clamped?.width === 1 && clamped?.height === 1 && clamped?.pixelRatio === 2);

if (failed) process.exit(1);
console.log("Tous les tests viewport-resize passent.");
