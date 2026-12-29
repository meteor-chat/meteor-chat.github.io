import { mountMeteorShell } from "../core/meteor-shell.js";
import { getDailyBundle, getLocalDateKey } from "./think-daily.js";
import { computeProfileMetrics, loadThinkProfile, readSudokuSummary, recordCaseAttempt } from "./think-profile.js";

export function el(doc, tag, className = "", text = "") {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null && text !== "") node.textContent = String(text);
    return node;
}

export function thinkSubLinks(activeId) {
    return [
        { label: "Overview", href: "/think", active: activeId === "overview" },
        { label: "Literacy L5", href: "/literacy", active: activeId === "literacy" },
        { label: "Radar Konsensus", href: "/radar", active: activeId === "radar" },
        { label: "Exoskeleton", href: "/exoskeleton", active: activeId === "exoskeleton" },
        { label: "Sudoku", href: "/sudoku", active: activeId === "sudoku" },
        { label: "Ladder", href: "/ladder", active: activeId === "ladder" }
    ];
}

export function setPressedGroup(buttons, activeEl) {
    for (const btn of buttons) {
        const on = btn === activeEl;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
}

const CONFIDENCE_OPTIONS = Object.freeze([
    { id: "ragu", label: "Ragu (40%)" },
    { id: "yakin", label: "Yakin (70%)" },
    { id: "sangat_yakin", label: "Sangat Yakin (95%)" }
]);

export function createConfidenceBar(doc, onSelect) {
    const wrap = el(doc, "div", "think-conf-wrap");
    const title = el(doc, "div", "think-axis-label", "Seberapa yakin Anda sebelum melihat pembahasan?");
    const bar = el(doc, "div", "think-conf-bar");
    const btns = [];

    for (const opt of CONFIDENCE_OPTIONS) {
        const btn = el(doc, "button", "think-mini-pill", opt.label);
        btn.type = "button";
        btn.dataset.conf = opt.id;
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => {
            if (btn.disabled) return;
            setPressedGroup(btns, btn);
            onSelect(opt.id);
        });
        btns.push(btn);
        bar.appendChild(btn);
    }

    wrap.append(title, bar);
    return { wrap, buttons: btns };
}

export function mountStandaloneArenaApp(
    doc,
    {
        axis,
        title,
        description,
        cases,
        mountView,
        autoMountShell = true,
        storage = null,
        dateKey = getLocalDateKey()
    }
) {
    if (autoMountShell) {
        mountMeteorShell(doc, { activeNav: "think", subLinks: thinkSubLinks(axis) });
    }

    const headerEl = doc.getElementById("arena-header");
    const barEl = doc.getElementById("arena-case-bar");
    const mountEl = doc.getElementById("arena-mount");
    if (!headerEl || !barEl || !mountEl) return null;

    const bundle = getDailyBundle(dateKey);
    const dailyId = axis === "literacy"
        ? bundle.literacyCase.id
        : axis === "radar"
            ? bundle.radarCase.id
            : bundle.exoskeletonCase.id;

    let activeCase = cases.find((c) => c.id === dailyId) || cases[0];
    try {
        const qCase = new URLSearchParams(doc.defaultView?.location?.search || "").get("case");
        if (qCase) {
            const match = cases.find((c) => c.id === qCase);
            if (match) activeCase = match;
        }
    } catch {}

    const statusPill = el(doc, "span", "think-meta-pill", "");

    function renderHeader() {
        headerEl.textContent = "";
        const metrics = computeProfileMetrics(loadThinkProfile(storage), readSudokuSummary(storage), dateKey);
        statusPill.textContent = `Kalibrasi: ${metrics.calibrationStatus}${metrics.calibrationPct !== null ? ` (${metrics.calibrationPct}%)` : ""}`;
        const row = el(doc, "div", "think-section-head");
        row.append(el(doc, "span", "think-eyebrow", "Meteor Think Arena"), statusPill);
        headerEl.append(
            row,
            el(doc, "h1", "think-hero-title", title),
            el(doc, "p", "think-arena-desc", description)
        );
    }

    function renderCaseBar() {
        const profile = loadThinkProfile(storage);
        const doneIds = new Set(profile[axis]?.completedIds || []);
        barEl.textContent = "";
        cases.forEach((c, idx) => {
            const tag = c.id === dailyId ? " · Harian" : "";
            const check = doneIds.has(c.id) ? " ✓" : "";
            const chip = el(
                doc,
                "button",
                `think-case-chip${c.id === activeCase.id ? " active" : ""}${doneIds.has(c.id) ? " completed" : ""}`,
                `Kasus ${idx + 1}${tag}${check}`
            );
            chip.type = "button";
            chip.dataset.caseId = c.id;
            chip.addEventListener("click", () => {
                activeCase = c;
                renderCaseBar();
                renderActiveView();
            });
            barEl.appendChild(chip);
        });
    }

    function renderActiveView() {
        mountView(mountEl, activeCase, {
            doc,
            onComplete: (payload) => {
                const { isFirstCompletion } = recordCaseAttempt(payload, storage, dateKey);
                renderHeader();
                renderCaseBar();
                if (!isFirstCompletion) {
                    const note = el(doc, "div", "think-feedback", "Kasus ini sudah tercatat sebelumnya. Skor ulang ditampilkan tanpa menggelembungkan statistik profil.");
                    mountEl.appendChild(note);
                }
            }
        });
    }

    renderHeader();
    renderCaseBar();
    renderActiveView();
    return {
        getActiveCase: () => activeCase,
        selectCase: (id) => {
            const match = cases.find((c) => c.id === id);
            if (!match) return;
            activeCase = match;
            renderCaseBar();
            renderActiveView();
        }
    };
}
