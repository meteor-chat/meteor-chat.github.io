import { MODEL_TIERS, ROUTES } from "./model-pool.js";

export const MAX_BODY_BYTES = 100000;
export const MAX_AGENT_BODY_BYTES = 280000;
export const MAX_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 40;
const MAX_AGENT_MESSAGES = 80;
const MAX_TOTAL_CHARS = 60000;
const MAX_AGENT_TOTAL_CHARS = 180000;
const MAX_TOOL_RESULT_CHARS = 32000;
const MAX_TOOLS = 16;
const MAX_AVOID = 20;
export const ANSWER_RESERVE_TOKENS = 3072;
const ALIAS_PATTERN = /^r\d{1,3}$/;
const AGENT_PROVIDER_AVOID_PATTERN = /^[gmz]\d{1,3}$/;
const PREFER_PATTERN = /^[rgmzc]\d{1,3}$/;
const MAX_AGENT_PROVIDER_AVOID = 2;
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const ALLOWED_ROLES = new Set(["system", "user", "assistant", "tool"]);
const ALLOWED_REASONING = new Set(["low", "medium", "high"]);
const ROUTE_SET = new Set([...ROUTES, "agent"]);

function resolveRoute(body) {
    if (body.route !== undefined) {
        return typeof body.route === "string" && ROUTE_SET.has(body.route) ? body.route : null;
    }
    const legacy = Array.isArray(body.models)
        ? body.models
        : typeof body.model === "string"
            ? [body.model]
            : [];
    return MODEL_TIERS.heavy.includes(legacy[0]) ? "heavy" : "standard";
}

function resolveReasoning(value, maxTokens) {
    if (value === "deep") return { max_tokens: Math.max(1024, maxTokens - ANSWER_RESERVE_TOKENS) };
    if (typeof value === "string") return ALLOWED_REASONING.has(value) ? { effort: value } : null;
    if (value && typeof value === "object" && ALLOWED_REASONING.has(value.effort)) return { effort: value.effort };
    return null;
}

function resolveAvoid(value, isAgent = false) {
    if (!Array.isArray(value)) return [];
    const out = [];
    let providerAvoidCount = 0;
    for (const alias of value) {
        if (typeof alias !== "string" || out.includes(alias)) continue;
        if (ALIAS_PATTERN.test(alias)) {
            if (out.length < MAX_AVOID) out.push(alias);
        } else if (isAgent && AGENT_PROVIDER_AVOID_PATTERN.test(alias) && providerAvoidCount < MAX_AGENT_PROVIDER_AVOID) {
            if (out.length < MAX_AVOID) {
                out.push(alias);
                providerAvoidCount++;
            }
        }
        if (out.length >= MAX_AVOID) break;
    }
    return out;
}

function clampNumber(value, min, max, fallback, round = false) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    const clamped = Math.min(max, Math.max(min, num));
    return round ? Math.floor(clamped) : clamped;
}

function sanitizeToolCalls(rawCalls) {
    if (!Array.isArray(rawCalls) || rawCalls.length === 0) return null;
    const out = [];
    for (const tc of rawCalls.slice(0, MAX_TOOLS)) {
        if (!tc || typeof tc !== "object" || tc.type !== "function") return null;
        const fn = tc.function;
        if (!fn || typeof fn !== "object" || !TOOL_NAME_PATTERN.test(String(fn.name || ""))) return null;
        if (typeof tc.id !== "string" || !tc.id.trim()) return null;
        const argsStr = typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments || {});
        const cleanFn = { name: fn.name, arguments: argsStr };
        if (typeof fn.sig === "string" && fn.sig) cleanFn.sig = fn.sig;
        out.push({ id: tc.id.slice(0, 128), type: "function", function: cleanFn });
    }
    return out;
}

function sanitizeTools(rawTools) {
    if (rawTools === undefined) return { tools: null };
    if (!Array.isArray(rawTools)) return { error: "Field tools wajib berupa array." };
    if (rawTools.length > MAX_TOOLS) return { error: "Jumlah tools melebihi batas maksimum." };
    const out = [];
    for (const item of rawTools) {
        if (!item || typeof item !== "object" || item.type !== "function") {
            return { error: "Definisi tool tidak valid." };
        }
        const fn = item.function;
        if (!fn || typeof fn !== "object" || !TOOL_NAME_PATTERN.test(String(fn.name || ""))) {
            return { error: "Nama tool tidak valid." };
        }
        const clean = {
            type: "function",
            function: {
                name: fn.name,
                description: typeof fn.description === "string" ? fn.description.slice(0, 1024) : ""
            }
        };
        if (fn.parameters && typeof fn.parameters === "object" && !Array.isArray(fn.parameters)) {
            clean.function.parameters = JSON.parse(JSON.stringify(fn.parameters));
        }
        out.push(clean);
    }
    return { tools: out.length > 0 ? out : null };
}

function sanitizeToolChoice(rawChoice) {
    if (rawChoice === undefined) return null;
    if (rawChoice === "auto" || rawChoice === "none" || rawChoice === "required") return rawChoice;
    if (
        rawChoice &&
        typeof rawChoice === "object" &&
        rawChoice.type === "function" &&
        TOOL_NAME_PATTERN.test(String(rawChoice.function?.name || ""))
    ) {
        return { type: "function", function: { name: rawChoice.function.name } };
    }
    return null;
}

export function stripProviderSignatures(payload) {
    if (!payload || typeof payload !== "object") return payload;
    let changed = false;
    const messages = payload.messages.map((m) => {
        if (m.role !== "assistant" || !Array.isArray(m.tool_calls)) return m;
        let msgChanged = false;
        const cleanCalls = m.tool_calls.map((tc) => {
            if (!tc?.function?.sig) return tc;
            changed = true;
            msgChanged = true;
            const restFn = { ...tc.function };
            delete restFn.sig;
            return { ...tc, function: restFn };
        });
        return msgChanged ? { ...m, tool_calls: cleanCalls } : m;
    });
    return changed ? { ...payload, messages } : payload;
}

export function sanitizePayload(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Format payload tidak valid." };
    }
    const route = resolveRoute(body);
    if (!route) return { error: "Rute permintaan tidak valid." };

    const isAgent = route === "agent";
    const maxMessages = isAgent ? MAX_AGENT_MESSAGES : MAX_MESSAGES;
    const maxTotalChars = isAgent ? MAX_AGENT_TOTAL_CHARS : MAX_TOTAL_CHARS;

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return { error: "Field messages wajib berupa array tidak kosong." };
    }
    if (body.messages.length > maxMessages) {
        return { error: "Jumlah pesan melebihi batas maksimum." };
    }

    let totalChars = 0;
    const messages = [];
    for (let i = 0; i < body.messages.length; i++) {
        const msg = body.messages[i];
        if (!msg || typeof msg !== "object" || !ALLOWED_ROLES.has(msg.role)) {
            return { error: "Struktur pesan tidak valid." };
        }
        if (msg.role === "system" && i > 0) {
            return { error: "Struktur pesan tidak valid." };
        }
        if (msg.role === "tool") {
            if (!isAgent || typeof msg.tool_call_id !== "string" || !msg.tool_call_id.trim() || typeof msg.content !== "string") {
                return { error: "Struktur pesan tool tidak valid." };
            }
            const clipped = msg.content.length > MAX_TOOL_RESULT_CHARS
                ? `${msg.content.slice(0, MAX_TOOL_RESULT_CHARS)}\n[truncated]`
                : msg.content;
            totalChars += clipped.length;
            if (totalChars > maxTotalChars) {
                return { error: "Total panjang pesan melebihi batas maksimum." };
            }
            const toolMsg = { role: "tool", tool_call_id: msg.tool_call_id.slice(0, 128), content: clipped };
            if (typeof msg.name === "string" && TOOL_NAME_PATTERN.test(msg.name)) toolMsg.name = msg.name;
            messages.push(toolMsg);
            continue;
        }
        if (msg.role === "assistant" && isAgent && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
            const toolCalls = sanitizeToolCalls(msg.tool_calls);
            if (!toolCalls) return { error: "Struktur tool_calls tidak valid." };
            const text = typeof msg.content === "string" ? msg.content : "";
            totalChars += text.length + JSON.stringify(toolCalls).length;
            if (totalChars > maxTotalChars) {
                return { error: "Total panjang pesan melebihi batas maksimum." };
            }
            messages.push({ role: "assistant", content: text || null, tool_calls: toolCalls });
            continue;
        }
        if (typeof msg.content !== "string") {
            return { error: "Struktur pesan tidak valid." };
        }
        if (msg.role === "user" && !msg.content.trim()) {
            return { error: "Pesan pengguna tidak boleh kosong." };
        }
        totalChars += msg.content.length;
        if (totalChars > maxTotalChars) {
            return { error: "Total panjang pesan melebihi batas maksimum." };
        }
        messages.push({ role: msg.role, content: msg.content });
    }

    const payload = {
        messages,
        stream: body.stream !== false,
        max_tokens: clampNumber(body.max_tokens, 64, MAX_OUTPUT_TOKENS, 2048, true),
        temperature: clampNumber(body.temperature, 0, 2, isAgent ? 0.2 : 0.6),
        top_p: clampNumber(body.top_p, 0.05, 1, 0.9)
    };
    if (body.stream_options && typeof body.stream_options === "object" && body.stream_options.include_usage === true) {
        payload.stream_options = { include_usage: true };
    }
    const reasoning = resolveReasoning(body.reasoning, payload.max_tokens);
    if (reasoning) payload.reasoning = reasoning;

    if (isAgent) {
        const parsedTools = sanitizeTools(body.tools);
        if (parsedTools.error) return { error: parsedTools.error };
        if (parsedTools.tools) {
            payload.tools = parsedTools.tools;
            const choice = sanitizeToolChoice(body.tool_choice);
            if (choice) payload.tool_choice = choice;
        }
    }

    const prefer = isAgent && typeof body.prefer === "string" && PREFER_PATTERN.test(body.prefer) ? body.prefer : null;
    return { payload, route, avoid: resolveAvoid(body.avoid, isAgent), prefer, legacy: body.route === undefined };
}
