import {
    fmtFixed,
    fmtTrim,
    evaluateAllFeatures,
    buildDecisionTree
} from "./math-calc-43-engine.js";
import { renderDecisionTreeSvg } from "./math-calc-43-visuals.js?v=72";
import { buildDtExplainCard } from "./math-calc-43-explain.js?v=72";
import {
    makeEl,
    renderTex,
    makeFractionFlowCard,
    drawFractionStageArrows,
    makeMonoTable,
    makeMonoBand,
    makeMonoHeading
} from "./math-calc-39-cards.js?v=72";
import { m, appendMathParts, srcTok, fxCls, fxTok, fxGroupCls, fxGroupTok } from "./math-calc-39-explain.js?v=72";
import { resetSourceLinks, redrawSourceLinks } from "./math-calc-39-links.js?v=72";

const FORM_ID = "math-calc-form-43";

const dec = (v) => fmtFixed(v, 3);
const pill = (key, val) => srcTok(key, String(val));
const cell = (tex) => ({ tex, cls: "lr-calc-cell" });

function renderTopFormula43(evalRes) {
    const el = document.getElementById("math-calc-formula-display-43");
    if (!el) return;
    el.textContent = "";
    const features = evalRes && evalRes.valid ? evalRes.features : [];
    const branchKeys = (prefix) => features.flatMap((ev, fi) => ev.branches.map((_, b) => `${prefix}${fi}b${b}`));
    const part = (id, operands, tex) => fxTok(`hero-${id}`, operands, tex, true, "hero");
    const gain = part("gain", features.map((_, fi) => `dtG${fi}`), "\\text{Gain}(S,A)");
    const h = part("h", ["dtH"], "H(S)");
    const nv = part("nv", branchKeys("dtbn"), "n_v");
    const n = part("n-den", ["dtn"], "n");
    const hv = part("hv", branchKeys("dtbh"), "H(S_v)");
    renderTex(fxGroupTok("hero", `${gain} = ${h} - \\sum_v \\frac{${nv}}{${n}}\\,${hv}`), el, false);
}

export function drawDtArrows() {
    const form = document.getElementById(FORM_ID);
    if (!form) return;
    form.querySelectorAll(".lr-frac-stage").forEach((stage, idx) => {
        drawFractionStageArrows(stage, idx, "lr-frac-head-43");
    });
    redrawSourceLinks(FORM_ID);
}

function markInputSources(catRows, featureDefs) {
    const tbody = document.getElementById("math43-tabulate-body");
    if (!tbody) return;
    tbody.querySelectorAll(".lr-tab-input-cell").forEach((td) => {
        Array.from(td.classList)
            .filter((c) => c === "mono-src-cell" || c.startsWith("src-") || c.startsWith("sf-"))
            .forEach((c) => td.classList.remove(c));
    });
    Array.from(tbody.children)
        .filter((tr) => tr.dataset.filled === "1")
        .forEach((tr, j) => {
            const row = catRows[j];
            if (!row) return;
            featureDefs.forEach((_, fi) => {
                tr.children[fi + 1].classList.add("mono-src-cell", `src-dtf${fi}r${j}`, "sf-n");
            });
            tr.children[featureDefs.length + 1].classList.add("mono-src-cell", `src-dto${j}`, row.outcome === "pass" ? "sf-y" : "sf-q");
        });
}

function wireSources(feeds) {
    const form = document.getElementById(FORM_ID);
    if (!form) return;
    feeds.forEach((sources, key) => {
        const origin = form.querySelector(`.mono-src.src-${key}`);
        if (origin && sources.length) origin.classList.add("mono-arg", ...sources.map((s) => `arg-src-${s}`));
    });
}

function fraction({ id, symTex, numTex, numKey, resKey, numVal, n, resVal, family }) {
    return makeFractionFlowCard({
        symTex,
        numTex,
        denTex: "n",
        numValTex: String(numVal),
        denValTex: String(n),
        resValTex: dec(resVal),
        numCls: `mono-src src-${numKey} sf-${family}`,
        denCls: "mono-src src-dtn sf-n",
        resCls: `mono-src src-${resKey} sf-${family}`,
        extraCls: "mono-open-diagram",
        leftCls: fxGroupCls(id),
        symFx: fxCls(`${id}-sym`, [resKey], true, id),
        numFx: fxCls(`${id}-num`, [numKey], true, id),
        denFx: fxCls(`${id}-den`, ["dtn"], true, id),
        strokeColor: "currentColor"
    });
}

function checkStrip(texts) {
    const strip = makeEl("div", "dt-check-strip");
    texts.forEach((t) => strip.appendChild(makeEl("span", "dt-check-pill is-ok", t)));
    return strip;
}

function impurityTable(ent) {
    const logCell = (p, logKey, pKey, log) => cell(pill(logKey, p > 0 ? dec(log) : "0"));
    const row = (name, p, log, term, pKey, logKey, termKey) => [
        { tex: `\\text{${name}}` },
        { tex: pill(pKey, dec(p)) },
        logCell(p, logKey, pKey, log),
        cell(p > 0 ? `-${pill(pKey, dec(p))} \\cdot (${pill(logKey, dec(log))})` : "0"),
        cell(pill(termKey, dec(term)))
    ];
    const both = ["dtpp", "dtpf"];
    return makeMonoTable(
        [
            { label: "kelas" },
            { tex: fxTok("hp", both, "p_i") },
            { tex: fxTok("hl", both, "\\log_2 p_i = \\frac{\\ln p_i}{0.693}") },
            { tex: fxTok("hf", [...both, "dtlp", "dtlf"], "-p_i \\cdot \\log_2 p_i\\text{ formula}") },
            { tex: fxTok("ht", ["dttp", "dttf"], "\\text{suku}") }
        ],
        [
            row("pass", ent.pPass, ent.log2Pass, ent.termPass, "dtpp", "dtlp", "dttp"),
            row("fail", ent.pFail, ent.log2Fail, ent.termFail, "dtpf", "dtlf", "dttf")
        ],
        [
            { rawText: "H(root)" },
            { tex: pill("dtsp", dec(ent.sumP)) },
            { rawText: "" },
            cell(`${pill("dttp", dec(ent.termPass))} + ${pill("dttf", dec(ent.termFail))}`),
            cell(pill("dtH", dec(ent.H)))
        ]
    );
}

function featureTable(ev, fi, rows, feeds) {
    const keys = (prefix) => ev.branches.map((_, b) => `${prefix}${fi}b${b}`);
    const body = ev.branches.map((br, b) => {
        const at = `${fi}b${b}`;
        const members = rows.map((r, j) => ({ r, j })).filter(({ r }) => String(r[ev.featureKey]) === br.value);
        const outcomes = (o) => members.filter(({ r }) => r.outcome === o).map(({ j }) => `dto${j}`);
        feeds.set(`dtbp${at}`, outcomes("pass"));
        feeds.set(`dtbf${at}`, outcomes("fail"));
        feeds.set(`dtbn${at}`, members.map(({ j }) => `dtf${fi}r${j}`));
        feeds.set(`dtbh${at}`, [`dtbp${at}`, `dtbf${at}`]);
        feeds.set(`dtbw${at}`, [`dtbn${at}`, "dtn", `dtbh${at}`]);
        const pure = br.ent.isPure ? "\\;(\\text{murni})" : "";
        return [
            { rawText: br.value },
            { rawText: br.ids.join(", ") },
            { tex: pill(`dtbp${at}`, br.pass) },
            { tex: pill(`dtbf${at}`, br.fail) },
            { tex: pill(`dtbn${at}`, br.n) },
            cell(`${pill(`dtbh${at}`, dec(br.entropy))}${pure}`),
            cell(`\\frac{${pill(`dtbn${at}`, br.n)}}{${pill("dtn", ev.n)}}\\cdot ${pill(`dtbh${at}`, dec(br.entropy))} = ${pill(`dtbw${at}`, dec(br.weightedEntropyTerm))}`)
        ];
    });
    feeds.set(`dttP${fi}`, keys("dtbp"));
    feeds.set(`dttF${fi}`, keys("dtbf"));
    feeds.set(`dttN${fi}`, keys("dtbn"));
    feeds.set(`dtW${fi}`, keys("dtbw"));
    return makeMonoTable(
        [
            { label: "cabang" },
            { label: "data" },
            { tex: fxTok(`fp${fi}`, keys("dtbp"), "\\text{pass}") },
            { tex: fxTok(`ff${fi}`, keys("dtbf"), "\\text{fail}") },
            { tex: fxTok(`fn${fi}`, keys("dtbn"), "n_v") },
            { tex: fxTok(`fh${fi}`, keys("dtbh"), "H(v)") },
            { tex: fxTok(`fw${fi}`, keys("dtbw"), "\\frac{n_v}{n}\\cdot H(v)") }
        ],
        body,
        [
            { rawText: "total" },
            { rawText: "" },
            { tex: pill(`dttP${fi}`, ev.pass) },
            { tex: pill(`dttF${fi}`, ev.fail) },
            { tex: pill(`dttN${fi}`, ev.checks.sumN) },
            { rawText: "Weighted H" },
            cell(pill(`dtW${fi}`, dec(ev.weightedEntropy)))
        ]
    );
}

function treeTokens(tree, evalRes) {
    return (node) => {
        if (node.id === tree.root.id) return { pass: "dtP", fail: "dtF", n: "dtn", h: "dtH" };
        if (node.parentId !== tree.root.id) return null;
        const fi = evalRes.features.findIndex((ev) => ev.featureKey === tree.root.splitFeature);
        const b = fi < 0 ? -1 : evalRes.features[fi].branches.findIndex((br) => br.value === node.branchLabel);
        if (b < 0) return null;
        const at = `${fi}b${b}`;
        return { pass: `dtbp${at}`, fail: `dtbf${at}`, n: `dtbn${at}`, h: `dtbh${at}` };
    };
}

function renderClassificationSteps(frag, state, evalRes, feeds) {
    const { catRows, catFeatureDefs } = state;
    if (!evalRes.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(warn, ["Isi minimal ", m("2"), " baris data lengkap terlebih dahulu agar pohon keputusan bisa dihitung."]);
        frag.appendChild(makeMonoBand([warn], null, "mono-warn-band"));
        return;
    }

    const { rootEnt } = evalRes;
    const band = (title, children, note) => {
        const head = title ? [makeMonoHeading(title)] : [];
        frag.appendChild(makeMonoBand([...head, ...children], note));
    };

    const outcomes = (o) => catRows.map((r, j) => (r.outcome === o ? `dto${j}` : null)).filter(Boolean);
    feeds.set("dtn", catRows.map((_, j) => `dto${j}`));
    feeds.set("dtP", outcomes("pass"));
    feeds.set("dtF", outcomes("fail"));
    feeds.set("dtpp", ["dtP", "dtn"]);
    feeds.set("dtpf", ["dtF", "dtn"]);
    band(
        [m("2."), " hitung node induk (", m(`${rootEnt.pass}\\text{ pass},\\; ${rootEnt.fail}\\text{ fail}`), ")"],
        [
            fraction({ id: "ppf", symTex: "p(\\text{pass})", numTex: "\\text{pass}", numKey: "dtP", resKey: "dtpp", numVal: rootEnt.pass, n: rootEnt.n, resVal: rootEnt.pPass, family: "y" }),
            fraction({ id: "pff", symTex: "p(\\text{fail})", numTex: "\\text{fail}", numKey: "dtF", resKey: "dtpf", numVal: rootEnt.fail, n: rootEnt.n, resVal: rootEnt.pFail, family: "q" }),
            checkStrip([`Cek gratis peluang: ${dec(rootEnt.pPass)} + ${dec(rootEnt.pFail)} = ${dec(rootEnt.sumP)}`])
        ],
        buildDtExplainCard("rootProb", { ent: rootEnt })
    );

    feeds.set("dtlp", ["dtpp"]);
    feeds.set("dtlf", ["dtpf"]);
    feeds.set("dttp", ["dtpp", "dtlp"]);
    feeds.set("dttf", ["dtpf", "dtlf"]);
    feeds.set("dtsp", ["dtpp", "dtpf"]);
    feeds.set("dtH", ["dttp", "dttf"]);
    band(
        [m("3."), " hitung ", m("H(\\text{root})"), " (3 desimal)"],
        [impurityTable(rootEnt)],
        buildDtExplainCard("rootImpurity", { ent: rootEnt })
    );

    evalRes.features.forEach((ev, fi) => {
        const card = makeEl("div", "dt-feature-eval-card");
        card.append(
            makeMonoHeading(`Fitur: ${ev.featureLabel}`, true),
            featureTable(ev, fi, catRows, feeds),
            checkStrip([`Cek baris: ${ev.checks.sumN}/${ev.n}`, `Cek bobot: ${dec(ev.checks.weightSum)}`, `Gain = ${dec(ev.gainEntropy)} >= 0`])
        );
        band(fi === 0 ? [m("4."), " evaluasi split setiap fitur & 3 cek gratis"] : null, [card], buildDtExplainCard("featureSplit", { ev }));
    });

    const gainKeys = evalRes.features.map((_, fi) => `dtG${fi}`);
    const rankChildren = [makeMonoTable(
        [
            { label: "fitur" },
            { tex: fxTok("rw", evalRes.features.map((_, fi) => `dtW${fi}`), "\\text{Weighted } H") },
            { tex: fxTok("rg", gainKeys, "\\text{Gain (Entropy)}") },
            { label: "keputusan" }
        ],
        evalRes.features.map((ev, fi) => {
            const isWin = evalRes.winner && ev.featureKey === evalRes.winner.featureKey && !evalRes.isXorTie;
            feeds.set(`dtG${fi}`, ["dtH", `dtW${fi}`]);
            return [
                { rawText: ev.featureLabel },
                cell(pill(`dtW${fi}`, dec(ev.weightedEntropy))),
                cell(pill(`dtG${fi}`, dec(ev.gainEntropy))),
                { rawText: evalRes.isXorTie ? "Seri 0 (XOR)" : isWin ? "Pemenang Split" : "-" }
            ];
        })
    )];
    if (evalRes.isXorTie) {
        const xorNote = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(xorNote, [
            "Semua fitur menghasilkan ",
            m("\\text{Gain} = 0.000"),
            " seperti pola ",
            m("\\text{XOR}"),
            ", jadi pemilihan satu fitur saja tidak memisahkan kelas pada langkah pertama."
        ]);
        rankChildren.push(xorNote);
    }
    band([m("5."), " bandingkan gain & pilih pemenang"], rankChildren, buildDtExplainCard("ranking", { evalRes }));

    const tree = buildDecisionTree(catRows, catFeatureDefs, { criterion: "entropy" });
    const treeChildren = [];
    if (tree.valid) {
        treeChildren.push(
            checkStrip([
                `Total node: ${tree.nodeCount}`,
                `H > 0: ${tree.nonZeroEntropyCount} node`,
                `Daun: ${tree.leafCount} (depth ${tree.maxDepthReached})`,
                `Tebakan benar: ${fmtTrim(tree.trainAccuracy, 1)}%`
            ]),
            renderDecisionTreeSvg(tree, { selectedNodeId: "__none__", tokens: treeTokens(tree, evalRes) })
        );
    }
    band([m("6."), " rekursi penuh menjadi pohon keputusan"], treeChildren, buildDtExplainCard("tree", { tree }));
}

export function renderDtSteps(state) {
    const tabExplain = document.getElementById("math43-tabulate-explain");
    const nTag = document.getElementById("math43-n-tag");
    const container = document.getElementById("math43-steps-container");
    if (!container) return;

    const validCount = state.catRows.length;
    if (tabExplain) {
        tabExplain.textContent = "";
        const tbBox = buildDtExplainCard("tabulate", { n: validCount });
        if (tbBox) tabExplain.appendChild(tbBox);
    }

    if (nTag) {
        nTag.textContent = "";
        nTag.classList.toggle("hidden", validCount <= 0);
        if (validCount > 0) {
            appendMathParts(nTag, ["Jumlah data ", m("n =")]);
            const nVal = makeEl("span", "lr-n-val mono-src src-dtn sf-n");
            nVal.id = "math43-n-val";
            renderTex(String(validCount), nVal, false);
            nTag.appendChild(nVal);
        }
    }

    markInputSources(state.catRows, state.catFeatureDefs);
    const evalRes = evaluateAllFeatures(state.catRows, state.catFeatureDefs, "entropy", false);
    renderTopFormula43(evalRes);

    container.textContent = "";
    const frag = document.createDocumentFragment();
    const feeds = new Map();
    renderClassificationSteps(frag, state, evalRes, feeds);
    container.appendChild(frag);
    wireSources(feeds);

    resetSourceLinks(FORM_ID);
    if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(drawDtArrows);
    } else {
        drawDtArrows();
    }
}
