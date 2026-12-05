import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
    EPHEMERAL_TYPE,
    encodeEphemeralPacket,
    decodeEphemeralPacket,
    encodeFileChunk,
    decodeFileChunk,
    screenToNormalized,
    normalizedToScreen,
    fitViewportToContainer,
    makeGuestIdentity
} from "../src/tablesync/tablesync-protocol.js";
import { handleTableSyncRoomRequest } from "../worker/tablesync-route.js";
import { matchToolIntent } from "../src/chat/intent-router.js";

const ROOT = resolve(import.meta.dirname, "..");

describe("tablesync protocol", () => {
    it("roundtrips 14-byte ephemeral cursor/laser packets", () => {
        const buf = encodeEphemeralPacket({
            msgType: EPHEMERAL_TYPE.LASER,
            peerIdx: 3,
            seq: 420,
            nx: 0.25,
            ny: 0.75,
            flags: 1
        });
        expect(buf.byteLength).toBe(14);
        const decoded = decodeEphemeralPacket(buf);
        expect(decoded.msgType).toBe(EPHEMERAL_TYPE.LASER);
        expect(decoded.peerIdx).toBe(3);
        expect(decoded.seq).toBe(420);
        expect(decoded.nx).toBeCloseTo(0.25, 4);
        expect(decoded.ny).toBeCloseTo(0.75, 4);
        expect(decoded.flags).toBe(1);
    });

    it("roundtrips 16-byte header + binary file chunk", () => {
        const payload = new Uint8Array([10, 20, 30, 40, 50]);
        const chunkBuf = encodeFileChunk({
            fileRev: 7,
            chunkIndex: 2,
            totalChunks: 9,
            payload
        });
        const decoded = decodeFileChunk(chunkBuf);
        expect(decoded.fileRev).toBe(7);
        expect(decoded.chunkIndex).toBe(2);
        expect(decoded.totalChunks).toBe(9);
        expect(Array.from(decoded.payload)).toEqual([10, 20, 30, 40, 50]);
    });

    it("normalizes and denormalizes coordinates across arbitrary page rects", () => {
        const rect = { left: 100, top: 50, width: 400, height: 200 };
        const norm = screenToNormalized(300, 150, rect);
        expect(norm.nx).toBeCloseTo(0.5, 5);
        expect(norm.ny).toBeCloseTo(0.5, 5);
        const screen = normalizedToScreen(norm.nx, norm.ny, rect);
        expect(screen.x).toBeCloseTo(300, 5);
        expect(screen.y).toBeCloseTo(150, 5);
    });

    it("fits 16:9 host viewport cleanly inside 9:16 portrait phone container", () => {
        const fit = fitViewportToContainer(
            { vx: 0, vy: 0, vw: 1, vh: 1 },
            { width: 1600, height: 900 },
            { width: 390, height: 844 }
        );
        expect(fit.scale).toBeCloseTo(390 / 1600, 4);
    });

    it("generates zero-login guest identities", () => {
        const id = makeGuestIdentity();
        expect(id.name).toMatch(/^[A-Za-z]+ [A-Za-z]+$/);
        expect(id.color).toMatch(/^#[0-9a-f]{6}$/i);
    });
});

describe("tablesync worker route & intent", () => {
    it("routes valid room code to TABLESYNC-ROOM Durable Object", async () => {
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
        const req = new globalThis.Request("https://meteor-chat.github.io/api/tablesync/room/AB12CD", {
            headers: { Origin: "https://meteor-chat.github.io" }
        });
        const res = await handleTableSyncRoomRequest(req, env, new URL(req.url));
        expect(res.status).toBe(200);
        expect(capturedName).toBe("TABLESYNC-ROOM:AB12CD");
    });

    it("matches tablesync intent", () => {
        expect(matchToolIntent("tablesync")?.href).toBe("/tablesync");
        expect(matchToolIntent("proyektor qr")?.href).toBe("/tablesync");
    });

    it("passes Nov 22 standards on all TableSync files", () => {
        const files = [
            "worker/tablesync-route.js",
            "src/tablesync/tablesync-protocol.js",
            "src/tablesync/tablesync-rtc.js",
            "src/tablesync/tablesync-doc.js",
            "src/tablesync/tablesync-overlay.js",
            "src/tablesync/tablesync-app.js",
            "styles/tablesync.css",
            "tablesync.html",
            "tablesync/index.html"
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
