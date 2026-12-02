import { X_ROADS, Z_ROADS } from "./gta-road-graph.js";

export function projectRadarPoint(wx, wz, px, pz, headingYaw, scale = 0.65, halfW = 107, halfH = 71) {
    const dx = wx - px;
    const dz = wz - pz;
    const c = Math.cos(headingYaw);
    const s = Math.sin(headingYaw);
    const rx = -(dx * c - dz * s);
    const ry = -(dx * s + dz * c);
    return {
        sx: halfW + rx * scale,
        sy: halfH + ry * scale
    };
}

export function formatCash(amount) {
    return `$${Math.max(0, Math.round(amount)).toLocaleString("en-US")}`;
}

export function createGtaHud(root, callbacks = {}) {
    const q = (sel) => root.querySelector(sel);
    const els = {
        loader: q("[data-gta-loader]"),
        loaderText: q("[data-gta-loader-text]"),
        loaderFill: q("[data-gta-loader-fill]"),
        fallback: q("[data-gta-fallback]"),
        lost: q("[data-gta-context-lost]"),
        stats: q("[data-gta-stats]"),
        fps: q("[data-gta-fps]"),
        mode: q("[data-gta-mode]"),
        draws: q("[data-gta-draws]"),
        scale: q("[data-gta-scale]"),
        gpu: q("[data-gta-gpu]"),
        cash: q("[data-gta-cash]"),
        settingsToggle: q("[data-gta-settings-toggle]"),
        settings: q("[data-gta-settings]"),
        radar: q("[data-gta-radar]"),
        gpsDist: q("[data-gta-gps-dist]"),
        hp: q("[data-gta-hp]"),
        armor: q("[data-gta-armor]"),
        nitro: q("[data-gta-nitro]"),
        prompt: q("[data-gta-prompt]"),
        speedo: q("[data-gta-speedo]"),
        mph: q("[data-gta-mph]"),
        gear: q("[data-gta-gear]"),
        district: q("[data-gta-district]"),
        street: q("[data-gta-street]"),
        toast: q("[data-gta-toast]"),
        radioBtn: q("[data-gta-radio]"),
        audioBtn: q("[data-gta-audio]"),
        statsBtn: q("[data-gta-stats-toggle]")
    };

    const radarCtx = els.radar ? els.radar.getContext("2d") : null;
    let toastTimer = 0;
    let hudHidden = false;
    let statsVisible = true;

    const showToast = (msg, sec = 2.4) => {
        if (!els.toast) return;
        els.toast.textContent = msg;
        els.toast.hidden = false;
        toastTimer = sec;
    };

    const setLoader = (text, pct, done = false) => {
        if (els.loaderText && text) els.loaderText.textContent = text;
        if (els.loaderFill && pct !== undefined) els.loaderFill.style.width = `${Math.max(5, Math.min(100, pct))}%`;
        if (els.loader && done) els.loader.hidden = true;
    };

    const toggleSettings = (force) => {
        if (!els.settings || !els.settingsToggle) return;
        const open = force !== undefined ? force : els.settings.hidden;
        els.settings.hidden = !open;
        els.settingsToggle.setAttribute("aria-expanded", String(open));
    };

    const setActiveGroup = (attr, val) => {
        for (const btn of root.querySelectorAll(`[${attr}]`)) {
            btn.setAttribute("aria-pressed", String(btn.getAttribute(attr) === String(val)));
        }
    };

    const listeners = [];
    const bind = (el, ev, fn) => {
        if (!el) return;
        el.addEventListener(ev, fn);
        listeners.push([el, ev, fn]);
    };

    bind(els.settingsToggle, "click", () => toggleSettings());

    for (const btn of root.querySelectorAll("[data-gta-time]")) {
        bind(btn, "click", () => {
            const v = btn.getAttribute("data-gta-time");
            setActiveGroup("data-gta-time", v);
            if (callbacks.onTime) callbacks.onTime(v);
        });
    }
    for (const btn of root.querySelectorAll("[data-gta-weather]")) {
        bind(btn, "click", () => {
            const v = btn.getAttribute("data-gta-weather");
            setActiveGroup("data-gta-weather", v);
            if (callbacks.onWeather) callbacks.onWeather(v);
        });
    }
    for (const btn of root.querySelectorAll("[data-gta-quality]")) {
        bind(btn, "click", () => {
            const v = btn.getAttribute("data-gta-quality");
            setActiveGroup("data-gta-quality", v);
            if (callbacks.onQuality) callbacks.onQuality(v);
        });
    }
    for (const btn of root.querySelectorAll("[data-gta-gps]")) {
        bind(btn, "click", () => {
            const v = btn.getAttribute("data-gta-gps");
            setActiveGroup("data-gta-gps", v);
            if (callbacks.onGps) callbacks.onGps(v);
        });
    }
    for (const btn of root.querySelectorAll("[data-gta-spawn]")) {
        bind(btn, "click", () => {
            if (callbacks.onSpawnCar) callbacks.onSpawnCar(btn.getAttribute("data-gta-spawn"));
            toggleSettings(false);
        });
    }
    bind(q("[data-gta-cam-cycle]"), "click", () => {
        if (callbacks.onCamCycle) callbacks.onCamCycle();
    });
    bind(els.radioBtn, "click", () => {
        if (callbacks.onRadioToggle) callbacks.onRadioToggle();
    });
    bind(els.audioBtn, "click", () => {
        if (callbacks.onAudioToggle) callbacks.onAudioToggle();
    });
    bind(els.statsBtn, "click", () => {
        statsVisible = !statsVisible;
        if (els.stats) els.stats.hidden = !statsVisible;
        if (els.statsBtn) els.statsBtn.setAttribute("aria-pressed", String(statsVisible));
    });
    bind(q("[data-gta-reset]"), "click", () => {
        if (callbacks.onReset) callbacks.onReset();
        toggleSettings(false);
    });

    const toggleHudHidden = () => {
        hudHidden = !hudHidden;
        root.classList.toggle("gta-hud-hidden", hudHidden);
    };

    const toggleStats = () => {
        statsVisible = !statsVisible;
        if (els.stats) els.stats.hidden = !statsVisible;
        if (els.statsBtn) els.statsBtn.setAttribute("aria-pressed", String(statsVisible));
    };

    const drawRadar = (snap) => {
        if (!radarCtx || !els.radar) return;
        const w = els.radar.width;
        const h = els.radar.height;
        const hw = w * 0.5;
        const hh = h * 0.5;
        const scale = 0.58;
        const px = snap.px;
        const pz = snap.pz;
        const yaw = snap.headingYaw;

        radarCtx.fillStyle = "#18202c";
        radarCtx.fillRect(0, 0, w, h);

        radarCtx.save();
        radarCtx.translate(hw, hh);
        radarCtx.rotate(yaw);

        const ox0 = -(-420 - px) * scale;
        const oz0 = -(286 - pz) * scale;
        const ox1 = -(420 - px) * scale;
        const oz1 = -(480 - pz) * scale;
        radarCtx.fillStyle = "#123f63";
        radarCtx.fillRect(Math.min(ox0, ox1), Math.min(oz0, oz1), Math.abs(ox1 - ox0), Math.abs(oz1 - oz0));

        const hx0 = -(-420 - px) * scale;
        const hz0 = -(-400 - pz) * scale;
        const hx1 = -(420 - px) * scale;
        const hz1 = -(-278 - pz) * scale;
        radarCtx.fillStyle = "#223326";
        radarCtx.fillRect(Math.min(hx0, hx1), Math.min(hz0, hz1), Math.abs(hx1 - hx0), Math.abs(hz1 - hz0));

        radarCtx.strokeStyle = "#4b5563";
        radarCtx.lineWidth = 9.5;
        radarCtx.lineCap = "square";
        radarCtx.beginPath();
        const lxA = -(-278 - px) * scale;
        const lxB = -(278 - px) * scale;
        for (let i = 0; i < Z_ROADS.length; i += 1) {
            const ry = -(Z_ROADS[i] - pz) * scale;
            radarCtx.moveTo(lxA, ry);
            radarCtx.lineTo(lxB, ry);
        }
        const lyA = -(-278 - pz) * scale;
        const lyB = -(278 - pz) * scale;
        for (let i = 0; i < X_ROADS.length; i += 1) {
            const rx = -(X_ROADS[i] - px) * scale;
            radarCtx.moveTo(rx, lyA);
            radarCtx.lineTo(rx, lyB);
        }
        const dx0 = -(0 - px) * scale;
        radarCtx.moveTo(dx0, -(-304 - pz) * scale);
        radarCtx.lineTo(dx0, -(-270 - pz) * scale);
        radarCtx.stroke();

        if (snap.gpsPoints && snap.gpsPoints.length > 1) {
            radarCtx.strokeStyle = "#facc15";
            radarCtx.lineWidth = 3.2;
            radarCtx.beginPath();
            for (let i = 0; i < snap.gpsPoints.length; i += 1) {
                const gx = -(snap.gpsPoints[i].x - px) * scale;
                const gy = -(snap.gpsPoints[i].z - pz) * scale;
                if (i === 0) radarCtx.moveTo(gx, gy);
                else radarCtx.lineTo(gx, gy);
            }
            radarCtx.stroke();
            const last = snap.gpsPoints[snap.gpsPoints.length - 1];
            radarCtx.fillStyle = "#fde047";
            radarCtx.beginPath();
            radarCtx.arc(-(last.x - px) * scale, -(last.z - pz) * scale, 4.5, 0, Math.PI * 2);
            radarCtx.fill();
        }

        if (snap.parkedCars) {
            radarCtx.fillStyle = "#38bdf8";
            for (let i = 0; i < snap.parkedCars.length; i += 1) {
                const c = snap.parkedCars[i];
                radarCtx.fillRect(-(c.x - px) * scale - 2.5, -(c.z - pz) * scale - 2.5, 5, 5);
            }
        }

        if (snap.civCars) {
            radarCtx.fillStyle = "rgba(226, 232, 240, 0.55)";
            for (let i = 0; i < snap.civCars.length; i += 1) {
                const c = snap.civCars[i];
                radarCtx.fillRect(-(c.pos.x - px) * scale - 1.8, -(c.pos.z - pz) * scale - 1.8, 3.6, 3.6);
            }
        }

        radarCtx.restore();

        radarCtx.fillStyle = "#ffffff";
        radarCtx.strokeStyle = "#0f172a";
        radarCtx.lineWidth = 1.6;
        radarCtx.beginPath();
        radarCtx.moveTo(hw, hh - 7);
        radarCtx.lineTo(hw + 5.5, hh + 6);
        radarCtx.lineTo(hw, hh + 3);
        radarCtx.lineTo(hw - 5.5, hh + 6);
        radarCtx.closePath();
        radarCtx.fill();
        radarCtx.stroke();
    };

    const prev = {};
    let radarAcc = 1;
    const setText = (key, el, val) => {
        if (!el || prev[key] === val) return;
        prev[key] = val;
        el.textContent = val;
    };
    const setWidth = (key, el, pct) => {
        const clamped = Math.round(Math.max(0, Math.min(100, pct)));
        if (!el || prev[key] === clamped) return;
        prev[key] = clamped;
        el.style.width = `${clamped}%`;
    };

    const sync = (dt, snap) => {
        if (toastTimer > 0) {
            toastTimer -= dt;
            if (toastTimer <= 0 && els.toast) els.toast.hidden = true;
        }
        setText("fps", els.fps, `${snap.fps} FPS`);
        setText("mode", els.mode, snap.isDriving ? snap.vehicleName.toUpperCase() : "ON FOOT");
        setText("draws", els.draws, `${snap.drawCalls} draws`);
        setText("scale", els.scale, `${Math.round(snap.scale * 100)}% res`);
        const cashVal = Math.round(snap.cash);
        if (els.cash && prev.cash !== cashVal) {
            prev.cash = cashVal;
            els.cash.textContent = formatCash(cashVal);
        }
        setText("district", els.district, snap.district);
        setText("street", els.street, snap.street);
        setWidth("hp", els.hp, snap.hp);
        setWidth("armor", els.armor, snap.armor);
        setWidth("nitro", els.nitro, snap.nitro);

        if (els.speedo && prev.driving !== snap.isDriving) {
            prev.driving = snap.isDriving;
            els.speedo.hidden = !snap.isDriving;
        }
        setText("mph", els.mph, String(snap.mph || 0));
        setText("gear", els.gear, snap.gear || "D1");

        if (els.prompt && prev.prompt !== snap.promptText) {
            prev.prompt = snap.promptText;
            if (snap.promptText) {
                els.prompt.textContent = snap.promptText;
                els.prompt.hidden = false;
            } else {
                els.prompt.hidden = true;
            }
        }

        const gpsTxt = snap.gpsMiles > 0.01 ? `${snap.gpsMiles.toFixed(2)} mi` : "";
        if (els.gpsDist && prev.gps !== gpsTxt) {
            prev.gps = gpsTxt;
            if (gpsTxt) {
                els.gpsDist.textContent = gpsTxt;
                els.gpsDist.hidden = false;
            } else {
                els.gpsDist.hidden = true;
            }
        }

        if (els.radioBtn && prev.radio !== snap.radioOn) {
            prev.radio = snap.radioOn;
            els.radioBtn.textContent = `Radio: ${snap.radioOn ? "On" : "Off"} (R)`;
            els.radioBtn.setAttribute("aria-pressed", String(snap.radioOn));
        }
        if (els.audioBtn && prev.muted !== snap.muted) {
            prev.muted = snap.muted;
            els.audioBtn.textContent = `Audio: ${snap.muted ? "Off" : "On"}`;
            els.audioBtn.setAttribute("aria-pressed", String(!snap.muted));
        }

        radarAcc += dt;
        if (radarAcc >= 0.066) {
            radarAcc = 0;
            drawRadar(snap);
        }
    };

    const setFallback = (msg) => {
        if (els.loader) els.loader.hidden = true;
        if (els.fallback) {
            if (msg) els.fallback.textContent = msg;
            els.fallback.hidden = false;
        }
    };

    const setLost = (visible) => {
        if (els.lost) els.lost.hidden = !visible;
    };

    const destroy = () => {
        for (const [el, ev, fn] of listeners) el.removeEventListener(ev, fn);
        listeners.length = 0;
    };

    return {
        setLoader,
        setFallback,
        setLost,
        setActiveGroup,
        showToast,
        toggleSettings,
        toggleHudHidden,
        toggleStats,
        sync,
        destroy
    };
}
