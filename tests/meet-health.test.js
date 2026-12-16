import { describe, it, expect, vi, afterEach } from "vitest";
import { checkMeetHealth, sendAlert } from "../worker/meet-health.js";

const { Response } = globalThis;

const WEBHOOK = "https://discord.com/api/webhooks/123/secret-token";
const TURN_ICE = [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: ["turn:turn.cloudflare.com:3478"], username: "u", credential: "c" }];
const STUN_ONLY = [{ urls: "stun:stun.cloudflare.com:3478" }];

function makeDb(initial = null) {
    const db = {
        row: initial,
        writes: [],
        prepare(sql) {
            return {
                bind: (...args) => ({
                    first: async () => db.row,
                    run: async () => {
                        db.writes.push({ sql, args });
                        db.row = { turn_ok: args[0], changed_at: args[1] };
                    }
                }),
                first: async () => db.row
            };
        }
    };
    return db;
}

function setup({ row = null, ice = TURN_ICE, sendOk = true } = {}) {
    const db = makeDb(row);
    const sent = [];
    const fetchImpl = vi.fn(async (url, init) => {
        sent.push({ url, body: JSON.parse(init.body) });
        return new Response(null, { status: sendOk ? 204 : 500 });
    });
    const env = { DB: db, MEET_ALERT_WEBHOOK: WEBHOOK };
    const run = () => checkMeetHealth(env, { getIce: async () => ice, now: Date.UTC(2026, 11, 10, 9, 0, 0), fetchImpl });
    return { db, sent, run, fetchImpl };
}

describe("checkMeetHealth", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("announces monitoring on the first run and stores the state", async () => {
        const t = setup({ row: null });
        await t.run();
        expect(t.sent).toHaveLength(1);
        expect(t.sent[0].body.content).toContain("Pemantauan aktif");
        expect(t.db.row.turn_ok).toBe(1);
    });

    it("alerts when TURN goes from ok to down, with next steps", async () => {
        const t = setup({ row: { turn_ok: 1, changed_at: 1 }, ice: STUN_ONLY });
        await t.run();
        expect(t.sent).toHaveLength(1);
        const msg = t.sent[0].body.content;
        expect(msg).toContain("Relay TURN mati");
        expect(msg).toContain("meteor-meet");
        expect(msg).toContain("wrangler tail meteor");
        expect(msg).toContain("CF_TURN_TOKEN_ID");
        expect(t.db.row.turn_ok).toBe(0);
    });

    it("stays quiet while TURN remains down", async () => {
        const t = setup({ row: { turn_ok: 0, changed_at: 1 }, ice: STUN_ONLY });
        await t.run();
        expect(t.sent).toHaveLength(0);
    });

    it("alerts when TURN recovers", async () => {
        const t = setup({ row: { turn_ok: 0, changed_at: 1 }, ice: TURN_ICE });
        await t.run();
        expect(t.sent).toHaveLength(1);
        expect(t.sent[0].body.content).toContain("Relay TURN pulih");
        expect(t.db.row.turn_ok).toBe(1);
    });

    it("stays quiet while TURN remains ok", async () => {
        const t = setup({ row: { turn_ok: 1, changed_at: 1 }, ice: TURN_ICE });
        await t.run();
        expect(t.sent).toHaveLength(0);
        expect(t.db.writes).toHaveLength(0);
    });

    it("keeps the old state and does not leak the webhook when sending fails", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const t = setup({ row: { turn_ok: 1, changed_at: 1 }, ice: STUN_ONLY, sendOk: false });
        await t.run();
        expect(t.db.row.turn_ok).toBe(1);
        expect(warn).toHaveBeenCalled();
        expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-token");
    });

    it("does not throw when the webhook is missing", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const db = makeDb(null);
        await expect(checkMeetHealth({ DB: db }, { getIce: async () => TURN_ICE })).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalled();
        expect(db.row).toBeNull();
    });
});

describe("sendAlert", () => {
    it("truncates messages to the Discord limit", async () => {
        let body;
        const fetchImpl = async (url, init) => {
            body = JSON.parse(init.body);
            return new Response(null, { status: 204 });
        };
        await sendAlert({ MEET_ALERT_WEBHOOK: WEBHOOK }, { subject: "S", text: "x".repeat(5000) }, fetchImpl);
        expect(body.content.length).toBeLessThanOrEqual(2000);
    });
});
