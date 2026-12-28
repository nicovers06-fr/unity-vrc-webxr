// PWA installable + frame custom (Window Controls Overlay) — ADR-0026,
// spec 10. Production auto-hébergée (standalone) uniquement pour
// l'installation et le service worker : dans l'espace Muse hébergé
// (iframe), rien n'est enregistré et le menu Help explique d'installer
// depuis la production. Le service worker (template server/pwa-sw.mjs,
// généré et servi dynamiquement en /sw.js par le standalone, version et
// précache calculés depuis le dist) ne cache que l'interface :
// jamais /actions, /ai, /relay, /health ni /docs (rooms, secrets,
// données vivantes). Frame custom : quand l'overlay est actif, la barre
// de menus Unity devient la barre de titre de la fenêtre installée
// (zone draggable app-region, contrôles no-drag, espace réservé aux
// boutons système — minimiser/agrandir/fermer restent ceux de l'OS,
// aucun faux bouton maison qui ne fermerait pas).
//
// Frame custom = vraie barre de titre SÉPARÉE au-dessus de la barre
// de menus (correction littérale de Nicolas : « Parceque la frame
// custom pour toi c'est la top bar de menu ? Pas du tout ! Il faut
// refaire la top bar avec le titre de l'app et tout ») : logo, titre
// de l'application, projet/room, zone draggable, boutons système
// composés dans le design. La barre de menus reste en dessous,
// inchangée. Affichage (règle de Nicolas : « Tant qu'on ne cache pas
// la frame, n'affiche pas la custom topbar ») : la barre de titre
// maison ne s'affiche que lorsque la frame système est cachée
// (windowControlsOverlay.visible = true) ; PWA installée sans overlay
// = pas de custom topbar (bandeau chevron pour guider l'activation) ;
// onglet navigateur = absente (pas de fausse frame), aperçu explicite
// excepté ; téléphone spectateur = jamais.
//
// Piège Chromium stable (retour Nicolas : « Mais la frame est pas
// custom là », dans l'app PWA installée) : le manifest rend l'overlay
// POSSIBLE, mais la fenêtre installée s'ouvre avec la barre de titre
// système tant que l'utilisateur n'a pas activé l'overlay via le
// chevron ▾ dans le coin de la fenêtre (« Masquer la barre de
// titre »), choix ensuite mémorisé par app. État détecté :
// installée + API windowControlsOverlay présente + visible=false →
// bandeau d'aide dismissible (mémorisé localement, réaffichable via
// Help), jamais affiché en onglet, sur téléphone, ni overlay actif.
import { useCallback, useEffect, useRef, useState } from "react";

export type PwaDisplayMode =
  | "window-controls-overlay"
  | "standalone"
  | "minimal-ui"
  | "fullscreen"
  | "browser";

export interface TitlebarRect { x: number; y: number; width: number; height: number }

/**
 * État de la frame custom, pour distinguer les trois situations que
 * l'utilisateur confond sinon (« la frame est pas custom là ») :
 * - "active" : overlay visible (frame système cachée), custom topbar affichée ;
 * - "available" : app installée, API présente, mais overlay pas encore
 *   activé (chevron ▾ > « Masquer la barre de titre » à cliquer) ;
 * - "unsupported" : app installée sans API overlay (Firefox/Safari/
 *   mobile) : fenêtre classique, rien à activer ;
 * - "browser" : onglet navigateur classique (ou espace Muse intégré).
 */
export type FrameCustomState = "active" | "available" | "unsupported" | "browser";

export interface PwaState {
  displayMode: PwaDisplayMode;
  /** Fenêtre installée (standalone / overlay / minimal-ui / iOS). */
  installed: boolean;
  /** API navigator.windowControlsOverlay présente (Chrome/Edge bureau). */
  overlaySupported: boolean;
  /** Window Controls Overlay actif : frame custom affichée. */
  overlayVisible: boolean;
  /** Synthèse frame custom (voir FrameCustomState). */
  frameCustom: FrameCustomState;
  /** Zone libre de la barre de titre (hors boutons système), si connue. */
  titlebarRect: TitlebarRect | null;
  /** beforeinstallprompt reçu : installation proposable en un clic. */
  canInstall: boolean;
  /** Nouvelle version du service worker en attente d'activation. */
  updateAvailable: boolean;
  /** Service worker enregistré (standalone uniquement). */
  swRegistered: boolean;
}

// ---- Helpers purs (testés par client/test-pwa.ts) ----

const DISPLAY_MODES: PwaDisplayMode[] = [
  "window-controls-overlay", "standalone", "minimal-ui", "fullscreen",
];

export function detectDisplayMode(
  matches: (query: string) => boolean,
  iosStandalone: boolean,
): PwaDisplayMode {
  for (const mode of DISPLAY_MODES) {
    if (matches(`(display-mode: ${mode})`)) return mode;
  }
  // Safari iOS : pas de display-mode, navigator.standalone fait foi.
  if (iosStandalone) return "standalone";
  return "browser";
}

export function isInstalledDisplayMode(mode: PwaDisplayMode): boolean {
  // fullscreen exclu : F11 dans un navigateur classique le déclenche
  // aussi, ce n'est pas une preuve d'installation.
  return mode === "window-controls-overlay" || mode === "standalone" || mode === "minimal-ui";
}

/** Synthèse frame custom à partir des signaux bruts (testée). */
export function frameCustomState(opts: {
  installed: boolean;
  overlaySupported: boolean;
  overlayVisible: boolean;
}): FrameCustomState {
  if (opts.overlayVisible) return "active";
  if (!opts.installed) return "browser";
  return opts.overlaySupported ? "available" : "unsupported";
}

/** Texte unique du bandeau / menu Help / WebMCP (même aide partout). */
export const FRAME_CUSTOM_HINT_TEXT =
  "Frame custom : clique le chevron ▾ en haut à droite de la fenêtre, puis « Masquer la barre de titre » pour cacher la frame système et afficher la barre de titre maison (logo, titre de l'app, projet) à sa place — tant que la frame n'est pas cachée, la custom topbar reste masquée. Chrome/Edge mémorise ce choix pour l'application, à chaque ouverture.";

/**
 * Barre de titre maison visible ? Règle de Nicolas : « Tant qu'on ne
 * cache pas la frame, n'affiche pas la custom topbar ». Elle ne
 * s'affiche donc que lorsque la frame système est cachée
 * (windowControlsOverlay.visible = true, overlay actif : elle occupe
 * alors la zone de titre). PWA installée sans overlay : pas de
 * custom topbar (le bandeau chevron guide l'activation). Onglet
 * navigateur : jamais, sauf aperçu explicite demandé (Help > Aperçu
 * de la frame custom). Téléphone : jamais.
 */
export function shouldShowCustomTitlebar(opts: {
  overlayVisible: boolean;
  preview: boolean;
  isPhone: boolean;
}): boolean {
  return (opts.overlayVisible || opts.preview) && !opts.isPhone;
}

/**
 * Bandeau d'activation : uniquement app installée + overlay possible
 * mais pas activé, hors téléphone (spectateur, jamais de frame), et
 * tant que l'utilisateur ne l'a pas fermé (mémorisé localement,
 * réaffichable via Help > Frame custom…).
 */
export function shouldShowFrameCustomHint(opts: {
  frameCustom: FrameCustomState;
  dismissed: boolean;
  isPhone: boolean;
}): boolean {
  return opts.frameCustom === "available" && !opts.dismissed && !opts.isPhone;
}

/** Fermeture du bandeau : localStorage du navigateur uniquement. */
export const FRAME_CUSTOM_HINT_KEY = "unity-vrc-frame-custom-hint-dismissed";

export function readFrameCustomHintDismissed(
  storage: Pick<Storage, "getItem"> | null,
): boolean {
  try {
    return storage?.getItem(FRAME_CUSTOM_HINT_KEY) === "1";
  } catch {
    return false; // stockage bloqué : le bandeau reste fermable en session
  }
}

export function writeFrameCustomHintDismissed(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  dismissed: boolean,
): void {
  try {
    if (dismissed) storage?.setItem(FRAME_CUSTOM_HINT_KEY, "1");
    else storage?.removeItem(FRAME_CUSTOM_HINT_KEY);
  } catch { /* stockage bloqué/plein : état de session seulement */ }
}

/**
 * Le service worker ne s'enregistre que sur le serveur auto-hébergé
 * (standalone), en contexte sécurisé (https ou localhost), en fenêtre
 * de premier niveau (jamais dans l'iframe de l'espace Muse hébergé,
 * dont l'URL interne n'est ni installable ni partageable).
 */
export function shouldRegisterServiceWorker(opts: {
  standalone: boolean;
  secureContext: boolean;
  hasServiceWorker: boolean;
  topLevel: boolean;
}): boolean {
  return opts.standalone && opts.secureContext && opts.hasServiceWorker && opts.topLevel;
}

/**
 * Hauteur de la barre de titre maison, séparée au-dessus de la barre
 * de menus (qui reste inchangée en dessous). En overlay actif elle
 * occupe la zone titlebar-area et déborde dessous si besoin (44 px
 * min) : logo, titre de l'app, projet/room — une vraie frame
 * d'application desktop, pas la topbar de menus recyclée.
 */
export const TITLEBAR_MIN_HEIGHT = 44;

export interface TitlebarInsets {
  paddingLeft: number;
  paddingRight: number;
  /** Hauteur totale de la barre de titre maison (≥ zone système). */
  height: number;
  /** Décalage haut de la zone libre (env(titlebar-area-y)). */
  top: number;
  /** Hauteur à réserver dans le flux sous la barre fixe (top+height). */
  spacerHeight: number;
}

/**
 * Marges de la barre de titre custom à partir de la zone libre renvoyée
 * par Window Controls Overlay : on réserve la place des boutons
 * système (à droite sous Windows, à gauche sous macOS selon rect.x)
 * pour que menus et infos projet ne passent jamais dessous. La barre
 * elle-même est en position fixed sur la zone titlebar-area
 * (theme.css, env(titlebar-area-*) en repli) ; spacerHeight réserve
 * sa place dans le flux pour que l'éditeur commence dessous.
 */
export function titlebarInsets(
  rect: TitlebarRect | null,
  viewportWidth: number,
): TitlebarInsets {
  if (!rect || rect.width <= 0) {
    return {
      paddingLeft: 8, paddingRight: 8, top: 0,
      height: TITLEBAR_MIN_HEIGHT, spacerHeight: TITLEBAR_MIN_HEIGHT,
    };
  }
  const height = Math.max(TITLEBAR_MIN_HEIGHT, rect.height);
  const top = Math.max(0, rect.y);
  return {
    paddingLeft: Math.max(8, rect.x + 8),
    paddingRight: Math.max(8, viewportWidth - (rect.x + rect.width) + 8),
    height,
    top,
    spacerHeight: top + height,
  };
}

/** Fichiers ouverts par l'app installée (file_handlers du manifest). */
export function launchFileKind(fileName: string): "zip" | "scene" | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".zip")) return "zip";
  if (lower.endsWith(".unity") || lower.endsWith(".json")) return "scene";
  return null;
}

/**
 * Chemins jamais mis en cache par le service worker (miroir de la liste
 * du template server/pwa-sw.mjs, vérifié par client/test-pwa.ts) :
 * API des rooms, proxy IA, relais, santé, documentation vivante.
 */
export const SW_BYPASS_PREFIXES = ["/actions", "/ai/", "/relay", "/health", "/docs", "/vscode"] as const;

export function isServiceWorkerBypassPath(pathname: string): boolean {
  return SW_BYPASS_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`) || pathname === prefix);
}

// ---- APIs navigateur non typées dans lib.dom ----

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface WindowControlsOverlayLike {
  visible: boolean;
  getTitlebarAreaRect: () => TitlebarRect;
  addEventListener: (type: "geometrychange", listener: () => void) => void;
  removeEventListener: (type: "geometrychange", listener: () => void) => void;
}

interface LaunchParamsLike {
  files?: { getFile: () => Promise<File> }[];
}

function windowControlsOverlay(): WindowControlsOverlayLike | null {
  const nav = navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlayLike };
  return nav.windowControlsOverlay ?? null;
}

function readPwaSnapshot(): Pick<PwaState, "displayMode" | "installed" | "overlaySupported" | "overlayVisible" | "frameCustom" | "titlebarRect"> {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const displayMode = detectDisplayMode((q) => window.matchMedia(q).matches, iosStandalone);
  const overlay = windowControlsOverlay();
  const overlaySupported = overlay !== null;
  const overlayVisible = Boolean(overlay?.visible) || displayMode === "window-controls-overlay";
  const installed = isInstalledDisplayMode(displayMode);
  let titlebarRect: TitlebarRect | null = null;
  if (overlayVisible && overlay) {
    try {
      const r = overlay.getTitlebarAreaRect();
      titlebarRect = { x: r.x, y: r.y, width: r.width, height: r.height };
    } catch { /* rect indisponible : marges par défaut via env() CSS */ }
  }
  return {
    displayMode, installed, overlaySupported, overlayVisible,
    frameCustom: frameCustomState({ installed, overlaySupported, overlayVisible }),
    titlebarRect,
  };
}

export interface UsePwa {
  state: PwaState;
  /** Déclenche l'invite d'installation du navigateur. Renvoie l'issue. */
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  /** Active la nouvelle version en attente puis recharge la page. */
  applyUpdate: () => void;
  /** Force une vérification de mise à jour du service worker. */
  checkForUpdate: () => Promise<boolean>;
}

/**
 * État PWA de l'éditeur. `standalone` vient de loadServerConfig (serveur
 * auto-hébergé) : tant qu'il est faux, aucun service worker n'est
 * enregistré (espace Muse). `onLaunchFiles` reçoit les fichiers
 * ouverts depuis l'OS par l'app installée (.zip projet, .unity/.json).
 */
export function usePwa(opts: {
  standalone: boolean;
  onLaunchFiles: (files: File[]) => void;
  log: (text: string, type?: "log" | "warning" | "error") => void;
}): UsePwa {
  const { standalone, log } = opts;
  const onLaunchFilesRef = useRef(opts.onLaunchFiles);
  onLaunchFilesRef.current = opts.onLaunchFiles;
  const [snapshot, setSnapshot] = useState(readPwaSnapshot);
  const [canInstall, setCanInstall] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [swRegistered, setSwRegistered] = useState(false);
  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const applyingUpdateRef = useRef(false);

  // Display mode + overlay : suit installation, bascule plein écran et
  // géométrie de la barre de titre (redimensionnement, boutons OS).
  useEffect(() => {
    const refresh = () => setSnapshot(readPwaSnapshot());
    refresh();
    const queries = DISPLAY_MODES.map((mode) => window.matchMedia(`(display-mode: ${mode})`));
    for (const mq of queries) mq.addEventListener("change", refresh);
    const overlay = windowControlsOverlay();
    overlay?.addEventListener("geometrychange", refresh);
    window.addEventListener("resize", refresh);
    return () => {
      for (const mq of queries) mq.removeEventListener("change", refresh);
      overlay?.removeEventListener("geometrychange", refresh);
      window.removeEventListener("resize", refresh);
    };
  }, []);

  // Invite d'installation : capturée dès qu'elle arrive (elle peut
  // précéder la réponse loadServerConfig), mais jamais déclenchée hors
  // standalone — le menu Help gère ce cas avec un message clair.
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      installPromptRef.current = event as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    const onInstalled = () => {
      installPromptRef.current = null;
      setCanInstall(false);
      setSnapshot(readPwaSnapshot());
      log("Application installée : elle s'ouvre désormais dans sa propre fenêtre. Frame custom (Chrome/Edge bureau) : tant que la frame système n'est pas cachée, la custom topbar reste masquée ; clique le chevron ▾ en haut à droite de la fenêtre puis « Masquer la barre de titre » pour l'afficher à la place de la frame système — le choix est mémorisé par app.");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [log]);

  // Fichiers ouverts depuis l'OS (file_handlers) : .zip = projet,
  // .unity/.json = scène — mêmes chemins que File > Open.
  useEffect(() => {
    const launchQueue = (window as Window & {
      launchQueue?: { setConsumer: (consumer: (params: LaunchParamsLike) => void) => void };
    }).launchQueue;
    if (!launchQueue) return;
    launchQueue.setConsumer((params) => {
      const handles = params.files ?? [];
      if (!handles.length) return;
      void Promise.all(handles.map((h) => h.getFile()))
        .then((files) => onLaunchFilesRef.current(files))
        .catch((err: unknown) => {
          log(`Ouverture de fichier par l'application installée refusée : ${err instanceof Error ? err.message : String(err)}`, "error");
        });
    });
  }, [log]);

  // Service worker : standalone uniquement. Mise à jour propre : la
  // nouvelle version attend, l'UI propose le rechargement, aucun
  // remplacement silencieux en pleine édition, aucun piège de version
  // périmée (sw.js servi en no-cache, vérification périodique).
  useEffect(() => {
    if (!shouldRegisterServiceWorker({
      standalone,
      secureContext: window.isSecureContext,
      hasServiceWorker: "serviceWorker" in navigator,
      topLevel: window.top === window.self,
    })) return;
    let cancelled = false;
    const onControllerChange = () => {
      if (applyingUpdateRef.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    void navigator.serviceWorker.register("./sw.js", { scope: "./" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        setSwRegistered(true);
        const watchInstalling = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            // installed + un contrôleur existant = mise à jour prête,
            // pas première installation.
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
              log("Nouvelle version de l'application disponible : recharge quand tu veux (bandeau en haut de l'éditeur ou Help > Mettre à jour l'application). Rien n'est remplacé sans ton accord.");
            }
          });
        };
        if (registration.waiting && navigator.serviceWorker.controller) setUpdateAvailable(true);
        registration.addEventListener("updatefound", () => watchInstalling(registration.installing));
        void registration.update().catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          log(`Service worker PWA non enregistré (démarrage hors-ligne indisponible, éditeur inchangé) : ${err instanceof Error ? err.message : String(err)}`, "warning");
        }
      });
    // Vérification forcée et fréquente (ADR-0045, « ça a rien
    // changé ») : au démarrage (ci-dessus), au retour au premier plan,
    // au retour en ligne, au focus fenêtre, puis toutes les 5 minutes.
    // sw.js est servi en no-cache : registration.update() voit donc
    // tout nouveau déploiement sans attendre le cycle navigateur.
    const periodic = window.setInterval(() => {
      void registrationRef.current?.update().catch(() => undefined);
    }, 5 * 60_000);
    const checkNow = () => {
      void registrationRef.current?.update().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") checkNow();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", checkNow);
    window.addEventListener("online", checkNow);
    return () => {
      cancelled = true;
      window.clearInterval(periodic);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", checkNow);
      window.removeEventListener("online", checkNow);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, [standalone, log]);

  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const deferred = installPromptRef.current;
    if (!deferred) return "unavailable";
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") {
      installPromptRef.current = null;
      setCanInstall(false);
    }
    return choice.outcome;
  }, []);

  const applyUpdate = useCallback(() => {
    // Bandeau « Nouvelle version, recharger » (ADR-0045) : purge de
    // TOUS les caches de l'origine avant activation/rechargement, pour
    // qu'aucun ancien bundle ne survive dans un cache orphelin. Le
    // nouveau service worker reprécachera l'interface à l'activation.
    void (async () => {
      try {
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((key) => window.caches.delete(key)));
        }
      } catch { /* purge refusée : l'activation purge aussi les anciennes versions */ }
      const waiting = registrationRef.current?.waiting;
      if (!waiting) {
        window.location.reload();
        return;
      }
      applyingUpdateRef.current = true;
      waiting.postMessage({ type: "SKIP_WAITING" });
      // Filet : si controllerchange ne vient pas (SW déjà actif), recharge.
      window.setTimeout(() => window.location.reload(), 1500);
    })();
  }, []);

  const checkForUpdate = useCallback(async (): Promise<boolean> => {
    const registration = registrationRef.current;
    if (!registration) return false;
    await registration.update();
    return Boolean(registration.waiting || registration.installing);
  }, []);

  return {
    state: { ...snapshot, canInstall, updateAvailable, swRegistered },
    promptInstall,
    applyUpdate,
    checkForUpdate,
  };
}
