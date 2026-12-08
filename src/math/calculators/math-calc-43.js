import {
    DT_PRESETS,
    generateBeginnerDtDataset,
    evaluateAllFeatures
} from "./math-calc-43-engine.js";
import { renderTopFormula43, renderDtSteps, drawDtArrows } from "./math-calc-43-cards.js";
import { renderBasicsPanel43 } from "./math-calc-43-basics.js";
import { createPracticeController43 } from "./math-calc-43-practice.js";
import { makeEl } from "./math-calc-39-cards.js";

let activeMode = "classification";
let activePreset = "week10";
let lastCatPreset = "week10";
let criterion = "entropy";
let includeStudentId = true;
let selectedNodeId = "N1";
let selectedRepId = "full";
let selectedRegThreshold = 66.0;
let queryRegX = 120;
let prePrune = { maxDepth: 3, minSamplesSplit: 2, minSamplesLeaf: 1 };
let catFeatureDefs = [];
let catEntries = [];
let regEntries = [];
let queryFeatures = {};
let resizeAttached = false;
let practiceCtrl = null;

function createCatEntriesFrom(preset) {
    catFeatureDefs = preset.featureDefs.map((f) => ({ ...f, options: f.options ? f.options.slice() : [] }));
    const entries = preset.rows.map((r) => ({ ...r }));
    const blank = { id: `R${entries.length + 1}`, outcome: "" };
    catFeatureDefs.forEach((f) => {
        blank[f.key] = "";
    });
    entries.push(blank);
    queryFeatures = {};
    catFeatureDefs.forEach((f) => {
        queryFeatures[f.key] = f.options[f.options.length - 1] || String(preset.rows[0]?.[f.key] ?? "");
    });
    if (preset.id === "week10") {
        queryFeatures = { attendance: "low", priorGpa: "high", assignment: "high" };
    }
    return entries;
}

function createRegEntriesFrom(preset) {
    const entries = preset.rows.map((r) => ({
        id: String(r.id),
        xStr: String(r.x),
        yStr: String(r.y)
    }));
    entries.push({ id: `S${entries.length + 1}`, xStr: "", yStr: "" });
    return entries;
}

function initStateDefaults() {
    activeMode = "classification";
    activePreset = "week10";
    lastCatPreset = "week10";
    criterion = "entropy";
    includeStudentId = true;
    selectedNodeId = "N1";
    selectedRepId = "full";
    selectedRegThreshold = 66.0;
    queryRegX = 120;
    prePrune = { maxDepth: 3, minSamplesSplit: 2, minSamplesLeaf: 1 };
    catEntries = createCatEntriesFrom(DT_PRESETS.week10);
    regEntries = createRegEntriesFrom(DT_PRESETS.reg8);
}

function isCatEntryFilled(entry) {
    if (!entry) return false;
    const outcome = String(entry.outcome ?? "").trim().toLowerCase();
    if (outcome !== "pass" && outcome !== "fail") return false;
    return catFeatureDefs.every((f) => String(entry[f.key] ?? "").trim() !== "");
}

function isRegEntryFilled(entry) {
    if (!entry) return false;
    const x = parseFloat(String(entry.xStr ?? "").trim());
    const y = parseFloat(String(entry.yStr ?? "").trim());
    return Number.isFinite(x) && Number.isFinite(y);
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

function readCleanRegRows() {
    const out = [];
    regEntries.forEach((e) => {
        if (!isRegEntryFilled(e)) return;
        out.push({
            id: String(e.id ?? "").trim() || `S${out.length + 1}`,
            x: parseFloat(e.xStr),
            y: parseFloat(e.yStr)
        });
    });
    return out;
}

function buildTabulateHeader() {
    const thead = document.getElementById("math43-tabulate-head");
    if (!thead) return;
    thead.textContent = "";
    const tr = makeEl("tr");
    if (activeMode === "regression") {
        const headers = [
            { label: "ID", role: "label" },
            { label: "attendance (%)", role: "Fitur (untuk bertanya)" },
            { label: "final mark (y)", role: "Target (mau ditebak)" }
        ];
        headers.forEach((h) => {
            const th = makeEl("th");
            const name = makeEl("div", "dt-th-name", h.label);
            th.appendChild(name);
            if (h.role !== "label") {
                th.appendChild(makeEl("div", h.role.startsWith("Fitur") ? "dt-role-pill is-feat" : "dt-role-pill is-target", h.role));
            }
            tr.appendChild(th);
        });
    } else {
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
    }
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

function buildRegRowElement(entry, tbody) {
    const tr = makeEl("tr");
    tr.dataset.filled = isRegEntryFilled(entry) ? "1" : "0";

    const tdId = makeEl("td", "lr-tab-label");
    tdId.textContent = entry.id;

    const tdX = makeEl("td", "lr-tab-input-cell");
    const inX = makeEl("input", "lr-cell-input");
    inX.type = "number";
    inX.step = "any";
    inX.inputMode = "decimal";
    inX.placeholder = "...";
    inX.value = entry.xStr;
    inX.setAttribute("aria-label", `x ${entry.id}`);

    const tdY = makeEl("td", "lr-tab-input-cell");
    const inY = makeEl("input", "lr-cell-input");
    inY.type = "number";
    inY.step = "any";
    inY.inputMode = "decimal";
    inY.placeholder = "...";
    inY.value = entry.yStr;
    inY.setAttribute("aria-label", `y ${entry.id}`);

    const onRowInput = (axis, val) => {
        const idx = Array.prototype.indexOf.call(tbody.children, tr);
        if (idx < 0) return;
        regEntries[idx][axis] = val;
        tr.dataset.filled = isRegEntryFilled(regEntries[idx]) ? "1" : "0";

        const last = regEntries[regEntries.length - 1];
        if (last.xStr.trim() !== "" || last.yStr.trim() !== "") {
            const newEntry = { id: `S${regEntries.length + 1}`, xStr: "", yStr: "" };
            regEntries.push(newEntry);
            tbody.appendChild(buildRegRowElement(newEntry, tbody));
        }
        if (idx < regEntries.length - 1 && inX.value.trim() === "" && inY.value.trim() === "") {
            regEntries.splice(idx, 1);
            tbody.removeChild(tr);
        }
        calculateMath43();
    };

    inX.addEventListener("input", () => onRowInput("xStr", inX.value));
    inY.addEventListener("input", () => onRowInput("yStr", inY.value));

    tdX.appendChild(inX);
    tdY.appendChild(inY);
    tr.append(tdId, tdX, tdY);
    return tr;
}

function renderTabulateTable() {
    buildTabulateHeader();
    const tbody = document.getElementById("math43-tabulate-body");
    if (!tbody) return;
    tbody.textContent = "";
    if (activeMode === "regression") {
        regEntries.forEach((entry) => tbody.appendChild(buildRegRowElement(entry, tbody)));
    } else {
        catEntries.forEach((entry) => tbody.appendChild(buildCatRowElement(entry, tbody)));
    }
}

function updateToolbarActiveStates() {
    ["classification", "gainRatio", "pruning", "regression"].forEach((mId) => {
        const btn = document.getElementById(`math43-tab-${mId}`);
        if (btn) {
            const isSel = activeMode === mId;
            btn.classList.toggle("is-active", isSel);
            btn.setAttribute("aria-selected", String(isSel));
        }
    });
    ["week10", "perfect4", "imperfect4", "twoFeat4", "xor4", "reg8", "random"].forEach((pId) => {
        const btn = document.getElementById(`math43-btn-preset-${pId}`);
        if (btn) btn.classList.toggle("is-active", activePreset === pId);
    });
}

function switchPreset(presetId) {
    activePreset = presetId;
    selectedNodeId = "N1";
    if (presetId === "reg8") {
        regEntries = createRegEntriesFrom(DT_PRESETS.reg8);
        selectedRegThreshold = 66.0;
        activeMode = "regression";
    } else if (presetId === "random") {
        const gen = generateBeginnerDtDataset();
        catEntries = createCatEntriesFrom({ id: "random", ...gen });
        if (activeMode === "regression") activeMode = "classification";
    } else {
        const preset = DT_PRESETS[presetId] || DT_PRESETS.week10;
        lastCatPreset = preset.id;
        catEntries = createCatEntriesFrom(preset);
        if (activeMode === "regression") activeMode = "classification";
    }
    updateToolbarActiveStates();
    renderTopFormula43(activeMode, criterion);
    renderTabulateTable();
    calculateMath43();
    if (practiceCtrl) {
        practiceCtrl.syncTrackForMode(activeMode);
        practiceCtrl.onDatasetChanged();
    }
}

function switchMode(modeId) {
    activeMode = modeId;
    if (modeId === "regression") {
        activePreset = "reg8";
    } else if (activePreset === "reg8") {
        activePreset = lastCatPreset || "week10";
    }
    updateToolbarActiveStates();
    renderTopFormula43(activeMode, criterion);
    renderTabulateTable();
    calculateMath43();
    if (practiceCtrl) practiceCtrl.syncTrackForMode(modeId);
}

function getCurrentStateSnapshot() {
    return {
        mode: activeMode,
        activePreset,
        criterion,
        includeStudentId,
        selectedNodeId,
        selectedRepId,
        selectedRegThreshold,
        queryRegX,
        prePrune,
        catFeatureDefs,
        catRows: readCleanCatRows(),
        regRows: readCleanRegRows(),
        queryFeatures
    };
}

export function initMath43() {
    const root = document.getElementById("math-calc-form-43");
    if (root && root.dataset.dtBound !== "1") {
        root.dataset.dtBound = "1";
        initStateDefaults();

        ["classification", "gainRatio", "pruning", "regression"].forEach((mId) => {
            const btn = document.getElementById(`math43-tab-${mId}`);
            if (btn) btn.addEventListener("click", () => switchMode(mId));
        });

        ["week10", "perfect4", "imperfect4", "twoFeat4", "xor4", "reg8", "random"].forEach((pId) => {
            const btn = document.getElementById(`math43-btn-preset-${pId}`);
            if (btn) btn.addEventListener("click", () => switchPreset(pId));
        });

        const basicsBtn = document.getElementById("math43-btn-basics-toggle");
        const basicsPanel = document.getElementById("math43-basics-panel");
        if (basicsBtn && basicsPanel) {
            basicsBtn.setAttribute("aria-expanded", "false");
            basicsBtn.addEventListener("click", () => {
                const open = basicsPanel.classList.toggle("hidden") === false;
                basicsBtn.setAttribute("aria-expanded", String(open));
                basicsBtn.classList.toggle("is-active", open);
                if (open && !basicsPanel.dataset.rendered) {
                    renderBasicsPanel43(basicsPanel);
                    basicsPanel.dataset.rendered = "1";
                }
                if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(drawDtArrows);
                else drawDtArrows();
            });
        }

        const pracBtn = document.getElementById("math43-btn-practice-toggle");
        const pracPanel = document.getElementById("math43-practice-panel");
        practiceCtrl = pracPanel
            ? createPracticeController43({
                container: pracPanel,
                getState: getCurrentStateSnapshot,
                onSwitchPreset: switchPreset
            })
            : null;
        if (pracBtn && pracPanel && practiceCtrl) {
            pracBtn.setAttribute("aria-expanded", "false");
            pracBtn.addEventListener("click", () => {
                const open = pracPanel.classList.toggle("hidden") === false;
                pracBtn.setAttribute("aria-expanded", String(open));
                pracBtn.classList.toggle("is-active", open);
                pracBtn.textContent = open ? "Tutup Latihan" : "Mode Latihan";
                practiceCtrl.setActive(open);
                if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(drawDtArrows);
                else drawDtArrows();
            });
        }

        const toggleBtn = document.getElementById("math43-btn-explain-toggle");
        if (toggleBtn) {
            toggleBtn.setAttribute("aria-expanded", "false");
            toggleBtn.addEventListener("click", () => {
                const open = root.classList.toggle("lr-explain-open");
                toggleBtn.setAttribute("aria-expanded", String(open));
                toggleBtn.classList.toggle("is-active", open);
                toggleBtn.textContent = open ? "Sembunyikan Penjelasan" : "Tampilkan Penjelasan";
                if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(drawDtArrows);
                else drawDtArrows();
            });
        }

        if (!resizeAttached && typeof window !== "undefined") {
            resizeAttached = true;
            window.addEventListener("resize", drawDtArrows);
        }
    }

    updateToolbarActiveStates();
    renderTopFormula43(activeMode, criterion);
    renderTabulateTable();
    calculateMath43();
}

export function calculateMath43() {
    const snap = getCurrentStateSnapshot();
    renderDtSteps(snap, {
        onCriterionChange(nextCrit) {
            criterion = nextCrit;
            renderTopFormula43(activeMode, criterion);
            calculateMath43();
        },
        onSelectNode(nodeId) {
            selectedNodeId = nodeId;
            calculateMath43();
        },
        onQueryFeatureChange(key, val) {
            queryFeatures[key] = val;
            calculateMath43();
        },
        onToggleStudentId() {
            includeStudentId = !includeStudentId;
            calculateMath43();
        },
        onPrePruneChange(key, val) {
            prePrune = { ...prePrune, [key]: val };
            calculateMath43();
        },
        onSelectRep(repId) {
            selectedRepId = repId;
            calculateMath43();
        },
        onSelectRegThreshold(t) {
            selectedRegThreshold = t;
            calculateMath43();
        },
        onChangeQueryRegX(val) {
            queryRegX = val;
            calculateMath43();
        }
    });
    evaluateAllFeatures(snap.catRows, snap.catFeatureDefs, criterion, includeStudentId);
}
