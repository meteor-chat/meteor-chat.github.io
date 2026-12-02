import { streamError } from "./api-errors.js";

export async function parseStream(body, onChunk, onActivity, onThinking) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let usage = null;
    let finishReason = null;
    let route = null;
    let thinkingChars = 0;
    let rawReasoningChars = 0;

    function reportThinking(chars, stage) {
        if (chars <= thinkingChars) return;
        thinkingChars = chars;
        if (onThinking) onThinking(chars, stage, route);
    }

    function handleLine(line) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) return;
        let data = trimmed;
        if (trimmed.startsWith("data:")) data = trimmed.slice(5).trim();
        else if (!trimmed.startsWith("{")) return;
        if (!data || data === "[DONE]") return;
        let parsed = null;
        try {
            parsed = JSON.parse(data);
        } catch {
            return;
        }
        if (!parsed || typeof parsed !== "object") return;
        if (parsed.error) throw streamError(parsed.error.code);
        if (typeof parsed.route === "string" && !route) route = parsed.route;
        const thinking = parsed.meteor?.thinking;
        if (thinking && Number.isFinite(thinking.chars)) {
            reportThinking(thinking.chars, typeof thinking.stage === "string" ? thinking.stage : null);
            return;
        }
        const choice = parsed.choices?.[0];
        const delta = choice?.delta?.content || choice?.message?.content || choice?.text || "";
        if (delta) onChunk(delta);
        const reasoningDelta = choice?.delta?.reasoning || choice?.delta?.reasoning_content || "";
        if (typeof reasoningDelta === "string" && reasoningDelta) {
            rawReasoningChars += reasoningDelta.length;
            reportThinking(rawReasoningChars, null);
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (parsed.usage) usage = parsed.usage;
    }

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (onActivity) onActivity();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop();
            for (const line of lines) handleLine(line);
        }
        if (buffer.trim()) handleLine(buffer);
    } catch (err) {
        reader.cancel().catch(() => {});
        if (err && typeof err === "object" && route && !err.route) err.route = route;
        throw err;
    }
    return { usage, finishReason, route, thinkingChars };
}
