import { classifyUpstream, ERROR_TEXT } from "./error-map.js";
import { createStageTracker } from "./thinking-stage.js";
import { createThinkFilter } from "./think-filter.js";

const THINKING_STEP_CHARS = 1500;
const SECRET_LEAK_PATTERN = /\b(?:sk-or-v1-[A-Za-z0-9_-]{12,}|sk-(?:proj|ant|live|test|svcacct)-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|hf_[A-Za-z0-9]{16,})\b/g;
const SECRET_PREFIXES = ["sk-or-v1-", "sk-proj-", "sk-ant-", "sk-live-", "sk-test-", "sk-svcacct-", "sk-", "gsk_", "AIza", "ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_", "hf_"];
const MAX_HOLD_SECRET_CHARS = 160;

function redactSecrets(text) {
    return typeof text === "string" && text ? text.replace(SECRET_LEAK_PATTERN, "[REDACTED]") : text;
}

function mightBeSecret(token) {
    if (!token || token.length > MAX_HOLD_SECRET_CHARS) return false;
    return SECRET_PREFIXES.some((p) => (token.length < p.length ? p.startsWith(token) : token.startsWith(p)));
}

export function createSecretRedactor() {
    let carry = "";
    return {
        push(chunk) {
            if (!chunk) return "";
            const combined = carry + String(chunk);
            carry = "";
            const m = /(?:^|[^A-Za-z0-9_-])([A-Za-z0-9_-]+)$/.exec(combined);
            if (m && mightBeSecret(m[1])) {
                const cut = combined.length - m[1].length;
                carry = combined.slice(cut);
                return redactSecrets(combined.slice(0, cut));
            }
            return redactSecrets(combined);
        },
        flush() {
            if (!carry) return "";
            const out = redactSecrets(carry);
            carry = "";
            return out;
        }
    };
}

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

function cleanToolCalls(rawCalls, idToIndex) {
    if (!Array.isArray(rawCalls) || rawCalls.length === 0) return null;
    const out = [];
    for (const tc of rawCalls) {
        if (!tc || typeof tc !== "object") continue;
        let idx;
        if (Number.isInteger(tc.index)) {
            idx = tc.index;
        } else if (typeof tc.id === "string" && tc.id) {
            if (!idToIndex.has(tc.id)) idToIndex.set(tc.id, idToIndex.size);
            idx = idToIndex.get(tc.id);
        } else {
            idx = Math.max(0, idToIndex.size - 1);
        }
        if (typeof tc.id === "string" && tc.id && !idToIndex.has(tc.id)) {
            idToIndex.set(tc.id, idx);
        }
        const entry = { index: idx };
        if (typeof tc.id === "string" && tc.id) entry.id = tc.id;
        if (tc.type === "function") entry.type = "function";
        if (tc.function && typeof tc.function === "object") {
            const fn = {};
            if (typeof tc.function.name === "string" && tc.function.name) fn.name = tc.function.name;
            if (typeof tc.function.arguments === "string") fn.arguments = tc.function.arguments;
            if (typeof tc.function.sig === "string" && tc.function.sig) fn.sig = tc.function.sig;
            if (Object.keys(fn).length > 0) entry.function = fn;
        }
        if (entry.id || entry.function || entry.type) out.push(entry);
    }
    return out.length > 0 ? out : null;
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

export function createSseScrubber({ aliasFor = () => null, fixedAlias = null } = {}) {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    const filter = createThinkFilter();
    const secretRedactor = createSecretRedactor();
    const tracker = createStageTracker();
    let buffer = "";
    let route = null;
    let lastStage = null;
    let lastChars = 0;
    const toolIdToIndex = new Map();
    if (typeof fixedAlias === "string" && fixedAlias) route = fixedAlias;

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

    const sendChunk = (controller, content, finishReason, usage, toolCalls = null, flushTail = false) => {
        let cleanContent = content ? secretRedactor.push(content) : "";
        if (flushTail) cleanContent += secretRedactor.flush();
        if (!cleanContent && !finishReason && !usage && !toolCalls) return;
        const delta = {};
        if (cleanContent) delta.content = cleanContent;
        if (toolCalls) delta.tool_calls = toolCalls;
        const chunk = { choices: [{ delta, finish_reason: finishReason || null }] };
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
        const toolCalls = cleanToolCalls(choice?.delta?.tool_calls, toolIdToIndex);
        const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
        let content = visible;
        if (finishReason) {
            const tail = filter.flush();
            content += tail.visible;
            noteThinking(controller, tail.hidden);
            finalizeThinking(controller);
        }
        sendChunk(controller, content, finishReason, cleanUsage(parsed.usage), toolCalls, Boolean(finishReason));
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
            sendChunk(controller, tail.visible, null, null, null, true);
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
            sendChunk(controller, tail.visible, null, null, null, true);
        }
    });
}

export function scrubStream(body, options) {
    return body.pipeThrough(createSseScrubber(options));
}
