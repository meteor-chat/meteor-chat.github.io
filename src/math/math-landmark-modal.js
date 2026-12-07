import { getLandmarkFormula } from "./math-landmark-formulas.js";
import { LANDMARK_KATEX_HTML } from "./math-landmark-katex.js";
import { getScientistsForLandmark } from "./math-scientists.js";

let overlayEl = null;
let keydownBound = false;
let lastTriggerEl = null;

function el(tag, className, attrs = {}) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
            node.setAttribute(k, String(v));
        }
    }
    return node;
}

export function closeLandmarkModal() {
    if (!overlayEl || overlayEl.classList.contains("hidden")) return;
    overlayEl.classList.add("hidden");
    overlayEl.setAttribute("aria-hidden", "true");
    if (typeof document !== "undefined" && document.body) {
        document.body.classList.remove("sci-modal-open");
    }
    if (lastTriggerEl && lastTriggerEl.isConnected && typeof lastTriggerEl.focus === "function") {
        lastTriggerEl.focus();
    }
    lastTriggerEl = null;
}

function ensureOverlay() {
    if (typeof document === "undefined") return null;
    if (overlayEl && overlayEl.isConnected) return overlayEl;

    overlayEl = el("div", "sci-landmark-overlay hidden", {
        id: "sci-landmark-modal",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "sci-landmark-title",
        "aria-hidden": "true"
    });
    overlayEl.addEventListener("click", (e) => {
        if (e.target === overlayEl) {
            closeLandmarkModal();
        }
    });
    document.body.appendChild(overlayEl);

    if (!keydownBound) {
        keydownBound = true;
        window.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && overlayEl && !overlayEl.classList.contains("hidden")) {
                e.preventDefault();
                closeLandmarkModal();
            }
        });
    }
    return overlayEl;
}

export function openLandmarkModal(landmarkKey, { activeScientistSlug = null, onSelectScientist = null, triggerEl = null } = {}) {
    const formula = getLandmarkFormula(landmarkKey);
    const host = ensureOverlay();
    if (!formula || !host) return;

    lastTriggerEl = triggerEl || document.activeElement;
    host.textContent = "";

    const dialog = el("div", "sci-landmark-dialog");

    const header = el("div", "sci-landmark-header");
    const badges = el("div", "sci-landmark-badges");
    const catBadge = el("span", "math-card-cat-badge", { "data-category": formula.category });
    catBadge.textContent = formula.category;
    const quickPill = el("span", "sci-landmark-pill");
    quickPill.textContent = "Kalkulator Cepat";
    badges.append(catBadge, quickPill);

    const closeBtn = el("button", "sci-landmark-close", {
        type: "button",
        id: "sci-landmark-close-btn",
        "aria-label": "Tutup kalkulator rumus"
    });
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => closeLandmarkModal());
    header.append(badges, closeBtn);

    const titleEl = el("h3", "sci-landmark-title", { id: "sci-landmark-title" });
    titleEl.textContent = formula.title;

    const summaryEl = el("p", "sci-landmark-summary");
    summaryEl.textContent = formula.summary;

    const eqBox = el("div", "sci-landmark-eq", { id: "sci-landmark-formula-display" });
    const preRendered = LANDMARK_KATEX_HTML[formula.key];
    if (preRendered) {
        eqBox.innerHTML = preRendered;
    } else {
        eqBox.textContent = formula.latex;
    }

    const calcSection = el("div", "sci-landmark-calc");
    const inputsGrid = el("div", "sci-landmark-inputs");
    const currentValues = {};
    const inputMap = {};

    (formula.inputs || []).forEach((spec) => {
        const wrap = el("div", "sci-landmark-field");
        const inputId = `sci-lm-in-${spec.id}`;
        const label = el("label", "sci-landmark-label", { for: inputId });
        label.textContent = spec.unit ? `${spec.label} (${spec.unit})` : spec.label;

        const input = el("input", "sci-landmark-input", {
            id: inputId,
            type: spec.type === "text" ? "text" : "text",
            inputmode: spec.type === "text" ? "text" : "decimal",
            autocomplete: "off",
            spellcheck: "false",
            value: spec.defaultValue
        });
        currentValues[spec.id] = spec.defaultValue;
        inputMap[spec.id] = input;
        wrap.append(label, input);
        inputsGrid.appendChild(wrap);
    });

    const resultBox = el("div", "sci-landmark-result", { "aria-live": "polite" });
    const resultLabel = el("span", "sci-landmark-result-label");
    const resultValue = el("div", "sci-landmark-result-value", { id: "sci-landmark-result-val" });
    const stepsList = el("ul", "sci-landmark-steps", { id: "sci-landmark-steps" });
    resultBox.append(resultLabel, resultValue, stepsList);

    const renderCalc = () => {
        const res = formula.compute(currentValues);
        stepsList.textContent = "";
        resultBox.classList.toggle("is-error", !res.ok);
        if (!res.ok) {
            resultLabel.textContent = "Input tidak valid";
            resultValue.textContent = res.error || "Periksa nilai masukan.";
            return;
        }
        resultLabel.textContent = res.resultLabel || "Hasil";
        resultValue.textContent = res.resultValue;
        (res.steps || []).forEach((step) => {
            const li = el("li", "sci-landmark-step-item");
            li.textContent = step;
            stepsList.appendChild(li);
        });
    };

    Object.entries(inputMap).forEach(([id, inputEl]) => {
        inputEl.addEventListener("input", () => {
            currentValues[id] = inputEl.value;
            renderCalc();
        });
    });

    calcSection.append(inputsGrid, resultBox);
    renderCalc();

    const varsSection = el("div", "sci-landmark-vars");
    const varsTitle = el("h4", "sci-landmark-sec-title");
    varsTitle.textContent = "Keterangan Variabel";
    const varsList = el("div", "sci-landmark-var-list");
    (formula.variables || []).forEach((v) => {
        const row = el("div", "sci-landmark-var-row");
        const sym = el("span", "sci-landmark-var-sym");
        sym.textContent = v.symbol;
        const desc = el("span", "sci-landmark-var-desc");
        desc.textContent = v.unit && v.unit !== "-" ? `${v.meaning} [${v.unit}]` : v.meaning;
        row.append(sym, desc);
        varsList.appendChild(row);
    });
    varsSection.append(varsTitle, varsList);

    const histBox = el("div", "sci-landmark-history");
    const srcLine = el("div", "sci-landmark-hist-src");
    const srcStrong = el("strong");
    srcStrong.textContent = "Sumber Primer: ";
    srcLine.append(srcStrong, document.createTextNode(formula.primarySource));

    const caveatLine = el("div", "sci-landmark-hist-caveat");
    const caveatStrong = el("strong");
    caveatStrong.textContent = "Catatan Sejarah: ";
    caveatLine.append(caveatStrong, document.createTextNode(formula.caveat));
    histBox.append(srcLine, caveatLine);

    const relatedEntries = getScientistsForLandmark(formula.key);
    let relatedSection = null;
    if (relatedEntries.length > 0) {
        relatedSection = el("div", "sci-landmark-related");
        const relTitle = el("h4", "sci-landmark-sec-title");
        relTitle.textContent = "Ilmuwan Terkait";
        const relList = el("div", "sci-landmark-related-list");

        relatedEntries.forEach(({ scientist, role }) => {
            const isCurrent = scientist.slug === activeScientistSlug;
            const pill = el("button", `sci-landmark-rel-btn${isCurrent ? " is-current" : ""}`, {
                type: "button",
                "data-related-scientist": scientist.slug
            });
            const nameSpan = el("span", "sci-landmark-rel-name");
            nameSpan.textContent = scientist.shortName || scientist.name;
            const roleSpan = el("span", "sci-landmark-rel-role");
            roleSpan.textContent = role;
            pill.append(nameSpan, roleSpan);
            pill.addEventListener("click", () => {
                closeLandmarkModal();
                if (!isCurrent && onSelectScientist) {
                    onSelectScientist(scientist.slug);
                }
            });
            relList.appendChild(pill);
        });
        relatedSection.append(relTitle, relList);
    }

    dialog.append(header, titleEl, summaryEl, eqBox, calcSection, varsSection, histBox);
    if (relatedSection) dialog.appendChild(relatedSection);
    host.appendChild(dialog);

    host.classList.remove("hidden");
    host.setAttribute("aria-hidden", "false");
    if (typeof document !== "undefined" && document.body) {
        document.body.classList.add("sci-modal-open");
    }
    closeBtn.focus();
}
