import { KEY_COOLDOWN, isHealthCooling, markKeyFailed, markKeyHealthy } from "./proxy-keys.js";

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
    if (typeof reasoning === "string" && reasoning) delta.reasoning = reasoning;
    if (typeof content === "string" && content) delta.content = content;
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
        if (typeof parsed.response === "string" || parsed.usage) {
            const delta = typeof parsed.response === "string" && parsed.response ? { content: parsed.response } : {};
            const out = { choices: [{ delta, finish_reason: null }] };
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
    return new ReadableStream({
        start(controller) {
            const chunk = { choices: [{ delta: text ? { content: text } : {}, finish_reason: "stop" }] };
            if (result?.usage) chunk.usage = result.usage;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
}

export async function tryCloudflareAi(aiBinding, payload, route, requestSignal) {
    if (!aiBinding || typeof aiBinding.run !== "function") return { ok: false };
    const now = Date.now();
    if (isHealthCooling(QUOTA_HEALTH_KEY, now)) return { ok: false };

    const models = route === "heavy" ? CF_AI_MODELS.heavy : CF_AI_MODELS.fast;
    for (const model of models) {
        if (requestSignal?.aborted) return { ok: false, aborted: true };
        const modelHealthId = `cf-ai:${model}`;
        if (isHealthCooling(modelHealthId, now)) continue;

        try {
            const result = await aiBinding.run(model, {
                messages: payload.messages,
                stream: true,
                max_tokens: payload.max_tokens,
                temperature: payload.temperature,
                top_p: payload.top_p
            });
            markKeyHealthy(QUOTA_HEALTH_KEY);
            markKeyHealthy(modelHealthId);
            if (typeof result?.getReader === "function") {
                return { ok: true, body: transformWorkersAiSseToOpenAI(result), status: 200 };
            }
            if (result && typeof result.response === "string") {
                return { ok: true, body: wrapSingleResponseStream(result), status: 200 };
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
