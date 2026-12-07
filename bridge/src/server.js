import { WebSocketServer } from "ws";
import { DEFAULT_PORT, MAX_PAYLOAD_BYTES, buildHello, parseCommand } from "./protocol.js";
import { isHostAllowed, isOriginAllowed } from "./origin.js";
import { createDispatcher } from "./dispatch.js";

const HEARTBEAT_MS = 20000;

export function createBridgeServer({
    port = DEFAULT_PORT,
    host = "127.0.0.1",
    policy,
    driver,
    version = "0.0.0",
    platform = process.platform,
    log = () => {},
    rate,
    now
}) {
    let boundPort = port;
    let active = null;
    let listening = false;
    const dispatch = createDispatcher(driver, { rate, now, log });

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
        if (active && active !== ws) {
            try { active.close(4000, "Digantikan koneksi baru"); } catch {}
        }
        active = ws;
        ws.isAlive = true;
        log(`terhubung dari ${req.headers.origin}`);
        ws.on("pong", () => {
            ws.isAlive = true;
        });
        ws.send(JSON.stringify(buildHello({ version, platform })));
        ws.on("message", (data, isBinary) => {
            if (isBinary) return;
            const command = parseCommand(data.toString("utf8"));
            if (command) dispatch(command);
        });
        ws.on("close", () => {
            if (active === ws) active = null;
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
        for (const ws of wss.clients) ws.terminate();
        return new Promise((resolve) => wss.close(() => resolve()));
    }

    return {
        wss,
        ready,
        close,
        get port() {
            return boundPort;
        }
    };
}
