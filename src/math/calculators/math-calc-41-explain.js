import { fmtNum } from "./math-calc-39-engine.js";
import { m, cTok, createExplainBox } from "./math-calc-39-explain.js";
import { KJ_PER_EV } from "./math-calc-41-engine.js";

function symTex(el) {
    return `\\mathrm{${el.sym}}`;
}

function radiusModeName(mode) {
    if (mode === "cov") return "kovalen";
    if (mode === "vdw") return "van der Waals";
    return "terkalkulasi";
}

export function buildPeriodicOverviewExplain(cmp, viewMode) {
    const { elA, elB, radiusMode } = cmp;
    let lensParts = [
        "Warna tabel saat ini mengelompokkan blok orbital ",
        m("s"),
        ", ",
        m("p"),
        ", ",
        m("d"),
        ", dan ",
        m("f"),
        " yang menjadi akar perubahan sifat periodik. "
    ];
    if (viewMode === "category") {
        lensParts = [
            "Warna tabel saat ini memisahkan famili kimia mulai dari logam alkali hingga gas mulia di golongan ",
            m("18"),
            ". "
        ];
    } else if (viewMode === "radius") {
        lensParts = [
            "Mode heatmap jari-jari ",
            radiusModeName(radiusMode),
            " menampilkan lingkaran proporsional: makin ke kiri dan ke bawah, jari-jari ",
            m(cTok("lr-tok-y", "r")),
            " makin besar. "
        ];
    } else if (viewMode === "en") {
        lensParts = [
            "Mode heatmap keelektronegatifan menyorot kekuatan tarik elektron ",
            m(cTok("lr-tok-w1", "\\chi")),
            " yang memuncak di ",
            m("\\mathrm{F}"),
            " (",
            m(cTok("lr-tok-w1", "3.98")),
            "), sedangkan gas mulia ringan tampil gelap karena kulit valensinya sudah penuh. "
        ];
    } else if (viewMode === "ie") {
        lensParts = [
            "Mode heatmap energi ionisasi ",
            m(cTok("lr-tok-w0", "\\text{IE}_1")),
            " menunjukkan makin ke kanan dan ke atas, elektron makin sulit dilepas hingga puncak di ",
            m("\\mathrm{He}"),
            " (",
            m(cTok("lr-tok-w0", "2372.3\\;\\text{kJ/mol}")),
            "). "
        ];
    } else if (viewMode === "zeff") {
        lensParts = [
            "Mode heatmap muatan inti efektif ",
            m(cTok("lr-tok-err", "Z_{\\text{eff}}")),
            " memperlihatkan lonjakan tarikan inti bersih dari kiri ke kanan dalam satu periode. "
        ];
    }
    return createExplainBox([
        ...lensParts,
        "Pasangan aktif saat ini membandingkan ",
        m(symTex(elA)),
        " (periode ",
        m(String(elA.period)),
        ") dengan ",
        m(symTex(elB)),
        " (periode ",
        m(String(elB.period)),
        "). Klik dua unsur mana saja di tabel untuk memperbarui seluruh perhitungan di bawah."
    ]);
}

export function buildPeriodicStepExplain(stepKey, cmp) {
    const { elA, elB, cfgA, cfgB, slaterA, slaterB, rA, rB, ratioR, bond, ieA, ieB, ieUnit, radiusMode, anomaly } = cmp;
    const sA = symTex(elA);
    const sB = symTex(elB);

    if (stepKey === "config") {
        if (elA.z === elB.z) {
            return createExplainBox([
                "Kedua slot memilih unsur yang sama yaitu ",
                m(sA),
                " dengan ",
                m(String(cfgA.shellCount)),
                " kulit elektron dan ",
                m(String(cfgA.valenceCount)),
                " elektron di kulit terluar. Pilih unsur kedua yang berbeda untuk melihat perbedaan trennya."
            ]);
        }
        const relationParts = elA.period === elB.period
            ? [
                "Keduanya berada pada periode sama (",
                m(`n = ${elA.period}`),
                "), sehingga jumlah lapisan kulitnya sama dan perbedaan sifatnya ditentukan oleh pertambahan proton inti."
            ]
            : elA.group !== null && elA.group === elB.group
                ? [
                    "Keduanya berada pada golongan sama (",
                    m(String(elA.group)),
                    "), sehingga elektron valensinya mirip tetapi ",
                    m(cfgA.shellCount > cfgB.shellCount ? sA : sB),
                    " memiliki lapisan kulit lebih banyak seperti bawang yang lebih tebal."
                ]
                : [
                    m(sA),
                    " menempati ",
                    m(String(cfgA.shellCount)),
                    " kulit elektron sedangkan ",
                    m(sB),
                    " menempati ",
                    m(String(cfgB.shellCount)),
                    " kulit elektron, sehingga ukuran kulit dan tarikan intinya sama-sama berubah."
                ];
        return createExplainBox([
            "Konfigurasi elektron menentukan jumlah lapisan kulit (",
            m("n"),
            ") dan blok orbital (",
            m(elA.block),
            " vs ",
            m(elB.block),
            "). ",
            ...relationParts
        ]);
    }

    if (stepKey === "zeff") {
        const zA = cTok("lr-tok-err", fmtNum(slaterA.zeff, 2));
        const zB = cTok("lr-tok-err", fmtNum(slaterB.zeff, 2));
        const stronger = slaterA.zeff > slaterB.zeff + 1e-6
            ? [m(sA), " menarik elektron valensi lebih kuat (", m(zA), " vs ", m(zB), ")"]
            : slaterB.zeff > slaterA.zeff + 1e-6
                ? [m(sB), " menarik elektron valensi lebih kuat (", m(zB), " vs ", m(zA), ")"]
                : ["keduanya merasakan tarikan inti efektif yang sama besar (", m(zA), ")"];
        return createExplainBox([
            "Elektron di kulit dalam bertindak seperti tirai perisai (",
            m("S"),
            ") yang meredam tarikan proton inti (",
            m("Z"),
            "). Menurut aturan Slater, ",
            ...stronger,
            ", sehingga elektron terluar ditarik lebih rapat menuju inti."
        ]);
    }

    if (stepKey === "radius") {
        if (rA === null || rB === null) {
            return createExplainBox([
                "Pada mode jari-jari ",
                radiusModeName(radiusMode),
                ", salah satu unsur belum memiliki data terukur sehingga selisih ",
                m("\\Delta r"),
                " belum dapat dihitung. Coba ganti mode jari-jari ke kovalen atau van der Waals di toolbar atas."
            ]);
        }
        const rATok = cTok("lr-tok-y", `${fmtNum(rA, 1)}\\;\\text{pm}`);
        const rBTok = cTok("lr-tok-y", `${fmtNum(rB, 1)}\\;\\text{pm}`);
        const vdwNote = radiusMode === "vdw" && (elA.category === "noble" || elB.category === "noble")
            ? [" Catatan: pada mode van der Waals, gas mulia tampak sedikit lebih besar karena diukur dari jarak kontak antarmolekul non-ikatan."]
            : [];
        if (Math.abs(rA - rB) < 1e-6) {
            return createExplainBox([
                "Jari-jari ",
                radiusModeName(radiusMode),
                " ",
                m(sA),
                " dan ",
                m(sB),
                " bernilai sama yaitu ",
                m(rATok),
                ".",
                ...vdwNote
            ]);
        }
        const bigger = rA > rB ? elA : elB;
        const smaller = rA > rB ? elB : elA;
        const mult = rA > rB ? ratioR : 1 / ratioR;
        const reasonParts = bigger.period > smaller.period
            ? [
                "penambahan kulit elektron (",
                m(`n = ${bigger.period}`),
                " dibanding ",
                m(`n = ${smaller.period}`),
                ") membuat awan elektron mengembang jauh lebih lebar"
            ]
            : [
                "muatan inti efektif ",
                m(symTex(smaller)),
                " lebih besar sehingga menarik kulit terluarnya lebih rapat ke pusat"
            ];
        return createExplainBox([
            "Ukuran ",
            m(symTex(bigger)),
            " sekitar ",
            m(`${fmtNum(mult, 2)}\\times`),
            " lebih besar daripada ",
            m(symTex(smaller)),
            " (",
            m(rATok),
            " vs ",
            m(rBTok),
            "). Penyebab utamanya: ",
            ...reasonParts,
            ".",
            ...vdwNote
        ]);
    }

    if (stepKey === "electronegativity") {
        if (bond.type === "noble") {
            const nobleEl = elA.en === null ? elA : elB;
            return createExplainBox([
                m(symTex(nobleEl)),
                " tidak memiliki nilai keelektronegatifan skala Pauling karena kulit valensinya sudah stabil atau sangat jarang membentuk ikatan kimia, sehingga selisih ",
                m("\\Delta\\chi"),
                " dibiarkan tak terdefinisi (bukan ",
                m("0"),
                ")."
            ]);
        }
        const dEnTok = cTok("lr-tok-w1", fmtNum(bond.deltaEn, 2));
        const pctTok = cTok("lr-tok-w1", `${fmtNum(bond.ionicPct, 1)}\\%`);
        const ruleParts = bond.type === "ionic"
            ? [
                "Karena ",
                m("\\Delta\\chi \\ge 1.7"),
                ", tarikan elektron sangat timpang sehingga elektron berpindah membentuk ikatan ionik (estimasi karakter ionik ",
                m(pctTok),
                ")."
            ]
            : bond.type === "polar"
                ? [
                    "Karena ",
                    m("0.4 \\le \\Delta\\chi < 1.7"),
                    ", pasangan elektron dipakai bersama tetapi lebih condong ke unsur ber-",
                    m("\\chi"),
                    " lebih tinggi (ikatan kovalen polar, karakter ionik sekitar ",
                    m(pctTok),
                    ")."
                ]
                : [
                    "Karena ",
                    m("\\Delta\\chi < 0.4"),
                    ", tarik-menarik elektron hampir seimbang sehingga ikatannya kovalen nonpolar (karakter ionik hanya ",
                    m(pctTok),
                    ")."
                ];
        const puller = elA.en > elB.en + 1e-6 ? elA : elB.en > elA.en + 1e-6 ? elB : null;
        const pullParts = puller
            ? [m(symTex(puller)), " menarik elektron ikatan lebih kuat dengan selisih ", m(`\\Delta\\chi = ${dEnTok}`), ". "]
            : ["Keduanya menarik elektron sama kuat (", m(`\\Delta\\chi = ${dEnTok}`), "). "];
        return createExplainBox([...pullParts, ...ruleParts]);
    }

    if (stepKey === "ionization") {
        if (ieA === null || ieB === null) {
            return createExplainBox([
                "Energi ionisasi pertama ",
                m("\\text{IE}_1"),
                " untuk salah satu unsur superberat belum terukur secara eksperimental. Bandingkan unsur pada periode ",
                m("1"),
                " hingga ",
                m("6"),
                " untuk melihat kurva energi ionisasi lengkap."
            ]);
        }
        const unitTex = ieUnit === "ev" ? "\\text{eV}" : "\\text{kJ/mol}";
        const ieATok = cTok("lr-tok-w0", `${fmtNum(ieA, 1)}\\;${unitTex}`);
        const ieBTok = cTok("lr-tok-w0", `${fmtNum(ieB, 1)}\\;${unitTex}`);
        const anomalyParts = anomaly
            ? anomaly.kind === "half-p"
                ? [
                    " Terdeteksi anomali periode: ",
                    m(symTex(anomaly.low)),
                    " memiliki ",
                    m("\\text{IE}_1"),
                    " lebih tinggi dari ",
                    m(symTex(anomaly.high)),
                    " karena konfigurasi setengah penuh ",
                    m(anomaly.subshellTex),
                    " lebih stabil dan terhindar dari tolakan elektron berpasangan."
                ]
                : anomaly.kind === "filled-s"
                    ? [
                        " Terdeteksi anomali periode: ",
                        m(symTex(anomaly.low)),
                        " lebih sulit diionisasi daripada ",
                        m(symTex(anomaly.high)),
                        " karena subkulit ",
                        m(anomaly.subshellTex),
                        " terisi penuh lebih stabil dibanding elektron pertama di orbital ",
                        m("p"),
                        "."
                    ]
                    : []
            : [];
        const harder = ieA > ieB + 1e-6 ? elA : ieB > ieA + 1e-6 ? elB : null;
        const mainParts = harder
            ? [
                "Melepas satu elektron dari ",
                m(symTex(harder)),
                " membutuhkan energi lebih besar (",
                m(ieATok),
                " vs ",
                m(ieBTok),
                ") karena elektron valensinya terikat lebih erat ke inti. Konversi antar satuan memakai faktor ",
                m(`1\\;\\text{eV} \\approx ${fmtNum(KJ_PER_EV, 3)}\\;\\text{kJ/mol}`),
                "."
            ]
            : [
                "Keduanya membutuhkan energi ionisasi pertama yang sama sebesar ",
                m(ieATok),
                " (faktor konversi ",
                m(`1\\;\\text{eV} \\approx ${fmtNum(KJ_PER_EV, 3)}\\;\\text{kJ/mol}`),
                ")."
            ];
        return createExplainBox([...mainParts, ...anomalyParts]);
    }

    return null;
}
