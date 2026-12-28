import { fmtFixed } from "./math-calc-43-engine.js";
import { createMonographNote, m } from "./math-calc-39-explain.js?v=71";

export function buildDtExplainCard(stepKey, ctx = {}) {
    if (stepKey === "tabulate") {
        const n = ctx.n || 0;
        if (n < 2) {
            return createMonographNote([
                ["Bagian tabulate berfungsi untuk menampung baris fitur dan kolom target sebelum pohon keputusan mulai dihitung."],
                ["Isi minimal ", m("2"), " baris data yang lengkap agar entropi node induk dan perolehan gain tiap fitur bisa dibandingkan."]
            ]);
        }
        return createMonographNote([
            [
                "Tabel ini menampung ",
                m(String(n)),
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
        return createMonographNote([
            [
                "Sebelum memilih pertanyaan pertama, hitung dulu proporsi tiap kelas di node induk untuk melihat komposisi awalnya."
            ],
            [
                "Dari total ",
                m(String(ent.n)),
                " baris, peluangnya menjadi ",
                m(`p(\\text{pass}) = \\frac{${ent.pass}}{${ent.n}} = ${fmtFixed(ent.pPass, 3)}`),
                " dan ",
                m(`p(\\text{fail}) = \\frac{${ent.fail}}{${ent.n}} = ${fmtFixed(ent.pFail, 3)}`),
                "."
            ],
            [
                "Total kedua peluang wajib pas di angka ",
                m(`${fmtFixed(ent.sumP, 3)} = 1`),
                " sebagai pengecekan cepat bahwa semua baris sudah terhitung."
            ]
        ]);
    }

    if (stepKey === "rootImpurity") {
        const { ent } = ctx;
        if (!ent) return null;
        if (ent.isPure) {
            return createMonographNote([
                [
                    "Semua ",
                    m(String(ent.n)),
                    " baris memiliki target yang sama persis, makanya node induk ini sudah murni tanpa perlu dipecah lagi."
                ],
                [
                    "Nilai ketidakmurniannya langsung jatuh ke ",
                    m(`H(\\text{root}) = ${"0.000"}`),
                    " tanpa perlu menghitung logaritma."
                ]
            ]);
        }
        return createMonographNote([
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
                m(`H(\\text{root}) = ${fmtFixed(ent.H, 3)}`),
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
                m(`H = ${fmtFixed(bestBranch.entropy, 3)}`),
                "), sedangkan bobot ",
                m("\\frac{n_v}{n}"),
                " memastikan cabang kecil tidak mendominasi rata-ratanya."
            ]
            : [
                "Pembobotan ",
                m("\\frac{n_v}{n}"),
                " wajib digunakan agar cabang berjumlah data sedikit tidak menipu rata-rata ",
                m(`\\text{Weighted } H = ${fmtFixed(ev.weightedEntropy, 3)}`),
                "."
            ];
        return createMonographNote([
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
                m(`\\text{Gain} = ${fmtFixed(ev.gainEntropy, 3)}`),
                " untuk fitur ini."
            ]
        ]);
    }

    if (stepKey === "ranking") {
        const { evalRes } = ctx;
        if (!evalRes || !evalRes.valid) return null;
        if (evalRes.isXorTie) {
            return createMonographNote([
                [
                    "Semua fitur hanya menghasilkan ",
                    m(`\\text{Gain} = ${"0.000"}`),
                    " meskipun kebingungan awal di node induk cukup besar (",
                    m(`H(\\text{root}) = ${fmtFixed(evalRes.rootEntropy, 3)}`),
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
                m(`\\text{Gain} = ${fmtFixed(runner.gainEntropy, 3)}`),
                ") dengan selisih ",
                m(fmtFixed(gap, 3)),
                "."
            ]
            : [
                "Fitur ini menjadi satu-satunya kandidat split di tabel."
            ];
        return createMonographNote([
            [
                "Algoritma memilih fitur dengan ",
                m("\\text{Gain}"),
                " terbesar karena paling cepat menurunkan kebingungan menuju daun murni."
            ],
            [
                "Pada tabel ini pemenangnya adalah ",
                m(`\\text{${evalRes.winner.featureLabel}}`),
                " dengan ",
                m(`\\text{Gain} = ${fmtFixed(evalRes.winner.gainEntropy, 3)}`),
                ", makanya dijadikan pertanyaan pertama di puncak pohon."
            ],
            runnerBullet
        ]);
    }

    if (stepKey === "tree") {
        const { tree } = ctx;
        if (!tree || !tree.valid) return null;
        return createMonographNote([
            [
                tree.root.isLeaf ? "Node induk langsung menjadi daun dengan tebakan " : "Pertanyaan pertama di puncak pohon adalah ",
                m(`\\text{${tree.root.isLeaf ? tree.root.prediction : tree.root.splitFeatureLabel}}`),
                "."
            ],
            ["Jumlah daun pohon ini ", m(String(tree.leafCount)), ", tiap daun memberi satu tebakan."]
        ]);
    }

    return null;
}
