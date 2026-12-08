import { mountMeteorShell } from "../core/meteor-shell.js";
import {
    formatStudioBytes,
    sanitizeBaseName,
    decodeFileToCanvas,
    exportCanvasBlob,
    packBatchZip,
    writeBatchToDirectory,
    triggerStudioDownload
} from "./studio-io.js";
import { StudioBgEngine, applyAlphaMaskToCanvas, renderStudioComposition } from "./studio-bg.js";
import { StudioEraseEngine } from "./studio-erase.js";
import { saveStudioHandoff } from "./studio-handoff.js";
import { MAX_BATCH_FILES, runBatchPipeline } from "./studio-batch.js";

function cloneCanvas(src, doc = document) {
    const out = doc.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    out.getContext("2d").drawImage(src, 0, 0);
    return out;
}

export function createStudioApp(doc = document) {
    const bgEngine = new StudioBgEngine();
    const eraseEngine = new StudioEraseEngine();

    const el = {
        hwPill: doc.getElementById("studio-hw-pill"),
        dimPill: doc.getElementById("studio-dim-pill"),
        singleView: doc.getElementById("studio-single-view"),
        batchView: doc.getElementById("studio-batch-view"),
        pickBtn: doc.getElementById("studio-pick-btn"),
        fileInput: doc.getElementById("studio-file-input"),
        undoBtn: doc.getElementById("studio-undo-btn"),
        redoBtn: doc.getElementById("studio-redo-btn"),
        compareBtn: doc.getElementById("studio-compare-btn"),
        zoomOut: doc.getElementById("studio-zoom-out"),
        zoomReset: doc.getElementById("studio-zoom-reset"),
        zoomIn: doc.getElementById("studio-zoom-in"),
        viewport: doc.getElementById("studio-viewport"),
        canvasWrap: doc.getElementById("studio-canvas-wrap"),
        displayCanvas: doc.getElementById("studio-display-canvas"),
        maskCanvas: doc.getElementById("studio-mask-canvas"),
        empty: doc.getElementById("studio-empty"),
        progressOverlay: doc.getElementById("studio-progress-overlay"),
        progressLabel: doc.getElementById("studio-progress-label"),
        progressFill: doc.getElementById("studio-progress-fill"),
        progressPct: doc.getElementById("studio-progress-pct"),
        compareBar: doc.getElementById("studio-compare-bar"),
        compareRange: doc.getElementById("studio-compare-range"),
        rmbgBtn: doc.getElementById("studio-rmbg-btn"),
        feather: doc.getElementById("studio-feather"),
        featherVal: doc.getElementById("studio-feather-val"),
        customColor: doc.getElementById("studio-custom-color"),
        shadowBtn: doc.getElementById("studio-shadow-btn"),
        aspectSelect: doc.getElementById("studio-aspect-select"),
        eraseToggle: doc.getElementById("studio-erase-toggle"),
        eraseEngine: doc.getElementById("studio-erase-engine"),
        brushSize: doc.getElementById("studio-brush-size"),
        brushVal: doc.getElementById("studio-brush-val"),
        eraseApply: doc.getElementById("studio-erase-apply"),
        eraseClear: doc.getElementById("studio-erase-clear"),
        exportFormat: doc.getElementById("studio-export-format"),
        exportQuality: doc.getElementById("studio-export-quality"),
        downloadBtn: doc.getElementById("studio-download-btn"),
        toPasfoto: doc.getElementById("studio-to-pasfoto"),
        toPdf: doc.getElementById("studio-to-pdf"),
        brushRing: doc.getElementById("studio-brush-ring"),
        toast: doc.getElementById("studio-toast"),
        batchDropzone: doc.getElementById("batch-dropzone"),
        batchFileInput: doc.getElementById("batch-file-input"),
        batchSummary: doc.getElementById("batch-summary"),
        batchProgressFill: doc.getElementById("batch-progress-fill"),
        batchList: doc.getElementById("batch-list"),
        batchFormat: doc.getElementById("batch-format"),
        batchMaxEdge: doc.getElementById("batch-max-edge"),
        batchAspect: doc.getElementById("batch-aspect"),
        batchBg: doc.getElementById("batch-bg"),
        batchRunBtn: doc.getElementById("batch-run-btn"),
        batchCancelBtn: doc.getElementById("batch-cancel-btn"),
        batchZipBtn: doc.getElementById("batch-zip-btn"),
        batchFolderBtn: doc.getElementById("batch-folder-btn"),
        batchToPdfBtn: doc.getElementById("batch-to-pdf-btn")
    };

    const state = {
        fileName: "meteor-studio",
        originalCanvas: null,
        baseCanvas: null,
        rawMask: null,
        composedCanvas: null,
        undoStack: [],
        redoStack: [],
        zoom: 1,
        comparing: false,
        compareSplit: 0.5,
        bgPreset: "transparent",
        customColor: "#f5f5f5",
        shadow: false,
        aspect: "original",
        featherPx: 1,
        eraseActive: false,
        hasMaskStrokes: false,
        drawing: false,
        lastPt: null,
        busy: false,
        toastTimer: null,
        batchMode: "optimize",
        batchFiles: [],
        batchEntries: [],
        batchAbort: null
    };

    function showToast(msg) {
        if (!el.toast) return;
        clearTimeout(state.toastTimer);
        el.toast.textContent = msg;
        el.toast.classList.remove("hidden");
        state.toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 3600);
    }

    function setProgress(active, label = "", pct = 0) {
        el.progressOverlay?.classList.toggle("hidden", !active);
        if (!active) return;
        if (el.progressLabel) el.progressLabel.textContent = label;
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        if (el.progressFill) el.progressFill.style.width = `${clamped}%`;
        if (el.progressPct) el.progressPct.textContent = `${clamped}%`;
    }

    function clearMaskOverlay() {
        if (!el.maskCanvas) return;
        const ctx = el.maskCanvas.getContext("2d");
        ctx.clearRect(0, 0, el.maskCanvas.width, el.maskCanvas.height);
        state.hasMaskStrokes = false;
        syncButtons();
    }

    function snapshotCurrent() {
        return {
            baseCanvas: cloneCanvas(state.baseCanvas, doc),
            rawMask: state.rawMask ? { ...state.rawMask, alphaBytes: new Uint8ClampedArray(state.rawMask.alphaBytes) } : null
        };
    }

    function pushUndo() {
        if (!state.baseCanvas) return;
        state.undoStack.push(snapshotCurrent());
        if (state.undoStack.length > 8) state.undoStack.shift();
        state.redoStack = [];
    }

    function restoreSnapshot(snap) {
        if (!snap) return;
        state.baseCanvas = cloneCanvas(snap.baseCanvas, doc);
        state.rawMask = snap.rawMask ? { ...snap.rawMask, alphaBytes: new Uint8ClampedArray(snap.rawMask.alphaBytes) } : null;
        recompose();
        syncButtons();
    }

    function syncButtons() {
        const hasImg = Boolean(state.baseCanvas);
        const dis = !hasImg || state.busy;
        el.rmbgBtn.disabled = dis;
        el.shadowBtn.disabled = dis || state.bgPreset === "transparent";
        el.shadowBtn.classList.toggle("active", state.shadow && state.bgPreset !== "transparent");
        el.shadowBtn.setAttribute("aria-pressed", String(state.shadow));
        el.eraseToggle.disabled = dis;
        el.eraseToggle.classList.toggle("active", state.eraseActive);
        el.eraseToggle.setAttribute("aria-pressed", String(state.eraseActive));
        el.maskCanvas?.classList.toggle("hidden", !state.eraseActive || !hasImg);
        el.eraseApply.disabled = dis || !state.hasMaskStrokes;
        el.eraseClear.disabled = dis || !state.hasMaskStrokes;
        el.downloadBtn.disabled = dis;
        el.toPasfoto.disabled = dis;
        el.toPdf.disabled = dis;
        el.compareBtn.disabled = dis || !state.originalCanvas;
        el.compareBtn.classList.toggle("active", state.comparing);
        el.compareBtn.setAttribute("aria-pressed", String(state.comparing));
        el.compareBar?.classList.toggle("hidden", !state.comparing || !hasImg);
        el.undoBtn.disabled = state.busy || state.undoStack.length === 0;
        el.redoBtn.disabled = state.busy || state.redoStack.length === 0;
        el.zoomOut.disabled = !hasImg;
        el.zoomReset.disabled = !hasImg;
        el.zoomIn.disabled = !hasImg;
        if (el.zoomReset) el.zoomReset.textContent = `${Math.round(state.zoom * 100)}%`;
        if (el.canvasWrap) el.canvasWrap.style.transform = `scale(${state.zoom})`;
    }

    function paintDisplayCanvas() {
        if (!state.composedCanvas || !el.displayCanvas) return;
        const w = state.composedCanvas.width;
        const h = state.composedCanvas.height;
        el.displayCanvas.width = w;
        el.displayCanvas.height = h;
        el.maskCanvas.width = w;
        el.maskCanvas.height = h;
        const ctx = el.displayCanvas.getContext("2d");
        ctx.clearRect(0, 0, w, h);

        if (!state.comparing || !state.originalCanvas) {
            ctx.drawImage(state.composedCanvas, 0, 0);
            return;
        }

        const splitX = Math.max(0, Math.min(w, Math.round(w * state.compareSplit)));
        ctx.drawImage(state.composedCanvas, 0, 0);
        if (splitX > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, splitX, h);
            ctx.clip();
            ctx.drawImage(state.originalCanvas, 0, 0, w, h);
            ctx.restore();
        }
        ctx.save();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(2, Math.round(w * 0.0025));
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, h);
        ctx.stroke();
        ctx.restore();
    }

    function recompose() {
        if (!state.baseCanvas) return;
        let working = state.baseCanvas;
        if (state.rawMask) {
            working = applyAlphaMaskToCanvas(
                state.baseCanvas,
                state.rawMask.maskWidth,
                state.rawMask.maskHeight,
                state.rawMask.alphaBytes,
                { featherPx: state.featherPx, doc }
            );
        }
        state.composedCanvas = renderStudioComposition(working, {
            bgPreset: state.bgPreset,
            customColor: state.customColor,
            shadow: state.shadow,
            aspect: state.aspect,
            padding: state.rawMask || state.aspect !== "original" ? 0.08 : 0,
            doc
        });
        paintDisplayCanvas();
        if (el.dimPill) {
            el.dimPill.textContent = `${state.composedCanvas.width} x ${state.composedCanvas.height} px`;
        }
    }

    async function loadSingleFile(file) {
        if (!file) return;
        try {
            state.busy = true;
            syncButtons();
            const decoded = await decodeFileToCanvas(file, { maxEdge: 4096, doc });
            state.fileName = sanitizeBaseName(file.name, "meteor-studio");
            state.originalCanvas = cloneCanvas(decoded.canvas, doc);
            state.baseCanvas = decoded.canvas;
            state.rawMask = null;
            state.undoStack = [];
            state.redoStack = [];
            state.zoom = 1;
            state.comparing = false;
            el.empty?.classList.add("hidden");
            el.canvasWrap?.classList.remove("hidden");
            clearMaskOverlay();
            recompose();
            if (decoded.convertedFromHeic) {
                showToast("Foto iPhone (.heic) berhasil didekode secara lokal.");
            }
        } catch (err) {
            showToast(err?.message || "Gagal membuka foto.");
        } finally {
            state.busy = false;
            syncButtons();
        }
    }

    async function runBackgroundRemoval() {
        if (!state.baseCanvas || state.busy) return;
        state.busy = true;
        syncButtons();
        setProgress(true, "Memuat model AI lokal (briaai/RMBG-1.4 q8)...", 8);
        try {
            const res = await bgEngine.segmentCanvas(state.baseCanvas, {
                onProgress: (info) => {
                    const label = info.status === "inferring"
                        ? "Memisahkan subjek di resolusi penuh..."
                        : `Menyiapkan model AI lokal (${info.file || "RMBG-1.4"})...`;
                    setProgress(true, label, info.progress || 15);
                }
            });
            pushUndo();
            state.rawMask = {
                maskWidth: res.maskWidth,
                maskHeight: res.maskHeight,
                alphaBytes: res.alphaBytes
            };
            if (el.hwPill) el.hwPill.textContent = res.device === "webgpu" ? "WebGPU Aktif" : "WASM Lokal";
            recompose();
            showToast("Latar belakang berhasil dipotong di resolusi penuh.");
        } catch (err) {
            showToast(err?.message || "Gagal menghapus latar belakang.");
        } finally {
            setProgress(false);
            state.busy = false;
            syncButtons();
        }
    }

    async function applyMagicErase() {
        if (!state.baseCanvas || !state.hasMaskStrokes || state.busy) return;
        state.busy = true;
        syncButtons();
        const engine = el.eraseEngine?.value || "fast";
        if (engine === "ai") {
            setProgress(true, "Menyiapkan Kuas AI HD (MI-GAN v2)...", 5);
        }
        try {
            const alignedMask = doc.createElement("canvas");
            alignedMask.width = state.baseCanvas.width;
            alignedMask.height = state.baseCanvas.height;
            alignedMask.getContext("2d").drawImage(el.maskCanvas, 0, 0, alignedMask.width, alignedMask.height);

            const nextCanvas = await eraseEngine.erase(state.baseCanvas, alignedMask, {
                engine,
                doc,
                onProgress: (info) => {
                    const pct = info.progress || 0;
                    const msg = info.cached
                        ? "Memproses Kuas AI HD (Model ter-cache)..."
                        : "Mengunduh model MI-GAN v2 sekali saja...";
                    setProgress(true, msg, pct);
                }
            });
            pushUndo();
            state.baseCanvas = nextCanvas;
            clearMaskOverlay();
            recompose();
            showToast("Area sapuan kuas berhasil dihapus bersih.");
        } catch (err) {
            showToast(err?.message || "Gagal menghapus area kuas.");
        } finally {
            setProgress(false);
            state.busy = false;
            syncButtons();
        }
    }

    function canvasPointFromEvent(e) {
        const rect = el.maskCanvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * el.maskCanvas.width;
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * el.maskCanvas.height;
        return { x, y };
    }

    function strokeMaskSegment(a, b) {
        const ctx = el.maskCanvas.getContext("2d");
        const size = Number(el.brushSize?.value) || 32;
        const scale = el.maskCanvas.width / Math.max(1, el.maskCanvas.getBoundingClientRect().width);
        ctx.save();
        ctx.strokeStyle = "rgba(239, 68, 68, 0.72)";
        ctx.fillStyle = "rgba(239, 68, 68, 0.72)";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(6, size * scale);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
        if (!state.hasMaskStrokes) {
            state.hasMaskStrokes = true;
            syncButtons();
        }
    }

    function renderBatchList(statuses = new Map()) {
        if (!el.batchList) return;
        el.batchList.textContent = "";
        state.batchFiles.forEach((file, idx) => {
            const row = doc.createElement("div");
            row.className = "stu-batch-row";
            const nameEl = doc.createElement("span");
            nameEl.className = "stu-batch-name";
            nameEl.textContent = `${idx + 1}. ${file.name}`;
            const metaEl = doc.createElement("span");
            metaEl.className = "stu-batch-meta";
            const st = statuses.get(idx);
            metaEl.textContent = st || formatStudioBytes(file.size);
            row.append(nameEl, metaEl);
            el.batchList.appendChild(row);
        });
    }

    function queueBatchFiles(fileList) {
        const incoming = [...(fileList || [])].slice(0, MAX_BATCH_FILES);
        if (incoming.length === 0) return;
        state.batchFiles = incoming;
        state.batchEntries = [];
        el.batchRunBtn.disabled = false;
        el.batchZipBtn.disabled = true;
        el.batchFolderBtn.disabled = true;
        el.batchToPdfBtn.disabled = true;
        if (el.batchSummary) el.batchSummary.textContent = `${incoming.length} foto siap diproses (maks. ${MAX_BATCH_FILES})`;
        if (el.batchProgressFill) el.batchProgressFill.style.width = "0%";
        renderBatchList();
    }

    async function executeBatch() {
        if (state.batchFiles.length === 0 || state.batchAbort) return;
        const controller = new AbortController();
        state.batchAbort = controller;
        state.batchEntries = [];
        el.batchRunBtn.disabled = true;
        el.batchCancelBtn?.classList.remove("hidden");
        const statuses = new Map();

        const res = await runBatchPipeline({
            files: state.batchFiles,
            bgEngine: state.batchMode === "rmbg" ? bgEngine : null,
            signal: controller.signal,
            doc,
            options: {
                removeBg: state.batchMode === "rmbg",
                mimeType: el.batchFormat?.value || "image/jpeg",
                maxEdge: Number(el.batchMaxEdge?.value) || 0,
                aspect: el.batchAspect?.value || "original",
                bgPreset: el.batchBg?.value || "#ffffff",
                shadow: state.batchMode === "rmbg" && el.batchBg?.value !== "transparent",
                quality: 0.9
            },
            onItemProgress: (info) => {
                statuses.set(
                    info.index,
                    info.ok
                        ? `${info.convertedFromHeic ? "HEIC -> " : ""}EXIF Bersih (${formatStudioBytes(info.outBytes)})`
                        : "Gagal"
                );
                const pct = Math.round(((info.index + 1) / Math.max(1, info.total)) * 100);
                if (el.batchProgressFill) el.batchProgressFill.style.width = `${pct}%`;
                if (el.batchSummary) {
                    el.batchSummary.textContent = `Memproses ${info.index + 1}/${info.total}...`;
                }
                renderBatchList(statuses);
            }
        });

        state.batchAbort = null;
        state.batchEntries = res.entries;
        el.batchRunBtn.disabled = false;
        el.batchCancelBtn?.classList.add("hidden");
        const hasEntries = res.entries.length > 0;
        el.batchZipBtn.disabled = !hasEntries;
        el.batchFolderBtn.disabled = !hasEntries;
        el.batchToPdfBtn.disabled = !hasEntries;
        if (el.batchSummary) {
            el.batchSummary.textContent = `${res.processed} selesai${res.failed ? `, ${res.failed} gagal` : ""}${res.cancelled ? " (dibatalkan)" : ""} • Output ${formatStudioBytes(res.totalOutputBytes)}`;
        }
        showToast(hasEntries ? `${res.processed} foto selesai diproses tanpa EXIF lokasi.` : "Tidak ada foto yang berhasil diproses.");
    }

    async function sendSingleToDoc(targetTab) {
        if (!state.composedCanvas) return;
        const mime = targetTab === "pasfoto" ? "image/png" : "image/jpeg";
        const blob = await exportCanvasBlob(state.composedCanvas, { mimeType: mime, quality: 0.94 });
        const ext = mime === "image/png" ? "png" : "jpg";
        await saveStudioHandoff({
            targetTab,
            items: [{ name: `${state.fileName}.${ext}`, mime, blob }]
        });
        window.location.href = `/doc?tab=${targetTab}&handoff=studio`;
    }

    function bindEvents() {
        for (const btn of doc.querySelectorAll("[data-stu-tab]")) {
            btn.addEventListener("click", () => {
                const tab = btn.getAttribute("data-stu-tab");
                for (const b of doc.querySelectorAll("[data-stu-tab]")) {
                    const active = b === btn;
                    b.classList.toggle("active", active);
                    b.setAttribute("aria-selected", String(active));
                }
                el.singleView?.classList.toggle("hidden", tab !== "single");
                el.batchView?.classList.toggle("hidden", tab !== "batch");
            });
        }

        el.pickBtn?.addEventListener("click", () => el.fileInput?.click());
        el.empty?.addEventListener("click", () => el.fileInput?.click());
        el.fileInput?.addEventListener("change", () => {
            if (el.fileInput.files?.[0]) loadSingleFile(el.fileInput.files[0]);
            el.fileInput.value = "";
        });

        el.viewport?.addEventListener("dragover", (e) => {
            e.preventDefault();
            el.viewport.classList.add("drag-over");
        });
        el.viewport?.addEventListener("dragleave", () => el.viewport.classList.remove("drag-over"));
        el.viewport?.addEventListener("drop", (e) => {
            e.preventDefault();
            el.viewport.classList.remove("drag-over");
            const file = e.dataTransfer?.files?.[0];
            if (file) loadSingleFile(file);
        });

        el.undoBtn?.addEventListener("click", () => {
            if (state.undoStack.length === 0) return;
            state.redoStack.push(snapshotCurrent());
            restoreSnapshot(state.undoStack.pop());
        });
        el.redoBtn?.addEventListener("click", () => {
            if (state.redoStack.length === 0) return;
            state.undoStack.push(snapshotCurrent());
            restoreSnapshot(state.redoStack.pop());
        });

        el.compareBtn?.addEventListener("click", () => {
            state.comparing = !state.comparing;
            paintDisplayCanvas();
            syncButtons();
        });
        el.compareRange?.addEventListener("input", () => {
            state.compareSplit = Number(el.compareRange.value) / 100;
            paintDisplayCanvas();
        });

        el.zoomOut?.addEventListener("click", () => {
            state.zoom = Math.max(0.5, Math.round((state.zoom - 0.25) * 100) / 100);
            syncButtons();
        });
        el.zoomReset?.addEventListener("click", () => {
            state.zoom = 1;
            syncButtons();
        });
        el.zoomIn?.addEventListener("click", () => {
            state.zoom = Math.min(3, Math.round((state.zoom + 0.25) * 100) / 100);
            syncButtons();
        });

        el.rmbgBtn?.addEventListener("click", runBackgroundRemoval);
        el.feather?.addEventListener("input", () => {
            state.featherPx = Number(el.feather.value) || 0;
            if (el.featherVal) el.featherVal.textContent = `${state.featherPx} px`;
            recompose();
        });
        for (const sw of doc.querySelectorAll("[data-bg]")) {
            sw.addEventListener("click", () => {
                state.bgPreset = sw.getAttribute("data-bg");
                for (const s of doc.querySelectorAll("[data-bg]")) s.classList.toggle("active", s === sw);
                recompose();
                syncButtons();
            });
        }
        el.customColor?.addEventListener("input", () => {
            state.customColor = el.customColor.value;
            state.bgPreset = "custom";
            for (const s of doc.querySelectorAll("[data-bg]")) s.classList.remove("active");
            recompose();
            syncButtons();
        });
        el.shadowBtn?.addEventListener("click", () => {
            state.shadow = !state.shadow;
            recompose();
            syncButtons();
        });
        el.aspectSelect?.addEventListener("change", () => {
            state.aspect = el.aspectSelect.value;
            recompose();
        });

        el.eraseToggle?.addEventListener("click", () => {
            state.eraseActive = !state.eraseActive;
            syncButtons();
        });
        el.brushSize?.addEventListener("input", () => {
            if (el.brushVal) el.brushVal.textContent = `${el.brushSize.value} px`;
        });
        el.eraseClear?.addEventListener("click", clearMaskOverlay);
        el.eraseApply?.addEventListener("click", applyMagicErase);

        el.maskCanvas?.addEventListener("pointerdown", (e) => {
            if (!state.eraseActive) return;
            e.preventDefault();
            el.maskCanvas.setPointerCapture?.(e.pointerId);
            state.drawing = true;
            state.lastPt = canvasPointFromEvent(e);
            strokeMaskSegment(state.lastPt, state.lastPt);
        });
        el.maskCanvas?.addEventListener("pointermove", (e) => {
            if (el.brushRing && state.eraseActive) {
                const sz = Number(el.brushSize?.value) || 32;
                el.brushRing.style.width = `${sz}px`;
                el.brushRing.style.height = `${sz}px`;
                el.brushRing.style.left = `${e.clientX}px`;
                el.brushRing.style.top = `${e.clientY}px`;
                el.brushRing.classList.remove("hidden");
            }
            if (!state.drawing || !state.lastPt) return;
            const pt = canvasPointFromEvent(e);
            strokeMaskSegment(state.lastPt, pt);
            state.lastPt = pt;
        });
        const endBrush = () => {
            state.drawing = false;
            state.lastPt = null;
        };
        el.maskCanvas?.addEventListener("pointerup", endBrush);
        el.maskCanvas?.addEventListener("pointercancel", endBrush);
        el.maskCanvas?.addEventListener("pointerleave", () => {
            endBrush();
            el.brushRing?.classList.add("hidden");
        });

        el.downloadBtn?.addEventListener("click", async () => {
            if (!state.composedCanvas) return;
            const mime = el.exportFormat?.value || "image/png";
            const quality = Number(el.exportQuality?.value) || 0.88;
            const blob = await exportCanvasBlob(state.composedCanvas, { mimeType: mime, quality });
            const ext = mime === "image/png" ? "png" : (mime === "image/webp" ? "webp" : "jpg");
            triggerStudioDownload(blob, `${state.fileName}-studio.${ext}`, doc);
            showToast(`Foto diunduh tanpa EXIF (${formatStudioBytes(blob.size)}).`);
        });
        el.toPasfoto?.addEventListener("click", () => sendSingleToDoc("pasfoto"));
        el.toPdf?.addEventListener("click", () => sendSingleToDoc("pdf"));

        el.batchDropzone?.addEventListener("click", () => el.batchFileInput?.click());
        el.batchFileInput?.addEventListener("change", () => {
            queueBatchFiles(el.batchFileInput.files);
            el.batchFileInput.value = "";
        });
        el.batchDropzone?.addEventListener("dragover", (e) => {
            e.preventDefault();
            el.batchDropzone.classList.add("drag-over");
        });
        el.batchDropzone?.addEventListener("dragleave", () => el.batchDropzone.classList.remove("drag-over"));
        el.batchDropzone?.addEventListener("drop", (e) => {
            e.preventDefault();
            el.batchDropzone.classList.remove("drag-over");
            queueBatchFiles(e.dataTransfer?.files);
        });

        for (const btn of doc.querySelectorAll("[data-batch-mode]")) {
            btn.addEventListener("click", () => {
                state.batchMode = btn.getAttribute("data-batch-mode");
                for (const b of doc.querySelectorAll("[data-batch-mode]")) {
                    const active = b === btn;
                    b.classList.toggle("active", active);
                    b.setAttribute("aria-pressed", String(active));
                }
            });
        }
        el.batchRunBtn?.addEventListener("click", executeBatch);
        el.batchCancelBtn?.addEventListener("click", () => state.batchAbort?.abort());
        el.batchZipBtn?.addEventListener("click", async () => {
            if (state.batchEntries.length === 0) return;
            el.batchZipBtn.disabled = true;
            try {
                const zipBlob = await packBatchZip(state.batchEntries);
                triggerStudioDownload(zipBlob, `meteor-studio-batch-${Date.now()}.zip`, doc);
                showToast(`Arsip ZIP (${state.batchEntries.length} foto) diunduh.`);
            } catch (err) {
                showToast(err?.message || "Gagal mengemas ZIP.");
            } finally {
                el.batchZipBtn.disabled = false;
            }
        });
        el.batchFolderBtn?.addEventListener("click", async () => {
            if (state.batchEntries.length === 0) return;
            try {
                const { written } = await writeBatchToDirectory(state.batchEntries);
                showToast(`${written} foto tersimpan langsung ke folder pilihan.`);
            } catch (err) {
                if (err?.name !== "AbortError") showToast(err?.message || "Gagal menyimpan ke folder.");
            }
        });
        el.batchToPdfBtn?.addEventListener("click", async () => {
            if (state.batchEntries.length === 0) return;
            await saveStudioHandoff({
                targetTab: "pdf",
                items: state.batchEntries.map((e) => ({ name: e.name, mime: e.mime, blob: e.blob }))
            });
            window.location.href = "/doc?tab=pdf&handoff=studio";
        });
    }

    async function init() {
        mountMeteorShell(doc, {
            activeNav: "tools",
            subLinks: [
                { label: "All Tools", href: "/tools#tools-catalog" },
                { label: "PDF Studio", href: "/doc" },
                { label: "Scanner", href: "/scan" },
                { label: "Studio", href: "/studio", active: true },
                { label: "File Drop", href: "/drop" },
                { label: "Video Meet", href: "/meet" },
                { label: "Record", href: "/record" }
            ]
        });
        const hasGpu = Boolean(navigator?.gpu);
        if (el.hwPill) el.hwPill.textContent = hasGpu ? "WebGPU Siap" : "Mode WASM";
        bindEvents();
        syncButtons();
    }

    return { init, loadSingleFile, runBackgroundRemoval, applyMagicErase, state };
}

if (typeof document !== "undefined" && document.getElementById("stu-app")) {
    const app = createStudioApp(document);
    app.init();
}
