import { canvasToBlob } from "./doc-utils.js";

let pdfLibPromise = null;
let pdfJsPromise = null;

export async function getPdfLib() {
    if (globalThis.PDFLib) return globalThis.PDFLib;
    if (pdfLibPromise) return pdfLibPromise;

    pdfLibPromise = (async () => {
        if (typeof document !== "undefined") {
            await new Promise((resolve, reject) => {
                const existing = document.querySelector('script[data-meteor-pdflib="1"]');
                if (existing) {
                    if (globalThis.PDFLib) {
                        resolve();
                        return;
                    }
                    existing.addEventListener("load", () => resolve(), { once: true });
                    existing.addEventListener("error", () => reject(new Error("Gagal memuat pdf-lib.")), { once: true });
                    return;
                }
                const script = document.createElement("script");
                script.src = "./vendor/pdf-lib/pdf-lib.min.js";
                script.dataset.meteorPdflib = "1";
                script.onload = () => resolve();
                script.onerror = () => reject(new Error("Gagal memuat library PDF lokal."));
                document.head.appendChild(script);
            });
            if (globalThis.PDFLib) return globalThis.PDFLib;
        }
        const mod = await import("pdf-lib");
        return mod;
    })();

    return pdfLibPromise;
}

export async function getPdfJs() {
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = (async () => {
        const modUrl = new URL("../../vendor/pdfjs/pdf.min.mjs", import.meta.url).href;
        const workerUrl = new URL("../../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
        const pdfjs = await import(modUrl);
        if (pdfjs?.GlobalWorkerOptions) {
            pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
            if (typeof Worker === "function") {
                try {
                    pdfjs.GlobalWorkerOptions.workerPort = new Worker(workerUrl, { type: "module" });
                } catch {}
            }
        }
        return pdfjs;
    })();
    return pdfJsPromise;
}

function scrubMetadata(pdfDoc) {
    try {
        pdfDoc.setTitle("");
        pdfDoc.setAuthor("");
        pdfDoc.setSubject("");
        pdfDoc.setKeywords([]);
        pdfDoc.setProducer("Meteor Doc");
        pdfDoc.setCreator("Meteor Doc");
    } catch {}
}

export async function getPdfPageCount(pdfBytes) {
    const { PDFDocument } = await getPdfLib();
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    return doc.getPageCount();
}

export async function buildMergedPdf(items, { pageSize = "auto", margin = 16 } = {}) {
    const { PDFDocument, degrees } = await getPdfLib();
    const outDoc = await PDFDocument.create();
    const loadedCache = new Map();

    for (const item of items) {
        if (item.kind === "pdf-page") {
            let srcDoc = loadedCache.get(item.sourceId);
            if (!srcDoc) {
                srcDoc = await PDFDocument.load(item.pdfBytes, { ignoreEncryption: true });
                loadedCache.set(item.sourceId, srcDoc);
            }
            const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
            const extraRot = Number(item.rotation) || 0;
            if (extraRot !== 0) {
                const cur = copied.getRotation().angle || 0;
                copied.setRotation(degrees((cur + extraRot) % 360));
            }
            outDoc.addPage(copied);
        } else if (item.kind === "image") {
            const isPng = String(item.mime || "").includes("png");
            const img = isPng ? await outDoc.embedPng(item.bytes) : await outDoc.embedJpg(item.bytes);
            const pad = Math.max(0, Number(margin) || 0);
            let pw = img.width + pad * 2;
            let ph = img.height + pad * 2;
            if (pageSize === "A4") {
                const landscape = img.width > img.height;
                pw = landscape ? 841.89 : 595.28;
                ph = landscape ? 595.28 : 841.89;
            }
            const page = outDoc.addPage([pw, ph]);
            const availW = Math.max(10, pw - pad * 2);
            const availH = Math.max(10, ph - pad * 2);
            const scale = Math.min(availW / img.width, availH / img.height);
            const drawW = img.width * scale;
            const drawH = img.height * scale;
            page.drawImage(img, {
                x: (pw - drawW) / 2,
                y: (ph - drawH) / 2,
                width: drawW,
                height: drawH
            });
            const extraRot = Number(item.rotation) || 0;
            if (extraRot !== 0) {
                page.setRotation(degrees(extraRot % 360));
            }
        }
    }

    scrubMetadata(outDoc);
    return await outDoc.save({ useObjectStreams: true });
}

export async function extractPdfPages(pdfBytes, zeroBasedIndices) {
    const { PDFDocument } = await getPdfLib();
    const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const outDoc = await PDFDocument.create();
    const valid = zeroBasedIndices.filter((i) => i >= 0 && i < srcDoc.getPageCount());
    const copied = await outDoc.copyPages(srcDoc, valid);
    for (const p of copied) outDoc.addPage(p);
    scrubMetadata(outDoc);
    return await outDoc.save({ useObjectStreams: true });
}

export async function stampSignatureOnPdf(pdfBytes, { pageIndex = 0, pngBytes, x, y, width, height, captionText = "" }) {
    const { PDFDocument, StandardFonts, rgb } = await getPdfLib();
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();
    const idx = Math.max(0, Math.min(pages.length - 1, Number(pageIndex) || 0));
    const page = pages[idx];

    const sigImg = await pdfDoc.embedPng(pngBytes);
    page.drawImage(sigImg, { x, y, width, height });

    const cleanCaption = String(captionText || "").trim();
    if (cleanCaption) {
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        page.drawText(cleanCaption, {
            x,
            y: Math.max(6, y - 12),
            size: 9,
            font,
            color: rgb(0.18, 0.22, 0.28)
        });
    }

    return await pdfDoc.save({ useObjectStreams: true });
}

export async function renderPdfPageToCanvas(pdfBytes, pageNumber, canvas, scale = 1.35) {
    const pdfjs = await getPdfJs();
    const copy = pdfBytes instanceof Uint8Array ? pdfBytes.slice(0) : new Uint8Array(pdfBytes).slice(0);
    const loadingTask = pdfjs.getDocument({ data: copy });
    try {
        const doc = await loadingTask.promise;
        const page = await doc.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(2, window.devicePixelRatio || 1);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        await page.render({ canvasContext: ctx, viewport }).promise;
        return {
            pageCount: doc.numPages,
            pdfWidth: baseViewport.width,
            pdfHeight: baseViewport.height,
            renderWidth: viewport.width,
            renderHeight: viewport.height
        };
    } finally {
        try {
            await loadingTask.destroy();
        } catch {}
    }
}

export async function renderPdfThumbnailUrl(pdfBytes, pageNumber, targetWidth = 170) {
    const pdfjs = await getPdfJs();
    const copy = pdfBytes instanceof Uint8Array ? pdfBytes.slice(0) : new Uint8Array(pdfBytes).slice(0);
    const loadingTask = pdfjs.getDocument({ data: copy });
    try {
        const doc = await loadingTask.promise;
        const page = await doc.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.max(0.2, Math.min(0.9, targetWidth / base.width));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        return canvas.toDataURL("image/jpeg", 0.72);
    } finally {
        try {
            await loadingTask.destroy();
        } catch {}
    }
}

export async function compressPdfToTargetKb(pdfBytes, targetKb, onProgress) {
    const targetBytes = Math.max(30 * 1024, (Number(targetKb) || 500) * 1024);
    const { PDFDocument } = await getPdfLib();
    const pdfjs = await getPdfJs();
    const copy = pdfBytes instanceof Uint8Array ? pdfBytes.slice(0) : new Uint8Array(pdfBytes).slice(0);
    const loadingTask = pdfjs.getDocument({ data: copy });

    try {
        const srcDoc = await loadingTask.promise;
        const totalPages = srcDoc.numPages;

        const buildAt = async (dpiScale, jpegQuality) => {
            const outDoc = await PDFDocument.create();
            for (let p = 1; p <= totalPages; p++) {
                onProgress?.(`Memproses halaman ${p}/${totalPages} (skala ${Math.round(dpiScale * 100)}%, kualitas ${Math.round(jpegQuality * 100)}%)...`);
                const page = await srcDoc.getPage(p);
                const baseVp = page.getViewport({ scale: 1 });
                const vp = page.getViewport({ scale: dpiScale });
                const c = document.createElement("canvas");
                c.width = Math.max(120, Math.floor(vp.width));
                c.height = Math.max(120, Math.floor(vp.height));
                const ctx = c.getContext("2d");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, c.width, c.height);
                await page.render({ canvasContext: ctx, viewport: vp }).promise;

                const blob = await canvasToBlob(c, "image/jpeg", jpegQuality);
                const jpgBytes = new Uint8Array(await blob.arrayBuffer());
                const embedded = await outDoc.embedJpg(jpgBytes);
                const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
                outPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
            }
            scrubMetadata(outDoc);
            return await outDoc.save({ useObjectStreams: true });
        };

        const steps = [
            { scale: 1.5, q: 0.78 },
            { scale: 1.3, q: 0.64 },
            { scale: 1.15, q: 0.52 },
            { scale: 1.0, q: 0.42 },
            { scale: 0.85, q: 0.34 },
            { scale: 0.72, q: 0.26 }
        ];

        let smallest = null;
        for (const step of steps) {
            const bytes = await buildAt(step.scale, step.q);
            if (!smallest || bytes.byteLength < smallest.byteLength) {
                smallest = bytes;
            }
            if (bytes.byteLength <= targetBytes) {
                return { bytes, hitTarget: true, pageCount: totalPages };
            }
        }
        return { bytes: smallest, hitTarget: Boolean(smallest && smallest.byteLength <= targetBytes), pageCount: totalPages };
    } finally {
        try {
            await loadingTask.destroy();
        } catch {}
    }
}
