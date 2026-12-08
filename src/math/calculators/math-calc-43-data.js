export const DT_PRESETS = {
    week10: {
        id: "week10",
        label: "Week 10 (14 Mahasiswa)",
        kind: "categorical",
        targetKey: "outcome",
        targetLabel: "outcome",
        featureDefs: [
            { key: "attendance", label: "attendance", shortLabel: "att", options: ["high", "med", "low"] },
            { key: "priorGpa", label: "prior GPA", shortLabel: "GPA", options: ["high", "low"] },
            { key: "assignment", label: "assignment", shortLabel: "asg", options: ["high", "low"] }
        ],
        rows: [
            { id: "S01", attendance: "high", priorGpa: "high", assignment: "high", outcome: "pass" },
            { id: "S02", attendance: "high", priorGpa: "high", assignment: "low", outcome: "pass" },
            { id: "S03", attendance: "high", priorGpa: "low", assignment: "high", outcome: "pass" },
            { id: "S04", attendance: "high", priorGpa: "low", assignment: "low", outcome: "fail" },
            { id: "S05", attendance: "med", priorGpa: "high", assignment: "high", outcome: "pass" },
            { id: "S06", attendance: "med", priorGpa: "high", assignment: "low", outcome: "pass" },
            { id: "S07", attendance: "med", priorGpa: "low", assignment: "high", outcome: "fail" },
            { id: "S08", attendance: "med", priorGpa: "low", assignment: "low", outcome: "fail" },
            { id: "S09", attendance: "low", priorGpa: "high", assignment: "high", outcome: "pass" },
            { id: "S10", attendance: "low", priorGpa: "high", assignment: "low", outcome: "fail" },
            { id: "S11", attendance: "low", priorGpa: "low", assignment: "high", outcome: "fail" },
            { id: "S12", attendance: "low", priorGpa: "low", assignment: "low", outcome: "fail" },
            { id: "S13", attendance: "med", priorGpa: "high", assignment: "high", outcome: "pass" },
            { id: "S14", attendance: "high", priorGpa: "low", assignment: "high", outcome: "pass" }
        ]
    },
    perfect4: {
        id: "perfect4",
        label: "4 Data Sempurna",
        kind: "categorical",
        targetKey: "outcome",
        targetLabel: "Hasil",
        featureDefs: [
            { key: "tugas", label: "Tugas", shortLabel: "Tugas", options: ["high", "low"] }
        ],
        rows: [
            { id: "A", tugas: "high", outcome: "pass" },
            { id: "B", tugas: "high", outcome: "pass" },
            { id: "C", tugas: "low", outcome: "fail" },
            { id: "D", tugas: "low", outcome: "fail" }
        ]
    },
    imperfect4: {
        id: "imperfect4",
        label: "4 Data Campur",
        kind: "categorical",
        targetKey: "outcome",
        targetLabel: "Hasil",
        featureDefs: [
            { key: "tugas", label: "Tugas", shortLabel: "Tugas", options: ["high", "low"] }
        ],
        rows: [
            { id: "A", tugas: "high", outcome: "pass" },
            { id: "B", tugas: "high", outcome: "pass" },
            { id: "C", tugas: "high", outcome: "fail" },
            { id: "D", tugas: "low", outcome: "fail" }
        ]
    },
    twoFeat4: {
        id: "twoFeat4",
        label: "4 Data (2 Fitur)",
        kind: "categorical",
        targetKey: "outcome",
        targetLabel: "Hasil",
        featureDefs: [
            { key: "tugas", label: "Tugas", shortLabel: "Tugas", options: ["high", "low"] },
            { key: "kehadiran", label: "Kehadiran", shortLabel: "Hadir", options: ["high", "low"] }
        ],
        rows: [
            { id: "A", tugas: "high", kehadiran: "high", outcome: "pass" },
            { id: "B", tugas: "high", kehadiran: "high", outcome: "pass" },
            { id: "C", tugas: "high", kehadiran: "low", outcome: "fail" },
            { id: "D", tugas: "low", kehadiran: "low", outcome: "fail" }
        ]
    },
    xor4: {
        id: "xor4",
        label: "XOR (Greedy Gagal)",
        kind: "categorical",
        targetKey: "outcome",
        targetLabel: "outcome",
        featureDefs: [
            { key: "attendance", label: "att", shortLabel: "att", options: ["high", "low"] },
            { key: "priorGpa", label: "GPA", shortLabel: "GPA", options: ["high", "low"] }
        ],
        rows: [
            { id: "X1", attendance: "high", priorGpa: "high", outcome: "fail" },
            { id: "X2", attendance: "high", priorGpa: "low", outcome: "pass" },
            { id: "X3", attendance: "low", priorGpa: "high", outcome: "pass" },
            { id: "X4", attendance: "low", priorGpa: "low", outcome: "fail" }
        ]
    },
    reg8: {
        id: "reg8",
        label: "Week 11 Regresi (8 Data)",
        kind: "regression",
        xLabel: "attendance (%)",
        yLabel: "final mark y",
        rows: [
            { id: "S1", x: 45, y: 52 },
            { id: "S2", x: 58, y: 61 },
            { id: "S3", x: 62, y: 58 },
            { id: "S4", x: 70, y: 71 },
            { id: "S5", x: 78, y: 74 },
            { id: "S6", x: 85, y: 88 },
            { id: "S7", x: 90, y: 82 },
            { id: "S8", x: 95, y: 94 }
        ]
    }
};

export const WEEK11_VAL_8 = [
    { id: "V1", attendance: "low", priorGpa: "high", assignment: "low", outcome: "pass" },
    { id: "V2", attendance: "high", priorGpa: "low", assignment: "low", outcome: "pass" },
    { id: "V3", attendance: "med", priorGpa: "high", assignment: "high", outcome: "pass" },
    { id: "V4", attendance: "low", priorGpa: "low", assignment: "low", outcome: "fail" },
    { id: "V5", attendance: "low", priorGpa: "high", assignment: "low", outcome: "pass" },
    { id: "V6", attendance: "med", priorGpa: "low", assignment: "low", outcome: "fail" },
    { id: "V7", attendance: "high", priorGpa: "high", assignment: "high", outcome: "pass" },
    { id: "V8", attendance: "high", priorGpa: "low", assignment: "low", outcome: "pass" }
];

export const CBP2_SELF_CHECK_QUESTIONS = [
    {
        id: "w10-1",
        week: "Week 10",
        statement: "A node containing 5 pass and 5 fail has entropy 0.5.",
        answer: false,
        reason: "Koin seimbang 5 pass dan 5 fail memiliki H = 1.0000. Nilai 0.5 adalah Gini impurity, bukan Entropy."
    },
    {
        id: "w10-2",
        week: "Week 10",
        statement: "Information gain can be negative if you choose a bad split.",
        answer: false,
        reason: "Gain tidak pernah negatif (paling kecil 0). Jika hasilmu negatif, kemungkinan lupa bobot ukuran cabang n_v / n."
    },
    {
        id: "w10-3",
        week: "Week 10",
        statement: "A decision tree needs its features scaled before training.",
        answer: false,
        reason: "Decision tree hanya membandingkan urutan ambang batas dan kategori, sehingga tidak sensitif terhadap skala fitur."
    },
    {
        id: "w10-4",
        week: "Week 10",
        statement: "The greedy algorithm always finds the smallest tree that fits the data.",
        answer: false,
        reason: "Mencari pohon terkecil bersifat NP-hard. Pendekatan greedy tidak bisa menebak manfaat dua langkah ke depan (contoh XOR)."
    },
    {
        id: "w10-5",
        week: "Week 10",
        statement: "A pure node has entropy exactly zero, whichever class it is pure in.",
        answer: true,
        reason: "Benar! Node murni (semua pass atau semua fail) selalu punya p = 1 sehingga H = 0.0000 tanpa perlu kalkulator."
    },
    {
        id: "w11-1",
        week: "Week 11",
        statement: "Split information is computed from the class labels in each branch.",
        answer: false,
        reason: "Split Information hanya memakai proporsi ukuran cabang (n_v / n), sama sekali tidak melihat label kelas pass atau fail."
    },
    {
        id: "w11-2",
        week: "Week 11",
        statement: "Gain ratio removes the bias toward many-valued features.",
        answer: false,
        reason: "Gain ratio hanya meredam (damps) bias, bukan menghapusnya total. Pada contoh student ID, 0.2588 masih sedikit mengalahkan prior GPA 0.2578."
    },
    {
        id: "w11-3",
        week: "Week 11",
        statement: "Pruning should raise training accuracy.",
        answer: false,
        reason: "Pruning hampir selalu menurunkan akurasi data latih (misal 100% ke 85.7%) agar akurasi validasi/uji naik."
    },
    {
        id: "w11-4",
        week: "Week 11",
        statement: "A regression tree can predict a value outside the range seen in training.",
        answer: false,
        reason: "Setiap daun memprediksi rata-rata baris latih di daun itu, sehingga pohon regresi tidak bisa mengekstrapolasi nilai di luar rentang latih."
    },
    {
        id: "w11-5",
        week: "Week 11",
        statement: "Two bootstrap samples of the same data can give trees with different root splits.",
        answer: true,
        reason: "Benar! Perubahan kecil pada sampel data bisa mengganti fitur root karena variansi pohon keputusan cukup tinggi."
    }
];

export function generateBeginnerDtDataset(rng = Math.random) {
    const labels = ["A", "B", "C", "D"];
    const patterns = [
        [
            { tugas: "high", outcome: "pass" },
            { tugas: "high", outcome: "pass" },
            { tugas: "low", outcome: "fail" },
            { tugas: "low", outcome: "fail" }
        ],
        [
            { tugas: "high", outcome: "pass" },
            { tugas: "high", outcome: "pass" },
            { tugas: "high", outcome: "fail" },
            { tugas: "low", outcome: "fail" }
        ],
        [
            { tugas: "high", outcome: "pass" },
            { tugas: "low", outcome: "pass" },
            { tugas: "low", outcome: "fail" },
            { tugas: "low", outcome: "fail" }
        ],
        [
            { tugas: "high", outcome: "pass" },
            { tugas: "high", outcome: "fail" },
            { tugas: "high", outcome: "fail" },
            { tugas: "low", outcome: "pass" }
        ]
    ];
    const picked = patterns[Math.floor(rng() * patterns.length) % patterns.length];
    const shuffled = picked.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
    }
    return {
        featureDefs: [{ key: "tugas", label: "Tugas", shortLabel: "Tugas", options: ["high", "low"] }],
        rows: shuffled.map((r, idx) => ({ id: labels[idx], tugas: r.tugas, outcome: r.outcome }))
    };
}
