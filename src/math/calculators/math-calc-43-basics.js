import { makeEl, renderTex } from "./math-calc-39-cards.js";
import { m, cTok, appendMathParts } from "./math-calc-39-explain.js";

export const BASICS_CARDS_43 = [
    {
        id: "why-tree",
        badge: "Langkah 1",
        title: "Kenapa pakai Decision Tree, bukan satu garis lurus?",
        body: [
            "Regresi logistik hanya menarik ",
            m("1"),
            " garis batas lurus. Decision Tree memecah ruang data memakai serangkaian pertanyaan bersarang berpotongan tegak lurus, sehingga bisa mengekspresikan aturan bersyarat seperti: kehadiran berpengaruh besar untuk GPA rendah, namun tidak untuk GPA tinggi."
        ],
        flow: ["\\text{Data }(n\\text{ baris})", "\\text{Pilih pertanyaan terbaik}", "\\text{Cabang demi cabang}", "\\text{Daun keputusan (PASS/FAIL)}"]
    },
    {
        id: "vocab-roles",
        badge: "Langkah 2",
        title: "Fitur vs Target & 6 Istilah Wajib",
        body: [
            "Bedakan peran kolom: ",
            m("\\text{Fitur}"),
            " adalah variabel informasi yang dipakai untuk bertanya (misal Tugas, Attendance, GPA), sedangkan ",
            m("\\text{Target}"),
            " adalah variabel prediksi yang mau ditebak (",
            m(cTok("dt-tok-pass", "\\text{pass}")),
            " atau ",
            m(cTok("dt-tok-fail", "\\text{fail}")),
            "). Setiap ",
            m("\\text{Node}"),
            " adalah kumpulan baris, ",
            m("\\text{Split}"),
            " adalah pertanyaan satu fitur, ",
            m("\\text{Branch}"),
            " adalah jawabannya, dan ",
            m("\\text{Leaf}"),
            " adalah daun prediksi tanpa pertanyaan lagi."
        ]
    },
    {
        id: "entropy-calc",
        badge: "Langkah 3",
        title: "Intuisi Entropy, Gini & Rumus Kalkulator Ujian",
        body: [
            m(cTok("dt-tok-h", "H")),
            " mengukur tingkat campur aduknya kelas dalam bit: murni bernilai ",
            m("0"),
            " (tanpa kalkulator!) dan seimbang sempurna (",
            m("50/50"),
            ") bernilai ",
            m("1"),
            ". Pada kalkulator biasa tanpa tombol ",
            m("\\log_2"),
            ", pakai konversi ",
            m("\\log_2(p) = \\frac{\\ln(p)}{0.6931}"),
            " dan jaga ketelitian ",
            m("4"),
            " angka desimal."
        ],
        formula: "\\htmlClass{dt-tok-h}{H(S)} = -\\sum p_i \\log_2 p_i, \\quad \\log_2(p) = \\frac{\\ln(p)}{0.6931}, \\quad \\text{Gini}(S) = 1 - \\sum p_i^2",
        table: [
            ["\\text{Murni }(2\\text{ pass}, 0\\text{ fail})", "1.0000", "0.0000", "0.0000"],
            ["\\text{Campur ringan }(6\\text{ pass}, 1\\text{ fail})", "0.8571", "0.5917", "0.2449"],
            ["\\text{Root Week 10 }(8\\text{ pass}, 6\\text{ fail})", "0.5714", "0.9853", "0.4898"],
            ["\\text{Koin seimbang }(2\\text{ pass}, 2\\text{ fail})", "0.5000", "1.0000", "0.5000"]
        ],
        tableHeaders: ["\\text{Isi Node}", "p(\\text{pass})", "H(S)", "\\text{Gini}(S)"]
    },
    {
        id: "three-free-checks",
        badge: "Langkah 4",
        title: "3 Cek Gratis Biar Tidak Salah Hitung Manual",
        body: [
            "Pertama, peluang di satu node wajib berjumlah ",
            m("\\sum p_i = 1"),
            ". Kedua, ukuran semua cabang wajib kembali ke induk (",
            m("\\sum n_v = n"),
            ") sehingga bobot ",
            m("\\sum \\frac{n_v}{n} = 1"),
            ". Ketiga, ",
            m(cTok("dt-tok-gain", "\\text{Gain}")),
            " tidak pernah negatif; jika hasilmu negatif, berarti kamu lupa mengalikan bobot ",
            m("\\frac{n_v}{n}"),
            " sebelum menjumlahkan entropy cabang!"
        ]
    },
    {
        id: "algorithms-map",
        badge: "Langkah 5",
        title: "ID3 vs C4.5 vs CART & Pruning",
        body: [
            "CBP 2 menggunakan ",
            m("\\text{ID3}"),
            " (Entropy + Gain) untuk hitungan tangan dan ",
            m("\\text{C4.5}"),
            " (",
            m("\\text{Gain Ratio} = \\frac{\\text{Gain}}{\\text{SI}}"),
            ") untuk meredam bias fitur bernilai banyak seperti student ID. ",
            m("\\text{CART}"),
            " memakai Gini atau ",
            m("\\text{SSE}"),
            " tak terbobot untuk regresi. Agar pohon tidak menghafal data (overfitting), lakukan pemangkasan berbasis set validasi (",
            m("\\text{REP}"),
            ") atau ",
            m("\\text{CCP } (\\alpha)"),
            "."
        ]
    },
    {
        id: "cbp2-pitfalls",
        badge: "Langkah 6",
        title: "6 Jebakan Pemotong Nilai di CBP 2 & Batas Pohon",
        body: [
            "Waspadai: (1) pembulatan kurang dari ",
            m("4"),
            " desimal (misal ",
            m("0.6"),
            " alih-alih ",
            m("0.6667"),
            "), (2) tertukar baris ",
            m("\\text{pass}"),
            " dan ",
            m("\\text{fail}"),
            ", (3) menghitung entropy untuk node murni, (4) memakai label kelas di rumus ",
            m("\\text{Split Info}"),
            ", (5) memboboti ",
            m("\\text{SSE}_L + \\text{SSE}_R"),
            " dengan ",
            m("\\frac{n_v}{n}"),
            ", dan (6) membagi error ",
            m("\\text{CCP}"),
            " dengan ukuran node bukan total data latih ",
            m("N"),
            "."
        ]
    }
];

export function renderBasicsPanel43(container) {
    if (!container) return;
    container.textContent = "";

    const header = makeEl("div", "lr40-basics-header");
    const title = makeEl("div", "lr40-basics-heading");
    title.textContent = "Konsep Dasar Decision Tree dari Nol (Materi CAK3DAB3 Week 10 & 11)";
    const sub = makeEl("div", "lr40-basics-sub");
    appendMathParts(sub, [
        "Panduan langkah mikro untuk memahami ",
        m("H(S), \\text{Gini}, \\text{Gain}, \\text{SI}, \\text{GR}, \\text{Pruning}"),
        " dan ",
        m("\\text{Regression SSE}"),
        " sebelum ujian CBP 2."
    ]);
    header.append(title, sub);
    container.appendChild(header);

    const grid = makeEl("div", "lr40-basics-grid");
    BASICS_CARDS_43.forEach((item) => {
        const card = makeEl("article", "lr40-basics-card");
        const top = makeEl("div", "lr40-basics-top");
        const badge = makeEl("span", "lr40-basics-badge");
        badge.textContent = item.badge;
        const h = makeEl("h3", "lr40-basics-title");
        h.textContent = item.title;
        top.append(badge, h);

        const p = makeEl("p", "lr40-basics-body");
        appendMathParts(p, item.body, "lr-math-inline lr-explain-math");
        card.append(top, p);

        if (item.formula) {
            const eq = makeEl("div", "lr40-basics-eq");
            renderTex(item.formula, eq, false);
            card.appendChild(eq);
        }

        if (item.flow) {
            const flow = makeEl("div", "lr40-basics-flow");
            item.flow.forEach((stepTex, idx) => {
                const chip = makeEl("span", "lr40-flow-chip");
                renderTex(stepTex, chip, false);
                flow.appendChild(chip);
                if (idx < item.flow.length - 1) {
                    const arr = makeEl("span", "lr40-flow-arr");
                    renderTex("\\rightarrow", arr, false);
                    flow.appendChild(arr);
                }
            });
            card.appendChild(flow);
        }

        if (item.table) {
            const wrap = makeEl("div", "lr-table-scroll");
            const table = makeEl("table", "lr-sheet-table lr40-mini-table");
            const thead = makeEl("thead");
            const hr = makeEl("tr");
            (item.tableHeaders || []).forEach((colTex) => {
                const th = makeEl("th");
                renderTex(colTex, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tbody = makeEl("tbody");
            item.table.forEach((rowCells) => {
                const tr = makeEl("tr");
                rowCells.forEach((cellTex) => {
                    const td = makeEl("td");
                    renderTex(cellTex, td, false);
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
            table.append(thead, tbody);
            wrap.appendChild(table);
            card.appendChild(wrap);
        }

        grid.appendChild(card);
    });

    container.appendChild(grid);
}
