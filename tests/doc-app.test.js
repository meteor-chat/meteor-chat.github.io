import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync } from "fs";
import * as PDFLibNs from "pdf-lib";
import {
    PAS_FOTO_PRESETS,
    PRINT_SHEET_PRESETS,
    TARGET_KB_PRESETS,
    formatDocBytes,
    formatSavings,
    formatIndonesianDate,
    sanitizeDocFileName,
    parsePageRanges,
    mapCanvasToPdfCoords
} from "../src/doc/doc-utils.js";
import {
    buildMergedPdf,
    extractPdfPages,
    stampSignatureOnPdf,
    getPdfPageCount
} from "../src/doc/doc-pdf.js";
import { getFeatureContext } from "../src/chat/feature-context.js";

const { PDFDocument, StandardFonts, rgb } = PDFLibNs;

beforeAll(() => {
    globalThis.PDFLib = PDFLibNs;
});

async function makeSourcePdf(pageCount, label) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < pageCount; i++) {
        const page = doc.addPage([300, 400]);
        page.drawText(`${label} ${i + 1}`, { x: 40, y: 360, size: 18, font, color: rgb(0.1, 0.1, 0.1) });
    }
    return new Uint8Array(await doc.save());
}

function onePixelPng() {
    const b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    return Uint8Array.from(Buffer.from(b64, "base64"));
}

function pdfHead(bytes) {
    return String.fromCharCode(...bytes.slice(0, 5));
}

describe("Meteor Doc pure utilities", () => {
    it("parses page ranges into zero-based indices with dedupe and clamping", () => {
        expect(parsePageRanges("1-3, 5, 7-8", 10)).toEqual([0, 1, 2, 4, 6, 7]);
        expect(parsePageRanges("", 4)).toEqual([0, 1, 2, 3]);
        expect(parsePageRanges("   ", 3)).toEqual([0, 1, 2]);
        expect(parsePageRanges("2,2,2", 5)).toEqual([1]);
        expect(parsePageRanges("3-1", 5)).toEqual([2, 1, 0]);
        expect(parsePageRanges("4-99", 5)).toEqual([3, 4]);
        expect(parsePageRanges("0, 9", 5)).toEqual([]);
        expect(parsePageRanges("1-3", 0)).toEqual([]);
    });

    it("maps canvas top-left coords to PDF bottom-left coords with a Y flip and clamping", () => {
        const topLeft = mapCanvasToPdfCoords({
            x: 0, y: 0, width: 100, height: 50,
            canvasWidth: 400, canvasHeight: 600, pdfWidth: 800, pdfHeight: 1200
        });
        expect(topLeft.width).toBe(200);
        expect(topLeft.height).toBe(100);
        expect(topLeft.x).toBe(0);
        expect(topLeft.y).toBe(1100);

        const bottom = mapCanvasToPdfCoords({
            x: 300, y: 550, width: 100, height: 50,
            canvasWidth: 400, canvasHeight: 600, pdfWidth: 800, pdfHeight: 1200
        });
        expect(bottom.y).toBe(0);
        expect(bottom.x).toBe(600);

        const guarded = mapCanvasToPdfCoords({ x: 0, y: 0, width: 0, height: 0, canvasWidth: 0, canvasHeight: 0, pdfWidth: 0, pdfHeight: 0 });
        expect(guarded.width).toBeGreaterThanOrEqual(10);
        expect(guarded.height).toBeGreaterThanOrEqual(10);
        expect(guarded.x).toBeGreaterThanOrEqual(0);
        expect(guarded.y).toBeGreaterThanOrEqual(0);
    });

    it("formats bytes, savings, and Indonesian dates", () => {
        expect(formatDocBytes(512)).toBe("512 B");
        expect(formatDocBytes(1536)).toBe("1.5 KB");
        expect(formatDocBytes(2.5 * 1024 * 1024)).toBe("2.50 MB");
        expect(formatSavings(2.4 * 1024 * 1024, 186 * 1024)).toBe("2.40 MB -> 186.0 KB (-92%)");
        expect(formatSavings(100, 120)).toContain("+20%");
        expect(formatIndonesianDate(new Date(2026, 0, 5))).toBe("05-01-2026");
        expect(formatIndonesianDate(new Date(2026, 11, 31))).toBe("31-12-2026");
    });

    it("sanitizes document file names and forces an extension", () => {
        expect(sanitizeDocFileName("../rahasia:KTP*ku?.pdf")).toBe(".._rahasia_KTP_ku_.pdf");
        expect(sanitizeDocFileName("lamaran")).toBe("lamaran.pdf");
        expect(sanitizeDocFileName("foto", "jpg")).toBe("foto.jpg");
        expect(sanitizeDocFileName("")).toBe("meteor-doc.pdf");
        expect(sanitizeDocFileName("   ", "png")).toBe("meteor-doc.png");
    });

    it("exposes photo and print sheet presets plus target KB presets", () => {
        expect(Object.keys(PAS_FOTO_PRESETS)).toEqual(["2x3", "3x4", "4x6"]);
        expect(PAS_FOTO_PRESETS["3x4"]).toMatchObject({ width: 354, height: 472, mmW: 30, mmH: 40 });
        expect(PRINT_SHEET_PRESETS["4R"]).toMatchObject({ width: 1200, height: 1800 });
        expect(PRINT_SHEET_PRESETS["A4"]).toMatchObject({ width: 2480, height: 3508 });
        expect(TARGET_KB_PRESETS).toContain(200);
        expect(TARGET_KB_PRESETS).toContain(500);
    });
});

describe("Meteor Doc real PDF operations (pdf-lib)", () => {
    it("merges mixed PDF pages and an image, splits, rotates, and stamps a signature", async () => {
        const docA = await makeSourcePdf(3, "A");
        const docB = await makeSourcePdf(2, "B");
        const png = onePixelPng();

        expect(await getPdfPageCount(docA)).toBe(3);

        const merged = await buildMergedPdf([
            { kind: "pdf-page", sourceId: "a", pdfBytes: docA, pageIndex: 0, rotation: 90 },
            { kind: "pdf-page", sourceId: "a", pdfBytes: docA, pageIndex: 2, rotation: 0 },
            { kind: "pdf-page", sourceId: "b", pdfBytes: docB, pageIndex: 1, rotation: 0 },
            { kind: "image", bytes: png, mime: "image/png", rotation: 0 }
        ], { pageSize: "A4", margin: 16 });
        expect(pdfHead(merged)).toBe("%PDF-");
        const mergedDoc = await PDFDocument.load(merged);
        expect(mergedDoc.getPageCount()).toBe(4);
        expect(mergedDoc.getPages()[0].getRotation().angle).toBe(90);

        const extracted = await extractPdfPages(docA, [0, 2, 99]);
        expect(pdfHead(extracted)).toBe("%PDF-");
        expect((await PDFDocument.load(extracted)).getPageCount()).toBe(2);

        const stamped = await stampSignatureOnPdf(docA, {
            pageIndex: 0,
            pngBytes: png,
            x: 20,
            y: 20,
            width: 80,
            height: 40,
            captionText: "Ditandatangani 02-12-2026"
        });
        expect(pdfHead(stamped)).toBe("%PDF-");
        expect((await PDFDocument.load(stamped)).getPageCount()).toBe(3);
    });
});

describe("Meteor Doc ecosystem integration and AI awareness", () => {
    it("routes document intents to the Meteor Doc manifest", () => {
        const ktp = getFeatureContext("gimana cara watermark ktp anti pinjol di sini?", []);
        expect(ktp).toContain("/doc");
        expect(ktp).toContain("Meteor Doc");

        const compress = getFeatureContext("tolong kompres pdf ke bawah 500 kb", []);
        expect(compress).toContain("/doc");

        const pasfoto = getFeatureContext("bikin pas foto 3x4 buat cpns dong", []);
        expect(pasfoto).toContain("/doc");

        const esign = getFeatureContext("cara tanda tangan digital di pdf", []);
        expect(esign).toContain("/doc");
    });

    it("still returns the ecosystem overview (now including Meteor Doc) for generic questions", () => {
        const eco = getFeatureContext("fitur apa saja yang ada di website ini?", []);
        expect(eco).toContain("Ekosistem Web Meteor");
        expect(eco).toContain("[Meteor Doc](/doc)");
    });

    it("deduplicates the Doc manifest when /doc was discussed recently", () => {
        const recent = [
            { role: "user", content: "cara kompres pdf" },
            { role: "assistant", content: "Silakan buka [Meteor Doc](/doc) untuk itu." }
        ];
        expect(getFeatureContext("kompres pdf lagi dong", recent)).toBe(null);
    });
});

describe("Meteor Doc pages, routing, and Nov 22 standards", () => {
    it("ships the Doc pages, Lab card, routing, and worker prompt entry", () => {
        expect(existsSync("doc.html")).toBe(true);
        expect(existsSync("doc/index.html")).toBe(true);
        expect(existsSync("styles/doc.css")).toBe(true);
        expect(existsSync("vendor/pdf-lib/pdf-lib.min.js")).toBe(true);
        expect(existsSync("vendor/pdfjs/pdf.min.mjs")).toBe(true);
        expect(existsSync("vendor/pdfjs/pdf.worker.min.mjs")).toBe(true);

        const catalog = readFileSync("src/core/catalog.js", "utf8");
        expect(catalog).toContain('href: "/doc"');
        expect(catalog).toContain("Meteor Doc");
        expect(catalog).toContain('hub: "tools"');

        const redirects = readFileSync("_redirects", "utf8");
        expect(redirects).toContain("/lab/doc /doc 301");

        const notFound = readFileSync("404.html", "utf8");
        expect(notFound).toContain("./src/core/not-found-boot.js");
        const notFoundBoot = readFileSync("src/core/not-found-boot.js", "utf8");
        expect(notFoundBoot).toContain('p === "/doc"');

        const featureContext = readFileSync("src/chat/feature-context.js", "utf8");
        expect(featureContext).toContain("Fitur: Meteor Doc (/doc)");
        expect(featureContext).toContain("[Meteor Doc](/doc)");
    });

    it("keeps every new Doc file within the Nov 22 standards", () => {
        const files = [
            "doc.html",
            "doc/index.html",
            "styles/doc.css",
            "src/doc/doc-utils.js",
            "src/doc/doc-pdf.js",
            "src/doc/doc-watermark.js",
            "src/doc/doc-sign.js",
            "src/doc/doc-pasfoto.js",
            "src/doc/doc-app.js",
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
        const css = readFileSync("styles/doc.css", "utf8");
        expect(css).not.toMatch(/font-weight:\s*(700|800|900|bold)/i);
    });
});
