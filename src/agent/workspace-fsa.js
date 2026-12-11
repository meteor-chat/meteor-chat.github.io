import {
    MAX_WORKSPACE_FILE_BYTES,
    applyExactPatch,
    compileSafeSearchRegex,
    formatNumberedLines,
    isMissingFileError,
    normalizeSafeRelPath,
    utf8ByteLength
} from "./agent-tools.js";

const SKIP_DIRS = new Set([".git", "node_modules", ".wrangler", "dist", ".next", ".venv", "__pycache__"]);
const MAX_TREE_ITEMS = 400;
const MAX_READ_BYTES = MAX_WORKSPACE_FILE_BYTES;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_SEARCH_LINE_CHARS = 4000;
const IMAGE_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon" };

function toBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return globalThis.btoa(binary);
}

function cleanRelParts(rawPath, allowRoot = false) {
    return normalizeSafeRelPath(rawPath, { allowRoot }).parts;
}

async function resolveFileHandle(rootHandle, relPath, create = false) {
    const parts = cleanRelParts(relPath, false);
    if (parts.length === 0) throw new Error("Path file wajib diisi.");
    let dir = rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
        dir = await dir.getDirectoryHandle(parts[i], { create });
    }
    const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create });
    return { dirHandle: dir, fileHandle, fileName: parts[parts.length - 1], relPath: parts.join("/") };
}

async function resolveDirHandle(rootHandle, relDir) {
    const parts = cleanRelParts(relDir, true);
    let dir = rootHandle;
    for (const part of parts) {
        dir = await dir.getDirectoryHandle(part);
    }
    return { dirHandle: dir, prefix: parts.join("/") };
}

export function isFsaSupported() {
    return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

export function createFsaWorkspace(rootHandle) {
    return {
        kind: "fsa",
        handle: rootHandle,
        label: rootHandle.name || "Local Folder",
        supportsTerminal: false,
        async listFiles({ dir = ".", maxDepth = 4 } = {}) {
            const { dirHandle, prefix } = await resolveDirHandle(rootHandle, dir);
            const items = [];
            const capDepth = Math.min(6, Math.max(1, Number(maxDepth) || 4));

            async function walk(handle, relBase, depth) {
                if (depth > capDepth || items.length >= MAX_TREE_ITEMS) return;
                const dirs = [];
                const files = [];
                for await (const [name, child] of handle.entries()) {
                    if (SKIP_DIRS.has(name)) continue;
                    const rel = relBase ? `${relBase}/${name}` : name;
                    if (child.kind === "directory") dirs.push({ name, rel, handle: child });
                    else files.push({ name, rel });
                }
                dirs.sort((a, b) => a.name.localeCompare(b.name));
                files.sort((a, b) => a.name.localeCompare(b.name));
                for (const d of dirs) {
                    if (items.length >= MAX_TREE_ITEMS) break;
                    items.push({ path: d.rel, type: "dir" });
                    await walk(d.handle, d.rel, depth + 1);
                }
                for (const f of files) {
                    if (items.length >= MAX_TREE_ITEMS) break;
                    items.push({ path: f.rel, type: "file" });
                }
            }

            await walk(dirHandle, prefix, 1);
            return { root: rootHandle.name, items, truncated: items.length >= MAX_TREE_ITEMS };
        },
        async readFile({ path, startLine = 1, endLine = 250 } = {}) {
            const { fileHandle, relPath } = await resolveFileHandle(rootHandle, path, false);
            const file = await fileHandle.getFile();
            if (file.size > MAX_READ_BYTES) {
                throw new Error("File terlalu besar untuk dibaca langsung (> 512 KB).");
            }
            const raw = await file.text();
            const formatted = formatNumberedLines(raw, startLine, endLine);
            return { path: relPath, raw, ...formatted };
        },
        async statFile(path) {
            const { fileHandle, relPath } = await resolveFileHandle(rootHandle, path, false);
            const file = await fileHandle.getFile();
            return { path: relPath, size: file.size };
        },
        async readDataUrl(path, { maxBytes = MAX_IMAGE_BYTES } = {}) {
            const { fileHandle, relPath } = await resolveFileHandle(rootHandle, path, false);
            const file = await fileHandle.getFile();
            const parsedMax = Number(maxBytes);
            const limit = Number.isFinite(parsedMax) ? Math.min(MAX_IMAGE_BYTES, Math.max(0, parsedMax)) : MAX_IMAGE_BYTES;
            if (file.size > limit) {
                throw new Error(limit < MAX_IMAGE_BYTES ? "Total ukuran gambar preview melebihi batas (> 8 MB)." : "File terlalu besar untuk preview (> 2 MB).");
            }
            const ext = relPath.split(".").pop().toLowerCase();
            const type = file.type || IMAGE_TYPES[ext] || "application/octet-stream";
            const bytes = new Uint8Array(await file.arrayBuffer());
            return `data:${type};base64,${toBase64(bytes)}`;
        },
        async searchFiles({ query, dir = ".", isRegex = false } = {}) {
            if (!query) throw new Error("Parameter query wajib diisi.");
            const { dirHandle, prefix } = await resolveDirHandle(rootHandle, dir);
            const pattern = isRegex ? compileSafeSearchRegex(query) : null;
            const needle = query.toLowerCase();
            const matches = [];

            async function walk(handle, relBase) {
                if (matches.length >= 80) return;
                for await (const [name, child] of handle.entries()) {
                    if (matches.length >= 80) break;
                    if (SKIP_DIRS.has(name)) continue;
                    const rel = relBase ? `${relBase}/${name}` : name;
                    if (child.kind === "directory") {
                        await walk(child, rel);
                        continue;
                    }
                    const file = await child.getFile();
                    if (file.size > MAX_READ_BYTES) continue;
                    const raw = await file.text();
                    if (raw.includes("\0")) continue;
                    const lines = raw.split(/\r?\n/);
                    for (let i = 0; i < lines.length; i++) {
                        const sample = lines[i].slice(0, MAX_SEARCH_LINE_CHARS);
                        const hit = pattern ? pattern.test(sample) : sample.toLowerCase().includes(needle);
                        if (hit) {
                            matches.push({ path: rel, line: i + 1, text: sample.slice(0, 240) });
                            if (matches.length >= 80) break;
                        }
                    }
                }
            }

            await walk(dirHandle, prefix);
            return { matches, truncated: matches.length >= 80 };
        },
        async writeFile({ path, content } = {}) {
            const text = String(content);
            if (utf8ByteLength(text) > MAX_READ_BYTES) {
                throw new Error("Konten terlalu besar untuk ditulis (> 512 KB).");
            }
            let previous = null;
            try {
                const existing = await resolveFileHandle(rootHandle, path, false);
                const f = await existing.fileHandle.getFile();
                if (f.size > MAX_READ_BYTES) {
                    throw new Error("File terlalu besar untuk ditimpa langsung (> 512 KB).");
                }
                previous = await f.text();
            } catch (err) {
                if (!isMissingFileError(err)) throw err;
            }
            const { fileHandle, relPath } = await resolveFileHandle(rootHandle, path, true);
            const writable = await fileHandle.createWritable();
            await writable.write(text);
            await writable.close();
            return { path: relPath, created: previous === null, previous, after: text };
        },
        async patchFile({ path, search, replace } = {}) {
            const { fileHandle, relPath } = await resolveFileHandle(rootHandle, path, false);
            const file = await fileHandle.getFile();
            if (file.size > MAX_READ_BYTES) {
                throw new Error("File terlalu besar untuk diubah langsung (> 512 KB).");
            }
            const before = await file.text();
            const patched = applyExactPatch(before, search, replace);
            if (patched.error) throw new Error(patched.error);
            if (utf8ByteLength(patched.after) > MAX_READ_BYTES) {
                throw new Error("Hasil patch terlalu besar (> 512 KB).");
            }
            const writable = await fileHandle.createWritable();
            await writable.write(patched.after);
            await writable.close();
            return { path: relPath, before, after: patched.after };
        },
        async deleteFile(path) {
            const parts = cleanRelParts(path, false);
            if (parts.length === 0) return;
            let dir = rootHandle;
            for (let i = 0; i < parts.length - 1; i++) {
                dir = await dir.getDirectoryHandle(parts[i]);
            }
            await dir.removeEntry(parts[parts.length - 1]);
        }
    };
}
