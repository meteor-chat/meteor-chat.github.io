export const LADDER_RUNGS = Object.freeze([
    Object.freeze({
        id: "definisi",
        step: 1,
        label: "Definisi",
        tier: "Fondasi",
        tagline: "Kesepakatan arti sebuah kata agar semua orang bermain di lapangan yang sama.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Sebelum menilai kalimat 'kita pasti lolos', sepakat dulu apa arti lolos: juara grup atau dua besar? Kalau poin sama, pakai selisih gol atau adu penalti?",
        items: Object.freeze([
            Object.freeze({
                id: "def-bilangan-asli",
                title: "Bilangan Asli & Himpunan",
                summary: "Konsep dasar untuk mencacah objek diskrit (0, 1, 2, 3, ...) dan mengelompokkan objek yang jelas keanggotaannya dalam satu koleksi.",
                formulaLatex: "\\mathbb{N} = \\{0, 1, 2, 3, \\dots\\}",
                formulaText: "N = {0, 1, 2, 3, ...}",
                note: "Definisi ini menjadi bahan mentah sebelum aturan main bilangan asli disusun.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["aks-peano", "aks-zfc"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "def-dua-russell",
                title: "Definisi Angka 2 ala Russell",
                summary: "Dalam Principia Mathematica, angka 2 didefinisikan secara logis sebagai kumpulan dari semua pasangan benda yang terpisah (sepasang sepatu, sepasang mata, sepasang sandal).",
                formulaLatex: "2 = \\{\\{x, y\\} \\mid x \\neq y\\}",
                formulaText: "2 = {{x, y} | x != y}",
                note: "Menjawab teka-teki 1 tetes air + 1 tetes air di video: dua tetes yang menyatu bukan lagi sepasang benda terpisah, sehingga yang berbeda adalah definisinya, bukan hitungannya.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["pro-tetes-air", "pro-1-plus-1", "lem-pm-54-43", "teo-pm-1-plus-1"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "def-bilangan-prima",
                title: "Bilangan Prima",
                summary: "Bilangan asli lebih besar dari 1 yang tepat memiliki dua pembagi positif berbeda: 1 dan dirinya sendiri.",
                formulaLatex: "p > 1,\\quad d \\mid p \\Rightarrow d \\in \\{1, p\\}",
                formulaText: "p > 1, d | p => d in {1, p}",
                note: "Angka 1 sengaja tidak dimasukkan agar pemfaktoran prima setiap bilangan tetap tunggal.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["kon-goldbach", "kon-twin-prime", "kon-riemann", "lem-euclid", "teo-euclid-prima", "teo-fta"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "def-segitiga-siku",
                title: "Segitiga Siku-Siku",
                summary: "Segitiga yang salah satu sudut dalamnya tepat 90 derajat, dengan sisi terpanjang di hadapan sudut siku-siku disebut hipotenusa.",
                formulaLatex: "\\theta = 90^\\circ",
                formulaText: "theta = 90 deg",
                note: "Menetapkan bentuk persisnya lebih dulu agar sifat sisi miring dapat dibuktikan secara umum.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["teo-pythagoras"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "def-garis-sejajar",
                title: "Garis Sejajar",
                summary: "Dua garis lurus pada satu bidang datar yang tidak pernah berpotongan sejauh apa pun diperpanjang.",
                formulaLatex: "\\ell_1 \\parallel \\ell_2 \\iff \\ell_1 \\cap \\ell_2 = \\emptyset",
                formulaText: "l1 || l2 <=> l1 intersect l2 = empty",
                note: "Kesepakatan di bidang datar (geometri Euklides); definisi berubah bila pindah ke permukaan lengkung.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["aks-euclid", "kor-sudut-segitiga"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "def-penjumlahan",
                title: "Operasi Penjumlahan",
                summary: "Aturan menggabungkan dua kuantitas atau himpunan saling lepas untuk menghasilkan jumlah total yang konsisten.",
                formulaLatex: "a + 0 = a,\\quad a + S(b) = S(a + b)",
                formulaText: "a + 0 = a, a + S(b) = S(a + b)",
                note: "Dalam kerangka Peano, menambah 1 berarti melangkah tepat ke bilangan sesudahnya.",
                fromIds: Object.freeze(["def-bilangan-asli"]),
                toIds: Object.freeze(["pro-1-plus-1", "teo-pm-1-plus-1", "kor-aritmetika-dasar"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "aksioma",
        step: 2,
        label: "Aksioma",
        tier: "Fondasi",
        tagline: "Aturan main dasar yang disepakati tanpa dibuktikan. Syarat utamanya: konsisten dan sesuai konteks.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Menang = 3 poin, seri = 1, kalah = 0, dua terbaik lolos. Mengganti aturan di tengah turnamen meruntuhkan semua hitungan yang sudah berdiri.",
        items: Object.freeze([
            Object.freeze({
                id: "aks-euclid",
                title: "5 Postulat Euklides",
                summary: "Fondasi geometri klasik: (1) garis lurus menghubungkan dua titik, (2) segmen dapat diperpanjang tanpa batas, (3) lingkaran dapat dibuat dari pusat dan jari-jari, (4) semua sudut siku sama besar, dan (5) postulat paralel.",
                formulaLatex: "\\alpha + \\beta < 180^\\circ",
                formulaText: "alpha + beta < 180 deg",
                note: "Jika postulat ke-5 diubah, muncul geometri non-Euklides yang sah namun berbeda konteks ruang.",
                fromIds: Object.freeze(["def-garis-sejajar"]),
                toIds: Object.freeze(["teo-pythagoras", "kor-sudut-segitiga"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "aks-peano",
                title: "5 Aksioma Peano",
                summary: "Aturan bilangan asli: 0 adalah bilangan asli; setiap n punya penerus S(n); 0 bukan penerus siapa pun; dua bilangan berbeda punya penerus berbeda; serta prinsip induksi matematika.",
                formulaLatex: "S(m) = S(n) \\Rightarrow m = n",
                formulaText: "S(m) = S(n) => m = n",
                note: "Jika langsung mulai dari aksioma Peano, bukti 1 + 1 = 2 hanya butuh beberapa baris. Russell sengaja turun lebih dalam ke logika murni sehingga butuh ratusan halaman.",
                fromIds: Object.freeze(["def-bilangan-asli"]),
                toIds: Object.freeze(["pro-1-plus-1", "teo-pm-1-plus-1"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "aks-zfc",
                title: "Aksioma Himpunan ZFC",
                summary: "Sembilan aksioma standar teori himpunan modern (Ekstensionalitas, Regularitas, Spesifikasi, Pasangan, Gabungan, Himpunan Kuasa, Tak Hingga, Penggantian, dan Pilihan).",
                formulaLatex: "\\forall A\\,\\forall B\\,(\\forall x\\,(x \\in A \\iff x \\in B) \\Rightarrow A = B)",
                formulaText: "A = B iff both have identical elements",
                note: "Disusun untuk menghindari kontradiksi seperti Paradoks Russell (tukang cukur desa). Surat Russell ke Gottlob Frege pada 16 Juni 1902 mengguncang Grundgesetze der Arithmetik tepat saat Jilid II hampir selesai dicetak.",
                fromIds: Object.freeze(["def-bilangan-asli"]),
                toIds: Object.freeze(["def-dua-russell"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "aks-kesamaan",
                title: "Sifat Transitif Kesamaan",
                summary: "Jika dua hal sama dengan hal ketiga, maka keduanya juga saling sama. Contoh klasik aksioma sederhana yang menopang banyak manipulasi logika.",
                formulaLatex: "(a = b \\land b = c) \\Rightarrow a = c",
                formulaText: "(a = b and b = c) => a = c",
                note: "Disebut langsung di video: kelihatannya remeh, tetapi seluruh bangunan pembuktian bergantung pada aturan seperti ini.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["lem-pm-54-43"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "aks-kolmogorov",
                title: "3 Aksioma Peluang Kolmogorov",
                summary: "Peluang kejadian selalu non-negatif, peluang ruang sampel bernilai 1, dan peluang gabungan kejadian saling lepas sama dengan jumlah peluang masing-masing.",
                formulaLatex: "P(E) \\ge 0,\\; P(\\Omega) = 1",
                formulaText: "P(E) >= 0, P(Omega) = 1",
                note: "Pondasi modern yang memungkinkan perhitungan peluang kondisional bekerja tanpa ambiguitas.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["teo-bayes"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "proposisi",
        step: 3,
        label: "Proposisi",
        tier: "Penalaran",
        tagline: "Kalimat di atas meja yang sudah dapat dinilai benar atau salah, walau buktinya mungkin belum selesai.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Setelah menang dua kali beruntun, kamu bilang di pos ronda: 'Kita pasti lolos.' Itu proposisi; tinggal kita cek sudah naik sampai anak tangga mana.",
        items: Object.freeze([
            Object.freeze({
                id: "pro-1-plus-1",
                title: "1 + 1 = 2",
                summary: "Contoh paling terkenal dari sebuah proposisi. Berabad-abad diperlakukan sebagai pola yang tak pernah meleset, lalu dinaikkan statusnya menjadi teorema formal.",
                formulaLatex: "1 + 1 = 2",
                formulaText: "1 + 1 = 2",
                note: "Bahkan Russell dan Whitehead tetap menyebut hasil akhirnya sebagai 'proposisi' yang kini telah terbukti.",
                fromIds: Object.freeze(["def-dua-russell", "def-penjumlahan", "aks-peano"]),
                toIds: Object.freeze(["lem-pm-54-43", "teo-pm-1-plus-1"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "pro-tetes-air",
                title: "1 Tetes Air + 1 Tetes Air = 2 Tetes Air",
                summary: "Proposisi dari pembuka video yang tampak membantah aritmetika, padahal sebenarnya memperlihatkan batas definisi.",
                formulaLatex: "1\\text{ tetes} + 1\\text{ tetes} \\to 1\\text{ tetes besar}",
                formulaText: "1 tetes + 1 tetes -> 1 tetes besar",
                note: "Dua tetes cairan yang menyatu tidak memenuhi definisi pasangan objek terpisah, sehingga kalimat ini bisa bernilai salah secara fisik.",
                fromIds: Object.freeze(["def-dua-russell"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "pro-akar-2",
                title: "Akar 2 adalah Bilangan Rasional",
                summary: "Pernyataan yang secara sah berbentuk proposisi karena nilai kebenarannya tegas, dan kemudian terbukti bernilai salah.",
                formulaLatex: "\\sqrt{2} \\in \\mathbb{Q} \\;\\text{ (salah)}",
                formulaText: "sqrt(2) in Q (salah)",
                note: "Proposisi tidak harus benar; ia hanya harus bisa dinilai benar atau salah tanpa kabur.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["teo-irrasional-akar2"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "pro-noel",
                title: "Kalimat Tanpa Definisi Terukur",
                summary: "Contoh di video ('Noel itu ganteng'): terdengar seperti proposisi, tetapi mustahil disepakati benar atau salah sebelum ukuran atau definisi kata kuncinya ditetapkan.",
                formulaLatex: "\\text{Subjektif} \\neq \\text{Terdefinisi Jelas}",
                formulaText: "Subjektif != Terdefinisi Jelas",
                note: "Ketika debat tidak kunjung selesai, cek definisinya dulu sebelum memperdebatkan kesimpulannya.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "pro-lolos",
                title: "Tim Kita Pasti Lolos Grup 4 Tim",
                summary: "Proposisi dari skenario pos ronda setelah tim mengantongi 6 poin dari dua kemenangan awal dengan dua tim teratas yang lolos.",
                formulaLatex: "\\text{Poin} = 6 \\Rightarrow \\text{Peringkat} \\le 2",
                formulaText: "Poin = 6 => Peringkat <= 2",
                note: "Menjadi titik awal yang kemudian dibedah memakai lema-lema kecil hingga sah menjadi teorema.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["lem-rt-poin", "teo-rt-lolos"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "konjektur",
        step: 4,
        label: "Konjektur",
        tier: "Penalaran",
        tagline: "Dugaan yang tampak benar setelah dicoba sangat banyak kali, tetapi belum memiliki bukti deduktif umum. Pola bukan bukti.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "'Soalnya kita selalu menang di kandang, Mas.' Itu pola historis (mirip hipotesis di sains); sangat berguna, tetapi laga berikutnya tetap bisa kalah.",
        items: Object.freeze([
            Object.freeze({
                id: "kon-collatz",
                title: "Konjektur Collatz (3n + 1)",
                summary: "Ambil bilangan asli mana pun. Jika ganjil kalikan 3 lalu tambah 1; jika genap bagi 2. Ulangi terus, dan hasilnya selalu bermuara pada siklus 4, 2, 1.",
                formulaLatex: "f(n) = \\begin{cases} n/2 & n \\text{ genap} \\\\ 3n+1 & n \\text{ ganjil} \\end{cases}",
                formulaText: "f(n) = n/2 (genap), 3n+1 (ganjil)",
                note: "Telah diverifikasi secara komputasi hingga 2^71 (sekitar 2,36 x 10^21, David Barina, 2025), namun tetap berstatus konjektur karena belum ada bukti untuk seluruh tak hingga bilangan.",
                fromIds: Object.freeze(["def-bilangan-asli"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kon-goldbach",
                title: "Konjektur Goldbach",
                summary: "Setiap bilangan bulat genap yang lebih besar dari 2 diduga selalu dapat ditulis sebagai jumlah dua bilangan prima.",
                formulaLatex: "2k = p_1 + p_2 \\quad (k > 1)",
                formulaText: "2k = p1 + p2 (k > 1)",
                note: "Sudah dicoba untuk angka yang sangat besar sejak 1742, tetapi belum terbukti secara umum.",
                fromIds: Object.freeze(["def-bilangan-prima"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kon-twin-prime",
                title: "Konjektur Prima Kembar",
                summary: "Ada tak terhingga banyaknya pasangan bilangan prima yang berselisih tepat 2, seperti (3, 5), (11, 13), dan (17, 19).",
                formulaLatex: "\\exists^\\infty p:\\; p \\text{ dan } p+2 \\text{ prima}",
                formulaText: "tak hingga pasangan (p, p+2) keduanya prima",
                note: "Walau jumlah prima sudah terbukti tak hingga oleh Euklides, versi kembarnya masih terbuka.",
                fromIds: Object.freeze(["def-bilangan-prima", "teo-euclid-prima"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kon-riemann",
                title: "Hipotesis Riemann",
                summary: "Seluruh akar tak trivial fungsi zeta Riemann diduga terletak tepat pada garis kritis dengan bagian riil bernilai 1/2.",
                formulaLatex: "\\zeta(s) = 0 \\Rightarrow \\operatorname{Re}(s) = \\frac{1}{2}",
                formulaText: "zeta(s) = 0 => Re(s) = 1/2",
                note: "Salah satu masalah terbuka paling penting karena erat kaitannya dengan distribusi bilangan prima.",
                fromIds: Object.freeze(["def-bilangan-prima"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kon-fermat-dulu",
                title: "Kasus Naik Kelas: Dugaan Fermat (1637-1995)",
                summary: "Selama 358 tahun, pernyataan Fermat bahwa a^n + b^n = c^n tidak punya solusi bilangan bulat positif untuk n > 2 bertahan sebagai konjektur yang sangat terkenal.",
                formulaLatex: "a^n + b^n \\neq c^n \\quad (n > 2)",
                formulaText: "a^n + b^n != c^n (n > 2)",
                note: "Menunjukkan perbedaan dengan hukum sains: Newton disempurnakan Einstein lewat pengamatan dunia nyata, sedangkan konjektur matematika baru naik jadi teorema setelah bukti deduktif selesai.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["teo-fermat-last"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "lema",
        step: 5,
        label: "Lema",
        tier: "Pembuktian",
        tagline: "Batu bata pembuktian: pernyataan kecil yang sudah terbukti, dipakai untuk menopang teorema yang lebih besar.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Poin kita minimal 6; tim C maksimal 3; tim A dan B tidak bisa sama-sama mencapai 6 karena saling bertanding. Masing-masing kecil, tetapi krusial.",
        items: Object.freeze([
            Object.freeze({
                id: "lem-pm-54-43",
                title: "Proposisi *54.43 (Principia Mathematica)",
                summary: "Lema terkenal di Jilid I halaman 379: gabungan dua himpunan yang masing-masing beranggota tepat satu dan saling lepas menghasilkan himpunan beranggota dua.",
                formulaLatex: "(\\alpha \\in 1 \\land \\beta \\in 1 \\land \\alpha \\cap \\beta = \\emptyset) \\Rightarrow \\alpha \\cup \\beta \\in 2",
                formulaText: "|A|=1, |B|=1, A intersect B = empty => |A union B|=2",
                note: "Di bawah lema ini ditulis bahwa ketika penjumlahan selesai didefinisikan, dari sinilah 1 + 1 = 2 akan lahir.",
                fromIds: Object.freeze(["def-dua-russell", "aks-kesamaan", "pro-1-plus-1"]),
                toIds: Object.freeze(["teo-pm-1-plus-1"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "lem-euclid",
                title: "Lema Euklides",
                summary: "Jika bilangan prima p habis membagi hasil kali ab, maka p pasti habis membagi a atau habis membagi b.",
                formulaLatex: "p \\mid ab \\Rightarrow (p \\mid a \\lor p \\mid b)",
                formulaText: "p | ab => (p | a or p | b)",
                note: "Batu bata utama untuk membuktikan keunikan faktorisasi prima.",
                fromIds: Object.freeze(["def-bilangan-prima", "lem-bezout"]),
                toIds: Object.freeze(["teo-fta"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "lem-bezout",
                title: "Identitas Bezout",
                summary: "Untuk dua bilangan bulat a dan b yang tidak keduanya nol, selalu ada bilangan bulat x dan y sehingga ax + by sama dengan FPB(a, b).",
                formulaLatex: "ax + by = \\gcd(a, b)",
                formulaText: "ax + by = gcd(a, b)",
                note: "Tersambung langsung dengan algoritma pembagian Euklides yang juga ada di Math Lab Meteor.",
                fromIds: Object.freeze(["def-bilangan-asli"]),
                toIds: Object.freeze(["lem-euclid"]),
                externalHref: "/math"
            }),
            Object.freeze({
                id: "lem-handshaking",
                title: "Lema Jabat Tangan (Teori Graf)",
                summary: "Jumlah seluruh derajat simpul pada sebuah graf tak berarah selalu tepat dua kali jumlah sisinya.",
                formulaLatex: "\\sum_{v \\in V} \\deg(v) = 2|E|",
                formulaText: "sum deg(v) = 2|E|",
                note: "Setiap sisi menyumbang 1 derajat di masing-masing ujungnya, sehingga totalnya selalu genap.",
                fromIds: Object.freeze([]),
                toIds: Object.freeze(["kor-ganjil-genap-graf"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "lem-rt-poin",
                title: "3 Lema Poin Turnamen 17-an",
                summary: "Tiga langkah kecil dari sisa satu laga (kita vs C; A vs B): (1) poin kita >= 6; (2) poin C <= 3; (3) A dan B tidak bisa sama-sama mencapai 6.",
                formulaLatex: "P_{\\text{kita}} \\ge 6,\\; P_C \\le 3,\\; \\min(P_A, P_B) \\le 4",
                formulaText: "P_kita >= 6, P_C <= 3, min(P_A, P_B) <= 4",
                note: "Diturunkan murni dari aturan poin awal (aksioma turnamen), tidak peduli cuaca atau drama lapangan.",
                fromIds: Object.freeze(["pro-lolos"]),
                toIds: Object.freeze(["teo-rt-lolos"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "teorema",
        step: 6,
        label: "Teorema",
        tier: "Pembuktian",
        tagline: "Proposisi yang sudah terbukti sah lewat rantai langkah logis dari aksioma dan lema. Berlaku mutlak selama aksiomanya dipakai.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Paling banyak hanya satu tim lain yang sanggup menyamai 6 poin kita. Tidak ada skenario yang membuat kita terlempar dari dua besar: pasti lolos.",
        items: Object.freeze([
            Object.freeze({
                id: "teo-pythagoras",
                title: "Teorema Pythagoras",
                summary: "Pada setiap segitiga siku-siku dengan panjang sisi tegak a, b dan sisi miring c, berlaku kuadrat sisi miring sama dengan jumlah kuadrat dua sisi lainnya.",
                formulaLatex: "a^2 + b^2 = c^2",
                formulaText: "a^2 + b^2 = c^2",
                note: "Berlaku mutlak di dalam geometri Euklides datar dan memiliki ratusan cara pembuktian yang saling menguatkan.",
                fromIds: Object.freeze(["def-segitiga-siku", "aks-euclid"]),
                toIds: Object.freeze(["kor-jarak-euclid"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-pm-1-plus-1",
                title: "1 + 1 = 2 (Proposisi *110.643)",
                summary: "Pembuktian final Principia Mathematica di Jilid II halaman 86 yang menegakkan penjumlahan kardinal 1 + 1 = 2 dari logika murni.",
                formulaLatex: "1 + 1 = 2",
                formulaText: "1 + 1 = 2",
                note: "Setelah kerja sepuluh tahun, Russell dan Whitehead menutup pembuktiannya dengan catatan datar: 'The above proposition is occasionally useful.'",
                fromIds: Object.freeze(["def-dua-russell", "def-penjumlahan", "aks-peano", "pro-1-plus-1", "lem-pm-54-43"]),
                toIds: Object.freeze(["kor-aritmetika-dasar"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-euclid-prima",
                title: "Teorema Euklides (Prima Tak Terhingga)",
                summary: "Tidak ada daftar terbatas yang memuat semua bilangan prima. Untuk daftar prima mana pun, selalu ada prima lain di luarnya.",
                formulaLatex: "N = (p_1 p_2 \\cdots p_k) + 1",
                formulaText: "N = (p1 * p2 * ... * pk) + 1",
                note: "Contoh klasik bukti dengan kontradiksi yang tetap utuh lebih dari dua ribu tahun.",
                fromIds: Object.freeze(["def-bilangan-prima"]),
                toIds: Object.freeze(["kon-twin-prime"]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-irrasional-akar2",
                title: "Ketakrasionalan Akar 2",
                summary: "Akar kuadrat dari 2 tidak dapat dinyatakan sebagai pecahan p/q dengan p dan q bilangan bulat.",
                formulaLatex: "\\sqrt{2} \\notin \\mathbb{Q}",
                formulaText: "sqrt(2) not in Q",
                note: "Membuktikan secara mutlak bahwa proposisi awal 'akar 2 rasional' bernilai salah.",
                fromIds: Object.freeze(["pro-akar-2"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-fta",
                title: "Teorema Dasar Aritmetika",
                summary: "Setiap bilangan bulat lebih besar dari 1 dapat difaktorkan menjadi perkalian bilangan-bilangan prima secara unik (mengabaikan urutan).",
                formulaLatex: "n = p_1^{e_1} p_2^{e_2} \\cdots p_k^{e_k}",
                formulaText: "n = p1^e1 * p2^e2 * ... * pk^ek",
                note: "Di Meteor, contoh bukti formal yang diverifikasi mesin juga tersedia di folder proofs/*.lean (algoritma sort, cipher, stack, queue).",
                fromIds: Object.freeze(["def-bilangan-prima", "lem-euclid"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-fermat-last",
                title: "Teorema Terakhir Fermat",
                summary: "Tidak ada tiga bilangan bulat positif a, b, c yang memenuhi persamaan a^n + b^n = c^n untuk bilangan bulat n > 2.",
                formulaLatex: "a^n + b^n \\neq c^n \\quad (n \\ge 3)",
                formulaText: "a^n + b^n != c^n (n >= 3)",
                note: "Resmi naik tangga dari konjektur menjadi teorema setelah pembuktian Andrew Wiles terbit pada tahun 1995.",
                fromIds: Object.freeze(["kon-fermat-dulu"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "teo-bayes",
                title: "Teorema Bayes",
                summary: "Aturan formal untuk memperbarui peluang suatu hipotesis ketika bukti baru masuk.",
                formulaLatex: "P(H \\mid E) = \\frac{P(E \\mid H)\\,P(H)}{P(E)}",
                formulaText: "P(H|E) = P(E|H) * P(H) / P(E)",
                note: "Dapat dicoba langsung secara interaktif pada kalkulator probabilitas di Math Lab Meteor.",
                fromIds: Object.freeze(["aks-kolmogorov"]),
                toIds: Object.freeze([]),
                externalHref: "/math/pt/1"
            }),
            Object.freeze({
                id: "teo-rt-lolos",
                title: "Teorema Pasti Lolos Grup 4 Tim",
                summary: "Menggabungkan tiga lema poin membuktikan tim kita pasti finis di dua besar apa pun hasil laga terakhir.",
                formulaLatex: "\\text{Peringkat akhir} \\in \\{1, 2\\}",
                formulaText: "Peringkat akhir in {1, 2}",
                note: "Menang, seri, kalah, atau hujan deras tidak mengubah hasil karena rantai logikanya tertutup.",
                fromIds: Object.freeze(["pro-lolos", "lem-rt-poin"]),
                toIds: Object.freeze(["kor-rt-istirahat"]),
                externalHref: ""
            })
        ])
    }),
    Object.freeze({
        id: "korolari",
        step: 7,
        label: "Korolari",
        tier: "Turunan",
        tagline: "Konsekuensi praktis yang langsung keluar dari sebuah teorema tanpa perlu kerja pembuktian panjang dari nol.",
        analogyTitle: "Analogi Turnamen 17-an",
        analogy: "Karena status lolos sudah terkunci, pemain inti boleh diistirahatkan dan kiper boleh libur di pertandingan terakhir. Keputusan itu langsung sah sebagai efek turunan.",
        items: Object.freeze([
            Object.freeze({
                id: "kor-jarak-euclid",
                title: "Rumus Jarak Dua Titik",
                summary: "Jarak lurus antara dua titik di bidang Kartesius langsung diperoleh dengan membentuk segitiga siku-siku dari selisih absis dan ordinatnya.",
                formulaLatex: "d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}",
                formulaText: "d = sqrt((x2 - x1)^2 + (y2 - y1)^2)",
                note: "Dipakai di mana-mana, mulai dari navigasi peta hingga algoritma jarak di pembelajaran mesin.",
                fromIds: Object.freeze(["teo-pythagoras"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kor-sudut-segitiga",
                title: "Jumlah Sudut Dalam Segitiga = 180 Derajat",
                summary: "Akibat langsung dari sifat garis sejajar dan postulat paralel Euklides pada bidang datar.",
                formulaLatex: "\\alpha + \\beta + \\gamma = 180^\\circ",
                formulaText: "alpha + beta + gamma = 180 deg",
                note: "Bila pindah ke permukaan bola, total sudut segitiga bisa melebihi 180 derajat karena aksioma ruangnya berubah.",
                fromIds: Object.freeze(["def-garis-sejajar", "aks-euclid"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kor-aritmetika-dasar",
                title: "Penjumlahan Dasar (2 + 2, 3 + 4, ...)",
                summary: "Begitu fondasi penjumlahan dan 1 + 1 = 2 berdiri kokoh, seluruh hitungan penjumlahan bilangan bulat ikut memiliki pijakan yang sah.",
                formulaLatex: "2 + 2 = 4,\\quad 3 + 4 = 7",
                formulaText: "2 + 2 = 4, 3 + 4 = 7",
                note: "Tidak perlu lagi mengulang ratusan halaman pembuktian untuk memakai aritmetika sehari-hari.",
                fromIds: Object.freeze(["def-penjumlahan", "teo-pm-1-plus-1"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kor-ganjil-genap-graf",
                title: "Simpul Berderajat Ganjil Selalu Genap",
                summary: "Pada graf mana pun, banyaknya simpul yang memiliki jumlah koneksi ganjil tidak mungkin berjumlah ganjil.",
                formulaLatex: "|\\{v \\in V : \\deg(v) \\text{ ganjil}\\}| \\equiv 0 \\pmod{2}",
                formulaText: "|{v : deg(v) ganjil}| mod 2 = 0",
                note: "Keluar seketika dari Lema Jabat Tangan karena jumlah total derajat selalu genap.",
                fromIds: Object.freeze(["lem-handshaking"]),
                toIds: Object.freeze([]),
                externalHref: ""
            }),
            Object.freeze({
                id: "kor-rt-istirahat",
                title: "Pemain Inti Boleh Istirahat",
                summary: "Keputusan taktis untuk menurunkan pemain cadangan di laga terakhir menjadi aman karena tiket dua besar sudah dijamin oleh teorema.",
                formulaLatex: "\\text{Lolos} \\Rightarrow \\text{Rotasi Aman}",
                formulaText: "Lolos => Rotasi Aman",
                note: "Keyakinan yang sudah berdiri kokoh dapat langsung dipakai untuk mengambil keputusan tanpa ragu.",
                fromIds: Object.freeze(["teo-rt-lolos"]),
                toIds: Object.freeze([]),
                externalHref: ""
            })
        ])
    })
]);

export function findRung(rungId) {
    return LADDER_RUNGS.find((r) => r.id === rungId) || null;
}

export function findItem(itemId) {
    for (const rung of LADDER_RUNGS) {
        const item = rung.items.find((entry) => entry.id === itemId);
        if (item) return { rung, item };
    }
    return null;
}

export function validateLadderGraph(rungs = LADDER_RUNGS) {
    const errors = [];
    const itemIds = new Set();
    const rungIds = new Set();

    for (const rung of rungs) {
        if (rungIds.has(rung.id)) errors.push(`duplicate rung id: ${rung.id}`);
        rungIds.add(rung.id);
        for (const item of rung.items) {
            if (itemIds.has(item.id)) errors.push(`duplicate item id: ${item.id}`);
            itemIds.add(item.id);
        }
    }

    for (const rung of rungs) {
        for (const item of rung.items) {
            for (const target of [...item.fromIds, ...item.toIds]) {
                if (target === item.id) errors.push(`self link: ${item.id}`);
                if (!itemIds.has(target)) errors.push(`broken link: ${item.id} -> ${target}`);
            }
        }
    }

    return { valid: errors.length === 0, errors };
}
