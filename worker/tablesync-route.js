import { isAllowedOrigin } from "./chat-proxy.js";
import { normalizeRoomCode } from "./meet-room-core.js";

function jsonError(message, status) {
    return new Response(JSON.stringify({ error: { message } }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
}

export async function handleTableSyncRoomRequest(request, env, url) {
    const originCheck = isAllowedOrigin(request, env);
    if (!originCheck.allowed) return jsonError("Origin tidak diizinkan.", 403);
    if (!env?.MEET_ROOMS) return jsonError("Binding Durable Object MEET_ROOMS tidak tersedia.", 503);

    const rawCode = decodeURIComponent(url.pathname.slice("/api/tablesync/room/".length));
    const roomCode = normalizeRoomCode(rawCode);
    if (!roomCode) return jsonError("Kode ruang TableSync tidak valid.", 400);

    const id = env.MEET_ROOMS.idFromName(`TABLESYNC-ROOM:${roomCode}`);
    return env.MEET_ROOMS.get(id).fetch(request);
}
