import { DurableObject } from "cloudflare:workers";
import { handleChatRequest, isAllowedOrigin } from "./chat-proxy.js";
import { MeetRoomCore, handleIceRequest, normalizeRoomCode } from "./meet-room-core.js";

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
    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === "/api/chat") {
            return handleChatRequest(request, env);
        }

        if (url.pathname === "/api/meet/ice") {
            return await handleIceRequest(request, env);
        }

        if (url.pathname.startsWith("/api/meet/room/")) {
            const originCheck = isAllowedOrigin(request, env);
            if (!originCheck.allowed) {
                return new Response(JSON.stringify({ error: { message: "Origin tidak diizinkan." } }), {
                    status: 403,
                    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
                });
            }
            const rawCode = decodeURIComponent(url.pathname.slice("/api/meet/room/".length));
            const roomCode = normalizeRoomCode(rawCode);
            if (!roomCode) {
                return new Response(JSON.stringify({ error: { message: "Kode ruang rapat tidak valid." } }), {
                    status: 400,
                    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
                });
            }
            if (!env?.MEET_ROOMS) {
                return new Response(JSON.stringify({ error: { message: "Binding Durable Object MEET_ROOMS tidak tersedia." } }), {
                    status: 503,
                    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
                });
            }
            const id = env.MEET_ROOMS.idFromName(roomCode);
            const stub = env.MEET_ROOMS.get(id);
            return stub.fetch(request);
        }

        if (url.pathname.startsWith("/api/")) {
            return new Response(JSON.stringify({ error: { message: "Endpoint API tidak ditemukan." } }), {
                status: 404,
                headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
            });
        }

        if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
            return env.ASSETS.fetch(request);
        }
        return new Response("Not Found", { status: 404 });
    }
};
