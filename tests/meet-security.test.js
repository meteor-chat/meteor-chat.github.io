import { describe, it, expect } from "vitest";
import {
    MeetRoomCore,
    consumeToken,
    getIceServers,
    handleIceRequest,
    makeEphemeralTurnCredential,
    resetTurnCache,
    sanitizeDisplayName,
    toPublicPeer
} from "../worker/meet-room-core.js";
import { isAllowedOrigin } from "../worker/proxy-http.js";
import { appendSafeLinkedText } from "../src/meet/meet-utils.js";
import { readFileSync } from "fs";

const { Request } = globalThis;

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
    return [{ peer: server }, server];
}

const fakeUpgrade = (client) => ({ status: 101, webSocket: client });

function makeWsReq(room = "K7M-4PX", name = "Aarif") {
    return new Request(
        `https://meteor.fqh.workers.dev/api/meet/room/${room}?name=${encodeURIComponent(name)}`,
        { headers: { Upgrade: "websocket" } }
    );
}

describe("Meet security baseline (F1 TURN credential exposure)", () => {
    it("exposes TURN username and credential over the ICE endpoint when configured", async () => {
        resetTurnCache();
        const servers = await getIceServers({
            TURN_URL: "turn:relay.example.com:3478",
            TURN_USERNAME: "static-user",
            TURN_CREDENTIAL: "static-pass"
        });
        const turn = servers.find((s) => String(s.urls).startsWith("turn:"));
        expect(turn.username).toBe("static-user");
        expect(turn.credential).toBe("static-pass");
    });

    it("gates the ICE endpoint by origin so cross origin callers are rejected (Task 2)", () => {
        const foreign = new Request("https://meteor.fqh.workers.dev/api/meet/ice", {
            headers: { Origin: "https://evil.example.com" }
        });
        expect(isAllowedOrigin(foreign, {}).allowed).toBe(false);

        const sameOrigin = new Request("https://meteor.fqh.workers.dev/api/meet/ice", {
            headers: { Origin: "https://meteor.fqh.workers.dev" }
        });
        expect(isAllowedOrigin(sameOrigin, {}).allowed).toBe(true);

        const sameSite = new Request("https://meteor.fqh.workers.dev/api/meet/ice", {
            headers: { "Sec-Fetch-Site": "same-origin" }
        });
        expect(isAllowedOrigin(sameSite, {}).allowed).toBe(true);
    });

    it("keeps serving ICE data to allowed same origin callers", async () => {
        resetTurnCache();
        const res = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), {});
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.iceServers)).toBe(true);
    });

    it("wires the origin check into the ICE route in the worker router", () => {
        const src = readFileSync("worker/index.js", "utf8");
        const iceBlock = src.slice(src.indexOf("/api/meet/ice"), src.indexOf("handleIceRequest(request, env)"));
        expect(iceBlock).toContain("isAllowedOrigin");
        expect(iceBlock).toContain("Origin tidak diizinkan.");
    });
});

describe("Meet security hardening (F1 ephemeral TURN credential, Task 3)", () => {
    it("issues time limited TURN credentials when a static secret is set", async () => {
        resetTurnCache();
        const nowSec = Math.floor(Date.now() / 1000);
        const servers = await getIceServers({
            TURN_URL: "turn:relay.example.com:3478",
            TURN_STATIC_SECRET: "super-secret"
        });
        const turn = servers.find((s) => String(s.urls).startsWith("turn:"));
        expect(Number(turn.username)).toBeGreaterThan(nowSec);
        expect(typeof turn.credential).toBe("string");
        expect(turn.credential.length).toBeGreaterThan(0);
    });

    it("produces a credential that is a verifiable HMAC SHA1 of the username", async () => {
        const first = await makeEphemeralTurnCredential("super-secret", 300, 1000000);
        const again = await makeEphemeralTurnCredential("super-secret", 300, 1000000);
        expect(again.credential).toBe(first.credential);
        const later = await makeEphemeralTurnCredential("super-secret", 300, 1000000 + 400000);
        expect(later.username).not.toBe(first.username);
        expect(later.credential).not.toBe(first.credential);
    });

    it("falls back to static credentials when no secret is configured", async () => {
        resetTurnCache();
        const servers = await getIceServers({
            TURN_URL: "turn:relay.example.com:3478",
            TURN_USERNAME: "static-user",
            TURN_CREDENTIAL: "static-pass"
        });
        const turn = servers.find((s) => String(s.urls).startsWith("turn:"));
        expect(turn.username).toBe("static-user");
        expect(turn.credential).toBe("static-pass");
    });
});

describe("Meet security hardening (F2 room access control, Task 4)", () => {
    it("rejects joining with a room code shorter than the minimum length", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);
        await room.fetch(makeWsReq("ABC", "Short"));
        expect(pairs[0][1].sent[0]).toMatchObject({ type: "error", code: "WEAK_CODE" });
        expect(pairs[0][1].closeCode).toBe(4005);
    });

    it("still admits a peer with a valid length code", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);
        await room.fetch(makeWsReq("K7M-4PX", "First"));
        await room.fetch(makeWsReq("K7M-4PX", "Second"));
        expect(pairs[1][1].sent[0].type).toBe("welcome");
    });
});

describe("Meet security hardening (F3 and F4 connect flooding, Task 4)", () => {
    it("rate limits a burst of connect attempts with RATE_LIMITED and close 4003", async () => {
        const state = createMockDurableState();
        const pairs = [];
        const room = new MeetRoomCore(state, {}, () => {
            const p = createFakeSocketPair();
            pairs.push(p);
            return p;
        }, fakeUpgrade);
        for (let i = 0; i < 20; i++) {
            await room.fetch(makeWsReq("K7M-4PX", `User ${i}`));
        }
        const limited = pairs.filter((p) => p[1].sent.some((m) => m && m.code === "RATE_LIMITED"));
        expect(limited.length).toBeGreaterThan(0);
        expect(limited[0][1].closeCode).toBe(4003);
    });

    it("returns a participant count over the plain GET probe", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, fakeUpgrade);
        const res = await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX"));
        const body = await res.json();
        expect(typeof body.participants).toBe("number");
    });
});

async function joinTwo(roomOpts = {}) {
    const state = createMockDurableState();
    const pairs = [];
    const room = new MeetRoomCore(state, roomOpts, () => {
        const p = createFakeSocketPair();
        pairs.push(p);
        return p;
    }, fakeUpgrade);
    await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=Alice&sid=alice-secret-sid", { headers: { Upgrade: "websocket" } }));
    await room.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=Bob&sid=bob-secret-sid", { headers: { Upgrade: "websocket" } }));
    const wsA = pairs[0][1];
    const wsB = pairs[1][1];
    return { room, wsA, wsB, idA: wsA.sent[0].selfId, idB: wsB.sent[0].selfId };
}

describe("Meet security hardening (F3 message flooding, Task 5)", () => {
    it("drops chat floods past the social bucket while normal chat still goes through", async () => {
        const { room, wsA, wsB } = await joinTwo();
        const before = wsB.sent.length;
        for (let i = 0; i < 60; i++) {
            await room.webSocketMessage(wsA, JSON.stringify({ type: "chat", text: `spam ${i}` }));
        }
        const delivered = wsB.sent.length - before;
        expect(delivered).toBeGreaterThan(0);
        expect(delivered).toBeLessThan(30);
    });

    it("lets a legitimate ICE candidate burst through the signaling bucket", async () => {
        const { room, wsA, wsB, idB } = await joinTwo();
        const before = wsB.sent.length;
        for (let i = 0; i < 120; i++) {
            await room.webSocketMessage(wsA, JSON.stringify({ type: "ice", to: idB, candidate: { candidate: `cand ${i}` } }));
        }
        expect(wsB.sent.length - before).toBe(120);
    });

    it("drops oversized SDP and ICE candidate payloads", async () => {
        const { room, wsA, wsB, idB } = await joinTwo();
        const before = wsB.sent.length;
        await room.webSocketMessage(wsA, JSON.stringify({ type: "offer", to: idB, sdp: { type: "offer", sdp: "x".repeat(45000) } }));
        await room.webSocketMessage(wsA, JSON.stringify({ type: "ice", to: idB, candidate: { candidate: "y".repeat(5000) } }));
        expect(wsB.sent.length).toBe(before);
        await room.webSocketMessage(wsA, JSON.stringify({ type: "offer", to: idB, sdp: { type: "offer", sdp: "v=0" } }));
        expect(wsB.sent.length).toBe(before + 1);
    });

    it("refills tokens as time passes", () => {
        const limits = { capacity: 2, refillPerSec: 1 };
        let state = consumeToken(undefined, 0, limits);
        expect(state.allowed).toBe(true);
        state = consumeToken(state.bucket, 0, limits);
        expect(state.allowed).toBe(true);
        state = consumeToken(state.bucket, 0, limits);
        expect(state.allowed).toBe(false);
        state = consumeToken(state.bucket, 1500, limits);
        expect(state.allowed).toBe(true);
    });
});

describe("Meet security hardening (F6 session id leak, Task 5)", () => {
    it("never broadcasts the private session id or internal fields in peer-updated", async () => {
        const { room, wsA, wsB } = await joinTwo();
        await room.webSocketMessage(wsB, JSON.stringify({ type: "media-state", mic: false }));
        await room.webSocketMessage(wsB, JSON.stringify({ type: "hand", raised: true }));
        const updates = wsA.sent.filter((m) => m && m.type === "peer-updated");
        expect(updates.length).toBe(2);
        for (const u of updates) {
            expect(u.peer.sid).toBeUndefined();
            expect(u.peer.lastSeen).toBeUndefined();
            expect(u.peer.evicted).toBeUndefined();
            expect(u.peer.rl).toBeUndefined();
            expect(JSON.stringify(u)).not.toContain("bob-secret-sid");
        }
        expect(updates[0].peer.mic).toBe(false);
        expect(updates[1].peer.hand).toBe(true);
    });

    it("exposes only public fields through toPublicPeer", () => {
        const pub = toPublicPeer({ id: "a", name: "A", device: "mobile", mic: true, cam: false, screen: false, hand: false, joinedAt: 5, sid: "secret", lastSeen: 9, evicted: false });
        expect(Object.keys(pub).sort()).toEqual(["cam", "device", "hand", "id", "joinedAt", "mic", "name", "screen"]);
    });
});

describe("Meet security regression (F5 XSS and injection safety)", () => {
    it("sanitizes display names to plain text with length cap", () => {
        const name = sanitizeDisplayName("  <script>alert(1)</script>  ");
        expect(name).toContain("<script>");
        expect(name.length).toBeLessThanOrEqual(40);
        expect(sanitizeDisplayName("")).toBe("Tamu");
    });

    it("renders chat text as literal text and never builds script or javascript hrefs", () => {
        const container = document.createElement("div");
        appendSafeLinkedText(container, "hi <script>alert(1)</script> visit https://a.test and javascript:evil()");
        expect(container.querySelectorAll("script")).toHaveLength(0);
        const links = container.querySelectorAll("a");
        expect(links).toHaveLength(1);
        expect(links[0].getAttribute("href")).toBe("https://a.test");
        expect(links[0].getAttribute("rel")).toBe("noopener noreferrer");
        expect(container.textContent).toContain("<script>alert(1)</script>");
    });
});
