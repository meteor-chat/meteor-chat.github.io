import { describe, it, expect } from "vitest";
import {
    MeetRoomCore,
    MAX_PARTICIPANTS,
    normalizeRoomCode,
    getIceServers,
    handleIceRequest
} from "../worker/meet-room-core.js";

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
    it("normalizes valid room codes and rejects invalid ones", () => {
        expect(normalizeRoomCode("k7m-4px")).toBe("K7M-4PX");
        expect(normalizeRoomCode("  room-2026 ")).toBe("ROOM-2026");
        expect(normalizeRoomCode("ab")).toBeNull();
        expect(normalizeRoomCode("@@@")).toBeNull();
    });

    it("returns free STUN servers and merges optional TURN_ICE_SERVERS secret", async () => {
        const res = handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), {});
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.maxParticipants).toBe(MAX_PARTICIPANTS);
        expect(body.iceServers.some((s) => s.urls.includes("stun.cloudflare.com"))).toBe(true);

        const withTurn = getIceServers({
            TURN_ICE_SERVERS: JSON.stringify([{ urls: "turn:relay.example:80", username: "u", credential: "p" }])
        });
        expect(withTurn.some((s) => s.urls === "turn:relay.example:80")).toBe(true);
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
});
