const PLATFORM_LIMIT_PATTERN = /free-models-per-|requests per (day|minute)|daily|tokens per (day|minute)|tpd|tpm|resource_exhausted|quota/i;
const DAILY_LIMIT_PATTERN = /free-models-per-day|daily|requests per day|tokens per day|tpd|quota/i;

export const KEY_COOLDOWN = Object.freeze({
    auth: 3600000,
    daily: 3600000,
    rate: 10000
});

export const HEADER_TIMEOUT_MS = 4500;

const keyHealth = new Map();
const providerCursors = new Map();

export function resetKeyHealth() {
    keyHealth.clear();
    providerCursors.clear();
}

export function markKeyFailed(key, cooldown) {
    keyHealth.set(key, { failedAt: Date.now(), cooldown });
}

export function markKeyHealthy(key) {
    keyHealth.delete(key);
}

export function isHealthCooling(id, now = Date.now()) {
    const h = keyHealth.get(id);
    if (!h) return false;
    if (now - h.failedAt >= h.cooldown) {
        keyHealth.delete(id);
        return false;
    }
    return true;
}

export function scopedHealthKey(scope, key, model = "") {
    return model ? `${scope}:${key}:${model}` : `${scope}:${key}`;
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

function parseProviderKeys(env, listProp, singleProp) {
    const raw = [];
    const listVal = env?.[listProp];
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
    if (typeof env?.[singleProp] === "string" && env[singleProp].trim()) {
        raw.push(env[singleProp]);
    }
    return dedupeKeys(raw);
}

export function parseApiKeys(env) {
    return parseProviderKeys(env, "OPENROUTER_API_KEYS", "OPENROUTER_API_KEY");
}

export function parseGeminiKeys(env) {
    return parseProviderKeys(env, "GEMINI_API_KEYS", "GEMINI_API_KEY");
}

export function parseGroqKeys(env) {
    return parseProviderKeys(env, "GROQ_API_KEYS", "GROQ_API_KEY");
}

export function parseZaiKeys(env) {
    return parseProviderKeys(env, "ZAI_API_KEYS", "ZAI_API_KEY");
}

export function getOrderedActiveKeys(keys, now, scope = "default") {
    if (!Array.isArray(keys) || keys.length === 0) return [];
    const cursor = providerCursors.get(scope) || 0;
    const ordered = [];
    for (let i = 0; i < keys.length; i++) {
        ordered.push(keys[(cursor + i) % keys.length]);
    }
    providerCursors.set(scope, (cursor + 1) % keys.length);
    const healthy = ordered.filter((k) => {
        if (isHealthCooling(k, now)) return false;
        if (scope !== "default" && isHealthCooling(scopedHealthKey(scope, k), now)) return false;
        return true;
    });
    return healthy.length > 0 ? healthy : ordered;
}

export function computeKeyCooldown(status, retryAfterHeader, errBody = "") {
    if (status === 401 || status === 402 || status === 403) return KEY_COOLDOWN.auth;
    if (status === 429 && PLATFORM_LIMIT_PATTERN.test(errBody)) {
        if (DAILY_LIMIT_PATTERN.test(errBody)) return KEY_COOLDOWN.daily;
        const parsed = parseInt(retryAfterHeader || "", 10);
        if (!Number.isNaN(parsed) && parsed > 0) return Math.min(parsed * 1000, 60000);
        return KEY_COOLDOWN.rate;
    }
    return 0;
}

export function computeRetryCooldown(status, retryAfterHeader, errBody = "") {
    const keyCd = computeKeyCooldown(status, retryAfterHeader, errBody);
    if (keyCd > 0) return keyCd;
    if (status === 429) {
        if (DAILY_LIMIT_PATTERN.test(errBody)) return KEY_COOLDOWN.daily;
        const parsed = parseInt(retryAfterHeader || "", 10);
        if (!Number.isNaN(parsed) && parsed > 0) return Math.min(parsed * 1000, 60000);
        return KEY_COOLDOWN.rate;
    }
    return KEY_COOLDOWN.rate;
}

function namedError(message, name) {
    const err = new Error(message);
    err.name = name;
    return err;
}

export async function fetchWithHeaderTimeout(fetchImpl, url, init = {}, timeoutMs = HEADER_TIMEOUT_MS) {
    const parentSignal = init?.signal;
    if (parentSignal?.aborted) {
        throw parentSignal.reason || namedError("The operation was aborted.", "AbortError");
    }
    const controller = new globalThis.AbortController();
    const onAbort = () => controller.abort(parentSignal.reason);
    if (parentSignal) {
        parentSignal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = globalThis.setTimeout(() => {
        controller.abort(namedError("Upstream header timeout", "TimeoutError"));
    }, timeoutMs);
    try {
        return await fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
        globalThis.clearTimeout(timer);
        if (parentSignal) {
            parentSignal.removeEventListener("abort", onAbort);
        }
    }
}
