# Meteor Control Bridge

Jembatan lokal untuk **Meteor Control**. Halaman `/control` di laptop meneruskan mouse, keyboard, tombol media, dan clipboard dari HP ke program ini, lalu program ini menjalankannya di sistem operasi.

Bridge hanya mendengarkan `127.0.0.1` dan hanya menerima halaman dari situs Meteor yang diizinkan.

## Menjalankan

```
npx meteor-control-bridge@1
```

Biarkan jendela terminal terbuka selama dipakai. Halaman Meteor Control tersambung otomatis dan kartu "Kontrol OS" berubah menjadi "OS Bridge: Aktif".

Syarat: Node.js 18 atau lebih baru.

Bila situs Meteor dibuka dari alamat selain `https://meteor.fqh.workers.dev`, halaman sudah menampilkan perintah lengkap dengan `--origin`. Salin dari sana. Salinan statis di GitHub Pages tidak bisa menjalankan Control karena tidak punya API.

## Opsi

| Opsi | Fungsi |
|---|---|
| `--port <angka>` | Port lokal, bawaan 47890 |
| `--origin <url>` | Izinkan origin situs Meteor tambahan, boleh diulang |
| `--allow-localhost` | Izinkan halaman dari `localhost` atau `127.0.0.1` (pengembangan) |
| `--dry-run` | Cetak perintah tanpa menggerakkan mouse atau keyboard |
| `--move-scale <angka>` | Pengali gerak mouse, dipakai bila `--selftest` menyarankannya |
| `--selftest` | Uji kemampuan lokal lalu keluar |
| `--clipboard` | Dengan `--selftest`: uji clipboard Unicode (isi lama dikembalikan) |
| `--media` | Dengan `--selftest`: uji volume naik lalu turun |
| `--verbose` | Tampilkan log koneksi |

Variabel lingkungan `METEOR_BRIDGE_ORIGINS` berisi daftar origin tambahan dipisah koma.

## Uji kemampuan

```
npx meteor-control-bridge@1 --selftest
```

Tes dasar menggeser kursor 40 px lalu mengembalikannya dan memeriksa selisihnya. Bila hasilnya meleset (misalnya karena skala layar), tes menyarankan nilai `--move-scale`.

## Keamanan

- Hanya `127.0.0.1`, bukan alamat jaringan.
- Origin dan Host diperiksa pada handshake. Origin kosong, origin asing, dan `localhost` ditolak kecuali Anda mengizinkannya.
- Satu klien aktif. Koneksi baru menggantikan yang lama.
- Setiap pesan divalidasi. Hanya perintah `move`, `scroll`, `click`, `key`, `media`, `text`, dan `clipboard` yang diterima. Tombol dibatasi ke daftar aman (Esc, Enter, Tab, Backspace, Delete, Space, panah, PageUp, PageDown, Home, End, F5). Teks diketik apa adanya, tanpa penafsiran karakter khusus.
- Batas ukuran pesan dan batas laju perintah.
- Teks tidak pernah diteruskan lewat baris perintah. Clipboard ditulis lewat stdin.

## Batasan sistem operasi

- **Windows**: tidak bisa mengontrol jendela yang dijalankan sebagai administrator (UAC) kecuali bridge juga dijalankan sebagai administrator.
- **macOS**: berikan izin Accessibility untuk aplikasi terminal Anda di Pengaturan Sistem, Privasi & Keamanan.
- **Linux**: hanya sesi X11. Wayland tidak didukung oleh robotjs. Clipboard memakai `xclip`, `xsel`, atau `wl-copy`.
- Browser: Chrome, Edge, atau Firefox. Safari kemungkinan memblokir koneksi `ws://` dari halaman HTTPS. Chrome berencana meminta izin akses jaringan lokal untuk WebSocket; bila muncul, pilih Izinkan.

## Pemecahan masalah

- **`npx` gagal di PowerShell dengan pesan "Cannot run a document in the middle of a pipeline"**: ada berkas bernama `npx` tanpa ekstensi di `C:\Windows\System32` yang menutupi `npx.cmd`. Jalankan `npx.cmd meteor-control-bridge@1`, atau hapus berkas tersebut.
- **Port 47890 sudah dipakai**: bridge lain sudah berjalan, atau pakai `--port` dan sesuaikan.
- **robotjs tidak bisa dimuat**: pastikan Node 18+ dan platform didukung (Windows x64/x86/arm64, macOS, Linux x64/arm64 X11). Bila npm Anda memblokir skrip instalasi, paket tetap berjalan karena binary prebuild sudah disertakan.
- **Kursor bergerak terlalu jauh atau terlalu dekat**: jalankan `--selftest` dan pakai nilai `--move-scale` yang disarankan.

## Untuk pengelola paket

Urutan rilis perlu dijaga: **publikasikan paket ke npm dulu, baru deploy situs.** Kartu "Kontrol OS" di situs menampilkan `npx meteor-control-bridge@1`. Bila situs lebih dulu naik, perintah itu menghasilkan 404.

```
cd bridge
npm ci
npm pack --dry-run
npm login
npm publish
```

Sebelum rilis:

1. `npm audit` di folder `bridge` dan pastikan tidak ada temuan serius.
2. Versi `ws` dan `@jitsi/robotjs` dikunci tepat di `package.json`; commit `package-lock.json`.
3. Naikkan `version` bila protokol atau perilaku berubah. Perubahan protokol yang tidak kompatibel juga menaikkan `BRIDGE_PROTOCOL` di `src/control/control-bridge-client.js` dan `PROTOCOL_VERSION` di `bridge/src/protocol.js`.
4. Jalankan checklist di `QA-CHECKLIST.md` di perangkat nyata.

Tes otomatis ada di `tests/control-bridge.test.js` dan dijalankan dari root repo dengan `npm test`. Tes integrasi WebSocket memerlukan `npm install` di folder `bridge`; tanpa itu bagian tersebut dilewati.
