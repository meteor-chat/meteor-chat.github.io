export class MeetSignalClient {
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
    }

    connect({ roomCode, name, mic, cam }) {
        this.closedByUser = false;
        this.reconnectAttempts = 0;
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const qs = new URLSearchParams({
            name: name || "Tamu",
            mic: mic ? "1" : "0",
            cam: cam ? "1" : "0"
        });
        this.url = `${proto}//${window.location.host}/api/meet/room/${encodeURIComponent(roomCode)}?${qs.toString()}`;
        this.openSocket();
    }

    openSocket() {
        this.clearTimers();
        this.onStatus?.("connecting");
        let ws;
        try {
            ws = new WebSocket(this.url);
        } catch {
            this.onFatalError?.("Gagal membuka koneksi WebSocket ruang rapat.");
            return;
        }
        this.ws = ws;

        ws.addEventListener("open", () => {
            this.reconnectAttempts = 0;
            this.onStatus?.("online");
            this.heartbeatTimer = setInterval(() => {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.ws.send("ping");
                }
            }, 25000);
        });

        ws.addEventListener("message", (event) => {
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
                this.onFatalError?.(parsed.message || "Ruang rapat penuh.");
                return;
            }
            this.onMessage?.(parsed);
        });

        ws.addEventListener("close", (event) => {
            this.clearTimers();
            if (this.closedByUser || event.code === 4001) {
                this.onStatus?.("closed");
                return;
            }
            this.scheduleReconnect();
        });

        ws.addEventListener("error", () => {
            // close event will handle reconnect
        });
    }

    scheduleReconnect() {
        if (this.closedByUser) return;
        this.reconnectAttempts++;
        if (this.reconnectAttempts > 6) {
            this.onStatus?.("error");
            this.onFatalError?.("Koneksi ke server rapat terputus. Pastikan membuka Meteor melalui Cloudflare Workers.");
            return;
        }
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 10000);
        this.onStatus?.("reconnecting");
        this.reconnectTimer = setTimeout(() => {
            if (!this.closedByUser) this.openSocket();
        }, delay);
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
            try {
                this.ws.close(1000, "User left");
            } catch {
                // ignore
            }
            this.ws = null;
        }
    }

    clearTimers() {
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
