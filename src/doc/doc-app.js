import {
    KTP_PURPOSE_PRESETS,
    PAS_FOTO_PRESETS,
    formatDocBytes,
    formatSavings,
    formatIndonesianDate,
    sanitizeDocFileName,
    parsePageRanges,
    mapCanvasToPdfCoords,
    canvasToBlob,
    compressCanvasToTargetBytes,
    loadImageFromFile,
    triggerLocalDownload
} from "./doc-utils.js";
import {
    getPdfPageCount,
    buildMergedPdf,
    renderPdfThumbnailUrl,
    renderPdfPageToCanvas,
    compressPdfToTargetKb,
    stampSignatureOnPdf
} from "./doc-pdf.js";
import { drawWatermarkCanvas } from "./doc-watermark.js";
import { SignaturePadController, extractSignatureFromPhoto } from "./doc-sign.js";
import { renderPasFotoCanvas, buildPrintSheetCanvas } from "./doc-pasfoto.js";
import { consumeStudioHandoff } from "../studio/studio-handoff.js";

const VALID_TABS = new Set(["pdf", "compress", "ktp", "sign", "pasfoto"]);

export function createDocApp(doc = document) {
    const toastLayer = doc.getElementById("doc-toast-layer");
    const tabBtns = [...doc.querySelectorAll(".doc-tab-btn")];
    const tabPanels = {
        pdf: doc.getElementById("tab-pdf"),
        compress: doc.getElementById("tab-compress"),
        ktp: doc.getElementById("tab-ktp"),
        sign: doc.getElementById("tab-sign"),
        pasfoto: doc.getElementById("tab-pasfoto")
    };

    function showToast(text) {
        const node = doc.createElement("div");
        node.className = "doc-toast";
        node.textContent = text;
        toastLayer.appendChild(node);
        setTimeout(() => node.remove(), 3400);
    }

    function activateTab(tabKey) {
        const key = VALID_TABS.has(tabKey) ? tabKey : "pdf";
        for (const btn of tabBtns) {
            const active = btn.dataset.tab === key;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-selected", String(active));
        }
        for (const [k, panel] of Object.entries(tabPanels)) {
            panel.classList.toggle("hidden", k !== key);
        }
        if (window.history?.replaceState) {
            window.history.replaceState(null, "", key === "pdf" ? "/doc" : `/doc?tab=${key}`);
        }
    }

    for (const btn of tabBtns) {
        btn.addEventListener("click", () => activateTab(btn.dataset.tab));
    }

    const pdfState = { items: [], sourceCounter: 0 };
    const pdfDropzone = doc.getElementById("pdf-dropzone");
    const pdfFileInput = doc.getElementById("pdf-file-input");
    const pdfGrid = doc.getElementById("pdf-page-grid");
    const pdfCount = doc.getElementById("pdf-summary-count");
    const pdfBuildBtn = doc.getElementById("pdf-build-btn");
    const pdfClearBtn = doc.getElementById("pdf-clear-btn");
    const pdfPageSize = doc.getElementById("pdf-page-size");
    const pdfRangeInput = doc.getElementById("pdf-range-input");

    function renderPdfGrid() {
        pdfGrid.textContent = "";
        const count = pdfState.items.length;
        pdfCount.textContent = `${count} halaman siap`;
        pdfBuildBtn.disabled = count === 0;
        pdfClearBtn.disabled = count === 0;

        pdfState.items.forEach((item, idx) => {
            const card = doc.createElement("div");
            card.className = "doc-page-card";

            const thumb = doc.createElement("div");
            thumb.className = "doc-page-thumb";
            if (item.thumbUrl) {
                const img = doc.createElement("img");
                img.src = item.thumbUrl;
                img.alt = item.label;
                img.style.transform = `rotate(${item.rotation}deg)`;
                thumb.appendChild(img);
            } else {
                const ph = doc.createElement("span");
                ph.className = "doc-note";
                ph.textContent = `Hal ${idx + 1}`;
                thumb.appendChild(ph);
            }

            const label = doc.createElement("div");
            label.className = "doc-page-label";
            label.textContent = `${idx + 1}. ${item.label}`;

            const btns = doc.createElement("div");
            btns.className = "doc-page-btns";

            const leftBtn = doc.createElement("button");
            leftBtn.type = "button";
            leftBtn.className = "doc-btn mini";
            leftBtn.textContent = "←";
            leftBtn.disabled = idx === 0;
            leftBtn.addEventListener("click", () => {
                [pdfState.items[idx - 1], pdfState.items[idx]] = [pdfState.items[idx], pdfState.items[idx - 1]];
                renderPdfGrid();
            });

            const rightBtn = doc.createElement("button");
            rightBtn.type = "button";
            rightBtn.className = "doc-btn mini";
            rightBtn.textContent = ">";
            rightBtn.disabled = idx === count - 1;
            rightBtn.addEventListener("click", () => {
                [pdfState.items[idx + 1], pdfState.items[idx]] = [pdfState.items[idx], pdfState.items[idx + 1]];
                renderPdfGrid();
            });

            const rotBtn = doc.createElement("button");
            rotBtn.type = "button";
            rotBtn.className = "doc-btn mini";
            rotBtn.textContent = "↻";
            rotBtn.addEventListener("click", () => {
                item.rotation = (item.rotation + 90) % 360;
                renderPdfGrid();
            });

            const delBtn = doc.createElement("button");
            delBtn.type = "button";
            delBtn.className = "doc-btn mini danger";
            delBtn.textContent = "×";
            delBtn.addEventListener("click", () => {
                pdfState.items.splice(idx, 1);
                renderPdfGrid();
            });

            btns.append(leftBtn, rightBtn, rotBtn, delBtn);
            card.append(thumb, label, btns);
            pdfGrid.appendChild(card);
        });
    }

    async function addPdfStudioFiles(fileList) {
        const files = [...(fileList || [])];
        if (files.length === 0) return;
        showToast(`Memuat ${files.length} berkas secara lokal...`);

        for (const file of files) {
            try {
                if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
                    const bytes = new Uint8Array(await file.arrayBuffer());
                    const pageTotal = await getPdfPageCount(bytes);
                    const sourceId = `pdf-${++pdfState.sourceCounter}`;
                    for (let p = 0; p < pageTotal; p++) {
                        let thumbUrl = "";
                        try {
                            thumbUrl = await renderPdfThumbnailUrl(bytes, p + 1, 160);
                        } catch {}
                        pdfState.items.push({
                            kind: "pdf-page",
                            sourceId,
                            pdfBytes: bytes,
                            pageIndex: p,
                            rotation: 0,
                            thumbUrl,
                            label: `${file.name} (Hal ${p + 1})`
                        });
                    }
                } else if (file.type.startsWith("image/")) {
                    const img = await loadImageFromFile(file);
                    const c = doc.createElement("canvas");
                    c.width = img.naturalWidth || img.width;
                    c.height = img.naturalHeight || img.height;
                    const ctx = c.getContext("2d");
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, c.width, c.height);
                    ctx.drawImage(img, 0, 0);
                    const blob = await canvasToBlob(c, "image/jpeg", 0.9);
                    const bytes = new Uint8Array(await blob.arrayBuffer());
                    const thumbUrl = c.toDataURL("image/jpeg", 0.55);
                    pdfState.items.push({
                        kind: "image",
                        bytes,
                        mime: "image/jpeg",
                        rotation: 0,
                        thumbUrl,
                        label: file.name
                    });
                }
            } catch {
                showToast(`Gagal membaca ${file.name}.`);
            }
        }
        renderPdfGrid();
    }

    pdfDropzone.addEventListener("click", () => pdfFileInput.click());
    pdfDropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        pdfDropzone.classList.add("drag-over");
    });
    pdfDropzone.addEventListener("dragleave", () => pdfDropzone.classList.remove("drag-over"));
    pdfDropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        pdfDropzone.classList.remove("drag-over");
        addPdfStudioFiles(e.dataTransfer?.files);
    });
    pdfFileInput.addEventListener("change", () => {
        addPdfStudioFiles(pdfFileInput.files);
        pdfFileInput.value = "";
    });
    pdfClearBtn.addEventListener("click", () => {
        pdfState.items = [];
        pdfRangeInput.value = "";
        renderPdfGrid();
    });
    pdfBuildBtn.addEventListener("click", async () => {
        if (pdfState.items.length === 0) return;
        const indices = parsePageRanges(pdfRangeInput.value, pdfState.items.length);
        const selected = indices.map((i) => pdfState.items[i]).filter(Boolean);
        if (selected.length === 0) {
            showToast("Rentang halaman tidak valid.");
            return;
        }
        pdfBuildBtn.disabled = true;
        try {
            const bytes = await buildMergedPdf(selected, { pageSize: pdfPageSize.value });
            triggerLocalDownload(bytes, sanitizeDocFileName(`meteor-gabungan-${formatIndonesianDate()}`, "pdf"), "application/pdf");
            showToast(`PDF siap (${selected.length} halaman, ${formatDocBytes(bytes.byteLength)})!`);
        } catch {
            showToast("Gagal menyusun PDF. Pastikan file tidak terenkripsi password.");
        } finally {
            pdfBuildBtn.disabled = pdfState.items.length === 0;
        }
    });

    let cmpFile = null;
    const cmpDropzone = doc.getElementById("cmp-dropzone");
    const cmpFileInput = doc.getElementById("cmp-file-input");
    const cmpPresets = [...doc.querySelectorAll("#cmp-presets .doc-chip")];
    const cmpKbInput = doc.getElementById("cmp-kb-input");
    const cmpRunBtn = doc.getElementById("cmp-run-btn");
    const cmpStatus = doc.getElementById("cmp-status");

    function selectCompressFile(file) {
        if (!file) return;
        cmpFile = file;
        cmpRunBtn.disabled = false;
        cmpStatus.className = "doc-stat-banner";
        cmpStatus.textContent = `Berkas dipilih: ${file.name} (${formatDocBytes(file.size)}). Klik Kompres Sekarang.`;
        cmpStatus.classList.remove("hidden");
    }

    cmpDropzone.addEventListener("click", () => cmpFileInput.click());
    cmpDropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        cmpDropzone.classList.add("drag-over");
    });
    cmpDropzone.addEventListener("dragleave", () => cmpDropzone.classList.remove("drag-over"));
    cmpDropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        cmpDropzone.classList.remove("drag-over");
        selectCompressFile(e.dataTransfer?.files?.[0]);
    });
    cmpFileInput.addEventListener("change", () => {
        selectCompressFile(cmpFileInput.files?.[0]);
        cmpFileInput.value = "";
    });
    for (const chip of cmpPresets) {
        chip.addEventListener("click", () => {
            for (const c of cmpPresets) c.classList.toggle("active", c === chip);
            cmpKbInput.value = chip.dataset.kb;
        });
    }
    cmpRunBtn.addEventListener("click", async () => {
        if (!cmpFile) return;
        const targetKb = Math.max(25, Number(cmpKbInput.value) || 200);
        cmpRunBtn.disabled = true;
        cmpStatus.className = "doc-stat-banner";
        cmpStatus.textContent = `Mengompres ${cmpFile.name} menuju <= ${targetKb} KB...`;
        try {
            const isPdf = cmpFile.type === "application/pdf" || cmpFile.name.toLowerCase().endsWith(".pdf");
            if (isPdf) {
                const rawBytes = new Uint8Array(await cmpFile.arrayBuffer());
                const res = await compressPdfToTargetKb(rawBytes, targetKb, (msg) => {
                    cmpStatus.textContent = msg;
                });
                const outName = sanitizeDocFileName(cmpFile.name.replace(/\.pdf$/i, "") + `-${targetKb}kb`, "pdf");
                triggerLocalDownload(res.bytes, outName, "application/pdf");
                cmpStatus.className = `doc-stat-banner${res.hitTarget ? " good" : ""}`;
                cmpStatus.textContent = `${formatSavings(cmpFile.size, res.bytes.byteLength)}${res.hitTarget ? " • Target tercapai ✓" : " • Ukuran terkecil tercapai"}`;
            } else {
                const img = await loadImageFromFile(cmpFile);
                const c = doc.createElement("canvas");
                c.width = img.naturalWidth || img.width;
                c.height = img.naturalHeight || img.height;
                const ctx = c.getContext("2d");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, c.width, c.height);
                ctx.drawImage(img, 0, 0);
                const res = await compressCanvasToTargetBytes(c, targetKb * 1024, "image/jpeg");
                const outName = sanitizeDocFileName(cmpFile.name.replace(/\.[^.]+$/, "") + `-${targetKb}kb`, "jpg");
                triggerLocalDownload(res.blob, outName, "image/jpeg");
                cmpStatus.className = `doc-stat-banner${res.hitTarget ? " good" : ""}`;
                cmpStatus.textContent = `${formatSavings(cmpFile.size, res.blob.size)}${res.hitTarget ? " • Target tercapai ✓" : " • Ukuran terkecil tercapai"}`;
            }
            showToast("Berkas terkompresi berhasil diunduh!");
        } catch {
            cmpStatus.textContent = "Gagal mengompres berkas. Pastikan format PDF/gambar valid.";
        } finally {
            cmpRunBtn.disabled = false;
        }
    });

    const ktpState = { img: null, posX: 0.5, posY: 0.5, dragging: false };
    const ktpCanvas = doc.getElementById("ktp-canvas");
    const ktpPickBtn = doc.getElementById("ktp-pick-btn");
    const ktpFileInput = doc.getElementById("ktp-file-input");
    const ktpDlJpg = doc.getElementById("ktp-dl-jpg");
    const ktpDlPng = doc.getElementById("ktp-dl-png");
    const ktpPresetsWrap = doc.getElementById("ktp-presets");
    const ktpText = doc.getElementById("ktp-text-input");
    const ktpMode = doc.getElementById("ktp-mode-select");
    const ktpColor = doc.getElementById("ktp-color-select");
    const ktpOpacity = doc.getElementById("ktp-opacity");
    const ktpOpacityVal = doc.getElementById("ktp-opacity-val");
    const ktpAngle = doc.getElementById("ktp-angle");
    const ktpAngleVal = doc.getElementById("ktp-angle-val");
    const ktpSize = doc.getElementById("ktp-size");
    const ktpDensity = doc.getElementById("ktp-density");

    const todayStr = formatIndonesianDate();
    ktpText.value = `${KTP_PURPOSE_PRESETS[0].text} • ${todayStr}`;

    for (const preset of KTP_PURPOSE_PRESETS) {
        const chip = doc.createElement("button");
        chip.type = "button";
        chip.className = "doc-chip";
        chip.textContent = preset.label;
        chip.addEventListener("click", () => {
            ktpText.value = `${preset.text} • ${formatIndonesianDate()}`;
            redrawKtp();
        });
        ktpPresetsWrap.appendChild(chip);
    }

    function redrawKtp() {
        ktpOpacityVal.textContent = `${ktpOpacity.value}%`;
        ktpAngleVal.textContent = `${ktpAngle.value}°`;
        if (!ktpState.img) {
            ktpCanvas.width = 560;
            ktpCanvas.height = 350;
            const ctx = ktpCanvas.getContext("2d");
            ctx.fillStyle = "#0b1220";
            ctx.fillRect(0, 0, 560, 350);
            ctx.fillStyle = "#64748b";
            ctx.font = '500 15px "Google Sans", sans-serif';
            ctx.textAlign = "center";
            ctx.fillText("Pilih foto KTP / KK / Dokumen untuk pratinjau langsung", 280, 175);
            return;
        }
        drawWatermarkCanvas(ktpCanvas, ktpState.img, {
            text: ktpText.value,
            mode: ktpMode.value,
            color: ktpColor.value,
            opacity: Number(ktpOpacity.value) / 100,
            angleDeg: Number(ktpAngle.value),
            fontScale: Number(ktpSize.value) / 100,
            density: Number(ktpDensity.value) / 100,
            posX: ktpState.posX,
            posY: ktpState.posY
        });
    }

    ktpPickBtn.addEventListener("click", () => ktpFileInput.click());
    ktpFileInput.addEventListener("change", async () => {
        const file = ktpFileInput.files?.[0];
        if (!file) return;
        try {
            ktpState.img = await loadImageFromFile(file);
            ktpDlJpg.disabled = false;
            ktpDlPng.disabled = false;
            redrawKtp();
        } catch {
            showToast("Gagal membuka foto dokumen.");
        }
        ktpFileInput.value = "";
    });
    for (const ctrl of [ktpText, ktpMode, ktpColor, ktpOpacity, ktpAngle, ktpSize, ktpDensity]) {
        ctrl.addEventListener("input", redrawKtp);
    }
    ktpCanvas.addEventListener("pointerdown", (e) => {
        if (!ktpState.img || ktpMode.value !== "single") return;
        ktpState.dragging = true;
        const r = ktpCanvas.getBoundingClientRect();
        ktpState.posX = (e.clientX - r.left) / Math.max(1, r.width);
        ktpState.posY = (e.clientY - r.top) / Math.max(1, r.height);
        redrawKtp();
    });
    ktpCanvas.addEventListener("pointermove", (e) => {
        if (!ktpState.dragging) return;
        const r = ktpCanvas.getBoundingClientRect();
        ktpState.posX = (e.clientX - r.left) / Math.max(1, r.width);
        ktpState.posY = (e.clientY - r.top) / Math.max(1, r.height);
        redrawKtp();
    });
    window.addEventListener("pointerup", () => {
        ktpState.dragging = false;
    });
    ktpDlJpg.addEventListener("click", async () => {
        if (!ktpState.img) return;
        const blob = await canvasToBlob(ktpCanvas, "image/jpeg", 0.9);
        triggerLocalDownload(blob, sanitizeDocFileName(`ktp-watermark-${formatIndonesianDate()}`, "jpg"), "image/jpeg");
        showToast("Foto ber-watermark (tanpa metadata EXIF) berhasil diunduh!");
    });
    ktpDlPng.addEventListener("click", async () => {
        if (!ktpState.img) return;
        const blob = await canvasToBlob(ktpCanvas, "image/png", 1);
        triggerLocalDownload(blob, sanitizeDocFileName(`ktp-watermark-${formatIndonesianDate()}`, "png"), "image/png");
        showToast("PNG ber-watermark berhasil diunduh!");
    });
    redrawKtp();

    const signState = {
        pdfBytes: null,
        pdfName: "dokumen.pdf",
        pageNum: 1,
        pageCount: 0,
        pdfWidth: 595,
        pdfHeight: 842,
        renderWidth: 595,
        renderHeight: 842,
        sigBytes: null,
        sigDataUrl: "",
        sigPhotoImg: null,
        box: { x: 60, y: 120, w: 160, h: 64 }
    };

    const signPad = new SignaturePadController(doc.getElementById("sign-pad-canvas"));
    const signInkColor = doc.getElementById("sign-ink-color");
    const signUndoBtn = doc.getElementById("sign-undo-btn");
    const signClearBtn = doc.getElementById("sign-clear-btn");
    const signUseDrawBtn = doc.getElementById("sign-use-draw-btn");
    const signSrcDraw = doc.getElementById("sign-src-draw");
    const signSrcPhoto = doc.getElementById("sign-src-photo");
    const signDrawBox = doc.getElementById("sign-draw-box");
    const signPhotoBox = doc.getElementById("sign-photo-box");
    const signPickPhoto = doc.getElementById("sign-pick-photo");
    const signPhotoInput = doc.getElementById("sign-photo-input");
    const signThresh = doc.getElementById("sign-thresh");
    const signThreshVal = doc.getElementById("sign-thresh-val");
    const signCaptionInput = doc.getElementById("sign-caption-input");
    const signDlPngBtn = doc.getElementById("sign-dl-png-btn");
    const signPickPdf = doc.getElementById("sign-pick-pdf");
    const signPdfInput = doc.getElementById("sign-pdf-input");
    const signPdfStage = doc.getElementById("sign-pdf-stage");
    const signPdfCanvas = doc.getElementById("sign-pdf-canvas");
    const signPdfEmpty = doc.getElementById("sign-pdf-empty");
    const signOverlay = doc.getElementById("sign-overlay");
    const signOverlayImg = doc.getElementById("sign-overlay-img");
    const signResizeHandle = doc.getElementById("sign-resize-handle");
    const signPrevPage = doc.getElementById("sign-prev-page");
    const signNextPage = doc.getElementById("sign-next-page");
    const signPageInfo = doc.getElementById("sign-page-info");
    const signExportBtn = doc.getElementById("sign-export-btn");

    function updateSignOverlayDom() {
        if (!signState.sigDataUrl || !signState.pdfBytes) {
            signOverlay.classList.add("hidden");
            signExportBtn.disabled = true;
            return;
        }
        const rect = signPdfCanvas.getBoundingClientRect();
        const maxW = Math.max(120, rect.width || signState.renderWidth);
        const maxH = Math.max(120, rect.height || signState.renderHeight);
        signState.box.w = Math.max(40, Math.min(maxW * 0.85, signState.box.w));
        signState.box.h = Math.max(24, Math.min(maxH * 0.6, signState.box.h));
        signState.box.x = Math.max(0, Math.min(maxW - signState.box.w, signState.box.x));
        signState.box.y = Math.max(0, Math.min(maxH - signState.box.h, signState.box.y));

        signOverlayImg.src = signState.sigDataUrl;
        signOverlay.style.left = `${signState.box.x}px`;
        signOverlay.style.top = `${signState.box.y}px`;
        signOverlay.style.width = `${signState.box.w}px`;
        signOverlay.style.height = `${signState.box.h}px`;
        signOverlay.classList.remove("hidden");
        signExportBtn.disabled = false;
    }

    function applySignatureAsset(asset) {
        if (!asset) return;
        signState.sigBytes = asset.bytes;
        signState.sigDataUrl = asset.dataUrl;
        const aspect = asset.width / Math.max(1, asset.height);
        signState.box.w = 150;
        signState.box.h = Math.max(36, Math.round(150 / Math.max(0.5, aspect)));
        signDlPngBtn.disabled = false;
        updateSignOverlayDom();
    }

    async function renderSignPdfPage() {
        if (!signState.pdfBytes) return;
        const info = await renderPdfPageToCanvas(signState.pdfBytes, signState.pageNum, signPdfCanvas, 1.2);
        signState.pageCount = info.pageCount;
        signState.pdfWidth = info.pdfWidth;
        signState.pdfHeight = info.pdfHeight;
        signState.renderWidth = info.renderWidth;
        signState.renderHeight = info.renderHeight;
        signPdfStage.classList.remove("hidden");
        signPdfEmpty.classList.add("hidden");
        signPageInfo.textContent = `Hal ${signState.pageNum} / ${signState.pageCount}`;
        signPrevPage.disabled = signState.pageNum <= 1;
        signNextPage.disabled = signState.pageNum >= signState.pageCount;
        updateSignOverlayDom();
    }

    signSrcDraw.addEventListener("click", () => {
        signSrcDraw.classList.add("active");
        signSrcPhoto.classList.remove("active");
        signDrawBox.classList.remove("hidden");
        signPhotoBox.classList.add("hidden");
    });
    signSrcPhoto.addEventListener("click", () => {
        signSrcPhoto.classList.add("active");
        signSrcDraw.classList.remove("active");
        signPhotoBox.classList.remove("hidden");
        signDrawBox.classList.add("hidden");
    });
    signInkColor.addEventListener("change", () => signPad.setColor(signInkColor.value));
    signUndoBtn.addEventListener("click", () => signPad.undo());
    signClearBtn.addEventListener("click", () => signPad.clear());
    signUseDrawBtn.addEventListener("click", async () => {
        if (!signPad.hasInk()) {
            showToast("Gambar tanda tangan Anda dulu di kotak putih.");
            return;
        }
        const asset = await signPad.toTrimmedPngBytes();
        applySignatureAsset(asset);
        showToast("Tanda tangan siap digeser di atas halaman PDF!");
    });
    signPickPhoto.addEventListener("click", () => signPhotoInput.click());
    async function refreshSignPhoto() {
        if (!signState.sigPhotoImg) return;
        signThreshVal.textContent = signThresh.value;
        const asset = await extractSignatureFromPhoto(signState.sigPhotoImg, Number(signThresh.value), signInkColor.value);
        applySignatureAsset(asset);
    }
    signPhotoInput.addEventListener("change", async () => {
        const file = signPhotoInput.files?.[0];
        if (!file) return;
        try {
            signState.sigPhotoImg = await loadImageFromFile(file);
            await refreshSignPhoto();
            showToast("Latar kertas putih dihapus otomatis jadi PNG transparan!");
        } catch {
            showToast("Gagal memproses foto tanda tangan.");
        }
        signPhotoInput.value = "";
    });
    signThresh.addEventListener("input", refreshSignPhoto);
    signDlPngBtn.addEventListener("click", () => {
        if (!signState.sigBytes) return;
        triggerLocalDownload(signState.sigBytes, sanitizeDocFileName(`ttd-transparan-${formatIndonesianDate()}`, "png"), "image/png");
    });

    signPickPdf.addEventListener("click", () => signPdfInput.click());
    signPdfInput.addEventListener("change", async () => {
        const file = signPdfInput.files?.[0];
        if (!file) return;
        try {
            signState.pdfBytes = new Uint8Array(await file.arrayBuffer());
            signState.pdfName = file.name;
            signState.pageNum = 1;
            await renderSignPdfPage();
        } catch {
            showToast("Gagal memuat PDF.");
        }
        signPdfInput.value = "";
    });
    signPrevPage.addEventListener("click", () => {
        if (signState.pageNum > 1) {
            signState.pageNum--;
            renderSignPdfPage();
        }
    });
    signNextPage.addEventListener("click", () => {
        if (signState.pageNum < signState.pageCount) {
            signState.pageNum++;
            renderSignPdfPage();
        }
    });

    let dragMode = "";
    let dragStart = { x: 0, y: 0, bx: 0, by: 0, bw: 0, bh: 0 };
    signOverlay.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        dragMode = e.target === signResizeHandle ? "resize" : "move";
        dragStart = {
            x: e.clientX,
            y: e.clientY,
            bx: signState.box.x,
            by: signState.box.y,
            bw: signState.box.w,
            bh: signState.box.h
        };
    });
    window.addEventListener("pointermove", (e) => {
        if (!dragMode) return;
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        if (dragMode === "move") {
            signState.box.x = dragStart.bx + dx;
            signState.box.y = dragStart.by + dy;
        } else {
            const ratio = dragStart.bw / Math.max(1, dragStart.bh);
            const nextW = Math.max(44, dragStart.bw + dx);
            signState.box.w = nextW;
            signState.box.h = Math.max(24, Math.round(nextW / ratio));
        }
        updateSignOverlayDom();
    });
    window.addEventListener("pointerup", () => {
        dragMode = "";
    });

    const nudge = (dx, dy) => {
        signState.box.x += dx;
        signState.box.y += dy;
        updateSignOverlayDom();
    };
    doc.getElementById("sign-nudge-left").addEventListener("click", () => nudge(-8, 0));
    doc.getElementById("sign-nudge-right").addEventListener("click", () => nudge(8, 0));
    doc.getElementById("sign-nudge-up").addEventListener("click", () => nudge(0, -8));
    doc.getElementById("sign-nudge-down").addEventListener("click", () => nudge(0, 8));

    signExportBtn.addEventListener("click", async () => {
        if (!signState.pdfBytes || !signState.sigBytes) return;
        signExportBtn.disabled = true;
        try {
            const rect = signPdfCanvas.getBoundingClientRect();
            const coords = mapCanvasToPdfCoords({
                x: signState.box.x,
                y: signState.box.y,
                width: signState.box.w,
                height: signState.box.h,
                canvasWidth: rect.width || signState.renderWidth,
                canvasHeight: rect.height || signState.renderHeight,
                pdfWidth: signState.pdfWidth,
                pdfHeight: signState.pdfHeight
            });
            const outBytes = await stampSignatureOnPdf(signState.pdfBytes, {
                pageIndex: signState.pageNum - 1,
                pngBytes: signState.sigBytes,
                ...coords,
                captionText: signCaptionInput.value
            });
            const outName = sanitizeDocFileName(signState.pdfName.replace(/\.pdf$/i, "") + "-ttd", "pdf");
            triggerLocalDownload(outBytes, outName, "application/pdf");
            showToast("PDF bertanda tangan berhasil diunduh!");
        } catch {
            showToast("Gagal menempelkan tanda tangan ke PDF.");
        } finally {
            signExportBtn.disabled = false;
        }
    });

    const pfState = { img: null, presetKey: "3x4", bgMode: "original" };
    const pfCanvas = doc.getElementById("pf-canvas");
    const pfDimInfo = doc.getElementById("pf-dim-info");
    const pfPickBtn = doc.getElementById("pf-pick-btn");
    const pfFileInput = doc.getElementById("pf-file-input");
    const pfDlSingle = doc.getElementById("pf-dl-single");
    const pfDl4r = doc.getElementById("pf-dl-4r");
    const pfDlA4 = doc.getElementById("pf-dl-a4");
    const pfSizeChips = [...doc.querySelectorAll("#pf-size-chips .doc-chip")];
    const pfBgChips = [...doc.querySelectorAll("#pf-bg-chips .doc-chip")];
    const pfZoom = doc.getElementById("pf-zoom");
    const pfTol = doc.getElementById("pf-tol");
    const pfOx = doc.getElementById("pf-ox");
    const pfOy = doc.getElementById("pf-oy");
    const pfBright = doc.getElementById("pf-bright");
    const pfContrast = doc.getElementById("pf-contrast");

    function getPasFotoOpts(showGuide) {
        return {
            presetKey: pfState.presetKey,
            bgMode: pfState.bgMode,
            zoom: Number(pfZoom.value) / 100,
            bgTolerance: Number(pfTol.value),
            offsetX: Number(pfOx.value) / 100,
            offsetY: Number(pfOy.value) / 100,
            brightness: Number(pfBright.value),
            contrast: Number(pfContrast.value),
            showGuide
        };
    }

    function redrawPasFoto() {
        const preset = PAS_FOTO_PRESETS[pfState.presetKey] || PAS_FOTO_PRESETS["3x4"];
        pfDimInfo.textContent = `${preset.label} (${preset.width} x ${preset.height} px)`;
        renderPasFotoCanvas(pfCanvas, pfState.img, getPasFotoOpts(true));
    }

    pfPickBtn.addEventListener("click", () => pfFileInput.click());
    pfFileInput.addEventListener("change", async () => {
        const file = pfFileInput.files?.[0];
        if (!file) return;
        try {
            pfState.img = await loadImageFromFile(file);
            pfDlSingle.disabled = false;
            pfDl4r.disabled = false;
            pfDlA4.disabled = false;
            redrawPasFoto();
        } catch {
            showToast("Gagal membuka foto.");
        }
        pfFileInput.value = "";
    });
    for (const chip of pfSizeChips) {
        chip.addEventListener("click", () => {
            for (const c of pfSizeChips) c.classList.toggle("active", c === chip);
            pfState.presetKey = chip.dataset.size;
            redrawPasFoto();
        });
    }
    for (const chip of pfBgChips) {
        chip.addEventListener("click", () => {
            for (const c of pfBgChips) c.classList.toggle("active", c === chip);
            pfState.bgMode = chip.dataset.bg;
            redrawPasFoto();
        });
    }
    for (const ctrl of [pfZoom, pfTol, pfOx, pfOy, pfBright, pfContrast]) {
        ctrl.addEventListener("input", redrawPasFoto);
    }

    function renderCleanPasFotoCanvas() {
        const clean = doc.createElement("canvas");
        renderPasFotoCanvas(clean, pfState.img, getPasFotoOpts(false));
        return clean;
    }

    pfDlSingle.addEventListener("click", async () => {
        if (!pfState.img) return;
        const clean = renderCleanPasFotoCanvas();
        const res = await compressCanvasToTargetBytes(clean, 195 * 1024, "image/jpeg");
        triggerLocalDownload(res.blob, sanitizeDocFileName(`pasfoto-${pfState.presetKey}`, "jpg"), "image/jpeg");
        showToast(`Pas foto ${pfState.presetKey} (${formatDocBytes(res.blob.size)}) berhasil diunduh!`);
    });

    const downloadSheet = async (sheetKey) => {
        if (!pfState.img) return;
        const clean = renderCleanPasFotoCanvas();
        const { canvas, count } = buildPrintSheetCanvas(clean, sheetKey);
        const blob = await canvasToBlob(canvas, "image/jpeg", 0.94);
        triggerLocalDownload(blob, sanitizeDocFileName(`lembar-${sheetKey}-pasfoto-${pfState.presetKey}`, "jpg"), "image/jpeg");
        showToast(`Lembar cetak ${sheetKey} (${count} foto ${pfState.presetKey}) siap dicetak!`);
    };
    pfDl4r.addEventListener("click", () => downloadSheet("4R"));
    pfDlA4.addEventListener("click", () => downloadSheet("A4"));
    redrawPasFoto();

    const params = new URLSearchParams(window.location.search || "");
    const initialTab = params.get("tab");
    if (initialTab && VALID_TABS.has(initialTab)) {
        activateTab(initialTab);
    }

    if (params.get("handoff") === "studio") {
        consumeStudioHandoff("studio-latest").then(async (handoff) => {
            if (!handoff?.items?.length) return;
            const target = handoff.targetTab || initialTab;
            if (target === "pasfoto") {
                try {
                    pfState.img = await loadImageFromFile(handoff.items[0].blob);
                    pfDlSingle.disabled = false;
                    pfDl4r.disabled = false;
                    pfDlA4.disabled = false;
                    redrawPasFoto();
                    showToast("Foto dari Meteor Studio siap diatur menjadi Pas Foto!");
                } catch {}
            } else if (target === "pdf") {
                const files = handoff.items.map((it) => {
                    try {
                        return new globalThis.File([it.blob], it.name || "studio.jpg", { type: it.mime || "image/jpeg" });
                    } catch {
                        return Object.assign(it.blob, { name: it.name || "studio.jpg" });
                    }
                });
                await addPdfStudioFiles(files);
                showToast(`${files.length} foto dari Meteor Studio dimuat ke PDF Studio!`);
            }
        }).catch(() => {});
    }

    scheduleDocPrewarm(prewarmDocEngine);

    return { activateTab };
}

async function prewarmDocEngine() {
    try {
        const pdf = await import("./doc-pdf.js");
        const lib = await pdf.getPdfLib();
        const probe = await lib.PDFDocument.create();
        probe.addPage([120, 160]);
        const bytes = new Uint8Array(await probe.save());
        const canvas = document.createElement("canvas");
        await pdf.renderPdfPageToCanvas(bytes, 1, canvas, 0.5);
    } catch {}
}

function scheduleDocPrewarm(run) {
    if (typeof window === "undefined") return;
    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(run, { timeout: 2500 });
    } else {
        setTimeout(run, 900);
    }
}

if (typeof document !== "undefined" && document.getElementById("doc-app")) {
    createDocApp(document);
}
