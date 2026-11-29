import {
    DOMAIN_OPTIONS,
    estimateMonthlyCost,
    filterAndSortModels,
    formatMetric,
    getModelScore,
    parseCustomAaJson
} from "./ai-metrics.js";
import { hitTestScatterPoint, renderScatterChart } from "./ai-chart.js";

const SNAPSHOT_URL = "./assets/data/aa-snapshot.json";

const state = {
    snapshot: null,
    activeTab: "leaderboard",
    query: "",
    domain: "intelligence",
    sortBy: "score",
    chartMode: "pareto",
    hoveredId: null,
    screenPoints: [],
    mediaGroup: "image",
    costInputM: 10,
    costCacheM: 2,
    costOutputM: 3
};

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function updateHeaderMeta() {
    const snap = state.snapshot;
    if (!snap) return;
    const statusBadge = document.getElementById("ai-sync-badge");
    const countEl = document.getElementById("ai-model-count");
    const versionEl = document.getElementById("ai-index-version");

    if (statusBadge) {
        if (snap.isSample) {
            statusBadge.textContent = "Sample Data • Jalankan GitHub Action Sync AA untuk data live";
            statusBadge.classList.add("is-sample");
        } else {
            const dateStr = snap.syncedAt ? new Date(snap.syncedAt).toLocaleString("id-ID") : "Live";
            statusBadge.textContent = `Live Free Snapshot • ${dateStr}`;
            statusBadge.classList.remove("is-sample");
        }
    }
    if (countEl) countEl.textContent = `${snap.languageModels?.length || 0} LLM`;
    if (versionEl) versionEl.textContent = `Intelligence Index v${snap.intelligenceIndexVersion ?? 5}`;
}

function renderLeaderboard() {
    const tbody = document.getElementById("ai-leaderboard-body");
    const emptyEl = document.getElementById("ai-leaderboard-empty");
    if (!tbody) return;

    const models = filterAndSortModels(state.snapshot?.languageModels || [], {
        query: state.query,
        domain: state.domain,
        sortBy: state.sortBy
    });

    const domainMeta = DOMAIN_OPTIONS.find((d) => d.key === state.domain) || DOMAIN_OPTIONS[0];
    const scoreHeader = document.getElementById("ai-col-score");
    if (scoreHeader) scoreHeader.textContent = domainMeta.label;

    if (models.length === 0) {
        tbody.replaceChildren();
        if (emptyEl) emptyEl.classList.remove("hidden");
        return;
    }
    if (emptyEl) emptyEl.classList.add("hidden");

    const maxScore = Math.max(10, ...models.map((m) => getModelScore(m, state.domain) || 0));
    const rows = models.map((m, idx) => {
        const tr = el("tr");
        tr.appendChild(el("td", "col-rank", String(idx + 1)));

        const modelCell = el("td", "col-model");
        const nameWrap = el("div", "model-name-wrap");
        const dot = el("span", "creator-dot");
        dot.style.backgroundColor = m.creator_color || "#38bdf8";
        nameWrap.appendChild(dot);
        const textWrap = el("div", "model-text");
        textWrap.appendChild(el("div", "model-title", m.name));
        textWrap.appendChild(el("div", "model-sub", `${m.creator}${m.release_date ? ` • ${m.release_date}` : ""}`));
        nameWrap.appendChild(textWrap);
        modelCell.appendChild(nameWrap);
        tr.appendChild(modelCell);

        const score = getModelScore(m, state.domain);
        const scoreCell = el("td", "col-score");
        const barWrap = el("div", "score-bar-wrap");
        barWrap.appendChild(el("span", "score-val", formatMetric(score, 1)));
        const track = el("div", "score-track");
        const fill = el("div", "score-fill");
        fill.style.width = score !== null ? `${Math.min(100, (score / maxScore) * 100)}%` : "0%";
        track.appendChild(fill);
        barWrap.appendChild(track);
        scoreCell.appendChild(barWrap);
        tr.appendChild(scoreCell);

        tr.appendChild(el("td", "num-cell", formatMetric(m.pricing?.input, 2, "$")));
        tr.appendChild(el("td", "num-cell", formatMetric(m.pricing?.output, 2, "$")));
        tr.appendChild(el("td", "num-cell", formatMetric(m.performance_v3?.output_tps, 1, "", " tok/s")));
        tr.appendChild(el("td", "num-cell", formatMetric(m.performance_v3?.ttft, 2, "", " s")));
        return tr;
    });

    tbody.replaceChildren(...rows);
}

function renderChart() {
    const canvas = document.getElementById("ai-scatter-canvas");
    if (!canvas || !state.snapshot) return;

    const models = filterAndSortModels(state.snapshot.languageModels || [], {
        query: state.query,
        domain: state.domain,
        sortBy: "score"
    });

    const domainMeta = DOMAIN_OPTIONS.find((d) => d.key === state.domain) || DOMAIN_OPTIONS[0];
    const isPareto = state.chartMode === "pareto";

    const points = models.map((m) => ({
        id: m.id || m.name,
        name: m.name,
        creator: m.creator,
        color: m.creator_color || "#38bdf8",
        x: isPareto ? m.pricing?.input : m.performance_v3?.ttft,
        y: isPareto ? getModelScore(m, state.domain) : m.performance_v3?.output_tps
    }));

    state.screenPoints = renderScatterChart(canvas, points, {
        xLabel: isPareto ? "Harga Input ($ / 1M token, makin kiri makin hemat)" : "TTFT (detik, makin kiri makin responsif)",
        yLabel: isPareto ? `${domainMeta.label} (makin atas makin cerdas)` : "Kecepatan Output (tok/s, makin atas makin cepat)",
        minimizeX: true,
        maximizeY: true,
        hoveredId: state.hoveredId
    });
}

function renderMediaArenas() {
    const container = document.getElementById("ai-media-grid");
    if (!container || !state.snapshot) return;

    const arenas = Object.entries(state.snapshot.mediaArenas || {})
        .filter(([, arena]) => arena.group === state.mediaGroup);

    if (arenas.length === 0) {
        container.replaceChildren(el("p", "empty-note", "Belum ada data arena untuk kategori ini."));
        return;
    }

    const cards = arenas.map(([, arena]) => {
        const card = el("div", "media-card");
        const header = el("div", "media-card-header");
        header.appendChild(el("h3", "media-card-title", arena.label));
        const badgeText = arena.metric === "elo" ? "Elo ± 95% CI" : arena.metric === "wer" ? "AA-WER (Lebih kecil lebih baik)" : "BBA / FDB / τ-Voice";
        header.appendChild(el("span", "media-metric-badge", badgeText));
        card.appendChild(header);

        const list = el("div", "media-list");
        const items = arena.items || [];
        const maxElo = Math.max(1300, ...items.map((it) => it.elo || 0));
        const minElo = Math.min(950, ...items.map((it) => it.elo || 1000));

        items.forEach((item, idx) => {
            const row = el("div", "media-row");
            const left = el("div", "media-row-left");
            left.appendChild(el("span", "media-rank", `#${idx + 1}`));
            const info = el("div");
            info.appendChild(el("div", "media-model-name", item.name));
            info.appendChild(el("div", "media-model-creator", item.creator));
            left.appendChild(info);
            row.appendChild(left);

            const right = el("div", "media-row-right");
            if (arena.metric === "elo") {
                const ciStr = item.ci_95 !== null && item.ci_95 !== undefined ? ` ± ${item.ci_95}` : "";
                right.appendChild(el("span", "media-score", `${formatMetric(item.elo, 0)}${ciStr}`));
                const barTrack = el("div", "media-bar-track");
                const barFill = el("div", "media-bar-fill");
                const pct = item.elo ? ((item.elo - minElo) / Math.max(1, maxElo - minElo)) * 100 : 0;
                barFill.style.width = `${Math.max(8, Math.min(100, pct))}%`;
                barTrack.appendChild(barFill);
                right.appendChild(barTrack);
            } else if (arena.metric === "wer") {
                right.appendChild(el("span", "media-score", item.aa_wer_index !== null ? `${(item.aa_wer_index * 100).toFixed(2)}% WER` : "—"));
            } else {
                const parts = [
                    `BBA ${formatMetric(item.bba_score, 2)}`,
                    `FDB ${formatMetric(item.fdb_score, 2)}`,
                    `τ-Voice ${formatMetric(item.tau_voice_score, 2)}`
                ].join(" • ");
                right.appendChild(el("span", "media-score-small", parts));
            }
            row.appendChild(right);
            list.appendChild(row);
        });

        card.appendChild(list);
        return card;
    });

    container.replaceChildren(...cards);
}

function renderCostEstimator() {
    const tbody = document.getElementById("ai-cost-body");
    if (!tbody || !state.snapshot) return;

    const models = filterAndSortModels(state.snapshot.languageModels || [], {
        query: state.query,
        domain: state.domain,
        sortBy: "input_price"
    });

    const rows = models.map((m) => {
        const total = estimateMonthlyCost(m, {
            inputM: state.costInputM,
            cacheM: state.costCacheM,
            outputM: state.costOutputM
        });
        const tr = el("tr");
        tr.appendChild(el("td", "col-model", `${m.name} (${m.creator})`));
        tr.appendChild(el("td", "num-cell", formatMetric(m.pricing?.input, 3, "$")));
        tr.appendChild(el("td", "num-cell", formatMetric(m.pricing?.cache_hit, 4, "$")));
        tr.appendChild(el("td", "num-cell", formatMetric(m.pricing?.output, 3, "$")));
        tr.appendChild(el("td", "num-cell cost-total", formatMetric(total, 2, "$")));
        return tr;
    });

    tbody.replaceChildren(...rows);
}

function renderActiveTab() {
    document.querySelectorAll(".ai-tab-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });
    document.querySelectorAll(".ai-tab-panel").forEach((panel) => {
        panel.classList.toggle("hidden", panel.id !== `tab-${state.activeTab}`);
    });

    if (state.activeTab === "leaderboard") renderLeaderboard();
    if (state.activeTab === "charts") renderChart();
    if (state.activeTab === "media") renderMediaArenas();
    if (state.activeTab === "cost") renderCostEstimator();
}

function setupControls() {
    const domainSelect = document.getElementById("ai-domain-select");
    if (domainSelect) {
        domainSelect.replaceChildren(
            ...DOMAIN_OPTIONS.map((opt) => {
                const o = document.createElement("option");
                o.value = opt.key;
                o.textContent = opt.label;
                return o;
            })
        );
        domainSelect.addEventListener("change", (e) => {
            state.domain = e.target.value;
            renderActiveTab();
        });
    }

    const searchInput = document.getElementById("ai-search-input");
    if (searchInput) {
        searchInput.addEventListener("input", (e) => {
            state.query = e.target.value;
            renderActiveTab();
        });
    }

    const sortSelect = document.getElementById("ai-sort-select");
    if (sortSelect) {
        sortSelect.addEventListener("change", (e) => {
            state.sortBy = e.target.value;
            renderLeaderboard();
        });
    }

    document.querySelectorAll(".ai-tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.activeTab = btn.dataset.tab;
            renderActiveTab();
        });
    });

    document.querySelectorAll(".ai-chart-mode-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.chartMode = btn.dataset.mode;
            document.querySelectorAll(".ai-chart-mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
            renderChart();
        });
    });

    document.querySelectorAll(".ai-media-subtab").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.mediaGroup = btn.dataset.group;
            document.querySelectorAll(".ai-media-subtab").forEach((b) => b.classList.toggle("active", b === btn));
            renderMediaArenas();
        });
    });

    const canvas = document.getElementById("ai-scatter-canvas");
    const tooltip = document.getElementById("ai-chart-tooltip");
    if (canvas && tooltip) {
        canvas.addEventListener("mousemove", (e) => {
            const rect = canvas.getBoundingClientRect();
            const hit = hitTestScatterPoint(state.screenPoints, e.clientX - rect.left, e.clientY - rect.top);
            const prev = state.hoveredId;
            state.hoveredId = hit ? hit.id : null;
            if (hit) {
                tooltip.textContent = `${hit.name} (${hit.creator}) • X: ${hit.x.toFixed(2)} • Y: ${hit.y.toFixed(1)}${hit.isPareto ? " ★ Pareto" : ""}`;
                tooltip.classList.remove("hidden");
            } else {
                tooltip.classList.add("hidden");
            }
            if (prev !== state.hoveredId) renderChart();
        });
        canvas.addEventListener("mouseleave", () => {
            state.hoveredId = null;
            tooltip.classList.add("hidden");
            renderChart();
        });
    }

    const bindCostInput = (id, key) => {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener("input", () => {
            const num = parseFloat(input.value);
            state[key] = Number.isFinite(num) && num >= 0 ? num : 0;
            renderCostEstimator();
        });
    };
    bindCostInput("cost-input-m", "costInputM");
    bindCostInput("cost-cache-m", "costCacheM");
    bindCostInput("cost-output-m", "costOutputM");

    const openImportBtn = document.getElementById("ai-open-import");
    const modal = document.getElementById("ai-import-modal");
    const closeImportBtn = document.getElementById("ai-close-import");
    const applyImportBtn = document.getElementById("ai-apply-import");
    const importText = document.getElementById("ai-import-text");
    const importError = document.getElementById("ai-import-error");

    if (openImportBtn && modal) {
        openImportBtn.addEventListener("click", () => {
            if (importError) importError.classList.add("hidden");
            modal.classList.remove("hidden");
        });
    }
    if (closeImportBtn && modal) {
        closeImportBtn.addEventListener("click", () => modal.classList.add("hidden"));
    }
    if (applyImportBtn && importText && modal) {
        applyImportBtn.addEventListener("click", () => {
            try {
                state.snapshot = parseCustomAaJson(importText.value);
                modal.classList.add("hidden");
                updateHeaderMeta();
                renderActiveTab();
            } catch (err) {
                if (importError) {
                    importError.textContent = err.message;
                    importError.classList.remove("hidden");
                }
            }
        });
    }

    window.addEventListener("resize", () => {
        if (state.activeTab === "charts") renderChart();
    });
}

async function init() {
    setupControls();
    try {
        const res = await fetch(SNAPSHOT_URL, { cache: "no-store" });
        if (!res.ok) throw new Error(`Gagal memuat snapshot (${res.status})`);
        state.snapshot = await res.json();
        updateHeaderMeta();
        renderActiveTab();
    } catch (err) {
        const badge = document.getElementById("ai-sync-badge");
        if (badge) badge.textContent = `Error: ${err.message}`;
    }
}

init();
