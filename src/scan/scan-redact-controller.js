import { loadImageFromFile, canvasToBlob, triggerLocalDownload, sanitizeScanFileName } from "./scan-utils.js";
import { stitchImagesVertically } from "./scan-stitch.js";
import { applyRedactionToCanvas } from "./scan-redact.js";
import { getPdfLib } from "../doc/doc-pdf.js";

export function setupRedactController(doc, showToast) {
    const dropzone = doc.getElementById("redact-dropzone");
    const fileInput = doc.getElementById("redact-file-input");
    const thumbList = doc.getElementById("redact-thumb-list");
    const countNote = doc.getElementById("redact-count-note");
    const stitchBtn = doc.getElementById("redact-stitch-btn");
    const trimTop = doc.getElementById("redact-trim-top");
    const trimBottom = doc.getElementById("redact-trim-bottom");
    const trimTopVal = doc.getElementById("redact-trim-top-val");
    const trimBottomVal = doc.getElementById("redact-trim-bottom-val");
    const stage = doc.getElementById("redact-stage");
    const canvas = doc.getElementById("redact-canvas");
    const overlay = doc.getElementById("redact-overlay");
    const emptyNote = doc.getElementById("redact-empty");
    const dimNote = doc.getElementById("redact-dim-note");
    const modeChips = [...doc.querySelectorAll("#redact-mode-chips .scan-chip")];
    const toolChips = [...doc.querySelectorAll("#redact-tool-chips .scan-chip")];
    const undoBtn = doc.getElementById("redact-undo");
    const resetBtn = doc.getElementById("redact-reset");
    const dlPng = doc.getElementById("redact-dl-png");
    const dlJpg = doc.getElementById("redact-dl-jpg");
    const dlPdf = doc.getElementById("redact-dl-pdf");

    const state = {
        items: [],
        baseCanvas: null,
        history: [],
        mode: "solid",
        tool: "rect",
        drawing: false,
        start: null,
        brushStroke: null
    };

    function renderThumbs() {
        thumbList.textContent = "";
        countNote.textContent = `${state.items.length} gambar`;
        stitchBtn.disabled = state.items.length < 2;
        state.items.forEach((item, idx) => {
            const row = doc.createElement("div");
            row.className = "scan-thumb";
            const img = doc.createElement("img");
            img.src = item.url;
            img.alt = `Screenshot ${idx + 1}`;
            const meta = doc.createElement("span");
            meta.className = "scan-thumb-meta";
            meta.textContent = `#${idx + 1} - ${item.image.naturalWidth}x${item.image.naturalHeight}`;
            const up = mkBtn("↑", () => move(idx, -1));
            const down = mkBtn("↓", () => move(idx, 1));
            const del = mkBtn("×", () => remove(idx));
            del.classList.add("danger");
            row.append(img, meta, up, down, del);
            thumbList.appendChild(row);
        });
    }

    function mkBtn(label, onClick) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "scan-btn mini";
        b.textContent = label;
        b.addEventListener("click", onClick);
        return b;
    }

    function move(idx, dir) {
        const next = idx + dir;
        if (next < 0 || next >= state.items.length) return;
        const tmp = state.items[idx];
        state.items[idx] = state.items[next];
        state.items[next] = tmp;
        renderThumbs();
    }

    function remove(idx) {
        URL.revokeObjectURL(state.items[idx].url);
        state.items.splice(idx, 1);
        renderThumbs();
    }

    async function addFiles(files) {
        const list = [...(files || [])];
        for (const file of list) {
            if (state.items.length >= 15) break;
            try {
                const img = await loadImageFromFile(file);
                state.items.push({ image: img, url: URL.createObjectURL(file) });
            } catch {
                showToast("Satu gambar gagal dibaca dan dilewati.");
            }
        }
        renderThumbs();
    }

    dropzone.addEventListener("click", () => fileInput.click());
    dropzone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInput.click();
        }
    });
    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("drag");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag"));
    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("drag");
        addFiles(e.dataTransfer?.files);
    });
    fileInput.addEventListener("change", () => addFiles(fileInput.files));

    trimTop.addEventListener("input", () => {
        trimTopVal.textContent = `${trimTop.value}%`;
    });
    trimBottom.addEventListener("input", () => {
        trimBottomVal.textContent = `${trimBottom.value}%`;
    });

    function syncOverlaySize() {
        overlay.width = canvas.width;
        overlay.height = canvas.height;
        overlay.style.width = `${canvas.clientWidth}px`;
        overlay.style.height = `${canvas.clientHeight}px`;
    }

    stitchBtn.addEventListener("click", () => {
        if (state.items.length < 2) return;
        const combined = stitchImagesVertically(state.items, {
            targetWidth: Math.max(...state.items.map((i) => i.image.naturalWidth || i.image.width)),
            gapPx: 0,
            trimTopPct: Number(trimTop.value) / 100,
            trimBottomPct: Number(trimBottom.value) / 100
        });
        state.baseCanvas = combined;
        canvas.width = combined.width;
        canvas.height = combined.height;
        canvas.getContext("2d").drawImage(combined, 0, 0);
        state.history = [];
        stage.classList.remove("hidden");
        emptyNote.classList.add("hidden");
        dimNote.textContent = `${combined.width} x ${combined.height} px`;
        syncOverlaySize();
        updateButtons();
        showToast("Screenshot digabung. Seret kotak atau kuas untuk menyensor.");
    });

    function updateButtons() {
        const has = Boolean(state.baseCanvas);
        undoBtn.disabled = state.history.length === 0;
        resetBtn.disabled = state.history.length === 0;
        dlPng.disabled = !has;
        dlJpg.disabled = !has;
        dlPdf.disabled = !has;
    }

    modeChips.forEach((chip) => chip.addEventListener("click", () => {
        state.mode = chip.dataset.mode;
        for (const c of modeChips) c.classList.toggle("active", c === chip);
    }));
    toolChips.forEach((chip) => chip.addEventListener("click", () => {
        state.tool = chip.dataset.tool;
        for (const c of toolChips) c.classList.toggle("active", c === chip);
    }));

    function overlayToCanvas(e) {
        const rect = overlay.getBoundingClientRect();
        return {
            x: ((e.clientX - rect.left) / rect.width) * canvas.width,
            y: ((e.clientY - rect.top) / rect.height) * canvas.height
        };
    }

    function pushHistory() {
        const ctx = canvas.getContext("2d");
        state.history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
        if (state.history.length > 20) state.history.shift();
    }

    function commitRegion(region) {
        const opts = state.mode === "pixelate"
            ? { mode: "pixelate", blockSize: Math.max(12, Math.round(canvas.width * 0.02)) }
            : { mode: "solid", color: "#0f172a" };
        applyRedactionToCanvas(canvas, [region], opts);
        updateButtons();
    }

    function clearOverlay() {
        overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height);
    }

    overlay.addEventListener("pointerdown", (e) => {
        if (!state.baseCanvas) return;
        e.preventDefault();
        overlay.setPointerCapture?.(e.pointerId);
        state.drawing = true;
        state.start = overlayToCanvas(e);
        pushHistory();
        if (state.tool === "brush") state.brushStroke = [state.start];
    });

    overlay.addEventListener("pointermove", (e) => {
        if (!state.drawing) return;
        e.preventDefault();
        const cur = overlayToCanvas(e);
        if (state.tool === "rect") {
            clearOverlay();
            const octx = overlay.getContext("2d");
            octx.strokeStyle = "#38bdf8";
            octx.lineWidth = 2;
            octx.strokeRect(state.start.x, state.start.y, cur.x - state.start.x, cur.y - state.start.y);
        } else {
            const brush = Math.max(16, canvas.width * 0.03);
            commitRegion({ x0: cur.x - brush / 2, y0: cur.y - brush / 2, x1: cur.x + brush / 2, y1: cur.y + brush / 2 });
        }
    });

    function endStroke(e) {
        if (!state.drawing) return;
        state.drawing = false;
        const cur = overlayToCanvas(e);
        clearOverlay();
        if (state.tool === "rect") {
            commitRegion({ x0: state.start.x, y0: state.start.y, x1: cur.x, y1: cur.y });
        }
    }
    overlay.addEventListener("pointerup", endStroke);
    overlay.addEventListener("pointercancel", endStroke);

    undoBtn.addEventListener("click", () => {
        if (state.history.length === 0) return;
        const last = state.history.pop();
        canvas.getContext("2d").putImageData(last, 0, 0);
        updateButtons();
    });

    resetBtn.addEventListener("click", () => {
        if (!state.baseCanvas) return;
        canvas.getContext("2d").drawImage(state.baseCanvas, 0, 0);
        state.history = [];
        updateButtons();
        showToast("Sensor direset ke gambar gabungan asli.");
    });

    async function downloadImage(mime, ext) {
        if (!state.baseCanvas) return;
        const blob = await canvasToBlob(canvas, mime, 0.95);
        triggerLocalDownload(blob, sanitizeScanFileName("meteor-bukti", ext), mime);
        showToast(`Bukti ${ext.toUpperCase()} diunduh.`);
    }
    dlPng.addEventListener("click", () => downloadImage("image/png", "png"));
    dlJpg.addEventListener("click", () => downloadImage("image/jpeg", "jpg"));

    dlPdf.addEventListener("click", async () => {
        if (!state.baseCanvas) return;
        try {
            const { PDFDocument } = await getPdfLib();
            const blob = await canvasToBlob(canvas, "image/jpeg", 0.95);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const pdf = await PDFDocument.create();
            const img = await pdf.embedJpg(bytes);
            const page = pdf.addPage([img.width, img.height]);
            page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
            pdf.setProducer("Meteor Scan");
            pdf.setCreator("Meteor Scan");
            const out = await pdf.save({ useObjectStreams: true });
            triggerLocalDownload(out, sanitizeScanFileName("meteor-bukti", "pdf"), "application/pdf");
            showToast("Bukti PDF diunduh.");
        } catch {
            showToast("Gagal membuat PDF. Coba lagi.");
        }
    });

    return {};
}
