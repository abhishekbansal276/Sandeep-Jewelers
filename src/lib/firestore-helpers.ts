// Quota-Optimized Firestore CRUD, IndexedDB Snapshots, Single-Write Creates & Delta Sync
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  Timestamp,
  QueryConstraint,
  query,
  where,
} from 'firebase/firestore';
import { db } from './firebase';

const PROJECT_SCOPE = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'default';
const IDB_NAME = 'erp_firestore_cache_v1';
const IDB_STORE = 'snapshots';

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes in-memory fast path
const MANIFEST_CACHE_TTL_MS = 60 * 1000; // 1 minute per-session manifest check
const SAFETY_RESYNC_TTL_MS = 12 * 60 * 60 * 1000; // 12h safety full re-sync
const SYNC_BUMP_DEBOUNCE_MS = 1500;

interface CollectionSnapshot {
  items: Array<Record<string, unknown> & { id: string }>;
  syncedAtMs: number;
  versionMs: number;
  deletedAtMs: number;
  supportsUpdatedAt: boolean;
}

interface DocSnapshot {
  data: Record<string, unknown>;
  syncedAtMs: number;
  versionMs: number;
}

interface SyncManifest {
  versions: Record<string, number>;
  deletes: Record<string, number>;
}

const collectionCache = new Map<string, { data: unknown[]; ts: number }>();
const inFlightFetches = new Map<string, Promise<unknown[]>>();
const docMemoryCache = new Map<string, { data: unknown | null; ts: number }>();

let manifestMemory: { data: SyncManifest | null; ts: number } | null = null;
let manifestInFlight: Promise<SyncManifest | null> | null = null;

const pendingVersionBumps = new Set<string>();
const pendingDeleteBumps = new Set<string>();
let bumpTimer: ReturnType<typeof setTimeout> | null = null;
let forceFullSyncUntilMs = 0;

/**
 * Recursively convert Firestore Timestamps (and serialized ISO dates from cache) into JS Dates.
 */
export function convertTimestamps<T = unknown>(value: unknown): T {
  if (value instanceof Timestamp) {
    return value.toDate() as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => convertTimestamps(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = convertTimestamps(val);
    }
    return out as T;
  }
  return value as T;
}

/**
 * Recursively prepare data for Firestore writes:
 * - Convert Date -> Timestamp
 * - Omit undefined values (Firestore rejects undefined)
 */
export function serializeForFirestore(value: unknown): unknown {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? Timestamp.now() : Timestamp.fromDate(value);
  }
  if (value instanceof Timestamp) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => serializeForFirestore(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = serializeForFirestore(val);
      }
    }
    return out;
  }
  return value;
}

// Lightweight IndexedDB snapshot helper (Date values survive structured clone in IndexedDB!)
function openSnapshotDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(IDB_STORE)) {
          idb.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const idb = await openSnapshotDB();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const idb = await openSnapshotDB();
  if (!idb) return;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearAll(): Promise<void> {
  const idb = await openSnapshotDB();
  if (!idb) return;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const colIdbKey = (collectionName: string) => `col:${PROJECT_SCOPE}:${collectionName}`;
const docIdbKey = (collectionName: string, id: string) => `doc:${PROJECT_SCOPE}:${collectionName}:${id}`;

async function getSyncManifest(force = false): Promise<SyncManifest | null> {
  if (!force && manifestMemory && Date.now() - manifestMemory.ts < MANIFEST_CACHE_TTL_MS) {
    return manifestMemory.data;
  }
  if (!force && manifestInFlight) {
    return manifestInFlight;
  }

  manifestInFlight = getDoc(doc(db, 'settings', 'sync_versions'))
    .then((snap) => {
      if (!snap.exists()) {
        manifestMemory = { data: null, ts: Date.now() };
        return null;
      }
      const raw = snap.data() as { versions?: Record<string, number>; deletes?: Record<string, number> };
      const data: SyncManifest = {
        versions: raw.versions || {},
        deletes: raw.deletes || {},
      };
      manifestMemory = { data, ts: Date.now() };
      return data;
    })
    .catch(() => null)
    .finally(() => {
      manifestInFlight = null;
    });

  return manifestInFlight;
}

async function flushSyncVersionBumps(): Promise<void> {
  if (bumpTimer) {
    clearTimeout(bumpTimer);
    bumpTimer = null;
  }
  if (pendingVersionBumps.size === 0 && pendingDeleteBumps.size === 0) return;

  const now = Date.now();
  const versionsPatch: Record<string, number> = {};
  const deletesPatch: Record<string, number> = {};

  for (const col of pendingVersionBumps) {
    versionsPatch[col] = now;
  }
  for (const col of pendingDeleteBumps) {
    deletesPatch[col] = now;
  }
  pendingVersionBumps.clear();
  pendingDeleteBumps.clear();

  // Keep local manifest coherent so subsequent reads in this session don't re-fetch
  if (manifestMemory) {
    const existing = manifestMemory.data || { versions: {}, deletes: {} };
    manifestMemory = {
      ts: Date.now(),
      data: {
        versions: { ...existing.versions, ...versionsPatch },
        deletes: { ...existing.deletes, ...deletesPatch },
      },
    };
  }

  const payload: Record<string, unknown> = {};
  if (Object.keys(versionsPatch).length > 0) payload.versions = versionsPatch;
  if (Object.keys(deletesPatch).length > 0) payload.deletes = deletesPatch;

  try {
    await setDoc(doc(db, 'settings', 'sync_versions'), payload, { merge: true });
  } catch {
    // Non-fatal if caller cannot update manifest
  }
}

function queueSyncVersionBump(collectionName: string, isDelete = false): void {
  pendingVersionBumps.add(collectionName);
  if (isDelete) pendingDeleteBumps.add(collectionName);
  if (bumpTimer) clearTimeout(bumpTimer);
  bumpTimer = setTimeout(() => {
    void flushSyncVersionBumps();
  }, SYNC_BUMP_DEBOUNCE_MS);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    void flushSyncVersionBumps();
  });
}

function allHaveUpdatedAt(items: Array<Record<string, unknown>>): boolean {
  return items.length > 0 && items.every((item) => item.updatedAt instanceof Date);
}

function normalizeCollectionItems<T extends { id?: string }>(
  items: Array<Record<string, unknown> & { id: string }>
): T[] {
  return [...items] as unknown as T[];
}

async function patchCollectionCacheInPlace(
  collectionName: string,
  id: string,
  updatedItem: (Record<string, unknown> & { id: string }) | null,
  merge: boolean
): Promise<void> {
  const now = Date.now();
  const cached = collectionCache.get(collectionName);
  const existingSnapshot = await idbGet<CollectionSnapshot>(colIdbKey(collectionName));
  const baseList: Array<Record<string, unknown> & { id: string }> = cached
    ? ([...cached.data] as Array<Record<string, unknown> & { id: string }>)
    : existingSnapshot?.items
    ? [...existingSnapshot.items]
    : [];

  let nextList = baseList;
  if (updatedItem === null) {
    nextList = baseList.filter((item) => item.id !== id);
  } else {
    const idx = baseList.findIndex((item) => item.id === id);
    if (idx >= 0) {
      nextList[idx] = merge ? { ...baseList[idx], ...updatedItem, id } : { ...updatedItem, id };
    } else {
      nextList = [updatedItem, ...baseList];
    }
  }

  if (cached || existingSnapshot) {
    collectionCache.set(collectionName, { data: nextList, ts: now });
    const prevVer = existingSnapshot?.versionMs || now;
    const prevDel = existingSnapshot?.deletedAtMs || 0;
    const supportsUpdatedAt = allHaveUpdatedAt(nextList);
    await idbSet<CollectionSnapshot>(colIdbKey(collectionName), {
      items: nextList,
      syncedAtMs: existingSnapshot?.syncedAtMs || now,
      versionMs: Math.max(prevVer, now),
      deletedAtMs: updatedItem === null ? Math.max(prevDel, now) : prevDel,
      supportsUpdatedAt,
    });
  }

  // Also patch per-doc cache if present
  const docKey = `${collectionName}:${id}`;
  if (updatedItem === null) {
    docMemoryCache.delete(docKey);
  } else {
    const existingDoc = docMemoryCache.get(docKey);
    const mergedDoc =
      merge && existingDoc?.data && typeof existingDoc.data === 'object'
        ? { ...(existingDoc.data as Record<string, unknown>), ...updatedItem, id }
        : { ...updatedItem, id };
    docMemoryCache.set(docKey, { data: mergedDoc, ts: now });
    await idbSet<DocSnapshot>(docIdbKey(collectionName, id), {
      data: mergedDoc,
      syncedAtMs: now,
      versionMs: now,
    });
  }
}

export function invalidateCollectionCache(collectionName?: string): void {
  if (collectionName) {
    collectionCache.delete(collectionName);
    inFlightFetches.delete(collectionName);
  } else {
    collectionCache.clear();
    inFlightFetches.clear();
    docMemoryCache.clear();
    manifestMemory = null;
  }
}

/**
 * Force the next reads (for 5 seconds) to bypass cached manifests and sync live from Firestore.
 */
export async function forceSyncAllData(): Promise<void> {
  forceFullSyncUntilMs = Date.now() + 5000;
  invalidateCollectionCache();
  await idbClearAll();
}

/**
 * Clear all memory + IndexedDB caches (used on sign-out).
 */
export async function clearAllLocalCaches(): Promise<void> {
  invalidateCollectionCache();
  await idbClearAll();
}

export async function fetchCollection<T extends { id?: string }>(
  collectionName: string,
  ...constraints: QueryConstraint[]
): Promise<T[]> {
  if (constraints.length === 0) {
    const now = Date.now();
    const forceBypass = now < forceFullSyncUntilMs;

    if (!forceBypass) {
      const cached = collectionCache.get(collectionName);
      if (cached && now - cached.ts < MEMORY_CACHE_TTL_MS) {
        return [...(cached.data as T[])];
      }
    }

    const existingPromise = inFlightFetches.get(collectionName);
    if (existingPromise) {
      const data = (await existingPromise) as T[];
      return [...data];
    }

    const fetchPromise = (async (): Promise<Array<Record<string, unknown> & { id: string }>> => {
      const idbSnap = forceBypass ? null : await idbGet<CollectionSnapshot>(colIdbKey(collectionName));
      const manifest = await getSyncManifest(forceBypass);

      if (idbSnap && manifest) {
        const remoteVer = manifest.versions?.[collectionName] ?? 0;
        const remoteDel = manifest.deletes?.[collectionName] ?? 0;
        const withinSafetyWindow = now - idbSnap.syncedAtMs < SAFETY_RESYNC_TTL_MS;

        // 0-read fast path: server version has not changed since local snapshot
        if (
          withinSafetyWindow &&
          remoteVer > 0 &&
          idbSnap.versionMs >= remoteVer &&
          idbSnap.deletedAtMs >= remoteDel
        ) {
          collectionCache.set(collectionName, { data: idbSnap.items, ts: now });
          return idbSnap.items;
        }

        // Delta-sync path: only read docs updated since last sync when safe (no deletes)
        if (
          withinSafetyWindow &&
          remoteVer > idbSnap.versionMs &&
          remoteDel <= idbSnap.deletedAtMs &&
          idbSnap.supportsUpdatedAt &&
          idbSnap.syncedAtMs > 0
        ) {
          try {
            const sinceTs = Timestamp.fromMillis(Math.max(0, idbSnap.syncedAtMs - 10_000));
            const deltaSnap = await getDocs(
              query(collection(db, collectionName), where('updatedAt', '>=', sinceTs))
            );
            const mapById = new Map<string, Record<string, unknown> & { id: string }>();
            for (const item of idbSnap.items) {
              mapById.set(item.id, item);
            }
            for (const d of deltaSnap.docs) {
              mapById.set(d.id, {
                ...convertTimestamps<Record<string, unknown>>(d.data()),
                id: d.id,
              });
            }
            const merged = Array.from(mapById.values());
            const supportsUpdatedAt = allHaveUpdatedAt(merged);
            collectionCache.set(collectionName, { data: merged, ts: now });
            await idbSet<CollectionSnapshot>(colIdbKey(collectionName), {
              items: merged,
              syncedAtMs: now,
              versionMs: Math.max(remoteVer, now),
              deletedAtMs: remoteDel,
              supportsUpdatedAt,
            });
            return merged;
          } catch {
            // Fall through to full fetch if delta query fails
          }
        }
      }

      // Full collection fetch (initial load, after delete, or missing/expired manifest)
      const snapshot = await getDocs(collection(db, collectionName));
      const items: Array<Record<string, unknown> & { id: string }> = snapshot.docs.map((d) => ({
        ...convertTimestamps<Record<string, unknown>>(d.data()),
        id: d.id,
      }));
      const remoteVer = manifest?.versions?.[collectionName] ?? 0;
      const remoteDel = manifest?.deletes?.[collectionName] ?? 0;
      const supportsUpdatedAt = allHaveUpdatedAt(items);

      collectionCache.set(collectionName, { data: items, ts: now });
      await idbSet<CollectionSnapshot>(colIdbKey(collectionName), {
        items,
        syncedAtMs: now,
        versionMs: Math.max(remoteVer, now),
        deletedAtMs: remoteDel,
        supportsUpdatedAt,
      });

      if (!manifest || !manifest.versions?.[collectionName]) {
        queueSyncVersionBump(collectionName);
      }

      return items;
    })().finally(() => {
      inFlightFetches.delete(collectionName);
    });

    inFlightFetches.set(collectionName, fetchPromise);
    const items = await fetchPromise;
    return normalizeCollectionItems<T>(items);
  }

  const colRef = collection(db, collectionName);
  const q = query(colRef, ...constraints);
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({
    ...convertTimestamps<T>(d.data()),
    id: d.id,
  }));
}

export async function fetchDoc<T>(collectionName: string, id: string): Promise<(T & { id: string }) | null> {
  const now = Date.now();
  const forceBypass = now < forceFullSyncUntilMs;
  const cacheKey = `${collectionName}:${id}`;

  if (!forceBypass) {
    const mem = docMemoryCache.get(cacheKey);
    if (mem && now - mem.ts < MEMORY_CACHE_TTL_MS) {
      return mem.data ? { ...(mem.data as T & { id: string }) } : null;
    }

    const [idbSnap, manifest] = await Promise.all([
      idbGet<DocSnapshot>(docIdbKey(collectionName, id)),
      getSyncManifest(false),
    ]);
    if (idbSnap && manifest) {
      const remoteVer = manifest.versions?.[collectionName] ?? 0;
      const remoteDel = manifest.deletes?.[collectionName] ?? 0;
      if (
        now - idbSnap.syncedAtMs < SAFETY_RESYNC_TTL_MS &&
        remoteVer > 0 &&
        idbSnap.versionMs >= remoteVer &&
        remoteDel <= idbSnap.versionMs
      ) {
        docMemoryCache.set(cacheKey, { data: idbSnap.data, ts: now });
        return { ...(idbSnap.data as T & { id: string }), id };
      }
    }
  }

  const docRef = doc(db, collectionName, id);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    docMemoryCache.set(cacheKey, { data: null, ts: now });
    return null;
  }
  const result = {
    ...convertTimestamps<Record<string, unknown>>(snap.data()),
    id: snap.id,
  };
  docMemoryCache.set(cacheKey, { data: result, ts: now });
  await idbSet<DocSnapshot>(docIdbKey(collectionName, id), {
    data: result,
    syncedAtMs: now,
    versionMs: now,
  });
  return result as T & { id: string };
}

export async function saveDocument(
  collectionName: string,
  id: string,
  data: Record<string, unknown>,
  merge = true
): Promise<void> {
  const docRef = doc(db, collectionName, id);
  const withTimestamp = data.updatedAt ? data : { ...data, updatedAt: new Date() };
  const payload = serializeForFirestore(withTimestamp) as Record<string, unknown>;
  await setDoc(docRef, payload, { merge });

  const normalized = convertTimestamps<Record<string, unknown>>(withTimestamp);
  await patchCollectionCacheInPlace(collectionName, id, { ...normalized, id }, merge);
  queueSyncVersionBump(collectionName);
}

export async function addDocument(
  collectionName: string,
  data: Record<string, unknown>,
  customId?: string
): Promise<string> {
  const now = new Date();
  const docRef = customId ? doc(db, collectionName, customId) : doc(collection(db, collectionName));
  const finalId = docRef.id;
  const withMeta = {
    ...data,
    id: finalId,
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };
  const payload = serializeForFirestore(withMeta) as Record<string, unknown>;
  await setDoc(docRef, payload);

  const normalized = convertTimestamps<Record<string, unknown>>(withMeta);
  await patchCollectionCacheInPlace(collectionName, finalId, { ...normalized, id: finalId }, false);
  queueSyncVersionBump(collectionName);
  return finalId;
}

export async function updateDocument(
  collectionName: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const docRef = doc(db, collectionName, id);
  const withTimestamp = data.updatedAt ? data : { ...data, updatedAt: new Date() };
  const payload = serializeForFirestore(withTimestamp) as Record<string, unknown>;
  await updateDoc(docRef, payload);

  const normalized = convertTimestamps<Record<string, unknown>>(withTimestamp);
  await patchCollectionCacheInPlace(collectionName, id, { ...normalized, id }, true);
  queueSyncVersionBump(collectionName);
}

export async function deleteDocument(collectionName: string, id: string): Promise<void> {
  await deleteDoc(doc(db, collectionName, id));
  await patchCollectionCacheInPlace(collectionName, id, null, false);
  queueSyncVersionBump(collectionName, true);
}

export function subscribeCollection<T extends { id?: string }>(
  collectionName: string,
  onData: (items: T[]) => void,
  onError?: (error: Error) => void,
  ...constraints: QueryConstraint[]
): () => void {
  const colRef = collection(db, collectionName);
  const q = constraints.length > 0 ? query(colRef, ...constraints) : colRef;
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...convertTimestamps<T>(d.data()),
        id: d.id,
      }));
      onData(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}
