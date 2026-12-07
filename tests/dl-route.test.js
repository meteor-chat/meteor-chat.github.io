import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { handleDlRequest, validateMediaUrl } from "../worker/dl-route.js";
import { formatDuration } from "../src/dl/dl-app.js";

const { Request, Response, ReadableStream, TextEncoder } = globalThis;

function makeDlReq(reqPath, { method = "GET", body, origin = "https://meteor.fqh.workers.dev" } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (origin !== null) headers.Origin = origin;
    return new Request(`https://meteor.fqh.workers.dev${reqPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
}

describe("Meteor Downloader (/api/dl/* & /dl)", () => {
    it("validates public media URLs and blocks localhost/private hosts", () => {
        expect(validateMediaUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
        expect(validateMediaUrl("javascript:alert(1)")).toBeNull();
        expect(validateMediaUrl("file:///etc/passwd")).toBeNull();
        expect(validateMediaUrl("http://localhost:7860/health")).toBeNull();
        expect(validateMediaUrl("http://127.0.0.1:7860/info")).toBeNull();
        expect(validateMediaUrl("http://192.168.1.5/video.mp4")).toBeNull();
        expect(validateMediaUrl("http://172.16.0.1/test")).toBeNull();
    });

    it("returns 503 when YTDLP_BACKEND_URL is not configured", async () => {
        const req = makeDlReq("/api/dl/health");
        const res = await handleDlRequest(req, {}, new URL(req.url));
        expect(res.status).toBe(503);
        const data = await res.json();
        expect(data.error.code).toBe("backend_unconfigured");
    });

    it("blocks disallowed cross-origin requests with 403", async () => {
        const req = makeDlReq("/api/dl/health", { origin: "https://evil.example" });
        const res = await handleDlRequest(req, { YTDLP_BACKEND_URL: "https://dl.example.com" }, new URL(req.url));
        expect(res.status).toBe(403);
    });

    it("validates input URL and format before forwarding and passes secret header", async () => {
        const env = { YTDLP_BACKEND_URL: "https://dl.example.com/", YTDLP_BACKEND_SECRET: "sec-123" };

        const badInfo = makeDlReq("/api/dl/info", { method: "POST", body: { url: "http://127.0.0.1/x" } });
        const badRes = await handleDlRequest(badInfo, env, new URL(badInfo.url));
        expect(badRes.status).toBe(400);

        const badFmt = makeDlReq("/api/dl/download?url=https%3A%2F%2Fyoutu.be%2Fabc&format=exe");
        const badFmtRes = await handleDlRequest(badFmt, env, new URL(badFmt.url));
        expect(badFmtRes.status).toBe(400);

        let seenUrl = "";
        let seenAuth = "";
        const mockFetch = async (url, init) => {
            seenUrl = url;
            seenAuth = init.headers.Authorization;
            return new Response(JSON.stringify({ title: "Demo Video", formats: [{ id: "mp4_720", label: "MP4 720p", ext: "mp4" }] }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        };

        const infoReq = makeDlReq("/api/dl/info", { method: "POST", body: { url: "https://youtu.be/abc12345678" } });
        const infoRes = await handleDlRequest(infoReq, env, new URL(infoReq.url), mockFetch);
        expect(infoRes.status).toBe(200);
        expect(seenUrl).toBe("https://dl.example.com/info");
        expect(seenAuth).toBe("Bearer sec-123");
        const infoJson = await infoRes.json();
        expect(infoJson.title).toBe("Demo Video");
    });

    it("passes through 429 and 422 backend detail messages on /api/dl/info", async () => {
        const env = { YTDLP_BACKEND_URL: "https://dl.example.com" };

        const mock429 = async () => new Response(
            JSON.stringify({ detail: "YouTube membatasi IP server cloud ('confirm you're not a bot')." }),
            { status: 429, headers: { "Content-Type": "application/json" } }
        );
        const req429 = makeDlReq("/api/dl/info", { method: "POST", body: { url: "https://www.youtube.com/watch?v=uB2zyfLn860" } });
        const res429 = await handleDlRequest(req429, env, new URL(req429.url), mock429);
        expect(res429.status).toBe(429);
        const json429 = await res429.json();
        expect(json429.error.message).toContain("YouTube membatasi IP server cloud");

        const mock422 = async () => new Response(
            JSON.stringify({ detail: "Gagal memproses media: extractor error" }),
            { status: 422, headers: { "Content-Type": "application/json" } }
        );
        const req422 = makeDlReq("/api/dl/info", { method: "POST", body: { url: "https://example.com/video" } });
        const res422 = await handleDlRequest(req422, env, new URL(req422.url), mock422);
        expect(res422.status).toBe(422);
        const json422 = await res422.json();
        expect(json422.error.message).toBe("Gagal memproses media: extractor error");
    });

    it("streams binary downloads cleanly with Content-Type and Content-Disposition", async () => {
        const env = { YTDLP_BACKEND_URL: "https://dl.example.com" };
        const encoder = new TextEncoder();
        const mockFetch = async () => {
            const stream = new ReadableStream({
                start(controller) {
                    controller.enqueue(encoder.encode("MP4DATA"));
                    controller.close();
                }
            });
            return new Response(stream, {
                status: 200,
                headers: {
                    "Content-Type": "video/mp4",
                    "Content-Disposition": "attachment; filename=\"demo.mp4\""
                }
            });
        };

        const req = makeDlReq("/api/dl/download?url=https%3A%2F%2Fyoutu.be%2Fabc12345678&format=mp4_720");
        const res = await handleDlRequest(req, env, new URL(req.url), mockFetch);
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toBe("video/mp4");
        expect(res.headers.get("Content-Disposition")).toContain("demo.mp4");
        expect(await res.text()).toBe("MP4DATA");
    });

    it("formats durations, wires /dl into /tools catalog, and maintains zero comments", () => {
        expect(formatDuration(65)).toBe("1:05");
        expect(formatDuration(3661)).toBe("1:01:01");

        expect(existsSync(path.resolve(process.cwd(), "dl.html"))).toBe(true);
        expect(existsSync(path.resolve(process.cwd(), "dl/index.html"))).toBe(true);
        expect(existsSync(path.resolve(process.cwd(), "backend/ytdlp/app.py"))).toBe(true);
        expect(existsSync(path.resolve(process.cwd(), "backend/ytdlp/Dockerfile"))).toBe(true);

        const catalog = readFileSync(path.resolve(process.cwd(), "src/core/catalog.js"), "utf8");
        expect(catalog).toContain('href: "/dl"');
        expect(catalog).toContain("Meteor Downloader");

        const blockComment = new RegExp("\\/\\*[\\s\\S]*?\\*\\/");
        const lineComment = new RegExp("(^|\\s)\\/\\/");
        for (const rel of ["worker/dl-route.js", "src/dl/dl-app.js", "tests/dl-route.test.js"]) {
            const c = readFileSync(path.resolve(process.cwd(), rel), "utf8");
            expect(c.includes("\u2014")).toBe(false);
            expect(blockComment.test(c)).toBe(false);
            expect(lineComment.test(c)).toBe(false);
        }
    });
});
