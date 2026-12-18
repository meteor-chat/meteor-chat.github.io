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

export function createMonographNote(items, noteTitleParts = null) {
    const note = document.createElement("aside");
    note.className = "mono-sidenote";
    const p = document.createElement("p");
    p.className = "mono-sidenote-p";
    if (Array.isArray(noteTitleParts) && noteTitleParts.length > 0) {
        const lead = document.createElement("span");
        lead.className = "mono-sidenote-num";
        appendMathParts(lead, noteTitleParts, "lr-math-inline lr-explain-math");
        p.appendChild(lead);
        p.appendChild(document.createTextNode(" "));
    }
    items.forEach((parts, idx) => {
        if (idx > 0) p.appendChild(document.createTextNode(" "));
        appendMathParts(p, parts, "lr-math-inline lr-explain-math");
    });
    note.appendChild(p);
    return note;
}

const LINEAR_NOTE_NUMBERS = {
    tabulate: "1.",
    mean: "2.",
    deviations: "3.",
    twoSums: "4.",
    slope: "5.",
    intercept: "6.",
    prediction: "7.",
    residuals: "8.",
    mse: "9.",
    rmse: "10.",
    mae: "11."
};

function createTabulateLinearNote(items) {
    return createMonographNote(items, ["Catatan ", m("1.")]);
}

export function buildLinearFigureCaption(res) {
    if (!res || !res.valid) return null;
    const { n, meanX, meanY, w0, w1, mse } = res;
    const mxTok = cTok("lr-tok-w1", fmtNum(meanX, 4));
    const myTok = cTok("lr-tok-w0", fmtNum(meanY, 4));
    const eqSign = w1 < 0 ? "-" : "+";
    const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
    return createMonographNote(
        [
            [
                "Plot menampilkan sebaran ",
                m(cTok("lr-tok-y", String(n))),
                " titik observasi beserta tanda silang pusat keseimbangan ",
                m(`(${mxTok}, ${myTok})`),
                ", garis regresi ",
                m(eqTex),
                ", dan ruas garis tegak tiap residual dengan ",
                m(`\\text{MSE} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                "."
            ]
        ],
        ["Gambar ", m("1.")]
    );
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
        return createTabulateLinearNote([
            ["Bagian tabulate berfungsi untuk menampung pasangan angka ", m("x"), " dan ", m("y"), " sebelum model mulai mencari garis lurus paling pas."],
            ["Isi minimal ", m("2"), " baris data dengan nilai ", m("x"), " yang berbeda supaya kemiringan garis bisa langsung dihitung."]
        ]);
    }
    if (pts.length === 1) {
        const p0 = pts[0];
        return createTabulateLinearNote([
            [
                "Saat ini baru masuk ",
                m(cTok("lr-tok-y", "1")),
                " baris pada data ",
                m(p0.label),
                " (",
                m(`x = ${fmtNum(p0.x, 3)}`),
                ", ",
                m(`y = ${fmtNum(p0.y, 3)}`),
                ")."
            ],
            [
                "Tambahkan minimal ",
                m("1"),
                " baris data lagi dengan ",
                m("x"),
                " yang berbeda karena dua titik dibutuhkan untuk membentuk satu garis lurus."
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
        return createTabulateLinearNote([
            [
                "Sudah ada ",
                m(cTok("lr-tok-y", String(res.n))),
                " baris data dari ",
                m(pts[0].label),
                " sampai ",
                m(pts[pts.length - 1].label),
                ", tapi semua nilai ",
                m("x"),
                " sama persis di angka ",
                m(minX),
                "."
            ],
            [
                "Karena nilai ",
                m("x"),
                " tidak punya jarak ke samping sama sekali, garisnya berdiri tegak dan kemiringannya belum bisa dihitung."
            ]
        ]);
    }
    return createTabulateLinearNote([
        [
            "Tabel ini menampung ",
            m(cTok("lr-tok-y", String(res.n))),
            " pasang data dengan rentang ",
            m("x"),
            " dari ",
            m(minX),
            " sampai ",
            m(maxX),
            " dan ",
            m("y"),
            " dari ",
            m(minY),
            " sampai ",
            m(maxY),
            "."
        ],
        [
            "Titik paling kiri ada di data ",
            m(lowXRow.label),
            " (",
            m(`x = ${fmtNum(lowXRow.x, 3)}`),
            ", ",
            m(`y = ${fmtNum(lowXRow.y, 3)}`),
            ") sedangkan paling kanan ada di data ",
            m(highXRow.label),
            " (",
            m(`x = ${fmtNum(highXRow.x, 3)}`),
            ", ",
            m(`y = ${fmtNum(highXRow.y, 3)}`),
            ")."
        ],
        [
            "Tugas model ini adalah mencari satu garis lurus yang paling dekat melewati titik-titik itu supaya bisa menebak ",
            m("y"),
            " dari ",
            m("x"),
            "."
        ]
    ]);
}

export function buildLinearExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const noteNum = LINEAR_NOTE_NUMBERS[stepKey];
    const createLinearBox = (items) => createMonographNote(items, noteNum ? ["Catatan ", m(noteNum)] : null);
    const { n, points, sumX, sumY, meanX, meanY, rows, sxy, sxx, w1, w0, predRows, sumResidual, sse, sumAbsRes, mse, rmse, mae } = res;
    const mxTok = cTok("lr-tok-w1", fmtNum(meanX, 4));
    const myTok = cTok("lr-tok-w0", fmtNum(meanY, 4));

    if (stepKey === "mean") {
        const leftCount = rows.filter((r) => r.dx < -1e-11).length;
        const rightCount = rows.filter((r) => r.dx > 1e-11).length;
        const leftRow = rows.reduce((best, r) => (r.x < best.x ? r : best), rows[0]);
        const rightRow = rows.reduce((best, r) => (r.x > best.x ? r : best), rows[0]);
        return createLinearBox([
            [
                "Langkah ini berfungsi untuk mencari titik tengah seluruh data dengan cara membagi total ",
                m(`\\sum x = ${fmtNum(sumX, 3)}`),
                " dan ",
                m(`\\sum y = ${fmtNum(sumY, 3)}`),
                " dengan jumlah data ",
                m(cTok("lr-tok-y", String(n))),
                "."
            ],
            [
                "Hasilnya jatuh di titik ",
                m(`(${mxTok}, ${myTok})`),
                ", yaitu pusat keseimbangan jungkat-jungkit di mana garis regresi wajib lewat."
            ],
            [
                "Dari pusat itu ada ",
                m(String(leftCount)),
                " data di sisi kiri (contohnya data ",
                m(leftRow.label),
                " di ",
                m(`x = ${fmtNum(leftRow.x, 3)}`),
                ") dan ",
                m(String(rightCount)),
                " data di sisi kanan (contohnya data ",
                m(rightRow.label),
                " di ",
                m(`x = ${fmtNum(rightRow.x, 3)}`),
                ")."
            ]
        ]);
    }

    if (stepKey === "deviations") {
        const lowRow = rows.reduce((best, r) => (r.dx < best.dx ? r : best), rows[0]);
        const highRow = rows.reduce((best, r) => (r.dx > best.dx ? r : best), rows[0]);
        return createLinearBox([
            [
                "Setiap data diukur jaraknya ke titik tengah ",
                m(`(${mxTok}, ${myTok})`),
                " agar kelihatan mana data yang posisinya di kiri atau di kanan pusat."
            ],
            [
                "Sebagai contoh, data ",
                m(lowRow.label),
                " posisinya ",
                ...deviationParts(lowRow.dx, mxTok, 3),
                " (",
                m(`dx = ${fmtNum(lowRow.dx, 3)}`),
                ", ",
                m(`dy = ${fmtNum(lowRow.dy, 3)}`),
                "), sementara data ",
                m(highRow.label),
                " berada ",
                ...deviationParts(highRow.dx, mxTok, 3),
                " (",
                m(`dx = ${fmtNum(highRow.dx, 3)}`),
                ", ",
                m(`dy = ${fmtNum(highRow.dy, 3)}`),
                ")."
            ],
            [
                "Karena selisih di sisi kiri bernilai minus dan sisi kanan bernilai plus, jika semua dijumlahkan maka total ",
                m("dx"),
                " maupun ",
                m("dy"),
                " akan selalu balik ke ",
                m("0"),
                "."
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
                : ["tidak ada kecenderungan naik ataupun turun"];
        return createLinearBox([
            [
                "Hasil kali ",
                m("dx \\cdot dy"),
                " berfungsi untuk mengecek apakah gerakan ",
                m("x"),
                " dan ",
                m("y"),
                " searah atau berlawanan, misalnya data ",
                m(leftRow.label),
                " menyumbang ",
                m(fmtNum(leftRow.dxdy, 3)),
                " (",
                m(`dx^2 = ${fmtNum(leftRow.dx2, 3)}`),
                ") dan data ",
                m(rightRow.label),
                " menyumbang ",
                m(fmtNum(rightRow.dxdy, 3)),
                " (",
                m(`dx^2 = ${fmtNum(rightRow.dx2, 3)}`),
                ")."
            ],
            [
                "Totalnya sebesar ",
                m(cTok("lr-tok-w0", fmtNum(sxy, 4))),
                " berarti ",
                ...trendParts,
                "."
            ],
            [
                "Sementara itu nilai ",
                m("dx"),
                " dikuadratkan menjadi ",
                m(`\\sum dx^2 = ${cTok("lr-tok-w1", fmtNum(sxx, 4))}`),
                " supaya jarak kiri dan kanan semuanya positif dan tidak saling menghapus ke ",
                m("0"),
                "."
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
            return createLinearBox([
                [
                    "Membagi total gerak bersama dengan sebaran ",
                    m("x"),
                    " menghasilkan ",
                    m(`\\frac{${cTok("lr-tok-w0", fmtNum(sxy, 4))}}{${cTok("lr-tok-w1", fmtNum(sxx, 4))}} = ${cTok("lr-tok-w1", "0")}`),
                    "."
                ],
                [
                    "Garisnya mendatar lurus, jadi setiap ",
                    m("x"),
                    " naik ",
                    m("1"),
                    " satuan, tebakan ",
                    m("y"),
                    " tidak berubah sama sekali."
                ],
                [
                    "Walaupun kita bergeser sejauh ",
                    m(`\\Delta x = ${fmtNum(spanX, 3)}`),
                    " satuan dari data ",
                    m(lowXRow.label),
                    " ke ",
                    m(highXRow.label),
                    ", garis tebakannya tetap rata (meski ",
                    m("y"),
                    " asli bergerak ",
                    m(fmtNum(actualSpan, 3)),
                    ")."
                ]
            ]);
        }
        const move = w1 > 0 ? "naik" : "turun";
        const spanVerb = predSpan >= 0 ? "naik" : "turun";
        return createLinearBox([
            [
                "Total gerak bersama (",
                m(cTok("lr-tok-w0", fmtNum(sxy, 4))),
                ") dibagi sebaran ",
                m("x"),
                " (",
                m(cTok("lr-tok-w1", fmtNum(sxx, 4))),
                ") menghasilkan kemiringan ",
                m(`w_1 = ${cTok("lr-tok-w1", fmtNum(w1, 4))}`),
                "."
            ],
            [
                "Artinya setiap kali ",
                m("x"),
                " bertambah ",
                m("1"),
                " satuan, tebakan ",
                m("y"),
                ` ${move} `,
                m(cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))),
                " poin."
            ],
            [
                "Kalau kita melangkah ",
                m(fmtNum(spanX, 3)),
                " satuan dari data ",
                m(lowXRow.label),
                " ke ",
                m(highXRow.label),
                `, garisnya ikut ${spanVerb} `,
                m(cTok("lr-tok-w1", fmtNum(Math.abs(predSpan), 3))),
                " poin (dibanding selisih aslinya ",
                m(fmtNum(actualSpan, 3)),
                ")."
            ]
        ]);
    }

    if (stepKey === "intercept") {
        const sampleRow = rows.find((r) => Math.abs(r.x) > 1e-11) || rows[0];
        const samplePred = predRows.find((r) => r.label === sampleRow.label) || predRows[0];
        const eqSign = w1 < 0 ? "-" : "+";
        const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
        if (Math.abs(meanX) < 1e-11) {
            return createLinearBox([
                [
                    "Titik awal garis saat ",
                    m("x = 0"),
                    " langsung jatuh di rata-rata ",
                    m("y"),
                    " (",
                    m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`),
                    ") karena pusat ",
                    m("x"),
                    " kebetulan sudah pas di ",
                    m("0"),
                    "."
                ],
                [
                    "Setelah kemiringan dan titik awal digabung, persamaan garisnya menjadi ",
                    m(eqTex),
                    "."
                ],
                [
                    "Kalau kita uji ke data ",
                    m(sampleRow.label),
                    " pada ",
                    m(`x = ${fmtNum(sampleRow.x, 3)}`),
                    ", garis ini menebak ",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                    " dibanding nilai aslinya ",
                    m(fmtNum(samplePred.actual, 3)),
                    "."
                ]
            ]);
        }
        const shift = w1 * meanX;
        const shiftWord = shift >= 0 ? "naik" : "turun";
        return createLinearBox([
            [
                "Garis regresi harus melewati titik pusat ",
                m(`(${mxTok}, ${myTok})`),
                " agar seimbang."
            ],
            [
                "Karena berjalan dari ",
                m("x = 0"),
                " ke ",
                m(`x = ${mxTok}`),
                ` membuat tinggi garis ${shiftWord} `,
                m(fmtNum(Math.abs(shift), 4)),
                " poin, makanya titik pangkal di ",
                m("x = 0"),
                " harus ditaruh di ",
                m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`),
                "."
            ],
            [
                "Menggunakan persamaan lengkap ",
                m(eqTex),
                ", titik ",
                m(sampleRow.label),
                " (",
                m(`x = ${fmtNum(sampleRow.x, 3)}`),
                ") menghasilkan tebakan ",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                " dibanding aslinya ",
                m(`y = ${fmtNum(samplePred.actual, 3)}`),
                "."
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
            return createLinearBox([
                [
                    "Setiap nilai ",
                    m("x"),
                    " dimasukkan langsung ke persamaan ",
                    m(eqTex),
                    " untuk menghitung tebakan model."
                ],
                [
                    "Hasilnya seluruh titik pas menempel di garis tanpa meleset, misalnya data ",
                    m(pFirst.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pFirst.predict, 3))}`),
                    ") sampai data ",
                    m(pLast.label),
                    " (",
                    m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pLast.predict, 3))}`),
                    ")."
                ],
                [
                    "Garis ini paling aman digunakan untuk menebak angka baru di rentang ",
                    m(rangeTex),
                    "."
                ]
            ]);
        }
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const uniform = Math.abs(worst.absRes - best.absRes) <= 1e-6;
        if (uniform) {
            return createLinearBox([
                [
                    "Setiap nilai ",
                    m("x"),
                    " dimasukkan ke persamaan ",
                    m(eqTex),
                    " untuk menghitung garis tebakan."
                ],
                [
                    "Semua baris meleset sama rata sebesar ",
                    m(fmtNum(worst.absRes, 3)),
                    " satuan, contohnya pada data ",
                    m(predRows[0].label),
                    " (",
                    m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(predRows[0].predict, 3))}`),
                    " dibanding asli ",
                    m(`y = ${fmtNum(predRows[0].actual, 3)}`),
                    ")."
                ],
                [
                    "Garis ini paling aman digunakan untuk tebakan baru di rentang ",
                    m(rangeTex),
                    "."
                ]
            ]);
        }
        const worstDiff = worst.actual - worst.predict;
        const worstDir = worstDiff > 0 ? "di bawah asli" : "di atas asli";
        return createLinearBox([
            [
                "Setiap nilai ",
                m("x"),
                " dimasukkan ke persamaan ",
                m(eqTex),
                " untuk menghasilkan tebakan ",
                m("\\hat{y}"),
                "."
            ],
            [
                "Tebakan paling dekat terjadi di data ",
                m(best.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(best.predict, 3))}`),
                " dibanding asli ",
                m(`y = ${fmtNum(best.actual, 3)}`),
                "), sedangkan selisih paling besar ada di data ",
                m(worst.label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(worst.predict, 3))}`),
                " dibanding ",
                m(`y = ${fmtNum(worst.actual, 3)}`),
                `, ${worstDir}).`
            ],
            [
                "Garis ini paling aman digunakan untuk memprediksi data di dalam rentang ",
                m(rangeTex),
                "."
            ]
        ]);
    }

    if (stepKey === "residuals") {
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (sse <= 1e-11) {
            return createLinearBox([
                [
                    "Semua residual bernilai ",
                    m("0"),
                    " dari data ",
                    m(predRows[0].label),
                    " sampai ",
                    m(predRows[predRows.length - 1].label),
                    " karena setiap titik jatuh tepat di atas garis."
                ],
                [
                    "Oleh karena itu total error kuadrat ",
                    m(`\\text{SSE} = ${cTok("lr-tok-err", "0")}`),
                    " dan total jarak absolut ",
                    m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", "0")}`),
                    "."
                ]
            ]);
        }
        const biasWord = worst.residual > 0 ? "tebakan terlalu rendah" : "tebakan terlalu tinggi";
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                [
                    "Residual (",
                    m("y - \\hat{y}"),
                    ") berfungsi untuk mengukur selisih angka asli dikurangi tebakan garis."
                ],
                [
                    "Semua ",
                    m(cTok("lr-tok-y", String(n))),
                    " data punya selisih sama besar yaitu ",
                    m(fmtNum(worst.absRes, 4)),
                    ", tapi arah plus dan minusnya saling menghapus sehingga total mentahnya jadi ",
                    m(fmtNum(sumResidual, 4)),
                    "."
                ],
                [
                    "Supaya tanda minus tidak saling menghilangkan, error dikuadratkan menjadi total ",
                    m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
                    " dan diambil jarak absolutnya menjadi ",
                    m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`),
                    "."
                ]
            ]);
        }
        return createLinearBox([
            [
                "Residual (",
                m("y - \\hat{y}"),
                ") mencatat arah dan besar melesetnya garis, paling besar di data ",
                m(worst.label),
                " sebesar ",
                m(fmtNum(worst.residual, 4)),
                ` (${biasWord}) dan paling kecil di data `,
                m(best.label),
                " sebesar ",
                m(fmtNum(best.residual, 4)),
                "."
            ],
            [
                "Kalau dijumlahkan langsung, selisih plus dan minus saling meniadakan menuju total mentah ",
                m(fmtNum(sumResidual, 4)),
                ", makanya tanda minusnya perlu dihilangkan dulu."
            ],
            [
                "Error yang dikuadratkan menghasilkan total ",
                m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
                ", sementara jarak absolutnya dijumlahkan menjadi total ",
                m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`),
                "."
            ]
        ]);
    }

    if (stepKey === "mse") {
        if (sse <= 1e-11) {
            return createLinearBox([
                [
                    m(`\\text{MSE} = ${cTok("lr-tok-err", "0")}`),
                    " dalam satuan kuadrat ",
                    m("y^2"),
                    " karena semua ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris data (dari ",
                    m(predRows[0].label),
                    " sampai ",
                    m(predRows[predRows.length - 1].label),
                    ") memiliki selisih kuadrat ",
                    m("0"),
                    "."
                ],
                [
                    "Nilai nol ini berarti garis tebakan menembus setiap titik tanpa ada error tersisa."
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.sse > w.sse ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.sse < b.sse ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                [
                    m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                    " menghitung rata-rata error kuadrat dari seluruh data dalam satuan ",
                    m("y^2"),
                    "."
                ],
                [
                    "Pada data ini semua ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris menyumbang porsi kuadrat yang sama besar, yaitu ",
                    m(fmtNum(worst.sse, 4)),
                    " atau ",
                    m(pctTex(worst.sse, sse)),
                    " per baris ke total ",
                    m("\\text{SSE}"),
                    "."
                ]
            ]);
        }
        return createLinearBox([
            [
                m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                " berfungsi untuk menghitung rata-rata error kuadrat dalam satuan ",
                m("y^2"),
                "."
            ],
            [
                "Karena selisihnya dikuadratkan, error yang besar terkena penalti jauh lebih berat: data ",
                m(worst.label),
                " dengan selisih ",
                m(fmtNum(worst.absRes, 3)),
                " menyumbang ",
                m(`(${fmtNum(worst.absRes, 3)})^2 = ${fmtNum(worst.sse, 4)}`),
                " atau ",
                m(pctTex(worst.sse, sse)),
                " dari total ",
                m("\\text{SSE}"),
                "."
            ],
            [
                "Kondisi itu kontras dengan data ",
                m(best.label),
                " yang cuma menyumbang ",
                m(fmtNum(best.sse, 4)),
                " (",
                m(pctTex(best.sse, sse)),
                ") ke total keseluruhan."
            ]
        ]);
    }

    if (stepKey === "rmse") {
        if (sse <= 1e-11) {
            return createLinearBox([
                [
                    m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", "0")}} = ${cTok("lr-tok-err", "0")}`),
                    " mengembalikan satuan error ke satuan asli ",
                    m("y"),
                    " lewat akar kuadrat."
                ],
                [
                    "Nilai nol berarti garis menebak seluruh ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris data tanpa ada selisih."
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const gap = rmse - mae;
        if (gap <= 1e-4) {
            return createLinearBox([
                [
                    m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
                    " mengembalikan satuan kuadrat ",
                    m("\\text{MSE}"),
                    " ke satuan asli ",
                    m("y"),
                    "."
                ],
                [
                    "Karena besar selisih setiap baris seragam di angka ",
                    m(fmtNum(worst.absRes, 3)),
                    ", nilai ",
                    m("\\text{RMSE}"),
                    " tepat sama dengan ",
                    m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                    " tanpa tarikan tambahan dari data pencilan."
                ]
            ]);
        }
        return createLinearBox([
            [
                m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
                " berfungsi untuk mengakarkan error kuadrat agar kembali ke satuan asli ",
                m("y"),
                ", sehingga langsung terbaca sebagai skala meleset rata-rata sekitar ",
                m(cTok("lr-tok-err", fmtNum(rmse, 4))),
                " unit."
            ],
            [
                "Karena masih membawa efek kuadrat sebelum diakar, angkanya lebih tinggi ",
                m(fmtNum(gap, 4)),
                " dibanding ",
                m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                ", tertarik oleh error paling besar seperti data ",
                m(worst.label),
                " (",
                m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`),
                ")."
            ]
        ]);
    }

    if (stepKey === "mae") {
        if (sse <= 1e-11) {
            return createLinearBox([
                [
                    m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", "0")}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", "0")}`),
                    " langsung berada di satuan asli ",
                    m("y"),
                    "."
                ],
                [
                    "Semua ",
                    m(cTok("lr-tok-y", String(n))),
                    " baris data memiliki jarak absolut ",
                    m("0"),
                    " sehingga garis menebak pas di titik asli."
                ]
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                [
                    m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                    " mengukur rata-rata jarak absolut dalam satuan asli ",
                    m("y"),
                    " tanpa proses kuadrat."
                ],
                [
                    "Setiap baris menyumbang porsi yang sama rata sebesar ",
                    m(pctTex(worst.absRes, sumAbsRes)),
                    " ke total jarak absolut."
                ]
            ]);
        }
        return createLinearBox([
            [
                m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                " merata-ratakan jarak meleset secara lurus dalam satuan asli ",
                m("y"),
                " tanpa pengkuadratan."
            ],
            [
                "Data ",
                m(worst.label),
                " (",
                m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`),
                ") cuma menyumbang ",
                m(pctTex(worst.absRes, sumAbsRes)),
                " ke ",
                m("\\text{MAE}"),
                " dibanding porsinya sebesar ",
                m(pctTex(worst.sse, sse)),
                " di ",
                m("\\text{MSE}"),
                ", sementara data ",
                m(best.label),
                " menyumbang ",
                m(fmtNum(best.absRes, 3)),
                " (",
                m(pctTex(best.absRes, sumAbsRes)),
                ")."
            ],
            [
                "Karena pembobotannya rata dan tidak dikuadratkan, ",
                m("\\text{MAE}"),
                " jauh lebih tahan saat ada satu data dengan error besar."
            ]
        ]);
    }

    return null;
}
