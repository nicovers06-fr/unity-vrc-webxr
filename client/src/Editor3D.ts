// Vue Scene 3D façon Unity : grille, gizmo TransformControls, sélection au clic,
// caméra créateur aux gestes Unity (Alt+glisser gauche = orbite, molette ou
// Alt+glisser droit = zoom, clic milieu = pan, clic droit + WASD/QE = vol),
// avatars boules à 2 yeux avec nametag, WebXR immersive-vr.
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { isLightKind, isMeshKind, type GameObjectData, type SceneData, type Vec3 } from "./model";

export type ToolMode = "hand" | "translate" | "rotate" | "scale";
export interface Presence { id: string; pseudo: string; color: string; pos: Vec3; yaw: number; mic: boolean }

export type EnterVRResult = "started" | "blocked" | "unsupported" | "refused";

// WebXR exige la permission « xr-spatial-tracking » : quand l'éditeur est
// affiché dans une fenêtre intégrée (iframe) sans cette permission, le
// navigateur refuse isSessionSupported avec « Access to the feature "xr" is
// disallowed by permissions policy ». Cette détection sert à guider
// l'utilisateur ; l'erreur brute du navigateur reste affichée dans la
// Console, après le message clair en français (demande explicite).
export function xrBlockedByPermissionsPolicy(): boolean {
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature(feature: string): boolean };
      featurePolicy?: { allowsFeature(feature: string): boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === "function") {
      return !policy.allowsFeature("xr-spatial-tracking");
    }
  } catch { /* politique illisible : on laisse enterVR() trancher */ }
  return false;
}

function isPermissionsPolicyRefusal(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  return name === "SecurityError"
    || /permissions policy|disallowed|xr-spatial-tracking|feature "xr"/i.test(message);
}

interface Callbacks {
  onSelect: (id: string | null) => void;
  onTransform: (id: string, pos: Vec3, rot: Vec3, scale: Vec3, commit: boolean) => void;
  onLog: (msg: string, type: "log" | "warning" | "error") => void;
}

function geometryFor(kind: GameObjectData["kind"]): THREE.BufferGeometry {
  switch (kind) {
    case "sphere": return new THREE.SphereGeometry(0.5, 32, 20);
    case "capsule": return new THREE.CapsuleGeometry(0.5, 1, 8, 20);
    case "cylinder": return new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
    case "plane": return new THREE.PlaneGeometry(10, 10);
    case "quad": case "mirror": case "video": return new THREE.PlaneGeometry(1, 1);
    case "pedestal": return new THREE.CylinderGeometry(0.5, 0.6, 1, 28);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

function nametagSprite(pseudo: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = "bold 52px system-ui, sans-serif";
    const w = Math.min(500, ctx.measureText(pseudo).width + 48);
    ctx.fillStyle = "rgba(10,12,16,0.72)";
    const x = (512 - w) / 2;
    ctx.beginPath();
    ctx.roundRect(x, 26, w, 76, 18);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + 30, 64, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(pseudo, 256 + 14, 66, w - 70);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(1.5, 0.375, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function makeAvatar(p: Presence): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 32, 24),
    new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.45, metalness: 0.05 }),
  );
  body.castShadow = true;
  group.add(body);
  const eyeGeo = new THREE.SphereGeometry(0.075, 20, 16);
  const white = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.25 });
  const pupilGeo = new THREE.SphereGeometry(0.038, 16, 12);
  const black = new THREE.MeshStandardMaterial({ color: "#111318", roughness: 0.3 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, white);
    eye.position.set(side * 0.12, 0.08, -0.27);
    const pupil = new THREE.Mesh(pupilGeo, black);
    pupil.position.set(side * 0.12, 0.08, -0.335);
    group.add(eye, pupil);
  }
  const tag = nametagSprite(p.pseudo, p.color);
  tag.position.y = 0.62;
  tag.name = "nametag";
  group.add(tag);
  return group;
}

export class Editor3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private rig = new THREE.Group();
  private camTarget = new THREE.Vector3(0, 0.6, 0);
  private drag: { mode: "orbit" | "pan" | "dolly" | "look"; pointerId: number; lastX: number; lastY: number; moved: boolean; touchSelect: boolean } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private gizmo: TransformControls;
  private objects = new Map<string, THREE.Group>();
  private avatars = new Map<string, THREE.Group>();
  private root = new THREE.Group();
  private avatarRoot = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private keys = new Set<string>();
  private rightHeld = false;
  private disposed = false;
  private cb: Callbacks;
  private container: HTMLElement;
  tool: ToolMode = "translate";
  snap = 0;
  playMode = false;
  playerPos = new THREE.Vector3(0, 1.6, -2);
  playerYaw = 0;
  playerPitch = 0;
  private velY = 0;
  physicsStep: ((dt: number) => void) | null = null;
  paused = false;
  private lastTime = performance.now();
  private selectionBox: THREE.BoxHelper | null = null;

  constructor(container: HTMLElement, cb: Callbacks) {
    this.container = container;
    this.cb = cb;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.xr.enabled = true;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.background = new THREE.Color("#54687e");
    this.scene.fog = new THREE.Fog("#54687e", 45, 140);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.camera.position.set(6, 5, -8);
    this.rig.add(this.camera);
    this.scene.add(this.rig, this.root, this.avatarRoot);

    const grid = new THREE.GridHelper(60, 60, 0x9aa4b2, 0x5b6572);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    grid.position.y = 0.01;
    this.scene.add(grid);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4f45, 0.75));

    this.camera.lookAt(this.camTarget);

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setMode("translate");
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener("dragging-changed", (e) => {
      if (!(e as unknown as { value: boolean }).value) this.emitTransform(true);
    });
    this.gizmo.addEventListener("objectChange", () => this.emitTransform(false));

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("wheel", this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("blur", this.onBlur);
    this.resize();
    this.renderer.setAnimationLoop(this.tick);
  }

  get flyHeld() { return this.rightHeld; }

  // Zoom sans molette : boutons +/− de la vue Scene et touches +/− du clavier.
  zoomBy(factor: number) {
    if (!this.playMode) this.dollyBy(factor);
  }

  private onBlur = () => { this.keys.clear(); this.rightHeld = false; this.drag = null; this.pointers.clear(); };
  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
    if (e.code === "Equal" || e.code === "NumpadAdd") this.zoomBy(0.88);
    else if (e.code === "Minus" || e.code === "NumpadSubtract") this.zoomBy(1.14);
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private pickAt(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node && !node.userData.goId) node = node.parent;
      if (node?.userData.goId) { this.cb.onSelect(node.userData.goId as string); return; }
    }
    this.cb.onSelect(null);
  }

  // Gestes caméra Unity (vue Scene, hors Play) :
  // Alt+glisser gauche = orbite · Alt+glisser droit = zoom · milieu = pan ·
  // droit maintenu = regard + vol WASD/QE · Hand Tool (Q) + glisser gauche = pan ·
  // tactile : 1 doigt = orbite (tap = sélection), 2 doigts = pincement zoom + pan.
  private onPointerDown = (e: PointerEvent) => {
    if (this.playMode) return;
    if ((this.gizmo as unknown as { dragging: boolean }).dragging) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      if (a && b) this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.drag = null;
      return;
    }
    const start = (mode: NonNullable<typeof this.drag>["mode"], touchSelect = false) => {
      this.drag = { mode, pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, moved: false, touchSelect };
    };
    if (e.pointerType === "touch") { start("orbit", true); return; }
    if (e.button === 1) { e.preventDefault(); start("pan"); return; }
    if (e.button === 2) {
      if (e.altKey) { start("dolly"); return; }
      this.rightHeld = true;
      start("look");
      return;
    }
    if (e.button !== 0) return;
    if (e.altKey) { start("orbit"); return; }
    if (this.tool === "hand") { start("pan"); return; }
    this.pickAt(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.playMode) return;
    const prev = this.pointers.get(e.pointerId);
    if (prev) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2 && prev) {
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0 && dist > 0) this.dollyBy(this.pinchDist / dist);
      this.pinchDist = dist;
      this.panBy(e.clientX - prev.x, e.clientY - prev.y);
      return;
    }
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 0) drag.moved = true;
    if (drag.mode === "orbit") this.orbitBy(dx, dy);
    else if (drag.mode === "pan") this.panBy(dx, dy);
    else if (drag.mode === "dolly") this.dollyBy(Math.exp(dy * 0.006));
    else this.lookBy(dx, dy);
  };

  private onPointerUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (e.button === 2) this.rightHeld = false;
    const drag = this.drag;
    if (drag && drag.pointerId === e.pointerId) {
      if (drag.touchSelect && !drag.moved && !this.playMode) this.pickAt(e.clientX, e.clientY);
      this.drag = null;
    }
  };

  private orbitBy(dx: number, dy: number) {
    const offset = this.camera.position.clone().sub(this.camTarget);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta -= dx * 0.005;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * 0.005, 0.05, Math.PI - 0.05);
    this.camera.position.copy(this.camTarget).add(new THREE.Vector3().setFromSpherical(spherical));
    this.camera.lookAt(this.camTarget);
  }

  private panBy(dx: number, dy: number) {
    const dist = this.camera.position.distanceTo(this.camTarget);
    const scale = dist * 0.0016;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    const move = right.multiplyScalar(-dx * scale).add(up.multiplyScalar(dy * scale));
    this.camera.position.add(move);
    this.camTarget.add(move);
    this.camera.lookAt(this.camTarget);
  }

  private dollyBy(factor: number) {
    const offset = this.camera.position.clone().sub(this.camTarget);
    const dist = THREE.MathUtils.clamp(offset.length() * factor, 0.5, 120);
    offset.setLength(dist);
    this.camera.position.copy(this.camTarget).add(offset);
    this.camera.lookAt(this.camTarget);
  }

  private lookBy(dx: number, dy: number) {
    const dist = this.camera.position.distanceTo(this.camTarget);
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ");
    euler.y -= dx * 0.0035;
    euler.x = THREE.MathUtils.clamp(euler.x - dy * 0.0035, -1.45, 1.45);
    euler.z = 0;
    this.camera.quaternion.setFromEuler(euler);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.camTarget.copy(this.camera.position).add(forward.multiplyScalar(Math.max(dist, 1)));
  }

  private onWheel = (e: WheelEvent) => {
    if (this.playMode) return;
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const factor = Math.exp(delta * 0.0012);
    // Zoom vers le curseur : le point focal glisse vers le rayon visé en zoomant.
    if (factor < 1) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const dist = this.camera.position.distanceTo(this.camTarget);
      const point = this.raycaster.ray.at(dist, new THREE.Vector3());
      const shift = point.sub(this.camTarget).multiplyScalar((1 - factor) * 0.7);
      this.camTarget.add(shift);
      this.camera.position.add(shift);
    }
    this.dollyBy(factor);
  };

  private emitTransform(commit: boolean) {
    const obj = this.gizmo.object;
    if (!obj?.userData.goId) return;
    const e = obj.rotation;
    this.cb.onTransform(
      obj.userData.goId as string,
      [obj.position.x, obj.position.y, obj.position.z],
      [(e.x * 180) / Math.PI, (e.y * 180) / Math.PI, (e.z * 180) / Math.PI],
      [obj.scale.x, obj.scale.y, obj.scale.z],
      commit,
    );
    this.refreshSelectionBox();
  }

  setTool(tool: ToolMode) {
    this.tool = tool;
    if (tool !== "hand") this.gizmo.setMode(tool);
    this.gizmo.enabled = tool !== "hand" && !this.playMode;
    if (tool === "hand") this.gizmo.detach();
  }
  setSnap(increment: number) {
    this.snap = increment;
    this.gizmo.translationSnap = increment > 0 ? increment : null;
    this.gizmo.rotationSnap = increment > 0 ? THREE.MathUtils.degToRad(15) : null;
    this.gizmo.scaleSnap = increment > 0 ? 0.1 : null;
  }

  sync(sceneData: SceneData, selectedId: string | null) {
    const seen = new Set<string>();
    for (const o of sceneData.objects) {
      seen.add(o.id);
      let group = this.objects.get(o.id);
      if (!group || group.userData.kind !== o.kind) {
        if (group) { group.parent?.remove(group); }
        group = this.buildObject(o);
        this.objects.set(o.id, group);
      }
      // parent
      const parentGroup = o.parentId ? this.objects.get(o.parentId) : undefined;
      const desiredParent = parentGroup ?? this.root;
      if (group.parent !== desiredParent) desiredParent.add(group);
      const draggingThis = (this.gizmo as unknown as { dragging: boolean }).dragging && this.gizmo.object === group;
      if (!draggingThis) {
        group.position.set(...o.pos);
        group.rotation.set(
          THREE.MathUtils.degToRad(o.rot[0]),
          THREE.MathUtils.degToRad(o.rot[1]),
          THREE.MathUtils.degToRad(o.rot[2]),
        );
        group.scale.set(...o.scale);
      }
      group.visible = o.active;
      this.updateObjectVisual(group, o);
    }
    for (const [id, group] of this.objects) {
      if (!seen.has(id)) { group.parent?.remove(group); this.objects.delete(id); }
    }
    // gizmo + selection outline
    const selected = selectedId ? this.objects.get(selectedId) : undefined;
    if (selected && this.tool !== "hand" && !this.playMode) {
      if (this.gizmo.object !== selected) this.gizmo.attach(selected);
    } else if (this.gizmo.object) this.gizmo.detach();
    this.refreshSelectionBox(selected);
  }

  private refreshSelectionBox(selected?: THREE.Group) {
    if (this.selectionBox) { this.scene.remove(this.selectionBox); this.selectionBox.dispose(); this.selectionBox = null; }
    const target = selected ?? (this.gizmo.object as THREE.Group | undefined);
    if (target && target.visible) {
      this.selectionBox = new THREE.BoxHelper(target, 0x2dd4ee);
      this.scene.add(this.selectionBox);
    }
  }

  private buildObject(o: GameObjectData): THREE.Group {
    const group = new THREE.Group();
    group.userData.goId = o.id;
    group.userData.kind = o.kind;
    if (isMeshKind(o.kind)) {
      const mesh = new THREE.Mesh(
        geometryFor(o.kind),
        new THREE.MeshStandardMaterial({ color: o.color, roughness: o.roughness, metalness: o.metalness, side: THREE.DoubleSide }),
      );
      mesh.castShadow = o.kind !== "plane";
      mesh.receiveShadow = true;
      if (o.kind === "plane") mesh.rotation.x = -Math.PI / 2;
      if (o.kind === "video") (mesh.material as THREE.MeshStandardMaterial).emissive = new THREE.Color("#1d4ed8");
      if (o.kind === "mirror") {
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.metalness = 1; m.roughness = 0.05;
      }
      mesh.name = "mesh";
      group.add(mesh);
    } else if (isLightKind(o.kind)) {
      const light = o.kind === "dirLight"
        ? new THREE.DirectionalLight(o.light.color, o.light.intensity)
        : o.kind === "pointLight"
          ? new THREE.PointLight(o.light.color, o.light.intensity, o.light.range)
          : new THREE.SpotLight(o.light.color, o.light.intensity, o.light.range, THREE.MathUtils.degToRad(o.light.angle));
      light.name = "light";
      if (o.kind === "dirLight") {
        light.castShadow = true;
        (light as THREE.DirectionalLight).shadow.camera.left = -20;
        (light as THREE.DirectionalLight).shadow.camera.right = 20;
        (light as THREE.DirectionalLight).shadow.camera.top = 20;
        (light as THREE.DirectionalLight).shadow.camera.bottom = -20;
        light.position.set(0, 0, 0);
        const target = new THREE.Object3D();
        target.position.set(0, 0, -1);
        group.add(target);
        (light as THREE.DirectionalLight).target = target;
      }
      group.add(light);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 16, 12),
        new THREE.MeshBasicMaterial({ color: "#ffd97a" }),
      );
      bulb.name = "gizmo-icon";
      group.add(bulb);
    } else if (o.kind === "camera") {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.6, 4),
        new THREE.MeshStandardMaterial({ color: "#e8eaed", roughness: 0.4, wireframe: true }),
      );
      cone.rotation.x = -Math.PI / 2;
      cone.name = "gizmo-icon";
      group.add(cone);
    } else if (o.kind === "spawn") {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.045, 10, 40),
        new THREE.MeshStandardMaterial({ color: "#4ade80", emissive: "#14532d", roughness: 0.4 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.6, 10),
        new THREE.MeshStandardMaterial({ color: "#4ade80", roughness: 0.4 }),
      );
      pole.position.y = 0.8;
      group.add(ring, pole);
    } else if (o.kind === "portal") {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.07, 12, 48),
        new THREE.MeshStandardMaterial({ color: "#a78bfa", emissive: "#4c1d95", roughness: 0.35 }),
      );
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.8, 40),
        new THREE.MeshBasicMaterial({ color: "#7c5cd6", transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      );
      group.add(ring, disc);
    } else {
      const dot = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12),
        new THREE.MeshBasicMaterial({ color: "#c8ccd4", wireframe: true }),
      );
      dot.name = "gizmo-icon";
      group.add(dot);
    }
    return group;
  }

  private updateObjectVisual(group: THREE.Group, o: GameObjectData) {
    const mesh = group.getObjectByName("mesh") as THREE.Mesh | undefined;
    if (mesh) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(o.color);
      mat.roughness = o.roughness;
      mat.metalness = o.metalness;
    }
    const light = group.getObjectByName("light") as THREE.Light | undefined;
    if (light) {
      light.color.set(o.light.color);
      light.intensity = o.kind === "dirLight" ? o.light.intensity : o.light.intensity * 12;
      if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) light.distance = o.light.range;
      if (light instanceof THREE.SpotLight) light.angle = THREE.MathUtils.degToRad(o.light.angle);
    }
  }

  syncAvatars(presences: Presence[], selfId: string) {
    const seen = new Set<string>();
    for (const p of presences) {
      if (p.id === selfId) continue;
      seen.add(p.id);
      let avatar = this.avatars.get(p.id);
      if (!avatar || avatar.userData.pseudo !== p.pseudo) {
        if (avatar) this.avatarRoot.remove(avatar);
        avatar = makeAvatar(p);
        avatar.userData.pseudo = p.pseudo;
        avatar.position.set(p.pos[0], p.pos[1] - 0.35, p.pos[2]);
        this.avatars.set(p.id, avatar);
        this.avatarRoot.add(avatar);
      }
      avatar.userData.target = new THREE.Vector3(p.pos[0], p.pos[1] - 0.35, p.pos[2]);
      avatar.userData.targetYaw = p.yaw;
    }
    for (const [id, avatar] of this.avatars) {
      if (!seen.has(id)) { this.avatarRoot.remove(avatar); this.avatars.delete(id); }
    }
  }

  focusOn(id: string) {
    const group = this.objects.get(id);
    if (!group) return;
    const box = new THREE.Box3().setFromObject(group);
    const center = box.isEmpty() ? group.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 0.5);
    const dist = THREE.MathUtils.clamp(radius / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.15, 2, 40);
    const dir = this.camera.position.clone().sub(this.camTarget);
    if (dir.lengthSq() < 0.001) dir.set(1, 0.7, -1);
    dir.normalize().multiplyScalar(dist);
    this.camTarget.copy(center);
    this.camera.position.copy(center).add(dir);
    this.camera.lookAt(this.camTarget);
  }

  // F sans sélection : cadrer la map entière.
  frameAll() {
    const box = new THREE.Box3();
    for (const group of this.objects.values()) {
      if (group.visible) box.expandByObject(group);
    }
    if (box.isEmpty()) {
      this.camTarget.set(0, 0.6, 0);
      this.camera.position.set(6, 5, -8);
      this.camera.lookAt(this.camTarget);
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 1);
    const dist = THREE.MathUtils.clamp(radius / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.1, 4, 90);
    const dir = this.camera.position.clone().sub(this.camTarget);
    if (dir.lengthSq() < 0.001) dir.set(1, 0.7, -1);
    dir.normalize().multiplyScalar(dist);
    this.camTarget.copy(center);
    this.camera.position.copy(center).add(dir);
    this.camera.lookAt(this.camTarget);
  }

  async enterVR(): Promise<EnterVRResult> {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean>; requestSession(m: string, o?: object): Promise<unknown> } }).xr;
    if (!xr) {
      if (xrBlockedByPermissionsPolicy()) {
        this.cb.onLog("VR immersive bloquée par la fenêtre intégrée qui affiche l'éditeur (permission WebXR non accordée à cette fenêtre) : ouvre l'espace en plein écran dans le navigateur du casque pour entrer en VR. Mode bureau complet actif en attendant.", "warning");
        return "blocked";
      }
      this.cb.onLog("WebXR non disponible dans ce navigateur : mode bureau complet actif.", "warning");
      return "unsupported";
    }
    try {
      const supported = await xr.isSessionSupported("immersive-vr");
      if (!supported) { this.cb.onLog("Aucun casque VR détecté (immersive-vr non supporté) : mode bureau complet actif.", "warning"); return "unsupported"; }
      const session = await xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor"] });
      await this.renderer.xr.setSession(session as never);
      this.cb.onLog("Session WebXR immersive-vr démarrée.", "log");
      return "started";
    } catch (err) {
      // Message clair en français d'abord, puis l'erreur brute exacte du
      // navigateur, intégrale et copiable (demande explicite de Nicolas).
      const raw = err instanceof Error ? err.message : String(err);
      if (isPermissionsPolicyRefusal(err)) {
        this.cb.onLog("VR immersive bloquée par la fenêtre intégrée qui affiche l'éditeur (permission WebXR non accordée à cette fenêtre) : ouvre l'espace en plein écran dans le navigateur du casque pour entrer en VR. Mode bureau complet actif en attendant. Erreur brute du navigateur ci-dessous :", "warning");
        this.cb.onLog(raw, "error");
        return "blocked";
      }
      this.cb.onLog("Entrée VR refusée par le navigateur ou le casque : vérifie que le casque est prêt, puis réessaie. Mode bureau complet actif. Erreur brute du navigateur ci-dessous :", "warning");
      this.cb.onLog(raw, "error");
      return "refused";
    }
  }
  get inVR() { return this.renderer.xr.isPresenting; }

  startPlay(spawn: Vec3) {
    this.playMode = true;
    this.gizmo.detach();
    this.drag = null;
    this.rightHeld = false;
    this.playerPos.set(spawn[0], Math.max(spawn[1], 0) + 1.6, spawn[2]);
    this.playerYaw = Math.PI; // regarde vers +Z depuis le spawn
    this.playerPitch = 0;
    this.velY = 0;
  }
  stopPlay() {
    this.playMode = false;
    this.camera.position.set(6, 5, -8);
    this.camTarget.set(0, 0.6, 0);
    this.camera.lookAt(this.camTarget);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    try {
      // avatars : interpolation douce
      for (const avatar of this.avatars.values()) {
        const target = avatar.userData.target as THREE.Vector3 | undefined;
        if (target) avatar.position.lerp(target, 0.25);
        const ty = avatar.userData.targetYaw as number | undefined;
        if (typeof ty === "number") avatar.rotation.y += (ty - avatar.rotation.y) * 0.25;
      }
      if (this.playMode && !this.paused) {
        this.physicsStep?.(dt);
        this.movePlayer(dt);
      }
      if (!this.playMode && this.rightHeld) this.flyCamera(dt);
      if (this.renderer.xr.isPresenting) {
        const cam = this.renderer.xr.getCamera();
        const p = new THREE.Vector3();
        cam.getWorldPosition(p);
        this.playerPos.copy(p);
      }
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      this.cb.onLog(`Erreur rendu : ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  };

  private flyCamera(dt: number) {
    const speed = (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 14 : 6) * dt;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
    const move = new THREE.Vector3();
    // Codes physiques (position WASD) : sur AZERTY ça donne ZQSD + A bas / E haut, comme Unity.
    if (this.keys.has("KeyW")) move.add(forward);
    if (this.keys.has("KeyS")) move.sub(forward);
    if (this.keys.has("KeyD")) move.add(right);
    if (this.keys.has("KeyA")) move.sub(right);
    if (this.keys.has("KeyE")) move.y += 1;
    if (this.keys.has("KeyQ")) move.y -= 1;
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      this.camera.position.add(move);
      this.camTarget.add(move);
    }
  }

  private movePlayer(dt: number) {
    const speed = (this.keys.has("ShiftLeft") ? 7 : 3.6) * dt;
    const sin = Math.sin(this.playerYaw), cos = Math.cos(this.playerYaw);
    const move = new THREE.Vector3();
    if (this.keys.has("KeyW") || this.keys.has("KeyZ") || this.keys.has("ArrowUp")) move.add(new THREE.Vector3(-sin, 0, -cos));
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) move.add(new THREE.Vector3(sin, 0, cos));
    if (this.keys.has("KeyA") || this.keys.has("KeyQ") || this.keys.has("ArrowLeft")) move.add(new THREE.Vector3(-cos, 0, sin));
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) move.add(new THREE.Vector3(cos, 0, -sin));
    if (move.lengthSq() > 0) this.playerPos.add(move.normalize().multiplyScalar(speed));
    if (this.keys.has("ArrowLeft")) this.playerYaw += dt * 1.8;
    if (this.keys.has("ArrowRight")) this.playerYaw -= dt * 1.8;
    // gravité simple jusqu'au sol (yeux à 1,6 m)
    this.velY -= 9.81 * dt;
    this.playerPos.y += this.velY * dt;
    if (this.playerPos.y <= 1.6) { this.playerPos.y = 1.6; this.velY = 0; }
    if (this.keys.has("Space") && this.playerPos.y <= 1.61) this.velY = 4.2;
    if (!this.renderer.xr.isPresenting) {
      this.camera.position.copy(this.playerPos);
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0, "YXZ");
    }
  }

  lookDelta(dx: number, dy: number) {
    if (!this.playMode) return;
    this.playerYaw -= dx * 0.0035;
    this.playerPitch = Math.max(-1.4, Math.min(1.4, this.playerPitch - dy * 0.0035));
  }

  editorPresence(): { pos: Vec3; yaw: number } {
    if (this.playMode || this.renderer.xr.isPresenting) {
      return { pos: [this.playerPos.x, this.playerPos.y, this.playerPos.z], yaw: this.playerYaw + Math.PI };
    }
    const t = this.camTarget;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return { pos: [t.x, Math.max(t.y, 0.4) + 1.2, t.z], yaw: Math.atan2(dir.x, dir.z) + Math.PI };
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
    window.removeEventListener("blur", this.onBlur);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
