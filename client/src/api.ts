// Client API maison, sans dépendance au SDK privé de l'espace hébergé :
// le même code tourne dans l'espace Muse et dans le serveur standalone
// auto-hébergé (repo public, CI GitHub). Protocole partagé des deux côtés :
// POST ./actions avec { action, args }, réponse { data } ou { error }.
// Les types ci-dessous reflètent le contrat de server/src/actions.ts
// (espace, SQLite) et de server/standalone.mjs (auto-hébergé, PostgreSQL) :
// toute évolution d'une action se répercute ici et dans les deux serveurs.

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
  // distinct du projet solo (loadWorkspace/saveProject).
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
  loadWorkspace: {
    request: Record<string, never>;
    response: {
      isOwner: boolean;
      standalone: boolean;
      sceneJson: string;
      prefabsJson: string;
      blueprintId: string;
      // Pas de pseudo : il ne vit que dans le localStorage du navigateur
      // de chacun (pseudoStorage.ts), jamais côté serveur.
      color: string;
      relayUrl: string;
      turnUrl: string;
      turnUser: string;
      turnCred: string;
    };
  };
  saveProject: {
    request: { sceneJson?: string; prefabsJson?: string; blueprintId?: string };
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

async function callAction<K extends keyof ActionContract>(action: K, args: ApiRequest<K>): Promise<ApiResponse<K>> {
  const endpoint = new URL("./actions", window.location.href);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  } catch {
    throw new Error("Serveur injoignable : vérifie ta connexion puis réessaie.");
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
    throw new Error(message);
  }
  if (!("data" in record)) {
    throw new Error(`Réponse serveur inattendue pour l'action ${action}.`);
  }
  return record.data as ApiResponse<K>;
}

type ApiClient = { [K in keyof ActionContract]: (args: ApiRequest<K>) => Promise<ApiResponse<K>> };

export const api = new Proxy(
  {},
  {
    get: (_target, prop: string) => (args: ApiRequest<keyof ActionContract>) =>
      callAction(prop as keyof ActionContract, args),
  },
) as ApiClient;
