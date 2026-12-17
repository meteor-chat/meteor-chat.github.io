import { DT_PRESETS } from "./math-calc-43-engine.js";
import { renderTopFormula43, renderDtSteps, drawDtArrows } from "./math-calc-43-cards.js?v=52";
import { makeEl } from "./math-calc-39-cards.js";

let selectedNodeId = "N1";
let catFeatureDefs = [];
let catEntries = [];
let queryFeatures = {};
let resizeAttached = false;

function createCatEntriesFrom(preset) {
    catFeatureDefs = preset.featureDefs.map((f) => ({ ...f, options: f.options ? f.options.slice() : [] }));
    const entries = preset.rows.map((r) => ({ ...r }));
    const blank = { id: `R${entries.length + 1}`, outcome: "" };
    catFeatureDefs.forEach((f) => {
        blank[f.key] = "";
    });
    entries.push(blank);
    queryFeatures = { attendance: "low", priorGpa: "high", assignment: "high" };
    return entries;
}

function initStateDefaults() {
    selectedNodeId = "N1";
    catEntries = createCatEntriesFrom(DT_PRESETS.week10);
}

function isCatEntryFilled(entry) {
    if (!entry) return false;
    const outcome = String(entry.outcome ?? "").trim().toLowerCase();
    if (outcome !== "pass" && outcome !== "fail") return false;
    return catFeatureDefs.every((f) => String(entry[f.key] ?? "").trim() !== "");
}

function readCleanCatRows() {
    return catEntries
        .filter((e) => isCatEntryFilled(e))
        .map((e, idx) => {
            const row = {
                id: String(e.id ?? "").trim() || `R${idx + 1}`,
                outcome: String(e.outcome).trim().toLowerCase()
            };
            catFeatureDefs.forEach((f) => {
                row[f.key] = String(e[f.key]).trim();
            });
            return row;
        });
}

function buildTabulateHeader() {
    const thead = document.getElementById("math43-tabulate-head");
    if (!thead) return;
    thead.textContent = "";
    const tr = makeEl("tr");
    const thId = makeEl("th");
    thId.appendChild(makeEl("div", "dt-th-name", "ID"));
    tr.appendChild(thId);
    catFeatureDefs.forEach((f) => {
        const th = makeEl("th");
        th.appendChild(makeEl("div", "dt-th-name", f.label));
        th.appendChild(makeEl("div", "dt-role-pill is-feat", "Fitur (bertanya)"));
        tr.appendChild(th);
    });
    const thT = makeEl("th");
    thT.appendChild(makeEl("div", "dt-th-name", "outcome"));
    thT.appendChild(makeEl("div", "dt-role-pill is-target", "Target (ditebak)"));
    tr.appendChild(thT);
    thead.appendChild(tr);
}

function buildCatRowElement(entry, tbody) {
    const tr = makeEl("tr");
    tr.dataset.filled = isCatEntryFilled(entry) ? "1" : "0";

    const tdId = makeEl("td", "lr-tab-input-cell");
    const inId = makeEl("input", "lr-cell-input dt-id-input");
    inId.type = "text";
    inId.value = entry.id || "";
    inId.placeholder = "...";
    inId.setAttribute("aria-label", `id ${entry.id}`);
    inId.addEventListener("input", () => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx >= 0) catEntries[idx].id = inId.value;
        calculateMath43();
    });
    tdId.appendChild(inId);
    tr.appendChild(tdId);

    const onCellChange = () => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx < 0) return;
        tr.dataset.filled = isCatEntryFilled(catEntries[idx]) ? "1" : "0";
        const last = catEntries[catEntries.length - 1];
        const anyTyped = catFeatureDefs.some((f) => String(last[f.key] ?? "").trim() !== "") || String(last.outcome ?? "").trim() !== "";
        if (anyTyped) {
            const blank = { id: `R${catEntries.length + 1}`, outcome: "" };
            catFeatureDefs.forEach((f) => {
                blank[f.key] = "";
            });
            catEntries.push(blank);
            tbody.appendChild(buildCatRowElement(blank, tbody));
        }
        const curEmpty = catFeatureDefs.every((f) => String(catEntries[idx][f.key] ?? "").trim() === "") && String(catEntries[idx].outcome ?? "").trim() === "";
        if (idx < catEntries.length - 1 && curEmpty) {
            catEntries.splice(idx, 1);
            tbody.removeChild(tr);
        }
        calculateMath43();
    };

    catFeatureDefs.forEach((f) => {
        const td = makeEl("td", "lr-tab-input-cell");
        const sel = makeEl("select", "dt-cell-select");
        sel.setAttribute("aria-label", `${f.key} ${entry.id}`);
        const emptyOpt = makeEl("option");
        emptyOpt.value = "";
        emptyOpt.textContent = "-";
        sel.appendChild(emptyOpt);
        const vals = Array.from(new Set([...(f.options || []), ...catEntries.map((r) => String(r[f.key] || ""))])).filter(Boolean);
        vals.forEach((opt) => {
            const o = makeEl("option");
            o.value = opt;
            o.textContent = opt;
            if (String(entry[f.key]) === opt) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener("change", () => {
            const idx = Array.prototype.indexOf.call(tbody.children, tr);
            if (idx >= 0) catEntries[idx][f.key] = sel.value;
            onCellChange();
        });
        td.appendChild(sel);
        tr.appendChild(td);
    });

    const tdOut = makeEl("td", "lr-tab-input-cell");
    const selOut = makeEl("select", "dt-cell-select dt-target-select");
    selOut.setAttribute("aria-label", `outcome ${entry.id}`);
    [
        { v: "", l: "-" },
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
        if (idx >= 0) catEntries[idx].outcome = selOut.value;
        onCellChange();
    });
    tdOut.appendChild(selOut);
    tr.appendChild(tdOut);

    return tr;
}

function renderTabulateTable() {
    buildTabulateHeader();
    const tbody = document.getElementById("math43-tabulate-body");
    if (!tbody) return;
    tbody.textContent = "";
    catEntries.forEach((entry) => tbody.appendChild(buildCatRowElement(entry, tbody)));
}

function getCurrentStateSnapshot() {
    return {
        selectedNodeId,
        catFeatureDefs,
        catRows: readCleanCatRows(),
        queryFeatures
    };
}

export function initMath43() {
    const root = document.getElementById("math-calc-form-43");
    if (root) {
        root.classList.add("lr-explain-open");
    }
    if (root && root.dataset.dtBound !== "1") {
        root.dataset.dtBound = "1";
        initStateDefaults();

        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawDtArrows);
        }
    }

    renderTopFormula43();
    renderTabulateTable();
    calculateMath43();
}

export function calculateMath43() {
    const snap = getCurrentStateSnapshot();
    renderDtSteps(snap, {
        onSelectNode(nodeId) {
            selectedNodeId = nodeId;
            calculateMath43();
        },
        onQueryFeatureChange(key, val) {
            queryFeatures[key] = val;
            calculateMath43();
        }
    });
}
