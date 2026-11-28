import { fmtNum } from "./math-calc-39-engine.js";
import { m, appendMathParts } from "./math-calc-39-explain.js";
import { makeEl, renderTex, makeArrow, makeSection, makeTexTable } from "./math-calc-39-cards.js";
import { ELEMENTS, CATEGORY_META, BLOCK_META } from "./math-calc-41-data.js";
import {
    getRadiusValue,
    getIeValue,
    computeSlaterZeff,
    computeTrendDomain,
    KJ_PER_EV
} from "./math-calc-41-engine.js";
import { buildPeriodicOverviewExplain, buildPeriodicStepExplain } from "./math-calc-41-explain.js";

const HEAT_COLORS = {
    radius: [56, 189, 248],
    en: [52, 211, 153],
    ie: [251, 191, 36],
    zeff: [192, 132, 252]
};

export function renderTopFormula41() {
    const el = document.getElementById("math-calc-formula-display-41");
    if (!el) return;
    el.textContent = "";
    const tex = "\\htmlClass{lr-tok-err}{Z_{\\text{eff}}} = Z - S, \\quad \\htmlClass{lr-tok-y}{r} \\propto \\frac{n^2}{\\htmlClass{lr-tok-err}{Z_{\\text{eff}}}}, \\quad \\htmlClass{lr-tok-w1}{\\Delta\\chi} = |\\chi_A - \\chi_B|";
    renderTex(tex, el, false);
}

function makeHorizontalArrowsBar() {
    const bar = makeEl("div", "pt-top-arrows");
    const items = [
        {
            cls: "pt-arrow-r",
            dir: "left",
            title: "Jari-Jari Atom Meningkat",
            tex: "r\\;(\\text{pm})",
            spheres: true
        },
        {
            cls: "pt-arrow-en",
            dir: "right",
            title: "Keelektronegatifan Meningkat",
            tex: "\\chi\\;(0.70 - 3.98)",
            spheres: false
        },
        {
            cls: "pt-arrow-ie",
            dir: "right",
            title: "Energi Ionisasi Meningkat",
            tex: "\\text{IE}_1\\;(376 - 2372\\;\\text{kJ/mol})",
            spheres: false
        }
    ];
    items.forEach((item) => {
        const card = makeEl("div", `pt-arrow-pill ${item.cls}`);
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "pt-harrow-svg");
        svg.setAttribute("viewBox", "0 0 240 22");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute(
            "d",
            item.dir === "left"
                ? "M 234 11 L 12 11 M 22 4 L 10 11 L 22 18"
                : "M 6 11 L 228 11 M 218 4 L 230 11 L 218 18"
        );
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.8");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        if (item.spheres) {
            [3, 4.5, 6, 7.5, 9].forEach((rad, i) => {
                const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
                c.setAttribute("cx", String(184 - i * 26));
                c.setAttribute("cy", "11");
                c.setAttribute("r", String(rad));
                c.setAttribute("fill", "currentColor");
                c.setAttribute("fill-opacity", String(0.28 + i * 0.12));
                svg.appendChild(c);
            });
        }
        const meta = makeEl("div", "pt-arrow-meta");
        meta.appendChild(makeEl("span", "pt-arrow-title", item.title));
        const sub = makeEl("span", "pt-arrow-tex");
        renderTex(item.tex, sub, false);
        meta.appendChild(sub);
        card.append(meta, svg);
        bar.appendChild(card);
    });
    return bar;
}

function makeVerticalArrowsCol() {
    const col = makeEl("div", "pt-left-arrows");
    const items = [
        { cls: "pt-arrow-r", dir: "down", label: "r" },
        { cls: "pt-arrow-en", dir: "up", label: "\\chi" },
        { cls: "pt-arrow-ie", dir: "up", label: "\\text{IE}_1" }
    ];
    items.forEach((item) => {
        const track = makeEl("div", `pt-varrow-track ${item.cls}`);
        const tag = makeEl("span", "pt-varrow-lbl");
        renderTex(item.label, tag, false);
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "pt-varrow-svg");
        svg.setAttribute("viewBox", "0 0 18 220");
        svg.setAttribute("preserveAspectRatio", "none");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute(
            "d",
            item.dir === "down"
                ? "M 9 6 L 9 212 M 3 202 L 9 214 L 15 202"
                : "M 9 214 L 9 8 M 3 18 L 9 6 L 15 18"
        );
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.8");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        track.append(tag, svg);
        col.appendChild(track);
    });
    return col;
}

function getTileTrendValue(el, viewMode, radiusMode, ieUnit) {
    if (viewMode === "radius") return getRadiusValue(el, radiusMode);
    if (viewMode === "en") return el.en;
    if (viewMode === "ie") return getIeValue(el, ieUnit);
    if (viewMode === "zeff") return computeSlaterZeff(el.z).zeff;
    return null;
}

function formatTileVal(val, viewMode) {
    if (val === null || val === undefined) return "\u2013";
    if (viewMode === "en") return fmtNum(val, 2);
    if (viewMode === "zeff") return fmtNum(val, 2);
    if (viewMode === "ie") return fmtNum(val, 0);
    return fmtNum(val, 0);
}

function buildLegendBox(viewMode, radiusMode, ieUnit, domain) {
    const box = makeEl("div", "pt-legend");
    if (viewMode === "block") {
        Object.entries(BLOCK_META).forEach(([k, info]) => {
            const chip = makeEl("span", `pt-legend-chip ${info.cls}`);
            const dot = makeEl("span", "pt-legend-dot");
            const txt = makeEl("span");
            appendMathParts(txt, ["Blok ", m(k)]);
            chip.append(dot, txt);
            box.appendChild(chip);
        });
        return box;
    }
    if (viewMode === "category") {
        Object.values(CATEGORY_META).forEach((info) => {
            const chip = makeEl("span", `pt-legend-chip ${info.cls}`);
            chip.append(makeEl("span", "pt-legend-dot"), makeEl("span", "", info.label));
            box.appendChild(chip);
        });
        return box;
    }
    const rgb = HEAT_COLORS[viewMode] || HEAT_COLORS.radius;
    const unitTex = viewMode === "radius"
        ? `\\text{pm} (${radiusMode})`
        : viewMode === "ie"
            ? (ieUnit === "ev" ? "\\text{eV}" : "\\text{kJ/mol}")
            : viewMode === "en"
                ? "\\chi"
                : "Z_{\\text{eff}}";
    const scaleRow = makeEl("div", "pt-heat-legend");
    const minEl = makeEl("span", "pt-heat-bound");
    renderTex(fmtNum(domain.min, viewMode === "en" || viewMode === "zeff" ? 2 : 0), minEl, false);
    const bar = makeEl("span", "pt-heat-bar");
    bar.style.background = `linear-gradient(90deg, rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.12), rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.78))`;
    const maxEl = makeEl("span", "pt-heat-bound");
    renderTex(`${fmtNum(domain.max, viewMode === "en" || viewMode === "zeff" ? 2 : 0)}\\;${unitTex}`, maxEl, false);
    const naChip = makeEl("span", "pt-legend-chip pt-tile-na");
    naChip.append(makeEl("span", "pt-legend-dot"), makeEl("span", "", "Tak diketahui"));
    scaleRow.append(minEl, bar, maxEl, naChip);
    box.appendChild(scaleRow);
    return box;
}

export function renderCenterCallout(calloutEl, cmp, hoverEl, viewMode, radiusMode, ieUnit, domain) {
    if (!calloutEl) return;
    calloutEl.textContent = "";
    const top = makeEl("div", "pt-callout-main");
    if (hoverEl) {
        const rVal = getRadiusValue(hoverEl, radiusMode);
        const ieVal = getIeValue(hoverEl, ieUnit);
        const zeff = computeSlaterZeff(hoverEl.z).zeff;
        const head = makeEl("div", "pt-callout-head");
        const symSpan = makeEl("span", "pt-callout-sym");
        renderTex(`{}_{${hoverEl.z}}\\mathrm{${hoverEl.sym}}`, symSpan, false);
        head.append(symSpan, makeEl("span", "pt-callout-name", `${hoverEl.name} (${CATEGORY_META[hoverEl.category].label})`));
        const metrics = makeEl("div", "pt-callout-metrics");
        const uIe = ieUnit === "ev" ? "\\text{eV}" : "\\text{kJ/mol}";
        renderTex(
            `\\htmlClass{lr-tok-y}{r = ${rVal === null ? "\\text{--}" : fmtNum(rVal, 0) + "\\;\\text{pm}"}}, \\quad \\htmlClass{lr-tok-w1}{\\chi = ${hoverEl.en === null ? "\\text{--}" : fmtNum(hoverEl.en, 2)}}, \\quad \\htmlClass{lr-tok-w0}{\\text{IE}_1 = ${ieVal === null ? "\\text{--}" : fmtNum(ieVal, 1) + "\\;" + uIe}}, \\quad \\htmlClass{lr-tok-err}{Z_{\\text{eff}} = ${fmtNum(zeff, 2)}}`,
            metrics,
            false
        );
        top.append(head, metrics);
    } else {
        const pairRow = makeEl("div", "pt-callout-pair");
        const pairTex = makeEl("div", "pt-callout-pair-tex");
        renderTex(
            `\\htmlClass{lr-tok-w0}{\\mathrm{${cmp.elA.sym}}} \\;\\leftrightarrow\\; \\htmlClass{lr-tok-y}{\\mathrm{${cmp.elB.sym}}}`,
            pairTex,
            false
        );
        const pairSub = makeEl("div", "pt-callout-metrics");
        const drTex = cmp.deltaR === null ? "\\text{--}" : `${cmp.deltaR > 0 ? "+" : ""}${fmtNum(cmp.deltaR, 0)}\\;\\text{pm}`;
        const dEnTex = cmp.bond.deltaEn === null ? "\\text{--}" : fmtNum(cmp.bond.deltaEn, 2);
        const uIe = ieUnit === "ev" ? "\\text{eV}" : "\\text{kJ/mol}";
        const dIeTex = cmp.deltaIe === null ? "\\text{--}" : `${cmp.deltaIe > 0 ? "+" : ""}${fmtNum(cmp.deltaIe, 1)}\\;${uIe}`;
        renderTex(
            `\\htmlClass{lr-tok-y}{\\Delta r = ${drTex}}, \\quad \\htmlClass{lr-tok-w1}{\\Delta\\chi = ${dEnTex}}, \\quad \\htmlClass{lr-tok-w0}{\\Delta\\text{IE}_1 = ${dIeTex}}`,
            pairSub,
            false
        );
        pairRow.append(pairTex, pairSub);
        top.appendChild(pairRow);
    }
    calloutEl.append(top, buildLegendBox(viewMode, radiusMode, ieUnit, domain));
}

export function renderPeriodicTableStage(host, state, cmp, handlers) {
    if (!host) return;
    host.textContent = "";
    const { viewMode, radiusMode, ieUnit, zA, zB } = state;
    const isHeat = viewMode === "radius" || viewMode === "en" || viewMode === "ie" || viewMode === "zeff";
    const domain = isHeat ? computeTrendDomain(viewMode, radiusMode, ieUnit) : { min: 0, max: 1 };

    const scrollWrap = makeEl("div", "pt-table-scroll");
    const board = makeEl("div", "pt-board");

    const topSpacer = makeEl("div", "pt-top-row");
    topSpacer.append(makeEl("div", "pt-corner-spacer"), makeHorizontalArrowsBar());
    board.appendChild(topSpacer);

    const bodyRow = makeEl("div", "pt-table-body-row");
    bodyRow.appendChild(makeVerticalArrowsCol());

    const grid = makeEl("div", "pt-grid");

    for (let g = 1; g <= 18; g++) {
        const gh = makeEl("div", g === 18 ? "pt-group-lbl pt-noble-hdr" : "pt-group-lbl");
        gh.style.gridColumn = String(g + 1);
        gh.style.gridRow = "1";
        if (g === 18) {
            const tag = makeEl("span", "pt-noble-tag", "Gas Mulia");
            const num = makeEl("span", "pt-num-tex", "18");
            gh.append(tag, num);
        } else {
            gh.textContent = String(g);
        }
        grid.appendChild(gh);
    }

    for (let p = 1; p <= 7; p++) {
        const ph = makeEl("div", "pt-period-lbl", String(p));
        ph.style.gridColumn = "1";
        ph.style.gridRow = String(p + 1);
        grid.appendChild(ph);
    }

    const callout = makeEl("div", "pt-center-callout");
    callout.id = "math41-center-callout";
    callout.style.gridColumn = "4 / 14";
    callout.style.gridRow = "2 / 5";
    renderCenterCallout(callout, cmp, null, viewMode, radiusMode, ieUnit, domain);
    grid.appendChild(callout);

    const makeRangeBridge = (label, row) => {
        const cell = makeEl("div", "pt-range-cell", label);
        cell.style.gridColumn = "4";
        cell.style.gridRow = String(row);
        return cell;
    };
    grid.append(makeRangeBridge("57\u201371", 7), makeRangeBridge("89\u2013103", 8));

    const fLbl1 = makeEl("div", "pt-f-lbl", "La");
    fLbl1.style.gridColumn = "4";
    fLbl1.style.gridRow = "10";
    const fLbl2 = makeEl("div", "pt-f-lbl", "Ac");
    fLbl2.style.gridColumn = "4";
    fLbl2.style.gridRow = "11";
    grid.append(fLbl1, fLbl2);

    const span = Math.max(1e-6, domain.max - domain.min);
    const rgb = HEAT_COLORS[viewMode] || HEAT_COLORS.radius;

    ELEMENTS.forEach((el) => {
        const btn = makeEl("button", "pt-tile");
        btn.type = "button";
        btn.dataset.z = String(el.z);
        btn.setAttribute("aria-label", `${el.z} ${el.sym} ${el.name}`);

        let colPos = el.group ? el.group + 1 : 5;
        let rowPos = el.period + 1;
        if (el.z >= 57 && el.z <= 71) {
            colPos = 5 + (el.z - 57);
            rowPos = 10;
        } else if (el.z >= 89 && el.z <= 103) {
            colPos = 5 + (el.z - 89);
            rowPos = 11;
        }
        btn.style.gridColumn = String(colPos);
        btn.style.gridRow = String(rowPos);

        const trendVal = isHeat ? getTileTrendValue(el, viewMode, radiusMode, ieUnit) : null;
        if (viewMode === "block") {
            btn.classList.add(BLOCK_META[el.block].cls);
        } else if (viewMode === "category") {
            btn.classList.add(CATEGORY_META[el.category].cls);
        } else if (trendVal === null) {
            btn.classList.add("pt-tile-na");
        } else {
            const norm = Math.max(0, Math.min(1, (trendVal - domain.min) / span));
            const alpha = (0.12 + norm * 0.54).toFixed(3);
            btn.classList.add("pt-tile-heat");
            btn.style.backgroundColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
            btn.style.borderColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(0.3 + norm * 0.55).toFixed(3)})`;
            if (viewMode === "radius") {
                const dot = makeEl("span", "pt-radius-orb");
                const pct = Math.round(22 + norm * 66);
                dot.style.width = `${pct}%`;
                dot.style.height = `${pct}%`;
                btn.appendChild(dot);
            }
        }

        if (el.z === zA) {
            btn.classList.add("pt-sel-a");
            btn.setAttribute("aria-pressed", "true");
            btn.appendChild(makeEl("span", "pt-pin-badge pt-pin-a", "A"));
        }
        if (el.z === zB) {
            btn.classList.add("pt-sel-b");
            btn.setAttribute("aria-pressed", "true");
            btn.appendChild(makeEl("span", "pt-pin-badge pt-pin-b", "B"));
        }
        if (el.z !== zA && el.z !== zB) {
            btn.setAttribute("aria-pressed", "false");
        }

        btn.append(
            makeEl("span", "pt-z", String(el.z)),
            makeEl("span", "pt-sym", el.sym),
            makeEl("span", "pt-val", isHeat ? formatTileVal(trendVal, viewMode) : el.name)
        );

        btn.addEventListener("click", () => handlers.onSelect(el.z));
        btn.addEventListener("pointerenter", () => renderCenterCallout(callout, cmp, el, viewMode, radiusMode, ieUnit, domain));
        btn.addEventListener("pointerleave", () => renderCenterCallout(callout, cmp, null, viewMode, radiusMode, ieUnit, domain));
        btn.addEventListener("focus", () => renderCenterCallout(callout, cmp, el, viewMode, radiusMode, ieUnit, domain));
        btn.addEventListener("blur", () => renderCenterCallout(callout, cmp, null, viewMode, radiusMode, ieUnit, domain));

        grid.appendChild(btn);
    });

    bodyRow.appendChild(grid);
    board.appendChild(bodyRow);
    scrollWrap.appendChild(board);
    host.appendChild(scrollWrap);
}

function attachPeriodicExplain(sec, stepKey, cmp) {
    const box = buildPeriodicStepExplain(stepKey, cmp);
    if (box) sec.appendChild(box);
}

function makeRadiusVisualCard(cmp) {
    const card = makeEl("div", "lr-step-card pt-radius-compare");
    const { elA, elB, rA, rB, deltaR, ratioR } = cmp;
    if (rA === null || rB === null) {
        const note = makeEl("div", "lr-card-subnote lr-subnote-warn");
        appendMathParts(note, [
            "Data jari-jari ",
            m("r"),
            " tidak tersedia untuk ",
            m(`\\mathrm{${rA === null ? elA.sym : elB.sym}}`),
            " pada mode ini."
        ]);
        card.appendChild(note);
        return card;
    }
    const maxR = Math.max(rA, rB, 1);
    const maxPx = 42;
    const radA = Math.max(10, Math.round((rA / maxR) * maxPx));
    const radB = Math.max(10, Math.round((rB / maxR) * maxPx));

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pt-radius-svg");
    svg.setAttribute("viewBox", "0 0 340 104");
    svg.setAttribute("aria-hidden", "true");

    const addAtom = (cx, rad, fill, stroke, sym) => {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("cx", String(cx));
        c.setAttribute("cy", "52");
        c.setAttribute("r", String(rad));
        c.setAttribute("fill", fill);
        c.setAttribute("stroke", stroke);
        c.setAttribute("stroke-width", "1.6");
        const core = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        core.setAttribute("cx", String(cx));
        core.setAttribute("cy", "52");
        core.setAttribute("r", "3");
        core.setAttribute("fill", stroke);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(cx));
        line.setAttribute("y1", "52");
        line.setAttribute("x2", String(cx + rad));
        line.setAttribute("y2", "52");
        line.setAttribute("stroke", stroke);
        line.setAttribute("stroke-width", "1.2");
        line.setAttribute("stroke-dasharray", "3 2");
        const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", String(cx));
        txt.setAttribute("y", "12");
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("fill", stroke);
        txt.setAttribute("font-size", "12");
        txt.setAttribute("font-family", "KaTeX_Main, serif");
        txt.textContent = sym;
        svg.append(c, line, core, txt);
    };

    addAtom(92, radA, "rgba(251, 191, 36, 0.16)", "#fbbf24", elA.sym);
    addAtom(248, radB, "rgba(56, 189, 248, 0.16)", "#38bdf8", elB.sym);

    const eq = makeEl("div", "pt-eq-line");
    const sign = deltaR >= 0 ? "+" : "";
    renderTex(
        `r(\\mathrm{${elA.sym}}) = \\htmlClass{lr-tok-y}{${fmtNum(rA, 1)}\\;\\text{pm}}, \\quad r(\\mathrm{${elB.sym}}) = \\htmlClass{lr-tok-y}{${fmtNum(rB, 1)}\\;\\text{pm}}, \\quad \\Delta r = \\htmlClass{lr-tok-y}{${sign}${fmtNum(deltaR, 1)}\\;\\text{pm}}, \\quad \\frac{r_A}{r_B} = ${fmtNum(ratioR, 2)}`,
        eq,
        false
    );
    card.append(svg, eq);
    return card;
}

export function renderPeriodicSteps(stepsContainer, overviewSlot, cmp, viewMode) {
    if (overviewSlot) {
        overviewSlot.textContent = "";
        overviewSlot.appendChild(buildPeriodicOverviewExplain(cmp, viewMode));
    }
    if (!stepsContainer) return;
    stepsContainer.textContent = "";

    const { elA, elB, cfgA, cfgB, slaterA, slaterB, bond, ieA, ieB, deltaIe, ieUnit } = cmp;
    const frag = document.createDocumentFragment();

    frag.appendChild(makeArrow());
    const cfgSec = makeSection([m("1."), " konfigurasi elektron dan lapisan kulit"]);
    cfgSec.appendChild(
        makeTexTable(
            [
                { label: "unsur" },
                { tex: "Z" },
                { tex: "\\text{periode } (n)" },
                { tex: "\\text{golongan}" },
                { tex: "\\text{blok}" },
                { tex: "\\text{kulit}" },
                { tex: "\\text{konfigurasi}" }
            ],
            [
                [
                    { tex: `\\htmlClass{lr-tok-w0}{\\mathrm{${elA.sym}}}\\;\\text{(${elA.name})}` },
                    { tex: String(elA.z) },
                    { tex: String(elA.period) },
                    { tex: elA.group === null ? "\\text{--}" : String(elA.group) },
                    { tex: elA.block },
                    { tex: cfgA.shells.join("\\cdot") },
                    { tex: cfgA.shortTex, cls: "lr-calc-cell" }
                ],
                [
                    { tex: `\\htmlClass{lr-tok-y}{\\mathrm{${elB.sym}}}\\;\\text{(${elB.name})}` },
                    { tex: String(elB.z) },
                    { tex: String(elB.period) },
                    { tex: elB.group === null ? "\\text{--}" : String(elB.group) },
                    { tex: elB.block },
                    { tex: cfgB.shells.join("\\cdot") },
                    { tex: cfgB.shortTex, cls: "lr-calc-cell" }
                ]
            ]
        )
    );
    attachPeriodicExplain(cfgSec, "config", cmp);
    frag.appendChild(cfgSec);

    frag.appendChild(makeArrow());
    const zeffSec = makeSection([m("2."), " muatan inti efektif (", m("Z_{\\text{eff}} = Z - S"), ") aturan Slater"]);
    const zeffGrid = makeEl("div", "pt-pair-grid");
    const makeSlaterCard = (el, sl, badgeCls) => {
        const card = makeEl("div", "lr-step-card pt-slater-card");
        const l1 = makeEl("div", "pt-eq-line");
        renderTex(`\\htmlClass{${badgeCls}}{\\mathrm{${el.sym}}}\\;(${el.z}):\\; ${sl.groupsTex}`, l1, false);
        const l2 = makeEl("div", "pt-eq-line");
        renderTex(`S = ${sl.sFormulaTex} = \\htmlClass{lr-tok-err}{${fmtNum(sl.s, 2)}}`, l2, false);
        const l3 = makeEl("div", "pt-eq-line");
        renderTex(`Z_{\\text{eff}} = ${el.z} - \\htmlClass{lr-tok-err}{${fmtNum(sl.s, 2)}} = \\htmlClass{lr-tok-err}{${fmtNum(sl.zeff, 2)}}`, l3, false);
        card.append(l1, l2, l3);
        return card;
    };
    zeffGrid.append(
        makeSlaterCard(elA, slaterA, "lr-tok-w0"),
        makeSlaterCard(elB, slaterB, "lr-tok-y")
    );
    zeffSec.appendChild(zeffGrid);
    attachPeriodicExplain(zeffSec, "zeff", cmp);
    frag.appendChild(zeffSec);

    frag.appendChild(makeArrow());
    const radSec = makeSection([m("3."), " perbandingan jari-jari atom (", m("r"), ")"]);
    radSec.appendChild(makeRadiusVisualCard(cmp));
    attachPeriodicExplain(radSec, "radius", cmp);
    frag.appendChild(radSec);

    frag.appendChild(makeArrow());
    const enSec = makeSection([m("4."), " keelektronegatifan (", m("\\chi"), ") dan prediksi ikatan"]);
    const enCard = makeEl("div", "lr-step-card pt-metric-card");
    const enLine = makeEl("div", "pt-eq-line");
    const enATex = elA.en === null ? "\\text{--}" : fmtNum(elA.en, 2);
    const enBTex = elB.en === null ? "\\text{--}" : fmtNum(elB.en, 2);
    if (bond.deltaEn !== null) {
        renderTex(
            `\\chi(\\mathrm{${elA.sym}}) = \\htmlClass{lr-tok-w1}{${enATex}}, \\quad \\chi(\\mathrm{${elB.sym}}) = \\htmlClass{lr-tok-w1}{${enBTex}}, \\quad \\Delta\\chi = |${enATex} - ${enBTex}| = \\htmlClass{lr-tok-w1}{${fmtNum(bond.deltaEn, 2)}}`,
            enLine,
            false
        );
        const bondLine = makeEl("div", "pt-eq-line");
        renderTex(
            `\\text{Karakter ionik} \\approx 100\\left(1 - e^{-0.25(\\Delta\\chi)^2}\\right) = \\htmlClass{lr-tok-w1}{${fmtNum(bond.ionicPct, 1)}\\%}`,
            bondLine,
            false
        );
        const badge = makeEl("div", `pt-bond-badge pt-bond-${bond.type}`, bond.label);
        enCard.append(enLine, bondLine, badge);
    } else {
        renderTex(
            `\\chi(\\mathrm{${elA.sym}}) = \\htmlClass{lr-tok-w1}{${enATex}}, \\quad \\chi(\\mathrm{${elB.sym}}) = \\htmlClass{lr-tok-w1}{${enBTex}}, \\quad \\Delta\\chi = \\text{--}`,
            enLine,
            false
        );
        const badge = makeEl("div", "pt-bond-badge pt-bond-noble", bond.label);
        enCard.append(enLine, badge);
    }
    enSec.appendChild(enCard);
    attachPeriodicExplain(enSec, "electronegativity", cmp);
    frag.appendChild(enSec);

    frag.appendChild(makeArrow());
    const ieSec = makeSection([m("5."), " energi ionisasi pertama (", m("\\text{IE}_1"), ")"]);
    const ieCard = makeEl("div", "lr-step-card pt-metric-card");
    const ieLine = makeEl("div", "pt-eq-line");
    const uTex = ieUnit === "ev" ? "\\text{eV}" : "\\text{kJ/mol}";
    const ieATex = ieA === null ? "\\text{--}" : `${fmtNum(ieA, 1)}\\;${uTex}`;
    const ieBTex = ieB === null ? "\\text{--}" : `${fmtNum(ieB, 1)}\\;${uTex}`;
    const dIeTex = deltaIe === null ? "\\text{--}" : `${deltaIe >= 0 ? "+" : ""}${fmtNum(deltaIe, 1)}\\;${uTex}`;
    renderTex(
        `\\text{IE}_1(\\mathrm{${elA.sym}}) = \\htmlClass{lr-tok-w0}{${ieATex}}, \\quad \\text{IE}_1(\\mathrm{${elB.sym}}) = \\htmlClass{lr-tok-w0}{${ieBTex}}, \\quad \\Delta\\text{IE}_1 = \\htmlClass{lr-tok-w0}{${dIeTex}}`,
        ieLine,
        false
    );
    const convLine = makeEl("div", "pt-eq-line");
    if (elA.ie !== null && elB.ie !== null) {
        const altUnit = ieUnit === "ev" ? "\\text{kJ/mol}" : "\\text{eV}";
        const altA = ieUnit === "ev" ? elA.ie : elA.ie / KJ_PER_EV;
        const altB = ieUnit === "ev" ? elB.ie : elB.ie / KJ_PER_EV;
        renderTex(
            `\\text{Konversi: } \\mathrm{${elA.sym}} = ${fmtNum(altA, 2)}\\;${altUnit}, \\quad \\mathrm{${elB.sym}} = ${fmtNum(altB, 2)}\\;${altUnit}`,
            convLine,
            false
        );
        ieCard.append(ieLine, convLine);
    } else {
        ieCard.append(ieLine);
    }
    ieSec.appendChild(ieCard);
    attachPeriodicExplain(ieSec, "ionization", cmp);
    frag.appendChild(ieSec);

    stepsContainer.appendChild(frag);
}
