const MODEL_CACHE_NAME = "meteor-studio-models-v1";
const MIGAN_URL = "https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx";
const ORT_ESM_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.webgpu.min.mjs";
const ORT_WASM_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";

export function computeMaskBounds(maskData, width, height, padRatio = 0.35) {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const o = (row + x) * 4;
            if (maskData[o + 3] > 16 || maskData[o] > 16) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }
    if (maxX < minX || maxY < minY) {
        return { x: 0, y: 0, w: 0, h: 0, empty: true };
    }
    const spanW = maxX - minX + 1;
    const spanH = maxY - minY + 1;
    const pad = Math.max(24, Math.round(Math.max(spanW, spanH) * padRatio));
    const x0 = Math.max(0, minX - pad);
    const y0 = Math.max(0, minY - pad);
    const x1 = Math.min(width, maxX + 1 + pad);
    const y1 = Math.min(height, maxY + 1 + pad);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, empty: false };
}

function downsampleStep(rgba, mask, w, h) {
    const nw = Math.max(1, Math.floor(w / 2));
    const nh = Math.max(1, Math.floor(h / 2));
    const nRgba = new Uint8ClampedArray(nw * nh * 4);
    const nMask = new Uint8Array(nw * nh);

    for (let y = 0; y < nh; y++) {
        for (let x = 0; x < nw; x++) {
            let sr = 0;
            let sg = 0;
            let sb = 0;
            let known = 0;
            let anyKnown = 0;
            for (let dy = 0; dy < 2; dy++) {
                const sy = Math.min(h - 1, y * 2 + dy);
                for (let dx = 0; dx < 2; dx++) {
                    const sx = Math.min(w - 1, x * 2 + dx);
                    const p = sy * w + sx;
                    const o = p * 4;
                    if (!mask[p]) {
                        sr += rgba[o];
                        sg += rgba[o + 1];
                        sb += rgba[o + 2];
                        known++;
                    }
                    anyKnown += 1;
                }
            }
            const dstP = y * nw + x;
            const dstO = dstP * 4;
            if (known > 0) {
                nRgba[dstO] = Math.round(sr / known);
                nRgba[dstO + 1] = Math.round(sg / known);
                nRgba[dstO + 2] = Math.round(sb / known);
                nRgba[dstO + 3] = 255;
                nMask[dstP] = 0;
            } else {
                const srcO = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)) * 4;
                nRgba[dstO] = rgba[srcO];
                nRgba[dstO + 1] = rgba[srcO + 1];
                nRgba[dstO + 2] = rgba[srcO + 2];
                nRgba[dstO + 3] = anyKnown > 0 ? 255 : 255;
                nMask[dstP] = 1;
            }
        }
    }
    return { rgba: nRgba, mask: nMask, w: nw, h: nh };
}

function relaxMaskLevel(rgba, mask, w, h, iterations) {
    const next = new Uint8ClampedArray(rgba);
    const offsets = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7]];
    for (let iter = 0; iter < iterations; iter++) {
        let filled = 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const p = y * w + x;
                if (!mask[p]) continue;
                let sr = 0;
                let sg = 0;
                let sb = 0;
                let weightSum = 0;
                for (let k = 0; k < offsets.length; k++) {
                    const nx = x + offsets[k][0];
                    const ny = y + offsets[k][1];
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                    const np = ny * w + nx;
                    if (mask[np] && iter === 0) continue;
                    const wgt = (mask[np] ? 0.65 : 1.5) * offsets[k][2];
                    const no = np * 4;
                    sr += next[no] * wgt;
                    sg += next[no + 1] * wgt;
                    sb += next[no + 2] * wgt;
                    weightSum += wgt;
                }
                if (weightSum > 0) {
                    const o = p * 4;
                    next[o] = Math.round(sr / weightSum);
                    next[o + 1] = Math.round(sg / weightSum);
                    next[o + 2] = Math.round(sb / weightSum);
                    filled++;
                }
            }
        }
        if (filled === 0) break;
    }
    rgba.set(next);
}

export function inpaintFastRgba(rgba, maskAlpha, width, height) {
    const out = new Uint8ClampedArray(rgba);
    const baseMask = new Uint8Array(width * height);
    let maskedCount = 0;
    for (let i = 0; i < baseMask.length; i++) {
        if (maskAlpha[i] > 16) {
            baseMask[i] = 1;
            maskedCount++;
        }
    }
    if (maskedCount === 0) return out;

    const pyramid = [{ rgba: out, mask: baseMask, w: width, h: height }];
    while (Math.max(pyramid[pyramid.length - 1].w, pyramid[pyramid.length - 1].h) > 36) {
        const top = pyramid[pyramid.length - 1];
        if (top.w < 4 || top.h < 4) break;
        pyramid.push(downsampleStep(top.rgba, top.mask, top.w, top.h));
    }

    const coarsest = pyramid[pyramid.length - 1];
    relaxMaskLevel(coarsest.rgba, coarsest.mask, coarsest.w, coarsest.h, 36);

    for (let lvl = pyramid.length - 2; lvl >= 0; lvl--) {
        const cur = pyramid[lvl];
        const prev = pyramid[lvl + 1];
        for (let y = 0; y < cur.h; y++) {
            const py = Math.min(prev.h - 1, Math.floor(y / 2));
            for (let x = 0; x < cur.w; x++) {
                const p = y * cur.w + x;
                if (!cur.mask[p]) continue;
                const px = Math.min(prev.w - 1, Math.floor(x / 2));
                const po = (py * prev.w + px) * 4;
                const co = p * 4;
                cur.rgba[co] = prev.rgba[po];
                cur.rgba[co + 1] = prev.rgba[po + 1];
                cur.rgba[co + 2] = prev.rgba[po + 2];
                cur.rgba[co + 3] = 255;
            }
        }
        relaxMaskLevel(cur.rgba, cur.mask, cur.w, cur.h, lvl === 0 ? 14 : 10);
    }

    for (let i = 0; i < baseMask.length; i++) {
        if (!baseMask[i]) {
            const o = i * 4;
            out[o] = rgba[o];
            out[o + 1] = rgba[o + 1];
            out[o + 2] = rgba[o + 2];
            out[o + 3] = rgba[o + 3];
        }
    }
    return out;
}

async function fetchCachedBytes(url, onProgress) {
    const cache = globalThis.caches ? await globalThis.caches.open(MODEL_CACHE_NAME).catch(() => null) : null;
    if (cache) {
        const hit = await cache.match(url);
        if (hit) {
            onProgress?.({ progress: 100, cached: true });
            return new Uint8Array(await hit.arrayBuffer());
        }
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error("Gagal mengunduh model AI Kuas Ajaib.");
    const total = Number(res.headers.get("content-length")) || 0;
    const reader = res.body?.getReader?.();
    if (!reader) {
        const buf = new Uint8Array(await res.arrayBuffer());
        if (cache) {
            await cache.put(url, new globalThis.Response(buf)).catch(() => {});
        }
        onProgress?.({ progress: 100, cached: false });
        return buf;
    }

    const chunks = [];
    let loaded = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        if (total > 0) {
            onProgress?.({ progress: Math.min(99, Math.round((loaded / total) * 100)), loaded, total, cached: false });
        }
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
    }
    if (cache) {
        await cache.put(url, new globalThis.Response(merged)).catch(() => {});
    }
    onProgress?.({ progress: 100, loaded, total: loaded, cached: false });
    return merged;
}

export class StudioEraseEngine {
    constructor() {
        this.session = null;
        this.ort = null;
        this.loadPromise = null;
    }

    async loadMiganSession(onProgress) {
        if (this.session && this.ort) return { session: this.session, ort: this.ort };
        if (this.loadPromise) return this.loadPromise;
        this.loadPromise = (async () => {
            const [ort, modelBytes] = await Promise.all([
                import(ORT_ESM_URL),
                fetchCachedBytes(MIGAN_URL, onProgress)
            ]);
            ort.env.wasm.wasmPaths = ORT_WASM_BASE;
            let session;
            try {
                session = await ort.InferenceSession.create(modelBytes, { executionProviders: ["webgpu", "wasm"] });
            } catch {
                session = await ort.InferenceSession.create(modelBytes, { executionProviders: ["wasm"] });
            }
            this.ort = ort;
            this.session = session;
            return { session, ort };
        })();
        try {
            return await this.loadPromise;
        } catch (err) {
            this.loadPromise = null;
            throw err;
        }
    }

    async runMiganOnRoi(roiCanvas, maskRoiCanvas, onProgress, doc) {
        const SIZE = 512;
        const { session, ort } = await this.loadMiganSession(onProgress);
        const workImg = doc.createElement("canvas");
        workImg.width = SIZE;
        workImg.height = SIZE;
        workImg.getContext("2d").drawImage(roiCanvas, 0, 0, SIZE, SIZE);
        const imgPixels = workImg.getContext("2d").getImageData(0, 0, SIZE, SIZE).data;

        const workMask = doc.createElement("canvas");
        workMask.width = SIZE;
        workMask.height = SIZE;
        workMask.getContext("2d").drawImage(maskRoiCanvas, 0, 0, SIZE, SIZE);
        const maskPixels = workMask.getContext("2d").getImageData(0, 0, SIZE, SIZE).data;

        const count = SIZE * SIZE;
        const imgTensorArr = new Uint8Array(3 * count);
        const maskTensorArr = new Uint8Array(count);
        for (let i = 0; i < count; i++) {
            const o = i * 4;
            imgTensorArr[i] = imgPixels[o];
            imgTensorArr[count + i] = imgPixels[o + 1];
            imgTensorArr[count * 2 + i] = imgPixels[o + 2];
            const isMasked = maskPixels[o + 3] > 16 || maskPixels[o] > 16;
            maskTensorArr[i] = isMasked ? 0 : 255;
        }

        const feeds = {
            [session.inputNames[0]]: new ort.Tensor("uint8", imgTensorArr, [1, 3, SIZE, SIZE]),
            [session.inputNames[1]]: new ort.Tensor("uint8", maskTensorArr, [1, 1, SIZE, SIZE])
        };
        const outMap = await session.run(feeds);
        const outTensor = outMap[session.outputNames[0]];
        const outData = outTensor.data;
        const outCanvas = doc.createElement("canvas");
        outCanvas.width = SIZE;
        outCanvas.height = SIZE;
        const outCtx = outCanvas.getContext("2d");
        const outImg = outCtx.createImageData(SIZE, SIZE);
        for (let i = 0; i < count; i++) {
            const o = i * 4;
            outImg.data[o] = Math.max(0, Math.min(255, Math.round(outData[i])));
            outImg.data[o + 1] = Math.max(0, Math.min(255, Math.round(outData[count + i])));
            outImg.data[o + 2] = Math.max(0, Math.min(255, Math.round(outData[count * 2 + i])));
            outImg.data[o + 3] = 255;
        }
        outCtx.putImageData(outImg, 0, 0);
        return outCanvas;
    }

    async erase(sourceCanvas, maskCanvas, { engine = "fast", onProgress = null, doc = document } = {}) {
        const w = sourceCanvas.width;
        const h = sourceCanvas.height;
        const maskData = maskCanvas.getContext("2d").getImageData(0, 0, w, h).data;
        const bounds = computeMaskBounds(maskData, w, h, 0.35);

        const out = doc.createElement("canvas");
        out.width = w;
        out.height = h;
        const outCtx = out.getContext("2d");
        outCtx.drawImage(sourceCanvas, 0, 0);
        if (bounds.empty) return out;

        const roiCanvas = doc.createElement("canvas");
        roiCanvas.width = bounds.w;
        roiCanvas.height = bounds.h;
        roiCanvas.getContext("2d").drawImage(sourceCanvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);

        const maskRoiCanvas = doc.createElement("canvas");
        maskRoiCanvas.width = bounds.w;
        maskRoiCanvas.height = bounds.h;
        maskRoiCanvas.getContext("2d").drawImage(maskCanvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);

        let patchCanvas;
        if (engine === "ai") {
            patchCanvas = await this.runMiganOnRoi(roiCanvas, maskRoiCanvas, onProgress, doc);
        } else {
            const maxWork = 720;
            const scale = Math.max(bounds.w, bounds.h) > maxWork ? maxWork / Math.max(bounds.w, bounds.h) : 1;
            const ww = Math.max(8, Math.round(bounds.w * scale));
            const wh = Math.max(8, Math.round(bounds.h * scale));
            const workC = doc.createElement("canvas");
            workC.width = ww;
            workC.height = wh;
            workC.getContext("2d").drawImage(roiCanvas, 0, 0, ww, wh);
            const workM = doc.createElement("canvas");
            workM.width = ww;
            workM.height = wh;
            workM.getContext("2d").drawImage(maskRoiCanvas, 0, 0, ww, wh);

            const rgba = workC.getContext("2d").getImageData(0, 0, ww, wh).data;
            const mPixels = workM.getContext("2d").getImageData(0, 0, ww, wh).data;
            const alpha = new Uint8ClampedArray(ww * wh);
            for (let i = 0; i < alpha.length; i++) {
                const o = i * 4;
                alpha[i] = mPixels[o + 3] > 16 || mPixels[o] > 16 ? 255 : 0;
            }
            const filled = inpaintFastRgba(rgba, alpha, ww, wh);
            const resImg = workC.getContext("2d").createImageData(ww, wh);
            resImg.data.set(filled);
            workC.getContext("2d").putImageData(resImg, 0, 0);
            patchCanvas = workC;
        }

        const maskedPatch = doc.createElement("canvas");
        maskedPatch.width = bounds.w;
        maskedPatch.height = bounds.h;
        const mpCtx = maskedPatch.getContext("2d");
        mpCtx.drawImage(patchCanvas, 0, 0, bounds.w, bounds.h);
        mpCtx.globalCompositeOperation = "destination-in";
        mpCtx.filter = "blur(1.5px)";
        mpCtx.drawImage(maskRoiCanvas, 0, 0, bounds.w, bounds.h);
        mpCtx.filter = "none";
        mpCtx.globalCompositeOperation = "source-over";

        outCtx.drawImage(maskedPatch, bounds.x, bounds.y, bounds.w, bounds.h);
        return out;
    }
}
