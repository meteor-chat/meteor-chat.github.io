import { jsonResponse } from "./proxy-http.js";

export const ERROR_TEXT = Object.freeze({
    rate_limited: "Meteor sedang ramai. Coba lagi beberapa saat lagi.",
    daily_limit: "Kuota harian Meteor sudah habis. Coba lagi nanti.",
    busy: "Meteor sedang mengalami gangguan. Coba lagi sebentar.",
    unavailable: "Meteor sedang tidak tersedia. Coba lagi sebentar.",
    reasoning_unsupported: "Permintaan perlu diulang dengan pengaturan lain.",
    bad_request: "Permintaan tidak valid.",
    not_configured: "Layanan Meteor belum siap. Coba lagi nanti.",
    forbidden: "Akses ditolak.",
    payload_too_large: "Percakapan terlalu panjang. Mulai percakapan baru.",
    method_not_allowed: "Metode tidak diizinkan."
});

const DAILY_PATTERN = /free-models-per-day|requests per day|daily/i;

export function errorBody(code, message) {
    return JSON.stringify({ error: { code, message: message || ERROR_TEXT[code] || ERROR_TEXT.busy } });
}

export function errorResponse(code, status, originCheck, { message, headers, avoid } = {}) {
    const error = { code, message: message || ERROR_TEXT[code] || ERROR_TEXT.busy };
    if (Array.isArray(avoid) && avoid.length > 0) error.avoid = avoid;
    return jsonResponse({ error }, status, originCheck, headers);
}

export function classifyUpstream(status, body = "") {
    const text = typeof body === "string" ? body : "";
    if (status === 429) return DAILY_PATTERN.test(text) ? "daily_limit" : "rate_limited";
    if (status === 400 && /reasoning/i.test(text)) return "reasoning_unsupported";
    if (status === 400 || status === 413 || status === 422) return "bad_request";
    if (status === 401 || status === 402 || status === 403 || status === 404) return "unavailable";
    return "busy";
}

export function publicStatus(status) {
    if (status === 401 || status === 402 || status === 403) return 503;
    if (Number.isInteger(status) && status >= 400 && status <= 599) return status;
    return 502;
}
