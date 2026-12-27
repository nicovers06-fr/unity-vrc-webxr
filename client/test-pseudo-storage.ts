// Test du pseudo strictement local (pseudoStorage.ts) :
//
//   bun client/test-pseudo-storage.ts
//
// Vérifie que le pseudo ne vit que dans le localStorage du navigateur de
// chacun : un second navigateur (stockage distinct) ne voit jamais le
// pseudo du premier, et le même navigateur le retrouve en auto-saisie.
import {
  PSEUDO_MAX_LENGTH, PSEUDO_STORAGE_KEY, loadStoredPseudo, storePseudo,
  type PseudoStorage,
} from "./src/pseudoStorage";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const fakeBrowser = (): PseudoStorage => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
};

// Deux navigateurs distincts = deux localStorage distincts.
const browserA = fakeBrowser();
const browserB = fakeBrowser();

check("navigateur neuf : champ pseudo vide", loadStoredPseudo(browserA) === "");
storePseudo("Nico", browserA);
check("même navigateur : auto-saisie du pseudo mémorisé", loadStoredPseudo(browserA) === "Nico");
check("autre navigateur/personne : ne voit PAS le pseudo du premier",
  loadStoredPseudo(browserB) === "");
storePseudo("Ruby", browserB);
check("chaque navigateur garde le sien",
  loadStoredPseudo(browserA) === "Nico" && loadStoredPseudo(browserB) === "Ruby");

// Effacer le champ efface la mémoire locale.
storePseudo("", browserA);
check("pseudo effacé : plus d'auto-saisie", loadStoredPseudo(browserA) === "");
storePseudo("   ", browserB);
check("pseudo blanc : effacé aussi", loadStoredPseudo(browserB) === "");

// Bornes et stockage bloqué.
storePseudo("x".repeat(40), browserA);
check("pseudo borné à 24 caractères",
  loadStoredPseudo(browserA).length === PSEUDO_MAX_LENGTH);
check("clé de stockage dédiée", PSEUDO_STORAGE_KEY === "unity-vrc-editor-pseudo-v1");
check("stockage absent/bloqué : vide, sans crash", loadStoredPseudo(null) === "");
storePseudo("Nico", null);
check("écriture sans stockage : sans crash", true);

if (failed) process.exit(1);
console.log("Tous les tests pseudo local passent.");
