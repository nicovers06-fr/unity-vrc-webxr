// Client API maison, sans dépendance au SDK privé de l'espace hébergé :
// le même code tourne dans l'espace Muse et dans le serveur standalone
// auto-hébergé (repo public, CI GitHub). Protocole partagé des deux côtés :
// POST ./actions avec { action, args }, réponse { data } ou { error }.
// Les types ci-dessous reflètent le contrat de server/src/actions.ts
// (espace, SQLite) et de server/standalone.mjs (auto-hébergé, PostgreSQL) :
// toute évolution d'une action se répercute ici et dans les deux serveurs.
//
// Gros projets de ROOM (ADR-0036) : sceneJson/prefabsJson sont compressés
// gzip+base64 (préfixe gz1:, projectPayload.ts) à cette frontière quand
// ils sont gros, stockés tels quels par les deux serveurs (chaîne opaque)
// et décompressés ici à la réception. Le reste du client ne voit que du
// JSON en clair. Les actions idempotentes (sauvegardes room, lectures)
// sont réessayées sur erreur réseau ou HTTP 502/503/504 (proxy alwaysdata).
//
// Projet solo 100 % local (ADR-0037) : aucune action ne sauvegarde le
// solo côté serveur. Le serveur ne sert qu'aux rooms (projet partagé),
// au relais/signalisation et aux préférences relais/TURN du propriétaire.
// Seules exceptions héritées, une fois par navigateur : lire l'ancien
// solo serveur pour le migrer en IndexedDB, puis purger cette copie.
import { decodeProjectPayload, encodeProjectPayload } from "./projectPayload";

// Aucun pseudo reçu : le serveur reconnaît le créateur synchronisé,
// mais ne rediffuse le pseudo de personne aux clients.
export interface Peer {
  id: string;
  color: string;
  pos: number[];
  yaw: number;
  mic: boolean;
}

export interface ActionContract {
  // 1 projet par room : create/join/save/get transportent le projet
  // complet de la room (scène + Blueprint ID + prefabs du projet),
  // distinct du projet solo local (localSoloProject.ts, IndexedDB).
  // Créer une room en copiant le solo est le seul envoi du projet
  // local vers le serveur ; rejoindre une room n'envoie pas le solo.
  createRoom: {
    request: { pseudo: string; peerId: string; color: string; sceneJson: string; blueprintId?: string; prefabsJson?: string };
    response: { ok: boolean; code: string; peers: Peer[]; sceneJson: string; blueprintId: string; prefabsJson: string; sceneVersion: number; error: string | null };
  };
  joinRoom: {
    request: { pseudo: string; peerId: string; color: string; code: string };
    response: { ok: boolean; peers: Peer[]; sceneJson: string; blueprintId: string; prefabsJson: string; sceneVersion: number; error: string | null };
  };
  heartbeat: {
    request: { code: string; peerId: string; pos: [number, number, number]; yaw: number; mic: boolean };
    response: { ok: boolean; peers: Peer[]; sceneVersion: number; sceneUpdatedBy: string };
  };
  postSignal: {
    request: { code: string; fromPeer: string; toPeer: string; payload: string };
    response: { ok: boolean };
  };
  pollSignals: {
    request: { code: string; peerId: string; afterId: number };
    response: { ok: boolean; signals: { id: number; fromPeer: string; payload: string }[]; lastId: number };
  };
  saveScene: {
    request: { code: string; peerId: string; sceneJson: string; blueprintId?: string; prefabsJson?: string };
    response: { ok: boolean; sceneVersion: number };
  };
  getScene: {
    request: { code: string; peerId: string };
    response: { ok: boolean; sceneJson: string; blueprintId: string; prefabsJson: string; sceneVersion: number };
  };
  // Configuration serveur uniquement (propriétaire/invité, standalone,
  // couleur, relais, TURN) : jamais le projet solo, qui vit en local.
  // Pas de pseudo : il ne vit que dans le localStorage du navigateur de
  // chacun (pseudoStorage.ts), jamais côté serveur.
  loadServerConfig: {
    request: Record<string, never>;
    response: {
      isOwner: boolean;
      standalone: boolean;
      color: string;
      relayUrl: string;
      turnUrl: string;
      turnUser: string;
      turnCred: string;
    };
  };
  // Migration douce, une fois : ancien solo serveur du propriétaire,
  // récupéré uniquement si ce navigateur n'a pas encore de projet local.
  loadLegacySoloProject: {
    request: Record<string, never>;
    response: {
      ok: boolean;
      isOwner: boolean;
      hasProject: boolean;
      sceneJson: string;
      prefabsJson: string;
      blueprintId: string;
      error: string | null;
    };
  };
  // Après écriture locale réussie du solo migré : purge la copie serveur.
  clearLegacySoloProject: {
    request: Record<string, never>;
    response: { ok: boolean; error: string | null };
  };
  savePreferences: {
    request: { color: string; relayUrl: string; turnUrl: string; turnUser: string; turnCred: string };
    response: { ok: boolean; error: string | null };
  };
  leaveRoom: {
    request: { code: string; peerId: string };
    response: { ok: boolean };
  };
}

export type ApiRequest<K extends keyof ActionContract> = ActionContract[K]["request"];
export type ApiResponse<K extends keyof ActionContract> = ActionContract[K]["response"];

// Actions réessayées automatiquement : idempotentes (réécrire le même
// projet, relire) — jamais createRoom (créerait plusieurs rooms) ni
// postSignal (doublons de signalisation).
const RETRYABLE_ACTIONS = new Set([
  "saveScene", "loadServerConfig", "loadLegacySoloProject",
  "clearLegacySoloProject", "getScene", "heartbeat", "pollSignals",
]);
const RETRY_DELAYS_MS = [600, 1500];

// Champs projet compressés à l'envoi / décompressés à la réception.
const ENCODE_REQUEST_FIELDS: Record<string, string[]> = {
  createRoom: ["sceneJson", "prefabsJson"],
  saveScene: ["sceneJson", "prefabsJson"],
};
const DECODE_RESPONSE_FIELDS: Record<string, string[]> = {
  createRoom: ["sceneJson", "prefabsJson"],
  joinRoom: ["sceneJson", "prefabsJson"],
  getScene: ["sceneJson", "prefabsJson"],
  loadLegacySoloProject: ["sceneJson", "prefabsJson"],
};

async function encodeRequestArgs(action: string, args: unknown): Promise<unknown> {
  const fields = ENCODE_REQUEST_FIELDS[action];
  if (!fields || !args || typeof args !== "object") return args;
  const out: Record<string, unknown> = { ...(args as Record<string, unknown>) };
  for (const field of fields) {
    if (typeof out[field] === "string") out[field] = await encodeProjectPayload(out[field]);
  }
  return out;
}

async function decodeResponseData(action: string, data: unknown): Promise<unknown> {
  const fields = DECODE_RESPONSE_FIELDS[action];
  if (!fields || !data || typeof data !== "object") return data;
  const out: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  for (const field of fields) {
    if (typeof out[field] === "string" && out[field]) out[field] = await decodeProjectPayload(out[field]);
  }
  return out;
}

class HttpActionError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function callActionOnce<K extends keyof ActionContract>(action: K, args: unknown): Promise<ApiResponse<K>> {
  const endpoint = new URL("./actions", window.location.href);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(`Serveur injoignable : vérifie ta connexion puis réessaie. Détail brut : ${raw}`);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* corps non-JSON : traité ci-dessous */
  }
  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof record.error === "string" && record.error
        ? record.error
        : typeof record.message === "string" && record.message
          ? record.message
          : `Le serveur a refusé l'action ${action} (HTTP ${res.status}).`;
    throw new HttpActionError(message, res.status);
  }
  if (!("data" in record)) {
    throw new Error(`Réponse serveur inattendue pour l'action ${action}.`);
  }
  return (await decodeResponseData(action, record.data)) as ApiResponse<K>;
}

async function callAction<K extends keyof ActionContract>(action: K, args: ApiRequest<K>): Promise<ApiResponse<K>> {
  const encodedArgs = await encodeRequestArgs(action, args);
  const attempts = RETRYABLE_ACTIONS.has(action) ? RETRY_DELAYS_MS.length + 1 : 1;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await callActionOnce(action, encodedArgs);
    } catch (err) {
      lastError = err;
      const retryable = !(err instanceof HttpActionError) || [502, 503, 504].includes(err.status);
      if (!retryable || attempt === attempts - 1) throw err;
      await new Promise((resolve) => { setTimeout(resolve, RETRY_DELAYS_MS[attempt]); });
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Action ${action} impossible.`);
}

type ApiClient = { [K in keyof ActionContract]: (args: ApiRequest<K>) => Promise<ApiResponse<K>> };

export const api = new Proxy(
  {},
  {
    get: (_target, prop: string) => (args: ApiRequest<keyof ActionContract>) =>
      callAction(prop as keyof ActionContract, args),
  },
) as ApiClient;
