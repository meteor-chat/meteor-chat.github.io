import { fmtDist, fmtNum } from "./math-calc-44-engine.js";
import { createMonographNote, m, srcTok } from "./math-calc-39-explain.js?v=74";

function buildTieParts(tieGroups) {
    const parts = [];
    tieGroups.forEach((grp, idx) => {
        if (idx > 0) parts.push(" dan ");
        const idsTex = grp.rows.map((r) => `\\text{${r.id}}`).join(" = ");
        parts.push(m(`${idsTex}\\; (d^2 = ${fmtNum(grp.d2, 3)})`));
    });
    return parts;
}

export function buildKnnWarnParts(res) {
    if (!res) {
        return ["Isi minimal ", m("1"), " baris data lengkap agar perhitungan ", m("k"), " tetangga bisa dimulai."];
    }
    if (res.code === "query") {
        return ["Nilai titik uji ", m("att_q"), " dan ", m("asg_q"), " harus berupa angka."];
    }
    if (res.code === "k") {
        return ["Jumlah tetangga ", m("k"), " harus bilangan bulat minimal ", m("1"), "."];
    }
    return ["Isi minimal ", m("1"), " baris data lengkap (", m("att"), ", ", m("asg"), ", dan ", m("outcome"), ")."];
}

export function buildKnnExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const nTok = srcTok("knn", String(res.n), false);
    const kTok = srcTok("knk", String(res.kEff), false);
    const qaTok = srcTok("knqa", fmtNum(res.attQ, 3), false);
    const qbTok = srcTok("knqb", fmtNum(res.asgQ, 3), false);

    if (stepKey === "tabulate") {
        return createMonographNote([
            ["Data latih disimpan utuh tanpa persamaan model: ", m(nTok), " baris (", m(`${res.passTotal}\\text{ pass}`), ", ", m(`${res.failTotal}\\text{ fail}`), ")"],
            ["Kolom ", m("att"), " dan ", m("asg"), " sama-sama berskala sebanding, jadi jarak lurus bisa langsung dihitung"],
            ["Sunting, tambah, atau kosongkan baris untuk menghitung ulang ", m("d"), " dan hasil suara"]
        ]);
    }

    if (stepKey === "query") {
        const kLine = res.kClamped
            ? ["Nilai ", m(`k = ${res.kRequested}`), " melebihi ", m(`n = ${nTok}`), ", otomatis dibatasi ke ", m(`k = ${kTok}`)]
            : ["Nilai ", m("k"), " ganjil mencegah seri suara pada dua kelas, meski seri jarak tetap mungkin terjadi"];
        return createMonographNote([
            ["Titik uji baru berada di (", m(`att_q = ${qaTok}`), ", ", m(`asg_q = ${qbTok}`), ") dengan ", m(`k = ${kTok}`)],
            kLine
        ]);
    }

    if (stepKey === "distances") {
        const r0 = res.rows[0];
        const dxTok = srcTok(`kndx${r0.rowIndex}`, fmtNum(r0.dx, 3), false);
        const dyTok = srcTok(`kndy${r0.rowIndex}`, fmtNum(r0.dy, 3), false);
        const x2Tok = srcTok(`knx2${r0.rowIndex}`, fmtNum(r0.dx2, 3), false);
        const y2Tok = srcTok(`kny2${r0.rowIndex}`, fmtNum(r0.dy2, 3), false);
        const d2Tok = srcTok(`knd2${r0.rowIndex}`, fmtNum(r0.d2, 3), false);
        const dTok = srcTok(`knd${r0.rowIndex}`, fmtNum(r0.d, 3), false);
        return createMonographNote([
            ["Selisih ", m("dx = att - att_q"), " dan ", m("dy = asg - asg_q"), " dikuadratkan agar angka minus tidak saling menghapus"],
            [
                "Contoh ",
                m(`\\text{${r0.id}}`),
                ": ",
                m(`${dxTok}\\text{ dan }${dyTok}`),
                ", ",
                m(`${x2Tok} + ${y2Tok} = ${d2Tok}`),
                ", akar ",
                m(`d = ${dTok}`)
            ],
            ["Akar menjaga jarak diagonal tetap lurus, sedangkan urutan peringkat cukup mengikuti nilai ", m("d^2")]
        ]);
    }

    if (stepKey === "sorting") {
        const nearD2 = srcTok(`knd2${res.nearest.rowIndex}`, fmtNum(res.nearest.d2, 3), false);
        const nearD = srcTok(`knd${res.nearest.rowIndex}`, fmtNum(res.nearest.d, 3), false);
        const tieLine = res.tieGroups.length > 0
            ? ["Seri jarak terjadi pada ", ...buildTieParts(res.tieGroups), ", urutan mengikuti baris teratas terlebih dahulu"]
            : ["Semua nilai ", m("d^2"), " berbeda, tidak ada seri jarak pada peringkat ", m("1"), " sampai ", m(nTok)];
        return createMonographNote([
            ["Baris diurutkan dari jarak terkecil ke terbesar agar ", m(kTok), " tetangga paling mirip mudah dipilih"],
            ["Peringkat pertama: ", m(`\\text{${res.nearest.id}}`), " dengan ", m(`d^2 = ${nearD2}`), " dan ", m(`d = ${nearD}`)],
            tieLine
        ]);
    }

    if (stepKey === "plot") {
        const bD = srcTok(`knd${res.activeBoundary.rowIndex}`, fmtNum(res.activeBoundary.d, 3), false);
        const bD2 = srcTok(`knd2${res.activeBoundary.rowIndex}`, fmtNum(res.activeBoundary.d2, 3), false);
        const ringLine = res.boundaryTie
            ? ["Batas ", m(`k = ${kTok}`), " seri tepat di ", m(`d^2 = ${bD2}`), ", urutan baris menentukan titik yang masuk lingkaran"]
            : ["Titik berhalo di dalam cincin ", m(`k = ${kTok}`), " ikut memberi suara, titik di luar cincin hanya jadi pembanding"];
        return createMonographNote([
            ["Bintang adalah titik uji (", m(`${qaTok},\\; ${qbTok}`), "), lingkaran solid berjari-jari ", m(`d = ${bD}`)],
            ["Skala sumbu ", m("att"), " dan ", m("asg"), " dibuat sama besar agar cincin jarak tetap bulat"],
            ringLine
        ]);
    }

    if (stepKey === "vote") {
        const sig1 = res.isVoteTie
            ? ["suara berimbang ", m(`${res.passCount}\\text{ vs }${res.failCount}`), ", penentu jatuh ke bobot ", m("1/d^2")]
            : res.voteMarginPct >= 75
                ? ["margin suara lega ", m(`${fmtNum(res.voteMarginPct, 1)}\\%`), ", cukup stabil di sekitar ", m(`k = ${kTok}`)]
                : ["margin suara tipis ", m(`${fmtNum(res.voteMarginPct, 1)}\\%`), ", mengubah ", m("k"), " dapat membalik tebakan"];

        const nearD = srcTok(`knd${res.nearest.rowIndex}`, fmtNum(res.nearest.d, 3), false);
        const sig2 = res.isFarQuery
            ? ["jarak terdekat ", m(`d = ${nearD}`), " jauh melampaui jarak khas data (", m(`\\approx ${fmtNum(res.typicalNearestDist, 3)}`), ")"]
            : ["jarak terdekat ", m(`d = ${nearD}`), " masih di rentang kerapatan data (", m(`\\approx ${fmtNum(res.typicalNearestDist, 3)}`), ")"];

        return createMonographNote([
            ["Dari ", m(kTok), " tetangga: ", m(`${res.passCount}\\text{ pass}`), " melawan ", m(`${res.failCount}\\text{ fail}`), ", keputusan ", m(`\\text{${res.prediction.toUpperCase()}}`)],
            ["Sinyal margin: ", ...sig1],
            ["Sinyal jarak: ", ...sig2]
        ]);
    }

    if (stepKey === "weightedVote") {
        const wpTok = srcTok("knWp", fmtDist(res.weighted.wPass, 6), false);
        const wfTok = srcTok("knWf", fmtDist(res.weighted.wFail, 6), false);
        const firstLine = res.weighted.exactMatch
            ? ["Jarak tepat ", m("d^2 = 0"), " terdeteksi, bobot penuh ", m("1"), " diberikan ke titik yang sama persis"]
            : ["Bobot ", m("w_i = 1 / d_i^2"), " memberi suara lebih besar kepada tetangga yang lebih dekat"];
        const sumLine = [
            "Total bobot ",
            m(`\\text{pass} = ${wpTok}`),
            " melawan ",
            m(`\\text{fail} = ${wfTok}`)
        ];
        const verdictLine = res.weightedFlipped
            ? ["Keputusan berbalik dari ", m(`\\text{${res.prediction.toUpperCase()}}`), " ke ", m(`\\text{${res.weighted.prediction.toUpperCase()}}`), " karena tetangga terdekat jauh lebih dominan"]
            : ["Keputusan berbobot searah dengan voting biasa: ", m(`\\text{${res.weighted.prediction.toUpperCase()}}`)];
        return createMonographNote([firstLine, sumLine, verdictLine]);
    }

    return null;
}
