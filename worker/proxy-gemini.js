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

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_MODEL = "gemini-2.5-flash";

export const GEMINI_MODELS = Object.freeze({
    heavy: Object.freeze(["gemma-4-31b-it", "gemini-2.5-flash", "gemma-4-26b-a4b-it"]),
    fast: Object.freeze(["gemma-4-26b-a4b-it", "gemma-4-31b-it", "gemini-2.5-flash"])
});

function gemmaThinkingLevel(route) {
    if (route === "heavy") return "HIGH";
    if (route === "micro" || route === "summary") return "MINIMAL";
    return "LOW";
}

function buildVertexBody(payload, model = GEMINI_MODEL, route = "standard") {
    const systemParts = [];
    const contents = [];
    for (const msg of payload.messages) {
        if (msg.role === "system") {
            systemParts.push({ text: msg.content });
        } else {
            contents.push({
                role: msg.role === "assistant" ? "model" : "user",
                parts: [{ text: msg.content }]
            });
        }
    }
    const generationConfig = {
        maxOutputTokens: payload.max_tokens,
        temperature: payload.temperature,
        topP: payload.top_p
    };
    if (model.startsWith("gemma-4-")) {
        generationConfig.thinkingConfig = {
            includeThoughts: true,
            thinkingLevel: gemmaThinkingLevel(route)
        };
    }
    const body = { contents, generationConfig };
    if (systemParts.length > 0) {
        body.systemInstruction = { parts: systemParts };
    }
    return body;
}

function transformGeminiSseToOpenAI(upstreamBody) {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";
    return new ReadableStream({
        async start(controller) {
            const reader = upstreamBody.getReader();
            const emitLine = (line) => {
                const trimmed = line.trim();
                if (!trimmed.startsWith("data:")) return;
                const jsonStr = trimmed.slice(5).trim();
                if (!jsonStr || jsonStr === "[DONE]") return;
                let parsed;
                try {
                    parsed = JSON.parse(jsonStr);
                } catch {
                    return;
                }
                const cand = parsed.candidates?.[0];
                const parts = cand?.content?.parts || [];
                const thoughtText = parts
                    .filter((p) => p.thought && typeof p.text === "string")
                    .map((p) => p.text)
                    .join("");
                const text = parts
                    .filter((p) => !p.thought && typeof p.text === "string")
                    .map((p) => p.text)
                    .join("");
                const finish = cand?.finishReason === "STOP" ? "stop" : cand?.finishReason === "MAX_TOKENS" ? "length" : null;
                if (thoughtText || text || finish) {
                    const delta = {};
                    if (thoughtText) delta.reasoning = thoughtText;
                    if (text) delta.content = text;
                    const chunk = {
                        choices: [{ delta, finish_reason: finish }]
                    };
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
                }
            };
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split("\n");
                    buffer = lines.pop();
                    for (const line of lines) emitLine(line);
                }
                if (buffer.trim()) emitLine(buffer);
                controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                controller.close();
            } catch (err) {
                controller.error(err);
            }
        }
    });
}

export async function tryGeminiKeys(keys, payload, requestSignal, fetchImpl, options = {}) {
    if (!Array.isArray(keys) || keys.length === 0) return { ok: false };
    const { route = "standard", hasFallback = false } = options;
    const now = Date.now();
    const active = getOrderedActiveKeys(keys, now, "gemini");
    const models = route === "heavy" ? GEMINI_MODELS.heavy : GEMINI_MODELS.fast;
    const requester = hasFallback ? fetchWithHeaderTimeout : (fn, url, init) => fn(url, init);
    const maxAttempts = hasFallback ? 3 : active.length * models.length;
    let attempts = 0;

    for (const key of active) {
        const keyHealthId = scopedHealthKey("gemini", key);
        if (isHealthCooling(keyHealthId, now)) continue;
        for (const model of models) {
            if (requestSignal?.aborted) return { ok: false, aborted: true };
            const modelHealthId = scopedHealthKey("gemini", key, model);
            if (isHealthCooling(modelHealthId, now)) continue;
            if (attempts >= maxAttempts) return { ok: false };
            attempts++;

            const url = `${GEMINI_BASE_URL}/${model}:streamGenerateContent?alt=sse`;
            const bodyStr = JSON.stringify(buildVertexBody(payload, model, route));
            try {
                const upstream = await requester(fetchImpl, url, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-goog-api-key": key
                    },
                    body: bodyStr,
                    signal: requestSignal
                });
                if (upstream.ok) {
                    markKeyHealthy(keyHealthId);
                    markKeyHealthy(modelHealthId);
                    return { ok: true, body: transformGeminiSseToOpenAI(upstream.body), status: upstream.status };
                }
                if (upstream.status === 401 || upstream.status === 403) {
                    markKeyFailed(keyHealthId, KEY_COOLDOWN.auth);
                    break;
                }
                const errText = await upstream.text().catch(() => "");
                const retryAfter = upstream.headers?.get?.("Retry-After") || null;
                markKeyFailed(modelHealthId, computeRetryCooldown(upstream.status, retryAfter, errText));
            } catch {
                if (requestSignal?.aborted) return { ok: false, aborted: true };
                markKeyFailed(modelHealthId, KEY_COOLDOWN.rate);
            }
        }
    }
    return { ok: false };
}
