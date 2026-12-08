import { decodeFileToCanvas, exportCanvasBlob, sanitizeBaseName } from "./studio-io.js";
import { applyAlphaMaskToCanvas, renderStudioComposition } from "./studio-bg.js";

export const MAX_BATCH_FILES = 100;

function extFromMime(mimeType) {
    if (mimeType === "image/png") return "png";
    if (mimeType === "image/webp") return "webp";
    return "jpg";
}

export async function runBatchPipeline({
    files = [],
    options = {},
    bgEngine = null,
    onItemProgress = null,
    signal = null,
    decodeFn = decodeFileToCanvas,
    exportFn = exportCanvasBlob,
    doc = document
} = {}) {
    const list = [...files].slice(0, MAX_BATCH_FILES);
    const total = list.length;
    const entries = [];
    const seenNames = new Map();
    let processed = 0;
    let failed = 0;
    let cancelled = false;
    let totalInputBytes = 0;
    let totalOutputBytes = 0;

    const mimeType = options.mimeType || "image/jpeg";
    const quality = Number(options.quality) || 0.9;
    const maxEdge = Number(options.maxEdge) || 0;
    const aspect = options.aspect || "original";
    const bgPreset = options.removeBg ? (options.bgPreset || "transparent") : "transparent";
    const customColor = options.customColor || "#ffffff";
    const shadow = Boolean(options.removeBg && options.shadow);
    const ext = extFromMime(mimeType);

    for (let i = 0; i < total; i++) {
        if (signal?.aborted) {
            cancelled = true;
            break;
        }
        const file = list[i];
        totalInputBytes += Number(file?.size) || 0;
        let decodedCanvas = null;
        let cutoutCanvas = null;
        let outCanvas = null;

        try {
            const decoded = await decodeFn(file, { maxEdge: maxEdge > 0 ? maxEdge : 4096, doc });
            decodedCanvas = decoded.canvas;

            let working = decodedCanvas;
            if (options.removeBg && bgEngine) {
                const seg = await bgEngine.segmentCanvas(decodedCanvas);
                cutoutCanvas = applyAlphaMaskToCanvas(decodedCanvas, seg.maskWidth, seg.maskHeight, seg.alphaBytes, {
                    featherPx: Number(options.featherPx) || 0,
                    doc
                });
                working = cutoutCanvas;
            }

            if (options.removeBg || aspect !== "original" || maxEdge > 0) {
                outCanvas = renderStudioComposition(working, {
                    bgPreset: options.removeBg ? bgPreset : (mimeType === "image/jpeg" ? "#ffffff" : "transparent"),
                    customColor,
                    shadow,
                    aspect,
                    padding: options.removeBg ? 0.06 : 0,
                    maxEdge,
                    doc
                });
            } else if (mimeType === "image/jpeg") {
                outCanvas = renderStudioComposition(working, {
                    bgPreset: "#ffffff",
                    aspect: "original",
                    padding: 0,
                    doc
                });
            } else {
                outCanvas = working;
            }

            const blob = await exportFn(outCanvas, { mimeType, quality });
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const base = sanitizeBaseName(file?.name, `foto-${i + 1}`);
            const prevCount = seenNames.get(base) || 0;
            seenNames.set(base, prevCount + 1);
            const finalName = prevCount > 0 ? `${base}-${prevCount + 1}.${ext}` : `${base}.${ext}`;

            entries.push({ name: finalName, mime: mimeType, blob, bytes });
            processed++;
            totalOutputBytes += bytes.byteLength;
            onItemProgress?.({
                index: i,
                total,
                name: finalName,
                ok: true,
                convertedFromHeic: decoded.convertedFromHeic,
                outBytes: bytes.byteLength
            });
        } catch (err) {
            failed++;
            onItemProgress?.({
                index: i,
                total,
                name: file?.name || `foto-${i + 1}`,
                ok: false,
                error: err?.message || "Gagal memproses."
            });
        } finally {
            for (const c of [decodedCanvas, cutoutCanvas, outCanvas]) {
                if (c) {
                    c.width = 0;
                    c.height = 0;
                }
            }
        }
    }

    return { entries, processed, failed, cancelled, totalInputBytes, totalOutputBytes };
}
