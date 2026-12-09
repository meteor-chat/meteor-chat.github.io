export async function parseAgentStream(body, { onText, onThinking, onToolDelta, signal } = {}) {
    const reader = body.getReader();
    const onAbort = () => reader.cancel().catch(() => {});
    if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    let finishReason = null;
    let usage = null;
    let route = null;
    const toolMap = new Map();
    const idToIndex = new Map();

    const pushToolDelta = (deltaCalls) => {
        for (const tc of deltaCalls) {
            if (!tc || typeof tc !== "object") continue;
            let idx;
            if (Number.isInteger(tc.index)) {
                idx = tc.index;
            } else if (typeof tc.id === "string" && tc.id) {
                if (!idToIndex.has(tc.id)) idToIndex.set(tc.id, Math.max(toolMap.size, idToIndex.size));
                idx = idToIndex.get(tc.id);
            } else {
                idx = Math.max(0, toolMap.size - 1);
            }
            if (typeof tc.id === "string" && tc.id && !idToIndex.has(tc.id)) {
                idToIndex.set(tc.id, idx);
            }
            if (!toolMap.has(idx)) {
                toolMap.set(idx, {
                    index: idx,
                    id: tc.id || `call_${idx + 1}`,
                    type: "function",
                    function: { name: "", arguments: "" }
                });
            }
            const entry = toolMap.get(idx);
            if (typeof tc.id === "string" && tc.id) entry.id = tc.id;
            if (tc.function && typeof tc.function === "object") {
                if (typeof tc.function.name === "string" && tc.function.name) {
                    entry.function.name += tc.function.name;
                }
                if (typeof tc.function.arguments === "string" && tc.function.arguments) {
                    entry.function.arguments += tc.function.arguments;
                }
                if (typeof tc.function.sig === "string" && tc.function.sig) {
                    entry.function.sig = tc.function.sig;
                }
            }
        }
        if (onToolDelta) onToolDelta([...toolMap.values()]);
    };

    const handleLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) return;
        let data = trimmed;
        if (trimmed.startsWith("data:")) data = trimmed.slice(5).trim();
        else if (!trimmed.startsWith("{")) return;
        if (!data || data === "[DONE]") return;
        let parsed;
        try {
            parsed = JSON.parse(data);
        } catch {
            return;
        }
        if (!parsed || typeof parsed !== "object") return;
        if (parsed.error) {
            const err = new Error(parsed.error.message || "Gagal memproses permintaan agen.");
            err.code = parsed.error.code || "busy";
            throw err;
        }
        if (!route && typeof parsed.route === "string" && parsed.route) route = parsed.route;
        if (parsed.meteor?.thinking && onThinking) {
            onThinking(parsed.meteor.thinking);
        }
        const choice = parsed.choices?.[0];
        if (choice?.delta?.content) {
            text += choice.delta.content;
            if (onText) onText(text);
        }
        if (Array.isArray(choice?.delta?.tool_calls) && choice.delta.tool_calls.length > 0) {
            pushToolDelta(choice.delta.tool_calls);
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (parsed.usage) usage = parsed.usage;
    };

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop();
            for (const line of lines) handleLine(line);
        }
        if (signal?.aborted) {
            const err = new Error("Dibatalkan oleh pengguna.");
            err.name = "AbortError";
            throw err;
        }
        if (buffer.trim()) handleLine(buffer);
    } finally {
        if (signal) signal.removeEventListener("abort", onAbort);
    }

    const toolCalls = [...toolMap.values()].sort((a, b) => a.index - b.index).map(({ id, type, function: fn }) => ({
        id,
        type,
        function: fn
    }));

    return { text, toolCalls, finishReason, usage, route };
}
