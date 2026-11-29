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
            " agar diagram alur tetap ringan dibaca."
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
            " pada kolom masukan untuk melihat alur diagram variabel program Go secara lengkap."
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
        ". Mengetik pada baris terakhir otomatis menambah baris baru; mengosongkan baris menghapusnya otomatis. Baris aktif mencetak ",
        m(yTok(target.n)),
        " suku dari ",
        m("0"),
        " hingga ",
        m(yTok(target.lastTerm.toString())),
        "."
    ]);
}

export function buildFibExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const { n, rows, exitCheck, lastTerm, sumTotal, conditionChecks, lastRatio } = res;
    const first = rows[0];
    const last = rows[rows.length - 1];

    if (stepKey === "flow") {
        return createExplainBox([
            "Diagram membedah seluruh ",
            m(yTok(n)),
            " putaran loop mulai kondisi awal ",
            m(`${s1Tok("\\text{s1} = 0")},\\; ${s2Tok("\\text{s2} = 1")},\\; j = 0`),
            ". Pada iterasi ",
            m("1"),
            ", ",
            m(s1Tok(first.s1Before)),
            " dan ",
            m(s2Tok(first.s2Before)),
            " digabung ke simpul ",
            m(tmpTok(`${first.s1Before} + ${first.s2Before} = ${first.temp}`)),
            ", lalu ",
            m(`${s1Tok("\\text{s1}")} \\leftarrow ${s2Tok(first.nextS1)}`),
            " dan ",
            m(`${s2Tok("\\text{s2}")} \\leftarrow ${tmpTok(first.nextS2)}`),
            " sambil pencacah naik ",
            m(`j = ${first.j} \\rightarrow ${first.nextJ}`),
            ". Di akhir iterasi ",
            m(yTok(n)),
            ", nilai ",
            m(`${s1Tok("\\text{s1}_{\\text{baru}}")} = ${s1Tok(last.nextS1)}`),
            " memicu ",
            m(`${exitCheck.j} < ${yTok(n)}`),
            " bernilai salah."
        ]);
    }

    if (stepKey === "output") {
        const ratioPart = lastRatio === null
            ? [", menggunakan dua suku awal ", m("F_0 = 0"), " dan ", m("F_1 = 1"), "."]
            : [", dengan rasio pasangan terakhir ", m(`${fmtRatio(lastRatio, 4)} \\approx \\varphi \\;(${fmtRatio(GOLDEN_RATIO, 4)})`), "."];
        return createExplainBox([
            "Kolom ",
            m(s1Tok("\\text{s1 awal}")),
            " pada iterasi ",
            m("1"),
            " sampai ",
            m(yTok(n)),
            " tepat membentuk keluaran ",
            m(yTok(n)),
            " suku pertama dari ",
            m("0"),
            " hingga ",
            m(yTok(lastTerm.toString())),
            " berjumlah total ",
            m(yTok(sumTotal.toString())),
            ". Program melakukan pengujian kondisi ",
            m("j < N"),
            " sebanyak ",
            m(String(conditionChecks)),
            " kali sebelum berhenti",
            ...ratioPart
        ]);
    }

    return null;
}
