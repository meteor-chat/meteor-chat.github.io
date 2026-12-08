const HANDOFF_DB = "meteor_handoff_v1";
const HANDOFF_STORE = "handoff";
const memStore = new Map();

function openHandoffDb(idbFactory) {
    if (!idbFactory || typeof idbFactory.open !== "function") {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        try {
            const req = idbFactory.open(HANDOFF_DB, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(HANDOFF_STORE)) {
                    db.createObjectStore(HANDOFF_STORE, { keyPath: "id" });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function saveStudioHandoff({ targetTab = "pasfoto", items = [], id = "studio-latest" } = {}, idbFactory = globalThis.indexedDB) {
    const cleanItems = (items || []).filter((it) => it && it.blob).map((it) => ({
        name: String(it.name || "studio.png"),
        mime: String(it.mime || it.blob.type || "image/png"),
        blob: it.blob
    }));
    const payload = { id, targetTab, items: cleanItems, createdAt: Date.now() };
    memStore.set(id, payload);
    const db = await openHandoffDb(idbFactory);
    if (!db) return payload;
    await new Promise((resolve) => {
        try {
            const tx = db.transaction(HANDOFF_STORE, "readwrite");
            tx.objectStore(HANDOFF_STORE).put(payload);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        } catch {
            resolve();
        }
    });
    return payload;
}

export async function consumeStudioHandoff(id = "studio-latest", idbFactory = globalThis.indexedDB) {
    const db = await openHandoffDb(idbFactory);
    let found = null;
    if (db) {
        found = await new Promise((resolve) => {
            try {
                const tx = db.transaction(HANDOFF_STORE, "readwrite");
                const store = tx.objectStore(HANDOFF_STORE);
                const req = store.get(id);
                req.onsuccess = () => {
                    const val = req.result || null;
                    if (val) store.delete(id);
                    resolve(val);
                };
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
    }
    if (!found && memStore.has(id)) {
        found = memStore.get(id);
        memStore.delete(id);
    } else {
        memStore.delete(id);
    }
    return found;
}
