export const QUALITY_PRESETS = Object.freeze({
    "720": Object.freeze({ width: 1280, height: 720, frameRate: 30, maxBitrate: 2500000 }),
    "1080": Object.freeze({ width: 1920, height: 1080, frameRate: 30, maxBitrate: 5000000 })
});

const RELAXED_CONSTRAINTS = Object.freeze({ video: true, audio: true });
const PERMISSION_ERRORS = new Set(["NotAllowedError", "PermissionDeniedError", "SecurityError", "NotReadableError", "TrackStartError"]);
const DENIED_ERRORS = new Set(["NotAllowedError", "PermissionDeniedError", "SecurityError"]);

export function describeMediaError(err) {
    const name = err?.name || "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
        return "Izin kamera dan mic ditolak. Buka pengaturan situs di browser, izinkan kamera dan mikrofon, lalu coba lagi.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        return "Kamera atau mikrofon tidak ditemukan di perangkat ini.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
        return "Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu lalu coba lagi.";
    }
    if (name === "OverconstrainedError") {
        return "Kamera tidak mendukung pengaturan yang diminta.";
    }
    if (name === "AbortError") {
        return "Pembukaan kamera dibatalkan. Coba lagi.";
    }
    if (name === "TypeError") {
        return "Browser ini tidak mendukung kamera. Gunakan Chrome atau Safari terbaru lewat HTTPS.";
    }
    return `Gagal membuka kamera: ${err?.message || "cek izin browser"}`;
}

export function buildConstraints({ facingMode = "environment", quality = "720" } = {}) {
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS["720"];
    return {
        video: {
            facingMode: { ideal: facingMode },
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.frameRate }
        },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    };
}

function defaultGetUserMedia(constraints) {
    return navigator.mediaDevices.getUserMedia(constraints);
}

export class PhoneMedia {
    constructor({ getUserMedia = defaultGetUserMedia, onStream, onError, onEnded, quality = "720" } = {}) {
        this.getUserMedia = getUserMedia;
        this.onStream = onStream;
        this.onError = onError;
        this.onEnded = onEnded;
        this.quality = QUALITY_PRESETS[quality] ? quality : "720";
        this.facingMode = "environment";
        this.muted = false;
        this.stream = null;
        this.wanted = false;
        this.lastError = null;
    }

    get maxBitrate() {
        return QUALITY_PRESETS[this.quality].maxBitrate;
    }

    async start() {
        this.stopTracks();
        const attempts = [buildConstraints({ facingMode: this.facingMode, quality: this.quality }), RELAXED_CONSTRAINTS];
        let lastError = null;
        for (const constraints of attempts) {
            try {
                const stream = await this.getUserMedia(constraints);
                this.adopt(stream);
                return stream;
            } catch (err) {
                lastError = err;
                if (PERMISSION_ERRORS.has(err?.name)) break;
            }
        }
        this.lastError = lastError;
        this.onError?.(describeMediaError(lastError), lastError);
        return null;
    }

    async ensureLive() {
        if (!this.wanted || DENIED_ERRORS.has(this.lastError?.name)) return null;
        const dead = !this.stream || this.stream.getTracks().some((track) => track.readyState === "ended");
        return dead ? this.start() : null;
    }

    adopt(stream) {
        this.wanted = true;
        this.lastError = null;
        this.stream = stream;
        for (const track of stream.getAudioTracks()) track.enabled = !this.muted;
        for (const track of stream.getTracks()) {
            track.onended = () => {
                if (this.stream === stream) this.onEnded?.(track.kind);
            };
        }
        this.onStream?.(stream);
    }

    stopTracks() {
        if (!this.stream) return;
        for (const track of this.stream.getTracks()) {
            track.onended = null;
            try { track.stop(); } catch {}
        }
        this.stream = null;
    }

    async flip() {
        this.facingMode = this.facingMode === "environment" ? "user" : "environment";
        if (this.stream) return this.start();
        return null;
    }

    async setQuality(quality) {
        if (!QUALITY_PRESETS[quality] || quality === this.quality) return null;
        this.quality = quality;
        if (this.stream) return this.start();
        return null;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
        if (this.stream) {
            for (const track of this.stream.getAudioTracks()) track.enabled = !this.muted;
        }
        return this.muted;
    }

    stop() {
        this.wanted = false;
        this.stopTracks();
    }
}

export function createWakeLock({ nav = navigator, doc = document } = {}) {
    let sentinel = null;
    let wanted = false;

    async function request() {
        if (!wanted || sentinel || !nav.wakeLock?.request || doc.visibilityState !== "visible") return false;
        try {
            const lock = await nav.wakeLock.request("screen");
            sentinel = lock;
            lock.addEventListener?.("release", () => {
                if (sentinel === lock) sentinel = null;
            });
            return true;
        } catch {
            return false;
        }
    }

    function onVisibility() {
        if (doc.visibilityState === "visible") request();
    }

    return {
        async enable() {
            if (wanted) return Boolean(sentinel);
            wanted = true;
            doc.addEventListener("visibilitychange", onVisibility);
            return request();
        },
        async disable() {
            wanted = false;
            doc.removeEventListener("visibilitychange", onVisibility);
            const current = sentinel;
            sentinel = null;
            try { await current?.release(); } catch {}
        }
    };
}

export async function playWithAudioFallback(video) {
    video.muted = false;
    try {
        await video.play();
        return "playing";
    } catch {}
    video.muted = true;
    try {
        await video.play();
        return "muted";
    } catch {
        return "blocked";
    }
}
