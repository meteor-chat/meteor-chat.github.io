import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import {
    generateRoomCode,
    extractRoomCode,
    buildInviteUrl,
    getInitials,
    formatDuration,
    getAdaptiveVideoPreset,
    getCapturePreset,
    getNetworkQualityProfile,
    evaluateNetworkTier,
    tuneOpusSdp,
    appendSafeLinkedText
} from "../src/meet/meet-utils.js";
import { summarizeMeetingChat } from "../src/meet/meet-ai.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

const { Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();

describe("Meteor Meet utilities", () => {
    it("generates readable XXX-XXX room codes and extracts codes from URLs or raw input", () => {
        const code = generateRoomCode();
        expect(code).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);
        expect(extractRoomCode("k7m4px")).toBe("K7M-4PX");
        expect(extractRoomCode("https://meteor.fqh.workers.dev/meet?room=k7m-4px")).toBe("K7M-4PX");
        expect(extractRoomCode("https://meteor.fqh.workers.dev/meet/ABC-DEF")).toBe("ABC-DEF");
        expect(buildInviteUrl("K7M-4PX", "https://meteor.fqh.workers.dev")).toBe("https://meteor.fqh.workers.dev/meet?room=K7M-4PX");
    });

    it("formats initials, duration, and adaptive video presets", () => {
        expect(getInitials("Aarif Rahmaan")).toBe("AR");
        expect(getInitials("Meteor")).toBe("ME");
        expect(formatDuration(65)).toBe("01:05");
        expect(formatDuration(3661)).toBe("01:01:01");
        expect(getAdaptiveVideoPreset(2).height).toBe(720);
        expect(getAdaptiveVideoPreset(4).height).toBe(480);
        expect(getAdaptiveVideoPreset(7).height).toBe(360);
    });

    it("adapts capture presets, network quality hysteresis, and Opus SDP tuning for unstable networks", () => {
        expect(getCapturePreset(2, { isMobile: true }).height).toBe(480);
        expect(getCapturePreset(2, { isMobile: false, effectiveType: "3g" }).height).toBe(360);
        expect(getCapturePreset(2, { isMobile: false, saveData: true }).height).toBe(360);
        expect(getCapturePreset(2, { isMobile: false }).height).toBe(720);

        const camLow = getNetworkQualityProfile("low", 2, false);
        expect(camLow.degradationPreference).toBe("maintain-framerate");
        expect(camLow.scaleResolutionDownBy).toBeGreaterThan(1);
        const scrLow = getNetworkQualityProfile("low", 2, true);
        expect(scrLow.degradationPreference).toBe("maintain-resolution");

        let state = { tier: "high", badStreak: 0, goodStreak: 0 };
        state = evaluateNetworkTier(state.tier, { rttMs: 320, lossPct: 6 }, state);
        expect(state.tier).toBe("high");
        state = evaluateNetworkTier(state.tier, { rttMs: 340, lossPct: 7 }, state);
        expect(state.tier).toBe("medium");

        state = evaluateNetworkTier(state.tier, { rttMs: 550, lossPct: 14 }, state);
        expect(state.tier).toBe("ultralow");

        for (let i = 0; i < 3; i++) {
            state = evaluateNetworkTier(state.tier, { rttMs: 60, lossPct: 0.2 }, state);
            expect(state.tier).toBe("ultralow");
        }
        state = evaluateNetworkTier(state.tier, { rttMs: 55, lossPct: 0.1 }, state);
        expect(state.tier).toBe("low");

        const sampleSdp = [
            "v=0",
            "a=rtpmap:111 opus/48000/2",
            "a=fmtp:111 minptime=10;useinbandfec=0",
            "a=rtpmap:96 VP8/90000"
        ].join("\r\n");
        const tuned = tuneOpusSdp(sampleSdp);
        expect(tuned).toContain("a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;stereo=0;maxaveragebitrate=32000");
        expect(tuned).toContain("a=rtpmap:96 VP8/90000");
    });

    it("renders clickable links safely without interpreting HTML tags", () => {
        const div = document.createElement("div");
        appendSafeLinkedText(div, "Lihat https://meteor.fqh.workers.dev/math dan <script>alert(1)</script>");
        expect(div.querySelector("script")).toBeNull();
        const link = div.querySelector("a");
        expect(link).not.toBeNull();
        expect(link.href).toBe("https://meteor.fqh.workers.dev/math");
        expect(link.rel).toContain("noopener");
        expect(div.textContent).toContain("<script>alert(1)</script>");
    });
});

describe("Meteor Meet AI summary (Bahasa Indonesia)", () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it("rejects summarizing when no chat messages exist", async () => {
        await expect(
            summarizeMeetingChat({ roomCode: "K7M-4PX", durationSec: 120, participants: [], chatMessages: [] })
        ).rejects.toThrow(/Belum ada pesan/);
    });

    it("streams an Indonesian summary via /api/chat on the summary route", async () => {
        let capturedUrl = "";
        let capturedBody = null;
        globalThis.fetch = vi.fn(async (url, init) => {
            capturedUrl = url;
            capturedBody = JSON.parse(init.body);
            const stream = new ReadableStream({
                start(controller) {
                    const chunk = { choices: [{ delta: { content: "1. Ringkasan Singkat: Rapat membahas rilis Meteor Meet." }, finish_reason: "stop" }] };
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
                    controller.close();
                }
            });
            return new Response(stream, { status: 200 });
        });

        const chunks = [];
        const result = await summarizeMeetingChat({
            roomCode: "K7M-4PX",
            durationSec: 300,
            participants: [{ name: "Aarif" }, { name: "Budi" }],
            chatMessages: [{ name: "Aarif", text: "Kita rilis Meteor Meet hari ini", ts: Date.now() }],
            onChunk: (c) => chunks.push(c)
        });

        expect(capturedUrl).toBe("/api/chat");
        expect(capturedBody.messages[0].content).toContain("Bahasa Indonesia");
        expect(capturedBody.route).toBe("summary");
        expect(capturedBody.models).toBeUndefined();
        expect(capturedBody.reasoning).toBe("low");
        expect(result).toContain("Ringkasan Singkat");
        expect(chunks.length).toBeGreaterThan(0);
    });
});

describe("Meteor Meet pages, Lab integration, routing, and Cloudflare config", () => {
    it("verifies meet.html, meet/index.html, and Lab card exist without login barriers", () => {
        expect(existsSync("meet.html")).toBe(true);
        expect(existsSync("meet/index.html")).toBe(true);
        expect(existsSync("styles/meet.css")).toBe(true);

        const meetHtml = readFileSync("meet.html", "utf8");
        expect(meetHtml).toContain('id="meet-lobby"');
        expect(meetHtml).toContain('id="meet-stage"');
        expect(meetHtml).toContain('id="meet-ai-summary-btn"');
        expect(meetHtml).toContain('id="meet-net-badge"');
        expect(meetHtml).toContain('id="ctrl-saver-btn"');
        expect(meetHtml).toContain('href="/tools"');

        const meetSubHtml = readFileSync("meet/index.html", "utf8");
        expect(meetSubHtml).toContain('id="meet-net-badge"');
        expect(meetSubHtml).toContain('id="ctrl-saver-btn"');

        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/meet"');
        expect(catalog).toContain("Meteor Meet");
    });

    it("verifies routing, Permissions-Policy headers, Durable Object SQLite config, and AI feature context", () => {
        const notFound = readFileSync("404.html", "utf8");
        expect(notFound).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('p === "/meet"');

        const redirects = readFileSync("_redirects", "utf8");
        expect(redirects).toContain("/meet/:code /meet?room=:code 302");

        const headers = readFileSync("_headers", "utf8");
        expect(headers).toContain("/meet");
        expect(headers).toContain("! Permissions-Policy");
        expect(headers).toContain("microphone=(self), camera=(self), display-capture=(self)");
        expect(headers).not.toMatch(/\/\*\r?\n[\s\S]*?microphone=\(\)/);

        const wrangler = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
        expect(wrangler.durable_objects.bindings[0]).toEqual({ name: "MEET_ROOMS", class_name: "MeetRoom" });
        expect(wrangler.migrations[0].new_sqlite_classes).toEqual(["MeetRoom"]);

        const ctx = getFeatureContext("Apakah ada fitur video call atau rapat online di sini?", []);
        expect(ctx).toContain("/meet");
        expect(ctx).toContain("Meteor Meet");
    });

    it("enforces Nov 22 standards: zero comments, zero em-dashes, font-weight <= 600, and max 1000 lines", () => {
        const files = [
            "meet.html",
            "meet/index.html",
            "styles/meet.css",
            "worker/index.js",
            "worker/chat-proxy.js",
            "worker/meet-room-core.js",
            "src/meet/meet-utils.js",
            "src/meet/meet-media.js",
            "src/meet/meet-signal.js",
            "src/meet/meet-rtc.js",
            "src/meet/meet-ai.js",
            "src/meet/meet-ui.js",
            "src/meet/meet-access-ui.js",
            "src/meet/meet-app.js"
        ];
        for (const file of files) {
            const content = readFileSync(file, "utf8");
            const lines = content.split(/\r?\n/);
            expect(lines.length, file).toBeLessThanOrEqual(1000);
            expect(content.includes("\u2014"), file).toBe(false);
            expect(content.includes("/*"), file).toBe(false);
            expect(content.includes("<!--"), file).toBe(false);
            for (const line of lines) {
                expect(/^\s*\/\//.test(line), `${file}: ${line}`).toBe(false);
            }
        }
        const css = readFileSync("styles/meet.css", "utf8");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)/i);
    });
});
