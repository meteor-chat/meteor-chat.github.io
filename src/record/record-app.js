import { mountMeteorShell } from "../core/meteor-shell.js";
import { pickSupportedMimeType, patchWebmDuration, formatRecordTime, formatFileSize } from "./record-webm-fix.js";
import { RecordAudioMixer } from "./record-audio.js";
import { RecordCompositor } from "./record-compositor.js";
import { RecordStorage } from "./record-storage.js";
import { RecordPipHud } from "./record-pip.js";
import { clampTrimRange, buildExportFilename, triggerDownload, captureFramePng, exportTrimmedBlob } from "./record-editor.js";

function stopStreamTracks(stream) {
    if (!stream) return;
    for (const t of stream.getTracks()) {
        try {
            t.stop();
        } catch {}
    }
}

export function createRecordApp(doc = document) {
    const audioMixer = new RecordAudioMixer();
    const compositor = new RecordCompositor(doc);
    const storage = new RecordStorage();
    const floatingHud = doc.getElementById("rec-floating-hud");
    const pipHud = new RecordPipHud(doc, floatingHud);

    const el = {
        recoveryBanner: doc.getElementById("rec-recovery-banner"),
        recoveryText: doc.getElementById("rec-recovery-text"),
        recoverBtn: doc.getElementById("rec-recover-btn"),
        discardBtn: doc.getElementById("rec-discard-btn"),
        codecPill: doc.getElementById("rec-codec-pill"),
        pipPill: doc.getElementById("rec-pip-pill"),
        studioView: doc.getElementById("rec-studio-view"),
        reviewView: doc.getElementById("rec-review-view"),
        liveVideo: doc.getElementById("rec-live-video"),
        liveCanvas: doc.getElementById("rec-live-canvas"),
        stageIdle: doc.getElementById("rec-stage-idle"),
        idleTitle: doc.getElementById("rec-idle-title"),
        idleDesc: doc.getElementById("rec-idle-desc"),
        liveBadge: doc.getElementById("rec-live-badge"),
        liveDot: doc.getElementById("rec-live-dot"),
        liveTime: doc.getElementById("rec-live-time"),
        liveSize: doc.getElementById("rec-live-size"),
        countdownOverlay: doc.getElementById("rec-countdown-overlay"),
        countdownNum: doc.getElementById("rec-countdown-num"),
        hidePreview: doc.getElementById("rec-hide-preview"),
        liveControls: doc.getElementById("rec-live-controls"),
        pauseBtn: doc.getElementById("rec-pause-btn"),
        muteBtn: doc.getElementById("rec-mute-btn"),
        pipBtn: doc.getElementById("rec-pip-btn"),
        stopBtn: doc.getElementById("rec-stop-btn"),
        micToggle: doc.getElementById("rec-mic-toggle"),
        micGain: doc.getElementById("rec-mic-gain"),
        micSelect: doc.getElementById("rec-mic-select"),
        micMeter: doc.getElementById("rec-mic-meter"),
        sysToggle: doc.getElementById("rec-sys-toggle"),
        sysGain: doc.getElementById("rec-sys-gain"),
        sysMeter: doc.getElementById("rec-sys-meter"),
        camPanel: doc.getElementById("rec-cam-panel"),
        camSelect: doc.getElementById("rec-cam-select"),
        camMirror: doc.getElementById("rec-cam-mirror"),
        formatSelect: doc.getElementById("rec-format-select"),
        fpsSelect: doc.getElementById("rec-fps-select"),
        countdownSelect: doc.getElementById("rec-countdown-select"),
        startBtn: doc.getElementById("rec-start-btn"),
        reviewMeta: doc.getElementById("rec-review-meta"),
        reviewVideo: doc.getElementById("rec-review-video"),
        trimStart: doc.getElementById("rec-trim-start"),
        trimEnd: doc.getElementById("rec-trim-end"),
        trimStartLabel: doc.getElementById("rec-trim-start-label"),
        trimEndLabel: doc.getElementById("rec-trim-end-label"),
        previewTrimBtn: doc.getElementById("rec-preview-trim-btn"),
        exportProgressWrap: doc.getElementById("rec-export-progress-wrap"),
        exportProgressBar: doc.getElementById("rec-export-progress-bar"),
        downloadBtn: doc.getElementById("rec-download-btn"),
        snapshotBtn: doc.getElementById("rec-snapshot-btn"),
        newBtn: doc.getElementById("rec-new-btn"),
        hudDot: doc.getElementById("rec-hud-dot"),
        hudTime: doc.getElementById("rec-hud-time"),
        hudPause: doc.getElementById("rec-hud-pause"),
        hudMute: doc.getElementById("rec-hud-mute"),
        hudStop: doc.getElementById("rec-hud-stop"),
        toast: doc.getElementById("rec-toast")
    };

    const state = {
        mode: "screen",
        micEnabled: true,
        sysEnabled: true,
        micMuted: false,
        backdrop: "none",
        corner: "br",
        camShape: "circle",
        camSize: "m",
        mirrorCam: true,
        recording: false,
        paused: false,
        countdownCancelled: false,
        sessionId: "",
        chosenFormat: pickSupportedMimeType("auto"),
        recorder: null,
        screenStream: null,
        camStream: null,
        mixedStream: null,
        chunkIndex: 0,
        totalBytes: 0,
        pendingWrites: [],
        activeStartMs: 0,
        accumulatedMs: 0,
        meterTimer: null,
        toastTimer: null,
        recoveredMeta: null,
        reviewBlob: null,
        reviewUrl: "",
        reviewDurationSec: 0,
        reviewExt: "webm",
        reviewMime: "video/webm"
    };

    function showToast(message) {
        if (!el.toast) return;
        clearTimeout(state.toastTimer);
        el.toast.textContent = message;
        el.toast.classList.remove("hidden");
        state.toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 3400);
    }

    function updateCodecPill() {
        state.chosenFormat = pickSupportedMimeType(el.formatSelect?.value || "auto");
        if (el.codecPill) el.codecPill.textContent = state.chosenFormat.label;
    }

    function currentElapsedMs() {
        if (!state.recording) return state.accumulatedMs;
        if (state.paused) return state.accumulatedMs;
        return state.accumulatedMs + Math.max(0, Date.now() - state.activeStartMs);
    }

    function syncLiveHud() {
        const ms = currentElapsedMs();
        const text = formatRecordTime(ms);
        if (el.liveTime) el.liveTime.textContent = text;
        if (el.liveSize) el.liveSize.textContent = formatFileSize(state.totalBytes);
        if (el.hudTime) el.hudTime.textContent = text;
        if (el.liveDot) el.liveDot.classList.toggle("paused", state.paused);
        if (el.hudDot) el.hudDot.classList.toggle("paused", state.paused);
        if (el.pauseBtn) el.pauseBtn.textContent = state.paused ? "Lanjut" : "Jeda";
        if (el.hudPause) el.hudPause.textContent = state.paused ? "Lanjut" : "Jeda";
        if (el.muteBtn) el.muteBtn.textContent = state.micMuted ? "Unmute Mic" : "Mute Mic";
        if (el.hudMute) el.hudMute.textContent = state.micMuted ? "Unmute" : "Mute";
        pipHud.update({ elapsedMs: ms, paused: state.paused, micMuted: state.micMuted });
    }

    function setActiveButtons(selector, attr, value) {
        for (const btn of doc.querySelectorAll(selector)) {
            const match = btn.getAttribute(attr) === value;
            btn.classList.toggle("active", match);
            btn.setAttribute("aria-pressed", String(match));
        }
    }

    function syncStagePreview(videoStream, canvas) {
        const hidden = Boolean(el.hidePreview?.checked);
        el.liveVideo?.classList.add("hidden");
        el.liveCanvas?.classList.add("hidden");
        if (canvas && !hidden && el.liveCanvas) {
            el.liveCanvas.width = canvas.width;
            el.liveCanvas.height = canvas.height;
            el.liveCanvas.classList.remove("hidden");
            el.stageIdle?.classList.add("hidden");
            return;
        }
        if (videoStream && !hidden && el.liveVideo) {
            el.liveVideo.srcObject = videoStream;
            el.liveVideo.play?.().catch(() => {});
            el.liveVideo.classList.remove("hidden");
            el.stageIdle?.classList.add("hidden");
            return;
        }
        el.stageIdle?.classList.remove("hidden");
    }

    function syncIdleCopy() {
        const titles = {
            screen: "Siap merekam layar & suara",
            "screen-cam": "Siap merekam layar + kamera bubble",
            cam: "Siap merekam kamera wajah"
        };
        if (el.idleTitle) el.idleTitle.textContent = titles[state.mode] || titles.screen;
        el.camPanel?.classList.toggle("hidden", state.mode === "screen");
    }

    async function refreshDevices() {
        if (!navigator?.mediaDevices?.enumerateDevices) return;
        try {
            const list = await navigator.mediaDevices.enumerateDevices();
            const fill = (select, devs, fallback) => {
                if (!select) return;
                const prev = select.value;
                select.textContent = "";
                const defOpt = doc.createElement("option");
                defOpt.value = "";
                defOpt.textContent = fallback;
                select.appendChild(defOpt);
                devs.forEach((d, idx) => {
                    const opt = doc.createElement("option");
                    opt.value = d.deviceId;
                    opt.textContent = d.label || `${fallback} ${idx + 1}`;
                    if (d.deviceId === prev) opt.selected = true;
                    select.appendChild(opt);
                });
            };
            fill(el.micSelect, list.filter((d) => d.kind === "audioinput"), "Mikrofon Default");
            fill(el.camSelect, list.filter((d) => d.kind === "videoinput"), "Kamera Default");
        } catch {}
    }

    async function runCountdown(seconds) {
        const count = Math.max(0, Number(seconds) || 0);
        if (count <= 0) return true;
        state.countdownCancelled = false;
        el.countdownOverlay?.classList.remove("hidden");
        for (let s = count; s >= 1; s--) {
            if (state.countdownCancelled) {
                el.countdownOverlay?.classList.add("hidden");
                return false;
            }
            if (el.countdownNum) el.countdownNum.textContent = String(s);
            await new Promise((r) => setTimeout(r, 1000));
        }
        el.countdownOverlay?.classList.add("hidden");
        return !state.countdownCancelled;
    }

    async function acquireMediaStreams() {
        const fps = Number(el.fpsSelect?.value) || 30;
        let screenStream = null;
        let camStream = null;

        if (state.mode !== "cam") {
            if (!navigator?.mediaDevices?.getDisplayMedia) {
                throw new Error("Browser ini belum mendukung perekaman layar.");
            }
            screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: { frameRate: { ideal: fps } },
                audio: state.sysEnabled ? { suppressLocalAudioPlayback: false } : false,
                systemAudio: state.sysEnabled ? "include" : "exclude",
                selfBrowserSurface: "exclude",
                surfaceSwitching: "include"
            });
        }

        const needCam = state.mode === "screen-cam" || state.mode === "cam";
        if (needCam || state.micEnabled) {
            const audioConstraints = state.micEnabled
                ? {
                    deviceId: el.micSelect?.value ? { exact: el.micSelect.value } : undefined,
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
                : false;
            const videoConstraints = needCam
                ? {
                    deviceId: el.camSelect?.value ? { exact: el.camSelect.value } : undefined,
                    width: { ideal: 1280 },
                    height: { ideal: 720 },
                    frameRate: { ideal: fps }
                }
                : false;
            try {
                camStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: videoConstraints });
            } catch (err) {
                if (state.mode === "cam") {
                    stopStreamTracks(screenStream);
                    throw err;
                }
                showToast("Kamera atau mikrofon tidak aktif. Rekaman berlanjut tanpa perangkat tersebut.");
            }
        }
        return { screenStream, camStream };
    }

    function openReviewStudio(blob, durationMs, ext, mimeType) {
        if (state.reviewUrl && typeof URL.revokeObjectURL === "function") {
            URL.revokeObjectURL(state.reviewUrl);
        }
        state.reviewBlob = blob;
        state.reviewExt = ext || (String(blob.type).includes("mp4") ? "mp4" : "webm");
        state.reviewMime = mimeType || blob.type || "video/webm";
        state.reviewDurationSec = Math.max(0.5, (Number(durationMs) || 0) / 1000);
        state.reviewUrl = typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : "";

        el.studioView?.classList.add("hidden");
        el.reviewView?.classList.remove("hidden");
        if (el.reviewMeta) {
            el.reviewMeta.textContent = `${formatRecordTime(durationMs)} • ${formatFileSize(blob.size)} • ${state.reviewExt.toUpperCase()}`;
        }
        if (el.reviewVideo) {
            el.reviewVideo.src = state.reviewUrl;
            el.reviewVideo.playbackRate = 1;
            el.reviewVideo.onloadedmetadata = () => {
                if (Number.isFinite(el.reviewVideo.duration) && el.reviewVideo.duration > 0.2) {
                    state.reviewDurationSec = el.reviewVideo.duration;
                }
                syncTrimSliders(0, state.reviewDurationSec);
            };
        }
        syncTrimSliders(0, state.reviewDurationSec);
    }

    function syncTrimSliders(startSec, endSec) {
        const dur = Math.max(0.5, state.reviewDurationSec);
        const clamped = clampTrimRange(startSec, endSec, dur);
        if (el.trimStart) {
            el.trimStart.max = String(dur);
            el.trimStart.value = String(clamped.start);
        }
        if (el.trimEnd) {
            el.trimEnd.max = String(dur);
            el.trimEnd.value = String(clamped.end);
        }
        if (el.trimStartLabel) el.trimStartLabel.textContent = formatRecordTime(clamped.start * 1000);
        if (el.trimEndLabel) el.trimEndLabel.textContent = formatRecordTime(clamped.end * 1000);
    }

    function togglePause() {
        if (!state.recording || !state.recorder) return;
        if (state.paused) {
            state.recorder.resume?.();
            state.paused = false;
            state.activeStartMs = Date.now();
        } else {
            state.accumulatedMs = currentElapsedMs();
            state.recorder.pause?.();
            state.paused = true;
        }
        syncLiveHud();
    }

    function toggleMicMute() {
        state.micMuted = !state.micMuted;
        audioMixer.setMicMuted(state.micMuted);
        syncLiveHud();
    }

    async function stopRecording() {
        if (!state.recording) return;
        state.accumulatedMs = currentElapsedMs();
        state.recording = false;
        state.paused = false;
        clearInterval(state.meterTimer);
        state.meterTimer = null;

        const rec = state.recorder;
        const stopDone = rec && rec.state !== "inactive"
            ? new Promise((resolve) => {
                rec.addEventListener("stop", resolve, { once: true });
                try {
                    rec.stop();
                } catch {
                    resolve();
                }
            })
            : Promise.resolve();

        await stopDone;
        await Promise.all(state.pendingWrites);
        state.pendingWrites = [];

        compositor.stop();
        audioMixer.dispose();
        stopStreamTracks(state.screenStream);
        stopStreamTracks(state.camStream);
        stopStreamTracks(state.mixedStream);
        state.screenStream = null;
        state.camStream = null;
        state.mixedStream = null;
        state.recorder = null;

        pipHud.close();
        el.liveBadge?.classList.add("hidden");
        el.liveControls?.classList.add("hidden");
        el.startBtn.disabled = false;
        if (el.liveVideo) el.liveVideo.srcObject = null;
        syncStagePreview(null, null);

        const durationMs = Math.max(500, state.accumulatedMs);
        await storage.finalizeSession(state.sessionId, durationMs);
        const assembled = await storage.assembleSessionBlob(state.sessionId);
        const fixedBlob = await patchWebmDuration(assembled.blob, durationMs);
        openReviewStudio(fixedBlob, durationMs, state.chosenFormat.ext, state.chosenFormat.mimeType);
    }

    async function startRecording() {
        if (state.recording) return;
        updateCodecPill();
        audioMixer.ensureContext();
        el.startBtn.disabled = true;

        let streams;
        try {
            streams = await acquireMediaStreams();
        } catch (err) {
            el.startBtn.disabled = false;
            if (err?.name !== "NotAllowedError") {
                showToast(err?.message || "Gagal mengakses layar atau kamera.");
            }
            return;
        }

        const proceed = await runCountdown(el.countdownSelect?.value || 3);
        if (!proceed) {
            stopStreamTracks(streams.screenStream);
            stopStreamTracks(streams.camStream);
            el.startBtn.disabled = false;
            showToast("Perekaman dibatalkan.");
            return;
        }

        state.screenStream = streams.screenStream;
        state.camStream = streams.camStream;
        state.micMuted = false;
        audioMixer.setMicMuted(false);

        const micAttached = state.micEnabled ? audioMixer.attachMic(streams.camStream, (Number(el.micGain?.value) || 100) / 100) : false;
        const sysAttached = state.sysEnabled ? audioMixer.attachSystem(streams.screenStream, (Number(el.sysGain?.value) || 100) / 100) : false;
        if (state.sysEnabled && state.mode !== "cam" && !sysAttached) {
            showToast("Audio sistem tidak dipilih di dialog browser. Merekam tanpa audio sistem.");
        }

        const fps = Number(el.fpsSelect?.value) || 30;
        const composed = compositor.start({
            screenStream: streams.screenStream,
            camStream: streams.camStream,
            config: {
                mode: state.mode,
                fps,
                backdrop: state.backdrop,
                corner: state.corner,
                camShape: state.camShape,
                camSize: state.camSize,
                mirrorCam: state.mirrorCam
            }
        });

        const outputTracks = [];
        if (composed.videoTrack) outputTracks.push(composed.videoTrack);
        const mixedAudio = audioMixer.getMixedTrack();
        if (mixedAudio) outputTracks.push(mixedAudio);
        if (outputTracks.length === 0) {
            stopStreamTracks(streams.screenStream);
            stopStreamTracks(streams.camStream);
            el.startBtn.disabled = false;
            showToast("Tidak ada sumber video yang aktif.");
            return;
        }

        const mixedStream = new MediaStream(outputTracks);
        state.mixedStream = mixedStream;

        const Recorder = globalThis.MediaRecorder;
        if (!Recorder) {
            stopStreamTracks(streams.screenStream);
            stopStreamTracks(streams.camStream);
            el.startBtn.disabled = false;
            showToast("Browser ini belum mendukung MediaRecorder.");
            return;
        }

        const sessionId = `rec-${Date.now().toString(36)}`;
        state.sessionId = sessionId;
        state.chunkIndex = 0;
        state.totalBytes = 0;
        state.pendingWrites = [];
        await storage.clearOtherSessions(sessionId);
        await storage.startSession({ id: sessionId, mimeType: state.chosenFormat.mimeType, ext: state.chosenFormat.ext });
        el.recoveryBanner?.classList.add("hidden");

        let recorder;
        try {
            recorder = new Recorder(mixedStream, {
                mimeType: state.chosenFormat.mimeType,
                videoBitsPerSecond: fps >= 60 ? 7500000 : 4800000,
                audioBitsPerSecond: micAttached || sysAttached ? 128000 : undefined
            });
        } catch {
            recorder = new Recorder(mixedStream);
        }
        state.recorder = recorder;
        recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
                const idx = state.chunkIndex++;
                state.totalBytes += ev.data.size;
                const p = storage.appendChunk(sessionId, idx, ev.data, currentElapsedMs());
                state.pendingWrites.push(p);
            }
        };

        const primaryTrack = streams.screenStream?.getVideoTracks?.()[0] || streams.camStream?.getVideoTracks?.()[0];
        primaryTrack?.addEventListener("ended", () => {
            stopRecording();
        }, { once: true });

        state.recording = true;
        state.paused = false;
        state.accumulatedMs = 0;
        state.activeStartMs = Date.now();
        recorder.start(2000);

        el.liveBadge?.classList.remove("hidden");
        el.liveControls?.classList.remove("hidden");
        syncStagePreview(mixedStream, composed.canvas);
        syncLiveHud();

        state.meterTimer = setInterval(() => {
            syncLiveHud();
            const levels = audioMixer.getLevels();
            if (el.micMeter) el.micMeter.style.width = `${Math.round(levels.mic * 100)}%`;
            if (el.sysMeter) el.sysMeter.style.width = `${Math.round(levels.system * 100)}%`;
            if (composed.canvas && el.liveCanvas && !el.hidePreview?.checked) {
                const previewCtx = el.liveCanvas.getContext("2d");
                previewCtx?.drawImage(composed.canvas, 0, 0, el.liveCanvas.width, el.liveCanvas.height);
            }
        }, 120);

        if (pipHud.isSupported()) {
            pipHud.open({
                onPauseToggle: togglePause,
                onMicToggle: toggleMicMute,
                onStop: stopRecording
            }).catch(() => {});
        } else {
            pipHud.showFallback(true);
        }
        refreshDevices();
    }

    function bindEvents() {
        for (const btn of doc.querySelectorAll("[data-rec-mode]")) {
            btn.addEventListener("click", () => {
                if (state.recording) return;
                state.mode = btn.getAttribute("data-rec-mode");
                setActiveButtons("[data-rec-mode]", "data-rec-mode", state.mode);
                syncIdleCopy();
            });
        }
        for (const btn of doc.querySelectorAll("[data-cam-shape]")) {
            btn.addEventListener("click", () => {
                state.camShape = btn.getAttribute("data-cam-shape");
                setActiveButtons("[data-cam-shape]", "data-cam-shape", state.camShape);
                compositor.updateConfig({ camShape: state.camShape });
            });
        }
        for (const btn of doc.querySelectorAll("[data-cam-size]")) {
            btn.addEventListener("click", () => {
                state.camSize = btn.getAttribute("data-cam-size");
                setActiveButtons("[data-cam-size]", "data-cam-size", state.camSize);
                compositor.updateConfig({ camSize: state.camSize });
            });
        }
        for (const btn of doc.querySelectorAll("[data-cam-corner]")) {
            btn.addEventListener("click", () => {
                state.corner = btn.getAttribute("data-cam-corner");
                setActiveButtons("[data-cam-corner]", "data-cam-corner", state.corner);
                compositor.updateConfig({ corner: state.corner });
            });
        }
        for (const btn of doc.querySelectorAll("[data-backdrop]")) {
            btn.addEventListener("click", () => {
                state.backdrop = btn.getAttribute("data-backdrop");
                setActiveButtons("[data-backdrop]", "data-backdrop", state.backdrop);
                compositor.updateConfig({ backdrop: state.backdrop });
            });
        }

        el.camMirror?.addEventListener("click", () => {
            state.mirrorCam = !state.mirrorCam;
            el.camMirror.classList.toggle("active", state.mirrorCam);
            el.camMirror.setAttribute("aria-pressed", String(state.mirrorCam));
            compositor.updateConfig({ mirrorCam: state.mirrorCam });
        });

        el.micToggle?.addEventListener("click", () => {
            if (state.recording) {
                toggleMicMute();
                return;
            }
            state.micEnabled = !state.micEnabled;
            el.micToggle.classList.toggle("active", state.micEnabled);
            el.micToggle.setAttribute("aria-pressed", String(state.micEnabled));
        });

        el.sysToggle?.addEventListener("click", () => {
            if (state.recording) return;
            state.sysEnabled = !state.sysEnabled;
            el.sysToggle.classList.toggle("active", state.sysEnabled);
            el.sysToggle.setAttribute("aria-pressed", String(state.sysEnabled));
        });

        el.micGain?.addEventListener("input", () => audioMixer.setMicGain(Number(el.micGain.value) / 100));
        el.sysGain?.addEventListener("input", () => audioMixer.setSystemGain(Number(el.sysGain.value) / 100));
        el.formatSelect?.addEventListener("change", updateCodecPill);
        el.hidePreview?.addEventListener("change", () => {
            if (state.recording) syncStagePreview(state.mixedStream, compositor.canvas);
        });

        el.startBtn?.addEventListener("click", startRecording);
        el.pauseBtn?.addEventListener("click", togglePause);
        el.hudPause?.addEventListener("click", togglePause);
        el.muteBtn?.addEventListener("click", toggleMicMute);
        el.hudMute?.addEventListener("click", toggleMicMute);
        el.stopBtn?.addEventListener("click", stopRecording);
        el.hudStop?.addEventListener("click", stopRecording);
        el.pipBtn?.addEventListener("click", () => {
            pipHud.open({ onPauseToggle: togglePause, onMicToggle: toggleMicMute, onStop: stopRecording });
        });

        el.trimStart?.addEventListener("input", () => {
            syncTrimSliders(Number(el.trimStart.value), Number(el.trimEnd.value));
        });
        el.trimEnd?.addEventListener("input", () => {
            syncTrimSliders(Number(el.trimStart.value), Number(el.trimEnd.value));
        });
        el.previewTrimBtn?.addEventListener("click", () => {
            if (!el.reviewVideo) return;
            el.reviewVideo.currentTime = Number(el.trimStart?.value) || 0;
            el.reviewVideo.play?.().catch(() => {});
        });
        for (const btn of doc.querySelectorAll("[data-speed]")) {
            btn.addEventListener("click", () => {
                const spd = Number(btn.getAttribute("data-speed")) || 1;
                setActiveButtons("[data-speed]", "data-speed", String(spd));
                if (el.reviewVideo) el.reviewVideo.playbackRate = spd;
            });
        }

        el.downloadBtn?.addEventListener("click", async () => {
            if (!state.reviewBlob) return;
            el.downloadBtn.disabled = true;
            el.exportProgressWrap?.classList.remove("hidden");
            try {
                const outBlob = await exportTrimmedBlob({
                    sourceBlob: state.reviewBlob,
                    startSec: Number(el.trimStart?.value) || 0,
                    endSec: Number(el.trimEnd?.value) || state.reviewDurationSec,
                    durationSec: state.reviewDurationSec,
                    mimeType: state.reviewMime,
                    doc,
                    onProgress: (p) => {
                        if (el.exportProgressBar) el.exportProgressBar.style.width = `${Math.round(p * 100)}%`;
                    }
                });
                const ext = String(outBlob.type || "").includes("mp4") ? "mp4" : "webm";
                triggerDownload(outBlob, buildExportFilename(ext), doc);
                showToast("Video berhasil disimpan ke perangkat.");
            } catch (err) {
                showToast(err?.message || "Gagal mengekspor video.");
            } finally {
                el.downloadBtn.disabled = false;
                el.exportProgressWrap?.classList.add("hidden");
            }
        });

        el.snapshotBtn?.addEventListener("click", async () => {
            try {
                await captureFramePng(el.reviewVideo, "meteor-frame", doc);
                showToast("Frame PNG berhasil diunduh.");
            } catch (err) {
                showToast(err?.message || "Putar video terlebih dahulu untuk mengambil frame.");
            }
        });

        el.newBtn?.addEventListener("click", () => {
            el.reviewView?.classList.add("hidden");
            el.studioView?.classList.remove("hidden");
            if (el.reviewVideo) el.reviewVideo.pause();
        });

        el.recoverBtn?.addEventListener("click", async () => {
            if (!state.recoveredMeta) return;
            const res = await storage.assembleSessionBlob(state.recoveredMeta.id);
            const fixed = await patchWebmDuration(res.blob, state.recoveredMeta.durationMs || 1000);
            el.recoveryBanner?.classList.add("hidden");
            openReviewStudio(fixed, state.recoveredMeta.durationMs || 1000, state.recoveredMeta.ext, state.recoveredMeta.mimeType);
            showToast("Rekaman terakhir berhasil dipulihkan.");
        });

        el.discardBtn?.addEventListener("click", async () => {
            if (state.recoveredMeta) {
                await storage.deleteSession(state.recoveredMeta.id);
                state.recoveredMeta = null;
            }
            el.recoveryBanner?.classList.add("hidden");
        });

        doc.addEventListener("keydown", (e) => {
            const tag = e.target?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (e.key === "Escape") {
                state.countdownCancelled = true;
                return;
            }
            if (!state.recording) return;
            if (e.code === "Space") {
                e.preventDefault();
                togglePause();
            } else if (e.key.toLowerCase() === "m") {
                toggleMicMute();
            }
        });
    }

    async function init() {
        mountMeteorShell(doc, {
            activeNav: "tools",
            subLinks: [
                { label: "All Tools", href: "/tools#tools-catalog" },
                { label: "PDF Studio", href: "/doc" },
                { label: "Scanner", href: "/scan" },
                { label: "File Drop", href: "/drop" },
                { label: "Video Meet", href: "/meet" },
                { label: "Record", href: "/record", active: true }
            ]
        });
        updateCodecPill();
        if (el.pipPill) {
            el.pipPill.textContent = pipHud.isSupported() ? "PiP Melayang Siap" : "HUD Dalam Halaman";
        }
        syncIdleCopy();
        bindEvents();
        await refreshDevices();
        const latest = await storage.getLatestSession();
        if (latest) {
            state.recoveredMeta = latest;
            if (el.recoveryText) {
                el.recoveryText.textContent = `Tersimpan rekaman lokal (${formatRecordTime(latest.durationMs)}, ${formatFileSize(latest.totalBytes)}).`;
            }
            el.recoveryBanner?.classList.remove("hidden");
        }
    }

    return { init, startRecording, stopRecording, state };
}

if (typeof document !== "undefined" && document.getElementById("rec-app")) {
    const app = createRecordApp(document);
    app.init();
}
