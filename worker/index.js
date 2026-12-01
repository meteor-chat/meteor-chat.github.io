const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_BODY_BYTES = 100000;
const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 60000;
const FREE_MODEL_PATTERN = /^[\w.-]+\/[\w.-]+:free$/;
const ALLOWED_ROLES = new Set(["system", "user", "assistant"]);
const ALLOWED_REASONING = new Set(["low", "medium", "high"]);
const PLATFORM_LIMIT_PATTERN = /free-models-per-|requests per (day|minute)|daily/i;
const DAILY_LIMIT_PATTERN = /free-models-per-day|daily|requests per day/i;

const KEY_COOLDOWN = {
    auth: 3600000,
    daily: 3600000,
    rate: 10000
};

const keyHealth = new Map();
let keyCursor = 0;

export function resetWorkerKeyHealth() {
    keyHealth.clear();
    keyCursor = 0;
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

function parseAllowedOrigins(env) {
    const origins = new Set();
    const raw = env?.ALLOWED_ORIGINS;
    if (typeof raw === "string" && raw.trim()) {
        for (const part of raw.split(/[\n,;]+/)) {
            const clean = part.trim().replace(/\/+$/, "");
            if (clean) origins.add(clean);
        }
    }
    return origins;
}

function isLocalhostOrigin(origin) {
    try {
        const u = new URL(origin);
        return u.hostname === "localhost" || u.hostname === "127.0.0.1";
    } catch {
        return false;
    }
}

export function isAllowedOrigin(request, env) {
    const reqOrigin = new URL(request.url).origin;
    const origin = request.headers.get("Origin");
    if (origin) {
        const clean = origin.replace(/\/+$/, "");
        if (clean === reqOrigin) return { allowed: true, origin: clean, isCors: false };
        if (isLocalhostOrigin(clean) && isLocalhostOrigin(reqOrigin)) {
            return { allowed: true, origin: clean, isCors: true };
        }
        const extra = parseAllowedOrigins(env);
        if (extra.has(clean)) return { allowed: true, origin: clean, isCors: true };
        return { allowed: false, origin: clean, isCors: false };
    }
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (fetchSite === "same-origin") {
        return { allowed: true, origin: reqOrigin, isCors: false };
    }
    return { allowed: false, origin: null, isCors: false };
}

function corsHeaders(originCheck) {
    const h = { "Cache-Control": "no-store" };
    if (originCheck.isCors && originCheck.origin) {
        h["Access-Control-Allow-Origin"] = originCheck.origin;
        h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
        h["Access-Control-Allow-Headers"] = "Content-Type";
        h["Vary"] = "Origin";
    }
    return h;
}

function jsonResponse(data, status, originCheck, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...corsHeaders(originCheck),
            ...extraHeaders
        }
    });
}

export function sanitizePayload(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Format payload tidak valid." };
    }
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return { error: "Field messages wajib berupa array tidak kosong." };
    }
    if (body.messages.length > MAX_MESSAGES) {
        return { error: "Jumlah pesan melebihi batas maksimum." };
    }
    let totalChars = 0;
    const messages = [];
    for (const msg of body.messages) {
        if (!msg || typeof msg !== "object" || !ALLOWED_ROLES.has(msg.role) || typeof msg.content !== "string") {
            return { error: "Struktur pesan tidak valid." };
        }
        totalChars += msg.content.length;
        if (totalChars > MAX_TOTAL_CHARS) {
            return { error: "Total panjang pesan melebihi batas maksimum." };
        }
        messages.push({ role: msg.role, content: msg.content });
    }

    const rawModels = Array.isArray(body.models)
        ? body.models
        : typeof body.model === "string"
            ? [body.model]
            : [];
    if (rawModels.length === 0 || rawModels.length > 5) {
        return { error: "Pilih 1 hingga 5 model :free." };
    }
    const models = [];
    for (const m of rawModels) {
        if (typeof m !== "string" || !FREE_MODEL_PATTERN.test(m)) {
            return { error: "Hanya model :free yang diizinkan." };
        }
        if (!models.includes(m)) models.push(m);
    }

    const maxTokensNum = Number(body.max_tokens);
    const max_tokens = Number.isFinite(maxTokensNum)
        ? Math.min(4096, Math.max(64, Math.floor(maxTokensNum)))
        : 2048;
    const tempNum = Number(body.temperature);
    const temperature = Number.isFinite(tempNum)
        ? Math.min(2, Math.max(0, tempNum))
        : 0.6;
    const topPNum = Number(body.top_p);
    const top_p = Number.isFinite(topPNum)
        ? Math.min(1, Math.max(0.05, topPNum))
        : 0.9;

    const payload = {
        models,
        messages,
        stream: body.stream !== false,
        max_tokens,
        temperature,
        top_p
    };
    if (body.stream_options && typeof body.stream_options === "object" && body.stream_options.include_usage === true) {
        payload.stream_options = { include_usage: true };
    }
    if (body.reasoning && typeof body.reasoning === "object" && ALLOWED_REASONING.has(body.reasoning.effort)) {
        payload.reasoning = { effort: body.reasoning.effort };
    }
    return { payload };
}

function getOrderedActiveKeys(keys, now) {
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

function computeKeyCooldown(status, retryAfterHeader, errBody) {
    if (status === 401 || status === 402) return KEY_COOLDOWN.auth;
    if (status === 429 && PLATFORM_LIMIT_PATTERN.test(errBody)) {
        if (DAILY_LIMIT_PATTERN.test(errBody)) return KEY_COOLDOWN.daily;
        const parsed = parseInt(retryAfterHeader || "", 10);
        if (!Number.isNaN(parsed) && parsed > 0) return Math.min(parsed * 1000, 60000);
        return KEY_COOLDOWN.rate;
    }
    return 0;
}

export async function handleChatRequest(request, env, fetchImpl = fetch) {
    const originCheck = isAllowedOrigin(request, env);

    if (request.method === "OPTIONS") {
        if (!originCheck.allowed) {
            return new Response(null, { status: 403 });
        }
        return new Response(null, { status: 204, headers: corsHeaders(originCheck) });
    }

    if (request.method !== "POST") {
        return jsonResponse({ error: { message: "Method tidak diizinkan." } }, 405, originCheck, { Allow: "POST, OPTIONS" });
    }

    if (!originCheck.allowed) {
        return jsonResponse({ error: { message: "Origin tidak diizinkan." } }, 403, originCheck);
    }

    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: { message: "Ukuran payload melebihi batas." } }, 413, originCheck);
    }

    let rawText;
    try {
        rawText = await request.text();
    } catch {
        return jsonResponse({ error: { message: "Gagal membaca body request." } }, 400, originCheck);
    }
    if (rawText.length > MAX_BODY_BYTES) {
        return jsonResponse({ error: { message: "Ukuran payload melebihi batas." } }, 413, originCheck);
    }

    let parsedBody;
    try {
        parsedBody = JSON.parse(rawText);
    } catch {
        return jsonResponse({ error: { message: "Body harus berupa JSON valid." } }, 400, originCheck);
    }

    const { payload, error } = sanitizePayload(parsedBody);
    if (error) {
        return jsonResponse({ error: { message: error } }, 400, originCheck);
    }

    const keys = parseApiKeys(env);
    if (keys.length === 0) {
        return jsonResponse(
            { error: { message: "API key OpenRouter belum dikonfigurasi di Cloudflare Secrets (OPENROUTER_API_KEYS)." } },
            503,
            originCheck
        );
    }

    const activeKeys = getOrderedActiveKeys(keys, Date.now());
    const referer = `${originCheck.origin || new URL(request.url).origin}/`;
    const serialized = JSON.stringify(payload);

    let lastStatus = 502;
    let lastBody = JSON.stringify({ error: { message: "Gagal menghubungi provider AI." } });
    let lastRetryAfter = null;

    for (const key of activeKeys) {
        let upstream;
        try {
            upstream = await fetchImpl(OPENROUTER_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${key}`,
                    "HTTP-Referer": referer,
                    "X-Title": "Meteor"
                },
                body: serialized,
                signal: request.signal
            });
        } catch {
            lastStatus = 502;
            lastBody = JSON.stringify({ error: { message: "Koneksi ke provider AI terputus." } });
            continue;
        }

        if (upstream.ok) {
            keyHealth.delete(key);
            const resHeaders = {
                "Content-Type": upstream.headers.get("Content-Type") || "text/event-stream; charset=utf-8",
                ...corsHeaders(originCheck)
            };
            return new Response(upstream.body, { status: upstream.status, headers: resHeaders });
        }

        const errBody = await upstream.text().catch(() => "");
        const retryAfter = upstream.headers.get("Retry-After");
        const keyCooldown = computeKeyCooldown(upstream.status, retryAfter, errBody);

        if (keyCooldown > 0) {
            keyHealth.set(key, { failedAt: Date.now(), cooldown: keyCooldown });
            lastStatus = upstream.status;
            lastBody = errBody || JSON.stringify({ error: { message: `Provider menolak kredensial (${upstream.status}).` } });
            lastRetryAfter = retryAfter;
            continue;
        }

        const passthroughHeaders = {
            "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
            ...corsHeaders(originCheck)
        };
        if (retryAfter) passthroughHeaders["Retry-After"] = retryAfter;
        return new Response(errBody, { status: upstream.status, headers: passthroughHeaders });
    }

    const finalHeaders = {
        "Content-Type": "application/json; charset=utf-8",
        ...corsHeaders(originCheck)
    };
    if (lastRetryAfter) finalHeaders["Retry-After"] = lastRetryAfter;
    return new Response(lastBody, { status: lastStatus, headers: finalHeaders });
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === "/api/chat") {
            return handleChatRequest(request, env);
        }
        if (url.pathname.startsWith("/api/")) {
            return new Response(JSON.stringify({ error: { message: "Endpoint API tidak ditemukan." } }), {
                status: 404,
                headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
            });
        }
        if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
            return env.ASSETS.fetch(request);
        }
        return new Response("Not Found", { status: 404 });
    }
};
