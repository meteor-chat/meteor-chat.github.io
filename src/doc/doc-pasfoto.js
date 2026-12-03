import { PAS_FOTO_PRESETS, PRINT_SHEET_PRESETS } from "./doc-utils.js";

function hexToRgb(hex) {
    const clean = String(hex || "#db1514").replace("#", "");
    return [
        parseInt(clean.slice(0, 2), 16) || 0,
        parseInt(clean.slice(2, 4), 16) || 0,
        parseInt(clean.slice(4, 6), 16) || 0
    ];
}

function replaceBorderBackground(ctx, w, h, targetHex, tolerance) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const [tr, tg, tb] = hexToRgb(targetHex);
    const tol = Math.max(10, Math.min(130, Number(tolerance) || 46));

    const seeds = [
        [2, 2],
        [w - 3, 2],
        [Math.floor(w / 2), 2],
        [2, Math.floor(h * 0.25)],
        [w - 3, Math.floor(h * 0.25)]
    ];

    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const [sx, sy] of seeds) {
        const idx = (sy * w + sx) * 4;
        sr += d[idx];
        sg += d[idx + 1];
        sb += d[idx + 2];
    }
    sr /= seeds.length;
    sg /= seeds.length;
    sb /= seeds.length;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const pushSeed = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const p = y * w + x;
        if (visited[p]) return;
        visited[p] = 1;
        queue[tail++] = p;
    };

    for (let x = 0; x < w; x += 2) pushSeed(x, 0);
    for (let y = 0; y < Math.floor(h * 0.65); y += 2) {
        pushSeed(0, y);
        pushSeed(w - 1, y);
    }

    while (head < tail) {
        const p = queue[head++];
        const idx = p * 4;
        const dr = d[idx] - sr;
        const dg = d[idx + 1] - sg;
        const db = d[idx + 2] - sb;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist > tol) continue;

        const blend = Math.max(0, Math.min(1, (tol - dist) / Math.max(12, tol * 0.35)));
        d[idx] = Math.round(d[idx] * (1 - blend) + tr * blend);
        d[idx + 1] = Math.round(d[idx + 1] * (1 - blend) + tg * blend);
        d[idx + 2] = Math.round(d[idx + 2] * (1 - blend) + tb * blend);

        const x = p % w;
        const y = (p - x) / w;
        if (x > 0) pushSeed(x - 1, y);
        if (x + 1 < w) pushSeed(x + 1, y);
        if (y > 0) pushSeed(x, y - 1);
        if (y + 1 < h) pushSeed(x, y + 1);
    }

    ctx.putImageData(imgData, 0, 0);
}

export function renderPasFotoCanvas(canvas, img, options = {}) {
    const preset = PAS_FOTO_PRESETS[options.presetKey] || PAS_FOTO_PRESETS["3x4"];
    const w = preset.width;
    const h = preset.height;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    const bgMode = options.bgMode || "original";
    ctx.fillStyle = bgMode === "original" ? "#0f172a" : bgMode;
    ctx.fillRect(0, 0, w, h);

    if (img) {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const coverScale = Math.max(w / iw, h / ih);
        const zoom = Math.max(1, Math.min(3, Number(options.zoom) || 1));
        const drawW = iw * coverScale * zoom;
        const drawH = ih * coverScale * zoom;
        const ox = (Number(options.offsetX) || 0) * (w * 0.45);
        const oy = (Number(options.offsetY) || 0) * (h * 0.45);
        const brightness = Math.max(70, Math.min(135, Number(options.brightness) || 100));
        const contrast = Math.max(70, Math.min(135, Number(options.contrast) || 100));

        ctx.save();
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
        ctx.drawImage(img, (w - drawW) / 2 + ox, (h - drawH) / 2 + oy, drawW, drawH);
        ctx.restore();

        if (bgMode !== "original") {
            replaceBorderBackground(ctx, w, h, bgMode, options.bgTolerance);
        }
    }

    if (options.showGuide) {
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
        ctx.lineWidth = Math.max(1.5, w * 0.005);
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.37, w * 0.24, h * 0.21, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w * 0.14, h * 0.96);
        ctx.quadraticCurveTo(w * 0.2, h * 0.65, w * 0.5, h * 0.64);
        ctx.quadraticCurveTo(w * 0.8, h * 0.65, w * 0.86, h * 0.96);
        ctx.stroke();
        ctx.restore();
    }
}

export function buildPrintSheetCanvas(photoCanvas, sheetKey = "4R") {
    const sheet = PRINT_SHEET_PRESETS[sheetKey] || PRINT_SHEET_PRESETS["4R"];
    const out = document.createElement("canvas");
    out.width = sheet.width;
    out.height = sheet.height;
    const ctx = out.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);

    const pw = photoCanvas.width;
    const ph = photoCanvas.height;
    const usableW = out.width - sheet.margin * 2;
    const usableH = out.height - sheet.margin * 2;
    const cols = Math.max(1, Math.floor((usableW + sheet.gap) / (pw + sheet.gap)));
    const rows = Math.max(1, Math.floor((usableH + sheet.gap) / (ph + sheet.gap)));

    const totalW = cols * pw + (cols - 1) * sheet.gap;
    const totalH = rows * ph + (rows - 1) * sheet.gap;
    const startX = Math.floor((out.width - totalW) / 2);
    const startY = Math.floor((out.height - totalH) / 2);

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = startX + c * (pw + sheet.gap);
            const y = startY + r * (ph + sheet.gap);
            ctx.drawImage(photoCanvas, x, y, pw, ph);
            ctx.strokeRect(x, y, pw, ph);
        }
    }

    return { canvas: out, cols, rows, count: cols * rows };
}
