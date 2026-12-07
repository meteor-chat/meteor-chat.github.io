import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { HID_TYPE, encodeMouseDelta, decodeMouseDelta, buildControlUrls } from "../src/control/control-protocol.js";
import { handleControlRoomRequest } from "../worker/control-route.js";
import { matchToolIntent } from "../src/chat/intent-router.js";
import { renderQrSvg } from "../src/drop/drop-qr.js";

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
            "src/control/control-session.js",
            "src/control/control-signal.js",
            "src/control/control-rtc.js",
            "src/control/control-media.js",
            "src/control/control-trackpad.js",
            "src/control/control-bridge-client.js",
            "src/control/control-app.js",
            "bridge/bin/meteor-control-bridge.js",
            "bridge/src/cli.js",
            "bridge/src/clipboard.js",
            "bridge/src/dispatch.js",
            "bridge/src/driver-robot.js",
            "bridge/src/origin.js",
            "bridge/src/protocol.js",
            "bridge/src/selftest.js",
            "bridge/src/server.js",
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

    it("fits the production controller link in a QR code", () => {
        const { controllerUrl } = buildControlUrls("https://meteor.fqh.workers.dev", "AB23CD", "482913");
        expect(controllerUrl.length).toBeLessThanOrEqual(62);
        expect(renderQrSvg(controllerUrl, 3)).toContain("<svg");
    });

    it("keeps control.html and control/index.html identical", () => {
        const page = readFileSync(resolve(ROOT, "control.html"), "utf8");
        const folderPage = readFileSync(resolve(ROOT, "control/index.html"), "utf8");
        expect(folderPage).toBe(page);
    });

    it("ships the bridge package without the old PowerShell script and out of the site assets", () => {
        expect(existsSync(resolve(ROOT, "bridge/meteor-control-bridge.ps1"))).toBe(false);
        const ignore = readFileSync(resolve(ROOT, ".assetsignore"), "utf8").split(/\r?\n/);
        expect(ignore).toContain("bridge");
        const pkg = JSON.parse(readFileSync(resolve(ROOT, "bridge/package.json"), "utf8"));
        expect(pkg.name).toBe("meteor-control-bridge");
        expect(pkg.bin["meteor-control-bridge"]).toBe("bin/meteor-control-bridge.js");
        expect(pkg.dependencies["@jitsi/robotjs"]).toMatch(/^\d/);
        expect(pkg.dependencies.ws).toMatch(/^\d/);
    });
});
