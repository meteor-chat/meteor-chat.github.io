import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
    MeetRoomCore,
    MAX_PARTICIPANTS,
    MAX_STAGE_PARTICIPANTS,
    MAX_STAGE_CAMERAS,
    MAX_SFU_PARTICIPANTS,
    handleIceRequest,
    normalizeRoomCode
} from "../worker/meet-room-core.js";
import {
    DEFAULT_STAGE_CAMERAS,
    countActiveCameras,
    canEnableCamera,
    formatStageLimitToast,
    formatTransportLabel,
    disableLocalCamTrack,
    applyStageCameraLimit,
    syncTransportState
} from "../src/meet/meet-stage.js";
import { generateRoomCode, normalizeCode, extractRoomCode } from "../src/meet/meet-utils.js";

const ROOT = resolve(import.meta.dirname, "..");
const { Request, URL } = globalThis;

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
        readyState: 1,
        send(data) {
            this.sent.push(typeof data === "string" && data.startsWith("{") ? JSON.parse(data) : data);
        },
        close(code = 1000) {
            this.closed = true;
            this.readyState = 3;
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

function makeRoomReq(code, i, { stage = false, cam = true, sid } = {}) {
    const url = new URL(`https://meteor.fqh.workers.dev/api/meet/room/${code}`);
    if (stage) url.searchParams.set("mode", "stage");
    url.searchParams.set("name", `Peserta ${i}`);
    url.searchParams.set("sid", sid ?? `sid-peer-${String(i).padStart(4, "0")}`);
    url.searchParams.set("cam", cam ? "1" : "0");
    return new Request(url.toString(), { headers: { Upgrade: "websocket" } });
}

describe("Hard-locked 8-participant room capacity & lowercase alphanumeric codes", () => {
    it("locks all server capacity constants and handleIceRequest responses to 8", async () => {
        expect(MAX_PARTICIPANTS).toBe(8);
        expect(MAX_STAGE_PARTICIPANTS).toBe(8);
        expect(MAX_STAGE_CAMERAS).toBe(8);
        expect(MAX_SFU_PARTICIPANTS).toBe(8);

        const plainRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), {});
        const plain = await plainRes.json();
        expect(plain.stageMode).toBe(false);
        expect(plain.maxParticipants).toBe(8);
        expect(plain.maxCameras).toBe(8);

        const stageRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice?mode=stage"), {});
        const stage = await stageRes.json();
        expect(stage.stageMode).toBe(false);
        expect(stage.maxParticipants).toBe(8);
        expect(stage.maxCameras).toBe(8);

        const sfuEnv = { CF_SFU_APP_ID: "app_12345678", CF_SFU_APP_TOKEN: "secret_tok_999" };
        const sfuRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice?mode=stage"), sfuEnv);
        const sfu = await sfuRes.json();
        expect(sfu.stageMode).toBe(false);
        expect(sfu.maxParticipants).toBe(8);
        expect(sfu.maxCameras).toBe(8);
    });

    it("normalizes room codes strictly to lowercase alphanumeric without dashes", () => {
        expect(normalizeRoomCode("65H-C6W")).toBe("65hc6w");
        expect(normalizeRoomCode("65HC6W")).toBe("65hc6w");
        expect(normalizeRoomCode(" 65h--c6w ")).toBe("65hc6w");
        expect(normalizeCode("ABC-DEF")).toBe("abcdef");
        expect(extractRoomCode("https://meteor.fqh.workers.dev/meet?room=65H-C6W")).toBe("65hc6w");
        expect(extractRoomCode("65H-C6W")).toBe("65hc6w");
        const generated = generateRoomCode();
        expect(generated).toMatch(/^[a-z0-9]{6}$/);
    });

    it("blocks ?mode=stage bypass and allows all 8 peers to turn on cameras", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));

        for (let i = 0; i < 8; i++) {
            const res = await room.fetch(makeRoomReq("stg25a", i, { stage: true, cam: true }));
            const server = res.webSocket.peer;
            expect(server.closed).toBe(false);
            const welcome = server.sent.find((m) => m.type === "welcome");
            expect(welcome).toBeTruthy();
            expect(welcome.stageMode).toBe(false);
            expect(welcome.maxParticipants).toBe(8);
            expect(welcome.maxCameras).toBe(8);
            expect(welcome.self.cam).toBe(true);
            expect(server.sent.some((m) => m.type === "stage-cam-limit")).toBe(false);
        }

        for (let i = 8; i < 11; i++) {
            const res = await room.fetch(makeRoomReq("stg25a", i, { stage: i % 2 === 0, cam: true }));
            const server = res.webSocket.peer;
            expect(server.closed).toBe(true);
            expect(server.closeCode).toBe(4001);
            expect(server.sent[0].code).toBe("ROOM_FULL");
        }
        expect(room.getPeers()).toHaveLength(8);
    });

    it("serializes concurrent WebSocket upgrades so a storm of 12 admits at most 8", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));

        const results = await Promise.all(
            Array.from({ length: 12 }, (_, i) => room.fetch(makeRoomReq("storm1", i, { stage: true })))
        );
        const accepted = results.filter((r) => !r.webSocket.peer.closed);
        const rejected = results.filter((r) => r.webSocket.peer.closed);
        expect(accepted).toHaveLength(8);
        expect(rejected).toHaveLength(4);
        for (const r of rejected) {
            expect(r.webSocket.peer.sent[0].code).toBe("ROOM_FULL");
            expect(r.webSocket.peer.closeCode).toBe(4001);
        }
        expect(room.getPeers()).toHaveLength(8);
    });

    it("prevents waiting-room double-admit from exceeding 8 participants", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));

        for (let i = 0; i < 7; i++) {
            await room.fetch(makeRoomReq("wait08", i));
        }
        const pending = [];
        for (let i = 7; i < 10; i++) {
            const [, server] = createFakeSocketPair();
            const meta = {
                id: `p${i}`,
                name: `Wait ${i}`,
                sid: `sid-wait-${String(i).padStart(4, "0")}`,
                roomCode: "wait08",
                pending: true,
                evicted: false,
                cam: true,
                mic: true,
                joinedAt: Date.now()
            };
            state.acceptWebSocket(server, [meta.id]);
            server.serializeAttachment(meta);
            pending.push({ server, meta });
        }

        await Promise.all(pending.map((p) => room.admitPending(p.server, p.meta)));
        expect(room.getPeers()).toHaveLength(8);
        const fullErrors = pending.filter((p) => p.server.sent.some((m) => m.code === "ROOM_FULL"));
        expect(fullErrors).toHaveLength(2);
    });

    it("ignores short sid values so attackers cannot evict active users", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));

        const first = await room.fetch(makeRoomReq("sidchk", 1, { sid: "a" }));
        expect(first.webSocket.peer.closed).toBe(false);
        const second = await room.fetch(makeRoomReq("sidchk", 2, { sid: "a" }));
        expect(second.webSocket.peer.closed).toBe(false);
        expect(first.webSocket.peer.closed).toBe(false);
        expect(room.getPeers()).toHaveLength(2);
    });

    it("provides accurate stage helpers, UI sync, and camera cutoff", async () => {
        const list = [
            { id: "a", cam: true },
            { id: "b", cam: true },
            { id: "c", cam: true },
            { id: "d", cam: true },
            { id: "e", cam: true },
            { id: "f", cam: false },
            { id: "self", cam: false }
        ];
        expect(DEFAULT_STAGE_CAMERAS).toBe(8);
        expect(countActiveCameras(list, "self")).toBe(5);
        expect(canEnableCamera({ participants: list, selfId: "self", maxCameras: 8 })).toBe(true);

        expect(formatTransportLabel({ sfuEnabled: false, stageMode: true, maxParticipants: 8 })).toBe("P2P • 8");
        expect(formatTransportLabel({ sfuEnabled: true, maxParticipants: 8 })).toBe("SFU • 8");
        expect(formatStageLimitToast(6)).toContain("Up to 6 active cameras");

        const track = { enabled: true };
        const media = {
            camEnabled: true,
            screenActive: false,
            cameraStream: { getVideoTracks: () => [track] }
        };
        disableLocalCamTrack(media);
        expect(media.camEnabled).toBe(false);
        expect(track.enabled).toBe(false);

        media.camEnabled = true;
        track.enabled = true;
        const rtc = { replaceVideoTrack: vi.fn(async () => {}) };
        const ui = { showToast: vi.fn(), setTransportMode: vi.fn() };
        const syncLocalMediaState = vi.fn();
        await applyStageCameraLimit({ media, rtc, ui, syncLocalMediaState, maxCameras: 6 });
        expect(media.camEnabled).toBe(false);
        expect(track.enabled).toBe(false);
        expect(rtc.replaceVideoTrack).toHaveBeenCalledWith(null, media.cameraStream);
        expect(syncLocalMediaState).toHaveBeenCalledTimes(1);
        expect(ui.showToast).toHaveBeenCalledTimes(1);

        const state = { sfuEnabled: false, stageMode: true, maxParticipants: 25, maxCameras: 6 };
        syncTransportState({ state, ui, info: { sfuEnabled: false, stageMode: true, maxParticipants: 25, maxCameras: 6 } });
        expect(state.stageMode).toBe(false);
        expect(state.maxParticipants).toBe(8);
        expect(state.maxCameras).toBe(8);
        expect(ui.setTransportMode).toHaveBeenCalledWith({
            sfuEnabled: false,
            stageMode: false,
            maxParticipants: 8,
            maxCameras: 8
        });
    });

    it("keeps Nov 22 standards across all modified Meet & Worker files", () => {
        const files = [
            "worker/meet-room-core.js",
            "src/meet/meet-stage.js",
            "src/meet/meet-signal.js",
            "src/meet/meet-sfu.js",
            "src/meet/meet-utils.js",
            "src/meet/meet-app.js",
            "src/meet/meet-ui.js",
            "styles/meet.css"
        ];
        for (const rel of files) {
            const content = readFileSync(resolve(ROOT, rel), "utf8");
            expect(content, `${rel} em-dash`).not.toContain("\u2014");
            expect(content.split(/\r?\n/).length, `${rel} line limit`).toBeLessThanOrEqual(1000);
        }
    });
});
