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

function createLinearBox(parts) {
    return createExplainBox(parts, { tag: "" });
}

export function buildLinearWarnParts(res) {
    if (!res || res.n < 2) {
        return ["Minimal ", m("2"), " baris data (", m("x"), ", ", m("y"), ") valid diperlukan."];
    }
    return ["Semua nilai ", m("x"), " identik sehingga total ", m("dx^2 = 0"), " (slope ", m("w_1"), " tidak terdefinisi)."];
}

export function buildLogisticWarnParts(res) {
    if (!res || res.code === "empty" || res.n === 0) {
        return ["Minimal ", m("1"), " titik data (", m("x"), ", ", m("y"), ") diperlukan."];
    }
    if (res.code === "weights") {
        return ["Bobot awal ", m("w_0"), " dan ", m("w_1"), " harus berupa angka valid."];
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
        return createLinearBox(["Isi baris data (", m("x"), " dan ", m("y"), ") untuk mulai mencari garis lurus terbaik."]);
    }
    if (pts.length === 1) {
        const p0 = pts[0];
        return createLinearBox([
            "Baru ada ",
            m(cTok("lr-tok-y", "1")),
            " data pada baris ",
            m(p0.label),
            " (",
            m(`x = ${fmtNum(p0.x, 3)}`),
            ", ",
            m(`y = ${fmtNum(p0.y, 3)}`),
            "). Tambahkan minimal ",
            m("1"),
            " baris lagi agar ",
            m("2"),
            " titik bisa ditarik menjadi garis lurus."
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
        return createLinearBox([
            "Ada ",
            m(cTok("lr-tok-y", String(res.n))),
            " data (baris ",
            m(pts[0].label),
            " hingga ",
            m(pts[pts.length - 1].label),
            "), tetapi seluruh nilai ",
            m("x"),
            " identik pada ",
            m(minX),
            ". Tanpa perbedaan nilai ",
            m("x"),
            ", kemiringan garis belum bisa dihitung."
        ]);
    }
    return createLinearBox([
        "Tersedia ",
        m(cTok("lr-tok-y", String(res.n))),
        " pasang data dengan ",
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
        ". Titik paling kiri ada di data ",
        m(lowXRow.label),
        " (",
        m(`x = ${fmtNum(lowXRow.x, 3)}`),
        ", ",
        m(`y = ${fmtNum(lowXRow.y, 3)}`),
        ") dan paling kanan di data ",
        m(highXRow.label),
        " (",
        m(`x = ${fmtNum(highXRow.x, 3)}`),
        ", ",
        m(`y = ${fmtNum(highXRow.y, 3)}`),
        "); tugas model ini mencari satu garis terbaik untuk menebak ",
        m("y"),
        " dari ",
        m("x"),
        "."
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
        return createLinearBox([
            "Membagi total ",
            m(`\\sum x = ${fmtNum(sumX, 3)}`),
            " dan ",
            m(`\\sum y = ${fmtNum(sumY, 3)}`),
            " dengan ",
            m(cTok("lr-tok-y", String(n))),
            " menghasilkan pusat keseimbangan jungkat-jungkit di ",
            m(`(${mxTok}, ${myTok})`),
            ". Ada ",
            m(String(leftCount)),
            " data di sisi kiri (misalnya data ",
            m(leftRow.label),
            " di ",
            m(`x = ${fmtNum(leftRow.x, 3)}`),
            ") dan ",
            m(String(rightCount)),
            " data di sisi kanan (misalnya data ",
            m(rightRow.label),
            " di ",
            m(`x = ${fmtNum(rightRow.x, 3)}`),
            ")."
        ]);
    }

    if (stepKey === "deviations") {
        const lowRow = rows.reduce((best, r) => (r.dx < best.dx ? r : best), rows[0]);
        const highRow = rows.reduce((best, r) => (r.dx > best.dx ? r : best), rows[0]);
        return createLinearBox([
            "Setiap titik diukur jaraknya terhadap pusat ",
            m(`(${mxTok}, ${myTok})`),
            ". Data ",
            m(lowRow.label),
            " berada ",
            ...deviationParts(lowRow.dx, mxTok, 3),
            " (",
            m(`dx = ${fmtNum(lowRow.dx, 3)}`),
            ", ",
            m(`dy = ${fmtNum(lowRow.dy, 3)}`),
            "), sedangkan data ",
            m(highRow.label),
            " berada ",
            ...deviationParts(highRow.dx, mxTok, 3),
            " (",
            m(`dx = ${fmtNum(highRow.dx, 3)}`),
            ", ",
            m(`dy = ${fmtNum(highRow.dy, 3)}`),
            "). Karena selisih negatif dan positif saling meniadakan, jumlah seluruh ",
            m("dx"),
            " maupun ",
            m("dy"),
            " selalu ",
            m("0"),
            "."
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
            "Hasil kali ",
            m("dx \\cdot dy"),
            " mengecek keselarasan arah ",
            m("x"),
            " dan ",
            m("y"),
            ": data ",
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
            "). Total ",
            m(cTok("lr-tok-w0", fmtNum(sxy, 4))),
            " menandakan ",
            ...trendParts,
            ", sementara pengkuadratan ",
            m(`\\sum dx^2 = ${cTok("lr-tok-w1", fmtNum(sxx, 4))}`),
            " menjaga jarak sisi kiri dan kanan tetap positif agar tidak saling menghapus ke ",
            m("0"),
            "."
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
                "Membagi ",
                m(`\\frac{${cTok("lr-tok-w0", fmtNum(sxy, 4))}}{${cTok("lr-tok-w1", fmtNum(sxx, 4))}} = ${cTok("lr-tok-w1", "0")}`),
                ". Garis mendatar: setiap kenaikan ",
                m("1"),
                " satuan ",
                m("x"),
                " tidak mengubah tebakan ",
                m("y"),
                ", bahkan saat berpindah ",
                m(`\\Delta x = ${fmtNum(spanX, 3)}`),
                " satuan dari data ",
                m(lowXRow.label),
                " ke ",
                m(highXRow.label),
                " (meski ",
                m("y"),
                " asli bergeser ",
                m(fmtNum(actualSpan, 3)),
                ")."
            ]);
        }
        const move = w1 > 0 ? "naik" : "turun";
        const spanVerb = predSpan >= 0 ? "naik" : "turun";
        return createLinearBox([
            "Membagi total gerak bersama (",
            m(cTok("lr-tok-w0", fmtNum(sxy, 4))),
            ") dengan sebaran ",
            m("x"),
            " (",
            m(cTok("lr-tok-w1", fmtNum(sxx, 4))),
            ") menghasilkan kemiringan ",
            m(`w_1 = ${cTok("lr-tok-w1", fmtNum(w1, 4))}`),
            ". Setiap ",
            m("x"),
            " bertambah ",
            m("1"),
            ", prediksi ",
            m("y"),
            ` ${move} `,
            m(cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))),
            " poin; melangkah ",
            m(fmtNum(spanX, 3)),
            " satuan dari data ",
            m(lowXRow.label),
            " ke ",
            m(highXRow.label),
            ` membuat garis ${spanVerb} `,
            m(cTok("lr-tok-w1", fmtNum(Math.abs(predSpan), 3))),
            " poin (dibanding perubahan asli ",
            m(fmtNum(actualSpan, 3)),
            ")."
        ]);
    }

    if (stepKey === "intercept") {
        const sampleRow = rows.find((r) => Math.abs(r.x) > 1e-11) || rows[0];
        const samplePred = predRows.find((r) => r.label === sampleRow.label) || predRows[0];
        const eqSign = w1 < 0 ? "-" : "+";
        const eqTex = `\\hat{y} = ${cTok("lr-tok-w0", fmtNum(w0, 4))} ${eqSign} ${cTok("lr-tok-w1", fmtNum(Math.abs(w1), 4))}\\,x`;
        if (Math.abs(meanX) < 1e-11) {
            return createLinearBox([
                "Titik awal garis saat ",
                m("x = 0"),
                " langsung jatuh di rata-rata ",
                m("y"),
                " (",
                m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`),
                ") karena pusat ",
                m("x"),
                " sudah tepat di ",
                m("0"),
                ". Dengan persamaan lengkap ",
                m(eqTex),
                ", data ",
                m(sampleRow.label),
                " pada ",
                m(`x = ${fmtNum(sampleRow.x, 3)}`),
                " ditebak ",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
                " dibanding asli ",
                m(fmtNum(samplePred.actual, 3)),
                "."
            ]);
        }
        const shift = w1 * meanX;
        const shiftWord = shift >= 0 ? "naik" : "turun";
        return createLinearBox([
            "Garis regresi wajib melewati titik tengah ",
            m(`(${mxTok}, ${myTok})`),
            ". Karena berjalan dari ",
            m("x = 0"),
            " menuju ",
            m(`x = ${mxTok}`),
            ` membuat tinggi garis ${shiftWord} `,
            m(fmtNum(Math.abs(shift), 4)),
            " poin, pangkal garis di ",
            m("x = 0"),
            " harus berada di ",
            m(`w_0 = ${cTok("lr-tok-w0", fmtNum(w0, 4))}`),
            ". Menggunakan ",
            m(eqTex),
            ", titik ",
            m(sampleRow.label),
            " (",
            m(`x = ${fmtNum(sampleRow.x, 3)}`),
            ") menghasilkan ",
            m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(samplePred.predict, 3))}`),
            " melawan ",
            m(`y = ${fmtNum(samplePred.actual, 3)}`),
            "."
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
                "Setiap ",
                m("x"),
                " dimasukkan ke ",
                m(eqTex),
                ". Semua titik tepat berada di atas garis, misalnya data ",
                m(pFirst.label),
                " (",
                m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pFirst.predict, 3))}`),
                ") hingga data ",
                m(pLast.label),
                " (",
                m(`\\hat{y} = y = ${cTok("lr-tok-y", fmtNum(pLast.predict, 3))}`),
                "). Garis ini paling aman dipakai pada rentang ",
                m(rangeTex),
                "."
            ]);
        }
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const uniform = Math.abs(worst.absRes - best.absRes) <= 1e-6;
        if (uniform) {
            return createLinearBox([
                "Setiap ",
                m("x"),
                " dimasukkan ke ",
                m(eqTex),
                ". Seluruh data meleset seragam sebesar ",
                m(fmtNum(worst.absRes, 3)),
                " satuan, misalnya data ",
                m(predRows[0].label),
                " (",
                m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(predRows[0].predict, 3))}`),
                " vs asli ",
                m(`y = ${fmtNum(predRows[0].actual, 3)}`),
                "). Garis ini paling aman dipakai pada rentang ",
                m(rangeTex),
                "."
            ]);
        }
        const worstDiff = worst.actual - worst.predict;
        const worstDir = worstDiff > 0 ? "di bawah asli" : "di atas asli";
        return createLinearBox([
            "Setiap ",
            m("x"),
            " disubstitusi ke ",
            m(eqTex),
            ". Tebakan paling dekat terjadi pada data ",
            m(best.label),
            " (",
            m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(best.predict, 3))}`),
            " vs asli ",
            m(`y = ${fmtNum(best.actual, 3)}`),
            "), sedangkan selisih terbesar pada data ",
            m(worst.label),
            " (",
            m(`\\hat{y} = ${cTok("lr-tok-y", fmtNum(worst.predict, 3))}`),
            " vs ",
            m(`y = ${fmtNum(worst.actual, 3)}`),
            `, ${worstDir}). Garis ini paling aman dipakai pada rentang `,
            m(rangeTex),
            "."
        ]);
    }

    if (stepKey === "residuals") {
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (sse <= 1e-11) {
            return createLinearBox([
                "Seluruh residual bernilai ",
                m("0"),
                " dari data ",
                m(predRows[0].label),
                " sampai ",
                m(predRows[predRows.length - 1].label),
                " sehingga ",
                m(`\\text{SSE} = ${cTok("lr-tok-err", "0")}`),
                " dan total jarak mutlak ",
                m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", "0")}`),
                ". Garis tepat menembus setiap titik tanpa sisa error."
            ]);
        }
        const biasWord = worst.residual > 0 ? "tebakan terlalu rendah" : "tebakan terlalu tinggi";
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                "Residual (",
                m("y - \\hat{y}"),
                ") mengukur selisih asli dikurangi tebakan. Seluruh ",
                m(cTok("lr-tok-y", String(n))),
                " data punya besar selisih seragam ",
                m(fmtNum(worst.absRes, 4)),
                " (arah berlawanan saling menghapus ke total mentah ",
                m(fmtNum(sumResidual, 4)),
                "), sehingga pengkuadratan menghasilkan total ",
                m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
                " dan pemutlakan memberi total ",
                m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`),
                "."
            ]);
        }
        return createLinearBox([
            "Residual (",
            m("y - \\hat{y}"),
            ") mencatat arah dan besar melesetnya garis: paling besar pada data ",
            m(worst.label),
            " sebesar ",
            m(fmtNum(worst.residual, 4)),
            ` (${biasWord}), sedangkan paling kecil pada data `,
            m(best.label),
            " sebesar ",
            m(fmtNum(best.residual, 4)),
            ". Karena selisih bertanda plus dan minus saling meniadakan ke total mentah ",
            m(fmtNum(sumResidual, 4)),
            ", seluruh error dikuadratkan menjadi total ",
            m(`\\text{SSE} = ${cTok("lr-tok-err", fmtNum(sse, 4))}`),
            " dan dimutlakkan menjadi total ",
            m(`\\sum |y - \\hat{y}| = ${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}`),
            "."
        ]);
    }

    if (stepKey === "mse") {
        if (sse <= 1e-11) {
            return createLinearBox([
                m(`\\text{MSE} = ${cTok("lr-tok-err", "0")}`),
                " dalam satuan kuadrat ",
                m("y^2"),
                " karena seluruh ",
                m(cTok("lr-tok-y", String(n))),
                " data (dari ",
                m(predRows[0].label),
                " hingga ",
                m(predRows[predRows.length - 1].label),
                ") memiliki error kuadrat ",
                m("0"),
                "."
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.sse > w.sse ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.sse < b.sse ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
                " mengukur rata-rata error kuadrat dalam satuan ",
                m("y^2"),
                ". Pada dataset ini seluruh ",
                m(cTok("lr-tok-y", String(n))),
                " baris menyumbang porsi kuadrat sama besar (",
                m(fmtNum(worst.sse, 4)),
                " atau ",
                m(pctTex(worst.sse, sse)),
                " per baris) ke total ",
                m("\\text{SSE}"),
                "."
            ]);
        }
        return createLinearBox([
            m(`\\text{MSE} = \\frac{${cTok("lr-tok-err", fmtNum(sse, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mse, 4))}`),
            " menghitung rata-rata error kuadrat dalam satuan ",
            m("y^2"),
            ". Karena residual dikuadratkan, error besar dihukum jauh lebih berat: data ",
            m(worst.label),
            " dengan selisih ",
            m(fmtNum(worst.absRes, 3)),
            " menyumbang ",
            m(`(${fmtNum(worst.absRes, 3)})^2 = ${fmtNum(worst.sse, 4)}`),
            " atau ",
            m(pctTex(worst.sse, sse)),
            " dari seluruh ",
            m("\\text{SSE}"),
            ", kontras dengan data ",
            m(best.label),
            " yang hanya menyumbang ",
            m(fmtNum(best.sse, 4)),
            " (",
            m(pctTex(best.sse, sse)),
            ")."
        ]);
    }

    if (stepKey === "rmse") {
        if (sse <= 1e-11) {
            return createLinearBox([
                m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", "0")}} = ${cTok("lr-tok-err", "0")}`),
                " dalam satuan asli ",
                m("y"),
                ", menandakan garis memprediksi seluruh ",
                m(cTok("lr-tok-y", String(n))),
                " baris data tanpa selisih."
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const gap = rmse - mae;
        if (gap <= 1e-4) {
            return createLinearBox([
                m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
                " mengembalikan satuan kuadrat ",
                m("\\text{MSE}"),
                " ke satuan asli ",
                m("y"),
                ". Karena besar error tiap baris seragam di angka ",
                m(fmtNum(worst.absRes, 3)),
                ", nilai ",
                m("\\text{RMSE}"),
                " tepat sama dengan ",
                m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                " tanpa tarikan tambahan dari outlier."
            ]);
        }
        return createLinearBox([
            m(`\\text{RMSE} = \\sqrt{${cTok("lr-tok-err", fmtNum(mse, 4))}} = ${cTok("lr-tok-err", fmtNum(rmse, 4))}`),
            " mengakarkan ",
            m("\\text{MSE}"),
            " agar kembali ke satuan asli ",
            m("y"),
            " sehingga langsung bisa dibaca sebagai skala meleset rata-rata sekitar ",
            m(cTok("lr-tok-err", fmtNum(rmse, 4))),
            " unit. Karena masih memikul penalti kuadrat sebelum diakar, nilainya lebih tinggi ",
            m(fmtNum(gap, 4)),
            " dibanding ",
            m(`\\text{MAE} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
            ", tertarik oleh error besar seperti data ",
            m(worst.label),
            " (",
            m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`),
            ")."
        ]);
    }

    if (stepKey === "mae") {
        if (sse <= 1e-11) {
            return createLinearBox([
                m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", "0")}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", "0")}`),
                " dalam satuan asli ",
                m("y"),
                " karena seluruh ",
                m(cTok("lr-tok-y", String(n))),
                " baris data memiliki jarak absolut ",
                m("0"),
                "."
            ]);
        }
        const worst = predRows.reduce((w, r) => (r.absRes > w.absRes ? r : w), predRows[0]);
        const best = predRows.reduce((b, r) => (r.absRes < b.absRes ? r : b), predRows[0]);
        if (Math.abs(worst.absRes - best.absRes) <= 1e-6) {
            return createLinearBox([
                m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
                " mengukur rata-rata jarak absolut dalam satuan asli ",
                m("y"),
                " tanpa pengkuadratan, dengan kontribusi merata sebesar ",
                m(pctTex(worst.absRes, sumAbsRes)),
                " dari setiap baris data."
            ]);
        }
        return createLinearBox([
            m(`\\text{MAE} = \\frac{${cTok("lr-tok-err", fmtNum(sumAbsRes, 4))}}{${cTok("lr-tok-y", String(n))}} = ${cTok("lr-tok-err", fmtNum(mae, 4))}`),
            " merata-ratakan jarak meleset secara lurus dalam satuan asli ",
            m("y"),
            " tanpa menguadratkan error. Data ",
            m(worst.label),
            " (",
            m(`|y - \\hat{y}| = ${fmtNum(worst.absRes, 3)}`),
            ") hanya menyumbang ",
            m(pctTex(worst.absRes, sumAbsRes)),
            " ke ",
            m("\\text{MAE}"),
            " dibandingkan porsinya sebesar ",
            m(pctTex(worst.sse, sse)),
            " di ",
            m("\\text{MSE}"),
            ", sementara data ",
            m(best.label),
            " menyumbang ",
            m(fmtNum(best.absRes, 3)),
            " (",
            m(pctTex(best.absRes, sumAbsRes)),
            "), sehingga ",
            m("\\text{MAE}"),
            " jauh lebih tahan terhadap satu error ekstrem."
        ]);
    }

    return null;
}
