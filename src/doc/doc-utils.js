export const TARGET_KB_PRESETS = [100, 200, 300, 500, 1024];

export const KTP_PURPOSE_PRESETS = [
    { label: "Bank / Fintech", text: "UNTUK VERIFIKASI BANK" },
    { label: "E-Wallet", text: "UNTUK VERIFIKASI E-WALLET" },
    { label: "Lamaran Kerja", text: "UNTUK LAMARAN KERJA" },
    { label: "Sewa / Kontrakan", text: "UNTUK ADMINISTRASI SEWA" },
    { label: "BPJS / Pajak", text: "UNTUK VERIFIKASI ADMINISTRASI" }
];

export const PAS_FOTO_PRESETS = {
    "2x3": { label: "2 x 3 cm", width: 236, height: 354, mmW: 20, mmH: 30 },
    "3x4": { label: "3 x 4 cm", width: 354, height: 472, mmW: 30, mmH: 40 },
    "4x6": { label: "4 x 6 cm", width: 472, height: 709, mmW: 40, mmH: 60 }
};

export const PRINT_SHEET_PRESETS = {
    "4R": { label: "Kertas 4R (10 x 15 cm)", width: 1200, height: 1800, margin: 48, gap: 28 },
    "A4": { label: "Kertas A4 (21 x 29,7 cm)", width: 2480, height: 3508, margin: 90, gap: 36 }
};

export function formatDocBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSavings(beforeBytes, afterBytes) {
    const b = Math.max(1, Number(beforeBytes) || 1);
    const a = Math.max(0, Number(afterBytes) || 0);
    const pct = Math.round(((b - a) / b) * 100);
    const sign = pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`;
    return `${formatDocBytes(b)} -> ${formatDocBytes(a)} (${sign})`;
}

export function formatIndonesianDate(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
}

export function sanitizeDocFileName(name, fallbackExt = "pdf") {
    let out = "";
    const raw = String(name || `meteor-doc.${fallbackExt}`);
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        const code = raw.charCodeAt(i);
        out += code < 32 || /[\\/:*?"<>|]/.test(ch) ? "_" : ch;
    }
    const clean = out.trim().slice(0, 140);
    if (!clean) return `meteor-doc.${fallbackExt}`;
    if (fallbackExt && !clean.toLowerCase().endsWith(`.${fallbackExt.toLowerCase()}`)) {
        return `${clean}.${fallbackExt}`;
    }
    return clean;
}

export function parsePageRanges(raw, maxPages) {
    const limit = Math.max(0, Math.floor(Number(maxPages) || 0));
    if (limit === 0) return [];
    const text = String(raw || "").trim();
    if (!text) return Array.from({ length: limit }, (_, i) => i);

    const out = [];
    const seen = new Set();
    const parts = text.split(/[,\s;]+/).filter(Boolean);
    for (const part of parts) {
        const rangeMatch = /^(\d+)-(\d+)$/.exec(part);
        if (rangeMatch) {
            const a = Math.max(1, Math.min(limit, Number(rangeMatch[1])));
            const b = Math.max(1, Math.min(limit, Number(rangeMatch[2])));
            const step = a <= b ? 1 : -1;
            for (let p = a; step > 0 ? p <= b : p >= b; p += step) {
                const idx = p - 1;
                if (!seen.has(idx)) {
                    seen.add(idx);
                    out.push(idx);
                }
            }
            continue;
        }
        if (/^\d+$/.test(part)) {
            const p = Number(part);
            if (p >= 1 && p <= limit && !seen.has(p - 1)) {
                seen.add(p - 1);
                out.push(p - 1);
            }
        }
    }
    return out;
}

export function mapCanvasToPdfCoords({ x, y, width, height, canvasWidth, canvasHeight, pdfWidth, pdfHeight }) {
    const cw = Math.max(1, Number(canvasWidth) || 1);
    const ch = Math.max(1, Number(canvasHeight) || 1);
    const pw = Math.max(1, Number(pdfWidth) || 1);
    const ph = Math.max(1, Number(pdfHeight) || 1);

    const scaleX = pw / cw;
    const scaleY = ph / ch;

    const pdfW = Math.max(10, (Number(width) || 0) * scaleX);
    const pdfH = Math.max(10, (Number(height) || 0) * scaleY);
    const pdfX = Math.max(0, Math.min(pw - pdfW, (Number(x) || 0) * scaleX));
    const topY = (Number(y) || 0) * scaleY;
    const pdfY = Math.max(0, Math.min(ph - pdfH, ph - topY - pdfH));

    return {
        x: Math.round(pdfX * 100) / 100,
        y: Math.round(pdfY * 100) / 100,
        width: Math.round(pdfW * 100) / 100,
        height: Math.round(pdfH * 100) / 100
    };
}

export function canvasToBlob(canvas, mime = "image/jpeg", quality = 0.85) {
    return new Promise((resolve, reject) => {
        if (!canvas || typeof canvas.toBlob !== "function") {
            reject(new Error("Canvas tidak mendukung toBlob."));
            return;
        }
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Gagal mengonversi kanvas ke gambar."));
        }, mime, quality);
    });
}

export async function compressCanvasToTargetBytes(sourceCanvas, targetBytes, mime = "image/jpeg") {
    const target = Math.max(15 * 1024, Number(targetBytes) || 200 * 1024);
    const scales = [1, 0.85, 0.72, 0.6, 0.48, 0.36];
    let bestBlob = null;
    let bestQuality = 0.85;
    let bestScale = 1;

    for (const scale of scales) {
        const work = document.createElement("canvas");
        work.width = Math.max(120, Math.round(sourceCanvas.width * scale));
        work.height = Math.max(120, Math.round(sourceCanvas.height * scale));
        const ctx = work.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, work.width, work.height);
        ctx.drawImage(sourceCanvas, 0, 0, work.width, work.height);

        const highBlob = await canvasToBlob(work, mime, 0.92);
        if (highBlob.size <= target) {
            return { blob: highBlob, quality: 0.92, scale, hitTarget: true };
        }

        const lowBlob = await canvasToBlob(work, mime, 0.22);
        bestBlob = lowBlob;
        bestQuality = 0.22;
        bestScale = scale;

        if (lowBlob.size > target) {
            continue;
        }

        let lo = 0.22;
        let hi = 0.92;
        let winner = lowBlob;
        let winQ = lo;
        for (let step = 0; step < 6; step++) {
            const mid = (lo + hi) / 2;
            const probe = await canvasToBlob(work, mime, mid);
            if (probe.size <= target) {
                winner = probe;
                winQ = mid;
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return { blob: winner, quality: Math.round(winQ * 100) / 100, scale, hitTarget: true };
    }

    return { blob: bestBlob, quality: bestQuality, scale: bestScale, hitTarget: Boolean(bestBlob && bestBlob.size <= target) };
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
