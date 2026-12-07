export function formatDuration(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    if (!s) return "0:00";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
    const ss = String(sec).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function setBanner(el, type, text) {
    if (!el) return;
    el.className = `dl-banner ${type ? `is-${type}` : ""}`;
    el.textContent = text;
    el.classList.remove("hidden");
}

function hideBanner(el) {
    if (!el) return;
    el.classList.add("hidden");
}

async function refreshHealth(pillEl) {
    if (!pillEl) return;
    try {
        const res = await fetch("/api/dl/health", { credentials: "same-origin" });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
            pillEl.className = "dl-status-pill is-ok";
            pillEl.textContent = `Server Media Siap (${data.ytdlp || "yt-dlp"})`;
        } else if (res.status === 503) {
            pillEl.className = "dl-status-pill is-warn";
            pillEl.textContent = "Server Media Belum Dihubungkan";
        } else {
            pillEl.className = "dl-status-pill is-warn";
            pillEl.textContent = "Server Media Sedang Bangun";
        }
    } catch {
        pillEl.className = "dl-status-pill";
        pillEl.textContent = "Mode Preview Lokal";
    }
}

function renderResult(cardEl, info, originalUrl, msgEl) {
    const thumbEl = document.getElementById("dl-thumb");
    const titleEl = document.getElementById("dl-title");
    const submetaEl = document.getElementById("dl-submeta");
    const formatsEl = document.getElementById("dl-formats");
    if (!cardEl || !titleEl || !submetaEl || !formatsEl) return;

    if (thumbEl) {
        if (info.thumbnail) {
            thumbEl.src = info.thumbnail;
            thumbEl.classList.remove("hidden");
        } else {
            thumbEl.removeAttribute("src");
            thumbEl.classList.add("hidden");
        }
    }

    titleEl.textContent = info.title || "Media Siap Diunduh";
    submetaEl.textContent = "";

    const addChip = (iconCls, text) => {
        if (!text) return;
        const chip = document.createElement("span");
        chip.className = "dl-chip";
        const i = document.createElement("i");
        i.className = iconCls;
        i.setAttribute("aria-hidden", "true");
        chip.append(i, document.createTextNode(` ${text}`));
        submetaEl.appendChild(chip);
    };
    addChip("ri-user-line", info.uploader);
    addChip("ri-time-line", info.duration ? formatDuration(info.duration) : "");
    addChip("ri-video-line", info.extractor);

    formatsEl.textContent = "";
    const targetUrl = info.webpageUrl || originalUrl;
    const formats = Array.isArray(info.formats) ? info.formats : [];
    for (const fmt of formats) {
        const a = document.createElement("a");
        a.className = "dl-format-btn";
        a.href = `/api/dl/download?url=${encodeURIComponent(targetUrl)}&format=${encodeURIComponent(fmt.id)}`;
        a.rel = "noopener";

        const left = document.createElement("span");
        left.style.display = "inline-flex";
        left.style.alignItems = "center";
        left.style.gap = "8px";
        const icon = document.createElement("i");
        icon.className = fmt.kind === "audio" ? "ri-music-2-line" : "ri-video-download-line";
        icon.setAttribute("aria-hidden", "true");
        left.append(icon, document.createTextNode(fmt.label || fmt.id));

        const ext = document.createElement("span");
        ext.className = "dl-format-ext";
        ext.textContent = fmt.ext || "mp4";

        a.append(left, ext);
        a.addEventListener("click", () => {
            setBanner(msgEl, "ok", `Menyiapkan & mengunduh ${fmt.label}... Jangan tutup tab sampai browser mulai mengunduh.`);
        });
        formatsEl.appendChild(a);
    }

    cardEl.classList.remove("hidden");
}

export function initDlPage() {
    const form = document.getElementById("dl-form");
    const urlInput = document.getElementById("dl-url-input");
    const pasteBtn = document.getElementById("dl-paste-btn");
    const checkBtn = document.getElementById("dl-check-btn");
    const msgEl = document.getElementById("dl-msg");
    const resultCard = document.getElementById("dl-result-card");
    const statusPill = document.getElementById("dl-status-pill");

    pasteBtn?.addEventListener("click", async () => {
        if (!navigator.clipboard?.readText || !urlInput) return;
        try {
            const clip = (await navigator.clipboard.readText()).trim();
            if (clip) {
                urlInput.value = clip;
                urlInput.focus();
            }
        } catch {
            urlInput.focus();
        }
    });

    form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const url = (urlInput?.value || "").trim();
        if (!url) {
            setBanner(msgEl, "err", "Tempel tautan video terlebih dahulu.");
            return;
        }
        if (checkBtn) checkBtn.disabled = true;
        resultCard?.classList.add("hidden");
        setBanner(msgEl, "warn", "Mengambil metadata video... Jika server baru bangun dari sleep, proses ini bisa memakan waktu ~20-30 detik.");

        try {
            const res = await fetch("/api/dl/info", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setBanner(msgEl, "err", data?.error?.message || "Gagal mengambil info video.");
                return;
            }
            hideBanner(msgEl);
            renderResult(resultCard, data, url, msgEl);
        } catch {
            setBanner(msgEl, "err", "Gagal menghubungi server downloader (/api/dl/info).");
        } finally {
            if (checkBtn) checkBtn.disabled = false;
        }
    });

    refreshHealth(statusPill);
}

if (typeof document !== "undefined") {
    initDlPage();
}
