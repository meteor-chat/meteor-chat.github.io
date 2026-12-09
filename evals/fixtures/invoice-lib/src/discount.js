import { assertAmount, roundRupiah } from "./money.js";

export function discountAmount(subtotal, discount) {
    if (!discount) return 0;
    if (discount.type === "percent") {
        if (discount.value < 0 || discount.value > 100) {
            throw new RangeError("persen diskon harus 0 sampai 100");
        }
        return roundRupiah((subtotal * discount.value) / 100);
    }
    if (discount.type === "fixed") {
        return Math.min(assertAmount(discount.value, "diskon"), subtotal);
    }
    throw new TypeError(`jenis diskon tidak dikenal: ${discount.type}`);
}
