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

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MAX_CHARS = 18000;

export const GROQ_MODELS = Object.freeze({
    heavy: Object.freeze(["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]),
    fast: Object.freeze(["qwen/qwen3.8-27b", "openai/gpt-oss-20b"])
});

function totalMessageChars(messages) {
    let total = 0;
    for (const msg of messages) {
        total += typeof msg?.content === "string" ? msg.content.length : 0;
    }
    return total;
}

function groqReasoningEffort(payload, route) {
    if (route === "heavy" || payload.reasoning?.max_tokens || payload.reasoning?.effort === "high") {
        return "high";
    }
    if (payload.reasoning?.effort === "medium") return "medium";
    return "low";
}

function buildGroqBody(payload, model, route) {
    const body = {
        model,
        messages: payload.messages,
        stream: payload.stream,
        max_completion_tokens: payload.max_tokens,
        temperature: payload.temperature,
        top_p: payload.top_p
    };
    if (payload.stream_options) {
        body.stream_options = payload.stream_options;
    }
    if (model.startsWith("openai/gpt-oss-")) {
        body.include_reasoning = true;
        body.reasoning_effort = groqReasoningEffort(payload, route);
    } else if (model.startsWith("qwen/")) {
        body.reasoning_format = "parsed";
        if (route === "micro" || route === "summary" || !payload.reasoning) {
            body.reasoning_effort = "none";
        } else {
            body.reasoning_effort = groqReasoningEffort(payload, route);
        }
    }
    return body;
}

export async function tryGroqKeys(keys, payload, route, requestSignal, fetchImpl, hasFallback = false) {
    if (!Array.isArray(keys) || keys.length === 0) return { ok: false };
    if (totalMessageChars(payload.messages) > GROQ_MAX_CHARS) {
        return { ok: false, skipped: true };
    }

    const now = Date.now();
    const models = route === "heavy" ? GROQ_MODELS.heavy : GROQ_MODELS.fast;
    const orderedKeys = getOrderedActiveKeys(keys, now, "groq");
    const requester = hasFallback ? fetchWithHeaderTimeout : (fn, url, init) => fn(url, init);
    const maxAttempts = hasFallback ? 2 : orderedKeys.length * models.length;
    let attempts = 0;

    for (const key of orderedKeys) {
        const keyHealthId = scopedHealthKey("groq", key);
        if (isHealthCooling(keyHealthId, now)) continue;
        for (const model of models) {
            if (requestSignal?.aborted) return { ok: false, aborted: true };
            const modelHealthId = scopedHealthKey("groq", key, model);
            if (isHealthCooling(modelHealthId, now)) continue;
            if (attempts >= maxAttempts) return { ok: false };
            attempts++;

            let upstream;
            try {
                upstream = await requester(fetchImpl, GROQ_URL, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${key}`
                    },
                    body: JSON.stringify(buildGroqBody(payload, model, route)),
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
                return { ok: true, body: upstream.body, status: upstream.status };
            }

            const errText = await upstream.text().catch(() => "");
            const retryAfter = upstream.headers?.get?.("Retry-After") || null;
            if (upstream.status === 401 || upstream.status === 402 || upstream.status === 403) {
                markKeyFailed(keyHealthId, KEY_COOLDOWN.auth);
                break;
            }
            markKeyFailed(modelHealthId, computeRetryCooldown(upstream.status, retryAfter, errText));
        }
    }

    return { ok: false };
}
