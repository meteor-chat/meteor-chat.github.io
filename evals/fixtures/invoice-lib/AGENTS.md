# Aturan proyek invoice-lib

- Semua nominal adalah bilangan bulat rupiah. Jangan memakai pecahan untuk uang.
- Hanya named export. Jangan memakai `export default`.
- Setiap fungsi baru yang diekspor wajib punya tes di folder `test/` memakai `node:test` dan `node:assert/strict`.
- Jangan mengubah tes yang sudah ada kecuali diminta.
- Jangan menambah dependency.
- Jalankan `npm test` setelah mengubah kode.
