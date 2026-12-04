const PLATFORM_LIMIT_PATTERN = /free-models-per-|requests per (day|minute)|daily/i;
const DAILY_LIMIT_PATTERN = /free-models-per-day|daily|requests per day/i;

export const KEY_COOLDOWN = Object.freeze({
    auth: 3600000,
    daily: 3600000,
    rate: 10000
});

const keyHealth = new Map();
let keyCursor = 0;

export function resetKeyHealth() {
    keyHealth.clear();
    keyCursor = 0;
}

export function markKeyFailed(key, cooldown) {
    keyHealth.set(key, { failedAt: Date.now(), cooldown });
}

export function markKeyHealthy(key) {
    keyHealth.delete(key);
}

function dedupeKeys(raw) {
    const seen = new Set();
    const keys = [];
    for (const item of raw) {
        if (typeof item !== "string") continue;
        const clean = item.trim().replace(/^["']|["']$/g, "");
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            keys.push(clean);
        }
    }
    return keys;
}

export function parseApiKeys(env) {
    const raw = [];
    const listVal = env?.OPENROUTER_API_KEYS;
    if (typeof listVal === "string" && listVal.trim()) {
        const trimmed = listVal.trim();
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) raw.push(...parsed);
            } catch {
                raw.push(...trimmed.split(/[\n,;]+/));
            }
        } else {
            raw.push(...trimmed.split(/[\n,;]+/));
        }
    }
    if (typeof env?.OPENROUTER_API_KEY === "string" && env.OPENROUTER_API_KEY.trim()) {
        raw.push(env.OPENROUTER_API_KEY);
    }
    return dedupeKeys(raw);
}

export function parseGeminiKeys(env) {
    const raw = [];
    if (typeof env?.GEMINI_API_KEYS === "string" && env.GEMINI_API_KEYS.trim()) {
        raw.push(...env.GEMINI_API_KEYS.split(/[\n,;]+/));
    }
    if (typeof env?.GEMINI_API_KEY === "string" && env.GEMINI_API_KEY.trim()) {
        raw.push(env.GEMINI_API_KEY);
    }
    return dedupeKeys(raw);
}

export function getOrderedActiveKeys(keys, now) {
    const ordered = [];
    for (let i = 0; i < keys.length; i++) {
        ordered.push(keys[(keyCursor + i) % keys.length]);
    }
    keyCursor = (keyCursor + 1) % keys.length;
    const healthy = ordered.filter((k) => {
        const h = keyHealth.get(k);
        return !h || now - h.failedAt >= h.cooldown;
    });
    return healthy.length > 0 ? healthy : ordered;
}

export function computeKeyCooldown(status, retryAfterHeader, errBody) {
    if (status === 401 || status === 402 || status === 403) return KEY_COOLDOWN.auth;
    if (status === 429 && PLATFORM_LIMIT_PATTERN.test(errBody)) {
        if (DAILY_LIMIT_PATTERN.test(errBody)) return KEY_COOLDOWN.daily;
        const parsed = parseInt(retryAfterHeader || "", 10);
        if (!Number.isNaN(parsed) && parsed > 0) return Math.min(parsed * 1000, 60000);
        return KEY_COOLDOWN.rate;
    }
    return 0;
}
