export const REDACT_MODES = ["solid", "pixelate"];

function hexToRgb(hex) {
    const clean = String(hex || "#000000").replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
    return [
        parseInt(full.slice(0, 2), 16) || 0,
        parseInt(full.slice(2, 4), 16) || 0,
        parseInt(full.slice(4, 6), 16) || 0
    ];
}

function normalizeRect(region, width, height) {
    const x0 = Math.max(0, Math.min(width, Math.round(Math.min(region.x0, region.x1))));
    const x1 = Math.max(0, Math.min(width, Math.round(Math.max(region.x0, region.x1))));
    const y0 = Math.max(0, Math.min(height, Math.round(Math.min(region.y0, region.y1))));
    const y1 = Math.max(0, Math.min(height, Math.round(Math.max(region.y0, region.y1))));
    return { x0, y0, x1, y1 };
}

function fillSolid(data, width, rect, rgb) {
    for (let y = rect.y0; y < rect.y1; y++) {
        for (let x = rect.x0; x < rect.x1; x++) {
            const o = (y * width + x) * 4;
            data[o] = rgb[0];
            data[o + 1] = rgb[1];
            data[o + 2] = rgb[2];
            data[o + 3] = 255;
        }
    }
}

function fillPixelate(data, width, height, rect, blockSize) {
    const block = Math.max(6, Math.min(64, Math.round(blockSize) || 16));
    for (let by = rect.y0; by < rect.y1; by += block) {
        for (let bx = rect.x0; bx < rect.x1; bx += block) {
            const ex = Math.min(rect.x1, bx + block);
            const ey = Math.min(rect.y1, by + block);
            let r = 0;
            let g = 0;
            let b = 0;
            let count = 0;
            for (let y = by; y < ey; y++) {
                for (let x = bx; x < ex; x++) {
                    const o = (y * width + x) * 4;
                    r += data[o];
                    g += data[o + 1];
                    b += data[o + 2];
                    count++;
                }
            }
            if (count === 0) continue;
            r = Math.round(r / count);
            g = Math.round(g / count);
            b = Math.round(b / count);
            for (let y = by; y < ey; y++) {
                for (let x = bx; x < ex; x++) {
                    const o = (y * width + x) * 4;
                    data[o] = r;
                    data[o + 1] = g;
                    data[o + 2] = b;
                    data[o + 3] = 255;
                }
            }
        }
    }
}

export function applyRedaction(imageData, regions, options = {}) {
    const { data, width, height } = imageData;
    const mode = REDACT_MODES.includes(options.mode) ? options.mode : "solid";
    const rgb = hexToRgb(options.color || "#0f172a");
    const blockSize = options.blockSize || 16;
    for (const region of regions || []) {
        const rect = normalizeRect(region, width, height);
        if (rect.x1 <= rect.x0 || rect.y1 <= rect.y0) continue;
        if (mode === "pixelate") fillPixelate(data, width, height, rect, blockSize);
        else fillSolid(data, width, rect, rgb);
    }
    return imageData;
}

export function applyRedactionToCanvas(canvas, regions, options = {}) {
    const ctx = canvas.getContext("2d");
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyRedaction(imageData, regions, options);
    ctx.putImageData(imageData, 0, 0);
    return canvas;
}
