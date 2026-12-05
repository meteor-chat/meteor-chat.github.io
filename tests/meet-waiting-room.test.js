import { describe, it, expect } from "vitest";
import { MeetRoomCore } from "../worker/meet-room-core.js";
import { APPROVAL_TTL_MS, applyAccess, defaultRoomState, PENDING_TTL_MS } from "../worker/meet-access.js";
import { createFakeSocketPair, fakeUpgrade, join, makeRoom, msg } from "./helpers/meet-mocks.js";

async function approvalRoom() {
    const ctx = makeRoom();
    const host = await join(ctx, "Host");
    await msg(host.ws, ctx, { type: "set-access", mode: "approval" });
    return { ctx, host };
}

const ofType = (ws, type) => ws.sent.filter((m) => m && m.type === type);

describe("approval mode helpers", () => {
    it("accepts the approval mode and clears any PIN", async () => {
        const room = defaultRoomState();
        await applyAccess(room, "pin", "1234");
        const res = await applyAccess(room, "approval");
        expect(res.ok).toBe(true);
        expect(room.access).toBe("approval");
        expect(room.pinHash).toBe("");
        expect(room.pinSalt).toBe("");
    });
});

describe("waiting room knock flow", () => {
    it("holds a joiner in a waiting state and knocks on the host only", async () => {
        const { ctx, host } = await approvalRoom();
        const other = await join(ctx, "Other");
        const hostSeen = host.ws.sent.length;
        expect(other.ws.sent[0]).toEqual({ type: "waiting", mode: "approval" });
        expect(other.ws.sent.some((m) => m.type === "welcome")).toBe(false);
        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0]).toEqual({ type: "waiting", mode: "approval" });
        const knocks = ofType(host.ws, "knock").filter((k) => k.peer.name === "Guest");
        expect(knocks).toHaveLength(1);
        expect(knocks[0].peer).toEqual({ id: guest.id, name: "Guest", device: "desktop" });
        expect(host.ws.sent.length).toBeGreaterThan(hostSeen);
        expect(ofType(host.ws, "peer-joined")).toHaveLength(0);
        expect(ofType(other.ws, "knock")).toHaveLength(0);
        expect(ofType(guest.ws, "knock")).toHaveLength(0);
    });

    it("admits a knocker when the host approves", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        const welcome = ofType(guest.ws, "welcome")[0];
        expect(welcome.peers.map((p) => p.name)).toEqual(["Host"]);
        expect(welcome.room.access).toBe("approval");
        expect(ofType(host.ws, "peer-joined").map((m) => m.peer.name)).toEqual(["Guest"]);
        await msg(guest.ws, ctx, { type: "chat", text: "hello" });
        expect(ofType(host.ws, "chat")).toHaveLength(1);
    });

    it("rejects a knocker with DENIED and close code 4004 when the host denies", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "deny", id: guest.id });
        expect(guest.ws.sent.some((m) => m.code === "DENIED")).toBe(true);
        expect(guest.ws.closed).toBe(true);
        expect(guest.ws.closeCode).toBe(4004);
        expect(ofType(host.ws, "peer-joined")).toHaveLength(0);
        expect(ofType(host.ws, "peer-left")).toHaveLength(0);
    });

    it("lets only the host decide and never lets a knocker admit itself", async () => {
        const { ctx, host } = await approvalRoom();
        const member = await join(ctx, "Member");
        await msg(host.ws, ctx, { type: "admit", id: member.id });
        const guest = await join(ctx, "Guest");

        await msg(member.ws, ctx, { type: "admit", id: guest.id });
        expect(member.ws.sent.some((m) => m.code === "NOT_HOST")).toBe(true);
        expect(ofType(guest.ws, "welcome")).toHaveLength(0);

        await msg(guest.ws, ctx, { type: "admit", id: guest.id });
        await msg(guest.ws, ctx, { type: "auth", pin: "1234" });
        expect(ofType(guest.ws, "welcome")).toHaveLength(0);
        expect(guest.ws.closed).toBe(false);

        await msg(member.ws, ctx, { type: "deny", id: guest.id });
        expect(guest.ws.closed).toBe(false);
    });

    it("ignores decisions for unknown or already handled ids", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "admit", id: "nobody" });
        await msg(host.ws, ctx, { type: "admit", id: 42 });
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        const joinedBefore = ofType(host.ws, "peer-joined").length;
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        await msg(host.ws, ctx, { type: "deny", id: guest.id });
        expect(ofType(host.ws, "peer-joined")).toHaveLength(joinedBefore);
        expect(guest.ws.closed).toBe(false);
    });

    it("keeps a knocker out of chat, signaling, and the peer list", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        const hostSeen = host.ws.sent.length;
        await msg(host.ws, ctx, { type: "chat", text: "internal" });
        await msg(guest.ws, ctx, { type: "chat", text: "let me in" });
        await msg(guest.ws, ctx, { type: "offer", to: host.id, sdp: { type: "offer", sdp: "v=0" } });
        expect(ofType(guest.ws, "chat")).toHaveLength(0);
        expect(host.ws.sent.length).toBe(hostSeen + 1);
        expect(ofType(host.ws, "offer")).toHaveLength(0);
        expect(ctx.room.getPeers().map((p) => p.name)).toEqual(["Host"]);
    });

    it("tells the host when a knocker gives up or times out", async () => {
        const { ctx, host } = await approvalRoom();
        const quitter = await join(ctx, "Quitter");
        await msg(quitter.ws, ctx, { type: "leave" });
        expect(ofType(host.ws, "knock-cancel")).toEqual([{ type: "knock-cancel", id: quitter.id }]);

        const slow = await join(ctx, "Slow");
        slow.ws.serializeAttachment({ ...slow.ws.deserializeAttachment(), joinedAt: Date.now() - APPROVAL_TTL_MS - 1000 });
        ctx.room.pruneStalePeers(Date.now());
        expect(slow.ws.closeCode).toBe(4004);
        expect(ofType(host.ws, "knock-cancel").map((m) => m.id)).toContain(slow.id);
    });

    it("gives a knocker longer to wait than a PIN prompt", async () => {
        const { ctx } = await approvalRoom();
        const patient = await join(ctx, "Patient");
        patient.ws.serializeAttachment({ ...patient.ws.deserializeAttachment(), joinedAt: Date.now() - PENDING_TTL_MS - 1000 });
        ctx.room.pruneStalePeers(Date.now());
        expect(patient.ws.closed).toBe(false);
        expect(APPROVAL_TTL_MS).toBeGreaterThan(PENDING_TTL_MS);
    });

    it("lets an approved guest rejoin after a refresh without knocking again", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest", "guest-sid-refresh");
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        const knocksBefore = ofType(host.ws, "knock").length;
        const back = await join(ctx, "Guest", "guest-sid-refresh");
        expect(back.ws.sent[0].type).toBe("welcome");
        expect(ofType(host.ws, "knock")).toHaveLength(knocksBefore);
        const stranger = await join(ctx, "Stranger", "other-sid");
        expect(stranger.ws.sent[0]).toEqual({ type: "waiting", mode: "approval" });
    });

    it("forgets approvals when the host changes access but keeps people inside", async () => {
        const { ctx, host } = await approvalRoom();
        const inside = await join(ctx, "Inside", "inside-sid");
        await msg(host.ws, ctx, { type: "admit", id: inside.id });
        const gone = await join(ctx, "Gone", "gone-sid");
        await msg(host.ws, ctx, { type: "admit", id: gone.id });
        await msg(gone.ws, ctx, { type: "leave" });

        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "9753" });

        const goneBack = await join(ctx, "Gone", "gone-sid");
        expect(goneBack.ws.sent[0]).toEqual({ type: "auth-required", mode: "pin" });
        const insideBack = await join(ctx, "Inside", "inside-sid");
        expect(insideBack.ws.sent[0].type).toBe("welcome");
    });

    it("forgets approvals when the room empties", async () => {
        const storage = new Map();
        const ctx = makeRoom(storage);
        const host = await join(ctx, "Host", "host-a");
        await msg(host.ws, ctx, { type: "set-access", mode: "approval" });
        const guest = await join(ctx, "Guest", "guest-a");
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        expect(storage.get("room").admitted).toContain("guest-a");
        await msg(guest.ws, ctx, { type: "leave" });
        await msg(host.ws, ctx, { type: "leave" });
        const next = await join(ctx, "NextHost", "host-b");
        expect(next.ws.sent[0].room).toEqual({ access: "open", hostId: next.id });
        expect(storage.get("room").admitted).toEqual([]);
    });

    it("lets the host back in after a refresh without a knock and replays waiting knockers", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host", "host-sid-7");
        await msg(host.ws, ctx, { type: "set-access", mode: "approval" });
        const guest = await join(ctx, "Guest");
        const back = await join(ctx, "Host", "host-sid-7");
        expect(ofType(back.ws, "welcome")).toHaveLength(1);
        expect(ofType(back.ws, "knock").map((k) => k.peer.id)).toEqual([guest.id]);
    });

    it("hands outstanding knocks to the new host when the host leaves", async () => {
        const { ctx, host } = await approvalRoom();
        const member = await join(ctx, "Member");
        await msg(host.ws, ctx, { type: "admit", id: member.id });
        const guest = await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "leave" });
        expect(ofType(member.ws, "room-state").at(-1)).toEqual({ type: "room-state", access: "approval", hostId: member.id });
        expect(ofType(member.ws, "knock").map((k) => k.peer.id)).toContain(guest.id);
        await msg(member.ws, ctx, { type: "admit", id: guest.id });
        expect(ofType(guest.ws, "welcome")).toHaveLength(1);
    });

    it("reports ROOM_FULL when approving into a full room", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        for (let i = 0; i < 7; i++) {
            const filler = createFakeSocketPair()[1];
            filler.serializeAttachment({ ...host.ws.deserializeAttachment(), id: `fill${i}`, hk: `fill${i}`, sid: `fill${i}`, name: `F${i}` });
            ctx.state.acceptWebSocket(filler, [`fill${i}`]);
        }
        await msg(host.ws, ctx, { type: "admit", id: guest.id });
        expect(guest.ws.sent.some((m) => m.code === "ROOM_FULL")).toBe(true);
        expect(guest.ws.closeCode).toBe(4001);
    });
});

describe("switching access modes with people waiting", () => {
    it("admits everyone waiting when the host opens the room", async () => {
        const { ctx, host } = await approvalRoom();
        const a = await join(ctx, "A");
        const b = await join(ctx, "B");
        await msg(host.ws, ctx, { type: "set-access", mode: "open" });
        expect(ofType(a.ws, "welcome")).toHaveLength(1);
        expect(ofType(b.ws, "welcome")).toHaveLength(1);
        expect(ofType(host.ws, "peer-joined").map((m) => m.peer.name).sort()).toEqual(["A", "B"]);
    });

    it("asks waiting guests for a PIN when the host switches approval to PIN", async () => {
        const { ctx, host } = await approvalRoom();
        const guest = await join(ctx, "Guest");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "2468" });
        expect(guest.ws.sent.at(-1)).toEqual({ type: "auth-required", mode: "pin" });
        await msg(guest.ws, ctx, { type: "auth", pin: "2468" });
        expect(ofType(guest.ws, "welcome")).toHaveLength(1);
    });

    it("turns PIN prompts into knocks when the host switches PIN to approval", async () => {
        const ctx = makeRoom();
        const host = await join(ctx, "Host");
        await msg(host.ws, ctx, { type: "set-access", mode: "pin", pin: "2468" });
        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0].type).toBe("auth-required");
        await msg(host.ws, ctx, { type: "set-access", mode: "approval" });
        expect(guest.ws.sent.at(-1)).toEqual({ type: "waiting", mode: "approval" });
        expect(ofType(host.ws, "knock").map((k) => k.peer.id)).toEqual([guest.id]);
        await msg(guest.ws, ctx, { type: "auth", pin: "2468" });
        expect(ofType(guest.ws, "welcome")).toHaveLength(0);
    });

    it("keeps approval mode across Durable Object hibernation", async () => {
        const storage = new Map();
        const first = makeRoom(storage);
        const host = await join(first, "Host");
        await msg(host.ws, first, { type: "set-access", mode: "approval" });
        expect(storage.get("room").access).toBe("approval");
        const revived = new MeetRoomCore(first.state, {}, () => {
            const p = createFakeSocketPair();
            first.pairs.push(p);
            return p;
        }, fakeUpgrade);
        const ctx = { room: revived, pairs: first.pairs, state: first.state };
        const guest = await join(ctx, "Guest");
        expect(guest.ws.sent[0]).toEqual({ type: "waiting", mode: "approval" });
    });

    it("caps how many knockers can wait at once", async () => {
        const { ctx } = await approvalRoom();
        const waiting = [];
        for (let i = 0; i < 8; i++) waiting.push(await join(ctx, `K${i}`));
        const extra = await join(ctx, "Extra");
        expect(waiting.every((w) => w.ws.sent[0].type === "waiting")).toBe(true);
        expect(extra.ws.sent[0]).toMatchObject({ type: "error", code: "RATE_LIMITED" });
        expect(extra.ws.closeCode).toBe(4003);
    });

    it("sanitizes the name shown in a knock", async () => {
        const { ctx, host } = await approvalRoom();
        const longName = `  ${"N".repeat(80)}  `;
        await join(ctx, longName);
        const knock = ofType(host.ws, "knock").at(-1);
        expect(knock.peer.name.length).toBeLessThanOrEqual(40);
        expect(knock.peer.name).toBe("N".repeat(40));
    });
});
