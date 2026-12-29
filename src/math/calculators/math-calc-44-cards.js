import { computeKnn, fmtDist, fmtNum } from "./math-calc-44-engine.js";
import { renderKnnPlotSvg } from "./math-calc-44-visuals.js?v=74";
import { buildKnnExplainCard, buildKnnWarnParts } from "./math-calc-44-explain.js?v=74";
import {
    makeEl,
    renderTex,
    makeMonoTable,
    makeMonoBand,
    makeMonoHeading
} from "./math-calc-39-cards.js?v=74";
import { m, appendMathParts, srcTok, fxTok, fxGroupTok, hueTok } from "./math-calc-39-explain.js?v=74";
import { resetSourceLinks, redrawSourceLinks } from "./math-calc-39-links.js?v=74";

const FORM_ID = "math-calc-form-44";

const outKey = (r) => (r.outcome === "pass" ? `knop${r.rowIndex}` : `knof${r.rowIndex}`);
const wKey = (r) => (r.outcome === "pass" ? `knwp${r.rowIndex}` : `knwf${r.rowIndex}`);
const cell = (tex, extra = "") => ({ tex, cls: extra ? `lr-calc-cell ${extra}` : "lr-calc-cell" });
const lite = (key, tex) => srcTok(key, tex, "lite");

export function drawKnnArrows() {
    redrawSourceLinks(FORM_ID);
}

export function renderTopFormula44(res = null) {
    const el = document.getElementById("math-calc-formula-display-44");
    if (el) {
        el.textContent = "";
        const rows = res && res.valid ? res.rows : [];
        const active = res && res.valid ? res.weighted.rows : [];
        const part = (id, operands, tex) => fxTok(`hero-${id}`, operands, tex, true, "hero");
        const dTok = part("d", rows.map((r) => `knd${r.rowIndex}`), "d");
        const attTok = part("att", rows.map((r) => `kna${r.rowIndex}`), hueTok("x", "att"));
        const qaTok = part("qa", ["knqa"], hueTok("x", "att_q"));
        const asgTok = part("asg", rows.map((r) => `knb${r.rowIndex}`), hueTok("y", "asg"));
        const qbTok = part("qb", ["knqb"], hueTok("y", "asg_q"));
        const wTok = part("w", active.map((r) => wKey(r)), "w");
        const d2Den = part("d2-den", rows.map((r) => `knd2${r.rowIndex}`), "d^2");
        renderTex(
            fxGroupTok("hero", `${dTok} = \\sqrt{(${attTok} - ${qaTok})^2 + (${asgTok} - ${qbTok})^2}, \\quad ${wTok} = \\frac{1}{${d2Den}}`),
            el,
            false
        );
    }

    const titles = {
        "knn44-title-tab": ["1.", " tabulate"],
        "knn44-title-query": ["2.", " query & ", m("k")]
    };
    Object.entries(titles).forEach(([id, parts]) => {
        const node = document.getElementById(id);
        if (!node) return;
        node.textContent = "";
        appendMathParts(node, parts.map((p) => (typeof p === "string" ? (p.endsWith(".") ? m(p) : p) : p)));
    });

    const headers = {
        "knn44-th-att": ["att", "fitur"],
        "knn44-th-asg": ["asg", "fitur"],
        "knn44-th-out": ["\\text{outcome}", "target"],
        "knn44-th-qa": ["att_q", "titik uji"],
        "knn44-th-qb": ["asg_q", "titik uji"],
        "knn44-th-k": ["k", "tetangga"]
    };
    Object.entries(headers).forEach(([id, [tex, cap]]) => {
        const th = document.getElementById(id);
        if (!th) return;
        renderTex(tex, th, false);
        th.appendChild(makeEl("small", "lr-th-cap", cap));
    });
}

function markInputSources(rows) {
    const tbody = document.getElementById("math44-tabulate-body");
    if (tbody) {
        tbody.querySelectorAll(".lr-tab-input-cell").forEach((td) => {
            Array.from(td.classList)
                .filter((c) => c === "mono-src-cell" || c.startsWith("src-") || c.startsWith("sf-"))
                .forEach((c) => td.classList.remove(c));
        });
        Array.from(tbody.children)
            .filter((tr) => tr.dataset.filled === "1")
            .forEach((tr, j) => {
                const row = rows[j];
                if (!row) return;
                if (tr.children[1]) tr.children[1].classList.add("mono-src-cell", `src-kna${j}`, "sf-x");
                if (tr.children[2]) tr.children[2].classList.add("mono-src-cell", `src-knb${j}`, "sf-y");
                const outTd = tr.children[3];
                if (outTd) {
                    const isPass = String(row.outcome).trim().toLowerCase() === "pass";
                    outTd.classList.add("mono-src-cell", isPass ? `src-knop${j}` : `src-knof${j}`, isPass ? "sf-p" : "sf-q");
                    const sel = outTd.querySelector("select");
                    if (sel) {
                        sel.classList.toggle("is-pass", isPass);
                        sel.classList.toggle("is-fail", !isPass);
                    }
                }
            });
    }

    [["math44-in-att", "knqa", "x"], ["math44-in-asg", "knqb", "y"], ["math44-in-k", "knk", "n"]].forEach(([id, key, fam]) => {
        const input = document.getElementById(id);
        if (!input || !input.parentNode) return;
        const td = input.parentNode;
        td.classList.add("mono-src-cell", `src-${key}`, `sf-${fam}`);
    });
}

function updateTopReadouts(res) {
    const tabExplain = document.getElementById("math44-tabulate-explain");
    const queryExplain = document.getElementById("math44-query-explain");
    const queryNote = document.getElementById("math44-query-note");
    const nTag = document.getElementById("math44-n-tag");

    if (tabExplain) {
        tabExplain.textContent = "";
        if (res.valid) {
            const box = buildKnnExplainCard("tabulate", res);
            if (box) tabExplain.appendChild(box);
        } else {
            const box = buildKnnExplainCard("tabulate", { valid: true, n: res.n || 0, passTotal: 0, failTotal: 0, attQ: 0, asgQ: 0, kEff: 1 });
            if (res.n === 0 && box) tabExplain.appendChild(box);
        }
    }

    if (queryNote) {
        queryNote.textContent = "";
        if (res.valid) {
            const pill = makeEl("span", "dt-check-pill is-ok");
            appendMathParts(pill, [
                "Query ",
                m(`(${fmtNum(res.attQ, 3)},\\; ${fmtNum(res.asgQ, 3)})`),
                " · ",
                m(`k = ${res.kEff}${res.kClamped ? `\\; (\\text{dibatasi dari }${res.kRequested})` : ""}`)
            ]);
            queryNote.appendChild(pill);
        }
    }

    if (queryExplain) {
        queryExplain.textContent = "";
        if (res.valid) {
            const qBox = buildKnnExplainCard("query", res);
            if (qBox) queryExplain.appendChild(qBox);
        }
    }

    if (nTag) {
        const count = res.valid ? res.n : (res.n || 0);
        nTag.textContent = "";
        nTag.classList.toggle("hidden", count <= 0);
        if (count > 0) {
            appendMathParts(nTag, ["Jumlah data ", m("n =")]);
            const nVal = makeEl("span", "lr-n-val mono-src src-knn sf-n");
            nVal.id = "math44-n-val";
            renderTex(String(count), nVal, false);
            nTag.appendChild(nVal);
        }
    }
}

function buildSensitivityList(res) {
    const map = new Map();
    res.kSummary.forEach((item) => map.set(item.k, item));
    if (!map.has(res.kEff)) {
        const passNeighbors = res.selected.filter((nb) => nb.outcome === "pass");
        const failNeighbors = res.selected.filter((nb) => nb.outcome === "fail");
        map.set(res.kEff, {
            k: res.kEff,
            neighbors: res.selected,
            passCount: passNeighbors.length,
            failCount: failNeighbors.length,
            isVoteTie: res.isVoteTie,
            prediction: res.prediction
        });
    }
    return Array.from(map.values()).sort((a, b) => a.k - b.k);
}

export function renderKnnSteps(state) {
    const res = computeKnn(state.rows, state.attQ, state.asgQ, state.k);
    markInputSources(state.rows);
    renderTopFormula44(res);
    updateTopReadouts(res);

    const container = document.getElementById("math44-steps-container");
    if (!container) return;
    container.textContent = "";

    if (!res.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(warn, buildKnnWarnParts(res));
        container.appendChild(makeMonoBand([warn], null, "mono-warn-band"));
        resetSourceLinks(FORM_ID);
        drawKnnArrows();
        return;
    }

    const frag = document.createDocumentFragment();
    const band = (heading, children, stepKey) => {
        frag.appendChild(makeMonoBand([makeMonoHeading(heading), ...children], buildKnnExplainCard(stepKey, res)));
    };
    const keys = (prefix) => res.rows.map((r) => `${prefix}${r.rowIndex}`);

    const distEq = makeEl("div", "mono-eq-line");
    renderTex(
        fxGroupTok(
            "deq",
            `${fxTok("deq-d", keys("knd"), "d", true, "deq")} = \\sqrt{${fxTok("deq-x", keys("knx2"), "dx^2", true, "deq")} + ${fxTok("deq-y", keys("kny2"), "dy^2", true, "deq")}}`
        ),
        distEq,
        true
    );

    const distTable = makeMonoTable(
        [
            { label: "id" },
            { tex: hueTok("x", "att") },
            { tex: hueTok("y", "asg") },
            { tex: fxTok("kdx", keys("kndx"), "dx") },
            { tex: fxTok("kdy", keys("kndy"), "dy") },
            { tex: fxTok("kx2", keys("knx2"), "dx^2") },
            { tex: fxTok("ky2", keys("kny2"), "dy^2") },
            { tex: fxTok("kd2", keys("knd2"), "d^2") },
            { tex: fxTok("kd", keys("knd"), "d") }
        ],
        res.rows.map((r) => {
            const j = r.rowIndex;
            return [
                { rawText: r.id },
                { tex: lite(`kna${j}`, fmtNum(r.att, 3)) },
                { tex: lite(`knb${j}`, fmtNum(r.asg, 3)) },
                cell(srcTok(`kndx${j}`, fmtNum(r.dx, 3), true, [], null, [`src-kna${j}`, "src-knqa"])),
                cell(srcTok(`kndy${j}`, fmtNum(r.dy, 3), true, [], null, [`src-knb${j}`, "src-knqb"])),
                cell(srcTok(`knx2${j}`, fmtNum(r.dx2, 3), true, [], null, [`src-kndx${j}`])),
                cell(srcTok(`kny2${j}`, fmtNum(r.dy2, 3), true, [], null, [`src-kndy${j}`])),
                cell(srcTok(`knd2${j}`, fmtNum(r.d2, 3), true, [], null, [`src-knx2${j}`, `src-kny2${j}`])),
                cell(srcTok(`knd${j}`, fmtNum(r.d, 3), true, [], null, [`src-knd2${j}`]))
            ];
        })
    );
    band([m("3."), " hitung jarak ", m("\\text{Euclidean}")], [distEq, distTable], "distances");

    const sortStrip = makeEl("div", "dt-check-strip");
    sortStrip.appendChild(
        makeEl("span", "dt-check-pill is-ok", `Terdekat #1: ${res.nearest.id} (d = ${fmtNum(res.nearest.d, 3)})`)
    );
    sortStrip.appendChild(
        makeEl("span", "dt-check-pill", "Aturan seri: urutan baris / ID lebih kecil")
    );
    if (res.tieGroups.length > 0) {
        const tieIds = res.tieGroups.map((g) => g.rows.map((r) => r.id).join(" = ")).join(", ");
        sortStrip.appendChild(makeEl("span", "dt-check-pill is-warn", `Seri jarak: ${tieIds}`));
    }
    const sortTable = makeMonoTable(
        [
            { label: "peringkat" },
            { label: "id" },
            { tex: fxTok("sd2", keys("knd2"), "d^2") },
            { tex: fxTok("sd", keys("knd"), "d") },
            { tex: fxTok("sout", res.rows.map((r) => outKey(r)), "\\text{outcome}") },
            { label: "status" }
        ],
        res.sorted.map((r) => {
            const statusTxt = r.isSelected
                ? (r.isTie ? `Dipilih #${r.rank} (seri)` : `Dipilih #${r.rank}`)
                : (r.isTie ? "Seri" : "-");
            const outCls = r.outcome === "pass" ? "sf-p" : "sf-q";
            return [
                { tex: String(r.rank) },
                { rawText: r.id },
                cell(srcTok(`knd2${r.rowIndex}`, fmtNum(r.d2, 3), true)),
                cell(srcTok(`knd${r.rowIndex}`, fmtNum(r.d, 3), true)),
                { tex: lite(outKey(r), `\\text{${r.outcome}}`), cls: outCls },
                { rawText: statusTxt }
            ];
        })
    );
    band([m("4."), " urutkan peringkat tetangga"], [sortStrip, sortTable], "sorting");

    band([m("5."), " plot sebar ", m("2\\text{D}"), " & cincin konsentris"], [renderKnnPlotSvg(res)], "plot");

    const voteStrip = makeEl("div", "dt-check-strip");
    const predCls = res.prediction === "pass" ? "is-ok" : "is-fail";
    const voteBadge = makeEl(
        "span",
        `dt-check-pill ${predCls}`,
        `Hasil (k = ${res.kEff}): ${res.prediction.toUpperCase()} (${res.passCount} pass / ${res.failCount} fail)`
    );
    voteBadge.id = "math44-vote-badge";
    voteStrip.appendChild(voteBadge);
    voteStrip.appendChild(
        makeEl(
            "span",
            `dt-check-pill ${res.voteMarginPct >= 75 ? "is-ok" : "is-warn"}`,
            `Margin: ${fmtNum(res.voteMarginPct, 1)}%${res.isVoteTie ? " (seri suara, ikuti bobot)" : ""}`
        )
    );
    if (res.isFarQuery) {
        voteStrip.appendChild(
            makeEl("span", "dt-check-pill is-warn", `Sinyal jarak jauh: d min = ${fmtNum(res.nearest.d, 3)}`)
        );
    }
    if (res.boundaryTie) {
        voteStrip.appendChild(
            makeEl("span", "dt-check-pill is-warn", `Batas k=${res.kEff} seri di d^2 = ${fmtNum(res.activeBoundary.d2, 3)}`)
        );
    }

    const kRows = buildSensitivityList(res);
    const voteTable = makeMonoTable(
        [
            { tex: fxTok("vk", ["knk"], "k") },
            { label: "tetangga terdekat" },
            { tex: fxTok("vp", kRows.map((item) => `knpc${item.k}`), "\\text{pass}") },
            { tex: fxTok("vf", kRows.map((item) => `knfc${item.k}`), "\\text{fail}") },
            { label: "prediksi" }
        ],
        kRows.map((item) => {
            const passArgs = item.neighbors.filter((nb) => nb.outcome === "pass").map((nb) => `src-knop${nb.rowIndex}`);
            const failArgs = item.neighbors.filter((nb) => nb.outcome === "fail").map((nb) => `src-knof${nb.rowIndex}`);
            const kCell = item.k === res.kEff ? lite("knk", String(item.k)) : String(item.k);
            const predTex = `\\text{${item.prediction.toUpperCase()}}${item.isVoteTie ? "\\;(\\text{bobot})" : ""}`;
            return [
                { tex: kCell },
                { rawText: item.neighbors.map((nb) => `${nb.id}(${nb.outcome[0].toUpperCase()})`).join(", ") },
                cell(srcTok(`knpc${item.k}`, String(item.passCount), true, [], null, passArgs)),
                cell(srcTok(`knfc${item.k}`, String(item.failCount), true, [], null, failArgs)),
                { tex: srcTok("knpred", predTex, false), cls: item.prediction === "pass" ? "sf-p" : "sf-q" }
            ];
        })
    );
    band([m("6."), " voting mayoritas & sensitivitas ", m("k")], [voteStrip, voteTable], "vote");

    const wStrip = makeEl("div", "dt-check-strip");
    const wCls = res.weighted.prediction === "pass" ? "is-ok" : "is-fail";
    const wBadge = makeEl(
        "span",
        `dt-check-pill ${wCls}`,
        `Hasil Berbobot: ${res.weighted.prediction.toUpperCase()}${res.weightedFlipped ? " (berbalik dari mayoritas)" : ""}`
    );
    wBadge.id = "math44-weighted-badge";
    wStrip.appendChild(wBadge);

    const activeWKeys = res.weighted.rows.map((rw) => wKey(rw));
    const activeD2Keys = res.weighted.rows.map((rw) => `knd2${rw.rowIndex}`);
    const wEq = makeEl("div", "mono-eq-line");
    renderTex(
        fxGroupTok(
            "wf",
            `${fxTok("wf-w", activeWKeys, "w_i", true, "wf")} = \\frac{1}{${fxTok("wf-d2-den", activeD2Keys, "d_i^2", true, "wf")}}`
        ),
        wEq,
        true
    );

    const passWArgs = res.weighted.rows.filter((rw) => rw.outcome === "pass").map((rw) => `src-${wKey(rw)}`);
    const failWArgs = res.weighted.rows.filter((rw) => rw.outcome === "fail").map((rw) => `src-${wKey(rw)}`);
    const wTable = makeMonoTable(
        [
            { label: "id" },
            { label: "kelas" },
            { tex: fxTok("wd2", activeD2Keys, "d^2") },
            { tex: fxTok("ww", activeWKeys, "w_i = 1 / d_i^2") }
        ],
        res.weighted.rows.map((rw) => [
            { rawText: rw.id },
            { tex: lite(outKey(rw), `\\text{${rw.outcome}}`), cls: rw.outcome === "pass" ? "sf-p" : "sf-q" },
            cell(srcTok(`knd2${rw.rowIndex}`, fmtNum(rw.d2, 3), true)),
            cell(
                rw.d2 <= 1e-12
                    ? srcTok(wKey(rw), "1\\;(\\text{jarak }0)", true, [], null, [`src-knd2${rw.rowIndex}`])
                    : srcTok(wKey(rw), fmtDist(rw.weight, 6), true, [], null, [`src-knd2${rw.rowIndex}`])
            )
        ]),
        [
            [
                { rawText: "total pass" },
                { tex: "\\text{pass}", cls: "sf-p" },
                { rawText: "" },
                cell(srcTok("knWp", fmtDist(res.weighted.wPass, 6), true, [], null, passWArgs))
            ],
            [
                { rawText: "total fail" },
                { tex: "\\text{fail}", cls: "sf-q" },
                { rawText: "" },
                cell(srcTok("knWf", fmtDist(res.weighted.wFail, 6), true, [], null, failWArgs))
            ]
        ]
    );

    const compareEq = makeEl("div", "mono-eq-line");
    const cmpSign = res.weighted.wPass >= res.weighted.wFail ? "\\ge" : "<";
    renderTex(
        `W_{\\text{pass}} = ${srcTok("knWp", fmtDist(res.weighted.wPass, 6))} \\;${cmpSign}\\; W_{\\text{fail}} = ${srcTok("knWf", fmtDist(res.weighted.wFail, 6))} \\;\\Rightarrow\\; ${srcTok("knwpred", `\\text{${res.weighted.prediction.toUpperCase()}}`, false)}`,
        compareEq,
        true
    );
    band([m("7."), " voting berbobot ", m("1 / d^2")], [wStrip, wEq, wTable, compareEq], "weightedVote");

    container.appendChild(frag);
    resetSourceLinks(FORM_ID);
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawKnnArrows);
    } else {
        drawKnnArrows();
    }
}
