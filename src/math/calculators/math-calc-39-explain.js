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

const FAMILIES = [
    [/^(x\d+|xbar|dx\d+)$/, "x"],
    [/^(y\d+|ybar|dy\d+)$/, "y"],
    [/^n$/, "n"],
    [/^(p\d+|sxy)$/, "p"],
    [/^(q\d+|sxx)$/, "q"],
    [/^w1$/, "w1"],
    [/^w0$/, "w0"],
    [/^(yh|yn|al|an)\d+$/, "yh"],
    [/^(z|zn)\d+$/, "p"],
    [/^(gz\d+|tg0|ag0|ig0k\d+)$/, "q"],
    [/^(gx\d+|tg1|ag1|ig1k\d+|lr|th)$/, "n"],
    [/^(nw0|iw0k\d+)$/, "w0"],
    [/^(nw1|iw1k\d+)$/, "w1"],
    [/^(dto\d+|dtP|dtpp|dtbp\d+b\d+|dttP\d+)$/, "y"],
    [/^(dtF|dtpf|dtbf\d+b\d+|dttF\d+)$/, "q"],
    [/^(dtn|dtbn\d+b\d+|dttN\d+|dtf\d+r\d+)$/, "n"],
    [/^(dtH|dtbh\d+b\d+|dtW\d+)$/, "p"],
    [/^dtG\d+$/, "yh"],
    [/^(dtl[pf]|dtt[pf]|dtsp|dtbw\d+b\d+)$/, "x"],
    [/^(kna\d+|knqa|kndx\d+|knx2\d+)$/, "x"],
    [/^(knb\d+|knqb|kndy\d+|kny2\d+)$/, "y"],
    [/^(knn|knk)$/, "n"],
    [/^(knd2\d+|knop\d+|knwp\d+|knWp|knpc\d+)$/, "p"],
    [/^(knof\d+|knwf\d+|knWf|knfc\d+)$/, "q"],
    [/^(knd\d+|knr\d+)$/, "yh"],
    [/^(knpred|knwpred|knmrg)$/, "err"]
];

export function familyOf(key) {
    const hit = FAMILIES.find(([re]) => re.test(key));
    return hit ? hit[1] : "err";
}

export function srcTok(key, tex, style = true, from = [], via = null, args = []) {
    const cls = [];
    if (style !== false) cls.push(style === "lite" ? "mono-src mono-src-lite" : "mono-src");
    cls.push(`src-${key}`, `sf-${familyOf(key)}`);
    from.forEach((k) => cls.push(`from-${k}`));
    if (via) cls.push(`via-${via}`);
    if (args.length) cls.push("mono-arg");
    args.forEach((k) => cls.push(`arg-${k}`));
    return `\\htmlClass{${cls.join(" ")}}{${tex}}`;
}

export function fxCls(id, operands, part = false, group = null) {
    return ["mono-fx", ...(part ? ["mono-fx-part"] : []), ...(group ? [`in-${group}`] : []), `fx-${id}`, ...operands.map((k) => `to-${k}`)].join(" ");
}

export function fxTok(id, operands, tex, part = false, group = null) {
    return `\\htmlClass{${fxCls(id, operands, part, group)}}{${tex}}`;
}

export function fxGroupCls(id) {
    return `mono-fx fx-${id} fx-group`;
}

export function fxGroupTok(id, tex) {
    return `\\htmlClass{${fxGroupCls(id)}}{${tex}}`;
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
    return `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 3))} ${sign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 3))}\\,x`;
}

export function buildLinearFigureCaption(res) {
    if (!res || !res.valid) return null;
    const { n, meanX, meanY, w0, w1, mse } = res;
    const mxTok = srcTok("xbar", fmtNum(meanX, 3), false);
    const myTok = srcTok("ybar", fmtNum(meanY, 3), false);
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
            m(`\\text{MSE} = ${cTok("lr-tok-err", fmtNum(mse, 3))}`),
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

function negWrap(v, d = 3) {
    const s = fmtNum(v, d);
    return s.startsWith("-") ? `(${s})` : s;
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
    const p0 = pts[0];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = fmtNum(Math.min(...xs), 3);
    const maxX = fmtNum(Math.max(...xs), 3);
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
        ["Tabel ini data mentah: ", xTok, " adalah informasi yang diketahui, ", yTok, " adalah nilai yang mau ditebak"],
        ["Data ", m(p0.label), " berarti saat ", m(`x = ${fmtNum(p0.x, 3)}`), ", nilai ", yTok, " yang tercatat adalah ", m(fmtNum(p0.y, 3))],
        ["Rentang ", xTok, " dari ", m(minX), " sampai ", m(maxX), ", rentang ", yTok, " dari ", m(minY), " sampai ", m(maxY)]
    ]);
}

export function buildLinearExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const { n, points, sumX, meanX, meanY, rows, sxy, sxx, w1, w0, predRows, sumResidual, sse, sumAbsRes, mse, rmse, mae } = res;
    const mxTok = srcTok("xbar", fmtNum(meanX, 3), false);
    const myTok = srcTok("ybar", fmtNum(meanY, 3), false);
    const sxyTok = srcTok("sxy", fmtNum(sxy, 3), false);
    const sxxTok = srcTok("sxx", fmtNum(sxx, 3), false);
    const w0Tok = srcTok("w0", fmtNum(w0, 3), false);
    const eqTex = eqOf(w0, w1);
    const centerTex = `(${mxTok}, ${myTok})`;
    const errTok = (v) => cTok("lr-tok-err", v);
    const nTok = srcTok("n", String(n), false);
    const xTok = m(hueTok("x", "x"));
    const yTok = m(hueTok("y", "y"));
    const r0 = rows[0];
    const p0 = predRows[0];

    if (stepKey === "mean") {
        return createMonographNote([
            ["Mencari titik pusat: nilai tengah dari semua ", xTok, " dan dari semua ", yTok],
            [
                "Semua ",
                xTok,
                " dijumlahkan jadi ",
                m(fmtNum(sumX, 3)),
                ", dibagi ",
                m(nTok),
                " data, hasilnya ",
                m(mxTok)
            ],
            ["Titik pusat ", m(centerTex), ". Garis nanti pasti melewati titik ini"]
        ]);
    }

    if (stepKey === "deviations") {
        const far = rows.reduce((b, r) => (r.dx * r.dx + r.dy * r.dy > b.dx * b.dx + b.dy * b.dy ? r : b), rows[0]);
        return createMonographNote([
            ["Mengukur jarak tiap titik dari pusat, ke arah ", xTok, " dan ke arah ", yTok],
            [
                "Data ",
                m(r0.label),
                ": ",
                m(`${fmtNum(r0.x, 3)} - ${negWrap(meanX, 3)} = ${fmtNum(r0.dx, 3)}`),
                " untuk ",
                xTok,
                ", ",
                m(`${fmtNum(r0.y, 3)} - ${negWrap(meanY, 3)} = ${fmtNum(r0.dy, 3)}`),
                " untuk ",
                yTok
            ],
            ["Titik terjauh dari pusat: data ", m(far.label), ". Jumlah semua ", m("dx"), " dan ", m("dy"), " masing-masing ", m("0")]
        ]);
    }

    if (stepKey === "twoSums") {
        const trendParts = sxy > 1e-11
            ? ["Total ", m(sxyTok), " positif: ", yTok, " cenderung naik saat ", xTok, " naik. Total ", m(sxxTok), " jadi pembagi"]
            : sxy < -1e-11
                ? ["Total ", m(sxyTok), " negatif: ", yTok, " cenderung turun saat ", xTok, " naik. Total ", m(sxxTok), " jadi pembagi"]
                : ["Total ", m(sxyTok), " nol: tidak ada kecenderungan naik atau turun. Total ", m(sxxTok), " jadi pembagi"];
        return createMonographNote([
            ["Mengukur apakah ", xTok, " dan ", yTok, " bergerak searah, dan menyiapkan pembagi kemiringan"],
            [
                "Data ",
                m(r0.label),
                ": ",
                m(`${negWrap(r0.dx)} \\cdot ${negWrap(r0.dy)} = ${fmtNum(r0.dxdy, 3)}`),
                " dan ",
                m(`${negWrap(r0.dx)}^2 = ${fmtNum(r0.dx2, 3)}`)
            ],
            trendParts
        ]);
    }

    if (stepKey === "slope") {
        const lowXRow = rows.reduce((best, r) => (r.x < best.x ? r : best), rows[0]);
        const highXRow = rows.reduce((best, r) => (r.x > best.x ? r : best), rows[0]);
        const spanX = highXRow.x - lowXRow.x;
        const predSpan = w1 * spanX;
        const actualSpan = highXRow.y - lowXRow.y;
        const purpose = ["Mencari berapa ", yTok, " berubah tiap ", xTok, " naik satu satuan"];
        if (Math.abs(w1) < 1e-11) {
            return createMonographNote([
                purpose,
                ["Tiap ", m("x"), " naik ", m("1"), ", tebakan ", m("y"), " tetap, garisnya datar"],
                [
                    "Dari data ",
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
            purpose,
            ["Tiap ", m("x"), " naik ", m("1"), ", tebakan ", m("y"), ` ${move} `, m(srcTok("w1", fmtNum(Math.abs(w1), 3), false))],
            [
                "Dari data ",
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
        const purpose = ["Mencari tinggi garis saat ", m("x = 0"), ", dengan garis melewati titik pusat ", m(centerTex)];
        const calc = ["Dari pusat mundur ke ", m("x = 0"), ": ", m(`${myTok} - ${negWrap(w1, 3)} \\cdot ${negWrap(meanX, 3)} = ${w0Tok}`)];
        if (Math.abs(meanX) < 1e-11) {
            return createMonographNote([
                purpose,
                calc,
                ["Pusat ada di ", m("x = 0"), ", jadi garis mulai tepat di rata-rata ", m("y")]
            ]);
        }
        return createMonographNote([
            purpose,
            calc,
            ["Garis mulai di ", m(w0Tok), `, lalu ${w1 > 0 ? "naik" : "turun"} `, m(srcTok("w1", fmtNum(Math.abs(w1), 3), false)), " tiap ", m("x"), " naik satu"]
        ]);
    }

    if (stepKey === "prediction") {
        const xs = points.map((p) => p.x);
        const minX = fmtNum(Math.min(...xs), 3);
        const maxX = fmtNum(Math.max(...xs), 3);
        const rangeTex = minX === maxX ? `x = ${minX}` : `${minX} \\le x \\le ${maxX}`;
        const sign = w1 < 0 ? "-" : "+";
        const purpose = ["Menghitung tebakan ", m("\\hat{y}"), " untuk tiap ", m("x"), " lewat persamaan garis ", m(eqTex)];
        const calc = [
            "Data ",
            m(p0.label),
            ": ",
            m(`${w0Tok} ${sign} ${srcTok("w1", fmtNum(Math.abs(w1), 3), false)} \\cdot ${negWrap(p0.x)} = ${fmtNum(p0.predict, 3)}`),
            ", data asli ",
            m(fmtNum(p0.actual, 3))
        ];
        if (sse <= 1e-11) {
            return createMonographNote([purpose, calc, ["Semua tebakan cocok persis dengan data asli. Garis berlaku untuk ", m(rangeTex)]]);
        }
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                purpose,
                calc,
                ["Semua tebakan meleset sama besar, yaitu ", m(fmtNum(worst.absRes, 3)), ". Garis berlaku untuk ", m(rangeTex)]
            ]);
        }
        const worstWord = worst.actual - worst.predict > 0 ? "di bawah" : "di atas";
        return createMonographNote([
            purpose,
            calc,
            [
                "Paling meleset: data ",
                m(worst.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(worst.predict, 3))}`),
                " lawan ",
                m(`y = ${fmtNum(worst.actual, 3)}`),
                `, tebakan ${worstWord} nilai asli). Garis berlaku untuk `,
                m(rangeTex)
            ]
        ]);
    }

    if (stepKey === "residuals") {
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const purpose = ["Mengukur meleset berapa tiap tebakan ", m("\\hat{y}"), ", lalu menjumlahkannya jadi satu angka"];
        const calc = [
            "Data ",
            m(p0.label),
            ": ",
            m(`${fmtNum(p0.actual, 3)} - ${negWrap(p0.predict)} = ${fmtNum(p0.residual, 3)}`),
            ", dikuadratkan ",
            m(fmtNum(p0.sse, 3))
        ];
        if (sse <= 1e-11) {
            return createMonographNote([purpose, calc, ["Semua selisih ", m("0"), ", jadi ", m(`\\text{SSE} = ${errTok("0")}`)]]);
        }
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([
                purpose,
                calc,
                ["Seluruh ", m(nTok), " data meleset sama besar ", m(fmtNum(worst.absRes, 3)), ". Hasil dikuadratkan: ", m(`\\text{SSE} = ${errTok(fmtNum(sse, 3))}`)]
            ]);
        }
        return createMonographNote([
            purpose,
            calc,
            [
                "Selisih plus dan minus saling menghapus, jumlahnya ",
                m(fmtNum(sumResidual, 3)),
                ". Maka dikuadratkan dulu: ",
                m(`\\text{SSE} = ${errTok(fmtNum(sse, 3))}`)
            ]
        ]);
    }

    if (stepKey === "mse") {
        const purpose = ["Merata-ratakan ", m("\\text{SSE}"), " supaya tidak bergantung pada banyak data"];
        if (sse <= 1e-11) {
            return createMonographNote([
                purpose,
                [m(`\\text{MSE} = ${errTok("0")}`), " dalam satuan kuadrat ", m("y^2")],
                ["Semua ", m(nTok), " baris (", m(predRows[0].label), " sampai ", m(predRows[predRows.length - 1].label), ") tanpa selisih"]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.sse > w.sse ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.sse < b.sse ? r : b), predRows[0]);
        const mseTex = `\\text{MSE} = \\frac{${errTok(fmtNum(sse, 3))}}{${nTok}} = ${errTok(fmtNum(mse, 3))}`;
        const calc = [m(mseTex), " (satuan kuadrat ", m("y^2"), ")"];
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([purpose, calc, ["Tiap baris menyumbang porsi sama ", m(fmtNum(worst.sse, 3)), " (", m(pctTex(worst.sse, sse)), ")"]]);
        }
        return createMonographNote([
            purpose,
            calc,
            ["Data ", m(worst.label), " menyumbang paling banyak: ", m(pctTex(worst.sse, sse)), " dari ", m("\\text{SSE}")]
        ]);
    }

    if (stepKey === "rmse") {
        const purpose = ["Mengembalikan ", m("\\text{MSE}"), " ke satuan ", m("y"), " asli lewat akar"];
        if (sse <= 1e-11) {
            return createMonographNote([
                purpose,
                [m(`\\text{RMSE} = \\sqrt{${errTok("0")}} = ${errTok("0")}`), " dalam satuan asli ", m("y")],
                ["Seluruh ", m(nTok), " baris tepat di garis"]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const gap = rmse - mae;
        const calc = [m(`\\text{RMSE} = \\sqrt{${errTok(fmtNum(mse, 3))}} = ${errTok(fmtNum(rmse, 3))}`), " (kembali ke satuan ", m("y"), ")"];
        if (gap <= 1e-4) {
            return createMonographNote([
                purpose,
                calc,
                ["Selisih sama besar ", m(fmtNum(worst.absRes, 3)), " membuat ", m("\\text{RMSE}"), " tepat sama dengan ", m(`\\text{MAE} = ${errTok(fmtNum(mae, 3))}`)]
            ]);
        }
        return createMonographNote([
            purpose,
            calc,
            ["Tebakan rata-rata meleset sekitar ", m(fmtNum(rmse, 3)), ". Lebih besar ", m(fmtNum(gap, 3)), " dari ", m(`\\text{MAE} = ${errTok(fmtNum(mae, 3))}`)]
        ]);
    }

    if (stepKey === "mae") {
        const purpose = ["Merata-ratakan selisih ", m("|y - \\hat{y}|"), " tanpa tanda, lebih jinak terhadap selisih ekstrem"];
        if (sse <= 1e-11) {
            return createMonographNote([
                purpose,
                [m(`\\text{MAE} = \\frac{${errTok("0")}}{${nTok}} = ${errTok("0")}`), " dalam satuan asli ", m("y")],
                ["Seluruh ", m(nTok), " data berjarak absolut ", m("0")]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const calc = [m(`\\text{MAE} = \\frac{${errTok(fmtNum(sumAbsRes, 3))}}{${nTok}} = ${errTok(fmtNum(mae, 3))}`), " (satuan asli ", m("y"), ")"];
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createMonographNote([purpose, calc, ["Tiap baris menyumbang porsi sama, ", m(pctTex(worst.absRes, sumAbsRes)), " dari total"]]);
        }
        return createMonographNote([
            purpose,
            calc,
            ["Data ", m(worst.label), " menyumbang ", m(pctTex(worst.absRes, sumAbsRes)), " dari total, di ", m("\\text{MSE}"), " porsinya ", m(pctTex(worst.sse, sse))]
        ]);
    }

    return null;
}
