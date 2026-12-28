// Test des contrôles de fenêtre du clone VS Code (vscode/index.html) :
//
//   bun client/test-vscode-window.ts
//
// Fenêtre sans frame (pleine surface de l'onglet, aucune fausse bordure),
// titre de fenêtre « VSCode », logo en icône de fenêtre (favicon), et
// règles de Nicolas : custom topbar inactive = pas de boutons à droite
// (— □ ✕ simulés masqués), custom topbar active = logo VS Code à
// gauche de la topbar (pas dans la barre de menus en dessous). Les 3 boutons (aperçu frame custom) gardent leur
// comportement : — réduit dans la barre des tâches de la page,
// □ bascule quasi plein écran / restauré, ✕ ferme la fenêtre (repli
// honnête si le navigateur refuse). Vérification statique du fichier
// unique ; le comportement réel (clics, restauration, plein écran,
// fermeture) est testé dans un navigateur headless contre le clone
// standalone.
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
check("custom topbar inactive = pas de boutons à droite",
  /(^|\n)\.win-controls\{display:none/.test(html)
  && has("body.frame-custom .win-controls{display:flex}"));
check("overlay réel = boutons OS, simulés masqués (règle après l'aperçu)",
  html.indexOf("body.frame-custom-overlay .win-controls{display:none}")
    > html.indexOf("body.frame-custom .win-controls{display:flex}"));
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

// Shaders custom : création, langage ShaderLab, sync session.
check("nouveau shader custom (menu/palette/contexte)",
  has("function newCustomShaderFlow()") && has("Nouveau shader custom"));
check("template ShaderLab aligné éditeur",
  has("function shaderTemplateFor(path)") && has('Shader "Custom/'));
check("langage ShaderLab enregistré (Monarch + complétion)",
  has("registerShaderLabLanguage()") && has("setMonarchTokensProvider('shaderlab'")
  && has("registerCompletionItemProvider('shaderlab'"));
check("extension .shader -> shaderlab", has("shader:'shaderlab'"));
check("sync session shaders (import/collect/renommage)",
  has("function vscodeSessionShaders(session)")
  && has("function collectVscodeShaders(knownFiles)")
  && has("fresh.shaders = shaders"));
check("renommage .shader aligne le nom ShaderLab",
  has("function shaderCodeAfterRename(code, oldPath, newPath)"));

// Panneau assistant IA : modes, modèles, défaut Ask, local conditionnel.
check("panneau chat présent (barre latérale secondaire)",
  has('id="chat-panel"') && has('id="chat-input"')
  && has('id="chat-mode"') && has('id="chat-model"'));
check("modes Ask (défaut) / Agent / Plan",
  has("mode: 'ask'") && has("{ id: 'agent', label: 'Agent'")
  && has("{ id: 'plan', label: 'Plan'"));
check("modèles local + hydrogène + hélium + flash lite",
  has("'gemini-4-hydrogen'") && has("'gemini-4-helium'")
  && has("'gemini-3.5-flash-lite'") && has("IA locale (Chrome)"));
check("IA locale uniquement si compatible (grisée + raison)",
  has("chatLocalUsable()") && has("chatLocalUnavailableReason()")
  && has("indisponible"));
check("proxy Gemini même origine, modèle choisi envoyé",
  has("new URL('../ai/chat'") && has("model: model"));
check("bloc Réflexion + historique + confirmation destructif",
  has("Réflexion en cours") && has("chatPersistCurrent()")
  && has("chatConfirmAction("));
check("raccourci Ctrl+Alt+I chat", has("toggleChatPanel()"));

// Frame custom du clone : topbar draggable, visible frame cachée seulement.
check("custom topbar séparée présente",
  has('id="custom-topbar"') && has('id="custom-topbar-spacer"'));
check("topbar visible uniquement frame système cachée",
  has("body.frame-custom #custom-topbar{display:flex}")
  && has("#custom-topbar{\n  display:none")
  && has("windowControlsOverlay"));
check("drag fenêtre au clic enfoncé (app-region) + no-drag boutons",
  has("-webkit-app-region:drag;app-region:drag")
  && has("-webkit-app-region:no-drag;app-region:no-drag"));
check("frame réactivée = topbar disparue (geometrychange suivi)",
  has("geometrychange") && has("function updateCustomFrame()")
  && has("classList.toggle('frame-custom', show)"));
check("faux boutons maison masqués en overlay (boutons OS)",
  has("body.frame-custom-overlay .win-controls{display:none}"));
check("titre de fenêtre VSCode (statique + dynamique)",
  has("<title>VSCode</title>") && has("document.title = 'VSCode';")
  && has('<span id="custom-topbar-title">VSCode</span>'));
check("logo en icône de fenêtre (favicon SVG du logo)",
  /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,<svg[^"]*%2323a9f2/.test(html));
check("custom topbar active = logo VS Code à gauche de la topbar, pas dans les menus",
  has("body.frame-custom #titlebar .logo{display:none}")
  && /<header id="custom-topbar"[^>]*>\s*<svg class="logo"/.test(html)
  && html.indexOf('<header id="custom-topbar"') < html.indexOf('id="custom-topbar-title"')
  && has("#custom-topbar .logo{width:18px;height:18px;flex:none}"));
check("bandeau chevron + aperçu frame custom",
  has('id="frame-custom-hint"') && has("toggleFrameCustomPreview"));

if (failed) {
  console.error("test-vscode-window : ÉCHECS ci-dessus");
  process.exit(1);
}
console.log("test-vscode-window : tout passe");
