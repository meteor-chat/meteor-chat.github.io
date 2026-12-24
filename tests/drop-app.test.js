import { describe, it, expect, vi } from "vitest";
import { readFileSync, existsSync } from "fs";
import {
    generateDropRoomCode,
    extractDropRoomCode,
    buildDropInviteUrl,
    detectDeviceType,
    formatBytes,
    formatSpeed,
    formatEta,
    sanitizeFileName,
    getAdaptiveChunkSize,
    appendSafeDropText
} from "../src/drop/drop-utils.js";
import { generateQrMatrix, renderQrSvg } from "../src/drop/drop-qr.js";
import { DropTransferEngine } from "../src/drop/drop-transfer.js";
import { hashLanNamespace, handleDropRoomRequest } from "../worker/drop-route.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

const { Request, Response } = globalThis;

function createLinkedChannels() {
    const aListeners = new Map();
    const bListeners = new Map();
    const makeChannel = (selfListeners, peerName) => ({
        readyState: "open",
        bufferedAmount: 0,
        bufferedAmountLowThreshold: 0,
        onSend: null,
        addEventListener(type, fn) {
            if (!selfListeners.has(type)) selfListeners.set(type, new Set());
            selfListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            selfListeners.get(type)?.delete(fn);
        },
        send(data) {
            if (this.onSend) this.onSend(data, peerName);
        }
    });
    return {
        chA: makeChannel(aListeners, "A"),
        chB: makeChannel(bListeners, "B")
    };
}

describe("Meteor Drop utilities & QR generator", () => {
    it("generates and extracts room codes, formats metrics, and sanitizes filenames", () => {
        const code = generateDropRoomCode();
        expect(code).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);
        expect(extractDropRoomCode("k7m4px")).toBe("K7M-4PX");
        expect(extractDropRoomCode("https://meteor.fqh.workers.dev/drop?room=k7m-4px")).toBe("K7M-4PX");
        expect(extractDropRoomCode("https://meteor.fqh.workers.dev/drop/ABC-DEF")).toBe("ABC-DEF");
        expect(buildDropInviteUrl("K7M-4PX", "https://meteor.fqh.workers.dev")).toBe("https://meteor.fqh.workers.dev/drop?room=K7M-4PX");

        expect(detectDeviceType("Mozilla/5.0 (Linux; Android 14; Mobile)")).toBe("mobile");
        expect(detectDeviceType("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("tablet");
        expect(detectDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");

        expect(formatBytes(512)).toBe("512 B");
        expect(formatBytes(1024 * 1024 * 2.5)).toBe("2.50 MB");
        expect(formatSpeed(1024 * 1024 * 12)).toBe("12.00 MB/dtk");
        expect(formatEta(75)).toBe("1m 15d");
        expect(sanitizeFileName("../bad:file*name?.pdf")).toBe(".._bad_file_name_.pdf");
        expect(getAdaptiveChunkSize(262144)).toBe(65536);
        expect(getAdaptiveChunkSize(16384)).toBe(16384);

        const box = document.createElement("div");
        appendSafeDropText(box, "Buka https://meteor.fqh.workers.dev/drop <script>x</script>");
        expect(box.querySelector("script")).toBeNull();
        expect(box.querySelector("a")?.href).toBe("https://meteor.fqh.workers.dev/drop");
    });

    it("generates a valid ISO QR matrix with 3 finder patterns and crisp vector SVG", () => {
        const url = "https://meteor.fqh.workers.dev/drop?room=K7M-4PX";
        const { size, version, matrix } = generateQrMatrix(url);
        expect(version).toBeGreaterThanOrEqual(3);
        expect(size).toBe(17 + 4 * version);
        expect(matrix.length).toBe(size);

        const checkFinder = (top, left) => {
            expect(matrix[top][left]).toBe(1);
            expect(matrix[top][left + 6]).toBe(1);
            expect(matrix[top + 6][left]).toBe(1);
            expect(matrix[top + 3][left + 3]).toBe(1);
            expect(matrix[top + 1][left + 1]).toBe(0);
        };
        checkFinder(0, 0);
        checkFinder(0, size - 7);
        checkFinder(size - 7, 0);

        const svg = renderQrSvg(url);
        expect(svg).toContain("<svg ");
        expect(svg).toContain('fill="#ffffff"');
        expect(svg).toContain("<path d=");
    });
});

describe("Meteor Drop P2P transfer engine", () => {
    it("streams multi-chunk files end-to-end with explicit consent, SHA-256 verification, and text sync", async () => {
        const { chA, chB } = createLinkedChannels();
        const readyFiles = [];
        const receivedTexts = [];
        let incomingOffer = null;

        const sender = new DropTransferEngine({
            getChannel: () => chA,
            sendJson: (_peerId, msg) => {
                chA.send(JSON.stringify(msg));
                return true;
            },
            getChunkSize: () => 16384
        });

        const receiver = new DropTransferEngine({
            getChannel: () => chB,
            sendJson: (_peerId, msg) => {
                chB.send(JSON.stringify(msg));
                return true;
            },
            onIncomingOffer: (offer) => {
                incomingOffer = offer;
            },
            onFileReady: (file) => {
                readyFiles.push(file);
            },
            onTextReceived: (txt) => {
                receivedTexts.push(txt);
            }
        });

        chA.onSend = (data) => {
            if (typeof data === "string") receiver.handleJsonMessage("peer-a", JSON.parse(data), "Laptop");
            else receiver.handleBinaryChunk("peer-a", data);
        };
        chB.onSend = (data) => {
            if (typeof data === "string") sender.handleJsonMessage("peer-b", JSON.parse(data), "HP");
            else sender.handleBinaryChunk("peer-b", data);
        };

        sender.sendText("peer-b", "Halo dari laptop https://meteor.fqh.workers.dev");
        expect(receivedTexts.length).toBe(1);
        expect(receivedTexts[0].text).toContain("Halo dari laptop");

        const payload = new Uint8Array(40000);
        for (let i = 0; i < payload.length; i++) payload[i] = i % 251;
        const fakeFile = new Blob([payload], { type: "application/octet-stream" });
        Object.defineProperty(fakeFile, "name", { value: "video-asli.bin" });

        const session = sender.offerFiles("peer-b", [fakeFile], "HP");
        expect(session.status).toBe("waiting");
        expect(incomingOffer).not.toBeNull();
        expect(incomingOffer.totalBytes).toBe(40000);

        await receiver.acceptOffer(incomingOffer.id);
        await vi.waitFor(() => expect(readyFiles.length).toBe(1), { timeout: 10000, interval: 20 });

        expect(readyFiles.length).toBe(1);
        expect(readyFiles[0].name).toBe("video-asli.bin");
        expect(readyFiles[0].verified).toBe(true);
        const receivedBytes = new Uint8Array(await readyFiles[0].blob.arrayBuffer());
        expect(receivedBytes.length).toBe(payload.length);
        expect(receivedBytes[0]).toBe(payload[0]);
        expect(receivedBytes[39999]).toBe(payload[39999]);
    });

    it("streams incoming chunks directly to FileSystemWritableFileStream when disk handle is provided", async () => {
        const { chA, chB } = createLinkedChannels();
        const diskChunks = [];
        let closed = false;
        const fakeHandle = {
            async createWritable() {
                return {
                    async write(chunk) {
                        diskChunks.push(new Uint8Array(chunk));
                    },
                    async close() {
                        closed = true;
                    },
                    async abort() {
                        closed = true;
                    }
                };
            }
        };

        const readyFiles = [];
        let incomingOffer = null;
        const sender = new DropTransferEngine({
            getChannel: () => chA,
            sendJson: (_id, msg) => {
                chA.send(JSON.stringify(msg));
                return true;
            },
            getChunkSize: () => 16384
        });
        const receiver = new DropTransferEngine({
            getChannel: () => chB,
            sendJson: (_id, msg) => {
                chB.send(JSON.stringify(msg));
                return true;
            },
            onIncomingOffer: (o) => {
                incomingOffer = o;
            },
            onFileReady: (f) => readyFiles.push(f)
        });
        chA.onSend = (d) => (typeof d === "string" ? receiver.handleJsonMessage("a", JSON.parse(d)) : receiver.handleBinaryChunk("a", d));
        chB.onSend = (d) => (typeof d === "string" ? sender.handleJsonMessage("b", JSON.parse(d)) : sender.handleBinaryChunk("b", d));

        const bytes = new Uint8Array(25000).fill(77);
        const file = new Blob([bytes], { type: "video/mp4" });
        Object.defineProperty(file, "name", { value: "rekaman.mp4" });

        sender.offerFiles("b", [file]);
        await receiver.acceptOffer(incomingOffer.id, { writableHandle: fakeHandle });
        await vi.waitFor(() => expect(closed && readyFiles.length === 1).toBe(true), { timeout: 10000, interval: 20 });

        expect(closed).toBe(true);
        expect(readyFiles[0].streamedToDisk).toBe(true);
        const totalWritten = diskChunks.reduce((sum, c) => sum + c.byteLength, 0);
        expect(totalWritten).toBe(25000);
    });
});

describe("Meteor Drop edge routing, Lab upgrade, and Nov 22 standards", () => {
    it("isolates /api/drop/nearby by hashed IP and routes /api/drop/room/:code cleanly", async () => {
        const req1 = new Request("https://meteor.fqh.workers.dev/api/drop/nearby", {
            headers: { "CF-Connecting-IP": "203.0.113.10", Origin: "https://meteor.fqh.workers.dev" }
        });
        const req2 = new Request("https://meteor.fqh.workers.dev/api/drop/nearby", {
            headers: { "CF-Connecting-IP": "203.0.113.10", Origin: "https://meteor.fqh.workers.dev" }
        });
        const req3 = new Request("https://meteor.fqh.workers.dev/api/drop/nearby", {
            headers: { "CF-Connecting-IP": "198.51.100.7", Origin: "https://meteor.fqh.workers.dev" }
        });

        const h1 = await hashLanNamespace(req1);
        const h2 = await hashLanNamespace(req2);
        const h3 = await hashLanNamespace(req3);
        expect(h1).toBe(h2);
        expect(h1).not.toBe(h3);
        expect(h1).not.toContain("203.0.113.10");

        const seenNames = [];
        const env = {
            MEET_ROOMS: {
                idFromName: vi.fn((name) => {
                    seenNames.push(name);
                    return name;
                }),
                get: vi.fn(() => ({ fetch: async () => new Response("ok", { status: 200 }) }))
            }
        };

        const resLan = await handleDropRoomRequest(req1, env, new URL(req1.url));
        expect(resLan.status).toBe(200);
        expect(seenNames[0]).toBe(`DROP-LAN:${h1}`);

        const roomReq = new Request("https://meteor.fqh.workers.dev/api/drop/room/k7m-4px", {
            headers: { Origin: "https://meteor.fqh.workers.dev" }
        });
        const resRoom = await handleDropRoomRequest(roomReq, env, new URL(roomReq.url));
        expect(resRoom.status).toBe(200);
        expect(seenNames[1]).toBe("DROP-ROOM:K7M-4PX");

        const badOriginReq = new Request("https://meteor.fqh.workers.dev/api/drop/nearby", {
            headers: { Origin: "https://evil.example" }
        });
        const resBad = await handleDropRoomRequest(badOriginReq, env, new URL(badOriginReq.url));
        expect(resBad.status).toBe(403);
    });

    it("verifies drop pages, Lab filter UI, routing, AI context, and Nov 22 standards", () => {
        expect(existsSync("drop.html")).toBe(true);
        expect(existsSync("drop/index.html")).toBe(true);
        expect(existsSync("styles/drop.css")).toBe(true);

        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/drop"');
        expect(catalog).toContain("Meteor Drop");
        expect(catalog).toContain('hub: "tools"');
        const labHtml = readFileSync("lab.html", "utf8");
        expect(labHtml).toContain('id="hub-search"');

        const redirects = readFileSync("_redirects", "utf8");
        expect(redirects).toContain("/drop/:code /drop?room=:code 302");

        const notFound = readFileSync("404.html", "utf8");
        expect(notFound).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('p === "/drop"');

        const ctx = getFeatureContext("Bagaimana cara kirim file besar seperti airdrop di sini?", []);
        expect(ctx).toContain("/drop");
        expect(ctx).toContain("Meteor Drop");

        const files = [
            "drop.html",
            "drop/index.html",
            "styles/drop.css",
            "lab.html",
            "worker/drop-route.js",
            "worker/index.js",
            "src/drop/drop-utils.js",
            "src/drop/drop-qr.js",
            "src/drop/drop-signal.js",
            "src/drop/drop-rtc.js",
            "src/drop/drop-transfer.js",
            "src/drop/drop-app.js"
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
        const css = readFileSync("styles/drop.css", "utf8");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)/i);
    });
});
