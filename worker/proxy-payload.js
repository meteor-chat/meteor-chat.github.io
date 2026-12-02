import { MODEL_TIERS, ROUTES } from "./model-pool.js";

export const MAX_BODY_BYTES = 100000;
export const MAX_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 60000;
const MAX_AVOID = 20;
export const ANSWER_RESERVE_TOKENS = 3072;
const ALIAS_PATTERN = /^r\d{1,3}$/;
const ALLOWED_ROLES = new Set(["system", "user", "assistant"]);
const ALLOWED_REASONING = new Set(["low", "medium", "high"]);
const ROUTE_SET = new Set(ROUTES);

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

function resolveAvoid(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const alias of value) {
        if (typeof alias === "string" && ALIAS_PATTERN.test(alias) && !out.includes(alias)) out.push(alias);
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

export function sanitizePayload(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Format payload tidak valid." };
    }
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return { error: "Field messages wajib berupa array tidak kosong." };
    }
    if (body.messages.length > MAX_MESSAGES) {
        return { error: "Jumlah pesan melebihi batas maksimum." };
    }
    let totalChars = 0;
    const messages = [];
    for (const msg of body.messages) {
        if (!msg || typeof msg !== "object" || !ALLOWED_ROLES.has(msg.role) || typeof msg.content !== "string") {
            return { error: "Struktur pesan tidak valid." };
        }
        totalChars += msg.content.length;
        if (totalChars > MAX_TOTAL_CHARS) {
            return { error: "Total panjang pesan melebihi batas maksimum." };
        }
        messages.push({ role: msg.role, content: msg.content });
    }

    const route = resolveRoute(body);
    if (!route) return { error: "Rute permintaan tidak valid." };

    const payload = {
        messages,
        stream: body.stream !== false,
        max_tokens: clampNumber(body.max_tokens, 64, MAX_OUTPUT_TOKENS, 2048, true),
        temperature: clampNumber(body.temperature, 0, 2, 0.6),
        top_p: clampNumber(body.top_p, 0.05, 1, 0.9)
    };
    if (body.stream_options && typeof body.stream_options === "object" && body.stream_options.include_usage === true) {
        payload.stream_options = { include_usage: true };
    }
    const reasoning = resolveReasoning(body.reasoning, payload.max_tokens);
    if (reasoning) payload.reasoning = reasoning;
    return { payload, route, avoid: resolveAvoid(body.avoid), legacy: body.route === undefined };
}
