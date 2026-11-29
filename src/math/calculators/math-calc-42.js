import { refs } from "../../core/dom-refs.js";
import { makeEl, renderTex } from "./math-calc-39-cards.js";
import { DEFAULT_FIB_INPUTS, computeFibonacciTrace, parseFibN } from "./math-calc-42-engine.js";
import {
    renderTopFormula42,
    formatFibPreviewTex,
    renderFibSteps,
    drawFibArrows
} from "./math-calc-42-cards.js";

let rowEntries = [];
let activeRowIdx = 0;
let focusIter = 0;
let resizeAttached = false;

function createInitialEntries() {
    const entries = DEFAULT_FIB_INPUTS.map((n) => ({ nStr: String(n) }));
    entries.push({ nStr: "" });
    return entries;
}

function updateRowCellVisuals(tbody, entries, cases) {
    Array.from(tbody.children).forEach((tr, idx) => {
        const res = cases[idx] ? cases[idx].res : null;
        const isValid = Boolean(res && res.valid);
        const isActive = isValid && idx === activeRowIdx;
        tr.classList.toggle("fib-row-active", isActive);
        if (isValid) tr.dataset.valid = "1";
        else delete tr.dataset.valid;
        tr.dataset.rowIndex = String(idx);

        const tdNo = tr.querySelector(".lr-tab-label");
        if (tdNo) renderTex(String(idx + 1), tdNo, false);

        const input = tr.querySelector(".lr-cell-input");
        if (input) input.setAttribute("aria-label", `Masukan N baris ${idx + 1}`);

        const tdOut = tr.querySelector(".fib-out-cell .lr-tex-cell");
        if (tdOut) {
            renderTex(formatFibPreviewTex(res, entries[idx].nStr), tdOut, false);
        }
    });
}

function createFibRowElement(entry, idx, tbody) {
    const tr = makeEl("tr");
    const tdNo = makeEl("td", "lr-tab-label");
    renderTex(String(idx + 1), tdNo, false);

    const tdIn = makeEl("td", "lr-tab-input-cell fib-in-cell");
    const inN = makeEl("input", "lr-cell-input");
    inN.type = "number";
    inN.step = "1";
    inN.min = "0";
    inN.inputMode = "numeric";
    inN.placeholder = "...";
    inN.value = entry.nStr;
    inN.setAttribute("aria-label", `Masukan N baris ${idx + 1}`);

    const getCurIdx = () => Array.prototype.indexOf.call(tbody.children, tr);
    inN.addEventListener("input", () => handleRowInput(tr, inN.value, tbody));
    inN.addEventListener("focus", () => handleSelectRow(getCurIdx(), tbody));
    tdIn.appendChild(inN);

    const tdOut = makeEl("td", "lr-calc-cell fib-out-cell");
    const outSpan = makeEl("span", "lr-tex-cell");
    renderTex("\\dots", outSpan, false);
    tdOut.appendChild(outSpan);

    tr.addEventListener("click", () => handleSelectRow(getCurIdx(), tbody));
    tr.append(tdNo, tdIn, tdOut);
    return tr;
}

function resolveCases() {
    return rowEntries.map((entry) => ({
        nStr: entry.nStr,
        res: computeFibonacciTrace(entry.nStr)
    }));
}

function normalizeActiveIndex(cases) {
    const cur = cases[activeRowIdx];
    if (cur && cur.res && cur.res.valid) return activeRowIdx;
    const firstValid = cases.findIndex((c) => c.res && c.res.valid);
    if (firstValid >= 0) return firstValid;
    const firstNonEmpty = cases.findIndex((c) => c.nStr.trim() !== "");
    return firstNonEmpty >= 0 ? firstNonEmpty : 0;
}

function handleRowInput(tr, rawVal, tbody) {
    const curIdx = Array.prototype.indexOf.call(tbody.children, tr);
    if (curIdx < 0) return;
    rowEntries[curIdx].nStr = rawVal;

    const lastIdx = rowEntries.length - 1;
    if (rowEntries[lastIdx].nStr.trim() !== "") {
        const newEntry = { nStr: "" };
        rowEntries.push(newEntry);
        tbody.appendChild(createFibRowElement(newEntry, rowEntries.length - 1, tbody));
    }

    if (curIdx < rowEntries.length - 1 && rawVal.trim() === "") {
        rowEntries.splice(curIdx, 1);
        tbody.removeChild(tr);
        if (activeRowIdx === curIdx) {
            activeRowIdx = Math.max(0, curIdx - 1);
            focusIter = 0;
        } else if (activeRowIdx > curIdx) {
            activeRowIdx -= 1;
        }
    } else if (parseFibN(rawVal).ok) {
        activeRowIdx = curIdx;
    }

    calculateMath42();
}

function handleSelectRow(idx, tbody) {
    if (idx < 0 || idx >= rowEntries.length) return;
    const res = computeFibonacciTrace(rowEntries[idx].nStr);
    if (!res.valid) return;
    if (activeRowIdx !== idx) {
        activeRowIdx = idx;
        focusIter = 0;
        const cases = resolveCases();
        updateRowCellVisuals(tbody, rowEntries, cases);
        renderFibSteps({
            cases,
            activeIdx: activeRowIdx,
            activeRes: cases[activeRowIdx].res,
            focusIter,
            onSelectIter: (j) => {
                focusIter = j;
            }
        });
    }
}

function renderTabulateBodyInitial() {
    const tbody = refs.m42Rows || document.getElementById("math42-tabulate-body");
    if (!tbody) return;
    tbody.textContent = "";
    rowEntries.forEach((entry, idx) => {
        tbody.appendChild(createFibRowElement(entry, idx, tbody));
    });
}

export function initMath42() {
    const root = document.getElementById("math-calc-form-42");
    if (root && root.dataset.fibBound !== "1") {
        root.dataset.fibBound = "1";
        rowEntries = createInitialEntries();
        activeRowIdx = 0;
        focusIter = 0;
        renderTabulateBodyInitial();

        const toggleBtn = document.getElementById("math42-btn-explain-toggle");
        if (toggleBtn) {
            toggleBtn.setAttribute("aria-expanded", "false");
            toggleBtn.addEventListener("click", () => {
                const open = root.classList.toggle("lr-explain-open");
                toggleBtn.setAttribute("aria-expanded", String(open));
                toggleBtn.classList.toggle("is-active", open);
                toggleBtn.textContent = open ? "Sembunyikan Penjelasan" : "Tampilkan Penjelasan";
                if (typeof requestAnimationFrame !== "undefined") {
                    requestAnimationFrame(drawFibArrows);
                } else {
                    drawFibArrows();
                }
            });
        }

        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawFibArrows);
        }
    }

    renderTopFormula42();
    calculateMath42();
}

export function calculateMath42() {
    const tbody = refs.m42Rows || document.getElementById("math42-tabulate-body");
    const cases = resolveCases();
    activeRowIdx = normalizeActiveIndex(cases);
    const activeCase = cases[activeRowIdx];
    const activeRes = activeCase ? activeCase.res : computeFibonacciTrace("");

    if (activeRes && activeRes.valid && focusIter >= activeRes.rows.length) {
        focusIter = activeRes.rows.length - 1;
    }

    if (tbody) {
        updateRowCellVisuals(tbody, rowEntries, cases);
    }

    renderFibSteps({
        cases,
        activeIdx: activeRowIdx,
        activeRes,
        focusIter,
        onSelectIter: (j) => {
            focusIter = j;
        }
    });
}
