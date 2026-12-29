import { DEFAULT_KNN_POINTS, DEFAULT_KNN_QUERY } from "./math-calc-44-engine.js";
import { renderKnnSteps, drawKnnArrows } from "./math-calc-44-cards.js?v=75";
import { makeEl } from "./math-calc-39-cards.js?v=74";
import { applyMonographTheme, readStoredTheme, setupMonographHeader } from "./math-calc-39.js?v=74";
import { bindSourceLinks, setShowAllLinks } from "./math-calc-39-links.js?v=74";

const FORM_ID = "math-calc-form-44";
const ROW_KEY = /^(kna|knb|kndx|kndy|knx2|kny2|knd2|knd|knop|knof|knwp|knwf|knpc|knfc)\d+$/;

let entries = [];
let resizeAttached = false;

function createDefaultEntries() {
    const out = DEFAULT_KNN_POINTS.map((r) => ({
        id: r.id,
        att: String(r.att),
        asg: String(r.asg),
        outcome: r.outcome
    }));
    out.push({ id: `S${out.length + 1}`, att: "", asg: "", outcome: "" });
    return out;
}

function isRowEmpty(entry) {
    return (
        String(entry.att ?? "").trim() === "" &&
        String(entry.asg ?? "").trim() === "" &&
        String(entry.outcome ?? "").trim() === ""
    );
}

function isRowFilled(entry) {
    const att = parseFloat(entry.att);
    const asg = parseFloat(entry.asg);
    const outcome = String(entry.outcome ?? "").trim().toLowerCase();
    return Number.isFinite(att) && Number.isFinite(asg) && (outcome === "pass" || outcome === "fail");
}

function buildRowElement(entry, tbody) {
    const tr = makeEl("tr");
    tr.dataset.filled = isRowFilled(entry) ? "1" : "0";

    const tdId = makeEl("td", "lr-tab-input-cell");
    const inId = makeEl("input", "lr-cell-input dt-id-input");
    inId.type = "text";
    inId.value = entry.id || "";
    inId.placeholder = "+";
    inId.setAttribute("aria-label", `id ${entry.id}`);
    inId.addEventListener("input", () => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx >= 0) entries[idx].id = inId.value;
        calculateMath44();
    });
    tdId.appendChild(inId);
    tr.appendChild(tdId);

    const onCellChange = () => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx < 0) return;
        tr.dataset.filled = isRowFilled(entries[idx]) ? "1" : "0";
        const last = entries[entries.length - 1];
        if (!isRowEmpty(last)) {
            const blank = { id: `S${entries.length + 1}`, att: "", asg: "", outcome: "" };
            entries.push(blank);
            tbody.appendChild(buildRowElement(blank, tbody));
        }
        if (idx < entries.length - 1 && isRowEmpty(entries[idx])) {
            entries.splice(idx, 1);
            tbody.removeChild(tr);
        }
        calculateMath44();
    };

    const addNumCell = (key, label) => {
        const td = makeEl("td", "lr-tab-input-cell");
        const inp = makeEl("input", "lr-cell-input");
        inp.type = "number";
        inp.step = "any";
        inp.inputMode = "decimal";
        inp.value = entry[key] ?? "";
        inp.placeholder = "+";
        inp.setAttribute("aria-label", `${label} ${entry.id}`);
        inp.addEventListener("input", () => {
            const idx = Array.prototype.indexOf.call(tbody.children, tr);
            if (idx >= 0) entries[idx][key] = inp.value;
            onCellChange();
        });
        td.appendChild(inp);
        tr.appendChild(td);
    };

    addNumCell("att", "attendance");
    addNumCell("asg", "assignment");

    const tdOut = makeEl("td", "lr-tab-input-cell");
    const selOut = makeEl("select", "dt-cell-select dt-target-select");
    selOut.setAttribute("aria-label", `outcome ${entry.id}`);
    [
        { v: "", l: "+" },
        { v: "pass", l: "pass" },
        { v: "fail", l: "fail" }
    ].forEach((opt) => {
        const o = makeEl("option");
        o.value = opt.v;
        o.textContent = opt.l;
        if (String(entry.outcome) === opt.v) o.selected = true;
        selOut.appendChild(o);
    });
    selOut.addEventListener("change", () => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx >= 0) entries[idx].outcome = selOut.value;
        onCellChange();
    });
    tdOut.appendChild(selOut);
    tr.appendChild(tdOut);

    return tr;
}

function renderTabulateTable() {
    const tbody = document.getElementById("math44-tabulate-body");
    if (!tbody) return;
    tbody.textContent = "";
    entries.forEach((entry) => tbody.appendChild(buildRowElement(entry, tbody)));
}

function readQueryInputs() {
    const inAtt = document.getElementById("math44-in-att");
    const inAsg = document.getElementById("math44-in-asg");
    const inK = document.getElementById("math44-in-k");
    return {
        attQ: inAtt ? parseFloat(inAtt.value) : DEFAULT_KNN_QUERY.att,
        asgQ: inAsg ? parseFloat(inAsg.value) : DEFAULT_KNN_QUERY.asg,
        k: inK ? Number(inK.value) : DEFAULT_KNN_QUERY.k
    };
}

export function initMath44() {
    const root = document.getElementById(FORM_ID);
    applyMonographTheme(readStoredTheme(), "math44-btn-theme");
    if (root) {
        root.classList.add("lr-explain-open");
    }
    if (root && root.dataset.knnBound !== "1") {
        root.dataset.knnBound = "1";
        bindSourceLinks(root, ROW_KEY);
        setShowAllLinks(false, FORM_ID);
        setupMonographHeader(FORM_ID, "math44-btn-theme", "math44-btn-links");
        entries = createDefaultEntries();

        ["math44-in-att", "math44-in-asg", "math44-in-k"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener("input", calculateMath44);
        });

        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawKnnArrows);
        }
    }

    renderTabulateTable();
    calculateMath44();
}

export function calculateMath44() {
    const q = readQueryInputs();
    renderKnnSteps({
        rows: entries.filter((e) => isRowFilled(e)),
        attQ: q.attQ,
        asgQ: q.asgQ,
        k: q.k
    });
}
