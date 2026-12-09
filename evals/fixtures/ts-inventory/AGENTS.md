# Aturan proyek ts-inventory

- Pakai hanya sintaks TypeScript yang bisa dihapus: tanpa `enum`, `namespace`, atau parameter property.
- Import antar file memakai ekstensi `.ts`, dan tipe diimpor dengan `import type`.
- Fungsi tidak boleh mengubah objek `Item` yang diterima; kembalikan objek baru.
- Tes ada di `test/*.test.ts`.
