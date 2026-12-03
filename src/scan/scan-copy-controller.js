import { loadImageFromFile, canvasToBlob, triggerLocalDownload, sanitizeScanFileName } from "./scan-utils.js";
import { warpPerspectiveCanvas } from "./scan-warp.js";
import { applyScanFilterToCanvas } from "./scan-filter.js";
import { getPdfLib } from "../doc/doc-pdf.js";

export function setupCopyController(doc, showToast) {
    const stage = doc.getElementById("copy-stage");
    const canvas = doc.getElementById("copy-canvas");
    const empty = doc.getElementById("copy-empty");
    const corners = [...doc.querySelectorAll("#copy-stage .scan-corner")];
    const loupe = doc.getElementById("copy-loupe");
    const loupeCanvas = doc.getElementById("copy-loupe-canvas");
    const pickBtn = doc.getElementById("copy-pick-btn");
    const cameraBtn = doc.getElementById("copy-camera-btn");
    const fileInput = doc.getElementById("copy-file-input");
    const cameraInput = doc.getElementById("copy-camera-input");
    const warpBtn = doc.getElementById("copy-warp-btn");
    const resultCanvas = doc.getElementById("copy-result-canvas");
    const resultNote = doc.getElementById("copy-result-note");
    const resultEmpty = doc.getElementById("copy-result-empty");
    const filterChips = [...doc.querySelectorAll("#copy-filter-chips .scan-chip")];
    const kRange = doc.getElementById("copy-k");
    const kVal = doc.getElementById("copy-k-val");
    const dlJpg = doc.getElementById("copy-dl-jpg");
    const dlPng = doc.getElementById("copy-dl-png");
    const dlPdf = doc.getElementById("copy-dl-pdf");

    const state = {
        img: null,
        points: [],
        activeFilter: "original",
        warpedCanvas: null,
        filteredCanvas: null
    };

    function layoutCanvas() {
        if (!state.img) return;
        const maxW = Math.min(1600, state.img.naturalWidth || state.img.width);
        const scale = maxW / (state.img.naturalWidth || state.img.width);
        canvas.width = Math.round((state.img.naturalWidth || state.img.width) * scale);
        canvas.height = Math.round((state.img.naturalHeight || state.img.height) * scale);
        canvas.getContext("2d").drawImage(state.img, 0, 0, canvas.width, canvas.height);
    }

    function defaultPoints() {
        const w = canvas.width;
        const h = canvas.height;
        const mx = w * 0.12;
        const my = h * 0.12;
        state.points = [
            { x: mx, y: my },
            { x: w - mx, y: my },
            { x: w - mx, y: h - my },
            { x: mx, y: h - my }
        ];
    }

    function renderCorners() {
        const rect = canvas.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        const sx = rect.width / canvas.width;
        const sy = rect.height / canvas.height;
        corners.forEach((corner, i) => {
            const p = state.points[i];
            corner.style.left = `${(rect.left - stageRect.left) + p.x * sx}px`;
            corner.style.top = `${(rect.top - stageRect.top) + p.y * sy}px`;
        });
    }

    function showLoupe(pointIndex) {
        const p = state.points[pointIndex];
        const lctx = loupeCanvas.getContext("2d");
        const zoom = 2;
        const size = loupeCanvas.width;
        lctx.fillStyle = "#000";
        lctx.fillRect(0, 0, size, size);
        const srcSize = size / zoom;
        lctx.drawImage(canvas, p.x - srcSize / 2, p.y - srcSize / 2, srcSize, srcSize, 0, 0, size, size);
        lctx.strokeStyle = "#38bdf8";
        lctx.lineWidth = 2;
        lctx.beginPath();
        lctx.moveTo(size / 2, size / 2 - 12);
        lctx.lineTo(size / 2, size / 2 + 12);
        lctx.moveTo(size / 2 - 12, size / 2);
        lctx.lineTo(size / 2 + 12, size / 2);
        lctx.stroke();
        loupe.classList.add("show");
    }

    function hideLoupe() {
        loupe.classList.remove("show");
    }

    function pointerToCanvas(e) {
        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
        const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
        return {
            x: Math.max(0, Math.min(canvas.width, x)),
            y: Math.max(0, Math.min(canvas.height, y))
        };
    }

    corners.forEach((corner, i) => {
        corner.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            corner.setPointerCapture?.(e.pointerId);
            showLoupe(i);
        });
        corner.addEventListener("pointermove", (e) => {
            if (!corner.hasPointerCapture?.(e.pointerId)) return;
            e.preventDefault();
            state.points[i] = pointerToCanvas(e);
            renderCorners();
            showLoupe(i);
        });
        const end = () => hideLoupe();
        corner.addEventListener("pointerup", end);
        corner.addEventListener("pointercancel", end);
    });

    async function loadFile(file) {
        if (!file) return;
        try {
            state.img = await loadImageFromFile(file);
            empty.classList.add("hidden");
            layoutCanvas();
            defaultPoints();
            renderCorners();
            for (const c of corners) c.style.display = "block";
            warpBtn.disabled = false;
        } catch {
            showToast("Gagal membaca gambar. Coba file lain.");
        }
    }

    pickBtn.addEventListener("click", () => fileInput.click());
    cameraBtn.addEventListener("click", () => cameraInput.click());
    fileInput.addEventListener("change", () => loadFile(fileInput.files?.[0]));
    cameraInput.addEventListener("change", () => loadFile(cameraInput.files?.[0]));
    window.addEventListener("resize", () => {
        if (state.img) renderCorners();
    });

    function applyFilter() {
        if (!state.warpedCanvas) return;
        const k = Number(kRange.value) / 100;
        state.filteredCanvas = applyScanFilterToCanvas(state.warpedCanvas, state.activeFilter, { k });
        resultCanvas.width = state.filteredCanvas.width;
        resultCanvas.height = state.filteredCanvas.height;
        resultCanvas.getContext("2d").drawImage(state.filteredCanvas, 0, 0);
        resultCanvas.style.display = "block";
        resultEmpty.classList.add("hidden");
        resultNote.textContent = `${state.filteredCanvas.width} x ${state.filteredCanvas.height} px`;
        dlJpg.disabled = false;
        dlPng.disabled = false;
        dlPdf.disabled = false;
    }

    warpBtn.addEventListener("click", () => {
        if (!state.img) return;
        const result = warpPerspectiveCanvas(canvas, state.points, 2200);
        if (result.error) {
            showToast(result.error);
            return;
        }
        state.warpedCanvas = result.canvas;
        applyFilter();
        showToast("Dokumen diluruskan. Pilih filter untuk hasil terbaik.");
    });

    filterChips.forEach((chip) => {
        chip.addEventListener("click", () => {
            state.activeFilter = chip.dataset.filter;
            for (const c of filterChips) c.classList.toggle("active", c === chip);
            applyFilter();
        });
    });

    kRange.addEventListener("input", () => {
        kVal.textContent = (Number(kRange.value) / 100).toFixed(2);
        if (state.activeFilter === "bw") applyFilter();
    });

    async function downloadImage(mime, ext) {
        if (!state.filteredCanvas) return;
        const blob = await canvasToBlob(state.filteredCanvas, mime, 0.95);
        triggerLocalDownload(blob, sanitizeScanFileName("meteor-scan", ext), mime);
        showToast(`Hasil ${ext.toUpperCase()} diunduh.`);
    }

    dlJpg.addEventListener("click", () => downloadImage("image/jpeg", "jpg"));
    dlPng.addEventListener("click", () => downloadImage("image/png", "png"));

    dlPdf.addEventListener("click", async () => {
        if (!state.filteredCanvas) return;
        try {
            const { PDFDocument } = await getPdfLib();
            const blob = await canvasToBlob(state.filteredCanvas, "image/jpeg", 0.95);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const pdf = await PDFDocument.create();
            const img = await pdf.embedJpg(bytes);
            const page = pdf.addPage([img.width, img.height]);
            page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
            pdf.setProducer("Meteor Scan");
            pdf.setCreator("Meteor Scan");
            const out = await pdf.save({ useObjectStreams: true });
            triggerLocalDownload(out, sanitizeScanFileName("meteor-scan", "pdf"), "application/pdf");
            showToast("Hasil PDF diunduh.");
        } catch {
            showToast("Gagal membuat PDF. Coba lagi.");
        }
    });

    return { prewarmPdf: () => getPdfLib().catch(() => {}) };
}
