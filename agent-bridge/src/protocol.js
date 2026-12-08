import { randomBytes, timingSafeEqual } from "node:crypto";

export const PROTOCOL_VERSION = 1;
export const APP_NAME = "meteor-agent-bridge";
export const DEFAULT_PORT = 47891;
export const MAX_PAYLOAD_BYTES = 524288;
export const MAX_SHELL_OUTPUT_BYTES = 65536;
export const SHELL_TIMEOUT_MS = 120000;

export const ALLOWED_METHODS = new Set([
    "fs.tree",
    "fs.grep",
    "fs.read",
    "fs.write",
    "fs.patch",
    "fs.delete",
    "shell.exec",
    "shell.kill"
]);

export function generateSessionToken() {
    return randomBytes(18).toString("base64url");
}

export function timingSafeTokenMatch(expected, candidate) {
    if (typeof expected !== "string" || typeof candidate !== "string") return false;
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(candidate, "utf8");
    if (a.length === 0 || a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

export function parseFrame(raw) {
    let msg;
    try {
        msg = JSON.parse(typeof raw === "string" ? raw : String(raw));
    } catch {
        return null;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
    if (msg.type === "auth") {
        return typeof msg.token === "string" ? { type: "auth", token: msg.token } : null;
    }
    if (typeof msg.id !== "string" && typeof msg.id !== "number") return null;
    if (typeof msg.method !== "string" || !ALLOWED_METHODS.has(msg.method)) return null;
    const params = msg.params && typeof msg.params === "object" && !Array.isArray(msg.params) ? msg.params : {};
    return { type: "rpc", id: String(msg.id), method: msg.method, params };
}
