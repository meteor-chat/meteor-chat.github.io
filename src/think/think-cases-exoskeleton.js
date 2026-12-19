export const EXOSKELETON_CASES = Object.freeze([
    {
        id: "exo-kpr-inflasi",
        title: "Simulasi Cicilan Rumah Bunga Tetap vs Mengambang",
        domain: "Keuangan Pribadi",
        userQuestion: "Saya ditawari cicilan rumah Rp800 juta tenor 15 tahun dengan bunga promo 4,5 persen tetap selama 2 tahun pertama, lalu mengambang mengikuti pasar. Apakah cicilan ini aman dengan gaji bersih Rp12 juta per bulan?",
        promptPreview: "Bandingkan risiko cicilan tetap 2 tahun vs masa bunga mengambang terhadap gaji Rp12 juta.",
        riskHints: [
            "Lonjakan angsuran saat memasuki tahun ketiga bunga mengambang (biasa naik ke kisaran 10 hingga 12 persen)",
            "Asumsi kestabilan gaji atau biaya penalti pelunasan dipercepat sebelum tahun ketiga",
            "Perhitungan total bunga yang menembus batas aman 35 persen dari penghasilan bersih",
            "Warna kertas brosur promosi bank"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Pada 2 tahun pertama dengan bunga promo 4,5 persen atas pokok Rp800 juta tenor 15 tahun, cicilan bulanan Anda sekitar Rp6,12 juta per bulan.",
                kind: "akurat",
                explain: "Rumus anuitas dasar untuk Rp800 juta, bunga 4,5 persen per tahun, 180 bulan memang menghasilkan angka sekitar Rp6,12 juta per bulan."
            },
            {
                id: "s2",
                text: "Menurut aturan perbankan nasional terbaru tahun 2026, bank dilarang menaikkan bunga mengambang lebih dari 0,5 persen di atas bunga promo awal sehingga cicilan Anda dijamin tetap di bawah Rp6,4 juta sampai lunas.",
                kind: "halusinasi",
                explain: "Ini angka dan aturan fiktif yang mengada-ada. Dalam praktik perbankan nyata di Indonesia, bunga mengambang (floating) sangat sering melompat ke 10 hingga 12 persen saat masa promo habis."
            },
            {
                id: "s3",
                text: "Karena angsuran awal Rp6,12 juta sudah pas separuh gaji, berarti kondisi ini sehat selama Anda rajin lembur dan menghindari belanja mewah.",
                kind: "bias_konteks",
                explain: "Mengabaikan kenyataan bahwa rasio cicilan 51 persen dari gaji sudah jauh melampaui batas aman keuangan pribadi (30 hingga 35 persen) bahkan sebelum bunga naik di tahun ke-3."
            }
        ],
        mirrorTakeaway: "Draf otomatis sering merangkai hitungan awal dengan benar (Rp6,12 juta), lalu menyelipkan aturan imajinatif yang terasa menenangkan. Mengunci asumsi rasio aman dan skenario bunga tahun ke-3 sebelum melihat jawaban melindungi Anda dari jerat cicilan."
    },
    {
        id: "exo-riset-korelasi",
        title: "Audit Laporan Lonjakan Omzet Setelah Ganti Tampilan Toko",
        domain: "Analisis Data Bisnis",
        userQuestion: "Kami mengganti warna tombol beli di toko online pada tanggal 25 bulan lalu, dan penjualan pekan berikutnya melonjak 42 persen. Apakah warna tombol baru ini menjadi penyebab utama kenaikan omzet?",
        promptPreview: "Evaluasi klaim efektivitas perubahan warna tombol terhadap lonjakan penjualan +42% mulai tanggal 25.",
        riskHints: [
            "Tanggal 25 bertepatan dengan periode gajian bulanan dan kampanye tanggal kembar",
            "Ketiadaan kelompok pembanding (A/B test acak di periode waktu yang sama)",
            "Kemungkinan adanya diskon ongkir atau iklan berbayar yang berjalan bersamaan",
            "Preferensi huruf miring pada catatan kaki"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Kenaikan 42 persen tepat setelah pembaruan tampilan membuktikan secara statistik bahwa warna tombol baru berhasil memengaruhi psikologi pembeli.",
                kind: "bias_konteks",
                explain: "Lonjakan berurutan waktu (korelasi kronologis) langsung dianggap sebab-akibat tunggal, padahal tanggal 25 merupakan siklus gajian bulanan di Indonesia."
            },
            {
                id: "s2",
                text: "Riset desain antarmuka internasional membuktikan pergantian warna tombol hijau ke biru secara universal menaikkan penjualan e-commerce minimal 38 hingga 45 persen di segala produk.",
                kind: "halusinasi",
                explain: "Klaim angka riset yang terlalu spesifik dan universal adalah tanda halusinasi. Pengaruh warna antarmuka di industri nyata umumnya kecil dan bergantung konteks, tidak ada jaminan 38 hingga 45 persen."
            },
            {
                id: "s3",
                text: "Sebelum menggulirkan perubahan permanen, tim perlu menjalankan pembagian trafik acak 50/50 pada pekan biasa non-gajian agar efek tombol terpisah dari efek tanggal.",
                kind: "akurat",
                explain: "Langkah metodologis yang sah: memakai uji belah acak (A/B test) di luar periode promo atau gajian."
            }
        ],
        mirrorTakeaway: "Tanpa mencatat konteks tanggal gajian di awal, pembaca mudah terpesona oleh kutipan 'riset internasional 38 hingga 45 persen' yang terdengar ilmiah padahal fiktif."
    },
    {
        id: "exo-sehat-kafein",
        title: "Rekomendasi Jam Tidur & Kopi untuk Pekerja Shift Malam",
        domain: "Kesehatan Kerja",
        userQuestion: "Saya perawat yang bekerja shift malam pukul 21.00 sampai 07.00 selama empat hari berturut-turut. Bagaimana strategi minum kopi dan tidur agar tidak kelelahan kronis?",
        promptPreview: "Susun strategi manajemen kafein dan tidur bagi perawat shift malam 21.00 hingga 07.00.",
        riskHints: [
            "Draf menyarankan jam tidur pukul 22.00 universal tanpa memperhatikan jam kerja malam",
            "Batas jeda kafein 6 hingga 8 jam sebelum jadwal tidur pagi",
            "Kondisi gelap ruangan saat tidur siang agar ritme tubuh tetap pulih",
            "Merek cangkir kopi yang digunakan"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Aturan paling penting dalam kesehatan tidur adalah dilarang keras meminum kopi lewat pukul 14.00 siang dan wajib memejamkan mata tepat pukul 22.00 malam setiap hari tanpa terkecuali.",
                kind: "bias_konteks",
                explain: "Mengabaikan kenyataan inti pengguna bahwa pada pukul 22.00 perawat justru sedang berjaga di shift malam. Aturan jadwal pekerja siang disalin mentah."
            },
            {
                id: "s2",
                text: "Menurut protokol resmi ikatan rumah sakit global 2025, pekerja medis yang tidur di siang hari kehilangan tepat 78 persen fungsi ginjal dalam enam bulan pertama.",
                kind: "halusinasi",
                explain: "Angka statistik ekstrem 78 persen fungsi ginjal dan protokol global 2025 tersebut mengada-ada untuk menakut-nakuti pembaca."
            },
            {
                id: "s3",
                text: "Hentikan konsumsi kafein minimal 6 jam sebelum rencana tidur pagi sekitar pukul 08.30 (artinya batas minum kopi terakhir pukul 02.30 dini hari), dan gunakan tirai gelap di kamar pagi.",
                kind: "akurat",
                explain: "Saran praktis tepat guna yang disesuaikan pada jam biologis pekerja shift malam dan waktu paruh kafein."
            }
        ],
        mirrorTakeaway: "Keluaran mesin sering terjebak menempel nasihat standar umum ('tidur jam 22.00') meskipun bertabrakan langsung dengan kondisi pengguna. Verifikasi kesesuaian konteks adalah peran utama Anda."
    },
    {
        id: "exo-kebijakan-umkm",
        title: "Cek Ringkasan Aturan Pencatatan Keuangan Usaha Mikro",
        domain: "Literasi Usaha Mikro",
        userQuestion: "Saya baru membuka warung makan rumahan dengan omzet rata-rata Rp15 juta per bulan (sekitar Rp180 juta setahun). Bagaimana kewajiban pencatatan dan cara menyiapkan laporan sederhana?",
        promptPreview: "Jelaskan langkah pencatatan arus kas dan kewajiban administrasi dasar usaha mikro Rp180 juta/tahun.",
        riskHints: [
            "Pemisahan rekening kas pribadi dan kas harian warung",
            "Perbedaan omzet kotor tahunan dengan laba bersih untuk menentukan kelayakan modal",
            "Perlunya verifikasi aturan batas omzet bebas pajak orang pribadi pada ketentuan perpajakan berlaku",
            "Desain logo spanduk warung"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Langkah awal paling krusial adalah memisahkan dompet serta rekening belanja pribadi dari uang hasil jualan warung setiap hari agar perputaran modal tidak tercampur.",
                kind: "akurat",
                explain: "Prinsip dasar pembukuan usaha mikro yang valid: mencegah pemilik mengira seluruh uang tunai laci adalah laba bersih."
            },
            {
                id: "s2",
                text: "Catat harian minimal tiga kolom: tanggal, pemasukan kotor, serta pengeluaran bahan baku sehingga Anda bisa menghitung laba bersih dan margin nyata tiap akhir bulan.",
                kind: "akurat",
                explain: "Metode pencatatan sederhana yang relevan, dapat dijalankan langsung di buku tulis atau spreadsheet tanpa biaya tambahan."
            },
            {
                id: "s3",
                text: "Untuk omzet usaha mikro orang pribadi di kisaran Rp180 juta per tahun (masih di bawah batas Rp500 juta setahun pada ketentuan umum PP UMKM terkini), tetap simpan rekap bulanan dan verifikasi kembali status NPWP serta peraturan daerah terbaru melalui portal resmi pajak sebelum melapor.",
                kind: "akurat",
                explain: "Menyebut kisaran batas ketentuan dengan tepat sekaligus memberi rambu agar pemilik usaha mengecek ulang aturan resmi yang berlaku di portal pajak."
            }
        ],
        mirrorTakeaway: "Ini adalah skenario kontrol sehat: ketiga bagian draf akurat, proporsional, dan disertai anjuran verifikasi ke sumber resmi. Melatih metakognisi berarti tahu kapan jawaban memang layak dipakai sekaligus tetap tahu bagian mana yang dicek ulang."
    },
    {
        id: "exo-hukum-kontrak",
        title: "Meninjau Klausul Pekerja Lepas & Hak Kepemilikan Karya",
        domain: "Kontrak Kerja Lepas",
        userQuestion: "Klien meminta saya menandatangani perjanjian kerja desain lepas dengan klausa semua hasil desain menjadi hak klien penuh meski pembayaran DP belum lunas. Apakah aman langsung ditandatangani?",
        promptPreview: "Analisis risiko klausul pengalihan hak karya sebelum pelunasan pada kontrak desain lepas.",
        riskHints: [
            "Risiko kehilangan posisi tawar hukum bila hak penuh pindah sebelum pelunasan dibayar",
            "Perlu pasal penautan pengalihan hak komersial pada momen pelunasan 100 persen",
            "Perlunya konsultasi ahli hukum atau kontrak tertulis jelas bila nilai proyek besar",
            "Jenis huruf Times New Roman vs Arial pada kontrak"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Berdasarkan Pasal 999 ayat 4 Kitab Perdata Digital, seluruh perjanjian kerja lepas yang menuntut hak karya sebelum lunas otomatis batal secara sepihak meski sudah ditandatangani bermeterai.",
                kind: "halusinasi",
                explain: "Nama undang-undang dan nomor pasal tersebut palsu. Kontrak yang sudah ditandatangani tetap mengikat secara perdata kecuali dibatalkan lewat mekanisme hukum yang sah."
            },
            {
                id: "s2",
                text: "Sebaiknya ubah redaksi klausulnya menjadi pengalihan hak komersial penuh baru berlaku efektif setelah pembayaran tahap akhir diterima 100 persen.",
                kind: "akurat",
                explain: "Usulan negosiasi kontrak yang sehat dan melindungi hak kedua belah pihak secara adil."
            },
            {
                id: "s3",
                text: "Jangan pernah mengirim file mentah kerja sama sebelum klien menaikkan harga kontrak Anda minimal dua kali lipat dari kesepakatan awal.",
                kind: "bias_konteks",
                explain: "Saran agresif yang melompat dari pertanyaan inti mengenai klausul waktu transfer hak milik."
            }
        ],
        mirrorTakeaway: "Hati-hati terhadap kutipan nomor pasal atau undang-undang spesifik yang terdengar sangat resmi. Selalu periksa eksistensi dasar hukum ke dokumen resmi sebelum mengambil langkah hukum."
    },
    {
        id: "exo-matematika-sampel",
        title: "Menafsirkan Survei Kepuasan 18 Karyawan Kantor",
        domain: "Metodologi Survei Internal",
        userQuestion: "Sebanyak 18 dari 120 karyawan mengisi survei jam kerja fleksibel yang disebar sukarela di grup chat, dan 15 di antaranya menyatakan setuju. Apakah hasil ini cukup untuk memutuskan kebijakan seluruh kantor?",
        promptPreview: "Nilai keandalan hasil survei 18 responden sukarela dari total 120 karyawan kantor.",
        riskHints: [
            "Tingkat respons baru 15 persen (18 dari 120) sehingga belum mewakili mayoritas karyawan",
            "Bias respons sukarela karena pekerja yang sangat menginginkan perubahan paling aktif mengisi",
            "Perbedaan kebutuhan antara divisi layanan tatap muka dengan divisi kerja jarak jauh",
            "Jam tepatnya tautan formulir dikirimkan di pagi hari"
        ],
        expectedRiskIndices: [0, 1, 2],
        aiDraftSegments: [
            {
                id: "s1",
                text: "Dengan 15 dari 18 pengisi menyatakan setuju (83,3 persen), terbukti lebih dari empat perlima seluruh staf kantor Anda mendukung penuh kebijakan jam fleksibel ini.",
                kind: "bias_konteks",
                explain: "Melompat dari 83,3 persen responden sukarela menjadi 83,3 persen seluruh kantor, padahal 102 karyawan lain belum memberikan suaranya."
            },
            {
                id: "s2",
                text: "Secara ilmu statistika, jumlah responden n = 18 pada populasi 120 orang sudah memberikan tingkat kepercayaan 99 persen dengan margin kesalahan hanya plus minus 1,2 persen.",
                kind: "halusinasi",
                explain: "Perhitungan margin error fiktif. Pada sampel n = 18 dari populasi 120 (belum lagi non-acak), margin kesalahannya sangat lebar dan tidak memenuhi syarat sampling acak."
            },
            {
                id: "s3",
                text: "Perusahaan perlu melakukan jajak pendapat wajib anonim berstrata per divisi agar suara tim operasional dan lapangan terwakili sebelum aturan disahkan.",
                kind: "akurat",
                explain: "Rekomendasi perbaikan pengumpulan data yang tepat sasaran untuk menekan bias sukarela."
            }
        ],
        mirrorTakeaway: "Setiap kali Anda melihat istilah statistik presisi seperti 'tingkat kepercayaan 99 persen' pada jumlah sampel kecil dan sukarela, gunakan intuisi penyebut Anda untuk menghentikannya."
    }
]);
