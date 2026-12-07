import { HID_TYPE, decodeMouseDelta } from "./control-protocol.js";

export const BRIDGE_URL = "ws://127.0.0.1:47890/";
export const BRIDGE_APP = "meteor-control-bridge";
export const BRIDGE_PROTOCOL = 1;
export const DEFAULT_SITE_ORIGIN = "https://meteor.fqh.workers.dev";
export const BRIDGE_COMMAND = "npx meteor-control-bridge@1";

const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 10000, 10000];
const MOTION_FLUSH_MS = 16;
const BUTTONS = new Set(["left", "right", "middle"]);

export function buildBridgeCommand(origin) {
    const clean = String(origin || "").replace(/\/+$/, "");
    if (!clean || clean === DEFAULT_SITE_ORIGIN) return BRIDGE_COMMAND;
    return `${BRIDGE_COMMAND} --origin ${clean}`;
}

export function jsonToBridgeCommand(msg) {
    if (!msg || typeof msg !== "object") return null;
    if (msg.type === "click") return { cmd: "click", button: BUTTONS.has(msg.button) ? msg.button : "left" };
    if (msg.type === "key" && typeof msg.key === "string") return { cmd: "key", key: msg.key };
    if (msg.type === "text" && typeof msg.text === "string") return { cmd: "text", text: msg.text };
    if (msg.type === "media" && typeof msg.action === "string") return { cmd: "media", action: msg.action };
    if (msg.type === "clipboard" && typeof msg.text === "string") return { cmd: "clipboard", text: msg.text };
    return null;
}

export function binaryToBridgeCommand(buf) {
    const pkt = decodeMouseDelta(buf);
    if (!pkt) return null;
    if (pkt.type === HID_TYPE.MOUSE_MOVE) return { cmd: "move", dx: pkt.dx, dy: pkt.dy };
    if (pkt.type === HID_TYPE.MOUSE_SCROLL) return { cmd: "scroll", dx: pkt.dx, dy: pkt.dy };
    return null;
}

export class ControlBridgeClient {
    constructor({ onState, createSocket = null, url = BRIDGE_URL } = {}) {
        this.onState = onState;
        this.createSocket = createSocket || ((target) => new WebSocket(target));
        this.url = url;
        this.state = "idle";
        this.gaveUp = false;
        this.info = null;
        this.attempts = 0;
        this.stopped = true;
        this.ws = null;
        this.retryTimer = null;
        this.motionTimer = null;
        this.motion = {};
    }

    start() {
        this.stopped = false;
        this.attempts = 0;
        this.open();
    }

    setState(state, gaveUp = false) {
        if (this.state === state && this.gaveUp === gaveUp) return;
        this.state = state;
        this.gaveUp = gaveUp;
        this.onState?.({ state, gaveUp, info: this.info });
    }

    open() {
        this.clearRetry();
        if (this.ws) {
            const previous = this.ws;
            this.ws = null;
            try { previous.close(1000, "Reopening"); } catch {}
        }
        if (this.state === "idle") this.setState("connecting");
        let ws;
        try {
            ws = this.createSocket(this.url);
        } catch (err) {
            if (err?.name === "SecurityError") {
                this.setState("blocked");
                return;
            }
            this.scheduleRetry();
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
            if (!msg || msg.type !== "hello" || msg.app !== BRIDGE_APP) return;
            this.info = { version: msg.version, platform: msg.platform, protocol: msg.protocol };
            if (msg.protocol !== BRIDGE_PROTOCOL) {
                this.setState("mismatch");
                this.ws = null;
                try { ws.close(1000, "Protocol mismatch"); } catch {}
                return;
            }
            this.attempts = 0;
            this.setState("online");
        });

        ws.addEventListener("close", (event) => {
            if (this.ws !== ws) return;
            this.ws = null;
            this.motion = {};
            this.clearMotionTimer();
            if (this.stopped) return;
            if (event?.code === 4000) {
                this.setState("replaced");
                return;
            }
            this.scheduleRetry();
        });

        ws.addEventListener("error", () => {});
    }

    scheduleRetry() {
        if (this.stopped) return;
        if (this.attempts >= RETRY_DELAYS_MS.length) {
            this.setState("offline", true);
            return;
        }
        const delay = RETRY_DELAYS_MS[this.attempts++];
        this.setState("offline");
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            if (!this.stopped) this.open();
        }, delay);
    }

    retryNow() {
        if (this.stopped || this.state === "online") return;
        this.attempts = 0;
        if (this.state === "blocked" || this.state === "mismatch" || this.state === "replaced") this.state = "idle";
        this.open();
    }

    isOnline() {
        return this.state === "online" && this.ws?.readyState === WebSocket.OPEN;
    }

    send(command) {
        if (!this.isOnline()) return false;
        this.flushMotion();
        try {
            this.ws.send(JSON.stringify(command));
            return true;
        } catch {
            return false;
        }
    }

    sendMotion(cmd, dx, dy) {
        if (!this.isOnline()) return false;
        const current = this.motion[cmd] || { dx: 0, dy: 0 };
        this.motion[cmd] = { dx: current.dx + dx, dy: current.dy + dy };
        if (!this.motionTimer) {
            this.motionTimer = setTimeout(() => {
                this.motionTimer = null;
                this.flushMotion();
            }, MOTION_FLUSH_MS);
        }
        return true;
    }

    flushMotion() {
        this.clearMotionTimer();
        const pending = this.motion;
        this.motion = {};
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        for (const [cmd, delta] of Object.entries(pending)) {
            if (delta.dx === 0 && delta.dy === 0) continue;
            try {
                this.ws.send(JSON.stringify({ cmd, dx: delta.dx, dy: delta.dy }));
            } catch {}
        }
    }

    clearMotionTimer() {
        if (this.motionTimer) {
            clearTimeout(this.motionTimer);
            this.motionTimer = null;
        }
    }

    clearRetry() {
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }

    stop() {
        this.stopped = true;
        this.clearRetry();
        this.clearMotionTimer();
        this.motion = {};
        if (this.ws) {
            const previous = this.ws;
            this.ws = null;
            try { previous.close(1000, "Stop"); } catch {}
        }
    }
}
