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
import { selectCandidateModels } from "./provider-alias.js";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_MODEL = "gemini-2.5-flash";

export const GEMINI_MODELS = Object.freeze({
    heavy: Object.freeze(["gemma-4-31b-it", "gemini-2.5-flash", "gemma-4-26b-a4b-it"]),
    fast: Object.freeze(["gemma-4-26b-a4b-it", "gemma-4-31b-it", "gemini-2.5-flash"])
});

function gemmaThinkingLevel(route) {
    if (route === "heavy" || route === "agent") return "HIGH";
    if (route === "micro" || route === "summary") return "MINIMAL";
    return "LOW";
}

function safeJsonParse(raw) {
    if (raw && typeof raw === "object") return raw;
    try {
        const parsed = JSON.parse(String(raw || "{}"));
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return {};
    }
}

function sanitizeSchemaNode(node) {
    if (!node || typeof node !== "object") return undefined;
    if (Array.isArray(node)) return node.map(sanitizeSchemaNode).filter((v) => v !== undefined);
    const out = {};
    for (const [k, v] of Object.entries(node)) {
        if (k === "$schema" || k === "additionalProperties") continue;
        if (k === "type" && typeof v === "string") {
            out.type = v.toUpperCase();
        } else if (k === "properties" && v && typeof v === "object") {
            const props = {};
            for (const [pk, pv] of Object.entries(v)) {
                const cleanProp = sanitizeSchemaNode(pv);
                if (cleanProp) props[pk] = cleanProp;
            }
            out.properties = props;
        } else {
            out[k] = typeof v === "object" && v !== null ? sanitizeSchemaNode(v) : v;
        }
    }
    if (out.type === "OBJECT" && !out.properties) {
        out.properties = {};
    }
    return out;
}

function lookupToolName(messages, toolCallId) {
    for (const m of messages) {
        if (m.role !== "assistant" || !Array.isArray(m.tool_calls)) continue;
        for (const tc of m.tool_calls) {
            if (tc.id === toolCallId) return tc.function?.name || "tool";
        }
    }
    return "tool";
}

function buildVertexBody(payload, model = GEMINI_MODEL, route = "standard") {
    const systemParts = [];
    const contents = [];
    for (let i = 0; i < payload.messages.length; i++) {
        const msg = payload.messages[i];
        if (msg.role === "system") {
            systemParts.push({ text: msg.content });
            continue;
        }
        if (msg.role === "tool") {
            const parts = [];
            let j = i;
            while (j < payload.messages.length && payload.messages[j].role === "tool") {
                const toolMsg = payload.messages[j];
                parts.push({
                    functionResponse: {
                        name: toolMsg.name || lookupToolName(payload.messages, toolMsg.tool_call_id),
                        response: { output: toolMsg.content }
                    }
                });
                j++;
            }
            i = j - 1;
            contents.push({ role: "function", parts });
            continue;
        }
        if (msg.role === "assistant" && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
            const parts = [];
            if (typeof msg.content === "string" && msg.content) {
                parts.push({ text: msg.content });
            }
            for (const tc of msg.tool_calls) {
                const part = {
                    functionCall: {
                        name: tc.function.name,
                        args: safeJsonParse(tc.function.arguments)
                    }
                };
                if (tc.function.sig) part.thoughtSignature = tc.function.sig;
                parts.push(part);
            }
            contents.push({ role: "model", parts });
            continue;
        }
        contents.push({
            role: msg.role === "assistant" ? "model" : "user",
            parts: [{ text: msg.content || "" }]
        });
    }
    const generationConfig = {
        maxOutputTokens: payload.max_tokens,
        temperature: payload.temperature,
        topP: payload.top_p
    };
    const hasTools = Array.isArray(payload.tools) && payload.tools.length > 0;
    if (model.startsWith("gemma-4-") && !hasTools) {
        generationConfig.thinkingConfig = {
            includeThoughts: true,
            thinkingLevel: gemmaThinkingLevel(route)
        };
    }
    const body = { contents, generationConfig };
    if (systemParts.length > 0) {
        body.systemInstruction = { parts: systemParts };
    }
    if (Array.isArray(payload.tools) && payload.tools.length > 0) {
        body.tools = [
            {
                functionDeclarations: payload.tools.map((t) => {
                    const decl = {
                        name: t.function.name,
                        description: t.function.description || ""
                    };
                    if (t.function.parameters) {
                        decl.parameters = sanitizeSchemaNode(t.function.parameters);
                    }
                    return decl;
                })
            }
        ];
        if (payload.tool_choice === "none") {
            body.toolConfig = { functionCallingConfig: { mode: "NONE" } };
        } else if (payload.tool_choice === "required") {
            body.toolConfig = { functionCallingConfig: { mode: "ANY" } };
        } else if (payload.tool_choice && typeof payload.tool_choice === "object") {
            body.toolConfig = {
                functionCallingConfig: {
                    mode: "ANY",
                    allowedFunctionNames: [payload.tool_choice.function.name]
                }
            };
        }
    }
    return body;
}

function transformGeminiSseToOpenAI(upstreamBody) {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";
    let callCounter = 0;
    let sawToolCall = false;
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
                if (parsed?.error) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: parsed.error })}\n\n`));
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
                const fnParts = parts.filter((p) => p.functionCall && typeof p.functionCall.name === "string");
                const toolCalls = [];
                for (const p of fnParts) {
                    const index = callCounter;
                    callCounter += 1;
                    const fnObj = {
                        name: p.functionCall.name,
                        arguments: JSON.stringify(p.functionCall.args || {})
                    };
                    if (typeof p.thoughtSignature === "string" && p.thoughtSignature) {
                        fnObj.sig = p.thoughtSignature;
                    }
                    toolCalls.push({
                        index,
                        id: `call_${callCounter}`,
                        type: "function",
                        function: fnObj
                    });
                }
                if (toolCalls.length > 0) sawToolCall = true;
                let finish = null;
                if (cand?.finishReason === "STOP") finish = sawToolCall ? "tool_calls" : "stop";
                else if (cand?.finishReason === "MAX_TOKENS") finish = "length";

                if (thoughtText || text || toolCalls.length > 0 || finish) {
                    const delta = {};
                    if (thoughtText) delta.reasoning = thoughtText;
                    if (text) delta.content = text;
                    if (toolCalls.length > 0) delta.tool_calls = toolCalls;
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
    const { route = "standard", hasFallback = false, onlyModel = null, avoidModels = [], allowSkipAll = false } = options;
    const now = Date.now();
    const active = getOrderedActiveKeys(keys, now, "gemini");
    const baseModels = route === "heavy" || route === "agent" ? GEMINI_MODELS.heavy : GEMINI_MODELS.fast;
    const models = selectCandidateModels(baseModels, onlyModel, avoidModels, allowSkipAll);
    if (models.length === 0) return { ok: false };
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
                    return { ok: true, body: transformGeminiSseToOpenAI(upstream.body), status: upstream.status, model };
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
