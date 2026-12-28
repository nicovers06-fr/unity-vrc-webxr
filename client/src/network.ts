// Mesh WebRTC P2P : DataChannel (présence / éditions de scène) + piste audio
// getUserMedia (vocal client-à-client). Signalisation : relais WebSocket public
// si une URL est configurée, sinon boîte aux lettres des actions serveur.
import { api } from "./api";
import type { ProjectOp } from "./projectSync";

// Aucun pseudo reçu des autres clients : étiquette locale générique.
export interface PeerInfo { id: string; color: string; pos: number[]; yaw: number; mic: boolean }
export type DataMessage =
  | { t: "presence"; pos: [number, number, number]; yaw: number; mic: boolean }
  // Projet complet de la room (1 projet par room) : point de
  // synchronisation explicite (Ctrl+S, sortie de room, nouveau projet).
  // "scene" reste accepté en réception pour un pair resté sur l'ancienne
  // version (scène seule).
  | { t: "project"; sceneJson: string; blueprintId: string; prefabsJson: string }
  // Synchronisation fluide du projet remote : ops incrémentales
  // (objet créé/modifié/supprimé, meta) diffusées en quasi temps réel.
  | { t: "ops"; ops: ProjectOp[] }
  | { t: "scene"; sceneJson: string }
  | { t: "hello"; color: string };

export interface RoomProject {
  sceneJson: string;
  blueprintId: string;
  prefabsJson: string;
}

interface NetCallbacks {
  onPeers: (peers: PeerInfo[]) => void;
  onData: (from: string, msg: DataMessage) => void;
  onLog: (msg: string, type: "log" | "warning" | "error") => void;
  onVoiceState: (peerId: string, connected: boolean) => void;
  getPresence: () => { pos: [number, number, number]; yaw: number; mic: boolean };
  onSceneVersion: (version: number, updatedBy: string) => void;
}

export interface NetSettings { relayUrl: string; turnUrl: string; turnUser: string; turnCred: string }

interface PeerConn {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  audio: HTMLAudioElement;
  makingOffer: boolean;
}

export class RoomNetwork {
  readonly peerId: string;
  code = "";
  pseudo = "";
  color = "#ff7a1a";
  mode: "integree" | "relais" = "integree";
  micOn = false;
  private cb: NetCallbacks;
  private settings: NetSettings;
  private conns = new Map<string, PeerConn>();
  private localStream: MediaStream | null = null;
  private timers: number[] = [];
  private signalCursor = 0;
  private ws: WebSocket | null = null;
  private stopped = false;
  peers: PeerInfo[] = [];

  constructor(cb: NetCallbacks, settings: NetSettings) {
    this.cb = cb;
    this.settings = settings;
    this.peerId = `peer-${Math.random().toString(36).slice(2, 10)}`;
  }

  private iceServers(): RTCIceServer[] {
    const servers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
    if (this.settings.turnUrl.trim()) {
      servers.push({
        urls: this.settings.turnUrl.trim(),
        username: this.settings.turnUser || undefined,
        credential: this.settings.turnCred || undefined,
      });
    }
    return servers;
  }

  async create(project: RoomProject, pseudo: string, color: string) {
    this.pseudo = pseudo; this.color = color;
    const res = await api.createRoom({
      pseudo, peerId: this.peerId, color,
      sceneJson: project.sceneJson, blueprintId: project.blueprintId, prefabsJson: project.prefabsJson,
    });
    if (!res.ok) throw new Error(res.error ?? "Création de room impossible.");
    this.code = res.code;
    this.peers = res.peers;
    this.startLoops();
    return res;
  }

  async join(code: string, pseudo: string, color: string) {
    this.pseudo = pseudo; this.color = color;
    const res = await api.joinRoom({ code: code.trim().toUpperCase(), pseudo, peerId: this.peerId, color });
    if (!res.ok) throw new Error(res.error ?? "Room introuvable.");
    this.code = code.trim().toUpperCase();
    this.peers = res.peers;
    this.startLoops();
    return res;
  }

  private startLoops() {
    this.mode = this.settings.relayUrl.trim() ? "relais" : "integree";
    if (this.mode === "relais") this.connectRelay();
    // heartbeat présence (fallback si DataChannel fermé) : 1,5 s
    const hb = window.setInterval(() => { void this.heartbeat(); }, 1500);
    // poll signalisation intégrée : 900 ms
    const poll = window.setInterval(() => { void this.poll(); }, 900);
    // présence P2P rapide : 120 ms
    const pres = window.setInterval(() => {
      const p = this.cb.getPresence();
      this.broadcast({ t: "presence", pos: p.pos, yaw: p.yaw, mic: p.mic });
    }, 120);
    this.timers = [hb, poll, pres];
    void this.heartbeat();
  }

  private connectRelay() {
    try {
      const ws = new WebSocket(this.settings.relayUrl.trim());
      this.ws = ws;
      ws.onopen = () => {
        // Authentification dans le premier message, jamais dans l'URL.
        ws.send(JSON.stringify({ type: "join", room: this.code, code: this.code, pseudo: this.pseudo, peerId: this.peerId, color: this.color }));
        this.cb.onLog(`Relais WebSocket connecté : ${this.settings.relayUrl.trim()}`, "log");
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; from?: string; payload?: unknown; peers?: PeerInfo[] };
          if (msg.type === "signal" && msg.from) void this.handleSignal(msg.from, msg.payload);
          if (msg.type === "peers" && Array.isArray(msg.peers)) {
            // Le relais ne renvoie que id/color (jamais de pseudo) : on garde la
            // présence fine déjà connue (heartbeat/DataChannel) pour ne
            // pas faire sauter les avatars à la position par défaut.
            const known = new Map(this.peers.map((p) => [p.id, p]));
            this.applyPeers(msg.peers.map((p) => {
              const prev = known.get(p.id);
              return prev ? { ...p, pos: prev.pos, yaw: prev.yaw, mic: prev.mic } : p;
            }));
          }
        } catch { /* ignore */ }
      };
      ws.onerror = () => this.cb.onLog("Relais WebSocket injoignable : la signalisation intégrée prend le relais.", "warning");
      ws.onclose = () => { if (!this.stopped) this.cb.onLog("Relais WebSocket fermé : signalisation intégrée active.", "warning"); };
    } catch {
      this.cb.onLog("URL de relais invalide : signalisation intégrée active.", "warning");
    }
  }

  private async heartbeat() {
    if (!this.code || this.stopped) return;
    try {
      const p = this.cb.getPresence();
      const res = await api.heartbeat({
        code: this.code, peerId: this.peerId,
        pos: [p.pos[0], p.pos[1], p.pos[2]], yaw: p.yaw, mic: p.mic,
      });
      if (res.ok) {
        this.applyPeers(res.peers);
        this.cb.onSceneVersion(res.sceneVersion, res.sceneUpdatedBy);
      }
    } catch { /* réseau instable : on réessaiera */ }
  }

  private async poll() {
    if (!this.code || this.stopped || this.mode === "relais") return;
    try {
      const res = await api.pollSignals({ code: this.code, peerId: this.peerId, afterId: this.signalCursor });
      if (!res.ok) return;
      this.signalCursor = res.lastId;
      for (const sig of res.signals) {
        try { await this.handleSignal(sig.fromPeer, JSON.parse(sig.payload) as unknown); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }

  private applyPeers(peers: PeerInfo[]) {
    this.peers = peers;
    this.cb.onPeers(peers);
    const others = peers.filter((p) => p.id !== this.peerId);
    for (const other of others) {
      if (!this.conns.has(other.id)) void this.connectTo(other.id);
    }
    for (const [id, conn] of this.conns) {
      if (!others.some((p) => p.id === id)) {
        conn.pc.close();
        conn.audio.remove();
        this.conns.delete(id);
        this.cb.onVoiceState(id, false);
      }
    }
  }

  private async sendSignal(to: string, payload: unknown) {
    if (this.mode === "relais" && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "signal", room: this.code, from: this.peerId, to, payload }));
      return;
    }
    try {
      await api.postSignal({ code: this.code, fromPeer: this.peerId, toPeer: to, payload: JSON.stringify(payload) });
    } catch { /* ignore */ }
  }

  private async connectTo(otherId: string) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers() });
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.dataset.peer = otherId;
    document.body.appendChild(audio);
    const conn: PeerConn = { pc, dc: null, audio, makingOffer: false };
    this.conns.set(otherId, conn);

    pc.onicecandidate = (e) => {
      if (e.candidate) void this.sendSignal(otherId, { kind: "ice", candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (stream) { audio.srcObject = stream; void audio.play().catch(() => undefined); }
      this.cb.onVoiceState(otherId, true);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") this.cb.onLog(`P2P connecté avec ${otherId.slice(0, 12)}…`, "log");
      if (pc.connectionState === "failed") this.cb.onLog("Connexion P2P échouée (NAT strict ?) : présence et scène restent synchronisées via le serveur, ajoute un TURN si besoin.", "warning");
    };
    pc.ondatachannel = (e) => this.bindDataChannel(otherId, conn, e.channel);
    pc.onnegotiationneeded = () => { void this.makeOffer(otherId, conn); };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);
    }
    // L'initiateur est déterminé de façon stable pour éviter les collisions d'offres.
    if (this.peerId < otherId) {
      const dc = pc.createDataChannel("data");
      this.bindDataChannel(otherId, conn, dc);
    }
  }

  private bindDataChannel(otherId: string, conn: PeerConn, dc: RTCDataChannel) {
    conn.dc = dc;
    dc.onopen = () => {
      this.cb.onLog(`DataChannel ouvert avec ${otherId.slice(0, 12)}…`, "log");
      const p = this.cb.getPresence();
      dc.send(JSON.stringify({ t: "presence", pos: p.pos, yaw: p.yaw, mic: p.mic } satisfies DataMessage));
    };
    dc.onmessage = (e) => {
      try { this.cb.onData(otherId, JSON.parse(String(e.data)) as DataMessage); } catch { /* ignore */ }
    };
  }

  private async makeOffer(otherId: string, conn: PeerConn) {
    if (conn.makingOffer || conn.pc.signalingState !== "stable") return;
    try {
      conn.makingOffer = true;
      const offer = await conn.pc.createOffer();
      await conn.pc.setLocalDescription(offer);
      await this.sendSignal(otherId, { kind: "sdp", sdp: conn.pc.localDescription });
    } catch { /* ignore */ } finally { conn.makingOffer = false; }
  }

  private async handleSignal(from: string, payload: unknown) {
    if (!this.conns.has(from)) await this.connectTo(from);
    const conn = this.conns.get(from);
    if (!conn || !payload || typeof payload !== "object") return;
    const msg = payload as { kind?: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    try {
      if (msg.kind === "sdp" && msg.sdp) {
        const polite = this.peerId > from;
        if (msg.sdp.type === "offer" && (conn.makingOffer || conn.pc.signalingState !== "stable")) {
          if (!polite) return;
          await conn.pc.setLocalDescription({ type: "rollback" });
        }
        await conn.pc.setRemoteDescription(msg.sdp);
        if (msg.sdp.type === "offer") {
          const answer = await conn.pc.createAnswer();
          await conn.pc.setLocalDescription(answer);
          await this.sendSignal(from, { kind: "sdp", sdp: conn.pc.localDescription });
        }
      } else if (msg.kind === "ice" && msg.candidate) {
        await conn.pc.addIceCandidate(msg.candidate);
      }
    } catch { /* négociation instable : heartbeat resynchronisera */ }
  }

  broadcast(msg: DataMessage) {
    const text = JSON.stringify(msg);
    for (const conn of this.conns.values()) {
      if (conn.dc?.readyState === "open") {
        try { conn.dc.send(text); } catch { /* ignore */ }
      }
    }
  }

  async setMic(on: boolean): Promise<boolean> {
    if (on && !this.localStream) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        this.cb.onLog("Micro refusé ou indisponible : vocal sortant désactivé, tu peux toujours entendre les autres.", "warning");
        return false;
      }
      for (const conn of this.conns.values()) {
        for (const track of this.localStream.getTracks()) conn.pc.addTrack(track, this.localStream);
      }
    }
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) track.enabled = on;
    }
    this.micOn = on;
    return true;
  }

  // Dernière erreur brute de sauvegarde room (null si la dernière a
  // réussi) : l'UI l'affiche en français + détail, copie locale à l'appui.
  lastSaveError: string | null = null;

  // Sauvegarde le projet complet de CETTE room (et d'elle seule).
  async saveRoomProject(project: RoomProject): Promise<number> {
    if (!this.code) return 0;
    try {
      const res = await api.saveScene({
        code: this.code, peerId: this.peerId,
        sceneJson: project.sceneJson, blueprintId: project.blueprintId, prefabsJson: project.prefabsJson,
      });
      if (res.ok) { this.lastSaveError = null; return res.sceneVersion; }
      this.lastSaveError = "sauvegarde room refusée par le serveur (session expirée ?)";
      return 0;
    } catch (err) {
      this.lastSaveError = err instanceof Error ? err.message : String(err);
      return 0;
    }
  }
  async fetchProject(): Promise<(RoomProject & { sceneVersion: number }) | null> {
    if (!this.code) return null;
    try {
      const res = await api.getScene({ code: this.code, peerId: this.peerId });
      return res.ok
        ? { sceneJson: res.sceneJson, blueprintId: res.blueprintId, prefabsJson: res.prefabsJson, sceneVersion: res.sceneVersion }
        : null;
    } catch { return null; }
  }

  async leave() {
    this.stopped = true;
    for (const t of this.timers) window.clearInterval(t);
    this.ws?.close();
    for (const conn of this.conns.values()) { conn.pc.close(); conn.audio.remove(); }
    this.conns.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    if (this.code) {
      try { await api.leaveRoom({ code: this.code, peerId: this.peerId }); } catch { /* ignore */ }
    }
  }
}
