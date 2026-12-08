const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);

export function formatStudioBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
    return `${(n / 1073741824).toFixed(2)} GB`;
}

export function sanitizeBaseName(name, fallback = "meteor-studio") {
    const stripped = String(name || "").replace(/\.[^/.]+$/, "");
    let out = "";
    for (let i = 0; i < stripped.length; i++) {
        const ch = stripped[i];
        const code = stripped.charCodeAt(i);
        out += code < 32 || /[\\/:*?"<>|]/.test(ch) ? "_" : ch;
    }
    return out.trim().slice(0, 120) || fallback;
}

export function isHeicBuffer(bytes) {
    if (!bytes || bytes.length < 12) return false;
    const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (ftyp !== "ftyp") return false;
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    return HEIC_BRANDS.has(brand);
}

export async function isHeicFile(file) {
    if (!file) return false;
    try {
        if (typeof file.slice === "function") {
            const buf = await file.slice(0, 12).arrayBuffer();
            if (isHeicBuffer(new Uint8Array(buf))) return true;
        }
    } catch {}
    const name = String(file.name || "").toLowerCase();
    const type = String(file.type || "").toLowerCase();
    return name.endsWith(".heic") || name.endsWith(".heif") || type.includes("heic") || type.includes("heif");
}

async function decodeWithImageTag(blob) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const img = new globalThis.Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Gagal mendekode gambar."));
        };
        img.src = url;
    });
}

async function defaultHeicConvert(file) {
    const mod = await import("https://cdn.jsdelivr.net/npm/heic-to@1.6.7/+esm");
    const converter = mod.heicTo || mod.default;
    if (typeof converter !== "function") {
        throw new Error("Decoder HEIC tidak tersedia.");
    }
    const out = await converter({ blob: file, type: "image/png" });
    return Array.isArray(out) ? out[0] : out;
}

export async function decodeFileToCanvas(file, { maxEdge = 4096, doc = document, heicLoader = null } = {}) {
    let source = null;
    let closeSource = null;
    let convertedFromHeic = false;

    const tryNative = async (blob) => {
        if (typeof globalThis.createImageBitmap === "function") {
            const bmp = await globalThis.createImageBitmap(blob, { imageOrientation: "from-image" });
            return { drawable: bmp, width: bmp.width, height: bmp.height, cleanup: () => bmp.close?.() };
        }
        const img = await decodeWithImageTag(blob);
        return { drawable: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, cleanup: () => {} };
    };

    try {
        const nativeRes = await tryNative(file);
        source = nativeRes.drawable;
        closeSource = nativeRes.cleanup;
        const origW = nativeRes.width;
        const origH = nativeRes.height;
        const scale = maxEdge > 0 && Math.max(origW, origH) > maxEdge ? maxEdge / Math.max(origW, origH) : 1;
        const w = Math.max(1, Math.round(origW * scale));
        const h = Math.max(1, Math.round(origH * scale));
        const canvas = doc.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(source, 0, 0, w, h);
        return { canvas, width: w, height: h, originalWidth: origW, originalHeight: origH, convertedFromHeic };
    } catch {
        const heic = await isHeicFile(file);
        if (!heic) {
            throw new Error(`Format gambar ${file?.name || ""} tidak didukung.`);
        }
        const converted = await (heicLoader ? heicLoader(file) : defaultHeicConvert(file));
        convertedFromHeic = true;
        const heicRes = await tryNative(converted);
        source = heicRes.drawable;
        closeSource = heicRes.cleanup;
        const origW = heicRes.width;
        const origH = heicRes.height;
        const scale = maxEdge > 0 && Math.max(origW, origH) > maxEdge ? maxEdge / Math.max(origW, origH) : 1;
        const w = Math.max(1, Math.round(origW * scale));
        const h = Math.max(1, Math.round(origH * scale));
        const canvas = doc.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(source, 0, 0, w, h);
        return { canvas, width: w, height: h, originalWidth: origW, originalHeight: origH, convertedFromHeic };
    } finally {
        try {
            closeSource?.();
        } catch {}
    }
}

export function exportCanvasBlob(canvas, { mimeType = "image/png", quality = 0.92 } = {}) {
    return new Promise((resolve, reject) => {
        if (!canvas || typeof canvas.toBlob !== "function") {
            reject(new Error("Kanvas tidak mendukung ekspor."));
            return;
        }
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Gagal mengekspor gambar."));
        }, mimeType, quality);
    });
}

export function computeResizeDimensions(w, h, { maxEdge = 0, aspect = "original" } = {}) {
    const sw = Math.max(1, Number(w) || 1);
    const sh = Math.max(1, Number(h) || 1);
    let targetRatio = sw / sh;
    if (aspect === "1:1") targetRatio = 1;
    else if (aspect === "3:4") targetRatio = 3 / 4;
    else if (aspect === "4:5") targetRatio = 4 / 5;
    else if (aspect === "16:9") targetRatio = 16 / 9;

    let outW = sw;
    let outH = sh;
    if (aspect !== "original") {
        const base = Math.max(sw, sh);
        if (targetRatio >= 1) {
            outW = base;
            outH = Math.max(1, Math.round(base / targetRatio));
        } else {
            outH = base;
            outW = Math.max(1, Math.round(base * targetRatio));
        }
    }
    if (maxEdge > 0 && Math.max(outW, outH) > maxEdge) {
        const scale = maxEdge / Math.max(outW, outH);
        outW = Math.max(1, Math.round(outW * scale));
        outH = Math.max(1, Math.round(outH * scale));
    }
    return { width: outW, height: outH };
}

export async function packBatchZip(entries = [], fflateMod = null) {
    const fflate = fflateMod || await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js");
    const zipMap = {};
    for (const item of entries) {
        if (!item?.name || !item?.bytes) continue;
        zipMap[item.name] = item.bytes instanceof Uint8Array ? item.bytes : new Uint8Array(item.bytes);
    }
    const zipBytes = typeof fflate.zipSync === "function"
        ? fflate.zipSync(zipMap, { level: 6 })
        : await new Promise((resolve, reject) => {
            fflate.zip(zipMap, { level: 6 }, (err, data) => (err ? reject(err) : resolve(data)));
        });
    return new Blob([zipBytes], { type: "application/zip" });
}

export async function writeBatchToDirectory(entries = [], picker = globalThis.showDirectoryPicker) {
    if (typeof picker !== "function") {
        throw new Error("Browser ini belum mendukung simpan langsung ke folder. Gunakan Unduh ZIP.");
    }
    const dirHandle = await picker({ mode: "readwrite" });
    let written = 0;
    for (const item of entries) {
        if (!item?.name || !item?.bytes) continue;
        const fileHandle = await dirHandle.getFileHandle(item.name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(item.bytes);
        await writable.close();
        written++;
    }
    return { written };
}

export function triggerStudioDownload(blob, filename, doc = document) {
    if (!blob || typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(blob);
    const a = doc.createElement("a");
    a.href = url;
    a.download = filename;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
        try {
            URL.revokeObjectURL(url);
        } catch {}
    }, 5000);
}
