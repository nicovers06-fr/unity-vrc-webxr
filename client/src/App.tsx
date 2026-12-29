// Éditeur de map Unity WebXR / VRChat — disposition, UX, UI et DX calquées sur
// l'éditeur Unity par défaut : menus File/Edit/Assets/GameObject/Component/
// Window/Multi/IA/Help, Hierarchy à gauche, Scene/Game au centre, Inspector à droite
// (aucun onglet IA par défaut : menu IA > toggle panneau, agent activé),
// Project + Console (+ Room) en bas, raccourcis Q/W/E/R, Ctrl+D, Ctrl+Z/Y, F…
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Box, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Circle, Copy, Download, Eye, EyeOff,
  File, Flag, Folder, GripVertical, Hand, Headset, Lightbulb, Magnet, Mic, MicOff, MoreVertical, Move,
  HelpCircle, Link2, LogOut, Minus, Pause, Play, Plus, RotateCw, Save, Scale, Search, Settings, SquareCode, StepForward, Trash2,
  Undo2, Redo2, Upload, Users, Volume2, X,
} from "lucide-react";
import { Editor3D, VR_CONTROL_LINES, xrBlockedByPermissionsPolicy, type Presence, type ToolMode } from "./Editor3D";
import { SceneCompass } from "./SceneCompass";
import { SCENE_AXIS_VIEWS } from "./sceneCompassModel";
import {
  ALL_KINDS, DEFAULT_GROUND_TEXTURE_ID, DEFAULT_GROUND_TEXTURE_LABEL,
  INTERACTION_METHODS, LAYERS, READY_TO_PLACE_GROUPS, SDK_PREFABS, TAGS,
  UNITY_REFERENCE_LABEL, VRC_COMPONENT_CATALOG, applyFloorSkinIfLegacyDefault,
  applyVrcSettings, buildUnityExport,
  cleanProjectName, collectImportedSourceGuids, defaultScene, descendants,
  downloadBlob, emptyScene, findSpawnObject,
  isLightKind, isMeshKind, isVrcComponentEnabled, isVrcWorldObject, kindLabel,
  makeReadyObjects, makeSdkPrefabObjects,
  materialName, newId, normalizeInteraction, normalizeVrc,
  objectMaterialSlots, parseSceneJson, parseUnityYaml,
  sdkPrefabById, setVrcComponentEnabled,
  validateVRChat, vrcBudgets, zipFiles, type GameObjectData, type InteractionMethod,
  type InteractionSettings, type Kind,
  type ProjectPrefab, type SceneData, type SdkPrefabId, type Vec3, type VrcComponentKey,
} from "./model";
import {
  PlaySimulation, listScriptMethods, resolveInteractionFunction, type InteractableInfo,
} from "./playSim";
import { RoomNetwork, type DataMessage, type PeerInfo } from "./network";
import { applyProjectOps, diffProject } from "./projectSync";
import {
  ancestorIds, createGroup, expandedWithAncestors, hierarchyDropTarget,
  hierarchyScrollDelta, meshWorldBounds, moveInHierarchy,
  siblingIndex, siblingsOf, worldPosition,
  type HierarchyDrop,
} from "./hierarchy";
import { registerWebMcpTools, toolOk, wrapTool, type WebMcpStatus, type WebMcpTool } from "./webmcp";
import { CS_TEMPLATE, TS_TEMPLATE, cleanScriptName, compileScript, type ScriptAsset, type ScriptLanguage } from "./udon";
import { HighlightedCode, ScriptEditor } from "./ScriptEditor";
import {
  VSCODE_CHANNEL, readVsCodeSessions, reconcileVsCodeScripts, reconcileVsCodeShaders,
  scriptToVsCodeFile, shaderToVsCodeFile,
  vscodeContextKey, writeVsCodeSession, type VsCodeSession,
} from "./vscodeSync";
import { api } from "./api";
import {
  clearProjectBackup, loadProjectBackup, saveProjectBackup, type ProjectBackup,
} from "./projectBackup";
import {
  SOLO_LOCAL_STORAGE_LABEL, loadLegacySoloMigrationMarker, loadLocalSoloProject,
  saveLegacySoloMigrationMarker, saveLocalSoloProject, shouldLoadLegacySoloProject,
} from "./localSoloProject";
// Logo officiel (variante 2 : cube low-poly, casque VR, trois avatars
// boule-à-2-yeux en orbite, fond transparent), affiché dans la barre
// de titre custom (frame PWA) — pas dans la barre de menus, où les
// menus File/Edit/… commencent directement. Aucun PNG binaire dans le repo (push GitHub
// UTF-8 uniquement) :
// le logo est stocké en base64 texte (client/public-assets/) et décodé
// au build par client/build.mjs dans dist/assets/logo.png (chemin
// relatif valable dans l'espace hébergé, qui ne sert que assets/, comme
// en standalone) et dist/logo.png (URL stable /logo.png).
const logoUrl = "./assets/logo.png";
import { FIELDS } from "./fields";
import { loadStoredPseudo, storePseudo } from "./pseudoStorage";
import {
  DEFAULT_DOCK_LAYOUT, DEFAULT_EDITOR_LAYOUT, DOCK_TAB_LABELS, DOCK_ZONES,
  DOCK_ZONE_LABELS, EDITOR_LAYOUT_LIMITS, activateDockTab, clampLayoutValue,
  dockZoneOf, hasDockTab, moveDockTab, normalizeEditorLayout, readDockLayout,
  readPanelVisibility, removeAiDockTab, showAiDockTab, togglePanelVisibility,
  readEditorLayout, writeDockLayout, writeEditorLayout, writePanelVisibility,
  type DockLayout, type DockTabId, type DockZoneId, type EditorLayout,
  type PanelVisibility, type PanelZoneId,
} from "./layout";
import { LayoutSeparator } from "./LayoutSeparator";
import { AiPanel } from "./AiPanel";
import {
  importProjectZip, ProjectZipError,
  type ImportedProject,
} from "./projectZip";
import { classifyProjectDrop, dragHasFiles } from "./projectDrop";
import {
  loadImportedSourceFiles, saveImportedAssets,
} from "./importedAssetStore";
import { readAiEnabled, writeAiEnabled } from "./aiAgent";
import {
  CUSTOM_SHADER_TEMPLATE, SHADER_CATALOG, SHADER_IDS, customShaderAssetFileName,
  normalizeCustomShaders, normalizeMaterial, shaderSpec,
  validateCustomShader, type MaterialSettings, type ShaderGroup,
} from "./shaders";
import { PHONE_SPECTATOR_MESSAGE, phoneWebMcpBlocked, usePhoneMode } from "./phoneMode";
import { buildCurrentRoomLink, parseRoomLink, withRoomParam } from "./roomLink";
import {
  FRAME_CUSTOM_HINT_TEXT, launchFileKind, readFrameCustomHintDismissed,
  shouldShowCustomTitlebar, shouldShowFrameCustomHint, titlebarInsets, usePwa,
  writeFrameCustomHintDismissed,
} from "./pwa";
import {
  APP_VERSION, APP_VERSION_LABEL, IMPORTER_VERSION, outdatedImportMessage,
  readOutdatedImportDismissed, sceneImportStatus, writeOutdatedImportDismissed,
} from "./importMeta";
import {
  loadStoredSourceZip, loadStoredSourceZipMeta, saveStoredSourceZip,
  storedZipMatchesProject, type StoredSourceZipMeta,
} from "./sourceZipStore";

/** Taille lisible (o/Kio/Mio/Gio) pour la progression des gros imports. */
function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "?";
  const units = ["o", "Kio", "Mio", "Gio", "Tio"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1).replace(".", ",")} ${units[unit]}`;
}

type LogType = "log" | "warning" | "error";
interface LogEntry { id: number; type: LogType; text: string; time: string }
interface MenuItem { label: string; shortcut?: string; action?: () => void; disabled?: boolean; sep?: boolean; children?: MenuItem[]; checked?: boolean }
type Prefab = ProjectPrefab;

// 1 projet par room, et le solo à part : un projet complet = scène
// (objets + scripts) + Blueprint ID + prefabs du projet. Le projet solo
// vit 100 % en local (IndexedDB du navigateur, ADR-0037) ; chaque room
// stocke le sien dans sa ligne serveur. Les deux ne se lisent ni ne
// s'écrivent jamais l'un l'autre : créer une room en copiant le solo est
// le seul envoi du projet local vers le serveur ; rejoindre une room met
// l'enregistrement local de côté intact et affiche la map de la room,
// quitter restaure le local tel quel.
interface ProjectSnapshot { scene: SceneData; blueprintId: string; prefabs: Prefab[] }

function parsePrefabsJson(json: string): Prefab[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (pf): pf is Prefab => Boolean(pf) && typeof pf === "object"
          && typeof (pf as Prefab).name === "string" && Boolean((pf as Prefab).data),
      )
      // Prefab Floor resté à l'ancien preset exact : même skin que la
      // scène relue (ADR-0032), matériau personnalisé intact.
      .map((pf) => ({
        ...pf,
        data: applyFloorSkinIfLegacyDefault({ ...pf.data, vrc: normalizeVrc(pf.data.vrc) }),
      }));
  } catch { return []; }
}
const cloneProject = (project: ProjectSnapshot): ProjectSnapshot => structuredClone(project);
const projectFingerprint = (project: ProjectSnapshot): string => JSON.stringify({
  scene: project.scene, blueprintId: project.blueprintId, prefabs: project.prefabs,
});

const PLAYER_COLORS = ["#ff7a1a", "#2dd4ee", "#4ade80", "#f472b6", "#facc15", "#a78bfa", "#fb7185", "#38bdf8"];
// Persistance des projets (ADR-0037) : le SOLO est 100 % local
// (IndexedDB de ce navigateur, localSoloProject.ts), pour le propriétaire
// comme pour un invité — aucune action serveur ne le sauvegarde, et il
// n'est envoyé au serveur qu'au moment où l'utilisateur décide de créer
// une room en le copiant comme projet de room. createRoom/joinRoom/
// saveScene/getScene = projet de LA room concernée, côté serveur.
// Rejoindre une room ne touche pas l'enregistrement local : il est mis de
// côté intact, la map de la room s'affiche/s'édite, puis le local est
// restauré tel quel à la sortie. Migration douce : un ancien solo serveur
// est récupéré une fois (propriétaire, navigateur sans projet local),
// écrit en local, puis purgé côté serveur. Autres états strictement
// locaux : tailles/docking/panneaux (layout.ts, localStorage), pseudo
// (pseudoStorage.ts) et copie de secours IndexedDB (ADR-0036) en cas
// d'échec de sauvegarde — jamais synchronisés avec une room.

function NumField({ label, value, onCommit, step = 0.1, ariaLabel }: { label: string; value: number; onCommit: (v: number) => void; step?: number; ariaLabel?: string }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const v = Number(text.replace(",", "."));
    if (Number.isFinite(v)) onCommit(v);
    setText(null);
  };
  return (
    <label className="flex items-center gap-1 min-w-0 flex-1">
      <span className="text-[11px] text-[var(--dim)] w-3 flex-none">{label}</span>
      <input
        aria-label={ariaLabel ?? label}
        className="field mono w-full"
        type="number"
        step={step}
        value={text ?? String(Math.round(value * 1000) / 1000)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
    </label>
  );
}

function Vec3Field({ label, value, onCommit }: { label: string; value: Vec3; onCommit: (v: Vec3) => void }) {
  const set = (i: number) => (v: number) => {
    const next = [...value] as Vec3;
    next[i] = v;
    onCommit(next);
  };
  return (
    <div className="vec3-row flex items-center gap-2 py-0.5">
      <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">{label}</span>
      <NumField label="X" value={value[0]} onCommit={set(0)} />
      <NumField label="Y" value={value[1]} onCommit={set(1)} />
      <NumField label="Z" value={value[2]} onCommit={set(2)} />
    </div>
  );
}

function MenuList({ items, close }: { items: MenuItem[]; close: () => void }) {
  const [openSub, setOpenSub] = useState<string | null>(null);
  return (
    <div className="py-1 min-w-[230px]">
      {items.map((item, i) =>
        item.sep ? (
          <div key={i} className="menu-sep" />
        ) : (
          <div key={i} className="relative" onMouseEnter={() => setOpenSub(item.children ? item.label : null)}>
            <button
              type="button"
              className="menu-item"
              disabled={item.disabled}
              onClick={() => {
                if (item.children) setOpenSub(openSub === item.label ? null : item.label);
                else { item.action?.(); close(); }
              }}
            >
              <span className="flex items-center gap-2">
                {item.checked !== undefined && <span className="w-3.5">{item.checked ? <Check size={13} /> : null}</span>}
                {item.label}
              </span>
              <span className="text-[11px] text-[var(--dim)] flex items-center gap-1">
                {item.shortcut}
                {item.children && <ChevronRight size={13} />}
              </span>
            </button>
            {item.children && openSub === item.label && (
              // Défilement seulement si la liste est terminale : un
              // overflow sur un niveau intermédiaire clipperait le
              // sous-menu suivant (groupes prêts à poser).
              <div className={`menu-sub absolute left-full top-0 z-50 bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm${item.children.some((c) => c.children) ? "" : " menu-sub-scroll"}`}>
                <MenuList items={item.children} close={close} />
              </div>
            )}
          </div>
        ),
      )}
    </div>
  );
}

function KindIcon({ kind }: { kind: Kind }) {
  if (isLightKind(kind)) return <Lightbulb size={13} className="text-amber-300 flex-none" />;
  if (kind === "camera") return <Camera size={13} className="text-sky-300 flex-none" />;
  if (kind === "spawn") return <Flag size={13} className="text-green-400 flex-none" />;
  if (kind === "sphere" || kind === "capsule") return <Circle size={13} className="text-[var(--dim)] flex-none" />;
  return <Box size={13} className="text-[var(--dim)] flex-none" />;
}

// Joystick tactile du mode Play téléphone : glisser le pouce déplace
// l'avatar (strafe/avance analogiques), relâcher arrête. Le regard se
// fait en glissant ailleurs sur la vue 3D, l'interaction en touchant
// l'objet.
function PhoneJoystick({ onMove }: { onMove: (x: number, z: number) => void }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointer = useRef<number | null>(null);
  const update = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const max = rect.width / 2 - 14;
    const len = Math.hypot(dx, dy);
    const scale = len > max && len > 0 ? max / len : 1;
    const kx = dx * scale;
    const ky = dy * scale;
    setKnob({ x: kx, y: ky });
    onMove(kx / max, -ky / max);
  };
  const release = () => {
    activePointer.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };
  return (
    <div
      role="application"
      aria-label="Joystick de déplacement Play"
      className="absolute left-3 bottom-14 z-20 w-[104px] h-[104px] rounded-full bg-black/40 border border-white/25 touch-none"
      onPointerDown={(e) => {
        activePointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => { if (activePointer.current === e.pointerId) update(e); }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 w-11 h-11 rounded-full bg-white/35 border border-white/50"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
}

export function App() {
  const [scene, setSceneState] = useState<SceneData>(() => defaultScene());
  // null = pas encore chargé ; true = propriétaire (préférences relais +
  // migration de l'ancien solo) ; false = invité. Dans les deux cas, le
  // projet solo est sauvegardé localement dans ce navigateur.
  const [isOwner, setIsOwner] = useState<boolean | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<ToolMode>("translate");
  const [snapOn, setSnapOn] = useState(false);
  const [snapInc, setSnapInc] = useState(0.5);
  const [playState, setPlayState] = useState<"edit" | "play" | "paused">("edit");
  // Mode téléphone (phoneMode.ts, seuil documenté : largeur < 768 px, ou
  // tactile + hauteur ≤ 500 px en paysage) : vue 3D plein écran seule,
  // aucun panneau ni menu d'édition, spectateur strict en édition (voir
  // les gardes phoneRef ci-dessous), Play tactile possible. Tablette
  // (≥ 768 px) et PC : interface et droits inchangés.
  const isPhone = usePhoneMode();
  const phoneRef = useRef(isPhone);
  phoneRef.current = isPhone;
  // Simulation Play : interactif visé (libellé façon VRChat) + proximité.
  const [playHover, setPlayHover] = useState<InteractableInfo | null>(null);
  const [playProximity, setPlayProximity] = useState<InteractableInfo | null>(null);
  // Docking des onglets façon Unity : disposition STRICTEMENT LOCALE
  // (layout.ts, localStorage), jamais synchronisée avec la room.
  const [initialAiEnabled] = useState<boolean>(() => readAiEnabled());
  const [initialDock] = useState<DockLayout>(() => {
    const dock = readDockLayout();
    // Onglet IA uniquement si agent activé ET panneau sélectionné dans
    // le menu IA : sinon (défaut, ancienne disposition migrée, agent
    // désactivé) aucun onglet IA, où qu'il ait été docké.
    return initialAiEnabled && dock.aiPanelSelected ? dock : removeAiDockTab(dock);
  });
  const [dock, setDock] = useState<DockLayout>(initialDock);
  const dockRef = useRef(dock);
  dockRef.current = dock;
  const initialViewport: "scene" | "game" =
    initialDock.active[dockZoneOf(initialDock, "game")] === "game"
    && initialDock.active[dockZoneOf(initialDock, "scene")] !== "scene" ? "game" : "scene";
  const [centerTab, setCenterTab] = useState<"scene" | "game">(initialViewport);
  // Scene et Game partagent le même canvas WebGL : l'onglet qui héberge
  // la vue 3D est le dernier des deux activé, où qu'il soit docké.
  const [viewportTab, setViewportTab] = useState<"scene" | "game">(initialViewport);
  const [bottomTab, setBottomTab] = useState<"project" | "console" | "room" | "vrcsdk" | "scripts">(
    () => {
      const active = initialDock.active.bottom;
      return active === "console" || active === "room" || active === "vrcsdk" || active === "scripts"
        ? active : "project";
    },
  );
  const [tabDrag, setTabDrag] = useState<{
    tab: DockTabId; fromZone: DockZoneId; x: number; y: number;
    dropZone: DockZoneId | null; dropIndex: number;
  } | null>(null);
  const tabDragRef = useRef<{
    tab: DockTabId; fromZone: DockZoneId; startX: number; startY: number;
    pointerId: number; dragging: boolean;
    dropZone: DockZoneId | null; dropIndex: number;
  } | null>(null);
  const suppressTabClickRef = useRef(0);
  // Panneaux gauche/droite/bas ouverts ou fermés (desktop/tablette :
  // petits boutons détachés + swipe, voir theme.css) : état STRICTEMENT
  // LOCAL à ce navigateur (layout.ts, localStorage), jamais synchronisé
  // avec la room. Fermer ne touche ni la taille mémorisée (réouverture
  // à la taille précédente) ni le docking des onglets.
  const [panels, setPanels] = useState<PanelVisibility>(() => readPanelVisibility());
  const panelsRef = useRef(panels);
  panelsRef.current = panels;
  const showHierarchy = panels.left;
  const showInspector = panels.right;
  const showBottom = panels.bottom;
  // Phase d'animation swipe par zone (fermeture : le panneau reste monté
  // le temps de glisser hors de sa zone qui se replie ; ouverture : il
  // glisse depuis son bord pendant que la zone se déplie).
  const [panelAnim, setPanelAnim] = useState<Partial<Record<PanelZoneId, "closing" | "opening">>>({});
  const panelAnimTimers = useRef<Partial<Record<PanelZoneId, number>>>({});
  const setPanelVisible = useCallback((zone: PanelZoneId, visible: boolean) => {
    if (panelsRef.current[zone] === visible) return;
    const next = togglePanelVisibility(panelsRef.current, zone, visible);
    panelsRef.current = next;
    setPanels(next);
    writePanelVisibility(next);
    const reduced = typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = panelAnimTimers.current[zone];
    if (timer !== undefined) window.clearTimeout(timer);
    if (reduced) {
      setPanelAnim((prev) => ({ ...prev, [zone]: undefined }));
      return;
    }
    const phase = visible ? "opening" : "closing";
    setPanelAnim((prev) => ({ ...prev, [zone]: phase }));
    panelAnimTimers.current[zone] = window.setTimeout(() => {
      setPanelAnim((prev) => (prev[zone] === phase ? { ...prev, [zone]: undefined } : prev));
    }, 300);
  }, []);
  const setShowHierarchy = useCallback((visible: boolean) => setPanelVisible("left", visible), [setPanelVisible]);
  const setShowInspector = useCallback((visible: boolean) => setPanelVisible("right", visible), [setPanelVisible]);
  const setShowBottom = useCallback((visible: boolean) => setPanelVisible("bottom", visible), [setPanelVisible]);
  useEffect(() => () => {
    for (const timer of Object.values(panelAnimTimers.current)) {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  }, []);
  const [mobilePanel, setMobilePanel] = useState<"none" | "hierarchy" | "inspector" | "bottom">("none");
  // Tailles des zones : état STRICTEMENT LOCAL à ce navigateur (voir
  // layout.ts). Ni le projet, ni les ops P2P, ni le snapshot de room ne
  // les contiennent : chaque créateur garde sa propre disposition.
  const [layout, setLayout] = useState<EditorLayout>(() => readEditorLayout());
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logFilters, setLogFilters] = useState<Record<LogType, boolean>>({ log: true, warning: true, error: true });
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState(0);
  const menuHoverSwitch = useRef<{ name: string; at: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string | null } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [hierSearch, setHierSearch] = useState("");
  const hierSearchRef = useRef(hierSearch);
  hierSearchRef.current = hierSearch;
  // Sélection Scene -> Hierarchy (ADR-0049) : tick incrémenté à chaque
  // clic 3D (même objet déjà sélectionné = re-révélation), ligne mise
  // en avant brièvement (ping) quand elle a dû être dépliée/scrollée.
  const [sceneSelectTick, setSceneSelectTick] = useState(0);
  const [hierPingId, setHierPingId] = useState<string | null>(null);
  const revealedKeyRef = useRef("");
  const revealedTickRef = useRef(0);
  // Séquence de sélection : re-sélectionner le même objet après en
  // avoir sélectionné un autre (Project, WebMCP…) doit re-révéler,
  // même si ancêtres et tick Scene n'ont pas changé.
  const lastRevealSelectedRef = useRef<string | null>(null);
  const revealSeqRef = useRef(0);
  // Drag & drop Hierarchy (ADR-0033) : pointeur souris/tactile, seuil
  // 6 px, fantôme + indicateur d'insertion / cible « sur l'objet ».
  const [hierDrag, setHierDrag] = useState<{
    id: string; name: string; x: number; y: number;
    targetId: string | null; drop: HierarchyDrop | null; rootDrop: boolean;
  } | null>(null);
  const hierDragRef = useRef<{
    id: string; startX: number; startY: number; pointerId: number;
    dragging: boolean; drop: HierarchyDrop | null;
  } | null>(null);
  const suppressHierClickRef = useRef(0);
  useEffect(() => {
    if (!hierDrag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hierDragRef.current = null;
        setHierDrag(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hierDrag]);
  const [projectFolder, setProjectFolder] = useState("Assets");
  // Prefabs officiels du SDK (Packages > VRChat SDK - Worlds > Prefabs) :
  // recherche + prefab sélectionné dans le panneau Project.
  const [sdkPrefabSearch, setSdkPrefabSearch] = useState("");
  const [selectedSdkPrefabId, setSelectedSdkPrefabId] = useState<SdkPrefabId | null>(null);
  const [compOpen, setCompOpen] = useState<Record<string, boolean>>({});
  const [compMenu, setCompMenu] = useState<string | null>(null);
  const [addCompOpen, setAddCompOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Agent IA (menu IA de la topbar) : activable/désactivable, état
  // STRICTEMENT LOCAL à ce navigateur (aiAgent.ts), jamais synchronisé
  // avec la room. Désactivé = aucun onglet IA, aucun appel LanguageModel
  // ni Gemini, aucun téléchargement de modèle. Activer ne suffit pas :
  // l'onglet IA n'apparaît que si le toggle « Afficher le panneau IA »
  // du menu IA est actif — il se place alors en zone de droite,
  // déplaçable ensuite comme les autres. aiPanelOpen = toggle actif
  // (onglet présent), pas seulement au premier plan.
  const [aiEnabled, setAiEnabled] = useState<boolean>(initialAiEnabled);
  const aiEnabledRef = useRef(aiEnabled);
  aiEnabledRef.current = aiEnabled;
  const [aiPanelOpen, setAiPanelOpen] = useState<boolean>(
    () => initialAiEnabled && initialDock.aiPanelSelected && hasDockTab(initialDock, "ai"),
  );
  // Nœud hôte stable du chat IA (même principe que le canvas 3D) : le
  // panneau est rendu en portail dedans et le nœud est déplacé tel quel
  // dans l'onglet IA quand il est au premier plan — changer d'onglet ou
  // déplacer l'onglet IA de zone ne perd ni la conversation ni un
  // streaming en cours.
  const aiHostRef = useRef<HTMLDivElement | null>(null);
  if (aiHostRef.current === null && typeof document !== "undefined") {
    const node = document.createElement("div");
    node.className = "flex flex-1 min-h-0 min-w-0";
    aiHostRef.current = node;
  }
  // Migration locale : la disposition nettoyée au premier rendu (ancien
  // onglet IA retiré sans sélection explicite) est réécrite telle quelle.
  useEffect(() => { writeDockLayout(dockRef.current); }, []);
  const setAiEnabledPersisted = useCallback((enabled: boolean) => {
    aiEnabledRef.current = enabled;
    setAiEnabled(enabled);
    writeAiEnabled(enabled);
    if (!enabled) {
      // Désactiver retire l'onglet IA et décoche le toggle panneau.
      setAiPanelOpen(false);
      const next = removeAiDockTab(dockRef.current);
      dockRef.current = next;
      setDock(next);
      writeDockLayout(next);
      return next;
    }
    // Activer seul n'affiche aucun onglet : le toggle panneau décide.
    return dockRef.current;
  }, []);
  const [vrHelpOpen, setVrHelpOpen] = useState(false);
  // Vrai quand la fenêtre intégrée qui héberge l'éditeur n'a pas la
  // permission WebXR (xr-spatial-tracking) : « Entrer en VR » guide alors
  // vers l'ouverture plein écran (message français + erreur brute gardée).
  const [vrBlocked] = useState(() => xrBlockedByPermissionsPolicy());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  // Échec de sauvegarde serveur (gros import, réseau, 502…) : le projet
  // reste ouvert dans l'éditeur + copie locale IndexedDB, bandeau avec
  // Réessayer / Restaurer / Ignorer — jamais de projet perdu (ADR-0036).
  const [saveFailure, setSaveFailure] = useState<{
    projectName: string; context: "solo" | "room"; roomCode: string | null;
    error: string; backupAt: number | null; retrying: boolean;
  } | null>(null);
  const saveFailureLogRef = useRef("");
  const saveFailureRef = useRef<typeof saveFailure>(null);
  useEffect(() => { saveFailureRef.current = saveFailure; }, [saveFailure]);
  // File > New Project… : formulaire (nom + modèle) puis confirmation
  // explicite avant de remplacer le projet courant.
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("Nouvelle map VRChat");
  const [newProjectTemplate, setNewProjectTemplate] = useState<"vrchat" | "empty">("vrchat");
  const [newProjectStep, setNewProjectStep] = useState<"form" | "confirm">("form");
  const [newProjectError, setNewProjectError] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  // File > Open Project… (.zip) : projet décompressé/importé en attente de
  // confirmation (le projet courant ne change qu'après confirmation ;
  // choix de scène si le zip en contient plusieurs).
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    // Le File/Blob d'origine, relu par tranches si l'utilisateur change
    // de scène : le zip n'est jamais gardé en entier en mémoire, quelle
    // que soit sa taille (aucune limite de poids, ADR-0034).
    source: Blob;
    result: ImportedProject;
  } | null>(null);
  const [importingProject, setImportingProject] = useState(false);
  const [importProjectError, setImportProjectError] = useState("");
  // Réimport après amélioration de l'importeur (ADR-0045) : zip source
  // du dernier import conservé en IndexedDB (métadonnées seules ici, le
  // Blob n'est relu qu'au clic), fermeture du bandeau mémorisée par
  // projet + version d'importeur.
  const [storedSourceZip, setStoredSourceZip] = useState<StoredSourceZipMeta | null>(null);
  const [reimportDismissedFor, setReimportDismissedFor] = useState("");
  const [reimportingStoredZip, setReimportingStoredZip] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadStoredSourceZipMeta()
      .then((meta) => { if (!cancelled) setStoredSourceZip(meta); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  // Dropzone géante de la vue Scene : overlay pendant un drag de
  // fichier externe (compteur dragenter/dragleave, les enfants de la
  // vue émettent aussi ces événements).
  const [sceneDropActive, setSceneDropActive] = useState(false);
  const sceneDropDepthRef = useRef(0);
  // Loader de chargement de map (gros zip/scène, construction de la
  // scène, sauvegarde locale, envoi/récupération room) : overlay plein
  // écran dès que l'opération dépasse un court seuil (250 ms, pas de
  // flash pour les petites maps). Progression RÉELLE uniquement :
  // pourcentage quand les octets/fichiers traités sont connus (lecture
  // zip, extraction), barre indéterminée + libellé de phase sinon —
  // jamais de faux pourcentage inventé.
  type MapLoadPhase =
    | "lecture" | "extraction" | "analyse" | "construction"
    | "sauvegarde-locale" | "envoi-room" | "reception-room" | "restauration-locale";
  const [mapLoad, setMapLoad] = useState<{
    title: string;
    phase: MapLoadPhase;
    message: string;
    file?: string;
    fileSize: number;
    doneBytes: number;
    totalBytes: number;
    doneFiles: number;
    totalFiles: number;
    note?: string;
    visible: boolean;
  } | null>(null);
  const mapLoadToken = useRef(0);
  const mapLoadLastAt = useRef(0);
  const beginMapLoad = useCallback((
    title: string,
    options?: { fileSize?: number; phase?: MapLoadPhase; message?: string; note?: string },
  ): number => {
    const token = ++mapLoadToken.current;
    mapLoadLastAt.current = 0;
    setMapLoad((current) => ({
      title,
      phase: options?.phase ?? "lecture",
      message: options?.message ?? "Préparation…",
      fileSize: options?.fileSize ?? 0,
      doneBytes: 0, totalBytes: 0, doneFiles: 0, totalFiles: 0,
      note: options?.note,
      // Enchaînement de phases (import -> construction -> sauvegarde) :
      // si l'overlay est déjà visible, il le reste sans nouveau seuil.
      visible: current?.visible ?? false,
    }));
    window.setTimeout(() => {
      if (mapLoadToken.current === token) {
        setMapLoad((current) => (current ? { ...current, visible: true } : current));
      }
    }, 250);
    return token;
  }, []);
  const updateMapLoad = useCallback((token: number, progress: {
    phase?: MapLoadPhase;
    message: string;
    file?: string;
    doneBytes?: number;
    totalBytes?: number;
    doneFiles?: number;
    totalFiles?: number;
    note?: string;
  }) => {
    if (mapLoadToken.current !== token) return;
    const now = Date.now();
    const finished = (progress.totalBytes ?? 0) > 0
      && (progress.doneBytes ?? 0) >= (progress.totalBytes ?? 0);
    // Les phases (construction, sauvegarde…) passent toujours ; le flux
    // d'octets d'extraction est throttlé pour ne pas re-rendre en continu.
    if (!finished && progress.phase === undefined && now - mapLoadLastAt.current < 80) return;
    mapLoadLastAt.current = now;
    setMapLoad((current) => (current ? {
      ...current,
      phase: progress.phase ?? current.phase,
      message: progress.message,
      file: progress.file,
      doneBytes: progress.doneBytes ?? 0,
      totalBytes: progress.totalBytes ?? 0,
      doneFiles: progress.doneFiles ?? 0,
      totalFiles: progress.totalFiles ?? 0,
      note: progress.note ?? current.note,
    } : current));
  }, []);
  const endMapLoad = useCallback((token: number) => {
    if (mapLoadToken.current !== token) return;
    mapLoadToken.current++;
    setMapLoad(null);
  }, []);
  // Laisse le navigateur peindre l'overlay avant une phase synchrone
  // lourde (construction de la scène / synchronisation 3D).
  const yieldForLoader = useCallback(async () => {
    await new Promise<void>((resolve) => { window.setTimeout(resolve, 0); });
    await new Promise<void>((resolve) => { window.requestAnimationFrame(() => resolve()); });
  }, []);

  // Pseudo STRICTEMENT local : pré-rempli depuis le localStorage de ce
  // navigateur uniquement (pseudoStorage.ts), jamais lu/écrit côté serveur.
  const [pseudo, setPseudo] = useState(() => loadStoredPseudo());
  const [playerColor, setPlayerColor] = useState(PLAYER_COLORS[0] as string);
  const [relayUrl, setRelayUrl] = useState("");
  // Vrai quand l'éditeur est servi par le serveur auto-hébergé
  // (node server/standalone.mjs : front + back, un seul port) : le relais
  // WebSocket de la même origine (/relay) est alors utilisé par défaut.
  const [standalone, setStandalone] = useState(false);
  const [turnUrl, setTurnUrl] = useState("");
  const [turnUser, setTurnUser] = useState("");
  const [turnCred, setTurnCred] = useState("");
  // Lien d'invitation ?room=MAP-XXXX-XXXX (roomLink.ts) : lu une fois à
  // l'ouverture, code pré-rempli dans la popup de démarrage. Le pseudo
  // n'est jamais dans l'URL : il vient du localStorage de ce navigateur
  // (auto-saisie) ou de la saisie, puis « Rejoindre » fait la jonction —
  // jamais de jonction automatique silencieuse.
  const [invite] = useState(() => parseRoomLink(window.location.href));
  const [joinCode, setJoinCode] = useState(() => invite.code ?? "");
  // Repli copie manuelle : si le presse-papiers est refusé, le lien (ou
  // le code) s'affiche dans un champ sélectionnable à copier à la main.
  const [manualCopy, setManualCopy] = useState<{ title: string; value: string } | null>(null);
  // Création de room : choix explicite du projet de la room — copie du
  // projet solo courant, ou nouveau projet (nom ci-dessous). Dans les deux
  // cas le solo reste intact et sera restauré en quittant la room.
  const [createRoomSource, setCreateRoomSource] = useState<"copy" | "new">("copy");
  const [createRoomProjectName, setCreateRoomProjectName] = useState("Nouvelle map VRChat");
  const [entered, setEntered] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [signalingMode, setSignalingMode] = useState<"integree" | "relais" | null>(null);
  const [players, setPlayers] = useState<PeerInfo[]>([]);
  const [presences, setPresences] = useState<Map<string, Presence>>(new Map());
  const [micOn, setMicOn] = useState(false);
  const [voicePeers, setVoicePeers] = useState<Set<string>>(new Set());
  const [joining, setJoining] = useState(false);
  const [platform, setPlatform] = useState<"pc" | "quest">("pc");
  const [blueprintId, setBlueprintId] = useState("");
  const [prefabs, setPrefabs] = useState<Prefab[]>([]);
  // Outils WebMCP : état d'enregistrement (null = pas encore tenté), affiché
  // dans Help. Sans l'API navigateur, available=false et rien ne change.
  const [webMcp, setWebMcp] = useState<WebMcpStatus | null>(null);
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [showCompiled, setShowCompiled] = useState(false);

  // Nœud hôte du canvas WebGL, créé une fois et déplacé tel quel dans
  // l'onglet Scene/Game actif, quelle que soit sa zone de docking :
  // déplacer l'onglet ne recrée ni le moteur 3D ni la caméra.
  const containerRef = useRef<HTMLDivElement | null>(null);
  if (containerRef.current === null && typeof document !== "undefined") {
    const node = document.createElement("div");
    node.className = "absolute inset-0";
    node.setAttribute("aria-label", "Vue 3D de la scène");
    containerRef.current = node;
  }
  const editorRef = useRef<Editor3D | null>(null);
  const zoomTimer = useRef<number | null>(null);
  const startZoom = (factor: number) => {
    editorRef.current?.zoomBy(factor);
    stopZoom();
    zoomTimer.current = window.setInterval(() => editorRef.current?.zoomBy(factor), 60);
  };
  const stopZoom = () => {
    if (zoomTimer.current !== null) { window.clearInterval(zoomTimer.current); zoomTimer.current = null; }
  };
  const sceneRef = useRef(scene);
  const selectedRef = useRef(selectedId);
  const playRef = useRef(playState);
  const undoStack = useRef<string[]>([]);
  const redoStack = useRef<string[]>([]);
  const [, setHistoryTick] = useState(0);
  const networkRef = useRef<RoomNetwork | null>(null);
  const preDragRef = useRef<string | null>(null);
  // Actions des boutons VR (A/X, B/Y, clic stick gauche) : refs remplies plus
  // bas, une fois create/duplicate/delete/undo définis, pour que le moteur 3D
  // créé tôt appelle toujours les actions d'édition courantes.
  const vrPrimaryRef = useRef<(selectedId: string | null, createPos: Vec3) => void>(() => undefined);
  const vrDeleteRef = useRef<(selectedId: string | null) => void>(() => undefined);
  const vrUndoRef = useRef<() => void>(() => undefined);
  const applyingRemoteUntil = useRef(0);
  const knownSceneVersion = useRef(0);
  const lastDcSceneAt = useRef(0);
  const broadcastTimer = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const playSnapshot = useRef<string | null>(null);
  const velocities = useRef(new Map<string, number>());
  const simRef = useRef<PlaySimulation | null>(null);
  const playHoverRef = useRef<InteractableInfo | null>(null);
  const interactHoverRef = useRef<(info: InteractableInfo | null) => void>(() => undefined);
  const interactRef = useRef<(objectId: string, via: string) => void>(() => undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectZipInputRef = useRef<HTMLInputElement>(null);
  const logId = useRef(0);
  // Persistance solo locale : rien n'est sauvegardé avant la fin du
  // chargement initial (sinon la scène par défaut écraserait le projet
  // local ou l'ancien solo à migrer). L'empreinte du dernier solo écrit
  // en IndexedDB évite de réécrire un projet inchangé.
  const hydratedRef = useRef(false);
  const lastPersistedSoloFingerprintRef = useRef("");
  const legacyServerClearedRef = useRef(true);
  const localSoloSourceRef = useRef<"local" | "legacy-server">("local");
  const loadedPreferencesFingerprintRef = useRef("");
  const isOwnerRef = useRef<boolean | null>(null);
  const initialSceneRef = useRef(scene);
  const prefabsRef = useRef(prefabs);
  const blueprintRef = useRef(blueprintId);
  const roomCodeRef = useRef<string | null>(null);
  const standaloneRef = useRef(false);
  // Projet solo mis de côté pendant qu'on est dans une room (restauré à la
  // sortie). null hors room.
  const soloProjectRef = useRef<ProjectSnapshot | null>(null);
  // Empreinte du dernier projet reçu/appliqué depuis la room : l'autosave
  // ne renvoie pas en écho ce qu'on vient de recevoir.
  const lastRemoteProjectRef = useRef("");
  // Dernier état du projet de la room connu comme synchronisé (envoyé en
  // ops ou reçu) : base du diff incrémental. Hors room, inutilisé — le
  // projet solo n'est synchronisé avec personne.
  const lastSyncedProjectRef = useRef<ProjectSnapshot | null>(null);
  const fetchingProjectRef = useRef(false);
  // Clone VS Code (/vscode) : dernière session ouverte depuis cet onglet,
  // cadence des entrées undo de synchronisation, et sessions d'un autre
  // contexte déjà signalées (évite de répéter l'avertissement).
  const lastVsCodeSessionRef = useRef<string | null>(null);
  const vscodeUndoAtRef = useRef(0);
  const vscodeMismatchNoticeRef = useRef<Set<string>>(new Set());

  sceneRef.current = scene;
  selectedRef.current = selectedId;
  playRef.current = playState;
  isOwnerRef.current = isOwner;
  prefabsRef.current = prefabs;
  blueprintRef.current = blueprintId;
  roomCodeRef.current = roomCode;
  standaloneRef.current = standalone;

  const log = useCallback((text: string, type: LogType = "log") => {
    logId.current += 1;
    const time = new Date().toLocaleTimeString("fr-FR");
    setLogs((prev) => [...prev.slice(-299), { id: logId.current, type, text, time }]);
  }, []);

  // Popup de démarrage (pseudo / créer ou rejoindre une room) : la croix,
  // Échap et « Éditer en solo » la ferment sans créer de room ; elle se
  // rouvre depuis Window ou l'onglet Room & Vocal, sans recharger.
  const closeWelcome = useCallback(() => {
    setEntered(true);
    if (!roomCode) log(phoneRef.current
      ? `Mode téléphone spectateur : projet solo « ${sceneRef.current.name} » en lecture seule (vue 3D, Play tactile). Rejoins une room avec son code pour voir l'édition des autres en direct ; l'édition se fait sur tablette ou PC.`
      : `Mode solo local : projet « ${sceneRef.current.name} », enregistré uniquement dans ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}), sans envoi au serveur. Tu pourras créer/rejoindre une room depuis l'onglet Room & Vocal ou Window > Popup de démarrage — créer une room en copiant ce projet est le seul envoi vers le serveur ; rejoindre une room affichera sa map et restaurera ton enregistrement local tel quel à la sortie.`);
  }, [log, roomCode]);
  const reopenWelcome = useCallback(() => { setEntered(false); }, []);

  // ---- Partage de la room par lien (menu Multi, roomLink.ts) ----
  // Lien ?room=MAP-XXXX-XXXX, jamais de pseudo dedans. Base : même
  // origine en standalone (production auto-hébergée), production
  // publique depuis l'espace hébergé dont l'URL interne n'est pas
  // partageable (même règle que Help > Documentation).
  const currentRoomLink = useCallback((code: string | null = roomCodeRef.current): string | null =>
    code ? buildCurrentRoomLink(code, standaloneRef.current, window.location.href) : null,
  []);
  // Adresse affichée synchronisée en standalone uniquement : ?room=CODE
  // tant qu'on est dans la room (partageable depuis la barre d'adresse,
  // retrouvée au rechargement), retiré à la sortie.
  const syncRoomUrl = useCallback((code: string | null) => {
    if (!standaloneRef.current) return;
    try {
      window.history.replaceState(null, "", withRoomParam(window.location.href, code));
    } catch { /* historique non modifiable : le lien copié reste valable */ }
  }, []);
  const copyText = useCallback(async (
    value: string,
    successNotice: string,
    manualTitle: string,
  ): Promise<boolean> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("presse-papiers indisponible");
      // Certains navigateurs laissent la promesse en attente (permission
      // jamais tranchée) : au-delà de 1,5 s, on bascule en copie manuelle
      // plutôt que de laisser l'utilisateur sans confirmation.
      await Promise.race([
        navigator.clipboard.writeText(value),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error("presse-papiers sans réponse")), 1500)),
      ]);
      setNotice(successNotice);
      log(successNotice);
      return true;
    } catch {
      setManualCopy({ title: manualTitle, value });
      setNotice("Copie automatique refusée par le navigateur : copie le texte affiché manuellement.");
      log(`Copie automatique refusée par le navigateur : ${value} affiché pour copie manuelle.`, "warning");
      return false;
    }
  }, [log]);
  const copyRoomLink = useCallback(async (): Promise<{ ok: boolean; copied: boolean; link: string | null; code: string | null }> => {
    const code = roomCodeRef.current;
    if (!code) {
      setNotice("Aucune room active : crée ou rejoins une room d'abord (menu Multi ou onglet Room & Vocal), puis copie son lien.");
      return { ok: false, copied: false, link: null, code: null };
    }
    const link = currentRoomLink(code);
    if (!link) {
      setNotice(`Code de room illisible (${code}) : lien de partage impossible.`);
      return { ok: false, copied: false, link: null, code };
    }
    const copied = await copyText(link, `Lien copié : ${link}`, "Copier le lien de la room");
    return { ok: true, copied, link, code };
  }, [copyText, currentRoomLink]);

  // ---- Disposition locale redimensionnable (jamais synchronisée) ----
  // Les tailles choisies sont conservées telles quelles ; l'affichage les
  // borne en plus selon la place réelle pour ne jamais écraser la Scene
  // quand la fenêtre rétrécit (la préférence revient quand elle s'élargit).
  useEffect(() => {
    if (!gridRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setGridSize((prev) => (
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      ));
    });
    ro.observe(gridRef.current);
    return () => ro.disconnect();
  }, []);

  const effectiveLayout = useMemo<EditorLayout>(() => {
    const next = normalizeEditorLayout(layout);
    if (gridSize.width > 0) {
      const centerMin = gridSize.width >= 900 ? 320 : 240;
      const sidesBudget = Math.max(0, gridSize.width - centerMin);
      if (showHierarchy && showInspector) {
        const total = next.hierarchyWidth + next.inspectorWidth;
        if (total > sidesBudget && total > 0) {
          next.hierarchyWidth = Math.max(80, Math.floor(next.hierarchyWidth * sidesBudget / total));
          next.inspectorWidth = Math.max(80, sidesBudget - next.hierarchyWidth);
        }
      } else if (showHierarchy) {
        next.hierarchyWidth = Math.min(next.hierarchyWidth, Math.max(EDITOR_LAYOUT_LIMITS.hierarchyWidth.min, sidesBudget));
      } else if (showInspector) {
        next.inspectorWidth = Math.min(next.inspectorWidth, Math.max(EDITOR_LAYOUT_LIMITS.inspectorWidth.min, sidesBudget));
      }
      next.projectTreeWidth = Math.min(next.projectTreeWidth, Math.max(EDITOR_LAYOUT_LIMITS.projectTreeWidth.min, Math.floor(gridSize.width * 0.4)));
      next.scriptListWidth = Math.min(next.scriptListWidth, Math.max(EDITOR_LAYOUT_LIMITS.scriptListWidth.min, Math.floor(gridSize.width * 0.45)));
    }
    if (gridSize.height > 0 && showBottom) {
      next.bottomHeight = Math.min(
        next.bottomHeight,
        Math.max(EDITOR_LAYOUT_LIMITS.bottomHeight.min, gridSize.height - 220),
      );
    }
    return next;
  }, [layout, gridSize, showHierarchy, showInspector, showBottom]);

  // Plafonds dynamiques pendant un drag : la Scene garde toujours sa place.
  const layoutMax = useCallback((key: keyof EditorLayout): number => {
    const hard = EDITOR_LAYOUT_LIMITS[key].max;
    if (gridSize.width <= 0) return hard;
    const centerMin = gridSize.width >= 900 ? 320 : 240;
    if (key === "hierarchyWidth") {
      return Math.min(hard, gridSize.width - centerMin - (showInspector ? effectiveLayout.inspectorWidth : 0));
    }
    if (key === "inspectorWidth") {
      return Math.min(hard, gridSize.width - centerMin - (showHierarchy ? effectiveLayout.hierarchyWidth : 0));
    }
    if (key === "bottomHeight") {
      return gridSize.height > 0 ? Math.min(hard, gridSize.height - 220) : hard;
    }
    if (key === "projectTreeWidth") return Math.min(hard, Math.floor(gridSize.width * 0.4));
    if (key === "scriptListWidth") return Math.min(hard, Math.floor(gridSize.width * 0.45));
    return hard;
  }, [gridSize, showHierarchy, showInspector, effectiveLayout]);

  const setLayoutSize = useCallback((key: keyof EditorLayout, value: number) => {
    const next = { ...layoutRef.current, [key]: clampLayoutValue(key, value, layoutMax(key)) };
    layoutRef.current = next;
    setLayout(next);
    return next;
  }, [layoutMax]);
  const commitLayout = useCallback(() => { writeEditorLayout(layoutRef.current); }, []);
  const resetLayoutSize = useCallback((key: keyof EditorLayout) => {
    const next = { ...layoutRef.current, [key]: DEFAULT_EDITOR_LAYOUT[key] };
    layoutRef.current = next;
    setLayout(next);
    writeEditorLayout(next);
  }, []);
  const resetLayout = useCallback(() => {
    const next = { ...DEFAULT_EDITOR_LAYOUT };
    layoutRef.current = next;
    setLayout(next);
    writeEditorLayout(next);
    const dockNext = structuredClone(DEFAULT_DOCK_LAYOUT);
    dockRef.current = dockNext;
    setDock(dockNext);
    writeDockLayout(dockNext);
    setCenterTab("scene");
    setViewportTab("scene");
    setBottomTab("project");
    setShowHierarchy(true);
    setShowInspector(true);
    setShowBottom(true);
    setAiPanelOpen(false);
    log("Disposition réinitialisée localement (tailles et onglets Unity par défaut, aucun onglet IA : réaffiche-le via le menu IA si l'agent est activé). Les autres créateurs de la room ne sont pas affectés.");
  }, [log]);
  const setLayoutSizes = useCallback((partial: Partial<EditorLayout>) => {
    const merged = { ...layoutRef.current };
    (Object.keys(partial) as (keyof EditorLayout)[]).forEach((key) => {
      const value = partial[key];
      if (typeof value === "number") merged[key] = clampLayoutValue(key, value, layoutMax(key));
    });
    layoutRef.current = merged;
    setLayout(merged);
    writeEditorLayout(merged);
    return merged;
  }, [layoutMax]);

  // ---- Docking des onglets (drag & drop de zone en zone, local) ----
  const syncTabCompat = useCallback((tab: DockTabId) => {
    if (tab === "scene" || tab === "game") { setCenterTab(tab); setViewportTab(tab); }
    if (tab === "project" || tab === "console" || tab === "room" || tab === "vrcsdk" || tab === "scripts") {
      setBottomTab(tab);
    }
  }, []);
  const showDockZone = useCallback((zone: DockZoneId) => {
    if (zone === "left") setShowHierarchy(true);
    else if (zone === "right") setShowInspector(true);
    else if (zone === "bottom") setShowBottom(true);
  }, []);
  const activateTab = useCallback((tab: DockTabId, opts?: { mobile?: boolean }) => {
    // Onglet IA absent (agent désactivé ou toggle panneau inactif) :
    // l'activer ne le crée jamais.
    if (tab === "ai" && (!aiEnabledRef.current || !hasDockTab(dockRef.current, "ai"))) {
      return dockRef.current;
    }
    if (tab === "ai") setAiPanelOpen(true);
    const next = activateDockTab(dockRef.current, tab);
    dockRef.current = next;
    setDock(next);
    writeDockLayout(next);
    const zone = dockZoneOf(next, tab);
    showDockZone(zone);
    syncTabCompat(tab);
    if (opts?.mobile) {
      setMobilePanel(zone === "center" ? "none" : zone === "left" ? "hierarchy" : zone === "right" ? "inspector" : "bottom");
    }
    return next;
  }, [showDockZone, syncTabCompat]);
  const moveTab = useCallback((tab: DockTabId, zone: DockZoneId, index?: number) => {
    if (tab === "ai" && (!aiEnabledRef.current || !hasDockTab(dockRef.current, "ai"))) {
      return dockRef.current;
    }
    if (tab === "ai") setAiPanelOpen(true);
    const next = moveDockTab(dockRef.current, tab, zone, index);
    dockRef.current = next;
    setDock(next);
    writeDockLayout(next);
    showDockZone(zone);
    syncTabCompat(tab);
    log(`Onglet ${DOCK_TAB_LABELS[tab]} déplacé dans la zone ${DOCK_ZONE_LABELS[zone]} (disposition locale à ton navigateur, non synchronisée avec la room).`);
    return next;
  }, [log, showDockZone, syncTabCompat]);

  // Toggle « Afficher le panneau IA » du menu IA (et WebMCP aiPanel) :
  // actif + agent activé = onglet IA placé en zone de droite (ou amené
  // au premier plan là où il a été docké) ; inactif = onglet retiré,
  // agent toujours activé, conversation conservée.
  const openAiPanel = useCallback((opts?: { mobile?: boolean }) => {
    if (!aiEnabledRef.current) return dockRef.current;
    setAiPanelOpen(true);
    const next = showAiDockTab(dockRef.current);
    dockRef.current = next;
    setDock(next);
    writeDockLayout(next);
    const zone = dockZoneOf(next, "ai");
    showDockZone(zone);
    if (opts?.mobile) {
      setMobilePanel(zone === "center" ? "none" : zone === "left" ? "hierarchy" : zone === "right" ? "inspector" : "bottom");
    }
    return next;
  }, [showDockZone]);
  const closeAiPanel = useCallback(() => {
    setAiPanelOpen(false);
    const wasForeground = hasDockTab(dockRef.current, "ai")
      && dockRef.current.active[dockZoneOf(dockRef.current, "ai")] === "ai";
    const next = removeAiDockTab(dockRef.current);
    dockRef.current = next;
    setDock(next);
    writeDockLayout(next);
    if (wasForeground) setMobilePanel("none");
    return next;
  }, []);
  // L'onglet IA est-il réellement au premier plan (zone visible incluse) ?
  const aiForeground = aiEnabled && aiPanelOpen && hasDockTab(dock, "ai")
    && dock.active[dockZoneOf(dock, "ai")] === "ai";

  // Drag pointeur (souris + tactile, sans molette ni clic milieu) :
  // seuil de 7 px pour ne pas gêner le clic d'activation, capture du
  // pointeur, cible de dépôt calculée sous le pointeur (onglet = index
  // d'insertion, corps de zone = fin de zone).
  const onTabPointerDown = useCallback((tab: DockTabId, zone: DockZoneId, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    tabDragRef.current = {
      tab, fromZone: zone, startX: e.clientX, startY: e.clientY,
      pointerId: e.pointerId, dragging: false, dropZone: null, dropIndex: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);
  const onTabPointerMove = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = tabDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.dragging && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 7) return;
    drag.dragging = true;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const tabEl = el?.closest<HTMLElement>("[data-dock-tab]");
    const zoneEl = el?.closest<HTMLElement>("[data-dock-zone]");
    let dropZone: DockZoneId | null = null;
    let dropIndex = 0;
    if (tabEl?.dataset.dockTab && tabEl.dataset.zone) {
      dropZone = tabEl.dataset.zone as DockZoneId;
      const rect = tabEl.getBoundingClientRect();
      dropIndex = dockRef.current.zones[dropZone].indexOf(tabEl.dataset.dockTab as DockTabId)
        + (e.clientX > rect.left + rect.width / 2 ? 1 : 0);
    } else if (zoneEl?.dataset.dockZone) {
      dropZone = zoneEl.dataset.dockZone as DockZoneId;
      dropIndex = dockRef.current.zones[dropZone].length;
    }
    drag.dropZone = dropZone;
    drag.dropIndex = dropIndex;
    setTabDrag({ tab: drag.tab, fromZone: drag.fromZone, x: e.clientX, y: e.clientY, dropZone, dropIndex });
  }, []);
  const onTabPointerUp = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = tabDragRef.current;
    tabDragRef.current = null;
    setTabDrag(null);
    if (!drag || drag.pointerId !== e.pointerId || !drag.dragging) return;
    suppressTabClickRef.current = Date.now();
    if (drag.dropZone) moveTab(drag.tab, drag.dropZone, drag.dropIndex);
  }, [moveTab]);
  const onTabPointerCancel = useCallback(() => {
    tabDragRef.current = null;
    setTabDrag(null);
  }, []);
  // Alternative clavier : Alt+←/→ réordonne dans la zone,
  // Alt+↑/↓ déplace vers la zone précédente/suivante (cycle).
  const onTabKeyDown = useCallback((tab: DockTabId, zone: DockZoneId, e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!e.altKey) return;
    const tabs = dockRef.current.zones[zone];
    const index = tabs.indexOf(tab);
    let handled = true;
    if (e.key === "ArrowLeft" && index > 0) moveTab(tab, zone, index - 1);
    else if (e.key === "ArrowRight" && index < tabs.length - 1) moveTab(tab, zone, index + 2);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const zi = DOCK_ZONES.indexOf(zone);
      const nextZone = DOCK_ZONES[(zi + (e.key === "ArrowDown" ? 1 : DOCK_ZONES.length - 1)) % DOCK_ZONES.length] as DockZoneId;
      moveTab(tab, nextZone);
    } else handled = false;
    if (handled) {
      e.preventDefault();
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-dock-tab="${tab}"]`)?.focus();
      });
    }
  }, [moveTab]);

  const enterVR = useCallback(async () => {
    const spawn = findSpawnObject(sceneRef.current);
    const result = await editorRef.current?.enterVR(spawn?.pos);
    if (result === "blocked") setVrHelpOpen(true);
  }, []);

  const selected = scene.objects.find((o) => o.id === selectedId) ?? null;

  const setScene = useCallback((next: SceneData, opts?: { undo?: boolean; remote?: boolean }) => {
    // Spectateur téléphone : seule une scène reçue (remote : ops/projet
    // des autres, restauration après Play) peut remplacer la scène.
    if (phoneRef.current && !opts?.remote) return;
    if (opts?.undo) {
      undoStack.current.push(JSON.stringify(sceneRef.current));
      if (undoStack.current.length > 80) undoStack.current.shift();
      redoStack.current = [];
      setHistoryTick((t) => t + 1);
    }
    if (opts?.remote) applyingRemoteUntil.current = Date.now() + 400;
    sceneRef.current = next;
    setSceneState(next);
  }, []);

  const mutate = useCallback((fn: (s: SceneData) => SceneData, undo = true) => {
    // Garde centrale du spectateur téléphone : aucune mutation locale du
    // projet (objets, scripts, composants…), donc aucune op P2P ni
    // sauvegarde déclenchée par une édition mobile. La simulation Play
    // ne passe pas par mutate (mutations locales restaurées au Stop).
    if (phoneRef.current) return;
    setScene(fn(sceneRef.current), { undo });
  }, [setScene]);

  const updateObject = useCallback((id: string, patch: Partial<GameObjectData>, undo = true) => {
    mutate((s) => ({ ...s, objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), undo);
  }, [mutate]);

  // ---- Projet courant : solo ou room, jamais les deux à la fois ----
  const currentProject = useCallback((): ProjectSnapshot => cloneProject({
    scene: sceneRef.current, blueprintId: blueprintRef.current, prefabs: prefabsRef.current,
  }), []);

  // Bascule de contexte (entrer/quitter une room, nouveau projet) :
  // sélection et historique ne traversent jamais d'un projet à l'autre
  // (un undo ne doit pas ressusciter la scène d'une autre room dans le solo).
  const switchProject = useCallback((project: ProjectSnapshot) => {
    undoStack.current = [];
    redoStack.current = [];
    preDragRef.current = null;
    setHistoryTick((t) => t + 1);
    velocities.current.clear();
    knownSceneVersion.current = 0;
    lastDcSceneAt.current = 0;
    applyingRemoteUntil.current = Date.now() + 400;
    lastRemoteProjectRef.current = projectFingerprint(project);
    lastSyncedProjectRef.current = cloneProject(project);
    sceneRef.current = project.scene;
    setSceneState(project.scene);
    blueprintRef.current = project.blueprintId;
    setBlueprintId(project.blueprintId);
    prefabsRef.current = project.prefabs;
    setPrefabs(project.prefabs);
    setSelectedId(null);
    setSelectedScriptId(null);
    setExpanded(new Set());
    setRenamingId(null);
    setHierSearch("");
    setContextMenu(null);
  }, []);

  // Sauvegarde réussie (solo local ou room serveur) : bandeau retiré et
  // copie de secours effacée
  // UNIQUEMENT si elle concerne le même contexte, la même room et le même
  // projet que l'échec en attente. Une sauvegarde réussie ailleurs (solo
  // pendant qu'une copie de room attend, ou l'inverse) ne doit jamais
  // effacer la copie du projet en échec.
  const noteSaveSuccess = useCallback((
    context: "solo" | "room",
    roomCode: string | null,
    projectName: string,
  ) => {
    const failure = saveFailureRef.current;
    if (!failure) return;
    if (failure.context !== context || failure.roomCode !== roomCode
      || failure.projectName !== projectName) return;
    saveFailureLogRef.current = "";
    saveFailureRef.current = null;
    setSaveFailure(null);
    void clearProjectBackup();
  }, []);

  // Sauvegarde échouée (solo : écriture locale IndexedDB ; room : envoi
  // serveur) : le projet reste appliqué dans l'éditeur, copie de secours
  // IndexedDB + bandeau Réessayer. Message français + erreur brute en
  // Console (une fois par erreur distincte, l'autosave ne spamme pas).
  // Ne lève jamais : un import ne doit pas « échouer » alors que le
  // projet est ouvert.
  const noteSaveFailure = useCallback((
    project: ProjectSnapshot,
    context: "solo" | "room",
    roomCode: string | null,
    rawError: string,
  ) => {
    const backup: ProjectBackup = {
      sceneJson: JSON.stringify(project.scene),
      prefabsJson: JSON.stringify(project.prefabs),
      blueprintId: project.blueprintId,
      projectName: project.scene.name,
      context,
      roomCode,
      savedAt: Date.now(),
      error: rawError,
    };
    void saveProjectBackup(backup).catch(() => undefined);
    setSaveFailure((prev) => ({
      projectName: project.scene.name, context, roomCode,
      error: rawError, backupAt: backup.savedAt,
      retrying: prev?.retrying ?? false,
    }));
    if (saveFailureLogRef.current !== rawError) {
      saveFailureLogRef.current = rawError;
      log(
        context === "room"
          ? `Sauvegarde serveur impossible pour « ${project.scene.name} » (room ${roomCode}) : `
            + `le projet reste ouvert dans l'éditeur et une copie de secours locale a été gardée dans ce navigateur. `
            + `Réessaie avec le bouton du bandeau, ou exporte le zip/JSON. Détail brut : ${rawError}`
          : `Sauvegarde locale impossible pour « ${project.scene.name} » (projet solo, ${SOLO_LOCAL_STORAGE_LABEL}) : `
            + `le projet reste ouvert dans l'éditeur, mais il n'a pas pu être enregistré dans ce navigateur et rien n'a été envoyé au serveur. `
            + `Réessaie avec le bouton du bandeau, libère de l'espace navigateur, ou exporte le zip/JSON. Détail brut : ${rawError}`,
        "error",
      );
    }
    setNotice(context === "room"
      ? `Projet « ${project.scene.name} » ouvert, mais sauvegarde serveur de la room impossible : copie locale gardée, réessaie depuis le bandeau.`
      : `Projet « ${project.scene.name} » ouvert, mais sauvegarde locale impossible : rien n'a été envoyé au serveur, réessaie depuis le bandeau ou exporte le zip/JSON.`);
  }, [log]);

  // Écrit le projet solo dans l'IndexedDB de ce navigateur — et nulle
  // part ailleurs. Aucun envoi serveur en solo : le projet local ne part
  // vers le serveur qu'à la création d'une room qui le copie.
  const persistSoloProject = useCallback(async (
    project: ProjectSnapshot,
    options?: { source?: "local" | "legacy-server"; legacyServerCleared?: boolean },
  ) => {
    const record = await saveLocalSoloProject({
      sceneJson: JSON.stringify(project.scene),
      prefabsJson: JSON.stringify(project.prefabs),
      blueprintId: project.blueprintId,
      // Tant que la purge de l'ancienne copie serveur n'est pas confirmée,
      // les autosaves gardent la provenance legacy : sinon le retry de
      // purge au démarrage serait perdu après la première édition.
      source: options?.source
        ?? (!legacyServerClearedRef.current ? localSoloSourceRef.current : "local"),
      legacyServerCleared: options?.legacyServerCleared ?? legacyServerClearedRef.current,
    });
    legacyServerClearedRef.current = record.legacyServerCleared;
    localSoloSourceRef.current = record.source;
    lastPersistedSoloFingerprintRef.current = projectFingerprint(project);
    noteSaveSuccess("solo", null, project.scene.name);
    return record;
  }, [noteSaveSuccess]);

  // Projet reçu des autres joueurs de la room (DataChannel ou
  // resynchronisation serveur) : appliqué au contexte room uniquement,
  // sans polluer l'historique local ni le projet solo mis de côté.
  const applyRemoteProject = useCallback((project: ProjectSnapshot) => {
    applyingRemoteUntil.current = Date.now() + 400;
    lastRemoteProjectRef.current = projectFingerprint(project);
    lastSyncedProjectRef.current = cloneProject(project);
    sceneRef.current = project.scene;
    setSceneState(project.scene);
    blueprintRef.current = project.blueprintId;
    setBlueprintId(project.blueprintId);
    prefabsRef.current = project.prefabs;
    setPrefabs(project.prefabs);
    if (selectedRef.current && !project.scene.objects.some((o) => o.id === selectedRef.current)) {
      setSelectedId(null);
    }
  }, []);

  const stopPlayIfNeeded = useCallback(() => {
    if (playRef.current === "edit") return;
    simRef.current?.dispose();
    simRef.current = null;
    setPlayHover(null);
    setPlayProximity(null);
    playHoverRef.current = null;
    editorRef.current?.stopPlay();
    if (editorRef.current) editorRef.current.physicsStep = null;
    playSnapshot.current = null;
    setPlayState("edit");
    playRef.current = "edit";
    activateTab("scene");
  }, [activateTab]);

  // ---- Chargement initial : solo LOCAL + configuration serveur ----
  // Ordre : 1) projet solo dans l'IndexedDB de ce navigateur ; 2) config
  // serveur (propriétaire/invité, relais/TURN — jamais le projet) ;
  // 3) si aucun projet local et migration pas encore vérifiée ici,
  // récupération unique de l'ancien solo serveur (propriétaire), écriture
  // locale, puis purge de la copie serveur. Loader overlay si ça dure.
  useEffect(() => {
    let cancelled = false;
    const token = beginMapLoad("Chargement de ta map", {
      phase: "lecture",
      message: `Lecture du projet solo local (${SOLO_LOCAL_STORAGE_LABEL})…`,
      note: "En solo, ton projet reste dans ce navigateur : aucun envoi au serveur.",
    });
    void (async () => {
      try {
        let localProject: ProjectSnapshot | null = null;
        try {
          const record = await loadLocalSoloProject();
          if (record) {
            localProject = {
              scene: parseSceneJson(record.sceneJson),
              blueprintId: record.blueprintId,
              prefabs: parsePrefabsJson(record.prefabsJson),
            };
            localSoloSourceRef.current = record.source;
            legacyServerClearedRef.current = record.legacyServerCleared;
          }
        } catch (err) {
          if (!cancelled) {
            const raw = err instanceof Error ? err.message : String(err);
            // Enregistrement présent mais illisible : copie brute en
            // quarantaine (store de secours) AVANT que la scène par
            // défaut ou une migration puisse le remplacer. Jamais
            // d'écrasement silencieux.
            try {
              const rawRecord = await loadLocalSoloProject();
              if (rawRecord) {
                await saveProjectBackup({
                  sceneJson: rawRecord.sceneJson,
                  prefabsJson: rawRecord.prefabsJson,
                  blueprintId: rawRecord.blueprintId,
                  projectName: "Enregistrement solo local illisible (quarantaine)",
                  context: "solo", roomCode: null,
                  savedAt: Date.now(), error: raw,
                });
              }
            } catch { /* l'erreur d'origine est loguée ci-dessous */ }
            log(`Lecture du projet solo local impossible (${SOLO_LOCAL_STORAGE_LABEL}) : ${raw} L'enregistrement brut a été mis en quarantaine dans la copie de secours de ce navigateur avant tout remplacement ; scène par défaut conservée. Exporte ton travail en zip/JSON si le problème persiste.`, "error");
          }
        }
        if (cancelled) return;

        updateMapLoad(token, {
          phase: "lecture",
          message: "Lecture de la configuration serveur (relais, propriétaire/invité)…",
        });
        let config: Awaited<ReturnType<typeof api.loadServerConfig>> | null = null;
        let configError = "";
        for (let attempt = 0; attempt < 2 && !config; attempt++) {
          try {
            config = await api.loadServerConfig({});
          } catch (err) {
            configError = err instanceof Error ? err.message : String(err);
            if (attempt === 0) await new Promise((r) => window.setTimeout(r, 1500));
          }
        }
        if (cancelled) return;
        const isOwner = config?.isOwner ?? false;
        setIsOwner(isOwner);
        isOwnerRef.current = isOwner;
        setStandalone(config?.standalone ?? false);
        standaloneRef.current = config?.standalone ?? false;
        if (config) {
          setPlayerColor((prev) => (prev === PLAYER_COLORS[0] && config.color ? config.color : prev));
          setRelayUrl((prev) => prev || config.relayUrl);
          setTurnUrl((prev) => prev || config.turnUrl);
          setTurnUser((prev) => prev || config.turnUser);
          setTurnCred((prev) => prev || config.turnCred);
          loadedPreferencesFingerprintRef.current = JSON.stringify({
            color: config.color, relayUrl: config.relayUrl,
            turnUrl: config.turnUrl, turnUser: config.turnUser, turnCred: config.turnCred,
          });
          if (config.standalone) {
            log("Mode auto-hébergé : front + back servis par le même serveur Node, sur un seul port. Relais WebSocket automatique sur /relay (même origine), sauf URL configurée dans Edit > Preferences.");
          }
        } else {
          log(`Configuration serveur injoignable : ${configError} Ton projet solo local reste utilisable ; les rooms et le relais réessaieront à la connexion.`, "warning");
        }

        const userAlreadyEdited = sceneRef.current !== initialSceneRef.current;
        let appliedProject: ProjectSnapshot | null = null;
        let appliedMessage = "";

        if (localProject) {
          appliedProject = localProject;
          appliedMessage = `Projet solo chargé depuis ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}) : « ${localProject.scene.name} » (${localProject.scene.objects.length} GameObjects). `
            + `Il n'est pas envoyé au serveur en solo : l'envoi n'aura lieu que si tu crées une room en copiant ce projet. `
            + `Rejoindre une room le mettra de côté intact et affichera la map de la room.`;
          // Migration déjà faite mais purge serveur pas confirmée : on
          // réessaie la purge (aucun projet ne transite, juste l'effacement).
          if (!legacyServerClearedRef.current && isOwner) {
            try {
              const cleared = await api.clearLegacySoloProject({});
              if (cleared.ok) {
                legacyServerClearedRef.current = true;
                await persistSoloProject(localProject, {
                  source: "legacy-server", legacyServerCleared: true,
                });
                appliedMessage += " Ancienne copie serveur purgée après migration locale.";
              } else {
                log(`Ancienne copie serveur du solo pas encore purgée : ${cleared.error ?? "refus sans détail"} Ton enregistrement local fait foi et ne sera plus renvoyé au serveur.`, "warning");
              }
            } catch (err) {
              log(`Ancienne copie serveur du solo pas encore purgée : ${err instanceof Error ? err.message : String(err)} Ton enregistrement local fait foi et ne sera plus renvoyé au serveur.`, "warning");
            }
          }
        } else {
          let migrationChecked = false;
          try {
            migrationChecked = (await loadLegacySoloMigrationMarker()) !== null;
          } catch { /* IndexedDB déjà signalé ci-dessus si illisible */ }
          if (shouldLoadLegacySoloProject({
            hasLocalProject: false, migrationChecked, isOwner,
          })) {
            updateMapLoad(token, {
              phase: "reception-room",
              message: "Récupération unique de ton ancien projet solo serveur pour le basculer en local…",
            });
            try {
              const legacy = await api.loadLegacySoloProject({});
              if (cancelled) return;
              if (legacy.ok && legacy.hasProject) {
                const migrated: ProjectSnapshot = {
                  scene: parseSceneJson(legacy.sceneJson),
                  blueprintId: legacy.blueprintId,
                  prefabs: parsePrefabsJson(legacy.prefabsJson),
                };
                updateMapLoad(token, {
                  phase: "sauvegarde-locale",
                  message: `Enregistrement local de « ${migrated.scene.name} » (${SOLO_LOCAL_STORAGE_LABEL})…`,
                });
                await persistSoloProject(migrated, {
                  source: "legacy-server", legacyServerCleared: false,
                });
                await saveLegacySoloMigrationMarker("migrated").catch(() => undefined);
                appliedProject = migrated;
                appliedMessage = `Ancien projet solo récupéré une fois depuis le serveur puis basculé en local : « ${migrated.scene.name} » (${migrated.scene.objects.length} GameObjects), enregistré dans ${SOLO_LOCAL_STORAGE_LABEL}. `
                  + `Désormais, en solo, aucun envoi au serveur : l'envoi n'aura lieu que si tu crées une room en copiant ce projet.`;
                try {
                  const cleared = await api.clearLegacySoloProject({});
                  if (cleared.ok) {
                    legacyServerClearedRef.current = true;
                    await persistSoloProject(migrated, {
                      source: "legacy-server", legacyServerCleared: true,
                    });
                    appliedMessage += " Copie serveur purgée.";
                  } else {
                    log(`Projet migré en local, mais copie serveur pas encore purgée : ${cleared.error ?? "refus sans détail"} Elle ne sera plus utilisée ; la purge réessaiera à la prochaine ouverture.`, "warning");
                  }
                } catch (err) {
                  log(`Projet migré en local, mais copie serveur pas encore purgée : ${err instanceof Error ? err.message : String(err)} Elle ne sera plus utilisée ; la purge réessaiera à la prochaine ouverture.`, "warning");
                }
              } else if (legacy.ok) {
                await saveLegacySoloMigrationMarker("none").catch(() => undefined);
                appliedMessage = `Aucun ancien projet solo serveur à migrer. Ton projet solo sera enregistré uniquement dans ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}) : aucun envoi au serveur en solo.`;
              } else {
                log(`Récupération de l'ancien projet solo impossible : ${legacy.error ?? "refus sans détail"} Scène par défaut conservée, migration réessayée à la prochaine ouverture.`, "warning");
              }
            } catch (err) {
              if (!cancelled) {
                log(`Récupération de l'ancien projet solo impossible : ${err instanceof Error ? err.message : String(err)} Scène par défaut conservée, migration réessayée à la prochaine ouverture.`, "error");
              }
            }
          } else {
            appliedMessage = isOwner
              ? `Projet solo local : aucun enregistrement dans ce navigateur pour l'instant, scène par défaut. Tes modifications seront sauvegardées uniquement ici (${SOLO_LOCAL_STORAGE_LABEL}), sans envoi au serveur.`
              : `Projet solo local : enregistré uniquement dans ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}), propriétaire ou invité. Rejoindre une room le mettra de côté intact et affichera la map de la room ; créer une room en le copiant est le seul envoi vers le serveur.`;
          }
        }
        if (cancelled) return;

        if (appliedProject && !userAlreadyEdited) {
          updateMapLoad(token, {
            phase: "construction",
            message: `Construction de la scène « ${appliedProject.scene.name} » (${appliedProject.scene.objects.length} GameObjects)…`,
          });
          await yieldForLoader();
          if (cancelled) return;
          sceneRef.current = appliedProject.scene;
          setSceneState(appliedProject.scene);
          blueprintRef.current = appliedProject.blueprintId;
          setBlueprintId(appliedProject.blueprintId);
          prefabsRef.current = appliedProject.prefabs;
          setPrefabs(appliedProject.prefabs);
          lastPersistedSoloFingerprintRef.current = projectFingerprint(appliedProject);
          await yieldForLoader();
        } else if (appliedProject && userAlreadyEdited) {
          log("Tu as commencé à éditer pendant le chargement : ton édition courante est conservée et sera enregistrée localement ; le projet chargé n'a pas écrasé ton travail.", "warning");
          lastPersistedSoloFingerprintRef.current = "";
        } else {
          lastPersistedSoloFingerprintRef.current = projectFingerprint(currentProject());
        }
        if (appliedMessage && !cancelled) log(appliedMessage);
        hydratedRef.current = true;

        const backup = await loadProjectBackup();
        if (backup && !cancelled) {
          setSaveFailure({
            projectName: backup.projectName, context: backup.context,
            roomCode: backup.roomCode, error: backup.error,
            backupAt: backup.savedAt, retrying: false,
          });
          log(
            `Copie locale de secours retrouvée : « ${backup.projectName} » (${backup.context === "room" ? `room ${backup.roomCode}` : "projet solo local"}, `
            + `${new Date(backup.savedAt).toLocaleString("fr-FR")}), gardée après un échec de sauvegarde. `
            + `Restaure-la ou réessaie la sauvegarde depuis le bandeau. Détail brut de l'échec : ${backup.error}`,
            "warning",
          );
        }
      } finally {
        endMapLoad(token);
      }
    })();
    return () => { cancelled = true; endMapLoad(token); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Moteur 3D ----
  useEffect(() => {
    if (!containerRef.current) return;
    let editor: Editor3D;
    try {
      editor = new Editor3D(containerRef.current, {
      onSelect: (id) => {
        if (phoneRef.current) return;
        setSelectedId(id);
        // Clic Scene (ou gâchette VR) : révéler dans la Hierarchy même
        // si l'objet était déjà la sélection (ADR-0049).
        if (id) setSceneSelectTick((t) => t + 1);
      },
      onTransform: (id, pos, rot, scale, commit) => {
        if (phoneRef.current) return; // spectateur téléphone : aucun transform local
        if (!commit && preDragRef.current === null) preDragRef.current = JSON.stringify(sceneRef.current);
        const next: SceneData = {
          ...sceneRef.current,
          objects: sceneRef.current.objects.map((o) => (o.id === id ? { ...o, pos, rot, scale } : o)),
        };
        if (commit && preDragRef.current) {
          undoStack.current.push(preDragRef.current);
          redoStack.current = [];
          setHistoryTick((t) => t + 1);
          preDragRef.current = null;
        }
        sceneRef.current = next;
        setSceneState(next);
      },
      onTransformCancel: () => { preDragRef.current = null; },
      onVrPrimary: (selectedId, createPos) => vrPrimaryRef.current(selectedId, createPos),
      onVrDelete: (selectedId) => vrDeleteRef.current(selectedId),
      onVrUndo: () => vrUndoRef.current(),
      onInteractHover: (info) => interactHoverRef.current(info),
      onInteract: (objectId, via) => interactRef.current(objectId, via),
        onLog: log,
      });
    } catch (err) {
      // Sans WebGL (navigateur headless, GPU bloqué…), l'éditeur doit rester
      // utilisable : Hierarchy, Inspector, scripts, rooms et outils WebMCP
      // fonctionnent, seule la vue 3D est absente.
      log(`Vue 3D indisponible : WebGL n'a pas pu démarrer (${err instanceof Error ? (err.stack ?? err.message) : String(err)}). L'édition via Hierarchy, Inspector, scripts et outils WebMCP reste fonctionnelle.`, "error");
      return;
    }
    editorRef.current = editor;
    const ro = new ResizeObserver(() => editor.resize());
    ro.observe(containerRef.current);
    log(`${APP_VERSION_LABEL}. Éditeur prêt. Scène chargée : ` + sceneRef.current.name + " (" + sceneRef.current.objects.length + " GameObjects).");
    return () => { ro.disconnect(); editor.dispose(); editorRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Réciproque Hierarchy -> Scene : toute sélection (clic Hierarchy,
  // Inspector, WebMCP/agent, création) passe par selectedId et ce sync
  // pose gizmo + boîte de sélection cyan sur l'objet dans la Scene.
  useEffect(() => { editorRef.current?.sync(scene, selectedId); }, [scene, selectedId, tool, playState]);

  // Sélection -> Hierarchy (ADR-0049), quelle que soit l'origine :
  // clic Scene/VR (tick), WebMCP/agent, création, ou reparentage
  // distant de l'objet sélectionné en room (ancestorKey change).
  // Déplie tous les parents, scrolle la ligne dans la zone visible
  // seulement si elle n'y est pas déjà (aucun saut), et la met en
  // avant (ping) quand elle a dû être révélée. Jamais de focus()
  // clavier : Q/W/E/R et les raccourcis restent à la Scene.
  // Onglet Hierarchy non affiché/panneau fermé : la ligne est absente
  // du DOM, la révélation attend le prochain changement de dock/panels
  // (deps) sans marquer la clé comme traitée. Sélection strictement
  // locale : rien n'est synchronisé aux autres créateurs.
  const selectedAncestors = selectedId ? ancestorIds(scene, selectedId) : [];
  const selectedAncestorKey = selectedAncestors.join("/");
  useEffect(() => {
    if (!selectedId) { lastRevealSelectedRef.current = null; return; }
    if (isPhone) return;
    if (lastRevealSelectedRef.current !== selectedId) {
      lastRevealSelectedRef.current = selectedId;
      revealSeqRef.current += 1;
    }
    const key = `${selectedId}|${selectedAncestorKey}|${sceneSelectTick}|${revealSeqRef.current}`;
    if (revealedKeyRef.current === key) return;
    const obj = sceneRef.current.objects.find((o) => o.id === selectedId);
    if (!obj) return;
    // Une recherche Hierarchy qui masque l'objet empêcherait la
    // révélation : on l'efface (seulement au moment de la sélection,
    // jamais pendant la frappe — hierSearch n'est pas une dep).
    const search = hierSearchRef.current;
    if (search && !obj.name.toLowerCase().includes(search.toLowerCase())) {
      setHierSearch("");
    }
    const ancestors = selectedAncestorKey ? selectedAncestorKey.split("/") : [];
    const neededExpand = ancestors.some((a) => !expandedRef.current.has(a));
    if (neededExpand) {
      setExpanded((prev) => expandedWithAncestors(prev, ancestors) as Set<string>);
    }
    const fromSceneClick = sceneSelectTick !== revealedTickRef.current;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const esc = typeof CSS !== "undefined" && CSS.escape
          ? CSS.escape(selectedId) : selectedId;
        const row = document.querySelector<HTMLElement>(`[data-hier-id="${esc}"]`);
        const scroller = row?.closest<HTMLElement>("[data-hier-scroll]");
        if (!row || !scroller) return; // Hierarchy masquée : réessai au retour
        revealedKeyRef.current = key;
        revealedTickRef.current = sceneSelectTick;
        const rowRect = row.getBoundingClientRect();
        const viewRect = scroller.getBoundingClientRect();
        const delta = hierarchyScrollDelta(
          rowRect.top, rowRect.bottom, viewRect.top, viewRect.bottom,
        );
        if (delta !== 0) scroller.scrollTop += delta;
        if (fromSceneClick || neededExpand || delta !== 0) {
          setHierPingId(selectedId);
          window.setTimeout(() => {
            setHierPingId((cur) => (cur === selectedId ? null : cur));
          }, 950);
        }
      });
    });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
  }, [selectedId, selectedAncestorKey, sceneSelectTick, dock, panels, isPhone]);
  useEffect(() => {
    editorRef.current?.setSpectator(isPhone);
    if (isPhone) {
      // Entrée en mode téléphone : plus de sélection, de menu ni de
      // panneau — vue 3D seule, spectateur en édition.
      setSelectedId(null);
      setOpenMenu(null);
      setContextMenu(null);
      setCompMenu(null);
      setMobilePanel("none");
      log("Mode téléphone : vue 3D plein écran, spectateur en édition (aucun panneau, aucune modification possible — tu vois l'édition des autres en direct). Play reste tactile. Tablette et PC gardent l'éditeur complet.");
    }
  }, [isPhone, log]);
  useEffect(() => { editorRef.current?.setTool(tool); }, [tool]);
  useEffect(() => { editorRef.current?.setSnap(snapOn ? snapInc : 0); }, [snapOn, snapInc]);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !networkRef.current) return;
    editor.syncAvatars([...presences.values()], networkRef.current.peerId);
  }, [presences]);

  // Autosave STRICTEMENT par contexte (1 projet par room, ADR-0037) :
  // - en solo : projet solo -> IndexedDB de ce navigateur uniquement,
  //   aucun envoi serveur (propriétaire comme invité) ;
  // - en room : projet de la room -> ligne de cette room (saveScene) +
  //   diffusion P2P aux autres joueurs. Jamais l'inverse : éditer une
  //   room n'écrase pas l'enregistrement local, éditer le solo ne touche
  //   aucune room.
  // Les valeurs sont capturées à la planification et le contexte est
  // revérifié au déclenchement : un timer en attente ne peut pas écrire
  // le projet d'un contexte dans l'autre après une bascule.
  useEffect(() => {
    if (playState !== "edit") return;
    // Spectateur téléphone : aucune sauvegarde ni diffusion, même en
    // écho d'un projet reçu — le téléphone ne renvoie jamais d'op.
    if (isPhone) return;
    const project: ProjectSnapshot = { scene, blueprintId, prefabs };
    if (!roomCode) {
      if (!hydratedRef.current) return;
      if (projectFingerprint(project) === lastPersistedSoloFingerprintRef.current) return;
      const t = window.setTimeout(() => {
        if (roomCodeRef.current || phoneRef.current) return; // bascule en room / téléphone entre-temps
        void persistSoloProject(project).catch((err) => {
          noteSaveFailure(project, "solo", null, err instanceof Error ? err.message : String(err));
        });
      }, 800);
      return () => window.clearTimeout(t);
    }
    const net = networkRef.current;
    if (!net) return;
    // Écho de ce qu'on vient de recevoir de la room : rien à renvoyer.
    if (projectFingerprint(project) === lastRemoteProjectRef.current) return;
    const code = roomCode;
    // Synchronisation fluide du projet remote : ops incrémentales
    // throttlées à 50 ms (leading + trailing), PAS débouncées — pendant
    // un drag de gizmo ou une saisie de script, les autres participants
    // voient le mouvement en continu (~20 envois/s, seuls les objets
    // modifiés voyagent), au lieu d'attendre la fin du geste. Le timer
    // n'est volontairement pas annulé à chaque édition : il lira l'état
    // le plus récent au déclenchement.
    if (!broadcastTimer.current) {
      broadcastTimer.current = window.setTimeout(() => {
        broadcastTimer.current = null;
        if (networkRef.current !== net || roomCodeRef.current !== code || phoneRef.current) return;
        const current = currentProject();
        const base = lastSyncedProjectRef.current;
        if (!base) {
          net.broadcast({
            t: "project",
            sceneJson: JSON.stringify(current.scene),
            blueprintId: current.blueprintId,
            prefabsJson: JSON.stringify(current.prefabs),
          });
        } else {
          const ops = diffProject(base, current);
          if (ops.length) net.broadcast({ t: "ops", ops });
        }
        lastSyncedProjectRef.current = current;
        lastRemoteProjectRef.current = projectFingerprint(current);
      }, 50);
    }
    // Snapshot serveur du projet complet de la room (arrivants tardifs,
    // persistance, resynchronisation) : débouncé, ce n'est pas le chemin
    // chaud — le temps réel passe par les ops ci-dessus.
    const payload = {
      sceneJson: JSON.stringify(project.scene),
      blueprintId: project.blueprintId,
      prefabsJson: JSON.stringify(project.prefabs),
    };
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      if (networkRef.current === net && roomCodeRef.current === code && !phoneRef.current) {
        void net.saveRoomProject(payload).then((v) => {
          if (v) { knownSceneVersion.current = v; noteSaveSuccess("room", code, project.scene.name); }
          else noteSaveFailure(project, "room", code, net.lastSaveError ?? "sauvegarde room non confirmée");
        });
      }
    }, 900);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [scene, blueprintId, prefabs, roomCode, playState, currentProject, isPhone, noteSaveSuccess, noteSaveFailure, persistSoloProject]);

  // Pseudo : mémorisé UNIQUEMENT dans le localStorage de ce navigateur
  // (auto-saisie à la prochaine connexion depuis le même navigateur).
  // Envoyé au serveur uniquement pour reconnaître le créateur
  // synchronisé en room, jamais rediffusé aux autres clients : la
  // prochaine personne qui rejoint ne retrouve pas le pseudo d'une autre.
  useEffect(() => { storePseudo(pseudo); }, [pseudo]);

  // Préférences relais/TURN/couleur persistées côté serveur
  // (propriétaire uniquement, SANS le pseudo ni le projet solo) ; pour un
  // invité elles restent en mémoire de session. Les valeurs déjà chargées
  // ne sont pas renvoyées en écho : seul un changement réel part.
  useEffect(() => {
    if (!hydratedRef.current || isOwnerRef.current !== true) return;
    const fingerprint = JSON.stringify({
      color: playerColor, relayUrl, turnUrl, turnUser, turnCred,
    });
    if (fingerprint === loadedPreferencesFingerprintRef.current) return;
    const t = window.setTimeout(() => {
      void api.savePreferences({ relayUrl, turnUrl, turnUser, turnCred, color: playerColor })
        .then((res) => {
          if (res.ok) loadedPreferencesFingerprintRef.current = fingerprint;
        })
        .catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [relayUrl, turnUrl, turnUser, turnCred, playerColor, isOwner]);

  // Blueprint ID : persisté par l'autosave contextuelle ci-dessus, dans le
  // projet courant uniquement (solo -> IndexedDB local, room -> sa ligne).

  // ---- Actions d'édition (DX Unity) ----
  const createObject = useCallback((kind: Kind, parentId: string | null = null, pos?: Vec3, name?: string) => {
    if (phoneRef.current) return null as unknown as GameObjectData; // spectateur téléphone
    // Prêts à poser UI : hiérarchie Canvas > élément(s) créée d'un bloc.
    const created = makeReadyObjects(kind, sceneRef.current, parentId);
    const root = created[0] as GameObjectData;
    if (pos) root.pos = pos;
    if (name?.trim()) root.name = name.trim();
    mutate((s) => ({ ...s, objects: [...s.objects, ...created] }));
    // Sélection : l'élément UI lui-même quand il y en a un, sinon la racine.
    setSelectedId((created[1] ?? root).id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (parentId) next.add(parentId);
      next.add(root.id);
      return next;
    });
    log(created.length > 1
      ? `GameObject créé : ${root.name} (${kindLabel(kind)}) avec ${created.length - 1} enfant(s) UI.`
      : `GameObject créé : ${root.name} (${kindLabel(kind)}).`);
    return root;
  }, [mutate, log]);

  const deleteObject = useCallback((id: string) => {
    if (phoneRef.current) return { name: id, deleted: 0 }; // spectateur téléphone
    const ids = new Set([id, ...descendants(sceneRef.current, id)]);
    const name = sceneRef.current.objects.find((o) => o.id === id)?.name;
    mutate((s) => ({ ...s, objects: s.objects.filter((o) => !ids.has(o.id)) }));
    if (selectedRef.current && ids.has(selectedRef.current)) setSelectedId(null);
    log(`Supprimé : ${name ?? id} (${ids.size} GameObject${ids.size > 1 ? "s" : ""}).`);
    return { name: name ?? id, deleted: ids.size };
  }, [mutate, log]);

  const duplicateObject = useCallback((id: string) => {
    if (phoneRef.current) return null; // spectateur téléphone
    const s = sceneRef.current;
    const subtree = [id, ...descendants(s, id)];
    const idMap = new Map<string, string>();
    for (const oid of subtree) idMap.set(oid, newId());
    const copies = subtree
      .map((oid) => s.objects.find((o) => o.id === oid))
      .filter((o): o is GameObjectData => Boolean(o))
      .map((o) => ({
        ...structuredClone(o),
        id: idMap.get(o.id) ?? newId(),
        name: o.id === id ? `${o.name} (Copy)` : o.name,
        parentId: o.parentId && idMap.has(o.parentId) ? (idMap.get(o.parentId) ?? null) : o.parentId,
        pos: o.id === id ? ([o.pos[0] + 0.6, o.pos[1], o.pos[2]] as Vec3) : o.pos,
      }));
    mutate((prev) => ({ ...prev, objects: [...prev.objects, ...copies] }));
    setSelectedId(idMap.get(id) ?? null);
    log(`Dupliqué : ${copies[0]?.name ?? ""}.`);
    return copies[0] ?? null;
  }, [mutate, log]);

  // Hiérarchie Unity-like (ADR-0033) : même chemin pour le drag &
  // drop, le menu contextuel, l'Inspector (Parent), le clavier et
  // WebMCP set_parent — undo, sync multi et export identiques.
  // Reparentage = transform monde préservé (hierarchy.ts).
  const moveObjectInHierarchy = useCallback((
    id: string, parentId: string | null, index?: number,
  ): { ok: boolean; error?: string; object?: GameObjectData; scene?: SceneData } => {
    if (phoneRef.current) return { ok: false, error: "Spectateur téléphone : édition refusée." };
    const result = moveInHierarchy(sceneRef.current, id, parentId, index);
    if (!result.ok) {
      log(result.error, "warning");
      return { ok: false, error: result.error };
    }
    if (result.scene === sceneRef.current) return { ok: true, object: result.object, scene: result.scene };
    mutate(() => result.scene);
    setSelectedId(id);
    if (parentId) {
      setExpanded((prev) => {
        const next = new Set(prev);
        next.add(parentId);
        return next;
      });
    }
    const parent = parentId
      ? sceneRef.current.objects.find((o) => o.id === parentId) : null;
    log(parent
      ? `« ${result.object.name} » déplacé sous « ${parent.name} » (position monde conservée).`
      : `« ${result.object.name} » déplacé à la racine de la hiérarchie.`);
    return { ok: true, object: result.object, scene: result.scene };
  }, [mutate, log]);

  const groupObjects = useCallback((
    ids: string[], name?: string,
  ): { ok: boolean; error?: string; object?: GameObjectData; scene?: SceneData } => {
    if (phoneRef.current) return { ok: false, error: "Spectateur téléphone : édition refusée." };
    const result = createGroup(sceneRef.current, ids, name);
    if (!result.ok) {
      log(result.error, "warning");
      return { ok: false, error: result.error };
    }
    mutate(() => result.scene);
    setSelectedId(result.object.id);
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(result.object.id);
      if (result.object.parentId) next.add(result.object.parentId);
      return next;
    });
    log(`Groupe « ${result.object.name} » créé (Empty parent, ${ids.length} objet${ids.length > 1 ? "s" : ""}, positions monde conservées).`);
    return { ok: true, object: result.object, scene: result.scene };
  }, [mutate, log]);

  const undo = useCallback(() => {
    if (phoneRef.current) return false; // spectateur téléphone
    const prev = undoStack.current.pop();
    if (!prev) return false;
    redoStack.current.push(JSON.stringify(sceneRef.current));
    setScene(parseSceneJson(prev));
    setHistoryTick((t) => t + 1);
    log("Undo.");
    return true;
  }, [setScene, log]);
  const redo = useCallback(() => {
    if (phoneRef.current) return false; // spectateur téléphone
    const next = redoStack.current.pop();
    if (!next) return false;
    undoStack.current.push(JSON.stringify(sceneRef.current));
    setScene(parseSceneJson(next));
    setHistoryTick((t) => t + 1);
    log("Redo.");
    return true;
  }, [setScene, log]);

  // Boutons VR : mêmes actions que le bureau (undo + diffusion multi inclus).
  vrPrimaryRef.current = (selectedId, createPos) => {
    if (selectedId && sceneRef.current.objects.some((o) => o.id === selectedId)) duplicateObject(selectedId);
    else createObject("cube", null, createPos);
  };
  vrDeleteRef.current = (selectedId) => {
    if (selectedId && sceneRef.current.objects.some((o) => o.id === selectedId)) deleteObject(selectedId);
  };
  vrUndoRef.current = () => undo();

  // Ctrl+S / File > Save : sauvegarde le projet du contexte courant, et
  // lui seul — en room, le projet de la room côté serveur (tout joueur) ;
  // en solo, l'enregistrement local IndexedDB de ce navigateur, sans
  // aucun envoi serveur (propriétaire comme invité). Loader overlay si
  // la sauvegarde d'une grosse map dépasse le court seuil.
  const saveLocal = useCallback(async (): Promise<{ ok: boolean; error: string | null; context: "solo" | "room"; roomCode: string | null }> => {
    const code = roomCodeRef.current;
    if (phoneRef.current) {
      // Spectateur téléphone : jamais de sauvegarde ni de diffusion.
      return { ok: false, error: PHONE_SPECTATOR_MESSAGE, context: code ? "room" : "solo", roomCode: code };
    }
    const net = networkRef.current;
    if (code && net) {
      const project = currentProject();
      const token = beginMapLoad(`Sauvegarde de la room ${code}`, {
        phase: "envoi-room",
        message: `Envoi du projet de la room « ${project.scene.name} » au serveur…`,
        note: "Ton enregistrement solo local n'est pas touché.",
      });
      try {
        const payload = {
          sceneJson: JSON.stringify(project.scene),
          blueprintId: project.blueprintId,
          prefabsJson: JSON.stringify(project.prefabs),
        };
        net.broadcast({ t: "project", ...payload });
        const version = await net.saveRoomProject(payload);
        if (version) {
          knownSceneVersion.current = version;
          noteSaveSuccess("room", code, project.scene.name);
          lastRemoteProjectRef.current = projectFingerprint(project);
          lastSyncedProjectRef.current = cloneProject(project);
          log(`Projet de la room ${code} sauvegardé côté serveur : « ${project.scene.name} » (scène, scripts, Blueprint ID, prefabs). Ton enregistrement solo local n'a pas été touché.`);
          setNotice(`Projet de la room ${code} sauvegardé.`);
          return { ok: true, error: null, context: "room", roomCode: code };
        }
        const raw = net.lastSaveError ?? "sauvegarde room non confirmée";
        noteSaveFailure(project, "room", code, raw);
        return { ok: false, error: `Sauvegarde du projet de la room ${code} impossible : ${raw}`, context: "room", roomCode: code };
      } finally {
        endMapLoad(token);
      }
    }
    if (!hydratedRef.current) {
      log("Chargement du projet solo local en cours : réessaie dans un instant.", "warning");
      return { ok: false, error: "Chargement du projet solo local en cours : réessaie dans un instant.", context: "solo", roomCode: null };
    }
    const project = currentProject();
    const token = beginMapLoad("Sauvegarde locale", {
      phase: "sauvegarde-locale",
      message: `Enregistrement de « ${project.scene.name} » dans ${SOLO_LOCAL_STORAGE_LABEL}…`,
      note: "Aucun envoi au serveur en solo.",
    });
    try {
      await persistSoloProject(project);
      log(`Projet solo sauvegardé localement : « ${project.scene.name} » (${project.scene.objects.length} GameObjects, ${SOLO_LOCAL_STORAGE_LABEL}, retrouvé à la prochaine ouverture dans ce navigateur). Aucun envoi au serveur, aucune room touchée.`);
      setNotice("Projet solo sauvegardé localement dans ce navigateur.");
      return { ok: true, error: null, context: "solo", roomCode: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      noteSaveFailure(project, "solo", null, msg);
      return { ok: false, error: msg, context: "solo", roomCode: null };
    } finally {
      endMapLoad(token);
    }
  }, [log, currentProject, noteSaveSuccess, noteSaveFailure, persistSoloProject, beginMapLoad, endMapLoad]);

  // Bandeau échec de sauvegarde : Réessayer (restaure d'abord la copie
  // locale si le projet courant n'est plus celui en échec, dans le bon
  // contexte uniquement), Restaurer la copie locale, Ignorer.
  const retryFailedSave = useCallback(async () => {
    if (!saveFailure || saveFailure.retrying) return;
    // Même verrou que Restaurer : réessayer depuis un autre contexte
    // sauvegarderait le mauvais projet et risquerait d'effacer la copie.
    if (saveFailure.context === "room" && roomCodeRef.current !== saveFailure.roomCode) {
      log(`Copie locale de « ${saveFailure.projectName} » : elle appartient à la room ${saveFailure.roomCode}, rejoins cette room pour réessayer sa sauvegarde (jamais depuis le solo ni une autre room).`, "warning");
      setNotice(`Copie locale de la room ${saveFailure.roomCode} : rejoins cette room pour réessayer.`);
      return;
    }
    if (saveFailure.context === "solo" && roomCodeRef.current) {
      log(`Copie locale solo de « ${saveFailure.projectName} » : quitte la room pour réessayer sa sauvegarde dans le solo.`, "warning");
      setNotice("Copie locale solo : quitte la room pour réessayer.");
      return;
    }
    setSaveFailure((prev) => (prev ? { ...prev, retrying: true } : prev));
    try {
      const backup = await loadProjectBackup();
      const inRoom = roomCodeRef.current;
      if (backup && backup.context === saveFailure.context
        && (backup.context === "solo" ? !inRoom : inRoom === backup.roomCode)
        && projectFingerprint(currentProject()) !== projectFingerprint({
          scene: parseSceneJson(backup.sceneJson),
          blueprintId: backup.blueprintId,
          prefabs: parsePrefabsJson(backup.prefabsJson),
        })) {
        switchProject({
          scene: parseSceneJson(backup.sceneJson),
          blueprintId: backup.blueprintId,
          prefabs: parsePrefabsJson(backup.prefabsJson),
        });
        log(`Copie locale de « ${backup.projectName} » restaurée dans l'éditeur avant de réessayer la sauvegarde.`);
      }
      const res = await saveLocal();
      if (res.ok) log(`Sauvegarde de « ${saveFailure.projectName} » réussie au nouvel essai : copie locale effacée.`);
    } catch (err) {
      log(`Nouvel essai de sauvegarde impossible : ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setSaveFailure((prev) => (prev ? { ...prev, retrying: false } : prev));
    }
  }, [saveFailure, currentProject, switchProject, saveLocal, log]);

  const restoreSaveBackup = useCallback(async () => {
    const backup = await loadProjectBackup();
    if (!backup) { setSaveFailure(null); return; }
    if (backup.context === "room" && roomCodeRef.current !== backup.roomCode) {
      log(`Copie locale de « ${backup.projectName} » : elle appartient à la room ${backup.roomCode}, rejoins cette room pour la restaurer (jamais restaurée dans le solo ni une autre room).`, "warning");
      setNotice(`Copie locale de la room ${backup.roomCode} : rejoins cette room pour la restaurer.`);
      return;
    }
    if (backup.context === "solo" && roomCodeRef.current) {
      log(`Copie locale solo de « ${backup.projectName} » : quitte la room pour la restaurer dans le solo.`, "warning");
      setNotice("Copie locale solo : quitte la room pour la restaurer.");
      return;
    }
    switchProject({
      scene: parseSceneJson(backup.sceneJson),
      blueprintId: backup.blueprintId,
      prefabs: parsePrefabsJson(backup.prefabsJson),
    });
    log(`Copie locale de « ${backup.projectName} » restaurée (${new Date(backup.savedAt).toLocaleString("fr-FR")}). Sauvegarde ${backup.context === "room" ? "serveur de la room" : "locale"} toujours à réessayer depuis le bandeau.`);
    setNotice(`Copie locale de « ${backup.projectName} » restaurée : réessaie la sauvegarde.`);
  }, [switchProject, log]);

  const dismissSaveFailure = useCallback(() => {
    void clearProjectBackup();
    saveFailureLogRef.current = "";
    setSaveFailure(null);
    log("Copie locale de secours ignorée et effacée à ta demande.");
  }, [log]);

  // Même export que le bouton « Builder pour VRChat » ; download=false sert
  // aux outils WebMCP qui récupèrent le résumé (ou le zip en base64).
  const buildVRChat = useCallback(async (download = true) => {
    // Assets importés d'un projet Unity (ADR-0038) : fichiers d'origine
    // relus depuis IndexedDB et réinclus tels quels dans le zip.
    // Meshes, textures de tous les slots (albédo/normal/émission/
    // extra/terrain) et .mat d'origine non édités.
    const sourceGuids = collectImportedSourceGuids(sceneRef.current);
    const importedSourceFiles = sourceGuids.length
      ? await loadImportedSourceFiles(sourceGuids)
      : [];
    const files = buildUnityExport(sceneRef.current, {
      blueprintId: blueprintRef.current,
      prefabs: prefabsRef.current,
      importedSourceFiles,
    });
    const blob = zipFiles(files);
    const filename = `${sceneRef.current.name}-VRChat.zip`;
    if (download) downloadBlob(blob, filename);
    log(`Builder VRChat : zip généré (${files.length} fichiers : .unity YAML, .meta, matériaux, scripts, prefabs, ProjectSettings, métadonnées de réouverture, README d'import). Référence : ${UNITY_REFERENCE_LABEL}. Le Build & Publish final se fait dans Unity + SDK Worlds. Ce zip se rouvre ici via File > Open Project… (round-trip exact).`);
    if (download) setNotice("Zip VRChat téléchargé : suis le README-VRChat.md pour l'import Unity.");
    return { filename, files: files.map((f) => f.path), blob };
  }, [log]);

  const importSceneText = useCallback((text: string, fileName: string) => {
    if (phoneRef.current) throw new Error(PHONE_SPECTATOR_MESSAGE);
    const imported = fileName.toLowerCase().endsWith(".json")
      ? parseSceneJson(text)
      : parseUnityYaml(text, fileName);
    setScene(imported, { undo: true });
    setSelectedId(null);
    log(`Import réussi : ${fileName} → ${imported.objects.length} GameObjects.`);
    setNotice(`Scène importée : ${imported.name}`);
    return imported;
  }, [setScene, log]);

  // Import d'une scène seule (.unity YAML / .json) : lecture en flux
  // avec progression réelle, analyse, construction, puis sauvegarde du
  // contexte courant (locale en solo, room côté serveur), loader overlay
  // si ça dure. Sans limite de poids imposée ; si le navigateur sature
  // réellement, erreur française + détail brut, projet intact.
  const importFile = useCallback(async (file: File) => {
    const token = beginMapLoad(`Ouverture de « ${file.name} »`, {
      fileSize: file.size,
      phase: "lecture",
      message: `Lecture de la scène ${file.name}…`,
    });
    try {
      const decoder = new TextDecoder("utf-8");
      const parts: string[] = [];
      let done = 0;
      const reader = file.stream().getReader();
      for (;;) {
        const { done: finished, value } = await reader.read();
        if (finished) break;
        if (!value || value.length === 0) continue;
        done += value.length;
        parts.push(decoder.decode(value, { stream: true }));
        updateMapLoad(token, {
          message: `Lecture de la scène ${file.name}…`,
          file: file.name,
          doneBytes: done, totalBytes: file.size, doneFiles: 0, totalFiles: 1,
        });
      }
      parts.push(decoder.decode());
      updateMapLoad(token, {
        phase: "analyse",
        message: `Analyse de la scène ${file.name}…`,
        file: file.name,
      });
      await yieldForLoader();
      const text = parts.join("");
      const imported = file.name.toLowerCase().endsWith(".json")
        ? parseSceneJson(text)
        : parseUnityYaml(text, file.name);
      updateMapLoad(token, {
        phase: "construction",
        message: `Construction de la scène « ${imported.name} » (${imported.objects.length} GameObjects)…`,
        file: file.name,
      });
      await yieldForLoader();
      setScene(imported, { undo: true });
      setSelectedId(null);
      await yieldForLoader();
      log(`Import réussi : ${file.name} → ${imported.objects.length} GameObjects.`);
      setNotice(`Scène importée : ${imported.name}`);
      await saveLocal();
    } catch (err) {
      const raw = err instanceof Error ? `${err.name} : ${err.message}` : String(err);
      const saturated = err instanceof RangeError
        || /out of memory|allocation failed|invalid array length|string length/i.test(raw);
      const msg = saturated
        ? `Le navigateur a saturé en mémoire pendant la lecture de « ${file.name} » (${formatBytes(file.size)}) : l'éditeur n'impose aucune limite de poids, mais cette scène dépasse la mémoire disponible dans cet onglet. Ferme d'autres onglets puis réessaie. Projet courant intact.`
        : err instanceof Error ? err.message : String(err);
      log(`Import refusé (${file.name}) : ${msg} Détail brut : ${raw}`, "error");
      setNotice(msg);
      activateTab("console");
    } finally {
      endMapLoad(token);
    }
  }, [setScene, saveLocal, log, activateTab, beginMapLoad, updateMapLoad, endMapLoad, yieldForLoader]);

  // ---- Play / Pause / Step ----
  const physicsStep = useCallback((dt: number) => {
    const s = sceneRef.current;
    let changed = false;
    const objects = s.objects.map((o) => {
      if (!o.rigidbody.enabled || !o.rigidbody.gravity || o.rigidbody.kinematic || !o.active) return o;
      const vy = (velocities.current.get(o.id) ?? 0) - 9.81 * dt;
      const floor = Math.abs(o.scale[1]) / 2;
      let y = o.pos[1] + vy * dt;
      if (y <= floor) { y = floor; velocities.current.set(o.id, 0); }
      else velocities.current.set(o.id, vy);
      if (y !== o.pos[1]) { changed = true; return { ...o, pos: [o.pos[0], y, o.pos[2]] as Vec3 }; }
      return o;
    });
    if (changed) {
      const next = { ...s, objects };
      sceneRef.current = next;
      setSceneState(next);
    }
    // Scripts simulés : Update(), événements différés, proximité.
    const sim = simRef.current;
    if (sim) {
      sim.update(dt);
      const label = sim.proximityLabel();
      setPlayProximity((prev) => (
        prev?.objectId === label?.objectId && prev?.label === label?.label ? prev : label
      ));
    }
  }, []);

  // ---- Simulation Play des scripts (playSim.ts) ----
  // Les mutations des scripts vivent dans la scène locale de travail,
  // jamais diffusées ni sauvegardées : Stop restaure le snapshot.
  const refreshInteractables = useCallback(() => {
    const sim = simRef.current;
    editorRef.current?.setInteractables(sim ? sim.interactables() : new Map());
  }, []);

  const triggerInteract = useCallback((objectId: string, via: string) => {
    const sim = simRef.current;
    if (!sim || playRef.current === "edit") return;
    if (sim.trigger(objectId, via)) refreshInteractables();
  }, [refreshInteractables]);

  const handleInteractHover = useCallback((info: InteractableInfo | null) => {
    playHoverRef.current = info;
    setPlayHover(info);
    // Méthode « regard » : déclenche à l'entrée du regard (réarmée à la
    // sortie), géré par la simulation.
    simRef.current?.setHovered(info?.objectId ?? null);
    refreshInteractables();
  }, [refreshInteractables]);
  interactHoverRef.current = handleInteractHover;
  interactRef.current = triggerInteract;

  const togglePlay = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (playRef.current === "edit") {
      playSnapshot.current = JSON.stringify(sceneRef.current);
      velocities.current.clear();
      const spawn = findSpawnObject(sceneRef.current);
      editor.physicsStep = physicsStep;
      editor.paused = false;
      // Interpréteur honnête des scripts attachés (TS + Udon# direct) :
      // Start() tourne, la fonction d'interaction choisie par objet est
      // déclenchée selon sa méthode réglée (clic/proximité/touche/regard).
      const mutatePlayObject = (id: string, patch: Partial<GameObjectData>) => {
        const next: SceneData = {
          ...sceneRef.current,
          objects: sceneRef.current.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
        };
        sceneRef.current = next;
        setSceneState(next);
      };
      const sim = new PlaySimulation(sceneRef.current, {
        getObject: (id) => sceneRef.current.objects.find((o) => o.id === id),
        findObjectByName: (name) => sceneRef.current.objects.find((o) => o.name === name),
        setColor: (id, color) => mutatePlayObject(id, { color }),
        setActive: (id, active) => mutatePlayObject(id, { active }),
        setTransform: (id, patch) => mutatePlayObject(id, patch),
        setText: (id, text) => {
          const obj = sceneRef.current.objects.find((o) => o.id === id);
          if (!obj) return;
          mutatePlayObject(id, {
            vrc: {
              ...obj.vrc,
              textMeshPro: { ...obj.vrc.textMeshPro, text },
              uiText: { ...obj.vrc.uiText, text },
            },
          });
        },
        log,
        playerName: pseudo.trim() || "Joueur",
        // Scripts Play : coordonnées Unity (transform.position),
        // converties à la frontière du rendu Three.js (ADR-0041).
        playerPosition: () => editorRef.current?.playerPositionUnity() ?? [0, 1.6, 0],
        teleportPlayer: (pos) => editorRef.current?.teleportPlayerUnity(pos),
      });
      simRef.current = sim;
      editor.startPlay(spawn?.pos ?? [0, 0, -2]);
      sim.start();
      editor.setInteractables(sim.interactables());
      setPlayState("play");
      activateTab("game");
      log("Play : WASD/ZQSD pour marcher, glisser pour regarder, Espace pour sauter. Clique sur un objet interactif (ou vise-le : son texte d'interaction s'affiche). La scène sera restaurée à l'arrêt (comme Unity).");
    } else {
      simRef.current?.dispose();
      simRef.current = null;
      setPlayHover(null);
      setPlayProximity(null);
      playHoverRef.current = null;
      editor.stopPlay();
      editor.physicsStep = null;
      if (playSnapshot.current) setScene(parseSceneJson(playSnapshot.current), { remote: true });
      playSnapshot.current = null;
      setPlayState("edit");
      activateTab("scene");
      log("Stop : scène restaurée à l'état d'avant Play (couleurs, positions, activations des scripts annulées).");
    }
  }, [physicsStep, setScene, log, activateTab, pseudo]);

  const togglePause = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || playRef.current === "edit") return;
    const next = playRef.current === "paused" ? "play" : "paused";
    editor.paused = next === "paused";
    setPlayState(next);
    log(next === "paused" ? "Pause." : "Reprise.");
  }, [log]);

  const stepOnce = useCallback(() => {
    if (playRef.current === "edit") { togglePlay(); return; }
    physicsStep(1 / 60);
    log("Step : une frame de physique avancée.");
  }, [physicsStep, togglePlay, log]);

  // ---- Raccourcis Unity ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Échap ferme la popup de démarrage (édition solo), même depuis le
      // champ pseudo qui a le focus à l'ouverture.
      if (!entered && e.key === "Escape") { e.preventDefault(); closeWelcome(); return; }
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;
      if (typing) return;
      if (phoneRef.current) {
        // Spectateur téléphone : aucun raccourci d'édition (Ctrl+S/Z/Y/D,
        // outils, Suppr…). En Play, la touche d'interaction réglée sur
        // l'objet visé reste active.
        if (playRef.current === "play") {
          const hover = playHoverRef.current;
          if (hover && hover.method === "key"
            && (e.code === `Key${hover.key}` || e.code === `Digit${hover.key}`)) {
            e.preventDefault();
            interactRef.current(hover.objectId, `touche ${hover.key}`);
          }
        }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === "KeyO") { e.preventDefault(); projectZipInputRef.current?.click(); return; }
      if (mod && e.code === "KeyS") { e.preventDefault(); void saveLocal(); return; }
      if (mod && e.code === "KeyZ" && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((mod && e.code === "KeyY") || (mod && e.shiftKey && e.code === "KeyZ")) { e.preventDefault(); redo(); return; }
      if (mod && e.code === "KeyD") {
        e.preventDefault();
        if (selectedRef.current) duplicateObject(selectedRef.current);
        return;
      }
      if (mod && e.shiftKey && e.code === "KeyN") { e.preventDefault(); createObject("empty"); return; }
      if (playRef.current !== "edit") {
        // Méthode d'interaction « touche clavier » : la touche réglée sur
        // l'objet visé déclenche sa fonction choisie.
        const hover = playHoverRef.current;
        if (hover && hover.method === "key" && playRef.current === "play"
          && (e.code === `Key${hover.key}` || e.code === `Digit${hover.key}`)) {
          e.preventDefault();
          interactRef.current(hover.objectId, `touche ${hover.key}`);
        }
        return;
      }
      if (editorRef.current?.flyHeld) return; // vol clic droit + WASD/QE : pas de changement d'outil
      switch (e.code) {
        case "KeyQ": setTool("hand"); break;
        case "KeyW": setTool("translate"); break;
        case "KeyE": setTool("rotate"); break;
        case "KeyR": setTool("scale"); break;
        case "KeyF":
          if (selectedRef.current) editorRef.current?.focusOn(selectedRef.current);
          else editorRef.current?.frameAll();
          break;
        case "Delete":
        case "Backspace":
          if (selectedRef.current) deleteObject(selectedRef.current);
          break;
        case "Escape":
          setOpenMenu(null); setContextMenu(null); setSelectedId(null);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveLocal, undo, redo, duplicateObject, createObject, deleteObject, entered, closeWelcome]);

  // Regard souris en Play (glisser)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let dragging = false;
    let lastX = 0, lastY = 0;
    const down = (e: PointerEvent) => { if (playRef.current !== "edit") { dragging = true; lastX = e.clientX; lastY = e.clientY; } };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      editorRef.current?.lookDelta(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX; lastY = e.clientY;
    };
    const up = () => { dragging = false; };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  // ---- Multi-joueurs ----
  // Aucun client ne reçoit le pseudo d'un autre : étiquette locale
  // générique distinguée par la fin du peerId (couleur en plus).
  const peerLabel = (id: string) => `Créateur ${id.slice(-4)}`;
  const makeNetwork = useCallback(() => {
    const net = new RoomNetwork({
      onPeers: (peers) => {
        setPlayers(peers);
        setPresences((prev) => {
          const next = new Map(prev);
          for (const p of peers) {
            const existing = next.get(p.id);
            next.set(p.id, {
              id: p.id, label: peerLabel(p.id), color: p.color,
              pos: existing?.pos ?? ([p.pos[0] ?? 0, p.pos[1] ?? 1.6, p.pos[2] ?? 0] as Vec3),
              yaw: existing?.yaw ?? p.yaw,
              mic: p.mic,
            });
          }
          for (const id of [...next.keys()]) if (!peers.some((p) => p.id === id)) next.delete(id);
          return next;
        });
      },
      onData: (from, msg: DataMessage) => {
        if (msg.t === "presence") {
          setPresences((prev) => {
            const next = new Map(prev);
            const base = next.get(from);
            next.set(from, {
              id: from, label: base?.label ?? peerLabel(from), color: base?.color ?? "#ffffff",
              pos: msg.pos, yaw: msg.yaw, mic: msg.mic,
            });
            return next;
          });
        } else if (msg.t === "ops") {
          // Synchronisation fluide : ops incrémentales d'un autre
          // participant, appliquées au projet de la room uniquement.
          // L'éditeur 3D réconcilie par id (pas de rechargement de scène).
          lastDcSceneAt.current = Date.now();
          try {
            if (playRef.current === "edit" && Array.isArray(msg.ops)) {
              applyRemoteProject(applyProjectOps(currentProject(), msg.ops));
            }
          } catch { /* ignore */ }
        } else if (msg.t === "project") {
          lastDcSceneAt.current = Date.now();
          try {
            applyRemoteProject({
              scene: parseSceneJson(msg.sceneJson),
              blueprintId: msg.blueprintId ?? "",
              prefabs: parsePrefabsJson(msg.prefabsJson ?? "[]"),
            });
          } catch { /* ignore */ }
        } else if (msg.t === "scene") {
          // Ancien client : scène seule, Blueprint/prefabs de la room gardés.
          lastDcSceneAt.current = Date.now();
          try {
            applyRemoteProject({
              scene: parseSceneJson(msg.sceneJson),
              blueprintId: blueprintRef.current,
              prefabs: prefabsRef.current,
            });
          } catch { /* ignore */ }
        }
      },
      onLog: log,
      onVoiceState: (peerId, connected) => {
        setVoicePeers((prev) => {
          const next = new Set(prev);
          if (connected) next.add(peerId); else next.delete(peerId);
          return next;
        });
      },
      getPresence: () => {
        const editor = editorRef.current;
        const p = editor ? editor.editorPresence() : { pos: [0, 1.6, -2] as Vec3, yaw: 0 };
        return { pos: p.pos, yaw: p.yaw, mic: networkRef.current?.micOn ?? false };
      },
      onSceneVersion: (version, updatedBy) => {
        // Filet de sécurité : le snapshot serveur de la room est plus
        // récent que ce qu'on connaît (arrivant tardif, ops manquées
        // pendant une coupure P2P…) -> on recharge le projet complet de
        // la room. Le temps réel normal passe par les ops DataChannel.
        if (version <= knownSceneVersion.current) return;
        if (updatedBy === networkRef.current?.peerId) {
          knownSceneVersion.current = version;
          return;
        }
        if (fetchingProjectRef.current || playRef.current !== "edit") return;
        fetchingProjectRef.current = true;
        void networkRef.current?.fetchProject().then((res) => {
          fetchingProjectRef.current = false;
          if (!res || playRef.current !== "edit") return;
          knownSceneVersion.current = Math.max(knownSceneVersion.current, res.sceneVersion);
          // Ne pas réappliquer un snapshot identique à l'état courant.
          const project: ProjectSnapshot = {
            scene: parseSceneJson(res.sceneJson),
            blueprintId: res.blueprintId,
            prefabs: parsePrefabsJson(res.prefabsJson),
          };
          if (projectFingerprint(project) !== projectFingerprint(currentProject())) {
            applyRemoteProject(project);
          }
        }).catch(() => { fetchingProjectRef.current = false; });
      },
    }, {
      // Auto-hébergé (standalone) : sans URL configurée, le relais est
      // celui du même serveur, même port, sur /relay.
      relayUrl: relayUrl.trim() || (standalone
        ? `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/relay`
        : ""),
      turnUrl, turnUser, turnCred,
    });
    networkRef.current = net;
    return net;
  }, [log, relayUrl, standalone, turnUrl, turnUser, turnCred, applyRemoteProject, currentProject]);

  // Quitter une room : le projet de la room est d'abord sauvegardé dans SA
  // ligne serveur (flush, même si l'autosave débouncée n'a pas encore
  // tourné), puis l'enregistrement solo local mis de côté à l'entrée est
  // restauré tel quel. Le solo local n'a jamais été lu ni écrit pendant
  // la room, et il n'est pas renvoyé au serveur à la sortie.
  const leaveRoom = useCallback(async (): Promise<{ left: boolean; restoredProjectName: string | null }> => {
    const net = networkRef.current;
    const code = roomCodeRef.current;
    if (!net && !code) return { left: false, restoredProjectName: null };
    const token = beginMapLoad(code ? `Sortie de la room ${code}` : "Sortie de la room", {
      phase: "envoi-room",
      message: code ? `Sauvegarde du projet de la room ${code} côté serveur…` : "Sortie de la room…",
      note: "Ton enregistrement solo local sera restauré tel quel, sans envoi au serveur.",
    });
    try {
      if (broadcastTimer.current) { window.clearTimeout(broadcastTimer.current); broadcastTimer.current = null; }
      if (saveTimer.current) { window.clearTimeout(saveTimer.current); saveTimer.current = null; }
      if (net && code && !phoneRef.current) {
        const project = currentProject();
        const payload = {
          sceneJson: JSON.stringify(project.scene),
          blueprintId: project.blueprintId,
          prefabsJson: JSON.stringify(project.prefabs),
        };
        net.broadcast({ t: "project", ...payload });
        const version = await net.saveRoomProject(payload);
        if (version) knownSceneVersion.current = version;
        else log(`Projet de la room ${code} non confirmé côté serveur avant la sortie (réseau ?) : la dernière autosave fait foi.`, "warning");
      } else if (net && code) {
        // Spectateur téléphone : sortie sans flush — le téléphone n'a rien
        // modifié, il ne renvoie ni projet ni snapshot à la room.
        log(`Room ${code} quittée en spectateur téléphone : aucune modification envoyée.`);
      }
      await net?.leave();
      networkRef.current = null;
      roomCodeRef.current = null;
      setRoomCode(null);
      syncRoomUrl(null);
      setPlayers([]);
      setPresences(new Map());
      setMicOn(false);
      setSignalingMode(null);
      stopPlayIfNeeded();
      const solo = soloProjectRef.current;
      soloProjectRef.current = null;
      if (solo) {
        updateMapLoad(token, {
          phase: "restauration-locale",
          message: `Restauration de ton enregistrement local « ${solo.scene.name} » (${solo.scene.objects.length} GameObjects)…`,
        });
        await yieldForLoader();
        switchProject(solo);
        lastPersistedSoloFingerprintRef.current = projectFingerprint(solo);
        await yieldForLoader();
        log(`Room ${code ?? ""} quittée : projet de la room conservé côté serveur (rejoins-la avec son code pour le retrouver), enregistrement solo local « ${solo.scene.name} » restauré tel quel depuis ce navigateur. Aucun envoi du solo au serveur.`);
        setNotice(`Projet solo local « ${solo.scene.name} » restauré.`);
        return { left: true, restoredProjectName: solo.scene.name };
      }
      log("Room quittée. Édition solo locale.");
      return { left: true, restoredProjectName: null };
    } finally {
      endMapLoad(token);
    }
  }, [log, currentProject, switchProject, stopPlayIfNeeded, syncRoomUrl, beginMapLoad, updateMapLoad, endMapLoad, yieldForLoader]);

  // overrides : utilisés par les outils WebMCP (pseudo/code/couleur/source
  // du projet passés en paramètres) ; sans eux, ce sont les champs de
  // l'UI qui font foi. 1 projet par room, règle d'envoi stricte
  // (ADR-0037) : créer une room en copiant le solo est le SEUL moment où
  // le projet local est envoyé au serveur (il devient le projet de la
  // room) ; créer avec un nouveau projet n'envoie pas le solo ; rejoindre
  // n'envoie pas le solo du tout — l'enregistrement local est mis de côté
  // intact, la map de la room s'affiche/s'édite, puis le local est
  // restauré tel quel à la sortie. Loader overlay si ça dure.
  const enterRoom = useCallback(async (
    mode: "create" | "join",
    overrides?: {
      pseudo?: string; code?: string; color?: string;
      projectSource?: "copy" | "new"; projectName?: string; template?: "vrchat" | "empty";
    },
  ): Promise<{ ok: boolean; code: string | null; error: string | null; mode: "integree" | "relais" | null; projectName: string | null; soloProjectName: string | null }> => {
    const name = (overrides?.pseudo ?? pseudo).trim();
    const code = (overrides?.code ?? joinCode).trim().toUpperCase();
    const color = overrides?.color ?? playerColor;
    const fail = (error: string) => ({ ok: false, code: null, mode: null, error, projectName: null, soloProjectName: null });
    if (!name) {
      setNotice("Choisis un pseudo avant de rejoindre la room.");
      return fail("Choisis un pseudo avant de rejoindre la room (paramètre pseudo).");
    }
    if (mode === "join" && !code) {
      return fail("Code de room manquant : fournis le code partagé par l'hôte (format MAP-XXXX-XXXX).");
    }
    if (mode === "create" && phoneRef.current) {
      const msg = "Création de room désactivée sur téléphone (spectateur) : rejoins une room avec son code pour voir l'édition des autres, ou crée la room depuis une tablette ou un PC.";
      setNotice(msg);
      return fail(msg);
    }
    const source = overrides?.projectSource ?? createRoomSource;
    const newProjectName = cleanProjectName(overrides?.projectName ?? createRoomProjectName);
    if (mode === "create" && source === "new" && !newProjectName) {
      setNotice("Donne un nom au nouveau projet de la room.");
      return fail("Donne un nom au nouveau projet de la room (paramètre projectName).");
    }
    if (overrides?.pseudo) setPseudo(name);
    if (overrides?.color) setPlayerColor(color);
    if (overrides?.code) setJoinCode(code);
    setJoining(true);
    setNotice("");
    const token = beginMapLoad(
      mode === "create" ? "Création de la room" : `Jonction de la room ${code}`,
      {
        phase: "sauvegarde-locale",
        message: "Enregistrement local de ton projet solo avant la bascule…",
        note: mode === "create" && source === "copy"
          ? "L'envoi au serveur n'a lieu que maintenant, pour créer la room avec une copie de ton projet local."
          : "Ton enregistrement local reste intact et n'est pas envoyé au serveur.",
      },
    );
    try {
      // Déjà dans une room : on la quitte proprement (son projet est
      // sauvegardé, le solo local restauré) avant d'en créer/rejoindre une
      // autre — le projet d'une room ne fuit jamais dans une autre.
      if (networkRef.current || roomCodeRef.current) await leaveRoom();
      stopPlayIfNeeded();
      const solo = currentProject();
      // Enregistrement local avant bascule (jamais un envoi serveur) :
      // aucune édition récente (< délai d'autosave) ne doit être perdue.
      // Téléphone spectateur : on ne touche pas à l'enregistrement local.
      if (hydratedRef.current && !phoneRef.current) {
        try {
          await persistSoloProject(solo);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          noteSaveFailure(solo, "solo", null, msg);
          throw new Error(`Enregistrement local impossible avant la bascule room : ${msg} Ton projet reste ouvert en solo, rien n'a été envoyé au serveur.`);
        }
      }
      const net = makeNetwork();
      let roomCodeResult: string;
      let roomProject: ProjectSnapshot;
      if (mode === "create") {
        roomProject = source === "copy"
          ? cloneProject(solo)
          : {
              scene: (overrides?.template ?? "vrchat") === "vrchat"
                ? defaultScene(newProjectName)
                : emptyScene(newProjectName),
              blueprintId: "",
              // Prefabs : copiés comme point de départ, puis indépendants
              // (ceux de la room et ceux du solo divergeront sans se toucher).
              prefabs: structuredClone(solo.prefabs),
            };
        updateMapLoad(token, {
          phase: "envoi-room",
          message: source === "copy"
            ? `Envoi de la copie de « ${solo.scene.name} » pour créer la room (seul envoi du projet local)…`
            : `Création de la room avec le nouveau projet « ${roomProject.scene.name} » (ton solo local n'est pas envoyé)…`,
        });
        const res = await net.create({
          sceneJson: JSON.stringify(roomProject.scene),
          blueprintId: roomProject.blueprintId,
          prefabsJson: JSON.stringify(roomProject.prefabs),
        }, name, color);
        knownSceneVersion.current = res.sceneVersion;
        roomCodeResult = res.code;
        log(source === "copy"
          ? `Room créée : ${res.code}. C'est le seul moment où ton projet local « ${solo.scene.name} » a été envoyé au serveur : sa copie devient le projet de la room. À partir de maintenant ils sont indépendants : éditer la room ne touche pas ton enregistrement local, restauré tel quel à la sortie. Partage le code ou le lien d'invitation (Multi > Copier le lien de la room, ?room=CODE, sans pseudo) pour inviter (max 8 joueurs, mesh P2P).`
          : `Room créée : ${res.code}, avec le nouveau projet « ${roomProject.scene.name} ». Ton enregistrement solo local « ${solo.scene.name} » n'a pas été envoyé et reste intact, restauré à la sortie. Partage le code ou le lien d'invitation (Multi > Copier le lien de la room, ?room=CODE, sans pseudo) pour inviter (max 8 joueurs, mesh P2P).`);
      } else {
        updateMapLoad(token, {
          phase: "reception-room",
          message: `Récupération de la map de la room ${code} (ton enregistrement local reste de côté, intact)…`,
        });
        const res = await net.join(code, name, color);
        knownSceneVersion.current = res.sceneVersion;
        roomCodeResult = code;
        roomProject = {
          scene: parseSceneJson(res.sceneJson),
          blueprintId: res.blueprintId,
          prefabs: parsePrefabsJson(res.prefabsJson),
        };
        log(`Room rejointe : ${code} (${res.peers.length} joueur(s)). Map de la room affichée : « ${roomProject.scene.name} ». Ton enregistrement solo local « ${solo.scene.name} » n'a pas été envoyé au serveur : il est mis de côté intact et sera restauré tel quel quand tu quitteras la room.`);
      }
      soloProjectRef.current = solo;
      updateMapLoad(token, {
        phase: "construction",
        message: `Construction de la map de la room « ${roomProject.scene.name} » (${roomProject.scene.objects.length} GameObjects)…`,
      });
      await yieldForLoader();
      switchProject(roomProject);
      await yieldForLoader();
      roomCodeRef.current = roomCodeResult;
      setRoomCode(roomCodeResult);
      syncRoomUrl(roomCodeResult);
      setSignalingMode(net.mode);
      setEntered(true);
      if (!phoneRef.current) activateTab("room");
      log(net.mode === "relais"
        ? (standalone && !relayUrl.trim()
          ? "Signalisation : relais WebSocket du serveur auto-hébergé (/relay, même port que le front et le back)."
          : "Signalisation : relais WebSocket public configuré.")
        : "Signalisation : intégrée via le serveur de l'espace (le relais local de Muse n'est pas joignable publiquement).");
      return {
        ok: true, code: roomCodeResult, mode: net.mode, error: null,
        projectName: roomProject.scene.name, soloProjectName: solo.scene.name,
      };
    } catch (err) {
      // Échec : on reste en solo, projet solo intact (jamais remplacé).
      if (networkRef.current && !roomCodeRef.current) networkRef.current = null;
      soloProjectRef.current = null;
      const msg = err instanceof Error ? err.message : String(err);
      setNotice(msg);
      log(`Connexion room refusée : ${msg} Tu restes sur ton projet solo, intact.`, "error");
      return fail(msg);
    } finally {
      endMapLoad(token);
      setJoining(false);
    }
  }, [pseudo, playerColor, joinCode, createRoomSource, createRoomProjectName, makeNetwork, log, standalone, relayUrl, leaveRoom, currentProject, switchProject, stopPlayIfNeeded, syncRoomUrl, beginMapLoad, updateMapLoad, endMapLoad, yieldForLoader, persistSoloProject, noteSaveFailure]);

  // ---- Help > Documentation ----
  // La documentation utilisateur vit sur /docs du serveur auto-hébergé
  // (production : https://unity-multi-vrc.nicovers06.fr/docs). En mode
  // standalone on ouvre le /docs de la même origine ; dans l'espace Muse
  // hébergé (fenêtre intégrée, pas de route /docs), on ouvre la même
  // documentation publique de production, dans un nouvel onglet dans les
  // deux cas. Aucun lien vers les documents internes du repo (specs/ADR),
  // qui ne sont pas servis sur le web.
  const openDocumentation = useCallback((slug?: string) => {
    const base = standalone ? "/docs" : "https://unity-multi-vrc.nicovers06.fr/docs";
    const url = slug ? `${base}/${slug}` : base;
    const win = window.open(url, "_blank", "noopener");
    if (!win) {
      setNotice(`Documentation : ${url} — si l'onglet a été bloqué par le navigateur, ouvre ce lien manuellement.`);
    }
    log(`Documentation utilisateur ouverte : ${url}`);
    return url;
  }, [standalone, log]);

  // ---- File > New Project… ----
  const openNewProject = useCallback(() => {
    setNewProjectName("Nouvelle map VRChat");
    setNewProjectTemplate("vrchat");
    setNewProjectStep("form");
    setNewProjectError("");
    setNewProjectOpen(true);
  }, []);

  // Remplace le projet du CONTEXTE COURANT (solo ou room, jamais les
  // deux) et le persiste/diffuse dans ce seul contexte : en room, projet
  // de la room diffusé aux autres créateurs + sauvegardé dans sa ligne
  // serveur (enregistrement solo local mis de côté intact) ; en solo,
  // enregistrement IndexedDB de ce navigateur, aucun envoi serveur.
  // Loader overlay : construction de la scène puis sauvegarde locale /
  // envoi room, dès que ça dépasse le court seuil. Partagé par File >
  // New Project… et File > Open Project… (zip).
  const replaceProjectInContext = useCallback(async (
    project: ProjectSnapshot,
    messages: {
      noticeRoom: string; logRoom: string;
      noticeSolo: string; logSolo: string;
    },
  ) => {
    if (phoneRef.current) throw new Error(PHONE_SPECTATOR_MESSAGE);
    stopPlayIfNeeded();
    const code = roomCodeRef.current;
    const net = networkRef.current;
    const token = beginMapLoad(`Chargement de « ${project.scene.name} »`, {
      phase: "construction",
      message: `Construction de la scène « ${project.scene.name} » (${project.scene.objects.length} GameObjects)…`,
      note: code
        ? "Le projet de la room sera envoyé au serveur ; ton enregistrement solo local reste intact."
        : "Sauvegarde uniquement dans ce navigateur : aucun envoi au serveur en solo.",
    });
    try {
      await yieldForLoader();
      switchProject(project);
      setOpenMenu(null);
      setProjectFolder("Assets");
      await yieldForLoader();
      if (code && net) {
        updateMapLoad(token, {
          phase: "envoi-room",
          message: `Envoi du projet « ${project.scene.name} » à la room ${code}…`,
        });
        const payload = {
          sceneJson: JSON.stringify(project.scene),
          blueprintId: project.blueprintId,
          prefabsJson: JSON.stringify(project.prefabs),
        };
        net.broadcast({ t: "project", ...payload });
        const version = await net.saveRoomProject(payload);
        if (version) {
          knownSceneVersion.current = version;
          noteSaveSuccess("room", code, project.scene.name);
          setNotice(messages.noticeRoom);
          log(messages.logRoom);
        } else {
          // Projet ouvert et diffusé, sauvegarde room à réessayer : copie
          // locale + bandeau, l'ouverture n'est pas « refusée ».
          noteSaveFailure(project, "room", code, net.lastSaveError ?? "sauvegarde room non confirmée");
          log(messages.logRoom);
        }
      } else {
        updateMapLoad(token, {
          phase: "sauvegarde-locale",
          message: `Enregistrement local de « ${project.scene.name} » (${SOLO_LOCAL_STORAGE_LABEL})…`,
        });
        try {
          await persistSoloProject(project);
          setNotice(messages.noticeSolo);
          log(messages.logSolo);
        } catch (err) {
          noteSaveFailure(project, "solo", null, err instanceof Error ? err.message : String(err));
          log(messages.logSolo);
        }
      }
    } finally {
      endMapLoad(token);
    }
  }, [log, switchProject, stopPlayIfNeeded, noteSaveSuccess, noteSaveFailure, persistSoloProject, beginMapLoad, updateMapLoad, endMapLoad, yieldForLoader]);

  // Cœur de création de projet, partagé par le dialogue File > New
  // Project… (formulaire + confirmation) et l'outil WebMCP new_project
  // (annoté consequential : l'accord se joue côté agent appelant).
  const createNewProject = useCallback(async (rawName: string, template: "vrchat" | "empty") => {
    const name = cleanProjectName(rawName);
    if (!name) {
      throw new Error("Donne un nom au projet (lettres, chiffres et espaces ; les caractères interdits dans un nom de fichier sont retirés).");
    }
    const code = roomCodeRef.current;
    const next = template === "vrchat" ? defaultScene(name) : emptyScene(name);
    // Prefabs du contexte courant conservés (assets réutilisables du
    // projet) ; Blueprint ID réinitialisé (nouveau monde VRChat).
    const project: ProjectSnapshot = {
      scene: next, blueprintId: "", prefabs: structuredClone(prefabsRef.current),
    };
    const templateLabel = template === "vrchat" ? "Map VRChat" : "Vide";
    await replaceProjectInContext(project, {
      noticeRoom: `Nouveau projet de la room ${code} créé : ${name}`,
      logRoom:
        `Nouveau projet « ${name} » créé dans la room ${code} (modèle ${templateLabel}, ${next.objects.length} GameObjects) : `
        + `seul le projet de cette room est remplacé, diffusé aux autres joueurs et sauvegardé côté serveur. `
        + `Ton enregistrement solo local${soloProjectRef.current ? ` « ${soloProjectRef.current.scene.name} »` : ""} n'a pas été touché et sera restauré à la sortie. `
        + `Sélection, historique undo/redo et Blueprint ID réinitialisés ; ${project.prefabs.length} prefab(s) du projet conservé(s).`,
      noticeSolo: `Nouveau projet solo local créé : ${name}`,
      logSolo:
        `Nouveau projet solo « ${name} » créé (modèle ${templateLabel}, ${next.objects.length} GameObjects) et enregistré localement dans ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}). `
        + `Aucun envoi au serveur, aucune room touchée. Sélection, historique undo/redo et Blueprint ID réinitialisés ; ${project.prefabs.length} prefab(s) du projet conservé(s).`,
    });
    return next;
  }, [replaceProjectInContext]);

  // ---- File > Open Project… (.zip VRChat/Unity) ----
  // Décompression + import côté client (projectZip.ts) : rien ne change
  // tant que l'utilisateur n'a pas confirmé dans le dialogue (résumé,
  // choix de scène si plusieurs, avertissements). Un zip invalide laisse
  // le projet courant intact, erreur française + détail brut en Console.
  const openProjectZipSource = useCallback(async (
    source: Blob,
    fileName: string,
    scenePath?: string,
  ): Promise<ImportedProject> => {
    const token = beginMapLoad(`Ouverture de « ${fileName} »`, {
      fileSize: source.size,
      phase: "lecture",
      message: "Lecture du répertoire du zip…",
      note: "Seuls les fichiers reconnus du projet sont extraits ; ton projet courant ne changera qu'après confirmation.",
    });
    try {
      const result = await importProjectZip(source, {
        fileName,
        scenePath,
        onProgress: (progress) => updateMapLoad(token, {
          phase: progress.phase === "repertoire" ? "lecture" : progress.phase,
          message: progress.message,
          file: progress.file,
          doneBytes: progress.doneBytes,
          totalBytes: progress.totalBytes,
          doneFiles: progress.doneFiles,
          totalFiles: progress.totalFiles,
        }),
      });
      setImportProjectError("");
      setPendingImport({ fileName, source, result });
      return result;
    } finally {
      endMapLoad(token);
    }
  }, [beginMapLoad, updateMapLoad, endMapLoad]);

  const openProjectZipFile = useCallback(async (file: File) => {
    try {
      // Le File est lu par tranches (projectZip.ts) : aucune limite de
      // poids, les assets binaires du zip ne sont jamais chargés.
      const result = await openProjectZipSource(file, file.name);
      log(`Zip lu : ${file.name} (${formatBytes(file.size)}) — ${result.summary} Confirmation demandée avant de remplacer le projet courant.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const detail = err instanceof ProjectZipError && err.detail ? ` Détail brut : ${err.detail}` : "";
      log(`Ouverture de projet refusée (${file.name}) : ${msg}${detail} Projet courant intact.`, "error");
      setNotice(msg);
      activateTab("console");
    }
  }, [openProjectZipSource, log, activateTab]);

  // Applique un projet importé comme projet courant (confirmation UI ou
  // outil WebMCP consequential) : contexte solo ou room respecté, en room
  // diffusé aux autres créateurs et sauvegardé dans la ligne de la room.
  const applyImportedProject = useCallback(async (
    result: ImportedProject,
    fileName: string,
    source?: Blob,
  ): Promise<ImportedProject> => {
    const code = roomCodeRef.current;
    // Zip source conservé localement (ADR-0045) : réimport en un clic
    // quand l'importeur avancera. Échec (quota…) non bloquant, dit en
    // Console avec le détail brut ; le bandeau demandera alors le
    // fichier à la main.
    let sourceZipNote = "";
    if (source) {
      try {
        const meta = await saveStoredSourceZip(source, {
          fileName, scenePath: result.scenePath,
          projectName: result.projectName, importerVersion: IMPORTER_VERSION,
        });
        setStoredSourceZip(meta);
        sourceZipNote = ` Zip source « ${fileName} » (${formatBytes(source.size)}) conservé dans ce navigateur : si l'importeur s'améliore, le bandeau proposera le réimport en un clic.`;
      } catch (err) {
        sourceZipNote = ` Zip source non conservé dans ce navigateur (${err instanceof Error ? err.message : String(err)}) : pour profiter d'un futur importeur amélioré, il faudra redéposer le zip à la main.`;
        log(sourceZipNote.trim(), "warning");
      }
    }
    // Géométries/textures/sources importées -> IndexedDB de ce navigateur
    // (ADR-0038) : rouvrir sans le zip, réexport fidèle. Un échec de
    // stockage ne bloque pas l'ouverture (placeholders bounds affichés).
    if (result.assets.length) {
      try {
        await saveImportedAssets(result.assets);
      } catch (err) {
        log(
          `Assets importés non conservés localement (${result.assets.length}) : ${err instanceof Error ? err.message : String(err)} Les modèles restent affichés pour cette session ; réimporte le zip pour les retrouver après rechargement.`,
          "warning",
        );
      }
    }
    const project: ProjectSnapshot = {
      scene: structuredClone(result.scene),
      blueprintId: result.blueprintId,
      prefabs: structuredClone(result.prefabs),
    };
    const warningsText = result.warnings.length
      ? ` Avertissements : ${result.warnings.join(" ")}`
      : "";
    await replaceProjectInContext(project, {
      noticeRoom: `Projet ouvert dans la room ${code} : ${result.projectName}`,
      logRoom:
        `Projet « ${result.projectName} » ouvert depuis ${fileName} dans la room ${code} : ${result.summary} `
        + `Seul le projet de cette room est remplacé, diffusé aux autres créateurs et sauvegardé côté serveur. `
        + `Ton enregistrement solo local${soloProjectRef.current ? ` « ${soloProjectRef.current.scene.name} »` : ""} n'a pas été touché et sera restauré à la sortie.${sourceZipNote}${warningsText}`,
      noticeSolo: `Projet ouvert et enregistré localement : ${result.projectName}`,
      logSolo:
        `Projet « ${result.projectName} » ouvert depuis ${fileName} et enregistré comme projet solo local dans ce navigateur (${SOLO_LOCAL_STORAGE_LABEL}) : ${result.summary} `
        + `Aucun envoi au serveur, aucune room touchée.${sourceZipNote}${warningsText}`,
    });
    return result;
  }, [replaceProjectInContext]);

  // Même ouverture depuis un zip en base64 (outil WebMCP
  // import_project_zip, consequential : la confirmation se joue côté
  // agent appelant / dialogue IA, pas de dialogue ici).
  const importProjectZipBase64 = useCallback(async (
    base64: string,
    fileName: string,
    scenePath?: string,
  ): Promise<ImportedProject> => {
    // Décodage par morceaux vers un Blob, sans limite de poids imposée :
    // jamais la chaîne binaire entière ni un second tableau complet.
    const clean = base64.replace(/\s/g, "");
    const token = beginMapLoad(`Ouverture de « ${fileName} »`, {
      fileSize: Math.floor(clean.length * 3 / 4),
      phase: "lecture",
      message: "Décodage du zip reçu en base64…",
    });
    try {
      const parts: Uint8Array[] = [];
      const CHUNK = 1024 * 1024; // multiple de 4 : tranches base64 alignées
      for (let at = 0; at < clean.length; at += CHUNK) {
        let binary: string;
        try {
          binary = atob(clean.slice(at, at + CHUNK));
        } catch (err) {
          const raw = err instanceof Error ? `${err.name} : ${err.message}` : String(err);
          if (err instanceof RangeError || /out of memory|allocation/i.test(raw)) {
            throw new Error(`Le navigateur a saturé en mémoire pendant le décodage du zip en base64 « ${fileName} » : l'éditeur n'impose aucune limite de poids, mais ce zip dépasse la mémoire disponible dans cet onglet. Ouvre-le plutôt par File > Open Project… (lecture par tranches). Détail brut : ${raw}`);
          }
          throw new Error("zipBase64 illisible : ce n'est pas du base64 valide.");
        }
        parts.push(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
        updateMapLoad(token, {
          message: "Décodage du zip reçu en base64…",
          doneBytes: Math.min(clean.length, at + CHUNK),
          totalBytes: clean.length,
          doneFiles: 0, totalFiles: 0,
        });
        if (at + CHUNK < clean.length) {
          await new Promise((resolve) => { setTimeout(resolve, 0); });
        }
      }
      const source = new Blob(parts as BlobPart[]);
      const result = await importProjectZip(source, {
        fileName,
        scenePath,
        onProgress: (progress) => updateMapLoad(token, {
          phase: progress.phase === "repertoire" ? "lecture" : progress.phase,
          message: progress.message,
          file: progress.file,
          doneBytes: progress.doneBytes,
          totalBytes: progress.totalBytes,
          doneFiles: progress.doneFiles,
          totalFiles: progress.totalFiles,
        }),
      });
      return await applyImportedProject(result, fileName, source);
    } finally {
      endMapLoad(token);
    }
  }, [applyImportedProject, beginMapLoad, updateMapLoad, endMapLoad]);

  const confirmPendingImport = useCallback(async () => {
    if (!pendingImport || importingProject) return;
    setImportingProject(true);
    setImportProjectError("");
    try {
      await applyImportedProject(pendingImport.result, pendingImport.fileName, pendingImport.source);
      setPendingImport(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportProjectError(`Ouverture impossible : ${msg}`);
      log(`Ouverture de projet refusée : ${msg}`, "error");
    } finally {
      setImportingProject(false);
    }
  }, [pendingImport, importingProject, applyImportedProject, log]);

  // Réimport en un clic depuis le zip source conservé (ADR-0045,
  // bandeau « l'import a été amélioré » + outil WebMCP
  // import_project_zip reimportStored) : même importeur courant, même
  // scène choisie à l'origine, remplace le projet du contexte courant
  // (solo local ou room) comme une confirmation d'import. Téléphone
  // spectateur : refusé comme toute édition.
  const reimportStoredZip = useCallback(async (): Promise<ImportedProject> => {
    if (phoneRef.current) throw new Error(PHONE_SPECTATOR_MESSAGE);
    const stored = await loadStoredSourceZip();
    if (!stored) {
      throw new Error("Aucun zip source conservé dans ce navigateur : réimporte ton zip à la main (File > Open Project…, Ctrl+O, ou glisser-déposer sur la vue Scene).");
    }
    setReimportingStoredZip(true);
    const token = beginMapLoad(`Réimport de « ${stored.meta.fileName} »`, {
      fileSize: stored.blob.size,
      phase: "lecture",
      message: `Réimport avec l'importeur v${IMPORTER_VERSION}…`,
      note: "Le projet courant sera remplacé par le résultat du nouvel importeur.",
    });
    try {
      const result = await importProjectZip(stored.blob, {
        fileName: stored.meta.fileName,
        scenePath: stored.meta.scenePath || undefined,
        onProgress: (progress) => updateMapLoad(token, {
          phase: progress.phase === "repertoire" ? "lecture" : progress.phase,
          message: progress.message,
          file: progress.file,
          doneBytes: progress.doneBytes,
          totalBytes: progress.totalBytes,
          doneFiles: progress.doneFiles,
          totalFiles: progress.totalFiles,
        }),
      });
      const applied = await applyImportedProject(result, stored.meta.fileName, stored.blob);
      log(`Réimport terminé avec l'importeur v${IMPORTER_VERSION} : ${result.summary}`);
      return applied;
    } finally {
      endMapLoad(token);
      setReimportingStoredZip(false);
    }
  }, [applyImportedProject, beginMapLoad, updateMapLoad, endMapLoad, log]);

  // Choix d'une autre scène du même zip : réimport depuis le même
  // File/Blob, relu par tranches, toujours sans toucher au projet courant.
  const choosePendingImportScene = useCallback(async (scenePath: string) => {
    if (!pendingImport || importingProject) return;
    setImportingProject(true);
    setImportProjectError("");
    const token = beginMapLoad(`Ouverture de « ${pendingImport.fileName} »`, {
      fileSize: pendingImport.source.size,
      phase: "lecture",
      message: "Lecture du répertoire du zip…",
      note: "Seuls les fichiers reconnus du projet sont extraits ; ton projet courant ne changera qu'après confirmation.",
    });
    try {
      const result = await importProjectZip(pendingImport.source, {
        fileName: pendingImport.fileName,
        scenePath,
        onProgress: (progress) => updateMapLoad(token, {
          phase: progress.phase === "repertoire" ? "lecture" : progress.phase,
          message: progress.message,
          file: progress.file,
          doneBytes: progress.doneBytes,
          totalBytes: progress.totalBytes,
          doneFiles: progress.doneFiles,
          totalFiles: progress.totalFiles,
        }),
      });
      setPendingImport({ ...pendingImport, result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const detail = err instanceof ProjectZipError && err.detail ? ` Détail brut : ${err.detail}` : "";
      setImportProjectError(`${msg}${detail}`);
      log(`Changement de scène du zip refusé : ${msg}${detail}`, "error");
    } finally {
      endMapLoad(token);
      setImportingProject(false);
    }
  }, [pendingImport, importingProject, log, beginMapLoad, updateMapLoad, endMapLoad]);

  const submitNewProject = useCallback(async () => {
    const name = cleanProjectName(newProjectName);
    if (!name) {
      setNewProjectError("Donne un nom au projet (lettres, chiffres et espaces ; les caractères interdits dans un nom de fichier sont retirés).");
      setNewProjectStep("form");
      return;
    }
    if (newProjectStep === "form") {
      setNewProjectName(name);
      setNewProjectError("");
      setNewProjectStep("confirm");
      return;
    }
    setCreatingProject(true);
    setNewProjectError("");
    try {
      await createNewProject(name, newProjectTemplate);
      setNewProjectOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setNewProjectError(`Création impossible : ${msg}`);
      log(`Nouveau projet refusé : ${msg}`, "error");
    } finally {
      setCreatingProject(false);
    }
  }, [newProjectName, newProjectStep, newProjectTemplate, createNewProject, log]);

  const setMicEnabled = useCallback(async (enabled: boolean) => {
    const net = networkRef.current;
    if (!net) {
      setNotice("Rejoins une room pour activer le vocal.");
      return { ok: false, error: "Rejoins une room pour activer le vocal (create_room ou join_room)." };
    }
    const ok = await net.setMic(enabled);
    if (ok) {
      setMicOn(enabled);
      log(enabled ? "Micro activé : vocal P2P client-à-client." : "Micro coupé.");
      return { ok: true, error: null };
    }
    return { ok: false, error: enabled ? "Micro refusé par le navigateur (permission ou aucun périphérique)." : "Impossible de couper le micro." };
  }, [log]);

  const toggleMic = useCallback(async () => { await setMicEnabled(!micOn); }, [micOn, setMicEnabled]);

  // ---- Prefabs (mêmes fonctions pour le menu Assets, le panneau Project
  // et les outils WebMCP) ----
  // Prefabs du projet courant : en solo, persistés tout de suite dans
  // l'enregistrement local IndexedDB (aucun envoi serveur) ; en room,
  // l'autosave contextuelle les écrit dans la ligne de la room (et le
  // flush de sortie les confirme) — jamais dans l'enregistrement solo.
  const persistPrefabs = useCallback((next: Prefab[]) => {
    if (phoneRef.current) return; // spectateur téléphone
    setPrefabs(next);
    prefabsRef.current = next;
    if (!roomCodeRef.current && hydratedRef.current) {
      const project: ProjectSnapshot = {
        scene: sceneRef.current, blueprintId: blueprintRef.current, prefabs: next,
      };
      void persistSoloProject(project).catch((err) => {
        noteSaveFailure(project, "solo", null, err instanceof Error ? err.message : String(err));
      });
    }
  }, [persistSoloProject, noteSaveFailure]);

  const createPrefabFromObject = useCallback((obj: GameObjectData) => {
    if (phoneRef.current) return obj.name; // spectateur téléphone
    const next = [...prefabsRef.current.filter((p) => p.name !== obj.name), { name: obj.name, data: structuredClone(obj) }];
    persistPrefabs(next);
    log(`Prefab créé : Assets/Prefabs/${obj.name}.prefab${roomCodeRef.current
      ? ` (prefab du projet de la room ${roomCodeRef.current}, sauvegardé avec lui)`
      : " (prefab du projet solo, enregistré localement dans ce navigateur)"}`);
    activateTab("project"); setProjectFolder("Prefabs");
    return obj.name;
  }, [persistPrefabs, log]);

  const instantiatePrefab = useCallback((name: string, parentId: string | null = null, pos?: Vec3) => {
    if (phoneRef.current) return null; // spectateur téléphone
    const prefab = prefabsRef.current.find((p) => p.name === name);
    if (!prefab) return null;
    const inst = { ...structuredClone(prefab.data), id: newId(), parentId };
    if (pos) inst.pos = pos;
    mutate((s) => ({ ...s, objects: [...s.objects, inst] }));
    setSelectedId(inst.id);
    log(`Prefab instancié : ${inst.name}.`);
    return inst;
  }, [mutate, log]);

  const deletePrefab = useCallback((name: string) => {
    if (phoneRef.current) return false; // spectateur téléphone
    if (!prefabsRef.current.some((p) => p.name === name)) return false;
    persistPrefabs(prefabsRef.current.filter((p) => p.name !== name));
    log(`Prefab supprimé : Assets/Prefabs/${name}.prefab.`);
    return true;
  }, [persistPrefabs, log]);

  // Prefabs officiels du SDK VRChat Worlds (Packages > VRChat SDK -
  // Worlds > Prefabs) : distincts des prefabs du projet, ils ne sont ni
  // persistés ni supprimables — l'instance créée porte sdkPrefabId et
  // l'export référence le prefab d'origine du package com.vrchat.worlds.
  const instantiateSdkPrefab = useCallback((id: SdkPrefabId, parentId: string | null = null, pos?: Vec3) => {
    if (phoneRef.current) return null; // spectateur téléphone
    const spec = sdkPrefabById(id);
    if (!spec) return null;
    const created = makeSdkPrefabObjects(id, sceneRef.current, parentId);
    const root = created[0] as GameObjectData;
    if (pos) root.pos = pos;
    mutate((sc) => ({ ...sc, objects: [...sc.objects, ...created] }));
    setSelectedId(root.id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (root.parentId) next.add(root.parentId);
      next.add(root.id);
      return next;
    });
    log(`Prefab SDK instancié : ${root.name} (${spec.fileName} — ${spec.packagePath}).`
      + (spec.rootOnly && parentId ? " Placé à la racine de la hiérarchie, comme l'exige le SDK." : "")
      + ` Composants préconfigurés : ${spec.components.join(", ")}. À l'export, le README référencera le prefab d'origine à glisser dans Unity.`);
    return root;
  }, [mutate, log]);

  // ---- Scripts TypeScript -> Udon# / Udon# direct (onglet Scripts) ----
  // Les scripts vivent dans la scène : sauvegarde workspace, undo et
  // synchronisation room les transportent comme les objets.
  const createScript = useCallback((language: ScriptLanguage, rawName?: string, source?: string) => {
    if (phoneRef.current) return null as unknown as ScriptAsset; // spectateur téléphone
    const existing = sceneRef.current.scripts ?? [];
    let name = cleanScriptName(rawName ?? "") || (language === "typescript" ? "NouveauScript" : "NouveauScriptDirect");
    let n = 1;
    const base = name;
    while (existing.some((sc) => sc.name === name)) { n += 1; name = `${base}${n}`; }
    const template = language === "typescript" ? TS_TEMPLATE : CS_TEMPLATE;
    const finalSource = source ?? template
      .replace(/InteractExampleDirect/g, name)
      .replace(/InteractExample/g, name);
    const script: ScriptAsset = { id: newId(), name, language, source: finalSource };
    mutate((sc) => ({ ...sc, scripts: [...(sc.scripts ?? []), script] }));
    setSelectedScriptId(script.id);
    activateTab("scripts");
    log(`Script créé : Assets/Scripts/${name}.${language === "typescript" ? "ts (converti en Udon# à l'export)" : "cs (Udon# direct, exporté tel quel)"}.`);
    return script;
  }, [mutate, log]);

  const renameScript = useCallback((id: string, rawName: string) => {
    if (phoneRef.current) return null; // spectateur téléphone
    const script = (sceneRef.current.scripts ?? []).find((sc) => sc.id === id);
    if (!script) return null;
    const name = cleanScriptName(rawName);
    if (!name) return null;
    if ((sceneRef.current.scripts ?? []).some((sc) => sc.id !== id && sc.name === name)) return null;
    const source = script.source
      .replace(new RegExp(`(export\\s+class\\s+)${script.name}\\b`), `$1${name}`)
      .replace(new RegExp(`(class\\s+)${script.name}\\b`), `$1${name}`);
    mutate((sc) => ({
      ...sc,
      scripts: (sc.scripts ?? []).map((x) => (x.id === id ? { ...x, name, source } : x)),
    }));
    log(`Script renommé : ${script.name} -> ${name} (classe renommée dans la source).`);
    return name;
  }, [mutate, log]);

  const deleteScript = useCallback((id: string) => {
    if (phoneRef.current) return false; // spectateur téléphone
    const script = (sceneRef.current.scripts ?? []).find((sc) => sc.id === id);
    if (!script) return false;
    mutate((sc) => ({
      ...sc,
      scripts: (sc.scripts ?? []).filter((x) => x.id !== id),
      objects: sc.objects.map((o) => (o.scriptId === id ? { ...o, scriptId: null } : o)),
    }));
    if (selectedScriptId === id) setSelectedScriptId(null);
    log(`Script supprimé : ${script.name}.${script.language === "typescript" ? "ts" : "cs"} (détaché des objets qui l'utilisaient).`);
    return true;
  }, [mutate, log, selectedScriptId]);

  const updateScriptSource = useCallback((id: string, source: string, undo = false) => {
    mutate((sc) => ({
      ...sc,
      scripts: (sc.scripts ?? []).map((x) => (x.id === id ? { ...x, source } : x)),
    }), undo);
  }, [mutate]);

  const attachScript = useCallback((objectId: string, scriptId: string | null) => {
    if (phoneRef.current) return false; // spectateur téléphone
    const obj = sceneRef.current.objects.find((o) => o.id === objectId);
    if (!obj) return false;
    const script = scriptId ? (sceneRef.current.scripts ?? []).find((sc) => sc.id === scriptId) : null;
    if (scriptId && !script) return false;
    updateObject(objectId, {
      scriptId,
      vrc: { ...obj.vrc, udonBehaviour: scriptId ? true : obj.vrc.udonBehaviour },
    });
    log(script
      ? `Script ${script.name}.${script.language === "typescript" ? "ts" : "cs"} attaché à ${obj.name} (Udon Behaviour).`
      : `Script détaché de ${obj.name}.`);
    return true;
  }, [updateObject, log]);

  // ---- Clone VS Code (/vscode) : scripts du projet dans Monaco ----
  // Le clone exporté (vscode/index.html) est servi par le standalone sur
  // /vscode, même origine. « Ouvrir dans VSCode » y envoie tous les
  // scripts du projet courant (solo ou room) via une session
  // localStorage référencée par un id opaque dans l'URL (jamais les
  // scripts ni le code de room dans l'URL) ; le clone renvoie ses
  // modifications par la même session + BroadcastChannel, réconciliées
  // ici. Dans l'espace Muse hébergé, pas de /vscode même origine :
  // message clair, aucun lien mort. Protocole : client/src/vscodeSync.ts.
  const applyVsCodeSession = useCallback((session: VsCodeSession) => {
    if (phoneRef.current) return null; // spectateur : session laissée en attente
    const currentKey = vscodeContextKey(roomCodeRef.current, sceneRef.current.name);
    if (session.contextKey !== currentKey) return null;
    const current = sceneRef.current.scripts ?? [];
    const result = reconcileVsCodeScripts(current, session.scripts);
    const removedIds = new Set(
      current.filter((sc) => !result.scripts.some((next) => next.id === sc.id)).map((sc) => sc.id),
    );
    // Shaders custom du projet (Assets/Shaders/*.shader dans le clone) :
    // même réconciliation ; un renommage/une édition met à jour les
    // objets dont le matériau référence ce shader par nom, une
    // suppression laisse leurs copies embarquées intactes.
    const shaderResult = reconcileVsCodeShaders(
      normalizeCustomShaders(sceneRef.current.customShaders), session.shaders ?? [],
    );
    const shaderTouched = shaderResult.changed.length + shaderResult.added.length
      + shaderResult.removed.length;
    const touched = result.changed.length + result.added.length + result.removed.length
      + shaderTouched;
    if (touched > 0) {
      const now = Date.now();
      const structural = result.added.length > 0 || result.removed.length > 0
        || shaderResult.added.length > 0 || shaderResult.removed.length > 0
        || shaderResult.renamed.length > 0;
      // Une entrée undo par rafale de frappe dans le clone, pas par scan.
      const undo = structural || now - vscodeUndoAtRef.current > 15_000;
      if (undo) vscodeUndoAtRef.current = now;
      mutate((sc) => ({
        ...sc,
        scripts: result.scripts,
        customShaders: shaderResult.shaders,
        objects: sc.objects.map((o) => {
          let next = o.scriptId && removedIds.has(o.scriptId) ? { ...o, scriptId: null } : o;
          const m = normalizeMaterial(next.material, next.kind);
          if (m.shaderId === "custom") {
            const renamed = shaderResult.renamed.find((r) => r.from === m.customShaderName);
            const edited = shaderResult.shaders.find((a) => a.name === m.customShaderName);
            if (renamed) {
              next = { ...next, material: { ...m, customShaderName: renamed.to, customShaderCode: renamed.code } };
            } else if (edited && edited.code !== m.customShaderCode) {
              next = { ...next, material: { ...m, customShaderCode: edited.code } };
            }
          }
          return next;
        }),
      }), undo);
      if (structural || undo) {
        const parts = [
          result.changed.length ? `scripts modifié(s) : ${result.changed.join(", ")}` : "",
          result.added.length ? `scripts créé(s) : ${result.added.join(", ")}` : "",
          result.removed.length ? `scripts supprimé(s) : ${result.removed.join(", ")}` : "",
          shaderResult.changed.length ? `shaders modifié(s) : ${shaderResult.changed.join(", ")}` : "",
          shaderResult.added.length ? `shaders créé(s) : ${shaderResult.added.join(", ")}` : "",
          shaderResult.removed.length ? `shaders supprimé(s) : ${shaderResult.removed.join(", ")} (les matériaux qui les utilisaient gardent leur copie)` : "",
        ].filter(Boolean).join(" · ");
        setNotice(`Projet synchronisé depuis VSCode — ${parts}.`);
        log(`Scripts et shaders synchronisés depuis le clone VS Code (${session.contextLabel}) — ${parts}.`);
      }
    }
    // Session marquée appliquée (scripts normalisés) : le clone ne la
    // renverra pas, et une réouverture ne la réappliquera pas.
    writeVsCodeSession({
      ...session,
      scripts: result.scripts.map(scriptToVsCodeFile),
      shaders: shaderResult.shaders.map(shaderToVsCodeFile),
      dirty: false,
      updatedAt: Date.now(),
    });
    return { ...result, shaders: shaderResult.shaders };
  }, [mutate, log]);

  const openVsCode = useCallback(() => {
    const code = roomCodeRef.current;
    const projectName = sceneRef.current.name;
    const contextKey = vscodeContextKey(code, projectName);
    const contextLabel = code ? `Room ${code}` : "Projet solo";
    const context = code ? "room" as const : "solo" as const;
    if (!standalone) {
      const message = "« Ouvrir dans VSCode » est disponible sur le serveur auto-hébergé (production unity-multi-vrc.nicovers06.fr ou ton instance), où le clone Monaco est servi sur /vscode, même origine que l'éditeur. Ici, dans l'espace Muse hébergé, cette route n'existe pas : tes scripts restent éditables dans l'onglet Scripts, avec coloration syntaxique TypeScript / Udon#.";
      setNotice(message);
      log(message, "warning");
      activateTab("scripts");
      return { ok: false, url: null as string | null, context, roomCode: code, projectName, scripts: [] as string[], shaders: [] as string[], error: message as string | null };
    }
    // Modifications du clone en attente pour ce contexte : appliquées
    // d'abord, pour ouvrir le clone sur l'état le plus récent.
    let scripts = sceneRef.current.scripts ?? [];
    let shaders = normalizeCustomShaders(sceneRef.current.customShaders);
    for (const pending of readVsCodeSessions()) {
      if (pending.dirty && pending.contextKey === contextKey) {
        const applied = applyVsCodeSession(pending);
        if (applied) { scripts = applied.scripts; shaders = applied.shaders; }
      }
    }
    const sessionId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `vs-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    const session: VsCodeSession = {
      version: 1,
      sessionId,
      contextKey,
      contextLabel,
      projectName,
      scripts: scripts.map(scriptToVsCodeFile),
      shaders: shaders.map(shaderToVsCodeFile),
      updatedBy: "editor",
      dirty: false,
      updatedAt: Date.now(),
    };
    if (!writeVsCodeSession(session)) {
      const message = "Impossible de préparer la session VSCode : le stockage local du navigateur (localStorage) est bloqué ou plein. Autorise-le pour ce site puis réessaie ; tes scripts restent éditables dans l'onglet Scripts.";
      setNotice(message);
      log(message, "error");
      return { ok: false, url: null as string | null, context, roomCode: code, projectName, scripts: [] as string[], shaders: [] as string[], error: message as string | null };
    }
    lastVsCodeSessionRef.current = sessionId;
    const url = new URL(`vscode/?session=${encodeURIComponent(sessionId)}`, window.location.href).toString();
    const win = window.open(url, "_blank", "noopener");
    activateTab("scripts");
    if (!win) {
      setNotice(`Clone VS Code prêt avec les ${scripts.length} script(s) et ${shaders.length} shader(s) custom du projet « ${projectName} », mais l'onglet a été bloqué par le navigateur : ouvre ${url} manuellement.`);
    } else {
      setNotice(`Clone VS Code ouvert : ${scripts.length} script(s) dans Assets/Scripts et ${shaders.length} shader(s) custom dans Assets/Shaders (projet « ${projectName} », ${contextLabel}). Tes modifications dans le clone — y compris les nouveaux .shader — reviennent automatiquement ici.`);
    }
    log(`Clone VS Code ouvert (${contextLabel}, projet « ${projectName} ») : ${scripts.length} script(s) dans Assets/Scripts, ${shaders.length} shader(s) custom dans Assets/Shaders, synchronisation aller-retour active.`);
    return {
      ok: true, url: url as string | null, context, roomCode: code, projectName,
      scripts: session.scripts.map((s) => s.path),
      shaders: (session.shaders ?? []).map((s) => s.path),
      error: null as string | null,
    };
  }, [standalone, applyVsCodeSession, log]);

  // Retour du clone : BroadcastChannel (immédiat) + événement storage
  // (filet de sécurité). Une session dirty d'un autre contexte n'est
  // jamais appliquée au mauvais projet : elle attend le retour dans son
  // contexte, avec un avertissement unique si c'est notre session.
  useEffect(() => {
    if (!standalone) return;
    const handle = (sessionId: string | null) => {
      for (const session of readVsCodeSessions()) {
        if (!session.dirty) continue;
        if (sessionId && session.sessionId !== sessionId) continue;
        const applied = applyVsCodeSession(session);
        if (!applied && session.sessionId === lastVsCodeSessionRef.current
          && !vscodeMismatchNoticeRef.current.has(session.sessionId)) {
          vscodeMismatchNoticeRef.current.add(session.sessionId);
          const message = `Modifications VSCode en attente pour « ${session.projectName} » (${session.contextLabel}) : elles ne sont pas appliquées au projet courant, pour ne pas mélanger les projets. Reviens dans ce contexte puis rouvre VSCode pour les récupérer — rien n'est perdu.`;
          setNotice(message);
          log(message, "warning");
        }
      }
    };
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(VSCODE_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as { type?: string; sessionId?: string } | null;
        if (data?.type === "vscode-scripts-updated") handle(data.sessionId ?? null);
      };
    } catch { /* BroadcastChannel indisponible : storage suffit */ }
    const onStorage = () => handle(null);
    window.addEventListener("storage", onStorage);
    return () => {
      channel?.close();
      window.removeEventListener("storage", onStorage);
    };
  }, [standalone, applyVsCodeSession, log]);

  // Récupération : session dirty du contexte courant (éditeur fermé ou
  // autre contexte pendant l'édition dans le clone) appliquée dès que
  // le projet est chargé / le contexte rejoint. Jamais avant
  // l'hydratation : la scène par défaut ne doit pas absorber les
  // modifications avant le chargement du projet solo sauvegardé.
  useEffect(() => {
    if (!standalone || !hydratedRef.current) return;
    const currentKey = vscodeContextKey(roomCode, scene.name);
    for (const session of readVsCodeSessions()) {
      if (session.dirty && session.contextKey === currentKey) applyVsCodeSession(session);
    }
  }, [standalone, roomCode, scene.name, isOwner, applyVsCodeSession]);

  // Projet importé par un importeur plus ancien (ADR-0045) : log
  // Console une fois par projet/version, en plus du bandeau — rouvrir
  // le projet ne réapplique pas les correctifs d'import, seul le
  // réimport du zip le fait.
  const outdatedImportLogRef = useRef("");
  useEffect(() => {
    const status = sceneImportStatus(scene);
    if (status.kind !== "outdated") return;
    const key = `${scene.name}:${status.importerVersion}:${IMPORTER_VERSION}`;
    if (outdatedImportLogRef.current === key) return;
    outdatedImportLogRef.current = key;
    const hasStored = storedZipMatchesProject(storedSourceZip, {
      name: scene.name, importFileName: scene.importMeta?.fileName,
    });
    log(outdatedImportMessage(scene.name, status, hasStored), "warning");
  }, [scene, storedSourceZip, log]);

  // ---- PWA installable + frame custom (pwa.ts, ADR-0026) ----
  // Installation et service worker : production auto-hébergée
  // (standalone) uniquement. Dans l'espace Muse hébergé, le menu Help
  // explique d'installer depuis la production (message clair, lien
  // vivant) au lieu d'une invite qui ne viendrait jamais. Frame custom
  // barre de titre maison séparée au-dessus des menus, affichée
  // uniquement quand la frame système est cachée (overlay visible) :
  // « Tant qu'on ne cache pas la frame, n'affiche pas la custom
  // topbar » (Nicolas). Installée sans overlay : pas de topbar,
  // bandeau chevron pour guider l'activation.
  const [pwaUpdateDismissed, setPwaUpdateDismissed] = useState(false);
  // Bandeau « frame custom disponible » (app installée, overlay pas
  // encore activé via le chevron ▾) : fermeture mémorisée en
  // localStorage, réaffichable via Help > Frame custom… / WebMCP.
  const [frameHintDismissed, setFrameHintDismissed] = useState(() =>
    readFrameCustomHintDismissed(window.localStorage));
  // Aperçu de la frame custom (Help / bandeau / WebMCP) : rend la vraie
  // barre de titre maison en haut de la fenêtre, avec une zone boutons
  // système simulée réservée à droite, pour voir le résultat avant
  // d'activer l'overlay — et vérifier qu'elle occupe bien la zone de
  // titre. Session uniquement, jamais persisté, étiqueté « Aperçu ».
  const [framePreview, setFramePreview] = useState(false);
  const onPwaLaunchFiles = useCallback((files: File[]) => {
    for (const file of files) {
      const kind = launchFileKind(file.name);
      if (phoneRef.current) {
        setNotice(`Fichier « ${file.name} » reçu par l'application installée, mais le téléphone est spectateur : ouvre-le sur tablette ou PC pour éditer.`);
        log(`Ouverture OS refusée en mode téléphone spectateur : ${file.name}`, "warning");
      } else if (kind === "zip") {
        void openProjectZipFile(file);
      } else if (kind === "scene") {
        void importFile(file);
      } else {
        setNotice(`Fichier « ${file.name} » non pris en charge : l'application ouvre les projets .zip et les scènes .unity / .json.`);
      }
    }
  }, [importFile, log, openProjectZipFile]);
  const pwa = usePwa({ standalone, onLaunchFiles: onPwaLaunchFiles, log });
  const pwaRef = useRef(pwa);
  pwaRef.current = pwa;
  const dismissFrameHint = useCallback(() => {
    writeFrameCustomHintDismissed(window.localStorage, true);
    setFrameHintDismissed(true);
  }, []);
  // Réaffiche l'aide d'activation de la frame custom (Help / WebMCP) :
  // efface la fermeture mémorisée ; si l'état ne s'y prête pas, message
  // clair selon l'état réel au lieu d'un bandeau impossible.
  const showFrameCustomHint = useCallback((): { frameCustom: string; message: string } => {
    const state = pwaRef.current.state;
    if (state.frameCustom === "available") {
      writeFrameCustomHintDismissed(window.localStorage, false);
      setFrameHintDismissed(false);
      setNotice(FRAME_CUSTOM_HINT_TEXT);
      return { frameCustom: state.frameCustom, message: FRAME_CUSTOM_HINT_TEXT };
    }
    const message = state.frameCustom === "active"
      ? "Frame custom déjà active : la barre de titre maison (logo, titre de l'app, projet/room) occupe le haut de la fenêtre, au-dessus des menus (glisse une zone vide pour déplacer la fenêtre, double-clic pour agrandir/restaurer ; boutons système dans le coin)."
      : state.frameCustom === "unsupported"
        ? "Application installée, mais ce navigateur ne supporte pas la frame custom (Window Controls Overlay : Chrome/Edge bureau uniquement) : la frame système ne peut pas être cachée, donc pas de custom topbar. Tout le reste fonctionne."
        : "Tu es dans un onglet navigateur : la frame custom n'existe que dans l'application installée (Chrome/Edge bureau). Installe-la via Help > Installer l'application…, puis, si la barre de titre normale reste affichée, clique le chevron ▾ en haut à droite de la fenêtre installée puis « Masquer la barre de titre ».";
    setNotice(message);
    return { frameCustom: state.frameCustom, message };
  }, []);
  const toggleFramePreview = useCallback((): { preview: boolean; message: string } => {
    if (pwaRef.current.state.installed) {
      const message = pwaRef.current.state.overlayVisible
        ? "Frame custom déjà active dans cette fenêtre : c'est la barre de titre maison en haut de l'écran, au-dessus des menus."
        : pwaRef.current.state.frameCustom === "available"
          ? `Pas d'aperçu dans l'application installée : tant que la frame système n'est pas cachée, la custom topbar reste masquée. Pour l'afficher : ${FRAME_CUSTOM_HINT_TEXT}`
          : "Pas d'aperçu dans l'application installée : ce navigateur ne peut pas cacher la frame système (Window Controls Overlay : Chrome/Edge bureau uniquement), donc pas de custom topbar.";
      setNotice(message);
      return { preview: false, message };
    }
    setFramePreview((prev) => !prev);
    const preview = !framePreview;
    const message = preview
      ? "Aperçu de la frame custom affiché en haut de la fenêtre : barre de titre maison au-dessus des menus, zone de droite réservée aux boutons système (simulée). Dans l'application installée, elle ne s'affiche que lorsque la frame système est cachée (chevron ▾ > « Masquer la barre de titre ») ; tant qu'on ne cache pas la frame, pas de custom topbar. Quitte l'aperçu via Help ou le bouton dans la barre."
      : "Aperçu de la frame custom fermé.";
    setNotice(message);
    return { preview, message };
  }, [framePreview]);
  // Titre de fenêtre : projet + room, visible dans la frame custom comme
  // dans l'onglet du navigateur et la barre des tâches.
  useEffect(() => {
    document.title = `${scene.name}${roomCode ? ` · Room ${roomCode}` : ""} — Éditeur de map Unity WebXR VRChat`;
  }, [scene.name, roomCode]);
  const installApp = useCallback(async (): Promise<{
    outcome: "accepted" | "dismissed" | "unavailable" | "already-installed" | "production";
    message: string;
  }> => {
    const state = pwaRef.current.state;
    if (state.installed) {
      const message = state.frameCustom === "available"
        ? `Application déjà installée : la frame système est encore affichée, donc pas de custom topbar pour l'instant. ${FRAME_CUSTOM_HINT_TEXT}`
        : state.frameCustom === "active"
          ? "Application déjà installée, frame custom active : la frame système est cachée et la barre de titre maison occupe le haut de la fenêtre, au-dessus des menus ; les boutons minimiser/agrandir/fermer restent ceux du système, dans le coin."
          : "Application déjà installée : tu es dans sa fenêtre. Ce navigateur ne peut pas cacher la frame système (Window Controls Overlay : Chrome/Edge bureau uniquement), donc pas de custom topbar.";
      setNotice(message);
      return { outcome: "already-installed", message };
    }
    if (!standaloneRef.current) {
      const url = "https://unity-multi-vrc.nicovers06.fr/";
      const win = window.open(url, "_blank", "noopener");
      const message = win
        ? `L'installation se fait depuis la production auto-hébergée (${url}), pas depuis l'espace Muse intégré : je viens de l'ouvrir dans un nouvel onglet, puis Help > Installer l'application là-bas (ou l'icône d'installation du navigateur).`
        : `L'installation se fait depuis la production auto-hébergée : ouvre ${url} puis Help > Installer l'application (l'onglet a été bloqué par le navigateur).`;
      setNotice(message);
      log(message);
      return { outcome: "production", message };
    }
    const outcome = await pwaRef.current.promptInstall();
    if (outcome === "unavailable") {
      const message = "Installation en un clic indisponible dans ce navigateur (Firefox/Safari, ou déjà proposée/refusée) : utilise le menu du navigateur (« Installer l'application » / « Ajouter à l'écran d'accueil »), ou suis le pas à pas Help > Documentation > Installer l'application (PWA). La fenêtre reste classique sans frame custom sur ces navigateurs.";
      setNotice(message);
      log(message, "warning");
      return { outcome, message };
    }
    const message = outcome === "accepted"
      ? "Installation acceptée : l'application s'ouvrira dans sa propre fenêtre. Sur Chrome/Edge bureau, si la barre de titre normale est encore là, active la frame custom via le chevron ▾ en haut à droite de la fenêtre puis « Masquer la barre de titre » (choix mémorisé par app)."
      : "Installation refusée pour l'instant : tu pourras réessayer depuis Help > Installer l'application.";
    setNotice(message);
    return { outcome, message };
  }, [log]);

  // ---- Outils WebMCP : tout ce qui se fait à la main, en outils structurés ----
  // Chaque outil appelle les mêmes fonctions que l'UI (menus, Hierarchy,
  // Inspector, Play, rooms, prefabs, export) : undo, diffusion multi,
  // sauvegarde et validations s'appliquent à l'identique. Sans l'API
  // WebMCP du navigateur, rien n'est enregistré et l'éditeur est inchangé
  // (un log Console discret l'indique, liste dans Help > Outils WebMCP).
  // Jamais exposés : identifiants/mot de passe TURN (ni lecture ni écriture).
  const wm = {
    scene, selectedId, tool, snapOn, snapInc, playState, centerTab, bottomTab, isPhone,
    showHierarchy, showInspector, showBottom, platform, blueprintId, prefabs,
    layout: effectiveLayout, setLayoutSizes, resetLayout,
    dock, activateTab, moveTab, aiEnabled, aiPanelOpen, aiForeground, setAiEnabledPersisted, openAiPanel, closeAiPanel,
    pseudo, playerColor, relayUrl, standalone, isOwner, roomCode, signalingMode,
    soloProjectName: soloProjectRef.current?.scene.name ?? null,
    players, micOn, voicePeers, logs, turnConfigured: Boolean(turnUrl.trim()),
    undoDepth: undoStack.current.length, redoDepth: redoStack.current.length,
    createObject, deleteObject, duplicateObject, updateObject, mutate, setScene,
    moveObjectInHierarchy, groupObjects,
    setSelectedId, undo, redo, saveLocal, buildVRChat, importSceneText, importProjectZipBase64,
    reimportStoredZip, storedSourceZip,
    togglePlay, togglePause, stepOnce, setTool, setSnapOn, setSnapInc,
    triggerInteract,
    playInteractables: () => [...(simRef.current?.interactables().values() ?? [])],
    playHover,
    enterRoom, leaveRoom, setMicEnabled, createNewProject,
    copyRoomLink, roomLink: () => currentRoomLink(),
    createPrefabFromObject, instantiatePrefab, deletePrefab, instantiateSdkPrefab, enterVR,
    createScript, renameScript, deleteScript, updateScriptSource, attachScript,
    setSelectedScriptId,
    setPseudo, setPlayerColor, setRelayUrl, setBlueprintId, setPlatform,
    setCenterTab, setBottomTab, setShowHierarchy, setShowInspector, setShowBottom,
    setProjectFolder, setHierSearch, setLogs, setHelpOpen, setSettingsOpen,
    setVrHelpOpen, openNewProject, openDocumentation, openVsCode, reopenWelcome, log,
    pwaState: pwa.state, installApp, showFrameCustomHint, toggleFramePreview,
    applyPwaUpdate: () => pwaRef.current.applyUpdate(),
    checkPwaUpdate: () => pwaRef.current.checkForUpdate(),
    editor: () => editorRef.current,
    selfPeerId: () => networkRef.current?.peerId ?? null,
  };
  const wmRef = useRef(wm);
  wmRef.current = wm;
  const webMcpRegisteredRef = useRef(false);

  const webMcpTools = useMemo<WebMcpTool[]>(() => {
    type Args = Record<string, unknown>;
    const A = () => wmRef.current;
    const KINDS: Kind[] = ALL_KINDS;
    const COMPONENT_KEYS = VRC_COMPONENT_CATALOG.map((c) => c.key);
    const objProp = {
      type: "string",
      description: "GameObject visé : son id (voir list_objects) ou son nom exact. Omis = objet sélectionné dans l'éditeur.",
    };
    const vec3Prop = (desc: string) => ({
      type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description: desc,
    });
    const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
      type: "object", properties, required, additionalProperties: false,
    });
    const fail = (msg: string): never => { throw new Error(msg); };
    const asString = (args: Args, key: string): string | undefined => {
      const v = args[key];
      if (v === undefined) return undefined;
      if (typeof v !== "string") fail(`Paramètre « ${key} » : une chaîne de caractères est attendue.`);
      return v as string;
    };
    const reqString = (args: Args, key: string): string => {
      const v = asString(args, key);
      if (v === undefined || !v.trim()) fail(`Paramètre « ${key} » manquant ou vide.`);
      return (v as string).trim();
    };
    const asBool = (args: Args, key: string): boolean | undefined => {
      const v = args[key];
      if (v === undefined) return undefined;
      if (typeof v !== "boolean") fail(`Paramètre « ${key} » : un booléen (true/false) est attendu.`);
      return v as boolean;
    };
    const reqBool = (args: Args, key: string): boolean => {
      const v = asBool(args, key);
      if (v === undefined) fail(`Paramètre « ${key} » manquant (true ou false).`);
      return v as boolean;
    };
    const asNum = (args: Args, key: string): number | undefined => {
      const v = args[key];
      if (v === undefined) return undefined;
      if (typeof v !== "number" || !Number.isFinite(v)) fail(`Paramètre « ${key} » : un nombre fini est attendu.`);
      return v as number;
    };
    const asVec3 = (args: Args, key: string): Vec3 | undefined => {
      const v = args[key];
      if (v === undefined) return undefined;
      if (!Array.isArray(v) || v.length !== 3 || v.some((n) => typeof n !== "number" || !Number.isFinite(n))) {
        fail(`Paramètre « ${key} » : un vecteur [x, y, z] de 3 nombres finis est attendu.`);
      }
      return v as Vec3;
    };
    const asEnum = <T extends string>(args: Args, key: string, values: readonly T[]): T | undefined => {
      const v = asString(args, key);
      if (v === undefined) return undefined;
      if (!values.includes(v as T)) fail(`Paramètre « ${key} » : valeur « ${v} » inconnue. Valeurs possibles : ${values.join(", ")}.`);
      return v as T;
    };
    const reqEnum = <T extends string>(args: Args, key: string, values: readonly T[]): T => {
      const v = asEnum(args, key, values);
      if (v === undefined) fail(`Paramètre « ${key} » manquant. Valeurs possibles : ${values.join(", ")}.`);
      return v as T;
    };
    const asColor = (args: Args, key: string): string | undefined => {
      const v = asString(args, key);
      if (v === undefined) return undefined;
      if (!/^#[0-9a-fA-F]{6}$/.test(v.trim())) fail(`Paramètre « ${key} » : une couleur hexadécimale #rrggbb est attendue (reçu « ${v} »).`);
      return v.trim().toLowerCase();
    };
    // Résout un GameObject par id ou nom exact ; sans référence, la sélection.
    const resolveObject = (args: Args, key = "object"): GameObjectData => {
      const ref = asString(args, key)?.trim();
      const objects = A().scene.objects;
      if (!ref) {
        const sel = objects.find((o) => o.id === A().selectedId);
        if (!sel) fail("Aucun objet visé : passe le paramètre « object » (id ou nom exact, voir list_objects) ou sélectionne d'abord un objet (select_object).");
        return sel as GameObjectData;
      }
      const byId = objects.find((o) => o.id === ref);
      if (byId) return byId;
      const byName = objects.filter((o) => o.name === ref);
      if (byName.length === 1) return byName[0] as GameObjectData;
      if (byName.length > 1) {
        fail(`Nom « ${ref} » ambigu : ${byName.length} objets le portent (${byName.map((o) => o.id).join(", ")}). Utilise l'id.`);
      }
      fail(`Objet introuvable : « ${ref} » (ni id ni nom exact dans la scène « ${A().scene.name} »). Voir list_objects.`);
      throw new Error("inatteignable");
    };
    const summary = (o: GameObjectData, sceneOverride?: SceneData) => ({
      id: o.id, name: o.name, kind: o.kind, kindLabel: kindLabel(o.kind),
      parentId: o.parentId, siblingIndex: siblingIndex(sceneOverride ?? A().scene, o.id),
      active: o.active, rendererEnabled: o.rendererEnabled !== false,
      lodLevel: o.lodLevel ?? null, lodPreviewHidden: o.lodPreviewHidden === true,
      // RectTransform / SpriteRenderer importés (ADR-0042) : pos est
      // la position du pivot recalculée façon Unity, rect porte
      // ancres/anchoredPosition/sizeDelta/pivot d'origine.
      rect: o.rect ?? null,
      spriteSize: o.spriteSize ?? null,
      scriptFields: o.scriptFields ?? {},
      pos: o.pos, rot: o.rot, scale: o.scale,
      shader: isMeshKind(o.kind) ? shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).name : null,
      childIds: (sceneOverride ?? A().scene).objects.filter((x) => x.parentId === o.id).map((x) => x.id),
      components: VRC_COMPONENT_CATALOG
        .filter((c) => isVrcComponentEnabled(o.vrc, c.key))
        .map((c) => c.key),
      scriptId: o.scriptId,
      script: o.scriptId
        ? (() => {
            const sc = (A().scene.scripts ?? []).find((x) => x.id === o.scriptId);
            return sc ? { name: sc.name, language: sc.language, methods: listScriptMethods(sc) } : null;
          })()
        : null,
      interaction: normalizeInteraction(o.interaction),
      sdkPrefab: sdkPrefabById(o.sdkPrefabId)
        ? { id: o.sdkPrefabId, label: sdkPrefabById(o.sdkPrefabId)?.label, fileName: sdkPrefabById(o.sdkPrefabId)?.fileName, packagePath: sdkPrefabById(o.sdkPrefabId)?.packagePath }
        : null,
      // Mesh importé d'un projet Unity (ADR-0038) : géométrie en
      // IndexedDB locale, placeholder bounds si unresolved.
      meshAsset: o.meshAsset
        ? {
            name: o.meshAsset.name, sourcePath: o.meshAsset.sourcePath,
            sourceGuid: o.meshAsset.sourceGuid,
            triangleCount: o.meshAsset.triangleCount,
            boundsMin: o.meshAsset.boundsMin, boundsMax: o.meshAsset.boundsMax,
            unresolved: o.meshAsset.unresolved ?? null,
            skinned: o.meshAsset.skinned === true,
          }
        : null,
    });
    const roomState = () => {
      const a = A();
      return {
        inRoom: Boolean(a.roomCode), code: a.roomCode, signaling: a.signalingMode,
        // Lien d'invitation ?room=CODE (jamais de pseudo dedans), null hors room.
        link: a.roomLink(),
        // 1 projet par room : nom du projet de la room, et nom du projet
        // solo mis de côté (restauré à la sortie, jamais écrasé).
        projectName: a.roomCode ? a.scene.name : null,
        soloProjectName: a.roomCode ? a.soloProjectName : a.scene.name,
        pseudo: a.pseudo, micOn: a.micOn,
        players: a.players.map((p) => ({
          id: p.id, label: peerLabel(p.id), color: p.color, mic: p.mic,
          voiceConnected: a.voicePeers.has(p.id), self: a.selfPeerId() === p.id,
        })),
        maxPlayers: 8,
      };
    };
    const editorState = () => {
      const a = A();
      const sel = a.scene.objects.find((o) => o.id === a.selectedId) ?? null;
      return {
        project: a.scene.name, sceneName: a.scene.name,
        // Contexte du projet courant : "solo" (enregistrement local IndexedDB de ce navigateur) ou
        // "room" (projet propre à cette room). Toutes les modifications
        // et sauvegardes ne touchent que ce contexte.
        context: a.roomCode ? "room" : "solo",
        roomCode: a.roomCode,
        soloProjectName: a.roomCode ? a.soloProjectName : a.scene.name,
        objectCount: a.scene.objects.length,
        importedMeshes: a.scene.objects.filter((o) => o.meshAsset?.assetId).length,
        unresolvedMeshes: a.scene.objects.filter((o) => o.meshAsset?.unresolved).length,
        selection: sel ? summary(sel) : null,
        tool: a.tool, snap: { enabled: a.snapOn, increment: a.snapInc },
        playState: a.playState, centerTab: a.centerTab, bottomTab: a.bottomTab,
        // Appareil : téléphone = spectateur (vue 3D seule, édition refusée,
        // Play tactile) ; tablette/PC = éditeur complet. Seuil : largeur
        // < 768 px, ou tactile + hauteur ≤ 500 px (paysage téléphone).
        deviceMode: a.isPhone ? "phone-spectator" : "tablet-pc-editor",
        spectator: a.isPhone,
        playInteractables: a.playInteractables(),
        playHover: a.playHover,
        // Caméra Scene / boussole d'orientation Unity (haut à droite,
        // desktop/tablette en édition ; masquée sur téléphone
        // spectateur, en Play et dans l'onglet Game) : projection
        // perspective/orthographique et vue alignée courante ou null.
        sceneCamera: {
          projection: a.editor()?.compassState().projection ?? "perspective",
          alignedView: a.editor()?.compassState().alignedView ?? null,
          compassVisible: !a.isPhone && a.playState === "edit",
        },
        // Panneaux ouverts/fermés (boutons swipe desktop/tablette) :
        // état strictement local, comme les tailles ci-dessous.
        panels: { hierarchy: a.showHierarchy, inspector: a.showInspector, bottom: a.showBottom, scope: "local-browser" },
        // Tailles des zones : préférence strictement locale à ce
        // navigateur, jamais synchronisée avec la room.
        panelSizes: { ...a.layout, scope: "local-browser" },
        // Docking des onglets : même règle, strictement local.
        dockLayout: { ...a.dock, scope: "local-browser" },
        ai: { enabled: a.aiEnabled, panelOpen: a.aiPanelOpen, panelForeground: a.aiForeground, tabDocked: Object.values(a.dock.zones).flat().includes("ai"), scope: "local-browser" },
        platform: a.platform, blueprintId: a.blueprintId,
        // Boucle de rendu unique requestAnimationFrame (setAnimationLoop) :
        // compteur de frames + resize réellement appliqués (coalescés
        // dans la frame, anti-clignotement de la vue principale).
        renderLoop: {
          frameCount: a.editor()?.frameCount ?? 0,
          resizeAppliedCount: a.editor()?.resizeAppliedCount ?? 0,
        },
        isOwner: a.isOwner, standalone: a.standalone,
        // Versions visibles (ADR-0045) : éditeur + importeur zip, et
        // état d'import du projet courant (tampon, réimport proposé,
        // zip source conservé pour réimport en un clic).
        appVersion: APP_VERSION, importerVersion: IMPORTER_VERSION,
        import: (() => {
          const status = sceneImportStatus(a.scene);
          return {
            status: status.kind,
            projectImporterVersion: status.kind === "outdated" ? status.importerVersion : status.kind === "current" ? status.meta.importerVersion : null,
            meta: a.scene.importMeta ?? null,
            reimportProposed: status.kind === "outdated",
            storedSourceZip: a.storedSourceZip,
            storedZipMatchesProject: storedZipMatchesProject(a.storedSourceZip, {
              name: a.scene.name, importFileName: a.scene.importMeta?.fileName,
            }),
          };
        })(),
        undoDepth: a.undoDepth, redoDepth: a.redoDepth,
        prefabCount: a.prefabs.length,
        sdkPrefabCount: SDK_PREFABS.length,
        sdkPrefabInstances: a.scene.objects.filter((o) => o.sdkPrefabId).length,
        room: roomState(),
        // Surfaces agent (agentification tous orchestrateurs) : WebMCP
        // pilote cet éditeur ouvert ; le MCP local du repo lit/vérifie le
        // code ; llms.txt/manifeste sont servis par le standalone.
        // PWA (ADR-0026) : installée ou non, frame custom overlay,
        // installation proposable, mise à jour en attente, service
        // worker (standalone uniquement, jamais dans l'espace Muse).
        pwa: { ...a.pwaState, standalone: a.standalone },
        agents: {
          webmcpTools: 71,
          orchestrators: ["Claude Code", "Codex", "OpenClaw", "Copilot", "Cursor", "Gemini", "Windsurf", "Cline", "Continue", "Aider", "OpenCode", "Zed"],
          skills: 9, specialists: 6,
          mcpLocal: "node agents/mcp/server.mjs",
          documentation: "/docs/agents",
        },
        unityReference: UNITY_REFERENCE_LABEL,
      };
    };

    const tools: WebMcpTool[] = [
      // ---------- Lecture ----------
      {
        name: "get_editor_state",
        description: "État complet de l'éditeur : projet/scène et son contexte (context solo = projet solo enregistré localement dans ce navigateur (IndexedDB, aucun envoi serveur), context room = projet propre à la room rejointe, avec soloProjectName = projet solo mis de côté intact), nombre d'objets, sélection, outil actif, snap, Play/Pause, onglets, panneaux, leurs tailles locales (panelSizes) et le docking des onglets par zone (dockLayout left/center/right/bottom + onglet actif par zone ; aucun onglet IA par défaut : il n\u2019apparaît, en zone de droite, que si l\u2019agent est activé et le toggle panneau du menu IA actif), scope local-browser : jamais synchronisés avec la room, plateforme VRChat, Blueprint ID du projet courant, propriétaire/invité, historique undo/redo, prefabs du projet courant et room (code, joueurs, micro).",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => toolOk({ state: editorState() }),
      },
      {
        name: "list_objects",
        description: "Hiérarchie complète de la scène : chaque GameObject avec id, nom, type, parent, actif, position/rotation/échelle. Les id servent de référence aux autres outils.",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => toolOk({
          sceneName: A().scene.name,
          objects: A().scene.objects.map((o) => summary(o)),
        }),
      },
      {
        name: "get_object",
        description: "Détail complet d'un GameObject (comme l'Inspector) : Transform local, position monde Unity calculée (worldPos, diagnostic d'import ADR-0043 : comparer avec Unity pour chiffrer un écart de placement), bounds monde de la géométrie rendue si mesh importé (meshBoundsWorld : min/max/centre/taille + écart centre−nœud, ADR-0048 — distingue un nœud mal placé d'une géométrie décalée), matériau, collider, rigidbody, lumière/caméra et tous les composants VRChat avec leurs réglages.",
        inputSchema: schema({ object: objProp }),
        annotations: { readOnly: true },
        execute: (args) => {
          const object = resolveObject(args);
          return toolOk({
            object,
            worldPos: worldPosition(A().scene, object.id),
            meshBoundsWorld: meshWorldBounds(A().scene, object.id),
          });
        },
      },
      {
        name: "validate_vrchat",
        description: "Validations VRChat de la map (VRCWorld = Scene Descriptor + spawn, colliders, pickups, miroirs, budgets) et budgets performance estimés avec rang PC/Quest, comme l'onglet VRChat SDK.",
        inputSchema: schema({
          platform: { type: "string", enum: ["pc", "quest"], description: "Plateforme cible (défaut : celle de l'onglet VRChat SDK)." },
        }),
        annotations: { readOnly: true },
        execute: (args) => {
          const platform = asEnum(args, "platform", ["pc", "quest"] as const) ?? A().platform;
          const issues = validateVRChat(A().scene, platform);
          return toolOk({
            platform, issues, budgets: vrcBudgets(A().scene),
            errorCount: issues.filter((i) => i.level === "error").length,
          });
        },
      },
      {
        name: "list_prefabs",
        description: "Liste des prefabs du projet courant (Assets/Prefabs ; projet solo ou projet de la room selon le contexte) avec le type et le nom de l'objet source.",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => toolOk({
          context: A().roomCode ? "room" : "solo", roomCode: A().roomCode,
          prefabs: A().prefabs.map((p) => ({ name: p.name, kind: p.data.kind, kindLabel: kindLabel(p.data.kind) })),
        }),
      },
      {
        name: "list_sdk_prefabs",
        description: "Liste des prefabs officiels du SDK VRChat Worlds (Packages > VRChat SDK - Worlds > Prefabs, panneau Project) : les 9 fichiers réels du package com.vrchat.worlds (VRCWorld, VRCMirror, UdonSyncPlayer AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync) avec chemin d'origine, description et composants préconfigurés. Distincts des prefabs du projet (list_prefabs).",
        inputSchema: schema({
          search: { type: "string", description: "Filtre de recherche (nom, fichier, mot-clé fr/en), comme la recherche du panneau Project." },
        }),
        annotations: { readOnly: true },
        execute: (args) => {
          const q = (asString(args, "search") ?? "").trim().toLowerCase();
          const prefabs = SDK_PREFABS.filter((pf) => !q
            || `${pf.label} ${pf.fileName} ${pf.description} ${pf.keywords}`.toLowerCase().includes(q));
          return toolOk({
            folder: "Packages > VRChat SDK - Worlds > Samples > UdonExampleScene > Prefabs",
            prefabs: prefabs.map((pf) => ({
              id: pf.id, label: pf.label, fileName: pf.fileName, packagePath: pf.packagePath,
              description: pf.description, components: pf.components, rootOnly: Boolean(pf.rootOnly),
            })),
          });
        },
      },
      {
        name: "list_materials",
        description: "Matériaux utilisés dans la scène (Assets/Materials) : nom du .mat, shader Unity/VRChat (nom exact, groupe, Quest ou PC), couleur, opacité, roughness, metalness, émission, textures importées (albédo _MainTex/_BaseMap, normal map, émission, slots supplémentaires, couches de terrain), matériau .mat d'origine d'un projet importé et slots multi-matériaux, et objets qui l'utilisent. Renvoie aussi les shaders custom du projet (Assets/Shaders/*.shader, créés dans le clone VS Code, applicables via set_material shader=custom + customShaderName/Code) et le catalogue complet des shaders disponibles (id à passer à set_material, nom Unity, groupe, plateforme, propriétés éditables) : Unity Built-in (Standard, Unlit…), VRChat/Mobile Quest (Standard Lite, Toon Lit…), Skybox, Particules, UI/Sprites et custom ShaderLab.",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => {
          const map = new Map<string, {
            name: string; shaderId: string; shader: string; shaderGroup: string; platform: string;
            color: string; opacity: number; roughness: number; metalness: number;
            emissionColor: string; emissionIntensity: number; textureId: string;
            textureName: string; normalTextureName: string;
            emissionTextureName: string; sourceMaterialName: string;
            sourceShaderName: string; renderMode: string;
            slots: { color: string; textureName: string; sourceMaterialName: string }[];
            usedBy: string[];
          }>();
          for (const o of A().scene.objects) {
            if (!isMeshKind(o.kind)) continue;
            const name = materialName(o);
            const m = normalizeMaterial(o.material, o.kind);
            const spec = shaderSpec(m.shaderId);
            const entry = map.get(name) ?? {
              name: `${name}.mat`, shaderId: m.shaderId, shader: spec.name,
              shaderGroup: spec.group, platform: spec.platform,
              color: o.color, opacity: m.opacity, roughness: o.roughness, metalness: o.metalness,
              emissionColor: m.emissionColor, emissionIntensity: m.emissionIntensity,
              textureId: m.textureId, textureName: m.textureName,
              normalTextureName: m.normalTextureName,
              emissionTextureName: m.emissionTextureName,
              sourceMaterialName: m.sourceMaterialName,
              sourceShaderName: m.sourceShaderName,
              renderMode: m.renderMode,
              slots: objectMaterialSlots(o).map((slot) => ({
                color: slot.color,
                textureName: slot.settings.textureName,
                sourceMaterialName: slot.settings.sourceMaterialName,
              })),
              usedBy: [],
            };
            entry.usedBy.push(o.name);
            map.set(name, entry);
          }
          return toolOk({
            materials: [...map.values()],
            customShaders: normalizeCustomShaders(A().scene.customShaders).map((a) => ({
              id: a.id, name: a.name, file: `Assets/Shaders/${customShaderAssetFileName(a)}`,
              codeChars: a.code.length,
              usedBy: A().scene.objects
                .filter((o) => isMeshKind(o.kind)
                  && normalizeMaterial(o.material, o.kind).shaderId === "custom"
                  && normalizeMaterial(o.material, o.kind).customShaderName === a.name)
                .map((o) => o.name),
            })),
            shaderCatalog: SHADER_CATALOG.map((sh) => ({
              id: sh.id, name: sh.name, group: sh.group, platform: sh.platform,
              props: sh.props, description: sh.description,
            })),
          });
        },
      },
      {
        name: "get_preferences",
        description: "Préférences non secrètes : pseudo, couleur d'avatar, URL du relais WebSocket, mode auto-hébergé, propriétaire/invité, plateforme, Blueprint ID, et si un serveur TURN est configuré (jamais ses identifiants ni son mot de passe).",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => {
          const a = A();
          return toolOk({
            preferences: {
              pseudo: a.pseudo, playerColor: a.playerColor, relayUrl: a.relayUrl,
              standalone: a.standalone, isOwner: a.isOwner, platform: a.platform,
              blueprintId: a.blueprintId, turnConfigured: a.turnConfigured,
            },
          });
        },
      },
      {
        name: "get_room_state",
        description: "État multi-joueurs : room rejointe ou non, code, lien d'invitation ?room=CODE (jamais de pseudo dedans, null hors room), signalisation, joueurs présents (étiquette locale générique, couleur, micro, vocal P2P connecté — aucun pseudo reçu des autres clients), micro local.",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => toolOk({ room: roomState() }),
      },
      {
        name: "get_room_link",
        description: "Lien d'invitation de la room active, comme Multi > Copier le lien de la room : URL avec le code en paramètre (?room=MAP-XXXX-XXXX, jamais de pseudo dans le lien ; l'invité saisit le sien, pré-rempli depuis son propre localStorage, puis clique Rejoindre). Renvoie code + link sans toucher au presse-papiers. Hors room : erreur explicite (créer ou rejoindre une room d'abord).",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => {
          const link = A().roomLink();
          const code = link ? parseRoomLink(link).code : null;
          if (!link || !code) {
            fail("Aucune room active : crée une room (create_room) ou rejoins-en une (join_room) avant de demander son lien de partage.");
          }
          return toolOk({ code, link });
        },
      },
      {
        name: "get_console_logs",
        description: "Derniers messages de la Console de l'éditeur (log/warning/error), comme l'onglet Console.",
        inputSchema: schema({
          limit: { type: "integer", minimum: 1, maximum: 300, description: "Nombre de messages (défaut 50, les plus récents)." },
          type: { type: "string", enum: ["log", "warning", "error"], description: "Ne garder que ce type." },
        }),
        annotations: { readOnly: true },
        execute: (args) => {
          const limit = Math.min(300, Math.max(1, Math.floor(asNum(args, "limit") ?? 50)));
          const type = asEnum(args, "type", ["log", "warning", "error"] as const);
          const logs = A().logs.filter((l) => !type || l.type === type).slice(-limit);
          return toolOk({ logs });
        },
      },

      // ---------- Objets ----------
      {
        name: "create_object",
        description: "Crée un GameObject comme le menu GameObject : Empty, primitives 3D (cube, sphere, capsule, cylinder, plane, quad), lumières (dirLight, pointLight, spotLight), camera, et tous les objets VRChat prêts à poser (spawn = VRCWorld, Scene Descriptor + spawn du prefab SDK, mirror, video, portal, pedestal, chair, interactButton, door, teleportPad, teleportDestination, respawnZone, launchPad, movingPlatform, pickupProp, objectPoolSpawner, textPanel, billboardSign, imageFrame, urlInputPanel, bigVideoScreen, audioZone, placementZoneBox, sofa, bed, table, stairs, wall, floor, ceiling, ramp, barrier, decorativeLight) et UI Canvas World Space (uiCanvas, uiPanel, uiButton, uiToggle, uiSlider, uiInputField, uiText, uiImage, uiScrollView, uiDropdown — créés sous un Canvas parent avec VRC UI Shape, hiérarchie Canvas > élément), chacun avec ses composants préconfigurés. L'objet créé devient la sélection.",
        inputSchema: schema({
          kind: { type: "string", enum: KINDS, description: "Type d'objet à créer." },
          name: { type: "string", description: "Nom personnalisé (défaut : nom Unity du type, numéroté si déjà pris)." },
          parent: { type: "string", description: "Parent : id ou nom exact (défaut : racine de la scène)." },
          position: vec3Prop("Position [x, y, z] en mètres (défaut : position Unity du type)."),
          rotation: vec3Prop("Rotation [x, y, z] en degrés."),
          scale: vec3Prop("Échelle [x, y, z]."),
        }, ["kind"]),
        execute: (args) => {
          const kind = reqEnum(args, "kind", KINDS);
          const parent = args.parent !== undefined ? resolveObject(args, "parent") : null;
          const obj = A().createObject(kind, parent?.id ?? null, asVec3(args, "position"), asString(args, "name"));
          const rotation = asVec3(args, "rotation");
          const scale = asVec3(args, "scale");
          if (rotation || scale) {
            A().updateObject(obj.id, { ...(rotation ? { rot: rotation } : {}), ...(scale ? { scale } : {}) }, false);
          }
          const created = A().scene.objects.find((o) => o.id === obj.id) ?? obj;
          return toolOk({ object: summary(created) });
        },
      },
      {
        name: "delete_object",
        description: "Supprime un GameObject et tous ses enfants (comme Suppr dans la Hierarchy). Annulable par undo.",
        inputSchema: schema({ object: objProp }),
        annotations: { consequential: true },
        execute: (args) => {
          const obj = resolveObject(args);
          const res = A().deleteObject(obj.id);
          return toolOk({ deleted: res.deleted, name: res.name });
        },
      },
      {
        name: "duplicate_object",
        description: "Duplique un GameObject et son sous-arbre (comme Ctrl+D), décalé de +0,6 m en X sauf si une position est fournie. La copie devient la sélection.",
        inputSchema: schema({
          object: objProp,
          position: vec3Prop("Position [x, y, z] de la copie (défaut : original + 0,6 m en X)."),
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const copy = A().duplicateObject(obj.id);
          if (!copy) fail(`Duplication impossible pour « ${obj.name} ».`);
          const position = asVec3(args, "position");
          if (position && copy) A().updateObject(copy.id, { pos: position }, false);
          const created = A().scene.objects.find((o) => o.id === copy?.id) ?? copy;
          return toolOk({ object: created ? summary(created) : null });
        },
      },
      {
        name: "rename_object",
        description: "Renomme un GameObject (comme F2 dans la Hierarchy ou le champ nom de l'Inspector).",
        inputSchema: schema({ object: objProp, name: { type: "string", description: "Nouveau nom." } }, ["name"]),
        execute: (args) => {
          const obj = resolveObject(args);
          const name = reqString(args, "name");
          A().updateObject(obj.id, { name });
          return toolOk({ object: { ...summary(obj), name } });
        },
      },
      {
        name: "set_parent",
        description: "Déplace un GameObject dans la Hierarchy, comme le glisser-déposer : parent = id/nom exact (déposer sur un objet), parent=null = racine (déparenter), index = position parmi les frères (0 = premier, omis = en dernier ; même parent + index = réordonner vers le haut/bas). Le transform monde est préservé au reparentage, comme dans Unity. createGroup=true crée un groupe (Empty parent, groupName optionnel) contenant l'objet, à la place du parent. Refuse un parent qui est l'objet lui-même ou un de ses descendants, et la parenté du VRCWorld (racine SDK). Annulable par undo, synchronisé en room.",
        inputSchema: schema({
          object: objProp,
          parent: { type: ["string", "null"], description: "Nouveau parent : id, nom exact, ou null pour la racine. Requis sauf si createGroup=true." },
          index: { type: "integer", minimum: 0, description: "Index parmi les frères sous le nouveau parent (0 = premier). Omis = en dernier." },
          createGroup: { type: "boolean", description: "true = créer un groupe Empty parent contenant l'objet (comme clic droit Hierarchy > Grouper dans un Empty)." },
          groupName: { type: "string", description: "Nom du groupe créé (défaut « Group », rendu unique). Avec createGroup uniquement." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          if (asBool(args, "createGroup")) {
            const grouped = A().groupObjects([obj.id], asString(args, "groupName"));
            if (!grouped.ok || !grouped.object) fail(grouped.error ?? "Création du groupe refusée.");
            const group = grouped.object as GameObjectData;
            const moved = grouped.scene?.objects.find((o) => o.id === obj.id) ?? obj;
            return toolOk({ object: summary(moved, grouped.scene), group: summary(group, grouped.scene) });
          }
          if (!("parent" in args)) {
            fail("Paramètre « parent » requis (id, nom exact ou null pour la racine), ou createGroup=true pour créer un groupe.");
          }
          const parent = args.parent === null ? null : resolveObject(args, "parent");
          const index = asNum(args, "index");
          const result = A().moveObjectInHierarchy(obj.id, parent?.id ?? null, index);
          if (!result.ok || !result.object) fail(result.error ?? "Déplacement refusé.");
          const moved = result.scene?.objects.find((o) => o.id === obj.id) ?? (result.object as GameObjectData);
          return toolOk({ object: summary(moved, result.scene) });
        },
      },
      {
        name: "set_object_active",
        description: "Active ou désactive un GameObject (case de l'Inspector / œil de la Hierarchy), et/ou son Mesh Renderer (rendererEnabled : mesh direct masqué, enfants conservés, comme Unity). Un objet inactif n'est ni rendu, ni compté dans les budgets VRChat.",
        inputSchema: schema({
          object: objProp,
          active: { type: "boolean", description: "true = actif, false = inactif." },
          rendererEnabled: { type: "boolean", description: "Mesh Renderer activé (défaut) ou désactivé : seul le mesh direct est masqué." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const active = asBool(args, "active");
          const rendererEnabled = asBool(args, "rendererEnabled");
          if (active === undefined && rendererEnabled === undefined) {
            fail("Fournis « active » et/ou « rendererEnabled » (true/false).");
          }
          A().updateObject(obj.id, {
            ...(active !== undefined ? { active } : {}),
            ...(rendererEnabled !== undefined
              ? { rendererEnabled: rendererEnabled ? undefined : false } : {}),
          });
          return toolOk({
            object: {
              ...summary(obj),
              ...(active !== undefined ? { active } : {}),
              ...(rendererEnabled !== undefined ? { rendererEnabled } : {}),
            },
          });
        },
      },
      {
        name: "set_tag_layer",
        description: "Règle le Tag et/ou le Layer d'un GameObject (menus de l'Inspector, tags et layers Unity/VRChat réels de l'éditeur).",
        inputSchema: schema({
          object: objProp,
          tag: { type: "string", enum: TAGS, description: "Tag Unity." },
          layer: { type: "string", enum: LAYERS, description: "Layer Unity/VRChat (Player, Pickup, MirrorReflection, Walkthrough…)." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const tag = asEnum(args, "tag", TAGS);
          const layer = asEnum(args, "layer", LAYERS);
          if (!tag && !layer) fail("Fournis au moins « tag » ou « layer ».");
          A().updateObject(obj.id, { ...(tag ? { tag } : {}), ...(layer ? { layer } : {}) });
          return toolOk({ object: { id: obj.id, name: obj.name, tag: tag ?? obj.tag, layer: layer ?? obj.layer } });
        },
      },

      // ---------- Transform & caméra ----------
      {
        name: "set_transform",
        description: "Règle le Transform absolu d'un objet (champs Position/Rotation/Scale de l'Inspector) : position en mètres, rotation en degrés, échelle. Chaque champ est optionnel.",
        inputSchema: schema({
          object: objProp,
          position: vec3Prop("Position absolue [x, y, z] en mètres."),
          rotation: vec3Prop("Rotation absolue [x, y, z] en degrés."),
          scale: vec3Prop("Échelle absolue [x, y, z]."),
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const pos = asVec3(args, "position");
          const rot = asVec3(args, "rotation");
          const scale = asVec3(args, "scale");
          if (!pos && !rot && !scale) fail("Fournis au moins « position », « rotation » ou « scale ».");
          A().updateObject(obj.id, { ...(pos ? { pos } : {}), ...(rot ? { rot } : {}), ...(scale ? { scale } : {}) });
          return toolOk({ object: { ...summary(obj), pos: pos ?? obj.pos, rot: rot ?? obj.rot, scale: scale ?? obj.scale } });
        },
      },
      {
        name: "move_object",
        description: "Déplace un objet relativement à sa position actuelle (delta en mètres), comme un glisser avec l'outil Move.",
        inputSchema: schema({ object: objProp, delta: vec3Prop("Déplacement relatif [dx, dy, dz] en mètres.") }, ["delta"]),
        execute: (args) => {
          const obj = resolveObject(args);
          const d = asVec3(args, "delta") as Vec3;
          const pos: Vec3 = [obj.pos[0] + d[0], obj.pos[1] + d[1], obj.pos[2] + d[2]];
          A().updateObject(obj.id, { pos });
          return toolOk({ object: { ...summary(obj), pos } });
        },
      },
      {
        name: "rotate_object",
        description: "Tourne un objet relativement à sa rotation actuelle (delta en degrés, ordre XYZ comme l'Inspector).",
        inputSchema: schema({ object: objProp, delta: vec3Prop("Rotation relative [dx, dy, dz] en degrés.") }, ["delta"]),
        execute: (args) => {
          const obj = resolveObject(args);
          const d = asVec3(args, "delta") as Vec3;
          const rot: Vec3 = [obj.rot[0] + d[0], obj.rot[1] + d[1], obj.rot[2] + d[2]];
          A().updateObject(obj.id, { rot });
          return toolOk({ object: { ...summary(obj), rot } });
        },
      },
      {
        name: "scale_object",
        description: "Multiplie l'échelle d'un objet par un facteur (nombre unique = uniforme, ou [fx, fy, fz] par axe), comme l'outil Scale.",
        inputSchema: schema({
          object: objProp,
          factor: {
            description: "Facteur multiplicatif : nombre (uniforme) ou [fx, fy, fz].",
            anyOf: [{ type: "number" }, vec3Prop("Facteurs par axe [fx, fy, fz].")],
          },
        }, ["factor"]),
        execute: (args) => {
          const obj = resolveObject(args);
          const raw = args.factor;
          const f: Vec3 = typeof raw === "number" && Number.isFinite(raw)
            ? [raw, raw, raw]
            : (asVec3(args, "factor") as Vec3);
          if (f.some((v) => v === 0)) fail("Facteur 0 refusé : l'objet deviendrait invisible et impossible à resélectionner à la main.");
          const scale: Vec3 = [obj.scale[0] * f[0], obj.scale[1] * f[1], obj.scale[2] * f[2]];
          A().updateObject(obj.id, { scale });
          return toolOk({ object: { ...summary(obj), scale } });
        },
      },
      {
        name: "reset_transform",
        description: "Réinitialise le Transform d'un objet (menu ⋮ > Reset de l'Inspector) : position 0,0,0, rotation 0, échelle 1.",
        inputSchema: schema({ object: objProp }),
        execute: (args) => {
          const obj = resolveObject(args);
          A().updateObject(obj.id, { pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] });
          return toolOk({ object: { ...summary(obj), pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] } });
        },
      },
      {
        name: "focus_object",
        description: "Cadre la caméra de la vue Scene sur un objet (touche F avec une sélection).",
        inputSchema: schema({ object: objProp }),
        execute: (args) => {
          const obj = resolveObject(args);
          A().setSelectedId(obj.id);
          A().editor()?.focusOn(obj.id);
          return toolOk({ focused: summary(obj) });
        },
      },
      {
        name: "frame_all",
        description: "Cadre la caméra de la vue Scene sur toute la map (touche F sans sélection).",
        inputSchema: schema({}),
        execute: () => {
          A().editor()?.frameAll();
          return toolOk({ framed: A().scene.name, objectCount: A().scene.objects.length });
        },
      },
      {
        name: "zoom_camera",
        description: "Zoome la vue Scene sans molette (boutons +/−) : factor < 1 zoome avant (0.92 = un cran +), factor > 1 zoome arrière (1.09 = un cran −).",
        inputSchema: schema({
          factor: { type: "number", exclusiveMinimum: 0, description: "Facteur de zoom (0.92 avant, 1.09 arrière)." },
        }, ["factor"]),
        execute: (args) => {
          const factor = asNum(args, "factor");
          if (factor === undefined || factor <= 0) fail("Paramètre « factor » : un nombre strictement positif est attendu (0.92 = zoom avant, 1.09 = zoom arrière).");
          A().editor()?.zoomBy(factor as number);
          return toolOk({ zoomFactor: factor });
        },
      },

      // ---------- Matériaux & composants ----------
      {
        name: "set_material",
        description: "Règle le matériau d'un objet mesh (Mesh Renderer de l'Inspector, slot principal) : shader Unity/VRChat (id du catalogue, voir list_materials : standard, unlit-color, vrc-standard-lite, vrc-toon-lit, skybox-procedural, particles-additive, ui-default, custom…), couleur #rrggbb, opacité, roughness, metalness, émission (couleur + intensité), alpha cutoff, tiling et offset de texture, texture procédurale (texture : chaîne vide = aucune, « udon-typescript-checker » = damier du sol par défaut, logos Udon/TypeScript alternés), et pour le shader custom le nom ShaderLab + le code .shader complet. Sur Quest, seuls les shaders VRChat/Mobile sont autorisés/recommandés (validate_vrchat le signale). Le nom du .mat exporté en découle.",
        inputSchema: schema({
          object: objProp,
          shader: { type: "string", enum: SHADER_IDS, description: "Id du shader dans le catalogue (list_materials > shaderCatalog), ex. vrc-standard-lite pour Quest, unlit-color, custom pour du ShaderLab maison." },
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur hexadécimale #rrggbb." },
          opacity: { type: "number", minimum: 0, maximum: 1, description: "Opacité 0 (invisible) à 1 (opaque)." },
          roughness: { type: "number", minimum: 0, maximum: 1, description: "Rugosité 0 (miroir) à 1 (mat) ; smoothness Unity = 1 - roughness." },
          metalness: { type: "number", minimum: 0, maximum: 1, description: "Métallicité 0 à 1." },
          emissionColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur d'émission #rrggbb." },
          emissionIntensity: { type: "number", minimum: 0, maximum: 8, description: "Intensité d'émission (0 = aucune)." },
          cutoff: { type: "number", minimum: 0, maximum: 1, description: "Alpha cutoff des shaders cutout." },
          tilingX: { type: "number", exclusiveMinimum: 0, maximum: 100, description: "Tiling texture X." },
          tilingY: { type: "number", exclusiveMinimum: 0, maximum: 100, description: "Tiling texture Y." },
          offsetX: { type: "number", minimum: -100, maximum: 100, description: "Offset texture X (décalage UV, comme Unity)." },
          offsetY: { type: "number", minimum: -100, maximum: 100, description: "Offset texture Y (décalage UV, comme Unity)." },
          texture: { type: "string", enum: ["", "udon-typescript-checker"], description: "Texture procédurale du matériau : \"\" = aucune (couleur unie), \"udon-typescript-checker\" = damier gris du sol par défaut (logos Udon et TypeScript en alternance, exporté en Assets/Textures/UdonTypeScriptGround.png). Le tiling règle la taille des carreaux." },
          customShaderName: { type: "string", description: "Nom ShaderLab du shader custom, ex. Custom/MonShader (doit matcher Shader \"…\" dans le code)." },
          customShaderCode: { type: "string", description: "Code ShaderLab/HLSL complet du shader custom, exporté en Assets/Shaders/*.shader ; avec customShaderName, il devient aussi un shader custom du projet (visible dans Project > Shaders et le clone VS Code, applicable aux autres objets)." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          if (!isMeshKind(obj.kind)) fail(`« ${obj.name} » (${kindLabel(obj.kind)}) n'a pas de Mesh Renderer : pas de matériau à régler.`);
          const shader = asEnum(args, "shader", SHADER_IDS);
          const color = asColor(args, "color");
          const opacity = asNum(args, "opacity");
          const roughness = asNum(args, "roughness");
          const metalness = asNum(args, "metalness");
          const emissionColor = asColor(args, "emissionColor");
          const emissionIntensity = asNum(args, "emissionIntensity");
          const cutoff = asNum(args, "cutoff");
          const tilingX = asNum(args, "tilingX");
          const tilingY = asNum(args, "tilingY");
          const offsetX = asNum(args, "offsetX");
          const offsetY = asNum(args, "offsetY");
          const texture = asEnum(args, "texture", ["", DEFAULT_GROUND_TEXTURE_ID]);
          const customShaderName = asString(args, "customShaderName")?.trim();
          const customShaderCode = asString(args, "customShaderCode");
          const provided = [shader, color, opacity, roughness, metalness, emissionColor,
            emissionIntensity, cutoff, tilingX, tilingY, offsetX, offsetY, texture, customShaderName, customShaderCode];
          if (provided.every((v) => v === undefined)) {
            fail("Fournis au moins « shader », « color », « opacity », « roughness », « metalness », « emissionColor », « emissionIntensity », « cutoff », « tilingX/Y », « offsetX/Y », « texture » ou le code custom. Catalogue : list_materials.");
          }
          for (const [key, v, max] of [["opacity", opacity, 1], ["roughness", roughness, 1],
            ["metalness", metalness, 1], ["cutoff", cutoff, 1], ["emissionIntensity", emissionIntensity, 8]] as const) {
            if (v !== undefined && (v < 0 || v > max)) fail(`Paramètre « ${key} » : entre 0 et ${max} (reçu ${v}).`);
          }
          for (const [key, v] of [["tilingX", tilingX], ["tilingY", tilingY]] as const) {
            if (v !== undefined && (v <= 0 || v > 100)) fail(`Paramètre « ${key} » : entre 0 (exclu) et 100 (reçu ${v}).`);
          }
          if (customShaderCode !== undefined && customShaderCode.length > 60_000) {
            fail("Paramètre « customShaderCode » : 60 000 caractères maximum.");
          }
          const material = normalizeMaterial({
            ...normalizeMaterial(obj.material, obj.kind),
            ...(shader !== undefined ? { shaderId: shader } : {}),
            ...(opacity !== undefined ? { opacity } : {}),
            ...(emissionColor !== undefined ? { emissionColor } : {}),
            ...(emissionIntensity !== undefined ? { emissionIntensity } : {}),
            ...(cutoff !== undefined ? { cutoff } : {}),
            ...(tilingX !== undefined ? { tilingX } : {}),
            ...(tilingY !== undefined ? { tilingY } : {}),
            ...(offsetX !== undefined ? { offsetX } : {}),
            ...(offsetY !== undefined ? { offsetY } : {}),
            // Édition : le .mat d'origine importé n'est plus réutilisé
            // tel quel à l'export, un .mat régénéré prend le relais.
            sourceMaterialGuid: "", sourceMaterialName: "",
            ...(texture !== undefined ? { textureId: texture } : {}),
            ...(customShaderName ? { customShaderName } : {}),
            ...(customShaderCode !== undefined ? { customShaderCode } : {}),
          }, obj.kind);
          const patch = {
            ...(color !== undefined ? { color } : {}),
            ...(roughness !== undefined ? { roughness } : {}),
            ...(metalness !== undefined ? { metalness } : {}),
            material,
            ...(obj.materials?.length ? {
              materials: obj.materials.map((slot, i) => (i === 0 ? {
                color: color ?? slot.color,
                roughness: roughness ?? slot.roughness,
                metalness: metalness ?? slot.metalness,
                settings: material,
              } : slot)),
            } : {}),
          };
          A().updateObject(obj.id, patch);
          // Shader custom nommé + codé : il devient aussi un asset du
          // projet (Assets/Shaders), comme créé dans le clone VS Code —
          // applicable aux autres objets, exporté même inutilisé.
          if (material.shaderId === "custom" && (customShaderName || customShaderCode !== undefined)) {
            A().mutate((sc) => {
              const assets = normalizeCustomShaders(sc.customShaders);
              const existing = assets.find((a) => a.name === material.customShaderName);
              return {
                ...sc,
                customShaders: existing
                  ? assets.map((a) => (a.id === existing.id
                    ? { ...a, code: material.customShaderCode } : a))
                  : [...assets, {
                    id: newId(), name: material.customShaderName,
                    code: material.customShaderCode,
                  }],
              };
            }, false);
          }
          const next = { ...obj, ...patch };
          const spec = shaderSpec(material.shaderId);
          return toolOk({
            object: {
              id: obj.id, name: obj.name, color: next.color,
              roughness: next.roughness, metalness: next.metalness,
              shaderId: material.shaderId, shader: spec.name, platform: spec.platform,
              opacity: material.opacity,
              emissionColor: material.emissionColor, emissionIntensity: material.emissionIntensity,
              textureId: material.textureId, textureName: material.textureName,
              tilingX: material.tilingX, tilingY: material.tilingY,
              offsetX: material.offsetX, offsetY: material.offsetY,
              material: `${materialName(next)}.mat`,
              ...(material.shaderId === "custom"
                ? { customShaderIssues: validateCustomShader(material) } : {}),
            },
          });
        },
      },
      {
        name: "set_collider",
        description: "Règle le Collider d'un objet mesh (Component > Physics / Inspector) : box, sphere, capsule ou none (retrait), et Is Trigger.",
        inputSchema: schema({
          object: objProp,
          type: { type: "string", enum: ["none", "box", "sphere", "capsule"], description: "Type de collider (none = aucun)." },
          isTrigger: { type: "boolean", description: "Is Trigger (traversable, déclenche les événements)." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const type = asEnum(args, "type", ["none", "box", "sphere", "capsule"] as const);
          const isTrigger = asBool(args, "isTrigger");
          if (type === undefined && isTrigger === undefined) fail("Fournis au moins « type » ou « isTrigger ».");
          if (type && type !== "none" && !isMeshKind(obj.kind)) {
            fail(`« ${obj.name} » (${kindLabel(obj.kind)}) n'est pas un mesh : collider impossible, comme dans le menu Component.`);
          }
          A().updateObject(obj.id, {
            ...(type !== undefined ? { collider: type } : {}),
            ...(isTrigger !== undefined ? { isTrigger } : {}),
          });
          return toolOk({ object: { id: obj.id, name: obj.name, collider: type ?? obj.collider, isTrigger: isTrigger ?? obj.isTrigger } });
        },
      },
      {
        name: "set_rigidbody",
        description: "Règle le Rigidbody d'un objet (Component > Physics / Inspector) : activation, masse (kg), gravité, kinematic. La physique simplifiée du Play l'utilise.",
        inputSchema: schema({
          object: objProp,
          enabled: { type: "boolean", description: "Rigidbody présent ou retiré." },
          mass: { type: "number", exclusiveMinimum: 0, description: "Masse en kg." },
          gravity: { type: "boolean", description: "Use Gravity." },
          kinematic: { type: "boolean", description: "Is Kinematic." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const mass = asNum(args, "mass");
          if (mass !== undefined && mass <= 0) fail(`Paramètre « mass » : strictement positif (reçu ${mass}).`);
          const rigidbody = {
            enabled: asBool(args, "enabled") ?? obj.rigidbody.enabled,
            mass: mass ?? obj.rigidbody.mass,
            gravity: asBool(args, "gravity") ?? obj.rigidbody.gravity,
            kinematic: asBool(args, "kinematic") ?? obj.rigidbody.kinematic,
          };
          A().updateObject(obj.id, { rigidbody });
          return toolOk({ object: { id: obj.id, name: obj.name, rigidbody } });
        },
      },
      {
        name: "set_light",
        description: "Règle une lumière (Inspector Light) : couleur #rrggbb, intensité, portée (Point/Spot), angle du cône (Spot).",
        inputSchema: schema({
          object: objProp,
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur de la lumière #rrggbb." },
          intensity: { type: "number", minimum: 0, description: "Intensité." },
          range: { type: "number", minimum: 0, description: "Portée en mètres (Point/Spot)." },
          angle: { type: "number", minimum: 1, maximum: 179, description: "Angle du Spot en degrés." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          if (!isLightKind(obj.kind)) fail(`« ${obj.name} » (${kindLabel(obj.kind)}) n'est pas une lumière. Crée-en une avec create_object (dirLight, pointLight, spotLight).`);
          const light = {
            color: asColor(args, "color") ?? obj.light.color,
            intensity: asNum(args, "intensity") ?? obj.light.intensity,
            range: asNum(args, "range") ?? obj.light.range,
            angle: asNum(args, "angle") ?? obj.light.angle,
          };
          A().updateObject(obj.id, { light });
          return toolOk({ object: { id: obj.id, name: obj.name, kind: obj.kind, light } });
        },
      },
      {
        name: "set_camera_fov",
        description: "Règle le champ de vision (Field of View, degrés) d'un objet Camera.",
        inputSchema: schema({
          object: objProp,
          fov: { type: "number", minimum: 1, maximum: 179, description: "Field of View en degrés." },
        }, ["fov"]),
        execute: (args) => {
          const obj = resolveObject(args);
          if (obj.kind !== "camera") fail(`« ${obj.name} » (${kindLabel(obj.kind)}) n'est pas une Camera.`);
          const fov = asNum(args, "fov") as number;
          if (fov < 1 || fov > 179) fail(`Paramètre « fov » : entre 1 et 179 degrés (reçu ${fov}).`);
          A().updateObject(obj.id, { cameraFov: fov });
          return toolOk({ object: { id: obj.id, name: obj.name, cameraFov: fov } });
        },
      },
      {
        name: "set_vrc_component",
        description: "Active/désactive un composant sur un objet (menu Component / Add Component, catalogue complet) et règle ses champs d'Inspector via « settings » : "
          + VRC_COMPONENT_CATALOG.map((c) => c.fields.length
            ? `${c.key} (${c.fields.map((fld) => fld.key).join(", ")})`
            : c.key).join(", ")
          + ". mirror bascule aussi le layer MirrorReflection à l'activation, comme le menu. Les anciens paramètres capacity/respawnHeight/proximity/orientation restent acceptés.",
        inputSchema: schema({
          object: objProp,
          component: {
            type: "string",
            enum: COMPONENT_KEYS,
            description: "Composant visé (clé du catalogue, voir description).",
          },
          enabled: { type: "boolean", description: "Activer (true) ou retirer (false) le composant. Omis = régler seulement les champs fournis (et activer si des champs sont fournis)." },
          settings: {
            type: "object",
            additionalProperties: true,
            description: "Réglages du composant, clés selon le composant (voir description) : nombres, booléens, chaînes ou valeurs d'énumération de l'Inspector.",
          },
          capacity: { type: "integer", minimum: 1, description: "Scene Descriptor : capacité du monde (alias de settings.capacity)." },
          respawnHeight: { type: "number", description: "Scene Descriptor : hauteur Y de respawn (alias de settings.respawnHeight)." },
          proximity: { type: "number", minimum: 0, description: "Pickup : distance de saisie en mètres (alias de settings.proximity)." },
          orientation: { type: "string", enum: ["Any", "Grip", "Gun"], description: "Pickup : orientation de saisie (alias de settings.orientation)." },
          scriptFields: {
            type: "object",
            additionalProperties: { type: "string" },
            description: "udonBehaviour uniquement : valeurs des champs publics du script (relues d'Unity à l'import, éditables dans l'Inspector Udon, réexportées en scriptField.<nom>). Remplace l'ensemble des champs.",
          },
        }, ["component"]),
        execute: (args) => {
          const obj = resolveObject(args);
          const component = reqEnum(args, "component", COMPONENT_KEYS) as VrcComponentKey;
          const settings: Record<string, unknown> = {};
          if (args.settings !== undefined) {
            if (!args.settings || typeof args.settings !== "object" || Array.isArray(args.settings)) {
              fail("Paramètre « settings » : un objet de réglages { champ: valeur } est attendu.");
            }
            Object.assign(settings, args.settings as Record<string, unknown>);
          }
          const capacity = asNum(args, "capacity");
          const respawnHeight = asNum(args, "respawnHeight");
          const proximity = asNum(args, "proximity");
          const orientation = asEnum(args, "orientation", ["Any", "Grip", "Gun"] as const);
          if (capacity !== undefined) settings.capacity = capacity;
          if (respawnHeight !== undefined) settings.respawnHeight = respawnHeight;
          if (proximity !== undefined) settings.proximity = proximity;
          if (orientation !== undefined) settings.orientation = orientation;
          const hasSettings = Object.keys(settings).length > 0;
          let scriptFields: Record<string, string> | undefined;
          if (args.scriptFields !== undefined) {
            if (component !== "udonBehaviour") {
              fail("« scriptFields » ne concerne que le composant udonBehaviour.");
            }
            if (!args.scriptFields || typeof args.scriptFields !== "object"
              || Array.isArray(args.scriptFields)) {
              fail("Paramètre « scriptFields » : un objet { champ: valeur texte } est attendu.");
            }
            scriptFields = {};
            for (const [key, val] of Object.entries(
              args.scriptFields as Record<string, unknown>,
            )) {
              if (typeof val !== "string") {
                fail(`scriptFields.${key} : une valeur texte est attendue.`);
              } else {
                scriptFields[key] = val;
              }
            }
          }
          const enabled = asBool(args, "enabled")
            ?? (hasSettings || scriptFields ? true : undefined);
          if (enabled === undefined) fail("Fournis « enabled » (true/false), un réglage du composant dans « settings », ou « scriptFields » pour udonBehaviour.");
          let vrc = normalizeVrc(obj.vrc);
          try {
            if (hasSettings) vrc = applyVrcSettings(vrc, component, settings);
            vrc = setVrcComponentEnabled(vrc, component, enabled as boolean);
          } catch (e) {
            fail(e instanceof Error ? e.message : String(e));
          }
          A().updateObject(obj.id, {
            vrc,
            ...(scriptFields ? { scriptFields } : {}),
            ...(component === "mirror" && enabled ? { layer: "MirrorReflection" } : {}),
          });
          return toolOk({
            object: {
              id: obj.id, name: obj.name, component, enabled,
              state: vrc[component],
              ...(scriptFields ? { scriptFields } : {}),
              ...(component === "mirror" && enabled ? { layer: "MirrorReflection" } : {}),
            },
          });
        },
      },

      // ---------- Projet / scène ----------
      {
        name: "new_project",
        description: "Crée un nouveau projet (File > New Project…) DANS LE CONTEXTE COURANT : en room, seul le projet de la room est remplacé (diffusé aux joueurs, sauvegardé dans la room) et le projet solo mis de côté n'est pas touché ; en solo, seul l'enregistrement solo local de ce navigateur est remplacé (IndexedDB, aucun envoi serveur) et aucune room n'est touchée. Réinitialise sélection, historique undo/redo et Blueprint ID, conserve les prefabs du projet courant. DESTRUCTIF pour le projet du contexte courant.",
        inputSchema: schema({
          name: { type: "string", description: "Nom du projet (devient le nom de la scène et des fichiers exportés)." },
          template: { type: "string", enum: ["vrchat", "empty"], description: "vrchat = map VRChat minimale valide ; empty = caméra + lumière seulement. Défaut vrchat." },
        }, ["name"]),
        annotations: { consequential: true },
        execute: async (args) => {
          const name = reqString(args, "name");
          const template = asEnum(args, "template", ["vrchat", "empty"] as const) ?? "vrchat";
          const scene = await A().createNewProject(name, template);
          return toolOk({
            project: scene.name, template, objectCount: scene.objects.length,
            objects: scene.objects.map((o) => summary(o, scene)),
            context: A().roomCode ? "room" : "solo", roomCode: A().roomCode,
            soloProjectName: A().roomCode ? A().soloProjectName : scene.name,
          });
        },
      },
      {
        name: "new_scene",
        description: "Nouvelle scène (File > New Scene) dans le projet du contexte courant (solo ou room) : remplace les objets (annulable par undo), sans toucher au Blueprint ID ni aux prefabs, et sans toucher à l'autre contexte.",
        inputSchema: schema({
          name: { type: "string", description: "Nom de la scène (défaut SampleScene, ou EmptyScene si template=empty)." },
          template: { type: "string", enum: ["vrchat", "empty"], description: "vrchat = map minimale valide ; empty = caméra + lumière. Défaut vrchat." },
        }),
        annotations: { consequential: true },
        execute: (args) => {
          const template = asEnum(args, "template", ["vrchat", "empty"] as const) ?? "vrchat";
          const rawName = asString(args, "name");
          const name = rawName ? cleanProjectName(rawName) : (template === "vrchat" ? "SampleScene" : "EmptyScene");
          if (!name) fail("Nom de scène invalide après nettoyage (caractères interdits dans un nom de fichier retirés).");
          const scene = template === "vrchat" ? defaultScene(name) : emptyScene(name);
          A().setScene(scene, { undo: true });
          A().setSelectedId(null);
          A().log(`Nouvelle scène ${name} (modèle ${template === "vrchat" ? "Map VRChat" : "Vide"}).`);
          return toolOk({ sceneName: scene.name, template, objectCount: scene.objects.length });
        },
      },
      {
        name: "rename_scene",
        description: "Renomme la scène/le projet du contexte courant (solo ou room ; le nom sert à l'export VRChat : .unity et zip). L'autre contexte garde son nom.",
        inputSchema: schema({ name: { type: "string", description: "Nouveau nom de scène." } }, ["name"]),
        execute: (args) => {
          const name = cleanProjectName(reqString(args, "name"));
          if (!name) fail("Nom de scène invalide après nettoyage (caractères interdits dans un nom de fichier retirés).");
          A().mutate((s) => ({ ...s, name }));
          A().log(`Scène renommée : ${name}.`);
          return toolOk({ sceneName: name });
        },
      },
      {
        name: "save_project",
        description: "Sauvegarde le projet du contexte courant, comme Ctrl+S : en room, le projet de la room côté serveur (tout joueur) ; en solo, uniquement l'enregistrement local IndexedDB de ce navigateur, propriétaire ou invité, sans aucun envoi serveur. Ne touche jamais l'autre contexte.",
        inputSchema: schema({}),
        annotations: { consequential: true },
        execute: async () => {
          const res = await A().saveLocal();
          if (!res.ok) fail(res.error ?? "Sauvegarde refusée.");
          return toolOk({ saved: A().scene.name, context: res.context, roomCode: res.roomCode, destination: res.context === "room" ? "serveur-room" : "indexeddb-navigateur" });
        },
      },
      {
        name: "export_scene_json",
        description: "Exporte la scène en JSON réimportable (File > Save As…) : le JSON complet est renvoyé dans sceneJson ; download=true déclenche aussi le téléchargement du fichier .scene.json comme le menu.",
        inputSchema: schema({
          download: { type: "boolean", description: "Télécharger aussi le fichier (défaut false : seul le JSON renvoyé compte)." },
        }),
        annotations: { consequential: true },
        execute: (args) => {
          const sceneJson = JSON.stringify(A().scene, null, 2);
          const filename = `${A().scene.name}.scene.json`;
          if (asBool(args, "download")) {
            downloadBlob(new Blob([sceneJson], { type: "application/json" }), filename);
          }
          A().log("Scène exportée en JSON (réimportable ici) via WebMCP.");
          return toolOk({ filename, sceneName: A().scene.name, objectCount: A().scene.objects.length, sceneJson });
        },
      },
      {
        name: "export_vrchat_zip",
        description: "Builder pour VRChat : génère le zip Unity (.unity YAML Force Text, .meta, matériaux, ProjectSettings/ProjectVersion.txt, README d'import) comme le bouton. download=true (défaut) déclenche le téléchargement ; includeBase64=true renvoie aussi le zip encodé en base64 (raisonnable pour une map de primitives). Le Build & Publish final se fait dans Unity + SDK Worlds.",
        inputSchema: schema({
          download: { type: "boolean", description: "Déclencher le téléchargement du zip (défaut true, comme le bouton)." },
          includeBase64: { type: "boolean", description: "Renvoyer aussi le contenu du zip en base64 (défaut false)." },
        }),
        annotations: { consequential: true },
        execute: async (args) => {
          const download = asBool(args, "download") ?? true;
          const { filename, files, blob } = await A().buildVRChat(download);
          let base64: string | undefined;
          if (asBool(args, "includeBase64")) {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let binary = "";
            for (const byte of bytes) binary += String.fromCharCode(byte);
            base64 = btoa(binary);
          }
          return toolOk({
            filename, files, sizeBytes: blob.size, downloaded: download,
            unityReference: UNITY_REFERENCE_LABEL,
            ...(base64 ? { base64 } : {}),
          });
        },
      },
      {
        name: "import_scene_json",
        description: "Importe une scène JSON de l'éditeur passée en paramètre (remplace la scène du contexte courant solo ou room, annulable par undo, diffusée/sauvegardée dans ce contexte seul), comme File > Open Scene… avec un .json.",
        inputSchema: schema({
          sceneJson: { type: "string", description: "Contenu JSON de la scène (format export_scene_json)." },
        }, ["sceneJson"]),
        annotations: { consequential: true },
        execute: (args) => {
          const text = reqString(args, "sceneJson");
          let scene: SceneData;
          try {
            scene = A().importSceneText(text, "import.scene.json");
          } catch (err) {
            fail(`Import JSON refusé : ${err instanceof Error ? err.message : String(err)}`);
            throw err;
          }
          return toolOk({ sceneName: scene.name, objectCount: scene.objects.length });
        },
      },
      {
        name: "import_unity_scene",
        description: "Importe une scène .unity YAML (Force Text) passée en paramètre, comme File > Open Scene… avec un .unity. Un .unity binaire est refusé avec explication. Remplace la scène du contexte courant solo ou room (annulable par undo).",
        inputSchema: schema({
          yaml: { type: "string", description: "Contenu texte du fichier .unity (YAML Force Text)." },
          fileName: { type: "string", description: "Nom du fichier d'origine (défaut ImportedScene.unity, donne le nom de la scène)." },
        }, ["yaml"]),
        annotations: { consequential: true },
        execute: (args) => {
          const yaml = reqString(args, "yaml");
          const fileName = asString(args, "fileName")?.trim() || "ImportedScene.unity";
          let scene: SceneData;
          try {
            scene = A().importSceneText(yaml, fileName.endsWith(".unity") ? fileName : `${fileName}.unity`);
          } catch (err) {
            fail(`Import .unity refusé : ${err instanceof Error ? err.message : String(err)}`);
            throw err;
          }
          return toolOk({ sceneName: scene.name, objectCount: scene.objects.length });
        },
      },
      {
        name: "import_project_zip",
        description: "Ouvre un projet VRChat/Unity depuis un zip en base64 (File > Open Project…) et l'importe comme projet courant du contexte solo ou room : décompression côté client en flux, sans aucune limite de poids imposée (seuls les fichiers reconnus sont extraits, les assets binaires ne sont jamais chargés, progression affichée), Assets/Scenes/*.unity YAML (scenePath pour choisir si plusieurs scènes, sinon la première en le signalant), scripts .cs Udon#/*.ts retrouvés attachés, matériaux, prefabs, ProjectSettings (nom, Blueprint ID). Notre propre export zip se rouvre en round-trip exact (scène, scripts attachés, Blueprint ID, prefabs). En room, seul le projet de la room est remplacé, diffusé aux autres créateurs et sauvegardé dans la room ; le solo mis de côté n'est pas touché. Zip invalide/sans scène/.unity binaire : refus en français, projet courant intact. Chaque import est estampillé avec la version d'importeur (get_editor_state.import) et le zip source est conservé localement quand possible : reimportStored=true (sans zipBase64) réimporte ce zip conservé avec l'importeur courant, comme le bouton du bandeau « l'import a été amélioré » — rouvrir un projet déjà importé ne réapplique jamais les correctifs d'import. DESTRUCTIF pour le projet du contexte courant.",
        inputSchema: schema({
          zipBase64: { type: "string", description: "Contenu du fichier .zip encodé en base64." },
          fileName: { type: "string", description: "Nom du fichier zip d'origine (défaut projet.zip, sert aux messages)." },
          scenePath: { type: "string", description: "Chemin de la scène à ouvrir dans le zip (ex. Assets/Scenes/Main.unity) si plusieurs scènes ; omis = première scène, signalée dans warnings." },
          reimportStored: { type: "boolean", description: "true = réimporter le zip source conservé localement avec l'importeur courant (bandeau de réimport), sans zipBase64." },
        }),
        annotations: { consequential: true },
        execute: async (args) => {
          const reimportStored = asBool(args, "reimportStored") === true;
          const zipBase64 = reimportStored ? "" : reqString(args, "zipBase64");
          const fileName = asString(args, "fileName")?.trim() || "projet.zip";
          const scenePath = asString(args, "scenePath")?.trim() || undefined;
          let result: ImportedProject;
          try {
            result = reimportStored
              ? await A().reimportStoredZip()
              : await A().importProjectZipBase64(zipBase64, fileName, scenePath);
          } catch (err) {
            const detail = err instanceof ProjectZipError && err.detail ? ` Détail brut : ${err.detail}` : "";
            fail(`Ouverture de projet refusée : ${err instanceof Error ? err.message : String(err)}${detail}`);
            throw err;
          }
          return toolOk({
            project: result.projectName,
            scenePath: result.scenePath,
            scenes: result.scenes,
            objectCount: result.scene.objects.length,
            scriptCount: result.scene.scripts.length,
            attachedScriptCount: result.attachedScriptCount,
            prefabCount: result.prefabs.length,
            blueprintId: result.blueprintId,
            exactRoundTrip: result.exactRoundTrip,
            importerVersion: IMPORTER_VERSION,
            importMeta: result.scene.importMeta ?? null,
            warnings: result.warnings,
            summary: result.summary,
            context: A().roomCode ? "room" : "solo",
            roomCode: A().roomCode,
            soloProjectName: A().roomCode ? A().soloProjectName : result.projectName,
          });
        },
      },
      {
        name: "set_blueprint_id",
        description: "Règle le Blueprint ID VRChat du projet du contexte courant (wrld_…, champ Content Manager de l'onglet VRChat SDK) : persisté avec l'enregistrement solo local en solo, avec le projet de la room en room. Chaîne vide pour l'effacer.",
        inputSchema: schema({
          blueprintId: { type: "string", description: "Blueprint ID (wrld_xxxxxxxx-…) ou chaîne vide." },
        }, ["blueprintId"]),
        execute: (args) => {
          const value = (asString(args, "blueprintId") ?? "").trim();
          A().setBlueprintId(value);
          A().log(value ? `Blueprint ID réglé : ${value}.` : "Blueprint ID effacé.");
          return toolOk({ blueprintId: value, context: A().roomCode ? "room" : "solo", roomCode: A().roomCode });
        },
      },

      // ---------- Édition ----------
      {
        name: "select_object",
        description: "Sélectionne un GameObject dans la Hierarchy/Scene/Inspector, ou désélectionne avec object=null.",
        inputSchema: schema({
          object: { type: ["string", "null"], description: "Id, nom exact, ou null pour désélectionner." },
        }, ["object"]),
        execute: (args) => {
          if (args.object === null) {
            A().setSelectedId(null);
            return toolOk({ selection: null });
          }
          const obj = resolveObject(args);
          A().setSelectedId(obj.id);
          return toolOk({ selection: summary(obj) });
        },
      },
      {
        name: "undo",
        description: "Annule la dernière modification (Ctrl+Z), y compris celles faites à la main, en VR ou par un autre outil WebMCP.",
        inputSchema: schema({}),
        execute: () => {
          if (!A().undo()) fail("Rien à annuler : l'historique undo est vide.");
          return toolOk({ undone: true, sceneName: A().scene.name, objectCount: A().scene.objects.length });
        },
      },
      {
        name: "redo",
        description: "Refait la dernière modification annulée (Ctrl+Y).",
        inputSchema: schema({}),
        execute: () => {
          if (!A().redo()) fail("Rien à refaire : l'historique redo est vide.");
          return toolOk({ redone: true, sceneName: A().scene.name, objectCount: A().scene.objects.length });
        },
      },
      {
        name: "set_play_state",
        description: "Play / Pause / reprise / Step / Stop comme les boutons centrés d'Unity. Play incarne l'avatar au spawn du VRCWorld (physique simplifiée), lance Start() des scripts attachés et simule les interactions paramétrées par objet (voir set_interaction / interact_object) ; Stop restaure la scène d'avant Play. step avance une frame de physique en Play/Pause.",
        inputSchema: schema({
          state: { type: "string", enum: ["play", "pause", "resume", "step", "stop"], description: "État demandé." },
        }, ["state"]),
        execute: (args) => {
          const state = reqEnum(args, "state", ["play", "pause", "resume", "step", "stop"] as const);
          const current = A().playState;
          if (state === "play") {
            if (current === "play") fail("Déjà en Play.");
            if (current === "paused") A().togglePause(); else A().togglePlay();
          } else if (state === "pause") {
            if (current !== "play") fail(`Pause impossible depuis l'état « ${current} » : lance d'abord Play.`);
            A().togglePause();
          } else if (state === "resume") {
            if (current !== "paused") fail(`Reprise impossible depuis l'état « ${current} » : seul un Play en pause reprend.`);
            A().togglePause();
          } else if (state === "step") {
            if (current === "edit") fail("Step impossible en édition : lance d'abord Play (le bouton Step d'Unity est désactivé hors Play).");
            A().stepOnce();
          } else if (state === "stop") {
            if (current === "edit") fail("Déjà arrêté (état édition).");
            A().togglePlay();
          }
          return toolOk({ playState: state === "step" ? current : state === "resume" ? "play" : state === "stop" ? "edit" : state });
        },
      },
      {
        name: "set_interaction",
        description: "Règle l'interaction paramétrable d'un objet (Inspector > Udon Behaviour > Interaction) : méthode (click = clic/gâchette façon Interact VRChat, proximity = entrée dans le rayon, key = touche clavier en visant, hover = regard), fonction du script appelée (functionName vide = automatique, Interact si présente ; voir les méthodes dans get_object), texte d'interaction affiché (vide = InteractionText du script), distance max en mètres, touche (méthode key). Persisté dans le projet, synchronisé en room, reporté dans le placeholder UdonBehaviour exporté (Interaction Text / Proximity).",
        inputSchema: schema({
          object: objProp,
          method: { type: "string", enum: ["click", "proximity", "key", "hover"], description: "Méthode d'interaction." },
          functionName: { type: "string", description: "Fonction sans paramètre du script attaché à appeler ; chaîne vide = automatique (Interact si présente)." },
          text: { type: "string", description: "Texte d'interaction affiché ; chaîne vide = InteractionText du script ou libellé par défaut." },
          maxDistance: { type: "number", description: "Distance max en mètres (0.5 à 30)." },
          key: { type: "string", description: "Touche clavier (une lettre ou un chiffre, ex. E) pour la méthode key." },
        }),
        execute: (args) => {
          const obj = resolveObject(args);
          const current = normalizeInteraction(obj.interaction);
          const method = asString(args, "method");
          if (method !== undefined && !["click", "proximity", "key", "hover"].includes(method)) {
            fail(`Méthode d'interaction inconnue : « ${method} » (click, proximity, key, hover).`);
          }
          const keyRaw = asString(args, "key");
          if (keyRaw !== undefined && !/^[A-Za-z0-9]$/.test(keyRaw.trim())) {
            fail(`Touche invalide : « ${keyRaw} » (une lettre ou un chiffre).`);
          }
          const next: InteractionSettings = normalizeInteraction({
            method: (method as InteractionMethod | undefined) ?? current.method,
            functionName: asString(args, "functionName") ?? current.functionName,
            text: asString(args, "text") ?? current.text,
            maxDistance: typeof args.maxDistance === "number" ? args.maxDistance : current.maxDistance,
            key: keyRaw ?? current.key,
          });
          A().updateObject(obj.id, { interaction: next });
          const script = obj.scriptId
            ? (A().scene.scripts ?? []).find((sc) => sc.id === obj.scriptId) : undefined;
          return toolOk({
            object: { id: obj.id, name: obj.name },
            interaction: next,
            resolvedFunction: script
              ? resolveInteractionFunction(listScriptMethods(script), next) : null,
            scriptMethods: script ? listScriptMethods(script) : [],
          });
        },
      },
      {
        name: "interact_object",
        description: "Déclenche en Play la fonction d'interaction choisie pour un objet (comme un clic dessus), quelle que soit sa méthode réglée. Exige le mode Play ; voir playInteractables dans get_editor_state.",
        inputSchema: schema({ object: objProp }),
        execute: (args) => {
          if (A().playState === "edit") fail("Interaction impossible hors Play : lance d'abord Play (set_play_state).");
          const obj = resolveObject(args);
          const info = A().playInteractables().find((i) => i.objectId === obj.id);
          if (!info) fail(`« ${obj.name} » n'est pas interactif en Play (script attaché ? fonction sans paramètre ? voir set_interaction).`);
          A().triggerInteract(obj.id, "WebMCP");
          return toolOk({ interacted: info });
        },
      },
      {
        name: "set_tool",
        description: "Outil d'édition actif de la barre d'outils : hand (Main, Q), translate (Déplacer, W), rotate (Rotation, E), scale (Échelle, R).",
        inputSchema: schema({
          tool: { type: "string", enum: ["hand", "translate", "rotate", "scale"], description: "Outil à activer." },
        }, ["tool"]),
        execute: (args) => {
          const tool = reqEnum(args, "tool", ["hand", "translate", "rotate", "scale"] as const);
          A().setTool(tool);
          return toolOk({ tool });
        },
      },
      {
        name: "set_snap",
        description: "Snap to Grid de la barre d'outils : activation et incrément de grille en mètres (0.1, 0.25, 0.5 ou 1, comme le menu déroulant).",
        inputSchema: schema({
          enabled: { type: "boolean", description: "Snap activé ou non." },
          increment: { type: "number", enum: [0.1, 0.25, 0.5, 1], description: "Incrément de grille en mètres." },
        }),
        execute: (args) => {
          const enabled = asBool(args, "enabled");
          const increment = asNum(args, "increment");
          if (enabled === undefined && increment === undefined) fail("Fournis au moins « enabled » ou « increment ».");
          if (increment !== undefined && ![0.1, 0.25, 0.5, 1].includes(increment)) {
            fail(`Paramètre « increment » : 0.1, 0.25, 0.5 ou 1 m (reçu ${increment}).`);
          }
          if (enabled !== undefined) A().setSnapOn(enabled);
          if (increment !== undefined) A().setSnapInc(increment);
          return toolOk({ snap: { enabled: enabled ?? A().snapOn, increment: increment ?? A().snapInc } });
        },
      },
      {
        name: "set_editor_view",
        description: "Disposition de l'éditeur comme le menu Window et les onglets, et caméra de la vue Scene comme la boussole d'orientation Unity en haut à droite (sceneView front/back/right/left/top/bottom = clic sur un axe, vue alignée face/dos/droite/gauche/dessus/dessous point focal et distance conservés ; projection perspective/orthographic = clic au centre de la boussole, Play/VR restent en perspective et le choix s'applique au retour en édition ; boussole desktop/tablette en édition, masquée sur téléphone spectateur) : vue centrale Scene/Game, onglet du bas (Project, Console, VRChat SDK, Room, Scripts), docking des onglets façon Unity (dockTab + dockZone left/center/right/bottom + dockIndex optionnel : déplace l'onglet dans la zone, comme le drag & drop ; dockTab seul = activer l'onglet là où il est docké), panneaux Hierarchy/Inspector/bas affichés ou masqués, tailles locales des zones (hierarchyWidth/inspectorWidth/bottomHeight/projectTreeWidth/scriptListWidth en px, mobilePanelHeight en % ; bornées, persistées dans ce navigateur uniquement, jamais synchronisées avec les autres créateurs d'une room), resetLayout pour revenir aux tailles et au docking par défaut (aucun onglet IA), agent IA (aiEnabled seul n\u2019affiche aucun onglet ; aiPanel=true, agent activé, place l\u2019onglet IA en zone de droite comme le toggle du menu IA, aiPanel=false le retire, état local), plateforme VRChat PC/Quest, dossier Project, recherche Hierarchy, et ouverture d'un dialogue (Aide, Preferences, aide VR, New Project) ou de la documentation utilisateur (Help > Documentation, /docs dans un nouvel onglet).",
        inputSchema: schema({
          centerTab: { type: "string", enum: ["scene", "game"], description: "Onglet central." },
          sceneView: { type: "string", enum: [...SCENE_AXIS_VIEWS], description: "Vue alignée de la boussole Unity (clic sur un axe X rouge/Y vert/Z bleu) : front = face (-Z), back = dos (+Z), right = droite (+X), left = gauche (-X), top = dessus (+Y), bottom = dessous (-Y). Point focal et distance conservés ; refusé en Play (arrêter Play d'abord)." },
          projection: { type: "string", enum: ["perspective", "orthographic"], description: "Projection de la vue Scene (centre de la boussole Unity) : perspective ou orthographic (orthographique, même cadrage au point focal). En Play/VR la caméra reste perspective, le choix s'applique au retour en édition." },
          bottomTab: { type: "string", enum: ["project", "console", "vrcsdk", "room", "scripts"], description: "Onglet du panneau du bas." },
          dockTab: { type: "string", enum: ["hierarchy", "scene", "game", "inspector", "ai", "project", "console", "vrcsdk", "room", "scripts"], description: "Onglet à activer (seul) ou à déplacer (avec dockZone), docking façon Unity, local à ce navigateur. ai = agent IA, onglet absent par défaut : ne se déplace/s\u2019active que s\u2019il est déjà affiché (agent activé + toggle panneau du menu IA), sinon sans effet." },
          dockZone: { type: "string", enum: ["left", "center", "right", "bottom"], description: "Zone de dépôt de dockTab (gauche/centre/droite/bas)." },
          dockIndex: { type: "number", minimum: 0, maximum: 9, description: "Index d'insertion dans la zone (défaut : fin de zone)." },
          aiEnabled: { type: "boolean", description: "Agent IA activé (menu IA) : true seul n'affiche aucun onglet ; false = onglet IA retiré, aucun appel LanguageModel ni Gemini. État local à ce navigateur." },
          aiPanel: { type: "boolean", description: "Toggle panneau IA du menu IA : true (agent activé, ou activation simultanée) place l'onglet IA en zone de droite au premier plan ; false retire l'onglet (agent toujours activé). Sans effet si l'agent est désactivé." },
          showHierarchy: { type: "boolean", description: "Panneau Hierarchy visible." },
          showInspector: { type: "boolean", description: "Panneau Inspector visible." },
          showBottom: { type: "boolean", description: "Panneau du bas visible." },
          hierarchyWidth: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.hierarchyWidth.min, maximum: EDITOR_LAYOUT_LIMITS.hierarchyWidth.max, description: "Largeur locale de la Hierarchy (px)." },
          inspectorWidth: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.inspectorWidth.min, maximum: EDITOR_LAYOUT_LIMITS.inspectorWidth.max, description: "Largeur locale de l'Inspector (px)." },
          bottomHeight: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.bottomHeight.min, maximum: EDITOR_LAYOUT_LIMITS.bottomHeight.max, description: "Hauteur locale du panneau du bas (px)." },
          projectTreeWidth: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.projectTreeWidth.min, maximum: EDITOR_LAYOUT_LIMITS.projectTreeWidth.max, description: "Largeur locale de l'arbre de dossiers Project (px)." },
          scriptListWidth: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.scriptListWidth.min, maximum: EDITOR_LAYOUT_LIMITS.scriptListWidth.max, description: "Largeur locale de la liste des scripts (px)." },
          mobilePanelHeight: { type: "number", minimum: EDITOR_LAYOUT_LIMITS.mobilePanelHeight.min, maximum: EDITOR_LAYOUT_LIMITS.mobilePanelHeight.max, description: "Hauteur locale du panneau mobile (% de l'écran)." },
          resetLayout: { type: "boolean", description: "true = réinitialiser tailles locales et docking des onglets aux valeurs Unity par défaut (aucun onglet IA, toggle panneau décoché)." },
          platform: { type: "string", enum: ["pc", "quest"], description: "Plateforme cible VRChat (onglet SDK)." },
          projectFolder: { type: "string", enum: ["Assets", "Scenes", "Materials", "Shaders", "Prefabs", "Scripts", "Packages", "VRChat SDK - Worlds", "SDK Prefabs"], description: "Dossier affiché dans Project (SDK Prefabs = Packages > VRChat SDK - Worlds > Prefabs, prefabs officiels du SDK)." },
          hierarchySearch: { type: "string", description: "Recherche dans la Hierarchy (chaîne vide pour effacer)." },
          dialog: { type: "string", enum: ["none", "help", "settings", "vrHelp", "newProject", "documentation", "startup", "agents"], description: "Dialogue à ouvrir (none = fermer Aide/Preferences/aide VR ; documentation = Help > Documentation, ouvre /docs dans un nouvel onglet ; startup = Window > Popup de démarrage, créer/rejoindre une room, hors room uniquement comme le menu ; agents = Help > Agents & orchestrateurs, ouvre l’aide agents/WebMCP/MCP local)." },
        }),
        execute: (args) => {
          const a = A();
          const centerTab = asEnum(args, "centerTab", ["scene", "game"] as const);
          const bottomTab = asEnum(args, "bottomTab", ["project", "console", "vrcsdk", "room", "scripts"] as const);
          const platform = asEnum(args, "platform", ["pc", "quest"] as const);
          const projectFolder = asEnum(args, "projectFolder", ["Assets", "Scenes", "Materials", "Shaders", "Prefabs", "Scripts", "Packages", "VRChat SDK - Worlds", "SDK Prefabs"] as const);
          const dialog = asEnum(args, "dialog", ["none", "help", "settings", "vrHelp", "newProject", "documentation", "startup", "agents"] as const);
          const aiEnabledArg = asBool(args, "aiEnabled");
          const aiPanelArg = asBool(args, "aiPanel");
          const dockTab = asEnum(args, "dockTab", ["hierarchy", "scene", "game", "inspector", "ai", "project", "console", "vrcsdk", "room", "scripts"] as const);
          const sceneView = asEnum(args, "sceneView", SCENE_AXIS_VIEWS);
          const projection = asEnum(args, "projection", ["perspective", "orthographic"] as const);
          if (sceneView && a.playState !== "edit") {
            fail("Vue alignée de la boussole refusée en Play : arrête Play (set_play_state stop) puis réessaie, comme la boussole masquée en Play/Game.");
          }
          if (projection) a.editor()?.setProjection(projection);
          if (sceneView) a.editor()?.alignSceneView(sceneView);
          const dockZone = asEnum(args, "dockZone", ["left", "center", "right", "bottom"] as const);
          const dockIndex = asNum(args, "dockIndex");
          let dockLayout = a.dock;
          let panelSizes = a.layout;
          // Reset d'abord (aucun onglet IA), puis activation/toggle panneau,
          // puis docking : chaque étape voit l'état de la précédente.
          if (asBool(args, "resetLayout")) {
            a.resetLayout();
            panelSizes = { ...DEFAULT_EDITOR_LAYOUT };
            dockLayout = structuredClone(DEFAULT_DOCK_LAYOUT);
          }
          if (centerTab) dockLayout = a.activateTab(centerTab);
          if (bottomTab) dockLayout = a.activateTab(bottomTab);
          if (aiEnabledArg !== undefined) dockLayout = a.setAiEnabledPersisted(aiEnabledArg);
          if (aiPanelArg !== undefined) {
            if (aiPanelArg && (aiEnabledArg ?? a.aiEnabled)) dockLayout = a.openAiPanel();
            else if (!aiPanelArg) dockLayout = a.closeAiPanel();
          }
          if (dockTab && dockZone) dockLayout = a.moveTab(dockTab, dockZone, dockIndex);
          else if (dockTab) dockLayout = a.activateTab(dockTab);
          if (platform) a.setPlatform(platform);
          if (projectFolder) a.setProjectFolder(projectFolder);
          const showHierarchy = asBool(args, "showHierarchy");
          const showInspector = asBool(args, "showInspector");
          const showBottom = asBool(args, "showBottom");
          if (showHierarchy !== undefined) a.setShowHierarchy(showHierarchy);
          if (showInspector !== undefined) a.setShowInspector(showInspector);
          if (showBottom !== undefined) a.setShowBottom(showBottom);
          // Tailles des zones : locales à ce navigateur, jamais diffusées.
          const layoutPartial: Partial<EditorLayout> = {};
          (["hierarchyWidth", "inspectorWidth", "bottomHeight", "projectTreeWidth", "scriptListWidth", "mobilePanelHeight"] as const)
            .forEach((key) => {
              const value = asNum(args, key);
              if (value !== undefined) layoutPartial[key] = value;
            });
          if (Object.keys(layoutPartial).length) panelSizes = a.setLayoutSizes(layoutPartial);
          const hierarchySearch = asString(args, "hierarchySearch");
          if (hierarchySearch !== undefined) a.setHierSearch(hierarchySearch);
          if (dialog === "help") a.setHelpOpen(true);
          else if (dialog === "settings") a.setSettingsOpen(true);
          else if (dialog === "vrHelp") a.setVrHelpOpen(true);
          else if (dialog === "newProject") a.openNewProject();
          else if (dialog === "documentation") a.openDocumentation();
          else if (dialog === "agents") a.setHelpOpen(true);
          else if (dialog === "startup") {
            if (a.roomCode) throw new Error("Popup de démarrage indisponible en room (comme Window > Popup de démarrage, grisé) : quitte la room d'abord avec leave_room.");
            a.reopenWelcome();
          }
          else if (dialog === "none") { a.setHelpOpen(false); a.setSettingsOpen(false); a.setVrHelpOpen(false); }
          return toolOk({
            view: {
              centerTab: centerTab ?? a.centerTab, bottomTab: bottomTab ?? a.bottomTab,
              sceneCamera: {
                projection: a.editor()?.compassState().projection ?? projection ?? "perspective",
                alignedView: a.editor()?.compassState().alignedView ?? sceneView ?? null,
                compassVisible: !a.isPhone && a.playState === "edit",
              },
              platform: platform ?? a.platform, dialog: dialog ?? null,
              panelSizes: { ...panelSizes, scope: "local-browser" },
              dockLayout: { ...dockLayout, scope: "local-browser" },
              ai: {
                enabled: aiEnabledArg ?? a.aiEnabled,
                panelOpen: (aiEnabledArg ?? a.aiEnabled)
                  && Object.values(dockLayout.zones).flat().includes("ai"),
                scope: "local-browser",
              },
            },
          });
        },
      },
      {
        name: "clear_console",
        description: "Vide la Console de l'éditeur (bouton Clear de l'onglet Console).",
        inputSchema: schema({}),
        execute: () => {
          const count = A().logs.length;
          A().setLogs([]);
          return toolOk({ cleared: count });
        },
      },
      {
        name: "set_preferences",
        description: "Règle les préférences non secrètes : pseudo, couleur d'avatar #rrggbb, URL du relais WebSocket public (wss://…, chaîne vide = signalisation intégrée ou /relay auto-hébergé). Le pseudo n'est mémorisé que dans le localStorage de ce navigateur (jamais côté serveur) ; couleur et relais sont persistés dans l'espace si propriétaire. Appliquées à la prochaine connexion room. Les identifiants TURN ne transitent jamais par WebMCP : ils se règlent dans Edit > Preferences.",
        inputSchema: schema({
          pseudo: { type: "string", description: "Pseudo affiché au-dessus de l'avatar (24 caractères max)." },
          playerColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur de l'avatar #rrggbb." },
          relayUrl: { type: "string", description: "URL wss:// du relais WebSocket public, ou chaîne vide." },
        }),
        execute: (args) => {
          const pseudo = asString(args, "pseudo");
          const playerColor = asColor(args, "playerColor");
          const relayUrl = asString(args, "relayUrl");
          if (pseudo === undefined && playerColor === undefined && relayUrl === undefined) {
            fail("Fournis au moins « pseudo », « playerColor » ou « relayUrl ».");
          }
          if (pseudo !== undefined) {
            if (!pseudo.trim()) fail("Pseudo vide refusé.");
            A().setPseudo(pseudo.trim().slice(0, 24));
          }
          if (playerColor !== undefined) A().setPlayerColor(playerColor);
          if (relayUrl !== undefined) {
            const url = relayUrl.trim();
            if (url && !/^wss?:\/\//.test(url)) fail(`URL de relais invalide : « ${url} » (wss://… attendu, ou chaîne vide).`);
            A().setRelayUrl(url);
          }
          return toolOk({
            preferences: {
              pseudo: pseudo?.trim().slice(0, 24) ?? A().pseudo,
              playerColor: playerColor ?? A().playerColor,
              relayUrl: relayUrl?.trim() ?? A().relayUrl,
            },
          });
        },
      },
      {
        name: "enter_vr",
        description: "Entre en VR immersive WebXR (bouton « Entrer en VR »), rig au spawn du VRCWorld, manettes Quest actives. Exige un casque/navigateur WebXR et souvent un geste utilisateur : en fenêtre intégrée sans permission, l'aide VR s'ouvre comme au clic.",
        inputSchema: schema({}),
        annotations: { consequential: true },
        execute: async () => {
          await A().enterVR();
          return toolOk({ vrRequested: true, note: "Session demandée au navigateur ; si la VR est bloquée dans cette fenêtre, le dialogue d'aide VR est ouvert." });
        },
      },

      // ---------- Multi-joueurs ----------
      {
        name: "create_room",
        description: "Crée une room multi-joueurs protégée par un code généré (MAP-XXXX-XXXX) avec SON projet (1 projet par room), comme le bouton « Créer une room » : projectSource copy = copie du projet solo courant, new = nouveau projet (projectName + template). Le projet solo reste intact, mis de côté et restauré en quittant la room ; éditer la room ne le touche jamais. Si déjà dans une room, elle est quittée proprement d'abord. Renvoie le code et le lien d'invitation ?room=CODE à partager (jamais de pseudo dedans ; max 8 joueurs, mesh P2P, vocal).",
        inputSchema: schema({
          pseudo: { type: "string", description: "Pseudo dans la room (défaut : préférence actuelle)." },
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur d'avatar #rrggbb." },
          projectSource: { type: "string", enum: ["copy", "new"], description: "copy = projet de la room copié depuis le projet solo courant (défaut, ou choix de l'UI) ; new = nouveau projet pour cette room." },
          projectName: { type: "string", description: "Nom du nouveau projet de la room (projectSource=new ; défaut : nom saisi dans l'UI)." },
          template: { type: "string", enum: ["vrchat", "empty"], description: "Modèle du nouveau projet de la room (projectSource=new) : vrchat = map minimale valide, empty = caméra + lumière. Défaut vrchat." },
        }),
        annotations: { consequential: true },
        execute: async (args) => {
          const res = await A().enterRoom("create", {
            pseudo: asString(args, "pseudo"),
            color: asColor(args, "color"),
            projectSource: asEnum(args, "projectSource", ["copy", "new"] as const),
            projectName: asString(args, "projectName"),
            template: asEnum(args, "template", ["vrchat", "empty"] as const),
          });
          if (!res.ok) fail(`Création de room refusée : ${res.error ?? "erreur inconnue"}`);
          return toolOk({
            code: res.code, signaling: res.mode, context: "room",
            link: A().roomLink(),
            projectName: res.projectName, soloProjectName: res.soloProjectName,
            room: roomState(),
          });
        },
      },
      {
        name: "join_room",
        description: "Rejoint une room existante par son code (MAP-XXXX-XXXX) : charge le projet propre à cette room (scène, scripts, Blueprint ID, prefabs), comme le bouton « Rejoindre ». Le projet solo est mis de côté intact et restauré en quittant la room — il n'est jamais écrasé. Si déjà dans une autre room, elle est quittée proprement d'abord (son projet sauvegardé).",
        inputSchema: schema({
          code: { type: "string", description: "Code de la room partagé par l'hôte." },
          pseudo: { type: "string", description: "Pseudo dans la room (défaut : préférence actuelle)." },
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "Couleur d'avatar #rrggbb." },
        }, ["code"]),
        annotations: { consequential: true },
        execute: async (args) => {
          const res = await A().enterRoom("join", {
            code: reqString(args, "code"),
            pseudo: asString(args, "pseudo"),
            color: asColor(args, "color"),
          });
          if (!res.ok) fail(`Connexion à la room refusée : ${res.error ?? "erreur inconnue"}`);
          return toolOk({
            code: res.code, signaling: res.mode, context: "room",
            link: A().roomLink(),
            sceneName: res.projectName, projectName: res.projectName,
            soloProjectName: res.soloProjectName, room: roomState(),
          });
        },
      },
      {
        name: "leave_room",
        description: "Quitte la room multi-joueurs (bouton « Quitter la room ») : le projet de la room est sauvegardé côté serveur (retrouvable en rejoignant avec son code), et le projet solo mis de côté à l'entrée est restauré tel quel.",
        inputSchema: schema({}),
        annotations: { consequential: true },
        execute: async () => {
          const was = await A().leaveRoom();
          if (!was.left) fail("Aucune room rejointe : rien à quitter.");
          return toolOk({ left: true, context: "solo", restoredProjectName: was.restoredProjectName });
        },
      },
      {
        name: "set_microphone",
        description: "Active ou coupe le micro du canal vocal P2P de la room (bouton micro), avec la permission navigateur habituelle.",
        inputSchema: schema({
          enabled: { type: "boolean", description: "true = micro actif, false = coupé." },
        }, ["enabled"]),
        annotations: { consequential: true },
        execute: async (args) => {
          const enabled = reqBool(args, "enabled");
          const res = await A().setMicEnabled(enabled);
          if (!res.ok) fail(res.error ?? "Micro indisponible.");
          return toolOk({ micOn: enabled });
        },
      },

      // ---------- Prefabs ----------
      {
        name: "create_prefab",
        description: "Crée un prefab du projet courant depuis un objet (Assets > Create Prefab from Selected) : enregistré avec le projet solo local en solo, avec le projet de la room en room. Un prefab du même nom est remplacé.",
        inputSchema: schema({ object: objProp }),
        execute: (args) => {
          const obj = resolveObject(args);
          const name = A().createPrefabFromObject(obj);
          return toolOk({ prefab: name, prefabCount: A().prefabs.length });
        },
      },
      {
        name: "instantiate_prefab",
        description: "Instancie un prefab du projet courant dans la scène (double-clic dans Project > Prefabs), éventuellement sous un parent et à une position. L'instance devient la sélection.",
        inputSchema: schema({
          name: { type: "string", description: "Nom du prefab (voir list_prefabs)." },
          parent: { type: "string", description: "Parent : id ou nom exact (défaut : racine)." },
          position: vec3Prop("Position [x, y, z] de l'instance (défaut : position du prefab)."),
        }, ["name"]),
        execute: (args) => {
          const name = reqString(args, "name");
          const parent = args.parent !== undefined ? resolveObject(args, "parent") : null;
          const inst = A().instantiatePrefab(name, parent?.id ?? null, asVec3(args, "position"));
          if (!inst) {
            fail(`Prefab introuvable : « ${name} ». Prefabs existants : ${A().prefabs.map((p) => p.name).join(", ") || "(aucun)"}.`);
          }
          return toolOk({ object: inst ? summary(inst) : null });
        },
      },
      {
        name: "delete_prefab",
        description: "Supprime un prefab du projet courant (Assets/Prefabs ; solo ou room selon le contexte). Les instances déjà dans la scène ne sont pas touchées.",
        inputSchema: schema({
          name: { type: "string", description: "Nom du prefab à supprimer (voir list_prefabs)." },
        }, ["name"]),
        annotations: { consequential: true },
        execute: (args) => {
          const name = reqString(args, "name");
          if (!A().deletePrefab(name)) {
            fail(`Prefab introuvable : « ${name} ». Prefabs existants : ${A().prefabs.map((p) => p.name).join(", ") || "(aucun)"}.`);
          }
          return toolOk({ deletedPrefab: name });
        },
      },

      {
        name: "instantiate_sdk_prefab",
        description: "Instancie un prefab officiel du SDK VRChat Worlds dans la scène (double-clic, bouton Instancier ou glisser-déposer depuis Project > Packages > VRChat SDK - Worlds > Prefabs) : objet placeholder reconnaissable avec ses composants préconfigurés, marqué sdkPrefabId, export référencé vers le prefab d'origine du package com.vrchat.worlds. VRCWorld et VRCPortalMarker naissent toujours à la racine. L'instance devient la sélection.",
        inputSchema: schema({
          id: { type: "string", enum: SDK_PREFABS.map((pf) => pf.id), description: "Prefab SDK à instancier (voir list_sdk_prefabs)." },
          parent: { type: "string", description: "Parent : id ou nom exact (défaut : racine ; ignoré pour VRCWorld/VRCPortalMarker, racine obligatoire)." },
          position: vec3Prop("Position [x, y, z] de l'instance (défaut : position du prefab)."),
        }, ["id"]),
        execute: (args) => {
          const id = reqEnum(args, "id", SDK_PREFABS.map((pf) => pf.id) as SdkPrefabId[]);
          const parent = args.parent !== undefined ? resolveObject(args, "parent") : null;
          const inst = A().instantiateSdkPrefab(id, parent?.id ?? null, asVec3(args, "position"));
          if (!inst) fail(`Prefab SDK introuvable : « ${id} ». Voir list_sdk_prefabs.`);
          return toolOk({ object: inst ? summary(inst) : null });
        },
      },

      // ---------- Scripts TypeScript / Udon# ----------
      {
        name: "list_scripts",
        description: "Liste les scripts du projet (onglet Scripts) : nom, langage (typescript converti en Udon# à l'export, ou udonsharp direct exporté tel quel), objets attachés, et état de compilation de chacun.",
        inputSchema: schema({}),
        annotations: { readOnly: true },
        execute: () => toolOk({
          scripts: (A().scene.scripts ?? []).map((sc) => {
            const compiled = compileScript(sc);
            return {
              id: sc.id, name: sc.name, language: sc.language,
              file: `${sc.name}.${sc.language === "typescript" ? "ts" : "cs"}`,
              attachedTo: A().scene.objects.filter((o) => o.scriptId === sc.id).map((o) => o.name),
              compileOk: compiled.ok,
              issues: compiled.issues,
            };
          }),
        }),
      },
      {
        name: "get_script",
        description: "Source complète d'un script du projet (par nom ou id), avec son langage et les objets auxquels il est attaché.",
        inputSchema: schema({
          script: { type: "string", description: "Nom ou id du script (voir list_scripts)." },
        }, ["script"]),
        annotations: { readOnly: true },
        execute: (args) => {
          const ref = reqString(args, "script");
          const sc = (A().scene.scripts ?? []).find((x) => x.id === ref || x.name === ref);
          if (!sc) fail(`Script introuvable : « ${ref} ». Scripts existants : ${(A().scene.scripts ?? []).map((x) => x.name).join(", ") || "(aucun)"}.`);
          const script = sc as ScriptAsset;
          return toolOk({
            script: {
              ...script,
              attachedTo: A().scene.objects.filter((o) => o.scriptId === script.id).map((o) => ({ id: o.id, name: o.name })),
            },
          });
        },
      },
      {
        name: "create_script",
        description: "Crée un script dans le projet (onglet Scripts) : language=typescript pour un .ts converti en Udon# à l'export, language=udonsharp pour un .cs Udon# direct exporté tel quel. Sans source, le template de départ du langage est utilisé (classe renommée).",
        inputSchema: schema({
          language: { type: "string", enum: ["typescript", "udonsharp"], description: "Langage du script." },
          name: { type: "string", description: "Nom de classe/fichier (lettres, chiffres, _ ; défaut NouveauScript)." },
          source: { type: "string", description: "Source complète (défaut : template du langage)." },
        }, ["language"]),
        execute: (args) => {
          const language = reqEnum(args, "language", ["typescript", "udonsharp"] as const);
          const script = A().createScript(language, asString(args, "name"), asString(args, "source"));
          const compiled = compileScript(script);
          return toolOk({ script: { id: script.id, name: script.name, language: script.language }, compileOk: compiled.ok, issues: compiled.issues });
        },
      },
      {
        name: "update_script",
        description: "Remplace la source d'un script (et/ou le renomme, classe renommée dans la source), comme l'éditeur de l'onglet Scripts. Renvoie l'état de compilation après modification.",
        inputSchema: schema({
          script: { type: "string", description: "Nom ou id du script (voir list_scripts)." },
          source: { type: "string", description: "Nouvelle source complète." },
          name: { type: "string", description: "Nouveau nom de classe/fichier." },
        }, ["script"]),
        execute: (args) => {
          const ref = reqString(args, "script");
          const sc = (A().scene.scripts ?? []).find((x) => x.id === ref || x.name === ref);
          if (!sc) fail(`Script introuvable : « ${ref} ». Scripts existants : ${(A().scene.scripts ?? []).map((x) => x.name).join(", ") || "(aucun)"}.`);
          const script = sc as ScriptAsset;
          const source = asString(args, "source");
          const name = asString(args, "name");
          if (source === undefined && name === undefined) fail("Fournis au moins « source » ou « name ».");
          if (source !== undefined) A().updateScriptSource(script.id, source, true);
          let finalName = script.name;
          if (name !== undefined) {
            const renamed = A().renameScript(script.id, name);
            if (!renamed) fail(`Renommage refusé : « ${name} » est invalide ou déjà pris par un autre script.`);
            finalName = renamed as string;
          }
          const updated = (A().scene.scripts ?? []).find((x) => x.id === script.id) ?? { ...script, name: finalName, source: source ?? script.source };
          const compiled = compileScript(updated);
          return toolOk({ script: { id: script.id, name: finalName, language: script.language }, compileOk: compiled.ok, issues: compiled.issues });
        },
      },
      {
        name: "delete_script",
        description: "Supprime un script du projet et le détache des objets qui l'utilisaient (annulable par undo).",
        inputSchema: schema({
          script: { type: "string", description: "Nom ou id du script (voir list_scripts)." },
        }, ["script"]),
        annotations: { consequential: true },
        execute: (args) => {
          const ref = reqString(args, "script");
          const sc = (A().scene.scripts ?? []).find((x) => x.id === ref || x.name === ref);
          if (!sc) fail(`Script introuvable : « ${ref} ». Scripts existants : ${(A().scene.scripts ?? []).map((x) => x.name).join(", ") || "(aucun)"}.`);
          A().deleteScript((sc as ScriptAsset).id);
          return toolOk({ deletedScript: (sc as ScriptAsset).name });
        },
      },
      {
        name: "attach_script",
        description: "Attache un script à un GameObject via son Udon Behaviour (active le composant), ou détache avec script=null. À l'export, le composant référence le .cs généré/tel quel dans Assets/Scripts/.",
        inputSchema: schema({
          object: objProp,
          script: { type: ["string", "null"], description: "Nom ou id du script, ou null pour détacher." },
        }, ["script"]),
        execute: (args) => {
          const obj = resolveObject(args);
          if (args.script === null) {
            A().attachScript(obj.id, null);
            return toolOk({ object: { id: obj.id, name: obj.name, scriptId: null } });
          }
          const ref = reqString(args, "script");
          const sc = (A().scene.scripts ?? []).find((x) => x.id === ref || x.name === ref);
          if (!sc) fail(`Script introuvable : « ${ref} ». Scripts existants : ${(A().scene.scripts ?? []).map((x) => x.name).join(", ") || "(aucun)"}.`);
          const script = sc as ScriptAsset;
          A().attachScript(obj.id, script.id);
          return toolOk({ object: { id: obj.id, name: obj.name, scriptId: script.id, scriptName: script.name, language: script.language } });
        },
      },
      {
        name: "compile_script",
        description: "Compile un script (ou tous sans paramètre) : TypeScript converti en C# UdonSharp, Udon# direct validé structurellement (classe : UdonSharpBehaviour, using, accolades — pas de compilation C# dans le navigateur). Renvoie le C# qui partira dans le zip et/ou les erreurs françaises avec numéros de ligne. La compilation Udon finale reste validée dans Unity + SDK.",
        inputSchema: schema({
          script: { type: "string", description: "Nom ou id du script (omis = tous les scripts)." },
        }),
        annotations: { readOnly: true },
        execute: (args) => {
          const ref = asString(args, "script")?.trim();
          const all = A().scene.scripts ?? [];
          const targets = ref ? all.filter((x) => x.id === ref || x.name === ref) : all;
          if (ref && !targets.length) {
            fail(`Script introuvable : « ${ref} ». Scripts existants : ${all.map((x) => x.name).join(", ") || "(aucun)"}.`);
          }
          const results = targets.map((sc) => {
            const compiled = compileScript(sc);
            return {
              name: sc.name, language: sc.language, ok: compiled.ok,
              fileName: compiled.fileName, issues: compiled.issues,
              csharp: compiled.csharp,
            };
          });
          return toolOk({ allOk: results.every((r) => r.ok), results });
        },
      },
      {
        name: "open_vscode",
        description: "Ouvre le clone de VS Code (Monaco, /vscode) dans un nouvel onglet avec tous les scripts du projet courant (solo ou room selon le contexte) dans Assets/Scripts et ses shaders custom dans Assets/Shaders ; les modifications faites dans le clone (édition, création — y compris de nouveaux .shader ShaderLab —, renommage, suppression, panneau assistant IA Ask/Agent/Plan) reviennent automatiquement dans l'éditeur. Serveur auto-hébergé uniquement (même origine) : dans l'espace Muse hébergé, renvoie l'explication sans ouvrir de lien mort. Si le navigateur bloque l'onglet, l'URL de la session est renvoyée.",
        inputSchema: schema({}),
        annotations: { consequential: true },
        execute: () => toolOk(A().openVsCode()),
      },
      {
        name: "application_pwa",
        description: "PWA installable et frame custom, comme le menu Help : action=status (défaut) renvoie l'état (installée, displayMode, overlaySupported/overlayVisible, frameCustom = active | available | unsupported | browser, installation proposable en un clic, mise à jour en attente, service worker enregistré) — frameCustom=available signifie app installée mais frame système pas encore cachée (overlay pas activé) : pas de custom topbar tant qu'on ne cache pas la frame, le message donne l'étape chevron ▾ > « Masquer la barre de titre » (Chromium ouvre la fenêtre installée avec la barre de titre normale tant que l'utilisateur n'a pas fait ce choix, ensuite mémorisé par app) ; frameCustom=active = frame cachée, custom topbar affichée ; action=frame_hint réaffiche le bandeau d'aide d'activation dans l'éditeur (même fonction que Help > Frame custom…) et renvoie l'aide ; action=frame_preview bascule l'aperçu explicite de la vraie barre de titre custom en haut de la fenêtre en onglet navigateur (zone boutons système simulée, étiqueté Aperçu, même fonction que Help > Aperçu de la frame custom ; dans l'app installée sans frame cachée, explique l'étape chevron sans afficher de topbar) ; action=install déclenche l'invite d'installation du navigateur quand elle est disponible (production auto-hébergée uniquement — dans l'espace Muse hébergé, explique d'installer depuis la production et l'ouvre ; déjà installée ou navigateur sans invite : message clair, aucun faux succès) ; action=check_update vérifie une nouvelle version du service worker ; action=apply_update purge tous les caches, active la version en attente et recharge la page (consequential : à n'appeler qu'avec l'accord de l'utilisateur, comme le bandeau de mise à jour).",
        inputSchema: schema({
          action: { type: "string", enum: ["status", "frame_hint", "frame_preview", "install", "check_update", "apply_update"], description: "Action PWA (défaut : status, lecture seule)." },
        }),
        annotations: { consequential: true },
        execute: async (args) => {
          const action = asEnum(args, "action", ["status", "frame_hint", "frame_preview", "install", "check_update", "apply_update"] as const) ?? "status";
          const a = A();
          if (action === "status") {
            return toolOk({
              appVersion: APP_VERSION, importerVersion: IMPORTER_VERSION,
              pwa: { ...a.pwaState, standalone: a.standalone },
              ...(a.pwaState.frameCustom === "available" ? { frameCustomHint: FRAME_CUSTOM_HINT_TEXT } : {}),
            });
          }
          if (action === "frame_hint") return toolOk(a.showFrameCustomHint());
          if (action === "frame_preview") return toolOk(a.toggleFramePreview());
          if (action === "install") return toolOk(await a.installApp());
          if (action === "check_update") {
            const pending = await a.checkPwaUpdate();
            return toolOk({ updatePending: pending, pwa: { ...a.pwaState, standalone: a.standalone } });
          }
          if (!a.pwaState.updateAvailable) {
            fail("Aucune mise à jour en attente : lance d'abord application_pwa avec action=check_update, ou attends le bandeau de mise à jour.");
          }
          a.applyPwaUpdate();
          return toolOk({ applying: true, message: "Nouvelle version activée, rechargement de la page…" });
        },
      },
    ];
    return tools;
    // Les outils lisent l'état courant via wmRef : définis une seule fois.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Garde WebMCP / IA du spectateur téléphone : lectures et actions non
  // éditantes (Play, interaction, rejoindre/quitter, micro, caméra)
  // autorisées ; toute édition refusée avec le message spectateur.
  const phoneToolGuard = useCallback((tool: WebMcpTool): string | null => (
    phoneRef.current && phoneWebMcpBlocked(tool.name, tool.annotations?.readOnly === true)
      ? PHONE_SPECTATOR_MESSAGE
      : null
  ), []);

  useEffect(() => {
    if (webMcpRegisteredRef.current) return;
    webMcpRegisteredRef.current = true;
    const tools = webMcpTools.map((t) => wrapTool(t, () => setEntered(true), phoneToolGuard));
    void registerWebMcpTools(tools, log).then(setWebMcp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { void networkRef.current?.leave(); }, []);

  // ---- Menus Unity ----
  const createMenu = (parentId: string | null): MenuItem[] => [
    { label: "Create Empty", shortcut: "Ctrl+Shift+N", action: () => createObject("empty", parentId) },
    {
      label: "3D Object",
      children: (["cube", "sphere", "capsule", "cylinder", "plane", "quad"] as Kind[]).map((k) => ({
        label: kindLabel(k), action: () => createObject(k, parentId),
      })),
    },
    {
      label: "Light",
      children: [
        { label: "Directional Light", action: () => createObject("dirLight", parentId) },
        { label: "Point Light", action: () => createObject("pointLight", parentId) },
        { label: "Spot Light", action: () => createObject("spotLight", parentId) },
      ],
    },
    { label: "Camera", action: () => createObject("camera", parentId) },
    {
      label: "VRChat (prêts à poser)",
      children: READY_TO_PLACE_GROUPS.map((g) => ({
        label: g.group,
        children: g.kinds.map((k) => ({
          label: k === "spawn" ? "VRCWorld (spawn + Scene Descriptor)"
            : k === "mirror" ? "Mirror (VRC Mirror Reflection)"
            : k === "video" ? "Video Player / ProTV"
            : kindLabel(k),
          action: () => createObject(k, parentId),
        })),
      })),
    },
  ];

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: "New Project…", action: openNewProject },
      { label: "Open Project… (.zip VRChat/Unity)", shortcut: "Ctrl+O", action: () => projectZipInputRef.current?.click() },
      {
        label: "New Scene",
        action: () => { setScene(defaultScene(), { undo: true }); setSelectedId(null); log("Nouvelle scène SampleScene."); },
      },
      { label: "Open Scene… (.unity / .json)", action: () => fileInputRef.current?.click() },
      { sep: true, label: "" },
      { label: "Save", shortcut: "Ctrl+S", action: () => void saveLocal() },
      {
        label: "Save As… (JSON de scène)",
        action: () => {
          downloadBlob(new Blob([JSON.stringify(sceneRef.current, null, 2)], { type: "application/json" }), `${sceneRef.current.name}.scene.json`);
          log("Scène exportée en JSON (réimportable ici).");
        },
      },
      { sep: true, label: "" },
      { label: "Build Settings… (VRChat)", action: () => buildVRChat() },
      { label: "Builder pour VRChat (.zip Unity)", action: () => buildVRChat() },
    ],
    Edit: [
      { label: "Undo", shortcut: "Ctrl+Z", disabled: undoStack.current.length === 0, action: undo },
      { label: "Redo", shortcut: "Ctrl+Y", disabled: redoStack.current.length === 0, action: redo },
      { sep: true, label: "" },
      { label: "Duplicate", shortcut: "Ctrl+D", disabled: !selected, action: () => selected && duplicateObject(selected.id) },
      { label: "Delete", shortcut: "Suppr", disabled: !selected, action: () => selected && deleteObject(selected.id) },
      { sep: true, label: "" },
      { label: "Preferences… (relais / TURN)", action: () => setSettingsOpen(true) },
    ],
    Assets: [
      { label: "Create", children: createMenu(null) },
      { label: "Import New Asset… (.unity / .json)", action: () => fileInputRef.current?.click() },
      { sep: true, label: "" },
      {
        label: "Create Prefab from Selected",
        disabled: !selected,
        action: () => { if (selected) createPrefabFromObject(selected); },
      },
      { sep: true, label: "" },
      {
        label: "Prefabs SDK VRChat (Packages)",
        children: [
          ...SDK_PREFABS.map((pf) => ({
            label: `${pf.label} — ${pf.fileName}`,
            action: () => instantiateSdkPrefab(pf.id),
          })),
          { sep: true, label: "" },
          {
            label: "Ouvrir dans Project (recherche)",
            action: () => { activateTab("project", { mobile: true }); setProjectFolder("SDK Prefabs"); },
          },
        ],
      },
    ],
    GameObject: createMenu(null),
    Component: [
      {
        label: "Physics",
        children: [
          { label: "Box Collider", disabled: !selected || !isMeshKind(selected.kind), action: () => selected && updateObject(selected.id, { collider: "box" }) },
          { label: "Sphere Collider", disabled: !selected || !isMeshKind(selected.kind), action: () => selected && updateObject(selected.id, { collider: "sphere" }) },
          { label: "Capsule Collider", disabled: !selected || !isMeshKind(selected.kind), action: () => selected && updateObject(selected.id, { collider: "capsule" }) },
          { label: "Rigidbody", disabled: !selected, action: () => selected && updateObject(selected.id, { rigidbody: { ...selected.rigidbody, enabled: true } }) },
        ],
      },
      {
        label: "Mesh",
        children: [
          { label: "Mesh Renderer (matériau)", disabled: !selected || !isMeshKind(selected.kind), action: () => log("Mesh Renderer déjà présent sur les primitives : règle shader (Unity/VRChat), couleur, opacité, roughness/metalness et émission dans l'Inspector.") },
        ],
      },
      ...(["VRChat SDK Worlds", "Dynamics (PhysBones / Contacts / Constraints)", "UI (Unity + VRChat)", "Unity"] as const).map((group) => ({
        label: group,
        children: VRC_COMPONENT_CATALOG
          .filter((c) => c.group === group)
          .map((c) => ({
            label: c.label,
            disabled: !selected,
            action: () => selected && updateObject(selected.id, {
              vrc: setVrcComponentEnabled(selected.vrc, c.key, true),
              ...(c.key === "mirror" ? { layer: "MirrorReflection" } : {}),
            }),
          })),
      })),
    ],
    Window: [
      { label: "Hierarchy", checked: showHierarchy, action: () => setShowHierarchy(!showHierarchy) },
      { label: "Inspector", checked: showInspector, action: () => setShowInspector(!showInspector) },
      { label: "Project / Console", checked: showBottom, action: () => setShowBottom(!showBottom) },
      { label: "Réinitialiser la disposition (locale)", action: () => resetLayout() },
      { sep: true, label: "" },
      { label: "VRChat SDK (Control Panel)", action: () => activateTab("vrcsdk", { mobile: true }) },
      { label: "Room & Vocal", action: () => activateTab("room", { mobile: true }) },
      { label: "Popup de démarrage (créer / rejoindre une room)", disabled: Boolean(roomCode), action: () => reopenWelcome() },
      { label: "Console", action: () => activateTab("console", { mobile: true }) },
      { label: "Ouvrir dans VSCode (scripts du projet)", action: () => { openVsCode(); } },
      { label: "Entrer en VR (WebXR)", action: () => void enterVR() },
    ],
    Multi: [
      {
        // Lien ?room=CODE copié dans le presse-papiers (jamais de pseudo
        // dedans) ; grisé hors room, avec l'action pour en créer une.
        label: "Copier le lien de la room",
        disabled: !roomCode,
        action: () => { void copyRoomLink(); },
      },
      {
        label: "Copier le code de la room",
        disabled: !roomCode,
        action: () => {
          if (roomCode) void copyText(roomCode, `Code copié : ${roomCode}`, "Copier le code de la room");
        },
      },
      { sep: true, label: "" },
      ...(roomCode
        ? [
            { label: `Room ${roomCode} · ${players.length}/8 joueurs`, disabled: true },
            { label: "Room & Vocal", action: () => activateTab("room", { mobile: true }) },
            { label: "Quitter la room (restaurer mon projet solo)", action: () => { void leaveRoom(); } },
          ]
        : [
            { label: "Aucune room active", disabled: true },
            { label: "Créer une room…", action: () => reopenWelcome() },
            { label: "Rejoindre une room…", action: () => reopenWelcome() },
            { label: "Room & Vocal", action: () => activateTab("room", { mobile: true }) },
          ]),
    ],
    IA: [
      {
        label: aiEnabled ? "Désactiver l'agent IA" : "Activer l'agent IA",
        checked: aiEnabled,
        action: () => {
          if (aiEnabled) {
            setAiEnabledPersisted(false);
            log("Agent IA désactivé : onglet IA retiré, aucun appel LanguageModel ni Gemini, aucun téléchargement de modèle.");
          } else {
            setAiEnabledPersisted(true);
            log("Agent IA activé, sans onglet affiché : coche « Afficher le panneau IA » dans ce menu pour le placer en zone de droite. IA locale de Chrome (LanguageModel) en priorité, repli Gemini via le serveur si elle est indisponible.");
          }
        },
      },
      { sep: true, label: "" },
      {
        // UN seul toggle afficher/masquer, coché quand le panneau est
        // affiché ; grisé tant que l'agent est désactivé.
        label: "Afficher le panneau IA",
        checked: aiPanelOpen,
        disabled: !aiEnabled,
        action: () => {
          if (aiPanelOpen) {
            closeAiPanel();
            log("Panneau IA masqué : onglet IA retiré (l'agent reste activé, conversation conservée).");
          } else {
            openAiPanel({ mobile: true });
            log("Panneau IA affiché : onglet IA en zone de droite, déplaçable de zone en zone.");
          }
        },
      },
    ],
    Help: [
      { label: "Documentation", action: () => { openDocumentation(); } },
      { sep: true, label: "" },
      // PWA (ADR-0026) : installation depuis la production uniquement,
      // état déjà installée, mise à jour proposée jamais imposée.
      // Frame custom installée mais pas activée (chevron ▾ Chromium) :
      // l'entrée réaffiche le bandeau d'aide même après fermeture.
      {
        label: pwa.state.frameCustom === "active"
          ? "Application installée ✓ — frame custom active"
          : pwa.state.frameCustom === "available"
            ? "Frame custom disponible : l'activer (chevron ▾)…"
            : pwa.state.installed
              ? "Application installée ✓"
              : standalone
                ? "Installer l'application…"
                : "Installer l'application… (depuis la production)",
        action: () => {
          if (pwa.state.frameCustom === "available") showFrameCustomHint();
          else void installApp();
        },
      },
      ...(pwa.state.installed && pwa.state.frameCustom !== "available"
        ? [{ label: "Frame custom : état et aide d'activation…", action: () => { showFrameCustomHint(); } }]
        : []),
      ...(pwa.state.updateAvailable
        ? [{ label: "Mettre à jour l'application… (recharger)", action: () => pwa.applyUpdate() }]
        : []),
      ...(pwa.state.installed
        ? []
        : [{
            label: framePreview ? "Quitter l'aperçu de la frame custom" : "Aperçu de la frame custom…",
            checked: framePreview,
            action: () => { toggleFramePreview(); },
          }]),
      { label: "Installer l'application (PWA) — guide pas à pas", action: () => { openDocumentation("pwa-installation"); } },
      { sep: true, label: "" },
      { label: `À propos — ${APP_VERSION_LABEL}`, action: () => setHelpOpen(true) },
      { label: "Raccourcis Unity", action: () => setHelpOpen(true) },
      { label: "Outils WebMCP", action: () => setHelpOpen(true) },
      { label: "Agents & orchestrateurs", action: () => setHelpOpen(true) },
      { label: "Scripts TypeScript / Udon#", action: () => activateTab("scripts", { mobile: true }) },
      { label: "Limites VRChat / multi", action: () => setHelpOpen(true) },
    ],
  };

  // Drag & drop Hierarchy (ADR-0033, souris + tactile via la poignée,
  // sans molette ni clic milieu) : haut/bas d'une ligne = réordonner
  // parmi les frères (indicateur d'insertion), milieu = déposer SUR
  // l'objet (devient son enfant), ligne du nom de scène / zone vide =
  // racine (déparenter). Échap annule. Désactivé pendant une recherche
  // (liste filtrée trompeuse) et en spectateur téléphone.
  const onHierPointerDown = (o: GameObjectData, e: ReactPointerEvent<HTMLDivElement>) => {
    if (phoneRef.current || hierSearch || renamingId === o.id) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input")) return;
    // Tactile/stylet : seule la poignée démarre le drag, le corps de la
    // ligne garde le défilement vertical de la liste.
    if (e.pointerType !== "mouse" && !target.closest("[data-hier-handle]")) return;
    hierDragRef.current = {
      id: o.id, startX: e.clientX, startY: e.clientY,
      pointerId: e.pointerId, dragging: false, drop: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHierPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = hierDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.dragging && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
    drag.dragging = true;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const rowEl = el?.closest<HTMLElement>("[data-hier-id]");
    const scrollEl = el?.closest<HTMLElement>("[data-hier-scroll]");
    if (scrollEl) {
      const rect = scrollEl.getBoundingClientRect();
      if (e.clientY < rect.top + 28) scrollEl.scrollTop -= 14;
      else if (e.clientY > rect.bottom - 28) scrollEl.scrollTop += 14;
    }
    let drop: HierarchyDrop | null = null;
    let targetId: string | null = null;
    let rootDrop = false;
    if (rowEl?.dataset.hierId) {
      targetId = rowEl.dataset.hierId;
      const rect = rowEl.getBoundingClientRect();
      const ratio = rect.height ? (e.clientY - rect.top) / rect.height : 0.5;
      drop = hierarchyDropTarget(sceneRef.current, drag.id, targetId, ratio);
    } else if (el?.closest("[data-hier-root]")) {
      rootDrop = true;
      drop = {
        parentId: null,
        index: siblingsOf(sceneRef.current, null).filter((o) => o.id !== drag.id).length,
        mode: "after",
      };
    }
    drag.drop = drop;
    const dragged = sceneRef.current.objects.find((o) => o.id === drag.id);
    setHierDrag({
      id: drag.id, name: dragged?.name ?? "", x: e.clientX, y: e.clientY,
      targetId, drop, rootDrop,
    });
  };
  const onHierPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = hierDragRef.current;
    hierDragRef.current = null;
    setHierDrag(null);
    if (!drag || drag.pointerId !== e.pointerId || !drag.dragging) return;
    suppressHierClickRef.current = Date.now();
    if (drag.drop) moveObjectInHierarchy(drag.id, drag.drop.parentId, drag.drop.index);
  };
  const onHierPointerCancel = () => {
    hierDragRef.current = null;
    setHierDrag(null);
  };
  // Alternative clavier (ligne focalisée) : Alt+↑/↓ réordonne parmi les
  // frères, Alt+→ parente sous le frère précédent, Alt+← déparente
  // d'un niveau (comme les outliners Unity/Blender).
  const onHierKeyDown = (o: GameObjectData, e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!e.altKey || phoneRef.current) return;
    const siblings = siblingsOf(scene, o.parentId);
    const index = siblings.findIndex((s) => s.id === o.id);
    let handled = true;
    if (e.key === "ArrowUp" && index > 0) moveObjectInHierarchy(o.id, o.parentId, index - 1);
    else if (e.key === "ArrowDown" && index < siblings.length - 1) {
      moveObjectInHierarchy(o.id, o.parentId, index + 1);
    } else if (e.key === "ArrowRight" && index > 0) {
      const prev = siblings[index - 1] as GameObjectData;
      moveObjectInHierarchy(o.id, prev.id);
    } else if (e.key === "ArrowLeft" && o.parentId) {
      const parent = scene.objects.find((p) => p.id === o.parentId);
      moveObjectInHierarchy(o.id, parent?.parentId ?? null,
        parent ? siblingIndex(scene, parent.id) + 1 : undefined);
    } else handled = false;
    if (handled) {
      e.preventDefault();
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-hier-id="${o.id}"]`)?.focus();
      });
    }
  };

  const hierarchyContextItems = (id: string | null): MenuItem[] => {
    const obj = id ? scene.objects.find((o) => o.id === id) : null;
    const items: MenuItem[] = [...createMenu(id)];
    if (obj) {
      const forbidden = new Set([obj.id, ...descendants(scene, obj.id)]);
      items.push(
        { sep: true, label: "" },
        { label: "Rename", shortcut: "F2", action: () => setRenamingId(obj.id) },
        { label: "Duplicate", shortcut: "Ctrl+D", action: () => duplicateObject(obj.id) },
        { label: "Delete", shortcut: "Suppr", action: () => deleteObject(obj.id) },
        { sep: true, label: "" },
        {
          label: "Grouper dans un Empty (groupe)",
          action: () => groupObjects([obj.id]),
        },
        {
          label: "Monter dans la Hierarchy",
          shortcut: "Alt+↑",
          disabled: siblingIndex(scene, obj.id) <= 0,
          action: () => moveObjectInHierarchy(obj.id, obj.parentId, siblingIndex(scene, obj.id) - 1),
        },
        {
          label: "Descendre dans la Hierarchy",
          shortcut: "Alt+↓",
          disabled: siblingIndex(scene, obj.id) >= siblingsOf(scene, obj.parentId).length - 1,
          action: () => moveObjectInHierarchy(obj.id, obj.parentId, siblingIndex(scene, obj.id) + 1),
        },
        {
          label: "Set Parent",
          children: [
            { label: "(aucun — racine)", action: () => moveObjectInHierarchy(obj.id, null) },
            ...scene.objects.filter((o) => !forbidden.has(o.id)).map((o) => ({
              label: o.name, action: () => moveObjectInHierarchy(obj.id, o.id),
            })),
          ],
        },
        { label: obj.active ? "Deactivate" : "Activate", action: () => updateObject(obj.id, { active: !obj.active }) },
      );
    }
    return items;
  };

  const renderHierarchy = (parentId: string | null, depth: number): ReactNode => {
    const rows = scene.objects.filter(
      (o) => o.parentId === parentId && (!hierSearch || o.name.toLowerCase().includes(hierSearch.toLowerCase())),
    );
    return rows.map((o) => {
      const kids = scene.objects.filter((c) => c.parentId === o.id);
      const isOpen = expanded.has(o.id) || Boolean(hierSearch);
      const dropClass = hierDrag?.targetId === o.id && hierDrag.drop
        ? ` hier-drop-${hierDrag.drop.mode}` : "";
      return (
        <div key={o.id}>
          <div
            data-hier-id={o.id}
            className={`hier-row ${selectedId === o.id ? "selected" : ""} ${o.active ? "" : "inactive"}${hierDrag?.id === o.id ? " hier-dragging" : ""}${hierPingId === o.id ? " hier-ping" : ""}${dropClass}`}
            aria-pressed={selectedId === o.id}
            style={{ paddingLeft: 6 + depth * 14 }}
            title="Glisser : haut/bas d'une ligne = réordonner, sur un objet = le parenter, sur le nom de la scène = racine. Alt+↑/↓/←/→ au clavier."
            onClick={() => {
              if (Date.now() - suppressHierClickRef.current < 250) return;
              setSelectedId(o.id);
            }}
            onDoubleClick={() => setRenamingId(o.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setSelectedId(o.id);
              setContextMenu({ x: e.clientX, y: e.clientY, id: o.id });
            }}
            onPointerDown={(e) => onHierPointerDown(o, e)}
            onPointerMove={onHierPointerMove}
            onPointerUp={onHierPointerUp}
            onPointerCancel={onHierPointerCancel}
            onKeyDown={(e) => onHierKeyDown(o, e)}
            tabIndex={0}
            role="button"
            aria-label={`Sélectionner ${o.name} (glisser pour réordonner ou parenter, Alt+flèches au clavier)`}
          >
            <span
              data-hier-handle
              aria-hidden="true"
              className="hier-drag-handle"
              title="Glisser pour déplacer dans la hiérarchie"
            >
              <GripVertical size={12} />
            </span>
            <button
              type="button"
              aria-label={isOpen ? `Replier ${o.name}` : `Déplier ${o.name}`}
              className="w-4 flex-none text-[var(--dim)]"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(o.id)) next.delete(o.id); else next.add(o.id);
                  return next;
                });
              }}
            >
              {kids.length ? (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : null}
            </button>
            <KindIcon kind={o.kind} />
            {renamingId === o.id ? (
              <input
                aria-label="Renommer"
                className="field flex-1"
                autoFocus
                defaultValue={o.name}
                onBlur={(e) => { updateObject(o.id, { name: e.target.value.trim() || o.name }); setRenamingId(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenamingId(null); }}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span className="truncate flex-1">{o.name}</span>
            )}
            <button
              type="button"
              aria-label={o.active ? `Désactiver ${o.name}` : `Activer ${o.name}`}
              className="text-[var(--dim)] hover:text-white flex-none"
              onClick={(e) => { e.stopPropagation(); updateObject(o.id, { active: !o.active }); }}
            >
              {o.active ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
          </div>
          {isOpen && renderHierarchy(o.id, depth + 1)}
        </div>
      );
    });
  };

  const materials = useMemo(() => {
    const map = new Map<string, GameObjectData>();
    for (const o of scene.objects) if (isMeshKind(o.kind)) map.set(materialName(o), o);
    return [...map.entries()];
  }, [scene]);

  const logCounts = useMemo(() => ({
    log: logs.filter((l) => l.type === "log").length,
    warning: logs.filter((l) => l.type === "warning").length,
    error: logs.filter((l) => l.type === "error").length,
  }), [logs]);

  const toolButtons: { tool: ToolMode; label: string; icon: ReactNode }[] = [
    { tool: "hand", label: "Hand Tool (Q)", icon: <Hand size={15} /> },
    { tool: "translate", label: "Move Tool (W)", icon: <Move size={15} /> },
    { tool: "rotate", label: "Rotate Tool (E)", icon: <RotateCw size={15} /> },
    { tool: "scale", label: "Scale Tool (R)", icon: <Scale size={15} /> },
  ];

  const isMobilePanel = (which: "hierarchy" | "inspector" | "bottom") => mobilePanel === which;

  // Choix explicite du projet de la room à créer (1 projet par room) :
  // copie du solo courant ou nouveau projet. Le solo reste intact dans
  // les deux cas et sera restauré en quittant la room.
  const createRoomChoice = (
    <fieldset className="mt-3">
      <legend className="text-xs text-[var(--dim)]">Projet de la room (ton projet solo « {scene.name} » reste intact)</legend>
      <label className={`flex gap-2.5 mt-2 p-2.5 rounded border cursor-pointer text-[12.5px] ${createRoomSource === "copy" ? "border-[var(--cyan)] bg-[var(--surface2)]" : "border-[var(--border)]"}`}>
        <input
          type="radio"
          name="create-room-source"
          aria-label="Copier mon projet solo dans la room"
          checked={createRoomSource === "copy"}
          onChange={() => setCreateRoomSource("copy")}
        />
        <span className="flex-1 min-w-0">
          <span className="font-semibold block">Copier mon projet solo « {scene.name} »</span>
          <span className="text-[var(--dim)]">La room démarre sur une copie ; ensuite, room et solo sont indépendants.</span>
        </span>
      </label>
      <label className={`flex gap-2.5 mt-2 p-2.5 rounded border cursor-pointer text-[12.5px] ${createRoomSource === "new" ? "border-[var(--cyan)] bg-[var(--surface2)]" : "border-[var(--border)]"}`}>
        <input
          type="radio"
          name="create-room-source"
          aria-label="Nouveau projet pour la room"
          checked={createRoomSource === "new"}
          onChange={() => setCreateRoomSource("new")}
        />
        <span className="flex-1 min-w-0">
          <span className="font-semibold block">Nouveau projet pour cette room</span>
          <span className="text-[var(--dim)] block">Map VRChat minimale valide, propre à cette room.</span>
          {createRoomSource === "new" && (
            <input
              aria-label="Nom du nouveau projet de la room"
              className="field w-full mt-1.5"
              value={createRoomProjectName}
              maxLength={64}
              onChange={(e) => setCreateRoomProjectName(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              placeholder="Nom du projet de la room"
            />
          )}
        </span>
      </label>
    </fieldset>
  );


  // ---- Rendu docking : contenus d'onglets + zones ----
  const attachViewport = useCallback((el: HTMLDivElement | null) => {
    const node = containerRef.current;
    if (el && node && node.parentElement !== el) el.appendChild(node);
  }, []);
  const attachAiHost = useCallback((el: HTMLDivElement | null) => {
    const node = aiHostRef.current;
    if (el && node && node.parentElement !== el) el.appendChild(node);
  }, []);

  const dockTabLabel = (tab: DockTabId): ReactNode => {
    if (tab === "console") return <>Console{logCounts.error > 0 ? ` (${logCounts.error})` : ""}</>;
    if (tab === "vrcsdk") {
      const errs = validateVRChat(scene, platform).filter((i) => i.level === "error").length;
      return <>VRChat SDK{errs ? ` (${errs} erreur${errs > 1 ? "s" : ""})` : ""}</>;
    }
    if (tab === "room") return <>Room &amp; Vocal{roomCode ? ` · ${players.length}/8` : ""}</>;
    if (tab === "scripts") {
      const errs = (scene.scripts ?? []).filter((sc) => !compileScript(sc).ok).length;
      return <>Scripts{(scene.scripts ?? []).length ? ` (${(scene.scripts ?? []).length})` : ""}{errs ? ` · ${errs} erreur${errs > 1 ? "s" : ""}` : ""}</>;
    }
    return DOCK_TAB_LABELS[tab];
  };

  const renderViewportContent = (tab: "scene" | "game"): ReactNode => {
    if (tab !== viewportTab) {
      return (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-xs text-[var(--dim)] max-w-[340px]">
            La vue 3D partagée Scene/Game est affichée dans l'onglet {DOCK_TAB_LABELS[viewportTab]},
            zone {DOCK_ZONE_LABELS[dockZoneOf(dock, viewportTab)]}.
          </p>
          <button type="button" className="btn" onClick={() => activateTab(tab)}>
            Afficher la vue 3D dans {DOCK_TAB_LABELS[tab]}
          </button>
        </div>
      );
    }
    return (
      <>
                <div
                  className="relative flex-1 min-h-0"
                  data-scene-dropzone={tab === "scene" ? "true" : undefined}
                  onDragEnter={(e) => {
                    if (tab !== "scene" || isPhone || playState !== "edit") return;
                    if (!dragHasFiles(e.dataTransfer.types)) return;
                    e.preventDefault();
                    sceneDropDepthRef.current++;
                    setSceneDropActive(true);
                  }}
                  onDragOver={(e) => {
                    if (tab !== "scene" || isPhone || playState !== "edit") return;
                    if (!dragHasFiles(e.dataTransfer.types)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                  }}
                  onDragLeave={(e) => {
                    if (!dragHasFiles(e.dataTransfer.types)) return;
                    sceneDropDepthRef.current = Math.max(0, sceneDropDepthRef.current - 1);
                    if (sceneDropDepthRef.current === 0) setSceneDropActive(false);
                  }}
                  onDrop={(e) => {
                    if (tab !== "scene" || isPhone || playState !== "edit") return;
                    if (!dragHasFiles(e.dataTransfer.types)) return;
                    e.preventDefault();
                    e.stopPropagation();
                    sceneDropDepthRef.current = 0;
                    setSceneDropActive(false);
                    const files = Array.from(e.dataTransfer.files);
                    const classified = classifyProjectDrop(files);
                    if (classified.kind === "refused") {
                      log(`Dépôt sur la vue Scene refusé : ${classified.message}`, "error");
                      setNotice(classified.message);
                      activateTab("console");
                      return;
                    }
                    const file = files.find((f) => f.name === classified.file.name) ?? files[0];
                    if (!file) return;
                    if (classified.extraCount > 0) {
                      log(`Dépôt sur la vue Scene : « ${file.name} » ouvert, ${classified.extraCount} autre(s) fichier(s) ignoré(s).`);
                    }
                    void openProjectZipFile(file);
                  }}
                >
                  <div ref={attachViewport} className="absolute inset-0" />
                  {sceneDropActive && tab === "scene" && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-2 z-30 pointer-events-none flex flex-col items-center justify-center gap-2 rounded-lg border-[3px] border-dashed border-[var(--accent)] bg-black/60 text-center px-6"
                    >
                      <Upload size={40} className="text-[var(--accent)]" />
                      <span className="text-white text-lg font-semibold">Dépose ton projet VRChat (.zip)</span>
                      <span className="text-white/80 text-xs max-w-[420px]">
                        Même flux que File &gt; Open Project… (Ctrl+O) : loader, résumé et confirmation avant de remplacer le projet courant — en solo, tout reste local dans ce navigateur.
                      </span>
                    </div>
                  )}
                  {tab === "scene" && playState === "edit" && !isPhone && (
                    <SceneCompass editorRef={editorRef} />
                  )}
                  <div className="viewport-hint absolute bottom-2 left-2 z-10 pointer-events-none bg-black/55 text-white/90 text-[11px] leading-snug px-2.5 py-1.5 rounded max-w-[calc(100%-72px)]">
                    {isPhone
                      ? playState === "edit"
                        ? "Spectateur : glisse pour orbiter · pince ou +/− pour zoomer · tu vois l'édition des autres en direct"
                        : "Touche un objet interactif · glisse pour regarder · joystick pour marcher"
                      : playState === "edit"
                        ? "Alt + glisser gauche : orbiter · Boussole en haut à droite : clic axe = vue alignée, centre = perspective/orthographique, glisser = orbiter · Alt + glisser droit, boutons +/− ou touches +/− : zoom · Outil Main (Q) + glisser : pan · Clic droit maintenu + WASD/QE : vol · F : cadrer"
                        : "Clique sur un objet interactif · WASD/ZQSD : marcher · glisser : regarder · Espace : sauter · Shift : courir"}
                  </div>
                  {playState !== "edit" && (
                    <>
                      {/* Réticule central + texte d'interaction façon VRChat */}
                      <div aria-hidden="true" className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
                        <span className={`block w-1.5 h-1.5 rounded-full ${(playHover ?? playProximity) ? "bg-[var(--accent)]" : "bg-white/70"}`} />
                      </div>
                      {(playHover ?? playProximity) && (
                        <div className="absolute inset-x-0 top-[calc(50%+18px)] z-10 flex justify-center pointer-events-none px-3">
                          <span className="bg-black/70 text-white text-[13px] font-medium px-3.5 py-1.5 rounded-full border border-white/25 text-center">
                            {(playHover ?? playProximity)?.label}
                            {(playHover ?? playProximity)?.method === "click" ? (isPhone ? " — touche pour interagir" : " — clique pour interagir") : ""}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                  {playState === "edit" && (
                    <div className="absolute bottom-2 right-2 z-10 flex flex-col gap-1">
                      <button
                        type="button"
                        aria-label="Zoomer"
                        title="Zoomer (appui maintenu ou touche +)"
                        className="w-9 h-9 flex items-center justify-center rounded bg-black/55 text-white hover:bg-black/75 active:bg-[var(--sel)] touch-none"
                        onPointerDown={(e) => { e.preventDefault(); startZoom(0.92); }}
                        onPointerUp={stopZoom}
                        onPointerLeave={stopZoom}
                        onPointerCancel={stopZoom}
                        onContextMenu={(e) => e.preventDefault()}
                      >
                        <Plus size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label="Dézoomer"
                        title="Dézoomer (appui maintenu ou touche −)"
                        className="w-9 h-9 flex items-center justify-center rounded bg-black/55 text-white hover:bg-black/75 active:bg-[var(--sel)] touch-none"
                        onPointerDown={(e) => { e.preventDefault(); startZoom(1.09); }}
                        onPointerUp={stopZoom}
                        onPointerLeave={stopZoom}
                        onPointerCancel={stopZoom}
                        onContextMenu={(e) => e.preventDefault()}
                      >
                        <Minus size={18} />
                      </button>
                    </div>
                  )}
                  {tab === "game" && playState === "edit" && (
                    <div className="absolute inset-x-0 top-3 flex justify-center pointer-events-none">
                      <span className="bg-black/60 text-white text-xs px-3 py-1.5 rounded">Game view — appuie sur Play pour incarner ton avatar au spawn du VRCWorld.</span>
                    </div>
                  )}
                  {roomCode && (
                    <div className="absolute top-2 left-2 flex flex-wrap gap-1.5 max-w-[80%]">
                      {players.map((p) => (
                        <span key={p.id} className="flex items-center gap-1.5 bg-black/55 text-white text-[11px] px-2 py-1 rounded-full">
                          <span className="w-2 h-2 rounded-full flex-none" style={{ background: p.color }} />
                          {networkRef.current?.peerId === p.id ? pseudo : peerLabel(p.id)}
                          {p.mic ? <Mic size={11} className="text-green-400" /> : <MicOff size={11} className="text-zinc-400" />}
                          {voicePeers.has(p.id) && <Volume2 size={11} className="text-green-400" />}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
      </>
    );
  };

  const renderTabContent = (tab: DockTabId): ReactNode => {
    switch (tab) {
      case "hierarchy": return (<>
                  <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--border)]">
                    <Search size={13} className="text-[var(--dim)]" />
                    <input aria-label="Rechercher dans la Hierarchy" className="field flex-1 min-w-0" placeholder="Search" value={hierSearch} onChange={(e) => setHierSearch(e.target.value)} />
                  </div>
                  <div
                    data-hier-scroll
                    data-hier-root
                    className="flex-1 overflow-y-auto py-1"
                    onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, id: null }); }}
                  >
                    <div
                      data-hier-root
                      className={`hier-row font-semibold${hierDrag?.rootDrop ? " hier-drop-into" : ""}`}
                      title="Déposer ici pour remettre un objet à la racine de la hiérarchie"
                      onClick={() => setSelectedId(null)}
                    >
                      <ChevronDown size={12} className="text-[var(--dim)]" />
                      <span>{scene.name}</span>
                    </div>
                    {renderHierarchy(null, 1)}
                    {scene.objects.length === 0 && <p className="px-3 py-2 text-xs text-[var(--dim)]">Scène vide — GameObject &gt; 3D Object &gt; Cube pour commencer.</p>}
                    {hierDrag && (
                      <div
                        className="dock-ghost"
                        style={{ left: hierDrag.x + 14, top: hierDrag.y + 10 }}
                      >
                        {hierDrag.name}
                        {hierDrag.drop?.mode === "into" && hierDrag.targetId
                          ? ` → enfant de ${scene.objects.find((o) => o.id === hierDrag.targetId)?.name ?? ""}`
                          : hierDrag.rootDrop ? " → racine" : ""}
                      </div>
                    )}
                  </div>
      </>);
      case "scene": return renderViewportContent("scene");
      case "game": return renderViewportContent("game");
      case "inspector": return (<>
                  <div className="flex-1 overflow-y-auto">
                    {!selected ? (
                      <p className="p-3 text-xs text-[var(--dim)]">Sélectionne un GameObject dans la Hierarchy ou dans la Scene pour éditer ses Components.</p>
                    ) : (
                      <InspectorBody
                        obj={selected}
                        scene={scene}
                        compOpen={compOpen}
                        setCompOpen={setCompOpen}
                        compMenu={compMenu}
                        setCompMenu={setCompMenu}
                        addCompOpen={addCompOpen}
                        setAddCompOpen={setAddCompOpen}
                        update={(patch, undo = true) => updateObject(selected.id, patch, undo)}
                        setParent={(parentId) => moveObjectInHierarchy(selected.id, parentId)}
                        log={log}
                        attachScript={(scriptId) => attachScript(selected.id, scriptId)}
                        openScripts={(scriptId) => { if (scriptId) setSelectedScriptId(scriptId); activateTab("scripts", { mobile: true }); }}
                      />
                    )}
                  </div>
      </>);
      case "project": return (

                    <div className="project-layout">
                      <div
                        className="project-tree"
                        style={{ width: effectiveLayout.projectTreeWidth }}
                      >
                        {["Assets", "Scenes", "Materials", "Shaders", "Prefabs", "Scripts"].map((folder) => (
                          <button
                            key={folder}
                            type="button"
                            className={`hier-row w-full ${projectFolder === folder ? "selected" : ""}`}
                            title={folder}
                            style={{ paddingLeft: folder === "Assets" ? 8 : 22 }}
                            onClick={() => setProjectFolder(folder)}
                          >
                            <Folder size={13} className="text-amber-200/80" /> {folder}
                          </button>
                        ))}
                        {/* Packages du SDK, comme dans Unity : distinct des
                            assets du projet, en lecture seule. */}
                        {([
                          ["Packages", 8],
                          ["VRChat SDK - Worlds", 22],
                          ["SDK Prefabs", 36],
                        ] as [string, number][]).map(([folder, indent]) => (
                          <button
                            key={folder}
                            type="button"
                            aria-label={folder === "SDK Prefabs" ? "Prefabs du SDK VRChat Worlds" : folder}
                            className={`hier-row w-full ${projectFolder === folder ? "selected" : ""}`}
                            title={folder}
                            style={{ paddingLeft: indent }}
                            onClick={() => setProjectFolder(folder)}
                          >
                            <Folder size={13} className="text-cyan-300/80" /> {folder === "SDK Prefabs" ? "Prefabs" : folder}
                          </button>
                        ))}
                      </div>
                      <LayoutSeparator
                        label="Redimensionner l'arbre Project"
                        orientation="vertical"
                        direction={1}
                        value={effectiveLayout.projectTreeWidth}
                        min={EDITOR_LAYOUT_LIMITS.projectTreeWidth.min}
                        max={layoutMax("projectTreeWidth")}
                        onResize={(v) => setLayoutSize("projectTreeWidth", v)}
                        onCommit={commitLayout}
                        onReset={() => resetLayoutSize("projectTreeWidth")}
                        className="project-separator"
                        style={{ left: effectiveLayout.projectTreeWidth - 4, top: 0, bottom: 0 }}
                      />
                      <div className="project-main">
                        <div className="flex flex-wrap gap-2">
                          {(projectFolder === "Assets" || projectFolder === "Scenes") && (
                            <button
                              type="button"
                              className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                              onClick={() => log(`Asset : Assets/Scenes/${scene.name}.unity — ${scene.objects.length} GameObjects.`)}
                              onDoubleClick={() => void saveLocal()}
                            >
                              <File size={30} className="text-sky-300" />
                              <span className="text-[11px] break-all">{scene.name}.unity</span>
                            </button>
                          )}
                          {(projectFolder === "Assets" || projectFolder === "Materials") && materials.map(([name, o]) => (
                            <button
                              key={name}
                              type="button"
                              className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                              title={`Shader : ${shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).name}`}
                              onClick={() => { setSelectedId(o.id); log(`Matériau ${name}.mat — shader ${shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).name}, utilisé par ${o.name}. Règle-le dans l'Inspector > Mesh Renderer.`); }}
                            >
                              <span className="w-[30px] h-[30px] rounded-full border border-black/40" style={{ background: o.color, opacity: normalizeMaterial(o.material, o.kind).opacity }} />
                              <span className="text-[11px] break-all">{name}.mat</span>
                              <span className="text-[10px] text-[var(--dim)] break-all">{shaderSpec(normalizeMaterial(o.material, o.kind).shaderId).name}</span>
                            </button>
                          ))}
                          {(projectFolder === "Assets" || projectFolder === "Shaders")
                            && normalizeCustomShaders(scene.customShaders).map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                              title={`Shader custom ${a.name} — éditable dans le clone VS Code (Assets/Shaders/${customShaderAssetFileName(a)}), applicable dans l'Inspector > Mesh Renderer > Custom ShaderLab`}
                              onClick={() => log(`Shader custom ${a.name} — Assets/Shaders/${customShaderAssetFileName(a)}. Édite-le dans le clone VS Code (Ouvrir dans VSCode), applique-le via l'Inspector > Mesh Renderer > Shader > Custom ShaderLab > Shader du projet.`)}
                              onDoubleClick={() => openVsCode()}
                            >
                              <File size={30} className="text-orange-300" />
                              <span className="text-[11px] break-all">{customShaderAssetFileName(a)}</span>
                              <span className="text-[10px] text-[var(--dim)] break-all">{a.name}</span>
                            </button>
                          ))}
                          {projectFolder === "Shaders" && normalizeCustomShaders(scene.customShaders).length === 0 && (
                            <p className="text-[11.5px] text-[var(--dim)] px-1 py-2 max-w-[420px]">
                              Aucun shader custom dans le projet. Ouvre le clone VS Code
                              (onglet Scripts &gt; Ouvrir dans VSCode) et crée un fichier
                              Assets/Shaders/MonShader.shader : il reviendra ici,
                              applicable dans l'Inspector et exporté en .shader + .mat.
                            </p>
                          )}
                          {(projectFolder === "Assets" || projectFolder === "Prefabs") && prefabs.map((p) => (
                            <button
                              key={p.name}
                              type="button"
                              className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                              title="Double-clic : instancier dans la scène"
                              onClick={() => log(`Prefab ${p.name}.prefab — double-clic pour instancier.`)}
                              onDoubleClick={() => instantiatePrefab(p.name)}
                            >
                              <Box size={30} className="text-sky-400" />
                              <span className="text-[11px] break-all">{p.name}.prefab</span>
                            </button>
                          ))}
                          {(projectFolder === "Assets" || projectFolder === "Scripts") && (scene.scripts ?? []).map((sc) => (
                            <button
                              key={sc.id}
                              type="button"
                              className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                              title={sc.language === "typescript" ? "TypeScript converti en Udon# à l'export" : "Udon# direct, exporté tel quel"}
                              onClick={() => { setSelectedScriptId(sc.id); activateTab("scripts"); }}
                            >
                              <File size={30} className={sc.language === "typescript" ? "text-sky-300" : "text-violet-300"} />
                              <span className="text-[11px] break-all">{sc.name}.{sc.language === "typescript" ? "ts" : "cs"}</span>
                            </button>
                          ))}
                          {projectFolder !== "Packages" && projectFolder !== "VRChat SDK - Worlds" && projectFolder !== "SDK Prefabs" && (
                          <button
                            type="button"
                            className="asset-tile flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center text-[var(--dim)]"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload size={30} />
                            <span className="text-[11px]">Import .unity / .json</span>
                          </button>
                          )}
                        </div>
                        {(projectFolder === "Assets" || projectFolder === "Packages"
                          || projectFolder === "VRChat SDK - Worlds" || projectFolder === "SDK Prefabs") && (() => {
                          const q = sdkPrefabSearch.trim().toLowerCase();
                          const visible = SDK_PREFABS.filter((pf) => !q
                            || `${pf.label} ${pf.fileName} ${pf.description} ${pf.keywords}`.toLowerCase().includes(q));
                          const chosen = sdkPrefabById(selectedSdkPrefabId ?? undefined);
                          return (
                            <div className="mt-3 border-t border-[var(--border)] pt-2">
                              <div className="flex flex-wrap items-center gap-2 px-1">
                                <h3 className="text-[12px] font-semibold">
                                  Packages <span className="text-[var(--dim)]">›</span> VRChat SDK - Worlds <span className="text-[var(--dim)]">›</span> Samples <span className="text-[var(--dim)]">›</span> UdonExampleScene <span className="text-[var(--dim)]">›</span> Prefabs
                                </h3>
                                <span className="text-[11px] text-[var(--dim)]">
                                  {SDK_PREFABS.length} prefabs officiels du SDK — distincts des prefabs de ton projet (Assets/Prefabs)
                                </span>
                                <label className="sdk-search flex items-center gap-1.5 ml-auto">
                                  <Search size={13} className="text-[var(--dim)]" />
                                  <input
                                    aria-label="Rechercher un prefab SDK"
                                    className="field w-[170px]"
                                    placeholder="Rechercher (miroir, chaise…)"
                                    value={sdkPrefabSearch}
                                    onChange={(e) => setSdkPrefabSearch(e.target.value)}
                                  />
                                </label>
                              </div>
                              <div className="flex flex-wrap gap-2 mt-1">
                                {visible.map((pf) => (
                                  <div
                                    key={pf.id}
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData("application/x-sdk-prefab", pf.id);
                                      e.dataTransfer.effectAllowed = "copy";
                                    }}
                                    className={`sdk-tile flex flex-col items-center gap-1 w-[118px] p-2 rounded text-center cursor-grab ${selectedSdkPrefabId === pf.id ? "bg-[var(--sel)]/40 outline outline-1 outline-[var(--sel)]" : "hover:bg-[var(--surface2)]"}`}
                                    title={`${pf.description} Double-clic ou bouton Instancier pour poser dans la scène ; glisser-déposer sur la vue Scene accepté.`}
                                  >
                                    <button
                                      type="button"
                                      aria-label={`Prefab SDK ${pf.label} (${pf.fileName})`}
                                      className="flex flex-col items-center gap-1 w-full"
                                      onClick={() => {
                                        setSelectedSdkPrefabId(pf.id);
                                        log(`Prefab SDK ${pf.label} — ${pf.packagePath}. ${pf.description} Double-clic pour instancier.`);
                                      }}
                                      onDoubleClick={() => instantiateSdkPrefab(pf.id)}
                                    >
                                      <Box size={30} className="text-cyan-300" />
                                      <span className="text-[11px] break-all font-medium">{pf.fileName}</span>
                                      <span className="text-[10px] text-[var(--dim)] leading-tight">{pf.label}</span>
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Instancier le prefab SDK ${pf.label}`}
                                      className="btn !py-0.5 !px-2 text-[11px]"
                                      onClick={() => instantiateSdkPrefab(pf.id)}
                                    >
                                      <Plus size={11} /> Instancier
                                    </button>
                                  </div>
                                ))}
                                {visible.length === 0 && (
                                  <p className="text-[11.5px] text-[var(--dim)] px-1 py-2">
                                    Aucun prefab SDK ne correspond à « {sdkPrefabSearch} » — essaie miroir, chaise, portail, vidéo, stylo…
                                  </p>
                                )}
                              </div>
                              {chosen && (
                                <p className="text-[11.5px] text-[var(--dim)] mt-1 px-1">
                                  <strong className="text-[var(--text)]">{chosen.label}</strong> — {chosen.description}{" "}
                                  <span className="mono">{chosen.packagePath}</span>. Composants préconfigurés : {chosen.components.join(", ")}.
                                  {chosen.rootOnly ? " Racine de la hiérarchie obligatoire." : ""}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                        <p className="text-[11px] text-[var(--dim)] mt-2 px-1">
                          Assets/Scenes, Assets/Materials, Assets/Shaders et Assets/Prefabs correspondent aux dossiers du zip « Builder pour VRChat ».
                          Les prefabs SDK (Packages) ne sont pas copiés dans le zip : l'export les référence par leur chemin dans le package com.vrchat.worlds.
                        </p>
                      </div>
                    </div>
      );
      case "console": return (

                    <div className="flex-1 min-h-0 min-w-0 overflow-y-auto mono text-[12px] py-1" aria-label="Console">
                      {logs.filter((l) => logFilters[l.type]).map((l) => (
                        <div
                          key={l.id}
                          className={`px-3 py-1 border-b border-black/20 select-text break-words ${l.type === "error" ? "text-red-300 bg-red-950/30" : l.type === "warning" ? "text-amber-200 bg-amber-950/20" : "text-zinc-300"}`}
                        >
                          <span className="text-zinc-500 mr-2">{l.time}</span>{l.text}
                        </div>
                      ))}
                      {logs.length === 0 && <p className="px-3 py-2 text-[var(--dim)]">Console vide.</p>}
                    </div>
      );
      case "vrcsdk": return (
      () => {
                    const budgets = vrcBudgets(scene);
                    const issues = validateVRChat(scene, platform);
                    const errors = issues.filter((i) => i.level === "error");
                    return (
                      <div className="vrcsdk-grid">
                        <div>
                          <h3 className="font-semibold mb-1.5">Builder</h3>
                          <p className="text-[11px] text-[var(--dim)] mb-2">{UNITY_REFERENCE_LABEL}</p>
                          <div className="flex gap-1 mb-2" role="group" aria-label="Plateforme cible">
                            {(["pc", "quest"] as const).map((pf) => (
                              <button key={pf} type="button" className={`tab ${platform === pf ? "active" : ""}`} onClick={() => setPlatform(pf)}>
                                {pf === "pc" ? "PC" : "Quest (Android)"}
                              </button>
                            ))}
                          </div>
                          <button type="button" className="btn w-full justify-center mb-1.5" disabled={errors.length > 0} onClick={() => buildVRChat()}>
                            Build &amp; Test (export Unity)
                          </button>
                          <button
                            type="button"
                            className="btn btn-accent w-full justify-center"
                            disabled={errors.length > 0}
                            onClick={() => { buildVRChat(); setNotice("Zip prêt : import dans Unity (projet Worlds via Creator Companion), branche les scripts SDK, puis Build & Publish en privé d'abord — le SDK attribue le blueprint ID."); }}
                          >
                            Build &amp; Publish (guidé)
                          </button>
                          <p className="text-[11px] text-[var(--dim)] mt-2">
                            L'espace prépare une map prête à builder ; le build, l'upload et le blueprint ID
                            se font dans Unity avec le SDK Worlds — aucune publication directe depuis ici.
                          </p>
                          <label className="flex flex-col gap-1 text-[11px] text-[var(--dim)] mt-2">
                            Content Manager — Blueprint ID du projet {roomCode ? `de la room ${roomCode}` : "solo"} (wrld_…)
                            <input
                              {...FIELDS.project.blueprintId}
                              aria-label="Blueprint ID"
                              className="field mono"
                              placeholder="wrld_xxxxxxxx-… (après 1er publish)"
                              value={blueprintId}
                              onChange={(e) => setBlueprintId(e.target.value)}
                            />
                          </label>
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold mb-1.5">Validations VRChat ({platform === "pc" ? "PC" : "Quest"})</h3>
                          <ul className="space-y-1">
                            {issues.map((issue, i) => (
                              <li key={i} className={`px-2 py-1 rounded text-[12px] ${issue.level === "error" ? "bg-red-950/50 text-red-200" : "bg-amber-950/40 text-amber-100"}`}>
                                {issue.level === "error" ? "✕ " : "⚠ "}{issue.message}
                              </li>
                            ))}
                          </ul>
                          <p className="text-[11px] text-[var(--dim)] mt-2">
                            Layers VRChat : Default, Player, PlayerLocal, Pickup, MirrorReflection, Walkthrough…
                            Matrice de collision par défaut du SDK (Player ne collide pas avec PlayerLocal, etc.) — à vérifier dans Unity.
                          </p>
                        </div>
                        <div>
                          <h3 className="font-semibold mb-1.5">Budgets performance</h3>
                          <dl className="vrc-budgets">
                            <dt className="text-[var(--dim)]">Triangles (est.)</dt><dd className="mono text-right">{budgets.triangles.toLocaleString("fr-FR")}</dd>
                            <dt className="text-[var(--dim)]">Matériaux</dt><dd className="mono text-right">{budgets.materials}</dd>
                            <dt className="text-[var(--dim)]">Lumières temps réel</dt><dd className="mono text-right">{budgets.realtimeLights}</dd>
                            <dt className="text-[var(--dim)]">Audio sources</dt><dd className="mono text-right">{budgets.audioSources}</dd>
                            <dt className="text-[var(--dim)]">Pickups</dt><dd className="mono text-right">{budgets.pickups}</dd>
                            <dt className="text-[var(--dim)]">PhysBones + Colliders</dt><dd className="mono text-right">{budgets.physBones} / 1024</dd>
                            <dt className="text-[var(--dim)]">Contacts</dt><dd className="mono text-right">{budgets.contacts} / 1024</dd>
                            <dt className="text-[var(--dim)]">Object Sync</dt><dd className="mono text-right">{budgets.objectSyncs}</dd>
                            <dt className="text-[var(--dim)]">Udon Behaviours</dt><dd className="mono text-right">{budgets.udonBehaviours}</dd>
                            <dt className="text-[var(--dim)]">Canvas UI</dt><dd className="mono text-right">{budgets.canvases}</dd>
                            <dt className="text-[var(--dim)]">Éléments UI</dt><dd className="mono text-right">{budgets.uiElements}</dd>
                            <dt className="text-[var(--dim)]">Particules max</dt><dd className="mono text-right">{budgets.particles.toLocaleString("fr-FR")}</dd>
                            <dt className="text-[var(--dim)]">Rang PC (est.)</dt><dd className="text-right font-semibold">{budgets.rankPC}</dd>
                            <dt className="text-[var(--dim)]">Rang Quest (est.)</dt><dd className="text-right font-semibold">{budgets.rankQuest}</dd>
                          </dl>
                          <p className="text-[11px] text-[var(--dim)] mt-2">
                            Quest est très strict : vise ≤ 250k triangles, ≤ 30 matériaux, lumières baked.
                            Le rang réel est calculé par le SDK au build.
                          </p>
                        </div>
                      </div>
                    );
                  })(
      );
      case "scripts": return (
      () => {
                    const scripts = scene.scripts ?? [];
                    const current = scripts.find((sc) => sc.id === selectedScriptId) ?? scripts[0] ?? null;
                    const compiled = current ? compileScript(current) : null;
                    const attached = current ? scene.objects.filter((o) => o.scriptId === current.id) : [];
                    return (
                      <div className="scripts-layout">
                        <div
                          className="scripts-list"
                          style={{ width: `min(${effectiveLayout.scriptListWidth}px, 55%)` }}
                        >
                          <div className="flex gap-1 p-1.5 border-b border-[var(--border)]">
                            <button type="button" className="btn flex-1 justify-center !px-1 text-[11px]" onClick={() => createScript("typescript")}>
                              <Plus size={12} /> TypeScript
                            </button>
                            <button type="button" className="btn flex-1 justify-center !px-1 text-[11px]" onClick={() => createScript("udonsharp")}>
                              <Plus size={12} /> Udon#
                            </button>
                          </div>
                          <div className="px-1.5 pb-1.5 border-b border-[var(--border)]">
                            <button
                              type="button"
                              className="btn btn-accent w-full justify-center text-[11.5px]"
                              onClick={() => openVsCode()}
                              title={standalone
                                ? "Ouvre le clone de VS Code (Monaco) dans un nouvel onglet, avec tous les scripts du projet courant dans Assets/Scripts. Les modifications reviennent automatiquement ici."
                                : "Disponible sur le serveur auto-hébergé (production), où le clone VS Code est servi sur /vscode, même origine. Clique pour l'explication."}
                            >
                              <SquareCode size={13} /> Ouvrir dans VSCode
                            </button>
                          </div>
                          <div className="flex-1 overflow-y-auto py-1">
                            {scripts.map((sc) => {
                              const ok = compileScript(sc).ok;
                              return (
                                <button
                                  key={sc.id}
                                  type="button"
                                  aria-label={`Script ${sc.name}`}
                                  className={`hier-row w-full ${current?.id === sc.id ? "selected" : ""}`}
                                  onClick={() => { setSelectedScriptId(sc.id); setShowCompiled(false); }}
                                >
                                  <File size={13} className={sc.language === "typescript" ? "text-sky-300 flex-none" : "text-violet-300 flex-none"} />
                                  <span className="truncate flex-1 text-left mono text-[12px]">{sc.name}.{sc.language === "typescript" ? "ts" : "cs"}</span>
                                  {!ok && <span className="text-red-400 text-[11px] flex-none" title="Erreurs de compilation">✕</span>}
                                </button>
                              );
                            })}
                            {scripts.length === 0 && (
                              <p className="px-2.5 py-2 text-[11.5px] text-[var(--dim)]">
                                Aucun script. Crée un script TypeScript (converti en Udon# à l'export)
                                ou Udon# direct (exporté tel quel), puis attache-le à un objet.
                              </p>
                            )}
                          </div>
                          <p className="px-2.5 py-1.5 text-[10.5px] text-[var(--dim)] border-t border-[var(--border)]">
                            .ts → .cs UdonSharp à l'export · .cs tel quel.
                            Compilation Udon finale dans Unity.
                          </p>
                        </div>
                        <LayoutSeparator
                          label="Redimensionner la liste des scripts"
                          orientation="vertical"
                          direction={1}
                          value={effectiveLayout.scriptListWidth}
                          min={EDITOR_LAYOUT_LIMITS.scriptListWidth.min}
                          max={layoutMax("scriptListWidth")}
                          onResize={(v) => setLayoutSize("scriptListWidth", v)}
                          onCommit={commitLayout}
                          onReset={() => resetLayoutSize("scriptListWidth")}
                          className="scripts-separator"
                          style={{ left: `calc(min(${effectiveLayout.scriptListWidth}px, 55%) - 4px)`, top: 0, bottom: 0 }}
                        />
                        {current && compiled ? (
                          <div className="scripts-editor">
                            <div className="scripts-toolbar flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-[var(--border)]">
                              <input
                                aria-label="Nom du script"
                                className="script-name field mono w-44"
                                defaultValue={current.name}
                                key={current.id}
                                onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== current.name) renameScript(current.id, e.target.value); }}
                                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                              />
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--header)] text-[var(--dim)]">
                                {current.language === "typescript" ? "TypeScript → Udon#" : "Udon# direct"}
                              </span>
                              <label className="script-attach flex items-center gap-1 text-[11.5px] text-[var(--dim)]">
                                Attacher à
                                <select
                                  aria-label="Attacher le script à un objet"
                                  className="field max-w-[170px]"
                                  value={selected?.scriptId === current.id ? selected.id : ""}
                                  onChange={(e) => { if (e.target.value) { attachScript(e.target.value, current.id); setSelectedId(e.target.value); } }}
                                >
                                  <option value="">{attached.length ? `Attaché : ${attached.map((o) => o.name).join(", ")}` : "(aucun objet)"}</option>
                                  {scene.objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                                </select>
                              </label>
                              {attached.length > 0 && (
                                <button type="button" className="btn !py-0.5 !px-2 text-[11px]" onClick={() => attached.forEach((o) => attachScript(o.id, null))}>
                                  Détacher
                                </button>
                              )}
                              <span className="flex-1" />
                              <button type="button" className={`btn !py-0.5 !px-2 text-[11px] ${showCompiled ? "btn-accent" : ""}`} onClick={() => setShowCompiled(!showCompiled)}>
                                {current.language === "typescript" ? "Voir le C# généré" : "Validation"}
                              </button>
                              <button
                                type="button"
                                className="btn !py-0.5 !px-2 text-[11px] text-red-300"
                                aria-label={`Supprimer le script ${current.name}`}
                                onClick={() => deleteScript(current.id)}
                              >
                                <Trash2 size={12} /> Supprimer
                              </button>
                            </div>
                            {compiled.issues.length > 0 && (
                              <ul className="px-2 py-1 space-y-0.5 border-b border-[var(--border)] max-h-[86px] overflow-y-auto">
                                {compiled.issues.map((issue, i) => (
                                  <li key={i} className={`text-[11.5px] px-2 py-0.5 rounded ${issue.level === "error" ? "bg-red-950/50 text-red-200" : "bg-amber-950/40 text-amber-100"}`}>
                                    {issue.level === "error" ? "✕ " : "⚠ "}{issue.line ? `Ligne ${issue.line} : ` : ""}{issue.message}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {showCompiled ? (
                              <pre
                                className="compiled-code script-editor-text flex-1 min-h-0 overflow-auto bg-[#1c1f24] p-3 select-text whitespace-pre"
                                aria-label="C# généré"
                                data-syntax-highlight="udonsharp"
                              >
                                {compiled.csharp
                                  ? <HighlightedCode source={compiled.csharp} language="udonsharp" />
                                  : "Aucun C# généré : corrige les erreurs ci-dessus (jamais de C# silencieusement faux)."}
                              </pre>
                            ) : (
                              <ScriptEditor
                                key={current.id}
                                value={current.source}
                                language={current.language}
                                ariaLabel={`Source du script ${current.name}`}
                                errorLines={new Set(compiled.issues.filter((issue) => issue.line > 0).map((issue) => issue.line))}
                                onChange={(next) => updateScriptSource(current.id, next)}
                              />
                            )}
                          </div>
                        ) : (
                          <div className="flex-1 flex items-center justify-center p-4 text-center text-[12.5px] text-[var(--dim)]">
                            Crée un script TypeScript ou Udon# direct pour commencer — un template
                            Interact (changement d'état au clic en VRChat) est fourni pour chaque langage.
                          </div>
                        )}
                      </div>
                    );
                  })(
      );
      case "ai": return (
        // Cet onglet n'existe que si l'agent est activé ET le toggle
        // « Afficher le panneau IA » du menu IA est actif.
        <div key="ai-host" ref={attachAiHost} className="flex flex-1 min-h-0 min-w-0" />
      );
      case "room": return (

                    <div className="flex-1 min-h-0 min-w-0 overflow-y-auto p-3">
                      {!roomCode ? (
                        <div className="room-layout">
                          <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
                            Pseudo
                            <input {...FIELDS.pseudo} aria-label="Pseudo" className="field w-44" value={pseudo} onChange={(e) => setPseudo(e.target.value)} placeholder="Ton pseudo" />
                          </label>
                          <button type="button" className="btn btn-accent" disabled={joining} onClick={() => void enterRoom("create")}>
                            <Users size={14} /> Créer une room
                          </button>
                          {entered && <div className="w-full max-w-[560px]">{createRoomChoice}</div>}
                          <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
                            Code de la room
                            <input aria-label="Code de la room" className="field mono w-44 uppercase" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="MAP-XXXX-XXXX" />
                          </label>
                          <button type="button" className="btn" disabled={joining || !joinCode.trim()} onClick={() => void enterRoom("join")}>
                            Rejoindre
                          </button>
                          <button type="button" className="btn" onClick={reopenWelcome}>
                            Popup de démarrage
                          </button>
                          <p className="text-[11px] text-[var(--dim)] w-full">
                            1 projet par room : créer une room lui donne son propre projet (copie de ton solo ou nouveau,
                            au choix ci-dessus), rejoindre charge le projet de cette room. Ton projet solo « {scene.name} »
                            n'est jamais écrasé : il est restauré tel quel quand tu quittes la room.
                            Rooms protégées par code, mesh P2P WebRTC (max ~8 joueurs), vocal client-à-client.
                            Signalisation {relayUrl.trim()
                              ? "via ton relais WebSocket public"
                              : standalone
                                ? "via le relais /relay de ce serveur (front + back, un seul port)"
                                : "intégrée via le serveur de l'espace"}.
                          </p>
                        </div>
                      ) : (
                        <div className="room-status flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]">
                          <span className="flex items-center gap-2">
                            Code : <strong className="mono text-green-400">{roomCode}</strong>
                            <button
                              type="button"
                              className="btn !py-0.5 !px-2"
                              onClick={() => { void copyText(roomCode, `Code copié : ${roomCode}`, "Copier le code de la room"); }}
                            >
                              <Copy size={12} /> Copier
                            </button>
                            <button
                              type="button"
                              className="btn !py-0.5 !px-2"
                              title="Copie le lien d'invitation avec le code dans l'URL (?room=CODE, sans pseudo) — aussi dans le menu Multi"
                              onClick={() => { void copyRoomLink(); }}
                            >
                              <Link2 size={12} /> Copier le lien
                            </button>
                          </span>
                          <span>Signalisation : {signalingMode === "relais" ? "relais WebSocket public" : "intégrée (serveur de l'espace)"}</span>
                          <span>Joueurs : {players.length}/8</span>
                          <button type="button" className="btn" onClick={() => void toggleMic()}>
                            {micOn ? <Mic size={13} /> : <MicOff size={13} />} {micOn ? "Micro actif" : "Activer le micro"}
                          </button>
                          <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
                            <Settings size={13} /> Relais / TURN
                          </button>
                          <button type="button" className="btn" onClick={() => void leaveRoom()}>Quitter la room (restaurer mon projet solo)</button>
                          <span className="w-full text-[11.5px] text-[var(--dim)]">
                            Projet de cette room : <strong className="text-[var(--text)]">« {scene.name} »</strong> — scène, scripts,
                            Blueprint ID et prefabs propres à la room {roomCode}, sauvegardés côté serveur.
                            Ton projet solo est mis de côté intact : quitter la room le restaure tel quel,
                            et revenir dans cette room avec son code retrouvera ce projet-ci.
                          </span>
                          <span className="w-full flex flex-wrap gap-1.5">
                            {players.map((p) => (
                              <span key={p.id} className="flex items-center gap-1.5 bg-[var(--header)] px-2 py-1 rounded-full text-[11.5px]">
                                <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
                                {networkRef.current?.peerId === p.id ? `${pseudo} (toi)` : peerLabel(p.id)}
                                {p.mic ? <Mic size={11} className="text-green-400" /> : <MicOff size={11} className="text-zinc-500" />}
                                {voicePeers.has(p.id) ? <span className="text-green-400">vocal P2P</span> : <span className="text-zinc-500">vocal —</span>}
                              </span>
                            ))}
                          </span>
                        </div>
                      )}
                    </div>
      );
    }
  };

  const renderDockZone = (zone: DockZoneId): ReactNode => {
    const tabs = dock.zones[zone];
    const active = dock.active[zone];
    const visible = zone === "center" ? true
      : zone === "left" ? showHierarchy
      : zone === "right" ? showInspector : showBottom;
    const mobileKey = zone === "left" ? "hierarchy" : zone === "right" ? "inspector" : zone === "bottom" ? "bottom" : null;
    const isMobile = mobileKey !== null && isMobilePanel(mobileKey);
    const dragging = tabDrag !== null;
    // Animation swipe (desktop/tablette) : pendant la fermeture, le
    // panneau reste monté le temps de glisser hors de sa zone qui se
    // replie ; pendant l'ouverture, il glisse depuis son bord.
    const panelZone: PanelZoneId | null = zone === "center" ? null : zone;
    const anim = panelZone ? panelAnim[panelZone] : undefined;
    // Zone vide ou fermée : repliée (pas de trou, seul le petit bouton
    // détaché reste visible pour rouvrir), sauf pendant un drag où elle
    // réapparaît en bande de dépôt, et pendant le swipe de fermeture.
    if (zone !== "center" && !isMobile && !dragging && anim !== "closing" && (!visible || tabs.length === 0)) return null;
    const strip = zone !== "center" && dragging && !isMobile && anim !== "closing" && (!visible || tabs.length === 0);
    const areaClass = zone === "left" ? "area-hierarchy" : zone === "center" ? "area-scene"
      : zone === "right" ? "area-inspector" : "area-bottom";
    const dropHere = tabDrag?.dropZone === zone;
    // Taille figée du contenu pendant le swipe : le panneau glisse sans
    // se déformer pendant que la grille se replie/déplie autour de lui.
    const swipeInnerStyle: CSSProperties | undefined = !anim || zone === "center" ? undefined
      : zone === "left" ? { width: effectiveLayout.hierarchyWidth, flex: "none" }
      : zone === "right" ? { width: effectiveLayout.inspectorWidth, flex: "none", alignSelf: "flex-end" }
      : { height: effectiveLayout.bottomHeight, flex: "none" };
    return (
      <section
        // Clé namespacée : les boutons toggle de la même zone sont des
        // frères dans la grille — partager key={zone} entre la section
        // et son bouton cassait la réconciliation React (anciennes
        // sections jamais démontées, panneaux doublés/superposés,
        // bug 2026-12-27 ; le centre, sans toggle, n'était pas doublé).
        key={`dock-zone-${zone}`}
        id={zone === "center" ? undefined : `dock-panel-${zone}`}
        data-dock-zone={zone}
        data-panel-state={zone === "center" ? undefined : anim ?? (visible ? "open" : "closed")}
        aria-label={`Zone ${DOCK_ZONE_LABELS[zone]}`}
        aria-hidden={anim === "closing" || undefined}
        className={`panel ${areaClass} dock-zone ${zone === "right" ? "border-r-0" : ""} ${zone === "bottom" ? "border-t border-[var(--border)]" : ""} ${zone !== "center" && !isMobile ? "mobile-hidden" : ""} ${dropHere ? "dock-drop-target" : ""} ${strip ? "dock-strip" : ""} ${anim ? `panel-swipe panel-swipe-${zone} panel-swipe-${anim}` : ""}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-sdk-prefab")) e.preventDefault(); }}
        onDrop={(e) => {
          const id = e.dataTransfer.getData("application/x-sdk-prefab") as SdkPrefabId;
          if (id && sdkPrefabById(id)) { e.preventDefault(); instantiateSdkPrefab(id); }
        }}
      >
        {strip ? (
          <div className="dock-strip-label">Déposer ici · zone {DOCK_ZONE_LABELS[zone]}</div>
        ) : (
          <div
            className="panel-swipe-inner"
            style={swipeInnerStyle}
            onAnimationEnd={(e) => {
              // Fin du swipe : la phase se termine ici aussi (le timer
              // de setPanelVisible reste le filet si l'animation est
              // interrompue) — panneau fermé démonté, zone = bouton seul.
              if (anim && panelZone && e.target === e.currentTarget) {
                setPanelAnim((prev) => (prev[panelZone] === anim ? { ...prev, [panelZone]: undefined } : prev));
              }
            }}
          >
            <div className="panel-head" role="tablist" aria-label={`Onglets zone ${DOCK_ZONE_LABELS[zone]}`}>
              {tabs.map((tab, index) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active === tab}
                  aria-label={DOCK_TAB_LABELS[tab]}
                  data-dock-tab={tab}
                  data-zone={zone}
                  title={`${DOCK_TAB_LABELS[tab]} — glisser pour déplacer de zone (Alt+flèches au clavier)`}
                  className={`tab dock-tab ${active === tab ? "active" : ""} ${tabDrag?.tab === tab ? "dock-dragging" : ""} ${dropHere && tabDrag.dropIndex === index ? "dock-drop-before" : ""} ${dropHere && tabDrag.dropIndex === tabs.length && index === tabs.length - 1 ? "dock-drop-after" : ""}`}
                  onPointerDown={(e) => onTabPointerDown(tab, zone, e)}
                  onPointerMove={onTabPointerMove}
                  onPointerUp={onTabPointerUp}
                  onPointerCancel={onTabPointerCancel}
                  onKeyDown={(e) => onTabKeyDown(tab, zone, e)}
                  onClick={() => {
                    if (Date.now() - suppressTabClickRef.current < 250) return;
                    activateTab(tab);
                  }}
                >
                  {dockTabLabel(tab)}
                </button>
              ))}
              <span className="flex-1" />
              {active === "hierarchy" && (
                <button type="button" aria-label="Create GameObject" title="Create" className="tool-btn" onClick={(e) => { e.stopPropagation(); setContextMenu({ x: e.clientX, y: e.clientY + 16, id: selectedId }); }}>
                  <Plus size={14} />
                </button>
              )}
              {active === "console" && (
                <>
                  <button type="button" className="btn !py-0.5 !px-2 text-[11px]" onClick={() => setLogs([])}>Clear</button>
                  {(["log", "warning", "error"] as LogType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-label={`Filtrer ${t}`}
                      className={`tab ${logFilters[t] ? "active" : ""}`}
                      onClick={() => setLogFilters({ ...logFilters, [t]: !logFilters[t] })}
                    >
                      {t === "log" ? "Log" : t === "warning" ? "Warning" : "Error"} {logCounts[t]}
                    </button>
                  ))}
                </>
              )}
            </div>
            {/* key par onglet : force le remontage au changement d'onglet,
                sinon React réutilise le nœud DOM et les nœuds hôtes
                déplacés impérativement (chat IA, canvas 3D) resteraient
                en surimpression dans le nouvel onglet. */}
            {active ? (
              <div key={active} className="dock-content" data-tab-content={active}>{renderTabContent(active)}</div>
            ) : (
              <div className="flex-1 min-h-0 flex items-center justify-center p-6 text-center">
                <p className="text-xs text-[var(--dim)]">Zone {DOCK_ZONE_LABELS[zone]} vide — glisse un onglet ici pour l'y ancrer.</p>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  // Petit bouton détaché de fermeture/ouverture d'un panneau
  // (desktop/tablette uniquement : la grille n'existe pas sur
  // téléphone). Vertical pour gauche/droite, horizontal pour le bas,
  // séparé du panneau de 6 px quand il est ouvert, collé au bord de
  // l'écran quand il est fermé — toujours visible pour rouvrir, et il
  // suit le bord pendant le swipe. Masqué pendant un drag d'onglet
  // (les bandes de dépôt doivent rester atteignables) et si la zone est
  // vide (aucun panneau à fermer/rouvrir).
  const renderPanelToggle = (zone: PanelZoneId): ReactNode => {
    if (tabDrag || dock.zones[zone].length === 0) return null;
    const open = panels[zone];
    const active = dock.active[zone];
    const panelName = active ? DOCK_TAB_LABELS[active] : `zone ${DOCK_ZONE_LABELS[zone]}`;
    const label = `${open ? "Fermer" : "Ouvrir"} le panneau ${DOCK_ZONE_LABELS[zone]} (${panelName})`;
    const bottomPx = showBottom && dock.zones.bottom.length > 0 ? effectiveLayout.bottomHeight : 0;
    const style: CSSProperties = zone === "left"
      ? {
          left: (open ? effectiveLayout.hierarchyWidth : 0) + 6,
          top: `calc((100% - ${bottomPx}px) / 2)`,
          transform: "translateY(-50%)",
        }
      : zone === "right"
        ? {
            right: (open ? effectiveLayout.inspectorWidth : 0) + 6,
            top: `calc((100% - ${bottomPx}px) / 2)`,
            transform: "translateY(-50%)",
          }
        : {
            left: "50%",
            bottom: (open ? effectiveLayout.bottomHeight : 0) + 6,
            transform: "translateX(-50%)",
          };
    const icon = zone === "left"
      ? (open ? <ChevronLeft size={15} /> : <ChevronRight size={15} />)
      : zone === "right"
        ? (open ? <ChevronRight size={15} /> : <ChevronLeft size={15} />)
        : (open ? <ChevronDown size={15} /> : <ChevronUp size={15} />);
    return (
      <button
        // Voir renderDockZone : jamais la même clé que la section de
        // la zone (frères dans la grille), sinon panneaux doublés.
        key={`panel-toggle-${zone}`}
        type="button"
        data-panel-toggle={zone}
        aria-label={label}
        aria-expanded={open}
        aria-controls={`dock-panel-${zone}`}
        title={`${label} — disposition locale à ton navigateur, non synchronisée`}
        className={`panel-toggle panel-toggle-${zone}`}
        style={style}
        onClick={(e) => { e.stopPropagation(); setPanelVisible(zone, !open); }}
      >
        {icon}
      </button>
    );
  };

  const aiHost = aiHostRef.current;
  // Frame custom = vraie barre de titre SÉPARÉE au-dessus de la barre
  // de menus (inchangée en dessous) : logo, titre de l'app, projet/room,
  // drag, boutons système composés. Règle de Nicolas : « Tant qu'on ne
  // cache pas la frame, n'affiche pas la custom topbar » — affichée
  // uniquement frame système cachée (overlayVisible, fixe sur la zone
  // titlebar-area + spacer) ; PWA installée sans overlay : absente
  // (bandeau chevron) ; onglet : absente, sauf aperçu explicite (rect
  // simulé façon Windows, 138 px réservés à droite). Téléphone : jamais.
  const showTitlebar = shouldShowCustomTitlebar({
    overlayVisible: pwa.state.overlayVisible, preview: framePreview, isPhone,
  });
  const titlebarOverlay = showTitlebar;
  const titlebar = titlebarOverlay
    ? titlebarInsets(
        pwa.state.overlayVisible
          ? pwa.state.titlebarRect
          : { x: 0, y: 0, width: Math.max(0, window.innerWidth - 138), height: 33 },
        window.innerWidth,
      )
    : null;
  // Haut de la barre de menus (pour les dropdowns fixed) : sous la
  // barre de titre maison quand elle est affichée (spacer overlay/aperçu).
  const menuBarTop = titlebar ? titlebar.spacerHeight : 0;
  // Pourcentage du loader uniquement quand les octets traités sont
  // connus (lecture/extraction) ; sinon phase indéterminée, sans faux %.
  const mapLoadPercent = mapLoad && mapLoad.totalBytes > 0
    ? Math.min(100, Math.floor(mapLoad.doneBytes / mapLoad.totalBytes * 100))
    : null;
  // Bandeau réimport (ADR-0045) : projet importé par un importeur plus
  // ancien (ou avant l'estampillage), fermeture mémorisée par projet +
  // version courante. Zip conservé correspondant = réimport en un
  // clic ; sinon bouton qui ouvre le sélecteur de zip. Téléphone
  // spectateur : bandeau visible, réimport sur tablette/PC.
  const importStatus = sceneImportStatus(scene);
  const hasStoredZipForScene = storedZipMatchesProject(storedSourceZip, {
    name: scene.name, importFileName: scene.importMeta?.fileName,
  });
  const showReimportBanner = importStatus.kind === "outdated"
    && playState === "edit"
    && reimportDismissedFor !== scene.name
    && !readOutdatedImportDismissed(window.localStorage, scene.name);
  const mapLoadPhaseLabel = mapLoad ? {
    lecture: "Lecture",
    extraction: "Extraction",
    analyse: "Analyse",
    construction: "Construction de la scène",
    "sauvegarde-locale": "Sauvegarde locale",
    "envoi-room": "Envoi room",
    "reception-room": "Récupération room",
    "restauration-locale": "Restauration locale",
  }[mapLoad.phase] : "";
  return (
    <div className="flex flex-col h-dvh-safe bg-[var(--bg)] overflow-hidden select-none" onClick={() => { setOpenMenu(null); setContextMenu(null); setCompMenu(null); }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".unity,.json"
        className="hidden"
        aria-label="Importer une scène"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importFile(file);
          e.target.value = "";
        }}
      />

      <input
        ref={projectZipInputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        className="hidden"
        aria-label="Ouvrir un projet VRChat (zip)"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void openProjectZipFile(file);
          e.target.value = "";
        }}
      />

      {/* Téléphone : barre minimale (Édition spectateur / Play, room,
          micro, Help) — aucun menu d'édition, aucun panneau.
          Tablette/PC : barre de menus + barre d'outils Unity complètes. */}
      {isPhone ? (
        <div className="flex items-center gap-2 px-2 h-[48px] bg-[var(--header)] border-b border-[var(--border)] flex-none relative z-50">
          <div className="flex items-center rounded-full bg-[var(--surface)] border border-[var(--border)] p-0.5" role="group" aria-label="Mode Édition ou Play">
            <button
              type="button"
              aria-label="Mode Édition (spectateur)"
              aria-pressed={playState === "edit"}
              className={`px-3 py-1.5 rounded-full text-[12.5px] font-medium ${playState === "edit" ? "bg-[var(--sel)] text-white" : "text-[var(--dim)]"}`}
              onClick={() => { if (playState !== "edit") togglePlay(); }}
            >
              Édition
            </button>
            <button
              type="button"
              aria-label="Mode Play"
              aria-pressed={playState !== "edit"}
              className={`px-3 py-1.5 rounded-full text-[12.5px] font-medium flex items-center gap-1 ${playState !== "edit" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}
              onClick={() => { if (playState === "edit") togglePlay(); }}
            >
              <Play size={13} /> Play
            </button>
          </div>
          <span className="flex-1 min-w-0 truncate text-[11.5px] text-[var(--dim)]">
            {roomCode
              ? <span className="mono text-green-400">Room {roomCode} · {players.length}/8</span>
              : <span>Solo · <span className="text-[var(--text)]">{scene.name}</span></span>}
            {playState === "edit" && <span className="block text-[10.5px] truncate">Spectateur</span>}
          </span>
          {roomCode ? (
            <>
              <button
                type="button"
                aria-label="Copier le lien de la room"
                title="Copier le lien d'invitation (?room=CODE, sans pseudo)"
                className="tool-btn !w-9 !h-9 flex-none"
                onClick={() => { void copyRoomLink(); }}
              >
                <Link2 size={16} />
              </button>
              <button
                type="button"
                aria-label={micOn ? "Couper le micro" : "Activer le micro"}
                title="Canal vocal P2P"
                className={`tool-btn !w-9 !h-9 flex-none ${micOn ? "active" : ""}`}
                onClick={() => void toggleMic()}
              >
                {micOn ? <Mic size={16} /> : <MicOff size={16} />}
              </button>
              <button
                type="button"
                aria-label="Quitter la room"
                title="Quitter la room (restaurer mon projet solo)"
                className="tool-btn !w-9 !h-9 flex-none"
                onClick={() => void leaveRoom()}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <button type="button" className="btn flex-none !py-1.5 !px-2" onClick={reopenWelcome}>
              <Users size={14} /> Rejoindre
            </button>
          )}
          <button
            type="button"
            aria-label="Help"
            title="Help — documentation"
            className="tool-btn !w-9 !h-9 flex-none"
            onClick={() => setHelpOpen(true)}
          >
            <HelpCircle size={18} />
          </button>
        </div>
      ) : (
      <>
      {/* Frame custom : barre de titre maison SÉPARÉE (logo, titre de
          l'app, projet/room), au-dessus de la barre de menus qui reste
          inchangée en dessous. Affichée uniquement frame système
          cachée (overlay actif) ou aperçu explicite : fixe sur la
          zone titlebar-area + spacer dans le flux. Installée sans
          overlay : pas de custom topbar (bandeau chevron). */}
      {showTitlebar && titlebar && (
        <div aria-hidden="true" data-pwa-titlebar-spacer="" className="flex-none" style={{ height: titlebar.spacerHeight }} />
      )}
      {showTitlebar && (
        <div
          data-pwa-titlebar={pwa.state.overlayVisible ? "overlay" : "preview"}
          className={`pwa-titlebar flex items-center gap-2 flex-none relative z-50 overflow-hidden ${titlebar ? "pwa-titlebar-overlay" : ""}`}
          style={titlebar ? {
            height: titlebar.height,
            top: titlebar.top,
            paddingLeft: titlebar.paddingLeft,
            paddingRight: titlebar.paddingRight,
          } : undefined}
          title="Barre de titre — glisse une zone vide pour déplacer la fenêtre, double-clic pour agrandir/restaurer"
          role="banner"
          aria-label="Barre de titre de l'application"
        >
          <img
            src={logoUrl}
            alt=""
            width={30}
            height={30}
            className="flex-none w-[30px] h-[30px] object-cover rounded-[4px] select-none"
            draggable={false}
          />
          <span className="flex-none leading-tight select-none min-w-0">
            <span className="block text-[13.5px] font-semibold text-[var(--text)] truncate">
              Éditeur de map Unity WebXR VRChat
            </span>
            <span className="hidden sm:block text-[10.5px] text-[var(--dim)] truncate">
              Map VRChat — maps compatibles VRChat, en solo ou en room · v{APP_VERSION}
            </span>
          </span>
          <span className="flex-1 min-w-0" aria-hidden="true" />
          {framePreview && !pwa.state.installed && (
            <>
              <span className="flex-none rounded-full border border-[var(--accent)] text-[var(--accent)] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide pwa-no-drag">
                Aperçu frame custom
              </span>
              <button
                type="button"
                className="btn !py-1 !px-2.5 flex-none pwa-no-drag"
                aria-label="Quitter l'aperçu de la frame custom"
                onClick={(e) => { e.stopPropagation(); toggleFramePreview(); }}
              >
                Quitter l'aperçu
              </button>
            </>
          )}
          <span className="hidden md:flex items-center gap-2 text-[12px] text-[var(--dim)] flex-none min-w-0 pwa-no-drag">
            <strong className="text-[var(--text)] text-[13px] truncate">{scene.name}</strong>
            {roomCode
              ? <span className="mono text-green-400">Room {roomCode} · {players.length}/8</span>
              : <span className="mono text-[var(--cyan)]">Solo local</span>}
            <span className="mono hidden lg:inline">{scene.name}.unity</span>
          </span>
        </div>
      )}

      {/* Barre de menus Unity (sans logo : il est dans la barre de
          titre custom), sous la barre de titre maison
          quand elle est affichée. Dropdown en position fixed : la barre
          défile horizontalement sur mobile (overflow-x-auto), ce qui
          clipperait un dropdown absolute. */}
      <div
        className="flex items-center gap-0.5 px-2 h-[30px] bg-[var(--header)] border-b border-[var(--border)] flex-none relative z-50 overflow-x-auto md:overflow-visible"
        onScroll={() => setOpenMenu(null)}
      >
        {Object.keys(menus).map((name) => (
          <div key={name} className="flex-none" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={openMenu === name}
              className={`px-1.5 sm:px-2.5 py-1 text-[12px] sm:text-[12.5px] rounded-sm ${openMenu === name ? "bg-[var(--sel)] text-white" : "text-[var(--text)] hover:bg-[var(--surface2)]"}`}
              onClick={(e) => {
                setMenuPos(e.currentTarget.getBoundingClientRect().left);
                // Le survol vient de basculer vers ce menu : le clic qui suit
                // confirme l'ouverture au lieu de refermer aussitôt.
                const hover = menuHoverSwitch.current;
                if (hover && hover.name === name && Date.now() - hover.at < 600) {
                  menuHoverSwitch.current = null;
                  setOpenMenu(name);
                  return;
                }
                setOpenMenu(openMenu === name ? null : name);
              }}
              onMouseEnter={(e) => {
                if (openMenu && openMenu !== name) {
                  menuHoverSwitch.current = { name, at: Date.now() };
                  setMenuPos(e.currentTarget.getBoundingClientRect().left);
                  setOpenMenu(name);
                }
              }}
            >
              {name}
            </button>
            {openMenu === name && (
              <div
                className="fixed top-[30px] z-[60] bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm pwa-no-drag"
                style={{ left: Math.max(0, Math.min(menuPos, window.innerWidth - 252)), top: menuBarTop + 30 }}
                role="menu"
                aria-label={`Menu ${name}`}
              >
                <MenuList items={menus[name] ?? []} close={() => setOpenMenu(null)} />
              </div>
            )}
          </div>
        ))}
        <span className="ml-auto hidden md:flex items-center gap-2 text-[11.5px] text-[var(--dim)] flex-none min-w-0">
          <span className="truncate">Projet : <strong className="text-[var(--text)]">{scene.name}</strong></span>
          {roomCode
            ? <span className="mono text-green-400">Room {roomCode} · {players.length}/8</span>
            : <span className="mono text-[var(--cyan)]">Solo local</span>}
          <span className="mono">{scene.name}.unity</span>
        </span>
      </div>

      {/* Barre d'outils Unity */}
      <div className="flex items-center gap-1 px-2 h-[38px] bg-[var(--surface)] border-b border-[var(--border)] flex-none relative z-40 overflow-x-auto">
        {toolButtons.map((b) => (
          <button
            key={b.tool}
            type="button"
            aria-label={b.label}
            title={b.label}
            className={`tool-btn ${tool === b.tool ? "active" : ""}`}
            onClick={() => setTool(b.tool)}
          >
            {b.icon}
          </button>
        ))}
        <div className="w-px h-5 bg-[var(--border)] mx-1 flex-none" />
        <button type="button" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)" className="tool-btn" disabled={undoStack.current.length === 0} onClick={undo}><Undo2 size={15} /></button>
        <button type="button" aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)" className="tool-btn" disabled={redoStack.current.length === 0} onClick={redo}><Redo2 size={15} /></button>
        <button type="button" aria-label="Save (Ctrl+S)" title="Save (Ctrl+S)" className="tool-btn" onClick={() => void saveLocal()}><Save size={15} /></button>
        <div className="w-px h-5 bg-[var(--border)] mx-1 flex-none" />
        <button
          type="button"
          aria-label="Snap to Grid"
          title="Snap to Grid (incrément de grille)"
          className={`tool-btn ${snapOn ? "active" : ""}`}
          onClick={() => setSnapOn(!snapOn)}
        >
          <Magnet size={15} />
        </button>
        <select aria-label="Incrément de snap" className="field mono hidden sm:block" value={snapInc} onChange={(e) => setSnapInc(Number(e.target.value))}>
          {[0.1, 0.25, 0.5, 1].map((v) => <option key={v} value={v}>{v} m</option>)}
        </select>

        {/* Play / Pause / Step centrés, comme Unity */}
        <div className={`flex items-center gap-0.5 mx-auto rounded-sm px-1 py-0.5 flex-none ${playState !== "edit" ? "bg-[#31435c]" : "bg-[var(--header)]"}`}>
          <button type="button" aria-label={playState === "edit" ? "Play" : "Stop"} title="Play / Stop" className={`tool-btn ${playState !== "edit" ? "active" : ""}`} onClick={togglePlay}>
            {playState === "edit" ? <Play size={16} /> : <X size={16} />}
          </button>
          <button type="button" aria-label="Pause" title="Pause" className={`tool-btn ${playState === "paused" ? "active" : ""}`} disabled={playState === "edit"} onClick={togglePause}>
            <Pause size={15} />
          </button>
          <button type="button" aria-label="Step" title="Step (une frame)" className="tool-btn" disabled={playState === "edit"} onClick={stepOnce}>
            <StepForward size={15} />
          </button>
        </div>

        <button
          type="button"
          className="btn flex-none"
          title={vrBlocked ? "VR immersive bloquée dans cette fenêtre intégrée : voir comment l'ouvrir en plein écran" : "Entrer en VR (WebXR immersive-vr, manettes Quest : gâchette sélectionne, grip saisit, sticks déplacent)"}
          onClick={() => void enterVR()}
        >
          <Headset size={14} /> <span className="hidden sm:inline">Entrer en VR</span>
        </button>
        <button
          type="button"
          aria-label={micOn ? "Couper le micro" : "Activer le micro"}
          title="Canal vocal P2P"
          className={`tool-btn flex-none ${micOn ? "active" : ""}`}
          onClick={() => void toggleMic()}
        >
          {micOn ? <Mic size={15} /> : <MicOff size={15} />}
        </button>
        <button type="button" className="btn btn-accent flex-none" onClick={() => buildVRChat()}>
          <Download size={14} /> <span className="hidden sm:inline">Builder pour VRChat</span><span className="sm:hidden">Build</span>
        </button>
      </div>
      </>
      )}

      {notice && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-[#3d2f16] text-amber-200 text-xs flex-none" role="status">
          <span className="flex-1">{notice}</span>
          <button type="button" aria-label="Fermer le message" onClick={() => setNotice("")}><X size={13} /></button>
        </div>
      )}

      {/* Échec de sauvegarde serveur : projet gardé ouvert + copie locale
          IndexedDB, réessai explicite — jamais de projet perdu (ADR-0036). */}
      {saveFailure && (
        <div
          className="flex flex-wrap items-center gap-2 px-3 py-1.5 bg-[#4a1f1f] text-red-100 text-xs flex-none"
          role="alert"
        >
          <span className="flex-1 min-w-[220px]">
            Sauvegarde serveur impossible pour « {saveFailure.projectName} »
            ({saveFailure.context === "room" ? `room ${saveFailure.roomCode}` : "projet solo"}) :
            le projet reste ouvert et une copie locale est gardée dans ce navigateur.
            Détail brut : {saveFailure.error}
          </span>
          <button
            type="button"
            className="btn"
            disabled={saveFailure.retrying}
            onClick={() => void retryFailedSave()}
          >
            {saveFailure.retrying ? "Nouvel essai…" : "Réessayer la sauvegarde"}
          </button>
          <button type="button" className="btn" onClick={() => void restoreSaveBackup()}>
            Restaurer la copie locale
          </button>
          <button type="button" className="btn" onClick={dismissSaveFailure}>
            Ignorer
          </button>
        </div>
      )}

      {/* PWA installée mais frame custom pas encore activée : Chromium
          ouvre la fenêtre avec la barre de titre normale tant que
          l'utilisateur n'a pas cliqué le chevron ▾ > « Masquer la barre
          de titre » (choix mémorisé par app). Bandeau non intrusif,
          fermable (mémorisé localement), réaffichable via Help. */}
      {shouldShowFrameCustomHint({ frameCustom: pwa.state.frameCustom, dismissed: frameHintDismissed, isPhone }) && (
        <div
          className="flex items-center gap-2 px-3 py-1.5 bg-[#17304a] text-sky-100 text-xs flex-none"
          role="status"
          data-frame-custom-hint="available"
        >
          <span
            aria-hidden="true"
            className="flex-none inline-flex items-center justify-center w-6 h-6 rounded-sm border border-sky-300/50 bg-sky-950/60 text-sky-200"
            title="Le chevron à chercher en haut à droite de la fenêtre"
          >
            <ChevronDown size={15} />
          </span>
          <span className="flex-1 min-w-0">{FRAME_CUSTOM_HINT_TEXT}</span>
          <button
            type="button"
            className="flex-none underline"
            aria-label="Guide pas à pas d'activation de la frame custom"
            onClick={() => { openDocumentation("pwa-installation"); }}
          >
            Guide pas à pas
          </button>
          <button
            type="button"
            className="btn !py-1 !px-2.5 flex-none"
            aria-label="J'ai compris, masquer l'aide frame custom"
            onClick={dismissFrameHint}
          >
            J'ai compris
          </button>
          <button
            type="button"
            className="flex-none"
            aria-label="Fermer l'aide frame custom"
            onClick={dismissFrameHint}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* PWA : nouvelle version détectée par le service worker —
          rechargement proposé, jamais imposé en pleine édition. */}
      {pwa.state.updateAvailable && !pwaUpdateDismissed && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-[#17351f] text-emerald-200 text-xs flex-none" role="status">
          <span className="flex-1">Nouvelle version de l'application disponible (tu es en v{APP_VERSION}). Recharger purgera les caches pour ne pas garder l'ancien bundle.</span>
          <button
            type="button"
            className="btn !py-1 !px-2.5 flex-none"
            aria-label="Nouvelle version : purger les caches et recharger"
            onClick={() => pwa.applyUpdate()}
          >
            Nouvelle version, recharger
          </button>
          <button
            type="button"
            className="flex-none underline"
            aria-label="Reporter la mise à jour"
            onClick={() => setPwaUpdateDismissed(true)}
          >
            Plus tard
          </button>
        </div>
      )}

      {/* Import amélioré depuis l'import de ce projet (ADR-0045) :
          les correctifs d'importeur ne s'appliquent qu'en réimportant
          le zip, rouvrir le projet solo/room ne change rien. */}
      {showReimportBanner && importStatus.kind === "outdated" && (
        <div
          className="flex flex-wrap items-center gap-2 px-3 py-1.5 bg-[#3d2f16] text-amber-100 text-xs flex-none"
          role="alert"
          data-reimport-banner=""
        >
          <span className="flex-1 min-w-[220px]">
            {outdatedImportMessage(scene.name, importStatus, hasStoredZipForScene)}
            {isPhone && " Sur téléphone spectateur, fais le réimport depuis une tablette ou un PC."}
          </span>
          {!isPhone && (hasStoredZipForScene ? (
            <button
              type="button"
              className="btn btn-accent !py-1 !px-2.5 flex-none"
              aria-label="Réimporter le zip conservé avec le nouvel importeur"
              disabled={reimportingStoredZip}
              onClick={() => {
                void reimportStoredZip().catch((err: unknown) => {
                  const msg = err instanceof Error ? err.message : String(err);
                  setNotice(msg);
                  log(`Réimport du zip conservé refusé : ${msg} Projet courant intact.`, "error");
                });
              }}
            >
              {reimportingStoredZip ? "Réimport en cours…" : "Réimporter le zip conservé (1 clic)"}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-accent !py-1 !px-2.5 flex-none"
              aria-label="Réimporter mon zip avec le nouvel importeur"
              onClick={() => projectZipInputRef.current?.click()}
            >
              Réimporter mon zip…
            </button>
          ))}
          <button
            type="button"
            className="flex-none underline"
            aria-label="Ignorer le réimport pour ce projet"
            onClick={() => {
              writeOutdatedImportDismissed(window.localStorage, scene.name);
              setReimportDismissedFor(scene.name);
            }}
          >
            Ignorer
          </button>
        </div>
      )}

      {/* Téléphone : vue 3D plein écran seule (spectateur en édition,
          Play tactile) — aucun panneau Hierarchy/Inspector/Project/
          Console, aucune barre de statut d'édition. */}
      {isPhone ? (
        <div className="relative flex-1 min-h-0 flex flex-col" aria-label="Vue 3D téléphone spectateur">
          {renderViewportContent(viewportTab)}
          {playState !== "edit" && (
            <>
              <PhoneJoystick onMove={(x, z) => editorRef.current?.setTouchMove(x, z)} />
              <button
                type="button"
                aria-label="Sauter"
                className="absolute right-3 bottom-14 z-20 w-14 h-14 rounded-full bg-black/40 border border-white/25 text-white text-[11px] font-medium touch-none active:bg-[var(--sel)]"
                onPointerDown={(e) => { e.preventDefault(); editorRef.current?.touchJump(); }}
              >
                Saut
              </button>
            </>
          )}
        </div>
      ) : (
      <>
      {/* Grille Unity — tailles locales redimensionnables et docking des
          onglets (layout.ts), jamais synchronisés avec les autres
          créateurs d'une room. Zone vide/masquée = repliée, sauf pendant
          un drag où elle réapparaît en bande de dépôt. */}
      <div
        ref={gridRef}
        className={`unity-grid flex-1 min-h-0 ${panelAnim.left || panelAnim.right || panelAnim.bottom ? "panel-animating" : ""}`}
        style={{
          "--hierarchy-width": `${effectiveLayout.hierarchyWidth}px`,
          "--inspector-width": `${effectiveLayout.inspectorWidth}px`,
          "--bottom-height": `${effectiveLayout.bottomHeight}px`,
          "--mobile-panel-height": `${effectiveLayout.mobilePanelHeight}dvh`,
          "--dock-left": showHierarchy && dock.zones.left.length > 0
            ? `${effectiveLayout.hierarchyWidth}px` : tabDrag ? "56px" : "0px",
          "--dock-right": showInspector && dock.zones.right.length > 0
            ? `${effectiveLayout.inspectorWidth}px` : tabDrag ? "56px" : "0px",
          "--dock-bottom": showBottom && dock.zones.bottom.length > 0
            ? `${effectiveLayout.bottomHeight}px` : tabDrag ? "44px" : "0px",
        } as CSSProperties}
      >
        {showHierarchy && !panelAnim.left && dock.zones.left.length > 0 && (
          <LayoutSeparator
            key="sep-left"
            label="Redimensionner la zone gauche"
            orientation="vertical"
            direction={1}
            value={effectiveLayout.hierarchyWidth}
            min={EDITOR_LAYOUT_LIMITS.hierarchyWidth.min}
            max={layoutMax("hierarchyWidth")}
            onResize={(v) => setLayoutSize("hierarchyWidth", v)}
            onCommit={commitLayout}
            onReset={() => resetLayoutSize("hierarchyWidth")}
            className="layout-separator-desktop"
            style={{
              left: effectiveLayout.hierarchyWidth - 4,
              top: 0,
              height: showBottom && dock.zones.bottom.length > 0 ? `calc(100% - ${effectiveLayout.bottomHeight}px)` : "100%",
            }}
          />
        )}
        {showInspector && !panelAnim.right && dock.zones.right.length > 0 && (
          <LayoutSeparator
            key="sep-right"
            label="Redimensionner la zone droite"
            orientation="vertical"
            direction={-1}
            value={effectiveLayout.inspectorWidth}
            min={EDITOR_LAYOUT_LIMITS.inspectorWidth.min}
            max={layoutMax("inspectorWidth")}
            onResize={(v) => setLayoutSize("inspectorWidth", v)}
            onCommit={commitLayout}
            onReset={() => resetLayoutSize("inspectorWidth")}
            className="layout-separator-desktop"
            style={{
              right: effectiveLayout.inspectorWidth - 4,
              top: 0,
              height: showBottom && dock.zones.bottom.length > 0 ? `calc(100% - ${effectiveLayout.bottomHeight}px)` : "100%",
            }}
          />
        )}
        {showBottom && !panelAnim.bottom && dock.zones.bottom.length > 0 && (
          <LayoutSeparator
            key="sep-bottom"
            label="Redimensionner la zone du bas"
            orientation="horizontal"
            direction={-1}
            value={effectiveLayout.bottomHeight}
            min={EDITOR_LAYOUT_LIMITS.bottomHeight.min}
            max={layoutMax("bottomHeight")}
            onResize={(v) => setLayoutSize("bottomHeight", v)}
            onCommit={commitLayout}
            onReset={() => resetLayoutSize("bottomHeight")}
            className="layout-separator-desktop"
            style={{ left: 0, right: 0, bottom: effectiveLayout.bottomHeight - 4 }}
          />
        )}
        {mobilePanel !== "none" && (
          <LayoutSeparator
            key="sep-mobile"
            label="Redimensionner le panneau mobile"
            orientation="horizontal"
            direction={-1}
            value={effectiveLayout.mobilePanelHeight}
            min={EDITOR_LAYOUT_LIMITS.mobilePanelHeight.min}
            max={EDITOR_LAYOUT_LIMITS.mobilePanelHeight.max}
            scale={typeof window !== "undefined" && window.innerHeight > 0 ? 100 / window.innerHeight : 0.15}
            keyboardStep={2}
            onResize={(v) => setLayoutSize("mobilePanelHeight", v)}
            onCommit={commitLayout}
            onReset={() => resetLayoutSize("mobilePanelHeight")}
            className="layout-separator-mobile"
            style={{
              position: "fixed",
              left: 0,
              right: 0,
              bottom: `calc(${effectiveLayout.mobilePanelHeight}dvh - 4px)`,
              zIndex: 46,
            }}
          />
        )}
        {/* Zones dockables façon Unity : onglets déplaçables en
            drag & drop de zone en zone, disposition strictement locale. */}
        {renderDockZone("left")}
        {renderDockZone("center")}
        {renderDockZone("right")}
        {renderDockZone("bottom")}
        {/* Boutons détachés fermer/rouvrir (swipe), desktop/tablette. */}
        {renderPanelToggle("left")}
        {renderPanelToggle("right")}
        {renderPanelToggle("bottom")}
        {tabDrag && (
          <div
            className="dock-ghost"
            style={{ left: tabDrag.x + 12, top: tabDrag.y + 14 }}
            aria-hidden="true"
          >
            {DOCK_TAB_LABELS[tabDrag.tab]}
          </div>
        )}
      </div>

      {/* Barre de statut + navigation mobile */}
      <div className="flex items-center gap-3 px-3 h-[26px] bg-[var(--header)] border-t border-[var(--border)] text-[11.5px] text-[var(--dim)] flex-none pb-safe">
        <span className="truncate max-w-[46vw] sm:max-w-none" title={roomCode ? `Projet propre à la room ${roomCode} — ton enregistrement solo local est mis de côté intact` : "Projet solo local (IndexedDB de ce navigateur, aucun envoi serveur)"}>
          Projet : <strong className="text-[var(--text)]">{scene.name}</strong>{" · "}
          {roomCode ? <span className="mono text-green-400">Room {roomCode}</span> : <span className="mono text-[var(--cyan)]">Solo local</span>}
        </span>
        <span className="hidden sm:inline">{selected ? `Sélection : ${selected.name} (${kindLabel(selected.kind)})` : "Aucune sélection"}</span>
        <span className="hidden md:inline">{scene.objects.length} GameObjects</span>
        <span className="mono hidden sm:inline" title={APP_VERSION_LABEL}>v{APP_VERSION} · importeur v{IMPORTER_VERSION}</span>
        <span className="hidden xl:inline" title="Version de référence du projet (supportée par VRChat / Creator Companion)">{UNITY_REFERENCE_LABEL}</span>
        <span className="hidden lg:inline">
          {roomCode
            ? `Multi : room ${roomCode} · ${signalingMode === "relais" ? "relais WS" : "signalisation intégrée"} · mesh P2P max 8 · solo mis de côté intact`
            : "Solo local — aucun envoi serveur ; crée une room en copiant ce projet pour l'envoyer, ou rejoins-en une (ton local reste intact)"}
        </span>
        <span className="flex-1" />
        <span className="flex md:hidden gap-1">
          {([["hierarchy", "Hierarchy"], ["inspector", "Inspector"], ["bottom", "Project"]] as const).map(([panel, label]) => (
            <button
              key={panel}
              type="button"
              className={`tab ${mobilePanel === panel ? "active" : ""}`}
              onClick={() => setMobilePanel(mobilePanel === panel ? "none" : panel)}
            >
              {label}
            </button>
          ))}
        </span>
        <button type="button" className="hover:text-white hidden sm:inline" onClick={() => setHelpOpen(true)}>Aide / raccourcis</button>
      </div>
      </>
      )}

      {/* Menu contextuel Hierarchy (tablette/PC uniquement) */}
      {!isPhone && contextMenu && (
        <div
          className="fixed z-[60] bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm"
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 260), top: Math.min(contextMenu.y, window.innerHeight - 420) }}
          onClick={(e) => e.stopPropagation()}
        >
          <MenuList items={hierarchyContextItems(contextMenu.id)} close={() => setContextMenu(null)} />
        </div>
      )}

      {/* Repli copie manuelle (presse-papiers refusé) : lien/code affiché
          dans un champ sélectionné, à copier à la main (Ctrl+C). */}
      {manualCopy && (
        <div className="fixed inset-0 z-[80] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={manualCopy.title}>
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[480px] p-5">
            <h2 className="font-semibold text-[15px]">{manualCopy.title}</h2>
            <p className="text-[12.5px] text-[var(--dim)] mt-1">
              Le navigateur a refusé la copie automatique. Le texte est sélectionné :
              copie-le manuellement (Ctrl+C), puis envoie-le à tes invités.
            </p>
            <input
              aria-label={manualCopy.title}
              className="field mono w-full mt-3 !py-2"
              readOnly
              value={manualCopy.value}
              autoFocus
              onFocus={(e) => e.target.select()}
              onClick={(e) => (e.target as HTMLInputElement).select()}
            />
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className="btn" onClick={() => setManualCopy(null)}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Écran d'accueil : pseudo avant de rejoindre.
          Responsive hauteur : la modale ne dépasse jamais l'écran —
          marge d'environ 10 px en haut et en bas (py-[10px] +
          max-h calc(100dvh - 20px)) et contenu scrollable en interne
          quand la fenêtre est trop basse, au lieu d'être rognée en
          haut/bas. La croix reste hors de la zone scrollable, donc
          toujours visible et cliquable même modale défilée. */}
      {!entered && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center px-4 py-[10px]" role="dialog" aria-modal="true" aria-label="Rejoindre une room">
          <div className="relative w-full max-w-[440px]">
            <div data-startup-modal className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-h-[calc(100dvh-20px)] overflow-y-auto overscroll-contain p-5">
            <h1 className="text-lg font-semibold pr-10">Éditeur de map Unity WebXR</h1>
            <p className="text-[13px] text-[var(--dim)] mt-1">
              {isPhone
                ? "Mode téléphone spectateur : vue 3D seule, aucun panneau, édition désactivée. Rejoins une room avec son code pour voir l'édition des autres en direct, ou regarde ton projet solo — Play reste tactile. Pour éditer, ouvre l'éditeur sur tablette ou PC."
                : "Construis des maps compatibles VRChat, seul ou à plusieurs dans une room protégée par code. Ton avatar : une boule avec 2 yeux. Ton pseudo reste dans ton navigateur (auto-saisie) et n'est envoyé au serveur que pour reconnaître ton créateur synchronisé : aucun autre client ne le reçoit."}
            </p>
            {invite.code && (
              <p className="text-[12.5px] mt-3 px-3 py-2 rounded bg-[#123524] text-emerald-200" role="status">
                Lien d'invitation : la room <strong className="mono">{invite.code}</strong> est
                pré-remplie ci-dessous{pseudo.trim()
                  ? <>, ainsi que ton pseudo mémorisé dans ce navigateur</>
                  : <> — choisis ton pseudo</>}. Clique sur <strong>Rejoindre</strong> pour
                entrer{isPhone ? " en spectateur" : ""} ; rien ne se rejoint tout seul.
              </p>
            )}
            {invite.invalid && (
              <p className="text-[12.5px] mt-3 px-3 py-2 rounded bg-[#3d2f16] text-amber-200" role="alert">
                Ce lien d'invitation contient un code de room illisible : demande un nouveau lien
                à l'hôte, ou saisis le code (MAP-XXXX-XXXX) manuellement ci-dessous.
              </p>
            )}
            <div className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-4">
              <span>Pseudo (affiché au-dessus de ta tête)</span>
              <input
                {...FIELDS.pseudo}
                aria-label="Pseudo"
                className="field !py-2 !text-sm"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && pseudo.trim() && joinCode.trim() && !joining) {
                    e.preventDefault();
                    void enterRoom("join");
                  }
                }}
                placeholder="Ex : Nicolas"
                autoFocus
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs text-[var(--dim)]">Couleur de l'avatar</span>
              {PLAYER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Couleur ${c}`}
                  className={`w-6 h-6 flex-none rounded-full border-2 ${playerColor === c ? "border-white" : "border-transparent"}`}
                  style={{ background: c }}
                  onClick={() => setPlayerColor(c)}
                />
              ))}
            </div>
            {!isPhone && createRoomChoice}
            {!isPhone && (
              <button type="button" className="btn btn-accent w-full justify-center mt-4 !py-2.5" disabled={joining || !pseudo.trim()} onClick={() => void enterRoom("create")}>
                <Users size={15} /> Créer une room (code généré)
              </button>
            )}
            <div className="flex gap-2 mt-2">
              <input
                aria-label="Code de la room"
                className="field mono flex-1 uppercase !py-2"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && pseudo.trim() && joinCode.trim() && !joining) {
                    e.preventDefault();
                    void enterRoom("join");
                  }
                }}
                placeholder="MAP-XXXX-XXXX"
              />
              <button type="button" className="btn" disabled={joining || !pseudo.trim() || !joinCode.trim()} onClick={() => void enterRoom("join")}>
                Rejoindre
              </button>
            </div>
            <button
              type="button"
              className="w-full text-center text-[12.5px] text-[var(--dim)] hover:text-white mt-3 py-1"
              onClick={closeWelcome}
            >
              {isPhone ? "Regarder en solo (spectateur, sans room)" : "Éditer en solo (sans room)"}
            </button>
            <p className="text-[11px] text-[var(--dim)] mt-2">
              1 projet par room : rejoindre une room charge son projet propre ; ton projet solo
              « {scene.name} » n'est jamais écrasé et sera restauré tel quel quand tu la quitteras.
              Multi P2P WebRTC (données + vocal client-à-client), max ~8 joueurs en mesh.
              {isPhone
                ? " Sur téléphone, tu es spectateur en édition : aucune modification n'est envoyée à la room."
                : " Signalisation intégrée par défaut ; relais WebSocket public configurable dans Edit > Preferences."}
            </p>
            </div>
            <button
              type="button"
              aria-label={isPhone ? "Fermer et regarder en solo" : "Fermer et éditer en solo"}
              title={isPhone ? "Fermer et regarder en solo (spectateur)" : "Fermer et éditer en solo (Échap)"}
              className="absolute top-2.5 right-2.5 z-10 flex items-center justify-center w-9 h-9 rounded bg-[var(--surface)] text-[var(--dim)] hover:text-white hover:bg-[var(--surface2)] cursor-pointer"
              onClick={closeWelcome}
            >
              <X size={20} />
            </button>
          </div>
        </div>
      )}

      {/* File > New Project… : nom + modèle, puis confirmation explicite */}
      {newProjectOpen && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Nouveau projet">
          <form
            className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[520px] p-5 max-h-[90dvh] overflow-y-auto text-[13px]"
            onSubmit={(e) => { e.preventDefault(); void submitNewProject(); }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{newProjectStep === "form" ? "Nouveau projet" : "Confirmer le nouveau projet"}</h2>
              <button type="button" aria-label="Fermer" disabled={creatingProject} onClick={() => setNewProjectOpen(false)}><X size={16} /></button>
            </div>
            {newProjectStep === "form" ? (
              <>
                <label className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-4">
                  Nom du projet
                  <input
                    aria-label="Nom du projet"
                    className="field"
                    value={newProjectName}
                    maxLength={64}
                    autoFocus
                    onChange={(e) => { setNewProjectName(e.target.value); setNewProjectError(""); }}
                    placeholder="Nouvelle map VRChat"
                  />
                </label>
                <p className="text-[11.5px] text-[var(--dim)] mt-1.5">
                  Ce nom devient celui de la scène : il s'affiche dans la Hierarchy et sert pour l'export VRChat
                  (<span className="mono">{cleanProjectName(newProjectName) || "…"}.unity</span>, zip <span className="mono">{cleanProjectName(newProjectName) || "…"}-VRChat.zip</span>).
                </p>
                <fieldset className="mt-4">
                  <legend className="text-xs text-[var(--dim)]">Modèle de départ</legend>
                  <label className={`flex gap-2.5 mt-2 p-3 rounded border cursor-pointer ${newProjectTemplate === "vrchat" ? "border-[var(--cyan)] bg-[var(--surface2)]" : "border-[var(--border)]"}`}>
                    <input
                      type="radio"
                      name="new-project-template"
                      aria-label="Modèle Map VRChat"
                      checked={newProjectTemplate === "vrchat"}
                      onChange={() => setNewProjectTemplate("vrchat")}
                    />
                    <span>
                      <span className="font-semibold block">Map VRChat</span>
                      <span className="text-[var(--dim)]">Scène minimale valide : VRCWorld (Scene Descriptor + spawn), sol, lumière, caméra, cube et miroir.</span>
                    </span>
                  </label>
                  <label className={`flex gap-2.5 mt-2 p-3 rounded border cursor-pointer ${newProjectTemplate === "empty" ? "border-[var(--cyan)] bg-[var(--surface2)]" : "border-[var(--border)]"}`}>
                    <input
                      type="radio"
                      name="new-project-template"
                      aria-label="Modèle Vide"
                      checked={newProjectTemplate === "empty"}
                      onChange={() => setNewProjectTemplate("empty")}
                    />
                    <span>
                      <span className="font-semibold block">Vide</span>
                      <span className="text-[var(--dim)]">Caméra + lumière directionnelle seulement, comme une scène Unity neuve. À toi d'ajouter le VRCWorld (descriptor + spawn) depuis les prefabs SDK.</span>
                    </span>
                  </label>
                </fieldset>
                <p className="text-[11.5px] text-[var(--dim)] mt-3">
                  {roomCode
                    ? <>Tu es dans la room <span className="mono">{roomCode}</span> : seul le projet de cette room sera remplacé (et diffusé aux autres joueurs). Ton projet solo mis de côté n'est pas touché.</>
                    : <>Tu es en solo : seul ton projet solo sera remplacé. Aucune room n'est touchée.</>}
                  {" "}Les prefabs du projet courant ({prefabs.length}) sont conservés : ce sont des assets réutilisables.
                  Le Blueprint ID, lui, sera réinitialisé (nouveau monde VRChat).
                </p>
              </>
            ) : (
              <>
                <p className="text-[var(--dim)] mt-3">
                  Créer le projet <strong className="text-[var(--text)]">« {cleanProjectName(newProjectName)} »</strong>
                  {" "}(modèle {newProjectTemplate === "vrchat" ? "Map VRChat" : "Vide"}) remplacera le projet courant :
                </p>
                <ul className="list-disc pl-5 text-[var(--dim)] space-y-1.5 mt-2">
                  {roomCode ? (
                    <>
                      <li>Le projet actuel de la room <span className="mono">{roomCode}</span>, « {scene.name} » ({scene.objects.length} GameObjects), sera remplacé, diffusé aux autres joueurs et sauvegardé dans la room.</li>
                      <li>Ton projet solo mis de côté n'est <strong>pas</strong> touché : il sera restauré tel quel quand tu quitteras la room.</li>
                    </>
                  ) : (
                    <li>Ton projet solo actuel « {scene.name} » ({scene.objects.length} GameObjects) sera remplacé dans l'enregistrement solo local de ce navigateur. Aucun envoi serveur, aucune room touchée.</li>
                  )}
                  {playState !== "edit" && <li>Le mode Play sera arrêté.</li>}
                  <li>Sélection et historique undo/redo réinitialisés{blueprintId ? " ; Blueprint ID actuel effacé" : ""}.</li>
                  <li>Les prefabs du projet courant ({prefabs.length}) sont conservés.</li>
                </ul>
                <p className="text-[var(--dim)] mt-3">
                  Pour garder le travail actuel, annule et exporte-le d'abord (File &gt; Save As… en JSON, ou Builder pour VRChat).
                </p>
              </>
            )}
            {newProjectError && (
              <p className="mt-3 text-red-300 bg-red-950/50 border border-red-900 rounded px-3 py-2" role="alert">{newProjectError}</p>
            )}
            <div className="flex flex-wrap justify-end gap-2 mt-5">
              {newProjectStep === "confirm" && (
                <button type="button" className="btn" disabled={creatingProject} onClick={() => setNewProjectStep("form")}>Retour</button>
              )}
              <button type="button" className="btn" disabled={creatingProject} onClick={() => setNewProjectOpen(false)}>Annuler</button>
              <button type="submit" className="btn btn-accent" disabled={creatingProject}>
                {creatingProject ? "Création…" : newProjectStep === "form" ? "Continuer" : "Créer le nouveau projet"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Loader de chargement de map : overlay plein écran dès que
          l'opération dépasse le court seuil (lecture zip, extraction,
          analyse, construction, sauvegarde locale, envoi/récupération
          room). Pourcentage uniquement si les octets sont connus. */}
      {mapLoad?.visible && (
        <div className="fixed inset-0 z-[80] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Chargement de la map en cours">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[480px] p-5 text-[13px]">
            <div className="flex items-center gap-3">
              <span className="map-load-spinner" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="font-semibold truncate">{mapLoad.title}</h2>
                <p className="text-[11px] uppercase tracking-wide text-[var(--dim)]">{mapLoadPhaseLabel}</p>
              </div>
            </div>
            <p className="text-[var(--dim)] mt-3" role="status" aria-live="polite">
              {mapLoad.message}
            </p>
            {mapLoad.file && (
              <p className="mono text-[11.5px] text-[var(--dim)] mt-1 truncate" title={mapLoad.file}>
                {mapLoad.file}
              </p>
            )}
            <div
              className="mt-4 h-2.5 rounded bg-[var(--header)] overflow-hidden"
              role="progressbar"
              aria-label="Progression du chargement de la map"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={mapLoadPercent ?? undefined}
              aria-valuetext={mapLoadPercent === null ? mapLoadPhaseLabel : `${mapLoadPercent} %`}
            >
              {mapLoadPercent === null ? (
                <div className="map-load-indeterminate h-full bg-[var(--accent)]" />
              ) : (
                <div
                  className="h-full bg-[var(--accent)] transition-[width] duration-150"
                  style={{ width: `${Math.max(2, mapLoadPercent)}%` }}
                />
              )}
            </div>
            <p className="text-[var(--dim)] mt-2 flex flex-wrap justify-between gap-2">
              <span>
                {mapLoad.totalBytes > 0
                  ? `${formatBytes(mapLoad.doneBytes)} / ${formatBytes(mapLoad.totalBytes)} (${mapLoadPercent} %)`
                  : "Étape en cours…"}
                {mapLoad.totalFiles > 0
                  ? ` · ${mapLoad.doneFiles}/${mapLoad.totalFiles} fichier(s)`
                  : ""}
              </span>
              {mapLoad.fileSize > 0 && (
                <span>Fichier : {formatBytes(mapLoad.fileSize)}, sans limite de poids</span>
              )}
            </p>
            {mapLoad.note && (
              <p className="text-[var(--dim)] mt-2">{mapLoad.note}</p>
            )}
          </div>
        </div>
      )}

      {/* File > Open Project… (.zip) : résumé + confirmation avant
          remplacement du projet courant, choix de scène si plusieurs. */}
      {pendingImport && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Ouvrir le projet">
          <form
            className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[560px] p-5 max-h-[90dvh] overflow-y-auto text-[13px]"
            onSubmit={(e) => { e.preventDefault(); void confirmPendingImport(); }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Ouvrir le projet « {pendingImport.result.projectName} » ?</h2>
              <button type="button" aria-label="Fermer" disabled={importingProject} onClick={() => setPendingImport(null)}><X size={16} /></button>
            </div>
            <p className="text-[var(--dim)] mt-3">
              Zip <span className="mono">{pendingImport.fileName}</span> décompressé et importé
              {pendingImport.result.exactRoundTrip
                ? " (round-trip exact de l'export de l'éditeur)"
                : " (import générique Unity/VRChat)"} :{" "}
              {pendingImport.result.summary}
            </p>
            {pendingImport.result.scenes.length > 1 && (
              <label className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-4">
                Scène à ouvrir (le zip en contient {pendingImport.result.scenes.length})
                <select
                  aria-label="Scène à ouvrir"
                  className="field"
                  value={pendingImport.result.scenePath}
                  disabled={importingProject}
                  onChange={(e) => void choosePendingImportScene(e.target.value)}
                >
                  {pendingImport.result.scenes.map((sc) => (
                    <option key={sc.path} value={sc.path}>{sc.name} — {sc.path}</option>
                  ))}
                </select>
              </label>
            )}
            <ul className="list-disc pl-5 text-[var(--dim)] space-y-1.5 mt-3">
              {roomCode ? (
                <>
                  <li>Le projet actuel de la room <span className="mono">{roomCode}</span>, « {scene.name} » ({scene.objects.length} GameObjects), sera remplacé par le projet importé, diffusé aux autres créateurs et sauvegardé dans la room (1 projet par room).</li>
                  <li>Ton projet solo mis de côté n'est <strong>pas</strong> touché : il sera restauré tel quel quand tu quitteras la room.</li>
                </>
              ) : (
                <li>Ton projet solo actuel « {scene.name} » ({scene.objects.length} GameObjects) sera remplacé par le projet importé dans l'enregistrement solo local de ce navigateur. Aucun envoi serveur, aucune room touchée.</li>
              )}
              <li>
                Scripts : {pendingImport.result.scene.scripts.length} ({pendingImport.result.attachedScriptCount} attaché(s)) ;
                prefabs du projet : {pendingImport.result.prefabs.length} (remplacent les {prefabs.length} actuel(s)) ;
                Blueprint ID : {pendingImport.result.blueprintId || "aucun dans le zip"}.
              </li>
              {playState !== "edit" && <li>Le mode Play sera arrêté.</li>}
              <li>Sélection et historique undo/redo réinitialisés.</li>
            </ul>
            {pendingImport.result.warnings.length > 0 && (
              <div className="mt-3 text-amber-200 bg-amber-950/50 border border-amber-900 rounded px-3 py-2">
                <p className="font-semibold text-[12px]">À savoir avant d'ouvrir</p>
                <ul className="list-disc pl-5 space-y-1 mt-1 text-[12px]">
                  {pendingImport.result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </div>
            )}
            <p className="text-[var(--dim)] mt-3">
              Pour garder le travail actuel, annule et exporte-le d'abord (File &gt; Save As… en JSON, ou Builder pour VRChat).
            </p>
            {importProjectError && (
              <p className="mt-3 text-red-300 bg-red-950/50 border border-red-900 rounded px-3 py-2" role="alert">{importProjectError}</p>
            )}
            <div className="flex flex-wrap justify-end gap-2 mt-5">
              <button
                type="button" className="btn" disabled={importingProject}
                title="Positions monde Unity calculées de chaque objet importé + bounds monde de la géométrie rendue et écart centre−nœud (versions app/importeur en en-tête), à comparer avec Unity pour chiffrer un écart de placement (bancs, pancartes…)"
                onClick={() => downloadBlob(
                  new Blob([pendingImport.result.worldPositionsText], { type: "text/plain;charset=utf-8" }),
                  "positions-monde-import.txt",
                )}
              >
                Positions monde (diagnostic)
              </button>
              <button type="button" className="btn" disabled={importingProject} onClick={() => setPendingImport(null)}>Annuler</button>
              <button type="submit" className="btn btn-accent" disabled={importingProject}>
                {importingProject ? "Ouverture…" : "Ouvrir le projet"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preferences : relais / TURN */}
      {settingsOpen && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Preferences">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[480px] p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Preferences — signalisation &amp; WebRTC</h2>
              <button type="button" aria-label="Fermer" onClick={() => setSettingsOpen(false)}><X size={16} /></button>
            </div>
            <p className="text-[12.5px] text-[var(--dim)] mt-2">
              Par défaut, la signalisation passe par le serveur de cet espace (boîte aux lettres par room) :
              le relais WebSocket qui tourne sur la machine de Muse n'est pas joignable publiquement depuis
              les navigateurs des joueurs. Si tu héberges le même relais sur une adresse publique, renseigne
              son URL <span className="mono">wss://…</span> ici : le code de room part dans le premier message, jamais dans l'URL.
            </p>
            <p className="text-[12.5px] text-[var(--dim)] mt-2">
              Auto-hébergement : le repo GitHub se lance en une commande Node, front + back sur un seul port —
              <span className="mono"> node server/standalone.mjs</span> sert l'éditeur à <span className="mono">/</span>,
              l'API des rooms sur <span className="mono">/actions</span> et le relais WebSocket sur
              <span className="mono"> /relay</span>. Dans ce mode, laisse l'URL du relais vide : l'éditeur utilise
              automatiquement celui de la même origine.
            </p>
            <label className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-3">
              URL du relais WebSocket (optionnel)
              <input {...FIELDS.savePreferences.relayUrl} aria-label="URL du relais WebSocket" className="field mono" value={relayUrl} onChange={(e) => setRelayUrl(e.target.value)} placeholder="wss://mon-relais.exemple.fr" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-3">
              Serveur TURN (optionnel, NAT strict) — STUN public par défaut
              <input {...FIELDS.savePreferences.turnUrl} aria-label="URL TURN" className="field mono" value={turnUrl} onChange={(e) => setTurnUrl(e.target.value)} placeholder="turn:turn.exemple.fr:3478" />
            </label>
            <div className="flex gap-2 mt-2">
              <label className="flex flex-col gap-1 text-xs text-[var(--dim)] flex-1">
                Utilisateur TURN
                <input {...FIELDS.savePreferences.turnUser} aria-label="Utilisateur TURN" className="field" value={turnUser} onChange={(e) => setTurnUser(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--dim)] flex-1">
                Mot de passe TURN
                <input {...FIELDS.savePreferences.turnCred} aria-label="Mot de passe TURN" className="field" type="password" value={turnCred} onChange={(e) => setTurnCred(e.target.value)} />
              </label>
            </div>
            <p className="text-[11.5px] text-[var(--dim)] mt-3">
              {isOwner === true
                ? "Seuls ces réglages relais/TURN/couleur sont sauvegardés côté serveur pour le propriétaire et retrouvés à la prochaine ouverture ; jamais ton projet solo, qui reste local dans ce navigateur."
                : "Session invité : ces réglages relais/TURN restent dans cette session ; ton projet solo, lui, est quand même enregistré localement dans ce navigateur."}{" "}
              Ils s'appliquent à la prochaine connexion à une room.
              Mesh P2P : ~8 joueurs max (chaque joueur est connecté à tous les autres).
            </p>
            <button type="button" className="btn btn-accent w-full justify-center mt-4" onClick={() => setSettingsOpen(false)}>
              Enregistrer
            </button>
          </div>
        </div>
      )}

      {/* VR bloquée par la fenêtre intégrée : guidage, pas d'erreur brute */}
      {vrHelpOpen && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Entrer en VR">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[520px] p-5 max-h-[90dvh] overflow-y-auto text-[13px]">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2"><Headset size={16} /> Entrer en VR</h2>
              <button type="button" aria-label="Fermer" onClick={() => setVrHelpOpen(false)}><X size={16} /></button>
            </div>
            <p className="text-[var(--dim)] mt-3">
              La VR immersive est bloquée dans cette fenêtre : l'éditeur est affiché dans une fenêtre
              intégrée qui n'a pas reçu la permission WebXR du navigateur, donc le casque refuse
              l'entrée en VR ici. Ce n'est ni ta map ni ton casque, et l'éditeur reste pleinement
              utilisable en mode bureau (édition, multi, vocal, export VRChat). L'erreur brute du
              navigateur est conservée dans la Console, sous le message en français.
            </p>
            <p className="mt-3 font-semibold">Pour entrer en VR :</p>
            <ol className="list-decimal pl-5 text-[var(--dim)] space-y-1.5 mt-1">
              <li>Ouvre cet espace en plein écran, directement dans le navigateur du casque (lien de l'espace ouvert comme une page à part entière, pas dans la fenêtre intégrée).</li>
              <li>Rejoins ta room avec le même code si tu étais en multi.</li>
              <li>Appuie sur « Entrer en VR » : en pleine page, le navigateur autorise WebXR et la session immersive démarre.</li>
            </ol>
            <div className="flex justify-end gap-2 mt-5">
              <button type="button" className="btn btn-accent" onClick={() => setVrHelpOpen(false)}>
                Compris, continuer en mode bureau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Agent IA : rendu en portail dans son hôte stable, affiché dans
          l'onglet IA quand le toggle du menu IA est actif (placé alors
          en zone de droite) ; monté tant que l'agent est activé, même
          panneau masqué, pour conserver conversation et streaming.
          Désactivé = démonté, aucun appel, aucun onglet. */}
      {aiEnabled && aiHost && createPortal(
        <AiPanel
          tools={webMcpTools.map((t) => wrapTool(t, () => setEntered(true), phoneToolGuard))}
          sceneSummary={`${scene.name} (${roomCode ? `room ${roomCode}` : "solo"}), ${scene.objects.length} GameObjects : ${scene.objects.slice(0, 40).map((o) => `${o.name} [${o.kind}]`).join(", ")}${scene.objects.length > 40 ? ", …" : ""}. Sélection : ${selected ? selected.name : "aucune"}. Scripts : ${(scene.scripts ?? []).map((sc) => sc.name).join(", ") || "aucun"}.`}
          onClose={closeAiPanel}
        />,
        aiHost,
      )}

      {helpOpen && isPhone && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Help">
          <div className="bg-[var(--surface)] border-t border-[var(--border)] rounded-t-xl shadow-2xl w-full max-w-[560px] p-5 pb-safe text-[13px]">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Help — mode téléphone</h2>
              <button type="button" aria-label="Fermer" className="tool-btn !w-9 !h-9" onClick={() => setHelpOpen(false)}><X size={18} /></button>
            </div>
            <p className="text-[var(--dim)] mt-2 mono text-[12px]">À propos : {APP_VERSION_LABEL} · projet « {scene.name} »{scene.importMeta ? ` importé avec l'importeur v${scene.importMeta.importerVersion} depuis ${scene.importMeta.fileName}` : ""}</p>
            <ul className="list-disc pl-5 text-[var(--dim)] space-y-1.5 mt-3">
              <li><strong className="text-[var(--text)]">Édition = spectateur</strong> : vue 3D seule, aucun panneau, aucune modification possible. Tu vois l'édition des autres créateurs de la room en direct (avatars, vocal si actif).</li>
              <li><strong className="text-[var(--text)]">Play tactile</strong> : touche un objet interactif pour déclencher sa fonction, glisse pour regarder, joystick pour marcher, bouton Saut.</li>
              <li>Caméra édition : glisse pour orbiter, pince ou boutons +/− pour zoomer.</li>
              <li>Pour éditer (Hierarchy, Inspector, menus), ouvre l'éditeur sur <strong className="text-[var(--text)]">tablette ou PC</strong> : mêmes droits et même interface que sur PC dès 768 px de large.</li>
              <li><strong className="text-[var(--text)]">Application installable</strong> : depuis la production (unity-multi-vrc.nicovers06.fr), « Ajouter à l'écran d'accueil » / Installer — plein écran, mode spectateur inchangé, interface disponible hors-ligne (rooms et vocal exigent le réseau).</li>
            </ul>
            <button
              type="button"
              className="btn btn-accent w-full justify-center mt-4 !py-2.5"
              onClick={() => { openDocumentation(); setHelpOpen(false); }}
            >
              Documentation utilisateur (/docs)
            </button>
          </div>
        </div>
      )}
      {helpOpen && !isPhone && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Aide">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[560px] p-5 max-h-[90dvh] overflow-y-auto text-[13px]">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Raccourcis &amp; limites</h2>
              <button type="button" aria-label="Fermer" onClick={() => setHelpOpen(false)}><X size={16} /></button>
            </div>
            <p className="text-[var(--dim)] mt-2 mono text-[12px]">À propos : {APP_VERSION_LABEL} · projet « {scene.name} »{scene.importMeta ? ` importé avec l'importeur v${scene.importMeta.importerVersion} depuis ${scene.importMeta.fileName} (${scene.importMeta.scenePath})` : " (pas de tampon d'import : créé ici ou importé avant l'estampillage)"}. Quand l'importeur s'améliore, un bandeau propose le réimport du zip — rouvrir le projet ne réapplique pas les correctifs d'import.</p>
            <p className="text-[var(--dim)] mt-2">
              Guide complet pas à pas (démarrage, objets VRChat, scripts, multi, VR, export, WebMCP, dépannage) :
              menu <strong className="text-[var(--text)]">Help &gt; Documentation</strong>, ou directement{" "}
              <button type="button" className="text-[var(--cyan)] underline" onClick={() => { openDocumentation(); }}>
                ouvrir la documentation (/docs)
              </button>{" "}
              dans un nouvel onglet.
            </p>
            <div className="grid grid-cols-[130px_1fr] gap-y-1.5 mt-3">
              {[
                ["Q / W / E / R", "Hand / Move / Rotate / Scale Tool"],
                ["Ctrl+D", "Duplicate"],
                ["Ctrl+Z / Ctrl+Y", "Undo / Redo"],
                ["Ctrl+O", "Open Project… : ouvrir un projet VRChat/Unity en .zip (ou glisser-déposer le .zip directement sur la vue Scene)"],
                ["Ctrl+S", "Save (projet du contexte courant : solo dans l'espace, ou projet de la room côté serveur)"],
                ["Ctrl+Shift+N", "Create Empty"],
                ["F", "Cadrer la sélection (ou la map entière si rien n'est sélectionné)"],
                ["Suppr", "Delete"],
                ["Alt + glisser (gauche)", "Orbiter autour de la map / du point focal"],
                ["Boussole (haut à droite de la vue Scene)", "Axes X rouge / Y vert / Z bleu façon Unity, suivent la caméra : clic sur un axe = vue alignée (face/dos/droite/gauche/dessus/dessous, extrémités négatives comprises), clic au centre = bascule perspective/orthographique, glisser = orbiter — sans molette ni clic milieu, boutons accessibles au clavier. Desktop/tablette en édition uniquement (pas sur téléphone spectateur, ni en Play/Game)"],
                ["Molette / pincement trackpad", "Zoom avant / arrière"],
                ["Alt + glisser (droit)", "Zoom"],
                ["Boutons +/− ou touches +/−", "Zoom sans molette (appui maintenu accepté)"],
                ["Outil Main (Q) + glisser", "Pan sans clic milieu"],
                ["Clic milieu glissé", "Pan (déplacer la vue)"],
                ["Clic droit + WASD/QE", "Vol dans la Scene (Q : bas, E : haut, Shift : rapide)"],
                ["Play + WASD", "Marcher avec ton avatar, glisser pour regarder, Espace sauter ; viser un objet interactif affiche son texte, clic (gâchette en VR) déclenche sa fonction"],
                ["Petits boutons détachés (desktop/tablette)", "Fermer/rouvrir les panneaux gauche et droite (boutons verticaux) et du bas (bouton horizontal) avec une animation de swipe ; le bouton reste visible panneau fermé, collé au bord de l'écran, et la réouverture retrouve la taille précédente — état strictement local à ce navigateur, jamais synchronisé"],
                ["Glisser un bord de zone", "Redimensionner Hierarchy, Inspector, panneau du bas, arbre Project ou liste Scripts (souris ou tactile)"],
                ["Double-clic sur un bord", "Réinitialiser la taille de cette zone ; Window > Réinitialiser la disposition (locale) pour tout remettre par défaut"],
                ["Bord focalisé + flèches", "Redimensionner au clavier (Maj = pas plus grand, Origine = taille par défaut)"],
                ["Glisser dans la Hierarchy", "Haut/bas d'une ligne = réordonner parmi les frères, milieu = déposer sur l'objet (devient son enfant), nom de la scène / zone vide = racine ; poignée ⠿ au tactile, Échap annule, position monde conservée"],
                ["Ligne Hierarchy + Alt+flèches", "Alt+↑/↓ réordonner, Alt+→ parenter sous le frère précédent, Alt+← déparenter d'un niveau ; clic droit > Grouper dans un Empty crée un groupe"],
                ["Glisser un onglet", "Déplacer Hierarchy/Scene/Game/Inspector/IA/Project/Console/VRChat SDK/Room/Scripts dans une autre zone (gauche/centre/droite/bas) ou réordonner dans la zone — souris ou tactile"],
                ["Onglet focalisé + Alt+flèches", "Alt+←/→ réordonner dans la zone, Alt+↑/↓ déplacer vers la zone précédente/suivante"],
                ["Téléphone (< 768 px)", "Vue 3D plein écran seule, aucun panneau ni menu d'édition : spectateur en édition (tu vois l'édition des autres en direct, aucune modification envoyée), Play tactile (toucher un objet interactif, joystick, glisser pour regarder), bouton Help avec lien documentation. Tablette (≥ 768 px) et PC : éditeur complet, mêmes droits"],
                ["Menu IA", "Activer/désactiver l'agent IA (état local ; désactivé = aucun appel, aucun onglet) et toggle « Afficher le panneau IA » : aucun onglet IA par défaut, il ne se place en zone de droite que si l'agent est activé et le toggle coché, déplaçable ensuite comme les autres ; IA locale de Chrome en priorité, sinon Gemini via le serveur"],
                ["Help > Installer l'application", "PWA installable depuis la production auto-hébergée (pas depuis l'espace Muse intégré) : fenêtre propre, démarrage hors-ligne de l'interface, frame custom : vraie barre de titre maison (logo, titre de l'app, projet/room) au-dessus des menus, affichée uniquement quand la frame système est cachée — tant qu'on ne cache pas la frame, pas de custom topbar (app installée sans overlay : bandeau chevron ; onglet : absente, aperçu via Help) ; sur Chrome/Edge bureau, le chevron ▾ en haut à droite de la fenêtre puis « Masquer la barre de titre » cache la frame système et affiche la barre maison à sa place (choix mémorisé par app, bandeau d'aide réaffichable via Help, boutons système conservés), ouverture des .zip/.unity/.json depuis l'OS. Mise à jour proposée par bandeau, jamais imposée"],
                ["Menu Multi", "Partager la room : « Copier le lien de la room » copie un lien d'invitation avec le code dans l'URL (?room=MAP-XXXX-XXXX, jamais de pseudo dedans). L'invité qui ouvre le lien voit le code pré-rempli et son pseudo pré-rempli depuis son propre navigateur, puis clique Rejoindre (spectateur sur téléphone). Hors room, l'entrée est grisée : crée une room d'abord"],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <span className="mono text-[var(--cyan)]">{k}</span>
                  <span className="text-[var(--dim)]">{v}</span>
                </div>
              ))}
            </div>
            <p className="text-[var(--dim)] mt-3">
              Tailles des zones et docking des onglets sont <strong className="text-[var(--text)]">strictement locaux</strong> :
              conservés dans ce navigateur uniquement et retrouvés au rechargement.
              En room, redimensionner ou déplacer tes onglets ne change jamais l'écran des autres
              créateurs — la disposition ne fait partie ni du projet de la room ni de la
              synchronisation multi. Window &gt; Réinitialiser la disposition (locale) remet tout
              par défaut, sans onglet IA (réaffiche-le via le toggle du menu IA si l'agent est activé).
              Chaque contenu d'onglet est responsive : si la largeur de sa zone ne suffit plus
              pour son contenu horizontal, il passe en mode vertical (empilé) au lieu de
              déborder — Project et Scripts mettent leur arbre/liste au-dessus, VRChat SDK
              passe de 3 colonnes à 1, l'Inspector empile libellés et champs, Room et le chat
              IA passent leurs contrôles en pleine largeur. Sur téléphone
              (largeur &lt; 768 px, ou tactile en paysage bas), il n'y a aucun
              panneau : vue 3D plein écran, spectateur en édition, Play
              tactile, Help minimal avec lien vers la documentation ;
              tablette et PC gardent l'éditeur complet.
            </p>
            <h3 className="font-semibold mt-4">Contrôles VR (manettes Quest)</h3>
            <div className="grid grid-cols-[150px_1fr] gap-y-1.5 mt-2">
              {VR_CONTROL_LINES.map(([k, v]) => (
                <div key={k} className="contents">
                  <span className="mono text-[var(--cyan)]">{k}</span>
                  <span className="text-[var(--dim)]">{v}</span>
                </div>
              ))}
            </div>
            <p className="text-[var(--dim)] mt-2">
              La même aide s'affiche dans le casque au démarrage de la session VR. La sélection et la saisie au grip
              sont synchronisées avec l'Inspector, l'undo et le multi, comme l'édition bureau.
            </p>
            <h3 className="font-semibold mt-4">Outils WebMCP (piloter l'éditeur par un agent)</h3>
            <p className="text-[var(--dim)] mt-1">
              {webMcp === null
                ? "Enregistrement des outils WebMCP en cours…"
                : webMcp.available
                  ? `WebMCP disponible dans ce navigateur : ${webMcp.registered}/${webMcp.tools.length} outils enregistrés${webMcp.failed.length ? ` (échecs : ${webMcp.failed.join(", ")})` : ""}. Un agent compatible peut faire tout ce qui se fait à la main : objets, Transform, matériaux, composants VRChat, scripts, projet, Play, rooms, prefabs, export.`
                  : `WebMCP indisponible dans ce navigateur : les ${webMcp.tools.length} outils ci-dessous ne sont pas exposés ici (API expérimentale, Chrome avec le flag WebMCP). L'édition manuelle fonctionne normalement.`}
            </p>
            <p className="text-[var(--dim)] mt-1">
              Annotations honnêtes : <span className="mono">readOnly</span> = lecture seule,{" "}
              <span className="mono">consequential</span> = action destructrice ou externe (suppression,
              nouveau projet, room, micro, export, VR) que l'agent ne doit appeler qu'avec ton accord.
              Les identifiants TURN ne transitent jamais par WebMCP.
            </p>
            <div className="mt-2 max-h-[220px] overflow-y-auto border border-[var(--border)] rounded">
              {(webMcp?.tools ?? []).map((t) => (
                <div key={t.name} className="px-2.5 py-1.5 border-b border-black/20 last:border-b-0">
                  <span className="mono text-[var(--cyan)]">{t.name}</span>
                  {t.readOnly && <span className="ml-2 text-[10.5px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300">readOnly</span>}
                  {t.consequential && <span className="ml-2 text-[10.5px] px-1.5 py-0.5 rounded bg-amber-950 text-amber-300">consequential</span>}
                  <span className="block text-[var(--dim)] text-[12px]">{t.description}</span>
                </div>
              ))}
              {webMcp === null && <p className="px-2.5 py-2 text-[var(--dim)]">Chargement de la liste…</p>}
            </div>
            <h3 className="font-semibold mt-4">Agents &amp; orchestrateurs (Claude, Codex, OpenClaw…)</h3>
            <p className="text-[var(--dim)] mt-1">
              Le projet est <strong className="text-[var(--text)]">agentifié pour tous les orchestrateurs</strong> :
              source unique <span className="mono">AGENTS.md</span> + <span className="mono">agents/</span> (9 skills métier,
              6 agents spécialistes qui utilisent ces skills), miroirs et shims générés pour Claude Code
              (<span className="mono">CLAUDE.md</span>, <span className="mono">.claude/</span>), Codex
              (<span className="mono">.agents/skills</span>, <span className="mono">.codex/</span>), OpenClaw
              (<span className="mono">skills/</span>, bootstrap workspace), Copilot, Cursor, Gemini, Windsurf,
              Cline, Continue, Aider, OpenCode et Zed. Un <strong className="text-[var(--text)]">serveur MCP local</strong>
              (<span className="mono">node agents/mcp/server.mjs</span>, zéro secret) lit le repo et lance des
              vérifications sûres ; pour piloter cet éditeur ouvert, c’est WebMCP ci-dessus. Découverte :
              <span className="mono"> /llms.txt</span> et <span className="mono">/agent-manifest.json</span> sur le
              serveur auto-hébergé. Guide pas à pas :{" "}
              <button type="button" className="text-[var(--cyan)] underline" onClick={() => { openDocumentation("agents"); }}>
                documentation Agents &amp; orchestrateurs (/docs/agents)
              </button>.
            </p>
            <h3 className="font-semibold mt-4">Scripts TypeScript → Udon# et Udon# direct</h3>
            <ul className="list-disc pl-5 text-[var(--dim)] space-y-1 mt-1">
              <li>Onglet <strong>Scripts</strong> (panneau du bas) : crée des scripts <span className="mono">.ts</span> convertis en UdonSharp <span className="mono">.cs</span> à l'export, ou des scripts <span className="mono">.cs</span> Udon# directs exportés tels quels dans <span className="mono">Assets/Scripts/</span>. Attache un script à l'objet sélectionné : son Udon Behaviour référence le programme généré.</li>
              <li><strong>Play simule les scripts</strong> : Start/Update tournent, vise un objet interactif pour voir son texte d'interaction et <strong>clique dessus</strong> (gâchette en VR) pour déclencher sa fonction — le cube d'exemple change de couleur. Méthode (clic, proximité, touche clavier, regard), fonction appelée (choisie parmi les méthodes du script), texte, distance max et touche se règlent <strong>par objet</strong> dans l'Inspector, section Udon Behaviour ; Stop restaure la scène d'avant Play. Ce qui n'est pas simulable (réseau, vidéo…) est signalé en Console en français.</li>
              <li>TypeScript supporté (sous-ensemble honnête) : une classe exportée, champs publics typés (number/int/float, string, boolean, Vector3, GameObject, Transform, AudioSource, Color…), méthodes Start/Update/Interact et méthodes propres, if/else, for/while, opérateurs, appels courants (Debug.Log, transform.position, gameObject.SetActive, Networking.LocalPlayer). Toute construction hors sous-ensemble (imports, async, fonctions fléchées, map/filter…) est signalée en français avec le numéro de ligne, jamais convertie en C# faux en silence.</li>
              <li>Udon# direct : validation de base seulement (classe : UdonSharpBehaviour, using attendus, accolades) — le navigateur ne compile pas le C#. La compilation Udon finale reste validée dans Unity avec le SDK Worlds, pour les deux langages.</li>
              <li>Quand choisir : TypeScript pour écrire vite avec les types de l'éditeur ; Udon# direct pour tout ce que le sous-ensemble ne couvre pas (API SDK avancées, attributs UdonSynced fins…).</li>
              <li>Coloration syntaxique TypeScript et Udon# dans l'éditeur de scripts (mots-clés, types, méthodes, chaînes, commentaires, @UdonSynced / [UdonSynced]), et bouton <strong>Ouvrir dans VSCode</strong> (onglet Scripts, menu Window) : sur le serveur auto-hébergé, le clone de VS Code (Monaco) s'ouvre dans un nouvel onglet avec tous les scripts du projet courant dans Assets/Scripts, et les modifications reviennent automatiquement ici. Le clone embarque les définitions de types des APIs Udon# / Unity / VRChat pour le TypeScript (types/udon.d.ts) ET pour le C# / Udon# direct (types/UdonSharp.cs, généré depuis la même source) : UdonSharpBehaviour, int, GameObject, Color, Debug, Networking, VRCPlayerApi, DataList, attributs [UdonSynced]… Complétion, survol, aide de signature et F12 vers la déclaration dans les deux langages, aucun soulignement sur un script valide typique, et une vraie erreur reste soulignée. L'onglet Scripts intégré offre la même aide (complétion Ctrl+Espace, survol, signature). Pas de compilateur C# dans le navigateur : contrôle des noms conservateur, compilation Udon finale dans Unity. Dans l'espace Muse hébergé, le bouton explique la limite au lieu d'ouvrir un lien mort. Le clone s'affiche sans frame (pleine surface de l'onglet) et ses boutons de fenêtre sont fonctionnels : — le réduit dans une barre des tâches en bas de la page (restauration par clic sur son icône, état conservé), □ bascule quasi plein écran / restauré, ✕ ferme la fenêtre (message clair si le navigateur refuse car l'onglet a été ouvert manuellement).</li>
            </ul>
            <h3 className="font-semibold mt-4">Application installable (PWA) et frame custom</h3>
            <p className="text-[var(--dim)] mt-1">
              {pwa.state.installed
                ? "Tu es dans l'application installée. "
                : standalone
                  ? "Installe l'application via Help > Installer l'application (ou l'icône d'installation du navigateur). "
                  : "L'installation se fait depuis la production auto-hébergée (unity-multi-vrc.nicovers06.fr), pas depuis l'espace Muse intégré : Help > Installer l'application l'ouvre pour toi. "}
              Dans l'application installée, la <strong className="text-[var(--text)]">barre de titre maison</strong> (logo,
              titre de l'app, projet et room, liseré orange) ne s'affiche <strong className="text-[var(--text)]">que lorsque la
              frame système est cachée</strong>, au-dessus de la barre de menus qui reste inchangée en dessous : tant qu'on
              ne cache pas la frame, pas de custom topbar. En onglet navigateur, pas de fausse frame
              (aperçu via Help &gt; Aperçu de la frame custom). Sur <strong className="text-[var(--text)]">Chrome/Edge bureau</strong>,
              le Window Controls Overlay cache la frame système et la barre maison prend sa place : glisse la zone
              vide pour déplacer la fenêtre, double-clic pour agrandir/restaurer. Les boutons minimiser/agrandir/fermer
              restent ceux du système, dans le coin : aucun faux bouton maison.{" "}
              {pwa.state.frameCustom === "available"
                ? <><strong className="text-[var(--text)]">Chez toi, la frame système est encore affichée, donc pas de custom topbar</strong> : clique le chevron ▾ en haut à droite de la fenêtre, puis « Masquer la barre de titre » — la barre maison apparaîtra à la place, et Chrome/Edge mémorise ce choix pour l'application. Le bandeau bleu en haut de l'éditeur te guide, et Help &gt; Frame custom… le réaffiche.</>
                : pwa.state.frameCustom === "active"
                  ? <>Chez toi, la frame système est <strong className="text-[var(--text)]">cachée</strong> : c'est la barre de titre maison en haut de cette fenêtre, au-dessus des menus.</>
                  : <>Attention, Chromium ouvre d'abord la fenêtre installée avec la frame système affichée (et donc sans custom topbar) : clique le <strong className="text-[var(--text)]">chevron ▾ en haut à droite de la fenêtre</strong>, puis « Masquer la barre de titre » pour l'afficher à la place (choix mémorisé par app, bandeau d'aide dans l'éditeur).</>} Sur Firefox/Safari installés, la frame système ne peut pas être cachée, donc pas de custom topbar ; sur mobile,
              plein écran avec le mode téléphone spectateur inchangé. L'interface démarre hors-ligne (service
              worker), mais rooms, vocal et IA exigent le réseau — aucune donnée de room ni secret n'est mis en
              cache. Une nouvelle version est proposée par bandeau, jamais appliquée sans ton accord. Pas à pas :{" "}
              <button type="button" className="text-[var(--cyan)] underline" onClick={() => { openDocumentation("pwa-installation"); }}>
                documentation Installer l'application (PWA)
              </button>.
            </p>
            <h3 className="font-semibold mt-4">Limites honnêtes</h3>
            <ul className="list-disc pl-5 text-[var(--dim)] space-y-1 mt-1">
              <li>Référence du projet : {UNITY_REFERENCE_LABEL} (versions supportées par VRChat / Creator Companion, pas Unity 6). L'export zip porte ProjectSettings/ProjectVersion.txt aligné dessus.</li>
              <li>Ce n'est pas tout Unity : primitives, lumières, caméra, colliders, rigidbody, prefabs du projet, les 9 prefabs officiels du SDK VRChat Worlds (Project &gt; Packages &gt; VRChat SDK - Worlds &gt; Prefabs : VRCWorld, VRCMirror, lecteurs vidéo AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync — instances placeholder, export référencé vers le package com.vrchat.worlds), 42 objets prêts à poser (dont 10 UI Canvas) et 42 composants attachables à tout objet (SDK Worlds, Dynamics, Unity allowlistés). Pas de terrain sculpté ni de meshes importés ; l'Animator est un placeholder (contrôleur à créer dans Unity).</li>
              <li>Export VRChat : scène .unity YAML (Force Text) + .meta + matériaux + README. Chaque composant VRChat/Dynamics/Unity actif (VRC_SceneDescriptor, Udon, pickups, Object Pool, PlayerObject, PhysBones, Contacts, Constraints, Canvas, TextMeshPro…) est un placeholder documenté à l'emplacement de l'objet, réglages reportés, à brancher dans Unity. Build &amp; Publish obligatoirement dans Unity.</li>
              <li>Multi : mesh P2P WebRTC, ~8 joueurs max. Sans TURN, certains NAT stricts bloquent le P2P direct (présence et scène restent synchronisées via le serveur, le vocal peut échouer).</li>
              <li>WebXR : bouton « Entrer en VR » si le navigateur/casque supporte immersive-vr, avec les deux manettes (rayons, sélection, saisie au grip, déplacement aux sticks). Dans une fenêtre intégrée sans permission WebXR, l'entrée VR est bloquée par le navigateur : ouvre l'espace en plein écran dans le navigateur du casque pour l'activer, sinon bureau complet.</li>
              <li>Import .unity : YAML texte uniquement ; un .unity binaire est refusé avec explication.</li>
              <li>File &gt; Open Project… : ouvre un projet VRChat/Unity en .zip, <strong>sans limite de poids</strong> (le fichier est lu par tranches, seuls les fichiers reconnus sont extraits en flux avec progression affichée, les assets binaires ne sont jamais chargés ; zip64 accepté). Confirmation avant remplacement du projet courant solo ou room, choix de scène si plusieurs. Notre export zip se rouvre en round-trip exact ; un zip Unity générique est relu au mieux (scène, scripts attachés, matériaux, prefabs, Blueprint ID), assets binaires signalés non importés.</li>
              <li>Agent IA : l'explication « IA locale indisponible » n'apparaît qu'une fois au début de la conversation ; actions et statuts avant la réponse finale se replient dans le bloc Réflexion (déplié pendant le travail, replié ensuite).</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function InspectorBody(props: {
  obj: GameObjectData;
  scene: SceneData;
  compOpen: Record<string, boolean>;
  setCompOpen: (v: Record<string, boolean>) => void;
  compMenu: string | null;
  setCompMenu: (v: string | null) => void;
  addCompOpen: boolean;
  setAddCompOpen: (v: boolean) => void;
  update: (patch: Partial<GameObjectData>, undo?: boolean) => void;
  // Reparentage Hierarchy (ADR-0033) : transform monde préservé.
  setParent: (parentId: string | null) => void;
  log: (text: string, type?: LogType) => void;
  attachScript: (scriptId: string | null) => void;
  openScripts: (scriptId: string | null) => void;
}) {
  const { obj, scene, update } = props;
  const vrc = normalizeVrc(obj.vrc);
  const [addCompSearch, setAddCompSearch] = useState("");
  const isOpen = (name: string) => props.compOpen[name] !== false;
  const toggle = (name: string) => props.setCompOpen({ ...props.compOpen, [name]: !isOpen(name) });
  const forbidden = new Set([obj.id, ...descendants(scene, obj.id)]);

  const section = (name: string, title: string, body: ReactNode, menuItems?: MenuItem[]) => (
    <div className="border-b border-[var(--border)]">
      <div className="comp-head" onClick={() => toggle(name)}>
        {isOpen(name) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span className="flex-1">{title}</span>
        {menuItems && (
          <span className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label={`Menu ${title}`}
              className="tool-btn !w-6 !h-6"
              onClick={() => props.setCompMenu(props.compMenu === name ? null : name)}
            >
              <MoreVertical size={13} />
            </button>
            {props.compMenu === name && (
              <span className="absolute right-0 top-full z-50 block bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm font-normal">
                <MenuList items={menuItems} close={() => props.setCompMenu(null)} />
              </span>
            )}
          </span>
        )}
      </div>
      {isOpen(name) && <div className="px-3 py-2">{body}</div>}
    </div>
  );

  const row = (label: string, control: ReactNode) => (
    <div className="field-row flex items-center gap-2 py-0.5">
      <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">{label}</span>
      {control}
    </div>
  );

  return (
    <div>
      {/* En-tête GameObject façon Unity */}
      <div className="p-3 border-b border-[var(--border)]">
        <div className="insp-head-row flex items-center gap-2">
          <input
            aria-label="GameObject actif"
            type="checkbox"
            checked={obj.active}
            onChange={(e) => update({ active: e.target.checked })}
            className="w-4 h-4 flex-none"
          />
          <input
            aria-label="Nom du GameObject"
            className="field flex-1 min-w-0 font-semibold"
            value={obj.name}
            onChange={(e) => update({ name: e.target.value }, false)}
          />
          <span className="text-[11px] text-[var(--dim)] flex-none">{kindLabel(obj.kind)}</span>
        </div>
        <div className="insp-taglayer flex gap-2 mt-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--dim)] flex-1 min-w-0">
            Tag
            <select aria-label="Tag" className="field flex-1 min-w-0" value={obj.tag} onChange={(e) => update({ tag: e.target.value })}>
              {TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-[var(--dim)] flex-1 min-w-0">
            Layer
            <select aria-label="Layer" className="field flex-1 min-w-0" value={obj.layer} onChange={(e) => update({ layer: e.target.value })}>
              {LAYERS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
        </div>
        {isMeshKind(obj.kind) && row("Mesh Renderer", (
          <label className="flex items-center gap-1.5 text-xs text-[var(--dim)]">
            <input
              aria-label="Mesh Renderer activé"
              type="checkbox"
              className="w-4 h-4"
              checked={obj.rendererEnabled !== false}
              onChange={(e) => update({
                rendererEnabled: e.target.checked ? undefined : false,
              })}
            />
            {obj.rendererEnabled === false
              ? "désactivé : mesh direct masqué, enfants conservés (comme Unity)"
              : "activé"}
          </label>
        ))}
        {row("Parent", (
          <select
            aria-label="Parent"
            className="field flex-1 min-w-0"
            value={obj.parentId ?? ""}
            onChange={(e) => props.setParent(e.target.value || null)}
          >
            <option value="">(aucun — racine)</option>
            {scene.objects.filter((o) => !forbidden.has(o.id)).map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        ))}
      </div>

      {sdkPrefabById(obj.sdkPrefabId) && section("sdk-prefab", `Prefab SDK — ${sdkPrefabById(obj.sdkPrefabId)?.label}`, (
        <div className="text-[11.5px] text-[var(--dim)] space-y-1">
          <p>{sdkPrefabById(obj.sdkPrefabId)?.description}</p>
          <p className="mono break-all">{sdkPrefabById(obj.sdkPrefabId)?.packagePath}</p>
          <p>
            Instance placeholder : composants préconfigurés ci-dessous, réglables comme les autres.
            À l'export, le README et le placeholder .unity référencent le prefab d'origine du package
            com.vrchat.worlds à glisser dans Unity à la place de cet objet.
          </p>
          <p>{sdkPrefabById(obj.sdkPrefabId)?.setupNote}</p>
        </div>
      ), [
        { label: "Détacher du prefab SDK (objet libre)", action: () => update({ sdkPrefabId: undefined }) },
      ])}

      {section("transform", "Transform", (
        <>
          <Vec3Field label="Position" value={obj.pos} onCommit={(pos) => update({ pos })} />
          <Vec3Field label="Rotation" value={obj.rot} onCommit={(rot) => update({ rot })} />
          <Vec3Field label="Scale" value={obj.scale} onCommit={(scale) => update({ scale })} />
        </>
      ), [
        { label: "Reset", action: () => update({ pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }) },
      ])}

      {isMeshKind(obj.kind) && (() => {
        const material = normalizeMaterial(obj.material, obj.kind);
        const spec = shaderSpec(material.shaderId);
        // Toute édition détache le .mat d'origine importé (un .mat
        // régénéré partira à l'export) et synchronise le slot 0 des
        // multi-matériaux.
        const setMaterial = (patch: Partial<MaterialSettings>, undo = true) => {
          const next = {
            ...material, ...patch,
            sourceMaterialGuid: "", sourceMaterialName: "",
          };
          update({
            material: next,
            ...(obj.materials?.length ? {
              materials: obj.materials.map((slot, i) => (i === 0
                ? { ...slot, settings: next } : slot)),
            } : {}),
          }, undo);
        };
        const setSlot0Field = (
          patch: { color?: string; roughness?: number; metalness?: number },
        ) => {
          const next = {
            ...material, sourceMaterialGuid: "", sourceMaterialName: "",
          };
          update({
            ...patch,
            material: next,
            ...(obj.materials?.length ? {
              materials: obj.materials.map((slot, i) => (i === 0
                ? { ...slot, ...patch, settings: next } : slot)),
            } : {}),
          }, false);
        };
        const groups = [...new Set(SHADER_CATALOG.map((sh) => sh.group))] as ShaderGroup[];
        const slider = (
          label: string, aria: string, value: number, min: number, max: number, step: number,
          onChange: (v: number) => void,
        ) => row(label, (
          <span className="flex items-center gap-2 flex-1 min-w-0">
            <input aria-label={aria} type="range" min={min} max={max} step={step} className="flex-1 min-w-0"
              value={value} onChange={(e) => onChange(Number(e.target.value))} />
            <span className="mono text-[11px] w-9 text-right flex-none">{value.toFixed(2)}</span>
          </span>
        ));
        const customIssues = material.shaderId === "custom" ? validateCustomShader(material) : [];
        return section("renderer", "Mesh Renderer", (
          <>
            {row("Material", <span className="mono text-[11.5px] text-[var(--dim)] break-all">{materialName(obj)}.mat</span>)}
            {(material.sourceMaterialName || material.sourceShaderName) && (
              <p className="text-[11.5px] leading-snug text-[var(--dim)] py-1">
                Matériau importé du projet Unity
                {material.sourceMaterialName ? ` : ${material.sourceMaterialName}` : ""}
                {material.sourceShaderName ? ` (shader ${material.sourceShaderName})` : ""}
                . Non édité, le .mat d'origine est réinclus tel quel à
                l'export ; toute édition régénère un .mat équivalent.
              </p>
            )}
            {(material.normalTextureName || material.emissionTextureName
              || (material.extraTextureSlots?.length ?? 0) > 0
              || (material.terrainLayers?.length ?? 0) > 0) && (
              <div className="text-[11.5px] leading-snug text-[var(--dim)] py-1 space-y-0.5">
                {material.normalTextureName && (
                  <p>Normal map : <span className="mono">{material.normalTextureName}</span> (×{material.normalScale})</p>
                )}
                {material.emissionTextureName && (
                  <p>Émission map : <span className="mono">{material.emissionTextureName}</span></p>
                )}
                {(material.extraTextureSlots ?? []).map((slot) => (
                  <p key={slot.property}>
                    {slot.property} : <span className="mono">{slot.textureName || "texture importée"}</span>
                  </p>
                ))}
                {(material.terrainLayers ?? []).map((layer, i) => (
                  <p key={`${layer.textureId}-${i}`}>
                    Couche terrain {i + 1} : <span className="mono">{layer.textureName || "texture importée"}</span>
                    {" "}(tiling {layer.tilingX.toFixed(1)}×{layer.tilingY.toFixed(1)})
                  </p>
                ))}
              </div>
            )}
            {(obj.materials?.length ?? 0) > 1 && (
              <div className="text-[11.5px] leading-snug text-[var(--dim)] py-1 space-y-0.5">
                <p className="font-semibold text-[var(--text)]">
                  Multi-matériaux ({obj.materials?.length} slots, sous-meshes)
                </p>
                {objectMaterialSlots(obj).map((slot, i) => (
                  <p key={i}>
                    Slot {i} : {slot.settings.sourceMaterialName || slot.color}
                    {slot.settings.textureName
                      ? <> — <span className="mono">{slot.settings.textureName}</span></>
                      : ""}
                    {i === 0 ? " (édité ci-dessous)" : ""}
                  </p>
                ))}
              </div>
            )}
            {row("Shader", (
              <select
                aria-label="Shader du matériau"
                className="field flex-1 min-w-0"
                value={material.shaderId}
                onChange={(e) => setMaterial({ shaderId: e.target.value })}
              >
                {groups.map((group) => (
                  <optgroup key={group} label={group}>
                    {SHADER_CATALOG.filter((sh) => sh.group === group).map((sh) => (
                      <option key={sh.id} value={sh.id}>{sh.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ))}
            <p className="text-[11.5px] leading-snug text-[var(--dim)] py-1">
              <span className={spec.platform === "quest"
                ? "text-emerald-300 font-semibold" : "text-amber-300 font-semibold"}>
                {spec.platform === "quest" ? "Quest OK (VRChat/Mobile)" : "PC"}
              </span>
              {" — "}{spec.description}
            </p>
            {row("Color", (
              <span className="flex items-center gap-2 flex-1">
                <input aria-label="Couleur du matériau" type="color" className="w-9 h-6 bg-transparent cursor-pointer" value={obj.color} onChange={(e) => setSlot0Field({ color: e.target.value })} />
                <span className="mono text-[11.5px]">{obj.color}</span>
              </span>
            ))}
            {row("Texture", (
              <select
                aria-label="Texture du matériau"
                className="field flex-1 min-w-0"
                value={material.textureId}
                onChange={(e) => setMaterial({ textureId: e.target.value })}
              >
                <option value="">Aucune (couleur unie)</option>
                <option value={DEFAULT_GROUND_TEXTURE_ID}>{DEFAULT_GROUND_TEXTURE_LABEL}</option>
                {material.textureId.startsWith("imported:tex:") && (
                  <option value={material.textureId}>
                    {material.textureName
                      || `Texture importée ${material.textureId.slice("imported:tex:".length, "imported:tex:".length + 8)}…`}
                  </option>
                )}
              </select>
            ))}
            {material.textureId === DEFAULT_GROUND_TEXTURE_ID && (
              <p className="text-[11.5px] leading-snug text-[var(--dim)] py-1">
                Damier gris carrelé, logos Udon et TypeScript en alternance
                (texture du sol par défaut, générée procéduralement).
                Color la teinte, Tiling règle la taille des carreaux ;
                à l'export, elle part en Assets/Textures/ référencée
                par le matériau.
              </p>
            )}
            {spec.props.includes("opacity") && slider("Opacity", "Opacité du matériau",
              material.opacity, 0, 1, 0.01, (v) => setMaterial({ opacity: v }, false))}
            {spec.props.includes("smoothness") && slider("Roughness", "Roughness",
              obj.roughness, 0, 1, 0.01, (v) => setSlot0Field({ roughness: v }))}
            {spec.props.includes("metallic") && slider("Metalness", "Metalness",
              obj.metalness, 0, 1, 0.01, (v) => setSlot0Field({ metalness: v }))}
            {spec.props.includes("cutoff") && slider("Alpha Cutoff", "Alpha cutoff",
              material.cutoff, 0, 1, 0.01, (v) => setMaterial({ cutoff: v }, false))}
            {spec.props.includes("emission") && (
              <>
                {row("Emission", (
                  <span className="flex items-center gap-2 flex-1">
                    <input aria-label="Couleur d'émission" type="color" className="w-9 h-6 bg-transparent cursor-pointer"
                      value={material.emissionColor}
                      onChange={(e) => setMaterial({ emissionColor: e.target.value }, false)} />
                    <span className="mono text-[11.5px]">{material.emissionColor}</span>
                  </span>
                ))}
                {slider("Emission ×", "Intensité d'émission",
                  material.emissionIntensity, 0, 4, 0.05, (v) => setMaterial({ emissionIntensity: v }, false))}
              </>
            )}
            {spec.props.includes("tiling") && row("Tiling", (
              <span className="flex items-center gap-1.5 flex-1 min-w-0">
                <input aria-label="Tiling X" type="number" min={0.01} max={100} step={0.1} className="field flex-1 min-w-0"
                  value={material.tilingX}
                  onChange={(e) => setMaterial({ tilingX: Math.max(0.01, Number(e.target.value) || 1) }, false)} />
                <span className="text-[var(--dim)]">×</span>
                <input aria-label="Tiling Y" type="number" min={0.01} max={100} step={0.1} className="field flex-1 min-w-0"
                  value={material.tilingY}
                  onChange={(e) => setMaterial({ tilingY: Math.max(0.01, Number(e.target.value) || 1) }, false)} />
              </span>
            ))}
            {spec.props.includes("tiling") && row("Offset", (
              <span className="flex items-center gap-1.5 flex-1 min-w-0">
                <input aria-label="Offset X" type="number" min={-100} max={100} step={0.1} className="field flex-1 min-w-0"
                  value={material.offsetX}
                  onChange={(e) => setMaterial({ offsetX: Number(e.target.value) || 0 }, false)} />
                <span className="text-[var(--dim)]">,</span>
                <input aria-label="Offset Y" type="number" min={-100} max={100} step={0.1} className="field flex-1 min-w-0"
                  value={material.offsetY}
                  onChange={(e) => setMaterial({ offsetY: Number(e.target.value) || 0 }, false)} />
              </span>
            ))}
            {material.shaderId === "custom" && (
              <div className="pt-1">
                {normalizeCustomShaders(scene.customShaders).length > 0 && row("Shader du projet", (
                  <select
                    aria-label="Shader custom du projet"
                    className="field flex-1 min-w-0"
                    value={normalizeCustomShaders(scene.customShaders)
                      .some((a) => a.name === material.customShaderName)
                      ? material.customShaderName : ""}
                    onChange={(e) => {
                      const asset = normalizeCustomShaders(scene.customShaders)
                        .find((a) => a.name === e.target.value);
                      if (asset) {
                        setMaterial({ customShaderName: asset.name, customShaderCode: asset.code });
                        props.log(`Shader custom du projet appliqué à ${obj.name} : ${asset.name} (Assets/Shaders/${customShaderAssetFileName(asset)}).`);
                      }
                    }}
                  >
                    <option value="">(copie embarquée ci-dessous)</option>
                    {normalizeCustomShaders(scene.customShaders).map((a) => (
                      <option key={a.id} value={a.name}>{a.name}</option>
                    ))}
                  </select>
                ))}
                {row("Nom ShaderLab", (
                  <input aria-label="Nom du shader custom" className="field flex-1 min-w-0 mono text-[11.5px]"
                    value={material.customShaderName}
                    onChange={(e) => setMaterial({ customShaderName: e.target.value }, false)} />
                ))}
                <textarea
                  aria-label="Code ShaderLab du shader custom"
                  className="field mono w-full mt-1.5 text-[11px] leading-snug"
                  rows={14}
                  spellCheck={false}
                  value={material.customShaderCode}
                  onChange={(e) => setMaterial({ customShaderCode: e.target.value }, false)}
                />
                {customIssues.length > 0 ? (
                  <ul className="text-[11.5px] text-amber-300 leading-snug py-1 list-disc pl-4">
                    {customIssues.map((issue) => <li key={issue}>{issue}</li>)}
                  </ul>
                ) : (
                  <p className="text-[11.5px] text-[var(--dim)] py-1">
                    Structure ShaderLab OK (contrôle de base ; la compilation réelle se fait dans Unity).
                    Exporté en Assets/Shaders/ et référencé par le matériau.
                    Crée et édite tes shaders custom dans le clone VS Code
                    (Assets/Shaders/*.shader) : ils reviennent ici comme
                    shaders du projet, applicables ci-dessus.
                  </p>
                )}
                <button
                  type="button"
                  className="btn !py-1 !px-2.5 text-[11.5px]"
                  onClick={() => setMaterial({
                    customShaderName: "Custom/MonShader",
                    customShaderCode: CUSTOM_SHADER_TEMPLATE,
                  })}
                >
                  Réinitialiser le template ShaderLab
                </button>
              </div>
            )}
          </>
        ), [
          { label: "Reset Material", action: () => update({ color: "#c8ccd4", roughness: 0.6, metalness: 0, material: normalizeMaterial(undefined, obj.kind), materials: undefined }) },
          { label: "Shader Quest recommandé (VRChat/Mobile/Standard Lite)", action: () => setMaterial({ shaderId: "vrc-standard-lite" }) },
        ]);
      })()}

      {isMeshKind(obj.kind) && obj.collider !== "none" && section("collider", `${obj.collider === "box" ? "Box" : obj.collider === "sphere" ? "Sphere" : "Capsule"} Collider`, (
        <>
          {row("Is Trigger", (
            <input aria-label="Is Trigger" type="checkbox" className="w-4 h-4" checked={obj.isTrigger} onChange={(e) => update({ isTrigger: e.target.checked })} />
          ))}
          {row("Type", (
            <select aria-label="Type de collider" className="field flex-1" value={obj.collider} onChange={(e) => update({ collider: e.target.value as GameObjectData["collider"] })}>
              <option value="box">Box Collider</option>
              <option value="sphere">Sphere Collider</option>
              <option value="capsule">Capsule Collider</option>
              <option value="none">Aucun</option>
            </select>
          ))}
        </>
      ), [
        { label: "Remove Component", action: () => update({ collider: "none" }) },
      ])}

      {obj.rigidbody.enabled && section("rigidbody", "Rigidbody", (
        <>
          <div className="field-row flex items-center gap-2 py-0.5">
            <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Mass</span>
            <NumField label="kg" value={obj.rigidbody.mass} onCommit={(mass) => update({ rigidbody: { ...obj.rigidbody, mass } })} />
          </div>
          {row("Use Gravity", (
            <input aria-label="Use Gravity" type="checkbox" className="w-4 h-4" checked={obj.rigidbody.gravity} onChange={(e) => update({ rigidbody: { ...obj.rigidbody, gravity: e.target.checked } })} />
          ))}
          {row("Is Kinematic", (
            <input aria-label="Is Kinematic" type="checkbox" className="w-4 h-4" checked={obj.rigidbody.kinematic} onChange={(e) => update({ rigidbody: { ...obj.rigidbody, kinematic: e.target.checked } })} />
          ))}
        </>
      ), [
        { label: "Remove Component", action: () => update({ rigidbody: { ...obj.rigidbody, enabled: false } }) },
      ])}

      {isLightKind(obj.kind) && section("light", "Light", (
        <>
          {row("Type", <span className="text-xs">{kindLabel(obj.kind)}</span>)}
          {row("Color", (
            <input aria-label="Couleur de la lumière" type="color" className="w-9 h-6 bg-transparent cursor-pointer" value={obj.light.color} onChange={(e) => update({ light: { ...obj.light, color: e.target.value } }, false)} />
          ))}
          <div className="field-row flex items-center gap-2 py-0.5">
            <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Intensity</span>
            <NumField label="I" value={obj.light.intensity} step={0.1} onCommit={(intensity) => update({ light: { ...obj.light, intensity } })} />
          </div>
          {obj.kind !== "dirLight" && (
            <div className="field-row flex items-center gap-2 py-0.5">
              <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Range</span>
              <NumField label="m" value={obj.light.range} step={0.5} onCommit={(range) => update({ light: { ...obj.light, range } })} />
            </div>
          )}
          {obj.kind === "spotLight" && (
            <div className="field-row flex items-center gap-2 py-0.5">
              <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Spot Angle</span>
              <NumField label="°" value={obj.light.angle} step={1} onCommit={(angle) => update({ light: { ...obj.light, angle } })} />
            </div>
          )}
        </>
      ))}

      {obj.kind === "camera" && section("camera", "Camera", (
        <div className="field-row flex items-center gap-2 py-0.5">
          <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Field of View</span>
          <NumField label="°" value={obj.cameraFov} step={1} onCommit={(cameraFov) => update({ cameraFov })} />
        </div>
      ))}

      {(vrc.sceneDescriptor.enabled || isVrcWorldObject(obj)) && section("vrc-desc", "VRC Scene Descriptor", (
        <>
          <div className="field-row flex items-center gap-2 py-0.5">
            <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Capacity</span>
            <NumField label="👥" value={vrc.sceneDescriptor.capacity} step={1} onCommit={(capacity) => update({ vrc: { ...vrc, sceneDescriptor: { ...vrc.sceneDescriptor, capacity } } })} />
          </div>
          <div className="field-row flex items-center gap-2 py-0.5">
            <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Respawn Y</span>
            <NumField label="m" value={vrc.sceneDescriptor.respawnHeight} step={1} onCommit={(respawnHeight) => update({ vrc: { ...vrc, sceneDescriptor: { ...vrc.sceneDescriptor, respawnHeight } } })} />
          </div>
          <p className="text-[11.5px] text-[var(--dim)]">{isVrcWorldObject(obj) ? "Porté par le prefab VRCWorld : le spawn, c'est ce Transform (ou son enfant Spawn Point). À l'export, glisse le vrai VRCWorld.prefab dans Unity — aucun descriptor à ajouter à la main." : "Spawns : ce Transform. Placeholder exporté ; dans Unity, ce descriptor est normalement porté par le prefab VRCWorld."}</p>
        </>
      ), isVrcWorldObject(obj) ? [] : [{ label: "Remove Component", action: () => update({ vrc: { ...vrc, sceneDescriptor: { ...vrc.sceneDescriptor, enabled: false } } }) }])}

      {vrc.pickup.enabled && section("vrc-pickup", "VRC Pickup", (
        <>
          <div className="field-row flex items-center gap-2 py-0.5">
            <span className="field-row-label text-xs text-[var(--dim)] w-[74px] flex-none">Proximity</span>
            <NumField label="m" value={vrc.pickup.proximity} step={0.05} onCommit={(proximity) => update({ vrc: { ...vrc, pickup: { ...vrc.pickup, proximity } } })} />
          </div>
          {row("Orientation", (
            <select aria-label="Orientation du pickup" className="field flex-1" value={vrc.pickup.orientation} onChange={(e) => update({ vrc: { ...vrc, pickup: { ...vrc.pickup, orientation: e.target.value as "Any" | "Grip" | "Gun" } } })}>
              <option value="Any">Any</option><option value="Grip">Grip</option><option value="Gun">Gun</option>
            </select>
          ))}
          <p className="text-[11.5px] text-[var(--dim)]">Requiert VRC Object Sync + Rigidbody + Collider.</p>
        </>
      ), [{ label: "Remove Component", action: () => update({ vrc: { ...vrc, pickup: { ...vrc.pickup, enabled: false } } }) }])}

      {VRC_COMPONENT_CATALOG
        .filter((spec) => !["sceneDescriptor", "pickup", "udonBehaviour"].includes(spec.key))
        .map((spec) => {
          if (!isVrcComponentEnabled(vrc, spec.key)) return null;
          const state = vrc[spec.key];
          const setField = (fieldKey: string, value: unknown) => {
            try {
              update({ vrc: applyVrcSettings(vrc, spec.key, { [fieldKey]: value }) });
            } catch (e) {
              props.log(e instanceof Error ? e.message : String(e), "warning");
            }
          };
          return section(`vrc-${spec.key}`, spec.label, (
            <>
              {spec.fields.map((field) => {
                const value = typeof state === "object"
                  ? (state as Record<string, unknown>)[field.key] : undefined;
                if (field.type === "number") {
                  return (
                    <div key={field.key} className="field-row flex items-center gap-2 py-0.5">
                      <span className="field-row-label text-xs text-[var(--dim)] w-[110px] flex-none">{field.label}</span>
                      <NumField label="·" ariaLabel={`${spec.label} ${field.label}`} value={typeof value === "number" ? value : 0}
                        step={field.step ?? 0.1}
                        onCommit={(v) => setField(field.key, v)} />
                    </div>
                  );
                }
                if (field.type === "boolean") {
                  return (
                    <div key={field.key}>{row(field.label, (
                      <input aria-label={`${spec.label} ${field.label}`} type="checkbox" className="w-4 h-4"
                        checked={value === true}
                        onChange={(e) => setField(field.key, e.target.checked)} />
                    ))}</div>
                  );
                }
                if (field.type === "select") {
                  return (
                    <div key={field.key}>{row(field.label, (
                      <select aria-label={`${spec.label} ${field.label}`} className="field flex-1 min-w-0"
                        value={typeof value === "string" ? value : (field.options?.[0] ?? "")}
                        onChange={(e) => setField(field.key, e.target.value)}>
                        {(field.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ))}</div>
                  );
                }
                return (
                  <div key={field.key}>{row(field.label, (
                    <input aria-label={`${spec.label} ${field.label}`} className="field flex-1 min-w-0"
                      key={typeof value === "string" ? value : ""}
                      defaultValue={typeof value === "string" ? value : ""}
                      onBlur={(e) => { if (e.target.value !== value) setField(field.key, e.target.value); }}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                  ))}</div>
                );
              })}
              <p className="text-[11.5px] text-[var(--dim)]">{spec.description} Placeholder documenté à l'export.</p>
            </>
          ), [{ label: "Remove Component", action: () => update({ vrc: setVrcComponentEnabled(vrc, spec.key, false) }) }]);
        })}

      {(vrc.udonBehaviour || obj.scriptId) && section("udon", "Udon Behaviour", (
        <>
          {row("Script", (
            <select
              aria-label="Script attaché"
              className="field flex-1 min-w-0"
              value={obj.scriptId ?? ""}
              onChange={(e) => props.attachScript(e.target.value || null)}
            >
              <option value="">(aucun — placeholder exporté)</option>
              {(scene.scripts ?? []).map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}.{sc.language === "typescript" ? "ts → Udon#" : "cs Udon#"}
                </option>
              ))}
            </select>
          ))}
          <p className="text-[11.5px] text-[var(--dim)]">
            {obj.scriptId
              ? "À l'export, ce composant référence le .cs du script dans Assets/Scripts/ (converti depuis TypeScript ou Udon# direct tel quel)."
              : "Aucun script attaché : placeholder documenté à l'export. Crée un script dans l'onglet Scripts puis attache-le ici."}
          </p>
          {obj.scriptId && (() => {
            // Interaction paramétrable : méthode, fonction du script
            // appelée, texte, distance, touche — persistés dans le
            // projet, synchronisés en room, reportés à l'export.
            const attached = (scene.scripts ?? []).find((sc) => sc.id === obj.scriptId);
            const settings = normalizeInteraction(obj.interaction);
            const methods = attached ? listScriptMethods(attached).filter((m) => m.paramCount === 0) : [];
            const resolved = attached ? resolveInteractionFunction(listScriptMethods(attached), settings) : null;
            const patch = (partial: Partial<InteractionSettings>) =>
              update({ interaction: { ...settings, ...partial } });
            const methodHint = INTERACTION_METHODS.find((m) => m.id === settings.method)?.hint ?? "";
            return (
              <div className="mt-2 border-t border-[var(--border)] pt-2">
                <p className="text-xs font-semibold mb-1">Interaction (simulation Play)</p>
                {row("Méthode", (
                  <select
                    aria-label="Méthode d'interaction"
                    className="field flex-1 min-w-0"
                    value={settings.method}
                    onChange={(e) => patch({ method: e.target.value as InteractionMethod })}
                  >
                    {INTERACTION_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                ))}
                {row("Fonction", (
                  <select
                    aria-label="Fonction du script appelée"
                    className="field flex-1 min-w-0"
                    value={settings.functionName}
                    onChange={(e) => patch({ functionName: e.target.value })}
                  >
                    <option value="">Automatique{resolved ? ` (${resolved})` : ""}</option>
                    {methods.map((m) => (
                      <option key={m.name} value={m.name}>{m.name}()</option>
                    ))}
                    {settings.functionName && !methods.some((m) => m.name === settings.functionName) && (
                      <option value={settings.functionName}>{settings.functionName}() — introuvable dans le script</option>
                    )}
                  </select>
                ))}
                {row("Texte", (
                  <input
                    aria-label="Texte d'interaction"
                    className="field flex-1 min-w-0"
                    placeholder="InteractionText du script si vide"
                    value={settings.text}
                    onChange={(e) => patch({ text: e.target.value })}
                  />
                ))}
                {row("Distance", (
                  <span className="flex items-center gap-1.5 flex-1 min-w-0">
                    <input
                      aria-label="Distance max d'interaction en mètres"
                      className="field w-20"
                      type="number" min={0.5} max={30} step={0.5}
                      value={settings.maxDistance}
                      onChange={(e) => patch({ maxDistance: Math.min(30, Math.max(0.5, Number(e.target.value) || 6)) })}
                    />
                    <span className="text-[11px] text-[var(--dim)]">m max</span>
                  </span>
                ))}
                {settings.method === "key" && row("Touche", (
                  <input
                    aria-label="Touche d'interaction"
                    className="field w-16 uppercase"
                    maxLength={1}
                    value={settings.key}
                    onChange={(e) => {
                      const key = e.target.value.trim().toUpperCase();
                      if (/^[A-Z0-9]$/.test(key)) patch({ key });
                    }}
                  />
                ))}
                <p className="text-[11.5px] text-[var(--dim)] mt-1">{methodHint}</p>
                {!resolved && (
                  <p className="text-[11.5px] text-amber-300 mt-1">
                    Aucune fonction sans paramètre trouvée dans le script : l'objet ne sera pas interactif en Play.
                  </p>
                )}
              </div>
            );
          })()}
          {obj.scriptFields && Object.keys(obj.scriptFields).length > 0 && (
            <div className="mt-2 border-t border-[var(--border)] pt-2">
              <p className="text-xs font-semibold mb-1">Champs du script (valeurs Unity)</p>
              {Object.entries(obj.scriptFields).map(([fieldName, fieldValue]) => (
                <div key={fieldName} className="field-row flex items-center gap-2 py-0.5">
                  <span className="field-row-label mono text-[11px] text-[var(--dim)] w-[110px] flex-none break-all">{fieldName}</span>
                  <input
                    aria-label={`Champ du script ${fieldName}`}
                    className="field flex-1 min-w-0 mono text-[11.5px]"
                    defaultValue={fieldValue}
                    onBlur={(e) => {
                      if (e.target.value !== fieldValue) {
                        update({
                          scriptFields: { ...obj.scriptFields, [fieldName]: e.target.value },
                        });
                      }
                    }}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                  />
                </div>
              ))}
              <p className="text-[11.5px] text-[var(--dim)] mt-1">
                Relus à l'import du projet Unity (modifications d'instance de prefab comprises), réexportés avec le placeholder Udon — à rebrancher sur les champs publics du script dans Unity.
              </p>
            </div>
          )}
          <button type="button" className="btn !py-0.5 !px-2 text-[11px] mt-1" onClick={() => props.openScripts(obj.scriptId)}>
            Ouvrir l'onglet Scripts
          </button>
        </>
      ), [{ label: "Remove Component", action: () => { props.attachScript(null); update({ vrc: { ...vrc, udonBehaviour: false } }); } }])}

      {(obj.meshAsset || obj.lodLevel !== undefined || obj.rect || obj.spriteSize) && (
        <div className="px-3 py-2 text-[12px] border-t border-[var(--border)]">
          <div className="font-semibold">{obj.meshAsset ? "Mesh importé" : obj.rect ? "RectTransform" : obj.spriteSize ? "SpriteRenderer" : "LODGroup"}</div>
          {obj.rect && (
            <div className="text-[var(--dim)] mt-1">
              Ancres ({obj.rect.anchorMin.join(", ")}) → ({obj.rect.anchorMax.join(", ")}),
              position ancrée ({obj.rect.anchoredPosition.join(", ")}),
              taille ({obj.rect.sizeDelta.join(" × ")}),
              pivot ({obj.rect.pivot.join(", ")}). La position ci-dessus est celle du
              pivot, recalculée comme Unity ; déplacer l'objet met à jour
              la position ancrée à l'export.
            </div>
          )}
          {obj.spriteSize && (
            <div className="text-[var(--dim)] mt-1">
              Sprite {obj.spriteSize.join(" × ")} m (échelle locale comprise dans
              l'échelle ci-dessus, flip en signe).
            </div>
          )}
          {obj.meshAsset && (
            <div className="text-[var(--dim)] break-all">
              {obj.meshAsset.name}
              {obj.meshAsset.sourcePath ? ` — ${obj.meshAsset.sourcePath}` : ""}
              {obj.meshAsset.triangleCount ? ` · ${obj.meshAsset.triangleCount} triangles` : ""}
            </div>
          )}
          {obj.meshAsset?.unresolved && (
            <div className="text-amber-300 mt-1">
              Placeholder orange toujours visible à l'échelle des bounds : {obj.meshAsset.unresolved}
            </div>
          )}
          {obj.meshAsset?.skinned && (
            <div className="text-[var(--dim)] mt-1">
              SkinnedMeshRenderer : pose de repos affichée, skinning et animations non rejoués dans l'aperçu.
            </div>
          )}
          {obj.lodLevel !== undefined && (
            <div className="text-[var(--dim)] mt-1">
              LODGroup : niveau LOD{obj.lodLevel}
              {obj.lodPreviewHidden
                ? " — masqué dans l'aperçu (seul le niveau le plus fin s'affiche, comme Unity de près ; l'objet reste dans la Hierarchy et à l'export)."
                : " — niveau affiché dans l'aperçu."}
            </div>
          )}
        </div>
      )}

      {/* Add Component, comme Unity */}
      <div className="p-3 relative">
        <button type="button" className="btn w-full justify-center" onClick={(e) => { e.stopPropagation(); props.setAddCompOpen(!props.addCompOpen); }}>
          Add Component
        </button>
        {props.addCompOpen && (
          <div className="absolute left-3 right-3 bottom-full z-50 bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm" onClick={(e) => e.stopPropagation()}>
            <div className="p-2 border-b border-[var(--border)]">
              <input
                aria-label="Rechercher un composant"
                className="field w-full"
                placeholder="Rechercher un composant… (physbone, pool, canvas…)"
                value={addCompSearch}
                onChange={(e) => setAddCompSearch(e.target.value)}
              />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto">
              <MenuList
                close={() => props.setAddCompOpen(false)}
                items={[
                  { label: "Box Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "box" }) },
                  { label: "Sphere Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "sphere" }) },
                  { label: "Capsule Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "capsule" }) },
                  { label: "Rigidbody", action: () => update({ rigidbody: { ...obj.rigidbody, enabled: true } }) },
                  ...VRC_COMPONENT_CATALOG.map((spec) => ({
                    label: `${spec.label}${isVrcComponentEnabled(vrc, spec.key) ? " ✓" : ""}`,
                    action: () => update({
                      vrc: setVrcComponentEnabled(vrc, spec.key, true),
                      ...(spec.key === "mirror" ? { layer: "MirrorReflection" } : {}),
                    }),
                  })),
                ].filter((item) => !addCompSearch.trim()
                  || item.label.toLowerCase().includes(addCompSearch.trim().toLowerCase()))}
              />
            </div>
          </div>
        )}
        <button
          type="button"
          className="btn w-full justify-center mt-2 text-red-300"
          onClick={() => props.log("Utilise Suppr ou clic droit > Delete dans la Hierarchy pour supprimer ce GameObject.")}
        >
          <Trash2 size={13} /> Delete GameObject (Suppr)
        </button>
      </div>
    </div>
  );
}
