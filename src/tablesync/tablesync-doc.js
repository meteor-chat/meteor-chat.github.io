import { getPdfJs, getPdfLib } from "../doc/doc-pdf.js";

function hexToRgbNorm(hex) {
    const clean = String(hex || "#38bdf8").replace("#", "");
    const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean, 16);
    if (!Number.isFinite(n)) return { r: 0.22, g: 0.74, b: 0.97 };
    return {
        r: ((n >> 16) & 255) / 255,
        g: ((n >> 8) & 255) / 255,
        b: (n & 255) / 255
    };
}

export class TableSyncDocEngine {
    constructor(canvasEl) {
        this.canvas = canvasEl;
        this.ctx = canvasEl.getContext("2d");
        this.kind = "blank";
        this.fileName = "Papan Diskusi";
        this.mime = "application/x-tablesync-blank";
        this.rawBytes = null;
        this.pdfDoc = null;
        this.imageEl = null;
        this.pageCount = 1;
        this.currentPage = 1;
        this.baseWidth = 1280;
        this.baseHeight = 800;
        this.activeRenderTask = null;
    }

    async loadBlank() {
        this.cancelRender();
        this.kind = "blank";
        this.fileName = "Papan Diskusi";
        this.mime = "application/x-tablesync-blank";
        this.rawBytes = null;
        this.pdfDoc = null;
        this.imageEl = null;
        this.pageCount = 1;
        this.currentPage = 1;
        this.baseWidth = 1280;
        this.baseHeight = 800;
    }

    async loadBytes(bytes, { name = "dokumen", mime = "application/pdf" } = {}) {
        this.cancelRender();
        this.rawBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        this.fileName = name;
        this.mime = mime;

        if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
            const pdfjs = await getPdfJs();
            const loadingTask = pdfjs.getDocument({ data: this.rawBytes.slice() });
            this.pdfDoc = await loadingTask.promise;
            this.imageEl = null;
            this.kind = "pdf";
            this.pageCount = this.pdfDoc.numPages || 1;
            this.currentPage = 1;
            const page = await this.pdfDoc.getPage(1);
            const vp = page.getViewport({ scale: 1 });
            this.baseWidth = vp.width;
            this.baseHeight = vp.height;
            return;
        }

        const blob = new Blob([this.rawBytes], { type: mime || "image/png" });
        const url = URL.createObjectURL(blob);
        try {
            const img = new globalThis.Image();
            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = () => reject(new Error("Gagal memuat gambar."));
                img.src = url;
            });
            this.imageEl = img;
            this.pdfDoc = null;
            this.kind = "image";
            this.pageCount = 1;
            this.currentPage = 1;
            this.baseWidth = img.naturalWidth || 1280;
            this.baseHeight = img.naturalHeight || 800;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    cancelRender() {
        if (this.activeRenderTask && typeof this.activeRenderTask.cancel === "function") {
            try { this.activeRenderTask.cancel(); } catch {}
        }
        this.activeRenderTask = null;
    }

    async renderPage(pageNum, cssWidth, cssHeight) {
        const safePage = Math.max(1, Math.min(this.pageCount, Number(pageNum) || 1));
        this.currentPage = safePage;
        const dpr = Math.min(2.5, globalThis.devicePixelRatio || 1);
        const w = Math.max(1, Math.floor(cssWidth));
        const h = Math.max(1, Math.floor(cssHeight));

        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;

        if (this.kind === "blank") {
            const ctx = this.ctx;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = "#111216";
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = "rgba(255,255,255,0.06)";
            ctx.lineWidth = 1;
            const step = 32;
            ctx.beginPath();
            for (let x = step; x < w; x += step) {
                ctx.moveTo(x, 0);
                ctx.lineTo(x, h);
            }
            for (let y = step; y < h; y += step) {
                ctx.moveTo(0, y);
                ctx.lineTo(w, y);
            }
            ctx.stroke();
            return;
        }

        if (this.kind === "image" && this.imageEl) {
            const ctx = this.ctx;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(this.imageEl, 0, 0, w, h);
            return;
        }

        if (this.kind === "pdf" && this.pdfDoc) {
            this.cancelRender();
            const page = await this.pdfDoc.getPage(safePage);
            const baseVp = page.getViewport({ scale: 1 });
            this.baseWidth = baseVp.width;
            this.baseHeight = baseVp.height;
            const scale = w / baseVp.width;
            const viewport = page.getViewport({ scale });
            const task = page.render({
                canvasContext: this.ctx,
                viewport,
                transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
            });
            this.activeRenderTask = task;
            try {
                await task.promise;
            } catch (err) {
                if (err?.name !== "RenderingCancelledException") throw err;
            } finally {
                if (this.activeRenderTask === task) this.activeRenderTask = null;
            }
        }
    }

    async exportAnnotatedBytes(strokesByPage) {
        if (this.kind === "pdf" && this.rawBytes) {
            const { PDFDocument, rgb } = await getPdfLib();
            const pdfDoc = await PDFDocument.load(this.rawBytes, { ignoreEncryption: true });
            const pages = pdfDoc.getPages();
            for (let p = 1; p <= pages.length; p++) {
                const strokes = strokesByPage.get(p) || [];
                if (strokes.length === 0) continue;
                const page = pages[p - 1];
                const { width, height } = page.getSize();
                for (const st of strokes) {
                    const pts = st.points || [];
                    if (pts.length < 2) continue;
                    const c = hexToRgbNorm(st.color);
                    const thickness = Math.max(1, (st.width || 0.004) * width);
                    const opacity = st.tool === "highlight" ? 0.35 : 0.95;
                    for (let i = 1; i < pts.length; i++) {
                        page.drawLine({
                            start: { x: pts[i - 1].nx * width, y: height - pts[i - 1].ny * height },
                            end: { x: pts[i].nx * width, y: height - pts[i].ny * height },
                            thickness,
                            color: rgb(c.r, c.g, c.b),
                            opacity
                        });
                    }
                }
            }
            const out = await pdfDoc.save();
            return {
                bytes: out,
                mime: "application/pdf",
                ext: "pdf"
            };
        }

        const outCanvas = document.createElement("canvas");
        outCanvas.width = this.canvas.width;
        outCanvas.height = this.canvas.height;
        const ctx = outCanvas.getContext("2d");
        ctx.drawImage(this.canvas, 0, 0);
        const strokes = strokesByPage.get(this.currentPage) || [];
        for (const st of strokes) {
            const pts = st.points || [];
            if (pts.length < 2) continue;
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = st.color || "#38bdf8";
            ctx.globalAlpha = st.tool === "highlight" ? 0.35 : 1;
            ctx.lineWidth = Math.max(2, (st.width || 0.004) * outCanvas.width);
            ctx.beginPath();
            ctx.moveTo(pts[0].nx * outCanvas.width, pts[0].ny * outCanvas.height);
            for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].nx * outCanvas.width, pts[i].ny * outCanvas.height);
            }
            ctx.stroke();
            ctx.restore();
        }
        const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, "image/png"));
        return {
            bytes: new Uint8Array(await blob.arrayBuffer()),
            mime: "image/png",
            ext: "png"
        };
    }
}
