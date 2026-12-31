import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { handleMeetSfuRequest } from "../worker/meet-sfu-route.js";
import { MeetRoomCore, MAX_SFU_PARTICIPANTS, handleIceRequest } from "../worker/meet-room-core.js";
import { paginateParticipants, getAdaptiveVideoPreset } from "../src/meet/meet-utils.js";
import { MeetSfuClient } from "../src/meet/meet-sfu.js";
import { encodeEphemeralPacket, EPHEMERAL_TYPE } from "../src/tablesync/tablesync-protocol.js";

const ROOT = resolve(import.meta.dirname, "..");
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
    return [{ peer: server }, server];
}

describe("Cloudflare Realtime SFU Worker route & DO capacity", () => {
    it("enforces origin check, missing secret 503, path validation, and proxies SFU REST API", async () => {
        const sfuEnv = {
            ALLOWED_ORIGINS: "https://meteor.fqh.workers.dev",
            CF_SFU_APP_ID: "app_12345678",
            CF_SFU_APP_TOKEN: "secret_tok_999"
        };

        const badOrigin = await handleMeetSfuRequest(
            new Request("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/new", {
                method: "POST",
                headers: { Origin: "https://evil.example" },
                body: "{}"
            }),
            sfuEnv,
            new URL("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/new")
        );
        expect(badOrigin.status).toBe(403);

        const noSecrets = await handleMeetSfuRequest(
            new Request("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/new", {
                method: "POST",
                headers: { Origin: "https://meteor.fqh.workers.dev" },
                body: "{}"
            }),
            { ALLOWED_ORIGINS: "https://meteor.fqh.workers.dev" },
            new URL("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/new")
        );
        expect(noSecrets.status).toBe(503);

        const badSession = await handleMeetSfuRequest(
            new Request("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/../tracks/new", {
                method: "POST",
                headers: { Origin: "https://meteor.fqh.workers.dev" },
                body: "{}"
            }),
            sfuEnv,
            new URL("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/../tracks/new")
        );
        expect(badSession.status).toBe(400);

        let capturedUrl = "";
        let capturedAuth = "";
        const okRes = await handleMeetSfuRequest(
            new Request("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/sess_abcdef12/tracks/new", {
                method: "POST",
                headers: { Origin: "https://meteor.fqh.workers.dev" },
                body: JSON.stringify({ tracks: [] })
            }),
            sfuEnv,
            new URL("https://meteor.fqh.workers.dev/api/meet/sfu/sessions/sess_abcdef12/tracks/new"),
            async (url, init) => {
                capturedUrl = url;
                capturedAuth = init.headers.Authorization;
                return new Response(JSON.stringify({ sessionId: "sess_abcdef12", tracks: [] }), { status: 200 });
            }
        );
        expect(okRes.status).toBe(200);
        expect(capturedUrl).toBe("https://rtc.live.cloudflare.com/v1/apps/app_12345678/sessions/sess_abcdef12/tracks/new");
        expect(capturedAuth).toBe("Bearer secret_tok_999");
        expect(await okRes.text()).not.toContain("secret_tok_999");
    });

    it("keeps hard cap 8 while enabling sfu-publish and board-relay when SFU secrets are set", async () => {
        const sfuEnv = { CF_SFU_APP_ID: "app_12345678", CF_SFU_APP_TOKEN: "secret_tok_999" };
        const iceRes = await handleIceRequest(new Request("https://meteor.fqh.workers.dev/api/meet/ice"), sfuEnv);
        const iceJson = await iceRes.json();
        expect(iceJson.sfuEnabled).toBe(true);
        expect(iceJson.maxParticipants).toBe(MAX_SFU_PARTICIPANTS);
        expect(iceJson.maxParticipants).toBe(8);

        const state = createMockDurableState();
        const core = new MeetRoomCore(state, sfuEnv, createFakeSocketPair, (c) => ({ status: 101, webSocket: c }));

        const joined = [];
        for (let i = 0; i < 8; i++) {
            const req = new Request(`https://meteor.fqh.workers.dev/api/meet/room/BIG-500?name=User${i}`, {
                headers: { Upgrade: "websocket" }
            });
            const res = await core.fetch(req);
            joined.push(res.webSocket.peer);
        }

        const eighthWelcome = joined[7].sent.find((m) => m.type === "welcome");
        expect(eighthWelcome).toBeDefined();
        expect(eighthWelcome.sfuEnabled).toBe(true);
        expect(eighthWelcome.maxParticipants).toBe(8);
        expect(joined[7].closed).toBe(false);

        const ninthRes = await core.fetch(new Request("https://meteor.fqh.workers.dev/api/meet/room/BIG-500?name=User8", {
            headers: { Upgrade: "websocket" }
        }));
        expect(ninthRes.webSocket.peer.closed).toBe(true);
        expect(ninthRes.webSocket.peer.sent[0].code).toBe("ROOM_FULL");

        await core.webSocketMessage(joined[0], JSON.stringify({
            type: "sfu-publish",
            sfuSessionId: "sess_host_001",
            tracks: { audio: "audio-0", video: "video-0" }
        }));
        const peerUpd = joined[1].sent.find((m) => m.type === "peer-updated" && m.peer?.sfuSessionId === "sess_host_001");
        expect(peerUpd).toBeDefined();
        expect(peerUpd.peer.sfuTracks).toEqual({ audio: "audio-0", video: "video-0" });

        await core.webSocketMessage(joined[0], JSON.stringify({
            type: "board-relay",
            channel: "sync",
            payload: { type: "BOARD_OPEN" }
        }));
        const relayed = joined[2].sent.find((m) => m.type === "board-relay");
        expect(relayed?.payload).toEqual({ type: "BOARD_OPEN" });
    });
});

describe("Google-Meet-style pagination & viewport-aware MeetSfuClient subscriptions", () => {
    it("paginates 20 all-on-cam participants for mobile (4/page) and desktop (9/page) + scales adaptive presets", () => {
        const list = Array.from({ length: 20 }, (_, i) => ({
            id: `p-${i}`,
            name: `User ${i}`,
            cam: true,
            mic: true,
            screen: false
        }));
        const mob = paginateParticipants({ participants: list, page: 1, pageSize: 4 });
        expect(mob.totalPages).toBe(5);
        expect(mob.page).toBe(1);
        expect(mob.visible.length).toBe(4);
        expect(mob.visible.map((p) => p.id)).toEqual(["p-4", "p-5", "p-6", "p-7"]);

        const desk = paginateParticipants({ participants: list, page: 2, pageSize: 9 });
        expect(desk.totalPages).toBe(3);
        expect(desk.visible.length).toBe(2);

        const clamped = paginateParticipants({ participants: list, page: 99, pageSize: 9 });
        expect(clamped.page).toBe(2);

        expect(getAdaptiveVideoPreset(20).height).toBe(180);
        expect(getAdaptiveVideoPreset(12).height).toBe(270);
    });

    it("subscribes only visible-page videos + all audio and closes off-page videos on page change", async () => {
        const calls = [];
        const originalRtc = globalThis.RTCPeerConnection;
        const originalDesc = globalThis.RTCSessionDescription;
        const originalStream = globalThis.MediaStream;
        globalThis.MediaStream = class MockMediaStream {
            constructor() { this.tracks = []; }
            getTracks() { return this.tracks; }
            addTrack(t) { this.tracks.push(t); }
            removeTrack(t) { this.tracks = this.tracks.filter((x) => x !== t); }
        };
        globalThis.RTCSessionDescription = class MockDesc { constructor(d) { Object.assign(this, d); } };
        globalThis.RTCPeerConnection = class MockPc {
            constructor() { this.transceivers = []; }
            getTransceivers() { return this.transceivers; }
            addTransceiver() {
                const tr = { mid: `m${this.transceivers.length}`, sender: { replaceTrack: async () => {} }, stop() {} };
                this.transceivers.push(tr);
                return tr;
            }
            async createOffer() { return { type: "offer", sdp: "v=0" }; }
            async createAnswer() { return { type: "answer", sdp: "v=0" }; }
            async setLocalDescription(d) { this.localDescription = d; }
            async setRemoteDescription() {}
        };

        try {
            let midCounter = 0;
            const sfu = new MeetSfuClient({
                sendSignal: () => {},
                getLocalTracks: () => ({}),
                fetchImpl: async (url, init) => {
                    const body = init?.body ? JSON.parse(init.body) : {};
                    calls.push({ url, method: init?.method || "GET", body });
                    if (url.endsWith("/sessions/new")) {
                        return new Response(JSON.stringify({ sessionId: "sess_client_1" }), { status: 200 });
                    }
                    if (url.endsWith("/tracks/new")) {
                        const tracks = (body.tracks || []).map(() => ({ mid: `r${midCounter++}` }));
                        return new Response(JSON.stringify({ tracks, requiresImmediateRenegotiation: false }), { status: 200 });
                    }
                    return new Response("{}", { status: 200 });
                }
            });
            sfu.setSelfId("self-1");
            await sfu.connectSession();

            const peers = new Map([
                ["p1", { id: "p1", sfuSessionId: "sess_p1", sfuTracks: { audio: "a1", video: "v1" } }],
                ["p2", { id: "p2", sfuSessionId: "sess_p2", sfuTracks: { audio: "a2", video: "v2" } }]
            ]);

            await sfu.syncSubscriptions({ visibleVideoPeerIds: new Set(["p1"]), peers });
            const addCall1 = calls.find((c) => c.url.endsWith("/tracks/new"));
            expect(addCall1.body.tracks.map((t) => t.trackName)).toEqual(["a1", "v1", "a2"]);

            await sfu.syncSubscriptions({ visibleVideoPeerIds: new Set(["p2"]), peers });
            const closeCall = calls.find((c) => c.url.endsWith("/tracks/close"));
            expect(closeCall).toBeDefined();
            expect(closeCall.body.tracks).toEqual([{ mid: "r1" }]);

            const gotEph = [];
            sfu.onBoardEphemeralBinary = (from, buf) => gotEph.push({ from, len: buf.byteLength });
            const pkt = encodeEphemeralPacket({ msgType: EPHEMERAL_TYPE.LASER, nx: 0.4, ny: 0.6 });
            let relayedMsg = null;
            sfu.sendSignal = (m) => { relayedMsg = m; };
            sfu.broadcastBoardEphemeral(pkt);
            sfu.handleBoardRelay({ type: "board-relay", from: "p1", channel: "ephemeral", payload: relayedMsg.payload });
            expect(gotEph).toEqual([{ from: "p1", len: 14 }]);
        } finally {
            globalThis.RTCPeerConnection = originalRtc;
            globalThis.RTCSessionDescription = originalDesc;
            globalThis.MediaStream = originalStream;
        }
    });
});

describe("DOM parity & Nov 22 standards for SFU upgrade", () => {
    it("verifies meet HTML parity, pager UI, standalone tablesync, and Nov 22 standards", () => {
        const meetHtml = readFileSync(resolve(ROOT, "meet.html"), "utf8");
        const meetIdxHtml = readFileSync(resolve(ROOT, "meet/index.html"), "utf8");
        expect(meetHtml).toBe(meetIdxHtml);
        expect(meetHtml).toContain('id="meet-grid-pager"');
        expect(meetHtml).toContain('id="meet-mode-badge"');
        expect(meetHtml).toContain('id="meet-room-pill"');
        expect(meetHtml).toContain('id="lobby-speaker-select"');

        const files = [
            "worker/meet-sfu-route.js",
            "worker/index.js",
            "worker/meet-room-core.js",
            "src/meet/meet-utils.js",
            "src/meet/meet-sfu.js",
            "src/meet/meet-ui.js",
            "src/meet/meet-app.js",
            "styles/meet.css",
            "meet.html",
            "meet/index.html"
        ];
        for (const relPath of files) {
            const content = readFileSync(resolve(ROOT, relPath), "utf8");
            expect(content, relPath).not.toContain("\u2014");
            expect(content, relPath).not.toMatch(/<!--[\s\S]*?-->/);
            expect(content, relPath).not.toMatch(/\/\*[\s\S]*?\*\//);
            expect(content, relPath).not.toMatch(/font-weight:\s*(700|bold)\b/i);
            expect(content.split(/\r?\n/).length, relPath).toBeLessThanOrEqual(1000);
        }
    });
});
