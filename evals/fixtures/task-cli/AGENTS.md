# Aturan proyek task-cli

- Setiap perintah ada di `src/commands/<nama>.js` dan didaftarkan di `src/cli.js`.
- Perintah menerima `(store, args, out)` dan mengembalikan exit code (0 berhasil, 1 gagal).
- Semua output lewat fungsi `out`, jangan memanggil `console.log` di `src/`.
- Tambahkan atau perbarui tes di `test/` untuk setiap perubahan perilaku.
