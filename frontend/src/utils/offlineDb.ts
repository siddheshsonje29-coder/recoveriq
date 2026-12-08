const DB_NAME = 'recoveriq-agent-pwa';
const DB_VERSION = 1;
const CASES_STORE = 'cachedCases';
const QUEUE_STORE = 'pendingActions';

export interface OfflineAction {
  offlineClientEventId: string;
  type: 'NOTE' | 'PROMISE' | 'VISIT_LOG';
  caseId: string;
  caseNumber: string;
  customerName: string;
  payload: Record<string, unknown>;
  capturedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CASES_STORE)) {
        db.createObjectStore(CASES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'offlineClientEventId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedCases(cases: unknown[]) {
  try {
    const db = await openDb();
    const tx = db.transaction(CASES_STORE, 'readwrite');
    const store = tx.objectStore(CASES_STORE);
    store.clear();
    cases.forEach((c) => store.put(c));
    return new Promise<void>((res) => {
      tx.oncomplete = () => res();
    });
  } catch {
    return;
  }
}

export async function getCachedCases<T = Record<string, unknown>>(): Promise<T[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(CASES_STORE, 'readonly');
    const store = tx.objectStore(CASES_STORE);
    return new Promise<T[]>((res) => {
      const req = store.getAll();
      req.onsuccess = () => res((req.result as T[]) || []);
      req.onerror = () => res([]);
    });
  } catch {
    return [];
  }
}

export async function queueOfflineAction(action: OfflineAction) {
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  tx.objectStore(QUEUE_STORE).put(action);
  return new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function getPendingOfflineActions(): Promise<OfflineAction[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    return new Promise((res) => {
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => res((req.result as OfflineAction[]) || []);
      req.onerror = () => res([]);
    });
  } catch {
    return [];
  }
}

export async function clearOfflineActions(ids: string[]) {
  const db = await openDb();
  const tx = db.transaction(QUEUE_STORE, 'readwrite');
  const store = tx.objectStore(QUEUE_STORE);
  ids.forEach((id) => store.delete(id));
  return new Promise<void>((res) => {
    tx.oncomplete = () => res();
  });
}
