import { computeResizeDimensions } from "./studio-io.js";

export const STUDIO_BG_PRESETS = Object.freeze({
    transparent: { id: "transparent", label: "Transparan", type: "transparent" },
    "#ffffff": { id: "#ffffff", label: "Putih UMKM", type: "solid", color: "#ffffff" },
    "#db1514": { id: "#db1514", label: "Merah Pasfoto", type: "solid", color: "#db1514" },
    "#0b5ed7": { id: "#0b5ed7", label: "Biru Pasfoto", type: "solid", color: "#0b5ed7" },
    "#0b0b0b": { id: "#0b0b0b", label: "Obsidian", type: "solid", color: "#0b0b0b" },
    "grad-studio": { id: "grad-studio", label: "Studio Abu", type: "gradient", stops: ["#f4f4f5", "#d4d4d8"] },
    "grad-warm": { id: "grad-warm", label: "Krem Hangat", type: "gradient", stops: ["#faf5ee", "#eadbc8"] },
    "grad-slate": { id: "grad-slate", label: "Slate Gelap", type: "gradient", stops: ["#0f172a", "#1e293b"] }
});

export function computeAlphaBounds(alphaBytes, w, h, threshold = 24) {
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            if (alphaBytes[row + x] >= threshold) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) {
        return { minX: 0, minY: 0, maxX: w - 1, maxY: h - 1, empty: true };
    }
    return { minX, minY, maxX, maxY, empty: false };
}

export function applyAlphaMaskToCanvas(sourceCanvas, maskWidth, maskHeight, alphaBytes, { featherPx = 0, doc = document } = {}) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const maskCanvas = doc.createElement("canvas");
    maskCanvas.width = maskWidth;
    maskCanvas.height = maskHeight;
    const maskCtx = maskCanvas.getContext("2d");
    const maskImg = maskCtx.createImageData(maskWidth, maskHeight);
    const total = maskWidth * maskHeight;
    for (let i = 0; i < total; i++) {
        const o = i * 4;
        maskImg.data[o] = 255;
        maskImg.data[o + 1] = 255;
        maskImg.data[o + 2] = 255;
        maskImg.data[o + 3] = alphaBytes[i] ?? 255;
    }
    maskCtx.putImageData(maskImg, 0, 0);

    const out = doc.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
    ctx.globalCompositeOperation = "destination-in";
    const blur = Math.max(0, Math.min(8, Number(featherPx) || 0));
    if (blur > 0) {
        ctx.filter = `blur(${blur}px)`;
    }
    ctx.drawImage(maskCanvas, 0, 0, w, h);
    ctx.filter = "none";
    ctx.globalCompositeOperation = "source-over";
    return out;
}

export function renderStudioComposition(cutoutCanvas, {
    bgPreset = "transparent",
    customColor = "#ffffff",
    shadow = false,
    aspect = "original",
    padding = 0.08,
    maxEdge = 0,
    doc = document
} = {}) {
    const sw = cutoutCanvas.width;
    const sh = cutoutCanvas.height;
    const target = computeResizeDimensions(sw, sh, { maxEdge, aspect });
    const out = doc.createElement("canvas");
    out.width = target.width;
    out.height = target.height;
    const ctx = out.getContext("2d");

    const spec = STUDIO_BG_PRESETS[bgPreset];
    if (bgPreset === "custom") {
        ctx.fillStyle = customColor || "#ffffff";
        ctx.fillRect(0, 0, target.width, target.height);
    } else if (spec?.type === "solid") {
        ctx.fillStyle = spec.color;
        ctx.fillRect(0, 0, target.width, target.height);
    } else if (spec?.type === "gradient") {
        const grad = ctx.createLinearGradient(0, 0, 0, target.height);
        grad.addColorStop(0, spec.stops[0]);
        grad.addColorStop(1, spec.stops[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, target.width, target.height);
    }

    const pad = bgPreset === "transparent" && aspect === "original" ? 0 : Math.max(0, Math.min(0.25, Number(padding) || 0));
    const availW = target.width * (1 - pad * 2);
    const availH = target.height * (1 - pad * 2);
    const ratio = Math.min(availW / sw, availH / sh);
    const drawW = Math.round(sw * ratio);
    const drawH = Math.round(sh * ratio);
    const drawX = Math.round((target.width - drawW) / 2);
    const drawY = Math.round((target.height - drawH) / 2);

    if (shadow && bgPreset !== "transparent") {
        ctx.save();
        const cx = drawX + drawW / 2;
        const cy = Math.min(target.height - 8, drawY + drawH - Math.max(4, drawH * 0.02));
        const rx = Math.max(24, drawW * 0.34);
        const ry = Math.max(8, drawH * 0.045);
        const rg = ctx.createRadialGradient(cx, cy, rx * 0.12, cx, cy, rx);
        rg.addColorStop(0, "rgba(0, 0, 0, 0.28)");
        rg.addColorStop(0.6, "rgba(0, 0, 0, 0.10)");
        rg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
        ctx.shadowBlur = Math.max(12, Math.round(target.width * 0.022));
        ctx.shadowOffsetY = Math.max(4, Math.round(target.height * 0.01));
        ctx.drawImage(cutoutCanvas, drawX, drawY, drawW, drawH);
        ctx.restore();
        return out;
    }

    ctx.drawImage(cutoutCanvas, drawX, drawY, drawW, drawH);
    return out;
}

export class StudioBgEngine {
    constructor() {
        this.worker = null;
        this.reqId = 0;
        this.pending = new Map();
    }

    ensureWorker() {
        if (this.worker) return this.worker;
        const workerUrl = new URL("./studio-bg-worker.js", import.meta.url);
        this.worker = new Worker(workerUrl, { type: "module" });
        this.worker.onmessage = (event) => {
            const msg = event.data;
            if (!msg || !msg.id) return;
            const entry = this.pending.get(msg.id);
            if (!entry) return;
            if (msg.type === "progress") {
                entry.onProgress?.(msg);
                return;
            }
            this.pending.delete(msg.id);
            if (msg.type === "error") {
                entry.reject(new Error(msg.message || "Gagal memproses latar."));
                return;
            }
            if (msg.type === "result") {
                entry.resolve({
                    maskWidth: msg.maskWidth,
                    maskHeight: msg.maskHeight,
                    alphaBytes: new Uint8ClampedArray(msg.alphaBuffer),
                    device: msg.device || "wasm"
                });
            }
        };
        this.worker.onerror = (err) => {
            for (const entry of this.pending.values()) {
                entry.reject(new Error(err?.message || "Worker AI berhenti."));
            }
            this.pending.clear();
            this.dispose();
        };
        return this.worker;
    }

    segmentCanvas(canvas, { onProgress = null } = {}) {
        const w = canvas.width;
        const h = canvas.height;
        const imgData = canvas.getContext("2d").getImageData(0, 0, w, h);
        const copy = new Uint8ClampedArray(imgData.data);
        const worker = this.ensureWorker();
        const id = ++this.reqId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject, onProgress });
            worker.postMessage(
                { type: "segment", id, width: w, height: h, rgbaBuffer: copy.buffer },
                [copy.buffer]
            );
        });
    }

    dispose() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
        this.pending.clear();
    }
}
