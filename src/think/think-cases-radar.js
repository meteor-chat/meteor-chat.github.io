export const RADAR_CASES = Object.freeze([
    {
        id: "rad-health-slop",
        title: "Klip Kesehatan Cepat: Detoks Ginjal 3 Malam",
        channel: "Video Singkat Viral",
        author: "@sehat_instan99",
        timeLabel: "4 jam lalu",
        statsDisplay: "148 rb suka · 2.410 komentar",
        postText: "RAHASIA YANG DISEMBUNYIKAN RUMAH SAKIT! Cukup rebus 3 lembar daun liar ini tiap malam, pasien cuci darah langsung sembuh total dalam 72 jam tanpa obat dokter. Bagikan sebelum video ini dihapus!",
        sourceNote: "Sumber: Akun tanpa identitas penulis dan tanpa rujukan jurnal medis.",
        comments: [
            {
                id: "c1",
                author: "@budi_real01",
                likes: 1840,
                text: "Benar banget, paman saya sudah coba 3 hari langsung berhenti cuci darah. Media gak pernah bahas ini!",
                stanceHint: "Pola kesaksian seragam dengan likes sangat tinggi pada jam awal."
            },
            {
                id: "c2",
                author: "@sari_herbal88",
                likes: 1412,
                text: "Saksi nyata! Dokter cuma mau jualan obat mahal, untung ketemu video ini.",
                stanceHint: "Memperkuat narasi konspirasi tanpa bukti verifikasi apa pun."
            },
            {
                id: "c3",
                author: "@dr_indra_spk",
                likes: 4,
                text: "Hati-hati, menghentikan dialisis tanpa pemeriksaan laboratorium berisiko keracunan cairan dan fatal.",
                stanceHint: "Komentar medis terverifikasi tenggelam di bagian bawah."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "RAHASIA YANG DISEMBUNYIKAN RUMAH SAKIT!",
                kind: "red_flag",
                signalLabel: "Pemicu Emosi & Konspirasi",
                explain: "Frasa ketakutan instan dan klaim rahasia besar sering dipakai memancing klik impulsif sebelum pembaca sempat memeriksa fakta."
            },
            {
                id: "h2",
                snippet: "sembuh total dalam 72 jam tanpa obat dokter",
                kind: "red_flag",
                signalLabel: "Harapan Solusi Ajaib",
                explain: "Janji penyembuhan kondisi medis berat dalam hitungan hari tanpa uji klinis adalah ciri utama konten penipuan kesehatan."
            },
            {
                id: "h3",
                snippet: "Benar banget, paman saya sudah coba 3 hari langsung berhenti cuci darah.",
                kind: "red_flag",
                signalLabel: "Ilusi Konsensus Komentar",
                explain: "Kesaksian generik yang meraih ribuan likes tanpa detail medis mengelabui pembaca agar menurunkan kewaspadaan kritis."
            },
            {
                id: "h4",
                snippet: "menghentikan dialisis tanpa pemeriksaan laboratorium berisiko keracunan cairan",
                kind: "verified_cue",
                signalLabel: "Peringatan Risiko Terukur",
                explain: "Komentar kehati-hatian klinis yang masuk akal meski tenggelam akibat algoritma likes."
            }
        ],
        verdict: "manipulatif",
        forensicSummary: "Konten menggabungkan seluruh pemicu emosi primitif (takut pada dokter, harapan solusi ajaib 72 jam) dengan ilusi konsensus komentar bernada seragam tanpa sumber klinis."
    },
    {
        id: "rad-sad-music-slop",
        title: "Kisah Sedih Anak Yatim & Label Buatan Mesin yang Dihapus",
        channel: "Beranda Musik & Cerita",
        author: "@melodi_harapan_id",
        timeLabel: "1 hari lalu",
        statsDisplay: "1,2 jt tayangan · 95 rb suka",
        postText: "Dengarkan lagu ciptaan anak 8 tahun di kolong jembatan yang menangis merekam pakai HP rusak agar bisa membelikan ibunya beras malam ini. Jangan skip kalau kamu masih punya hati!",
        sourceNote: "Sumber: Audio bersuara dewasa mulus studio; deskripsi tidak mencantumkan label konten sintetis.",
        comments: [
            {
                id: "c1",
                author: "@nisa_cantik2",
                likes: 4200,
                text: "Ya ampun gak kuat air mata menetes, liriknya asli menyentuh hati banget!",
                stanceHint: "Terjebak manipulasi emosi tanpa menyadari anomali audio dan visual."
            },
            {
                id: "c2",
                author: "@audio_nerd",
                likes: 19,
                text: "Perhatikan napas vokalnya gak ada jeda dan 6 jari anak di thumbnail gambarnya. Ini lagu sintetis tanpa label.",
                stanceHint: "Analisis teknis yang mengidentifikasi ketidakselarasan audio-visual."
            },
            {
                id: "c3",
                author: "@melodi_harapan_id",
                likes: 810,
                text: "Cek keranjang donasi di profil untuk bantu adik kecil ini ya kak.",
                stanceHint: "Monetisasi langsung memanfaatkan simpati palsu."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "Jangan skip kalau kamu masih punya hati!",
                kind: "red_flag",
                signalLabel: "Manipulasi Rasa Bersalah",
                explain: "Memaksa keterlibatan penonton lewat rasa bersalah adalah taktik klasik penahan durasi tonton (attention economy)."
            },
            {
                id: "h2",
                snippet: "Perhatikan napas vokalnya gak ada jeda dan 6 jari anak di thumbnail gambarnya.",
                kind: "verified_cue",
                signalLabel: "Pengamatan Teknis Anomali Media",
                explain: "Catatan skeptis yang valid: ketidakkonsistenan napas vokal dan cacat visual 6 jari membantu membongkar manipulasi di balik skenario rekaman HP rusak."
            },
            {
                id: "h3",
                snippet: "Cek keranjang donasi di profil untuk bantu adik kecil ini ya kak.",
                kind: "red_flag",
                signalLabel: "Eksploitasi Donasi",
                explain: "Mengubah cerita fiktif menyedihkan menjadi penggalangan dana komersial tanpa verifikasi identitas penerima."
            },
            {
                id: "h4",
                snippet: "deskripsi tidak mencantumkan label konten sintetis",
                kind: "red_flag",
                signalLabel: "Label Konten Sintetis Disembunyikan",
                explain: "Menghilangkan keterangan buatan mesin menjaga simpati dan interaksi tinggi meski konteks fisiknya janggal."
            }
        ],
        verdict: "manipulatif",
        forensicSummary: "Contoh nyata ekonomi atensi: memakai persona anak kecil menangis hasil generasi mesin dan menyembunyikan label sintetis demi menjaga tinggi interaksi emosional serta aliran donasi."
    },
    {
        id: "rad-valid-puskesmas",
        title: "Laporan Triwulan Penurunan Kasus DBD Tingkat Kecamatan",
        channel: "Berita Kesehatan Daerah",
        author: "@dinkes_kota_resmi",
        timeLabel: "6 jam lalu",
        statsDisplay: "1.820 suka · 142 komentar",
        postText: "Selama Januari hingga Juni 2026, insiden demam berdarah di Kecamatan Melati turun dari 112 kasus per 100 ribu penduduk menjadi 64 kasus per 100 ribu penduduk. Penurunan ini beriringan dengan program rutin pemberantasan sarang nyamuk mingguan di 14 kelurahan, meski data belum mencakup puncak musim hujan November.",
        sourceNote: "Sumber: Buletin Epidemiologi Dinkes Daerah Triwulan II 2026 (tautan PDF terbuka terlampir).",
        comments: [
            {
                id: "c1",
                author: "@rt04_sukamaju",
                likes: 85,
                text: "Di kelurahan kami memang kerja bakti rutin jalan terus, tapi selokan barat pasar masih sering tergenang.",
                stanceHint: "Tanggapan warga spesifik lokasi beserta catatan kekurangan."
            },
            {
                id: "c2",
                author: "@ahli_kesling",
                likes: 61,
                text: "Bagus sekali catatan batas waktu Januari-Juni dicantumkan terbuka agar orang tidak langsung menyimpulkan aman setahun penuh.",
                stanceHint: "Menilai positif transparansi metodologi."
            },
            {
                id: "c3",
                author: "@warga_peduli",
                likes: 28,
                text: "Tautan tabel per kelurahan di halaman 7 laporan PDF bisa diunduh dengan cepat dan angkanya cocok.",
                stanceHint: "Konfirmasi independensi pengecekan sumber primer."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "turun dari 112 kasus per 100 ribu penduduk menjadi 64 kasus per 100 ribu penduduk",
                kind: "verified_cue",
                signalLabel: "Angka dengan Penyebut Jelas",
                explain: "Pemakaian rasio per 100 ribu penduduk mencegah distorsi ukuran populasi antar-wilayah."
            },
            {
                id: "h2",
                snippet: "meski data belum mencakup puncak musim hujan November",
                kind: "verified_cue",
                signalLabel: "Transparansi Batas Data",
                explain: "Laporan kredibel secara jujur mencantumkan periode data dan faktor musiman yang belum masuk hitungan."
            },
            {
                id: "h3",
                snippet: "Buletin Epidemiologi Dinkes Daerah Triwulan II 2026 (tautan PDF terbuka terlampir)",
                kind: "verified_cue",
                signalLabel: "Sumber Primer Dapat Diaudit",
                explain: "Tersedia dokumen rujukan terbuka bernomor publikasi yang dapat diverifikasi langsung oleh siapa pun."
            }
        ],
        verdict: "valid_terverifikasi",
        forensicSummary: "Kasus kontrol valid: menyajikan angka per kapita yang jelas, memaparkan batasan periode musiman secara jujur, melampirkan sumber primer terbuka, serta menampilkan komentar warga yang beragam dan realistis."
    },
    {
        id: "rad-crypto-cuan",
        title: "Sistem Otomatis Profit Tetap 4 Persen Sehari Tanpa Risiko",
        channel: "Komunitas Finansial Cepat",
        author: "@mentor_cuan_emas",
        timeLabel: "2 jam lalu",
        statsDisplay: "412 rb tayangan · 980 komentar",
        postText: "Masih kerja gaji UMR? Alat trading pintar kami mencetak profit PASTI 4 persen setiap hari meski pasar turun! Modal kecil 500 ribu jadi ratusan juta akhir tahun. Slot tinggal 7 orang lagi sebelum link ditutup!",
        sourceNote: "Sumber: Akun baru berusia 3 minggu tanpa izin pengawas jasa keuangan.",
        comments: [
            {
                id: "c1",
                author: "@rina_sukses77",
                likes: 920,
                text: "Makasih coach! Baru gabung Selasa lalu hari ini cair 8 juta ke rekening. Cek inbox dong mau tambah deposit!",
                stanceHint: "Komentar pancingan cepat kaya berpola waktu mustahil."
            },
            {
                id: "c2",
                author: "@hendra_pro88",
                likes: 880,
                text: "Alhamdulillah lunas cicilan berkat sistem ini. Yang ragu silakan DM coach saja langsung.",
                stanceHint: "Mendorong audiens keluar ke pesan pribadi menghindari jejak."
            },
            {
                id: "c3",
                author: "@audit_keuangan",
                likes: 3,
                text: "Bunga 4% majemuk sehari berarti 500 ribu menjadi triliunan dalam setahun. Secara matematika mustahil.",
                stanceHint: "Bantahan aritmetika dasar yang diabaikan mayoritas penonton."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "mencetak profit PASTI 4 persen setiap hari meski pasar turun!",
                kind: "red_flag",
                signalLabel: "Imbal Hasil Mustahil Tanpa Risiko",
                explain: "Di keuangan nyata, imbal hasil tetap tinggi setiap hari tanpa risiko pasar bertentangan dengan hukum aritmetika compounding dan ekonomi."
            },
            {
                id: "h2",
                snippet: "Slot tinggal 7 orang lagi sebelum link ditutup!",
                kind: "red_flag",
                signalLabel: "Tekanan Kelangkaan Palsu",
                explain: "Membatasi waktu atau slot secara mendesak sengaja dibuat agar korban bertindak cepat sebelum menghitung ulang atau mengecek izin."
            },
            {
                id: "h3",
                snippet: "Bunga 4% majemuk sehari berarti 500 ribu menjadi triliunan dalam setahun.",
                kind: "verified_cue",
                signalLabel: "Uji Kewarasan Matematis",
                explain: "Pengecekan hitung sederhana langsung membongkar ketidakmasukakalan angka promosi."
            }
        ],
        verdict: "manipulatif",
        forensicSummary: "Menggunakan urgensi palsu, janji profit harian mustahil (1,04 pangkat 365 melampaui jutaan kali lipat), serta komentar testimoni terkoordinasi untuk menjerat korban."
    },
    {
        id: "rad-policy-consensus",
        title: "Utas Debat Kebijakan Transportasi dengan Serbuan Balasan",
        channel: "Forum Opini Publik",
        author: "@suara_rakyat_real",
        timeLabel: "3 jam lalu",
        statsDisplay: "15 rb suka · 1.920 balasan",
        postText: "Jelas sudah 99 persen warga menolak proyek jalur sepeda karena bikin macet total tiap pagi. Cuma orang yang gak kerja di jalan yang masih membela kebijakan aneh ini.",
        sourceNote: "Sumber: Opini akun anonim tanpa lampiran survei resmi maupun data kecepatan lalu lintas.",
        comments: [
            {
                id: "c1",
                author: "@akun_49102",
                likes: 2150,
                text: "Setuju 100%, cuma pembayar pajak palsu yang mendukung proyek ini!",
                stanceHint: "Labelisasi emosi keras bernada menyerang pribadi."
            },
            {
                id: "c2",
                author: "@akun_49105",
                likes: 2090,
                text: "Setuju 100%, pembela proyek ini pasti dibayar pejabat atau gak pernah naik motor.",
                stanceHint: "Kemiripan frasa identik antar-akun anonim dalam hitungan detik."
            },
            {
                id: "c3",
                author: "@riset_transport",
                likes: 12,
                text: "Data dinas jalanan menunjukkan rasio kemacetan titik tersebut naik sejak penutupan putar balik Oktober, bukan karena lajur sepeda 1,5 meter.",
                stanceHint: "Argumen berbasis kronologi lapangan yang diserang balasan emosional."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "Jelas sudah 99 persen warga menolak proyek jalur sepeda",
                kind: "red_flag",
                signalLabel: "Klaim Konsensus Fiktif",
                explain: "Menyebut angka konsensus 99 persen tanpa jajak pendapat acak adalah rekayasa opini untuk memojokkan pendapat berbeda."
            },
            {
                id: "h2",
                snippet: "Setuju 100%, pembela proyek ini pasti dibayar pejabat atau gak pernah naik motor.",
                kind: "red_flag",
                signalLabel: "Pola Akun Kembar & Intimidasi",
                explain: "Struktur kalimat hampir persis dengan akun lain disertai tuduhan motif memaksa pembaca kritis mundur dari diskusi (Dark Forest)."
            },
            {
                id: "h3",
                snippet: "rasio kemacetan titik tersebut naik sejak penutupan putar balik Oktober",
                kind: "verified_cue",
                signalLabel: "Pembedaan Penyebab Alternatif",
                explain: "Menunjukkan variabel waktu lain di lapangan yang wajib diperiksa sebelum menarik sebab-akibat tunggal."
            }
        ],
        verdict: "manipulatif",
        forensicSummary: "Rekayasa ilusi konsensus klasik: angka mayoritas dikarang tanpa survei, lalu diperkuat balasan identik dan serangan pribadi agar pengguna berbasis data enggan bersuara."
    },
    {
        id: "rad-missing-denom",
        title: "Infografik Penipuan Digital Melonjak 300 Persen di Sebuah Wilayah",
        channel: "Portal Berita Cepat",
        author: "@kabar_kilat_harian",
        timeLabel: "9 jam lalu",
        statsDisplay: "14 rb bagikan · 520 komentar",
        postText: "WASPADA! Survei terbaru menunjukkan 300 persen kenaikan kasus kejahatan siber daerah ini dibanding kuartal sebelumnya! Warga diminta segera memasang aplikasi pelindung berbayar di link bawah.",
        sourceNote: "Sumber: Rilis pers vendor perangkat lunak keamanan; hanya mewawancarai 40 klien produk mereka sendiri.",
        comments: [
            {
                id: "c1",
                author: "@wawan_s",
                likes: 430,
                text: "Ngeri banget naik 300%, pantesan kemarin ada SMS aneh masuk HP.",
                stanceHint: "Percaya angka persentase tanpa membaca catatan metodologi survei."
            },
            {
                id: "c2",
                author: "@stat_observer",
                likes: 54,
                text: "Rilisnya cuma pakai sampel 40 klien vendor yang memang pernah lapor masalah, terus di ujung iklan aplikasi berbayar.",
                stanceHint: "Menyorot konflik kepentingan dan bias sampel."
            },
            {
                id: "c3",
                author: "@putri_m",
                likes: 22,
                text: "Bisa jadi kasus siber memang naik, tapi angkanya perlu dicek ke laporan resmi patroli siber kepolisian.",
                stanceHint: "Sikap sehat: tidak langsung menolak topik, tetapi menuntut sumber independen."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "hanya mewawancarai 40 klien produk mereka sendiri",
                kind: "red_flag",
                signalLabel: "Sampel Bias & Terlalu Kecil",
                explain: "Menggeneralisasi seluruh populasi kota dari 40 pelanggan bermasalah menghasilkan distorsi angka parah."
            },
            {
                id: "h2",
                snippet: "segera memasang aplikasi pelindung berbayar di link bawah",
                kind: "red_flag",
                signalLabel: "Konflik Kepentingan Komersial",
                explain: "Berita ketakutan yang disponsori penjual produk solusi perlu diaudit lewat sumber resmi non-komersial."
            },
            {
                id: "h3",
                snippet: "perlu dicek ke laporan resmi patroli siber kepolisian",
                kind: "verified_cue",
                signalLabel: "Verifikasi Silang Independen",
                explain: "Sikap proporsional: topik keamanannya relevan, tetapi angkanya wajib dibandingkan dengan catatan lembaga independen."
            }
        ],
        verdict: "perlu_verifikasi",
        forensicSummary: "Topik kejahatan digital memang ada, namun angka 300 persen berasal dari sampel kecil penuh konflik kepentingan vendor. Tidak layak langsung dipercaya tanpa cek data independen."
    },
    {
        id: "rad-valid-literasi-riset",
        title: "Hasil Uji Coba Klub Membaca Komunitas di 12 Sekolah",
        channel: "Jurnal Pendidikan Terbuka",
        author: "@forum_riset_edukasi",
        timeLabel: "1 hari lalu",
        statsDisplay: "940 suka · 76 komentar",
        postText: "Selama 16 pekan uji coba acak pada 420 siswa SMP di 12 sekolah negeri, kelas dengan sesi diskusi teks cetak 45 menit dua kali sepekan naik skor membaca inferensinya 9 poin dibanding kelompok kontrol (p < 0,05). Penulis mencatat sampel masih terbatas pada sekolah berfasilitas perpustakaan dasar di Jawa Tengah.",
        sourceNote: "Sumber: Laporan Riset Pendidikan Terbuka 2026 lengkap dengan lampiran data mentah dan kode analisis.",
        comments: [
            {
                id: "c1",
                author: "@guru_bahasa",
                likes: 112,
                text: "Di sekolah kami sesi diskusi memang menuntut persiapan guru lebih lama, tapi anak-anak mulai berani menanyakan sumber bacaan.",
                stanceHint: "Catatan implementasi nyata beserta kendala di lapangan."
            },
            {
                id: "c2",
                author: "@pengamat_daerah",
                likes: 47,
                text: "Bagus sekali catatan keterbatasannya ditulis jelas, semoga ada replikasi di wilayah timur dengan buku pengayaan lokal.",
                stanceHint: "Menilai secara konstruktif ruang lingkup generalisasi studi."
            },
            {
                id: "c3",
                author: "@nana_ortu",
                likes: 33,
                text: "Anak saya ikut salah satu sekolah uji coba, memang setiap minggu disuruh bawa catatan pertanyaan sendiri bukan ringkasan.",
                stanceHint: "Kesaksian selaras dengan metode penelitian yang diterbitkan."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "uji coba acak pada 420 siswa SMP di 12 sekolah negeri",
                kind: "verified_cue",
                signalLabel: "Desain Kontrol & Sampel Terukur",
                explain: "Adanya kelompok pembanding acak (kelompok kontrol) dan ukuran sampel 420 siswa membuat perbandingan lebih dapat dipertanggungjawabkan."
            },
            {
                id: "h2",
                snippet: "sampel masih terbatas pada sekolah berfasilitas perpustakaan dasar di Jawa Tengah",
                kind: "verified_cue",
                signalLabel: "Batasan Ruang Lingkup Jujur",
                explain: "Peneliti tidak mengklaim berlaku mutlak untuk seluruh negara; keterbatasan wilayah ditulis eksplisit."
            },
            {
                id: "h3",
                snippet: "lengkap dengan lampiran data mentah dan kode analisis",
                kind: "verified_cue",
                signalLabel: "Keterbukaan Replikasi",
                explain: "Tersedia data mentah untuk diperiksa pihak independen."
            }
        ],
        verdict: "valid_terverifikasi",
        forensicSummary: "Kasus kontrol valid: riset eksperimental dengan kelompok kontrol, ukuran sampel jelas, keterbatasan wilayah dinyatakan jujur, dan lampiran data mentah dibuka ke publik."
    },
    {
        id: "rad-valid-pangan",
        title: "Pembaruan Indeks Harga Pangan Bulanan Pasar Induk",
        channel: "Ekonomi & Pangan",
        author: "@info_pangan_nasional",
        timeLabel: "5 jam lalu",
        statsDisplay: "2.150 suka · 184 komentar",
        postText: "Indeks harga bahan pokok Februari 2026 tercatat naik tipis 0,9 persen dibanding bulan sebelumnya, dipicu kenaikan spesifik komoditas cabai rawit merah sebesar 18 persen akibat gangguan panen curah hujan. Sementara itu harga beras medium dan minyak goreng curah cenderung stabil di kisaran acuan bulan lalu.",
        sourceNote: "Sumber: Pemantauan Harian Panel Harga Pangan (sampling 180 pasar induk kabupaten/kota).",
        comments: [
            {
                id: "c1",
                author: "@pedagang_pasar",
                likes: 120,
                text: "Betul, di pasar induk kami pagi tadi cabai rawit memang tembus 68 ribu karena pasokan dari sentra hujan terus, berasnya tetap.",
                stanceHint: "Konfirmasi rinci sesuai komoditas yang memang terdampak."
            },
            {
                id: "c2",
                author: "@pembeli_harian",
                likes: 49,
                text: "Setidaknya artikel ini gak memakai judul 'semua sembako meroket' padahal cuma cabai yang lonjak.",
                stanceHint: "Apresiasi atas akurasi pemisahan antar-komoditas."
            },
            {
                id: "c3",
                author: "@analis_tani",
                likes: 34,
                text: "Perlu diperhatikan harga eceran warung bisa berbeda sekitar 5-10 persen dari angka pasar induk karena ongkos distribusi lokal.",
                stanceHint: "Tambahan konteks distribusi eceran yang memperkaya pemahaman."
            }
        ],
        highlights: [
            {
                id: "h1",
                snippet: "naik tipis 0,9 persen dibanding bulan sebelumnya, dipicu kenaikan spesifik komoditas cabai rawit merah",
                kind: "verified_cue",
                signalLabel: "Pemisahan Agregat vs Komoditas",
                explain: "Tidak menyamaratakan satu komoditas ke seluruh sembako; penyebab lonjakan spesifik disebutkan secara proporsional."
            },
            {
                id: "h2",
                snippet: "sampling 180 pasar induk kabupaten/kota",
                kind: "verified_cue",
                signalLabel: "Cakupan Pemantauan Terukur",
                explain: "Menjelaskan ruang lingkup titik pantau (pasar induk) secara terbuka sehingga pembaca tahu angka mengacu ke tingkat grosir."
            }
        ],
        verdict: "valid_terverifikasi",
        forensicSummary: "Kasus kontrol valid: bebas hiperbola emosional, membedakan angka agregat dari pemicu spesifik, menyebut cakupan sampling jelas, serta diperkaya catatan distribusi eceran di komentar."
    }
]);
