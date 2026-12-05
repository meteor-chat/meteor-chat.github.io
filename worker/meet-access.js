import { sha256Hex, timingSafeEqualStr } from "./billing-crypto.js";

export const ACCESS_MODES = Object.freeze(["open", "pin", "approval"]);
export const PIN_PATTERN = /^\d{4,8}$/;
export const MAX_PIN_FAILURES = 10;
export const PIN_FAILURE_WINDOW_MS = 60000;
export const MAX_PIN_ATTEMPTS_PER_SOCKET = 3;
export const PENDING_TTL_MS = 60000;
export const APPROVAL_TTL_MS = 120000;
export const MAX_PENDING_SOCKETS = 8;
export const MAX_ADMITTED = 64;

export function defaultRoomState() {
    return { access: "open", pinSalt: "", pinHash: "", hostKey: "", failures: [], admitted: [] };
}

export function normalizeRoomState(raw) {
    if (!raw || typeof raw !== "object") return defaultRoomState();
    return {
        access: ACCESS_MODES.includes(raw.access) ? raw.access : "open",
        pinSalt: typeof raw.pinSalt === "string" ? raw.pinSalt : "",
        pinHash: typeof raw.pinHash === "string" ? raw.pinHash : "",
        hostKey: typeof raw.hostKey === "string" ? raw.hostKey : "",
        failures: Array.isArray(raw.failures) ? raw.failures.filter((n) => Number.isFinite(n)).slice(-50) : [],
        admitted: Array.isArray(raw.admitted)
            ? raw.admitted.filter((s) => typeof s === "string" && s.length > 0 && s.length <= 64).slice(-MAX_ADMITTED)
            : []
    };
}

export function isAdmitted(room, sid) {
    return Boolean(sid) && Array.isArray(room.admitted) && room.admitted.includes(sid);
}

export function rememberAdmitted(room, sid) {
    if (!sid || isAdmitted(room, sid)) return false;
    room.admitted = [...(room.admitted || []), sid].slice(-MAX_ADMITTED);
    return true;
}

export function isValidPin(pin) {
    return typeof pin === "string" && PIN_PATTERN.test(pin);
}

function randomSalt() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
    return out;
}

export async function hashPin(pin, salt) {
    return sha256Hex(`${salt}:${pin}`);
}

export async function verifyPin(room, pin) {
    if (!isValidPin(pin) || !room.pinHash || !room.pinSalt) return false;
    const candidate = await hashPin(pin, room.pinSalt);
    return timingSafeEqualStr(candidate, room.pinHash);
}

export function recentFailures(room, now) {
    return room.failures.filter((t) => now - t < PIN_FAILURE_WINDOW_MS);
}

export function resetRoomAccess(room, hostKey) {
    room.access = "open";
    room.pinSalt = "";
    room.pinHash = "";
    room.failures = [];
    room.admitted = [];
    room.hostKey = hostKey;
}

export async function applyAccess(room, mode, pin) {
    if (!ACCESS_MODES.includes(mode)) {
        return { ok: false, code: "BAD_MODE", message: "Mode akses tidak dikenal." };
    }
    if (mode === "open" || mode === "approval") {
        room.access = mode;
        room.pinSalt = "";
        room.pinHash = "";
        room.failures = [];
        return { ok: true };
    }
    if (!isValidPin(pin)) {
        return { ok: false, code: "BAD_PIN_FORMAT", message: "PIN harus 4 sampai 8 digit angka." };
    }
    const salt = randomSalt();
    room.access = "pin";
    room.pinSalt = salt;
    room.pinHash = await hashPin(pin, salt);
    room.failures = [];
    return { ok: true };
}
