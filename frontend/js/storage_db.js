const DB_NAME = "ai_novel_translator_db";
const DB_VERSION = 1;
const STORE_META = "meta";
const STORE_CHAPTERS = "chapters";
const STORE_TRASH = "trash";
const META_KEY = "app_meta";

let dbPromise = null;

export function isIndexedDBAvailable() {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

export function openTranslatorDB() {
  if (!isIndexedDBAvailable()) {
    return Promise.reject(new Error("IndexedDB is not available"));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      dbPromise = null;
      reject(err);
      return;
    }

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_CHAPTERS)) {
        db.createObjectStore(STORE_CHAPTERS, { keyPath: "itemId" });
      }
      if (!db.objectStoreNames.contains(STORE_TRASH)) {
        db.createObjectStore(STORE_TRASH, { keyPath: "trashId" });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error("Failed to open IndexedDB"));
    };

    req.onblocked = () => {
      dbPromise = null;
      reject(new Error("IndexedDB open was blocked"));
    };
  });

  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB request failed"));
  });
}

function txDonePromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export async function loadStateFromDB() {
  const db = await openTranslatorDB();
  const tx = db.transaction([STORE_META, STORE_CHAPTERS, STORE_TRASH], "readonly");
  const metaStore = tx.objectStore(STORE_META);
  const chaptersStore = tx.objectStore(STORE_CHAPTERS);
  const trashStore = tx.objectStore(STORE_TRASH);

  const [metaRecord, chapterRecords, trashRecords] = await Promise.all([
    reqToPromise(metaStore.get(META_KEY)),
    reqToPromise(chaptersStore.getAll()),
    reqToPromise(trashStore.getAll()),
  ]);
  await txDonePromise(tx);

  if (!metaRecord || !metaRecord.value) return null;

  const byItem = {};
  for (const rec of chapterRecords || []) {
    if (rec && rec.itemId && rec.data) {
      byItem[rec.itemId] = rec.data;
    }
  }

  const metaValue = metaRecord.value;
  return {
    ...metaValue,
    trash: Array.isArray(trashRecords) ? trashRecords : [],
    translateState: {
      ...(metaValue.translateState || {}),
      byItem,
    },
  };
}

export async function saveDeltaToDB({
  metaSnapshot,
  dirtyChapters = {},
  deletedChapterIds = [],
  trashList = null,
  trashDirty = false,
}) {
  const db = await openTranslatorDB();
  const storeNames = trashDirty ? [STORE_META, STORE_CHAPTERS, STORE_TRASH] : [STORE_META, STORE_CHAPTERS];
  const tx = db.transaction(storeNames, "readwrite");

  tx.objectStore(STORE_META).put({ key: META_KEY, value: metaSnapshot });

  const chaptersStore = tx.objectStore(STORE_CHAPTERS);
  for (const [itemId, data] of Object.entries(dirtyChapters || {})) {
    if (itemId && data !== undefined) {
      chaptersStore.put({ itemId, data });
    }
  }
  for (const itemId of deletedChapterIds || []) {
    if (itemId) chaptersStore.delete(itemId);
  }

  if (trashDirty && Array.isArray(trashList)) {
    const trashStore = tx.objectStore(STORE_TRASH);
    trashStore.clear();
    for (const entry of trashList) {
      if (entry && entry.trashId) {
        trashStore.put(entry);
      }
    }
  }

  await txDonePromise(tx);
}

export async function replaceAllInDB({ metaSnapshot, byItem = {}, trashList = [] }) {
  const db = await openTranslatorDB();
  const tx = db.transaction([STORE_META, STORE_CHAPTERS, STORE_TRASH], "readwrite");

  tx.objectStore(STORE_META).put({ key: META_KEY, value: metaSnapshot });

  const chaptersStore = tx.objectStore(STORE_CHAPTERS);
  chaptersStore.clear();
  for (const [itemId, data] of Object.entries(byItem || {})) {
    if (itemId && data !== undefined) {
      chaptersStore.put({ itemId, data });
    }
  }

  const trashStore = tx.objectStore(STORE_TRASH);
  trashStore.clear();
  for (const entry of trashList || []) {
    if (entry && entry.trashId) {
      trashStore.put(entry);
    }
  }

  await txDonePromise(tx);
}

export async function estimateStorageUsage() {
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        supported: true,
        usageBytes: Number(est.usage || 0),
        quotaBytes: Number(est.quota || 0),
      };
    }
  } catch {
    // ignore
  }
  return { supported: false, usageBytes: 0, quotaBytes: 0 };
}
