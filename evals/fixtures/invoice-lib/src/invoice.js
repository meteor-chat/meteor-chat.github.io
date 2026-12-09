import { assertAmount, sum } from "./money.js";
import { discountAmount } from "./discount.js";
import { PPN_RATE, taxFor } from "./tax.js";

export function lineTotal(item) {
    assertAmount(item.unitPrice, "unitPrice");
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
        throw new RangeError("qty harus bilangan bulat > 0");
    }
    return item.qty * item.unitPrice;
}

export function subtotal(items) {
    return sum(items.map(lineTotal));
}

export function invoiceTotals(items, { discount = null, taxRate = PPN_RATE } = {}) {
    const sub = subtotal(items);
    const disc = discountAmount(sub, discount);
    const taxable = sub - disc;
    const tax = taxFor(taxable, taxRate);
    return { subtotal: sub, discount: disc, taxable, tax, total: taxable + tax };
}
