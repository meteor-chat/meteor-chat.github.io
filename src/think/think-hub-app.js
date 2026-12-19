import { renderHub } from "../core/hub-render.js";
import { mountMeteorShell } from "../core/meteor-shell.js";
import { setupCommandPalette } from "../core/command-palette.js";
import { getDailyBundle, getLocalDateKey } from "./think-daily.js";
import {
    computeProfileMetrics,
    loadThinkProfile,
    readSudokuSummary,
    recordCaseAttempt,
    resetThinkProfile
} from "./think-profile.js";
import { el, thinkSubLinks } from "./think-ui-shared.js";
import { mountLiteracyView } from "./think-views-literacy.js";
import { mountRadarView } from "./think-views-radar.js";
import { mountExoskeletonView } from "./think-views-exoskeleton.js";

const DAILY_STEPS = Object.freeze([
    { axis: "literacy", label: "1. Literasi PISA L5", mountFn: mountLiteracyView },
    { axis: "radar", label: "2. Radar Konsensus", mountFn: mountRadarView },
    { axis: "exoskeleton", label: "3. Audit Exoskeleton", mountFn: mountExoskeletonView }
]);

export function createThinkHubApp(
    doc = document,
    { autoMountShell = true, storage = null, dateKey = getLocalDateKey() } = {}
) {
    if (autoMountShell) {
        mountMeteorShell(doc, { activeNav: "think", subLinks: thinkSubLinks("overview") });
    } else {
        setupCommandPalette(doc);
    }

    const heroEl = doc.getElementById("think-hero");
    const profileEl = doc.getElementById("think-profile-mount");
    const dailyEl = doc.getElementById("think-daily-mount");
    if (!heroEl || !profileEl || !dailyEl) return null;

    const bundle = getDailyBundle(dateKey);
    let activeAxis = "literacy";
    let runnerExpanded = true;

    function getCaseForAxis(axis) {
        if (axis === "literacy") return bundle.literacyCase;
        if (axis === "radar") return bundle.radarCase;
        return bundle.exoskeletonCase;
    }

    function renderHero() {
        heroEl.textContent = "";
        const metrics = computeProfileMetrics(loadThinkProfile(storage), readSudokuSummary(storage), dateKey);
        heroEl.append(
            el(doc, "span", "think-eyebrow", "Cognitive Immunity Ecosystem · 100% Lokal & Deterministik"),
            el(doc, "h1", "think-hero-title", "Think - Pulihkan Otot Berpikir Kritis."),
            el(doc, "p", "think-hero-desc", "Bangun kembali ketahanan membaca teks panjang, kekebalan terhadap ilusi konsensus media sosial, serta kalibrasi metakognisi tanpa bergantung pada ringkasan instan.")
        );

        const actions = el(doc, "div", "think-hero-actions");
        const dailyCta = el(
            doc,
            "a",
            "think-btn think-btn-primary",
            `Paket Harian ${dateKey} (${metrics.dailyDoneSteps.length}/3)`
        );
        dailyCta.href = "#think-daily-mount";
        dailyCta.addEventListener("click", (e) => {
            e.preventDefault();
            runnerExpanded = true;
            renderDailyRunner();
            dailyEl.scrollIntoView?.({ behavior: "smooth" });
        });

        const streakPill = el(doc, "span", "think-meta-pill", `Streak Harian: ${metrics.dailyStreak} hari`);
        const sudokuLink = el(doc, "a", "think-btn", "Pemanasan: Daily Sudoku");
        sudokuLink.href = "/sudoku?mode=daily";

        actions.append(dailyCta, streakPill, sudokuLink);
        heroEl.appendChild(actions);
    }

    function renderProfile() {
        profileEl.textContent = "";
        const metrics = computeProfileMetrics(loadThinkProfile(storage), readSudokuSummary(storage), dateKey);
        const card = el(doc, "div", "think-card");

        const head = el(doc, "div", "think-section-head");
        head.append(
            el(doc, "h2", "think-section-title", "Profil Imunitas Kognitif (4 Sumbu)"),
            el(doc, "span", "think-meta-pill", `Total hari tuntas: ${metrics.totalDailyCompleted}`)
        );
        card.appendChild(head);

        const grid = el(doc, "div", "think-axes-grid");
        const tiles = [
            {
                label: "1. Literasi L5",
                val: metrics.literacyPct !== null ? `${metrics.literacyPct}%` : "--",
                sub: `${metrics.literacyCount} kasus selesai`
            },
            {
                label: "2. Radar Slop",
                val: metrics.radarPct !== null ? `${metrics.radarPct}%` : "--",
                sub: `${metrics.radarCount} audit · ${metrics.radarFalseAlarms} alarm palsu · ${metrics.radarMissedTraps} jebakan lolos`
            },
            {
                label: "3. Metakognisi",
                val: metrics.exoskeletonPct !== null ? `${metrics.exoskeletonPct}%` : "--",
                sub: `${metrics.exoskeletonCount} audit draf Think-First`
            },
            {
                label: "4. Logika Sudoku",
                val: `${metrics.sudokuWins} papan`,
                sub: `Streak Sudoku: ${metrics.sudokuStreak} hari`
            }
        ];

        for (const t of tiles) {
            const tile = el(doc, "div", "think-axis-tile");
            tile.append(
                el(doc, "div", "think-axis-label", t.label),
                el(doc, "div", "think-axis-val", t.val),
                el(doc, "div", "think-axis-sub", t.sub)
            );
            grid.appendChild(tile);
        }
        card.appendChild(grid);

        const calBanner = el(doc, "div", "think-cal-banner");
        const calText = metrics.calibrationPct !== null
            ? `Status Kalibrasi Keyakinan: ${metrics.calibrationStatus} (${metrics.calibrationPct}% akurat dari ${metrics.calibrationCount} sesi)`
            : `Status Kalibrasi Keyakinan: ${metrics.calibrationStatus} (${metrics.calibrationCount}/3 sesi tercatat)`;
        calBanner.appendChild(el(doc, "span", "", calText));

        const resetBtn = el(doc, "button", "think-btn think-btn-danger", "Reset Statistik Lokal");
        resetBtn.type = "button";
        resetBtn.id = "think-reset-btn";
        resetBtn.dataset.armed = "false";
        resetBtn.addEventListener("click", () => {
            if (resetBtn.dataset.armed !== "true") {
                resetBtn.dataset.armed = "true";
                resetBtn.textContent = "Klik Lagi untuk Konfirmasi Reset";
                return;
            }
            resetThinkProfile(storage);
            renderHero();
            renderProfile();
            renderDailyRunner();
        });
        calBanner.appendChild(resetBtn);
        card.appendChild(calBanner);

        profileEl.appendChild(card);
    }

    function renderDailyRunner() {
        dailyEl.textContent = "";
        const metrics = computeProfileMetrics(loadThinkProfile(storage), readSudokuSummary(storage), dateKey);
        const card = el(doc, "div", "think-card");

        const head = el(doc, "div", "think-section-head");
        const dailyCountEl = el(doc, "span", "think-meta-pill", `${metrics.dailyDoneSteps.length} / 3 langkah selesai`);
        dailyCountEl.id = "think-daily-count";
        head.append(
            el(doc, "h2", "think-section-title", `Paket Latihan Harian (${dateKey})`),
            dailyCountEl
        );
        card.appendChild(head);

        const tabs = el(doc, "div", "think-daily-tabs");
        for (const step of DAILY_STEPS) {
            const done = metrics.dailyDoneSteps.includes(step.axis);
            const btn = el(
                doc,
                "button",
                `think-daily-step-btn${activeAxis === step.axis ? " active" : ""}${done ? " done" : ""}`
            );
            btn.type = "button";
            btn.dataset.dailyTab = step.axis;
            btn.append(
                el(doc, "span", "", step.label),
                el(doc, "span", "think-meta-pill", done ? "Selesai ✓" : "Aktif")
            );
            btn.addEventListener("click", () => {
                activeAxis = step.axis;
                runnerExpanded = true;
                renderDailyRunner();
            });
            tabs.appendChild(btn);
        }
        card.appendChild(tabs);

        if (runnerExpanded) {
            const body = el(doc, "div", "think-section");
            body.id = "think-daily-body";
            const stepMeta = DAILY_STEPS.find((s) => s.axis === activeAxis) || DAILY_STEPS[0];
            stepMeta.mountFn(body, getCaseForAxis(stepMeta.axis), {
                doc,
                onComplete: (payload) => {
                    recordCaseAttempt(payload, storage, dateKey);
                    renderHero();
                    renderProfile();
                    const updatedMetrics = computeProfileMetrics(
                        loadThinkProfile(storage),
                        readSudokuSummary(storage),
                        dateKey
                    );
                    dailyCountEl.textContent = `${updatedMetrics.dailyDoneSteps.length} / 3 langkah selesai`;
                    for (const btn of tabs.querySelectorAll(".think-daily-step-btn")) {
                        const ax = btn.dataset.dailyTab;
                        const nowDone = updatedMetrics.dailyDoneSteps.includes(ax);
                        btn.classList.toggle("done", nowDone);
                        btn.lastElementChild.textContent = nowDone ? "Selesai ✓" : "Siap";
                    }
                    const nextStep = DAILY_STEPS.find((s) => !updatedMetrics.dailyDoneSteps.includes(s.axis));
                    if (nextStep) {
                        const jumpBtn = el(doc, "button", "think-btn think-btn-primary", `Lanjut ke ${nextStep.label}`);
                        jumpBtn.type = "button";
                        jumpBtn.addEventListener("click", () => {
                            activeAxis = nextStep.axis;
                            renderDailyRunner();
                        });
                        body.appendChild(jumpBtn);
                    }
                }
            });
            card.appendChild(body);
        }

        dailyEl.appendChild(card);
    }

    renderHero();
    renderProfile();
    renderDailyRunner();
    renderHub(doc, "think", "hub-grid");

    return {
        refresh: () => {
            renderHero();
            renderProfile();
            renderDailyRunner();
        }
    };
}

if (typeof document !== "undefined" && document.getElementById("think-hero")) {
    createThinkHubApp(document);
}
