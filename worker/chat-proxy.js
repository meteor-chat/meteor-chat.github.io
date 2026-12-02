import { POOL_COOLDOWN, createModelPool } from "./model-pool.js";
import { MAX_BODY_BYTES, sanitizePayload } from "./proxy-payload.js";
import { corsHeaders, isAllowedOrigin, jsonResponse } from "./proxy-http.js";
import {
    computeKeyCooldown,
    getOrderedActiveKeys,
    markKeyFailed,
    markKeyHealthy,
    parseApiKeys,
    parseGeminiKeys,
    resetKeyHealth
} from "./proxy-keys.js";
import { tryGeminiKeys } from "./proxy-gemini.js";

export { isAllowedOrigin, parseApiKeys, parseGeminiKeys, sanitizePayload };

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export const workerPool = createModelPool();

export function resetWorkerState() {
    resetKeyHealth();
    workerPool.clear();
}

function streamResponse(body, status, originCheck, contentType) {
    return new Response(body, {
        status,
        headers: {
            "Content-Type": contentType || "text/event-stream; charset=utf-8",
            ...corsHeaders(originCheck)
        }
    });
}

function modelCooldownFor(status) {
    if (status === 429) return POOL_COOLDOWN.rate_limit;
    if (status === 404) return POOL_COOLDOWN.unavailable;
    if (status >= 500) return POOL_COOLDOWN.server_error;
    return 0;
}

async function readJsonBody(request, originCheck) {
    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > MAX_BODY_BYTES) {
        return { response: jsonResponse({ error: { message: "Ukuran payload melebihi batas." } }, 413, originCheck) };
    }
    let rawText;
    try {
        rawText = await request.text();
    } catch {
        return { response: jsonResponse({ error: { message: "Gagal membaca body request." } }, 400, originCheck) };
    }
    if (rawText.length > MAX_BODY_BYTES) {
        return { response: jsonResponse({ error: { message: "Ukuran payload melebihi batas." } }, 413, originCheck) };
    }
    try {
        return { body: JSON.parse(rawText) };
    } catch {
        return { response: jsonResponse({ error: { message: "Body harus berupa JSON valid." } }, 400, originCheck) };
    }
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

    const read = await readJsonBody(request, originCheck);
    if (read.response) return read.response;

    const { payload, route, avoid, error } = sanitizePayload(read.body);
    if (error) {
        return jsonResponse({ error: { message: error } }, 400, originCheck);
    }

    const geminiKeys = parseGeminiKeys(env);
    const keys = parseApiKeys(env);
    if (geminiKeys.length === 0 && keys.length === 0) {
        return jsonResponse(
            { error: { message: "API key OpenRouter belum dikonfigurasi di Cloudflare Secrets (OPENROUTER_API_KEYS)." } },
            503,
            originCheck
        );
    }

    if (keys.length === 0 && geminiKeys.length > 0) {
        const geminiRes = await tryGeminiKeys(geminiKeys, payload, request.signal, fetchImpl);
        if (geminiRes.ok) return streamResponse(geminiRes.body, geminiRes.status, originCheck);
        return jsonResponse(
            { error: { message: "Gemini API key tidak aktif atau dibatasi. Aktifkan API/billing atau konfigurasikan OPENROUTER_API_KEYS." } },
            502,
            originCheck
        );
    }

    const selected = workerPool.select(route, avoid);
    const activeKeys = getOrderedActiveKeys(keys, Date.now());
    const referer = `${originCheck.origin || new URL(request.url).origin}/`;
    const serialized = JSON.stringify({ models: selected, ...payload });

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
            markKeyHealthy(key);
            return streamResponse(upstream.body, upstream.status, originCheck, upstream.headers.get("Content-Type"));
        }

        const errBody = await upstream.text().catch(() => "");
        const retryAfter = upstream.headers.get("Retry-After");
        const keyCooldown = computeKeyCooldown(upstream.status, retryAfter, errBody);

        if (keyCooldown > 0) {
            markKeyFailed(key, keyCooldown);
            lastStatus = upstream.status;
            lastBody = errBody || JSON.stringify({ error: { message: `Provider menolak kredensial (${upstream.status}).` } });
            lastRetryAfter = retryAfter;
            continue;
        }

        const modelCooldown = modelCooldownFor(upstream.status);
        if (modelCooldown > 0) workerPool.markFailed(selected, modelCooldown);
        const passthroughHeaders = {
            "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
            ...corsHeaders(originCheck)
        };
        if (retryAfter) passthroughHeaders["Retry-After"] = retryAfter;
        return new Response(errBody, { status: upstream.status, headers: passthroughHeaders });
    }

    if (geminiKeys.length > 0) {
        const geminiFallback = await tryGeminiKeys(geminiKeys, payload, request.signal, fetchImpl);
        if (geminiFallback.ok) return streamResponse(geminiFallback.body, geminiFallback.status, originCheck);
    }

    const finalHeaders = {
        "Content-Type": "application/json; charset=utf-8",
        ...corsHeaders(originCheck)
    };
    if (lastRetryAfter) finalHeaders["Retry-After"] = lastRetryAfter;
    return new Response(lastBody, { status: lastStatus, headers: finalHeaders });
}
