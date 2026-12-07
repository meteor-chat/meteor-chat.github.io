import { describe, it, expect } from "vitest";
import { makeRoom, msg } from "./helpers/meet-mocks.js";

const { Request } = globalThis;

async function joinControl(ctx, { name, sid, device = "desktop" }) {
    await ctx.room.fetch(new Request(
        `https://meteor.fqh.workers.dev/api/control/room/AB12CD?name=${encodeURIComponent(name)}&device=${device}&sid=${sid}`,
        { headers: { Upgrade: "websocket" } }
    ));
    const ws = ctx.pairs[ctx.pairs.length - 1][1];
    return { ws, id: ws.sent[0]?.selfId || ws.deserializeAttachment()?.id };
}

async function lockedRoom() {
    const ctx = makeRoom();
    const laptop = await joinControl(ctx, { name: "Laptop", sid: "laptop-sid" });
    await msg(laptop.ws, ctx, { type: "set-access", mode: "pin", pin: "482913" });
    return { ctx, laptop };
}

describe("control room pairing with a PIN", () => {
    it("makes the laptop host and lets it lock the room with a PIN", async () => {
        const ctx = makeRoom();
        const laptop = await joinControl(ctx, { name: "Laptop", sid: "laptop-sid" });
        expect(laptop.ws.sent[0].room).toEqual({ access: "open", hostId: laptop.id });
        await msg(laptop.ws, ctx, { type: "set-access", mode: "pin", pin: "482913" });
        expect(laptop.ws.sent.some((m) => m.type === "room-state" && m.access === "pin")).toBe(true);
    });

    it("keeps a stranger who knows only the room code out", async () => {
        const { ctx, laptop } = await lockedRoom();
        const seen = laptop.ws.sent.length;
        const stranger = await joinControl(ctx, { name: "Stranger", sid: "stranger-sid", device: "mobile" });
        expect(stranger.ws.sent[0]).toEqual({ type: "auth-required", mode: "pin" });
        expect(stranger.ws.sent.some((m) => m.type === "welcome")).toBe(false);
        expect(laptop.ws.sent.length).toBe(seen);
    });

    it("closes a connection that keeps guessing wrong PINs", async () => {
        const { ctx } = await lockedRoom();
        const stranger = await joinControl(ctx, { name: "Stranger", sid: "stranger-sid", device: "mobile" });
        for (let i = 0; i < 3; i++) await msg(stranger.ws, ctx, { type: "auth", pin: "000000" });
        expect(stranger.ws.sent.filter((m) => m.code === "BAD_PIN").length).toBe(3);
        expect(stranger.ws.closeCode).toBe(4004);
    });

    it("admits the phone with the right PIN and tells the laptop", async () => {
        const { ctx, laptop } = await lockedRoom();
        const phone = await joinControl(ctx, { name: "HP Controller", sid: "phone-sid", device: "mobile" });
        await msg(phone.ws, ctx, { type: "auth", pin: "482913" });
        const welcome = phone.ws.sent.find((m) => m.type === "welcome");
        expect(welcome.peers.map((p) => p.id)).toEqual([laptop.id]);
        const joined = laptop.ws.sent.find((m) => m.type === "peer-joined");
        expect(joined.peer.device).toBe("mobile");
    });

    it("lets a paired phone reconnect with the same session without a PIN", async () => {
        const { ctx } = await lockedRoom();
        const phone = await joinControl(ctx, { name: "HP Controller", sid: "phone-sid", device: "mobile" });
        await msg(phone.ws, ctx, { type: "auth", pin: "482913" });
        const back = await joinControl(ctx, { name: "HP Controller", sid: "phone-sid", device: "mobile" });
        expect(back.ws.sent[0].type).toBe("welcome");
    });

    it("admits an OBS clean view that carries the PIN", async () => {
        const { ctx } = await lockedRoom();
        const obs = await joinControl(ctx, { name: "OBS Clean View", sid: "obs-sid" });
        expect(obs.ws.sent[0].type).toBe("auth-required");
        await msg(obs.ws, ctx, { type: "auth", pin: "482913" });
        expect(obs.ws.sent.some((m) => m.type === "welcome")).toBe(true);
    });

    it("lets the laptop reconnect to its own locked room without a PIN", async () => {
        const { ctx } = await lockedRoom();
        const phone = await joinControl(ctx, { name: "HP Controller", sid: "phone-sid", device: "mobile" });
        await msg(phone.ws, ctx, { type: "auth", pin: "482913" });
        const back = await joinControl(ctx, { name: "Laptop", sid: "laptop-sid" });
        expect(back.ws.sent[0].type).toBe("welcome");
        expect(back.ws.sent[0].room.access).toBe("pin");
    });

    it("opens the room again once everyone leaves so the laptop must lock it again", async () => {
        const { ctx, laptop } = await lockedRoom();
        await msg(laptop.ws, ctx, { type: "leave" });
        const fresh = await joinControl(ctx, { name: "Laptop", sid: "other-laptop-sid" });
        expect(fresh.ws.sent[0].room).toEqual({ access: "open", hostId: fresh.id });
        await msg(fresh.ws, ctx, { type: "set-access", mode: "pin", pin: "111222" });
        expect(fresh.ws.sent.some((m) => m.type === "room-state" && m.access === "pin")).toBe(true);
    });
});
