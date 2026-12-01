const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const VALID_CODE_RE = /^[A-Z0-9]{3,16}(?:-[A-Z0-9]{2,16}){0,2}$/;
const URL_SPLIT_RE = /(https?:\/\/[^\s<>"']+)/g;

export function generateRoomCode() {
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

export function normalizeCode(raw) {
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

export function extractRoomCode(input) {
    if (typeof input !== "string") return "";
    const trimmed = input.trim();
    if (!trimmed) return "";

    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/meet")) {
        try {
            const parsed = new URL(trimmed, "https://meteor.local");
            const fromQuery = parsed.searchParams.get("room");
            if (fromQuery) return normalizeCode(fromQuery);
            const parts = parsed.pathname.split("/").filter(Boolean);
            const meetIdx = parts.indexOf("meet");
            if (meetIdx >= 0 && parts[meetIdx + 1] && parts[meetIdx + 1] !== "index.html") {
                return normalizeCode(parts[meetIdx + 1]);
            }
        } catch {
            return normalizeCode(trimmed);
        }
    }

    const stripped = trimmed.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (/^[A-Z0-9]{6}$/.test(stripped)) {
        return `${stripped.slice(0, 3)}-${stripped.slice(3, 6)}`;
    }
    return normalizeCode(stripped);
}

export function getRoomCodeFromLocation(loc = window.location) {
    if (!loc) return "";
    const params = new URLSearchParams(loc.search || "");
    const fromQuery = params.get("room");
    if (fromQuery) return normalizeCode(fromQuery);
    const parts = (loc.pathname || "").split("/").filter(Boolean);
    const idx = parts.indexOf("meet");
    if (idx >= 0 && parts[idx + 1] && parts[idx + 1] !== "index.html") {
        return normalizeCode(parts[idx + 1]);
    }
    return "";
}

export function buildInviteUrl(roomCode, origin = window.location.origin) {
    const clean = normalizeCode(roomCode);
    if (!clean) return `${origin}/meet`;
    return `${origin}/meet?room=${encodeURIComponent(clean)}`;
}

export function getInitials(name) {
    if (typeof name !== "string" || !name.trim()) return "M";
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function formatDuration(totalSeconds) {
    const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const rem = secs % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function formatTimeClock(ts = Date.now()) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getAdaptiveVideoPreset(participantCount) {
    const count = Math.max(1, Number(participantCount) || 1);
    if (count <= 2) {
        return { width: 1280, height: 720, frameRate: 30, maxBitrate: 1200000 };
    }
    if (count <= 4) {
        return { width: 854, height: 480, frameRate: 24, maxBitrate: 550000 };
    }
    return { width: 640, height: 360, frameRate: 20, maxBitrate: 280000 };
}

export function appendSafeLinkedText(container, text) {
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
