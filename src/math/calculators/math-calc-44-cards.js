import { computeKnn, fmtDist, fmtNum } from "./math-calc-44-engine.js";
import { renderKnnPlotSvg } from "./math-calc-44-visuals.js";
import { buildKnnExplainCard, buildKnnWarnParts } from "./math-calc-44-explain.js?v=54";
import {
    makeEl,
    renderTex,
    makeArrow,
    makeSection,
    makeTexTable,
    wrapNeg
} from "./math-calc-39-cards.js";
import { m, appendMathParts } from "./math-calc-39-explain.js?v=54";

const KNN_TOKEN_KEYS = ["dx", "dy", "d", "k", "pass", "fail", "w"];

export function renderTopFormula44() {
    const el = document.getElementById("math-calc-formula-display-44");
    if (!el) return;
    el.textContent = "";
    const tex = "\\htmlClass{knn-tok-d}{d(x,q)} = \\sqrt{\\htmlClass{knn-tok-dx}{(att - att_q)^2} + \\htmlClass{knn-tok-dy}{(asg - asg_q)^2}} \\quad,\\quad \\htmlClass{knn-tok-k}{k} = \\text{jumlah tetangga}";
    renderTex(tex, el, false);
}

export function bindKnnTokenHover(root) {
    if (!root) return;
    KNN_TOKEN_KEYS.forEach((key) => {
        const cls = `knn-tok-${key}`;
        const glow = `knn-glow-${key}`;
        root.querySelectorAll(`.${cls}`).forEach((node) => {
            if (node.dataset.knnHoverBound === "1") return;
            node.dataset.knnHoverBound = "1";
            node.addEventListener("mouseenter", () => {
                root.querySelectorAll(`.${cls}`).forEach((el) => el.classList.add(glow));
            });
            node.addEventListener("mouseleave", () => {
                root.querySelectorAll(`.${cls}`).forEach((el) => el.classList.remove(glow));
            });
        });
    });
}

function attachExplain(sec, stepKey, res) {
    const box = buildKnnExplainCard(stepKey, res);
    if (box) sec.appendChild(box);
}

function updateTopReadouts(res) {
    const tabExplain = document.getElementById("math44-tabulate-explain");
    const queryExplain = document.getElementById("math44-query-explain");
    const queryNote = document.getElementById("math44-query-note");
    const braceSide = document.getElementById("math44-brace-side");
    const nTag = document.getElementById("math44-n-tag");

    if (tabExplain) {
        tabExplain.textContent = "";
        if (res.valid) {
            const box = buildKnnExplainCard("tabulate", res);
            if (box) tabExplain.appendChild(box);
        }
    }

    if (queryNote) {
        queryNote.textContent = "";
        if (res.valid) {
            const pill = makeEl("span", "dt-check-pill is-ok");
            appendMathParts(pill, [
                "Query ",
                m(`(${fmtNum(res.attQ, 2)},\\; ${fmtNum(res.asgQ, 2)})`),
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

    if (braceSide && nTag) {
        const count = res.valid ? res.n : (res.n || 0);
        if (count > 0) {
            braceSide.classList.remove("hidden");
            nTag.textContent = "";
            appendMathParts(nTag, ["jumlah data ", m("=")]);
            const nValSpan = makeEl("span", "lr-n-val knn-tok-pass");
            nValSpan.id = "math44-n-val";
            renderTex(String(count), nValSpan, false);
            nTag.appendChild(nValSpan);
        } else {
            braceSide.classList.add("hidden");
        }
    }
}

export function renderKnnSteps(state) {
    const container = document.getElementById("math44-steps-container");
    const res = computeKnn(state.rows, state.attQ, state.asgQ, state.k);
    updateTopReadouts(res);
    if (!container) return;

    container.textContent = "";
    const frag = document.createDocumentFragment();

    if (!res.valid) {
        const warn = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(warn, buildKnnWarnParts(res));
        frag.appendChild(warn);
        container.appendChild(frag);
        return;
    }

    frag.appendChild(makeArrow());
    const distSec = makeSection([m("3."), " hitung jarak ", m("\\text{Euclidean}"), " & peringkat tetangga"]);
    const distStrip = makeEl("div", "dt-check-strip");
    distStrip.appendChild(
        makeEl("span", "dt-check-pill is-ok", `Terdekat #1: ${res.nearest.id} (d = ${fmtDist(res.nearest.d, 4)})`)
    );
    distStrip.appendChild(
        makeEl("span", "dt-check-pill is-ok", `Batas k=${res.kEff}: ${res.activeBoundary.id} (d^2 = ${fmtNum(res.activeBoundary.d2, 2)})`)
    );
    if (res.tieGroups.length > 0) {
        const tieIds = res.tieGroups.map((g) => g.rows.map((r) => r.id).join(" = ")).join(", ");
        distStrip.appendChild(makeEl("span", "dt-check-pill is-warn", `Seri: ${tieIds}`));
    }
    distSec.appendChild(distStrip);

    distSec.appendChild(
        makeTexTable(
            [
                { label: "id" },
                { tex: "att" },
                { tex: "asg" },
                { tex: "\\htmlClass{knn-tok-dx}{dx}" },
                { tex: "\\htmlClass{knn-tok-dy}{dy}" },
                { tex: "d^2" },
                { tex: "\\htmlClass{knn-tok-d}{d}" },
                { tex: "\\htmlClass{knn-tok-k}{\\text{rank}}" },
                { label: "status" }
            ],
            res.rows.map((r) => {
                const clsOutcome = r.outcome === "pass" ? "knn-tok-pass" : "knn-tok-fail";
                const statusTxt = r.isSelected
                    ? (r.isTie ? `Dipilih #${r.rank} (Seri)` : `Dipilih #${r.rank}`)
                    : (r.isTie ? "Seri" : "-");
                return [
                    { rawText: r.id },
                    { tex: fmtNum(r.att, 2) },
                    { tex: fmtNum(r.asg, 2) },
                    { tex: `\\htmlClass{knn-tok-dx}{${wrapNeg(r.dx, 2)}}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{knn-tok-dy}{${wrapNeg(r.dy, 2)}}`, cls: "lr-calc-cell" },
                    { tex: fmtNum(r.d2, 2), cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{knn-tok-d}{${fmtDist(r.d, 4)}}`, cls: "lr-calc-cell" },
                    { tex: `\\htmlClass{knn-tok-k}{${r.rank}}`, cls: r.isSelected ? clsOutcome : "" },
                    { rawText: statusTxt }
                ];
            })
        )
    );
    attachExplain(distSec, "distances", res);
    frag.appendChild(distSec);

    frag.appendChild(makeArrow());
    const plotSec = makeSection([m("4."), " plot sebar ", m("2\\text{D}"), " & cincin tetangga konsentris"]);
    plotSec.appendChild(renderKnnPlotSvg(res));
    attachExplain(plotSec, "plot", res);
    frag.appendChild(plotSec);

    frag.appendChild(makeArrow());
    const voteSec = makeSection([m("5."), " voting mayoritas & uji sensitivitas ", m("k")]);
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
            `Margin: ${fmtNum(res.voteMarginPct, 1)}%${res.isVoteTie ? " (seri suara, ikuti bobot 1/d^2)" : ""}`
        )
    );
    if (res.isFarQuery) {
        voteStrip.appendChild(
            makeEl("span", "dt-check-pill is-warn", `Sinyal jarak jauh: d min = ${fmtDist(res.nearest.d, 2)}`)
        );
    }
    if (res.boundaryTie) {
        voteStrip.appendChild(
            makeEl("span", "dt-check-pill is-warn", `Batas k=${res.kEff} seri di d^2 = ${fmtNum(res.activeBoundary.d2, 2)}`)
        );
    }
    voteSec.appendChild(voteStrip);

    voteSec.appendChild(
        makeTexTable(
            [
                { tex: "\\htmlClass{knn-tok-k}{k}" },
                { label: "tetangga terdekat" },
                { tex: "\\htmlClass{knn-tok-pass}{\\text{pass}}" },
                { tex: "\\htmlClass{knn-tok-fail}{\\text{fail}}" },
                { label: "keputusan" }
            ],
            res.kSummary.map((item) => [
                { tex: `\\htmlClass{knn-tok-k}{${item.k}}` },
                { rawText: item.neighbors.map((nb) => `${nb.id}(${nb.outcome[0].toUpperCase()})`).join(", ") },
                { tex: `\\htmlClass{knn-tok-pass}{${item.passCount}}`, cls: "lr-calc-cell" },
                { tex: `\\htmlClass{knn-tok-fail}{${item.failCount}}`, cls: "lr-calc-cell" },
                { rawText: `${item.prediction.toUpperCase()}${item.isVoteTie ? " (bobot)" : ""}` }
            ])
        )
    );
    attachExplain(voteSec, "vote", res);
    frag.appendChild(voteSec);

    frag.appendChild(makeArrow());
    const weightSec = makeSection([m("6."), " voting berbobot ", m("1/d^2")]);
    const wStrip = makeEl("div", "dt-check-strip");
    const wCls = res.weighted.prediction === "pass" ? "is-ok" : "is-fail";
    const wBadge = makeEl(
        "span",
        `dt-check-pill ${wCls}`,
        `Hasil Berbobot: ${res.weighted.prediction.toUpperCase()}${res.weightedFlipped ? " (berbalik dari mayoritas)" : ""}`
    );
    wBadge.id = "math44-weighted-badge";
    wStrip.appendChild(wBadge);
    weightSec.appendChild(wStrip);

    weightSec.appendChild(
        makeTexTable(
            [
                { label: "id" },
                { label: "kelas" },
                { tex: "d^2" },
                { tex: "\\htmlClass{knn-tok-w}{w_i = 1/d_i^2}" }
            ],
            res.weighted.rows.map((rw) => [
                { rawText: rw.id },
                { rawText: rw.outcome.toUpperCase() },
                { tex: fmtNum(rw.d2, 2), cls: "lr-calc-cell" },
                {
                    tex: rw.d2 <= 1e-12
                        ? "\\htmlClass{knn-tok-w}{1\\; (\\text{jarak }0)}"
                        : `\\htmlClass{knn-tok-w}{${fmtDist(rw.weight, 6)}}`,
                    cls: "lr-calc-cell"
                }
            ]),
            [
                [
                    { label: "Total bobot pass" },
                    { rawText: "PASS" },
                    { tex: "-" },
                    { tex: `\\htmlClass{knn-tok-pass}{${fmtDist(res.weighted.wPass, 6)}}`, cls: "lr-calc-cell" }
                ],
                [
                    { label: "Total bobot fail" },
                    { rawText: "FAIL" },
                    { tex: "-" },
                    { tex: `\\htmlClass{knn-tok-fail}{${fmtDist(res.weighted.wFail, 6)}}`, cls: "lr-calc-cell" }
                ]
            ]
        )
    );
    attachExplain(weightSec, "weightedVote", res);
    frag.appendChild(weightSec);

    container.appendChild(frag);
    const form44 = document.getElementById("math-calc-form-44");
    bindKnnTokenHover(form44);
}
