import { fmtFixed, fmtTrim } from "./math-calc-43-engine.js";
import { createBulletExplainBox, m, cTok } from "./math-calc-39-explain.js?v=52";

export function buildDtExplainCard(stepKey, ctx = {}) {
    if (stepKey === "tabulate") {
        const n = ctx.n || 0;
        if (n < 2) {
            return createBulletExplainBox([
                ["Bagian tabulate berfungsi untuk menampung baris fitur dan kolom target sebelum pohon keputusan mulai dihitung."],
                ["Isi minimal ", m("2"), " baris data yang lengkap agar entropi node induk dan perolehan gain tiap fitur bisa dibandingkan."]
            ]);
        }
        return createBulletExplainBox([
            [
                "Tabel ini menampung ",
                m(cTok("dt-tok-pass", String(n))),
                " baris data lengkap dengan kolom fitur sebagai bahan pertanyaan di tiap cabang."
            ],
            [
                "Kolom target berisi label ",
                m("\\text{pass}"),
                " atau ",
                m("\\text{fail}"),
                " yang menjadi kelas hasil tebakan pohon keputusan."
            ],
            [
                "Tugas algoritma adalah memilih urutan pertanyaan paling bersih supaya setiap cabang cepat mengerucut ke satu kelas."
            ]
        ]);
    }

    if (stepKey === "rootProb") {
        const { ent } = ctx;
        if (!ent) return null;
        return createBulletExplainBox([
            [
                "Sebelum memilih pertanyaan pertama, hitung dulu proporsi tiap kelas di node induk untuk melihat komposisi awalnya."
            ],
            [
                "Dari total ",
                m(String(ent.n)),
                " baris, peluangnya menjadi ",
                m(`p(\\text{pass}) = \\frac{${ent.pass}}{${ent.n}} = ${cTok("dt-tok-pass", fmtFixed(ent.pPass, 4))}`),
                " dan ",
                m(`p(\\text{fail}) = \\frac{${ent.fail}}{${ent.n}} = ${cTok("dt-tok-fail", fmtFixed(ent.pFail, 4))}`),
                "."
            ],
            [
                "Total kedua peluang wajib pas di angka ",
                m(`${fmtFixed(ent.sumP, 4)} = 1`),
                " sebagai pengecekan cepat bahwa semua baris sudah terhitung."
            ]
        ]);
    }

    if (stepKey === "rootImpurity") {
        const { ent } = ctx;
        if (!ent) return null;
        if (ent.isPure) {
            return createBulletExplainBox([
                [
                    "Semua ",
                    m(String(ent.n)),
                    " baris memiliki target yang sama persis, makanya node induk ini sudah murni tanpa perlu dipecah lagi."
                ],
                [
                    "Nilai ketidakmurniannya langsung jatuh ke ",
                    m(`H(\\text{root}) = ${cTok("dt-tok-h", "0.0000")}`),
                    " tanpa perlu menghitung logaritma."
                ]
            ]);
        }
        return createBulletExplainBox([
            [
                "Entropi ",
                m("H"),
                " berfungsi untuk mengukur seberapa campur aduk isi node induk sebelum dipecah menjadi cabang."
            ],
            [
                "Karena peluang di bawah ",
                m("1"),
                " membuat ",
                m("\\log_2 p"),
                " bernilai minus, tanda negatif di ",
                m("-p \\cdot \\log_2 p"),
                " membalik setiap suku menjadi positif."
            ],
            [
                "Penjumlahan semua sukunya menghasilkan ",
                m(`H(\\text{root}) = ${cTok("dt-tok-h", fmtFixed(ent.H, 4))}`),
                ", inilah angka kebingungan awal yang mau diturunkan tiap pertanyaan."
            ]
        ]);
    }

    if (stepKey === "featureSplit") {
        const { ev } = ctx;
        if (!ev) return null;
        const bestBranch = ev.branches.reduce((b, br) => (br.entropy < b.entropy ? br : b), ev.branches[0]);
        const pureCount = ev.branches.filter((b) => b.ent.isPure).length;
        const pureBullet = pureCount > 0
            ? [
                "Ada ",
                m(String(pureCount)),
                " cabang yang langsung murni (contohnya ",
                m(`\\text{${bestBranch.value}}`),
                " dengan ",
                m(`H = ${fmtFixed(bestBranch.entropy, 4)}`),
                "), sedangkan bobot ",
                m("\\frac{n_v}{n}"),
                " memastikan cabang kecil tidak mendominasi rata-ratanya."
            ]
            : [
                "Pembobotan ",
                m("\\frac{n_v}{n}"),
                " wajib digunakan agar cabang berjumlah data sedikit tidak menipu rata-rata ",
                m(`\\text{Weighted } H = ${cTok("dt-tok-w", fmtFixed(ev.weightedEntropy, 4))}`),
                "."
            ];
        return createBulletExplainBox([
            [
                "Fitur ",
                m(`\\text{${ev.featureLabel}}`),
                " membagi ",
                m(String(ev.n)),
                " baris data ke dalam ",
                m(String(ev.branches.length)),
                " cabang sesuai nilai kategori tiap baris."
            ],
            pureBullet,
            [
                "Mengurangi entropi awal dengan rata-rata tertimbang tersebut menyisakan ",
                m(`\\text{Gain} = ${cTok("dt-tok-gain", fmtFixed(ev.gainEntropy, 4))}`),
                " untuk fitur ini."
            ]
        ]);
    }

    if (stepKey === "ranking") {
        const { evalRes } = ctx;
        if (!evalRes || !evalRes.valid) return null;
        if (evalRes.isXorTie) {
            return createBulletExplainBox([
                [
                    "Semua fitur hanya menghasilkan ",
                    m(`\\text{Gain} = ${cTok("dt-tok-gain", "0.0000")}`),
                    " meskipun kebingungan awal di node induk cukup besar (",
                    m(`H(\\text{root}) = ${cTok("dt-tok-h", fmtFixed(evalRes.rootEntropy, 4))}`),
                    ")."
                ],
                [
                    "Pola ini mirip gerbang ",
                    m("\\text{XOR}"),
                    ": setiap cabang tunggal membagi label ",
                    m("1"),
                    " banding ",
                    m("1"),
                    ", sehingga pemilihan satu fitur di awal belum memberi keuntungan langsung."
                ]
            ]);
        }
        const sorted = evalRes.features.slice().sort((a, b) => b.gainEntropy - a.gainEntropy);
        const runner = sorted[1];
        const gap = runner ? evalRes.winner.gainEntropy - runner.gainEntropy : evalRes.winner.gainEntropy;
        const runnerBullet = runner
            ? [
                "Angka itu mengungguli kandidat berikutnya yaitu ",
                m(`\\text{${runner.featureLabel}}`),
                " (",
                m(`\\text{Gain} = ${fmtFixed(runner.gainEntropy, 4)}`),
                ") dengan selisih ",
                m(fmtFixed(gap, 4)),
                "."
            ]
            : [
                "Fitur ini menjadi satu-satunya kandidat split di tabel."
            ];
        return createBulletExplainBox([
            [
                "Algoritma memilih fitur dengan ",
                m("\\text{Gain}"),
                " terbesar karena paling cepat menurunkan kebingungan menuju daun murni."
            ],
            [
                "Pada tabel ini pemenangnya adalah ",
                m(`\\text{${evalRes.winner.featureLabel}}`),
                " dengan ",
                m(`\\text{Gain} = ${cTok("dt-tok-gain", fmtFixed(evalRes.winner.gainEntropy, 4))}`),
                ", makanya dijadikan pertanyaan pertama di puncak pohon."
            ],
            runnerBullet
        ]);
    }

    if (stepKey === "treeRecursion") {
        const { tree } = ctx;
        if (!tree || !tree.valid) return null;
        return createBulletExplainBox([
            [
                "Langkah pemilihan fitur yang sama diulang ke tiap cabang yang belum murni tanpa mengulang fitur yang sudah digunakan di jalur atasnya."
            ],
            [
                "Hasil rekursinya membentuk ",
                m(String(tree.nodeCount)),
                " total node, ",
                m(String(tree.leafCount)),
                " daun keputusan, kedalaman maksimum ",
                m(String(tree.maxDepthReached)),
                ", dan proporsi tebakan benar sebesar ",
                m(`${fmtTrim(tree.trainAccuracy, 1)}\\%`),
                "."
            ],
            [
                "Kalau kita ubah isi tabel atau pilih node pada diagram maupun prediktor di atas, jalur keputusan dan aturannya ikut diperbarui otomatis."
            ]
        ]);
    }

    return null;
}
