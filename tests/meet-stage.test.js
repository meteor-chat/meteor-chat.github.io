import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
    MeetRoomCore,
    MAX_PARTICIPANTS,
    MAX_STAGE_PARTICIPANTS,
    MAX_STAGE_CAMERAS,
    MAX_SFU_PARTICIPANTS,
    handleIceRequest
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

function makeStageReq(code, i, cam = true) {
    const url = new URL(`https://meteor.fqh.workers.dev/api/meet/room/${code}`);
    url.searchParams.set("mode", "stage");
    url.searchParams.set("name", `Peserta ${i}`);
    url.searchParams.set("sid", `sid-stage-${i}`);
    url.searchParams.set("cam", cam ? "1" : "0");
    return new Request(url.toString(), { headers: { Upgrade: "websocket" } });
}

describe("Zero-Card P2P Smart Stage (25 participants, max 6 active cameras)", () => {
    it("returns default P2P 8 on plain ICE request, 25/6 on stage query, and 50 on SFU secrets", async () => {
        const plainRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), {});
        const plain = await plainRes.json();
        expect(plain.sfuEnabled).toBe(false);
        expect(plain.stageMode).toBe(false);
        expect(plain.maxParticipants).toBe(MAX_PARTICIPANTS);

        const stageRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice?mode=stage"), {});
        const stage = await stageRes.json();
        expect(stage.sfuEnabled).toBe(false);
        expect(stage.stageMode).toBe(true);
        expect(stage.maxParticipants).toBe(MAX_STAGE_PARTICIPANTS);
        expect(stage.maxCameras).toBe(MAX_STAGE_CAMERAS);

        const sfuEnv = { CF_SFU_APP_ID: "app_12345678", CF_SFU_APP_TOKEN: "secret_tok_999" };
        const sfuRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice?mode=stage"), sfuEnv);
        const sfu = await sfuRes.json();
        expect(sfu.sfuEnabled).toBe(true);
        expect(sfu.stageMode).toBe(false);
        expect(sfu.maxParticipants).toBe(MAX_SFU_PARTICIPANTS);
    });

    it("admits 25 peers cleanly, rejects the 26th with ROOM_FULL, and enforces 6 active cameras", async () => {
        const state = createMockDurableState();
        const room = new MeetRoomCore(state, {}, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));
        const servers = [];

        for (let i = 0; i < 25; i++) {
            const res = await room.fetch(makeStageReq("STG-25A", i, i < 10));
            const server = res.webSocket.peer;
            expect(server.closed).toBe(false);
            const welcome = server.sent.find((m) => m.type === "welcome");
            expect(welcome).toBeTruthy();
            expect(welcome.stageMode).toBe(true);
            expect(welcome.maxParticipants).toBe(25);
            expect(welcome.maxCameras).toBe(6);

            if (i < 6) {
                expect(welcome.self.cam).toBe(true);
                expect(server.sent.some((m) => m.type === "stage-cam-limit")).toBe(false);
            } else {
                expect(welcome.self.cam).toBe(false);
                if (i < 10) {
                    expect(server.sent.some((m) => m.type === "stage-cam-limit" && m.maxCameras === 6)).toBe(true);
                }
            }
            servers.push(server);
        }

        const extra = await room.fetch(makeStageReq("STG-25A", 25, false));
        expect(extra.webSocket.peer.closeCode).toBe(4001);
        expect(extra.webSocket.peer.sent[0].code).toBe("ROOM_FULL");

        const p7 = servers[6];
        p7.sent.length = 0;
        await room.webSocketMessage(p7, JSON.stringify({ type: "media-state", mic: true, cam: true, screen: false }));
        expect(p7.deserializeAttachment().cam).toBe(false);
        expect(p7.sent.some((m) => m.type === "stage-cam-limit" && m.maxCameras === 6)).toBe(true);

        const p1 = servers[0];
        await room.webSocketMessage(p1, JSON.stringify({ type: "media-state", mic: true, cam: false, screen: false }));
        expect(p1.deserializeAttachment().cam).toBe(false);

        p7.sent.length = 0;
        await room.webSocketMessage(p7, JSON.stringify({ type: "media-state", mic: true, cam: true, screen: false }));
        expect(p7.deserializeAttachment().cam).toBe(true);
        expect(p7.sent.some((m) => m.type === "stage-cam-limit")).toBe(false);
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
        expect(countActiveCameras(list, "self")).toBe(5);
        expect(canEnableCamera({ participants: list, selfId: "self", maxCameras: DEFAULT_STAGE_CAMERAS })).toBe(true);

        list[5].cam = true;
        expect(countActiveCameras(list, "self")).toBe(6);
        expect(canEnableCamera({ participants: list, selfId: "self", maxCameras: 6 })).toBe(false);

        expect(formatTransportLabel({ sfuEnabled: false, stageMode: true, maxParticipants: 25, maxCameras: 6 })).toBe("P2P • 25 (6 Cam)");
        expect(formatTransportLabel({ sfuEnabled: true, maxParticipants: 50 })).toBe("SFU • 50");
        expect(formatTransportLabel({ sfuEnabled: false, stageMode: false, maxParticipants: 8 })).toBe("P2P • 8");
        expect(formatStageLimitToast(6)).toContain("Maksimal 6 kamera aktif");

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

        const state = { sfuEnabled: false, stageMode: false, maxParticipants: 8, maxCameras: 8 };
        syncTransportState({ state, ui, info: { sfuEnabled: false, stageMode: true, maxParticipants: 25, maxCameras: 6 } });
        expect(state.stageMode).toBe(true);
        expect(state.maxParticipants).toBe(25);
        expect(state.maxCameras).toBe(6);
        expect(ui.setTransportMode).toHaveBeenCalledWith({
            sfuEnabled: false,
            stageMode: true,
            maxParticipants: 25,
            maxCameras: 6
        });
    });

    it("keeps Nov 22 standards across all modified Meet & Worker files", () => {
        const files = [
            "worker/meet-room-core.js",
            "src/meet/meet-stage.js",
            "src/meet/meet-signal.js",
            "src/meet/meet-sfu.js",
            "src/meet/meet-ui.js",
            "src/meet/meet-app.js",
            "meet.html",
            "meet/index.html"
        ];
        for (const rel of files) {
            const text = readFileSync(resolve(ROOT, rel), "utf8");
            const lines = text.split("\n").length;
            expect(lines).toBeLessThanOrEqual(1000);
            expect(text).not.toContain("\u2014");
            if (rel.endsWith(".html")) {
                expect(text).not.toContain("/*");
                expect(text).not.toContain("<!--");
            }
        }
    });
});
