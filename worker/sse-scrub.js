import { classifyUpstream, ERROR_TEXT } from "./error-map.js";
import { createStageTracker } from "./thinking-stage.js";
import { createThinkFilter } from "./think-filter.js";

const THINKING_STEP_CHARS = 1500;

function reasoningText(delta) {
    if (!delta || typeof delta !== "object") return "";
    if (typeof delta.reasoning === "string" && delta.reasoning) return delta.reasoning;
    if (typeof delta.reasoning_content === "string" && delta.reasoning_content) return delta.reasoning_content;
    if (Array.isArray(delta.reasoning_details)) {
        return delta.reasoning_details
            .map((d) => (d && typeof d === "object" ? d.text || d.summary || "" : ""))
            .filter((t) => typeof t === "string")
            .join("");
    }
    return "";
}

function contentText(choice) {
    const value = choice?.delta?.content ?? choice?.message?.content ?? choice?.text ?? "";
    return typeof value === "string" ? value : "";
}

function cleanUsage(usage) {
    if (!usage || typeof usage !== "object") return null;
    const num = (v) => (Number.isFinite(v) ? v : 0);
    return {
        prompt_tokens: num(usage.prompt_tokens),
        completion_tokens: num(usage.completion_tokens),
        total_tokens: num(usage.total_tokens),
        completion_tokens_details: { reasoning_tokens: num(usage.completion_tokens_details?.reasoning_tokens) }
    };
}

function streamErrorCode(error) {
    const status = Number(error?.code) || Number(error?.status) || 500;
    return classifyUpstream(status, typeof error?.message === "string" ? error.message : "");
}

export function createSseScrubber({ aliasFor = () => null } = {}) {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    const filter = createThinkFilter();
    const tracker = createStageTracker();
    let buffer = "";
    let route = null;
    let lastStage = null;
    let lastChars = 0;

    const send = (controller, text) => controller.enqueue(encoder.encode(text));
    const sendData = (controller, obj) => send(controller, `data: ${JSON.stringify(obj)}\n\n`);

    const thinkingEvent = () => {
        const event = { meteor: { thinking: { chars: lastChars, stage: lastStage } } };
        if (route) event.route = route;
        return event;
    };

    const noteThinking = (controller, text) => {
        if (!text) return;
        const stage = tracker.feed(text);
        const chars = tracker.chars;
        if (stage !== lastStage || chars - lastChars >= THINKING_STEP_CHARS) {
            lastStage = stage;
            lastChars = chars;
            sendData(controller, thinkingEvent());
        }
    };

    const finalizeThinking = (controller) => {
        if (tracker.chars === lastChars) return;
        lastChars = tracker.chars;
        lastStage = tracker.stage;
        sendData(controller, thinkingEvent());
    };

    const sendChunk = (controller, content, finishReason, usage) => {
        if (!content && !finishReason && !usage) return;
        const chunk = { choices: [{ delta: content ? { content } : {}, finish_reason: finishReason || null }] };
        if (route) chunk.route = route;
        if (usage) chunk.usage = usage;
        sendData(controller, chunk);
    };

    const handleJson = (controller, parsed) => {
        if (parsed.error) {
            const code = streamErrorCode(parsed.error);
            sendData(controller, { error: { code, message: ERROR_TEXT[code] } });
            return;
        }
        if (!route && typeof parsed.model === "string") route = aliasFor(parsed.model) || null;
        const choice = Array.isArray(parsed.choices) ? parsed.choices[0] : null;
        noteThinking(controller, reasoningText(choice?.delta));
        const { visible, hidden } = filter.push(contentText(choice));
        noteThinking(controller, hidden);
        const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
        let content = visible;
        if (finishReason) {
            const tail = filter.flush();
            content += tail.visible;
            noteThinking(controller, tail.hidden);
            finalizeThinking(controller);
        }
        sendChunk(controller, content, finishReason, cleanUsage(parsed.usage));
    };

    const handleLine = (controller, rawLine) => {
        const line = rawLine.trim();
        if (!line) return;
        if (line.startsWith(":")) {
            send(controller, ": ping\n\n");
            return;
        }
        let data = line;
        if (line.startsWith("data:")) data = line.slice(5).trim();
        else if (!line.startsWith("{")) return;
        if (!data) return;
        if (data === "[DONE]") {
            const tail = filter.flush();
            noteThinking(controller, tail.hidden);
            finalizeThinking(controller);
            sendChunk(controller, tail.visible, null, null);
            send(controller, "data: [DONE]\n\n");
            return;
        }
        let parsed;
        try {
            parsed = JSON.parse(data);
        } catch {
            return;
        }
        if (parsed && typeof parsed === "object") handleJson(controller, parsed);
    };

    return new TransformStream({
        transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop();
            for (const line of lines) handleLine(controller, line);
        },
        flush(controller) {
            buffer += decoder.decode();
            if (buffer.trim()) handleLine(controller, buffer);
            buffer = "";
            const tail = filter.flush();
            noteThinking(controller, tail.hidden);
            finalizeThinking(controller);
            sendChunk(controller, tail.visible, null, null);
        }
    });
}

export function scrubStream(body, options) {
    return body.pipeThrough(createSseScrubber(options));
}
