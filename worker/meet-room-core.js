export const MAX_PARTICIPANTS = 8;
export const ALLOWED_REACTIONS = new Set(["👍", "👏", "❤️", "😂", "🎉", "🔥"]);

const MAX_NAME_LEN = 40;
const MAX_CHAT_LEN = 1000;
const MAX_MESSAGE_BYTES = 65536;
const ROOM_CODE_PATTERN = /^[A-Z0-9]{3,16}(?:-[A-Z0-9]{2,16}){0,2}$/;

export const DEFAULT_ICE_SERVERS = Object.freeze([
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
]);

const TURN_CACHE_TTL_MS = 300000;
let cachedMeteredTurn = { url: "", expiresAt: 0, servers: [] };

export function resetTurnCache() {
    cachedMeteredTurn = { url: "", expiresAt: 0, servers: [] };
}

function sanitizeIceEntry(entry) {
    if (!entry || typeof entry !== "object") return null;
    const urlsValid = typeof entry.urls === "string" || (Array.isArray(entry.urls) && entry.urls.every((u) => typeof u === "string"));
    if (!urlsValid) return null;
    const cleanEntry = { urls: entry.urls };
    if (typeof entry.username === "string") cleanEntry.username = entry.username;
    if (typeof entry.credential === "string") cleanEntry.credential = entry.credential;
    return cleanEntry;
}

function hasTurnEntry(servers) {
    return servers.some((s) => {
        const list = Array.isArray(s.urls) ? s.urls : [s.urls];
        return list.some((u) => typeof u === "string" && /^turns?:/i.test(u));
    });
}

export function normalizeRoomCode(raw) {
    if (typeof raw !== "string") return null;
    const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (!clean || clean.length < 3 || clean.length > 32) return null;
    if (!ROOM_CODE_PATTERN.test(clean)) return null;
    return clean;
}

export function sanitizeDisplayName(raw, fallback = "Tamu") {
    if (typeof raw !== "string") return fallback;
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LEN);
    return clean || fallback;
}

export async function getIceServers(env, fetchImpl = fetch) {
    const servers = DEFAULT_ICE_SERVERS.map((s) => ({ ...s }));

    const meteredUrl = typeof env?.METERED_TURN_URL === "string" ? env.METERED_TURN_URL.trim() : "";
    if (meteredUrl) {
        const now = Date.now();
        if (cachedMeteredTurn.url === meteredUrl && cachedMeteredTurn.expiresAt > now && cachedMeteredTurn.servers.length > 0) {
            servers.push(...cachedMeteredTurn.servers.map((s) => ({ ...s })));
        } else {
            try {
                const res = await fetchImpl(meteredUrl, { headers: { Accept: "application/json" } });
                if (res.ok) {
                    const parsed = await res.json();
                    if (Array.isArray(parsed)) {
                        const dynamic = parsed.map(sanitizeIceEntry).filter(Boolean);
                        if (dynamic.length > 0) {
                            cachedMeteredTurn = { url: meteredUrl, expiresAt: now + TURN_CACHE_TTL_MS, servers: dynamic };
                            servers.push(...dynamic.map((s) => ({ ...s })));
                        }
                    }
                }
            } catch {}
        }
    }

    const simpleTurnUrl = typeof env?.TURN_URL === "string" ? env.TURN_URL.trim() : "";
    if (simpleTurnUrl) {
        const urls = simpleTurnUrl.split(/[\n,;]+/).map((u) => u.trim()).filter(Boolean);
        const username = typeof env?.TURN_USERNAME === "string" ? env.TURN_USERNAME.trim() : "";
        const credential = typeof env?.TURN_CREDENTIAL === "string" ? env.TURN_CREDENTIAL.trim() : "";
        for (const u of urls) {
            const entry = { urls: u };
            if (username) entry.username = username;
            if (credential) entry.credential = credential;
            servers.push(entry);
        }
    }

    const rawTurn = env?.TURN_ICE_SERVERS;
    if (typeof rawTurn === "string" && rawTurn.trim()) {
        try {
            const parsed = JSON.parse(rawTurn);
            if (Array.isArray(parsed)) {
                for (const entry of parsed) {
                    const clean = sanitizeIceEntry(entry);
                    if (clean) servers.push(clean);
                }
            }
        } catch {}
    }

    return servers;
}

export async function handleIceRequest(request, env, fetchImpl = fetch) {
    if (request.method !== "GET") {
        return new Response(JSON.stringify({ error: { message: "Method tidak diizinkan." } }), {
            status: 405,
            headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET", "Cache-Control": "no-store" }
        });
    }
    const iceServers = await getIceServers(env, fetchImpl);
    return new Response(
        JSON.stringify({
            iceServers,
            turnConfigured: hasTurnEntry(iceServers),
            maxParticipants: MAX_PARTICIPANTS
        }),
        {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        }
    );
}

function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    }
    return Math.random().toString(36).slice(2, 14);
}

function safeSend(ws, payload) {
    try {
        ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
        return true;
    } catch {
        return false;
    }
}

export class MeetRoomCore {
    constructor(ctx, env, createSocketPair = null, createUpgradeResponse = null) {
        this.ctx = ctx;
        this.env = env;
        this.createSocketPair = createSocketPair || (() => new WebSocketPair());
        this.createUpgradeResponse = createUpgradeResponse || ((client) => new Response(null, { status: 101, webSocket: client }));
        if (typeof this.ctx?.setWebSocketAutoResponse === "function" && typeof WebSocketRequestResponsePair !== "undefined") {
            this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
        }
    }

    getPeers(excludeWs = null) {
        const peers = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta && meta.id) peers.push(meta);
        }
        return peers;
    }

    broadcast(payload, excludeWs = null) {
        const serialized = JSON.stringify(payload);
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            safeSend(ws, serialized);
        }
    }

    findPeerSocket(peerId) {
        if (typeof peerId !== "string" || !peerId) return null;
        const tagged = this.ctx.getWebSockets(peerId);
        if (Array.isArray(tagged) && tagged.length > 0) return tagged[0];
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (meta?.id === peerId) return ws;
        }
        return null;
    }

    async fetch(request) {
        const upgrade = request.headers.get("Upgrade");
        if (!upgrade || upgrade.toLowerCase() !== "websocket") {
            return new Response(
                JSON.stringify({
                    participants: this.ctx.getWebSockets().length,
                    maxParticipants: MAX_PARTICIPANTS
                }),
                { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
            );
        }

        const url = new URL(request.url);
        const roomCode = normalizeRoomCode(url.searchParams.get("room") || url.pathname.split("/").pop() || "") || "METEOR";
        const pair = this.createSocketPair();
        const client = pair[0] || pair.client;
        const server = pair[1] || pair.server;

        const existingSockets = this.ctx.getWebSockets();
        if (existingSockets.length >= MAX_PARTICIPANTS) {
            this.ctx.acceptWebSocket(server);
            safeSend(server, {
                type: "error",
                code: "ROOM_FULL",
                message: `Ruang rapat penuh (maksimal ${MAX_PARTICIPANTS} peserta).`
            });
            try {
                server.close(4001, "Room full");
            } catch {
                return this.createUpgradeResponse(client);
            }
            return this.createUpgradeResponse(client);
        }

        const peerId = generateId();
        const peerMeta = {
            id: peerId,
            name: sanitizeDisplayName(url.searchParams.get("name"), `Peserta ${existingSockets.length + 1}`),
            mic: url.searchParams.get("mic") !== "0",
            cam: url.searchParams.get("cam") !== "0",
            screen: false,
            hand: false,
            joinedAt: Date.now()
        };

        this.ctx.acceptWebSocket(server, [peerId]);
        server.serializeAttachment(peerMeta);

        const existingPeers = this.getPeers(server);
        safeSend(server, {
            type: "welcome",
            selfId: peerId,
            self: peerMeta,
            roomCode,
            maxParticipants: MAX_PARTICIPANTS,
            peers: existingPeers
        });

        this.broadcast({ type: "peer-joined", peer: peerMeta }, server);
        return this.createUpgradeResponse(client);
    }

    async webSocketMessage(ws, rawMessage) {
        if (rawMessage === "ping") {
            safeSend(ws, "pong");
            return;
        }
        const text = typeof rawMessage === "string"
            ? rawMessage
            : new TextDecoder().decode(rawMessage);
        if (text.length > MAX_MESSAGE_BYTES) return;

        let msg;
        try {
            msg = JSON.parse(text);
        } catch {
            return;
        }
        if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

        if (msg.type === "ping") {
            safeSend(ws, { type: "pong", ts: Date.now() });
            return;
        }

        const sender = ws.deserializeAttachment?.();
        if (!sender || !sender.id) return;

        if (msg.type === "offer" || msg.type === "answer" || msg.type === "ice") {
            const target = this.findPeerSocket(msg.to);
            if (!target || target === ws) return;
            const forward = { type: msg.type, from: sender.id };
            if (msg.type === "ice") {
                if (!msg.candidate || typeof msg.candidate !== "object") return;
                forward.candidate = msg.candidate;
            } else {
                if (!msg.sdp || typeof msg.sdp !== "object") return;
                forward.sdp = msg.sdp;
            }
            safeSend(target, forward);
            return;
        }

        if (msg.type === "media-state") {
            const updated = {
                ...sender,
                mic: typeof msg.mic === "boolean" ? msg.mic : sender.mic,
                cam: typeof msg.cam === "boolean" ? msg.cam : sender.cam,
                screen: typeof msg.screen === "boolean" ? msg.screen : sender.screen,
                name: typeof msg.name === "string" ? sanitizeDisplayName(msg.name, sender.name) : sender.name
            };
            ws.serializeAttachment(updated);
            this.broadcast({ type: "peer-updated", peer: updated }, ws);
            return;
        }

        if (msg.type === "hand") {
            const updated = { ...sender, hand: Boolean(msg.raised) };
            ws.serializeAttachment(updated);
            this.broadcast({ type: "peer-updated", peer: updated });
            return;
        }

        if (msg.type === "reaction") {
            if (typeof msg.emoji !== "string" || !ALLOWED_REACTIONS.has(msg.emoji)) return;
            this.broadcast({
                type: "reaction",
                from: sender.id,
                name: sender.name,
                emoji: msg.emoji,
                ts: Date.now()
            });
            return;
        }

        if (msg.type === "chat") {
            if (typeof msg.text !== "string") return;
            const cleanText = msg.text.trim().slice(0, MAX_CHAT_LEN);
            if (!cleanText) return;
            this.broadcast({
                type: "chat",
                id: generateId(),
                from: sender.id,
                name: sender.name,
                text: cleanText,
                ts: Date.now()
            });
        }
    }

    async webSocketClose(ws, code = 1000, reason = "") {
        const sender = ws.deserializeAttachment?.();
        try {
            ws.close(code, reason);
        } catch {}
        if (sender?.id) {
            this.broadcast({ type: "peer-left", peerId: sender.id }, ws);
        }
    }

    async webSocketError(ws) {
        const sender = ws.deserializeAttachment?.();
        try {
            ws.close(1011, "WebSocket error");
        } catch {}
        if (sender?.id) {
            this.broadcast({ type: "peer-left", peerId: sender.id }, ws);
        }
    }
}
