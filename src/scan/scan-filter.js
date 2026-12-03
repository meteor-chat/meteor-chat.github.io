export const SCAN_FILTER_MODES = ["original", "magic", "grayscale", "bw"];

function toGrayscale(data) {
    const n = data.length / 4;
    const gray = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const o = i * 4;
        gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    }
    return gray;
}

function buildIntegral(values, width, height) {
    const w1 = width + 1;
    const sum = new Float64Array(w1 * (height + 1));
    const sqSum = new Float64Array(w1 * (height + 1));
    for (let y = 0; y < height; y++) {
        let rowSum = 0;
        let rowSq = 0;
        for (let x = 0; x < width; x++) {
            const v = values[y * width + x];
            rowSum += v;
            rowSq += v * v;
            const idx = (y + 1) * w1 + (x + 1);
            sum[idx] = sum[idx - w1] + rowSum;
            sqSum[idx] = sqSum[idx - w1] + rowSq;
        }
    }
    return { sum, sqSum, w1 };
}

function windowStats(integral, width, height, x, y, radius) {
    const { sum, sqSum, w1 } = integral;
    const x0 = Math.max(0, x - radius);
    const y0 = Math.max(0, y - radius);
    const x1 = Math.min(width - 1, x + radius);
    const y1 = Math.min(height - 1, y + radius);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    const a = y0 * w1 + x0;
    const b = y0 * w1 + (x1 + 1);
    const c = (y1 + 1) * w1 + x0;
    const d = (y1 + 1) * w1 + (x1 + 1);
    const total = sum[d] - sum[b] - sum[c] + sum[a];
    const totalSq = sqSum[d] - sqSum[b] - sqSum[c] + sqSum[a];
    const mean = total / count;
    const variance = Math.max(0, totalSq / count - mean * mean);
    return { mean, std: Math.sqrt(variance) };
}

export function applySauvolaBw(imageData, options = {}) {
    const { data, width, height } = imageData;
    const gray = toGrayscale(data);
    const integral = buildIntegral(gray, width, height);
    const k = Math.max(0.05, Math.min(0.6, Number(options.k) || 0.28));
    const radius = Math.max(4, Math.round(Number(options.window) || Math.max(8, Math.min(width, height) * 0.02)));
    const R = 128;
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            const { mean, std } = windowStats(integral, width, height, x, y, radius);
            const threshold = mean * (1 + k * (std / R - 1));
            const value = gray[i] <= threshold ? 0 : 255;
            const o = i * 4;
            out[o] = value;
            out[o + 1] = value;
            out[o + 2] = value;
            out[o + 3] = 255;
        }
    }
    return { data: out, width, height };
}

function backgroundDivide(imageData, radiusFactor, boostContrast) {
    const { data, width, height } = imageData;
    const gray = toGrayscale(data);
    const integral = buildIntegral(gray, width, height);
    const radius = Math.max(8, Math.round(Math.max(width, height) * radiusFactor));
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            const { mean } = windowStats(integral, width, height, x, y, radius);
            const bg = Math.max(1, mean);
            const o = i * 4;
            for (let ch = 0; ch < 3; ch++) {
                let ratio = (data[o + ch] / bg) * 255;
                if (boostContrast) ratio = (ratio - 128) * 1.18 + 128;
                out[o + ch] = ratio;
            }
            out[o + 3] = 255;
        }
    }
    return { data: out, width, height };
}

export function applyGrayscaleClean(imageData) {
    const divided = backgroundDivide(imageData, 0.18, false);
    const { data, width, height } = divided;
    const out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < width * height; i++) {
        const o = i * 4;
        const g = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
        out[o] = g;
        out[o + 1] = g;
        out[o + 2] = g;
        out[o + 3] = 255;
    }
    return { data: out, width, height };
}

export function applyMagicColor(imageData) {
    return backgroundDivide(imageData, 0.12, true);
}

export function applyScanFilter(imageData, mode = "original", options = {}) {
    if (mode === "bw") return applySauvolaBw(imageData, options);
    if (mode === "grayscale") return applyGrayscaleClean(imageData);
    if (mode === "magic") return applyMagicColor(imageData);
    return { data: new Uint8ClampedArray(imageData.data), width: imageData.width, height: imageData.height };
}

export function applyScanFilterToCanvas(srcCanvas, mode, options) {
    const ctx = srcCanvas.getContext("2d");
    const input = ctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
    const result = applyScanFilter(input, mode, options);
    const out = document.createElement("canvas");
    out.width = result.width;
    out.height = result.height;
    out.getContext("2d").putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
    return out;
}
