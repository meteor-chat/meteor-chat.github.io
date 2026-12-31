import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { JSDOM } from "jsdom";
import { resolveStageView, computeContainedVideoRect, MeetBoardController } from "../src/meet/meet-board.js";
import { MeetRtcMesh } from "../src/meet/meet-rtc.js";

const ROOT = resolve(import.meta.dirname, "..");

describe("Meet whiteboard stage resolution & video overlay geometry", () => {
    it("hides stage tabs when only camera grid is active", () => {
        const res = resolveStageView({
            activeTab: "camera",
            boardOpen: false,
            screenSharerId: null,
            autoFocusedScreenId: null
        });
        expect(res.showTabs).toBe(false);
        expect(res.resolvedTab).toBe("camera");
    });

    it("auto-focuses screen share from camera without kicking user off an open board", () => {
        const fromCam = resolveStageView({
            activeTab: "camera",
            boardOpen: false,
            screenSharerId: "peer-1",
            autoFocusedScreenId: null
        });
        expect(fromCam.showTabs).toBe(true);
        expect(fromCam.resolvedTab).toBe("screen");
        expect(fromCam.nextAutoFocusedScreenId).toBe("peer-1");

        const fromBoard = resolveStageView({
            activeTab: "board",
            boardOpen: true,
            screenSharerId: "peer-1",
            autoFocusedScreenId: null
        });
        expect(fromBoard.showTabs).toBe(true);
        expect(fromBoard.resolvedTab).toBe("board");
    });

    it("falls back smoothly when screen share stops while board stays open", () => {
        const res = resolveStageView({
            activeTab: "screen",
            boardOpen: true,
            screenSharerId: null,
            autoFocusedScreenId: "peer-1"
        });
        expect(res.showTabs).toBe(true);
        expect(res.resolvedTab).toBe("board");

        const noBoard = resolveStageView({
            activeTab: "screen",
            boardOpen: false,
            screenSharerId: null,
            autoFocusedScreenId: "peer-1"
        });
        expect(noBoard.showTabs).toBe(false);
        expect(noBoard.resolvedTab).toBe("camera");
    });

    it("computes contained video rect accurately across 16:9 and 9:16 aspect ratios", () => {
        const portraitBox = computeContainedVideoRect(1920, 1080, 390, 600);
        expect(portraitBox.left).toBeCloseTo(0, 4);
        expect(portraitBox.width).toBeCloseTo(390, 4);
        expect(portraitBox.height).toBeCloseTo(390 * (1080 / 1920), 2);
        expect(portraitBox.top).toBeCloseTo((600 - portraitBox.height) * 0.5, 2);

        const landscapeBox = computeContainedVideoRect(720, 1280, 1000, 600);
        expect(landscapeBox.top).toBeCloseTo(0, 4);
        expect(landscapeBox.height).toBeCloseTo(600, 4);
        expect(landscapeBox.width).toBeCloseTo(600 * (720 / 1280), 2);
        expect(landscapeBox.left).toBeCloseTo((1000 - landscapeBox.width) * 0.5, 2);
    });
});

describe("MeetRtcMesh board DataChannels & MeetBoardController permissions", () => {
    it("creates board-sync, board-ephemeral, and board-files channels and dispatches messages", () => {
        const created = [];
        const originalRtc = globalThis.RTCPeerConnection;
        const originalStream = globalThis.MediaStream;
        globalThis.MediaStream = class MockMediaStream {
            addTrack() {}
        };
        globalThis.RTCPeerConnection = class MockPc {
            constructor() {
                this.iceConnectionState = "new";
                this.signalingState = "stable";
            }
            getSenders() { return []; }
            getTransceivers() { return []; }
            addTransceiver() {}
            createDataChannel(label, opts) {
                const ch = { label, opts, readyState: "open", binaryType: "", sent: [], send(v) { this.sent.push(v); } };
                created.push(ch);
                return ch;
            }
        };

        try {
            const receivedSync = [];
            const mesh = new MeetRtcMesh({
                sendSignal: () => {},
                getLocalTracks: () => ({}),
                onBoardSyncJson: (id, msg) => receivedSync.push({ id, msg })
            });
            mesh.setSelfId("self-1");
            mesh.ensurePeer("peer-2", true);
            expect(created.map((c) => c.label)).toEqual(["board-sync", "board-ephemeral", "board-files"]);

            const sentOk = mesh.sendBoardSync("peer-2", { type: "BOARD_OPEN" });
            expect(sentOk).toBe(true);
            expect(created[0].sent.length).toBe(1);

            created[0].onmessage({ data: JSON.stringify({ type: "PAGE_SET", page: 3 }) });
            expect(receivedSync).toEqual([{ id: "peer-2", msg: { type: "PAGE_SET", page: 3 } }]);
        } finally {
            globalThis.RTCPeerConnection = originalRtc;
            globalThis.MediaStream = originalStream;
        }
    });

    it("enforces host-only board opening unless allowGuestBoard is granted, and enforces guestCanDraw lock", () => {
        const html = readFileSync(resolve(ROOT, "meet.html"), "utf8");
        const dom = new JSDOM(html, { url: "https://meteor.fqh.workers.dev/meet" });
        const toasts = [];
        const sent = [];
        let ctx = {
            selfId: "guest-1",
            selfName: "Tamu",
            hostId: "host-1",
            isHost: false,
            peers: new Map(),
            participants: [],
            pinnedId: null
        };

        const controller = new MeetBoardController(dom.window.document, {
            rtc: {
                peers: new Map(),
                sendBoardSync: () => {},
                broadcastBoardSync: (m) => sent.push(m),
                broadcastBoardEphemeral: () => {}
            },
            getContext: () => ctx,
            onToast: (t) => toasts.push(t),
            onStageChange: () => {}
        });

        controller.handleFooterBoardClick();
        expect(controller.boardOpen).toBe(false);
        expect(toasts[toasts.length - 1]).toContain("Only the host");

        controller.handleSyncMessage("guest-2", { type: "BOARD_OPEN", ownerId: "guest-2" });
        expect(controller.boardOpen).toBe(false);

        controller.handleSyncMessage("host-1", { type: "BOARD_POLICY", allowGuestBoard: true, guestCanDraw: true });
        controller.handleFooterBoardClick();
        expect(controller.boardOpen).toBe(true);
        expect(sent.some((m) => m.type === "BOARD_OPEN")).toBe(true);

        controller.handleSyncMessage("host-1", { type: "BOARD_POLICY", allowGuestBoard: true, guestCanDraw: false });
        expect(controller.canDrawNow()).toBe(false);
        controller.handleSyncMessage("guest-2", { type: "STROKE_COMMIT", page: 1, stroke: { id: "s1", points: [] } });
        expect((controller.strokesByPage.get(1) || []).length).toBe(0);

        controller.handleSyncMessage("host-1", { type: "STROKE_COMMIT", page: 1, stroke: { id: "s2", points: [] } });
        expect((controller.strokesByPage.get(1) || []).length).toBe(1);
    });
});

describe("Meet DOM parity, standalone TableSync preservation, and Nov 22 standards", () => {
    it("keeps meet.html and meet/index.html identical and preserves standalone tablesync", () => {
        const meetHtml = readFileSync(resolve(ROOT, "meet.html"), "utf8");
        const meetIdxHtml = readFileSync(resolve(ROOT, "meet/index.html"), "utf8");
        expect(meetHtml).toBe(meetIdxHtml);
        expect(meetHtml).toContain('id="ctrl-board-btn"');
        expect(meetHtml).toContain('id="meet-stage-tabs"');
        expect(meetHtml).toContain('id="meet-board-stage"');
        expect(meetHtml).toContain('id="meet-screen-annotate-btn"');
        expect(meetHtml).toContain('id="meet-access-board-toggle"');

        const tsHtml = readFileSync(resolve(ROOT, "tablesync.html"), "utf8");
        const tsIdxHtml = readFileSync(resolve(ROOT, "tablesync/index.html"), "utf8");
        expect(tsHtml).toBe(tsIdxHtml);
        expect(tsHtml).toContain("./src/tablesync/tablesync-app.js");
    });

    it("passes Nov 22 standards on all touched Meet whiteboard files", () => {
        const files = [
            "src/meet/meet-rtc.js",
            "src/meet/meet-board.js",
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
