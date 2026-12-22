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

export function srcTok(key, tex, pill = true) {
    return `\\htmlClass{${pill ? "mono-src " : ""}src-${key}}{${tex}}`;
}

export function hueTok(axis, tex) {
    return `\\htmlClass{mono-hue-${axis}}{${tex}}`;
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

function eqOf(w0, w1) {
    const sign = w1 < 0 ? "-" : "+";
    return `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${sign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
}

export function buildLinearFigureCaption(res) {
    if (!res || !res.valid) return null;
    const { n, meanX, meanY, w0, w1, mse } = res;
    const mxTok = srcTok("xbar", fmtNum(meanX, 4), false);
    const myTok = srcTok("ybar", fmtNum(meanY, 4), false);
    return createMonographNote([
        [
            m(cTok("lr-tok-y", String(n))),
            " titik data dan garis ",
            m(eqOf(w0, w1))
        ],
        [
            "Tanda silang: titik pusat ",
            m(`(${mxTok}, ${myTok})`)
        ],
        [
            "Garis putus-putus: selisih tiap titik ke garis (",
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

function pctTex(part, whole) {
    if (!(whole > 1e-12)) return "0\\%";
    return `${fmtNum((part / whole) * 100, 1)}\\%`;
}

export function buildTabulateExplain(res) {
    const pts = res && Array.isArray(res.points) ? res.points : [];
    const xTok = m(hueTok("x", "x"));
    const yTok = m(hueTok("y", "y"));
    if (pts.length === 0) {
        return createMonographNote([
            ["Isi pasangan angka ", m("x"), " dan ", m("y"), " pada baris tabel"],
            ["Minimal ", m("2"), " nilai ", m("x"), " harus berbeda"]
        ]);
    }
    if (pts.length === 1) {
        const p0 = pts[0];
        return createMonographNote([
            ["Baru ", m(cTok("lr-tok-y", "1")), " baris, yaitu data ", m(p0.label), " (", m(`x = ${fmtNum(p0.x, 3)},\\, y = ${fmtNum(p0.y, 3)}`), ")"],
            ["Tambah satu baris lagi dengan nilai ", m("x"), " yang berbeda"]
        ]);
    }
    const lowXRow = pts.reduce((best, p) => (p.x < best.x ? p : best), pts[0]);
    const highXRow = pts.reduce((best, p) => (p.x > best.x ? p : best), pts[0]);
    const ys = pts.map((p) => p.y);
    const minX = fmtNum(lowXRow.x, 3);
    const maxX = fmtNum(highXRow.x, 3);
    const minY = fmtNum(Math.min(...ys), 3);
    const maxY = fmtNum(Math.max(...ys), 3);
    if (!res.valid && res.n >= 2) {
        return createMonographNote([
            [
                m(cTok("lr-tok-y", String(res.n))),
                " data (",
                m(pts[0].label),
                " sampai ",
                m(pts[pts.length - 1].label),
                ") punya nilai ",
                m(`x = ${minX}`)
            ],
            ["Garis berdiri tegak, jadi kemiringan ", m("w_1"), " belum bisa dihitung"]
        ]);
    }
    return createMonographNote([
        ["Nilai ", xTok, " dari ", m(minX), " sampai ", m(maxX), ", nilai ", yTok, " dari ", m(minY), " sampai ", m(maxY)],
        [
            "Paling kiri data ",
            m(lowXRow.label),
            " (",
            m(`x = ${fmtNum(lowXRow.x, 3)},\\, y = ${fmtNum(lowXRow.y, 3)}`),
            "), paling kanan data ",
            m(highXRow.label),
            " (",
            m(`x = ${fmtNum(highXRow.x, 3)},\\, y = ${fmtNum(highXRow.y, 3)}`),
            ")"
        ],
        ["Tujuan: satu garis yang menebak ", yTok, " dari ", xTok]
    ]);
}

export function buildLinearExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const { n, points, meanX, meanY, rows, sxy, sxx, w1, w0, predRows, sumResidual, sse, sumAbsRes, mse, rmse, mae } = res;
    const mxTok = srcTok("xbar", fmtNum(meanX, 4), false);
    const myTok = srcTok("ybar", fmtNum(meanY, 4), false);
    const sxyTok = srcTok("sxy", fmtNum(sxy, 4), false);
    const sxxTok = srcTok("sxx", fmtNum(sxx, 4), false);
    const w1Tok = srcTok("w1", fmtNum(w1, 4), false);
    const eqTex = eqOf(w0, w1);
    const centerTex = `(${mxTok}, ${myTok})`;
    const errTok = (v) => cTok("lr-tok-err", v);
    const nTok = cTok("lr-tok-y", String(n));

    if (stepKey === "mean") {
        const leftCount = rows.filter((r) => r.dx < -1e-11).length;
        const rightCount = rows.filter((r) => r.dx > 1e-11).length;
        return createMonographNote([
            ["Rata-rata ", m(hueTok("x", "x")), " adalah ", m(mxTok), ", rata-rata ", m(hueTok("y", "y")), " adalah ", m(myTok)],
            ["Titik pusat data: ", m(centerTex), ". Garis melewati titik ini"],
            ["Di kiri pusat ada ", m(String(leftCount)), " data, di kanan pusat ada ", m(String(rightCount)), " data"]
        ]);
    }

    if (stepKey === "deviations") {
        return createMonographNote([
            ["Tiap titik diukur jaraknya ke pusat ", m(centerTex)],
            ["Nilai ", m("dx"), " negatif berarti titik di kiri pusat, nilai ", m("dy"), " negatif berarti di bawah pusat"],
            ["Jumlah semua ", m("dx"), " dan jumlah semua ", m("dy"), " selalu ", m("0")]
        ]);
    }

    if (stepKey === "twoSums") {
        const trendParts = sxy > 1e-11
            ? ["Hasil positif: ", m("y"), " cenderung naik saat ", m("x"), " naik"]
            : sxy < -1e-11
                ? ["Hasil negatif: ", m("y"), " cenderung turun saat ", m("x"), " naik"]
                : ["Hasil ", m("0"), ": tidak ada kecenderungan naik atau turun"];
        return createMonographNote([
            ["Kalikan ", m("dx"), " dengan ", m("dy"), " tiap baris, jumlahnya ", m(sxyTok)],
            ["Kuadratkan ", m("dx"), " tiap baris, jumlahnya ", m(sxxTok)],
            trendParts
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
                ["Kemiringan ", m(`w_1 = \\frac{${sxyTok}}{${sxxTok}} = ${w1Tok}`), ", garis datar"],
                ["Tiap ", m("x"), " naik ", m("1"), " satuan, tebakan ", m("y"), " tetap"],
                [
                    "Dari ",
                    m(lowXRow.label),
                    " ke ",
                    m(highXRow.label),
                    ", ",
                    m("x"),
                    " naik ",
                    m(fmtNum(spanX, 3)),
                    ", tebakan tetap, data asli bergeser ",
                    m(fmtNum(actualSpan, 3))
                ]
            ]);
        }
        const move = w1 > 0 ? "naik" : "turun";
        const spanVerb = predSpan >= 0 ? "naik" : "turun";
        const actualVerb = actualSpan >= 0 ? "naik" : "turun";
        return createMonographNote([
            ["Kemiringan ", m(`w_1 = \\frac{${sxyTok}}{${sxxTok}} = ${w1Tok}`)],
            ["Tiap ", m("x"), " naik ", m("1"), " satuan, tebakan ", m("y"), ` ${move} `, m(srcTok("w1", fmtNum(Math.abs(w1), 4), false))],
            [
                "Dari ",
                m(lowXRow.label),
                " ke ",
                m(highXRow.label),
                ", ",
                m("x"),
                " naik ",
                m(fmtNum(spanX, 3)),
                `, garis ${spanVerb} `,
                m(fmtNum(Math.abs(predSpan), 3)),
                `, data asli ${actualVerb} `,
                m(fmtNum(Math.abs(actualSpan), 3))
            ]
        ]);
    }

    if (stepKey === "intercept") {
        if (Math.abs(meanX) < 1e-11) {
            const sampleRow = rows.find((r) => Math.abs(r.x) > 1e-11) || rows[0];
            const samplePred = predRows.find((r) => r.label === sampleRow.label) || predRows[0];
            return createMonographNote([
                ["Pusat ada di ", m("x = 0"), ", jadi ", m(`w_0 = \\bar{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`)],
                ["Persamaan garis: ", m(eqTex)],
                [
                    "Uji data ",
                    m(sampleRow.label),
                    " (",
                    m(`x = ${fmtNum(sampleRow.x, 3)}`),
                    "): ",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                    " lawan ",
                    m(`y = ${fmtNum(samplePred.actual, 3)}`)
                ]
            ]);
        }
        const shift = w1 * meanX;
        const shiftWord = shift >= 0 ? "naik" : "turun";
        return createMonographNote([
            ["Garis harus melewati titik pusat ", m(centerTex)],
            ["Dari ", m("x = 0"), " ke ", m(`x = ${mxTok}`), `, garis ${shiftWord} `, m(fmtNum(Math.abs(shift), 4))],
            ["Jadi di ", m("x = 0"), ", tinggi garis ", m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`)]
        ]);
    }

    if (stepKey === "prediction") {
        const xs = points.map((p) => p.x);
        const minX = fmtNum(Math.min(...xs), 3);
        const maxX = fmtNum(Math.max(...xs), 3);
        const rangeTex = minX === maxX ? `x = ${minX}` : `${minX} \\le x \\le ${maxX}`;
        const rangeParts = ["Garis berlaku untuk ", m(rangeTex)];
        if (sse <= 1e-11) {
            const pFirst = predRows[0];
            const pLast = predRows[predRows.length - 1];
            return createMonographNote([
                ["Persamaan ", m(eqTex), " menebak semua titik tanpa selisih"],
                [
                    "Cocok persis dari data ",
                    m(pFirst.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pFirst.predict, 3))}`),
                    ") sampai data ",
                    m(pLast.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pLast.predict, 3))}`),
                    ")"
                ],
                rangeParts
            ]);
        }
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                ["Persamaan ", m(eqTex), " untuk semua ", m("x")],
                [
                    "Semua tebakan meleset sama besar, yaitu ",
                    m(fmtNum(worst.absRes, 3)),
                    ". Contoh data ",
                    m(predRows[0].label),
                    " (",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(predRows[0].predict, 3))}`),
                    " lawan ",
                    m(`y = ${fmtNum(predRows[0].actual, 3)}`),
                    ")"
                ],
                rangeParts
            ]);
        }
        const worstWord = worst.actual - worst.predict > 0 ? "di bawah" : "di atas";
        return createMonographNote([
            ["Masukkan tiap ", m("x"), " ke persamaan ", m(eqTex)],
            [
                "Paling pas: data ",
                m(best.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(best.predict, 3))}`),
                " lawan ",
                m(`y = ${fmtNum(best.actual, 3)}`),
                "). Paling meleset: data ",
                m(worst.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(worst.predict, 3))}`),
                " lawan ",
                m(`y = ${fmtNum(worst.actual, 3)}`),
                `, tebakan ${worstWord} nilai asli)`
            ],
            rangeParts
        ]);
    }

    if (stepKey === "residuals") {
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (sse <= 1e-11) {
            return createMonographNote([
                ["Semua selisih ", m("y - \\hat{y} = 0"), " dari data ", m(predRows[0].label), " sampai data ", m(predRows[predRows.length - 1].label)],
                ["Total kuadrat ", m(`\\text{SSE} = ${errTok("0")}`), ", total selisih tanpa tanda ", m(`\\sum |y - \\hat{y}| = ${errTok("0")}`)]
            ]);
        }
        const biasWord = worst.residual > 0 ? "tebakan terlalu rendah" : "tebakan terlalu tinggi";
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                ["Seluruh ", m(nTok), " data meleset sama besar ", m(fmtNum(worst.absRes, 4)), ", jumlah selisihnya ", m(fmtNum(sumResidual, 4))],
                ["Selisih dikuadratkan: ", m(`\\text{SSE} = ${errTok(fmtNum(sse, 4))}`), ", total selisih tanpa tanda ", m(`\\sum |y - \\hat{y}| = ${errTok(fmtNum(sumAbsRes, 4))}`)]
            ]);
        }
        return createMonographNote([
            ["Selisih adalah ", m("y"), " asli dikurangi tebakan ", m("\\hat{y}")],
            [
                "Paling besar di data ",
                m(worst.label),
                " (",
                m(fmtNum(worst.residual, 4)),
                `, ${biasWord}), paling kecil di data `,
                m(best.label),
                " (",
                m(fmtNum(best.residual, 4)),
                ")"
            ],
            [
                "Selisih plus dan minus saling menghapus, jumlahnya ",
                m(fmtNum(sumResidual, 4)),
                ". Maka selisih dikuadratkan: ",
                m(`\\text{SSE} = ${errTok(fmtNum(sse, 4))}`)
            ]
        ]);
    }

    if (stepKey === "mse") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [m(`\\text{MSE} = ${errTok("0")}`), " dalam satuan kuadrat ", m("y^2")],
                ["Semua ", m(nTok), " baris (", m(predRows[0].label), " sampai ", m(predRows[predRows.length - 1].label), ") tanpa selisih"]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.sse > w.sse ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.sse < b.sse ? r : b), predRows[0]);
        const mseTex = `\\text{MSE} = \\frac{${errTok(fmtNum(sse, 4))}}{${nTok}} = ${errTok(fmtNum(mse, 4))}`;
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                [m(mseTex), " (satuan kuadrat ", m("y^2"), ")"],
                ["Tiap baris menyumbang porsi sama ", m(fmtNum(worst.sse, 4)), " (", m(pctTex(worst.sse, sse)), ")"]
            ]);
        }
        return createMonographNote([
            [m(mseTex), " (rata-rata selisih kuadrat, satuan ", m("y^2"), ")"],
            ["Data ", m(worst.label), " menyumbang paling banyak: ", m(pctTex(worst.sse, sse)), " dari ", m("\\text{SSE}")],
            ["Data ", m(best.label), " menyumbang paling sedikit: ", m(fmtNum(best.sse, 4)), " (", m(pctTex(best.sse, sse)), ")"]
        ]);
    }

    if (stepKey === "rmse") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [m(`\\text{RMSE} = \\sqrt{${errTok("0")}} = ${errTok("0")}`), " dalam satuan asli ", m("y")],
                ["Seluruh ", m(nTok), " baris tepat di garis"]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const gap = rmse - mae;
        const rmseTex = `\\text{RMSE} = \\sqrt{${errTok(fmtNum(mse, 4))}} = ${errTok(fmtNum(rmse, 4))}`;
        if (gap <= 1e-4) {
            return createMonographNote([
                [m(rmseTex), " (satuan asli ", m("y"), ")"],
                [
                    "Selisih sama besar ",
                    m(fmtNum(worst.absRes, 3)),
                    " membuat ",
                    m("\\text{RMSE}"),
                    " tepat sama dengan ",
                    m(`\\text{MAE} = ${errTok(fmtNum(mae, 4))}`)
                ]
            ]);
        }
        return createMonographNote([
            [m(rmseTex), " (kembali ke satuan ", m("y"), ")"],
            ["Lebih besar ", m(fmtNum(gap, 4)), " dari ", m(`\\text{MAE} = ${errTok(fmtNum(mae, 4))}`)],
            ["Selisih besar di data ", m(worst.label), " (", m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`), ") ikut menaikkan nilainya"]
        ]);
    }

    if (stepKey === "mae") {
        if (sse <= 1e-11) {
            return createMonographNote([
                [m(`\\text{MAE} = \\frac{${errTok("0")}}{${nTok}} = ${errTok("0")}`), " dalam satuan asli ", m("y")],
                ["Seluruh ", m(nTok), " data berjarak absolut ", m("0")]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const maeTex = `\\text{MAE} = \\frac{${errTok(fmtNum(sumAbsRes, 4))}}{${nTok}} = ${errTok(fmtNum(mae, 4))}`;
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                [m(maeTex), " (satuan asli ", m("y"), ")"],
                ["Tiap baris menyumbang porsi sama, ", m(pctTex(worst.absRes, sumAbsRes)), " dari total"]
            ]);
        }
        return createMonographNote([
            [m(maeTex), " (rata-rata selisih tanpa tanda, satuan ", m("y"), ")"],
            [
                "Data ",
                m(worst.label),
                " menyumbang ",
                m(pctTex(worst.absRes, sumAbsRes)),
                " dari total, di ",
                m("\\text{MSE}"),
                " porsinya ",
                m(pctTex(worst.sse, sse))
            ],
            ["Satu selisih besar tidak membuat ", m("\\text{MAE}"), " melonjak seperti pada ", m("\\text{MSE}")]
        ]);
    }

    return null;
}
