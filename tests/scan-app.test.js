import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import {
    formatScanBytes,
    sanitizeScanFileName,
    orderQuadPoints,
    estimateOutputDimensions
} from "../src/scan/scan-utils.js";
import {
    solveLinearSystem,
    computeHomography,
    invert3x3,
    validateQuad,
    warpPerspective
} from "../src/scan/scan-warp.js";
import { applySauvolaBw, applyScanFilter, SCAN_FILTER_MODES } from "../src/scan/scan-filter.js";
import { applyRedaction } from "../src/scan/scan-redact.js";
import { computeStitchLayout } from "../src/scan/scan-stitch.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

function makeImageData(width, height, fill) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const [r, g, b, a] = fill(i % width, Math.floor(i / width));
        data[i * 4] = r;
        data[i * 4 + 1] = g;
        data[i * 4 + 2] = b;
        data[i * 4 + 3] = a === undefined ? 255 : a;
    }
    return { data, width, height };
}

function multiply3x3(a, b) {
    const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
            let v = 0;
            for (let k = 0; k < 3; k++) v += a[r][k] * b[k][c];
            out[r][c] = v;
        }
    }
    return out;
}

describe("Meteor Scan pure utilities", () => {
    it("formats bytes and sanitizes file names with a forced extension", () => {
        expect(formatScanBytes(512)).toBe("512 B");
        expect(formatScanBytes(1536)).toBe("1.5 KB");
        expect(formatScanBytes(2.5 * 1024 * 1024)).toBe("2.50 MB");
        expect(sanitizeScanFileName("../bukti:chat?.png")).toBe(".._bukti_chat_.png");
        expect(sanitizeScanFileName("hasil")).toBe("hasil.png");
        expect(sanitizeScanFileName("dok", "jpg")).toBe("dok.jpg");
        expect(sanitizeScanFileName("")).toBe("meteor-scan.png");
    });

    it("orders arbitrary quad points into TL, TR, BR, BL", () => {
        const shuffled = [
            { x: 100, y: 10 },
            { x: 110, y: 110 },
            { x: 0, y: 0 },
            { x: 10, y: 100 }
        ];
        const [tl, tr, br, bl] = orderQuadPoints(shuffled);
        expect(tl).toEqual({ x: 0, y: 0 });
        expect(tr).toEqual({ x: 100, y: 10 });
        expect(br).toEqual({ x: 110, y: 110 });
        expect(bl).toEqual({ x: 10, y: 100 });
    });

    it("estimates output dimensions from averaged opposite sides", () => {
        const dims = estimateOutputDimensions([
            { x: 0, y: 0 },
            { x: 200, y: 0 },
            { x: 200, y: 100 },
            { x: 0, y: 100 }
        ]);
        expect(dims).toEqual({ width: 200, height: 100 });
    });
});

describe("Meteor Scan homography warp", () => {
    it("solves a linear system and returns null for a singular one", () => {
        const x = solveLinearSystem([[2, 1], [1, 3]], [3, 5]);
        expect(x[0]).toBeCloseTo(0.8, 6);
        expect(x[1]).toBeCloseTo(1.4, 6);
        expect(solveLinearSystem([[1, 1], [1, 1]], [2, 3])).toBeNull();
    });

    it("computes a homography whose inverse round-trips to identity", () => {
        const src = [{ x: 10, y: 12 }, { x: 90, y: 8 }, { x: 95, y: 70 }, { x: 5, y: 66 }];
        const dst = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }];
        const h = computeHomography(src, dst);
        const hInv = invert3x3(h);
        const product = multiply3x3(h, hInv);
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                expect(product[r][c]).toBeCloseTo(r === c ? 1 : 0, 6);
            }
        }
    });

    it("maps the four source corners onto the destination corners", () => {
        const src = [{ x: 10, y: 12 }, { x: 90, y: 8 }, { x: 95, y: 70 }, { x: 5, y: 66 }];
        const dst = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 90 }, { x: 0, y: 90 }];
        const h = computeHomography(src, dst);
        for (let i = 0; i < 4; i++) {
            const w = h[2][0] * src[i].x + h[2][1] * src[i].y + h[2][2];
            const u = (h[0][0] * src[i].x + h[0][1] * src[i].y + h[0][2]) / w;
            const v = (h[1][0] * src[i].x + h[1][1] * src[i].y + h[1][2]) / w;
            expect(u).toBeCloseTo(dst[i].x, 4);
            expect(v).toBeCloseTo(dst[i].y, 4);
        }
    });

    it("rejects degenerate and collinear quads instead of producing NaN", () => {
        const collinear = validateQuad([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 20 }, { x: 30, y: 30 }]);
        expect(collinear.ok).toBe(false);
        expect(collinear.reason).toContain("Tarik keempat sudut");

        const tiny = validateQuad([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]);
        expect(tiny.ok).toBe(false);

        const src = makeImageData(40, 40, () => [120, 120, 120]);
        const warpFail = warpPerspective(src, [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }]);
        expect(warpFail.error).toBeTruthy();
        expect(warpFail.data).toBeUndefined();
    });

    it("warps a skewed quad to a clean rectangle without NaN pixels", () => {
        const src = makeImageData(120, 90, (x, y) => (((x >> 3) + (y >> 3)) % 2 ? [20, 40, 160] : [235, 235, 235]));
        const result = warpPerspective(src, [{ x: 8, y: 6 }, { x: 110, y: 10 }, { x: 104, y: 82 }, { x: 6, y: 78 }], 400);
        expect(result.error).toBeUndefined();
        expect(result.width).toBeGreaterThan(0);
        expect(result.height).toBeGreaterThan(0);
        expect(result.data.length).toBe(result.width * result.height * 4);
        for (let i = 0; i < result.data.length; i++) {
            expect(Number.isNaN(result.data[i])).toBe(false);
        }
    });
});

describe("Meteor Scan document filters", () => {
    it("exposes the four filter modes", () => {
        expect(SCAN_FILTER_MODES).toEqual(["original", "magic", "grayscale", "bw"]);
    });

    it("turns a gray gradient into a strictly black and white image", () => {
        const gradient = makeImageData(80, 80, (x) => { const g = Math.round((x / 79) * 255); return [g, g, g]; });
        const bw = applySauvolaBw(gradient, { k: 0.3 });
        for (let i = 0; i < bw.data.length; i += 4) {
            expect(bw.data[i] === 0 || bw.data[i] === 255).toBe(true);
            expect(bw.data[i + 3]).toBe(255);
        }
    });

    it("keeps dark ink dark after background division removes a shadow", () => {
        const shadowed = makeImageData(60, 60, (x, y) => {
            const shadow = 90 + (x / 59) * 120;
            const isInk = (y % 10) < 2;
            const v = isInk ? Math.max(0, shadow - 80) : shadow;
            return [v, v, v];
        });
        const bw = applySauvolaBw(shadowed, { k: 0.28 });
        let darkCount = 0;
        for (let i = 0; i < bw.data.length; i += 4) if (bw.data[i] === 0) darkCount++;
        expect(darkCount).toBeGreaterThan(0);
    });

    it("passes the original mode through unchanged", () => {
        const src = makeImageData(10, 10, () => [123, 45, 67]);
        const out = applyScanFilter(src, "original");
        expect(out.data[0]).toBe(123);
        expect(out.data[1]).toBe(45);
        expect(out.data[2]).toBe(67);
        expect(out.data).not.toBe(src.data);
    });
});

describe("Meteor Scan permanent redaction", () => {
    it("overwrites a solid block irreversibly and leaves the rest intact", () => {
        const img = makeImageData(40, 40, () => [200, 50, 50]);
        applyRedaction(img, [{ x0: 5, y0: 5, x1: 25, y1: 25 }], { mode: "solid", color: "#0f172a" });
        const inside = (10 * 40 + 10) * 4;
        expect([img.data[inside], img.data[inside + 1], img.data[inside + 2]]).toEqual([15, 23, 42]);
        const outside = (1 * 40 + 1) * 4;
        expect([img.data[outside], img.data[outside + 1], img.data[outside + 2]]).toEqual([200, 50, 50]);
    });

    it("averages each pixelate block into a single uniform color", () => {
        const img = makeImageData(60, 60, (x, y) => (((x + y) % 2) ? [255, 255, 255] : [0, 0, 0]));
        applyRedaction(img, [{ x0: 0, y0: 0, x1: 48, y1: 48 }], { mode: "pixelate", blockSize: 12 });
        const first = img.data[0];
        for (let y = 0; y < 12; y++) {
            for (let x = 0; x < 12; x++) {
                expect(img.data[(y * 60 + x) * 4]).toBe(first);
            }
        }
        expect(first).toBeGreaterThan(100);
        expect(first).toBeLessThan(160);
    });
});

describe("Meteor Scan vertical stitch", () => {
    it("stacks trimmed heights plus gaps at the target width", () => {
        const layout = computeStitchLayout(
            [{ width: 400, height: 800 }, { width: 300, height: 600 }],
            { targetWidth: 200, gapPx: 10, trimTopPct: 0.1, trimBottomPct: 0.1 }
        );
        expect(layout.width).toBe(200);
        expect(layout.height).toBe(650);
        expect(layout.placements).toHaveLength(2);
        expect(layout.placements[1].destY).toBe(330);
    });
});

describe("Meteor Scan ecosystem integration and AI awareness", () => {
    it("routes scan intents to the Meteor Scan manifest", () => {
        const doc = getFeatureContext("cara scan dokumen dan hapus bayangan", []);
        expect(doc).toContain("/scan");
        expect(doc).toContain("Meteor Scan");

        const stitch = getFeatureContext("gimana jahit screenshot chat jadi satu?", []);
        expect(stitch).toContain("/scan");

        const redact = getFeatureContext("mau sensor bukti chat biar nomor hp aman", []);
        expect(redact).toContain("/scan");
    });

    it("still returns the ecosystem overview with the Scan link for generic questions", () => {
        const eco = getFeatureContext("fitur apa saja yang ada di website ini?", []);
        expect(eco).toContain("Ekosistem Web Meteor");
        expect(eco).toContain("[Meteor Scan & Sensor](/scan)");
    });

    it("deduplicates the Scan manifest when /scan was discussed recently", () => {
        const recent = [
            { role: "user", content: "cara scan dokumen" },
            { role: "assistant", content: "Buka [Meteor Scan & Sensor](/scan) ya." }
        ];
        expect(getFeatureContext("scan dokumen lagi dong", recent)).toBe(null);
    });

    it("does not break Meteor Doc routing that comes before scan", () => {
        const doc = getFeatureContext("tolong watermark ktp", []);
        expect(doc).toContain("/doc");
    });
});

describe("Meteor Scan pages, routing, and Nov 22 standards", () => {
    it("ships the Scan pages, Lab card, routing, and worker prompt entry", () => {
        expect(existsSync("scan.html")).toBe(true);
        expect(existsSync("scan/index.html")).toBe(true);
        expect(existsSync("styles/scan.css")).toBe(true);

        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/scan"');
        expect(catalog).toContain("Meteor Scan");
        expect(catalog).toContain('hub: "tools"');

        const redirects = readFileSync("_redirects", "utf8");
        expect(redirects).toContain("/lab/scan /scan 301");

        const notFound = readFileSync("404.html", "utf8");
        expect(notFound).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('p === "/scan"');

        const featureContext = readFileSync("src/chat/feature-context.js", "utf8");
        expect(featureContext).toContain("Fitur: Meteor Scan & Sensor (/scan)");
        expect(featureContext).toContain("[Meteor Scan & Sensor](/scan)");
    });

    it("keeps every new Scan file within the Nov 22 standards", () => {
        const files = [
            "scan.html",
            "scan/index.html",
            "styles/scan.css",
            "src/scan/scan-utils.js",
            "src/scan/scan-warp.js",
            "src/scan/scan-filter.js",
            "src/scan/scan-stitch.js",
            "src/scan/scan-redact.js",
            "src/scan/scan-app.js",
            "src/scan/scan-copy-controller.js",
            "src/scan/scan-redact-controller.js",
            "lab.html"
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
        const css = readFileSync("styles/scan.css", "utf8");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)/i);
    });
});
