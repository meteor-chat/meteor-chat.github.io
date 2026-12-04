import { POOL_COOLDOWN, createModelPool } from "./model-pool.js";
import { MAX_BODY_BYTES, sanitizePayload } from "./proxy-payload.js";
import { corsHeaders, isAllowedOrigin } from "./proxy-http.js";
import { classifyUpstream, errorBody, errorResponse, publicStatus } from "./error-map.js";
import { withMeteorPrompt } from "./meteor-prompt.js";
import { scrubStream } from "./sse-scrub.js";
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
import { checkProEntitlement, incrementProUsage } from "./billing-route.js";

export { isAllowedOrigin, parseApiKeys, parseGeminiKeys, sanitizePayload };

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export const workerPool = createModelPool();

export function resetWorkerState() {
    resetKeyHealth();
    workerPool.clear();
}

function streamResponse(body, status, originCheck) {
    return new Response(scrubStream(body, { aliasFor: workerPool.aliasFor }), {
        status,
        headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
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

function upstreamErrorResponse(status, body, retryAfter, originCheck, failed = []) {
    const headers = retryAfter ? { "Retry-After": retryAfter } : {};
    const avoid = failed.map(workerPool.aliasFor).filter(Boolean);
    return errorResponse(classifyUpstream(status, body), publicStatus(status), originCheck, { headers, avoid });
}

async function readJsonBody(request, originCheck) {
    const tooLarge = () => ({ response: errorResponse("payload_too_large", 413, originCheck) });
    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > MAX_BODY_BYTES) return tooLarge();
    let rawText;
    try {
        rawText = await request.text();
    } catch {
        return { response: errorResponse("bad_request", 400, originCheck) };
    }
    if (rawText.length > MAX_BODY_BYTES) return tooLarge();
    try {
        return { body: JSON.parse(rawText) };
    } catch {
        return { response: errorResponse("bad_request", 400, originCheck) };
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
        return errorResponse("method_not_allowed", 405, originCheck, { headers: { Allow: "POST, OPTIONS" } });
    }

    if (!originCheck.allowed) {
        return errorResponse("forbidden", 403, originCheck);
    }

    const read = await readJsonBody(request, originCheck);
    if (read.response) return read.response;

    const { payload: clean, route, avoid, legacy, error } = sanitizePayload(read.body);
    if (error) {
        return errorResponse("bad_request", 400, originCheck, { message: error });
    }
    const payload = legacy ? clean : { ...clean, messages: withMeteorPrompt(clean.messages, route) };

    const geminiKeys = parseGeminiKeys(env);
    const keys = parseApiKeys(env);
    if (geminiKeys.length === 0 && keys.length === 0) {
        return errorResponse("not_configured", 503, originCheck);
    }

    if (keys.length === 0 && geminiKeys.length > 0) {
        const geminiRes = await tryGeminiKeys(geminiKeys, payload, request.signal, fetchImpl);
        if (geminiRes.ok) return streamResponse(geminiRes.body, geminiRes.status, originCheck);
        return errorResponse("busy", 502, originCheck);
    }

    const proStatus = await checkProEntitlement(request, env);
    const effectiveRoute = proStatus.active && proStatus.withinQuota ? "pro" : route;
    let selected = workerPool.select(effectiveRoute, avoid);
    const activeKeys = getOrderedActiveKeys(keys, Date.now());
    const referer = `${originCheck.origin || new URL(request.url).origin}/`;
    let serialized = JSON.stringify({ models: selected, ...payload });
    let retried404 = false;

    let lastStatus = 502;
    let lastBody = errorBody("busy");
    let lastRetryAfter = null;

    for (let i = 0; i < activeKeys.length; i++) {
        const key = activeKeys[i];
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
            lastBody = errorBody("busy");
            continue;
        }

        if (upstream.ok) {
            markKeyHealthy(key);
            if (proStatus.active && proStatus.withinQuota) {
                await incrementProUsage(env, proStatus.licenseId);
            }
            return streamResponse(upstream.body, upstream.status, originCheck);
        }

        const errText = await upstream.text().catch(() => "");
        const retryAfter = upstream.headers.get("Retry-After");
        const keyCooldown = computeKeyCooldown(upstream.status, retryAfter, errText);

        if (keyCooldown > 0) {
            markKeyFailed(key, keyCooldown);
            lastStatus = upstream.status;
            lastBody = errText;
            lastRetryAfter = retryAfter;
            continue;
        }

        const modelCooldown = modelCooldownFor(upstream.status);
        if (modelCooldown > 0) workerPool.markFailed(selected, modelCooldown);
        if (upstream.status === 404 && !retried404) {
            retried404 = true;
            const failedAliases = selected.map(workerPool.aliasFor).filter(Boolean);
            selected = workerPool.select(effectiveRoute, [...avoid, ...failedAliases]);
            serialized = JSON.stringify({ models: selected, ...payload });
            i--;
            continue;
        }
        return upstreamErrorResponse(upstream.status, errText, retryAfter, originCheck, modelCooldown > 0 ? selected : []);
    }

    if (geminiKeys.length > 0) {
        const geminiFallback = await tryGeminiKeys(geminiKeys, payload, request.signal, fetchImpl);
        if (geminiFallback.ok) return streamResponse(geminiFallback.body, geminiFallback.status, originCheck);
    }

    return upstreamErrorResponse(lastStatus, lastBody, lastRetryAfter, originCheck);
}
