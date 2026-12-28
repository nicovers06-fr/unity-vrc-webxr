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
// l'OS, et topbar unique (barre de titre maison séparée, affichée
// uniquement frame système cachée — ADR-0028).
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FRAME_CUSTOM_HINT_KEY, FRAME_CUSTOM_HINT_TEXT, SW_BYPASS_PREFIXES,
  detectDisplayMode, frameCustomState, isInstalledDisplayMode,
  isServiceWorkerBypassPath, launchFileKind,
  readFrameCustomHintDismissed, shouldRegisterServiceWorker, shouldShowCustomTitlebar,
  shouldShowFrameCustomHint, titlebarInsets, writeFrameCustomHintDismissed,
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

// ---- Frame custom : trois états simulés (retour « frame pas custom ») ----
// 1. Onglet navigateur : API éventuellement présente, jamais de bandeau.
check("état onglet = browser", frameCustomState({ installed: false, overlaySupported: true, overlayVisible: false }) === "browser"
  && frameCustomState({ installed: false, overlaySupported: false, overlayVisible: false }) === "browser");
// 2. App installée, overlay possible mais pas activé (visible=false) :
//    c'est l'état de Nicolas — bandeau chevron affiché.
check("état installée sans overlay activé = available",
  frameCustomState({ installed: true, overlaySupported: true, overlayVisible: false }) === "available");
// 3. Overlay actif : frame custom réelle, plus de bandeau.
check("état overlay visible = active",
  frameCustomState({ installed: true, overlaySupported: true, overlayVisible: true }) === "active");
// Installée sans API (Firefox/Safari/mobile) : rien à activer.
check("état installée sans API = unsupported",
  frameCustomState({ installed: true, overlaySupported: false, overlayVisible: false }) === "unsupported");
check("bandeau seulement en available, hors téléphone, non fermé",
  shouldShowFrameCustomHint({ frameCustom: "available", dismissed: false, isPhone: false })
  && !shouldShowFrameCustomHint({ frameCustom: "available", dismissed: true, isPhone: false })
  && !shouldShowFrameCustomHint({ frameCustom: "available", dismissed: false, isPhone: true })
  && !shouldShowFrameCustomHint({ frameCustom: "active", dismissed: false, isPhone: false })
  && !shouldShowFrameCustomHint({ frameCustom: "browser", dismissed: false, isPhone: false })
  && !shouldShowFrameCustomHint({ frameCustom: "unsupported", dismissed: false, isPhone: false }));
check("texte bandeau : chevron ▾ + Masquer la barre de titre + mémorisé + topbar masquée tant que frame affichée",
  FRAME_CUSTOM_HINT_TEXT.includes("chevron ▾ en haut à droite")
  && FRAME_CUSTOM_HINT_TEXT.includes("Masquer la barre de titre")
  && FRAME_CUSTOM_HINT_TEXT.includes("mémorise")
  && FRAME_CUSTOM_HINT_TEXT.includes("tant que la frame n'est pas cachée, la custom topbar reste masquée"));
// Barre de titre maison SÉPARÉE — règle de Nicolas : « Tant qu'on ne
// cache pas la frame, n'affiche pas la custom topbar ». Trois états :
// 1. frame système cachée (overlay visible) = topbar affichée ;
// 2. PWA installée sans overlay = pas de topbar (bandeau chevron) ;
// 3. onglet navigateur = absente, aperçu explicite seulement.
// Téléphone : jamais.
check("custom topbar : affichée quand la frame système est cachée (overlay visible)",
  shouldShowCustomTitlebar({ overlayVisible: true, preview: false, isPhone: false }));
check("custom topbar : masquée en PWA installée sans overlay (frame encore affichée)",
  !shouldShowCustomTitlebar({ overlayVisible: false, preview: false, isPhone: false }));
check("custom topbar : absente en onglet, aperçu explicite seulement",
  !shouldShowCustomTitlebar({ overlayVisible: false, preview: false, isPhone: false })
  && shouldShowCustomTitlebar({ overlayVisible: false, preview: true, isPhone: false }));
check("custom topbar : jamais sur téléphone spectateur",
  !shouldShowCustomTitlebar({ overlayVisible: true, preview: true, isPhone: true }));
// Fermeture mémorisée localement, réaffichage = effacement de la clé.
const fakeStorage = new Map<string, string>();
const storage = {
  getItem: (k: string) => fakeStorage.get(k) ?? null,
  setItem: (k: string, v: string) => { fakeStorage.set(k, v); },
  removeItem: (k: string) => { fakeStorage.delete(k); },
};
check("bandeau non fermé par défaut", !readFrameCustomHintDismissed(storage));
writeFrameCustomHintDismissed(storage, true);
check("fermeture mémorisée (localStorage)", readFrameCustomHintDismissed(storage)
  && fakeStorage.get(FRAME_CUSTOM_HINT_KEY) === "1");
writeFrameCustomHintDismissed(storage, false);
check("réaffichage Help : clé effacée", !readFrameCustomHintDismissed(storage) && !fakeStorage.has(FRAME_CUSTOM_HINT_KEY));
check("stockage absent/bloqué sans crash", !readFrameCustomHintDismissed(null)
  && !readFrameCustomHintDismissed({ getItem: () => { throw new Error("bloqué"); } }));

// ---- Enregistrement SW : standalone uniquement ----
const base = { standalone: true, secureContext: true, hasServiceWorker: true, topLevel: true };
check("SW enregistré en standalone https premier niveau", shouldRegisterServiceWorker(base));
check("SW jamais dans l'espace Muse (non standalone)", !shouldRegisterServiceWorker({ ...base, standalone: false }));
check("SW jamais en iframe", !shouldRegisterServiceWorker({ ...base, topLevel: false }));
check("SW jamais hors contexte sécurisé", !shouldRegisterServiceWorker({ ...base, secureContext: false }));
check("SW absent sans API serviceWorker", !shouldRegisterServiceWorker({ ...base, hasServiceWorker: false }));

// ---- Overlay simulé : marges barre de titre ----
const win = titlebarInsets({ x: 0, y: 0, width: 1140, height: 33 }, 1280);
check("overlay Windows : boutons système à droite réservés, barre ≥44px (vraie frame, pas une disparition)",
  win.paddingLeft === 8 && win.paddingRight === 148 && win.height === 44 && win.top === 0 && win.spacerHeight === 44, JSON.stringify(win));
const mac = titlebarInsets({ x: 78, y: 0, width: 1202, height: 28 }, 1280);
check("overlay macOS : boutons système à gauche réservés", mac.paddingLeft === 86 && mac.paddingRight === 8 && mac.height === 44, JSON.stringify(mac));
const tall = titlebarInsets({ x: 0, y: 2, width: 1000, height: 52 }, 1280);
check("zone de titre haute : hauteur système respectée, spacer = top+height",
  tall.height === 52 && tall.top === 2 && tall.spacerHeight === 54, JSON.stringify(tall));
const none = titlebarInsets(null, 1280);
check("sans rect : repli env() CSS, barre 44px", none.paddingLeft === 8 && none.paddingRight === 8 && none.height === 44 && none.spacerHeight === 44);
// Aperçu simulé (rect façon Windows, 138px réservés à droite).
const preview = titlebarInsets({ x: 0, y: 0, width: 1280 - 138, height: 33 }, 1280);
check("aperçu frame custom : zone boutons système simulée réservée",
  preview.paddingRight === 146 && preview.height === 44, JSON.stringify(preview));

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
check("une seule barre de menus (pas de doublon de topbar)", (app.match(/data-pwa-titlebar=/g) ?? []).length === 1
  && (app.match(/Object\.keys\(menus\)\.map/g) ?? []).length === 1);
check("custom topbar conditionnée frame cachée/aperçu, jamais installée seule ni téléphone", app.includes("shouldShowCustomTitlebar({") && app.includes("overlayVisible: pwa.state.overlayVisible, preview: framePreview, isPhone") && !app.includes("installed: pwa.state.installed, preview: framePreview"));
check("menu Help installer + guide PWA", app.includes("Installer l'application") && app.includes('openDocumentation("pwa-installation")'));
check("bandeau mise à jour proposé, pas imposé", app.includes("Nouvelle version de l'application disponible") && app.includes("Plus tard"));
check("outil WebMCP application_pwa", app.includes('name: "application_pwa"'));
// Bandeau frame custom non activée : condition, texte, fermeture
// mémorisée, réaffichage Help + parité WebMCP frame_hint.
check("bandeau frame custom conditionné (available, non fermé, non téléphone)",
  app.includes("shouldShowFrameCustomHint({ frameCustom: pwa.state.frameCustom, dismissed: frameHintDismissed, isPhone })")
  && app.includes('data-frame-custom-hint="available"')
  && app.includes("FRAME_CUSTOM_HINT_TEXT"));
check("fermeture bandeau mémorisée + réaffichage Help",
  app.includes("writeFrameCustomHintDismissed(window.localStorage, true)")
  && app.includes("writeFrameCustomHintDismissed(window.localStorage, false)")
  && app.includes("Frame custom disponible : l'activer (chevron ▾)…")
  && app.includes("Frame custom : état et aide d'activation…"));
check("WebMCP frame_hint + frameCustom dans status",
  app.includes('"frame_hint"') && app.includes("showFrameCustomHint()")
  && app.includes("frameCustomHint: FRAME_CUSTOM_HINT_TEXT"));
const theme = read("client/src/theme.css");
check("CSS app-region drag/no-drag + env(titlebar-area-*)",
  theme.includes("app-region: drag") && theme.includes("app-region: no-drag") && theme.includes("env(titlebar-area-height"));
check("frame active reconnaissable (liseré accent barre de titre maison)",
  theme.includes("box-shadow: inset 0 -2px 0 var(--accent)"));
check("barre de titre fixe sur la zone titlebar-area en overlay (env x/y/width/height)",
  theme.includes(".pwa-titlebar-overlay") && theme.includes("position: fixed") && theme.includes("top: env(titlebar-area-y")
  && theme.includes("env(titlebar-area-width") && theme.includes("env(titlebar-area-height")
  && theme.includes("env(titlebar-area-x"));
check("barre de titre maison séparée : logo + titre app + projet/room + spacer flux",
  app.includes('data-pwa-titlebar-spacer') && app.includes("Éditeur de map Unity WebXR VRChat")
  && app.includes("titlebar.spacerHeight") && app.includes("Aperçu frame custom")
  && app.includes("Barre de titre de l'application"));
// La barre de titre est AU-DESSUS de la barre de menus, qui reste
// en dessous SANS logo (menus File/Edit/… directs, Projet :) : le
// logo ne vit que dans la barre de titre custom (1 seul src logoUrl).
check("barre de titre au-dessus des menus, barre de menus inchangée en dessous",
  app.indexOf('data-pwa-titlebar={') < app.indexOf("Object.keys(menus).map")
  && app.includes('className="flex items-center gap-0.5 px-2 h-[30px] bg-[var(--header)]'));
check("pas de logo dans la barre de menus (logo uniquement barre de titre custom)",
  (app.match(/src=\{logoUrl\}/g) ?? []).length === 1
  && !app.includes("Logo de l'éditeur de map Unity WebXR VRChat\""));
check("aperçu frame custom : Help (onglet) + WebMCP frame_preview",
  app.includes("Aperçu de la frame custom…")
  && app.includes('"frame_preview"') && app.includes("toggleFramePreview()"));
// Doc utilisateur : étape chevron + dépannage « frame pas custom ».
const pwaDoc = read("docs/utilisateur/pwa-installation.md");
check("doc /docs/pwa-installation : chevron + Masquer la barre de titre + dépannage",
  pwaDoc.includes("chevron ▾") && pwaDoc.includes("Masquer la barre de titre")
  && pwaDoc.includes("La frame n'est pas custom"));

// ADR-0045 : mise à jour forcée détectée + purge des caches +
// précache limité aux assets référencés (anciens bundles accumulés en
// production ne doivent ni gonfler ni faire échouer l'installation).
const pwaTs = read("client/src/pwa.ts");
check("applyUpdate purge tous les caches avant rechargement",
  pwaTs.includes("window.caches.keys()") && pwaTs.includes("window.caches.delete(key)"));
check("vérification de mise à jour fréquente (5 min, focus, online, visible)",
  pwaTs.includes("5 * 60_000") && pwaTs.includes('window.addEventListener("focus", checkNow)')
  && pwaTs.includes('window.addEventListener("online", checkNow)'));
check("précache = assets référencés par index.html, pas tout dist/assets",
  sw.includes("referencedAssets") && !sw.includes("readdirSync(assetsDir)"));
check("navigation revalidée no-cache (jamais index périmé)",
  sw.includes('cache: "no-cache"'));
check("bandeau nouvelle version + purge annoncée",
  app.includes("Nouvelle version, recharger") && app.includes("purgera les caches"));
check("/health expose le bundle front réellement servi",
  standalone.includes("frontBundle") && standalone.includes("swVersion"));

if (failed) {
  console.error("[test-pwa] ÉCHECS ci-dessus.");
  process.exit(1);
}
console.log("[test-pwa] OK : PWA installable, frame custom overlay, SW sans cache API, standalone uniquement.");
