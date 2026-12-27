// Test des contrôles de fenêtre du clone VS Code (vscode/index.html) :
//
//   bun client/test-vscode-window.ts
//
// Fenêtre sans frame (pleine surface de l'onglet, aucune fausse bordure)
// et comportement normal des 3 boutons de la barre de titre :
// — réduit dans la barre des tâches de la page, □ bascule quasi plein
// écran / restauré, ✕ ferme la fenêtre (repli honnête si le navigateur
// refuse). Vérification statique du fichier unique ; le comportement
// réel (clics, restauration, plein écran, fermeture) est testé dans un
// navigateur headless contre le clone standalone.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const html = readFileSync(join(import.meta.dir, "..", "vscode", "index.html"), "utf8");

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};
const has = (needle: string) => html.includes(needle);

// Sans frame : pleine surface, ni bordure ni marge ni ombre de fenêtre.
check("app pleine surface sans frame",
  /#app\{[^}]*height:100%;width:100%;\s*margin:0;border:0;border-radius:0;box-shadow:none;/.test(html));
check("barre de titre conservée", has('id="titlebar"') && has('id="win-title"'));

// Les 3 boutons existent, sont accessibles et câblés (pas décoratifs).
for (const id of ["win-minimize", "win-maximize", "win-close"]) {
  check(`bouton #${id} présent`, has(`id="${id}"`));
}
check("boutons plus décoratifs (ni aria-hidden ni tabindex -1)",
  !has('class="win-controls" aria-hidden="true"') && !/win-controls[\s\S]{0,600}tabindex="-1"/.test(html));
check("boutons visibles sur mobile (pas de display:none)",
  !/\.win-controls\{display:none\}/.test(html));
check("libellés accessibles des 3 boutons",
  has('aria-label="Réduire dans la barre des tâches"') &&
  has('aria-label="Agrandir (quasi plein écran)"') &&
  has('aria-label="Fermer la fenêtre"'));
check("câblage clic des 3 boutons",
  has("$('win-minimize').addEventListener('click', minimizeWindow)") &&
  has("$('win-maximize').addEventListener('click', toggleWindowMaximize)") &&
  has("$('win-close').addEventListener('click', closeWindow)"));

// — Réduire : barre des tâches dans la page + restauration.
check("barre des tâches + bureau dans la page",
  has('id="taskbar"') && has('id="taskbar-vscode"') && has('id="desktop"'));
check("réduction masque le clone, montre la barre des tâches",
  has("body.window-minimized #app{display:none}") &&
  has("body.window-minimized #taskbar{display:flex}"));
check("restauration depuis la barre des tâches",
  has("$('taskbar-vscode').addEventListener('click', restoreWindow)") &&
  has("document.body.classList.remove('window-minimized')"));
check("Monaco re-layouté à la restauration", has("function layoutEditorSoon()"));

// □ Agrandir / restaurer : vrai plein écran, repli CSS, icône d'état.
check("requestFullscreen / exitFullscreen",
  has("requestFullscreen") && has("exitFullscreen") && has("fullscreenchange"));
check("repli maximisation CSS si plein écran refusé",
  has("setCssMaximized(true, true)") && has("body.window-maximized #app{position:fixed;inset:0"));
check("icône carré ⇄ restaurer selon l'état",
  has('id="win-icon-maximize"') && has('id="win-icon-restore"') &&
  has("btn.setAttribute('aria-pressed'"));
check("double-clic barre de titre = agrandir/restaurer",
  has("$('titlebar').addEventListener('dblclick'"));

// ✕ Fermer : window.close + repli honnête, scripts renvoyés avant.
check("fermeture par window.close()", has("window.close();"));
check("repli honnête si le navigateur refuse",
  has("Fermeture bloquée par le navigateur") && has("Ctrl+W"));
check("scripts synchronisés avant fermeture",
  /function closeWindow\(\) \{[\s\S]{0,400}syncVscodeSession\(\)/.test(html));

// Rien de cassé : Monaco, types Udon#, synchronisation toujours là.
check("Monaco + udon.d.ts + sync toujours présents",
  has("UDON_TYPES_LIB") && has("syncVscodeSession") && has("registerEditorOpener"));

if (failed) {
  console.error("test-vscode-window : ÉCHECS ci-dessus");
  process.exit(1);
}
console.log("test-vscode-window : tout passe");
