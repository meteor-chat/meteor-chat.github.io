const DB_NAME = "meteor_agent_chats";
const CHATS = "chats";
const FOLDERS = "folders";

export const MAX_STORED_TURNS = 30;
export const MAX_FEED_ENTRIES = 40;

function request(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function completion(tx) {
    const done = new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error("Transaksi dibatalkan."));
    });
    done.catch(() => {});
    return done;
}

export function createChatStore({ idb = globalThis.window?.indexedDB } = {}) {
    let dbPromise = null;

    function open() {
        if (!idb) return Promise.resolve(null);
        if (!dbPromise) {
            dbPromise = new Promise((resolve) => {
                let req;
                try {
                    req = idb.open(DB_NAME, 1);
                } catch {
                    resolve(null);
                    return;
                }
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(CHATS)) db.createObjectStore(CHATS, { keyPath: "key" });
                    if (!db.objectStoreNames.contains(FOLDERS)) db.createObjectStore(FOLDERS, { keyPath: "id", autoIncrement: true });
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            });
        }
        return dbPromise;
    }

    return {
        async load(key) {
            const db = await open();
            if (!db || !key) return null;
            try {
                return (await request(db.transaction(CHATS, "readonly").objectStore(CHATS).get(key))) || null;
            } catch {
                return null;
            }
        },
        async save(key, record = {}) {
            const db = await open();
            if (!db) return { ok: false, error: "unavailable" };
            const recent = Array.isArray(record.turns) ? record.turns.slice(-MAX_STORED_TURNS) : [];
            const turns = recent.map((t, i) => (i === recent.length - 1 ? { ...t } : { ...t, transcript: [] }));
            const feed = Array.isArray(record.feed) ? record.feed.slice(-MAX_FEED_ENTRIES) : [];
            const row = { key, label: String(record.label || ""), turns, feed, updatedAt: Date.now() };
            try {
                const tx = db.transaction(CHATS, "readwrite");
                const done = completion(tx);
                tx.objectStore(CHATS).put(row);
                await done;
                return { ok: true };
            } catch (err) {
                return { ok: false, error: err?.name === "QuotaExceededError" ? "quota" : "write" };
            }
        },
        async clear(key) {
            const db = await open();
            if (!db || !key) return false;
            try {
                const tx = db.transaction(CHATS, "readwrite");
                const done = completion(tx);
                tx.objectStore(CHATS).delete(key);
                await done;
                return true;
            } catch {
                return false;
            }
        },
        async folderKey(handle) {
            const name = String(handle?.name || "folder");
            const fallback = `fsa-name:${name}`;
            const db = await open();
            if (!db || !handle || typeof handle.isSameEntry !== "function") return fallback;
            try {
                const rows = await request(db.transaction(FOLDERS, "readonly").objectStore(FOLDERS).getAll());
                for (const row of rows) {
                    if (row.name === name && (await handle.isSameEntry(row.handle))) return `fsa:${row.id}`;
                }
                const tx = db.transaction(FOLDERS, "readwrite");
                const done = completion(tx);
                const id = await request(tx.objectStore(FOLDERS).add({ name, handle }));
                await done;
                return `fsa:${id}`;
            } catch {
                return fallback;
            }
        }
    };
}
