import { DurableObject } from "cloudflare:workers";
import { handleChatRequest, isAllowedOrigin } from "./chat-proxy.js";
import { MeetRoomCore, handleIceRequest, normalizeRoomCode } from "./meet-room-core.js";
import { handleMeetSfuRequest } from "./meet-sfu-route.js";
import { handleDropRoomRequest } from "./drop-route.js";
import { handleTableSyncRoomRequest } from "./tablesync-route.js";
import { handleControlRoomRequest } from "./control-route.js";
import { handleBillingRequest } from "./billing-route.js";
import { handleDlRequest } from "./dl-route.js";
import { checkMeetHealth } from "./meet-health.js";

function jsonError(message, status) {
    return new Response(JSON.stringify({ error: { message } }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
}

export class MeetRoom extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.core = new MeetRoomCore(ctx, env);
    }

    async fetch(request) {
        return this.core.fetch(request);
    }

    async webSocketMessage(ws, message) {
        return this.core.webSocketMessage(ws, message);
    }

    async webSocketClose(ws, code, reason, wasClean) {
        return this.core.webSocketClose(ws, code, reason, wasClean);
    }

    async webSocketError(ws, error) {
        return this.core.webSocketError(ws, error);
    }
}

export default {
    async scheduled(controller, env, ctx) {
        ctx.waitUntil(checkMeetHealth(env));
    },

    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === "/api/chat") {
            return handleChatRequest(request, env);
        }

        if (url.pathname === "/api/meet/ice" || url.pathname === "/api/drop/ice" || url.pathname === "/api/tablesync/ice" || url.pathname === "/api/control/ice") {
            const iceOrigin = isAllowedOrigin(request, env);
            if (!iceOrigin.allowed) return jsonError("Origin tidak diizinkan.", 403);
            return await handleIceRequest(request, env);
        }

        if (url.pathname.startsWith("/api/meet/sfu/")) {
            return await handleMeetSfuRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/meet/room/")) {
            const originCheck = isAllowedOrigin(request, env);
            if (!originCheck.allowed) return jsonError("Origin tidak diizinkan.", 403);
            const rawCode = decodeURIComponent(url.pathname.slice("/api/meet/room/".length));
            const roomCode = normalizeRoomCode(rawCode);
            if (!roomCode) return jsonError("Kode ruang rapat tidak valid.", 400);
            if (!env?.MEET_ROOMS) return jsonError("Binding Durable Object MEET_ROOMS tidak tersedia.", 503);
            const id = env.MEET_ROOMS.idFromName(roomCode);
            return env.MEET_ROOMS.get(id).fetch(request);
        }

        if (url.pathname === "/api/drop/nearby" || url.pathname.startsWith("/api/drop/room/")) {
            return await handleDropRoomRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/tablesync/room/")) {
            return await handleTableSyncRoomRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/control/room/")) {
            return await handleControlRoomRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/billing/")) {
            return await handleBillingRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/dl/")) {
            return await handleDlRequest(request, env, url);
        }

        if (url.pathname.startsWith("/api/")) {
            return jsonError("Endpoint API tidak ditemukan.", 404);
        }

        if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
            return env.ASSETS.fetch(request);
        }
        return new Response("Not Found", { status: 404 });
    }
};
