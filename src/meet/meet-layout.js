export const LAYOUT_STORAGE_KEY = "meteor_meet_layout_prefs";
export const LAYOUT_MODES = Object.freeze(["auto", "tiled", "spotlight", "sidebar"]);
export const DEFAULT_LAYOUT = Object.freeze({
    mode: "auto",
    maxTiles: 8,
    hideNoVideo: false
});

export function normalizeLayout(raw) {
    if (!raw || typeof raw !== "object") return { ...DEFAULT_LAYOUT };
    const mode = LAYOUT_MODES.includes(raw.mode) ? raw.mode : DEFAULT_LAYOUT.mode;
    const n = Number(raw.maxTiles);
    const maxTiles = Number.isFinite(n)
        ? Math.max(2, Math.min(8, Math.round(n / 2) * 2))
        : DEFAULT_LAYOUT.maxTiles;
    return {
        mode,
        maxTiles,
        hideNoVideo: Boolean(raw.hideNoVideo)
    };
}

export function loadLayoutPrefs(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    try {
        const raw = storage?.getItem?.(LAYOUT_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_LAYOUT };
        return normalizeLayout(JSON.parse(raw));
    } catch {
        return { ...DEFAULT_LAYOUT };
    }
}

export function saveLayoutPrefs(prefs, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const clean = normalizeLayout(prefs);
    try {
        storage?.setItem?.(LAYOUT_STORAGE_KEY, JSON.stringify(clean));
    } catch {}
    return clean;
}

export function filterVisibleParticipants({ participants = [], hideNoVideo = false, pinnedId = null } = {}) {
    if (!hideNoVideo || !Array.isArray(participants) || participants.length === 0) {
        return participants;
    }
    const filtered = participants.filter((p) => p && (p.cam || p.screen || (pinnedId && p.id === pinnedId)));
    return filtered.length > 0 ? filtered : participants;
}

export function resolveEffectiveLayout({ mode = "auto", stageMode = "camera", participantCount = 1, hasScreenSharer = false, hasPinned = false } = {}) {
    const count = Math.max(1, Number(participantCount) || 1);
    if (stageMode === "board") {
        return { effective: "board", useSpotlight: false, useStrip: true, sidebarMode: false, hideStrip: false };
    }
    if (stageMode === "screen") {
        const spot = hasScreenSharer || hasPinned;
        return { effective: "screen", useSpotlight: spot, useStrip: spot, sidebarMode: false, hideStrip: false };
    }
    if (mode === "spotlight") {
        return { effective: "spotlight", useSpotlight: true, useStrip: false, sidebarMode: false, hideStrip: true };
    }
    if (mode === "sidebar") {
        const multi = count > 1;
        return { effective: "sidebar", useSpotlight: multi, useStrip: multi, sidebarMode: multi, hideStrip: false };
    }
    if (mode === "tiled") {
        return { effective: "tiled", useSpotlight: false, useStrip: false, sidebarMode: false, hideStrip: false };
    }
    const autoSpot = (hasPinned || hasScreenSharer) && count > 1;
    return { effective: autoSpot ? "spotlight-strip" : "tiled", useSpotlight: autoSpot, useStrip: autoSpot, sidebarMode: false, hideStrip: false };
}

export function pickSpotlightPeerId({ participants = [], pinnedId = null, screenSharerId = null, speakingIds = null, selfId = "" } = {}) {
    const activeIds = new Set(participants.map((p) => p.id));
    if (screenSharerId && activeIds.has(screenSharerId)) return screenSharerId;
    if (pinnedId && activeIds.has(pinnedId)) return pinnedId;
    if (speakingIds && typeof speakingIds[Symbol.iterator] === "function") {
        for (const id of speakingIds) {
            if (activeIds.has(id)) return id;
        }
    }
    const firstOther = participants.find((p) => p.id !== selfId);
    if (firstOther) return firstOther.id;
    return participants[0]?.id || null;
}

export class MeetLayoutUI {
    constructor(doc = document, { onChange = null, storage = null } = {}) {
        this.doc = doc;
        this.onChange = onChange;
        this.storage = storage || (typeof localStorage !== "undefined" ? localStorage : null);
        this.prefs = loadLayoutPrefs(this.storage);
        this.el = {
            trigger: doc.getElementById("ctrl-layout-btn"),
            modal: doc.getElementById("meet-layout-modal"),
            closeBtn: doc.getElementById("meet-layout-close"),
            options: [...doc.querySelectorAll(".meet-layout-option[data-layout-mode]")],
            slider: doc.getElementById("meet-layout-tiles"),
            tilesValue: doc.getElementById("meet-layout-tiles-value"),
            hideToggle: doc.getElementById("meet-layout-hide-novideo")
        };
    }

    getPrefs() {
        return { ...this.prefs };
    }

    isOpen() {
        return Boolean(this.el.modal && !this.el.modal.classList.contains("hidden"));
    }

    open() {
        if (!this.el.modal) return;
        this.sync();
        this.el.modal.classList.remove("hidden");
        this.el.trigger?.setAttribute("aria-expanded", "true");
        this.el.trigger?.classList.add("highlight");
    }

    close() {
        if (!this.el.modal) return;
        this.el.modal.classList.add("hidden");
        this.el.trigger?.setAttribute("aria-expanded", "false");
        this.el.trigger?.classList.remove("highlight");
    }

    toggle() {
        if (this.isOpen()) this.close();
        else this.open();
    }

    setPrefs(next) {
        this.prefs = saveLayoutPrefs({ ...this.prefs, ...next }, this.storage);
        this.sync();
        this.onChange?.(this.getPrefs());
    }

    sync() {
        for (const opt of this.el.options) {
            const active = opt.dataset.layoutMode === this.prefs.mode;
            opt.classList.toggle("active", active);
            opt.setAttribute("aria-checked", String(active));
        }
        if (this.el.slider) {
            this.el.slider.value = String(this.prefs.maxTiles);
            const pct = ((this.prefs.maxTiles - 2) / 6) * 100;
            this.el.slider.style.setProperty("--slider-pct", `${pct}%`);
        }
        if (this.el.tilesValue) {
            this.el.tilesValue.textContent = String(this.prefs.maxTiles);
        }
        if (this.el.hideToggle) {
            this.el.hideToggle.checked = Boolean(this.prefs.hideNoVideo);
        }
    }

    bind() {
        this.sync();
        this.el.trigger?.addEventListener("click", () => this.toggle());
        this.el.closeBtn?.addEventListener("click", () => this.close());
        this.el.modal?.addEventListener("click", (e) => {
            if (e.target === this.el.modal) this.close();
        });
        for (const opt of this.el.options) {
            opt.addEventListener("click", () => {
                this.setPrefs({ mode: opt.dataset.layoutMode });
            });
        }
        this.el.slider?.addEventListener("input", () => {
            this.setPrefs({ maxTiles: Number(this.el.slider.value) });
        });
        this.el.hideToggle?.addEventListener("change", () => {
            this.setPrefs({ hideNoVideo: Boolean(this.el.hideToggle.checked) });
        });
        this.doc.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && this.isOpen()) this.close();
        });
    }
}
