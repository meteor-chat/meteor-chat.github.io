import { getWindowColors } from "./multiwindow-math.js";

const segTableCache = new Map();
const pathScratch = { px: new Float32Array(128), py: new Float32Array(128), pz: new Float32Array(128) };

function getSegTables(segs) {
    if (segTableCache.has(segs)) return segTableCache.get(segs);
    const len = segs + 1;
    const u = new Float32Array(len);
    const neck = new Float32Array(len);
    const taper = new Float32Array(len);
    const fade = new Float32Array(len);
    const sinPi = new Float32Array(len);
    for (let k = 0; k <= segs; k += 1) {
        const uk = k / segs;
        const dc = (uk - 0.5) * 2.0;
        const sPi = Math.sin(uk * Math.PI);
        u[k] = uk;
        neck[k] = 0.24 + 0.76 * dc * dc;
        taper[k] = 0.32 + 0.68 * Math.pow(sPi, 0.45);
        fade[k] = Math.pow(sPi, 0.5);
        sinPi[k] = sPi;
    }
    const rec = { u, neck, taper, fade, sinPi };
    segTableCache.set(segs, rec);
    return rec;
}

export function getWindowCenter(win, sceneOffset = { x: 0, y: 0 }) {
    const s = win.shape;
    const baseX = typeof s.cx === "number" ? s.cx : s.x + s.w * 0.5;
    const baseY = typeof s.cy === "number" ? s.cy : s.y + s.h * 0.5;
    return {
        x: baseX + sceneOffset.x,
        y: baseY + sceneOffset.y
    };
}

export function appendSmoothRibbon(out, pts, halfWidth, colA, colB, alphaScale = 1.0, fadeEnds = true) {
    const n = pts.length;
    if (n < 2) return;
    let prevLx = 0;
    let prevLy = 0;
    let prevRx = 0;
    let prevRy = 0;
    let prevZ = 0;
    let prevCr = 0;
    let prevCg = 0;
    let prevCb = 0;

    for (let i = 0; i < n; i += 1) {
        const u = i / (n - 1);
        const cur = pts[i];
        const prev = pts[i > 0 ? i - 1 : i];
        const next = pts[i < n - 1 ? i + 1 : i];
        let tx = next[0] - prev[0];
        let ty = next[1] - prev[1];
        const tLen = Math.hypot(tx, ty) || 1;
        tx /= tLen;
        ty /= tLen;
        const px = -ty;
        const py = tx;

        const endTaper = fadeEnds ? Math.sin(u * Math.PI) : 1.0;
        const taper = fadeEnds ? (0.32 + 0.68 * Math.pow(endTaper, 0.45)) : 1.0;
        const w = halfWidth * taper;
        const lx = cur[0] + px * w;
        const ly = cur[1] + py * w;
        const rx = cur[0] - px * w;
        const ry = cur[1] - py * w;
        const cz = cur[2];

        const fade = (fadeEnds ? Math.pow(endTaper, 0.5) : 1.0) * alphaScale;
        const cr = (colA[0] * (1 - u) + colB[0] * u) * fade;
        const cg = (colA[1] * (1 - u) + colB[1] * u) * fade;
        const cb = (colA[2] * (1 - u) + colB[2] * u) * fade;

        if (i > 0) {
            out.push(
                prevLx, prevLy, prevZ, prevCr, prevCg, prevCb, -1.0,
                prevRx, prevRy, prevZ, prevCr, prevCg, prevCb, 1.0,
                lx, ly, cz, cr, cg, cb, -1.0,
                prevRx, prevRy, prevZ, prevCr, prevCg, prevCb, 1.0,
                rx, ry, cz, cr, cg, cb, 1.0,
                lx, ly, cz, cr, cg, cb, -1.0
            );
        }

        prevLx = lx;
        prevLy = ly;
        prevRx = rx;
        prevRy = ry;
        prevZ = cz;
        prevCr = cr;
        prevCg = cg;
        prevCb = cb;
    }
}

function writeDirectRibbon(buf, ptr, count, halfWidth, colA, colB, alphaScale, tables) {
    const { px, py, pz } = pathScratch;
    const { u: uTab, taper: taperTab, fade: fadeTab } = tables;
    let p = ptr;
    let prevLx = 0;
    let prevLy = 0;
    let prevRx = 0;
    let prevRy = 0;
    let prevZ = 0;
    let prevCr = 0;
    let prevCg = 0;
    let prevCb = 0;
    for (let i = 0; i < count; i += 1) {
        const u = uTab[i];
        const prevIdx = i > 0 ? i - 1 : 0;
        const nextIdx = i < count - 1 ? i + 1 : i;
        let tx = px[nextIdx] - px[prevIdx];
        let ty = py[nextIdx] - py[prevIdx];
        const tLen = Math.hypot(tx, ty) || 1;
        tx /= tLen;
        ty /= tLen;
        const w = halfWidth * taperTab[i];
        const lx = px[i] - ty * w;
        const ly = py[i] + tx * w;
        const rx = px[i] + ty * w;
        const ry = py[i] - tx * w;
        const cz = pz[i];
        const fade = fadeTab[i] * alphaScale;
        const invU = 1 - u;
        const cr = (colA[0] * invU + colB[0] * u) * fade;
        const cg = (colA[1] * invU + colB[1] * u) * fade;
        const cb = (colA[2] * invU + colB[2] * u) * fade;
        if (i > 0) {
            buf[p++] = prevLx; buf[p++] = prevLy; buf[p++] = prevZ; buf[p++] = prevCr; buf[p++] = prevCg; buf[p++] = prevCb; buf[p++] = -1.0;
            buf[p++] = prevRx; buf[p++] = prevRy; buf[p++] = prevZ; buf[p++] = prevCr; buf[p++] = prevCg; buf[p++] = prevCb; buf[p++] = 1.0;
            buf[p++] = lx; buf[p++] = ly; buf[p++] = cz; buf[p++] = cr; buf[p++] = cg; buf[p++] = cb; buf[p++] = -1.0;
            buf[p++] = prevRx; buf[p++] = prevRy; buf[p++] = prevZ; buf[p++] = prevCr; buf[p++] = prevCg; buf[p++] = prevCb; buf[p++] = 1.0;
            buf[p++] = rx; buf[p++] = ry; buf[p++] = cz; buf[p++] = cr; buf[p++] = cg; buf[p++] = cb; buf[p++] = 1.0;
            buf[p++] = lx; buf[p++] = ly; buf[p++] = cz; buf[p++] = cr; buf[p++] = cg; buf[p++] = cb; buf[p++] = -1.0;
        }
        prevLx = lx; prevLy = ly; prevRx = rx; prevRy = ry;
        prevZ = cz; prevCr = cr; prevCg = cg; prevCb = cb;
    }
    return p;
}

export function buildWireframeRibbons(lineVerts, modelMat, col, halfWidth = 2.6, alphaScale = 0.85) {
    const out = [];
    const m = modelMat;
    const xform = (x, y, z) => [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]
    ];
    for (let i = 0; i < lineVerts.length; i += 6) {
        const a = xform(lineVerts[i], lineVerts[i + 1], lineVerts[i + 2]);
        const b = xform(lineVerts[i + 3], lineVerts[i + 4], lineVerts[i + 5]);
        appendSmoothRibbon(out, [a, b], halfWidth, col, col, alphaScale, false);
    }
    return new Float32Array(out);
}

export function generateBridgeRibbons(windows, sceneOffset, time, theme = "staal", dense = true, scratch = null) {
    if (!Array.isArray(windows) || windows.length < 2) return new Float32Array(0);
    const sorted = [...windows].sort((a, b) => a.id - b.id);
    const n = sorted.length;
    const pairCount = (n * (n - 1)) / 2;
    const strandCount = dense ? 24 : 8;
    const segs = dense ? 64 : 48;
    const ptCount = segs + 1;
    const needed = pairCount * (strandCount + 2) * segs * 42;
    const buf = scratch && scratch.buf && scratch.buf.length >= needed ? scratch.buf : new Float32Array(needed);
    if (scratch) scratch.buf = buf;
    const tables = getSegTables(segs);
    const { u: uTab, neck: neckTab, sinPi: sinPiTab } = tables;
    const { px, py, pz } = pathScratch;
    const radius = dense ? 132 : 44;
    let ptr = 0;

    for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
            const ca = getWindowCenter(sorted[i], sceneOffset);
            const cb = getWindowCenter(sorted[j], sceneOffset);
            const dx = cb.x - ca.x;
            const dy = cb.y - ca.y;
            const len = Math.hypot(dx, dy);
            if (len < 12) continue;
            const nx = -dy / len;
            const ny = dx / len;
            const colA = getWindowColors(i, theme).outer;
            const colB = getWindowColors(j, theme).outer;

            for (let s = 0; s < strandCount; s += 1) {
                const dir = s % 2 === 0 ? 1 : -1;
                const phase = (s * Math.PI * 2) / strandCount;
                const radialTier = 0.24 + 0.76 * Math.sqrt(((s * 0.6180339887) % 1));
                const twistTurns = 0.24 + (s % 3) * 0.14;
                const baseR = radius * radialTier;
                const timeBreathe = time * 1.1 * dir;
                const timeTwist = phase + time * 0.34 * dir;
                const twistRate = Math.PI * 2.0 * twistTurns * dir;

                for (let k = 0; k < ptCount; k += 1) {
                    const uk = uTab[k];
                    const breathe = 1.0 + 0.035 * Math.sin(uk * Math.PI * 2.0 - timeBreathe + phase);
                    const r = baseR * neckTab[k] * breathe;
                    const ang = timeTwist + uk * twistRate;
                    const off = Math.cos(ang) * r;
                    px[k] = ca.x + dx * uk + nx * off;
                    py[k] = ca.y + dy * uk + ny * off;
                    pz[k] = Math.sin(ang) * r;
                }

                const width = dense ? (3.6 + (1.0 - radialTier) * 2.4) : 3.4;
                const alpha = dense ? (0.3 + 0.24 * (1.0 - radialTier * 0.55)) : 0.46;
                ptr = writeDirectRibbon(buf, ptr, ptCount, width, colA, colB, alpha, tables);
            }

            const swayAmp = dense ? 5.0 : 3.0;
            const spinePhase = time * 0.75;
            for (let k = 0; k < ptCount; k += 1) {
                const uk = uTab[k];
                const sway = Math.sin(uk * Math.PI * 2.0 - spinePhase) * sinPiTab[k] * swayAmp;
                px[k] = ca.x + dx * uk + nx * sway;
                py[k] = ca.y + dy * uk + ny * sway;
                pz[k] = 0;
            }
            ptr = writeDirectRibbon(buf, ptr, ptCount, dense ? 26.0 : 12.0, colA, colB, dense ? 0.16 : 0.24, tables);
            ptr = writeDirectRibbon(buf, ptr, ptCount, dense ? 6.5 : 3.6, colA, colB, dense ? 0.36 : 0.5, tables);
        }
    }
    return ptr === buf.length ? buf : buf.subarray(0, ptr);
}
