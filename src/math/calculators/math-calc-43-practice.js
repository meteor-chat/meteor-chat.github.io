import {
    DT_PRESETS,
    CBP2_SELF_CHECK_QUESTIONS,
    fmtFixed,
    fmtTrim,
    evaluateAllFeatures,
    evaluateRegressionSplits,
    evaluateDtPracticeAnswer
} from "./math-calc-43-engine.js";
import { makeEl, renderTex } from "./math-calc-39-cards.js";
import { m, cTok, appendMathParts } from "./math-calc-39-explain.js";

const MICRO_STEPS = [
    { key: "prob", label: "1. Peluang Root", formula: "p(\\text{pass}) = \\frac{\\text{pass}}{n}, \\quad p(\\text{fail}) = \\frac{\\text{fail}}{n}" },
    { key: "log2", label: "2. Log2 Peluang", formula: "\\log_2(p) = \\frac{\\ln(p)}{0.6931}" },
    { key: "terms", label: "3. Term Pass & Fail", formula: "\\text{term}_i = -p_i \\times \\log_2(p_i)" },
    { key: "rootH", label: "4. Entropy Root", formula: "H(\\text{root}) = \\text{term}_1 + \\text{term}_2" },
    { key: "splitCounts", label: "5. Split Cabang", formula: "\\text{Cek gratis: } \\sum n_v = n" },
    { key: "branchH", label: "6. Entropy Cabang", formula: "H(v) = -\\sum p_{i|v} \\log_2 p_{i|v} \\quad (\\text{murni } \\rightarrow H = 0)" },
    { key: "weightedH", label: "7. Weighted H", formula: "\\text{Weighted } H = \\sum \\frac{n_v}{n} \\times H(v)" },
    { key: "gain", label: "8. Information Gain", formula: "\\text{Gain} = H(\\text{root}) - \\text{Weighted } H" }
];

const GR_STEPS = [
    { key: "si", label: "1. Split Information", formula: "\\text{SI}(A) = -\\sum \\frac{n_v}{n} \\log_2\\left(\\frac{n_v}{n}\\right)" },
    { key: "gr", label: "2. Gain Ratio", formula: "\\text{GR}(A) = \\frac{\\text{Gain}(A)}{\\text{SI}(A)}" }
];

const REG_STEPS = [
    { key: "mean", label: "1. Mean Parent", formula: "\\bar{y} = \\frac{\\sum y_i}{n}" },
    { key: "parentSse", label: "2. SSE Parent", formula: "\\text{SSE}(\\text{parent}) = \\sum (y_i - \\bar{y})^2" },
    { key: "childSse", label: "3. SSE L + SSE R", formula: "\\text{Total SSE} = \\text{SSE}_L + \\text{SSE}_R \\quad (\\text{jangan dibobot!})" },
    { key: "red", label: "4. SSE Reduction", formula: "\\text{Reduction} = \\text{SSE}(\\text{parent}) - (\\text{SSE}_L + \\text{SSE}_R)" }
];

function feedbackPartsForDtCode(code, field) {
    if (code === "short_rounding") {
        return [
            "Pembulatan terlalu pendek! Gunakan ",
            m("4"),
            " angka di belakang koma (contoh ",
            m("2 / 3 = 0.6667"),
            ", bukan ",
            m("0.6"),
            ")."
        ];
    }
    if (code === "cross_row") {
        return [
            "Angka itu tertukar dengan baris kelas sebelahnya! Tiap term wajib memakai pasangan ",
            m("(p, \\log_2 p)"),
            " dari baris yang sama (pass dengan pass, fail dengan fail)."
        ];
    }
    if (code === "missing_minus") {
        return [
            "Periksa tanda minusnya! Karena ",
            m("0 < p < 1"),
            ", nilai ",
            m("\\log_2(p)"),
            " selalu negatif, lalu tanda minus di ",
            m("-p \\log_2 p"),
            " membuat tiap term dan ",
            m("H"),
            " selalu positif."
        ];
    }
    if (code === "missing_weight") {
        return [
            "Jangan lupa bobot ukuran cabang! Kalikan setiap ",
            m("H(v)"),
            " dengan ",
            m("\\frac{n_v}{n}"),
            " terlebih dahulu, baru jumlahkan."
        ];
    }
    if (code === "si_class_labels") {
        return [
            m("\\text{Split Info}"),
            " dihitung dari ukuran cabang ",
            m("\\frac{n_v}{n}"),
            ", bukan dari label kelas pass atau fail!"
        ];
    }
    if (code === "weighted_sse") {
        return [
            "Hati-hati slip CBP 2: jangan mengalikan ",
            m("\\text{SSE}"),
            " dengan ",
            m("\\frac{n_v}{n}"),
            "! Berbeda dari Entropy, ",
            m("\\text{SSE}"),
            " adalah jumlah kuadrat error, jadi cukup ",
            m("\\text{SSE}_L + \\text{SSE}_R"),
            "."
        ];
    }
    if (code === "empty") {
        return ["Isi angka desimal (", m("4"), " desimal, misal ", m("0.6887"), ") atau pecahan (misal ", m("2/3"), ") untuk ", m(field.labelTex), "."];
    }
    return ["Nilai ", m(field.labelTex), " belum tepat. Cek substitusi langkahmu atau klik Hint."];
}

export function createPracticeController43({ container, getState, onSwitchPreset }) {
    let active = false;
    let track = "micro";
    let stepIndex = 0;
    let featureKey = null;
    let values = {};
    let results = {};
    let hintOpen = false;
    let helperOpen = false;
    let doneSummary = false;
    let lastFeedback = null;
    let tfAnswers = {};

    function resetStepState() {
        values = {};
        results = {};
        hintOpen = false;
        helperOpen = false;
        lastFeedback = null;
    }

    function getActiveFeatureEval(ds) {
        const res = evaluateAllFeatures(ds.rows, ds.featureDefs, "entropy", false);
        if (!res.valid) return { res, ev: null };
        let ev = res.features.find((f) => f.featureKey === featureKey);
        if (!ev) {
            ev = res.winner || res.features[0];
            featureKey = ev ? ev.featureKey : null;
        }
        return { res, ev };
    }

    function getMicroFields(res, ev) {
        const ent = res.rootEnt;
        if (stepIndex === 0) {
            return [
                { id: "p_pass", kind: "prob", labelTex: "p(\\text{pass})", expected: ent.pPass, ctx: { num: ent.pass, den: ent.n, tol: 0.0025 } },
                { id: "p_fail", kind: "prob", labelTex: "p(\\text{fail})", expected: ent.pFail, ctx: { num: ent.fail, den: ent.n, tol: 0.0025 } }
            ];
        }
        if (stepIndex === 1) {
            return [
                { id: "l_pass", kind: "log2", labelTex: "\\log_2 p(\\text{pass})", expected: ent.log2Pass, ctx: { tol: 0.003 } },
                { id: "l_fail", kind: "log2", labelTex: "\\log_2 p(\\text{fail})", expected: ent.log2Fail, ctx: { tol: 0.003 } }
            ];
        }
        if (stepIndex === 2) {
            return [
                { id: "t_pass", kind: "term", labelTex: "\\text{term 1 (pass)}", expected: ent.termPass, ctx: { pSelf: ent.pPass, logOther: ent.log2Fail, tol: 0.003 } },
                { id: "t_fail", kind: "term", labelTex: "\\text{term 2 (fail)}", expected: ent.termFail, ctx: { pSelf: ent.pFail, logOther: ent.log2Pass, tol: 0.003 } }
            ];
        }
        if (stepIndex === 3) {
            return [{ id: "h_root", kind: "entropy", labelTex: "H(\\text{root})", expected: ent.H, ctx: { tol: 0.003 } }];
        }
        if (stepIndex === 4) {
            const out = [];
            ev.branches.forEach((b, idx) => {
                out.push({ id: `bp_${idx}`, kind: "count", labelTex: `\\text{pass (${b.value})}`, expected: b.pass, ctx: { tol: 0.001 } });
                out.push({ id: `bf_${idx}`, kind: "count", labelTex: `\\text{fail (${b.value})}`, expected: b.fail, ctx: { tol: 0.001 } });
                out.push({ id: `bn_${idx}`, kind: "count", labelTex: `n(\\text{${b.value}})`, expected: b.n, ctx: { tol: 0.001 } });
            });
            return out;
        }
        if (stepIndex === 5) {
            return ev.branches.map((b, idx) => ({
                id: `bh_${idx}`,
                kind: "entropy",
                branch: b,
                labelTex: `H(\\text{${b.value}})`,
                expected: b.entropy,
                ctx: { tol: 0.003 }
            }));
        }
        if (stepIndex === 6) {
            return [{
                id: "wh",
                kind: "weightedH",
                labelTex: `\\text{Weighted } H(\\text{${ev.featureLabel}})`,
                expected: ev.weightedEntropy,
                ctx: { branchEntropies: ev.branches.map((b) => b.entropy), tol: 0.003 }
            }];
        }
        return [{ id: "gain", kind: "gain", labelTex: `\\text{Gain}(\\text{${ev.featureLabel}})`, expected: ev.gainEntropy, ctx: { tol: 0.003 } }];
    }

    function getGainRatioFields(res, ev) {
        if (stepIndex === 0) {
            return [{
                id: "si",
                kind: "splitInfo",
                labelTex: `\\text{SI}(\\text{${ev.featureLabel}})`,
                expected: ev.splitInfo,
                ctx: { parentEntropy: res.rootEntropy, tol: 0.003 }
            }];
        }
        return [{
            id: "gr",
            kind: "gainRatio",
            labelTex: `\\text{GR}(\\text{${ev.featureLabel}})`,
            expected: ev.gainRatio,
            ctx: { tol: 0.003 }
        }];
    }

    function getRegFields(regRes) {
        const best = regRes.bestSplit;
        if (stepIndex === 0) {
            return [{ id: "rmean", kind: "regMean", labelTex: "\\bar{y}", expected: regRes.parent.mean, ctx: { tol: 0.01 } }];
        }
        if (stepIndex === 1) {
            return [{ id: "rp_sse", kind: "regSse", labelTex: "\\text{SSE}(\\text{parent})", expected: regRes.parent.sse, ctx: { tol: 0.05 } }];
        }
        if (stepIndex === 2) {
            const wSse = (best.left.n / regRes.n) * best.left.sse + (best.right.n / regRes.n) * best.right.sse;
            return [{
                id: "r_after",
                kind: "sseAfter",
                labelTex: "\\text{SSE}_L + \\text{SSE}_R",
                expected: best.sseAfter,
                ctx: { weightedSse: wSse, tol: 0.05 }
            }];
        }
        return [{ id: "r_red", kind: "sseReduction", labelTex: "\\text{Reduction}", expected: best.reduction, ctx: { tol: 0.05 } }];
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
        if (st) input.classList.add(st.ok ? "is-ok" : "is-bad");
        input.addEventListener("input", () => {
            values[field.id] = input.value;
            if (results[field.id]) {
                delete results[field.id];
                input.classList.remove("is-ok", "is-bad");
            }
        });
        return input;
    }

    function renderMicroStepBody(res, ev, fields) {
        const ent = res.rootEnt;
        const wrap = makeEl("div", "lr-table-scroll");
        const table = makeEl("table", "lr-sheet-table lr40-prac-table");
        const thead = makeEl("thead");
        const hr = makeEl("tr");
        const tbody = makeEl("tbody");

        if (stepIndex === 0) {
            ["\\text{Kelas}", "\\text{Jumlah}", "\\text{Total } n", "p\\text{ (4 desimal)}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            [
                { cls: "\\text{pass}", cnt: ent.pass, f: fields[0] },
                { cls: "\\text{fail}", cnt: ent.fail, f: fields[1] }
            ].forEach((row) => {
                const tr = makeEl("tr");
                [row.cls, String(row.cnt), String(ent.n)].forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(row.f));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 1) {
            const cols = helperOpen
                ? ["\\text{Kelas}", "p", "\\ln(p)", "\\frac{\\ln(p)}{0.6931}", "\\log_2(p)\\text{ jawabanmu}"]
                : ["\\text{Kelas}", "p", "\\log_2(p)\\text{ jawabanmu}"];
            cols.forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            [
                { cls: "\\text{pass}", p: ent.pPass, ln: ent.lnPass, via: ent.lnPass / 0.6931, f: fields[0] },
                { cls: "\\text{fail}", p: ent.pFail, ln: ent.lnFail, via: ent.lnFail / 0.6931, f: fields[1] }
            ].forEach((row) => {
                const tr = makeEl("tr");
                const cells = [row.cls, fmtFixed(row.p, 4)];
                if (helperOpen) cells.push(fmtFixed(row.ln, 4), fmtFixed(row.via, 4));
                cells.forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(row.f));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 2) {
            ["\\text{Kelas (sebaris)}", "p", "\\log_2(p)", "-p \\times \\log_2(p)\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            [
                { cls: "\\text{pass (Term 1)}", p: ent.pPass, lg: ent.log2Pass, f: fields[0] },
                { cls: "\\text{fail (Term 2)}", p: ent.pFail, lg: ent.log2Fail, f: fields[1] }
            ].forEach((row) => {
                const tr = makeEl("tr");
                [row.cls, fmtFixed(row.p, 4), fmtFixed(row.lg, 4)].forEach((tx) => {
                    const td = makeEl("td");
                    renderTex(tx, td, false);
                    tr.appendChild(td);
                });
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(row.f));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 3) {
            ["\\text{Term 1 (pass)}", "\\text{Term 2 (fail)}", "H(\\text{root})\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tr = makeEl("tr");
            [fmtFixed(ent.termPass, 4), fmtFixed(ent.termFail, 4)].forEach((tx) => {
                const td = makeEl("td");
                renderTex(tx, td, false);
                tr.appendChild(td);
            });
            const tdIn = makeEl("td", "lr40-prac-in-cell");
            tdIn.appendChild(makeAnswerInput(fields[0]));
            tr.appendChild(tdIn);
            tbody.appendChild(tr);
        } else if (stepIndex === 4) {
            [`\\text{Cabang (${ev.featureLabel})}`, "\\text{ID Baris}", "\\text{Pass}", "\\text{Fail}", "n"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            ev.branches.forEach((b, idx) => {
                const tr = makeEl("tr");
                [b.value, b.ids.join(", ")].forEach((tx) => {
                    const td = makeEl("td");
                    td.textContent = tx;
                    tr.appendChild(td);
                });
                [fields[idx * 3], fields[idx * 3 + 1], fields[idx * 3 + 2]].forEach((f) => {
                    const tdIn = makeEl("td", "lr40-prac-in-cell");
                    tdIn.appendChild(makeAnswerInput(f));
                    tr.appendChild(tdIn);
                });
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 5) {
            const cols = helperOpen
                ? [`\\text{Cabang (${ev.featureLabel})}`, "\\text{Pass / Fail / } n", "p(\\text{pass}),\\; p(\\text{fail})", "H(v)\\text{ jawabanmu}"]
                : [`\\text{Cabang (${ev.featureLabel})}`, "\\text{Pass / Fail / } n", "H(v)\\text{ jawabanmu}"];
            cols.forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            ev.branches.forEach((b, idx) => {
                const tr = makeEl("tr");
                const tdV = makeEl("td");
                tdV.textContent = b.value;
                const tdC = makeEl("td");
                const status = b.ent.isPure ? " (murni)" : "";
                tdC.textContent = `${b.pass} / ${b.fail} (n=${b.n})${status}`;
                tr.append(tdV, tdC);
                if (helperOpen) {
                    const tdP = makeEl("td");
                    renderTex(`${fmtFixed(b.ent.pPass, 4)},\\; ${fmtFixed(b.ent.pFail, 4)}`, tdP, false);
                    tr.appendChild(tdP);
                }
                const tdIn = makeEl("td", "lr40-prac-in-cell");
                tdIn.appendChild(makeAnswerInput(fields[idx]));
                tr.appendChild(tdIn);
                tbody.appendChild(tr);
            });
        } else if (stepIndex === 6) {
            ["\\text{Bobot } \\frac{n_v}{n}", "H(v)", "\\text{Weighted } H\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tr = makeEl("tr");
            const tdW = makeEl("td");
            renderTex(ev.branches.map((b) => `\\frac{${b.n}}{${ev.n}}`).join(",\\; "), tdW, false);
            const tdH = makeEl("td");
            renderTex(ev.branches.map((b) => fmtFixed(b.entropy, 4)).join(",\\; "), tdH, false);
            const tdIn = makeEl("td", "lr40-prac-in-cell");
            tdIn.appendChild(makeAnswerInput(fields[0]));
            tr.append(tdW, tdH, tdIn);
            tbody.appendChild(tr);
        } else {
            ["H(\\text{root})", "\\text{Weighted } H", "\\text{Gain}\\text{ jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tr = makeEl("tr");
            [fmtFixed(ent.H, 4), fmtFixed(ev.weightedEntropy, 4)].forEach((tx) => {
                const td = makeEl("td");
                renderTex(tx, td, false);
                tr.appendChild(td);
            });
            const tdIn = makeEl("td", "lr40-prac-in-cell");
            tdIn.appendChild(makeAnswerInput(fields[0]));
            tr.appendChild(tdIn);
            tbody.appendChild(tr);
        }

        table.append(thead, tbody);
        wrap.appendChild(table);
        return wrap;
    }

    function renderHintBox(res, ev, regRes) {
        const box = makeEl("div", "lr40-prac-hint");
        const list = makeEl("div", "lr40-prac-hint-list");
        const addLine = (tex) => {
            const l = makeEl("div", "lr40-prac-hint-line");
            renderTex(tex, l, false);
            list.appendChild(l);
        };
        if (track === "micro" && res && ev) {
            const e = res.rootEnt;
            if (stepIndex === 0) {
                addLine(`p(\\text{pass}) = \\frac{${e.pass}}{${e.n}},\\quad p(\\text{fail}) = \\frac{${e.fail}}{${e.n}}`);
            } else if (stepIndex === 1) {
                addLine(`\\log_2(${fmtFixed(e.pPass, 4)}) = \\frac{${fmtFixed(e.lnPass, 4)}}{0.6931},\\quad \\log_2(${fmtFixed(e.pFail, 4)}) = \\frac{${fmtFixed(e.lnFail, 4)}}{0.6931}`);
            } else if (stepIndex === 2) {
                addLine(`\\text{term 1} = -(${fmtFixed(e.pPass, 4)}) \\times (${fmtFixed(e.log2Pass, 4)}),\\quad \\text{term 2} = -(${fmtFixed(e.pFail, 4)}) \\times (${fmtFixed(e.log2Fail, 4)})`);
            } else if (stepIndex === 3) {
                addLine(`H(\\text{root}) = ${fmtFixed(e.termPass, 4)} + ${fmtFixed(e.termFail, 4)}`);
            } else if (stepIndex === 4) {
                ev.branches.forEach((b) => addLine(`\\text{${b.value}}: ${b.ids.join(", ")}`));
            } else if (stepIndex === 5) {
                ev.branches.forEach((b) => {
                    if (b.ent.isPure) addLine(`\\text{${b.value}}: \\text{murni } \\rightarrow H = 0`);
                    else addLine(`H(\\text{${b.value}}) = -(${fmtFixed(b.ent.pPass, 4)})\\log_2(${fmtFixed(b.ent.pPass, 4)}) - (${fmtFixed(b.ent.pFail, 4)})\\log_2(${fmtFixed(b.ent.pFail, 4)})`);
                });
            } else if (stepIndex === 6) {
                addLine(`\\text{Weighted } H = ${ev.branches.map((b) => `\\frac{${b.n}}{${ev.n}}\\cdot ${fmtFixed(b.entropy, 4)}`).join(" + ")}`);
            } else {
                addLine(`\\text{Gain} = ${fmtFixed(e.H, 4)} - ${fmtFixed(ev.weightedEntropy, 4)}`);
            }
        } else if (track === "gainRatio" && ev) {
            if (stepIndex === 0) {
                addLine(`\\text{SI} = ${ev.branches.map((b) => `-(\\frac{${b.n}}{${ev.n}})\\log_2(\\frac{${b.n}}{${ev.n}})`).join(" ")}`);
            } else {
                addLine(`\\text{GR} = \\frac{${fmtFixed(ev.gainEntropy, 4)}}{${fmtFixed(ev.splitInfo, 4)}}`);
            }
        } else if (track === "regression" && regRes && regRes.valid) {
            const best = regRes.bestSplit;
            if (stepIndex === 0) addLine(`\\bar{y} = \\frac{${fmtTrim(regRes.parent.sum, 2)}}{${regRes.n}}`);
            else if (stepIndex === 1) addLine(`\\text{SSE} = \\sum (y_i - ${fmtTrim(regRes.parent.mean, 2)})^2`);
            else if (stepIndex === 2) addLine(`\\text{SSE}_L + \\text{SSE}_R = ${fmtFixed(best.left.sse, 2)} + ${fmtFixed(best.right.sse, 2)}`);
            else addLine(`\\text{Reduction} = ${fmtFixed(regRes.parent.sse, 2)} - ${fmtFixed(best.sseAfter, 2)}`);
        }
        box.appendChild(list);
        return box;
    }

    function renderSelfCheckTrack() {
        const box = makeEl("div", "dt-tf-list");
        const answeredCount = Object.keys(tfAnswers).length;
        const scoreCount = CBP2_SELF_CHECK_QUESTIONS.filter((q) => tfAnswers[q.id] === q.answer).length;
        const scoreBar = makeEl("div", "dt-tf-score");
        scoreBar.id = "math43-tf-score";
        scoreBar.textContent = `Skor Self-Check: ${scoreCount} / ${CBP2_SELF_CHECK_QUESTIONS.length} benar (dijawab ${answeredCount} soal)`;
        box.appendChild(scoreBar);

        CBP2_SELF_CHECK_QUESTIONS.forEach((q, idx) => {
            const card = makeEl("div", "dt-tf-card");
            const head = makeEl("div", "dt-tf-head");
            const tag = makeEl("span", "lr40-basics-badge");
            tag.textContent = `${q.week} #${(idx % 5) + 1}`;
            const stmt = makeEl("span", "dt-tf-stmt");
            stmt.textContent = q.statement;
            head.append(tag, stmt);

            const btns = makeEl("div", "dt-tf-btns");
            const chosen = tfAnswers[q.id];
            [
                { val: true, label: "Benar (T)" },
                { val: false, label: "Salah (F)" }
            ].forEach((opt) => {
                const btn = makeEl("button", "lr40-prac-btn");
                btn.type = "button";
                btn.dataset.qid = q.id;
                btn.dataset.choice = String(opt.val);
                btn.textContent = opt.label;
                if (chosen === opt.val) {
                    btn.classList.add(chosen === q.answer ? "lr40-prac-btn-next" : "is-wrong-choice");
                }
                btn.addEventListener("click", () => {
                    tfAnswers[q.id] = opt.val;
                    render();
                });
                btns.appendChild(btn);
            });

            card.append(head, btns);
            if (chosen !== undefined) {
                const ok = chosen === q.answer;
                const exp = makeEl("div", `lr40-prac-feedback ${ok ? "is-ok" : "is-bad"}`);
                exp.textContent = `${ok ? "Tepat!" : "Belum tepat."} ${q.reason}`;
                card.appendChild(exp);
            }
            box.appendChild(card);
        });
        return box;
    }

    function render() {
        if (!container) return;
        container.textContent = "";
        if (!active) return;

        const st = getState();
        const tracksBar = makeEl("div", "lr40-prac-stepper dt-prac-tracks");
        [
            { id: "micro", label: "1. Entropy & Gain (Micro-Step)" },
            { id: "gainRatio", label: "2. Gain Ratio (C4.5)" },
            { id: "regression", label: "3. Regresi SSE (CART)" },
            { id: "selfCheck", label: "4. Cek Konsep CBP 2 (10 Soal)" }
        ].forEach((t) => {
            const btn = makeEl("button", "lr40-step-pill");
            btn.type = "button";
            btn.id = `math43-prac-track-${t.id}`;
            btn.textContent = t.label;
            if (track === t.id) btn.classList.add("is-active");
            btn.addEventListener("click", () => {
                track = t.id;
                stepIndex = 0;
                doneSummary = false;
                resetStepState();
                render();
            });
            tracksBar.appendChild(btn);
        });
        container.appendChild(tracksBar);

        if (track === "selfCheck") {
            container.appendChild(renderSelfCheckTrack());
            return;
        }

        if (track === "regression") {
            const regDs = st.regRows.length >= 2 ? st.regRows : DT_PRESETS.reg8.rows;
            const regRes = evaluateRegressionSplits(regDs);
            if (!regRes.valid) {
                const warn = makeEl("div", "lr40-prac-feedback is-bad");
                warn.textContent = regRes.reason;
                container.appendChild(warn);
                return;
            }
            const stepper = makeEl("div", "lr40-prac-stepper");
            REG_STEPS.forEach((ms, idx) => {
                const pill = makeEl("button", "lr40-step-pill");
                pill.type = "button";
                pill.textContent = ms.label;
                if (idx === stepIndex) pill.classList.add("is-active");
                if (idx < stepIndex) pill.classList.add("is-done");
                pill.addEventListener("click", () => {
                    stepIndex = idx;
                    doneSummary = false;
                    resetStepState();
                    render();
                });
                stepper.appendChild(pill);
            });
            container.appendChild(stepper);

            const fBar = makeEl("div", "lr40-prac-formula");
            renderTex(REG_STEPS[stepIndex].formula, fBar, false);
            container.appendChild(fBar);

            const fields = getRegFields(regRes);
            const best = regRes.bestSplit;
            const wrap = makeEl("div", "lr-table-scroll");
            const tbl = makeEl("table", "lr-sheet-table lr40-prac-table");
            const thead = makeEl("thead");
            const hr = makeEl("tr");
            ["\\text{Besaran}", "\\text{Info Data}", "\\text{Jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tbody = makeEl("tbody");
            const tr = makeEl("tr");
            const tdSym = makeEl("td");
            renderTex(fields[0].labelTex, tdSym, false);
            const tdInfo = makeEl("td");
            if (stepIndex === 0) tdInfo.textContent = `y = ${regRes.rows.map((r) => r.y).join(", ")} (n=${regRes.n})`;
            else if (stepIndex === 1) tdInfo.textContent = `mean = ${fmtFixed(regRes.parent.mean, 4)}`;
            else if (stepIndex === 2) tdInfo.textContent = `t = ${fmtTrim(best.t, 2)} (SSE_L=${fmtFixed(best.left.sse, 2)}, SSE_R=${fmtFixed(best.right.sse, 2)})`;
            else tdInfo.textContent = `SSE(parent)=${fmtFixed(regRes.parent.sse, 2)}, SSE(split)=${fmtFixed(best.sseAfter, 2)}`;
            const tdIn = makeEl("td", "lr40-prac-in-cell");
            tdIn.appendChild(makeAnswerInput(fields[0]));
            tr.append(tdSym, tdInfo, tdIn);
            tbody.appendChild(tr);
            tbl.append(thead, tbody);
            wrap.appendChild(tbl);
            container.appendChild(wrap);

            renderActionsFooter(fields, null, null, regRes, REG_STEPS.length);
            return;
        }

        const ds = { rows: st.catRows, featureDefs: st.catFeatureDefs };
        const { res, ev } = getActiveFeatureEval(ds);
        if (!res.valid || !ev) {
            const warn = makeEl("div", "lr40-prac-feedback is-bad");
            warn.textContent = res.reason || "Isi minimal 2 baris data kategorikal terlebih dahulu.";
            container.appendChild(warn);
            return;
        }

        const quickBar = makeEl("div", "lr40-prac-head");
        const qLeft = makeEl("div", "lr40-prac-head-left");
        [
            { id: "perfect4", label: "4 Data Sempurna" },
            { id: "imperfect4", label: "4 Data Campur" },
            { id: "week10", label: "Week 10 (14 Data)" }
        ].forEach((p) => {
            const b = makeEl("button", "lr40-tool-btn");
            b.type = "button";
            b.textContent = p.label;
            if (st.activePreset === p.id) b.classList.add("is-active");
            b.addEventListener("click", () => {
                if (onSwitchPreset) onSwitchPreset(p.id);
            });
            qLeft.appendChild(b);
        });
        if (ds.featureDefs.length > 1) {
            const fSel = makeEl("select", "dt-inline-select");
            fSel.setAttribute("aria-label", "Pilih fitur latihan");
            ds.featureDefs.forEach((f) => {
                const opt = makeEl("option");
                opt.value = f.key;
                opt.textContent = `Fitur: ${f.label}`;
                if (f.key === ev.featureKey) opt.selected = true;
                fSel.appendChild(opt);
            });
            fSel.addEventListener("change", () => {
                featureKey = fSel.value;
                stepIndex = 0;
                doneSummary = false;
                resetStepState();
                render();
            });
            qLeft.appendChild(fSel);
        }
        quickBar.appendChild(qLeft);
        container.appendChild(quickBar);

        const stepsMeta = track === "gainRatio" ? GR_STEPS : MICRO_STEPS;
        const stepper = makeEl("div", "lr40-prac-stepper");
        stepsMeta.forEach((ms, idx) => {
            const pill = makeEl("button", "lr40-step-pill");
            pill.type = "button";
            pill.textContent = ms.label;
            if (!doneSummary && idx === stepIndex) pill.classList.add("is-active");
            if (doneSummary || idx < stepIndex) pill.classList.add("is-done");
            pill.addEventListener("click", () => {
                doneSummary = false;
                stepIndex = idx;
                resetStepState();
                render();
            });
            stepper.appendChild(pill);
        });
        container.appendChild(stepper);

        if (doneSummary && track === "micro") {
            container.appendChild(renderMicroSummary(res, ev, st.activePreset));
            return;
        }

        const formulaBar = makeEl("div", "lr40-prac-formula");
        renderTex(stepsMeta[stepIndex].formula, formulaBar, false);
        container.appendChild(formulaBar);

        if (track === "gainRatio") {
            const fields = getGainRatioFields(res, ev);
            const wrap = makeEl("div", "lr-table-scroll");
            const tbl = makeEl("table", "lr-sheet-table lr40-prac-table");
            const thead = makeEl("thead");
            const hr = makeEl("tr");
            ["\\text{Besaran}", "\\text{Bahan (hanya ukuran cabang)}", "\\text{Jawabanmu}"].forEach((tx) => {
                const th = makeEl("th");
                renderTex(tx, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tbody = makeEl("tbody");
            const tr = makeEl("tr");
            const tdS = makeEl("td");
            renderTex(fields[0].labelTex, tdS, false);
            const tdB = makeEl("td");
            renderTex(
                stepIndex === 0
                    ? ev.branches.map((b) => `n_{\\text{${b.value}}}=${b.n}`).join(",\\; ")
                    : `\\text{Gain} = ${fmtFixed(ev.gainEntropy, 4)},\\; \\text{SI} = ${fmtFixed(ev.splitInfo, 4)}`,
                tdB,
                false
            );
            const tdIn = makeEl("td", "lr40-prac-in-cell");
            tdIn.appendChild(makeAnswerInput(fields[0]));
            tr.append(tdS, tdB, tdIn);
            tbody.appendChild(tr);
            tbl.append(thead, tbody);
            wrap.appendChild(tbl);
            container.appendChild(wrap);
            renderActionsFooter(fields, res, ev, null, GR_STEPS.length);
            return;
        }

        const fields = getMicroFields(res, ev);
        container.appendChild(renderMicroStepBody(res, ev, fields));
        renderActionsFooter(fields, res, ev, null, MICRO_STEPS.length);
    }

    function renderActionsFooter(fields, res, ev, regRes, totalSteps) {
        if (hintOpen) {
            container.appendChild(renderHintBox(res, ev, regRes));
        }
        if (lastFeedback) {
            const fb = makeEl("div", `lr40-prac-feedback ${lastFeedback.ok ? "is-ok" : "is-bad"}`);
            fb.id = "math43-prac-feedback";
            appendMathParts(fb, lastFeedback.parts, "lr-math-inline lr-explain-math");
            container.appendChild(fb);
        }

        const allOk = fields.every((f) => results[f.id] && results[f.id].ok);
        const actions = makeEl("div", "lr40-prac-actions");

        const btnCheck = makeEl("button", "lr40-prac-btn lr40-prac-btn-primary");
        btnCheck.type = "button";
        btnCheck.id = "math43-prac-check";
        btnCheck.textContent = "Cek Jawaban";
        btnCheck.addEventListener("click", () => {
            let firstBad = null;
            fields.forEach((f) => {
                const evAns = evaluateDtPracticeAnswer(f.kind, values[f.id], f.expected, f.ctx);
                results[f.id] = evAns;
                if (!evAns.ok && !firstBad) firstBad = { evAns, f };
            });
            lastFeedback = firstBad
                ? { ok: false, parts: feedbackPartsForDtCode(firstBad.evAns.code, firstBad.f) }
                : { ok: true, parts: ["Benar semua! Lanjut ke langkah berikutnya."] };
            render();
        });

        const btnHint = makeEl("button", "lr40-prac-btn");
        btnHint.type = "button";
        btnHint.id = "math43-prac-hint";
        btnHint.textContent = hintOpen ? "Tutup Hint" : "Hint";
        btnHint.addEventListener("click", () => {
            hintOpen = !hintOpen;
            render();
        });

        actions.append(btnCheck, btnHint);

        if (track === "micro" && (stepIndex === 1 || stepIndex === 5)) {
            const btnHelper = makeEl("button", "lr40-prac-btn");
            btnHelper.type = "button";
            btnHelper.id = "math43-prac-log-helper";
            btnHelper.textContent = stepIndex === 1
                ? (helperOpen ? "Tutup Bantu log₂" : "Bantu log₂")
                : (helperOpen ? "Tutup Bantu Peluang" : "Bantu Peluang");
            btnHelper.addEventListener("click", () => {
                helperOpen = !helperOpen;
                render();
            });
            actions.appendChild(btnHelper);
        }

        const btnFill = makeEl("button", "lr40-prac-btn");
        btnFill.type = "button";
        btnFill.id = "math43-prac-fill";
        btnFill.textContent = "Isi Jawaban";
        btnFill.addEventListener("click", () => {
            fields.forEach((f) => {
                values[f.id] = f.kind === "count" ? String(f.expected) : fmtFixed(f.expected, 4);
                results[f.id] = { ok: true, code: "ok", parsed: f.expected, expected: f.expected };
            });
            lastFeedback = { ok: true, parts: ["Jawaban langkah ini diisi otomatis. Pelajari polanya lalu klik Lanjut."] };
            render();
        });
        actions.appendChild(btnFill);

        if (allOk) {
            const btnNext = makeEl("button", "lr40-prac-btn lr40-prac-btn-next");
            btnNext.type = "button";
            btnNext.id = "math43-prac-next";
            btnNext.textContent = stepIndex < totalSteps - 1 ? "Lanjut Langkah" : "Lihat Ringkasan";
            btnNext.addEventListener("click", () => {
                if (stepIndex < totalSteps - 1) {
                    stepIndex += 1;
                    resetStepState();
                } else if (track === "micro") {
                    doneSummary = true;
                } else {
                    stepIndex = 0;
                    resetStepState();
                }
                render();
            });
            actions.appendChild(btnNext);
        }

        container.appendChild(actions);
    }

    function renderMicroSummary(res, ev, activePreset) {
        const sum = makeEl("div", "lr40-prac-summary");
        const heading = makeEl("div", "lr40-prac-sum-title");
        heading.textContent = `Selesai! Semua 8 langkah untuk fitur ${ev.featureLabel} tuntas`;
        sum.appendChild(heading);

        const wrap = makeEl("div", "lr-table-scroll");
        const tbl = makeEl("table", "lr-sheet-table lr40-mini-table");
        const thead = makeEl("thead");
        const hr = makeEl("tr");
        ["\\text{Besaran}", "\\text{Hasil (4 desimal)}", "\\text{Arti}"].forEach((tx) => {
            const th = makeEl("th");
            renderTex(tx, th, false);
            hr.appendChild(th);
        });
        thead.appendChild(hr);
        const tbody = makeEl("tbody");
        [
            ["H(\\text{root})", cTok("dt-tok-h", fmtFixed(res.rootEntropy, 4)), "Kebingungan awal sebelum bertanya"],
            [`\\text{Weighted } H`, cTok("dt-tok-w", fmtFixed(ev.weightedEntropy, 4)), "Sisa kebingungan rata-rata sesudah split"],
            [`\\text{Gain}(\\text{${ev.featureLabel}})`, cTok("dt-tok-gain", fmtFixed(ev.gainEntropy, 4)), ev.gainEntropy > 0.8 ? "Gain sangat besar (hampir semua bingung hilang)" : "Gain parsial (masih perlu tanya lagi jika ada fitur lain)"]
        ].forEach(([a, b, c]) => {
            const tr = makeEl("tr");
            const tdA = makeEl("td");
            renderTex(a, tdA, false);
            const tdB = makeEl("td");
            renderTex(b, tdB, false);
            const tdC = makeEl("td");
            tdC.textContent = c;
            tr.append(tdA, tdB, tdC);
            tbody.appendChild(tr);
        });
        tbl.append(thead, tbody);
        wrap.appendChild(tbl);
        sum.appendChild(wrap);

        const actions = makeEl("div", "lr40-prac-actions");
        const nextPresetId = activePreset === "perfect4" ? "imperfect4" : activePreset === "imperfect4" ? "week10" : "perfect4";
        const nextLabel = nextPresetId === "imperfect4" ? "Lanjut: 4 Data Campur" : nextPresetId === "week10" ? "Lanjut: Week 10 (14 Data)" : "Ulangi dari 4 Data Sempurna";
        const btnNext = makeEl("button", "lr40-prac-btn lr40-prac-btn-primary");
        btnNext.type = "button";
        btnNext.textContent = nextLabel;
        btnNext.addEventListener("click", () => {
            if (onSwitchPreset) onSwitchPreset(nextPresetId);
        });
        const btnRestart = makeEl("button", "lr40-prac-btn");
        btnRestart.type = "button";
        btnRestart.textContent = "Ulangi Langkah 1";
        btnRestart.addEventListener("click", () => {
            doneSummary = false;
            stepIndex = 0;
            resetStepState();
            render();
        });
        actions.append(btnNext, btnRestart);
        sum.appendChild(actions);
        return sum;
    }

    return {
        setActive(isOn) {
            active = Boolean(isOn);
            if (active) {
                stepIndex = 0;
                doneSummary = false;
                resetStepState();
            }
            render();
        },
        syncTrackForMode(mode) {
            if (mode === "regression" && track !== "selfCheck") track = "regression";
            else if (mode === "gainRatio" && track !== "selfCheck") track = "gainRatio";
            else if (mode === "classification" && (track === "regression" || track === "gainRatio")) track = "micro";
            stepIndex = 0;
            doneSummary = false;
            resetStepState();
            if (active) render();
        },
        onDatasetChanged() {
            if (!active) return;
            stepIndex = 0;
            doneSummary = false;
            featureKey = null;
            resetStepState();
            render();
        },
        render
    };
}
