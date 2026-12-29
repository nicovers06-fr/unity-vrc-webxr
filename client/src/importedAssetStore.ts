// Persistance locale des assets importés d'un projet Unity (ADR-0038) :
// géométries parsées (FBX/OBJ/glTF/terrain), textures et fichiers
// d'origine vivent dans IndexedDB, HORS de la scène JSON — la scène ne
// porte que des références (meshAsset.assetId, material.textureId
// « imported:<id> ») et les bounds. Rouvrir le projet solo ne demande
// donc pas de réimporter le zip, la sauvegarde de la scène reste légère
// même avec de gros modèles, et l'export zip réinclut les fichiers
// d'origine tels quels. En room, les références voyagent mais pas les
// octets : les autres créateurs voient un placeholder à la bonne
// échelle (bounds) tant qu'ils n'ont pas importé le même projet —
// limite honnête, signalée en Console à l'import.
import type {
  ImportedGeometry, ImportedGeometryGroup, Vec3Tuple,
} from "./importedAssets";

export interface StoredImportedAsset {
  /** Id déterministe : mesh:<guid>:<nom>, tex:<guid>, src:<guid>. */
  id: string;
  kind: "mesh" | "texture" | "source";
  name: string;
  /** Chemin dans le projet d'origine (Assets/... ou Packages/...). */
  sourcePath: string;
  sourceGuid: string;
  // kind=mesh : géométrie parsée (ArrayBuffers structurés par IndexedDB).
  positions?: ArrayBuffer;
  normals?: ArrayBuffer | null;
  uvs?: ArrayBuffer | null;
  /** Couleurs de sommets RGB (ADR-0055), absentes des anciens records. */
  colors?: ArrayBuffer | null;
  index?: ArrayBuffer;
  boundsMin?: Vec3Tuple;
  boundsMax?: Vec3Tuple;
  triangleCount?: number;
  /** Sous-meshes par matériau (multi-matériaux). */
  groups?: ImportedGeometryGroup[];
  // kind=texture/source : octets d'origine + type MIME (texture).
  bytes?: ArrayBuffer;
  mime?: string;
  // kind=texture : réglages TextureImporter du .meta d'origine
  // (sRGB, wrap, filtre, aniso, type) pour un aperçu façon Unity.
  srgb?: boolean;
  wrapU?: number; // 0 Repeat, 1 Clamp (Unity TextureWrapMode)
  wrapV?: number;
  filterMode?: number; // 0 Point, 1 Bilinear, 2 Trilinear
  aniso?: number;
  textureType?: number; // 0 Default, 1 NormalMap, …
  /** .meta d'origine (source) : réinclus à l'export pour garder le GUID. */
  metaText?: string;
}

const DB_NAME = "unity-vrc-editor-assets";
const STORE = "imported-assets";

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error(
      "IndexedDB indisponible dans ce navigateur : les modèles importés ne peuvent pas être conservés localement (placeholders à la bonne échelle affichés).",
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
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
  waitComplete = false,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => { if (waitComplete) resolve(undefined as T); };
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB : transaction refusée"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB : transaction interrompue"));
      if (req && !waitComplete) {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB : opération refusée"));
      }
    });
  } finally {
    db.close();
  }
}

// Cache mémoire partagé avec Editor3D : géométries/textures déjà chargées
// (ou fraîchement importées) accessibles en synchrone au rendu ; le
// chargement asynchrone déclenche un re-sync via les écouteurs.
const meshCache = new Map<string, ImportedGeometry>();
export interface CachedImportedTexture {
  bytes: Uint8Array;
  mime: string;
  srgb?: boolean;
  wrapU?: number;
  wrapV?: number;
  filterMode?: number;
  aniso?: number;
  textureType?: number;
}
const textureCache = new Map<string, CachedImportedTexture>();
const textureRecordToCache = (record: StoredImportedAsset): CachedImportedTexture => ({
  bytes: new Uint8Array(record.bytes ?? new ArrayBuffer(0)),
  mime: record.mime ?? "image/png",
  srgb: record.srgb,
  wrapU: record.wrapU,
  wrapV: record.wrapV,
  filterMode: record.filterMode,
  aniso: record.aniso,
  textureType: record.textureType,
});
const listeners = new Set<() => void>();
const loading = new Set<string>();

export function onImportedAssetsLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notifyLoaded(): void {
  for (const listener of listeners) listener();
}

export function cachedImportedMesh(assetId: string): ImportedGeometry | null {
  return meshCache.get(assetId) ?? null;
}

// Révision par asset (ADR-0048) : un réimport dans la même session
// remplace la géométrie/texture d'un assetId déterministe
// (mesh:<guid>:<nom>) — ex. miroir glTF corrigé — alors que les
// transforms de nœuds de la scène changent en même temps. Sans
// révision, les caches Three.js d'Editor3D (clé = assetId seul)
// continuaient de rendre l'ANCIENNE géométrie sous les NOUVEAUX
// transforms : bancs/pancartes décalés à l'écran alors que le
// diagnostic positions monde (nœuds seuls) était juste. Chaque
// remplacement du cache incrémente la révision ; Editor3D l'inclut
// dans ses clés de cache/reconstruction et dispose l'ancien.
const assetRevisionById = new Map<string, number>();

/** Révision courante d'un asset importé (0 = jamais chargé/sauvé). */
export function importedAssetRevision(assetId: string): number {
  return assetRevisionById.get(assetId) ?? 0;
}

function bumpAssetRevision(assetId: string): void {
  assetRevisionById.set(assetId, importedAssetRevision(assetId) + 1);
}
export function cachedImportedTexture(assetId: string): CachedImportedTexture | null {
  return textureCache.get(assetId) ?? null;
}

function recordToGeometry(record: StoredImportedAsset): ImportedGeometry | null {
  if (!record.positions || !record.index) return null;
  return {
    positions: new Float32Array(record.positions),
    normals: record.normals ? new Float32Array(record.normals) : null,
    uvs: record.uvs ? new Float32Array(record.uvs) : null,
    ...(record.colors ? { colors: new Float32Array(record.colors) } : {}),
    index: new Uint32Array(record.index),
    boundsMin: record.boundsMin ?? [0, 0, 0],
    boundsMax: record.boundsMax ?? [0, 0, 0],
    triangleCount: record.triangleCount ?? 0,
    ...(record.groups?.length ? { groups: record.groups } : {}),
  };
}

/** Enregistre les assets d'un import (IndexedDB + cache mémoire). */
export async function saveImportedAssets(records: StoredImportedAsset[]): Promise<void> {
  for (const record of records) {
    if (record.kind === "mesh") {
      const geometry = recordToGeometry(record);
      if (geometry) {
        meshCache.set(record.id, geometry);
        bumpAssetRevision(record.id);
      }
    } else if (record.kind === "texture" && record.bytes) {
      textureCache.set(record.id, textureRecordToCache(record));
      bumpAssetRevision(record.id);
    }
  }
  if (!records.length) return;
  await withStore("readwrite", (store) => {
    for (const record of records) store.put(record, record.id);
  }, true);
  notifyLoaded();
}

/** Charge (une fois) une géométrie depuis IndexedDB vers le cache. */
export function ensureImportedMesh(assetId: string): void {
  if (meshCache.has(assetId) || loading.has(assetId)) return;
  loading.add(assetId);
  void (async () => {
    try {
      const record = await withStore<StoredImportedAsset | undefined>(
        "readonly", (store) => store.get(assetId),
      );
      const geometry = record ? recordToGeometry(record) : null;
      if (geometry) {
        meshCache.set(assetId, geometry);
        bumpAssetRevision(assetId);
        notifyLoaded();
      }
    } catch {
      // IndexedDB refusé : placeholder bounds conservé, pas de boucle.
    } finally {
      loading.delete(assetId);
    }
  })();
}

/** Charge (une fois) une texture depuis IndexedDB vers le cache. */
export function ensureImportedTexture(assetId: string): void {
  if (textureCache.has(assetId) || loading.has(assetId)) return;
  loading.add(assetId);
  void (async () => {
    try {
      const record = await withStore<StoredImportedAsset | undefined>(
        "readonly", (store) => store.get(assetId),
      );
      if (record?.bytes) {
        textureCache.set(assetId, textureRecordToCache(record));
        bumpAssetRevision(assetId);
        notifyLoaded();
      }
    } catch {
      // Idem : aperçu couleur seule.
    } finally {
      loading.delete(assetId);
    }
  })();
}

/**
 * Fichiers d'origine à réinclure dans l'export zip (modèles, textures,
 * terrains référencés par la scène) : lus depuis IndexedDB par GUID.
 */
export async function loadImportedSourceFiles(
  sourceGuids: string[],
): Promise<{ path: string; bytes: Uint8Array; metaText?: string; guid: string }[]> {
  const out: { path: string; bytes: Uint8Array; metaText?: string; guid: string }[] = [];
  for (const guid of [...new Set(sourceGuids)]) {
    try {
      const record = await withStore<StoredImportedAsset | undefined>(
        "readonly", (store) => store.get(`src:${guid}`),
      );
      if (record?.bytes) {
        out.push({
          path: record.sourcePath,
          bytes: new Uint8Array(record.bytes),
          metaText: record.metaText,
          guid,
        });
      }
    } catch {
      // Source absente localement : l'export le signale (README), la
      // référence GUID reste dans la scène exportée.
    }
  }
  return out;
}

/** Fabrique un enregistrement mesh depuis une géométrie parsée. */
export function meshRecord(
  id: string, name: string, sourcePath: string, sourceGuid: string,
  geometry: ImportedGeometry,
): StoredImportedAsset {
  const copy = (arr: Float32Array | Uint32Array | null): ArrayBuffer | null =>
    arr ? (arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) as ArrayBuffer) : null;
  return {
    id, kind: "mesh", name, sourcePath, sourceGuid,
    positions: copy(geometry.positions) ?? undefined,
    normals: copy(geometry.normals),
    uvs: copy(geometry.uvs),
    colors: copy(geometry.colors ?? null),
    index: copy(geometry.index) ?? undefined,
    boundsMin: geometry.boundsMin, boundsMax: geometry.boundsMax,
    triangleCount: geometry.triangleCount,
    ...(geometry.groups?.length ? { groups: geometry.groups } : {}),
  };
}
