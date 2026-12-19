const MANIFESTS = {
    search: [
        "Fitur: Pathfinding Arena (/search)",
        "- Grid interaktif 22x40 sel Canvas 2D untuk simulasi graf.",
        "- Algoritma: BFS (Breadth-First), DFS (Depth-First), Dijkstra (Shortest Path).",
        "- Interaksi: Klik & geser untuk rintangan dinding, pindahkan Start (hijau) & Target (merah), Generate Maze otomatis, Clear Walls, Clear Path.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Pathfinding Arena](/search)"
    ].join("\n"),

    sort: [
        "Fitur: Sorting Visualizer (/sort)",
        "- Animasi visualisasi algoritma pengurutan pada 60 FPS.",
        "- Algoritma: Bubble Sort, Selection Sort, Insertion Sort, Quick Sort, Merge Sort, Shaker Sort.",
        "- Mode: Bar 2D dan Lingkaran Disparitas Spektrum Warna 360 derajat.",
        "- Kontrol: Randomize & Skenario Terburuk (Worst Case).",
        "- Arahkan pengguna dengan tautan markdown: [Buka Sorting Visualizer](/sort)"
    ].join("\n"),

    logistic: [
        "Fitur: Logistic Regression Interaktif (/math/ai/12 & /logistic.html)",
        "- Kalkulator step-by-step lengkap: tabel z, sigmoid, log loss, gradien, update bobot, Konsep dari Nol, dan Mode Latihan interaktif multi-iterasi di [Kalkulator Logistic Regression](/math/ai/12).",
        "- Simulasi visual 2D & 1D Sigmoid, kurva BCE loss, Confusion Matrix, preset Latihan 4 Baris, dan tantangan interaktif di [Lab Logistic Regression](/logistic.html).",
        "- Arahkan pengguna ke kedua tautan markdown tersebut bila relevan."
    ].join("\n"),

    decisionTree: [
        "Fitur: Decision Tree Interaktif (/math/ai/13)",
        "- Kalkulator ID3 (Entropy & Information Gain) langkah demi langkah mulai dari probabilitas root, entropi root, evaluasi semua fitur kandidat, hingga diagram SVG pohon keputusan di [Kalkulator Decision Tree](/math/ai/13).",
        "- Arahkan pengguna dengan tautan markdown: [Kalkulator Decision Tree](/math/ai/13)"
    ].join("\n"),

    knn: [
        "Fitur: K-Nearest Neighbours Interaktif (/math/ai/14)",
        "- Kalkulator KNN klasifikasi step-by-step: tabel input latih & query (att_q, asg_q, k), jarak Euclidean (dx, dy, d^2, d, peringkat & seri), plot sebar 2D dengan cincin tetangga konsentris, perbandingan k = 1/3/5/7 (Sinyal 1 margin & Sinyal 2 jarak), serta voting berbobot 1/d^2 di [Kalkulator K-Nearest Neighbours](/math/ai/14).",
        "- Arahkan pengguna dengan tautan markdown: [Kalkulator K-Nearest Neighbours](/math/ai/14)"
    ].join("\n"),

    math: [
        "Fitur: Interactive STEM Laboratory (/math)",
        "- 25 modul komputasi matematika dan kalkulator sains interaktif.",
        "- Topik: Kecerdasan Artifisial (Genetika), Teori Peluang (Bayes, Distribusi Normal), Kalkulus (Integral Riemann), Matriks & Vektor, Manajemen Proyek (Rate of Performance), serta Simulasi 3D Kerucut & Kubus berputar.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Math Laboratory](/math)"
    ].join("\n"),

    meet: [
        "Fitur: Meteor Meet (/meet)",
        "- Ruang rapat video & audio online tanpa login berbasis WebRTC P2P langsung (maksimal 8 peserta per ruang).",
        "- Fitur: Buat ruang 1 klik, bagikan tautan undangan, pratinjau kamera/mikrofon, berbagi layar (screen share), angkat tangan, reaksi emoji, chat rapat real-time, dan rangkuman rapat AI Bahasa Indonesia.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Meet](/meet)"
    ].join("\n"),

    drop: [
        "Fitur: Meteor Drop (/drop)",
        "- Transfer file P2P unlimited ala AirDrop lintas perangkat (Android, iOS, Windows, macOS, Linux) tanpa login dan tanpa upload ke server.",
        "- Fitur: Radar otomatis perangkat di Wi-Fi yang sama, ruang kode 6 huruf & QR Code lintas jaringan, WebRTC DataChannel E2EE, streaming langsung ke disk untuk file multi-GB, verifikasi SHA-256, serta kirim teks/clipboard instan.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Drop](/drop)"
    ].join("\n"),

    doc: [
        "Fitur: Meteor Doc (/doc)",
        "- Penyelamat berkas 100% lokal di browser (0 byte upload ke server, Rp 0, tanpa login, tetap jalan offline).",
        "- PDF Studio: gabung, pisah, putar, hapus, urutkan, dan foto-ke-PDF.",
        "- Kompres Target Ukuran KB (PDF & foto) dengan preset portal nyata (< 100 KB, < 200 KB, < 300 KB, < 500 KB, < 1 MB, atau custom).",
        "- Watermark KTP & Dokumen Sensitif anti-pinjol (pola diagonal penuh anti-crop + tanggal otomatis).",
        "- Tanda Tangan Digital (e-Sign) di PDF: pad coretan atau ubah foto TTD kertas jadi PNG transparan, lalu geser di atas halaman.",
        "- Pas Foto presisi 2x3, 3x4, 4x6 + ganti warna latar + lembar cetak 4R/A4, cocok untuk CPNS dan lamaran kerja.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Doc](/doc)"
    ].join("\n"),

    scan: [
        "Fitur: Meteor Scan & Sensor (/scan)",
        "- Alat 100% lokal di browser (0 byte upload ke server, Rp 0, tanpa login, tetap jalan offline).",
        "- Mode Fotokopian Ajaib: tarik 4 sudut foto dokumen miring, luruskan otomatis dengan perspective warp, hapus bayangan tangan/meja (Sauvola adaptive threshold), hasilkan dokumen putih bersih, ekspor JPG/PNG/PDF.",
        "- Mode Jahit & Sensor Bukti: gabung 2 sampai 15 screenshot vertikal lalu sensor area sensitif (nomor HP, rekening, NIK, wajah) dengan blok solid permanen atau pixelate, metadata EXIF dihapus saat ekspor.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Scan & Sensor](/scan)"
    ].join("\n"),

    record: [
        "Fitur: Meteor Record (/record)",
        "- Perekam layar, webcam bubble, mikrofon, dan audio sistem/tab 100% lokal di browser tanpa login dan tanpa upload ke server.",
        "- Fitur: mode Layar Saja / Layar + Kamera Bubble / Kamera Saja, Audio Mixer terpisah, HUD melayang (Picture-in-Picture), bingkai studio, penyimpanan lokal tahan-crash, trim awal-akhir, ambil frame PNG, dan ekspor MP4 atau WebM.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Record](/record)"
    ].join("\n"),

    studio: [
        "Fitur: Meteor Studio (/studio)",
        "- Studio foto AI 100% lokal di browser (0 byte upload, resolusi asli penuh, Rp 0, tanpa login).",
        "- Fitur: 1-klik hapus latar (briaai/RMBG-1.4 WebGPU/WASM) + bayangan studio UMKM, kuas Magic Erase hapus objek mengganggu, batch hingga 100 foto (.heic iPhone ke JPG/PNG/WebP + hapus EXIF lokasi GPS otomatis + unduh ZIP), serta estafet 1-klik ke Meteor Doc (/doc) untuk Pas Foto 3x4 dan Katalog PDF.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Studio](/studio)"
    ].join("\n"),

    agent: [
        "Fitur: Meteor Agent (/agent)",
        "- AI coding workspace lokal di browser (tanpa login, kode tidak disimpan di server).",
        "- Fitur: buka folder lokal langsung di Chrome/Edge atau pakai Scratchpad browser, Fast Composer edit multi-file lewat native tool calls, peninjau line diff + persetujuan perubahan, checkpoint rollback 1-klik per giliran, deteksi AGENTS.md, dan dukungan opsional Meteor Agent Bridge untuk menjalankan perintah terminal & tes lokal.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Agent](/agent)"
    ].join("\n"),

    sudoku: [
        "Fitur: Meteor Sudoku (/sudoku)",
        "- Permainan Sudoku gratis di browser dengan edisi harian deterministik, 7 tingkat kesulitan (Amatir, Beginner, Mudah sampai Master), catatan pensil klasik, dan impor papan kustom dengan validasi solusi unik.",
        "- Coach Logika bertahap 3 fase yang mengajari 11 teknik manusia dari Naked Single sampai X-Wing, Skyscraper, Two-String Kite, Y-Wing, dan Swordfish (bagian dari hub Think).",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Sudoku](/sudoku)"
    ].join("\n"),

    think: [
        "Fitur: Meteor Think Hub (/think)",
        "- Pusat pemulihan kemampuan berpikir kritis 100% lokal di browser tanpa login: Paket Latihan Harian 3 tahap, Profil Imunitas Kognitif 4 Sumbu dengan Kalibrasi Keyakinan, serta tautan arena Think.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Meteor Think](/think)"
    ].join("\n"),

    literacy: [
        "Fitur: Think Literacy PISA Level 5 (/literacy)",
        "- Latihan membaca teks panjang mendalam bertahap tanpa ringkasan instan untuk memisahkan fakta terverifikasi, opini, dan bukti lemah.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Think Literacy](/literacy)"
    ].join("\n"),

    radar: [
        "Fitur: Slop & Consensus Radar (/radar)",
        "- Simulasi feed dan utas komentar untuk melatih deteksi rekayasa konsensus, pemicu emosi primitif, dan konten buatan mesin tanpa label, disertai kasus kontrol valid.",
        "- Arahkan pengguna dengan tautan markdown: [Buka Radar Konsensus](/radar)"
    ].join("\n"),

    exoskeleton: [
        "Fitur: AI Exoskeleton Lab (/exoskeleton)",
        "- Protokol Think-First: kunci dugaan awal Anda sebelum membuka draf otomatis, lalu audit celah angka, bias konteks, dan kalibrasi keyakinan diri.",
        "- Arahkan pengguna dengan tautan markdown: [Buka AI Exoskeleton](/exoskeleton)"
    ].join("\n"),

    ecosystem: [
        "Ekosistem Web Meteor dikelompokkan menjadi empat pintu berbasis tujuan:",
        "- [Tools](/tools): alat kerja sehari-hari (Agent, Doc, Scan, Studio, Drop, Meet, Record, Web to Markdown, Plot).",
        "- [Learn](/learn): lab STEM dan algoritma (Math, DSA, regresi, cipher, pola bilangan, centrality, LCG).",
        "- [Explore](/explore): dunia 3D, simulasi, dan benchmark (Voxel, Los Santos 3D, Solar System, Boids, Obstacle Paradox, Multiple Window, AI Benchmarks).",
        "- [Think](/think): pusat pemulihan berpikir kritis lokal (Latihan Harian, Think Literacy /literacy, Radar Konsensus /radar, AI Exoskeleton /exoskeleton, Meteor Sudoku /sudoku).",
        "- [All Features](/lab): semua fitur dalam satu halaman yang bisa dicari.",
        "- [Math Lab](/math): 25 kalkulator STEM interaktif & simulasi 3D.",
        "- [Sort Visualizer](/sort): Visualisasi 6 algoritma sorting (Bar & Lingkaran 360 derajat).",
        "- [Pathfinding Arena](/search): Simulasi interaktif pencarian rute BFS, DFS, Dijkstra pada arena labirin.",
        "- [Meteor Doc](/doc): Gabung/pisah PDF, kompres target KB, watermark KTP, tanda tangan PDF, dan pas foto 100% lokal.",
        "- [Meteor Scan & Sensor](/scan): Luruskan dokumen miring, hapus bayangan, jahit screenshot, dan sensor bukti chat permanen 100% lokal.",
        "- [Lab](/lab): Eksperimen komputasi, Meteor Drop (/drop), Meteor Meet (/meet), Boids, Caesar Cipher, Number Patterns, Centrality, dan LCG (/lcg).",
        "- Arahkan pengguna dengan tautan markdown ke halaman yang relevan."
    ].join("\n")
};

const PATTERNS = {
    search: /\b(search|pathfinding|rute|labirin|maze|bfs|dfs|dijkstra|jalur\s+terpendek|arena)\b/i,
    sort: /\b(sort|sorting|pengurutan|mengurutkan|bubble\s*sort|quicksort|quick\s*sort|merge\s*sort|shaker\s*sort|insertion\s*sort|selection\s*sort)\b/i,
    logistic: /\b(logistic\s*regression|regresi\s*logistik|sigmoid|log\s*loss|binary\s*cross[\s-]*entropy|decision\s*boundary|gradient\s*descent)\b/i,
    decisionTree: /\b(decision\s*tree|pohon\s*keputusan|entropy|entropi|information\s*gain|gini(\s*index)?|gain\s*ratio|split\s*info(rmation)?|id3|c4\.5|cart|pruning|regression\s*tree)\b/i,
    knn: /\b(k[\s-]*nearest\s*neighbou?rs?|knn|tetangga\s*terdekat|euclidean\s*distance|jarak\s*euclidean|weighted\s*knn)\b/i,
    math: /\b(math|matematika|kalkulator|rumus|bayes|riemann|integral|determinan|matriks|vektor|kubus|kerucut|genetika|kromosom|manajemen\s*proyek|performance)\b/i,
    meet: /\b(meet|meeting|rapat|video\s*call|vidcall|teleconference|zoom|google\s*meet|screen\s*share|panggilan\s*video)\b/i,
    doc: /\b(pdf|gabung\s*pdf|merge\s*pdf|pisah\s*pdf|split\s*pdf|kompres\s*(pdf|foto|file|dokumen|gambar)|compress\s*pdf|perkecil\s*(ukuran|pdf|foto)|watermark|tanda\s*tangan|ttd|e-?sign|tandatangan|pas\s*foto|pasfoto|2x3|3x4|4x6|cpns)\b/i,
    scan: /\b(scan\s*dokumen|fotokopi|scan\s*ktp|luruskan|hapus\s*bayangan|perspektif|jahit\s*screenshot|gabung\s*screenshot|sensor|redact|pixelate|blur|bukti\s*chat|sambung\s*screenshot)\b/i,
    drop: /\b(meteor\s*drop|airdrop|kirim\s*file|transfer\s*file|share\s*file|p2p\s*file|kirim\s*video|pindah\s*file|pairdrop|toffeeshare)\b/i,
    record: /\b(screen\s*record(er)?|rekam\s*layar|merekam\s*layar|perekam\s*layar|rekam\s*video|meteor\s*record|screen\s*capture)\b/i,
    studio: /\b(remove\s*bg|hapus\s*(latar|background|bg|objek)|magic\s*erase|heic|hapus\s*exif|foto\s*produk|meteor\s*studio)\b/i,
    agent: /\b(meteor\s*agent|coding\s*agent|ai\s*agent|workspace\s*kode|edit\s*(folder|repo|proyek)|diff\s*viewer|agent\s*ide)\b/i,
    sudoku: /\b(sudoku|main\s*sudoku|teka[\s-]*teki\s*sudoku|x-?wing|swordfish|meteor\s*sudoku)\b/i,
    think: /\b(think\s*hub|meteor\s*think|latihan\s*kognitif|latihan\s*harian\s*think)\b/i,
    literacy: /\b(think\s*literacy|latihan\s*literasi\s*pisa|pisa\s*level\s*5(\s*meteor)?)\b/i,
    radar: /\b(radar\s*(ilusi\s*)?(konsensus|slop)|ilusi\s*konsensus\s*(meteor|radar))\b/i,
    exoskeleton: /\b(lab\s*exoskeleton|exoskeleton\s*(think|lab|audit|meteor)|audit\s*draf\s*otomatis\s*meteor)\b/i,
    ecosystem: /\b(fitur|menu|halaman|bisa\s+apa|kemampuan|fasilitas|website\s+ini|web\s+ini|aplikasi\s+ini|navigation|navigasi)\b/i
};

function hasRecentContext(messages, pathKey) {
    if (!messages || messages.length === 0) return false;
    const checkCount = Math.min(messages.length, 4);
    for (let i = messages.length - checkCount; i < messages.length; i++) {
        const content = messages[i]?.content || "";
        if (content.includes(`/${pathKey}`)) {
            return true;
        }
    }
    return false;
}

export function getFeatureContext(userText, messages = []) {
    if (!userText || typeof userText !== "string") return null;

    if (PATTERNS.search.test(userText)) {
        if (!hasRecentContext(messages, "search")) {
            return MANIFESTS.search;
        }
    }

    if (PATTERNS.sort.test(userText)) {
        if (!hasRecentContext(messages, "sort")) {
            return MANIFESTS.sort;
        }
    }

    if (PATTERNS.logistic.test(userText)) {
        if (!hasRecentContext(messages, "math/ai/12") && !hasRecentContext(messages, "logistic.html")) {
            return MANIFESTS.logistic;
        }
    }

    if (PATTERNS.decisionTree.test(userText)) {
        if (!hasRecentContext(messages, "math/ai/13")) {
            return MANIFESTS.decisionTree;
        }
    }

    if (PATTERNS.knn.test(userText)) {
        if (!hasRecentContext(messages, "math/ai/14")) {
            return MANIFESTS.knn;
        }
    }

    if (PATTERNS.math.test(userText)) {
        if (!hasRecentContext(messages, "math")) {
            return MANIFESTS.math;
        }
    }

    if (PATTERNS.meet.test(userText)) {
        if (!hasRecentContext(messages, "meet")) {
            return MANIFESTS.meet;
        }
    }

    if (PATTERNS.drop.test(userText)) {
        if (!hasRecentContext(messages, "drop")) {
            return MANIFESTS.drop;
        }
    }

    if (PATTERNS.doc.test(userText)) {
        if (!hasRecentContext(messages, "doc")) {
            return MANIFESTS.doc;
        }
    }

    if (PATTERNS.scan.test(userText)) {
        if (!hasRecentContext(messages, "scan")) {
            return MANIFESTS.scan;
        }
    }

    if (PATTERNS.record.test(userText)) {
        if (!hasRecentContext(messages, "record")) {
            return MANIFESTS.record;
        }
    }

    if (PATTERNS.studio.test(userText)) {
        if (!hasRecentContext(messages, "studio")) {
            return MANIFESTS.studio;
        }
    }

    if (PATTERNS.agent.test(userText)) {
        if (!hasRecentContext(messages, "agent")) {
            return MANIFESTS.agent;
        }
    }

    if (PATTERNS.sudoku.test(userText)) {
        if (!hasRecentContext(messages, "sudoku")) {
            return MANIFESTS.sudoku;
        }
    }

    if (PATTERNS.literacy.test(userText)) {
        if (!hasRecentContext(messages, "literacy")) {
            return MANIFESTS.literacy;
        }
    }

    if (PATTERNS.radar.test(userText)) {
        if (!hasRecentContext(messages, "radar")) {
            return MANIFESTS.radar;
        }
    }

    if (PATTERNS.exoskeleton.test(userText)) {
        if (!hasRecentContext(messages, "exoskeleton")) {
            return MANIFESTS.exoskeleton;
        }
    }

    if (PATTERNS.think.test(userText)) {
        if (!hasRecentContext(messages, "think")) {
            return MANIFESTS.think;
        }
    }

    if (PATTERNS.ecosystem.test(userText)) {
        return MANIFESTS.ecosystem;
    }

    return null;
}
