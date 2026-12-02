const TAB_SESSION_KEY = "meteor_drop_tab_sid";
const HEARTBEAT_MS = 12000;
const PONG_TIMEOUT_MS = 6000;
const MAX_RECONNECT_ATTEMPTS = 24;
const RECONNECT_DELAYS_MS = [400, 800, 1500, 2500, 4000, 5000];

function getTabSessionId() {
    try {
        let sid = sessionStorage.getItem(TAB_SESSION_KEY);
        if (!sid) {
            sid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
                : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
            sessionStorage.setItem(TAB_SESSION_KEY, sid);
        }
        return sid;
    } catch {
        return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
}

export class DropSignalClient {
    constructor({ onMessage, onStatus, onFatalError }) {
        this.onMessage = onMessage;
        this.onStatus = onStatus;
        this.onFatalError = onFatalError;
        this.ws = null;
        this.url = "";
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.heartbeatTimer = null;
        this.pongTimer = null;
    }

    connect({ mode = "nearby", roomCode = "", name = "Meteor", device = "desktop" }) {
        this.disconnect(false);
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
            name: name || "Meteor",
            device: device || "desktop",
            mic: "0",
            cam: "0",
            sid: getTabSessionId()
        });
        const path = mode === "room" && roomCode
            ? `/api/drop/room/${encodeURIComponent(roomCode)}`
            : "/api/drop/nearby";
        this.url = `${proto}//${window.location.host}${path}?${qs.toString()}`;
        this.openSocket();
    }

    openSocket() {
        this.clearTimers();
        if (this.ws && this.ws.readyState <= WebSocket.OPEN) {
            try {
                this.ws.close(1000, "Switching");
            } catch {}
        }
        this.onStatus?.(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");
        let ws;
        try {
            ws = new WebSocket(this.url);
        } catch {
            this.onFatalError?.("Gagal membuka koneksi WebSocket Meteor Drop.");
            return;
        }
        this.ws = ws;

        ws.addEventListener("open", () => {
            if (this.ws !== ws) return;
            this.reconnectAttempts = 0;
            this.onStatus?.("online");
            this.heartbeatTimer = setInterval(() => {
                if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
                try {
                    ws.send(JSON.stringify({ type: "hb" }));
                    this.clearPongTimer();
                    this.pongTimer = setTimeout(() => {
                        if (this.ws === ws && !this.closedByUser) {
                            try {
                                ws.close(4002, "Heartbeat timeout");
                            } catch {}
                        }
                    }, PONG_TIMEOUT_MS);
                } catch {}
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
            if (parsed.type === "pong") return;
            if (parsed.type === "error" && parsed.code === "ROOM_FULL") {
                this.closedByUser = true;
                this.onFatalError?.(parsed.message || "Ruang Drop penuh (maksimal 8 perangkat).");
                return;
            }
            this.onMessage?.(parsed);
        });

        ws.addEventListener("close", (event) => {
            if (this.ws !== ws) return;
            this.clearTimers();
            if (this.closedByUser || event.code === 4001) {
                this.onStatus?.("closed");
                return;
            }
            this.scheduleReconnect();
        });

        ws.addEventListener("error", () => {});
    }

    scheduleReconnect() {
        if (this.closedByUser) return;
        this.reconnectAttempts++;
        if (this.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
            this.onStatus?.("error");
            this.onFatalError?.("Koneksi server Drop terputus terlalu lama. Periksa jaringan lalu muat ulang.");
            return;
        }
        const baseDelay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempts - 1, RECONNECT_DELAYS_MS.length - 1)];
        const jitter = Math.floor(Math.random() * 250);
        this.onStatus?.("reconnecting");
        this.reconnectTimer = setTimeout(() => {
            if (!this.closedByUser) this.openSocket();
        }, baseDelay + jitter);
    }

    reconnectNow() {
        if (this.closedByUser || !this.url) return;
        if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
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

    disconnect(emitLeave = true) {
        this.closedByUser = true;
        this.clearTimers();
        if (this.ws) {
            const closing = this.ws;
            this.ws = null;
            if (emitLeave) {
                try {
                    if (closing.readyState === WebSocket.OPEN) {
                        closing.send(JSON.stringify({ type: "leave" }));
                    }
                } catch {}
            }
            try {
                closing.close(1000, "Disconnected");
            } catch {}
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
