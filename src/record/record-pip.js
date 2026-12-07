import { formatRecordTime } from "./record-webm-fix.js";

function pipStylesheet(theme = "dark") {
    const dark = theme !== "light";
    return [
        "*{box-sizing:border-box;margin:0;padding:0}",
        `body{height:100vh;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;font-family:'Google Sans',system-ui,sans-serif;background:${dark ? "#0b0b0b" : "#ffffff"};color:${dark ? "#f5f5f5" : "#0d0d0d"};border-top:1px solid ${dark ? "rgba(255,255,255,0.1)" : "rgba(13,13,13,0.1)"};overflow:hidden}`,
        ".hud-left{display:flex;align-items:center;gap:8px;font-family:'Roboto Mono',monospace;font-size:13px;font-weight:500}",
        ".hud-dot{width:9px;height:9px;border-radius:50%;background:#ef4444;flex-shrink:0}",
        ".hud-dot.paused{background:#f59e0b}",
        ".hud-actions{display:flex;align-items:center;gap:6px}",
        `button{min-height:40px;padding:0 11px;border-radius:999px;border:1px solid ${dark ? "rgba(255,255,255,0.18)" : "rgba(13,13,13,0.18)"};background:${dark ? "#171717" : "#f3f3f3"};color:inherit;font-family:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}`,
        "button.stop{background:#ef4444;border-color:#ef4444;color:#ffffff}"
    ].join("");
}

export class RecordPipHud {
    constructor(doc = document, fallbackHudEl = null) {
        this.doc = doc;
        this.fallbackHudEl = fallbackHudEl;
        this.pipWin = null;
        this.pipTimeEl = null;
        this.pipDotEl = null;
        this.pipPauseBtn = null;
        this.pipMuteBtn = null;
        this.handlers = {};
        this.isRecording = false;
    }

    isSupported() {
        return typeof window !== "undefined" && typeof globalThis.documentPictureInPicture?.requestWindow === "function";
    }

    async open({ onPauseToggle, onMicToggle, onStop } = {}) {
        this.handlers = { onPauseToggle, onMicToggle, onStop };
        this.isRecording = true;

        if (!this.isSupported()) {
            this.showFallback(true);
            return false;
        }

        try {
            if (this.pipWin && !this.pipWin.closed) return true;
            const pipWin = await globalThis.documentPictureInPicture.requestWindow({
                width: 368,
                height: 72
            });
            this.pipWin = pipWin;
            const d = pipWin.document;
            const theme = this.doc.documentElement.getAttribute("data-theme") || "dark";
            const style = d.createElement("style");
            style.textContent = pipStylesheet(theme);
            d.head.appendChild(style);

            const left = d.createElement("div");
            left.className = "hud-left";
            const dot = d.createElement("span");
            dot.className = "hud-dot";
            const time = d.createElement("span");
            time.textContent = "00:00";
            left.append(dot, time);

            const actions = d.createElement("div");
            actions.className = "hud-actions";

            const pauseBtn = d.createElement("button");
            pauseBtn.type = "button";
            pauseBtn.textContent = "Jeda";
            pauseBtn.addEventListener("click", () => this.handlers.onPauseToggle?.());

            const muteBtn = d.createElement("button");
            muteBtn.type = "button";
            muteBtn.textContent = "Mic";
            muteBtn.addEventListener("click", () => this.handlers.onMicToggle?.());

            const stopBtn = d.createElement("button");
            stopBtn.type = "button";
            stopBtn.className = "stop";
            stopBtn.textContent = "Selesai";
            stopBtn.addEventListener("click", () => this.handlers.onStop?.());

            actions.append(pauseBtn, muteBtn, stopBtn);
            d.body.append(left, actions);

            this.pipDotEl = dot;
            this.pipTimeEl = time;
            this.pipPauseBtn = pauseBtn;
            this.pipMuteBtn = muteBtn;
            this.showFallback(false);

            pipWin.addEventListener("pagehide", () => {
                this.pipWin = null;
                this.pipDotEl = null;
                this.pipTimeEl = null;
                if (this.isRecording) this.showFallback(true);
            });
            return true;
        } catch {
            this.showFallback(true);
            return false;
        }
    }

    showFallback(visible) {
        if (!this.fallbackHudEl) return;
        this.fallbackHudEl.classList.toggle("hidden", !visible);
    }

    update({ elapsedMs = 0, paused = false, micMuted = false } = {}) {
        const formatted = formatRecordTime(elapsedMs);
        if (this.pipTimeEl) this.pipTimeEl.textContent = formatted;
        if (this.pipDotEl) this.pipDotEl.classList.toggle("paused", paused);
        if (this.pipPauseBtn) this.pipPauseBtn.textContent = paused ? "Lanjut" : "Jeda";
        if (this.pipMuteBtn) this.pipMuteBtn.textContent = micMuted ? "Unmute" : "Mute";
    }

    close() {
        this.isRecording = false;
        this.showFallback(false);
        if (this.pipWin && !this.pipWin.closed) {
            try {
                this.pipWin.close();
            } catch {}
        }
        this.pipWin = null;
        this.pipTimeEl = null;
        this.pipDotEl = null;
        this.pipPauseBtn = null;
        this.pipMuteBtn = null;
    }
}
