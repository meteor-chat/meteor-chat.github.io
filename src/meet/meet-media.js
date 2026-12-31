import { getCapturePreset } from "./meet-utils.js";

function getDeviceNetworkHints() {
    const isMobile = typeof window !== "undefined"
        && (window.innerWidth <= 820 || Boolean(window.matchMedia?.("(pointer: coarse)")?.matches));
    const conn = typeof navigator !== "undefined" ? navigator.connection : null;
    return {
        isMobile,
        saveData: Boolean(conn?.saveData),
        effectiveType: conn?.effectiveType || ""
    };
}

function applyContentHint(track, hint) {
    if (!track) return;
    try {
        if ("contentHint" in track) {
            track.contentHint = hint;
        }
    } catch {}
}

export class MeetMediaManager {
    constructor() {
        this.cameraStream = null;
        this.screenStream = null;
        this.micEnabled = true;
        this.camEnabled = true;
        this.screenActive = false;
        this.dataSaver = false;
        this.selectedCamId = "";
        this.selectedMicId = "";
        this.selectedSpeakerId = "";
        this.audioContext = null;
        this.analyserMap = new Map();
        this.meterTimer = null;
        this._resumeUnlock = null;
    }

    getVideoConstraints(participantCount = 2, deviceId = "") {
        const preset = this.dataSaver
            ? { width: 320, height: 240, frameRate: 15 }
            : getCapturePreset(participantCount, getDeviceNetworkHints());
        const constraints = {
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.frameRate, max: preset.frameRate }
        };
        if (deviceId) constraints.deviceId = { exact: deviceId };
        return constraints;
    }

    async initPreview(onLevel) {
        const mediaDevices = navigator?.mediaDevices;
        if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
            this.micEnabled = false;
            this.camEnabled = false;
            return {
                stream: null,
                micAvailable: false,
                camAvailable: false,
                hint: "Browser does not support camera or microphone access."
            };
        }

        let stream = null;
        let hint = "Camera and microphone ready.";

        try {
            stream = await mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: this.getVideoConstraints(2)
            });
        } catch {
            try {
                stream = await mediaDevices.getUserMedia({
                    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                    video: false
                });
                this.camEnabled = false;
                hint = "Camera not found or permission denied. Joining with audio only.";
            } catch {
                this.micEnabled = false;
                this.camEnabled = false;
                hint = "Camera and microphone unavailable. You can still join in listen and chat mode.";
            }
        }

        this.cameraStream = stream;
        const audioTrack = stream?.getAudioTracks?.()[0] || null;
        const videoTrack = stream?.getVideoTracks?.()[0] || null;
        if (audioTrack) this.selectedMicId = audioTrack.getSettings?.().deviceId || "";
        if (videoTrack) {
            this.selectedCamId = videoTrack.getSettings?.().deviceId || "";
            applyContentHint(videoTrack, "motion");
        }

        this.micEnabled = Boolean(audioTrack);
        this.camEnabled = Boolean(videoTrack);

        if (audioTrack && typeof onLevel === "function") {
            this.startMeter("local", stream, onLevel);
        }

        return {
            stream,
            micAvailable: Boolean(audioTrack),
            camAvailable: Boolean(videoTrack),
            hint
        };
    }

    async applyDataSaverConstraints(enabled, participantCount = 2) {
        this.dataSaver = Boolean(enabled);
        const videoTrack = this.cameraStream?.getVideoTracks?.()[0];
        if (!videoTrack || typeof videoTrack.applyConstraints !== "function") return;
        const constraints = this.getVideoConstraints(participantCount);
        try {
            await videoTrack.applyConstraints(constraints);
        } catch {}
    }

    async listDevices() {
        const mediaDevices = navigator?.mediaDevices;
        if (!mediaDevices || typeof mediaDevices.enumerateDevices !== "function") {
            return { cameras: [], microphones: [], speakers: [] };
        }
        try {
            const devices = await mediaDevices.enumerateDevices();
            return {
                cameras: devices.filter((d) => d.kind === "videoinput"),
                microphones: devices.filter((d) => d.kind === "audioinput"),
                speakers: devices.filter((d) => d.kind === "audiooutput")
            };
        } catch {
            return { cameras: [], microphones: [], speakers: [] };
        }
    }

    setSpeaker(deviceId) {
        this.selectedSpeakerId = deviceId || "";
        return this.selectedSpeakerId;
    }

    async switchCamera(deviceId, participantCount = 2) {
        if (!navigator?.mediaDevices?.getUserMedia) return null;
        this.selectedCamId = deviceId || "";
        const videoConstraints = this.getVideoConstraints(participantCount, deviceId);

        const newStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
        const newTrack = newStream.getVideoTracks()[0];
        if (!newTrack) return null;
        applyContentHint(newTrack, "motion");

        if (!this.cameraStream) {
            this.cameraStream = new MediaStream();
        }
        for (const old of this.cameraStream.getVideoTracks()) {
            old.stop();
            this.cameraStream.removeTrack(old);
        }
        newTrack.enabled = this.camEnabled;
        this.cameraStream.addTrack(newTrack);
        return newTrack;
    }

    async switchMicrophone(deviceId, onLevel) {
        if (!navigator?.mediaDevices?.getUserMedia) return null;
        this.selectedMicId = deviceId || "";
        const audioConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
        if (deviceId) audioConstraints.deviceId = { exact: deviceId };

        const newStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
        const newTrack = newStream.getAudioTracks()[0];
        if (!newTrack) return null;

        if (!this.cameraStream) {
            this.cameraStream = new MediaStream();
        }
        for (const old of this.cameraStream.getAudioTracks()) {
            old.stop();
            this.cameraStream.removeTrack(old);
        }
        newTrack.enabled = this.micEnabled;
        this.cameraStream.addTrack(newTrack);
        if (typeof onLevel === "function") {
            this.startMeter("local", this.cameraStream, onLevel);
        }
        return newTrack;
    }

    async toggleMic(onLevel) {
        const existing = this.cameraStream?.getAudioTracks?.()[0];
        if (existing) {
            this.micEnabled = !this.micEnabled;
            existing.enabled = this.micEnabled;
            return { enabled: this.micEnabled, newTrack: null };
        }
        try {
            const track = await this.switchMicrophone(this.selectedMicId, onLevel);
            this.micEnabled = Boolean(track);
            if (track) track.enabled = true;
            return { enabled: this.micEnabled, newTrack: track };
        } catch {
            this.micEnabled = false;
            return { enabled: false, newTrack: null, error: "Microphone unavailable or permission denied." };
        }
    }

    async toggleCam(participantCount = 2) {
        const existing = this.cameraStream?.getVideoTracks?.()[0];
        if (existing) {
            this.camEnabled = !this.camEnabled;
            existing.enabled = this.camEnabled;
            return { enabled: this.camEnabled, newTrack: null };
        }
        try {
            this.camEnabled = true;
            const track = await this.switchCamera(this.selectedCamId, participantCount);
            this.camEnabled = Boolean(track);
            return { enabled: this.camEnabled, newTrack: track };
        } catch {
            this.camEnabled = false;
            return { enabled: false, newTrack: null, error: "Camera unavailable or permission denied." };
        }
    }

    async startScreenShare(onEnded) {
        if (!navigator?.mediaDevices?.getDisplayMedia) {
            throw new Error("This browser does not support screen sharing.");
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { cursor: "always" },
            audio: true
        });
        this.screenStream = stream;
        this.screenActive = true;
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
            applyContentHint(videoTrack, "detail");
            videoTrack.onended = () => {
                this.stopScreenShare();
                if (typeof onEnded === "function") onEnded();
            };
        }
        return stream;
    }

    stopScreenShare() {
        if (this.screenStream) {
            for (const track of this.screenStream.getTracks()) {
                track.stop();
            }
            this.screenStream = null;
        }
        this.screenActive = false;
    }

    getActiveVideoTrack() {
        if (this.screenActive && this.screenStream) {
            return this.screenStream.getVideoTracks()[0] || null;
        }
        return this.cameraStream?.getVideoTracks?.()[0] || null;
    }

    getActiveAudioTrack() {
        return this.cameraStream?.getAudioTracks?.()[0] || null;
    }

    getDisplayStream() {
        if (this.screenActive && this.screenStream) return this.screenStream;
        return this.cameraStream;
    }

    startMeter(key, stream, callback) {
        this.stopMeter(key);
        if (!stream || stream.getAudioTracks().length === 0) return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        try {
            if (!this.audioContext || this.audioContext.state === "closed") {
                this.audioContext = new AudioCtx();
            }
            if (this.audioContext.state === "suspended") {
                this.audioContext.resume().catch(() => {});
                if (!this._resumeUnlock && typeof window !== "undefined") {
                    this._resumeUnlock = () => {
                        if (this.audioContext && this.audioContext.state === "suspended") {
                            this.audioContext.resume().catch(() => {});
                        }
                        if (this.audioContext?.state !== "suspended") {
                            window.removeEventListener("pointerdown", this._resumeUnlock, true);
                            window.removeEventListener("keydown", this._resumeUnlock, true);
                            this._resumeUnlock = null;
                        }
                    };
                    window.addEventListener("pointerdown", this._resumeUnlock, { capture: true, passive: true });
                    window.addEventListener("keydown", this._resumeUnlock, { capture: true, passive: true });
                }
            }
            const source = this.audioContext.createMediaStreamSource(stream);
            const analyser = this.audioContext.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            this.analyserMap.set(key, { source, analyser, data, callback, smoothed: 0 });
            if (!this.meterTimer) {
                this.meterTimer = setInterval(() => {
                    for (const entry of this.analyserMap.values()) {
                        entry.analyser.getByteTimeDomainData(entry.data);
                        let sum = 0;
                        for (let i = 0; i < entry.data.length; i++) {
                            const v = (entry.data[i] - 128) / 128;
                            sum += v * v;
                        }
                        const rms = Math.sqrt(sum / entry.data.length);
                        const gated = rms <= 0.025 ? 0 : Math.min(1, (rms - 0.025) * 5.2);
                        entry.smoothed = gated > entry.smoothed
                            ? entry.smoothed * 0.4 + gated * 0.6
                            : entry.smoothed * 0.65 + gated * 0.35;
                        const level = entry.smoothed < 0.02 ? 0 : Math.min(1, entry.smoothed);
                        entry.callback(level);
                    }
                }, 80);
            }
        } catch {}
    }

    stopMeter(key) {
        const entry = this.analyserMap.get(key);
        if (entry) {
            try {
                entry.source.disconnect();
            } catch {}
            this.analyserMap.delete(key);
        }
        if (this.analyserMap.size === 0 && this.meterTimer) {
            clearInterval(this.meterTimer);
            this.meterTimer = null;
        }
    }

    stopAll() {
        this.stopScreenShare();
        if (this.cameraStream) {
            for (const track of this.cameraStream.getTracks()) {
                track.stop();
            }
            this.cameraStream = null;
        }
        for (const key of [...this.analyserMap.keys()]) {
            this.stopMeter(key);
        }
        if (this._resumeUnlock && typeof window !== "undefined") {
            window.removeEventListener("pointerdown", this._resumeUnlock, true);
            window.removeEventListener("keydown", this._resumeUnlock, true);
            this._resumeUnlock = null;
        }
        if (this.audioContext && this.audioContext.state !== "closed") {
            this.audioContext.close().catch(() => {});
            this.audioContext = null;
        }
    }
}
