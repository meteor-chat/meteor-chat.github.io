const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const VALID_CODE_RE = /^[A-Z0-9]{3,16}(?:-[A-Z0-9]{2,16}){0,2}$/;
const URL_SPLIT_RE = /(https?:\/\/[^\s<>"']+)/g;

const COSMIC_NOUNS = [
    "Komet",
    "Orbit",
    "Nebula",
    "Pulsar",
    "Quasar",
    "Nova",
    "Aurora",
    "Zenit",
    "Astra",
    "Helios",
    "Vega",
    "Sirius"
];

const COSMIC_COLORS = [
    "Biru",
    "Perak",
    "Sian",
    "Emas",
    "Nila",
    "Safir",
    "Pijar",
    "Fajar",
    "Senja",
    "Kilat"
];

export function generateDropRoomCode() {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    let raw = "";
    for (let i = 0; i < 6; i++) {
        raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return `${raw.slice(0, 3)}-${raw.slice(3, 6)}`;
}

export function normalizeDropCode(raw) {
    if (typeof raw !== "string") return "";
    const cleaned = raw
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
    if (!cleaned || cleaned.length < 3 || cleaned.length > 32) return "";
    if (!VALID_CODE_RE.test(cleaned)) return "";
    return cleaned;
}

export function extractDropRoomCode(input) {
    if (typeof input !== "string") return "";
    const trimmed = input.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/drop")) {
        try {
            const parsed = new URL(trimmed, "https://meteor.local");
            const fromQuery = parsed.searchParams.get("room");
            if (fromQuery) return normalizeDropCode(fromQuery);
            const parts = parsed.pathname.split("/").filter(Boolean);
            const idx = parts.indexOf("drop");
            if (idx >= 0 && parts[idx + 1] && parts[idx + 1] !== "index.html") {
                return normalizeDropCode(parts[idx + 1]);
            }
        } catch {
            return normalizeDropCode(trimmed);
        }
    }
    const stripped = trimmed.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (/^[A-Z0-9]{6}$/.test(stripped)) {
        return `${stripped.slice(0, 3)}-${stripped.slice(3, 6)}`;
    }
    return normalizeDropCode(stripped);
}

export function getDropRoomFromLocation(loc = window.location) {
    if (!loc) return "";
    const params = new URLSearchParams(loc.search || "");
    const fromQuery = params.get("room");
    if (fromQuery) return normalizeDropCode(fromQuery);
    const parts = (loc.pathname || "").split("/").filter(Boolean);
    const idx = parts.indexOf("drop");
    if (idx >= 0 && parts[idx + 1] && parts[idx + 1] !== "index.html") {
        return normalizeDropCode(parts[idx + 1]);
    }
    return "";
}

export function buildDropInviteUrl(roomCode, origin = window.location.origin) {
    const clean = normalizeDropCode(roomCode);
    if (!clean) return `${origin}/drop`;
    return `${origin}/drop?room=${encodeURIComponent(clean)}`;
}

export function generateCosmicDeviceName() {
    const nIdx = Math.floor(Math.random() * COSMIC_NOUNS.length);
    const cIdx = Math.floor(Math.random() * COSMIC_COLORS.length);
    return `${COSMIC_NOUNS[nIdx]} ${COSMIC_COLORS[cIdx]}`;
}

export function detectDeviceType(ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
    const s = String(ua || "").toLowerCase();
    if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(s)) return "tablet";
    if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(s)) return "mobile";
    return "desktop";
}

export function getDeviceIcon(deviceType) {
    if (deviceType === "mobile") return "ri-smartphone-line";
    if (deviceType === "tablet") return "ri-tablet-line";
    return "ri-computer-line";
}

export function getDeviceLabel(deviceType) {
    if (deviceType === "mobile") return "HP";
    if (deviceType === "tablet") return "Tablet";
    return "Desktop";
}

export function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec) {
    const v = Math.max(0, Number(bytesPerSec) || 0);
    if (v < 1024) return `${Math.round(v)} B/dtk`;
    if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB/dtk`;
    return `${(v / (1024 * 1024)).toFixed(2)} MB/dtk`;
}

export function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "--";
    const s = Math.ceil(seconds);
    if (s < 60) return `${s} dtk`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m < 60) return `${m}m ${rem}d`;
    const h = Math.floor(m / 60);
    return `${h}j ${m % 60}m`;
}

export function sanitizeFileName(name) {
    let out = "";
    const raw = String(name || "file");
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        const code = raw.charCodeAt(i);
        out += code < 32 || /[\\/:*?"<>|]/.test(ch) ? "_" : ch;
    }
    const clean = out.trim().slice(0, 180);
    return clean || "file";
}

export function getAdaptiveChunkSize(sctpMaxMessageSize) {
    const maxMsg = Number(sctpMaxMessageSize) || 65536;
    return Math.min(65536, Math.max(16384, Math.floor(maxMsg / 4096) * 4096 || 16384));
}

export function appendSafeDropText(container, text) {
    container.textContent = "";
    const parts = String(text || "").split(URL_SPLIT_RE);
    for (const part of parts) {
        if (!part) continue;
        if (/^https?:\/\//i.test(part)) {
            const a = document.createElement("a");
            a.href = part;
            a.textContent = part;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            container.appendChild(a);
        } else {
            container.appendChild(document.createTextNode(part));
        }
    }
}
