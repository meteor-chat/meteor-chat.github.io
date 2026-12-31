import {
    APPROVAL_TTL_MS,
    MAX_PENDING_SOCKETS,
    MAX_PIN_ATTEMPTS_PER_SOCKET,
    MAX_PIN_FAILURES,
    PENDING_TTL_MS,
    applyAccess,
    isAdmitted,
    normalizeRoomState,
    recentFailures,
    rememberAdmitted,
    resetRoomAccess,
    verifyPin
} from "./meet-access.js";
import { SFU_API_BASE, isSfuConfigured } from "./meet-sfu-route.js";

export const MAX_PARTICIPANTS = 8;
export const MAX_STAGE_PARTICIPANTS = MAX_PARTICIPANTS;
export const MAX_STAGE_CAMERAS = MAX_PARTICIPANTS;
export const MAX_SFU_PARTICIPANTS = MAX_PARTICIPANTS;
export { isSfuConfigured };
export const ALLOWED_REACTIONS = new Set(["👍", "👏", "❤️", "😂", "🎉", "🔥"]);

const CONNECT_WINDOW_MS = 10000;
const MAX_CONNECTS_PER_WINDOW = 12;
const MIN_JOIN_CODE_LEN = 6;
const MIN_SID_LEN = 8;

const MAX_NAME_LEN = 40;
const MAX_CHAT_LEN = 1000;
const MAX_MESSAGE_BYTES = 65536;
const STALE_PEER_MS = 45000;
const ROOM_CODE_PATTERN = /^[a-z0-9]{3,32}$/;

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

export function hasTurnEntry(servers) {
    return servers.some((s) => {
        const list = Array.isArray(s.urls) ? s.urls : [s.urls];
        return list.some((u) => typeof u === "string" && /^turns?:/i.test(u));
    });
}

const TURN_CREDENTIAL_TTL_SEC = 300;
const CF_TURN_TTL_SEC = 86400;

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
const BOARD_BUCKET = Object.freeze({ capacity: 120, refillPerSec: 60 });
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
    const base = {
        id: meta.id,
        name: meta.name,
        device: meta.device || "desktop",
        mic: meta.mic,
        cam: meta.cam,
        screen: meta.screen,
        hand: meta.hand,
        joinedAt: meta.joinedAt
    };
    if (meta.sfuSessionId) base.sfuSessionId = meta.sfuSessionId;
    if (meta.sfuTracks) base.sfuTracks = meta.sfuTracks;
    return base;
}

export function normalizeRoomCode(raw) {
    if (typeof raw !== "string") return null;
    const clean = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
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

    const cfTurnId = typeof env?.CF_TURN_TOKEN_ID === "string" ? env.CF_TURN_TOKEN_ID.trim() : "";
    const cfTurnSecret = typeof env?.CF_TURN_API_TOKEN === "string" ? env.CF_TURN_API_TOKEN.trim() : "";
    if (cfTurnId && cfTurnSecret) {
        try {
            const res = await fetchImpl(`${SFU_API_BASE}/turn/keys/${encodeURIComponent(cfTurnId)}/credentials/generate-ice-servers`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${cfTurnSecret}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ ttl: CF_TURN_TTL_SEC })
            });
            if (res.ok) {
                const parsed = await res.json();
                const list = Array.isArray(parsed?.iceServers) ? parsed.iceServers : (Array.isArray(parsed) ? parsed : []);
                for (const entry of list) {
                    const clean = sanitizeIceEntry(entry);
                    if (clean) servers.push(clean);
                }
            } else {
                console.warn("[meet-ice] Cloudflare TURN gagal", res.status);
            }
        } catch (err) {
            console.warn("[meet-ice] Cloudflare TURN error", err?.message);
        }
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
    const sfuEnabled = isSfuConfigured(env);
    const stageMode = false;
    const maxParticipants = MAX_PARTICIPANTS;
    const maxCameras = MAX_PARTICIPANTS;
    return new Response(
        JSON.stringify({
            iceServers,
            turnConfigured: hasTurnEntry(iceServers),
            sfuEnabled,
            stageMode,
            maxParticipants,
            maxCameras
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

function isActivePeer(meta) {
    return Boolean(meta && meta.id && !meta.evicted && !meta.pending);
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
        this.roomState = null;
        this.sfuEnabled = false;
        this.stageMode = false;
        this.maxCap = MAX_PARTICIPANTS;
        this._admissionQueue = Promise.resolve();
        this.createSocketPair = createSocketPair || (() => new WebSocketPair());
        this.createUpgradeResponse = createUpgradeResponse || ((client) => new Response(null, { status: 101, webSocket: client }));
        if (typeof this.ctx?.setWebSocketAutoResponse === "function" && typeof WebSocketRequestResponsePair !== "undefined") {
            this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
        }
    }

    withAdmissionLock(fn) {
        if (typeof this.ctx?.blockConcurrencyWhile === "function") {
            return this.ctx.blockConcurrencyWhile(fn);
        }
        const run = this._admissionQueue.then(fn, fn);
        this._admissionQueue = run.catch(() => {});
        return run;
    }

    async ensureRoom() {
        if (this.roomState) return this.roomState;
        let stored = null;
        try {
            stored = await this.ctx.storage?.get?.("room");
        } catch {}
        this.roomState = normalizeRoomState(stored);
        return this.roomState;
    }

    persistRoom() {
        try {
            return Promise.resolve(this.ctx.storage?.put?.("room", this.roomState)).catch(() => {});
        } catch {
            return Promise.resolve();
        }
    }

    hostSocket() {
        const key = this.roomState?.hostKey;
        if (!key) return null;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (isActivePeer(meta) && meta.hk === key) return ws;
        }
        return null;
    }

    hostId() {
        const host = this.hostSocket();
        return host ? host.deserializeAttachment().id : "";
    }

    findPendingSocket(peerId) {
        if (typeof peerId !== "string" || !peerId) return null;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (meta?.pending && !meta.evicted && meta.id === peerId) return ws;
        }
        return null;
    }

    sendGate(ws) {
        const mode = this.roomState?.access;
        if (mode === "pin") safeSend(ws, { type: "auth-required", mode: "pin" });
        else if (mode === "approval") safeSend(ws, { type: "waiting", mode: "approval" });
    }

    notifyHostOfKnocks(onlyId = null) {
        const host = this.hostSocket();
        if (!host) return;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (!meta?.pending || meta.evicted) continue;
            if (onlyId && meta.id !== onlyId) continue;
            safeSend(host, {
                type: "knock",
                peer: { id: meta.id, name: meta.name, device: meta.device || "desktop" }
            });
        }
    }

    async refreshPending() {
        const room = this.roomState;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (!meta?.pending || meta.evicted) continue;
            if (room.access === "open") await this.admitPending(ws, meta);
            else this.sendGate(ws);
        }
        if (room.access === "approval") this.notifyHostOfKnocks();
    }

    roomSnapshot() {
        return { access: this.roomState?.access || "open", hostId: this.hostId() };
    }

    countPending() {
        let count = 0;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (meta?.pending && !meta.evicted) count++;
        }
        return count;
    }

    promoteHostIfNeeded(leaving) {
        const room = this.roomState;
        if (!room || !room.hostKey || leaving.hk !== room.hostKey) return;
        let next = null;
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (!isActivePeer(meta) || meta.id === leaving.id) continue;
            if (typeof ws.readyState === "number" && ws.readyState > 1) continue;
            if (!next || (meta.joinedAt || 0) < (next.joinedAt || 0)) next = meta;
        }
        room.hostKey = next ? next.hk || next.id : "";
        this.persistRoom();
        if (next) {
            this.broadcastRaw({ type: "room-state", ...this.roomSnapshot() });
            if (room.access === "approval") this.notifyHostOfKnocks();
        }
    }

    sendWelcome(ws, meta, peers, roomCode) {
        const cap = MAX_PARTICIPANTS;
        const sfuEnabled = Boolean(this.sfuEnabled);
        safeSend(ws, {
            type: "welcome",
            selfId: meta.id,
            self: toPublicPeer(meta),
            roomCode,
            sfuEnabled,
            stageMode: false,
            maxParticipants: cap,
            maxCameras: cap,
            peers,
            room: this.roomSnapshot()
        });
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
        if (meta?.id && !meta.pending) {
            this.broadcastRaw({ type: "peer-left", peerId: meta.id }, ws);
            if (reason !== "Replaced by reconnect") this.promoteHostIfNeeded(meta);
        } else if (meta?.id && meta.pending && this.roomState?.access === "approval") {
            const host = this.hostSocket();
            if (host) safeSend(host, { type: "knock-cancel", id: meta.id });
        }
    }

    pruneStalePeers(now = Date.now(), excludeWs = null) {
        const stale = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (!meta || meta.evicted) {
                stale.push({ ws, code: 1001, reason: "Stale" });
                continue;
            }
            const isClosed = typeof ws.readyState === "number" && ws.readyState > 1;
            const pendingTtl = this.roomState?.access === "approval" ? APPROVAL_TTL_MS : PENDING_TTL_MS;
            if (meta.pending && now - (meta.joinedAt || now) > pendingTtl) {
                stale.push({ ws, code: 4004, reason: "Auth timeout" });
                continue;
            }
            const lastSeen = meta.lastSeen || meta.joinedAt || now;
            if (isClosed || now - lastSeen > STALE_PEER_MS) {
                stale.push({ ws, code: 1001, reason: "Stale" });
            }
        }
        for (const item of stale) {
            this.evictSocket(item.ws, item.code, item.reason, now);
        }
    }

    getPeers(excludeWs = null) {
        const peers = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            if (typeof ws.readyState === "number" && ws.readyState > 1) continue;
            const meta = ws.deserializeAttachment?.();
            if (isActivePeer(meta)) {
                peers.push(toPublicPeer(meta));
            }
        }
        return peers;
    }

    countActiveCameras(excludeWs = null) {
        let count = 0;
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            if (typeof ws.readyState === "number" && ws.readyState > 1) continue;
            const meta = ws.deserializeAttachment?.();
            if (isActivePeer(meta) && meta.cam) count++;
        }
        return count;
    }

    broadcastRaw(payload, excludeWs = null) {
        const serialized = JSON.stringify(payload);
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta?.evicted || meta?.pending) continue;
            safeSend(ws, serialized);
        }
    }

    broadcast(payload, excludeWs = null) {
        const serialized = JSON.stringify(payload);
        const broken = [];
        for (const ws of this.ctx.getWebSockets()) {
            if (ws === excludeWs) continue;
            const meta = ws.deserializeAttachment?.();
            if (meta?.evicted || meta?.pending) continue;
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
            if (isActivePeer(first.deserializeAttachment?.())) return first;
        }
        for (const ws of this.ctx.getWebSockets()) {
            const meta = ws.deserializeAttachment?.();
            if (meta?.id === peerId && isActivePeer(meta)) return ws;
        }
        return null;
    }

    async fetch(request) {
        return this.withAdmissionLock(async () => {
            await this.ensureRoom();
            this.pruneStalePeers(Date.now());
            const url = new URL(request.url);
            const isMeetRoute = url.pathname.startsWith("/api/meet/");
            const sfuEnabled = isMeetRoute && isSfuConfigured(this.env);
            const stageMode = false;
            const cap = MAX_PARTICIPANTS;
            this.sfuEnabled = sfuEnabled;
            this.stageMode = stageMode;
            this.maxCap = cap;
            const upgrade = request.headers.get("Upgrade");
            if (!upgrade || upgrade.toLowerCase() !== "websocket") {
                return new Response(
                    JSON.stringify({
                        participants: this.getPeers().length,
                        sfuEnabled,
                        stageMode,
                        maxParticipants: cap,
                        maxCameras: cap
                    }),
                    { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
                );
            }

            const rawCode = normalizeRoomCode(url.searchParams.get("room") || url.pathname.split("/").pop() || "");
            const roomCode = rawCode || "meteor";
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

            if (rawCode && rawCode.length < MIN_JOIN_CODE_LEN) {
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

            if (sessionId.length >= MIN_SID_LEN) {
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

            let existingPeers = this.getPeers();
            if (existingPeers.length >= cap) {
                this.ctx.acceptWebSocket(server);
                safeSend(server, {
                    type: "error",
                    code: "ROOM_FULL",
                    message: `Ruang rapat penuh (maksimal ${cap} peserta).`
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
            const hostKey = sessionId.length >= MIN_SID_LEN ? sessionId : peerId;
            const storedMeta = { ...publicMeta, sid: sessionId, hk: hostKey, roomCode, lastSeen: now, evicted: false, pending: false };

            const room = this.roomState;
            const isEmpty = existingPeers.length === 0;
            if (isEmpty && room.hostKey !== hostKey) {
                resetRoomAccess(room, hostKey);
                await this.persistRoom();
            }

            existingPeers = this.getPeers();
            if (existingPeers.length >= cap) {
                this.ctx.acceptWebSocket(server);
                safeSend(server, {
                    type: "error",
                    code: "ROOM_FULL",
                    message: `Ruang rapat penuh (maksimal ${cap} peserta).`
                });
                try {
                    server.close(4001, "Room full");
                } catch {}
                return this.createUpgradeResponse(client);
            }

            const gated = room.access !== "open" && existingPeers.length > 0 && room.hostKey !== hostKey && !isAdmitted(room, sessionId);

            if (gated) {
                if (this.countPending() >= MAX_PENDING_SOCKETS) {
                    this.ctx.acceptWebSocket(server);
                    safeSend(server, {
                        type: "error",
                        code: "RATE_LIMITED",
                        message: "Terlalu banyak percobaan masuk. Coba lagi beberapa saat."
                    });
                    try {
                        server.close(4003, "Rate limited");
                    } catch {}
                    return this.createUpgradeResponse(client);
                }
                this.ctx.acceptWebSocket(server, [peerId]);
                server.serializeAttachment({ ...storedMeta, pending: true, attempts: 0 });
                this.sendGate(server);
                if (room.access === "approval") this.notifyHostOfKnocks(peerId);
                return this.createUpgradeResponse(client);
            }

            this.ctx.acceptWebSocket(server, [peerId]);
            server.serializeAttachment(storedMeta);
            this.sendWelcome(server, storedMeta, existingPeers, roomCode);
            this.broadcast({ type: "peer-joined", peer: publicMeta }, server);
            if (room.access === "approval" && room.hostKey === hostKey) this.notifyHostOfKnocks();
            return this.createUpgradeResponse(client);
        });
    }

    async admitPending(ws, sender) {
        return this.withAdmissionLock(async () => {
            const cap = MAX_PARTICIPANTS;
            const peers = this.getPeers(ws);
            if (peers.length >= cap) {
                safeSend(ws, {
                    type: "error",
                    code: "ROOM_FULL",
                    message: `Ruang rapat penuh (maksimal ${cap} peserta).`
                });
                this.evictSocket(ws, 4001, "Room full");
                return;
            }
            const meta = { ...sender, pending: false, attempts: 0, joinedAt: Date.now() };
            ws.serializeAttachment(meta);
            if (rememberAdmitted(this.roomState, meta.sid)) await this.persistRoom();
            this.sendWelcome(ws, meta, peers, meta.roomCode);
            this.broadcast({ type: "peer-joined", peer: toPublicPeer(meta) }, ws);
        });
    }

    async handleAuth(ws, sender, msg, now) {
        const room = this.roomState;
        if (room.access === "open" || sender.hk === room.hostKey) {
            await this.admitPending(ws, sender);
            return;
        }
        if (room.access !== "pin") return;
        const recent = recentFailures(room, now);
        if (recent.length >= MAX_PIN_FAILURES) {
            safeSend(ws, {
                type: "error",
                code: "PIN_LOCKED",
                message: "Terlalu banyak PIN salah. Coba lagi sebentar lagi."
            });
            this.evictSocket(ws, 4006, "PIN locked", now);
            return;
        }
        if (await verifyPin(room, msg.pin)) {
            await this.admitPending(ws, sender);
            return;
        }
        room.failures = [...recent, now];
        await this.persistRoom();
        const attempts = (sender.attempts || 0) + 1;
        ws.serializeAttachment({ ...sender, attempts });
        safeSend(ws, { type: "error", code: "BAD_PIN", message: "PIN salah." });
        if (attempts >= MAX_PIN_ATTEMPTS_PER_SOCKET) {
            this.evictSocket(ws, 4004, "Access denied", now);
        }
    }

    async handleSetAccess(ws, sender, msg) {
        const room = this.roomState;
        if (!room.hostKey || sender.hk !== room.hostKey) {
            safeSend(ws, { type: "error", code: "NOT_HOST", message: "Hanya host yang dapat mengubah akses ruang." });
            return;
        }
        const result = await applyAccess(room, msg.mode, msg.pin);
        if (!result.ok) {
            safeSend(ws, { type: "error", code: result.code, message: result.message });
            return;
        }
        room.admitted = [];
        for (const peerWs of this.ctx.getWebSockets()) {
            const meta = peerWs.deserializeAttachment?.();
            if (isActivePeer(meta)) rememberAdmitted(room, meta.sid);
        }
        await this.persistRoom();
        this.broadcastRaw({ type: "room-state", ...this.roomSnapshot() });
        await this.refreshPending();
    }

    async handleDecision(ws, sender, msg) {
        const room = this.roomState;
        if (!room.hostKey || sender.hk !== room.hostKey) {
            safeSend(ws, { type: "error", code: "NOT_HOST", message: "Hanya host yang dapat menyetujui peserta." });
            return;
        }
        const target = this.findPendingSocket(msg.id);
        if (!target) return;
        const targetMeta = target.deserializeAttachment();
        if (msg.type === "admit") {
            await this.admitPending(target, targetMeta);
            return;
        }
        safeSend(target, { type: "error", code: "DENIED", message: "Host menolak permintaan masuk Anda." });
        this.evictSocket(target, 4004, "Denied by host");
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

        await this.ensureRoom();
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
        const isBoard = msg.type === "board-relay";
        const bucketKey = isSignal ? "sig" : (isBoard ? "brd" : "soc");
        const bucketLimit = isSignal ? SIGNAL_BUCKET : (isBoard ? BOARD_BUCKET : SOCIAL_BUCKET);
        const verdict = consumeToken(sender.rl?.[bucketKey], now, bucketLimit);
        sender = { ...sender, lastSeen: now, rl: { ...sender.rl, [bucketKey]: verdict.bucket } };
        ws.serializeAttachment(sender);
        if (!verdict.allowed) return;

        if (sender.pending) {
            if (msg.type === "auth") await this.handleAuth(ws, sender, msg, now);
            return;
        }

        if (msg.type === "set-access") {
            await this.handleSetAccess(ws, sender, msg);
            return;
        }

        if (msg.type === "admit" || msg.type === "deny") {
            await this.handleDecision(ws, sender, msg);
            return;
        }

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
            let nextCam = typeof msg.cam === "boolean" ? msg.cam : sender.cam;
            let camRejected = false;
            if (this.stageMode && !this.sfuEnabled && nextCam && !sender.cam && this.countActiveCameras(ws) >= MAX_STAGE_CAMERAS) {
                nextCam = false;
                camRejected = true;
            }
            const updated = {
                ...sender,
                mic: typeof msg.mic === "boolean" ? msg.mic : sender.mic,
                cam: nextCam,
                screen: typeof msg.screen === "boolean" ? msg.screen : sender.screen,
                name: typeof msg.name === "string" ? sanitizeDisplayName(msg.name, sender.name) : sender.name
            };
            ws.serializeAttachment(updated);
            this.broadcast({ type: "peer-updated", peer: toPublicPeer(updated) }, ws);
            if (camRejected) {
                safeSend(ws, {
                    type: "stage-cam-limit",
                    maxCameras: MAX_STAGE_CAMERAS,
                    activeCameras: this.countActiveCameras(ws)
                });
            }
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

        if (msg.type === "sfu-publish") {
            const sfuSessionId = typeof msg.sfuSessionId === "string" ? msg.sfuSessionId.trim().slice(0, 128) : "";
            const rawTracks = msg.tracks && typeof msg.tracks === "object" ? msg.tracks : {};
            const sfuTracks = {
                audio: typeof rawTracks.audio === "string" ? rawTracks.audio.trim().slice(0, 128) : "",
                video: typeof rawTracks.video === "string" ? rawTracks.video.trim().slice(0, 128) : ""
            };
            const updated = { ...sender, sfuSessionId, sfuTracks };
            ws.serializeAttachment(updated);
            this.broadcast({ type: "peer-updated", peer: toPublicPeer(updated) }, ws);
            return;
        }

        if (msg.type === "board-relay") {
            const channel = typeof msg.channel === "string" ? msg.channel : "";
            if (!channel || msg.payload === undefined) return;
            const out = { type: "board-relay", from: sender.id, channel, payload: msg.payload };
            if (typeof msg.to === "string" && msg.to) {
                const target = this.findPeerSocket(msg.to);
                if (target && target !== ws) safeSend(target, out);
            } else {
                this.broadcastRaw(out, ws);
            }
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
        await this.ensureRoom();
        this.evictSocket(ws, code, reason);
    }

    async webSocketError(ws) {
        await this.ensureRoom();
        this.evictSocket(ws, 1011, "WebSocket error");
    }
}
