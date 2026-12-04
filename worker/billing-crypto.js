const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function toHex(buffer) {
    const bytes = new Uint8Array(buffer);
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, "0");
    }
    return out;
}

function toBase64Url(buffer) {
    const bytes = new Uint8Array(buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
    const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
    const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

export function timingSafeEqualStr(a, b) {
    if (typeof a !== "string" || typeof b !== "string") return false;
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

export async function sha512Hex(text) {
    const data = new TextEncoder().encode(String(text));
    const digest = await crypto.subtle.digest("SHA-512", data);
    return toHex(digest);
}

export async function sha256Hex(text) {
    const data = new TextEncoder().encode(String(text));
    const digest = await crypto.subtle.digest("SHA-256", data);
    return toHex(digest);
}

export function normalizeLicenseCode(raw) {
    if (typeof raw !== "string") return "";
    return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

export function generateLicenseCode() {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const groups = [];
    for (let g = 0; g < 3; g++) {
        let part = "";
        for (let i = 0; i < 4; i++) {
            part += ALPHABET[bytes[g * 4 + i] % ALPHABET.length];
        }
        groups.push(part);
    }
    return `MTR-${groups.join("-")}`;
}

export function maskLicenseCode(code) {
    const parts = String(code || "").split("-");
    if (parts.length !== 4) return "MTR-****";
    return `MTR-****-****-${parts[3]}`;
}

async function getHmacKey(secret) {
    return crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(String(secret || "meteor-dev-secret")),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
    );
}

export async function signSessionToken(payload, secret) {
    const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
    const key = await getHmacKey(secret);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
    return `${body}.${toBase64Url(sig)}`;
}

export async function verifySessionToken(token, secret) {
    if (typeof token !== "string") return null;
    const dot = token.indexOf(".");
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const sigStr = token.slice(dot + 1);
    if (!body || !sigStr) return null;
    try {
        const key = await getHmacKey(secret);
        const ok = await crypto.subtle.verify(
            "HMAC",
            key,
            fromBase64Url(sigStr),
            new TextEncoder().encode(body)
        );
        if (!ok) return null;
        const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
        if (!parsed || typeof parsed !== "object") return null;
        return parsed;
    } catch {
        return null;
    }
}

export function parseCookie(cookieHeader, name) {
    if (typeof cookieHeader !== "string" || !cookieHeader) return "";
    const parts = cookieHeader.split(";");
    for (const part of parts) {
        const eq = part.indexOf("=");
        if (eq <= 0) continue;
        const k = part.slice(0, eq).trim();
        if (k === name) return decodeURIComponent(part.slice(eq + 1).trim());
    }
    return "";
}
