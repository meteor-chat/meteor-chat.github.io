import { describe, it, expect } from "vitest";
import { MeetRoomCore } from "../worker/meet-room-core.js";
import {
    PENDING_TTL_MS,
    applyAccess,
    defaultRoomState,
    isValidPin,
    normalizeRoomState,
    recentFailures,
    verifyPin
} from "../worker/meet-access.js";

const { Request } = globalThis;

function createMockState(storageMap = null) {
    const sockets = [];
    const tagMap = new Map();
    const state = {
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
    if (storageMap) {
        state.storage = {
            async get(key) {
                return storageMap.get(key);
            },
            async put(key, value) {
                storageMap.set(key, JSON.parse(JSON.stringify(value)));
            }
        };
    }
    return state;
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
            this.attachment = JSON.parse(JSON.stringify(obj));
        },
        deserializeAttachment() {
            return this.attachment;
        }
    };
    return [{ peer: server }, server];
}

const fakeUpgrade = (client) => ({ status: 101, webSocket: client });

function makeRoom(storageMap = null) {
    const state = createMockState(storageMap);
    const pairs = [];
    const room = new MeetRoomCore(state, {}, () => {
        const p = createFakeSocketPair();
        pairs.push(p);
        return p;
    }, fakeUpgrade);
    return { state, pairs, room };
}

let sidCounter = 0;
async function join(ctx, name, sid) {
    const useSid = sid || `sid-${name}-${++sidCounter}`;
    await ctx.room.fetch(new Request(
        `https://meteor.fqh.workers.dev/api/meet/room/K7M-4PX?name=${encodeURIComponent(name)}&sid=${useSid}`,
        { headers: { Upgrade: "websocket" } }
    ));
    const ws = ctx.pairs[ctx.pairs.length - 1][1];
    return { ws, sid: useSid, id: ws.sent[0]?.selfId };
}

const msg = (ws, ctx, payload) => ctx.room.webSocketMessage(ws, JSON.stringify(payload));

describe("meet-access helpers", () => {
    it("validates PIN format as 4 to 8 digits", () => {
        expect(isValidPin("1234")).toBe(true);
        expect(isValidPin("12345678")).toBe(true);
        expect(isValidPin("123")).toBe(false);
        expect(isValidPin("123456789")).toBe(false);
        expect(isValidPin("12a4")).toBe(false);
        expect(isValidPin(1234)).toBe(false);
    });

    it("hashes the PIN with a random salt and verifies it without storing the PIN", async () => {
        const room = defaultRoomState();
        const res = await applyAccess(room, "pin", "246810");
        expect(res.ok).toBe(true);
        expect(room.access).toBe("pin");
        expect(JSON.stringify(room)).not.toContain("246810");
        expect(room.pinSalt.length).toBe(32);
        expect(await verifyPin(room, "246810")).toBe(true);
        expect(await verifyPin(room, "246811")).toBe(false);
        expect(await verifyPin(room, "")).toBe(false);

        const other = defaultRoomState();
        await applyAccess(other, "pin", "246810");
        expect(other.pinHash).not.toBe(room.pinHash);
    });

    it("rejects bad modes and malformed PINs and clears the PIN when opening", async () => {
        const room = defaultRoomState();
        expect((await applyAccess(room, "weird", "1234")).code).toBe("BAD_MODE");
        expect((await applyAccess(room, "pin", "12")).code).toBe("BAD_PIN_FORMAT");
        expect(room.access).toBe("open");
        await applyAccess(room, "pin", "1234");
        await applyAccess(room, "open");
        expect(room.access).toBe("open");
        expect(room.pinHash).toBe("");
        expect(await verifyPin(room, "1234")).toBe(false);
    });

    it("normalizes corrupt stored state to safe defaults and trims old failures", () => {
        expect(normalizeRoomState(null)).toEqual(defaultRoomState());
        expect(normalizeRoomState({ access: "bogus", failures: "x" }).access).toBe("open");
        const room = normalizeRoomState({ access: "pin", pinHash: "h", pinSalt: "s", failures: [1, 2, "x", 5000] });
        expect(room.failures).toEqual([1, 2, 5000]);
        expect(recentFailures({ failures: [0, 30000, 70000] }, 100000)).toEqual([70000]);
        expect(recentFailures({ failures: [40000, 40001] }, 100000)).toEqual([40001]);
    });
});

describe("room host and PIN access flow", () => {
    it("makes the first peer the host and reports the room state in welcome", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        expect(host.ws.sent[0].room).toEqual({ access: "open", hostId: host.id });
        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0].room).toEqual({ access: "open", hostId: host.id });
    });

    it("lets only the host change access and never broadcasts the PIN or its hash", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        const guest = await join(ctx, "Guest");

        await msg(guest.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        expect(guest.ws.sent.some((m) => m.code === "NOT_HOST")).toBe(true);
        expect(host.ws.sent.some((m) => m.type === "room-state")).toBe(false);

        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const stateMsg = guest.ws.sent.find((m) => m.type === "room-state");
        expect(stateMsg).toEqual({ type: "room-state", access: "pin", hostId: host.id });
        const everything = JSON.stringify([host.ws.sent, guest.ws.sent]);
        expect(everything).not.toContain("4321");
        expect(everything).not.toContain("pinHash");
        expect(everything).not.toContain("pinSalt");
    });

    it("reports a malformed PIN back to the host without changing access", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "12" });
        expect(host.ws.sent.some((m) => m.code === "BAD_PIN_FORMAT")).toBe(true);
        const late = await join(ctx, "Late");
        expect(late.ws.sent[0].type).toBe("welcome");
    });

    it("holds a joiner as pending until the right PIN arrives", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const hostSeen = host.ws.sent.length;

        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0]).toEqual({ type: "auth-required", mode: "pin" });
        expect(guest.ws.sent.some((m) => m.type === "welcome")).toBe(false);
        expect(host.ws.sent.length).toBe(hostSeen);

        await msg(host.ws, ctx, { type: "chat", text: "secret plans" });
        expect(guest.ws.sent.some((m) => m.type === "chat")).toBe(false);

        await msg(guest.ws, ctx, { type: "auth", pin: "9999" });
        expect(guest.ws.sent.some((m) => m.code === "BAD_PIN")).toBe(true);
        expect(guest.ws.closed).toBe(false);

        await msg(guest.ws, ctx, { type: "auth", pin: "4321" });
        const welcome = guest.ws.sent.find((m) => m.type === "welcome");
        expect(welcome.peers.map((p) => p.name)).toEqual(["Host"]);
        expect(welcome.room.access).toBe("pin");
        expect(host.ws.sent.some((m) => m.type === "peer-joined" && m.peer.name === "Guest")).toBe(true);
    });

    it("never relays signaling or chat from a pending socket", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const guest = await join(ctx, "Guest");
        const hostSeen = host.ws.sent.length;
        await msg(guest.ws, ctx, { type: "chat", text: "let me in" });
        await msg(guest.ws, ctx, { type: "offer", to: host.id, sdp: { type: "offer", sdp: "v=0" } });
        await msg(guest.ws, ctx, { type: "set-access", mode: "open" });
        expect(host.ws.sent.length).toBe(hostSeen);
        const probe = await join(ctx, "Probe");
        expect(probe.ws.sent[0].type).toBe("auth-required");
    });

    it("closes a socket after three wrong PINs", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const guest = await join(ctx, "Guest");
        for (let i = 0; i < 3; i++) await msg(guest.ws, ctx, { type: "auth", pin: "0000" });
        expect(guest.ws.closed).toBe(true);
        expect(guest.ws.closeCode).toBe(4004);
    });

    it("locks PIN attempts room wide after repeated failures, even for the right PIN", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        for (let i = 0; i < 4; i++) {
            const g = await join(ctx, `Bad${i}`);
            for (let k = 0; k < 3 && !g.ws.closed; k++) await msg(g.ws, ctx, { type: "auth", pin: "0000" });
        }
        const victim = await join(ctx, "Legit");
        await msg(victim.ws, ctx, { type: "auth", pin: "4321" });
        expect(victim.ws.sent.some((m) => m.code === "PIN_LOCKED")).toBe(true);
        expect(victim.ws.closeCode).toBe(4006);
        expect(victim.ws.sent.some((m) => m.type === "welcome")).toBe(false);
    });

    it("lets the host reconnect with the same session id without a PIN", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host", "host-sid-1");
        await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const back = await join(ctx, "Host", "host-sid-1");
        expect(back.ws.sent[0].type).toBe("welcome");
        expect(back.ws.sent[0].room.hostId).toBe(back.id);
        expect(back.ws.sent[0].room.access).toBe("pin");
    });

    it("drops pending sockets that never authenticate", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const guest = await join(ctx, "Guest");
        const meta = guest.ws.deserializeAttachment();
        guest.ws.serializeAttachment({ ...meta, joinedAt: Date.now() - PENDING_TTL_MS - 1000 });
        ctx.room.pruneStalePeers(Date.now());
        expect(guest.ws.closed).toBe(true);
        expect(guest.ws.closeCode).toBe(4004);
        expect(host.ws.sent.some((m) => m.type === "peer-left")).toBe(false);
    });

    it("rejects an admitted PIN holder when the room is already full", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const late = await join(ctx, "Late");
        for (let i = 0; i < 7; i++) {
            const meta = host.ws.deserializeAttachment();
            const filler = createFakeSocketPair()[1];
            filler.serializeAttachment({ ...meta, id: `fill${i}`, hk: `fill${i}`, sid: `fill${i}`, name: `F${i}` });
            ctx.state.acceptWebSocket(filler, [`fill${i}`]);
        }
        await msg(late.ws, ctx, { type: "auth", pin: "4321" });
        expect(late.ws.sent.some((m) => m.code === "ROOM_FULL")).toBe(true);
        expect(late.ws.closeCode).toBe(4001);
    });
});

describe("host succession and room lifecycle", () => {
    it("promotes the longest present peer when the host leaves and announces it", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        const second = await join(ctx, "Second");
        const third = await join(ctx, "Third");
        await msg(host.ws, ctx, { type: "leave" });
        const announce = third.ws.sent.filter((m) => m.type === "room-state");
        expect(announce.at(-1)).toEqual({ type: "room-state", access: "open", hostId: second.id });
        await msg(second.ws, ctx, { type: "set-access", mode: "pin", pin: "1357" });
        expect(third.ws.sent.filter((m) => m.type === "room-state").at(-1).access).toBe("pin");
    });

    it("resets the lock when the room empties so a stale PIN cannot trap a new meeting", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        await msg(host.ws, ctx, { type: "leave" });
        const fresh = await join(ctx, "Fresh");
        expect(fresh.ws.sent[0].type).toBe("welcome");
        expect(fresh.ws.sent[0].room).toEqual({ access: "open", hostId: fresh.id });
    });

    it("keeps the PIN when the only host refreshes with the same session id", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host", "solo-sid");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "4321" });
        const back = await join(ctx, "Host", "solo-sid");
        expect(back.ws.sent[0].room.access).toBe("pin");
    });

    it("survives Durable Object hibernation by restoring state from storage", async () => {
        const storage = new Map();
        const first = makeRoom(storage);
        const host = await join(first, "Host");
        await msg(host.ws, first, { type: "set-access", mode: "pin", pin: "4321" });
        expect(storage.get("room").access).toBe("pin");

        const revived = new MeetRoomCore(first.state, {}, () => {
            const p = createFakeSocketPair();
            first.pairs.push(p);
            return p;
        }, fakeUpgrade);
        const ctx = { room: revived, pairs: first.pairs, state: first.state };
        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0]).toEqual({ type: "auth-required", mode: "pin" });
        await msg(guest.ws, ctx, { type: "auth", pin: "4321" });
        expect(guest.ws.sent.some((m) => m.type === "welcome")).toBe(true);
    });
});
