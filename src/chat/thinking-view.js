export const STEP_LABELS = Object.freeze({
    understand: "Memahami soal",
    explore: "Mencoba beberapa kemungkinan",
    verify: "Memeriksa ulang langkah",
    conclude: "Menyusun jawaban akhir",
    retry: "Mencari pendekatan lain",
    simplify: "Menyederhanakan jawaban"
});

const MIN_SAVED_MS = 2000;

export function formatSeconds(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    if (s < 60) return `${s} dtk`;
    const m = Math.floor(s / 60);
    const rest = s % 60;
    return rest ? `${m} mnt ${rest} dtk` : `${m} mnt`;
}

export function createThinkingTracker({ now = () => Date.now() } = {}) {
    let startedAt = now();
    let steps = [];

    const add = (key) => {
        const label = STEP_LABELS[key];
        if (!label || steps[steps.length - 1] === label) return;
        if (key !== "retry" && key !== "simplify" && steps.includes(label)) return;
        steps.push(label);
    };

    return {
        start() {
            startedAt = now();
            steps = [];
        },
        progress(stage) {
            add(stage || "understand");
        },
        retry(simplified) {
            add(simplified ? "simplify" : "retry");
        },
        snapshot() {
            return { seconds: Math.floor((now() - startedAt) / 1000), steps: [...steps] };
        },
        finish() {
            const ms = now() - startedAt;
            if (ms < MIN_SAVED_MS && steps.length === 0) return null;
            return { seconds: Math.max(1, Math.round(ms / 1000)), steps: [...steps] };
        }
    };
}

function ensurePart(panel, selector, tag, className) {
    let el = panel.querySelector(selector);
    if (!el) {
        el = panel.ownerDocument.createElement(tag);
        el.className = className;
    }
    return el;
}

export function updateThinkingPanel(panel, { seconds, steps }, live) {
    if (!panel) return;
    const doc = panel.ownerDocument;
    if (panel.tagName !== "DETAILS") {
        const current = steps[steps.length - 1] || "Berpikir";
        panel.textContent = `${current} · ${formatSeconds(seconds)}`;
        return;
    }
    const summary = ensurePart(panel, ".thinking-summary", "summary", "thinking-summary");
    const label = ensurePart(summary, ".thinking-label", "span", "thinking-label");
    const time = ensurePart(summary, ".thinking-time", "span", "thinking-time");
    const list = ensurePart(panel, ".thinking-steps", "ol", "thinking-steps");
    if (!summary.parentNode) panel.appendChild(summary);
    if (!label.parentNode) summary.appendChild(label);
    if (!time.parentNode) summary.appendChild(time);
    if (!list.parentNode) panel.appendChild(list);
    panel.classList.toggle("is-live", Boolean(live));
    if (live) {
        label.textContent = steps[steps.length - 1] || "Berpikir";
        time.textContent = formatSeconds(seconds);
    } else {
        label.textContent = `Berpikir selama ${formatSeconds(seconds)}`;
        time.textContent = "";
    }
    list.replaceChildren(...steps.map((step, i) => {
        const li = doc.createElement("li");
        li.textContent = step;
        if (live && i === steps.length - 1) li.className = "is-current";
        return li;
    }));
    list.hidden = steps.length === 0;
}

export function buildThinkingSummary(doc, thinking) {
    const panel = doc.createElement("details");
    panel.className = "thinking-panel";
    updateThinkingPanel(panel, { seconds: thinking.seconds || 0, steps: Array.isArray(thinking.steps) ? thinking.steps : [] }, false);
    return panel;
}
