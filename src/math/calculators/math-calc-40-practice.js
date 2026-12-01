import {
    fmtNum,
    computeLogisticIteration,
    evaluatePracticeAnswer
} from "./math-calc-40-engine.js";
import { makeEl, renderTex, wrapNeg } from "./math-calc-39-cards.js";
import { m, cTok, appendMathParts } from "./math-calc-39-explain.js";

const STEP_META = [
    { key: "z", label: "1. Hitung z", formula: "z = w_0 + (w_1 \\cdot x)" },
    { key: "alpha", label: "2. Sigmoid", formula: "\\alpha(z) = \\frac{1}{1 + e^{-z}}" },
    { key: "grad", label: "3. Gradien", formula: "g_{w_0} = \\alpha(z) - y, \\quad g_{w_1} = (\\alpha(z) - y) \\cdot x" },
    { key: "avg", label: "4. Rata-rata", formula: "\\bar{g}_{w_0} = \\frac{\\sum g_{w_0}}{n}, \\quad \\bar{g}_{w_1} = \\frac{\\sum g_{w_1}}{n}" },
    { key: "update", label: "5. Update w", formula: "w_{\\text{baru}} = w_{\\text{lama}} - \\eta \\cdot \\bar{g}" }
];

function feedbackPartsForCode(code, field) {
    if (code === "bodmas") {
        return [
            "Hati-hati urutan operasi (BODMAS)! Hitung ",
            m("(\\alpha(z) - y)"),
            " di dalam kurung lebih dulu, baru dikalikan ",
            m("x"),
            "."
        ];
    }
    if (code === "zero_weights") {
        return [
            "Ingat: ",
            m("w_1 \\cdot x"),
            " dihitung dulu lalu ditambah ",
            m("w_0"),
            ". Karena keduanya ",
            m("0"),
            ", maka ",
            m("z = 0 + (0 \\cdot x) = 0"),
            "."
        ];
    }
    if (code === "sign_flip") {
        return [
            "Periksa tanda minus pada rumus ",
            m("w_{\\text{baru}} = w_{\\text{lama}} - \\eta \\cdot \\bar{g}"),
            ". Mengurangi angka negatif sama dengan menambah."
        ];
    }
    if (code === "empty") {
        return ["Isi angka desimal (misal ", m("-0.5"), ") atau pecahan (misal ", m("-1/2"), ") untuk ", m(field.labelTex), "."];
    }
    return [
        "Hasil ",
        m(field.labelTex),
        " belum tepat. Cek lagi substitusi angkanya atau klik Hint."
    ];
}

export function createPracticeController40({ container, getDataset }) {
    let active = false;
    let iteration = 1;
    let curW0 = 0;
    let curW1 = 0;
    let lr = 0.1;
    let threshold = 0.5;
    let stepIndex = 0;
    let values = {};
    let results = {};
    let hintOpen = false;
    let helperOpen = false;
    let doneSummary = false;
    let lastFeedback = null;

    function syncFromBase(resetIter = true) {
        const ds = getDataset();
        lr = ds.lr;
        threshold = ds.threshold;
        if (resetIter) {
            iteration = 1;
            curW0 = ds.w0;
            curW1 = ds.w1;
            stepIndex = 0;
            doneSummary = false;
        }
        values = {};
        results = {};
        hintOpen = false;
        helperOpen = false;
        lastFeedback = null;
    }

    function getStepFields(iterData) {
        const rows = iterData.rows;
        if (stepIndex === 0) {
            return rows.map((r) => ({
                id: `z_${r.index}`,
                kind: "z",
                row: r,
                labelTex: `z_${r.index}`,
                expected: r.z,
                ctx: { w0: curW0, w1: curW1, tol: 0.002 }
            }));
        }
        if (stepIndex === 1) {
            return rows.map((r) => ({
                id: `a_${r.index}`,
                kind: "alpha",
                row: r,
                labelTex: `\\alpha(z_${r.index})`,
                expected: r.alpha,
                ctx: { tol: 0.005 }
            }));
        }
        if (stepIndex === 2) {
            const out = [];
            rows.forEach((r) => {
                out.push({
                    id: `gw0_${r.index}`,
                    kind: "gw0",
                    row: r,
                    labelTex: `g_{w_0,${r.index}}`,
                    expected: r.gw0,
                    ctx: { tol: 0.005 }
                });
                out.push({
                    id: `gw1_${r.index}`,
                    kind: "gw1",
                    row: r,
                    labelTex: `g_{w_1,${r.index}}`,
                    expected: r.gw1,
                    ctx: { alpha: r.alpha, y: r.y, x: r.x, tol: 0.005 }
                });
            });
            return out;
        }
        if (stepIndex === 3) {
            return [
                {
                    id: "avg_gw0",
                    kind: "avgGw0",
                    labelTex: "\\bar{g}_{w_0}",
                    expected: iterData.avgGw0,
                    ctx: { tol: 0.005 }
                },
                {
                    id: "avg_gw1",
                    kind: "avgGw1",
                    labelTex: "\\bar{g}_{w_1}",
                    expected: iterData.avgGw1,
                    ctx: { tol: 0.005 }
                }
            ];
        }
        return [
            {
                id: "new_w0",
                kind: "newW0",
                labelTex: "w_0^{\\text{baru}}",
                expected: curW0 - lr * iterData.avgGw0,
                ctx: { oldW: curW0, lr, grad: iterData.avgGw0, tol: 0.005 }
            },
            {
                id: "new_w1",
                kind: "newW1",
                labelTex: "w_1^{\\text{baru}}",
                expected: curW1 - lr * iterData.avgGw1,
                ctx: { oldW: curW1, lr, grad: iterData.avgGw1, tol: 0.005 }
            }
        ];
    }

    function buildHintBox(iterData) {
        const box = makeEl("div", "lr40-prac-hint");
        const list = makeEl("div", "lr40-prac-hint-list");
        const w1Sign = curW1 < 0 ? `- ${fmtNum(Math.abs(curW1), 4)}` : `+ ${fmtNum(curW1, 4)}`;
        if (stepIndex === 0) {
            iterData.rows.forEach((r) => {
                const line = makeEl("div", "lr40-prac-hint-line");
                renderTex(`i=${r.index}:\\; z = ${fmtNum(curW0, 4)} ${w1Sign} \\cdot ${wrapNeg(r.x, 3)}`, line, false);
                list.appendChild(line);
            });
        } else if (stepIndex === 1) {
            iterData.rows.forEach((r) => {
                const line = makeEl("div", "lr40-prac-hint-line");
                renderTex(`i=${r.index}:\\; \\alpha(${fmtNum(r.z, 4)}) = \\frac{1}{1 + e^{-${wrapNeg(r.z, 4)}}}`, line, false);
                list.appendChild(line);
            });
        } else if (stepIndex === 2) {
            iterData.rows.forEach((r) => {
                const line = makeEl("div", "lr40-prac-hint-line");
                renderTex(`i=${r.index}:\\; g_{w_0} = ${fmtNum(r.alpha, 4)} - ${fmtNum(r.y, 3)},\\quad g_{w_1} = (${fmtNum(r.alpha, 4)} - ${fmtNum(r.y, 3)}) \\cdot ${wrapNeg(r.x, 3)}`, line, false);
                list.appendChild(line);
            });
        } else if (stepIndex === 3) {
            const g0Terms = iterData.rows.map((r) => wrapNeg(r.gw0, 4)).join(" + ");
            const g1Terms = iterData.rows.map((r) => wrapNeg(r.gw1, 4)).join(" + ");
            const l1 = makeEl("div", "lr40-prac-hint-line");
            renderTex(`\\bar{g}_{w_0} = \\frac{${g0Terms}}{${iterData.n}}`, l1, false);
            const l2 = makeEl("div", "lr40-prac-hint-line");
            renderTex(`\\bar{g}_{w_1} = \\frac{${g1Terms}}{${iterData.n}}`, l2, false);
            list.append(l1, l2);
        } else {
            const l1 = makeEl("div", "lr40-prac-hint-line");
            renderTex(`w_0^{\\text{baru}} = ${wrapNeg(curW0, 4)} - (${fmtNum(lr, 4)} \\cdot ${wrapNeg(iterData.avgGw0, 4)})`, l1, false);
            const l2 = makeEl("div", "lr40-prac-hint-line");
            renderTex(`w_1^{\\text{baru}} = ${wrapNeg(curW1, 4)} - (${fmtNum(lr, 4)} \\cdot ${wrapNeg(iterData.avgGw1, 4)})`, l2, false);
            list.append(l1, l2);
        }
        box.appendChild(list);
        return box;
    }

    function renderSummary(iterData) {
        const newW0 = curW0 - lr * iterData.avgGw0;
        const newW1 = curW1 - lr * iterData.avgGw1;
        const afterData = computeLogisticIteration(iterData.rows.map((r) => ({ x: r.x, y: r.y })), newW0, newW1, threshold);

        const sum = makeEl("div", "lr40-prac-summary");
        const heading = makeEl("div", "lr40-prac-sum-title");
        appendMathParts(heading, ["Ringkasan Iterasi ", m(String(iteration)), " Selesai"]);
        sum.appendChild(heading);

        const wrap = makeEl("div", "lr-table-scroll");
        const table = makeEl("table", "lr-sheet-table lr40-mini-table");
        const thead = makeEl("thead");
        const hr = makeEl("tr");
        ["Parameter", "Sebelum", "Sesudah"].forEach((txt) => {
            const th = makeEl("th");
            th.textContent = txt;
            hr.appendChild(th);
        });
        thead.appendChild(hr);
        const tbody = makeEl("tbody");
        const rowsSpec = [
            ["w_0", cTok("lr-tok-w0", fmtNum(curW0, 4)), cTok("lr-tok-w0", fmtNum(newW0, 4))],
            ["w_1", cTok("lr-tok-w1", fmtNum(curW1, 4)), cTok("lr-tok-w1", fmtNum(newW1, 4))],
            ["\\text{avg log loss}", cTok("lr-tok-err", fmtNum(iterData.avgLoss, 4)), cTok("lr-tok-err", fmtNum(afterData.avgLoss, 4))]
        ];
        rowsSpec.forEach(([lbl, beforeTex, afterTex]) => {
            const tr = makeEl("tr");
            [lbl, beforeTex, afterTex].forEach((tex) => {
                const td = makeEl("td");
                renderTex(tex, td, false);
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.append(thead, tbody);
        wrap.appendChild(table);
        sum.appendChild(wrap);

        const note = makeEl("p", "lr40-prac-sum-note");
        if (afterData.avgLoss < iterData.avgLoss - 1e-6) {
            appendMathParts(note, [
                "Model mulai belajar! Rata-rata log loss turun dari ",
                m(fmtNum(iterData.avgLoss, 4)),
                " menjadi ",
                m(fmtNum(afterData.avgLoss, 4)),
                ". Siap lanjut ke Iterasi ",
                m(String(iteration + 1)),
                "?"
            ]);
        } else {
            appendMathParts(note, [
                "Bobot sudah diperbarui ke ",
                m(`w_0 = ${fmtNum(newW0, 4)}`),
                " dan ",
                m(`w_1 = ${fmtNum(newW1, 4)}`),
                "."
            ]);
        }
        sum.appendChild(note);

        const actions = makeEl("div", "lr40-prac-actions");
        const btnNextIter = makeEl("button", "lr40-prac-btn lr40-prac-btn-primary");
        btnNextIter.type = "button";
        btnNextIter.id = "math40-prac-next-iter";
        btnNextIter.textContent = `Lanjut ke Iterasi ${iteration + 1}`;
        btnNextIter.addEventListener("click", () => {
            curW0 = newW0;
            curW1 = newW1;
            iteration += 1;
            stepIndex = 0;
            values = {};
            results = {};
            hintOpen = false;
            helperOpen = false;
            doneSummary = false;
            lastFeedback = null;
            render();
        });

        const btnRestart = makeEl("button", "lr40-prac-btn");
        btnRestart.type = "button";
        btnRestart.id = "math40-prac-restart";
        btnRestart.textContent = "Ulangi Iterasi 1";
        btnRestart.addEventListener("click", () => {
            syncFromBase(true);
            render();
        });

        actions.append(btnNextIter, btnRestart);
        sum.appendChild(actions);
        return sum;
    }

    function makeAnswerInput(field) {
        const input = makeEl("input", "lr40-prac-input");
        input.type = "text";
        input.inputMode = "decimal";
        input.placeholder = "?";
        input.value = values[field.id] ?? "";
        input.dataset.fieldId = field.id;
        input.setAttribute("aria-label", field.id);
        const st = results[field.id];
        if (st) {
            input.classList.add(st.ok ? "is-ok" : "is-bad");
        }
        input.addEventListener("input", () => {
            values[field.id] = input.value;
            if (results[field.id]) {
                delete results[field.id];
                input.classList.remove("is-ok", "is-bad");
            }
        });
        return input;
    }

    function renderStepInputs(iterData, fields) {
        const wrap = makeEl("div", "lr-table-scroll");
        const table = makeEl("table", "lr-sheet-table lr40-prac-table");
        const thead = makeEl("thead");
        const hr = makeEl("tr");
        const tbody = makeEl("tbody");

        if (stepIndex === 0) {
            ["i", "x", "y", "z\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            fields.forEach((f) => {
                const tr = makeEl("tr");
                [String(f.row.index), fmtNum(f.row.x, 3), fmtNum(f.row.y, 3)].forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(f));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 1) {
            const cols = helperOpen
                ? ["i", "x", "z", "e^{-z}", "\\alpha(z)\\text{ jawabanmu}"]
                : ["i", "x", "z", "\\alpha(z)\\text{ jawabanmu}"];
            cols.forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            fields.forEach((f) => {
                const tr = makeEl("tr");
                const baseVals = [String(f.row.index), fmtNum(f.row.x, 3), fmtNum(f.row.z, 4)];
                if (helperOpen) baseVals.push(fmtNum(Math.exp(-f.row.z), 4));
                baseVals.forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(f));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 2) {
            ["i", "x", "y", "\\alpha(z)", "g_{w_0}", "g_{w_1}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            iterData.rows.forEach((r, idx) => {
                const f0 = fields[idx * 2];
                const f1 = fields[idx * 2 + 1];
                const tr = makeEl("tr");
                [String(r.index), fmtNum(r.x, 3), fmtNum(r.y, 3), fmtNum(r.alpha, 4)].forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const td0 = makeEl("td", "lr40-prac-in-cell");
                td0.appendChild(makeAnswerInput(f0));
                const td1 = makeEl("td", "lr40-prac-in-cell");
                td1.appendChild(makeAnswerInput(f1));
                tr.append(td0, td1);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 3) {
            ["\\text{Parameter}", "\\text{Daftar nilai}", "\\text{Rata-rata (dibagi } n\\text{)}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const g0List = iterData.rows.map((r) => fmtNum(r.gw0, 4)).join(",\\; ");
            const g1List = iterData.rows.map((r) => fmtNum(r.gw1, 4)).join(",\\; ");
            const pair = [
                { field: fields[0], sym: "\\bar{g}_{w_0}", list: g0List },
                { field: fields[1], sym: "\\bar{g}_{w_1}", list: g1List }
            ];
            pair.forEach((item) => {
                const tr = makeEl("tr");
                const tdS = makeEl("td");
                renderTex(item.sym, tdS, false);
                const tdL = makeEl("td");
                renderTex(item.list, tdL, false);
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(item.field));
                tr.append(tdS, tdL, tdIn);
                tbody.appendChild(tr);
            });
        } else {
            ["\\text{Bobot}", "w_{\\text{lama}}", "\\eta", "\\bar{g}", "w_{\\text{baru}}\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const rowsUpd = [
                { field: fields[0], sym: "w_0", oldVal: curW0, grad: iterData.avgGw0 },
                { field: fields[1], sym: "w_1", oldVal: curW1, grad: iterData.avgGw1 }
            ];
            rowsUpd.forEach((item) => {
                const tr = makeEl("tr");
                [item.sym, fmtNum(item.oldVal, 4), fmtNum(lr, 4), fmtNum(item.grad, 4)].forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(item.field));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        }

        table.append(thead, tbody);
        wrap.appendChild(table);
        return wrap;
    }

    function render() {
        if (!container) return;
        container.textContent = "";
        if (!active) return;

        const ds = getDataset();
        if (!Number.isFinite(ds.lr) || ds.lr < 0) {
            const warn = makeEl("div", "lr40-prac-feedback is-bad");
            appendMathParts(warn, ["Learning rate ", m("\\eta"), " harus bernilai ", m("\\ge 0"), " sebelum latihan dimulai."]);
            container.appendChild(warn);
            return;
        }
        const iterData = computeLogisticIteration(ds.points, curW0, curW1, threshold);
        if (!iterData.valid) {
            const warn = makeEl("div", "lr40-prac-feedback is-bad");
            warn.textContent = iterData.reason;
            container.appendChild(warn);
            return;
        }

        const top = makeEl("div", "lr40-prac-head");
        const left = makeEl("div", "lr40-prac-head-left");
        const iterBadge = makeEl("span", "lr40-prac-badge");
        iterBadge.id = "math40-prac-iter-badge";
        iterBadge.textContent = `Iterasi ${iteration}`;
        const stateText = makeEl("span", "lr40-prac-state");
        renderTex(
            `w_0 = \\htmlClass{lr-tok-w0}{${fmtNum(curW0, 4)}},\\; w_1 = \\htmlClass{lr-tok-w1}{${fmtNum(curW1, 4)}},\\; \\eta = ${fmtNum(lr, 4)}`,
            stateText,
            false
        );
        left.append(iterBadge, stateText);
        top.appendChild(left);
        container.appendChild(top);

        const stepper = makeEl("div", "lr40-prac-stepper");
        STEP_META.forEach((st, idx) => {
            const pill = makeEl("button", "lr40-step-pill");
            pill.type = "button";
            pill.textContent = st.label;
            if (!doneSummary && idx === stepIndex) pill.classList.add("is-active");
            if (doneSummary || idx < stepIndex) pill.classList.add("is-done");
            pill.addEventListener("click", () => {
                doneSummary = false;
                stepIndex = idx;
                values = {};
                results = {};
                hintOpen = false;
                helperOpen = false;
                lastFeedback = null;
                render();
            });
            stepper.appendChild(pill);
        });
        container.appendChild(stepper);

        if (doneSummary) {
            container.appendChild(renderSummary(iterData));
            return;
        }

        const meta = STEP_META[stepIndex];
        const formulaBar = makeEl("div", "lr40-prac-formula");
        renderTex(meta.formula, formulaBar, false);
        container.appendChild(formulaBar);

        const fields = getStepFields(iterData);
        container.appendChild(renderStepInputs(iterData, fields));

        if (hintOpen) {
            container.appendChild(buildHintBox(iterData));
        }

        if (lastFeedback) {
            const fb = makeEl("div", `lr40-prac-feedback ${lastFeedback.ok ? "is-ok" : "is-bad"}`);
            fb.id = "math40-prac-feedback";
            appendMathParts(fb, lastFeedback.parts, "lr-math-inline lr-explain-math");
            container.appendChild(fb);
        }

        const allOk = fields.every((f) => results[f.id] && results[f.id].ok);
        const actions = makeEl("div", "lr40-prac-actions");

        const btnCheck = makeEl("button", "lr40-prac-btn lr40-prac-btn-primary");
        btnCheck.type = "button";
        btnCheck.id = "math40-prac-check";
        btnCheck.textContent = "Cek Jawaban";
        btnCheck.addEventListener("click", () => {
            let firstBad = null;
            fields.forEach((f) => {
                const ev = evaluatePracticeAnswer(f.kind, values[f.id], f.expected, f.ctx);
                results[f.id] = ev;
                if (!ev.ok && !firstBad) firstBad = { ev, f };
            });
            if (!firstBad) {
                lastFeedback = {
                    ok: true,
                    parts: ["Benar semua! Lanjut ke langkah berikutnya."]
                };
            } else {
                lastFeedback = {
                    ok: false,
                    parts: feedbackPartsForCode(firstBad.ev.code, firstBad.f)
                };
            }
            render();
        });

        const btnHint = makeEl("button", "lr40-prac-btn");
        btnHint.type = "button";
        btnHint.id = "math40-prac-hint";
        btnHint.textContent = hintOpen ? "Tutup Hint" : "Hint";
        btnHint.addEventListener("click", () => {
            hintOpen = !hintOpen;
            render();
        });

        actions.append(btnCheck, btnHint);

        if (stepIndex === 1) {
            const btnHelper = makeEl("button", "lr40-prac-btn");
            btnHelper.type = "button";
            btnHelper.id = "math40-prac-exp-helper";
            btnHelper.textContent = helperOpen ? "Sembunyikan e^-z" : "Bantu e^-z";
            btnHelper.addEventListener("click", () => {
                helperOpen = !helperOpen;
                render();
            });
            actions.appendChild(btnHelper);
        }

        const btnFill = makeEl("button", "lr40-prac-btn");
        btnFill.type = "button";
        btnFill.id = "math40-prac-fill";
        btnFill.textContent = "Isi Jawaban";
        btnFill.addEventListener("click", () => {
            fields.forEach((f) => {
                values[f.id] = fmtNum(f.expected, 4);
                results[f.id] = { ok: true, code: "ok", parsed: f.expected, expected: f.expected };
            });
            lastFeedback = {
                ok: true,
                parts: ["Jawaban langkah ini sudah diisi otomatis. Pelajari polanya lalu klik Lanjut."]
            };
            render();
        });
        actions.appendChild(btnFill);

        if (allOk) {
            const btnNext = makeEl("button", "lr40-prac-btn lr40-prac-btn-next");
            btnNext.type = "button";
            btnNext.id = "math40-prac-next";
            btnNext.textContent = stepIndex < STEP_META.length - 1 ? "Lanjut Langkah" : "Lihat Ringkasan Iterasi";
            btnNext.addEventListener("click", () => {
                if (stepIndex < STEP_META.length - 1) {
                    stepIndex += 1;
                    values = {};
                    results = {};
                    hintOpen = false;
                    helperOpen = false;
                    lastFeedback = null;
                } else {
                    doneSummary = true;
                }
                render();
            });
            actions.appendChild(btnNext);
        }

        container.appendChild(actions);
    }

    return {
        setActive(isOn) {
            active = Boolean(isOn);
            if (active) syncFromBase(true);
            render();
        },
        isActive() {
            return active;
        },
        onDatasetChanged() {
            if (!active) return;
            syncFromBase(true);
            render();
        },
        render
    };
}
