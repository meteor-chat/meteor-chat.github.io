import { KEY_COOLDOWN, getOrderedActiveKeys, markKeyFailed, markKeyHealthy } from "./proxy-keys.js";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
export const GEMINI_MODEL = "gemini-2.5-flash";

function buildVertexBody(payload) {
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
    const body = {
        contents,
        generationConfig: {
            maxOutputTokens: payload.max_tokens,
            temperature: payload.temperature,
            topP: payload.top_p
        }
    };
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
                const text = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
                const finish = cand?.finishReason === "STOP" ? "stop" : cand?.finishReason === "MAX_TOKENS" ? "length" : null;
                if (text || finish) {
                    const chunk = {
                        model: GEMINI_MODEL,
                        choices: [{ delta: text ? { content: text } : {}, finish_reason: finish }]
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

export async function tryGeminiKeys(keys, payload, requestSignal, fetchImpl) {
    const active = getOrderedActiveKeys(keys, Date.now());
    const bodyStr = JSON.stringify(buildVertexBody(payload));
    const url = `${GEMINI_BASE_URL}/${GEMINI_MODEL}:streamGenerateContent?alt=sse`;
    for (const key of active) {
        try {
            const upstream = await fetchImpl(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": key
                },
                body: bodyStr,
                signal: requestSignal
            });
            if (upstream.ok) {
                markKeyHealthy(key);
                return { ok: true, body: transformGeminiSseToOpenAI(upstream.body), status: upstream.status };
            }
            const cd = upstream.status === 401 || upstream.status === 403 ? KEY_COOLDOWN.auth : KEY_COOLDOWN.rate;
            markKeyFailed(key, cd);
        } catch {
            markKeyFailed(key, KEY_COOLDOWN.rate);
        }
    }
    return { ok: false };
}
