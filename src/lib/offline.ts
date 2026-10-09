/**
 * Offline cache for the current user's shifts (IndexedDB).
 * Queues upserts/deletes when offline and flushes on reconnect.
 */

const DB_NAME = "syncopals";
const STORE = "shifts";
const QUEUE = "queue";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "date" });
      }
      if (!db.objectStoreNames.contains(QUEUE)) {
        db.createObjectStore(QUEUE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheShiftsLocally(
  shifts: { date: string; [k: string]: unknown }[],
) {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  for (const s of shifts) store.put(s);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function readCachedShifts() {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const tx = db.transaction(STORE, "readonly");
  const req = tx.objectStore(STORE).getAll();
  return new Promise<{ date: string; [k: string]: unknown }[]>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueShiftMutation(mutation: {
  type: "upsert" | "delete";
  payload: Record<string, unknown>;
}) {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(QUEUE, "readwrite");
  tx.objectStore(QUEUE).add({ ...mutation, createdAt: Date.now() });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function flushShiftQueue(
  flushFn: (item: {
    type: "upsert" | "delete";
    payload: Record<string, unknown>;
  }) => Promise<void>,
): Promise<boolean> {
  if (typeof indexedDB === "undefined" || !navigator.onLine) return false;
  const db = await openDb();
  const tx = db.transaction(QUEUE, "readwrite");
  const store = tx.objectStore(QUEUE);
  const all: { id: number; type: "upsert" | "delete"; payload: Record<string, unknown> }[] =
    await new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  if (all.length === 0) return false;

  for (const item of all) {
    await flushFn(item);
    store.delete(item.id);
  }
  return true;
}
