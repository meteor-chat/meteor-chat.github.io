# invoice-lib

Library kecil untuk menghitung total invoice toko: subtotal per baris, diskon, PPN, dan tampilan rupiah.

## Pemakaian

```js
import { invoiceTotals } from "./src/invoice.js";
import { formatRupiah } from "./src/format/currency.js";

const totals = invoiceTotals(
    [{ name: "Kopi", qty: 2, unitPrice: 25000 }],
    { discount: { type: "percent", value: 10 } }
);
console.log(formatRupiah(totals.total));
```

## Struktur

- `src/money.js`: helper nominal (penjumlahan, pembulatan, validasi)
- `src/discount.js`: diskon persen dan nominal tetap
- `src/tax.js`: PPN
- `src/invoice.js`: total per baris dan total invoice
- `src/format/currency.js`: format rupiah untuk tampilan
- `test/`: tes dengan `node:test`

Jalankan tes dengan `npm test`.
