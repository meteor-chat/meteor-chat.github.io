const TAB_SID_KEY = "meteor_control_sid";
const HEARTBEAT_MS = 12000;
const PONG_TIMEOUT_MS = 6000;
const PROBE_TIMEOUT_MS = 3000;
const MAX_RECONNECT_ATTEMPTS = 24;
const RECONNECT_DELAYS_MS = [400, 800, 1500, 2500, 4000, 5000];
const NO_RETRY_CLOSE_CODES = new Set([4001, 4003, 4004, 4005, 4006]);
const FATAL_ERROR_CODES = new Set(["ROOM_FULL", "RATE_LIMITED", "WEAK_CODE", "PIN_LOCKED", "DENIED", "BAD_PIN"]);

function fallbackSid() {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function getTabSid() {
    try {
        let sid = sessionStorage.getItem(TAB_SID_KEY);
        if (!sid) {
            sid = typeof crypto?.randomUUID === "function"
                ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
                : fallbackSid();
            sessionStorage.setItem(TAB_SID_KEY, sid);
        }
        return sid;
    } catch {
        return fallbackSid();
    }
}

export class ControlSignalClient {
    constructor({ onMessage, onStatus, onFatalError, createSocket = null, getSid = getTabSid }) {
        this.onMessage = onMessage;
        this.onStatus = onStatus;
        this.onFatalError = onFatalError;
        this.createSocket = createSocket || ((url) => new WebSocket(url));
        this.getSid = getSid;
        this.ws = null;
        this.url = "";
        this.pin = "";
        this.authSent = false;
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.heartbeatTimer = null;
        this.pongTimer = null;
    }

    connect({ roomCode, name, device, pin }) {
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        this.pin = pin || "";
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
            name: name || "Meteor",
            device: device || "desktop",
            mic: "1",
            cam: "1",
            sid: this.getSid()
        });
        this.url = `${proto}//${window.location.host}/api/control/room/${encodeURIComponent(roomCode)}?${qs.toString()}`;
        this.openSocket();
    }

    openSocket() {
        this.clearTimers();
        if (this.ws) {
            const previous = this.ws;
            this.ws = null;
            try { previous.close(1000, "Reopening"); } catch {}
        }
        this.onStatus?.(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");
        let ws;
        try {
            ws = this.createSocket(this.url);
        } catch {
            this.fail("Gagal membuka koneksi ke server Meteor Control.", "SOCKET_FAILED");
            return;
        }
        this.ws = ws;
        this.authSent = false;

        ws.addEventListener("open", () => {
            if (this.ws !== ws) return;
            this.reconnectAttempts = 0;
            this.onStatus?.("online");
            this.heartbeatTimer = setInterval(() => {
                if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
                this.sendHeartbeat(ws, PONG_TIMEOUT_MS);
            }, HEARTBEAT_MS);
        });

        ws.addEventListener("message", (event) => {
            if (this.ws !== ws) return;
            this.clearPongTimer();
            if (event.data === "pong") return;
            let parsed;
            try {
                parsed = JSON.parse(event.data);
            } catch {
                return;
            }
            if (!parsed || typeof parsed !== "object" || parsed.type === "pong") return;
            this.handleMessage(ws, parsed);
        });

        ws.addEventListener("close", (event) => {
            if (this.ws !== ws) return;
            this.clearTimers();
            if (this.closedByUser || NO_RETRY_CLOSE_CODES.has(event?.code)) {
                this.onStatus?.("closed");
                return;
            }
            this.scheduleReconnect();
        });

        ws.addEventListener("error", () => {});
    }

    handleMessage(ws, parsed) {
        if (parsed.type === "auth-required") {
            if (!this.pin) {
                this.fail("Link ini tidak memuat PIN. Scan ulang QR di laptop.", "NO_PIN");
                return;
            }
            if (!this.authSent) {
                this.authSent = true;
                try { ws.send(JSON.stringify({ type: "auth", pin: this.pin })); } catch {}
            }
            return;
        }
        if (parsed.type === "error" && FATAL_ERROR_CODES.has(parsed.code)) {
            this.fail(parsed.message || "Tidak dapat bergabung ke ruang Control.", parsed.code);
            return;
        }
        this.onMessage?.(parsed);
    }

    fail(message, code) {
        this.closedByUser = true;
        this.clearTimers();
        if (this.ws) {
            const previous = this.ws;
            this.ws = null;
            try { previous.close(1000, "Fatal"); } catch {}
        }
        this.onStatus?.("closed");
        this.onFatalError?.(message, code);
    }

    sendHeartbeat(ws, timeoutMs) {
        try {
            ws.send(JSON.stringify({ type: "hb" }));
        } catch {
            return;
        }
        this.clearPongTimer();
        this.pongTimer = setTimeout(() => {
            if (this.ws === ws && !this.closedByUser) {
                try { ws.close(4002, "Heartbeat timeout"); } catch {}
            }
        }, timeoutMs);
    }

    probe() {
        const ws = this.ws;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        this.sendHeartbeat(ws, PROBE_TIMEOUT_MS);
    }

    scheduleReconnect() {
        if (this.closedByUser) return;
        this.reconnectAttempts++;
        if (this.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
            this.fail("Koneksi ke server terputus terlalu lama. Periksa internet lalu muat ulang halaman.", "RECONNECT_EXHAUSTED");
            return;
        }
        const baseDelay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempts - 1, RECONNECT_DELAYS_MS.length - 1)];
        const jitter = Math.floor(Math.random() * 250);
        this.onStatus?.("reconnecting");
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.closedByUser) this.openSocket();
        }, baseDelay + jitter);
    }

    reconnectNow() {
        if (this.closedByUser || !this.url) return;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
        this.reconnectAttempts = 0;
        this.openSocket();
    }

    retry() {
        if (!this.url) return;
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        this.openSocket();
    }

    send(payload) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        try {
            this.ws.send(JSON.stringify(payload));
            return true;
        } catch {
            return false;
        }
    }

    disconnect() {
        this.closedByUser = true;
        this.clearTimers();
        if (this.ws) {
            const closing = this.ws;
            this.ws = null;
            try {
                if (closing.readyState === WebSocket.OPEN) closing.send(JSON.stringify({ type: "leave" }));
            } catch {}
            try { closing.close(1000, "Leave"); } catch {}
        }
    }

    clearPongTimer() {
        if (this.pongTimer) {
            clearTimeout(this.pongTimer);
            this.pongTimer = null;
        }
    }

    clearTimers() {
        this.clearPongTimer();
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }
}
