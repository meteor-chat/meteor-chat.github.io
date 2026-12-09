# Eval Meteor Agent

Eval ini mengukur seberapa sering Meteor Agent menyelesaikan tugas repo nyata dengan model asli. Setiap tugas dijalankan di salinan fixture dalam folder sementara, dengan bentuk workspace yang sama seperti mode Terminal Bridge, lalu dinilai oleh pemeriksa deterministik (tes, isi file, telemetri, dan jawaban). Tidak ada LLM yang menjadi juri.

Eval live tidak pernah jalan lewat `npm test` atau CI. Yang ikut `npm test` hanya tes offline untuk runner, pemeriksa, dan validitas tugas.

## Prasyarat

- Node 24 (minimal 22.13 untuk `--permission` dan `--test-isolation`). Tugas TypeScript butuh Node yang mendukung type stripping, dan otomatis dilewati kalau tidak didukung.
- git di `PATH`.
- File `.dev.vars` di root repo berisi API key penyedia AI.

## Kredensial

Key produksi tersimpan sebagai secret Cloudflare dan tidak bisa dibaca balik. Untuk eval, salin nilai key yang sama ke `.dev.vars` di root repo (file yang juga dipakai `wrangler dev`):

```
GROQ_API_KEYS=gsk_...
OPENROUTER_API_KEYS=sk-or-v1-...
GEMINI_API_KEYS=...
ZAI_API_KEYS=...
```

- Hanya nama ini yang dibaca: `GROQ_API_KEYS`, `GROQ_API_KEY`, `OPENROUTER_API_KEYS`, `OPENROUTER_API_KEY`, `GEMINI_API_KEYS`, `GEMINI_API_KEY`, `ZAI_API_KEYS`, `ZAI_API_KEY`. Secret lain di file yang sama diabaikan.
- Key tidak dimasukkan ke `process.env`, tidak dicetak (hanya disamarkan seperti `gsk_***(56)`), tidak ditulis ke hasil, dan tidak diteruskan ke proses tes.
- `.dev.vars` diabaikan git dan tidak ikut deploy. Jangan menempelkan key ke chat atau issue.
- Pakai `--env-file <path>` untuk file lain.

### Kuota dipakai bersama situs produksi

Batas gratis dihitung per akun penyedia, bukan per key. Kalau key eval berasal dari akun yang sama dengan produksi, eval mengurangi kuota harian pengguna Meteor. Karena itu runner:

- membatasi 150 request ke worker per run (`--max-requests`),
- memberi jeda minimal 2,5 detik antar request (`--min-interval-ms`),
- berhenti segera saat kuota harian habis, dan
- bisa dilanjutkan dengan `--resume`.

Jalankan eval saat situs sepi. Baseline penuh (20 tugas x 2 ulangan x sekitar 6 sampai 8 request) butuh sekitar 250 sampai 400 request, jadi 2 sampai 3 run dengan `--resume`. Untuk OpenRouter, model `:free` dibatasi 50 request per hari kecuali akun pernah membeli minimal 10 kredit.

## Perintah

```
npm run eval:agent -- --check-env          # kredensial dan runtime
npm run eval:agent -- --check-fixtures     # tes baseline setiap fixture harus lulus
npm run eval:agent -- --list               # daftar tugas
npm run eval:agent -- --validate           # validitas tugas, offline
npm run eval:agent -- --dry-run --tasks T01,T11   # seluruh alur dengan model tiruan, tanpa kuota
npm run eval:agent -- --ping               # 1 sampai 2 request, cek koneksi dan model
npm run eval:agent -- --task T01           # satu tugas, satu ulangan, detail pemeriksa
npm run eval:agent -- --run                # semua tugas, 2 ulangan
npm run eval:agent -- --tasks category:bug --repeat 1
npm run eval:agent -- --resume evals/results/<waktu>
```

Opsi lain: `--profile groq|openrouter|gemini|zai` mengunci satu penyedia dengan hanya memberikan key penyedia itu ke worker, `--out <folder>`, dan `--no-node-permission` (tidak disarankan). Tanpa mode, perintah hanya menampilkan bantuan, supaya kuota tidak terpakai tanpa sengaja. Ctrl+C menghentikan run setelah langkah saat ini dan tetap menulis ringkasan.

## Hasil

Setiap run ditulis ke `evals/results/<waktu>/` (diabaikan git, tidak ikut deploy):

- `meta.json`: commit dan status dirty, versi Node, hash prompt agen dan definisi tool, flag, penyedia yang punya key (tanpa key).
- `results.jsonl`: satu baris per percobaan.
- `attempts/<tugas>-<ulangan>/`: `transcript.json`, `diff.patch`, `commands.json`.
- `summary.json` dan `summary.md`.

Cara membaca `summary.md`:

- **Tingkat lulus** hanya menghitung percobaan `pass` dan `fail`. `infra_error` (rate limit, kuota, provider sibuk) dan `skipped` tidak dihitung.
- **Tugas stabil** lulus di semua ulangan. **Tugas campuran** menunjukkan hasil yang tidak konsisten antar ulangan, biasanya karena model yang melayani berganti.
- **Permintaan ambigu dijawab tanpa edit**, **edit yang diverifikasi dengan tes lulus**, **jawaban menempel blok kode panjang** (blok 15 baris atau lebih), dan **rata-rata list_files per giliran** mengukur kebiasaan agen yang terlihat di sesi nyata.
- **Penyedia yang melayani** dan **model** menunjukkan siapa yang benar-benar menjawab. Worker melewati Groq bila pesan dan tool lebih dari 18.000 karakter, jadi sebarannya ikut menggambarkan fallback produksi.
- Bandingkan dua run hanya bila hash prompt dan hash tool di `meta.json` sama, atau memang itu yang sedang diuji.

## Keamanan

Model menulis kode, lalu kode itu dieksekusi saat tes jalan. Lapisan yang dipasang:

- Perintah agen dibatasi allowlist: `node --test [path relatif]`, `npm test` (dijalankan sebagai `node --test`), `git status`, `git diff`, dan `git log --oneline`. Perintah lain ditolak dan dicatat.
- Perintah dijalankan tanpa shell, di folder sementara, dengan batas waktu 60 detik dan output 64 KB.
- Env proses hanya berisi `PATH`, `SystemRoot`, `TEMP`, dan `TMP`. `HOME` dan `USERPROFILE` diarahkan ke folder sementara supaya konfigurasi git global tidak terbaca.
- `node --test` jalan dengan model permission Node: baca dan tulis hanya di folder workspace, tanpa proses anak dan worker thread.
- Akses jaringan dari tes diblokir oleh `net-guard.mjs` yang dimuat lewat `--import`. Node 24 belum membatasi jaringan lewat `--permission`, jadi guard ini hanya upaya terbaik.

Dokumentasi Node menyatakan model permission bisa dilewati oleh kode berbahaya. Ini bukan sandbox. Jalankan eval live di mesin atau VM yang tidak menyimpan data sensitif.

## Menambah tugas

1. Pilih fixture di `evals/fixtures/` atau buat yang baru dan daftarkan di `evals/lib/fixtures.js`. Fixture harus lulus `--check-fixtures`.
2. Tambahkan tugas di `evals/tasks/*.js` dengan `defineTask`:
   - `id`, `title`, `category` (lihat `CATEGORY_TARGETS` di `evals/tasks/index.js`), `fixture`
   - `setup` (opsional): overlay file atau fungsi yang memasukkan bug
   - `baselineTests`: `pass` atau `fail` setelah setup
   - `turns`: satu atau lebih `{ prompt }`
   - `checks`: pemeriksa dari `evals/lib/checks.js`, `required: false` untuk metrik
   - `solution` (tugas edit) dan/atau `examples: { pass, fail }` (tugas jawaban)
3. Jalankan `npm run eval:agent -- --validate --tasks <id>` dan `npm test`. Validasi memastikan pemeriksa wajib gagal sebelum ada perubahan, lulus setelah solusi diterapkan, dan konsisten dengan contoh jawaban.
