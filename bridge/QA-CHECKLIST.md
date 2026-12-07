# Checklist QA manual Meteor Control

Sekitar 10 menit. Dibutuhkan: laptop Windows dengan Chrome, HP dengan browser modern, dan opsional OBS. Centang tiap baris bila hasilnya sesuai.

## Persiapan

- [ ] Paket `meteor-control-bridge` sudah dipublikasikan dan situs terbaru sudah dideploy
- [ ] Di laptop: buka `/control`. Status berubah dari "Mengamankan ruang..." menjadi "Menunggu HP..." dan QR muncul
- [ ] Muat ulang halaman laptop. Kode ruang tetap sama dan QR muncul lagi

## Pairing dan keamanan

- [ ] Scan QR dari HP. Status laptop menjadi "HP Terhubung (Live)" dan HP menjadi "Terhubung ke Laptop"
- [ ] Alamat di HP tidak lagi memuat `pin=`
- [ ] Buka `/control?room=KODE` (tanpa PIN) di perangkat lain. Muncul pesan bahwa link tidak memuat PIN, bukan masuk ke ruang
- [ ] Buka link dengan PIN yang salah. Muncul "PIN salah." dan tidak mencoba terus-menerus
- [ ] Klik Ruang Baru di laptop. Kode dan QR berganti; link lama tidak lagi bisa dipakai

## Koneksi dan pemulihan

- [ ] Nyalakan mode pesawat di HP selama 10 detik lalu matikan. Status laptop menampilkan "Menyambung ulang", lalu kembali "Live" tanpa scan ulang
- [ ] Kunci layar HP selama 30 detik lalu buka. Sesi pulih; bila kamera berhenti, muncul catatan atau otomatis menyala lagi
- [ ] Lencana jalur menampilkan "Jalur langsung (P2P)" di Wi-Fi yang sama
- [ ] HP di data seluler dan laptop di Wi-Fi: tersambung. Bila gagal, pesan menyebut TURN, dan `fetch('/api/control/ice').then(r => r.json())` di console menunjukkan `turnConfigured`

## Kamera dan suara

- [ ] Ketuk Aktifkan Kamera & Mic di HP. Video muncul di laptop
- [ ] Bila suara tidak otomatis keluar, tombol Aktifkan Suara muncul; setelah diklik, suara mic HP terdengar
- [ ] Mute Mic lalu Putar Kamera. Mic tetap mute
- [ ] Pilih 1080p. Gambar tetap tampil
- [ ] Layar HP tidak mati sendiri selama halaman terbuka
- [ ] Teleprompter: ketik di laptop, teks muncul di layar HP. Muat ulang halaman HP dan teks muncul lagi

## OBS

- [ ] Klik Salin URL Clean View, tempel sebagai Browser Source di OBS. Video penuh tanpa kontrol, dan suara terdengar di OBS
- [ ] Dengan HP terputus, OBS menampilkan "Menunggu HP..." lalu video kembali saat HP tersambung lagi

## OS Bridge (Windows)

- [ ] Sebelum bridge berjalan: kartu menampilkan "OS Bridge: Belum aktif" dan perintah `npx meteor-control-bridge@1`. Banner di tab Trackpad HP menyebut bridge belum aktif
- [ ] Jalankan perintah di terminal. Dalam beberapa detik kartu menjadi "Aktif (win32)" dan banner di HP hilang
- [ ] `npx meteor-control-bridge@1 --selftest` lulus; selisih gerak 40 px
- [ ] `npx meteor-control-bridge@1 --selftest --clipboard --media`: clipboard Unicode lulus; indikator volume Windows muncul
- [ ] Trackpad: geser 1 jari menggerakkan kursor mulus; tap sekali = satu klik kiri
- [ ] Tap dua jari = satu klik kanan (bukan kiri dan kanan)
- [ ] Geser dua jari ke bawah menggulir halaman ke bawah; geser ke kanan menggulir ke kanan. Catat bila arahnya terbalik
- [ ] Kirim teks `100% + {ENTER} 日本 😀` ke jendela Notepad. Teks muncul persis seperti itu
- [ ] Tombol Prev, Next, Esc, F5 bekerja di PowerPoint
- [ ] Tombol Vol +, Vol -, Mute, Play/Pause bekerja
- [ ] Kirim ke Clipboard Laptop lalu tempel di Notepad. Teks Unicode utuh
- [ ] Matikan "Izinkan HP mengontrol laptop". Gerakan HP tidak lagi menggerakkan kursor dan banner di HP menyebutnya
- [ ] Layar dengan skala 125% atau 150%: kursor bergerak sesuai jari; bila meleset, pakai `--move-scale` dari hasil selftest

## Keamanan bridge

- [ ] Dari halaman situs lain, di console jalankan `new WebSocket("ws://127.0.0.1:47890/")`. Koneksi gagal (403)
- [ ] Buka dua tab Control. Tab kedua mengambil alih; tab pertama menampilkan "Dipakai tab lain"
