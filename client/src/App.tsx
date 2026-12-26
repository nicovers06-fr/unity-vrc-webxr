// Éditeur de map Unity WebXR / VRChat — disposition, UX, UI et DX calquées sur
// l'éditeur Unity par défaut : menus File/Edit/Assets/GameObject/Component/
// Window/Help, Hierarchy à gauche, Scene/Game au centre, Inspector à droite,
// Project + Console (+ Room) en bas, raccourcis Q/W/E/R, Ctrl+D, Ctrl+Z/Y, F…
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Box, Camera, Check, ChevronDown, ChevronRight, Circle, Copy, Download, Eye, EyeOff,
  File, Flag, Folder, Hand, Headset, Lightbulb, Magnet, Mic, MicOff, MoreVertical, Move,
  Minus, Pause, Play, Plus, RotateCw, Save, Scale, Search, Settings, StepForward, Trash2,
  Undo2, Redo2, Upload, Users, Volume2, X,
} from "lucide-react";
import { Editor3D, VR_CONTROL_LINES, xrBlockedByPermissionsPolicy, type Presence, type ToolMode } from "./Editor3D";
import {
  LAYERS, TAGS, UNITY_REFERENCE_LABEL, buildUnityExport, cleanProjectName, defaultScene, descendants, downloadBlob, emptyScene, isLightKind,
  isMeshKind, kindLabel, makeObject, materialName, newId, parseSceneJson, parseUnityYaml,
  validateVRChat, vrcBudgets, zipFiles, type GameObjectData, type Kind, type SceneData, type Vec3,
} from "./model";
import { RoomNetwork, type DataMessage, type PeerInfo } from "./network";
import { api } from "./api";
import { FIELDS } from "./fields";

type LogType = "log" | "warning" | "error";
interface LogEntry { id: number; type: LogType; text: string; time: string }
interface MenuItem { label: string; shortcut?: string; action?: () => void; disabled?: boolean; sep?: boolean; children?: MenuItem[]; checked?: boolean }
interface Prefab { name: string; data: GameObjectData }

const PLAYER_COLORS = ["#ff7a1a", "#2dd4ee", "#4ade80", "#f472b6", "#facc15", "#a78bfa", "#fb7185", "#38bdf8"];
// Persistance : base intégrée de l'espace via les actions serveur
// (loadWorkspace / saveProject / savePreferences). Aucun stockage navigateur :
// c'était lui qui bloquait la publication du lien public de l'espace.

function NumField({ label, value, onCommit, step = 0.1 }: { label: string; value: number; onCommit: (v: number) => void; step?: number }) {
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
        aria-label={label}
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
    <div className="flex items-center gap-2 py-0.5">
      <span className="text-xs text-[var(--dim)] w-[74px] flex-none">{label}</span>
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
              <div className="absolute left-full top-0 z-50 bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm">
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

export function App() {
  const [scene, setSceneState] = useState<SceneData>(() => defaultScene());
  // null = pas encore chargé ; true = propriétaire (persistance serveur) ;
  // false = invité du lien public (session seulement, voir saveProject).
  const [isOwner, setIsOwner] = useState<boolean | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<ToolMode>("translate");
  const [snapOn, setSnapOn] = useState(false);
  const [snapInc, setSnapInc] = useState(0.5);
  const [playState, setPlayState] = useState<"edit" | "play" | "paused">("edit");
  const [centerTab, setCenterTab] = useState<"scene" | "game">("scene");
  const [bottomTab, setBottomTab] = useState<"project" | "console" | "room" | "vrcsdk">("project");
  const [showHierarchy, setShowHierarchy] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showBottom, setShowBottom] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<"none" | "hierarchy" | "inspector" | "bottom">("none");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logFilters, setLogFilters] = useState<Record<LogType, boolean>>({ log: true, warning: true, error: true });
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState(0);
  const menuHoverSwitch = useRef<{ name: string; at: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string | null } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [hierSearch, setHierSearch] = useState("");
  const [projectFolder, setProjectFolder] = useState("Assets");
  const [compOpen, setCompOpen] = useState<Record<string, boolean>>({});
  const [compMenu, setCompMenu] = useState<string | null>(null);
  const [addCompOpen, setAddCompOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [vrHelpOpen, setVrHelpOpen] = useState(false);
  // Vrai quand la fenêtre intégrée qui héberge l'éditeur n'a pas la
  // permission WebXR (xr-spatial-tracking) : « Entrer en VR » guide alors
  // vers l'ouverture plein écran (message français + erreur brute gardée).
  const [vrBlocked] = useState(() => xrBlockedByPermissionsPolicy());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  // File > New Project… : formulaire (nom + modèle) puis confirmation
  // explicite avant de remplacer le projet courant.
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("Nouvelle map VRChat");
  const [newProjectTemplate, setNewProjectTemplate] = useState<"vrchat" | "empty">("vrchat");
  const [newProjectStep, setNewProjectStep] = useState<"form" | "confirm">("form");
  const [newProjectError, setNewProjectError] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);

  const [pseudo, setPseudo] = useState("");
  const [playerColor, setPlayerColor] = useState(PLAYER_COLORS[0] as string);
  const [relayUrl, setRelayUrl] = useState("");
  // Vrai quand l'éditeur est servi par le serveur auto-hébergé
  // (node server/standalone.mjs : front + back, un seul port) : le relais
  // WebSocket de la même origine (/relay) est alors utilisé par défaut.
  const [standalone, setStandalone] = useState(false);
  const [turnUrl, setTurnUrl] = useState("");
  const [turnUser, setTurnUser] = useState("");
  const [turnCred, setTurnCred] = useState("");
  const [joinCode, setJoinCode] = useState("");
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

  const containerRef = useRef<HTMLDivElement>(null);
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logId = useRef(0);
  // Persistance serveur : rien n'est sauvegardé avant la fin du chargement
  // initial (sinon la scène par défaut écraserait le projet sauvegardé), et
  // seul le propriétaire persiste (un invité reste en session).
  const hydratedRef = useRef(false);
  const isOwnerRef = useRef<boolean | null>(null);
  const initialSceneRef = useRef(scene);
  const prefabsRef = useRef(prefabs);
  const blueprintRef = useRef(blueprintId);

  sceneRef.current = scene;
  selectedRef.current = selectedId;
  playRef.current = playState;
  isOwnerRef.current = isOwner;
  prefabsRef.current = prefabs;
  blueprintRef.current = blueprintId;

  const log = useCallback((text: string, type: LogType = "log") => {
    logId.current += 1;
    const time = new Date().toLocaleTimeString("fr-FR");
    setLogs((prev) => [...prev.slice(-299), { id: logId.current, type, text, time }]);
  }, []);

  const enterVR = useCallback(async () => {
    const spawn = sceneRef.current.objects.find((o) => o.kind === "spawn");
    const result = await editorRef.current?.enterVR(spawn?.pos);
    if (result === "blocked") setVrHelpOpen(true);
  }, []);

  const selected = scene.objects.find((o) => o.id === selectedId) ?? null;

  const setScene = useCallback((next: SceneData, opts?: { undo?: boolean; remote?: boolean }) => {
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
    setScene(fn(sceneRef.current), { undo });
  }, [setScene]);

  const updateObject = useCallback((id: string, patch: Partial<GameObjectData>, undo = true) => {
    mutate((s) => ({ ...s, objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }), undo);
  }, [mutate]);

  // ---- Chargement du projet + préférences (base intégrée de l'espace) ----
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const ws = await api.loadWorkspace({});
          if (cancelled) return;
          if (ws.sceneJson && sceneRef.current === initialSceneRef.current) {
            try {
              const loaded = parseSceneJson(ws.sceneJson);
              sceneRef.current = loaded;
              setSceneState(loaded);
              log(`Projet chargé depuis l'espace : ${loaded.name} (${loaded.objects.length} GameObjects).`);
            } catch { log("Projet sauvegardé illisible : scène par défaut conservée.", "warning"); }
          }
          try {
            const parsed = JSON.parse(ws.prefabsJson) as Prefab[];
            if (Array.isArray(parsed)) setPrefabs((prev) => (prev.length ? prev : parsed));
          } catch { /* prefabs illisibles : liste vide */ }
          setBlueprintId((prev) => prev || ws.blueprintId);
          setPseudo((prev) => prev || ws.pseudo);
          setPlayerColor((prev) => (prev === PLAYER_COLORS[0] && ws.color ? ws.color : prev));
          setRelayUrl((prev) => prev || ws.relayUrl);
          setTurnUrl((prev) => prev || ws.turnUrl);
          setTurnUser((prev) => prev || ws.turnUser);
          setTurnCred((prev) => prev || ws.turnCred);
          setIsOwner(ws.isOwner);
          isOwnerRef.current = ws.isOwner;
          setStandalone(ws.standalone);
          if (ws.standalone) {
            log("Mode auto-hébergé : front + back servis par le même serveur Node, sur un seul port. Relais WebSocket automatique sur /relay (même origine), sauf URL configurée dans Edit > Preferences.");
          }
          hydratedRef.current = true;
          if (!ws.isOwner) {
            log("Session invité : tu pars de la scène par défaut et tes éditions restent dans cette session (exporte le zip/JSON, ou rejoins une room avec son code pour recevoir et conserver la map côté serveur).", "warning");
          }
          return;
        } catch (err) {
          if (attempt === 1 && !cancelled) {
            hydratedRef.current = true;
            setIsOwner(false);
            log(`Chargement du projet impossible : ${err instanceof Error ? err.message : String(err)}`, "error");
          } else {
            await new Promise((r) => window.setTimeout(r, 1500));
          }
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Moteur 3D ----
  useEffect(() => {
    if (!containerRef.current) return;
    const editor = new Editor3D(containerRef.current, {
      onSelect: (id) => setSelectedId(id),
      onTransform: (id, pos, rot, scale, commit) => {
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
      onLog: log,
    });
    editorRef.current = editor;
    const ro = new ResizeObserver(() => editor.resize());
    ro.observe(containerRef.current);
    log("Éditeur prêt. Scène chargée : " + sceneRef.current.name + " (" + sceneRef.current.objects.length + " GameObjects).");
    return () => { ro.disconnect(); editor.dispose(); editorRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { editorRef.current?.sync(scene, selectedId); }, [scene, selectedId, tool, playState]);
  useEffect(() => { editorRef.current?.setTool(tool); }, [tool]);
  useEffect(() => { editorRef.current?.setSnap(snapOn ? snapInc : 0); }, [snapOn, snapInc]);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !networkRef.current) return;
    editor.syncAvatars([...presences.values()], networkRef.current.peerId);
  }, [presences]);

  // Autosave du projet dans la base intégrée de l'espace (propriétaire
  // uniquement, après chargement initial, hors Play) + diffusion multi.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (hydratedRef.current && isOwnerRef.current === true && playRef.current === "edit") {
        void api.saveProject({ sceneJson: JSON.stringify(sceneRef.current) }).catch(() => undefined);
      }
    }, 800);
    const net = networkRef.current;
    if (net && roomCode && Date.now() > applyingRemoteUntil.current && playRef.current === "edit") {
      if (broadcastTimer.current) window.clearTimeout(broadcastTimer.current);
      broadcastTimer.current = window.setTimeout(() => {
        net.broadcast({ t: "scene", sceneJson: JSON.stringify(sceneRef.current) });
      }, 180);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void net.saveScene(JSON.stringify(sceneRef.current)).then((v) => { if (v) knownSceneVersion.current = v; });
      }, 1400);
    }
    return () => window.clearTimeout(t);
  }, [scene, roomCode, isOwner]);

  // Préférences persistées côté serveur (propriétaire uniquement) ; pour un
  // invité elles restent en mémoire de session.
  useEffect(() => {
    if (!hydratedRef.current || isOwnerRef.current !== true) return;
    const t = window.setTimeout(() => {
      void api.savePreferences({ pseudo, relayUrl, turnUrl, turnUser, turnCred, color: playerColor }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [pseudo, relayUrl, turnUrl, turnUser, turnCred, playerColor, isOwner]);

  // Blueprint ID persisté avec le projet (propriétaire uniquement).
  useEffect(() => {
    if (!hydratedRef.current || isOwnerRef.current !== true) return;
    const t = window.setTimeout(() => {
      void api.saveProject({ blueprintId }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [blueprintId, isOwner]);

  // ---- Actions d'édition (DX Unity) ----
  const createObject = useCallback((kind: Kind, parentId: string | null = null, pos?: Vec3) => {
    const obj = makeObject(kind, sceneRef.current, parentId);
    if (pos) obj.pos = pos;
    mutate((s) => ({ ...s, objects: [...s.objects, obj] }));
    setSelectedId(obj.id);
    if (parentId) setExpanded((prev) => new Set(prev).add(parentId));
    log(`GameObject créé : ${obj.name} (${kindLabel(kind)}).`);
  }, [mutate, log]);

  const deleteObject = useCallback((id: string) => {
    const ids = new Set([id, ...descendants(sceneRef.current, id)]);
    const name = sceneRef.current.objects.find((o) => o.id === id)?.name;
    mutate((s) => ({ ...s, objects: s.objects.filter((o) => !ids.has(o.id)) }));
    if (selectedRef.current && ids.has(selectedRef.current)) setSelectedId(null);
    log(`Supprimé : ${name ?? id} (${ids.size} GameObject${ids.size > 1 ? "s" : ""}).`);
  }, [mutate, log]);

  const duplicateObject = useCallback((id: string) => {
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
  }, [mutate, log]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(JSON.stringify(sceneRef.current));
    setScene(parseSceneJson(prev));
    setHistoryTick((t) => t + 1);
    log("Undo.");
  }, [setScene, log]);
  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(JSON.stringify(sceneRef.current));
    setScene(parseSceneJson(next));
    setHistoryTick((t) => t + 1);
    log("Redo.");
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

  const saveLocal = useCallback(() => {
    if (!hydratedRef.current) {
      log("Chargement du projet en cours : réessaie dans un instant.", "warning");
      return;
    }
    if (isOwnerRef.current !== true) {
      log("Session invité : le projet n'est pas sauvegardé dans l'espace. Exporte le zip VRChat ou la scène en JSON (File), ou rejoins une room pour conserver la scène côté serveur.", "warning");
      setNotice("Session invité : exporte le zip/JSON ou rejoins une room pour conserver la scène.");
      return;
    }
    void api.saveProject({
      sceneJson: JSON.stringify(sceneRef.current),
      prefabsJson: JSON.stringify(prefabsRef.current),
      blueprintId: blueprintRef.current,
    }).then((res) => {
      if (res.ok) {
        log(`Scène sauvegardée dans l'espace : Assets/Scenes/${sceneRef.current.name}.unity (base intégrée, retrouvée à la prochaine ouverture).`);
        setNotice("Scène sauvegardée dans l'espace.");
      } else {
        log(`Sauvegarde refusée : ${res.error ?? "erreur inconnue"}`, "error");
      }
    }).catch((err: unknown) => {
      log(`Sauvegarde impossible : ${err instanceof Error ? err.message : String(err)}`, "error");
    });
  }, [log]);

  const buildVRChat = useCallback(() => {
    const files = buildUnityExport(sceneRef.current);
    downloadBlob(zipFiles(files), `${sceneRef.current.name}-VRChat.zip`);
    log(`Builder VRChat : zip généré (${files.length} fichiers : .unity YAML, .meta, matériaux, ProjectSettings/ProjectVersion.txt, README d'import). Référence : ${UNITY_REFERENCE_LABEL}. Le Build & Publish final se fait dans Unity + SDK Worlds.`);
    setNotice("Zip VRChat téléchargé : suis le README-VRChat.md pour l'import Unity.");
  }, [log]);

  const importFile = useCallback(async (file: File) => {
    const text = await file.text();
    try {
      const imported = file.name.toLowerCase().endsWith(".json")
        ? parseSceneJson(text)
        : parseUnityYaml(text, file.name);
      setScene(imported, { undo: true });
      setSelectedId(null);
      log(`Import réussi : ${file.name} → ${imported.objects.length} GameObjects.`);
      setNotice(`Scène importée : ${imported.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log(`Import refusé : ${msg}`, "error");
      setNotice(msg);
      setBottomTab("console");
    }
  }, [setScene, log]);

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
  }, []);

  const togglePlay = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (playRef.current === "edit") {
      playSnapshot.current = JSON.stringify(sceneRef.current);
      velocities.current.clear();
      const spawn = sceneRef.current.objects.find((o) => o.kind === "spawn");
      editor.physicsStep = physicsStep;
      editor.paused = false;
      editor.startPlay(spawn?.pos ?? [0, 0, -2]);
      setPlayState("play");
      setCenterTab("game");
      log("Play : WASD/ZQSD pour marcher, glisser pour regarder, Espace pour sauter. La scène sera restaurée à l'arrêt (comme Unity).");
    } else {
      editor.stopPlay();
      editor.physicsStep = null;
      if (playSnapshot.current) setScene(parseSceneJson(playSnapshot.current), { remote: true });
      playSnapshot.current = null;
      setPlayState("edit");
      setCenterTab("scene");
      log("Stop : scène restaurée à l'état d'avant Play.");
    }
  }, [physicsStep, setScene, log]);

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
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;
      if (typing) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === "KeyS") { e.preventDefault(); saveLocal(); return; }
      if (mod && e.code === "KeyZ" && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if ((mod && e.code === "KeyY") || (mod && e.shiftKey && e.code === "KeyZ")) { e.preventDefault(); redo(); return; }
      if (mod && e.code === "KeyD") {
        e.preventDefault();
        if (selectedRef.current) duplicateObject(selectedRef.current);
        return;
      }
      if (mod && e.shiftKey && e.code === "KeyN") { e.preventDefault(); createObject("empty"); return; }
      if (playRef.current !== "edit") return;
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
  }, [saveLocal, undo, redo, duplicateObject, createObject, deleteObject]);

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
  const makeNetwork = useCallback(() => {
    const net = new RoomNetwork({
      onPeers: (peers) => {
        setPlayers(peers);
        setPresences((prev) => {
          const next = new Map(prev);
          for (const p of peers) {
            const existing = next.get(p.id);
            next.set(p.id, {
              id: p.id, pseudo: p.pseudo, color: p.color,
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
              id: from, pseudo: base?.pseudo ?? "Joueur", color: base?.color ?? "#ffffff",
              pos: msg.pos, yaw: msg.yaw, mic: msg.mic,
            });
            return next;
          });
        } else if (msg.t === "scene") {
          lastDcSceneAt.current = Date.now();
          try { setScene(parseSceneJson(msg.sceneJson), { remote: true }); } catch { /* ignore */ }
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
        if (version > knownSceneVersion.current && updatedBy !== networkRef.current?.peerId) {
          knownSceneVersion.current = version;
          if (Date.now() - lastDcSceneAt.current > 3000) {
            void networkRef.current?.fetchScene().then((res) => {
              if (res && playRef.current === "edit") {
                try { setScene(parseSceneJson(res.sceneJson), { remote: true }); } catch { /* ignore */ }
              }
            });
          }
        } else if (version > knownSceneVersion.current) {
          knownSceneVersion.current = version;
        }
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
  }, [log, relayUrl, standalone, turnUrl, turnUser, turnCred, setScene]);

  const enterRoom = useCallback(async (mode: "create" | "join") => {
    const name = pseudo.trim();
    if (!name) { setNotice("Choisis un pseudo avant de rejoindre la room."); return; }
    setJoining(true);
    setNotice("");
    try {
      if (networkRef.current) await networkRef.current.leave();
      const net = makeNetwork();
      if (mode === "create") {
        const res = await net.create(JSON.stringify(sceneRef.current), name, playerColor);
        knownSceneVersion.current = res.sceneVersion;
        setRoomCode(res.code);
        log(`Room créée : ${res.code}. Partage ce code pour inviter (max 8 joueurs, mesh P2P).`);
      } else {
        const res = await net.join(joinCode, name, playerColor);
        knownSceneVersion.current = res.sceneVersion;
        setRoomCode(joinCode.trim().toUpperCase());
        if (res.sceneJson) setScene(parseSceneJson(res.sceneJson), { remote: true });
        log(`Room rejointe : ${joinCode.trim().toUpperCase()} (${res.peers.length} joueur(s)). Snapshot de scène chargé.`);
      }
      setSignalingMode(net.mode);
      setEntered(true);
      setBottomTab("room");
      log(net.mode === "relais"
        ? (standalone && !relayUrl.trim()
          ? "Signalisation : relais WebSocket du serveur auto-hébergé (/relay, même port que le front et le back)."
          : "Signalisation : relais WebSocket public configuré.")
        : "Signalisation : intégrée via le serveur de l'espace (le relais local de Muse n'est pas joignable publiquement).");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setNotice(msg);
      log(`Connexion room refusée : ${msg}`, "error");
    } finally {
      setJoining(false);
    }
  }, [pseudo, playerColor, joinCode, makeNetwork, log, setScene, standalone, relayUrl]);

  const leaveRoom = useCallback(async () => {
    await networkRef.current?.leave();
    networkRef.current = null;
    setRoomCode(null);
    setPlayers([]);
    setPresences(new Map());
    setMicOn(false);
    setSignalingMode(null);
    log("Room quittée. Édition solo.");
  }, [log]);

  // ---- File > New Project… ----
  const openNewProject = useCallback(() => {
    setNewProjectName("Nouvelle map VRChat");
    setNewProjectTemplate("vrchat");
    setNewProjectStep("form");
    setNewProjectError("");
    setNewProjectOpen(true);
  }, []);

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
      // Quitter la room AVANT de remplacer la scène : le nouveau projet ne
      // doit jamais être diffusé aux autres joueurs de l'ancienne room.
      const wasInRoom = roomCode;
      if (wasInRoom || networkRef.current) await leaveRoom();
      if (playRef.current !== "edit") {
        editorRef.current?.stopPlay();
        if (editorRef.current) editorRef.current.physicsStep = null;
        playSnapshot.current = null;
        setPlayState("edit");
        setCenterTab("scene");
      }
      const next = newProjectTemplate === "vrchat" ? defaultScene(name) : emptyScene(name);
      undoStack.current = [];
      redoStack.current = [];
      preDragRef.current = null;
      setHistoryTick((t) => t + 1);
      velocities.current.clear();
      knownSceneVersion.current = 0;
      lastDcSceneAt.current = 0;
      applyingRemoteUntil.current = 0;
      setScene(next);
      setSelectedId(null);
      setExpanded(new Set());
      setRenamingId(null);
      setHierSearch("");
      setContextMenu(null);
      setOpenMenu(null);
      setProjectFolder("Assets");
      // Nouveau projet = nouveau monde VRChat : l'ancien Blueprint ID ne doit
      // pas suivre. Les prefabs personnels sont des assets réutilisables :
      // ils sont conservés.
      setBlueprintId("");
      blueprintRef.current = "";
      if (hydratedRef.current && isOwnerRef.current === true) {
        const res = await api.saveProject({
          sceneJson: JSON.stringify(next),
          prefabsJson: JSON.stringify(prefabsRef.current),
          blueprintId: "",
        });
        if (!res.ok) log(`Nouveau projet créé, mais sauvegarde workspace refusée : ${res.error ?? "erreur inconnue"}`, "warning");
      }
      setNewProjectOpen(false);
      setNotice(`Nouveau projet créé : ${name}`);
      log(
        `Nouveau projet « ${name} » créé (modèle ${newProjectTemplate === "vrchat" ? "Map VRChat" : "Vide"}, ${next.objects.length} GameObjects). `
        + `Sélection, historique undo/redo et Blueprint ID réinitialisés ; ${prefabsRef.current.length} prefab(s) personnel(s) conservé(s).`
        + (wasInRoom ? ` Room ${wasInRoom} quittée avant le remplacement.` : "")
        + (isOwnerRef.current === true ? " Projet sauvegardé dans l'espace." : " Session invité : projet conservé dans cette session."),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setNewProjectError(`Création impossible : ${msg}`);
      log(`Nouveau projet refusé : ${msg}`, "error");
    } finally {
      setCreatingProject(false);
    }
  }, [newProjectName, newProjectStep, newProjectTemplate, roomCode, leaveRoom, setScene, log]);

  const toggleMic = useCallback(async () => {
    const net = networkRef.current;
    if (!net) { setNotice("Rejoins une room pour activer le vocal."); return; }
    const ok = await net.setMic(!micOn);
    if (ok) {
      setMicOn(!micOn);
      log(!micOn ? "Micro activé : vocal P2P client-à-client." : "Micro coupé.");
    }
  }, [micOn, log]);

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
      label: "VRChat",
      children: [
        { label: "Spawn Point + VRC Scene Descriptor", action: () => createObject("spawn", parentId) },
        { label: "Mirror (VRC Mirror Reflection)", action: () => createObject("mirror", parentId) },
        { label: "Video Player / ProTV", action: () => createObject("video", parentId) },
        { label: "Portal Marker", action: () => createObject("portal", parentId) },
        { label: "Avatar Pedestal", action: () => createObject("pedestal", parentId) },
        { label: "Chair (VRC Station)", action: () => createObject("chair", parentId) },
      ],
    },
  ];

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: "New Project…", action: openNewProject },
      {
        label: "New Scene",
        action: () => { setScene(defaultScene(), { undo: true }); setSelectedId(null); log("Nouvelle scène SampleScene."); },
      },
      { label: "Open Scene… (.unity / .json)", action: () => fileInputRef.current?.click() },
      { sep: true, label: "" },
      { label: "Save", shortcut: "Ctrl+S", action: saveLocal },
      {
        label: "Save As… (JSON de scène)",
        action: () => {
          downloadBlob(new Blob([JSON.stringify(sceneRef.current, null, 2)], { type: "application/json" }), `${sceneRef.current.name}.scene.json`);
          log("Scène exportée en JSON (réimportable ici).");
        },
      },
      { sep: true, label: "" },
      { label: "Build Settings… (VRChat)", action: buildVRChat },
      { label: "Builder pour VRChat (.zip Unity)", action: buildVRChat },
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
        action: () => {
          if (!selected) return;
          const next = [...prefabs.filter((p) => p.name !== selected.name), { name: selected.name, data: structuredClone(selected) }];
          setPrefabs(next);
          if (hydratedRef.current && isOwnerRef.current === true) {
            void api.saveProject({ prefabsJson: JSON.stringify(next) }).catch(() => undefined);
          }
          log(`Prefab créé : Assets/Prefabs/${selected.name}.prefab${isOwnerRef.current === true ? " (sauvegardé dans l'espace)" : " (session invité : non persisté)"}`);
          setBottomTab("project"); setProjectFolder("Prefabs");
        },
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
          { label: "Mesh Renderer (matériau)", disabled: !selected || !isMeshKind(selected.kind), action: () => log("Mesh Renderer déjà présent sur les primitives : règle couleur/roughness/metalness dans l'Inspector.") },
        ],
      },
      {
        label: "VRChat SDK Worlds",
        children: [
          { label: "VRC Scene Descriptor", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, sceneDescriptor: { ...selected.vrc.sceneDescriptor, enabled: true } } }) },
          { label: "VRC Object Sync", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, objectSync: true } }) },
          { label: "VRC Pickup", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, pickup: { ...selected.vrc.pickup, enabled: true } } }) },
          { label: "VRC Station", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, station: true } }) },
          { label: "VRC Mirror Reflection", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, mirror: true }, layer: "MirrorReflection" }) },
          { label: "VRC Video Player / ProTV", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, videoPlayer: true } }) },
          { label: "VRC Portal Marker", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, portalMarker: true } }) },
          { label: "VRC Audio Source", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, audioSource: true } }) },
          { label: "VRC Spatial Audio Source", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, spatialAudio: true } }) },
          { label: "VRC Avatar Pedestal", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, avatarPedestal: true } }) },
          { label: "VRC UI Shape", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, uiShape: true } }) },
          { label: "Udon Behaviour (placeholder)", disabled: !selected, action: () => selected && updateObject(selected.id, { vrc: { ...selected.vrc, udonBehaviour: true } }) },
        ],
      },
    ],
    Window: [
      { label: "Hierarchy", checked: showHierarchy, action: () => setShowHierarchy(!showHierarchy) },
      { label: "Inspector", checked: showInspector, action: () => setShowInspector(!showInspector) },
      { label: "Project / Console", checked: showBottom, action: () => setShowBottom(!showBottom) },
      { sep: true, label: "" },
      { label: "VRChat SDK (Control Panel)", action: () => { setShowBottom(true); setBottomTab("vrcsdk"); setMobilePanel("bottom"); } },
      { label: "Room & Vocal", action: () => { setShowBottom(true); setBottomTab("room"); setMobilePanel("bottom"); } },
      { label: "Console", action: () => { setShowBottom(true); setBottomTab("console"); setMobilePanel("bottom"); } },
      { label: "Entrer en VR (WebXR)", action: () => void enterVR() },
    ],
    Help: [
      { label: "Raccourcis Unity", action: () => setHelpOpen(true) },
      { label: "Limites VRChat / multi", action: () => setHelpOpen(true) },
    ],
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
        {
          label: "Set Parent",
          children: [
            { label: "(aucun — racine)", action: () => updateObject(obj.id, { parentId: null }) },
            ...scene.objects.filter((o) => !forbidden.has(o.id)).map((o) => ({
              label: o.name, action: () => updateObject(obj.id, { parentId: o.id }),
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
      return (
        <div key={o.id}>
          <div
            className={`hier-row ${selectedId === o.id ? "selected" : ""} ${o.active ? "" : "inactive"}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            onClick={() => { setSelectedId(o.id); }}
            onDoubleClick={() => setRenamingId(o.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setSelectedId(o.id);
              setContextMenu({ x: e.clientX, y: e.clientY, id: o.id });
            }}
            role="button"
            aria-label={`Sélectionner ${o.name}`}
          >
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

      {/* Barre de menus Unity. Le dropdown est en position fixed : la barre
          défile horizontalement sur mobile (overflow-x-auto), ce qui clipperait
          un dropdown absolute dans les 30 px de la barre. */}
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
                className="fixed top-[30px] z-[60] bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm"
                style={{ left: Math.max(0, Math.min(menuPos, window.innerWidth - 252)) }}
                role="menu"
                aria-label={`Menu ${name}`}
              >
                <MenuList items={menus[name] ?? []} close={() => setOpenMenu(null)} />
              </div>
            )}
          </div>
        ))}
        <span className="ml-auto hidden md:flex items-center gap-2 text-[11.5px] text-[var(--dim)] flex-none">
          <span className="mono">{scene.name}.unity</span>
          {roomCode && <span className="mono text-green-400">Room {roomCode} · {players.length}/8</span>}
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
        <button type="button" aria-label="Save (Ctrl+S)" title="Save (Ctrl+S)" className="tool-btn" onClick={saveLocal}><Save size={15} /></button>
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
        <button type="button" className="btn btn-accent flex-none" onClick={buildVRChat}>
          <Download size={14} /> <span className="hidden sm:inline">Builder pour VRChat</span><span className="sm:hidden">Build</span>
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-[#3d2f16] text-amber-200 text-xs flex-none" role="status">
          <span className="flex-1">{notice}</span>
          <button type="button" aria-label="Fermer le message" onClick={() => setNotice("")}><X size={13} /></button>
        </div>
      )}

      {/* Grille Unity */}
      <div className={`unity-grid flex-1 min-h-0 ${showHierarchy ? "" : "no-hierarchy"} ${showInspector ? "" : "no-inspector"} ${showBottom ? "" : "no-bottom"}`}>
        {/* Hierarchy */}
        {(showHierarchy || isMobilePanel("hierarchy")) && (
          <section className={`panel area-hierarchy ${isMobilePanel("hierarchy") ? "" : "mobile-hidden"}`} aria-label="Hierarchy">
            <div className="panel-head">
              <span className="tab active">Hierarchy</span>
              <span className="flex-1" />
              <button type="button" aria-label="Create GameObject" title="Create" className="tool-btn" onClick={(e) => { e.stopPropagation(); setContextMenu({ x: e.clientX, y: e.clientY + 16, id: selectedId }); }}>
                <Plus size={14} />
              </button>
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--border)]">
              <Search size={13} className="text-[var(--dim)]" />
              <input aria-label="Rechercher dans la Hierarchy" className="field flex-1" placeholder="Search" value={hierSearch} onChange={(e) => setHierSearch(e.target.value)} />
            </div>
            <div
              className="flex-1 overflow-y-auto py-1"
              onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, id: null }); }}
            >
              <div className="hier-row font-semibold" onClick={() => setSelectedId(null)}>
                <ChevronDown size={12} className="text-[var(--dim)]" />
                <span>{scene.name}</span>
              </div>
              {renderHierarchy(null, 1)}
              {scene.objects.length === 0 && <p className="px-3 py-2 text-xs text-[var(--dim)]">Scène vide — GameObject &gt; 3D Object &gt; Cube pour commencer.</p>}
            </div>
          </section>
        )}

        {/* Scene / Game */}
        <section className="panel area-scene" aria-label="Scene">
          <div className="panel-head">
            <button type="button" className={`tab ${centerTab === "scene" ? "active" : ""}`} onClick={() => setCenterTab("scene")}>Scene</button>
            <button type="button" className={`tab ${centerTab === "game" ? "active" : ""}`} onClick={() => setCenterTab("game")}>Game</button>
          </div>
          <div className="relative flex-1 min-h-0">
            <div ref={containerRef} className="absolute inset-0" aria-label="Vue 3D de la scène" />
            <div className="absolute bottom-2 left-2 z-10 pointer-events-none bg-black/55 text-white/90 text-[11px] leading-snug px-2.5 py-1.5 rounded max-w-[calc(100%-72px)]">
              {playState === "edit"
                ? "Alt + glisser gauche : orbiter · Alt + glisser droit, boutons +/− ou touches +/− : zoom · Outil Main (Q) + glisser : pan · Clic droit maintenu + WASD/QE : vol · F : cadrer"
                : "WASD/ZQSD : marcher · glisser : regarder · Espace : sauter · Shift : courir"}
            </div>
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
            {centerTab === "game" && playState === "edit" && (
              <div className="absolute inset-x-0 top-3 flex justify-center pointer-events-none">
                <span className="bg-black/60 text-white text-xs px-3 py-1.5 rounded">Game view — appuie sur Play pour incarner ton avatar au Spawn Point.</span>
              </div>
            )}
            {roomCode && (
              <div className="absolute top-2 left-2 flex flex-wrap gap-1.5 max-w-[80%]">
                {players.map((p) => (
                  <span key={p.id} className="flex items-center gap-1.5 bg-black/55 text-white text-[11px] px-2 py-1 rounded-full">
                    <span className="w-2 h-2 rounded-full flex-none" style={{ background: p.color }} />
                    {p.pseudo}
                    {p.mic ? <Mic size={11} className="text-green-400" /> : <MicOff size={11} className="text-zinc-400" />}
                    {voicePeers.has(p.id) && <Volume2 size={11} className="text-green-400" />}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Inspector */}
        {(showInspector || isMobilePanel("inspector")) && (
          <section className={`panel area-inspector border-r-0 ${isMobilePanel("inspector") ? "" : "mobile-hidden"}`} aria-label="Inspector">
            <div className="panel-head"><span className="tab active">Inspector</span></div>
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
                  log={log}
                />
              )}
            </div>
          </section>
        )}

        {/* Project / Console / Room */}
        {(showBottom || isMobilePanel("bottom")) && (
          <section className={`panel area-bottom border-t border-[var(--border)] ${isMobilePanel("bottom") ? "" : "mobile-hidden"}`} aria-label="Project et Console">
            <div className="panel-head">
              <button type="button" className={`tab ${bottomTab === "project" ? "active" : ""}`} onClick={() => setBottomTab("project")}>Project</button>
              <button type="button" className={`tab ${bottomTab === "console" ? "active" : ""}`} onClick={() => setBottomTab("console")}>
                Console{logCounts.error > 0 ? ` (${logCounts.error})` : ""}
              </button>
              <button type="button" className={`tab ${bottomTab === "vrcsdk" ? "active" : ""}`} onClick={() => setBottomTab("vrcsdk")}>
                VRChat SDK{(() => { const errs = validateVRChat(scene, platform).filter((i) => i.level === "error").length; return errs ? ` (${errs} erreur${errs > 1 ? "s" : ""})` : ""; })()}
              </button>
              <button type="button" className={`tab ${bottomTab === "room" ? "active" : ""}`} onClick={() => setBottomTab("room")}>
                Room &amp; Vocal{roomCode ? ` · ${players.length}/8` : ""}
              </button>
              <span className="flex-1" />
              {bottomTab === "console" && (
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

            {bottomTab === "project" && (
              <div className="flex flex-1 min-h-0">
                <div className="w-[150px] flex-none border-r border-[var(--border)] py-1 overflow-y-auto hidden sm:block">
                  {["Assets", "Scenes", "Materials", "Prefabs"].map((folder) => (
                    <button
                      key={folder}
                      type="button"
                      className={`hier-row w-full ${projectFolder === folder ? "selected" : ""}`}
                      style={{ paddingLeft: folder === "Assets" ? 8 : 22 }}
                      onClick={() => setProjectFolder(folder)}
                    >
                      <Folder size={13} className="text-amber-200/80" /> {folder}
                    </button>
                  ))}
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  <div className="flex flex-wrap gap-2">
                    {(projectFolder === "Assets" || projectFolder === "Scenes") && (
                      <button
                        type="button"
                        className="flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                        onClick={() => log(`Asset : Assets/Scenes/${scene.name}.unity — ${scene.objects.length} GameObjects.`)}
                        onDoubleClick={saveLocal}
                      >
                        <File size={30} className="text-sky-300" />
                        <span className="text-[11px] break-all">{scene.name}.unity</span>
                      </button>
                    )}
                    {(projectFolder === "Assets" || projectFolder === "Materials") && materials.map(([name, o]) => (
                      <button
                        key={name}
                        type="button"
                        className="flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                        onClick={() => { setSelectedId(o.id); log(`Matériau ${name}.mat — utilisé par ${o.name}.`); }}
                      >
                        <span className="w-[30px] h-[30px] rounded-full border border-black/40" style={{ background: o.color }} />
                        <span className="text-[11px] break-all">{name}.mat</span>
                      </button>
                    ))}
                    {(projectFolder === "Assets" || projectFolder === "Prefabs") && prefabs.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        className="flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center"
                        title="Double-clic : instancier dans la scène"
                        onClick={() => log(`Prefab ${p.name}.prefab — double-clic pour instancier.`)}
                        onDoubleClick={() => {
                          const inst = { ...structuredClone(p.data), id: newId(), parentId: null };
                          mutate((s) => ({ ...s, objects: [...s.objects, inst] }));
                          setSelectedId(inst.id);
                          log(`Prefab instancié : ${inst.name}.`);
                        }}
                      >
                        <Box size={30} className="text-sky-400" />
                        <span className="text-[11px] break-all">{p.name}.prefab</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="flex flex-col items-center gap-1 w-[86px] p-2 rounded hover:bg-[var(--surface2)] text-center text-[var(--dim)]"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={30} />
                      <span className="text-[11px]">Import .unity / .json</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--dim)] mt-2 px-1">
                    Assets/Scenes, Assets/Materials et Assets/Prefabs correspondent aux dossiers du zip « Builder pour VRChat ».
                  </p>
                </div>
              </div>
            )}

            {bottomTab === "console" && (
              <div className="flex-1 overflow-y-auto mono text-[12px] py-1" aria-label="Console">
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
            )}


            {bottomTab === "vrcsdk" && (() => {
              const budgets = vrcBudgets(scene);
              const issues = validateVRChat(scene, platform);
              const errors = issues.filter((i) => i.level === "error");
              return (
                <div className="flex-1 overflow-y-auto p-3 grid md:grid-cols-[240px_1fr_260px] gap-4 text-[12.5px]">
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
                    <button type="button" className="btn w-full justify-center mb-1.5" disabled={errors.length > 0} onClick={buildVRChat}>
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
                      Content Manager — Blueprint ID (wrld_…)
                      <input
                        {...FIELDS.saveProject.blueprintId}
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
                    <dl className="grid grid-cols-2 gap-y-1 text-[12px]">
                      <dt className="text-[var(--dim)]">Triangles (est.)</dt><dd className="mono text-right">{budgets.triangles.toLocaleString("fr-FR")}</dd>
                      <dt className="text-[var(--dim)]">Matériaux</dt><dd className="mono text-right">{budgets.materials}</dd>
                      <dt className="text-[var(--dim)]">Lumières temps réel</dt><dd className="mono text-right">{budgets.realtimeLights}</dd>
                      <dt className="text-[var(--dim)]">Audio sources</dt><dd className="mono text-right">{budgets.audioSources}</dd>
                      <dt className="text-[var(--dim)]">Pickups</dt><dd className="mono text-right">{budgets.pickups}</dd>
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
            })()}

            {bottomTab === "room" && (
              <div className="flex-1 overflow-y-auto p-3">
                {!roomCode ? (
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
                      Pseudo
                      <input {...FIELDS.savePreferences.pseudo} aria-label="Pseudo" className="field w-44" value={pseudo} onChange={(e) => setPseudo(e.target.value)} placeholder="Ton pseudo" />
                    </label>
                    <button type="button" className="btn btn-accent" disabled={joining} onClick={() => void enterRoom("create")}>
                      <Users size={14} /> Créer une room
                    </button>
                    <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
                      Code de la room
                      <input aria-label="Code de la room" className="field mono w-44 uppercase" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="MAP-XXXX-XXXX" />
                    </label>
                    <button type="button" className="btn" disabled={joining || !joinCode.trim()} onClick={() => void enterRoom("join")}>
                      Rejoindre
                    </button>
                    <p className="text-[11px] text-[var(--dim)] w-full">
                      Rooms protégées par code, mesh P2P WebRTC (max ~8 joueurs), vocal client-à-client.
                      Signalisation {relayUrl.trim()
                        ? "via ton relais WebSocket public"
                        : standalone
                          ? "via le relais /relay de ce serveur (front + back, un seul port)"
                          : "intégrée via le serveur de l'espace"}.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]">
                    <span className="flex items-center gap-2">
                      Code : <strong className="mono text-green-400">{roomCode}</strong>
                      <button
                        type="button"
                        className="btn !py-0.5 !px-2"
                        onClick={() => { void navigator.clipboard?.writeText(roomCode).catch(() => undefined); setNotice("Code copié : " + roomCode); }}
                      >
                        <Copy size={12} /> Copier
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
                    <button type="button" className="btn" onClick={() => void leaveRoom()}>Quitter la room</button>
                    <span className="w-full flex flex-wrap gap-1.5">
                      {players.map((p) => (
                        <span key={p.id} className="flex items-center gap-1.5 bg-[var(--header)] px-2 py-1 rounded-full text-[11.5px]">
                          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
                          {p.pseudo}{networkRef.current?.peerId === p.id ? " (toi)" : ""}
                          {p.mic ? <Mic size={11} className="text-green-400" /> : <MicOff size={11} className="text-zinc-500" />}
                          {voicePeers.has(p.id) ? <span className="text-green-400">vocal P2P</span> : <span className="text-zinc-500">vocal —</span>}
                        </span>
                      ))}
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Barre de statut + navigation mobile */}
      <div className="flex items-center gap-3 px-3 h-[26px] bg-[var(--header)] border-t border-[var(--border)] text-[11.5px] text-[var(--dim)] flex-none pb-safe">
        <span className="hidden sm:inline">{selected ? `Sélection : ${selected.name} (${kindLabel(selected.kind)})` : "Aucune sélection"}</span>
        <span className="hidden md:inline">{scene.objects.length} GameObjects</span>
        <span className="hidden xl:inline" title="Version de référence du projet (supportée par VRChat / Creator Companion)">{UNITY_REFERENCE_LABEL}</span>
        <span className="hidden lg:inline">
          {roomCode
            ? `Multi : room ${roomCode} · ${signalingMode === "relais" ? "relais WS" : "signalisation intégrée"} · mesh P2P max 8`
            : "Solo — crée ou rejoins une room pour éditer à plusieurs"}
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

      {/* Menu contextuel Hierarchy */}
      {contextMenu && (
        <div
          className="fixed z-[60] bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm"
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 260), top: Math.min(contextMenu.y, window.innerHeight - 420) }}
          onClick={(e) => e.stopPropagation()}
        >
          <MenuList items={hierarchyContextItems(contextMenu.id)} close={() => setContextMenu(null)} />
        </div>
      )}

      {/* Écran d'accueil : pseudo avant de rejoindre */}
      {!entered && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Rejoindre une room">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[440px] p-5">
            <h1 className="text-lg font-semibold">Éditeur de map Unity WebXR</h1>
            <p className="text-[13px] text-[var(--dim)] mt-1">
              Construis des maps compatibles VRChat, seul ou à plusieurs dans une room protégée par code.
              Ton avatar : une boule avec 2 yeux, ton pseudo en nametag au-dessus de la tête.
            </p>
            <div className="flex flex-col gap-1 text-xs text-[var(--dim)] mt-4">
              <span>Pseudo (affiché au-dessus de ta tête)</span>
              <input
                {...FIELDS.savePreferences.pseudo}
                aria-label="Pseudo"
                className="field !py-2 !text-sm"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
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
            <button type="button" className="btn btn-accent w-full justify-center mt-4 !py-2.5" disabled={joining || !pseudo.trim()} onClick={() => void enterRoom("create")}>
              <Users size={15} /> Créer une room (code généré)
            </button>
            <div className="flex gap-2 mt-2">
              <input
                aria-label="Code de la room"
                className="field mono flex-1 uppercase !py-2"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="MAP-XXXX-XXXX"
              />
              <button type="button" className="btn" disabled={joining || !pseudo.trim() || !joinCode.trim()} onClick={() => void enterRoom("join")}>
                Rejoindre
              </button>
            </div>
            <button
              type="button"
              className="w-full text-center text-[12.5px] text-[var(--dim)] hover:text-white mt-3 py-1"
              onClick={() => { setEntered(true); log("Mode solo : tu pourras créer/rejoindre une room depuis l'onglet Room & Vocal."); }}
            >
              Éditer en solo d'abord
            </button>
            <p className="text-[11px] text-[var(--dim)] mt-2">
              Multi P2P WebRTC (données + vocal client-à-client), max ~8 joueurs en mesh.
              Signalisation intégrée par défaut ; relais WebSocket public configurable dans Edit &gt; Preferences.
            </p>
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
                      <span className="text-[var(--dim)]">Scène minimale valide : sol, Spawn Point + VRC Scene Descriptor, lumière, caméra, cube et miroir.</span>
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
                      <span className="text-[var(--dim)]">Caméra + lumière directionnelle seulement, comme une scène Unity neuve. À toi d'ajouter le spawn et le Scene Descriptor.</span>
                    </span>
                  </label>
                </fieldset>
                <p className="text-[11.5px] text-[var(--dim)] mt-3">
                  Tes prefabs personnels ({prefabs.length}) sont conservés : ce sont des assets réutilisables.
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
                  <li>La scène actuelle « {scene.name} » ({scene.objects.length} GameObjects) sera remplacée{isOwner === true ? " et le projet sauvegardé dans l'espace sera écrasé" : " dans cette session invité"}.</li>
                  {roomCode && <li>Tu quitteras d'abord la room <span className="mono">{roomCode}</span> : le nouveau projet ne sera pas diffusé aux autres joueurs.</li>}
                  {playState !== "edit" && <li>Le mode Play sera arrêté.</li>}
                  <li>Sélection et historique undo/redo réinitialisés{blueprintId ? " ; Blueprint ID actuel effacé" : ""}.</li>
                  <li>Tes prefabs personnels ({prefabs.length}) sont conservés.</li>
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
                ? "Ces réglages sont sauvegardés dans l'espace (base intégrée) et retrouvés à la prochaine ouverture."
                : "Session invité : ces réglages restent dans cette session et ne sont pas sauvegardés dans l'espace."}{" "}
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

      {/* Aide */}
      {helpOpen && (
        <div className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4" role="dialog" aria-label="Aide">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-2xl w-full max-w-[560px] p-5 max-h-[90dvh] overflow-y-auto text-[13px]">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Raccourcis &amp; limites</h2>
              <button type="button" aria-label="Fermer" onClick={() => setHelpOpen(false)}><X size={16} /></button>
            </div>
            <div className="grid grid-cols-[130px_1fr] gap-y-1.5 mt-3">
              {[
                ["Q / W / E / R", "Hand / Move / Rotate / Scale Tool"],
                ["Ctrl+D", "Duplicate"],
                ["Ctrl+Z / Ctrl+Y", "Undo / Redo"],
                ["Ctrl+S", "Save (projet sauvegardé dans l'espace)"],
                ["Ctrl+Shift+N", "Create Empty"],
                ["F", "Cadrer la sélection (ou la map entière si rien n'est sélectionné)"],
                ["Suppr", "Delete"],
                ["Alt + glisser (gauche)", "Orbiter autour de la map / du point focal"],
                ["Molette / pincement trackpad", "Zoom avant / arrière"],
                ["Alt + glisser (droit)", "Zoom"],
                ["Boutons +/− ou touches +/−", "Zoom sans molette (appui maintenu accepté)"],
                ["Outil Main (Q) + glisser", "Pan sans clic milieu"],
                ["Clic milieu glissé", "Pan (déplacer la vue)"],
                ["Clic droit + WASD/QE", "Vol dans la Scene (Q : bas, E : haut, Shift : rapide)"],
                ["Play + WASD", "Marcher avec ton avatar, glisser pour regarder, Espace sauter"],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <span className="mono text-[var(--cyan)]">{k}</span>
                  <span className="text-[var(--dim)]">{v}</span>
                </div>
              ))}
            </div>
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
            <h3 className="font-semibold mt-4">Limites honnêtes</h3>
            <ul className="list-disc pl-5 text-[var(--dim)] space-y-1 mt-1">
              <li>Référence du projet : {UNITY_REFERENCE_LABEL} (versions supportées par VRChat / Creator Companion, pas Unity 6). L'export zip porte ProjectSettings/ProjectVersion.txt aligné dessus.</li>
              <li>Ce n'est pas tout Unity : primitives, lumières, caméra, colliders, rigidbody, prefabs. Pas de scripts C#, d'Animator, de terrain sculpté ni de meshes importés.</li>
              <li>Export VRChat : scène .unity YAML (Force Text) + .meta + matériaux + README. Les composants VRChat (VRC_SceneDescriptor, Udon, pickups…) s'ajoutent dans Unity via le SDK Worlds ; seul un placeholder documenté marque le spawn. Build &amp; Publish obligatoirement dans Unity.</li>
              <li>Multi : mesh P2P WebRTC, ~8 joueurs max. Sans TURN, certains NAT stricts bloquent le P2P direct (présence et scène restent synchronisées via le serveur, le vocal peut échouer).</li>
              <li>WebXR : bouton « Entrer en VR » si le navigateur/casque supporte immersive-vr, avec les deux manettes (rayons, sélection, saisie au grip, déplacement aux sticks). Dans une fenêtre intégrée sans permission WebXR, l'entrée VR est bloquée par le navigateur : ouvre l'espace en plein écran dans le navigateur du casque pour l'activer, sinon bureau complet.</li>
              <li>Import .unity : YAML texte uniquement ; un .unity binaire est refusé avec explication.</li>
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
  log: (text: string, type?: LogType) => void;
}) {
  const { obj, scene, update } = props;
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
    <div className="flex items-center gap-2 py-0.5">
      <span className="text-xs text-[var(--dim)] w-[74px] flex-none">{label}</span>
      {control}
    </div>
  );

  return (
    <div>
      {/* En-tête GameObject façon Unity */}
      <div className="p-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <input
            aria-label="GameObject actif"
            type="checkbox"
            checked={obj.active}
            onChange={(e) => update({ active: e.target.checked })}
            className="w-4 h-4 flex-none"
          />
          <input
            aria-label="Nom du GameObject"
            className="field flex-1 font-semibold"
            value={obj.name}
            onChange={(e) => update({ name: e.target.value }, false)}
          />
          <span className="text-[11px] text-[var(--dim)] flex-none">{kindLabel(obj.kind)}</span>
        </div>
        <div className="flex gap-2 mt-2">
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
        {row("Parent", (
          <select
            aria-label="Parent"
            className="field flex-1 min-w-0"
            value={obj.parentId ?? ""}
            onChange={(e) => update({ parentId: e.target.value || null })}
          >
            <option value="">(aucun — racine)</option>
            {scene.objects.filter((o) => !forbidden.has(o.id)).map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        ))}
      </div>

      {section("transform", "Transform", (
        <>
          <Vec3Field label="Position" value={obj.pos} onCommit={(pos) => update({ pos })} />
          <Vec3Field label="Rotation" value={obj.rot} onCommit={(rot) => update({ rot })} />
          <Vec3Field label="Scale" value={obj.scale} onCommit={(scale) => update({ scale })} />
        </>
      ), [
        { label: "Reset", action: () => update({ pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }) },
      ])}

      {isMeshKind(obj.kind) && section("renderer", "Mesh Renderer", (
        <>
          {row("Material", <span className="mono text-[11.5px] text-[var(--dim)]">{materialName(obj)}.mat</span>)}
          {row("Color", (
            <span className="flex items-center gap-2 flex-1">
              <input aria-label="Couleur du matériau" type="color" className="w-9 h-6 bg-transparent cursor-pointer" value={obj.color} onChange={(e) => update({ color: e.target.value }, false)} />
              <span className="mono text-[11.5px]">{obj.color}</span>
            </span>
          ))}
          {row("Roughness", (
            <input aria-label="Roughness" type="range" min={0} max={1} step={0.01} className="flex-1" value={obj.roughness} onChange={(e) => update({ roughness: Number(e.target.value) }, false)} />
          ))}
          {row("Metalness", (
            <input aria-label="Metalness" type="range" min={0} max={1} step={0.01} className="flex-1" value={obj.metalness} onChange={(e) => update({ metalness: Number(e.target.value) }, false)} />
          ))}
        </>
      ), [
        { label: "Reset Material", action: () => update({ color: "#c8ccd4", roughness: 0.6, metalness: 0 }) },
      ])}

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
          <div className="flex items-center gap-2 py-0.5">
            <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Mass</span>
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
          <div className="flex items-center gap-2 py-0.5">
            <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Intensity</span>
            <NumField label="I" value={obj.light.intensity} step={0.1} onCommit={(intensity) => update({ light: { ...obj.light, intensity } })} />
          </div>
          {obj.kind !== "dirLight" && (
            <div className="flex items-center gap-2 py-0.5">
              <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Range</span>
              <NumField label="m" value={obj.light.range} step={0.5} onCommit={(range) => update({ light: { ...obj.light, range } })} />
            </div>
          )}
          {obj.kind === "spotLight" && (
            <div className="flex items-center gap-2 py-0.5">
              <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Spot Angle</span>
              <NumField label="°" value={obj.light.angle} step={1} onCommit={(angle) => update({ light: { ...obj.light, angle } })} />
            </div>
          )}
        </>
      ))}

      {obj.kind === "camera" && section("camera", "Camera", (
        <div className="flex items-center gap-2 py-0.5">
          <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Field of View</span>
          <NumField label="°" value={obj.cameraFov} step={1} onCommit={(cameraFov) => update({ cameraFov })} />
        </div>
      ))}

      {obj.vrc.sceneDescriptor.enabled && section("vrc-desc", "VRC Scene Descriptor", (
        <>
          <div className="flex items-center gap-2 py-0.5">
            <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Capacity</span>
            <NumField label="👥" value={obj.vrc.sceneDescriptor.capacity} step={1} onCommit={(capacity) => update({ vrc: { ...obj.vrc, sceneDescriptor: { ...obj.vrc.sceneDescriptor, capacity } } })} />
          </div>
          <div className="flex items-center gap-2 py-0.5">
            <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Respawn Y</span>
            <NumField label="m" value={obj.vrc.sceneDescriptor.respawnHeight} step={1} onCommit={(respawnHeight) => update({ vrc: { ...obj.vrc, sceneDescriptor: { ...obj.vrc.sceneDescriptor, respawnHeight } } })} />
          </div>
          <p className="text-[11.5px] text-[var(--dim)]">Spawns : ce Transform. Placeholder exporté, vrai composant à brancher dans Unity (SDK Worlds).</p>
        </>
      ), [{ label: "Remove Component", action: () => update({ vrc: { ...obj.vrc, sceneDescriptor: { ...obj.vrc.sceneDescriptor, enabled: false } } }) }])}

      {obj.vrc.pickup.enabled && section("vrc-pickup", "VRC Pickup", (
        <>
          <div className="flex items-center gap-2 py-0.5">
            <span className="text-xs text-[var(--dim)] w-[74px] flex-none">Proximity</span>
            <NumField label="m" value={obj.vrc.pickup.proximity} step={0.05} onCommit={(proximity) => update({ vrc: { ...obj.vrc, pickup: { ...obj.vrc.pickup, proximity } } })} />
          </div>
          {row("Orientation", (
            <select aria-label="Orientation du pickup" className="field flex-1" value={obj.vrc.pickup.orientation} onChange={(e) => update({ vrc: { ...obj.vrc, pickup: { ...obj.vrc.pickup, orientation: e.target.value as "Any" | "Grip" | "Gun" } } })}>
              <option value="Any">Any</option><option value="Grip">Grip</option><option value="Gun">Gun</option>
            </select>
          ))}
          <p className="text-[11.5px] text-[var(--dim)]">Requiert VRC Object Sync + Rigidbody + Collider.</p>
        </>
      ), [{ label: "Remove Component", action: () => update({ vrc: { ...obj.vrc, pickup: { ...obj.vrc.pickup, enabled: false } } }) }])}

      {([
        ["objectSync", "VRC Object Sync", "Synchronise ce GameObject entre joueurs."],
        ["station", "VRC Station", "Station assise : Player Mobility à régler dans Unity."],
        ["mirror", "VRC Mirror Reflection", "Miroir VRChat (layer MirrorReflection)."],
        ["videoPlayer", "VRC Video Player / ProTV", "Écran vidéo : importer ProTV dans Unity et brancher."],
        ["portalMarker", "VRC Portal Marker", "Portail : World ID à renseigner dans Unity."],
        ["audioSource", "VRC Audio Source", "Source audio VRChat."],
        ["spatialAudio", "VRC Spatial Audio Source", "Audio spatialisé (Gain/Near/Far dans Unity)."],
        ["avatarPedestal", "VRC Avatar Pedestal", "Avatar ID (blueprint) à renseigner dans Unity."],
        ["uiShape", "VRC UI Shape", "Canvas interactif au laser VRChat."],
        ["udonBehaviour", "Udon Behaviour (placeholder)", "Programme UdonSharp à créer dans Unity — jamais de C# arbitraire."],
      ] as const).map(([key, title, desc]) => obj.vrc[key] && section(`vrc-${key}`, title, (
        <p className="text-[12px] text-[var(--dim)]">{desc} Placeholder documenté à l'export.</p>
      ), [{ label: "Remove Component", action: () => update({ vrc: { ...obj.vrc, [key]: false } }) }]))}

      {/* Add Component, comme Unity */}
      <div className="p-3 relative">
        <button type="button" className="btn w-full justify-center" onClick={(e) => { e.stopPropagation(); props.setAddCompOpen(!props.addCompOpen); }}>
          Add Component
        </button>
        {props.addCompOpen && (
          <div className="absolute left-3 right-3 bottom-full z-50 bg-[var(--surface)] border border-[var(--border)] shadow-xl rounded-sm" onClick={(e) => e.stopPropagation()}>
            <MenuList
              close={() => props.setAddCompOpen(false)}
              items={[
                { label: "Box Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "box" }) },
                { label: "Sphere Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "sphere" }) },
                { label: "Capsule Collider", disabled: !isMeshKind(obj.kind), action: () => update({ collider: "capsule" }) },
                { label: "Rigidbody", action: () => update({ rigidbody: { ...obj.rigidbody, enabled: true } }) },
                { label: "VRC Scene Descriptor", action: () => update({ vrc: { ...obj.vrc, sceneDescriptor: { ...obj.vrc.sceneDescriptor, enabled: true } } }) },
                { label: "VRC Object Sync", action: () => update({ vrc: { ...obj.vrc, objectSync: true } }) },
                { label: "VRC Pickup", action: () => update({ vrc: { ...obj.vrc, pickup: { ...obj.vrc.pickup, enabled: true } } }) },
                { label: "VRC Station", action: () => update({ vrc: { ...obj.vrc, station: true } }) },
                { label: "VRC Mirror Reflection", action: () => update({ vrc: { ...obj.vrc, mirror: true }, layer: "MirrorReflection" }) },
                { label: "VRC Video Player / ProTV", action: () => update({ vrc: { ...obj.vrc, videoPlayer: true } }) },
                { label: "VRC Portal Marker", action: () => update({ vrc: { ...obj.vrc, portalMarker: true } }) },
                { label: "VRC Audio Source", action: () => update({ vrc: { ...obj.vrc, audioSource: true } }) },
                { label: "VRC Spatial Audio Source", action: () => update({ vrc: { ...obj.vrc, spatialAudio: true } }) },
                { label: "VRC Avatar Pedestal", action: () => update({ vrc: { ...obj.vrc, avatarPedestal: true } }) },
                { label: "VRC UI Shape", action: () => update({ vrc: { ...obj.vrc, uiShape: true } }) },
                { label: "Udon Behaviour (placeholder)", action: () => update({ vrc: { ...obj.vrc, udonBehaviour: true } }) },
              ]}
            />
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
