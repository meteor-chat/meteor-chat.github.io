import { makeEl, renderTex } from "./math-calc-39-cards.js";
import { m, cTok, appendMathParts } from "./math-calc-39-explain.js";

export const BASICS_CARDS_40 = [
    {
        id: "why-sigmoid",
        badge: "Langkah 1",
        title: "Kenapa tidak pakai garis lurus biasa?",
        body: [
            "Pada regresi linear, rumus ",
            m("y = w_0 + w_1 x"),
            " menghasilkan angka bebas (bisa negatif besar atau ratusan). Pada klasifikasi biner, target kita adalah peluang antara ",
            m("0"),
            " dan ",
            m("1"),
            ", sehingga skor linear ",
            m("z"),
            " harus diperas dengan fungsi sigmoid."
        ],
        formula: "\\htmlClass{lr-tok-y}{\\alpha(z)} = \\frac{1}{1 + e^{-z}}, \\quad z = \\htmlClass{lr-tok-w0}{w_0} + (\\htmlClass{lr-tok-w1}{w_1} \\cdot x)"
    },
    {
        id: "symbols",
        badge: "Langkah 2",
        title: "Kenalan dengan simbol satu per satu",
        body: [
            "Input ",
            m("x"),
            " adalah data fitur, ",
            m(cTok("lr-tok-w0", "w_0")),
            " adalah titik mulai (intercept), ",
            m(cTok("lr-tok-w1", "w_1")),
            " adalah kemiringan (slope), ",
            m("z"),
            " adalah skor mentah gabungan bobot dan input, sedangkan ",
            m("e \\approx 2.718"),
            " adalah konstanta Euler (tetap seperti ",
            m("\\pi \\approx 3.14"),
            ") yang menjaga output sigmoid selalu berada di rentang ",
            m("0"),
            " sampai ",
            m("1"),
            "."
        ],
        flow: ["x", "z = w_0 + w_1 x", "\\alpha(z) = \\frac{1}{1 + e^{-z}}", "\\text{peluang } (0..1)"]
    },
    {
        id: "why-zero",
        badge: "Langkah 3",
        title: "Kenapa di awal z = 0 dan peluang 50% untuk semua data?",
        body: [
            "Urutan operasinya adalah ",
            m("z = w_0 + (w_1 \\cdot x)"),
            ", bukan ",
            m("(w_0 + w_1) \\cdot x"),
            ". Saat awal model belum belajar (",
            m("w_0 = 0"),
            " dan ",
            m("w_1 = 0"),
            "), hasilnya selalu ",
            m("z = 0 + (0 \\cdot x) = 0"),
            ". Karena ",
            m("e^0 = 1"),
            ", sigmoid memberi ",
            m("\\frac{1}{1 + 1} = 0.5"),
            " seperti melempar koin netral sebelum belajar pola."
        ]
    },
    {
        id: "why-ln",
        badge: "Langkah 4",
        title: "Kenapa pakai ln dan apa itu Log Loss?",
        body: [
            "Log loss mengukur seberapa salah keyakinan model. Saat target ",
            m("y = 1"),
            ", penaltinya ",
            m("-\\ln(\\alpha(z))"),
            "; saat ",
            m("y = 0"),
            ", penaltinya ",
            m("-\\ln(1 - \\alpha(z))"),
            ". Fungsi ",
            m("\\ln"),
            " memberi hukuman sangat berat ketika model sangat yakin namun ternyata salah, sehingga tujuan belajar adalah menurunkan rata-rata loss mendekati ",
            m("0"),
            "."
        ],
        table: [
            ["1", "0", "0 (tepat)"],
            ["0.5", "-0.693", "0.693 (tebak acak)"],
            ["0.01", "-4.605", "4.605 (hukuman berat)"],
            ["0.001", "-6.908", "6.908 (sangat berat)"]
        ]
    },
    {
        id: "grad-bodmas",
        badge: "Langkah 5",
        title: "Gradien, tanda kurung BODMAS, dan Learning Rate",
        body: [
            "Gradien menunjukkan arah perbaikan bobot: ",
            m("g_{w_0} = \\alpha(z) - y"),
            " dan ",
            m("g_{w_1} = (\\alpha(z) - y) \\cdot x"),
            ". Hati-hati tanda kurung: hitung selisih ",
            m("(\\alpha(z) - y)"),
            " lebih dulu sebelum dikali ",
            m("x"),
            ". Setelah dirata-rata, bobot diperbarui memakai learning rate ",
            m("\\eta"),
            " lewat ",
            m("w_{\\text{baru}} = w_{\\text{lama}} - \\eta \\cdot g"),
            "."
        ]
    }
];

export function renderBasicsPanel40(container) {
    if (!container) return;
    container.textContent = "";

    const header = makeEl("div", "lr40-basics-header");
    const title = makeEl("div", "lr40-basics-heading");
    title.textContent = "Konsep Dasar Logistic Regression dari Nol";
    const sub = makeEl("div", "lr40-basics-sub");
    appendMathParts(sub, [
        "Ringkasan intuisi simbol ",
        m("x, w_0, w_1, z, e, \\ln"),
        " sebelum mulai menghitung manual."
    ]);
    header.append(title, sub);
    container.appendChild(header);

    const grid = makeEl("div", "lr40-basics-grid");
    BASICS_CARDS_40.forEach((item) => {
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
            ["\\alpha(z)", "\\ln(\\alpha(z))", "-\\ln(\\alpha(z))"].forEach((colTex) => {
                const th = makeEl("th");
                renderTex(colTex, th, false);
                hr.appendChild(th);
            });
            thead.appendChild(hr);
            const tbody = makeEl("tbody");
            item.table.forEach(([pVal, lnVal, penLabel]) => {
                const tr = makeEl("tr");
                const td1 = makeEl("td");
                renderTex(pVal, td1, false);
                const td2 = makeEl("td");
                renderTex(lnVal, td2, false);
                const td3 = makeEl("td");
                const numPart = penLabel.split(" ")[0];
                const notePart = penLabel.slice(numPart.length);
                appendMathParts(td3, [m(numPart), notePart]);
                tr.append(td1, td2, td3);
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
