import { streamError } from "./api-errors.js";

function abortReason(signal) {
    const reason = signal.reason;
    if (reason instanceof Error) return reason;
    const err = new Error("AbortError");
    err.name = "AbortError";
    return err;
}

export async function parseStream(body, onChunk, onActivity, onThinking, signal = null) {
    const reader = body.getReader();
    const onAbort = () => reader.cancel().catch(() => {});
    if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
    }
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
        if (signal?.aborted) throw abortReason(signal);
        if (buffer.trim()) handleLine(buffer);
    } catch (err) {
        reader.cancel().catch(() => {});
        const failure = signal?.aborted ? abortReason(signal) : err;
        if (failure && typeof failure === "object" && route && !failure.route) failure.route = route;
        throw failure;
    } finally {
        if (signal) signal.removeEventListener("abort", onAbort);
    }
    return { usage, finishReason, route, thinkingChars };
}
