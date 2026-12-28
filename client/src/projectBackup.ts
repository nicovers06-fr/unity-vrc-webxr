// Copie locale de secours du projet courant (IndexedDB du navigateur),
// écrite quand une sauvegarde serveur échoue (import zip géant, réseau,
// 502 du proxy…) : le projet importé/édité n'est jamais perdu, même si
// l'onglet est fermé avant que la sauvegarde aboutisse. Au démarrage,
// l'éditeur signale la copie et propose Réessayer / Restaurer / Ignorer.
// Une sauvegarde serveur réussie efface la copie. Strictement local :
// jamais synchronisé, jamais envoyé à une room (le contexte est noté pour
// ne restaurer que dans le bon contexte : solo ou room précise).

export interface ProjectBackup {
  sceneJson: string;
  prefabsJson: string;
  blueprintId: string;
  projectName: string;
  context: "solo" | "room";
  roomCode: string | null;
  savedAt: number;
  error: string;
}

const DB_NAME = "unity-vrc-editor-backup";
const STORE = "project-backup";
const KEY = "current";

function openDb(): Promise<IDBDatabase> {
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
    });
  } finally {
    db.close();
  }
}

export async function saveProjectBackup(backup: ProjectBackup): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await withStore("readwrite", (store) => store.put(backup, KEY));
}

export async function loadProjectBackup(): Promise<ProjectBackup | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const value = await withStore<ProjectBackup | undefined>("readonly", (store) => store.get(KEY));
    if (!value || typeof value.sceneJson !== "string" || !value.sceneJson) return null;
    return value;
  } catch {
    return null;
  }
}

export async function clearProjectBackup(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    await withStore("readwrite", (store) => store.delete(KEY));
  } catch { /* copie déjà absente ou IndexedDB refusé : rien à faire */ }
}
