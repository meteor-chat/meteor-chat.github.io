import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { HID_TYPE, encodeMouseDelta, decodeMouseDelta, buildControlUrls } from "../src/control/control-protocol.js";
import { handleControlRoomRequest } from "../worker/control-route.js";
import { matchToolIntent } from "../src/chat/intent-router.js";

const ROOT = resolve(import.meta.dirname, "..");

describe("meteor control protocol", () => {
    it("roundtrips 6-byte HID mouse move and scroll packets", () => {
        const moveBuf = encodeMouseDelta(HID_TYPE.MOUSE_MOVE, -42, 128);
        expect(moveBuf.byteLength).toBe(6);
        expect(decodeMouseDelta(moveBuf)).toEqual({ type: HID_TYPE.MOUSE_MOVE, dx: -42, dy: 128 });

        const scrollBuf = encodeMouseDelta(HID_TYPE.MOUSE_SCROLL, 0, -15);
        expect(decodeMouseDelta(scrollBuf)).toEqual({ type: HID_TYPE.MOUSE_SCROLL, dx: 0, dy: -15 });
    });

    it("builds controller and clean OBS view URLs", () => {
        const urls = buildControlUrls("https://meteor-chat.github.io/", "ab12cd");
        expect(urls.controllerUrl).toBe("https://meteor-chat.github.io/control?room=AB12CD");
        expect(urls.cleanViewUrl).toBe("https://meteor-chat.github.io/control?room=AB12CD&view=clean");
    });

    it("routes valid room code to CONTROL-ROOM Durable Object", async () => {
        let capturedName = "";
        const env = {
            ALLOWED_ORIGINS: "https://meteor-chat.github.io",
            MEET_ROOMS: {
                idFromName(name) {
                    capturedName = name;
                    return { name };
                },
                get() {
                    return { fetch: async () => new globalThis.Response("ok", { status: 200 }) };
                }
            }
        };
        const req = new globalThis.Request("https://meteor-chat.github.io/api/control/room/XY89ZT", {
            headers: { Origin: "https://meteor-chat.github.io" }
        });
        const res = await handleControlRoomRequest(req, env, new URL(req.url));
        expect(res.status).toBe(200);
        expect(capturedName).toBe("CONTROL-ROOM:XY89ZT");
    });

    it("matches meteor control intent", () => {
        expect(matchToolIntent("webcam hp")?.href).toBe("/control");
        expect(matchToolIntent("meteor control")?.href).toBe("/control");
    });

    it("passes Nov 22 standards on all Control files", () => {
        const files = [
            "worker/control-route.js",
            "src/control/control-protocol.js",
            "src/control/control-rtc.js",
            "src/control/control-app.js",
            "styles/control.css",
            "control.html",
            "control/index.html"
        ];
        for (const relPath of files) {
            const content = readFileSync(resolve(ROOT, relPath), "utf8");
            expect(content).not.toContain("\u2014");
            expect(content).not.toMatch(/<!--[\s\S]*?-->/);
            expect(content).not.toMatch(/\/\*[\s\S]*?\*\//);
            expect(content).not.toMatch(/font-weight:\s*(700|bold)\b/i);
            expect(content.split(/\r?\n/).length).toBeLessThanOrEqual(1000);
        }
    });
});
