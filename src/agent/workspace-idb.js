import {
    MAX_WORKSPACE_FILE_BYTES,
    applyExactPatch,
    compileSafeSearchRegex,
    formatNumberedLines,
    normalizeSafeRelPath,
    utf8ByteLength
} from "./agent-tools.js";

const DB_NAME = "meteor_agent_scratchpad";
const STORE_NAME = "files";
const MAX_SEARCH_LINE_CHARS = 4000;

const STARTER_FILES = Object.freeze({
    "README.md": "# Scratch Workspace\n\nIni ruang kerja virtual lokal di browser. Pilih 'Open Local Folder' untuk bekerja langsung di repositori perangkatmu.\n",
    "src/app.js": "export function greet(name) {\n    return `Halo, ${name || \"Meteor\"}!`;\n}\n"
});

function openDb() {
    return new Promise((resolve, reject) => {
        const idb = typeof window !== "undefined" ? window.indexedDB : null;
        if (!idb) {
            resolve(null);
            return;
        }
        const req = idb.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: "path" });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function cleanRel(p, allowRoot = false) {
    return normalizeSafeRelPath(p, { allowRoot }).relPath;
}

export function createMemoryWorkspace(initialFiles = STARTER_FILES) {
    const files = new Map();
    for (const [k, v] of Object.entries(initialFiles)) {
        try {
            files.set(cleanRel(k, false), String(v));
        } catch {}
    }

    let dbPromise = null;
    let initPromise = null;

    function getDb() {
        if (!dbPromise) dbPromise = openDb().catch(() => null);
        return dbPromise;
    }

    function writeRows(db, rows) {
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(STORE_NAME, "readwrite");
                const store = tx.objectStore(STORE_NAME);
                for (const row of rows) {
                    if (row.content === null) store.delete(row.path);
                    else store.put({ path: row.path, content: row.content });
                }
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
                tx.onabort = () => resolve(false);
            } catch {
                resolve(false);
            }
        });
    }

    function readAllRows(db) {
        return new Promise((resolve) => {
            try {
                const req = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => resolve([]);
            } catch {
                resolve([]);
            }
        });
    }

    async function loadFromDb() {
        const db = await getDb();
        if (!db) return;
        const rows = await readAllRows(db);
        if (rows.length === 0) {
            await writeRows(db, [...files.entries()].map(([path, content]) => ({ path, content })));
            return;
        }
        files.clear();
        for (const r of rows) {
            try {
                files.set(cleanRel(r.path, false), String(r.content));
            } catch {}
        }
    }

    function ready() {
        if (!initPromise) initPromise = loadFromDb();
        return initPromise;
    }

    async function persist(path, content) {
        const db = await getDb();
        if (db) await writeRows(db, [{ path, content }]);
    }

    return {
        kind: "scratchpad",
        label: "Browser Scratchpad",
        supportsTerminal: false,
        init: ready,
        async listFiles({ dir = ".", maxDepth = 4 } = {}) {
            await ready();
            const scope = cleanRel(dir, true);
            const dirs = new Set();
            const items = [];
            for (const filePath of [...files.keys()].sort()) {
                if (scope && !filePath.startsWith(`${scope}/`) && filePath !== scope) continue;
                const relFromScope = scope ? filePath.slice(scope.length + 1) : filePath;
                if (relFromScope.split("/").length > maxDepth) continue;
                const parts = filePath.split("/");
                for (let i = 1; i < parts.length; i++) {
                    const d = parts.slice(0, i).join("/");
                    if (!dirs.has(d)) {
                        dirs.add(d);
                        items.push({ path: d, type: "dir" });
                    }
                }
                items.push({ path: filePath, type: "file" });
            }
            return { root: "scratchpad", items, truncated: false };
        },
        async readFile({ path, startLine = 1, endLine = 250 } = {}) {
            const rel = cleanRel(path);
            await ready();
            if (!files.has(rel)) throw new Error(`File tidak ditemukan: ${rel}`);
            const raw = files.get(rel);
            if (utf8ByteLength(raw) > MAX_WORKSPACE_FILE_BYTES) {
                throw new Error("File terlalu besar untuk dibaca langsung (> 512 KB).");
            }
            const formatted = formatNumberedLines(raw, startLine, endLine);
            return { path: rel, raw, ...formatted };
        },
        async searchFiles({ query, dir = ".", isRegex = false } = {}) {
            if (!query) throw new Error("Parameter query wajib diisi.");
            await ready();
            const cleanScope = cleanRel(dir, true);
            const pattern = isRegex ? compileSafeSearchRegex(query) : null;
            const needle = query.toLowerCase();
            const matches = [];
            for (const [filePath, raw] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
                if (cleanScope && !filePath.startsWith(`${cleanScope}/`)) continue;
                if (utf8ByteLength(raw) > MAX_WORKSPACE_FILE_BYTES) continue;
                const lines = raw.split(/\r?\n/);
                for (let i = 0; i < lines.length; i++) {
                    const sample = lines[i].slice(0, MAX_SEARCH_LINE_CHARS);
                    const hit = pattern ? pattern.test(sample) : sample.toLowerCase().includes(needle);
                    if (hit) {
                        matches.push({ path: filePath, line: i + 1, text: sample.slice(0, 240) });
                        if (matches.length >= 80) return { matches, truncated: true };
                    }
                }
            }
            return { matches, truncated: false };
        },
        async writeFile({ path, content } = {}) {
            const rel = cleanRel(path, false);
            const text = String(content);
            if (utf8ByteLength(text) > MAX_WORKSPACE_FILE_BYTES) {
                throw new Error("Konten terlalu besar untuk ditulis (> 512 KB).");
            }
            await ready();
            const previous = files.has(rel) ? files.get(rel) : null;
            files.set(rel, text);
            await persist(rel, text);
            return { path: rel, created: previous === null, previous, after: text };
        },
        async patchFile({ path, search, replace } = {}) {
            const rel = cleanRel(path);
            await ready();
            if (!files.has(rel)) throw new Error(`File tidak ditemukan: ${rel}`);
            const before = files.get(rel);
            if (utf8ByteLength(before) > MAX_WORKSPACE_FILE_BYTES) {
                throw new Error("File terlalu besar untuk diubah langsung (> 512 KB).");
            }
            const patched = applyExactPatch(before, search, replace);
            if (patched.error) throw new Error(patched.error);
            if (utf8ByteLength(patched.after) > MAX_WORKSPACE_FILE_BYTES) {
                throw new Error("Hasil patch terlalu besar (> 512 KB).");
            }
            files.set(rel, patched.after);
            await persist(rel, patched.after);
            return { path: rel, before, after: patched.after };
        },
        async deleteFile(path) {
            const rel = cleanRel(path);
            await ready();
            files.delete(rel);
            await persist(rel, null);
        }
    };
}
