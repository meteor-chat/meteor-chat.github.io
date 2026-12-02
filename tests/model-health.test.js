import { describe, it, expect } from "vitest";
import { classifyError } from "../src/chat/api/api-client.js";
import { CLIENT_ERROR_TEXT, streamError } from "../src/chat/api/api-errors.js";
import { MODEL_COOLDOWN, createModelHealth } from "../src/chat/api/api-dispatch.js";

function makeClock(start = 1000) {
    let value = start;
    return { now: () => value, advance: (ms) => { value += ms; } };
}

const body = (code, extra = {}) => JSON.stringify({ error: { code, message: "server text", ...extra } });
const LEAK = /openrouter|provider|cloudflare|secret|api key|model|gemini|nvidia|\(\d{3}\)/i;

describe("route health", () => {
    it("starts empty and ignores missing routes", () => {
        const health = createModelHealth(makeClock().now);
        health.markFailed([null, undefined, ""], 60000);
        expect(health.excluded()).toEqual([]);
        expect(health.isCooling("r1")).toBe(false);
    });

    it("marks routes as cooling until the cooldown expires", () => {
        const clock = makeClock();
        const health = createModelHealth(clock.now);
        health.markFailed(["r1", "r2"], 60000);
        expect(health.excluded().sort()).toEqual(["r1", "r2"]);
        clock.advance(59999);
        expect(health.isCooling("r1")).toBe(true);
        clock.advance(1);
        expect(health.excluded()).toEqual([]);
    });

    it("tracks different cooldown lengths and refreshes a repeated failure", () => {
        const clock = makeClock();
        const health = createModelHealth(clock.now);
        health.markFailed(["r1"], MODEL_COOLDOWN.server_error);
        health.markFailed(["r2"], MODEL_COOLDOWN.rate_limit);
        clock.advance(MODEL_COOLDOWN.server_error);
        expect(health.excluded()).toEqual(["r2"]);
        clock.advance(20000);
        health.markFailed(["r2"], MODEL_COOLDOWN.rate_limit);
        clock.advance(MODEL_COOLDOWN.rate_limit - 1);
        expect(health.isCooling("r2")).toBe(true);
        health.clear();
        expect(health.excluded()).toEqual([]);
    });

    it("uses a one minute cooldown for rate limits and half a minute for server errors", () => {
        expect(MODEL_COOLDOWN.rate_limit).toBe(60000);
        expect(MODEL_COOLDOWN.server_error).toBe(30000);
    });
});

describe("generic error classification", () => {
    it("reads coded worker errors and keeps the avoid aliases", () => {
        const day = classifyError(429, null, body("daily_limit"));
        expect(day).toMatchObject({ type: "RATE_LIMIT", scope: "platform", cooldown: 3600000 });
        const minute = classifyError(429, "7", body("rate_limited", { avoid: ["r1", 5, "r2"] }));
        expect(minute).toMatchObject({ type: "RATE_LIMIT", scope: "upstream", cooldown: 7000, avoid: ["r1", "r2"] });
        expect(classifyError(429, "500", body("rate_limited")).cooldown).toBe(60000);
        expect(classifyError(503, null, body("busy")).type).toBe("SERVER");
        expect(classifyError(404, null, body("unavailable")).type).toBe("MODEL_UNAVAILABLE");
        expect(classifyError(400, null, body("reasoning_unsupported")).type).toBe("REASONING");
        for (const code of ["bad_request", "not_configured", "forbidden", "payload_too_large", "method_not_allowed"]) {
            expect(classifyError(400, null, body(code)).type).toBe("FATAL");
        }
    });

    it("falls back to the status code for older or uncoded responses", () => {
        expect(classifyError(429, null, "").type).toBe("RATE_LIMIT");
        expect(classifyError(401, null, "").type).toBe("SERVER");
        expect(classifyError(502, null, "{bad json").type).toBe("SERVER");
        expect(classifyError(404, null, '{"error":{"message":"No endpoints"}}').type).toBe("MODEL_UNAVAILABLE");
        expect(classifyError(404, null, "<html>")).toMatchObject({ type: "FATAL", message: CLIENT_ERROR_TEXT.no_endpoint });
        expect(classifyError(413, null, "").message).toBe(CLIENT_ERROR_TEXT.payload_too_large);
        expect(classifyError(418, null, "").type).toBe("FATAL");
    });

    it("never shows the server text or any vendor detail", () => {
        const samples = [
            classifyError(503, null, '{"error":{"message":"API key OpenRouter belum dikonfigurasi (OPENROUTER_API_KEYS)"}}'),
            classifyError(400, null, '{"error":{"code":"bad_request","message":"Hanya model :free yang diizinkan."}}'),
            classifyError(500, null, "Provider returned error"),
            classifyError(404, null, ""),
            streamError("rate_limited"),
            streamError("nonsense")
        ];
        for (const err of samples) {
            expect(err.message).not.toMatch(LEAK);
            expect(Object.values(CLIENT_ERROR_TEXT)).toContain(err.message);
        }
        for (const text of Object.values(CLIENT_ERROR_TEXT)) expect(text).not.toMatch(LEAK);
    });
});
