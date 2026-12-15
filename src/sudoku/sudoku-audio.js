export function createSudokuAudio(initialEnabled = false) {
    let enabled = Boolean(initialEnabled);
    let ctx = null;

    function getContext() {
        if (!enabled || typeof window === "undefined") return null;
        if (!ctx) {
            const Ctor = window.AudioContext || window.webkitAudioContext;
            if (!Ctor) return null;
            try {
                ctx = new Ctor();
            } catch {
                return null;
            }
        }
        if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") {
            ctx.resume().catch(() => {});
        }
        return ctx;
    }

    function playTone(freq, duration, gainPeak = 0.045, type = "sine", delay = 0) {
        const audio = getContext();
        if (!audio) return;
        try {
            const now = audio.currentTime + delay;
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain);
            gain.connect(audio.destination);
            osc.start(now);
            osc.stop(now + duration + 0.01);
        } catch {}
    }

    return {
        isEnabled() {
            return enabled;
        },
        setEnabled(next) {
            enabled = Boolean(next);
        },
        playTap() {
            playTone(340, 0.045, 0.035, "triangle");
        },
        playNote() {
            playTone(520, 0.035, 0.025, "sine");
        },
        playErase() {
            playTone(210, 0.05, 0.03, "sine");
        },
        playConflict() {
            playTone(170, 0.09, 0.04, "sawtooth");
        },
        playHint() {
            playTone(440, 0.07, 0.03, "sine", 0);
            playTone(587.33, 0.09, 0.03, "sine", 0.06);
        },
        playVictory() {
            playTone(523.25, 0.14, 0.045, "triangle", 0);
            playTone(659.25, 0.14, 0.045, "triangle", 0.1);
            playTone(783.99, 0.24, 0.05, "triangle", 0.2);
        }
    };
}
