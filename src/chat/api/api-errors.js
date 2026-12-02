export const CLIENT_ERROR_TEXT = Object.freeze({
    rate_limited: "Meteor sedang ramai. Coba lagi beberapa saat lagi.",
    daily_limit: "Kuota harian Meteor sudah habis. Coba lagi nanti.",
    busy: "Meteor sedang mengalami gangguan. Coba lagi sebentar.",
    unavailable: "Meteor sedang tidak tersedia. Coba lagi sebentar.",
    empty: "Meteor belum berhasil menyusun jawaban. Coba lagi.",
    timeout: "Meteor tidak merespons terlalu lama. Coba lagi.",
    offline: "Koneksi terputus. Periksa internet lalu coba lagi.",
    bad_request: "Permintaan tidak valid.",
    payload_too_large: "Percakapan terlalu panjang. Mulai percakapan baru.",
    not_configured: "Layanan Meteor belum siap. Coba lagi nanti.",
    no_endpoint: "Layanan chat Meteor tidak tersedia di alamat ini.",
    forbidden: "Akses ditolak."
});

export const KEY_COOLDOWN = Object.freeze({
    rate_limit: 10000,
    daily: 3600000,
    server_error: 30000
});

export class ApiError extends Error {
    constructor(message, status, type, cooldown = 0, scope = "upstream", avoid = []) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.type = type;
        this.cooldown = cooldown;
        this.scope = scope;
        this.avoid = avoid;
    }
}

function readError(errorBody) {
    if (typeof errorBody !== "string" || !errorBody.trim().startsWith("{")) return null;
    try {
        const parsed = JSON.parse(errorBody);
        return parsed && typeof parsed.error === "object" && parsed.error ? parsed.error : null;
    } catch {
        return null;
    }
}

function retryAfterMs(header) {
    const parsed = parseInt(header || "", 10);
    return !Number.isNaN(parsed) && parsed > 0 ? Math.min(parsed * 1000, 60000) : KEY_COOLDOWN.rate_limit;
}

function codeFromStatus(status, hasJson) {
    if ((status === 404 || status === 405) && !hasJson) return "no_endpoint";
    if (status === 429) return "rate_limited";
    if (status === 404) return "unavailable";
    if (status === 413) return "payload_too_large";
    if (status === 403) return "forbidden";
    if (status >= 500 || status === 401 || status === 402) return "busy";
    return "bad_request";
}

const TYPE_BY_CODE = Object.freeze({
    rate_limited: "RATE_LIMIT",
    daily_limit: "RATE_LIMIT",
    busy: "SERVER",
    unavailable: "MODEL_UNAVAILABLE",
    reasoning_unsupported: "REASONING"
});

export function classifyError(status, retryAfterHeader, errorBody = "") {
    const error = readError(errorBody);
    const code = typeof error?.code === "string" && error.code ? error.code : codeFromStatus(status, Boolean(error));
    const avoid = Array.isArray(error?.avoid) ? error.avoid.filter((a) => typeof a === "string") : [];
    const type = TYPE_BY_CODE[code] || "FATAL";
    const text = CLIENT_ERROR_TEXT[code] || (type === "REASONING" ? CLIENT_ERROR_TEXT.busy : CLIENT_ERROR_TEXT.bad_request);
    if (code === "daily_limit") return new ApiError(text, status, type, KEY_COOLDOWN.daily, "platform", avoid);
    if (code === "rate_limited") return new ApiError(text, status, type, retryAfterMs(retryAfterHeader), "upstream", avoid);
    if (type === "SERVER") return new ApiError(text, status, type, KEY_COOLDOWN.server_error, "upstream", avoid);
    return new ApiError(text, status, type, 0, "upstream", avoid);
}

export function streamError(code) {
    const known = Object.prototype.hasOwnProperty.call(CLIENT_ERROR_TEXT, code) ? code : "busy";
    const err = new ApiError(CLIENT_ERROR_TEXT[known], 502, known === "rate_limited" ? "RATE_LIMIT" : "SERVER", KEY_COOLDOWN.server_error);
    err.stream = true;
    return err;
}
