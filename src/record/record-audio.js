function clampGain(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : 1;
}

function measureLevel(analyser, buf) {
    if (!analyser || !buf) return 0;
    try {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        return Math.min(1, rms * 2.8);
    } catch {
        return 0;
    }
}

function disconnectSlot(slot) {
    if (!slot) return;
    try {
        slot.source?.disconnect();
    } catch {}
    try {
        slot.gain?.disconnect();
    } catch {}
    try {
        slot.analyser?.disconnect();
    } catch {}
}

export class RecordAudioMixer {
    constructor() {
        this.ctx = null;
        this.dest = null;
        this.mic = null;
        this.system = null;
        this.micMuted = false;
        this.micGainValue = 1;
        this.systemGainValue = 1;
    }

    ensureContext() {
        if (this.ctx) {
            if (this.ctx.state === "suspended") {
                this.ctx.resume?.().catch(() => {});
            }
            return this.ctx;
        }
        const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.dest = this.ctx.createMediaStreamDestination();
        if (this.ctx.state === "suspended") {
            this.ctx.resume?.().catch(() => {});
        }
        return this.ctx;
    }

    attachChannel(slot, stream, gainVal) {
        disconnectSlot(this[slot]);
        this[slot] = null;
        const tracks = stream?.getAudioTracks?.() || [];
        if (tracks.length === 0) return false;
        const ctx = this.ensureContext();
        if (!ctx || !this.dest) return false;
        try {
            const singleStream = new MediaStream([tracks[0]]);
            const source = ctx.createMediaStreamSource(singleStream);
            const gain = ctx.createGain();
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            const effective = slot === "mic" && this.micMuted ? 0 : Math.max(0, Math.min(2, Number(gainVal) || 0));
            gain.gain.value = effective;
            source.connect(gain);
            gain.connect(analyser);
            analyser.connect(this.dest);
            this[slot] = { source, gain, analyser, buf: new Uint8Array(analyser.fftSize) };
            return true;
        } catch {
            return false;
        }
    }

    attachMic(stream, gain = this.micGainValue) {
        this.micGainValue = clampGain(gain);
        return this.attachChannel("mic", stream, this.micGainValue);
    }

    attachSystem(stream, gain = this.systemGainValue) {
        this.systemGainValue = clampGain(gain);
        return this.attachChannel("system", stream, this.systemGainValue);
    }

    setMicGain(v) {
        this.micGainValue = clampGain(v);
        if (this.mic?.gain) {
            this.mic.gain.gain.value = this.micMuted ? 0 : this.micGainValue;
        }
    }

    setSystemGain(v) {
        this.systemGainValue = clampGain(v);
        if (this.system?.gain) {
            this.system.gain.gain.value = this.systemGainValue;
        }
    }

    setMicMuted(muted) {
        this.micMuted = Boolean(muted);
        if (this.mic?.gain) {
            this.mic.gain.gain.value = this.micMuted ? 0 : this.micGainValue;
        }
    }

    getLevels() {
        return {
            mic: this.micMuted ? 0 : measureLevel(this.mic?.analyser, this.mic?.buf),
            system: measureLevel(this.system?.analyser, this.system?.buf)
        };
    }

    hasAudio() {
        return Boolean(this.mic || this.system);
    }

    getMixedTrack() {
        if (!this.hasAudio()) return null;
        return this.dest?.stream?.getAudioTracks?.()[0] || null;
    }

    dispose() {
        disconnectSlot(this.mic);
        disconnectSlot(this.system);
        this.mic = null;
        this.system = null;
        if (this.ctx && typeof this.ctx.close === "function") {
            this.ctx.close().catch(() => {});
        }
        this.ctx = null;
        this.dest = null;
    }
}
