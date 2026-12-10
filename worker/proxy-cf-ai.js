import { KEY_COOLDOWN, isHealthCooling, markKeyFailed, markKeyHealthy } from "./proxy-keys.js";
import { stripProviderSignatures } from "./proxy-payload.js";

export const CF_AI_MODELS = Object.freeze({
    heavy: Object.freeze(["@cf/openai/gpt-oss-120b", "@cf/google/gemma-4-26b-a4b-it"]),
    fast: Object.freeze(["@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"])
});

const QUOTA_HEALTH_KEY = "cf-ai:quota";
const QUOTA_ERROR_PATTERN = /quota|neuron|daily|limit|3036|3040|429/i;

function normalizeDelta(choice) {
    const delta = {};
    const content = choice?.delta?.content ?? choice?.message?.content ?? choice?.text ?? "";
    const reasoning = choice?.delta?.reasoning ?? choice?.delta?.reasoning_content ?? "";
    const toolCalls = choice?.delta?.tool_calls;
    if (typeof reasoning === "string" && reasoning) delta.reasoning = reasoning;
    if (typeof content === "string" && content) delta.content = content;
    if (Array.isArray(toolCalls) && toolCalls.length > 0) delta.tool_calls = toolCalls;
    return delta;
}

export function transformWorkersAiSseToOpenAI(upstreamBody) {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";
    let sentDone = false;

    const emitOpenAIChunk = (controller, chunkObj) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunkObj)}\n\n`));
    };

    const handleLine = (controller, rawLine) => {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith(":")) return;
        let payload = trimmed;
        if (trimmed.startsWith("data:")) payload = trimmed.slice(5).trim();
        else if (!trimmed.startsWith("{")) return;
        if (!payload) return;
        if (payload === "[DONE]") {
            if (!sentDone) {
                sentDone = true;
                controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            }
            return;
        }
        let parsed;
        try {
            parsed = JSON.parse(payload);
        } catch {
            return;
        }
        if (!parsed || typeof parsed !== "object") return;
        if (parsed.error) {
            emitOpenAIChunk(controller, { error: parsed.error });
            return;
        }
        if (Array.isArray(parsed.choices) && parsed.choices.length > 0) {
            const choice = parsed.choices[0];
            const delta = normalizeDelta(choice);
            const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
            if (Object.keys(delta).length > 0 || finishReason || parsed.usage) {
                const out = { choices: [{ delta, finish_reason: finishReason }] };
                if (parsed.usage) out.usage = parsed.usage;
                emitOpenAIChunk(controller, out);
            }
            return;
        }
        if (typeof parsed.response === "string" || Array.isArray(parsed.tool_calls) || parsed.usage) {
            const delta = {};
            if (typeof parsed.response === "string" && parsed.response) delta.content = parsed.response;
            if (Array.isArray(parsed.tool_calls) && parsed.tool_calls.length > 0) {
                delta.tool_calls = parsed.tool_calls.map((tc, idx) => ({
                    index: idx,
                    id: tc.id || `call_${idx + 1}`,
                    type: "function",
                    function: {
                        name: tc.name || tc.function?.name || "tool",
                        arguments: typeof tc.arguments === "string"
                            ? tc.arguments
                            : JSON.stringify(tc.arguments || tc.function?.arguments || {})
                    }
                }));
            }
            const finish = Array.isArray(parsed.tool_calls) && parsed.tool_calls.length > 0 ? "tool_calls" : null;
            const out = { choices: [{ delta, finish_reason: finish }] };
            if (parsed.usage) out.usage = parsed.usage;
            emitOpenAIChunk(controller, out);
        }
    };

    return new ReadableStream({
        async start(controller) {
            const reader = upstreamBody.getReader();
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split("\n");
                    buffer = lines.pop();
                    for (const line of lines) handleLine(controller, line);
                }
                buffer += decoder.decode();
                if (buffer.trim()) handleLine(controller, buffer);
                if (!sentDone) {
                    sentDone = true;
                    controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                }
                controller.close();
            } catch (err) {
                controller.error(err);
            }
        }
    });
}

function wrapSingleResponseStream(result) {
    const encoder = new TextEncoder();
    const text = typeof result?.response === "string" ? result.response : "";
    const toolCalls = Array.isArray(result?.tool_calls) && result.tool_calls.length > 0
        ? result.tool_calls.map((tc, idx) => ({
            index: idx,
            id: tc.id || `call_${idx + 1}`,
            type: "function",
            function: {
                name: tc.name || tc.function?.name || "tool",
                arguments: typeof tc.arguments === "string"
                    ? tc.arguments
                    : JSON.stringify(tc.arguments || tc.function?.arguments || {})
            }
        }))
        : null;
    return new ReadableStream({
        start(controller) {
            const delta = {};
            if (text) delta.content = text;
            if (toolCalls) delta.tool_calls = toolCalls;
            const chunk = { choices: [{ delta, finish_reason: toolCalls ? "tool_calls" : "stop" }] };
            if (result?.usage) chunk.usage = result.usage;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
}

function toWorkersAiTools(tools) {
    if (!Array.isArray(tools) || tools.length === 0) return null;
    return tools.map((t) => ({
        name: t.function.name,
        description: t.function.description || "",
        parameters: t.function.parameters || { type: "object", properties: {} }
    }));
}

export async function tryCloudflareAi(aiBinding, payload, route, requestSignal, onlyModel = null) {
    if (!aiBinding || typeof aiBinding.run !== "function") return { ok: false };
    const now = Date.now();
    if (isHealthCooling(QUOTA_HEALTH_KEY, now)) return { ok: false };

    const clean = stripProviderSignatures(payload);
    const cfTools = toWorkersAiTools(clean.tools);
    const models = onlyModel ? [onlyModel] : route === "heavy" || route === "agent" ? CF_AI_MODELS.heavy : CF_AI_MODELS.fast;
    for (const model of models) {
        if (requestSignal?.aborted) return { ok: false, aborted: true };
        const modelHealthId = `cf-ai:${model}`;
        if (isHealthCooling(modelHealthId, now)) continue;

        try {
            const input = {
                messages: clean.messages,
                stream: true,
                max_tokens: clean.max_tokens,
                temperature: clean.temperature,
                top_p: clean.top_p
            };
            if (cfTools) input.tools = cfTools;
            const result = await aiBinding.run(model, input);
            markKeyHealthy(QUOTA_HEALTH_KEY);
            markKeyHealthy(modelHealthId);
            if (typeof result?.getReader === "function") {
                return { ok: true, body: transformWorkersAiSseToOpenAI(result), status: 200, model };
            }
            if (result && (typeof result.response === "string" || Array.isArray(result.tool_calls))) {
                return { ok: true, body: wrapSingleResponseStream(result), status: 200, model };
            }
            markKeyFailed(modelHealthId, KEY_COOLDOWN.rate);
        } catch (err) {
            if (requestSignal?.aborted) return { ok: false, aborted: true };
            const msg = typeof err?.message === "string" ? err.message : "";
            if (QUOTA_ERROR_PATTERN.test(msg)) {
                markKeyFailed(QUOTA_HEALTH_KEY, KEY_COOLDOWN.daily);
                break;
            }
            markKeyFailed(modelHealthId, KEY_COOLDOWN.rate);
        }
    }

    return { ok: false };
}
