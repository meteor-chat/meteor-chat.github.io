import { spawn } from "node:child_process";
import fs from "node:fs";
import { WebSocketServer } from "ws";
import { isHostAllowed, isOriginAllowed } from "./origin.js";
import {
    APP_NAME,
    DEFAULT_PORT,
    MAX_PAYLOAD_BYTES,
    MAX_SHELL_OUTPUT_BYTES,
    PROTOCOL_VERSION,
    SHELL_TIMEOUT_MS,
    generateSessionToken,
    parseFrame,
    timingSafeTokenMatch
} from "./protocol.js";
import { deleteSafeFile, grepFiles, listTree, patchSafeFile, readFileRange, writeSafeFile } from "./sandbox.js";

const HEARTBEAT_MS = 20000;
const MAX_BAD_AUTH = 3;

function sendJson(ws, payload) {
    if (ws.readyState !== 1) return;
    ws.send(JSON.stringify(payload));
}

export function createAgentBridgeServer({
    port = DEFAULT_PORT,
    host = "127.0.0.1",
    rootDir = process.cwd(),
    policy,
    token = generateSessionToken(),
    version = "1.0.0",
    platform = process.platform,
    log = () => {}
}) {
    const resolvedRoot = fs.realpathSync(rootDir);
    let boundPort = port;
    let listening = false;
    const runningProcs = new Map();

    function killAllProcs(ws) {
        for (const [key, entry] of runningProcs) {
            if (!ws || entry.ws === ws) {
                clearTimeout(entry.timer);
                try { entry.proc.kill("SIGTERM"); } catch {}
                runningProcs.delete(key);
            }
        }
    }

    async function handleRpc(ws, msg) {
        const { id, method, params } = msg;
        try {
            if (method === "fs.tree") {
                const res = await listTree(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "fs.read") {
                const res = await readFileRange(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "fs.grep") {
                const res = await grepFiles(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "fs.write") {
                const res = await writeSafeFile(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "fs.patch") {
                const res = await patchSafeFile(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "fs.delete") {
                const res = await deleteSafeFile(resolvedRoot, params);
                sendJson(ws, { type: "rpc_result", id, ok: true, result: res });
                return;
            }
            if (method === "shell.kill") {
                const targetId = String(params.id || "");
                const entry = runningProcs.get(targetId);
                if (entry && entry.ws === ws) {
                    clearTimeout(entry.timer);
                    try { entry.proc.kill("SIGTERM"); } catch {}
                    runningProcs.delete(targetId);
                    sendJson(ws, { type: "rpc_result", id, ok: true, result: { killed: true } });
                } else {
                    sendJson(ws, { type: "rpc_result", id, ok: true, result: { killed: false } });
                }
                return;
            }
            if (method === "shell.exec") {
                const command = typeof params.command === "string" ? params.command.trim() : "";
                if (!command) {
                    sendJson(ws, { type: "rpc_result", id, ok: false, error: "Perintah terminal tidak boleh kosong." });
                    return;
                }
                const proc = spawn(command, {
                    cwd: resolvedRoot,
                    shell: true,
                    windowsHide: true
                });
                let output = "";
                let truncated = false;
                const appendChunk = (stream, buf) => {
                    const text = buf.toString("utf8");
                    if (output.length < MAX_SHELL_OUTPUT_BYTES) {
                        const room = MAX_SHELL_OUTPUT_BYTES - output.length;
                        const slice = text.slice(0, room);
                        output += slice;
                        if (text.length > room) {
                            truncated = true;
                            sendJson(ws, { type: "shell_chunk", id, stream, data: `${slice}\n[output dipotong > 64 KB]\n` });
                        } else {
                            sendJson(ws, { type: "shell_chunk", id, stream, data: slice });
                        }
                    } else {
                        truncated = true;
                    }
                };
                const timer = setTimeout(() => {
                    try { proc.kill("SIGTERM"); } catch {}
                }, Math.min(SHELL_TIMEOUT_MS, Math.max(2000, Number(params.timeoutMs) || 60000)));
                runningProcs.set(id, { ws, proc, timer });
                proc.stdout?.on("data", (d) => appendChunk("stdout", d));
                proc.stderr?.on("data", (d) => appendChunk("stderr", d));
                proc.on("error", (err) => {
                    clearTimeout(timer);
                    runningProcs.delete(id);
                    sendJson(ws, { type: "rpc_result", id, ok: false, error: err?.message || "Gagal menjalankan perintah." });
                });
                proc.on("close", (exitCode, signal) => {
                    clearTimeout(timer);
                    runningProcs.delete(id);
                    sendJson(ws, {
                        type: "rpc_result",
                        id,
                        ok: true,
                        result: { exitCode, signal: signal || null, output, truncated }
                    });
                });
            }
        } catch (err) {
            sendJson(ws, { type: "rpc_result", id, ok: false, error: err?.message || "Eksekusi gagal." });
        }
    }

    const wss = new WebSocketServer({
        host,
        port,
        maxPayload: MAX_PAYLOAD_BYTES,
        verifyClient: (info, done) => {
            const origin = info.origin || info.req.headers.origin;
            if (!isHostAllowed(info.req.headers.host, boundPort)) {
                log(`ditolak: host ${info.req.headers.host || "(kosong)"}`);
                done(false, 403, "Host tidak diizinkan");
                return;
            }
            if (!isOriginAllowed(origin, policy)) {
                log(`ditolak: origin ${origin || "(kosong)"}`);
                done(false, 403, "Origin tidak diizinkan");
                return;
            }
            done(true);
        }
    });

    const ready = new Promise((resolve, reject) => {
        wss.on("listening", () => {
            listening = true;
            boundPort = wss.address().port;
            resolve(boundPort);
        });
        wss.on("error", (err) => {
            if (!listening) reject(err);
            else log(`server error: ${err?.message || err}`);
        });
    });

    wss.on("connection", (ws, req) => {
        ws.isAlive = true;
        ws.authenticated = false;
        ws.badAuthCount = 0;
        log(`terhubung dari ${req.headers.origin}`);
        ws.on("pong", () => {
            ws.isAlive = true;
        });

        sendJson(ws, {
            type: "auth_required",
            app: APP_NAME,
            version,
            protocol: PROTOCOL_VERSION,
            cwd: resolvedRoot
        });

        ws.on("message", (data, isBinary) => {
            if (isBinary) return;
            const frame = parseFrame(data.toString("utf8"));
            if (!frame) return;
            if (frame.type === "auth") {
                if (timingSafeTokenMatch(token, frame.token)) {
                    ws.authenticated = true;
                    sendJson(ws, {
                        type: "hello",
                        app: APP_NAME,
                        version,
                        protocol: PROTOCOL_VERSION,
                        cwd: resolvedRoot,
                        platform
                    });
                } else {
                    ws.badAuthCount += 1;
                    sendJson(ws, { type: "auth_error", error: "Token sesi tidak cocok." });
                    if (ws.badAuthCount >= MAX_BAD_AUTH) {
                        try { ws.close(4001, "Terlalu banyak percobaan token"); } catch {}
                    }
                }
                return;
            }
            if (!ws.authenticated) {
                sendJson(ws, { type: "rpc_result", id: frame.id, ok: false, error: "Sesi belum terautentikasi." });
                return;
            }
            handleRpc(ws, frame);
        });

        ws.on("close", () => {
            killAllProcs(ws);
            log("koneksi ditutup");
        });
        ws.on("error", () => {});
    });

    const heartbeat = setInterval(() => {
        for (const ws of wss.clients) {
            if (ws.isAlive === false) {
                ws.terminate();
                continue;
            }
            ws.isAlive = false;
            try { ws.ping(); } catch {}
        }
    }, HEARTBEAT_MS);
    heartbeat.unref?.();

    function close() {
        clearInterval(heartbeat);
        killAllProcs(null);
        for (const ws of wss.clients) ws.terminate();
        return new Promise((resolve) => wss.close(() => resolve()));
    }

    return {
        wss,
        ready,
        close,
        token,
        rootDir: resolvedRoot,
        get port() {
            return boundPort;
        }
    };
}
