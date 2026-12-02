import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callChatAPI, getRouteCooldowns, resetApiHealth } from "../src/chat/api/api-client.js";
import { state } from "../src/core/app-state.js";

const { Response, ReadableStream, TextEncoder } = globalThis;
const encoder = new TextEncoder();

function streamResponse(text = "Halo", route = "r2") {
    const body = new ReadableStream({
        start(controller) {
            const chunk = { route, choices: [{ delta: { content: text }, finish_reason: "stop" }] };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`));
            controller.close();
        }
    });
    return new Response(body, { status: 200 });
}

function errorResponse(status, code, avoid = []) {
    return new Response(JSON.stringify({ error: { code, message: "x", avoid } }), { status });
}

function installFetch(responses) {
    const bodies = [];
    const urls = [];
    globalThis.fetch = vi.fn(async (url, init) => {
        urls.push(url);
        bodies.push(JSON.parse(init.body));
        const next = responses.shift();
        return typeof next === "function" ? next() : next;
    });
    return { bodies, urls };
}

async function run(messages = [{ role: "user", content: "halo" }]) {
    const promise = callChatAPI(messages, () => {});
    await vi.advanceTimersByTimeAsync(5000);
    return promise;
}

describe("chat api routing contract", () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        vi.useFakeTimers();
        resetApiHealth();
        state.jadwalData = {};
        state.usageLog = [];
        state.messages = [];
    });

    afterEach(() => {
        vi.useRealTimers();
        globalThis.fetch = originalFetch;
    });

    it("sends a route instead of model ids and no base system prompt", async () => {
        const { bodies, urls } = installFetch([() => streamResponse()]);
        const result = await run();
        expect(result.text).toBe("Halo");
        expect(result.route).toBe("r2");
        expect(urls[0]).toBe("/api/chat");
        expect(bodies[0].route).toBe("micro");
        expect(bodies[0].avoid).toEqual([]);
        expect(bodies[0].models).toBeUndefined();
        expect(bodies[0].model).toBeUndefined();
        expect(bodies[0].messages[0].role).toBe("system");
        expect(bodies[0].messages[0].content.startsWith("[System Note: Current time is")).toBe(true);
        expect(bodies[0].messages[0].content).not.toContain("Kamu Meteor");
        expect(JSON.stringify(bodies[0])).not.toMatch(/:free|openrouter|provider/i);
    });

    it("maps query types to routes", async () => {
        const { bodies } = installFetch([() => streamResponse(), () => streamResponse(), () => streamResponse()]);
        await run([{ role: "user", content: "hai" }]);
        await run([{ role: "user", content: "jelaskan cara kerja fotosintesis secara singkat" }]);
        await run([{ role: "user", content: "buatkan kode python untuk sorting" }]);
        expect(bodies.map((b) => b.route)).toEqual(["micro", "standard", "heavy"]);
    });

    it("avoids the aliases the server reported as failing on the next attempt", async () => {
        const { bodies } = installFetch([() => errorResponse(429, "rate_limited", ["r1", "r2", "r3"]), () => streamResponse()]);
        const result = await run();
        expect(result.text).toBe("Halo");
        expect(bodies).toHaveLength(2);
        expect(bodies[1].avoid.sort()).toEqual(["r1", "r2", "r3"]);
        expect(getRouteCooldowns().sort()).toEqual(["r1", "r2", "r3"]);
    });

    it("does not cool routes down for platform wide daily limits", async () => {
        const { bodies } = installFetch([() => errorResponse(429, "daily_limit", ["r1"]), () => streamResponse()]);
        await run();
        expect(bodies).toHaveLength(2);
        expect(getRouteCooldowns()).toEqual([]);
    });

    it("releases server error cooldowns after half a minute and rate limits after a minute", async () => {
        installFetch([() => errorResponse(503, "busy", ["r4"]), () => errorResponse(429, "rate_limited", ["r5"]), () => streamResponse()]);
        await run();
        expect(getRouteCooldowns().sort()).toEqual(["r4", "r5"]);
        await vi.advanceTimersByTimeAsync(26000);
        expect(getRouteCooldowns()).toEqual(["r5"]);
        await vi.advanceTimersByTimeAsync(30000);
        expect(getRouteCooldowns()).toEqual([]);
    });

    it("fails fast with a generic message on bad requests", async () => {
        installFetch([() => errorResponse(400, "bad_request")]);
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        const assertion = expect(promise).rejects.toMatchObject({ status: 400, type: "FATAL", message: "Permintaan tidak valid." });
        await vi.advanceTimersByTimeAsync(5000);
        await assertion;
    });

    it("reports a generic connection message when the network fails every attempt", async () => {
        globalThis.fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        const assertion = expect(promise).rejects.toMatchObject({ message: "Koneksi terputus. Periksa internet lalu coba lagi." });
        await vi.advanceTimersByTimeAsync(60000);
        await assertion;
        expect(globalThis.fetch).toHaveBeenCalledTimes(6);
    });

    it("never surfaces raw server text from a mid-stream error", async () => {
        const broken = () => new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: { code: "busy", message: "vendor/model exploded at provider" } })}\n\n`));
                controller.close();
            }
        }), { status: 200 });
        installFetch([broken, broken, broken, broken, broken, broken]);
        const promise = callChatAPI([{ role: "user", content: "halo" }], () => {});
        const assertion = expect(promise).rejects.toMatchObject({ message: "Meteor sedang mengalami gangguan. Coba lagi sebentar." });
        await vi.advanceTimersByTimeAsync(60000);
        await assertion;
    });

    it("keeps partial text when the stream breaks after the answer started", async () => {
        const partial = () => new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ route: "r3", choices: [{ delta: { content: "Sebagian jawaban" } }] })}\n\ndata: ${JSON.stringify({ error: { code: "busy" } })}\n\n`));
                controller.close();
            }
        }), { status: 200 });
        installFetch([partial]);
        const result = await run();
        expect(result).toMatchObject({ text: "Sebagian jawaban", finishReason: "interrupted", route: "r3" });
    });
});
