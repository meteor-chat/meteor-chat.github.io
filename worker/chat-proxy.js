import { MODEL_TIERS, POOL_COOLDOWN, createModelPool } from "./model-pool.js";
import { aliasForProviderModel, resolvePreferredAlias } from "./provider-alias.js";
import { MAX_AGENT_BODY_BYTES, MAX_BODY_BYTES, sanitizePayload, stripProviderSignatures } from "./proxy-payload.js";
import { corsHeaders, isAllowedOrigin } from "./proxy-http.js";
import { classifyUpstream, errorBody, errorResponse, publicStatus } from "./error-map.js";
import { withMeteorPrompt } from "./meteor-prompt.js";
import { scrubStream } from "./sse-scrub.js";
import {
    computeKeyCooldown,
    fetchWithHeaderTimeout,
    getOrderedActiveKeys,
    markKeyFailed,
    markKeyHealthy,
    parseApiKeys,
    parseGeminiKeys,
    parseGroqKeys,
    parseZaiKeys,
    resetKeyHealth
} from "./proxy-keys.js";
import { tryGroqKeys } from "./proxy-groq.js";
import { tryGeminiKeys } from "./proxy-gemini.js";
import { tryZaiKeys } from "./proxy-zai.js";
import { tryCloudflareAi } from "./proxy-cf-ai.js";
import { checkProEntitlement, incrementProUsage } from "./billing-route.js";

export { isAllowedOrigin, parseApiKeys, parseGeminiKeys, parseGroqKeys, parseZaiKeys, sanitizePayload };

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export const workerPool = createModelPool();

const BURST_WINDOW_MS = 60000;
const BURST_LIMIT_CHAT = 25;
const BURST_LIMIT_AGENT = 50;
const ipRateBuckets = new Map();

export function resetWorkerState() {
    resetKeyHealth();
    workerPool.clear();
    ipRateBuckets.clear();
}

function checkMemoryBurstLimit(key, limit, now) {
    if (ipRateBuckets.size > 2000) {
        for (const [k, b] of ipRateBuckets) {
            if (now >= b.resetAt) ipRateBuckets.delete(k);
        }
    }
    let bucket = ipRateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
        bucket = { count: 0, resetAt: now + BURST_WINDOW_MS };
        ipRateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > limit) {
        return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    }
    return null;
}

const RATE_LIMIT_UPSERT_SQL = `INSERT INTO rate_limits (rate_key, hits, reset_at)
VALUES (?1, 1, ?2)
ON CONFLICT(rate_key) DO UPDATE SET
  hits = CASE WHEN rate_limits.reset_at <= ?3 THEN 1 ELSE rate_limits.hits + 1 END,
  reset_at = CASE WHEN rate_limits.reset_at <= ?3 THEN ?2 ELSE rate_limits.reset_at END
RETURNING hits, reset_at`;

async function checkBurstLimit(request, route, env) {
    const ip = request.headers.get("CF-Connecting-IP")
        || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim()
        || "";
    if (!ip) return null;
    const now = Date.now();
    const key = `${route === "agent" ? "agent" : "chat"}:${ip}`;
    const limit = route === "agent" ? BURST_LIMIT_AGENT : BURST_LIMIT_CHAT;
    if (env?.DB && typeof env.DB.prepare === "function") {
        try {
            const row = await env.DB.prepare(RATE_LIMIT_UPSERT_SQL).bind(key, now + BURST_WINDOW_MS, now).first();
            if (row && Number.isFinite(Number(row.hits)) && Number.isFinite(Number(row.reset_at))) {
                if (Number(row.hits) > limit) {
                    return Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000));
                }
                return null;
            }
        } catch {}
    }
    return checkMemoryBurstLimit(key, limit, now);
}

function streamResponse(body, status, originCheck, fixedAlias = null) {
    return new Response(scrubStream(body, { aliasFor: workerPool.aliasFor, fixedAlias }), {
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

function sanitizeRetryAfter(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!/^\d{1,3}$/.test(trimmed)) return null;
    const sec = Number(trimmed);
    if (!Number.isInteger(sec) || sec < 1 || sec > 60) return null;
    return String(sec);
}

function upstreamErrorResponse(status, body, retryAfter, originCheck, failed = []) {
    const safeRetry = sanitizeRetryAfter(retryAfter);
    const headers = safeRetry ? { "Retry-After": safeRetry } : {};
    const avoid = failed.map(workerPool.aliasFor).filter(Boolean);
    return errorResponse(classifyUpstream(status, body), publicStatus(status), originCheck, { headers, avoid });
}

async function readJsonBody(request, originCheck) {
    const contentType = String(request.headers.get("Content-Type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
        return { response: errorResponse("bad_request", 400, originCheck) };
    }
    const tooLarge = () => ({ response: errorResponse("payload_too_large", 413, originCheck) });
    const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (contentLength > MAX_AGENT_BODY_BYTES) return tooLarge();
    let rawText;
    try {
        rawText = await request.text();
    } catch {
        return { response: errorResponse("bad_request", 400, originCheck) };
    }
    if (rawText.length > MAX_AGENT_BODY_BYTES) return tooLarge();
    let parsed;
    try {
        parsed = JSON.parse(rawText);
    } catch {
        return { response: errorResponse("bad_request", 400, originCheck) };
    }
    if (parsed?.route !== "agent" && (contentLength > MAX_BODY_BYTES || rawText.length > MAX_BODY_BYTES)) {
        return tooLarge();
    }
    return { body: parsed };
}

async function tryOpenRouterKeys({
    keys,
    payload,
    effectiveRoute,
    avoid,
    referer,
    requestSignal,
    fetchImpl,
    allowFallback,
    chargePro,
    proStatus,
    env,
    forcedModels = null
}) {
    const cleanPayload = stripProviderSignatures(payload);
    let selected = forcedModels || workerPool.select(effectiveRoute, avoid);
    const activeKeys = getOrderedActiveKeys(keys, Date.now(), "openrouter");
    const requester = allowFallback ? fetchWithHeaderTimeout : (fn, url, init) => fn(url, init);
    let serialized = JSON.stringify({ models: selected, ...cleanPayload });
    let retried404 = false;

    let lastStatus = 502;
    let lastBody = errorBody("busy");
    let lastRetryAfter = null;

    for (let i = 0; i < activeKeys.length; i++) {
        if (requestSignal?.aborted) return { ok: false, aborted: true };
        const key = activeKeys[i];
        let upstream;
        try {
            upstream = await requester(fetchImpl, OPENROUTER_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${key}`,
                    "HTTP-Referer": referer,
                    "X-Title": "Meteor"
                },
                body: serialized,
                signal: requestSignal
            });
        } catch {
            if (requestSignal?.aborted) return { ok: false, aborted: true };
            lastStatus = 502;
            lastBody = errorBody("busy");
            continue;
        }

        if (upstream.ok) {
            markKeyHealthy(key);
            if (chargePro) {
                await incrementProUsage(env, proStatus.licenseId);
            }
            return { ok: true, body: upstream.body, status: upstream.status };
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
        if (upstream.status === 404 && !retried404 && !forcedModels) {
            retried404 = true;
            const failedAliases = selected.map(workerPool.aliasFor).filter(Boolean);
            selected = workerPool.select(effectiveRoute, [...avoid, ...failedAliases]);
            serialized = JSON.stringify({ models: selected, ...cleanPayload });
            i--;
            continue;
        }
        return {
            ok: false,
            hardStop: !allowFallback,
            status: upstream.status,
            body: errText,
            retryAfter,
            failedModels: modelCooldown > 0 ? selected : []
        };
    }

    return { ok: false, hardStop: false, status: lastStatus, body: lastBody, retryAfter: lastRetryAfter, failedModels: [] };
}

function avoidModelsFor(avoid, provider) {
    const out = [];
    for (const alias of avoid) {
        const resolved = resolvePreferredAlias(alias);
        if (resolved && resolved.provider === provider && !out.includes(resolved.model)) {
            out.push(resolved.model);
        }
    }
    return out;
}

async function tryPreferred({ prefer, payload, route, avoid, referer, request, fetchImpl, env, keys, proStatus, originCheck }) {
    if (avoid.includes(prefer)) return null;
    if (prefer.startsWith("r")) {
        const model = workerPool.modelForAlias(prefer);
        if (!model || keys.openRouter.length === 0 || (MODEL_TIERS.pro || []).includes(model)) return null;
        const res = await tryOpenRouterKeys({
            keys: keys.openRouter,
            payload,
            effectiveRoute: route,
            avoid,
            referer,
            requestSignal: request.signal,
            fetchImpl,
            allowFallback: true,
            chargePro: false,
            proStatus,
            env,
            forcedModels: [model]
        });
        if (res.ok) return streamResponse(res.body, res.status, originCheck);
        return res.aborted ? errorResponse("busy", 502, originCheck) : null;
    }
    const target = resolvePreferredAlias(prefer);
    if (!target || target.provider === "cf") return null;
    const signal = request.signal;
    let res = { ok: false };
    if (target.provider === "groq" && keys.groq.length > 0) {
        res = await tryGroqKeys(keys.groq, payload, route, signal, fetchImpl, true, target.model);
    } else if (target.provider === "gemini" && keys.gemini.length > 0) {
        res = await tryGeminiKeys(keys.gemini, payload, signal, fetchImpl, { route, hasFallback: true, onlyModel: target.model });
    } else if (target.provider === "zai" && keys.zai.length > 0) {
        res = await tryZaiKeys(keys.zai, payload, route, signal, fetchImpl, true, target.model);
    }
    if (res.ok) return streamResponse(res.body, res.status, originCheck, prefer);
    return res.aborted ? errorResponse("busy", 502, originCheck) : null;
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

    const { payload: clean, route, avoid, prefer, error } = sanitizePayload(read.body);
    if (error) {
        return errorResponse("bad_request", 400, originCheck, { message: error });
    }
    const retrySec = await checkBurstLimit(request, route, env);
    if (retrySec !== null) {
        return errorResponse("rate_limited", 429, originCheck, { headers: { "Retry-After": String(retrySec) } });
    }
    const payload = { ...clean, messages: withMeteorPrompt(clean.messages, route) };

    const groqKeys = parseGroqKeys(env);
    const openRouterKeys = parseApiKeys(env);
    const geminiKeys = parseGeminiKeys(env);
    const zaiKeys = parseZaiKeys(env);
    const hasCfAi = Boolean(env?.AI && typeof env.AI.run === "function");

    if (groqKeys.length === 0 && openRouterKeys.length === 0 && geminiKeys.length === 0 && zaiKeys.length === 0 && !hasCfAi) {
        return errorResponse("not_configured", 503, originCheck);
    }

    const proStatus = await checkProEntitlement(request, env);
    const isPro = Boolean(proStatus.active && proStatus.withinQuota);
    const referer = `${originCheck.origin || new URL(request.url).origin}/`;
    const hasDownstreamAfterOpenRouter = geminiKeys.length > 0 || zaiKeys.length > 0 || hasCfAi;
    const hasDownstreamForPro = groqKeys.length > 0 || hasDownstreamAfterOpenRouter;
    const openRouterAvoid = avoid.filter((a) => a.startsWith("r"));
    let openRouterResult = null;

    if (isPro && openRouterKeys.length > 0) {
        openRouterResult = await tryOpenRouterKeys({
            keys: openRouterKeys,
            payload,
            effectiveRoute: "pro",
            avoid: openRouterAvoid,
            referer,
            requestSignal: request.signal,
            fetchImpl,
            allowFallback: hasDownstreamForPro,
            chargePro: true,
            proStatus,
            env
        });
        if (openRouterResult.ok) return streamResponse(openRouterResult.body, openRouterResult.status, originCheck);
        if (openRouterResult.aborted) return errorResponse("busy", 502, originCheck);
        if (openRouterResult.hardStop) {
            return upstreamErrorResponse(
                openRouterResult.status,
                openRouterResult.body,
                openRouterResult.retryAfter,
                originCheck,
                openRouterResult.failedModels
            );
        }
    }

    if (!isPro && route === "agent" && prefer) {
        const preferred = await tryPreferred({
            prefer,
            payload,
            route,
            avoid: openRouterAvoid,
            referer,
            request,
            fetchImpl,
            env,
            keys: { groq: groqKeys, openRouter: openRouterKeys, gemini: geminiKeys, zai: zaiKeys, cf: hasCfAi },
            proStatus,
            originCheck
        });
        if (preferred) return preferred;
    }

    if (groqKeys.length > 0) {
        const hasGroqFallback = (!isPro && openRouterKeys.length > 0) || hasDownstreamAfterOpenRouter;
        const hasNonCfAfterGroq = (!isPro && openRouterKeys.length > 0) || geminiKeys.length > 0 || zaiKeys.length > 0;
        const groqRes = await tryGroqKeys(groqKeys, payload, route, request.signal, fetchImpl, hasGroqFallback, null, {
            avoidModels: avoidModelsFor(avoid, "groq"),
            allowSkipAll: hasNonCfAfterGroq
        });
        if (groqRes.ok) return streamResponse(groqRes.body, groqRes.status, originCheck, aliasForProviderModel("groq", groqRes.model));
        if (groqRes.aborted) return errorResponse("busy", 502, originCheck);
    }

    if (!isPro && openRouterKeys.length > 0) {
        openRouterResult = await tryOpenRouterKeys({
            keys: openRouterKeys,
            payload,
            effectiveRoute: route,
            avoid: openRouterAvoid,
            referer,
            requestSignal: request.signal,
            fetchImpl,
            allowFallback: hasDownstreamAfterOpenRouter,
            chargePro: false,
            proStatus,
            env
        });
        if (openRouterResult.ok) return streamResponse(openRouterResult.body, openRouterResult.status, originCheck);
        if (openRouterResult.aborted) return errorResponse("busy", 502, originCheck);
        if (openRouterResult.hardStop) {
            return upstreamErrorResponse(
                openRouterResult.status,
                openRouterResult.body,
                openRouterResult.retryAfter,
                originCheck,
                openRouterResult.failedModels
            );
        }
    }

    if (geminiKeys.length > 0) {
        const geminiRes = await tryGeminiKeys(geminiKeys, payload, request.signal, fetchImpl, {
            route,
            hasFallback: zaiKeys.length > 0 || hasCfAi,
            avoidModels: avoidModelsFor(avoid, "gemini"),
            allowSkipAll: zaiKeys.length > 0
        });
        if (geminiRes.ok) return streamResponse(geminiRes.body, geminiRes.status, originCheck, aliasForProviderModel("gemini", geminiRes.model));
        if (geminiRes.aborted) return errorResponse("busy", 502, originCheck);
    }

    if (zaiKeys.length > 0) {
        const zaiRes = await tryZaiKeys(zaiKeys, payload, route, request.signal, fetchImpl, hasCfAi, null, {
            avoidModels: avoidModelsFor(avoid, "zai"),
            allowSkipAll: false
        });
        if (zaiRes.ok) return streamResponse(zaiRes.body, zaiRes.status, originCheck, aliasForProviderModel("zai", zaiRes.model));
        if (zaiRes.aborted) return errorResponse("busy", 502, originCheck);
    }

    if (hasCfAi) {
        const cfRes = await tryCloudflareAi(env.AI, payload, route, request.signal);
        if (cfRes.ok) return streamResponse(cfRes.body, cfRes.status, originCheck, aliasForProviderModel("cf", cfRes.model));
    }

    if (openRouterResult && openRouterResult.status) {
        if (hasDownstreamAfterOpenRouter) {
            const safeStatus = openRouterResult.status === 429 ? 429 : 503;
            const safeCode = safeStatus === 429 ? classifyUpstream(429, openRouterResult.body) : "busy";
            return errorResponse(safeCode, safeStatus, originCheck);
        }
        return upstreamErrorResponse(
            openRouterResult.status,
            openRouterResult.body,
            openRouterResult.retryAfter,
            originCheck,
            openRouterResult.failedModels
        );
    }

    return errorResponse("busy", 502, originCheck);
}
