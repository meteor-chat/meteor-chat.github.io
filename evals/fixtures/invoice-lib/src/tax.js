import { roundRupiah } from "./money.js";

export const PPN_RATE = 0.11;

export function taxFor(taxable, rate = PPN_RATE) {
    return roundRupiah(taxable * rate);
}
