import { m, cTok, createExplainBox } from "./math-calc-39-explain.js";
import { MAX_FIB_N, GOLDEN_RATIO, fmtRatio } from "./math-calc-42-engine.js";

function s1Tok(tex) {
    return cTok("lr-tok-w0", String(tex));
}

function s2Tok(tex) {
    return cTok("lr-tok-w1", String(tex));
}

function tmpTok(tex) {
    return cTok("lr-tok-err", String(tex));
}

function yTok(tex) {
    return cTok("lr-tok-y", String(tex));
}

export function buildFibWarnParts(res) {
    if (!res || res.code === "empty") {
        return ["Isi minimal ", m("1"), " baris masukan bilangan bulat ", m("N \\ge 2"), " pada tabel di atas."];
    }
    if (res.code === "not-int") {
        return ["Nilai masukan ", m("N"), " harus berupa bilangan bulat tanpa tanda desimal."];
    }
    if (res.code === "max") {
        return [
            "Nilai ",
            m(`N = ${res.n}`),
            " melebihi batas tampilan langkah ",
            m(`N \\le ${MAX_FIB_N}`),
            " agar tabel trace tetap ringan dibaca."
        ];
    }
    const nTex = res.n !== null && res.n !== undefined ? String(res.n) : "N";
    return [
        "Masukan ",
        m(`N = ${nTex}`),
        " belum memenuhi syarat soal ",
        m("N \\ge 2"),
        ". Masukkan ",
        m("N = 2"),
        " atau lebih besar agar dua suku awal (",
        m("0"),
        " dan ",
        m("1"),
        ") dapat ditampilkan."
    ];
}

export function buildFibTabulateExplain(cases, activeRes, activeIdx) {
    const validCases = cases.filter((c) => c.res && c.res.valid);
    if (validCases.length === 0) {
        return createExplainBox([
            "Masukkan bilangan bulat ",
            m(yTok("N \\ge 2")),
            " pada kolom masukan untuk melihat deret Fibonacci beserta bedah variabel program Go secara bertahap."
        ]);
    }
    const target = activeRes && activeRes.valid ? activeRes : validCases[0].res;
    const rowNo = activeIdx >= 0 ? activeIdx + 1 : 1;
    return createExplainBox([
        "Tabel menampung ",
        m(yTok(validCases.length)),
        " kasus uji valid dan menyorot baris ",
        m(String(rowNo)),
        " dengan ",
        m(yTok(`N = ${target.n}`)),
        ". Setiap mengetik angka pada baris terakhir, baris baru muncul otomatis; baris yang dikosongkan terhapus otomatis. Keluaran sementara baris aktif menghasilkan ",
        m(yTok(target.n)),
        " suku dari ",
        m("0"),
        " hingga ",
        m(yTok(target.lastTerm.toString())),
        "."
    ]);
}

export function buildFibExplainCard(stepKey, res, focusIter = 0) {
    if (!res || !res.valid) return null;
    const { n, rows, exitCheck, lastTerm, sumTotal, conditionChecks, lastRatio, lastRatioDiff } = res;
    const safeIter = Math.min(Math.max(0, focusIter), rows.length - 1);
    const row = rows[safeIter];

    if (stepKey === "init") {
        return createExplainBox([
            "Sebelum perulangan dimulai, program menyiapkan lima kotak memori: target ",
            m(yTok(`N = ${n}`)),
            ", suku siap cetak ",
            m(s1Tok("\\text{s1} = 0")),
            ", suku cadangan berikutnya ",
            m(s2Tok("\\text{s2} = 1")),
            ", pencacah putaran ",
            m("j = 0"),
            ", serta penyimpan sementara ",
            m(tmpTok("\\text{temp}")),
            ". Karena ",
            m(`0 < ${yTok(n)}`),
            " bernilai benar, eksekusi langsung masuk ke putaran pertama."
        ]);
    }

    if (stepKey === "trace") {
        const midIdx = Math.min(rows.length - 1, Math.floor(rows.length / 2));
        const midRow = rows[midIdx];
        return createExplainBox([
            "Pada setiap baris putaran, nilai ",
            m(s1Tok("\\text{s1}")),
            " dicetak terlebih dahulu baru variabel digeser. Misalnya di iterasi ",
            m(`j = ${midRow.j}`),
            ", program mencetak ",
            m(yTok(midRow.printed.toString())),
            ", menghitung ",
            m(`${tmpTok("\\text{temp}")} = ${s1Tok(midRow.s1Before)} + ${s2Tok(midRow.s2Before)} = ${tmpTok(midRow.temp)}`),
            ", lalu menaikkan pencacah ke ",
            m(`j = ${midRow.nextJ}`),
            ". Setelah putaran terakhir, pengujian ",
            m(`${exitCheck.j} < ${yTok(n)}`),
            " bernilai salah sehingga loop langsung berhenti."
        ]);
    }

    if (stepKey === "shift") {
        return createExplainBox([
            "Variabel ",
            m(tmpTok("\\text{temp}")),
            " wajib ada agar jumlah ",
            m(`${s1Tok("\\text{s1}")} + ${s2Tok("\\text{s2}")}`),
            " tidak hilang saat ",
            m(s1Tok("\\text{s1}")),
            " ditimpa oleh ",
            m(s2Tok("\\text{s2}")),
            ". Pada iterasi ",
            m(`j = ${row.j}`),
            ", program menjumlahkan ",
            m(`${s1Tok(row.s1Before)} + ${s2Tok(row.s2Before)} = ${tmpTok(row.temp)}`),
            " terlebih dahulu, lalu menggeser ",
            m(`${s1Tok("\\text{s1}")} \\leftarrow ${s2Tok(row.nextS1)}`),
            " dan mengisi ",
            m(`${s2Tok("\\text{s2}")} \\leftarrow ${tmpTok(row.nextS2)}`),
            "."
        ]);
    }

    if (stepKey === "recurrence") {
        if (lastRatio === null) {
            return createExplainBox([
                "Secara matematis, ",
                m(`${s1Tok("\\text{s1}")}`),
                " pada indeks ",
                m("j"),
                " tepat sama dengan suku rekurensi ",
                m("F_j"),
                " dengan nilai dasar ",
                m("F_0 = 0"),
                " dan ",
                m("F_1 = 1"),
                ". Tambahkan ",
                m("N \\ge 3"),
                " agar rumus penjumlahan ",
                m("F_j = F_{j-1} + F_{j-2}"),
                " dan rasio antar suku mulai muncul."
            ]);
        }
        return createExplainBox([
            "Secara matematis, nilai ",
            m(s1Tok("\\text{s1}")),
            " pada putaran berindeks ",
            m("j"),
            " sama persis dengan suku ",
            m("F_j = F_{j-1} + F_{j-2}"),
            " (berbasis ",
            m("F_0 = 0"),
            ", ",
            m("F_1 = 1"),
            "). Untuk ",
            m(yTok(`N = ${n}`)),
            ", rasio pasangan suku terakhir ",
            m(`F_{${n - 1}} / F_{${n - 2}} \\approx ${fmtRatio(lastRatio, 4)}`),
            " berselisih ",
            m(fmtRatio(lastRatioDiff, 4)),
            " terhadap rasio emas ",
            m(`\\varphi \\approx ${fmtRatio(GOLDEN_RATIO, 4)}`),
            "."
        ]);
    }

    if (stepKey === "output") {
        return createExplainBox([
            "Program mencetak seluruhnya ",
            m(yTok(n)),
            " bilangan berturut-turut mulai dari ",
            m("F_0 = 0"),
            " hingga ",
            m(`F_{${n - 1}} = ${yTok(lastTerm.toString())}`),
            " dengan total penjumlahan ",
            m(`\\sum F_j = ${yTok(sumTotal.toString())}`),
            ". Selama eksekusi berlangsung, syarat loop ",
            m("j < N"),
            " diuji ",
            m(String(conditionChecks)),
            " kali (",
            m(yTok(n)),
            " kali benar dan ",
            m("1"),
            " kali salah saat keluar), menyisakan nilai ",
            m(`F_{${n}} = ${s1Tok(exitCheck.s1Final.toString())}`),
            " di memori ",
            m(s1Tok("\\text{s1}")),
            "."
        ]);
    }

    return null;
}
