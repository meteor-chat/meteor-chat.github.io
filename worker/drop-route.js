import { isAllowedOrigin } from "./chat-proxy.js";
import { normalizeRoomCode } from "./meet-room-core.js";

function jsonError(message, status) {
    return new Response(JSON.stringify({ error: { message } }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
}

export async function hashLanNamespace(request) {
    const cfIp = request.headers.get("CF-Connecting-IP");
    const forwarded = request.headers.get("X-Forwarded-For");
    const rawIp = (cfIp || (forwarded ? forwarded.split(",")[0] : "") || "local-lan").trim();
    const data = new TextEncoder().encode(`meteor-drop-lan:${rawIp}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (let i = 0; i < 8; i++) {
        hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
}

export async function handleDropRoomRequest(request, env, url) {
    const originCheck = isAllowedOrigin(request, env);
    if (!originCheck.allowed) return jsonError("Origin tidak diizinkan.", 403);
    if (!env?.MEET_ROOMS) return jsonError("Binding Durable Object MEET_ROOMS tidak tersedia.", 503);

    if (url.pathname === "/api/drop/nearby") {
        const lanHash = await hashLanNamespace(request);
        const id = env.MEET_ROOMS.idFromName(`DROP-LAN:${lanHash}`);
        return env.MEET_ROOMS.get(id).fetch(request);
    }

    if (url.pathname.startsWith("/api/drop/room/")) {
        const rawCode = decodeURIComponent(url.pathname.slice("/api/drop/room/".length));
        const roomCode = normalizeRoomCode(rawCode);
        if (!roomCode) return jsonError("Kode ruang Drop tidak valid.", 400);
        const id = env.MEET_ROOMS.idFromName(`DROP-ROOM:${roomCode}`);
        return env.MEET_ROOMS.get(id).fetch(request);
    }

    return null;
}
