// Zip source du dernier projet importé, conservé en IndexedDB de ce
// navigateur (ADR-0045) : quand l'importeur avance, le bandeau
// « l'import a été amélioré » peut réimporter en un clic, sans
// redemander le fichier. Strictement local : jamais envoyé au serveur
// (en room, seul le projet importé part, comme avant). Un seul zip
// conservé (le dernier importé) ; métadonnées et Blob sous deux clés
// séparées pour afficher le bandeau sans charger un gros zip en
// mémoire. Échec de stockage (quota, navigateur) : non bloquant,
// l'import réussit et le bandeau demandera le fichier à la main.

export interface StoredSourceZipMeta {
  fileName: string;
  scenePath: string;
  projectName: string;
  importerVersion: number;
  size: number;
  savedAt: number;
}

const DB_NAME = "unity-vrc-editor-source-zip";
const STORE = "source-zip";
const META_KEY = "current-meta";
const BLOB_KEY = "current-blob";

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB indisponible dans ce navigateur"));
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

/** Relit défensivement les métadonnées du zip conservé. */
export function normalizeStoredSourceZipMeta(value: unknown): StoredSourceZipMeta | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<StoredSourceZipMeta>;
  if (typeof record.fileName !== "string" || !record.fileName
    || typeof record.projectName !== "string"
    || typeof record.size !== "number" || !(record.size > 0)) return null;
  return {
    fileName: record.fileName,
    scenePath: typeof record.scenePath === "string" ? record.scenePath : "",
    projectName: record.projectName,
    importerVersion: typeof record.importerVersion === "number" ? record.importerVersion : 0,
    size: record.size,
    savedAt: typeof record.savedAt === "number" ? record.savedAt : 0,
  };
}

/**
 * Le zip conservé correspond-il au projet courant ? Même nom de projet
 * ou même fichier d'origine que le tampon d'import. Sinon, proposer un
 * réimport en un clic remplacerait le projet par un autre : refusé, le
 * bandeau demande le fichier à la main.
 */
export function storedZipMatchesProject(
  meta: StoredSourceZipMeta | null,
  project: { name: string; importFileName?: string },
): boolean {
  if (!meta) return false;
  if (meta.projectName && meta.projectName === project.name) return true;
  return Boolean(project.importFileName && meta.fileName === project.importFileName);
}

export async function loadStoredSourceZipMeta(): Promise<StoredSourceZipMeta | null> {
  const value = await withStore<unknown>("readonly", (store) => store.get(META_KEY));
  return normalizeStoredSourceZipMeta(value);
}

export async function loadStoredSourceZip(): Promise<{ meta: StoredSourceZipMeta; blob: Blob } | null> {
  const meta = await loadStoredSourceZipMeta();
  if (!meta) return null;
  const blob = await withStore<unknown>("readonly", (store) => store.get(BLOB_KEY));
  if (!(blob instanceof Blob) || blob.size === 0) return null;
  return { meta, blob };
}

/**
 * Conserve le zip source (remplace le précédent). Lève en cas d'échec
 * (quota…) : l'appelant logue en français + détail brut, sans bloquer
 * l'import. Demande aussi le stockage persistant quand l'API existe,
 * pour limiter l'éviction navigateur d'un gros zip.
 */
export async function saveStoredSourceZip(
  blob: Blob,
  meta: Omit<StoredSourceZipMeta, "size" | "savedAt"> & { savedAt?: number },
): Promise<StoredSourceZipMeta> {
  const record: StoredSourceZipMeta = {
    ...meta, size: blob.size, savedAt: meta.savedAt ?? Date.now(),
  };
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.put(blob, BLOB_KEY);
      store.put(record, META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB : transaction refusée"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB : transaction interrompue (quota dépassé ?)"));
    });
  } finally {
    db.close();
  }
  try {
    await navigator.storage?.persist?.();
  } catch { /* persistance refusée : le zip reste conservé au mieux */ }
  return record;
}

export async function clearStoredSourceZip(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.delete(BLOB_KEY);
      store.delete(META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB : transaction refusée"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB : transaction interrompue"));
    });
  } finally {
    db.close();
  }
}
