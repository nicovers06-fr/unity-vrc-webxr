// Test PWA + frame custom (pwa.ts, manifest, service worker, ADR-0026) :
//
//   bun client/test-pwa.ts
//
// Vérifie : manifest installable (display_override overlay puis
// standalone, icônes, shortcuts, file_handlers), service worker qui ne
// cache jamais API/rooms/secrets et attend l'accord pour se mettre à
// jour, enregistrement standalone uniquement (jamais espace Muse),
// marges de barre de titre avec overlay simulé (boutons système à
// droite Windows / à gauche macOS), routage des fichiers ouverts par
// l'OS, et topbar unique (frame custom = barre de menus, pas un doublon).
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SW_BYPASS_PREFIXES, detectDisplayMode, isInstalledDisplayMode,
  isServiceWorkerBypassPath, launchFileKind, shouldRegisterServiceWorker,
  titlebarInsets,
} from "./src/pwa";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

// ---- Manifest installable ----
const manifest = JSON.parse(read("client/public-assets/manifest.webmanifest")) as Record<string, unknown>;
check("manifest name/short_name", manifest.name === "Éditeur de map Unity WebXR VRChat" && manifest.short_name === "Map VRChat");
check("manifest display standalone", manifest.display === "standalone");
check(
  "manifest display_override overlay puis standalone",
  JSON.stringify(manifest.display_override) === JSON.stringify(["window-controls-overlay", "standalone"]),
);
check("manifest id/start_url/scope relatifs (assets/ et racine)", manifest.id === "../" && manifest.start_url === "../" && manifest.scope === "../");
check("manifest theme/background", manifest.theme_color === "#18141c" && manifest.background_color === "#18141c");
const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
check("manifest icônes 192+512 any", icons.some((i) => i.sizes === "192x192") && icons.some((i) => i.sizes === "512x512")
  && icons.every((i) => i.purpose === "any"));
for (const icon of icons) {
  const b64 = icon.src.replace("./", "").replace(".png", ".png.b64");
  check(`icône ${icon.src} présente en base64 texte`, existsSync(path.join(root, "client/public-assets", b64)));
}
const shortcuts = manifest.shortcuts as { name: string; url: string }[];
check("manifest shortcuts éditeur/docs/vscode", shortcuts.length === 3
  && shortcuts.some((s) => s.url === "../docs") && shortcuts.some((s) => s.url === "../vscode/"));
const fileHandlers = manifest.file_handlers as { action: string; accept: Record<string, string[]> }[];
const accepted = Object.values(fileHandlers[0]?.accept ?? {}).flat();
check("manifest file_handlers .zip/.unity/.json", [".zip", ".unity", ".json"].every((ext) => accepted.includes(ext)));

// ---- Display mode / installation ----
const matchesOnly = (mode: string) => (q: string) => q === `(display-mode: ${mode})`;
check("display-mode overlay détecté", detectDisplayMode(matchesOnly("window-controls-overlay"), false) === "window-controls-overlay");
check("display-mode standalone détecté", detectDisplayMode(matchesOnly("standalone"), false) === "standalone");
check("navigateur classique = browser", detectDisplayMode(() => false, false) === "browser");
check("Safari iOS navigator.standalone = standalone", detectDisplayMode(() => false, true) === "standalone");
check("installée : overlay/standalone/minimal-ui", isInstalledDisplayMode("window-controls-overlay")
  && isInstalledDisplayMode("standalone") && isInstalledDisplayMode("minimal-ui"));
check("F11 fullscreen ≠ installée", !isInstalledDisplayMode("fullscreen") && !isInstalledDisplayMode("browser"));

// ---- Enregistrement SW : standalone uniquement ----
const base = { standalone: true, secureContext: true, hasServiceWorker: true, topLevel: true };
check("SW enregistré en standalone https premier niveau", shouldRegisterServiceWorker(base));
check("SW jamais dans l'espace Muse (non standalone)", !shouldRegisterServiceWorker({ ...base, standalone: false }));
check("SW jamais en iframe", !shouldRegisterServiceWorker({ ...base, topLevel: false }));
check("SW jamais hors contexte sécurisé", !shouldRegisterServiceWorker({ ...base, secureContext: false }));
check("SW absent sans API serviceWorker", !shouldRegisterServiceWorker({ ...base, hasServiceWorker: false }));

// ---- Overlay simulé : marges barre de titre ----
const win = titlebarInsets({ x: 0, y: 0, width: 1140, height: 33 }, 1280);
check("overlay Windows : boutons système à droite réservés", win.paddingLeft === 8 && win.paddingRight === 148 && win.height === 33, JSON.stringify(win));
const mac = titlebarInsets({ x: 78, y: 0, width: 1202, height: 28 }, 1280);
check("overlay macOS : boutons système à gauche réservés", mac.paddingLeft === 86 && mac.paddingRight === 8 && mac.height === 30, JSON.stringify(mac));
const none = titlebarInsets(null, 1280);
check("sans rect : marges classiques 8/8/30", none.paddingLeft === 8 && none.paddingRight === 8 && none.height === 30);

// ---- Fichiers ouverts par l'OS ----
check("launch .zip = projet", launchFileKind("Map.ZIP") === "zip");
check("launch .unity/.json = scène", launchFileKind("a.unity") === "scene" && launchFileKind("a.scene.json") === "scene");
check("launch autre extension refusée", launchFileKind("a.png") === null && launchFileKind("a") === null);

// ---- Bypass cache : jamais API/rooms/secrets ----
for (const p of ["/actions", "/ai/chat", "/relay", "/health", "/docs", "/docs/demarrage", "/vscode", "/vscode/"]) {
  check(`bypass cache ${p}`, isServiceWorkerBypassPath(p));
}
for (const p of ["/", "/index.html", "/assets/index-abc.js", "/assets/logo.png", "/manifest.webmanifest"]) {
  check(`cache interface ${p}`, !isServiceWorkerBypassPath(p));
}
check("bypass sans faux positif (/docsfoo)", !isServiceWorkerBypassPath("/docsfoo"));

// ---- Source du service worker ----
const sw = read("server/pwa-sw.mjs");
check("sw placeholders version/précache injectés au build", sw.includes("__SW_VERSION__") && sw.includes("__PRECACHE_URLS__"));
for (const prefix of SW_BYPASS_PREFIXES) {
  check(`sw bypass ${prefix} (miroir pwa.ts)`, sw.includes(`"${prefix}"`));
}
check("sw GET même-origine uniquement", sw.includes('request.method !== "GET"') && sw.includes("url.origin !== self.location.origin"));
check("sw navigation réseau d'abord, repli cache", sw.includes('request.mode === "navigate"') && sw.includes("cache.match"));
check("sw mise à jour sur accord (SKIP_WAITING), pas d'auto-skip à l'install",
  sw.includes('"SKIP_WAITING"') && (sw.match(/self\.skipWaiting\(\)/g) ?? []).length === 1);
check("sw purge anciennes versions à l'activation", sw.includes("caches.delete") && sw.includes("clients.claim"));

// ---- Build + standalone ----
const build = read("client/build.mjs");
check("aucun sw.js dans le dist (un seul bundle JS pour l'espace hébergé)", !build.includes('path.join(outdir, "sw.js")'));
check("précache sans og-image/llms", !sw.includes('"./og-image.png"') && !sw.includes('"./llms.txt"'));
const standalone = read("server/standalone.mjs");
check("standalone sert /sw.js dynamique + manifest en no-cache (pas de version piégée)",
  standalone.includes("pathname === '/sw.js'") && standalone.includes("buildServiceWorker(DIST_DIR)")
  && standalone.includes("'.webmanifest'"));

// ---- UI : topbar unique, frame custom, menu Help ----
const app = read("client/src/App.tsx");
check("une seule barre de menus (pas de doublon de topbar)", (app.match(/data-pwa-titlebar/g) ?? []).length === 1
  && (app.match(/Object\.keys\(menus\)\.map/g) ?? []).length === 1);
check("frame custom conditionnée à l'overlay, jamais téléphone", app.includes("pwa.state.overlayVisible && !isPhone"));
check("menu Help installer + guide PWA", app.includes("Installer l'application") && app.includes('openDocumentation("pwa-installation")'));
check("bandeau mise à jour proposé, pas imposé", app.includes("Nouvelle version de l'application disponible") && app.includes("Plus tard"));
check("outil WebMCP application_pwa", app.includes('name: "application_pwa"'));
const theme = read("client/src/theme.css");
check("CSS app-region drag/no-drag + env(titlebar-area-*)",
  theme.includes("app-region: drag") && theme.includes("app-region: no-drag") && theme.includes("env(titlebar-area-height"));

if (failed) {
  console.error("[test-pwa] ÉCHECS ci-dessus.");
  process.exit(1);
}
console.log("[test-pwa] OK : PWA installable, frame custom overlay, SW sans cache API, standalone uniquement.");
