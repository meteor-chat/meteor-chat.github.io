import {
    KEY_COOLDOWN,
    computeRetryCooldown,
    fetchWithHeaderTimeout,
    getOrderedActiveKeys,
    isHealthCooling,
    markKeyFailed,
    markKeyHealthy,
    scopedHealthKey
} from "./proxy-keys.js";
import { stripProviderSignatures } from "./proxy-payload.js";
import { selectCandidateModels } from "./provider-alias.js";

const ZAI_URL = "https://api.z.ai/api/paas/v4/chat/completions";
export const ZAI_MODELS = Object.freeze(["glm-4.7-flash", "glm-4.5-flash"]);

function clampZaiTemperature(value) {
    const num = Number(value ?? 0.6);
    if (!Number.isFinite(num)) return 0.6;
    return Math.min(1, Math.max(0.01, num));
}

function buildZaiBody(payload, model, route) {
    const clean = stripProviderSignatures(payload);
    const thinkingEnabled = Boolean(clean.reasoning) && route !== "micro" && route !== "summary";
    const body = {
        model,
        messages: clean.messages,
        stream: clean.stream,
        max_tokens: clean.max_tokens,
        temperature: clampZaiTemperature(clean.temperature),
        thinking: { type: thinkingEnabled ? "enabled" : "disabled" }
    };
    if (Array.isArray(clean.tools) && clean.tools.length > 0) {
        body.tools = clean.tools;
        if (clean.tool_choice) body.tool_choice = clean.tool_choice;
    }
    return body;
}

function isZaiConcurrencyError(status, errText) {
    return status === 429 || /\b1302\b/.test(errText);
}

export async function tryZaiKeys(keys, payload, route, requestSignal, fetchImpl, hasFallback = false, onlyModel = null, options = {}) {
    if (!Array.isArray(keys) || keys.length === 0) return { ok: false };

    const { avoidModels = [], allowSkipAll = false } = options || {};
    const now = Date.now();
    const orderedKeys = getOrderedActiveKeys(keys, now, "zai");
    const models = selectCandidateModels(ZAI_MODELS, onlyModel, avoidModels, allowSkipAll);
    if (models.length === 0) return { ok: false };
    const requester = hasFallback ? fetchWithHeaderTimeout : (fn, url, init) => fn(url, init);
    const maxAttempts = hasFallback ? 2 : orderedKeys.length * models.length;
    let attempts = 0;

    for (const key of orderedKeys) {
        const keyHealthId = scopedHealthKey("zai", key);
        if (isHealthCooling(keyHealthId, now)) continue;
        for (const model of models) {
            if (requestSignal?.aborted) return { ok: false, aborted: true };
            const modelHealthId = scopedHealthKey("zai", key, model);
            if (isHealthCooling(modelHealthId, now)) continue;
            if (attempts >= maxAttempts) return { ok: false };
            attempts++;

            let upstream;
            try {
                upstream = await requester(fetchImpl, ZAI_URL, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${key}`
                    },
                    body: JSON.stringify(buildZaiBody(payload, model, route)),
                    signal: requestSignal
                });
            } catch {
                if (requestSignal?.aborted) return { ok: false, aborted: true };
                markKeyFailed(modelHealthId, KEY_COOLDOWN.rate);
                continue;
            }

            if (upstream.ok) {
                markKeyHealthy(keyHealthId);
                markKeyHealthy(modelHealthId);
                return { ok: true, body: upstream.body, status: upstream.status, model };
            }

            const errText = await upstream.text().catch(() => "");
            const retryAfter = upstream.headers?.get?.("Retry-After") || null;
            if (upstream.status === 401 || upstream.status === 402 || upstream.status === 403) {
                markKeyFailed(keyHealthId, KEY_COOLDOWN.auth);
                break;
            }
            const cd = isZaiConcurrencyError(upstream.status, errText)
                ? computeRetryCooldown(429, retryAfter, errText)
                : KEY_COOLDOWN.rate;
            markKeyFailed(modelHealthId, cd);
        }
    }

    return { ok: false };
}
