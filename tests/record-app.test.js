import { describe, it, expect, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import {
    pickSupportedMimeType,
    patchWebmDuration,
    formatRecordTime,
    formatFileSize
} from "../src/record/record-webm-fix.js";
import { RecordAudioMixer } from "../src/record/record-audio.js";
import { shouldUseCanvas, STUDIO_BACKDROPS } from "../src/record/record-compositor.js";
import { RecordStorage } from "../src/record/record-storage.js";
import { clampTrimRange, buildExportFilename } from "../src/record/record-editor.js";
import { MeetRecordController } from "../src/meet/meet-record.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

const ROOT = resolve(import.meta.dirname, "..");

function makeSyntheticWebm(withDuration = false) {
    const scaleElem = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40];
    const durElem = withDuration ? [0x44, 0x89, 0x88, 0, 0, 0, 0, 0, 0, 0, 0] : [];
    const infoBody = [...scaleElem, ...durElem];
    const infoElem = [0x15, 0x49, 0xa9, 0x66, 0x80 | infoBody.length, ...infoBody];
    const clusterTail = [0x1f, 0x43, 0xb6, 0x75, 0x82, 0x00, 0x01];
    const segBody = [...infoElem, ...clusterTail];
    const segElem = [0x18, 0x53, 0x80, 0x67, 0x80 | segBody.length, ...segBody];
    return new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80, ...segElem])], { type: "video/webm" });
}

function readDurationFloat64(bytes) {
    for (let i = 0; i < bytes.length - 10; i++) {
        if (bytes[i] === 0x44 && bytes[i + 1] === 0x89 && bytes[i + 2] === 0x88) {
            return new DataView(bytes.buffer, bytes.byteOffset + i + 3, 8).getFloat64(0, false);
        }
    }
    return null;
}

describe("Meteor Record codecs, EBML WebM duration patcher, and formatting", () => {
    it("prefers MP4 when supported in auto mode and falls back to WebM cleanly", () => {
        const mp4First = pickSupportedMimeType("auto", {
            isTypeSupported: (m) => m.includes("mp4") || m.includes("webm")
        });
        expect(mp4First.ext).toBe("mp4");

        const webmOnly = pickSupportedMimeType("auto", {
            isTypeSupported: (m) => m === "video/webm;codecs=vp9,opus"
        });
        expect(webmOnly).toEqual({
            mimeType: "video/webm;codecs=vp9,opus",
            ext: "webm",
            label: "WebM (VP9)"
        });

        const explicitWebm = pickSupportedMimeType("webm", {
            isTypeSupported: () => true
        });
        expect(explicitWebm.ext).toBe("webm");
    });

    it("injects or updates EBML Duration in WebM blobs and leaves MP4 untouched", async () => {
        const noDur = makeSyntheticWebm(false);
        const patched = await patchWebmDuration(noDur, 4250);
        const patchedBytes = new Uint8Array(await patched.arrayBuffer());
        expect(patchedBytes.length).toBe(noDur.size + 11);
        expect(readDurationFloat64(patchedBytes)).toBeCloseTo(4250, 2);

        const withDur = makeSyntheticWebm(true);
        const updated = await patchWebmDuration(withDur, 9876);
        const updatedBytes = new Uint8Array(await updated.arrayBuffer());
        expect(updatedBytes.length).toBe(withDur.size);
        expect(readDurationFloat64(updatedBytes)).toBeCloseTo(9876, 2);

        const mp4 = new Blob([new Uint8Array([1, 2, 3])], { type: "video/mp4" });
        expect(await patchWebmDuration(mp4, 3000)).toBe(mp4);

        expect(formatRecordTime(65000)).toBe("01:05");
        expect(formatRecordTime(3661000)).toBe("01:01:01");
        expect(formatFileSize(1536)).toBe("1.5 KB");
    });
});

describe("Meteor Record AudioMixer, Compositor, Storage, and Editor utilities", () => {
    it("mixes mic and system audio safely even when display stream lacks audio", () => {
        const origAudioCtx = globalThis.AudioContext;
        const origMediaStream = globalThis.MediaStream;
        const fakeTrack = { kind: "audio", id: "mixed-aud" };
        globalThis.MediaStream = class MockMediaStream {
            constructor(tracks = []) { this.tracks = tracks; }
            getAudioTracks() { return this.tracks.filter((t) => t.kind === "audio"); }
        };
        globalThis.AudioContext = class MockAudioContext {
            constructor() { this.state = "running"; }
            resume() { return Promise.resolve(); }
            close() { return Promise.resolve(); }
            createMediaStreamDestination() { return { stream: new globalThis.MediaStream([fakeTrack]) }; }
            createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
            createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
            createAnalyser() { return { fftSize: 256, connect() {}, disconnect() {}, getByteTimeDomainData() {} }; }
        };

        try {
            const mixer = new RecordAudioMixer();
            const silentDisplay = new globalThis.MediaStream([]);
            expect(mixer.attachSystem(silentDisplay, 1)).toBe(false);
            expect(mixer.hasAudio()).toBe(false);

            const micStream = new globalThis.MediaStream([{ kind: "audio", id: "mic-1" }]);
            expect(mixer.attachMic(micStream, 1.2)).toBe(true);
            expect(mixer.hasAudio()).toBe(true);
            expect(mixer.getMixedTrack()).toBe(fakeTrack);

            mixer.setMicMuted(true);
            expect(mixer.mic.gain.gain.value).toBe(0);
            mixer.setMicMuted(false);
            expect(mixer.mic.gain.gain.value).toBe(1.2);
            mixer.dispose();
        } finally {
            globalThis.AudioContext = origAudioCtx;
            globalThis.MediaStream = origMediaStream;
        }
    });

    it("detects when canvas compositing is needed and persists chunks in storage fallback", async () => {
        expect(STUDIO_BACKDROPS.obsidian.type).toBe("gradient");
        expect(shouldUseCanvas({ mode: "screen", backdrop: "none", hasCam: false })).toBe(false);
        expect(shouldUseCanvas({ mode: "screen-cam", backdrop: "none", hasCam: true })).toBe(true);
        expect(shouldUseCanvas({ mode: "screen", backdrop: "obsidian", hasCam: false })).toBe(true);

        const storage = new RecordStorage(null);
        await storage.startSession({ id: "s1", mimeType: "video/webm", ext: "webm" });
        await storage.appendChunk("s1", 0, new Blob(["abc"], { type: "video/webm" }), 1000);
        await storage.appendChunk("s1", 1, new Blob(["defg"], { type: "video/webm" }), 2000);
        await storage.finalizeSession("s1", 2100);

        const latest = await storage.getLatestSession();
        expect(latest?.id).toBe("s1");
        expect(latest?.chunkCount).toBe(2);

        const { blob } = await storage.assembleSessionBlob("s1");
        expect(await blob.text()).toBe("abcdefg");

        await storage.deleteSession("s1");
        expect(await storage.getLatestSession()).toBeNull();
    });

    it("clamps trim ranges and formats timestamped filenames", () => {
        expect(clampTrimRange(-5, 999, 10)).toEqual({ start: 0, end: 10 });
        expect(clampTrimRange(5, 5.1, 10)).toEqual({ start: 5, end: 5.5 });
        const fixedDate = new Date(2026, 11, 7, 14, 5, 9);
        expect(buildExportFilename("mp4", "meteor-record", fixedDate)).toBe("meteor-record-20261207-140509.mp4");
    });
});

describe("Meteor Meet quick record controller & ecosystem registration", () => {
    it("starts, updates timer label, stops, and triggers local download cleanly", async () => {
        const origMedia = navigator.mediaDevices;
        const origRec = globalThis.MediaRecorder;
        const origStream = globalThis.MediaStream;
        const origCreateUrl = URL.createObjectURL;
        const origRevokeUrl = URL.revokeObjectURL;

        const fakeVideoTrack = { kind: "video", stop: vi.fn(), addEventListener: vi.fn() };
        const fakeStream = {
            getTracks: () => [fakeVideoTrack],
            getVideoTracks: () => [fakeVideoTrack],
            getAudioTracks: () => []
        };
        let createdRec = null;

        Object.defineProperty(navigator, "mediaDevices", {
            configurable: true,
            value: { getDisplayMedia: vi.fn(async () => fakeStream) }
        });
        globalThis.MediaStream = class MockStream { constructor(t = []) { this.tracks = t; } };
        globalThis.MediaRecorder = class MockRecorder {
            static isTypeSupported(m) { return m === "video/webm"; }
            constructor() {
                this.state = "inactive";
                this.listeners = new Map();
                createdRec = this;
            }
            addEventListener(ev, fn) { this.listeners.set(ev, fn); }
            start() {
                this.state = "recording";
                this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])], { type: "video/webm" }) });
            }
            stop() {
                this.state = "inactive";
                this.listeners.get("stop")?.();
            }
        };
        URL.createObjectURL = vi.fn(() => "blob:mock-rec");
        URL.revokeObjectURL = vi.fn();

        const btn = document.createElement("button");
        btn.innerHTML = `<span class="ctrl-text">Rekam</span>`;
        const toasts = [];
        const ctrl = new MeetRecordController({
            btnEl: btn,
            getRoomCode: () => "ABC-DEF",
            getMicStream: () => null,
            onToast: (m) => toasts.push(m)
        });

        try {
            await ctrl.toggle();
            expect(ctrl.recording).toBe(true);
            expect(createdRec).toBeTruthy();
            expect(btn.classList.contains("recording")).toBe(true);
            expect(toasts[0]).toContain("Local recording");

            const out = await ctrl.stop();
            expect(ctrl.recording).toBe(false);
            expect(out).toBeInstanceOf(Blob);
            expect(btn.classList.contains("recording")).toBe(false);
            expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
        } finally {
            Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
            globalThis.MediaRecorder = origRec;
            globalThis.MediaStream = origStream;
            URL.createObjectURL = origCreateUrl;
            URL.revokeObjectURL = origRevokeUrl;
        }
    });

    it("registers /record across catalog, feature-context, HTML pairs, and meets Nov 22 standards", () => {
        expect(existsSync(resolve(ROOT, "record.html"))).toBe(true);
        expect(existsSync(resolve(ROOT, "record/index.html"))).toBe(true);
        expect(readFileSync(resolve(ROOT, "record.html"), "utf8")).toBe(readFileSync(resolve(ROOT, "record/index.html"), "utf8"));
        expect(readFileSync(resolve(ROOT, "tools.html"), "utf8")).toBe(readFileSync(resolve(ROOT, "tools/index.html"), "utf8"));
        expect(readFileSync(resolve(ROOT, "meet.html"), "utf8")).toBe(readFileSync(resolve(ROOT, "meet/index.html"), "utf8"));

        const catalog = readFileSync(resolve(ROOT, "src/core/catalog.js"), "utf8");
        expect(catalog).toContain('href: "/record"');
        expect(catalog).toContain("Meteor Record");

        const ctx = getFeatureContext("bagaimana cara rekam layar di web ini?");
        expect(ctx).toContain("/record");

        const files = [
            "record.html",
            "record/index.html",
            "styles/record.css",
            "src/record/record-webm-fix.js",
            "src/record/record-audio.js",
            "src/record/record-compositor.js",
            "src/record/record-storage.js",
            "src/record/record-pip.js",
            "src/record/record-editor.js",
            "src/record/record-app.js",
            "src/meet/meet-record.js",
            "src/meet/meet-ui.js",
            "src/meet/meet-app.js",
            "meet.html",
            "meet/index.html",
            "styles/meet.css"
        ];
        const slashSlash = String.fromCharCode(47, 47);
        const slashStar = String.fromCharCode(47, 42);
        for (const rel of files) {
            const text = readFileSync(resolve(ROOT, rel), "utf8");
            expect(text.split("\n").length, rel).toBeLessThanOrEqual(1000);
            expect(text.includes("\u2014"), rel).toBe(false);
            expect(text.includes(slashStar), rel).toBe(false);
            if (rel.endsWith(".html")) {
                expect(text.includes("<!--"), rel).toBe(false);
            }
            if (rel.endsWith(".js")) {
                for (const line of text.split(/\r?\n/)) {
                    expect(line.trimStart().startsWith(slashSlash), `${rel}: ${line}`).toBe(false);
                }
            }
            if (rel === "styles/record.css") {
                expect(text).not.toMatch(/font-weight\s*:\s*(700|800|900|bold)/i);
            }
        }
    });
});
