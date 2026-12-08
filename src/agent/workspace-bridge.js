export const AGENT_BRIDGE_URL = "ws://127.0.0.1:47891/";
export const AGENT_BRIDGE_APP = "meteor-agent-bridge";
export const AGENT_BRIDGE_PROTOCOL = 1;
export const DEFAULT_SITE_ORIGIN = "https://meteor.fqh.workers.dev";

export function buildAgentBridgeCommand(origin) {
    const clean = String(origin || "").replace(/\/+$/, "");
    if (!clean || clean === DEFAULT_SITE_ORIGIN) return "npx meteor-agent-bridge@1";
    if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(clean)) {
        return "node agent-bridge/bin/meteor-agent-bridge.js --allow-localhost";
    }
    return `npx meteor-agent-bridge@1 --origin ${clean}`;
}

export class AgentBridgeClient {
    constructor({ url = AGENT_BRIDGE_URL, createSocket = null, onState = null } = {}) {
        this.url = url;
        this.createSocket = createSocket || ((target) => new WebSocket(target));
        this.onState = onState;
        this.ws = null;
        this.state = "offline";
        this.info = null;
        this.token = "";
        this.reqSeq = 0;
        this.pending = new Map();
        this.shellListeners = new Map();
    }

    setState(state, error = "") {
        this.state = state;
        this.onState?.({ state, error, info: this.info });
    }

    connect(token) {
        this.token = String(token || "").trim();
        this.disconnect();
        this.setState("connecting");
        let ws;
        try {
            ws = this.createSocket(this.url);
        } catch (err) {
            this.setState(err?.name === "SecurityError" ? "blocked" : "offline", err?.message || "");
            return;
        }
        this.ws = ws;

        ws.addEventListener("message", (event) => {
            if (this.ws !== ws) return;
            let msg;
            try {
                msg = JSON.parse(event.data);
            } catch {
                return;
            }
            if (!msg || typeof msg !== "object") return;
            if (msg.type === "auth_required" && msg.app === AGENT_BRIDGE_APP) {
                this.info = { cwd: msg.cwd, version: msg.version };
                if (this.token) {
                    ws.send(JSON.stringify({ type: "auth", token: this.token }));
                } else {
                    this.setState("auth_required");
                }
                return;
            }
            if (msg.type === "auth_error") {
                this.setState("auth_error", msg.error || "Token ditolak.");
                return;
            }
            if (msg.type === "hello" && msg.app === AGENT_BRIDGE_APP) {
                this.info = { cwd: msg.cwd, version: msg.version, platform: msg.platform };
                this.setState("online");
                return;
            }
            if (msg.type === "shell_chunk" && msg.id) {
                const cb = this.shellListeners.get(String(msg.id));
                if (cb) cb(msg);
                return;
            }
            if (msg.type === "rpc_result" && msg.id) {
                const key = String(msg.id);
                const waiter = this.pending.get(key);
                if (!waiter) return;
                this.pending.delete(key);
                this.shellListeners.delete(key);
                if (msg.ok) waiter.resolve(msg.result);
                else waiter.reject(new Error(msg.error || "Permintaan bridge gagal."));
            }
        });

        ws.addEventListener("close", () => {
            if (this.ws !== ws) return;
            this.ws = null;
            for (const waiter of this.pending.values()) {
                waiter.reject(new Error("Koneksi bridge terputus."));
            }
            this.pending.clear();
            this.shellListeners.clear();
            if (this.state !== "auth_error" && this.state !== "blocked") {
                this.setState("offline");
            }
        });

        ws.addEventListener("error", () => {});
    }

    disconnect() {
        if (this.ws) {
            const prev = this.ws;
            this.ws = null;
            try { prev.close(1000, "Disconnect"); } catch {}
        }
        this.pending.clear();
        this.shellListeners.clear();
        this.setState("offline");
    }

    isOnline() {
        return this.state === "online" && this.ws?.readyState === WebSocket.OPEN;
    }

    rpc(method, params = {}, { onShellChunk = null, signal = null } = {}) {
        if (!this.isOnline()) {
            return Promise.reject(new Error("Terminal Bridge belum tersambung."));
        }
        const id = `r${++this.reqSeq}`;
        return new Promise((resolve, reject) => {
            if (onShellChunk) this.shellListeners.set(id, onShellChunk);
            const onAbort = () => {
                if (method === "shell.exec" && this.isOnline()) {
                    this.ws.send(JSON.stringify({ id: `kill_${id}`, method: "shell.kill", params: { id } }));
                }
                this.pending.delete(id);
                this.shellListeners.delete(id);
                const err = new Error("Eksekusi dibatalkan.");
                err.name = "AbortError";
                reject(err);
            };
            if (signal) {
                if (signal.aborted) {
                    onAbort();
                    return;
                }
                signal.addEventListener("abort", onAbort, { once: true });
            }
            this.pending.set(id, {
                resolve: (val) => {
                    if (signal) signal.removeEventListener("abort", onAbort);
                    resolve(val);
                },
                reject: (err) => {
                    if (signal) signal.removeEventListener("abort", onAbort);
                    reject(err);
                }
            });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }

    asWorkspace() {
        const self = this;
        return {
            kind: "bridge",
            get label() {
                return self.info?.cwd || "Local Bridge";
            },
            supportsTerminal: true,
            listFiles: (params) => self.rpc("fs.tree", params),
            searchFiles: (params) => self.rpc("fs.grep", params),
            readFile: (params) => self.rpc("fs.read", params),
            writeFile: (params) => self.rpc("fs.write", params),
            patchFile: (params) => self.rpc("fs.patch", params),
            deleteFile: (path) => self.rpc("fs.delete", { path }),
            runCommand: ({ command, signal, onChunk }) => self.rpc("shell.exec", { command }, { signal, onShellChunk: onChunk })
        };
    }
}
