import { fmtNum } from "./math-calc-39-engine.js";

export function renderTex(tex, el, displayMode = false) {
    const expr = String(tex ?? "");
    if (typeof katex !== "undefined") {
        katex.render(expr, el, { throwOnError: false, trust: true, displayMode });
    } else {
        el.textContent = expr;
    }
}

export function m(tex) {
    return { tex: String(tex) };
}

export function cTok(cls, tex) {
    return cls ? `\\htmlClass{${cls}}{${tex}}` : String(tex);
}

export function appendMathParts(parent, parts, inlineClass = "lr-math-inline") {
    parts.forEach((part) => {
        if (typeof part === "string") {
            parent.appendChild(document.createTextNode(part));
            return;
        }
        const span = document.createElement("span");
        span.className = inlineClass;
        renderTex(part.tex, span, false);
        parent.appendChild(span);
    });
}

export function createExplainBox(parts, options = {}) {
    const tag = options && options.tag !== undefined ? options.tag : "Intinya:";
    const box = document.createElement("div");
    box.className = "lr-explain-box";
    const p = document.createElement("p");
    p.className = "lr-explain-text";
    if (tag) {
        const lead = document.createElement("span");
        lead.className = "lr-explain-tag";
        lead.textContent = tag;
        p.appendChild(lead);
        p.appendChild(document.createTextNode(" "));
    }
    appendMathParts(p, parts, "lr-math-inline lr-explain-math");
    box.appendChild(p);
    return box;
}

export function createBulletExplainBox(items) {
    const box = document.createElement("div");
    box.className = "lr-explain-box";
    const list = document.createElement("ul");
    list.className = "lr-explain-text lr-explain-list";
    items.forEach((parts) => {
        const li = document.createElement("li");
        li.className = "lr-explain-item";
        appendMathParts(li, parts, "lr-math-inline lr-explain-math");
        list.appendChild(li);
    });
    box.appendChild(list);
    return box;
}

export function createMonographNote(items) {
    const note = document.createElement("aside");
    note.className = "mono-sidenote";
    const list = document.createElement("ul");
    list.className = "mono-sidenote-list";
    items.forEach((parts) => {
        const li = document.createElement("li");
        li.className = "mono-sidenote-item";
        appendMathParts(li, parts, "lr-math-inline lr-explain-math");
        list.appendChild(li);
    });
    note.appendChild(list);
    return note;
}

export function buildLinearFigureCaption(res) {
    if (!res || !res.valid) return null;
    const { n, meanX, meanY, w0, w1, mse } = res;
    const mxTok = cTok("lr-tok-w1", fmtNum(meanX, 4));
    const myTok = cTok("lr-tok-w0", fmtNum(meanY, 4));
    const eqSign = w1 < 0 ? "-" : "+";
    const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
    return createMonographNote([
        [
            m(cTok("lr-tok-y", String(n))),
            " titik observasi dan garis ",
            m(eqTex)
        ],
        [
            "Tanda silang di pusat ",
            m(`(${mxTok}, ${myTok})`)
        ],
        [
            "Garis putus-putus: jarak galat vertikal (",
            m(`\\text{MSE} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
            ")"
        ]
    ]);
}

export function buildLinearWarnParts(res) {
    if (!res || res.n < 2) {
        return ["Isi minimal ", m("2"), " baris data (", m("x"), ", ", m("y"), ") yang lengkap terlebih dahulu."];
    }
    return ["Semua nilai ", m("x"), " sama persis sehingga total ", m("dx^2 = 0"), ", jadi kemiringan ", m("w_1"), " tidak bisa dihitung."];
}

export function buildLogisticWarnParts(res) {
    if (!res || res.code === "empty" || res.n === 0) {
        return ["Isi minimal ", m("1"), " baris data (", m("x"), ", ", m("y"), ") terlebih dahulu."];
    }
    if (res.code === "weights") {
        return ["Bobot awal ", m("w_0"), " dan ", m("w_1"), " harus berupa angka."];
    }
    if (res.code === "threshold") {
        return ["Nilai threshold ", m("\\theta"), " harus berada di antara ", m("0"), " dan ", m("1"), "."];
    }
    if (res.code === "target") {
        return ["Nilai target ", m("y"), " pada Logistic Regression harus ", m("0"), " atau ", m("1"), "."];
    }
    if (res.code === "lr") {
        return ["Learning rate ", m("\\eta"), " harus bernilai ", m("\\ge 0"), "."];
    }
    return [res.reason || "Periksa kembali data dan parameter awal."];
}

function deviationParts(val, meanTex, digits = 3) {
    if (Math.abs(val) < 1e-11) {
        return ["tepat di rata-rata ", m(meanTex)];
    }
    const mag = fmtNum(Math.abs(val), digits);
    const dir = val < 0 ? "di bawah rata-rata" : "di atas rata-rata";
    return [m(mag), ` ${dir} `, m(meanTex)];
}

function pctTex(part, whole) {
    if (!(whole > 1e-12)) return "0\\%";
    return `${fmtNum((part / whole) * 100, 1)}\\%`;
}

export function buildTabulateExplain(res) {
    const pts = res && Array.isArray(res.points) ? res.points : [];
    if (pts.length === 0) {
        return createMonographNote([
            ["Isi pasangan angka ", m("x"), " dan ", m("y"), " pada baris tabel"],
            ["Minimal ", m("2"), " nilai ", m("x"), " berbeda agar kemiringan terhitung"]
        ]);
    }
    if (pts.length === 1) {
        const p0 = pts[0];
        return createMonographNote([
            [
                "Masuk ",
                m(cTok("lr-tok-y", "1")),
                " baris pada data ",
                m(p0.label),
                " (",
                m(`x = ${fmtNum(p0.x, 3)},\\, y = ${fmtNum(p0.y, 3)}`),
                ")"
            ],
            [
                "Tambah minimal ",
                m("1"),
                " baris dengan nilai ",
                m("x"),
                " berbeda"
            ]
        ]);
    }
    const lowXRow = pts.reduce((best, p) => (p.x < best.x ? p : best), pts[0]);
    const highXRow = pts.reduce((best, p) => (p.x > best.x ? p : best), pts[0]);
    const ys = pts.map((p) => p.y);
    const minX = fmtNum(lowXRow.x, 3);
    const maxX = fmtNum(highXRow.x, 3);
    const minY = fmtNum(Math.min(...ys), 3);
    const maxY = fmtNum(Math.max(...ys), 3);
    const sameX = !res.valid && res.n >= 2;
    if (sameX) {
        return createMonographNote([
            [
                m(cTok("lr-tok-y", String(res.n))),
                " data (",
                m(pts[0].label),
                " sampai ",
                m(pts[pts.length - 1].label),
                ") bernilai sama ",
                m(`x = ${minX}`)
            ],
            [
                "Tanpa jarak ",
                m("x"),
                ", garis berdiri tegak sehingga kemiringan ",
                m("w_1"),
                " belum terhitung"
            ]
        ]);
    }
    return createMonographNote([
        [
            "Rentang ",
            m(`x: ${minX}`),
            " sampai ",
            m(maxX),
            ", ",
            m(`y: ${minY}`),
            " sampai ",
            m(maxY)
        ],
        [
            "Terkiri ",
            m(lowXRow.label),
            " (",
            m(`x = ${fmtNum(lowXRow.x, 3)},\\, y = ${fmtNum(lowXRow.y, 3)}`),
            "), terkanan ",
            m(highXRow.label),
            " (",
            m(`x = ${fmtNum(highXRow.x, 3)},\\, y = ${fmtNum(highXRow.y, 3)}`),
            ")"
        ],
        [
            "Target: satu garis penebak ",
            m("y"),
            " dari ",
            m("x")
        ]
    ]);
}

export function buildLinearExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const { n, points, sumX, sumY, meanX, meanY, rows, sxy, sxx, w1, w0, predRows, sumResidual, sse, sumAbsRes, mse, rmse, mae } = res;
    const mxTok = cTok("lr-tok-w1", fmtNum(meanX, 4));
    const myTok = cTok("lr-tok-w0", fmtNum(meanY, 4));

    if (stepKey === "mean") {
        const leftCount = rows.filter((r) => r.dx < -1e-11).length;
        const rightCount = rows.filter((r) => r.dx > 1e-11).length;
        const leftRow = rows.reduce((best, r) => (r.x < best.x ? r : best), rows[0]);
        const rightRow = rows.reduce((best, r) => (r.x > best.x ? r : best), rows[0]);
        return createMonographNote([
            [
                m(`\\sum x = ${fmtNum(sumX, 3)}`),
                " dan ",
                m(`\\sum y = ${fmtNum(sumY, 3)}`),
                " dibagi ",
                m(cTok("lr-tok-y", String(n)))
            ],
            [
                "Titik pusat garis: ",
                m(`(${mxTok}, ${myTok})`)
            ],
            [
                "Kiri pusat ",
                m(String(leftCount)),
                " data (",
                m(`${leftRow.label}: x = ${fmtNum(leftRow.x, 3)}`),
                "), kanan ",
                m(String(rightCount)),
                " data (",
                m(`${rightRow.label}: x = ${fmtNum(rightRow.x, 3)}`),
                ")"
            ]
        ]);
    }

    if (stepKey === "deviations") {
        const lowRow = rows.reduce((best, r) => (r.dx < best.dx ? r : best), rows[0]);
        const highRow = rows.reduce((best, r) => (r.dx > best.dx ? r : best), rows[0]);
        return createMonographNote([
            [
                "Jarak tiap titik ke pusat ",
                m(`(${mxTok}, ${myTok})`)
            ],
            [
                "Data ",
                m(lowRow.label),
                " ",
                ...deviationParts(lowRow.dx, mxTok, 3),
                " (",
                m(`dx = ${fmtNum(lowRow.dx, 3)},\\, dy = ${fmtNum(lowRow.dy, 3)}`),
                ")"
            ],
            [
                "Data ",
                m(highRow.label),
                " ",
                ...deviationParts(highRow.dx, mxTok, 3),
                " (",
                m(`dx = ${fmtNum(highRow.dx, 3)},\\, dy = ${fmtNum(highRow.dy, 3)}`),
                "), total ",
                m("\\sum dx = \\sum dy = 0")
            ]
        ]);
    }

    if (stepKey === "twoSums") {
        const leftRow = rows.reduce((best, r) => (r.dx < best.dx ? r : best), rows[0]);
        const oppRow = rows.find((r) => r !== leftRow && r.dxdy * leftRow.dxdy < -1e-11);
        const rightRow = oppRow || rows.reduce((best, r) => (r.dx > best.dx ? r : best), rows[0]);
        const trendParts = sxy > 1e-11
            ? ["pola naik searah saat ", m("x"), " bertambah"]
            : sxy < -1e-11
                ? ["pola turun berlawanan saat ", m("x"), " bertambah"]
                : ["tidak ada kecenderungan naik atau turun"];
        return createMonographNote([
            [
                "Perkalian ",
                m("dx \\cdot dy"),
                ": data ",
                m(leftRow.label),
                " ",
                m(fmtNum(leftRow.dxdy, 3)),
                " (",
                m(`dx^2 = ${fmtNum(leftRow.dx2, 3)}`),
                "), ",
                m(rightRow.label),
                " ",
                m(fmtNum(rightRow.dxdy, 3)),
                " (",
                m(`dx^2 = ${fmtNum(rightRow.dx2, 3)}`),
                ")"
            ],
            [
                "Total ",
                m(cTok("lr-tok-w0", fmtNum(sxy, 4))),
                ": ",
                ...trendParts
            ],
            [
                m(`\\sum dx^2 = ${cTok("lr-tok-w1", fmtNum(sxx, 4))}`),
                " menjaga pembagi tetap positif"
            ]
        ]);
    }

    if (stepKey === "slope") {
        const lowXRow = rows.reduce((best, r) => (r.x < best.x ? r : best), rows[0]);
        const highXRow = rows.reduce((best, r) => (r.x > best.x ? r : best), rows[0]);
        const spanX = highXRow.x - lowXRow.x;
        const predSpan = w1 * spanX;
        const actualSpan = highXRow.y - lowXRow.y;
        if (Math.abs(w1) < 1e-11) {
            return createMonographNote([
                [
                    "Kemiringan ",
                    m(`w_1 = \\frac{${cTok("lr-tok-w0", fmtNum(sxy, 4))}}{${cTok("lr-tok-w1", fmtNum(sxx, 4))}} = ${cTok("lr-tok-w1", "0")}`),
                    " membentuk garis datar"
                ],
                [
                    "Tiap ",
                    m("x"),
                    " naik ",
                    m("1"),
                    " satuan, tebakan ",
                    m("y"),
                    " tetap"
                ],
                [
                    "Rentang ",
                    m(`\\Delta x = ${fmtNum(spanX, 3)}`),
                    " (",
                    m(lowXRow.label),
                    " ke ",
                    m(highXRow.label),
                    "): tebakan rata saat ",
                    m("y"),
                    " asli bergeser ",
                    m(fmtNum(actualSpan, 3))
                ]
            ]);
        }
        const move = w1 > 0 ? "naik" : "turun";
        const spanVerb = predSpan >= 0 ? "naik" : "turun";
        return createMonographNote([
            [
                "Kemiringan ",
                m(`w_1 = \\frac{${cTok("lr-tok-w0", fmtNum(sxy, 4))}}{${cTok("lr-tok-w1", fmtNum(sxx, 4))}} = ${cTok("lr-tok-w1", fmtNum(w1, 4))}`)
            ],
            [
                "Tiap ",
                m("x"),
                " naik ",
                m("1"),
                " satuan, prediksi ",
                m("y"),
                ` ${move} `,
                m(cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))),
                " poin"
            ],
            [
                "Dari ",
                m(lowXRow.label),
                " ke ",
                m(highXRow.label),
                " (",
                m(`\\Delta x = ${fmtNum(spanX, 3)}`),
                `): garis ${spanVerb} `,
                m(cTok("lr-tok-w1", fmtNum(Math.abs(predSpan), 3))),
                " vs asli ",
                m(fmtNum(actualSpan, 3))
            ]
        ]);
    }

    if (stepKey === "intercept") {
        const sampleRow = rows.find((r) => Math.abs(r.x) > 1e-11) || rows[0];
        const samplePred = predRows.find((r) => r.label === sampleRow.label) || predRows[0];
        const eqSign = w1 < 0 ? "-" : "+";
        const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
        if (Math.abs(meanX) < 1e-11) {
            return createMonographNote([
                [
                    "Pusat ",
                    m("x = 0"),
                    " menaruh pangkal di ",
                    m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`)
                ],
                [
                    "Persamaan garis: ",
                    m(eqTex)
                ],
                [
                    "Uji ",
                    m(sampleRow.label),
                    " (",
                    m(`x = ${fmtNum(sampleRow.x, 3)}`),
                    "): ",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                    " vs ",
                    m(`y = ${fmtNum(samplePred.actual, 3)}`)
                ]
            ]);
        }
        const shift = w1 * meanX;
        const shiftWord = shift >= 0 ? "naik" : "turun";
        return createMonographNote([
            [
                "Dari ",
                m("x = 0"),
                " ke pusat ",
                m(`(${mxTok}, ${myTok})`),
                ` garis ${shiftWord} `,
                m(fmtNum(Math.abs(shift), 4)),
                " poin"
            ],
            [
                "Pangkal di ",
                m("x = 0"),
                ": ",
                m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`),
                ", garis ",
                m(eqTex)
            ],
            [
                "Uji ",
                m(sampleRow.label),
                " (",
                m(`x = ${fmtNum(sampleRow.x, 3)}`),
                "): ",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                " vs asli ",
                m(`y = ${fmtNum(samplePred.actual, 3)}`)
            ]
        ]);
    }

    if (stepKey === "prediction") {
        const xs = points.map((p) => p.x);
        const minX = fmtNum(Math.min(...xs), 3);
        const maxX = fmtNum(Math.max(...xs), 3);
        const eqSign = w1 < 0 ? "-" : "+";
        const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
        const rangeTex = minX === maxX ? `x = ${minX}` : `${minX} \\le x \\le ${maxX}`;
        if (sse <= 1e-11) {
            const pFirst = predRows[0];
            const pLast = predRows[predRows.length - 1];
            return createMonographNote([
                [
                    "Persamaan ",
                    m(eqTex),
                    " menebak semua titik tanpa selisih"
                ],
                [
                    "Cocok persis pada ",
                    m(pFirst.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pFirst.predict, 3))}`),
                    ") sampai ",
                    m(pLast.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pLast.predict, 3))}`),
                    ")"
                ],
                [
                    "Rentang aman: ",
                    m(rangeTex)
                ]
            ]);
        }
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const uniform = Math.abs(worst.absRes - best.absRes) <= 1e-6;
        if (uniform) {
            return createMonographNote([
                [
                    "Persamaan ",
                    m(eqTex),
                    " untuk semua ",
                    m("x")
                ],
                [
                    "Seluruh baris meleset seragam ",
                    m(fmtNum(worst.absRes, 3)),
                    " unit, misalnya ",
                    m(predRows[0].label),
                    " (",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(predRows[0].predict, 3))}`),
                    " vs ",
                    m(`y = ${fmtNum(predRows[0].actual, 3)}`),
                    ")"
                ],
                [
                    "Rentang aman: ",
                    m(rangeTex)
                ]
            ]);
        }
        const worstDiff = worst.actual - worst.predict;
        const worstDir = worstDiff > 0 ? "di bawah asli" : "di atas asli";
        return createMonographNote([
            [
                "Persamaan ",
                m(eqTex),
                " menghitung ",
                m("\\hat{y}"),
                " per ",
                m("x")
            ],
            [
                "Terdekat ",
                m(best.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(best.predict, 3))}`),
                " vs ",
                m(`y = ${fmtNum(best.actual, 3)}`),
                "), terjauh ",
                m(worst.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(worst.predict, 3))}`),
                " vs ",
                m(`y = ${fmtNum(worst.actual, 3)}`),
                `, ${worstDir})`
            ],
            [
                "Rentang aman: ",
                m(rangeTex)
            ]
        ]);
    }

    if (stepKey === "residuals") {
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (sse <= 1e-11) {
            return createMonographNote([
                [
                    "Semua residual ",
                    m("y - \\hat{y} = 0"),
                    " dari ",
                    m(predRows[0].label),
                    " sampai ",
                    m(predRows[predRows.length - 1].label)
                ],
                [
                    "Total kuadrat ",
                    m(`\\text{SSE} = ${cTok("lr-tok-err", "0")}`),
                    ", total absolut ",
                    m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", "0")}`)
                ]
            ]);
        }
        const biasWord = worst.residual > 0 ? "tebakan kerendahan" : "tebakan ketinggian";
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                [
                    "Seluruh ",
                    m(cTok("lr-tok-y", String(n))),
                    " data meleset seragam ",
                    m(fmtNum(worst.absRes, 4)),
                    " dengan jumlah mentah ",
                    m(fmtNum(sumResidual, 4))
                ],
                [
                    "Total kuadrat ",
                    m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
                    ", total absolut ",
                    m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`)
                ]
            ]);
        }
        return createMonographNote([
            [
                "Terbesar ",
                m(worst.label),
                " (",
                m(fmtNum(worst.residual, 4)),
                `, ${biasWord}), terkecil `,
                m(best.label),
                " (",
                m(fmtNum(best.residual, 4)),
                ")"
            ],
            [
                "Jumlah mentah ",
                m(fmtNum(sumResidual, 4)),
                " karena plus dan minus saling hapus"
            ],
            [
                "Total kuadrat ",
                m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
                ", total absolut ",
                m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`)
            ]
        ]);
    }

    if (stepKey === "mse") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [
                    m(`\\text{MSE} = ${cTok("lr-tok-err", "0")}`),
                    " dalam satuan kuadrat ",
                    m("y^2")
                ],
                [
                    "Semua ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris (",
                    m(predRows[0].label),
                    " sampai ",
                    m(predRows[predRows.length - 1].label),
                    ") tanpa galat"
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.sse > w.sse ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.sse < b.sse ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                [
                    m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                    " (satuan kuadrat ",
                    m("y^2"),
                    ")"
                ],
                [
                    "Tiap baris menyumbang porsi kuadrat seragam ",
                    m(fmtNum(worst.sse, 4)),
                    " (",
                    m(pctTex(worst.sse, sse)),
                    ")"
                ]
            ]);
        }
        return createMonographNote([
            [
                m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                " (rata-rata kuadrat galat, satuan ",
                m("y^2"),
                ")"
            ],
            [
                "Penalti kuadrat terbesar ",
                m(worst.label),
                ": ",
                m(`(${fmtNum(worst.absRes, 3)})^2 = ${fmtNum(worst.sse, 4)}`),
                " (",
                m(pctTex(worst.sse, sse)),
                " dari ",
                m("\\text{SSE}"),
                ")"
            ],
            [
                "Data terkecil ",
                m(best.label),
                " menyumbang ",
                m(fmtNum(best.sse, 4)),
                " ",
                m(`(${pctTex(best.sse, sse)})`)
            ]
        ]);
    }

    if (stepKey === "rmse") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [
                    m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", "0")}} = ${cTok("lr-tok-err", "0")}`),
                    " dalam satuan asli ",
                    m("y")
                ],
                [
                    "Seluruh ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris tepat di garis"
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const gap = rmse - mae;
        if (gap <= 1e-4) {
            return createMonographNote([
                [
                    m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
                    " (satuan asli ",
                    m("y"),
                    ")"
                ],
                [
                    "Galat seragam ",
                    m(fmtNum(worst.absRes, 3)),
                    " membuat ",
                    m("\\text{RMSE}"),
                    " tepat sama dengan ",
                    m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`)
                ]
            ]);
        }
        return createMonographNote([
            [
                m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
                " mengembalikan satuan ke ",
                m("y")
            ],
            [
                "Lebih tinggi ",
                m(fmtNum(gap, 4)),
                " dibanding ",
                m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`)
            ],
            [
                "Terangkat penalti kuadrat dari galat besar ",
                m(worst.label),
                " (",
                m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`),
                ")"
            ]
        ]);
    }

    if (stepKey === "mae") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [
                    m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", "0")}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", "0")}`),
                    " dalam satuan asli ",
                    m("y")
                ],
                [
                    "Seluruh ",
                    m(cTok("lr-tok-y", String(n))),
                    " data berjarak absolut ",
                    m("0")
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                [
                    m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                    " (satuan asli ",
                    m("y"),
                    ")"
                ],
                [
                    "Setiap baris menyumbang porsi lurus ",
                    m(pctTex(worst.absRes, sumAbsRes)),
                    " tanpa kuadrat"
                ]
            ]);
        }
        return createMonographNote([
            [
                m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                " (jarak absolut rata-rata, satuan asli ",
                m("y"),
                ")"
            ],
            [
                "Porsi ",
                m(worst.label),
                " sebesar ",
                m(pctTex(worst.absRes, sumAbsRes)),
                " (vs ",
                m(pctTex(worst.sse, sse)),
                " di ",
                m("\\text{MSE}"),
                "), ",
                m(best.label),
                " ",
                m(fmtNum(best.absRes, 3)),
                " ",
                m(`(${pctTex(best.absRes, sumAbsRes)})`)
            ],
            [
                "Bobot lurus membuat ",
                m("\\text{MAE}"),
                " lebih tahan terhadap galat ekstrem"
            ]
        ]);
    }

    return null;
}
