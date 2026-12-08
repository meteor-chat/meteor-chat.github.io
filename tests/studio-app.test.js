import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
    formatStudioBytes,
    sanitizeBaseName,
    isHeicBuffer,
    isHeicFile,
    computeResizeDimensions,
    packBatchZip
} from "../src/studio/studio-io.js";
import {
    computeAlphaBounds,
    applyAlphaMaskToCanvas,
    renderStudioComposition,
    STUDIO_BG_PRESETS
} from "../src/studio/studio-bg.js";
import { computeMaskBounds, inpaintFastRgba } from "../src/studio/studio-erase.js";
import { saveStudioHandoff, consumeStudioHandoff } from "../src/studio/studio-handoff.js";
import { runBatchPipeline, MAX_BATCH_FILES } from "../src/studio/studio-batch.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

const ROOT = resolve(import.meta.dirname, "..");

function createMockDoc() {
    const ops = [];
    const doc = {
        createElement(tag) {
            if (tag !== "canvas") return document.createElement(tag);
            const canvas = {
                width: 100,
                height: 100,
                getContext() {
                    return {
                        globalCompositeOperation: "source-over",
                        filter: "none",
                        fillStyle: "#000000",
                        shadowColor: "",
                        shadowBlur: 0,
                        shadowOffsetY: 0,
                        save: () => ops.push("save"),
                        restore: () => ops.push("restore"),
                        translate: () => {},
                        scale: () => {},
                        beginPath: () => {},
                        arc: () => {},
                        fill: () => ops.push("fill-shadow"),
                        fillRect: (_x, _y, w, h) => ops.push(`fillRect:${w}x${h}`),
                        createLinearGradient: () => ({ addColorStop: () => {} }),
                        createRadialGradient: () => ({ addColorStop: () => {} }),
                        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
                        putImageData: () => ops.push("putImageData"),
                        drawImage() {
                            ops.push(`drawImage:${this.globalCompositeOperation}`);
                        }
                    };
                }
            };
            return canvas;
        }
    };
    return { doc, ops };
}

describe("Meteor Studio I/O, HEIC detection, and ZIP packing", () => {
    it("detects valid HEIC and HEIF magic bytes vs standard images", async () => {
        const heicBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
        const mif1Bytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31]);
        const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

        expect(isHeicBuffer(heicBytes)).toBe(true);
        expect(isHeicBuffer(mif1Bytes)).toBe(true);
        expect(isHeicBuffer(jpgBytes)).toBe(false);

        const fakeHeic = new Blob([heicBytes], { type: "" });
        expect(await isHeicFile(fakeHeic)).toBe(true);

        const fakeJpg = new Blob([jpgBytes], { type: "image/jpeg" });
        expect(await isHeicFile(fakeJpg)).toBe(false);
    });

    it("computes aspect resize dimensions, sanitizes filenames, and packs ZIP via fflate", async () => {
        expect(formatStudioBytes(2048)).toBe("2.0 KB");
        expect(sanitizeBaseName("Produk Baju:v1*.heic")).toBe("Produk Baju_v1_");
        expect(computeResizeDimensions(1200, 800, { maxEdge: 600, aspect: "1:1" })).toEqual({ width: 600, height: 600 });
        expect(computeResizeDimensions(2000, 1000, { maxEdge: 1000, aspect: "original" })).toEqual({ width: 1000, height: 500 });

        const zipSpy = vi.fn(() => new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
        const blob = await packBatchZip(
            [{ name: "a.jpg", bytes: new Uint8Array([1, 2, 3]) }],
            { zipSync: zipSpy }
        );
        expect(zipSpy).toHaveBeenCalledTimes(1);
        expect(blob.type).toBe("application/zip");
        expect(blob.size).toBe(4);
    });
});

describe("Meteor Studio AI BG compositing, Magic Erase, Batch 100, and Handoff", () => {
    it("computes subject bounds, applies alpha mask, and composes studio shadow & backdrops", () => {
        const alpha = new Uint8ClampedArray([0, 0, 0, 0, 0, 240, 250, 0, 0, 200, 220, 0, 0, 0, 0, 0]);
        expect(computeAlphaBounds(alpha, 4, 4, 24)).toEqual({ minX: 1, minY: 1, maxX: 2, maxY: 2, empty: false });
        expect(computeAlphaBounds(new Uint8ClampedArray(16), 4, 4, 24).empty).toBe(true);

        const { doc, ops } = createMockDoc();
        const src = doc.createElement("canvas");
        src.width = 800;
        src.height = 600;
        const cutout = applyAlphaMaskToCanvas(src, 4, 4, alpha, { featherPx: 2, doc });
        expect(cutout.width).toBe(800);
        expect(cutout.height).toBe(600);
        expect(ops).toContain("drawImage:destination-in");

        const composed = renderStudioComposition(cutout, {
            bgPreset: "#ffffff",
            shadow: true,
            aspect: "1:1",
            padding: 0.08,
            doc
        });
        expect(composed.width).toBe(800);
        expect(composed.height).toBe(800);
        expect(ops).toContain("fillRect:800x800");
        expect(ops).toContain("fill-shadow");
        expect(STUDIO_BG_PRESETS["grad-studio"].type).toBe("gradient");
    });

    it("inpaints masked regions cleanly from surrounding pixels without altering unmasked pixels", () => {
        const w = 16;
        const h = 16;
        const rgba = new Uint8ClampedArray(w * h * 4);
        const mask = new Uint8ClampedArray(w * h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const p = y * w + x;
                const o = p * 4;
                const isHole = x >= 6 && x <= 9 && y >= 6 && y <= 9;
                mask[p] = isHole ? 255 : 0;
                rgba[o] = isHole ? 255 : 40;
                rgba[o + 1] = isHole ? 0 : 120;
                rgba[o + 2] = isHole ? 0 : 200;
                rgba[o + 3] = 255;
            }
        }
        const filled = inpaintFastRgba(rgba, mask, w, h);
        const centerIdx = (7 * w + 7) * 4;
        expect(filled[centerIdx]).toBeLessThan(80);
        expect(filled[centerIdx + 2]).toBeGreaterThan(150);
        const borderIdx = 0;
        expect(filled[borderIdx]).toBe(40);
        expect(filled[borderIdx + 1]).toBe(120);
        expect(filled[borderIdx + 2]).toBe(200);

        const maskRgba = new Uint8ClampedArray(w * h * 4);
        maskRgba[(7 * w + 7) * 4 + 3] = 255;
        const bounds = computeMaskBounds(maskRgba, w, h, 0.35);
        expect(bounds.empty).toBe(false);
        expect(bounds.x).toBe(0);
        expect(bounds.w).toBe(16);
    });

    it("processes 100 photos sequentially with memory cleanup and supports cancellation", async () => {
        expect(MAX_BATCH_FILES).toBe(100);
        const { doc } = createMockDoc();
        const files = Array.from({ length: 100 }, (_, i) => new Blob([`img-${i}`], { type: "image/jpeg" }));
        files.forEach((f, i) => {
            f.name = `produk-${i}.heic`;
        });

        let decodeCount = 0;
        const decodeFn = async () => {
            decodeCount++;
            const c = doc.createElement("canvas");
            c.width = 400;
            c.height = 400;
            return { canvas: c, width: 400, height: 400, convertedFromHeic: true };
        };
        const exportFn = async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/jpeg" });

        const res = await runBatchPipeline({
            files,
            options: { mimeType: "image/jpeg", removeBg: false },
            decodeFn,
            exportFn,
            doc
        });
        expect(decodeCount).toBe(100);
        expect(res.processed).toBe(100);
        expect(res.failed).toBe(0);
        expect(res.entries[0].name).toBe("produk-0.jpg");

        const ac = new AbortController();
        const partial = await runBatchPipeline({
            files,
            options: { mimeType: "image/jpeg" },
            signal: ac.signal,
            decodeFn,
            exportFn,
            doc,
            onItemProgress: (info) => {
                if (info.index === 2) ac.abort();
            }
        });
        expect(partial.cancelled).toBe(true);
        expect(partial.processed).toBe(3);
    });

    it("stores and consumes one-shot Studio to Doc handoff payloads cleanly", async () => {
        const sample = new Blob(["png-bytes"], { type: "image/png" });
        await saveStudioHandoff({
            targetTab: "pasfoto",
            items: [{ name: "foto.png", mime: "image/png", blob: sample }]
        }, null);

        const loaded = await consumeStudioHandoff("studio-latest", null);
        expect(loaded).not.toBeNull();
        expect(loaded.targetTab).toBe("pasfoto");
        expect(loaded.items.length).toBe(1);
        expect(loaded.items[0].name).toBe("foto.png");

        const second = await consumeStudioHandoff("studio-latest", null);
        expect(second).toBeNull();
    });

    it("maintains HTML parity, catalog integration, and Nov 22 standards across Studio files", () => {
        const stuHtml = readFileSync(resolve(ROOT, "studio.html"), "utf8");
        const stuIdxHtml = readFileSync(resolve(ROOT, "studio/index.html"), "utf8");
        expect(stuHtml).toBe(stuIdxHtml);

        const toolsHtml = readFileSync(resolve(ROOT, "tools.html"), "utf8");
        const toolsIdxHtml = readFileSync(resolve(ROOT, "tools/index.html"), "utf8");
        expect(toolsHtml).toBe(toolsIdxHtml);
        expect(toolsHtml).toContain("12 utilities");

        const catalog = readFileSync(resolve(ROOT, "src/core/catalog.js"), "utf8");
        expect(catalog).toContain('href: "/studio"');
        expect(catalog).toContain("Meteor Studio");
        expect(getFeatureContext("mau hapus background foto dan konversi heic")).toContain("/studio");

        const slashSlash = String.fromCharCode(47, 47);
        const slashStar = String.fromCharCode(47, 42);
        const htmlComment = "<!--";
        const files = [
            "studio.html",
            "studio/index.html",
            "styles/studio.css",
            "src/studio/studio-io.js",
            "src/studio/studio-bg-worker.js",
            "src/studio/studio-bg.js",
            "src/studio/studio-erase.js",
            "src/studio/studio-handoff.js",
            "src/studio/studio-batch.js",
            "src/studio/studio-app.js",
            "src/doc/doc-app.js"
        ];
        for (const rel of files) {
            const text = readFileSync(resolve(ROOT, rel), "utf8");
            expect(text.split("\n").length).toBeLessThanOrEqual(1000);
            expect(text).not.toContain("\u2014");
            expect(text).not.toContain(slashStar);
            if (rel.endsWith(".html")) {
                expect(text).not.toContain(htmlComment);
            }
            if (rel.endsWith(".js")) {
                for (const line of text.split(/\r?\n/)) {
                    expect(line.trimStart().startsWith(slashSlash)).toBe(false);
                }
            }
            if (rel === "styles/studio.css") {
                expect(text).not.toMatch(/font-weight:\s*(700|800|900|bold)\b/i);
            }
        }
    });
});
