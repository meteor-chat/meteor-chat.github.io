import { patchWebmDuration, pickSupportedMimeType } from "./record-webm-fix.js";

export function clampTrimRange(startSec, endSec, durationSec) {
    const dur = Math.max(0, Number(durationSec) || 0);
    if (dur <= 0) return { start: 0, end: 0 };
    const minSpan = Math.min(0.5, dur);
    let start = Math.max(0, Math.min(dur - minSpan, Number(startSec) || 0));
    let end = Math.max(start + minSpan, Math.min(dur, Number(endSec) || dur));
    if (end - start < minSpan) {
        start = Math.max(0, end - minSpan);
    }
    return {
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100
    };
}

export function buildExportFilename(ext = "webm", prefix = "meteor-record", now = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const cleanExt = String(ext || "webm").replace(/[^a-z0-9]/gi, "").toLowerCase() || "webm";
    return `${prefix}-${datePart}-${timePart}.${cleanExt}`;
}

export function triggerDownload(blob, filename, doc = document) {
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
    }, 4000);
}

export async function captureFramePng(videoEl, filenamePrefix = "meteor-frame", doc = document) {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
        throw new Error("Frame video belum siap.");
    }
    const canvas = doc.createElement("canvas");
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => {
            if (b) resolve(b);
            else reject(new Error("Gagal mengambil gambar frame."));
        }, "image/png");
    });
    triggerDownload(pngBlob, buildExportFilename("png", filenamePrefix), doc);
    return pngBlob;
}

export async function exportTrimmedBlob({
    sourceBlob,
    startSec,
    endSec,
    durationSec,
    mimeType = "",
    onProgress = null,
    doc = document
} = {}) {
    if (!sourceBlob) throw new Error("Rekaman tidak ditemukan.");
    const range = clampTrimRange(startSec, endSec, durationSec);
    if (range.start <= 0.05 && range.end >= durationSec - 0.05) {
        onProgress?.(1);
        return sourceBlob;
    }

    const chosen = mimeType
        ? { mimeType, ext: mimeType.includes("mp4") ? "mp4" : "webm" }
        : pickSupportedMimeType("auto");

    const srcUrl = URL.createObjectURL(sourceBlob);
    const video = doc.createElement("video");
    video.src = srcUrl;
    video.playsInline = true;
    video.muted = false;
    video.volume = 1;

    let audioCtx = null;
    let rafTimer = null;
    let stopCheckTimer = null;

    try {
        await new Promise((resolve, reject) => {
            video.onloadedmetadata = () => resolve();
            video.onerror = () => reject(new Error("Gagal memuat video untuk trim."));
        });

        const canvas = doc.createElement("canvas");
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext("2d");
        const canvasStream = canvas.captureStream(30);
        const tracks = [...canvasStream.getVideoTracks()];

        try {
            const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
            if (AudioCtx) {
                audioCtx = new AudioCtx();
                const srcNode = audioCtx.createMediaElementSource(video);
                const dest = audioCtx.createMediaStreamDestination();
                srcNode.connect(dest);
                const audioTrack = dest.stream.getAudioTracks()[0];
                if (audioTrack) tracks.push(audioTrack);
            }
        } catch {}

        const Recorder = globalThis.MediaRecorder;
        if (!Recorder) throw new Error("Browser tidak mendukung MediaRecorder.");
        const outStream = new MediaStream(tracks);
        const recorder = new Recorder(outStream, {
            mimeType: chosen.mimeType,
            videoBitsPerSecond: 6000000
        });
        const chunks = [];
        recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        await new Promise((resolve) => {
            video.onseeked = () => resolve();
            video.currentTime = range.start;
        });

        const stopPromise = new Promise((resolve) => {
            recorder.onstop = () => resolve();
        });

        recorder.start(500);
        const drawTick = () => {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const span = Math.max(0.1, range.end - range.start);
            const pct = Math.max(0, Math.min(1, (video.currentTime - range.start) / span));
            onProgress?.(pct);
        };
        drawTick();
        rafTimer = setInterval(drawTick, 33);

        await video.play();
        await new Promise((resolve) => {
            const finish = () => {
                if (video.currentTime >= range.end || video.ended) {
                    video.pause();
                    resolve();
                }
            };
            stopCheckTimer = setInterval(finish, 40);
            video.addEventListener("timeupdate", finish);
            video.addEventListener("ended", resolve, { once: true });
        });

        clearInterval(rafTimer);
        clearInterval(stopCheckTimer);
        if (recorder.state !== "inactive") recorder.stop();
        await stopPromise;

        const rawOut = new Blob(chunks, { type: chosen.mimeType });
        const trimDurationMs = Math.max(500, (range.end - range.start) * 1000);
        onProgress?.(1);
        return await patchWebmDuration(rawOut, trimDurationMs);
    } finally {
        clearInterval(rafTimer);
        clearInterval(stopCheckTimer);
        video.pause();
        video.src = "";
        try {
            URL.revokeObjectURL(srcUrl);
        } catch {}
        if (audioCtx && typeof audioCtx.close === "function") {
            audioCtx.close().catch(() => {});
        }
    }
}
