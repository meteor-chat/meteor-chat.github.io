import { fmtNum } from "./math-calc-40-engine.js";
import { m, cTok, createMonographNote } from "./math-calc-39-explain.js?v=74";

function gradAction(g) {
    if (Math.abs(g) < 1e-11) return "sudah seimbang";
    return g > 0 ? "perlu diturunkan" : "perlu dinaikkan";
}

function moveWord(before, after) {
    if (after > before + 1e-11) return "naik";
    if (after < before - 1e-11) return "turun";
    return "tetap";
}

export function buildLogTabulateExplain(res) {
    const pts = res && Array.isArray(res.points) ? res.points : [];
    const n = res ? res.n : pts.length;
    if (n === 0) {
        return createMonographNote([
            ["Bagian tabulate berfungsi untuk menampung pasangan angka ", m("x"), " dan target biner ", m("y \\in \\{0, 1\\}"), " sebelum model belajar mengklasifikasikan data."],
            ["Isi minimal ", m("1"), " baris data (", m("x"), " dan ", m("y"), ") supaya skor, peluang sigmoid, dan gradiennya bisa langsung dihitung."]
        ]);
    }
    if (!res.valid && res.code === "target") {
        return createMonographNote([
            ["Sudah ada ", m(cTok("lr-tok-y", String(n))), " baris data, tapi kolom target ", m("y"), " berisi angka di luar kelas biner."],
            ["Untuk regresi logistik biner, nilai ", m("y"), " harus ", m("0"), " atau ", m("1"), " saja agar probabilitas dan log loss bisa dihitung."]
        ]);
    }
    const xs = res.valid ? res.rows.map((r) => r.x) : pts.map((p) => p.x);
    const ys = res.valid ? res.rows.map((r) => r.y) : pts.map((p) => p.y);
    const minX = fmtNum(Math.min(...xs), 3);
    const maxX = fmtNum(Math.max(...xs), 3);
    const nPos = ys.filter((v) => Math.round(v) === 1).length;
    const nNeg = ys.length - nPos;
    const xRangeParts = minX === maxX ? [m(minX)] : [m(minX), " sampai ", m(maxX)];
    return createMonographNote([
        [
            "Tabel ini menampung ",
            m(cTok("lr-tok-y", String(n))),
            " baris data dengan nilai ",
            m("x"),
            " dari ",
            ...xRangeParts,
            "."
        ],
        [
            "Sebanyak ",
            m(String(nNeg)),
            " baris masuk kelas ",
            m("0"),
            " dan ",
            m(String(nPos)),
            " baris masuk kelas ",
            m("1"),
            "."
        ],
        [
            "Kalau di regresi linear garisnya menebak angka bebas, di sini model berfungsi untuk menebak peluang data masuk ke kelas ",
            m("1"),
            "."
        ]
    ]);
}

export function buildLogInitExplain(res, rawParams = {}) {
    const w0 = res && res.valid ? res.initW0 : rawParams.w0;
    const w1 = res && res.valid ? res.initW1 : rawParams.w1;
    const lr = res && res.valid ? res.lr : rawParams.lr;
    const th = res && res.valid ? res.threshold : rawParams.th;

    if (!Number.isFinite(w0) || !Number.isFinite(w1)) {
        return createMonographNote([
            ["Bobot awal ", m("w_0"), " dan ", m("w_1"), " masih kosong atau bukan angka."],
            ["Isi keduanya dengan angka supaya skor awal ", m("z"), " dan kurva peluang sigmoid bisa dihitung."]
        ]);
    }
    if (!Number.isFinite(lr) || lr < 0) {
        return createMonographNote([
            ["Learning rate ", m("\\eta"), " mengatur seberapa besar langkah pembaruan bobot pada tiap iterasi."],
            ["Nilainya tidak boleh negatif, maka isi ", m("\\eta \\ge 0"), " agar proses penurunan loss berjalan normal."]
        ]);
    }
    if (!Number.isFinite(th) || th < 0 || th > 1) {
        return createMonographNote([
            ["Threshold ", m("\\theta"), " adalah batas peluang untuk memisahkan kelas ", m("0"), " dan kelas ", m("1"), "."],
            ["Karena nilai peluang selalu berada di rentang ", m("0"), " sampai ", m("1"), ", isi ", m("\\theta"), " di antara ", m("0"), " dan ", m("1"), "."]
        ]);
    }

    const w0Tok = cTok("lr-tok-w0", fmtNum(w0, 3));
    const w1Tok = cTok("lr-tok-w1", fmtNum(w1, 3));
    const isNeutral = Math.abs(w0) < 1e-11 && Math.abs(w1) < 1e-11;
    const startBullet = isNeutral
        ? [
            "Model belum tahu pola data, makanya mulai dari tebakan netral ",
            m(`w_0 = ${w0Tok}`),
            " dan ",
            m(`w_1 = ${w1Tok}`),
            "."
        ]
        : [
            "Model mulai menghitung dari bobot awal ",
            m(`w_0 = ${w0Tok}`),
            " dan ",
            m(`w_1 = ${w1Tok}`),
            "."
        ];
    const lrBullet = Math.abs(lr) < 1e-11
        ? ["Karena learning rate ", m("\\eta = 0"), ", bobot tidak akan berubah sama sekali saat pembaruan dijalankan."]
        : ["Learning rate ", m(`\\eta = ${fmtNum(lr, 3)}`), " berfungsi untuk mengatur besar langkah perbaikan bobot di setiap iterasi."];
    const thFmt = fmtNum(th, 2);
    const thBullet = [
        "Batas ",
        m(`\\theta = ${thFmt}`),
        " digunakan sebagai pemisah kelas: peluang ",
        m(`\\alpha(z) \\ge ${thFmt}`),
        " ditebak menjadi ",
        m("1"),
        ", sedangkan di bawahnya ditebak ",
        m("0"),
        "."
    ];
    return createMonographNote([startBullet, lrBullet, thBullet]);
}

export function buildLogisticExplainCard(stepKey, res) {
    if (!res || !res.valid) return null;
    const {
        n,
        lr,
        threshold,
        initW0,
        initW1,
        rows,
        totalLoss,
        avgLoss,
        totalGw0,
        avgGw0,
        totalGw1,
        avgGw1,
        newW0,
        newW1,
        afterRows,
        afterLoss,
        afterCorrect,
        initCorrect,
        trace
    } = res;

    if (stepKey === "sigmoid") {
        const r0 = rows[0];
        const allZeroZ = rows.every((r) => Math.abs(r.z) < 1e-11);
        const accPct = fmtNum((initCorrect / n) * 100, 1);
        const zBullet = allZeroZ
            ? [
                "Karena seluruh skor ",
                m("z = 0"),
                ", fungsi sigmoid menghasilkan peluang netral ",
                m(cTok("lr-tok-y", "0.5")),
                " untuk semua baris, persis seperti melempar koin."
            ]
            : [
                "Contohnya pada data ",
                m(String(r0.index)),
                " (",
                m(`x = ${fmtNum(r0.x, 3)}`),
                "), skor ",
                m(`z = ${fmtNum(r0.z, 3)}`),
                " diperas sigmoid menjadi peluang ",
                m(`\\alpha(z) = ${cTok("lr-tok-y", fmtNum(r0.alpha, 3))}`),
                "."
            ];
        return createMonographNote([
            [
                "Skor linear ",
                m("z"),
                " bisa bernilai negatif atau sangat besar, makanya diperas lewat fungsi sigmoid agar selalu jatuh di rentang peluang ",
                m("0"),
                " sampai ",
                m("1"),
                "."
            ],
            zBullet,
            [
                "Menggunakan batas ",
                m(`\\theta = ${fmtNum(threshold, 2)}`),
                ", tebakan awal yang tepat ada sebanyak ",
                m(`${initCorrect}/${n}`),
                " baris (",
                m(`${accPct}\\%`),
                ")."
            ]
        ]);
    }

    if (stepKey === "loss") {
        const worst = rows.reduce((best, r) => (r.loss > best.loss ? r : best), rows[0]);
        const minLoss = rows.reduce((low, r) => (r.loss < low ? r.loss : low), rows[0].loss);
        const uniformLoss = worst.loss - minLoss < 1e-6;
        const sampleBullet = uniformLoss
            ? [
                "Karena seluruh peluangnya sama di ",
                m(cTok("lr-tok-y", fmtNum(rows[0].alpha, 3))),
                ", setiap baris mendapat penalti log loss yang sama persis sebesar ",
                m(fmtNum(rows[0].loss, 3)),
                "."
            ]
            : [
                "Penalti paling besar muncul di data ",
                m(String(worst.index)),
                " (target ",
                m(`y = ${fmtNum(worst.y, 3)}`),
                ", peluang ",
                m(cTok("lr-tok-y", fmtNum(worst.alpha, 3))),
                ") sebesar ",
                m(fmtNum(worst.loss, 3)),
                "."
            ];
        return createMonographNote([
            ["Log loss berfungsi untuk menghukum tebakan peluang yang meleset dari target aslinya, makin jauh keyakinannya makin besar angkanya."],
            sampleBullet,
            [
                "Total penalti ",
                m(cTok("lr-tok-err", fmtNum(totalLoss, 3))),
                " dibagi ",
                m(cTok("lr-tok-y", String(n))),
                " data memberi rata-rata ",
                m(cTok("lr-tok-err", fmtNum(avgLoss, 3))),
                ", angka ini yang mau ditekan mendekati ",
                m("0"),
                "."
            ]
        ]);
    }

    if (stepKey === "gradients") {
        const sample = rows.find((r) => Math.abs(r.x) > 1e-11 && Math.abs(r.gw0) > 1e-11) || rows[0];
        const errSense = sample.gw0 > 1e-11
            ? "peluang terlalu tinggi dari target"
            : sample.gw0 < -1e-11
                ? "peluang terlalu rendah dari target"
                : "peluang pas di target";
        return createMonographNote([
            ["Regresi logistik tidak punya rumus langsung seperti regresi linear, karena itu gradien digunakan sebagai penunjuk arah perbaikan bobot."],
            [
                "Pada data ",
                m(String(sample.index)),
                ", selisihnya memberi ",
                m(`g_{w_0} = ${fmtNum(sample.gw0, 3)}`),
                ` (${errSense}), lalu dikali `,
                m(`x = ${fmtNum(sample.x, 3)}`),
                " menjadi ",
                m(`g_{w_1} = ${fmtNum(sample.gw1, 3)}`),
                "."
            ],
            [
                "Setelah semua baris digabung, total dorongan perubahannya adalah ",
                m(cTok("lr-tok-w0", fmtNum(totalGw0, 3))),
                " untuk ",
                m("w_0"),
                " dan ",
                m(cTok("lr-tok-w1", fmtNum(totalGw1, 3))),
                " untuk ",
                m("w_1"),
                "."
            ]
        ]);
    }

    if (stepKey === "avgGradients") {
        return createMonographNote([
            [
                "Total gradien dibagi dengan ",
                m(cTok("lr-tok-y", String(n))),
                " agar ukuran langkahnya stabil dan tidak ikut membengkak saat jumlah baris bertambah."
            ],
            [
                "Rata-rata ",
                m(`g_{w_0} = ${cTok("lr-tok-w0", fmtNum(avgGw0, 3))}`),
                " memberi sinyal bahwa ",
                m("w_0"),
                ` ${gradAction(avgGw0)}.`
            ],
            [
                "Sementara rata-rata ",
                m(`g_{w_1} = ${cTok("lr-tok-w1", fmtNum(avgGw1, 3))}`),
                " memberi sinyal bahwa ",
                m("w_1"),
                ` ${gradAction(avgGw1)}.`
            ]
        ]);
    }

    if (stepKey === "update") {
        const w0Old = cTok("lr-tok-w0", fmtNum(initW0, 3));
        const w0New = cTok("lr-tok-w0", fmtNum(newW0, 3));
        const w1Old = cTok("lr-tok-w1", fmtNum(initW1, 3));
        const w1New = cTok("lr-tok-w1", fmtNum(newW1, 3));
        if (Math.abs(lr) < 1e-11) {
            return createMonographNote([
                [
                    "Rumus ",
                    m("w - \\eta \\cdot g"),
                    " mengalikan learning rate dengan gradien rata-rata untuk menggeser bobot."
                ],
                [
                    "Karena ",
                    m("\\eta = 0"),
                    ", langkah perubahannya bernilai ",
                    m("0"),
                    " sehingga bobot bertahan di ",
                    m(`w_0^{\\text{new}} = ${w0New}`),
                    " dan ",
                    m(`w_1^{\\text{new}} = ${w1New}`),
                    "."
                ]
            ]);
        }
        return createMonographNote([
            [
                "Tanda kurang pada ",
                m("w - \\eta \\cdot g"),
                " menggeser bobot berlawanan arah gradien supaya nilai loss turun."
            ],
            [
                "Dengan ",
                m(`\\eta = ${fmtNum(lr, 3)}`),
                ", bobot ",
                m("w_0"),
                ` ${moveWord(initW0, newW0)} dari `,
                m(w0Old),
                " ke ",
                m(w0New),
                "."
            ],
            [
                "Di sisi lain, bobot ",
                m("w_1"),
                ` ${moveWord(initW1, newW1)} dari `,
                m(w1Old),
                " ke ",
                m(w1New),
                "."
            ]
        ]);
    }

    if (stepKey === "eval") {
        const lossDiff = afterLoss - avgLoss;
        const beforeTok = cTok("lr-tok-err", fmtNum(avgLoss, 3));
        const afterTok = cTok("lr-tok-err", fmtNum(afterLoss, 3));
        const lossBullet = lossDiff < -1e-6
            ? ["Setelah bobot baru dipasang, rata-rata log loss turun dari ", m(beforeTok), " menjadi ", m(afterTok), " yang berarti model mulai membaik."]
            : lossDiff > 1e-6
                ? ["Rata-rata log loss naik dari ", m(beforeTok), " menjadi ", m(afterTok), ", makanya coba perkecil ", m("\\eta"), " agar langkah pembaruan tidak kebablasan."]
                : ["Rata-rata log loss bertahan di ", m(afterTok), " karena tidak ada perubahan posisi bobot."];
        const afterAccPct = fmtNum((afterCorrect / n) * 100, 1);
        const r0Before = rows[0];
        const r0After = afterRows[0];
        return createMonographNote([
            lossBullet,
            [
                "Pada batas ",
                m(`\\theta = ${fmtNum(threshold, 2)}`),
                ", tebakan tepat kini menjadi ",
                m(`${afterCorrect}/${n}`),
                " baris (",
                m(`${afterAccPct}\\%`),
                ")."
            ],
            [
                "Sebagai contoh, peluang data ",
                m(String(r0After.index)),
                " bergeser dari ",
                m(cTok("lr-tok-y", fmtNum(r0Before.alpha, 3))),
                " menjadi ",
                m(cTok("lr-tok-y", fmtNum(r0After.alpha, 3))),
                "."
            ]
        ]);
    }

    if (stepKey === "iterations") {
        const first = trace[0];
        const last = trace[trace.length - 1];
        const lossDiff = last.avgLoss - first.avgLoss;
        const firstTok = cTok("lr-tok-err", fmtNum(first.avgLoss, 3));
        const lastTok = cTok("lr-tok-err", fmtNum(last.avgLoss, 3));
        const trendBullet = lossDiff < -1e-6
            ? ["Rata-rata log loss terus menyusut dari ", m(firstTok), " ke ", m(lastTok), "."]
            : lossDiff > 1e-6
                ? ["Rata-rata log loss malah naik dari ", m(firstTok), " ke ", m(lastTok), " karena langkah ", m("\\eta"), " terlalu besar."]
                : ["Rata-rata log loss bertahan di ", m(lastTok), " dari awal sampai akhir."];
        const startGradMag = Math.abs(first.avgGw0) + Math.abs(first.avgGw1);
        const endGradMag = Math.abs(last.avgGw0) + Math.abs(last.avgGw1);
        const tailBullet = Math.abs(lr) < 1e-11
            ? [
                "Karena ",
                m("\\eta = 0"),
                ", bobot akhir tetap di ",
                m(`w_0 = ${cTok("lr-tok-w0", fmtNum(last.w0, 3))}`),
                " dan ",
                m(`w_1 = ${cTok("lr-tok-w1", fmtNum(last.w1, 3))}`),
                "."
            ]
            : endGradMag < startGradMag - 1e-6
                ? [
                    "Bobot akhir berhenti di ",
                    m(`w_0 = ${cTok("lr-tok-w0", fmtNum(last.w0, 3))}`),
                    " dan ",
                    m(`w_1 = ${cTok("lr-tok-w1", fmtNum(last.w1, 3))}`),
                    ", sementara gradiennya makin mengecil mendekati ",
                    m("0"),
                    "."
                ]
                : [
                    "Bobot akhir mencapai ",
                    m(`w_0 = ${cTok("lr-tok-w0", fmtNum(last.w0, 3))}`),
                    " dan ",
                    m(`w_1 = ${cTok("lr-tok-w1", fmtNum(last.w1, 3))}`),
                    " dengan gradien akhir ",
                    m(`g_{w_0} = ${cTok("lr-tok-w0", fmtNum(last.avgGw0, 3))}`),
                    " serta ",
                    m(`g_{w_1} = ${cTok("lr-tok-w1", fmtNum(last.avgGw1, 3))}`),
                    "."
                ];
        return createMonographNote([
            [
                "Satu langkah belum cukup membawa bobot ke titik error terendah, jadi pembaruan diulang dari iterasi ",
                m(String(first.iter)),
                " sampai ",
                m(String(last.iter)),
                "."
            ],
            trendBullet,
            tailBullet
        ]);
    }

    return null;
}

export function buildLogFigureCaption(res) {
    if (!res || !res.valid) return null;
    return createMonographNote([
        ["Garis abu: peluang dengan bobot awal ", m(`w_0 = ${fmtNum(res.initW0, 3)},\\; w_1 = ${fmtNum(res.initW1, 3)}`)],
        ["Garis biru: peluang dengan bobot baru ", m(`w_0 = ${fmtNum(res.newW0, 3)},\\; w_1 = ${fmtNum(res.newW1, 3)}`)],
        ["Garis putus-putus: batas ", m(`\\theta = ${fmtNum(res.threshold, 3)}`), ", titik di atas batas ditebak kelas ", m("1")]
    ]);
}
