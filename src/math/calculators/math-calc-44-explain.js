import { fmtDist, fmtNum } from "./math-calc-44-engine.js";
import { createBulletExplainBox, m } from "./math-calc-39-explain.js?v=54";

function buildTieParts(tieGroups) {
    const parts = [];
    tieGroups.forEach((grp, idx) => {
        if (idx > 0) parts.push(" dan ");
        const idsTex = grp.rows.map((r) => `\\text{${r.id}}`).join(" = ");
        parts.push(m(`${idsTex}\\; (d^2 = ${fmtNum(grp.d2, 2)})`));
    });
    return parts;
}

export function buildKnnWarnParts(res) {
    if (!res) {
        return ["Isi minimal ", m("1"), " baris data lengkap agar perhitungan ", m("k"), "-tetangga bisa berjalan."];
    }
    if (res.code === "query") {
        return ["Nilai koordinat uji ", m("att_q"), " dan ", m("asg_q"), " harus berupa angka."];
    }
    if (res.code === "k") {
        return ["Jumlah tetangga ", m("k"), " harus berupa bilangan bulat minimal ", m("1"), "."];
    }
    return ["Isi minimal ", m("1"), " baris data lengkap (", m("attendance"), ", ", m("assignment"), ", dan ", m("outcome"), ") agar perhitungan bisa dimulai."];
}

export function buildKnnExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;

    if (stepKey === "tabulate") {
        return createBulletExplainBox([
            [
                "Ada ",
                m(String(res.n)),
                " baris data latih (",
                m(`${res.passTotal}\\text{ pass}`),
                " dan ",
                m(`${res.failTotal}\\text{ fail}`),
                ") dengan fitur ",
                m("att"),
                " dan ",
                m("asg"),
                "."
            ],
            [
                "Dua kolom angka tersebut menjadi koordinat ",
                m("(att, asg)"),
                " saat jarak tiap siswa ke titik uji dihitung pada langkah berikutnya."
            ],
            [
                "Kalau ada baris ditambah, diedit, atau dikosongkan sebagian, seluruh jarak dan hasil suara langsung diperbarui otomatis."
            ]
        ]);
    }

    if (stepKey === "query") {
        const secondBullet = res.kClamped
            ? [
                "Karena ",
                m(`k = ${res.kRequested}`),
                " melebihi jumlah data ",
                m(`n = ${res.n}`),
                ", jumlah tetangga otomatis dibatasi ke ",
                m(`k = ${res.kEff}`),
                " supaya semua baris terisi ikut dihitung."
            ]
            : [
                "Nilai ",
                m("k"),
                " menentukan jumlah tetangga terdekat yang ikut memberi suara, sementara angka ",
                m("k"),
                " ganjil mencegah suara berimbang untuk dua kelas."
            ];
        return createBulletExplainBox([
            [
                "Titik uji diletakkan pada koordinat ",
                m(`(${fmtNum(res.attQ, 2)},\\; ${fmtNum(res.asgQ, 2)})`),
                " dengan jumlah tetangga pilihan ",
                m(`k = ${res.kEff}`),
                "."
            ],
            secondBullet
        ]);
    }

    if (stepKey === "distances") {
        const tieBullet = res.tieGroups.length > 0
            ? [
                "Ada jarak yang sama persis pada ",
                ...buildTieParts(res.tieGroups),
                ", jadi urutannya mengikuti posisi baris dari atas ke bawah pada tabel input."
            ]
            : [
                "Semua nilai kuadrat jarak berbeda satu sama lain, jadi peringkat ",
                m("1"),
                " sampai ",
                m(String(res.n)),
                " terurut tanpa ada baris seri."
            ];
        return createBulletExplainBox([
            [
                "Selisih dihitung lewat ",
                m("dx = att - att_q"),
                " dan ",
                m("dy = asg - asg_q"),
                ", lalu dijumlahkan menjadi kuadrat jarak ",
                m("d^2 = dx^2 + dy^2"),
                " dan akarnya ",
                m("d = \\sqrt{d^2}"),
                "."
            ],
            [
                "Titik paling dekat sekarang adalah ",
                m(`\\text{${res.nearest.id}}`),
                " dengan ",
                m(`d^2 = ${fmtNum(res.nearest.d2, 2)}`),
                " atau ",
                m(`d = ${fmtDist(res.nearest.d, 4)}`),
                "."
            ],
            tieBullet
        ]);
    }

    if (stepKey === "plot") {
        const thirdBullet = res.boundaryTie
            ? [
                "Karena ",
                m(`d^2 = ${fmtNum(res.activeBoundary.d2, 2)}`),
                " seri tepat di batas cincin ke-",
                m(String(res.kEff)),
                ", urutan baris tabel menentukan tetangga mana yang masuk ke dalam lingkaran."
            ]
            : [
                "Semua titik berhalo di dalam cincin aktif ikut memberi suara, sedangkan titik di luar cincin hanya menjadi konteks sebaran data."
            ];
        return createBulletExplainBox([
            [
                "Lingkaran garis padat menandai batas tetangga ke-",
                m(String(res.kEff)),
                " berjari-jari ",
                m(`d = ${fmtDist(res.activeBoundary.d, 4)}`),
                " yang berpusat pada bintang titik uji."
            ],
            [
                "Skala sumbu mendatar dan tegak dibuat sama besar supaya cincin jarak ",
                m("k"),
                "-tetangga tetap bulat dan tidak gepeng."
            ],
            thirdBullet
        ]);
    }

    if (stepKey === "vote") {
        const sig1 = res.isVoteTie
            ? ["suara berimbang ", m(`${res.passCount}\\text{ vs }${res.failCount}`), ", sehingga keputusan akhir sangat dipengaruhi pilihan ", m("k")]
            : res.voteMarginPct >= 75
                ? ["selisih suaranya lega (", m(`${fmtNum(res.voteMarginPct, 1)}\\%`), "), keputusan tergolong stabil di sekitar ", m(`k = ${res.kEff}`)]
                : ["selisih suaranya tipis (", m(`${fmtNum(res.voteMarginPct, 1)}\\%`), "), menggeser nilai ", m("k"), " dapat membalik kelas tebakan"];

        const sig2 = res.isFarQuery
            ? [
                "jarak terdekat ",
                m(`d = ${fmtDist(res.nearest.d, 2)}`),
                " jauh lebih besar daripada jarak khas antar data (",
                m(`\\approx ${fmtDist(res.typicalNearestDist, 2)}`),
                "), tanda titik uji berada jauh di luar gerombolan data latih"
            ]
            : [
                "jarak terdekat ",
                m(`d = ${fmtDist(res.nearest.d, 2)}`),
                " masih berada di dalam rentang kerapatan data latih (",
                m(`\\approx ${fmtDist(res.typicalNearestDist, 2)}`),
                ")"
            ];

        return createBulletExplainBox([
            [
                "Dari ",
                m(String(res.kEff)),
                " tetangga terdekat terkumpul ",
                m(`${res.passCount}\\text{ pass}`),
                " melawan ",
                m(`${res.failCount}\\text{ fail}`),
                ", jadi kelas hasil jatuh ke ",
                m(`\\text{${res.prediction.toUpperCase()}}`),
                "."
            ],
            ["Sinyal ", m("1"), ": ", ...sig1, "."],
            ["Sinyal ", m("2"), ": ", ...sig2, "."]
        ]);
    }

    if (stepKey === "weightedVote") {
        const firstBullet = res.weighted.exactMatch
            ? [
                "Ada tetangga dengan jarak ",
                m("d^2 = 0"),
                " pada titik yang sama persis dengan titik uji, sehingga bobot penuh ",
                m("1"),
                " langsung diberikan ke kelas titik itu."
            ]
            : [
                "Pembobotan ",
                m("w_i = 1 / d_i^2"),
                " menghasilkan total bobot ",
                m(fmtDist(res.weighted.wPass, 4)),
                " untuk ",
                m("\\text{pass}"),
                " melawan ",
                m(fmtDist(res.weighted.wFail, 4)),
                " untuk ",
                m("\\text{fail}"),
                "."
            ];
        const secondBullet = res.weightedFlipped
            ? [
                "Keputusan mayoritas biasa (",
                m(`\\text{${res.prediction.toUpperCase()}}`),
                ") berbalik menjadi ",
                m(`\\text{${res.weighted.prediction.toUpperCase()}}`),
                " karena tetangga terdekat memegang bobot jauh lebih besar dibandingkan tetangga lain."
            ]
            : [
                "Keputusan berbobot tetap mengarah ke ",
                m(`\\text{${res.weighted.prediction.toUpperCase()}}`),
                ", sejalan dengan voting mayoritas pada langkah sebelumnya."
            ];
        return createBulletExplainBox([firstBullet, secondBullet]);
    }

    return null;
}
