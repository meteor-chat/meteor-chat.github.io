import { pickSupportedMimeType, patchWebmDuration, formatRecordTime } from "../record/record-webm-fix.js";
import { RecordAudioMixer } from "../record/record-audio.js";
import { buildExportFilename, triggerDownload } from "../record/record-editor.js";

export class MeetRecordController {
    constructor({ btnEl = null, getRoomCode = null, getMicStream = null, onToast = null, doc = document } = {}) {
        this.btnEl = btnEl;
        this.getRoomCode = getRoomCode;
        this.getMicStream = getMicStream;
        this.onToast = onToast;
        this.doc = doc;
        this.recording = false;
        this.recorder = null;
        this.displayStream = null;
        this.mixer = null;
        this.chunks = [];
        this.startedAt = 0;
        this.timer = null;
        this.format = pickSupportedMimeType("auto");
    }

    updateButton(active, elapsedMs = 0) {
        if (!this.btnEl) return;
        this.btnEl.classList.toggle("recording", active);
        this.btnEl.setAttribute("aria-pressed", String(active));
        const timeEl = this.btnEl.querySelector(".ctrl-rec-time");
        if (timeEl) {
            timeEl.classList.toggle("hidden", !active);
            timeEl.textContent = active ? formatRecordTime(elapsedMs) : "00:00";
        }
    }

    async toggle() {
        if (this.recording) {
            await this.stop();
            return;
        }
        await this.start();
    }

    async start() {
        if (this.recording) return;
        const mediaDevices = navigator?.mediaDevices;
        const Recorder = globalThis.MediaRecorder;
        if (!mediaDevices?.getDisplayMedia || !Recorder) {
            this.onToast?.("This browser does not support local screen recording.");
            return;
        }

        let displayStream;
        try {
            displayStream = await mediaDevices.getDisplayMedia({
                video: { frameRate: { ideal: 30 } },
                audio: { suppressLocalAudioPlayback: false },
                preferCurrentTab: true,
                systemAudio: "include"
            });
        } catch (err) {
            if (err?.name !== "NotAllowedError") {
                this.onToast?.(err?.message || "Failed to start recording.");
            }
            return;
        }

        const mixer = new RecordAudioMixer();
        mixer.ensureContext();
        mixer.attachSystem(displayStream, 1);
        const micStream = this.getMicStream?.();
        if (micStream) mixer.attachMic(micStream, 1);

        const videoTrack = displayStream.getVideoTracks()[0];
        if (!videoTrack) {
            for (const t of displayStream.getTracks()) t.stop();
            mixer.dispose();
            this.onToast?.("No screen video source was selected.");
            return;
        }

        const tracks = [videoTrack];
        const mixedAudio = mixer.getMixedTrack();
        if (mixedAudio) tracks.push(mixedAudio);

        this.format = pickSupportedMimeType("auto");
        const outStream = new MediaStream(tracks);
        let recorder;
        try {
            recorder = new Recorder(outStream, {
                mimeType: this.format.mimeType,
                videoBitsPerSecond: 4500000,
                audioBitsPerSecond: mixedAudio ? 128000 : undefined
            });
        } catch {
            recorder = new Recorder(outStream);
        }

        this.chunks = [];
        this.displayStream = displayStream;
        this.mixer = mixer;
        this.recorder = recorder;
        this.recording = true;
        this.startedAt = Date.now();

        recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
        };
        videoTrack.addEventListener("ended", () => {
            this.stop();
        }, { once: true });

        recorder.start(2000);
        this.updateButton(true, 0);
        this.timer = setInterval(() => {
            if (this.recording) this.updateButton(true, Date.now() - this.startedAt);
        }, 500);
        this.onToast?.("Local recording started.");
    }

    async stop() {
        if (!this.recording) return null;
        const durationMs = Math.max(500, Date.now() - this.startedAt);
        this.recording = false;
        clearInterval(this.timer);
        this.timer = null;
        this.updateButton(false, 0);

        const rec = this.recorder;
        const done = rec && rec.state !== "inactive"
            ? new Promise((resolve) => {
                rec.addEventListener("stop", resolve, { once: true });
                try {
                    rec.stop();
                } catch {
                    resolve();
                }
            })
            : Promise.resolve();

        await done;
        if (this.displayStream) {
            for (const t of this.displayStream.getTracks()) {
                try {
                    t.stop();
                } catch {}
            }
        }
        this.mixer?.dispose();
        this.displayStream = null;
        this.mixer = null;
        this.recorder = null;

        if (this.chunks.length === 0) return null;
        const raw = new Blob(this.chunks, { type: this.format.mimeType });
        this.chunks = [];
        const fixed = await patchWebmDuration(raw, durationMs);
        const ext = String(fixed.type || "").includes("mp4") ? "mp4" : this.format.ext;
        const code = String(this.getRoomCode?.() || "room").toLowerCase().replace(/[^a-z0-9-]/g, "");
        triggerDownload(fixed, buildExportFilename(ext, `meteor-meet-${code}`), this.doc);
        this.onToast?.("Recording saved to your device.");
        return fixed;
    }
}
