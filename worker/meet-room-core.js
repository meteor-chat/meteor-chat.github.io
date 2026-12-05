export const MAX_PARTICIPANTS = 8;
export const ALLOWED_REACTIONS = new Set(["👍", "👏", "❤️", "😂", "🎉", "🔥"]);

const CONNECT_WINDOW_MS = 10000;
const MAX_CONNECTS_PER_WINDOW = 12;
const MIN_JOIN_CODE_LEN = 6;

const MAX_NAME_LEN = 40;
const MAX_CHAT_LEN = 1000;
const MAX_MESSAGE_BYTES = 65536;
const STALE_PEER_MS = 45000;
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

const TURN_CREDENTIAL_TTL_SEC = 300;

function bufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

export async function makeEphemeralTurnCredential(secret, ttlSec = TURN_CREDENTIAL_TTL_SEC, nowMs = Date.now(), label = "") {
    const expiry = Math.floor(nowMs / 1000) + Math.max(30, Math.floor(ttlSec));
    const username = label ? `${expiry}:${label}` : String(expiry);
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-1" },
        false,
        ["sign"]
    );
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username));
    return { username, credential: bufferToBase64(signature), expiry };
}

const SIGNAL_BUCKET = Object.freeze({ capacity: 400, refillPerSec: 150 });
const SOCIAL_BUCKET = Object.freeze({ capacity: 12, refillPerSec: 3 });
const MAX_SDP_CHARS = 40000;
const MAX_CANDIDATE_CHARS = 4000;

export function consumeToken(bucket, now, limits) {
    const prev = bucket && typeof bucket.tokens === "number" && typeof bucket.ts === "number"
        ? bucket
        : { tokens: limits.capacity, ts: now };
    const elapsedSec = Math.max(0, (now - prev.ts) / 1000);
    const tokens = Math.min(limits.capacity, prev.tokens + elapsedSec * limits.refillPerSec);
    if (tokens < 1) return { allowed: false, bucket: { tokens, ts: now } };
    return { allowed: true, bucket: { tokens: tokens - 1, ts: now } };
}

export function toPublicPeer(meta) {
    return {
        id: meta.id,
        name: meta.name,
        device: meta.device || "desktop",
        mic: meta.mic,
        cam: meta.cam,
        screen: meta.screen,
        hand: meta.hand,
        joinedAt: meta.joinedAt
    };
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

function sanitizeDeviceType(raw) {
    if (typeof raw !== "string") return "desktop";
    const clean = raw.trim().toLowerCase();
    if (clean === "mobile" || clean === "tablet" || clean === "desktop") return clean;
    return "desktop";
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
        const staticSecret = typeof env?.TURN_STATIC_SECRET === "string" ? env.TURN_STATIC_SECRET.trim() : "";
        let username = typeof env?.TURN_USERNAME === "string" ? env.TURN_USERNAME.trim() : "";
        let credential = typeof env?.TURN_CREDENTIAL === "string" ? env.TURN_CREDENTIAL.trim() : "";
        if (staticSecret) {
            try {
                const ephemeral = await makeEphemeralTurnCredential(staticSecret);
                username = ephemeral.username;
                credential = ephemeral.credential;
            } catch {}
        }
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
        this.connectTimes = [];
        this.createSocketPair = createSocketPair || (() => new WebSocketPair());
        this.createUpgradeResponse = createUpgradeResponse || ((client) => new Response(null, { status: 101, webSocket: client }));
        if (typeof this.ctx?.setWebSocketAutoResponse === "function" && typeof WebSocketRequestResponsePair !== "undefined") {
            this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
        }
    }

    evictSocket(ws, code = 1001, reason = "Stale", now = Date.now()) {
        const meta = ws.deserializeAttachment?.();
        if (meta?.evicted) return;
        if (meta) {
            try {
                ws.serializeAttachment({ ...meta, evicted: true, lastSeen: now });
            } catch {}
        }
        try {
            ws.close(code, reason);
        } catch {}
        if (meta?.id) {
            this.broadcastRaw({ type: "peer-left", peerId: meta.id }, ws);
        }
    }

    pruneStalePeers(now = Date.now(), excludeWs = null) {
        const stale = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (!meta || meta.evicted) {
                stale.push(ws);
                continue;
            }
            const isClosed = typeof ws.readyState === "number" && ws.readyState > 1;
            const lastSeen = meta.lastSeen || meta.joinedAt || now;
            if (isClosed || now - lastSeen > STALE_PEER_MS) {
                stale.push(ws);
            }
        }
        for (const ws of stale) {
            this.evictSocket(ws, 1001, "Stale", now);
        }
    }

    getPeers(excludeWs = null) {
        const peers = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            if (typeof ws.readyState === "number" && ws.readyState > 1) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta && meta.id && !meta.evicted) {
                peers.push(toPublicPeer(meta));
            }
        }
        return peers;
    }

    broadcastRaw(payload, excludeWs = null) {
        const serialized = JSON.stringify(payload);
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta?.evicted) continue;
            safeSend(ws, serialized);
        }
    }

    broadcast(payload, excludeWs = null) {
        const serialized = JSON.stringify(payload);
        const broken = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta?.evicted) continue;
            if (!safeSend(ws, serialized)) {
                broken.push(ws);
            }
        }
        for (const ws of broken) {
            this.evictSocket(ws, 1011, "Send failed");
        }
    }

    findPeerSocket(peerId) {
        if (typeof peerId !== "string" || !peerId) return null;
        const tagged = this.ctx.getWebSockets(peerId);
        if (Array.isArray(tagged) && tagged.length > 0) {
            const first = tagged[0];
            if (!first.deserializeAttachment?.()?.evicted) return first;
        }
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (meta?.id === peerId && !meta.evicted) return ws;
        }
        return null;
    }

    async fetch(request) {
        this.pruneStalePeers(Date.now());
        const upgrade = request.headers.get("Upgrade");
        if (!upgrade || upgrade.toLowerCase() !== "websocket") {
            return new Response(
                JSON.stringify({
                    participants: this.getPeers().length,
                    maxParticipants: MAX_PARTICIPANTS
                }),
                { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
            );
        }

        const url = new URL(request.url);
        const rawCode = normalizeRoomCode(url.searchParams.get("room") || url.pathname.split("/").pop() || "");
        const roomCode = rawCode || "METEOR";
        const sessionId = (url.searchParams.get("sid") || "").trim().slice(0, 64);

        const nowTs = Date.now();
        this.connectTimes = this.connectTimes.filter((t) => nowTs - t < CONNECT_WINDOW_MS);
        if (this.connectTimes.length >= MAX_CONNECTS_PER_WINDOW) {
            const rl = this.createSocketPair();
            const rlClient = rl[0] || rl.client;
            const rlServer = rl[1] || rl.server;
            this.ctx.acceptWebSocket(rlServer);
            safeSend(rlServer, {
                type: "error",
                code: "RATE_LIMITED",
                message: "Terlalu banyak percobaan masuk. Coba lagi beberapa saat."
            });
            try {
                rlServer.close(4003, "Rate limited");
            } catch {}
            return this.createUpgradeResponse(rlClient);
        }
        this.connectTimes.push(nowTs);

        const codeLen = rawCode ? rawCode.replace(/-/g, "").length : 0;
        if (rawCode && codeLen < MIN_JOIN_CODE_LEN) {
            const sc = this.createSocketPair();
            const scClient = sc[0] || sc.client;
            const scServer = sc[1] || sc.server;
            this.ctx.acceptWebSocket(scServer);
            safeSend(scServer, {
                type: "error",
                code: "WEAK_CODE",
                message: `Kode ruang terlalu pendek. Gunakan minimal ${MIN_JOIN_CODE_LEN} karakter.`
            });
            try {
                scServer.close(4005, "Weak room code");
            } catch {}
            return this.createUpgradeResponse(scClient);
        }

        if (sessionId) {
            for (const ws of this.ctx.getWebSockets()) {
                const meta = ws.deserializeAttachment?.();
                if (meta && !meta.evicted && meta.sid && meta.sid === sessionId) {
                    this.evictSocket(ws, 1000, "Replaced by reconnect");
                }
            }
        }

        const pair = this.createSocketPair();
        const client = pair[0] || pair.client;
        const server = pair[1] || pair.server;

        const existingPeers = this.getPeers();
        if (existingPeers.length >= MAX_PARTICIPANTS) {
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

        const now = Date.now();
        const peerId = generateId();
        const publicMeta = {
            id: peerId,
            name: sanitizeDisplayName(url.searchParams.get("name"), `Peserta ${existingPeers.length + 1}`),
            device: sanitizeDeviceType(url.searchParams.get("device")),
            mic: url.searchParams.get("mic") !== "0",
            cam: url.searchParams.get("cam") !== "0",
            screen: false,
            hand: false,
            joinedAt: now
        };
        const storedMeta = { ...publicMeta, sid: sessionId, lastSeen: now, evicted: false };

        this.ctx.acceptWebSocket(server, [peerId]);
        server.serializeAttachment(storedMeta);

        safeSend(server, {
            type: "welcome",
            selfId: peerId,
            self: publicMeta,
            roomCode,
            maxParticipants: MAX_PARTICIPANTS,
            peers: existingPeers
        });

        this.broadcast({ type: "peer-joined", peer: publicMeta }, server);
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

        const now = Date.now();
        let sender = ws.deserializeAttachment?.();
        if (!sender || !sender.id || sender.evicted) return;

        if (msg.type === "leave") {
            this.evictSocket(ws, 1000, "User left", now);
            return;
        }

        if (msg.type === "ping" || msg.type === "hb") {
            ws.serializeAttachment({ ...sender, lastSeen: now });
            safeSend(ws, { type: "pong", ts: now });
            this.pruneStalePeers(now, ws);
            return;
        }

        const isSignal = msg.type === "offer" || msg.type === "answer" || msg.type === "ice";
        const bucketKey = isSignal ? "sig" : "soc";
        const verdict = consumeToken(sender.rl?.[bucketKey], now, isSignal ? SIGNAL_BUCKET : SOCIAL_BUCKET);
        sender = { ...sender, lastSeen: now, rl: { ...sender.rl, [bucketKey]: verdict.bucket } };
        ws.serializeAttachment(sender);
        if (!verdict.allowed) return;

        if (isSignal) {
            const target = this.findPeerSocket(msg.to);
            if (!target || target === ws) return;
            const forward = { type: msg.type, from: sender.id };
            if (msg.type === "ice") {
                if (!msg.candidate || typeof msg.candidate !== "object") return;
                if (JSON.stringify(msg.candidate).length > MAX_CANDIDATE_CHARS) return;
                forward.candidate = msg.candidate;
            } else {
                if (!msg.sdp || typeof msg.sdp !== "object") return;
                if (JSON.stringify(msg.sdp).length > MAX_SDP_CHARS) return;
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
            this.broadcast({ type: "peer-updated", peer: toPublicPeer(updated) }, ws);
            return;
        }

        if (msg.type === "hand") {
            const updated = { ...sender, hand: Boolean(msg.raised) };
            ws.serializeAttachment(updated);
            this.broadcast({ type: "peer-updated", peer: toPublicPeer(updated) });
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
        this.evictSocket(ws, code, reason);
    }

    async webSocketError(ws) {
        this.evictSocket(ws, 1011, "WebSocket error");
    }
}
