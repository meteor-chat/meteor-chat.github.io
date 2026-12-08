import { fmtFixed, fmtTrim } from "./math-calc-43-engine.js";
import { createExplainBox, m, cTok } from "./math-calc-39-explain.js";

export function buildDtExplainCard(stepKey, ctx = {}) {
    if (stepKey === "tabulate") {
        if (ctx.mode === "regression") {
            const n = ctx.n || 0;
            if (n < 2) {
                return createExplainBox(["Isi minimal ", m("2"), " baris numerik (", m("x"), " dan ", m("y"), ") untuk mulai mencari titik pisah ", m("\\text{SSE}"), " terbaik."]);
            }
            return createExplainBox([
                "Tabel memuat ",
                m(cTok("dt-tok-pass", String(n))),
                " data: fitur numerik ",
                m("x"),
                " sebagai variabel informasi untuk bertanya, dan target angka ",
                m("y"),
                " sebagai variabel prediksi yang mau ditebak."
            ]);
        }
        const n = ctx.n || 0;
        if (n < 2) {
            return createExplainBox(["Isi minimal ", m("2"), " baris data agar algoritma bisa membandingkan pemisahan fitur terbaik."]);
        }
        return createExplainBox([
            "Kolom fitur adalah variabel informasi untuk bertanya, sedangkan kolom target (",
            m("\\text{pass}"),
            " atau ",
            m("\\text{fail}"),
            ") adalah variabel prediksi yang mau ditebak dari total ",
            m(cTok("dt-tok-pass", String(n))),
            " baris."
        ]);
    }

    if (stepKey === "rootProb") {
        const { ent } = ctx;
        if (!ent) return null;
        return createExplainBox([
            "Sebelum memilih pertanyaan, hitung dulu komposisi kelas di node induk: ",
            m(`p(\\text{pass}) = \\frac{${ent.pass}}{${ent.n}} = ${cTok("dt-tok-pass", fmtFixed(ent.pPass, 4))}`),
            " dan ",
            m(`p(\\text{fail}) = \\frac{${ent.fail}}{${ent.n}} = ${cTok("dt-tok-fail", fmtFixed(ent.pFail, 4))}`),
            ". Cek gratis: jumlah kedua peluang wajib ",
            m(`${fmtFixed(ent.sumP, 4)} = 1`),
            "."
        ]);
    }

    if (stepKey === "rootImpurity") {
        const { ent, gini, criterion } = ctx;
        if (!ent || !gini) return null;
        if (ent.isPure) {
            return createExplainBox([
                "Semua baris memiliki label yang sama, sehingga node ini sudah murni dengan ",
                m(`${criterion === "gini" ? "\\text{Gini}" : "H"} = ${cTok("dt-tok-h", "0.0000")}`),
                " tanpa perlu menghitung logaritma."
            ]);
        }
        if (criterion === "gini") {
            return createExplainBox([
                m("\\text{Gini}"),
                " mengukur peluang salah tebak acak: ",
                m(`\\text{Gini}(\\text{root}) = ${cTok("dt-tok-h", fmtFixed(gini.gini, 4))}`),
                ". Nilainya memuncak di ",
                m("0.5000"),
                " saat kondisi seimbang dan lebih cepat dihitung karena tanpa ",
                m("\\log_2"),
                "."
            ]);
        }
        return createExplainBox([
            "Karena kedua peluang di bawah ",
            m("1"),
            ", hasil ",
            m("\\log_2 p"),
            " selalu negatif, lalu tanda minus pada ",
            m("-p \\cdot \\log_2 p"),
            " membuat tiap suku bernilai positif sehingga ",
            m(`H(\\text{root}) = ${cTok("dt-tok-h", fmtFixed(ent.H, 4))}`),
            "."
        ]);
    }

    if (stepKey === "featureSplit") {
        const { ev, criterion } = ctx;
        if (!ev) return null;
        const metricSym = criterion === "gini" ? "\\text{Gini}" : "H";
        return createExplainBox([
            "Fitur ",
            m(`\\text{${ev.featureLabel}}`),
            " membagi ",
            m(String(ev.n)),
            " baris menjadi ",
            m(String(ev.branches.length)),
            " cabang dengan rata rata tertimbang ",
            m(`\\text{Weighted } ${metricSym} = ${cTok("dt-tok-w", fmtFixed(ev.weightedImpurity, 4))}`),
            ". Pembobotan ",
            m("\\frac{n_v}{n}"),
            " wajib dilakukan agar cabang kecil tidak mendominasi, sehingga tersisa ",
            m(`\\text{Gain} = ${cTok("dt-tok-gain", fmtFixed(ev.gain, 4))}`),
            "."
        ]);
    }

    if (stepKey === "ranking") {
        const { evalRes } = ctx;
        if (!evalRes || !evalRes.valid) return null;
        if (evalRes.isXorTie) {
            return createExplainBox([
                "Seluruh fitur memberi ",
                m(`\\text{Gain} = ${cTok("dt-tok-gain", "0.0000")}`),
                " meskipun ",
                m(`H(\\text{root}) = ${cTok("dt-tok-h", fmtFixed(evalRes.rootEntropy, 4))}`),
                ". Ini pola ",
                m("\\text{XOR}"),
                ": satu pertanyaan saja membagi ",
                m("1"),
                " pass dan ",
                m("1"),
                " fail sama rata, sehingga algoritma serakah tidak melihat keuntungan langsung."
            ]);
        }
        return createExplainBox([
            "Fitur pemenang adalah yang paling banyak menurunkan kebingungan, yaitu ",
            m(`\\text{${evalRes.winner.featureLabel}}`),
            " dengan nilai ",
            m(`\\text{Gain} = ${cTok("dt-tok-gain", fmtFixed(evalRes.winner.gain, 4))}`),
            ". Nilai ini dipilih menjadi pertanyaan pertama di puncak pohon."
        ]);
    }

    if (stepKey === "treeRecursion") {
        const { tree } = ctx;
        if (!tree || !tree.valid) return null;
        return createExplainBox([
            "Prosedur yang sama diulang pada setiap cabang dengan tabel lebih kecil dan tanpa mengulang fitur kategorikal di jalur yang sama, menghasilkan ",
            m(String(tree.nodeCount)),
            " total node, ",
            m(String(tree.leafCount)),
            " daun keputusan, kedalaman maksimum ",
            m(String(tree.maxDepthReached)),
            ", dan akurasi data latih ",
            m(`${fmtTrim(tree.trainAccuracy, 1)}\\%`),
            "."
        ]);
    }

    if (stepKey === "splitInfo") {
        const { evalRes } = ctx;
        if (!evalRes || !evalRes.valid) return null;
        return createExplainBox([
            "Berbeda dari ",
            m("H"),
            ", rumus ",
            m("\\text{SI} = -\\sum \\frac{n_v}{n} \\log_2 \\frac{n_v}{n}"),
            " hanya memakai ukuran cabang ",
            m("\\frac{n_v}{n}"),
            " tanpa menyentuh kolom target. Fitur yang memecah data menjadi banyak cabang kecil diberi penalti ",
            m("\\text{SI}"),
            " yang besar."
        ]);
    }

    if (stepKey === "gainRatio") {
        const { evalRes, includeStudentId } = ctx;
        if (!evalRes || !evalRes.valid) return null;
        if (includeStudentId && evalRes.c45RawWinner && evalRes.c45RawWinner.isSyntheticId) {
            const idEv = evalRes.c45RawWinner;
            return createExplainBox([
                "Walau ",
                m(`\\text{Gain}`),
                " raksasa (",
                m(cTok("dt-tok-gain", fmtFixed(idEv.gainEntropy, 4))),
                ") teredam oleh penalti ",
                m(`\\text{SI} = ${cTok("dt-tok-si", fmtFixed(idEv.splitInfo, 4))}`),
                ", rasio ",
                m(`\\text{GR} = ${cTok("dt-tok-gr", fmtFixed(idEv.gainRatio, 4))}`),
                " masih unggul tipis dari fitur nyata. Penjaga dua tahap atau pembuangan kolom identitas unik tetap dibutuhkan."
            ]);
        }
        return createExplainBox([
            "Dengan membagi ",
            m("\\text{GR} = \\frac{\\text{Gain}}{\\text{SI}}"),
            ", pemenang versi ",
            m("\\text{C}4.5"),
            " adalah ",
            m(`\\text{${evalRes.c45RealWinner.featureLabel}}`),
            " sebesar ",
            m(cTok("dt-tok-gr", fmtFixed(evalRes.c45RealWinner.gainRatio, 4))),
            ". Penjaga rata rata ",
            m("\\text{Gain}"),
            " melindungi agar split berpenyebut ",
            m("\\text{SI}"),
            " sangat kecil tidak menang semu."
        ]);
    }

    if (stepKey === "prePrune") {
        const { tree } = ctx;
        if (!tree || !tree.valid) return null;
        return createExplainBox([
            "Aturan penghentian dini membatasi pertumbuhan pohon menjadi ",
            m(String(tree.leafCount)),
            " daun dengan akurasi latih ",
            m(`${fmtTrim(tree.trainAccuracy, 1)}\\%`),
            ". Ini cepat dan satu lintasan, tetapi buta terhadap interaksi berantai seperti pada pola ",
            m("\\text{XOR}"),
            "."
        ]);
    }

    if (stepKey === "rep") {
        const { activeScenario } = ctx;
        if (!activeScenario) return null;
        return createExplainBox([
            "Pada tahap ",
            m(activeScenario.label),
            ", jumlah daun menjadi ",
            m(String(activeScenario.leafCount)),
            ": akurasi data latih berada di ",
            m(`${fmtTrim(activeScenario.trainAcc, 1)}\\%`),
            ", sedangkan akurasi data validasi mencapai ",
            m(`${fmtTrim(activeScenario.valAcc, 1)}\\%`),
            ". Akurasi latih turun memang disengaja demi kemampuan generalisasi."
        ]);
    }

    if (stepKey === "ccp") {
        const { firstCand } = ctx;
        if (!firstCand) return null;
        return createExplainBox([
            "Setiap error dihitung terhadap seluruh ",
            m(String(firstCand.totalTrainN)),
            " baris data latih, bukan ukuran cabang node. Pada contoh ",
            m(firstCand.pathLabel),
            ", ",
            m(`\\alpha = \\frac{${firstCand.misAsLeaf}/${firstCand.totalTrainN} - ${firstCand.misAsSubtree}/${firstCand.totalTrainN}}{${firstCand.leavesCount} - 1} = ${cTok("dt-tok-gain", fmtFixed(firstCand.alpha, 4))}`),
            ". Subtree dengan ",
            m("\\alpha"),
            " terkecil dipangkas terlebih dahulu."
        ]);
    }

    if (stepKey === "regParent") {
        const { parent } = ctx;
        if (!parent) return null;
        return createExplainBox([
            "Untuk target angka, ",
            m("H"),
            " diganti dengan rata rata node ",
            m(`\\bar{y} = ${cTok("dt-tok-pass", fmtFixed(parent.mean, 4))}`),
            " dan jumlah kuadrat error ",
            m(`\\text{SSE} = ${cTok("dt-tok-sse", fmtFixed(parent.sse, 4))}`),
            ". Pengkuadratan menjaga selisih positif dan negatif tidak saling meniadakan ke ",
            m("0"),
            "."
        ]);
    }

    if (stepKey === "regSplits") {
        const { regRes } = ctx;
        if (!regRes || !regRes.bestSplit) return null;
        const best = regRes.bestSplit;
        return createExplainBox([
            "Setiap titik tengah ",
            m("t"),
            " dievaluasi lalu kita menjumlahkan ",
            m(`\\text{SSE}_L + \\text{SSE}_R = ${cTok("dt-tok-sse", fmtFixed(best.sseAfter, 2))}`),
            " secara langsung tanpa bobot ",
            m("\\frac{n_v}{n}"),
            ", karena ",
            m("\\text{SSE}"),
            " sudah berupa total kuadrat error. Reduksi terbesar mencapai ",
            m(cTok("dt-tok-gain", fmtFixed(best.reduction, 4))),
            " pada ",
            m(`t = ${fmtTrim(best.t, 2)}`),
            "."
        ]);
    }

    if (stepKey === "regLevel2") {
        const { level2Left } = ctx;
        if (!level2Left || !level2Left.bestSplit) return null;
        return createExplainBox([
            "Cabang kiri direkursi ulang persis dengan prosedur sama: titik ",
            m(`t = ${fmtTrim(level2Left.bestSplit.t, 2)}`),
            " menurunkan ",
            m("\\text{SSE}"),
            " sebesar ",
            m(cTok("dt-tok-gain", fmtFixed(level2Left.bestSplit.reduction, 4))),
            ", namun menghasilkan daun berisi ",
            m("1"),
            " siswa yang rentan menghafal data."
        ]);
    }

    if (stepKey === "regExtrap") {
        const { queryX, pred, minX, maxX } = ctx;
        if (!pred) return null;
        return createExplainBox([
            "Untuk input ",
            m(`x = ${fmtTrim(queryX, 2)}`),
            " (di luar rentang latih ",
            m(`[${fmtTrim(minX, 2)}, ${fmtTrim(maxX, 2)}]`),
            "), daun tetap mengembalikan rata rata datar ",
            m(cTok("dt-tok-pass", fmtFixed(pred.prediction, 2))),
            " karena pohon regresi tidak pernah bisa mengekstrapolasi nilai baru."
        ]);
    }

    return null;
}
