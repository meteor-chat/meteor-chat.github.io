import { getLandmarkFormula } from "./math-landmark-formulas.js";

export const SCIENTIST_GROUPS = [
    "Komputasi & AI",
    "Kalkulus & Aljabar",
    "Statistika & ML",
    "Geometri & Bilangan",
    "Fisika, Kimia & Ekonomi"
];

export const SCIENTISTS = [
    {
        slug: "isaac-newton",
        name: "Sir Isaac Newton",
        shortName: "Isaac Newton",
        years: "1643–1727",
        group: "Kalkulus & Aljabar",
        field: "Kalkulus, Mekanika & Gravitasi",
        bio: "Merumuskan hukum gerak, gravitasi semesta, hukum pendinginan, serta Teorema Dasar Kalkulus dalam Principia (1687) dan De analysi (1669).",
        initials: "IN",
        accent: "#c084fc",
        portrait: "./assets/scientists/isaac-newton.webp",
        contributions: [
            { id: 16, role: "Perumus Kalkulus (c. 1666)", source: "De analysi (1669)" },
            { id: 17, role: "Perumus Kalkulus (c. 1666)", source: "De analysi (1669)" },
            { landmarkKey: "newton-gravity", role: "Gravitasi Kuadrat Terbalik (1687)", source: "Principia Mathematica, Buku I & III" },
            { landmarkKey: "newton-second-law", role: "Hukum II Momentum (1687)", source: "Principia Mathematica, Axioms Lex II" },
            { landmarkKey: "newton-cooling", role: "Laju Pendinginan Benda (1701)", source: "Phil. Trans. R. Soc. Vol. 22 (1701)" }
        ],
        formulas: [16, 17]
    },
    {
        slug: "archimedes",
        name: "Archimedes dari Syracuse",
        shortName: "Archimedes",
        years: "c. 287–212 SM",
        group: "Geometri & Bilangan",
        field: "Geometri, Hidrostatika & π",
        bio: "Merintis aproksimasi poligon π, membuktikan volume & luas permukaan bola, serta merumuskan hukum gaya apung dan kesetimbangan tuas.",
        initials: "AR",
        accent: "#5eead4",
        portrait: "./assets/scientists/archimedes.webp",
        contributions: [
            { id: 21, role: "Algoritma Batas π (c. 250 SM)", source: "Measurement of a Circle" },
            { landmarkKey: "archimedes-sphere", role: "Rasio 2:3 Bola & Tabung (c. 225 SM)", source: "On the Sphere and Cylinder" },
            { landmarkKey: "archimedes-buoyancy", role: "Prinsip Gaya Apung (c. 246 SM)", source: "On Floating Bodies, Buku I" },
            { landmarkKey: "archimedes-lever", role: "Hukum Tuas & Titik Berat", source: "On the Equilibrium of Planes, Buku I" }
        ],
        formulas: [21]
    },
    {
        slug: "carl-gauss",
        name: "Carl Friedrich Gauss",
        shortName: "Carl Gauss",
        years: "1777–1855",
        group: "Statistika & ML",
        field: "Statistika, Aljabar & Elektrodinamika",
        bio: "Mengembangkan teori Ordinary Least Squares (1809), penaksir n − 1 (1823), distribusi galat Gaussian (1809), serta hukum fluks medan listrik (1835).",
        initials: "CG",
        accent: "#38bdf8",
        portrait: "./assets/scientists/carl-gauss.webp",
        contributions: [
            { id: 11, role: "Penurun Pembagi n − 1 (1823)", source: "Theoria combinationis (1823)" },
            { id: 39, role: "Kuadrat Terkecil / OLS (1809)", source: "Theoria motus (1809)" },
            { landmarkKey: "gauss-normal", role: "Fungsi Kepadatan Galat (1809)", source: "Theoria motus (1809, §177)" },
            { landmarkKey: "gauss-law", role: "Hukum Fluks Elektrostatika (1835)", source: "Carl Friedrich Gauss Werke Vol. 5" }
        ],
        formulas: [11, 39]
    },
    {
        slug: "karl-pearson",
        name: "Karl Pearson",
        shortName: "Karl Pearson",
        years: "1857–1936",
        group: "Statistika & ML",
        field: "Statistika Matematis & Biometrika",
        bio: "Mencetuskan istilah standard deviation & simbol σ (1893), merumuskan korelasi produk-momen r (1895), dan menciptakan uji chi-kuadrat (1900).",
        initials: "KP",
        accent: "#34d399",
        portrait: "./assets/scientists/karl-pearson.webp",
        contributions: [
            { id: 10, role: "Istilah & Simbol σ (1893)", source: "Phil. Trans. R. Soc. A (1894)" },
            { id: 11, role: "Standardisasi Notasi (1894)", source: "Phil. Trans. R. Soc. A (1894)" },
            { landmarkKey: "pearson-correlation", role: "Korelasi Produk-Momen (1895)", source: "Phil. Trans. R. Soc. A Vol. 186 (1895)" },
            { landmarkKey: "pearson-chisq", role: "Uji Goodness-of-Fit χ² (1900)", source: "Philosophical Magazine Vol. 50 (1900)" }
        ],
        formulas: [10, 11]
    },
    {
        slug: "pierre-laplace",
        name: "Pierre-Simon Laplace",
        shortName: "Pierre Laplace",
        years: "1749–1827",
        group: "Statistika & ML",
        field: "Probabilitas, Potensial & Transformasi",
        bio: "Menuliskan bentuk modern Teorema Bayes (1774), mengembangkan persamaan potensial harmonik, metode transformasi integral (1785), serta Teorema Limit Pusat (1810).",
        initials: "PL",
        accent: "#34d399",
        portrait: "./assets/scientists/pierre-laplace.webp",
        contributions: [
            { id: 12, role: "Perumus Bentuk Modern (1774)", source: "Mémoire (1774) & Théorie analytique (1812)" },
            { landmarkKey: "gauss-normal", role: "Integral √π (1782) & CLT (1810)", source: "Théorie analytique des probabilités" },
            { landmarkKey: "laplace-equation", role: "Persamaan Potensial Harmonik", source: "Traité de mécanique céleste (1799)" },
            { landmarkKey: "laplace-transform", role: "Metode Transformasi Integral (1785)", source: "Mém. Acad. Roy. Sci. (1785)" }
        ],
        formulas: [12]
    },
    {
        slug: "john-holland",
        name: "John Henry Holland",
        shortName: "John Holland",
        years: "1929–2015",
        group: "Komputasi & AI",
        field: "Algoritma Genetika",
        bio: "Merumuskan algoritma genetika berbasis representasi biner, seleksi proporsional fitness, dan operator crossover dalam Adaptation in Natural and Artificial Systems (1975).",
        initials: "JH",
        accent: "#38bdf8",
        portrait: null,
        contributions: [
            { id: 1, role: "Representasi Biner (1975)", source: "Adaptation in Natural & Artificial Systems" },
            { id: 4, role: "Seleksi Proporsional (1975)", source: "Adaptation in Natural & Artificial Systems" },
            { id: 7, role: "Operator Crossover (1975)", source: "Adaptation in Natural & Artificial Systems" }
        ],
        formulas: [1, 4, 7]
    },
    {
        slug: "gottfried-leibniz",
        name: "Gottfried Wilhelm Leibniz",
        shortName: "Gottfried Leibniz",
        years: "1646–1716",
        group: "Kalkulus & Aljabar",
        field: "Notasi Kalkulus & Deret Tak Hingga",
        bio: "Mengembangkan notasi ∫ dan dx, menerbitkan sistematisasi kalkulus diferensial/integral (1684–1693), serta menemukan deret konvergensi π/4 di Eropa (1674).",
        initials: "GL",
        accent: "#a855f7",
        portrait: "./assets/scientists/gottfried-leibniz.webp",
        contributions: [
            { id: 16, role: "Notasi & Bukti Analitik (1684–1693)", source: "Acta Eruditorum (1693)" },
            { id: 17, role: "Notasi ∫ & dx Modern (1684–1693)", source: "Acta Eruditorum (1693)" },
            { landmarkKey: "leibniz-pi", role: "Deret Leibniz π/4 (1674/1682)", source: "Acta Eruditorum (1682)" }
        ],
        formulas: [16, 17]
    },
    {
        slug: "augustin-cauchy",
        name: "Augustin-Louis Cauchy",
        shortName: "Augustin Cauchy",
        years: "1789–1857",
        group: "Kalkulus & Aljabar",
        field: "Analisis Real, Aljabar & Determinan",
        bio: "Membuktikan Teorema Nilai Rata-Rata integral (1823), teorema perkalian determinan (1812), serta pertidaksamaan Cauchy–Schwarz untuk jumlahan diskrit (1821).",
        initials: "AC",
        accent: "#93c5fd",
        portrait: "./assets/scientists/augustin-cauchy.webp",
        contributions: [
            { id: 18, role: "Pembukti MVT Integral (1823)", source: "Résumé des leçons (1823)" },
            { id: 20, role: "Bukti Determinan Perkalian (1812)", source: "Académie des Sciences, 30 Nov 1812" },
            { landmarkKey: "cauchy-schwarz", role: "Pertidaksamaan Jumlah Diskrit (1821)", source: "Cours d'analyse (1821, Note II)" }
        ],
        formulas: [18, 20]
    },
    {
        slug: "euclid",
        name: "Euklides dari Iskandariyah",
        shortName: "Euklides",
        years: "c. 300 SM",
        group: "Geometri & Bilangan",
        field: "Aksioma Geometri & Teori Bilangan",
        bio: "Menyajikan bukti deduktif tertua Teorema Pythagoras (Elements I.47), ketakhinggaan bilangan prima (IX.20), serta algoritma FPB Euklides (VII.2).",
        initials: "EU",
        accent: "#2dd4bf",
        portrait: "./assets/scientists/euclid.webp",
        contributions: [
            { id: 14, role: "Bukti Deduktif Tertua (c. 300 SM)", source: "Elements, Buku I Prop. 47" },
            { id: 22, role: "Bukti Prima Tak Hingga (c. 300 SM)", source: "Elements, Buku IX Prop. 20" },
            { landmarkKey: "euclid-gcd", role: "Algoritma FPB Euklides (c. 300 SM)", source: "Elements, Buku VII Prop. 2" }
        ],
        formulas: [14, 22]
    },
    {
        slug: "blaise-pascal",
        name: "Blaise Pascal",
        shortName: "Blaise Pascal",
        years: "1623–1662",
        group: "Geometri & Bilangan",
        field: "Kombinatorika, Peluang & Hidrostatika",
        bio: "Menyusun risalah Segitiga Aritmetika (1654), merumuskan hukum kesetimbangan tekanan fluida (1653), dan bersama Fermat meletakkan dasar teori peluang.",
        initials: "BP",
        accent: "#fda4af",
        portrait: "./assets/scientists/blaise-pascal.webp",
        contributions: [
            { id: 13, role: "Pemopuler & Peluang (1654)", source: "Traité du triangle arithmétique" },
            { landmarkKey: "pascal-law", role: "Hukum Tekanan Fluida (1653)", source: "Traité de l'équilibre des liqueurs (1663)" },
            { landmarkKey: "pascal-identity", role: "Perlakuan Deduktif Segitiga (1654)", source: "Traité du triangle arithmétique (1665)" }
        ],
        formulas: [13]
    },
    {
        slug: "jakob-bernoulli",
        name: "Jakob Bernoulli",
        shortName: "Jakob Bernoulli",
        years: "1654–1705",
        group: "Geometri & Bilangan",
        field: "Kombinatorika, Peluang & Konstanta e",
        bio: "Menemukan konstanta e dari limit bunga majemuk (1683), merumuskan kombinasi pengulangan serta distribusi binomial dalam Ars Conjectandi (1713).",
        initials: "JB",
        accent: "#fda4af",
        portrait: "./assets/scientists/jakob-bernoulli.webp",
        contributions: [
            { id: 19, role: "Perumus Sistematis (1713)", source: "Ars Conjectandi, Bag. II Bab 5 (1713)" },
            { landmarkKey: "bernoulli-e", role: "Penemu Limit Konstanta e (1683)", source: "Studi bunga majemuk kontinu (1683)" },
            { landmarkKey: "bernoulli-binomial", role: "Percobaan & Distribusi Binomial", source: "Ars Conjectandi (1713)" }
        ],
        formulas: [19]
    },
    {
        slug: "ludwig-boltzmann",
        name: "Ludwig Boltzmann",
        shortName: "Ludwig Boltzmann",
        years: "1844–1906",
        group: "Komputasi & AI",
        field: "Mekanika Statistik & Termodinamika",
        bio: "Menemukan distribusi probabilitas energi termal (1868), relasi entropi S ∝ ln W (1877), dan pembuktian teoretis hukum radiasi T⁴ Stefan–Boltzmann (1884).",
        initials: "LB",
        accent: "#38bdf8",
        portrait: "./assets/scientists/ludwig-boltzmann.webp",
        contributions: [
            { id: 38, role: "Faktor Termal exp(−ΔE/kT) (1868)", source: "Studien über das Gleichgewicht (1868)" },
            { landmarkKey: "boltzmann-entropy", role: "Entropi Statistik S ∝ ln W (1877)", source: "Sitzungsberichte Vol. 76 (1877)" },
            { landmarkKey: "stefan-boltzmann", role: "Deduksi Radiasi Benda Hitam (1884)", source: "Ann. Phys. Chem. (1884)" }
        ],
        formulas: [38]
    },
    {
        slug: "jacques-binet",
        name: "Jacques Philippe Marie Binet",
        shortName: "Jacques Binet",
        years: "1786–1856",
        group: "Kalkulus & Aljabar",
        field: "Aljabar Determinan & Barisan",
        bio: "Mempresentasikan identitas perkalian determinan (30 November 1812) serta menerbitkan formula analitik tertutup suku Fibonacci pada 1843.",
        initials: "JB",
        accent: "#93c5fd",
        portrait: null,
        contributions: [
            { id: 20, role: "Teorema Perkalian Determinan (1812)", source: "Académie des Sciences, 30 Nov 1812" },
            { landmarkKey: "binet-fibonacci", role: "Publikasi Bentuk Tertutup (1843)", source: "Comptes Rendus (1843)" }
        ],
        formulas: [20]
    },
    {
        slug: "linus-pauling",
        name: "Linus Carl Pauling",
        shortName: "Linus Pauling",
        years: "1901–1994",
        group: "Fisika, Kimia & Ekonomi",
        field: "Ikatan Kimia & Keelektronegatifan",
        bio: "Memperkenalkan skala keelektronegatifan χ (1932) dan rumus empiris persentase karakter ionik ikatan dalam The Nature of the Chemical Bond (1939).",
        initials: "LP",
        accent: "#5eead4",
        portrait: "./assets/scientists/linus-pauling.webp",
        contributions: [
            { id: 41, role: "Perumus Skala χ (1932)", source: "J. Am. Chem. Soc. 54 (1932)" },
            { landmarkKey: "pauling-ionic", role: "Karakter Ionik Ikatan (1939)", source: "The Nature of the Chemical Bond (1939)" }
        ],
        formulas: [41]
    },
    {
        slug: "eratosthenes",
        name: "Eratosthenes dari Kirene",
        shortName: "Eratosthenes",
        years: "c. 276–194 SM",
        group: "Geometri & Bilangan",
        field: "Teori Bilangan & Geodesi Awal",
        bio: "Merancang algoritma Saringan Prima dan mengukur keliling Bumi dengan selisih sudut bayangan matahari di Aleksandria–Syene (c. 240 SM).",
        initials: "ER",
        accent: "#2dd4bf",
        portrait: null,
        contributions: [
            { id: 22, role: "Algoritma Saringan Prima (c. 240 SM)", source: "Dikutip Nicomachus (Intro. to Arithmetic)" },
            { landmarkKey: "eratosthenes-earth", role: "Pengukuran Keliling Bumi (c. 240 SM)", source: "Dikutip Cleomedes (Circular Motions)" }
        ],
        formulas: [22]
    },
    {
        slug: "vilfredo-pareto",
        name: "Vilfredo Pareto",
        shortName: "Vilfredo Pareto",
        years: "1848–1923",
        group: "Komputasi & AI",
        field: "Optimasi Multi-Objektif & Distribusi",
        bio: "Mendefinisikan distribusi hukum pangkat kekayaan dalam Cours d'économie politique (1896) dan efisiensi dominasi Pareto (1906).",
        initials: "VP",
        accent: "#38bdf8",
        portrait: "./assets/scientists/vilfredo-pareto.webp",
        contributions: [
            { id: 8, role: "Konsep Efisiensi Pareto (1896–1906)", source: "Manuale di economia politica (1906)" },
            { landmarkKey: "pareto-distribution", role: "Hukum Pangkat Pareto (1896)", source: "Cours d'économie politique (1896)" }
        ],
        formulas: [8]
    },
    {
        slug: "pierre-verhulst",
        name: "Pierre François Verhulst",
        shortName: "Pierre Verhulst",
        years: "1804–1849",
        group: "Statistika & ML",
        field: "Model Pertumbuhan Logistik",
        bio: "Merumuskan persamaan diferensial logistik terbatas kapasitas dukung K dan solusi kurva sigmoidnya pada tahun 1838.",
        initials: "PV",
        accent: "#38bdf8",
        portrait: "./assets/scientists/pierre-verhulst.webp",
        contributions: [
            { id: 40, role: "Perumus Kurva Logistik (1838)", source: "Corresp. Math. Phys. (1838)" },
            { landmarkKey: "verhulst-logistic", role: "PDB Pertumbuhan Logistik (1838)", source: "Corresp. Math. Phys. Vol. 10 (1838)" }
        ],
        formulas: [40]
    },
    {
        slug: "david-cox",
        name: "Sir David Cox",
        shortName: "David Cox",
        years: "1924–2022",
        group: "Statistika & ML",
        field: "Regresi Logistik & Analisis Kesintasan",
        bio: "Mengembangkan kerangka Regresi Logistik biner (1958) dan model hazard proporsional semi-parametrik (1972) dalam biostatistika.",
        initials: "DC",
        accent: "#38bdf8",
        portrait: null,
        contributions: [
            { id: 40, role: "Model Regresi Logistik (1958)", source: "J. R. Stat. Soc. B 20 (1958)" },
            { landmarkKey: "cox-hazards", role: "Model Hazard Proporsional (1972)", source: "J. R. Stat. Soc. B 34 (1972)" }
        ],
        formulas: [40]
    },
    {
        slug: "lord-kelvin",
        name: "Lord Kelvin (William Thomson)",
        shortName: "Lord Kelvin",
        years: "1824–1907",
        group: "Fisika, Kimia & Ekonomi",
        field: "Termodinamika & Skala Mutlak",
        bio: "Menetapkan skala suhu mutlak Kelvin (1848) berpangkal nol mutlak (−273,15 °C) dan merumuskan efisiensi mesin kalor berbasis suhu absolut.",
        initials: "LK",
        accent: "#fb923c",
        portrait: "./assets/scientists/lord-kelvin.webp",
        contributions: [
            { id: 36, role: "Skala Suhu Mutlak K (1848)", source: "On an Absolute Thermometric Scale (1848)" },
            { landmarkKey: "kelvin-carnot", role: "Efisiensi Tandon Suhu Mutlak", source: "Skala Mutlak (1848) atas Carnot (1824)" }
        ],
        formulas: [36]
    },
    {
        slug: "irving-fisher",
        name: "Irving Fisher",
        shortName: "Irving Fisher",
        years: "1867–1947",
        group: "Fisika, Kimia & Ekonomi",
        field: "Ekonomi NPV & Suku Bunga",
        bio: "Memformalkan teori Net Present Value (1907) serta Persamaan Fisher yang memisahkan suku bunga riil dan inflasi dalam The Theory of Interest (1930).",
        initials: "IF",
        accent: "#c7d2fe",
        portrait: "./assets/scientists/irving-fisher.webp",
        contributions: [
            { id: 37, role: "Formalisasi Ekonomi NPV (1907)", source: "The Rate of Interest (1907)" },
            { landmarkKey: "fisher-equation", role: "Relasi Bunga Riil & Inflasi (1930)", source: "The Theory of Interest (1930)" }
        ],
        formulas: [37]
    },
    {
        slug: "virahanka",
        name: "Virahanka",
        shortName: "Virahanka",
        years: "abad ke-6–8 M",
        group: "Geometri & Bilangan",
        field: "Perumus Rekursi Prosodi",
        bio: "Matematikawan India yang paling awal merumuskan aturan rekursif eksplisit Fₙ = Fₙ₋₁ + Fₙ₋₂ dalam kajian metrum suku kata Sanskerta (melanjutkan kajian awal Pingala c. 200 SM).",
        initials: "VH",
        accent: "#fbbf24",
        portrait: null,
        contributions: [
            { id: 42, role: "Perumus Rekursi Pertama", source: "Risalah prosodi Sanskerta (abad 6–8 M)" },
            { landmarkKey: "binet-fibonacci", role: "Dasar Rekursi Barisan", source: "Bentuk tertutup datang kemudian (de Moivre 1718)" }
        ],
        formulas: [42]
    },
    {
        slug: "leonardo-fibonacci",
        name: "Leonardo Fibonacci",
        shortName: "Leonardo Fibonacci",
        years: "c. 1170–1250",
        group: "Geometri & Bilangan",
        field: "Pengenal Barisan ke Eropa",
        bio: "Memperkenalkan barisan rekursif lewat soal populasi kelinci dalam Liber Abaci (1202) setelah berabad-abad ditemukan di India (Pingala, Virahanka, Hemachandra); dinamai 'Fibonacci' oleh Édouard Lucas (1870-an).",
        initials: "LF",
        accent: "#fbbf24",
        portrait: null,
        contributions: [
            { id: 42, role: "Pengenal ke Eropa (1202)", source: "Liber Abaci (1202; dinamai Lucas 1870-an)" },
            { landmarkKey: "binet-fibonacci", role: "Barisan Rujukan (1202)", source: "Formula tertutup oleh de Moivre (1718) & Binet (1843)" }
        ],
        formulas: [42]
    },
    {
        slug: "john-slater",
        name: "John Clarke Slater",
        shortName: "John C. Slater",
        years: "1900–1976",
        group: "Fisika, Kimia & Ekonomi",
        field: "Fisika Atom & Kimia Kuantum",
        bio: "Merumuskan Aturan Slater untuk konstanta perisai elektron S dan muatan inti efektif Z_eff = Z − S dalam makalah Physical Review (1930).",
        initials: "JS",
        accent: "#5eead4",
        portrait: "./assets/scientists/john-slater.webp",
        contributions: [
            { id: 41, role: "Perumus Z_eff = Z − S (1930)", source: "Physical Review 36, 57 (1930)" }
        ],
        formulas: [41]
    },
    {
        slug: "democritus",
        name: "Democritus dari Abdera",
        shortName: "Democritus",
        years: "c. 460–370 SM",
        group: "Geometri & Bilangan",
        field: "Geometri Awal & Atomisme",
        bio: "Penemu pertama bahwa volume kerucut sama dengan sepertiga volume tabung beralas dan bertinggi sama, sebagaimana dicatat eksplisit oleh Archimedes dalam The Method.",
        initials: "DM",
        accent: "#5eead4",
        portrait: "./assets/scientists/democritus.webp",
        contributions: [
            { id: 24, role: "Penemu Relasi 1/3 Tabung", source: "Dikutip Archimedes (The Method)" }
        ],
        formulas: [24]
    },
    {
        slug: "eudoxus",
        name: "Eudoxus dari Cnidus",
        shortName: "Eudoxus",
        years: "c. 390–340 SM",
        group: "Geometri & Bilangan",
        field: "Metode Ekshausi",
        bio: "Pematematikawan pertama yang menyusun pembuktian rigor untuk rumus volume kerucut V = (1/3)πr²t menggunakan metode ekshausi.",
        initials: "EX",
        accent: "#2dd4bf",
        portrait: null,
        contributions: [
            { id: 24, role: "Pembukti Pertama (Exhaustion)", source: "Dikutip Archimedes (Sphere & Cylinder)" }
        ],
        formulas: [24]
    },
    {
        slug: "levi-ben-gerson",
        name: "Levi ben Gerson (Gersonides)",
        shortName: "Levi ben Gerson",
        years: "1288–1344",
        group: "Geometri & Bilangan",
        field: "Kombinatorika & Induksi",
        bio: "Menuliskan rumus eksplisit permutasi dan kombinasi C(n, k) serta pembuktiannya dengan induksi matematis dalam Maaseh Hoshev (1321).",
        initials: "LG",
        accent: "#fda4af",
        portrait: null,
        contributions: [
            { id: 13, role: "Perumus & Bukti Induksi (1321)", source: "Maaseh Hoshev (1321)" }
        ],
        formulas: [13]
    },
    {
        slug: "thomas-bayes",
        name: "Thomas Bayes",
        shortName: "Thomas Bayes",
        years: "1701–1761",
        group: "Statistika & ML",
        field: "Probabilitas Invers",
        bio: "Merumuskan kasus awal probabilitas invers melalui integral geometris yang disunting Richard Price dan dibacakan anumerta di Royal Society (1763).",
        initials: "TB",
        accent: "#34d399",
        portrait: "./assets/scientists/thomas-bayes.webp",
        contributions: [
            { id: 12, role: "Kasus Khusus Invers (1763)", source: "Essay (disunting R. Price, 1763)" }
        ],
        formulas: [12]
    },
    {
        slug: "baudhayana",
        name: "Baudhayana",
        shortName: "Baudhayana",
        years: "c. 800 SM",
        group: "Geometri & Bilangan",
        field: "Geometri Śulbasūtra",
        bio: "Menuliskan secara eksplisit relasi kuadrat sisi segitiga siku-siku dan diagonal persegi panjang dalam Baudhayana Śulbasūtra, jauh sebelum era Pythagoras.",
        initials: "BD",
        accent: "#fbbf24",
        portrait: null,
        contributions: [
            { id: 14, role: "Pernyataan Tertulis Awal", source: "Baudhayana Śulbasūtra (c. 800 SM)" }
        ],
        formulas: [14]
    },
    {
        slug: "pythagoras",
        name: "Pythagoras dari Samos",
        shortName: "Pythagoras",
        years: "c. 570–495 SM",
        group: "Geometri & Bilangan",
        field: "Tradisi Geometri Yunani",
        bio: "Tokoh yang secara tradisional dikaitkan dengan teorema segitiga siku-siku di Barat, meski tripelnya telah dicatat di tablet Babilonia Plimpton 322 dan dibuktikan Euklides (I.47).",
        initials: "PY",
        accent: "#fbbf24",
        portrait: "./assets/scientists/pythagoras.webp",
        contributions: [
            { id: 14, role: "Atribusi Tradisional Yunani", source: "Tradisi klasik (pra-bukti Euklides)" }
        ],
        formulas: [14]
    },
    {
        slug: "johann-bernoulli",
        name: "Johann Bernoulli",
        shortName: "Johann Bernoulli",
        years: "1667–1748",
        group: "Kalkulus & Aljabar",
        field: "Kalkulus Limit Tak Tentu",
        bio: "Penemu asli kaidah turunan untuk limit bentuk tak tentu 0/0 dan ∞/∞, yang ia kirimkan ke l'Hôpital melalui surat tertanggal 22 Juli 1694.",
        initials: "JB",
        accent: "#c084fc",
        portrait: "./assets/scientists/johann-bernoulli.webp",
        contributions: [
            { id: 15, role: "Penemu Asli (1694)", source: "Surat ke l'Hôpital, 22 Jul 1694" }
        ],
        formulas: [15]
    },
    {
        slug: "guillaume-lhopital",
        name: "Guillaume de l'Hôpital",
        shortName: "Guillaume l'Hôpital",
        years: "1661–1704",
        group: "Kalkulus & Aljabar",
        field: "Buku Ajar Kalkulus Pertama",
        bio: "Penerbit pertama kaidah limit tak tentu dalam buku ajar kalkulus diferensial perdana (1696), berdasarkan kesepakatan kontrak eksklusif dengan Johann Bernoulli.",
        initials: "GH",
        accent: "#d8b4fe",
        portrait: "./assets/scientists/guillaume-lhopital.webp",
        contributions: [
            { id: 15, role: "Penerbit Pertama (1696)", source: "Analyse des Infiniment Petits (1696)" }
        ],
        formulas: [15]
    },
    {
        slug: "adrien-legendre",
        name: "Adrien-Marie Legendre",
        shortName: "Adrien Legendre",
        years: "1752–1833",
        group: "Statistika & ML",
        field: "Metode Kuadrat Terkecil",
        bio: "Pertama kali memublikasikan metode kuadrat terkecil (OLS) di lampiran Nouvelles méthodes pour la détermination des orbites des comètes (1805).",
        initials: "AL",
        accent: "#60a5fa",
        portrait: "./assets/scientists/adrien-legendre.webp",
        contributions: [
            { id: 39, role: "Publikasi OLS Pertama (1805)", source: "Nouvelles méthodes (1805)" }
        ],
        formulas: [39]
    },
    {
        slug: "friedrich-bessel",
        name: "Friedrich Wilhelm Bessel",
        shortName: "Friedrich Bessel",
        years: "1784–1846",
        group: "Statistika & ML",
        field: "Koreksi Sampel (n − 1)",
        bio: "Memopulerkan penggunaan pembagi n − 1 dalam analisis galat pengukuran astronomi dan geodesi (1838), yang kini dikenal sebagai Koreksi Bessel.",
        initials: "FB",
        accent: "#10b981",
        portrait: "./assets/scientists/friedrich-bessel.webp",
        contributions: [
            { id: 11, role: "Pemopuler Koreksi n − 1 (1838)", source: "Analisis galat astronomi (1838)" }
        ],
        formulas: [11]
    },
    {
        slug: "kalyanmoy-deb",
        name: "Kalyanmoy Deb",
        shortName: "Kalyanmoy Deb",
        years: "1962–kini",
        group: "Komputasi & AI",
        field: "Algoritma NSGA-II",
        bio: "Merancang algoritma Fast Non-Dominated Sorting (NSGA-II) bersama Pratap, Agarwal, dan Meyarivan (2002) dengan pelacakan n_p dan S_p.",
        initials: "KD",
        accent: "#38bdf8",
        portrait: null,
        contributions: [
            { id: 9, role: "Perancang NSGA-II (2002)", source: "IEEE Trans. Evol. Comput. (2002)" }
        ],
        formulas: [9]
    },
    {
        slug: "nicholas-metropolis",
        name: "Nicholas Metropolis",
        shortName: "Nicholas Metropolis",
        years: "1915–1999",
        group: "Komputasi & AI",
        field: "Kriteria Penerimaan Monte Carlo",
        bio: "Memimpin tim (bersama A. Rosenbluth, M. Rosenbluth, A. Teller, E. Teller, 1953) yang merumuskan kriteria penerimaan probabilistik P = exp(−ΔE / T).",
        initials: "NM",
        accent: "#38bdf8",
        portrait: "./assets/scientists/nicholas-metropolis.webp",
        contributions: [
            { id: 38, role: "Kriteria Penerimaan (1953)", source: "J. Chem. Phys. 21 (1953, dkk.)" }
        ],
        formulas: [38]
    },
    {
        slug: "scott-kirkpatrick",
        name: "Scott Kirkpatrick",
        shortName: "Scott Kirkpatrick",
        years: "1941–kini",
        group: "Komputasi & AI",
        field: "Simulated Annealing",
        bio: "Bersama C. D. Gelatt Jr. dan M. P. Vecchi (1983), serta Vladimír Černý secara independen (1985), mengadaptasi kriteria Metropolis menjadi algoritma optimasi Simulated Annealing.",
        initials: "SK",
        accent: "#38bdf8",
        portrait: null,
        contributions: [
            { id: 38, role: "Simulated Annealing (1983)", source: "Science 220 (1983, dkk.)" }
        ],
        formulas: [38]
    },
    {
        slug: "daniel-fahrenheit",
        name: "Daniel Gabriel Fahrenheit",
        shortName: "Daniel Fahrenheit",
        years: "1686–1736",
        group: "Fisika, Kimia & Ekonomi",
        field: "Termometri Skala °F",
        bio: "Merumuskan skala suhu Fahrenheit (1724) dengan titik beku air 32 °F dan titik didih 212 °F; tidak ada potret kontemporer yang terbukti otentik sehingga memakai monogram.",
        initials: "DF",
        accent: "#fdba74",
        portrait: null,
        contributions: [
            { id: 36, role: "Skala Fahrenheit °F (1724)", source: "Phil. Trans. R. Soc. (1724)" }
        ],
        formulas: [36]
    },
    {
        slug: "rene-reaumur",
        name: "René Antoine Ferchault de Réaumur",
        shortName: "René de Réaumur",
        years: "1683–1757",
        group: "Fisika, Kimia & Ekonomi",
        field: "Termometri Skala °Ré",
        bio: "Memperkenalkan skala termometer oktogesimal 0 °Ré (beku) hingga 80 °Ré (didih) pada tahun 1730.",
        initials: "RR",
        accent: "#fdba74",
        portrait: "./assets/scientists/rene-reaumur.webp",
        contributions: [
            { id: 36, role: "Skala Réaumur °Ré (1730)", source: "Mém. Acad. Roy. Sci. (1730)" }
        ],
        formulas: [36]
    },
    {
        slug: "anders-celsius",
        name: "Anders Celsius",
        shortName: "Anders Celsius",
        years: "1701–1744",
        group: "Fisika, Kimia & Ekonomi",
        field: "Termometri Skala °C",
        bio: "Menyusun skala 100 derajat centigrade (1742, awalnya 0° titik didih dan 100° titik beku) yang kemudian dibalik ke bentuk 0–100 °C oleh J.-P. Christin (1743) dan C. Linnaeus (1745).",
        initials: "AC",
        accent: "#fdba74",
        portrait: "./assets/scientists/anders-celsius.webp",
        contributions: [
            { id: 36, role: "Skala Centigrade (1742)", source: "KVA Handlingar (1742; dibalik 1743–45)" }
        ],
        formulas: [36]
    },
    {
        slug: "martin-faustmann",
        name: "Martin Faustmann",
        shortName: "Martin Faustmann",
        years: "1822–1876",
        group: "Fisika, Kimia & Ekonomi",
        field: "Model DCF & NPV Pertama",
        bio: "Merumuskan aplikasi matematis penuh pertama dari Discounted Cash Flow / Net Present Value pada valuasi aset kehutanan tahun 1849.",
        initials: "MF",
        accent: "#c7d2fe",
        portrait: null,
        contributions: [
            { id: 37, role: "Model DCF/NPV Pertama (1849)", source: "AFuJZ (Desember 1849)" }
        ],
        formulas: [37]
    }
];

const SCIENTIST_BY_SLUG = new Map(SCIENTISTS.map((s) => [s.slug, s]));
const SCIENTISTS_BY_FORMULA = new Map();
const SCIENTISTS_BY_LANDMARK = new Map();

for (const scientist of SCIENTISTS) {
    for (const id of scientist.formulas) {
        if (!SCIENTISTS_BY_FORMULA.has(id)) {
            SCIENTISTS_BY_FORMULA.set(id, []);
        }
        SCIENTISTS_BY_FORMULA.get(id).push(scientist);
    }
    for (const contrib of scientist.contributions || []) {
        if (contrib.landmarkKey) {
            if (!SCIENTISTS_BY_LANDMARK.has(contrib.landmarkKey)) {
                SCIENTISTS_BY_LANDMARK.set(contrib.landmarkKey, []);
            }
            SCIENTISTS_BY_LANDMARK.get(contrib.landmarkKey).push({
                scientist,
                role: contrib.role || "",
                source: contrib.source || ""
            });
        }
    }
}

export function getScientistBySlug(slug) {
    if (!slug) return null;
    return SCIENTIST_BY_SLUG.get(String(slug).toLowerCase()) || null;
}

export function getScientistsForFormula(id) {
    const num = Number(id);
    return SCIENTISTS_BY_FORMULA.get(num) || [];
}

export function getScientistsForLandmark(landmarkKey) {
    if (!landmarkKey) return [];
    return SCIENTISTS_BY_LANDMARK.get(String(landmarkKey)) || [];
}

export function getScientistContributions(scientist) {
    if (!scientist) return [];
    if (Array.isArray(scientist.contributions) && scientist.contributions.length > 0) {
        return scientist.contributions;
    }
    return (scientist.formulas || []).map((id) => ({ id, role: "", source: "" }));
}

export function getScientistFormulaCount(scientist) {
    return getScientistContributions(scientist).length;
}

export function matchesScientistQuery(scientist, query, formulaNames = []) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return true;
    if (scientist.name.toLowerCase().includes(q)) return true;
    if (scientist.shortName.toLowerCase().includes(q)) return true;
    if (scientist.field.toLowerCase().includes(q)) return true;
    if (scientist.group.toLowerCase().includes(q)) return true;
    if (scientist.bio.toLowerCase().includes(q)) return true;
    if (scientist.years.toLowerCase().includes(q)) return true;

    const contribs = getScientistContributions(scientist);
    return contribs.some((c) => {
        if (c.role && c.role.toLowerCase().includes(q)) return true;
        if (c.source && c.source.toLowerCase().includes(q)) return true;
        if (c.id !== undefined) {
            if (`#${c.id}` === q || `#0${c.id}` === q || String(c.id) === q) return true;
            const fname = formulaNames[c.id];
            if (fname && fname.toLowerCase().includes(q)) return true;
        }
        if (c.landmarkKey) {
            const lm = getLandmarkFormula(c.landmarkKey);
            if (lm && (lm.title.toLowerCase().includes(q) || lm.category.toLowerCase().includes(q) || lm.summary.toLowerCase().includes(q))) {
                return true;
            }
        }
        return false;
    });
}
