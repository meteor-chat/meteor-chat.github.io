export function formatScanBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeScanFileName(name, fallbackExt = "png") {
    let out = "";
    const raw = String(name || `meteor-scan.${fallbackExt}`);
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        const code = raw.charCodeAt(i);
        out += code < 32 || /[\\/:*?"<>|]/.test(ch) ? "_" : ch;
    }
    const clean = out.trim().slice(0, 140);
    if (!clean) return `meteor-scan.${fallbackExt}`;
    if (fallbackExt && !clean.toLowerCase().endsWith(`.${fallbackExt.toLowerCase()}`)) {
        return `${clean}.${fallbackExt}`;
    }
    return clean;
}

export function orderQuadPoints(points) {
    const pts = (points || []).map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
    if (pts.length !== 4) return pts.slice();
    const bySum = [...pts].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    const topLeft = bySum[0];
    const bottomRight = bySum[3];
    const rest = pts.filter((p) => p !== topLeft && p !== bottomRight);
    const byDiff = rest.sort((a, b) => (a.y - a.x) - (b.y - b.x));
    const topRight = byDiff[0];
    const bottomLeft = byDiff[1];
    return [topLeft, topRight, bottomRight, bottomLeft];
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

export function estimateOutputDimensions(quad) {
    const q = orderQuadPoints(quad);
    if (q.length !== 4) return { width: 0, height: 0 };
    const [tl, tr, br, bl] = q;
    const width = Math.round((distance(tl, tr) + distance(bl, br)) / 2);
    const height = Math.round((distance(tl, bl) + distance(tr, br)) / 2);
    return { width: Math.max(1, width), height: Math.max(1, height) };
}

export function canvasToBlob(canvas, mime = "image/png", quality = 0.92) {
    return new Promise((resolve, reject) => {
        if (!canvas || typeof canvas.toBlob !== "function") {
            reject(new Error("Kanvas tidak mendukung toBlob."));
            return;
        }
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Gagal mengonversi kanvas ke gambar."));
        }, mime, quality);
    });
}

export function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new globalThis.Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Gagal membaca file gambar."));
        };
        img.src = url;
    });
}

export function triggerLocalDownload(blobOrBytes, filename, mime = "application/octet-stream") {
    const blob = blobOrBytes instanceof Blob ? blobOrBytes : new Blob([blobOrBytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
