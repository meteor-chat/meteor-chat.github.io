export const LITERACY_CASES = Object.freeze([
    {
        id: "lit-kshape-ekonomi",
        title: "Pertumbuhan Rata-Rata dan Ilusi Pemulihan Merata",
        topic: "Ekonomi & Statistik",
        readTimeLabel: "5 menit baca",
        sections: [
            {
                heading: "Bagian 1 - Mengapa Angka Rata-Rata Sering Menipu",
                paragraphs: [
                    "Laporan ekonomi tahunan di sebuah kawasan industri mencatat pertumbuhan rata-rata pendapatan rumah tangga sebesar 6,4 persen dibanding tahun sebelumnya. Angka tersebut kerap dijadikan dasar kesimpulan bahwa daya beli masyarakat secara umum telah pulih sepenuhnya pasca perlambatan global.",
                    "Namun ketika data yang sama dipecah berdasarkan kuartil pendapatan, muncul pola yang disebut kurva berbentuk K. Kelompok 20 persen berpenghasilan tertinggi mencatat kenaikan aset keuangan dan gaji sebesar 14,2 persen, sedangkan kelompok pekerja kontrak manufaktur di kuartil terbawah justru mengalami stagnasi upah riil akibat naiknya harga pangan pokok sebesar 7,1 persen."
                ],
                microCheck: {
                    question: "Apa masalah utama dari penggunaan rata-rata pendapatan pada teks Bagian 1?",
                    options: [
                        "Angka rata-rata pertumbuhan naik terlalu tinggi dibanding standar internasional.",
                        "Lonjakan di kelompok teratas menutupi stagnasi pendapatan riil di kelompok terbawah.",
                        "Pekerja kontrak manufaktur menolak melaporkan kenaikan gajinya kepada survei."
                    ],
                    correctIndex: 1,
                    feedback: "Tepat. Rata-rata aritmetika sangat sensitif terhadap nilai ekstrem atas, sehingga menutupi kesenjangan antar-kelompok."
                }
            },
            {
                heading: "Bagian 2 - Implikasi Kebijakan dan Batas Pembacaan Data",
                paragraphs: [
                    "Perbedaan nasib antar-kelompok juga terlihat dari ketahanan menghadapi guncangan biaya hidup. Rumah tangga dengan tabungan darurat di atas enam bulan pengeluaran mampu menukar pengeluaran ke aset produktif, sementara rumah tangga tanpa cadangan kas lebih rentan memotong biaya pendidikan atau kesehatan saat inflasi pangan terjadi.",
                    "Beberapa pengamat menyimpulkan bahwa subsidi langsung harus dihapus dan diganti seluruhnya dengan insentif sektor keuangan agar angka makro kian melesat. Sebaliknya, ekonom lapangan menyarankan penggunaan nilai median pendapatan serta indeks kebutuhan pokok per wilayah sebagai acuan kebijakan publik."
                ],
                microCheck: {
                    question: "Mengapa ekonom lapangan menyarankan nilai median dibanding sekadar angka makro rata-rata?",
                    options: [
                        "Median menggambarkan kondisi rumah tangga di titik tengah sehingga tidak mudah terdistorsi kelompok sangat kaya.",
                        "Median selalu menghasilkan angka lebih besar sehingga tampak bagus di laporan tahunan.",
                        "Median menghapus seluruh kebutuhan survei lapangan di sektor manufaktur."
                    ],
                    correctIndex: 0,
                    feedback: "Benar. Nilai median menunjukkan posisi titik tengah populasi tanpa tertarik oleh lonjakan ekstrem segelintir pihak."
                }
            }
        ],
        statements: [
            {
                id: "st-k1",
                text: "Pendapatan rata-rata kawasan industri tersebut naik 6,4 persen dibanding tahun sebelumnya menurut laporan tahunan.",
                paragraphRef: 1,
                kind: "fakta",
                explain: "Tercantum langsung sebagai temuan angka terukur dalam laporan ekonomi di paragraf 1."
            },
            {
                id: "st-k2",
                text: "Subsidi langsung sebaiknya dihapus seluruhnya agar pertumbuhan ekonomi makro melesat lebih cepat.",
                paragraphRef: 4,
                kind: "opini",
                explain: "Merupakan rekomendasi nilai dari sebagian pengamat, bukan fakta terverifikasi tentang hasil kebijakan."
            },
            {
                id: "st-k3",
                text: "Kenaikan pendapatan kelompok 20 persen teratas otomatis membuktikan daya beli seluruh warga sudah membaik.",
                paragraphRef: 2,
                kind: "tak_memadai",
                explain: "Keliru menarik kesimpulan menyeluruh dari sebagian populasi, padahal kuartil terbawah justru tertekan kenaikan harga pangan."
            }
        ],
        inferenceQuestion: {
            prompt: "Jika seorang pembuat keputusan hanya membaca ringkasan paragraf pertama selama 10 detik tanpa memecah kuartil data, kesalahan analisis apa yang paling mungkin terjadi?",
            options: [
                "Menganggap seluruh lapisan pekerja merasakan kenaikan kesejahteraan yang setara.",
                "Menghitung inflasi harga pangan terlalu rendah karena tidak ada sektor manufaktur.",
                "Menyimpulkan kelompok berpenghasilan tertinggi kehilangan seluruh aset keuangannya."
            ],
            correctIndex: 0,
            explain: "Ringkasan angka agregat tanpa distribusi menyebabkan kesalahan menggeneralisasi kondisi kelompok minoritas atas ke seluruh populasi."
        }
    },
    {
        id: "lit-pisa-literasi",
        title: "Akses Internet Cepat Tidak Otomatis Melahirkan Pembaca Kritis",
        topic: "Pendidikan & Kognisi",
        readTimeLabel: "5 menit baca",
        sections: [
            {
                heading: "Bagian 1 - Paradoks Konektivitas dan Kompetensi Membaca",
                paragraphs: [
                    "Selama satu dekade terakhir, penetrasi internet seluler di kalangan remaja perkotaan meningkat dari 48 persen menjadi lebih dari 86 persen. Banyak program sekolah memfokuskan anggaran pada pembagian perangkat digital dengan keyakinan bahwa akses informasi luas otomatis menaikkan mutu analisis siswa.",
                    "Namun hasil evaluasi literasi berstandar internasional menunjukkan fenomena yang berlawanan. Siswa di kawasan dengan kecepatan internet tertinggi tetap tertinggal jauh pada soal pemahaman teks panjang di atas 600 kata, khususnya ketika diminta melacak kontradiksi antara dua sumber atau membedakan klaim faktual dari bujukan terselubung."
                ],
                microCheck: {
                    question: "Apa kontradiksi utama yang dipaparkan pada Bagian 1?",
                    options: [
                        "Harga perangkat digital meningkat sementara sinyal seluler menghilang dari sekolah.",
                        "Lonjakan akses internet remaja tidak diikuti peningkatan kemampuan membaca teks panjang secara kritis.",
                        "Siswa perkotaan dilarang membaca teks di atas 600 kata selama ujian resmi."
                    ],
                    correctIndex: 1,
                    feedback: "Tepat. Akses perangkat dan jaringan tidak otomatis membangun keterampilan kognitif membaca mendalam."
                }
            },
            {
                heading: "Bagian 2 - Kebiasaan Membaca Skimming dan Peran Gesekan Berpikir",
                paragraphs: [
                    "Peneliti perilaku belajar mencatat bahwa rata-rata remaja mengonsumsi puluhan video pendek dan utas ringkas berdurasi di bawah 30 detik setiap hari. Pola paparan serba cepat ini melatih otak mencari kesimpulan instan, tetapi melemahkan daya tahan ketika menghadapi paragraf konseptual yang membutuhkan pelacakan prasyarat dan syarat pengecualian.",
                    "Dalam eksperimen ruang kelas pada 2025, kelompok siswa yang dilatih merangkum bacaan dengan tangan sendiri dan berdebat mencari asumsi tersembunyi penulis naik skor inferensinya secara signifikan dalam delapan pekan. Kelompok pembanding yang membaca materi ringkasan otomatis justru cepat lupa ketika dihadapkan pada soal variasi baru."
                ],
                microCheck: {
                    question: "Apa temuan kunci dari eksperimen kelas tahun 2025 pada Bagian 2?",
                    options: [
                        "Siswa yang memakai ringkasan instan selalu lebih unggul di semua soal baru.",
                        "Video pendek di bawah 30 detik memperpanjang ketahanan membaca teks abstrak.",
                        "Latihan merangkum aktif dan melacak asumsi penulis meningkatkan pemahaman inferensi dibanding ringkasan instan."
                    ],
                    correctIndex: 2,
                    feedback: "Benar. Gesekan berpikir aktif memperkuat transfer pemahaman ke persoalan baru."
                }
            }
        ],
        statements: [
            {
                id: "st-p1",
                text: "Penetrasi internet seluler remaja perkotaan naik dari 48 persen menjadi lebih dari 86 persen dalam satu dekade.",
                paragraphRef: 1,
                kind: "fakta",
                explain: "Data perubahan historis terukur yang dinyatakan eksplisit pada paragraf pembuka."
            },
            {
                id: "st-p2",
                text: "Membagikan perangkat digital merupakan kebijakan keliru karena teknologi modern merusak semua bentuk konsentrasi belajar.",
                paragraphRef: 1,
                kind: "opini",
                explain: "Pernyataan bernada penilaian umum yang menyalahkan perangkat secara total melebihi fakta pada teks."
            },
            {
                id: "st-p3",
                text: "Tingginya jumlah video pendek per hari membuktikan bahwa penyedia internet sengaja menurunkan kecerdasan siswa.",
                paragraphRef: 3,
                kind: "tak_memadai",
                explain: "Teks mencatat kebiasaan konsumsi video pendek melatih pencarian instan, bukan bukti niat sengaja pihak penyedia jaringan."
            }
        ],
        inferenceQuestion: {
            prompt: "Berdasarkan teks di atas, mengapa sekadar menyederhanakan artikel panjang menjadi 3 poin ringkas justru berisiko saat menghadapi uji pemahaman mendalam?",
            options: [
                "Karena ringkasan membuang syarat pengecualian dan melatih kebiasaan menghindari gesekan analisis mandiri.",
                "Karena soal ujian hanya menanyakan jumlah kata tepat pada paragraf ketiga.",
                "Karena siswa dilarang membaca poin-poin singkat di perangkat seluler."
            ],
            correctIndex: 0,
            explain: "Teks menunjukkan bahwa pemahaman tingkat lanjut bergantung pada pelacakan syarat, kontradiksi, dan latihan merumuskan makna secara mandiri."
        }
    },
    {
        id: "lit-nutrisi-suplemen",
        title: "Menguji Klaim Penurun Gula Darah di Tengah Banjir Testimoni",
        topic: "Kesehatan & Metodologi",
        readTimeLabel: "5 menit baca",
        sections: [
            {
                heading: "Bagian 1 - Mengapa Testimoni Bukan Bukti Klinis",
                paragraphs: [
                    "Sebuah iklan produk ekstrak daun lokal mengklaim mampu menormalkan gula darah dalam tujuh hari tanpa perubahan pola makan. Klaim tersebut disertai ribuan komentar pengguna media sosial yang mengaku merasa jauh lebih bugar setelah mengonsumsi tiga botol berturut-turut.",
                    "Ahli epidemiologi klinis mengingatkan bahwa rasa bugar subjektif maupun cerita pengalaman pribadi memiliki bias memori serta efek plasebo yang kuat. Banyak pembeli sebenarnya ikut mengurangi porsi nasi manis saat memulai suplemen baru, lalu mengaitkan seluruh perbaikan pada kapsul tersebut semata."
                ],
                microCheck: {
                    question: "Mengapa pengalaman pribadi ribuan pembeli tidak cukup membuktikan efektivitas kapsul?",
                    options: [
                        "Karena ada faktor lain seperti efek plasebo dan perubahan kebiasaan makan yang tercampur.",
                        "Karena ekstrak daun lokal tidak boleh dijual bersama nasi putih.",
                        "Karena ribuan pembeli tersebut pasti belum pernah membeli tiga botol."
                    ],
                    correctIndex: 0,
                    feedback: "Tepat. Tanpa pembanding terkontrol, variabel pengganggu seperti perubahan diet dan efek plasebo mengaburkan penyebab asli."
                }
            },
            {
                heading: "Bagian 2 - Syarat Uji Acak Terkontrol dan Batas Dosis",
                paragraphs: [
                    "Untuk memastikan klaim efek kesehatan, peneliti memakai uji klinis acak tersamar ganda yang membandingkan kelompok penerima zat aktif dengan kelompok plasebo selama periode minimal 12 pekan. Pada catatan uji praklinis bahan daun terkait tahun 2024, penelitian baru melibatkan 24 ekor tikus laboratorium dengan dosis konsentrat tinggi.",
                    "Peneliti utama studi tikus tersebut menulis bahwa hasil laboratorium awal belum dapat langsung diterjemahkan menjadi dosis aman maupun kemanjuran pada manusia. Namun materi promosi komersial kerap memotong catatan kehati-hatian itu dan hanya memasang judul bahwa bahan telah terbukti secara ilmiah."
                ],
                microCheck: {
                    question: "Informasi penting apa yang dihilangkan saat hasil uji 2024 dijadikan iklan produk?",
                    options: [
                        "Bahwa jumlah botol yang diproduksi pada tahun 2024 mencapai jutaan unit.",
                        "Bahwa studi awal baru dilakukan pada 24 tikus dan belum membuktikan kemanjuran atau keamanan dosis pada manusia.",
                        "Bahwa ahli epidemiologi menyetujui penghapusan uji klinis selama 12 pekan."
                    ],
                    correctIndex: 1,
                    feedback: "Benar. Melompat dari studi hewan kecil ke klaim kesembuhan manusia tanpa uji acak merupakan kesalahan bukti yang umum."
                }
            }
        ],
        statements: [
            {
                id: "st-n1",
                text: "Studi praklinis bahan tersebut pada tahun 2024 baru dilakukan pada 24 ekor tikus laboratorium.",
                paragraphRef: 3,
                kind: "fakta",
                explain: "Fakta metodologis spesifik mengenai ukuran dan subjek penelitian awal pada paragraf 3."
            },
            {
                id: "st-n2",
                text: "Semua suplemen berbahan herbal di pasaran sebaiknya dilarang beredar karena hanya mengandalkan efek plasebo.",
                paragraphRef: 2,
                kind: "opini",
                explain: "Merupakan sikap kebijakan mutlak yang tidak didukung oleh teks; teks menuntut standar uji klinis, bukan pelarangan menyeluruh tanpa uji."
            },
            {
                id: "st-n3",
                text: "Label terbukti secara ilmiah di iklan berarti produk pasti mampu menormalkan gula darah manusia dalam tujuh hari.",
                paragraphRef: 4,
                kind: "tak_memadai",
                explain: "Bukti studi hewan praklinis tidak memadai untuk menyimpulkan kesembuhan klinis manusia dalam tujuh hari."
            }
        ],
        inferenceQuestion: {
            prompt: "Jika seorang jurnalis kesehatan ingin memverifikasi iklan suplemen serupa secara objektif, pertanyaan pertama apa yang paling tepat diajukan?",
            options: [
                "Apakah ada publikasi uji acak pada manusia dengan kelompok plasebo dan rincian ukuran sampelnya?",
                "Berapa banyak jumlah komentar positif dan tanda suka di unggahan promosinya?",
                "Apakah kemasan botol produk terlihat mewah dan memakai istilah medis berbahasa asing?"
            ],
            correctIndex: 0,
            explain: "Validitas klaim kesehatan bertumpu pada desain uji pembanding pada manusia, ukuran sampel, dan transparansi batasannya."
        }
    },
    {
        id: "lit-algoritma-atensi",
        title: "Mengapa Kolom Komentar Teramai Bukan Representasi Publik",
        topic: "Ruang Digital & Psikologi",
        readTimeLabel: "5 menit baca",
        sections: [
            {
                heading: "Bagian 1 - Seleksi Algoritmik dan Efek Keheningan",
                paragraphs: [
                    "Saat seorang pembaca membuka unggahan berita kontroversial di media sosial, tiga komentar teratas sering memiliki nada yang sangat seragam serta ribuan tanda suka. Otak manusia cenderung memakai petunjuk keramaian ini sebagai jalan pintas untuk menilai opini mana yang didukung mayoritas warga.",
                    "Padahal sistem pemeringkatan platform tidak dirancang untuk menampilkan sampel acak penduduk. Sistem memprioritaskan komentar yang memicu ledakan interaksi cepat dalam 15 menit pertama, entah melalui kalimat emosional, kemarahan instan, maupun dorongan akun terkoordinasi yang aktif serempak di menit awal penayangan."
                ],
                microCheck: {
                    question: "Mengapa komentar dengan suka terbanyak di menit awal belum tentu mewakili mayoritas pembaca?",
                    options: [
                        "Karena sistem pemeringkatan memprioritaskan pemicu interaksi cepat dan koordinasi awal, bukan sampel acak warga.",
                        "Karena pengguna ponsel tidak bisa mengetik komentar lebih dari dua kalimat.",
                        "Karena setiap komentar otomatis dihapus setelah lewat 15 menit."
                    ],
                    correctIndex: 0,
                    feedback: "Tepat. Algoritma mengangkat sinyal kecepatan interaksi emosional atau koordinasi awal, bukan keterwakilan statistik."
                }
            },
            {
                heading: "Bagian 2 - Mundurnya Pembaca Kritis ke Ruang Privat",
                paragraphs: [
                    "Fenomena kedua yang memperbesar bias adalah mundurnya pembaca yang memahami data dari kolom komentar publik. Penelitian perilaku digital pada generasi muda menunjukkan lebih dari setengah responden memilih berdiskusi hanya di ruang pesan pribadi atau grup tertutup karena enggan diserang komentar agresif dan akun anonim.",
                    "Akibatnya terbentuk ruang gema palsu: suara paling berisik menguasai panggung terbuka sehingga pengamat pasif mengira kebenaran telah disepakati, padahal kelompok kritis sebenarnya hanya memilih diam agar menghemat energi."
                ],
                microCheck: {
                    question: "Apa dampak langsung saat pembaca kritis memilih berdiskusi hanya di ruang privat?",
                    options: [
                        "Kualitas informasi di ruang publik meningkat drastis karena berkurangnya perdebatan.",
                        "Ruang publik kehilangan penyeimbang fakta sehingga suara berisik tampak seolah konsensus bulat.",
                        "Platform media sosial langsung menutup seluruh fitur pesan pribadi."
                    ],
                    correctIndex: 1,
                    feedback: "Benar. Kosongnya suara kritis di ruang publik menciptakan ilusi kesepakatan semu bagi penonton pasif."
                }
            }
        ],
        statements: [
            {
                id: "st-a1",
                text: "Sistem peringkat komentar memprioritaskan interaksi cepat dalam menit awal alih-alih keterwakilan acak penduduk.",
                paragraphRef: 2,
                kind: "fakta",
                explain: "Penjelasan faktual mengenai cara kerja mekanisme pemeringkatan interaksi pada paragraf 2."
            },
            {
                id: "st-a2",
                text: "Semua pengguna yang jarang berkomentar di ruang publik pasti malas peduli terhadap masa depan bangsanya.",
                paragraphRef: 3,
                kind: "opini",
                explain: "Penilaian moral sepihak; teks justru menyebut banyak pembaca kritis memilih ruang privat untuk menghindari serangan akun anonim."
            },
            {
                id: "st-a3",
                text: "Ribuan tanda suka pada satu komentar di bawah video berita cukup membuktikan kebenaran isi komentar tersebut.",
                paragraphRef: 1,
                kind: "tak_memadai",
                explain: "Jumlah tanda suka dapat terbentuk dari bias emosi instan atau aktivitas terkoordinasi, bukan verifikasi bukti."
            }
        ],
        inferenceQuestion: {
            prompt: "Bagaimana pembaca dapat terhindar dari jebakan ilusi konsensus saat menilai topik penting lewat media sosial?",
            options: [
                "Mencari sumber primer di luar kolom komentar dan memeriksa apakah klaim disertai data pembanding independen.",
                "Hanya membaca komentar yang kalimatnya paling pendek dan paling marah.",
                "Membaca ulang kolom komentar setiap dua jam agar terbiasa dengan suasananya."
            ],
            correctIndex: 0,
            explain: "Karena kolom komentar tidak netral secara statistik, verifikasi wajib berpindah ke sumber primer dan data pembanding independen."
        }
    },
    {
        id: "lit-energi-denominator",
        title: "Jebakan Angka Absolut Tanpa Penyebut dalam Klaim Transisi",
        topic: "Sains & Analisis Angka",
        readTimeLabel: "5 menit baca",
        sections: [
            {
                heading: "Bagian 1 - Membandingkan Dua Skala yang Berbeda",
                paragraphs: [
                    "Sebuah poster kampanye menyebut bahwa Kota Utara mencatat kenaikan jumlah kendaraan bermotor listrik sebesar 250 persen dalam setahun, sedangkan Kota Selatan hanya tumbuh 30 persen. Judul poster tersebut langsung menobatkan Kota Utara sebagai teladan transformasi hijau nasional.",
                    "Ketika angka dasarnya dibuka dari laporan dinas perhubungan, Kota Utara ternyata berangkat dari 40 unit tahun lalu menjadi 140 unit tahun ini. Sementara itu Kota Selatan sudah memiliki 10.000 unit sebelumnya dan bertambah 3.000 unit baru hingga menjadi 13.000 unit."
                ],
                microCheck: {
                    question: "Mengapa lonjakan 250 persen di Kota Utara tampak lebih besar secara persentase padahal penambahannya kecil?",
                    options: [
                        "Karena angka basis awal tahun lalu sangat kecil yakni 40 unit.",
                        "Karena kendaraan di Kota Selatan tidak dihitung oleh dinas perhubungan.",
                        "Karena 140 unit secara matematis lebih banyak daripada 3.000 unit."
                    ],
                    correctIndex: 0,
                    feedback: "Tepat. Basis awal kecil membuat tambahan absolut kecil tampak sangat besar dalam bentuk persentase."
                }
            },
            {
                heading: "Bagian 2 - Penyebut Total Populasi Kendaraan",
                paragraphs: [
                    "Bahkan tambahan 3.000 unit di Kota Selatan belum cukup untuk menilai dampak pengurangan emisi sebelum dibandingkan dengan total seluruh kendaraan yang beroperasi di jalanan. Jika total kendaraan Kota Selatan mencapai 1,5 juta unit, maka 13.000 kendaraan listrik baru mencakup kurang dari satu persen armada aktif.",
                    "Dalam analisis data kebijakan maupun bisnis, angka pertumbuhan atau jumlah kejadian tanpa penyebut total serta basis waktu pembanding sering dipakai untuk membangun sensasi visual. Pembaca tingkat lanjut selalu menuntut kedua sisi pembilang dan penyebutnya secara utuh."
                ],
                microCheck: {
                    question: "Angka apa yang masih wajib diperiksa setelah mengetahui Kota Selatan bertambah 3.000 unit?",
                    options: [
                        "Warna cat dominan pada 3.000 kendaraan listrik baru tersebut.",
                        "Proporsi total kendaraan listrik dibanding keseluruhan populasi armada di jalanan Kota Selatan.",
                        "Nama pembuat poster kampanye di Kota Utara."
                    ],
                    correctIndex: 1,
                    feedback: "Benar. Penyebut berupa total populasi kendaraan menentukan apakah dampaknya besar atau masih kurang dari satu persen."
                }
            }
        ],
        statements: [
            {
                id: "st-d1",
                text: "Tambahan unit kendaraan listrik Kota Selatan tahun ini berjumlah 3.000 unit menjadi total 13.000 unit.",
                paragraphRef: 2,
                kind: "fakta",
                explain: "Data numerik langsung dari rincian dinas perhubungan pada paragraf 2."
            },
            {
                id: "st-d2",
                text: "Kota Utara layak disebut paling gagal mengurus lingkungan karena hanya menambah 100 unit.",
                paragraphRef: 2,
                kind: "opini",
                explain: "Penilaian normatif sepihak; teks tidak memaparkan kapasitas fiskal, luas wilayah, ataupun kebijakan lain di Kota Utara."
            },
            {
                id: "st-d3",
                text: "Pertumbuhan 250 persen otomatis membuktikan emisi karbon Kota Utara turun jauh lebih besar daripada Kota Selatan.",
                paragraphRef: 3,
                kind: "tak_memadai",
                explain: "Tidak ada data total kendaraan, jarak tempuh, dan sumber listrik untuk menyimpulkan penurunan emisi."
            }
        ],
        inferenceQuestion: {
            prompt: "Pelajaran paling praktis dari kasus Kota Utara dan Kota Selatan ketika menemukan grafik persentase mencolok di internet adalah:",
            options: [
                "Selalu periksa angka dasar awal (basis) dan total populasi penyebutnya sebelum menarik kesimpulan dampak.",
                "Jangan pernah memercayai bentuk persentase dan gunakan angka rupiah saja.",
                "Pilih kota dengan pertumbuhan persen tertinggi agar kesimpulan tidak bias."
            ],
            correctIndex: 0,
            explain: "Persentase tanpa basis awal dan penyebut populasi dapat membesar-besarkan perubahan kecil atau mengecilkan perubahan besar."
        }
    }
]);
