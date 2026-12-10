const { TextEncoder, DOMException } = globalThis;
const encoder = new TextEncoder();
let counter = 0;

function notFound(name) {
    return new DOMException(`A requested file or directory could not be found: ${name}`, "NotFoundError");
}

function toBytes(content) {
    return typeof content === "string" ? encoder.encode(content) : content;
}

export function createFakeFolder(name, initial = {}, { permission = "granted", onRequest = "granted" } = {}) {
    const fid = `fake-folder-${++counter}`;
    const store = new Map();
    const perm = { state: permission };
    const stats = { reads: 0, lists: 0 };
    let failLists = 0;

    for (const [path, content] of Object.entries(initial)) store.set(path, { content, type: "" });

    function makeFile(path) {
        const fileName = path.split("/").pop();
        return {
            kind: "file",
            name: fileName,
            async getFile() {
                const entry = store.get(path);
                if (!entry) throw notFound(path);
                stats.reads++;
                const bytes = toBytes(entry.content);
                return {
                    name: fileName,
                    size: bytes.length,
                    type: entry.type,
                    async text() {
                        return typeof entry.content === "string" ? entry.content : new TextDecoder().decode(entry.content);
                    },
                    async arrayBuffer() {
                        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
                    }
                };
            },
            async createWritable() {
                let buffer = "";
                return {
                    async write(chunk) {
                        buffer = String(chunk);
                    },
                    async close() {
                        const previous = store.get(path);
                        store.set(path, { content: buffer, type: previous?.type || "" });
                    }
                };
            }
        };
    }

    function makeDir(prefix) {
        const dirName = prefix ? prefix.split("/").pop() : name;
        const hasChildren = () => [...store.keys()].some((p) => p.startsWith(`${prefix}/`));
        return {
            kind: "directory",
            name: dirName,
            fid: prefix ? `${fid}:${prefix}` : fid,
            async *entries() {
                stats.lists++;
                if (failLists > 0) {
                    failLists--;
                    throw new Error("gagal membaca folder");
                }
                const seen = new Set();
                for (const path of [...store.keys()].sort()) {
                    if (prefix && !path.startsWith(`${prefix}/`)) continue;
                    const rest = prefix ? path.slice(prefix.length + 1) : path;
                    const first = rest.split("/")[0];
                    if (seen.has(first)) continue;
                    seen.add(first);
                    yield [first, rest.includes("/") ? makeDir(prefix ? `${prefix}/${first}` : first) : makeFile(path)];
                }
            },
            async getDirectoryHandle(child, { create = false } = {}) {
                const full = prefix ? `${prefix}/${child}` : child;
                const exists = [...store.keys()].some((p) => p.startsWith(`${full}/`));
                if (!exists && !create) throw notFound(full);
                return makeDir(full);
            },
            async getFileHandle(child, { create = false } = {}) {
                const full = prefix ? `${prefix}/${child}` : child;
                if (!store.has(full)) {
                    if (!create) throw notFound(full);
                    store.set(full, { content: "", type: "" });
                }
                return makeFile(full);
            },
            async removeEntry(child) {
                const full = prefix ? `${prefix}/${child}` : child;
                if (!store.delete(full)) throw notFound(full);
            },
            async isSameEntry(other) {
                return Boolean(other) && other.fid === this.fid;
            },
            async queryPermission() {
                return perm.state;
            },
            async requestPermission() {
                perm.state = onRequest;
                return perm.state;
            },
            hasChildren
        };
    }

    const root = makeDir("");
    root.stats = stats;
    root.setFile = (path, content, type = "") => store.set(path, { content, type });
    root.removeFile = (path) => store.delete(path);
    root.read = (path) => store.get(path)?.content ?? null;
    root.setPermission = (state) => {
        perm.state = state;
    };
    root.failNextLists = (n = 1) => {
        failLists = n;
    };
    return root;
}
