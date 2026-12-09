# ts-inventory

Modul stok gudang dalam TypeScript. Node menjalankan file `.ts` langsung dengan type stripping, jadi tidak ada langkah build.

## Struktur

- `src/types.ts`: tipe `Item`
- `src/stock.ts`: perubahan stok dan aturan reorder
- `src/report.ts`: laporan stok menipis dan total unit
- `test/`: tes `*.test.ts` dengan `node:test`

Jalankan tes dengan `npm test`.
