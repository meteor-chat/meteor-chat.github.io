import { isAllowedOrigin } from "./chat-proxy.js";

export const SFU_API_BASE = "https://rtc.live.cloudflare.com/v1";

const MAX_BODY_BYTES = 131072;
const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

function jsonResponse(body, status) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
}

export function isSfuConfigured(env) {
    const appId = typeof env?.CF_SFU_APP_ID === "string" ? env.CF_SFU_APP_ID.trim() : "";
    const token = typeof env?.CF_SFU_APP_TOKEN === "string" ? env.CF_SFU_APP_TOKEN.trim() : "";
    return Boolean(appId && token);
}

function resolveUpstreamRoute(subPath, method) {
    if (subPath === "sessions/new" && method === "POST") {
        return { method: "POST", path: "sessions/new" };
    }
    const parts = subPath.split("/");
    if (parts.length !== 4 || parts[0] !== "sessions" || !SESSION_ID_RE.test(parts[1])) {
        return null;
    }
    const sessionId = parts[1];
    const tail = `${parts[2]}/${parts[3]}`;
    if (tail === "tracks/new" && method === "POST") {
        return { method: "POST", path: `sessions/${sessionId}/tracks/new` };
    }
    if (tail === "renegotiate" && method === "PUT") {
        return { method: "PUT", path: `sessions/${sessionId}/renegotiate` };
    }
    if (tail === "tracks/close" && method === "PUT") {
        return { method: "PUT", path: `sessions/${sessionId}/tracks/close` };
    }
    return null;
}

export async function handleMeetSfuRequest(request, env, url, fetchImpl = fetch) {
    const originCheck = isAllowedOrigin(request, env);
    if (!originCheck.allowed) {
        return jsonResponse({ error: { message: "Origin tidak diizinkan." } }, 403);
    }
    if (!isSfuConfigured(env)) {
        return jsonResponse({ error: { message: "Cloudflare Realtime SFU belum dikonfigurasi." } }, 503);
    }

    const prefix = "/api/meet/sfu/";
    const subPath = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length).replace(/\/+$/, "") : "";
    const target = resolveUpstreamRoute(subPath, request.method);
    if (!target) {
        return jsonResponse({ error: { message: "Endpoint SFU tidak valid." } }, 400);
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
        return jsonResponse({ error: { message: "Payload SFU terlalu besar." } }, 413);
    }

    const appId = env.CF_SFU_APP_ID.trim();
    const appToken = env.CF_SFU_APP_TOKEN.trim();
    const upstreamUrl = `${SFU_API_BASE}/apps/${encodeURIComponent(appId)}/${target.path}`;

    try {
        const res = await fetchImpl(upstreamUrl, {
            method: target.method,
            headers: {
                Authorization: `Bearer ${appToken}`,
                "Content-Type": "application/json",
                Accept: "application/json"
            },
            body: rawBody || "{}"
        });
        const text = await res.text();
        return new Response(text || "{}", {
            status: res.status,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
    } catch {
        return jsonResponse({ error: { message: "Gagal menghubungi layanan Cloudflare Realtime SFU." } }, 502);
    }
}
