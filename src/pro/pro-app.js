const PLAN_LABELS = {
    daily: "Harian (24 Jam) — Rp 1.500",
    weekly: "Mingguan (7 Hari) — Rp 5.000",
    monthly: "Bulanan (30 Hari) — Rp 15.000"
};

let selectedPlan = "weekly";

function formatExpiry(ms) {
    try {
        return new Date(ms).toLocaleString("id-ID", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    } catch {
        return String(ms);
    }
}

function setBanner(el, type, text) {
    if (!el) return;
    el.className = `pro-banner ${type ? `is-${type}` : ""}`;
    el.textContent = text;
    el.classList.remove("hidden");
}

function updateSelectedUI() {
    document.querySelectorAll(".pro-plan-card").forEach((card) => {
        const isSel = card.getAttribute("data-plan") === selectedPlan;
        card.classList.toggle("is-selected", isSel);
        card.setAttribute("aria-pressed", String(isSel));
    });
    const payBtn = document.getElementById("pro-pay-btn");
    if (payBtn) {
        payBtn.textContent = `Bayar via QRIS / GoPay (${PLAN_LABELS[selectedPlan] || selectedPlan})`;
    }
}

async function refreshProStatus() {
    const pill = document.getElementById("pro-status-pill");
    if (!pill) return;
    try {
        const res = await fetch("/api/billing/me", { credentials: "same-origin" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.active) {
            pill.classList.add("is-active");
            pill.textContent = `Pro Aktif (${data.codeHint || "MTR"}) • ${data.usedToday}/${data.dailyLimit} hari ini • s/d ${formatExpiry(data.proUntil)}`;
        } else {
            pill.classList.remove("is-active");
            pill.textContent = "Mode Gratis (:free pool)";
        }
    } catch {
        pill.textContent = "Status Pro: Offline / Lokal";
    }
}

async function pollOrderStatus(orderId) {
    const banner = document.getElementById("pro-checkout-msg");
    const box = document.getElementById("pro-issued-box");
    const codeEl = document.getElementById("pro-issued-code");
    try {
        const res = await fetch(`/api/billing/order-status?orderId=${encodeURIComponent(orderId)}`, { credentials: "same-origin" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "paid") {
            setBanner(banner, "ok", `Pembayaran lunas! Meteor Pro aktif sampai ${formatExpiry(data.proUntil)}.`);
            if (data.licenseCode && box && codeEl) {
                codeEl.textContent = data.licenseCode;
                box.classList.remove("hidden");
            }
            await refreshProStatus();
        } else if (data.status === "pending") {
            setBanner(banner, "warn", `Menunggu pembayaran untuk order ${orderId}. Jika baru saja membayar, klik "Cek Status Order".`);
        } else {
            setBanner(banner, "err", `Status transaksi ${orderId}: ${data.status}.`);
        }
    } catch {
        setBanner(banner, "err", "Gagal memeriksa status order.");
    }
}

export function initProPage() {
    document.querySelectorAll(".pro-plan-card").forEach((card) => {
        card.addEventListener("click", () => {
            selectedPlan = card.getAttribute("data-plan") || "weekly";
            updateSelectedUI();
        });
    });

    const checkoutForm = document.getElementById("pro-checkout-form");
    const payBtn = document.getElementById("pro-pay-btn");
    const checkoutMsg = document.getElementById("pro-checkout-msg");
    const emailInput = document.getElementById("pro-email-input");

    checkoutForm?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!payBtn) return;
        payBtn.disabled = true;
        setBanner(checkoutMsg, "warn", "Membuat transaksi QRIS / GoPay...");
        try {
            const res = await fetch("/api/billing/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    plan: selectedPlan,
                    email: (emailInput?.value || "").trim()
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.redirectUrl) {
                setBanner(checkoutMsg, "err", data?.error?.message || "Gagal membuat transaksi.");
                payBtn.disabled = false;
                return;
            }
            window.location.href = data.redirectUrl;
        } catch {
            setBanner(checkoutMsg, "err", "Endpoint billing (/api/billing/checkout) tidak tersedia di mode statis.");
            payBtn.disabled = false;
        }
    });

    const activateForm = document.getElementById("pro-activate-form");
    const codeInput = document.getElementById("pro-code-input");
    const activateMsg = document.getElementById("pro-activate-msg");
    activateForm?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = (codeInput?.value || "").trim();
        if (!code) {
            setBanner(activateMsg, "err", "Masukkan kode lisensi MTR-XXXX-XXXX-XXXX.");
            return;
        }
        try {
            const res = await fetch("/api/billing/activate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ code })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setBanner(activateMsg, "err", data?.error?.message || "Kode lisensi tidak valid.");
                return;
            }
            setBanner(activateMsg, "ok", `Kode ${data.codeHint} aktif! Berlaku sampai ${formatExpiry(data.proUntil)}.`);
            await refreshProStatus();
        } catch {
            setBanner(activateMsg, "err", "Gagal menghubungi server aktivasi.");
        }
    });

    const copyBtn = document.getElementById("pro-copy-code");
    copyBtn?.addEventListener("click", async () => {
        const codeText = document.getElementById("pro-issued-code")?.textContent || "";
        if (!codeText) return;
        try {
            await navigator.clipboard.writeText(codeText);
            copyBtn.textContent = "Tersalin";
        } catch {
            copyBtn.textContent = "Salin Manual";
        }
    });

    const checkBtn = document.getElementById("pro-check-order-btn");
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("order_id") || "";
    if (orderId) {
        if (checkBtn) {
            checkBtn.classList.remove("hidden");
            checkBtn.addEventListener("click", () => pollOrderStatus(orderId));
        }
        pollOrderStatus(orderId);
    }

    updateSelectedUI();
    refreshProStatus();
}

if (typeof document !== "undefined") {
    initProPage();
}
