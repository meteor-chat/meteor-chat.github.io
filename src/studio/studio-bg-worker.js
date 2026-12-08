const TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";
const MODEL_ID = "briaai/RMBG-1.4";

let statePromise = null;
let activeDevice = "wasm";

async function detectWebGpu() {
    try {
        if (!navigator?.gpu || typeof navigator.gpu.requestAdapter !== "function") return false;
        const adapter = await navigator.gpu.requestAdapter();
        return Boolean(adapter);
    } catch {
        return false;
    }
}

async function ensureModel(postProgress) {
    if (statePromise) return statePromise;
    statePromise = (async () => {
        const mod = await import(TRANSFORMERS_CDN);
        const { AutoModel, AutoProcessor, RawImage, env } = mod;
        env.allowLocalModels = false;
        env.useBrowserCache = true;

        const hasWebGpu = await detectWebGpu();
        const processor = await AutoProcessor.from_pretrained(MODEL_ID);

        const loadWithDevice = async (device) => {
            activeDevice = device;
            return await AutoModel.from_pretrained(MODEL_ID, {
                device,
                dtype: "q8",
                config: { model_type: "custom" },
                progress_callback: (info) => {
                    postProgress({
                        status: info?.status || "loading",
                        progress: Number(info?.progress) || 0,
                        file: info?.file || ""
                    });
                }
            });
        };

        let model;
        if (hasWebGpu) {
            try {
                model = await loadWithDevice("webgpu");
            } catch {
                model = await loadWithDevice("wasm");
            }
        } else {
            model = await loadWithDevice("wasm");
        }
        return { model, processor, RawImage, device: activeDevice };
    })();
    return statePromise;
}

self.onmessage = async (event) => {
    const msg = event.data;
    if (!msg || msg.type !== "segment") return;
    const { id, width, height, rgbaBuffer } = msg;
    const postProgress = (info) => {
        self.postMessage({ type: "progress", id, ...info });
    };

    try {
        const { model, processor, RawImage, device } = await ensureModel(postProgress);
        postProgress({ status: "inferring", progress: 98, file: "RMBG-1.4" });
        const rgba = new Uint8ClampedArray(rgbaBuffer);
        const rawImage = new RawImage(rgba, width, height, 4);
        const { pixel_values } = await processor(rawImage);
        const { output } = await model({ input: pixel_values });

        const dims = output.dims || [1, 1, 1024, 1024];
        const maskH = dims[dims.length - 2] || 1024;
        const maskW = dims[dims.length - 1] || 1024;
        const srcData = output.data;
        const count = maskW * maskH;

        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < count; i++) {
            const v = srcData[i];
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
        }
        const span = maxV - minV;
        const alpha = new Uint8ClampedArray(count);
        for (let i = 0; i < count; i++) {
            const norm = span > 0.001 ? (srcData[i] - minV) / span : srcData[i];
            alpha[i] = Math.max(0, Math.min(255, Math.round(norm * 255)));
        }

        pixel_values?.dispose?.();
        output?.dispose?.();

        self.postMessage(
            {
                type: "result",
                id,
                device,
                maskWidth: maskW,
                maskHeight: maskH,
                alphaBuffer: alpha.buffer
            },
            [alpha.buffer]
        );
    } catch (err) {
        statePromise = null;
        self.postMessage({
            type: "error",
            id,
            message: err?.message || "Gagal menjalankan model hapus latar lokal."
        });
    }
};
