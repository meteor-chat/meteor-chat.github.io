import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
    MeetRoomCore,
    MAX_PARTICIPANTS,
    normalizeRoomCode,
    getIceServers,
    handleIceRequest,
    resetTurnCache
} from "../worker/meet-room-core.js";

const { Request, Response } = globalThis;

function createMockDurableState() {
    const sockets = [];
    const tagMap = new Map();
    return {
        acceptWebSocket(ws, tags = []) {
            sockets.push(ws);
            for (const tag of tags) {
                if (!tagMap.has(tag)) tagMap.set(tag, []);
                tagMap.get(tag).push(ws);
            }
        },
        getWebSockets(tag) {
            if (tag) return (tagMap.get(tag) || []).filter((s) => !s.closed);
            return sockets.filter((s) => !s.closed);
        },
        setWebSocketAutoResponse() {}
    };
}

function createFakeSocketPair() {
    const server = {
        sent: [],
        closed: false,
        closeCode: null,
        attachment: null,
        send(data) {
            this.sent.push(typeof data === "string" && data.startsWith("{") ? JSON.parse(data) : data);
        },
        close(code = 1000) {
            this.closed = true;
            this.closeCode = code;
        },
        serializeAttachment(obj) {
            this.attachment = obj;
        },
        deserializeAttachment() {
            return this.attachment;
        }
    };
    const client = { peer: server };
    return [client, server];
}

function makeWsReq(room = "K7M-4PX", name = "Aarif", mic = "1", cam = "1") {
    return new Request(
        `https://meteor.fqh.workers.dev/api/meet/room/${room}?name=${encodeURIComponent(name)}&mic=${mic}&cam=${cam}`,
        { headers: { Upgrade: "websocket" } }
    );
}

const fakeUpgrade = (client) => ({ status: 101, webSocket: client });

describe("MeetRoomCore signaling Durable Object", () => {
    beforeEach(() => {
        resetTurnCache();
    });

    it("normalizes valid room codes and rejects invalid ones", () => {
        expect(normalizeRoomCode("k7m-4px")).toBe("k7m4px");
        expect(normalizeRoomCode("  room-2026 ")).toBe("room2026");
        expect(normalizeRoomCode("ab")).toBeNull();
        expect(normalizeRoomCode("@@@")).toBeNull();
    });

    it("returns active STUN servers without dead openrelay hosts and merges TURN secrets", async () => {
        const res = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), {});
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.maxParticipants).toBe(MAX_PARTICIPANTS);
        expect(body.turnConfigured).toBe(false);
        expect(body.iceServers.some((s) => s.urls.includes("stun.cloudflare.com"))).toBe(true);
        expect(body.iceServers.some((s) => String(s.urls).includes("openrelay.metered.ca"))).toBe(false);

        const withSimple = await getIceServers({
            TURN_URL: "turn:relay1.expressturn.com:3478,turn:relay1.expressturn.com:443?transport=tcp",
            TURN_USERNAME: "u1",
            TURN_CREDENTIAL: "p1"
        });
        expect(withSimple.some((s) => s.urls === "turn:relay1.expressturn.com:443?transport=tcp" && s.username === "u1")).toBe(true);

        const meteredRes = await handleIceRequest(
            new Request("https://meteor.fqh.workers.dev/api/meet/ice"),
            { METERED_TURN_URL: "https://app.metered.live/api/v1/turn/credentials?apiKey=test" },
            async () => new Response(JSON.stringify([{ urls: "turn:global.relay.metered.ca:443?transport=tcp", username: "m", credential: "s" }]), { status: 200 })
        );
        const meteredBody = await meteredRes.json();
        expect(meteredBody.turnConfigured).toBe(true);
        expect(meteredBody.iceServers.some((s) => s.urls === "turn:global.relay.metered.ca:443?transport=tcp")).toBe(true);
    });

    describe("Cloudflare Realtime TURN", () => {
        const cfEnv = { CF_TURN_TOKEN_ID: "key-id-123", CF_TURN_API_TOKEN: "super-secret-token" };

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("merges generated TURN servers and requests a 24 hour TTL", async () => {
            const calls = [];
            const fetchImpl = async (url, init) => {
                calls.push({ url, init });
                return new Response(JSON.stringify({
                    iceServers: [{
                        urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"],
                        username: "u",
                        credential: "c"
                    }]
                }), { status: 201 });
            };
            const res = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), cfEnv, fetchImpl);
            const body = await res.json();
            expect(body.turnConfigured).toBe(true);
            expect(body.iceServers.some((s) => Array.isArray(s.urls) && s.urls.includes("turns:turn.cloudflare.com:443?transport=tcp"))).toBe(true);
            expect(calls).toHaveLength(1);
            expect(calls[0].url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/key-id-123/credentials/generate-ice-servers");
            expect(calls[0].init.headers.Authorization).toBe("Bearer super-secret-token");
            expect(JSON.parse(calls[0].init.body).ttl).toBe(86400);
        });

        it("logs the HTTP status without the token when Cloudflare rejects the key", async () => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            const res = await handleIceRequest(
                new Request("https://meteor.fqh.workers.dev/api/meet/ice"),
                cfEnv,
                async () => new Response("unauthorized", { status: 401 })
            );
            const body = await res.json();
            expect(body.turnConfigured).toBe(false);
            expect(warn).toHaveBeenCalled();
            expect(warn.mock.calls.some((args) => args.includes(401))).toBe(true);
            const logged = JSON.stringify(warn.mock.calls);
            expect(logged).not.toContain("super-secret-token");
            expect(logged).not.toContain("key-id-123");
        });

        it("logs network errors and still returns default STUN servers", async () => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            const servers = await getIceServers(cfEnv, async () => {
                throw new Error("network down");
            });
            expect(warn).toHaveBeenCalled();
            expect(JSON.stringify(warn.mock.calls)).not.toContain("super-secret-token");
            expect(servers.some((s) => s.urls === "stun:stun.cloudflare.com:3478")).toBe(true);
            expect(servers.some((s) => /^turns?:/.test(String(s.urls)))).toBe(false);
        });
    });

    it("welcomes joining peers, notifies existing peers, and relays WebRTC offer/answer/ICE", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);

        await room.fetch(makeWsReq("K7M-4PX", "Aarif"));
        const wsA = pairs[0][1];
        expect(wsA.sent[0].type).toBe("welcome");
        expect(wsA.sent[0].peers).toEqual([]);
        const idA = wsA.sent[0].selfId;

        await room.fetch(makeWsReq("K7M-4PX", "Budi", "1", "0"));
        const wsB = pairs[1][1];
        const idB = wsB.sent[0].selfId;
        expect(wsB.sent[0].type).toBe("welcome");
        expect(wsB.sent[0].peers).toHaveLength(1);
        expect(wsB.sent[0].peers[0].name).toBe("Aarif");

        expect(wsA.sent[1]).toMatchObject({ type: "peer-joined", peer: { id: idB, name: "Budi", cam: false } });

        await room.webSocketMessage(wsA, JSON.stringify({ type: "offer", to: idB, sdp: { type: "offer", sdp: "v=0..." } }));
        expect(wsB.sent[1]).toEqual({ type: "offer", from: idA, sdp: { type: "offer", sdp: "v=0..." } });

        await room.webSocketMessage(wsB, JSON.stringify({ type: "ice", to: idA, candidate: { candidate: "cand1" } }));
        expect(wsA.sent[2]).toEqual({ type: "ice", from: idB, candidate: { candidate: "cand1" } });

        await room.webSocketMessage(wsA, JSON.stringify({ type: "chat", text: "Halo semua!" }));
        expect(wsA.sent[3]).toMatchObject({ type: "chat", from: idA, name: "Aarif", text: "Halo semua!" });
        expect(wsB.sent[2]).toMatchObject({ type: "chat", from: idA, name: "Aarif", text: "Halo semua!" });

        await room.webSocketMessage(wsB, JSON.stringify({ type: "reaction", emoji: "🔥" }));
        expect(wsA.sent[4]).toMatchObject({ type: "reaction", from: idB, emoji: "🔥" });

        await room.webSocketMessage(wsB, JSON.stringify({ type: "reaction", emoji: "<script>" }));
        expect(wsA.sent).toHaveLength(5);

        await room.webSocketClose(wsB, 1000);
        expect(wsA.sent[5]).toEqual({ type: "peer-left", peerId: idB });
    });

    it("enforces MAX_PARTICIPANTS with ROOM_FULL error and close code 4001", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);

        for (let i = 0; i < MAX_PARTICIPANTS; i++) {
            await room.fetch(makeWsReq("K7M-4PX", `User ${i + 1}`));
        }
        await room.fetch(makeWsReq("K7M-4PX", "Extra User"));
        const rejected = pairs[MAX_PARTICIPANTS][1];
        expect(rejected.sent[0]).toMatchObject({ type: "error", code: "ROOM_FULL" });
        expect(rejected.closeCode).toBe(4001);
    });

    it("evicts duplicate tab session on refresh, handles explicit leave, and prunes stale ghost peers", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);

        await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=Faqiih&sid=tab-session-1", { headers: { Upgrade: "websocket" } }));
        const ws1 = pairs[0][1];
        const id1 = ws1.sent[0].selfId;

        await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=Faqiih&sid=tab-session-1", { headers: { Upgrade: "websocket" } }));
        const ws2 = pairs[1][1];
        expect(ws1.closed).toBe(true);
        expect(ws2.sent[0].peers).toHaveLength(0);

        await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=Ghost&sid=tab-session-2", { headers: { Upgrade: "websocket" } }));
        const wsGhost = pairs[2][1];
        const ghostId = wsGhost.sent[0].selfId;
        wsGhost.serializeAttachment({ ...wsGhost.deserializeAttachment(), lastSeen: Date.now() - 60000 });

        await room.webSocketMessage(ws2, JSON.stringify({ type: "hb" }));
        expect(wsGhost.closed).toBe(true);
        expect(ws2.sent.some((m) => m.type === "peer-left" && m.peerId === ghostId)).toBe(true);

        await room.webSocketMessage(ws2, JSON.stringify({ type: "leave" }));
        expect(ws2.closed).toBe(true);
        expect(id1).not.toBe(ws2.sent[0].selfId);
    });
});
