import { refs } from "../../core/dom-refs.js";
import { ELEMENTS, COMPARE_PRESETS } from "./math-calc-41-data.js";
import { compareElements } from "./math-calc-41-engine.js";
import { m, appendMathParts, renderTex } from "./math-calc-39-explain.js";
import { renderTopFormula41, renderPeriodicTableStage, renderPeriodicSteps } from "./math-calc-41-cards.js";

const VIEW_MODES = [
    { key: "block", parts: ["Blok (", m("s, p, d, f"), ")"] },
    { key: "category", parts: ["Kategori"] },
    { key: "radius", parts: ["Jari-Jari (", m("r"), ")"] },
    { key: "en", parts: ["Keelektronegatifan (", m("\\chi"), ")"] },
    { key: "ie", parts: ["Energi Ionisasi (", m("\\text{IE}_1"), ")"] },
    { key: "zeff", parts: ["Muatan Inti (", m("Z_{\\text{eff}}"), ")"] }
];

const RADIUS_MODES = [
    { key: "calc", label: "Calculated" },
    { key: "cov", label: "Covalent" },
    { key: "vdw", label: "van der Waals" }
];

const state = {
    zA: 55,
    zB: 9,
    activeSlot: "A",
    viewMode: "block",
    radiusMode: "calc",
    ieUnit: "kj"
};

function populateElementSelect(sel, selectedZ) {
    if (!sel) return;
    sel.textContent = "";
    ELEMENTS.forEach((el) => {
        const opt = document.createElement("option");
        opt.value = String(el.z);
        opt.textContent = `${el.z} ${el.sym} - ${el.name}`;
        if (el.z === selectedZ) opt.selected = true;
        sel.appendChild(opt);
    });
}

function buildControls(root) {
    const modeBar = root.querySelector("#math41-mode-bar");
    if (modeBar) {
        modeBar.textContent = "";
        VIEW_MODES.forEach((vm) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pt-pill-btn";
            btn.dataset.mode = vm.key;
            appendMathParts(btn, vm.parts);
            btn.addEventListener("click", () => {
                state.viewMode = vm.key;
                calculateMath41();
            });
            modeBar.appendChild(btn);
        });
    }

    const radBar = root.querySelector("#math41-radius-bar");
    if (radBar) {
        radBar.textContent = "";
        RADIUS_MODES.forEach((rm) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pt-sub-btn";
            btn.dataset.radius = rm.key;
            btn.textContent = rm.label;
            btn.addEventListener("click", () => {
                state.radiusMode = rm.key;
                calculateMath41();
            });
            radBar.appendChild(btn);
        });
    }

    const ieLbl = root.querySelector("#math41-lbl-ie-unit");
    if (ieLbl) {
        ieLbl.textContent = "";
        appendMathParts(ieLbl, ["Satuan ", m("\\text{IE}_1"), ":"]);
    }

    const unitBar = root.querySelector("#math41-unit-bar");
    if (unitBar) {
        unitBar.textContent = "";
        [
            { key: "kj", tex: "\\text{kJ/mol}" },
            { key: "ev", tex: "\\text{eV}" }
        ].forEach((u) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pt-sub-btn";
            btn.dataset.unit = u.key;
            renderTex(u.tex, btn, false);
            btn.addEventListener("click", () => {
                state.ieUnit = u.key;
                calculateMath41();
            });
            unitBar.appendChild(btn);
        });
    }

    const presetBar = root.querySelector("#math41-preset-bar");
    if (presetBar) {
        presetBar.textContent = "";
        COMPARE_PRESETS.forEach((pr) => {
            const elA = ELEMENTS[pr.zA - 1];
            const elB = ELEMENTS[pr.zB - 1];
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "pt-preset-btn";
            btn.dataset.preset = pr.id;
            renderTex(`\\mathrm{${elA.sym}} \\leftrightarrow \\mathrm{${elB.sym}}`, btn, false);
            btn.addEventListener("click", () => {
                state.zA = pr.zA;
                state.zB = pr.zB;
                state.activeSlot = "A";
                calculateMath41();
            });
            presetBar.appendChild(btn);
        });
    }

    const slotA = root.querySelector("#math41-slot-a");
    const slotB = root.querySelector("#math41-slot-b");
    if (slotA) {
        slotA.textContent = "";
        appendMathParts(slotA, ["Unsur ", m("A")]);
        slotA.addEventListener("click", () => {
            state.activeSlot = "A";
            syncControlStates(root);
        });
    }
    if (slotB) {
        slotB.textContent = "";
        appendMathParts(slotB, ["Unsur ", m("B")]);
        slotB.addEventListener("click", () => {
            state.activeSlot = "B";
            syncControlStates(root);
        });
    }

    const selA = root.querySelector("#math41-select-a");
    const selB = root.querySelector("#math41-select-b");
    populateElementSelect(selA, state.zA);
    populateElementSelect(selB, state.zB);
    if (selA) {
        selA.addEventListener("change", () => {
            state.zA = Number(selA.value) || 55;
            calculateMath41();
        });
    }
    if (selB) {
        selB.addEventListener("change", () => {
            state.zB = Number(selB.value) || 9;
            calculateMath41();
        });
    }

    const toggleBtn = root.querySelector("#math41-btn-explain-toggle");
    if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", "false");
        toggleBtn.addEventListener("click", () => {
            const open = root.classList.toggle("lr-explain-open");
            toggleBtn.setAttribute("aria-expanded", String(open));
            toggleBtn.classList.toggle("is-active", open);
            toggleBtn.textContent = open ? "Sembunyikan Penjelasan" : "Tampilkan Penjelasan";
        });
    }
}

function syncControlStates(root) {
    if (!root) return;
    root.querySelectorAll("#math41-mode-bar .pt-pill-btn").forEach((btn) => {
        const active = btn.dataset.mode === state.viewMode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
    });
    root.querySelectorAll("#math41-radius-bar .pt-sub-btn").forEach((btn) => {
        const active = btn.dataset.radius === state.radiusMode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
    });
    root.querySelectorAll("#math41-unit-bar .pt-sub-btn").forEach((btn) => {
        const active = btn.dataset.unit === state.ieUnit;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
    });
    root.querySelectorAll("#math41-preset-bar .pt-preset-btn").forEach((btn) => {
        const pr = COMPARE_PRESETS.find((p) => p.id === btn.dataset.preset);
        const active = Boolean(pr && pr.zA === state.zA && pr.zB === state.zB);
        btn.classList.toggle("is-active", active);
    });
    const slotA = root.querySelector("#math41-slot-a");
    const slotB = root.querySelector("#math41-slot-b");
    if (slotA) slotA.classList.toggle("is-active", state.activeSlot === "A");
    if (slotB) slotB.classList.toggle("is-active", state.activeSlot === "B");
    const selA = root.querySelector("#math41-select-a");
    const selB = root.querySelector("#math41-select-b");
    if (selA && selA.value !== String(state.zA)) selA.value = String(state.zA);
    if (selB && selB.value !== String(state.zB)) selB.value = String(state.zB);
}

function handleElementClick(z) {
    if (state.activeSlot === "A") {
        state.zA = z;
        state.activeSlot = "B";
    } else {
        state.zB = z;
        state.activeSlot = "A";
    }
    calculateMath41();
}

export function initMath41() {
    const root = document.getElementById("math-calc-form-41");
    if (root && root.dataset.ptBound !== "1") {
        root.dataset.ptBound = "1";
        state.zA = 55;
        state.zB = 9;
        state.activeSlot = "A";
        state.viewMode = "block";
        state.radiusMode = "calc";
        state.ieUnit = "kj";
        buildControls(root);
    }
    renderTopFormula41();
    calculateMath41();
}

export function calculateMath41() {
    const root = document.getElementById("math-calc-form-41");
    const gridHost = refs.m41Grid || document.getElementById("math41-periodic-stage");
    const overviewSlot = document.getElementById("math41-overview-explain");
    const stepsContainer = refs.m41Steps || document.getElementById("math41-steps-container");
    if (!gridHost || !stepsContainer) return;

    const cmp = compareElements(state.zA, state.zB, state.radiusMode, state.ieUnit);
    syncControlStates(root);
    renderPeriodicTableStage(gridHost, state, cmp, { onSelect: handleElementClick });
    renderPeriodicSteps(stepsContainer, overviewSlot, cmp, state.viewMode);
}
