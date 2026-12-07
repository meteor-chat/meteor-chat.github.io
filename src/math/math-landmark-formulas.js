const G_GRAV = 6.6743e-11;
const G_STD = 9.80665;
const EPS_0 = 8.8541878128e-12;
const K_BOLTZMANN = 1.380649e-23;
const SIGMA_SB = 5.670374419e-8;

function fmt(val, sig = 6) {
    if (!Number.isFinite(val)) return "NaN";
    if (val === 0) return "0";
    const abs = Math.abs(val);
    if (abs >= 1e6 || abs < 1e-4) {
        return val.toExponential(4).replace(/\.?0+e/, "e");
    }
    return Number(val.toPrecision(sig)).toString();
}

function parseList(raw) {
    return String(raw || "")
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .map((s) => Number(s));
}

function nCr(n, k) {
    if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || k > n) return NaN;
    const r = Math.min(k, n - k);
    let num = 1;
    let den = 1;
    for (let i = 1; i <= r; i++) {
        num *= n - r + i;
        den *= i;
    }
    return Math.round(num / den);
}

function gcdEuclid(a, b) {
    let x = Math.abs(Math.trunc(a));
    let y = Math.abs(Math.trunc(b));
    const trace = [];
    while (y !== 0) {
        const q = Math.floor(x / y);
        const r = x % y;
        trace.push(`${x} = ${q} × ${y} + ${r}`);
        x = y;
        y = r;
    }
    return { gcd: x, trace };
}

export const LANDMARK_FORMULAS = {
    "newton-gravity": {
        key: "newton-gravity",
        title: "Hukum Gravitasi Universal",
        category: "Fisika",
        latex: "F = G\\frac{m_1 m_2}{r^2}",
        summary: "Gaya tarik gravitasi antara dua massa berbanding lurus dengan hasil kali massa keduanya dan berbanding terbalik dengan kuadrat jarak pusatnya.",
        primarySource: "Philosophiæ Naturalis Principia Mathematica (1687), Buku I & III",
        caveat: "Newton merumuskan proporsionalitas kuadrat terbalik secara geometris; pengukuran densitas Bumi dilakukan Henry Cavendish (1798) dan notasi konstanta G ditetapkan belakangan.",
        variables: [
            { symbol: "G", meaning: "Konstanta gravitasi (6.6743 × 10⁻¹¹)", unit: "m³·kg⁻¹·s⁻²" },
            { symbol: "m₁, m₂", meaning: "Massa benda pertama & kedua", unit: "kg" },
            { symbol: "r", meaning: "Jarak antara dua pusat massa", unit: "m" },
            { symbol: "F", meaning: "Gaya tarik gravitasi", unit: "N" }
        ],
        inputs: [
            { id: "m1", label: "Massa 1 (m₁)", unit: "kg", defaultValue: "5.972e24", step: "any" },
            { id: "m2", label: "Massa 2 (m₂)", unit: "kg", defaultValue: "70", step: "any" },
            { id: "r", label: "Jarak (r)", unit: "m", defaultValue: "6.371e6", step: "any" }
        ],
        compute(v) {
            const m1 = Number(v.m1);
            const m2 = Number(v.m2);
            const r = Number(v.r);
            if (!Number.isFinite(m1) || !Number.isFinite(m2) || !Number.isFinite(r) || m1 < 0 || m2 < 0 || r <= 0) {
                return { ok: false, error: "Masukkan massa ≥ 0 dan jarak r > 0." };
            }
            const f = (G_GRAV * m1 * m2) / (r * r);
            return {
                ok: true,
                resultLabel: "Gaya Gravitasi (F)",
                resultValue: `${fmt(f)} N`,
                steps: [
                    `G = ${G_GRAV} m³·kg⁻¹·s⁻²`,
                    `r² = (${fmt(r)})² = ${fmt(r * r)} m²`,
                    `F = (${fmt(G_GRAV)} × ${fmt(m1)} × ${fmt(m2)}) / ${fmt(r * r)} = ${fmt(f)} N`
                ]
            };
        }
    },
    "newton-second-law": {
        key: "newton-second-law",
        title: "Hukum II Gerak Newton",
        category: "Fisika",
        latex: "\\mathbf{F} = \\frac{d\\mathbf{p}}{dt} = m\\mathbf{a}",
        summary: "Laju perubahan momentum benda sebanding dengan gaya total yang bekerja padanya.",
        primarySource: "Philosophiæ Naturalis Principia Mathematica (1687), Axioms Lex II",
        caveat: "Newton menyatakan Lex II sebagai perubahan kuantitas gerak (momentum p = mv) akibat impuls; bentuk persamaan diferensial F = ma ditulis oleh Leonhard Euler (1750).",
        variables: [
            { symbol: "m", meaning: "Massa benda", unit: "kg" },
            { symbol: "a", meaning: "Percepatan benda", unit: "m/s²" },
            { symbol: "F", meaning: "Gaya resultan", unit: "N" }
        ],
        inputs: [
            { id: "m", label: "Massa (m)", unit: "kg", defaultValue: "12", step: "any" },
            { id: "a", label: "Percepatan (a)", unit: "m/s²", defaultValue: "3.5", step: "any" }
        ],
        compute(v) {
            const m = Number(v.m);
            const a = Number(v.a);
            if (!Number.isFinite(m) || !Number.isFinite(a) || m < 0) {
                return { ok: false, error: "Masukkan massa ≥ 0 dan percepatan valid." };
            }
            const f = m * a;
            return {
                ok: true,
                resultLabel: "Gaya Resultan (F)",
                resultValue: `${fmt(f)} N`,
                steps: [
                    `Untuk massa konstan: F = m × a`,
                    `F = ${fmt(m)} kg × ${fmt(a)} m/s² = ${fmt(f)} N`
                ]
            };
        }
    },
    "newton-cooling": {
        key: "newton-cooling",
        title: "Hukum Pendinginan Newton",
        category: "Fisika",
        latex: "T(t) = T_{\\text{env}} + (T_0 - T_{\\text{env}})e^{-kt}",
        summary: "Suhu suatu benda meluruh secara eksponensial mendekati suhu lingkungan sekitarnya.",
        primarySource: "Scala graduum Caloris, Phil. Trans. R. Soc. Vol. 22 (1701)",
        caveat: "Diterbitkan secara anonim pada 1701 dalam bentuk interval pendinginan; perumusan eksponensial diferensial modern dikembangkan kemudian.",
        variables: [
            { symbol: "T₀", meaning: "Suhu awal benda", unit: "°C" },
            { symbol: "T_env", meaning: "Suhu lingkungan konstan", unit: "°C" },
            { symbol: "k", meaning: "Konstanta laju pendinginan", unit: "s⁻¹" },
            { symbol: "t", meaning: "Waktu elapsed", unit: "s" }
        ],
        inputs: [
            { id: "t0", label: "Suhu Awal (T₀)", unit: "°C", defaultValue: "90", step: "any" },
            { id: "tenv", label: "Suhu Lingkungan (T_env)", unit: "°C", defaultValue: "25", step: "any" },
            { id: "k", label: "Konstanta (k)", unit: "menit⁻¹", defaultValue: "0.08", step: "any" },
            { id: "t", label: "Waktu (t)", unit: "menit", defaultValue: "10", step: "any" }
        ],
        compute(v) {
            const t0 = Number(v.t0);
            const tenv = Number(v.tenv);
            const k = Number(v.k);
            const t = Number(v.t);
            if (!Number.isFinite(t0) || !Number.isFinite(tenv) || !Number.isFinite(k) || !Number.isFinite(t) || k < 0 || t < 0) {
                return { ok: false, error: "Masukkan parameter valid dengan k ≥ 0 dan t ≥ 0." };
            }
            const factor = Math.exp(-k * t);
            const temp = tenv + (t0 - tenv) * factor;
            return {
                ok: true,
                resultLabel: "Suhu Benda T(t)",
                resultValue: `${fmt(temp)} °C`,
                steps: [
                    `Selisih awal: T₀ − T_env = ${fmt(t0)} − ${fmt(tenv)} = ${fmt(t0 - tenv)} °C`,
                    `Faktor peluruhan: exp(−${fmt(k)} × ${fmt(t)}) = ${fmt(factor)}`,
                    `T(t) = ${fmt(tenv)} + ${fmt(t0 - tenv)} × ${fmt(factor)} = ${fmt(temp)} °C`
                ]
            };
        }
    },
    "archimedes-sphere": {
        key: "archimedes-sphere",
        title: "Volume & Luas Bola",
        category: "Bangun Ruang",
        latex: "V = \\frac{4}{3}\\pi r^3,\\;\\; A = 4\\pi r^2",
        summary: "Volume bola sama dengan 2/3 volume tabung pembatasnya, sedangkan luas permukaannya empat kali luas lingkaran besar.",
        primarySource: "On the Sphere and Cylinder (Περὶ σφαίρας καὶ κυλίνδρου), c. 225 SM",
        caveat: "Archimedes membuktikan relasi rasio 2:3 terhadap tabung dan menganggap penemuan ini karya terbaiknya.",
        variables: [
            { symbol: "r", meaning: "Jari-jari bola", unit: "m" },
            { symbol: "V", meaning: "Volume bola", unit: "m³" },
            { symbol: "A", meaning: "Luas permukaan bola", unit: "m²" }
        ],
        inputs: [
            { id: "r", label: "Jari-jari (r)", unit: "m", defaultValue: "3", step: "any" }
        ],
        compute(v) {
            const r = Number(v.r);
            if (!Number.isFinite(r) || r <= 0) {
                return { ok: false, error: "Masukkan jari-jari r > 0." };
            }
            const vol = (4 / 3) * Math.PI * r * r * r;
            const area = 4 * Math.PI * r * r;
            return {
                ok: true,
                resultLabel: "Volume & Luas Permukaan",
                resultValue: `V = ${fmt(vol)} m³  •  A = ${fmt(area)} m²`,
                steps: [
                    `V = (4/3) × π × (${fmt(r)})³ = ${fmt(vol)} m³`,
                    `A = 4 × π × (${fmt(r)})² = ${fmt(area)} m²`
                ]
            };
        }
    },
    "archimedes-buoyancy": {
        key: "archimedes-buoyancy",
        title: "Prinsip Gaya Apung Archimedes",
        category: "Fisika",
        latex: "F_b = \\rho \\cdot V_{\\text{celup}} \\cdot g",
        summary: "Besar gaya apung ke atas pada benda tercelup sama dengan berat fluida yang dipindahkan oleh benda tersebut.",
        primarySource: "On Floating Bodies (Περὶ τῶν ἐπιπλεόντων σωμάτων), Buku I (c. 246 SM)",
        caveat: "Archimedes merumuskannya secara geometris berbasis berat fluida terpindah; penulisan simbol ρVg adalah bentuk fisika modern.",
        variables: [
            { symbol: "ρ", meaning: "Massa jenis fluida (air ≈ 1000)", unit: "kg/m³" },
            { symbol: "V", meaning: "Volume fluida yang dipindahkan", unit: "m³" },
            { symbol: "g", meaning: "Percepatan gravitasi (9.80665)", unit: "m/s²" }
        ],
        inputs: [
            { id: "rho", label: "Massa Jenis Fluida (ρ)", unit: "kg/m³", defaultValue: "1000", step: "any" },
            { id: "vol", label: "Volume Tercelup (V)", unit: "m³", defaultValue: "0.05", step: "any" }
        ],
        compute(v) {
            const rho = Number(v.rho);
            const vol = Number(v.vol);
            if (!Number.isFinite(rho) || !Number.isFinite(vol) || rho <= 0 || vol < 0) {
                return { ok: false, error: "Masukkan ρ > 0 dan V ≥ 0." };
            }
            const fb = rho * vol * G_STD;
            return {
                ok: true,
                resultLabel: "Gaya Apung (F_b)",
                resultValue: `${fmt(fb)} N`,
                steps: [
                    `Massa fluida terpindah = ρ × V = ${fmt(rho)} × ${fmt(vol)} = ${fmt(rho * vol)} kg`,
                    `F_b = ${fmt(rho * vol)} × ${G_STD} m/s² = ${fmt(fb)} N`
                ]
            };
        }
    },
    "archimedes-lever": {
        key: "archimedes-lever",
        title: "Hukum Kesetimbangan Tuas",
        category: "Fisika",
        latex: "F_1 \\cdot d_1 = F_2 \\cdot d_2",
        summary: "Dua beban seimbang pada titik tumpu jika hasil kali gaya dan panjang lengan momennya sama besar.",
        primarySource: "On the Equilibrium of Planes (Περὶ ἐπιπέδων ἰσορροπιῶν), Buku I",
        caveat: "Fondasi statika matematis kuno yang menghubungkan geometri titik berat dengan kesetimbangan gaya.",
        variables: [
            { symbol: "F₁, F₂", meaning: "Gaya beban & gaya kuasa", unit: "N" },
            { symbol: "d₁, d₂", meaning: "Jarak lengan masing-masing ke tumpuan", unit: "m" }
        ],
        inputs: [
            { id: "f1", label: "Beban (F₁)", unit: "N", defaultValue: "500", step: "any" },
            { id: "d1", label: "Lengan Beban (d₁)", unit: "m", defaultValue: "0.4", step: "any" },
            { id: "d2", label: "Lengan Kuasa (d₂)", unit: "m", defaultValue: "2", step: "any" }
        ],
        compute(v) {
            const f1 = Number(v.f1);
            const d1 = Number(v.d1);
            const d2 = Number(v.d2);
            if (!Number.isFinite(f1) || !Number.isFinite(d1) || !Number.isFinite(d2) || d1 <= 0 || d2 <= 0) {
                return { ok: false, error: "Masukkan panjang lengan d₁ > 0 dan d₂ > 0." };
            }
            const f2 = (f1 * d1) / d2;
            const km = d2 / d1;
            return {
                ok: true,
                resultLabel: "Gaya Kuasa Seimbang (F₂)",
                resultValue: `${fmt(f2)} N  (KM = ${fmt(km)}×)`,
                steps: [
                    `Torsi beban: F₁ × d₁ = ${fmt(f1)} × ${fmt(d1)} = ${fmt(f1 * d1)} N·m`,
                    `F₂ = ${fmt(f1 * d1)} / ${fmt(d2)} = ${fmt(f2)} N`,
                    `Keuntungan mekanis = d₂ / d₁ = ${fmt(km)}`
                ]
            };
        }
    },
    "gauss-normal": {
        key: "gauss-normal",
        title: "Fungsi Kepadatan Distribusi Normal",
        category: "Teori Peluang",
        latex: "f(x) = \\frac{1}{\\sqrt{2\\pi\\sigma^2}}\\exp\\!\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)",
        summary: "Memodelkan distribusi galat acak kontinu simetris di sekitar rata-rata μ dengan simpangan baku σ.",
        primarySource: "Theoria motus (Gauss, 1809, §177) & Théorie analytique (Laplace, 1812)",
        caveat: "Abraham de Moivre (1733) menemukan aproksimasi normal distribusi binomial terlebih dahulu; Pierre-Simon Laplace membuktikan integral √π (1782) dan Teorema Limit Pusat (1810).",
        variables: [
            { symbol: "x", meaning: "Nilai titik evaluasi", unit: "-" },
            { symbol: "μ", meaning: "Rata-rata distribusi", unit: "-" },
            { symbol: "σ", meaning: "Simpangan baku (σ > 0)", unit: "-" }
        ],
        inputs: [
            { id: "x", label: "Nilai x", unit: "", defaultValue: "1.5", step: "any" },
            { id: "mu", label: "Rata-rata (μ)", unit: "", defaultValue: "0", step: "any" },
            { id: "sigma", label: "Simpangan Baku (σ)", unit: "", defaultValue: "1", step: "any" }
        ],
        compute(v) {
            const x = Number(v.x);
            const mu = Number(v.mu);
            const sigma = Number(v.sigma);
            if (!Number.isFinite(x) || !Number.isFinite(mu) || !Number.isFinite(sigma) || sigma <= 0) {
                return { ok: false, error: "Masukkan bilangan valid dengan σ > 0." };
            }
            const z = (x - mu) / sigma;
            const pdf = Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
            return {
                ok: true,
                resultLabel: "Kepadatan Peluang f(x)",
                resultValue: `${fmt(pdf)}  (z = ${fmt(z)})`,
                steps: [
                    `Skor-z: (x − μ) / σ = (${fmt(x)} − ${fmt(mu)}) / ${fmt(sigma)} = ${fmt(z)}`,
                    `exp(−z² / 2) = ${fmt(Math.exp(-0.5 * z * z))}`,
                    `f(x) = ${fmt(Math.exp(-0.5 * z * z))} / (${fmt(sigma)} × √(2π)) = ${fmt(pdf)}`
                ]
            };
        }
    },
    "gauss-law": {
        key: "gauss-law",
        title: "Hukum Fluks Listrik Gauss",
        category: "Fisika",
        latex: "\\Phi_E = \\oint \\mathbf{E}\\cdot d\\mathbf{A} = \\frac{Q_{\\text{in}}}{\\varepsilon_0}",
        summary: "Fluks medan listrik neto melalui permukaan tertutup sebanding dengan total muatan listrik yang dilingkupinya.",
        primarySource: "Carl Friedrich Gauss Werke Vol. 5 (dirumuskan 1835, terbit 1867)",
        caveat: "Joseph-Louis Lagrange merumuskan hukum fluks gravitasi kuadrat terbalik lebih dulu (1773) dan Mikhail Ostrogradsky memberi bukti umum teorema divergensi (1826).",
        variables: [
            { symbol: "Q", meaning: "Muatan listrik total di dalam permukaan", unit: "C" },
            { symbol: "ε₀", meaning: "Permitivitas vakum (8.8542 × 10⁻¹²)", unit: "F/m" },
            { symbol: "Φ_E", meaning: "Fluks listrik neto", unit: "N·m²/C" }
        ],
        inputs: [
            { id: "q", label: "Muatan Netto (Q)", unit: "C", defaultValue: "1.602e-9", step: "any" }
        ],
        compute(v) {
            const q = Number(v.q);
            if (!Number.isFinite(q)) {
                return { ok: false, error: "Masukkan nilai muatan Q yang valid." };
            }
            const phi = q / EPS_0;
            return {
                ok: true,
                resultLabel: "Fluks Listrik (Φ_E)",
                resultValue: `${fmt(phi)} N·m²/C`,
                steps: [
                    `ε₀ = ${EPS_0} F/m`,
                    `Φ_E = ${fmt(q)} / ${fmt(EPS_0)} = ${fmt(phi)} N·m²/C`
                ]
            };
        }
    },
    "boltzmann-entropy": {
        key: "boltzmann-entropy",
        title: "Rumus Entropi Statistik Boltzmann",
        category: "Fisika",
        latex: "S = k_B \\ln W",
        summary: "Menghubungkan besaran termodinamika makroskopik entropi S dengan jumlah mikrostate W yang mungkin.",
        primarySource: "Sitzungsberichte Akad. Wiss. Wien Vol. 76 (1877)",
        caveat: "Boltzmann menetapkan relasi S ∝ ln W; notasi persamaan S = k log W beserta konstanta k pertama kali ditulis oleh Max Planck (1900).",
        variables: [
            { symbol: "k_B", meaning: "Konstanta Boltzmann (1.380649 × 10⁻²³)", unit: "J/K" },
            { symbol: "W", meaning: "Jumlah mikrostate (W ≥ 1)", unit: "-" },
            { symbol: "S", meaning: "Entropi sistem", unit: "J/K" }
        ],
        inputs: [
            { id: "w", label: "Jumlah Mikrostate (W)", unit: "", defaultValue: "1e20", step: "any" }
        ],
        compute(v) {
            const w = Number(v.w);
            if (!Number.isFinite(w) || w < 1) {
                return { ok: false, error: "Masukkan jumlah mikrostate W ≥ 1." };
            }
            const lnW = Math.log(w);
            const s = K_BOLTZMANN * lnW;
            return {
                ok: true,
                resultLabel: "Entropi (S)",
                resultValue: `${fmt(s)} J/K`,
                steps: [
                    `ln(${fmt(w)}) = ${fmt(lnW)}`,
                    `S = ${K_BOLTZMANN} × ${fmt(lnW)} = ${fmt(s)} J/K`
                ]
            };
        }
    },
    "stefan-boltzmann": {
        key: "stefan-boltzmann",
        title: "Hukum Radiasi Stefan–Boltzmann",
        category: "Fisika",
        latex: "P = \\varepsilon \\sigma A T^4",
        summary: "Daya radiasi termal total yang dipancarkan benda berbanding lurus dengan pangkat empat suhu mutlaknya.",
        primarySource: "Annalen der Physik und Chemie (Boltzmann, 1884)",
        caveat: "Josef Stefan menemukannya secara empiris pada 1879; Ludwig Boltzmann membuktikannya secara teoretis dari termodinamika dan elektrodinamika pada 1884.",
        variables: [
            { symbol: "ε", meaning: "Emisivitas permukaan (0 < ε ≤ 1)", unit: "-" },
            { symbol: "σ", meaning: "Konstanta Stefan–Boltzmann (5.6704 × 10⁻⁸)", unit: "W·m⁻²·K⁻⁴" },
            { symbol: "A", meaning: "Luas permukaan pemancar", unit: "m²" },
            { symbol: "T", meaning: "Suhu mutlak", unit: "K" }
        ],
        inputs: [
            { id: "eps", label: "Emisivitas (ε)", unit: "0–1", defaultValue: "1", step: "any" },
            { id: "area", label: "Luas (A)", unit: "m²", defaultValue: "1", step: "any" },
            { id: "temp", label: "Suhu Mutlak (T)", unit: "K", defaultValue: "5778", step: "any" }
        ],
        compute(v) {
            const eps = Number(v.eps);
            const area = Number(v.area);
            const temp = Number(v.temp);
            if (!Number.isFinite(eps) || !Number.isFinite(area) || !Number.isFinite(temp) || eps <= 0 || eps > 1 || area <= 0 || temp < 0) {
                return { ok: false, error: "Masukkan 0 < ε ≤ 1, A > 0, dan T ≥ 0 K." };
            }
            const t4 = Math.pow(temp, 4);
            const p = eps * SIGMA_SB * area * t4;
            return {
                ok: true,
                resultLabel: "Daya Radiasi (P)",
                resultValue: `${fmt(p)} W`,
                steps: [
                    `T⁴ = (${fmt(temp)})⁴ = ${fmt(t4)} K⁴`,
                    `P = ${fmt(eps)} × ${fmt(SIGMA_SB)} × ${fmt(area)} × ${fmt(t4)} = ${fmt(p)} W`
                ]
            };
        }
    },
    "pascal-law": {
        key: "pascal-law",
        title: "Hukum Tekanan Fluida Pascal",
        category: "Fisika",
        latex: "P = \\frac{F_1}{A_1} = \\frac{F_2}{A_2}",
        summary: "Tekanan yang diberikan pada fluida tertutup diteruskan sama besar ke segala arah.",
        primarySource: "Traité de l'équilibre des liqueurs (disusun 1653, terbit 1663)",
        caveat: "Menjadi prinsip dasar kerja dongkrak dan rem hidrolik modern.",
        variables: [
            { symbol: "F₁", meaning: "Gaya masukan pada piston 1", unit: "N" },
            { symbol: "A₁, A₂", meaning: "Luas penampang piston 1 & 2", unit: "m²" },
            { symbol: "F₂", meaning: "Gaya keluaran terlipat", unit: "N" }
        ],
        inputs: [
            { id: "f1", label: "Gaya Masuk (F₁)", unit: "N", defaultValue: "100", step: "any" },
            { id: "a1", label: "Luas Piston 1 (A₁)", unit: "m²", defaultValue: "0.01", step: "any" },
            { id: "a2", label: "Luas Piston 2 (A₂)", unit: "m²", defaultValue: "0.25", step: "any" }
        ],
        compute(v) {
            const f1 = Number(v.f1);
            const a1 = Number(v.a1);
            const a2 = Number(v.a2);
            if (!Number.isFinite(f1) || !Number.isFinite(a1) || !Number.isFinite(a2) || a1 <= 0 || a2 <= 0) {
                return { ok: false, error: "Masukkan luas penampang A₁ > 0 dan A₂ > 0." };
            }
            const pressure = f1 / a1;
            const f2 = pressure * a2;
            return {
                ok: true,
                resultLabel: "Tekanan & Gaya Keluar (F₂)",
                resultValue: `P = ${fmt(pressure)} Pa  •  F₂ = ${fmt(f2)} N`,
                steps: [
                    `P = F₁ / A₁ = ${fmt(f1)} / ${fmt(a1)} = ${fmt(pressure)} Pa`,
                    `F₂ = P × A₂ = ${fmt(pressure)} × ${fmt(a2)} = ${fmt(f2)} N`
                ]
            };
        }
    },
    "pascal-identity": {
        key: "pascal-identity",
        title: "Identitas Rekursi Segitiga Pascal",
        category: "Matematika Diskrit",
        latex: "\\binom{n}{k} = \\binom{n-1}{k-1} + \\binom{n-1}{k}",
        summary: "Setiap elemen pada segitiga aritmetika merupakan penjumlahan dua elemen tepat di atasnya.",
        primarySource: "Traité du triangle arithmétique (1654, terbit anumerta 1665)",
        caveat: "Relasi ini telah lebih dulu ditemukan oleh Al-Karaji (c. 1007) dan Jia Xian (abad ke-11); Pascal memberikan perlakuan deduktif sistematisnya.",
        variables: [
            { symbol: "n", meaning: "Baris segitiga (bilangan bulat ≥ 1)", unit: "-" },
            { symbol: "k", meaning: "Indeks kolom (1 ≤ k ≤ n − 1)", unit: "-" }
        ],
        inputs: [
            { id: "n", label: "Baris (n)", unit: "", defaultValue: "6", step: "1" },
            { id: "k", label: "Posisi (k)", unit: "", defaultValue: "2", step: "1" }
        ],
        compute(v) {
            const n = Number(v.n);
            const k = Number(v.k);
            if (!Number.isInteger(n) || !Number.isInteger(k) || n < 1 || k < 1 || k > n - 1 || n > 60) {
                return { ok: false, error: "Masukkan bilangan bulat dengan 1 ≤ k ≤ n − 1 dan n ≤ 60." };
            }
            const left = nCr(n - 1, k - 1);
            const right = nCr(n - 1, k);
            const sum = nCr(n, k);
            return {
                ok: true,
                resultLabel: `C(${n}, ${k})`,
                resultValue: `${sum}  (= ${left} + ${right})`,
                steps: [
                    `C(${n - 1}, ${k - 1}) = ${left}`,
                    `C(${n - 1}, ${k}) = ${right}`,
                    `C(${n}, ${k}) = ${left} + ${right} = ${sum}`
                ]
            };
        }
    },
    "laplace-equation": {
        key: "laplace-equation",
        title: "Persamaan Potensial Laplace",
        category: "Kalkulus",
        latex: "\\nabla^2 \\varphi = \\frac{\\partial^2 \\varphi}{\\partial x^2} + \\frac{\\partial^2 \\varphi}{\\partial y^2} = 0",
        summary: "Menguji fungsi harmonik 2D φ(x, y) = a(x² − y²) + bxy yang memenuhi persamaan Laplace pada ruang bebas sumber.",
        primarySource: "Traité de mécanique céleste (1799–1825, berdasarkan kajian 1780-an)",
        caveat: "Laplace menganalisis sifat harmonik ini dari potensial gravitasi sebelum meluas ke elektrostatika dan aliran fluida potensial.",
        variables: [
            { symbol: "a, b", meaning: "Koefisien polinomial harmonik", unit: "-" },
            { symbol: "x, y", meaning: "Koordinat evaluasi ruang", unit: "m" }
        ],
        inputs: [
            { id: "a", label: "Koefisien a", unit: "", defaultValue: "2", step: "any" },
            { id: "b", label: "Koefisien b", unit: "", defaultValue: "3", step: "any" },
            { id: "x", label: "Posisi x", unit: "", defaultValue: "4", step: "any" },
            { id: "y", label: "Posisi y", unit: "", defaultValue: "1", step: "any" }
        ],
        compute(v) {
            const a = Number(v.a);
            const b = Number(v.b);
            const x = Number(v.x);
            const y = Number(v.y);
            if (![a, b, x, y].every(Number.isFinite)) {
                return { ok: false, error: "Masukkan seluruh koefisien dan koordinat secara valid." };
            }
            const phi = a * (x * x - y * y) + b * x * y;
            const dxx = 2 * a;
            const dyy = -2 * a;
            return {
                ok: true,
                resultLabel: "Potensial Harmonik & Laplacian",
                resultValue: `φ = ${fmt(phi)}  •  ∇²φ = ${fmt(dxx + dyy)}`,
                steps: [
                    `φ(${fmt(x)}, ${fmt(y)}) = ${fmt(a)}(${fmt(x * x)} − ${fmt(y * y)}) + ${fmt(b)}(${fmt(x * y)}) = ${fmt(phi)}`,
                    `∂²φ/∂x² = ${fmt(dxx)} dan ∂²φ/∂y² = ${fmt(dyy)}`,
                    `∇²φ = ${fmt(dxx)} + (${fmt(dyy)}) = 0 (Terpenuhi Harmonik)`
                ]
            };
        }
    },
    "laplace-transform": {
        key: "laplace-transform",
        title: "Transformasi Laplace (Fungsi Eksponensial)",
        category: "Kalkulus",
        latex: "\\mathcal{L}\\{e^{at}\\}(s) = \\int_0^{\\infty} e^{at}e^{-st}\\,dt = \\frac{1}{s-a}",
        summary: "Mengubah persamaan diferensial kawasan waktu t menjadi bentuk aljabar rasional di kawasan frekuensi kompleks s.",
        primarySource: "Mémoires de l'Académie Royale des Sciences (1785) & Théorie analytique (1812)",
        caveat: "Leonhard Euler (mulai 1737) pernah meneliti integral serupa sebagai solusi PDB, sebelum Laplace mengembangkannya menjadi metode transformasi operasional (1785).",
        variables: [
            { symbol: "a", meaning: "Laju eksponensial sinyal f(t) = e^(at)", unit: "s⁻¹" },
            { symbol: "s", meaning: "Parameter domain frekuensi (s > a)", unit: "s⁻¹" }
        ],
        inputs: [
            { id: "a", label: "Parameter eksponen (a)", unit: "", defaultValue: "2", step: "any" },
            { id: "s", label: "Frekuensi (s)", unit: "", defaultValue: "5", step: "any" }
        ],
        compute(v) {
            const a = Number(v.a);
            const s = Number(v.s);
            if (!Number.isFinite(a) || !Number.isFinite(s) || s <= a) {
                return { ok: false, error: "Syarat konvergensi integral membutuhkan s > a." };
            }
            const res = 1 / (s - a);
            return {
                ok: true,
                resultLabel: "Hasil Transformasi F(s)",
                resultValue: `${fmt(res)}`,
                steps: [
                    `Syarat konvergensi: s > a (${fmt(s)} > ${fmt(a)})`,
                    `F(s) = 1 / (${fmt(s)} − ${fmt(a)}) = 1 / ${fmt(s - a)} = ${fmt(res)}`
                ]
            };
        }
    },
    "cauchy-schwarz": {
        key: "cauchy-schwarz",
        title: "Pertidaksamaan Cauchy–Schwarz",
        category: "Matriks Vektor",
        latex: "|\\mathbf{u}\\cdot\\mathbf{v}|^2 \\le \\|\\mathbf{u}\\|^2 \\|\\mathbf{v}\\|^2",
        summary: "Kuadrat hasil kali titik dua vektor tidak pernah melebihi hasil kali kuadrat panjang masing-masing vektor.",
        primarySource: "Cours d'analyse de l'École royale polytechnique (Cauchy, 1821, Note II)",
        caveat: "Cauchy membuktikannya untuk penjumlahan diskrit (1821); kasus integral dibuktikan oleh Viktor Bunyakovsky (1859) dan Hermann Schwarz (1888).",
        variables: [
            { symbol: "u, v", meaning: "Dua vektor dimensi sama (dipisah koma)", unit: "-" },
            { symbol: "cos θ", meaning: "Kosinus sudut antara kedua vektor", unit: "-" }
        ],
        inputs: [
            { id: "u", label: "Vektor u (pisah koma)", unit: "", defaultValue: "3, 4", type: "text" },
            { id: "v", label: "Vektor v (pisah koma)", unit: "", defaultValue: "5, 12", type: "text" }
        ],
        compute(vals) {
            const u = parseList(vals.u);
            const v = parseList(vals.v);
            if (u.length === 0 || u.length !== v.length || u.some((n) => !Number.isFinite(n)) || v.some((n) => !Number.isFinite(n))) {
                return { ok: false, error: "Masukkan dua vektor dengan jumlah elemen sama yang valid." };
            }
            let dot = 0;
            let nu2 = 0;
            let nv2 = 0;
            for (let i = 0; i < u.length; i++) {
                dot += u[i] * v[i];
                nu2 += u[i] * u[i];
                nv2 += v[i] * v[i];
            }
            const rhs = nu2 * nv2;
            const lhs = dot * dot;
            const cosT = rhs > 0 ? dot / Math.sqrt(rhs) : 0;
            return {
                ok: true,
                resultLabel: "Verifikasi Pertidaksamaan",
                resultValue: `${fmt(lhs)} ≤ ${fmt(rhs)}  (cos θ = ${fmt(cosT)})`,
                steps: [
                    `u · v = ${fmt(dot)}, sehingga |u · v|² = ${fmt(lhs)}`,
                    `‖u‖² = ${fmt(nu2)} dan ‖v‖² = ${fmt(nv2)}`,
                    `‖u‖²‖v‖² = ${fmt(rhs)} ≥ ${fmt(lhs)}`
                ]
            };
        }
    },
    "leibniz-pi": {
        key: "leibniz-pi",
        title: "Deret Konvergensi π/4",
        category: "Kalkulus",
        latex: "\\frac{\\pi}{4} = \\sum_{n=0}^{\\infty} \\frac{(-1)^n}{2n+1}",
        summary: "Menghitung hampiran bilangan π menggunakan N suku deret selang-seling invers bilangan ganjil.",
        primarySource: "Penemuan Leibniz (1674); pertama diterbitkan di Eropa oleh Leibniz (1682)",
        caveat: "Deret ini ditemukan sekitar tiga abad lebih awal oleh Madhava dari Sangamagrama (c. 1400) dan juga secara independen oleh James Gregory (1671).",
        variables: [
            { symbol: "N", meaning: "Jumlah suku penjumlahan (1–10000)", unit: "-" }
        ],
        inputs: [
            { id: "n", label: "Jumlah Suku (N)", unit: "", defaultValue: "100", step: "1" }
        ],
        compute(v) {
            const n = Number(v.n);
            if (!Number.isInteger(n) || n < 1 || n > 100000) {
                return { ok: false, error: "Masukkan bilangan bulat 1 ≤ N ≤ 100000." };
            }
            let sum = 0;
            for (let i = 0; i < n; i++) {
                sum += (i % 2 === 0 ? 1 : -1) / (2 * i + 1);
            }
            const piApprox = 4 * sum;
            const err = Math.abs(Math.PI - piApprox);
            return {
                ok: true,
                resultLabel: "Hampiran 4 × Σ suku",
                resultValue: `π ≈ ${fmt(piApprox, 7)}  (galat ${fmt(err)})`,
                steps: [
                    `Jumlah ${n} suku parsial π/4 = ${fmt(sum, 7)}`,
                    `π hampiran = 4 × ${fmt(sum, 7)} = ${fmt(piApprox, 7)}`,
                    `Selisih terhadap π sejati: ${fmt(err)}`
                ]
            };
        }
    },
    "euclid-gcd": {
        key: "euclid-gcd",
        title: "Algoritma FPB Euklides",
        category: "Matematika Dasar",
        latex: "\\gcd(a, b) = \\gcd(b, a \\bmod b)",
        summary: "Mencari Faktor Persekutuan Terbesar dua bilangan bulat secara cepat melalui sisa pembagian berulang.",
        primarySource: "Elements (Στοιχεῖα), Buku VII Proposisi 2 (c. 300 SM)",
        caveat: "Salah satu algoritma numerik tertua di dunia yang masih dipakai secara luas dalam kriptografi modern.",
        variables: [
            { symbol: "a, b", meaning: "Dua bilangan bulat positif", unit: "-" }
        ],
        inputs: [
            { id: "a", label: "Bilangan a", unit: "", defaultValue: "252", step: "1" },
            { id: "b", label: "Bilangan b", unit: "", defaultValue: "105", step: "1" }
        ],
        compute(v) {
            const a = Number(v.a);
            const b = Number(v.b);
            if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) {
                return { ok: false, error: "Masukkan dua bilangan bulat positif a > 0 dan b > 0." };
            }
            const { gcd, trace } = gcdEuclid(a, b);
            const lcm = (a / gcd) * b;
            return {
                ok: true,
                resultLabel: `FPB(${a}, ${b})`,
                resultValue: `${gcd}  (KPK = ${lcm})`,
                steps: [...trace, `Sisa 0 tercapai → FPB = ${gcd}`]
            };
        }
    },
    "pearson-correlation": {
        key: "pearson-correlation",
        title: "Koefisien Korelasi Pearson (r)",
        category: "Teori Peluang",
        latex: "r = \\frac{\\sum (x_i-\\bar{x})(y_i-\\bar{y})}{\\sqrt{\\sum (x_i-\\bar{x})^2 \\sum (y_i-\\bar{y})^2}}",
        summary: "Mengukur kekuatan dan arah hubungan linier dua himpunan data pada rentang −1 hingga +1.",
        primarySource: "Phil. Trans. R. Soc. A Vol. 186 (1895), Mathematical Theory of Evolution II",
        caveat: "Pearson merumuskan indeks matematis r dengan memadukan konsep regresi Francis Galton dan formula kovarians awal Auguste Bravais.",
        variables: [
            { symbol: "x, y", meaning: "Pasangan daftar nilai data (pisah koma)", unit: "-" },
            { symbol: "r", meaning: "Koefisien korelasi produk-momen", unit: "-" }
        ],
        inputs: [
            { id: "xs", label: "Data X (pisah koma)", unit: "", defaultValue: "1, 2, 3, 4, 5", type: "text" },
            { id: "ys", label: "Data Y (pisah koma)", unit: "", defaultValue: "2, 4, 5, 4, 6", type: "text" }
        ],
        compute(vals) {
            const xs = parseList(vals.xs);
            const ys = parseList(vals.ys);
            if (xs.length < 2 || xs.length !== ys.length || xs.some((n) => !Number.isFinite(n)) || ys.some((n) => !Number.isFinite(n))) {
                return { ok: false, error: "Masukkan minimal 2 pasangan angka X dan Y dengan panjang sama." };
            }
            const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
            const my = ys.reduce((a, b) => a + b, 0) / ys.length;
            let num = 0;
            let dx2 = 0;
            let dy2 = 0;
            for (let i = 0; i < xs.length; i++) {
                const dx = xs[i] - mx;
                const dy = ys[i] - my;
                num += dx * dy;
                dx2 += dx * dx;
                dy2 += dy * dy;
            }
            if (dx2 === 0 || dy2 === 0) {
                return { ok: false, error: "Varians X dan Y harus lebih besar dari 0." };
            }
            const r = num / Math.sqrt(dx2 * dy2);
            return {
                ok: true,
                resultLabel: "Korelasi Pearson (r)",
                resultValue: `${fmt(r)}  (R² = ${fmt(r * r)})`,
                steps: [
                    `x̄ = ${fmt(mx)}, ȳ = ${fmt(my)} (n = ${xs.length})`,
                    `Σ(x−x̄)(y−ȳ) = ${fmt(num)}`,
                    `r = ${fmt(num)} / √(${fmt(dx2)} × ${fmt(dy2)}) = ${fmt(r)}`
                ]
            };
        }
    },
    "pearson-chisq": {
        key: "pearson-chisq",
        title: "Uji Goodness-of-Fit Chi-Kuadrat",
        category: "Teori Peluang",
        latex: "\\chi^2 = \\sum_{i=1}^{k} \\frac{(O_i - E_i)^2}{E_i}",
        summary: "Mengukur seberapa besar simpangan frekuensi observasi (O) terhadap frekuensi harapan teoretis (E).",
        primarySource: "Philosophical Magazine Series 5, Vol. 50 (1900)",
        caveat: "Menjadi salah satu uji hipotesis non-parametrik terpenting sepanjang abad ke-20.",
        variables: [
            { symbol: "O_i", meaning: "Frekuensi teramati tiap kategori", unit: "-" },
            { symbol: "E_i", meaning: "Frekuensi harapan tiap kategori (E_i > 0)", unit: "-" }
        ],
        inputs: [
            { id: "obs", label: "Observasi O (pisah koma)", unit: "", defaultValue: "18, 22, 20", type: "text" },
            { id: "exp", label: "Harapan E (pisah koma)", unit: "", defaultValue: "20, 20, 20", type: "text" }
        ],
        compute(vals) {
            const obs = parseList(vals.obs);
            const exp = parseList(vals.exp);
            if (obs.length === 0 || obs.length !== exp.length || obs.some((n) => !Number.isFinite(n) || n < 0) || exp.some((n) => !Number.isFinite(n) || n <= 0)) {
                return { ok: false, error: "Masukkan daftar O ≥ 0 dan E > 0 dengan jumlah kategori sama." };
            }
            let chi2 = 0;
            const terms = obs.map((o, i) => {
                const t = Math.pow(o - exp[i], 2) / exp[i];
                chi2 += t;
                return `(${o}−${exp[i]})²/${exp[i]} = ${fmt(t)}`;
            });
            return {
                ok: true,
                resultLabel: `Statistik χ² (df = ${obs.length - 1})`,
                resultValue: `${fmt(chi2)}`,
                steps: [...terms, `Total χ² = ${fmt(chi2)}`]
            };
        }
    },
    "bernoulli-e": {
        key: "bernoulli-e",
        title: "Limit Bunga Majemuk Kontinu (e)",
        category: "Kalkulus",
        latex: "e = \\lim_{n\\to\\infty}\\left(1 + \\frac{1}{n}\\right)^n",
        summary: "Jakob Bernoulli menemukan batas konvergensi ~2.71828 saat menghitung hasil bunga majemuk 100% yang digandakan terus-menerus.",
        primarySource: "Analisis bunga majemuk kontinu Jakob Bernoulli (1683)",
        caveat: "Bernoulli menemukan konstanta ini dan membuktikan batasnya (antara 2 dan 3) sebelum Leonhard Euler menamainya huruf e.",
        variables: [
            { symbol: "n", meaning: "Frekuensi periode majemuk per tahun", unit: "-" }
        ],
        inputs: [
            { id: "n", label: "Periode Majemuk (n)", unit: "", defaultValue: "365", step: "1" }
        ],
        compute(v) {
            const n = Number(v.n);
            if (!Number.isFinite(n) || n < 1) {
                return { ok: false, error: "Masukkan nilai n ≥ 1." };
            }
            const val = Math.pow(1 + 1 / n, n);
            return {
                ok: true,
                resultLabel: "(1 + 1/n)ⁿ",
                resultValue: `${fmt(val, 7)}  (e = ${fmt(Math.E, 7)})`,
                steps: [
                    `1 + 1/${fmt(n)} = ${fmt(1 + 1 / n, 7)}`,
                    `(${fmt(1 + 1 / n, 7)})^${fmt(n)} = ${fmt(val, 7)}`,
                    `Selisih terhadap e = ${fmt(Math.abs(Math.E - val))}`
                ]
            };
        }
    },
    "bernoulli-binomial": {
        key: "bernoulli-binomial",
        title: "Distribusi Peluang Binomial",
        category: "Teori Peluang",
        latex: "P(X = k) = \\binom{n}{k} p^k (1-p)^{n-k}",
        summary: "Menghitung peluang memperoleh tepat k keberhasilan dari n percobaan independen dengan peluang p tiap percobaan.",
        primarySource: "Ars Conjectandi (Jacob Bernoulli, terbit anumerta Basel 1713)",
        caveat: "Mengawali Hukum Bilangan Besar versi pertama (Teorema Bernoulli) untuk percobaan biner.",
        variables: [
            { symbol: "n", meaning: "Jumlah total percobaan (n ≥ 0)", unit: "-" },
            { symbol: "k", meaning: "Jumlah sukses (0 ≤ k ≤ n)", unit: "-" },
            { symbol: "p", meaning: "Peluang sukses per percobaan (0–1)", unit: "-" }
        ],
        inputs: [
            { id: "n", label: "Jumlah Percobaan (n)", unit: "", defaultValue: "10", step: "1" },
            { id: "k", label: "Jumlah Sukses (k)", unit: "", defaultValue: "4", step: "1" },
            { id: "p", label: "Peluang Sukses (p)", unit: "", defaultValue: "0.5", step: "0.01" }
        ],
        compute(v) {
            const n = Number(v.n);
            const k = Number(v.k);
            const p = Number(v.p);
            if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0 || k > n || n > 60 || !Number.isFinite(p) || p < 0 || p > 1) {
                return { ok: false, error: "Masukkan 0 ≤ k ≤ n ≤ 60 dan peluang 0 ≤ p ≤ 1." };
            }
            const c = nCr(n, k);
            const prob = c * Math.pow(p, k) * Math.pow(1 - p, n - k);
            return {
                ok: true,
                resultLabel: `P(X = ${k})`,
                resultValue: `${fmt(prob)}  (${fmt(prob * 100)}%)`,
                steps: [
                    `C(${n}, ${k}) = ${c}`,
                    `p^k (1−p)^(n−k) = ${fmt(Math.pow(p, k))} × ${fmt(Math.pow(1 - p, n - k))}`,
                    `P(X = ${k}) = ${c} × ${fmt(Math.pow(p, k) * Math.pow(1 - p, n - k))} = ${fmt(prob)}`
                ]
            };
        }
    },
    "binet-fibonacci": {
        key: "binet-fibonacci",
        title: "Formula Tertutup Suku Fibonacci",
        category: "Matematika Dasar",
        latex: "F_n = \\frac{\\varphi^n - (1-\\varphi)^n}{\\sqrt{5}},\\;\\; \\varphi = \\frac{1+\\sqrt{5}}{2}",
        summary: "Menghitung suku Fibonacci ke-n secara langsung tanpa iterasi menggunakan rasio emas φ.",
        primarySource: "Binet (1843); didahului oleh Abraham de Moivre (1718) & Daniel Bernoulli (1728)",
        caveat: "Barisan ini mula-mula dirumuskan rekursinya di India (Virahanka, abad 6–8 M) dan diperkenalkan ke Eropa oleh Fibonacci (1202); formula analitik tertutupnya diturunkan lebih awal oleh de Moivre (1718) sebelum dipublikasikan Binet (1843).",
        variables: [
            { symbol: "n", meaning: "Indeks suku Fibonacci (0 ≤ n ≤ 70)", unit: "-" },
            { symbol: "φ", meaning: "Rasio emas (≈ 1.618034)", unit: "-" }
        ],
        inputs: [
            { id: "n", label: "Indeks n", unit: "", defaultValue: "10", step: "1" }
        ],
        compute(v) {
            const n = Number(v.n);
            if (!Number.isInteger(n) || n < 0 || n > 70) {
                return { ok: false, error: "Masukkan bilangan bulat 0 ≤ n ≤ 70 agar tetap presisi." };
            }
            const s5 = Math.sqrt(5);
            const phi = (1 + s5) / 2;
            const psi = (1 - s5) / 2;
            const fn = Math.round((Math.pow(phi, n) - Math.pow(psi, n)) / s5);
            return {
                ok: true,
                resultLabel: `Suku Fibonacci F_${n}`,
                resultValue: `${fn}`,
                steps: [
                    `φ = (1 + √5) / 2 ≈ ${fmt(phi, 7)}`,
                    `φ^${n} − (1−φ)^${n} = ${fmt(Math.pow(phi, n) - Math.pow(psi, n))}`,
                    `F_${n} = ${fn}`
                ]
            };
        }
    },
    "fisher-equation": {
        key: "fisher-equation",
        title: "Persamaan Fisher (Bunga Riil & Inflasi)",
        category: "Manajemen Proyek",
        latex: "1 + i = (1 + r)(1 + \\pi)",
        summary: "Menghubungkan suku bunga nominal, suku bunga riil, dan laju inflasi ekspektasian dalam keuangan.",
        primarySource: "The Theory of Interest (Irving Fisher, 1930)",
        caveat: "Aproksimasi liniernya i ≈ r + π akurat saat suku bunga kecil; versi eksak (1 + i) = (1 + r)(1 + π) berlaku untuk semua tingkat.",
        variables: [
            { symbol: "i", meaning: "Suku bunga nominal (%)", unit: "%" },
            { symbol: "π", meaning: "Tingkat inflasi (%)", unit: "%" },
            { symbol: "r", meaning: "Suku bunga riil (%)", unit: "%" }
        ],
        inputs: [
            { id: "nominal", label: "Bunga Nominal (i)", unit: "%", defaultValue: "8", step: "any" },
            { id: "inflation", label: "Laju Inflasi (π)", unit: "%", defaultValue: "3", step: "any" }
        ],
        compute(v) {
            const iPct = Number(v.nominal);
            const piPct = Number(v.inflation);
            if (!Number.isFinite(iPct) || !Number.isFinite(piPct) || piPct <= -100) {
                return { ok: false, error: "Masukkan bunga nominal dan inflasi > −100%." };
            }
            const r = ((1 + iPct / 100) / (1 + piPct / 100) - 1) * 100;
            return {
                ok: true,
                resultLabel: "Suku Bunga Riil Eksak (r)",
                resultValue: `${fmt(r)}%  (hampiran ${fmt(iPct - piPct)}%)`,
                steps: [
                    `1 + i = ${fmt(1 + iPct / 100)},  1 + π = ${fmt(1 + piPct / 100)}`,
                    `1 + r = (1 + i) / (1 + π) = ${fmt((1 + iPct / 100) / (1 + piPct / 100))}`,
                    `r = ${fmt(r)}%`
                ]
            };
        }
    },
    "pauling-ionic": {
        key: "pauling-ionic",
        title: "Persentase Karakter Ionik Pauling",
        category: "Kimia",
        latex: "\\%\\text{Ionik} = \\left(1 - e^{-0.25(\\Delta\\chi)^2}\\right) \\times 100\\%",
        summary: "Mengestimasi seberapa kuat karakter ionik suatu ikatan kimia berdasarkan selisih keelektronegatifan dua atom.",
        primarySource: "The Nature of the Chemical Bond (Linus Pauling, 1939)",
        caveat: "Merupakan korelasi empiris Pauling (bukan batas mutlak mekanika kuantum) untuk menafsirkan polaritas ikatan.",
        variables: [
            { symbol: "Δχ", meaning: "Selisih skala keelektronegatifan |χ_A − χ_B|", unit: "-" }
        ],
        inputs: [
            { id: "dchi", label: "Selisih Keelektronegatifan (Δχ)", unit: "", defaultValue: "1.7", step: "0.01" }
        ],
        compute(v) {
            const dchi = Number(v.dchi);
            if (!Number.isFinite(dchi) || dchi < 0) {
                return { ok: false, error: "Masukkan Δχ ≥ 0." };
            }
            const frac = 1 - Math.exp(-0.25 * dchi * dchi);
            const pct = frac * 100;
            return {
                ok: true,
                resultLabel: "Karakter Ionik Ikatan",
                resultValue: `${fmt(pct)}%`,
                steps: [
                    `−0.25 × (${fmt(dchi)})² = ${fmt(-0.25 * dchi * dchi)}`,
                    `exp(−0.25 × Δχ²) = ${fmt(Math.exp(-0.25 * dchi * dchi))}`,
                    `%Ionik = (1 − ${fmt(Math.exp(-0.25 * dchi * dchi))}) × 100% = ${fmt(pct)}%`
                ]
            };
        }
    },
    "eratosthenes-earth": {
        key: "eratosthenes-earth",
        title: "Pengukuran Keliling Bumi",
        category: "Bangun Ruang",
        latex: "C = \\frac{360^\\circ}{\\theta} \\cdot d",
        summary: "Menentukan keliling Bumi dari selisih sudut bayangan matahari di dua kota berjarak d sepanjang meridian yang sama.",
        primarySource: "On the Measure of the Earth (c. 240 SM), direkam Cleomedes (On the Circular Motions)",
        caveat: "Eratosthenes mengukur sudut ~7.2° (1/50 lingkaran) antara Syene dan Aleksandria dengan jarak ~5000 stadia untuk memperoleh ~250.000–252.000 stadia.",
        variables: [
            { symbol: "θ", meaning: "Sudut bayangan matahari di titik utara", unit: "°" },
            { symbol: "d", meaning: "Jarak antara kedua kota", unit: "km" },
            { symbol: "C", meaning: "Taksiran keliling Bumi", unit: "km" }
        ],
        inputs: [
            { id: "theta", label: "Sudut Bayangan (θ)", unit: "°", defaultValue: "7.2", step: "any" },
            { id: "dist", label: "Jarak Dua Kota (d)", unit: "km", defaultValue: "800", step: "any" }
        ],
        compute(v) {
            const theta = Number(v.theta);
            const dist = Number(v.dist);
            if (!Number.isFinite(theta) || !Number.isFinite(dist) || theta <= 0 || theta > 180 || dist <= 0) {
                return { ok: false, error: "Masukkan 0 < θ ≤ 180° dan jarak d > 0." };
            }
            const c = (360 / theta) * dist;
            const r = c / (2 * Math.PI);
            return {
                ok: true,
                resultLabel: "Keliling Bumi (C)",
                resultValue: `${fmt(c)} km  (r ≈ ${fmt(r)} km)`,
                steps: [
                    `Rasio busur lingkaran = 360° / ${fmt(theta)}° = ${fmt(360 / theta)}`,
                    `Keliling C = ${fmt(360 / theta)} × ${fmt(dist)} = ${fmt(c)} km`
                ]
            };
        }
    },
    "pareto-distribution": {
        key: "pareto-distribution",
        title: "Distribusi Hukum Pangkat Pareto",
        category: "Teori Peluang",
        latex: "P(X > x) = \\left(\\frac{x_m}{x}\\right)^\\alpha,\\;\\; x \\ge x_m",
        summary: "Memodelkan distribusi ketimpangan kekayaan dan frekuensi kejadian langka berekor berat.",
        primarySource: "Cours d'économie politique (Vilfredo Pareto, 1896)",
        caveat: "Pareto mulanya menemukan bahwa sekitar 80% kepemilikan tanah di Italia terkonsentrasi pada ~20% penduduknya.",
        variables: [
            { symbol: "x_m", meaning: "Nilai minimum distribusi (x_m > 0)", unit: "-" },
            { symbol: "x", meaning: "Ambang nilai evaluasi (x ≥ x_m)", unit: "-" },
            { symbol: "α", meaning: "Indeks bentuk ekor Pareto (α > 0)", unit: "-" }
        ],
        inputs: [
            { id: "xm", label: "Ambang Minimum (x_m)", unit: "", defaultValue: "10", step: "any" },
            { id: "x", label: "Nilai Evaluasi (x)", unit: "", defaultValue: "50", step: "any" },
            { id: "alpha", label: "Indeks Pareto (α)", unit: "", defaultValue: "1.16", step: "any" }
        ],
        compute(v) {
            const xm = Number(v.xm);
            const x = Number(v.x);
            const alpha = Number(v.alpha);
            if (!Number.isFinite(xm) || !Number.isFinite(x) || !Number.isFinite(alpha) || xm <= 0 || x < xm || alpha <= 0) {
                return { ok: false, error: "Masukkan x_m > 0, x ≥ x_m, dan α > 0." };
            }
            const surv = Math.pow(xm / x, alpha);
            return {
                ok: true,
                resultLabel: `Peluang P(X > ${fmt(x)})`,
                resultValue: `${fmt(surv)}  (${fmt(surv * 100)}%)`,
                steps: [
                    `x_m / x = ${fmt(xm)} / ${fmt(x)} = ${fmt(xm / x)}`,
                    `(${fmt(xm / x)})^${fmt(alpha)} = ${fmt(surv)} (${fmt(surv * 100)}%)`
                ]
            };
        }
    },
    "verhulst-logistic": {
        key: "verhulst-logistic",
        title: "Persamaan Pertumbuhan Logistik",
        category: "Kalkulus",
        latex: "\\frac{dP}{dt} = rP\\left(1 - \\frac{P}{K}\\right)",
        summary: "Laju pertumbuhan populasi melambat saat mendekati kapasitas dukung maksimum lingkungannya K.",
        primarySource: "Correspondance Mathématique et Physique Vol. 10 (1838)",
        caveat: "Solusi fungsi sigmoid persamaan diferensial inilah yang kemudian dinamai fungsi logistik oleh Verhulst.",
        variables: [
            { symbol: "r", meaning: "Laju pertumbuhan intrinsik", unit: "t⁻¹" },
            { symbol: "P", meaning: "Ukuran populasi saat ini", unit: "-" },
            { symbol: "K", meaning: "Kapasitas dukung maksimum (K > 0)", unit: "-" }
        ],
        inputs: [
            { id: "r", label: "Laju Intrinsik (r)", unit: "", defaultValue: "0.4", step: "any" },
            { id: "p", label: "Populasi Saat Ini (P)", unit: "", defaultValue: "250", step: "any" },
            { id: "k", label: "Kapasitas Dukung (K)", unit: "", defaultValue: "1000", step: "any" }
        ],
        compute(v) {
            const r = Number(v.r);
            const p = Number(v.p);
            const k = Number(v.k);
            if (!Number.isFinite(r) || !Number.isFinite(p) || !Number.isFinite(k) || k <= 0 || p < 0) {
                return { ok: false, error: "Masukkan r valid, P ≥ 0, dan K > 0." };
            }
            const factor = 1 - p / k;
            const rate = r * p * factor;
            return {
                ok: true,
                resultLabel: "Laju Perubahan dP/dt",
                resultValue: `${fmt(rate)} / satuan waktu`,
                steps: [
                    `Sisa ruang dukung (1 − P/K) = 1 − ${fmt(p / k)} = ${fmt(factor)}`,
                    `dP/dt = ${fmt(r)} × ${fmt(p)} × ${fmt(factor)} = ${fmt(rate)}`
                ]
            };
        }
    },
    "cox-hazards": {
        key: "cox-hazards",
        title: "Model Hazard Proporsional Cox",
        category: "Teori Peluang",
        latex: "h(t\\mid x) = h_0(t)\\exp(\\beta x)",
        summary: "Mengukur rasio hazard (laju risiko kejadian) berdasarkan kovariat prediktor x dalam analisis kesintasan.",
        primarySource: "Regression Models and Life-Tables, J. R. Stat. Soc. B 34 (1972)",
        caveat: "Model semi-parametrik paling berpengaruh dalam biostatistika klinis dan uji reliabilitas teknik.",
        variables: [
            { symbol: "h₀(t)", meaning: "Hazard dasar pada x = 0", unit: "t⁻¹" },
            { symbol: "β", meaning: "Koefisien regresi kovariat", unit: "-" },
            { symbol: "x", meaning: "Nilai peubah prediktor", unit: "-" }
        ],
        inputs: [
            { id: "h0", label: "Hazard Dasar h₀(t)", unit: "", defaultValue: "0.05", step: "any" },
            { id: "beta", label: "Koefisien (β)", unit: "", defaultValue: "0.7", step: "any" },
            { id: "x", label: "Nilai Kovariat (x)", unit: "", defaultValue: "1", step: "any" }
        ],
        compute(v) {
            const h0 = Number(v.h0);
            const beta = Number(v.beta);
            const x = Number(v.x);
            if (!Number.isFinite(h0) || !Number.isFinite(beta) || !Number.isFinite(x) || h0 < 0) {
                return { ok: false, error: "Masukkan h₀(t) ≥ 0, β, dan x yang valid." };
            }
            const hr = Math.exp(beta * x);
            const h = h0 * hr;
            return {
                ok: true,
                resultLabel: "Hazard Prediksi h(t|x)",
                resultValue: `${fmt(h)}  (Hazard Ratio = ${fmt(hr)}×)`,
                steps: [
                    `Hazard Ratio = exp(${fmt(beta)} × ${fmt(x)}) = ${fmt(hr)}`,
                    `h(t|x) = ${fmt(h0)} × ${fmt(hr)} = ${fmt(h)}`
                ]
            };
        }
    },
    "kelvin-carnot": {
        key: "kelvin-carnot",
        title: "Efisiensi Termodinamika Skala Kelvin",
        category: "Fisika",
        latex: "\\eta_{\\max} = 1 - \\frac{T_C}{T_H}",
        summary: "Batas maksimum efisiensi mesin kalor yang beroperasi antara tandon dingin T_C dan tandon panas T_H dalam Kelvin.",
        primarySource: "On an Absolute Thermometric Scale (William Thomson / Lord Kelvin, 1848)",
        caveat: "Dibangun di atas siklus ideal Sadi Carnot (1824); Kelvin menggunakannya untuk mendefinisikan skala suhu mutlak bebas zat termometrik.",
        variables: [
            { symbol: "T_C", meaning: "Suhu tandon dingin (Kelvin > 0)", unit: "K" },
            { symbol: "T_H", meaning: "Suhu tandon panas (T_H ≥ T_C)", unit: "K" },
            { symbol: "η", meaning: "Efisiensi maksimum Carnot", unit: "%" }
        ],
        inputs: [
            { id: "tc", label: "Suhu Dingin (T_C)", unit: "K", defaultValue: "300", step: "any" },
            { id: "th", label: "Suhu Panas (T_H)", unit: "K", defaultValue: "600", step: "any" }
        ],
        compute(v) {
            const tc = Number(v.tc);
            const th = Number(v.th);
            if (!Number.isFinite(tc) || !Number.isFinite(th) || tc <= 0 || th < tc) {
                return { ok: false, error: "Masukkan suhu Kelvin dengan T_C > 0 dan T_H ≥ T_C." };
            }
            const eta = 1 - tc / th;
            return {
                ok: true,
                resultLabel: "Efisiensi Maksimum (η)",
                resultValue: `${fmt(eta * 100)}%  (η = ${fmt(eta)})`,
                steps: [
                    `Rasio suhu T_C / T_H = ${fmt(tc)} / ${fmt(th)} = ${fmt(tc / th)}`,
                    `η = 1 − ${fmt(tc / th)} = ${fmt(eta)} (${fmt(eta * 100)}%)`
                ]
            };
        }
    }
};

export const LANDMARK_FORMULA_LIST = Object.values(LANDMARK_FORMULAS);

export function getLandmarkFormula(key) {
    if (!key) return null;
    return LANDMARK_FORMULAS[String(key)] || null;
}
