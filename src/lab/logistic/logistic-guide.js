export const LOGISTIC_GUIDE_ITEMS = [
    {
        title: "Kenapa pakai Sigmoid, bukan garis lurus?",
        q: "Bedanya dengan Linear?",
        a: "Garis lurus bisa memberi angka negatif atau ratusan. Sigmoid σ(z) = 1 / (1 + e⁻ᶻ) memeras skor mentah z agar selalu berada di rentang 0 sampai 1 sebagai probabilitas."
    },
    {
        title: "Kenalan dengan simbol x, w, b, z, dan e",
        q: "Simbolnya dari mana?",
        a: "x adalah input, w₁/w₂ (slope) & b (intercept) adalah bobot yang dicari, z = w₁·x₁ + w₂·x₂ + b adalah skor mentah, dan e ≈ 2.718 adalah bilangan Euler (konstanta tetap seperti π)."
    },
    {
        title: "Kenapa saat w = 0 dan b = 0 semua peluang 50%?",
        q: "Masuk akal kah?",
        a: "Urutan hitungnya z = b + (w·x). Saat semua bobot nol, z = 0 untuk semua data sehingga σ(0) = 1 / (1 + 1) = 0.5. Model belum belajar apa-apa, seperti tebak koin 50-50."
    },
    {
        title: "Kenapa pakai ln dan apa itu Log Loss?",
        q: "Kenapa loss harus turun?",
        a: "Log Loss = -ln(p) jika y = 1 dan -ln(1 - p) jika y = 0. Fungsi ln menghukum berat model yang terlalu percaya diri tapi salah (p = 0.01 memberi penalti 4.6). Makin kecil loss, makin pintar model."
    },
    {
        title: "Gradien, tanda kurung BODMAS, & Learning Rate (η)",
        q: "Bagaimana bobot berubah?",
        a: "Gradien memberi arah perbaikan: g_w = (p̂ - y) · x (hitung dalam kurung dulu!). Bobot diperbarui lewat w_baru = w_lama - η · g, dengan η mengatur besar langkah belajar."
    }
];

export const LOGISTIC_CHALLENGES = [
    {
        id: "start-zero",
        label: "1. Mulai dari Nol (4 Data 1D)",
        desc: "Muat 4 data (-1, 0, 1, 2), atur w₁ = w₂ = b = 0, mode 1D Sigmoid. Amati peluang flat 50% & Loss = 0.6931."
    },
    {
        id: "step-one",
        label: "2. Lakukan 1 Langkah Belajar",
        desc: "Jalankan 1 iterasi Gradient Descent (η = 0.1) agar w₁ naik dari 0 ke +0.05 dan loss mulai turun."
    },
    {
        id: "high-lr",
        label: "3. Uji Learning Rate Besar (η = 0.9)",
        desc: "Bandingkan langkah belajar besar: kurva sigmoid makin cepat curam memisahkan kelas 0 dan kelas 1."
    }
];

export function renderLogisticGuide(container, callbacks = {}) {
    if (!container) return;
    const cardsHtml = LOGISTIC_GUIDE_ITEMS.map((item) => `
        <div class="log-guide-item">
            <div class="log-guide-item-title">${item.title}</div>
            <div class="log-guide-row">
                <span class="log-guide-q">${item.q}</span>
                <span class="log-guide-a">${item.a}</span>
            </div>
        </div>
    `).join("");

    const challengesHtml = LOGISTIC_CHALLENGES.map((ch) => `
        <button type="button" class="log-challenge-btn" data-challenge="${ch.id}">
            <span class="log-challenge-title">${ch.label}</span>
            <span class="log-challenge-desc">${ch.desc}</span>
        </button>
    `).join("");

    container.innerHTML = `
        <div class="log-card-title">
            <span>Panduan Pemula dari Nol &amp; Tantangan Interaktif</span>
            <a href="/math/ai/12" class="log-guide-link">Latihan Hitung Manual (/math/ai/12) &rarr;</a>
        </div>
        <div id="log-guide-status" class="log-guide-status"></div>
        <div class="log-guide-split">
            <div class="log-guide-list">${cardsHtml}</div>
            <div class="log-challenge-col">
                <div class="log-challenge-head">Coba Tantangan Step-by-Step</div>
                <div class="log-challenge-list">${challengesHtml}</div>
            </div>
        </div>
    `;

    container.querySelectorAll(".log-challenge-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-challenge");
            if (id === "start-zero" && callbacks.onStartZero) callbacks.onStartZero();
            else if (id === "step-one" && callbacks.onStepOne) callbacks.onStepOne();
            else if (id === "high-lr" && callbacks.onHighLr) callbacks.onHighLr();
        });
    });
}

export function updateLogisticGuideStatus(container, state, loss, pointCount) {
    if (!container) return;
    const el = container.querySelector("#log-guide-status");
    if (!el) return;
    if (!pointCount) {
        el.textContent = "Kanvas kosong: klik kanvas untuk menambah titik atau pilih preset Latihan 4 Baris (1D).";
        return;
    }
    const isZero = Math.abs(state.w1) < 1e-6 && Math.abs(state.w2) < 1e-6 && Math.abs(state.b) < 1e-6;
    if (isZero) {
        el.textContent = `Status saat ini: w₁ = 0, w₂ = 0, b = 0 -> semua skor z = 0, peluang netral 50%, dan Log Loss = ${loss.toFixed(4)} (ln 2 ≈ 0.6931). Klik "Step 1" untuk melihat model mulai belajar!`;
        return;
    }
    el.textContent = `Status saat ini: z = ${state.w1.toFixed(2)}·x₁ + ${state.w2.toFixed(2)}·x₂ + ${state.b.toFixed(2)} | η = ${state.lr.toFixed(2)} | Log Loss = ${loss.toFixed(4)} pada ${pointCount} titik data.`;
}
