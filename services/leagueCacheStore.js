// A small IndexedDB key-value store for the league site's local copies (utils/matchLinesCache.js). Separate from the
// PES editor's database. Every failure resolves to "no cache": the site then reads Firestore as before.

const DB_NAME = 'scl-league-cache';
const STORE = 'kv';
let dbPromise = null;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no IndexedDB'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    }).catch(error => { dbPromise = null; throw error; });
  }
  return dbPromise;
}

function run(mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const getCached = key => run('readonly', s => s.get(key)).catch(() => null);
export const putCached = (key, value) => run('readwrite', s => s.put(value, key)).catch(() => {});
