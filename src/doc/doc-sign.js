import { canvasToBlob } from "./doc-utils.js";

export class SignaturePadController {
    constructor(canvas, onChange) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");
        this.onChange = onChange;
        this.color = "#0f172a";
        this.thickness = 3;
        this.strokes = [];
        this.drawing = false;
        this.currentStroke = null;
        this.bindEvents();
        this.redraw();
    }

    setColor(color) {
        this.color = color || "#0f172a";
    }

    setThickness(thickness) {
        this.thickness = Math.max(1.5, Math.min(8, Number(thickness) || 3));
    }

    getPoint(e) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / Math.max(1, rect.width);
        const scaleY = this.canvas.height / Math.max(1, rect.height);
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY
        };
    }

    bindEvents() {
        this.canvas.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            this.canvas.setPointerCapture?.(e.pointerId);
            this.drawing = true;
            const pt = this.getPoint(e);
            this.currentStroke = { color: this.color, thickness: this.thickness, points: [pt] };
            this.strokes.push(this.currentStroke);
            this.redraw();
        });

        this.canvas.addEventListener("pointermove", (e) => {
            if (!this.drawing || !this.currentStroke) return;
            e.preventDefault();
            const pt = this.getPoint(e);
            const pts = this.currentStroke.points;
            const last = pts[pts.length - 1];
            if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
                pts.push(pt);
                this.redraw();
            }
        });

        const endStroke = () => {
            if (!this.drawing) return;
            this.drawing = false;
            this.currentStroke = null;
            this.onChange?.();
        };
        this.canvas.addEventListener("pointerup", endStroke);
        this.canvas.addEventListener("pointercancel", endStroke);
        this.canvas.addEventListener("pointerleave", endStroke);
    }

    undo() {
        if (this.strokes.length === 0) return;
        this.strokes.pop();
        this.redraw();
        this.onChange?.();
    }

    clear() {
        this.strokes = [];
        this.redraw();
        this.onChange?.();
    }

    hasInk() {
        return this.strokes.length > 0;
    }

    redraw() {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (const stroke of this.strokes) {
            const pts = stroke.points;
            if (pts.length === 0) continue;
            ctx.strokeStyle = stroke.color;
            ctx.fillStyle = stroke.color;
            ctx.lineWidth = stroke.thickness;

            if (pts.length === 1) {
                ctx.beginPath();
                ctx.arc(pts[0].x, pts[0].y, stroke.thickness / 2, 0, Math.PI * 2);
                ctx.fill();
                continue;
            }

            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length - 1; i++) {
                const mx = (pts[i].x + pts[i + 1].x) / 2;
                const my = (pts[i].y + pts[i + 1].y) / 2;
                ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
            }
            const tail = pts[pts.length - 1];
            ctx.lineTo(tail.x, tail.y);
            ctx.stroke();
        }
    }

    async toTrimmedPngBytes() {
        const trimmed = trimTransparentCanvas(this.canvas, 12);
        if (!trimmed) return null;
        const blob = await canvasToBlob(trimmed, "image/png", 1);
        return {
            bytes: new Uint8Array(await blob.arrayBuffer()),
            dataUrl: trimmed.toDataURL("image/png"),
            width: trimmed.width,
            height: trimmed.height
        };
    }
}

export function trimTransparentCanvas(sourceCanvas, padding = 10) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const ctx = sourceCanvas.getContext("2d");
    const data = ctx.getImageData(0, 0, w, h).data;

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const alpha = data[(y * w + x) * 4 + 3];
            if (alpha > 12) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) return null;

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const out = document.createElement("canvas");
    out.width = cropW + padding * 2;
    out.height = cropH + padding * 2;
    const outCtx = out.getContext("2d");
    outCtx.drawImage(sourceCanvas, minX, minY, cropW, cropH, padding, padding, cropW, cropH);
    return out;
}

export async function extractSignatureFromPhoto(img, threshold = 185, tintHex = "") {
    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(10, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(10, Math.round((img.naturalHeight || img.height) * scale));

    const work = document.createElement("canvas");
    work.width = w;
    work.height = h;
    const ctx = work.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const cutoff = Math.max(80, Math.min(245, Number(threshold) || 185));

    let tint = null;
    if (/^#[0-9a-f]{6}$/i.test(tintHex)) {
        tint = [
            parseInt(tintHex.slice(1, 3), 16),
            parseInt(tintHex.slice(3, 5), 16),
            parseInt(tintHex.slice(5, 7), 16)
        ];
    }

    for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum >= cutoff) {
            d[i + 3] = 0;
        } else {
            const strength = Math.min(1, (cutoff - lum) / Math.max(24, cutoff * 0.45));
            d[i + 3] = Math.round(strength * 255);
            if (tint) {
                d[i] = tint[0];
                d[i + 1] = tint[1];
                d[i + 2] = tint[2];
            }
        }
    }
    ctx.putImageData(imgData, 0, 0);

    const trimmed = trimTransparentCanvas(work, 12) || work;
    const blob = await canvasToBlob(trimmed, "image/png", 1);
    return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        dataUrl: trimmed.toDataURL("image/png"),
        width: trimmed.width,
        height: trimmed.height
    };
}
