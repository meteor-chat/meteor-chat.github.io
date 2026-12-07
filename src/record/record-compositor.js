export const STUDIO_BACKDROPS = Object.freeze({
    none: { id: "none", label: "Polos", type: "none" },
    obsidian: { id: "obsidian", label: "Obsidian", type: "gradient", stops: ["#070707", "#1c1c1c"] },
    light: { id: "light", label: "Terang", type: "gradient", stops: ["#f5f5f5", "#e2e2e2"] },
    slate: { id: "slate", label: "Slate", type: "gradient", stops: ["#0f172a", "#1e293b"] },
    aurora: { id: "aurora", label: "Aurora", type: "gradient", stops: ["#09111e", "#0c2738"] },
    paper: { id: "paper", label: "Paper", type: "solid", color: "#fafafa" }
});

export function shouldUseCanvas({ mode = "screen", backdrop = "none", hasCam = false, mirrorCam = true } = {}) {
    if (mode === "screen-cam" && hasCam) return true;
    if (backdrop && backdrop !== "none") return true;
    if (mode === "cam" && mirrorCam) return true;
    return false;
}

function drawRoundedPath(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    if (typeof ctx.roundRect === "function") {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        return;
    }
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function computePrimarySize(track, maxWidth = 1920, maxHeight = 1080) {
    const settings = track?.getSettings?.() || {};
    let w = Number(settings.width) || 1280;
    let h = Number(settings.height) || 720;
    if (w > maxWidth || h > maxHeight) {
        const scale = Math.min(maxWidth / w, maxHeight / h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
    }
    if (w % 2 !== 0) w++;
    if (h % 2 !== 0) h++;
    return { width: w, height: h };
}

function createHiddenVideo(doc, stream) {
    const video = doc.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream || null;
    video.play?.().catch(() => {});
    return video;
}

export class RecordCompositor {
    constructor(doc = document) {
        this.doc = doc;
        this.canvas = null;
        this.ctx = null;
        this.screenVideo = null;
        this.camVideo = null;
        this.worker = null;
        this.workerUrl = "";
        this.fallbackTimer = null;
        this.outputStream = null;
        this.config = {
            mode: "screen",
            fps: 30,
            backdrop: "none",
            corner: "br",
            camShape: "circle",
            camSize: "m",
            mirrorCam: true
        };
    }

    updateConfig(partial = {}) {
        this.config = { ...this.config, ...partial };
    }

    start({ screenStream = null, camStream = null, config = {} } = {}) {
        this.stop();
        this.updateConfig(config);
        const mode = this.config.mode;
        const camTrack = camStream?.getVideoTracks?.()[0] || null;
        const screenTrack = screenStream?.getVideoTracks?.()[0] || null;
        const hasCam = Boolean(camTrack);

        if (!shouldUseCanvas({ mode, backdrop: this.config.backdrop, hasCam, mirrorCam: this.config.mirrorCam })) {
            const directTrack = mode === "cam" ? camTrack : screenTrack;
            return { videoTrack: directTrack, canvas: null, passthrough: true };
        }

        const primaryTrack = mode === "cam" ? camTrack : (screenTrack || camTrack);
        const { width, height } = computePrimarySize(primaryTrack, config.maxWidth || 1920, config.maxHeight || 1080);

        const canvas = this.doc.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");

        if (screenStream && mode !== "cam") {
            this.screenVideo = createHiddenVideo(this.doc, screenStream);
        }
        if (camStream && mode !== "screen") {
            this.camVideo = createHiddenVideo(this.doc, camStream);
        }

        this.drawFrame();
        this.startTickLoop(this.config.fps || 30);

        const fps = Math.max(15, Math.min(60, Number(this.config.fps) || 30));
        this.outputStream = typeof canvas.captureStream === "function" ? canvas.captureStream(fps) : null;
        const videoTrack = this.outputStream?.getVideoTracks?.()[0] || primaryTrack;
        return { videoTrack, canvas, passthrough: false };
    }

    startTickLoop(fps) {
        const intervalMs = Math.max(16, Math.round(1000 / Math.max(15, Number(fps) || 30)));
        if (typeof globalThis.Worker === "function" && typeof URL.createObjectURL === "function") {
            try {
                const code = `setInterval(()=>postMessage(1),${intervalMs});`;
                const blob = new Blob([code], { type: "application/javascript" });
                this.workerUrl = URL.createObjectURL(blob);
                this.worker = new globalThis.Worker(this.workerUrl);
                this.worker.onmessage = () => this.drawFrame();
                return;
            } catch {}
        }
        this.fallbackTimer = setInterval(() => this.drawFrame(), intervalMs);
    }

    drawBackdrop(ctx, w, h) {
        const spec = STUDIO_BACKDROPS[this.config.backdrop] || STUDIO_BACKDROPS.none;
        if (spec.type === "gradient") {
            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, spec.stops[0]);
            grad.addColorStop(1, spec.stops[1]);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);
            return true;
        }
        if (spec.type === "solid") {
            ctx.fillStyle = spec.color;
            ctx.fillRect(0, 0, w, h);
            return true;
        }
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, w, h);
        return false;
    }

    drawPrimaryVideo(ctx, video, w, h, hasBackdrop, mirror = false) {
        if (!video || !video.videoWidth || !video.videoHeight) return;
        const pad = hasBackdrop ? Math.round(Math.min(w, h) * 0.045) : 0;
        const boxW = w - pad * 2;
        const boxH = h - pad * 2;
        const ratio = Math.min(boxW / video.videoWidth, boxH / video.videoHeight);
        const drawW = Math.round(video.videoWidth * ratio);
        const drawH = Math.round(video.videoHeight * ratio);
        const drawX = Math.round((w - drawW) / 2);
        const drawY = Math.round((h - drawH) / 2);

        ctx.save();
        if (hasBackdrop) {
            ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
            ctx.shadowBlur = 28;
            ctx.shadowOffsetY = 10;
            drawRoundedPath(ctx, drawX, drawY, drawW, drawH, 14);
            ctx.fillStyle = "#000000";
            ctx.fill();
            ctx.shadowColor = "transparent";
            drawRoundedPath(ctx, drawX, drawY, drawW, drawH, 14);
            ctx.clip();
        }
        if (mirror) {
            ctx.translate(drawX + drawW, drawY);
            ctx.scale(-1, 1);
            ctx.drawImage(video, 0, 0, drawW, drawH);
        } else {
            ctx.drawImage(video, drawX, drawY, drawW, drawH);
        }
        ctx.restore();
    }

    drawCamBubble(ctx, video, w, h) {
        if (!video || !video.videoWidth || !video.videoHeight) return;
        const sizeScale = this.config.camSize === "s" ? 0.14 : (this.config.camSize === "l" ? 0.25 : 0.19);
        const dim = Math.max(96, Math.round(w * sizeScale));
        const margin = Math.max(16, Math.round(Math.min(w, h) * 0.032));
        const corner = this.config.corner || "br";
        const x = corner.includes("l") ? margin : w - dim - margin;
        const y = corner.includes("t") ? margin : h - dim - margin;

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const minSide = Math.min(vw, vh);
        const sx = (vw - minSide) / 2;
        const sy = (vh - minSide) / 2;

        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        if (this.config.camShape === "circle") {
            ctx.beginPath();
            ctx.arc(x + dim / 2, y + dim / 2, dim / 2, 0, Math.PI * 2);
        } else {
            drawRoundedPath(ctx, x, y, dim, dim, Math.round(dim * 0.16));
        }
        ctx.fillStyle = "#0b0b0b";
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.clip();

        if (this.config.mirrorCam) {
            ctx.translate(x + dim, y);
            ctx.scale(-1, 1);
            ctx.drawImage(video, sx, sy, minSide, minSide, 0, 0, dim, dim);
        } else {
            ctx.drawImage(video, sx, sy, minSide, minSide, x, y, dim, dim);
        }
        ctx.restore();

        ctx.save();
        if (this.config.camShape === "circle") {
            ctx.beginPath();
            ctx.arc(x + dim / 2, y + dim / 2, dim / 2, 0, Math.PI * 2);
        } else {
            drawRoundedPath(ctx, x, y, dim, dim, Math.round(dim * 0.16));
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.stroke();
        ctx.restore();
    }

    drawFrame() {
        if (!this.ctx || !this.canvas) return;
        const { width: w, height: h } = this.canvas;
        const hasBackdrop = this.drawBackdrop(this.ctx, w, h);
        if (this.config.mode === "cam") {
            this.drawPrimaryVideo(this.ctx, this.camVideo, w, h, hasBackdrop, Boolean(this.config.mirrorCam));
            return;
        }
        this.drawPrimaryVideo(this.ctx, this.screenVideo, w, h, hasBackdrop, false);
        if (this.config.mode === "screen-cam") {
            this.drawCamBubble(this.ctx, this.camVideo, w, h);
        }
    }

    stop() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
        if (this.workerUrl && typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(this.workerUrl);
            this.workerUrl = "";
        }
        if (this.fallbackTimer) {
            clearInterval(this.fallbackTimer);
            this.fallbackTimer = null;
        }
        if (this.screenVideo) {
            this.screenVideo.srcObject = null;
            this.screenVideo = null;
        }
        if (this.camVideo) {
            this.camVideo.srcObject = null;
            this.camVideo = null;
        }
        if (this.outputStream) {
            for (const track of this.outputStream.getTracks()) {
                track.stop();
            }
            this.outputStream = null;
        }
        this.ctx = null;
        this.canvas = null;
    }
}
