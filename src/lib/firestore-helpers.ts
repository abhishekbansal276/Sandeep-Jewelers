// Firestore CRUD & Timestamp Serialization Helpers
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  Timestamp,
  QueryConstraint,
  query,
} from 'firebase/firestore';
import { db } from './firebase';

/**
 * Recursively convert Firestore Timestamps (and date-like objects) into JS Dates.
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

const COLLECTION_CACHE_TTL_MS = 60_000;
const collectionCache = new Map<string, { data: unknown[]; ts: number }>();
const inFlightFetches = new Map<string, Promise<unknown[]>>();

export function invalidateCollectionCache(collectionName?: string): void {
  if (collectionName) {
    collectionCache.delete(collectionName);
    inFlightFetches.delete(collectionName);
  } else {
    collectionCache.clear();
    inFlightFetches.clear();
  }
}

export async function fetchCollection<T extends { id?: string }>(
  collectionName: string,
  ...constraints: QueryConstraint[]
): Promise<T[]> {
  if (constraints.length === 0) {
    const cached = collectionCache.get(collectionName);
    if (cached && Date.now() - cached.ts < COLLECTION_CACHE_TTL_MS) {
      return [...(cached.data as T[])];
    }

    const existingPromise = inFlightFetches.get(collectionName);
    if (existingPromise) {
      const data = (await existingPromise) as T[];
      return [...data];
    }

    const fetchPromise = getDocs(collection(db, collectionName))
      .then((snapshot) => {
        const items = snapshot.docs.map((d) => ({
          ...convertTimestamps<T>(d.data()),
          id: d.id,
        }));
        collectionCache.set(collectionName, { data: items, ts: Date.now() });
        return items;
      })
      .finally(() => {
        inFlightFetches.delete(collectionName);
      });

    inFlightFetches.set(collectionName, fetchPromise);
    const items = (await fetchPromise) as T[];
    return [...items];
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
  const docRef = doc(db, collectionName, id);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;
  return {
    ...convertTimestamps<T>(snap.data()),
    id: snap.id,
  };
}

export async function saveDocument(
  collectionName: string,
  id: string,
  data: Record<string, unknown>,
  merge = true
): Promise<void> {
  const docRef = doc(db, collectionName, id);
  const payload = serializeForFirestore(data) as Record<string, unknown>;
  await setDoc(docRef, payload, { merge });
  invalidateCollectionCache(collectionName);
}

export async function addDocument(
  collectionName: string,
  data: Record<string, unknown>,
  customId?: string
): Promise<string> {
  const payload = serializeForFirestore(data) as Record<string, unknown>;
  if (customId) {
    await setDoc(doc(db, collectionName, customId), { ...payload, id: customId });
    invalidateCollectionCache(collectionName);
    return customId;
  }
  const ref = await addDoc(collection(db, collectionName), payload);
  await updateDoc(ref, { id: ref.id });
  invalidateCollectionCache(collectionName);
  return ref.id;
}

export async function updateDocument(
  collectionName: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  const docRef = doc(db, collectionName, id);
  const payload = serializeForFirestore(data) as Record<string, unknown>;
  await updateDoc(docRef, payload);
  invalidateCollectionCache(collectionName);
}

export async function deleteDocument(collectionName: string, id: string): Promise<void> {
  await deleteDoc(doc(db, collectionName, id));
  invalidateCollectionCache(collectionName);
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
