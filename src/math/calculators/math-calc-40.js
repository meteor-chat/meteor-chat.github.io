import { refs } from "../../core/dom-refs.js";
import {
    DEFAULT_LOGREG_POINTS,
    DEFAULT_LOGREG_PARAMS,
    PRACTICE_4_POINTS,
    PRACTICE_4_PARAMS,
    generateBeginnerLogRegDataset,
    computeLogisticRegression
} from "./math-calc-40-engine.js";
import { renderTopFormula40, renderLogRegSteps, drawLogRegArrows } from "./math-calc-40-cards.js";
import { renderBasicsPanel40 } from "./math-calc-40-basics.js";
import { createPracticeController40 } from "./math-calc-40-practice.js";
import { makeEl, renderTex } from "./math-calc-39-cards.js";

let rowEntries = [];
let resizeAttached = false;
let practiceCtrl = null;

function createEntriesFrom(points) {
    const entries = points.map((p) => ({
        xStr: String(p.x),
        yStr: String(p.y)
    }));
    entries.push({ xStr: "", yStr: "" });
    return entries;
}

function createInitialEntries() {
    return createEntriesFrom(DEFAULT_LOGREG_POINTS);
}

function relabelRows(tbody) {
    Array.from(tbody.children).forEach((tr, idx) => {
        const lbl = String(idx + 1);
        const td = tr.querySelector(".lr-tab-label");
        if (td) renderTex(lbl, td, false);
        const inputs = tr.querySelectorAll(".lr-cell-input");
        if (inputs[0]) inputs[0].setAttribute("aria-label", `x ${lbl}`);
        if (inputs[1]) inputs[1].setAttribute("aria-label", `y ${lbl}`);
    });
}

function buildRowElement(entry, idx, tbody) {
    const tr = makeEl("tr");
    const numLbl = String(idx + 1);
    const tdIdx = makeEl("td", "lr-tab-label");
    renderTex(numLbl, tdIdx, false);

    const tdX = makeEl("td", "lr-tab-input-cell");
    const inX = makeEl("input", "lr-cell-input");
    inX.type = "number";
    inX.step = "any";
    inX.inputMode = "decimal";
    inX.placeholder = "...";
    inX.value = entry.xStr;
    inX.setAttribute("aria-label", `x ${numLbl}`);

    const tdY = makeEl("td", "lr-tab-input-cell");
    const inY = makeEl("input", "lr-cell-input");
    inY.type = "number";
    inY.step = "1";
    inY.min = "0";
    inY.max = "1";
    inY.inputMode = "numeric";
    inY.placeholder = "...";
    inY.value = entry.yStr;
    inY.setAttribute("aria-label", `y ${numLbl}`);

    const onRowInput = (axis, rawVal) => {
        const curIdx = Array.prototype.indexOf.call(tbody.children, tr);
        if (curIdx < 0) return;
        rowEntries[curIdx][axis] = rawVal;

        const lastIdx = rowEntries.length - 1;
        const last = rowEntries[lastIdx];
        if (last.xStr.trim() !== "" || last.yStr.trim() !== "") {
            const newEntry = { xStr: "", yStr: "" };
            rowEntries.push(newEntry);
            tbody.appendChild(buildRowElement(newEntry, rowEntries.length - 1, tbody));
        }

        if (curIdx < rowEntries.length - 1 && inX.value.trim() === "" && inY.value.trim() === "") {
            rowEntries.splice(curIdx, 1);
            tbody.removeChild(tr);
            relabelRows(tbody);
        }

        calculateMath40();
    };

    inX.addEventListener("input", () => onRowInput("xStr", inX.value));
    inY.addEventListener("input", () => onRowInput("yStr", inY.value));

    tdX.appendChild(inX);
    tdY.appendChild(inY);
    tr.append(tdIdx, tdX, tdY);
    return tr;
}

function renderTabulateBody() {
    const tbody = refs.m40Rows || document.getElementById("math40-tabulate-body");
    if (!tbody) return;
    tbody.textContent = "";
    rowEntries.forEach((entry, idx) => {
        tbody.appendChild(buildRowElement(entry, idx, tbody));
    });
}

function readNumInput(id, fallback) {
    const el = document.getElementById(id);
    if (!el) return fallback;
    const v = parseFloat(el.value);
    return Number.isFinite(v) ? v : fallback;
}

function setNumInput(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = String(val);
}

function readCurrentDataset() {
    const points = [];
    for (let i = 0; i < rowEntries.length; i++) {
        const xStr = String(rowEntries[i].xStr ?? "").trim();
        const yStr = String(rowEntries[i].yStr ?? "").trim();
        if (xStr === "" || yStr === "") continue;
        const x = parseFloat(xStr);
        const y = parseFloat(yStr);
        if (Number.isFinite(x) && Number.isFinite(y)) {
            points.push({ x, y });
        }
    }
    return {
        points,
        w0: readNumInput("math40-in-w0", 0),
        w1: readNumInput("math40-in-w1", 0),
        lr: readNumInput("math40-in-lr", 1),
        threshold: readNumInput("math40-in-th", 0.5)
    };
}

function applyPreset40(points, params, activeBtnId) {
    rowEntries = createEntriesFrom(points);
    renderTabulateBody();
    setNumInput("math40-in-w0", params.w0);
    setNumInput("math40-in-w1", params.w1);
    setNumInput("math40-in-lr", params.lr);
    setNumInput("math40-in-th", params.threshold);
    ["math40-btn-preset-default", "math40-btn-preset-practice4", "math40-btn-preset-random"].forEach((id) => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.toggle("is-active", id === activeBtnId);
    });
    calculateMath40();
}

export function initMath40() {
    const root = document.getElementById("math-calc-form-40");
    if (root && root.dataset.lrBound !== "1") {
        root.dataset.lrBound = "1";
        rowEntries = createInitialEntries();
        renderTabulateBody();
        ["math40-in-w0", "math40-in-w1", "math40-in-lr", "math40-in-th"].forEach((id) => {
            const input = document.getElementById(id);
            if (input) input.addEventListener("input", calculateMath40);
        });

        const btnDef = document.getElementById("math40-btn-preset-default");
        const btnPrac4 = document.getElementById("math40-btn-preset-practice4");
        const btnRand = document.getElementById("math40-btn-preset-random");
        if (btnDef) {
            btnDef.addEventListener("click", () => applyPreset40(DEFAULT_LOGREG_POINTS, DEFAULT_LOGREG_PARAMS, "math40-btn-preset-default"));
        }
        if (btnPrac4) {
            btnPrac4.addEventListener("click", () => applyPreset40(PRACTICE_4_POINTS, PRACTICE_4_PARAMS, "math40-btn-preset-practice4"));
        }
        if (btnRand) {
            btnRand.addEventListener("click", () => applyPreset40(generateBeginnerLogRegDataset(), PRACTICE_4_PARAMS, "math40-btn-preset-random"));
        }

        const basicsBtn = document.getElementById("math40-btn-basics-toggle");
        const basicsPanel = document.getElementById("math40-basics-panel");
        if (basicsBtn && basicsPanel) {
            basicsBtn.setAttribute("aria-expanded", "false");
            basicsBtn.addEventListener("click", () => {
                const open = basicsPanel.classList.toggle("hidden") === false;
                basicsBtn.setAttribute("aria-expanded", String(open));
                basicsBtn.classList.toggle("is-active", open);
                if (open && !basicsPanel.dataset.rendered) {
                    renderBasicsPanel40(basicsPanel);
                    basicsPanel.dataset.rendered = "1";
                }
                if (typeof requestAnimationFrame !== "undefined") {
                    requestAnimationFrame(drawLogRegArrows);
                } else {
                    drawLogRegArrows();
                }
            });
        }

        const pracBtn = document.getElementById("math40-btn-practice-toggle");
        const pracPanel = document.getElementById("math40-practice-panel");
        practiceCtrl = pracPanel
            ? createPracticeController40({ container: pracPanel, getDataset: readCurrentDataset })
            : null;
        if (pracBtn && pracPanel && practiceCtrl) {
            pracBtn.setAttribute("aria-expanded", "false");
            pracBtn.addEventListener("click", () => {
                const open = pracPanel.classList.toggle("hidden") === false;
                pracBtn.setAttribute("aria-expanded", String(open));
                pracBtn.classList.toggle("is-active", open);
                pracBtn.textContent = open ? "Tutup Latihan" : "Mode Latihan";
                practiceCtrl.setActive(open);
                if (typeof requestAnimationFrame !== "undefined") {
                    requestAnimationFrame(drawLogRegArrows);
                } else {
                    drawLogRegArrows();
                }
            });
        }

        const toggleBtn = document.getElementById("math40-btn-explain-toggle");
        if (toggleBtn) {
            toggleBtn.setAttribute("aria-expanded", "false");
            toggleBtn.addEventListener("click", () => {
                const open = root.classList.toggle("lr-explain-open");
                toggleBtn.setAttribute("aria-expanded", String(open));
                toggleBtn.classList.toggle("is-active", open);
                toggleBtn.textContent = open ? "Sembunyikan Penjelasan" : "Tampilkan Penjelasan";
                if (typeof requestAnimationFrame !== "undefined") {
                    requestAnimationFrame(drawLogRegArrows);
                } else {
                    drawLogRegArrows();
                }
            });
        }
        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawLogRegArrows);
        }
    }

    renderTopFormula40();
    calculateMath40();
}

export function calculateMath40() {
    const { points: rawPoints, w0, w1, lr, threshold: th } = readCurrentDataset();
    const res = computeLogisticRegression(rawPoints, w0, w1, lr, th, 5);
    renderLogRegSteps(res, { w0, w1, lr, th });
    if (practiceCtrl) practiceCtrl.onDatasetChanged();
}
