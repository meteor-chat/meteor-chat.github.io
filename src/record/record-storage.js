const DB_NAME = "meteor_record_db_v1";
const DB_VERSION = 1;
const SESSIONS_STORE = "sessions";
const CHUNKS_STORE = "chunks";

function chunkKey(sessionId, index) {
    return `${sessionId}:${String(index).padStart(8, "0")}`;
}

export class RecordStorage {
    constructor(idbFactory = globalThis.indexedDB) {
        this.idb = idbFactory || null;
        this.dbPromise = null;
        this.memSessions = new Map();
        this.memChunks = new Map();
    }

    async getDb() {
        if (!this.idb || typeof this.idb.open !== "function") return null;
        if (this.dbPromise) return this.dbPromise;
        this.dbPromise = new Promise((resolve) => {
            try {
                const req = this.idb.open(DB_NAME, DB_VERSION);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
                        db.createObjectStore(SESSIONS_STORE, { keyPath: "id" });
                    }
                    if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
                        const store = db.createObjectStore(CHUNKS_STORE, { keyPath: "key" });
                        store.createIndex("sessionId", "sessionId", { unique: false });
                    }
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            } catch {
                resolve(null);
            }
        });
        return this.dbPromise;
    }

    async txPut(storeName, value) {
        const db = await this.getDb();
        if (!db) return false;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, "readwrite");
                tx.objectStore(storeName).put(value);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            } catch {
                resolve(false);
            }
        });
    }

    async txGetAll(storeName) {
        const db = await this.getDb();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, "readonly");
                const req = tx.objectStore(storeName).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => resolve([]);
            } catch {
                resolve([]);
            }
        });
    }

    async startSession({ id, mimeType, ext }) {
        const meta = {
            id,
            mimeType: mimeType || "video/webm",
            ext: ext || "webm",
            startedAt: Date.now(),
            updatedAt: Date.now(),
            durationMs: 0,
            chunkCount: 0,
            totalBytes: 0,
            finalized: false
        };
        this.memSessions.set(id, meta);
        await this.txPut(SESSIONS_STORE, meta);
        return meta;
    }

    async appendChunk(sessionId, index, blob, durationMs = 0) {
        if (!sessionId || !blob || blob.size === 0) return;
        const entry = {
            key: chunkKey(sessionId, index),
            sessionId,
            index,
            blob
        };
        this.memChunks.set(entry.key, entry);
        await this.txPut(CHUNKS_STORE, entry);

        const prev = this.memSessions.get(sessionId);
        if (prev) {
            prev.chunkCount = Math.max(prev.chunkCount, index + 1);
            prev.totalBytes += blob.size;
            prev.durationMs = Math.max(prev.durationMs, Number(durationMs) || 0);
            prev.updatedAt = Date.now();
            await this.txPut(SESSIONS_STORE, { ...prev });
        }
    }

    async finalizeSession(sessionId, durationMs = 0) {
        let meta = this.memSessions.get(sessionId);
        if (!meta) {
            const all = await this.txGetAll(SESSIONS_STORE);
            meta = all?.find((s) => s.id === sessionId) || null;
        }
        if (!meta) return null;
        meta.finalized = true;
        meta.durationMs = Math.max(meta.durationMs, Number(durationMs) || 0);
        meta.updatedAt = Date.now();
        this.memSessions.set(sessionId, meta);
        await this.txPut(SESSIONS_STORE, { ...meta });
        return meta;
    }

    async assembleSessionBlob(sessionId) {
        const db = await this.getDb();
        let meta = this.memSessions.get(sessionId) || null;
        let parts = [];

        if (db) {
            const allSessions = await this.txGetAll(SESSIONS_STORE);
            meta = allSessions?.find((s) => s.id === sessionId) || meta;
            parts = await new Promise((resolve) => {
                try {
                    const tx = db.transaction(CHUNKS_STORE, "readonly");
                    const idx = tx.objectStore(CHUNKS_STORE).index("sessionId");
                    const req = idx.getAll(sessionId);
                    req.onsuccess = () => resolve(req.result || []);
                    req.onerror = () => resolve([]);
                } catch {
                    resolve([]);
                }
            });
        }

        if (parts.length === 0) {
            parts = [...this.memChunks.values()].filter((c) => c.sessionId === sessionId);
        }
        parts.sort((a, b) => a.index - b.index);
        const mimeType = meta?.mimeType || parts[0]?.blob?.type || "video/webm";
        const blob = new Blob(parts.map((p) => p.blob), { type: mimeType });
        return { blob, meta };
    }

    async getLatestSession() {
        const all = await this.txGetAll(SESSIONS_STORE);
        const list = all && all.length > 0 ? all : [...this.memSessions.values()];
        const valid = list.filter((s) => s && s.chunkCount > 0);
        if (valid.length === 0) return null;
        valid.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return valid[0];
    }

    async deleteSession(sessionId) {
        this.memSessions.delete(sessionId);
        for (const [k, v] of this.memChunks.entries()) {
            if (v.sessionId === sessionId) this.memChunks.delete(k);
        }
        const db = await this.getDb();
        if (!db) return;
        await new Promise((resolve) => {
            try {
                const tx = db.transaction([SESSIONS_STORE, CHUNKS_STORE], "readwrite");
                tx.objectStore(SESSIONS_STORE).delete(sessionId);
                const idx = tx.objectStore(CHUNKS_STORE).index("sessionId");
                const req = idx.getAllKeys(sessionId);
                req.onsuccess = () => {
                    for (const key of req.result || []) {
                        tx.objectStore(CHUNKS_STORE).delete(key);
                    }
                };
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch {
                resolve();
            }
        });
    }

    async clearOtherSessions(keepId) {
        const all = await this.txGetAll(SESSIONS_STORE);
        const list = all && all.length > 0 ? all : [...this.memSessions.values()];
        for (const s of list) {
            if (s.id !== keepId) {
                await this.deleteSession(s.id);
            }
        }
    }
}
