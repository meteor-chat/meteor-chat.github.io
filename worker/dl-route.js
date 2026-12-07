import { corsHeaders, isAllowedOrigin, jsonResponse } from "./proxy-http.js";

export const ALLOWED_DL_FORMATS = new Set([
    "mp4_1080",
    "mp4_720",
    "mp4_480",
    "mp4_360",
    "mp4_best",
    "mp3_192"
]);

function isPrivateHost(host) {
    const h = host.toLowerCase();
    if (h === "localhost" || h === "::1" || h.endsWith(".local")) return true;
    if (/^127\./.test(h) || /^10\./.test(h) || /^0\./.test(h)) return true;
    if (/^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
    const m172 = h.match(/^172\.(\d+)\./);
    if (m172) {
        const second = Number(m172[1]);
        if (second >= 16 && second <= 31) return true;
    }
    return false;
}

export function validateMediaUrl(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
        if (!parsed.hostname || isPrivateHost(parsed.hostname)) return null;
        return trimmed;
    } catch {
        return null;
    }
}

function getBackendBase(env) {
    const raw = typeof env?.YTDLP_BACKEND_URL === "string" ? env.YTDLP_BACKEND_URL.trim() : "";
    if (!raw) return "";
    try {
        const parsed = new URL(raw);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
        return raw.replace(/\/+$/, "");
    } catch {
        return "";
    }
}

function checkDlOrigin(request, env) {
    const check = isAllowedOrigin(request, env);
    if (check.allowed) return check;
    const ref = request.headers.get("Referer") || "";
    if (ref) {
        try {
            const reqOrigin = new URL(request.url).origin;
            if (new URL(ref).origin === reqOrigin) {
                return { allowed: true, origin: reqOrigin, isCors: false };
            }
        } catch {
            return check;
        }
    }
    return check;
}

function upstreamHeaders(env, withJson = false) {
    const headers = {};
    if (withJson) headers["Content-Type"] = "application/json";
    const secret = typeof env?.YTDLP_BACKEND_SECRET === "string" ? env.YTDLP_BACKEND_SECRET.trim() : "";
    if (secret) headers.Authorization = `Bearer ${secret}`;
    return headers;
}

async function readBackendError(res, fallbackMsg) {
    try {
        const raw = await res.text();
        if (!raw) return fallbackMsg;
        const data = JSON.parse(raw);
        const msg = data?.detail || data?.error?.message || data?.message;
        if (typeof msg === "string" && msg.trim()) return msg.trim();
    } catch {
        return fallbackMsg;
    }
    return fallbackMsg;
}

export async function handleDlRequest(request, env, url, fetchImpl = fetch) {
    const originCheck = checkDlOrigin(request, env);
    if (request.method === "OPTIONS") {
        if (!originCheck.allowed) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers: corsHeaders(originCheck) });
    }
    if (!originCheck.allowed) {
        return jsonResponse({ error: { message: "Origin tidak diizinkan." } }, 403, originCheck);
    }

    const base = getBackendBase(env);
    if (!base) {
        return jsonResponse(
            {
                error: {
                    code: "backend_unconfigured",
                    message: "Server media (YTDLP_BACKEND_URL) belum dihubungkan di Cloudflare Workers."
                }
            },
            503,
            originCheck
        );
    }

    if (url.pathname === "/api/dl/health" && request.method === "GET") {
        try {
            const up = await fetchImpl(`${base}/health`, { headers: upstreamHeaders(env) });
            const data = await up.json().catch(() => ({}));
            if (!up.ok) {
                return jsonResponse(
                    { ok: false, error: { message: "Server media sedang tidak merespons." } },
                    502,
                    originCheck
                );
            }
            return jsonResponse(data, 200, originCheck);
        } catch {
            return jsonResponse(
                { ok: false, error: { message: "Server media belum dapat dihubungi atau sedang tidur." } },
                502,
                originCheck
            );
        }
    }

    if (url.pathname === "/api/dl/info" && request.method === "POST") {
        let body;
        try {
            body = await request.json();
        } catch {
            return jsonResponse({ error: { message: "Format JSON tidak valid." } }, 400, originCheck);
        }
        const mediaUrl = validateMediaUrl(body?.url);
        if (!mediaUrl) {
            return jsonResponse({ error: { message: "Masukkan link video HTTP/HTTPS yang valid." } }, 400, originCheck);
        }
        let up;
        try {
            up = await fetchImpl(`${base}/info`, {
                method: "POST",
                headers: upstreamHeaders(env, true),
                body: JSON.stringify({ url: mediaUrl })
            });
        } catch {
            return jsonResponse(
                { error: { message: "Gagal terhubung ke server media. Coba lagi sebentar." } },
                502,
                originCheck
            );
        }
        if (!up.ok) {
            const msg = await readBackendError(up, "Gagal mengambil informasi media.");
            const status = up.status >= 400 && up.status < 500 ? up.status : 502;
            return jsonResponse({ error: { message: msg } }, status, originCheck);
        }
        const data = await up.json().catch(() => null);
        if (!data) {
            return jsonResponse({ error: { message: "Respons server media tidak valid." } }, 502, originCheck);
        }
        return jsonResponse(data, 200, originCheck);
    }

    if (url.pathname === "/api/dl/download" && request.method === "GET") {
        const mediaUrl = validateMediaUrl(url.searchParams.get("url"));
        if (!mediaUrl) {
            return jsonResponse({ error: { message: "Parameter URL tidak valid." } }, 400, originCheck);
        }
        const fmt = String(url.searchParams.get("format") || "mp4_720").trim();
        if (!ALLOWED_DL_FORMATS.has(fmt)) {
            return jsonResponse({ error: { message: "Format unduhan tidak didukung." } }, 400, originCheck);
        }

        const targetUrl = `${base}/download?url=${encodeURIComponent(mediaUrl)}&format=${encodeURIComponent(fmt)}`;
        let up;
        try {
            up = await fetchImpl(targetUrl, { headers: upstreamHeaders(env) });
        } catch {
            return jsonResponse(
                { error: { message: "Gagal mengunduh media dari server backend." } },
                502,
                originCheck
            );
        }
        if (!up.ok) {
            const msg = await readBackendError(up, "Gagal mengunduh file media.");
            const status = up.status >= 400 && up.status < 500 ? up.status : 502;
            return jsonResponse({ error: { message: msg } }, status, originCheck);
        }

        const headers = new Headers(corsHeaders(originCheck));
        headers.set("Content-Type", up.headers.get("Content-Type") || "application/octet-stream");
        const disp = up.headers.get("Content-Disposition");
        if (disp) headers.set("Content-Disposition", disp);
        const len = up.headers.get("Content-Length");
        if (len) headers.set("Content-Length", len);
        headers.set("Cache-Control", "no-store");
        return new Response(up.body, { status: 200, headers });
    }

    return jsonResponse({ error: { message: "Endpoint downloader tidak ditemukan." } }, 404, originCheck);
}
