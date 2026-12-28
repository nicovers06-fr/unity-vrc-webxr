// Projet solo 100 % local (ADR-0037) : IndexedDB du navigateur, jamais
// envoyé au serveur en solo. Le seul envoi du projet local vers le
// serveur est explicite : créer une room en choisissant « copier mon
// projet solo », auquel cas cette copie devient le projet de la room.
// Rejoindre une room ne touche pas cet enregistrement : il est mis de
// côté intact pendant l'affichage/édition de la map de la room, puis
// restauré tel quel à la sortie.
//
// Migration douce : les anciennes versions sauvegardaient le solo côté
// serveur (workspace_state). Si aucun projet local n'existe et que la
// migration n'a pas encore été vérifiée dans ce navigateur, le client
// récupère ce solo hérité une fois (propriétaire uniquement), l'écrit
// ici, puis demande au serveur de purger sa copie. Ensuite, plus aucun
// aller-retour du projet solo avec le serveur.

export interface LocalSoloProject {
  sceneJson: string;
  prefabsJson: string;
  blueprintId: string;
  savedAt: number;
  source: "local" | "legacy-server";
  /** Vrai quand la copie héritée côté serveur a été purgée après migration. */
  legacyServerCleared: boolean;
}

export interface LegacySoloMigrationMarker {
  checkedAt: number;
  outcome: "migrated" | "none";
}

const DB_NAME = "unity-vrc-editor-local";
const STORE = "solo-project";
const PROJECT_KEY = "current";
const MIGRATION_KEY = "legacy-server-migration";

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error(
      "IndexedDB indisponible dans ce navigateur : le projet solo ne peut pas être enregistré localement. "
      + "Exporte le zip/JSON pour le conserver, ou utilise un navigateur récent.",
    ));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB indisponible"));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB : opération refusée"));
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB : transaction refusée"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB : transaction interrompue"));
    });
  } finally {
    db.close();
  }
}

function isLocalSoloProject(value: unknown): value is LocalSoloProject {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<LocalSoloProject>;
  return typeof record.sceneJson === "string" && record.sceneJson.length > 0
    && typeof record.prefabsJson === "string"
    && typeof record.blueprintId === "string"
    && typeof record.savedAt === "number"
    && (record.source === "local" || record.source === "legacy-server")
    && typeof record.legacyServerCleared === "boolean";
}

export async function loadLocalSoloProject(): Promise<LocalSoloProject | null> {
  const value = await withStore<unknown>("readonly", (store) => store.get(PROJECT_KEY));
  return isLocalSoloProject(value) ? value : null;
}

export async function saveLocalSoloProject(
  project: Omit<LocalSoloProject, "savedAt"> & { savedAt?: number },
): Promise<LocalSoloProject> {
  const record: LocalSoloProject = { ...project, savedAt: project.savedAt ?? Date.now() };
  await withStore("readwrite", (store) => store.put(record, PROJECT_KEY));
  return record;
}

function isMigrationMarker(value: unknown): value is LegacySoloMigrationMarker {
  if (!value || typeof value !== "object") return false;
  const marker = value as Partial<LegacySoloMigrationMarker>;
  return typeof marker.checkedAt === "number"
    && (marker.outcome === "migrated" || marker.outcome === "none");
}

export async function loadLegacySoloMigrationMarker(): Promise<LegacySoloMigrationMarker | null> {
  const value = await withStore<unknown>("readonly", (store) => store.get(MIGRATION_KEY));
  return isMigrationMarker(value) ? value : null;
}

export async function saveLegacySoloMigrationMarker(
  outcome: LegacySoloMigrationMarker["outcome"],
): Promise<LegacySoloMigrationMarker> {
  const marker: LegacySoloMigrationMarker = { checkedAt: Date.now(), outcome };
  await withStore("readwrite", (store) => store.put(marker, MIGRATION_KEY));
  return marker;
}

/**
 * Décision pure de migration : on ne demande l'ancien solo serveur que
 * si ce navigateur n'a encore aucun projet local, si la migration n'y a
 * pas déjà été vérifiée, et si le serveur reconnaît le propriétaire
 * (un invité ne reçoit jamais l'ancien solo du propriétaire).
 */
export function shouldLoadLegacySoloProject(input: {
  hasLocalProject: boolean;
  migrationChecked: boolean;
  isOwner: boolean;
}): boolean {
  return !input.hasLocalProject && !input.migrationChecked && input.isOwner;
}

export const SOLO_LOCAL_STORAGE_LABEL = "IndexedDB de ce navigateur";
