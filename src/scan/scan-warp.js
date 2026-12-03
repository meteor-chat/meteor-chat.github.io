import { orderQuadPoints, estimateOutputDimensions } from "./scan-utils.js";

export function solveLinearSystem(A, b) {
    const n = b.length;
    const m = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
        let pivot = col;
        let best = Math.abs(m[col][col]);
        for (let r = col + 1; r < n; r++) {
            const v = Math.abs(m[r][col]);
            if (v > best) {
                best = v;
                pivot = r;
            }
        }
        if (best < 1e-12) return null;
        if (pivot !== col) {
            const tmp = m[pivot];
            m[pivot] = m[col];
            m[col] = tmp;
        }
        const diag = m[col][col];
        for (let r = 0; r < n; r++) {
            if (r === col) continue;
            const factor = m[r][col] / diag;
            if (factor === 0) continue;
            for (let c = col; c <= n; c++) {
                m[r][c] -= factor * m[col][c];
            }
        }
    }
    const x = new Array(n);
    for (let i = 0; i < n; i++) {
        x[i] = m[i][n] / m[i][i];
        if (!Number.isFinite(x[i])) return null;
    }
    return x;
}

export function computeHomography(srcQuad, dstQuad) {
    if (srcQuad.length !== 4 || dstQuad.length !== 4) return null;
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
        const { x, y } = srcQuad[i];
        const { x: u, y: v } = dstQuad[i];
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
        b.push(u);
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
        b.push(v);
    }
    const h = solveLinearSystem(A, b);
    if (!h) return null;
    const matrix = [
        [h[0], h[1], h[2]],
        [h[3], h[4], h[5]],
        [h[6], h[7], 1]
    ];
    for (const row of matrix) {
        for (const value of row) {
            if (!Number.isFinite(value)) return null;
        }
    }
    return matrix;
}

export function invert3x3(m) {
    const [a, b, c] = m[0];
    const [d, e, f] = m[1];
    const [g, h, i] = m[2];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
    const inv = 1 / det;
    const out = [
        [(e * i - f * h) * inv, (c * h - b * i) * inv, (b * f - c * e) * inv],
        [(f * g - d * i) * inv, (a * i - c * g) * inv, (c * d - a * f) * inv],
        [(d * h - e * g) * inv, (b * g - a * h) * inv, (a * e - b * d) * inv]
    ];
    for (const row of out) {
        for (const value of row) {
            if (!Number.isFinite(value)) return null;
        }
    }
    return out;
}

function polygonArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / 2;
}

function isConvexQuad(pts) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const c = pts[(i + 2) % 4];
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (Math.abs(cross) < 1e-9) continue;
        const current = cross > 0 ? 1 : -1;
        if (sign === 0) sign = current;
        else if (current !== sign) return false;
    }
    return sign !== 0;
}

export function validateQuad(quad) {
    const q = orderQuadPoints(quad);
    if (q.length !== 4) return { ok: false, reason: "Butuh tepat 4 titik sudut." };
    for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
            if (Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y) < 8) {
                return { ok: false, reason: "Tarik keempat sudut ke area yang lebih lebar." };
            }
        }
    }
    const { width, height } = estimateOutputDimensions(q);
    if (width < 16 || height < 16 || polygonArea(q) < 256) {
        return { ok: false, reason: "Tarik keempat sudut ke area yang lebih lebar." };
    }
    if (!isConvexQuad(q)) {
        return { ok: false, reason: "Susun keempat sudut agar tidak saling menyilang." };
    }
    return { ok: true, quad: q, width, height };
}

export function warpPerspective(srcImageData, quad, maxDim = 2200) {
    const check = validateQuad(quad);
    if (!check.ok) return { error: check.reason };

    let { width, height } = check;
    const longest = Math.max(width, height);
    if (longest > maxDim) {
        const scale = maxDim / longest;
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
    }

    const dstQuad = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height }
    ];
    const forward = computeHomography(check.quad, dstQuad);
    if (!forward) return { error: "Gagal menghitung perspektif. Coba tarik ulang sudutnya." };
    const inverse = invert3x3(forward);
    if (!inverse) return { error: "Gagal menghitung perspektif. Coba tarik ulang sudutnya." };

    const src = srcImageData.data;
    const sw = srcImageData.width;
    const sh = srcImageData.height;
    const out = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const dx = x + 0.5;
            const dy = y + 0.5;
            const w = inverse[2][0] * dx + inverse[2][1] * dy + inverse[2][2];
            const sx = (inverse[0][0] * dx + inverse[0][1] * dy + inverse[0][2]) / w - 0.5;
            const sy = (inverse[1][0] * dx + inverse[1][1] * dy + inverse[1][2]) / w - 0.5;
            const di = (y * width + x) * 4;

            if (sx < 0 || sy < 0 || sx > sw - 1 || sy > sh - 1) {
                out[di] = 255;
                out[di + 1] = 255;
                out[di + 2] = 255;
                out[di + 3] = 255;
                continue;
            }

            const x0 = Math.floor(sx);
            const y0 = Math.floor(sy);
            const x1 = Math.min(sw - 1, x0 + 1);
            const y1 = Math.min(sh - 1, y0 + 1);
            const fx = sx - x0;
            const fy = sy - y0;

            for (let ch = 0; ch < 4; ch++) {
                const p00 = src[(y0 * sw + x0) * 4 + ch];
                const p10 = src[(y0 * sw + x1) * 4 + ch];
                const p01 = src[(y1 * sw + x0) * 4 + ch];
                const p11 = src[(y1 * sw + x1) * 4 + ch];
                const top = p00 + (p10 - p00) * fx;
                const bottom = p01 + (p11 - p01) * fx;
                out[di + ch] = top + (bottom - top) * fy;
            }
        }
    }

    return { data: out, width, height };
}

export function warpPerspectiveCanvas(srcCanvas, quad, maxDim = 2200) {
    const sctx = srcCanvas.getContext("2d");
    const srcData = sctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
    const result = warpPerspective(srcData, quad, maxDim);
    if (result.error) return result;
    const out = document.createElement("canvas");
    out.width = result.width;
    out.height = result.height;
    out.getContext("2d").putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
    return { canvas: out, width: result.width, height: result.height };
}
